import { other, RULE_DEFAULTS, type HandInput, type Rules, type TeamId } from './types';

/**
 * Какая команда сдаёт сдачу с номером handIndex (с нуля), если очередь сдвигается каждую сдачу.
 * В игре 2 на 2 сдача переходит по кругу, а партнёры сидят напротив — значит команды чередуются.
 */
export function dealerOf(firstDealer: TeamId, handIndex: number): TeamId {
  return handIndex % 2 === 0 ? firstDealer : other(firstDealer);
}


/**
 * Кто сдавал каждую сдачу и кто сдаёт следующую.
 * Штраф с пометкой «Пересдача» (`penalty.redeal`) — очередь не сдвигается, сдаёт тот же.
 * Старые сдачи без пометки: «только штраф» + правило `penaltyRedeal: 'same'` (по умолчанию) — тот же.
 */
export function dealers(
  firstDealer: TeamId,
  hands: readonly { input: HandInput }[],
  rules: Pick<Rules, 'penaltyRedeal'>,
): { perHand: TeamId[]; next: TeamId } {
  const legacySame = (rules.penaltyRedeal ?? RULE_DEFAULTS.penaltyRedeal) === 'same';
  const sameDealer = (input: HandInput) =>
    Boolean(input.penalty && (input.penalty.redeal ?? (legacySame && !input.penalty.withScore)));
  let current = firstDealer;
  const perHand: TeamId[] = [];
  for (const h of hands) {
    perHand.push(current);
    if (!sameDealer(h.input)) current = other(current);
  }
  return { perHand, next: current };
}
