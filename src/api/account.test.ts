import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAccount, healthDelay, resolveConnection, type AccountView } from './account';
import { createApi } from './client';
import { SESSION_KEY, sessionStore } from './session';
import { DAY, fakeServer, memoryStorage, NOW, profile, replies, session } from '../test/api';

/** Собирает вход с заглушками: сервер, localStorage, Telegram (initData и id), сеть браузера. */
function setup(opts: { initData?: string; tgId?: number; saved?: ReturnType<typeof session> | null; cachedName?: string; online?: boolean } = {}) {
  const server = fakeServer();
  const storage = memoryStorage();
  const store = sessionStore(storage);
  if (opts.saved) store.save(opts.saved);
  if (opts.cachedName) store.saveProfile(profile({ firstName: opts.cachedName }));
  const net = { online: opts.online ?? true };
  const views: AccountView[] = [];
  const account = createAccount({
    api: createApi({ baseUrl: 'https://api.test', fetch: server.fetch }),
    store,
    initData: () => opts.initData ?? 'user=%7B%22id%22%3A111%7D&hash=abc',
    telegramUserId: () => ('tgId' in opts ? opts.tgId : 111),
    browserOnline: () => net.online,
    now: () => NOW,
    publish: (v) => views.push(v),
  });
  const last = () => views[views.length - 1]!;
  return { server, storage, store, account, net, views, last };
}

describe('режим соединения', () => {
  it.each([
    [{ backend: false, signedIn: true, browserOnline: true, reachable: true }, 'offline'],
    [{ backend: true, signedIn: false, browserOnline: true, reachable: true }, 'offline'],
    [{ backend: true, signedIn: true, browserOnline: true, reachable: true }, 'online'],
    [{ backend: true, signedIn: true, browserOnline: false, reachable: true }, 'online-no-network'],
    [{ backend: true, signedIn: true, browserOnline: true, reachable: false }, 'online-no-network'],
  ] as const)('%o → %s', (facts, expected) => {
    expect(resolveConnection(facts)).toBe(expected);
  });

  it('паузы проверки сервера растут до минуты', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 20].map(healthDelay)).toEqual([2000, 4000, 8000, 16000, 30000, 60000, 60000, 60000]);
  });
});

describe('вход при запуске', () => {
  afterEach(() => vi.useRealTimers());

  it('в Telegram без токена — тихий вход: токен и профиль сохранены, в сети', async () => {
    const { server, store, account, last } = setup();
    await account.start();
    expect(server.paths()).toEqual(['POST /v1/auth/telegram']);
    expect(store.load()).toEqual({ token: 'new-token', expiresAt: new Date(NOW + 30 * DAY).toISOString(), userId: 111 });
    expect(store.loadProfile()?.firstName).toBe('Alice');
    expect(last()).toEqual({ profile: profile(), connection: 'online', signIn: 'idle' });
  });

  it('вне Telegram без токена — ни одного запроса, офлайн', async () => {
    const { server, account, last } = setup({ initData: '', tgId: undefined });
    await account.start();
    expect(server.fetch).not.toHaveBeenCalled();
    expect(last()).toEqual({ profile: null, connection: 'offline', signIn: 'idle' });
  });

  it('годный токен — не входим заново, а обновляем профиль через /me', async () => {
    const { server, account, last } = setup({ saved: session(), cachedName: 'Старое имя' });
    await account.start();
    expect(server.paths()).toEqual(['GET /v1/me']);
    expect(server.calls[0]!.auth).toBe('Bearer old-token');
    expect(last().profile?.firstName).toBe('Alice');
  });

  it('до конца токена меньше 7 дней — входим заново', async () => {
    const { server, store, account } = setup({ saved: session({ expiresAt: new Date(NOW + 3 * DAY).toISOString() }) });
    await account.start();
    expect(server.paths()).toEqual(['POST /v1/auth/telegram']);
    expect(store.load()?.token).toBe('new-token');
  });

  it('токен другого аккаунта Telegram — выбрасываем и входим своим', async () => {
    const { server, store, account } = setup({ saved: session({ userId: 999 }), cachedName: 'Чужой' });
    await account.start();
    expect(server.paths()).toEqual(['POST /v1/auth/telegram']);
    expect(store.load()?.userId).toBe(111);
    expect(store.loadProfile()?.firstName).toBe('Alice');
  });

  it('профиль из кэша показывается сразу, до ответа сервера', async () => {
    const { account, views } = setup({ saved: session(), cachedName: 'Из кэша' });
    await account.start();
    expect(views[0]!.profile?.firstName).toBe('Из кэша');
  });

  it('вход не удался (initData старая) — без входа, отметка «не получилось»', async () => {
    const { server, store, account, last } = setup();
    server.reply.auth = () => replies.error(401, 'init_data_expired');
    await account.start();
    expect(store.load()).toBeNull();
    expect(last()).toEqual({ profile: null, connection: 'offline', signIn: 'failed' });
  });

  it('перевход «заранее» не удался — старым токеном пользуемся дальше', async () => {
    const saved = session({ expiresAt: new Date(NOW + 3 * DAY).toISOString() });
    const { server, store, account, last } = setup({ saved, cachedName: 'Alice' });
    server.reply.auth = () => replies.error(401, 'invalid_init_data');
    await account.start();
    expect(store.load()).toEqual(saved);
    expect(last().connection).toBe('online');
    expect(last().signIn).toBe('idle');
  });
});

