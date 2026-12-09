import {
  BASE_GAME_POINTS,
  COMBINATION_POINTS,
  other,
  type Hanging,
  type HandInput,
  type HandOutcome,
  type HandResult,
  type Match,
  type Rules,
  type TeamId,
  RULE_DEFAULTS,
} from './types';
import { applyHanging } from './hanging';
import { entryRange, gameNumberOf, validateCombos, wordPoints } from './combos';

const zero = (): Record<TeamId, number> => ({ A: 0, B: 0 });

export function combosPoints(kinds: readonly (keyof typeof COMBINATION_POINTS)[]): number {
  return kinds.reduce((sum, k) => sum + COMBINATION_POINTS[k], 0);
}

/** Очки в картах команды B — дополнение до 162. */
export function complementCards(cardsA: number): number {
  return BASE_GAME_POINTS - cardsA;
}

const inCardsRange = (n: number) => Number.isInteger(n) && n >= 0 && n <= BASE_GAME_POINTS;

/** Проверка ввода сдачи без учёта счёта партии. Пустой массив — всё в порядке. */
export function validateHand(input: HandInput, rules: Rules): string[] {
  const errors = validateCombos(input.combos, rules);
  const modes = [input.forcedBait, input.closing, input.penalty && !input.penalty.withScore].filter(Boolean);
  if (modes.length > 1) errors.push('Выберите что-то одно: бэйт, «Партия!» или штраф');

  if (input.forcedBait && input.ski !== null && input.ski !== input.playing) {
    errors.push('При бэйте лыжа может быть только у получивших бэйт');
  }
  if (input.closing && input.ski !== null) errors.push('При «Партия!» лыжи не бывает');

  if (input.closing) {
    if (!(rules.allowClosing ?? RULE_DEFAULTS.allowClosing)) errors.push('Досрочное закрытие выключено в правилах');
    if (!inCardsRange(input.closing.cards)) errors.push(`Очки в картах — от 0 до ${BASE_GAME_POINTS}`);
  } else if (input.penalty && !input.penalty.withScore) {
    // только штраф — очки сдачи не нужны
  } else if (!input.forcedBait && input.ski === null && !inCardsRange(input.cardsA)) {
    const { min, max } = entryRange(input, input.playing);
    errors.push(`Очки — от ${min} до ${max}`);
  }

  if (input.penalty) {
    if (input.penalty.withScore && !(rules.penaltyWithScore ?? RULE_DEFAULTS.penaltyWithScore)) {
      errors.push('Штраф вместе со сдачей выключен в правилах');
    }
    if (!Number.isInteger(input.penalty.points) || input.penalty.points <= 0) errors.push('Штраф — больше нуля');
  }
  return [...new Set(errors)];
}

/**
 * Похоже на лыжу: все очки в картах у одной команды, а лыжа не отмечена.
 * Возвращает команду, которой стоит поставить лыжу (у неё 0 в картах), иначе null.
 * Только для обычной сдачи (не бэйт, не «Партия!», не штраф без сдачи).
 */
export function suspectedSki(input: HandInput): TeamId | null {
  if (input.ski !== null || input.forcedBait || input.closing) return null;
  if (input.penalty && !input.penalty.withScore) return null;
  if (input.cardsA === 0) return 'A';
  if (input.cardsA === BASE_GAME_POINTS) return 'B';
  return null;
}

/** «Партия!» не засчитывается, если закрывшие так и не дошли до цели. */
export function closingShortfall(totalAfter: number, target: number): number {
  return Math.max(0, target - totalAfter);
}

/**
 * Подсчёт одной сдачи (2 на 2, клабор).
 *
 * - Каждая команда: карты + «за слово» (комбинации — только если взяла хоть одну взятку, + белла).
 * - Играющие должны набрать строго больше соперника. Иначе:
 *   - меньше → бэйт: всё уходит соперникам, играющим 0;
 *   - поровну → висяк: соперники записывают своё, играющим пока 0.
 * - «Бэйт» без подсчёта (forcedBait): соперникам вся игра (162 + за слово).
 * - «Партия!» (closing): закрывшим — их карты + за слово, соперникам за сдачу ничего.
 * - Штраф: только штраф (сдача не пишется) или штраф поверх обычной сдачи.
 * - Что делать с очками висяка — решает правило из hanging.ts (rules.hanging).
 * - Лыжа — штраф rules.skiPenalty. Штраф за бэйты считается на уровне партии (computeMatch).
 */
