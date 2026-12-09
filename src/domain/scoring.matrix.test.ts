import { describe, expect, it } from 'vitest';
import { hand, hands, input, int, klabor, pick, rng, rulesWith } from '../test/builders';
import { gameNumberOf } from './combos';
import { RULE_PRESETS } from './rules';
import { closingShortfall, complementCards, computeMatch, combosPoints, decideWinner, scoreHand, validateHand } from './scoring';
import { BASE_GAME_POINTS, type CombinationKind, type Hand, type HandInput, type Hanging, type Rules, type TeamId } from './types';

// Табличные тесты подсчёта: одно и то же правило проверяется на всех сочетаниях настроек.
// Новая настройка в Rules → добавь её значения в RULE_MATRIX (см. docs/TESTING.md).

const TEAMS = ['A', 'B'] as const;
const other = (t: TeamId): TeamId => (t === 'A' ? 'B' : 'A');

/** Все сочетания «числовых» правил: цель × с какого бэйта штраф × штраф за бэйт × штраф за лыжу. */
const RULE_MATRIX: Rules[] = [301, 501, 1001].flatMap((target) =>
  [1, 2, 3, 4].flatMap((baitPenaltyFrom) =>
    [0, 50, 100].flatMap((baitPenalty) =>
      [0, 50, 100].map((skiPenalty) => rulesWith({ target, baitPenaltyFrom, baitPenalty, skiPenalty })),
    ),
  ),
);
const label = (r: Rules) => `до ${r.target}, бэйт с ${r.baitPenaltyFrom}-го −${r.baitPenalty}, лыжа −${r.skiPenalty}`;

describe('исход сдачи по очкам играющих (таблица)', () => {
  // cardsA — очки A в картах; играют A.
  it.each([
    { cardsA: 162, outcome: 'made', scored: { A: 162, B: 0 } },
    { cardsA: 82, outcome: 'made', scored: { A: 82, B: 80 } },
    { cardsA: 81, outcome: 'hanging', scored: { A: 0, B: 81 } },
    { cardsA: 80, outcome: 'bait', scored: { A: 0, B: 162 } },
    { cardsA: 0, outcome: 'bait', scored: { A: 0, B: 162 } },
  ] as const)('у играющих $cardsA → $outcome', ({ cardsA, outcome, scored }) => {
    for (const playing of TEAMS) {
      // Зеркалим на команду B: её карты = 162 − cardsA команды A.
      const r = scoreHand(input({ playing, cardsA: playing === 'A' ? cardsA : complementCards(cardsA) }), klabor);
      expect(r.outcome).toBe(outcome);
      expect(r.scored[playing]).toBe(scored.A);
      expect(r.scored[other(playing)]).toBe(scored.B);
    }
  });

  it.each([
    // «за слово» сдвигает границу: у A 71 + терц = 91, у B 91 — висяк.
    { name: 'терц играющих даёт висяк', over: { cardsA: 71, combos: { A: ['terz'], B: [] } }, outcome: 'hanging', game: 182 },
    { name: 'белла соперника делает бэйт', over: { cardsA: 90, bella: 'B' }, outcome: 'bait', game: 182 },
    { name: 'полтина соперника делает бэйт', over: { cardsA: 100, combos: { A: [], B: ['fifty'] } }, outcome: 'bait', game: 212 },
    { name: 'сотня играющих спасает', over: { cardsA: 40, combos: { A: ['hundred'], B: [] } }, outcome: 'made', game: 262 },
    { name: '4 терца + белла', over: { cardsA: 10, combos: { A: ['terz', 'terz', 'terz', 'terz'], B: [] }, bella: 'A' }, outcome: 'bait', game: 262 },
  ] as { name: string; over: Partial<HandInput>; outcome: string; game: number }[])('$name', ({ over, outcome, game }) => {
    const r = scoreHand(input(over), rulesWith({ hundred: true }));
    expect(r.outcome).toBe(outcome);
    expect(r.gameNumber).toBe(game);
  });
});

/** Прогоняет проверку по всей матрице правил; при падении в сообщении видно, на каких правилах. */
function forEachRules(check: (rules: Rules, name: string) => void) {
  for (const rules of RULE_MATRIX) check(rules, label(rules));
}

