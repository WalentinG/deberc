import { isMars, MARS_SHARE } from './mars';
import { computeMatch, type MatchState } from './scoring';
import { pairSides } from './series';
import { matchStats, type MatchStats } from './stats';
import { other, type Match, type Rules, type TeamId } from './types';

/**
 * Ачивки — маленькие значки в конце партии. Выводятся только из записанных сдач.
 *
 * Чтобы добавить ачивку — одна новая запись в `ACHIEVEMENTS` (+ перевод названия, описания и условия в i18n/uk.ts,
 * тест в achievements.test.ts и строка в docs/FEATURES.md). Значок — по желанию: `icon` из готовых,
 * либо новый в components/achievementIcons.ts. Порядок в списке — порядок показа (и в справке «Ачивки»).
 */

// ---- Пороги (менять здесь) ----

// «Марс» (порог MARS_SHARE и проверка isMars) живёт в mars.ts — от него зависит ещё и расчёт (stake.ts).
export { isMars, MARS_SHARE };
/** «Без бэйтов»: минимум сдач, где пара играла, — чтобы не давать значок за пару сдач. */
export const NO_BAITS_MIN_PLAYED = 4;
/** «Камбэк»: победители отставали не меньше чем на эту долю цели (1001 → 301 очко и больше). */
export const COMEBACK_SHARE = 0.3;
/** «Счастливчики»: победили с разницей не больше стольких очков. */
export const LUCKY_MARGIN = 20;
/** «Неудержимые»: столько партий серии подряд выиграла пара. */
export const UNSTOPPABLE_WINS = 3;
/** «Снайпер»: победили, перебрав цель не больше чем на столько очков. */
export const SNIPER_MARGIN = 10;
/** «Быстрая партия»: победили меньше чем за столько сдач (партия до 1001 с 0 : 0; при другой цели — см. fastHands). */
export const FAST_HANDS = 8;
/** Порог «Быстрой партии» для цели: пропорционально цели (до 1001 — 8, до 501 — 5, до 301 — 3), с округлением вверх. */
export const fastHands = (target: number): number => Math.ceil((FAST_HANDS * target) / 1001);
/** «На волне»: столько сдач подряд пара записала больше соперников. */
export const WAVE_HANDS = 5;
/** «Козырной туз»: столько сдач подряд пара играла и не получила бэйт. */
export const TRUMP_ACE_HANDS = 3;
/** «Инструктор по лыжам»: столько лыж (и больше) пара поставила соперникам. */
export const SKI_INSTRUCTOR_MIN = 2;
/** «Беллиссимо»: минимум белл у пары. */
export const BELLISSIMO_MIN = 3;
/** «Полтинник-коллекционер»: минимум полтин у пары. */
export const FIFTY_COLLECTOR_MIN = 3;
/** «Терцовый залп»: столько терцев у пары в одной сдаче. */
export const TERZ_VOLLEY_MIN = 3;
/** «Не без слова»: столько очков «за слово» (и больше) за партию. */
export const WORD_POINTS_MIN = 200;
/** «Говорун»: столько сдач подряд у пары было что-то «за слово». */
export const TALKER_HANDS = 4;
/** «Марафон»: партия длилась столько сдач и больше. */
export const MARATHON_HANDS = 20;
/** «Два болта подряд»: столько бэйтов подряд у пары. */
export const BOLTS_IN_ROW = 2;

/** Всё, что видит проверка ачивки. Партия закончена, победитель есть. */
export interface AchievementContext {
  /** Пара, для которой проверяем. */
  team: TeamId;
  winner: TeamId;
  loser: TeamId;
  rules: Rules;
  /** Партия целиком — для готовых проверок вроде `isMars(c.match, c.state)`. */
  match: SeriesMatch;
  stats: MatchStats;
  state: MatchState;
  /** Партии серии по порядку (вместе с этой); null — партия не в серии или серию не передали. */
  series: readonly SeriesMatch[] | null;
}

