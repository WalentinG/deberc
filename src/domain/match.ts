import { other, type TeamId } from './types';

/**
 * Какая команда сдаёт сдачу с номером handIndex (с нуля).
 * В игре 2 на 2 сдача переходит по кругу, а партнёры сидят напротив — значит команды чередуются.
 */
export function dealerOf(firstDealer: TeamId, handIndex: number): TeamId {
  return handIndex % 2 === 0 ? firstDealer : other(firstDealer);
}
