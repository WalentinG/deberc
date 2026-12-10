// Вход и режимы онлайн/офлайн — без React и без глобальных объектов: всё, что нужно снаружи
// (API, хранилище, Telegram, время, сеть браузера), передаётся в createAccount. Подключение к приложению — src/api/index.ts.
//
// Режимы:
//   offline            — сервера нет, вне Telegram или не вошли: приложение работает только на телефоне, как раньше;
//   online             — вошли и сервер отвечает;
//   online-no-network  — вошли, но сеть пропала (navigator.onLine или запросы не проходят): работаем на телефоне,
//                        сервер проверяем /v1/health с нарастающей паузой, пока не ответит.

import { isAuthError, isConnectivityError, type Api, type Profile } from './client';
import { checkSession, type Session, type SessionStore } from './session';

export type Connection = 'offline' | 'online' | 'online-no-network';

/** Как прошла последняя попытка войти: idle — не пытались или вошли; signing-in — входим; failed — не получилось. */
export type SignInState = 'idle' | 'signing-in' | 'failed';

/** То, что видит интерфейс (кладётся в стор приложения). */
export interface AccountView {
  /** Профиль из последнего ответа сервера или из кэша на телефоне. null — не вошли. */
  profile: Profile | null;
  connection: Connection;
  signIn: SignInState;
}

export const SIGNED_OUT_VIEW: AccountView = { profile: null, connection: 'offline', signIn: 'idle' };

/** Режим соединения по фактам. Чистая функция — вся логика режимов здесь. */
export function resolveConnection(f: { backend: boolean; signedIn: boolean; browserOnline: boolean; reachable: boolean }): Connection {
  if (!f.backend || !f.signedIn) return 'offline';
  return f.browserOnline && f.reachable ? 'online' : 'online-no-network';
}

/** Паузы между проверками /v1/health, пока сервер не отвечает: 2, 4, 8, 16, 30, 60, 60… с. */
export const HEALTH_BACKOFF_MS = [2_000, 4_000, 8_000, 16_000, 30_000, 60_000];
export const healthDelay = (attempt: number): number =>
  HEALTH_BACKOFF_MS[Math.min(attempt, HEALTH_BACKOFF_MS.length - 1)]!;

export interface AccountDeps {
  api: Api;
  store: SessionStore;
  /** Telegram.WebApp.initData; '' — вне Telegram. */
  initData: () => string;
  /** Telegram.WebApp.initDataUnsafe.user.id — чтобы заметить другой аккаунт Telegram на том же телефоне. */
  telegramUserId: () => number | undefined;
  /** navigator.onLine. */
  browserOnline: () => boolean;
  now: () => number;
  publish: (view: AccountView) => void;
}

export interface Account {
  /** Запуск: показать профиль из кэша, тихо войти или обновить профиль. */
  start(): Promise<void>;
  /** Войти через Telegram. manual — нажали «Войти» (снимает «вышел на этом телефоне»). true — вошли. */
  signIn(manual?: boolean): Promise<boolean>;
  /** «Выйти на этом телефоне»: стереть токен и профиль, больше не входить тихо. */
  signOut(): void;
  /** Подтянуть профиль с сервера (GET /me). */
  refresh(): Promise<void>;
  /** Проверить сервер (/v1/health) сейчас. */
  checkHealth(): Promise<void>;
  /** Браузер сообщил, что сеть появилась / пропала. */
  networkChanged(): void;
  /**
   * Запрос к серверу с токеном: на 401 — один перевход и повтор, на сетевые ошибки — режим «нет связи».
   * undefined — не получилось (не вошли, нет связи, вход не удался). Им пользуется синхронизация партий.
   */
  call<T>(fn: (token: string) => Promise<T>): Promise<T | undefined>;
  /** Telegram id вошедшего на этом телефоне; null — не вошли. */
  userId(): number | null;
  /** Остановить таймеры (тесты, выгрузка). */
  stop(): void;
  view(): AccountView;
}