describe(`матрица правил (${RULE_MATRIX.length} сочетаний)`, () => {
  it('бэйты: штраф начиная с N-го и за каждый следующий', () => forEachRules((rules, name) => {
    const count = 6;
    const s = computeMatch({ rules, hands: Array.from({ length: count }, () => hand(hands.bait())) });
    expect(s.baits, name).toEqual({ A: count, B: 0 });
    expect(s.rows.map((r) => r.baitNo)).toEqual([1, 2, 3, 4, 5, 6]);
    s.rows.forEach((row, i) => {
      const fined = i + 1 >= rules.baitPenaltyFrom;
      expect(row.result.penalties.A).toBe(fined ? rules.baitPenalty : 0);
      expect(row.result.scored).toEqual({ A: 0, B: 162 });
    });
    const finedBaits = Math.max(0, count - rules.baitPenaltyFrom + 1);
    expect(s.totals.A, name).toBe(0 - rules.baitPenalty * finedBaits);
    expect(s.totals.B).toBe(162 * count);
  }));

  it('бэйты считаются по командам отдельно и не обязательно подряд', () => forEachRules((rules, name) => {
    const s = computeMatch({
      rules,
      hands: [hands.bait(), hands.made(), hands.bait({ playing: 'B', cardsA: 100 }), hands.forcedBait(), hands.bait()].map((h) => hand(h)),
    });
    expect(s.baits, name).toEqual({ A: 3, B: 1 });
    expect(s.rows.map((r) => r.baitNo)).toEqual([1, null, 1, 2, 3]);
  }));

  it('лыжа: штраф из правил, комбинации лыжи не считаются', () => forEachRules((rules, name) => {
    for (const ski of TEAMS) {
      const r = scoreHand(input({ playing: other(ski), ski, combos: { A: [], B: [] } }), rules);
      expect(r.outcome).toBe('made');
      expect(r.penalties[ski], name).toBe(rules.skiPenalty);
      expect(r.penalties[other(ski)]).toBe(0);
      expect(r.scored[other(ski)]).toBe(162);
      expect(r.scored[ski]).toBe(0);
    }
  }));

  it('лыжа у играющих — это бэйт и штраф за лыжу сразу', () => forEachRules((rules, name) => {
    const s = computeMatch({ rules, hands: [hand({ playing: 'A', ski: 'A' })] });
    const fine = rules.skiPenalty + (rules.baitPenaltyFrom <= 1 ? rules.baitPenalty : 0);
    expect(s.rows[0]!.result.outcome).toBe('bait');
    expect(s.totals, name).toEqual({ A: 0 - fine, B: 162 });
  }));

  it('победитель появляется, когда кто-то дошёл до цели', () => forEachRules((rules, name) => {
    const list: Hand[] = [];
    let s = computeMatch({ rules, hands: list });
    while (s.winner === null) {
      expect(Math.max(s.totals.A, s.totals.B)).toBeLessThan(rules.target);
      list.push(hand({ cardsA: 162 }));
      s = computeMatch({ rules, hands: list });
    }
    expect(s.winner).toBe('A');
    expect(list.length, name).toBe(Math.ceil(rules.target / 162));
  }));
});

describe('«Бэйт» кнопкой (forcedBait)', () => {
  it.each([
    { name: 'без комбинаций', over: {}, toOpponent: 162 },
    { name: 'терц у играющих тоже уходит', over: { combos: { A: ['terz'], B: [] } }, toOpponent: 182 },
    { name: 'полтина и белла соперника', over: { combos: { A: [], B: ['fifty'] }, bella: 'B' }, toOpponent: 232 },
    { name: 'cardsA игнорируется', over: { cardsA: 162 }, toOpponent: 162 },
  ] as { name: string; over: Partial<HandInput>; toOpponent: number }[])('$name', ({ over, toOpponent }) => {
    for (const playing of TEAMS) {
      const combos = over.combos ?? { A: [], B: [] };
      const mirrored: Partial<HandInput> =
        playing === 'A' ? over : { ...over, combos: { A: combos.B, B: combos.A }, bella: over.bella ? other(over.bella) : null };
      const r = scoreHand(input({ ...mirrored, playing, forcedBait: true }), klabor);
      expect(r.outcome).toBe('bait');
      expect(r.scored[playing]).toBe(0);
      expect(r.scored[other(playing)]).toBe(toOpponent);
    }
  });
});

