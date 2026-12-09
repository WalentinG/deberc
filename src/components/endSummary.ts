// Итоги партии: партия → что показать на экране «Партия окончена» и на картинке итогов.
// Чистая функция без React и canvas: экран (EndScreen) и картинка (share/endImage) раскладывают одно и то же.
// Очки не считаются заново — всё из computeMatch / matchStats / settlement / achievements / matchSeries.

import { achievementDef, achievements, type AchievementIcon, type AchievementId } from '../domain/achievements';
import { computeMatch, type MatchState } from '../domain/scoring';
import { matchSeries, pairSides, type PairIndex, type SeriesSummary } from '../domain/series';
import { settlement } from '../domain/stake';
import { matchStats, type TeamStats } from '../domain/stats';
import type { Match, TeamId } from '../domain/types';
import { duration, handsCount, seriesScore, seriesTotalText, settlementText, stakeSummary } from '../format';
import { t } from '../i18n';
import type { MarkKind, MarkStyle } from './marks/icons';

/** Пометки в статистике — те же, что в записке (значки по настройке «Значки» или словами). */
export type EndMarkKind = Extract<MarkKind, 'terz' | 'fifty' | 'hundred' | 'bella' | 'bait' | 'ski' | 'penalty'>;

export interface EndMark {
  kind: EndMarkKind;
  /** Сколько раз (у штрафов — сумма очков). */
  count: number;
  /** «×3», у штрафов — «−200». */
  value: string;
  /** «Терцы» — для подписи и скринридера. */
  label: string;
}

export interface EndAchievement {
  id: AchievementId;
  icon: AchievementIcon;
  title: string;
  description: string;
  /** Мягкая анти-ачивка («Три болта», «Два болта подряд») — серым. */
  soft: boolean;
  /** В скольких партиях получена (статистика серии); в партии — 1. */
  count: number;
}

/** Сдача в статистике: очки и номер сдачи с единицы; в серии — ещё номер партии. */
export interface StatHand {
  points: number;
  no: number;
  /** Номер партии в серии (только в статистике серии). */
  game?: number;
}

/** Статистика пары — общий вид для итогов партии и серии (рисует TeamStatsCard). */
export interface StatTeam {
  name: string;
  /** Победители партии / лидер серии — имя зелёным. */
  winner: boolean;
  /** «Сыграли игр 3 из 4». */
  played: { made: number; of: number; text: string };
  /** Пометки пары — только ненулевые. */
  marks: EndMark[];
  /** Очки «за слово». */
  wordPoints: number;
  /** Лучшая сдача: самая большая прибавка пары за сдачу (matchStats.bestHand). */
  best: StatHand | null;
  /** Худшая сдача: на сколько соперники обошли пару за сдачу сильнее всего (matchStats.worstHand); points > 0. */
  worst: StatHand | null;
  achievements: EndAchievement[];
}

export interface EndTeam extends StatTeam {
  team: TeamId;
}

/** Статистика пары за серию: сумма по всем партиям серии; пара — по названию, как в счёте серии. */
export interface SeriesStatTeam extends StatTeam {
  pair: PairIndex;
}

export interface EndSummary {
  names: Record<TeamId, string>;
  totals: Record<TeamId, number>;
  winner: TeamId | null;
  /** «Победа «Мы»» / «Партия завершена». */
  status: string;
  /** «Саша и Петя · 13 сдач · 1 ч 1 мин». */
  facts: string;
  /** Расчёт (если играли на интерес). settled — есть победитель и кто кому платит; иначе — условия. */
  settlement: { settled: boolean; main: string; lines: string[] } | null;
  /** Блок «Серия», если партия в серии. */
  series: { summary: SeriesSummary; no: number; label: string; score: string; totals: { main: string; perPlayer: string }[] } | null;
  /** Пары: победители первыми (без победителя — в порядке команд). */
  teams: EndTeam[];
  /** График партии; без сдач — null. */
  chart: EndChart | null;
}

interface MarkDef {
  kind: EndMarkKind;
  label: string;
  count: (s: TeamStats) => number;
}

