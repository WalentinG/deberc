import { describe, expect, it } from 'vitest';
import { applyMatchEdit, editedFields, matchEditOf, withEdit } from './matchSettings';
import { computeMatch } from './scoring';
import { hands, match, rulesWith } from '../test/builders';
import type { Match } from './types';

// «Настройки партии»: правки правил, сдающего, начального счёта и расчёта у начатой или законченной партии.
// Сдачи не трогаем — всё пересчитывается из них.

/** Три бэйта у «Мы»: третий — со штрафом (по умолчанию −100). */
const threeBaits = () => match([hands.bait(), hands.bait(), hands.bait()]);

describe('withEdit: пересчёт по новым правилам', () => {
  it('штраф за бэйты поменяли — вся записка пересчиталась', () => {
    const m = threeBaits();
    const before = computeMatch(m).totals.A;
    const edit = { ...matchEditOf(m), rules: { ...m.rules, baitPenalty: 0 } };
    const after = computeMatch(withEdit(m, edit)).totals.A;
    expect(after).toBe(before + m.rules.baitPenalty);
    expect(editedFields(m, edit)).toEqual(['rules']);
  });

  it('законченная партия: подняли цель — победителя нет, партия снова идёт', () => {
    const m = match([hands.made({ cardsA: 162 }), hands.made({ cardsA: 162 })], { rules: rulesWith({ target: 301 }), finishedAt: 5 });
    expect(computeMatch(m).winner).toBe('A');
    const next = withEdit(m, { ...matchEditOf(m), rules: rulesWith({ target: 1001 }) });
    expect(computeMatch(next).winner).toBeNull();
    expect(next.finishedAt).toBeNull();
  });

  it('законченная партия: победитель остался — партия законченной и остаётся', () => {
    const m = match([hands.made({ cardsA: 162 }), hands.made({ cardsA: 162 })], { rules: rulesWith({ target: 301 }), finishedAt: 5 });
    const next = withEdit(m, { ...matchEditOf(m), rules: rulesWith({ target: 301, baitPenalty: 0 }) });
    expect(next.finishedAt).toBe(5);
  });

  it('досрочно законченная (без победителя) так и остаётся законченной', () => {
    const m = match([hands.made()], { finishedAt: 5 });
    expect(withEdit(m, { ...matchEditOf(m), rules: rulesWith({ target: 301 }) }).finishedAt).toBe(5);
  });

  it('кто сдаёт первым и начальный счёт; нули — то же, что без начального счёта', () => {
    const m = match([hands.made()]);
    const next = withEdit(m, { ...matchEditOf(m), firstDealer: 'B', start: { A: 200, B: 0 } });
    expect(next.firstDealer).toBe('B');
    expect(computeMatch(next).totals.A).toBe(computeMatch(m).totals.A + 200);
    expect(withEdit(next, { ...matchEditOf(next), start: { A: 0, B: 0 } }).start).toBeUndefined();
    expect(editedFields(m, { ...matchEditOf(m), firstDealer: 'B' })).toEqual(['dealer']);
  });

  it('ничего не поменяли — нечего сохранять', () => {
    const m = match([hands.made()], { start: { A: 100, B: 0 } });
    expect(editedFields(m, matchEditOf(m))).toEqual([]);
  });
});

describe('applyMatchEdit: серия и круговая', () => {
  const stake = { amount: 1, perPoints: 10, mars: 'double' as const, marsBonus: 0, currency: 'грн' };
  const rr = (id: string, dealer: number, over: Partial<Match> = {}): Match =>
    match([hands.made()], {
      id,
      stake: { ...stake },
      roundRobin: { id: 'rr', players: ['Вася', 'Петя', 'Дима', 'Коля'], seats: { A: [0, 2], B: [1, 3] }, dealer },
      ...over,
    });

  it('серия: правка касается только этой партии', () => {
    const a = match([hands.made()], { id: 'a', seriesId: 's' });
    const b = match([hands.made()], { id: 'b', seriesId: 's' });
    const out = applyMatchEdit([a, b], { ...matchEditOf(a), rules: rulesWith({ target: 301 }), stake }, 7);
    expect(out[0]!.rules.target).toBe(301);
    expect(out[0]!.stake).toEqual(stake);
    expect(out[0]!.updatedAt).toBe(7);
    expect(out[1]).toBe(b);
  });

  it('круговая: правила не меняются; сдающий — в этой партии; расчёт — во всех партиях круговой', () => {
    const first = rr('r1', 0, { finishedAt: 3 });
    const second = rr('r2', 1);
    const other = match([], { id: 'x', stake: null });
    const out = applyMatchEdit(
      [first, second, other],
      { ...matchEditOf(second), rules: rulesWith({ target: 301 }), dealer: 2, stake: { ...stake, amount: 5 } },
      9,
    );
    const [f, s, o] = out;
    expect(s!.rules).toEqual(second.rules);
    expect(s!.roundRobin!.dealer).toBe(2);
    expect(s!.firstDealer).toBe('A');
    expect(s!.stake!.amount).toBe(5);
    expect(f!.stake!.amount).toBe(5);
    expect(f!.roundRobin!.dealer).toBe(0);
    expect(f!.finishedAt).toBe(3);
    expect(o).toBe(other);
  });
});

describe('партия игроками (посадка)', () => {
  it('кто сдаёт первым — игрок: его пара становится первыми сдающими, посадка не меняется', () => {
    const m = match([hands.made()], {
      teams: { A: { name: 'В·П', players: ['Валик', 'Петя'] }, B: { name: 'К·С', players: ['Костя', 'Саша'] } },
      seating: { table: [0, 2, 1, 3], dealer: 0 },
    });
    expect(matchEditOf(m).dealer).toBe(0);
    const next = withEdit(m, { ...matchEditOf(m), dealer: 3 });
    expect(next.seating).toEqual({ table: [0, 2, 1, 3], dealer: 3 });
    expect(next.firstDealer).toBe('B');
    expect(editedFields(m, { ...matchEditOf(m), dealer: 3 })).toEqual(['dealer']);
  });
});
