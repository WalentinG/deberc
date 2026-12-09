import { describe, expect, it } from 'vitest';
import {
  ACHIEVEMENTS,
  achievements,
  BELLISSIMO_MIN,
  BOLTS_IN_ROW,
  COMEBACK_SHARE,
  FAST_HANDS,
  fastHands,
  FIFTY_COLLECTOR_MIN,
  isMars,
  LUCKY_MARGIN,
  MARATHON_HANDS,
  NO_BAITS_MIN_PLAYED,
  SKI_INSTRUCTOR_MIN,
  SNIPER_MARGIN,
  TALKER_HANDS,
  TERZ_VOLLEY_MIN,
  TRUMP_ACE_HANDS,
  UNSTOPPABLE_WINS,
  WAVE_HANDS,
  WORD_POINTS_MIN,
} from './achievements';
import type { CombinationKind, HandInput, Match, TeamId } from './types';
import { setLang, t } from '../i18n';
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
    expect(minus.A).toEqual(['dry']);
  });

  it('«Камбэк» — победители отставали на 30% цели и больше', () => {
    const threshold = Math.ceil(1001 * COMEBACK_SHARE); // 301
    const comeback = (behind: number) => achievements(finished({ A: 600, B: 600 + behind }, [all(), all(), all()]));
    expect(comeback(threshold).A).toContain('comeback');
    expect(comeback(threshold - 1).A).not.toContain('comeback');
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
    expect(played(4, 400).A).toContain('noBaits');
    expect(played(4, 400).B).toEqual([]); // «Вы» не играли ни разу — им не даём
    expect(played(3, 600).A).not.toContain('noBaits');
    // Четыре игры, но один бэйт.
    const withBait = achievements(finished({ A: 400, B: 300 }, [hands.bait(), all(), all(), all(), all()]));
    expect(withBait.A).not.toContain('noBaits');
  });

  it('«Без бэйтов» может получить и проигравшая пара', () => {
    const theirs = (over: Partial<HandInput> = {}) => hands.made({ playing: 'B', cardsA: 60, ...over });
    const m = finished({ A: 800, B: 100 }, [theirs(), theirs(), theirs(), theirs(), all()]);
    expect(achievements(m).B).toContain('noBaits');
  });

  it('«Снайпер» — победили, перебрав цель не больше чем на 10', () => {
    // 1001 − 162 + перебор: начали с 839 + перебор, взяли 162.
    const over = (by: number) => achievements(finished({ A: 839 + by, B: 600 })).A;
    expect(SNIPER_MARGIN).toBe(10);
    expect(over(SNIPER_MARGIN)).toContain('sniper');
    expect(over(0)).toContain('sniper');
    expect(over(SNIPER_MARGIN + 1)).not.toContain('sniper');
    // Проигравшим — нет, даже если у них ровно у цели не дошло.
    expect(achievements(finished({ A: 849, B: 600 })).B).not.toContain('sniper');
  });

  it('«Быстрая партия» — победа меньше чем за 8 сдач с 0 : 0; цель меньше — порог меньше', () => {
    expect(FAST_HANDS).toBe(8);
    expect([fastHands(1001), fastHands(501), fastHands(301)]).toEqual([8, 5, 3]);
    const zero = { A: 0, B: 0 };
    // 7 сдач по 162: 1134 — победа на 7-й.
    const seven = Array.from({ length: 7 }, () => all());
    expect(achievements(finished(zero, seven)).A).toContain('fast');
    // Первую сдачу взяли «Вы» — победа только на 8-й.
    expect(achievements(finished(zero, [hands.made({ playing: 'B', cardsA: 0 }), ...seven])).A).not.toContain('fast');
    // С начальным счётом — не считается.
    expect(achievements(finished({ A: 10, B: 0 }, seven)).A).not.toContain('fast');
    // До 501: 4 сдачи — быстро, 5 — нет.
    const to501 = { rules: rulesWith({ target: 501 }) };
    expect(achievements(finished(zero, [all(), all(), all(), all()], to501)).A).toContain('fast');
    expect(achievements(finished(zero, [hands.made({ playing: 'B', cardsA: 0 }), all(), all(), all(), all()], to501)).A).not.toContain('fast');
  });

  it('«На волне» — 5 сдач подряд больше соперников', () => {
    expect(WAVE_HANDS).toBe(5);
    expect(achievements(finished({ A: 200, B: 600 }, Array.from({ length: 5 }, () => all()))).A).toContain('wave');
    expect(achievements(finished({ A: 400, B: 600 }, Array.from({ length: 4 }, () => all()))).A).not.toContain('wave');
    // Поровну за сдачу (висяк 81 : 81 — «Мы» пишут 0) серию обрывает.
    const broken = [all(), all(), hands.hanging(), all(), all(), all()];
    expect(achievements(finished({ A: 200, B: 600 }, broken)).A).not.toContain('wave');
  });

  it('«Козырной туз» — 3 сдачи подряд играли и не попали в бэйт', () => {
    expect(TRUMP_ACE_HANDS).toBe(3);
    expect(achievements(finished({ A: 600, B: 0 }, [all(), all(), all()])).A).toContain('trumpAce');
    // Висяк — не бэйт.
    expect(achievements(finished({ A: 700, B: 0 }, [all(), hands.hanging(), all()])).A).toContain('trumpAce');
    // Между играми сыграли соперники — серия обрывается.
    expect(achievements(finished({ A: 500, B: 0 }, [all(), all(), theirBait(), all()])).A).not.toContain('trumpAce');
    expect(achievements(finished({ A: 700, B: 0 }, [all(), hands.bait(), all(), all()])).A).not.toContain('trumpAce');
  });

  it('«Инструктор по лыжам» — соперникам 2 лыжи и больше; одна лыжа — не ачивка', () => {
    expect(SKI_INSTRUCTOR_MIN).toBe(2);
    expect(achievements(finished({ A: 700, B: 300 }, [hands.ski(), hands.ski()])).A).toContain('skiInstructor');
    expect(achievements(finished({ A: 900, B: 300 }, [hands.ski()])).A).not.toContain('skiInstructor');
    // Лыжи дали проигравшие.
    // «Мы» дважды на лыже (−100 каждая): 800 → 600, потом три сдачи по 162 — 1086.
    const m = finished({ A: 800, B: 300 }, [hands.made({ playing: 'B', ski: 'A' }), hands.made({ playing: 'B', ski: 'A' }), all(), all(), all()]);
    expect(achievements(m).B).toContain('skiInstructor');
    expect(achievements(m).A).not.toContain('skiInstructor');
  });

  it('«Беллиссимо» — 3 беллы и больше у пары, сколько бы ни было у соперников', () => {
    const bellas = (ours: number, theirs = 0) =>
      achievements(
        finished({ A: 100, B: 300 }, [
          ...Array.from({ length: ours }, () => all({ bella: 'A' })),
          ...Array.from({ length: theirs }, () => all({ bella: 'B' })),
          all(),
          all(),
          all(),
        ]),
      ).A;
    expect(BELLISSIMO_MIN).toBe(3);
    expect(bellas(3)).toContain('bellissimo');
    expect(bellas(2)).not.toContain('bellissimo');
    expect(bellas(3, 3)).toContain('bellissimo');
  });

  const withCombos = (n: number, kind: CombinationKind, rest = 3) => [
    ...Array.from({ length: n }, () => all({ combos: { A: [kind], B: [] } })),
    ...Array.from({ length: rest }, () => all()),
  ];

  it('«Полтинник-коллекционер» — 3 полтины и больше', () => {
    expect(FIFTY_COLLECTOR_MIN).toBe(3);
    expect(achievements(finished({ A: 0, B: 300 }, withCombos(3, 'fifty'))).A).toContain('fiftyCollector');
    expect(achievements(finished({ A: 0, B: 300 }, withCombos(2, 'fifty', 4))).A).not.toContain('fiftyCollector');
  });

  it('«Сотник» — хотя бы одна сотня, только если сотня включена в правилах', () => {
    const hundred = (on: boolean) => achievements(finished({ A: 800, B: 300 }, withCombos(1, 'hundred', 0), { rules: rulesWith({ hundred: on }) })).A;
    expect(hundred(true)).toContain('centurion');
    expect(hundred(false)).not.toContain('centurion');
    expect(achievements(finished({ A: 900, B: 300 }, [all()], { rules: rulesWith({ hundred: true }) })).A).not.toContain('centurion');
  });

  it('«Терцовый залп» — три терца в одной сдаче', () => {
    expect(TERZ_VOLLEY_MIN).toBe(3);
    const terzes = (n: number) => achievements(finished({ A: 900, B: 300 }, [all({ combos: { A: Array(n).fill('terz'), B: [] } })])).A;
    expect(terzes(3)).toContain('terzVolley');
    expect(terzes(2)).not.toContain('terzVolley');
    // Три терца в разных сдачах — не залп.
    expect(achievements(finished({ A: 400, B: 300 }, withCombos(3, 'terz', 1))).A).not.toContain('terzVolley');
  });

  it('«Не без слова» — 200 очков «за слово» и больше за партию', () => {
    expect(WORD_POINTS_MIN).toBe(200);
    // 4 полтины = 200; 3 полтины + 2 терца = 190.
    expect(achievements(finished({ A: 0, B: 300 }, withCombos(4, 'fifty', 2))).A).toContain('wordy');
    const short = [...withCombos(3, 'fifty', 2), all({ combos: { A: ['terz', 'terz'], B: [] } })];
    expect(achievements(finished({ A: 0, B: 300 }, short)).A).not.toContain('wordy');
  });

  it('«Говорун» — 4 сдачи подряд что-то «за слово»', () => {
    expect(TALKER_HANDS).toBe(4);
    const said = () => all({ bella: 'A' });
    expect(achievements(finished({ A: 200, B: 300 }, [said(), said(), said(), said(), all()])).A).toContain('talker');
    expect(achievements(finished({ A: 200, B: 300 }, [said(), said(), said(), all(), said()])).A).not.toContain('talker');
  });

  it('«Висельник» — пара забрала висяк', () => {
    // Свой висяк: «Мы» в висяке, следующую сыграли.
    const own = achievements(finished({ A: 900, B: 300 }, [hands.hanging(), all()]));
    expect(own.A).toContain('hangman');
    expect(own.B).not.toContain('hangman');
    // «Мы» в висяке, потом бэйт — висяк ушёл «Вы».
    const lost = achievements(finished({ A: 300, B: 800 }, [hands.hanging(), hands.bait()]));
    expect(lost.B).toContain('hangman');
    expect(lost.A).not.toContain('hangman');
  });

  it('«Марафон» — 20 сдач и больше, обеим парам', () => {
    expect(MARATHON_HANDS).toBe(20);
    // 82 : 80 за сдачу; до 3001 — с начального счёта, чтобы победа пришлась ровно на нужную сдачу.
    const long = (n: number) =>
      achievements(finished({ A: 3001 - 82 * n, B: 0 }, Array.from({ length: n }, () => hands.made({ cardsA: 82 })), { rules: rulesWith({ target: 3001 }) }));
    expect(long(20).A).toContain('marathon');
    expect(long(20).B).toContain('marathon');
    expect(long(19).A).not.toContain('marathon');
    expect(long(19).B).not.toContain('marathon');
    // Пересдачи — не сдачи.
    const redeals = [...Array.from({ length: 19 }, () => hands.made({ cardsA: 82 })), hands.penalty({ penalty: { team: 'B', points: 10, withScore: false } })];
    expect(achievements(finished({ A: 3001 - 82 * 19, B: 0 }, redeals.reverse(), { rules: rulesWith({ target: 3001 }) })).A).not.toContain('marathon');
  });

  it('«Два болта подряд» — мягкая: бэйт две сдачи подряд', () => {
    expect(BOLTS_IN_ROW).toBe(2);
    expect(achievements(finished({ A: 700, B: 300 }, [theirBait(), theirBait()])).B).toEqual(['twoBolts']);
    expect(achievements(finished({ A: 600, B: 300 }, [theirBait(), all(), theirBait()])).B).toEqual([]);
    expect(ACHIEVEMENTS.find((a) => a.id === 'twoBolts')!.tone).toBe('soft');
  });

  it('«Три болта» — пара дошла до штрафа за бэйты', () => {
    expect(achievements(finished({ A: 600, B: 700 }, [theirBait(), theirBait(), theirBait()])).B).toEqual(['twoBolts', 'threeBolts']);
    expect(achievements(finished({ A: 700, B: 700 }, [theirBait(), all(), theirBait()])).B).toEqual([]);
    // Штраф со 2-го бэйта — хватает двух.
    const rules = rulesWith({ baitPenaltyFrom: 2 });
    expect(achievements(finished({ A: 700, B: 700 }, [theirBait(), all(), theirBait()], { rules })).B).toEqual(['threeBolts']);
  });

  it('несколько ачивок идут в порядке списка: сильные раньше, мягкие в конце', () => {
    const order = ACHIEVEMENTS.map((a) => a.id);
    const got = achievements(finished({ A: 300, B: 0 }, [hands.ski(), hands.ski(), all(), all(), all()])).A;
    expect(got).toEqual(['dry', 'noBaits', 'wave', 'trumpAce', 'skiInstructor']);
    expect([...got].sort((a, b) => order.indexOf(a) - order.indexOf(b))).toEqual(got);
    // Мягкие — в самом конце списка.
    const soft = ACHIEVEMENTS.map((a) => ('tone' in a && a.tone === 'soft' ? 1 : 0) as number);
    expect(soft).toEqual([...soft].sort((a, b) => a - b));
    expect(order.slice(-2)).toEqual(['twoBolts', 'threeBolts']);
    expect(order.slice(0, 3)).toEqual(['dry', 'mars', 'unstoppable']);
  });

  it('у каждой ачивки свой id, название и описание', () => {
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(ACHIEVEMENTS.length);
    for (const a of ACHIEVEMENTS) expect(a.title && a.description).toBeTruthy();
  });

  it('названия и описания переведены на украинский; условия — тоже (с числами из констант)', () => {
    for (const a of ACHIEVEMENTS) expect([UK[a.title], UK[a.description]].every(Boolean), a.id).toBe(true);
    setLang('uk');
    try {
      for (const a of ACHIEVEMENTS) expect(t(a.condition), a.id).not.toBe(a.condition);
    } finally {
      setLang('ru');
    }
  });
});

