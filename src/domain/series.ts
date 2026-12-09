import { computeMatch } from './scoring';
import { matchTransfer } from './stake';
import type { Match, TeamId } from './types';

// «Серия» — несколько партий подряд одних и тех же пар: общий счёт по партиям и общий расчёт.
// Чистые функции; правило общего расчёта — в docs/RULES.md.
//
// Отдельной записи «серия» нет: серия — это партии с одним `seriesId`. Всё остальное (какая партия по счёту,
// счёт по партиям, общий расчёт, закрыта ли серия) каждый раз пересчитывается из партий — поэтому удаление
// партии, правка сдачи и слияние с облаком не могут оставить серию «рассинхронизированной».
//
//   счёт по партиям — только законченные партии с победителем;
//   общий расчёт    — сумма платежей партий (matchTransfer) по каждой валюте отдельно, встречные — взаимозачётом;
//   закрыта         — вручную (seriesClosedAt хотя бы у одной партии) или сама: N часов без событий в серии
//                     (N — настройка «Серия заканчивается сама через…»: 3, 6, 12 — по умолчанию, 24 или «никогда»).

/** Через сколько часов без новых партий и сдач серия закрывается сама; «never» — только вручную. */
export const SERIES_AUTO_CLOSE = [3, 6, 12, 24, 'never'] as const;
export type SeriesAutoClose = (typeof SERIES_AUTO_CLOSE)[number];
export const DEFAULT_SERIES_AUTO_CLOSE: SeriesAutoClose = 12;

/** Через сколько без новых партий и сдач серия закрывается сама (по умолчанию). */
export const SERIES_IDLE_MS = 12 * 60 * 60 * 1000;

/** Настройка «заканчивается сама через…» → миллисекунды; null — не закрывается сама. Неизвестное значение — по умолчанию. */
export function seriesIdleMs(autoClose: SeriesAutoClose | undefined): number | null {
  if (autoClose === 'never') return null;
  const hours = typeof autoClose === 'number' && SERIES_AUTO_CLOSE.includes(autoClose) ? autoClose : (DEFAULT_SERIES_AUTO_CLOSE as number);
  return hours * 60 * 60 * 1000;
}

/** Настройки серий как их хранят (поля AppSettings; не задано — по умолчанию). */
export interface SeriesSettingsInput {
  seriesEnabled?: boolean;
  seriesRematch?: boolean;
  seriesAutoClose?: SeriesAutoClose;
  seriesTotals?: boolean;
  seriesLedgerLine?: boolean;
}

/** Настройки серий со значениями по умолчанию. */
export interface SeriesPrefs {
  /** Серии вообще: выключены — партии не встают в серии и серии нигде не видны (seriesId партий не трогаем). */
  enabled: boolean;
  /** Тумблер «Продолжить серию» в новой партии (и реванше) по умолчанию включён. */
  rematch: boolean;
  autoClose: SeriesAutoClose;
  /** Через сколько серия закрывается сама; null — только вручную. */
  idleMs: number | null;
  /** Показывать общий расчёт серии. */
  totals: boolean;
  /** Чип серии в записке. */
  ledgerLine: boolean;
}

export function resolveSeriesPrefs(s: SeriesSettingsInput): SeriesPrefs {
  const autoClose = s.seriesAutoClose !== undefined && SERIES_AUTO_CLOSE.includes(s.seriesAutoClose) ? s.seriesAutoClose : DEFAULT_SERIES_AUTO_CLOSE;
  return {
    enabled: s.seriesEnabled ?? true,
    rematch: s.seriesRematch ?? true,
    autoClose,
    idleMs: seriesIdleMs(autoClose),
    totals: s.seriesTotals ?? true,
    ledgerLine: s.seriesLedgerLine ?? true,
  };
}

/** Пара в серии: 0 и 1 — в том порядке, в каком пары стоят (A, B) в опорной партии. */
export type PairIndex = 0 | 1;
const otherPair = (p: PairIndex): PairIndex => (p === 0 ? 1 : 0);

/** Итог расчёта серии в одной валюте (после взаимозачёта). */
export interface SeriesTotal {
  /** Подпись валюты, как в расчёте партий; может быть пустой. */
  currency: string;
  /** Сколько одна пара должна другой; 0 — в расчёте (выиграли поровну). */
  amount: number;
  /** Доля каждого игрока платящей пары: amount / 2. */
  perPlayer: number;
  /** Кто платит и кому; null — в расчёте. */
  from: PairIndex | null;
  to: PairIndex | null;
  /** Сколько партий вошло в эту сумму. */
  matches: number;
}

