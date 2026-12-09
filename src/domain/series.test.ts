import { describe, expect, it } from 'vitest';
import {
  allSeries,
  matchSeries,
  resolveSeriesPrefs,
  samePairs,
  SERIES_AUTO_CLOSE,
  SERIES_IDLE_MS,
  seriesIdleMs,
  seriesMatches,
  seriesRows,
  seriesSummary,
  seriesToContinue,
  seriesCandidate,
  seriesChoice,
  seriesPrefill,
  ownSeriesOptions,
  resolveSeriesOptions,
  reopenConflicts,
  reopenSeries,
} from './series';
import type { Match, Stake, TeamId } from './types';
import { hands, match, rulesWith, stakeByMatch, stakeWith } from '../test/builders';

// «Серия» — партии с одним seriesId: счёт по партиям и общий расчёт всегда пересчитываются из партий.
// Партии до 301: две сдачи по 162 у победителей — 324 : 0.

const HOUR = 60 * 60 * 1000;
const NOW = 1_000_000_000_000;
const big = hands.made({ cardsA: 162 });
const theirs = hands.made({ playing: 'B', cardsA: 0 });

let seq = 0;
interface Played {
  winner?: TeamId | null;
  /** Цена партии («за партию», без марса) — сколько платят проигравшие. Нет — партия без расчёта. */
  price?: number;
  currency?: string;
  stake?: Stake;
  series?: string;
  at?: number;
  names?: [string, string];
  finished?: boolean;
  over?: Partial<Match>;
}
/** Партия серии «s»: по умолчанию законченная победой «Мы» (сторона A), без расчёта, час назад. */
function played({ winner = 'A', price, currency = 'грн', stake, series = 's', at = NOW - HOUR, names = ['Мы', 'Вы'], finished = true, over }: Played = {}): Match {
  const hs = winner === 'A' ? [big, big] : winner === 'B' ? [theirs, theirs] : [big];
  return match(hs, {
    id: `m${++seq}`,
    createdAt: at,
    finishedAt: finished ? at + 1 : null,
    rules: rulesWith({ target: 301 }),
    teams: { A: { name: names[0], players: ['', ''] }, B: { name: names[1], players: ['', ''] } },
    stake: stake ?? (price === undefined ? undefined : stakeByMatch({ matchAmount: price, mars: 'none', currency })),
    seriesId: series,
    ...over,
  });
}
const summary = (matches: Match[], now = NOW, anchor?: Match) => seriesSummary(matches, 's', now, anchor)!;

describe('счёт по партиям', () => {
  it('«Мы 3 : 2 Вы»: считаются только законченные партии с победителем', () => {
    const list = [
      played(), played(), played({ winner: 'B' }), played(), played({ winner: 'B' }),
      played({ winner: null }), // закончили досрочно — без победителя
      played({ finished: false }), // идёт (победа по очкам уже есть, но партию не завершили)
    ];
    const s = summary(list);
    expect(s.names).toEqual(['Мы', 'Вы']);
    expect(s.wins).toEqual([3, 2]);
    expect(s.matches).toHaveLength(7);
  });

  it('партии идут по порядку игры, как бы ни лежали в сторе (там новые — первыми)', () => {
    const a = played({ at: NOW - 3 * HOUR });
    const b = played({ at: NOW - 2 * HOUR });
    const c = played({ at: NOW - HOUR });
    expect(seriesMatches([c, a, b], 's').map((m) => m.id)).toEqual([a.id, b.id, c.id]);
    expect(matchSeries([c, a, b], b, NOW)!.no).toBe(2);
    expect(matchSeries([c, a, b], c, NOW)!.no).toBe(3);
    // Созданы в один миг — порядок обратный списку стора (там новые первыми).
    const [x, y] = [played({ at: 5 }), played({ at: 5 })];
    expect(seriesMatches([y, x], 's').map((m) => m.id)).toEqual([x.id, y.id]);
  });

  it('чужие партии и партии других серий не считаются; партия без серии — не в серии', () => {
    const alone = played({ over: { seriesId: undefined } });
    const list = [played(), played({ series: 'other', winner: 'B' }), alone];
    expect(summary(list).wins).toEqual([1, 0]);
    expect(matchSeries(list, alone, NOW)).toBeNull();
    expect(seriesSummary(list, 'нет такой', NOW)).toBeNull();
  });
});

