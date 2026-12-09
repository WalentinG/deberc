import { describe, expect, it } from 'vitest';
import { RULE_PRESETS } from './rules';
import { computeMatch, decideWinner, pointsNeeded, scoreHand, suspectedSki, validateHand } from './scoring';
import type { Hand, HandInput, TeamId } from './types';

const klabor = RULE_PRESETS[0]!.rules; // 1001, бэйт с 3-го −100, лыжа −100

const input = (over: Partial<HandInput> = {}): HandInput => ({
  playing: 'A',
  cardsA: 100,
  combos: { A: [], B: [] },
  bella: null,
  ski: null,
  ...over,
});

let seq = 0;
const hand = (over: Partial<HandInput> = {}): Hand => ({ id: String(++seq), input: input(over), createdAt: 0 });

describe('scoreHand', () => {
  it('обычная сдача: играющие набрали больше', () => {
    const r = scoreHand(input({ cardsA: 100 }), klabor);
    expect(r.outcome).toBe('made');
    expect(r.gameNumber).toBe(162);
    expect(r.scored).toEqual({ A: 100, B: 62 });
  });

  it('комбинации и белла увеличивают номер игры', () => {
    const r = scoreHand(input({ cardsA: 90, combos: { A: ['terz'], B: ['fifty'] }, bella: 'A' }), klabor);
    expect(r.gameNumber).toBe(162 + 20 + 50 + 20);
    expect(r.raw).toEqual({ A: 90 + 20 + 20, B: 72 + 50 });
    expect(r.outcome).toBe('made');
  });

  it('бэйт: всё уходит соперникам', () => {
    const r = scoreHand(input({ playing: 'A', cardsA: 56 }), klabor);
    expect(r.outcome).toBe('bait');
    expect(r.scored).toEqual({ A: 0, B: 162 });
  });

  it('висяк: соперники пишут своё, очки играющих зависают', () => {
    const r = scoreHand(input({ playing: 'B', cardsA: 81 }), klabor);
    expect(r.outcome).toBe('hanging');
    expect(r.scored).toEqual({ A: 81, B: 0 });
    expect(r.hangingOut).toEqual({ team: 'B', points: 81 });
  });

  it('висячие очки достаются команде, если она выиграла следующую сдачу', () => {
    const r = scoreHand(input({ playing: 'B', cardsA: 60 }), klabor, { team: 'B', points: 81 });
    expect(r.scored).toEqual({ A: 60, B: 102 + 81 });
  });

  it('висячие очки уходят сопернику при бэйте', () => {
    const r = scoreHand(input({ playing: 'B', cardsA: 100 }), klabor, { team: 'B', points: 81 });
    expect(r.outcome).toBe('bait');
    expect(r.scored).toEqual({ A: 162 + 81, B: 0 });
  });

  it('висяк у соперников, играющие получили бэйт — играющим всё равно 0', () => {
    const r = scoreHand(input({ playing: 'A', cardsA: 50 }), klabor, { team: 'B', points: 81 });
    expect(r.outcome).toBe('bait');
    expect(r.scored).toEqual({ A: 0, B: 162 + 81 });
  });

  it('лыжа: 0 в картах, комбинации не засчитываются, штраф', () => {
    const r = scoreHand(input({ playing: 'A', ski: 'B', combos: { A: [], B: ['terz'] } }), klabor);
    expect(r.raw).toEqual({ A: 162, B: 0 });
    expect(r.penalties).toEqual({ A: 0, B: 100 });
  });
});

describe('computeMatch', () => {
  it('нарастающий итог', () => {
    const s = computeMatch({ rules: klabor, hands: [hand({ cardsA: 100 }), hand({ playing: 'B', cardsA: 40 })] });
    expect(s.totals).toEqual({ A: 140, B: 184 });
    expect(s.rows.map((r) => r.totals)).toEqual([
      { A: 100, B: 62 },
      { A: 140, B: 184 },
    ]);
  });

  it('третий бэйт — минус 100, четвёртый — ещё минус 100', () => {
    const bait = () => hand({ playing: 'A', cardsA: 50 });
    const s = computeMatch({ rules: klabor, hands: [bait(), bait(), bait(), bait()] });
    expect(s.baits.A).toBe(4);
    expect(s.rows.map((r) => r.baitNo)).toEqual([1, 2, 3, 4]);
    // Штраф за бэйт — в строке той сдачи, где он начислен (для графика итогов).
    expect(s.rows.map((r) => r.baitPenalty)).toEqual([0, 0, 100, 100]);
    expect(s.totals.A).toBe(-200);
    expect(s.totals.B).toBe(162 * 4);
  });

  it('ровно 1000 — ничего не сгорает', () => {
    // 5 × 162 = 810, затем 190 (90 в картах + сотня) — ровно 1000
    const hands = [
      ...Array.from({ length: 5 }, () => hand({ cardsA: 162 })),
      hand({ cardsA: 90, combos: { A: ['hundred'], B: [] } }),
    ];
    const s = computeMatch({ rules: klabor, hands });
    expect(s.totals.A).toBe(1000);
  });

  it('победитель — кто первым дошёл до цели', () => {
    const t = (A: number, B: number): Record<TeamId, number> => ({ A, B });
    expect(decideWinner(t(1001, 500), 1001)).toBe('A');
    expect(decideWinner(t(1010, 1020), 1001)).toBe('B');
    expect(decideWinner(t(1010, 1010), 1001)).toBeNull();
    expect(decideWinner(t(900, 1000), 1001)).toBeNull();
  });
});