export interface SeriesSummary {
  id: string;
  /** Партии серии по порядку: первая сыгранная — первой. */
  matches: Match[];
  /** Названия пар — как в опорной партии (её стороны A и B). */
  names: [string, string];
  /** Счёт по партиям: победы каждой пары (только законченные партии с победителем). */
  wins: [number, number];
  /** Общий расчёт: по строке на валюту, в порядке появления валют. Пусто — рассчитываться не за что. */
  totals: SeriesTotal[];
  /** Когда создали первую партию серии. */
  createdAt: number;
  /** Последнее событие в серии: новая партия, сдача, завершение. */
  lastActivity: number;
  /** Когда серия закрылась (вручную или сама); null — открыта. */
  closedAt: number | null;
}

/** Название пары для сравнения: без пробелов по краям и без учёта регистра. */
const pairKey = (name: string): string => name.trim().toLowerCase();

/** Те же ли две пары (в любом порядке сторон). */
export function samePairs(a: readonly [string, string], b: readonly [string, string]): boolean {
  const [a0, a1] = [pairKey(a[0]), pairKey(a[1])];
  const [b0, b1] = [pairKey(b[0]), pairKey(b[1])];
  return (a0 === b0 && a1 === b1) || (a0 === b1 && a1 === b0);
}

const teamNames = (m: Pick<Match, 'teams'>): [string, string] => [m.teams.A.name, m.teams.B.name];

/** Когда с партией последний раз что-то делали: создали, записали сдачу, завершили. */
export function lastActivity(m: Pick<Match, 'createdAt' | 'finishedAt' | 'hands'>): number {
  return Math.max(m.createdAt, m.finishedAt ?? 0, ...m.hands.map((h) => h.createdAt ?? 0));
}

/**
 * Какая пара серии сидит на какой стороне в этой партии. `TeamId` (A/B) — сторона в партии, а не пара:
 * в одной партии «Мы» могут быть A, в другой — B. Сопоставляем по названиям; если названия не совпали
 * ни так, ни наоборот (переименовали) — считаем, что стороны те же.
 */
function sides(names: readonly [string, string], match: Pick<Match, 'teams'>): Record<TeamId, PairIndex> {
  const [a, b] = [pairKey(match.teams.A.name), pairKey(match.teams.B.name)];
  const [n0, n1] = [pairKey(names[0]), pairKey(names[1])];
  const swapped = !(a === n0 && b === n1) && a === n1 && b === n0;
  return swapped ? { A: 1, B: 0 } : { A: 0, B: 1 };
}

/**
 * Партии серии по порядку игры (первая — первой).
 * Созданные в один миг идут в порядке, обратном списку: в сторе новые партии лежат первыми.
 */
export function seriesMatches(matches: readonly Match[], seriesId: string): Match[] {
  return matches
    .filter((m) => m.seriesId === seriesId)
    .reverse()
    .sort((a, b) => a.createdAt - b.createdAt);
}

/**
 * Итоги серии из списка партий. null — партий с таким `seriesId` нет (например, все удалили).
 * `anchor` — партия, со сторон которой смотрим (её A — пара 0, B — пара 1); не задана — последняя партия серии.
 * `idleMs` — через сколько без событий серия закрывается сама; null — только вручную.
 */
export function seriesSummary(
  matches: readonly Match[],
  seriesId: string,
  now: number,
  anchor?: Pick<Match, 'teams'>,
  idleMs: number | null = SERIES_IDLE_MS,
): SeriesSummary | null {
  const list = seriesMatches(matches, seriesId);
  const last = list[list.length - 1];
  if (!last) return null;
  const names = teamNames(anchor ?? last);

  const wins: [number, number] = [0, 0];
  // По каждой валюте: сколько пара 0 выиграла минус сколько проиграла.
  const balance = new Map<string, { currency: string; net: number; matches: number }>();
  for (const m of list) {
    const state = computeMatch(m);
    const side = sides(names, m);
    if (m.finishedAt !== null && state.winner) wins[side[state.winner]] += 1;
    // Партии без расчёта, незаконченные и без победителя платежа не дают.
    const transfer = matchTransfer(m, state);
    if (!transfer) continue;
    const key = transfer.currency.toLowerCase();
    const entry = balance.get(key) ?? { currency: transfer.currency, net: 0, matches: 0 };
    entry.net += side[transfer.to] === 0 ? transfer.amount : -transfer.amount;
    entry.matches += 1;
    balance.set(key, entry);
  }

  const totals = [...balance.values()].map(({ currency, net, matches }): SeriesTotal => {
    const to: PairIndex | null = net === 0 ? null : net > 0 ? 0 : 1;
    const amount = Math.abs(net);
    return { currency, amount, perPlayer: amount / 2, from: to === null ? null : otherPair(to), to, matches };
  });

  const activity = Math.max(...list.map(lastActivity));
  const manual = Math.max(0, ...list.map((m) => m.seriesClosedAt ?? 0));
  const closedAt = manual > 0 ? manual : idleMs !== null && now - activity >= idleMs ? activity + idleMs : null;
  return { id: seriesId, matches: list, names, wins, totals, createdAt: list[0]!.createdAt, lastActivity: activity, closedAt };
}

