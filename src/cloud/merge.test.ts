import { describe, expect, it } from 'vitest';
import type { Match } from '../domain/types';
import { seriesSummary } from '../domain/series';
import { settlement } from '../domain/stake';
import type { AppSettings } from '../store';
import { hands, klabor, match, rulesWith, stakeByMatch } from '../test/builders';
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

describe('merge: расчёт «за очки» / «за партию»', () => {
  // Так расчёт выглядел до появления способа: поля mode нет.
  const oldStake = { amount: 1, perPoints: 10, mars: 'double' as const, marsBonus: 100, currency: 'грн' };
  const big = hands.made({ cardsA: 162 });
  const played = (over: Partial<Match>) => match([big, big], { id: 'a', rules: rulesWith({ target: 301 }), finishedAt: 1, ...over });

  it('в облаке старая партия без способа, здесь её уже перевели на «за партию» — побеждает более новая, расчёт целиком', () => {
    const mine = played({ updatedAt: 9, stake: stakeByMatch() });
    const theirs = played({ updatedAt: 5, stake: oldStake });
    const merged = merge(local({ matches: [mine] }), cloud({ matches: [theirs] }), NOW).matches[0]!;
    expect(merged.stake).toEqual(stakeByMatch());
    expect(settlement(merged)).toMatchObject({ mode: 'match', total: 200 });
  });

  it('партия из облака без способа (писала старая версия) — «за очки», считается как раньше', () => {
    const merged = merge(local({ matches: [played({ updatedAt: 5, stake: stakeByMatch() })] }), cloud({ matches: [played({ updatedAt: 9, stake: oldStake })] }), NOW).matches[0]!;
    expect(merged.stake).toEqual(oldStake);
    expect(settlement(merged)).toMatchObject({ mode: 'points', base: 32, total: 64 });
    // Совсем новое устройство: партии только из облака.
    const fresh = merge(local(), cloud({ matches: [played({ stake: oldStake }), played({ id: 'b', stake: stakeByMatch({ mars: 'none' }) })] }), NOW);
    expect(fresh.matches.map((m) => settlement(m)!.total).sort((x, y) => x - y)).toEqual([64, 100]);
  });

  it('последний расчёт в настройках: берётся целиком с той стороны, что новее, — способ и цена не смешиваются', () => {
    const withLast = (lastStake: AppSettings['lastStake']) => ({ ...prefs, settings: { ...prefs.settings, lastStake } as AppSettings });
    const fromCloud = merge(local({ prefs: withLast(stakeByMatch({ matchAmount: 250 })), prefsAt: 5 }), cloud({ prefs: withLast(oldStake), prefsAt: 9 }), NOW);
    expect(fromCloud.prefs.settings.lastStake).toEqual(oldStake);
    const fromLocal = merge(local({ prefs: withLast(stakeByMatch({ matchAmount: 250 })), prefsAt: 9 }), cloud({ prefs: withLast(oldStake), prefsAt: 5 }), NOW);
    expect(fromLocal.prefs.settings.lastStake).toEqual(stakeByMatch({ matchAmount: 250 }));
  });
});

