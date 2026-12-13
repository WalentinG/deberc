// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Match } from '../domain/types';
import { klabor, match } from '../test/builders';
import { decode, encode, type KV, type Snapshot } from './codec';
import { createCloudSync, type KeyValueCloud, type SyncHost } from './sync';
import { telegramCloud } from './telegramCloud';
import { storeHost } from './index';
import { useStore } from '../store';

const prefs = { themeId: 'telegram', settings: { haptics: true, confirmUndo: false, themeReset: 1, nextDealerReset: 1, settingsReset: 1 }, defaultRules: klabor };
const snap = (over: Partial<Snapshot> = {}): Snapshot => ({ matches: [], deleted: {}, prefs, prefsAt: 0, ...over });
const m = (id: string, over: Partial<Match> = {}) => match([{}], { id, ...over });

/** Облако в памяти: считает обращения и умеет «ломаться». */
function fakeCloud(initial: KV = {}) {
  const data: KV = { ...initial };
  const calls = { set: [] as string[], remove: [] as string[], keys: 0 };
  const state = { broken: false };
  const check = () => {
    if (state.broken) throw new Error('offline');
  };
  const cloud: KeyValueCloud = {
    keys: async () => (check(), calls.keys++, Object.keys(data)),
    get: async (keys) => (check(), Object.fromEntries(keys.filter((k) => k in data).map((k) => [k, data[k]!]))),
    set: async (key, value) => {
      check();
      calls.set.push(key);
      data[key] = value;
    },
    remove: async (keys) => {
      check();
      calls.remove.push(...keys);
      for (const k of keys) delete data[k];
    },
  };
  return { cloud, data, calls, state };
}

/** Локальное состояние вместо стора. */
function fakeHost(initial: Snapshot) {
  let current = initial;
  const listeners = new Set<() => void>();
  const statuses: string[] = [];
  const host: SyncHost = {
    read: () => current,
    write: (s) => {
      current = s;
      listeners.forEach((l) => l());
    },
    subscribe: (cb) => (listeners.add(cb), () => listeners.delete(cb)),
    onStatus: (s) => statuses.push(s),
  };
  /** Правка «от игрока». */
  const change = (s: Snapshot) => host.write(s);
  return { host, statuses, change, get: () => current };
}

