import { describe, expect, it } from 'vitest';
import { knownPlayers, suggestPlayers } from './players';
import type { Match } from './types';

const match = (createdAt: number, a: [string, string], b: [string, string], userIds?: [number | null, number | null]) =>
  ({
    createdAt,
    teams: { A: { name: 'A', players: a, ...(userIds ? { userIds } : {}) }, B: { name: 'B', players: b } },
  }) as Pick<Match, 'createdAt' | 'teams'>;

describe('knownPlayers — имена из сохранённых партий', () => {
  it('последний состав — первым и в порядке мест; дальше — кто играл раньше', () => {
    const list = knownPlayers([match(1, ['Олег', 'Валик'], ['', '']), match(2, ['Валик', 'Серёга'], ['Дима', 'Костя'])]);
    expect(list.map((p) => p.name)).toEqual(['Валик', 'Серёга', 'Дима', 'Костя', 'Олег']);
    expect(list[0]).toMatchObject({ lastPlayedAt: 2, games: 2 });
  });

  it('пустые и «Игрок N» не запоминаются; регистр не различается; id игрока с аккаунтом сохраняется', () => {
    const list = knownPlayers([match(2, ['саша', 'Игрок 2'], ['Гравець 3', ' ']), match(1, ['Саша', 'Bob'], ['', ''], [null, 7])]);
    expect(list).toEqual([
      { name: 'саша', userId: null, lastPlayedAt: 2, games: 2 },
      { name: 'Bob', userId: 7, lastPlayedAt: 1, games: 1 },
    ]);
  });
});

describe('suggestPlayers — что предложить в поле', () => {
  const all = [
    { name: 'Костя', userId: null },
    { name: 'Коля', userId: 5 },
    { name: 'Дима', userId: null },
  ];
  const none = { names: [], userIds: [] };

  it('пустое поле — все; набрали начало — только подходящие; точное совпадение не предлагаем', () => {
    expect(suggestPlayers(all, '', none)).toHaveLength(3);
    expect(suggestPlayers(all, 'ко', none).map((p) => p.name)).toEqual(['Костя', 'Коля']);
    expect(suggestPlayers(all, 'Костя', none)).toEqual([]);
  });

  it('уже выбранного на другом месте второй раз не предлагаем — ни по имени, ни по аккаунту', () => {
    expect(suggestPlayers(all, '', { names: ['костя ', ''], userIds: [null, 5] }).map((p) => p.name)).toEqual(['Дима']);
  });
});
