// Общие «строители» данных для тестов: сдача, партия, правила.
// Тесты описывают только то, что важно для сценария, остальное — значения по умолчанию.

import { RULE_PRESETS } from '../domain/rules';
import { DEFAULT_STAKE } from '../domain/stake';
import type { Hand, HandInput, Match, Rules, Stake } from '../domain/types';

/** Клабор до 1001: бэйт с 3-го −100, лыжа −100. */
export const klabor: Rules = RULE_PRESETS[0]!.rules;

export const rulesWith = (over: Partial<Rules> = {}): Rules => ({ ...klabor, ...over });

/** Расчёт: 1 грн за 10 очков, марс ×2 — если не сказано иначе. Партии: `match(hands, { stake: stakeWith() })`. */
export const stakeWith = (over: Partial<Stake> = {}): Stake => ({ ...DEFAULT_STAKE, ...over });

/** Расчёт «за партию»: 100 грн, марс ×2 — если не сказано иначе. */
export const stakeByMatch = (over: Partial<Stake> = {}): Stake => stakeWith({ mode: 'match', matchAmount: 100, ...over });

/** Сдача: играли A, у A 100 в картах, без комбинаций. */
export const input = (over: Partial<HandInput> = {}): HandInput => ({
  playing: 'A',
  cardsA: 100,
  combos: { A: [], B: [] },
  bella: null,
  ski: null,
  ...over,
});

let seq = 0;
export const hand = (over: Partial<HandInput> = {}): Hand => ({ id: `h${++seq}`, input: input(over), createdAt: 0 });

/** Партия «Мы» против «Вы» с заданными сдачами. */
export const match = (hands: Partial<HandInput>[] = [], over: Partial<Match> = {}): Match => ({
  id: 'm1',
  createdAt: 0,
  teams: { A: { name: 'Мы', players: ['', ''] }, B: { name: 'Вы', players: ['', ''] } },
  rules: klabor,
  firstDealer: 'A',
  finishedAt: null,
  hands: hands.map((h) => hand(h)),
  ...over,
});

/** Готовые сдачи с понятными именами — чтобы тесты читались как сценарий. */
export const hands = {
  /** A играли и взяли 100 : 62. */
  made: (over: Partial<HandInput> = {}) => ({ playing: 'A', cardsA: 100, ...over }) as Partial<HandInput>,
  /** A играли и набрали 50 — бэйт. */
  bait: (over: Partial<HandInput> = {}) => ({ playing: 'A', cardsA: 50, ...over }) as Partial<HandInput>,
  /** A играли, 81 : 81 — висяк. */
  hanging: (over: Partial<HandInput> = {}) => ({ playing: 'A', cardsA: 81, ...over }) as Partial<HandInput>,
  /** Бэйт кнопкой, без подсчёта. */
  forcedBait: (over: Partial<HandInput> = {}) => ({ playing: 'A', forcedBait: true, ...over }) as Partial<HandInput>,
  /** Лыжа у B: A берут всё. */
  ski: (over: Partial<HandInput> = {}) => ({ playing: 'A', ski: 'B', ...over }) as Partial<HandInput>,
  /** Штраф A −100, пересдача. */
  penalty: (over: Partial<HandInput> = {}) =>
    ({ penalty: { team: 'A', points: 100, withScore: false }, ...over }) as Partial<HandInput>,
};

/** Детерминированный генератор случайных чисел (mulberry32) — для «property»-тестов без флаков. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const pick = <T,>(rand: () => number, items: readonly T[]): T => items[Math.floor(rand() * items.length)]!;
export const int = (rand: () => number, min: number, max: number) => min + Math.floor(rand() * (max - min + 1));