const NOW = 1_000_000_000_000;
const opts = { debounceMs: 1000, retryMs: 5000, now: () => NOW };

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('старт', () => {
  it('пустое облако: локальные данные уезжают в облако', async () => {
    const c = fakeCloud();
    const h = fakeHost(snap({ matches: [m('a')] }));
    await createCloudSync(c.cloud, h.host, opts).pull();
    expect(c.data).toEqual(encode(h.get()));
    expect(decode(c.data).snapshot.matches.map((x) => x.id)).toEqual(['a']);
    expect(h.statuses).toEqual(['ok']);
  });

  it('новое устройство: партии и настройки приходят из облака, в облако ничего не пишется', async () => {
    const theirs = snap({ matches: [m('a', { updatedAt: 5 })], prefs: { ...prefs, themeId: 'newyear' }, prefsAt: 9 });
    const c = fakeCloud(encode(theirs));
    const h = fakeHost(snap());
    await createCloudSync(c.cloud, h.host, opts).pull();
    expect(h.get().matches.map((x) => x.id)).toEqual(['a']);
    expect(h.get().prefs.themeId).toBe('newyear');
    expect(c.calls.set).toEqual([]);
    expect(c.calls.remove).toEqual([]);
  });

  it('обе стороны со своими партиями: сливаются, недостающее дописывается', async () => {
    const c = fakeCloud(encode(snap({ matches: [m('cloud', { createdAt: 1 })] })));
    const h = fakeHost(snap({ matches: [m('local', { createdAt: 2 })] }));
    await createCloudSync(c.cloud, h.host, opts).pull();
    expect(h.get().matches.map((x) => x.id)).toEqual(['local', 'cloud']);
    expect(c.calls.set).toEqual(['m_local_0']);
  });

  it('данные совпадают — локальное состояние не трогаем и ничего не пишем', async () => {
    const s = snap({ matches: [m('a')] });
    const c = fakeCloud(encode(s));
    const h = fakeHost(s);
    await createCloudSync(c.cloud, h.host, opts).pull();
    expect(h.get()).toBe(s);
    expect(c.calls.set).toEqual([]);
  });

  it('в облаке мусор: локальные данные целы, мусор без локальной пары не удаляется', async () => {
    const c = fakeCloud({ m_a_0: '1|{сломано', m_future_0: '1|{"v2":1}', s_0: 'ерунда', other: 'чужое' });
    const s = snap({ matches: [m('a')] });
    const h = fakeHost(s);
    await createCloudSync(c.cloud, h.host, opts).pull();
    expect(h.get()).toBe(s);
    // Свою партию и настройки переписали поверх мусора; непонятное оставили.
    expect(decode(c.data).snapshot.matches.map((x) => x.id)).toEqual(['a']);
    expect(c.data.m_future_0).toBe('1|{"v2":1}');
    expect(c.data.other).toBe('чужое');
    expect(c.calls.remove).toEqual([]);
  });

  it('облако не отвечает: локальные данные целы, статус error, позже повтор', async () => {
    const c = fakeCloud();
    c.state.broken = true;
    const s = snap({ matches: [m('a')] });
    const h = fakeHost(s);
    await createCloudSync(c.cloud, h.host, opts).pull();
    expect(h.get()).toBe(s);
    expect(h.statuses).toEqual(['error']);

    c.state.broken = false;
    await vi.advanceTimersByTimeAsync(5000);
    expect(h.statuses).toEqual(['error', 'ok']);
    expect(decode(c.data).snapshot.matches.map((x) => x.id)).toEqual(['a']);
  });

  it('пока облако не прочитано, в него ничего не пишется (чтобы не затереть чужое)', async () => {
    const c = fakeCloud(encode(snap({ matches: [m('cloud')] })));
    c.state.broken = true;
    const h = fakeHost(snap());
    const sync = createCloudSync(c.cloud, h.host, opts);
    await sync.pull();
    c.state.broken = false;
    h.change(snap({ matches: [m('local', { createdAt: 9 })] }));
    await sync.flush();
    expect(c.calls.set).toEqual([]);
    expect(c.data.m_cloud_0).toBeDefined();
  });
});

describe('изменения после старта', () => {
  async function started(initial: Snapshot) {
    const c = fakeCloud(encode(initial));
    const h = fakeHost(initial);
    const sync = createCloudSync(c.cloud, h.host, opts);
    await sync.pull();
    return { c, h, sync };
  }

  it('несколько правок подряд — одна запись после паузы, и только изменившейся партии', async () => {
    const [a, b] = [m('a'), m('b')];
    const { c, h } = await started(snap({ matches: [a, b] }));
    h.change(snap({ matches: [{ ...a, updatedAt: 1 }, b] }));
    await vi.advanceTimersByTimeAsync(500);
    h.change(snap({ matches: [{ ...a, updatedAt: 2 }, b] }));
    await vi.advanceTimersByTimeAsync(999);
    expect(c.calls.set).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(c.calls.set).toEqual(['m_a_0']);
    expect(decode(c.data).snapshot.matches.find((x) => x.id === 'a')!.updatedAt).toBe(2);
  });

  it('удаление партии удаляет ее и в облаке — остается только отметка', async () => {
    const big = match(Array.from({ length: 80 }, () => ({})), { id: 'big' });
    const { c, h, sync } = await started(snap({ matches: [big] }));
    expect(Object.keys(c.data).filter((k) => k.startsWith('m_big_')).length).toBeGreaterThan(1);
    h.change(snap({ deleted: { big: NOW } }));
    await sync.flush();
    expect(Object.keys(c.data).sort()).toEqual(['m_big_0', 's_0']);
    const back = decode(c.data).snapshot;
    expect(back.matches).toEqual([]);
    expect(back.deleted).toEqual({ big: NOW });
  });

  it('запись не удалась — ничего не теряется, повтор дописывает', async () => {
    const { c, h, sync } = await started(snap());
    c.state.broken = true;
    h.change(snap({ matches: [m('a')] }));
    await sync.flush();
    expect(h.statuses.at(-1)).toBe('error');
    expect(h.get().matches).toHaveLength(1);
    c.state.broken = false;
    await vi.advanceTimersByTimeAsync(5000);
    expect(h.statuses.at(-1)).toBe('ok');
    expect(decode(c.data).snapshot.matches.map((x) => x.id)).toEqual(['a']);
  });

  it('повторное чтение (вернулись в приложение): подтягивает сделанное на другом устройстве', async () => {
    const { c, h, sync } = await started(snap({ matches: [m('a', { updatedAt: 1 })] }));
    // Другое устройство закончило партию «a» и завело «c».
    Object.assign(c.data, encode(snap({ matches: [m('a', { updatedAt: 50, finishedAt: 50 }), m('c', { createdAt: 7 })] })));
    await sync.pull();
    expect(h.get().matches.map((x) => x.id)).toEqual(['c', 'a']);
    expect(h.get().matches[1]!.finishedAt).toBe(50);
    expect(c.calls.set).toEqual([]);
  });

  it('после stop ничего не пишет', async () => {
    const { c, h, sync } = await started(snap());
    sync.stop();
    h.change(snap({ matches: [m('a')] }));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(c.calls.set).toEqual([]);
  });
});