/** Порядок пометок: сначала хорошее (комбинации, беллы), потом бэйты, лыжи, штрафы. */
const MARKS: MarkDef[] = [
  { kind: 'terz', label: 'Терцы', count: (s) => s.terzes },
  { kind: 'fifty', label: 'Полтины', count: (s) => s.fifties },
  { kind: 'hundred', label: 'Сотни', count: (s) => s.hundreds },
  { kind: 'bella', label: 'Беллы', count: (s) => s.bellas },
  { kind: 'bait', label: 'Бэйты', count: (s) => s.baits },
  { kind: 'ski', label: 'Лыжи', count: (s) => s.skis },
  { kind: 'penalty', label: 'Штрафы', count: (s) => s.penaltyPoints },
];

/** Пометки из фактов пары: только ненулевые, в порядке MARKS. */
function statMarks(s: Pick<TeamStats, 'terzes' | 'fifties' | 'hundreds' | 'bellas' | 'baits' | 'skis' | 'penaltyPoints'>): EndMark[] {
  return MARKS.flatMap((d) => {
    const n = d.count(s as TeamStats);
    if (n === 0) return [];
    return [{ kind: d.kind, count: n, value: d.kind === 'penalty' ? `−${n}` : `×${n}`, label: t(d.label) }];
  });
}

const played = (made: number, of: number): StatTeam['played'] => ({ made, of, text: `${made} ${t('из')} ${of}` });

function achievementItem(id: AchievementId, count = 1): EndAchievement {
  const def = achievementDef(id);
  return { id, icon: def.icon ?? 'medal', title: t(def.title), description: t(def.description), soft: def.tone === 'soft', count };
}

const handOf = (h: { index: number; points: number } | null): StatHand | null => (h ? { points: h.points, no: h.index + 1 } : null);

export function endSummary(match: Match, matches: readonly Match[], now: number): EndSummary {
  const state = computeMatch(match);
  const { teams } = match;
  const winner = state.winner;
  const stats = matchStats(match, state);
  const inSeries = matchSeries(matches, match, now);
  // Серия нужна ачивкам серии («Неудержимые» — если этой партией пара выиграла три подряд).
  const earned = achievements(match, inSeries?.series.matches ?? null);
  const order: TeamId[] = winner === 'B' ? ['B', 'A'] : ['A', 'B'];

  // Кто играл — только у круговой: у обычной партии игроков больше нет (старые сохранения их не показывают).
  const players = winner && match.roundRobin ? teams[winner].players.filter(Boolean).join(' и ') : '';
  const facts = [players, handsCount(match.hands.length), match.finishedAt !== null ? duration(match.finishedAt - match.createdAt) : '']
    .filter(Boolean)
    .join(' · ');

  const team = (id: TeamId): EndTeam => {
    const s = stats.teams[id];
    return {
      team: id,
      name: teams[id].name,
      winner: winner === id,
      played: played(s.handsMade, s.handsPlayed),
      marks: statMarks(s),
      wordPoints: s.wordPoints,
      best: handOf(s.bestHand),
      worst: handOf(s.worstHand),
      achievements: earned[id].map((a) => achievementItem(a)),
    };
  };

  let settled: EndSummary['settlement'] = null;
  if (match.stake) {
    const s = settlement(match, state);
    if (s) {
      const text = settlementText(s, match.stake, teams);
      settled = { settled: true, main: text.main, lines: [text.breakdown, text.perPlayer] };
    } else {
      settled = { settled: false, main: t('Победителя нет — рассчитываться не за что'), lines: [stakeSummary(match.stake)] };
    }
  }

  return {
    names: { A: teams.A.name, B: teams.B.name },
    totals: { ...state.totals },
    winner,
    status: winner ? t(`Победа «${teams[winner].name}»`) : t('Партия завершена'),
    facts,
    settlement: settled,
    series: inSeries && {
      summary: inSeries.series,
      no: inSeries.no,
      label: t(`Серия · партия ${inSeries.no}`),
      score: seriesScore(inSeries.series),
      totals: inSeries.series.totals.map((total) => seriesTotalText(total, inSeries.series.names)),
    },
    teams: order.map(team),
    chart: endChart(match, state),
  };
}

// ---------------------------------------------------------------------------------------------
// Статистика серии: то же, что статистика пар в итогах партии, но суммой по всем партиям серии.
// ---------------------------------------------------------------------------------------------

