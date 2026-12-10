// Переменные окружения сборки (Vite подставляет их при сборке).
interface ImportMetaEnv {
  /** Адрес API без /v1 и слэша в конце. Пусто — сервера нет, приложение работает только на телефоне. */
  readonly VITE_API_URL?: string;
  /** Ссылка на Mini App для приглашений: https://t.me/<бот>/<приложение>. Пусто — главное приложение бота (links.ts). */
  readonly VITE_BOT_APP_URL?: string;
  /** PostHog: Project API key (переменная POSTHOG_KEY). Пусто — PostHog не подключается. См. docs/ANALYTICS.md. */
  readonly VITE_POSTHOG_KEY?: string;
  /** PostHog: хост (POSTHOG_HOST). Пусто — https://eu.i.posthog.com. */
  readonly VITE_POSTHOG_HOST?: string;
  /** Google Analytics 4: Measurement ID G-XXXX (GA_ID). Пусто — gtag не подгружается. */
  readonly VITE_GA_ID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