describe('telegramCloud: колбэки Telegram → промисы', () => {
  /** CloudStorage как в Telegram: ответы колбэками, для отсутствующего ключа — пустая строка. */
  function fakeTelegram() {
    const data: KV = {};
    return {
      data,
      storage: {
        setItem: (k: string, v: string, cb?: (e: string | null, ok?: boolean) => void) => {
          if (v.length > 4096) throw new Error('WebAppCloudStorageValueInvalid');
          data[k] = v;
          cb?.(null, true);
        },
        getItems: (keys: string[], cb: (e: string | null, v?: Record<string, string>) => void) =>
          cb(null, Object.fromEntries(keys.map((k) => [k, data[k] ?? '']))),
        removeItems: (keys: string[], cb?: (e: string | null, ok?: boolean) => void) => {
          for (const k of keys) delete data[k];
          cb?.(null, true);
        },
        getKeys: (cb: (e: string | null, keys?: string[]) => void) => cb(null, Object.keys(data)),
      },
    };
  }

  it('set / keys / get / remove', async () => {
    const tg = fakeTelegram();
    const cloud = telegramCloud(tg.storage);
    await cloud.set('a', '1');
    expect(await cloud.keys()).toEqual(['a']);
    expect(await cloud.get(['a', 'нет'])).toEqual({ a: '1' });
    await cloud.remove(['a']);
    expect(tg.data).toEqual({});
  });

  it('ошибка, исключение и молчание Telegram — reject, а не зависание', async () => {
    const tg = fakeTelegram();
    await expect(telegramCloud(tg.storage).set('a', 'x'.repeat(5000))).rejects.toThrow('ValueInvalid');
    const failing = { ...tg.storage, getKeys: (cb: (e: string | null) => void) => cb('NETWORK') };
    await expect(telegramCloud(failing).keys()).rejects.toThrow('NETWORK');
    const silent = telegramCloud({ ...tg.storage, getKeys: () => {} }, 3000);
    const pending = expect(silent.keys()).rejects.toThrow('timeout');
    await vi.advanceTimersByTimeAsync(3000);
    await pending;
  });

  it('вся синхронизация поверх «настоящего» API: партия на несколько ключей доезжает и читается', async () => {
    const tg = fakeTelegram();
    const big = match(Array.from({ length: 80 }, () => ({})), { id: 'big' });
    await createCloudSync(telegramCloud(tg.storage), fakeHost(snap({ matches: [big] })).host, opts).pull();
    const fresh = fakeHost(snap());
    await createCloudSync(telegramCloud(tg.storage), fresh.host, opts).pull();
    expect(fresh.get().matches).toEqual([big]);
  });
});

