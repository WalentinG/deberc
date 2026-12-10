// Адаптер PostHog без зависимостей: HTTP API `POST <host>/batch/` пачками.
// Почему не posthog-js: ~50 КБ скрипта ради одного вызова, свой autocapture / cookies / recording, которые всё равно
// выключаем. Здесь — очередь в памяти, отправка пачкой раз в FLUSH_MS или по MAX_BATCH событий, при сворачивании —
// сразу (fetch keepalive). Нет сети или сервер не ответил — пачка возвращается в очередь (не больше MAX_QUEUE),
// ошибки глотаются: интерфейс никогда не ждёт аналитику.

import type { Adapter, AnalyticsEvent, Context, Props } from './core';

export const POSTHOG_DEFAULT_HOST = 'https://eu.i.posthog.com';
export const FLUSH_MS = 5_000;
export const MAX_BATCH = 50;
export const MAX_QUEUE = 500;

interface PhEvent {
  event: string;
  properties: Record<string, unknown>;
  timestamp: string;
}

export interface PostHogOptions {
  key: string;
  host?: string;
  fetch?: typeof fetch;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (t: unknown) => void;
  online?: () => boolean;
}

export function postHogAdapter(options: PostHogOptions): Adapter & { queued(): number } {
  const host = (options.host?.trim() || POSTHOG_DEFAULT_HOST).replace(/\/+$/, '');
  const doFetch = options.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const setTimer = options.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = options.clearTimer ?? ((t) => clearTimeout(t as ReturnType<typeof setTimeout>));
  const online = options.online ?? (() => typeof navigator === 'undefined' || navigator.onLine !== false);

  let queue: PhEvent[] = [];
  let timer: unknown = null;
  let sending = false;
  let disabled = false;

  const base = (ctx: Context, at: number, props: Props): PhEvent['properties'] => ({
    ...props,
    distinct_id: ctx.distinctId,
    $session_id: ctx.sessionId,
    $lib: 'klabor-web',
    // Не храним IP-адрес как свойство события (страна по GeoIP остаётся, если её не выключили в проекте).
    $ip: null,
    $time: at / 1000,
  });

  const push = (e: PhEvent) => {
    if (disabled) return;
    queue.push(e);
    if (queue.length > MAX_QUEUE) queue = queue.slice(queue.length - MAX_QUEUE);
    if (queue.length >= MAX_BATCH) send();
    else schedule();
  };

  const schedule = () => {
    if (timer !== null || disabled) return;
    timer = setTimer(() => {
      timer = null;
      send();
    }, FLUSH_MS);
  };

  const send = (keepalive = false) => {
    if (timer !== null) {
      clearTimer(timer);
      timer = null;
    }
    if (disabled || sending || queue.length === 0) return;
    if (!online()) {
      schedule();
      return;
    }
    const batch = queue.slice(0, MAX_BATCH);
    queue = queue.slice(batch.length);
    sending = true;
    let request: Promise<Response>;
    try {
      request = doFetch(`${host}/batch/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ api_key: options.key, batch }),
        keepalive,
        credentials: 'omit',
      });
    } catch (e) {
      request = Promise.reject(e);
    }
    request
      .then((r) => {
        // 4xx (кроме 429) — пачка плохая, повтор не поможет; 5xx и 429 — попробуем позже.
        if (!r.ok && (r.status >= 500 || r.status === 429)) throw new Error(String(r.status));
      })
      .then(
        () => {
          sending = false;
          if (queue.length > 0) send();
        },
        () => {
          sending = false;
          if (disabled) return;
          queue = [...batch, ...queue].slice(-MAX_QUEUE);
          schedule();
        },
      );
  };

  return {
    name: 'posthog',
    capture(e: AnalyticsEvent, ctx: Context) {
      const at = e.at;
      if (e.kind === 'screen') {
        push({ event: '$pageview', properties: { ...base(ctx, at, e.props), $pathname: '/' + String(e.props.screen ?? ''), $screen_name: e.props.screen }, timestamp: new Date(at).toISOString() });
      } else push({ event: e.name, properties: base(ctx, at, e.props), timestamp: new Date(at).toISOString() });
    },
    setUserProps(props: Props, ctx: Context) {
      const at = Date.now();
      push({ event: '$set', properties: { ...base(ctx, at, {}), $set: props }, timestamp: new Date(at).toISOString() });
    },
    identify(ctx: Context, previousId: string) {
      const at = Date.now();
      // Вошли: устройство (id устройства) склеивается с человеком (хэш). Вышли — дальше события снова от устройства.
      if (ctx.distinctId === ctx.anonId) return;
      push({ event: '$identify', properties: { ...base(ctx, at, {}), $anon_distinct_id: previousId }, timestamp: new Date(at).toISOString() });
    },
    flush() {
      send(true);
    },
    disable() {
      disabled = true;
      queue = [];
      if (timer !== null) clearTimer(timer);
      timer = null;
    },
    enable() {
      disabled = false;
    },
    queued: () => queue.length,
  };
}
