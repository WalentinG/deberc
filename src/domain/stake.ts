import { isMars, isMarsScore } from './mars';
import { computeMatch, type MatchState } from './scoring';
import { other, type Match, type Stake, type StakeMode, type TeamId } from './types';

// «Расчёт» — кто кому сколько должен в конце партии на интерес. Чистые функции; правило — в docs/RULES.md.
//
//   «за очки»:   base = округлить(разница итоговых счётов × amount / perPoints)   — до целого, половина — вверх
//   «за партию»: base = matchAmount                                               — от разницы не зависит
//   total = base            (марса нет или mars: 'none')
//         = base × 2        (марс, mars: 'double')
//         = base + marsBonus (марс, mars: 'bonus')
//   с игрока = total / 2 (пара на пару)

/** Расчёт, который предлагаем, когда игрок включает его впервые: 1 грн за 10 очков, марс ×2. */
export const DEFAULT_STAKE: Stake = { amount: 1, perPoints: 10, mars: 'double', marsBonus: 100, currency: 'грн' };

/** Способы расчёта — в том порядке, как на экране. */
export const STAKE_MODES: readonly StakeMode[] = ['points', 'match'];

/** Цена партии, которую предлагаем, когда «за партию» выбирают впервые. */
export const DEFAULT_MATCH_AMOUNT = 100;

/** Способ расчёта; в старых сохранениях поля нет — это «за очки». */
export const stakeMode = (stake: Pick<Stake, 'mode'>): StakeMode => (stake.mode === 'match' ? 'match' : 'points');

/** Цена партии для «за партию»; не задана — та, что предлагаем по умолчанию. */
export const matchPrice = (stake: Pick<Stake, 'matchAmount'>): number =>
  typeof stake.matchAmount === 'number' ? stake.matchAmount : DEFAULT_MATCH_AMOUNT;

/** За сколько очков платим — варианты на экране. */
export const STAKE_PER_POINTS = [1, 10, 100] as const;

/**
 * Расчёт задан и по нему можно считать. «За очки» — ставка и «за сколько очков» положительные;
 * «за партию» — положительная цена партии (ставка за очки тогда не важна).
 */
export function isStakeValid(stake: Stake | null | undefined): stake is Stake {
  if (!stake) return false;
  const priced = stakeMode(stake) === 'match' ? matchPrice(stake) > 0 : stake.amount > 0 && stake.perPoints > 0;
  return priced && (stake.mars !== 'bonus' || stake.marsBonus >= 0);
}

/** Сумма по расчёту для разницы в очках. */
export interface StakeSum {
  /** Каким способом считали: за очки или за партию. */
  mode: StakeMode;
  /** Разница итоговых счётов (при «за партию» на сумму не влияет). */
  points: number;
  /** Сумма без марса: за разницу (округлённая до целого) или цена партии. */
  base: number;
  /** Был ли марс (по счёту — даже если расчёт его не учитывает). */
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
 * Платёж за одну партию: кто кому сколько и в какой валюте. Из таких платежей складывается расчёт за серию партий
 * (суммируем по парам и валютам, встречные — взаимозачётом).
 */
export interface Transfer {
  /** Кто платит. */
  from: TeamId;
  /** Кому. */
  to: TeamId;
  /** Сколько — неотрицательное число. */
  amount: number;
  /** Подпись валюты, как в расчёте партии («грн»); разные валюты между собой не складываются. */
  currency: string;
}

/** Сумма до копеек (без хвостов плавающей точки): 63.900000001 → 63.9. */
export const roundMoney = (n: number): number => Math.round(n * 100 + Number.EPSILON) / 100;

/** Сумма по расчёту: разница итоговых счётов и был ли марс. */
export function stakeSum(stake: Stake, points: number, mars: boolean): StakeSum {
  // Разница не кратна perPoints — считаем пропорционально и округляем (половина — вверх): ставка целая — до целого,
  // как всегда; ставка с копейками (0,15 грн за очко) — до копеек. Округляем ДО марса: тогда base, marsExtra и total сходятся.
  // «За партию» — цена фиксированная, разница нужна только для справки.
  const mode = stakeMode(stake);
  const raw = (Math.max(0, points) * stake.amount) / stake.perPoints;
  const base = mode === 'match' ? matchPrice(stake) : Number.isInteger(stake.amount) ? Math.round(raw) : roundMoney(raw);
  const marsExtra = !mars ? 0 : stake.mars === 'double' ? base : stake.mars === 'bonus' ? stake.marsBonus : 0;
  const total = roundMoney(base + marsExtra);
  return { mode, points: Math.max(0, points), base, mars, marsExtra, total, perPlayer: total / 2 };
}

/**
 * Кто кому сколько должен. Только для законченной партии с победителем и с расчётом; иначе null.
 * Счёт — итоговый (computeMatch): с начальным счётом и штрафами, минус у проигравших увеличивает разницу.
 * Марс — общей проверкой isMars, той же, что даёт ачивку.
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
 * Партия → кто кому сколько в какой валюте. null — платить не за что: расчёта нет, партия идёт или кончилась без победителя.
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
