import { beforeEach, describe, expect, it } from 'vitest';
import { type Rules } from '../../domain/types';
import { hands, klabor, rulesWith } from '../../test/builders';
import { button, currentScreen, group, isOn, queryButton, renderApp, screen, within } from '../../test/ui';
import { openHand, openEdit, points, title, line, result, hint, saveButton, word, chip, toggle, toggleOn, readOnlyPoints, freshHand, top } from './handTest';

beforeEach(freshHand);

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

  it('нажали мимо окна — ничего не записано, остаемся на вводе', async () => {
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

describe('режим «Бэйт» (кнопкой, без подсчета)', () => {
  it('очки не нужны, соперникам вся игра; повторное нажатие возвращает обычный ввод', async () => {
    const { user, saved } = openHand();
    await user.click(word('Мы').getByRole('button', { name: 'Терц 20' }));
    await user.click(chip('Бэйт'));
    expect(isOn(chip('Бэйт'))).toBe(true);
    expect(screen.queryByLabelText('Очки команды Мы')).toBeNull();
    expect(title()).toBe('Бэйт у Мы · Б1 из 3');
    expect(line()).toBe('0 : 182 → 0 : 182');
    // Очки не вводятся, но видно, кто сколько получит.
    expect(readOnlyPoints()).toEqual({ Мы: '0', Вы: '182' });

    await user.click(chip('Бэйт'));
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
    // Не по кругу «Мы → Вы», а сразу у получивших бэйт: значок лыжи рядом с плашкой «бэйт», плашка остается.
    expect(isOn(chip('Лыжа'))).toBe(true);
    expect(top('Мы').querySelector('.hand-top__mark--ski')).toBeTruthy();
    expect(top('Мы').querySelector('.outcome-chip--bait')).toBeTruthy();
    expect(top('Вы').querySelector('.hand-top__mark--ski')).toBeNull();
    // Терц команды с лыжей не считается: игра снова 162.
    expect(screen.getByText(/^Игра 162( ·|$)/)).toBeTruthy();
    expect(readOnlyPoints()).toEqual({ Мы: '0', Вы: '162' });
    expect(title()).toBe('Бэйт у Мы · Б1 из 3');
    expect(line()).toBe('0 : 162 → -100 : 162 · Мы −100');

    await user.click(chip('Лыжа'));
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
    expect(isOn(chip('Лыжа'))).toBe(true);
    expect(readOnlyPoints()).toEqual({ Мы: '162', Вы: '0' });
    await user.click(saveButton());
    expect(saved()[0]).toMatchObject({ forcedBait: true, playing: 'B', ski: 'B' });
  });

  it('лыжа соперников, отмеченная до «Бэйт», при бэйте не действует', async () => {
    const { user, saved } = openHand();
    await user.click(chip('Лыжа'));
    await user.click(chip('Лыжа')); // теперь лыжа у Вы
    await user.click(chip('Бэйт'));
    expect(chip('Лыжа')).toBeTruthy();
    expect(result()).not.toContain('−');
    await user.click(saveButton());
    expect(saved()[0]).toMatchObject({ forcedBait: true, ski: null });
  });

  it('исправление сдачи «бэйт + лыжа» восстанавливает оба режима', () => {
    openEdit([hands.forcedBait({ ski: 'A' })], 1);
    expect(isOn(chip('Бэйт'))).toBe(true);
    expect(isOn(chip('Лыжа'))).toBe(true);
  });

  it('бэйт получает тот, кто играл', async () => {
    const { user } = openHand();
    await user.click(group('Кто играл').getByRole('button', { name: 'Вы' }));
    await user.click(chip('Бэйт'));
    expect(chip('Бэйт')).toBeTruthy();
    expect(title()).toBe('Бэйт у Вы · Б1 из 3');
    expect(line()).toBe('162 : 0 → 162 : 0');
  });
});

describe('режим «Лыжа»', () => {
  it('переключается по кругу: нет → Мы → Вы → нет; очки не вводятся', async () => {
    const { user, saved } = openHand();
    await user.click(chip('Лыжа'));
    expect(chip('Лыжа')).toBeTruthy();
    expect(screen.queryByLabelText('Очки команды Мы')).toBeNull();
    expect(readOnlyPoints()).toEqual({ Мы: '0', Вы: '162' });
    expect(title()).toBe('Бэйт у Мы · Б1 из 3');
    await user.click(chip('Лыжа'));
    expect(title()).toBe('Мы сыграли');
    expect(line()).toBe('162 : 0 → 162 : -100 · Вы −100');
    await user.click(saveButton());
    expect(saved()[0]).toMatchObject({ ski: 'B', cardsA: 0 });
  });

  it('штраф за лыжу — из правил', async () => {
    const { user } = openHand(rulesWith({ skiPenalty: 50 }));
    await user.click(chip('Лыжа'));
    await user.click(chip('Лыжа'));
    expect(line()).toContain(' · Вы −50');
  });

  it('третье нажатие снимает лыжу', async () => {
    const { user } = openHand();
    await user.click(chip('Лыжа'));
    await user.click(chip('Лыжа'));
    await user.click(chip('Лыжа'));
    expect(chip('Лыжа')).toBeTruthy();
    expect(points()).toBeTruthy();
  });
});

describe('режим «Штраф»', () => {
  it('по умолчанию: штраф и пересдача, размер из правил', async () => {
    const { user, saved } = openHand(rulesWith({ manualPenalty: 150 }));
    await user.click(chip('Штраф'));
    expect(group('Размер штрафа').getByText('−150')).toBeTruthy();
    // Оба тумблера по умолчанию выключены: сдача не пишется, сдает следующий.
    expect(toggleOn('Записать сдачу')).toBe(false);
    expect(toggleOn('Пересдает тот же')).toBe(false);
    expect(screen.queryByLabelText('Очки команды Мы')).toBeNull();

    // Кому штраф — нажатиями: сначала игравшим (значок на их карточке), потом их соперникам.
    expect(title()).toBe('Штраф Мы −150 · пересдача');
    expect(top('Мы').querySelector('.hand-top__mark--penalty')).toBeTruthy();
    expect(top('Вы').querySelector('.hand-top__mark--penalty')).toBeNull();
    // Только штраф — сдача не пишется: плашки «играли» нет.
    expect(top('Мы').querySelector('.outcome-chip')).toBeNull();
    await user.click(chip('Штраф'));
    expect(top('Мы').querySelector('.hand-top__mark--penalty')).toBeNull();
    expect(top('Вы').querySelector('.hand-top__mark--penalty')).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Кому штраф' })).toBeNull();
    await user.click(group('Размер штрафа').getByRole('button', { name: 'Больше' }));
    expect(title()).toBe('Штраф Вы −200 · пересдача');
    expect(line()).toBe('счет 0 : -200');
    await user.click(saveButton());
    expect(saved()[0]).toMatchObject({ penalty: { team: 'B', points: 200, withScore: false, redeal: false } });
  });

  it('«Пересдает тот же» сохраняется в сдачу', async () => {
    const { user, saved } = openHand();
    await user.click(chip('Штраф'));
    await user.click(toggle('Пересдает тот же'));
    await user.click(saveButton());
    expect(saved()[0]).toMatchObject({ penalty: { withScore: false, redeal: true } });
  });

  it('штраф-пересдача: лыжа не действует и не нажимается — штраф за лыжу не снимается', async () => {
    const { user, saved } = openHand();
    await user.click(chip('Лыжа'));
    await user.click(chip('Лыжа')); // лыжа у Вы
    await user.click(chip('Штраф'));
    expect(chip('Лыжа').disabled).toBe(true);
    expect(isOn(chip('Лыжа'))).toBe(false);
    expect(title()).toBe('Штраф Мы −100 · пересдача');
    expect(result()).not.toContain('Вы −100');
    expect(line()).toBe('счет -100 : 0');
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
    await user.click(chip('Лыжа'));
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
    await user.click(chip('Штраф')); // игравшим → соперникам → снят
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
  it('режимы взаимоисключающие: включен всегда один', async () => {
    const { user } = openHand();
    // Чипы особых случаев — с пунктирной рамкой.
    const active = () => [...document.querySelectorAll('.chip--dashed[aria-pressed="true"]')].map((c) => c.textContent);
    await user.click(chip('Бэйт'));
    expect(active()).toEqual(['Бэйт']);
    await user.click(chip('Штраф'));
    expect(active()).toEqual(['Штраф']);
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
