import { setLang, type Lang } from '../../../src/i18n';
import { expect, type Locator, type Page } from '@playwright/test';
import { startsWith, L } from './text';

export class SettingsPage {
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
