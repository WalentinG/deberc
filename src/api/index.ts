// Подключение входа и режимов онлайн/офлайн к приложению: Telegram, localStorage, события сети → стор.
// Сервер не настроен (VITE_API_URL пуст) — startAccount ничего не делает: ни запросов, ни UI профиля.

import { useStore } from '../store';
import { tg } from '../telegram';
import { createAccount, SIGNED_OUT_VIEW, type Account, type AccountDeps, type AccountView, type Connection } from './account';
import { createApi } from './client';
import { apiUrl, hasBackend } from './config';
import { sessionStore } from './session';
import { createSync, type Sync, type SyncDeps } from './sync';
import type { SyncData } from './syncModel';
import { SYNC_OFF_VIEW, type SyncView } from './syncView';
import { createShare, ShareError, type Share } from './share';
import { roleOf, groupRoleOf, otherParticipants, type SharedState } from './shareModel';
import type { Match } from '../domain/types';
import type { Person, Role } from './client';
import { track } from '../analytics/core';

/** Код ошибки общего доступа для аналитики (без текста). */
const errCode = (e: unknown): string => (e instanceof ShareError ? e.code : 'internal');

/** Отмечает результат операции событием аналитики и возвращает его как есть. */
function measured<T>(p: Promise<T>, onDone: (ok: boolean, error: string, value?: T) => void): Promise<T> {
  return p.then(
    (v) => {
      onDone(true, '', v);
      return v;
    },
    (e: unknown) => {
      onDone(false, errCode(e));
      throw e;
    },
  );
}

export { hasBackend } from './config';
export type { AccountView, Connection } from './account';
export type { Profile } from './client';
export type { SyncView } from './syncView';
export { ShareError } from './share';
export type { AccessInfo, Invite, InvitePreview, InviteRole, Member, Person, PlayedWith, Role, ShareEntity } from './client';
export { canWrite } from './shareModel';

let active: Account | null = null;
let sync: Sync | null = null;
let share: Share | null = null;
let unlisten: (() => void) | null = null;

const publish = (view: AccountView) => useStore.setState({ account: view });
const publishSync = (view: SyncView) => {
  const cur = useStore.getState().sync;
  if (cur.enabled !== view.enabled || cur.phase !== view.phase || cur.lastSyncAt !== view.lastSyncAt || cur.pending !== view.pending) {
    useStore.setState({ sync: view });
  }
};

/** Партии стора для синхронизации. */
const readData = (): SyncData => {
  const s = useStore.getState();
  return { matches: s.matches, deleted: s.deleted };
};

/** Подключение синхронизации партий к стору (sync.ts ничего не знает о zustand). */
const storeSyncDeps = (account: Account): Omit<SyncDeps, 'api' | 'kv' | 'now'> => ({
  call: (fn) => account.call(fn),
  userId: () => account.userId(),
  online: () => useStore.getState().account.connection === 'online',
  read: readData,
  write: (data) => useStore.setState({ matches: data.matches, deleted: data.deleted }),
  subscribe: (cb) =>
    useStore.subscribe((s, prev) => {
      if (s.matches !== prev.matches || s.deleted !== prev.deleted) {
        cb({ matches: s.matches, deleted: s.deleted }, { matches: prev.matches, deleted: prev.deleted });
      }
    }),
  publish: publishSync,
});

/**
 * Запускает вход (если сервер настроен). deps — подмена для тестов (fetch-заглушка, своё initData).
 * Возвращает контроллер или null, если сервера нет.
 */
