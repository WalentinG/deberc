// Синхронизация партий с сервером: очередь изменений (outbox) в localStorage и фоновый обмен POST /v1/sync.
// Local-first: сдача всегда сначала пишется в стор (и localStorage), приложение полностью работает без сети;
// сюда попадают только ключи изменённых записей, а на сервер они уходят, когда есть вход и связь.
// Без React и без глобальных объектов — всё снаружи передаётся в createSync (подключение — src/api/index.ts).
//
// Когда идёт обмен: при входе и возврате связи, после записи сдачи (с паузой debounceMs), периодически
// (intervalMs), пока приложение открыто, при возврате в приложение и по кнопке «Синхронизировать сейчас».
//
// Первый обмен на телефоне (или под другим аккаунтом Telegram): всё, что есть на телефоне, ставится в очередь
// целиком — так партии, сыгранные до входа, уезжают на сервер. Курсор — с нуля.

import type { Api, SyncChange } from './client';
import type { KeyValue } from './session';
import { applyRemote, changesFor, diffData, entryKey, everything, type OutboxEntry, type SyncData } from './syncModel';
import type { SyncView } from './syncView';

export const SYNC_KEY = 'dn-sync';

/** Сколько изменений отправляем за один запрос (сервер принимает до 500). */
export const SYNC_BATCH = 200;
/** Пауза после изменения перед отправкой: несколько сдач подряд уходят одним запросом. */
export const SYNC_DEBOUNCE_MS = 2_000;
/** Как часто сверяться с сервером, пока приложение открыто. */
export const SYNC_INTERVAL_MS = 60_000;
/** Предел запросов за один обмен (страницы ответа + пачки очереди). */
const MAX_ROUNDS = 50;

type QueuedEntry = OutboxEntry & { rev: number };

/** Что лежит в localStorage под SYNC_KEY. */
export interface SyncState {
  /** Чей это курсор и очередь (Telegram id). null — синхронизации на этом телефоне ещё не было. */
  userId: number | null;
  /** Курсор сервера: всё до него уже получено. */
  cursor: string;
  lastSyncAt: number | null;
  /** Очередь: ключ записи → что отправить. rev растёт при каждой постановке — чтобы не потерять правку во время отправки. */
  outbox: Record<string, QueuedEntry>;
  rev: number;
}

const emptyState = (userId: number | null = null): SyncState => ({ userId, cursor: '0', lastSyncAt: null, outbox: {}, rev: 0 });

export function loadSyncState(kv: KeyValue): SyncState {
  try {
    const raw = kv.getItem(SYNC_KEY);
    const v = raw ? (JSON.parse(raw) as Partial<SyncState>) : null;
    if (v && typeof v === 'object' && typeof v.cursor === 'string' && v.outbox && typeof v.outbox === 'object') {
      return {
        userId: typeof v.userId === 'number' ? v.userId : null,
        cursor: v.cursor,
        lastSyncAt: typeof v.lastSyncAt === 'number' ? v.lastSyncAt : null,
        outbox: v.outbox,
        rev: typeof v.rev === 'number' ? v.rev : 0,
      };
    }
  } catch {
    /* мусор — начинаем заново: первая выгрузка отправит всё */
  }
  return emptyState();
}

export interface SyncDeps {
  api: Pick<Api, 'sync'>;
  kv: KeyValue;
  /** Запрос с токеном (Account.call): undefined — не получилось (нет входа, нет связи, 401 без перевхода). */
  call: <T>(fn: (token: string) => Promise<T>) => Promise<T | undefined>;
  /** Кто вошёл на этом телефоне; null — не вошли. */
  userId: () => number | null;
  /** Есть ли связь с сервером сейчас (режим «в сети»). */
  online: () => boolean;
  read: () => SyncData;
  write: (data: SyncData) => void;
  /** Подписка на изменения данных стора. */
  subscribe: (cb: (next: SyncData, prev: SyncData) => void) => () => void;
  publish: (view: SyncView) => void;
  now: () => number;
  debounceMs?: number;
  intervalMs?: number;
  batchSize?: number;
  /** Как часто сверяться, пока открыта общая записка (setLive). По умолчанию 3 с. */
  liveIntervalMs?: number;
  /** Владельцы пришедших партий (id → Telegram id): чужие партии — общий доступ. */
  noteOwners?: (owners: Record<string, number>) => void;
  /** Обмен прошёл успешно (после него можно обновить сведения об общем доступе). */
  afterSync?: () => void;
}