export function scoreHand(input: HandInput, rules: Rules, hangingIn: Hanging | null = null): HandResult {
  const p = input.playing;
  const o = other(p);
  const gameNumber = gameNumberOf(input);
  const word = { A: wordPoints(input, 'A'), B: wordPoints(input, 'B') };
  const raw = zero();
  const scored = zero();
  const penalties = zero();
  if (input.penalty) penalties[input.penalty.team] += input.penalty.points;

  // Только штраф: сдача переигрывается, висяк ждёт дальше. Лыжа не учитывается — сдачи не было.
  if (input.penalty && !input.penalty.withScore) {
    return { outcome: 'penalty', gameNumber, raw, scored, penalties, hangingOut: hangingIn };
  }
  if (input.ski) penalties[input.ski] += rules.skiPenalty;

  let outcome: HandOutcome;
  if (input.closing) {
    const c = input.closing.team;
    raw[c] = input.closing.cards + word[c];
    scored[c] = raw[c];
    outcome = 'closed';
  } else {
    if (input.forcedBait) {
      raw[p] = word[p];
      raw[o] = gameNumber - raw[p];
    } else {
      const cards: Record<TeamId, number> =
        input.ski === null
          ? { A: input.cardsA, B: complementCards(input.cardsA) }
          : input.ski === 'A'
            ? { A: 0, B: BASE_GAME_POINTS }
            : { A: BASE_GAME_POINTS, B: 0 };
      raw.A = cards.A + word.A;
      raw.B = cards.B + word.B;
    }

    if (!input.forcedBait && raw[p] > raw[o]) {
      outcome = 'made';
      scored[p] = raw[p];
      scored[o] = raw[o];
    } else if (input.forcedBait || raw[p] < raw[o]) {
      outcome = 'bait';
      scored[o] = raw[p] + raw[o];
    } else {
      outcome = 'hanging';
      scored[o] = raw[o];
    }
  }

  const { bonus, hangingOut } = applyHanging(rules.hanging, {
    outcome,
    playing: input.closing?.team ?? p,
    raw,
    hangingIn,
  });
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
  /** Штраф за бэйт в этой сдаче (3-й и следующие бэйты по правилам) — у играющих; 0 — не было. */
  baitPenalty: number;
  /** Нарастающий итог после сдачи. */
  totals: Record<TeamId, number>;
}

export interface MatchState {
  rows: ScoresheetRow[];
  totals: Record<TeamId, number>;
  baits: Record<TeamId, number>;
  hanging: Hanging | null;
  winner: TeamId | null;
  /** С какого счёта начали (обычно 0 : 0). */
  start: Record<TeamId, number>;
}

/** Пересчитывает всю записку по списку сдач. Чистая функция — источник правды для UI. */
export function computeMatch(match: Pick<Match, 'hands' | 'rules' | 'start'>): MatchState {
  const { rules } = match;
  const start = match.start ? { ...match.start } : zero();
  const totals = { ...start };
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

    rows.push({ handId: hand.id, index, playing: hand.input.playing, result, baitNo, baitPenalty: extra[hand.input.playing], totals: { ...totals } });

    if (winner === null) winner = decideWinner(totals, rules.target);
  });

  return { rows, totals, baits, hanging, winner, start };
}

/**
 * «Сколько надо»: сколько очков каждой паре осталось до цели партии.
 * Считаем от счёта в записке (начальный счёт и штрафы уже в нём; висячие очки ничьи, пока не разыграны).
 * Есть победитель — никому ничего не надо: null.
 */
export function pointsNeeded(
  state: Pick<MatchState, 'totals' | 'winner'>,
  target: number,
): Record<TeamId, number> | null {
  if (state.winner !== null) return null;
  return { A: Math.max(0, target - state.totals.A), B: Math.max(0, target - state.totals.B) };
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
