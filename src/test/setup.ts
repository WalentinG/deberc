// Общая настройка тестов vitest. В node-окружении (чистая логика) ничего не делает.

import { afterEach, vi } from 'vitest';
import { setLang } from '../i18n';
import { resetAnalytics } from '../analytics/core';

// Язык — глобальное состояние модуля i18n: каждый тест начинается с русского.
// Аналитика — тоже глобальная: после теста адаптеры-заглушки снимаются.
afterEach(() => {
  setLang('ru');
  resetAnalytics();
});

if (typeof window !== 'undefined') {
  // В тестовом DOM (happy-dom) может не быть matchMedia / scrollTo / alert — приложению они нужны.
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
  window.scrollTo = (() => {}) as typeof window.scrollTo;
  window.alert = vi.fn();

  const { cleanup } = await import('@testing-library/react');
  afterEach(() => {
    cleanup();
    localStorage.clear();
    document.head.querySelectorAll('link[id^="font-"]').forEach((l) => l.remove());
  });
}
