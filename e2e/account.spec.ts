import { ALICE, ApiStub, INIT_DATA, openInTelegram } from './support/account';
import { expect, test } from './support/app';

// Вход через Telegram, аватарка на главной, профиль, выход и режимы онлайн/офлайн.
// Проект `backend` (playwright.config.ts): сборка с VITE_API_URL, сервер — заглушка ApiStub.

test.describe('аккаунт в Telegram', () => {
  test('тихий вход → аватарка на главной → профиль «в сети» → выход → снова значок приложения', async ({ app, page }) => {
    const api = await ApiStub.install(page);
    await openInTelegram(page);
    await app.open();

    await expect(app.profile.avatar).toBeVisible();
    await expect(app.profile.brand).toHaveCount(0);
    await app.profile.expectAvatarMode('online');
    expect(api.calls[0]).toMatchObject({ method: 'POST', path: '/v1/auth/telegram', body: { initData: INIT_DATA } });
    expect(await app.profile.savedSession()).toMatchObject({ token: 'e2e-token', userId: ALICE.id });

    await app.profile.open();
    await app.profile.expectSignedIn('Alice Doe', 'alice');
    await app.profile.expectPhoto();
    await expect(app.profile.status).toHaveText(app.t('в сети'));
    await expect(page.getByText(app.t('Последняя синхронизация'))).toBeVisible();

    await app.profile.signOut();
    await expect(app.profile.signedOutHint).toBeVisible();
    await expect(app.profile.signInButton).toBeVisible();
    expect(await app.profile.savedSession()).toBeNull();

    await app.profile.back();
    await app.home.expectOpen();
    await expect(app.profile.avatar).toHaveCount(0);
    await expect(app.profile.brand).toBeVisible();

    // Перезапуск после выхода — тихо не входим.
    const before = api.calls.length;
    await app.restart();
    await expect(app.profile.brand).toBeVisible();
    expect(api.calls.length).toBe(before);
  });

  test('после выхода «Войти через Telegram» входит снова', async ({ app, page }) => {
    await ApiStub.install(page);
    await openInTelegram(page);
    await app.open();
    await app.profile.open();
    await app.profile.signOut();
    await app.profile.signInButton.click();
    await app.profile.expectSignedIn('Alice Doe', 'alice');
    await expect(app.profile.status).toHaveText(app.t('в сети'));
  });

  test('офлайн: сеть пропала — «нет связи», профиль и игра работают; сеть вернулась — снова «в сети»', async ({ app, page, context }) => {
    const api = await ApiStub.install(page);
    await openInTelegram(page);
    await app.open();
    await app.profile.expectAvatarMode('online');

    await context.setOffline(true);
    await app.profile.expectAvatarMode('online-no-network');
    await app.profile.open();
    await app.profile.expectSignedIn('Alice Doe', 'alice');
    await expect(app.profile.status).toHaveText(app.t('нет связи — изменения сохранятся'));

    // Без сети партия ведётся как обычно.
    await app.profile.back();
    await app.startMatch();
    await app.playHand('Мы', 100);
    await app.sheet.expectScore(100, 62);

    await context.setOffline(false);
    await app.profile.back();
    await app.profile.expectAvatarMode('online');
    expect(api.paths()).toContain('GET /v1/health');
  });

  test('сервер недоступен при запуске — профиль из памяти телефона, «нет связи»; сервер ожил — «в сети»', async ({ app, page }) => {
    const api = await ApiStub.install(page);
    await openInTelegram(page);
    await app.open();
    await app.profile.expectAvatarMode('online');

    api.down = true;
    await app.restart();
    await app.profile.expectAvatarMode('online-no-network');
    await expect(app.profile.avatar.locator('img, .avatar__initials')).toBeVisible();

    api.down = false;
    // Проверка /v1/health с паузой (первая — через 2 с).
    await expect(async () => app.profile.expectAvatarMode('online')).toPass({ timeout: 10_000 });
  });

  test('вход не удался (сервер с ошибкой) — без аватарки, игра работает; в профиле — «не получилось»', async ({ app, page }) => {
    const api = await ApiStub.install(page);
    api.authError = { status: 500, code: 'misconfigured' };
    await openInTelegram(page);
    await app.open();
    await expect.poll(() => api.paths()).toContain('POST /v1/auth/telegram');
    await expect(app.profile.brand).toBeVisible();

    await app.home.openSettings();
    await app.profile.settingsRow.click();
    await expect(page.getByText(app.t('Не получилось войти — проверьте интернет и попробуйте ещё раз.'))).toBeVisible();
  });
});

test.describe('аккаунт вне Telegram', () => {
  test('сервер настроен, но браузер: запросов нет, на главной значок приложения; профиль — «откройте в Telegram»', async ({ app, page }) => {
    const api = await ApiStub.install(page);
    await app.open();
    await expect(app.profile.brand).toBeVisible();
    await expect(app.profile.avatar).toHaveCount(0);

    await app.home.openSettings();
    await expect(app.profile.settingsRow).toContainText(app.t('не выполнен вход'));
    await app.profile.settingsRow.click();
    await app.profile.expectOpen();
    await expect(app.profile.openInTelegramHint).toBeVisible();
    await expect(app.profile.signInButton).toHaveCount(0);
    expect(api.calls).toEqual([]);
  });
});
