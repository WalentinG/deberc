import { hands, match } from '../src/test/builders';
import { expect, test, type App } from './support/app';

// Настройки → что меняется в записке и при вводе сдачи.

/** Партия, в которой есть всё, что показывает записка: терц, бэйт, лыжа. Счёт 282 : 124. */
const sample = () => match([hands.made({ combos: { A: ['terz'], B: [] } }), hands.bait(), hands.ski()]);

/** Главная → Настройки → строка → выбрать вариант → назад на главную. */
async function chooseInSettings(app: App, row: string, option: string) {
  await app.home.openSettings();
  await app.settings.open(row);
  await app.settings.choose(option);
  await app.back();
  await expect(app.settings.row(row)).toContainText(option);
  await app.back();
}

test.describe('вид записки', () => {
  test('формат счёта: записка перерисовывается в выбранном формате, счёт тот же', async ({ app }) => {
    await app.open({ matches: [sample()] });
    await app.home.continueMatch();
    await expect(app.page.locator('.ledger--stacked')).toBeVisible();
    await app.back();

    for (const [title, selector] of [
      ['Итог и прибавка рядом', '.ledger--side'],
      ['Очки за сдачу', '.ledger--classic'],
      ['Как на бумаге', '.paper'],
      ['Символами', '.ledger--symbols'],
      ['Прибавка над итогом', '.ledger--stacked'],
    ] as const) {
      await test.step(title, async () => {
        await chooseInSettings(app, 'Формат счёта', title);
        await app.home.continueMatch();
        await expect(app.page.locator(selector)).toBeVisible();
        await app.sheet.expectScore(282, 124);
        await app.sheet.expectHands(3);
        await app.back();
      });
    }
  });

  test('значки: игривые/линейные/заливка — картинками, «Словами» — тегами', async ({ app }) => {
    await app.open({ matches: [sample()] });
    for (const title of ['Линейные', 'Заливка', 'Игривые']) {
      await chooseInSettings(app, 'Значки', title);
      await app.home.continueMatch();
      await expect(app.sheet.ledger.getByRole('img', { name: 'бэйт 1' })).toBeVisible();
      await expect(app.sheet.ledger.getByRole('img', { name: 'терц' })).toBeVisible();
      await expect(app.sheet.ledger.getByRole('img', { name: 'лыжа' })).toBeVisible();
      await app.back();
    }
    await chooseInSettings(app, 'Значки', 'Словами');
    await app.home.continueMatch();
    await expect(app.sheet.ledger.locator('.mark')).toHaveCount(0);
    await expect(app.sheet.ledger.locator('.tag')).toHaveText(['терц', 'Б1', 'лыжа']);
    await app.back();

    // «Без пометок»: остаётся только номер бэйта.
    await chooseInSettings(app, 'Значки', 'Без пометок');
    await app.home.continueMatch();
    await expect(app.sheet.ledger.locator('.mark')).toHaveCount(0);
    await expect(app.sheet.ledger.locator('.tag')).toHaveText(['Б1']);
    await app.sheet.expectScore(282, 124);
  });

  test('«Порядок сдач» и «Кто сдавал»: умолчания и переключение', async ({ app }) => {
    await app.open({ matches: [sample()] });
    await app.home.continueMatch();
    // По умолчанию сдачи идут по порядку (новые снизу), сдававшие — номером сдачи сбоку.
    expect(await app.sheet.handOrder()).toEqual([1, 2, 3]);
    await expect(app.sheet.dealerMarks).toHaveCount(3);
    await app.back();

    await app.home.openSettings();
    await expect(app.settings.row('Порядок сдач')).toContainText('Новые снизу');
    await app.settings.handOrder(true);
    await expect(app.settings.row('Кто сдавал')).toContainText('Номером сбоку');
    await app.settings.open('Кто сдавал');
    await app.settings.choose('Значком');
    await app.back();
    await expect(app.settings.row('Кто сдавал')).toContainText('Значком');
    await app.back();
    await app.home.continueMatch();
    expect(await app.sheet.handOrder()).toEqual([3, 2, 1]);
    await expect(app.sheet.mark('сдавали')).toHaveCount(3);
    await app.sheet.expectScore(282, 124);

    await test.step('новая сдача встаёт наверх, после перезапуска настройки те же', async () => {
      await app.playHand('Мы', 100);
      expect(await app.sheet.handOrder()).toEqual([4, 3, 2, 1]);
      await expect(app.sheet.mark('сдавали')).toHaveCount(4);
      await app.restart();
      await app.home.continueMatch();
      expect(await app.sheet.handOrder()).toEqual([4, 3, 2, 1]);
    });

    await test.step('обратно: новые снизу', async () => {
      await app.back();
      await app.home.openSettings();
      await app.settings.handOrder(false);
      await app.back();
      await app.home.continueMatch();
      expect(await app.sheet.handOrder()).toEqual([1, 2, 3, 4]);
    });
  });

  test('«Свернуть» историю и «Счёт вверху»: без счёта и со свёрнутой историей видна только последняя сдача', async ({ app }) => {
    await app.open({ matches: [sample()] });
    await app.home.continueMatch();
    await expect(app.page.locator('.score-card')).toHaveCount(2);
    expect(await app.sheet.handOrder()).toEqual([1, 2, 3]);
    await app.page.getByRole('button', { name: 'Свернуть' }).click();
    await expect(app.page.locator('.ledger')).toHaveCount(0);
    await app.sheet.expectScore(282, 124);
    await app.back();

    await app.home.openSettings();
    await app.settings.open('Счёт вверху');
    await app.settings.choose('Не показывать');
    await app.back();
    await app.back();
    await app.home.continueMatch();
    await expect(app.page.locator('.score-card')).toHaveCount(0);
    expect(await app.sheet.handOrder()).toEqual([3]);
    await app.page.getByRole('button', { name: 'Показать все' }).click();
    expect(await app.sheet.handOrder()).toEqual([1, 2, 3]);
    await app.back();

    // «Крупный»: счёт на весь экран и при развёрнутой истории; «Обычный» не растёт, даже когда она свёрнута.
    await app.home.openSettings();
    await app.settings.open('Счёт вверху');
    await app.settings.choose('Крупный');
    await app.back();
    await app.back();
    await app.home.continueMatch();
    await expect(app.page.locator('.score-header--big')).toHaveCount(1);
    expect(await app.sheet.handOrder()).toEqual([1, 2, 3]);
    // «Крупный» не дёргается: шапка та же, свёрнута история или нет.
    const headerBox = await app.page.locator('.score-header').boundingBox();
    await app.page.getByRole('button', { name: 'Свернуть' }).click();
    expect(await app.page.locator('.score-header').boundingBox()).toEqual(headerBox);
    await app.page.getByRole('button', { name: 'Показать все' }).click();
    await app.back();
    await app.home.openSettings();
    await app.settings.open('Счёт вверху');
    await app.settings.choose('Обычный');
    await app.back();
    await app.back();
    await app.home.continueMatch();
    await app.page.getByRole('button', { name: 'Свернуть' }).click();
    await expect(app.page.locator('.score-card')).toHaveCount(2);
    await expect(app.page.locator('.score-header--big')).toHaveCount(0);
  });

  test('«Кто сдавал»: значком, фоном, обводкой, стрелкой, номером сбоку — и снова «Не показывать»', async ({ app }) => {
    await app.open({ matches: [sample()] });
    const choose = async (title: string) => {
      await app.home.openSettings();
      await app.settings.open('Кто сдавал');
      await app.settings.choose(title);
      await app.back();
      await app.back();
      await app.home.continueMatch();
    };
    const ledger = app.sheet.ledger;

    await choose('Значком');
    await expect(app.sheet.mark('сдавали')).toHaveCount(3);
    await app.back();

    await choose('Фоном');
    await expect(ledger.locator('.lcol--dealer')).toHaveCount(3);
    await expect(app.sheet.mark('сдавали')).toHaveCount(0);
    // Подложка действительно закрашена.
    await expect(ledger.locator('.lcol--dealer').first()).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await app.back();

    await choose('Обводкой');
    await expect(ledger.locator('.lcol--outline')).toHaveCount(3);
    await expect(ledger.locator('.lcol--dealer')).toHaveCount(0);
    await app.back();

    await choose('Стрелкой у номера');
    // Сдавали Мы (1-я), Вы (2-я), Мы (3-я) — стрелка в сторону сдававших.
    await expect(ledger.locator('.dealer-arrow')).toHaveText(['‹', '›', '‹']);
    await expect(ledger.locator('.lcol--outline')).toHaveCount(0);
    await app.back();

    await choose('Номером сбоку');
    // Номер сдачи стоит со стороны сдававших: слева — Мы, справа — Вы.
    const rows = ledger.locator('.ledger__row:not(.ledger__row--head):not(.ledger__row--next)');
    await expect(rows.locator('.ledger__num:not(.ledger__num--right)')).toHaveText(['1', '', '3']);
    await expect(rows.locator('.ledger__num--right')).toHaveText(['', '2', '']);
    await expect(ledger.locator('.dealer-arrow')).toHaveCount(0);
    expect(await app.sheet.handOrder()).toEqual([1, 2, 3]);
    await app.back();

    await test.step('«Как на бумаге»: обводка — на строке итога, без буквы «с»', async () => {
      await app.home.openSettings();
      await app.settings.open('Формат счёта');
      await app.settings.choose('Как на бумаге');
      await app.back();
      await app.back();
      await app.home.continueMatch();
      await expect(ledger.locator('.paper__delta').filter({ hasText: / с$/ })).toHaveCount(3);
      await app.back();
      await choose('Обводкой');
      await expect(ledger.locator('.paper__line--outline')).toHaveCount(3);
      await expect(ledger.locator('.paper__delta').filter({ hasText: / с$/ })).toHaveCount(0);
      await app.back();
    });

    await choose('Не показывать');
    await expect(app.sheet.dealerMarks).toHaveCount(0);
    await app.sheet.expectScore(282, 124);
  });

  test('«Расположение цифр»: слева, зеркально, по центру — на экране «Формат счёта»', async ({ app }) => {
    await app.open({ matches: [sample()] });
    for (const [title, cls, second] of [
      ['Зеркально', 'mirror', 'right'],
      ['По центру', 'center', 'center'],
    ] as const) {
      await app.home.openSettings();
      await app.settings.open('Расположение цифр');
      await app.settings.align(title);
      await app.back();
      await expect(app.settings.row('Расположение цифр')).toContainText(title);
      await app.back();
      await app.home.continueMatch();
      await expect(app.sheet.ledger).toHaveClass(new RegExp(`ledger--align-${cls}`));
      await expect(app.sheet.column(1).first()).toHaveCSS('text-align', second);
      await app.sheet.expectScore(282, 124);
      await app.back();
    }
    await app.home.openSettings();
    await app.settings.open('Формат счёта');
    await app.settings.align('Слева');
    await app.back();
    await app.back();
    await app.home.continueMatch();
    await expect(app.sheet.ledger).toHaveClass(/ledger--align-left/);
  });

  test('цель партии выбирается только в «Новой партии»: в настройках и правилах её нет', async ({ app }) => {
    await app.open();
    await app.home.openSettings();
    await expect(app.page.getByText('Играем до')).toHaveCount(0);
    await app.settings.open('Правила по умолчанию');
    await expect(app.page.getByText('Играем до')).toHaveCount(0);
    await app.rules.preset('Харьков');
    await app.rules.save();
    await app.back();
    await app.home.newMatch();
    await app.newMatch.playTo(501);
    await app.newMatch.start();
    await app.sheet.expectTitle('До 501 · Харьков');
  });

  test('шрифты сгруппированы; узкий Oswald выбирается и применяется', async ({ app }) => {
    await app.open({ matches: [sample()] });
    await app.home.openSettings();
    await app.settings.open('Шрифт');
    await expect(app.page.locator('.list-group')).toHaveText(['Обычные', 'Узкие', 'Табло', 'Рукописные']);
    await expect(app.settings.option('Inter')).toHaveCount(0);
    await app.settings.choose('Oswald');
    await app.back();
    await app.back();
    await app.home.continueMatch();
    await expect(app.sheet.ledger).toHaveCSS('font-family', /Oswald/);
  });

  test('шрифт записки меняется, остальной интерфейс — нет', async ({ app }) => {
    await app.open({ matches: [sample()] });
    await chooseInSettings(app, 'Шрифт', 'JetBrains Mono');
    await app.home.continueMatch();
    await expect(app.sheet.ledger).toHaveCSS('font-family', /JetBrains Mono/);
    await expect(app.page.locator('.score-header')).not.toHaveCSS('font-family', /JetBrains Mono/);
  });

  test('бумажные форматы: значки и шрифт не настраиваются, прежний выбор возвращается', async ({ app }) => {
    await app.open({ matches: [sample()], settings: { haptics: true, confirmUndo: false, markStyle: 'fill', ledgerFont: 'mono' } });
    await chooseInSettings(app, 'Формат счёта', 'Как на бумаге');

    await app.home.openSettings();
    await expect(app.settings.row('Значки')).toContainText('словами');
    await expect(app.settings.row('Шрифт')).toContainText('рукописный');
    await app.settings.open('Значки');
    await expect(app.page.getByText(/значки и шрифт не меняются/)).toBeVisible();
    await expect(app.settings.option('Игривые')).toBeDisabled();
    await app.back();
    await app.settings.open('Шрифт');
    await expect(app.settings.option('Oswald')).toBeDisabled();
    await app.back();
    await app.back();

    await app.home.continueMatch();
    await expect(app.sheet.ledger).toHaveCSS('font-family', /Caveat/);
    await expect(app.sheet.ledger.locator('.mark')).toHaveCount(0);
    await expect(app.sheet.ledger).toContainText('Б1');
    await app.back();

    await chooseInSettings(app, 'Формат счёта', 'Очки за сдачу');
    await app.home.continueMatch();
    await expect(app.sheet.ledger).toHaveCSS('font-family', /JetBrains Mono/);
    await expect(app.sheet.ledger.getByRole('img', { name: 'бэйт 1' })).toBeVisible();
  });

  test('вид записки сохраняется после перезапуска', async ({ app }) => {
    await app.open({ matches: [sample()] });
    await chooseInSettings(app, 'Формат счёта', 'Символами');
    await app.restart();
    await app.home.continueMatch();
    await expect(app.page.locator('.ledger--symbols')).toBeVisible();
    // Строка знаков пары подписана её итогом.
    await expect(app.page.locator('.ledger--symbols').getByRole('group', { name: /^Мы: \d+$/ })).toBeVisible();
  });
});

