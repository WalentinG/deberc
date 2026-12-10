import { describe, expect, it } from 'vitest';
import { dealerOf, dealers } from './match';
import type { HandInput } from './types';

const h = (input: Partial<HandInput> = {}) => ({
  input: { playing: 'A', cardsA: 100, combos: { A: [], B: [] }, bella: null, ski: null, ...input } as HandInput,
});
const redeal = h({ penalty: { team: 'A', points: 100, withScore: false } });

describe('dealerOf', () => {
  it('alternates teams starting from the first dealer', () => {
    expect([0, 1, 2, 3].map((i) => dealerOf('B', i))).toEqual(['B', 'A', 'B', 'A']);
  });
});

describe('dealers', () => {
  it('без штрафов — по очереди', () => {
    expect(dealers('A', [h(), h(), h()], {})).toEqual({ perHand: ['A', 'B', 'A'], next: 'B' });
  });

  it('пересдача после штрафа — тот же сдающий (по умолчанию)', () => {
    expect(dealers('A', [h(), redeal, h()], {})).toEqual({ perHand: ['A', 'B', 'B'], next: 'A' });
  });

  it('пересдача после штрафа — следующий, если так в правилах', () => {
    expect(dealers('A', [h(), redeal, h()], { penaltyRedeal: 'next' })).toEqual({ perHand: ['A', 'B', 'A'], next: 'B' });
  });

  it('штраф со сдачей сдвигает очередь как обычная сдача', () => {
    const withScore = h({ penalty: { team: 'A', points: 100, withScore: true } });
    expect(dealers('A', [withScore], {}).next).toBe('B');
  });

  it('пометка «Пересдаёт тот же» у штрафа важнее старого правила — и со сдачей, и без', () => {
    const p = (withScore: boolean, redeal: boolean) =>
      h({ penalty: { team: 'A', points: 100, withScore, redeal } } as Partial<HandInput>);
    expect(dealers('A', [p(false, true)], { penaltyRedeal: 'next' }).next).toBe('A');
    expect(dealers('A', [p(false, false)], {}).next).toBe('B');
    expect(dealers('A', [p(true, true)], {}).next).toBe('A');
    expect(dealers('A', [p(true, false)], {}).next).toBe('B');
  });
});
