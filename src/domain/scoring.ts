import {
  BASE_GAME_POINTS,
  BELLA_POINTS,
  COMBINATION_POINTS,
  other,
  type Hanging,
  type HandInput,
  type HandOutcome,
  type HandResult,
  type Match,
  type Rules,
  type TeamId,
} from './types';
import { applyHanging } from './hanging';

const zero = (): Record<TeamId, number> => ({ A: 0, B: 0 });

export function combosPoints(kinds: readonly (keyof typeof COMBINATION_POINTS)[]): number {
  return kinds.reduce((sum, k) => sum + COMBINATION_POINTS[k], 0);
}

/** Очки в картах команды B — дополнение до 162. */
export function complementCards(cardsA: number): number {
  return BASE_GAME_POINTS - cardsA;
}

export function validateHand(input: HandInput): string[] {
  const errors: string[] = [];
  if (input.ski === null) {
    if (!Number.isInteger(input.cardsA)) errors.push('Очки должны быть целым числом');
    if (input.cardsA < 0 || input.cardsA > BASE_GAME_POINTS) {
      errors.push(`Очки в картах — от 0 до ${BASE_GAME_POINTS}`);
    }
  }
  return errors;
}

/**
 * Подсчёт одной сдачи (2 на 2, клабор).
 *
 * - Каждая команда: карты + свои комбинации (комбинации — только если взяла хоть одну взятку) + белла.
 * - Играющие должны набрать строго больше соперника. Иначе:
 *   - меньше → бэйт: всё уходит соперникам, играющим 0;
 *   - поровну → висяк: соперники записывают своё, играющим пока 0.
 * - Что делать с очками висяка — решает правило из hanging.ts (rules.hanging).
 * - Лыжа (ни одной взятки) — штраф rules.skiPenalty. Штраф за бэйты считается на уровне партии.
 */
export function scoreHand(input: HandInput, rules: Rules, hangingIn: Hanging | null = null): HandResult {
  const cards: Record<TeamId, number> =
    input.ski === null
      ? { A: input.cardsA, B: complementCards(input.cardsA) }
      : input.ski === 'A'
        ? { A: 0, B: BASE_GAME_POINTS }
        : { A: BASE_GAME_POINTS, B: 0 };

  const raw = zero();
  let gameNumber = BASE_GAME_POINTS;
  for (const t of ['A', 'B'] as const) {
    const combos = input.ski === t ? 0 : combosPoints(input.combos[t]);
    const bella = input.bella === t ? BELLA_POINTS : 0;
    raw[t] = cards[t] + combos + bella;
    gameNumber += combos + bella;
  }

  const p = input.playing;
  const o = other(p);
  const scored = zero();
  const penalties = zero();
  if (input.ski) penalties[input.ski] += rules.skiPenalty;

  let outcome: HandOutcome;
  if (raw[p] > raw[o]) {
    outcome = 'made';
    scored[p] = raw[p];
    scored[o] = raw[o];
  } else if (raw[p] < raw[o]) {
    outcome = 'bait';
    scored[o] = raw[p] + raw[o];
  } else {
    outcome = 'hanging';
    scored[o] = raw[o];
  }

  const { bonus, hangingOut } = applyHanging(rules.hanging, { outcome, playing: p, raw, hangingIn });
  scored.A += bonus.A;
  scored.B += bonus.B;

  return { outcome, gameNumber, raw, scored, penalties, hangingOut };
}

export interface ScoresheetRow {
  handId: string;
  index: number;
  playing: TeamId;
  result: HandResult;
  /** Номер бэйта, полученного в этой сдаче (1, 2, 3…), если был. */
  baitNo: number | null;
  /** Нарастающий итог после сдачи. */
  totals: Record<TeamId, number>;
}

export interface MatchState {
  rows: ScoresheetRow[];
  totals: Record<TeamId, number>;
  baits: Record<TeamId, number>;
  hanging: Hanging | null;
  winner: TeamId | null;
}

/** Пересчитывает всю записку по списку сдач. Чистая функция — источник правды для UI. */
export function computeMatch(match: Pick<Match, 'hands' | 'rules'>): MatchState {
  const { rules } = match;
  const totals = zero();
  const baits = zero();
  let hanging: Hanging | null = null;
  let winner: TeamId | null = null;
  const rows: ScoresheetRow[] = [];

  match.hands.forEach((hand, index) => {
    const result = scoreHand(hand.input, rules, hanging);
    hanging = result.hangingOut;

    let baitNo: number | null = null;
    const extra = zero();
    if (result.outcome === 'bait') {
      const p = hand.input.playing;
      baits[p] += 1;
      baitNo = baits[p];
      if (baits[p] >= rules.baitPenaltyFrom) extra[p] += rules.baitPenalty;
    }

    for (const t of ['A', 'B'] as const) {
      totals[t] += result.scored[t] - result.penalties[t] - extra[t];
    }
    result.penalties.A += extra.A;
    result.penalties.B += extra.B;

    rows.push({ handId: hand.id, index, playing: hand.input.playing, result, baitNo, totals: { ...totals } });

    if (winner === null) winner = decideWinner(totals, rules.target);
  });

  return { rows, totals, baits, hanging, winner };
}

/** Побеждает тот, кто первым набрал target; если дошли обе — у кого больше; поровну — играем дальше. */
export function decideWinner(totals: Record<TeamId, number>, target: number): TeamId | null {
  const a = totals.A >= target;
  const b = totals.B >= target;
  if (a && b) return totals.A === totals.B ? null : totals.A > totals.B ? 'A' : 'B';
  if (a) return 'A';
  if (b) return 'B';
  return null;
}
