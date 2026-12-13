import { beforeEach, describe, expect, it, vi } from 'vitest';
import { APP_LINK } from '../links';
import type { HandInput } from '../domain/types';
import { useStore } from '../store';
import { DEFAULT_STAKE } from '../domain/stake';
import { hands, input, klabor, rulesWith, stakeByMatch, stakeWith } from '../test/builders';
import { seedMatch } from '../test/store';
import { button, currentScreen, freshApp, group, isOn, matchById, queryButton, renderApp, screen, store, within } from '../test/ui';

// Главная, новая партия, конец партии, история.

beforeEach(freshApp);

const won: Partial<HandInput>[] = [hands.made({ cardsA: 162 }), hands.made({ cardsA: 162 })];
/** Строки партий на главной: «команды счет|буквы аватарок пар|победитель — A/B (золотой ободок), иначе пусто». */
const rows = () =>
  [...document.querySelectorAll('.home-row')].map((r) =>
    [
      r.getAttribute('aria-label'),
      [...r.querySelectorAll('.pair-avas')].map((a) => a.textContent).join(' — '),
      [...r.querySelectorAll('.pair-avas')].map((a, i) => (a.classList.contains('pair-avas--winner') ? 'AB'[i] : '')).join(''),
    ].join('|'),
  );
const confirmDelete = async (user: ReturnType<typeof renderApp>) =>
  user.click(within(screen.getByRole('alertdialog', { name: 'Удалить партию?' })).getByRole('button', { name: 'Удалить' }));

