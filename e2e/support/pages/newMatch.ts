import { expect, type Locator, type Page } from '@playwright/test';
import { L } from './text';

export class NewMatchPage {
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
