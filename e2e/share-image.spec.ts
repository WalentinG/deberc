import { mkdirSync, writeFileSync } from 'node:fs';
import type { HandInput } from '../src/domain/types';
import { hands, match, stakeWith } from '../src/test/builders';
import { expect, test } from './support/app';

// «Поделиться картинкой»: итоги партии картинкой — с экрана итогов; записка со сдачами — пунктом «Поделиться» в «⋯» вверху записки.
// Картинку рисует настоящий canvas, поэтому сценарий живёт здесь, а не в тестах экранов.

/**
 * Длинная партия с расчётом: 18 сдач, «Мы» победили 1035 : 232.
 * Терцы, белла, бэйты у обеих пар (у «Вы» — до штрафа), висяк, лыжа, ручной штраф.
 */
const long: Partial<HandInput>[] = [
  hands.made({ combos: { A: ['terz'], B: [] } }),
  hands.made({ playing: 'B', cardsA: 60 }),
  hands.bait({ playing: 'B', cardsA: 100 }),
  hands.hanging(),
  hands.made({ cardsA: 90, bella: 'A' }),
  hands.penalty({ penalty: { team: 'B', points: 100, withScore: false } }),
  hands.made({ playing: 'B', cardsA: 50, combos: { A: [], B: ['fifty'] } }),
  hands.bait(),
  hands.made({ cardsA: 110 }),
  hands.bait({ playing: 'B', cardsA: 120 }),
  hands.made({ playing: 'B', cardsA: 70 }),
  hands.made({ cardsA: 95 }),
  hands.ski(),
  hands.made({ playing: 'B', cardsA: 40 }),
  hands.made({ cardsA: 100 }),
  hands.bait({ playing: 'B', cardsA: 130 }),
  hands.made({ cardsA: 120 }),
  hands.made({ cardsA: 140, combos: { A: ['terz'], B: [] } }),
];

const finishedMatch = () => match(long, { finishedAt: 3_600_000, stake: stakeWith() });

test.describe('поделиться картинкой', () => {
  test('итоги партии: картинка итогов (как экран, без сдач) открывается на весь экран и закрывается', async ({ app }) => {
    await app.shareImage.withoutSystemShare();
    await app.open({ matches: [finishedMatch()] });
    // Законченная партия открывается сразу на итогах.
    await app.home.unfinished('Мы').first().click();
    await app.expectEnd('Победа «Мы»');
    // Пометки — как в записке (ненулевые), события сдач — на графике.
    await app.expectEndMarks('Мы', ['Терцы: ×2', 'Беллы: ×1', 'Бэйты: ×1']);
    await app.expectEndMarks('Вы', ['Полтины: ×1', 'Бэйты: ×3', 'Лыжи: ×1', 'Штрафы: −300']);
    // 3 бэйта «Вы» и 1 «Мы», висяк, лыжа, ручной штраф и штраф за 3-й бэйт «Вы» — полосками.
    await expect(app.endChart.locator('[data-event]')).toHaveCount(8);
    await expect(app.endChart.locator('[data-event="penalty"]')).toHaveCount(2);

    await app.shareImage.endButton.click();
    const size = await app.shareImage.expectPainted();
    expect(size.height).toBeGreaterThan(1500);
    await expect(app.shareImage.image).toHaveAttribute('alt', /^Мы \d+ : \d+ Вы\. Победа «Мы»$/);
    // Фон картинки — фон текущей темы.
    expect(await app.shareImage.pixel()).toBe((await app.token('--dn-bg')).toLowerCase());

    // Пример картинки — рядом со скриншотами матрицы, чтобы посмотреть глазами.
    mkdirSync('e2e-artifacts', { recursive: true });
    writeFileSync('e2e-artifacts/share-end-image.png', await app.shareImage.png());

    await app.shareImage.close();
    await app.expectEnd('Победа «Мы»');
  });

  test('законченная партия: значок «Поделиться» в записке — по-прежнему записка со сдачами, а не картинка итогов', async ({ app }) => {
    await app.shareImage.withoutSystemShare();
    await app.open({ matches: [finishedMatch()] });
    await app.home.unfinished('Мы').first().click();
    await app.shareImage.endButton.click();
    const end = await app.shareImage.expectPainted();
    await app.shareImage.close();

    await app.endOpenSheet();
    await app.sheet.openMenu();
    await expect(app.sheet.menuItem('Поделиться')).toContainText(app.t('итог партии и сдачи'));
    await app.sheet.menuItem('Поделиться').click();
    const ledger = await app.shareImage.expectPainted();
    expect(ledger.height).not.toBe(end.height);
    mkdirSync('e2e-artifacts', { recursive: true });
    writeFileSync('e2e-artifacts/share-image.png', await app.shareImage.png());
  });

  test('незаконченная партия: значок «Поделиться» вверху записки — текущий счёт, в тёмной теме', async ({ app }) => {
    await app.page.emulateMedia({ colorScheme: 'dark' });
    await app.shareImage.withoutSystemShare();
    await app.open({ matches: [match([hands.made(), hands.bait()])] });
    await app.home.continueMatch();
    await app.sheet.openMenu();
    await expect(app.sheet.menuItem('Поделиться')).toContainText(app.t('текущий счёт и сдачи'));
    await app.sheet.menuItem('Поделиться').click();

    await app.shareImage.expectPainted();
    await expect(app.shareImage.image).toHaveAttribute('alt', 'Мы 100 : 224 Вы. Партия идёт');
    expect(await app.shareImage.pixel()).toBe((await app.token('--dn-bg')).toLowerCase());
    mkdirSync('e2e-artifacts', { recursive: true });
    writeFileSync('e2e-artifacts/share-image-dark.png', await app.shareImage.png());

    await app.shareImage.close();
    await app.sheet.expectScore(100, 224);
  });

  test('устройство умеет делиться файлами: PNG уходит в системное «Поделиться», окна нет', async ({ app }) => {
    await app.shareImage.withSystemShare();
    await app.open({ matches: [match([hands.made()])] });
    await app.home.continueMatch();
    await app.sheet.openMenu();
    await app.sheet.menuItem('Поделиться').click();

    await expect.poll(() => app.shareImage.shared()).toHaveLength(1);
    const [file] = await app.shareImage.shared();
    expect(file).toMatchObject({ name: 'deberts-notes.png', type: 'image/png' });
    expect(file!.size).toBeGreaterThan(5_000);
    await expect(app.shareImage.viewer).toBeHidden();
  });
});