export function startAccount(
  deps: Partial<AccountDeps> & { fetch?: typeof fetch; sync?: Partial<Pick<SyncDeps, 'debounceMs' | 'intervalMs' | 'batchSize'>> } = {},
): Account | null {
  stopAccount();
  if (!hasBackend()) return null;
  const { fetch: fetchFn, sync: syncOptions, ...overrides } = deps;
  const api = createApi({ baseUrl: apiUrl(), fetch: fetchFn });
  const account = createAccount({
    api,
    store: sessionStore(localStorage),
    initData: () => tg?.initData ?? '',
    telegramUserId: () => tg?.initDataUnsafe?.user?.id,
    browserOnline: () => (typeof navigator === 'undefined' ? true : navigator.onLine !== false),
    now: () => Date.now(),
    publish,
    ...overrides,
  });
  active = account;
  const engine = createSync({
    api,
    kv: localStorage,
    now: () => Date.now(),
    ...storeSyncDeps(account),
    noteOwners: (owners) => share?.noteOwners(owners),
    afterSync: () => void share?.refresh(),
    ...syncOptions,
  });
  sync = engine;
  share = createShare({
    api,
    call: (fn) => account.call(fn),
    userId: () => account.userId(),
    online: () => useStore.getState().account.connection === 'online',
    getShared: () => useStore.getState().shared,
    setShared: (shared) => useStore.setState({ shared }),
    setPeople: (people) => useStore.setState({ people }),
    localMatchIds: () => useStore.getState().matches.map((m) => m.id),
    sync: engine,
    now: () => Date.now(),
  });

  const onNetwork = () => account.networkChanged();
  // Вернулись в приложение — если связи не было, проверим сразу, не дожидаясь паузы; связь есть — сверимся с сервером.
  // Свернули — отправим накопленное, не дожидаясь паузы.
  const onVisible = () => {
    const connection = useStore.getState().account.connection;
    if (document.visibilityState === 'visible' && connection === 'online-no-network') void account.checkHealth();
    else if (connection === 'online') void engine.syncNow();
  };
  // Вошли или связь вернулась — сразу обмен.
  const unwatch = useStore.subscribe((s, prev) => {
    if (s.account === prev.account) return;
    if (s.account.connection === 'online' && (prev.account.connection !== 'online' || !prev.account.profile)) void engine.syncNow();
    else publishSync(engine.view());
  });
  window.addEventListener('online', onNetwork);
  window.addEventListener('offline', onNetwork);
  document.addEventListener('visibilitychange', onVisible);
  unlisten = () => {
    window.removeEventListener('online', onNetwork);
    window.removeEventListener('offline', onNetwork);
    document.removeEventListener('visibilitychange', onVisible);
    unwatch();
    engine.stop();
  };

  void account.start();
  return account;
}

/** Останавливает вход и таймеры, состояние — «не вошли» (тесты). */
export function stopAccount(): void {
  active?.stop();
  unlisten?.();
  active = null;
  sync = null;
  share = null;
  unlisten = null;
  if (useStore.getState().account !== SIGNED_OUT_VIEW) publish(SIGNED_OUT_VIEW);
  if (useStore.getState().sync !== SYNC_OFF_VIEW) useStore.setState({ sync: SYNC_OFF_VIEW });
}

/** «Войти через Telegram» на экране профиля. */
export const signIn = (): Promise<boolean> => active?.signIn(true) ?? Promise.resolve(false);

/** «Выйти на этом телефоне»: заодно забываем очередь и курсор синхронизации (следующий вход выгрузит всё заново). */
export const signOut = (): void => {
  track('sign_out');
  active?.signOut();
  sync?.reset();
  share?.reset();
};

/** «Синхронизировать сейчас» и «потянуть, чтобы обновить». false — не получилось или синхронизации нет. */
export const syncNow = async (): Promise<boolean> => {
  const ok = (await sync?.syncNow(true)) ?? false;
  if (sync) track('sync_result', { ok, manual: true });
  // По кнопке — и сведения об общем доступе свежие (участники, «С кем играл»), без паузы.
  if (ok) await share?.refresh(true);
  return ok;
};

/** Синхронизация партий для интерфейса. */
export const useSync = (): SyncView => useStore((s) => s.sync);

/** Режим соединения для интерфейса. */
export const useConnection = (): Connection => useStore((s) => s.account.connection);

/** Вход и профиль для интерфейса. */
export const useAccount = (): AccountView => useStore((s) => s.account);

