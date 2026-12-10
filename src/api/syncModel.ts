// Синхронизация партий с сервером — чистая часть: что изменилось в сторе, что отправить, как применить пришедшее.
// Без React, localStorage и сети (их связывает sync.ts). Контракт — docs/API.md → «Синхронизация».
//
// Записи на сервере: партия без сдач (match), каждая сдача отдельно (hand), группа — серия/круговая (group;
// её создаёт сервер по seriesId / roundRobin.id партии, телефон групп не шлёт). Слияние — по записям,
// «новее побеждает» по updatedAt; удаление — тоже запись (tombstone).
//
// Очередь (outbox) хранит не содержимое, а КЛЮЧИ изменённых записей: что именно отправить, берём из стора
// в момент отправки — так уходит самое свежее, а очередь маленькая.

import type { Hand, Match } from '../domain/types';
import type { SyncChange } from './client';

/** Запись очереди. m — партия (all: вместе со всеми сдачами — первая выгрузка или новая партия), h — сдача. */
export interface OutboxEntry {
  t: 'm' | 'h';
  id: string;
  /** Партия сдачи (t = 'h'). */
  m?: string;
  /** Партию отправить со всеми сдачами. */
  all?: boolean;
  /** Когда поставили в очередь; для удалённой сдачи — время удаления. */
  at: number;
}

export const matchKey = (id: string) => `m:${id}`;
export const handKey = (matchId: string, id: string) => `h:${matchId}:${id}`;
export const entryKey = (e: Pick<OutboxEntry, 't' | 'id' | 'm'>) => (e.t === 'm' ? matchKey(e.id) : handKey(e.m!, e.id));

/** Данные, которые синхронизируются (часть стора). */
export interface SyncData {
  matches: Match[];
  /** Удалённые партии: id → когда удалили. */
  deleted: Record<string, number>;
}

/** Время записи партии / сдачи (у старых сохранений полей может не быть). */
export const matchAt = (m: Match): number => m.updatedAt ?? m.createdAt;
export const handAt = (h: Hand): number => h.updatedAt ?? h.createdAt;

/** Партия для сервера: всё, кроме id, сдач и времени записи. */
export function matchData(m: Match): Record<string, unknown> {
  const { id: _id, hands: _hands, updatedAt: _at, ...rest } = m;
  return rest as Record<string, unknown>;
}

export const handData = (h: Hand): Record<string, unknown> => ({ input: h.input, createdAt: h.createdAt });

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Что поменялось в сторе между двумя состояниями — ключи для очереди. Сравниваем по ссылкам, а при разных
 * ссылках — по содержимому (перечитанный из localStorage стор не должен ставить в очередь всё подряд).
 */
export function diffData(prev: SyncData, next: SyncData, now: number): OutboxEntry[] {
  if (prev.matches === next.matches && prev.deleted === next.deleted) return [];
  const out: OutboxEntry[] = [];
  const before = new Map(prev.matches.map((m) => [m.id, m]));
  const after = new Set<string>();
  for (const m of next.matches) {
    after.add(m.id);
    const old = before.get(m.id);
    if (old === m) continue;
    if (!old) {
      out.push({ t: 'm', id: m.id, all: true, at: now });
      continue;
    }
    if (matchAt(old) !== matchAt(m) || !sameJson(matchData(old), matchData(m))) out.push({ t: 'm', id: m.id, at: now });
    if (old.hands === m.hands) continue;
    const oldHands = new Map(old.hands.map((h) => [h.id, h]));
    const kept = new Set<string>();
    for (const h of m.hands) {
      kept.add(h.id);
      const was = oldHands.get(h.id);
      if (was !== h && (!was || handAt(was) !== handAt(h) || !sameJson(handData(was), handData(h)))) {
        out.push({ t: 'h', id: h.id, m: m.id, at: now });
      }
    }
    for (const h of old.hands) if (!kept.has(h.id)) out.push({ t: 'h', id: h.id, m: m.id, at: now });
  }
  for (const m of prev.matches) if (!after.has(m.id)) out.push({ t: 'm', id: m.id, at: next.deleted[m.id] ?? now });
  return out;
}

/** Всё, что есть на телефоне, — для первой выгрузки на сервер (партии со сдачами и отметки об удалении). */
export function everything(data: SyncData, now: number): OutboxEntry[] {
  const live = new Set(data.matches.map((m) => m.id));
  return [
    ...data.matches.map((m): OutboxEntry => ({ t: 'm', id: m.id, all: true, at: now })),
    ...Object.entries(data.deleted)
      .filter(([id]) => !live.has(id))
      .map(([id, at]): OutboxEntry => ({ t: 'm', id, at })),
  ];
}

