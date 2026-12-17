// Page objects приемочных тестов: спека читается как сценарий игрока,
// а все «как найти кнопку» собраны в page objects по экранам — e2e/support/pages/*.ts (hand.ts — ввод сдачи, sheet.ts — записка…).
// Здесь — только App: собирает их и держит общее (открыть приложение, язык, итоги партии). Поменялась верстка — правим page object экрана.

import { expect, test as base, type Locator, type Page } from '@playwright/test';
import type { Match, Rules } from '../../src/domain/types';
import { setLang, t as L, type Lang } from '../../src/i18n';
import type { AppSettings } from '../../src/store';
import { ProfilePage } from './account';
import { Dialogs } from './pages/dialogs';
import { HomePage } from './pages/home';
import { NewMatchPage } from './pages/newMatch';
import { SeriesPage } from './pages/series';
import { RoundRobinPage } from './pages/roundRobin';
import { RulesPage } from './pages/rules';
import { SheetPage } from './pages/sheet';
import { HandPage } from './pages/hand';
import { SettingsPage } from './pages/settings';
import { HelpPage } from './pages/help';
import { ShareImagePage } from './pages/shareImage';

import type { SkiAnswer } from './pages/hand';

export type { SkiAnswer };

const STORAGE_KEY = 'deberts-notes';

/** Сохраненное состояние приложения (то, что лежит в localStorage). */
export interface SavedState {
  matches?: Match[];
  settings?: Partial<AppSettings>;
  themeId?: string;
  defaultRules?: Rules;
}

/** Настройки, на которых идут сценарии (см. App.open): прежний набор нового игрока — до 0.84.0. */
export const E2E_SETTINGS: Partial<AppSettings> = {
  haptics: true,
  confirmUndo: false,
  markStyle: 'line',
  ledgerFormat: 'stacked',
  ledgerAlign: 'center',
  dealerStyle: 'number',
  fullscreen: true,
  colorScheme: 'auto',
  themeReset: 1,
  showNextDealer: true,
  nextDealerReset: 1,
  settingsReset: 1,
};

/** Все приложение глазами игрока. */
export class App {
  readonly dialogs: Dialogs;
  readonly home: HomePage;
  readonly newMatch: NewMatchPage;
  readonly rules: RulesPage;
  readonly sheet: SheetPage;
  readonly hand: HandPage;
  readonly settings: SettingsPage;
  readonly help: HelpPage;
  readonly shareImage: ShareImagePage;
  readonly series: SeriesPage;
  readonly roundRobin: RoundRobinPage;
  /** Аватарка на главной и экран «Профиль» (вход и режимы — e2e/account.spec.ts). */
  readonly profile: ProfilePage;

  constructor(readonly page: Page) {
    this.dialogs = new Dialogs(page);
    this.home = new HomePage(page, this.dialogs);
    this.newMatch = new NewMatchPage(page);
    this.rules = new RulesPage(page);
    this.sheet = new SheetPage(page, this.dialogs);
    this.hand = new HandPage(page);
    this.settings = new SettingsPage(page);
    this.help = new HelpPage(page);
    this.shareImage = new ShareImagePage(page);
    this.series = new SeriesPage(page, this.dialogs);
    this.roundRobin = new RoundRobinPage(page, this.dialogs);
    this.profile = new ProfilePage(page);
  }

  /**
   * Открывает приложение. saved — что «уже лежит» в памяти телефона (партии, настройки, тема).
   * Сценарии идут на настройках E2E_SETTINGS (ввод комбинациями, клавиатура телефона, серии включены) — так они
   * проходят и ввод комбинациями; что видит совсем новый игрок — openAsNewPlayer и e2e/new-player.spec.ts.
   */
  async open(saved?: SavedState) {
    await this.page.goto('/');
    // Отметка разового сброса (settingsReset): без нее приложение заменит настройки сценария настройками нового игрока.
    const state: SavedState = {
      ...saved,
      settings: saved?.settings ? { settingsReset: 1, ...(saved.themeId ? {} : { themeReset: 1 }), ...saved.settings } : E2E_SETTINGS,
      themeId: saved?.themeId ?? 'newyear',
    };
    await this.page.evaluate(([key, value]) => localStorage.setItem(key!, value!), [STORAGE_KEY, JSON.stringify({ state, version: 1 })]);
    await this.page.reload();
    await this.home.expectOpen();
  }

  /** Первый запуск: в памяти телефона ничего нет (saved — сохранение прошлой версии, как есть, без отметок). */
  async openAsNewPlayer(saved?: SavedState) {
    await this.page.goto('/');
    if (saved) {
      await this.page.evaluate(([key, value]) => localStorage.setItem(key!, value!), [STORAGE_KEY, JSON.stringify({ state: saved, version: 1 })]);
      await this.page.reload();
    }
    await this.home.expectOpen();
  }

  /** «Перезапуск» приложения: данные должны остаться. */
  async restart() {
    await this.page.reload();
    await this.home.expectOpen();
  }

  /** Главная → записка → глаз «Вид записки» → шестеренка: все настройки вида. «Назад» оттуда — на записку. */
  async openViewSettings() {
    await this.home.continueMatch();
    await this.page.getByRole('button', { name: L('Вид записки') }).click();
    await this.page.getByRole('button', { name: L('Все настройки вида') }).click();
    await expect(this.page.locator('.topbar__title')).toHaveText(L('Вид записки'));
  }

