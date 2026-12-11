import { describe, expect, it } from 'vitest';
import { computeMatch } from './scoring';
import { historyTotals, matchStats } from './stats';
import { hands, match, rulesWith } from '../test/builders';

// Статистика партии: факты по каждой паре, собранные из записки (computeMatch).

/**
 * Партия до 1001, «Мы» победили 1019 : 127.
 *  1. Мы сыграли с терцем            120 : 62
 *  2. Вы — бэйт (Б1)                 282 : 62
 *  3. Мы — висяк, 81 висит           282 : 143
 *  4. Мы сыграли, лыжа у Вы, белла   545 : 43     (182 + 81 висяка; лыжа −100)
 *  5. штраф Мы −100, пересдача       445 : 43
 *  6. Вы сыграли с полтиной          485 : 215
 *  7. Вы — бэйт кнопкой, белла (Б2)  667 : 215
 *  8. Вы — бэйт (Б3, штраф −100)     829 : 115
 *  9. Мы сыграли с двумя терцами    1019 : 127
 */
const realistic = () =>
  match(
    [
      hands.made({ combos: { A: ['terz'], B: [] } }),
      hands.bait({ playing: 'B', cardsA: 100 }),
      hands.hanging(),
      hands.ski({ bella: 'A' }),
      hands.penalty(),
      hands.made({ playing: 'B', cardsA: 40, combos: { A: [], B: ['fifty'] } }),
      hands.forcedBait({ playing: 'B', bella: 'B' }),
      hands.bait({ playing: 'B', cardsA: 100 }),
      hands.made({ cardsA: 150, combos: { A: ['terz', 'terz'], B: [] } }),
    ],
    { finishedAt: 1 },
  );