type Counted = 'handsMade' | 'handsPlayed' | 'terzes' | 'fifties' | 'hundreds' | 'bellas' | 'baits' | 'skis' | 'penaltyPoints' | 'wordPoints';
const COUNTED: Counted[] = ['handsMade', 'handsPlayed', 'terzes', 'fifties', 'hundreds', 'bellas', 'baits', 'skis', 'penaltyPoints', 'wordPoints'];

/**
 * Статистика пар за серию: счётчики (игры, пометки, «за слово») — суммой по партиям серии; лучшая и худшая сдача —
 * самые-самые за серию (с номером партии и сдачи; при равенстве — более ранняя); ачивки — сколько партий каждая получена.
 * Пары — как в счёте серии: по названию, на какой бы стороне (A/B) они ни сидели в партии (pairSides).
 * Партии без сдач ничего не добавляют; удалённой партии просто нет в серии. Лидер по партиям — `winner`.
 */
export function seriesStats(series: Pick<SeriesSummary, 'matches' | 'names' | 'wins'>): SeriesStatTeam[] {
  const acc = ([0, 1] as const).map(() => ({
    sums: Object.fromEntries(COUNTED.map((k) => [k, 0])) as Record<Counted, number>,
    best: null as StatHand | null,
    worst: null as StatHand | null,
    achievements: new Map<AchievementId, number>(),
  }));
  series.matches.forEach((match, i) => {
    const state = computeMatch(match);
    const stats = matchStats(match, state);
    const earned = achievements(match, series.matches);
    const side = pairSides(series.names, match);
    for (const team of ['A', 'B'] as const) {
      const a = acc[side[team]]!;
      const s = stats.teams[team];
      for (const k of COUNTED) a.sums[k] += s[k];
      if (s.bestHand && s.bestHand.points > (a.best?.points ?? 0)) a.best = { ...handOf(s.bestHand)!, game: i + 1 };
      if (s.worstHand && s.worstHand.points > (a.worst?.points ?? 0)) a.worst = { ...handOf(s.worstHand)!, game: i + 1 };
      for (const id of earned[team]) a.achievements.set(id, (a.achievements.get(id) ?? 0) + 1);
    }
  });
  const lead: PairIndex | null = series.wins[0] === series.wins[1] ? null : series.wins[0] > series.wins[1] ? 0 : 1;
  return ([0, 1] as const).map((pair): SeriesStatTeam => {
    const a = acc[pair]!;
    return {
      pair,
      name: series.names[pair],
      winner: lead === pair,
      played: played(a.sums.handsMade, a.sums.handsPlayed),
      marks: statMarks(a.sums),
      wordPoints: a.sums.wordPoints,
      best: a.best,
      worst: a.worst,
      achievements: [...a.achievements].map(([id, count]) => achievementItem(id, count)),
    };
  });
}

// ---------------------------------------------------------------------------------------------
// График партии: нарастающий счёт обеих пар по сдачам и события сдач (бэйт, лыжа, штраф, висяк) —
// мягкими вертикальными полосками в колонке сдачи. Комбинации на графике не показываем — их видно
// в статистике. Экран (MatchChart) и картинка (share/endImage) рисуют одно и то же: данные — здесь,
// координаты — chartGeometry, цвета полосок — CHART_BANDS.
// ---------------------------------------------------------------------------------------------

/** События сдачи — те же, что пометки в записке. */
export type ChartEventKind = Extract<MarkKind, 'bait' | 'ski' | 'penalty' | 'hanging'>;

export interface ChartEvent {
  /** Номер сдачи с единицы: полоска — в колонке от точки до сдачи до точки после неё. */
  hand: number;
  /** Чьё событие: кто получил бэйт / лыжу / штраф, у кого висяк. */
  team: TeamId;
  kind: ChartEventKind;
  /** Часть полоски: несколько событий в одной сдаче делят колонку по ширине (part из parts, слева направо). */
  part: number;
  parts: number;
}

export interface ChartAxis {
  min: number;
  max: number;
  /** Подписанные деления. */
  ticks: number[];
}