describe('особые сдачи', () => {
  it('«Бэйт» без подсчёта: соперникам вся игра, бэйт засчитан', () => {
    const r = scoreHand(input({ playing: 'A', forcedBait: true, combos: { A: ['terz'], B: [] } }), klabor);
    expect(r.outcome).toBe('bait');
    expect(r.scored).toEqual({ A: 0, B: 182 });
    const s = computeMatch({ rules: klabor, hands: [hand({ forcedBait: true })] });
    expect(s.baits.A).toBe(1);
  });

  it('бэйт + лыжа у получивших бэйт: вся игра соперникам, штраф за лыжу, бэйт засчитан', () => {
    const i = input({ playing: 'A', forcedBait: true, ski: 'A', combos: { A: ['terz'], B: [] }, bella: 'B' });
    expect(validateHand(i, klabor)).toEqual([]);
    const r = scoreHand(i, klabor);
    expect(r.outcome).toBe('bait');
    // терц у команды с лыжей не засчитывается: игра 162 + белла 20
    expect(r.gameNumber).toBe(182);
    expect(r.scored).toEqual({ A: 0, B: 182 });
    expect(r.penalties).toEqual({ A: 100, B: 0 });
    expect(computeMatch({ rules: klabor, hands: [hand({ playing: 'A', forcedBait: true, ski: 'A' })] }).baits.A).toBe(1);
  });

  it('при бэйте лыжа у соперников — ошибка', () => {
    expect(validateHand(input({ playing: 'A', forcedBait: true, ski: 'B' }), klabor)).toContain(
      'При бэйте лыжа может быть только у получивших бэйт',
    );
  });

  it('наследие — старая сдача с досрочным закрытием: закрывшим их очки, соперникам ничего', () => {
    const r = scoreHand(input({ closing: { team: 'B', cards: 40 }, combos: { A: [], B: ['terz'] } }), klabor);
    expect(r.outcome).toBe('closed');
    expect(r.scored).toEqual({ A: 0, B: 60 });
  });

  it('штраф без сдачи: только минус, висяк ждёт', () => {
    const r = scoreHand(input({ penalty: { team: 'A', points: 100, withScore: false } }), klabor, { team: 'B', points: 81 });
    expect(r.outcome).toBe('penalty');
    expect(r.scored).toEqual({ A: 0, B: 0 });
    expect(r.penalties).toEqual({ A: 100, B: 0 });
    expect(r.hangingOut).toEqual({ team: 'B', points: 81 });
  });

  it('штраф без сдачи: отмеченная лыжа не учитывается — сдачи не было', () => {
    const redeal = input({ ski: 'B', penalty: { team: 'A', points: 100, withScore: false } });
    expect(validateHand(redeal, klabor)).toEqual([]);
    const r = scoreHand(redeal, klabor);
    expect(r.outcome).toBe('penalty');
    expect(r.penalties).toEqual({ A: 100, B: 0 });
    expect(computeMatch({ rules: klabor, hands: [hand({ ski: 'A', penalty: { team: 'A', points: 100, withScore: false } })] }).totals).toEqual({ A: -100, B: 0 });
  });

  it('штраф вместе со сдачей: лыжа считается как обычно', () => {
    const r = scoreHand(input({ ski: 'B', penalty: { team: 'B', points: 50, withScore: true } }), { ...klabor, penaltyWithScore: true });
    expect(r.outcome).toBe('made');
    expect(r.penalties).toEqual({ A: 0, B: 150 });
  });

  it('штраф вместе со сдачей', () => {
    const r = scoreHand(input({ cardsA: 100, penalty: { team: 'B', points: 100, withScore: true } }), klabor);
    expect(r.outcome).toBe('made');
    expect(r.scored).toEqual({ A: 100, B: 62 });
    expect(r.penalties.B).toBe(100);
  });

  it('валидация: штраф со сдачей — только если разрешён правилами', () => {
    const i = input({ penalty: { team: 'B', points: 100, withScore: true } });
    expect(validateHand(i, klabor)).toContain('Штраф вместе со сдачей выключен в правилах');
    expect(validateHand(i, { ...klabor, penaltyWithScore: true })).toEqual([]);
  });

  it('валидация: комбинации обеим командам нельзя', () => {
    expect(validateHand(input({ combos: { A: ['terz'], B: ['terz'] } }), klabor)).toContain(
      'Комбинации засчитываются только одной команде',
    );
  });
});

