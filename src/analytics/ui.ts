// Общие хелперы для действий интерфейса: значки и меню «⋯» (ActionBar / ActionSheet), окна подтверждения.
// Подпись превращается в ключ словаря (uiKey) — имён команд и игроков в событии нет.

import { useStore } from '../store';
import { track } from './core';
import { uiKey } from './uiKey';

export const currentScreenName = (): string => {
  const stack = useStore.getState().stack;
  return stack[stack.length - 1]?.name ?? 'home';
};

/** Нажали значок вверху экрана или пункт меню «⋯». */
export function trackAction(label: string, surface: 'bar' | 'menu'): void {
  track('ui_action', { action: uiKey(label), surface, screen: currentScreenName() });
}

/** Ответили в окне подтверждения. */
export function trackDialog(title: string, answer: 'ok' | 'cancel' | 'dismiss'): void {
  track('dialog_answered', { dialog: uiKey(title), answer, screen: currentScreenName() });
}
