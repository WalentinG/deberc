import { expect, test } from './support/app';

// Справка: Настройки → «Помощник для спорных сдач» и соседние справочные экраны.

test.describe('справка', () => {
  test('помощник для спорных сдач: открыть из настроек, прочитать ответ, вернуться', async ({ app }) => {
    await app.open();
    await app.home.openSettings();
    await app.settings.open('Помощник для спорных сдач');
    await app.help.expectOpen('Спорные сдачи');
    await app.help.expectCollapsed('renounce');

    await app.help.toggle('renounce');
    await app.help.expectAnswered('renounce');
    await expect(app.help.answer('renounce')).toContainText('Кнопка «Штраф»');

    // Другой вопрос — прежний ответ сворачивается.
    await app.help.toggle('equal');
    await app.help.expectAnswered('equal');
    await app.help.expectCollapsed('renounce');

    await app.back();
    await expect(app.settings.row('Помощник для спорных сдач')).toBeVisible();

    // Соседние экраны справки открываются и ведут в помощник.
    await app.settings.open('Правила деберца и клабора');
    await app.help.expectOpen('Правила деберца и клабора');
    await expect(app.page.getByText('Козырный валет — 20, козырная девятка — 14.')).toBeVisible();
    await app.settings.open('Помощник для спорных сдач');
    await app.help.expectOpen('Спорные сдачи');
    await app.back();
    await app.back();
    await app.settings.open('Как вести записку');
    await app.help.expectOpen('Как вести записку');
    await app.back();
    await app.back();
    await app.home.expectOpen();
  });

  test('первый запуск: «Как вести записку» прямо с главной, после первой партии ссылки нет', async ({ app }) => {
    await app.open();
    await app.home.openHelp();
    await app.help.expectOpen('Как вести записку');
    await app.back();
    await app.home.expectOpen();

    await app.startMatch();
    await app.back();
    await app.home.expectCurrentScore(0, 0);
    await expect(app.page.getByRole('button', { name: 'Как вести записку' })).toBeHidden();
  });
});
