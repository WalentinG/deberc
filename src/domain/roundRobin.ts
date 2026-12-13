import { isMars } from './mars';
import { computeMatch } from './scoring';
import { lastActivity } from './series';
import { matchTransfer } from './stake';
import { other, type Match, type Rules, type Stake, type Team, type TeamId } from './types';

// «Круговая» — 4 игрока играют несколько партий подряд, меняясь парами («каждый с каждым»).
// Чистые функции; формулы — в docs/RULES.md («Круговая»).
//
// Отдельной записи «круговая» нет (как у серий): у каждой партии круговой — `roundRobin` с id круговой, именами
// четырех игроков и тем, кто где сидит (`seats` — индексы игроков в паре A и в паре B). Правила, цель и расчет
// круговой — те, с которыми создана ее первая партия (следующие партии получают их копию). Таблица игроков,
// «кто кому», предложение следующей пары — каждый раз пересчитываются из партий, поэтому удаление партии,
// правка сдачи и слияние с облаком ничего не ломают.
//
//   расклад       — кто с кем в паре; для 4 игроков их ровно 3 (партнер первого игрока: 2-й, 3-й или 4-й);
//   платеж        — в партии с расчетом каждый проигравший платит одному победителю «по столько-то с игрока»
//                   (половину суммы партии): проигравший 1-й пары — первому победителю, 2-й — второму;
//   итог игрока   — сумма его платежей по каждой валюте отдельно (+ получил, − отдал), встречные — взаимозачетом;
//   кто кому      — итоги игроков сведены к наименьшему числу переводов;
//   закрыта       — отметка «Закончить круговую» новее отметки «Возобновить» (обе пишутся во все партии круговой).

/** Сколько игроков в круговой. Пока только 4. */
export const ROUND_ROBIN_PLAYERS = 4;

/** Пара: индексы двух игроков (0…3). */
export type Seat = [number, number];
/** Кто где сидит в партии: пара A и пара B. */
export type Seats = Record<TeamId, Seat>;
/** Номер расклада пар: 0 — 1+2 против 3+4, 1 — 1+3 против 2+4, 2 — 1+4 против 2+3. */
export type LayoutIndex = 0 | 1 | 2;

/** Все расклады пар для 4 игроков — по порядку «по кругу». У первого игрока партнер: 2-й, 3-й, 4-й. */
export const LAYOUTS: readonly Seats[] = [
  { A: [0, 1], B: [2, 3] },
  { A: [0, 2], B: [1, 3] },
  { A: [0, 3], B: [1, 2] },
];
export const LAYOUT_INDEXES: readonly LayoutIndex[] = [0, 1, 2];

/** Что хранит партия круговой (`Match.roundRobin`). */
export interface RoundRobinLink {
  /** Общий id круговой у всех ее партий. */
  id: string;
  /** Имена четырех игроков — одинаковые во всех партиях круговой. */
  players: string[];
  /** Кто с кем в этой партии: индексы игроков пары A и пары B. */
  seats: Seats;
  /** Telegram id игроков по местам players (выбраны по аватарке); null — просто имя. Нет — без сервера. */
  userIds?: (number | null)[];
  /** Кто из игроков сдает первым в этой партии; нет — первый игрок пары, которая сдает первой. */
  dealer?: number;
  /**
   * «Порядок за столом» (необязательно): индексы игроков по местам по часовой стрелке, партнеры — напротив
   * (места 0 и 2 — одна пара, 1 и 3 — другая). Есть — сдает конкретный игрок, дальше по часовой. Нет — знаем только пару.
   */
  table?: number[];
  /** «Закончить круговую»: когда нажали (пишется во все партии). */
  closedAt?: number;
  /** «Возобновить»: когда нажали (пишется во все партии). Закрыта, если closedAt новее reopenedAt. */
  reopenedAt?: number;
}

// ---------------------------------------------------------------------------------------------
// Расклады
// ---------------------------------------------------------------------------------------------