describe('401 на запросе с токеном', () => {
  it('удаляем токен, один раз входим заново и повторяем запрос', async () => {
    const { server, store, account, last } = setup({ saved: session({ token: 'revoked' }) });
    await account.start();
    expect(server.paths()).toEqual(['GET /v1/me', 'POST /v1/auth/telegram', 'GET /v1/me']);
    expect(server.calls[2]!.auth).toBe('Bearer new-token');
    expect(store.load()?.token).toBe('new-token');
    expect(last().connection).toBe('online');
  });

  it('и после перевхода 401 — не зацикливаемся: выходим, офлайн', async () => {
    const { server, store, account, last } = setup({ saved: session() });
    server.reply.me = () => replies.error(401, 'token_expired');
    await account.start();
    expect(server.paths()).toEqual(['GET /v1/me', 'POST /v1/auth/telegram', 'GET /v1/me']);
    expect(store.load()).toBeNull();
    expect(store.loadProfile()).toBeNull();
    expect(last()).toMatchObject({ profile: null, connection: 'offline' });
  });

  it('вне Telegram перевойти нечем — выходим без запроса на вход', async () => {
    const { server, account, last } = setup({ initData: '', tgId: undefined, saved: session({ token: 'revoked' }) });
    await account.start();
    expect(server.paths()).toEqual(['GET /v1/me']);
    expect(last()).toMatchObject({ profile: null, connection: 'offline' });
  });
});

describe('нет связи', () => {
  afterEach(() => vi.useRealTimers());

  it('вошли, сервер не отвечает — «нет связи» с профилем из кэша; /health с паузой; ответил — снова в сети', async () => {
    vi.useFakeTimers();
    const { server, account, last } = setup({ saved: session(), cachedName: 'Alice' });
    server.down = true;
    await account.start();
    expect(last()).toMatchObject({ connection: 'online-no-network', profile: { firstName: 'Alice' } });

    await vi.advanceTimersByTimeAsync(2000);
    expect(server.paths()).toEqual(['GET /v1/me', 'GET /v1/health']);
    // Вторая проверка — через 4 с, а не через 2.
    await vi.advanceTimersByTimeAsync(2000);
    expect(server.paths()).toHaveLength(2);

    server.down = false;
    await vi.advanceTimersByTimeAsync(2000);
    expect(server.paths()).toEqual(['GET /v1/me', 'GET /v1/health', 'GET /v1/health', 'GET /v1/me']);
    expect(last().connection).toBe('online');
  });

  it('5xx — тоже «нет связи» (сервер лежит), токен не трогаем', async () => {
    const { server, store, account, last } = setup({ saved: session() });
    server.reply.me = () => replies.error(503, 'internal');
    await account.start();
    expect(store.load()?.token).toBe('old-token');
    expect(last().connection).toBe('online-no-network');
    account.stop();
  });

  it('телефон без сети при запуске — запросов нет, «нет связи»; сеть появилась — проверяем сервер', async () => {
    const { server, account, net, last } = setup({ saved: session(), cachedName: 'Alice' });
    net.online = false;
    await account.start();
    expect(server.fetch).not.toHaveBeenCalled();
    expect(last().connection).toBe('online-no-network');

    net.online = true;
    account.networkChanged();
    await vi.waitFor(() => expect(last().connection).toBe('online'));
    expect(server.paths()).toEqual(['GET /v1/health', 'GET /v1/me']);
  });

  it('сеть пропала посреди работы — сразу «нет связи»', async () => {
    const { account, net, last } = setup({ saved: session() });
    await account.start();
    net.online = false;
    account.networkChanged();
    expect(last().connection).toBe('online-no-network');
  });

  it('не вошли из-за сети — сеть появилась, входим', async () => {
    const { server, account, net, last } = setup({ online: false });
    await account.start();
    expect(last().connection).toBe('offline');
    net.online = true;
    account.networkChanged();
    await vi.waitFor(() => expect(last().connection).toBe('online'));
    expect(server.paths()).toEqual(['POST /v1/auth/telegram']);
  });
});

describe('выход на этом телефоне', () => {
  it('стирает токен и профиль; при следующем запуске тихо не входим', async () => {
    const { server, storage, store, account, last } = setup();
    await account.start();
    account.signOut();
    expect(storage.data.has(SESSION_KEY)).toBe(false);
    expect(store.loadProfile()).toBeNull();
    expect(last()).toEqual({ profile: null, connection: 'offline', signIn: 'idle' });

    server.calls.length = 0;
    await account.start();
    expect(server.calls).toEqual([]);
  });

  it('«Войти» вручную снимает отметку и входит', async () => {
    const { store, account, last } = setup();
    store.setSignedOut(true);
    await account.start();
    expect(last().profile).toBeNull();
    expect(await account.signIn(true)).toBe(true);
    expect(store.signedOut()).toBe(false);
    expect(last().connection).toBe('online');
  });

  it('два нажатия «Войти» подряд — один запрос', async () => {
    const { server, account } = setup({ initData: 'x' });
    await Promise.all([account.signIn(true), account.signIn(true)]);
    expect(server.paths()).toEqual(['POST /v1/auth/telegram']);
  });
});
