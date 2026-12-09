import { t } from './i18n';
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
  initDataUnsafe?: { user?: { id: number; first_name: string; username?: string; language_code?: string } };
  BackButton: TelegramBackButton;
  HapticFeedback: TelegramHaptic;
  onEvent(event: 'themeChanged', cb: () => void): void;
  setHeaderColor?(color: string): void;
  setBackgroundColor?(color: string): void;
  isVersionAtLeast?(version: string): boolean;
  disableVerticalSwipes?(): void;
  showAlert?(message: string): void;
  showConfirm?(message: string, cb: (ok: boolean) => void): void;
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
  // Свайп вниз по приложению не должен сворачивать его в чат с ботом (Bot API 7.7+).
  if (tg?.isVersionAtLeast?.('7.7')) tg.disableVerticalSwipes?.();
}

// Вибрацию можно выключить в настройках; App синхронизирует флаг со стором.
let hapticsEnabled = true;
export function setHapticsEnabled(on: boolean): void {
  hapticsEnabled = on;
}

const hf = () => (hapticsEnabled ? tg?.HapticFeedback : undefined);

export const haptic = {
  tap: () => hf()?.impactOccurred('light'),
  success: () => hf()?.notificationOccurred('success'),
  warning: () => hf()?.notificationOccurred('warning'),
};

// Всплывающие окна Telegram появились в версии 6.2; в браузере — обычные alert/confirm.
const hasPopups = isInTelegram && Boolean(tg?.isVersionAtLeast?.('6.2'));

/** Короткое сообщение пользователю (например, «скоро» для ещё не готовых функций). */
export function notify(message: string): void {
  message = t(message);
  if (hasPopups && tg?.showAlert) tg.showAlert(message);
  else window.alert(message);
}

/** Спрашивает подтверждение и вызывает onOk, если пользователь согласился. */
export function confirmAction(message: string, onOk: () => void): void {
  if (hasPopups && tg?.showConfirm) tg.showConfirm(message, (ok) => ok && onOk());
  else if (window.confirm(message)) onOk();
}