/** Номер расклада пар партии: по партнеру первого игрока. */
export function layoutOf(seats: Seats): LayoutIndex {
  const withFirst = seats.A.includes(0) ? seats.A : seats.B;
  const partner = withFirst[0] === 0 ? withFirst[1] : withFirst[0];
  return partner === 2 ? 1 : partner === 3 ? 2 : 0;
}

/** Какой расклад предложить следующим: который играли меньше всего; при равенстве — следующий по кругу после последнего. */
export function suggestLayout(counts: readonly number[], last: LayoutIndex | null): LayoutIndex {
  const start = last === null ? 0 : (last + 1) % 3;
  const order = [0, 1, 2].map((i) => ((start + i) % 3) as LayoutIndex);
  const min = Math.min(...order.map((i) => counts[i] ?? 0));
  return order.find((i) => (counts[i] ?? 0) === min)!;
}

// ---------------------------------------------------------------------------------------------
// Имена пар: «Вася·Петя», при длинных — «Вас·Пет»
// ---------------------------------------------------------------------------------------------

/** Длина названия пары, при которой имена пишем целиком (в знаках, с точкой). */
export const PAIR_NAME_MAX = 11;
/** Сколько знаков оставлять от имени как минимум. */
const MIN_PREFIX = 3;
/** Имя короче или такой длины не сокращаем: «Вася» лучше, чем «Вас». */
const KEEP_SHORT = 4;

/** Знаки строки «как видит человек»: эмодзи и буквы с ударением — один знак. */
function graphemes(text: string): string[] {
  const Seg = (Intl as unknown as { Segmenter?: new (l?: string, o?: { granularity: 'grapheme' }) => { segment(s: string): Iterable<{ segment: string }> } }).Segmenter;
  if (Seg) return [...new Seg(undefined, { granularity: 'grapheme' }).segment(text)].map((s) => s.segment);
  return Array.from(text);
}

/** Имя без лишних пробелов: по краям — убрать, внутри — один. */
export const cleanName = (name: string): string => name.trim().replace(/\s+/g, ' ');

/** Имена по умолчанию: «Игрок 1»… — пустое поле заменяем ими. */
export const defaultPlayerName = (i: number): string => `Игрок ${i + 1}`;

/** Начало имени из k знаков (без пробела на конце). */
function prefix(name: string, k: number): string {
  return graphemes(name).slice(0, k).join('').trim();
}

/**
 * Сколько первых знаков нужно, чтобы различались все имена (без учета регистра): «Саша»/«Сергей» — 3 («Саш», «Сер»),
 * «Александр»/«Алексей» — 6. Не меньше трех. Одинаковые имена не различить — тогда длина самого длинного.
 */
export function distinctPrefixLength(names: readonly string[]): number {
  const clean = [...new Set(names.map((n) => cleanName(n).toLowerCase()))];
  const longest = Math.max(MIN_PREFIX, ...clean.map((n) => graphemes(n).length));
  for (let k = MIN_PREFIX; k < longest; k++) {
    const seen = new Set(clean.map((n) => prefix(n, k)));
    if (seen.size === clean.length) return k;
  }
  return longest;
}

/**
 * Название пары из имен игроков: «Вася·Петя». Не помещается в PAIR_NAME_MAX знаков — длинные имена сокращаем до общего
 * для всех четырех игроков числа знаков (сколько нужно, чтобы имена различались, но не меньше трех): «Вас·Пет».
 * Имена до четырех знаков не сокращаем.
 */
export function pairName(players: readonly string[], seat: Seat): string {
  const names = players.map(cleanName);
  const [a, b] = [names[seat[0]] ?? '', names[seat[1]] ?? ''];
  if (graphemes(a).length + 1 + graphemes(b).length <= PAIR_NAME_MAX) return `${a}·${b}`;
  const k = distinctPrefixLength(names);
  const cut = (n: string) => (graphemes(n).length <= Math.max(k, KEEP_SHORT) ? n : prefix(n, k));
  return `${cut(a)}·${cut(b)}`;
}

/** Сколько знаков ставить в шапке команды на экране ввода сдачи (место под «+N за слово»). */
export const SHORT_TEAM_MAX = 6;