describe('matchStats', () => {
  it('реальная партия: все факты по обеим парам', () => {
    const m = realistic();
    expect(computeMatch(m).rows.map((r) => `${r.totals.A} : ${r.totals.B}`)).toEqual([
      '120 : 62',
      '282 : 62',
      '282 : 143',
      '545 : 43',
      '445 : 43',
      '485 : 215',
      '667 : 215',
      '829 : 115',
      '1019 : 127',
    ]);
    expect(matchStats(m)).toEqual({
      hands: 8,
      redeals: 1,
      teams: {
        A: {
          finalScore: 1019,
          handsPlayed: 4,
          handsMade: 3,
          baits: 0,
          baitPenalties: 0,
          hangings: 1,
          skis: 0,
          terzes: 3,
          fifties: 0,
          hundreds: 0,
          bellas: 1,
          wordPoints: 80,
          manualPenalties: 1,
          penaltyPoints: 100,
          bestHand: { index: 3, points: 263 },
          // 6-я сдача: Вы +172, Мы +40.
          worstHand: { index: 5, points: 132 },
          maxDeficit: 0,
          // Слово: 1-я (терц) и 4-я (белла) — не подряд. Играли без бэйта: 3-я (висяк) и 4-я.
          // Больше соперников: 7-я, 8-я, 9-я сдачи (пересдача не считается).
          streaks: { word: 1, playedClean: 2, lead: 3, baits: 0 },
          maxTerzesInHand: 2,
          // Свой висяк из 3-й сдачи забрали в 4-й.
          hangingsTaken: 1,
        },
        B: {
          finalScore: 127,
          handsPlayed: 4,
          handsMade: 1,
          baits: 3,
          baitPenalties: 1,
          hangings: 0,
          skis: 1,
          terzes: 0,
          fifties: 1,
          hundreds: 0,
          bellas: 1,
          wordPoints: 70,
          manualPenalties: 0,
          penaltyPoints: 200,
          bestHand: { index: 5, points: 172 },
          // 4-я сдача: Мы +263, у Вы лыжа −100.
          worstHand: { index: 3, points: 363 },
          maxDeficit: 892,
          // Слово: полтина и белла подряд (6-я, 7-я); бэйты подряд — 7-я и 8-я.
          streaks: { word: 2, playedClean: 1, lead: 1, baits: 2 },
          maxTerzesInHand: 0,
          hangingsTaken: 0,
        },
      },
    });
  });

  it('худшая сдача: бэйт — все очки ушли соперникам; при равенстве — более ранняя; не обходили — null', () => {
    const m = match([hands.bait({ playing: 'B', cardsA: 100 }), hands.made({ playing: 'B', cardsA: 40 }), hands.bait({ playing: 'B', cardsA: 100 })]);
    const { teams } = matchStats(m);
    expect(teams.B.worstHand).toEqual({ index: 0, points: 162 });
    expect(teams.A.worstHand).toEqual({ index: 1, points: 82 });
    expect(matchStats(match([])).teams.A.worstHand).toBeNull();
  });

  it('сходится с запиской: счёт, бэйты и «сыграли + бэйты + висяки = игр»', () => {
    const m = realistic();
    const state = computeMatch(m);
    const stats = matchStats(m, state);
    for (const t of ['A', 'B'] as const) {
      const s = stats.teams[t];
      expect(s.finalScore).toBe(state.totals[t]);
      expect(s.baits).toBe(state.baits[t]);
      expect(s.handsMade + s.baits + s.hangings).toBe(s.handsPlayed);
    }
    expect(stats.hands + stats.redeals).toBe(m.hands.length);
  });

  it('пустая партия — нули, лучшей сдачи нет', () => {
    const { hands: played, teams } = matchStats(match());
    expect(played).toBe(0);
    expect(teams.A).toMatchObject({ finalScore: 0, handsPlayed: 0, bestHand: null, maxDeficit: 0 });
  });

  it('начальный счёт: входит в итог и в отставание', () => {
    const { teams } = matchStats(match([hands.made()], { start: { A: 50, B: 400 } }));
    expect(teams.A).toMatchObject({ finalScore: 150, maxDeficit: 350, bestHand: { index: 0, points: 100 } });
    expect(teams.B).toMatchObject({ finalScore: 462, maxDeficit: 0 });
  });

  it('комбинации при своей лыже не засчитываются, сотня считается отдельно', () => {
    const rules = rulesWith({ hundred: true });
    const { teams } = matchStats(
      match([hands.ski({ combos: { A: [], B: ['terz'] } }), hands.made({ cardsA: 120, combos: { A: ['hundred', 'fifty'], B: [] } })], { rules }),
    );
    expect(teams.B).toMatchObject({ skis: 1, terzes: 0, wordPoints: 0 });
    expect(teams.A).toMatchObject({ hundreds: 1, fifties: 1, wordPoints: 150 });
  });

  it('наследие (досрочное закрытие): закрывшим — сыгранная игра и их слово, соперникам ничего', () => {
    const { teams } = matchStats(
      match([hands.made({ playing: 'A', closing: { team: 'A', cards: 90 }, combos: { A: ['terz'], B: [] }, bella: 'B' })], {
        start: { A: 950, B: 0 },
      }),
    );
    expect(teams.A).toMatchObject({ handsPlayed: 1, handsMade: 1, terzes: 1, wordPoints: 20, finalScore: 1060 });
    expect(teams.B).toMatchObject({ handsPlayed: 0, bellas: 0, wordPoints: 0 });
  });

  it('наследие (досрочное закрытие): закрыли не игравшие — игра никому не засчитывается', () => {
    const { hands: played, teams } = matchStats(match([hands.made({ playing: 'B', closing: { team: 'A', cards: 90 } })], { start: { A: 950, B: 0 } }));
    expect(played).toBe(1);
    expect([teams.A.handsPlayed, teams.B.handsPlayed]).toEqual([0, 0]);
  });

  it('пересдача: только штраф — ни игр, ни комбинаций, ни лыжи', () => {
    const stats = matchStats(match([hands.penalty({ ski: 'B', combos: { A: ['terz'], B: [] } })]));
    expect(stats).toMatchObject({ hands: 0, redeals: 1 });
    expect(stats.teams.A).toMatchObject({ manualPenalties: 1, penaltyPoints: 100, terzes: 0, handsPlayed: 0, bestHand: null });
    expect(stats.teams.B).toMatchObject({ skis: 0, maxDeficit: 0 });
  });

  it('штраф вместе со сдачей уменьшает прибавку за сдачу', () => {
    const rules = rulesWith({ penaltyWithScore: true });
    const { teams } = matchStats(match([hands.made({ penalty: { team: 'A', points: 30, withScore: true } })], { rules }));
    expect(teams.A).toMatchObject({ bestHand: { index: 0, points: 70 }, manualPenalties: 1, penaltyPoints: 30, handsMade: 1 });
  });
});

