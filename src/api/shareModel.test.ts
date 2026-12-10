import { describe, expect, it } from 'vitest';
import type { SharedInfo } from './client';
import { canWrite, EMPTY_SHARED, groupRoleOf, otherParticipants, revokedMatches, roleOf, sharedFromInfo, type SharedState } from './shareModel';

const ME = 111;
const BOB = 222;
const person = (id: number, firstName: string) => ({ id, firstName, lastName: null, username: null, photoUrl: null });

const info = (patch: Partial<SharedInfo> = {}): SharedInfo => ({
  matches: [
    { id: 'mine', role: 'owner', ownerId: ME, userIds: [ME, BOB] },
    { id: 'his', role: 'viewer', ownerId: BOB, userIds: [BOB, ME] },
    { id: 'rr1', role: 'editor', ownerId: BOB, userIds: [BOB, ME] },
  ],
  groups: [{ id: 'RR', kind: 'roundRobin', role: 'editor', ownerId: BOB, userIds: [BOB, ME] }],
  users: [person(ME, 'Я'), person(BOB, 'Боб')],
  ...patch,
});

const shared = (patch: Partial<SharedInfo> = {}, prev: SharedState = EMPTY_SHARED) => sharedFromInfo(info(patch), prev, ME);

describe('роль в партии', () => {
  it('без входа или чужой кэш — owner (как без сервера)', () => {
    expect(roleOf(shared(), null, { id: 'his' })).toBe('owner');
    expect(roleOf({ ...shared(), userId: 999 }, ME, { id: 'his' })).toBe('owner');
  });

  it('из /v1/shared: своя — owner, чужая — viewer / editor', () => {
    const s = shared();
    expect(roleOf(s, ME, { id: 'mine' })).toBe('owner');
    expect(roleOf(s, ME, { id: 'his' })).toBe('viewer');
    expect(roleOf(s, ME, { id: 'rr1' })).toBe('editor');
    expect(canWrite('viewer')).toBe(false);
    expect(canWrite('editor')).toBe(true);
  });

  it('свежая чужая партия без сведений: по её круговой; совсем неизвестная — пока только смотреть', () => {
    const s = { ...shared(), owners: { fresh: BOB, unknown: BOB, own: ME } };
    expect(roleOf(s, ME, { id: 'fresh', roundRobin: { id: 'RR', players: [], seats: { A: [0, 1], B: [2, 3] } } })).toBe('editor');
    expect(roleOf(s, ME, { id: 'unknown' })).toBe('viewer');
    expect(roleOf(s, ME, { id: 'own' })).toBe('owner');
    expect(roleOf(s, ME, { id: 'local-only' })).toBe('owner');
  });

  it('роль в группе: из /v1/shared, иначе — самая слабая среди её партий', () => {
    const s = { ...shared(), owners: { a: BOB } };
    expect(groupRoleOf(s, ME, 'RR', [])).toBe('editor');
    expect(groupRoleOf(s, ME, 'S', [{ id: 'mine' }, { id: 'his' }])).toBe('viewer');
    expect(groupRoleOf(s, ME, 'S2', [{ id: 'mine' }])).toBe('owner');
  });
});

describe('доступ отозвали', () => {
  it('чужая партия пропала из /v1/shared — убрать с телефона; свои и неизвестные не трогаем', () => {
    const prev = shared();
    const next = shared({ matches: [{ id: 'mine', role: 'owner', ownerId: ME, userIds: [ME, BOB] }] });
    expect(revokedMatches(prev, next, ME, ['mine', 'his', 'rr1', 'local'])).toEqual(['his', 'rr1']);
    // Своя партия, из которой ушли все участники, остаётся.
    const lonely = shared({ matches: [] });
    expect(revokedMatches(prev, lonely, ME, ['mine'])).toEqual([]);
    // Кэш другого аккаунта — ничего не убираем.
    expect(revokedMatches({ ...prev, userId: 999 }, next, ME, ['his'])).toEqual([]);
  });
});

describe('аватарки участников', () => {
  it('кроме меня; своя партия без участников — пусто', () => {
    const s = shared();
    expect(otherParticipants(s, ME, 'mine').map((p) => p.firstName)).toEqual(['Боб']);
    expect(otherParticipants(s, ME, 'solo')).toEqual([]);
    expect(otherParticipants(s, null, 'mine')).toEqual([]);
  });

  it('владельцы из синхронизации переживают обновление /v1/shared', () => {
    const prev = { ...shared(), owners: { x: BOB } };
    expect(sharedFromInfo(info(), prev, ME).owners).toMatchObject({ x: BOB, his: BOB, mine: ME });
    expect(sharedFromInfo(info(), { ...prev, userId: 5 }, ME).owners.x).toBeUndefined();
  });
});
