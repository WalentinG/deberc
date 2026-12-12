import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { identify, isEnabled, sanitize, screen, setAdapters, setContext, setEnabled, setUserProps, track } from './core';
import { EVENT_DOCS } from './events';
import { anonId, hashUserId, uuid7 } from './ids';
import { memoryAdapter } from './memory';
import { FLUSH_MS, MAX_BATCH, postHogAdapter, POSTHOG_DEFAULT_HOST } from './posthog';
import { rulesDiff, settingsDiff, settingsSnapshot, SETTING_VALUES, snake } from './settings';
import { uiKey } from './uiKey';
import { adaptersFor, scrubError } from './adapters';
import { diffBucket, matchCreatedProps, matchFinishedProps } from './matchProps';
import { DEFAULT_PRESET } from '../domain/rules';
import { klabor, input, rulesWith } from '../test/builders';
import type { Match } from '../domain/types';

const ctx = { anonId: 'dev', distinctId: 'dev', sessionId: 's', common: {} };

function fakeTimers() {
  const timers: (() => void)[] = [];
  return {
    setTimer: (fn: () => void) => {
      timers.push(fn);
      return timers.length;
    },
    clearTimer: () => {},
    fire: () => timers.splice(0).forEach((fn) => fn()),
    pending: () => timers.length,
  };
}

describe('слой аналитики', () => {
  it('без адаптеров ничего не делает', () => {
    expect(() => track('settings_reset')).not.toThrow();
    expect(() => screen('home')).not.toThrow();
  });

  it('событие получает общие свойства и только простые значения', () => {
    const m = memoryAdapter();
    setAdapters([m]);
    setContext({ anonId: 'dev' });
    track('setting_changed', { key: 'haptics', value: false, from: true, extra: { nested: 1 }, list: [1], nan: NaN } as never);
    expect(m.events[0]).toEqual({ type: 'event', name: 'setting_changed', props: { key: 'haptics', value: false, from: true } });
  });

  it('строки обрезаются до 100 символов', () => {
    expect(sanitize({ s: 'x'.repeat(300) }).s).toHaveLength(100);
  });

  it('выключили — ни событий, ни экранов, ни свойств; включили — снова идут', () => {
    const m = memoryAdapter();
    setAdapters([m]);
    setEnabled(false);
    track('settings_reset');
    screen('home');
    setUserProps({ a: 1 });
    expect(m.events).toEqual([]);
    expect(isEnabled()).toBe(false);
    setEnabled(true);
    screen('home');
    expect(m.names()).toEqual(['screen_view']);
  });

  it('выключение сразу чистит очередь адаптера', () => {
    const disable = vi.fn();
    setAdapters([{ ...memoryAdapter(), disable }]);
    setEnabled(false);
    expect(disable).toHaveBeenCalledOnce();
  });

  it('ошибка адаптера не ломает приложение', () => {
    setAdapters([{ ...memoryAdapter(), capture: () => { throw new Error('boom'); } }]);
    expect(() => track('settings_reset')).not.toThrow();
  });

  it('identify меняет id и сообщает адаптерам; тот же id — ничего', () => {
    const m = memoryAdapter();
    setAdapters([m]);
    setContext({ anonId: 'dev', distinctId: 'dev' });
    identify('dev');
    expect(m.events).toEqual([]);
    identify('u_abc', { signed_in: true });
    expect(m.events.map((e) => e.type)).toEqual(['identify', 'user']);
  });
});

describe('ключи сборки', () => {
  it('ни одного ключа — ни одного адаптера (значит, ни скриптов, ни запросов)', () => {
    expect(adaptersFor({})).toEqual([]);
    expect(adaptersFor({ posthogKey: '', gaId: '' })).toEqual([]);
  });
  it('ключ PostHog — адаптер PostHog; ID GA — адаптер GA4', () => {
    expect(adaptersFor({ posthogKey: 'phc_x' }).map((a) => a.name)).toEqual(['posthog']);
    expect(adaptersFor({ posthogKey: 'phc_x', gaId: 'G-1' }).map((a) => a.name)).toEqual(['posthog', 'ga4']);
  });
});

