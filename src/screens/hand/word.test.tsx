import { defaultSettings } from '../../store/appSettings';
import { beforeEach, describe, expect, it } from 'vitest';
import { klabor, rulesWith } from '../../test/builders';
import { setSettings } from '../../test/store';
import { button, isOn, screen, within } from '../../test/ui';
import { openHand, points, title, line, hint, saveButton, top, word, chip, freshHand } from './handTest';

beforeEach(freshHand);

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
  it('у нового игрока — номером игры; «Комбинациями» — терцы, полтины и белла по отдельности, сетки игр нет', () => {
    expect(defaultSettings().wordInput).toBe('game');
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