/** Партия серии строкой: счёт и победитель — в парах серии (0 — её первая пара), а не в сторонах A/B партии. */
export interface SeriesMatchRow {
  match: Match;
  /** Номер партии в серии с единицы. */
  no: number;
  totals: [number, number];
  /** Победитель законченной партии; null — партия идёт или закончена без победителя. */
  winner: PairIndex | null;
  /** Платёж партии (если играли на интерес и есть победитель): кому и сколько. */
  transfer: { to: PairIndex; amount: number; currency: string } | null;
}

/** Партии серии строками — для картинки «Поделиться». Ничего не считает заново, кроме computeMatch партий. */
export function seriesRows(series: Pick<SeriesSummary, 'matches' | 'names'>): SeriesMatchRow[] {
  return series.matches.map((m, i) => {
    const state = computeMatch(m);
    const side = sides(series.names, m);
    const totals: [number, number] = [0, 0];
    totals[side.A] = state.totals.A;
    totals[side.B] = state.totals.B;
    const transfer = matchTransfer(m, state);
    return {
      match: m,
      no: i + 1,
      totals,
      winner: m.finishedAt !== null && state.winner ? side[state.winner] : null,
      transfer: transfer ? { to: side[transfer.to], amount: transfer.amount, currency: transfer.currency } : null,
    };
  });
}

/** Серия партии: итоги со сторон этой партии и номер партии в серии (с единицы). null — партия не в серии. */
export function matchSeries(
  matches: readonly Match[],
  match: Match,
  now: number,
  idleMs: number | null = SERIES_IDLE_MS,
): { series: SeriesSummary; no: number } | null {
  if (!match.seriesId) return null;
  const series = seriesSummary(matches, match.seriesId, now, match, idleMs);
  if (!series) return null;
  return { series, no: series.matches.findIndex((m) => m.id === match.id) + 1 };
}

/** Все серии в списке партий; последние по событиям — первыми. */
export function allSeries(matches: readonly Match[], now: number, idleMs: number | null = SERIES_IDLE_MS): SeriesSummary[] {
  const ids = [...new Set(matches.map((m) => m.seriesId).filter((id): id is string => Boolean(id)))];
  return ids
    .map((id) => seriesSummary(matches, id, now, undefined, idleMs)!)
    .sort((a, b) => b.lastActivity - a.lastActivity);
}

/**
 * Как новая партия встаёт в серию:
 *   join  — продолжает открытую серию;
 *   start — начинает серию вместе с прошлой партией (реванш после партии, которая была сама по себе).
 */
export type SeriesLink = { kind: 'join'; seriesId: string } | { kind: 'start'; withMatch: string };

/**
 * Можно ли новой партии с такими названиями пар продолжить серию. null — продолжать нечего.
 * Названия сравниваем без учёта сторон. По порядку:
 *   1. реванш (`rematchOf`) после партии из открытой серии — продолжает её серию;
 *   2. реванш после партии, которая была сама по себе, — начинает серию из двух;
 *   3. иначе — открытая серия с теми же парами (если таких несколько — последняя по событиям).
 * Реванш после партии из закрытой серии её не продолжает: закрытая серия остаётся закрытой.
 */
export function seriesToContinue(
  matches: readonly Match[],
  names: readonly [string, string],
  now: number,
  rematchOf?: string,
  idleMs: number | null = SERIES_IDLE_MS,
): SeriesLink | null {
  const open = allSeries(matches, now, idleMs).filter((s) => s.closedAt === null && samePairs(s.names, names));
  const source = rematchOf ? matches.find((m) => m.id === rematchOf) : undefined;
  if (source && samePairs(teamNames(source), names)) {
    if (!source.seriesId) return { kind: 'start', withMatch: source.id };
    if (open.some((s) => s.id === source.seriesId)) return { kind: 'join', seriesId: source.seriesId };
  }
  return open[0] ? { kind: 'join', seriesId: open[0].id } : null;
}
