import { describe, expect, it } from 'vitest';
import type { Hand, Match } from '../domain/types';
import { input, match } from '../test/builders';
import type { SyncChange } from './client';
import { applyRemote, changesFor, diffData, everything, handKey, matchData, matchKey, type OutboxEntry, type SyncData } from './syncModel';

const T = 1_000_000;
const h = (id: string, cardsA: number, at = T): Hand => ({ id, input: input({ cardsA }), createdAt: at, updatedAt: at });
const m = (id: string, hands: Hand[] = [], over: Partial<Match> = {}): Match => ({ ...match([], { id, createdAt: T, updatedAt: T }), hands, ...over });
const data = (matches: Match[], deleted: Record<string, number> = {}): SyncData => ({ matches, deleted });
const keys = (entries: OutboxEntry[]) => entries.map((e) => (e.t === 'm' ? `m:${e.id}${e.all ? '+all' : ''}` : `h:${e.m}:${e.id}`));
const none = new Map<string, OutboxEntry>();

const remoteMatch = (mm: Match, at = mm.updatedAt!): SyncChange => ({ type: 'match', id: mm.id, updatedAt: at, data: matchData(mm) });
const remoteHand = (matchId: string, hh: Hand): SyncChange => ({
  type: 'hand',
  id: hh.id,
  matchId,
  updatedAt: hh.updatedAt!,
  data: { input: hh.input, createdAt: hh.createdAt },
});

describe('diffData — что поставить в очередь', () => {
  it('новая партия — целиком со сдачами; правка партии — только партия; сдачи — по одной', () => {
    const a = m('a', [h('h1', 100)]);
    expect(keys(diffData(data([]), data([a]), T))).toEqual(['m:a+all']);

    const finished = { ...a, finishedAt: T + 5, updatedAt: T + 5 };
    expect(keys(diffData(data([a]), data([finished]), T))).toEqual(['m:a']);

    const added = { ...a, updatedAt: T + 6, hands: [...a.hands, h('h2', 80, T + 6)] };
    expect(keys(diffData(data([a]), data([added]), T))).toEqual(['m:a', 'h:a:h2']);

    const edited = { ...added, hands: [added.hands[0]!, { ...added.hands[1]!, input: input({ cardsA: 40 }), updatedAt: T + 7 }] };
    expect(keys(diffData(data([added]), data([edited]), T))).toEqual(['h:a:h2']);
  });

  it('удалённая сдача и удалённая партия — с временем удаления', () => {
    const a = m('a', [h('h1', 100), h('h2', 50)]);
    const undo = { ...a, hands: [a.hands[0]!], updatedAt: T + 1 };
    const d = diffData(data([a]), data([undo]), T + 1);
    expect(keys(d)).toEqual(['m:a', 'h:a:h2']);
    expect(d[1]!.at).toBe(T + 1);

    const gone = diffData(data([a]), data([], { a: T + 9 }), T + 10);
    expect(gone).toEqual([{ t: 'm', id: 'a', at: T + 9 }]);
  });

  it('перечитанный стор (новые ссылки, то же содержимое) — ничего', () => {
    const a = m('a', [h('h1', 100)]);
    const copy = JSON.parse(JSON.stringify(a)) as Match;
    expect(diffData(data([a]), data([copy]), T)).toEqual([]);
  });
});

describe('changesFor — что уходит на сервер', () => {
  it('партия без id/hands/updatedAt; «всё» — со сдачами; нет в сторе — tombstone', () => {
    const a = m('a', [h('h1', 100)], { seriesId: 's1' });
    const [own, hand1] = changesFor({ t: 'm', id: 'a', all: true, at: 0 }, data([a]));
    expect(own).toEqual({ type: 'match', id: 'a', updatedAt: T, data: matchData(a) });
    expect(own!.data).not.toHaveProperty('hands');
    expect(own!.data).not.toHaveProperty('id');
    expect(own!.data).toMatchObject({ seriesId: 's1' });
    expect(hand1).toEqual({ type: 'hand', id: 'h1', matchId: 'a', updatedAt: T, data: { input: a.hands[0]!.input, createdAt: T } });

    expect(changesFor({ t: 'm', id: 'x', at: 5 }, data([], { x: 3 }))).toEqual([{ type: 'match', id: 'x', updatedAt: 3, deleted: true }]);
    expect(changesFor({ t: 'h', id: 'gone', m: 'a', at: 7 }, data([a]))).toEqual([
      { type: 'hand', id: 'gone', matchId: 'a', updatedAt: 7, deleted: true },
    ]);
    // Сдача удалённой партии — не нужна, уйдёт отметка партии.
    expect(changesFor({ t: 'h', id: 'h1', m: 'zz', at: 7 }, data([a]))).toEqual([]);
  });

  it('старая сдача без updatedAt — по времени записи', () => {
    const old = m('a', [{ id: 'h1', input: input(), createdAt: 42 }]);
    expect(changesFor({ t: 'h', id: 'h1', m: 'a', at: 0 }, data([old]))[0]!.updatedAt).toBe(42);
  });

  it('первая выгрузка: все партии целиком и отметки об удалении', () => {
    expect(keys(everything(data([m('a'), m('b')], { c: 1, a: 0 }), T))).toEqual(['m:a+all', 'm:b+all', 'm:c']);
  });
});

