import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, createApi, isAuthError, isConnectivityError } from './client';
import { fakeServer, profile, replies } from '../test/api';

const BASE = 'https://api.example.test';

describe('клиент API', () => {
  afterEach(() => vi.useRealTimers());

  it('адрес: базовый URL + /v1 + путь, лишний слэш в конце адреса не мешает', async () => {
    const server = fakeServer();
    await createApi({ baseUrl: `${BASE}/`, fetch: server.fetch }).health();
    expect(server.fetch.mock.calls[0]![0]).toBe(`${BASE}/v1/health`);
  });

  it('вход: POST /v1/auth/telegram с initData как есть, JSON', async () => {
    const server = fakeServer();
    const r = await createApi({ baseUrl: BASE, fetch: server.fetch }).authTelegram('query_id=1&user=%7B%7D&hash=abc');
    expect(r.token).toBe('new-token');
    expect(r.user.firstName).toBe('Alice');
    expect(server.calls[0]).toMatchObject({ method: 'POST', path: '/v1/auth/telegram', body: { initData: 'query_id=1&user=%7B%7D&hash=abc' } });
    const init = server.fetch.mock.calls[0]![1]!;
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('application/json');
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it('профиль: GET /v1/me с Bearer-токеном', async () => {
    const server = fakeServer(profile({ username: 'bob' }));
    const me = await createApi({ baseUrl: BASE, fetch: server.fetch }).me('old-token');
    expect(me.username).toBe('bob');
    expect(server.calls[0]).toMatchObject({ method: 'GET', path: '/v1/me', auth: 'Bearer old-token' });
  });

  it('ошибка сервера: код из { error: { code } }', async () => {
    const server = fakeServer();
    server.reply.auth = () => replies.error(401, 'init_data_expired');
    const err = await createApi({ baseUrl: BASE, fetch: server.fetch }).authTelegram('x').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ kind: 'http', status: 401, code: 'init_data_expired' });
    expect(isAuthError(err)).toBe(false);
    expect(isConnectivityError(err)).toBe(false);
  });

  it('401 unauthorized и token_expired — ошибки токена', async () => {
    for (const code of ['unauthorized', 'token_expired']) {
      const server = fakeServer();
      server.reply.me = () => replies.error(401, code);
      const err = await createApi({ baseUrl: BASE, fetch: server.fetch }).me('t').catch((e: unknown) => e);
      expect(isAuthError(err)).toBe(true);
    }
  });

  it('5xx без JSON (прокси) — code internal, считается «нет связи»', async () => {
    const fetch = vi.fn(async () => new Response('<html>Bad gateway</html>', { status: 502 }));
    const err = await createApi({ baseUrl: BASE, fetch }).health().catch((e: unknown) => e);
    expect(err).toMatchObject({ kind: 'http', status: 502, code: 'internal' });
    expect(isConnectivityError(err)).toBe(true);
  });

  it('429 rate_limited — «нет связи», повторить позже (не выход из аккаунта)', async () => {
    const server = fakeServer();
    server.reply.me = () => replies.error(429, 'rate_limited');
    const err = await createApi({ baseUrl: BASE, fetch: server.fetch }).me('t').catch((e: unknown) => e);
    expect(err).toMatchObject({ kind: 'http', status: 429, code: 'rate_limited' });
    expect(isConnectivityError(err)).toBe(true);
    expect(isAuthError(err)).toBe(false);
  });

  it('нет сети — kind network', async () => {
    const server = fakeServer();
    server.down = true;
    const err = await createApi({ baseUrl: BASE, fetch: server.fetch }).health().catch((e: unknown) => e);
    expect(err).toMatchObject({ kind: 'network', status: 0, code: 'network' });
    expect(isConnectivityError(err)).toBe(true);
  });

  it('сервер молчит дольше таймаута — kind timeout, запрос отменён', async () => {
    vi.useFakeTimers();
    let signal: AbortSignal | undefined;
    const fetch = vi.fn(
      (_: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_, reject) => {
          signal = init?.signal ?? undefined;
          signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
        }),
    );
    const pending = createApi({ baseUrl: BASE, fetch, timeoutMs: 3000 }).health().catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(3000);
    expect(await pending).toMatchObject({ kind: 'timeout', code: 'timeout' });
    expect(signal?.aborted).toBe(true);
  });

  it('ответ 200, но не тот (нет профиля) — bad_response', async () => {
    const server = fakeServer();
    server.reply.me = () => replies.ok({ user: { nope: true } });
    const err = await createApi({ baseUrl: BASE, fetch: server.fetch }).me('old-token').catch((e: unknown) => e);
    expect(err).toMatchObject({ code: 'bad_response' });
  });
});