describe('«Бэйт» кнопкой + лыжа', () => {
  it('лыжа у получивших бэйт: штраф за лыжу из правил, их комбинации не считаются, бэйт засчитан (вся матрица правил)', () =>
    forEachRules((rules, name) => {
      for (const playing of TEAMS) {
        const o = other(playing);
        const combos = { A: [] as CombinationKind[], B: [] as CombinationKind[] };
        combos[playing] = ['terz', 'fifty'];
        const hin = input({ playing, forcedBait: true, ski: playing, combos, bella: o });
        expect(validateHand(hin, rules), name).toEqual([]);
        const s = computeMatch({ rules, hands: [hand(hin)] });
        const row = s.rows[0]!;
        expect(row.result.outcome, name).toBe('bait');
        expect(row.result.gameNumber, name).toBe(182);
        expect(row.result.scored[o], name).toBe(182);
        expect(row.result.scored[playing], name).toBe(0);
        expect(s.baits[playing], name).toBe(1);
        const fine = rules.skiPenalty + (rules.baitPenaltyFrom <= 1 ? rules.baitPenalty : 0);
        expect(s.totals[playing], name).toBe(0 - fine);
      }
    }));

  it.each([
    { playing: 'A', ski: 'A', ok: true },
    { playing: 'B', ski: 'B', ok: true },
    { playing: 'A', ski: 'B', ok: false },
    { playing: 'B', ski: 'A', ok: false },
    { playing: 'A', ski: null, ok: true },
  ] as const)('играли $playing, лыжа у $ski → допустимо: $ok', ({ playing, ski, ok }) => {
    const errors = validateHand(input({ playing, forcedBait: true, ski }), klabor);
    expect(errors).toEqual(ok ? [] : ['При бэйте лыжа может быть только у получивших бэйт']);
  });

  it('при «Партия!» лыжи не бывает', () => {
    for (const ski of TEAMS) {
      expect(validateHand(input({ closing: { team: 'A', cards: 40 }, ski }), klabor)).toEqual(['При «Партия!» лыжи не бывает']);
    }
  });
});

describe('«Партия!» (closing)', () => {
  it('закрывшим — карты + за слово, соперникам 0, даже если закрыли не играющие', () => {
    for (const playing of TEAMS) {
      for (const team of TEAMS) {
        const r = scoreHand(
          input({ playing, closing: { team, cards: 30 }, combos: { A: team === 'A' ? ['fifty'] : [], B: team === 'B' ? ['fifty'] : [] }, bella: team }),
          klabor,
        );
        expect(r.outcome).toBe('closed');
        expect(r.scored[team]).toBe(30 + 50 + 20);
        expect(r.scored[other(team)]).toBe(0);
        expect(r.hangingOut).toBeNull();
      }
    }
  });

  it('свой висяк закрывшие забирают, чужой сгорает', () => {
    const closing = input({ closing: { team: 'A', cards: 40 } });
    expect(scoreHand(closing, klabor, { team: 'A', points: 81 }).scored).toEqual({ A: 121, B: 0 });
    expect(scoreHand(closing, klabor, { team: 'B', points: 81 }).scored).toEqual({ A: 40, B: 0 });
  });

  it.each([
    { total: 1001, target: 1001, short: 0 },
    { total: 1200, target: 1001, short: 0 },
    { total: 1000, target: 1001, short: 1 },
    { total: 0, target: 501, short: 501 },
    { total: -100, target: 301, short: 401 },
  ])('closingShortfall($total, $target) = $short', ({ total, target, short }) => {
    expect(closingShortfall(total, target)).toBe(short);
  });

  it('в партии: закрытие с достаточным счётом даёт победителя', () => {
    const s = computeMatch({
      rules: rulesWith({ target: 301 }),
      hands: [hand({ cardsA: 162 }), hand({ cardsA: 100 }), hand({ closing: { team: 'A', cards: 39 } })],
    });
    expect(s.totals).toEqual({ A: 301, B: 62 });
    expect(s.winner).toBe('A');
    expect(closingShortfall(s.totals.A, 301)).toBe(0);
  });

  it('выключено в правилах — ошибка валидации', () => {
    const closing = input({ closing: { team: 'A', cards: 40 } });
    expect(validateHand(closing, klabor)).toEqual([]);
    expect(validateHand(closing, rulesWith({ allowClosing: true }))).toEqual([]);
    expect(validateHand(closing, rulesWith({ allowClosing: false }))).toEqual(['Досрочное закрытие выключено в правилах']);
  });

  it.each([-1, 163, 1.5])('очки в картах %s вне 0…162 — ошибка', (cards) => {
    expect(validateHand(input({ closing: { team: 'A', cards } }), klabor)).toEqual(['Очки в картах — от 0 до 162']);
  });
});

