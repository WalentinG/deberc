import { hands, match } from '../src/test/builders';
import { expect, test, type App } from './support/app';

// Что видит новый игрок — и игрок прошлой версии после разового сброса настроек (0.84.0).
// Остальные сценарии идут на настройках E2E_SETTINGS (см. App.open).

/** Глаз на записке → все настройки вида: набор нового игрока. Возвращается на главную. */
async function expectNewPlayerView(app: App) {
  await app.openViewSettings();
  const rows = [
    ['Ввод сдачи', 'Номером игры'],
    ['Порядок сдач', 'Новые сверху'],
    ['Формат счета', 'По кругам'],
    ['Расположение цифр', 'К центру'],
    ['Кто сдавал', 'Номером сбоку'],
    ['Значки', 'Игривые'],
    ['Шрифт', 'Neucha'],
  ] as const;
  for (const [row, value] of rows) await expect(app.settings.row(row)).toContainText(app.t(value));
  await app.back();
  await app.back();
}

/** Настройки → строки показывают набор нового игрока. */
async function expectNewPlayerSettings(app: App, analytics = false) {
  const rows: [string, string][] = [
    ['Правила по умолчанию', 'Клабор'],
    ['Серии партий', 'выключены'],
    ['Оформление', 'Как в Telegram'],
  ];
  for (const [row, value] of rows) await expect(app.settings.row(row)).toContainText(app.t(value));
  const toggles: [string, boolean][] = [
    ['Вибрация при записи', true],
    ['Экран не гаснет в партии', true],
    ['Спрашивать перед «Отменить»', false],
    ['Отправлять анонимную статистику', analytics],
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
  await app.back();
  await expectNewPlayerView(app);
});

test('игрок прошлой версии: настройки разово сброшены к новым, партии и язык остались; дальше выбор сохраняется', async ({ app }) => {
  await app.openAsNewPlayer({
    matches: [match([hands.made()])],
    themeId: 'newyear',
    settings: { haptics: false, confirmUndo: true, wordInput: 'combos', markStyle: 'line', ledgerFormat: 'paper', ledgerFont: 'mono',
      newestFirst: true, keepAwake: false, voiceInput: true, seriesEnabled: true, themeReset: 1, nextDealerReset: 1, language: 'ru' },
  });
  await expect(app.page.locator('html')).not.toHaveClass(/theme-newyear/);
  await app.home.openSettings();
  // Статистику сброс не переключает: у прошлых игроков она как была.
  await expectNewPlayerSettings(app, true);
  await app.back();
  await expectNewPlayerView(app);

  // Сброс — один раз: выбрали свое — после перезапуска оно на месте.
  await app.openViewSettings();
  await app.settings.open('Значки');
  await app.settings.choose('Линейные');
  await app.back();
  await app.back();
  await app.back();
  await app.restart();
  await app.openViewSettings();
  await expect(app.settings.row('Значки')).toContainText('Линейные');
});
