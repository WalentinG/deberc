import { describe, expect, it } from 'vitest';
import { achievements } from './achievements';
import { DEFAULT_STAKE, isStakeValid, settlement, stakeExamples, stakeSum } from './stake';
import type { HandInput, Match, Stake } from './types';
import { hands, match, rulesWith, stakeWith } from '../test/builders';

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
    expect(stakeSum(DEFAULT_STAKE, 300, false)).toEqual({ points: 300, base: 30, mars: false, marsExtra: 0, total: 30, perPlayer: 15 });
    expect(stakeSum(DEFAULT_STAKE, 300, true)).toEqual({ points: 300, base: 30, mars: true, marsExtra: 30, total: 60, perPlayer: 30 });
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