describe('merge: серия партий', () => {
  // Серия — это поле seriesId в партиях: отдельной записи нет, поэтому сливается вместе с партиями.
  const big = hands.made({ cardsA: 162 });
  const game = (id: string, over: Partial<Match> = {}) =>
    match([big, big], { id, rules: rulesWith({ target: 301 }), createdAt: NOW - 1000, finishedAt: NOW - 900, seriesId: 's', stake: stakeByMatch({ mars: 'none' }), ...over });
  const series = (snapshot: Snapshot) => seriesSummary(snapshot.matches, 's', NOW)!;

  it('партии серии сыграны на двух устройствах — серия собирается из всех', () => {
    const merged = merge(local({ matches: [game('a')] }), cloud({ matches: [game('b', { createdAt: NOW - 500, finishedAt: NOW - 400 })] }), NOW);
    expect(series(merged)).toMatchObject({ wins: [2, 0], totals: [{ amount: 200 }] });
    expect(series(merged).matches.map((x) => x.id)).toEqual(['a', 'b']);
  });

  it('реванш на другом устройстве: первая партия приходит из облака уже с серией (она новее)', () => {
    const mine = game('a', { seriesId: undefined, updatedAt: NOW - 900 });
    const merged = merge(local({ matches: [mine] }), cloud({ matches: [game('a', { updatedAt: NOW - 300 }), game('b', { createdAt: NOW - 300 })] }), NOW);
    expect(merged.matches.map((x) => x.seriesId)).toEqual(['s', 's']);
  });

  it('партию серии удалили на другом устройстве — здесь серия пересчитывается без неё', () => {
    const merged = merge(local({ matches: [game('a', { updatedAt: NOW - 800 }), game('b', { updatedAt: NOW - 800 })] }), cloud({ deleted: { a: NOW - 100 } }), NOW);
    expect(series(merged)).toMatchObject({ wins: [1, 0], totals: [{ amount: 100 }] });
    expect(merged.deleted).toEqual({ a: NOW - 100 });
  });

  it('серию закончили на другом устройстве, а здесь в это время доиграли партию — серия всё равно закрыта', () => {
    // Отметка о закрытии пишется во все партии; здесь партию «b» изменили позже — её локальная копия побеждает, без отметки.
    const closedAt = NOW - 200;
    const there = [game('a', { seriesClosedAt: closedAt, updatedAt: closedAt }), game('b', { seriesClosedAt: closedAt, updatedAt: closedAt })];
    const here = [game('a', { updatedAt: NOW - 800 }), game('b', { updatedAt: NOW - 100 })];
    const merged = merge(local({ matches: here }), cloud({ matches: there }), NOW);
    expect(merged.matches.find((x) => x.id === 'b')!.seriesClosedAt).toBeUndefined();
    expect(series(merged).closedAt).toBe(closedAt);
  });

  it('серию закончили на другом устройстве, а здесь потом возобновили — после слияния она идёт', () => {
    const closedAt = NOW - 300;
    const there = [game('a', { seriesClosedAt: closedAt, updatedAt: closedAt }), game('b', { seriesClosedAt: closedAt, updatedAt: closedAt })];
    // Здесь возобновили (отметка во всех партиях, закрытие снято), но «b» там после этого поправили — её копия из облака новее.
    const here = [game('a', { seriesReopenedAt: NOW - 200, updatedAt: NOW - 200 }), game('b', { seriesReopenedAt: NOW - 200, updatedAt: NOW - 200 })];
    const newerThere = [there[0]!, game('b', { seriesClosedAt: closedAt, updatedAt: NOW - 100 })];
    const merged = merge(local({ matches: here }), cloud({ matches: newerThere }), NOW);
    expect(merged.matches.find((x) => x.id === 'b')!.seriesClosedAt).toBe(closedAt);
    expect(series(merged)).toMatchObject({ closedAt: null, reopenedAt: NOW - 200 });
  });

  it('возобновили, а на другом устройстве потом закончили снова — после слияния закрыта', () => {
    const here = [game('a', { seriesReopenedAt: NOW - 300, updatedAt: NOW - 300 }), game('b', { seriesReopenedAt: NOW - 300, updatedAt: NOW - 300 })];
    const there = [game('a', { seriesReopenedAt: NOW - 300, seriesClosedAt: NOW - 100, updatedAt: NOW - 100 })];
    const merged = merge(local({ matches: here }), cloud({ matches: there }), NOW);
    expect(series(merged).closedAt).toBe(NOW - 100);
  });

  it('старые партии из облака без серий — как раньше: серии нет', () => {
    const merged = merge(local(), cloud({ matches: [game('a', { seriesId: undefined })] }), NOW);
    expect(merged.matches[0]!.seriesId).toBeUndefined();
    expect(seriesSummary(merged.matches, 's', NOW)).toBeNull();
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
  const theirs = { themeId: 'newyear', settings: { haptics: false, confirmUndo: true }, defaultRules: rulesWith({ target: 501 }) };

  it('в облаке новее — берём облачные', () => {
    const merged = merge(local({ prefsAt: 5 }), cloud({ prefs: theirs, prefsAt: 9 }), NOW);
    expect(merged.prefs).toEqual(theirs);
    expect(merged.prefsAt).toBe(9);
  });

  it('новое устройство (настройки ни разу не меняли) получает облачные', () => {
    expect(merge(local(), cloud({ prefs: theirs, prefsAt: 9 }), NOW).prefs.themeId).toBe('newyear');
  });

  it('локальные новее или облако без настроек — остаются локальные', () => {
    expect(merge(local({ prefsAt: 10 }), cloud({ prefs: theirs, prefsAt: 9 }), NOW).prefs).toBe(prefs);
    expect(merge(local(), cloud(), NOW).prefs).toBe(prefs);
    expect(merge(local(), cloud({ prefs: theirs, prefsAt: 0 }), NOW).prefs).toBe(prefs);
  });

  it('светлая/тёмная схема: облачное «Авто» (после сброса) перекрывает местное «Тёмная»', () => {
    const mine = { ...prefs, settings: { ...prefs.settings, colorScheme: 'dark' as const } };
    const reset = { ...theirs, settings: { ...theirs.settings, colorScheme: 'auto' as const } };
    expect(merge(local({ prefs: mine, prefsAt: 5 }), cloud({ prefs: reset, prefsAt: 9 }), NOW).prefs.settings.colorScheme).toBe('auto');
    expect(merge(local({ prefs: mine, prefsAt: 10 }), cloud({ prefs: reset, prefsAt: 9 }), NOW).prefs.settings.colorScheme).toBe('dark');
  });

  it('полей, которых в облаке нет, слияние не стирает', () => {
    const mine = { ...prefs, settings: { ...prefs.settings, voiceInput: true } };
    const merged = merge(local({ prefs: mine }), cloud({ prefs: theirs, prefsAt: 9 }), NOW);
    expect(merged.prefs.settings).toEqual({ haptics: false, confirmUndo: true, voiceInput: true });
  });
});