describe('Главная', () => {
  it('первый запуск: подсказка, главная «+ Новая партия» и ссылка на справку; пустых списков нет', async () => {
    const user = renderApp();
    expect(screen.getByText(/^Начните партию и записывайте сдачи/)).toBeTruthy();
    expect(screen.queryByText('Текущая партия')).toBeNull();
    expect(screen.queryByText('Недавние партии')).toBeNull();
    expect(queryButton('Все')).toBeNull();
    expect(button('+ Новая партия').className).toBe('btn');
    await user.click(button('+ Новая партия'));
    expect(currentScreen()).toEqual({ name: 'newMatch' });
    expect(store().draft).not.toBeNull();
  });

  it('первый запуск: «Как вести записку» открывает справку; когда партии есть — подсказки и ссылки нет', async () => {
    const user = renderApp();
    await user.click(button('Как вести записку'));
    expect(currentScreen()).toEqual({ name: 'helpHowTo' });
    store().reset({ name: 'home' });

    seedMatch();
    renderApp();
    expect(screen.queryByText(/^Начните партию и записывайте сдачи/)).toBeNull();
    expect(queryButton('Как вести записку')).toBeNull();
  });

  it('текущая партия: команды, счет, правила, «до победы», очередь сдачи и бэйты; «Продолжить» открывает записку', async () => {
    const matchId = seedMatch({ rules: rulesWith({ target: 501 }), hands: [hands.made(), hands.bait()] });
    const user = renderApp();
    expect(screen.getByText('Идет · сдача 3 · сдают Мы')).toBeTruthy();
    expect([...document.querySelectorAll('.home-current__name')].map((n) => n.textContent)).toEqual(['Мы', 'Вы']);
    expect([...document.querySelectorAll('.big-score')].map((n) => n.textContent)).toEqual(['100', '224']);
    expect(screen.getByText('еще 401')).toBeTruthy();
    expect(screen.getByText('еще 277')).toBeTruthy();
    // Когда партия уже идет, «Новая партия» — второстепенная кнопка.
    expect(button('+ Новая партия').className).toBe('btn');
    // Недавних еще нет — пустого блока тоже.
    expect(screen.queryByText('Недавние партии')).toBeNull();
    await user.click(button('Продолжить'));
    expect(currentScreen()).toEqual({ name: 'scoresheet', matchId });
  });

  it('партия с победителем просит ее завершить, «до победы» уже не пишем', () => {
    seedMatch({ rules: rulesWith({ target: 301 }), hands: won });
    renderApp();
    expect(screen.getByText('Победа «Мы» — осталось завершить партию')).toBeTruthy();
    expect(screen.queryByText(/^еще \d/)).toBeNull();
  });

  it('удаление текущей партии — одним значком-корзиной на карточке (без «⋯»), через окно подтверждения', async () => {
    const matchId = seedMatch({ hands: [hands.made()] });
    const user = renderApp();
    // Одно действие — один значок: меню «⋯» на карточке нет.
    expect(queryButton('Еще')).toBeNull();
    const del = button('Удалить партию');
    expect(del.className).toContain('danger');
    await user.click(del);
    const dialog = screen.getByRole('alertdialog', { name: 'Удалить партию?' });
    expect(dialog.textContent).toContain('Мы 100 : 62 Вы. Это нельзя отменить.');
    await user.click(within(dialog).getByRole('button', { name: 'Отмена' }));
    expect(matchById(matchId)).toBeTruthy();

    await user.click(button('Удалить партию'));
    await confirmDelete(user);
    expect(store().matches).toEqual([]);
    expect(currentScreen()).toEqual({ name: 'home' });
    expect(screen.queryByText('Текущая партия')).toBeNull();
  });

  it('несколько незаконченных: свежая — карточкой, остальные — строками без кнопок удаления; строка открывает записку', async () => {
    const older = seedMatch({ names: { A: 'Одесса', B: 'Киев' }, hands: [hands.made()] });
    seedMatch({ hands: [hands.bait()] });
    const user = renderApp();
    expect(screen.getByText('На паузе')).toBeTruthy();
    expect(rows()).toEqual(['Одесса — Киев 100 : 62|О — К|']);
    expect(screen.getAllByRole('button', { name: 'Удалить партию' })).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: /^Одесса — Киев/ }));
    expect(currentScreen()).toEqual({ name: 'scoresheet', matchId: older });
  });

  it('удалили текущую корзиной на карточке — следующая незаконченная становится текущей', async () => {
    const older = seedMatch({ names: { A: 'Одесса', B: 'Киев' }, hands: [hands.made()] });
    const newer = seedMatch({ hands: [hands.bait()] });
    const user = renderApp();
    await user.click(button('Удалить партию'));
    await confirmDelete(user);
    expect(matchById(newer)).toBeUndefined();
    expect(store().matches.map((m) => m.id)).toEqual([older]);
    expect(screen.queryByText('На паузе')).toBeNull();
    expect([...document.querySelectorAll('.home-current__name')].map((n) => n.textContent)).toEqual(['Одесса', 'Киев']);
  });

  describe('какая партия «текущая»', () => {
    /** Партия с заданными временами: создана, сдачи, завершена. */
    const timed = (name: string, createdAt: number, handTimes: number[], finishedAt: number | null = null) => {
      const id = seedMatch({ names: { A: name, B: 'Вы' }, hands: handTimes.map(() => hands.made()) });
      useStore.setState((s) => ({
        matches: s.matches.map((m) => (m.id === id ? { ...m, createdAt, finishedAt, hands: m.hands.map((h, i) => ({ ...h, createdAt: handTimes[i]! })) } : m)),
      }));
      return id;
    };
    const current = () => document.querySelector('.big-score')?.closest('.card')?.textContent ?? null;
    const others = () => [...document.querySelectorAll('.home-row')].map((r) => r.getAttribute('aria-label')!);

    it('та, с которой работали последней: по времени последней сдачи, а не создания', () => {
      timed('Старая', 100, [150, 900]);
      timed('Новая', 500, [600]);
      renderApp();
      expect(current()).toContain('Старая');
      expect(others()).toHaveLength(1);
      expect(others()[0]).toContain('Новая — Вы');
    });

    it('без сдач — по времени создания', () => {
      timed('Первая', 100, []);
      timed('Вторая', 200, []);
      renderApp();
      expect(current()).toContain('Вторая');
    });

    it('последней завершили другую партию — большой карточки нет, незаконченные ждут в «На паузе»', () => {
      timed('Отложенная', 100, [200]);
      timed('Доигранная', 300, [400], 500);
      renderApp();
      expect(current()).toBeNull();
      expect(screen.queryByText('Текущая партия')).toBeNull();
      expect(screen.getByText('На паузе')).toBeTruthy();
      expect(others().some((r) => r.includes('Отложенная — Вы'))).toBe(true);
      // Раз текущей нет — «Новая партия» снова главная кнопка.
      expect(button('+ Новая партия').className).toBe('btn');
    });

    it('в отложенной записали сдачу — она снова текущая', () => {
      const id = timed('Отложенная', 100, [200]);
      timed('Доигранная', 300, [400], 500);
      store().addHand(id, input()); // createdAt = сейчас
      renderApp();
      expect(current()).toContain('Отложенная');
      expect(screen.queryByText('На паузе')).toBeNull();
    });
  });

  it('недавние: до трех законченных партий — команды, дата с итогом и счет; «Все» открывает историю', async () => {
    for (let i = 0; i < 4; i++) seedMatch({ rules: rulesWith({ target: 301 }), hands: won, finished: true });
    const user = renderApp();
    expect(rows()).toEqual(Array(3).fill('Мы — Вы 324 : 0|М — В|A'));
    // Слева — дата, как в истории.
    expect(document.querySelectorAll('.home-recent .match-card__date')).toHaveLength(3);
    await user.click(button('Все'));
    expect(currentScreen()).toEqual({ name: 'history' });
  });

  it('недавние: пара из игроков — две аватарки с первыми буквами, пара с названием — одна', () => {
    const id = seedMatch({ names: { A: 'Пет·Вал', B: 'Мастера деберца' }, rules: rulesWith({ target: 301 }), hands: won, finished: true });
    useStore.setState((s) => ({
      matches: s.matches.map((m) => (m.id === id ? { ...m, teams: { A: { ...m.teams.A, players: ['Петрович', 'Валик'] }, B: m.teams.B } } : m)),
    }));
    renderApp();
    expect(rows()[0]).toMatch(/\|ПВ — М\|A$/);
  });

  it('недавние: партия без победителя и победа второй пары; строка открывает итоги законченной партии', async () => {
    seedMatch({ names: { A: 'Одесса', B: 'Киев' }, rules: rulesWith({ target: 301 }), hands: [hands.made({ playing: 'B', cardsA: 0 }), hands.made({ playing: 'B', cardsA: 0 })], finished: true });
    const early = seedMatch({ hands: [hands.made()], finished: true });
    const user = renderApp();
    expect(rows()[0]).toBe('Мы — Вы 100 : 62|М — В|');
    expect(rows()[1]).toMatch(/^Одесса — Киев .*\|О — К\|B$/);
    await user.click(screen.getByRole('button', { name: /^Мы — Вы/ }));
    expect(currentScreen()).toEqual({ name: 'end', matchId: early });
    // «Закрыть» на итогах — обратно на главную.
    await user.click(button('Закрыть'));
    expect(currentScreen()).toEqual({ name: 'home' });
  });

  it('вверху главной — «Круговая», «Поделиться приложением» и «Настройки» одной капсулой', async () => {
    const user = renderApp();
    const bar = within(screen.getByRole('group', { name: 'Действия' }));
    expect(bar.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Круговая', 'Поделиться приложением', 'Настройки']);
    await user.click(button('Настройки'));
    expect(currentScreen()).toEqual({ name: 'settings' });
  });

  it('«Поделиться приложением» в браузере — системное «Поделиться» с текстом и ссылкой на приложение', async () => {
    const share = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'share', { value: share, configurable: true });
    try {
      const user = renderApp();
      await user.click(button('Поделиться приложением'));
      expect(share).toHaveBeenCalledTimes(1);
      expect((share.mock.calls[0] as unknown as [{ text: string }])[0].text).toContain(APP_LINK);
    } finally {
      delete (navigator as { share?: unknown }).share;
    }
  });
});

