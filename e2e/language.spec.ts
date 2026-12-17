import { hands, match } from '../src/test/builders';
import { expect, test } from './support/app';

// Язык интерфейса: переключение в настройках и партия целиком по-украински.
// Page objects переводят свои подписи тем же словарем, что и приложение, — сценарий тот же, что и по-русски.

test.describe('язык интерфейса', () => {
  test('переключение на украинский и обратно: сразу, без перезапуска, и сохраняется', async ({ app }) => {
    await app.open();
    await expect(app.page.getByRole('button', { name: '+ Новая партия' })).toBeVisible();
    await app.home.openSettings();
    await expect(app.page.getByRole('button', { name: 'Русский', exact: true })).toHaveAttribute('aria-pressed', 'true');
    // Компактно: на кнопках «RU | UA», скринридер читает полные названия.
    await expect(app.page.getByRole('group', { name: 'Язык интерфейса' }).getByRole('button')).toHaveText(['RU', 'UA']);

    await app.settings.language('uk');
    await expect(app.page.locator('.topbar__title')).toHaveText('Налаштування');
    await expect(app.page.getByRole('button', { name: 'Українська', exact: true })).toHaveAttribute('aria-pressed', 'true');
    expect(await app.untranslated()).toEqual([]);

    await app.back();
    await expect(app.page.getByRole('button', { name: '+ Нова партія' })).toBeVisible();
    await expect(app.page.getByText('записка для пари на пару')).toBeVisible();
    expect(await app.untranslated()).toEqual([]);

    await app.restart();
    await expect(app.page.getByRole('button', { name: '+ Нова партія' })).toBeVisible();
    expect((await app.saved()).settings?.language).toBe('uk');

    await app.home.openSettings();
    await app.settings.language('ru');
    await expect(app.page.locator('.topbar__title')).toHaveText('Настройки');
    await app.back();
    await expect(app.page.getByRole('button', { name: '+ Новая партия' })).toBeVisible();
  });

  test('партия по-украински: новая партия → сдачи → меню ⋯ → победная сдача → история', async ({ app }) => {
    await app.open();
    await app.home.openSettings();
    await app.settings.language('uk');
    await app.back();

    await app.home.newMatch();
    await expect(app.page.locator('.topbar__title')).toHaveText('Нова партія');
    // Команды по умолчанию названы по-украински.
    await expect(app.page.getByLabel('Команда 1')).toHaveValue('Ми');
    await expect(app.page.getByLabel('Команда 2')).toHaveValue('Ви');
    expect(await app.untranslated()).toEqual([]);
    await app.newMatch.playTo(501);
    await app.newMatch.start();

    await app.sheet.expectTitle('До 501 · Клабор');
    await app.sheet.expectSubtitle('роздача 1 · роздають Ми');
    await app.sheet.expectHands(0);
    await expect(app.page.getByRole('button', { name: '+ Роздача' })).toBeVisible();
    expect(await app.untranslated()).toEqual([]);

    await test.step('обычная сдача с комбинацией', async () => {
      await app.sheet.addHand();
      await expect(app.page.locator('.topbar__title')).toHaveText('Роздача 1');
      await expect(app.hand.gameBadge).toHaveText(/^Гра 162( ·|$)/);
      await app.hand.combo('Мы', 'Терц');
      await app.hand.bella('Вы');
      await expect(app.hand.pointsInput).toHaveAttribute('placeholder', '20–182');
      await app.hand.points(180);
      await expect(app.hand.result).toContainText('Ми зіграли');
      await expect(app.hand.resultLine).toContainText('180 : 22 → 180 : 22');
      expect(await app.untranslated()).toEqual([]);
      await app.hand.save();
      await app.sheet.expectScore(180, 22);
    });

    await test.step('бэйт кнопкой, лыжа, штраф', async () => {
      await app.sheet.addHand();
      await app.hand.playing('Вы');
      await app.hand.tap('Бэйт');
      await expect(app.hand.special('Бэйт')).toHaveText('Бейт');
      await expect(app.hand.result).toContainText('Бейт у Ви');
      expect(await app.untranslated()).toEqual([]);
      await app.hand.save();
      await app.sheet.expectScore(342, 22);

      await app.sheet.addHand();
      await app.hand.tap('Штраф');
      await expect(app.hand.result).toContainText('перероздача');
      expect(await app.untranslated()).toEqual([]);
      await app.hand.save();
      await app.sheet.expectScore(242, 22);
      await expect(app.sheet.mark('бэйт', ' 1')).toBeVisible();
      expect(await app.untranslated()).toEqual([]);
    });

    await test.step('меню ⋯, вопрос про лыжу и победная сдача', async () => {
      await app.sheet.undoLastHand();
      await app.sheet.expectScore(342, 22);
      await app.sheet.openMenu();
      await expect(app.sheet.menuItem('Завершить партию')).toContainText('переможця ще немає');
      expect(await app.untranslated()).toEqual([]);
      await app.sheet.closeMenu();

      // 162 без лыжи — приложение уточняет; сдача доводит до 501 и сама завершает партию.
      await app.sheet.addHand();
      await app.hand.playing('Мы');
      await app.hand.points(162);
      await app.hand.save();
      await expect(app.hand.skiQuestion).toContainText('Лижа у «Ви»?');
      expect(await app.untranslated()).toEqual([]);
      await app.hand.answerSki('Нет, записать так');
      await app.expectEnd('Победа «Ми»');
      await expect(app.page.getByText(/3 роздачі/)).toBeVisible();
      expect(await app.untranslated()).toEqual([]);
    });

    await test.step('главная и история', async () => {
      await app.page.getByRole('button', { name: 'Закрити' }).click();
      await expect(app.home.recentWinners.first()).toHaveAttribute('data-winner-name', 'Ми');
      expect(await app.untranslated()).toEqual([]);
      await app.home.openHistory();
      await expect(app.page.locator('.match-card')).toContainText('3 роздачі');
      expect(await app.untranslated()).toEqual([]);
    });
  });

  test('настройки и правила по-украински переведены целиком', async ({ app }) => {
    app.useLang('uk');
    await app.open({ matches: [match([hands.made()])], settings: { haptics: true, confirmUndo: false, language: 'uk' } });
    await app.openViewSettings();
    for (const row of ['Порядок сдач', 'Формат счета', 'Значки', 'Шрифт']) {
      await app.settings.open(row);
      expect(await app.untranslated(), row).toEqual([]);
      await app.back();
    }
    await app.back();
    await app.back();
    await app.home.openSettings();
    for (const row of ['Оформление', 'Правила по умолчанию', 'Что нового']) {
      await app.settings.open(row);
      // «Что нового» — история релизов, ее не переводим.
      if (row !== 'Что нового') expect(await app.untranslated(), row).toEqual([]);
      await app.back();
    }
  });
});

test.describe('язык по умолчанию', () => {
  test.use({ locale: 'uk-UA' });

  test('украинский телефон → приложение сразу по-украински; выбор «Русский» сильнее', async ({ app }) => {
    app.useLang('uk');
    await app.open();
    await expect(app.page.getByRole('button', { name: '+ Нова партія' })).toBeVisible();
    await app.home.openSettings();
    await app.settings.language('ru');
    await app.restart();
    await expect(app.page.getByRole('button', { name: '+ Новая партия' })).toBeVisible();
  });
});
