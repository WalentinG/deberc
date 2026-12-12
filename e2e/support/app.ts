// Page objects приёмочных тестов: спека читается как сценарий игрока,
// а все «как найти кнопку» собраны здесь. Поменялась вёрстка — правим только этот файл.

import { expect, test as base, type Locator, type Page } from '@playwright/test';
import type { Match, Rules } from '../../src/domain/types';
import { DISPUTES } from '../../src/help/disputes';
import { loc, setLang, t as L, type Lang } from '../../src/i18n';
import type { AppSettings } from '../../src/store';
import { ProfilePage } from './account';

// Подписи в page objects написаны по-русски и переводятся тем же словарём, что и приложение (L = t из src/i18n).
// Поэтому один и тот же сценарий можно прогнать на любом языке: app.useLang('uk').
/** Экранирует строку для RegExp. */
const esc = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** «Начинается с подписи» — для кнопок, у которых после названия идёт подсказка. */
const startsWith = (text: string) => new RegExp(`^${esc(L(text))}`);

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
    await this.confirm.getByRole('button', { name: L(okLabel), exact: true }).click();
    await expect(this.confirm).toBeHidden();
  }
  async cancel() {
    await this.confirm.getByRole('button', { name: L('Отмена'), exact: true }).click();
    await expect(this.confirm).toBeHidden();
  }
}

class HomePage {
  constructor(private page: Page, private dialogs: Dialogs) {}
  async expectOpen() {
    await expect(this.page.getByText(L('записка для пары на пару'))).toBeVisible();
  }
  async expectNoCurrentMatch() {
    await this.expectOpen();
    await expect(this.page.locator('.home-current')).toHaveCount(0);
  }
  async expectCurrentScore(a: number, b: number) {
    await expect(this.page.locator('.big-score')).toHaveText([String(a), String(b)]);
  }
  async newMatch() {
    await this.page.getByRole('button', { name: L('+ Новая партия') }).click();
  }
  async continueMatch() {
    await this.page.getByRole('button', { name: L('Продолжить') }).click();
  }
  async openSettings() {
    await this.page.getByRole('button', { name: L('Настройки') }).click();
  }
  async openHistory() {
    await this.page.getByRole('button', { name: L('Все'), exact: true }).click();
  }
  /** Удаляет текущую партию: корзина на её карточке → подтвердить. */
  async deleteCurrentMatch() {
    await this.page.locator('.home-current').getByRole('button', { name: L('Удалить партию'), exact: true }).click();
    await this.dialogs.accept('Удалить');
  }
  /** Строка партии в списках главной — «Ещё не закончены» и «Недавние» (по названиям команд). */
  unfinished(teams: string): Locator {
    // Строка партии: крупный счёт, под ним пары; название целиком («Мы — Вы») — в подписи кнопки.
    return this.page.locator(`.home-row[aria-label^="${teams}"]`);
  }
  /** Блок «Недавние партии». */
  get recent(): Locator {
    return this.page.locator('.home-recent');
  }
  /** Победители в «Недавних» (метка с кубком), по порядку. */
  get recentWinners(): Locator {
    return this.recent.locator('.match-chip[data-winner] .match-chip__name');
  }
  /** Счета в «Недавних» — из подписи строки («Мы — Вы 324 : 0»). */
  recentRow(score: string): Locator {
    return this.recent.locator(`.home-row[aria-label$="${score}"]`);
  }
  async openHelp() {
    await this.page.getByRole('button', { name: L('Как вести записку') }).click();
  }
  /** Значок «Круговая» в капсуле вверху главной → «Новая круговая». */
  async newRoundRobin() {
    await this.page.getByRole('group', { name: L('Действия') }).getByRole('button', { name: L('Круговая'), exact: true }).click();
  }
}

