import { describe, expect, it } from 'vitest';
import { computeMatch } from '../domain/scoring';
import type { HandInput, Rules, TeamId } from '../domain/types';
import { hands, klabor, match, rulesWith } from '../test/builders';
import { cellMarks, handPoints } from './Ledger';

// cellMarks / handPoints — «что показать в клетке записки». Сами очки считает домен (computeMatch).

/** Клетки последней сдачи партии для обеих команд. */
function lastCells(list: Partial<HandInput>[], rules: Rules = klabor) {
  const m = match(list, { rules });
  const state = computeMatch(m);
  const row = state.rows[state.rows.length - 1]!;
  const prev = state.rows[state.rows.length - 2];
  const hin = m.hands[row.index]!.input;
  const cell = (team: TeamId) => ({
    marks: cellMarks(row, team, hin).map((x) => [x.kind, x.count ?? 1, x.word ?? x.suffix ?? ''].filter((v) => v !== 1 && v !== '').join(':')),
    points: handPoints(row, prev, team, hin),
  });
  return { A: cell('A'), B: cell('B') };
}

describe('cellMarks: пометки в клетке', () => {
  it.each([
    { name: 'обычная сдача — без пометок', list: [hands.made()], A: [], B: [] },
    { name: 'бэйт — номер бэйта у играющих', list: [hands.bait()], A: ['bait:Б1'], B: [] },
    { name: 'второй бэйт — Б2', list: [hands.bait(), hands.bait()], A: ['bait:Б2'], B: [] },
    { name: 'бэйт B не помечает A', list: [hands.bait({ playing: 'B', cardsA: 100 })], A: [], B: ['bait:Б1'] },
    { name: 'комбинации с повтором', list: [hands.made({ combos: { A: ['terz', 'terz', 'fifty'], B: [] } })], A: ['terz:2', 'fifty'], B: [] },
    { name: 'сотня', list: [hands.made({ playing: 'B', cardsA: 60, combos: { A: [], B: ['hundred'] } })], A: [], B: ['hundred'] },
    { name: 'белла соперника', list: [hands.made({ bella: 'B' })], A: [], B: ['bella'] },
    { name: 'лыжа: комбинации лыжи не показываем', list: [hands.ski({ combos: { A: [], B: ['terz'] } })], A: [], B: ['ski'] },
    { name: 'наследие: старая сдача с досрочным закрытием — без пометки', list: [{ closing: { team: 'B', cards: 40 } }], A: [], B: [] },
    { name: 'штраф-пересдача', list: [hands.penalty()], A: ['penalty:пересдача'], B: [] },
    { name: 'штраф-пересдача со старой отметкой лыжи: лыжу не показываем', list: [hands.penalty({ ski: 'B' })], A: ['penalty:пересдача'], B: [] },
    { name: 'штраф + сдача — без пометки пересдачи', list: [hands.made({ penalty: { team: 'B', points: 100, withScore: true } })], A: [], B: [] },
    { name: 'висяк — без пометки (пишется вместо очков)', list: [hands.hanging()], A: [], B: [] },
  ] as { name: string; list: Partial<HandInput>[]; A: string[]; B: string[] }[])('$name', ({ list, A, B }) => {
    const cells = lastCells(list, rulesWith({ hundred: true, penaltyWithScore: true }));
    expect(cells.A.marks).toEqual(A);
    expect(cells.B.marks).toEqual(B);
  });

  it('«кто сдавал»: пометка только у сдававшей пары и только если её передали; всегда последней', () => {
    const m = match([hands.bait({ cardsA: 10, combos: { A: ['terz'], B: [] } })]);
    const row = computeMatch(m).rows[0]!;
    const hin = m.hands[0]!.input;
    const kinds = (team: TeamId, dealer?: TeamId) => cellMarks(row, team, hin, dealer).map((x) => x.kind);
    expect(kinds('A')).toEqual(['bait', 'terz']);
    expect(kinds('A', 'A')).toEqual(['bait', 'terz', 'dealer']);
    expect(kinds('A', 'B')).toEqual(['bait', 'terz']);
    expect(kinds('B', 'B')).toEqual(['dealer']);
    expect(kinds('B', 'A')).toEqual([]);
  });

  it('победа: пометка добавляется по флагу и стоит самой последней', () => {
    const m = match([hands.made({ combos: { A: ['terz'], B: [] } })]);
    const row = computeMatch(m).rows[0]!;
    const hin = m.hands[0]!.input;
    expect(cellMarks(row, 'A', hin, 'A', true).map((x) => x.kind)).toEqual(['terz', 'dealer', 'win']);
    expect(cellMarks(row, 'A', hin, undefined, true).map((x) => x.kind)).toEqual(['terz', 'win']);
    expect(cellMarks(row, 'A', hin, undefined, false).map((x) => x.kind)).toEqual(['terz']);
    expect(cellMarks(row, 'B', hin, undefined, true).map((x) => x.kind)).toEqual(['win']);
    // У проигравших — своя пометка.
    expect(cellMarks(row, 'B', hin, 'B', 'lose').map((x) => x.kind)).toEqual(['dealer', 'lose']);
    expect(cellMarks(row, 'A', hin, undefined, 'lose').map((x) => x.kind)).toEqual(['terz', 'lose']);
  });

  it('порядок: бэйт, комбинации, белла', () => {
    const cells = lastCells([hands.bait({ cardsA: 10, combos: { A: ['fifty', 'terz'], B: [] }, bella: 'A' })]);
    expect(cells.A.marks).toEqual(['bait:Б1', 'terz', 'fifty', 'bella']);
  });
});

