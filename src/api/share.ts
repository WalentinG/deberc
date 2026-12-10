// Общий доступ: приглашения, участники, «С кем играл», сведения об общих партиях — без React и глобальных объектов.
// Всё снаружи (API, вход, стор, синхронизация) передаётся в createShare; подключение — src/api/index.ts.
//
// Когда обновляем сведения (GET /v1/shared + GET /v1/people): после обмена синхронизации — не чаще раза в
// SHARED_REFRESH_MS, сразу — если пришла чужая партия, о которой ничего не знаем, после принятия приглашения
// и действий с участниками. Доступ к чужой партии пропал (убрали из участников) — она убирается с телефона.

import type { AcceptResult, AccessInfo, Api, Invite, InvitePreview, InviteRole, PlayedWith, ShareEntity } from './client';
import { ApiError } from './client';
import { cleanPeople, EMPTY_SHARED, revokedMatches, sharedFromInfo, type SharedState } from './shareModel';
import type { Sync } from './sync';

export const SHARED_REFRESH_MS = 30_000;

export interface ShareDeps {
  api: Api;
  /** Запрос с токеном (Account.call): undefined — нет входа или связи. */
  call: <T>(fn: (token: string) => Promise<T>) => Promise<T | undefined>;
  userId: () => number | null;
  online: () => boolean;
  getShared: () => SharedState;
  setShared: (s: SharedState) => void;
  setPeople: (p: { userId: number | null; list: PlayedWith[] }) => void;
  /** id партий на телефоне. */
  localMatchIds: () => string[];
  sync: Pick<Sync, 'ingest' | 'prune' | 'syncNow'>;
  now: () => number;
}

/** Ошибка действия для интерфейса: код сервера (invite_expired…) или 'offline'. */
export class ShareError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

export interface Share {
  /** Обновить сведения об общих партиях и «С кем играл». force — не смотреть на паузу. */
  refresh(force?: boolean): Promise<boolean>;
  /** Пришли владельцы партий из синхронизации: чужая незнакомая — обновить сведения сразу. */
  noteOwners(owners: Record<string, number>): void;
  createInvite(entity: ShareEntity, id: string, role: InviteRole): Promise<Invite>;
  preview(code: string): Promise<InvitePreview>;
  accept(code: string): Promise<AcceptResult>;
  revoke(code: string): Promise<void>;
  access(entity: ShareEntity, id: string): Promise<AccessInfo>;
  setRole(entity: ShareEntity, id: string, userId: number, role: InviteRole): Promise<void>;
  remove(entity: ShareEntity, id: string, userId: number): Promise<void>;
  /** «Выйти на этом телефоне»: забыть сведения. */
  reset(): void;
}

export function createShare(deps: ShareDeps): Share {
  let lastRefresh = 0;
  let refreshing: Promise<boolean> | null = null;

  /** Запрос, который должен пройти: нет входа/связи — ShareError('offline'), ошибка сервера — ShareError(code). */
  async function must<T>(fn: (token: string) => Promise<T>): Promise<T> {
    if (deps.userId() === null || !deps.online()) throw new ShareError('offline');
    let failure: unknown = null;
    // Ответ заворачиваем: undefined от call — «не получилось», а не пустой ответ (DELETE / PUT ничего не возвращают).
    const r = await deps.call(async (token) => {
      try {
        return { value: await fn(token) };
      } catch (e) {
        // Ошибки 4xx — ответ по делу (просрочено, нет прав): не «нет связи», а причина для интерфейса.
        if (e instanceof ApiError && e.kind === 'http' && e.status >= 400 && e.status < 500 && e.status !== 401) {
          failure = e;
          return undefined;
        }
        throw e;
      }
    });
    if (failure) throw new ShareError((failure as ApiError).code);
    if (r === undefined) throw new ShareError('offline');
    return r.value;
  }

  function refresh(force = false): Promise<boolean> {
    const me = deps.userId();
    if (me === null || !deps.online()) return Promise.resolve(false);
    if (!force && deps.now() - lastRefresh < SHARED_REFRESH_MS) return Promise.resolve(true);
    refreshing ??= (async () => {
      try {
        const info = await deps.call((token) => deps.api.shared(token));
        if (!info || deps.userId() !== me) return false;
        lastRefresh = deps.now();
        const prev = deps.getShared();
        const next = sharedFromInfo(info, prev, me);
        deps.setShared(next);
        const gone = revokedMatches(prev, next, me, deps.localMatchIds());
        if (gone.length > 0) deps.sync.prune(gone);
        const people = await deps.call((token) => deps.api.people(token));
        if (people && deps.userId() === me) deps.setPeople({ userId: me, list: cleanPeople(people) });
        return true;
      } finally {
        refreshing = null;
      }
    })();
    return refreshing;
  }

  return {
    refresh,
    noteOwners(owners) {
      const me = deps.userId();
      if (me === null) return;
      const cur = deps.getShared();
      const base = cur.userId === me ? cur : { ...EMPTY_SHARED, userId: me };
      const added = Object.entries(owners).filter(([id, o]) => base.owners[id] !== o);
      if (added.length === 0) return;
      deps.setShared({ ...base, owners: { ...base.owners, ...Object.fromEntries(added) } });
      // Чужая партия, о которой не знаем роли, — узнать сразу (после обмена).
      if (added.some(([id, o]) => o !== me && !base.matches[id])) lastRefresh = 0;
    },
    createInvite: (entity, id, role) => must((token) => deps.api.createInvite(token, { entity, id, role })),
    preview: (code) => must((token) => deps.api.invitePreview(token, code)),
    async accept(code) {
      const r = await must((token) => deps.api.acceptInvite(token, code));
      deps.sync.ingest(r.changes);
      await refresh(true);
      void deps.sync.syncNow();
      return r;
    },
    revoke: (code) => must((token) => deps.api.revokeInvite(token, code)),
    access: (entity, id) => must((token) => deps.api.access(token, entity, id)),
    async setRole(entity, id, userId, role) {
      await must((token) => deps.api.setMemberRole(token, entity, id, userId, role));
      void refresh(true);
    },
    async remove(entity, id, userId) {
      await must((token) => deps.api.removeMember(token, entity, id, userId));
      await refresh(true);
    },
    reset() {
      lastRefresh = 0;
      deps.setShared(EMPTY_SHARED);
      deps.setPeople({ userId: null, list: [] });
    },
  };
}
