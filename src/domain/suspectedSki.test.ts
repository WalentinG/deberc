import { describe, expect, it } from 'vitest';
import { input } from '../test/builders';
import { suspectedSki } from './scoring';
import type { HandInput } from './types';

describe('suspectedSki: похоже на лыжу', () => {
  it.each([
    { name: 'все карты у A — лыжа у B', over: { cardsA: 162 }, team: 'B' },
    { name: '0 у A — лыжа у A', over: { cardsA: 0 }, team: 'A' },
    { name: 'не зависит от того, кто играл', over: { cardsA: 0, playing: 'B' }, team: 'A' },
    { name: 'комбинации не мешают', over: { cardsA: 162, combos: { A: ['terz'], B: [] }, bella: 'B' }, team: 'B' },
    { name: 'штраф + сдача — обычная сдача', over: { cardsA: 162, penalty: { team: 'A', points: 100, withScore: true } }, team: 'B' },
    { name: 'обычные очки', over: { cardsA: 161 }, team: null },
    { name: 'почти ноль', over: { cardsA: 1 }, team: null },
    { name: 'лыжа уже отмечена', over: { cardsA: 0, ski: 'A' }, team: null },
    { name: 'бэйт кнопкой (cardsA там всегда 0)', over: { cardsA: 0, forcedBait: true }, team: null },
    { name: 'наследие: досрочное закрытие', over: { cardsA: 0, closing: { team: 'A', cards: 40 } }, team: null },
    { name: 'штраф-пересдача', over: { cardsA: 0, penalty: { team: 'A', points: 100, withScore: false } }, team: null },
  ] as { name: string; over: Partial<HandInput>; team: 'A' | 'B' | null }[])('$name → $team', ({ over, team }) => {
    expect(suspectedSki(input(over))).toBe(team);
  });

  it('кроме 0 и 162 ни одно значение не вызывает вопроса', () => {
    for (let cardsA = 1; cardsA < 162; cardsA++) expect(suspectedSki(input({ cardsA }))).toBeNull();
  });
});
