import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { computeMatch } from '../domain/scoring';
import type { Match } from '../domain/types';
import { match } from '../test/builders';
import { shortName } from './MatchCard';
import { ScoreHeader } from './ScoreHeader';

const withTeams = (a: { name: string; players: [string, string] }, b: { name: string; players: [string, string] }): Match => ({ ...match([{ playing: 'A', cardsA: 100 }]), teams: { A: a, B: b } });

describe('названия пар: свое название важнее имен игроков', () => {
  const m = withTeams({ name: 'Бомбардир', players: ['Костя', 'Дима'] }, { name: 'Петрович·Валик', players: ['Петрович', 'Валик'] });

  it('списки партий: свое название — как есть, названия нет — первые буквы имен', () => {
    expect(shortName(m, 'A')).toBe('Бомбардир');
    expect(shortName(m, 'B')).toBe('П·В');
  });

  it('крупный счет: свое название остается, а пара без названия — полными именами', () => {
    render(<ScoreHeader match={m} state={computeMatch(m)} showNeeded big />);
    const names = [...document.querySelectorAll('.score-card b')].map((n) => n.textContent);
    expect(names).toEqual(['Бомбардир', 'Петрович – Валик']);
  });
});
