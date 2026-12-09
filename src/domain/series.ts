import { computeMatch } from './scoring';
import { matchTransfer } from './stake';
import type { Match, Rules, Stake, TeamId } from './types';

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
//   возобновлена    — seriesReopenedAt у партий серии: отметка позже ручного закрытия его отменяет, а автозакрытие
//                     считается от max(последнее событие, возобновление). Из отметок разных устройств побеждает поздняя.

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

/**
 * Свои настройки конкретной серии — выбираются в карточке «Серия» новой партии и хранятся у партий серии (`seriesOptions`).
 * Действуют настройки самой поздней партии серии, у которой они есть; не задано (старые серии) — глобальные
 * из Настройки → «Серии партий» (они же — значения по умолчанию для новых серий).
 */
export interface SeriesOptions {
  /** Через сколько часов без событий серия закрывается сама. */
  autoClose?: SeriesAutoClose;
  /** Показывать общий расчёт серии. */
  totals?: boolean;
}

/** Настройки серии со значениями по умолчанию. */
export interface ResolvedSeriesOptions {
  autoClose: SeriesAutoClose;
  totals: boolean;
}

/** Только известные значения: из облака может прийти что угодно. */
function cleanOptions(o: SeriesOptions | undefined): SeriesOptions {
  const out: SeriesOptions = {};
  if (o && SERIES_AUTO_CLOSE.includes(o.autoClose as SeriesAutoClose)) out.autoClose = o.autoClose;
  if (o && typeof o.totals === 'boolean') out.totals = o.totals;
  return out;
}

/** Свои настройки серии из её партий (по порядку игры): действуют настройки самой поздней партии, где они есть. */
export function ownSeriesOptions(list: readonly Pick<Match, 'seriesOptions'>[]): SeriesOptions {
  for (let i = list.length - 1; i >= 0; i--) {
    const own = list[i]!.seriesOptions;
    if (own) return cleanOptions(own);
  }
  return {};
}

