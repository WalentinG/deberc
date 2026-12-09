import { describe, expect, it } from 'vitest';
import {
  ACHIEVEMENTS,
  achievements,
  BELLA_MASTER_MIN,
  COMEBACK_SHARE,
  isMars,
  LUCKY_MARGIN,
  NO_BAITS_MIN_PLAYED,
} from './achievements';
import type { HandInput, Match, TeamId } from './types';
import { UK } from '../i18n/uk';
import { hands, match, rulesWith } from '../test/builders';

// Ачивки в конце партии. Счёт в примерах задаём начальным счётом: «Мы» берут все 162 и побеждают,
// «Вы» остаются при своих.

/** «Мы» играют и берут все 162 (без лыжи): соперникам 0. */
const all = (over: Partial<HandInput> = {}) => hands.made({ cardsA: 162, ...over });
/** «Вы» играют и получают бэйт: «Мы» пишут 162. */
const theirBait = () => hands.bait({ playing: 'B', cardsA: 100 });

/** Законченная партия: начальный счёт + сдачи. */
const finished = (start: Record<TeamId, number>, played: Partial<HandInput>[] = [all()], over: Partial<Match> = {}) =>
  match(played, { start, finishedAt: 1, ...over });

/** «Мы» выигрывают одной сдачей с 900, «Вы» заканчивают с очками loser. */
const wonAgainst = (loser: number, target = 1001) =>
  finished({ A: target - 100, B: loser }, [all()], { rules: rulesWith({ target }) });

describe('isMars — проигравшие не набрали половины', () => {
  it('до 1001: 500 — марс, 501 — нет', () => {
    expect(isMars(wonAgainst(500))).toBe(true);
    expect(isMars(wonAgainst(501))).toBe(false);
  });

  it('до 501: 250 — марс, 251 — нет', () => {
    expect(isMars(wonAgainst(250, 501))).toBe(true);
    expect(isMars(wonAgainst(251, 501))).toBe(false);
  });

  it('чётная цель: ровно половина — не марс', () => {
    expect(isMars(wonAgainst(499, 1000))).toBe(true);
    expect(isMars(wonAgainst(500, 1000))).toBe(false);
  });

  it('считается итоговый счёт: начальный счёт плюс сдачи', () => {
    // «Вы» начали с 450 и добрали 62 → 512: не марс. Без этих 62 был бы марс.
    const m = finished({ A: 950, B: 450 }, [hands.made()]);
    expect(isMars(m)).toBe(false);
    expect(isMars(finished({ A: 950, B: 438 }, [hands.made()]))).toBe(true); // 438 + 62 = 500
  });

  it('ноль и минус — тоже марс', () => {
    expect(isMars(wonAgainst(0))).toBe(true);
    expect(isMars(finished({ A: 900, B: 0 }, [hands.ski()]))).toBe(true); // лыжа: −100
  });

  it('без победителя марса нет', () => {
    expect(isMars(match([hands.made()]))).toBe(false);
    expect(isMars(match())).toBe(false);
  });

  it('победили «Вы» — смотрим счёт «Мы»', () => {
    const m = finished({ A: 500, B: 900 }, [hands.made({ playing: 'B', cardsA: 0 })]);
    expect(isMars(m)).toBe(true);
    expect(isMars(finished({ A: 501, B: 900 }, [hands.made({ playing: 'B', cardsA: 0 })]))).toBe(false);
  });
});

