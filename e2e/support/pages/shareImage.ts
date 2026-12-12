import { expect, type Locator, type Page } from '@playwright/test';
import { L } from './text';

/** «Поделиться картинкой»: записка одной картинкой PNG (экран итогов и меню «⋯» записки). */
export class ShareImagePage {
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
