// Тонкая обёртка над Telegram WebApp. Приложение должно работать и в обычном браузере (для разработки),
// поэтому все вызовы — через optional chaining.

interface TelegramBackButton {
  show(): void;
  hide(): void;
  onClick(cb: () => void): void;
  offClick(cb: () => void): void;
}

interface TelegramHaptic {
  impactOccurred(style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft'): void;
  notificationOccurred(type: 'error' | 'success' | 'warning'): void;
  selectionChanged(): void;
}

export interface TelegramWebApp {
  ready(): void;
  expand(): void;
  colorScheme: 'light' | 'dark';
  themeParams: Record<string, string | undefined>;
  initDataUnsafe?: { user?: { id: number; first_name: string; username?: string } };
  BackButton: TelegramBackButton;
  HapticFeedback: TelegramHaptic;
  onEvent(event: 'themeChanged', cb: () => void): void;
  setHeaderColor?(color: string): void;
  setBackgroundColor?(color: string): void;
}

declare global {
  interface Window {
    Telegram?: { WebApp?: TelegramWebApp };
  }
}

export const tg: TelegramWebApp | undefined = window.Telegram?.WebApp;

/** true, если открыто внутри Telegram (есть initData). */
export const isInTelegram = Boolean(tg && (tg as unknown as { initData?: string }).initData);

export function initTelegram(): void {
  tg?.ready();
  tg?.expand();
}

export const haptic = {
  tap: () => tg?.HapticFeedback?.impactOccurred('light'),
  success: () => tg?.HapticFeedback?.notificationOccurred('success'),
  warning: () => tg?.HapticFeedback?.notificationOccurred('warning'),
};
