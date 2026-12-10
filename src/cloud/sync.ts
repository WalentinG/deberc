// Синхронизация с облаком: при старте читаем облако и сливаем с локальным, дальше дописываем изменения.
// Интерфейс никогда не ждёт облако: всё идёт в фоне, а localStorage остаётся быстрой копией и запасным вариантом.
// Ошибка облака ничего не ломает и не стирает — просто пробуем позже.

import { decode, diff, encode, isOurKey, sameKV, type KV, type Snapshot } from './codec';
import { merge } from './merge';

/** Облако как «ключ → значение» на промисах (обёртка над Telegram CloudStorage — telegramCloud.ts). */
export interface KeyValueCloud {
  keys(): Promise<string[]>;
  get(keys: string[]): Promise<KV>;
  set(key: string, value: string): Promise<void>;
  remove(keys: string[]): Promise<void>;
}

/** Откуда берём локальные данные и куда кладём слитые (в приложении — zustand-стор). */
export interface SyncHost {
  read(): Snapshot;
  write(snapshot: Snapshot): void;
  /** Зовёт cb при каждом изменении данных; возвращает отписку. */
  subscribe(cb: () => void): () => void;
  onStatus(status: 'ok' | 'error'): void;
}

export interface SyncOptions {
  /** Пауза перед записью: несколько правок подряд уходят одним разом. */
  debounceMs?: number;
  /** Через сколько повторить после ошибки. */
  retryMs?: number;
  now?: () => number;
  /**
   * Что синхронизировать: all — всё (партии и настройки); prefs — только настройки. prefs — когда вошли на сервер:
   * партии тогда синхронизирует сервер (src/api/sync.ts), а облако их не читает и не пишет (и не стирает старые копии).
   */
  scope?: () => CloudScope;
}

export type CloudScope = 'all' | 'prefs';

/** Ключ облака с настройками (s_0, s_1…). */
const isPrefsKey = (key: string) => /^s_\d+$/.test(key);

const GET_BATCH = 100;

export function createCloudSync(cloud: KeyValueCloud, host: SyncHost, options: SyncOptions = {}) {
  const { debounceMs = 1500, retryMs = 30_000, now = Date.now, scope = () => 'all' as CloudScope } = options;
  /** Что, по нашим сведениям, лежит в облаке. null — облако ещё не прочитано: до этого ничего туда не пишем. */
  let known: KV | null = null;
  let queue: Promise<void> = Promise.resolve();
  let debounce: ReturnType<typeof setTimeout> | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;

  /** Читает облако, сливает с локальным и дописывает в облако то, чего там не хватает. */
  async function pull(): Promise<void> {
    const keys = (await cloud.keys()).filter(isOurKey);
    const raw: KV = {};
    for (let i = 0; i < keys.length; i += GET_BATCH) Object.assign(raw, await cloud.get(keys.slice(i, i + GET_BATCH)));
    const { snapshot, understood } = decode(raw);

    // Между read и write нет await — локальные правки не потеряются.
    const local = host.read();
    const merged = merge(local, scope() === 'all' ? snapshot : { ...snapshot, matches: [], deleted: {} }, now());
    if (!sameKV(encode(local), encode(merged))) host.write(merged);
    known = understood;
    await push();
  }

  /** Записывает в облако разницу между локальным состоянием и тем, что там уже есть. */
  async function push(): Promise<void> {
    if (!known) return;
    const all = scope() === 'all';
    const d = diff(known, encode(host.read()));
    const set = all ? d.set : d.set.filter(([key]) => isPrefsKey(key));
    const remove = all ? d.remove : d.remove.filter(isPrefsKey);
    for (const [key, value] of set) {
      await cloud.set(key, value);
      known[key] = value;
    }
    if (remove.length > 0) {
      await cloud.remove(remove);
      for (const key of remove) delete known[key];
    }
  }

  /** Задачи идут строго по очереди; ошибка не рвёт очередь, а назначает повтор. */
  function enqueue(task: () => Promise<void>): Promise<void> {
    queue = queue.then(async () => {
      if (stopped) return;
      try {
        await task();
        host.onStatus('ok');
      } catch {
        host.onStatus('error');
        clearTimeout(retry);
        retry = setTimeout(() => void enqueue(known ? push : pull), retryMs);
      }
    });
    return queue;
  }

  const unsubscribe = host.subscribe(() => {
    clearTimeout(debounce);
    debounce = setTimeout(() => void enqueue(push), debounceMs);
  });

  return {
    /** Первое чтение облака (и повторное — когда приложение снова открыли). */
    pull: () => enqueue(pull),
    /** Записать накопленное сразу, не дожидаясь паузы (приложение сворачивают). */
    flush: () => {
      clearTimeout(debounce);
      return enqueue(push);
    },
    stop: () => {
      stopped = true;
      clearTimeout(debounce);
      clearTimeout(retry);
      unsubscribe();
    },
  };
}