/**
 * Название пары составлено из имен игроков («Вася·Петя», «Вас·Пет»), а не задано своим («Бомбардир»):
 * у пары два игрока, и название — их имена или начала имен через «·».
 */
export function isPairName(team: Team): boolean {
  const [a, b] = (team.players ?? []).map(cleanName);
  if (!a || !b) return false;
  const parts = team.name.trim().split('·');
  return parts.length === 2 && parts[0]!.length > 0 && parts[1]!.length > 0 && a.startsWith(parts[0]!) && b.startsWith(parts[1]!);
}

/**
 * Короткое название пары для тесной шапки (ввод сдачи). Помещается — как есть. Свое название («Бомбардир») — целиком:
 * не влезет — обрежет верстка, с многоточием. Названия нет (оно составлено из имен игроков) — первые буквы имен
 * (столько, чтобы все четыре игрока различались): «В·Д», «Ва·Ди».
 */
export function shortTeamName(team: Team, allPlayers: readonly string[]): string {
  const name = team.name.trim();
  if (graphemes(name).length <= SHORT_TEAM_MAX || !isPairName(team)) return name;
  const [a, b] = team.players.map(cleanName);
  const names = allPlayers.map(cleanName).filter(Boolean);
  const clean = [...new Set(names.map((n) => n.toLowerCase()))];
  let k = 1;
  while (k < 6 && new Set(clean.map((n) => prefix(n, k))).size < clean.length) k++;
  const cut = (n: string) => graphemes(n).slice(0, k).join('');
  return `${cut(a!)}·${cut(b!)}`;
}

/** Команды партии из игроков и раскладки: названия — pairName, игроки — полными именами. */
export function seatTeams(players: readonly string[], seats: Seats, userIds?: readonly (number | null)[]): Record<TeamId, Team> {
  const team = (t: TeamId): Team => {
    const out: Team = { name: pairName(players, seats[t]), players: [cleanName(players[seats[t][0]]!), cleanName(players[seats[t][1]]!)] };
    // Игроки с аккаунтом — и в паре (как у обычной партии), если хоть один выбран по аватарке.
    if (userIds?.some((id) => id !== null && id !== undefined)) out.userIds = [userIds[seats[t][0]] ?? null, userIds[seats[t][1]] ?? null];
    return out;
  };
  return { A: team('A'), B: team('B') };
}

/** Telegram id игроков круговой (по местам) или undefined, если никто не выбран по аватарке. */
export function cleanUserIds(userIds: readonly (number | null | undefined)[] | undefined): (number | null)[] | undefined {
  if (!userIds?.some((id) => typeof id === 'number')) return undefined;
  return Array.from({ length: ROUND_ROBIN_PLAYERS }, (_, i) => (typeof userIds[i] === 'number' ? userIds[i]! : null));
}

// ---------------------------------------------------------------------------------------------
// Деньги: платежи игроков, итоги и «кто кому»
// ---------------------------------------------------------------------------------------------

/** Платеж между игроками (индексы 0…3). */
export interface PlayerTransfer {
  from: number;
  to: number;
  amount: number;
  /** Подпись валюты, как в расчете партии. */
  currency: string;
}

/** Валюты сравниваем без пробелов по краям и без учета регистра (как у серий). */
const currencyKey = (c: string): string => c.trim().toLowerCase();

/**
 * Платежи игроков за партию круговой: сумма партии делится «по столько-то с игрока» — проигравший первой пары платит
 * первому победителю, второй — второму. Платить не за что (нет расчета, партия идет, без победителя) — пусто.
 */
export function playerTransfers(match: Match, state = computeMatch(match)): PlayerTransfer[] {
  const rr = match.roundRobin;
  const transfer = matchTransfer(match, state);
  if (!rr || !transfer) return [];
  const half = transfer.amount / 2;
  const losers = rr.seats[transfer.from];
  const winners = rr.seats[transfer.to];
  return [0, 1].map((i) => ({ from: losers[i]!, to: winners[i]!, amount: half, currency: transfer.currency }));
}

