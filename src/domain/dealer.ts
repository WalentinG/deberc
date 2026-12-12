import { dealers } from './match';
import { playerDealers } from './roundRobin';
import type { Match, TeamId } from './types';

/**
 * Кто сдаёт: пара (всегда) и игрок — если в круговой задан «Порядок за столом» (иначе null).
 * perHand — кто сдавал каждую сдачу; next — кто сдаёт следующую.
 */
export function matchDealers(match: Pick<Match, 'firstDealer' | 'hands' | 'rules' | 'roundRobin'> & Partial<Pick<Match, 'seating' | 'teams'>>): {
  perHand: TeamId[];
  next: TeamId;
  players: { perHand: string[]; next: string } | null;
} {
  const teams = dealers(match.firstDealer, match.hands, match.rules);
  return { ...teams, players: playerDealers(match.roundRobin ?? seatingLink(match), teams) };
}

/** Обычная партия игроками: её посадка — как у круговой (игроки [A1, A2, B1, B2], пары 0·1 и 2·3). */
export function seatingLink(match: Partial<Pick<Match, 'seating' | 'teams'>>) {
  if (!match.seating || !match.teams) return undefined;
  return {
    table: match.seating.table,
    dealer: match.seating.dealer,
    seats: { A: [0, 1] as [number, number], B: [2, 3] as [number, number] },
    players: [...match.teams.A.players, ...match.teams.B.players],
  };
}