class NewMatchPage {
  constructor(private page: Page) {}
  private group(label: string) {
    return this.page.getByRole('group', { name: L(label) });
  }
  async teamName(n: 1 | 2, name: string) {
    await this.page.getByLabel(L(`Команда ${n}`)).fill(name);
  }
  /** «Игроки»: четыре имени (пары 1·2 и 3·4); стол с посадкой появляется сам. */
  async players(names: [string, string, string, string]) {
    await this.group('Как вписать').getByRole('button', { name: L('Игроки') }).click();
    for (const [i, name] of names.entries()) await this.page.getByLabel(L(`Игрок ${i + 1}`), { exact: true }).fill(name);
  }
  /** На столе — кто сдаёт первым. */
  async firstDealerPlayer(name: string) {
    await this.page.getByRole('button', { name: `${name}: сдаёт первым` }).click();
  }
  async playTo(target: number) {
    await this.group('Играем до').getByRole('button', { name: String(target), exact: true }).click();
  }
  async firstDealer(team: string) {
    await this.group('Первыми сдают').getByRole('button', { name: L(team), exact: true }).click();
  }
  async openRules() {
    await this.page.getByRole('button', { name: L('Изменить правила') }).click();
  }
  /** «Начальный счёт»: продолжаем партию с бумаги. Команды — по их названиям. */
  async startScore(scores: Record<string, number>) {
    const toggle = this.page.getByRole('button', { name: L('Начальный счёт'), exact: true });
    if ((await toggle.getAttribute('aria-pressed')) !== 'true') await toggle.click();
    for (const [team, score] of Object.entries(scores)) {
      await this.page.getByLabel(L(`Начальный счёт «${L(team)}»`)).fill(String(score));
    }
  }
  /** Тумблер «Расчёт» (игра на интерес). */
  get stakeToggle(): Locator {
    return this.page.getByRole('button', { name: L('Расчёт'), exact: true });
  }
  /**
   * Включает «Расчёт» и задаёт условия; что не указано — остаётся как предложило приложение.
   * mode — «За очки» / «За партию»; price — цена партии (для «За партию»);
   * per — «за 1 очко» / «за 10 очков» / «за 100 очков»; mars — «без марса» / «марс ×2» / «марс + сумма».
   */
  async stake(options: { mode?: string; price?: number; amount?: number; per?: string; mars?: string; bonus?: number } = {}) {
    if ((await this.stakeToggle.getAttribute('aria-pressed')) !== 'true') await this.stakeToggle.click();
    if (options.mode) await this.group('Способ расчёта').getByRole('button', { name: L(options.mode), exact: true }).click();
    if (options.price !== undefined) await this.page.getByLabel(L('Цена партии')).fill(String(options.price));
    if (options.amount !== undefined) await this.page.getByLabel(L('Ставка')).fill(String(options.amount));
    if (options.per) await this.group('За сколько очков').getByRole('button', { name: options.per, exact: true }).click();
    if (options.mars) {
      const mars = this.group('Марс').getByRole('button', { name: options.mars, exact: true });
      await mars.click();
      await expect(mars, 'нажатие на марс засчиталось').toHaveAttribute('aria-pressed', 'true');
    }
    if (options.bonus !== undefined) await this.page.getByLabel(L('Доплата за марс')).fill(String(options.bonus));
  }
  /** Выбранный способ расчёта: «За очки» / «За партию». */
  get stakeMode(): Locator {
    return this.group('Способ расчёта').locator('[aria-pressed="true"]');
  }
  /** Строка-пример под расчётом: «Например: 1001 : 700 → 30 грн · …» или «Проиграли — 100 грн, с марсом — 200 грн». */
  get stakeExample(): Locator {
    return this.page.getByTestId('stake-example');
  }
  /**
   * Тумблер карточки «Серия» (внизу экрана). Включён сам, если есть что продолжить (реванш, открытая серия или только что
   * сыгранная партия тех же пар); иначе выключен — включили, и с этой партии начнётся новая серия. Серии выключены — карточки нет.
   */
  get seriesToggle(): Locator {
    return this.page.getByRole('button', { name: L('Серия'), exact: true });
  }
  /** Подпись карточки «Серия»: «Продолжаем серию «Мы — Вы»: партия 3, счёт 2 : 1» / «Новая серия: эта партия — первая». */
  get seriesHint(): Locator {
    return this.page.getByTestId('series-card-hint');
  }
  /** Включает или выключает «Серию». */
  async series(on: boolean) {
    if ((await this.seriesToggle.getAttribute('aria-pressed')) !== String(on)) await this.seriesToggle.click();
    await expect(this.seriesToggle).toHaveAttribute('aria-pressed', String(on));
  }
  /**
   * Тихая ссылка под подписью карточки «Серия» (только когда есть что продолжить): «начать новую серию» — с этой партии
   * начнётся новая серия (открытая серия тех же пар закончится), «продолжить серию» — передумали.
   */
  async seriesMode(mode: 'продолжить серию' | 'начать новую серию') {
    await this.page.getByTestId('series-card').getByRole('button', { name: L(mode), exact: true }).click();
  }
  async start() {
    await this.page.getByRole('button', { name: L('Начать партию') }).click();
  }
}

/** Экран «Серия»: счёт по партиям, общий расчёт, партии серии. */
class SeriesPage {
  constructor(private page: Page, private dialogs: Dialogs) {}
  /** Открыт экран серии с таким подзаголовком: «3 партии · идёт». */
  async expectOpen(subtitle: string) {
    await expect(this.page.locator('.topbar__title')).toHaveText(L('Серия'));
    await expect(this.page.locator('.topbar__subtitle')).toHaveText(subtitle);
  }
  /** Счёт по партиям: победы пар слева направо. */
  async expectScore(a: number, b: number) {
    await expect(this.page.getByRole('group', { name: L('Счёт по партиям') }).locator('div')).toHaveText([String(a), String(b)]);
  }
  /** Блок «Общий расчёт». */
  get totals(): Locator {
    return this.page.getByRole('group', { name: L('Общий расчёт') });
  }
  /** Партии серии по порядку игры (компактные строки: номер, счёт, победитель, длительность). */
  get rows(): Locator {
    return this.page.locator('.series-match');
  }
  async openMatch(n: number) {
    await this.rows.nth(n - 1).click();
  }
  /** Значок «Поделиться» вверху: итог серии одной картинкой (см. ShareImagePage — куда она уходит). */
  async share() {
    await this.page.getByRole('group', { name: L('Действия') }).getByRole('button', { name: L('Поделиться'), exact: true }).click();
  }
  /** Значок «Закончить серию» вверху → подтвердить. */
  async close() {
    await this.page.getByRole('group', { name: L('Действия') }).getByRole('button', { name: L('Закончить серию'), exact: true }).click();
    await this.dialogs.accept('Закончить');
  }
  /** Значок «Возобновить серию» вверху (у закончившейся серии) → подтвердить. */
  async reopen() {
    await this.page.getByRole('group', { name: L('Действия') }).getByRole('button', { name: L('Возобновить серию'), exact: true }).click();
    await this.dialogs.accept('Возобновить');
  }
}