test.describe('оформление', () => {
  test('«Новогодняя» — по умолчанию; применяется сразу, сохраняется и видна: шапочки, снег, гирлянда', async ({ app }) => {
    await app.page.emulateMedia({ colorScheme: 'light' });
    await app.open({ matches: [sample()] });
    await expect(app.page.locator('html')).toHaveClass(/theme-newyear/);
    await app.home.openSettings();
    await app.settings.open('Оформление');
    await expect(app.settings.theme('Новогодняя')).toHaveAttribute('aria-pressed', 'true');
    await app.settings.chooseTheme('Как в Telegram');
    const telegramBg = await app.token('--dn-bg');
    const telegramAccent = await app.token('--dn-accent');
    await app.settings.chooseTheme('Новогодняя');
    // Фон — как в Telegram, акцент — свой.
    expect(await app.token('--dn-bg')).toBe(telegramBg);
    expect(await app.token('--dn-accent')).not.toBe(telegramAccent);
    await expect(app.page.locator('html')).toHaveClass(/theme-newyear/);
    await expect(app.page.locator('.snow')).toHaveCSS('pointer-events', 'none');

    await app.restart();
    await expect(app.page.locator('html')).toHaveClass(/theme-newyear/);
    await expect(app.page.locator('.decor-garland')).toBeVisible();
    await app.home.continueMatch();
    await app.sheet.expectScore(282, 124);
    await expect(app.page.locator('.score-card .decor-hat')).toHaveCount(2);
    await expect(app.page.locator('.score-card .decor-hat').first()).toBeVisible();

    await app.back();
    await app.home.openSettings();
    await expect(app.settings.row('Оформление')).toContainText('Новогодняя');
    await app.settings.open('Оформление');
    await expect(app.page.locator('.theme-card')).toHaveCount(2); // только «Как в Telegram» и «Новогодняя», без «скоро»
    await app.settings.chooseTheme('Как в Telegram');
    expect(await app.token('--dn-bg')).toBe(telegramBg);
    await expect(app.page.locator('.snow')).toHaveCount(0);
    await expect(app.page.locator('html')).not.toHaveClass(/theme-newyear/);
  });

  test('сохранённая удалённая тема «Зелёное сукно» открывается как «Как в Telegram»', async ({ app }) => {
    await app.open({ matches: [sample()], themeId: 'felt' });
    expect(await app.token('--dn-bg')).toBe('#f1f2f6');
    await app.home.openSettings();
    await expect(app.settings.row('Оформление')).toContainText('Как в Telegram');
  });

  test('«Как в Telegram» следует за светлой/тёмной схемой устройства', async ({ app }) => {
    await app.page.emulateMedia({ colorScheme: 'light' });
    await app.open({ themeId: 'telegram' });
    const light = await app.token('--dn-bg');
    await app.page.emulateMedia({ colorScheme: 'dark' });
    await app.restart();
    const dark = await app.token('--dn-bg');
    expect(light).toBe('#f1f2f6');
    expect(dark).toBe('#0f0f10');
  });
});

