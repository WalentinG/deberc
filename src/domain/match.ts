import { other, RULE_DEFAULTS, type HandInput, type Rules, type TeamId } from './types';

/**
 * Какая команда сдаёт сдачу с номером handIndex (с нуля), если очередь сдвигается каждую сдачу.
 * В игре 2 на 2 сдача переходит по кругу, а партнёры сидят напротив — значит команды чередуются.
 */
export function dealerOf(firstDealer: TeamId, handIndex: number): TeamId {
  return handIndex % 2 === 0 ? firstDealer : other(firstDealer);
}

/** Сдача — «только штраф» (пересдача, очки не пишутся). */
const isRedeal = (input: HandInput) => Boolean(input.penalty && !input.penalty.withScore);

/**
 * Кто сдавал каждую сдачу и кто сдаёт следующую.
 * После пересдачи из-за штрафа очередь зависит от правила `penaltyRedeal`:
 * 'same' — пересдаёт тот же (очередь не сдвигается), 'next' — сдаёт следующий.
 */
export function dealers(
  firstDealer: TeamId,
  hands: readonly { input: HandInput }[],
  rules: Pick<Rules, 'penaltyRedeal'>,
): { perHand: TeamId[]; next: TeamId } {
  const same = (rules.penaltyRedeal ?? RULE_DEFAULTS.penaltyRedeal) === 'same';
  let current = firstDealer;
  const perHand: TeamId[] = [];
  for (const h of hands) {
    perHand.push(current);
    if (!(same && isRedeal(h.input))) current = other(current);
  }
  return { perHand, next: current };
}