describe('общий расчёт', () => {
  it('сумма по партиям: «Вы → Мы: 140 грн, по 70 с игрока»', () => {
    const s = summary([played({ price: 100 }), played({ price: 40 })]);
    expect(s.totals).toEqual([{ currency: 'грн', amount: 140, perPlayer: 70, from: 1, to: 0, matches: 2 }]);
  });

  it('взаимозачёт: одни выиграли 100, другие 60 — итог 40 в пользу первых', () => {
    const s = summary([played({ price: 100 }), played({ winner: 'B', price: 60 })]);
    expect(s.totals).toEqual([{ currency: 'грн', amount: 40, perPlayer: 20, from: 1, to: 0, matches: 2 }]);
    // В другую сторону — платят «Мы».
    const back = summary([played({ price: 60 }), played({ winner: 'B', price: 100 })]);
    expect(back.totals[0]).toMatchObject({ amount: 40, from: 0, to: 1 });
  });

  it('выиграли поровну — в расчёте: сумма 0, платить некому', () => {
    const s = summary([played({ price: 100 }), played({ winner: 'B', price: 100 })]);
    expect(s.totals).toEqual([{ currency: 'грн', amount: 0, perPlayer: 0, from: null, to: null, matches: 2 }]);
  });

  it('разные валюты не складываются — по строке на каждую, в порядке появления', () => {
    const s = summary([
      played({ price: 100, at: NOW - 4 * HOUR }),
      played({ price: 5, currency: '$', winner: 'B', at: NOW - 3 * HOUR }),
      played({ price: 30, winner: 'B', at: NOW - 2 * HOUR }),
      played({ price: 2, currency: '$', winner: 'B', at: NOW - HOUR }),
    ]);
    expect(s.totals).toEqual([
      { currency: 'грн', amount: 70, perPlayer: 35, from: 1, to: 0, matches: 2 },
      { currency: '$', amount: 7, perPlayer: 3.5, from: 0, to: 1, matches: 2 },
    ]);
  });

  it('валюта сравнивается без пробелов по краям и регистра; расчёт без подписи валюты — своя строка', () => {
    const s = summary([played({ price: 10, currency: 'Грн ', at: NOW - 3 * HOUR }), played({ price: 10, currency: 'грн', at: NOW - 2 * HOUR }), played({ price: 3, currency: '' })]);
    expect(s.totals.map((t) => [t.currency, t.amount])).toEqual([['Грн', 20], ['', 3]]);
  });

  it('расчёт «за очки» и марс входят той суммой, что у партии (matchTransfer)', () => {
    // 324 : 0, 1 грн за 10 очков → 32, марс ×2 → 64; плюс 100 за партию у соперников.
    const s = summary([played({ stake: stakeWith() }), played({ winner: 'B', price: 100 })]);
    expect(s.totals[0]).toMatchObject({ amount: 36, perPlayer: 18, from: 0, to: 1 });
  });

  it('партия без расчёта в сумму не входит, но в счёт по партиям — входит', () => {
    const s = summary([played({ price: 100 }), played({ winner: 'B' }), played({ winner: 'B', over: { stake: null } })]);
    expect(s.wins).toEqual([1, 2]);
    expect(s.totals).toEqual([{ currency: 'грн', amount: 100, perPlayer: 50, from: 1, to: 0, matches: 1 }]);
  });

  it('партия без победителя и незаконченная не входят ни в сумму, ни в счёт', () => {
    const s = summary([played({ price: 100 }), played({ winner: null, price: 500 }), played({ winner: 'B', price: 500, finished: false })]);
    expect(s.wins).toEqual([1, 0]);
    expect(s.totals).toEqual([{ currency: 'грн', amount: 100, perPlayer: 50, from: 1, to: 0, matches: 1 }]);
  });

  it('ни одной партии с расчётом — строк расчёта нет', () => {
    expect(summary([played(), played({ winner: 'B' })]).totals).toEqual([]);
  });

  it('удалённая партия: её просто нет в списке — счёт и расчёт пересчитываются без неё', () => {
    const first = played({ price: 100, at: NOW - 3 * HOUR });
    const second = played({ winner: 'B', price: 60, at: NOW - 2 * HOUR });
    const third = played({ price: 100, at: NOW - HOUR });
    expect(summary([first, second, third])).toMatchObject({ wins: [2, 1], totals: [{ amount: 140, from: 1, to: 0 }] });
    const left = [first, third]; // вторую удалили
    expect(summary(left)).toMatchObject({ wins: [2, 0], totals: [{ amount: 200, from: 1, to: 0 }] });
    expect(matchSeries(left, third, NOW)!.no).toBe(2);
    // Удалили все — серии больше нет.
    expect(seriesSummary([], 's', NOW)).toBeNull();
  });
});

