import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Match } from '../domain/types';
import { input, match } from '../test/builders';
import { memoryStorage } from '../test/api';
import { memorySyncServer, type MemorySyncServer } from '../test/syncServer';
import type { SyncRequest, SyncResponse } from './client';
import type { KeyValue } from './session';
import { createSync, loadSyncState, SYNC_KEY, type Sync } from './sync';
import type { SyncData } from './syncModel';
import type { SyncView } from './syncView';

// Очередь и фоновый обмен: «телефоны» — отдельные хранилища и данные, сервер — общий, в памяти.

let clock = 1_000_000;
const tick = () => ++clock;
const engines: Sync[] = [];
afterEach(() => {
  engines.splice(0).forEach((e) => e.stop());
});

interface PhoneOptions {
  kv?: KeyValue & { data: Map<string, string> };
  user?: number | null;
  matches?: Match[];
}

function phone(server: MemorySyncServer, opts: PhoneOptions = {}) {
  let data: SyncData = { matches: opts.matches ?? [], deleted: {} };
  const listeners = new Set<(n: SyncData, p: SyncData) => void>();
  const kv = opts.kv ?? memoryStorage();
  const views: SyncView[] = [];
  const p = {
    kv,
    online: true,
    user: opts.user === undefined ? 111 : opts.user,
    /** Задержка ответа сервера: пока не вызвали release — запрос «в пути». */
    hold: null as null | { release: () => void },
    requests: [] as SyncRequest[],
    get data() {
      return data;
    },
    get view() {
      return views[views.length - 1]!;
    },
    set(next: SyncData) {
      const prev = data;
      data = next;
      listeners.forEach((cb) => cb(next, prev));
    },
    // Действия игрока — как в сторе: время записи на партии и сдаче.
    newMatch(id: string) {
      const at = tick();
      p.set({ ...data, matches: [{ ...match([], { id, createdAt: at, updatedAt: at }) }, ...data.matches] });
    },
    addHand(matchId: string, id: string, cardsA: number) {
      const at = tick();
      p.set({
        ...data,
        matches: data.matches.map((m) =>
          m.id === matchId ? { ...m, updatedAt: at, hands: [...m.hands, { id, input: input({ cardsA }), createdAt: at, updatedAt: at }] } : m,
        ),
      });
    },
    editHand(matchId: string, id: string, cardsA: number) {
      const at = tick();
      p.set({
        ...data,
        matches: data.matches.map((m) =>
          m.id === matchId ? { ...m, updatedAt: at, hands: m.hands.map((h) => (h.id === id ? { ...h, input: input({ cardsA }), updatedAt: at } : h)) } : m,
        ),
      });
    },
    deleteMatch(id: string) {
      p.set({ matches: data.matches.filter((m) => m.id !== id), deleted: { ...data.deleted, [id]: tick() } });
    },
    hands: (matchId: string) => data.matches.find((m) => m.id === matchId)?.hands.map((h) => `${h.id}=${h.input.cardsA}`) ?? null,
    engine: null as unknown as Sync,
    start() {
      p.engine = createSync({
        api: {
          sync: async (_token, body) => {
            p.requests.push(body);
            const copy = JSON.parse(JSON.stringify(body)) as SyncRequest;
            if (p.hold) await new Promise<void>((resolve) => (p.hold!.release = resolve));
            return server.handle(copy) as SyncResponse;
          },
        },
        kv,
        call: async (fn) => {
          if (!p.online || p.user === null) return undefined;
          try {
            return await fn('token');
          } catch {
            return undefined;
          }
        },
        userId: () => p.user,
        online: () => p.online,
        read: () => data,
        write: (next) => p.set(next),
        subscribe: (cb) => {
          listeners.add(cb);
          return () => listeners.delete(cb);
        },
        publish: (v) => views.push(v),
        now: () => clock,
        debounceMs: 5,
        intervalMs: 1e9,
      });
      engines.push(p.engine);
      return p;
    },
    /** Закрыть приложение и открыть снова: тот же localStorage, новая очередь в памяти. */
    restart() {
      p.engine.stop();
      listeners.clear();
      return p.start();
    },
  };
  return p.start();
}

describe('первый вход: партии с телефона уезжают на сервер', () => {
  it('все локальные партии со сдачами — на сервер; другой телефон их получает', async () => {
    const server = memorySyncServer();
    const a = phone(server, { matches: [{ ...match([{ cardsA: 100 }, { cardsA: 60 }], { id: 'old', createdAt: 5, updatedAt: 5 }) }] });
    expect(a.view?.pending ?? a.engine.view().pending).toBe(1);
    expect(await a.engine.syncNow()).toBe(true);
    expect(server.matches().map((m) => m.id)).toEqual(['old']);
    expect(server.hands('old')).toHaveLength(2);
    expect(a.engine.view()).toMatchObject({ enabled: true, pending: 0, phase: 'idle', lastSyncAt: clock });

    const b = phone(server);
    await b.engine.syncNow();
    expect(b.data.matches.map((m) => m.id)).toEqual(['old']);
    expect(b.hands('old')).toEqual(a.hands('old'));
    // Пришедшее с сервера обратно в очередь не встаёт.
    expect(b.engine.view().pending).toBe(0);
  });

  it('не вошли — ни очереди, ни запросов, ни ключа в localStorage', async () => {
    const a = phone(memorySyncServer(), { user: null });
    a.newMatch('m1');
    a.addHand('m1', 'h1', 100);
    expect(await a.engine.syncNow(true)).toBe(false);
    expect(a.requests).toEqual([]);
    expect(a.kv.data.has(SYNC_KEY)).toBe(false);
    expect(a.engine.view()).toEqual({ enabled: false, phase: 'idle', lastSyncAt: null, pending: 0 });
  });
});

