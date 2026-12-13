import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Page, TestInfo } from '@playwright/test';
import { expect, test } from './support/app';
import { rulesWith } from '../src/test/builders';
import { ALIGNS, DEALERS, FORMATS, LANG_CASES, lean, MARKS, rgb, RULE_TOGGLE_CASES, SAMPLE_HANDS, SAMPLE_SCORE, sampleMatch, THEME_CASES } from './support/matrix';

// МАТРИЦА НАСТРОЕК. Настройки вида записки и правила влияют друг на друга, поэтому проверяем
// не по одной, а в сочетаниях. Обычный прогон (`npm run test:e2e`) берёт ВЫБОРКУ: каждое значение каждой
// настройки встречается хотя бы раз (см. lean() в support/matrix.ts) — полный перебор уже делают быстрые
// тесты компонентов. ВСЕ сочетания — `npm run test:e2e:full` (E2E_FULL=1; в CI — раз в сутки и по кнопке): формат × значки × тема (записка), переключатели правил × клавиатура (ввод сдачи)
// порядок сдач × «кто сдавал», расположение цифр × формат и язык × формат × значки (перевод записки и ввода сдачи).
// и «Счёт вверху» × свёрнутая история × формат.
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
  const cases = THEME_CASES.flatMap((theme) => FORMATS.flatMap((format) => MARKS.map((marks) => ({ theme, format, marks }))));
  for (const { theme, format, marks } of lean(cases, (c) => c.theme.name, (c) => c.format.id, (c) => c.marks)) {
    test(`${theme.name} · ${format.id} · ${marks}`, async ({ app }, testInfo) => {
      await app.page.emulateMedia({ colorScheme: theme.colorScheme });
      await app.open({
        matches: [sampleMatch()],
        themeId: theme.themeId,
        settings: { haptics: true, confirmUndo: false, ledgerFormat: format.id, markStyle: marks, ...(theme.mode ? { colorScheme: theme.mode } : {}) },
      });
      await app.home.continueMatch();

      // Счёт и число сдач не зависят от вида записки.
      await app.sheet.expectScore(SAMPLE_SCORE.A, SAMPLE_SCORE.B);
      await app.sheet.expectHands(SAMPLE_HANDS);
      await expect(app.page.getByText('Висяк: 81 у «Вы» — решится в следующей сдаче')).toBeVisible();

      // Формат.
      await expect(app.page.locator(format.id === 'paper' ? '.paper' : `.ledger--${format.id}`)).toBeVisible();

      // Значки: в бумажных форматах, «Словами» и «Без пометок» картинок нет, бэйт подписан «Б1».
      const icons = !format.paper && marks !== 'words' && marks !== 'none';
      if (icons) {
        await expect(app.sheet.ledger.getByRole('img', { name: 'бэйт 1' })).toBeVisible();
        await expect(app.sheet.ledger.getByRole('img', { name: '2 × терц' })).toBeVisible();
        await expect(app.sheet.ledger.getByRole('img', { name: 'лыжа' })).toBeVisible();
      } else {
        await expect(app.sheet.ledger.locator('.mark')).toHaveCount(0);
        await expect(app.sheet.ledger).toContainText('Б1');
        // «Без пометок»: кроме «Б1» — никаких тегов (в «Очки за сдачу» ещё теги штрафов «−100»).
        if (marks === 'none' && !format.paper) {
          await expect(app.sheet.ledger.locator('.tag').filter({ hasNotText: /^−\d+$/ })).toHaveText(['Б1']);
        }
      }
      await expect(app.sheet.ledger).toHaveCSS('font-family', format.paper ? /Caveat/ : /apple-system|system-ui|Segoe/);

      // Тема.
      expect(await app.token('--dn-bg')).toBe(theme.bg);
      await expect(app.page.locator('body')).toHaveCSS('background-color', rgb(theme.bg));

      await expectFitsWidth(app.page);
      await shot(app.page, testInfo, `ledger/${theme.name}`, `${format.id}_${marks}`);
    });
  }
});

