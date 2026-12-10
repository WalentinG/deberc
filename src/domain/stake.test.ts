import { describe, expect, it } from 'vitest';
import { achievements } from './achievements';
import { DEFAULT_MATCH_AMOUNT, DEFAULT_STAKE, isStakeValid, matchPrice, matchStakeExample, matchTransfer, settlement, stakeExamples, stakeMode, stakeSum } from './stake';
import type { HandInput, Match, Stake } from './types';
import { hands, match, rulesWith, stakeByMatch, stakeWith } from '../test/builders';

// «Расчёт»: проигравшая пара платит победившей за разницу итоговых счётов.
// Партии до 301: две сдачи по 162 у «Мы» — 324 : 0 (марс: 0 < 150,5).

const big = hands.made({ cardsA: 162 });
/** Законченная партия до 301 с расчётом. */
const played = (stake: Partial<Stake> | null, hs: Partial<HandInput>[] = [big, big], over: Partial<Match> = {}) =>
  match(hs, { rules: rulesWith({ target: 301 }), finishedAt: 1, stake: stake && stakeWith({ mars: 'none', ...stake }), ...over });

describe('сумма за разницу', () => {
  it.each([
    [1, 1, 324],
    [1, 10, 32], // 32,4 → 32
    [1, 100, 3], // 3,24 → 3
    [5, 10, 162],
    [2, 1, 648],
    [50, 100, 162],
  ])('%i грн за %i очков при разнице 324 → %i', (amount, perPoints, total) => {
    expect(settlement(played({ amount, perPoints }))).toMatchObject({ from: 'B', to: 'A', points: 324, base: total, total, marsExtra: 0 });
  });

  it('разница не кратна «за сколько очков»: считаем пропорционально и округляем, половина — вверх', () => {
    // 325 : 0 → 32,5 → 33;  326 → 32,6 → 33;  324 → 32,4 → 32.
    expect(settlement(played({ perPoints: 10 }, [big, big], { start: { A: 1, B: 0 } }))!.total).toBe(33);
    expect(settlement(played({ perPoints: 10 }, [big, big], { start: { A: 2, B: 0 } }))!.total).toBe(33);
    expect(settlement(played({ perPoints: 10 }))!.total).toBe(32);
    // Разница меньше «за сколько очков» может дать и ноль: 324 : 300 → 0,24 → 0.
    expect(settlement(played({ perPoints: 100 }, [big, big], { start: { A: 0, B: 300 } }))!.total).toBe(0);
  });

  it('доля игрока — половина суммы, бывает с половинкой', () => {
    expect(settlement(played({ perPoints: 10 }))!.perPlayer).toBe(16);
    expect(settlement(played({ perPoints: 10 }, [big, big], { start: { A: 1, B: 0 } }))!.perPlayer).toBe(16.5);
  });

  it('платит проигравшая пара, кто бы ни победил', () => {
    const theirs = hands.made({ playing: 'B', cardsA: 0 });
    expect(settlement(played({ perPoints: 1 }, [theirs, theirs]))).toMatchObject({ from: 'A', to: 'B', points: 324, total: 324 });
  });
});

describe('итоговый счёт: начало и штрафы', () => {
  it('начальный счёт входит в разницу', () => {
    // 900 : 400 с бумаги, сдача 162 : 0 → 1062 : 400.
    const m = match([big], { finishedAt: 1, start: { A: 900, B: 400 }, stake: stakeWith() });
    expect(settlement(m)).toMatchObject({ points: 662, base: 66, mars: true, marsExtra: 66, total: 132, perPlayer: 66 });
  });

  it('минус у проигравших увеличивает разницу', () => {
    // Лыжа у «Вы» (−100), потом ещё 162: 324 : −100.
    expect(settlement(played({ perPoints: 10, mars: 'double' }, [hands.ski(), big]))).toMatchObject({
      points: 424,
      base: 42,
      mars: true,
      marsExtra: 42,
      total: 84,
      perPlayer: 42,
    });
  });
});