type SeriesMatch = Pick<Match, 'id' | 'hands' | 'rules' | 'start' | 'finishedAt' | 'teams'>;

/** Готовые значки (рисуются в components/achievementIcons.ts). Не задан — общий значок-медаль. */
export type AchievementIcon =
  | 'mars'
  | 'dry'
  | 'shield'
  | 'comeback'
  | 'ski'
  | 'skiInstructor'
  | 'bella'
  | 'fifty'
  | 'hundred'
  | 'terzVolley'
  | 'word'
  | 'talker'
  | 'hanging'
  | 'lucky'
  | 'sniper'
  | 'fast'
  | 'marathon'
  | 'wave'
  | 'trumpAce'
  | 'stars'
  | 'bolt'
  | 'twoBolts'
  | 'medal';

/** good — заслуга, soft — мягкая анти-ачивка (без злорадства). */
export type AchievementTone = 'good' | 'soft';

/** match — по итогам партии; series — по партиям серии (показывается и в итогах той партии, где получена). */
export type AchievementScope = 'match' | 'series';

export interface AchievementDef {
  id: string;
  /** Короткое название на языке игроков (по-русски; перевод — через t()). */
  title: string;
  /** За что дали — одна фраза. */
  description: string;
  /** Точное условие коротко, с порогами из констант выше («Соперникам 2 лыжи и больше»). Перевод — через t(). */
  condition: string;
  icon?: AchievementIcon;
  tone?: AchievementTone;
  scope?: AchievementScope;
  test: (ctx: AchievementContext) => boolean;
}

const isWinner = (c: AchievementContext) => c.team === c.winner;
const loserScore = (c: AchievementContext) => c.state.totals[c.loser];
const mine = (c: AchievementContext) => c.stats.teams[c.team];
const theirs = (c: AchievementContext) => c.stats.teams[other(c.team)];
const pct = (share: number) => Math.round(share * 100);

/**
 * Этой партией пара довела серию побед подряд ровно до `UNSTOPPABLE_WINS` (дальше та же серия значок не повторяет).
 * Считаются только законченные партии с победителем; остальные серию не прерывают. Пары — по названию.
 */
function reachedWinStreak(c: AchievementContext): boolean {
  if (!c.series || !isWinner(c)) return false;
  const names: [string, string] = [c.match.teams.A.name, c.match.teams.B.name];
  const me = c.team === 'A' ? 0 : 1;
  let streak = 0;
  for (const m of c.series) {
    const winner = m.id === c.match.id ? c.winner : m.finishedAt !== null ? computeMatch(m).winner : null;
    if (winner !== null) streak = pairSides(names, m)[winner] === me ? streak + 1 : 0;
    if (m.id === c.match.id) return streak === UNSTOPPABLE_WINS;
  }
  return false;
}