describe('стор приложения ↔ облако', () => {
  const teams = { A: { name: 'Мы', players: ['', ''] as [string, string] }, B: { name: 'Вы', players: ['', ''] as [string, string] } };
  beforeEach(() => {
    localStorage.clear();
    useStore.setState(useStore.getInitialState(), true);
  });

  it('партия уходит в облако, удаление — тоже; навигация облако не дергает', async () => {
    const c = fakeCloud();
    const sync = createCloudSync(c.cloud, storeHost, { debounceMs: 1000 });
    await sync.pull();
    expect(useStore.getState().cloud).toBe('ok');

    const id = useStore.getState().createMatch(teams, klabor, 'A');
    await vi.advanceTimersByTimeAsync(1000);
    expect(decode(c.data).snapshot.matches.map((x) => x.id)).toEqual([id]);

    const writes = c.calls.set.length;
    useStore.getState().go({ name: 'settings' });
    await vi.advanceTimersByTimeAsync(1000);
    expect(c.calls.set.length).toBe(writes);

    useStore.getState().deleteMatch(id);
    await vi.advanceTimersByTimeAsync(1000);
    expect(decode(c.data).snapshot.matches).toEqual([]);
    expect(Object.keys(decode(c.data).snapshot.deleted)).toEqual([id]);
    sync.stop();
  });

  it('новое устройство: партии и тема из облака появляются в сторе и в localStorage', async () => {
    const c = fakeCloud(encode(snap({ matches: [m('a')], prefs: { ...prefs, themeId: 'newyear' }, prefsAt: 5 })));
    const sync = createCloudSync(c.cloud, storeHost);
    await sync.pull();
    expect(useStore.getState().matches.map((x) => x.id)).toEqual(['a']);
    expect(useStore.getState().themeId).toBe('newyear');
    expect(JSON.parse(localStorage.getItem('deberts-notes')!).state.matches).toHaveLength(1);
    sync.stop();
  });

  it('светлая/темная схема: выбор уходит в облако, с другого устройства приходит, «Сбросить» дописывает «Авто»', async () => {
    const c = fakeCloud();
    const sync = createCloudSync(c.cloud, storeHost, { debounceMs: 1000 });
    await sync.pull();
    useStore.getState().patchSettings({ colorScheme: 'dark' });
    await vi.advanceTimersByTimeAsync(1000);
    expect(decode(c.data).snapshot.prefs!.settings.colorScheme).toBe('dark');

    useStore.getState().resetSettings();
    await vi.advanceTimersByTimeAsync(1000);
    expect(decode(c.data).snapshot.prefs!.settings.colorScheme).toBe('auto');
    sync.stop();

    // Другое устройство: в облаке «Светлая», сделанная позже местных правок.
    useStore.setState(useStore.getInitialState(), true);
    useStore.getState().patchSettings({ colorScheme: 'dark' });
    const other = fakeCloud(encode(snap({ prefs: { ...prefs, settings: { ...prefs.settings, colorScheme: 'light' } }, prefsAt: Date.now() + 1 })));
    const sync2 = createCloudSync(other.cloud, storeHost);
    await sync2.pull();
    expect(useStore.getState().settings.colorScheme).toBe('light');
    sync2.stop();
  });

  it('облако от версии до сброса темы (без themeReset) не возвращает старую тему — остается тема по умолчанию', async () => {
    const old = { ...prefs, themeId: 'newyear', settings: { haptics: false, confirmUndo: false, settingsReset: 1 } };
    const c = fakeCloud(encode(snap({ prefs: old, prefsAt: Date.now() + 1000 })));
    const sync = createCloudSync(c.cloud, storeHost);
    await sync.pull();
    expect(useStore.getState().themeId).toBe('telegram');
    sync.stop();
  });

  it('облако от версии до сброса всех настроек (без settingsReset) не возвращает старые настройки', async () => {
    const old = { themeId: 'dark', settings: { haptics: false, confirmUndo: true, themeReset: 1, nextDealerReset: 1, wordInput: 'combos', showKeypad: false }, defaultRules: { ...klabor, target: 501 } };
    const c = fakeCloud(encode(snap({ prefs: old as never, prefsAt: Date.now() + 1000 })));
    const sync = createCloudSync(c.cloud, storeHost, { debounceMs: 1000 });
    await sync.pull();
    expect(useStore.getState().themeId).toBe('telegram');
    expect(useStore.getState().settings).toMatchObject({ haptics: true, wordInput: 'game', showKeypad: true, settingsReset: 1 });
    expect(useStore.getState().defaultRules.target).toBe(1001);
    sync.stop();
  });

  it('облако от версии до включения «Кто сдает следующим» (без nextDealerReset) не выключает его обратно', async () => {
    const old = { ...prefs, settings: { haptics: false, confirmUndo: false, themeReset: 1, settingsReset: 1, showNextDealer: false } };
    const c = fakeCloud(encode(snap({ prefs: old, prefsAt: Date.now() + 1000 })));
    const sync = createCloudSync(c.cloud, storeHost);
    await sync.pull();
    expect(useStore.getState().settings.showNextDealer).toBe(true);
    sync.stop();
  });

  it('из облака пришла удаленная тема «Зеленое сукно» (felt) — в сторе «Как в Telegram», без ошибок', async () => {
    const c = fakeCloud(encode(snap({ matches: [m('a')], prefs: { ...prefs, themeId: 'felt' }, prefsAt: 5 })));
    const sync = createCloudSync(c.cloud, storeHost);
    await sync.pull();
    expect(useStore.getState().matches.map((x) => x.id)).toEqual(['a']);
    expect(useStore.getState().themeId).toBe('telegram');
    sync.stop();
  });

  it('облако не отвечает — статус error, партии на месте', async () => {
    const c = fakeCloud();
    c.state.broken = true;
    const id = useStore.getState().createMatch(teams, klabor, 'A');
    const sync = createCloudSync(c.cloud, storeHost);
    await sync.pull();
    expect(useStore.getState().cloud).toBe('error');
    expect(useStore.getState().matches.map((x) => x.id)).toEqual([id]);
    sync.stop();
  });
});