/**
 * «Круговая»: создание (имена игроков; цель и расчёт — те же поля, что в NewMatchPage), выбор следующей пары на итогах,
 * экран круговой (таблица игроков, «кто кому», партии).
 */
class RoundRobinPage {
  constructor(private page: Page, private dialogs: Dialogs) {}
  /** Имена четырёх игроков на экране «Новая круговая». */
  async players(names: string[]) {
    for (const [i, name] of names.entries()) await this.page.getByLabel(L(`Игрок ${i + 1}`), { exact: true }).fill(name);
  }
  async start() {
    await this.page.getByRole('button', { name: L('Начать круговую') }).click();
  }
  /** Чип «Круговая · партия N…» — в записке и на главной. */
  get line(): Locator {
    return this.page.getByTestId('rr-line');
  }
  /** Выбор следующей пары на итогах: строки раскладов, предложенный — первым. */
  get nextPairs(): Locator {
    return this.page.getByRole('group', { name: L('Следующая пара') }).getByRole('button');
  }
  /** На итогах — «Закончить круговую» → подтвердить. */
  async finishOnEnd() {
    await this.page.getByRole('button', { name: L('Закончить круговую'), exact: true }).click();
    await this.dialogs.accept('Закончить');
  }
  /** На итогах законченной круговой — внизу «Таблица круговой». */
  async openTable() {
    await this.page.getByRole('button', { name: L('Таблица круговой'), exact: true }).click();
  }
  async expectOpen(subtitle: string) {
    await expect(this.page.locator('.topbar__title')).toHaveText(L('Круговая'));
    await expect(this.page.locator('.topbar__subtitle')).toHaveText(subtitle);
  }
  /** Строки таблицы игроков: ячейки через « | » — «1 | Петя | 2–0 | +648 | 2 | +100 грн». */
  async table(): Promise<string[]> {
    return this.page
      .getByRole('table', { name: L('Таблица игроков') })
      .locator('tbody tr')
      .evaluateAll((rows) => rows.map((r) => [...r.querySelectorAll('td, th')].map((c) => c.textContent).join(' | ')));
  }
  /** «Кто кому» — строки переводов. */
  get debts(): Locator {
    return this.page.getByRole('group', { name: L('Кто кому') }).getByRole('listitem');
  }
  /** Партии круговой строками. */
  get rows(): Locator {
    return this.page.locator('.rr-match');
  }
  /** Кнопка «Реванш» на итогах (у партии круговой её нет). */
  get rematchButton(): Locator {
    return this.page.getByRole('button', { name: L('Реванш') });
  }
  /** Заголовок круговой в истории: «Круговая · Вася, Петя, Дима, Коля». */
  get historyHead(): Locator {
    return this.page.getByTestId('rr-head');
  }
}

