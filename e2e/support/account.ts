// Аккаунт в приемочных тестах: «Telegram» (заглушка WebApp с initData), сервер-заглушка через page.route
// и page object экрана «Профиль». Спеки аккаунта идут в проекте `backend` — против сборки с VITE_API_URL = API_URL
// (см. playwright.config.ts).

import { expect, type Browser, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { t as L } from '../../src/i18n';
import type { SyncRequest } from '../../src/api/client';
import { memorySyncServer, type MemorySyncServer } from '../../src/test/syncServer';

/** Адрес API в e2e-сборке (такой же — в playwright.config.ts). Хоста нет: все запросы ловит ApiStub. */
export const API_URL = 'https://api.klabor.test';
export const INIT_DATA = 'query_id=AAE&user=%7B%22id%22%3A111%7D&auth_date=1765368000&hash=e2e';

export interface E2EUser {
  id: number;
  firstName: string;
  lastName: string | null;
  username: string | null;
  photoUrl: string | null;
}

export const ALICE: E2EUser = { id: 111, firstName: 'Alice', lastName: 'Doe', username: 'alice', photoUrl: `${API_URL}/userpic/alice.svg` };

export const BOB: E2EUser = { id: 222, firstName: 'Bob', lastName: null, username: 'bob', photoUrl: `${API_URL}/userpic/bob.svg` };

/** Открываем приложение «внутри Telegram»: до загрузки страницы подставляет window.Telegram.WebApp с initData. */
export async function openInTelegram(page: Page, user: E2EUser = ALICE): Promise<void> {
  await page.addInitScript(
    ([initData, id, firstName]) => {
      const back: (() => void)[] = [];
      (window as unknown as { __tgBack: () => void }).__tgBack = () => back.forEach((cb) => cb());
      (window as unknown as { Telegram: unknown }).Telegram = {
        WebApp: {
          initData,
          initDataUnsafe: { user: { id, first_name: firstName } },
          colorScheme: 'light',
          themeParams: {},
          ready: () => {},
          expand: () => {},
          // Старый клиент: без облака, полноэкранного режима и всплывающих окон — проверяем только вход.
          isVersionAtLeast: () => false,
          onEvent: () => {},
          offEvent: () => {},
          BackButton: {
            show: () => {},
            hide: () => {},
            onClick: (cb: () => void) => back.push(cb),
            offClick: (cb: () => void) => back.splice(back.indexOf(cb) >>> 0, 1),
          },
          HapticFeedback: { impactOccurred: () => {}, notificationOccurred: () => {}, selectionChanged: () => {} },
        },
      };
    },
    [INIT_DATA, user.id, user.firstName] as const,
  );
}

/** Профиль, как его отдает сервер. */
const profileJson = (u: E2EUser) => ({
  ...u,
  languageCode: 'ru',
  isPremium: false,
  allowsWriteToPm: true,
  createdAt: '2026-12-01T12:00:00.000Z',
  lastSeenAt: '2026-12-10T12:00:00.000Z',
});

/**
 * Сервер-заглушка по контракту docs/API.md: /v1/health, /v1/auth/telegram, /v1/me, /v1/sync и картинка аватара.
 * down — сервер недоступен (запросы обрываются); authError — вход отвечает ошибкой.
 * syncServer — данные синхронизации в памяти; один и тот же на два «телефона» — передать в install обоим.
 */
export class ApiStub {
  down = false;
  authError: { status: number; code: string } | null = null;
  readonly calls: { method: string; path: string; body: unknown; auth: string | undefined }[] = [];

  private constructor(
    readonly user: E2EUser,
    readonly syncServer: MemorySyncServer,
  ) {}

  static async install(page: Page, user: E2EUser = ALICE, syncServer: MemorySyncServer = memorySyncServer()): Promise<ApiStub> {
    const stub = new ApiStub(user, syncServer);
    syncServer.addUser({ id: user.id, firstName: user.firstName, lastName: user.lastName, username: user.username, photoUrl: user.photoUrl });
    // Маршрут добавлен после общего «наружу не ходим» из фикстуры — он главнее.
    await page.route(`${API_URL}/**`, async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.pathname.startsWith('/userpic/')) {
        return route.fulfill({
          contentType: 'image/svg+xml',
          body: '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#7a9"/></svg>',
        });
      }
      stub.calls.push({ method: req.method(), path: url.pathname, body: req.postDataJSON() as unknown, auth: req.headers().authorization });
      if (stub.down) return route.abort('internetdisconnected');
      const json = (status: number, body: unknown) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
      switch (url.pathname) {
        case '/v1/health':
          return json(200, { ok: true, version: '0.1.0' });
        case '/v1/auth/telegram':
          if (stub.authError) return json(stub.authError.status, { error: { code: stub.authError.code, message: 'e2e' } });
          return json(200, { token: 'e2e-token', expiresAt: new Date(Date.now() + 30 * 864e5).toISOString(), user: profileJson(stub.user) });
        case '/v1/sync':
          if (req.headers().authorization !== 'Bearer e2e-token') return json(401, { error: { code: 'unauthorized', message: 'e2e' } });
          return json(200, stub.syncServer.handle(req.postDataJSON() as SyncRequest, stub.user.id));
        case '/v1/me':
          if (req.headers().authorization !== 'Bearer e2e-token') return json(401, { error: { code: 'unauthorized', message: 'e2e' } });
          return json(200, { user: profileJson(stub.user) });
        default: {
          // Общий доступ: /v1/invites, /v1/access, /v1/members, /v1/people, /v1/shared — тем же сервером в памяти.
          if (req.headers().authorization !== 'Bearer e2e-token') return json(401, { error: { code: 'unauthorized', message: 'e2e' } });
          const r = stub.syncServer.route(req.method(), url.pathname, req.postDataJSON() as unknown, stub.user.id);
          return r ? json(r.status, r.body) : json(404, { error: { code: 'not_found', message: 'e2e' } });
        }
      }
    });
    return stub;
  }

  paths(): string[] {
    return this.calls.map((c) => `${c.method} ${c.path}`);
  }
}