describe('вошли на сервер: облако — только для настроек', () => {
  it('партии из облака не читаются, локальные в облако не пишутся и старые копии там не стираются; настройки — как раньше', async () => {
    const cloudSide = snap({ matches: [m('fromCloud', { updatedAt: 5 })], prefs: { ...prefs, themeId: 'newyear' }, prefsAt: 9 });
    const c = fakeCloud(encode(cloudSide));
    const h = fakeHost(snap({ matches: [m('local', { updatedAt: 7 })] }));
    let scope: 'all' | 'prefs' = 'prefs';
    const sync = createCloudSync(c.cloud, h.host, { ...opts, scope: () => scope });
    await sync.pull();
    expect(h.get().matches.map((x) => x.id)).toEqual(['local']);
    expect(h.get().prefs.themeId).toBe('newyear');
    expect(c.calls.set.filter((k) => k.startsWith('m_'))).toEqual([]);
    expect(c.calls.remove).toEqual([]);

    h.change({ ...h.get(), prefs: { ...h.get().prefs, themeId: 'telegram' }, prefsAt: 20 });
    await vi.advanceTimersByTimeAsync(1000);
    expect(c.calls.set.every((k) => k.startsWith('s_'))).toBe(true);
    expect(decode(c.data).snapshot.prefs?.themeId).toBe('telegram');
    expect(decode(c.data).snapshot.matches.map((x) => x.id)).toEqual(['fromCloud']);

    // Вышли с сервера — облако снова синхронизирует все.
    scope = 'all';
    await sync.pull();
    expect(h.get().matches.map((x) => x.id).sort()).toEqual(['fromCloud', 'local']);
    expect(decode(c.data).snapshot.matches.map((x) => x.id).sort()).toEqual(['fromCloud', 'local']);
    sync.stop();
  });
});
