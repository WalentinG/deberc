import { defaultSettings } from '../../store/appSettings';
import { beforeEach, describe, expect, it } from 'vitest';
import { hands, klabor, rulesWith } from '../../test/builders';
import { seedMatch, setSettings } from '../../test/store';
import { button, currentScreen, freshApp, group, isOn, matchById, renderApp, screen, within } from '../../test/ui';
import { openHand, renderHand, openEdit, points, title, line, result, hint, saveButton, top, word, chip, freshHand } from './handTest';

beforeEach(freshHand);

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

  it('у нового игрока своя клавиатура включена; выключили — цифровая клавиатура телефона', () => {
    expect(defaultSettings().showKeypad).toBe(true);
    openHand();
    expect(screen.queryByRole('group', { name: 'Цифры' })).toBeNull();
    expect(points().inputMode).toBe('numeric');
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

describe('неизвестная партия', () => {
  it('показывает заглушку, а не падает', () => {
    renderApp({ name: 'hand', matchId: 'нет-такой' });
    expect(screen.getByText('Партия не найдена')).toBeTruthy();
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
    expect(top('Мы').querySelector('.outcome-chip--playing')!.textContent).toBe('играли');
    expect(top('Вы').querySelector('.outcome-chip')).toBeNull();
    await user.type(points('Вы'), '60');
    expect(nums()).toBe('202 : 122');
    expect(top('Мы').querySelector('.outcome-chip--made')!.textContent).toBe('сыграли');
    expect(top('Мы').querySelector('.outcome-chip--playing')).toBeNull();
    expect(document.querySelector('.result')!.className).toContain('sr-only');
  });

  it('правка сдачи — счёт с исправленной сдачей', () => {
    openEdit([hands.made({ cardsA: 100 }), hands.made({ cardsA: 120 })], 2);
    expect(nums()).toBe('220 : 104');
  });
});
