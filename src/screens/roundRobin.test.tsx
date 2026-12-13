import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from '@testing-library/react';
import { roundRobinSummary } from '../domain/roundRobin';
import type { HandInput, TeamId } from '../domain/types';
import { hands, input, rulesWith, stakeByMatch } from '../test/builders';
import { seedMatch, seedRoundRobin, setSettings } from '../test/store';
import { button, currentScreen, freshApp, group, isOn, matchById, queryButton, renderApp, screen, store, within } from '../test/ui';

// «Круговая» на экранах: вход с главной, «Новая круговая», правила только для чтения в партиях круговой,
// выбор следующей пары на итогах («предлагаем»), экран круговой (таблица, кто кому, партии, закончить/возобновить,
// «Сыграть еще такую же»), главная и история. Подсчет — в domain/roundRobin.test.ts.

vi.mock('../share/paintImage', () => ({
  paintShareImage: vi.fn(async () => new Blob(['png'], { type: 'image/png' })),
}));

beforeEach(freshApp);
afterEach(() => vi.restoreAllMocks());

const PLAYERS = ['Вася', 'Петя', 'Дима', 'Коля'];
const to301 = rulesWith({ target: 301 });
const big = (team: TeamId): Partial<HandInput> => hands.made({ playing: team, cardsA: team === 'A' ? 162 : 0 });
/** Победа пары до 301 без марса: 324 : 162. */
const win = (team: TeamId) => [big(team), big(team === 'A' ? 'B' : 'A'), big(team)];
const price100 = stakeByMatch({ matchAmount: 100, mars: 'none' });
const latest = () => store().matches[0]!;
const typeName = async (user: ReturnType<typeof renderApp>, n: number, name: string) => {
  const field = screen.getByLabelText(`Игрок ${n}`);
  await user.clear(field);
  await user.type(field, name);
};