describe('пары на разных сторонах', () => {
  // Во второй партии «Мы» записаны второй командой (сторона B).
  const first = played({ price: 100, at: NOW - 2 * HOUR }); // победа «Мы» (A)
  const second = played({ price: 60, names: ['Вы', 'Мы'], at: NOW - HOUR }); // победа стороны A — это «Вы»
  const third = played({ price: 30, names: [' вы', 'МЫ '], winner: 'B', at: NOW - HOUR / 2 }); // победа стороны B — «Мы»

  it('победы и деньги идут паре по названию, а не стороне A/B', () => {
    const s = summary([first, second, third], NOW, first);
    expect(s.names).toEqual(['Мы', 'Вы']);
    expect(s.wins).toEqual([2, 1]);
    // «Мы» выиграли 100 + 30, проиграли 60 → 70 в их пользу.
    expect(s.totals).toEqual([{ currency: 'грн', amount: 70, perPlayer: 35, from: 1, to: 0, matches: 3 }]);
  });

  it('смотрим со сторон нужной партии: слева — её первая команда', () => {
    const s = summary([first, second, third], NOW, second);
    expect(s.names).toEqual(['Вы', 'Мы']);
    expect(s.wins).toEqual([1, 2]);
    expect(s.totals[0]).toMatchObject({ amount: 70, from: 0, to: 1 });
    // Без опорной партии — со сторон последней партии серии.
    expect(summary([first, second, third]).names).toEqual([' вы', 'МЫ ']);
    expect(matchSeries([first, second, third], first, NOW)!.series.wins).toEqual([2, 1]);
  });

  it('пару переименовали посреди серии (названия не сходятся) — считаем по сторонам', () => {
    const renamed = played({ price: 50, names: ['Одесса', 'Вы'], winner: 'B' });
    expect(summary([first, renamed], NOW, first)).toMatchObject({ wins: [1, 1], totals: [{ amount: 50, from: 1, to: 0 }] });
  });

  it('samePairs: порядок сторон, пробелы и регистр не важны', () => {
    expect(samePairs(['Мы', 'Вы'], ['Вы', 'Мы'])).toBe(true);
    expect(samePairs(['Мы', 'Вы'], [' мы ', 'ВЫ'])).toBe(true);
    expect(samePairs(['Мы', 'Вы'], ['Мы', 'Они'])).toBe(false);
    expect(samePairs(['Мы', 'Мы'], ['Мы', 'Вы'])).toBe(false);
  });
});

describe('партии серии строками (для картинки)', () => {
  it('счёт, победитель и платёж — в парах серии, даже если пары сели на другие стороны', () => {
    const swapped = played({ winner: 'A', price: 60, names: ['Вы', 'Мы'], at: NOW - HOUR + 1 });
    const going = played({ winner: null, finished: false, price: 100, at: NOW - HOUR + 2 });
    const rows = seriesRows(summary([played({ price: 100 }), swapped, going]));
    expect(rows.map((r) => r.no)).toEqual([1, 2, 3]);
    expect(rows.map((r) => r.totals)).toEqual([[324, 0], [0, 324], [162, 0]]);
    expect(rows.map((r) => r.winner)).toEqual([0, 1, null]);
    expect(rows.map((r) => r.transfer)).toEqual([{ to: 0, amount: 100, currency: 'грн' }, { to: 1, amount: 60, currency: 'грн' }, null]);
  });
});