/** Итог по одной валюте: у каждого игрока + (получает) или − (отдает). */
export interface CurrencyBalance {
  currency: string;
  /** По игрокам (индексы 0…3); сумма всех — 0. */
  amounts: number[];
}

/** Платежи → итог каждого игрока по каждой валюте (взаимозачет). Валюты — в порядке появления. */
export function balances(transfers: readonly PlayerTransfer[], players = ROUND_ROBIN_PLAYERS): CurrencyBalance[] {
  const out: CurrencyBalance[] = [];
  for (const t of transfers) {
    let row = out.find((b) => currencyKey(b.currency) === currencyKey(t.currency));
    if (!row) out.push((row = { currency: t.currency.trim(), amounts: Array<number>(players).fill(0) }));
    row.amounts[t.from]! -= t.amount;
    row.amounts[t.to]! += t.amount;
  }
  return out;
}

/** Суммы — целые или с половинкой; сравниваем в сотых, чтобы не мешали ошибки округления. */
const cents = (n: number): number => Math.round(n * 100);

/**
 * Итоги игроков (+ получает, − отдает; сумма 0) → наименьшее число переводов. Игроков делим на как можно больше групп,
 * которые рассчитываются между собой (сумма группы — 0): в группе из k игроков хватает k − 1 перевода — от самого
 * большого долга к самому большому выигрышу. Всего переводов: (игроков с ненулевым итогом) − (групп) — меньше нельзя.
 */
export function minimalTransfers(amounts: readonly number[], currency: string): PlayerTransfer[] {
  const people = amounts.map((a, i) => ({ i, c: cents(a) })).filter((p) => p.c !== 0);
  const n = people.length;
  const full = (1 << n) - 1;
  const sum = (mask: number) => people.reduce((s, p, k) => (mask & (1 << k) ? s + p.c : s), 0);
  // best[mask] — наибольшее число групп с нулевой суммой, на которые делится mask; split — первая группа.
  const best = new Array<number>(full + 1).fill(-1);
  const split = new Array<number>(full + 1).fill(0);
  best[0] = 0;
  for (let mask = 1; mask <= full; mask++) {
    if (sum(mask) !== 0) continue;
    const low = mask & -mask;
    for (let sub = mask; sub > 0; sub = (sub - 1) & mask) {
      if (!(sub & low) || sum(sub) !== 0 || best[mask ^ sub]! < 0) continue;
      if (best[mask ^ sub]! + 1 > best[mask]!) {
        best[mask] = best[mask ^ sub]! + 1;
        split[mask] = sub;
      }
    }
  }
  const out: PlayerTransfer[] = [];
  for (let mask = full; mask > 0; mask ^= split[mask]!) {
    const group = people.filter((_, k) => split[mask]! & (1 << k)).map((p) => ({ ...p }));
    for (;;) {
      const debtor = group.filter((p) => p.c < 0).sort((a, b) => a.c - b.c || a.i - b.i)[0];
      const creditor = group.filter((p) => p.c > 0).sort((a, b) => b.c - a.c || a.i - b.i)[0];
      if (!debtor || !creditor) break;
      const pay = Math.min(-debtor.c, creditor.c);
      out.push({ from: debtor.i, to: creditor.i, amount: pay / 100, currency });
      debtor.c += pay;
      creditor.c -= pay;
    }
  }
  return out.sort((a, b) => a.from - b.from || a.to - b.to);
}

// ---------------------------------------------------------------------------------------------
// Итоги круговой
// ---------------------------------------------------------------------------------------------

/** Строка таблицы игроков. */
export interface PlayerRow {
  /** Индекс игрока (0…3). */
  player: number;
  name: string;
  /** Место с единицы: по победам, разнице очков, деньгам (первая валюта); все поровну — одно место на двоих. */
  place: number;
  /** Законченных партий с победителем. */
  played: number;
  wins: number;
  losses: number;
  /** Разница очков: сумма счета своей пары минус счет соперников по всем законченным партиям. */
  diff: number;
  /** Сколько раз выиграл с марсом (поставил марс). */
  marsWins: number;
  /** Сколько раз проиграл с марсом. */
  marsLosses: number;
  /** Итог по деньгам — по каждой валюте (+ получает, − отдает), в порядке валют круговой; нулевые тоже. */
  money: { currency: string; amount: number }[];
}

