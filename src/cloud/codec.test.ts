import { describe, expect, it } from 'vitest';
import { klabor, match, stakeByMatch, stakeWith } from '../test/builders';
import { CHUNK_SIZE, decode, diff, encode, fromChunks, isOurKey, toChunks, type Snapshot } from './codec';

const prefs = { themeId: 'telegram', settings: { haptics: true, confirmUndo: false }, defaultRules: klabor };
const snapshot = (over: Partial<Snapshot> = {}): Snapshot => ({ matches: [], deleted: {}, prefs, prefsAt: 0, ...over });
/** Партия на много сдач — не помещается в одно значение облака. */
const bigMatch = (id = 'big') => match(Array.from({ length: 80 }, (_, i) => ({ cardsA: 60 + i })), { id });

describe('куски', () => {
  it('короткая запись — один кусок, длинная — несколько; собирается обратно', () => {
    expect(toChunks('s', 'abc')).toEqual({ s_0: '1|abc' });
    expect(toChunks('m_x', 'abcdefg', 3)).toEqual({ m_x_0: '3|abc', m_x_1: '3|def', m_x_2: '3|g' });
    expect(fromChunks('m_x', toChunks('m_x', 'abcdefg', 3))).toEqual({ text: 'abcdefg', keys: ['m_x_0', 'm_x_1', 'm_x_2'] });
    expect(fromChunks('s', toChunks('s', ''))?.text).toBe('');
  });

  it('неполная или испорченная запись не читается', () => {
    expect(fromChunks('m_x', {})).toBeNull();
    expect(fromChunks('m_x', { m_x_0: '2|abc' })).toBeNull();
    // Запись дописалась наполовину: куски от разных версий.
    expect(fromChunks('m_x', { m_x_0: '2|abc', m_x_1: '3|def' })).toBeNull();
    expect(fromChunks('m_x', { m_x_0: 'мусор' })).toBeNull();
    expect(fromChunks('m_x', { m_x_0: '0|' })).toBeNull();
  });

  it('лишние старые куски (запись стала короче) не мешают', () => {
    expect(fromChunks('m_x', { m_x_0: '1|abc', m_x_1: '2|старое' })?.text).toBe('abc');
  });
});

