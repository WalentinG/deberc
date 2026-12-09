import { describe, expect, it } from 'vitest';
import {
  balances,
  closedAtOf,
  distinctPrefixLength,
  firstRoundRobinMatch,
  LAYOUTS,
  layoutNames,
  layoutOf,
  matchRoundRobin,
  minimalTransfers,
  nextRoundRobinMatch,
  pairName,
  playersValid,
  playerTransfers,
  roundRobinSummary,
  suggestLayout,
  type LayoutIndex,
  type RoundRobinLink,
} from './roundRobin';
import { seriesToContinue } from './series';
import type { HandInput, Match, Stake, TeamId } from './types';
import { hands, match, rulesWith, stakeByMatch, stakeWith } from '../test/builders';

// «Круговая»: 4 игрока, пары меняются. Правило — docs/RULES.md («Круговая»).

const PLAYERS = ['Вася', 'Петя', 'Дима', 'Коля'];
const to301 = rulesWith({ target: 301 });
const big = (team: TeamId): Partial<HandInput> => hands.made({ playing: team, cardsA: team === 'A' ? 162 : 0 });
/** До 301: две сдачи по 162 — победа с марсом (324 : 0). */
const crush = (team: TeamId) => [big(team), big(team)];
/** До 301: победа без марса — 162+162 против 162. */
const close = (team: TeamId) => [big(team), big(other(team)), big(team)];
const other = (t: TeamId): TeamId => (t === 'A' ? 'B' : 'A');

let clock = 1000;
/** Партия круговой «rr» с раскладом layout; победа winner (или идёт). */
function game(layout: LayoutIndex, result: Partial<HandInput>[] | null, over: Partial<Match> & { rr?: Partial<RoundRobinLink> } = {}): Match {
  const seats = LAYOUTS[layout]!;
  const { rr, ...rest } = over;
  clock += 1000;
  return match(result ?? [], {
    id: `m${clock}`,
    createdAt: clock,
    rules: to301,
    finishedAt: result ? clock + 500 : null,
    teams: {
      A: { name: layoutNames(PLAYERS, layout).A, players: ['', ''] },
      B: { name: layoutNames(PLAYERS, layout).B, players: ['', ''] },
    },
    roundRobin: { id: 'rr', players: PLAYERS, seats: { A: [...seats.A], B: [...seats.B] }, ...rr },
    ...rest,
  });
}
const sum = (list: Match[]) => roundRobinSummary(list, 'rr')!;
const priced = (matchAmount: number, currency = 'грн'): Stake => stakeByMatch({ matchAmount, mars: 'none', currency });

describe('расклады пар', () => {
  it('для 4 игроков ровно 3 расклада, каждый игрок в каждом раскладе ровно один раз', () => {
    expect(LAYOUTS).toHaveLength(3);
    for (const l of LAYOUTS) expect([...l.A, ...l.B].sort()).toEqual([0, 1, 2, 3]);
    // Все 6 пар «кто с кем» встречаются по разу.
    const pairs = LAYOUTS.flatMap((l) => [l.A, l.B].map((p) => [...p].sort().join('')));
    expect(new Set(pairs).size).toBe(6);
  });

  it('номер расклада — по партнёру первого игрока, стороны не важны', () => {
    expect(layoutOf({ A: [0, 1], B: [2, 3] })).toBe(0);
    expect(layoutOf({ A: [3, 2], B: [1, 0] })).toBe(0);
    expect(layoutOf({ A: [1, 3], B: [2, 0] })).toBe(1);
    expect(layoutOf({ A: [2, 1], B: [0, 3] })).toBe(2);
  });

  it.each([
    [[0, 0, 0], null, 0],
    [[1, 0, 0], 0, 1],
    [[1, 1, 0], 1, 2],
    [[1, 1, 1], 2, 0],
    [[2, 1, 1], 0, 1],
    // Меньше всего играли расклад 0 — он, хоть по кругу и не следующий.
    [[0, 2, 1], 1, 0],
    // Равенство — следующий по кругу после последнего.
    [[1, 1, 1], 0, 1],
    [[2, 1, 1], 1, 2],
  ] as const)('предложение следующего: сыграно %j, последний %s → %s', (counts, last, expected) => {
    expect(suggestLayout(counts, last)).toBe(expected);
  });
});

