import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { computeMatch } from '../domain/scoring';
import type { HandInput } from '../domain/types';
import { match } from '../test/builders';
import { dealStrokes, roundOf, startsRound } from './DealStrokes';
import { Ledger } from './Ledger';
import { LEDGER_FORMATS } from './ledgerView';

const rowsOf = (inputs: Partial<HandInput>[]) => computeMatch(match(inputs)).rows;
const plain = (n: number, over: Partial<HandInput> = {}) => Array.from({ length: n }, () => ({ playing: 'A' as const, cardsA: 100, ...over }));

describe('штрихи сдач', () => {
  it('круг — четыре сдачи', () => {
    expect([1, 4, 5, 8, 9].map(roundOf)).toEqual([1, 1, 2, 2, 3]);
    expect([0, 3, 4, 7, 8].map(startsRound)).toEqual([false, false, true, false, true]);
  });

  it('по штриху на сдачу, группами по четыре; следующая сдача — последним штрихом', () => {
    const groups = dealStrokes(rowsOf(plain(7)), true);
    expect(groups.map((g) => g.map((s) => s.no))).toEqual([[1, 2, 3, 4], [5, 6, 7, 8]]);
    expect(groups[1]![3]!.tone).toBe('next');
    expect(dealStrokes(rowsOf(plain(4)), true).map((g) => g.length)).toEqual([4, 1]);
    expect(dealStrokes(rowsOf(plain(4)), false).map((g) => g.length)).toEqual([4]);
    expect(dealStrokes([], false)).toEqual([]);
  });

  it('цвет — кто играл; чем крупнее сдача, тем выше штрих', () => {
    const [group] = dealStrokes(rowsOf([{ playing: 'A', cardsA: 100 }, { playing: 'B', cardsA: 60, combos: { A: [], B: ['fifty', 'fifty'] } }]), false);
    expect(group!.map((s) => s.tone)).toEqual(['A', 'B']);
    expect(group![1]!.height).toBeGreaterThan(group![0]!.height);
  });

  it('длинная партия: показываем только последние три круга', () => {
    const groups = dealStrokes(rowsOf(plain(21)), true);
    expect(groups.map((g) => g[0]!.no)).toEqual([13, 17, 21]);
  });
});

describe('записка: линия после каждого круга', () => {
  const formats = LEDGER_FORMATS.filter((f) => !f.strip).map((f) => f.id);
  const lined = (format: string) => {
    const sel = format === 'paper' ? '.paper__col:first-of-type .paper__line' : '.ledger__row:not(.ledger__row--head)';
    const cls = format === 'paper' ? 'paper__line--round' : 'ledger__row--round';
    return [...document.querySelectorAll(sel)].map((r) => r.classList.contains(cls));
  };

  it.each(formats)('новые снизу: линия над 5-й и 9-й сдачей (%s)', (format) => {
    const m = match(plain(9));
    render(<Ledger match={m} state={computeMatch(m)} markStyle="words" format={format} />);
    expect(lined(format)).toEqual([false, false, false, false, true, false, false, false, true]);
  });

  it.each(formats)('новые сверху: линия между 5-й и 4-й сдачей (%s)', (format) => {
    const m = match(plain(5));
    render(<Ledger match={m} state={computeMatch(m)} markStyle="words" format={format} newestFirst />);
    // Порядок строк: 5, 4, 3, 2, 1 — линия у верхнего края 4-й.
    expect(lined(format)).toEqual([false, true, false, false, false]);
  });

  it('строка следующей сдачи открывает новый круг — линия над ней', () => {
    const m = match(plain(4));
    render(<Ledger match={m} state={computeMatch(m)} markStyle="words" next={{ dealer: 'A' }} />);
    expect(document.querySelector('.ledger__row--next')!.classList.contains('ledger__row--round')).toBe(true);
  });
});
