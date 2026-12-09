// Page objects приёмочных тестов: спека читается как сценарий игрока,
// а все «как найти кнопку» собраны здесь. Поменялась вёрстка — правим только этот файл.

import { expect, test as base, type Locator, type Page } from '@playwright/test';
import type { Match, Rules } from '../../src/domain/types';
import type { AppSettings } from '../../src/store';

const STORAGE_KEY = 'deberts-notes';

/** Сохранённое состояние приложения (то, что лежит в localStorage). */
export interface SavedState {
  matches?: Match[];
  settings?: Partial<AppSettings>;
  themeId?: string;
  defaultRules?: Rules;
}

/** Окна подтверждения и меню действий. */
class Dialogs {
  constructor(private page: Page) {}
  get confirm(): Locator {
    return this.page.getByRole('alertdialog');
  }
  async accept(okLabel: string) {
    await this.confirm.getByRole('button', { name: okLabel, exact: true }).click();
    await expect(this.confirm).toBeHidden();
  }
  async cancel() {
    await this.confirm.getByRole('button', { name: 'Отмена', exact: true }).click();
    await expect(this.confirm).toBeHidden();
  }
}

class HomePage {
  constructor(private page: Page, private dialogs: Dialogs) {}
  async expectOpen() {
    await expect(this.page.getByText('записка для пары на пару')).toBeVisible();
  }
  async expectNoCurrentMatch() {
    await this.expectOpen();
    await expect(this.page.getByText('Текущая партия')).toBeHidden();
  }
  async expectCurrentScore(a: number, b: number) {
    await expect(this.page.locator('.big-score')).toHaveText([String(a), String(b)]);
  }
  async newMatch() {
    await this.page.getByRole('button', { name: '+ Новая партия' }).click();
  }
  async continueMatch() {
    await this.page.getByRole('button', { name: 'Продолжить' }).click();
  }
  async openSettings() {
    await this.page.getByRole('button', { name: 'Настройки' }).click();
  }
  async openHistory() {
    await this.page.getByRole('button', { name: 'Все', exact: true }).click();
  }
  /** Удаляет партию крестиком (n-я по порядку на экране, с нуля) и подтверждает. */
  async deleteMatch(n = 0) {
    await this.page.getByRole('button', { name: 'Удалить партию' }).nth(n).click();
    await this.dialogs.accept('Удалить');
  }
  get recent(): Locator {
    return this.page.locator('.card.list').last();
  }
}

class NewMatchPage {
  constructor(private page: Page) {}
  private group(label: string) {
    return this.page.getByRole('group', { name: label });
  }
  async teamName(n: 1 | 2, name: string) {
    await this.page.getByLabel(`Команда ${n}`).fill(name);
  }
  async playTo(target: number) {
    await this.group('Играем до').getByRole('button', { name: String(target), exact: true }).click();
  }
  async firstDealer(team: string) {
    await this.group('Первыми сдают').getByRole('button', { name: team, exact: true }).click();
  }
  async openRules() {
    await this.page.getByRole('button', { name: 'Изменить ›' }).click();
  }
  async start() {
    await this.page.getByRole('button', { name: 'Начать партию' }).click();
  }
}

class RulesPage {
  constructor(private page: Page) {}
  /** Тумблер по подписи: «Сотня — 5 подряд», «Можно закрыть досрочно», «Можно записать и сдачу». */
  toggle(label: string): Locator {
    return this.page.getByRole('button', { name: label, exact: true });
  }
  async set(label: string, on: boolean) {
    const t = this.toggle(label);
    if ((await t.getAttribute('aria-pressed')) !== String(on)) await t.click();
    await expect(t).toHaveAttribute('aria-pressed', String(on));
  }
  /** Степпер по подписи: «Штраф за бэйты», «На каком бэйте штраф», «Штраф за лыжу», «Штраф по умолчанию». */
  async step(label: string, direction: 'Больше' | 'Меньше', times = 1) {
    const btn = this.page.getByRole('group', { name: label }).getByRole('button', { name: direction });
    for (let i = 0; i < times; i++) await btn.click();
  }
  async preset(name: 'Клабор' | 'Харьков') {
    await this.page.getByRole('group', { name: 'Пресет правил' }).getByRole('button', { name }).click();
  }
  async save() {
    await this.page.getByRole('button', { name: 'Сохранить' }).click();
  }
}