describe('закрытие серии', () => {
  it('идёт, пока с последнего события не прошло 12 часов; потом закрывается сама', () => {
    const list = [played({ at: NOW - 20 * HOUR }), played({ at: NOW - 11 * HOUR })];
    const last = NOW - 11 * HOUR + 1; // завершение последней партии
    expect(summary(list).closedAt).toBeNull();
    expect(summary(list).lastActivity).toBe(last);
    expect(summary(list, last + SERIES_IDLE_MS - 1).closedAt).toBeNull();
    expect(summary(list, last + SERIES_IDLE_MS).closedAt).toBe(last + SERIES_IDLE_MS);
    expect(summary(list, NOW + 100 * HOUR).closedAt).toBe(last + SERIES_IDLE_MS);
  });

  it('сдача в идущей партии — тоже событие: долгая партия серию не закрывает', () => {
    const long = played({ at: NOW - 13 * HOUR, finished: false });
    expect(summary([long]).closedAt).not.toBeNull();
    long.hands[0]!.createdAt = NOW - HOUR;
    expect(summary([long]).closedAt).toBeNull();
  });

  it('закончили вручную: отметка хотя бы у одной партии закрывает серию (берём самую позднюю)', () => {
    const list = [played({ over: { seriesClosedAt: NOW - 30 } }), played({ over: { seriesClosedAt: NOW - 10 } }), played()];
    expect(summary(list).closedAt).toBe(NOW - 10);
    // Счёт и расчёт закрытой серии считаются как обычно.
    expect(summary(list).wins).toEqual([3, 0]);
  });

  it('allSeries: все серии, последние по событиям — первыми', () => {
    const list = [played({ series: 'old', at: NOW - 30 * HOUR }), played({ at: NOW - 2 * HOUR }), played({ series: 'new', at: NOW - HOUR })];
    expect(allSeries(list, NOW).map((s) => [s.id, s.closedAt === null])).toEqual([['new', true], ['s', true], ['old', false]]);
  });
});

describe('закрытие по времени: настройка «Серия заканчивается сама через…»', () => {
  const names = ['Мы', 'Вы'] as const;

  it('часы → миллисекунды; «никогда» — null; не задано или неизвестное — 12 ч', () => {
    expect(SERIES_AUTO_CLOSE).toEqual([3, 6, 12, 24, 'never']);
    expect(seriesIdleMs(3)).toBe(3 * HOUR);
    expect(seriesIdleMs(6)).toBe(6 * HOUR);
    expect(seriesIdleMs(12)).toBe(SERIES_IDLE_MS);
    expect(seriesIdleMs(24)).toBe(24 * HOUR);
    expect(seriesIdleMs('never')).toBeNull();
    expect(seriesIdleMs(undefined)).toBe(12 * HOUR);
    expect(seriesIdleMs(5 as never)).toBe(12 * HOUR);
  });

  it.each([3, 6, 12, 24] as const)('%i ч: идёт до N часов без событий, потом закрывается сама', (hours) => {
    const list = [played({ at: NOW - 100 * HOUR })];
    const last = NOW - 100 * HOUR + 1;
    const idle = seriesIdleMs(hours);
    const at = (now: number) => seriesSummary(list, 's', now, undefined, idle)!.closedAt;
    expect(at(last + hours * HOUR - 1)).toBeNull();
    expect(at(last + hours * HOUR)).toBe(last + hours * HOUR);
    // Продолжить можно только открытую серию.
    expect(seriesToContinue(list, names, last + hours * HOUR - 1, undefined, idle)).toEqual({ kind: 'join', seriesId: 's' });
    expect(seriesToContinue(list, names, last + hours * HOUR, undefined, idle)).toBeNull();
  });

  it('«никогда»: сама не закрывается даже через неделю, только вручную', () => {
    const old = played({ at: NOW - 7 * 24 * HOUR });
    expect(seriesSummary([old], 's', NOW, undefined, null)!.closedAt).toBeNull();
    expect(matchSeries([old], old, NOW, null)!.series.closedAt).toBeNull();
    expect(allSeries([old], NOW, null)[0]!.closedAt).toBeNull();
    expect(seriesToContinue([old], names, NOW, old.id, null)).toEqual({ kind: 'join', seriesId: 's' });
    const closed = played({ at: NOW - 7 * 24 * HOUR, over: { seriesClosedAt: NOW - 5 } });
    expect(seriesSummary([closed], 's', NOW, undefined, null)!.closedAt).toBe(NOW - 5);
  });

  it('настройки серий: не задано — серии выключены, остальное включено и 12 ч; заданное берётся как есть', () => {
    expect(resolveSeriesPrefs({})).toEqual({ enabled: false, rematch: true, autoClose: 12, idleMs: 12 * HOUR, totals: true, ledgerLine: true });
    expect(
      resolveSeriesPrefs({ seriesEnabled: false, seriesRematch: false, seriesAutoClose: 'never', seriesTotals: false, seriesLedgerLine: false }),
    ).toEqual({ enabled: false, rematch: false, autoClose: 'never', idleMs: null, totals: false, ledgerLine: false });
    expect(resolveSeriesPrefs({ seriesAutoClose: 3 }).idleMs).toBe(3 * HOUR);
    // Неизвестное значение (например, из облака с другой версии) — по умолчанию.
    expect(resolveSeriesPrefs({ seriesAutoClose: 48 as never }).autoClose).toBe(12);
  });
});

