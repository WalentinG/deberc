import { expect, test } from './support/app';

/** Серии по умолчанию выключены — в этих сценариях включаем их в настройках. */
const SERIES_ON = { settings: { haptics: true, confirmUndo: false, seriesEnabled: true } };

// Серия партий: реванш за реваншем — общий счёт по партиям и общий расчёт.

test.describe('серия партий', () => {
  test('реванш начинает серию → строка в записке → блок на итогах → экран серии → перезапуск → «Закончить серию»', async ({ app }) => {
    // Каждая партия до 301 по 100 грн за партию: две сдачи по 162 — победа.
    const win = async (team: string) => {
      await app.playHand(team, 162, 'Нет, записать так');
      await app.playHand(team, 162, 'Нет, записать так');
      await app.expectEnd(`Победа «${team}»`);
    };

    await app.shareImage.withSystemShare();
    await app.open(SERIES_ON);
    await app.home.newMatch();
    // Серий ещё нет — продолжать нечего: «Серия» выключена.
    await expect(app.newMatch.seriesToggle).toHaveAttribute('aria-pressed', 'false');
    await app.newMatch.playTo(301);
    await app.newMatch.stake({ mode: 'За партию', price: 100, mars: 'без марса' });
    await app.newMatch.start();
    await app.sheet.expectOpen();
    await expect(app.seriesLine).toHaveCount(0);

    await test.step('первая партия: победа «Мы»; одна партия — ещё не серия', async () => {
      await win('Мы');
      await expect(app.endSettlement).toContainText('Вы → Мы: 100 грн');
      await expect(app.endSeries).toHaveCount(0);
    });

    await test.step('реванш продолжает серию: «Серия» включена, в записке — «партия 2»', async () => {
      await app.rematch();
      await expect(app.newMatch.seriesToggle).toHaveAttribute('aria-pressed', 'true');
      await expect(app.newMatch.seriesHint).toHaveText('Продолжаем серию «Мы — Вы»: партия 2, счёт 1 : 0');
      await app.newMatch.start();
      await app.sheet.expectOpen();
      await expect(app.seriesLine).toHaveText('Серия · партия 2 · 1 : 0');
    });

    await test.step('вторая партия: победа «Вы» — по партиям 1 : 1, по деньгам в расчёте', async () => {
      await win('Вы');
      await expect(app.endSeries).toContainText('Серия · партия 2');
      await expect(app.endSeries).toContainText('Мы 1 : 1 Вы');
      await expect(app.endSeries).toContainText('Мы — Вы: в расчёте (грн)');
    });

    await test.step('третья партия: победа «Мы» — 2 : 1, общий расчёт со взаимозачётом', async () => {
      await app.rematch();
      await app.newMatch.start();
      await expect(app.seriesLine).toHaveText('Серия · партия 3 · 1 : 1');
      await win('Мы');
      await expect(app.endSeries).toContainText('Мы 2 : 1 Вы');
      await expect(app.endSeries).toContainText('Вы → Мы: 100 грн');
      await expect(app.endSeries).toContainText('по 50 грн с игрока');
    });

    await test.step('экран серии: счёт, расчёт, партии по порядку; законченная партия открывает свои итоги', async () => {
      await app.endSeries.getByRole('button', { name: 'Все партии серии ›' }).click();
      await app.series.expectOpen('3 партии · идёт');
      await app.series.expectScore(2, 1);
      await expect(app.series.totals).toContainText('Вы → Мы: 100 грн');
      await expect(app.series.rows).toHaveCount(3);
      await expect(app.series.rows.nth(1)).toHaveAccessibleName('Партия 2: 0 : 324, победа Вы');
      await app.series.openMatch(2);
      await app.expectEnd('Победа «Вы»');
      await app.endOpenSheet();
      await app.sheet.expectScore(0, 324);
      await expect(app.seriesLine).toHaveText('Серия · партия 2 · 2 : 1');
      await app.back();
      await app.expectEnd('Победа «Вы»');
      await app.endClose();
      await app.series.expectOpen('3 партии · идёт');
      // Экран не шире телефона.
      expect(await app.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      // «Поделиться» отдаёт итог серии картинкой PNG.
      await app.series.share();
      await expect.poll(() => app.shareImage.shared()).toEqual([expect.objectContaining({ type: 'image/png' })]);
      await app.series.expectOpen('3 партии · идёт');
    });

    await test.step('после перезапуска серия на месте: в истории партии серии — под одним заголовком, он ведёт на экран серии', async () => {
      await app.restart();
      await app.home.openHistory();
      await expect(app.seriesHead).toHaveCount(1);
      await expect(app.seriesHead).toContainText('3 партии · идёт');
      await expect(app.seriesHead).toContainText('2 : 1');
      await app.seriesHead.click();
      await app.series.expectOpen('3 партии · идёт');
      await app.series.expectScore(2, 1);
    });

    await test.step('новая партия тех же пар продолжает серию; на главной — «партия 4 серии»', async () => {
      await app.page.goto('/');
      await app.home.newMatch();
      await expect(app.newMatch.seriesToggle).toHaveAttribute('aria-pressed', 'true');
      await expect(app.newMatch.seriesHint).toHaveText('Продолжаем серию «Мы — Вы»: партия 4, счёт 2 : 1');
      // Другое название пары — это уже не та серия.
      await app.newMatch.teamName(2, 'Они');
      await expect(app.newMatch.seriesToggle).toHaveAttribute('aria-pressed', 'false');
      await app.newMatch.teamName(2, 'Вы');
      await app.newMatch.start();
      await expect(app.seriesLine).toHaveText('Серия · партия 4 · 2 : 1');
      await app.page.goto('/');
      await app.home.expectOpen();
      await expect(app.seriesLine).toHaveText('Серия · партия 4 · 2 : 1');
    });

    await test.step('«⋯» → «Закончить серию»: серия закончена, следующая партия — уже не в ней', async () => {
      await app.seriesLine.click();
      await app.series.expectOpen('4 партии · идёт');
      await app.series.close();
      await app.series.expectOpen('4 партии · закончена');
      await app.series.expectScore(2, 1);
      await app.page.goto('/');
      await app.home.newMatch();
      await expect(app.newMatch.seriesToggle).toHaveAttribute('aria-pressed', 'false');
      await app.newMatch.start();
      await app.sheet.expectOpen();
      await expect(app.seriesLine).toHaveCount(0);
      const saved = await app.saved();
      expect(saved.matches!.map((m) => Boolean(m.seriesId))).toEqual([false, true, true, true, true]);
    });
  });

  test('закончили серию → возобновили → реванш продолжает её', async ({ app }) => {
    await app.open(SERIES_ON);
    await app.home.newMatch();
    await app.newMatch.series(true);
    await app.newMatch.playTo(301);
    await app.newMatch.start();
    await app.playHand('Мы', 162, 'Нет, записать так');
    await app.playHand('Мы', 162, 'Нет, записать так');
    await app.expectEnd('Победа «Мы»');
    await app.endSeries.getByRole('button', { name: 'Все партии серии ›' }).click();
    await app.series.close();
    await app.series.expectOpen('1 партия · закончена');
    await app.series.reopen();
    await app.series.expectOpen('1 партия · идёт');
    await app.back();
    await app.expectEnd('Победа «Мы»');
    await app.rematch();
    await expect(app.newMatch.seriesToggle).toHaveAttribute('aria-pressed', 'true');
    await expect(app.newMatch.seriesHint).toHaveText('Продолжаем серию «Мы — Вы»: партия 2, счёт 1 : 0');
    await app.newMatch.start();
    await expect(app.seriesLine).toHaveText('Серия · партия 2 · 1 : 0');
  });

  test('реванш с выключенной «Серией» — обычная партия', async ({ app }) => {
    await app.open(SERIES_ON);
    await app.startMatch((a) => a.newMatch.playTo(301));
    await app.playHand('Мы', 162, 'Нет, записать так');
    await app.playHand('Мы', 162, 'Нет, записать так');
    await app.expectEnd('Победа «Мы»');
    await app.rematch();
    await app.newMatch.series(false);
    await app.newMatch.start();
    await app.sheet.expectOpen();
    await expect(app.seriesLine).toHaveCount(0);
  });

  test('серия с первой партии: в карточке «Серия» только тумблер и подпись; следующая партия продолжает её сама', async ({ app }) => {
    await app.open(SERIES_ON);
    await app.home.newMatch();
    // Новая партия — одна карточка «Игроки» (названия пар и места), без старого поля «через запятую».
    await expect(app.page.getByRole('group', { name: 'Игроки' })).toHaveCount(1);
    await expect(app.page.getByPlaceholder(/через запятую/)).toHaveCount(0);
    await expect(app.newMatch.seriesToggle).toHaveAttribute('aria-pressed', 'false');
    await expect(app.newMatch.seriesHint).toHaveText('Общий счёт по партиям и общий расчёт');
    await app.newMatch.series(true);
    await expect(app.newMatch.seriesHint).toHaveText('Новая серия: эта партия — первая');
    // Внутри карточки ничего не раскрывается: ни автозакрытия, ни общего расчёта, ни выбора «продолжить / новая».
    const card = app.page.getByTestId('series-card');
    await expect(card.getByRole('group')).toHaveCount(0);
    await expect(card.getByRole('button')).toHaveCount(1);
    await app.newMatch.playTo(301);
    await app.newMatch.stake({ mode: 'За партию', price: 100, mars: 'без марса' });
    await app.newMatch.start();
    await app.sheet.expectOpen();
    await expect(app.seriesLine).toHaveText('Серия · партия 1 · 0 : 0');
    await app.playHand('Мы', 162, 'Нет, записать так');
    await app.playHand('Мы', 162, 'Нет, записать так');
    await app.expectEnd('Победа «Мы»');
    // Играли на интерес — общий расчёт серии показывается сам.
    await expect(app.endSeries).toContainText('Мы 1 : 0 Вы');
    await expect(app.endSeries).toContainText('Вы → Мы: 100 грн');

    // Новая партия (не реванш) тех же пар: серия продолжается сама, подставлены цель и расчёт.
    await app.page.goto('/');
    await app.home.newMatch();
    await expect(app.newMatch.seriesToggle).toHaveAttribute('aria-pressed', 'true');
    await expect(app.newMatch.seriesHint).toHaveText('Продолжаем серию «Мы — Вы»: партия 2, счёт 1 : 0');
    await expect(app.newMatch.stakeToggle).toHaveAttribute('aria-pressed', 'true');
    await app.newMatch.start();
    await expect(app.seriesLine).toHaveText('Серия · партия 2 · 1 : 0');
    await app.seriesLine.click();
    await app.series.expectOpen('2 партии · идёт');
    // Автозакрытие — глобальное, из Настроек.
    await expect(app.page.getByText('Закончится сама через 12 ч без новых партий')).toBeVisible();
    await expect(app.series.totals).toContainText('Вы → Мы: 100 грн');

    // «начать новую серию» — тихая ссылка: старая серия закончена, новая — с этой партии.
    await app.page.goto('/');
    await app.home.newMatch();
    await app.newMatch.seriesMode('начать новую серию');
    await expect(app.newMatch.seriesHint).toHaveText('Новая серия: эта партия — первая');
    await app.newMatch.start();
    await expect(app.seriesLine).toHaveText('Серия · партия 1 · 0 : 0');
    const saved = await app.saved();
    const ids = saved.matches!.map((m) => m.seriesId);
    expect(ids[0]).toBeTruthy();
    expect(ids[1]).toBe(ids[2]);
    expect(ids[0]).not.toBe(ids[1]);
    expect(saved.matches!.every((m) => m.seriesOptions === undefined)).toBe(true);
  });

  test('серия без расчёта — блока «Общий расчёт» нет', async ({ app }) => {
    await app.open(SERIES_ON);
    await app.startMatch((a) => a.newMatch.playTo(301));
    await app.playHand('Мы', 162, 'Нет, записать так');
    await app.playHand('Мы', 162, 'Нет, записать так');
    await app.expectEnd('Победа «Мы»');
    await app.rematch();
    await app.newMatch.start();
    await app.seriesLine.click();
    await app.series.expectOpen('2 партии · идёт');
    await expect(app.series.totals).toHaveCount(0);
  });

  test('выключили серии в настройках — реванш без серии, строк серии нет, номера серий целы', async ({ app }) => {
    await app.open(SERIES_ON);
    await app.startMatch((a) => a.newMatch.playTo(301));
    await app.playHand('Мы', 162, 'Нет, записать так');
    await app.playHand('Мы', 162, 'Нет, записать так');
    await app.expectEnd('Победа «Мы»');
    await app.rematch();
    await app.newMatch.start();
    await expect(app.seriesLine).toHaveText('Серия · партия 2 · 1 : 0');

    await app.page.goto('/');
    await app.home.expectOpen();
    await app.home.openSettings();
    await app.settings.open('Серии партий');
    await app.settings.toggle('Серии партий', false);
    await expect(app.page.getByRole('button', { name: 'Реванш продолжает серию' })).toHaveCount(0);

    await app.page.goto('/');
    await app.home.expectOpen();
    await expect(app.seriesLine).toHaveCount(0);
    await app.home.openHistory();
    await expect(app.seriesHead).toHaveCount(0);

    // Реванш после второй партии — без карточки «Серия» и без серии.
    await app.page.goto('/');
    await app.home.expectOpen();
    await app.home.continueMatch();
    await app.playHand('Мы', 162, 'Нет, записать так');
    await app.playHand('Мы', 162, 'Нет, записать так');
    await app.expectEnd('Победа «Мы»');
    await expect(app.endSeries).toHaveCount(0);
    await app.rematch();
    await expect(app.newMatch.seriesToggle).toHaveCount(0);
    await app.newMatch.start();
    await app.sheet.expectOpen();
    await expect(app.seriesLine).toHaveCount(0);
    const saved = await app.saved();
    // Номера серий у первых двух партий не стёрты.
    expect(saved.matches!.map((m) => Boolean(m.seriesId))).toEqual([false, true, true]);
  });

  test('серия по-украински: экран серии без непереведённых строк', async ({ app }) => {
    app.useLang('uk');
    await app.open({ settings: { haptics: true, confirmUndo: false, language: 'uk', seriesEnabled: true } });
    await app.startMatch(async (a) => {
      await a.newMatch.teamName(1, 'Одеса');
      await a.newMatch.teamName(2, 'Київ');
      await a.newMatch.playTo(301);
      await a.newMatch.stake({ mode: 'За партию', price: 100, mars: app.t('без марса') });
    });
    await app.playHand('Одеса', 162, 'Нет, записать так');
    await app.playHand('Одеса', 162, 'Нет, записать так');
    await app.expectEnd('Победа «Одеса»');
    await app.rematch();
    expect(await app.untranslated()).toEqual([]);
    await app.newMatch.start();
    await expect(app.seriesLine).toHaveText('Серія · партія 2 · 1 : 0');
    await app.seriesLine.click();
    await app.series.expectOpen('2 партії · триває');
    await expect(app.series.totals).toContainText('Київ → Одеса: 100 грн');
    expect(await app.untranslated()).toEqual([]);
  });
});