/** Настройки серии: свои, а чего нет — из глобальных (Настройки → «Серии партий»). */
export function resolveSeriesOptions(
  own: SeriesOptions | undefined,
  prefs: Pick<SeriesPrefs, 'autoClose' | 'totals'>,
): ResolvedSeriesOptions {
  const o = cleanOptions(own);
  return { autoClose: o.autoClose ?? prefs.autoClose, totals: o.totals ?? prefs.totals };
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
  /** Есть что продолжать (реванш, открытая серия, только что сыгранная партия тех же пар) — тумблер «Серия» в новой партии включён сам. */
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
    enabled: s.seriesEnabled ?? false,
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
  /** Когда серию последний раз возобновили («Возобновить серию»); null — не возобновляли. */
  reopenedAt: number | null;
  /** Свои настройки серии (см. SeriesOptions); пусто — по глобальным. */
  options: SeriesOptions;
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
export function pairSides(names: readonly [string, string], match: Pick<Match, 'teams'>): Record<TeamId, PairIndex> {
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
 * `idleMs` — через сколько без событий серия закрывается сама; null — только вручную. Это значение по умолчанию:
 * если у серии своя настройка «Закончится сама через», действует она.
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
    const side = pairSides(names, m);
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

  const options = ownSeriesOptions(list);
  const idle = options.autoClose !== undefined ? seriesIdleMs(options.autoClose) : idleMs;
  const activity = Math.max(...list.map(lastActivity));
  const closedAt = seriesClosedAt(list, now, idle);
  const reopened = Math.max(0, ...list.map((m) => m.seriesReopenedAt ?? 0));
  return {
    id: seriesId,
    matches: list,
    names,
    wins,
    totals,
    createdAt: list[0]!.createdAt,
    lastActivity: activity,
    closedAt,
    reopenedAt: reopened > 0 ? reopened : null,
    options,
  };
}

/**
 * Когда серия закрылась; null — идёт. Отметки берём самые поздние по всем партиям серии (после слияния с облаком
 * у разных партий они могут быть разными):
 *   закрыли вручную позже, чем возобновили, — закрыта с этой отметки;
 *   иначе — сама, если с max(последнее событие, возобновление) прошло `idleMs` (null — сама не закрывается).
 */
export function seriesClosedAt(
  list: readonly Pick<Match, 'createdAt' | 'finishedAt' | 'hands' | 'seriesClosedAt' | 'seriesReopenedAt'>[],
  now: number,
  idleMs: number | null,
): number | null {
  if (list.length === 0) return null;
  const manual = Math.max(0, ...list.map((m) => m.seriesClosedAt ?? 0));
  const reopened = Math.max(0, ...list.map((m) => m.seriesReopenedAt ?? 0));
  if (manual > 0 && manual > reopened) return manual;
  const since = Math.max(reopened, ...list.map(lastActivity));
  return idleMs !== null && now - since >= idleMs ? since + idleMs : null;
}

/** Последнее событие серии с учётом возобновления: от него серия «свежая» для новой партии. */
const freshness = (s: Pick<SeriesSummary, 'lastActivity' | 'reopenedAt'>): number => Math.max(s.lastActivity, s.reopenedAt ?? 0);

/**
 * Другие идущие серии тех же пар — их закроет возобновление серии `seriesId` (две открытые серии одних пар не нужны).
 * Пусто — конфликта нет. Самая свежая — первой.
 */
export function reopenConflicts(matches: readonly Match[], seriesId: string, now: number, idleMs: number | null = SERIES_IDLE_MS): SeriesSummary[] {
  const target = seriesSummary(matches, seriesId, now, undefined, idleMs);
  if (!target) return [];
  return allSeries(matches, now, idleMs).filter((s) => s.id !== seriesId && s.closedAt === null && samePairs(s.names, target.names));
}

/**
 * «Возобновить серию»: партиям серии — отметка возобновления (`seriesReopenedAt = now`), ручное закрытие снимаем;
 * другие идущие серии тех же пар закрываем вручную (`seriesClosedAt = now`). Изменённым партиям — `updatedAt = now`,
 * чтобы слияние с облаком взяло их. Серии нет или она и так идёт — список без изменений.
 */
export function reopenSeries(matches: readonly Match[], seriesId: string, now: number, idleMs: number | null = SERIES_IDLE_MS): Match[] {
  const target = seriesSummary(matches, seriesId, now, undefined, idleMs);
  if (!target || target.closedAt === null) return [...matches];
  const close = new Set(reopenConflicts(matches, seriesId, now, idleMs).map((s) => s.id));
  return matches.map((m) => {
    if (m.seriesId === seriesId) {
      const next: Match = { ...m, seriesReopenedAt: now, updatedAt: now };
      delete next.seriesClosedAt;
      return next;
    }
    if (m.seriesId && close.has(m.seriesId)) return { ...m, seriesClosedAt: now, updatedAt: now };
    return m;
  });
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
    const side = pairSides(series.names, m);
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
 *   start — начинает серию вместе с прошлой партией (реванш или только что сыгранная партия тех же пар без серии).
 */
export type SeriesLink = { kind: 'join'; seriesId: string } | { kind: 'start'; withMatch: string };

/** Что передать в createMatch: продолжить (SeriesLink) или начать новую серию с этой партии (`new`). */
export type SeriesStart = SeriesLink | { kind: 'new' };

/**
 * Можно ли новой партии с такими названиями пар продолжить серию. null — продолжать нечего.
 * Названия сравниваем без учёта сторон. По порядку:
 *   1. реванш (`rematchOf`) после партии из открытой серии — продолжает её серию;
 *   2. реванш после партии, которая была сама по себе, — начинает серию из двух;
 *   3. иначе — самое свежее из: открытая серия с теми же парами или законченная партия тех же пар без серии,
 *      с которой прошло меньше времени автозакрытия (`idleMs`; «никогда» — 12 ч) — с ней начинается серия из двух.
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
  if (source && !source.roundRobin && samePairs(teamNames(source), names)) {
    if (!source.seriesId) return { kind: 'start', withMatch: source.id };
    if (open.some((s) => s.id === source.seriesId)) return { kind: 'join', seriesId: source.seriesId };
  }
  const recentWindow = idleMs ?? SERIES_IDLE_MS;
  const alone = matches
    .filter((m) => !m.seriesId && !m.roundRobin && m.finishedAt !== null && samePairs(teamNames(m), names) && now - lastActivity(m) < recentWindow)
    .sort((a, b) => lastActivity(b) - lastActivity(a))[0];
  const series = [...open].sort((a, b) => freshness(b) - freshness(a))[0];
  if (alone && (!series || lastActivity(alone) > freshness(series))) return { kind: 'start', withMatch: alone.id };
  return series ? { kind: 'join', seriesId: series.id } : null;
}

/** Что можно продолжить в новой партии: серия (или партия, с которой она начнётся), номер партии, счёт, настройки. */
export interface SeriesCandidate {
  link: SeriesLink;
  /** Последняя сыгранная партия серии (или та, с которой серия начнётся): с неё берём правила, цель и расчёт. */
  from: Match;
  /** Названия пар — со сторон новой партии (как она их записала). */
  names: [string, string];
  /** Номер новой партии в серии (с единицы). */
  no: number;
  /** Счёт по партиям со сторон новой партии: names[0] — слева. */
  wins: [number, number];
  /** Свои настройки серии (пусто — у серии их нет, действуют глобальные). */
  own: SeriesOptions;
  /** Настройки серии: свои или глобальные. */
  options: ResolvedSeriesOptions;
}

/**
 * Что продолжать в новой партии — для карточки «Серия». null — продолжать нечего (или серии выключены в настройках).
 * Правило выбора — seriesToContinue; время автозакрытия и настройки по умолчанию — из глобальных настроек серий.
 */
export function seriesCandidate(
  matches: readonly Match[],
  names: readonly [string, string],
  now: number,
  prefs: SeriesPrefs,
  rematchOf?: string,
): SeriesCandidate | null {
  if (!prefs.enabled) return null;
  const link = seriesToContinue(matches, names, now, rematchOf, prefs.idleMs);
  if (!link) return null;
  const anchor = { teams: { A: { name: names[0], players: ['', ''] }, B: { name: names[1], players: ['', ''] } } } as Pick<Match, 'teams'>;
  const list =
    link.kind === 'join'
      ? seriesMatches(matches, link.seriesId)
      : matches.filter((m) => m.id === link.withMatch).map((m) => ({ ...m, seriesId: '~new' }));
  const id = link.kind === 'join' ? link.seriesId : '~new';
  const summary = seriesSummary(list, id, now, anchor, prefs.idleMs);
  const from = summary?.matches[summary.matches.length - 1];
  if (!summary || !from) return null;
  return {
    link,
    from: matches.find((m) => m.id === from.id) ?? from,
    names: [names[0], names[1]],
    no: summary.matches.length + 1,
    wins: summary.wins,
    own: summary.options,
    options: resolveSeriesOptions(summary.options, prefs),
  };
}

/** Что продолжение серии подставляет в новую партию: правила (с целью) и расчёт последней партии серии. */
export function seriesPrefill(candidate: Pick<SeriesCandidate, 'from'>): { rules: Rules; stake: Stake | null } {
  const { rules, stake } = candidate.from;
  return { rules: { ...rules }, stake: stake ? { ...stake } : null };
}

/** Карточка «Серия» в черновике новой партии: только то, что тронули руками; остальное — по умолчанию. */
export interface SeriesDraft {
  /** Тумблер «Серия». Не задано — включён сам, если есть что продолжить (и включено «Реванш продолжает серию»). */
  on?: boolean;
  /** «Продолжить серию» / «Начать новую». Не задано — продолжить (если есть что). */
  mode?: 'continue' | 'new';
  autoClose?: SeriesAutoClose;
  totals?: boolean;
}

/** Что выбрано в карточке «Серия» и как партия встанет в серию. */
export interface SeriesChoice {
  on: boolean;
  mode: 'continue' | 'new';
  /** Настройки серии, как их видно в карточке. */
  options: ResolvedSeriesOptions;
  /** Что передать в createMatch; null — партия сама по себе. */
  start: SeriesStart | null;
  /** Что записать новой партии в `seriesOptions`; undefined — ничего (продолжаем серию без своих настроек и ничего не меняли). */
  save: SeriesOptions | undefined;
}

/**
 * Выбор в карточке «Серия» → как создать партию. Чистая функция:
 *   тумблер — как тронули, иначе включён сам, если есть что продолжить;
 *   «Продолжить» — настройки серии (свои или глобальные) + правки в карточке; «Начать новую» — глобальные + правки.
 * Новая серия всегда запоминает свои настройки; продолжение — только если у серии они уже есть или их поменяли.
 */
export function seriesChoice(candidate: SeriesCandidate | null, draft: SeriesDraft | undefined, prefs: SeriesPrefs): SeriesChoice {
  const d = draft ?? {};
  const on = prefs.enabled && (d.on ?? (candidate ? prefs.rematch : false));
  const mode: SeriesChoice['mode'] = candidate && d.mode !== 'new' ? 'continue' : 'new';
  const base = mode === 'continue' && candidate ? candidate.options : resolveSeriesOptions(undefined, prefs);
  const options: ResolvedSeriesOptions = { autoClose: d.autoClose ?? base.autoClose, totals: d.totals ?? base.totals };
  if (!on) return { on, mode, options, start: null, save: undefined };
  if (mode === 'continue' && candidate) {
    const touched = d.autoClose !== undefined || d.totals !== undefined || Object.keys(candidate.own).length > 0;
    return { on, mode, options, start: candidate.link, save: touched ? options : undefined };
  }
  return { on, mode, options, start: { kind: 'new' }, save: options };
}
