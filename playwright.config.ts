import { defineConfig } from '@playwright/test';

// Приёмочные (e2e) тесты: настоящий браузер против собранного приложения (`vite preview`).
// Подробности и рецепты — docs/TESTING.md.
//
// Переменные окружения:
//   PW_CHROME   — путь к установленному Chrome/Chromium (если браузеры Playwright не скачаны);
//   E2E_PORT    — порт preview-сервера (по умолчанию 4317, чтобы не мешать `npm run preview` на 4173);
//   E2E_FULL    — 1: полная матрица настроек (все сочетания); по умолчанию — выборка, см. e2e/support/matrix.ts;
//   E2E_VISUAL  — 1: сравнивать скриншоты матрицы настроек с эталонами (по умолчанию только сохраняем).

const PORT = Number(process.env.E2E_PORT ?? 4317);
// Вторая сборка — с настроенным сервером (вход, профиль, режимы): адрес выдуманный, запросы ловит page.route
// (e2e/support/account.ts). Основная сборка — без сервера, как сейчас в проде без API_URL.
const API_PORT = PORT + 1;
const E2E_API_URL = 'https://api.klabor.test'; // то же — API_URL в e2e/support/account.ts
const CI = Boolean(process.env.CI);

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  fullyParallel: true,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  // В CI занимаем все ядра: тесты независимы, сервер — статический preview.
  workers: CI ? '100%' : undefined,
  reporter: CI ? [['list'], ['html', { open: 'never' }], ['github']] : [['list'], ['html', { open: 'never' }]],
  expect: { timeout: 5_000 },
  // Эталоны для попиксельного сравнения (только при E2E_VISUAL=1) — рядом со спеками.
  snapshotPathTemplate: 'e2e/__screenshots__/{arg}{ext}',
  use: {
    baseURL: `http://localhost:${PORT}`,
    // Телефон в портретной ориентации — приложение живёт в Telegram на мобильном.
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    locale: 'ru-RU',
    timezoneId: 'Europe/Kyiv',
    colorScheme: 'light',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: { executablePath: process.env.PW_CHROME || undefined },
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' }, testIgnore: /(account|sync|sharing)\.spec\.ts$/ },
    // Аккаунт: та же вёрстка, но сборка с VITE_API_URL — свой preview на соседнем порту.
    { name: 'backend', use: { browserName: 'chromium', baseURL: `http://localhost:${API_PORT}` }, testMatch: /(account|sync|sharing)\.spec\.ts$/ },
  ],
  webServer: [
    {
      // VITE_API_URL пуст явно: основная сборка — «сервера нет», даже если он задан в окружении.
      command: `VITE_API_URL= VITE_POSTHOG_KEY= VITE_GA_ID= npm run build && npm run preview -- --port ${PORT} --strictPort`,
      url: `http://localhost:${PORT}`,
      reuseExistingServer: !CI,
      timeout: 120_000,
    },
    {
      command: `VITE_API_URL=${E2E_API_URL} VITE_POSTHOG_KEY= VITE_GA_ID= npx vite build --outDir dist-e2e-api && npx vite preview --outDir dist-e2e-api --port ${API_PORT} --strictPort`,
      url: `http://localhost:${API_PORT}`,
      reuseExistingServer: !CI,
      timeout: 120_000,
    },
  ],
});
