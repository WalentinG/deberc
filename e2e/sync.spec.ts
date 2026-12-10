import { memorySyncServer } from '../src/test/syncServer';
import { ApiStub, openInTelegram, secondPhone } from './support/account';
import { App, expect, test } from './support/app';

// Синхронизация партий между телефонами одного игрока (проект `backend`, сервер — заглушка ApiStub
// с общим на оба «телефона» хранилищем синхронизации).

test.describe('синхронизация партий', () => {
  test('партия, записанная на одном телефоне, появляется на другом — и обратно', async ({ app, page, browser, baseURL }) => {
    const shared = memorySyncServer();
    await ApiStub.install(page, undefined, shared);
    await openInTelegram(page);
    await app.open();
    await app.profile.expectAvatarMode('online');
    await app.startMatch();
    await app.playHand('Мы', 100);
    await app.sheet.expectScore(100, 62);
    // Сдача уходит сама, после короткой паузы.
    await expect.poll(() => shared.matches().length).toBe(1);
    await expect.poll(() => shared.hands(shared.matches()[0]!.id as string).length).toBe(1);

    const phone2 = await secondPhone(browser, baseURL!, shared);
    const b = new App(phone2.page);
    await b.open();
    await b.home.expectCurrentScore(100, 62);

    // Второй телефон записал сдачу — первый получает её по «Синхронизировать сейчас».
    await b.home.continueMatch();
    await b.playHand('Вы', 120);
    await b.sheet.expectScore(142, 182);
    await expect.poll(() => shared.hands(shared.matches()[0]!.id as string).length).toBe(2);

    await app.sheet.expectScore(100, 62);
    await app.profile.back();
    await app.profile.open();
    await app.profile.syncNow();
    await expect(app.profile.syncRow).toContainText(app.t('только что'));
    await app.profile.back();
    await app.home.expectCurrentScore(142, 182);
    await phone2.context.close();
  });

  test('офлайн: сдачи копятся («не синхронизировано»), связь вернулась — уходят сами; партия переживает перезапуск', async ({
    app,
    page,
    context,
  }) => {
    const api = await ApiStub.install(page);
    await openInTelegram(page);
    await app.open();
    await app.profile.expectAvatarMode('online');

    await context.setOffline(true);
    await app.profile.expectAvatarMode('online-no-network');
    await app.startMatch();
    await app.playHand('Мы', 100);
    await app.playHand('Вы', 90);
    await app.sheet.expectScore(172, 152);
    expect(api.syncServer.matches()).toEqual([]);

    await app.profile.back();
    await app.profile.open();
    await expect(app.profile.syncRow).toContainText(app.t('не синхронизировано (3)'));

    await context.setOffline(false);
    await expect(app.profile.syncRow).not.toContainText(app.t('не синхронизировано'), { timeout: 10_000 });
    expect(api.syncServer.matches()).toHaveLength(1);
    expect(api.syncServer.hands(api.syncServer.matches()[0]!.id as string)).toHaveLength(2);

    await app.restart();
    await app.home.expectCurrentScore(172, 152);
  });
});
