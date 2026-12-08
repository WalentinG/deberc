import type { HangingMode } from './hanging';

// Доменная модель Deberts Notes. Режим MVP — 2 на 2 (команда A против команды B).

export type TeamId = 'A' | 'B';

export const other = (t: TeamId): TeamId => (t === 'A' ? 'B' : 'A');

export type CombinationKind = 'terz' | 'fifty' | 'hundred';

/** Очки за комбинации (белла считается отдельно). */
export const COMBINATION_POINTS: Record<CombinationKind, number> = {
  terz: 20,
  fifty: 50,
  hundred: 100,
};

export const BELLA_POINTS = 20;

/** Сумма очков в картах за сдачу без комбинаций (с последом). */
export const BASE_GAME_POINTS = 162;

export interface Team {
  name: string;
  players: [string, string];
}

/** Настройки правил партии. Пресеты — в rules.ts. */
export interface Rules {
  /** До скольки играем: 501 / 1001. */
  target: number;
  /** На каком по счёту бэйте начинается штраф (обычно 3). */
  baitPenaltyFrom: number;
  /** Штраф за бэйт, начиная с baitPenaltyFrom (обычно 100). */
  baitPenalty: number;
  /** Штраф за «лыжу» — сдачу без единой взятки (клабор: 100, харьковский: 50). */
  skiPenalty: number;
  /** Правило висяка (см. hanging.ts). Не задано — по умолчанию `carry`. */
  hanging?: HangingMode;
}

/** То, что пользователь вводит за одну сдачу. */
export interface HandInput {
  /** Кто «играл» — выбрал козырь. */
  playing: TeamId;
  /**
   * Очки в картах команды A, включая послед (10). Очки B = 162 − A.
   * При «лыже» команды значение игнорируется: лыжа берёт 0, соперник 162.
   */
  cardsA: number;
  /** Комбинации (терц, полтинник, сотня), засчитанные каждой команде. */
  combos: Record<TeamId, CombinationKind[]>;
  /** Кому записана белла (кто забрал взятку с ней), если объявлялась. */
  bella: TeamId | null;
  /** Команда, не взявшая ни одной взятки. */
  ski: TeamId | null;
}

/** Висячие очки, переходящие на следующую сдачу после «висяка». */
export interface Hanging {
  /** Команда, у которой «зависли» очки (играющая в висяке). */
  team: TeamId;
  points: number;
}

export type HandOutcome = 'made' | 'bait' | 'hanging';

/** Результат подсчёта одной сдачи. */
export interface HandResult {
  outcome: HandOutcome;
  /** «Номер» игры: 162 + все засчитанные комбинации и белла. */
  gameNumber: number;
  /** Очки каждой команды в сдаче до бэйта/висяка (карты + свои комбинации). */
  raw: Record<TeamId, number>;
  /** Сколько записываем в записку за сдачу (без штрафов). */
  scored: Record<TeamId, number>;
  /** Штрафы за сдачу (положительные числа, вычитаются). */
  penalties: Record<TeamId, number>;
  /** Висяк, который переходит в следующую сдачу (если есть). */
  hangingOut: Hanging | null;
}

export interface Hand {
  id: string;
  input: HandInput;
  createdAt: number;
}

export interface Match {
  id: string;
  createdAt: number;
  teams: Record<TeamId, Team>;
  rules: Rules;
  /** Какая команда сдаёт первой. */
  firstDealer: TeamId;
  hands: Hand[];
  finishedAt: number | null;
}