describe('matchStats — серии подряд, терцы в сдаче, висяки', () => {
  it('пересдача серию не прерывает и не продолжает', () => {
    const word = () => hands.made({ combos: { A: ['terz'], B: [] } });
    const m = match([word(), hands.penalty(), word(), hands.made()]);
    expect(matchStats(m).teams.A.streaks).toEqual({ word: 2, playedClean: 3, lead: 3, baits: 0 });
  });

  it('другая пара сыграла — серия «играли без бэйта» обрывается; висяк её не обрывает', () => {
    const m = match([hands.made(), hands.hanging(), hands.made({ playing: 'B', cardsA: 40 }), hands.made()]);
    expect(matchStats(m).teams.A.streaks.playedClean).toBe(2);
  });

  it('бэйты подряд — сдачи подряд, где пара получила бэйт', () => {
    const m = match([hands.bait(), hands.made({ playing: 'B', cardsA: 40 }), hands.bait(), hands.forcedBait()]);
    expect(matchStats(m).teams.A.streaks.baits).toBe(2);
  });

  it('терцы в одной сдаче; при своей лыже не считаются', () => {
    expect(matchStats(match([hands.made({ combos: { A: ['terz', 'terz'], B: [] } })])).teams.A.maxTerzesInHand).toBe(2);
    expect(matchStats(match([hands.made({ combos: { A: ['terz', 'terz', 'terz'], B: [] } })])).teams.A.maxTerzesInHand).toBe(3);
    expect(matchStats(match([hands.ski({ playing: 'B', ski: 'A', combos: { A: ['terz', 'terz', 'terz'], B: [] } })])).teams.A.maxTerzesInHand).toBe(0);
  });

  it('висяк забирает тот, кому ушли очки: свои — выиграв, чужие — после бэйта игравших', () => {
    const own = matchStats(match([hands.hanging(), hands.made()]));
    expect([own.teams.A.hangingsTaken, own.teams.B.hangingsTaken]).toEqual([1, 0]);
    const lost = matchStats(match([hands.hanging(), hands.bait()]));
    expect([lost.teams.A.hangingsTaken, lost.teams.B.hangingsTaken]).toEqual([0, 1]);
    // Висяк ещё висит — никто не забрал.
    expect(matchStats(match([hands.hanging()])).teams.A.hangingsTaken).toBe(0);
  });
});

describe('historyTotals', () => {
  const won = [hands.made({ cardsA: 162 }), hands.made({ cardsA: 162 })];
  const lost = [hands.made({ playing: 'B', cardsA: 0 }), hands.made({ playing: 'B', cardsA: 0 })];
  const to301 = { rules: rulesWith({ target: 301 }), finishedAt: 1 };

  it('пусто — нули', () => {
    expect(historyTotals([])).toEqual({ wins: { A: 0, B: 0 }, baits: 0 });
  });

  it('счёт по партиям — только законченные с победителем; бэйты — из всех партий', () => {
    const list = [
      match([hands.bait(), ...won], to301), // победа «Мы», 1 бэйт
      match(won, to301), // победа «Мы»
      match(lost, to301), // победа «Вы»
      match([hands.bait({ playing: 'B', cardsA: 100 })], { finishedAt: 1 }), // завершили досрочно, 1 бэйт
      match([hands.forcedBait(), hands.made()]), // идёт, 1 бэйт
    ];
    expect(historyTotals(list)).toEqual({ wins: { A: 2, B: 1 }, baits: 3 });
    // Готовые записки дают тот же ответ.
    expect(historyTotals(list, list.map((m) => computeMatch(m)))).toEqual({ wins: { A: 2, B: 1 }, baits: 3 });
  });

  it('набрали цель, но партию не завершили — победой не считается', () => {
    expect(historyTotals([match(won, { rules: rulesWith({ target: 301 }) })]).wins).toEqual({ A: 0, B: 0 });
  });
});

describe('«За слово» номером игры', () => {
  it('терцы, полтины, беллу не считаем (их подобрало приложение), очки за слово — считаем', () => {
    const m = match([
      hands.made({ combos: { A: ['terz', 'terz', 'fifty'], B: [] }, bella: 'A', wordGame: true }),
      hands.made({ combos: { A: ['terz'], B: [] } }),
    ]);
    const a = matchStats(m).teams.A;
    expect(a).toMatchObject({ terzes: 1, fifties: 0, bellas: 0, maxTerzesInHand: 1, wordPoints: 130 });
  });
});