describe('марс', () => {
  // До 301 марс — 150 и меньше у проигравших.
  const at = (loser: number, stake: Partial<Stake>) => settlement(played({ perPoints: 1, ...stake }, [big, big], { start: { A: 0, B: loser } }))!;

  it('граница: 150 — марс, 151 — нет (та же проверка, что у ачивки)', () => {
    expect(at(150, { mars: 'double' })).toMatchObject({ points: 174, mars: true, base: 174, marsExtra: 174, total: 348 });
    expect(at(151, { mars: 'double' })).toMatchObject({ points: 173, mars: false, base: 173, marsExtra: 0, total: 173 });
    const marsBadge = (loser: number) => achievements(played({}, [big, big], { start: { A: 0, B: loser } })).A.includes('mars');
    expect([marsBadge(150), marsBadge(151)]).toEqual([true, false]);
  });

  it('«без марса»: марс был, но сумма не меняется', () => {
    expect(at(150, { mars: 'none' })).toMatchObject({ mars: true, marsExtra: 0, total: 174 });
  });

  it('«×2»: удваивается вся сумма (уже округлённая)', () => {
    // 325 : 0 → 32,5 → 33, с марсом 66.
    expect(settlement(played({ perPoints: 10, mars: 'double' }, [big, big], { start: { A: 1, B: 0 } }))).toMatchObject({ base: 33, marsExtra: 33, total: 66 });
  });

  it('«+ сумма»: к сумме за разницу прибавляется доплата — только при марсе', () => {
    expect(at(150, { mars: 'bonus', marsBonus: 150 })).toMatchObject({ base: 174, marsExtra: 150, total: 324, perPlayer: 162 });
    expect(at(151, { mars: 'bonus', marsBonus: 150 })).toMatchObject({ base: 173, marsExtra: 0, total: 173 });
    // «×2» доплату не трогает, а «+ сумма» с нулём ничего не добавляет.
    expect(at(150, { mars: 'double', marsBonus: 150 }).total).toBe(348);
    expect(at(150, { mars: 'bonus', marsBonus: 0 }).total).toBe(174);
  });
});

describe('когда рассчитываться не за что', () => {
  it('без расчёта (нет поля, как в старых партиях, или null)', () => {
    expect(settlement(played(null))).toBeNull();
    expect(settlement(match([big, big], { rules: rulesWith({ target: 301 }), finishedAt: 1 }))).toBeNull();
  });

  it('партию завершили без победителя', () => {
    expect(settlement(played({}, [hands.made()]))).toBeNull();
  });

  it('партия ещё не завершена — даже если победитель уже есть', () => {
    expect(settlement(played({}, [big, big], { finishedAt: null }))).toBeNull();
  });

  it('расчёт без ставки или «за ноль очков» не считается', () => {
    expect(settlement(played({ amount: 0 }))).toBeNull();
    expect(settlement(played({ perPoints: 0 }))).toBeNull();
    expect(isStakeValid(stakeWith())).toBe(true);
    expect(isStakeValid(null)).toBe(false);
    expect(isStakeValid(undefined)).toBe(false);
  });
});

describe('сумма и примеры', () => {
  it('stakeSum: разница и марс → сумма', () => {
    expect(stakeSum(DEFAULT_STAKE, 300, false)).toEqual({ mode: 'points', points: 300, base: 30, mars: false, marsExtra: 0, total: 30, perPlayer: 15 });
    expect(stakeSum(DEFAULT_STAKE, 300, true)).toEqual({ mode: 'points', points: 300, base: 30, mars: true, marsExtra: 30, total: 60, perPlayer: 30 });
  });

  it('расчёт по умолчанию: 1 грн за 10 очков, марс ×2', () => {
    expect(DEFAULT_STAKE).toMatchObject({ amount: 1, perPoints: 10, mars: 'double', currency: 'грн' });
  });

  it('примеры для новой партии: обычная победа и марс — от цели партии', () => {
    const brief = (target: number, stake: Stake = DEFAULT_STAKE) =>
      stakeExamples(stake, target).map((e) => `${e.winner}:${e.loser}=${e.sum.total}${e.sum.mars ? ' марс' : ''}`);
    expect(brief(1001)).toEqual(['1001:700=30', '1001:400=120 марс']);
    expect(brief(501)).toEqual(['501:350=15', '501:200=60 марс']);
    expect(brief(301)).toEqual(['301:210=9', '301:120=36 марс']);
    expect(brief(1001, stakeWith({ mars: 'bonus', marsBonus: 150 }))).toEqual(['1001:700=30', '1001:400=210 марс']);
    // Цели или ставки нет — и примеров нет.
    expect(brief(0)).toEqual([]);
    expect(brief(1001, stakeWith({ amount: 0 }))).toEqual([]);
  });
});

