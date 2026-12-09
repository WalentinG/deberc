import { describe, expect, it } from 'vitest';
import { klabor, rulesWith } from '../test/builders';
import {
  availableCombos,
  canAddCombo,
  cardsAFromTotal,
  COMBO_TITLES,
  countCombo,
  entryRange,
  gameNumberOf,
  MAX_COMBOS_PER_TEAM,
  MAX_HUNDREDS_PER_TEAM,
  opponentTotal,
  totalFromCardsA,
  validateCombos,
  wordPoints,
} from './combos';
import { scoreHand } from './scoring';
import { BELLA_POINTS, COMBINATION_POINTS, type CombinationKind, type HandInput, type TeamId } from './types';

const TEAMS = ['A', 'B'] as const;
const KINDS: CombinationKind[] = ['terz', 'fifty', 'hundred'];
const withHundred = rulesWith({ hundred: true });

/** Все наборы комбинаций длиной до max (порядок не важен). */
function multisets(max: number): CombinationKind[][] {
  const out: CombinationKind[][] = [];
  for (let t = 0; t <= max; t++)
    for (let f = 0; t + f <= max; f++)
      for (let h = 0; t + f + h <= max; h++)
        out.push([...Array(t).fill('terz'), ...Array(f).fill('fifty'), ...Array(h).fill('hundred')] as CombinationKind[]);
  return out;
}

describe('какие комбинации доступны', () => {
  it.each([
    { rules: klabor, expected: ['terz', 'fifty'] },
    { rules: rulesWith({ hundred: false }), expected: ['terz', 'fifty'] },
    { rules: withHundred, expected: ['terz', 'fifty', 'hundred'] },
  ])('hundred=$rules.hundred → $expected', ({ rules, expected }) => {
    expect(availableCombos(rules)).toEqual(expected);
  });

  it('у каждой комбинации есть название и очки', () => {
    for (const k of KINDS) {
      expect(COMBO_TITLES[k]).toBeTruthy();
      expect(COMBINATION_POINTS[k]).toBeGreaterThan(0);
    }
  });
});

describe('лимиты комбинаций: все наборы до 6 штук', () => {
  const isValid = (set: CombinationKind[], hundredOn: boolean) =>
    set.length <= MAX_COMBOS_PER_TEAM &&
    countCombo(set, 'hundred') <= MAX_HUNDREDS_PER_TEAM &&
    (hundredOn || countCombo(set, 'hundred') === 0);

  it('validateCombos пропускает ровно допустимые наборы (при обоих значениях «сотни»)', () => {
    for (const hundredOn of [false, true]) {
      const rules = rulesWith({ hundred: hundredOn });
      for (const set of multisets(6)) {
        for (const team of TEAMS) {
          const combos = team === 'A' ? { A: set, B: [] } : { A: [], B: set };
          const errors = validateCombos(combos, rules);
          expect(errors.length === 0, `${team}: ${set.join(',')} (сотня ${hundredOn})`).toBe(isValid(set, hundredOn));
        }
      }
    }
  });

  it('canAddCombo согласован с validateCombos: разрешает добавить ⇔ после добавления набор допустим', () => {
    for (const hundredOn of [false, true]) {
      const rules = rulesWith({ hundred: hundredOn });
      for (const set of multisets(MAX_COMBOS_PER_TEAM).filter((s) => isValid(s, hundredOn))) {
        for (const kind of KINDS) {
          const check = canAddCombo({ A: set, B: [] }, 'A', kind, rules);
          const after = validateCombos({ A: [...set, kind], B: [] }, rules);
          expect(check.ok, `${set.join(',')} + ${kind} (сотня ${hundredOn})`).toBe(after.length === 0);
        }
      }
    }
  });

  it.each([
    { name: 'сотня выключена', combos: { A: [], B: [] }, kind: 'hundred', rules: klabor, reason: 'Сотня выключена в правилах' },
    { name: 'у соперников уже есть', combos: { A: [], B: ['terz'] }, kind: 'terz', rules: klabor, reason: 'Комбинации уже записаны соперникам' },
    { name: 'пятая комбинация', combos: { A: ['terz', 'terz', 'fifty', 'fifty'], B: [] }, kind: 'terz', rules: klabor, reason: 'Не больше 4 комбинаций у команды' },
    { name: 'третья сотня', combos: { A: ['hundred', 'hundred'], B: [] }, kind: 'hundred', rules: withHundred, reason: 'Не больше 2 сотен у команды' },
  ] as const)('причина отказа: $name', ({ combos, kind, rules, reason }) => {
    const check = canAddCombo({ A: [...combos.A], B: [...combos.B] }, 'A', kind, rules);
    expect(check).toEqual({ ok: false, reason });
  });

  it('комбинации у обеих команд — ошибка, с какой стороны ни смотри', () => {
    for (const a of KINDS) for (const b of KINDS) {
      expect(validateCombos({ A: [a], B: [b] }, withHundred)).toContain('Комбинации засчитываются только одной команде');
    }
  });
});