/** Порядок в списке — порядок показа: сильные заслуги раньше, мягкие в конце. */
export const ACHIEVEMENTS = [
  {
    id: 'dry',
    title: 'Всухую',
    description: 'Соперники закончили партию на нуле или в минусе.',
    condition: 'Победили, у соперников 0 или минус',
    icon: 'dry',
    test: (c) => isWinner(c) && loserScore(c) <= 0,
  },
  {
    id: 'mars',
    title: 'Марс',
    description: 'Соперники не набрали и половины партии.',
    condition: `Победили, у соперников меньше ${pct(MARS_SHARE)}% цели`,
    icon: 'mars',
    // «Всухую» сильнее марса — два значка за одно и то же не даём.
    test: (c) => isWinner(c) && loserScore(c) > 0 && isMars(c.match, c.state),
  },
  {
    id: 'unstoppable',
    title: 'Неудержимые',
    description: 'Выиграли несколько партий серии подряд.',
    condition: `${UNSTOPPABLE_WINS} победы в серии подряд`,
    icon: 'stars',
    scope: 'series',
    test: reachedWinStreak,
  },
  {
    id: 'comeback',
    title: 'Камбэк',
    description: 'Победили, хотя сильно отставали по ходу партии.',
    condition: `Победили, отставая на ${pct(COMEBACK_SHARE)}% цели и больше`,
    icon: 'comeback',
    test: (c) => isWinner(c) && mine(c).maxDeficit >= c.rules.target * COMEBACK_SHARE,
  },
  {
    id: 'sniper',
    title: 'Снайпер',
    description: 'Победили, почти точно попав в цель партии.',
    condition: `Победили, перебрав цель не больше чем на ${SNIPER_MARGIN}`,
    icon: 'sniper',
    test: (c) => isWinner(c) && c.state.totals[c.team] - c.rules.target <= SNIPER_MARGIN,
  },
  {
    id: 'fast',
    title: 'Быстрая партия',
    description: 'Победили всего за несколько сдач.',
    condition: `Победили меньше чем за ${FAST_HANDS} сдач до 1001 (до 501 — за ${fastHands(501)}), с 0 : 0`,
    icon: 'fast',
    // С начальным счётом (доигрываем бумажную записку) быстрой партия не считается.
    test: (c) => isWinner(c) && c.state.start.A === 0 && c.state.start.B === 0 && c.stats.hands < fastHands(c.rules.target),
  },
  {
    id: 'lucky',
    title: 'Счастливчики',
    description: 'Победили с минимальным перевесом.',
    condition: `Победили с разницей до ${LUCKY_MARGIN} очков`,
    icon: 'lucky',
    test: (c) => isWinner(c) && c.state.totals[c.winner] - loserScore(c) <= LUCKY_MARGIN,
  },
  {
    id: 'noBaits',
    title: 'Без бэйтов',
    description: 'Ни одного бэйта за всю партию.',
    condition: `0 бэйтов, играли ${NO_BAITS_MIN_PLAYED} раза и больше`,
    icon: 'shield',
    test: (c) => mine(c).baits === 0 && mine(c).handsPlayed >= NO_BAITS_MIN_PLAYED,
  },
  {
    id: 'wave',
    title: 'На волне',
    description: 'Несколько сдач подряд набирали больше соперников.',
    condition: `${WAVE_HANDS} сдач подряд больше соперников`,
    icon: 'wave',
    test: (c) => mine(c).streaks.lead >= WAVE_HANDS,
  },
  {
    id: 'trumpAce',
    title: 'Козырной туз',
    description: 'Несколько сдач подряд играли и ни разу не попали в бэйт.',
    condition: `${TRUMP_ACE_HANDS} раза подряд играли и не в бэйт`,
    icon: 'trumpAce',
    test: (c) => mine(c).streaks.playedClean >= TRUMP_ACE_HANDS,
  },
  {
    id: 'skiInstructor',
    title: 'Инструктор по лыжам',
    description: 'Не раз отправили соперников на лыжу.',
    condition: `Соперникам ${SKI_INSTRUCTOR_MIN} лыжи и больше`,
    icon: 'skiInstructor',
    test: (c) => theirs(c).skis >= SKI_INSTRUCTOR_MIN,
  },
  {
    id: 'bellissimo',
    title: 'Беллиссимо',
    description: 'Беллы шли одна за другой.',
    condition: `${BELLISSIMO_MIN} беллы и больше`,
    icon: 'bella',
    test: (c) => mine(c).bellas >= BELLISSIMO_MIN,
  },
  {
    id: 'fiftyCollector',
    title: 'Полтинник-коллекционер',
    description: 'Собрали целую коллекцию полтин.',
    condition: `${FIFTY_COLLECTOR_MIN} полтины и больше`,
    icon: 'fifty',
    test: (c) => mine(c).fifties >= FIFTY_COLLECTOR_MIN,
  },
  {
    id: 'centurion',
    title: 'Сотник',
    description: 'Объявили сотню.',
    condition: 'Хотя бы одна сотня (если сотня в правилах)',
    icon: 'hundred',
    test: (c) => c.rules.hundred === true && mine(c).hundreds > 0,
  },
  {
    id: 'terzVolley',
    title: 'Терцовый залп',
    description: 'Три терца в одной сдаче.',
    condition: `${TERZ_VOLLEY_MIN} терца в одной сдаче`,
    icon: 'terzVolley',
    test: (c) => mine(c).maxTerzesInHand >= TERZ_VOLLEY_MIN,
  },
  {
    id: 'wordy',
    title: 'Не без слова',
    description: 'Много набрали «за слово» за партию.',
    condition: `${WORD_POINTS_MIN} очков за слово и больше`,
    icon: 'word',
    test: (c) => mine(c).wordPoints >= WORD_POINTS_MIN,
  },
  {
    id: 'talker',
    title: 'Говорун',
    description: 'Несколько сдач подряд было что сказать.',
    condition: `${TALKER_HANDS} сдачи подряд с чем-то за слово`,
    icon: 'talker',
    test: (c) => mine(c).streaks.word >= TALKER_HANDS,
  },
  {
    id: 'hangman',
    title: 'Висельник',
    description: 'Забрали висячие очки.',
    condition: 'Висяк ушёл паре хотя бы раз',
    icon: 'hanging',
    test: (c) => mine(c).hangingsTaken > 0,
  },
  {
    id: 'marathon',
    title: 'Марафон',
    description: 'Длинная партия — обеим парам.',
    condition: `${MARATHON_HANDS} сдач и больше`,
    icon: 'marathon',
    test: (c) => c.stats.hands >= MARATHON_HANDS,
  },
  {
    id: 'twoBolts',
    title: 'Два болта подряд',
    description: 'Две сдачи подряд не задались.',
    condition: `${BOLTS_IN_ROW} бэйта подряд`,
    icon: 'twoBolts',
    tone: 'soft',
    test: (c) => mine(c).streaks.baits >= BOLTS_IN_ROW,
  },
  {
    id: 'threeBolts',
    title: 'Три болта',
    description: 'Доигрались до штрафа за бэйты.',
    condition: 'Штраф за бэйты по правилам партии',
    icon: 'bolt',
    tone: 'soft',
    test: (c) => mine(c).baitPenalties > 0,
  },
] as const satisfies readonly AchievementDef[];

