// Сервер в памяти — по контракту docs/API.md (POST /v1/sync и общий доступ), для тестов фронтенда:
// fakeServer() (vitest) и ApiStub (e2e, общий для нескольких «телефонов» и пользователей). Настоящая реализация —
// server/src/sync.ts и server/src/sharing.ts; здесь — то же поведение попроще: last-write-wins, tombstone, seq-курсор,
// владелец записи, участники (owner / editor / viewer) партии или группы (серии / круговой), приглашения, ресинк.

import type {
  AccessInfo,
  InviteRole,
  Person,
  Role,
  ShareEntity,
  SharedInfo,
  SyncChange,
  SyncRequest,
  SyncResponse,
} from '../api/client';

interface Stored {
  change: SyncChange;
  seq: number;
}

interface InviteRec {
  code: string;
  entity: ShareEntity;
  id: string;
  role: InviteRole;
  createdBy: number;
  expiresAt: number;
  revoked: boolean;
}

const RANK: Record<Role, number> = { viewer: 1, editor: 2, owner: 3 };
const rank = (r: Role | null | undefined) => (r ? RANK[r] : 0);
const WEEK = 7 * 24 * 60 * 60 * 1000;

type Reply = { status: number; body: unknown };
const err = (status: number, code: string): Reply => ({ status, body: { error: { code, message: code } } });

