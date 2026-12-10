// Какие адаптеры подключать (по ключам сборки) и чистка текста ошибок. Без React и Telegram — проверяется в node.

import type { Adapter } from './core';
import { ga4Adapter } from './ga4';
import { windowSinkAdapter } from './memory';
import { postHogAdapter } from './posthog';

export interface AnalyticsEnv {
  posthogKey?: string;
  posthogHost?: string;
  gaId?: string;
}

/** Ключи из сборки (VITE_POSTHOG_KEY / VITE_POSTHOG_HOST / VITE_GA_ID ← переменные репозитория). */
export function buildEnv(): AnalyticsEnv {
  const env = import.meta.env ?? {};
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  return { posthogKey: str(env.VITE_POSTHOG_KEY), posthogHost: str(env.VITE_POSTHOG_HOST), gaId: str(env.VITE_GA_ID) };
}

/** Адаптеры по ключам. Ни одного ключа — пустой список (плюс заглушка e2e, если тест её положил). */
export function adaptersFor(env: AnalyticsEnv): Adapter[] {
  const list: Adapter[] = [];
  if (env.posthogKey) list.push(postHogAdapter({ key: env.posthogKey, host: env.posthogHost }));
  if (env.gaId) list.push(ga4Adapter({ measurementId: env.gaId }));
  const sink = windowSinkAdapter();
  if (sink) list.push(sink);
  return list;
}

export const MAX_ERRORS = 5;

/** Текст ошибки без персональных данных: без адресов, длинных чисел (id), кавычек с текстом; ≤ 100 символов. */
export function scrubError(message: unknown): string {
  return String(message ?? '')
    .replace(/https?:\/\/\S+/g, '<url>')
    .replace(/\S+@\S+/g, '<email>')
    .replace(/«[^»]*»|"[^"]*"|'[^']*'/g, '<text>')
    .replace(/\d{4,}/g, '<n>')
    .slice(0, 100);
}

