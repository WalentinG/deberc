// Тонкий слой продуктовой аналитики без привязки к сервису: track / screen / identify / setUserProps.
// Куда уходят события, решают адаптеры (PostHog, GA4, заглушка в тестах) — см. docs/ANALYTICS.md.
//
// Правила:
//  - ни одного адаптера (ключи не заданы) — вызовы ничего не делают: ни скриптов, ни запросов;
//  - выключили «Отправлять анонимную статистику» — отправка останавливается сразу, очереди адаптеров очищаются;
//  - в свойства попадают только простые значения (строка ≤ 100 символов, число, да/нет); всё остальное отбрасывается.
//    Имён команд, игроков, ников и Telegram id в событиях нет — это проверяет analytics.test.ts.
//  - ошибки адаптеров глотаются: аналитика никогда не ломает приложение.

import type { EventName, EventProps } from './events';

export type PropValue = string | number | boolean | null;
export type Props = Record<string, PropValue>;

/** Событие, как его видит адаптер. */
export interface AnalyticsEvent {
  kind: 'event' | 'screen';
  name: string;
  props: Props;
  /** Время события (мс). */
  at: number;
}

export interface Adapter {
  readonly name: string;
  capture(event: AnalyticsEvent, ctx: Context): void;
  /** Свойства пользователя (снимок настроек и т.п.). */
  setUserProps(props: Props, ctx: Context): void;
  /** Сменился id пользователя: вошли на сервер (хэш) или вышли (снова id устройства). */
  identify(ctx: Context, previousId: string): void;
  /** Отправить накопленное сейчас (свернули приложение). */
  flush?(): void;
  /** Выключили статистику: очистить очередь, ничего больше не слать. */
  disable?(): void;
  /** Снова включили. */
  enable?(): void;
}

export interface Context {
  /** Анонимный id устройства (случайный, localStorage). */
  anonId: string;
  /** Текущий id: id устройства или `u_<хэш>` вошедшего пользователя. */
  distinctId: string;
  /** Id запуска приложения (UUID v7) — сессия. */
  sessionId: string;
  /** Общие свойства каждого события (версия, платформа…). */
  common: Props;
}

const MAX_STRING = 100;

let adapters: Adapter[] = [];
let enabled = true;
const ctx: Context = { anonId: '', distinctId: '', sessionId: '', common: {} };

/** Только простые значения; строки обрезаются; NaN/Infinity, объекты и массивы отбрасываются. */
export function sanitize(props: Record<string, unknown> | undefined): Props {
  const out: Props = {};
  if (!props) return out;
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined) continue;
    if (v === null || typeof v === 'boolean') out[k] = v;
    else if (typeof v === 'number') {
      if (Number.isFinite(v)) out[k] = v;
    } else if (typeof v === 'string') out[k] = v.length > MAX_STRING ? v.slice(0, MAX_STRING) : v;
  }
  return out;
}

const each = (fn: (a: Adapter) => void) => {
  if (!enabled) return;
  for (const a of adapters) {
    try {
      fn(a);
    } catch {
      // Аналитика не должна ломать приложение.
    }
  }
};

/** Подключает адаптеры (main.tsx через startAnalytics; тесты — заглушку). Пустой список — аналитики нет. */
export function setAdapters(list: Adapter[]): void {
  adapters = [...list];
}
export const activeAdapters = (): readonly Adapter[] => adapters;

export function setContext(patch: Partial<Context>): void {
  Object.assign(ctx, patch);
  if (!ctx.distinctId) ctx.distinctId = ctx.anonId;
}
export const context = (): Readonly<Context> => ctx;

/** Общие свойства, которые добавляются к каждому событию. */
export function register(props: Record<string, unknown>): void {
  ctx.common = { ...ctx.common, ...sanitize(props) };
}

/** Включить / выключить отправку. Выключение сразу чистит очереди адаптеров. */
export function setEnabled(on: boolean): void {
  if (enabled === on) return;
  if (!on) {
    for (const a of adapters) {
      try {
        a.disable?.();
      } catch {
        /* ignore */
      }
    }
  }
  enabled = on;
  if (on) {
    for (const a of adapters) {
      try {
        a.enable?.();
      } catch {
        /* ignore */
      }
    }
  }
}
export const isEnabled = (): boolean => enabled;

/** Событие из каталога (events.ts). */
export function track<E extends EventName>(event: E, ...[props]: EventProps[E] extends Record<string, never> ? [props?: EventProps[E]] : [props: EventProps[E]]): void {
  if (!enabled || adapters.length === 0) return;
  const e: AnalyticsEvent = { kind: 'event', name: event, props: { ...ctx.common, ...sanitize(props as Record<string, unknown>) }, at: Date.now() };
  each((a) => a.capture(e, ctx));
}

/** Смена экрана: событие `screen_view` (в PostHog — `$pageview`, в GA4 — `page_view`). */
export function screen(name: string): void {
  if (!enabled || adapters.length === 0) return;
  const e: AnalyticsEvent = { kind: 'screen', name: 'screen_view', props: { ...ctx.common, screen: name }, at: Date.now() };
  each((a) => a.capture(e, ctx));
}

/** Свойства пользователя: снимок настроек, язык, тема. */
export function setUserProps(props: Record<string, unknown>): void {
  if (!enabled || adapters.length === 0) return;
  const clean = sanitize(props);
  if (Object.keys(clean).length === 0) return;
  each((a) => a.setUserProps(clean, ctx));
}

/**
 * Сменить id пользователя: id устройства (не вошли) или `u_<хэш>` (вошли на сервер — склеивает устройства).
 * userProps — сразу записать пользователю.
 */
export function identify(id: string, userProps?: Record<string, unknown>): void {
  const previous = ctx.distinctId;
  if (id === previous) {
    if (userProps) setUserProps(userProps);
    return;
  }
  ctx.distinctId = id;
  if (!enabled || adapters.length === 0) return;
  each((a) => a.identify(ctx, previous));
  if (userProps) setUserProps(userProps);
}

/** Отправить накопленное (свернули приложение). */
export function flush(): void {
  each((a) => a.flush?.());
}

/** Сброс для тестов. */
export function resetAnalytics(): void {
  adapters = [];
  enabled = true;
  ctx.anonId = '';
  ctx.distinctId = '';
  ctx.sessionId = '';
  ctx.common = {};
}
