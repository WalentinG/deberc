import { describe, expect, it } from 'vitest';
import { glyphValue, paperStrip, stripValue } from './paperSymbols';

const shape = (start: number, totals: number[]) => {
  const s = paperStrip(start, totals);
  return s.glyphs.map((g) => `${g.kind === 'hundred' ? '⊗' : g.kind === 'fifty' ? '○' : `|${g.strokes}`}${g.struck ? '~' : ''}`).join(' ');
};

describe('запись символами, как на бумаге', () => {
  it('162 за сдачу: ⊗, три палки и «2» снизу', () => {
    const s = paperStrip(0, [162]);
    expect(shape(0, [162])).toBe('⊗ |3');
    expect(s.notes).toEqual([{ glyph: 1, value: 2, above: false, crossed: false }]);
  });

  it('палки складываются в коробку: 60, потом ещё 40 — одна полная коробка (пять палок = 100)', () => {
    expect(shape(0, [60, 100])).toBe('|5');
    expect(glyphValue(paperStrip(0, [60, 100]).glyphs[0]!)).toBe(100);
  });

  it('коробка полная — следующие палки начинают новую', () => {
    expect(shape(0, [100 - 40, 100, 140])).toBe('|5 |2');
  });

  it('остаток: мелкая цифра сверху вычитает, снизу прибавляет; старая цифра после новой сдачи зачёркнута', () => {
    const s = paperStrip(0, [36, 68]);
    // 36 = две палки − 4 (сверху); 68 = ещё 40 − 12? нет: дописываем до 68 — к 40 добавляем палки, остаток снизу или сверху.
    expect(stripValue(s)).toBe(68);
    expect(s.notes[0]).toMatchObject({ value: 4, above: true, crossed: true });
    expect(s.notes.filter((n) => !n.crossed)).toHaveLength(1);
  });

  it('счёт не изменился (бэйт у этой пары) — ничего не дописываем и цифру не зачёркиваем', () => {
    const s = paperStrip(0, [162, 162]);
    expect(s.notes).toEqual([{ glyph: 1, value: 2, above: false, crossed: false }]);
  });

  it('штраф: последние знаки зачёркнуты, недостающее дописано', () => {
    const s = paperStrip(0, [300, 200]);
    expect(stripValue(s)).toBe(200);
    expect(s.glyphs.filter((g) => g.struck)).toHaveLength(1);
  });

  it('начальный счёт рисуется первым (сдача −1)', () => {
    const s = paperStrip(250, [412]);
    expect(s.glyphs[0]).toMatchObject({ kind: 'hundred', hand: -1 });
    expect(stripValue(s)).toBe(412);
  });

  it('минус без знаков — одной цифрой сверху', () => {
    const s = paperStrip(0, [-100]);
    expect(s.glyphs).toEqual([]);
    expect(s.notes).toEqual([{ glyph: -1, value: 100, above: true, crossed: false }]);
  });

  it('пример с бумаги: «Ты» — 1013', () => {
    // Итог совпадает при любом пути к нему.
    const s = paperStrip(0, [182, 264, 402, 520, 600, 724, 806, 900, 1013]);
    expect(stripValue(s)).toBe(1013);
  });

  it('на любом пути запись равна итогу, остаток меньше 20, цифра одна', () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    for (let run = 0; run < 300; run++) {
      const totals: number[] = [];
      let t = Math.floor(rnd() * 3) * 100;
      const start = t;
      for (let i = 0; i < 15; i++) {
        t += rnd() < 0.15 ? -100 : Math.floor(rnd() * 250);
        totals.push(t);
      }
      const s = paperStrip(start, totals);
      expect(stripValue(s)).toBe(t);
      const active = s.notes.filter((n) => !n.crossed);
      expect(active.length).toBeLessThanOrEqual(1);
      if (active[0] && s.glyphs.some((g) => !g.struck)) expect(active[0].value).toBeLessThan(20);
      for (const g of s.glyphs) if (g.kind === 'sticks') expect(g.strokes).toBeLessThanOrEqual(5);
    }
  });
});
