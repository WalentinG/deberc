import type { RoundRobinLink } from './roundRobin';
import type { SeriesOptions } from './series';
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
  /**
   * Telegram id игроков с аккаунтом (выбраны по аватарке из «С кем играл»), по местам players; null — просто имя.
   * Нет поля — старые партии и партии без сервера. Такие игроки получают на сервере доступ редактора к партии.
   */
  userIds?: [number | null, number | null];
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
  /** Играем ли «сотню» (5 карт подряд, 100). Не задано — нет. */
  hundred?: boolean;
  /** Ручной штраф по умолчанию (ренонс, срез и т.п.). Не задано — 100. */
  manualPenalty?: number;
  /**
   * Устарело: раньше «можно записать и сдачу» было правилом. Теперь выбирается при каждом штрафе
   * (`penalty.withScore`); поле осталось только в старых сохранениях и ни на что не влияет.
   */
  penaltyWithScore?: boolean;
  /**
   * Устарело: раньше «кто сдаёт после штрафа» было правилом. Теперь — `penalty.redeal` у каждой сдачи.
   * Используется только для старых сдач без `penalty.redeal`.
   */
  penaltyRedeal?: 'same' | 'next';
}

/** Значения необязательных правил по умолчанию — для старых партий без этих полей. */
export const RULE_DEFAULTS = {
  hundred: false,
  manualPenalty: 100,
  penaltyWithScore: false,
  penaltyRedeal: 'same',
} as const;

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
  /**
   * «Бэйт» без подсчёта: играющие явно не набрали, очки в картах не вводим.
   * Соперникам уходит вся игра (162 + комбинации). cardsA игнорируется.
   */
  forcedBait?: boolean;
  /**
   * «За слово» ввели номером игры (182, 212 …): комбинации подобраны приложением только чтобы сошёлся счёт.
   * Какие на самом деле были терцы, полтины, белла — неизвестно: в записке их не рисуем, в статистике и ачивках не считаем
   * (очки «за слово» — считаем).
   */
  wordGame?: boolean;
  /**
   * НАСЛЕДИЕ (legacy): досрочное закрытие партии. Ввести такую сдачу больше нельзя — функцию убрали
   * (0.47), но старые сохранения (localStorage, облако Telegram) могут его содержать: такие сдачи
   * считаются как раньше (закрывшим — их карты + за слово, соперникам 0), см. scoreHand.
   * cards — очки в картах во взятках закрывших. Правка сдачи сохраняет её уже без этого поля.
   * @deprecated только для чтения старых сдач.
   */
  closing?: { team: TeamId; cards: number } | null;
  /**
   * Ручной штраф. withScore = false — только штраф (пересдача, очки за сдачу не пишутся);
   * true — сдача записывается как обычно, плюс штраф.
   */
  penalty?: {
    team: TeamId;
    points: number;
    /** Записать и сдачу (очки как обычно, плюс штраф). Нет — сдача не пишется. */
    withScore: boolean;
    /** Пересдача: следующую сдачу сдаёт тот же. Нет — сдаёт следующий. Не задано (старые сдачи) — по правилу `penaltyRedeal`. */
    redeal?: boolean;
  } | null;
}

/** Висячие очки, переходящие на следующую сдачу после «висяка». */
export interface Hanging {
  /** Команда, у которой «зависли» очки (играющая в висяке). */
  team: TeamId;
  points: number;
}

/**
 * made — играющие сыграли; bait — бэйт; hanging — висяк (поровну);
 * closed — наследие: старая сдача с досрочным закрытием (см. HandInput.closing);
 * penalty — только штраф, сдача не записывается.
 */
export type HandOutcome = 'made' | 'bait' | 'hanging' | 'closed' | 'penalty';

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

/** Способ расчёта: за очки разницы или фиксированная цена за партию. */
export type StakeMode = 'points' | 'match';

/**
 * «Расчёт» — игра на интерес. «За очки»: `amount` единиц валюты за каждые `perPoints` очков разницы в итоговом счёте
 * (1 за 1, 1 за 10, 5 за 100…). «За партию»: проигравшие платят `matchAmount`. Считает `settlement` в stake.ts, правило — в docs/RULES.md.
 */
export interface Stake {
  /**
   * Способ расчёта: `points` — за очки разницы (`amount` за `perPoints`), `match` — фиксированная цена партии
   * (`matchAmount`). Поля нет (старые сохранения) — «за очки». Читай через `stakeMode()` из stake.ts.
   */
  mode?: StakeMode;
  /** Цена партии при `mode: 'match'`: сколько проигравшая пара платит победившей. Читай через `matchPrice()`. */
  matchAmount?: number;
  /** Сколько платим за `perPoints` очков разницы. */
  amount: number;
  /** За сколько очков разницы платится `amount`: 1, 10, 100. */
  perPoints: number;
  /** Марс: не учитывается / вся сумма ×2 / плюс `marsBonus`. */
  mars: 'none' | 'double' | 'bonus';
  /** Доплата за марс (только при `mars: 'bonus'`). */
  marsBonus: number;
  /** Подпись валюты текстом: «грн». */
  currency: string;
}

export interface Hand {
  /** Стабильный id сдачи — по нему сдача синхронизируется отдельно от партии. */
  id: string;
  input: HandInput;
  createdAt: number;
  /** Когда сдачу записали или исправили — для синхронизации («новее побеждает»). В старых сохранениях нет (миграция стора ставит createdAt). */
  updatedAt?: number;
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
  /** Когда партию меняли в последний раз — для слияния с облаком («новее побеждает»). В старых сохранениях нет. */
  updatedAt?: number;
  /** Начальный счёт (продолжаем партию с бумаги). Нет — с нуля. */
  start?: Record<TeamId, number>;
  /** Расчёт (игра на интерес). Нет или null — играем без расчёта; в старых сохранениях поля нет. */
  stake?: Stake | null;
  /** Серия партий (несколько партий подряд одних и тех же пар). Нет — партия сама по себе. См. domain/series.ts. */
  seriesId?: string;
  /** Когда серию закончили вручную («Закончить серию»). Пишется во все партии серии; серия закрыта, если отметка есть хотя бы у одной. */
  seriesClosedAt?: number;
  /** Когда серию возобновили («Возобновить серию»). Пишется во все партии серии; позже seriesClosedAt — закрытие отменено,
   *  автозакрытие считается от max(последнее событие, возобновление). В старых сохранениях нет. */
  seriesReopenedAt?: number;
  /** Свои настройки серии (автозакрытие, общий расчёт), выбранные в новой партии. Нет — как у прошлых партий серии или глобальные. */
  seriesOptions?: SeriesOptions;
  /** Партия «Круговой» (4 игрока, пары меняются): id круговой, игроки, кто с кем. Нет — обычная партия. См. domain/roundRobin.ts. */
  roundRobin?: RoundRobinLink;
  /**
   * Обычная партия «игроками»: кто где сидит и кто сдаёт первым. Индексы — игроки по порядку
   * [A1, A2, B1, B2] (teams.A.players, затем teams.B.players); table — места по часовой. Нет — партия «командами».
   */
  seating?: { table: number[]; dealer: number };
}