/** Партия круговой строкой: кто с кем, счет, победитель. */
export interface RoundRobinMatchRow {
  match: Match;
  /** Номер партии в круговой с единицы. */
  no: number;
  layout: LayoutIndex;
  /** Названия пар, как в партии. */
  names: Record<TeamId, string>;
  totals: Record<TeamId, number>;
  /** Победитель законченной партии; null — идет или без победителя. */
  winner: TeamId | null;
}

export interface RoundRobinSummary {
  id: string;
  /** Имена игроков — из самой поздней партии. */
  players: string[];
  /** Telegram id игроков по местам (выбраны по аватарке) — из самой поздней партии; нет — только имена. */
  userIds?: (number | null)[];
  /** Партии круговой по порядку игры. */
  matches: Match[];
  rows: RoundRobinMatchRow[];
  /** Правила и цель — заданы для всей круговой (из первой партии). */
  rules: Rules;
  /** Расчет — задан для всей круговой (из первой партии); null — без расчета. */
  stake: Stake | null;
  createdAt: number;
  lastActivity: number;
  /** Закончена вручную; null — идет. */
  closedAt: number | null;
  /** Таблица игроков по местам. */
  standings: PlayerRow[];
  /** Итог по деньгам по каждой валюте. */
  balances: CurrencyBalance[];
  /** Кто кому сколько: наименьшим числом переводов, по каждой валюте. */
  debts: PlayerTransfer[];
  /** Сколько раз играли каждый расклад (все партии, в том числе идущие). */
  layoutCounts: [number, number, number];
  /** Расклад последней партии; null — партий нет. */
  lastLayout: LayoutIndex | null;
  /** Какой расклад предлагаем следующим. */
  suggested: LayoutIndex;
  /** Незаконченная партия круговой (самая поздняя), если есть. */
  ongoing: Match | null;
  /** Лидер — единственный игрок на первом месте; null — партий нет или первое место делят. */
  leader: number | null;
}

/** Партии круговой по порядку игры. Созданные в один миг — в порядке, обратном списку (в сторе новые первыми). */
export function roundRobinMatches(matches: readonly Match[], id: string): Match[] {
  return matches
    .filter((m) => m.roundRobin?.id === id)
    .reverse()
    .sort((a, b) => a.createdAt - b.createdAt);
}

/** Закрыта ли круговая: самая поздняя отметка «Закончить» новее самой поздней «Возобновить». null — идет. */
export function closedAtOf(list: readonly Pick<Match, 'roundRobin'>[]): number | null {
  const closed = Math.max(0, ...list.map((m) => m.roundRobin?.closedAt ?? 0));
  const reopened = Math.max(0, ...list.map((m) => m.roundRobin?.reopenedAt ?? 0));
  return closed > 0 && closed > reopened ? closed : null;
}