describe('Новая партия', () => {
  const open = () => {
    store().startDraft();
    return renderApp({ name: 'newMatch' });
  };
  const created = () => store().matches[0]!;

  it('порядок блоков: команды → Играем до → Правила → Первыми сдают → Начальный счет → Расчет', () => {
    open();
    const order = ['Играем до', 'Правила', 'Первыми сдают', 'Начальный счет', 'Расчет'].map((text) => screen.getAllByText(text)[0]!);
    for (let i = 1; i < order.length; i++) {
      expect(order[i - 1]!.compareDocumentPosition(order[i]!) & Node.DOCUMENT_POSITION_FOLLOWING, `${i}`).toBeTruthy();
    }
    expect(screen.getAllByLabelText(/^Команда/)[0]!.compareDocumentPosition(order[0]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('по умолчанию: «Мы» против «Вы», правила по умолчанию, сдают первые', async () => {
    const user = open();
    expect(button('Изменить правила').textContent).toContain('Клабор');
    expect(button('Изменить правила').textContent).toContain('3-й бэйт −100');
    await user.click(button('Начать партию'));
    expect(created()).toMatchObject({ teams: { A: { name: 'Мы', players: ['', ''] }, B: { name: 'Вы' } }, rules: klabor, firstDealer: 'A', hands: [] });
    expect(currentScreen()).toEqual({ name: 'scoresheet', matchId: created().id });
  });

  it('игроками: 4 имени (пары 1·2 и 3·4) — появляется стол: игрок 1 снизу, нажали на игрока — он сдает первым', async () => {
    const user = open();
    // Пока вписаны не все четверо — стола нет, сдающего выбирают парой.
    await user.type(screen.getByLabelText('Игрок 1'), 'Валентин');
    expect(screen.queryByRole('group', { name: 'Порядок за столом' })).toBeNull();
    expect(screen.getByRole('group', { name: 'Первыми сдают' })).toBeTruthy();
    for (const [i, name] of ['Петя', 'Костя', 'Саша'].entries()) await user.type(screen.getByLabelText(`Игрок ${i + 2}`), name);
    // Названия пар собрались из имен — они подсказкой в полях названий.
    expect((screen.getByLabelText('Команда 1') as HTMLInputElement).placeholder).toBe('Вал·Петя');
    // «Первыми сдают» нет — кто сдает, выбирают на столе; игрок 1 (кто записывает) — снизу.
    expect(screen.queryByRole('group', { name: 'Первыми сдают' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Валентин: сдает первым' }).className).toContain('seating__seat--bottom');
    await user.click(button('Костя: сдает первым'));
    await user.click(button('Начать партию'));
    const m = created();
    expect(m).toMatchObject({
      teams: { A: { name: 'Вал·Петя', players: ['Валентин', 'Петя'] }, B: { name: 'Костя·Саша', players: ['Костя', 'Саша'] } },
      firstDealer: 'B',
      seating: { dealer: 2 },
    });
    // В записке — кто сдает по имени.
    expect(screen.getByTestId('next-deal').textContent).toBe('Сдача 1 · сдает Костя');
  });

  it('имена запоминаются: нажали на поле — выпал список из прошлых партий; выбранного второй раз не предлагают', async () => {
    store().createMatch({ A: { name: 'Вал·Петя', players: ['Валик', 'Петя'] }, B: { name: 'Костя·Саша', players: ['Костя', 'Саша'] } }, klabor, 'A');
    const user = open();
    const names = () => screen.getAllByRole('option').map((o) => o.getAttribute('aria-label'));
    expect(screen.queryByRole('listbox')).toBeNull();
    await user.click(screen.getByLabelText('Игрок 1'));
    expect(names()).toEqual(['Валик', 'Петя', 'Костя', 'Саша']);
    // Выбрали — имя в поле, фокус перешел на следующее пустое место, а выбранного в списке больше нет.
    await user.click(screen.getByRole('option', { name: 'Петя' }));
    expect((screen.getByLabelText('Игрок 1') as HTMLInputElement).value).toBe('Петя');
    expect(document.activeElement).toBe(screen.getByLabelText('Игрок 2'));
    expect(names()).toEqual(['Валик', 'Костя', 'Саша']);
    // Набираем — список сужается по первым буквам; новое имя просто остается в поле.
    await user.keyboard('к');
    expect(names()).toEqual(['Костя']);
    await user.keyboard('оля');
    expect(screen.queryByRole('listbox')).toBeNull();
    await user.click(button('Начать партию'));
    const m = store().matches.find((x) => x.teams.A.players[0] === 'Петя')!;
    expect(m.teams.A).toEqual({ name: 'Петя·коля', players: ['Петя', 'коля'] });
    expect(m.teams.B).toMatchObject({ name: 'Вы', players: ['', ''] });
    expect(m.seating).toBeUndefined();
  });

  it('названия, цель и кто сдает попадают в партию; игроков можно не вписывать', async () => {
    const user = open();
    // Одна карточка: два названия пар и четыре места игроков; переключателя «Команды / Игроки» нет.
    expect(screen.getAllByRole('textbox')).toHaveLength(6);
    expect(screen.queryByRole('group', { name: 'Как вписать' })).toBeNull();
    expect(screen.queryByPlaceholderText(/через запятую/)).toBeNull();
    const [nameA, nameB] = screen.getAllByLabelText(/^Команда/) as HTMLInputElement[];
    await user.clear(nameA!);
    await user.type(nameA!, 'Одесса');
    await user.clear(nameB!);
    await user.click(group('Играем до').getByRole('button', { name: '501' }));
    // Пустое название заменяется на «Вы» — в том числе в выборе сдающего.
    await user.click(group('Первыми сдают').getByRole('button', { name: 'Вы' }));
    await user.click(button('Начать партию'));
    expect(created()).toMatchObject({
      teams: { A: { name: 'Одесса', players: ['', ''] }, B: { name: 'Вы', players: ['', ''] } },
      rules: { ...klabor, target: 501 },
      firstDealer: 'B',
    });
  });

  it('партия с игроками у пары: в записке и итогах — названия пар; в реванше игроки уже вписаны', async () => {
    const id = store().createMatch(
      { A: { name: 'Одесса', players: ['Петя', 'Дима'] }, B: { name: 'Киев', players: ['Аня', 'Оля'] } },
      rulesWith({ target: 301 }),
      'A',
    );
    for (const h of won) store().addHand(id, input(h));
    store().finishMatch(id);
    const user = renderApp({ name: 'scoresheet', matchId: id });
    expect(document.body.textContent).toContain('Одесса');
    expect(document.body.textContent).not.toMatch(/Петя|Дима|Аня|Оля/);
    store().reset({ name: 'end', matchId: id });
    expect(await screen.findByRole('button', { name: 'Реванш' })).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/Петя|Дима|Аня|Оля/);
    await user.click(button('Реванш'));
    expect(store().draft!.players!.names).toEqual(['Петя', 'Дима', 'Аня', 'Оля']);
    expect((screen.getByLabelText('Игрок 3') as HTMLInputElement).value).toBe('Аня');
    await user.click(button('Начать партию'));
    expect(created().teams).toEqual({ A: { name: 'Одесса', players: ['Петя', 'Дима'] }, B: { name: 'Киев', players: ['Аня', 'Оля'] } });
  });

  it.each([301, 501, 1001])('цель %i выбирается кнопкой', async (target) => {
    const user = open();
    await user.click(group('Играем до').getByRole('button', { name: String(target) }));
    expect(isOn(group('Играем до').getByRole('button', { name: String(target) }))).toBe(true);
    await user.click(button('Начать партию'));
    expect(created().rules.target).toBe(target);
  });

  it('своя цель: только цифры, без числа начать нельзя', async () => {
    const user = open();
    await user.click(group('Играем до').getByRole('button', { name: 'Свое' }));
    const field = screen.getByLabelText('Своя цель партии') as HTMLInputElement;
    await user.clear(field);
    expect((button('Начать партию') as HTMLButtonElement).disabled).toBe(true);
    await user.type(field, '7a5-1');
    expect(field.value).toBe('751');
    await user.click(button('Начать партию'));
    expect(created().rules.target).toBe(751);
  });

  describe('начальный счет', () => {
    const startToggle = () => button('Начальный счет');
    const field = (team: string) => screen.getByLabelText(`Начальный счет «${team}»`) as HTMLInputElement;

    it('по умолчанию выключен: полей нет, партия с нуля', async () => {
      const user = open();
      expect(isOn(startToggle())).toBe(false);
      expect(screen.queryByLabelText('Начальный счет «Мы»')).toBeNull();
      await user.click(button('Начать партию'));
      expect(created().start).toBeUndefined();
    });

    it('включили и ввели 900 : 400 — партия начинается с этого счета (только цифры, до 4 знаков)', async () => {
      const user = open();
      await user.click(startToggle());
      await user.type(field('Мы'), '9a0-0');
      await user.type(field('Вы'), '40012');
      expect(field('Мы').value).toBe('900');
      expect(field('Вы').value).toBe('4001');
      await user.clear(field('Вы'));
      await user.type(field('Вы'), '400');
      await user.click(button('Начать партию'));
      expect(created().start).toEqual({ A: 900, B: 400 });
      expect(currentScreen().name).toBe('scoresheet');
      expect([...document.querySelectorAll('.score-card__total')].map((n) => n.textContent)).toEqual(['900', '400']);
      expect(screen.getByText('еще 101')).toBeTruthy();
      expect(document.querySelector('.ledger__row--start')!.textContent).toBe('начало900начало400');
    });

    it('начальный счет не меньше цели — ошибка, «Начать партию» недоступна', async () => {
      const user = open();
      await user.click(startToggle());
      await user.type(field('Мы'), '1001');
      expect(screen.getByRole('alert').textContent).toBe('Начальный счет — меньше 1001');
      expect(field('Мы').getAttribute('aria-invalid')).toBe('true');
      expect((button('Начать партию') as HTMLButtonElement).disabled).toBe(true);
      await user.clear(field('Мы'));
      await user.type(field('Мы'), '1000');
      expect(screen.queryByRole('alert')).toBeNull();
      expect((button('Начать партию') as HTMLButtonElement).disabled).toBe(false);
    });

    it('включили, но оставили 0 : 0 — обычная партия без строки «начало»', async () => {
      const user = open();
      await user.click(startToggle());
      await user.click(button('Начать партию'));
      expect(created().start).toBeUndefined();
      expect(document.querySelector('.ledger__row--start')).toBeNull();
    });

    it('выключили обратно — введенное не применяется', async () => {
      const user = open();
      await user.click(startToggle());
      await user.type(field('Мы'), '500');
      await user.click(startToggle());
      await user.click(button('Начать партию'));
      expect(created().start).toBeUndefined();
    });

    it('подписи полей — по названиям команд', async () => {
      const user = open();
      const [nameA] = screen.getAllByLabelText(/^Команда/) as HTMLInputElement[];
      await user.clear(nameA!);
      await user.type(nameA!, 'Одесса');
      await user.click(startToggle());
      expect(field('Одесса')).toBeTruthy();
    });

    it('главная показывает счет с началом; реванш начинается с нуля', async () => {
      const matchId = seedMatch({ start: { A: 900, B: 400 }, hands: [hands.made({ cardsA: 120 })], finished: true });
      seedMatch({ start: { A: 300, B: 200 }, hands: [hands.made()] });
      const user = renderApp();
      expect([...document.querySelectorAll('.big-score')].map((n) => n.textContent)).toEqual(['400', '262']);
      expect(screen.getByRole('button', { name: /1020 : 442$/ })).toBeTruthy();
      store().startDraft(matchById(matchId));
      await user.click(button('+ Новая партия'));
      expect(store().draft!.start ?? null).toBeNull();
    });
  });

  it('правила меняются на отдельном экране и возвращаются в черновик, имена не теряются', async () => {
    const user = open();
    const [nameA] = screen.getAllByLabelText(/^Команда/) as HTMLInputElement[];
    await user.clear(nameA!);
    await user.type(nameA!, 'Одесса');
    await user.click(button('Изменить правила'));
    expect(currentScreen()).toEqual({ name: 'rules', scope: 'draft' });
    await user.click(group('Пресет правил').getByRole('button', { name: 'Харьков' }));
    await user.click(button('Сохранить'));
    expect(button('Изменить правила').textContent).toContain('Харьков');
    expect(button('Изменить правила').textContent).toContain('лыжа −50');
    expect((screen.getAllByLabelText(/^Команда/)[0] as HTMLInputElement).value).toBe('Одесса');
    await user.click(button('Начать партию'));
    expect(created().rules.skiPenalty).toBe(50);
    // Правила по умолчанию при этом не изменились.
    expect(store().defaultRules).toEqual(klabor);
  });

  describe('расчет (игра на интерес)', () => {
    const stakeToggle = () => button('Расчет');
    const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
    const example = () => screen.queryByTestId('stake-example')?.textContent;
    const pressed = (label: string) => group(label).getAllByRole('button').find(isOn)?.textContent;
    const retype = async (user: ReturnType<typeof open>, el: HTMLInputElement, text: string) => {
      await user.clear(el);
      await user.type(el, text);
    };

    it('по умолчанию выключен и свернут в одну строку: партия без расчета', async () => {
      const user = open();
      expect(isOn(stakeToggle())).toBe(false);
      expect(screen.queryByLabelText('Ставка')).toBeNull();
      expect(screen.queryByRole('group', { name: 'Марс' })).toBeNull();
      expect(example()).toBeUndefined();
      await user.click(button('Начать партию'));
      expect(created().stake).toBeUndefined();
      expect(store().settings.lastStake).toBeUndefined();
      // В записке о расчете ни слова.
      expect(screen.queryByTestId('stake-line')).toBeNull();
    });

    it('включили: 1 грн за 10 очков, марс ×2, пример от цели партии — и партия с этим расчетом', async () => {
      const user = open();
      await user.click(stakeToggle());
      expect(field('Ставка').value).toBe('1');
      expect(pressed('Валюта')).toBe('грн');
      expect(pressed('Способ расчета')).toBe('За очки');
      expect(group('Способ расчета').getAllByRole('button').map((b) => b.textContent)).toEqual(['За очки', 'За партию']);
      expect(pressed('За сколько очков')).toBe('за 10 очков');
      expect(group('За сколько очков').getAllByRole('button').map((b) => b.textContent)).toEqual(['за 1 очко', 'за 10 очков', 'за 100 очков']);
      expect(pressed('Марс')).toBe('марс ×2');
      expect(screen.queryByLabelText('Доплата за марс')).toBeNull();
      expect(example()).toBe('Например: 1001 : 700 → 30 грн · 1001 : 400 → 120 грн (марс ×2)');
      await user.click(group('Играем до').getByRole('button', { name: '301' }));
      expect(example()).toBe('Например: 301 : 210 → 9 грн · 301 : 120 → 36 грн (марс ×2)');
      await user.click(button('Начать партию'));
      expect(created().stake).toEqual(DEFAULT_STAKE);
      expect(screen.getByTestId('stake-line').textContent).toBe('Расчет: 1 грн за 10 очков · марс ×2');
    });

    it('ставка, «за сколько очков», марс «+ сумма» и валюта: пример пересчитывается, все попадает в партию', async () => {
      const user = open();
      await user.click(stakeToggle());
      await retype(user, field('Ставка'), '5a');
      await user.click(group('За сколько очков').getByRole('button', { name: 'за 100 очков' }));
      expect(example()).toBe('Например: 1001 : 700 → 15 грн · 1001 : 400 → 60 грн (марс ×2)');
      await user.click(group('Марс').getByRole('button', { name: 'без марса' }));
      expect(example()).toBe('Например: 1001 : 700 → 15 грн · 1001 : 400 → 30 грн');
      await user.click(group('Марс').getByRole('button', { name: 'марс + сумма' }));
      // Поле доплаты — только для «+ сумма».
      await retype(user, field('Доплата за марс'), '150');
      expect(example()).toBe('Например: 1001 : 700 → 15 грн · 1001 : 400 → 180 грн (марс +150 грн)');
      await user.click(group('Валюта').getByRole('button', { name: '$' }));
      expect(example()).toBe('Например: 1001 : 700 → 15 $ · 1001 : 400 → 180 $ (марс +150 $)');
      await user.click(button('Начать партию'));
      expect(created().stake).toEqual({ amount: 5, perPoints: 100, mars: 'bonus', marsBonus: 150, currency: '$' });
    });

    it('«За партию»: цена партии вместо ставки, пример «Проиграли — …, с марсом — …», партия с этим расчетом', async () => {
      const user = open();
      await user.click(stakeToggle());
      await user.click(group('Способ расчета').getByRole('button', { name: 'За партию' }));
      expect(pressed('Способ расчета')).toBe('За партию');
      // Ставки и «за сколько очков» больше нет — только цена партии, валюта и марс.
      expect(screen.queryByLabelText('Ставка')).toBeNull();
      expect(screen.queryByRole('group', { name: 'За сколько очков' })).toBeNull();
      expect(field('Цена партии').value).toBe('100');
      expect(pressed('Валюта')).toBe('грн');
      expect(pressed('Марс')).toBe('марс ×2');
      expect(example()).toBe('Проиграли — 100 грн, с марсом — 200 грн');
      // От цели партии пример не зависит.
      await user.click(group('Играем до').getByRole('button', { name: '301' }));
      expect(example()).toBe('Проиграли — 100 грн, с марсом — 200 грн');
      await retype(user, field('Цена партии'), '50x');
      expect(example()).toBe('Проиграли — 50 грн, с марсом — 100 грн');
      await user.click(group('Марс').getByRole('button', { name: 'марс + сумма' }));
      await retype(user, field('Доплата за марс'), '30');
      expect(example()).toBe('Проиграли — 50 грн, с марсом — 80 грн');
      await user.click(group('Марс').getByRole('button', { name: 'без марса' }));
      expect(example()).toBe('Проиграли — 50 грн');
      await user.click(button('Начать партию'));
      expect(created().stake).toEqual(stakeWith({ mode: 'match', matchAmount: 50, mars: 'none', marsBonus: 30 }));
      expect(screen.getByTestId('stake-line').textContent).toBe('Расчет: 50 грн за партию · без марса');
    });

    it('переключили способ туда и обратно — ставка за очки и цена партии не теряются', async () => {
      const user = open();
      await user.click(stakeToggle());
      await retype(user, field('Ставка'), '5');
      await user.click(group('Способ расчета').getByRole('button', { name: 'За партию' }));
      await retype(user, field('Цена партии'), '300');
      await user.click(group('Способ расчета').getByRole('button', { name: 'За очки' }));
      expect(field('Ставка').value).toBe('5');
      expect(example()).toBe('Например: 1001 : 700 → 151 грн · 1001 : 400 → 602 грн (марс ×2)');
      await user.click(group('Способ расчета').getByRole('button', { name: 'За партию' }));
      expect(field('Цена партии').value).toBe('300');
    });

    it('цену партии стерли — подсказка, начать нельзя; стертая ставка «за очки» цене партии не мешает', async () => {
      const user = open();
      await user.click(stakeToggle());
      await user.clear(field('Ставка'));
      await user.click(group('Способ расчета').getByRole('button', { name: 'За партию' }));
      expect(screen.queryByRole('alert')).toBeNull();
      expect(button('Начать партию')).toHaveProperty('disabled', false);
      await user.clear(field('Цена партии'));
      expect(screen.getByRole('alert').textContent).toBe('Укажите цену партии — больше нуля');
      expect(example()).toBeUndefined();
      expect(button('Начать партию')).toHaveProperty('disabled', true);
    });

    it('последний способ запоминается: играли «за партию» — при включении снова «за партию» с той же ценой', async () => {
      seedMatch({ stake: stakeByMatch({ matchAmount: 250, mars: 'none' }) });
      const user = open();
      expect(isOn(stakeToggle())).toBe(false);
      await user.click(stakeToggle());
      expect(pressed('Способ расчета')).toBe('За партию');
      expect(field('Цена партии').value).toBe('250');
      expect(example()).toBe('Проиграли — 250 грн');
      await user.click(button('Начать партию'));
      expect(created().stake).toEqual(stakeByMatch({ matchAmount: 250, mars: 'none' }));
    });

    it('«Реванш» после партии «за партию» — тот же способ и цена, уже включены', async () => {
      const stake = stakeByMatch({ matchAmount: 200 });
      const matchId = seedMatch({ rules: rulesWith({ target: 301 }), hands: won, finished: true, stake });
      seedMatch({ stake: stakeWith({ amount: 9 }) });
      const user = renderApp({ name: 'end', matchId });
      await user.click(button('Реванш'));
      expect(isOn(stakeToggle())).toBe(true);
      expect(pressed('Способ расчета')).toBe('За партию');
      expect(field('Цена партии').value).toBe('200');
      await user.click(button('Начать партию'));
      expect(created().stake).toEqual(stake);
    });

    it('ставку стерли — подсказка, «Начать партию» недоступна; выключили расчет — можно начинать', async () => {
      const user = open();
      await user.click(stakeToggle());
      await user.clear(field('Ставка'));
      expect(screen.getByRole('alert').textContent).toBe('Укажите ставку — больше нуля');
      expect(example()).toBeUndefined();
      expect(button('Начать партию')).toHaveProperty('disabled', true);
      await user.click(stakeToggle());
      expect(button('Начать партию')).toHaveProperty('disabled', false);
      await user.click(button('Начать партию'));
      expect(created().stake).toBeUndefined();
    });

    it('последний расчет запоминается: в следующей партии он выключен, а при включении — с прошлыми значениями', async () => {
      seedMatch({ stake: stakeWith({ amount: 2, perPoints: 1, mars: 'bonus', marsBonus: 150 }) });
      const user = open();
      expect(isOn(stakeToggle())).toBe(false);
      await user.click(stakeToggle());
      expect(field('Ставка').value).toBe('2');
      expect(pressed('За сколько очков')).toBe('за 1 очко');
      expect(pressed('Марс')).toBe('марс + сумма');
      expect(field('Доплата за марс').value).toBe('150');
      await user.click(button('Начать партию'));
      expect(created().stake).toEqual(stakeWith({ amount: 2, perPoints: 1, mars: 'bonus', marsBonus: 150 }));
    });

    it('«Реванш» — на тех же условиях: расчет уже включен', async () => {
      const stake = stakeWith({ amount: 5, mars: 'none' });
      const matchId = seedMatch({ rules: rulesWith({ target: 301 }), hands: won, finished: true, stake });
      // После этой партии играли другую, с другим расчетом — реванш берет расчет СВОЕЙ партии.
      seedMatch({ stake: stakeWith({ amount: 9 }) });
      const user = renderApp({ name: 'end', matchId });
      await user.click(button('Реванш'));
      expect(isOn(stakeToggle())).toBe(true);
      expect(field('Ставка').value).toBe('5');
      expect(pressed('Марс')).toBe('без марса');
      await user.click(button('Начать партию'));
      expect(created().stake).toEqual(stake);
      expect(created().id).not.toBe(matchId);
    });
  });

  it('новая партия берет правила по умолчанию из настроек', async () => {
    store().setDefaultRules(rulesWith({ target: 501, hundred: true }));
    const user = open();
    expect(isOn(group('Играем до').getByRole('button', { name: '501' }))).toBe(true);
    await user.click(button('Начать партию'));
    expect(created().rules).toEqual(rulesWith({ target: 501, hundred: true }));
  });
});

describe('Конец партии', () => {
  const openEnd = (over: Parameters<typeof seedMatch>[0] = {}) => {
    const matchId = seedMatch({ rules: rulesWith({ target: 301 }), hands: won, finished: true, ...over });
    return { matchId, user: renderApp({ name: 'end', matchId }) };
  };

  it('победитель, счет и число сдач', () => {
    openEnd({ hands: [hands.bait(), ...won, hands.made()] });
    expect(screen.getByText('Победа «Мы»')).toBeTruthy();
    expect(screen.getByText(/4 сдачи · \d+ мин/)).toBeTruthy();
    expect(screen.getByTestId('end-wreath-total').textContent).toBe('424');
    expect(screen.getByTestId('end-loser').textContent).toMatch(/^-?\d+Вы$/);
    // Заглушки «скоро» больше нет; сама статистика — в EndScreen.test.tsx.
    expect(document.body.textContent).not.toContain('скоро');
  });

  it('без победителя — «Партия завершена»', () => {
    openEnd({ hands: [hands.made()] });
    expect(screen.getByText('Партия завершена')).toBeTruthy();
    // Ачивки — только когда есть победитель.
    expect(screen.queryByRole('group', { name: /^Ачивки/ })).toBeNull();
  });

  it('ачивки: значки у заслужившей пары, у пары без ачивок блока нет', () => {
    // 324 : −200 за две сдачи — «Всухую», «Скорострел» и «Инструктор» у «Мы», у «Вы» ничего.
    openEnd({ hands: [hands.ski(), hands.ski()] });
    const ours = within(screen.getByRole('group', { name: 'Ачивки — Мы' }));
    expect(ours.getAllByRole('button').map((b) => b.textContent)).toEqual(['Всухую', 'Скорострел', 'Инструктор']);
    expect(screen.queryByRole('group', { name: 'Ачивки — Вы' })).toBeNull();
    // Значки — свои SVG, без эмодзи.
    expect(ours.getByRole('button', { name: 'Инструктор' }).querySelector('svg')).toBeTruthy();
  });

  it('ачивки: нажали на значок — видно, за что он; еще раз — скрыли; «Все ачивки» — справка у этой ачивки', async () => {
    const { user } = openEnd({ hands: [hands.ski(), hands.ski()] });
    const description = 'Не раз отправили соперников на лыжу.';
    expect(screen.queryByText(description)).toBeNull();
    await user.click(button('Инструктор'));
    expect(screen.getByText(description)).toBeTruthy();
    expect(isOn(button('Инструктор'))).toBe(true);
    await user.click(button('Всухую'));
    expect(screen.queryByText(description)).toBeNull();
    expect(screen.getByText('Соперники закончили партию на нуле или в минусе.')).toBeTruthy();
    await user.click(button('Всухую'));
    expect(screen.queryByText('Соперники закончили партию на нуле или в минусе.')).toBeNull();
    await user.click(button('Инструктор'));
    await user.click(button('Все ачивки ›'));
    expect(currentScreen()).toEqual({ name: 'helpAchievements', focus: 'skiInstructor' });
  });

  it('ачивки у обеих пар: победителям «Марс», проигравшим — мягкие «Три болта»', () => {
    const theirBait = hands.bait({ playing: 'B', cardsA: 100 });
    openEnd({ rules: klabor, start: { A: 600, B: 600 }, hands: [theirBait, theirBait, theirBait] });
    expect(within(screen.getByRole('group', { name: 'Ачивки — Мы' })).getByRole('button', { name: 'Марс' })).toBeTruthy();
    const bolts = within(screen.getByRole('group', { name: 'Ачивки — Вы' })).getByRole('button', { name: 'Три болта' });
    expect(bolts.className).toContain('ach--soft');
  });

  it('победа без ачивок — значков нет', () => {
    openEnd({ rules: klabor, start: { A: 900, B: 700 }, hands: [hands.made({ cardsA: 162 })] });
    expect(screen.getByText('Победа «Мы»')).toBeTruthy();
    expect(screen.queryByRole('group', { name: /^Ачивки/ })).toBeNull();
  });

  it('«Реванш» — новая партия с теми же командами, правилами и сдающим', async () => {
    const { user } = openEnd({ names: { A: 'Одесса', B: 'Киев' }, firstDealer: 'B' });
    await user.click(button('Реванш'));
    expect(currentScreen()).toEqual({ name: 'newMatch' });
    expect(store().draft).toMatchObject({ names: { A: 'Одесса', B: 'Киев' }, rules: { target: 301 }, firstDealer: 'B' });
    await user.click(button('Начать партию'));
    expect(store().matches).toHaveLength(2);
    expect(store().matches[0]).toMatchObject({ teams: { A: { name: 'Одесса' } }, hands: [], finishedAt: null });
  });

  it('«Посмотреть записку» и «Закрыть»', async () => {
    const { user, matchId } = openEnd();
    await user.click(button('Посмотреть записку'));
    expect(currentScreen()).toEqual({ name: 'scoresheet', matchId });
    await user.click(button('Итоги партии'));
    await user.click(button('Закрыть'));
    expect(currentScreen()).toEqual({ name: 'home' });
  });
});

describe('История', () => {
  const seedHistory = () => ({
    lostByUs: seedMatch({ rules: rulesWith({ target: 301 }), hands: [hands.made({ playing: 'B', cardsA: 0 }), hands.made({ playing: 'B', cardsA: 0 })], finished: true }),
    wonByUs: seedMatch({ rules: rulesWith({ target: 301 }), hands: won, finished: true }),
    running: seedMatch({ hands: [hands.made()] }),
  });
  /** Счет партий в том порядке, как они показаны. */
  const shown = () => [...document.querySelectorAll('.match-card__score')].map((n) => n.textContent!).filter((t) => t.includes(' : '));

  it('пусто — «Партий пока нет»; фильтра и общего счета нет', () => {
    renderApp({ name: 'history' });
    expect(screen.getByText('Партий пока нет')).toBeTruthy();
    expect(document.querySelector('.stat')).toBeNull();
    expect(queryButton(/^Победы/)).toBeNull();
  });

  it('все партии с итогом: «идет» или кубок с победителем (без слова «победа»); без времени, правил и цели в строке', () => {
    seedHistory();
    renderApp({ name: 'history' });
    expect(shown()).toEqual(['100 : 62', '324 : 0', '0 : 324']);
    expect([...document.querySelectorAll('.match-chip')].map((c) => c.textContent)).toEqual(['идет', 'Мы', 'Вы']);
    expect(document.querySelectorAll('.match-chip__cup')).toHaveLength(2);
    expect([...document.querySelectorAll('.match-card__sub')].map((c) => c.textContent)).toEqual(['сдача 2', '2 сдачи', '2 сдачи']);
    expect(document.body.textContent).not.toMatch(/Клабор до|до 301/);
  });

  it('законченная партия открывается из истории на итогах; «Назад» — обратно в историю', async () => {
    const { wonByUs } = seedHistory();
    const user = renderApp({ name: 'history' });
    await user.click(button(/324 : 0/));
    expect(currentScreen()).toEqual({ name: 'end', matchId: wonByUs });
    expect(screen.getByText('Победа «Мы»')).toBeTruthy();
    store().back();
    expect(currentScreen()).toEqual({ name: 'history' });
  });

  it('незаконченная партия открывается из истории, как раньше, — в записке', async () => {
    const { running } = seedHistory();
    const user = renderApp({ name: 'history' });
    await user.click(button(/100 : 62/));
    expect(currentScreen()).toEqual({ name: 'scoresheet', matchId: running });
  });

  it('в истории нет корзин — строка ведет в партию, удалить можно оттуда', () => {
    seedHistory();
    renderApp({ name: 'history' });
    expect(queryButton('Удалить партию')).toBeNull();
  });

});
