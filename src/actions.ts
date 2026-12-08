// Действия с подтверждением, общие для нескольких экранов.

import { computeMatch } from './domain/scoring';
import type { Match } from './domain/types';
import { useStore } from './store';
import { confirmAction, haptic } from './telegram';

/** Спрашивает подтверждение и удаляет партию. onDeleted — например, вернуться на главную. */
export function askDeleteMatch(match: Match, onDeleted?: () => void): void {
  const { totals } = computeMatch(match);
  const { A, B } = match.teams;
  const what = match.hands.length === 0 ? 'пустую партию' : `партию ${A.name} ${totals.A} : ${totals.B} ${B.name}`;
  confirmAction(`Удалить ${what}? Это нельзя отменить.`, () => {
    useStore.getState().deleteMatch(match.id);
    haptic.warning();
    onDeleted?.();
  });
}
