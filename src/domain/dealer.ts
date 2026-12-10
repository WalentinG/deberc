import { dealers } from './match';
import { playerDealers } from './roundRobin';
import type { Match, TeamId } from './types';

/**
 * Кто сдаёт: пара (всегда) и игрок — если в круговой задан «Порядок за столом» (иначе null).
 * perHand — кто сдавал каждую сдачу; next — кто сдаёт следующую.
 */
export function matchDealers(match: Pick<Match, 'firstDealer' | 'hands' | 'rules' | 'roundRobin'>): {
  perHand: TeamId[];
  next: TeamId;
  players: { perHand: string[]; next: string } | null;
} {
  const teams = dealers(match.firstDealer, match.hands, match.rules);
  return { ...teams, players: playerDealers(match.roundRobin, teams) };
}