describe('handPoints: очки за сдачу и их цвет', () => {
  it.each([
    { name: 'сыграли: зелёным у играющих', list: [hands.made()], A: ['100', '+100', 'success'], B: ['62', '+62', 'plain'] },
    { name: 'бэйт: 0 и сколько набрали в скобках', list: [hands.bait()], A: ['0 (50)', '0 (50)', 'danger'], B: ['162', '+162', 'plain'] },
    { name: 'бэйт кнопкой: просто 0', list: [hands.forcedBait()], A: ['0', '0', 'danger'], B: ['162', '+162', 'plain'] },
    { name: 'третий бэйт: прибавка −100', list: [hands.bait(), hands.bait(), hands.bait()], A: ['0 (50)', '−100', 'danger'], B: ['162', '+162', 'plain'] },
    { name: 'висяк: «вис. N» у играющих', list: [hands.hanging()], A: ['вис. 81', 'вис. 81', 'warning'], B: ['81', '+81', 'plain'] },
    { name: 'лыжа: у лыжи −100 красным', list: [hands.ski()], A: ['162', '+162', 'success'], B: ['0', '−100', 'danger'] },
    { name: 'наследие (досрочное закрытие): закрывшие зелёным, даже если не играли', list: [{ playing: 'A', closing: { team: 'B', cards: 40 } }], A: ['0', '0', 'plain'], B: ['40', '+40', 'success'] },
    { name: 'штраф-пересдача', list: [hands.penalty()], A: ['0', '−100', 'danger'], B: ['0', '0', 'plain'] },
    { name: 'штраф + сдача: прибавка с учётом штрафа', list: [hands.made({ penalty: { team: 'A', points: 50, withScore: true } })], A: ['100', '+50', 'success'], B: ['62', '+62', 'plain'] },
    { name: 'забрали висяк: прибавка с висяком', list: [hands.hanging(), hands.made()], A: ['181', '+181', 'success'], B: ['62', '+62', 'plain'] },
  ] as { name: string; list: Partial<HandInput>[]; A: string[]; B: string[] }[])('$name', ({ list, A, B }) => {
    const cells = lastCells(list, rulesWith({ penaltyWithScore: true }));
    const flat = (p: { scored: string; delta: string; tone: string }) => [p.scored, p.delta, p.tone];
    expect(flat(cells.A.points)).toEqual(A);
    expect(flat(cells.B.points)).toEqual(B);
  });

  it('прибавка всегда равна разнице итогов соседних строк (кроме бэйта без штрафа и висяка — там текст)', () => {
    const m = match([hands.made(), hands.ski(), hands.penalty(), hands.made({ playing: 'B', cardsA: 30 })]);
    const state = computeMatch(m);
    state.rows.forEach((row, i) => {
      for (const t of ['A', 'B'] as const) {
        const p = handPoints(row, state.rows[i - 1], t, m.hands[i]!.input);
        const delta = row.totals[t] - (state.rows[i - 1]?.totals[t] ?? 0);
        expect(Number(p.delta.replace('−', '-'))).toBe(delta);
      }
    });
  });
});
