import { expect, type Locator, type Page } from '@playwright/test';
import { DISPUTES } from '../../../src/help/disputes';
import { loc } from '../../../src/i18n';
import { L } from './text';

/** Справка: «Как вести записку», «Правила», «Помощник для спорных сдач» (Настройки → Справка). */
export class HelpPage {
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