describe('suspectedSki', () => {
  it('все 162 в картах у одной команды — предлагаем лыжу другой', () => {
    expect(suspectedSki(input({ cardsA: 162 }))).toBe('B');
    expect(suspectedSki(input({ cardsA: 0 }))).toBe('A');
  });
  it('обычная сдача, отмеченная лыжа, бэйт, старое досрочное закрытие, штраф — не спрашиваем', () => {
    expect(suspectedSki(input({ cardsA: 100 }))).toBeNull();
    expect(suspectedSki(input({ cardsA: 0, ski: 'A' }))).toBeNull();
    expect(suspectedSki(input({ cardsA: 0, forcedBait: true }))).toBeNull();
    expect(suspectedSki(input({ cardsA: 0, closing: { team: 'A', cards: 100 } }))).toBeNull();
    expect(suspectedSki(input({ cardsA: 0, penalty: { team: 'A', points: 100, withScore: false } }))).toBeNull();
    expect(suspectedSki(input({ cardsA: 0, penalty: { team: 'A', points: 100, withScore: true } }))).toBe('A');
  });
});

describe('computeMatch с начальным счётом', () => {
  it('сдачи прибавляются к начальному счёту, победа считается от него', () => {
    const start = { A: 900, B: 400 };
    const s0 = computeMatch({ rules: klabor, hands: [], start });
    expect(s0.totals).toEqual(start);
    expect(s0.winner).toBeNull();
    const s1 = computeMatch({ rules: klabor, hands: [hand({ cardsA: 120 })], start });
    expect(s1.totals).toEqual({ A: 1020, B: 442 });
    expect(s1.winner).toBe('A');
    expect(s1.start).toEqual(start);
  });
});

describe('«сколько надо» до победы', () => {
  const totals = (A: number, B: number) => ({ A, B });

  it('цель минус счёт: до 1001 при 757 надо 244', () => {
    expect(pointsNeeded({ totals: totals(757, 400), winner: null }, 1001)).toEqual({ A: 244, B: 601 });
  });

  it('пустая партия — надо всю цель', () => {
    expect(pointsNeeded(computeMatch({ hands: [], rules: klabor }), 501)).toEqual({ A: 501, B: 501 });
  });

  it('счёт в минусе после штрафов — надо больше цели', () => {
    expect(pointsNeeded({ totals: totals(-100, 162), winner: null }, 1001)).toEqual({ A: 1101, B: 839 });
  });

  it('начальный счёт учитывается так же, как в счёте', () => {
    const state = computeMatch({ hands: [], rules: klabor, start: { A: 900, B: 400 } });
    expect(pointsNeeded(state, 1001)).toEqual({ A: 101, B: 601 });
  });

  it('висячие очки ничьи, пока не разыграны: в «надо» не входят', () => {
    const hanging = hand({ cardsA: 81 });
    const state = computeMatch({ hands: [hanging], rules: klabor });
    expect(state.hanging).toEqual({ team: 'A', points: 81 });
    expect(pointsNeeded(state, 1001)).toEqual({ A: 1001 - state.totals.A, B: 1001 - state.totals.B });
    expect(pointsNeeded(state, 1001)).toEqual({ A: 1001, B: 920 });
  });

  it('обе пары за целью поровну — победителя нет, меньше нуля не бывает', () => {
    expect(pointsNeeded({ totals: totals(1010, 1010), winner: null }, 1001)).toEqual({ A: 0, B: 0 });
  });

  it('есть победитель — никому ничего не надо', () => {
    expect(pointsNeeded({ totals: totals(1020, 442), winner: 'A' }, 1001)).toBeNull();
  });
});
