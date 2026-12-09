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

const points = (team = 'Мы') => screen.getByLabelText(`Очки команды ${team}`) as HTMLInputElement;
const result = () => document.querySelector('.result')!.textContent!;
const hint = () => document.querySelector('.form-hint')!.textContent!;
const saveButton = () => (queryButton('Записать') ?? button('Сохранить')) as HTMLButtonElement;
/** Чипы «за слово» команды. */
const word = (team: string) => within(screen.getByText(team, { selector: '.combo-team__head b' }).closest('.combo-team') as HTMLElement);
const chip = (name: string | RegExp) => button(name) as HTMLButtonElement;
/** Карточки «Очки за сдачу» только для чтения (бэйт, лыжа): кто сколько получит. */
const readOnlyPoints = () => ({
  Мы: screen.getByLabelText('Мы получат').querySelector('.entry-card__value')!.textContent,
  Вы: screen.getByLabelText('Вы получат').querySelector('.entry-card__value')!.textContent,
});

describe('обычная сдача', () => {
  it('пока очки не введены — записать нельзя', () => {
    openHand();
    expect(screen.getByText('Сдача 1')).toBeTruthy();
    expect(screen.getByText('Игра 162')).toBeTruthy();
    expect(saveButton().disabled).toBe(true);
    expect(result()).toBe('Введите очки — результат сдачи появится здесь');
    expect(hint()).toBe('Игра 162: от 0 до 162');
    expect(points().placeholder).toBe('0–162');
  });

  it('сыграли: вторая команда считается сама, сдача записывается', async () => {
    const { user, matchId, saved } = openHand();
    await user.type(points(), '100');
    expect(button('Вводить очки команды Вы').textContent).toContain('62');
    expect(result()).toContain('Мы сыграли');
    expect(result()).toContain('Запишется 100 : 62');
    expect(result()).toContain('счёт станет 100 : 62');
    await user.click(saveButton());
    expect(saved()).toEqual([{ playing: 'A', cardsA: 100, combos: { A: [], B: [] }, bella: null, ski: null, forcedBait: undefined, closing: null, penalty: null }]);
    expect(currentScreen()).toEqual({ name: 'scoresheet', matchId });
  });

  it.each([
    { typed: '50', text: ['Бэйт у Мы', '162 уходят Вы', 'Запишется 0 (50) : 162', 'Б1 из 3', 'на 3-м −100'] },
    { typed: '81', text: ['Висяк', 'Вы запишут 81', 'у Мы зависнет 81'] },
    { typed: '162', text: ['Мы сыграли', 'Запишется 162 : 0'] },
    { typed: '0', text: ['Бэйт у Мы', 'Запишется 0 (0) : 162'] },
  ])('ввели $typed → $text.0', async ({ typed, text }) => {
    const { user } = openHand();
    await user.type(points(), typed);
    for (const t of text) expect(result()).toContain(t);
    expect(saveButton().disabled).toBe(false);
  });

  it('третий бэйт: предупреждение о штрафе из правил', async () => {
    const { user } = openHand(rulesWith({ baitPenalty: 150 }), [hands.bait(), hands.bait()]);
    await user.type(points(), '50');
    expect(result()).toContain('Б3, штраф −150');
    expect(result()).toContain('счёт станет -150 : 486');
  });

  it('штраф уже со второго бэйта, если так в правилах', async () => {
    const { user } = openHand(rulesWith({ baitPenaltyFrom: 2 }), [hands.bait()]);
    // Вторую сдачу сдают «Вы» — по умолчанию играют они; нам нужен второй бэйт у «Мы».
    await user.click(group('Кто играл').getByRole('button', { name: 'Мы' }));
    await user.type(points(), '50');
    expect(result()).toContain('Б2, штраф −100');
  });

  it('играли «Вы»: ввод переходит к ним, исход считается от них', async () => {
    const { user, saved } = openHand();
    await user.click(group('Кто играл').getByRole('button', { name: 'Вы' }));
    await user.type(points('Вы'), '100');
    expect(result()).toContain('Вы сыграли');
    expect(result()).toContain('Запишется 62 : 100');
    await user.click(saveButton());
    expect(saved()[0]).toMatchObject({ playing: 'B', cardsA: 62 });
  });

  it('можно вводить очки другой команды: число пересчитывается', async () => {
    const { user, saved } = openHand();
    await user.type(points(), '100');
    await user.click(button('Вводить очки команды Вы'));
    expect(points('Вы').value).toBe('62');
    await user.clear(points('Вы'));
    await user.type(points('Вы'), '90');
    expect(result()).toContain('Бэйт у Мы');
    await user.click(saveButton());
    expect(saved()[0]).toMatchObject({ playing: 'A', cardsA: 72 });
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
  const playingNow = () => [...within(screen.getByRole('group', { name: 'Кто играл' })).getAllByRole('button')].filter(isOn).map((b) => b.textContent);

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
    expect(hint()).toBe('Игра 162: от 0 до 162');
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
    expect(hint()).toBe('Игра 202: от 40 до 202');

    await user.type(points(), '30');
    expect(result()).toContain('У Мы не меньше 40 — столько сказали за слово');
    expect(saveButton().disabled).toBe(true);

    await user.clear(points());
    await user.type(points(), '202');
    expect(result()).toContain('Запишется 202 : 0');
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
    expect(result()).toContain('Запишется 100 : 62');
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
    expect(word('Мы').getByRole('button', { name: 'Терц: 2, добавить ещё' }).textContent).toBe('Терц ×2 · 40');
    expect(word('Мы').getByText('+40')).toBeTruthy();
    expect(screen.getByText('Игра 202')).toBeTruthy();

    await user.click(word('Мы').getByRole('button', { name: 'Убрать: Терц' }));
    expect(word('Мы').getByRole('button', { name: 'Терц: 1, добавить ещё' }).textContent).toBe('Терц · 20');
    await user.click(word('Мы').getByRole('button', { name: 'Убрать: Терц' }));
    expect(word('Мы').getByText('ничего')).toBeTruthy();
    expect(screen.getByText('Игра 162')).toBeTruthy();
  });

  it('комбинации только одной команде: у соперников чипы блёклые и объясняют почему', async () => {
    const { user } = openHand();
    await user.click(word('Мы').getByRole('button', { name: 'Полтина 50' }));
    const blocked = word('Вы').getByRole('button', { name: 'Терц 20' });
    expect(blocked.className).toContain('chip--dimmed');
    await user.click(blocked);
    expect(hint()).toBe('Комбинации уже записаны соперникам');
    expect(word('Вы').getByText('ничего')).toBeTruthy();
    // Белла — отдельно: её можно записать соперникам.
    await user.click(word('Вы').getByRole('button', { name: 'Белла 20' }));
    expect(word('Вы').getByText('+20')).toBeTruthy();
    expect(screen.getByText('Игра 232')).toBeTruthy();
  });

  it('не больше 4 комбинаций у команды', async () => {
    const { user } = openHand();
    await user.click(word('Мы').getByRole('button', { name: 'Терц 20' }));
    for (let i = 1; i < 4; i++) await user.click(word('Мы').getByRole('button', { name: `Терц: ${i}, добавить ещё` }));
    expect(word('Мы').getByRole('button', { name: 'Полтина 50' }).className).toContain('chip--dimmed');
    await user.click(word('Мы').getByRole('button', { name: 'Терц: 4, добавить ещё' }));
    expect(hint()).toBe('Не больше 4 комбинаций у команды');
    expect(word('Мы').getByText('+80')).toBeTruthy();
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
    expect(result()).toContain('Запишется 170 : 82');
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
    const { user, saved } = openHand(rulesWith({ penaltyWithScore: true }));
    await user.click(chip('Штраф'));
    await user.click(group('Что со сдачей').getByRole('button', { name: 'Записать сдачу' }));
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

  it('предпросмотр «счёт станет» учитывает начало', async () => {
    const { user } = openWithStart({ A: 500, B: 300 });
    await user.type(points(), '100');
    expect(result()).toContain('Запишется 100 : 62');
    expect(result()).toContain('счёт станет 600 : 362');
  });

  it('предпросмотр показывает, сколько надо до победы после сдачи', async () => {
    const { user } = openWithStart({ A: 500, B: 300 });
    await user.type(points(), '100');
    expect(result()).toContain('счёт станет 600 : 362 · до победы 401 : 639');
  });

  it('900 : 400 и сдача на 120 — победа: партия завершается, открываются итоги', async () => {
    const { user, matchId } = openWithStart({ A: 900, B: 400 });
    await user.type(points(), '120');
    expect(result()).toContain('счёт станет 1020 : 442');
    // Сдача приносит победу — «до победы» уже не пишем.
    expect(result()).not.toContain('до победы');
    await user.click(saveButton());
    expect(matchById(matchId).finishedAt).not.toBeNull();
    expect(currentScreen()).toEqual({ name: 'end', matchId });
    expect(screen.getByText('Победа «Мы»')).toBeTruthy();
  });

  it('«Партия!»: недостача считается от счёта с началом', async () => {
    const { user } = openWithStart({ A: 950, B: 0 });
    await user.click(chip('Партия!'));
    await user.type(points(), '50');
    expect(result()).toBe('Не хватает 1 до 1001 — «Партия!» не засчитается');
    await user.type(points(), '1'); // 501 не бывает — остаётся 50
    await user.clear(points());
    await user.type(points(), '51');
    expect(result()).toContain('Партия! Закрыли Мы');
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

  it('«Партия!» с достаточным счётом тоже завершает', async () => {
    const { user, matchId } = openHand(rulesWith({ target: 301 }), almost);
    await user.click(chip('Партия!'));
    await user.type(points(), '39');
    await user.click(saveButton());
    expect(matchById(matchId).finishedAt).not.toBeNull();
    expect(currentScreen()).toEqual({ name: 'end', matchId });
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
    expect(screen.getByText('Игра 202')).toBeTruthy();
    expect(result()).toContain('Запишется 140 : 62');
    await user.click(word('Мы').getByRole('button', { name: 'Убрать: Терц' }));
    expect(points().value).toBe('120');
    expect(result()).toContain('Запишется 120 : 62');
    await user.click(saveButton());
    expect(saved()[0]).toMatchObject({ cardsA: 100, combos: { A: [], B: [] }, bella: 'A' });
  });

  it('«за слово» соперников введённое число не меняет — растёт только их авто-итог', async () => {
    const { user, saved } = openHand();
    await user.type(points(), '100');
    await user.click(word('Вы').getByRole('button', { name: 'Полтина 50' }));
    await user.click(word('Вы').getByRole('button', { name: 'Белла 20' }));
    expect(points().value).toBe('100');
    expect(button('Вводить очки команды Вы').textContent).toContain('132');
    await user.click(saveButton());
    expect(saved()[0]).toMatchObject({ cardsA: 100 });
  });

  it('вводим за соперников: пересчитывается их число при изменении их «за слово»', async () => {
    const { user, saved } = openHand();
    await user.type(points(), '100');
    await user.click(button('Вводить очки команды Вы'));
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

  it('«Партия!»: итог закрывших тоже пересчитывается', async () => {
    const { user, saved } = openHand(rulesWith({ target: 301 }), [hands.made({ cardsA: 162 }), hands.made()]);
    await user.click(chip('Партия!'));
    await user.type(points(), '39');
    await user.click(word('Мы').getByRole('button', { name: 'Терц 20' }));
    expect(points().value).toBe('59');
    await user.click(saveButton());
    expect(saved()[2]).toMatchObject({ closing: { team: 'A', cards: 39 } });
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
    expect(screen.getByText('Игра 362')).toBeTruthy();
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
    expect(screen.getByText('Очки можно не считать: Вы получат всю игру — 182.')).toBeTruthy();
    expect(result()).toContain('Запишется 0 : 182');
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
    expect(screen.getByText('Игра 162')).toBeTruthy();
    expect(readOnlyPoints()).toEqual({ Мы: '0', Вы: '162' });
    expect(result()).toContain('Бэйт у Мы');
    expect(result()).toContain('штраф Мы −100');
    expect(result()).toContain('счёт станет -100 : 162');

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
    expect(result()).not.toContain('штраф');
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
    expect(result()).toContain('Запишется 162 : 0');
  });
});

describe('режим «Лыжа»', () => {
  it('переключается по кругу: нет → Мы → Вы → нет; очки не вводятся', async () => {
    const { user, saved } = openHand();
    await user.click(chip('Лыжа'));
    expect(chip('Лыжа у Мы')).toBeTruthy();
    expect(screen.queryByLabelText('Очки команды Мы')).toBeNull();
    expect(readOnlyPoints()).toEqual({ Мы: '0', Вы: '162' });
    expect(result()).toContain('Бэйт у Мы');
    await user.click(chip('Лыжа у Мы'));
    expect(result()).toContain('Мы сыграли');
    expect(result()).toContain('штраф Вы −100');
    expect(result()).toContain('счёт станет 162 : -100');
    await user.click(saveButton());
    expect(saved()[0]).toMatchObject({ ski: 'B', cardsA: 0 });
  });

  it('штраф за лыжу — из правил', async () => {
    const { user } = openHand(rulesWith({ skiPenalty: 50 }));
    await user.click(chip('Лыжа'));
    await user.click(chip('Лыжа у Мы'));
    expect(result()).toContain('штраф Вы −50');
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
    expect(screen.getByText('Сдача не записывается — пересдача.')).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Что со сдачей' })).toBeNull();
    expect(screen.queryByLabelText('Очки команды Мы')).toBeNull();

    await user.click(group('Кому штраф').getByRole('button', { name: 'Штраф Вы' }));
    await user.click(group('Размер штрафа').getByRole('button', { name: 'Больше' }));
    expect(result()).toContain('Штраф Вы −200');
    expect(result()).toContain('сдача не записывается, пересдача');
    await user.click(saveButton());
    expect(saved()[0]).toMatchObject({ penalty: { team: 'B', points: 200, withScore: false } });
  });

  it('штраф-пересдача: лыжа не действует и не нажимается — штраф за лыжу не снимается', async () => {
    const { user, saved } = openHand();
    await user.click(chip('Лыжа'));
    await user.click(chip('Лыжа у Мы')); // лыжа у Вы
    await user.click(chip('Штраф'));
    expect(chip('Лыжа').disabled).toBe(true);
    expect(isOn(chip('Лыжа'))).toBe(false);
    expect(result()).toContain('Штраф Мы −100');
    expect(result()).not.toContain('Вы −100');
    expect(result()).toContain('счёт станет -100 : 0');
    await user.click(saveButton());
    expect(saved()[0]).toMatchObject({ ski: null, penalty: { team: 'A', points: 100, withScore: false } });
  });

  it('«штраф + записать сдачу»: лыжа снова доступна и считается', async () => {
    const { user, saved } = openHand(rulesWith({ penaltyWithScore: true }));
    await user.click(chip('Штраф'));
    expect(chip('Лыжа').disabled).toBe(true);
    await user.click(group('Что со сдачей').getByRole('button', { name: 'Записать сдачу' }));
    expect(chip('Лыжа').disabled).toBe(false);
    await user.click(chip('Лыжа'));
    await user.click(chip('Лыжа у Мы'));
    expect(result()).toContain('штраф Мы −100');
    expect(result()).toContain('штраф Вы −100');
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

  it('правило «можно записать и сдачу»: появляется выбор, сдача считается как обычно плюс штраф', async () => {
    const { user, saved } = openHand(rulesWith({ penaltyWithScore: true }));
    await user.click(chip('Штраф'));
    expect(isOn(group('Что со сдачей').getByRole('button', { name: 'Пересдача' }))).toBe(true);
    expect(saveButton().disabled).toBe(false);

    await user.click(group('Что со сдачей').getByRole('button', { name: 'Записать сдачу' }));
    expect(saveButton().disabled).toBe(true);
    await user.type(points(), '100');
    expect(result()).toContain('Запишется 100 : 62');
    expect(result()).toContain('штраф Мы −100');
    expect(result()).toContain('счёт станет 0 : 62');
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

describe('режим «Партия!» (досрочное закрытие)', () => {
  it.each([
    { rules: klabor, shown: true, name: 'по умолчанию разрешено' },
    { rules: rulesWith({ allowClosing: true }), shown: true, name: 'разрешено явно' },
    { rules: rulesWith({ allowClosing: false }), shown: false, name: 'выключено в правилах' },
  ])('$name — кнопка «Партия!» $shown', ({ rules, shown }) => {
    openHand(rules);
    expect(queryButton('Партия!') !== null).toBe(shown);
  });

  it('не хватает до цели — записать нельзя, видно сколько не хватает', async () => {
    const { user } = openHand(klabor, [hands.made()]);
    await user.click(chip('Партия!'));
    expect(screen.getByText('Вы · за сдачу')).toBeTruthy();
    expect(chip('Лыжа').disabled).toBe(true);
    await user.type(points(), '60');
    expect(result()).toBe('Не хватает 841 до 1001 — «Партия!» не засчитается');
    expect(saveButton().disabled).toBe(true);
  });

  it('хватает — закрывшим их очки вместе с «за слово», соперникам 0', async () => {
    const { user, saved } = openHand(rulesWith({ target: 301 }), [hands.made({ cardsA: 162 }), hands.made()]);
    await user.click(word('Мы').getByRole('button', { name: 'Терц 20' }));
    await user.click(chip('Партия!'));
    await user.type(points(), '39');
    expect(result()).toContain('Партия! Закрыли Мы');
    expect(result()).toContain('Запишется 39 : 0');
    expect(result()).toContain('счёт станет 301 : 62');
    await user.click(saveButton());
    expect(saved()[2]).toMatchObject({ closing: { team: 'A', cards: 19 }, cardsA: 0, forcedBait: undefined, penalty: null });
  });

  it('закрыть могут и не игравшие: ввод переходит к закрывшим и очищается', async () => {
    const { user, saved } = openHand(rulesWith({ target: 301 }), [hands.made({ playing: 'B', cardsA: 0 }), hands.made({ playing: 'B', cardsA: 62 })]);
    await user.click(chip('Партия!'));
    await user.type(points(), '5');
    await user.click(group('Кто закрыл партию').getByRole('button', { name: 'Закрыли Вы' }));
    expect(points('Вы').value).toBe('');
    await user.type(points('Вы'), '40');
    expect(result()).toContain('Партия! Закрыли Вы');
    await user.click(saveButton());
    expect(saved()[2]).toMatchObject({ playing: 'A', closing: { team: 'B', cards: 40 } });
  });

  it('в режиме «Партия!» лыжа, отмеченная раньше, не действует', async () => {
    const { user } = openHand();
    await user.click(chip('Лыжа'));
    await user.click(chip('Партия!'));
    expect(chip('Лыжа').disabled).toBe(true);
    expect(points()).toBeTruthy();
  });

  it('выход из режима очищает очки', async () => {
    const { user } = openHand();
    await user.click(chip('Партия!'));
    await user.type(points(), '60');
    await user.click(chip('Партия!'));
    expect(points().value).toBe('');
    expect(saveButton().disabled).toBe(true);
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
    await user.click(chip('Партия!'));
    expect(active()).toEqual(['Партия!']);
    await user.click(chip('Партия!'));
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
    expect(result()).toContain('счёт станет 220 : 144');
    await user.click(button('Сохранить'));
    expect(saved().map((h) => h.cardsA)).toEqual([100, 100, 100]);
    expect(saved()).toHaveLength(3);
  });

  it.each([
    { name: 'бэйт кнопкой', hand: hands.forcedBait(), on: /^Бэйт у Мы/ },
    { name: 'штраф', hand: hands.penalty(), on: 'Штраф' },
    { name: 'партия!', hand: { closing: { team: 'A' as const, cards: 40 } }, on: 'Партия!' },
    { name: 'лыжа', hand: hands.ski(), on: 'Лыжа у Вы' },
  ])('режим сдачи восстанавливается: $name', ({ hand, on }) => {
    openEdit([hand], 1);
    expect(isOn(chip(on))).toBe(true);
  });

  it('«Партия!» при исправлении показывает итог закрывших', () => {
    openEdit([{ closing: { team: 'A', cards: 40 }, combos: { A: ['terz'], B: [] } }], 1);
    expect(points().value).toBe('60');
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
    expect(screen.getByText('Игра 182')).toBeTruthy();
    expect(result()).toContain('Мы сыграли');
    expect(result()).toContain('Запишется 112 : 70');
    expect(screen.getByText(/Понял:/).textContent).toContain('играли Мы');
    await user.click(saveButton());
    expect(saved()[0]).toMatchObject({ playing: 'A', combos: { A: ['terz'], B: [] } });
  });

  it('«вы пятьдесят шесть бэйт» — бэйт у Вы', async () => {
    setSettings({ voiceInput: true });
    const { user } = openHand();
    await sayHand(user, 'вы пятьдесят шесть бэйт');
    expect(result()).toContain('Бэйт у Вы');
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
