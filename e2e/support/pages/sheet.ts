import { expect, type Locator, type Page } from '@playwright/test';
import type { Dialogs } from './dialogs';
import { startsWith, L } from './text';

export class SheetPage {
  constructor(private page: Page, private dialogs: Dialogs) {}
  async expectOpen() {
    await expect(this.page.locator('.score-header')).toBeVisible();
  }
  /** Счет в шапке записки. */
  async expectScore(a: number, b: number) {
    await expect(this.page.locator('.score-card__total')).toHaveText([String(a), String(b)]);
  }
  /**
   * «Сдача N · сдают X» — желтая плашка у истории сдач; итог («партия окончена», «победа …») — вверху записки.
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
    await this.openMatchSettings();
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
  /** Строка следующей сдачи (колода у сдающих) — «Кто сдает следующим», включено по умолчанию. */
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
  /** Строка «начало» — начальный счет партии, продолженной с бумаги. */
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
  /** Неяркая строка под счетом: «Расчет: 1 грн за 10 очков · марс ×2» (есть, только если играем на интерес). */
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
  /** Значки вверху записки (ActionBar): «Отменить последнюю сдачу», «Вид записки», «⋯» (там «Настройки партии», «Поделиться» и редкие действия). */
  get actionBar(): Locator {
    return this.page.getByRole('group', { name: L('Действия') });
  }
  /** Открывает «⋯» — лист с редкими действиями (расчет, завершить, удалить). */
  async openMenu() {
    await this.actionBar.getByRole('button', { name: L('Еще'), exact: true }).click();
    await expect(this.menu).toBeVisible();
  }
  get menu(): Locator {
    return this.page.getByRole('dialog', { name: L('Действия') });
  }
  /**
   * Действие записки — где бы оно ни было: значок в капсуле или пункт открытого листа «⋯».
   * У значка подсказка (hint) — в скрытом описании, поэтому toContainText работает и для него.
   */
  /** ⋯ → «Настройки партии»: правила, кто сдает, начальный счет, расчет — с пересчетом. */
  async openMatchSettings() {
    await this.openMenu();
    await this.menu.getByRole('button', { name: startsWith('Настройки партии') }).click();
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
    // Меню «⋯» выпадает сверху и закрывается нажатием мимо (кнопки «Закрыть» в нем нет).
    await this.page.locator('.sheet-backdrop').click({ position: { x: 6, y: 6 } });
  }
}
