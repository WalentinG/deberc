import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';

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
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