test.describe('оформление: Светлая / Тёмная / Авто', () => {
  test('«Тёмная» при светлой системе: сразу тёмная, после перезапуска тоже, системная схема не мешает; «Авто» — снова как в системе', async ({ app }) => {
    await app.page.emulateMedia({ colorScheme: 'light' });
    await app.open({ matches: [sample()] });
    await app.home.openSettings();
    await app.settings.open('Оформление');
    await expect(app.settings.schemeMode('Авто')).toHaveAttribute('aria-pressed', 'true');
    await app.settings.chooseSchemeMode('Тёмная');
    expect(await app.token('--dn-bg')).toBe('#0f0f10');
    await expect(app.page.locator('body')).toHaveCSS('background-color', 'rgb(15, 15, 16)');

    await app.restart();
    expect(await app.token('--dn-bg')).toBe('#0f0f10');
    await app.home.continueMatch();
    await app.sheet.expectScore(282, 124);
    // Система стала тёмной, потом снова светлой — режим «Тёмная» остаётся.
    await app.page.emulateMedia({ colorScheme: 'dark' });
    await app.page.emulateMedia({ colorScheme: 'light' });
    expect(await app.token('--dn-bg')).toBe('#0f0f10');

    await app.back();
    await app.home.openSettings();
    await app.settings.open('Оформление');
    await app.settings.chooseSchemeMode('Авто');
    expect(await app.token('--dn-bg')).toBe('#f1f2f6');
    // В «Авто» смена системной схемы применяется сразу, без перезапуска.
    await app.page.emulateMedia({ colorScheme: 'dark' });
    await expect.poll(() => app.token('--dn-bg')).toBe('#0f0f10');
  });

  test('«Светлая» при тёмной системе + «Новогодняя»: светлые цвета с праздничным акцентом', async ({ app }) => {
    await app.page.emulateMedia({ colorScheme: 'dark' });
    await app.open({ matches: [sample()] });
    await app.home.openSettings();
    await app.settings.open('Оформление');
    await app.settings.chooseSchemeMode('Светлая');
    expect(await app.token('--dn-bg')).toBe('#f1f2f6');
    await app.settings.chooseTheme('Новогодняя');
    expect(await app.token('--dn-bg')).toBe('#f1f2f6');
    expect(await app.token('--dn-accent')).toBe('#b23a30');
    await expect(app.page.locator('html')).toHaveClass(/theme-newyear/);
  });
});

