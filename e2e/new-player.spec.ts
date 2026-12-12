import { hands, match } from '../src/test/builders';
import { expect, test, type App } from './support/app';

// Что видит новый игрок — и игрок прошлой версии после разового сброса настроек (0.84.0).
// Остальные сценарии идут на настройках E2E_SETTINGS (см. App.open).

/** Настройки → строки показывают набор нового игрока. */
async function expectNewPlayerSettings(app: App) {
  const rows: [string, string][] = [
    ['Правила по умолчанию', 'Клабор'],
    ['Серии партий', 'выключены'],
    ['Ввод сдачи', 'Номером игры'],
    ['Счёт вверху', 'Авто'],
    ['Порядок сдач', 'Новые снизу'],
    ['Формат счёта', 'Прибавка над итогом'],
    ['Расположение цифр', 'По центру'],
    ['Кто сдавал', 'Номером сбоку'],
    ['Значки', 'Игривые'],
    ['Шрифт', 'Neucha'],
    ['Оформление', 'Как в Telegram'],
  ];
  for (const [row, value] of rows) await expect(app.settings.row(row)).toContainText(app.t(value));
  const toggles: [string, boolean][] = [
    ['Вибрация при записи', true],
    ['Своя цифровая клавиатура', true],
    ['Голосовой ввод', false],
    ['Экран не гаснет в партии', true],
    ['Спрашивать перед «Отменить»', false],
    ['Отправлять анонимную статистику', true],
  ];
  for (const [label, on] of toggles) {
    await expect(app.page.getByRole('button', { name: app.t(label) })).toHaveAttribute('aria-pressed', String(on));
  }
}

test('новый игрок: настройки по умолчанию; сдача — номером игры на своей клавиатуре', async ({ app }) => {
  await app.openAsNewPlayer();
  await expect(app.page.locator('html')).not.toHaveClass(/theme-newyear/);
  await app.home.openSettings();
  await expectNewPlayerSettings(app);
  await app.back();

  await app.home.newMatch();
  await app.newMatch.start();
  await app.sheet.addHand();
  await expect(app.page.getByTestId('game-picker')).toBeVisible();
  await expect(app.page.locator('.combo-team')).toHaveCount(0);
  await expect(app.hand.keypad).toBeVisible();
  await app.hand.playing('Мы');
  await app.hand.key('100');
  await app.hand.save();
  await app.sheet.expectScore(100, 62);
});

test('игрок прошлой версии: настройки разово сброшены к новым, партии и язык остались; дальше выбор сохраняется', async ({ app }) => {
  await app.openAsNewPlayer({
    matches: [match([hands.made()])],
    themeId: 'newyear',
    settings: { haptics: false, confirmUndo: true, showKeypad: false, wordInput: 'combos', markStyle: 'line', ledgerFormat: 'paper', ledgerFont: 'mono',
      newestFirst: true, keepAwake: false, voiceInput: true, seriesEnabled: true, themeReset: 1, nextDealerReset: 1, language: 'ru' },
  });
  await expect(app.page.locator('html')).not.toHaveClass(/theme-newyear/);
  await app.home.openSettings();
  await expectNewPlayerSettings(app);
  await app.back();
  await app.home.continueMatch();
  await app.back();

  // Сброс — один раз: выбрали своё — после перезапуска оно на месте.
  await app.home.openSettings();
  await app.settings.open('Значки');
  await app.settings.choose('Линейные');
  await app.back();
  await app.back();
  await app.restart();
  await app.home.openSettings();
  await expect(app.settings.row('Значки')).toContainText('Линейные');
});
