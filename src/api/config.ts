// Где сервер. Адрес задаётся при сборке (VITE_API_URL ← переменная репозитория API_URL, см. docs/API.md).
// Пусто — сервера нет: приложение ведёт себя ровно как без бэкенда, никакой сети и никакого UI входа.

/** Адрес API без слэша в конце; '' — сервер не настроен. Читается при каждом вызове (тесты подменяют env). */
export function apiUrl(): string {
  const raw = import.meta.env?.VITE_API_URL;
  return typeof raw === 'string' ? raw.trim().replace(/\/+$/, '') : '';
}

/** Настроен ли сервер в этой сборке. */
export const hasBackend = (): boolean => apiUrl() !== '';
