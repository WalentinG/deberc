import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// base './' — чтобы сборка работала и на GitHub Pages (подпапка /deberc/), и на любом другом хостинге.
export default defineConfig({
  base: './',
  plugins: [react()],
  server: { host: true },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
