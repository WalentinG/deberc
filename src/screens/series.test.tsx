import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { seriesSummary, SERIES_IDLE_MS } from '../domain/series';
import type { HandInput } from '../domain/types';
import { paintShareImage } from '../share/paintImage';
import { seriesImageModel } from '../share/seriesImage';
import { hands, rulesWith, stakeByMatch } from '../test/builders';
import { seedMatch, seedSeries } from '../test/store';
import { button, currentScreen, freshApp, isOn, matchById, queryButton, renderApp, screen, store, within } from '../test/ui';

// Серия партий на экранах: как появляется (реванш, «Продолжить серию»), где видна (записка, итоги, главная, история),
// экран серии (счёт, расчёт, партии, «Поделиться» картинкой, «Закончить серию»). Подсчёт — в domain/series.test.ts.

// jsdom не рисует canvas: рисовальщик подменён (что нарисовано — share/seriesImage.test.ts).
vi.mock('../share/paintImage', () => ({
  paintShareImage: vi.fn(async () => new Blob(['png'], { type: 'image/png' })),
}));

beforeEach(() => {
  freshApp();
  vi.mocked(window.alert).mockClear();
});
afterEach(() => vi.restoreAllMocks());

const to301 = rulesWith({ target: 301 });
const big = hands.made({ cardsA: 162 });
const theirs = hands.made({ playing: 'B', cardsA: 0 });
const won: Partial<HandInput>[] = [big, big]; // 324 : 0 — победа «Мы»
const lost: Partial<HandInput>[] = [theirs, theirs]; // 0 : 324 — победа «Вы»
const price = (matchAmount: number, currency = 'грн') => stakeByMatch({ matchAmount, mars: 'none', currency });
/** Законченная партия до 301: победа «Мы» или «Вы», при желании — с ценой партии. */
const game = (hs: Partial<HandInput>[], stake?: ReturnType<typeof price>) => ({ rules: to301, hands: hs, finished: true, stake });

const seriesLine = () => screen.getByTestId('series-line');
const seriesToggle = () => queryButton('Продолжить серию');
const seriesIdOf = (matchId: string) => matchById(matchId).seriesId;

