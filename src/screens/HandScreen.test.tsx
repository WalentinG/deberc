import { fireEvent } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import type { HandInput, Rules } from '../domain/types';
import { hands, klabor, rulesWith } from '../test/builders';
import { render } from '@testing-library/react';
import { App } from '../App';
import { useStore } from '../store';
import { openScreen, seedMatch, setSettings } from '../test/store';
import { button, currentScreen, freshApp, group, isOn, matchById, queryButton, renderApp, screen, within } from '../test/ui';

// Экран «Ввод сдачи»: что видит и что может игрок при разных правилах и режимах.
// Сами очки считает домен — здесь проверяем, что экран правильно собирает ввод и показывает подсказки.

beforeEach(freshApp);

/** Открывает ввод новой сдачи в партии с заданными правилами и уже сыгранными сдачами. */
function openHand(rules: Rules = klabor, played: Partial<HandInput>[] = []) {
  const matchId = seedMatch({ rules, hands: played });
  const user = renderApp({ name: 'scoresheet', matchId }, { name: 'hand', matchId });
  return { user, matchId, saved: () => matchById(matchId).hands.map((h) => h.input) };
}
/** То же, но возвращает и unmount — чтобы открыть несколько партий в одном тесте. */
function renderHand(rules: Rules, played: Partial<HandInput>[]) {
  const matchId = seedMatch({ rules, hands: played });
  openScreen({ name: 'scoresheet', matchId });
  useStore.getState().go({ name: 'hand', matchId });
  return render(<App />);
}
/** Открывает исправление сдачи №n (с единицы). */
function openEdit(played: Partial<HandInput>[], n: number, rules: Rules = klabor) {
  const matchId = seedMatch({ rules, hands: played });
  const handId = matchById(matchId).hands[n - 1]!.id;
  const user = renderApp({ name: 'scoresheet', matchId }, { name: 'hand', matchId, handId });
  return { user, matchId, saved: () => matchById(matchId).hands.map((h) => h.input) };
}

/**
 * Поле очков команды. Новая сдача открывается на очках НЕ игравших (их записывают чаще); тесты, которым нужны очки
 * другой пары, сначала переключаются на неё — как игрок нажатием на её карточку.
 */
const points = (team = 'Мы') => {
  const field = screen.queryByLabelText(`Очки команды ${team}`);
  if (!field) fireEvent.focus(screen.getByLabelText(`Вводить очки команды ${team}`));
  return screen.getByLabelText(`Очки команды ${team}`) as HTMLInputElement;
};
/** Окно результата — всегда две строки: что произошло (или предупреждение) и что запишется / счёт после. */
const title = () => document.querySelector('.result__title')!.textContent!.trim();
const line = () => document.querySelector('.result__line')!.textContent!.trim();
const result = () => `${title()} | ${line()}`;
/** Предупреждение ввода — заменяет первую строку окна результата (пусто, если его нет). */
const hint = () => document.querySelector('.result__title.danger')?.textContent ?? '';
const saveButton = () => (queryButton('Записать') ?? button('Сохранить')) as HTMLButtonElement;
/** Чипы «за слово» команды. */
/** Карточка пары вверху (счёт, «за слово +N»; нажатие — кто играл). */
const top = (team: string) => within(screen.getByRole('group', { name: 'Кто играл' })).getByRole('button', { name: team });
const word = (team: string) => within(document.querySelector(`.combo-team[data-team="${team}"]`) as HTMLElement);
const chip = (name: string | RegExp) => button(name) as HTMLButtonElement;
/** Тумблеры в панели штрафа. */
const toggle = (name: string) => screen.getByRole('button', { name, pressed: toggleOn(name) }) as HTMLButtonElement;
const toggleOn = (name: string) =>
  (document.querySelector(`.toggle[aria-label="${name}"]`) as HTMLElement).getAttribute('aria-pressed') === 'true';
/** Карточки «Очки за сдачу» только для чтения (бэйт, лыжа): кто сколько получит. */
const readOnlyPoints = () => ({
  Мы: screen.getByLabelText('Мы получат').querySelector('.entry-card__value')!.textContent,
  Вы: screen.getByLabelText('Вы получат').querySelector('.entry-card__value')!.textContent,
});