describe('сокращение имён в названиях пар', () => {
  it('короткие имена — целиком через точку', () => {
    expect(pairName(PLAYERS, [0, 1])).toBe('Вася·Петя');
    expect(layoutNames(PLAYERS, 2)).toEqual({ A: 'Вася·Коля', B: 'Петя·Дима' });
  });

  it('длинные — первые три буквы (короткие до 4 знаков не режем)', () => {
    const p = ['Василий', 'Петрович', 'Дмитрий', 'Ян'];
    expect(pairName(p, [0, 1])).toBe('Вас·Пет');
    expect(pairName(p, [2, 3])).toBe('Дмитрий·Ян');
    expect(pairName(['Вася', 'Петрович', 'Дима', 'Коля'], [0, 1])).toBe('Вася·Пет');
  });

  it('одинаковые начала — берём больше букв, чтобы различались', () => {
    const p = ['Александр', 'Алексей', 'Саша', 'Сергей'];
    expect(distinctPrefixLength(p)).toBe(6);
    expect(pairName(p, [0, 1])).toBe('Алекса·Алексе');
    expect(pairName(['Владимир', 'Владислав', 'Ира', 'Оля'], [0, 1])).toBe('Владим·Владис');
    // Регистр не важен: «саша» и «Саша» — одно и то же начало.
    expect(distinctPrefixLength(['саша', 'Сашко', 'Петя', 'Коля'])).toBe(4);
    expect(distinctPrefixLength(['Саша', 'саша', 'Петя', 'Коля'])).toBe(3);
  });

  it('пробелы по краям и внутри, эмодзи — один знак', () => {
    expect(pairName(['  Вася ', 'Петя', 'Дима', 'Коля'], [0, 1])).toBe('Вася·Петя');
    expect(pairName(['Дядя   Ваня', 'Петя', 'Дима', 'Коля'], [0, 1])).toBe('Дяд·Петя');
    expect(pairName(['Дядя Ваня', 'Дядя Петя', 'Дима', 'Коля'], [0, 1])).toBe('Дядя В·Дядя П');
    // Эмодзи-семья — один знак, не режется пополам.
    const family = '👨‍👩‍👧';
    expect(pairName([`${family}Мама`, 'Петя', 'Дима', 'Коля'], [0, 1])).toBe(`${family}Мама·Петя`);
    expect(pairName([`${family}Мамуля`, 'Петрович', 'Дима', 'Коля'], [0, 1])).toBe(`${family}Ма·Пет`);
  });

  it('одинаковые имена не зацикливают сокращение', () => {
    expect(distinctPrefixLength(['Саша', 'Саша', 'Петя', 'Коля'])).toBe(3);
    expect(pairName(['Саша', 'Саша', 'Петя', 'Коля'], [0, 1])).toBe('Саша·Саша');
    expect(playersValid(['Саша', 'саша ', 'Петя', 'Коля'])).toBe(false);
    expect(playersValid(['Саша', 'Петя', '', ''])).toBe(true);
  });
});

describe('деньги: по игрокам, взаимозачёт, кто кому', () => {
  it('партия: каждый проигравший платит одному победителю половину суммы', () => {
    const m = game(0, close('A'), { stake: priced(100) });
    expect(playerTransfers(m)).toEqual([
      { from: 2, to: 0, amount: 50, currency: 'грн' },
      { from: 3, to: 1, amount: 50, currency: 'грн' },
    ]);
    // За очки и с марсом: 324 : 0 при «1 за 10, марс ×2» — 64 грн, по 32.
    expect(playerTransfers(game(1, crush('B'), { stake: stakeWith() })).map((t) => [t.from, t.to, t.amount])).toEqual([
      [0, 1, 32],
      [2, 3, 32],
    ]);
  });

  it('без расчёта, идущая или без победителя — платить не за что', () => {
    expect(playerTransfers(game(0, close('A')))).toEqual([]);
    expect(playerTransfers(game(0, null, { stake: priced(100) }))).toEqual([]);
    expect(playerTransfers(game(0, [big('A')], { stake: priced(100) }))).toEqual([]);
  });

  it('итоги по валютам: валюты не смешиваются, «ГРН» и «грн » — одна', () => {
    const b = balances([
      { from: 0, to: 1, amount: 50, currency: 'грн' },
      { from: 1, to: 0, amount: 20, currency: 'ГРН ' },
      { from: 2, to: 3, amount: 5, currency: '$' },
    ]);
    expect(b).toEqual([
      { currency: 'грн', amounts: [-30, 30, 0, 0] },
      { currency: '$', amounts: [0, 0, -5, 5] },
    ]);
  });

  it('кто кому: наименьшее число переводов', () => {
    // Двое выиграли по 50, двое проиграли по 50 — два перевода.
    expect(minimalTransfers([50, 50, -50, -50], 'грн')).toHaveLength(2);
    // Пары рассчитываются между собой: 0↔3 и 1↔2 — два перевода, а не три.
    expect(minimalTransfers([70, 30, -30, -70], 'грн')).toEqual([
      { from: 2, to: 1, amount: 30, currency: 'грн' },
      { from: 3, to: 0, amount: 70, currency: 'грн' },
    ]);
    // Один должен троим — три перевода.
    expect(minimalTransfers([-90, 30, 30, 30], 'грн')).toHaveLength(3);
    // Все в расчёте — переводов нет.
    expect(minimalTransfers([0, 0, 0, 0], 'грн')).toEqual([]);
    // С половинками.
    expect(minimalTransfers([16.5, -16.5, 0, 0], 'грн')).toEqual([{ from: 1, to: 0, amount: 16.5, currency: 'грн' }]);
  });

  it('переводы всегда сводят итоги к нулю (перебор)', () => {
    for (let seed = 0; seed < 200; seed++) {
      const a = [((seed * 37) % 11) - 5, ((seed * 53) % 7) - 3, ((seed * 17) % 9) - 4].map((x) => x * 5 + (seed % 2) * 0.5);
      const all = [...a, -a.reduce((s, x) => s + x, 0)];
      const left = [...all];
      const list = minimalTransfers(all, 'грн');
      for (const t of list) {
        left[t.from]! += t.amount;
        left[t.to]! -= t.amount;
        expect(t.amount).toBeGreaterThan(0);
      }
      expect(left.map((x) => Math.round(x * 100) || 0)).toEqual([0, 0, 0, 0]);
      expect(list.length).toBeLessThanOrEqual(all.filter((x) => x !== 0).length - 1 < 0 ? 0 : all.filter((x) => x !== 0).length - 1);
    }
  });
});