describe('как появляется серия', () => {
  it('«Реванш» после партии: тумблер «Продолжить серию» включён — первая партия и реванш становятся серией из двух', async () => {
    const first = seedMatch(game(won));
    expect(seriesIdOf(first)).toBeUndefined();
    const user = renderApp({ name: 'end', matchId: first });
    // Одна партия — ещё не серия: блока «Серия» на итогах нет.
    expect(screen.queryByRole('group', { name: 'Серия' })).toBeNull();
    await user.click(button('Реванш'));
    expect(isOn(seriesToggle()!)).toBe(true);
    await user.click(button('Начать партию'));
    const second = store().matches[0]!;
    expect(second.seriesId).toBeTruthy();
    expect(seriesIdOf(first)).toBe(second.seriesId);
    // Сразу в записке реванша — строка серии: вторая партия, 1 : 0.
    expect(seriesLine().textContent).toBe('Серия · партия 2 · 1 : 0');
  });

  it('«Реванш» с выключенным тумблером — обычная партия, серии нет', async () => {
    const first = seedMatch(game(won));
    const user = renderApp({ name: 'end', matchId: first });
    await user.click(button('Реванш'));
    await user.click(seriesToggle()!);
    expect(isOn(seriesToggle()!)).toBe(false);
    await user.click(button('Начать партию'));
    expect(store().matches[0]!.seriesId).toBeUndefined();
    expect(seriesIdOf(first)).toBeUndefined();
    expect(screen.queryByTestId('series-line')).toBeNull();
  });

  it('новая партия: есть открытая серия с теми же парами — тумблер включён, партия продолжает серию', async () => {
    const { seriesId } = seedSeries([game(won), game(lost)]);
    store().startDraft();
    const user = renderApp({ name: 'newMatch' });
    expect(isOn(seriesToggle()!)).toBe(true);
    await user.click(button('Начать партию'));
    expect(store().matches[0]!.seriesId).toBe(seriesId);
    expect(seriesLine().textContent).toBe('Серия · партия 3 · 1 : 1');
  });

  it('новая партия: пары поменяли местами — та же серия; другое название — тумблера нет', async () => {
    const { seriesId } = seedSeries([game(won), game(won)]);
    store().startDraft();
    const user = renderApp({ name: 'newMatch' });
    const [teamA, teamB] = screen.getAllByRole('textbox').filter((el) => (el as HTMLInputElement).maxLength === 12) as HTMLInputElement[];
    await user.clear(teamA!);
    await user.type(teamA!, 'Они');
    expect(seriesToggle()).toBeNull();
    await user.clear(teamA!);
    await user.type(teamA!, 'вы');
    await user.clear(teamB!);
    await user.type(teamB!, 'Мы');
    expect(isOn(seriesToggle()!)).toBe(true);
    await user.click(button('Начать партию'));
    expect(store().matches[0]!.seriesId).toBe(seriesId);
    // В этой партии слева «вы» — счёт серии показан с их стороны.
    expect(seriesLine().textContent).toBe('Серия · партия 3 · 0 : 2');
  });

  it('новая партия без серий и после одиночной партии — тумблера нет', () => {
    seedMatch(game(won));
    store().startDraft();
    renderApp({ name: 'newMatch' });
    expect(seriesToggle()).toBeNull();
  });

  it('серию закончили — в новой партии и в реванше тумблера нет', async () => {
    const { ids, seriesId } = seedSeries([game(won), game(won)]);
    store().closeSeries(seriesId);
    store().startDraft();
    const user = renderApp({ name: 'newMatch' });
    expect(seriesToggle()).toBeNull();
    await user.click(button('Начать партию'));
    expect(store().matches[0]!.seriesId).toBeUndefined();
    // Реванш после партии закрытой серии — тоже без серии.
    store().startDraft(matchById(ids[1]!));
    store().reset({ name: 'newMatch' });
    expect(await screen.findByText('Новая партия')).toBeTruthy();
    expect(seriesToggle()).toBeNull();
  });

  it('12 часов без партий — серия закрылась сама: продолжать нечего, на экране серии «закончена»', () => {
    const { seriesId } = seedSeries([game(won), game(won)]);
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + SERIES_IDLE_MS + 60_000);
    store().startDraft();
    renderApp({ name: 'newMatch' });
    expect(seriesToggle()).toBeNull();
    expect(seriesSummary(store().matches, seriesId, Date.now())!.closedAt).not.toBeNull();
  });
});