describe('за партию: фиксированная цена', () => {
  // До 301. Марс — 150 и меньше у проигравших.
  const fixed = (stake: Partial<Stake> = {}, loser = 0) =>
    match([big, big], { rules: rulesWith({ target: 301 }), finishedAt: 1, start: { A: 0, B: loser }, stake: stakeByMatch(stake) });

  it('проигравшие платят цену партии — какой бы ни была разница', () => {
    expect(settlement(fixed({ mars: 'none' }, 300))).toMatchObject({ mode: 'match', from: 'B', to: 'A', points: 24, base: 100, marsExtra: 0, total: 100, perPlayer: 50 });
    expect(settlement(fixed({ mars: 'none' }, 0))).toMatchObject({ points: 324, base: 100, total: 100 });
    // Ставка «за очки» в этом способе не участвует.
    expect(settlement(fixed({ mars: 'none', amount: 50, perPoints: 1 }, 200))!.total).toBe(100);
  });

  it('платит проигравшая пара, кто бы ни победил', () => {
    const theirs = hands.made({ playing: 'B', cardsA: 0 });
    const m = match([theirs, theirs], { rules: rulesWith({ target: 301 }), finishedAt: 1, stake: stakeByMatch({ mars: 'none' }) });
    expect(settlement(m)).toMatchObject({ from: 'A', to: 'B', total: 100 });
  });

  it('марс: «×2» удваивает цену, «+ сумма» прибавляет доплату, «без марса» — ничего; граница 150 / 151', () => {
    expect(settlement(fixed({ mars: 'double' }, 150))).toMatchObject({ mars: true, base: 100, marsExtra: 100, total: 200, perPlayer: 100 });
    expect(settlement(fixed({ mars: 'double' }, 151))).toMatchObject({ mars: false, marsExtra: 0, total: 100 });
    expect(settlement(fixed({ mars: 'bonus', marsBonus: 150 }, 150))).toMatchObject({ base: 100, marsExtra: 150, total: 250, perPlayer: 125 });
    expect(settlement(fixed({ mars: 'bonus', marsBonus: 150 }, 151))!.total).toBe(100);
    expect(settlement(fixed({ mars: 'none' }, 150))).toMatchObject({ mars: true, marsExtra: 0, total: 100 });
  });

  it('нечётная цена делится с половинкой', () => {
    expect(settlement(fixed({ matchAmount: 25, mars: 'none' }))!.perPlayer).toBe(12.5);
  });

  it('рассчитываться не за что: без победителя, партия идёт, цена не задана', () => {
    expect(settlement(match([hands.made()], { finishedAt: 1, stake: stakeByMatch() }))).toBeNull();
    expect(settlement({ ...fixed(), finishedAt: null })).toBeNull();
    expect(settlement(fixed({ matchAmount: 0 }))).toBeNull();
    expect(isStakeValid(stakeByMatch({ matchAmount: 0 }))).toBe(false);
    // Стёртая ставка «за очки» цене партии не мешает — и наоборот.
    expect(isStakeValid(stakeByMatch({ amount: 0 }))).toBe(true);
    expect(isStakeValid(stakeWith({ matchAmount: 0 }))).toBe(true);
  });

  it('пример под настройками: без марса и с марсом', () => {
    const brief = (stake: Stake) => {
      const e = matchStakeExample(stake);
      return e && [e.plain.total, e.mars.total];
    };
    expect(brief(stakeByMatch())).toEqual([100, 200]);
    expect(brief(stakeByMatch({ mars: 'bonus', marsBonus: 50 }))).toEqual([100, 150]);
    expect(brief(stakeByMatch({ mars: 'none' }))).toEqual([100, 100]);
    expect(brief(stakeByMatch({ matchAmount: 0 }))).toBeNull();
    // У каждого способа — свой пример.
    expect(brief(stakeWith())).toBeNull();
    expect(stakeExamples(stakeByMatch(), 1001)).toEqual([]);
  });
});

describe('способ расчёта и старые сохранения', () => {
  it('поля способа нет — это «за очки», и считается как раньше', () => {
    const old: Stake = { amount: 1, perPoints: 10, mars: 'double', marsBonus: 100, currency: 'грн' };
    expect(stakeMode(old)).toBe('points');
    expect(settlement(played(old))).toMatchObject({ mode: 'points', base: 32, total: 64 });
    expect(settlement(played({ ...old, mode: 'points' }))).toEqual(settlement(played(old)));
    // Незнакомое значение (мусор из облака) — тоже «за очки».
    expect(stakeMode({ mode: 'series' as never })).toBe('points');
  });

  it('«за партию» без цены (выбрали способ, цену не трогали) — цена по умолчанию', () => {
    expect(DEFAULT_MATCH_AMOUNT).toBe(100);
    expect(matchPrice({})).toBe(100);
    expect(matchPrice({ matchAmount: 250 })).toBe(250);
    expect(settlement(played({ mode: 'match' }))).toMatchObject({ mode: 'match', total: 100 });
  });
});

