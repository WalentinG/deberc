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
  roundRobinTemplate,
  suggestLayout,
  type LayoutIndex,
  type RoundRobinLink,
  defaultTable,
  swapTable,
  tableValid,
  playerDealers,
  usesTable,
  nextFirstDealer,
  shortTeamName,
  isPairName,
} from './roundRobin';
import { dealers } from './match';
import { seriesToContinue } from './series';
import { decode, encode } from '../cloud/codec';
import { merge } from '../cloud/merge';
import type { HandInput, Match, Stake, Team, TeamId } from './types';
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
/** Партия круговой «rr» с раскладом layout; победа winner (или идет). */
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

  it('номер расклада — по партнеру первого игрока, стороны не важны', () => {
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

describe('сокращение имен в названиях пар', () => {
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

  it('одинаковые начала — берем больше букв, чтобы различались', () => {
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

describe('деньги: по игрокам, взаимозачет, кто кому', () => {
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

  it('без расчета, идущая или без победителя — платить не за что', () => {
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
    // Все в расчете — переводов нет.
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
      game(0, crush('A'), { stake: priced(100) }), // Вася+Петя 324 : 0 Дима+Коля, марс (без марса в расчете)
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
    // Сумма денег — ноль; Дима отдает по 50 каждому.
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

  it('разные валюты и марс в расчете', () => {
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

  it('удаленная партия: итоги пересчитываются из оставшихся; удалили все — круговой нет', () => {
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

  it('правила и расчет — из первой партии (заданы для всей круговой)', () => {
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
  it('первая: команды из игроков, пустые имена — «Игрок N», сдает первый игрок выбранной пары', () => {
    const setup = firstRoundRobinMatch('x', ['Вася', ' Петя ', '', 'Коля'], 1, 'B', to301, priced(100));
    expect(setup.teams.A).toEqual({ name: 'Вася·Игр', players: ['Вася', 'Игрок 3'] });
    expect(setup.teams.B.name).toBe('Петя·Коля');
    expect(setup.roundRobin).toEqual({ id: 'x', players: ['Вася', 'Петя', 'Игрок 3', 'Коля'], seats: { A: [0, 2], B: [1, 3] }, dealer: 1 });
    expect(setup.firstDealer).toBe('B');
  });

  it('следующая: те же правила и расчет, выбранный расклад, сдает следующий игрок по очереди', () => {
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
    // Те же пары еще раз — можно.
    expect(nextRoundRobinMatch(sum([m1]), 0).roundRobin.seats).toEqual({ A: [0, 1], B: [2, 3] });
  });

  it('игроки с аккаунтом (выбраны по аватарке): userIds по местам — в круговой и в парах; следующая партия их переносит', () => {
    const first = firstRoundRobinMatch('rr', PLAYERS, 1, 'A', to301, null, [11, null, 33, null]);
    expect(first.roundRobin.userIds).toEqual([11, null, 33, null]);
    expect(first.teams.A).toMatchObject({ players: ['Вася', 'Дима'], userIds: [11, 33] });
    expect(first.teams.B.userIds).toEqual([null, null]);
    const m1 = match(crush('A'), { id: 'a', createdAt: 1, finishedAt: 2, ...first });
    const next = nextRoundRobinMatch(sum([m1]), 0);
    expect(next.roundRobin.userIds).toEqual([11, null, 33, null]);
    expect(next.teams.A.userIds).toEqual([11, null]);
    expect(next.teams.B.userIds).toEqual([33, null]);
    expect(roundRobinTemplate(sum([m1])).userIds).toEqual([11, null, 33, null]);
  });

  it('без выбранных по аватарке — как раньше: ни userIds, ни лишних полей', () => {
    const first = firstRoundRobinMatch('rr', PLAYERS, 0, 'A', to301, null, [null, null, null, null]);
    expect(first.roundRobin.userIds).toBeUndefined();
    expect(first.teams.A.userIds).toBeUndefined();
    expect(roundRobinTemplate(sum([match([], { id: 'a', createdAt: 1, ...first })]))).not.toHaveProperty('userIds');
  });
});

// ---------------------------------------------------------------------------------------------
// Исчерпывающие таблицы
// ---------------------------------------------------------------------------------------------

describe('расклады: порядок и номера', () => {
  it.each([
    [0, { A: [0, 1], B: [2, 3] }, 'Вася·Петя — Дима·Коля'],
    [1, { A: [0, 2], B: [1, 3] }, 'Вася·Дима — Петя·Коля'],
    [2, { A: [0, 3], B: [1, 2] }, 'Вася·Коля — Петя·Дима'],
  ] as const)('расклад %i: %j — «%s»', (i, seats, title) => {
    expect(LAYOUTS[i]).toEqual(seats);
    expect(layoutOf(LAYOUTS[i]!)).toBe(i);
    const n = layoutNames(PLAYERS, i);
    expect(`${n.A} — ${n.B}`).toBe(title);
  });

  // Все 24 рассадки (кто в A, кто в B, порядок внутри пары) → номер расклада по партнеру первого игрока.
  const perms = (a: number[]): number[][] => (a.length <= 1 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map((p) => [x, ...p])));
  it.each(perms([0, 1, 2, 3]).map((p) => [p] as const))('рассадка %j', (p) => {
    const seats = { A: [p[0]!, p[1]!] as [number, number], B: [p[2]!, p[3]!] as [number, number] };
    const pair = seats.A.includes(0) ? seats.A : seats.B;
    const partner = pair.find((x) => x !== 0)!;
    expect(layoutOf(seats)).toBe(partner - 1);
  });
});

describe('предложение следующей пары: все сочетания счета 0…3 и последнего расклада', () => {
  const cases: [number[], LayoutIndex | null][] = [];
  for (let a = 0; a <= 3; a++) for (let b = 0; b <= 3; b++) for (let c = 0; c <= 3; c++) for (const last of [null, 0, 1, 2] as const) cases.push([[a, b, c], last]);
  it.each(cases)('сыграно %j, последний %s', (counts, last) => {
    const got = suggestLayout(counts, last);
    const min = Math.min(...counts);
    // Предложен один из наименее сыгранных…
    expect(counts[got]).toBe(min);
    // …и первый из них по кругу после последнего (без партий — с первого расклада).
    const start = last === null ? 0 : (last + 1) % 3;
    const firstMin = [0, 1, 2].map((i) => (start + i) % 3).find((i) => counts[i] === min);
    expect(got).toBe(firstMin);
    // Все сыграны поровну — «теми же» не предлагаем, если есть другие.
    if (last !== null && counts.every((x) => x === min)) expect(got).not.toBe(last);
  });

  it.each([
    [[] as LayoutIndex[], 0],
    [[0], 1],
    [[0, 1], 2],
    [[0, 1, 2], 0],
    [[0, 0], 1],
    [[2], 0],
    [[1, 1, 1], 2],
    [[0, 2, 0], 1],
  ] as const)('сыграли расклады %j → предлагаем %i', (played, expected) => {
    const list = played.map((l) => game(l, crush('A')));
    if (list.length === 0) {
      expect(suggestLayout([0, 0, 0], null)).toBe(expected);
      return;
    }
    expect(sum(list).suggested).toBe(expected);
  });
});

describe('сдающий по очереди', () => {
  it.each([
    ['A', 0, [0, 1, 2, 3, 0, 1]],
    ['B', 0, [2, 3, 0, 1, 2, 3]],
    ['A', 1, [0, 1, 2, 3, 0, 1]],
    ['B', 2, [1, 2, 3, 0, 1, 2]],
  ] as const)('первыми сдают %s в раскладе %i → сдающие по партиям %j; первой сдает его пара', (team, layout, dealers) => {
    const list: Match[] = [];
    const first = firstRoundRobinMatch('rr', PLAYERS, layout, team, to301, null);
    list.push(match([], { id: 'g0', createdAt: 1, finishedAt: 2, ...first }));
    const layouts: LayoutIndex[] = [1, 2, 0, 0, 2];
    layouts.forEach((l, i) => {
      const next = nextRoundRobinMatch(sum(list), l);
      list.push(match([], { id: `g${i + 1}`, createdAt: i + 3, finishedAt: i + 3, ...next }));
    });
    expect(list.map((m) => m.roundRobin!.dealer)).toEqual(dealers);
    for (const m of list) expect(m.roundRobin!.seats[m.firstDealer]).toContain(m.roundRobin!.dealer);
  });

  it('старая партия без dealer: сдающим считается первый игрок пары, сдававшей первой', () => {
    const m = game(1, crush('A'), { firstDealer: 'B' }); // B = [1, 3] → сдавал Петя (1)
    expect(nextRoundRobinMatch(sum([m]), 0).roundRobin.dealer).toBe(2);
  });
});

describe('таблица игроков: места', () => {
  it('равенство побед — выше тот, у кого больше разница очков', () => {
    // Вася+Петя 324:0 (+324), потом Петя+Коля 324:162 против Васи+Димы: у Васи 1–1 +162, у Пети 2–0.
    const s = sum([game(0, crush('A')), game(1, close('B'))]);
    expect(s.standings.map((r) => [r.place, r.name, r.wins, r.diff])).toEqual([
      [1, 'Петя', 2, 486],
      [2, 'Вася', 1, 162],
      [3, 'Коля', 1, -162],
      [4, 'Дима', 0, -486],
    ]);
  });

  it('равенство побед и разницы — выше тот, у кого больше денег; все поровну — одно место', () => {
    // Две партии с одинаковым счетом: первая без расчета, вторая — с.
    const s = sum([game(0, close('A')), game(1, close('B'), { stake: priced(100) })]);
    // Петя 2–0; Вася (1–1, 0, −50) и Коля (1–1, 0, +50) — Коля выше; Дима последний.
    expect(s.standings.map((r) => [r.place, r.name])).toEqual([
      [1, 'Петя'],
      [2, 'Коля'],
      [3, 'Вася'],
      [4, 'Дима'],
    ]);
    const even = sum([game(0, close('A')), game(1, close('B'))]);
    expect(even.standings.map((r) => r.place)).toEqual([1, 2, 2, 4]);
  });

  it('партия без победителя (завершили досрочно): разница считается, победы и поражения — нет', () => {
    const s = sum([game(0, [big('A')])]);
    const vasya = s.standings.find((r) => r.name === 'Вася')!;
    expect(vasya).toMatchObject({ played: 0, wins: 0, losses: 0, diff: 162 });
    expect(s.rows[0]!.winner).toBeNull();
    expect(s.leader).toBeNull();
    expect(s.standings.map((r) => r.place)).toEqual([1, 1, 3, 3]);
  });

  it('марс: выигравшим — в «марсы», проигравшим — в «марсы против»; без марса — нули', () => {
    const s = sum([game(0, crush('A')), game(0, close('B'))]);
    const by = (n: string) => s.standings.find((r) => r.name === n)!;
    expect([by('Вася').marsWins, by('Вася').marsLosses]).toEqual([1, 0]);
    expect([by('Дима').marsWins, by('Дима').marsLosses]).toEqual([0, 1]);
  });

  it('начальный счет входит в разницу (как в итоговом счете партии)', () => {
    const s = sum([game(0, [big('A')], { start: { A: 200, B: 100 }, finishedAt: 9 })]);
    // 200+162 = 362 (победа) против 100.
    expect(s.standings[0]).toMatchObject({ name: 'Вася', wins: 1, diff: 262 });
  });
});

describe('расчет по игрокам: способы и марс', () => {
  // До 301. crush — 324 : 0 (марс), close — 324 : 162 (без марса).
  it.each([
    ['за очки, без марса', stakeWith({ mars: 'none' }), close('A'), 16], // 162 → 16,2 → 16, по 8
    ['за очки, марс ×2', stakeWith({ mars: 'double' }), crush('A'), 64], // 324 → 32, ×2 → 64
    ['за очки, марс + 150', stakeWith({ mars: 'bonus', marsBonus: 150 }), crush('A'), 182], // 32 + 150
    ['за очки, 1 за очко', stakeWith({ perPoints: 1, mars: 'none' }), close('A'), 162],
    ['за партию, без марса', priced(100), crush('A'), 100],
    ['за партию, марс ×2', stakeByMatch({ matchAmount: 100, mars: 'double' }), crush('A'), 200],
    ['за партию, марс + 50', stakeByMatch({ matchAmount: 100, mars: 'bonus', marsBonus: 50 }), crush('A'), 150],
    ['за партию, марса не было', stakeByMatch({ matchAmount: 100, mars: 'double' }), close('A'), 100],
    ['нечетная сумма — с половинкой', stakeByMatch({ matchAmount: 33, mars: 'none' }), close('A'), 33],
  ] as const)('%s: партия %i → каждому победителю половина', (_, stake, hs, total) => {
    const t = playerTransfers(game(0, [...hs], { stake }));
    expect(t.map((x) => [x.from, x.to])).toEqual([
      [2, 0],
      [3, 1],
    ]);
    expect(t.map((x) => x.amount)).toEqual([total / 2, total / 2]);
  });

  it('проигравший i-й пары платит i-му победителю — в любом раскладе и на любой стороне', () => {
    for (const l of [0, 1, 2] as const) {
      for (const w of ['A', 'B'] as const) {
        const m = game(l, close(w), { stake: priced(100) });
        const seats = LAYOUTS[l]!;
        const lose = w === 'A' ? 'B' : 'A';
        expect(playerTransfers(m).map((x) => [x.from, x.to])).toEqual([
          [seats[lose][0], seats[w][0]],
          [seats[lose][1], seats[w][1]],
        ]);
      }
    }
  });
});

describe('взаимозачет и «кто кому»: переводы сходятся с итогами, их не больше трех', () => {
  // Все сочетания итогов трех игроков от −3 до +3 (×25, с половинками), четвертый — так, чтобы сумма была 0.
  const cases: number[][] = [];
  for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) for (let c = -3; c <= 3; c++) cases.push([a * 25, b * 25 + 0.5 * (a % 2), c * 25]);
  it.each(cases.map((c) => [[...c, -c.reduce((s, x) => s + x, 0)]] as const))('итоги %j', (amounts) => {
    const list = minimalTransfers(amounts, 'грн');
    const left = [...amounts];
    for (const t of list) {
      expect(t.amount).toBeGreaterThan(0);
      expect(t.from).not.toBe(t.to);
      left[t.from]! += t.amount;
      left[t.to]! -= t.amount;
    }
    expect(left.map((x) => Math.round(x * 100) || 0)).toEqual([0, 0, 0, 0]);
    expect(list.length).toBeLessThanOrEqual(3);
    // Никто не и платит, и получает.
    for (const t of list) expect(list.some((u) => u.to === t.from)).toBe(false);
    // Наименьшее число: игроков с ненулевым итогом минус наибольшее число групп с нулевой суммой.
    const nz = amounts.filter((x) => Math.round(x * 100) !== 0);
    const pairCancels = nz.length === 4 && [[0, 1], [0, 2], [0, 3]].some(([i, j]) => Math.round((nz[i!]! + nz[j!]!) * 100) === 0);
    const expected = nz.length === 0 ? 0 : nz.length - (pairCancels ? 2 : 1);
    expect(list).toHaveLength(expected);
  });

  it('круговая целиком: «кто кому» сходится с итогами игроков по каждой валюте', () => {
    const s = sum([
      game(0, crush('A'), { stake: stakeWith() }),
      game(1, close('B'), { stake: priced(100) }),
      game(2, close('A'), { stake: priced(10, '$') }),
      game(0, crush('B'), { stake: stakeByMatch({ matchAmount: 30, mars: 'bonus', marsBonus: 7 }) }),
    ]);
    for (const b of s.balances) {
      const left = [...b.amounts];
      for (const d of s.debts.filter((x) => x.currency === b.currency)) {
        left[d.from]! += d.amount;
        left[d.to]! -= d.amount;
      }
      expect(left.map((x) => Math.round(x * 100) || 0)).toEqual([0, 0, 0, 0]);
      expect(s.debts.filter((x) => x.currency === b.currency).length).toBeLessThanOrEqual(3);
    }
    expect(s.balances.map((b) => b.currency)).toEqual(['грн', '$']);
  });
});

describe('сокращение имен: таблица случаев', () => {
  it.each([
    ['короткие кириллицей', ['Вася', 'Петя', 'Дима', 'Коля'], [0, 1], 'Вася·Петя'],
    ['латиница', ['Alex', 'Bob', 'Carl', 'Dan'], [0, 1], 'Alex·Bob'],
    ['латиница длинная', ['Alexander', 'Benjamin', 'Carl', 'Dan'], [0, 1], 'Ale·Ben'],
    ['одинаковые начала латиницей', ['Alexander', 'Alexandra', 'Bo', 'Cy'], [0, 1], 'Alexande·Alexandr'],
    ['ровно 11 знаков — целиком', ['Анатолий', 'Ян', 'Дима', 'Коля'], [0, 1], 'Анатолий·Ян'],
    ['12 знаков — сокращаем длинное', ['Анатолий', 'Яна', 'Дима', 'Коля'], [0, 1], 'Ана·Яна'],
    ['очень длинные', ['Константинопольский', 'Достопримечательность', 'Ян', 'Ия'], [0, 1], 'Кон·Дос'],
    ['пробелы по краям', ['  Вася  ', ' Петя', 'Дима', 'Коля'], [0, 1], 'Вася·Петя'],
    ['пустое имя', ['', 'Петя', 'Дима', 'Коля'], [0, 1], '·Петя'],
    ['одинаковые имена целиком', ['Саша', 'Саша', 'Дима', 'Коля'], [0, 1], 'Саша·Саша'],
    // Различить нельзя — коротко; «Новая круговая» одинаковых имен и не дает (playersValid).
    ['одинаковые длинные имена', ['Александр', 'Александр', 'Ян', 'Ия'], [0, 1], 'Але·Але'],
    ['эмодзи', ['😎', '🐱Кот', 'Дима', 'Коля'], [0, 1], '😎·🐱Кот'],
    ['флаг — один знак', ['🇺🇦Украинец', 'Петрович', 'Дима', 'Коля'], [0, 1], '🇺🇦Ук·Пет'],
    ['вторая пара', ['Василий', 'Петрович', 'Дмитрий', 'Николай'], [2, 3], 'Дми·Ник'],
  ] as const)('%s → «%s»', (_, players, seat, expected) => {
    expect(pairName(players, [seat[0], seat[1]])).toBe(expected);
  });

  it('названия пар в одной круговой различаются, даже когда имена начинаются одинаково', () => {
    const players = ['Александр', 'Алексей', 'Алена', 'Алла'];
    for (const l of [0, 1, 2] as const) {
      const n = layoutNames(players, l);
      expect(n.A).not.toBe(n.B);
    }
    expect(layoutNames(players, 0)).toEqual({ A: 'Алекса·Алексе', B: 'Алена·Алла' });
  });
});

describe('закрытие, возобновление, «сыграть еще такую же»', () => {
  it.each([
    [[], [], null],
    [[100], [], 100],
    [[100], [50], 100],
    [[100], [150], null],
    [[100, 300], [200], 300],
    [[100], [100], null],
  ] as const)('закрыли %j, возобновили %j → закрыта с %s', (closed, reopened, expected) => {
    const list = [
      ...closed.map((c) => game(0, null, { rr: { closedAt: c } })),
      ...reopened.map((r) => game(0, null, { rr: { reopenedAt: r } })),
      game(1, null),
    ];
    expect(closedAtOf(list)).toBe(expected);
  });

  it('«Сыграть еще такую же»: те же игроки, правила и расчет — копии', () => {
    const s = sum([game(0, crush('A'), { stake: priced(100), rules: rulesWith({ target: 501 }) })]);
    const tpl = roundRobinTemplate(s);
    expect(tpl).toEqual({ players: PLAYERS, rules: rulesWith({ target: 501 }), stake: priced(100) });
    tpl.players[0] = 'Миша';
    tpl.rules.target = 1;
    expect(s.players[0]).toBe('Вася');
    expect(s.rules.target).toBe(501);
  });
});

describe('удаленная партия и облако', () => {
  it('удалили партию из середины: номера, расклады, таблица и деньги — без нее', () => {
    const list = [game(0, crush('A'), { stake: priced(100) }), game(1, close('B'), { stake: priced(100) }), game(2, close('A'), { stake: priced(100) })];
    const rest = [list[0]!, list[2]!];
    const s = sum(rest);
    expect(s.rows.map((r) => [r.no, r.match.id])).toEqual([
      [1, list[0]!.id],
      [2, list[2]!.id],
    ]);
    expect(s.layoutCounts).toEqual([1, 0, 1]);
    expect(s.suggested).toBe(1);
    expect(s.balances[0]!.amounts).toEqual([100, 0, -100, 0]);
    // Удалили первую — правила и расчет берутся из новой первой.
    expect(sum([list[1]!]).stake?.matchAmount).toBe(100);
  });

  it('облако: партия круговой проходит через ключи облака без потерь', () => {
    const m = game(1, close('B'), { stake: priced(100), rr: { dealer: 3, closedAt: 7 } });
    const back = decode(encode({ matches: [m], deleted: {}, prefs: { themeId: 't', settings: { haptics: true, confirmUndo: false }, defaultRules: to301 }, prefsAt: 0 }))
      .snapshot.matches[0]!;
    expect(back.roundRobin).toEqual(m.roundRobin);
  });

  it('слияние с облаком: партии с двух телефонов собираются в одну круговую; «Закончить» на одном — закрыта везде', () => {
    const prefs = { themeId: 't', settings: { haptics: true, confirmUndo: false }, defaultRules: to301 };
    const first = game(0, crush('A'));
    const closedAt = clock + 1;
    const phoneA = { matches: [{ ...first, roundRobin: { ...first.roundRobin!, closedAt }, updatedAt: closedAt }], deleted: {}, prefs, prefsAt: 0 };
    const second = game(1, close('B'));
    const phoneB = { matches: [second, first], deleted: {}, prefsAt: 0 };
    const merged = merge(phoneA, phoneB, clock + 5_000).matches;
    const s = roundRobinSummary(merged, 'rr')!;
    expect(s.matches.map((m) => m.id)).toEqual([first.id, second.id]);
    expect(s.closedAt).toBe(closedAt);
    // Удаление на другом телефоне доходит: партии нет — итоги без нее.
    const removed = merge({ ...phoneA, matches: [...phoneA.matches, second] }, { matches: [], deleted: { [second.id]: clock + 10_000 }, prefsAt: 0 }, clock + 20_000).matches;
    expect(roundRobinSummary(removed, 'rr')!.matches).toHaveLength(1);
  });
});

describe('«Порядок за столом»', () => {
  it('посадка по умолчанию: пара A — места 0 и 2, пара B — 1 и 3; «Поменять местами» — второй вариант, партнеры все так же напротив', () => {
    expect(defaultTable(0)).toEqual([0, 2, 1, 3]);
    expect(swapTable(defaultTable(0))).toEqual([0, 3, 1, 2]);
    expect(defaultTable(0, true)).toEqual([0, 3, 1, 2]);
    for (const l of [0, 1, 2] as LayoutIndex[]) {
      expect(tableValid(LAYOUTS[l]!, defaultTable(l))).toBe(true);
      expect(tableValid(LAYOUTS[l]!, swapTable(defaultTable(l)))).toBe(true);
      expect(swapTable(swapTable(defaultTable(l)))).toEqual(defaultTable(l));
    }
    // Партнеры рядом — не подходит; повторы — не подходит.
    expect(tableValid(LAYOUTS[0]!, [0, 1, 2, 3])).toBe(false);
    expect(tableValid(LAYOUTS[0]!, [0, 2, 0, 3])).toBe(false);
  });

  it('первая партия со столом: сдает выбранный игрок, первой сдает его пара; стол сохраняется в партии', () => {
    // Расклад 0: Вася·Петя — Дима·Коля. Стол по часовой: Вася, Дима, Петя, Коля. Сдает Дима.
    const setup = firstRoundRobinMatch('rr', PLAYERS, 0, 'A', to301, null, undefined, { table: [0, 2, 1, 3], dealer: 2 });
    expect(setup.firstDealer).toBe('B');
    expect(setup.roundRobin).toMatchObject({ dealer: 2, table: [0, 2, 1, 3] });
    // Без стола — как раньше: стола нет, сдает первый игрок пары.
    const plain = firstRoundRobinMatch('rr', PLAYERS, 0, 'A', to301, null);
    expect(plain.roundRobin.table).toBeUndefined();
    expect(plain.roundRobin.dealer).toBe(0);
    // Стол не подходит раскладу — игнорируется.
    expect(firstRoundRobinMatch('rr', PLAYERS, 0, 'A', to301, null, undefined, { table: [0, 1, 2, 3], dealer: 0 }).roundRobin.table).toBeUndefined();
  });

  it('кто сдает по сдачам: по часовой; пересдача после штрафа — тот же игрок', () => {
    const rr = { players: PLAYERS, seats: LAYOUTS[0]!, table: [0, 2, 1, 3], dealer: 2 };
    const ins = [hands.made(), { penalty: { team: 'A' as TeamId, points: 100, withScore: false, redeal: true } }, hands.made(), hands.made()].map(
      (i) => ({ input: { ...hands.made(), ...i } as HandInput }),
    );
    const teams = dealers('B', ins, to301);
    const who = playerDealers(rr, teams)!;
    // Дима → Петя (штраф, пересдает тот же) → Петя → Коля → дальше Вася.
    expect(who.perHand).toEqual(['Дима', 'Петя', 'Петя', 'Коля']);
    expect(who.next).toBe('Вася');
    expect(teams.perHand).toEqual(['B', 'A', 'A', 'B']);
    // Без стола — null (знаем только пару).
    expect(playerDealers({ players: PLAYERS, seats: LAYOUTS[0]!, dealer: 2 }, teams)).toBeNull();
  });

  it('следующая партия: со столом — тот, кого выбрали; по умолчанию — следующий по очереди', () => {
    const first = firstRoundRobinMatch('rr', PLAYERS, 0, 'A', to301, null, undefined, { table: [0, 2, 1, 3], dealer: 2 });
    const summary = sum([match(crush('A'), { id: 'a', createdAt: 1, finishedAt: 2, ...first })]);
    expect(usesTable(summary)).toBe(true);
    expect(nextFirstDealer(summary)).toBe(3);
    // Расклад 1: Вася·Дима — Петя·Коля. Сел Коля (3) — первой сдает пара B.
    const next = nextRoundRobinMatch(summary, 1, { table: defaultTable(1), dealer: 3 });
    expect(next.firstDealer).toBe('B');
    expect(next.roundRobin).toMatchObject({ dealer: 3, table: defaultTable(1) });
  });
});

describe('короткое название пары (шапка ввода сдачи)', () => {
  const team = (name: string, players?: [string, string]): Team => ({ name, players: players ?? ['', ''] });
  it('помещается — как есть; названия нет (составлено из имен) — первые буквы имен; свое название — целиком', () => {
    const all = ['Валик', 'Петя', 'Дима', 'Кирилл'];
    expect(shortTeamName(team('Мы'), all)).toBe('Мы');
    expect(shortTeamName(team('Валик·Дима', ['Валик', 'Дима']), all)).toBe('В·Д');
    expect(shortTeamName(team('Петя·Кирилл', ['Петя', 'Кирилл']), all)).toBe('П·К');
    // Две «С» — по две буквы.
    expect(shortTeamName(team('Саша·Дима', ['Саша', 'Дима']), ['Саша', 'Сергей', 'Дима', 'Коля'])).toBe('Са·Ди');
    expect(shortTeamName(team('Одесса-Мама'), [])).toBe('Одесса-Мама');
    // Свое название важнее имен игроков: «Бомбардир», а не «К·Д».
    expect(shortTeamName(team('Бомбардир', ['Костя', 'Дима']), ['Костя', 'Дима', 'Фет', 'Валик'])).toBe('Бомбардир');
    // Название, сокращенное из длинных имен («Пет·Вал»), — тоже «названия нет».
    expect(isPairName(team('Петрович·Валентин', ['Петрович', 'Валентин']))).toBe(true);
    expect(isPairName(team('Пет·Вал', ['Петрович', 'Валентин']))).toBe(true);
    expect(isPairName(team('Бомбардир', ['Костя', 'Дима']))).toBe(false);
    expect(isPairName(team('Мы'))).toBe(false);
  });
});