describe('encode / decode', () => {
  it('всё укладывается в ограничения облака: значение ≤ 4096, ключ — [A-Za-z0-9_-]{1,128}', () => {
    const kv = encode(snapshot({ matches: [bigMatch(), match([{}], { id: 'small' })], deleted: { gone: 5 } }));
    expect(Object.keys(kv).filter((k) => k.startsWith('m_big_')).length).toBeGreaterThan(1);
    for (const [key, value] of Object.entries(kv)) {
      expect(key).toMatch(/^[A-Za-z0-9_-]{1,128}$/);
      expect(isOurKey(key)).toBe(true);
      expect(value.length).toBeLessThanOrEqual(4096);
    }
    expect(CHUNK_SIZE).toBeLessThan(4090);
  });

  it('расчёт «за партию» уходит в облако и возвращается как есть; старый, без способа, — тоже без изменений', () => {
    const fixed = stakeByMatch({ matchAmount: 250, mars: 'bonus', marsBonus: 50 });
    const old = { amount: 1, perPoints: 10, mars: 'double' as const, marsBonus: 100, currency: 'грн' };
    const s = snapshot({
      matches: [match([{}], { id: 'fixed', createdAt: 2, stake: fixed }), match([{}], { id: 'old', createdAt: 1, stake: old })],
      prefs: { ...prefs, settings: { ...prefs.settings, lastStake: fixed } },
    });
    const back = decode(encode(s)).snapshot;
    expect(back.matches.find((m) => m.id === 'fixed')!.stake).toEqual(fixed);
    const oldBack = back.matches.find((m) => m.id === 'old')!.stake!;
    expect(oldBack).toEqual(old);
    expect('mode' in oldBack).toBe(false);
    expect(back.prefs!.settings.lastStake).toEqual(fixed);
  });

  it('расчёт партии и последний расчёт из настроек уходят в облако и возвращаются как есть', () => {
    const stake = stakeWith({ amount: 5, perPoints: 100, mars: 'bonus', marsBonus: 150 });
    const s = snapshot({ matches: [match([{}], { id: 'staked', stake })], prefs: { ...prefs, settings: { ...prefs.settings, lastStake: stake } } });
    const back = decode(encode(s)).snapshot;
    expect(back.matches[0]!.stake).toEqual(stake);
    expect(back.prefs!.settings.lastStake).toEqual(stake);
  });

  it('серия (seriesId и отметка о закрытии) уходит в облако вместе с партией и возвращается как есть', () => {
    const s = snapshot({ matches: [match([{}], { id: 'a', seriesId: 'series1', seriesClosedAt: 77 }), match([{}], { id: 'b' })] });
    const back = decode(encode(s)).snapshot.matches;
    expect(back.find((m) => m.id === 'a')).toMatchObject({ seriesId: 'series1', seriesClosedAt: 77 });
    expect(back.find((m) => m.id === 'b')!.seriesId).toBeUndefined();
  });

  it('туда и обратно: партии, удалённые, настройки', () => {
    const s = snapshot({ matches: [bigMatch(), match([{}], { id: 'small' })], deleted: { gone: 5 }, prefsAt: 7 });
    const { snapshot: back, understood } = decode(encode(s));
    expect(back.matches).toEqual(s.matches);
    expect(back.deleted).toEqual({ gone: 5 });
    expect(back.prefs).toEqual(prefs);
    expect(back.prefsAt).toBe(7);
    expect(understood).toEqual(encode(s));
  });

  it('партия с id, который не годится в ключ, в облако не уходит (остаётся локально)', () => {
    const kv = encode(snapshot({ matches: [match([], { id: 'плохой id' })] }));
    expect(Object.keys(kv)).toEqual(['s_0']);
  });

  it('мусор из облака пропускается, остальное читается', () => {
    const good = encode(snapshot({ matches: [match([{}], { id: 'ok' })] }));
    const kv = {
      ...good,
      чужой: 'x',
      other_key: 'x',
      m_broken_0: '1|{не json',
      m_half_0: '2|{"m":',
      m_notmatch_0: '1|{"m":{"id":"notmatch"}}',
      m_wrongid_0: good.m_ok_0!,
      m_future_0: '1|{"v2":true}',
      s_0: '1|[1,2,3]',
    };
    const { snapshot: back, understood } = decode(kv);
    expect(back.matches.map((m) => m.id)).toEqual(['ok']);
    expect(back.deleted).toEqual({});
    expect(back.prefs).toBeUndefined();
    // Непонятое не считаем «своим»: sync его не удалит.
    expect(Object.keys(understood)).toEqual(['m_ok_0']);
  });

  it('пустое облако — пустой снимок', () => {
    expect(decode({}).snapshot).toEqual({ matches: [], deleted: {}, prefsAt: 0 });
  });
});

describe('diff', () => {
  it('пишет только изменившееся, удаляет лишнее', () => {
    expect(diff({ a: '1', b: '2', c: '3' }, { a: '1', b: '22', d: '4' })).toEqual({ set: [['b', '22'], ['d', '4']], remove: ['c'] });
    expect(diff({ a: '1' }, { a: '1' })).toEqual({ set: [], remove: [] });
  });

  it('изменили одну партию — пишется только она; партия стала короче — хвост удаляется', () => {
    const a = match([{}], { id: 'a' });
    const before = encode(snapshot({ matches: [a, bigMatch()] }));
    const after = encode(snapshot({ matches: [{ ...a, finishedAt: 9 }, match([{}], { id: 'big' })] }));
    const d = diff(before, after);
    expect(d.set.map(([k]) => k).sort()).toEqual(['m_a_0', 'm_big_0']);
    expect(d.remove.length).toBeGreaterThan(0);
    expect(d.remove.every((k) => /^m_big_[1-9]/.test(k))).toBe(true);
  });

  it('удалённая партия: её ключ заменяется отметкой об удалении', () => {
    const before = encode(snapshot({ matches: [match([{}], { id: 'a' })] }));
    const after = encode(snapshot({ deleted: { a: 123 } }));
    expect(diff(before, after)).toEqual({ set: [['m_a_0', '1|{"d":123}']], remove: [] });
  });
});
