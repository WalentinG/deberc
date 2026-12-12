import { describe, expect, it } from 'vitest';
import { input, klabor, match, rulesWith } from '../../test/builders';
import { deriveHand, handErrors, initialForm, previewRow, previewState, suggestedPlaying, type HandForm } from './handForm';

// Логика формы ввода сдачи без экрана: начальные значения, что получается из введённого, ошибки, превью.

const fresh = (over: Partial<HandForm> = {}): HandForm => ({ ...initialForm(undefined, klabor, 'A'), ...over });

describe('начальные значения', () => {
  it('новая сдача: играет предложенная пара, вводим очки соперников, очков нет', () => {
    expect(initialForm(undefined, klabor, 'B')).toMatchObject({ playing: 'B', entryTeam: 'A', digits: '', mode: 'normal', game: 162, ski: null });
  });

  it('штраф по умолчанию — из правил партии', () => {
    expect(initialForm(undefined, rulesWith({ manualPenalty: 300 }), 'A').penaltyPoints).toBe(300);
  });

  it('правка: открывается на итоге соперников играющих, с комбинациями и игрой той сдачи', () => {
    const form = initialForm(input({ playing: 'A', cardsA: 100, combos: { A: ['terz'], B: [] } }), klabor, 'B');
    expect(form).toMatchObject({ playing: 'A', entryTeam: 'B', digits: '62', game: 182, combos: { A: ['terz'], B: [] } });
  });

  it('правка бэйта кнопкой и штрафа-пересдачи: режим тот же, очков нет', () => {
    expect(initialForm(input({ forcedBait: true }), klabor, 'A')).toMatchObject({ mode: 'bait', digits: '' });
    const penalty = initialForm(input({ penalty: { team: 'B', points: 150, withScore: false } }), klabor, 'A');
    expect(penalty).toMatchObject({ mode: 'penalty', penaltyTeam: 'B', penaltyPoints: 150, penaltyWithScore: false, digits: '' });
  });

  it('кто играет новую сдачу: пара, которая сдаёт; после висяка — пара с висяком', () => {
    expect(suggestedPlaying(match([], { firstDealer: 'B' }))).toBe('B');
    const afterHanging = match([{ playing: 'A', cardsA: 81 }]);
    expect(suggestedPlaying(afterHanging)).toBe('A');
  });
});

describe('что получается из введённого', () => {
  it('обычная сдача: очки соперников → очки в картах первой пары, игра 162', () => {
    const d = deriveHand(fresh({ playing: 'A', entryTeam: 'B', digits: '62' }), klabor, false);
    expect(d).toMatchObject({ entered: 62, needsPoints: true, ready: true, gameNumber: 162, range: { min: 0, max: 162 } });
    expect(d.draft).toMatchObject({ playing: 'A', cardsA: 100, ski: null, penalty: null });
    expect(handErrors(d, klabor, 'Вы')).toEqual([]);
  });

  it('пока очки не введены — не готово, ошибок нет', () => {
    const d = deriveHand(fresh(), klabor, false);
    expect(d).toMatchObject({ entered: null, ready: false });
    expect(handErrors(d, klabor, 'Вы')).toEqual([]);
  });

  it('за слово поднимает игру и нижнюю границу очков сказавшей пары', () => {
    const d = deriveHand(fresh({ entryTeam: 'A', combos: { A: ['terz'], B: [] }, bella: 'A', digits: '30' }), klabor, false);
    expect(d).toMatchObject({ gameNumber: 202, range: { min: 40, max: 202 } });
    expect(handErrors(d, klabor, 'Мы')[0]).toBe('У Мы не меньше 40 — столько сказали за слово');
  });

  it('бэйт кнопкой и лыжа: очки не вводятся; при бэйте лыжа — только у играющих', () => {
    expect(deriveHand(fresh({ mode: 'bait' }), klabor, false)).toMatchObject({ needsPoints: false, ready: true, draft: { forcedBait: true } });
    expect(deriveHand(fresh({ mode: 'bait', playing: 'A', ski: 'B' }), klabor, false).activeSki).toBeNull();
    expect(deriveHand(fresh({ ski: 'B' }), klabor, false)).toMatchObject({ needsPoints: false, activeSki: 'B', draft: { ski: 'B', cardsA: 0 } });
  });

  it('штраф: пересдача — без очков и без лыжи; с записью сдачи — очки нужны', () => {
    const redeal = deriveHand(fresh({ mode: 'penalty', ski: 'A', penaltyTeam: 'B', penaltyPoints: 100 }), klabor, false);
    expect(redeal).toMatchObject({ redealOnly: true, needsPoints: false, activeSki: null });
    expect(redeal.draft.penalty).toEqual({ team: 'B', points: 100, withScore: false, redeal: false });
    expect(deriveHand(fresh({ mode: 'penalty', penaltyWithScore: true }), klabor, false)).toMatchObject({ redealOnly: false, needsPoints: true, ready: false });
  });

  it('номером игры: диапазон 0…игра, слово — играющим, если их итог его вмещает, иначе соперникам', () => {
    const own = deriveHand(fresh({ playing: 'A', entryTeam: 'B', game: 182, digits: '60' }), klabor, true);
    expect(own).toMatchObject({ range: { min: 0, max: 182 }, gameNumber: 182, draft: { wordGame: true } });
    expect(own.word.combos.A.length + (own.word.bella === 'A' ? 1 : 0)).toBeGreaterThan(0);
    const theirs = deriveHand(fresh({ playing: 'A', entryTeam: 'B', game: 182, digits: '170' }), klabor, true);
    expect(theirs.word.combos.B.length + (theirs.word.bella === 'B' ? 1 : 0)).toBeGreaterThan(0);
    expect(deriveHand(fresh({ game: 162, digits: '60' }), klabor, true).draft.wordGame).toBeUndefined();
  });
});

describe('превью', () => {
  it('новая сдача: строка записки и счёт, как будто она уже записана', () => {
    const m = match([{ playing: 'A', cardsA: 100 }]);
    const draft = deriveHand(fresh({ playing: 'B', entryTeam: 'A', digits: '50' }), klabor, false).draft;
    expect(previewRow(m, 1, draft)?.totals).toEqual({ A: 150, B: 174 });
    expect(previewState(m, draft).totals).toEqual({ A: 150, B: 174 });
    expect(m.hands).toHaveLength(1);
  });

  it('правка: сдача заменяется на месте', () => {
    const m = match([{ playing: 'A', cardsA: 100 }, { playing: 'B', cardsA: 50 }]);
    const draft = deriveHand(fresh({ playing: 'A', entryTeam: 'B', digits: '42' }), klabor, false).draft;
    expect(previewRow(m, 0, draft, m.hands[0]!.id)?.totals).toEqual({ A: 120, B: 42 });
    expect(previewState(m, draft, m.hands[0]!.id).totals).toEqual({ A: 170, B: 154 });
  });
});