/** Главная (аватарка) и экран «Профиль». */
export class ProfilePage {
  constructor(private page: Page) {}

  /** Аватарка в шапке главной (на месте значка приложения). */
  get avatar(): Locator {
    return this.page.locator('.home-head').getByRole('button', { name: L('Профиль'), exact: true });
  }
  /** Значок приложения в шапке главной — когда не вошли. */
  get brand(): Locator {
    return this.page.locator('.home-head .brand');
  }
  /** Точка режима на аватарке: online / online-no-network / offline. */
  async expectAvatarMode(mode: 'online' | 'online-no-network' | 'offline') {
    await expect(this.avatar.locator('[data-connection]')).toHaveAttribute('data-connection', mode);
  }
  async open() {
    await this.avatar.click();
    await this.expectOpen();
  }
  async expectOpen() {
    await expect(this.page.locator('.topbar__title', { hasText: L('Профиль') })).toBeVisible();
  }
  async expectSignedIn(name: string, username: string) {
    await expect(this.page.locator('.profile-card__name')).toHaveText(name);
    await expect(this.page.getByText(`@${username}`, { exact: true })).toBeVisible();
  }
  get status(): Locator {
    return this.page.getByTestId('connection-status');
  }
  /** Фото из Telegram в карточке профиля загрузилось. */
  async expectPhoto() {
    const img = this.page.locator('.profile-card .avatar__img');
    await expect(img).toBeVisible();
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
  }
  /** «Выйти на этом телефоне» → подтвердить. */
  async signOut() {
    await this.page.getByRole('button', { name: L('Выйти на этом телефоне'), exact: true }).click();
    await this.page.getByRole('alertdialog').getByRole('button', { name: L('Выйти'), exact: true }).click();
  }
  get signInButton(): Locator {
    return this.page.getByRole('button', { name: L('Войти через Telegram'), exact: true });
  }
  get signedOutHint(): Locator {
    return this.page.getByText(L('Вы не вошли'), { exact: true });
  }
  get openInTelegramHint(): Locator {
    return this.page.getByText(L('Войти можно, открыв приложение в Telegram.'), { exact: true });
  }
  /** Настройки → Аккаунт → Профиль. */
  get settingsRow(): Locator {
    return this.page.getByRole('button', { name: new RegExp(`^${L('Профиль')}`) });
  }
  /** «Назад»: в Telegram — системная кнопка (заглушка), в браузере — стрелка. */
  async back() {
    const inTelegram = await this.page.evaluate(() => Boolean((window as unknown as { Telegram?: unknown }).Telegram));
    if (inTelegram) await this.page.evaluate(() => (window as unknown as { __tgBack: () => void }).__tgBack());
    else await this.page.getByRole('button', { name: L('Назад'), exact: true }).click();
  }
  /** Строка «Последняя синхронизация» (с подсказкой «не синхронизировано (N)»). */
  get syncRow(): Locator {
    return this.page.locator('.list-row', { hasText: L('Последняя синхронизация') });
  }
  /** «Синхронизировать сейчас». */
  async syncNow() {
    await this.page.getByRole('button', { name: L('Синхронизировать сейчас'), exact: true }).click();
  }
  /** Что лежит в localStorage под ключом сессии. */
  savedSession(): Promise<unknown> {
    return this.page.evaluate(() => JSON.parse(localStorage.getItem('dn-auth') ?? 'null') as unknown);
  }
}