describe('штраф (penalty)', () => {
  it.each([50, 100, 150, 1000])('только штраф −%i: очки не пишутся, бэйт не считается', (points) => {
    for (const team of TEAMS) {
      // cardsA: 0 при playing A выглядел бы бэйтом — но сдача не записывается.
      const s = computeMatch({ rules: klabor, hands: [hand({ cardsA: 0, penalty: { team, points, withScore: false } })] });
      expect(s.rows[0]!.result.outcome).toBe('penalty');
      expect(s.rows[0]!.baitNo).toBeNull();
      expect(s.baits).toEqual({ A: 0, B: 0 });
      expect(s.totals[team]).toBe(-points);
      expect(s.totals[other(team)]).toBe(0);
    }
  });

  it('штраф + сдача: сдача считается как обычно (в т.ч. бэйт), штраф сверху', () => {
    const rules = rulesWith({ penaltyWithScore: true, baitPenaltyFrom: 1 });
    const s = computeMatch({ rules, hands: [hand({ cardsA: 50, penalty: { team: 'A', points: 150, withScore: true } })] });
    expect(s.rows[0]!.result.outcome).toBe('bait');
    expect(s.rows[0]!.result.penalties).toEqual({ A: 150 + 100, B: 0 });
    expect(s.totals).toEqual({ A: -250, B: 162 });
  });

  it.each([
    { rules: {}, withScore: false, errors: [] },
    { rules: {}, withScore: true, errors: ['Штраф вместе со сдачей выключен в правилах'] },
    { rules: { penaltyWithScore: false }, withScore: true, errors: ['Штраф вместе со сдачей выключен в правилах'] },
    { rules: { penaltyWithScore: true }, withScore: true, errors: [] },
    { rules: { penaltyWithScore: true }, withScore: false, errors: [] },
  ])('валидация: правила $rules, withScore=$withScore', ({ rules, withScore, errors }) => {
    expect(validateHand(input({ penalty: { team: 'B', points: 100, withScore } }), rulesWith(rules))).toEqual(errors);
  });

  it.each([0, -50, 12.5])('размер штрафа %s — ошибка', (points) => {
    expect(validateHand(input({ penalty: { team: 'A', points, withScore: false } }), klabor)).toEqual(['Штраф — больше нуля']);
  });

  it('только штраф: очки сдачи не проверяются', () => {
    expect(validateHand(input({ cardsA: 999, penalty: { team: 'A', points: 100, withScore: false } }), klabor)).toEqual([]);
  });
});

