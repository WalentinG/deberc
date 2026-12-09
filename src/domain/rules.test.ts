import { describe, expect, it } from 'vitest';
import { DEFAULT_PRESET, RULE_PRESETS, applyPreset, findPreset, setTarget } from './rules';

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
    const mine = { ...DEFAULT_PRESET.rules, target: 501, hundred: true, allowClosing: false, manualPenalty: 150 };
    const kharkiv = RULE_PRESETS.find((p) => p.id === 'kharkiv-501')!;
    expect(applyPreset(mine, kharkiv)).toEqual({ ...mine, skiPenalty: 50 });
  });
});
