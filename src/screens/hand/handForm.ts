// Форма ввода сдачи — чистая логика (без React и стора): начальные значения, что получается из введённого
// (слово, диапазон очков, черновик сдачи, ошибки), превью записки. Состояние и действия — useHandForm.ts.

import {
  cardsAFromTotal,
  entryRange,
  gameNumberOf,
  totalFromCardsA,
  wordForGame,
  wordPoints,
} from '../../domain/combos';
import { dealers } from '../../domain/match';
import { computeMatch, validateHand, type MatchState, type ScoresheetRow } from '../../domain/scoring';
import {
  BASE_GAME_POINTS,
  other,
  RULE_DEFAULTS,
  type CombinationKind,
  type HandInput,
  type Match,
  type Rules,
  type TeamId,
} from '../../domain/types';

/** Как записываем сдачу: обычно, «Бэйт» без подсчёта или штраф. */
export type Mode = 'normal' | 'bait' | 'penalty';

export const TEAMS = ['A', 'B'] as const;

/** «За слово»: комбинации пар, белла и лыжа. */
export interface Word {
  combos: Record<TeamId, CombinationKind[]>;
  bella: TeamId | null;
  ski: TeamId | null;
}

/** Всё, что вводится на экране сдачи. */
export interface HandForm {
  playing: TeamId;
  combos: Record<TeamId, CombinationKind[]>;
  bella: TeamId | null;
  /** «За слово — номером игры»: выбранная игра (162, 182 …). Правка — игра той сдачи. */
  game: number;
  ski: TeamId | null;
  mode: Mode;
  penaltyTeam: TeamId;
  penaltyPoints: number;
  penaltyWithScore: boolean;
  /** Пересдача после штрафа: следующую сдачу сдаёт тот же. Старые сдачи без пометки — по старому правилу. */
  penaltyRedeal: boolean;
  /**
   * Чьи очки вводим (в обычной сдаче). Новая сдача — очки НЕ игравших: записывают обычно меньшее число, играющие чаще
   * набирают больше (остальное посчитается). Правка — как было записано; старая сдача с досрочным закрытием — очки закрывших.
   */
  entryTeam: TeamId;
  /** Введённые очки цифрами ('' — ещё не ввели). */
  digits: string;
}

/**
 * Кто играет новую сдачу по умолчанию: пара с висяком (по клабору обязана играть следующую), иначе пара,
 * которая сдаёт эту сдачу.
 */
export function suggestedPlaying(match: Match): TeamId {
  return computeMatch(match).hanging?.team ?? dealers(match.firstDealer, match.hands, match.rules).next ?? 'A';
}

/** Начальные значения формы: новая сдача (init нет) или правка записанной. */
export function initialForm(init: HandInput | undefined, rules: Rules, suggested: TeamId): HandForm {
  return {
    playing: init?.playing ?? suggested,
    combos: init?.combos ?? { A: [], B: [] },
    bella: init?.bella ?? null,
    game: init ? gameNumberOf({ combos: init.combos, bella: init.bella, ski: null }) : BASE_GAME_POINTS,
    ski: init?.ski ?? null,
    mode: initialMode(init),
    penaltyTeam: init?.penalty?.team ?? 'A',
    penaltyPoints: init?.penalty?.points ?? rules.manualPenalty ?? RULE_DEFAULTS.manualPenalty,
    penaltyWithScore: init?.penalty?.withScore ?? false,
    penaltyRedeal:
      init?.penalty?.redeal ??
      (init?.penalty ? !init.penalty.withScore && (rules.penaltyRedeal ?? RULE_DEFAULTS.penaltyRedeal) === 'same' : false),
    // Как при новой сдаче: обычно записывают меньшее — очки соперников играющих (и при правке тоже).
    entryTeam: init ? (init.closing?.team ?? other(init.playing)) : other(suggested),
    digits: initialDigits(init),
  };
}

function initialMode(init: HandInput | undefined): Mode {
  if (!init) return 'normal';
  // Наследие: старая сдача с досрочным закрытием открывается как обычная.
  if (init.closing) return 'normal';
  if (init.forcedBait) return 'bait';
  if (init.penalty) return 'penalty';
  return 'normal';
}

export function initialDigits(init: HandInput | undefined): string {
  if (!init) return '';
  // Наследие: досрочное закрытие — очки закрывших как есть (карты + за слово); сохранится уже обычной сдачей.
  if (init.closing) return String(init.closing.cards + wordPoints(init, init.closing.team));
  if (init.forcedBait || init.ski !== null || (init.penalty && !init.penalty.withScore)) return '';
  // Правка открывается на соперниках играющих — их итог.
  return String(totalFromCardsA(init, other(init.playing)));
}

