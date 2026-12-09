import { describe, expect, it } from 'vitest';
import type { Match } from '../domain/types';
import { klabor, match, rulesWith } from '../test/builders';
import type { CloudSnapshot, Snapshot } from './codec';
import { matchStamp, merge, TOMBSTONE_TTL } from './merge';

const prefs = { themeId: 'telegram', settings: { haptics: true, confirmUndo: false }, defaultRules: klabor };
const local = (over: Partial<Snapshot> = {}): Snapshot => ({ matches: [], deleted: {}, prefs, prefsAt: 0, ...over });
const cloud = (over: Partial<CloudSnapshot> = {}): CloudSnapshot => ({ matches: [], deleted: {}, prefsAt: 0, ...over });
const m = (id: string, over: Partial<Match> = {}) => match([], { id, ...over });
const NOW = 1_000_000_000_000;

describe('matchStamp', () => {
  it('updatedAt, если есть', () => {
    expect(matchStamp(m('a', { createdAt: 1, updatedAt: 50 }))).toBe(50);
  });

  it('старое сохранение без updatedAt: самое позднее из создания, завершения и сдач', () => {
    expect(matchStamp(m('a', { createdAt: 10 }))).toBe(10);
    expect(matchStamp(m('a', { createdAt: 10, finishedAt: 40 }))).toBe(40);
    const withHands = m('a', { createdAt: 10 });
    withHands.hands = [{ id: 'h', createdAt: 30, input: match([{}]).hands[0]!.input }];
    expect(matchStamp(withHands)).toBe(30);
  });
});

describe('merge: партии', () => {
  it('пустое облако — локальное остаётся как было', () => {
    const l = local({ matches: [m('a', { createdAt: 2 }), m('b', { createdAt: 1 })] });
    expect(merge(l, cloud(), NOW)).toEqual(l);
  });

  it('новое устройство: партии приходят из облака, новые — первыми', () => {
    const merged = merge(local(), cloud({ matches: [m('old', { createdAt: 1 }), m('new', { createdAt: 5 })] }), NOW);
    expect(merged.matches.map((x) => x.id)).toEqual(['new', 'old']);
  });

  it('разные партии на двух устройствах — объединяются', () => {
    const merged = merge(local({ matches: [m('mine', { createdAt: 3 })] }), cloud({ matches: [m('theirs', { createdAt: 4 })] }), NOW);
    expect(merged.matches.map((x) => x.id)).toEqual(['theirs', 'mine']);
  });

  it('одна и та же партия: побеждает более новая', () => {
    const older = m('a', { createdAt: 1, updatedAt: 10 });
    const newer = m('a', { createdAt: 1, updatedAt: 20, finishedAt: 20 });
    expect(merge(local({ matches: [older] }), cloud({ matches: [newer] }), NOW).matches).toEqual([newer]);
    expect(merge(local({ matches: [newer] }), cloud({ matches: [older] }), NOW).matches).toEqual([newer]);
  });

  it('при равном времени остаётся локальная', () => {
    const mine = m('a', { updatedAt: 10, firstDealer: 'B' });
    const theirs = m('a', { updatedAt: 10, firstDealer: 'A' });
    expect(merge(local({ matches: [mine] }), cloud({ matches: [theirs] }), NOW).matches[0]).toBe(mine);
  });

  it('старая локальная партия без updatedAt против облачной с updatedAt', () => {
    const old = m('a', { createdAt: 10 });
    expect(merge(local({ matches: [old] }), cloud({ matches: [m('a', { createdAt: 10, updatedAt: 99 })] }), NOW).matches[0]!.updatedAt).toBe(99);
    expect(merge(local({ matches: [old] }), cloud({ matches: [m('a', { createdAt: 10, updatedAt: 5 })] }), NOW).matches[0]).toBe(old);
  });
});

describe('merge: удаление', () => {
  it('удалили на другом устройстве — партия исчезает и здесь', () => {
    const merged = merge(local({ matches: [m('a', { updatedAt: NOW - 100 })] }), cloud({ deleted: { a: NOW - 50 } }), NOW);
    expect(merged.matches).toEqual([]);
    expect(merged.deleted).toEqual({ a: NOW - 50 });
  });

  it('удалили здесь — облачная копия не возвращается', () => {
    const merged = merge(local({ deleted: { a: NOW - 50 } }), cloud({ matches: [m('a', { updatedAt: NOW - 100 })] }), NOW);
    expect(merged.matches).toEqual([]);
    expect(merged.deleted).toEqual({ a: NOW - 50 });
  });

  it('партию меняли после удаления — она остаётся, отметка об удалении уходит', () => {
    const merged = merge(local({ matches: [m('a', { updatedAt: NOW - 10 })] }), cloud({ deleted: { a: NOW - 50 } }), NOW);
    expect(merged.matches.map((x) => x.id)).toEqual(['a']);
    expect(merged.deleted).toEqual({});
  });

  it('старые отметки об удалении стираются', () => {
    const merged = merge(local({ deleted: { old: NOW - TOMBSTONE_TTL - 1 } }), cloud({ deleted: { fresh: NOW - 1000 } }), NOW);
    expect(merged.deleted).toEqual({ fresh: NOW - 1000 });
  });
});

describe('merge: настройки', () => {
  const theirs = { themeId: 'felt', settings: { haptics: false, confirmUndo: true }, defaultRules: rulesWith({ target: 501 }) };

  it('в облаке новее — берём облачные', () => {
    const merged = merge(local({ prefsAt: 5 }), cloud({ prefs: theirs, prefsAt: 9 }), NOW);
    expect(merged.prefs).toEqual(theirs);
    expect(merged.prefsAt).toBe(9);
  });

  it('новое устройство (настройки ни разу не меняли) получает облачные', () => {
    expect(merge(local(), cloud({ prefs: theirs, prefsAt: 9 }), NOW).prefs.themeId).toBe('felt');
  });

  it('локальные новее или облако без настроек — остаются локальные', () => {
    expect(merge(local({ prefsAt: 10 }), cloud({ prefs: theirs, prefsAt: 9 }), NOW).prefs).toBe(prefs);
    expect(merge(local(), cloud(), NOW).prefs).toBe(prefs);
    expect(merge(local(), cloud({ prefs: theirs, prefsAt: 0 }), NOW).prefs).toBe(prefs);
  });

  it('полей, которых в облаке нет, слияние не стирает', () => {
    const mine = { ...prefs, settings: { ...prefs.settings, voiceInput: true } };
    const merged = merge(local({ prefs: mine }), cloud({ prefs: theirs, prefsAt: 9 }), NOW);
    expect(merged.prefs.settings).toEqual({ haptics: false, confirmUndo: true, voiceInput: true });
  });
});
