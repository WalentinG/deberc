// Помощники для тестов компонентов и экранов (jsdom + Testing Library).

import { render, screen, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { App } from '../App';
import { useStore, type Screen } from '../store';
import { preloadScreens } from '../screens/lazy';
import { openScreen, resetStore } from './store';

// Отложенные экраны (screens/lazy.tsx) в тестах загружены заранее — рисуются сразу, как обычные.
await preloadScreens();

export { screen, within };

/** Рендерит всё приложение на нужном экране (под ним — главная). Стор к этому моменту уже подготовлен (seedMatch и т.п.). */
export function renderApp(at?: Screen, ...then: Screen[]): UserEvent {
  if (at) openScreen(at);
  // Следующие экраны открываются «поверх» — «Назад» вернёт на предыдущий.
  for (const next of then) useStore.getState().go(next);
  render(<App />);
  return userEvent.setup({ delay: null });
}

/** Сброс стора перед тестом экрана. */
export const freshApp = resetStore;

export const store = () => useStore.getState();
export const currentScreen = () => store().stack[store().stack.length - 1]!;
export const matchById = (id: string) => store().matches.find((m) => m.id === id)!;

/** Кнопка по точному тексту/aria-label. */
export const button = (name: string | RegExp) => screen.getByRole('button', { name });
export const queryButton = (name: string | RegExp) => screen.queryByRole('button', { name });

/** Нажата ли кнопка-переключатель (aria-pressed). */
export const isOn = (el: HTMLElement) => el.getAttribute('aria-pressed') === 'true';

/** Группа кнопок (SegmentedControl, Stepper, Keypad) по подписи. */
export const group = (label: string) => within(screen.getByRole('group', { name: label }));