export interface Sync {
  /** Обменяться сейчас. force — даже если режим «нет связи» (кнопка). true — получилось. */
  syncNow(force?: boolean): Promise<boolean>;
  /** Обменяться после паузы (несколько изменений подряд — один обмен). */
  schedule(delayMs?: number): void;
  /** «Выйти на этом телефоне»: забыть очередь и курсор. Следующий вход снова выгрузит всё. */
  reset(): void;
  view(): SyncView;
  stop(): void;
  /** Применить изменения, пришедшие не из обмена (ответ на принятие приглашения), не теряя локального. */
  ingest(changes: SyncChange[]): void;
  /** Убрать партии с телефона без отметки об удалении (доступ к ним отозвали — на сервере они живы). */
  prune(matchIds: string[]): void;
  /** Живой режим: пока открыта общая записка, сверяться часто (liveIntervalMs). */
  setLive(on: boolean): void;
}

/** Сверка в живом режиме (открыта общая записка): короткий опрос — просто и надёжно за любым прокси. */
export const SYNC_LIVE_INTERVAL_MS = 3_000;

export function createSync(deps: SyncDeps): Sync {
  const { debounceMs = SYNC_DEBOUNCE_MS, intervalMs = SYNC_INTERVAL_MS, batchSize = SYNC_BATCH, liveIntervalMs = SYNC_LIVE_INTERVAL_MS } = deps;
  let live: ReturnType<typeof setInterval> | null = null;
  let state = loadSyncState(deps.kv);
  let phase: SyncView['phase'] = 'idle';
  let applying = false;
  let running: Promise<boolean> | null = null;
  let again = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const save = () => {
    try {
      deps.kv.setItem(SYNC_KEY, JSON.stringify(state));
    } catch {
      /* нет места — очередь останется в памяти до следующего запуска; первая выгрузка всё равно отправит всё */
    }
  };

  const view = (): SyncView => {
    const user = deps.userId();
    const mine = user !== null && state.userId === user;
    return {
      enabled: user !== null,
      phase: user === null ? 'idle' : phase,
      lastSyncAt: mine ? state.lastSyncAt : null,
      // Ещё не выгружались под этим аккаунтом — ждут отправки все партии телефона.
      pending: mine ? Object.keys(state.outbox).length : user !== null ? everything(deps.read(), 0).length : 0,
    };
  };
  const publish = () => deps.publish(view());

  const enqueue = (entries: OutboxEntry[]) => {
    for (const e of entries) {
      const key = entryKey(e);
      const prev = state.outbox[key];
      state.rev += 1;
      // «Со всеми сдачами» не теряем, пока не отправили.
      state.outbox[key] = { ...e, all: e.all || prev?.all || undefined, rev: state.rev };
      if (!state.outbox[key]!.all) delete state.outbox[key]!.all;
    }
    if (entries.length > 0) save();
  };

  const unsubscribe = deps.subscribe((next, prev) => {
    if (applying) return; // пришло с сервера — отправлять обратно не нужно
    // Очередь копим, только если на этом телефоне уже синхронизировались; до первого входа выгрузка отправит всё.
    if (state.userId === null) {
      if (deps.userId() !== null) publish();
      return;
    }
    const entries = diffData(prev, next, deps.now());
    if (entries.length === 0) return;
    enqueue(entries);
    publish();
    schedule();
  });

  function schedule(delayMs = debounceMs) {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      if (deps.online()) void syncNow();
    }, delayMs);
  }

  const interval = setInterval(() => {
    if (deps.online()) void syncNow();
  }, intervalMs);

  function syncNow(force = false): Promise<boolean> {
    if (running) {
      again = true;
      return running;
    }
    if (!force && !deps.online()) return Promise.resolve(false);
    running = run().finally(() => {
      running = null;
      if (again) {
        again = false;
        if (deps.online()) void syncNow();
      }
    });
    return running;
  }

  async function run(): Promise<boolean> {
    const user = deps.userId();
    if (user === null) return false;
    if (state.userId !== user) {
      // Первый обмен на этом телефоне или другой аккаунт: всё локальное — на сервер, курсор с нуля.
      state = emptyState(user);
      enqueue(everything(deps.read(), deps.now()));
      save();
    }
    phase = 'syncing';
    publish();

    for (let round = 0; round < MAX_ROUNDS; round++) {
      const data = deps.read();
      const byId = new Map(data.matches.map((m) => [m.id, m]));
      const sent: [string, number][] = [];
      const changes: SyncChange[] = [];
      for (const [key, entry] of Object.entries(state.outbox)) {
        const part = changesFor(entry, data, byId);
        if (sent.length > 0 && changes.length + part.length > batchSize) break;
        changes.push(...part);
        sent.push([key, entry.rev]);
      }
      const cursor = state.cursor;
      const res = await deps.call((token) => deps.api.sync(token, { cursor, changes }));
      if (!res || deps.userId() !== user) {
        phase = 'error';
        publish();
        return false;
      }
      // Отправленное — из очереди, если его не успели изменить снова во время запроса.
      for (const [key, rev] of sent) if (state.outbox[key]?.rev === rev) delete state.outbox[key];

      applyIncoming(res.changes);
      state.cursor = res.cursor;
      save();
      publish();
      if (!res.hasMore && Object.keys(state.outbox).length === 0) break;
    }

    state.lastSyncAt = deps.now();
    save();
    phase = 'idle';
    publish();
    deps.afterSync?.();
    return true;
  }

  /** Пришедшее с сервера — в стор (не ставя обратно в очередь); локальное новее — снова в очередь. */
  function applyIncoming(changes: SyncChange[]) {
    const owners: Record<string, number> = {};
    for (const c of changes) if (c.type === 'match' && typeof c.ownerId === 'number') owners[c.id] = c.ownerId;
    if (Object.keys(owners).length > 0) deps.noteOwners?.(owners);
    const pending = new Map(Object.entries(state.outbox));
    const applied = applyRemote(deps.read(), changes, pending, deps.now());
    if (applied.changed) {
      applying = true;
      try {
        deps.write({ matches: applied.matches, deleted: applied.deleted });
      } finally {
        applying = false;
      }
    }
    enqueue(applied.repush);
  }

  return {
    syncNow,
    schedule,
    reset() {
      state = emptyState();
      phase = 'idle';
      try {
        deps.kv.removeItem(SYNC_KEY);
      } catch {
        /* ничего */
      }
      publish();
    },
    view,
    stop() {
      if (timer) clearTimeout(timer);
      clearInterval(interval);
      if (live) clearInterval(live);
      live = null;
      unsubscribe();
    },
    ingest(changes) {
      applyIncoming(changes);
      save();
      publish();
    },
    prune(matchIds) {
      const drop = new Set(matchIds);
      const data = deps.read();
      if (!data.matches.some((m) => drop.has(m.id))) return;
      applying = true;
      try {
        deps.write({ matches: data.matches.filter((m) => !drop.has(m.id)), deleted: data.deleted });
      } finally {
        applying = false;
      }
      // Неотправленные правки этих партий сервер всё равно не примет.
      for (const key of Object.keys(state.outbox)) {
        const e = state.outbox[key]!;
        if (drop.has(e.t === 'm' ? e.id : e.m!)) delete state.outbox[key];
      }
      save();
      publish();
    },
    setLive(on) {
      if (on && !live) {
        live = setInterval(() => {
          const visible = typeof document === 'undefined' || document.visibilityState !== 'hidden';
          if (visible && deps.online()) void syncNow();
        }, liveIntervalMs);
      } else if (!on && live) {
        clearInterval(live);
        live = null;
      }
    },
  };
}
