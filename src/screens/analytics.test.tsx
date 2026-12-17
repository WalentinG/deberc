import { fireEvent } from '@testing-library/react';
// Аналитика глазами экранов: какие события уходят при действиях игрока, тумблер «Отправлять анонимную статистику»,
// без ключей — ни скриптов, ни запросов; ни одного имени команды или игрока в событиях.

import { describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { button, currentScreen, freshApp, freshNewPlayer, group, isOn, renderApp, store } from '../test/ui';
import { seedMatch } from '../test/store';
import { recordAnalytics } from '../test/analytics';
import { startAnalytics, watchStore } from '../analytics/wire';
import { SETTING_VALUES, snake } from '../analytics/settings';
import { E2E_SINK } from '../analytics/memory';
import { ga4Adapter, GTAG_SRC } from '../analytics/ga4';
import { context } from '../analytics/core';
import { hashUserId } from '../analytics/ids';
import { profile } from '../test/api';
import { setting, useStore } from '../store';

/** Поле очков команды; новая сдача открыта на очках соперников играющих — переключаемся, как игрок нажатием. */
const points = (team = 'Мы') => {
  if (!screen.queryByLabelText(`Очки команды ${team}`)) fireEvent.focus(screen.getByLabelText(`Вводить очки команды ${team}`));
  return screen.getByLabelText(`Очки команды ${team}`) as HTMLInputElement;
};

describe('настройки → setting_changed', () => {
  it('тумблер в настройках: событие с ключом, новым и прежним значением, и свойство пользователя', async () => {
    freshApp();
    const a = recordAnalytics();
    const user = renderApp({ name: 'settings' });
    await user.click(button('Спрашивать перед «Отменить»'));
    expect(a.of('setting_changed')).toEqual([{ key: 'confirm_undo', value: true, from: false }]);
    expect(a.events.find((e) => e.type === 'user')?.props).toEqual({ s_confirm_undo: true });
  });

  it('варианты (порядок сдач) и тема — тоже', async () => {
    freshApp();
    const a = recordAnalytics();
    const user = renderApp({ name: 'handOrder' });
    await user.click(screen.getByRole('button', { name: /Новые сверху/ }));
    expect(a.of('setting_changed')).toContainEqual({ key: 'newest_first', value: true, from: false });
    store().setTheme('dark');
    expect(a.of('setting_changed')).toContainEqual({ key: 'theme', value: 'dark', from: 'telegram' });
  });

  it('служебные поля («Что нового» просмотрен) — не настройка', async () => {
    freshApp();
    const a = recordAnalytics();
    renderApp({ name: 'changelog' });
    expect(a.of('setting_changed')).toEqual([]);
    expect(a.of('whats_new_opened')).toEqual([{ had_unseen: true }]);
  });

  it('«Отправлять анонимную статистику»: у нового игрока выключено; включили и выключили — дальше ни одного события', async () => {
    freshNewPlayer();
    const a = recordAnalytics();
    const user = renderApp({ name: 'settings' });
    const t = button('Отправлять анонимную статистику');
    expect(isOn(t)).toBe(false);
    await user.click(t);
    expect(isOn(t)).toBe(true);
    a.events.length = 0;
    await user.click(t);
    expect(store().settings.analytics).toBe(false);
    const before = a.events.length;
    // О самом выключении событие не уходит.
    expect(a.of('setting_changed')).toEqual([]);
    await user.click(button('Спрашивать перед «Отменить»'));
    await user.click(button('Назад'));
    expect(a.events.length).toBe(before);
    // Включили снова — отправка идет, первое событие — само включение.
    store().go({ name: 'settings' });
    await user.click(await screen.findByRole('button', { name: 'Отправлять анонимную статистику' }));
    expect(a.of('setting_changed')).toEqual([{ key: 'analytics', value: true, from: false }]);
  });

  it('«Сбросить настройки» не включает статистику обратно', () => {
    freshApp();
    store().patchSettings({ analytics: false });
    store().resetSettings();
    expect(store().settings.analytics).toBe(false);
  });

  it('«Сбросить настройки» не выключает статистику у тех, кто пользовался раньше (не задано — включено)', () => {
    freshApp();
    store().patchSettings({ analytics: undefined });
    store().resetSettings();
    expect(setting(store().settings, 'analytics')).toBe(true);
  });
});

describe('партии и сдачи', () => {
  it('новая партия → match_created без имен; сдача → hand_recorded; экраны по стеку', async () => {
    freshApp();
    const a = recordAnalytics();
    const unwatch = watchStore('test-device');
    const user = renderApp({ name: 'home' });
    await user.click(button('+ Новая партия'));
    const [nameA, nameB] = screen.getAllByLabelText(/^Команда/) as HTMLInputElement[];
    await user.clear(nameA!);
    await user.type(nameA!, 'Зорро');
    await user.clear(nameB!);
    await user.type(nameB!, 'Бэтмен');
    await user.click(group('Играем до').getByRole('button', { name: '501' }));
    await user.click(button('Начать партию'));
    expect(a.of('match_draft_opened')).toEqual([{ kind: 'new' }]);
    expect(a.of('match_created')).toEqual([
      { kind: 'new', preset: 'klabor', target: 501, start_score: false, first_dealer: 'A', series: 'none', stake: 'none', players_picked: 0, hundred: false, players_mode: false },
    ]);

    await user.click(button('+ Сдача'));
    await user.type(points('Зорро'), '100');
    await user.click(button('Записать'));
    expect(a.of('hand_recorded')).toEqual([
      { mode: 'normal', outcome: 'made', ski: false, combos: 0, bella: false, input: 'keypad', hand_no: 1, penalty_with_score: false, won_match: false },
    ]);

    // Экраны — по стеку навигации.
    expect(a.of('screen_view').map((p) => p.screen)).toEqual(['home', 'newMatch', 'scoresheet', 'hand', 'scoresheet']);
    // Ни одного имени команды в событиях.
    expect(a.strings().join('|')).not.toMatch(/Зорро|Бэтмен/);
    unwatch();
  });

  it('«Лыжа?» — ответ и способ ввода «подсказка»', async () => {
    freshApp();
    const matchId = seedMatch();
    const a = recordAnalytics();
    const user = renderApp({ name: 'scoresheet', matchId }, { name: 'hand', matchId });
    await user.type(points(), '162');
    await user.click(button('Записать'));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Да, лыжа' }));
    expect(a.of('ski_prompt_answered')).toEqual([{ answer: 'yes' }]);
    expect(a.of('hand_recorded')[0]).toMatchObject({ input: 'ski_prompt', ski: true });
    expect(a.of('dialog_answered')).toEqual([{ dialog: 'Лыжа у {0}?', answer: 'ok', screen: 'hand' }]);
  });

  it('своя клавиатура — input: keypad; «Отменить последнюю сдачу» — hand_undone и ui_action', async () => {
    freshApp();
    const matchId = seedMatch({ names: { A: 'Зорро', B: 'Бэтмен' } });
    const a = recordAnalytics();
    const user = renderApp({ name: 'scoresheet', matchId }, { name: 'hand', matchId });
    for (const d of ['1', '0', '0']) await user.click(group('Цифры').getByRole('button', { name: d }));
    await user.click(button('Записать'));
    expect(a.of('hand_recorded')[0]).toMatchObject({ input: 'keypad' });
    expect(currentScreen().name).toBe('scoresheet');
    await user.click(button('Отменить последнюю сдачу'));
    expect(a.of('hand_undone')).toEqual([{ hand_no: 1, confirm_on: false }]);
    expect(a.of('ui_action')).toEqual([{ action: 'Отменить последнюю сдачу', surface: 'bar', screen: 'scoresheet' }]);
    expect(a.strings().join('|')).not.toMatch(/Зорро|Бэтмен/);
  });

  it('удаление партии из меню «⋯» — ui_action меню, ответ в окне и match_deleted', async () => {
    freshApp();
    const matchId = seedMatch({ hands: [{ cardsA: 100 }] });
    const a = recordAnalytics();
    const user = renderApp({ name: 'scoresheet', matchId });
    await user.click(button('Еще'));
    await user.click(button('Удалить партию'));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Удалить' }));
    expect(a.of('ui_action').map((p) => `${p.surface}:${p.action}`)).toEqual(['bar:Еще', 'menu:Удалить партию']);
    expect(a.of('dialog_answered')).toEqual([{ dialog: 'Удалить партию?', answer: 'ok', screen: 'scoresheet' }]);
    expect(a.of('match_deleted')).toEqual([{ hands: 1, finished: false }]);
  });
});

describe('вход на сервер', () => {
  it('вошли — sign_in и id = хэш (не Telegram id, не имя); вышли — снова id устройства', async () => {
    freshApp();
    const a = recordAnalytics();
    const unwatch = watchStore('test-device');
    const me = profile({ id: 987654321 });
    useStore.setState((s) => ({ account: { ...s.account, profile: me, connection: 'online' } }));
    const hash = await hashUserId(987654321);
    await vi.waitFor(() => expect(context().distinctId).toBe(hash));
    expect(a.of('sign_in')).toEqual([{ result: 'ok' }]);
    expect(a.events.some((e) => e.type === 'identify')).toBe(true);
    expect(JSON.stringify(a.events)).not.toMatch(/987654321|Alice|alice/);
    useStore.setState((s) => ({ account: { ...s.account, profile: null, connection: 'offline' } }));
    expect(context().distinctId).toBe('test-device');
    unwatch();
  });
});

describe('запуск', () => {
  it('без ключей: ни адаптеров, ни скриптов, ни запросов, ни событий', () => {
    freshApp();
    const fetch = vi.spyOn(globalThis, 'fetch');
    const stop = startAnalytics({});
    store().patchSettings({ haptics: false });
    renderApp({ name: 'settings' });
    expect(document.querySelectorAll('script').length).toBe(0);
    expect(fetch).not.toHaveBeenCalled();
    stop();
    fetch.mockRestore();
  });

  it('с заглушкой: app_open, снимок всех настроек свойствами пользователя, первый экран', () => {
    freshApp();
    (window as unknown as Record<string, unknown>)[E2E_SINK] = [];
    const stop = startAnalytics({});
    const sink = (window as unknown as Record<string, { type: string; name: string; props: Record<string, unknown> }[]>)[E2E_SINK]!;
    const user = sink.find((e) => e.type === 'user')!;
    for (const key of Object.keys(SETTING_VALUES)) expect(user.props, key).toHaveProperty('s_' + snake(key));
    const open = sink.find((e) => e.name === 'app_open')!;
    expect(open.props).toMatchObject({ source: 'browser', has_backend: false, signed_in: false, matches_total: 0 });
    expect(sink.find((e) => e.name === 'screen_view')?.props.screen).toBe('home');
    stop();
    delete (window as unknown as Record<string, unknown>)[E2E_SINK];
  });
});

describe('адаптер GA4', () => {
  const ctx = { anonId: 'dev', distinctId: 'dev', sessionId: 's', common: {} };

  it('gtag подгружается только при первом событии; без cookies, client_id — id устройства; экран — page_view', () => {
    const a = ga4Adapter({ measurementId: 'G-TEST' });
    expect(document.querySelector('script[data-analytics]')).toBeNull();
    a.capture({ kind: 'screen', name: 'screen_view', props: { screen: 'hand' }, at: 1 }, ctx);
    a.capture({ kind: 'event', name: 'hand_recorded', props: { mode: 'normal' }, at: 1 }, ctx);
    const script = document.querySelector('script[data-analytics="ga4"]') as HTMLScriptElement;
    expect(script.src).toBe(GTAG_SRC + 'G-TEST');
    const calls = (window.dataLayer as IArguments[]).map((c) => Array.from(c));
    expect(calls.find((c) => c[0] === 'config')?.[2]).toMatchObject({ send_page_view: false, client_storage: 'none', client_id: 'dev', allow_google_signals: false });
    expect(calls.find((c) => c[1] === 'page_view')?.[2]).toMatchObject({ page_title: 'hand' });
    expect(calls.find((c) => c[1] === 'hand_recorded')?.[2]).toEqual({ mode: 'normal' });
    // Выключили — официальный выключатель gtag и больше ни одного вызова.
    a.disable!();
    const n = window.dataLayer!.length;
    a.capture({ kind: 'event', name: 'x', props: {}, at: 1 }, ctx);
    expect(window.dataLayer!.length).toBe(n);
    expect((window as unknown as Record<string, unknown>)['ga-disable-G-TEST']).toBe(true);
    script.remove();
    delete window.dataLayer;
    delete window.gtag;
  });
});