export function memorySyncServer(opts: { now?: () => number } = {}) {
  const now = opts.now ?? Date.now;
  let seq = 0;
  let codeNo = 0;
  const records = new Map<string, Stored>();
  /** Группа (серия / круговая) → владелец и вид. */
  const groups = new Map<string, { ownerId: number; kind: 'series' | 'roundRobin' }>();
  /** `${type}:${id}` → (userId → роль). type: match | group. */
  const members = new Map<string, Map<number, Role>>();
  const invites = new Map<string, InviteRec>();
  const users = new Map<number, Person>();
  const key = (c: Pick<SyncChange, 'type' | 'id' | 'matchId'>) => (c.type === 'hand' ? `hand:${c.matchId}:${c.id}` : `${c.type}:${c.id}`);

  const matchRec = (id: string) => records.get(`match:${id}`);
  const groupsOf = (id: string): string[] => {
    const d = matchRec(id)?.change.data as { seriesId?: string; roundRobin?: { id?: string } } | undefined;
    return [d?.seriesId, d?.roundRobin?.id].filter((g): g is string => Boolean(g));
  };
  const memberRole = (type: 'match' | 'group', id: string, user: number) => members.get(`${type}:${id}`)?.get(user) ?? null;
  const setMember = (type: 'match' | 'group', id: string, user: number, role: Role) => {
    const k = `${type}:${id}`;
    const m = members.get(k) ?? new Map<number, Role>();
    m.set(user, role);
    members.set(k, m);
  };

  function roleForMatch(id: string, user: number): Role | null {
    const r = matchRec(id);
    if (!r) return null;
    if (r.change.ownerId === user) return 'owner';
    let best: Role | null = memberRole('match', id, user);
    for (const g of groupsOf(id)) {
      const gr = groups.get(g)?.ownerId === user ? 'owner' : memberRole('group', g, user);
      if (rank(gr) > rank(best)) best = gr;
    }
    return best;
  }
  const roleForGroup = (id: string, user: number): Role | null =>
    groups.get(id)?.ownerId === user ? 'owner' : memberRole('group', id, user);

  function roleFor(entity: ShareEntity, id: string, user: number): Role | null {
    if (entity === 'match') return matchRec(id) && !matchRec(id)!.change.deleted ? roleForMatch(id, user) : null;
    const g = groups.get(id);
    return g && g.kind === entity ? roleForGroup(id, user) : null;
  }

  const canRead = (c: SyncChange, user: number): boolean => {
    if (c.type === 'group') return roleForGroup(c.id, user) !== null;
    return roleForMatch(c.type === 'hand' ? c.matchId! : c.id, user) !== null;
  };

  /** Есть общие партии («С кем играл») — так же, как на настоящем сервере. */
  const shareSomething = (a: number, b: number) => server.people(a).some((p) => p.id === b);

  /** Записи сущности — новые номера seq (новый участник получит их обычной синхронизацией). */
  function resync(entity: ShareEntity, id: string) {
    const ids = entity === 'match' ? [id] : [...records.values()].filter((r) => r.change.type === 'match' && groupsOf(r.change.id).includes(id)).map((r) => r.change.id);
    if (entity !== 'match' && records.has(`group:${id}`)) records.get(`group:${id}`)!.seq = ++seq;
    for (const mid of ids) {
      const m = matchRec(mid);
      if (!m) continue;
      m.seq = ++seq;
      for (const r of records.values()) if (r.change.type === 'hand' && r.change.matchId === mid && !r.change.deleted) r.seq = ++seq;
    }
  }

  function snapshot(entity: ShareEntity, id: string): SyncChange[] {
    const ids = entity === 'match' ? [id] : [...records.values()].filter((r) => r.change.type === 'match' && groupsOf(r.change.id).includes(id)).map((r) => r.change.id);
    const out: SyncChange[] = [];
    if (entity !== 'match' && records.has(`group:${id}`)) out.push(records.get(`group:${id}`)!.change);
    const hands: SyncChange[] = [];
    for (const mid of ids) {
      const m = matchRec(mid);
      if (!m || m.change.deleted) continue;
      out.push(m.change);
      for (const r of records.values()) if (r.change.type === 'hand' && r.change.matchId === mid && !r.change.deleted) hands.push(r.change);
    }
    return [...out, ...hands];
  }

  const ids = (data: unknown): number[] => {
    const d = data as { teams?: Record<string, { userIds?: unknown }>; roundRobin?: { userIds?: unknown } } | undefined;
    const out = new Set<number>();
    const take = (v: unknown) => Array.isArray(v) && v.forEach((x) => typeof x === 'number' && out.add(x));
    for (const t of Object.values(d?.teams ?? {})) take(t?.userIds);
    take(d?.roundRobin?.userIds);
    return [...out];
  };

  const server = {
    /** Все записи на «сервере» (для проверок). */
    records,
    members,
    invites,
    users,
    /** Пользователь (для превью, участников, «С кем играл»). */
    addUser(p: Person) {
      users.set(p.id, p);
    },
    /** Живые партии: id → данные. */
    matches: () =>
      [...records.values()].filter((r) => r.change.type === 'match' && !r.change.deleted).map((r) => ({ id: r.change.id, ...r.change.data })),
    /** Живые сдачи партии. */
    hands: (matchId: string) =>
      [...records.values()].filter((r) => r.change.type === 'hand' && r.change.matchId === matchId && !r.change.deleted).map((r) => r.change),
    /** Роль пользователя (для проверок). */
    roleFor,

    handle(body: SyncRequest, ownerId = 111): SyncResponse {
      const user = ownerId;
      const rejected: SyncResponse['rejected'] = [];
      const order = { group: 0, match: 1, hand: 2 } as const;
      for (const c of [...body.changes].sort((a, b) => order[a.type] - order[b.type])) {
        const reject = (code: string) => rejected.push({ type: c.type, id: c.id, ...(c.matchId ? { matchId: c.matchId } : {}), code });
        if (c.type === 'hand' && !records.has(`match:${c.matchId}`)) {
          reject('unknown_match');
          continue;
        }
        const k = key(c);
        const cur = records.get(k);
        // Права: сдача — как к партии; партия — как к партии (новая — своя, но в чужую группу — только редактор).
        if (c.type === 'hand' && rank(roleForMatch(c.matchId!, user)) < 2) {
          reject('forbidden');
          continue;
        }
        if (c.type === 'match' && cur && rank(roleForMatch(c.id, user)) < 2) {
          reject('forbidden');
          continue;
        }
        if (c.type === 'match' && !c.deleted) {
          const d = c.data as { seriesId?: string; roundRobin?: { id?: string } } | undefined;
          const refs: [string | undefined, 'series' | 'roundRobin'][] = [
            [d?.seriesId, 'series'],
            [d?.roundRobin?.id, 'roundRobin'],
          ];
          if (refs.some(([g]) => g && groups.has(g) && rank(roleForGroup(g, user)) < 2)) {
            reject('forbidden');
            continue;
          }
          for (const [g, kind] of refs) if (g && !groups.has(g)) groups.set(g, { ownerId: user, kind });
        }
        const clean: SyncChange = { type: c.type, id: c.id, updatedAt: c.updatedAt, ...(c.matchId ? { matchId: c.matchId } : {}) };
        if (c.deleted) clean.deleted = true;
        else clean.data = c.data;
        if (cur) {
          if (c.updatedAt < cur.change.updatedAt) continue;
          if (c.updatedAt === cur.change.updatedAt && JSON.stringify({ ...cur.change, ownerId: undefined }) === JSON.stringify({ ...clean, ownerId: undefined })) continue;
        }
        const wasDeleted = cur?.change.deleted;
        const before = cur ? ids(cur.change.data) : [];
        const owner = c.type === 'hand' ? matchRec(c.matchId!)!.change.ownerId! : (cur?.change.ownerId ?? user);
        records.set(k, { change: { ...clean, ownerId: owner }, seq: ++seq });
        // Партия вернулась — её сдачи отдаём заново.
        if (c.type === 'match' && wasDeleted && !c.deleted) {
          for (const [hk, r] of records) if (r.change.type === 'hand' && r.change.matchId === c.id && !r.change.deleted) records.set(hk, { ...r, seq: ++seq });
        }
        // Игроки за столом (выбраны по аватарке) — редакторы: круговой целиком, иначе партии.
        if (c.type === 'match' && owner === user && !c.deleted) {
          const rrId = (c.data as { roundRobin?: { id?: string } } | undefined)?.roundRobin?.id;
          const target: [ShareEntity, string] = rrId && groups.get(rrId)?.ownerId === user ? ['roundRobin', rrId] : ['match', c.id];
          for (const pid of ids(c.data)) {
            if (pid === user || before.includes(pid) || !shareSomething(user, pid)) continue;
            const type = target[0] === 'match' ? 'match' : 'group';
            if (rank(memberRole(type, target[1], pid)) >= 2) continue;
            const had = roleFor(target[0], target[1], pid);
            setMember(type, target[1], pid, 'editor');
            if (!had) resync(target[0], target[1]);
          }
        }
      }
      const cursor = Number(body.cursor) || 0;
      const fresh = [...records.values()]
        .filter((r) => r.seq > cursor)
        .filter((r) => r.change.type !== 'hand' || !records.get(`match:${r.change.matchId}`)?.change.deleted)
        .filter((r) => canRead(r.change, user))
        .sort((a, b) => a.seq - b.seq);
      const out: SyncChange[] = [];
      const withMatch = new Set(fresh.filter((r) => r.change.type === 'match').map((r) => r.change.id));
      for (const r of fresh) {
        if (r.change.type === 'hand' && !withMatch.has(r.change.matchId!)) {
          withMatch.add(r.change.matchId!);
          out.push(records.get(`match:${r.change.matchId}`)!.change);
        }
      }
      // Группы и партии раньше сдач (как у настоящего сервера).
      out.push(...fresh.filter((r) => r.change.type !== 'hand').map((r) => r.change), ...fresh.filter((r) => r.change.type === 'hand').map((r) => r.change));
      return { changes: out, cursor: String(seq), hasMore: false, rejected };
    },

    /** Общий доступ: маршруты /v1/invites, /v1/access, /v1/members, /v1/people, /v1/shared. null — путь не наш. */
    route(method: string, path: string, body: unknown, user: number): Reply | null {
      const b = (body ?? {}) as Record<string, unknown>;
      let m: RegExpExecArray | null;
      if (method === 'POST' && path === '/v1/invites') {
        const entity = b.entity as ShareEntity;
        const id = String(b.id);
        const role = b.role as InviteRole;
        const mine = roleFor(entity, id, user);
        if (!mine) return err(404, 'not_found');
        if (mine === 'viewer' || (mine === 'editor' && role !== 'viewer')) return err(403, 'forbidden');
        const code = `INV${String(++codeNo).padStart(9, '0')}`;
        const rec: InviteRec = { code, entity, id, role, createdBy: user, expiresAt: now() + WEEK, revoked: false };
        invites.set(code, rec);
        return { status: 201, body: { code, entity, id, role, expiresAt: new Date(rec.expiresAt).toISOString(), url: null } };
      }
      if ((m = /^\/v1\/invites\/([^/]+)(\/accept)?$/.exec(path))) {
        const inv = invites.get(m[1]!);
        if (method === 'DELETE') {
          if (!inv) return err(404, 'invite_not_found');
          if (roleFor(inv.entity, inv.id, user) !== 'owner' && inv.createdBy !== user) return err(403, 'forbidden');
          inv.revoked = true;
          return { status: 200, body: { ok: true } };
        }
        if (!inv) return err(404, 'invite_not_found');
        if (inv.revoked) return err(410, 'invite_revoked');
        if (inv.expiresAt <= now()) return err(410, 'invite_expired');
        if (method === 'GET' && !m[2]) {
          const data = (inv.entity === 'match'
            ? matchRec(inv.id)?.change.data
            : [...records.values()].filter((r) => r.change.type === 'match' && groupsOf(r.change.id).includes(inv.id)).pop()?.change.data) as
            | { teams?: { A: { name: string }; B: { name: string } }; roundRobin?: { players?: string[] } }
            | undefined;
          return {
            status: 200,
            body: {
              code: inv.code,
              entity: inv.entity,
              id: inv.id,
              role: inv.role,
              expiresAt: new Date(inv.expiresAt).toISOString(),
              invitedBy: users.get(inv.createdBy) ?? null,
              ...(inv.entity === 'roundRobin' ? { players: data?.roundRobin?.players ?? [] } : { teams: [data?.teams?.A.name ?? '', data?.teams?.B.name ?? ''] }),
              myRole: roleFor(inv.entity, inv.id, user),
            },
          };
        }
        if (method === 'POST' && m[2]) {
          const before = roleFor(inv.entity, inv.id, user);
          let role: Role = before ?? inv.role;
          if (rank(before) < rank(inv.role)) {
            setMember(inv.entity === 'match' ? 'match' : 'group', inv.id, user, inv.role);
            role = inv.role;
            if (!before) resync(inv.entity, inv.id);
          }
          return { status: 200, body: { entity: inv.entity, id: inv.id, role, changes: snapshot(inv.entity, inv.id) } };
        }
      }
      if ((m = /^\/v1\/access\/(match|series|roundRobin)\/([^/]+)$/.exec(path)) && method === 'GET') {
        const entity = m[1] as ShareEntity;
        const id = decodeURIComponent(m[2]!);
        const mine = roleFor(entity, id, user);
        if (!mine) return err(404, 'not_found');
        const type = entity === 'match' ? 'match' : 'group';
        const ownerId = entity === 'match' ? matchRec(id)!.change.ownerId! : groups.get(id)!.ownerId;
        const all = new Map<number, { role: Role; via: 'direct' | 'group' }>([[ownerId, { role: 'owner', via: 'direct' }]]);
        for (const [u, role] of members.get(`${type}:${id}`) ?? []) if (rank(role) > rank(all.get(u)?.role)) all.set(u, { role, via: 'direct' });
        if (entity === 'match') {
          for (const g of groupsOf(id)) {
            const go = groups.get(g)?.ownerId;
            if (go !== undefined && !all.has(go)) all.set(go, { role: 'owner', via: 'group' });
            for (const [u, role] of members.get(`group:${g}`) ?? []) if (rank(role) > rank(all.get(u)?.role)) all.set(u, { role, via: 'group' });
          }
        }
        const info: AccessInfo = {
          entity,
          id,
          ownerId,
          myRole: mine,
          members: [...all.entries()]
            .filter(([u]) => users.has(u))
            .map(([u, x]) => ({ userId: u, user: users.get(u)!, role: x.role, via: x.via }))
            .sort((a, b) => rank(b.role) - rank(a.role)),
          invites:
            mine === 'viewer'
              ? []
              : [...invites.values()]
                  .filter((i) => i.entity === entity && i.id === id && !i.revoked && i.expiresAt > now() && (mine === 'owner' || i.createdBy === user))
                  .map((i) => ({ code: i.code, role: i.role, expiresAt: new Date(i.expiresAt).toISOString(), createdBy: i.createdBy })),
        };
        return { status: 200, body: info };
      }
      if ((m = /^\/v1\/members\/(match|series|roundRobin)\/([^/]+)\/(\d+)$/.exec(path))) {
        const entity = m[1] as ShareEntity;
        const id = decodeURIComponent(m[2]!);
        const target = Number(m[3]);
        const mine = roleFor(entity, id, user);
        if (!mine) return err(404, 'not_found');
        const type = entity === 'match' ? 'match' : 'group';
        const list = members.get(`${type}:${id}`);
        if (!list?.has(target)) return err(404, 'member_not_found');
        if (list.get(target) === 'owner') return err(403, 'forbidden');
        if (method === 'PUT') {
          if (mine !== 'owner') return err(403, 'forbidden');
          list.set(target, b.role as Role);
          return { status: 200, body: { userId: target, role: b.role } };
        }
        if (method === 'DELETE') {
          if (mine !== 'owner' && target !== user) return err(403, 'forbidden');
          list.delete(target);
          return { status: 200, body: { ok: true } };
        }
      }
      if (method === 'GET' && path === '/v1/shared') return { status: 200, body: server.shared(user) };
      if (method === 'GET' && path === '/v1/people') return { status: 200, body: { people: server.people(user) } };
      return null;
    },

    shared(user: number): SharedInfo {
      const out: SharedInfo = { matches: [], groups: [], users: [] };
      const everyone = new Set<number>();
      for (const r of records.values()) {
        if (r.change.type !== 'match' || r.change.deleted) continue;
        const role = roleForMatch(r.change.id, user);
        if (!role) continue;
        const owner = r.change.ownerId!;
        const all = new Set<number>([owner, ...(members.get(`match:${r.change.id}`)?.keys() ?? [])]);
        for (const g of groupsOf(r.change.id)) {
          const go = groups.get(g)?.ownerId;
          if (go !== undefined) all.add(go);
          for (const u of members.get(`group:${g}`)?.keys() ?? []) all.add(u);
        }
        if (all.size < 2) continue;
        out.matches.push({ id: r.change.id, role, ownerId: owner, userIds: [...all] });
        all.forEach((u) => everyone.add(u));
      }
      for (const [id, g] of groups) {
        const role = roleForGroup(id, user);
        const list = new Set<number>([g.ownerId, ...(members.get(`group:${id}`)?.keys() ?? [])]);
        if (!role || list.size < 2) continue;
        out.groups.push({ id, kind: g.kind, role, ownerId: g.ownerId, userIds: [...list] });
        list.forEach((u) => everyone.add(u));
      }
      out.users = [...everyone].filter((u) => users.has(u)).map((u) => users.get(u)!);
      return out;
    },

    people(user: number) {
      const last = new Map<number, number>();
      for (const m of server.shared(user).matches) {
        const at = matchRec(m.id)!.change.updatedAt;
        for (const u of m.userIds) if (u !== user) last.set(u, Math.max(last.get(u) ?? 0, at));
      }
      return [...last.entries()]
        .filter(([u]) => users.has(u))
        .sort((a, b) => b[1] - a[1])
        .map(([u, at]) => ({ ...users.get(u)!, lastPlayedAt: new Date(at).toISOString() }));
    },
  };
  return server;
}

export type MemorySyncServer = ReturnType<typeof memorySyncServer>;