test.describe('настройки приложения', () => {
  test('«Спрашивать перед Отменить»: отмена сдачи только после подтверждения', async ({ app }) => {
    await app.open({ matches: [sample()] });
    await app.home.openSettings();
    await app.settings.toggle('Спрашивать перед «Отменить»', true);
    await app.back();
    await app.home.continueMatch();

    await app.sheet.undoLastHand();
    await expect(app.dialogs.confirm).toContainText('Отменить сдачу 3?');
    await app.dialogs.cancel();
    await app.sheet.expectHands(3);

    await app.sheet.undoLastHand();
    await app.dialogs.accept('Отменить сдачу');
    await app.sheet.expectHands(2);
    await app.sheet.expectScore(120, 224);
  });

  test('без этой настройки сдача отменяется сразу', async ({ app }) => {
    await app.open({ matches: [sample()] });
    await app.home.continueMatch();
    await app.sheet.undoLastHand();
    await expect(app.dialogs.confirm).toBeHidden();
    await app.sheet.expectHands(2);
  });

  test('«Своя цифровая клавиатура»: очки вводятся кнопками на экране', async ({ app }) => {
    await app.open();
    await app.startMatch();
    await app.sheet.addHand();
    await expect(app.hand.keypad).toHaveCount(0);
    await app.hand.cancel();
    await app.back();

    await app.home.openSettings();
    await app.settings.toggle('Своя цифровая клавиатура', true);
    await app.back();
    await app.home.continueMatch();
    await app.sheet.addHand();
    await app.hand.enterFor('Мы');
    await expect(app.hand.pointsInput).toHaveAttribute('inputmode', 'none');
    await app.hand.key('163');
    await expect(app.hand.pointsInput).toHaveValue('16');
    await app.hand.keypad.getByRole('button', { name: 'Стереть' }).click();
    await app.hand.key('00');
    await expect(app.hand.resultLine).toContainText('100 : 62 →');
    await app.hand.save();
    await app.sheet.expectScore(100, 62);
  });

  test('«Что нового»: пометка «новое» снимается после просмотра', async ({ app }) => {
    await app.open();
    await app.home.openSettings();
    await expect(app.settings.row('Что нового')).toContainText('новое');
    await app.settings.open('Что нового');
    await expect(app.page.getByText('сейчас', { exact: true })).toBeVisible();
    await app.back();
    await expect(app.settings.row('Что нового')).not.toContainText('новое');
  });
});

