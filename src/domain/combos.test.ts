import { describe, expect, it } from 'vitest';
import {
  availableCombos,
  canAddCombo,
  adjustTotalForWord,
  cardsAFromTotal,
  entryRange,
  gameNumberOf,
  opponentTotal,
  totalFromCardsA,
  validateCombos,
  gameOptions,
  wordForBonus,
  wordForGame,
} from './combos';
import { rulesWith } from '../test/builders';
import { RULE_PRESETS } from './rules';
import type { CombinationKind, TeamId } from './types';

const rules = RULE_PRESETS[0]!.rules;
const withHundred = { ...rules, hundred: true };
const combos = (A: CombinationKind[] = [], B: CombinationKind[] = []): Record<TeamId, CombinationKind[]> => ({ A, B });
const base = { bella: null, ski: null } as const;

describe('комбинации', () => {
  it('сотня — только если включена в правилах', () => {
    expect(availableCombos(rules)).toEqual(['terz', 'fifty']);
    expect(availableCombos(withHundred)).toContain('hundred');
    expect(canAddCombo(combos(), 'A', 'hundred', rules).ok).toBe(false);
    expect(validateCombos(combos(['hundred']), rules)).toContain('Сотня выключена в правилах');
  });

  it('не больше 4 комбинаций у команды', () => {
    expect(canAddCombo(combos(['fifty', 'fifty', 'fifty']), 'A', 'terz', rules).ok).toBe(true);
    expect(canAddCombo(combos(['fifty', 'fifty', 'fifty', 'terz']), 'A', 'terz', rules).ok).toBe(false);
    expect(validateCombos(combos(['terz', 'terz', 'terz', 'terz', 'terz']), rules)).toHaveLength(1);
  });

  it('не больше 2 сотен у команды', () => {
    expect(canAddCombo(combos(['hundred', 'hundred']), 'A', 'hundred', withHundred).ok).toBe(false);
  });

  it('комбинации — только одной команде', () => {
    expect(canAddCombo(combos(['terz']), 'B', 'terz', rules).ok).toBe(false);
    expect(validateCombos(combos(['terz'], ['terz']), rules)).toContain('Комбинации засчитываются только одной команде');
  });
});

describe('ввод итога с «за слово»', () => {
  const input = { ...base, combos: combos(['terz']), bella: 'A' as const };

  it('номер игры = 162 + за слово', () => {
    expect(gameNumberOf(input)).toBe(202);
  });

  it('диапазон: от «за слово» до «за слово» + 162', () => {
    expect(entryRange(input, 'A')).toEqual({ min: 40, max: 202 });
    expect(entryRange(input, 'B')).toEqual({ min: 0, max: 162 });
  });

  it('итог ↔ карты команды A', () => {
    expect(cardsAFromTotal(input, 'A', 120)).toBe(80);
    expect(cardsAFromTotal(input, 'B', 82)).toBe(80);
    expect(totalFromCardsA({ ...input, cardsA: 80 }, 'A')).toBe(120);
    expect(totalFromCardsA({ ...input, cardsA: 80 }, 'B')).toBe(82);
    expect(opponentTotal(input, 120)).toBe(82);
  });
});

describe('авто-пересчёт итога при изменении «за слово»', () => {
  const none = { combos: { A: [] as CombinationKind[], B: [] as CombinationKind[] }, bella: null, ski: null };
  it('добавили терц и беллу — итог вырос на 40, карты те же', () => {
    const after = { ...none, combos: { A: ['terz' as const], B: [] }, bella: 'A' as const };
    expect(adjustTotalForWord(none, after, 'A', 100)).toBe(140);
    expect(cardsAFromTotal(after, 'A', 140)).toBe(cardsAFromTotal(none, 'A', 100));
  });
  it('убрали полтину — итог уменьшился на 50', () => {
    const before = { ...none, combos: { A: ['fifty' as const], B: [] } };
    expect(adjustTotalForWord(before, none, 'A', 120)).toBe(70);
  });
  it('«за слово» соперников итог вводящей команды не меняет', () => {
    const after = { ...none, combos: { A: [], B: ['terz' as const] } };
    expect(adjustTotalForWord(none, after, 'A', 100)).toBe(100);
  });
  it('итог не выходит за допустимые границы', () => {
    const before = { ...none, combos: { A: ['fifty' as const], B: [] } };
    expect(adjustTotalForWord(before, none, 'A', 30)).toBe(0);
  });
});

describe('«за слово — номером игры»', () => {
  it('игры на выбор: 162, 182, 202, 212 … 382 — только те, что можно набрать', () => {
    const all = gameOptions(rulesWith({ hundred: true }));
    expect(all.slice(0, 5)).toEqual([162, 182, 202, 212, 222]);
    expect(all).not.toContain(172);
    expect(all).not.toContain(192);
    expect(all[all.length - 1]).toBe(382);
    expect(all).toHaveLength(21); // 162, 182 и 202…382 через 10
  });

  it('комбинации подбираются сами: поменьше и без беллы, если можно', () => {
    const r = rulesWith({ hundred: true });
    expect(wordForBonus(20, r)).toEqual({ combos: ['terz'], bella: false });
    expect(wordForBonus(50, r)).toEqual({ combos: ['fifty'], bella: false });
    expect(wordForBonus(70, r)).toEqual({ combos: ['fifty', 'terz'], bella: false });
    expect(wordForBonus(100, r)).toEqual({ combos: ['hundred'], bella: false });
    expect(wordForBonus(30, r)).toBeNull();
    // Без сотни в правилах: 100 = две полтины.
    expect(wordForBonus(100, rulesWith({ hundred: false }))).toEqual({ combos: ['fifty', 'fifty'], bella: false });
  });

  it('выбранная игра — номер игры сходится, комбинации только у одной пары и проходят проверку', () => {
    const r = rulesWith({ hundred: true });
    for (const g of gameOptions(r)) {
      const w = wordForGame(g, 'B', r)!;
      expect(gameNumberOf({ ...w, ski: null })).toBe(g);
      expect(w.combos.A).toEqual([]);
      expect(validateCombos(w.combos, r)).toEqual([]);
    }
  });
});