export function createAccount(deps: AccountDeps): Account {
  const { api, store } = deps;
  let session: Session | null = null;
  let profile: Profile | null = null;
  let reachable = true;
  let signInState: SignInState = 'idle';
  let healthTimer: ReturnType<typeof setTimeout> | null = null;
  let healthAttempt = 0;
  let signingIn: Promise<boolean> | null = null;

  const current = (): AccountView => {
    const signedIn = session !== null;
    return {
      profile: signedIn ? profile : null,
      connection: resolveConnection({ backend: true, signedIn, browserOnline: deps.browserOnline(), reachable }),
      signIn: signInState,
    };
  };
  const publish = () => deps.publish(current());

  const stopHealth = () => {
    if (healthTimer) clearTimeout(healthTimer);
    healthTimer = null;
  };

  /** Сервер не ответил: «нет связи» и проверки с нарастающей паузой. */
  const markUnreachable = () => {
    reachable = false;
    publish();
    if (session && !healthTimer) {
      healthTimer = setTimeout(() => {
        healthTimer = null;
        void checkHealth();
      }, healthDelay(healthAttempt));
      healthAttempt += 1;
    }
  };

  const markReachable = () => {
    stopHealth();
    healthAttempt = 0;
    reachable = true;
  };

  const forgetSession = () => {
    session = null;
    profile = null;
    store.clear();
    store.clearProfile();
    stopHealth();
  };

  const setProfile = (p: Profile) => {
    profile = p;
    store.saveProfile(p);
  };

  function signIn(manual = false): Promise<boolean> {
    if (manual) store.setSignedOut(false);
    signingIn ??= doSignIn().finally(() => {
      signingIn = null;
    });
    return signingIn;
  }

  async function doSignIn(): Promise<boolean> {
    const initData = deps.initData();
    if (!initData) return false;
    signInState = 'signing-in';
    publish();
    try {
      const r = await api.authTelegram(initData);
      session = { token: r.token, expiresAt: r.expiresAt, userId: r.user.id };
      store.save(session);
      setProfile(r.user);
      markReachable();
      signInState = 'idle';
      publish();
      return true;
    } catch (e) {
      // Старая, но ещё годная сессия (перевход «заранее») остаётся — пользуемся ей дальше.
      signInState = session ? 'idle' : 'failed';
      if (isConnectivityError(e)) markUnreachable();
      else publish();
      return false;
    }
  }

  /** Запрос с токеном: на 401 — выбросить токен и один раз войти заново, потом повторить запрос. */
  async function authed<T>(fn: (token: string) => Promise<T>): Promise<T | undefined> {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (!session) return undefined;
      try {
        const result = await fn(session.token);
        markReachable();
        return result;
      } catch (e) {
        if (isAuthError(e)) {
          forgetSession();
          publish();
          if (attempt === 0 && (await signIn())) continue;
          return undefined;
        }
        if (isConnectivityError(e)) markUnreachable();
        return undefined;
      }
    }
    return undefined;
  }

  async function refresh(): Promise<void> {
    const me = await authed((token) => api.me(token));
    if (me) setProfile(me);
    publish();
  }

  async function checkHealth(): Promise<void> {
    stopHealth();
    if (!session) return;
    if (!deps.browserOnline()) {
      publish();
      return;
    }
    try {
      await api.health();
    } catch {
      markUnreachable();
      return;
    }
    markReachable();
    publish();
    // Связь вернулась — заодно обновим профиль (и узнаем, не протух ли токен).
    await refresh();
  }

  return {
    async start() {
      const saved = store.load();
      const check = checkSession(saved, deps.now(), deps.telegramUserId());
      if (check === 'expired' || check === 'other-user') {
        store.clear();
        store.clearProfile();
      } else if (saved) {
        session = saved;
        profile = store.loadProfile();
      }
      publish();

      const canSignIn = deps.initData() !== '' && !store.signedOut();
      if (!deps.browserOnline()) return; // сеть появится — networkChanged()
      if (canSignIn && check !== 'valid') {
        await signIn();
        return;
      }
      if (session) await refresh();
    },
    signIn,
    signOut() {
      forgetSession();
      store.setSignedOut(true);
      signInState = 'idle';
      reachable = true;
      publish();
    },
    refresh,
    checkHealth,
    networkChanged() {
      if (!deps.browserOnline()) {
        publish();
        return;
      }
      if (session) void checkHealth();
      else if (deps.initData() && !store.signedOut()) void signIn();
      else publish();
    },
    call: authed,
    userId: () => session?.userId ?? null,
    stop: stopHealth,
    view: current,
  };
}
