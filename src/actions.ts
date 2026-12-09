// Действия с подтверждением, общие для нескольких экранов.

import { computeMatch } from './domain/scoring';
import type { Match } from './domain/types';
import { useStore } from './store';
import { haptic } from './telegram';

/** Спрашивает подтверждение и удаляет партию. onDeleted — например, вернуться на главную. */
export function askDeleteMatch(match: Match, onDeleted?: () => void): void {
  const { totals } = computeMatch(match);
  const { A, B } = match.teams;
  useStore.getState().ask({
    title: 'Удалить партию?',
    text: match.hands.length === 0 ? 'Партия пустая.' : `${A.name} ${totals.A} : ${totals.B} ${B.name}. Это нельзя отменить.`,
    okLabel: 'Удалить',
    danger: true,
    onOk: () => {
      useStore.getState().deleteMatch(match.id);
      haptic.warning();
      onDeleted?.();
    },
  });
}
