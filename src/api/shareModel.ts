// Общий доступ — чистая часть: что телефон знает об общих партиях (роль, участники), кто может писать,
// что убрать с телефона, когда доступ отозвали. Без React и сети; подключение — src/api/share.ts.

import type { Match } from '../domain/types';
import type { Person, PlayedWith, Role, SharedInfo } from './client';

export interface SharedEntry {
  role: Role;
  ownerId: number;
  /** Все, у кого есть доступ (владелец первым). */
  userIds: number[];
}

/** Сохраняется в сторе (persist) — чтобы права и аватарки работали и без сети. */
export interface SharedState {
  /** Общие партии (где кроме меня кто-то есть или партия чужая). */
  matches: Record<string, SharedEntry>;
  /** Общие серии и круговые. */
  groups: Record<string, SharedEntry & { kind: 'series' | 'roundRobin' }>;
  users: Record<string, Person>;
  /** Владельцы партий из синхронизации: чужая партия без сведений о доступе — пока только смотреть. */
  owners: Record<string, number>;
  /** Чей это кэш (Telegram id); другой аккаунт — кэш не наш. */
  userId: number | null;
}

export const EMPTY_SHARED: SharedState = { matches: {}, groups: {}, users: {}, owners: {}, userId: null };

/** Ответ GET /v1/shared → то, что храним. Владельцы из синхронизации сохраняются. */
export function sharedFromInfo(info: SharedInfo, prev: SharedState, userId: number): SharedState {
  const owners = prev.userId === userId ? { ...prev.owners } : {};
  const matches: SharedState['matches'] = {};
  for (const m of info.matches) {
    matches[m.id] = { role: m.role, ownerId: m.ownerId, userIds: m.userIds };
    owners[m.id] = m.ownerId;
  }
  const groups: SharedState['groups'] = {};
  for (const g of info.groups) groups[g.id] = { kind: g.kind, role: g.role, ownerId: g.ownerId, userIds: g.userIds };
  const users: SharedState['users'] = {};
  for (const u of info.users) users[String(u.id)] = u;
  return { matches, groups, users, owners, userId };
}

/**
 * Моя роль в партии. Без сервера и для своих партий — owner. Чужая партия: роль из /v1/shared, иначе — роль в её
 * группе; если сведений нет совсем (только что пришла) — viewer, пока не узнаем (лучше не дать записать, чем отказ сервера).
 */
export function roleOf(shared: SharedState, me: number | null, match: Pick<Match, 'id' | 'seriesId' | 'roundRobin'>): Role {
  if (me === null || shared.userId !== me) return 'owner';
  const known = shared.matches[match.id];
  if (known) return known.role;
  const owner = shared.owners[match.id];
  if (owner === undefined || owner === me) return 'owner';
  for (const g of [match.seriesId, match.roundRobin?.id]) {
    const group = g ? shared.groups[g] : undefined;
    if (group) return group.role;
  }
  return 'viewer';
}

export const canWrite = (role: Role): boolean => role !== 'viewer';

/** Роль в серии или круговой: из /v1/shared; иначе — самая слабая роль среди её партий (своя группа — owner). */
export function groupRoleOf(shared: SharedState, me: number | null, groupId: string, matches: readonly Pick<Match, 'id' | 'seriesId' | 'roundRobin'>[]): Role {
  if (me === null || shared.userId !== me) return 'owner';
  const known = shared.groups[groupId];
  if (known) return known.role;
  const roles = matches.map((m) => roleOf(shared, me, m));
  if (roles.includes('viewer')) return 'viewer';
  if (roles.includes('editor')) return 'editor';
  return 'owner';
}

/** Партии, к которым доступ был не мой (чужие) и пропал: убрать с телефона. Только те, что есть на телефоне. */
export function revokedMatches(prev: SharedState, next: SharedState, me: number, localIds: readonly string[]): string[] {
  if (prev.userId !== me) return [];
  const local = new Set(localIds);
  return Object.entries(prev.matches)
    .filter(([id, e]) => e.ownerId !== me && !next.matches[id] && local.has(id))
    .map(([id]) => id);
}

/** Участники общей партии кроме меня — для аватарок на главной. Своя партия без участников — []. */
export function otherParticipants(shared: SharedState, me: number | null, matchId: string): Person[] {
  if (me === null || shared.userId !== me) return [];
  const e = shared.matches[matchId];
  if (!e) return [];
  return e.userIds.filter((id) => id !== me).map((id) => shared.users[String(id)]).filter((p): p is Person => Boolean(p));
}

/** Кэш «С кем играл»: только люди с id и именем. */
export const cleanPeople = (list: readonly PlayedWith[]): PlayedWith[] => list.filter((p) => typeof p.id === 'number' && typeof p.firstName === 'string');

/** Короткое имя для слота игрока: имя из Telegram (до 16 знаков, как поле игрока). */
export const playerName = (p: Pick<Person, 'firstName'>): string => p.firstName.trim().slice(0, 16);
