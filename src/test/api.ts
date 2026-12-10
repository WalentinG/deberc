// Заглушка сервера для тестов входа: fetch, который отвечает как server/ (docs/API.md), и строители профиля/сессии.

import { vi } from 'vitest';
import type { Profile } from '../api/client';
import type { KeyValue, Session } from '../api/session';
import type { SyncRequest } from '../api/client';
import { memorySyncServer } from './syncServer';

export const DAY = 24 * 60 * 60 * 1000;
/** «Сейчас» в тестах входа. */
export const NOW = Date.parse('2026-12-10T12:00:00.000Z');

export function profile(patch: Partial<Profile> = {}): Profile {
  return {
    id: 111,
    firstName: 'Alice',
    lastName: 'Doe',
    username: 'alice',
    languageCode: 'ru',
    isPremium: false,
    photoUrl: null,
    allowsWriteToPm: true,
    createdAt: '2026-12-01T12:00:00.000Z',
    lastSeenAt: '2026-12-10T12:00:00.000Z',
    ...patch,
  };
}

export function session(patch: Partial<Session> = {}, now = NOW): Session {
  return { token: 'old-token', expiresAt: new Date(now + 20 * DAY).toISOString(), userId: 111, ...patch };
}

/** localStorage-заглушка для тестов без jsdom. */
export function memoryStorage(): KeyValue & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, String(v)),
    removeItem: (k) => void data.delete(k),
  };
}

type Reply = { status: number; body?: unknown } | 'network';

const json = (status: number, body: unknown) =>
  new Response(body === undefined ? '' : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const apiError = (status: number, code: string) => ({ status, body: { error: { code, message: code } } });

/**
 * Сервер-заглушка. По умолчанию: вход выдаёт токен 'new-token' на 30 дней, /me отвечает профилем по 'new-token'
 * и 'old-token', /health — ok. Ответы можно подменить: server.reply.me = …; server.down = true — сети нет.
 */
export function fakeServer(user: Profile = profile(), now = NOW) {
  const server = {
    user,
    /** Нет сети: любой запрос падает как fetch без интернета. */
    down: false,
    /** Действующие токены. */
    tokens: new Set(['old-token', 'new-token']),
    /** Подмена ответа на один или все запросы к пути: функция вызывается на каждый запрос. */
    reply: {} as Partial<Record<'health' | 'auth' | 'me' | 'sync', () => Reply>> & {
      /** Подмена ответов общего доступа (/v1/invites…, /v1/people, /v1/shared): undefined — как обычно. */
      share?: (method: string, path: string) => Reply | undefined;
    },
    /** Синхронизация партий (POST /v1/sync) — в памяти, по контракту. */
    syncServer: memorySyncServer(),
    calls: [] as { method: string; path: string; body?: unknown; auth?: string }[],
    paths: () => server.calls.map((c) => `${c.method} ${c.path}`),
    /** Пути без обмена /v1/sync и сведений об общем доступе — для тестов входа, где синхронизация не важна. */
    authPaths: () => server.paths().filter((p) => p !== 'POST /v1/sync' && p !== 'GET /v1/shared' && p !== 'GET /v1/people'),
    fetch: vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url = new URL(String(input));
      const method = init?.method ?? 'GET';
      const headers = (init?.headers ?? {}) as Record<string, string>;
      const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
      server.calls.push({ method, path: url.pathname, body, auth: headers.Authorization });
      if (server.down) throw new TypeError('Failed to fetch');
      const route =
        url.pathname === '/v1/health'
          ? 'health'
          : url.pathname === '/v1/auth/telegram'
            ? 'auth'
            : url.pathname === '/v1/me'
              ? 'me'
              : url.pathname === '/v1/sync'
                ? 'sync'
                : null;
      const custom = route ? server.reply[route]?.() : undefined;
      if (custom === 'network') throw new TypeError('Failed to fetch');
      if (custom) return json(custom.status, custom.body);
      if (route === 'health') return json(200, { ok: true, version: '0.1.0' });
      if (route === 'auth') {
        return json(200, { token: 'new-token', expiresAt: new Date(now + 30 * DAY).toISOString(), user: server.user });
      }
      if (route === 'sync') {
        const token = headers.Authorization?.replace(/^Bearer /, '');
        if (!token || !server.tokens.has(token)) return json(401, apiError(401, 'unauthorized').body);
        return json(200, server.syncServer.handle(body as SyncRequest, server.user.id));
      }
      if (route === null) {
        const token = headers.Authorization?.replace(/^Bearer /, '');
        const custom2 = server.reply.share?.(method, url.pathname);
        if (custom2 === 'network') throw new TypeError('Failed to fetch');
        if (custom2) return json(custom2.status, custom2.body);
        if (token && server.tokens.has(token)) {
          server.syncServer.addUser(server.user);
          const r = server.syncServer.route(method, url.pathname, body, server.user.id);
          if (r) return json(r.status, r.body);
        } else if (/^\/v1\/(invites|access|members|people|shared)/.test(url.pathname)) {
          return json(401, apiError(401, 'unauthorized').body);
        }
      }
      if (route === 'me') {
        const token = headers.Authorization?.replace(/^Bearer /, '');
        if (!token || !server.tokens.has(token)) return json(401, apiError(401, 'unauthorized').body);
        return json(200, { user: server.user });
      }
      return json(404, apiError(404, 'not_found').body);
    }),
  };
  return server;
}

export const replies = { error: apiError, ok: (body: unknown) => ({ status: 200, body }) };
