import { isMars, isMarsScore } from './mars';
import { computeMatch, type MatchState } from './scoring';
import { other, type Match, type Stake, type TeamId } from './types';

// «Расчёт» — кто кому сколько должен в конце партии на интерес. Чистые функции; правило — в docs/RULES.md.
//
//   base  = округлить(разница итоговых счётов × amount / perPoints)   — до целого, половина — вверх
//   total = base            (марса нет или mars: 'none')
//         = base × 2        (марс, mars: 'double')
//         = base + marsBonus (марс, mars: 'bonus')
//   с игрока = total / 2 (пара на пару)

/** Расчёт, который предлагаем, когда игрок включает его впервые: 1 грн за 10 очков, марс ×2. */
export const DEFAULT_STAKE: Stake = { amount: 1, perPoints: 10, mars: 'double', marsBonus: 100, currency: 'грн' };

/** За сколько очков платим — варианты на экране. */
export const STAKE_PER_POINTS = [1, 10, 100] as const;

/** Расчёт задан и по нему можно считать: ставка и «за сколько очков» — положительные числа. */
export function isStakeValid(stake: Stake | null | undefined): stake is Stake {
  return !!stake && stake.amount > 0 && stake.perPoints > 0 && (stake.mars !== 'bonus' || stake.marsBonus >= 0);
}

/** Сумма по расчёту для разницы в очках. */
export interface StakeSum {
  /** Разница итоговых счётов. */
  points: number;
  /** Сумма за разницу, уже округлённая до целого (без марса). */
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

/** Сумма по расчёту: разница итоговых счётов и был ли марс. */
export function stakeSum(stake: Stake, points: number, mars: boolean): StakeSum {
  // Разница не кратна perPoints — считаем пропорционально и округляем сумму до целого (половина — вверх).
  // Округляем ДО марса: тогда base, marsExtra и total — целые и сходятся между собой.
  const base = Math.round((Math.max(0, points) * stake.amount) / stake.perPoints);
  const marsExtra = !mars ? 0 : stake.mars === 'double' ? base : stake.mars === 'bonus' ? stake.marsBonus : 0;
  const total = base + marsExtra;
  return { points: Math.max(0, points), base, mars, marsExtra, total, perPlayer: total / 2 };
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

/** Примеры для экрана новой партии: обычная победа и победа с марсом — «1001 : 700 → 30», «1001 : 400 → 120». */
export function stakeExamples(stake: Stake | null | undefined, target: number): { winner: number; loser: number; sum: StakeSum }[] {
  if (!isStakeValid(stake) || !(target > 0)) return [];
  const round10 = (n: number) => Math.round(n / 10) * 10;
  return [round10(target * 0.7), round10(target * 0.4)].map((loser) => ({
    winner: target,
    loser,
    sum: stakeSum(stake, target - loser, isMarsScore(loser, target)),
  }));
}
