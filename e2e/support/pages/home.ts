import { expect, type Locator, type Page } from '@playwright/test';
import type { Dialogs } from './dialogs';
import { L } from './text';

export class HomePage {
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
  /** Строки «Недавних» с победителем (золотой ободок у аватарок), по порядку; имя — в data-winner-name. */
  get recentWinners(): Locator {
    return this.recent.locator('.home-row[data-winner]');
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