describe('обычная сдача', () => {
  it('пока очки не введены — записать нельзя', () => {
    openHand();
    expect(screen.getByText('Сдача 1')).toBeTruthy();
    expect(screen.getByText(/^Игра 162( ·|$)/)).toBeTruthy();
    expect(saveButton().disabled).toBe(true);
    // Окна результата нет совсем — место не держим; диапазон — в подсказке поля «0–162».
    expect(document.querySelector('.result')).toBeNull();
    expect(hint()).toBe('');
    expect(points().placeholder).toBe('0–162');
  });

  it('новая сдача открывается на очках НЕ игравших (их записывают чаще); сменили играющих — ввод переходит к соперникам', async () => {
    const { user } = openHand();
    // Играют «Мы» (сдающие) — вводим очки «Вы».
    expect(screen.getByLabelText('Очки команды Вы')).toBeTruthy();
    expect(screen.getByLabelText('Вводить очки команды Мы')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Вы' }));
    expect(screen.getByLabelText('Очки команды Мы')).toBeTruthy();
  });

  it('нажатие на карточку другой пары сразу ставит курсор в её поле — клавиатура с первого нажатия', async () => {
    const { user } = openHand();
    const other = screen.getByLabelText('Вводить очки команды Мы');
    await user.click(other);
    // Тот же элемент поля — фокус не теряется, клавиатура не закрывается, экран не прокручивается.
    expect(points('Мы')).toBe(other);
    expect(document.activeElement).toBe(other);
  });

  it('«Записать» — справа вверху (на месте «Игра 162»): одно нажатие записывает сдачу', async () => {
    const { user, matchId, saved } = openHand();
    const save = saveButton();
    expect(save.closest('.topbar')).not.toBeNull();
    expect(save.disabled).toBe(true);
    await user.type(points(), '100');
    expect(save.disabled).toBe(false);
    await user.click(save);
    expect(saved()[0]).toMatchObject({ playing: 'A', cardsA: 100 });
    expect(currentScreen()).toEqual({ name: 'scoresheet', matchId });
  });

  it('«Готово» на клавиатуре телефона в поле очков — сразу «Записать», без лишнего нажатия', async () => {
    const { user, matchId, saved } = openHand();
    await user.type(points(), '100{Enter}');
    expect(saved()).toHaveLength(1);
    expect(saved()[0]).toMatchObject({ playing: 'A', cardsA: 100 });
    expect(currentScreen()).toEqual({ name: 'scoresheet', matchId });
  });

  it('«Готово», пока записать нельзя (очков нет) — ничего не записывает', async () => {
    const { user, saved } = openHand();
    await user.type(points(), '{Enter}');
    expect(saved()).toHaveLength(0);
  });

  it('сыграли: вторая команда считается сама, сдача записывается', async () => {
    const { user, matchId, saved } = openHand();
    await user.type(points(), '100');
    expect((screen.getByLabelText('Вводить очки команды Вы') as HTMLInputElement).value).toContain('62');
    expect(title()).toBe('Мы сыграли');
    expect(line()).toBe('100 : 62 → 100 : 62');
    await user.click(saveButton());
    expect(saved()).toEqual([{ playing: 'A', cardsA: 100, combos: { A: [], B: [] }, bella: null, ski: null, forcedBait: undefined, penalty: null }]);
    expect(currentScreen()).toEqual({ name: 'scoresheet', matchId });
  });

  it.each([
    { typed: '50', title: 'Бэйт у Мы · Б1 из 3', line: '0 (50) : 162 → 0 : 162' },
    { typed: '81', title: 'Висяк · Мы зависнет 81', line: '0 : 81 → 0 : 81' },
    { typed: '162', title: 'Мы сыграли', line: '162 : 0 → 162 : 0' },
    { typed: '0', title: 'Бэйт у Мы · Б1 из 3', line: '0 (0) : 162 → 0 : 162' },
  ])('ввели $typed → $title', async ({ typed, title: t, line: l }) => {
    const { user } = openHand();
    await user.type(points(), typed);
    expect(title()).toBe(t);
    expect(line()).toBe(l);
    expect(saveButton().disabled).toBe(false);
  });

  it('полоса прогресса: что даёт сдача — прибавка зелёным куском, потеря красным', async () => {
    const delta = (team: string) => top(team).querySelector('.progress__delta')?.getAttribute('data-delta') ?? null;
    const { user } = openHand(rulesWith({ baitPenaltyFrom: 1 }), [{ playing: 'A', cardsA: 120 }]);
    expect([delta('Мы'), delta('Вы')]).toEqual([null, null]); // сдача не введена — изменения нет
    await user.click(top('Мы'));
    await user.type(points(), '50'); // бэйт с штрафом: у «Мы» 120 → 20, «Вы» прибавили
    expect([delta('Мы'), delta('Вы')]).toEqual(['down', 'up']);
  });

  it('третий бэйт: предупреждение о штрафе из правил', async () => {
    const { user } = openHand(rulesWith({ baitPenalty: 150 }), [hands.bait(), hands.bait()]);
    await user.type(points(), '50');
    expect(title()).toBe('Бэйт у Мы · Б3 −150');
    expect(line()).toBe('0 (50) : 162 → -150 : 486');
  });

  it('штраф уже со второго бэйта, если так в правилах', async () => {
    const { user } = openHand(rulesWith({ baitPenaltyFrom: 2 }), [hands.bait()]);
    // Вторую сдачу сдают «Вы» — по умолчанию играют они; нам нужен второй бэйт у «Мы».
    await user.click(group('Кто играл').getByRole('button', { name: 'Мы' }));
    await user.type(points(), '50');
    expect(title()).toBe('Бэйт у Мы · Б2 −100');
  });

  it('играли «Вы»: ввод переходит к ним, исход считается от них', async () => {
    const { user, saved } = openHand();
    await user.click(group('Кто играл').getByRole('button', { name: 'Вы' }));
    await user.type(points('Вы'), '100');
    expect(title()).toBe('Вы сыграли');
    expect(line()).toBe('62 : 100 → 62 : 100');
    await user.click(saveButton());
    expect(saved()[0]).toMatchObject({ playing: 'B', cardsA: 62 });
  });

  it('можно вводить очки другой команды: число пересчитывается', async () => {
    const { user, saved } = openHand();
    await user.type(points(), '100');
    await user.click(screen.getByLabelText('Вводить очки команды Вы'));
    expect(points('Вы').value).toBe('62');
    await user.clear(points('Вы'));
    await user.type(points('Вы'), '90');
    expect(result()).toContain('Бэйт у Мы');
    await user.click(saveButton());
    expect(saved()[0]).toMatchObject({ playing: 'A', cardsA: 72 });
  });

  it('окно результата — всегда ровно две строки (что произошло · что запишется и счёт), без лишних элементов', async () => {
    const { user } = openHand(klabor, [hands.bait(), hands.bait()]);
    const lines = () => [...document.querySelector('.result')!.children].map((c) => c.className);
    const shapes: string[][] = [];
    const check = () => shapes.push(lines());
    // Пусто — окна нет совсем.
    expect(document.querySelector('.result')).toBeNull();
    await user.click(group('Кто играл').getByRole('button', { name: 'Мы' }));
    await user.type(points(), '100'); // сыграли
    check();
    await user.clear(points());
    await user.type(points(), '50'); // третий бэйт со штрафом
    check();
    await user.clear(points());
    await user.type(points(), '81'); // висяк
    check();
    await user.type(points(), '9'); // 819 — предупреждение ввода вместо первой строки
    check();
    expect(hint()).toContain('Больше 162 не бывает');
    await user.click(chip('Штраф')); // штраф-пересдача
    check();
    await user.click(chip('Штраф'));
    await user.click(chip('Бэйт')); // бэйт кнопкой
    check();
    for (const shape of shapes) expect(shape).toEqual([expect.stringMatching(/^result__title( danger)?$/), 'result__line']);
    expect(screen.queryByText(/уходят|Запишется|счёт станет|до следующей сдачи|Понял|Очки можно не считать/)).toBeNull();
  });

  it('номер сдачи — следующий по счёту', () => {
    openHand(klabor, [hands.made(), hands.made()]);
    expect(screen.getByText('Сдача 3')).toBeTruthy();
  });

  it('«Отмена» возвращает в записку, ничего не записав', async () => {
    const { user, matchId, saved } = openHand();
    await user.type(points(), '100');
    await user.click(button('Отмена'));
    expect(saved()).toEqual([]);
    expect(currentScreen()).toEqual({ name: 'scoresheet', matchId });
  });
});

describe('кто играл по умолчанию', () => {
  const playingNow = () => [...within(screen.getByRole('group', { name: 'Кто играл' })).getAllByRole('button')].filter(isOn).map((b) => b.getAttribute('aria-label'));

  it('сдающая пара: сдача 1 — сдают и играют «Мы», сдача 2 — «Вы», сдача 3 — снова «Мы»', () => {
    for (const [played, expected] of [[0, 'Мы'], [1, 'Вы'], [2, 'Мы']] as const) {
      const { unmount } = renderHand(klabor, Array.from({ length: played }, () => hands.made()));
      expect(playingNow()).toEqual([expected]);
      // Очки по умолчанию вводятся за играющих.
      expect(points(expected)).toBeTruthy();
      unmount();
      freshApp();
    }
  });

  it('первыми сдают «Вы» — в первой сдаче по умолчанию играют они', () => {
    const matchId = seedMatch({ firstDealer: 'B' });
    renderApp({ name: 'scoresheet', matchId }, { name: 'hand', matchId });
    expect(playingNow()).toEqual(['Вы']);
  });

  it.each([
    // Сдачи: 1 — сдают Мы, 2 — Вы (штраф, пересдача). Кто сдаёт третью — по правилу.
    { penaltyRedeal: undefined, expected: 'Вы' },
    { penaltyRedeal: 'same' as const, expected: 'Вы' },
    { penaltyRedeal: 'next' as const, expected: 'Мы' },
  ])('после штрафа-пересдачи (penaltyRedeal=$penaltyRedeal) по умолчанию играют «$expected» — те, кто сдаёт', ({ penaltyRedeal, expected }) => {
    openHand(rulesWith({ penaltyRedeal }), [hands.made(), hands.penalty()]);
    expect(playingNow()).toEqual([expected]);
  });

  it('висяк важнее очереди сдачи: сдают «Вы», но играть обязаны владельцы висяка «Мы»', () => {
    openHand(klabor, [hands.hanging()]);
    expect(playingNow()).toEqual(['Мы']);
  });

  it.each([
    { owner: 'Мы', hand: hands.hanging() },
    { owner: 'Вы', hand: hands.hanging({ playing: 'B' }) },
  ])('после висяка у «$owner» — они же: пара с висяком играет следующую сдачу, и очки вводятся их', async ({ owner, hand }) => {
    const { user, saved } = openHand(klabor, [hand]);
    expect(playingNow()).toEqual([owner]);
    await user.type(points(owner), '100');
    expect(result()).toContain(`${owner} сыграли`);
    await user.click(saveButton());
    expect(saved()[1]).toMatchObject({ playing: owner === 'Мы' ? 'A' : 'B' });
  });

  it('висяк пережил штраф-пересдачу — играть всё равно его владельцам', () => {
    openHand(klabor, [hands.hanging({ playing: 'B' }), hands.penalty()]);
    expect(playingNow()).toEqual(['Вы']);
  });

  it('это только подсказка: играющих можно сменить', async () => {
    const { user } = openHand(klabor, [hands.hanging({ playing: 'B' })]);
    await user.click(group('Кто играл').getByRole('button', { name: 'Мы' }));
    expect(playingNow()).toEqual(['Мы']);
    expect(points('Мы')).toBeTruthy();
  });

  it('при исправлении старой сдачи играющие — из самой сдачи, а не по висяку', () => {
    openEdit([hands.made(), hands.hanging({ playing: 'B' })], 1);
    expect(playingNow()).toEqual(['Мы']);
  });
});

describe('ограничения ввода очков', () => {
  it('больше 162 ввести нельзя — подсказка, число не меняется', async () => {
    const { user } = openHand();
    await user.type(points(), '163');
    expect(points().value).toBe('16');
    expect(hint()).toBe('Больше 162 не бывает: 162 в картах + 0 за слово');
    await user.type(points(), '2');
    expect(points().value).toBe('162');
    expect(hint()).toBe(''); // диапазон — в подсказке поля «0–162», отдельной строки нет
  });

  it('только цифры, без ведущих нулей', async () => {
    const { user } = openHand();
    await user.type(points(), 'a0-07б');
    expect(points().value).toBe('7');
  });

  it('с «за слово» диапазон сдвигается: меньше сказанного записать нельзя', async () => {
    const { user } = openHand();
    await user.click(word('Мы').getByRole('button', { name: 'Терц 20' }));
    await user.click(word('Мы').getByRole('button', { name: 'Белла 20' }));
    expect(points().placeholder).toBe('40–202');
    expect(points().placeholder).toBe('40–202');

    await user.type(points(), '30');
    expect(title()).toBe('У Мы не меньше 40 — столько сказали за слово. Очки — от 40 до 202');
    expect(line()).toBe('');
    expect(saveButton().disabled).toBe(true);

    await user.clear(points());
    await user.type(points(), '202');
    expect(line()).toBe('202 : 0 → 202 : 0');
    await user.clear(points());
    await user.type(points(), '203');
    expect(points().value).toBe('20');
    expect(hint()).toBe('Больше 202 не бывает: 162 в картах + 40 за слово');
  });

  it('своя клавиатура: включается настройкой, вводит те же числа с теми же ограничениями', async () => {
    setSettings({ showKeypad: true });
    const { user } = openHand();
    expect(points().inputMode).toBe('none');
    const keys = group('Цифры');
    for (const d of '163') await user.click(keys.getByRole('button', { name: d }));
    expect(points().value).toBe('16');
    await user.click(keys.getByRole('button', { name: 'Стереть' }));
    expect(points().value).toBe('1');
    await user.click(keys.getByRole('button', { name: '0' }));
    await user.click(keys.getByRole('button', { name: '0' }));
    expect(line()).toBe('100 : 62 → 100 : 62');
    await user.click(keys.getByRole('button', { name: 'Очистить' }));
    expect(points().value).toBe('');
  });

  it('правка сдачи: первая цифра заменяет прежние очки, а не дописывается к ним', async () => {
    setSettings({ showKeypad: true });
    const { user } = openEdit([hands.made()], 1);
    const before = points().value;
    expect(before).not.toBe('');
    const keys = group('Цифры');
    await user.click(keys.getByRole('button', { name: '9' }));
    expect(points().value).toBe('9');
    await user.click(keys.getByRole('button', { name: '0' }));
    expect(points().value).toBe('90');
  });

  it('правка сдачи открывается, как новая, на очках соперников играющих', () => {
    openEdit([hands.made({ cardsA: 100 })], 1);
    expect(screen.queryByLabelText('Очки команды Мы')).toBeNull();
    expect((screen.getByLabelText('Очки команды Вы') as HTMLInputElement).value).toBe('62');
  });

  it('правка сдачи: «Стереть» сразу убирает прежние очки целиком', async () => {
    setSettings({ showKeypad: true });
    const { user } = openEdit([hands.made()], 1);
    await user.click(group('Цифры').getByRole('button', { name: 'Стереть' }));
    expect(points().value).toBe('');
  });

  it('без настройки своей клавиатуры нет — цифровая клавиатура телефона', () => {
    openHand();
    expect(screen.queryByRole('group', { name: 'Цифры' })).toBeNull();
    expect(points().inputMode).toBe('numeric');
  });
});

describe('комбинации («за слово»)', () => {
  it('повторы копятся: «Терц ×2 · 40», номер игры растёт, «−» убирает', async () => {
    const { user } = openHand();
    await user.click(word('Мы').getByRole('button', { name: 'Терц 20' }));
    await user.click(word('Мы').getByRole('button', { name: 'Терц: 1, добавить ещё' }));
    expect(word('Мы').getByRole('button', { name: 'Терц: 2, добавить ещё' }).textContent).toBe('Терц ×2');
    expect(top('Мы').textContent).toContain('за слово +40');
    expect(screen.getByText(/^Игра 202( ·|$)/)).toBeTruthy();

    await user.click(word('Мы').getByRole('button', { name: 'Убрать: Терц' }));
    expect(word('Мы').getByRole('button', { name: 'Терц: 1, добавить ещё' }).textContent).toBe('Терц');
    await user.click(word('Мы').getByRole('button', { name: 'Убрать: Терц' }));
    expect(word('Мы').queryByText(/^\+\d/)).toBeNull(); // без «за слово» суммы нет
    expect(screen.getByText(/^Игра 162( ·|$)/)).toBeTruthy();
  });

  it('комбинации только одной команде: у соперников чипы блёклые и объясняют почему', async () => {
    const { user } = openHand();
    await user.click(word('Мы').getByRole('button', { name: 'Полтина 50' }));
    const blocked = word('Вы').getByRole('button', { name: 'Терц 20' });
    expect(blocked.className).toContain('chip--dimmed');
    await user.click(blocked);
    expect(hint()).toBe('Комбинации уже записаны соперникам');
    expect(word('Вы').queryByText(/^\+\d/)).toBeNull();
    // Белла — отдельно: её можно записать соперникам.
    await user.click(word('Вы').getByRole('button', { name: 'Белла 20' }));
    expect(top('Вы').textContent).toContain('за слово +20');
    expect(screen.getByText(/^Игра 232( ·|$)/)).toBeTruthy();
  });

  it('не больше 4 комбинаций у команды', async () => {
    const { user } = openHand();
    await user.click(word('Мы').getByRole('button', { name: 'Терц 20' }));
    for (let i = 1; i < 4; i++) await user.click(word('Мы').getByRole('button', { name: `Терц: ${i}, добавить ещё` }));
    expect(word('Мы').getByRole('button', { name: 'Полтина 50' }).className).toContain('chip--dimmed');
    await user.click(word('Мы').getByRole('button', { name: 'Терц: 4, добавить ещё' }));
    expect(hint()).toBe('Не больше 4 комбинаций у команды');
    expect(top('Мы').textContent).toContain('за слово +80');
  });

  it('белла переключается между командами и снимается', async () => {
    const { user } = openHand();
    const bella = (team: string) => word(team).getByRole('button', { name: 'Белла 20' });
    await user.click(bella('Мы'));
    expect([isOn(bella('Мы')), isOn(bella('Вы'))]).toEqual([true, false]);
    await user.click(bella('Вы'));
    expect([isOn(bella('Мы')), isOn(bella('Вы'))]).toEqual([false, true]);
    await user.click(bella('Вы'));
    expect([isOn(bella('Мы')), isOn(bella('Вы'))]).toEqual([false, false]);
  });

  it('комбинации и белла попадают в сохранённую сдачу, очки хранятся в картах', async () => {
    const { user, saved } = openHand();
    await user.click(word('Мы').getByRole('button', { name: 'Терц 20' }));
    await user.click(word('Мы').getByRole('button', { name: 'Полтина 50' }));
    await user.click(word('Вы').getByRole('button', { name: 'Белла 20' }));
    await user.type(points(), '170');
    expect(line()).toBe('170 : 82 → 170 : 82');
    await user.click(saveButton());
    expect(saved()[0]).toMatchObject({ cardsA: 100, combos: { A: ['terz', 'fifty'], B: [] }, bella: 'B' });
  });
});

describe('«Похоже на лыжу»: все очки в картах у одной команды, а лыжа не отмечена', () => {
  const skiDialog = (team: string) => within(screen.getByRole('alertdialog', { name: `Лыжа у «${team}»?` }));

  it('162 у «Мы» → спрашиваем про лыжу у «Вы»; «Да, лыжа» записывает лыжу со штрафом', async () => {
    const { user, matchId, saved } = openHand();
    await user.type(points(), '162');
    await user.click(saveButton());
    expect(saved()).toEqual([]);
    expect(screen.getByRole('alertdialog').textContent).toContain('У них 0 в картах — все взятки у соперников.');
    await user.click(skiDialog('Вы').getByRole('button', { name: 'Да, лыжа' }));
    expect(saved()[0]).toMatchObject({ ski: 'B', playing: 'A' });
    expect(currentScreen()).toEqual({ name: 'scoresheet', matchId });
    expect([...document.querySelectorAll('.score-card__total')].map((n) => n.textContent)).toEqual(['162', '-100']);
  });

  it('«Нет, записать так» — сдача как ввели, без лыжи и штрафа', async () => {
    const { user, saved } = openHand();
    await user.type(points(), '162');
    await user.click(saveButton());
    await user.click(skiDialog('Вы').getByRole('button', { name: 'Нет, записать так' }));
    expect(saved()[0]).toMatchObject({ ski: null, cardsA: 162 });
    expect([...document.querySelectorAll('.score-card__total')].map((n) => n.textContent)).toEqual(['162', '0']);
  });

  it('0 у играющих → лыжа у них самих (бэйт и штраф за лыжу)', async () => {
    const { user, saved } = openHand();
    await user.type(points(), '0');
    await user.click(saveButton());
    await user.click(skiDialog('Мы').getByRole('button', { name: 'Да, лыжа' }));
    expect(saved()[0]).toMatchObject({ ski: 'A', playing: 'A' });
    expect([...document.querySelectorAll('.score-card__total')].map((n) => n.textContent)).toEqual(['-100', '162']);
  });

  it('с «за слово»: 0 в картах — это итог, равный сказанному; лыжа отменяет комбинации', async () => {
    const { user, saved } = openHand();
    await user.click(word('Мы').getByRole('button', { name: 'Терц 20' }));
    await user.type(points(), '20');
    await user.click(saveButton());
    await user.click(skiDialog('Мы').getByRole('button', { name: 'Да, лыжа' }));
    expect(saved()[0]).toMatchObject({ ski: 'A', combos: { A: ['terz'], B: [] } });
    // Терц команды с лыжей не считается: соперникам 162, а не 182.
    expect([...document.querySelectorAll('.score-card__total')].map((n) => n.textContent)).toEqual(['-100', '162']);
  });

  it('нажали мимо окна — ничего не записано, остаёмся на вводе', async () => {
    const { user, matchId, saved } = openHand();
    await user.type(points(), '162');
    await user.click(saveButton());
    await user.click(screen.getByRole('alertdialog').parentElement!);
    expect(saved()).toEqual([]);
    expect(currentScreen()).toEqual({ name: 'hand', matchId });
  });

  it.each([
    { name: 'обычные очки', act: async (user: ReturnType<typeof renderApp>) => user.type(points(), '161') },
    { name: 'лыжа уже отмечена', act: async (user: ReturnType<typeof renderApp>) => user.click(chip('Лыжа')) },
    { name: 'бэйт кнопкой', act: async (user: ReturnType<typeof renderApp>) => user.click(chip('Бэйт')) },
    { name: 'штраф-пересдача', act: async (user: ReturnType<typeof renderApp>) => user.click(chip('Штраф')) },
  ])('не спрашиваем: $name', async ({ act }) => {
    const { user, saved } = openHand();
    await act(user);
    await user.click(saveButton());
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(saved()).toHaveLength(1);
  });

  it('не спрашиваем при исправлении старой сдачи', async () => {
    const { user, saved } = openEdit([hands.made({ cardsA: 162 }), hands.made()], 1);
    await user.click(button('Сохранить'));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(saved()[0]).toMatchObject({ cardsA: 162, ski: null });
  });

  it('«штраф + записать сдачу» с 162 — тоже спрашиваем, штраф сохраняется', async () => {
    const { user, saved } = openHand();
    await user.click(chip('Штраф'));
    await user.click(toggle('Записать сдачу'));
    await user.type(points(), '162');
    await user.click(saveButton());
    await user.click(skiDialog('Вы').getByRole('button', { name: 'Да, лыжа' }));
    expect(saved()[0]).toMatchObject({ ski: 'B', penalty: { team: 'A', points: 100, withScore: true } });
  });
});

describe('партия с начальным счётом', () => {
  const openWithStart = (start: { A: number; B: number }, rules = klabor) => {
    const matchId = seedMatch({ rules, start });
    const user = renderApp({ name: 'scoresheet', matchId }, { name: 'hand', matchId });
    return { user, matchId };
  };

  it('предпросмотр счёта после сдачи учитывает начало', async () => {
    const { user } = openWithStart({ A: 500, B: 300 });
    await user.type(points(), '100');
    expect(line()).toBe('100 : 62 → 600 : 362');
  });

  it('предпросмотр показывает счёт после сдачи, без «до победы» (лишнее)', async () => {
    const { user } = openWithStart({ A: 500, B: 300 });
    await user.type(points(), '100');
    expect(line()).toBe('100 : 62 → 600 : 362');
    expect(result()).not.toContain('до победы');
  });

  it('900 : 400 и сдача на 120 — победа: партия завершается, открываются итоги', async () => {
    const { user, matchId } = openWithStart({ A: 900, B: 400 });
    await user.type(points(), '120');
    expect(line()).toBe('120 : 42 → 1020 : 442');
    // Сдача приносит победу — «до победы» уже не пишем.
    expect(result()).not.toContain('до победы');
    await user.click(saveButton());
    expect(matchById(matchId).finishedAt).not.toBeNull();
    expect(currentScreen()).toEqual({ name: 'end', matchId });
    expect(screen.getByText('Победа «Мы»')).toBeTruthy();
  });
});

describe('победная сдача сама завершает партию', () => {
  const almost = [hands.made({ cardsA: 162 }), hands.made({ cardsA: 100 })]; // 262 : 62 до 301

  it('сдача довела до цели — партия завершена, открыты итоги', async () => {
    const { user, matchId, saved } = openHand(rulesWith({ target: 301 }), almost);
    await user.click(group('Кто играл').getByRole('button', { name: 'Мы' }));
    await user.type(points('Мы'), '100');
    await user.click(saveButton());
    expect(saved()).toHaveLength(3);
    expect(matchById(matchId).finishedAt).not.toBeNull();
    expect(currentScreen()).toEqual({ name: 'end', matchId });
    expect(screen.getByText('Победа «Мы»')).toBeTruthy();
  });

  it('цель не достигнута — партия продолжается, возвращаемся в записку', async () => {
    const { user, matchId } = openHand(rulesWith({ target: 301 }), almost);
    await user.click(group('Кто играл').getByRole('button', { name: 'Мы' }));
    await user.type(points('Мы'), '30'); // бэйт: у «Мы» остаётся 262
    await user.click(saveButton());
    expect(matchById(matchId).finishedAt).toBeNull();
    expect(currentScreen()).toEqual({ name: 'scoresheet', matchId });
  });

  it('победу принесло исправление старой сдачи — партия тоже завершается', async () => {
    const { user, matchId } = openEdit([hands.made({ cardsA: 100 }), hands.made({ cardsA: 161 })], 1, rulesWith({ target: 301 }));
    await user.clear(points());
    await user.type(points(), '150');
    await user.click(button('Сохранить'));
    expect(matchById(matchId).finishedAt).not.toBeNull();
    expect(currentScreen()).toEqual({ name: 'end', matchId });
  });

  it('победная сдача с лыжей: сначала вопрос про лыжу, потом итоги', async () => {
    const { user, matchId } = openHand(rulesWith({ target: 301 }), [hands.made({ cardsA: 161 }), hands.made({ cardsA: 100 })]);
    await user.click(group('Кто играл').getByRole('button', { name: 'Мы' }));
    await user.type(points('Мы'), '162');
    await user.click(saveButton());
    expect(matchById(matchId).finishedAt).toBeNull();
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Да, лыжа' }));
    expect(matchById(matchId).finishedAt).not.toBeNull();
    expect(currentScreen()).toEqual({ name: 'end', matchId });
  });
});

describe('авто-пересчёт введённых очков при изменении «за слово»', () => {
  it('ввёл 100, добавил терц и беллу → 140, убрал терц → 120: очки в картах те же', async () => {
    const { user, saved } = openHand();
    await user.type(points(), '100');
    await user.click(word('Мы').getByRole('button', { name: 'Терц 20' }));
    expect(points().value).toBe('120');
    await user.click(word('Мы').getByRole('button', { name: 'Белла 20' }));
    expect(points().value).toBe('140');
    expect(screen.getByText(/^Игра 202( ·|$)/)).toBeTruthy();
    expect(line()).toBe('140 : 62 → 140 : 62');
    await user.click(word('Мы').getByRole('button', { name: 'Убрать: Терц' }));
    expect(points().value).toBe('120');
    expect(line()).toBe('120 : 62 → 120 : 62');
    await user.click(saveButton());
    expect(saved()[0]).toMatchObject({ cardsA: 100, combos: { A: [], B: [] }, bella: 'A' });
  });

  it('«за слово» соперников введённое число не меняет — растёт только их авто-итог', async () => {
    const { user, saved } = openHand();
    await user.type(points(), '100');
    await user.click(word('Вы').getByRole('button', { name: 'Полтина 50' }));
    await user.click(word('Вы').getByRole('button', { name: 'Белла 20' }));
    expect(points().value).toBe('100');
    expect((screen.getByLabelText('Вводить очки команды Вы') as HTMLInputElement).value).toContain('132');
    await user.click(saveButton());
    expect(saved()[0]).toMatchObject({ cardsA: 100 });
  });

  it('вводим за соперников: пересчитывается их число при изменении их «за слово»', async () => {
    const { user, saved } = openHand();
    await user.type(points(), '100');
    await user.click(screen.getByLabelText('Вводить очки команды Вы'));
    expect(points('Вы').value).toBe('62');
    await user.click(word('Вы').getByRole('button', { name: 'Терц 20' }));
    expect(points('Вы').value).toBe('82');
    await user.click(saveButton());
    expect(saved()[0]).toMatchObject({ cardsA: 100, combos: { A: [], B: ['terz'] } });
  });

  it('пока очки не введены — ничего не подставляется', async () => {
    const { user } = openHand();
    await user.click(word('Мы').getByRole('button', { name: 'Терц 20' }));
    expect(points().value).toBe('');
    expect(points().placeholder).toBe('20–182');
  });

  it('отказ в комбинации (уже у соперников, больше четырёх) число не трогает', async () => {
    const { user } = openHand();
    await user.click(word('Мы').getByRole('button', { name: 'Терц 20' }));
    await user.type(points(), '120');
    await user.click(word('Вы').getByRole('button', { name: 'Терц 20' }));
    expect(hint()).toBe('Комбинации уже записаны соперникам');
    expect(points().value).toBe('120');
  });

  it('у пары с лыжей беллы не бывает: отметили лыжу — её белла снялась и недоступна, у второй пары — можно', async () => {
    const { user, saved } = openHand();
    const bella = (team: string) => word(team).getByRole('button', { name: /^Белла 20/ }) as HTMLButtonElement;
    await user.click(bella('Мы'));
    expect(bella('Мы').getAttribute('aria-pressed')).toBe('true');
    await user.click(chip('Лыжа')); // лыжа у «Мы»
    expect(bella('Мы').getAttribute('aria-pressed')).toBe('false');
    expect(bella('Мы').disabled).toBe(true);
    expect(bella('Вы').disabled).toBe(false);
    await user.click(bella('Вы'));
    await user.click(saveButton());
    expect(saved()[0]).toMatchObject({ ski: 'A', bella: 'B' });
  });

  it('лыжу включили и сняли — очки в картах остались прежними', async () => {
    const { user, saved } = openHand();
    await user.click(word('Мы').getByRole('button', { name: 'Терц 20' }));
    await user.type(points(), '120');
    // Лыжа по кругу: у Мы → у Вы → нет.
    await user.click(chip('Лыжа'));
    await user.click(chip('Лыжа у Мы'));
    await user.click(chip('Лыжа у Вы'));
    expect(points().value).toBe('120');
    await user.click(saveButton());
    expect(saved()[0]).toMatchObject({ cardsA: 100, ski: null, combos: { A: ['terz'], B: [] } });
  });

  it('комбинацию добавили, пока включена лыжа, — после снятия лыжи число учитывает её', async () => {
    const { user, saved } = openHand();
    await user.type(points(), '100');
    await user.click(chip('Лыжа'));
    await user.click(chip('Лыжа у Мы')); // лыжа у Вы, очки скрыты
    await user.click(word('Мы').getByRole('button', { name: 'Терц 20' }));
    await user.click(chip('Лыжа у Вы'));
    expect(points().value).toBe('120');
    await user.click(saveButton());
    expect(saved()[0]).toMatchObject({ cardsA: 100 });
  });
});

describe('правило «Сотня»', () => {
  it.each([
    { rules: klabor, name: 'по умолчанию выключена' },
    { rules: rulesWith({ hundred: false }), name: 'выключена явно' },
  ])('$name — чипа «Сотня» нет', ({ rules }) => {
    openHand(rules);
    expect(screen.queryByRole('button', { name: 'Сотня 100' })).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Терц 20' })).toHaveLength(2);
  });

  it('включена — чип есть, но не больше двух сотен', async () => {
    const { user, saved } = openHand(rulesWith({ hundred: true }));
    await user.click(word('Мы').getByRole('button', { name: 'Сотня 100' }));
    await user.click(word('Мы').getByRole('button', { name: 'Сотня: 1, добавить ещё' }));
    await user.click(word('Мы').getByRole('button', { name: 'Сотня: 2, добавить ещё' }));
    expect(hint()).toBe('Не больше 2 сотен у команды');
    expect(screen.getByText(/^Игра 362( ·|$)/)).toBeTruthy();
    await user.type(points(), '250');
    await user.click(saveButton());
    expect(saved()[0]).toMatchObject({ cardsA: 50, combos: { A: ['hundred', 'hundred'], B: [] } });
  });
});

describe('режим «Бэйт» (кнопкой, без подсчёта)', () => {
  it('очки не нужны, соперникам вся игра; повторное нажатие возвращает обычный ввод', async () => {
    const { user, saved } = openHand();
    await user.click(word('Мы').getByRole('button', { name: 'Терц 20' }));
    await user.click(chip('Бэйт'));
    expect(isOn(chip('Бэйт у Мы'))).toBe(true);
    expect(screen.queryByLabelText('Очки команды Мы')).toBeNull();
    expect(title()).toBe('Бэйт у Мы · Б1 из 3');
    expect(line()).toBe('0 : 182 → 0 : 182');
    // Очки не вводятся, но видно, кто сколько получит.
    expect(readOnlyPoints()).toEqual({ Мы: '0', Вы: '182' });

    await user.click(chip('Бэйт у Мы'));
    expect(points()).toBeTruthy();
    expect(saveButton().disabled).toBe(true);

    await user.click(chip('Бэйт'));
    await user.click(saveButton());
    expect(saved()[0]).toMatchObject({ forcedBait: true, playing: 'A', cardsA: 0, combos: { A: ['terz'], B: [] } });
  });

  it('бэйт + лыжа: лыжу можно отметить только у получивших бэйт (вкл/выкл), штраф за лыжу сверху', async () => {
    const { user, saved } = openHand();
    await user.click(word('Мы').getByRole('button', { name: 'Терц 20' }));
    await user.click(chip('Бэйт'));
    expect(chip('Лыжа').disabled).toBe(false);
    await user.click(chip('Лыжа'));
    // Не по кругу «Мы → Вы», а сразу у получивших бэйт.
    expect(isOn(chip('Лыжа у Мы'))).toBe(true);
    // Терц команды с лыжей не считается: игра снова 162.
    expect(screen.getByText(/^Игра 162( ·|$)/)).toBeTruthy();
    expect(readOnlyPoints()).toEqual({ Мы: '0', Вы: '162' });
    expect(title()).toBe('Бэйт у Мы · Б1 из 3');
    expect(line()).toBe('0 : 162 → -100 : 162 · Мы −100');

    await user.click(chip('Лыжа у Мы'));
    expect(chip('Лыжа')).toBeTruthy();
    expect(readOnlyPoints()).toEqual({ Мы: '0', Вы: '182' });

    await user.click(chip('Лыжа'));
    await user.click(saveButton());
    expect(saved()[0]).toMatchObject({ forcedBait: true, playing: 'A', ski: 'A' });
  });

  it('бэйт + лыжа: лыжа переходит вместе с «кто играл»', async () => {
    const { user, saved } = openHand();
    await user.click(chip('Бэйт'));
    await user.click(chip('Лыжа'));
    await user.click(group('Кто играл').getByRole('button', { name: 'Вы' }));
    expect(isOn(chip('Лыжа у Вы'))).toBe(true);
    expect(readOnlyPoints()).toEqual({ Мы: '162', Вы: '0' });
    await user.click(saveButton());
    expect(saved()[0]).toMatchObject({ forcedBait: true, playing: 'B', ski: 'B' });
  });

  it('лыжа соперников, отмеченная до «Бэйт», при бэйте не действует', async () => {
    const { user, saved } = openHand();
    await user.click(chip('Лыжа'));
    await user.click(chip('Лыжа у Мы')); // теперь лыжа у Вы
    await user.click(chip('Бэйт'));
    expect(chip('Лыжа')).toBeTruthy();
    expect(result()).not.toContain('−');
    await user.click(saveButton());
    expect(saved()[0]).toMatchObject({ forcedBait: true, ski: null });
  });

  it('исправление сдачи «бэйт + лыжа» восстанавливает оба режима', () => {
    openEdit([hands.forcedBait({ ski: 'A' })], 1);
    expect(isOn(chip('Бэйт у Мы'))).toBe(true);
    expect(isOn(chip('Лыжа у Мы'))).toBe(true);
  });

  it('бэйт получает тот, кто играл', async () => {
    const { user } = openHand();
    await user.click(group('Кто играл').getByRole('button', { name: 'Вы' }));
    await user.click(chip('Бэйт'));
    expect(chip('Бэйт у Вы')).toBeTruthy();
    expect(title()).toBe('Бэйт у Вы · Б1 из 3');
    expect(line()).toBe('162 : 0 → 162 : 0');
  });
});

describe('режим «Лыжа»', () => {
  it('переключается по кругу: нет → Мы → Вы → нет; очки не вводятся', async () => {
    const { user, saved } = openHand();
    await user.click(chip('Лыжа'));
    expect(chip('Лыжа у Мы')).toBeTruthy();
    expect(screen.queryByLabelText('Очки команды Мы')).toBeNull();
    expect(readOnlyPoints()).toEqual({ Мы: '0', Вы: '162' });
    expect(title()).toBe('Бэйт у Мы · Б1 из 3');
    await user.click(chip('Лыжа у Мы'));
    expect(title()).toBe('Мы сыграли');
    expect(line()).toBe('162 : 0 → 162 : -100 · Вы −100');
    await user.click(saveButton());
    expect(saved()[0]).toMatchObject({ ski: 'B', cardsA: 0 });
  });

  it('штраф за лыжу — из правил', async () => {
    const { user } = openHand(rulesWith({ skiPenalty: 50 }));
    await user.click(chip('Лыжа'));
    await user.click(chip('Лыжа у Мы'));
    expect(line()).toContain(' · Вы −50');
  });

  it('третье нажатие снимает лыжу', async () => {
    const { user } = openHand();
    await user.click(chip('Лыжа'));
    await user.click(chip('Лыжа у Мы'));
    await user.click(chip('Лыжа у Вы'));
    expect(chip('Лыжа')).toBeTruthy();
    expect(points()).toBeTruthy();
  });
});

describe('режим «Штраф»', () => {
  it('по умолчанию: штраф и пересдача, размер из правил', async () => {
    const { user, saved } = openHand(rulesWith({ manualPenalty: 150 }));
    await user.click(chip('Штраф'));
    expect(group('Размер штрафа').getByText('−150')).toBeTruthy();
    // Оба тумблера по умолчанию выключены: сдача не пишется, сдаёт следующий.
    expect(toggleOn('Записать сдачу')).toBe(false);
    expect(toggleOn('Пересдаёт тот же')).toBe(false);
    expect(screen.queryByLabelText('Очки команды Мы')).toBeNull();

    await user.click(group('Кому штраф').getByRole('button', { name: 'Штраф Вы' }));
    await user.click(group('Размер штрафа').getByRole('button', { name: 'Больше' }));
    expect(title()).toBe('Штраф Вы −200 · пересдача');
    expect(line()).toBe('счёт 0 : -200');
    await user.click(saveButton());
    expect(saved()[0]).toMatchObject({ penalty: { team: 'B', points: 200, withScore: false, redeal: false } });
  });

  it('«Пересдаёт тот же» сохраняется в сдачу', async () => {
    const { user, saved } = openHand();
    await user.click(chip('Штраф'));
    await user.click(toggle('Пересдаёт тот же'));
    await user.click(saveButton());
    expect(saved()[0]).toMatchObject({ penalty: { withScore: false, redeal: true } });
  });

  it('штраф-пересдача: лыжа не действует и не нажимается — штраф за лыжу не снимается', async () => {
    const { user, saved } = openHand();
    await user.click(chip('Лыжа'));
    await user.click(chip('Лыжа у Мы')); // лыжа у Вы
    await user.click(chip('Штраф'));
    expect(chip('Лыжа').disabled).toBe(true);
    expect(isOn(chip('Лыжа'))).toBe(false);
    expect(title()).toBe('Штраф Мы −100 · пересдача');
    expect(result()).not.toContain('Вы −100');
    expect(line()).toBe('счёт -100 : 0');
    await user.click(saveButton());
    expect(saved()[0]).toMatchObject({ ski: null, penalty: { team: 'A', points: 100, withScore: false } });
  });

  it('«штраф + записать сдачу»: лыжа снова доступна и считается', async () => {
    const { user, saved } = openHand();
    await user.click(chip('Штраф'));
    expect(chip('Лыжа').disabled).toBe(true);
    await user.click(toggle('Записать сдачу'));
    expect(chip('Лыжа').disabled).toBe(false);
    await user.click(chip('Лыжа'));
    await user.click(chip('Лыжа у Мы'));
    expect(line()).toContain(' · Мы −100 · Вы −100');
    await user.click(saveButton());
    expect(saved()[0]).toMatchObject({ ski: 'B', penalty: { withScore: true } });
  });

  it('размер по умолчанию — 100, меньше 50 не уменьшается', async () => {
    const { user } = openHand();
    await user.click(chip('Штраф'));
    const size = group('Размер штрафа');
    expect(size.getByText('−100')).toBeTruthy();
    await user.click(size.getByRole('button', { name: 'Меньше' }));
    expect(size.getByText('−50')).toBeTruthy();
    expect((size.getByRole('button', { name: 'Меньше' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('«Записать сдачу» при штрафе — без настроек в правилах: сдача считается как обычно плюс штраф', async () => {
    const { user, saved } = openHand();
    await user.click(chip('Штраф'));
    expect(saveButton().disabled).toBe(false);

    await user.click(toggle('Записать сдачу'));
    expect(saveButton().disabled).toBe(true);
    await user.type(points(), '100');
    expect(title()).toBe('Мы сыграли');
    expect(line()).toBe('100 : 62 → 0 : 62 · Мы −100');
    await user.click(saveButton());
    expect(saved()[0]).toMatchObject({ cardsA: 100, penalty: { team: 'A', points: 100, withScore: true } });
  });

  it('выход из режима возвращает обычную сдачу без штрафа', async () => {
    const { user, saved } = openHand();
    await user.type(points(), '100');
    await user.click(chip('Штраф'));
    await user.click(chip('Штраф'));
    expect(points().value).toBe('100');
    await user.click(saveButton());
    expect(saved()[0]!.penalty).toBeNull();
  });
});

describe('досрочного закрытия «Партия!» нет', () => {
  it.each([
    { rules: klabor, name: 'клабор' },
    { rules: { ...klabor, allowClosing: true } as Rules, name: 'старые правила с «можно закрыть досрочно»' },
  ])('$name — кнопки нет, особые случаи: бэйт, лыжа, штраф', ({ rules }) => {
    openHand(rules);
    expect(queryButton('Партия!')).toBeNull();
    expect([...document.querySelectorAll('.chip--dashed')].map((c) => c.textContent)).toEqual(['Бэйт', 'Лыжа', 'Штраф']);
  });
});

describe('переключение режимов', () => {
  it('режимы взаимоисключающие: включён всегда один', async () => {
    const { user } = openHand();
    // Чипы особых случаев — с пунктирной рамкой.
    const active = () => [...document.querySelectorAll('.chip--dashed[aria-pressed="true"]')].map((c) => c.textContent);
    await user.click(chip('Бэйт'));
    expect(active()).toEqual(['Бэйт у Мы']);
    await user.click(chip('Штраф'));
    expect(active()).toEqual(['Штраф']);
    await user.click(chip('Штраф'));
    expect(active()).toEqual([]);
  });

  it('подсказка о лимите пропадает при смене режима', async () => {
    const { user } = openHand();
    await user.type(points(), '999');
    expect(hint()).toContain('Больше 162 не бывает');
    await user.click(chip('Бэйт'));
    expect(hint()).toBe('');
  });
});

describe('исправление сдачи', () => {
  it('открывается с прежним вводом, сохраняет на то же место', async () => {
    const { user, saved } = openEdit([hands.made(), hands.made({ cardsA: 90, combos: { A: ['terz'], B: [] }, bella: 'B' }), hands.made()], 2);
    expect(screen.getByText('Сдача 2')).toBeTruthy();
    expect(points().value).toBe('110');
    expect(isOn(word('Вы').getByRole('button', { name: 'Белла 20' }))).toBe(true);
    await user.clear(points());
    await user.type(points(), '120');
    // Предпросмотр учитывает сдачи до исправляемой.
    expect(line()).toBe('120 : 82 → 220 : 144');
    await user.click(button('Сохранить'));
    expect(saved().map((h) => h.cardsA)).toEqual([100, 100, 100]);
    expect(saved()).toHaveLength(3);
  });

  it.each([
    { name: 'бэйт кнопкой', hand: hands.forcedBait(), on: /^Бэйт у Мы/ },
    { name: 'штраф', hand: hands.penalty(), on: 'Штраф' },
    { name: 'лыжа', hand: hands.ski(), on: 'Лыжа у Вы' },
  ])('режим сдачи восстанавливается: $name', ({ hand, on }) => {
    openEdit([hand], 1);
    expect(isOn(chip(on))).toBe(true);
  });

  describe('наследие: старая сдача с досрочным закрытием (closing)', () => {
    // Ввести такую сдачу больше нельзя, но она могла остаться в старых сохранениях.
    const legacy: Partial<HandInput> = { playing: 'B', cardsA: 0, closing: { team: 'A', cards: 100 }, combos: { A: ['terz'], B: [] } };

    it('открывается обычной сдачей: очки закрывших как есть (карты + за слово), особых режимов нет', () => {
      openEdit([legacy], 1);
      expect(points().value).toBe('120');
      expect(document.querySelectorAll('.chip--dashed[aria-pressed="true"]')).toHaveLength(0);
      expect(queryButton('Партия!')).toBeNull();
      expect(screen.queryByText(/Партия!/)).toBeNull();
    });

    it('при сохранении — обычная сдача без closing', async () => {
      const { user, saved } = openEdit([legacy], 1);
      await user.click(group('Кто играл').getByRole('button', { name: 'Мы' }));
      expect(result()).toContain('Мы сыграли');
      await user.click(button('Сохранить'));
      expect(saved()[0]).toMatchObject({ playing: 'A', cardsA: 100, combos: { A: ['terz'], B: [] } });
      expect(saved()[0]).not.toHaveProperty('closing');
    });
  });

  it('«Удалить сдачу» убирает её и возвращает в записку', async () => {
    const { user, matchId, saved } = openEdit([hands.made(), hands.bait()], 1);
    await user.click(button('Удалить сдачу'));
    expect(saved().map((h) => h.cardsA)).toEqual([50]);
    expect(currentScreen()).toEqual({ name: 'scoresheet', matchId });
  });

  it('у новой сдачи кнопки «Удалить сдачу» нет', () => {
    openHand();
    expect(queryButton('Удалить сдачу')).toBeNull();
  });
});

describe('неизвестная партия', () => {
  it('показывает заглушку, а не падает', () => {
    renderApp({ name: 'hand', matchId: 'нет-такой' });
    expect(screen.getByText('Партия не найдена')).toBeTruthy();
  });
});

describe('голосовой ввод', () => {
  const sayHand = async (user: ReturnType<typeof openHand>['user'], phrase: string) => {
    await user.click(button('Сказать сдачу'));
    await user.type(screen.getByLabelText('Скажите сдачу'), phrase);
    await user.click(button('Готово'));
  };

  it('по умолчанию выключен — кнопки «Сказать сдачу» нет', () => {
    openHand();
    expect(queryButton('Сказать сдачу')).toBeNull();
  });

  it('«мы сто двенадцать терц» заполняет форму: играли Мы, терц, 112', async () => {
    setSettings({ voiceInput: true });
    const { user, saved } = openHand();
    await sayHand(user, 'мы сто двенадцать терц');
    expect(points().value).toBe('112');
    expect(screen.getByText(/^Игра 182( ·|$)/)).toBeTruthy();
    expect(isOn(group('Кто играл').getByRole('button', { name: 'Мы' }))).toBe(true);
    expect(isOn(word('Мы').getByRole('button', { name: /^Терц/ }))).toBe(true);
    expect(title()).toBe('Мы сыграли');
    expect(line()).toBe('112 : 70 → 112 : 70');
    expect(screen.queryByText(/Понял/)).toBeNull();
    await user.click(saveButton());
    expect(saved()[0]).toMatchObject({ playing: 'A', combos: { A: ['terz'], B: [] } });
  });

  it('«вы пятьдесят шесть бэйт» — бэйт у Вы', async () => {
    setSettings({ voiceInput: true });
    const { user } = openHand();
    await sayHand(user, 'вы пятьдесят шесть бэйт');
    expect(isOn(group('Кто играл').getByRole('button', { name: 'Вы' }))).toBe(true);
    expect(isOn(chip('Бэйт у Вы'))).toBe(true);
    expect(title()).toBe('Бэйт у Вы · Б1 из 3');
    expect(line()).toBe('162 : 0 → 162 : 0');
  });

  it('непонятная фраза — подсказка, форма не меняется', async () => {
    setSettings({ voiceInput: true });
    const { user } = openHand();
    await sayHand(user, 'привет как дела');
    expect(hint()).toContain('Не разобрал фразу');
    expect(points().value).toBe('');
  });

  it('число вне диапазона — подсказка, очки не подставляются', async () => {
    setSettings({ voiceInput: true });
    const { user } = openHand();
    await sayHand(user, 'мы двести');
    expect(hint()).toContain('200 не подходит');
    expect(points().value).toBe('');
  });

  it('«Отмена» закрывает поле, ничего не меняя', async () => {
    setSettings({ voiceInput: true });
    const { user } = openHand();
    await user.click(button('Сказать сдачу'));
    const form = screen.getByLabelText('Скажите сдачу').closest('form') as HTMLElement;
    await user.click(within(form).getByRole('button', { name: 'Отмена' }));
    expect(button('Сказать сдачу')).toBeTruthy();
  });
});

describe('значки как в записке', () => {
  it('по умолчанию у тегов и особых случаев есть значок, слово остаётся', () => {
    openHand();
    for (const name of ['Терц 20', 'Полтина 50', 'Белла 20']) {
      expect(word('Мы').getByRole('button', { name }).querySelector('.chip__icon svg'), name).toBeTruthy();
    }
    for (const name of ['Бэйт', 'Лыжа', 'Штраф']) expect(chip(name).querySelector('.chip__icon svg'), name).toBeTruthy();
    expect(chip('Бэйт').textContent).toBe('Бэйт');
  });

  it('в окне результата — значок вместо слова, слово скрыто для диктора', async () => {
    const { user } = openHand();
    await user.type(points(), '50');
    expect(document.querySelector('.result__title .result__icon svg')).toBeTruthy();
    expect(document.querySelector('.result__title .sr-only')!.textContent).toBe('Бэйт у ');
    expect(title()).toBe('Бэйт у Мы · Б1 из 3');
  });

  it.each(['words', 'none'] as const)('«%s» — только слова, без значков', async (markStyle) => {
    setSettings({ markStyle });
    const { user } = openHand();
    expect(document.querySelector('.chip__icon, .result__icon')).toBeNull();
    await user.type(points(), '81');
    expect(document.querySelector('.result__icon')).toBeNull();
    expect(title()).toBe('Висяк · Мы зависнет 81');
  });
});

describe('«За слово — номером игры» (настройка)', () => {
  it('по умолчанию — терцы, полтины и белла по отдельности; сетки игр нет', () => {
    openHand();
    expect(screen.queryByTestId('game-picker')).toBeNull();
    expect(screen.getAllByRole('button', { name: /^Терц/ }).length).toBeGreaterThan(0);
  });

  it('включено: вместо комбинаций — одна строка «Игра 162 · 182 · 202 …»; «+N» у пар не показываем; слово — играющим', async () => {
    setSettings({ wordInput: 'game' });
    const { user, saved } = openHand();
    expect(screen.queryAllByRole('button', { name: /^Терц/ })).toHaveLength(0);
    expect(screen.queryByRole('group', { name: 'Слово у' })).toBeNull();
    const games = within(screen.getByRole('group', { name: 'Игра' }));
    // Частые — сегментами, остальные — за «•••».
    expect(games.getAllByRole('button').map((b) => b.textContent)).toEqual(['162', '182', '202', '212', '232', '•••']);
    expect(isOn(games.getByRole('button', { name: '162' }))).toBe(true);
    await user.click(games.getByRole('button', { name: '212' }));
    expect(screen.getByText('Игра 212')).toBeTruthy();
    await user.type(points('Мы'), '112');
    // Номером игры — у кого слово, не знаем: под счётом «ещё N», а не «за слово».
    expect([...document.querySelectorAll('.hand-top__sub')].every((e) => e.textContent!.startsWith('ещё'))).toBe(true);
    await user.click(saveButton());
    // Играли «Мы», 112 вмещают 50 за слово — полтина у них; у «Вы» 100.
    expect(saved()[0]).toMatchObject({ playing: 'A', combos: { A: ['fifty'], B: [] }, bella: null, cardsA: 62 });
    // Комбинации подобраны — помечаем: в записке, статистике и ачивках их не считаем.
    expect(saved()[0]!.wordGame).toBe(true);
  });

  it('номером игры у обеих пар — от 0 до самой игры; итог играющих меньше слова — слово у соперников', async () => {
    setSettings({ wordInput: 'game' });
    const { user, saved } = openHand();
    // Редкая игра — за «•••»: раскрыли, выбрали, на месте «•••» — её число.
    await user.click(button('Другие игры'));
    await user.click(within(screen.getByRole('group', { name: 'Другие игры' })).getByRole('button', { name: '262' }));
    expect(button('Игра 262, другие игры').textContent).toBe('262');
    expect(screen.queryByRole('group', { name: 'Другие игры' })).toBeNull();
    // Новая сдача открыта на «Вы» (не играли): можно до 262.
    await user.type(points('Вы'), '263');
    expect(points('Вы').value).toBe('26');
    expect(screen.getByText('Больше 262 не бывает — игра 262')).toBeTruthy();
    await user.clear(points('Вы'));
    await user.type(points('Вы'), '200');
    await user.click(saveButton());
    // У «Мы» 62 — 100 за слово им не влезает: оно у «Вы» (сотня в клаборе выключена — две полтины).
    expect(saved()[0]).toMatchObject({ combos: { A: [], B: ['fifty', 'fifty'] } });
  });

  it('лыжа: слово целиком у соперников пары с лыжей — им вся игра', async () => {
    setSettings({ wordInput: 'game' });
    const { user, saved } = openHand();
    await user.click(button('Вы'));
    await user.click(screen.getByRole('group', { name: 'Игра' }).querySelector('button:nth-child(5)')!);
    await user.click(button('Лыжа'));
    await user.click(button('Лыжа у Мы'));
    await user.click(saveButton());
    expect(saved()[0]).toMatchObject({ playing: 'B', ski: 'B', combos: { A: ['fifty', 'terz'], B: [] }, wordGame: true });
  });

  it('игра 162 (без слова) — сдача обычная, без пометки «номером игры»', async () => {
    setSettings({ wordInput: 'game' });
    const { user, saved } = openHand();
    await user.type(points('Вы'), '60');
    await user.click(saveButton());
    expect(saved()[0]!.wordGame).toBeUndefined();
  });

});

describe('счёт партии вверху (вместо шапки «Кто играл»)', () => {
  const nums = () => [...document.querySelectorAll('.hand-top__num')].map((n) => n.textContent).join(' : ');

  it('пока сдача не введена — счёт сейчас; ввели — каким станет; у играющих — обводка и плашка итога', async () => {
    const { user } = openHand(klabor, [hands.made({ cardsA: 100 })]);
    expect(nums()).toBe('100 : 62');
    expect(top('Мы').textContent).toContain('за слово —');
    await user.click(top('Мы'));
    expect(top('Мы').className).toContain('hand-top__team--on');
    await user.type(points('Вы'), '60');
    expect(nums()).toBe('202 : 122');
    expect(top('Мы').querySelector('.outcome-chip--made')!.textContent).toBe('сыграли');
    expect(document.querySelector('.result')!.className).toContain('sr-only');
  });

  it('правка сдачи — счёт с исправленной сдачей', () => {
    openEdit([hands.made({ cardsA: 100 }), hands.made({ cardsA: 120 })], 2);
    expect(nums()).toBe('220 : 104');
  });
});