/** Изменения для отправки по записи очереди — из текущего стора. Сколько их (партия со сдачами — много). */
export function changesFor(entry: OutboxEntry, data: SyncData, byId?: Map<string, Match>): SyncChange[] {
  const find = (id: string) => (byId ? byId.get(id) : data.matches.find((m) => m.id === id));
  if (entry.t === 'm') {
    const m = find(entry.id);
    if (!m) return [{ type: 'match', id: entry.id, updatedAt: data.deleted[entry.id] ?? entry.at, deleted: true }];
    const own: SyncChange = { type: 'match', id: m.id, updatedAt: matchAt(m), data: matchData(m) };
    if (!entry.all) return [own];
    return [own, ...m.hands.map((h) => handChange(m.id, h))];
  }
  const m = find(entry.m!);
  if (!m) return []; // партию удалили — её отметка уйдёт своей записью
  const h = m.hands.find((x) => x.id === entry.id);
  return [h ? handChange(m.id, h) : { type: 'hand', id: entry.id, matchId: m.id, updatedAt: entry.at, deleted: true }];
}

const handChange = (matchId: string, h: Hand): SyncChange => ({ type: 'hand', id: h.id, matchId, updatedAt: handAt(h), data: handData(h) });

/** Сдачи по порядку записи (как в сторе). */
const byCreated = (a: Hand, b: Hand) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export interface ApplyResult extends SyncData {
  /** Что-то поменялось (иначе стор не трогаем). */
  changed: boolean;
  /** Локальное новее пришедшего, но не в очереди — отправить снова, чтобы сервер догнал. */
  repush: OutboxEntry[];
}

/**
 * Применяет изменения с сервера к стору, не теряя локальных несинхронизированных правок.
 * По каждой записи: локальное новее — остаётся (и, если его нет в очереди, отправляется снова);
 * равное время — остаётся локальное, если оно ждёт отправки, иначе берём серверное; пришедшее новее — берём его.
 * pending — очередь по ключам (entryKey).
 */
export function applyRemote(data: SyncData, incoming: SyncChange[], pending: ReadonlyMap<string, OutboxEntry>, now: number): ApplyResult {
  const matches = new Map(data.matches.map((m) => [m.id, m]));
  const deleted = { ...data.deleted };
  const repush: OutboxEntry[] = [];
  let changed = false;

  /** true — оставить локальное. */
  const keepLocal = (key: string, localAt: number | undefined, remoteAt: number, again: OutboxEntry): boolean => {
    if (localAt === undefined) return false;
    const queued = pending.has(key);
    if (localAt > remoteAt) {
      if (!queued) repush.push(again);
      return true;
    }
    return localAt === remoteAt && queued;
  };

  for (const c of incoming) {
    if (c.type !== 'match') continue;
    const local = matches.get(c.id);
    const localAt = local ? matchAt(local) : deleted[c.id];
    if (keepLocal(matchKey(c.id), localAt, c.updatedAt, { t: 'm', id: c.id, at: now })) continue;
    if (c.deleted) {
      if (local) matches.delete(c.id);
      if (local || deleted[c.id] !== c.updatedAt) changed = true;
      deleted[c.id] = c.updatedAt;
      continue;
    }
    if (!c.data) continue;
    const next = { ...(c.data as Omit<Match, 'id' | 'hands'>), id: c.id, hands: local?.hands ?? [], updatedAt: c.updatedAt } as Match;
    if (local && matchAt(local) === c.updatedAt && sameJson(matchData(local), matchData(next))) continue;
    matches.set(c.id, next);
    delete deleted[c.id];
    changed = true;
  }

  for (const c of incoming) {
    if (c.type !== 'hand' || !c.matchId) continue;
    const m = matches.get(c.matchId);
    if (!m) continue; // партии нет (удалена здесь) — сдача не нужна
    const key = handKey(m.id, c.id);
    const local = m.hands.find((h) => h.id === c.id);
    // Сдачу удалили здесь и ещё не отправили: время удаления — в очереди.
    const localAt = local ? handAt(local) : pending.get(key)?.at;
    if (keepLocal(key, localAt, c.updatedAt, { t: 'h', id: c.id, m: m.id, at: now })) continue;
    let hands: Hand[];
    if (c.deleted) {
      if (!local) continue;
      hands = m.hands.filter((h) => h.id !== c.id);
    } else {
      const d = c.data as { input?: Hand['input']; createdAt?: number } | undefined;
      if (!d?.input) continue;
      const hand: Hand = { id: c.id, input: d.input, createdAt: d.createdAt ?? c.updatedAt, updatedAt: c.updatedAt };
      if (local && handAt(local) === c.updatedAt && sameJson(handData(local), handData(hand))) continue;
      hands = (local ? m.hands.map((h) => (h.id === c.id ? hand : h)) : [...m.hands, hand]).sort(byCreated);
    }
    matches.set(m.id, { ...m, hands });
    changed = true;
  }

  if (!changed) return { matches: data.matches, deleted: data.deleted, changed, repush };
  // В сторе новые партии идут первыми.
  const list = [...matches.values()].sort((a, b) => b.createdAt - a.createdAt);
  return { matches: list, deleted, changed, repush };
}