  /** Стрелка «Назад» в шапке (в Telegram ее заменяет системная кнопка). */
  async back() {
    await this.page.getByRole('button', { name: L('Назад') }).click();
  }

  /** На каком языке page objects ищут подписи. Вызывать, если язык приложения задан не через настройки в тесте. */
  useLang(lang: Lang) {
    setLang(lang);
  }

  /** Перевод строки на язык теста — для проверок в спеках: expect(...).toContainText(app.t('Мы сыграли')). */
  t(text: string): string {
    return L(text);
  }

  /**
   * Строки на экране с буквами, которых нет в украинском (ы, э, ъ, е), — то есть оставшиеся без перевода.
   * Смотрит и текст, и подписи для скринридера.
   */
  untranslated(): Promise<string[]> {
    return this.page.evaluate(() => {
      const attrs = [...document.querySelectorAll('[aria-label], [placeholder], [title]')].flatMap((el) =>
        ['aria-label', 'placeholder', 'title'].map((a) => el.getAttribute(a) ?? ''),
      );
      const texts = [...document.body.querySelectorAll('*')].filter((el) => el.children.length === 0).map((el) => el.textContent ?? '');
      return [...new Set([...texts, ...attrs].map((s) => s.trim()).filter((s) => /[ыэъёЫЭЪЁ]/.test(s)))];
    });
  }

  /** Быстрый путь: Главная → Новая партия → (настроить) → Начать. */
  async startMatch(setup?: (app: App) => Promise<void>) {
    await this.home.newMatch();
    await setup?.(this);
    await this.newMatch.start();
    await this.sheet.expectOpen();
  }

  /**
   * Записывает обычную сдачу: кто играл и сколько набрал (итогом, с «за слово»).
   * Если у кого-то выходит 0 в картах, приложение спросит про лыжу — ответ передается третьим аргументом.
   */
  async playHand(playing: string, points: number, ski?: SkiAnswer) {
    await this.sheet.addHand();
    await this.hand.playing(playing);
    await this.hand.points(points);
    await this.hand.save();
    if (ski) await this.hand.answerSki(ski);
  }

  /** На итогах: значок «Записка» в капсуле вверху → записка этой партии. */
  async endOpenSheet() {
    await this.page.getByRole('button', { name: L('Посмотреть записку') }).click();
    await this.sheet.expectOpen();
  }

  /** На итогах: «Закрыть» вверху — туда, откуда пришли. */
  async endClose() {
    await this.page.getByRole('button', { name: L('Закрыть'), exact: true }).click();
  }

  /** Итоги партии открыты (победная сдача завершает партию сама; законченная партия из списков открывается на них). */
  async expectEnd(title: string) {
    // С победителем заголовок — в венке («Победа» + имя), целиком — скрытой строкой для чтения с экрана.
    await expect(this.page.locator('.hero__title, .end-wreath .sr-only')).toHaveText(L(title));
  }

  /** Пометки пары на экране итогов (как в записке, только ненулевые): ['Бэйты: ×2', 'Штрафы: −100']. */
  async expectEndMarks(team: string, marks: string[]) {
    const items = this.page.getByRole('group', { name: `${L('Статистика')} — ${team}` }).locator('.end-mark');
    await expect(items).toHaveCount(marks.length);
    for (const [i, mark] of marks.entries()) {
      const [label, value] = mark.split(': ');
      await expect(items.nth(i)).toHaveAttribute('aria-label', `${L(label!)}: ${value}`);
    }
  }

  /** График партии на экране итогов. */
  get endChart(): Locator {
    return this.page.getByRole('group', { name: L('График партии'), exact: true });
  }

  /** Строка статистики пары на экране итогов: «Сыграли игр» → «2 из 2». */
  async expectEndStat(team: string, label: string, value: string) {
    const stat = this.page
      .getByRole('group', { name: `${L('Статистика')} — ${team}` })
      .locator('[data-stat]')
      .filter({ has: this.page.locator('.stat-label', { hasText: L(label) }) });
    await expect(stat.locator('.stat-value')).toHaveText(value);
  }

  /** Блок «Расчет» на экране итогов: кто кому сколько должен. */
  get endSettlement(): Locator {
    return this.page.getByRole('group', { name: L('Расчет'), exact: true });
  }

  /** Блок «Серия» на экране итогов: счет по партиям и общий расчет. */
  get endSeries(): Locator {
    return this.page.getByRole('group', { name: L('Серия'), exact: true });
  }

  /** Чип серии («Серия · партия 3 · 2 : 0») — в записке и на главной; нажатие открывает экран серии. */
  get seriesLine(): Locator {
    return this.page.getByTestId('series-line');
  }

  /** Заголовок серии в истории (над партиями серии): «Серия · Мы — Вы», сколько партий, счет; нажатие — экран серии. */
  get seriesHead(): Locator {
    return this.page.getByTestId('series-head');
  }

  /** «Реванш» на экране итогов: открывает «Новую партию» с теми же парами. */
  async rematch() {
    await this.page.getByRole('button', { name: L('Реванш') }).click();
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
    // Системные alert («Скопировано» и т.п.) не должны подвешивать тест.
    page.on('dialog', (d) => void d.dismiss());
    // Каждый тест начинается по-русски (язык page objects — общий на процесс).
    setLang('ru');
    const app = new App(page);
    await use(app);
    setLang('ru');
  },
});

export { expect };