test.describe('матрица: ввод сдачи — правила × своя клавиатура', () => {
  const cases = RULE_TOGGLE_CASES.flatMap((c) => [false, true].map((showKeypad) => ({ c, showKeypad })));
  const dims = [(x: (typeof cases)[number]) => x.c.hundred, (x: (typeof cases)[number]) => x.c.penaltyWithScore, (x: (typeof cases)[number]) => x.showKeypad];
  for (const { c, showKeypad } of lean(cases, ...dims)) {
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
      // Досрочного закрытия («Партия!») нет ни при каких правилах.
      await expect(app.page.locator('.chip--dashed')).toHaveText([/^Бэйт/, /^Лыжа/, /^Штраф/]);
      await expect(app.hand.keypad).toHaveCount(showKeypad ? 1 : 0);
      await expect(app.hand.pointsInput).toHaveAttribute('inputmode', showKeypad ? 'none' : 'numeric');

      await app.hand.tap('Штраф');
      // «Записать сдачу» и «Пересдаёт тот же» — всегда в панели штрафа, правило penaltyWithScore больше ни на что не влияет.
      await expect(app.page.locator('.panel .toggle')).toHaveCount(2);
      await expectFitsWidth(app.page);
      await shot(app.page, testInfo, 'hand', `${c.file}_keypad-${+showKeypad}_penalty`);
      await app.hand.tap('Штраф', 2); // игравшим → соперникам → снят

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
});

test.describe('матрица: порядок сдач × «кто сдавал» × формат', () => {
  // Значки: игривые для всех способов; «Без пометок» — только со «Значком» (там пометка становится тегом).
  const cases = FORMATS.flatMap((format) =>
    [true, false].flatMap((newestFirst) => [
      ...DEALERS.map((dealerStyle) => ({ format, newestFirst, dealerStyle, marks: 'playful' as const })),
      { format, newestFirst, dealerStyle: 'icon' as const, marks: 'none' as const },
    ]),
  );
  for (const { format, newestFirst, dealerStyle, marks } of lean(cases, (c) => c.format.id, (c) => c.newestFirst, (c) => c.dealerStyle, (c) => c.marks)) {
    test(`${format.id} · ${marks} · ${newestFirst ? 'новые сверху' : 'по порядку'} · кто сдавал: ${dealerStyle}`, async ({ app }, testInfo) => {
      await app.open({
        matches: [sampleMatch()],
        settings: { haptics: true, confirmUndo: false, ledgerFormat: format.id, markStyle: marks, newestFirst, dealerStyle },
      });
      await app.home.continueMatch();
      await app.sheet.expectScore(SAMPLE_SCORE.A, SAMPLE_SCORE.B);

      const inOrder = Array.from({ length: SAMPLE_HANDS }, (_, i) => i + 1);
      expect(await app.sheet.handOrder()).toEqual(newestFirst ? [...inOrder].reverse() : inOrder);

      // Сдававшая пара отмечена в каждой сдаче — или нигде — и только выбранным способом.
      await expect(app.sheet.dealerMarks).toHaveCount(dealerStyle === 'off' ? 0 : SAMPLE_HANDS);
      const count = (selector: string, style: string) =>
        expect(app.sheet.ledger.locator(selector), selector).toHaveCount(dealerStyle === style ? SAMPLE_HANDS : 0);
      if (format.id === 'paper') {
        // На бумаге фон и обводка — на строке итога, остальные способы — буква «с» у прибавки.
        await count('.paper__line--tint', 'tint');
        await count('.paper__line--outline', 'outline');
        await expect(app.sheet.ledger.locator('.paper__delta').filter({ hasText: / с$/ })).toHaveCount(
          ['icon', 'arrow', 'number', 'deck'].includes(dealerStyle) ? SAMPLE_HANDS : 0,
        );
      } else {
        await count('.lcol--dealer', 'tint');
        await count('.lcol--outline', 'outline');
        await count('.dealer-arrow', 'arrow');
        await expect(app.sheet.ledger).toHaveClass(dealerStyle === 'number' || dealerStyle === 'deck' ? /ledger--num-side/ : /^(?!.*ledger--num-side)/);
      }
      if (dealerStyle === 'number' && format.id !== 'paper') {
        // Номер сдачи — со стороны сдававших: 1, 3, 5 слева (первая пара), 2, 4 справа.
        const rows = app.sheet.ledger.locator('.ledger__row:not(.ledger__row--head):not(.ledger__row--next)');
        const left = await rows.locator('.ledger__num:not(.ledger__num--right)').allTextContents();
        const right = await rows.locator('.ledger__num--right').allTextContents();
        const byHand = (list: string[]) => (newestFirst ? [...list].reverse() : list);
        expect(byHand(left)).toEqual(['1', '', '3', '', '5']);
        expect(byHand(right)).toEqual(['', '2', '', '4', '']);
      }
      if (dealerStyle === 'arrow' && format.id !== 'paper') {
        // Сдают по очереди, начиная с первой пары; пятая сдача — пересдача, её сдают те же, кто сдал бы шестую.
        const arrows = await app.sheet.ledger.locator('.dealer-arrow').allTextContents();
        expect(newestFirst ? arrows.reverse() : arrows).toEqual(['‹', '›', '‹', '›', '‹']);
      }
      // Бэйт виден при любом сочетании.
      if (!format.paper && marks === 'playful') await expect(app.sheet.mark('бэйт', ' 1')).toBeVisible();
      else await expect(app.sheet.ledger).toContainText('Б1');

      // Нажатие на вторую сдачу открывает именно её, где бы она ни стояла.
      await app.sheet.editHand(2);
      await app.hand.expectOpen(2);
      await app.hand.cancel();

      await expectFitsWidth(app.page);
      await shot(app.page, testInfo, 'order-dealer', `${format.id}_${marks}_newest-${+newestFirst}_dealer-${dealerStyle}`);
    });
  }
});

test.describe('матрица: расположение цифр × формат × «кто сдавал» (фон, обводка, номер сбоку)', () => {
  const cases = FORMATS.flatMap((format) => ALIGNS.flatMap((align) => (['off', 'tint', 'outline', 'number'] as const).map((dealerStyle) => ({ format, align, dealerStyle }))));
  for (const { format, align, dealerStyle } of lean(cases, (c) => c.format.id, (c) => c.align, (c) => c.dealerStyle)) {
    test(`${format.id} · ${align} · кто сдавал: ${dealerStyle}`, async ({ app }, testInfo) => {
      await app.open({
        matches: [sampleMatch()],
        settings: { haptics: true, confirmUndo: false, ledgerFormat: format.id, ledgerAlign: align, dealerStyle },
      });
      await app.home.continueMatch();
      await app.sheet.expectScore(SAMPLE_SCORE.A, SAMPLE_SCORE.B);
      await app.sheet.expectHands(SAMPLE_HANDS);
      await expect(app.sheet.ledger).toHaveClass(new RegExp(`ledger--align-${align}`));

      // Слева: обе колонки от левого края. Зеркально: вторая пара — от правого. По центру: обе по центру. К центру: первая — от правого.
      const a = app.sheet.column(0).first();
      const b = app.sheet.column(1).first();
      if (align === 'center') {
        await expect(a).toHaveCSS('text-align', 'center');
        await expect(b).toHaveCSS('text-align', 'center');
      } else if (align === 'inward') {
        // К центру: «Мы» прижаты вправо, «Вы» — влево, к линии между колонками.
        await expect(a).toHaveCSS('text-align', 'right');
        await expect(b).not.toHaveCSS('text-align', /right|center/);
      } else {
        await expect(a).not.toHaveCSS('text-align', /right|center/);
        if (align === 'mirror') await expect(b).toHaveCSS('text-align', 'right');
        else await expect(b).not.toHaveCSS('text-align', /right|center/);
      }
      // Цифры обеих пар остаются внутри записки при любом расположении.
      const box = (await app.sheet.ledger.boundingBox())!;
      for (const col of [a, b]) {
        const c = (await col.boundingBox())!;
        expect(c.x).toBeGreaterThanOrEqual(box.x - 1);
        expect(c.x + c.width).toBeLessThanOrEqual(box.x + box.width + 1);
      }

      await expectFitsWidth(app.page);
      await shot(app.page, testInfo, 'align', `${format.id}_${align}_dealer-${dealerStyle}`);
    });
  }
});

test.describe('матрица: начальный счёт × формат × порядок сдач × номер сбоку', () => {
  const START = { A: 300, B: 200 };
  const cases = FORMATS.flatMap((format) => [false, true].flatMap((newestFirst) => (['off', 'number'] as const).map((dealerStyle) => ({ format, newestFirst, dealerStyle }))));
  for (const { format, newestFirst, dealerStyle } of lean(cases, (c) => c.format.id, (c) => c.newestFirst, (c) => c.dealerStyle)) {
    test(`${format.id} · ${newestFirst ? 'новые сверху' : 'по порядку'} · кто сдавал: ${dealerStyle}`, async ({ app }, testInfo) => {
      await app.open({
        matches: [{ ...sampleMatch(), start: START }],
        settings: { haptics: true, confirmUndo: false, ledgerFormat: format.id, newestFirst, dealerStyle },
      });
      // Главная и записка считают от начального счёта.
      await app.home.expectCurrentScore(SAMPLE_SCORE.A + START.A, SAMPLE_SCORE.B + START.B);
      await app.home.continueMatch();
      await app.sheet.expectScore(SAMPLE_SCORE.A + START.A, SAMPLE_SCORE.B + START.B);
      await app.sheet.expectHands(SAMPLE_HANDS);
      const inOrder = Array.from({ length: SAMPLE_HANDS }, (_, i) => i + 1);
      expect(await app.sheet.handOrder()).toEqual(newestFirst ? [...inOrder].reverse() : inOrder);

      if (format.id === 'paper') {
        // На бумаге начало — первая строчка столбика (последняя, если новые сверху), без прибавки.
        const lines = app.sheet.column(0).locator('.paper__line');
        await expect(lines).toHaveCount(SAMPLE_HANDS + 1);
        const start = newestFirst ? lines.last() : lines.first();
        await expect(start).toHaveText(String(START.A));
      } else {
        await expect(app.sheet.startRow).toHaveCount(1);
        await expect(app.sheet.startRow).toContainText(`начало${START.A}начало${START.B}`);
        // Строка «начало» — перед первой сдачей: сверху или, если новые сверху, в самом низу.
        const rows = app.sheet.ledger.locator('.ledger__row:not(.ledger__row--head):not(.ledger__row--next)');
        await expect(rows).toHaveCount(SAMPLE_HANDS + 1);
        await expect(newestFirst ? rows.last() : rows.first()).toHaveClass(/ledger__row--start/);
      }

      // Новая сдача считается от счёта с началом.
      await app.sheet.addHand();
      await app.hand.playing('Вы');
      await app.hand.points(100);
      await expect(app.hand.resultLine).toContainText(`→ ${SAMPLE_SCORE.A + START.A + 62} : ${SAMPLE_SCORE.B + START.B + 100 + 81}`);
      await app.hand.cancel();

      await expectFitsWidth(app.page);
      await shot(app.page, testInfo, 'start', `${format.id}_newest-${+newestFirst}_dealer-${dealerStyle}`);
    });
  }
});

test.describe('матрица: пометка победы × формат × значки', () => {
  const cases = FORMATS.flatMap((format) => MARKS.map((marks) => ({ format, marks })));
  for (const { format, marks } of lean(cases, (c) => c.format.id, (c) => c.marks)) {
    test(`${format.id} · ${marks}`, async ({ app }, testInfo) => {
      // Образец до 301: «Мы» победили (303 : 124), партия завершена.
      const won = { ...sampleMatch(rulesWith({ target: 301 })), finishedAt: 1 };
      await app.open({ matches: [won], settings: { haptics: true, confirmUndo: false, ledgerFormat: format.id, markStyle: marks } });
      await app.home.openHistory();
      await app.page.locator('.match-card').first().click();
      await app.endOpenSheet();
      await app.sheet.expectSubtitle('партия окончена');
      await app.sheet.expectScore(SAMPLE_SCORE.A, SAMPLE_SCORE.B);

      const ledger = app.sheet.ledger;
      if (format.id === 'paper') {
        // На бумаге — звёздочка у последнего итога победителей.
        await expect(ledger.locator('.paper__delta').filter({ hasText: '★' })).toHaveCount(1);
        await expect(app.sheet.column(0).locator('.paper__delta').filter({ hasText: '★' })).toHaveCount(1);
      } else if (format.id === 'symbols') {
        // «Символами» пометок не рисует — победу видно по шапке.
        await expect(ledger).not.toContainText('победа');
      } else if (marks === 'words' || marks === 'none') {
        await expect(ledger.locator('.tag').filter({ hasText: /^победа$/ })).toHaveCount(1);
        await expect(app.sheet.column(1).locator('.tag').filter({ hasText: /^проиграли$/ })).toHaveCount(1);
      } else {
        await expect(app.sheet.mark('победа')).toHaveCount(1);
        await expect(app.sheet.column(0).getByRole('img', { name: 'победа' })).toBeVisible();
        await expect(app.sheet.column(1).getByRole('img', { name: 'проиграли' })).toHaveCount(1);
      }
      // Шапка: кубок и «победа» у победителей, «проиграли» у соперников — при любом формате.
      await expect(app.sheet.scoreCard(0)).toContainText('победа');
      await expect(app.sheet.scoreCard(1)).toContainText('проиграли');
      await expectFitsWidth(app.page);
      await shot(app.page, testInfo, 'win', `${format.id}_${marks}`);
    });
  }
});

test.describe('матрица: язык × формат записки × значки', () => {
  for (const { lang, names } of LANG_CASES) {
    const cases = FORMATS.flatMap((format) => (['playful', 'words'] as const).map((marks) => ({ format, marks })));
    for (const { format, marks } of lean(cases, (c) => c.format.id, (c) => c.marks)) {
      test(`${lang} · ${format.id} · ${marks}`, async ({ app }, testInfo) => {
        app.useLang(lang);
        await app.open({
          matches: [sampleMatch(undefined, names)],
          // «Кто сдавал» включено, чтобы проверить и перевод этой пометки.
          settings: { haptics: true, confirmUndo: false, ledgerFormat: format.id, markStyle: marks, language: lang, dealerStyle: 'icon', ledgerAlign: 'mirror' },
        });
        await expect(app.page.locator('html')).toHaveAttribute('lang', lang);
        await app.home.continueMatch();

        await app.sheet.expectScore(SAMPLE_SCORE.A, SAMPLE_SCORE.B);
        await app.sheet.expectHands(SAMPLE_HANDS);
        await app.sheet.expectTitle(app.t('До 1001 · Клабор'));
        // Пятая сдача — штраф-пересдача: её сдавала первая команда, она же и пересдаёт.
        await app.sheet.expectSubtitle(app.t(`сдача 6 · сдают ${names.A}`));
        await expect(app.sheet.addHandButton).toBeVisible();

        if (!format.paper && marks === 'playful') {
          await expect(app.sheet.mark('бэйт', ' 1')).toBeVisible();
          await expect(app.sheet.mark('2 × терц')).toBeVisible();
          await expect(app.sheet.mark('лыжа')).toBeVisible();
        } else if (!format.paper) {
          for (const tag of [`2×${app.t('терц')}`, app.t('белла'), 'Б1', app.t('лыжа'), app.t('пересдача')]) {
            await expect(app.sheet.ledger.locator('.tag').filter({ hasText: tag })).toHaveCount(1);
          }
        }
        await expect(app.sheet.dealerMarks).toHaveCount(SAMPLE_HANDS);

        await app.sheet.openMenu();
        await expect(app.sheet.menuItem('Отменить последнюю сдачу')).toBeVisible();
        await expect(app.sheet.menuItem('Завершить партию')).toBeVisible();
        await expect(app.sheet.menuItem('Удалить партию')).toBeVisible();
        if (lang === 'uk') expect(await app.untranslated()).toEqual([]);
        await app.sheet.closeMenu();

        if (lang === 'uk') expect(await app.untranslated()).toEqual([]);
        await expectFitsWidth(app.page);
        await shot(app.page, testInfo, `lang/${lang}`, `ledger_${format.id}_${marks}`);
      });
    }

    test(`${lang} · ввод сдачи: все режимы`, async ({ app }, testInfo) => {
      app.useLang(lang);
      const all = RULE_TOGGLE_CASES[RULE_TOGGLE_CASES.length - 1]!; // всё включено
      await app.open({
        matches: [sampleMatch(all.rules, names)],
        settings: { haptics: true, confirmUndo: false, showKeypad: true, language: lang },
      });
      await app.home.continueMatch();
      await app.sheet.addHand();
      await app.hand.expectOpen(SAMPLE_HANDS + 1);
      const check = async (name: string) => {
        if (lang === 'uk') expect(await app.untranslated(), name).toEqual([]);
        await expectFitsWidth(app.page);
        await shot(app.page, testInfo, `lang/${lang}`, `hand_${name}`);
      };

      // В образце висяк у второй пары — по умолчанию играют они.
      await expect(app.hand.playingButton(names.B)).toHaveAttribute('aria-pressed', 'true');
      await app.hand.playing(names.A);
      await app.hand.combo(names.A, 'Терц');
      await app.hand.combo(names.A, 'Сотня');
      await app.hand.bella(names.B);
      await app.hand.key('200');
      await expect(app.hand.result).toContainText(`${names.A} ${app.t('сыграли')}`);
      await check('normal');

      await app.hand.tap('Бэйт');
      await app.hand.tap('Лыжа');
      await expect(app.hand.result).toContainText(`${app.t('Бэйт у')} ${names.A}`);
      await check('bait-ski');
      await app.hand.tap('Лыжа');

      await app.hand.tap('Штраф');
      await app.hand.penaltyOption('Записать сдачу');
      await check('penalty-score');

      await app.hand.tap('Штраф');
      await app.hand.playing(names.B);
      await app.hand.clear();
      await app.hand.key('120');
      await app.hand.save();
      await app.sheet.expectHands(SAMPLE_HANDS + 1);
    });
  }
});

test.describe('матрица: «Счёт вверху» × свёрнутая история × формат', () => {
  // Четыре сочетания «счёт × свёрнуто» ведут себя по-разному — каждое встречается хотя бы раз, как и каждый формат.
  const cases = FORMATS.flatMap((format) => [true, false].flatMap((showScoreHeader) => [false, true].map((ledgerCollapsed) => ({ format, showScoreHeader, ledgerCollapsed }))));
  for (const { format, showScoreHeader, ledgerCollapsed } of lean(cases, (c) => c.format.id, (c) => `${c.showScoreHeader}-${c.ledgerCollapsed}`)) {
    const name = `${format.id} · счёт ${showScoreHeader ? 'вверху' : 'скрыт'} · ${ledgerCollapsed ? 'свёрнуто' : 'все сдачи'}`;
    test(name, async ({ app }, testInfo) => {
      await app.open({
        matches: [sampleMatch()],
        settings: { haptics: true, confirmUndo: false, ledgerFormat: format.id, showScoreHeader, ledgerCollapsed },
      });
      await app.home.continueMatch();
      await expect(app.page.locator('.score-card')).toHaveCount(showScoreHeader ? 2 : 0);
      if (showScoreHeader) await app.sheet.expectScore(SAMPLE_SCORE.A, SAMPLE_SCORE.B);
      if (ledgerCollapsed && showScoreHeader) {
        // Счёт и так виден вверху — записку прячем целиком.
        await expect(app.page.locator('.ledger, .paper')).toHaveCount(0);
      } else if (ledgerCollapsed) {
        // Ни счёта, ни истории — остаётся последняя сдача с итогом.
        await expect(app.page.getByRole('button', { name: `Сдача ${SAMPLE_HANDS}, исправить` }).first()).toBeVisible();
        await expect(app.page.getByRole('button', { name: 'Сдача 1, исправить' })).toHaveCount(0);
        // «Символами» итог нарисован палками и кругами — цифр в тексте нет.
        if (format.id !== 'symbols') await expect(app.page.locator('.ledger, .paper').first()).toContainText(String(SAMPLE_SCORE.A));
      } else {
        await app.sheet.expectHands(SAMPLE_HANDS);
      }
      await expectFitsWidth(app.page);
      await shot(app.page, testInfo, 'header-collapse', name.replace(/[ ·]+/g, '-'));
    });
  }
});
