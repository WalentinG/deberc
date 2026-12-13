import { memorySyncServer } from '../src/test/syncServer';
import { ALICE, ApiStub, BOB, openInTelegram, secondPhone, SharingPage } from './support/account';
import { App, expect, test } from './support/app';

// Общий доступ (проект `backend`): два «телефона» разных игроков — Алиса и Боб — с общим сервером-заглушкой.
// Алиса делится партией или круговой ссылкой (QR), Боб открывает приложение по ссылке и присоединяется.

test.describe('общий доступ', () => {
  test('владелец делится круговой как зритель → второй видит все ее партии и не может писать', async ({ app, page, browser, baseURL }) => {
    const server = memorySyncServer();
    await ApiStub.install(page, ALICE, server);
    await openInTelegram(page);
    const share = new SharingPage(page);
    await app.open();
    await app.profile.expectAvatarMode('online');

    await test.step('Алиса: круговая, первая партия до победы, вторая начата', async () => {
      await app.home.newRoundRobin();
      await app.roundRobin.players(['Вася', 'Петя', 'Дима', 'Коля']);
      await app.newMatch.playTo(301);
      await app.roundRobin.start();
      await app.playHand('Вася·Петя', 162, 'Нет, записать так');
      await app.playHand('Вася·Петя', 162, 'Нет, записать так');
      await app.expectEnd('Победа «Вася·Петя»');
      await app.roundRobin.nextPairs.first().click();
      await app.page.getByRole('button', { name: app.t('Начать партию') }).click();
      await app.sheet.expectOpen();
      await app.playHand('Петя·Коля', 100);
      await expect.poll(() => server.matches().length).toBe(2);
    });

    let code = '';
    await test.step('«Общий доступ» в записке партии круговой — ссылка на всю круговую, роль «Зритель»', async () => {
      await share.open();
      await expect(page.locator('.topbar__subtitle')).toContainText(app.t('Круговая'));
      await share.role('Зритель');
      const link = await share.showQr();
      expect(link).toMatch(/^https:\/\/t\.me\/.+\?startapp=\w+$/);
      code = SharingPage.code(link);
    });

    const phone2 = await secondPhone(browser, baseURL!, server, BOB);
    const b = new App(phone2.page);
    const bShare = new SharingPage(phone2.page);

    await test.step('Боб открывает ссылку: кто зовет, что за круговая, роль → «Присоединиться»', async () => {
      await bShare.openInvite(code);
      await expect(bShare.inviteCard).toContainText('Alice Doe зовет вас');
      await expect(bShare.inviteCard).toContainText('круговая: Вася, Петя, Дима, Коля');
      await expect(bShare.inviteCard).toContainText('зритель — только смотрит');
      await bShare.join();
      await b.roundRobin.expectOpen('2 партии · идет');
      await expect(b.roundRobin.rows).toHaveCount(2);
    });

    await test.step('Боб — зритель: ни «+ Сдача», ни «Закончить круговую»; в записке метка «Зритель»', async () => {
      await expect(phone2.page.getByRole('button', { name: app.t('Закончить круговую') })).toHaveCount(0);
      await phone2.page.getByRole('button', { name: app.t('Смотреть партию 2') }).click();
      await b.sheet.expectOpen();
      // Вторая партия: Вася·Дима — Петя·Коля, сыграли Петя·Коля.
      await b.sheet.expectScore(62, 100);
      await expect(bShare.viewerBadge).toBeVisible();
      await expect(b.sheet.addHandButton).toHaveCount(0);
    });

    await test.step('у Алисы в участниках — Боб, зритель', async () => {
      await app.profile.back();
      await share.open();
      await expect(share.members).toHaveCount(2);
      await expect(share.members.nth(1)).toHaveAccessibleName('Bob, зритель');
    });
    await phone2.context.close();
  });

  test('редактор пишет сдачу — она появляется у владельца; выбор игрока по аватарке дает ему доступ', async ({ app, page, browser, baseURL }) => {
    const server = memorySyncServer();
    await ApiStub.install(page, ALICE, server);
    await openInTelegram(page);
    const share = new SharingPage(page);
    await app.open();
    await app.profile.expectAvatarMode('online');

    await app.startMatch();
    await app.playHand('Мы', 100);
    await share.open();
    await share.role('Редактор');
    const code = SharingPage.code(await share.showQr());
    await app.profile.back();
    await app.sheet.expectOpen();

    const phone2 = await secondPhone(browser, baseURL!, server, BOB);
    const b = new App(phone2.page);
    const bShare = new SharingPage(phone2.page);
    await bShare.openInvite(code);
    await expect(bShare.inviteCard).toContainText('партия «Мы — Вы»');
    await expect(bShare.inviteCard).toContainText('редактор — может записывать сдачи');
    await bShare.join();
    await b.sheet.expectOpen();
    await b.sheet.expectScore(100, 62);

    await test.step('Боб записывает сдачу — у Алисы открыта записка, сдача приходит сама', async () => {
      await b.playHand('Вы', 120);
      await b.sheet.expectScore(142, 182);
      await app.sheet.expectScore(142, 182);
    });

    await test.step('Алиса: в новой партии в списке под полем игрока — Боб из «С кем играл»; партия у него появляется', async () => {
      await app.profile.back();
      await app.profile.open();
      await app.profile.syncNow();
      await expect(page.getByRole('list', { name: app.t('С кем играл') })).toContainText('Bob');
      await app.profile.back();
      await app.home.newMatch();
      await app.newMatch.teamName(1, 'Алиса');
      await share.pickPlayer('Alice');
      await share.pickPlayer('Bob');
      await expect(page.getByLabel(app.t('Игрок 2'), { exact: true })).toHaveValue('Bob');
      await app.newMatch.start();
      await app.sheet.expectOpen();
      await expect.poll(() => server.matches().find((m) => (m as { teams?: { A: { name: string } } }).teams?.A.name === 'Алиса')?.id).toBeTruthy();
      const created = server.matches().find((m) => (m as { teams?: { A: { name: string } } }).teams?.A.name === 'Алиса')!;
      expect(server.roleFor('match', created.id as string, BOB.id)).toBe('editor');

      await b.profile.back();
      await b.profile.open();
      await b.profile.syncNow();
      await b.profile.back();
      await expect(phone2.page.getByText('Алиса', { exact: true }).first()).toBeVisible();
    });
    await phone2.context.close();
  });
});
