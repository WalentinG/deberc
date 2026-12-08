import { describe, expect, it } from 'vitest';
import { dealerOf } from './match';

describe('dealerOf', () => {
  it('alternates teams starting from the first dealer', () => {
    expect([0, 1, 2, 3].map((i) => dealerOf('B', i))).toEqual(['B', 'A', 'B', 'A']);
  });
});
