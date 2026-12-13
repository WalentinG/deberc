import { isMars, isMarsScore } from './mars';
import { computeMatch, type MatchState } from './scoring';
import { other, type Match, type Stake, type StakeMode, type TeamId } from './types';

// «Расчет» — кто кому сколько должен в конце партии на интерес. Чистые функции; правило — в docs/RULES.md.
//
//   «за очки»:   base = округлить(разница итоговых счетов × amount / perPoints)   — до целого, половина — вверх
//   «за партию»: base = matchAmount                                               — от разницы не зависит
//   total = base            (марса нет или mars: 'none')
//         = base × 2        (марс, mars: 'double')
//         = base + marsBonus (марс, mars: 'bonus')
//   с игрока = total / 2 (пара на пару)

/** Расчет, который предлагаем, когда игрок включает его впервые: 1 грн за 10 очков, марс ×2. */
export const DEFAULT_STAKE: Stake = { amount: 1, perPoints: 10, mars: 'double', marsBonus: 100, currency: 'грн' };

/** Способы расчета — в том порядке, как на экране. */
export const STAKE_MODES: readonly StakeMode[] = ['points', 'match'];

/** Цена партии, которую предлагаем, когда «за партию» выбирают впервые. */
export const DEFAULT_MATCH_AMOUNT = 100;

/** Способ расчета; в старых сохранениях поля нет — это «за очки». */
export const stakeMode = (stake: Pick<Stake, 'mode'>): StakeMode => (stake.mode === 'match' ? 'match' : 'points');

/** Цена партии для «за партию»; не задана — та, что предлагаем по умолчанию. */
export const matchPrice = (stake: Pick<Stake, 'matchAmount'>): number =>
  typeof stake.matchAmount === 'number' ? stake.matchAmount : DEFAULT_MATCH_AMOUNT;

/** За сколько очков платим — варианты на экране. */
export const STAKE_PER_POINTS = [1, 10, 100] as const;

/**
 * Расчет задан и по нему можно считать. «За очки» — ставка и «за сколько очков» положительные;
 * «за партию» — положительная цена партии (ставка за очки тогда не важна).
 */
export function isStakeValid(stake: Stake | null | undefined): stake is Stake {
  if (!stake) return false;
  const priced = stakeMode(stake) === 'match' ? matchPrice(stake) > 0 : stake.amount > 0 && stake.perPoints > 0;
  return priced && (stake.mars !== 'bonus' || stake.marsBonus >= 0);
}

/** Сумма по расчету для разницы в очках. */
export interface StakeSum {
  /** Каким способом считали: за очки или за партию. */
  mode: StakeMode;
  /** Разница итоговых счетов (при «за партию» на сумму не влияет). */
  points: number;
  /** Сумма без марса: за разницу (округленная до целого) или цена партии. */
  base: number;
  /** Был ли марс (по счету — даже если расчет его не учитывает). */
  mars: boolean;
  /** Сколько марс добавил к сумме: base при «×2», marsBonus при «+ сумма», 0 — если не учитывается или марса нет. */
  marsExtra: number;
  /** Сколько проигравшая пара платит победившей. */
  total: number;
  /** Доля каждого игрока (пара на пару): total / 2 — может быть с половинкой. */
  perPlayer: number;
}

export interface Settlement extends StakeSum {
  /** Кто платит — проигравшая пара. */
  from: TeamId;
  /** Кому — победители. */
  to: TeamId;
}

/**
 * Платеж за одну партию: кто кому сколько и в какой валюте. Из таких платежей складывается расчет за серию партий
 * (суммируем по парам и валютам, встречные — взаимозачетом).
 */
export interface Transfer {
  /** Кто платит. */
  from: TeamId;
  /** Кому. */
  to: TeamId;
  /** Сколько — неотрицательное число. */
  amount: number;
  /** Подпись валюты, как в расчете партии («грн»); разные валюты между собой не складываются. */
  currency: string;
}

/** Валюта расчета — выбор из трех; по умолчанию гривны. */
export const STAKE_CURRENCIES = ['грн', 'коп', '$'];

/** Сумма по расчету: разница итоговых счетов и был ли марс. */
export function stakeSum(stake: Stake, points: number, mars: boolean): StakeSum {
  // Разница не кратна perPoints — считаем пропорционально и округляем сумму до целого (половина — вверх).
  // Округляем ДО марса: тогда base, marsExtra и total — целые и сходятся между собой.
  // «За партию» — цена фиксированная, разница нужна только для справки.
  const mode = stakeMode(stake);
  const base = mode === 'match' ? matchPrice(stake) : Math.round((Math.max(0, points) * stake.amount) / stake.perPoints);
  const marsExtra = !mars ? 0 : stake.mars === 'double' ? base : stake.mars === 'bonus' ? stake.marsBonus : 0;
  const total = base + marsExtra;
  return { mode, points: Math.max(0, points), base, mars, marsExtra, total, perPlayer: total / 2 };
}

/**
 * Кто кому сколько должен. Только для законченной партии с победителем и с расчетом; иначе null.
 * Счет — итоговый (computeMatch): с начальным счетом и штрафами, минус у проигравших увеличивает разницу.
 * Марс — общей проверкой isMars, той же, что дает ачивку.
 */
export function settlement(
  match: Pick<Match, 'hands' | 'rules' | 'start' | 'finishedAt' | 'stake'>,
  state: MatchState = computeMatch(match),
): Settlement | null {
  if (!isStakeValid(match.stake) || match.finishedAt === null || state.winner === null) return null;
  const to = state.winner;
  const from = other(to);
  return { from, to, ...stakeSum(match.stake, state.totals[to] - state.totals[from], isMars(match, state)) };
}

/**
 * Партия → кто кому сколько в какой валюте. null — платить не за что: расчета нет, партия идет или кончилась без победителя.
 * Чистая функция поверх `settlement`: способ («за очки» / «за партию») и марс уже учтены в сумме.
 */
export function matchTransfer(
  match: Pick<Match, 'hands' | 'rules' | 'start' | 'finishedAt' | 'stake'>,
  state: MatchState = computeMatch(match),
): Transfer | null {
  const settled = settlement(match, state);
  if (!settled || !match.stake) return null;
  return { from: settled.from, to: settled.to, amount: settled.total, currency: match.stake.currency.trim() };
}

/** Примеры для «за партию»: сколько платят проигравшие без марса и с марсом (одинаково, если марс не учитывается). */
export function matchStakeExample(stake: Stake | null | undefined): { plain: StakeSum; mars: StakeSum } | null {
  if (!isStakeValid(stake) || stakeMode(stake) !== 'match') return null;
  return { plain: stakeSum(stake, 0, false), mars: stakeSum(stake, 0, true) };
}

/** Примеры для экрана новой партии («за очки»): обычная победа и победа с марсом — «1001 : 700 → 30», «1001 : 400 → 120». */
export function stakeExamples(stake: Stake | null | undefined, target: number): { winner: number; loser: number; sum: StakeSum }[] {
  if (!isStakeValid(stake) || stakeMode(stake) !== 'points' || !(target > 0)) return [];
  const round10 = (n: number) => Math.round(n / 10) * 10;
  return [round10(target * 0.7), round10(target * 0.4)].map((loser) => ({
    winner: target,
    loser,
    sum: stakeSum(stake, target - loser, isMarsScore(loser, target)),
  }));
}