/** Итоги круговой из списка партий. null — партий круговой нет (например, все удалили). */
export function roundRobinSummary(matches: readonly Match[], id: string): RoundRobinSummary | null {
  const list = roundRobinMatches(matches, id);
  if (list.length === 0) return null;
  const first = list[0]!;
  const last = list[list.length - 1]!;
  const players = last.roundRobin!.players.slice(0, ROUND_ROBIN_PLAYERS);
  const n = ROUND_ROBIN_PLAYERS;

  const stats = Array.from({ length: n }, () => ({ played: 0, wins: 0, losses: 0, diff: 0, marsWins: 0, marsLosses: 0 }));
  const transfers: PlayerTransfer[] = [];
  const layoutCounts: [number, number, number] = [0, 0, 0];
  const rows: RoundRobinMatchRow[] = list.map((m, i) => {
    const rr = m.roundRobin!;
    const state = computeMatch(m);
    const layout = layoutOf(rr.seats);
    layoutCounts[layout]++;
    const winner = m.finishedAt !== null ? state.winner : null;
    if (m.finishedAt !== null) {
      const mars = winner !== null && isMars(m, state);
      for (const t of ['A', 'B'] as const) {
        for (const p of rr.seats[t]) {
          const s = stats[p];
          if (!s) continue;
          s.diff += state.totals[t] - state.totals[other(t)];
          if (winner === null) continue;
          s.played++;
          if (winner === t) {
            s.wins++;
            if (mars) s.marsWins++;
          } else {
            s.losses++;
            if (mars) s.marsLosses++;
          }
        }
      }
      transfers.push(...playerTransfers(m, state));
    }
    return { match: m, no: i + 1, layout, names: { A: m.teams.A.name, B: m.teams.B.name }, totals: { ...state.totals }, winner };
  });

  const money = balances(transfers, n);
  // Места: по победам, затем по разнице очков, затем по деньгам (первая валюта круговой); все равно — одно место на двоих.
  const cash = (player: number) => money[0]?.amounts[player] ?? 0;
  const ranked = stats
    .map((s, player) => ({ player, ...s, cash: cash(player) }))
    .sort((a, b) => b.wins - a.wins || b.diff - a.diff || b.cash - a.cash || a.player - b.player);
  const standings: PlayerRow[] = [];
  ranked.forEach(({ cash: own, ...s }, i) => {
    const prev = standings[i - 1];
    const same = prev !== undefined && prev.wins === s.wins && prev.diff === s.diff && cents(cash(prev.player)) === cents(own);
    standings.push({
      ...s,
      name: cleanName(players[s.player] ?? defaultPlayerName(s.player)),
      place: same ? prev.place : i + 1,
      money: money.map((b) => ({ currency: b.currency, amount: b.amounts[s.player] ?? 0 })),
    });
  });

  const anyResult = stats.some((s) => s.played > 0);
  const leaders = standings.filter((r) => r.place === 1);
  const lastLayout = layoutOf(last.roundRobin!.seats);
  const ongoing = [...list].reverse().find((m) => m.finishedAt === null) ?? null;
  return {
    id,
    players,
    ...(cleanUserIds(last.roundRobin!.userIds) ? { userIds: cleanUserIds(last.roundRobin!.userIds) } : {}),
    matches: list,
    rows,
    rules: { ...first.rules },
    stake: first.stake ? { ...first.stake } : null,
    createdAt: first.createdAt,
    lastActivity: Math.max(...list.map(lastActivity)),
    closedAt: closedAtOf(list),
    standings,
    balances: money,
    debts: money.flatMap((b) => minimalTransfers(b.amounts, b.currency)),
    layoutCounts,
    lastLayout,
    suggested: suggestLayout(layoutCounts, lastLayout),
    ongoing,
    leader: anyResult && leaders.length === 1 ? leaders[0]!.player : null,
  };
}

/** Все круговые; последние по событиям — первыми. */
export function allRoundRobins(matches: readonly Match[]): RoundRobinSummary[] {
  const ids = [...new Set(matches.map((m) => m.roundRobin?.id).filter((id): id is string => Boolean(id)))];
  return ids.map((id) => roundRobinSummary(matches, id)!).sort((a, b) => b.lastActivity - a.lastActivity);
}

/** Круговая партии и номер партии в ней (с единицы). null — партия не из круговой. */
export function matchRoundRobin(matches: readonly Match[], match: Pick<Match, 'id' | 'roundRobin'>): { summary: RoundRobinSummary; no: number } | null {
  if (!match.roundRobin) return null;
  const summary = roundRobinSummary(matches, match.roundRobin.id);
  if (!summary) return null;
  return { summary, no: summary.matches.findIndex((m) => m.id === match.id) + 1 };
}

// ---------------------------------------------------------------------------------------------
// Новая партия круговой
// ---------------------------------------------------------------------------------------------

