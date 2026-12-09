import { describe, expect, it } from 'vitest';
import type { HandInput } from '../domain/types';
import { hands, match, rulesWith } from '../test/builders';
import { seriesSummary } from '../domain/series';
import { CHART_BANDS, chartEventKinds, chartGeometry, chartLineColor, endChart, endSummary, seriesStats, statMarkStyle } from './endSummary';

// Итоги партии: пометки пар (как в записке) и данные графика партии — чистые функции, без экрана.

const big = hands.made({ cardsA: 162 });
const to301 = rulesWith({ target: 301 });
const chartOf = (list: Partial<HandInput>[], over: Parameters<typeof match>[1] = {}) => endChart(match(list, { rules: to301, ...over }))!;

/** Та же партия, что в EndScreen.test.tsx: до 1001, «Мы» победили 1019 : 127. */
const realistic = match(
  [
    hands.made({ combos: { A: ['terz'], B: [] } }),
    hands.bait({ playing: 'B', cardsA: 100 }),
    hands.hanging(),
    hands.ski({ bella: 'A' }),
    hands.penalty(),
    hands.made({ playing: 'B', cardsA: 40, combos: { A: [], B: ['fifty'] } }),
    hands.forcedBait({ playing: 'B', bella: 'B' }),
    hands.bait({ playing: 'B', cardsA: 100 }),
    hands.made({ cardsA: 150, combos: { A: ['terz', 'terz'], B: [] } }),
  ],
  { rules: rulesWith({ target: 1001 }), finishedAt: 1 },
);

describe('пометки пар на итогах', () => {
  it('только ненулевые, в порядке: комбинации, беллы, бэйты, лыжи, штрафы; «×N», штрафы — суммой', () => {
    const [ours, theirs] = endSummary(realistic, [realistic], 0).teams;
    expect(ours!.marks.map((m) => [m.kind, m.value, m.label])).toEqual([
      ['terz', '×3', 'Терцы'],
      ['bella', '×1', 'Беллы'],
      ['penalty', '−100', 'Штрафы'],
    ]);
    expect(theirs!.marks.map((m) => [m.kind, m.value])).toEqual([
      ['fifty', '×1'],
      ['bella', '×1'],
      ['bait', '×3'],
      ['ski', '×1'],
      ['penalty', '−200'],
    ]);
  });

  it('спокойная партия — пометок нет совсем (нули не показываем, даже бэйты)', () => {
    const m = match([big, big], { rules: to301 });
    expect(endSummary(m, [m], 0).teams.map((t) => t.marks)).toEqual([[], []]);
  });

  it('«Без пометок» в статистике — словами', () => {
    expect(statMarkStyle('none')).toBe('words');
    expect(statMarkStyle('playful')).toBe('playful');
  });
});