describe('validateHand: очки и режимы', () => {
  it.each([0, 1, 81, 162])('cardsA=%i допустимо', (cardsA) => {
    expect(validateHand(input({ cardsA }), klabor)).toEqual([]);
  });

  it.each([-1, 163, 80.5, Number.NaN])('cardsA=%s — ошибка с диапазоном итога играющих', (cardsA) => {
    expect(validateHand(input({ cardsA }), klabor)).toEqual(['Очки — от 0 до 162']);
    expect(validateHand(input({ cardsA, combos: { A: ['terz'], B: [] }, bella: 'A' }), klabor)).toEqual(['Очки — от 40 до 202']);
  });

  it('лыжа и «Бэйт» кнопкой: cardsA не проверяется', () => {
    expect(validateHand(input({ cardsA: 999, ski: 'B' }), klabor)).toEqual([]);
    expect(validateHand(input({ cardsA: 999, forcedBait: true }), klabor)).toEqual([]);
  });

  it.each([
    { name: 'бэйт + партия', over: { forcedBait: true, closing: { team: 'A', cards: 10 } } },
    { name: 'бэйт + штраф-пересдача', over: { forcedBait: true, penalty: { team: 'A', points: 100, withScore: false } } },
    { name: 'партия + штраф-пересдача', over: { closing: { team: 'A', cards: 10 }, penalty: { team: 'A', points: 100, withScore: false } } },
  ] as { name: string; over: Partial<HandInput> }[])('нельзя одновременно: $name', ({ over }) => {
    expect(validateHand(input(over), klabor)).toContain('Выберите что-то одно: бэйт, «Партия!» или штраф');
  });

  it('ошибки не повторяются', () => {
    const errors = validateHand(input({ combos: { A: ['hundred'], B: ['hundred'] } }), klabor);
    expect(new Set(errors).size).toBe(errors.length);
    expect(errors).toContain('Сотня выключена в правилах');
  });
});

describe('decideWinner (таблица)', () => {
  it.each([
    { A: 0, B: 0, target: 1001, winner: null },
    { A: 1000, B: 1000, target: 1001, winner: null },
    { A: 1001, B: 1000, target: 1001, winner: 'A' },
    { A: 1000, B: 1001, target: 1001, winner: 'B' },
    { A: 1001, B: 1001, target: 1001, winner: null },
    { A: 1100, B: 1099, target: 1001, winner: 'A' },
    { A: 501, B: -300, target: 501, winner: 'A' },
    { A: 300, B: 301, target: 301, winner: 'B' },
  ])('$A : $B до $target → $winner', ({ A, B, target, winner }) => {
    expect(decideWinner({ A, B }, target)).toBe(winner);
  });

  it('победитель фиксируется на первой сдаче, где он появился', () => {
    const rules = rulesWith({ target: 301 });
    const list = [hand({ cardsA: 162 }), hand({ cardsA: 162 }), hand({ playing: 'B', cardsA: 0 }), hand({ playing: 'B', cardsA: 0 })];
    expect(computeMatch({ rules, hands: list.slice(0, 1) }).winner).toBeNull();
    expect(computeMatch({ rules, hands: list.slice(0, 2) }).winner).toBe('A');
    // B потом набрали больше, но партию уже выиграли A.
    const s = computeMatch({ rules, hands: [...list, hand({ playing: 'B', cardsA: 0 })] });
    expect(s.totals.B).toBeGreaterThan(s.totals.A);
    expect(s.winner).toBe('A');
  });

  it('обе дошли в одной сдаче поровну — играем дальше', () => {
    // 3 сдачи по 81:81 у разных играющих невозможны без висяка, поэтому считаем напрямую через сдачи 100:62 и 62:100.
    const rules = rulesWith({ target: 324 });
    const pair = [hand({ playing: 'A', cardsA: 100 }), hand({ playing: 'B', cardsA: 62 })];
    const s = computeMatch({ rules, hands: [...pair, ...pair] });
    expect(s.totals).toEqual({ A: 324, B: 324 });
    expect(s.winner).toBeNull();
  });
});

