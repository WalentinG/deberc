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
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
  webServer: {
    command: `npm run build && npm run preview -- --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !CI,
    timeout: 120_000,
  },
});