describe('вход и «Новая круговая»', () => {
  it('значок «Круговая» на главной открывает «Новую круговую»; партия создается с парами из имен и расчетом', async () => {
    const user = renderApp();
    await user.click(button('Круговая'));
    expect(currentScreen()).toEqual({ name: 'newRoundRobin' });
    expect(screen.getByText('4 игрока, пары меняются')).toBeTruthy();
    for (const [i, name] of PLAYERS.entries()) await typeName(user, i + 1, name);

    // Раскладов на выбор нет: первая партия — как вписали, 1+2 против 3+4.
    expect(screen.queryByRole('group', { name: 'Первая партия' })).toBeNull();
    // «Первыми сдают» парой больше нет — кто сдает первым, выбирают на столе.
    expect(screen.queryByRole('group', { name: 'Первыми сдают' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Петя: сдает первым' }));
    await user.click(group('Играем до').getByRole('button', { name: '301' }));
    await user.click(button('Расчет'));
    await user.click(group('Способ расчета').getByRole('button', { name: 'За партию' }));
    expect(screen.getByText('В каждой партии каждый проигравший платит одному победителю — по половине суммы партии')).toBeTruthy();

    await user.click(button('Начать круговую'));
    const m = latest();
    expect(currentScreen()).toEqual({ name: 'scoresheet', matchId: m.id });
    expect(m.teams.A).toEqual({ name: 'Вася·Петя', players: ['Вася', 'Петя'] });
    expect(m.teams.B.name).toBe('Дима·Коля');
    expect(m.firstDealer).toBe('A');
    expect(m.rules.target).toBe(301);
    expect(m.stake).toMatchObject({ mode: 'match', matchAmount: 100 });
    expect(m.roundRobin).toMatchObject({ players: PLAYERS, seats: { A: [0, 1], B: [2, 3] }, dealer: 1 });
    // Партия круговой не встает в серию.
    expect(m.seriesId).toBeUndefined();
    expect(screen.getByTestId('rr-line').textContent).toBe('Круговая · партия 1');
  });

  it('одинаковые имена — ошибка, начать нельзя; пустые — «Игрок N»', async () => {
    store().startRoundRobinDraft();
    const user = renderApp({ name: 'newRoundRobin' });
    await typeName(user, 1, 'Саша');
    await typeName(user, 2, 'саша');
    expect(screen.getByRole('alert').textContent).toBe('Имена игроков должны различаться');
    expect((button('Начать круговую') as HTMLButtonElement).disabled).toBe(true);
    await typeName(user, 2, 'Петя');
    await user.click(button('Начать круговую'));
    expect(latest().roundRobin!.players).toEqual(['Саша', 'Петя', 'Игрок 3', 'Игрок 4']);
    // Сокращение не может различить «Игрок 3» и «Игрок 4» по началу — имена целиком.
    expect(latest().teams.B.name).toBe('Игрок 3·Игрок 4');
  });
});

describe('правила и расчет заданы для всей круговой', () => {
  it('в партии круговой «Настройки партии»: правила только посмотреть, кто сдает — в этой партии, расчет — во всех партиях', async () => {
    const { ids } = seedRoundRobin(PLAYERS, [{ layout: 0, hands: win('A'), finished: true }, { layout: 1 }], { rules: to301, stake: price100 });
    const second = matchById(ids[1]!);
    expect(second.rules.target).toBe(301);
    expect(second.stake).toMatchObject({ matchAmount: 100 });
    const user = renderApp({ name: 'scoresheet', matchId: ids[1]! });
    await user.click(button('Еще'));
    await user.click(button(/^Настройки партии/));
    expect(currentScreen()).toEqual({ name: 'matchSettings', matchId: ids[1] });
    // Правила и цель — одни на всю круговую: только посмотреть, переключателей нет.
    expect(screen.getByRole('group', { name: 'Условия круговой' })).toBeTruthy();
    expect(queryButton('Изменить правила')).toBeNull();
    expect(screen.queryByRole('group', { name: 'Играем до' })).toBeNull();
    // Стол как при создании круговой: посадку не поменять, нажатием — кто сдает первым; расчет меняем.
    expect(screen.getByTestId('seating')).toBeTruthy();
    expect(queryButton(/Поменять местами/)).toBeNull();
    expect(screen.queryByText(/Задано для всей круговой/)).toBeNull();
    await user.click(button('Петя: сдает первым'));
    await user.click(group('Способ расчета').getByRole('button', { name: 'За очки' }));
    await user.click(button('Сохранить'));
    const firstAfter = matchById(ids[0]!);
    const secondAfter = matchById(ids[1]!);
    expect(secondAfter.roundRobin!.dealer).toBe(1);
    expect(secondAfter.rules).toEqual(second.rules);
    // Расчет — во всех партиях круговой, в том числе в законченной.
    expect(secondAfter.stake!.mode).toBe('points');
    expect(firstAfter.stake!.mode).toBe('points');
    expect(firstAfter.roundRobin!.dealer).toBe(matchById(ids[0]!).roundRobin!.dealer);
  });
});

describe('итоги партии круговой: выбор следующей пары', () => {
  it('вместо «Реванша» — три расклада, предложенный первым с пометкой; нажатие сразу открывает новую партию', async () => {
    const { ids, id } = seedRoundRobin(PLAYERS, [{ layout: 0, hands: win('A'), finished: true }], { rules: to301, stake: price100 });
    const user = renderApp({ name: 'end', matchId: ids[0]! });
    expect(queryButton('Реванш')).toBeNull();
    // Блок круговой: номер партии, кто кому за эту партию.
    const block = within(screen.getByRole('group', { name: 'Круговая' }));
    // Вася и Петя выиграли поровну — лидера нет.
    expect(block.getByText('Круговая · партия 1')).toBeTruthy();
    expect(block.getByText('Дима → Вася: 50 грн · Коля → Петя: 50 грн')).toBeTruthy();

    const rows = group('Следующая пара').getAllByRole('button');
    expect(rows.map((r) => r.querySelector('.rr-pair__title')!.textContent)).toEqual([
      'Вася·Дима — Петя·Коляпредлагаем',
      'Вася·Коля — Петя·Дима',
      'Вася·Петя — Дима·Коля',
    ]);
    expect(rows[2]!.textContent).toContain('еще раз теми же');
    expect(button('Закончить круговую')).toBeTruthy();

    await user.click(rows[0]!);
    const next = latest();
    expect(next.id).not.toBe(ids[0]);
    expect(currentScreen()).toEqual({ name: 'scoresheet', matchId: next.id });
    expect(next.roundRobin).toMatchObject({ id, seats: { A: [0, 2], B: [1, 3] }, dealer: 1 });
    expect(next.rules.target).toBe(301);
    expect(next.stake).toMatchObject({ matchAmount: 100 });
    expect(next.firstDealer).toBe('B');
    expect(screen.getByTestId('rr-line').textContent).toBe('Круговая · партия 2');
  });

  it('«Еще раз теми же» — тот же расклад', async () => {
    const { ids } = seedRoundRobin(PLAYERS, [{ layout: 0, hands: win('A'), finished: true }], { rules: to301 });
    const user = renderApp({ name: 'end', matchId: ids[0]! });
    await user.click(screen.getByRole('button', { name: /еще раз теми же/ }));
    expect(latest().roundRobin!.seats).toEqual({ A: [0, 1], B: [2, 3] });

  });

  it('«Закончить круговую» на итогах: подтверждение, вместо выбора — «Таблица круговой»', async () => {
    const { ids, id } = seedRoundRobin(PLAYERS, [{ layout: 0, hands: win('A'), finished: true }], { rules: to301 });
    const user = renderApp({ name: 'end', matchId: ids[0]! });
    await user.click(button('Закончить круговую'));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Закончить' }));
    expect(roundRobinSummary(store().matches, id)!.closedAt).not.toBeNull();
    expect(screen.queryByRole('group', { name: 'Следующая пара' })).toBeNull();
    await user.click(button('Таблица круговой'));
    expect(currentScreen()).toEqual({ name: 'roundRobin', id });
  });
});

describe('экран круговой', () => {
  const twoGames = () =>
    seedRoundRobin(
      PLAYERS,
      [
        { layout: 0, hands: win('A'), finished: true }, // Вася·Петя 324 : 162 Дима·Коля
        { layout: 1, hands: win('A'), finished: true }, // Вася·Дима 324 : 162 Петя·Коля
      ],
      { rules: to301, stake: price100 },
    );

  it('таблица игроков, кто кому, партии; «Сыграть следующую» — выбор пары с «предлагаем»', async () => {
    const { id } = twoGames();
    const user = renderApp({ name: 'roundRobin', id });
    expect(screen.getByText('2 партии · идет')).toBeTruthy();
    expect(screen.getByText('Ведет Вася')).toBeTruthy();

    const table = screen.getByRole('table', { name: 'Таблица игроков' });
    const rows = within(table).getAllByRole('row').slice(1).map((r) => [...r.querySelectorAll('td, th')].map((c) => c.textContent));
    expect(rows).toEqual([
      ['1', 'Вася', '2–0', '+324', '—', '+100 грн'],
      ['2', 'Петя', '1–1', '0', '—', '0 грн'],
      ['2', 'Дима', '1–1', '0', '—', '0 грн'],
      ['4', 'Коля', '0–2', '−324', '—', '−100 грн'],
    ]);
    const debts = within(screen.getByRole('group', { name: 'Кто кому' }));
    expect(debts.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Коля → Вася: 100 грн']);

    const matchRows = document.querySelectorAll('.rr-match');
    expect([...matchRows].map((r) => r.getAttribute('aria-label'))).toEqual([
      'Партия 1: Вася·Петя 324 : 162 Дима·Коля, победа Вася·Петя',
      'Партия 2: Вася·Дима 324 : 162 Петя·Коля, победа Вася·Дима',
    ]);
    // Условия — только для чтения.
    expect(screen.getByRole('group', { name: 'Условия круговой' }).textContent).toContain('Задано для всей круговой');

    await user.click(button('Сыграть следующую'));
    const sheet = within(screen.getByRole('dialog', { name: 'Следующая пара' }));
    const options = sheet.getAllByRole('button').filter((b) => b.classList.contains('list-row'));
    expect(options[0]!.textContent).toBe('Вася·Коля — Петя·Димапредлагаем · еще не играли');
    await user.click(options[0]!);
    expect(latest().roundRobin!.seats).toEqual({ A: [0, 3], B: [1, 2] });
    expect(currentScreen()).toEqual({ name: 'scoresheet', matchId: latest().id });
  });

  it('идет партия — внизу «Продолжить партию N»', async () => {
    const { id, ids } = seedRoundRobin(PLAYERS, [{ layout: 0, hands: win('A'), finished: true }, { layout: 1 }]);
    const user = renderApp({ name: 'roundRobin', id });
    await user.click(button('Продолжить партию 2'));
    expect(currentScreen()).toEqual({ name: 'scoresheet', matchId: ids[1] });
  });

  it('«Закончить» → «Возобновить» в капсуле; законченная — «Сыграть еще такую же» с теми же игроками, правилами и расчетом', async () => {
    const { id } = twoGames();
    const user = renderApp({ name: 'roundRobin', id });
    await user.click(button('Закончить круговую'));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Закончить' }));
    expect(screen.getByText('2 партии · закончена')).toBeTruthy();
    expect(screen.getByText('Круговую выиграл Вася')).toBeTruthy();
    expect(queryButton('Сыграть следующую')).toBeNull();

    await user.click(button('Возобновить круговую'));
    expect(screen.getByText('2 партии · идет')).toBeTruthy();
    expect(button('Сыграть следующую')).toBeTruthy();

    await user.click(button('Закончить круговую'));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Закончить' }));
    await user.click(button('Сыграть еще такую же'));
    expect(currentScreen()).toEqual({ name: 'newRoundRobin' });
    expect(PLAYERS.map((_, i) => (screen.getByLabelText(`Игрок ${i + 1}`) as HTMLInputElement).value)).toEqual(PLAYERS);
    expect(isOn(group('Играем до').getByRole('button', { name: '301' }))).toBe(true);
    expect(isOn(button('Расчет'))).toBe(true);
    // Имена можно поменять.
    await typeName(user, 4, 'Миша');
    await user.click(button('Начать круговую'));
    expect(latest().roundRobin!.id).not.toBe(id);
    expect(latest().roundRobin!.players).toEqual(['Вася', 'Петя', 'Дима', 'Миша']);
    expect(latest().stake).toMatchObject({ matchAmount: 100 });
  });

  it('«Поделиться» отдает картинку круговой', async () => {
    const { id } = twoGames();
    const share = vi.fn(async () => undefined);
    Object.assign(navigator, { share, canShare: () => true });
    const user = renderApp({ name: 'roundRobin', id });
    await user.click(button('Поделиться'));
    await vi.waitFor(() => expect(share).toHaveBeenCalled());
  });
});

describe('главная и история', () => {
  it('идущая партия круговой на главной — карточка текущей партии и строка «Круговая · партия 2»', async () => {
    const { id } = seedRoundRobin(PLAYERS, [{ layout: 0, hands: win('A'), finished: true }, { layout: 1 }], { rules: to301 });
    const user = renderApp();
    expect(document.querySelector('.home-current')).toBeTruthy();
    // Вася и Петя выиграли поровну — без лидера.
    expect(screen.getByTestId('rr-line').textContent).toBe('Круговая · партия 2');
    await user.click(screen.getByTestId('rr-line'));
    expect(currentScreen()).toEqual({ name: 'roundRobin', id });
  });

  it('у единственного лидера — «лидер Вася»', () => {
    seedRoundRobin(PLAYERS, [{ layout: 0, hands: win('A'), finished: true }, { layout: 1, hands: win('A'), finished: true }, { layout: 2 }], {
      rules: to301,
    });
    renderApp();
    expect(screen.getByTestId('rr-line').textContent).toBe('Круговая · партия 3 · лидер Вася');
  });

  it('в истории партии круговой собраны под заголовком круговой; обычные партии — отдельно', async () => {
    seedMatch({ rules: to301, hands: win('A'), finished: true });
    const { id } = seedRoundRobin(PLAYERS, [{ layout: 0, hands: win('A'), finished: true }, { layout: 1, hands: win('B'), finished: true }], {
      rules: to301,
    });
    const user = renderApp({ name: 'history' });
    const head = screen.getByTestId('rr-head');
    expect(head.textContent).toContain('Круговая · Вася, Петя, Дима, Коля');
    expect(head.textContent).toContain('2 партии · идет');
    const groupEl = screen.getByRole('group', { name: 'Круговая' });
    expect(groupEl.querySelectorAll('.match-card')).toHaveLength(2);
    expect(groupEl.textContent).toContain('партия 1');
    await user.click(head);
    expect(currentScreen()).toEqual({ name: 'roundRobin', id });
  });
});

describe('удалить круговую целиком', () => {
  it('корзина вверху экрана круговой: спрашивает, удаляет все партии круговой, обычные партии — на месте; возврат на главную', async () => {
    const solo = seedMatch({ rules: to301, hands: win('A'), finished: true });
    const { id } = seedRoundRobin(PLAYERS, [{ layout: 0, hands: win('A'), finished: true }, { layout: 1, hands: win('B'), finished: true }], { rules: to301 });
    const user = renderApp({ name: 'roundRobin', id });
    await user.click(button('Удалить круговую'));
    const dialog = screen.getByRole('alertdialog', { name: 'Удалить круговую?' });
    expect(dialog.textContent).toContain('Вася, Петя, Дима, Коля · партий: 2');
    await user.click(within(dialog).getByRole('button', { name: 'Удалить' }));
    expect(store().matches.map((m) => m.id)).toEqual([solo]);
    expect(currentScreen()).toEqual({ name: 'home' });
  });
});

describe('«Порядок за столом» (только круговая)', () => {
  const seats = () => [...document.querySelectorAll('.seating__seat')].map((b) => b.querySelector('.seating__name')!.textContent);
  const seat = (name: string) => screen.getByRole('button', { name: `${name}: сдает первым` });

  it('стол есть всегда (тумблера нет): «Первыми сдают» парой не спрашиваем, по умолчанию сдает первый игрок', async () => {
    const user = renderApp();
    await user.click(button('Круговая'));
    for (const [i, name] of PLAYERS.entries()) await typeName(user, i + 1, name);
    expect(document.querySelector('.toggle[aria-label="Порядок за столом"]')).toBeNull();
    expect(screen.getByTestId('seating')).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Первыми сдают' })).toBeNull();
    await user.click(button('Начать круговую'));
    expect(latest().roundRobin).toMatchObject({ table: [0, 2, 1, 3], dealer: 0 });
    expect(screen.getByText('Сдача 1 · сдает Вася')).toBeTruthy();
  });

  it('стол на 4 места (партнеры напротив), «Поменять местами», нажали на игрока — он сдает; в записке — имя сдающего, дальше по часовой', async () => {
    const user = renderApp();
    await user.click(button('Круговая'));
    for (const [i, name] of PLAYERS.entries()) await typeName(user, i + 1, name);
    // Вася·Петя — Дима·Коля: по часовой Вася, Дима, Петя, Коля; сдает первым Вася. «Первыми сдают» — не нужно.
    expect(seats()).toEqual(['Вася', 'Дима', 'Петя', 'Коля']);
    expect(screen.queryByRole('group', { name: 'Первыми сдают' })).toBeNull();
    expect(isOn(seat('Вася'))).toBe(true);
    expect(screen.getByTestId('seating').textContent).toContain('Сдает Вася, дальше: Дима → Петя → Коля');
    await user.click(button('⇄ Поменять местами'));
    expect(seats()).toEqual(['Вася', 'Коля', 'Петя', 'Дима']);
    await user.click(seat('Дима'));
    expect(screen.getByTestId('seating').textContent).toContain('Сдает Дима, дальше: Вася → Коля → Петя');
    await user.click(button('Начать круговую'));
    const m = latest();
    expect(m.roundRobin).toMatchObject({ table: [0, 3, 1, 2], dealer: 2 });
    expect(m.firstDealer).toBe('B');
    expect(screen.getByText('Сдача 1 · сдает Дима')).toBeTruthy();
    // Записали сдачу — сдает следующий по часовой.
    act(() => store().addHand(m.id, input(hands.made())));
    expect(screen.getByText('Сдача 2 · сдает Вася')).toBeTruthy();
  });

  it('строка следующей сдачи (если включена) — колода и имя сдающего', () => {
    setSettings({ showNextDealer: true });
    const { ids } = seedRoundRobin(PLAYERS, [{ layout: 0, hands: [hands.made()], seating: { table: [0, 2, 1, 3], dealer: 2 } }], { rules: to301 });
    renderApp({ name: 'scoresheet', matchId: ids[0]! });
    const next = document.querySelector('.ledger__row--next')!;
    // Сдавал Дима (B), теперь Петя (A).
    expect(next.querySelector('.lcol--A .ledger__deck')!.textContent).toBe('Петя');
    expect(screen.getByText('Сдача 2 · сдает Петя')).toBeTruthy();
  });

  it('следующая партия круговой со столом: выбор пары открывает стол с новыми парами; сдает по умолчанию следующий по очереди', async () => {
    const { ids } = seedRoundRobin(PLAYERS, [{ layout: 0, hands: win('A'), finished: true, seating: { table: [0, 2, 1, 3], dealer: 0 } }], { rules: to301 });
    const user = renderApp({ name: 'end', matchId: ids[0]! });
    await user.click(screen.getAllByRole('button', { name: /^Вася·Дима — Петя·Коля/ })[0]!);
    expect(currentScreen()).toMatchObject({ name: 'roundRobinSeating', layout: 1 });
    // Вася·Дима — Петя·Коля: по часовой Вася, Петя, Дима, Коля; прошлую начинал Вася (0) — теперь Петя (1).
    expect(seats()).toEqual(['Вася', 'Петя', 'Дима', 'Коля']);
    expect(isOn(seat('Петя'))).toBe(true);
    await user.click(button('Начать партию'));
    const m = latest();
    expect(m.roundRobin).toMatchObject({ seats: { A: [0, 2], B: [1, 3] }, table: [0, 1, 2, 3], dealer: 1 });
    expect(screen.getByText('Сдача 1 · сдает Петя')).toBeTruthy();
  });

  it('обычная партия (не круговая) — стола нет нигде', async () => {
    const user = renderApp();
    await user.click(button('+ Новая партия'));
    expect(currentScreen()).toEqual({ name: 'newMatch' });
    expect(screen.queryByText('Порядок за столом')).toBeNull();
  });
});
