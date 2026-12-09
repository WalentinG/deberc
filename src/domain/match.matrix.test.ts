import { describe, expect, it } from 'vitest';
import { hand, hands, int, pick, rng } from '../test/builders';
import { dealerOf, dealers } from './match';
import type { Hand, TeamId } from './types';

// Очередь сдачи: правило penaltyRedeal × первый сдающий × где в партии случилась пересдача.

const TEAMS = ['A', 'B'] as const;
const other = (t: TeamId): TeamId => (t === 'A' ? 'B' : 'A');
const redeal = () => hand(hands.penalty());
const normal = () => hand(hands.made());

describe('dealers: таблица', () => {
  // R — штраф-пересдача, остальное — обычная сдача. Ожидание — для первого сдающего A.
  it.each([
    { seq: '', same: '', next: '', nextSame: 'A', nextNext: 'A' },
    { seq: 'N', same: 'A', next: 'A', nextSame: 'B', nextNext: 'B' },
    { seq: 'R', same: 'A', next: 'A', nextSame: 'A', nextNext: 'B' },
    { seq: 'RR', same: 'AA', next: 'AB', nextSame: 'A', nextNext: 'A' },
    { seq: 'NRN', same: 'ABB', next: 'ABA', nextSame: 'A', nextNext: 'B' },
    { seq: 'NRRN', same: 'ABBB', next: 'ABAB', nextSame: 'A', nextNext: 'A' },
    { seq: 'RNRN', same: 'AABB', next: 'ABAB', nextSame: 'A', nextNext: 'A' },
  ])('сдачи «$seq»: same → $same (дальше $nextSame), next → $next (дальше $nextNext)', ({ seq, same, next, nextSame, nextNext }) => {
    const list = [...seq].map((c) => (c === 'R' ? redeal() : normal()));
    for (const first of TEAMS) {
      // Для первого сдающего B всё зеркально.
      const view = (teams: string) => [...teams].map((t) => (first === 'A' ? t : other(t as TeamId)));
      const flip = (t: string) => (first === 'A' ? t : other(t as TeamId));
      expect(dealers(first, list, { penaltyRedeal: 'same' })).toEqual({ perHand: view(same), next: flip(nextSame) });
      expect(dealers(first, list, { penaltyRedeal: 'next' })).toEqual({ perHand: view(next), next: flip(nextNext) });
      // Правило не задано (старые партии) — как 'same'.
      expect(dealers(first, list, {})).toEqual(dealers(first, list, { penaltyRedeal: 'same' }));
    }
  });

  it('штраф вместе со сдачей — обычная сдача, очередь идёт дальше при любом правиле', () => {
    const withScore = hand(hands.made({ penalty: { team: 'A', points: 100, withScore: true } }));
    for (const penaltyRedeal of ['same', 'next'] as const) {
      expect(dealers('A', [withScore, withScore], { penaltyRedeal })).toEqual({ perHand: ['A', 'B'], next: 'A' });
    }
  });
});

describe('dealers: свойства на случайных партиях', () => {
  it('next: строго по очереди, как dealerOf; same: очередь сдвигают только настоящие сдачи', () => {
    const rand = rng(11);
    for (let i = 0; i < 200; i++) {
      const first = pick(rand, TEAMS);
      const list: Hand[] = Array.from({ length: int(rand, 0, 12) }, () => (rand() < 0.3 ? redeal() : normal()));

      const next = dealers(first, list, { penaltyRedeal: 'next' });
      expect(next.perHand).toEqual(list.map((_, n) => dealerOf(first, n)));
      expect(next.next).toBe(dealerOf(first, list.length));

      const same = dealers(first, list, { penaltyRedeal: 'same' });
      let played = 0;
      list.forEach((h, n) => {
        expect(same.perHand[n]).toBe(dealerOf(first, played));
        if (!(h.input.penalty && !h.input.penalty.withScore)) played++;
      });
      expect(same.next).toBe(dealerOf(first, played));
      expect(same.perHand).toHaveLength(list.length);
    }
  });
});
