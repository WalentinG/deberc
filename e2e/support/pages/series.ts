import { expect, type Locator, type Page } from '@playwright/test';
import type { Dialogs } from './dialogs';
import { L } from './text';

/** Экран «Серия»: счёт по партиям, общий расчёт, партии серии. */
export class SeriesPage {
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