class SheetPage {
  constructor(private page: Page, private dialogs: Dialogs) {}
  async expectOpen() {
    await expect(this.page.locator('.score-header')).toBeVisible();
  }
  /** Счёт в шапке записки. */
  async expectScore(a: number, b: number) {
    await expect(this.page.locator('.score-card__total')).toHaveText([String(a), String(b)]);
  }
  async expectSubtitle(text: string | RegExp) {
    await expect(this.page.locator('.topbar__subtitle')).toHaveText(text);
  }
  async expectTitle(text: string) {
    await expect(this.page.locator('.topbar__title')).toHaveText(text);
  }
  /** Сдачи в записке (кнопки строк). */
  get rows(): Locator {
    return this.page.getByRole('button', { name: /^Сдача \d+, исправить$/ });
  }
  /** Число записанных сдач: в «Как на бумаге» строка сдачи есть в обоих столбиках. */
  async expectHands(count: number) {
    if (count === 0) return expect(this.page.getByText('Пока ни одной сдачи')).toBeVisible();
    await expect(this.page.getByRole('button', { name: `Сдача ${count}, исправить` }).first()).toBeVisible();
    await expect(this.page.getByRole('button', { name: `Сдача ${count + 1}, исправить` })).toHaveCount(0);
  }
  /** Сама записка — в любом формате. */
  get ledger(): Locator {
    return this.page.locator('.ledger, .paper');
  }
  baitDots(team: 0 | 1): Locator {
    return this.page.locator('.bait-dots').nth(team);
  }
  async addHand() {
    await this.page.getByRole('button', { name: '+ Сдача' }).click();
  }
  async editHand(n: number) {
    await this.page.getByRole('button', { name: `Сдача ${n}, исправить` }).first().click();
  }
  async openMenu() {
    await this.page.getByRole('button', { name: /^Ещё/ }).click();
    await expect(this.menu).toBeVisible();
  }
  get menu(): Locator {
    return this.page.getByRole('dialog', { name: 'Действия' });
  }
  menuItem(name: string): Locator {
    return this.menu.getByRole('button', { name: new RegExp(`^${name}`) });
  }
  /** ⋯ → «Отменить последнюю сдачу». */
  async undoLastHand() {
    await this.openMenu();
    await this.menuItem('Отменить последнюю сдачу').click();
  }
  /** ⋯ → «Удалить партию» → подтвердить. */
  async deleteMatch() {
    await this.openMenu();
    await this.menuItem('Удалить партию').click();
    await this.dialogs.accept('Удалить');
  }
  async finish() {
    await this.page.getByRole('button', { name: 'Завершить партию' }).click();
  }
}

type Special = 'Бэйт' | 'Лыжа' | 'Штраф' | 'Партия!';

class HandPage {
  constructor(private page: Page) {}
  private group(label: string) {
    return this.page.getByRole('group', { name: label });
  }
  private word(team: string): Locator {
    return this.page.locator('.combo-team').filter({ has: this.page.locator('.combo-team__head b', { hasText: new RegExp(`^${team}$`) }) });
  }
  async expectOpen(n: number) {
    await expect(this.page.locator('.topbar__title')).toHaveText(`Сдача ${n}`);
  }
  async playing(team: string) {
    await this.group('Кто играл').getByRole('button', { name: team, exact: true }).click();
  }
  /** Добавляет комбинацию команде: «Терц», «Полтина», «Сотня» (повторный вызов — ещё одна). */
  async combo(team: string, kind: 'Терц' | 'Полтина' | 'Сотня') {
    await this.comboChip(team, kind).click();
  }
  comboChip(team: string, kind: string): Locator {
    return this.word(team).getByRole('button', { name: new RegExp(`^${kind}( \\d+$|:)`) });
  }
  async bella(team: string) {
    await this.word(team).getByRole('button', { name: 'Белла 20' }).click();
  }
  /** Чип особого случая — по началу названия («Лыжа у Мы» тоже «Лыжа»). */
  special(name: Special): Locator {
    return this.page.locator('.chip--dashed').filter({ hasText: new RegExp(`^${name.replace('!', '\\!')}`) });
  }
  async tap(name: Special, times = 1) {
    for (let i = 0; i < times; i++) await this.special(name).click();
  }
  /** Поле очков (оно на экране одно — у команды, чьи очки вводим). */
  get pointsInput(): Locator {
    return this.page.locator('.entry-input');
  }
  async points(value: number | string) {
    await this.pointsInput.fill(String(value));
  }
  async enterFor(team: string) {
    await this.page.getByRole('button', { name: `Вводить очки команды ${team}` }).click();
  }
  async penaltyTo(team: string) {
    await this.group('Кому штраф').getByRole('button', { name: `Штраф ${team}` }).click();
  }
  async penaltyKind(kind: 'Пересдача' | 'Записать сдачу') {
    await this.group('Что со сдачей').getByRole('button', { name: kind }).click();
  }
  async closedBy(team: string) {
    await this.group('Кто закрыл партию').getByRole('button', { name: `Закрыли ${team}` }).click();
  }
  async key(digits: string) {
    for (const d of digits) await this.group('Цифры').getByRole('button', { name: d, exact: true }).click();
  }
  get keypad(): Locator {
    return this.group('Цифры');
  }
  get result(): Locator {
    return this.page.locator('.result');
  }
  get hint(): Locator {
    return this.page.locator('.form-hint');
  }
  get gameBadge(): Locator {
    return this.page.locator('.topbar .badge');
  }
  get saveButton(): Locator {
    return this.page.getByRole('button', { name: /^(Записать|Сохранить)$/ });
  }
  async save() {
    await this.saveButton.click();
  }
  async remove() {
    await this.page.getByRole('button', { name: 'Удалить сдачу' }).click();
  }
  async cancel() {
    await this.page.getByRole('button', { name: 'Отмена', exact: true }).click();
  }
}