describe('где видна серия', () => {
  it('записка: небольшой чип под счётом, нажатие открывает экран серии', async () => {
    const { ids, seriesId } = seedSeries([game(won), game(won), { rules: to301, hands: [big] }]);
    const user = renderApp({ name: 'scoresheet', matchId: ids[2]! });
    expect(seriesLine().textContent).toBe('Серия · партия 3 · 2 : 0');
    expect(seriesLine().className).toBe('series-chip');
    await user.click(seriesLine());
    expect(currentScreen()).toEqual({ name: 'series', seriesId });
  });

  it('записка партии без серии — строки нет', () => {
    const matchId = seedMatch({ hands: [big] });
    renderApp({ name: 'scoresheet', matchId });
    expect(screen.queryByTestId('series-line')).toBeNull();
  });

  it('итоги партии: блок «Серия» со счётом по партиям и общим расчётом, оттуда — на экран серии', async () => {
    const { ids, seriesId } = seedSeries([game(won, price(100)), game(lost, price(60)), game(won, price(100))]);
    const user = renderApp({ name: 'end', matchId: ids[2]! });
    const block = within(screen.getByRole('group', { name: 'Серия' }));
    expect(block.getByText('Серия · партия 3')).toBeTruthy();
    expect(block.getByText('Мы 2 : 1 Вы')).toBeTruthy();
    expect(block.getByText('Вы → Мы: 140 грн')).toBeTruthy();
    expect(block.getByText('по 70 грн с игрока')).toBeTruthy();
    // Расчёт самой партии — отдельным блоком, как раньше.
    expect(within(screen.getByRole('group', { name: 'Расчёт' })).getByText('Вы → Мы: 100 грн')).toBeTruthy();
    await user.click(block.getByRole('button', { name: 'Все партии серии ›' }));
    expect(currentScreen()).toEqual({ name: 'series', seriesId });
  });

  it('итоги партии серии без расчёта: счёт есть, «Партий с расчётом пока нет»', () => {
    const { ids } = seedSeries([game(won), game(lost)]);
    renderApp({ name: 'end', matchId: ids[1]! });
    const block = within(screen.getByRole('group', { name: 'Серия' }));
    expect(block.getByText('Мы 1 : 1 Вы')).toBeTruthy();
    expect(block.getByText('Партий с расчётом пока нет')).toBeTruthy();
  });

  it('главная: у текущей партии — тот же чип серии со счётом, нажатие открывает серию; недавние партии серии помечены', async () => {
    const { seriesId } = seedSeries([game(won), game(lost), { rules: to301, hands: [big] }]);
    const user = renderApp();
    expect(screen.getByText('Текущая партия')).toBeTruthy();
    expect(seriesLine().textContent).toBe('Серия · партия 3 · 1 : 1');
    expect([...document.querySelectorAll('.home-recent .series-mark')].map((m) => m.textContent)).toEqual(['серия · партия 2', 'серия · партия 1']);
    await user.click(seriesLine());
    expect(currentScreen()).toEqual({ name: 'series', seriesId });
  });

  it('главная: текущая партия без серии — пометки нет', () => {
    seedMatch({ hands: [big] });
    renderApp();
    expect(screen.queryByTestId('series-line')).toBeNull();
  });

  it('история: партии серии — одной группой под заголовком серии (вход на экран серии); остальные — сами по себе', async () => {
    const { seriesId } = seedSeries([game(won), game(lost)]);
    seedMatch(game(won));
    const user = renderApp({ name: 'history' });
    // В истории новые партии первыми: одиночная, потом группа серии — вторая и первая партии.
    const groups = screen.getAllByRole('group', { name: 'Серия' });
    expect(groups).toHaveLength(1);
    const head = within(groups[0]!).getByTestId('series-head');
    expect(head.textContent).toBe('Серия · Мы — Вы2 партии · идёт1 : 1');
    const items = [...groups[0]!.querySelectorAll('.match-row')].map((r) => r.textContent!);
    expect(items).toEqual([expect.stringContaining('0 : 324партия 2 · '), expect.stringContaining('324 : 0партия 1 · ')]);
    expect(document.querySelectorAll('.match-row').length).toBe(3);
    expect(screen.queryByTestId('series-line')).toBeNull();
    await user.click(head);
    expect(currentScreen()).toEqual({ name: 'series', seriesId });
  });
});

