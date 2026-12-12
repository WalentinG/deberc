import { expect, type Locator, type Page } from '@playwright/test';
import type { Dialogs } from './dialogs';
import { L } from './text';

/**
 * «Круговая»: создание (имена игроков; цель и расчёт — те же поля, что в NewMatchPage), выбор следующей пары на итогах,
 * экран круговой (таблица игроков, «кто кому», партии).
 */
export class RoundRobinPage {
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
