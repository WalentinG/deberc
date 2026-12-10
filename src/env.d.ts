// Переменные окружения сборки (Vite подставляет их при сборке).
interface ImportMetaEnv {
  /** Адрес API без /v1 и слэша в конце. Пусто — сервера нет, приложение работает только на телефоне. */
  readonly VITE_API_URL?: string;
  /** Ссылка на Mini App для приглашений: https://t.me/<бот>/<приложение>. Пусто — главное приложение бота (links.ts). */
  readonly VITE_BOT_APP_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