describe('applyRemote — применение пришедшего', () => {
  it('новая партия и её сдачи появляются; сдачи — по порядку записи; новые партии — первыми', () => {
    const local = m('old', [], { createdAt: T - 100 });
    const remote = m('new', [], { createdAt: T + 100, updatedAt: T + 100 });
    const r = applyRemote(data([local]), [remoteMatch(remote), remoteHand('new', h('h2', 50, T + 20)), remoteHand('new', h('h1', 100, T + 10))], none, T);
    expect(r.changed).toBe(true);
    expect(r.matches.map((x) => x.id)).toEqual(['new', 'old']);
    expect(r.matches[0]!.hands.map((x) => x.id)).toEqual(['h1', 'h2']);
    expect(r.repush).toEqual([]);
  });

  it('то же самое ещё раз (эхо своей отправки) — стор не трогаем', () => {
    const a = m('a', [h('h1', 100)]);
    const before = data([a]);
    const r = applyRemote(before, [remoteMatch(a), remoteHand('a', a.hands[0]!)], none, T);
    expect(r.changed).toBe(false);
    expect(r.matches).toBe(before.matches);
  });

  it('пришедшее новее — заменяет; сдачи партии при этом остаются', () => {
    const a = m('a', [h('h1', 100)]);
    const r = applyRemote(data([a]), [remoteMatch({ ...a, finishedAt: T + 5 }, T + 5)], none, T);
    expect(r.matches[0]).toMatchObject({ finishedAt: T + 5, updatedAt: T + 5 });
    expect(r.matches[0]!.hands).toBe(a.hands);
  });

  it('несинхронизированная локальная правка не теряется: локальное новее или равно и в очереди — остаётся', () => {
    const a = m('a', [h('h1', 100, T + 10)], { updatedAt: T + 10 });
    const pending = new Map([
      [matchKey('a'), { t: 'm', id: 'a', at: T } as OutboxEntry],
      [handKey('a', 'h1'), { t: 'h', id: 'h1', m: 'a', at: T } as OutboxEntry],
    ]);
    const older = applyRemote(data([a]), [remoteMatch({ ...a, finishedAt: 1 }, T + 1), remoteHand('a', h('h1', 5, T + 1))], pending, T);
    expect(older.changed).toBe(false);
    expect(older.repush).toEqual([]); // уже в очереди
    const tie = applyRemote(data([a]), [remoteHand('a', h('h1', 5, T + 10))], pending, T);
    expect(tie.changed).toBe(false);
  });

  it('локальное новее, но не в очереди — отправить снова (сервер догонит)', () => {
    const a = m('a', [h('h1', 100, T + 10)], { updatedAt: T + 10 });
    const r = applyRemote(data([a]), [remoteMatch(a, T + 1), remoteHand('a', h('h1', 5, T + 1))], none, T + 50);
    expect(r.changed).toBe(false);
    expect(keys(r.repush)).toEqual(['m:a', 'h:a:h1']);
  });

  it('равное время, не в очереди — берём серверное (так телефоны сходятся)', () => {
    const a = m('a', [h('h1', 100, T + 10)]);
    const r = applyRemote(data([a]), [remoteHand('a', h('h1', 7, T + 10))], none, T);
    expect(r.matches[0]!.hands[0]!.input.cardsA).toBe(7);
  });

  it('удаление партии с сервера: новее локального — партия исчезает, отметка остаётся; старше — партия остаётся', () => {
    const a = m('a', [h('h1', 100)]);
    const tomb: SyncChange = { type: 'match', id: 'a', updatedAt: T + 5, deleted: true };
    const r = applyRemote(data([a]), [tomb], none, T);
    expect(r.matches).toEqual([]);
    expect(r.deleted).toEqual({ a: T + 5 });

    const fresh = { ...a, updatedAt: T + 9 };
    const kept = applyRemote(data([fresh]), [tomb], none, T);
    expect(kept.matches).toEqual([fresh]);
    expect(keys(kept.repush)).toEqual(['m:a']);
  });

  it('удалённая здесь партия: старая правка с сервера её не возвращает, более новая — возвращает', () => {
    const a = m('a');
    expect(applyRemote(data([], { a: T + 5 }), [remoteMatch(a, T + 1)], none, T).matches).toEqual([]);
    const back = applyRemote(data([], { a: T + 5 }), [remoteMatch(a, T + 8)], none, T);
    expect(back.matches.map((x) => x.id)).toEqual(['a']);
    expect(back.deleted).toEqual({});
  });

  it('удалённая здесь сдача (в очереди) не возвращается от старой версии; удаление с сервера убирает сдачу', () => {
    const a = m('a', [h('h2', 50)]);
    const pending = new Map([[handKey('a', 'h1'), { t: 'h', id: 'h1', m: 'a', at: T + 5 } as OutboxEntry]]);
    expect(applyRemote(data([a]), [remoteHand('a', h('h1', 100, T + 1))], pending, T).changed).toBe(false);

    const r = applyRemote(data([a]), [{ type: 'hand', id: 'h2', matchId: 'a', updatedAt: T + 1, deleted: true }], none, T);
    expect(r.matches[0]!.hands).toEqual([]);
  });

  it('сдача партии, которой здесь нет (удалена), — пропускается', () => {
    const r = applyRemote(data([], { a: T + 5 }), [remoteHand('a', h('h1', 100))], none, T);
    expect(r.changed).toBe(false);
  });
});