/** Все, что нужно стору, чтобы создать партию круговой. */
export interface RoundRobinMatchSetup {
  teams: Record<TeamId, Team>;
  rules: Rules;
  stake: Stake | null;
  firstDealer: TeamId;
  roundRobin: RoundRobinLink;
}

/** Пара, в которой сидит игрок. */
export const teamOf = (seats: Seats, player: number): TeamId => (seats.A.includes(player) ? 'A' : 'B');

/**
 * Первая партия круговой: игроки, расклад, кто сдает первым (пара), правила, цель и расчет.
 * Сдает первым первый игрок выбранной пары. Пустые имена — «Игрок N».
 */
export function firstRoundRobinMatch(
  id: string,
  players: readonly string[],
  layout: LayoutIndex,
  firstDealer: TeamId,
  rules: Rules,
  stake: Stake | null,
  /** Telegram id игроков по местам (выбраны по аватарке); нет — только имена. */
  userIds?: readonly (number | null)[],
  /** «Порядок за столом»: кто где сидит (по часовой) и кто сдает первым. Нет — сдает первый игрок пары firstDealer. */
  seating?: Seating,
): RoundRobinMatchSetup {
  const names = Array.from({ length: ROUND_ROBIN_PLAYERS }, (_, i) => cleanName(players[i] ?? '') || defaultPlayerName(i));
  const seats = LAYOUTS[layout]!;
  const ids = cleanUserIds(userIds);
  const table = seating && tableValid(seats, seating.table) && seating.table.includes(seating.dealer) ? seating : undefined;
  return {
    teams: seatTeams(names, seats, ids),
    rules: { ...rules },
    stake: stake ? { ...stake } : null,
    firstDealer: table ? teamOf(seats, table.dealer) : firstDealer,
    roundRobin: {
      id,
      players: names,
      seats: { A: [...seats.A], B: [...seats.B] },
      dealer: table ? table.dealer : seats[firstDealer][0],
      ...(table ? { table: [...table.table] } : {}),
      ...(ids ? { userIds: ids } : {}),
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Порядок за столом
// ---------------------------------------------------------------------------------------------

/** Кто где сидит (индексы игроков по часовой) и кто сдает первым (индекс игрока). */
export interface Seating {
  table: number[];
  dealer: number;
}

/** Стол подходит раскладу: 4 разных игрока, партнеры напротив (места 0/2 — одна пара, 1/3 — другая). */
export function tableValid(seats: Seats, table: readonly number[]): boolean {
  if (table.length !== ROUND_ROBIN_PLAYERS || new Set(table).size !== ROUND_ROBIN_PLAYERS) return false;
  const team = (seat: number) => teamOf(seats, table[seat]!);
  return team(0) === team(2) && team(1) === team(3) && team(0) !== team(1);
}

/**
 * Посадка по умолчанию для расклада: пара A — места 0 и 2, пара B — 1 и 3. swapped — второй вариант
 * (игроки пары B меняются местами). Других посадок с партнерами напротив нет (с точностью до поворота стола).
 */
export function defaultTable(layout: LayoutIndex, swapped = false): number[] {
  const { A, B } = LAYOUTS[layout]!;
  return swapped ? [A[0], B[1], A[1], B[0]] : [A[0], B[0], A[1], B[1]];
}

/** Второй вариант посадки: игроки на местах 1 и 3 меняются стульями. */
export function swapTable(table: readonly number[]): number[] {
  return [table[0]!, table[3]!, table[2]!, table[1]!];
}

/**
 * Кто из игроков сдавал каждую сдачу и кто сдает следующую — если в партии задан «Порядок за столом».
 * Очередь пар (с пересдачей после штрафа) — teamDealers из domain/match.ts; каждый раз, когда сдача переходит
 * к другой паре, колода уходит следующему по часовой. Нет стола — null (знаем только пару).
 */
export function playerDealers(
  rr: Pick<RoundRobinLink, 'table' | 'dealer' | 'seats' | 'players'> | undefined,
  teamDealers: { perHand: readonly TeamId[]; next: TeamId },
): { perHand: string[]; next: string } | null {
  if (!rr?.table || rr.dealer === undefined || !tableValid(rr.seats, rr.table)) return null;
  let seat = rr.table.indexOf(rr.dealer);
  if (seat < 0) return null;
  const seq = [...teamDealers.perHand, teamDealers.next];
  const names: string[] = [];
  for (let i = 0; i < seq.length; i++) {
    if (i > 0 && seq[i] !== seq[i - 1]) seat = (seat + 1) % ROUND_ROBIN_PLAYERS;
    names.push(rr.players[rr.table[seat]!]!);
  }
  return { perHand: names.slice(0, -1), next: names[names.length - 1]! };
}

/**
 * Следующая партия круговой с выбранным раскладом: те же игроки, правила, цель и расчет (заданы для всей круговой);
 * сдает следующий игрок по очереди (после того, кто сдавал первым в прошлой партии) — первой сдает его пара.
 */
export function nextRoundRobinMatch(summary: RoundRobinSummary, layout: LayoutIndex, seating?: Seating): RoundRobinMatchSetup {
  const last = summary.matches[summary.matches.length - 1]!;
  const rr = last.roundRobin!;
  const prevDealer = rr.dealer ?? rr.seats[last.firstDealer][0];
  const dealer = (prevDealer + 1) % ROUND_ROBIN_PLAYERS;
  const seats = LAYOUTS[layout]!;
  const ids = cleanUserIds(rr.userIds);
  const table = seating && tableValid(seats, seating.table) && seating.table.includes(seating.dealer) ? seating : undefined;
  const first = table ? table.dealer : dealer;
  return {
    teams: seatTeams(summary.players, seats, ids),
    rules: { ...summary.rules },
    stake: summary.stake ? { ...summary.stake } : null,
    firstDealer: teamOf(seats, first),
    roundRobin: {
      id: summary.id,
      players: [...summary.players],
      seats: { A: [...seats.A], B: [...seats.B] },
      dealer: first,
      ...(table ? { table: [...table.table] } : {}),
      ...(ids ? { userIds: ids } : {}),
    },
  };
}

/** В круговой включен «Порядок за столом» (у последней партии есть стол) — следующую партию тоже рассаживаем. */
export function usesTable(summary: Pick<RoundRobinSummary, 'matches'>): boolean {
  return summary.matches[summary.matches.length - 1]?.roundRobin?.table !== undefined;
}

/** Кто сдает первым в следующей партии по очереди (после того, кто сдавал первым в прошлой). */
export function nextFirstDealer(summary: Pick<RoundRobinSummary, 'matches'>): number {
  const last = summary.matches[summary.matches.length - 1]!;
  const rr = last.roundRobin!;
  return ((rr.dealer ?? rr.seats[last.firstDealer][0]) + 1) % ROUND_ROBIN_PLAYERS;
}

/** Названия пар расклада: «Вася·Петя» и «Дима·Коля». */
export function layoutNames(players: readonly string[], layout: LayoutIndex): Record<TeamId, string> {
  const seats = LAYOUTS[layout]!;
  return { A: pairName(players, seats.A), B: pairName(players, seats.B) };
}

/** Имена игроков различаются (без учета регистра и лишних пробелов); пустые — заменятся на «Игрок N». */
export function playersValid(players: readonly string[]): boolean {
  const names = players.map((p, i) => (cleanName(p) || defaultPlayerName(i)).toLowerCase());
  return new Set(names).size === names.length;
}

/** «Сыграть еще такую же»: что подставить в «Новую круговую» — те же игроки, правила (с целью) и расчет (копии). */
export function roundRobinTemplate(summary: Pick<RoundRobinSummary, 'players' | 'rules' | 'stake' | 'userIds'>): {
  players: string[];
  rules: Rules;
  stake: Stake | null;
  userIds?: (number | null)[];
} {
  return {
    players: [...summary.players],
    rules: { ...summary.rules },
    stake: summary.stake ? { ...summary.stake } : null,
    ...(summary.userIds ? { userIds: [...summary.userIds] } : {}),
  };
}