describe('экран серии', () => {
  const open = (games: Parameters<typeof seedSeries>[0]) => {
    const seeded = seedSeries(games);
    return { ...seeded, user: renderApp({ name: 'series', seriesId: seeded.seriesId }) };
  };
  const score = () => within(screen.getByRole('group', { name: 'Счёт по партиям' }));
  const totals = () => within(screen.getByRole('group', { name: 'Общий расчёт' }));
  const rows = () => [...document.querySelectorAll('.series-match')].map((r) => r.getAttribute('aria-label'));

  it('счёт по партиям, общий расчёт со взаимозачётом и партии по порядку', () => {
    open([game(won, price(100)), game(lost, price(60)), game(won, price(100)), { rules: to301, hands: [big], stake: price(100) }]);
    expect(screen.getByText('Серия')).toBeTruthy();
    expect(screen.getByText('4 партии · идёт')).toBeTruthy();
    expect(score().getByText('Мы').nextElementSibling!.textContent).toBe('2');
    expect(score().getByText('Вы').nextElementSibling!.textContent).toBe('1');
    expect(totals().getByText('Вы → Мы: 140 грн')).toBeTruthy();
    expect(totals().getByText('по 70 грн с игрока')).toBeTruthy();
    expect(screen.getByText('Партии · 4')).toBeTruthy();
    expect(rows()).toEqual([
      'Партия 1: 324 : 0, победа Мы',
      'Партия 2: 0 : 324, победа Вы',
      'Партия 3: 324 : 0, победа Мы',
      'Партия 4: 162 : 0, идёт',
    ]);
    // Шапка: когда играли и статус; лидер — зелёным.
    expect(document.querySelector('.series-hero__when')!.textContent).toMatch(/^(утро|день|вечер|ночь на) \d+ [а-я]+$/);
    expect(score().getByText('2').className).toContain('success');
    expect(score().getByText('1').className).not.toContain('success');
  });

  it('разные валюты — по строке на каждую; поровну — «в расчёте»', () => {
    open([game(won, price(100)), game(lost, price(100)), game(lost, price(5, '$'))]);
    expect(totals().getByText('Мы — Вы: в расчёте (грн)')).toBeTruthy();
    expect(totals().getByText('Мы → Вы: 5 $')).toBeTruthy();
    expect(totals().getByText('по 2,5 $ с игрока')).toBeTruthy();
  });

  it('партии без расчёта и без победителя в сумму не входят; без победителя — и в счёт', () => {
    open([game(won, price(100)), game(lost), { rules: to301, hands: [big], finished: true, stake: price(500) }]);
    expect(score().getByText('Мы').nextElementSibling!.textContent).toBe('1');
    expect(score().getByText('Вы').nextElementSibling!.textContent).toBe('1');
    expect(totals().getByText('Вы → Мы: 100 грн')).toBeTruthy();
    expect(rows()[2]).toContain('без победителя');
  });

  it('серия без расчёта — «Партий с расчётом пока нет»', () => {
    open([game(won), game(won)]);
    expect(totals().getByText('Партий с расчётом пока нет')).toBeTruthy();
  });

  it('нажатие на законченную партию открывает её итоги; «Назад» возвращает к серии', async () => {
    const { ids, seriesId, user } = open([game(won), game(lost)]);
    await user.click(screen.getByRole('button', { name: /Партия 2/ }));
    expect(currentScreen()).toEqual({ name: 'end', matchId: ids[1]! });
    store().back();
    expect(currentScreen()).toEqual({ name: 'series', seriesId });
  });

  it('удалили партию серии — счёт и расчёт пересчитались без неё', async () => {
    const { ids } = open([game(won, price(100)), game(lost, price(60)), game(won, price(100))]);
    store().deleteMatch(ids[1]!);
    expect(await screen.findByText('Вы → Мы: 200 грн')).toBeTruthy();
    expect(score().getByText('Вы').nextElementSibling!.textContent).toBe('0');
    expect(screen.getByText('Партии · 2')).toBeTruthy();
    expect(rows()).toEqual(['Партия 1: 324 : 0, победа Мы', 'Партия 2: 324 : 0, победа Мы']);
  });

  it('значок «Закончить серию» вверху (два значка — без «⋯»): подтверждение; после него серия закончена и новые партии в неё не попадают', async () => {
    const { ids, seriesId, user } = open([game(won), game(won)]);
    expect(queryButton('Ещё')).toBeNull();
    await user.click(button('Закончить серию'));
    const confirm = within(screen.getByRole('alertdialog'));
    expect(confirm.getByText('Закончить серию?')).toBeTruthy();
    // «Отмена» ничего не меняет.
    await user.click(confirm.getByRole('button', { name: 'Отмена' }));
    expect(matchById(ids[0]!).seriesClosedAt).toBeUndefined();
    expect(screen.getByText('2 партии · идёт')).toBeTruthy();

    await user.click(button('Закончить серию'));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Закончить' }));
    expect(ids.every((id) => matchById(id).seriesClosedAt! > 0)).toBe(true);
    expect(screen.getByText('2 партии · закончена')).toBeTruthy();
    // Счёт на месте, а значок больше недоступен.
    expect(score().getByText('Мы').nextElementSibling!.textContent).toBe('2');
    expect(button('Закончить серию')).toHaveProperty('disabled', true);
    expect(button('Закончить серию').textContent).toBe('серия уже закончена');
    expect(seriesSummary(store().matches, seriesId, Date.now())!.closedAt).not.toBeNull();
  });

  it('12 часов без партий — «закончена» без всяких нажатий', () => {
    const { seriesId } = seedSeries([game(won), game(won)]);
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + SERIES_IDLE_MS + 60_000);
    renderApp({ name: 'series', seriesId });
    expect(screen.getByText('2 партии · закончена')).toBeTruthy();
  });

  it('«Поделиться»: итог серии одной картинкой — без системного «Поделиться» она открывается на весь экран', async () => {
    const { seriesId, user } = open([game(won, price(100)), game(lost, price(60)), game(won, price(100))]);
    expect(queryButton('Поделиться в чат')).toBeNull();
    await user.click(button('Поделиться'));
    const viewer = await screen.findByRole('dialog', { name: 'Записка картинкой' });
    const model = vi.mocked(paintShareImage).mock.calls.at(-1)![0];
    expect(model).toEqual(seriesImageModel(seriesSummary(store().matches, seriesId, Date.now())!));
    expect(within(viewer).getByRole('img').getAttribute('alt')).toBe('Серия: Мы 2 : 1 Вы. общий расчёт: Вы → Мы: 140 грн (по 70 грн с игрока)');
  });

  it('серии нет (все партии удалили) — спокойное «Серия не найдена»', () => {
    renderApp({ name: 'series', seriesId: 'нет такой' });
    expect(screen.getByText('Серия не найдена')).toBeTruthy();
  });
});