/**
 * Второй «телефон» того же игрока: отдельный браузерный контекст (свой localStorage), те же настройки экрана,
 * что у проекта, наружу не ходим. Сервер-заглушка — общий с первым телефоном (syncServer).
 */
export async function secondPhone(
  browser: Browser,
  baseURL: string,
  syncServer: MemorySyncServer,
  /** Чей телефон: по умолчанию тот же игрок (Alice); другой — для общего доступа. */
  user: E2EUser = ALICE,
): Promise<{ page: Page; api: ApiStub; context: BrowserContext }> {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    locale: 'ru-RU',
    timezoneId: 'Europe/Kyiv',
    colorScheme: 'light',
  });
  const page = await context.newPage();
  await page.route('**/*', (route) => (route.request().url().startsWith(baseURL) ? route.continue() : route.abort()));
  page.on('dialog', (d) => void d.dismiss());
  const api = await ApiStub.install(page, user, syncServer);
  await openInTelegram(page, user);
  return { page, api, context };
}

/** Общий доступ: экран «Общий доступ» (роль, QR, участники) и «Приглашение». */
export class SharingPage {
  constructor(private page: Page) {}

  /** «Общий доступ» — значком в капсуле или пунктом «⋯». */
  async open() {
    const bar = this.page.getByRole('group', { name: L('Действия') });
    const icon = bar.getByRole('button', { name: L('Общий доступ'), exact: true });
    if (await icon.count()) await icon.click();
    else {
      await bar.getByRole('button', { name: L('Еще'), exact: true }).click();
      await this.page.getByRole('dialog', { name: L('Действия') }).getByRole('button', { name: new RegExp(`^${L('Общий доступ')}`) }).click();
    }
    await expect(this.page.locator('.topbar__title', { hasText: L('Общий доступ') })).toBeVisible();
  }
  async role(role: 'Редактор' | 'Зритель') {
    await this.page.getByRole('group', { name: L('Пригласить как') }).getByRole('button', { name: L(role), exact: true }).click();
  }
  /** «Показать QR» → ссылка-приглашение из QR. */
  async showQr(): Promise<string> {
    await this.page.getByRole('button', { name: L('Показать QR'), exact: true }).click();
    const qr = this.page.getByRole('img', { name: L('QR-код приглашения') });
    await expect(qr).toBeVisible();
    return (await qr.getAttribute('data-qr-text'))!;
  }
  /** Код из ссылки t.me/…?startapp=<код>. */
  static code(link: string): string {
    return new URL(link).searchParams.get('startapp')!;
  }
  get members(): Locator {
    return this.page.getByRole('list', { name: L('Участники') }).getByRole('listitem');
  }
  /** Открыть приложение по ссылке-приглашению (как Telegram передает start_param). */
  async openInvite(code: string) {
    await this.page.goto(`/?startapp=${code}`);
    await expect(this.page.locator('.topbar__title', { hasText: L('Приглашение') })).toBeVisible();
  }
  get inviteCard(): Locator {
    return this.page.locator('.invite-card');
  }
  async join() {
    await this.page.getByRole('button', { name: L('Присоединиться'), exact: true }).click();
  }
  /** Метка «Зритель» в записке. */
  get viewerBadge(): Locator {
    return this.page.getByTestId('viewer-badge');
  }
  /** Новая партия: нажали на первое пустое поле игрока и выбрали человека из выпавшего списка «С кем играл». */
  async pickPlayer(name: string) {
    for (let i = 1; i <= 4; i++) {
      const field = this.page.getByLabel(L(`Игрок ${i}`), { exact: true });
      if ((await field.inputValue()) !== '') continue;
      await field.click();
      break;
    }
    await this.page.getByRole('listbox', { name: L('С кем играл') }).getByRole('option', { name, exact: true }).click();
  }
}
