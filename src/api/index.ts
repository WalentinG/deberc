// Подключение входа и режимов онлайн/офлайн к приложению: Telegram, localStorage, события сети → стор.
// Сервер не настроен (VITE_API_URL пуст) — startAccount ничего не делает: ни запросов, ни UI профиля.

import { useStore } from '../store';
import { tg } from '../telegram';
import { createAccount, SIGNED_OUT_VIEW, type Account, type AccountDeps, type AccountView, type Connection } from './account';
import { createApi } from './client';
import { apiUrl, hasBackend } from './config';
import { sessionStore } from './session';

export { hasBackend } from './config';
export type { AccountView, Connection } from './account';
export type { Profile } from './client';

let active: Account | null = null;
let unlisten: (() => void) | null = null;

const publish = (view: AccountView) => useStore.setState({ account: view });

/**
 * Запускает вход (если сервер настроен). deps — подмена для тестов (fetch-заглушка, своё initData).
 * Возвращает контроллер или null, если сервера нет.
 */
export function startAccount(deps: Partial<AccountDeps> & { fetch?: typeof fetch } = {}): Account | null {
  stopAccount();
  if (!hasBackend()) return null;
  const { fetch: fetchFn, ...overrides } = deps;
  const account = createAccount({
    api: createApi({ baseUrl: apiUrl(), fetch: fetchFn }),
    store: sessionStore(localStorage),
    initData: () => tg?.initData ?? '',
    telegramUserId: () => tg?.initDataUnsafe?.user?.id,
    browserOnline: () => (typeof navigator === 'undefined' ? true : navigator.onLine !== false),
    now: () => Date.now(),
    publish,
    ...overrides,
  });
  active = account;

  const onNetwork = () => account.networkChanged();
  // Вернулись в приложение — если связи не было, проверим сразу, не дожидаясь паузы.
  const onVisible = () => {
    if (document.visibilityState === 'visible' && useStore.getState().account.connection === 'online-no-network') void account.checkHealth();
  };
  window.addEventListener('online', onNetwork);
  window.addEventListener('offline', onNetwork);
  document.addEventListener('visibilitychange', onVisible);
  unlisten = () => {
    window.removeEventListener('online', onNetwork);
    window.removeEventListener('offline', onNetwork);
    document.removeEventListener('visibilitychange', onVisible);
  };

  void account.start();
  return account;
}

/** Останавливает вход и таймеры, состояние — «не вошли» (тесты). */
export function stopAccount(): void {
  active?.stop();
  unlisten?.();
  active = null;
  unlisten = null;
  if (useStore.getState().account !== SIGNED_OUT_VIEW) publish(SIGNED_OUT_VIEW);
}

/** «Войти через Telegram» на экране профиля. */
export const signIn = (): Promise<boolean> => active?.signIn(true) ?? Promise.resolve(false);

/** «Выйти на этом телефоне». */
export const signOut = (): void => active?.signOut();

/** Режим соединения для интерфейса. */
export const useConnection = (): Connection => useStore((s) => s.account.connection);

/** Вход и профиль для интерфейса. */
export const useAccount = (): AccountView => useStore((s) => s.account);
