import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Page, TestInfo } from '@playwright/test';
import { expect, test } from './support/app';
import { FORMATS, MARKS, rgb, RULE_TOGGLE_CASES, SAMPLE_HANDS, SAMPLE_SCORE, sampleMatch, THEME_CASES } from './support/matrix';

// МАТРИЦА НАСТРОЕК. Настройки вида записки и правила влияют друг на друга, поэтому проверяем
// не по одной, а все сочетания: формат × значки × тема (записка) и переключатели правил × клавиатура (ввод сдачи).
// Для каждого сочетания: экран открывается, счёт верный, ничего не вылезает за ширину телефона — и скриншот.
//
// Скриншоты складываются в e2e-artifacts/ (в CI — артефакт сборки): их удобно пролистать глазами.
// Попиксельное сравнение с эталонами выключено по умолчанию (шрифты и сглаживание отличаются между машинами);
// включается переменной E2E_VISUAL=1 — см. docs/TESTING.md.

const VISUAL = process.env.E2E_VISUAL === '1';
const ARTIFACTS = join(process.cwd(), 'e2e-artifacts');

async function shot(page: Page, testInfo: TestInfo, folder: string, name: string) {
  // Ждём, пока применятся шрифты (в песочнице и CI внешние шрифты заблокированы — берётся запасной).
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const dir = join(ARTIFACTS, folder);
  mkdirSync(dir, { recursive: true });
  const path = join(dir, `${name}.png`);
  await page.screenshot({ path, fullPage: true, animations: 'disabled' });
  await testInfo.attach(name, { path, contentType: 'image/png' });
  if (VISUAL) await expect(page).toHaveScreenshot(`${folder}-${name}.png`, { fullPage: true, animations: 'disabled' });
}

/** Экран помещается в ширину телефона: горизонтальной прокрутки нет. */
async function expectFitsWidth(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, 'экран шире телефона — появилась горизонтальная прокрутка').toBeLessThanOrEqual(0);
}

test.describe('матрица: записка — формат × значки × тема', () => {
  for (const theme of THEME_CASES) {
    for (const format of FORMATS) {
      for (const marks of MARKS) {
        test(`${theme.name} · ${format.id} · ${marks}`, async ({ app }, testInfo) => {
          await app.page.emulateMedia({ colorScheme: theme.colorScheme });
          await app.open({
            matches: [sampleMatch()],
            themeId: theme.themeId,
            settings: { haptics: true, confirmUndo: false, ledgerFormat: format.id, markStyle: marks },
          });
          await app.home.continueMatch();

          // Счёт и число сдач не зависят от вида записки.
          await app.sheet.expectScore(SAMPLE_SCORE.A, SAMPLE_SCORE.B);
          await app.sheet.expectHands(SAMPLE_HANDS);
          await expect(app.page.getByText('Висяк: 81 у «Вы» — решится в следующей сдаче')).toBeVisible();

          // Формат.
          await expect(app.page.locator(format.id === 'paper' ? '.paper' : `.ledger--${format.id}`)).toBeVisible();

          // Значки: в бумажных форматах и «Словами» картинок нет, бэйт подписан «Б1».
          const icons = !format.paper && marks !== 'words';
          if (icons) {
            await expect(app.sheet.ledger.getByRole('img', { name: 'бэйт 1' })).toBeVisible();
            await expect(app.sheet.ledger.getByRole('img', { name: '2 × терц' })).toBeVisible();
            await expect(app.sheet.ledger.getByRole('img', { name: 'лыжа' })).toBeVisible();
          } else {
            await expect(app.sheet.ledger.locator('.mark')).toHaveCount(0);
            await expect(app.sheet.ledger).toContainText('Б1');
          }
          await expect(app.sheet.ledger).toHaveCSS('font-family', format.paper ? /Caveat/ : /apple-system|system-ui|Segoe/);

          // Тема.
          expect(await app.token('--dn-bg')).toBe(theme.bg);
          await expect(app.page.locator('body')).toHaveCSS('background-color', rgb(theme.bg));

          await expectFitsWidth(app.page);
          await shot(app.page, testInfo, `ledger/${theme.name}`, `${format.id}_${marks}`);
        });
      }
    }
  }
});

test.describe('матрица: ввод сдачи — правила × своя клавиатура', () => {
  for (const c of RULE_TOGGLE_CASES) {
    for (const showKeypad of [false, true]) {
      test(`${c.name}, клавиатура ${showKeypad ? 'своя' : 'телефона'}`, async ({ app }, testInfo) => {
        await app.open({
          matches: [sampleMatch(c.rules)],
          settings: { haptics: true, confirmUndo: false, showKeypad },
        });
        await app.home.continueMatch();
        await app.sheet.addHand();
        await app.hand.expectOpen(SAMPLE_HANDS + 1);

        await expect(app.hand.comboChip('Мы', 'Терц')).toBeVisible();
        await expect(app.hand.comboChip('Мы', 'Полтина')).toBeVisible();
        await expect(app.hand.comboChip('Мы', 'Сотня')).toHaveCount(c.hundred ? 1 : 0);
        await expect(app.hand.special('Партия!')).toHaveCount(c.allowClosing ? 1 : 0);
        await expect(app.hand.keypad).toHaveCount(showKeypad ? 1 : 0);
        await expect(app.hand.pointsInput).toHaveAttribute('inputmode', showKeypad ? 'none' : 'numeric');

        await app.hand.tap('Штраф');
        await expect(app.page.getByRole('group', { name: 'Что со сдачей' })).toHaveCount(c.penaltyWithScore ? 1 : 0);
        await expectFitsWidth(app.page);
        await shot(app.page, testInfo, 'hand', `${c.file}_keypad-${+showKeypad}_penalty`);
        await app.hand.tap('Штраф');

        // Обычная сдача записывается при любом сочетании; «Вы» сыграли и забирают свой висяк из образца.
        await app.hand.playing('Вы');
        if (showKeypad) await app.hand.key('100');
        else await app.hand.points(100);
        await expect(app.hand.result).toContainText('Вы сыграли');
        await expectFitsWidth(app.page);
        await shot(app.page, testInfo, 'hand', `${c.file}_keypad-${+showKeypad}_normal`);
        await app.hand.save();
        await app.sheet.expectScore(SAMPLE_SCORE.A + 62, SAMPLE_SCORE.B + 100 + 81);
      });
    }
  }
});