describe('Настройки → Серии партий', () => {
  const HOUR = 60 * 60 * 1000;
  const set = (patch: Parameters<ReturnType<typeof store>['patchSettings']>[0]) => store().patchSettings(patch);
  /** Открыть экран, а потом убрать его со страницы — чтобы в одном тесте посмотреть несколько экранов. */
  const renderAppUnmountable = (at?: Parameters<typeof renderApp>[0]) => {
    renderApp(at);
    return { unmount: cleanup };
  };

  it('отдельный экран из «Настроек»: всё включено, 12 ч; каждое значение сохраняется в настройках', async () => {
    const user = renderApp({ name: 'settings' });
    const row = screen.getByRole('button', { name: /Серии партий/ });
    expect(row.textContent).toContain('включены');
    await user.click(row);
    expect(currentScreen()).toEqual({ name: 'seriesSettings' });
    for (const label of ['Серии партий', 'Реванш продолжает серию', 'Общий расчёт в серии', 'Строка серии в записке']) {
      expect(isOn(button(label))).toBe(true);
    }
    const close = within(screen.getByRole('group', { name: 'Серия заканчивается сама через' }));
    expect(close.getAllByRole('button').map((b) => b.textContent)).toEqual(['3 ч', '6 ч', '12 ч', '24 ч', 'никогда']);
    expect(isOn(close.getByRole('button', { name: '12 ч' }))).toBe(true);

    await user.click(close.getByRole('button', { name: 'никогда' }));
    await user.click(button('Реванш продолжает серию'));
    await user.click(button('Общий расчёт в серии'));
    await user.click(button('Строка серии в записке'));
    expect(store().settings).toMatchObject({ seriesAutoClose: 'never', seriesRematch: false, seriesTotals: false, seriesLedgerLine: false });

    // Выключили серии — остальные настройки серий прячутся.
    await user.click(button('Серии партий'));
    expect(store().settings.seriesEnabled).toBe(false);
    expect(queryButton('Реванш продолжает серию')).toBeNull();
    expect(screen.queryByRole('group', { name: 'Серия заканчивается сама через' })).toBeNull();
  });

  it('серии выключены: нигде не видны, реванш и новая партия не продолжают; включили — всё вернулось', async () => {
    const { ids, seriesId } = seedSeries([game(won, price(100)), game(lost, price(60)), { rules: to301, hands: [big] }]);
    set({ seriesEnabled: false });

    // Записка и главная — без чипа.
    const { unmount } = renderAppUnmountable({ name: 'scoresheet', matchId: ids[2]! });
    expect(screen.queryByTestId('series-line')).toBeNull();
    unmount();
    const r2 = renderAppUnmountable({ name: 'home' });
    expect(screen.queryByTestId('series-line')).toBeNull();
    expect(document.querySelector('.series-mark')).toBeNull();
    r2.unmount();
    // История — без группы серии.
    const r3 = renderAppUnmountable({ name: 'history' });
    expect(screen.queryByRole('group', { name: 'Серия' })).toBeNull();
    expect(screen.queryByTestId('series-head')).toBeNull();
    r3.unmount();
    // Итоги — без блока «Серия»; реванш — без тумблера и без серии.
    const user = renderApp({ name: 'end', matchId: ids[1]! });
    expect(screen.queryByRole('group', { name: 'Серия' })).toBeNull();
    await user.click(button('Реванш'));
    expect(seriesToggle()).toBeNull();
    await user.click(button('Начать партию'));
    expect(store().matches[0]!.seriesId).toBeUndefined();
    expect(screen.queryByTestId('series-line')).toBeNull();
    // Номера серий у старых партий не стёрты.
    expect(ids.map(seriesIdOf)).toEqual([seriesId, seriesId, seriesId]);

    // Включили обратно — серия на месте.
    set({ seriesEnabled: true });
    store().reset({ name: 'scoresheet', matchId: ids[2]! });
    expect((await screen.findByTestId('series-line')).textContent).toBe('Серия · партия 3 · 1 : 1');
  });

  it('«Реванш продолжает серию» выключено: тумблер в реванше и новой партии сначала выключен, включить можно', async () => {
    const first = seedMatch(game(won));
    set({ seriesRematch: false });
    const user = renderApp({ name: 'end', matchId: first });
    await user.click(button('Реванш'));
    expect(isOn(seriesToggle()!)).toBe(false);
    await user.click(button('Начать партию'));
    expect(store().matches[0]!.seriesId).toBeUndefined();

    // Включили тумблер руками — партия в серии.
    store().startDraft(matchById(first));
    store().reset({ name: 'newMatch' });
    await user.click(await screen.findByRole('button', { name: 'Продолжить серию' }));
    expect(isOn(seriesToggle()!)).toBe(true);
    await user.click(button('Начать партию'));
    expect(store().matches[0]!.seriesId).toBeTruthy();
  });

  it.each([
    [3, 4 * HOUR, true],
    [3, 2 * HOUR, false],
    [24, 13 * HOUR, false],
    [24, 25 * HOUR, true],
    ['never', 1000 * HOUR, false],
  ] as const)('заканчивается сама через %s: спустя %i мс закончена — %s', (autoClose, later, closed) => {
    const { seriesId } = seedSeries([game(won), game(won)]);
    set({ seriesAutoClose: autoClose });
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + later);
    const r = renderAppUnmountable({ name: 'series', seriesId });
    expect(screen.getByText(closed ? '2 партии · закончена' : '2 партии · идёт')).toBeTruthy();
    r.unmount();
    // Новая партия тех же пар продолжает только открытую серию.
    store().startDraft();
    renderApp({ name: 'newMatch' });
    expect(seriesToggle() === null).toBe(closed);
  });

  it('«Никогда»: в шапке серии — подсказка, что закончить можно только вручную', () => {
    const { seriesId } = seedSeries([game(won), game(won)]);
    set({ seriesAutoClose: 'never' });
    renderApp({ name: 'series', seriesId });
    expect(screen.getByText('Закончится, когда нажмёте «Закончить серию»')).toBeTruthy();
  });

  it('«Общий расчёт в серии» выключено: на экране серии и на итогах — только счёт по партиям', () => {
    const { ids, seriesId } = seedSeries([game(won, price(100)), game(lost, price(60))]);
    set({ seriesTotals: false });
    const r = renderAppUnmountable({ name: 'series', seriesId });
    expect(screen.queryByRole('group', { name: 'Общий расчёт' })).toBeNull();
    expect(screen.queryByText('Вы → Мы: 40 грн')).toBeNull();
    expect(screen.getByRole('group', { name: 'Счёт по партиям' })).toBeTruthy();
    r.unmount();
    renderApp({ name: 'end', matchId: ids[1]! });
    const block = within(screen.getByRole('group', { name: 'Серия' }));
    expect(block.getByText('Мы 1 : 1 Вы')).toBeTruthy();
    expect(block.queryByText('Вы → Мы: 40 грн')).toBeNull();
  });

  it('«Строка серии в записке» выключено: в записке чипа нет, на главной — есть', () => {
    const { ids } = seedSeries([game(won), game(lost), { rules: to301, hands: [big] }]);
    set({ seriesLedgerLine: false });
    const r = renderAppUnmountable({ name: 'scoresheet', matchId: ids[2]! });
    expect(screen.queryByTestId('series-line')).toBeNull();
    r.unmount();
    renderApp({ name: 'home' });
    expect(seriesLine().textContent).toBe('Серия · партия 3 · 1 : 1');
  });
});