export interface EndChart {
  /** Счёт пар по сдачам: [0] — начало (начальный счёт), [i] — после i-й сдачи. */
  series: Record<TeamId, number[]>;
  events: ChartEvent[];
  /** Цель партии — пунктиром, если до неё дошли хотя бы на три четверти; иначе null. */
  target: number | null;
  /** Победители — их линия главная; без победителя — null. */
  winner: TeamId | null;
  /** Ось X — номера сдач, от 0 (начало) до числа сдач. */
  x: ChartAxis;
  /** Ось Y — счёт; в диапазоне все точки, ноль и цель (если показана). */
  y: ChartAxis;
}

/** Порядок событий: в колонке сдачи (слева направо) и в легенде. */
export const CHART_EVENT_ORDER: ChartEventKind[] = ['bait', 'ski', 'penalty', 'hanging'];

/**
 * Цвет полоски события — токен темы и непрозрачность (одно и то же на экране и на картинке).
 * Бэйт и штраф — оттенки красного (штраф гуще), лыжа — акцентом, висяк — жёлтым, как в записке.
 * Мягко: линии счёта поверх остаются главными.
 */
export const CHART_BANDS: Record<ChartEventKind, { color: 'danger' | 'accent' | 'warning'; alpha: number }> = {
  bait: { color: 'danger', alpha: 0.14 },
  ski: { color: 'accent', alpha: 0.16 },
  penalty: { color: 'danger', alpha: 0.28 },
  hanging: { color: 'warning', alpha: 0.2 },
};

/** «Круглый» шаг деления не меньше raw: 1, 2, 2,5, 5 × 10ⁿ (для сдач — только целые 1, 2, 5 × 10ⁿ). */
function niceStep(raw: number, whole = false): number {
  const pow = 10 ** Math.floor(Math.log10(Math.max(raw, 1e-9)));
  const steps = whole ? [1, 2, 5, 10] : [1, 2, 2.5, 5, 10];
  for (const m of steps) if (m * pow >= raw && (!whole || m * pow >= 1)) return m * pow;
  return 10 * pow;
}

/** Партия → данные графика. Без сдач — null. Ничего не считает сам: счёт и исходы — из computeMatch. */
export function endChart(match: Match, state: MatchState = computeMatch(match)): EndChart | null {
  const n = state.rows.length;
  if (n === 0) return null;

  const series: Record<TeamId, number[]> = { A: [state.start.A], B: [state.start.B] };
  const events: ChartEvent[] = [];
  for (const row of state.rows) {
    series.A.push(row.totals.A);
    series.B.push(row.totals.B);
    const input = match.hands[row.index]!.input;
    const { outcome } = row.result;
    const found: { kind: ChartEventKind; team: TeamId }[] = [];
    if (outcome === 'bait') found.push({ kind: 'bait', team: row.playing });
    // Лыжа — как в записке: при пересдаче из-за штрафа её нет.
    if (input.ski && outcome !== 'penalty') found.push({ kind: 'ski', team: input.ski });
    if (input.penalty) found.push({ kind: 'penalty', team: input.penalty.team });
    // Штраф за бэйт (3-й и следующие) — из подсчёта (computeMatch), правила здесь не повторяем.
    if (row.baitPenalty > 0) found.push({ kind: 'penalty', team: row.playing });
    if (outcome === 'hanging') found.push({ kind: 'hanging', team: row.playing });
    // Один и тот же штраф одной паре дважды не рисуем (ручной и за бэйт — одна часть полоски).
    const unique = found.filter((e, i) => found.findIndex((f) => f.kind === e.kind && f.team === e.team) === i);
    unique.sort((a, b) => CHART_EVENT_ORDER.indexOf(a.kind) - CHART_EVENT_ORDER.indexOf(b.kind) || a.team.localeCompare(b.team));
    unique.forEach((e, part) => events.push({ hand: row.index + 1, team: e.team, kind: e.kind, part, parts: unique.length }));
  }

  const values = [...series.A, ...series.B];
  const top = Math.max(...values);
  const target = match.rules.target > 0 && top >= match.rules.target * 0.75 ? match.rules.target : null;
  const lo = Math.min(0, ...values);
  const hi = Math.max(top, target ?? 0, lo + 1);
  const yStep = niceStep((hi - lo) / 5);
  const yMin = Math.floor(lo / yStep) * yStep;
  const yMax = Math.ceil(hi / yStep) * yStep;
  const yTicks: number[] = [];
  for (let v = yMin; v <= yMax + 1e-9; v += yStep) {
    // Деление у самой цели не подписываем — там подпись цели.
    if (target === null || Math.abs(v - target) >= yStep * 0.5) yTicks.push(Math.round(v * 100) / 100);
  }

  const xStep = niceStep(n / 6, true);
  const xTicks: number[] = [];
  for (let i = xStep; i <= n; i += xStep) xTicks.push(i);
  const last = xTicks[xTicks.length - 1] ?? 0;
  if (last !== n && n - last > xStep / 2) xTicks.push(n);

  return {
    series,
    events,
    target,
    winner: state.winner,
    x: { min: 0, max: n, ticks: xTicks },
    y: { min: yMin, max: yMax, ticks: yTicks },
  };
}