test.describe('старые сохранения', () => {
  test('настройки без новых полей и старый формат «inline»: приложение открывается с видом по умолчанию', async ({ app }) => {
    const old = sample();
    old.rules = { target: 1001, baitPenaltyFrom: 3, baitPenalty: 100, skiPenalty: 100 };
    await app.open({ matches: [old], settings: { haptics: true, confirmUndo: false, ledgerFormat: 'inline' as never } });
    await app.home.expectCurrentScore(282, 124);
    await app.home.continueMatch();
    await expect(app.page.locator('.ledger--stacked')).toBeVisible();
    await expect(app.sheet.ledger.getByRole('img', { name: 'бэйт 1' })).toBeVisible();
    await app.sheet.addHand();
    await expect(app.hand.special('Штраф')).toBeVisible();
    await expect(app.hand.comboChip('Мы', 'Сотня')).toHaveCount(0);
  });
});

test.describe('голосовой ввод', () => {
  test('выключен по умолчанию; включили — фраза заполняет сдачу и она записывается', async ({ app }) => {
    await app.open({ matches: [match()] });
    await app.home.openSettings();
    await expect(app.page.getByRole('button', { name: 'Голосовой ввод', exact: true })).toHaveAttribute('aria-pressed', 'false');
    await app.settings.toggle('Голосовой ввод', true);
    await app.back();
    await app.home.continueMatch();
    await app.sheet.addHand();
    await app.hand.say('мы сто двенадцать терц');
    await expect(app.hand.pointsInput).toHaveValue('112');
    await expect(app.hand.gameBadge).toContainText('182');
    await expect(app.hand.resultLine).toContainText('112 : 70 →');
    await app.hand.save();
    await app.sheet.expectScore(112, 70);
  });
});

test.describe('без сервера (VITE_API_URL пуст)', () => {
  test('нет аватарки и строки «Аккаунт», наружу ни одного запроса', async ({ app, page, baseURL }) => {
    const outside: string[] = [];
    page.on('request', (r) => {
      // Скрипт Telegram и шрифты блокирует фикстура — это не запросы приложения к серверу.
      if (!r.url().startsWith(baseURL!) && !/telegram\.org|fonts\.(googleapis|gstatic)/.test(r.url())) outside.push(r.url());
    });
    await app.open();
    await expect(app.profile.brand).toBeVisible();
    await expect(app.profile.avatar).toHaveCount(0);
    await app.home.openSettings();
    await expect(page.getByText(app.t('Аккаунт'), { exact: true })).toHaveCount(0);
    await expect(app.profile.settingsRow).toHaveCount(0);
    expect(outside).toEqual([]);
  });
});
