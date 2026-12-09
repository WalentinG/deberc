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
    expect(seriesLine().textContent).toBe('серия: партия 2 · 1 : 0');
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
    expect(seriesLine().textContent).toBe('серия: партия 3 · 1 : 1');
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
    expect(seriesLine().textContent).toBe('серия: партия 3 · 0 : 2');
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
  it('записка: неяркая строка под счётом, нажатие открывает экран серии; у партии без серии строки нет', async () => {
    const { ids, seriesId } = seedSeries([game(won), game(won), { rules: to301, hands: [big] }]);
    const user = renderApp({ name: 'scoresheet', matchId: ids[2]! });
    expect(seriesLine().textContent).toBe('серия: партия 3 · 2 : 0');
    expect(seriesLine().className).toBe('series-line');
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

  it('главная: у текущей партии — «партия 3 серии» со счётом, нажатие открывает серию', async () => {
    const { seriesId } = seedSeries([game(won), game(lost), { rules: to301, hands: [big] }]);
    const user = renderApp();
    expect(screen.getByText('Текущая партия')).toBeTruthy();
    expect(seriesLine().textContent).toBe('партия 3 серии · 1 : 1');
    await user.click(seriesLine());
    expect(currentScreen()).toEqual({ name: 'series', seriesId });
  });

  it('главная: текущая партия без серии — пометки нет', () => {
    seedMatch({ hands: [big] });
    renderApp();
    expect(screen.queryByTestId('series-line')).toBeNull();
  });

  it('история: у партий серии — пометка с номером партии, она же вход на экран серии; у остальных пометки нет', async () => {
    const { seriesId } = seedSeries([game(won), game(lost)]);
    seedMatch(game(won));
    const user = renderApp({ name: 'history' });
    // В истории новые партии первыми: одиночная, потом вторая и первая партии серии.
    const lines = screen.getAllByTestId('series-line');
    expect(lines.map((l) => l.textContent)).toEqual(['серия: партия 2 · 1 : 1', 'серия: партия 1 · 1 : 1']);
    await user.click(lines[0]!);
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
  const rows = () => [...document.querySelectorAll('.home-row')].map((r) => r.textContent);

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
      'Мы — Выпартия 1 · Сегодня · победа Мы324 : 0',
      'Мы — Выпартия 2 · Сегодня · победа Вы0 : 324',
      'Мы — Выпартия 3 · Сегодня · победа Мы324 : 0',
      'Мы — Выпартия 4 · Сегодня · сдача 2162 : 0',
    ]);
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
    await user.click(screen.getByRole('button', { name: /партия 2/ }));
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
    expect(rows().map((r) => r!.slice(0, 16))).toEqual(['Мы — Выпартия 1 ', 'Мы — Выпартия 2 ']);
  });

  it('«⋯» → «Закончить серию»: подтверждение; после него серия закончена и новые партии в неё не попадают', async () => {
    const { ids, seriesId, user } = open([game(won), game(won)]);
    await user.click(button('Ещё: закончить серию'));
    const menu = within(screen.getByRole('dialog', { name: 'Действия' }));
    await user.click(menu.getByRole('button', { name: /Закончить серию/ }));
    const confirm = within(screen.getByRole('alertdialog'));
    expect(confirm.getByText('Закончить серию?')).toBeTruthy();
    // «Отмена» ничего не меняет.
    await user.click(confirm.getByRole('button', { name: 'Отмена' }));
    expect(matchById(ids[0]!).seriesClosedAt).toBeUndefined();
    expect(screen.getByText('2 партии · идёт')).toBeTruthy();

    await user.click(button('Ещё: закончить серию'));
    await user.click(within(screen.getByRole('dialog', { name: 'Действия' })).getByRole('button', { name: /Закончить серию/ }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Закончить' }));
    expect(ids.every((id) => matchById(id).seriesClosedAt! > 0)).toBe(true);
    expect(screen.getByText('2 партии · закончена')).toBeTruthy();
    // Счёт на месте, а в меню пункт больше недоступен.
    expect(score().getByText('Мы').nextElementSibling!.textContent).toBe('2');
    await user.click(button('Ещё: закончить серию'));
    expect(within(screen.getByRole('dialog', { name: 'Действия' })).getByRole('button', { name: /Закончить серию/ })).toHaveProperty('disabled', true);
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