describe('новая партия: продолжить серию?', () => {
  const names = ['Мы', 'Вы'] as const;

  it('есть открытая серия тех же пар — продолжаем её (стороны могут поменяться)', () => {
    const list = [played(), played()];
    expect(seriesToContinue(list, names, NOW)).toEqual({ kind: 'join', seriesId: 's' });
    expect(seriesToContinue(list, ['вы', 'Мы '], NOW)).toEqual({ kind: 'join', seriesId: 's' });
  });

  it('другие пары, закрытая вручную или по времени серия — продолжать нечего', () => {
    expect(seriesToContinue([played(), played()], ['Мы', 'Они'], NOW)).toBeNull();
    expect(seriesToContinue([played({ over: { seriesClosedAt: NOW - 1 } }), played()], names, NOW)).toBeNull();
    expect(seriesToContinue([played({ at: NOW - 13 * HOUR })], names, NOW)).toBeNull();
    expect(seriesToContinue([], names, NOW)).toBeNull();
  });

  it('только что законченная партия тех же пар без серии — с ней начинается серия; давняя — только реваншем', () => {
    const alone = played({ over: { seriesId: undefined } });
    expect(seriesToContinue([alone], names, NOW)).toEqual({ kind: 'start', withMatch: alone.id });
    expect(seriesToContinue([alone], names, NOW, alone.id)).toEqual({ kind: 'start', withMatch: alone.id });
    // Другие пары — нет; незаконченная — нет.
    expect(seriesToContinue([alone], ['Мы', 'Они'], NOW)).toBeNull();
    expect(seriesToContinue([played({ finished: false, over: { seriesId: undefined } })], names, NOW)).toBeNull();
    // Давняя (дольше времени автозакрытия) — сама не предлагается, реванш явно продолжает именно её.
    const old = played({ at: NOW - 100 * HOUR, over: { seriesId: undefined } });
    expect(seriesToContinue([old], names, NOW)).toBeNull();
    expect(seriesToContinue([old], names, NOW, old.id)).toEqual({ kind: 'start', withMatch: old.id });
    // Окно — время автозакрытия: 3 ч.
    const twoHours = played({ at: NOW - 2 * HOUR, over: { seriesId: undefined } });
    expect(seriesToContinue([twoHours], names, NOW, undefined, 3 * HOUR)).toEqual({ kind: 'start', withMatch: twoHours.id });
    expect(seriesToContinue([twoHours], names, NOW, undefined, HOUR)).toBeNull();
  });

  it('открытая серия и партия без серии позже — свежее то, с чем играли последним', () => {
    const inSeries = played({ at: NOW - 3 * HOUR });
    const alone = played({ at: NOW - HOUR, over: { seriesId: undefined } });
    expect(seriesToContinue([alone, inSeries], names, NOW)).toEqual({ kind: 'start', withMatch: alone.id });
    const older = played({ at: NOW - 5 * HOUR, over: { seriesId: undefined } });
    expect(seriesToContinue([inSeries, older], names, NOW)).toEqual({ kind: 'join', seriesId: 's' });
  });

  it('реванш, но пары переименовали — серии нет', () => {
    const alone = played({ over: { seriesId: undefined } });
    expect(seriesToContinue([alone], ['Мы', 'Они'], NOW, alone.id)).toBeNull();
  });

  it('реванш после партии из открытой серии — продолжает её серию, даже если есть серия свежее', () => {
    const mine = played({ series: 'mine', at: NOW - 3 * HOUR });
    const fresh = played({ series: 'fresh', at: NOW - HOUR });
    expect(seriesToContinue([fresh, mine], names, NOW)).toEqual({ kind: 'join', seriesId: 'fresh' });
    expect(seriesToContinue([fresh, mine], names, NOW, mine.id)).toEqual({ kind: 'join', seriesId: 'mine' });
  });

  it('реванш после партии из закрытой серии её не продолжает', () => {
    const closed = played({ over: { seriesClosedAt: NOW - 1 } });
    expect(seriesToContinue([closed], names, NOW, closed.id)).toBeNull();
    const timedOut = played({ at: NOW - 13 * HOUR });
    expect(seriesToContinue([timedOut], names, NOW, timedOut.id)).toBeNull();
  });
});

