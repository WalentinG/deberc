import { describe, expect, it } from 'vitest';
import { RULE_PRESETS } from './domain/rules';
import { settlement } from './domain/stake';
import { setLang } from './i18n';
import { baitsCount, bellasCount, duration, handsCount, money, plural, terzesCount, presetName, ruleChips, settlementText, shortDate, dayMonth, stakeSummary } from './format';
import { hands, klabor, match, rulesWith, stakeByMatch, stakeWith } from './test/builders';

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

describe('расчёт словами', () => {
  it('одной строкой: ставка, за сколько очков, марс', () => {
    expect(stakeSummary(stakeWith())).toBe('1 грн за 10 очков · марс ×2');
    expect(stakeSummary(stakeWith({ amount: 2, perPoints: 1, mars: 'none' }))).toBe('2 грн за очко · без марса');
    expect(stakeSummary(stakeWith({ amount: 5, perPoints: 100, mars: 'bonus', marsBonus: 150 }))).toBe('5 грн за 100 очков · марс +150 грн');
    expect(stakeSummary(stakeWith({ currency: '$', perPoints: 2 }))).toBe('1 $ за 2 очка · марс ×2');
    // За партию.
    expect(stakeSummary(stakeByMatch())).toBe('100 грн за партию · марс ×2');
    expect(stakeSummary(stakeByMatch({ matchAmount: 50, mars: 'none', currency: '$' }))).toBe('50 $ за партию · без марса');
    expect(stakeSummary(stakeByMatch({ mars: 'bonus', marsBonus: 150 }))).toBe('100 грн за партию · марс +150 грн');
  });

  it('сумма: с валютой, половинка — через запятую; без валюты — просто число', () => {
    const stake = stakeWith();
    expect([60, 16.5, 0].map((n) => money(n, stake))).toEqual(['60 грн', '16,5 грн', '0 грн']);
    expect(money(60, { currency: '' })).toBe('60');
  });

  it('итог: кто кому, из чего сложилось, сколько с игрока', () => {
    const big = hands.made({ cardsA: 162 });
    const text = (stake = stakeWith(), start = { A: 0, B: 0 }) => {
      const m = match([big, big], { rules: rulesWith({ target: 301 }), finishedAt: 1, stake, start });
      return settlementText(settlement(m)!, stake, m.teams);
    };
    expect(text()).toEqual({ main: 'Вы → Мы: 64 грн', breakdown: 'разница 324 · 1 грн за 10 очков = 32 грн · марс ×2', perPlayer: 'по 32 грн с игрока' });
    expect(text(stakeWith({ mars: 'bonus', marsBonus: 150 })).breakdown).toBe('разница 324 · 1 грн за 10 очков = 32 грн · марс +150 грн');
    // Марс был, но расчёт его не учитывает — и в строке его нет. Без марса — тоже.
    expect(text(stakeWith({ mars: 'none' })).breakdown).toBe('разница 324 · 1 грн за 10 очков = 32 грн');
    expect(text(stakeWith(), { A: 1, B: 200 })).toEqual({ main: 'Вы → Мы: 13 грн', breakdown: 'разница 125 · 1 грн за 10 очков = 13 грн', perPlayer: 'по 6,5 грн с игрока' });
  });

  it('итог «за партию»: цена партии, марс — и что получилось', () => {
    const big = hands.made({ cardsA: 162 });
    const text = (stake = stakeByMatch(), start = { A: 0, B: 0 }) => {
      const m = match([big, big], { rules: rulesWith({ target: 301 }), finishedAt: 1, stake, start });
      return settlementText(settlement(m)!, stake, m.teams);
    };
    expect(text()).toEqual({ main: 'Вы → Мы: 200 грн', breakdown: 'за партию 100 грн · марс ×2 = 200 грн', perPlayer: 'по 100 грн с игрока' });
    expect(text(stakeByMatch({ mars: 'bonus', marsBonus: 150 })).breakdown).toBe('за партию 100 грн · марс +150 грн = 250 грн');
    // Марса нет или он не учитывается — только цена партии.
    expect(text(stakeByMatch(), { A: 0, B: 200 })).toEqual({ main: 'Вы → Мы: 100 грн', breakdown: 'за партию 100 грн', perPlayer: 'по 50 грн с игрока' });
    expect(text(stakeByMatch({ mars: 'none' })).breakdown).toBe('за партию 100 грн');
  });

  it('по-украински', () => {
    setLang('uk');
    expect(stakeSummary(stakeByMatch())).toBe('100 грн за партію · марс ×2');
    expect(stakeSummary(stakeWith())).toBe('1 грн за 10 очок · марс ×2');
    expect(stakeSummary(stakeWith({ perPoints: 1, mars: 'none' }))).toBe('1 грн за очко · без марсу');
  });
});