class RulesPage {
  constructor(private page: Page) {}
  /** Тумблер по подписи: «Сотня — 5 подряд». */
  toggle(label: string): Locator {
    return this.page.getByRole('button', { name: L(label), exact: true });
  }
  async set(label: string, on: boolean) {
    const t = this.toggle(label);
    if ((await t.getAttribute('aria-pressed')) !== String(on)) await t.click();
    await expect(t).toHaveAttribute('aria-pressed', String(on));
  }
  /** Степпер по подписи: «Штраф за бэйты», «На каком бэйте штраф», «Штраф за лыжу», «Штраф по умолчанию». */
  async step(label: string, direction: 'Больше' | 'Меньше', times = 1) {
    const btn = this.page.getByRole('group', { name: L(label) }).getByRole('button', { name: L(direction) });
    for (let i = 0; i < times; i++) await btn.click();
  }
  async preset(name: 'Клабор' | 'Харьков') {
    await this.page.getByRole('group', { name: L('Пресет правил') }).getByRole('button', { name: L(name) }).click();
  }
  async save() {
    await this.page.getByRole('button', { name: L('Сохранить') }).click();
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
  /**
   * «Сдача N · сдают X» — жёлтая плашка у истории сдач; итог («партия окончена», «победа …») — вверху записки.
   */
  async expectSubtitle(text: string) {
    if (/^(сдача|роздача) /.test(text)) {
      await expect(this.page.getByTestId('next-deal')).toHaveText(text[0]!.toUpperCase() + text.slice(1));
    } else {
      await expect(this.page.locator('.topbar__center')).toContainText(text);
    }
  }
  /** Цель и правила партии («До 1001 · Клабор»): вверху записки их нет — смотрим в «Настройках партии» и возвращаемся. */
  async expectTitle(text: string) {
    const [, target, preset] = /(\d+) · (.+)$/.exec(text)!;
    await this.page.getByRole('button', { name: /^(Настройки партии|Налаштування партії)$/ }).click();
    const screen = this.page.locator('.screen');
    await expect(screen).toContainText(preset!);
    const goal = this.page.getByRole('group', { name: /^(Играем до|Граємо до)$/ });
    if ((await goal.count()) > 0) await expect(goal.getByRole('button', { pressed: true })).toHaveText(target!);
    else await expect(screen).toContainText(`${target}`);
    await this.page.getByRole('button', { name: L('Назад') }).click();
  }
  /** Сдачи в записке (кнопки строк; без строки следующей сдачи). */
  get rows(): Locator {
    return this.ledger.locator('button:not(.ledger__row--next)');
  }
  /** Строка следующей сдачи (колода у сдающих) — «Кто сдаёт следующим», включено по умолчанию. */
  get nextRow(): Locator {
    return this.ledger.locator('.ledger__row--next');
  }
  /** Число записанных сдач: в «Как на бумаге» строка сдачи есть в обоих столбиках. */
  async expectHands(count: number) {
    // Пустая записка: «Пока ни одной сдачи» или (по умолчанию) строка первой сдачи с колодой.
    if (count === 0) {
      await expect(this.page.getByText(L('Пока ни одной сдачи')).or(this.page.locator('.ledger__row--next'))).toBeVisible();
      return expect(this.page.getByRole('button', { name: L('Сдача 1, исправить') })).toHaveCount(0);
    }
    await expect(this.page.getByRole('button', { name: L(`Сдача ${count}, исправить`) }).first()).toBeVisible();
    await expect(this.page.getByRole('button', { name: L(`Сдача ${count + 1}, исправить`) })).toHaveCount(0);
  }
  /** Сама записка — в любом формате. */
  get ledger(): Locator {
    return this.page.locator('.ledger, .paper');
  }
  /** Номера сдач сверху вниз — как они идут в записке (в «Как на бумаге» — по первому столбику). */
  async handOrder(): Promise<number[]> {
    const labels = await this.page
      .locator('.paper__col, .ledger')
      .first()
      .locator('button[aria-label]:not(.ledger__row--next)')
      .evaluateAll((els) => els.map((el) => el.getAttribute('aria-label') ?? ''));
    return labels.map((l) => Number(/\d+/.exec(l)![0]));
  }
  /** Пометки «сдавали» в записке — как бы они ни выглядели в текущем формате и наборе значков. */
  get dealerMarks(): Locator {
    const word = L('сдавали');
    const inLedger = this.ledger.locator(
      [
        `[role="img"][aria-label="${word}"]`, // значок колоды
        `.tag:text-is("${word}")`, // «Словами» и «Без пометок»
        `.paper__delta:text-matches(" ${L('с')}$")`, // «Как на бумаге»
        `.lcell__word.muted:text-is("${L('С')}")`, // «Символами»
        '.lcol--dealer', // «Фоном»: подложка ячейки
        '.lcol--outline', // «Обводкой»: рамка ячейки
        '.paper__line--tint, .paper__line--outline', // «Как на бумаге»: фон и «обвели ручкой» на строке итога
        '.dealer-arrow', // «Стрелкой у номера»
      ].join(', '),
    );
    // «Номером сбоку»: номер сдачи стоит только со стороны сдававших (класс — на самой записке).
    // («Картами у номера» — тоже колонки номеров, но отмечает значок карт: он уже в первом селекторе.)
    const sideNumbers = this.page.locator('.ledger--num-side:not(:has(.ledger__deck--num)) .ledger__row:not(.ledger__row--head):not(.ledger__row--next) .ledger__num:not(:empty)');
    return inLedger.or(sideNumbers);
  }
  /** Колонка пары в строке сдачи №n (0 — первая пара, 1 — вторая). */
  column(team: 0 | 1): Locator {
    return this.ledger.locator(`.lcol--${'AB'[team]}`);
  }
  /** Строка «начало» — начальный счёт партии, продолженной с бумаги. */
  get startRow(): Locator {
    return this.ledger.locator('.ledger__row--start');
  }
  /** Карточка пары в шапке записки (0 — первая пара, 1 — вторая). */
  scoreCard(team: 0 | 1): Locator {
    return this.page.locator('.score-card').nth(team);
  }
  baitDots(team: 0 | 1): Locator {
    return this.page.locator('.bait-dots').nth(team);
  }
  /** Неяркая строка под счётом: «Расчёт: 1 грн за 10 очков · марс ×2» (есть, только если играем на интерес). */
  get stakeLine(): Locator {
    return this.page.getByTestId('stake-line');
  }
  get addHandButton(): Locator {
    return this.page.getByRole('button', { name: L('+ Сдача') });
  }
  /** Пометка в записке (значком): «бэйт 1», «лыжа», «2 × терц»… */
  mark(kind: string, extra = ''): Locator {
    const m = /^(\d+ × )?(.*)$/.exec(kind)!;
    return this.ledger.getByRole('img', { name: `${m[1] ?? ''}${L(m[2]!)}${extra}`, exact: true });
  }
  async addHand() {
    await this.addHandButton.click();
  }
  async editHand(n: number) {
    await this.page.getByRole('button', { name: L(`Сдача ${n}, исправить`) }).first().click();
  }
  /** Значки вверху записки (ActionBar): «Отменить последнюю сдачу», «Настройки», «⋯» (там «Поделиться» и редкие действия). */
  get actionBar(): Locator {
    return this.page.getByRole('group', { name: L('Действия') });
  }
  /** Открывает «⋯» — лист с редкими действиями (расчёт, завершить, удалить). */
  async openMenu() {
    await this.actionBar.getByRole('button', { name: L('Ещё'), exact: true }).click();
    await expect(this.menu).toBeVisible();
  }
  get menu(): Locator {
    return this.page.getByRole('dialog', { name: L('Действия') });
  }
  /**
   * Действие записки — где бы оно ни было: значок в капсуле или пункт открытого листа «⋯».
   * У значка подсказка (hint) — в скрытом описании, поэтому toContainText работает и для него.
   */
  /** Значок «Настройки партии» вверху записки: правила, кто сдаёт, начальный счёт, расчёт — с пересчётом. */
  async openMatchSettings() {
    await this.actionBar.getByRole('button', { name: L('Настройки партии'), exact: true }).click();
  }
  menuItem(name: string): Locator {
    return this.actionBar
      .getByRole('button', { name: L(name), exact: true })
      .or(this.menu.getByRole('button', { name: startsWith(name) }));
  }
  /** Значок «Отменить последнюю сдачу». */
  async undoLastHand() {
    await this.menuItem('Отменить последнюю сдачу').click();
  }
  /** ⋯ → «Удалить партию» → подтвердить. */
  async deleteMatch() {
    await this.openMenu();
    await this.menuItem('Удалить партию').click();
    await this.dialogs.accept('Удалить');
  }
  /** ⋯ → «Завершить партию» → подтвердить. */
  async finish() {
    await this.openMenu();
    await this.menuItem('Завершить партию').click();
    await this.dialogs.accept('Завершить');
  }
  async closeMenu() {
    await this.menu.getByRole('button', { name: L('Закрыть'), exact: true }).click();
  }
}

type Special = 'Бэйт' | 'Лыжа' | 'Штраф';
/** Ответ на вопрос «Лыжа у …?» при записи сдачи, где у одной пары 0 в картах. */
export type SkiAnswer = 'Да, лыжа' | 'Нет, записать так';

class HandPage {
  constructor(private page: Page) {}
  private group(label: string) {
    return this.page.getByRole('group', { name: L(label) });
  }
  private word(team: string): Locator {
    // Колонка чипов пары: по data-team (полное название пары) — шапки с именем над чипами больше нет, она в карточке счёта.
    return this.page.locator(`.combo-team[data-team="${L(team)}"]`);
  }
  async expectOpen(n: number) {
    await expect(this.page.locator('.topbar__title')).toHaveText(L(`Сдача ${n}`));
  }
  playingButton(team: string): Locator {
    return this.group('Кто играл').getByRole('button', { name: L(team), exact: true });
  }
  /**
   * «Кто играл» — и ввод очков этой пары. (Само приложение после выбора ставит ввод на соперников играющих —
   * их очки записывают чаще; сценарии тестов пишут очки играющих, поэтому переключаемся на них.)
   */
  async playing(team: string) {
    this.manualEntry = false;
    await this.playingButton(team).click();
    // Приложение поставило ввод на соперников — сценарии пишут очки играющих (и с цифровым блоком тоже).
    const field = this.page.getByLabel(L(`Вводить очки команды ${L(team)}`), { exact: true });
    if (await field.count()) await field.click();
  }
  /** Ввод переключали на другую пару вручную (enterFor) — тогда points() пишет туда, а не играющим. */
  private manualEntry = false;
  /** Добавляет комбинацию команде: «Терц», «Полтина», «Сотня» (повторный вызов — ещё одна). */
  async combo(team: string, kind: 'Терц' | 'Полтина' | 'Сотня') {
    await this.comboChip(team, kind).click();
  }
  /** Убирает одну комбинацию команды кнопкой «−». */
  async removeCombo(team: string, kind: 'Терц' | 'Полтина' | 'Сотня') {
    await this.word(team).getByRole('button', { name: L(`Убрать: ${L(kind)}`) }).click();
  }
  comboChip(team: string, kind: string): Locator {
    return this.word(team).getByRole('button', { name: new RegExp(`^${esc(L(kind))}( \\d+$|:)`) });
  }
  async bella(team: string) {
    await this.word(team).getByRole('button', { name: L('Белла 20') }).click();
  }
  /** Чип особого случая — по началу названия («Лыжа у Мы» тоже «Лыжа»). */
  special(name: Special): Locator {
    return this.page.locator('.chip--dashed').filter({ hasText: startsWith(name) });
  }
  async tap(name: Special, times = 1) {
    for (let i = 0; i < times; i++) await this.special(name).click();
  }
  /** Поле очков той пары, за которую вводим (поле второй пары показывает её авто-итог). */
  get pointsInput(): Locator {
    return this.page.locator('.entry-input:not(.entry-input--auto)');
  }
  /**
   * Очки играющих (как в сценариях тестов). Само приложение открывает ввод на соперниках играющих — их очки
   * записывают чаще; поэтому, если ввод не переключали вручную, сначала ставим его на играющих.
   */
  async points(value: number | string) {
    if (!this.manualEntry) {
      const playing = this.page.locator('.hand-top__team[aria-pressed="true"]');
      if (await playing.count()) {
        const name = await playing.getAttribute('aria-label');
        const field = this.page.getByLabel(L(`Вводить очки команды ${name}`), { exact: true });
        if (await field.count()) await field.click();
      }
    }
    await this.pointsInput.fill(String(value));
  }
  /** Ввод очков этой пары (если уже на ней — ничего не делаем). */
  async enterFor(team: string) {
    this.manualEntry = true;
    const field = this.page.getByLabel(L(`Вводить очки команды ${L(team)}`), { exact: true });
    if (await field.count()) await field.click();
  }
  async penaltyTo(team: string) {
    await this.group('Кому штраф').getByRole('button', { name: L(`Штраф ${L(team)}`) }).click();
  }
  /** Тумблер в панели штрафа (оба по умолчанию выключены). */
  penaltyToggle(name: 'Записать сдачу' | 'Пересдаёт тот же'): Locator {
    return this.page.locator(`.panel .toggle[aria-label="${L(name)}"]`);
  }
  async penaltyOption(name: 'Записать сдачу' | 'Пересдаёт тот же', on = true) {
    const t = this.penaltyToggle(name);
    if ((await t.getAttribute('aria-pressed')) !== String(on)) await t.click();
    await expect(t).toHaveAttribute('aria-pressed', String(on));
  }
  async key(digits: string) {
    for (const d of digits) await this.group('Цифры').getByRole('button', { name: d, exact: true }).click();
  }
  /** Своя клавиатура: «Очистить» поле очков. */
  async clear() {
    await this.group('Цифры').getByRole('button', { name: L('Очистить') }).click();
  }
  get keypad(): Locator {
    return this.group('Цифры');
  }
  /** Кнопка голосового ввода (есть, только если включено в настройках). */
  get voiceButton(): Locator {
    return this.page.getByRole('button', { name: L('Сказать сдачу') });
  }
  /** Голосовой ввод: открыть поле, «продиктовать» фразу (в тесте — набрать) и нажать «Готово». */
  async say(phrase: string) {
    await this.voiceButton.click();
    await this.page.getByLabel(L('Скажите сдачу')).fill(phrase);
    await this.page.getByRole('button', { name: L('Готово') }).click();
  }
  /** Окно результата — всегда две строки: resultTitle (что произошло) и resultLine (что запишется → счёт после). */
  get result(): Locator {
    return this.page.locator('.result');
  }
  get resultTitle(): Locator {
    return this.page.locator('.result__title');
  }
  get resultLine(): Locator {
    return this.page.locator('.result__line');
  }
  /** Предупреждение ввода — заменяет первую строку окна результата. */
  get hint(): Locator {
    return this.page.locator('.result__title.danger');
  }
  get gameBadge(): Locator {
    // «Игра N»: с клавиатурой телефона — подзаголовком под «Сдача N» (справа «Записать»), со своей — значком справа вверху.
    return this.page.locator('.topbar__subtitle, .topbar .badge');
  }
  get saveButton(): Locator {
    return this.page.getByRole('button', { name: new RegExp(`^(${esc(L('Записать'))}|${esc(L('Сохранить'))})$`) });
  }
  async save() {
    this.manualEntry = false;
    await this.saveButton.click();
  }
  /** Окно «Лыжа у «…»?»: «Да, лыжа» или «Нет, записать так». */
  get skiQuestion(): Locator {
    return this.page.getByRole('alertdialog').filter({ hasText: startsWith('Лыжа у «') });
  }
  async answerSki(answer: SkiAnswer) {
    await this.skiQuestion.getByRole('button', { name: L(answer), exact: true }).click();
    await expect(this.skiQuestion).toBeHidden();
  }
  async remove() {
    await this.page.getByRole('button', { name: L('Удалить сдачу') }).click();
  }
  async cancel() {
    this.manualEntry = false;
    await this.page.getByRole('button', { name: L('Отмена'), exact: true }).click();
  }
  /** Карточки «Очки за сдачу» только для чтения (бэйт, лыжа): сколько получит команда. */
  readOnlyPoints(team: string): Locator {
    return this.page.getByLabel(L(`${L(team)} получат`)).locator('.entry-card__value');
  }
}

class SettingsPage {
  constructor(private page: Page) {}
  /** Строка настроек по названию: «Формат счёта», «Значки», «Шрифт», «Оформление»… */
  row(label: string): Locator {
    return this.page.locator('.list-row').filter({ has: this.page.locator('.list-row__text', { hasText: startsWith(label) }) });
  }
  async open(label: string) {
    await this.row(label).click();
  }
  /** Вариант на экранах «Формат счёта» / «Значки» / «Шрифт» — по названию. */
  option(title: string): Locator {
    return this.page.locator('button.list-row').filter({ hasText: startsWith(title) });
  }
  async choose(title: string) {
    await this.option(title).click();
    await expect(this.option(title)).toHaveAttribute('aria-pressed', 'true');
  }
  /** «Расположение цифр» на экране «Формат счёта»: Слева / Зеркально / По центру. */
  async align(title: string) {
    const btn = this.page.getByRole('group', { name: L('Расположение цифр') }).getByRole('button', { name: L(title), exact: true });
    await btn.click();
    await expect(btn).toHaveAttribute('aria-pressed', 'true');
  }
  theme(title: string): Locator {
    return this.page.locator('.theme-card').filter({ hasText: L(title) });
  }
  async chooseTheme(title: string) {
    await this.theme(title).click();
    await expect(this.theme(title)).toHaveAttribute('aria-pressed', 'true');
  }
  /** «Светлая / Тёмная / Авто» на экране «Оформление». */
  schemeMode(title: 'Светлая' | 'Тёмная' | 'Авто'): Locator {
    return this.page.getByRole('group', { name: L('Светлая или тёмная') }).getByRole('button', { name: L(title), exact: true });
  }
  async chooseSchemeMode(title: 'Светлая' | 'Тёмная' | 'Авто') {
    await this.schemeMode(title).click();
    await expect(this.schemeMode(title)).toHaveAttribute('aria-pressed', 'true');
  }
  async toggle(label: string, on: boolean) {
    const t = this.page.getByRole('button', { name: L(label), exact: true });
    if ((await t.getAttribute('aria-pressed')) !== String(on)) await t.click();
    await expect(t).toHaveAttribute('aria-pressed', String(on));
  }
  /** «Порядок сдач» (экран с превью): новые сдачи сверху или снизу. Возвращается в настройки. */
  async handOrder(newestFirst: boolean) {
    await this.open('Порядок сдач');
    await expect(this.page.locator('.topbar__title')).toHaveText(L('Порядок сдач'));
    const btn = this.page.getByRole('group', { name: L('Порядок сдач') }).getByRole('button', { name: L(newestFirst ? 'Новые сверху' : 'Новые снизу'), exact: true });
    await btn.click();
    await expect(btn).toHaveAttribute('aria-pressed', 'true');
    await this.page.getByRole('button', { name: L('Назад') }).click();
    await expect(this.row('Порядок сдач')).toContainText(L(newestFirst ? 'Новые сверху' : 'Новые снизу'));
  }
  /** Переключатель языка («RU | UA»): кнопки называются полными названиями языков (aria-label), они не переводятся. После нажатия page objects говорят на том же языке. */
  async language(lang: Lang) {
    await this.page.getByRole('button', { name: lang === 'uk' ? 'Українська' : 'Русский', exact: true }).click();
    setLang(lang);
    await expect(this.page.getByRole('button', { name: L('Назад') })).toBeVisible();
    await expect(this.page.locator('html')).toHaveAttribute('lang', lang);
  }
}

/** Справка: «Как вести записку», «Правила», «Помощник для спорных сдач» (Настройки → Справка). */
class HelpPage {
  constructor(private page: Page) {}
  async expectOpen(title: string) {
    await expect(this.page.locator('.topbar__title')).toHaveText(L(title));
  }
  /** Вопрос помощника по id случая из src/help/disputes.ts: 'equal', 'renounce', 'ski'… */
  question(id: string): Locator {
    return this.page.getByRole('button', { name: loc(this.dispute(id).question), exact: true });
  }
  /** Раскрытый ответ на вопрос. */
  answer(id: string): Locator {
    return this.page.locator(`#faq-${id}`);
  }
  /** Нажимает на вопрос: закрытый — раскрывает, открытый — прячет. */
  async toggle(id: string) {
    await this.question(id).click();
  }
  async expectAnswered(id: string) {
    const d = this.dispute(id);
    await expect(this.question(id)).toHaveAttribute('aria-expanded', 'true');
    await expect(this.answer(id)).toContainText(loc(d.answer));
    if (d.inApp) await expect(this.answer(id)).toContainText(loc(d.inApp));
  }
  async expectCollapsed(id: string) {
    await expect(this.question(id)).toHaveAttribute('aria-expanded', 'false');
    await expect(this.answer(id)).toHaveCount(0);
  }
  private dispute(id: string) {
    const d = DISPUTES.find((x) => x.id === id);
    if (!d) throw new Error(`Нет спорного случая «${id}» в src/help/disputes.ts`);
    return d;
  }
}

/** «Поделиться картинкой»: записка одной картинкой PNG (экран итогов и меню «⋯» записки). */
class ShareImagePage {
  constructor(private page: Page) {}
  /** Устройство не умеет делиться файлами (как Telegram на Android): картинка откроется на весь экран. */
  async withoutSystemShare() {
    await this.page.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, 'canShare', { value: () => false, configurable: true });
    });
  }
  /** Устройство умеет делиться файлами: запоминаем, что ушло в системное «Поделиться». */
  async withSystemShare() {
    await this.page.addInitScript(() => {
      const sent: { name: string; type: string; size: number }[] = [];
      (window as unknown as { __shared: typeof sent }).__shared = sent;
      Object.defineProperty(Navigator.prototype, 'canShare', { value: (d?: ShareData) => Boolean(d?.files?.length), configurable: true });
      Object.defineProperty(Navigator.prototype, 'share', {
        value: async (d: ShareData) => void sent.push(...(d.files ?? []).map((f) => ({ name: f.name, type: f.type, size: f.size }))),
        configurable: true,
      });
    });
  }
  /** Что ушло в системное «Поделиться». */
  shared(): Promise<{ name: string; type: string; size: number }[]> {
    return this.page.evaluate(() => (window as unknown as { __shared: { name: string; type: string; size: number }[] }).__shared);
  }
  /** Значок «Поделиться» в капсуле вверху экрана итогов (картинка итогов, без сдач). */
  get endButton(): Locator {
    return this.page.getByRole('button', { name: L('Поделиться'), exact: true });
  }
  /** Окно с картинкой на весь экран. */
  get viewer(): Locator {
    return this.page.getByRole('dialog', { name: L('Записка картинкой') });
  }
  get image(): Locator {
    return this.viewer.getByRole('img');
  }
  /** Картинка нарисована: настоящий PNG нужной ширины. Возвращает её размер. */
  async expectPainted(): Promise<{ width: number; height: number }> {
    await expect(this.viewer).toBeVisible();
    await expect(this.viewer).toContainText(L('Нажмите и удерживайте, чтобы сохранить или переслать'));
    await expect(this.image).toHaveAttribute('src', /^data:image\/png;base64,/);
    await expect.poll(() => this.image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1080);
    return this.image.evaluate((img: HTMLImageElement) => ({ width: img.naturalWidth, height: img.naturalHeight }));
  }
  /** Сама картинка — байтами PNG (чтобы сохранить пример в файл). */
  async png(): Promise<Buffer> {
    const src = (await this.image.getAttribute('src'))!;
    return Buffer.from(src.slice(src.indexOf(',') + 1), 'base64');
  }
  /** Цвет точки картинки (левый верхний угол — фон темы) в виде #rrggbb. */
  pixel(x = 2, y = 2): Promise<string> {
    return this.image.evaluate((img: HTMLImageElement, [px, py]) => {
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const ctx = c.getContext('2d')!;
      ctx.drawImage(img, 0, 0);
      const [r, g, b] = ctx.getImageData(px!, py!, 1, 1).data;
      return '#' + [r, g, b].map((v) => v!.toString(16).padStart(2, '0')).join('');
    }, [x, y]);
  }
  async close() {
    await this.viewer.getByRole('button', { name: L('Закрыть'), exact: true }).click();
    await expect(this.viewer).toBeHidden();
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
   * Строки на экране с буквами, которых нет в украинском (ы, э, ъ, ё), — то есть оставшиеся без перевода.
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
   * Если у кого-то выходит 0 в картах, приложение спросит про лыжу — ответ передаётся третьим аргументом.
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

  /** Блок «Расчёт» на экране итогов: кто кому сколько должен. */
  get endSettlement(): Locator {
    return this.page.getByRole('group', { name: L('Расчёт'), exact: true });
  }

  /** Блок «Серия» на экране итогов: счёт по партиям и общий расчёт. */
  get endSeries(): Locator {
    return this.page.getByRole('group', { name: L('Серия'), exact: true });
  }

  /** Чип серии («Серия · партия 3 · 2 : 0») — в записке и на главной; нажатие открывает экран серии. */
  get seriesLine(): Locator {
    return this.page.getByTestId('series-line');
  }

  /** Заголовок серии в истории (над партиями серии): «Серия · Мы — Вы», сколько партий, счёт; нажатие — экран серии. */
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
