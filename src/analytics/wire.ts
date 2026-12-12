// Подключение аналитики к приложению (main.tsx): адаптеры по ключам сборки, id, общие свойства,
// подписки на стор (экраны, вход, синхронизация, тумблер), `app_open`, ошибки JS, отправка при сворачивании.
// Ключей нет — адаптеров нет: ни скриптов, ни запросов.

import { hasBackend } from '../api/config';
import { detectLang } from '../i18n';
import { setting, useStore, type Screen } from '../store';
import { isInTelegram, startParam, tg } from '../telegram';
import { APP_VERSION } from '../version';
import { flush, identify, register, screen, setAdapters, setContext, setEnabled, setUserProps, track, type Adapter } from './core';
import { anonId, hashUserId, uuid7 } from './ids';
import { settingsSnapshot } from './settings';
import { adaptersFor, buildEnv, MAX_ERRORS, scrubError, type AnalyticsEnv } from './adapters';

export { adaptersFor, scrubError };

/** Включена ли отправка по настройке (не задано — да). */
export const analyticsOn = (): boolean => setting(useStore.getState().settings, 'analytics');

const top = (st: { stack: Screen[] }) => st.stack[st.stack.length - 1];

/**
 * Подписка на стор: смена экрана → screen_view, тумблер статистики (в т.ч. пришедший из облака), вход / выход
 * (склейка устройств по хэшу), результат синхронизации. Возвращает отписку. anon — id устройства.
 */
export function watchStore(anon: string): () => void {
  let lastSync: boolean | null = null;
  return useStore.subscribe((next, prev) => {
    if (next.settings.analytics !== prev.settings.analytics) setEnabled(next.settings.analytics !== false);
    const a = top(next);
    if (a && a !== top(prev)) screen(a.name);
    // Вход / выход: склейка устройств по хэшу id.
    if (next.account.profile?.id !== prev.account.profile?.id) {
      const user = next.account.profile?.id;
      if (user !== undefined) {
        track('sign_in', { result: 'ok' });
        void hashUserId(user).then((h) => h && useStore.getState().account.profile?.id === user && identify(h, { signed_in: true }));
      } else identify(anon, { signed_in: false });
    }
    if (next.account.signIn === 'failed' && prev.account.signIn !== 'failed') track('sign_in', { result: 'failed' });
    // Синхронизация: только смена «удалась ↔ ошибка» (ручная — в syncNow).
    if (prev.sync.phase === 'syncing' && next.sync.phase !== 'syncing') {
      const ok = next.sync.phase !== 'error';
      if (ok !== lastSync) track('sync_result', { ok, manual: false });
      lastSync = ok;
    }
  });

}

let stop: (() => void) | null = null;

/** Запускает аналитику. Повторный вызов перезапускает (тесты). Возвращает остановку. */
export function startAnalytics(env: AnalyticsEnv = buildEnv(), adapters: Adapter[] = adaptersFor(env)): () => void {
  stop?.();
  setAdapters(adapters);
  if (adapters.length === 0) {
    stop = () => setAdapters([]);
    return stop;
  }

  const id = anonId();
  setContext({ anonId: id, distinctId: id, sessionId: uuid7() });
  const platform = tg?.platform ?? (isInTelegram ? 'unknown' : 'web');
  register({ app_version: APP_VERSION, source: isInTelegram ? 'telegram' : 'browser', platform });
  setEnabled(analyticsOn());

  const s = useStore.getState();
  // Язык интерфейса — как его выберет App (до первого рендера setLang ещё не вызван).
  const lang = s.settings.language ?? detectLang(tg?.initDataUnsafe?.user?.language_code ?? navigator.language);
  let firstOpen = false;
  try {
    firstOpen = !localStorage.getItem('dn-analytics-seen');
    localStorage.setItem('dn-analytics-seen', '1');
  } catch {
    /* ignore */
  }
  setUserProps({ ...settingsSnapshot(s.settings, s.themeId, s.defaultRules), lang, app_version: APP_VERSION, source: isInTelegram ? 'telegram' : 'browser', platform });
  track('app_open', {
    source: isInTelegram ? 'telegram' : 'browser',
    platform,
    tg_version: tg?.version ?? '',
    lang,
    theme: s.themeId,
    color_scheme: s.settings.colorScheme ?? 'auto',
    app_version: APP_VERSION,
    fullscreen: Boolean(tg?.isFullscreen),
    has_backend: hasBackend(),
    signed_in: s.account.profile !== null,
    matches_total: s.matches.length,
    unfinished: s.matches.filter((m) => m.finishedAt === null).length,
    first_open: firstOpen,
    invite_link: startParam() !== '',
  });
  screen(top(s)?.name ?? 'home');

  const unsubscribe = watchStore(id);

  const seen = new Set<string>();
  const onError = (kind: 'error' | 'rejection', message: unknown, file?: string) => {
    if (seen.size >= MAX_ERRORS) return;
    const text = scrubError(message);
    if (seen.has(text)) return;
    seen.add(text);
    track('error', { kind, message: text, source: (file ?? '').split(/[/?#]/).filter(Boolean).slice(-1)[0]?.slice(0, 60) ?? '' });
  };
  const onWindowError = (e: ErrorEvent) => onError('error', e.message, e.filename);
  const onRejection = (e: PromiseRejectionEvent) => {
    const r = e.reason as { message?: unknown } | undefined;
    onError('rejection', r && typeof r === 'object' && 'message' in r ? r.message : r);
  };
  const onHide = () => {
    if (document.visibilityState === 'hidden') flush();
  };
  window.addEventListener('error', onWindowError);
  window.addEventListener('unhandledrejection', onRejection);
  document.addEventListener('visibilitychange', onHide);
  window.addEventListener('pagehide', flush);

  stop = () => {
    unsubscribe();
    window.removeEventListener('error', onWindowError);
    window.removeEventListener('unhandledrejection', onRejection);
    document.removeEventListener('visibilitychange', onHide);
    window.removeEventListener('pagehide', flush);
    setAdapters([]);
    stop = null;
  };
  return stop;
}