describe('свойства подсчёта на случайных сдачах', () => {
  const KINDS: CombinationKind[] = ['terz', 'fifty', 'hundred'];
  const rules = rulesWith({ hundred: true, penaltyWithScore: true });

  /** Случайная допустимая сдача (комбинации — только одной команде, не больше 4 и не больше 2 сотен). */
  function randomInput(rand: () => number): HandInput {
    const comboTeam = pick(rand, TEAMS);
    const kinds: CombinationKind[] = [];
    for (let i = int(rand, 0, 4); i > 0; i--) {
      const k = pick(rand, KINDS);
      if (k !== 'hundred' || kinds.filter((x) => x === 'hundred').length < 2) kinds.push(k);
    }
    const base = input({
      playing: pick(rand, TEAMS),
      cardsA: pick(rand, [0, 40, 80, 81, 82, 100, 162, int(rand, 0, 162)]),
      combos: { A: comboTeam === 'A' ? kinds : [], B: comboTeam === 'B' ? kinds : [] },
      bella: pick(rand, [null, null, 'A', 'B'] as const),
    });
    const kind = int(rand, 0, 9);
    if (kind === 0) return { ...base, forcedBait: true };
    if (kind === 1) return { ...base, ski: pick(rand, TEAMS), bella: null };
    if (kind === 2) return { ...base, closing: { team: pick(rand, TEAMS), cards: int(rand, 0, 162) } };
    if (kind === 3) return { ...base, penalty: { team: pick(rand, TEAMS), points: 50 * int(rand, 1, 4), withScore: rand() < 0.5 } };
    return base;
  }

  const sum = (r: Record<TeamId, number>) => r.A + r.B;

  it('случайные сдачи проходят валидацию', () => {
    const rand = rng(1);
    for (let i = 0; i < 500; i++) expect(validateHand(randomInput(rand), rules)).toEqual([]);
  });

  it('очки не теряются: записанное + новый висяк = номер игры + пришедший висяк', () => {
    const rand = rng(2);
    for (let i = 0; i < 2000; i++) {
      const hin = randomInput(rand);
      const hangingIn: Hanging | null = rand() < 0.4 ? { team: pick(rand, TEAMS), points: int(rand, 81, 200) } : null;
      const r = scoreHand(hin, rules, hangingIn);
      const carriedIn = hangingIn?.points ?? 0;
      const carriedOut = r.hangingOut?.points ?? 0;

      expect(r.gameNumber).toBe(gameNumberOf(hin));
      expect(Math.min(r.scored.A, r.scored.B, r.penalties.A, r.penalties.B)).toBeGreaterThanOrEqual(0);
      if (r.outcome === 'penalty') {
        expect(sum(r.scored)).toBe(0);
        expect(r.hangingOut).toEqual(hangingIn);
      } else if (r.outcome === 'closed') {
        // Соперникам ничего; чужой висяк сгорает.
        expect(r.scored[other(hin.closing!.team)]).toBe(0);
        expect(r.hangingOut).toBeNull();
      } else {
        expect(sum(r.raw)).toBe(r.gameNumber);
        expect(sum(r.scored) + carriedOut).toBe(r.gameNumber + carriedIn);
        if (r.outcome === 'bait') expect(r.scored[hin.playing]).toBe(0);
        if (r.outcome === 'hanging') expect(r.hangingOut?.team).toBe(hin.playing);
        else expect(r.hangingOut).toBeNull();
      }
    }
  });

  it('партия: итоги = сумма строк, строки не зависят от будущих сдач (отмена последней = пересчёт префикса)', () => {
    const rand = rng(3);
    for (let game = 0; game < 60; game++) {
      const list = Array.from({ length: int(rand, 1, 14) }, () => hand(randomInput(rand)));
      const s = computeMatch({ rules, hands: list });

      const totals = { A: 0, B: 0 };
      s.rows.forEach((row, i) => {
        for (const t of TEAMS) totals[t] += row.result.scored[t] - row.result.penalties[t];
        expect(row.totals).toEqual(totals);
        expect(row.index).toBe(i);
        expect(row.handId).toBe(list[i]!.id);
      });
      expect(s.totals).toEqual(totals);
      expect(s.baits.A + s.baits.B).toBe(s.rows.filter((r) => r.baitNo !== null).length);

      const prefix = computeMatch({ rules, hands: list.slice(0, -1) });
      expect(s.rows.slice(0, -1)).toEqual(prefix.rows);

      const firstWin = s.rows.findIndex((r) => decideWinner(r.totals, rules.target) !== null);
      expect(s.winner).toBe(firstWin < 0 ? null : decideWinner(s.rows[firstWin]!.totals, rules.target));
    }
  });

  it('пересчёт не меняет входные данные и даёт тот же результат', () => {
    const rand = rng(4);
    const list = Array.from({ length: 12 }, () => hand(randomInput(rand)));
    const snapshot = JSON.stringify(list);
    const first = computeMatch({ rules, hands: list });
    expect(computeMatch({ rules, hands: list })).toEqual(first);
    expect(JSON.stringify(list)).toBe(snapshot);
  });
});

