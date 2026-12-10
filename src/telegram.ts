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

/** Облачное хранилище Telegram (Bot API 6.9+): до 1024 ключей, значение до 4096 символов, ответы — колбэками. */
export interface TelegramCloudStorage {
  setItem(key: string, value: string, cb?: (error: string | null, stored?: boolean) => void): void;
  getItems(keys: string[], cb: (error: string | null, values?: Record<string, string>) => void): void;
  removeItems(keys: string[], cb?: (error: string | null, removed?: boolean) => void): void;
  getKeys(cb: (error: string | null, keys?: string[]) => void): void;
}

export interface TelegramWebApp {
  ready(): void;
  /** Версия Bot API клиента («8.0») и платформа («ios», «android», «tdesktop»…) — для аналитики. */
  version?: string;
  platform?: string;
  expand(): void;
  colorScheme: 'light' | 'dark';
  themeParams: Record<string, string | undefined>;
  /** Подписанные данные запуска (для входа на сервер); '' или нет — открыто не из Telegram. */
  initData?: string;
  initDataUnsafe?: {
    user?: { id: number; first_name: string; last_name?: string; username?: string; language_code?: string; photo_url?: string };
    /** Параметр из ссылки t.me/<бот>/<приложение>?startapp=<…> — у нас код приглашения. */
    start_param?: string;
  };
  /** Сканер QR (Bot API 6.4+): колбэк получает текст; вернуть true — закрыть сканер. */
  showScanQrPopup?(params: { text?: string }, cb?: (text: string) => boolean | void): void;
  closeScanQrPopup?(): void;
  BackButton: TelegramBackButton;
  HapticFeedback: TelegramHaptic;
  CloudStorage?: TelegramCloudStorage;
  onEvent(event: string, cb: (payload?: unknown) => void): void;
  offEvent?(event: string, cb: (payload?: unknown) => void): void;
  /** Полноэкранный режим (Bot API 8.0+). */
  isFullscreen?: boolean;
  /** Отступы от выреза экрана и от кнопок Telegram (Bot API 8.0+), в пикселях. */
  safeAreaInset?: { top: number; bottom: number; left: number; right: number };
  contentSafeAreaInset?: { top: number; bottom: number; left: number; right: number };
  requestFullscreen?(): void;
  exitFullscreen?(): void;
  /** Ярлык на главном экране телефона (Bot API 8.0+). */
  addToHomeScreen?(): void;
  checkHomeScreenStatus?(cb?: (status: HomeScreenStatus) => void): void;
  setHeaderColor?(color: string): void;
  setBackgroundColor?(color: string): void;
  /** Цвет полосы под приложением (где MainButton), Bot API 7.10+. */
  setBottomBarColor?(color: string): void;
  isVersionAtLeast?(version: string): boolean;
  disableVerticalSwipes?(): void;
  showAlert?(message: string): void;
  showConfirm?(message: string, cb: (ok: boolean) => void): void;
  /** Открывает ссылку t.me внутри Telegram (например, «Поделиться» — t.me/share/url). */
  openTelegramLink?(url: string): void;
  /** Открывает внешнюю ссылку в браузере, не закрывая приложение. */
  openLink?(url: string): void;
}

export type HomeScreenStatus = 'unsupported' | 'unknown' | 'added' | 'missed';

declare global {
  interface Window {
    Telegram?: { WebApp?: TelegramWebApp };
  }
}

export const tg: TelegramWebApp | undefined = window.Telegram?.WebApp;

/** true, если открыто внутри Telegram (есть initData). */
export const isInTelegram = Boolean(tg?.initData);

/** Облачное хранилище — только внутри Telegram 6.9+; в браузере и старых клиентах его нет (остаётся localStorage). */
export const cloudStorage: TelegramCloudStorage | undefined =
  isInTelegram && tg?.isVersionAtLeast?.('6.9') ? tg?.CloudStorage : undefined;

export function initTelegram(): void {
  tg?.ready();
  tg?.expand();
  // Свайп вниз по приложению не должен сворачивать его в чат с ботом (Bot API 7.7+).
  if (tg?.isVersionAtLeast?.('7.7')) tg.disableVerticalSwipes?.();
}

