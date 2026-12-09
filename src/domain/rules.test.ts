import { describe, expect, it } from 'vitest';
import { DEFAULT_PRESET, RULE_PRESETS, applyPreset, findPreset, setTarget, validateStart } from './rules';

describe('findPreset', () => {
  it('recognises every preset by its own rules', () => {
    for (const p of RULE_PRESETS) expect(findPreset(p.rules)?.shortTitle).toBe(p.shortTitle);
  });

  it('ignores the target', () => {
    expect(findPreset(setTarget(DEFAULT_PRESET.rules, 301))?.shortTitle).toBe('Клабор');
  });

  it('returns null for custom rules', () => {
    expect(findPreset({ ...DEFAULT_PRESET.rules, baitPenalty: 150 })).toBeNull();
  });
});

describe('setTarget', () => {
  it('changes only the target', () => {
    expect(setTarget(DEFAULT_PRESET.rules, 501)).toEqual({ ...DEFAULT_PRESET.rules, target: 501 });
  });
});

describe('applyPreset', () => {
  it('меняет только штрафы и висяк, цель и тумблеры остаются', () => {
    const mine = { ...DEFAULT_PRESET.rules, target: 501, hundred: true, penaltyWithScore: true, manualPenalty: 150 };
    const kharkiv = RULE_PRESETS.find((p) => p.id === 'kharkiv-501')!;
    expect(applyPreset(mine, kharkiv)).toEqual({ ...mine, skiPenalty: 50 });
  });
});

describe('validateStart', () => {
  it('начальный счёт меньше цели — можно', () => {
    expect(validateStart({ A: 1000, B: 0 }, 1001)).toEqual([]);
    expect(validateStart(null, 1001)).toEqual([]);
  });
  it('равен цели или больше — нельзя', () => {
    expect(validateStart({ A: 1001, B: 0 }, 1001)).toEqual(['Начальный счёт — меньше 1001']);
    expect(validateStart({ A: 0, B: 600 }, 501)).toEqual(['Начальный счёт — меньше 501']);
  });
});
