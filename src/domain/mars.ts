import { computeMatch, type MatchState } from './scoring';
import { other, type Match } from './types';

/** «Марс»: проигравшие набрали МЕНЬШЕ этой доли цели (1001 → 500 и меньше, 501 → 250 и меньше). */
export const MARS_SHARE = 0.5;

export type MarsInput = Pick<Match, 'hands' | 'rules' | 'start'>;

/** Марс по итоговому счёту проигравших: счёт × 2 < цели. */
export const isMarsScore = (loserScore: number, target: number): boolean => loserScore < target * MARS_SHARE;

/**
 * «Марс»: партия выиграна, а проигравшие не набрали и половины цели
 * (итог × 2 < цели: при 1001 — 500 и меньше, при 501 — 250 и меньше, при 1000 — 499 и меньше).
 * Счёт — итоговый, с начальным счётом и штрафами. Без победителя марса нет.
 * От марса зависят ачивка (achievements.ts) и расчёт (stake.ts).
 */
export function isMars(match: MarsInput, state: MatchState = computeMatch(match)): boolean {
  if (state.winner === null) return false;
  return isMarsScore(state.totals[other(state.winner)], match.rules.target);
}