describe('карточка «Серия» в новой партии: что продолжить и какие настройки подставить', () => {
  const names = ['Мы', 'Вы'] as const;
  const prefs = resolveSeriesPrefs({ seriesEnabled: true });

  it('реванш → продолжить: номер партии, счёт со сторон новой партии, правила и расчёт прошлой', () => {
    const first = played({ price: 100, over: { seriesId: undefined } });
    const c = seriesCandidate([first], names, NOW, prefs, first.id)!;
    expect(c.link).toEqual({ kind: 'start', withMatch: first.id });
    expect(c).toMatchObject({ no: 2, wins: [1, 0], names: ['Мы', 'Вы'], own: {}, options: { autoClose: 12, totals: true } });
    expect(c.from.id).toBe(first.id);
    const choice = seriesChoice(c, undefined, prefs);
    expect(choice).toMatchObject({ on: true, mode: 'continue', start: { kind: 'start', withMatch: first.id }, save: undefined });
  });

  it('новая партия тех же пар после законченной серии-партии → продолжить и подставить настройки последней партии', () => {
    const a = played({ at: NOW - 3 * HOUR, price: 50 });
    const b = played({ at: NOW - HOUR, winner: 'B', price: 100 });
    const c = seriesCandidate([b, a], ['Вы', 'Мы'], NOW, prefs)!;
    expect(c.link).toEqual({ kind: 'join', seriesId: 's' });
    // Новая партия записала пары наоборот — счёт с её сторон.
    expect(c).toMatchObject({ no: 3, wins: [1, 1], names: ['Вы', 'Мы'] });
    expect(c.from.id).toBe(b.id);
    const pre = seriesPrefill(c);
    expect(pre.rules).toEqual(b.rules);
    expect(pre.rules).not.toBe(b.rules);
    expect(pre.stake).toMatchObject({ mode: 'match', matchAmount: 100 });
    expect(seriesPrefill({ from: played({ over: { stake: null } }) }).stake).toBeNull();
  });

  it('другие пары, закрытая по времени или вручную серия, серии выключены — продолжать нечего, тумблер выключен', () => {
    expect(seriesCandidate([played()], ['Мы', 'Они'], NOW, prefs)).toBeNull();
    expect(seriesCandidate([played({ at: NOW - 13 * HOUR })], names, NOW, prefs)).toBeNull();
    expect(seriesCandidate([played({ over: { seriesClosedAt: NOW - 1 } })], names, NOW, prefs)).toBeNull();
    expect(seriesCandidate([played()], names, NOW, resolveSeriesPrefs({ seriesEnabled: false }))).toBeNull();
    expect(seriesChoice(null, undefined, prefs)).toMatchObject({ on: false, mode: 'new', start: null, save: undefined });
  });

  it('серия закрывается по своей настройке, а не по глобальной', () => {
    const own = played({ at: NOW - 5 * HOUR, over: { seriesOptions: { autoClose: 3 } } });
    expect(seriesCandidate([own], names, NOW, prefs)).toBeNull();
    expect(seriesSummary([own], 's', NOW)!.closedAt).toBe(NOW - 5 * HOUR + 1 + 3 * HOUR);
    const long = played({ at: NOW - 20 * HOUR, over: { seriesOptions: { autoClose: 24 } } });
    expect(seriesCandidate([long], names, NOW, prefs)!.link).toEqual({ kind: 'join', seriesId: 's' });
    expect(seriesCandidate([long], names, NOW, prefs)!.options).toEqual({ autoClose: 24, totals: true });
  });

  it('продолжать нечего, включили → новая серия с этой партии, настройки — глобальные по умолчанию', () => {
    const g = resolveSeriesPrefs({ seriesEnabled: true, seriesAutoClose: 6, seriesTotals: false });
    expect(seriesChoice(null, { on: true }, g)).toEqual({
      on: true,
      mode: 'new',
      options: { autoClose: 6, totals: false },
      start: { kind: 'new' },
      save: { autoClose: 6, totals: false },
    });
    // Донастроили в карточке.
    expect(seriesChoice(null, { on: true, autoClose: 'never', totals: true }, g).save).toEqual({ autoClose: 'never', totals: true });
  });

  it('«Начать новую» при открытой серии — новая серия с глобальными настройками, а не со своими у старой', () => {
    const c = seriesCandidate([played({ over: { seriesOptions: { autoClose: 24, totals: false } } })], names, NOW, prefs)!;
    expect(seriesChoice(c, undefined, prefs).options).toEqual({ autoClose: 24, totals: false });
    expect(seriesChoice(c, { mode: 'new' }, prefs)).toMatchObject({
      on: true,
      mode: 'new',
      start: { kind: 'new' },
      options: { autoClose: 12, totals: true },
    });
  });

  it('продолжение: свои настройки запоминаются, только если у серии они есть или их поменяли', () => {
    const plain = seriesCandidate([played()], names, NOW, prefs)!;
    expect(seriesChoice(plain, undefined, prefs).save).toBeUndefined();
    expect(seriesChoice(plain, { totals: false }, prefs).save).toEqual({ autoClose: 12, totals: false });
    const own = seriesCandidate([played({ over: { seriesOptions: { totals: false } } })], names, NOW, prefs)!;
    expect(seriesChoice(own, undefined, prefs).save).toEqual({ autoClose: 12, totals: false });
  });

  it('«Реванш продолжает серию» выключено: есть что продолжить, но тумблер выключен, пока не включат', () => {
    const off = resolveSeriesPrefs({ seriesEnabled: true, seriesRematch: false });
    const c = seriesCandidate([played()], names, NOW, off)!;
    expect(seriesChoice(c, undefined, off)).toMatchObject({ on: false, start: null });
    expect(seriesChoice(c, { on: true }, off)).toMatchObject({ on: true, mode: 'continue', start: { kind: 'join', seriesId: 's' } });
  });

  it('настройки серии: самая поздняя партия со своими; мусор из облака отбрасывается; нет своих — глобальные', () => {
    expect(ownSeriesOptions([{ seriesOptions: { autoClose: 3 } }, {}, { seriesOptions: { totals: false } }, {}])).toEqual({ totals: false });
    expect(ownSeriesOptions([{ seriesOptions: { autoClose: 48 as never, totals: 'да' as never } }])).toEqual({});
    expect(ownSeriesOptions([{}])).toEqual({});
    const g = resolveSeriesPrefs({ seriesEnabled: true, seriesAutoClose: 'never', seriesTotals: false });
    expect(resolveSeriesOptions(undefined, g)).toEqual({ autoClose: 'never', totals: false });
    expect(resolveSeriesOptions({ autoClose: 6 }, g)).toEqual({ autoClose: 6, totals: false });
  });
});