/** Поля графика: слева — подписи счёта, снизу — номера сдач. */
export interface ChartFrame {
  width: number;
  height: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface ChartBand extends ChartEvent {
  /** Прямоугольник полоски (её части) на всю высоту области построения. */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ChartGeometry {
  /** Ломаная каждой пары: [x, y] по точкам series. */
  lines: Record<TeamId, [number, number][]>;
  yTicks: { value: number; y: number }[];
  xTicks: { value: number; x: number }[];
  target: { value: number; y: number } | null;
  /** Полоски событий: колонка сдачи (между точками до и после неё) с зазором gap, поделённая на parts частей. */
  bands: ChartBand[];
  /** Область построения. */
  plot: { x0: number; x1: number; y0: number; y1: number };
}

/** Данные графика → координаты в рамке (одинаково для SVG на экране и canvas на картинке). gap — зазор между колонками сдач. */
export function chartGeometry(chart: EndChart, frame: ChartFrame, gap = 0): ChartGeometry {
  const x0 = frame.left;
  const x1 = frame.width - frame.right;
  const y0 = frame.top;
  const y1 = frame.height - frame.bottom;
  const px = (i: number) => x0 + ((x1 - x0) * (i - chart.x.min)) / Math.max(1, chart.x.max - chart.x.min);
  const py = (v: number) => y1 - ((y1 - y0) * (v - chart.y.min)) / Math.max(1, chart.y.max - chart.y.min);
  const line = (team: TeamId) => chart.series[team].map((v, i): [number, number] => [px(i), py(v)]);
  const bands = chart.events.map((e): ChartBand => {
    const left = px(e.hand - 1);
    const width = px(e.hand) - left;
    // Зазор — не больше пятой части колонки, чтобы в длинной партии полоски не исчезли.
    const inset = Math.min(gap, width / 5) / 2;
    const w = (width - 2 * inset) / e.parts;
    return { ...e, x: left + inset + w * e.part, y: y0, w, h: y1 - y0 };
  });
  return {
    lines: { A: line('A'), B: line('B') },
    yTicks: chart.y.ticks.map((value) => ({ value, y: py(value) })),
    xTicks: chart.x.ticks.map((value) => ({ value, x: px(value) })),
    target: chart.target === null ? null : { value: chart.target, y: py(chart.target) },
    bands,
    plot: { x0, x1, y0, y1 },
  };
}

/** События, которые были в партии, — в порядке легенды. */
export const chartEventKinds = (chart: Pick<EndChart, 'events'>): ChartEventKind[] =>
  CHART_EVENT_ORDER.filter((k) => chart.events.some((e) => e.kind === k));

/** Цвет линии пары (имя токена темы): победители — зелёным, вторая — приглушённо; без победителя — акцент и приглушённо. */
export function chartLineColor(chart: Pick<EndChart, 'winner'>, team: TeamId): 'success' | 'accent' | 'hint' {
  if (chart.winner) return chart.winner === team ? 'success' : 'hint';
  return team === 'A' ? 'accent' : 'hint';
}

/** Пометки в статистике итогов: «без пометок» — словами (статистике нужны названия). */
export const statMarkStyle = (style: MarkStyle): MarkStyle => (style === 'none' ? 'words' : style);
