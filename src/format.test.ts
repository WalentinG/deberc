import { describe, expect, it } from 'vitest';
import { RULE_PRESETS } from './domain/rules';
import { baitsCount, bellasCount, duration, handsCount, plural, terzesCount, presetName, ruleChips, shortDate, dayMonth } from './format';
import { klabor, rulesWith } from './test/builders';

describe('счётчики статистики', () => {
  it('бэйты, терцы и беллы склоняются', () => {
    expect([1, 2, 5, 11, 21].map(baitsCount)).toEqual(['1 бэйт', '2 бэйта', '5 бэйтов', '11 бэйтов', '21 бэйт']);
    expect([1, 3, 5, 12].map(terzesCount)).toEqual(['1 терц', '3 терца', '5 терцев', '12 терцев']);
    expect([1, 2, 5, 14].map(bellasCount)).toEqual(['1 белла', '2 беллы', '5 белл', '14 белл']);
  });
});

describe('склонения', () => {
  it.each([
    [0, '0 сдач'],
    [1, '1 сдача'],
    [2, '2 сдачи'],
    [4, '4 сдачи'],
    [5, '5 сдач'],
    [11, '11 сдач'],
    [12, '12 сдач'],
    [14, '14 сдач'],
    [21, '21 сдача'],
    [22, '22 сдачи'],
    [25, '25 сдач'],
    [101, '101 сдача'],
    [111, '111 сдач'],
    [112, '112 сдач'],
  ])('%i → %s', (n, text) => {
    expect(handsCount(n)).toBe(text);
    expect(plural(n, 'сдача', 'сдачи', 'сдач')).toBe(text);
  });
});

describe('даты и длительность', () => {
  const noon = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12).getTime();

  it('сегодня / вчера / дата', () => {
    const now = noon(2026, 12, 9);
    expect(shortDate(now, now)).toBe('Сегодня');
    expect(shortDate(new Date(2026, 11, 9, 0, 1).getTime(), new Date(2026, 11, 9, 23, 59).getTime())).toBe('Сегодня');
    expect(shortDate(noon(2026, 12, 8), now)).toBe('Вчера');
    expect(shortDate(new Date(2026, 11, 8, 23, 59).getTime(), new Date(2026, 11, 9, 0, 1).getTime())).toBe('Вчера');
    expect(shortDate(noon(2026, 12, 5), now)).toBe('5 дек');
    expect(shortDate(noon(2026, 5, 31), now)).toBe('31 мая');
  });

  it('день и месяц', () => {
    expect(dayMonth(noon(2026, 1, 2))).toEqual({ day: 2, month: 'янв' });
  });

  it.each([
    [0, '1 мин'],
    [59_000, '1 мин'],
    [45 * 60_000, '45 мин'],
    [60 * 60_000, '1 ч 0 мин'],
    [72 * 60_000, '1 ч 12 мин'],
  ])('длительность %i мс → %s', (ms, text) => {
    expect(duration(ms)).toBe(text);
  });
});

describe('описание правил', () => {
  it.each(RULE_PRESETS.map((p) => ({ id: p.id, rules: p.rules, title: p.shortTitle })))('$id → «$title»', ({ rules, title }) => {
    expect(presetName(rules)).toBe(title);
  });

  it('изменённые штрафы — «Свои»; цель и переключатели на имя не влияют', () => {
    expect(presetName(rulesWith({ baitPenalty: 50 }))).toBe('Свои');
    expect(presetName(rulesWith({ baitPenaltyFrom: 2 }))).toBe('Свои');
    expect(presetName(rulesWith({ skiPenalty: 0 }))).toBe('Свои');
    expect(presetName(rulesWith({ target: 301, hundred: true, allowClosing: false, penaltyWithScore: true }))).toBe('Клабор');
  });

  it('чипы показывают штрафы из правил', () => {
    expect(ruleChips(klabor).slice(0, 2)).toEqual(['лыжа −100', '3-й бэйт −100']);
    expect(ruleChips(rulesWith({ skiPenalty: 50, baitPenaltyFrom: 2, baitPenalty: 150 })).slice(0, 2)).toEqual(['лыжа −50', '2-й бэйт −150']);
  });
});
