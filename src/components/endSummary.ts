// Итоги партии: партия → что показать на экране «Партия окончена» и на картинке итогов.
// Чистая функция без React и canvas: экран (EndScreen) и картинка (share/endImage) раскладывают одно и то же.
// Очки не считаются заново — всё из computeMatch / matchStats / settlement / achievements / matchSeries.

import { achievementDef, achievements, type AchievementIcon, type AchievementId } from '../domain/achievements';
import { computeMatch, type MatchState } from '../domain/scoring';
import { matchSeries, type SeriesSummary } from '../domain/series';
import { settlement } from '../domain/stake';
import { matchStats, type TeamStats } from '../domain/stats';
import type { Match, TeamId } from '../domain/types';
import { duration, handsCount, seriesScore, seriesTotalText, settlementText, stakeSummary } from '../format';
import { t } from '../i18n';
import type { IconStyle, MarkKind, MarkStyle } from './marks/icons';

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
  /** Мягкая анти-ачивка («Три болта») — серым. */
  soft: boolean;
}

export interface EndTeam {
  team: TeamId;
  name: string;
  winner: boolean;
  /** «Сыграли игр 3 из 4». */
  played: { made: number; of: number; text: string };
  /** Пометки пары за партию — только ненулевые. */
  marks: EndMark[];
  /** Очки «за слово» за партию. */
  wordPoints: number;
  /** Лучшая сдача: прибавка и номер сдачи с единицы. */
  best: { points: number; no: number } | null;
  achievements: EndAchievement[];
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

export function endSummary(match: Match, matches: readonly Match[], now: number): EndSummary {
  const state = computeMatch(match);
  const { teams } = match;
  const winner = state.winner;
  const stats = matchStats(match, state);
  const earned = achievements(match);
  const order: TeamId[] = winner === 'B' ? ['B', 'A'] : ['A', 'B'];

  const players = winner ? teams[winner].players.filter(Boolean).join(' и ') : '';
  const facts = [players, handsCount(match.hands.length), match.finishedAt !== null ? duration(match.finishedAt - match.createdAt) : '']
    .filter(Boolean)
    .join(' · ');

  const team = (id: TeamId): EndTeam => {
    const s = stats.teams[id];
    return {
      team: id,
      name: teams[id].name,
      winner: winner === id,
      played: { made: s.handsMade, of: s.handsPlayed, text: `${s.handsMade} ${t('из')} ${s.handsPlayed}` },
      marks: MARKS.flatMap((d) => {
        const n = d.count(s);
        if (n === 0) return [];
        return [{ kind: d.kind, count: n, value: d.kind === 'penalty' ? `−${n}` : `×${n}`, label: t(d.label) }];
      }),
      wordPoints: s.wordPoints,
      best: s.bestHand ? { points: s.bestHand.points, no: s.bestHand.index + 1 } : null,
      achievements: earned[id].map((a) => {
        const def = achievementDef(a);
        return { id: a, icon: def.icon ?? 'medal', title: t(def.title), description: t(def.description), soft: def.tone === 'soft' };
      }),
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

  const inSeries = matchSeries(matches, match, now);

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
// График партии: нарастающий счёт обеих пар по сдачам и события сдач (бэйт, лыжа, штраф, висяк).
// Комбинации на графике не показываем — их видно в статистике. Экран (MatchChart) и картинка
// (share/endImage) рисуют одно и то же: данные — здесь, координаты — chartGeometry.
// ---------------------------------------------------------------------------------------------

/** События сдачи на линии пары — теми же значками, что в записке. */
export type ChartEventKind = Extract<MarkKind, 'bait' | 'ski' | 'penalty' | 'hanging'>;

export interface ChartEvent {
  /** Номер сдачи с единицы (точка графика после этой сдачи). */
  hand: number;
  /** На чьей линии: кто получил бэйт / лыжу / штраф, у кого висяк. */
  team: TeamId;
  kind: ChartEventKind;
  /** Счёт пары после сдачи — высота точки. */
  score: number;
  /** Который по счёту значок в этой же точке (0, 1…) — чтобы значки не легли друг на друга. */
  stack: number;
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

/** Порядок значков в одной точке. */
const EVENT_ORDER: ChartEventKind[] = ['bait', 'ski', 'penalty', 'hanging'];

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
    if (outcome === 'hanging') found.push({ kind: 'hanging', team: row.playing });
    found.sort((a, b) => EVENT_ORDER.indexOf(a.kind) - EVENT_ORDER.indexOf(b.kind));
    const stacks: Record<TeamId, number> = { A: 0, B: 0 };
    for (const e of found) {
      events.push({ hand: row.index + 1, team: e.team, kind: e.kind, score: row.totals[e.team], stack: stacks[e.team]++ });
    }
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

export interface ChartGeometry {
  /** Ломаная каждой пары: [x, y] по точкам series. */
  lines: Record<TeamId, [number, number][]>;
  yTicks: { value: number; y: number }[];
  xTicks: { value: number; x: number }[];
  target: { value: number; y: number } | null;
  /** Центр значка события; значки в одной точке — друг над другом с шагом iconStep. */
  events: (ChartEvent & { x: number; y: number })[];
  /** Область построения. */
  plot: { x0: number; x1: number; y0: number; y1: number };
}

/** Данные графика → координаты в рамке (одинаково для SVG на экране и canvas на картинке). */
export function chartGeometry(chart: EndChart, frame: ChartFrame, iconStep: number): ChartGeometry {
  const x0 = frame.left;
  const x1 = frame.width - frame.right;
  const y0 = frame.top;
  const y1 = frame.height - frame.bottom;
  const px = (i: number) => x0 + ((x1 - x0) * (i - chart.x.min)) / Math.max(1, chart.x.max - chart.x.min);
  const py = (v: number) => y1 - ((y1 - y0) * (v - chart.y.min)) / Math.max(1, chart.y.max - chart.y.min);
  const line = (team: TeamId) => chart.series[team].map((v, i): [number, number] => [px(i), py(v)]);
  return {
    lines: { A: line('A'), B: line('B') },
    yTicks: chart.y.ticks.map((value) => ({ value, y: py(value) })),
    xTicks: chart.x.ticks.map((value) => ({ value, x: px(value) })),
    target: chart.target === null ? null : { value: chart.target, y: py(chart.target) },
    events: chart.events.map((e) => ({ ...e, x: px(e.hand), y: py(e.score) - e.stack * iconStep })),
    plot: { x0, x1, y0, y1 },
  };
}

/** Цвет линии пары (имя токена темы): победители — зелёным, вторая — приглушённо; без победителя — акцент и приглушённо. */
export function chartLineColor(chart: Pick<EndChart, 'winner'>, team: TeamId): 'success' | 'accent' | 'hint' {
  if (chart.winner) return chart.winner === team ? 'success' : 'hint';
  return team === 'A' ? 'accent' : 'hint';
}

/** Набор значков для графика: «словами» и «без пометок» значков нет — берём линейные (самые спокойные). */
export const chartIconStyle = (style: MarkStyle): IconStyle => (style === 'words' || style === 'none' ? 'line' : style);

/** Пометки в статистике итогов: «без пометок» — словами (статистике нужны названия). */
export const statMarkStyle = (style: MarkStyle): MarkStyle => (style === 'none' ? 'words' : style);
