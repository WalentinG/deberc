import { describe, expect, it } from 'vitest';
import type { HandInput } from '../domain/types';
import { hands, match, rulesWith } from '../test/builders';
import { chartGeometry, chartIconStyle, chartLineColor, endChart, endSummary, statMarkStyle } from './endSummary';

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

  it('«Без пометок» в статистике — словами; на графике «словами»/«без пометок» — линейные значки', () => {
    expect(statMarkStyle('none')).toBe('words');
    expect(statMarkStyle('playful')).toBe('playful');
    expect(chartIconStyle('words')).toBe('line');
    expect(chartIconStyle('none')).toBe('line');
    expect(chartIconStyle('fill')).toBe('fill');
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

  it('бэйт, лыжа, штраф и висяк — события на линии той пары, с кем случились; счёт — после сдачи', () => {
    const c = endChart(realistic)!;
    expect(c.events.map((e) => [e.hand, e.team, e.kind, e.score, e.stack])).toEqual([
      [2, 'B', 'bait', 62, 0],
      [3, 'A', 'hanging', 282, 0],
      [4, 'B', 'ski', 43, 0],
      [5, 'A', 'penalty', 445, 0],
      [7, 'B', 'bait', 215, 0],
      [8, 'B', 'bait', 115, 0],
    ]);
    expect(c.series.A.at(-1)).toBe(1019);
    expect(c.series.B.at(-1)).toBe(127);
  });

  it('комбинации и беллы на график не попадают', () => {
    const c = chartOf([hands.made({ combos: { A: ['terz', 'fifty'], B: [] }, bella: 'A' }), hands.made({ playing: 'B', cardsA: 40, combos: { A: [], B: ['hundred'] } })], {
      rules: rulesWith({ target: 1001, hundred: true }),
    });
    expect(c.events).toEqual([]);
  });

  it('два события в одной точке — значки друг над другом (stack 0, 1)', () => {
    // «Мы» играли и получили лыжу: бэйт и лыжа у одной пары в одной сдаче.
    const c = chartOf([hands.bait({ ski: 'A', cardsA: 0 })]);
    expect(c.events.map((e) => [e.kind, e.team, e.stack])).toEqual([
      ['bait', 'A', 0],
      ['ski', 'A', 1],
    ]);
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
  it('точки — внутри области построения; нижнее деление — по низу области; значки в одной точке — выше на шаг', () => {
    const c = chartOf([hands.bait({ ski: 'A', cardsA: 0 }), big, big]);
    const g = chartGeometry(c, { width: 300, height: 150, left: 30, right: 20, top: 10, bottom: 20 }, 16);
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
    const [bait, ski] = g.events;
    expect(ski!.x).toBe(bait!.x);
    expect(bait!.y - ski!.y).toBe(16);
  });
});