describe('итоги круговой', () => {
  it('таблица игроков: победы, поражения, разница очков, марсы, деньги; места', () => {
    const list = [
      game(0, crush('A'), { stake: priced(100) }), // Вася+Петя 324 : 0 Дима+Коля, марс (без марса в расчёте)
      game(1, close('B'), { stake: priced(100) }), // Петя+Коля 324 : 162 Вася+Дима
      game(2, close('A'), { stake: priced(100) }), // Вася+Коля 324 : 162 Петя+Дима
    ];
    const s = sum(list);
    const row = (name: string) => s.standings.find((r) => r.name === name)!;
    expect(row('Вася')).toMatchObject({ wins: 2, losses: 1, diff: 324 - 162 + 162, marsWins: 1, marsLosses: 0, money: [{ currency: 'грн', amount: 50 }] });
    expect(row('Петя')).toMatchObject({ wins: 2, losses: 1, diff: 324 + 162 - 162, marsWins: 1, money: [{ currency: 'грн', amount: 50 }] });
    expect(row('Коля')).toMatchObject({ wins: 2, losses: 1, diff: -324 + 162 + 162, marsLosses: 1, money: [{ currency: 'грн', amount: 50 }] });
    expect(row('Дима')).toMatchObject({ wins: 0, losses: 3, diff: -324 - 162 - 162, money: [{ currency: 'грн', amount: -150 }] });
    // Вася и Петя: 2 победы и та же разница — делят первое место; Коля — третий.
    expect(s.standings.map((r) => [r.place, r.name])).toEqual([
      [1, 'Вася'],
      [1, 'Петя'],
      [3, 'Коля'],
      [4, 'Дима'],
    ]);
    expect(s.leader).toBeNull();
    // Сумма денег — ноль; Дима отдаёт по 50 каждому.
    expect(s.balances[0]!.amounts.reduce((a, b) => a + b, 0)).toBe(0);
    expect(s.debts.map((d) => [d.from, d.to, d.amount])).toEqual([
      [2, 0, 50],
      [2, 1, 50],
      [2, 3, 50],
    ]);
  });

  it('лидер — единственный на первом месте; партий без результата — лидера нет', () => {
    expect(sum([game(0, null)]).leader).toBeNull();
    const s = sum([game(0, crush('A')), game(1, crush('A'))]);
    expect(s.standings[0]!.name).toBe('Вася');
    expect(s.leader).toBe(0);
  });

  it('разные валюты и марс в расчёте', () => {
    const s = sum([
      game(0, crush('A'), { stake: stakeByMatch({ matchAmount: 100, mars: 'double' }) }), // марс: 200, по 100
      game(0, close('B'), { stake: priced(10, '$') }),
    ]);
    expect(s.balances).toEqual([
      { currency: 'грн', amounts: [100, 100, -100, -100] },
      { currency: '$', amounts: [-5, -5, 5, 5] },
    ]);
    expect(s.debts).toHaveLength(4);
    expect(s.standings.find((r) => r.name === 'Вася')!.money).toEqual([
      { currency: 'грн', amount: 100 },
      { currency: '$', amount: -5 },
    ]);
  });

  it('идущая партия не входит в таблицу, но считается в раскладах и предложении', () => {
    const s = sum([game(0, crush('A')), game(1, null)]);
    expect(s.standings.reduce((n, r) => n + r.played, 0)).toBe(4);
    expect(s.layoutCounts).toEqual([1, 1, 0]);
    expect(s.ongoing?.id).toBe(s.matches[1]!.id);
    expect(s.suggested).toBe(2);
  });

  it('удалённая партия: итоги пересчитываются из оставшихся; удалили все — круговой нет', () => {
    const list = [game(0, crush('A')), game(1, crush('A'))];
    const rest = list.slice(1);
    expect(sum(rest).rows.map((r) => r.no)).toEqual([1]);
    expect(sum(rest).layoutCounts).toEqual([0, 1, 0]);
    expect(roundRobinSummary([], 'rr')).toBeNull();
  });

  it('закрытие и возобновление: действует более поздняя отметка, из любой партии', () => {
    const a = game(0, crush('A'), { rr: { closedAt: 5000 } });
    const b = game(1, crush('A'));
    expect(closedAtOf([a, b])).toBe(5000);
    expect(sum([a, b]).closedAt).toBe(5000);
    expect(closedAtOf([a, { ...b, roundRobin: { ...b.roundRobin!, reopenedAt: 6000 } }])).toBeNull();
    expect(closedAtOf([{ ...a, roundRobin: { ...a.roundRobin!, closedAt: 7000, reopenedAt: 6000 } }, b])).toBe(7000);
    expect(closedAtOf([b])).toBeNull();
  });

  it('номер партии в круговой; обычная партия — не круговая', () => {
    const list = [game(0, crush('A')), game(1, null)];
    expect(matchRoundRobin(list, list[1]!)!.no).toBe(2);
    expect(matchRoundRobin(list, match())).toBeNull();
  });

  it('правила и расчёт — из первой партии (заданы для всей круговой)', () => {
    const s = sum([game(0, crush('A'), { stake: priced(100) }), game(1, null, { rules: rulesWith({ target: 501 }), stake: null })]);
    expect(s.rules.target).toBe(301);
    expect(s.stake?.matchAmount).toBe(100);
  });

  it('партия круговой не продолжает серию', () => {
    const m = game(0, crush('A'));
    const names: [string, string] = [m.teams.A.name, m.teams.B.name];
    expect(seriesToContinue([m], names, clock + 1000)).toBeNull();
    expect(seriesToContinue([m], names, clock + 1000, m.id)).toBeNull();
  });
});