// ---------------------------------------------------------------------------------------------
// Общий доступ (docs/API.md → «Общий доступ»). Без сервера или входа — ShareError('offline').
// ---------------------------------------------------------------------------------------------

const need = (): Share => {
  if (!share) throw new ShareError('offline');
  return share;
};

export const sharing = {
  createInvite: async (...a: Parameters<Share['createInvite']>) => {
    const inv = await measured(
      Promise.resolve().then(() => need().createInvite(...a)),
      (ok, error) => track('invite_created', { entity: a[0], role: a[2], ok, error }),
    );
    // Позвали — по этой ссылке вот-вот присоединятся: открытая записка сверяется часто, не дожидаясь /v1/shared.
    useStore.setState((s) => ({ liveHints: { ...s.liveHints, [a[1]]: true } }));
    return inv;
  },
  preview: (code: string) => measured(Promise.resolve().then(() => need().preview(code)), (ok, error) => track('invite_opened', { ok, error })),
  accept: (code: string) =>
    measured(Promise.resolve().then(() => need().accept(code)), (ok, error, r) => track('invite_accepted', { ok, error, entity: r?.entity ?? '' })),
  revoke: (code: string) => measured(Promise.resolve().then(() => need().revoke(code)), (ok) => track('invite_revoked', { ok })),
  access: (...a: Parameters<Share['access']>) => need().access(...a),
  setRole: (...a: Parameters<Share['setRole']>) =>
    measured(Promise.resolve().then(() => need().setRole(...a)), (ok) => track('member_role_changed', { role: a[3], ok })),
  remove: (...a: Parameters<Share['remove']>) =>
    measured(Promise.resolve().then(() => need().remove(...a)), (ok) =>
      track('member_removed', { self: a[2] === useStore.getState().account.profile?.id, ok }),
    ),
  refresh: (force = true) => share?.refresh(force) ?? Promise.resolve(false),
};

/** Пока открыта общая записка — сверяться часто (короткий опрос, см. sync.setLive). */
export function setLiveSync(on: boolean): void {
  sync?.setLive(on);
}

/** Кто вошёл (Telegram id) — для прав; null — не вошли или сервера нет. */
const useMe = (): number | null => useStore((s) => s.account.profile?.id ?? null);

/** Моя роль в партии: без сервера и в своих партиях — owner. */
export function useMatchRole(match: Pick<Match, 'id' | 'seriesId' | 'roundRobin'> | undefined): Role {
  const me = useMe();
  const shared = useStore((s) => s.shared);
  return match ? roleOf(shared, me, match) : 'owner';
}

/** Моя роль в серии / круговой. */
export function useGroupRole(groupId: string, matches: readonly Pick<Match, 'id' | 'seriesId' | 'roundRobin'>[]): Role {
  const me = useMe();
  const shared = useStore((s) => s.shared);
  return groupRoleOf(shared, me, groupId, matches);
}

/** Партия общая (есть другие участники или она чужая). */
export const isSharedMatch = (shared: SharedState, matchId: string): boolean => Boolean(shared.matches[matchId]);

/** Сверяться часто, пока открыта записка: партия общая или по ней (её серии, круговой) только что позвали. */
export function useLiveMatch(match: Pick<Match, 'id' | 'seriesId' | 'roundRobin'> | undefined): boolean {
  return useStore((s) => {
    if (!match) return false;
    if (s.shared.matches[match.id]) return true;
    return [match.id, match.seriesId, match.roundRobin?.id].some((id) => id && s.liveHints[id]);
  });
}

/** Другие участники общей партии — аватарки на главной. */
export function useParticipants(matchId: string): Person[] {
  const me = useMe();
  const shared = useStore((s) => s.shared);
  return otherParticipants(shared, me, matchId);
}

/** «С кем играл» из кэша (работает без сети). Пусто — не вошли или ни с кем. */
export function usePeople() {
  const me = useMe();
  const people = useStore((s) => s.people);
  return me !== null && people.userId === me ? people.list : [];
}