describe('статистика серии: пары суммой по всем партиям', () => {
  const NOW = 1_000_000;
  const theirs = hands.made({ playing: 'B', cardsA: 0 });
  const named = (a: string, b: string) => ({ A: { name: a, players: ['', ''] as [string, string] }, B: { name: b, players: ['', ''] as [string, string] } });
  /** Партия серии «s» до 301; at — порядок в серии. */
  const game = (id: string, at: number, list: Partial<HandInput>[], names: [string, string] = ['Мы', 'Вы'], finished = true) =>
    match(list, { id, seriesId: 's', rules: to301, createdAt: at, finishedAt: finished ? at + 1 : null, teams: named(...names) });
  // 1: Мы 324 : 0 (всухую). 2: пары пересели — «Вы» слева, снова 324 : 0 в пользу «Вы». 3: Мы с терцем и беллой — всухую.
  // 4: только начали, сдач нет.
  const g1 = game('g1', 1, [big, big]);
  const g2 = game('g2', 2, [big, big], ['Вы', 'Мы']);
  const g3 = game('g3', 3, [hands.made({ cardsA: 162, combos: { A: ['terz'], B: [] }, bella: 'A' }), big]);
  const g4 = game('g4', 4, [], ['Мы', 'Вы'], false);
  const stats = (list = [g1, g2, g3, g4]) => seriesStats(seriesSummary(list, 's', NOW, undefined, null)!);

  it('пары — по названию, а не стороне: счётчики, пометки, «за слово», лидер серии', () => {
    const [ours, theirsTeam] = stats();
    expect(ours).toMatchObject({ pair: 0, name: 'Мы', winner: true, played: { made: 4, of: 4, text: '4 из 4' }, wordPoints: 40 });
    expect(ours!.marks.map((m) => `${m.label}: ${m.value}`)).toEqual(['Терцы: ×1', 'Беллы: ×1']);
    expect(theirsTeam).toMatchObject({ pair: 1, name: 'Вы', winner: false, played: { made: 2, of: 2 }, wordPoints: 0, marks: [] });
  });

  it('лучшая и худшая сдача — самые-самые за серию, с номером партии и сдачи (при равенстве — более ранняя)', () => {
    const [ours, theirsTeam] = stats();
    // 3-я партия, 1-я сдача: 162 + терц 20 + белла 20.
    expect(ours!.best).toEqual({ points: 202, no: 1, game: 3 });
    // Во 2-й партии «Вы» (они слева) взяли 162 — первый раз, когда «Мы» обошли.
    expect(ours!.worst).toEqual({ points: 162, no: 1, game: 2 });
    expect(theirsTeam!.best).toEqual({ points: 162, no: 1, game: 2 });
    expect(theirsTeam!.worst).toEqual({ points: 202, no: 1, game: 3 });
  });

  it('ачивки — сколько партий каждая получена', () => {
    const [ours, theirsTeam] = stats();
    // Каждая партия — 324 : 0 за две сдачи: «Всухую» и «Быстрая партия» (до 301 — меньше 3 сдач).
    expect(ours!.achievements.map((a) => [a.id, a.count])).toEqual([['dry', 2], ['fast', 2]]);
    expect(theirsTeam!.achievements.map((a) => [a.id, a.count])).toEqual([['dry', 1], ['fast', 1]]);
  });

  it('«Неудержимые» — пара выиграла 3 партии серии подряд: в статистике серии и в итогах той партии', () => {
    // «Мы» выигрывают 1-ю, 2-ю (пересели) и 3-ю партии; 4-я ещё идёт.
    const g2Ours = game('g2', 2, [hands.made({ playing: 'B', cardsA: 0 }), hands.made({ playing: 'B', cardsA: 0 })], ['Вы', 'Мы']);
    const list = [g1, g2Ours, g3, g4];
    const [ours, theirsTeam] = stats(list);
    expect(ours!.achievements.map((a) => [a.id, a.count])).toContainEqual(['unstoppable', 1]);
    expect(theirsTeam!.achievements.map((a) => a.id)).not.toContain('unstoppable');
    // В итогах 3-й партии — у «Мы»; во 2-й ещё нет.
    expect(endSummary(g3, list, NOW).teams.find((t) => t.name === 'Мы')!.achievements.map((a) => a.id)).toContain('unstoppable');
    expect(endSummary(g2Ours, list, NOW).teams.find((t) => t.name === 'Мы')!.achievements.map((a) => a.id)).not.toContain('unstoppable');
    // Прервали: 2-ю выиграли «Вы» — значка нет.
    expect(stats([g1, g2, g3]).flatMap((t) => t.achievements.map((a) => a.id))).not.toContain('unstoppable');
  });

  it('партия без сдач ничего не добавляет; удалённой партии нет — статистика без неё', () => {
    expect(stats([g1, g4])).toEqual(stats([g1]));
    const [ours] = stats([g1, g3]);
    expect(ours!.played.text).toBe('4 из 4');
    expect(ours!.worst).toBeNull();
    // Поровну по партиям — лидера нет.
    const lost = game('g5', 5, [theirs, theirs]);
    expect(stats([g1, lost]).map((t) => t.winner)).toEqual([false, false]);
  });
});

