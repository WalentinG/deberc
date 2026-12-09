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

  it('настройки серий: не задано — всё включено и 12 ч; заданное берётся как есть', () => {
    expect(resolveSeriesPrefs({})).toEqual({ enabled: true, rematch: true, autoClose: 12, idleMs: 12 * HOUR, totals: true, ledgerLine: true });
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

  it('партия без серии сама серию не предлагает — только реванш после неё', () => {
    const alone = played({ over: { seriesId: undefined } });
    expect(seriesToContinue([alone], names, NOW)).toBeNull();
    expect(seriesToContinue([alone], names, NOW, alone.id)).toEqual({ kind: 'start', withMatch: alone.id });
    // Давняя партия — тоже: реванш явно продолжает именно её.
    const old = played({ at: NOW - 100 * HOUR, over: { seriesId: undefined } });
    expect(seriesToContinue([old], names, NOW, old.id)).toEqual({ kind: 'start', withMatch: old.id });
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
