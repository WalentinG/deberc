import { describe, expect, it } from 'vitest';
import { fromSymbols, toSymbols } from './symbols';

describe('запись символами', () => {
  it('примеры из правил', () => {
    expect(toSymbols(36)).toEqual({ hundreds: 0, circle: false, sticks: 2, below: 0, above: 4 });
    expect(toSymbols(68)).toEqual({ hundreds: 0, circle: true, sticks: 1, below: 0, above: 2 });
    expect(toSymbols(92)).toEqual({ hundreds: 0, circle: true, sticks: 2, below: 2, above: 0 });
    expect(toSymbols(95)).toEqual({ hundreds: 1, circle: false, sticks: 0, below: 0, above: 5 });
    expect(toSymbols(336)).toEqual({ hundreds: 3, circle: false, sticks: 2, below: 0, above: 4 });
  });

  it('ровные числа без цифр', () => {
    expect(toSymbols(0)).toEqual({ hundreds: 0, circle: false, sticks: 0, below: 0, above: 0 });
    expect(toSymbols(150)).toEqual({ hundreds: 1, circle: true, sticks: 0, below: 0, above: 0 });
  });

  it('любое число записывается точно и цифра меньше 20', () => {
    for (let n = 0; n <= 1200; n++) {
      const s = toSymbols(n);
      expect(fromSymbols(s)).toBe(n);
      expect(s.above < 20 && s.below < 20).toBe(true);
      expect(s.above === 0 || s.below === 0).toBe(true);
    }
  });
});