describe('график партии: данные', () => {
  it('обычная партия: нарастающий счёт с нуля, ось X — сдачи, цель пунктиром, победитель', () => {
    const c = chartOf([hands.made({ cardsA: 100 }), big, big]);
    expect(c.series).toEqual({ A: [0, 100, 262, 424], B: [0, 62, 62, 62] });
    expect(c.winner).toBe('A');
    expect(c.target).toBe(301);
    expect(c.x).toEqual({ min: 0, max: 3, ticks: [1, 2, 3] });
    // Ноль и все точки — в диапазоне; деления круглые; у самой цели деления нет — там её подпись.
    expect(c.y.min).toBe(0);
    expect(c.y.max).toBeGreaterThanOrEqual(424);
    expect(c.y.ticks[0]).toBe(0);
    expect(c.y.ticks.every((v) => v % 50 === 0)).toBe(true);
    expect(c.y.ticks.some((v) => Math.abs(v - 301) < 50)).toBe(false);
    expect(c.events).toEqual([]);
  });

  it('начальный счёт — первая точка графика', () => {
    const c = chartOf([big], { start: { A: 200, B: 120 } });
    expect(c.series).toEqual({ A: [200, 362], B: [120, 120] });
    expect(c.x.ticks).toEqual([1]);
  });

  it('бэйт, лыжа, штраф и висяк — события той пары, с кем случились, в своей сдаче; 3-й бэйт — ещё и штраф', () => {
    const c = endChart(realistic)!;
    expect(c.events.map((e) => [e.hand, e.team, e.kind, e.part, e.parts])).toEqual([
      [2, 'B', 'bait', 0, 1],
      [3, 'A', 'hanging', 0, 1],
      [4, 'B', 'ski', 0, 1],
      [5, 'A', 'penalty', 0, 1],
      [7, 'B', 'bait', 0, 1],
      // Третий бэйт «Вы» — бэйт и штраф за бэйты в одной сдаче: полоска делится пополам.
      [8, 'B', 'bait', 0, 2],
      [8, 'B', 'penalty', 1, 2],
    ]);
    expect(chartEventKinds(c)).toEqual(['bait', 'ski', 'penalty', 'hanging']);
    expect(c.series.A.at(-1)).toBe(1019);
    expect(c.series.B.at(-1)).toBe(127);
  });

  it('комбинации и беллы на график не попадают', () => {
    const c = chartOf([hands.made({ combos: { A: ['terz', 'fifty'], B: [] }, bella: 'A' }), hands.made({ playing: 'B', cardsA: 40, combos: { A: [], B: ['hundred'] } })], {
      rules: rulesWith({ target: 1001, hundred: true }),
    });
    expect(c.events).toEqual([]);
  });

  it('два события в одной сдаче — части одной полоски (part 0 и 1 из 2)', () => {
    // «Мы» играли и получили лыжу: бэйт и лыжа у одной пары в одной сдаче.
    const c = chartOf([hands.bait({ ski: 'A', cardsA: 0 })]);
    expect(c.events.map((e) => [e.kind, e.team, e.part, e.parts])).toEqual([
      ['bait', 'A', 0, 2],
      ['ski', 'A', 1, 2],
    ]);
  });

  it('штраф за бэйты — у той пары, которой начислен, в сдаче, где начислен; по правилам (с какого бэйта)', () => {
    const baitB = hands.bait({ playing: 'B', cardsA: 120 });
    const list = [baitB, hands.made(), baitB, baitB, baitB];
    const at = (rules: Parameters<typeof rulesWith>[0]) =>
      chartOf(list, { rules: rulesWith({ target: 5001, ...rules }) })
        .events.filter((e) => e.kind === 'penalty')
        .map((e) => [e.hand, e.team]);
    // Клабор: с 3-го бэйта — 3-й и 4-й бэйты «Вы» (сдачи 4 и 5).
    expect(at({ baitPenaltyFrom: 3, baitPenalty: 100 })).toEqual([
      [4, 'B'],
      [5, 'B'],
    ]);
    // Другое правило — со 2-го бэйта: правила не повторяем, берём из подсчёта.
    expect(at({ baitPenaltyFrom: 2, baitPenalty: 100 })).toEqual([
      [3, 'B'],
      [4, 'B'],
      [5, 'B'],
    ]);
    // Штраф за бэйты 0 очков — штрафа нет, и на графике его нет.
    expect(at({ baitPenaltyFrom: 3, baitPenalty: 0 })).toEqual([]);
  });

  it('ручной штраф и штраф за бэйт в одной сдаче — каждой паре своя часть; одной паре дважды — одна часть', () => {
    const baitA = hands.bait();
    const both = chartOf([baitA, baitA, hands.bait({ penalty: { team: 'B', points: 100, withScore: true } })], { rules: rulesWith({ target: 5001 }) });
    expect(both.events.filter((e) => e.hand === 3).map((e) => [e.kind, e.team, e.part, e.parts])).toEqual([
      ['bait', 'A', 0, 3],
      ['penalty', 'A', 1, 3],
      ['penalty', 'B', 2, 3],
    ]);
    const same = chartOf([baitA, baitA, hands.bait({ penalty: { team: 'A', points: 100, withScore: true } })], { rules: rulesWith({ target: 5001 }) });
    expect(same.events.filter((e) => e.hand === 3).map((e) => [e.kind, e.team])).toEqual([
      ['bait', 'A'],
      ['penalty', 'A'],
    ]);
  });

  it('цвета полосок — токены: бэйт и штраф красные (штраф гуще), лыжа своим цветом, висяк — жёлтым; мягко', () => {
    expect(CHART_BANDS.bait.color).toBe('danger');
    expect(CHART_BANDS.penalty.color).toBe('danger');
    expect(CHART_BANDS.penalty.alpha).toBeGreaterThan(CHART_BANDS.bait.alpha);
    expect(CHART_BANDS.ski.color).not.toBe('danger');
    expect(CHART_BANDS.hanging.color).toBe('warning');
    for (const { alpha } of Object.values(CHART_BANDS)) expect(alpha).toBeLessThanOrEqual(0.3);
  });

  it('штраф поверх сдачи — тоже событие; при пересдаче лыжи нет', () => {
    const c = chartOf([
      hands.made({ penalty: { team: 'B', points: 100, withScore: true } }),
      hands.penalty({ ski: 'A' }),
    ]);
    expect(c.events.map((e) => [e.hand, e.team, e.kind])).toEqual([
      [1, 'B', 'penalty'],
      [2, 'A', 'penalty'],
    ]);
  });

  it('одна сдача: две точки на линию, одно деление X', () => {
    const c = chartOf([hands.made()]);
    expect(c.series).toEqual({ A: [0, 100], B: [0, 62] });
    expect(c.x).toEqual({ min: 0, max: 1, ticks: [1] });
  });

  it('без победителя: winner null; до цели далеко — без линии цели', () => {
    const c = chartOf([hands.made()], { rules: rulesWith({ target: 1001 }) });
    expect(c.winner).toBeNull();
    expect(c.target).toBeNull();
    expect(chartLineColor(c, 'A')).toBe('accent');
    expect(chartLineColor(c, 'B')).toBe('hint');
  });

  it('победители — зелёная линия, вторая — приглушённая', () => {
    const c = chartOf([hands.made({ playing: 'B', cardsA: 0 }), hands.made({ playing: 'B', cardsA: 0 })]);
    expect(c.winner).toBe('B');
    expect(chartLineColor(c, 'B')).toBe('success');
    expect(chartLineColor(c, 'A')).toBe('hint');
  });

  it('отрицательный счёт (штрафы) — ось ниже нуля', () => {
    const c = chartOf([hands.penalty({ penalty: { team: 'A', points: 200, withScore: false } })]);
    expect(c.series.A).toEqual([0, -200]);
    expect(c.y.min).toBeLessThanOrEqual(-200);
    expect(c.y.ticks).toContain(0);
  });

  it('без сдач — графика нет', () => {
    expect(endChart(match([], { rules: to301 }))).toBeNull();
  });

  it('длинная партия — немного делений по X, последняя сдача подписана', () => {
    const c = chartOf(Array.from({ length: 13 }, () => hands.made({ cardsA: 80 })), { rules: rulesWith({ target: 5001 }) });
    expect(c.x.ticks).toEqual([5, 10, 13]);
    expect(c.y.ticks.length).toBeLessThanOrEqual(7);
  });
});

