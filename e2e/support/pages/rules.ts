import { expect, type Locator, type Page } from '@playwright/test';
import { L } from './text';

export class RulesPage {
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
