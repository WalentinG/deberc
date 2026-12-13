import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

// base './' — чтобы сборка работала и на GitHub Pages (подпапка /deberc/), и на любом другом хостинге.
export default defineConfig({
  base: './',
  plugins: [react()],
  // Версия из package.json и короткий хэш коммита (в CI) — показываются внизу настроек.
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __APP_COMMIT__: JSON.stringify((process.env.GITHUB_SHA ?? '').slice(0, 7)),
  },
  server: { host: true },
  // Тесты: *.test.ts — чистая логика (node), *.test.tsx — компоненты и экраны (happy-dom: вдвое быстрее jsdom).
  // Приёмочные (e2e) тесты живут в e2e/ и запускаются Playwright — см. docs/TESTING.md.
  test: {
    environment: 'node',
    environmentMatchGlobs: [['src/**/*.test.tsx', 'happy-dom']],
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['src/test/setup.ts'],
    // Шрифты темы подключаются <link>-ом: в тестах их не грузим и не шумим об этом в выводе.
    // (в типах vitest этой настройки happy-dom ещё нет — отсюда приведение типа)
    environmentOptions: { happyDOM: { settings: { handleDisabledFileLoadingAsSuccess: true } as object } },
    // По умолчанию vitest берёт «ядра − 1» — на двух ядрах это один поток. Занимаем все ядра.
    pool: 'threads',
    minWorkers: availableParallelism(),
    maxWorkers: availableParallelism(),
  },
});
