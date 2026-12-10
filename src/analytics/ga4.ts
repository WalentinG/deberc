// Адаптер Google Analytics 4 (gtag.js). Скрипт подгружается только при первом включении и только если задан
// VITE_GA_ID. Без cookies (client_storage: 'none'), client_id — анонимный id устройства, без рекламных сигналов.
// Экран → `page_view` вручную (page_location без адреса страницы Telegram: в нём могут быть данные запуска).

import type { Adapter, AnalyticsEvent, Context, Props } from './core';

type Gtag = (...args: unknown[]) => void;

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: Gtag;
  }
}

export interface Ga4Options {
  measurementId: string;
  /** Подмена для тестов: окно и документ. */
  win?: Window;
  doc?: Document;
}

export const GTAG_SRC = 'https://www.googletagmanager.com/gtag/js?id=';

export function ga4Adapter(options: Ga4Options): Adapter {
  const id = options.measurementId.trim();
  // Окно и документ — при первом использовании: создать адаптер можно и без браузера.
  const w = () => options.win ?? window;
  const d = () => options.doc ?? document;
  let ready = false;
  let disabled = false;

  // Базовый адрес приложения без query и hash (там у Telegram tgWebAppData).
  const appUrl = () => `${w().location.origin}${w().location.pathname}`;

  const gtag: Gtag = (...args) => {
    if (disabled) return;
    ensure();
    w().gtag!(...args);
  };

  function ensure() {
    if (ready) return;
    ready = true;
    const win = w();
    const doc = d();
    win.dataLayer = win.dataLayer ?? [];
    // gtag — именно `arguments`, а не массив: так его понимает gtag.js.
    win.gtag =
      win.gtag ??
      function gtag() {
        // eslint-disable-next-line prefer-rest-params
        win.dataLayer!.push(arguments);
      };
    win.gtag('js', new Date());
    const s = doc.createElement('script');
    s.async = true;
    s.src = GTAG_SRC + encodeURIComponent(id);
    s.dataset.analytics = 'ga4';
    doc.head.appendChild(s);
  }

  let configured = '';
  const config = (ctx: Context) => {
    if (configured === ctx.anonId) return;
    configured = ctx.anonId;
    gtag('config', id, {
      send_page_view: false,
      client_storage: 'none',
      client_id: ctx.anonId,
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
      page_location: appUrl(),
      page_referrer: '',
    });
  };

  return {
    name: 'ga4',
    capture(e: AnalyticsEvent, ctx: Context) {
      config(ctx);
      if (e.kind === 'screen') {
        const screen = String(e.props.screen ?? '');
        gtag('event', 'page_view', { ...e.props, page_title: screen, page_location: `${appUrl()}?screen=${encodeURIComponent(screen)}` });
      } else gtag('event', e.name, e.props);
    },
    setUserProps(props: Props, ctx: Context) {
      config(ctx);
      gtag('set', 'user_properties', props);
    },
    identify(ctx: Context) {
      config(ctx);
      gtag('set', { user_id: ctx.distinctId === ctx.anonId ? null : ctx.distinctId });
    },
    disable() {
      disabled = true;
      // Официальный выключатель gtag: больше ничего не отправит, даже из уже лежащего dataLayer.
      (w() as unknown as Record<string, unknown>)[`ga-disable-${id}`] = true;
    },
    enable() {
      disabled = false;
      (w() as unknown as Record<string, unknown>)[`ga-disable-${id}`] = false;
    },
  };
}
