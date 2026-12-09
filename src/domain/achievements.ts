import { computeMatch, type MatchState } from './scoring';
import { matchStats, type MatchStats } from './stats';
import { other, type Match, type Rules, type TeamId } from './types';

/**
 * Ачивки — маленькие значки в конце партии. Выводятся только из записанных сдач.
 *
 * Чтобы добавить ачивку — одна новая запись в `ACHIEVEMENTS` (+ перевод названия и описания в i18n/uk.ts,
 * тест в achievements.test.ts и строка в docs/FEATURES.md). Значок — по желанию: `icon` из готовых,
 * либо новый в components/AchievementBadges.tsx. Порядок в списке — порядок показа.
 */

// ---- Пороги (менять здесь) ----

/** «Марс»: проигравшие набрали МЕНЬШЕ этой доли цели (1001 → 500 и меньше, 501 → 250 и меньше). */
export const MARS_SHARE = 0.5;
/** «Без бэйтов»: минимум сдач, где пара играла, — чтобы не давать значок за пару сдач. */
export const NO_BAITS_MIN_PLAYED = 4;
/** «Камбэк»: победители отставали не меньше чем на эту долю цели (1001 → 301 очко и больше). */
export const COMEBACK_SHARE = 0.3;
/** «Белла-мастер»: минимум белл (и строго больше, чем у соперников). */
export const BELLA_MASTER_MIN = 3;
/** «Счастливчики»: победили с разницей не больше стольких очков. */
export const LUCKY_MARGIN = 20;

type MarsInput = Pick<Match, 'hands' | 'rules' | 'start'>;

/** Всё, что видит проверка ачивки. Партия закончена, победитель есть. */
export interface AchievementContext {
  /** Пара, для которой проверяем. */
  team: TeamId;
  winner: TeamId;
  loser: TeamId;
  rules: Rules;
  /** Партия целиком — для готовых проверок вроде `isMars(c.match, c.state)`. */
  match: MarsInput;
  stats: MatchStats;
  state: MatchState;
}

/** Готовые значки (рисуются в components/AchievementBadges.tsx). Не задан — общий значок-медаль. */
export type AchievementIcon = 'mars' | 'dry' | 'shield' | 'comeback' | 'ski' | 'bella' | 'lucky' | 'bolt' | 'medal';

/** good — заслуга, soft — мягкая анти-ачивка (без злорадства). */
export type AchievementTone = 'good' | 'soft';

export interface AchievementDef {
  id: string;
  /** Короткое название на языке игроков (по-русски; перевод — через t()). */
  title: string;
  /** За что дали — одна фраза. */
  description: string;
  icon?: AchievementIcon;
  tone?: AchievementTone;
  test: (ctx: AchievementContext) => boolean;
}

/**
 * «Марс»: партия выиграна, а проигравшие не набрали и половины цели
 * (итог × 2 < цели: при 1001 — 500 и меньше, при 501 — 250 и меньше, при 1000 — 499 и меньше).
 * Счёт — итоговый, с начальным счётом и штрафами. Без победителя марса нет.
 */
export function isMars(match: MarsInput, state: MatchState = computeMatch(match)): boolean {
  if (state.winner === null) return false;
  return state.totals[other(state.winner)] < match.rules.target * MARS_SHARE;
}

const isWinner = (c: AchievementContext) => c.team === c.winner;
const loserScore = (c: AchievementContext) => c.state.totals[c.loser];

export const ACHIEVEMENTS = [
  {
    id: 'dry',
    title: 'Всухую',
    description: 'Соперники закончили партию на нуле или в минусе.',
    icon: 'dry',
    test: (c) => isWinner(c) && loserScore(c) <= 0,
  },
  {
    id: 'mars',
    title: 'Марс',
    description: 'Соперники не набрали и половины партии.',
    icon: 'mars',
    // «Всухую» сильнее марса — два значка за одно и то же не даём.
    test: (c) => isWinner(c) && loserScore(c) > 0 && isMars(c.match, c.state),
  },
  {
    id: 'comeback',
    title: 'Камбэк',
    description: 'Победили, хотя сильно отставали по ходу партии.',
    icon: 'comeback',
    test: (c) => isWinner(c) && c.stats.teams[c.team].maxDeficit >= c.rules.target * COMEBACK_SHARE,
  },
  {
    id: 'lucky',
    title: 'Счастливчики',
    description: 'Победили с минимальным перевесом.',
    icon: 'lucky',
    test: (c) => isWinner(c) && c.state.totals[c.winner] - loserScore(c) <= LUCKY_MARGIN,
  },
  {
    id: 'noBaits',
    title: 'Без бэйтов',
    description: 'Ни одного бэйта за всю партию.',
    icon: 'shield',
    test: (c) => c.stats.teams[c.team].baits === 0 && c.stats.teams[c.team].handsPlayed >= NO_BAITS_MIN_PLAYED,
  },
  {
    id: 'skiers',
    title: 'Лыжники',
    description: 'Отправили соперников на лыжу.',
    icon: 'ski',
    test: (c) => c.stats.teams[other(c.team)].skis > 0,
  },
  {
    id: 'bellaMaster',
    title: 'Белла-мастер',
    description: 'Больше всех белл за партию.',
    icon: 'bella',
    test: (c) =>
      c.stats.teams[c.team].bellas >= BELLA_MASTER_MIN && c.stats.teams[c.team].bellas > c.stats.teams[other(c.team)].bellas,
  },
  {
    id: 'threeBolts',
    title: 'Три болта',
    description: 'Доигрались до штрафа за бэйты.',
    icon: 'bolt',
    tone: 'soft',
    test: (c) => c.stats.teams[c.team].baitPenalties > 0,
  },
] as const satisfies readonly AchievementDef[];

export type AchievementId = (typeof ACHIEVEMENTS)[number]['id'];

const BY_ID = new Map<string, AchievementDef>(ACHIEVEMENTS.map((a) => [a.id, a]));

/** Описание ачивки по id (название, описание, значок). */
export const achievementDef = (id: AchievementId): AchievementDef => BY_ID.get(id)!;

/**
 * Ачивки каждой пары — списком id в порядке `ACHIEVEMENTS`.
 * Только для законченной партии с победителем; иначе у обеих пар пусто.
 */
export function achievements(match: Pick<Match, 'hands' | 'rules' | 'start' | 'finishedAt'>): Record<TeamId, AchievementId[]> {
  const result: Record<TeamId, AchievementId[]> = { A: [], B: [] };
  if (match.finishedAt === null) return result;
  const state = computeMatch(match);
  if (state.winner === null) return result;
  const stats = matchStats(match, state);
  const base = { winner: state.winner, loser: other(state.winner), rules: match.rules, match, stats, state };
  for (const team of ['A', 'B'] as const) {
    result[team] = ACHIEVEMENTS.filter((a) => a.test({ ...base, team })).map((a) => a.id);
  }
  return result;
}
