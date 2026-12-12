import { expect, type Locator, type Page } from '@playwright/test';
import { L } from './text';

/** Окна подтверждения и меню действий. */
export class Dialogs {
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