describe('новая партия круговой', () => {
  it('первая: команды из игроков, пустые имена — «Игрок N», сдаёт первый игрок выбранной пары', () => {
    const setup = firstRoundRobinMatch('x', ['Вася', ' Петя ', '', 'Коля'], 1, 'B', to301, priced(100));
    expect(setup.teams.A).toEqual({ name: 'Вася·Игр', players: ['Вася', 'Игрок 3'] });
    expect(setup.teams.B.name).toBe('Петя·Коля');
    expect(setup.roundRobin).toEqual({ id: 'x', players: ['Вася', 'Петя', 'Игрок 3', 'Коля'], seats: { A: [0, 2], B: [1, 3] }, dealer: 1 });
    expect(setup.firstDealer).toBe('B');
  });

  it('следующая: те же правила и расчёт, выбранный расклад, сдаёт следующий игрок по очереди', () => {
    const first = firstRoundRobinMatch('rr', PLAYERS, 0, 'A', to301, priced(100));
    const m1 = match(crush('A'), { id: 'a', createdAt: 1, finishedAt: 2, ...first });
    const next = nextRoundRobinMatch(sum([m1]), 1);
    expect(next.roundRobin.seats).toEqual({ A: [0, 2], B: [1, 3] });
    expect(next.roundRobin.dealer).toBe(1);
    expect(next.firstDealer).toBe('B'); // Петя — в паре B
    expect(next.rules.target).toBe(301);
    expect(next.stake?.matchAmount).toBe(100);
    expect(next.teams.A.name).toBe('Вася·Дима');
    // Дальше по кругу: Дима (2), Коля (3), снова Вася (0).
    const m2 = match([], { id: 'b', createdAt: 3, ...next });
    expect(nextRoundRobinMatch(sum([m1, m2]), 1).roundRobin.dealer).toBe(2);
    // Те же пары ещё раз — можно.
    expect(nextRoundRobinMatch(sum([m1]), 0).roundRobin.seats).toEqual({ A: [0, 1], B: [2, 3] });
  });
});