describe('«за слово», номер игры и диапазон ввода: все сочетания', () => {
  /** Все допустимые «за слово»: набор комбинаций у одной из команд × белла × лыжа. */
  const words: Pick<HandInput, 'combos' | 'bella' | 'ski'>[] = [];
  for (const set of multisets(MAX_COMBOS_PER_TEAM).filter((s) => countCombo(s, 'hundred') <= MAX_HUNDREDS_PER_TEAM)) {
    for (const team of TEAMS) {
      if (set.length === 0 && team === 'B') continue;
      for (const bella of [null, 'A', 'B'] as const) {
        for (const ski of [null, 'A', 'B'] as const) {
          words.push({ combos: team === 'A' ? { A: set, B: [] } : { A: [], B: set }, bella, ski });
        }
      }
    }
  }
  const sumOf = (set: CombinationKind[]) => set.reduce((s, k) => s + COMBINATION_POINTS[k], 0);

  it(`wordPoints / gameNumberOf / entryRange (${words.length} вариантов)`, () => {
    for (const w of words) {
      for (const t of TEAMS) {
        const expected = (w.ski === t ? 0 : sumOf(w.combos[t])) + (w.bella === t ? BELLA_POINTS : 0);
        expect(wordPoints(w, t)).toBe(expected);
        expect(entryRange(w, t)).toEqual({ min: expected, max: expected + 162 });
      }
      expect(gameNumberOf(w)).toBe(162 + wordPoints(w, 'A') + wordPoints(w, 'B'));
    }
  });

  it('итог команды ↔ cardsA: туда-обратно без потерь, соперник = номер игры − итог', () => {
    for (const w of words.filter((x) => x.ski === null)) {
      for (const team of TEAMS) {
        const { min, max } = entryRange(w, team);
        for (const total of [min, min + 1, min + 81, max - 1, max]) {
          const cardsA = cardsAFromTotal(w, team, total);
          expect(cardsA).toBeGreaterThanOrEqual(0);
          expect(cardsA).toBeLessThanOrEqual(162);
          expect(totalFromCardsA({ ...w, cardsA }, team)).toBe(total);
          const opp: TeamId = team === 'A' ? 'B' : 'A';
          expect(totalFromCardsA({ ...w, cardsA }, opp)).toBe(opponentTotal(w, total));
        }
      }
    }
  });

  it('ввод итогом совпадает с подсчётом сдачи: raw команды = введённый итог', () => {
    for (const w of words.filter((x) => x.ski === null)) {
      for (const team of TEAMS) {
        const { min, max } = entryRange(w, team);
        for (const total of [min, Math.floor((min + max) / 2), max]) {
          const cardsA = cardsAFromTotal(w, team, total);
          const r = scoreHand({ playing: team, cardsA, ...w }, withHundred);
          expect(r.raw[team]).toBe(total);
          expect(r.raw.A + r.raw.B).toBe(r.gameNumber);
        }
      }
    }
  });
});