describe('партия → платёж (для расчёта за серию)', () => {
  it('кто кому сколько и в какой валюте — для обоих способов', () => {
    expect(matchTransfer(played({ perPoints: 10, mars: 'double' }))).toEqual({ from: 'B', to: 'A', amount: 64, currency: 'грн' });
    expect(matchTransfer(played({ mode: 'match', matchAmount: 100, mars: 'double', currency: ' $ ' }))).toEqual({ from: 'B', to: 'A', amount: 200, currency: '$' });
  });

  it('платить не за что — null', () => {
    expect(matchTransfer(played(null))).toBeNull();
    expect(matchTransfer(played({}, [hands.made()]))).toBeNull();
    expect(matchTransfer(played({}, [big, big], { finishedAt: null }))).toBeNull();
  });

  it('платежи серии складываются: две победы «Мы» по 100 и одна «Вы» с марсом на 200 — в ноль', () => {
    const theirs = hands.made({ playing: 'B', cardsA: 0 });
    const series = [played({ mode: 'match', mars: 'double' }, [big, big], { start: { A: 0, B: 200 } }), played({ mode: 'match', mars: 'double' }, [big, big], { start: { A: 0, B: 200 } }), played({ mode: 'match', mars: 'double' }, [theirs, theirs])];
    const net = series.map((m) => matchTransfer(m)!).reduce((sum, t) => sum + (t.to === 'A' ? t.amount : -t.amount), 0);
    expect(net).toBe(0);
  });
});

describe('матрица: способ × марс × был ли марс', () => {
  // До 301, «Мы» 324; «Вы» 0 (марс, разница 324) или 200 (не марс, разница 124). За очки — 1 грн за очко; за партию — 100; доплата 150.
  const cases: [Stake['mode'], Stake['mars'], boolean, number][] = [
    ['points', 'none', false, 124],
    ['points', 'none', true, 324],
    ['points', 'double', false, 124],
    ['points', 'double', true, 648],
    ['points', 'bonus', false, 124],
    ['points', 'bonus', true, 474],
    [undefined, 'double', true, 648], // старое сохранение без способа
    ['match', 'none', false, 100],
    ['match', 'none', true, 100],
    ['match', 'double', false, 100],
    ['match', 'double', true, 200],
    ['match', 'bonus', false, 100],
    ['match', 'bonus', true, 250],
  ];
  it.each(cases)('способ %s, марс %s, марс был: %s → %i', (mode, mars, wasMars, total) => {
    const stake: Stake = { ...stakeWith({ perPoints: 1, mars, marsBonus: 150, matchAmount: 100 }), ...(mode ? { mode } : {}) };
    const m = match([big, big], { rules: rulesWith({ target: 301 }), finishedAt: 1, start: { A: 0, B: wasMars ? 0 : 200 }, stake });
    const settled = settlement(m)!;
    expect(settled).toMatchObject({ from: 'B', to: 'A', mars: wasMars, total, perPlayer: total / 2 });
    expect(settled.base + settled.marsExtra).toBe(total);
    expect(matchTransfer(m)).toEqual({ from: 'B', to: 'A', amount: total, currency: 'грн' });
  });
});

describe('ставка с копейками', () => {
  it('0,15 грн за очко: сумма до копеек; целая ставка — по-прежнему до целого', () => {
    expect(stakeSum(stakeWith({ amount: 0.15, perPoints: 1, mars: 'none' }), 854, false)).toMatchObject({ base: 128.1, total: 128.1 });
    expect(stakeSum(stakeWith({ amount: 0.15, perPoints: 1, mars: 'double' }), 333, true)).toMatchObject({ base: 49.95, marsExtra: 49.95, total: 99.9 });
    // Целая ставка: 1 грн за 10 очков, разница 648 → 65 грн (как раньше).
    expect(stakeSum(stakeWith({ amount: 1, perPoints: 10, mars: 'none' }), 648, false).total).toBe(65);
  });
});
