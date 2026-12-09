import { mkdirSync, writeFileSync } from 'node:fs';
import type { HandInput } from '../src/domain/types';
import { ACHIEVEMENTS } from '../src/domain/achievements';
import { hands, match, rulesWith } from '../src/test/builders';
import { expect, test } from './support/app';

// Ачивки: много значков у одной пары — переносятся аккуратно (экран итогов, картинка), «Все ачивки ›» — справка
// с прокруткой к ачивке. Скриншоты — в e2e-artifacts/, посмотреть глазами.

/**
 * До 1501, сотня включена. «Мы» 1661 : 129 «Вы».
 * 1–4: «Мы» играют со словом каждую сдачу (3 терца + белла, полтина + белла ×2, полтина + сотня);
 * 5: висяк «Мы», 6–8: бэйты «Вы» подряд (висяк уходит «Мы», 3-й бэйт — штраф), 9–10: лыжи у «Вы».
 */
const many: Partial<HandInput>[] = [
  hands.made({ combos: { A: ['terz', 'terz', 'terz'], B: [] }, bella: 'A' }),
  hands.made({ combos: { A: ['fifty'], B: [] }, bella: 'A' }),
  hands.made({ combos: { A: ['fifty'], B: [] }, bella: 'A' }),
  hands.made({ combos: { A: ['fifty', 'hundred'], B: [] } }),
  hands.hanging(),
  hands.bait({ playing: 'B', cardsA: 100 }),
  hands.bait({ playing: 'B', cardsA: 100 }),
  hands.bait({ playing: 'B', cardsA: 100 }),
  hands.ski(),
  hands.ski(),
];
const manyMatch = () => match(many, { finishedAt: 3_600_000, rules: rulesWith({ target: 1501, hundred: true }) });

const OURS = [
  'Марс',
  'Быстрая партия',
  'Без бэйтов',
  'На волне',
  'Козырной туз',
  'Инструктор по лыжам',
  'Беллиссимо',
  'Полтинник-коллекционер',
  'Сотник',
  'Терцовый залп',
  'Не без слова',
  'Говорун',
  'Висельник',
];

test.describe('ачивки', () => {
  for (const scheme of ['light', 'dark'] as const) {
    test(`много значков у пары: переносятся, не наезжают (${scheme}); картинка итогов`, async ({ app }) => {
      await app.page.emulateMedia({ colorScheme: scheme });
      await app.shareImage.withoutSystemShare();
      await app.open({ matches: [manyMatch()] });
      await app.home.unfinished('Мы').first().click();
      await app.expectEnd('Победа «Мы»');

      const ours = app.page.getByRole('group', { name: 'Ачивки — Мы' });
      await expect(ours.getByRole('button')).toHaveText(OURS);
      await expect(app.page.getByRole('group', { name: 'Ачивки — Вы' }).getByRole('button')).toHaveText(['Два болта подряд', 'Три болта']);
      // Значки не выходят за карточку и не наезжают друг на друга.
      const boxes = await ours.getByRole('button').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON() as DOMRect));
      const card = (await ours.boundingBox())!;
      for (const [i, b] of boxes.entries()) {
        expect(b.right).toBeLessThanOrEqual(card.x + card.width + 0.5);
        for (const o of boxes.slice(i + 1)) {
          const overlap = b.left < o.right && o.left < b.right && b.top < o.bottom && o.top < b.bottom;
          expect(overlap).toBe(false);
        }
      }
      expect(new Set(boxes.map((b) => Math.round(b.top))).size).toBeGreaterThan(2);

      mkdirSync('e2e-artifacts', { recursive: true });
      // Экран, прокрученный к значкам «Мы» (внизу экрана — закреплённая кнопка «Реванш»).
      await ours.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      await app.page.screenshot({ path: `e2e-artifacts/ach-end-${scheme}.png` });

      await app.shareImage.endButton.click();
      await app.shareImage.expectPainted();
      writeFileSync(`e2e-artifacts/ach-share-${scheme}.png`, await app.shareImage.png());
    });
  }

  test('«Все ачивки ›» у значка — справка «Ачивки», прокрученная к нему; все значки списком', async ({ app }) => {
    await app.open({ matches: [manyMatch()] });
    await app.home.unfinished('Мы').first().click();
    await app.page.getByRole('button', { name: 'Висельник' }).click();
    await expect(app.page.getByText('Забрали висячие очки.')).toBeVisible();
    await app.page.getByRole('button', { name: 'Все ачивки ›' }).click();
    const item = app.page.locator('#ach-hangman');
    await expect(item).toBeInViewport();
    await expect(item).toHaveClass(/ach-help__item--focus/);
    await expect(app.page.locator('[data-achievement]')).toHaveCount(ACHIEVEMENTS.length);
    mkdirSync('e2e-artifacts', { recursive: true });
    await app.page.screenshot({ path: 'e2e-artifacts/ach-help-focus.png' });
  });

  for (const scheme of ['light', 'dark'] as const) {
    test(`справка «Ачивки» из настроек (${scheme})`, async ({ app }) => {
      await app.page.emulateMedia({ colorScheme: scheme });
      await app.open();
      await app.home.openSettings();
      await app.page.getByRole('button', { name: /^Ачивки/ }).click();
      await expect(app.page.locator('[data-achievement]')).toHaveCount(ACHIEVEMENTS.length);
      mkdirSync('e2e-artifacts', { recursive: true });
      await app.page.screenshot({ path: `e2e-artifacts/ach-help-${scheme}.png`, fullPage: true });
    });
  }
});
