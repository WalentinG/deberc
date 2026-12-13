// Запомненные имена игроков: берем из сохраненных партий — отдельного списка нет (старые партии работают сразу).

import type { Match } from './types';

export interface KnownPlayer {
  name: string;
  /** Telegram id, если игрока выбирали по аватарке. */
  userId: number | null;
  /** Когда играли в последний раз (createdAt самой свежей партии с этим именем). */
  lastPlayedAt: number;
  /** В скольких партиях встречался. */
  games: number;
}

/** «Игрок 1» / «Гравець 3» — имя по умолчанию, запоминать нечего. */
const DEFAULT_NAME = /^(Игрок|Гравець) \d$/;
const key = (name: string) => name.trim().toLocaleLowerCase();

/**
 * Имена из партий: сначала те, с кем играли позже (последний состав — в порядке мест), при равенстве — кто чаще.
 * Регистр не различаем («саша» и «Саша» — один игрок, пишем как в самой свежей партии).
 */
export function knownPlayers(matches: readonly Pick<Match, 'createdAt' | 'teams'>[]): KnownPlayer[] {
  const byName = new Map<string, KnownPlayer>();
  for (const m of [...matches].sort((a, b) => b.createdAt - a.createdAt)) {
    for (const team of [m.teams.A, m.teams.B]) {
      team.players.forEach((raw, i) => {
        const name = raw.trim();
        if (!name || DEFAULT_NAME.test(name)) return;
        const userId = team.userIds?.[i] ?? null;
        const seen = byName.get(key(name));
        if (seen) {
          seen.games += 1;
          if (seen.userId === null) seen.userId = userId;
        } else byName.set(key(name), { name, userId, lastPlayedAt: m.createdAt, games: 1 });
      });
    }
  }
  // Сортировка устойчивая: внутри одной партии остается порядок мест.
  return [...byName.values()].sort((a, b) => b.lastPlayedAt - a.lastPlayedAt || b.games - a.games);
}

/**
 * Что предложить в поле: имена, которые начинаются с набранного, кроме уже сидящих на других местах
 * и кроме самого набранного (точное совпадение предлагать незачем).
 */
export function suggestPlayers<T extends { name: string; userId: number | null }>(
  all: readonly T[],
  typed: string,
  taken: { names: readonly string[]; userIds: readonly (number | null)[] },
): T[] {
  const q = key(typed);
  const names = new Set(taken.names.map(key).filter(Boolean));
  const ids = new Set(taken.userIds.filter((id): id is number => id !== null));
  return all.filter((p) => {
    const k = key(p.name);
    return k.startsWith(q) && k !== q && !names.has(k) && !(p.userId !== null && ids.has(p.userId));
  });
}
