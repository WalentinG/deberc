import { describe, expect, it } from 'vitest';
import { firstRoundRobinMatch, nextRoundRobinMatch, roundRobinSummary } from '../domain/roundRobin';
import type { HandInput, Match, Stake, TeamId } from '../domain/types';
import { hands, match, rulesWith, stakeByMatch } from '../test/builders';
import { layoutRoundRobinImage, roundRobinImageContent, roundRobinImageModel } from './roundRobinImage';

// Итог круговой картинкой: таблица игроков и «кто кому».

const big = (team: TeamId): Partial<HandInput> => hands.made({ playing: team, cardsA: team === 'A' ? 162 : 0 });
const win = (team: TeamId) => [big(team), big(team === 'A' ? 'B' : 'A'), big(team)];

function games(stake: Stake | null = stakeByMatch({ matchAmount: 100, mars: 'none' })): Match[] {
  const first = firstRoundRobinMatch('rr', ['Вася', 'Петя', 'Дима', 'Коля'], 0, 'A', rulesWith({ target: 301 }), stake);
  const m1 = match(win('A'), { id: 'a', createdAt: 1, finishedAt: 2, ...first });
  const m2 = match(win('A'), { id: 'b', createdAt: 3, finishedAt: 4, ...nextRoundRobinMatch(roundRobinSummary([m1], 'rr')!, 1) });
  return [m2, m1];
}

describe('картинка круговой', () => {
  it('таблица игроков по местам и кто кому', () => {
    const c = roundRobinImageContent(roundRobinSummary(games(), 'rr')!);
    expect(c.meta).toBe('Круговая · 2 партии · идёт');
    expect(c.rows.map((r) => [r.place, r.name, r.record, r.diff, r.money, r.lead])).toEqual([
      [1, 'Вася', '2–0', '+324', '+100 грн', true],
      [2, 'Петя', '1–1', '0', '0 грн', false],
      [2, 'Дима', '1–1', '0', '0 грн', false],
      [4, 'Коля', '0–2', '−324', '−100 грн', false],
    ]);
    expect(c.debts).toEqual(['Коля → Вася: 100 грн']);
  });

  it('без расчёта — ни денег, ни «кто кому»; раскладка без пустых карточек', () => {
    const s = roundRobinSummary(games(null), 'rr')!;
    const c = roundRobinImageContent(s);
    expect(c.rows.every((r) => r.money === '')).toBe(true);
    expect(c.debts).toEqual([]);
    const model = layoutRoundRobinImage(c);
    expect(model.items.filter((i) => i.kind === 'rect')).toHaveLength(1);
    expect(model.alt).toContain('Круговая: 1. Вася 2–0');
  });

  it('модель: ширина картинки и подпись', () => {
    const model = roundRobinImageModel(roundRobinSummary(games(), 'rr')!);
    expect(model.width).toBe(1080);
    expect(model.items.some((i) => i.kind === 'text' && i.text === 'Deberts Notes')).toBe(true);
    expect(model.items.some((i) => i.kind === 'text' && i.text === 'Коля → Вася: 100 грн')).toBe(true);
  });
});