class SettingsPage {
  constructor(private page: Page) {}
  /** Строка настроек по названию: «Формат счёта», «Значки», «Шрифт», «Оформление»… */
  row(label: string): Locator {
    return this.page.locator('.list-row').filter({ has: this.page.locator('.list-row__text', { hasText: new RegExp(`^${label}`) }) });
  }
  async open(label: string) {
    await this.row(label).click();
  }
  /** Вариант на экранах «Формат счёта» / «Значки» / «Шрифт» — по названию. */
  option(title: string): Locator {
    return this.page.locator('button.list-row').filter({ hasText: new RegExp(`^${title}`) });
  }
  async choose(title: string) {
    await this.option(title).click();
    await expect(this.option(title)).toHaveAttribute('aria-pressed', 'true');
  }
  theme(title: string): Locator {
    return this.page.locator('.theme-card').filter({ hasText: title });
  }
  async chooseTheme(title: string) {
    await this.theme(title).click();
    await expect(this.theme(title)).toHaveAttribute('aria-pressed', 'true');
  }
  async toggle(label: string, on: boolean) {
    const t = this.page.getByRole('button', { name: label, exact: true });
    if ((await t.getAttribute('aria-pressed')) !== String(on)) await t.click();
    await expect(t).toHaveAttribute('aria-pressed', String(on));
  }
}

/** Всё приложение глазами игрока. */
export class App {
  readonly dialogs: Dialogs;
  readonly home: HomePage;
  readonly newMatch: NewMatchPage;
  readonly rules: RulesPage;
  readonly sheet: SheetPage;
  readonly hand: HandPage;
  readonly settings: SettingsPage;

  constructor(readonly page: Page) {
    this.dialogs = new Dialogs(page);
    this.home = new HomePage(page, this.dialogs);
    this.newMatch = new NewMatchPage(page);
    this.rules = new RulesPage(page);
    this.sheet = new SheetPage(page, this.dialogs);
    this.hand = new HandPage(page);
    this.settings = new SettingsPage(page);
  }

  /** Открывает приложение. saved — что «уже лежит» в памяти телефона (партии, настройки, тема). */
  async open(saved?: SavedState) {
    await this.page.goto('/');
    if (saved) {
      await this.page.evaluate(([key, state]) => localStorage.setItem(key!, state!), [STORAGE_KEY, JSON.stringify({ state: saved, version: 1 })]);
      await this.page.reload();
    }
    await this.home.expectOpen();
  }

  /** «Перезапуск» приложения: данные должны остаться. */
  async restart() {
    await this.page.reload();
    await this.home.expectOpen();
  }

  /** Стрелка «Назад» в шапке (в Telegram её заменяет системная кнопка). */
  async back() {
    await this.page.getByRole('button', { name: 'Назад' }).click();
  }

  /** Быстрый путь: Главная → Новая партия → (настроить) → Начать. */
  async startMatch(setup?: (app: App) => Promise<void>) {
    await this.home.newMatch();
    await setup?.(this);
    await this.newMatch.start();
    await this.sheet.expectOpen();
  }

  /** Записывает обычную сдачу: кто играл и сколько набрал (итогом, с «за слово»). */
  async playHand(playing: string, points: number) {
    await this.sheet.addHand();
    await this.hand.playing(playing);
    await this.hand.points(points);
    await this.hand.save();
  }

  /** Значение CSS-токена темы (--dn-bg и т.п.). */
  token(name: string): Promise<string> {
    return this.page.evaluate((n) => document.documentElement.style.getPropertyValue(n), name);
  }

  /** Что сейчас сохранено в памяти телефона. */
  saved(): Promise<SavedState> {
    return this.page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '{"state":{}}').state, STORAGE_KEY);
  }
}

export const test = base.extend<{ app: App }>({
  app: async ({ page, baseURL }, use) => {
    // Наружу не ходим: скрипт Telegram и шрифты Google в тестах не нужны и не должны на них влиять.
    await page.route('**/*', (route) => (route.request().url().startsWith(baseURL!) ? route.continue() : route.abort()));
    // Системные alert («Скоро: …») не должны подвешивать тест.
    page.on('dialog', (d) => void d.dismiss());
    const app = new App(page);
    await use(app);
  },
});

export { expect };