/** Что получается из формы: слово, игра, нужны ли очки и в каких пределах, черновик сдачи. */
export interface HandDerived {
  /** Штраф-пересдача: сдача не пишется — только штраф. */
  redealOnly: boolean;
  /** Введённые очки числом; null — не ввели. */
  entered: number | null;
  word: Word;
  gameNumber: number;
  /** Лыжа с учётом режима (при штрафе-пересдаче не бывает; при бэйте — только у получивших бэйт). */
  activeSki: TeamId | null;
  /** Очки вводятся руками (обычная сдача или штраф с записью, без лыжи). */
  needsPoints: boolean;
  range: { min: number; max: number };
  draft: HandInput;
  /** Введено всё, что нужно, — можно проверять и показывать превью. */
  ready: boolean;
}

/** gameInput — настройка «За слово — номером игры». */
export function deriveHand(form: HandForm, rules: Rules, gameInput: boolean): HandDerived {
  const { playing, combos, bella, game, ski, mode, penaltyTeam, penaltyPoints, penaltyWithScore, penaltyRedeal, entryTeam, digits } = form;
  // Лыжа: при штрафе-пересдаче (сдача не пишется) не бывает; при бэйте — только у получивших бэйт.
  const redealOnly = mode === 'penalty' && !penaltyWithScore;
  const effectiveSki = redealOnly ? null : mode === 'bait' ? (ski === playing ? ski : null) : ski;
  const entered = digits === '' ? null : Number(digits);
  // «За слово — номером игры»: знаем только игру. Слово отдаём играющим, если их итог его вмещает, иначе соперникам;
  // комбинации подбираются сами. У кого сколько за слово — не показываем (неоткуда).
  const gameWord = gameInput
    ? (() => {
        const bonus = game - BASE_GAME_POINTS;
        const playingTotal = entered === null ? null : entryTeam === playing ? entered : game - entered;
        // Лыжа: у пары без взяток слова нет — оно целиком у соперников.
        const owner = effectiveSki ? other(effectiveSki) : playingTotal === null || playingTotal >= bonus ? playing : other(playing);
        return wordForGame(game, owner, rules) ?? { combos: { A: [], B: [] }, bella: null };
      })()
    : null;
  const word: Word = { combos: gameWord?.combos ?? combos, bella: gameWord ? gameWord.bella : bella, ski: effectiveSki };
  const gameNumber = gameNumberOf(word);
  const activeSki = word.ski;
  const needsPoints = (mode === 'normal' || (mode === 'penalty' && penaltyWithScore)) && activeSki === null;
  // Номером игры: у обеих пар от 0 до самой игры (чьё слово — решится по очкам).
  const range = gameInput ? { min: 0, max: game } : entryRange(word, entryTeam);

  const draft: HandInput = {
    playing,
    cardsA: needsPoints && entered !== null ? cardsAFromTotal(word, entryTeam, entered) : 0,
    combos: word.combos,
    bella: word.bella,
    ski: activeSki,
    forcedBait: mode === 'bait' || undefined,
    // Номером игры: комбинации подобраны — в записке, статистике и ачивках их не считаем.
    wordGame: (gameInput && game > BASE_GAME_POINTS) || undefined,
    penalty: mode === 'penalty' ? { team: penaltyTeam, points: penaltyPoints, withScore: penaltyWithScore, redeal: penaltyRedeal } : null,
  };
  return { redealOnly, entered, word, gameNumber, activeSki, needsPoints, range, draft, ready: !needsPoints || entered !== null };
}

/** Ошибки ввода (по-русски, переводятся при показе). entryName — название пары, чьи очки вводим. */
export function handErrors(d: HandDerived, rules: Rules, entryName: string): string[] {
  const errors: string[] = [];
  if (d.needsPoints && d.entered !== null && d.entered < d.range.min) {
    errors.push(`У ${entryName} не меньше ${d.range.min} — столько сказали за слово`);
  }
  if (d.ready) errors.push(...validateHand(d.draft, rules));
  return errors;
}

const withHand = (match: Match, input: HandInput, existingId?: string): Match => {
  const hand = { id: existingId ?? 'preview', input, createdAt: 0 };
  return { ...match, hands: existingId ? match.hands.map((h) => (h.id === existingId ? hand : h)) : [...match.hands, hand] };
};

/** Партия так, как будто сдача уже записана (итоги, бэйты), — для счёта вверху. */
export function previewState(match: Match, input: HandInput, existingId?: string): MatchState {
  return computeMatch(withHand(match, input, existingId));
}

/** Пересчитывает партию так, как будто сдача уже записана, и возвращает её строку записки. */
export function previewRow(match: Match, index: number, input: HandInput, existingId?: string): ScoresheetRow | null {
  return computeMatch(withHand(match, input, existingId)).rows[index] ?? null;
}
