import { BOT_USERNAME } from '../links';
// Где сервер. Адрес задаётся при сборке (VITE_API_URL ← переменная репозитория API_URL, см. docs/API.md).
// Пусто — сервера нет: приложение ведёт себя ровно как без бэкенда, никакой сети и никакого UI входа.

/** Адрес API без слэша в конце; '' — сервер не настроен. Читается при каждом вызове (тесты подменяют env). */
export function apiUrl(): string {
  const raw = import.meta.env?.VITE_API_URL;
  return typeof raw === 'string' ? raw.trim().replace(/\/+$/, '') : '';
}

/** Настроен ли сервер в этой сборке. */
export const hasBackend = (): boolean => apiUrl() !== '';

/**
 * Ссылка-приглашение: `<ссылка на Mini App>?startapp=<код>`. Ссылка на Mini App — VITE_BOT_APP_URL
 * (из переменной репозитория BOT_APP_URL), а если её нет — главное мини-приложение бота (t.me/<бот>, links.ts).
 * Telegram передаёт код приложению как start_param.
 */
export function inviteLink(code: string): string {
  const raw = import.meta.env?.VITE_BOT_APP_URL;
  const base = typeof raw === 'string' && raw.trim() ? raw.trim().replace(/\/+$/, '') : `https://t.me/${BOT_USERNAME}`;
  return `${base}${base.includes('?') ? '&' : '?'}startapp=${encodeURIComponent(code)}`;
}