describe('график партии: координаты', () => {
  it('точки — внутри области построения; нижнее деление — по низу области', () => {
    const c = chartOf([hands.bait({ ski: 'A', cardsA: 0 }), big, big]);
    const g = chartGeometry(c, { width: 300, height: 150, left: 30, right: 20, top: 10, bottom: 20 });
    expect(g.plot).toEqual({ x0: 30, x1: 280, y0: 10, y1: 130 });
    for (const [x, y] of [...g.lines.A, ...g.lines.B]) {
      expect(x).toBeGreaterThanOrEqual(30);
      expect(x).toBeLessThanOrEqual(280);
      expect(y).toBeGreaterThanOrEqual(10);
      expect(y).toBeLessThanOrEqual(130);
    }
    // Начало (0) — на делении «0»; лыжа увела «Мы» в минус, ниже нуля — ещё деление.
    expect(g.lines.A[0]).toEqual([30, g.yTicks.find((t) => t.value === 0)!.y]);
    expect(g.yTicks[0]!.y).toBe(130);
    expect(g.lines.A.at(-1)![0]).toBe(280);
  });

  it('полоска — в колонке сдачи (между точками до и после неё) на всю высоту; несколько событий делят ширину', () => {
    // 5 сдач на 250 по X — колонка 50; во 2-й сдаче бэйт и лыжа, в 4-й — висяк.
    const c = chartOf([big, hands.bait({ ski: 'A', cardsA: 0 }), big, hands.hanging(), big], { rules: rulesWith({ target: 5001 }) });
    const frame = { width: 300, height: 150, left: 30, right: 20, top: 10, bottom: 20 };
    const g = chartGeometry(c, frame);
    expect(g.bands.map((b) => [b.kind, b.hand, b.x, b.w, b.y, b.h])).toEqual([
      ['bait', 2, 80, 25, 10, 120],
      ['ski', 2, 105, 25, 10, 120],
      ['hanging', 4, 180, 50, 10, 120],
    ]);
    // Колонка 4-й сдачи — ровно от точки 3 до точки 4 на линии.
    expect([g.lines.A[3]![0], g.lines.A[4]![0]]).toEqual([180, 230]);
    // С зазором: колонка ужата с обеих сторон на gap/2, части — поровну.
    const gapped = chartGeometry(c, frame, 4);
    expect(gapped.bands.map((b) => [b.x, b.w])).toEqual([
      [82, 23],
      [105, 23],
      [182, 46],
    ]);
  });

  it('длинная партия — зазор не съедает колонку: не больше пятой части', () => {
    const c = chartOf([...Array.from({ length: 49 }, () => hands.made({ cardsA: 80 })), hands.hanging()], { rules: rulesWith({ target: 50001 }) });
    const [band] = chartGeometry(c, { width: 300, height: 150, left: 30, right: 20, top: 10, bottom: 20 }, 4).bands;
    // Колонка 5, зазор урезан до 1.
    expect(band!.w).toBeCloseTo(4);
  });
});
