import { describe, expect, it } from 'vitest';
import { DEFAULT_PRESET, RULE_PRESETS, findPreset, setBurn, setTarget } from './rules';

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

describe('setTarget / setBurn', () => {
  it('moves the burn threshold together with the target', () => {
    expect(setTarget(DEFAULT_PRESET.rules, 501)).toMatchObject({ target: 501, burnAt: 500 });
  });

  it('keeps burning off when it was off', () => {
    const off = setBurn(DEFAULT_PRESET.rules, false);
    expect(off.burnAt).toBeNull();
    expect(setTarget(off, 501).burnAt).toBeNull();
  });

  it('turns burning on at target − 1', () => {
    expect(setBurn({ ...DEFAULT_PRESET.rules, burnAt: null }, true).burnAt).toBe(1000);
  });
});