/** Схема Telegram; вне Telegram — схема системы (prefers-color-scheme). */
export function systemScheme(): 'light' | 'dark' {
  if (tg?.colorScheme) return tg.colorScheme;
  return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/**
 * Красит шапку, фон и нижнюю полосу Telegram под приложение — чтобы над тёмным приложением не было светлой шапки
 * (схему можно выбрать в «Оформлении» не такой, как у Telegram). Методы — только там, где клиент их знает:
 * фон — 6.1+, шапка любым цветом — 6.9+, нижняя полоса — 7.10+.
 */
export function paintTelegramChrome(color: string): void {
  if (!tg) return;
  const atLeast = (v: string) => Boolean(tg?.isVersionAtLeast?.(v));
  if (atLeast('6.1')) tg.setBackgroundColor?.(color);
  if (atLeast('6.9')) tg.setHeaderColor?.(color);
  if (atLeast('7.10')) tg.setBottomBarColor?.(color);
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

/** Короткое сообщение пользователю (например, «Скопировано»). */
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

/**
 * «Поделиться» средствами Telegram: открывает выбор чата с готовым текстом (и ссылкой на приложение).
 * false — мы не в Telegram или клиент этого не умеет: вызывающий выбирает другой способ.
 */
export function shareViaTelegram(text: string, url: string): boolean {
  if (!isInTelegram || !tg?.openTelegramLink) return false;
  tg.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`);
  return true;
}

/** Открывает ссылку: в Telegram — его средствами (t.me — внутри Telegram), в браузере — в новой вкладке. */
export function openExternal(url: string): void {
  if (isInTelegram && url.startsWith('https://t.me/') && tg?.openTelegramLink) tg.openTelegramLink(url);
  else if (isInTelegram && tg?.openLink) tg.openLink(url);
  else window.open(url, '_blank', 'noopener');
}

// ---------- Bot API 8.0: полноэкранный режим и ярлык на главном экране ----------

const hasApi8 = () => isInTelegram && Boolean(tg?.isVersionAtLeast?.('8.0'));

/** Полноэкранный режим поддерживается этим клиентом Telegram. */
export const supportsFullscreen = (): boolean => hasApi8() && typeof tg?.requestFullscreen === 'function';

/** Включает или выключает полноэкранный режим (если поддерживается и состояние отличается). */
export function setFullscreen(on: boolean): void {
  if (!supportsFullscreen()) return;
  if (on && !tg?.isFullscreen) tg?.requestFullscreen?.();
  if (!on && tg?.isFullscreen) tg?.exitFullscreen?.();
}

/** Подписка на событие Telegram; возвращает отписку. Вне Telegram — ничего не делает. */
export function onTelegramEvent(event: string, cb: (payload?: unknown) => void): () => void {
  if (!tg) return () => {};
  tg.onEvent(event, cb);
  return () => tg?.offEvent?.(event, cb);
}

/** Статус ярлыка на главном экране; вне Telegram и в старых клиентах — 'unsupported'. */
export function checkHomeScreen(cb: (status: HomeScreenStatus) => void): void {
  if (!hasApi8() || typeof tg?.checkHomeScreenStatus !== 'function') {
    cb('unsupported');
    return;
  }
  tg.checkHomeScreenStatus((status) => cb(status ?? 'unknown'));
}

/** Просит Telegram добавить ярлык приложения на главный экран телефона. */
export function addToHomeScreen(): void {
  if (hasApi8()) tg?.addToHomeScreen?.();
}

// ---------- Приглашения: start_param и сканер QR ----------

/**
 * С чем открыли приложение: start_param из ссылки `t.me/…?startapp=<код>`. Вне Telegram (разработка, тесты) —
 * параметр адреса `?startapp=` или `tgWebAppStartParam`. '' — ни с чем.
 */
export function startParam(): string {
  const fromTg = tg?.initDataUnsafe?.start_param;
  if (fromTg) return fromTg;
  try {
    const q = new URLSearchParams(window.location.search);
    return q.get('startapp') ?? q.get('tgWebAppStartParam') ?? '';
  } catch {
    return '';
  }
}

/** Сканер QR есть: Telegram 6.4+. */
export const canScanQr = (): boolean => isInTelegram && Boolean(tg?.isVersionAtLeast?.('6.4')) && typeof tg?.showScanQrPopup === 'function';

/** Открывает сканер QR Telegram; onText получает текст первого кода, сканер закрывается. false — сканера нет. */
export function scanQr(hint: string, onText: (text: string) => void): boolean {
  if (!canScanQr()) return false;
  tg!.showScanQrPopup!({ text: t(hint) }, (text) => {
    onText(text);
    return true;
  });
  return true;
}