describe('achievements', () => {
  it('идёт партия или завершили без победителя — ачивок нет', () => {
    const skiAndBolts = [hands.ski(), theirBait(), theirBait(), theirBait()];
    expect(achievements(match(skiAndBolts))).toEqual({ A: [], B: [] });
    expect(achievements(match(skiAndBolts, { finishedAt: 1 }))).toEqual({ A: [], B: [] });
    // Победная сдача записана, но партию ещё не завершили.
    expect(achievements(match([all()], { start: { A: 900, B: 0 } }))).toEqual({ A: [], B: [] });
  });

  it('ничего особенного — пусто у обеих пар', () => {
    expect(achievements(wonAgainst(700))).toEqual({ A: [], B: [] });
  });

  it('«Марс» — победителям, если соперники не набрали половины', () => {
    expect(achievements(wonAgainst(500))).toEqual({ A: ['mars'], B: [] });
    expect(achievements(wonAgainst(501)).A).not.toContain('mars');
    expect(achievements(wonAgainst(250, 501)).A).toEqual(['mars']);
  });

  it('«Всухую» — соперники на нуле или в минусе; марс вторым значком не даём', () => {
    expect(achievements(wonAgainst(0))).toEqual({ A: ['dry'], B: [] });
    expect(achievements(wonAgainst(1)).A).toEqual(['mars']);
    const minus = achievements(finished({ A: 900, B: 0 }, [hands.ski()]));
    expect(minus.A).toEqual(['dry', 'skiers']);
  });

  it('«Камбэк» — победители отставали на 30% цели и больше', () => {
    const threshold = Math.ceil(1001 * COMEBACK_SHARE); // 301
    const comeback = (behind: number) => achievements(finished({ A: 600, B: 600 + behind }, [all(), all(), all()]));
    expect(comeback(threshold).A).toEqual(['comeback']);
    expect(comeback(threshold - 1).A).toEqual([]);
    // Отставали проигравшие — им камбэк не положен.
    expect(achievements(finished({ A: 900, B: 550 })).B).toEqual([]);
  });

  it('«Счастливчики» — победа с разницей не больше 20', () => {
    const lucky = (margin: number) => achievements(finished({ A: 850, B: 1012 - margin }));
    expect(lucky(LUCKY_MARGIN)).toEqual({ A: ['lucky'], B: [] });
    expect(lucky(LUCKY_MARGIN + 1).A).toEqual([]);
  });

  it('«Без бэйтов» — ни одного бэйта минимум за 4 свои игры', () => {
    const played = (n: number, start: number) => achievements(finished({ A: start, B: 600 }, Array.from({ length: n }, () => all())));
    expect(NO_BAITS_MIN_PLAYED).toBe(4);
    expect(played(4, 400)).toEqual({ A: ['noBaits'], B: [] }); // «Вы» не играли ни разу — им не даём
    expect(played(3, 600).A).toEqual([]);
    // Четыре игры, но один бэйт.
    const withBait = achievements(finished({ A: 400, B: 300 }, [hands.bait(), all(), all(), all(), all()]));
    expect(withBait.A).not.toContain('noBaits');
  });

  it('«Без бэйтов» может получить и проигравшая пара', () => {
    const theirs = (over: Partial<HandInput> = {}) => hands.made({ playing: 'B', cardsA: 60, ...over });
    const m = finished({ A: 800, B: 100 }, [theirs(), theirs(), theirs(), theirs(), all()]);
    expect(achievements(m).B).toEqual(['noBaits']);
  });

  it('«Лыжники» — тем, кто оставил соперников без взяток', () => {
    expect(achievements(finished({ A: 900, B: 700 }, [hands.ski()]))).toEqual({ A: ['skiers'], B: [] });
    // Лыжу дали проигравшие.
    const m = finished({ A: 900, B: 700 }, [hands.made({ playing: 'B', ski: 'A' }), all(), all()]);
    expect(achievements(m).B).toEqual(['skiers']);
    expect(achievements(m).A).not.toContain('skiers');
  });

  it('«Белла-мастер» — три беллы и больше, чем у соперников', () => {
    const bellas = (ours: number, theirs = 0) =>
      achievements(
        finished({ A: 100, B: 600 }, [
          ...Array.from({ length: ours }, () => all({ bella: 'A' })),
          ...Array.from({ length: theirs }, () => all({ bella: 'B' })),
          all(),
          all(),
          all(),
        ]),
      ).A;
    expect(BELLA_MASTER_MIN).toBe(3);
    expect(bellas(3)).toContain('bellaMaster');
    expect(bellas(2)).not.toContain('bellaMaster');
    expect(bellas(3, 3)).not.toContain('bellaMaster');
    expect(bellas(3, 2)).toContain('bellaMaster');
  });

  it('«Три болта» — пара дошла до штрафа за бэйты', () => {
    expect(achievements(finished({ A: 600, B: 700 }, [theirBait(), theirBait(), theirBait()])).B).toEqual(['threeBolts']);
    expect(achievements(finished({ A: 700, B: 700 }, [theirBait(), theirBait()])).B).toEqual([]);
    // Штраф со 2-го бэйта — хватает двух.
    const rules = rulesWith({ baitPenaltyFrom: 2 });
    expect(achievements(finished({ A: 700, B: 700 }, [theirBait(), theirBait()], { rules })).B).toEqual(['threeBolts']);
  });

  it('несколько ачивок идут в порядке списка', () => {
    const order = ACHIEVEMENTS.map((a) => a.id);
    const got = achievements(finished({ A: 300, B: 0 }, [hands.ski(), all(), all(), all(), all()])).A;
    expect(got).toEqual(['dry', 'noBaits', 'skiers']);
    expect([...got].sort((a, b) => order.indexOf(a) - order.indexOf(b))).toEqual(got);
  });

  it('у каждой ачивки свой id, название и описание', () => {
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(ACHIEVEMENTS.length);
    for (const a of ACHIEVEMENTS) expect(a.title && a.description).toBeTruthy();
  });

  it('названия и описания переведены на украинский', () => {
    for (const a of ACHIEVEMENTS) expect([UK[a.title], UK[a.description]].every(Boolean), a.id).toBe(true);
  });
});