describe('очередь изменений', () => {
  it('офлайн-запись копится в очереди, переживает перезапуск и уходит, когда связь вернулась', async () => {
    const server = memorySyncServer();
    const a = phone(server);
    const b = phone(server);
    await a.engine.syncNow();
    await b.engine.syncNow();

    a.online = false;
    a.newMatch('m1');
    a.addHand('m1', 'h1', 100);
    a.addHand('m1', 'h2', 70);
    expect(a.engine.view().pending).toBe(3); // партия целиком + две сдачи
    expect(await a.engine.syncNow()).toBe(false);
    expect(loadSyncState(a.kv).outbox).toHaveProperty(['m:m1']);

    a.restart();
    expect(a.engine.view().pending).toBe(3);
    a.online = true;
    expect(await a.engine.syncNow()).toBe(true);
    expect(a.engine.view().pending).toBe(0);
    expect(server.hands('m1')).toHaveLength(2);

    await b.engine.syncNow();
    expect(b.hands('m1')).toEqual(['h1=100', 'h2=70']);
  });

  it('офлайн-правки на двух телефонах: разные сдачи сливаются, одна и та же — побеждает поздняя', async () => {
    const server = memorySyncServer();
    const a = phone(server);
    const b = phone(server);
    a.newMatch('m1');
    a.addHand('m1', 'h1', 100);
    await a.engine.syncNow();
    await b.engine.syncNow();

    a.online = false;
    b.online = false;
    a.addHand('m1', 'hA', 90);
    b.addHand('m1', 'hB', 80);
    a.editHand('m1', 'h1', 50);
    b.editHand('m1', 'h1', 40); // позже
    a.online = true;
    b.online = true;
    await b.engine.syncNow();
    await a.engine.syncNow();
    await b.engine.syncNow();
    expect(a.hands('m1')).toEqual(['h1=40', 'hA=90', 'hB=80']);
    expect(b.hands('m1')).toEqual(a.hands('m1'));
  });

  it('удаление против правки: удалили на одном позже, чем правили на другом, — партия удалена везде', async () => {
    const server = memorySyncServer();
    const a = phone(server);
    const b = phone(server);
    a.newMatch('m1');
    a.addHand('m1', 'h1', 100);
    await a.engine.syncNow();
    await b.engine.syncNow();

    b.online = false;
    b.addHand('m1', 'h2', 60);
    a.deleteMatch('m1');
    await a.engine.syncNow();
    b.online = true;
    await b.engine.syncNow();
    expect(b.data.matches).toEqual([]);
    expect(b.data.deleted).toHaveProperty('m1');
    await a.engine.syncNow();
    expect(a.data.matches).toEqual([]);
  });

  it('правка во время отправки не теряется — уходит следующим обменом', async () => {
    const server = memorySyncServer();
    const a = phone(server);
    a.newMatch('m1');
    a.addHand('m1', 'h1', 100);
    await a.engine.syncNow();

    a.editHand('m1', 'h1', 90);
    a.hold = { release: () => {} };
    const first = a.engine.syncNow();
    await vi.waitFor(() => expect(a.requests).toHaveLength(2));
    a.editHand('m1', 'h1', 30); // пока запрос «в пути»
    a.hold.release();
    a.hold = null;
    await first;
    await vi.waitFor(() => expect(server.hands('m1')[0]!.data).toMatchObject({ input: { cardsA: 30 } }));
    expect(a.engine.view().pending).toBe(0);
  });

  it('после записи сдачи обмен идёт сам (с паузой), без кнопки', async () => {
    const server = memorySyncServer();
    const a = phone(server);
    await a.engine.syncNow();
    a.newMatch('m1');
    a.addHand('m1', 'h1', 100);
    await vi.waitFor(() => expect(server.hands('m1')).toHaveLength(1));
    // Несколько изменений подряд — один запрос.
    expect(a.requests).toHaveLength(2);
  });
});

describe('вход и выход', () => {
  it('«Выйти на этом телефоне» забывает очередь и курсор; следующий вход выгружает всё заново', async () => {
    const server = memorySyncServer();
    const a = phone(server);
    a.newMatch('m1');
    await a.engine.syncNow();
    a.engine.reset();
    a.user = null;
    expect(a.kv.data.has(SYNC_KEY)).toBe(false);
    a.newMatch('m2'); // без входа — не в очередь
    a.user = 111;
    await a.engine.syncNow();
    expect(a.requests.at(-1)!.cursor).toBe('0');
    expect(server.matches().map((m) => m.id).sort()).toEqual(['m1', 'm2']);
  });

  it('другой аккаунт Telegram на этом телефоне — курсор с нуля и выгрузка всего', async () => {
    const server = memorySyncServer();
    const a = phone(server);
    a.newMatch('m1');
    await a.engine.syncNow();
    a.user = 222;
    await a.engine.syncNow();
    expect(a.requests.at(-1)).toMatchObject({ cursor: '0' });
    expect(a.requests.at(-1)!.changes.map((c) => c.id)).toEqual(['m1']);
    expect(loadSyncState(a.kv).userId).toBe(222);
  });

  it('испорченное состояние в localStorage — начинаем заново', () => {
    const kv = memoryStorage();
    kv.setItem(SYNC_KEY, '{oops');
    expect(loadSyncState(kv)).toMatchObject({ userId: null, cursor: '0', outbox: {} });
  });
});