export type AchievementId = (typeof ACHIEVEMENTS)[number]['id'];

const BY_ID = new Map<string, AchievementDef>(ACHIEVEMENTS.map((a) => [a.id, a]));

/** Описание ачивки по id (название, описание, значок). */
export const achievementDef = (id: AchievementId): AchievementDef => BY_ID.get(id)!;

/**
 * Ачивки каждой пары — списком id в порядке `ACHIEVEMENTS`.
 * Только для законченной партии с победителем; иначе у обеих пар пусто.
 * `series` — партии серии по порядку (вместе с этой): нужны ачивкам серии («Неудержимые»); без них их нет.
 */
export function achievements(
  match: Pick<Match, 'hands' | 'rules' | 'start' | 'finishedAt'> & Partial<Pick<Match, 'id' | 'teams'>>,
  series: readonly SeriesMatch[] | null = null,
): Record<TeamId, AchievementId[]> {
  const result: Record<TeamId, AchievementId[]> = { A: [], B: [] };
  if (match.finishedAt === null) return result;
  const state = computeMatch(match);
  if (state.winner === null) return result;
  const stats = matchStats(match, state);
  const inSeries = series && match.id !== undefined && match.teams !== undefined ? series : null;
  const base = { winner: state.winner, loser: other(state.winner), rules: match.rules, match: match as SeriesMatch, stats, state, series: inSeries };
  for (const team of ['A', 'B'] as const) {
    result[team] = ACHIEVEMENTS.filter((a) => a.test({ ...base, team })).map((a) => a.id);
  }
  return result;
}