describe('возобновить серию', () => {
  const names: [string, string] = ['Мы', 'Вы'];
  const byId = (list: Match[], id: string) => list.find((m) => m.id === id)!;

  it('после ручного закрытия: отметка закрытия снята, серия снова идёт, новая партия тех же пар её продолжает', () => {
    const list = [played({ over: { seriesClosedAt: NOW - 10 } }), played()];
    expect(summary(list).closedAt).toBe(NOW - 10);
    const reopened = reopenSeries(list, 's', NOW);
    expect(reopened.every((m) => m.seriesClosedAt === undefined && m.seriesReopenedAt === NOW && m.updatedAt === NOW)).toBe(true);
    expect(summary(reopened)).toMatchObject({ closedAt: null, reopenedAt: NOW });
    expect(seriesToContinue(reopened, names, NOW)).toEqual({ kind: 'join', seriesId: 's' });
  });

  it('после автозакрытия по времени: сразу снова не закрывается — отсчёт от возобновления', () => {
    const list = [played({ at: NOW - 3 * 24 * HOUR })];
    expect(summary(list).closedAt).not.toBeNull();
    const reopened = reopenSeries(list, 's', NOW);
    expect(summary(reopened).closedAt).toBeNull();
    // Сыгранное время серии не меняется: последнее событие — партии, а не возобновление.
    expect(summary(reopened).lastActivity).toBe(summary(list).lastActivity);
  });

  it('после возобновления автозакрытие снова работает через заданное время (своя настройка серии — 3 ч)', () => {
    const list = [played({ at: NOW - 3 * 24 * HOUR, over: { seriesOptions: { autoClose: 3 } } })];
    const reopened = reopenSeries(list, 's', NOW);
    expect(summary(reopened, NOW + 3 * HOUR - 1).closedAt).toBeNull();
    expect(summary(reopened, NOW + 3 * HOUR).closedAt).toBe(NOW + 3 * HOUR);
    // По глобальной (12 ч), если своей нет.
    const plain = reopenSeries([played({ at: NOW - 3 * 24 * HOUR })], 's', NOW);
    expect(summary(plain, NOW + 12 * HOUR).closedAt).toBe(NOW + 12 * HOUR);
  });

  it('«никогда»: возобновлённая серия сама не закрывается; закрыли снова вручную — закрыта', () => {
    const list = [played({ over: { seriesClosedAt: NOW - 10, seriesOptions: { autoClose: 'never' } } })];
    const reopened = reopenSeries(list, 's', NOW);
    expect(summary(reopened, NOW + 30 * 24 * HOUR).closedAt).toBeNull();
    const closedAgain = reopened.map((m) => ({ ...m, seriesClosedAt: NOW + 5 }));
    expect(summary(closedAgain, NOW + 10).closedAt).toBe(NOW + 5);
  });

  it('идущую серию возобновлять незачем — список без изменений; неизвестная серия — тоже', () => {
    const list = [played()];
    expect(reopenSeries(list, 's', NOW)).toEqual(list);
    expect(reopenSeries(list, 'nope', NOW)).toEqual(list);
  });

  it('у тех же пар идёт другая серия — возобновление закрывает её; чужие пары не трогает', () => {
    const old = played({ at: NOW - 5 * HOUR, over: { seriesClosedAt: NOW - 4 * HOUR } });
    const current = played({ series: 't', at: NOW - HOUR, names: ['вы', 'МЫ'] });
    const others = played({ series: 'u', at: NOW - HOUR, names: ['Они', 'Те'] });
    const list = [current, others, old];
    expect(reopenConflicts(list, 's', NOW).map((s) => s.id)).toEqual(['t']);
    const reopened = reopenSeries(list, 's', NOW);
    expect(seriesSummary(reopened, 't', NOW)!.closedAt).toBe(NOW);
    expect(byId(reopened, current.id).updatedAt).toBe(NOW);
    expect(byId(reopened, others.id)).toBe(others);
    expect(seriesSummary(reopened, 'u', NOW)!.closedAt).toBeNull();
    expect(summary(reopened).closedAt).toBeNull();
    expect(seriesToContinue(reopened, names, NOW)).toEqual({ kind: 'join', seriesId: 's' });
  });

  it('недавняя партия тех же пар без серии не перебивает только что возобновлённую серию', () => {
    const alone = played({ series: undefined as unknown as string, at: NOW - HOUR, over: { seriesId: undefined } });
    const list = [alone, played({ at: NOW - 2 * 24 * HOUR })];
    const reopened = reopenSeries(list, 's', NOW);
    expect(seriesToContinue(reopened, names, NOW)).toEqual({ kind: 'join', seriesId: 's' });
  });

  it('реванш после партии из возобновлённой серии продолжает её', () => {
    const last = played({ over: { seriesClosedAt: NOW - 10 } });
    const reopened = reopenSeries([last], 's', NOW);
    expect(seriesToContinue(reopened, names, NOW, last.id)).toEqual({ kind: 'join', seriesId: 's' });
  });

  it('слияние отметок (после облака у партий разные): побеждает более поздняя — закрытие или возобновление', () => {
    const a = played();
    const b = played();
    // Закрыли на одном устройстве, позже возобновили на другом — идёт.
    expect(summary([{ ...a, seriesClosedAt: NOW - 200 }, { ...b, seriesReopenedAt: NOW - 100 }]).closedAt).toBeNull();
    // Возобновили, потом закрыли снова на другом устройстве — закрыта.
    expect(summary([{ ...a, seriesReopenedAt: NOW - 200 }, { ...b, seriesClosedAt: NOW - 100 }]).closedAt).toBe(NOW - 100);
  });

  it('старые сохранения без отметки возобновления — как раньше', () => {
    expect(summary([played({ over: { seriesClosedAt: NOW - 10 } })])).toMatchObject({ closedAt: NOW - 10, reopenedAt: null });
  });
});