describe('адаптер PostHog', () => {
  const setup = (over: Partial<Parameters<typeof postHogAdapter>[0]> = {}) => {
    const t = fakeTimers();
    const fetch = vi.fn(async (_url: string, _init?: RequestInit) => new Response('{}', { status: 200 }));
    const a = postHogAdapter({ key: 'phc_test', fetch: fetch as unknown as typeof globalThis.fetch, setTimer: t.setTimer, clearTimer: t.clearTimer, online: () => true, ...over });
    const body = (i: number) => JSON.parse(String(fetch.mock.calls[i]![1]!.body)) as { api_key: string; batch: { event: string; properties: Record<string, unknown> }[] };
    return { a, t, fetch, body };
  };
  const ev = (name: string) => ({ kind: 'event' as const, name, props: { x: 1 }, at: 1_700_000_000_000 });

  it('копит события и отправляет одной пачкой через паузу — на EU-хост по умолчанию', async () => {
    const { a, t, fetch, body } = setup();
    a.capture(ev('one'), ctx);
    a.capture(ev('two'), ctx);
    expect(fetch).not.toHaveBeenCalled();
    t.fire();
    expect(fetch).toHaveBeenCalledOnce();
    expect(fetch.mock.calls[0]![0]).toBe(`${POSTHOG_DEFAULT_HOST}/batch/`);
    expect(body(0).api_key).toBe('phc_test');
    expect(body(0).batch.map((e) => e.event)).toEqual(['one', 'two']);
    expect(body(0).batch[0]!.properties).toMatchObject({ x: 1, distinct_id: 'dev', $session_id: 's' });
    expect(FLUSH_MS).toBeGreaterThan(0);
  });

  it(`${MAX_BATCH} событий — отправка сразу`, () => {
    const { a, fetch } = setup();
    for (let i = 0; i < MAX_BATCH; i++) a.capture(ev('e'), ctx);
    expect(fetch).toHaveBeenCalledOnce();
  });

  it('экран — $pageview, свойства пользователя — $set, вход — $identify со старым id', () => {
    const { a, t, body } = setup({ host: 'https://ph.example/' });
    a.capture({ kind: 'screen', name: 'screen_view', props: { screen: 'hand' }, at: 1 }, ctx);
    a.setUserProps({ s_haptics: true }, ctx);
    a.identify({ ...ctx, distinctId: 'u_1' }, 'dev');
    t.fire();
    const batch = body(0).batch;
    expect(batch.map((e) => e.event)).toEqual(['$pageview', '$set', '$identify']);
    expect(batch[0]!.properties.$pathname).toBe('/hand');
    expect(batch[1]!.properties.$set).toEqual({ s_haptics: true });
    expect(batch[2]!.properties).toMatchObject({ distinct_id: 'u_1', $anon_distinct_id: 'dev' });
  });

  it('нет сети — не отправляет и не теряет; сервер упал — пачка возвращается в очередь', async () => {
    let online = false;
    let fail = true;
    const t = fakeTimers();
    const fetch = vi.fn(async () => (fail ? new Response('', { status: 503 }) : new Response('{}')));
    const a = postHogAdapter({ key: 'k', fetch: fetch as unknown as typeof globalThis.fetch, setTimer: t.setTimer, clearTimer: t.clearTimer, online: () => online });
    a.capture(ev('one'), ctx);
    t.fire();
    expect(fetch).not.toHaveBeenCalled();
    expect(a.queued()).toBe(1);
    online = true;
    t.fire();
    await vi.waitFor(() => expect(a.queued()).toBe(1));
    expect(fetch).toHaveBeenCalledOnce();
    fail = false;
    t.fire();
    await vi.waitFor(() => expect(a.queued()).toBe(0));
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('fetch бросает — ошибка проглочена', async () => {
    const { a, t } = setup({ fetch: (() => { throw new Error('offline'); }) as unknown as typeof fetch });
    a.capture(ev('one'), ctx);
    expect(() => t.fire()).not.toThrow();
    await vi.waitFor(() => expect(a.queued()).toBe(1));
  });

  it('выключили — очередь очищена, ничего не уходит', () => {
    const { a, t, fetch } = setup();
    a.capture(ev('one'), ctx);
    a.disable!();
    a.capture(ev('two'), ctx);
    t.fire();
    a.flush!();
    expect(fetch).not.toHaveBeenCalled();
    expect(a.queued()).toBe(0);
  });

  it('при сворачивании — сразу, keepalive', () => {
    const { a, fetch } = setup();
    a.capture(ev('one'), ctx);
    a.flush!();
    expect(fetch.mock.calls[0]![1]).toMatchObject({ keepalive: true });
  });
});

describe('настройки → свойства пользователя', () => {
  const base = { haptics: true, confirmUndo: false };

  it('снимок: каждая настройка отдельным свойством s_<настройка>, тема и правила по умолчанию', () => {
    const snap = settingsSnapshot(base, 'telegram', DEFAULT_PRESET.rules);
    for (const key of Object.keys(SETTING_VALUES)) expect(snap, key).toHaveProperty('s_' + snake(key));
    expect(snap).toMatchObject({ s_theme: 'telegram', s_newest_first: false, s_analytics: true, rules_preset: 'klabor', rules_target: 1001 });
    for (const v of Object.values(snap)) expect(['string', 'number', 'boolean']).toContain(typeof v);
  });

  it('значения — действующие: «не задано» читается как по умолчанию', () => {
    const snap = settingsSnapshot({ ...base, hiddenMarks: ['terz', 'bella'] as never }, 'x', klabor);
    expect(snap.s_hidden_marks).toBe('bella,terz');
    expect(snap.s_score_header).toBe('auto');
  });

  it('diff: только изменившиеся и не служебные', () => {
    expect(settingsDiff(base, { ...base, newestFirst: true, seenVersion: '9' }, ['newestFirst', 'seenVersion'])).toEqual([
      { key: 'newestFirst', value: true, from: false },
    ]);
    expect(settingsDiff(base, { ...base, newestFirst: false }, ['newestFirst'])).toEqual([]);
  });

  it('правила по умолчанию: по изменению на правило', () => {
    expect(rulesDiff(klabor, rulesWith({ target: 501, skiPenalty: 50 }))).toEqual(
      expect.arrayContaining([
        { key: 'target', value: 501, from: 1001 },
        { key: 'ski_penalty', value: 50, from: 100 },
      ]),
    );
  });
});

describe('свойства партии', () => {
  const match: Match = {
    id: 'm',
    createdAt: 0,
    updatedAt: 0,
    teams: { A: { name: 'Зорро', players: ['Петя', 'Дима'] }, B: { name: 'Бэтмен', players: ['', ''] } },
    rules: rulesWith({ target: 301 }),
    firstDealer: 'B',
    hands: [{ id: 'h', input: input({ cardsA: 100 }), createdAt: 0, updatedAt: 0 }],
    finishedAt: null,
    start: { A: 0, B: 50 },
  };

  it('создание: пресет, цель, начальный счёт, сдающие, серия, расчёт, игроки по аватарке — без имён', () => {
    const p = matchCreatedProps(match, { names: { A: 'Зорро', B: 'Бэтмен' }, rules: match.rules, firstDealer: 'B', rematchOf: 'x', players: { names: ['a', 'b', 'c', 'd'], userIds: [1, null, 2, null] } }, { kind: 'new' });
    expect(p).toEqual({ kind: 'rematch', preset: 'klabor', target: 301, start_score: true, first_dealer: 'B', series: 'new', stake: 'none', players_picked: 2, hundred: false, players_mode: false });
    expect(JSON.stringify(p)).not.toMatch(/Зорро|Бэтмен|Петя|Дима/);
  });

  it('конец: сдач, минут, досрочно, разница корзиной', () => {
    expect(matchFinishedProps(match, 30 * 60_000)).toMatchObject({ hands: 1, duration_min: 30, early: true, round_robin: false });
    expect([diffBucket(0), diffBucket(-150), diffBucket(450), diffBucket(1000)]).toEqual(['0-99', '100-299', '300-599', '600+']);
  });
});

describe('приватность', () => {
  it('id устройства — случайный UUID, живёт в хранилище', () => {
    const mem = new Map<string, string>();
    const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    const id = anonId(storage);
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(anonId(storage)).toBe(id);
  });

  it('сессия — UUID v7', () => {
    expect(uuid7(1_700_000_000_000)).toMatch(/^018bcfe5-6800-7[0-9a-f]{3}-[89ab]/);
  });

  it('вошли на сервер — только хэш id с солью: стабильный, без самого id', async () => {
    const h = await hashUserId(123456789);
    expect(h).toMatch(/^u_[0-9a-f]{32}$/);
    expect(h).not.toContain('123456789');
    expect(await hashUserId(123456789)).toBe(h);
    expect(await hashUserId(123456780)).not.toBe(h);
  });

  it('текст ошибки без адресов, длинных чисел и текста в кавычках', () => {
    expect(scrubError('Failed https://api.klabor.test/v1/me?x=1 for 123456789 «Зорро» "Петя"')).toBe('Failed <url> for <n> <text> <text>');
    expect(scrubError('x'.repeat(500))).toHaveLength(100);
  });

  it('подпись кнопки → ключ словаря; с именем — шаблон; неизвестное — other', () => {
    expect(uiKey('Отменить последнюю сдачу')).toBe('Отменить последнюю сдачу');
    expect(uiKey('Скасувати')).toBe('Отмена');
    expect(uiKey('Лыжа у «Зорро»?')).toBe('Лыжа у {0}?');
    expect(uiKey('Зорро и Бэтмен')).toBe('other');
  });
});

describe('документация', () => {
  it('каждое событие каталога описано в docs/ANALYTICS.md', () => {
    const doc = readFileSync(new URL('../../docs/ANALYTICS.md', import.meta.url), 'utf8');
    for (const name of Object.keys(EVENT_DOCS)) expect(doc, name).toContain('`' + name + '`');
  });
});