describe('начальный счёт (партию продолжили с бумаги)', () => {
  it.each([
    { start: undefined, expected: { A: 0, B: 0 } },
    { start: { A: 0, B: 0 }, expected: { A: 0, B: 0 } },
    { start: { A: 900, B: 400 }, expected: { A: 900, B: 400 } },
    { start: { A: -100, B: 62 }, expected: { A: -100, B: 62 } },
  ])('без сдач: счёт = началу ($start), победителя нет', ({ start, expected }) => {
    const s = computeMatch({ rules: klabor, hands: [], start });
    expect(s.totals).toEqual(expected);
    expect(s.start).toEqual(expected);
    expect(s.rows).toEqual([]);
    expect(s.winner).toBeNull();
  });

  it('900 : 400 и сдача на 120 — победа', () => {
    const s = computeMatch({ rules: klabor, start: { A: 900, B: 400 }, hands: [hand({ cardsA: 120 })] });
    expect(s.totals).toEqual({ A: 1020, B: 442 });
    expect(s.rows[0]!.totals).toEqual({ A: 1020, B: 442 });
    expect(s.winner).toBe('A');
  });

  it('начальный счёт не трогает бэйты, висяк и штрафы — они считаются только по записанным сдачам', () => {
    const s = computeMatch({ rules: klabor, start: { A: 500, B: 500 }, hands: [hands.bait(), hands.bait(), hands.bait(), hands.hanging()].map((h) => hand(h)) });
    expect(s.baits).toEqual({ A: 3, B: 0 });
    expect(s.totals).toEqual({ A: 400, B: 500 + 162 * 3 + 81 });
    expect(s.hanging).toEqual({ team: 'A', points: 81 });
  });

  it('свойство: счёт с началом = счёт без начала + начало, строка за строкой; сами данные не меняются', () => {
    const rand = rng(21);
    for (let i = 0; i < 40; i++) {
      const start = { A: 10 * int(rand, -20, 90), B: 10 * int(rand, -20, 90) };
      const frozen = { ...start };
      const list = Array.from({ length: int(rand, 0, 8) }, () => hand({ playing: pick(rand, TEAMS), cardsA: int(rand, 0, 162) }));
      // Цель далеко — чтобы победитель не мешал сравнению.
      const rules = rulesWith({ target: 100_000 });
      const plain = computeMatch({ rules, hands: list });
      const shifted = computeMatch({ rules, hands: list, start });
      expect(shifted.totals).toEqual({ A: plain.totals.A + start.A, B: plain.totals.B + start.B });
      shifted.rows.forEach((row, n) => {
        expect(row.totals).toEqual({ A: plain.rows[n]!.totals.A + start.A, B: plain.rows[n]!.totals.B + start.B });
        expect(row.result).toEqual(plain.rows[n]!.result);
      });
      expect(start).toEqual(frozen);
      expect(shifted.start).not.toBe(start);
    }
  });

  it('«Партия!»: недостача считается от счёта с началом', () => {
    const s = computeMatch({ rules: rulesWith({ target: 301 }), start: { A: 250, B: 0 }, hands: [hand({ closing: { team: 'A', cards: 51 } })] });
    expect(closingShortfall(s.totals.A, 301)).toBe(0);
    expect(s.winner).toBe('A');
  });
});

describe('пресеты правил в подсчёте', () => {
  it.each(RULE_PRESETS.map((p) => ({ id: p.id, rules: p.rules })))('$id: третий бэйт и лыжа по своим штрафам', ({ rules }) => {
    const s = computeMatch({ rules, hands: [hands.bait(), hands.bait(), hands.bait(), hands.ski()].map((h) => hand(h)) });
    expect(s.totals.A).toBe(162 - rules.baitPenalty);
    expect(s.totals.B).toBe(162 * 3 - rules.skiPenalty);
  });

  it('combosPoints и complementCards', () => {
    expect(combosPoints([])).toBe(0);
    expect(combosPoints(['terz', 'fifty', 'hundred'])).toBe(170);
    for (let a = 0; a <= BASE_GAME_POINTS; a++) expect(a + complementCards(a)).toBe(162);
  });
});