describe('«Неудержимые» — ачивка серии', () => {
  const named = (a: string, b: string) => ({ A: { name: a, players: ['', ''] as [string, string] }, B: { name: b, players: ['', ''] as [string, string] } });
  /** Партия серии: побеждает пара «Мы» или «Вы»; swap — пары сели наоборот. */
  const game = (id: string, winner: 'Мы' | 'Вы' | null, swap = false) => {
    const teams = swap ? named('Вы', 'Мы') : named('Мы', 'Вы');
    const side = winner === null ? null : (teams.A.name === winner ? 'A' : 'B');
    const hand = side === 'B' ? hands.made({ playing: 'B', cardsA: 0 }) : all();
    return finished({ A: side === 'A' ? 900 : 0, B: side === 'B' ? 900 : 0 }, winner === null ? [] : [hand], { id, teams, finishedAt: winner === null ? null : 1 });
  };

  it('третья победа подряд — значок за эту партию; без серии — нет', () => {
    expect(UNSTOPPABLE_WINS).toBe(3);
    const s = [game('g1', 'Мы'), game('g2', 'Мы'), game('g3', 'Мы')];
    expect(achievements(s[2]!, s).A).toContain('unstoppable');
    expect(achievements(s[2]!, s).B).not.toContain('unstoppable');
    expect(achievements(s[1]!, s).A).not.toContain('unstoppable');
    expect(achievements(s[2]!).A).not.toContain('unstoppable');
  });

  it('прерванная серия — нет; четвёртая подряд значок не повторяет', () => {
    const broken = [game('g1', 'Мы'), game('g2', 'Вы'), game('g3', 'Мы'), game('g4', 'Мы')];
    expect(achievements(broken[3]!, broken).A).not.toContain('unstoppable');
    const four = [game('g1', 'Мы'), game('g2', 'Мы'), game('g3', 'Мы'), game('g4', 'Мы')];
    expect(achievements(four[3]!, four).A).not.toContain('unstoppable');
  });

  it('пары — по названию: пересели на другие стороны — победы всё равно их; незаконченная партия серию не прерывает', () => {
    const s = [game('g1', 'Мы'), game('g2', 'Мы', true), game('g0', null), game('g3', 'Мы')];
    expect(achievements(s[3]!, s).A).toContain('unstoppable');
    const swapped = [game('g1', 'Мы'), game('g2', 'Мы'), game('g3', 'Мы', true)];
    expect(achievements(swapped[2]!, swapped).B).toContain('unstoppable');
  });
});
