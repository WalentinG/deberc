// Сервер синхронизации в памяти — по контракту docs/API.md (POST /v1/sync), для тестов фронтенда:
// fakeServer() (vitest) и ApiStub (e2e, общий для двух «телефонов»). Настоящая реализация — server/src/sync.ts;
// здесь — то же поведение без групп и прав: записи одного пользователя, last-write-wins, tombstone, seq-курсор.

import type { SyncChange, SyncRequest, SyncResponse } from '../api/client';

interface Stored {
  change: SyncChange;
  seq: number;
}

export function memorySyncServer() {
  let seq = 0;
  const records = new Map<string, Stored>();
  const key = (c: Pick<SyncChange, 'type' | 'id' | 'matchId'>) => (c.type === 'hand' ? `hand:${c.matchId}:${c.id}` : `${c.type}:${c.id}`);

  const server = {
    /** Все записи на «сервере» (для проверок). */
    records,
    /** Живые партии: id → данные. */
    matches: () =>
      [...records.values()].filter((r) => r.change.type === 'match' && !r.change.deleted).map((r) => ({ id: r.change.id, ...r.change.data })),
    /** Живые сдачи партии. */
    hands: (matchId: string) =>
      [...records.values()].filter((r) => r.change.type === 'hand' && r.change.matchId === matchId && !r.change.deleted).map((r) => r.change),
    handle(body: SyncRequest, ownerId = 111): SyncResponse {
      const rejected: SyncResponse['rejected'] = [];
      const order = { group: 0, match: 1, hand: 2 } as const;
      for (const c of [...body.changes].sort((a, b) => order[a.type] - order[b.type])) {
        if (c.type === 'hand' && !records.has(`match:${c.matchId}`)) {
          rejected.push({ type: c.type, id: c.id, matchId: c.matchId, code: 'unknown_match' });
          continue;
        }
        const k = key(c);
        const cur = records.get(k);
        const clean: SyncChange = { type: c.type, id: c.id, updatedAt: c.updatedAt, ...(c.matchId ? { matchId: c.matchId } : {}) };
        if (c.deleted) clean.deleted = true;
        else clean.data = c.data;
        if (cur) {
          if (c.updatedAt < cur.change.updatedAt) continue;
          if (c.updatedAt === cur.change.updatedAt && JSON.stringify({ ...cur.change, ownerId: undefined }) === JSON.stringify({ ...clean, ownerId: undefined })) continue;
        }
        const wasDeleted = cur?.change.deleted;
        records.set(k, { change: { ...clean, ownerId }, seq: ++seq });
        // Партия вернулась — её сдачи отдаём заново.
        if (c.type === 'match' && wasDeleted && !c.deleted) {
          for (const [hk, r] of records) if (r.change.type === 'hand' && r.change.matchId === c.id && !r.change.deleted) records.set(hk, { ...r, seq: ++seq });
        }
      }
      const cursor = Number(body.cursor) || 0;
      const fresh = [...records.values()]
        .filter((r) => r.seq > cursor)
        .filter((r) => r.change.type !== 'hand' || !records.get(`match:${r.change.matchId}`)?.change.deleted)
        .sort((a, b) => a.seq - b.seq);
      const out: SyncChange[] = [];
      const withMatch = new Set(fresh.filter((r) => r.change.type === 'match').map((r) => r.change.id));
      for (const r of fresh) {
        if (r.change.type === 'hand' && !withMatch.has(r.change.matchId!)) {
          withMatch.add(r.change.matchId!);
          out.push(records.get(`match:${r.change.matchId}`)!.change);
        }
      }
      // Партии раньше сдач (как у настоящего сервера: группы, партии, сдачи).
      out.push(...fresh.filter((r) => r.change.type !== 'hand').map((r) => r.change), ...fresh.filter((r) => r.change.type === 'hand').map((r) => r.change));
      return { changes: out, cursor: String(seq), hasMore: false, rejected };
    },
  };
  return server;
}

export type MemorySyncServer = ReturnType<typeof memorySyncServer>;
