import { hands, match, rulesWith } from '../src/test/builders';
import { expect, test } from './support/app';

// Главный сценарий: партия от «Новая партия» до истории.

test.describe('партия от начала до конца', () => {
  test('сдачи всех видов → счёт → отмена через ⋯ → исправление → перезапуск', async ({ app }) => {
    await app.open();
    await app.home.expectNoCurrentMatch();
    await app.startMatch();
    await app.sheet.expectTitle('До 1001 · Клабор');
    await app.sheet.expectSubtitle('сдача 1 · сдают Мы');
    await app.sheet.expectHands(0);

    await test.step('обычная сдача: Мы сыграли 100 : 62', async () => {
      await app.sheet.addHand();
      await app.hand.expectOpen(1);
      await expect(app.hand.saveButton).toBeDisabled();
      await app.hand.points(100);
      await expect(app.hand.result).toContainText('Мы сыграли');
      await expect(app.hand.resultLine).toContainText('100 : 62 →');
      await app.hand.save();
      await app.sheet.expectScore(100, 62);
      await app.sheet.expectSubtitle('сдача 2 · сдают Вы');
    });

    await test.step('комбинации: Вы играли с терцем, белла у Мы — игра 202', async () => {
      await app.sheet.addHand();
      await app.hand.playing('Вы');
      await app.hand.combo('Вы', 'Терц');
      await app.hand.bella('Мы');
      await expect(app.hand.gameBadge).toHaveText(/^Игра 202( ·|$)/);
      await expect(app.hand.pointsInput).toHaveAttribute('placeholder', '20–182');
      await app.hand.points(120);
      await expect(app.hand.result).toContainText('Вы сыграли');
      await expect(app.hand.resultLine).toContainText('82 : 120 →');
      await app.hand.save();
      await app.sheet.expectScore(182, 182);
      await expect(app.sheet.ledger.getByRole('img', { name: 'терц' })).toBeVisible();
      await expect(app.sheet.ledger.getByRole('img', { name: 'белла' })).toBeVisible();
    });

    await test.step('кнопка «Бэйт»: очки не считаем, Вы получают всю игру', async () => {
      await app.sheet.addHand();
      await app.hand.tap('Бэйт');
      await expect(app.hand.pointsInput).toBeHidden();
      await expect(app.hand.result).toContainText('Бэйт у Мы');
      await expect(app.hand.resultTitle).toContainText('Бэйт у Мы · Б1 из 3');
      await app.hand.save();
      await app.sheet.expectScore(182, 344);
      await expect(app.sheet.ledger.getByRole('img', { name: 'бэйт 1' })).toBeVisible();
      await expect(app.sheet.baitDots(0)).toHaveAccessibleName('Бэйтов: 1 из 3');
    });

    await test.step('«Лыжа» у Вы: Мы берут всё, Вы −100', async () => {
      await app.sheet.addHand();
      await app.hand.tap('Лыжа', 2);
      await expect(app.hand.special('Лыжа')).toHaveText('Лыжа у Вы');
      await expect(app.hand.resultLine).toContainText(' · Вы −100');
      await app.hand.save();
      await app.sheet.expectScore(344, 244);
      await expect(app.sheet.ledger.getByRole('img', { name: 'лыжа' })).toBeVisible();
    });

    await test.step('«Штраф» Вы: −100 и пересдача', async () => {
      await app.sheet.addHand();
      await app.hand.tap('Штраф');
      await app.hand.penaltyTo('Вы');
      await expect(app.hand.result).toContainText('Штраф Вы −100');
      await expect(app.hand.resultTitle).toContainText('Штраф Вы −100 · пересдача');
      await app.hand.save();
      await app.sheet.expectScore(344, 144);
      await app.sheet.expectHands(5);
    });

    await test.step('⋯ → «Отменить последнюю сдачу» убирает штраф', async () => {
      await expect(app.sheet.menuItem('Отменить последнюю сдачу')).toContainText('сдача 5');
      await app.sheet.menuItem('Отменить последнюю сдачу').click();
      await app.sheet.expectScore(344, 244);
      await app.sheet.expectHands(4);
    });

    await test.step('исправление первой сдачи пересчитывает всю записку', async () => {
      await app.sheet.editHand(1);
      await app.hand.expectOpen(1);
      // Как новая сдача — на очках соперников играющих (Мы играли 100 : 62).
      await expect(app.hand.pointsInput).toHaveValue('62');
      await app.hand.points(90);
      await app.hand.save();
      await app.sheet.expectScore(334, 254);
      await app.sheet.expectHands(4);
    });

    await test.step('«Настройки партии»: по ходу дела играем до 501 — записка та же, цель новая', async () => {
      await app.sheet.openMatchSettings();
      await app.page.getByRole('group', { name: 'Играем до' }).getByRole('button', { name: '501', exact: true }).click();
      await expect(app.page.getByRole('status', { name: 'После сохранения' })).toContainText('334 : 254');
      await app.page.getByRole('button', { name: 'Сохранить' }).click();
      await expect(app.page.getByText('ещё 167')).toBeVisible();
      await app.sheet.expectScore(334, 254);
    });

    await test.step('после перезапуска партия на месте', async () => {
      await app.restart();
      await app.home.expectCurrentScore(334, 254);
      await app.home.continueMatch();
      await app.sheet.expectScore(334, 254);
      await app.sheet.expectHands(4);
    });
  });

  test('победная сдача сама завершает партию → итоги → отмена открывает заново → история → реванш', async ({ app }) => {
    await app.open();
    await app.startMatch(async () => {
      await app.newMatch.teamName(1, 'Одесса');
      await app.newMatch.teamName(2, 'Киев');
      await app.newMatch.playTo(301);
      await app.newMatch.firstDealer('Киев');
    });
    await app.sheet.expectTitle('До 301 · Клабор');
    await app.sheet.expectSubtitle('сдача 1 · сдают Киев');

    await app.playHand('Одесса', 162, 'Нет, записать так');
    await app.sheet.expectScore(162, 0);
    // Вторая сдача доводит до 301 — партия заканчивается сама, без «Завершить».
    await app.playHand('Одесса', 162, 'Нет, записать так');
    await app.expectEnd('Победа «Одесса»');
    await expect(app.page.getByText(/2 сдачи/)).toBeVisible();
    // Венок победителя с именем; статистика — по секции на пару: пометок не было (нули не показываем), обе сдачи сыграли «Одесса».
    await expect(app.page.getByTestId('end-wreath')).toContainText('«Одесса»');
    await app.expectEndMarks('Одесса', []);
    await app.expectEndMarks('Киев', []);
    await app.expectEndStat('Одесса', 'Сыграли игр', '2 из 2');
    // Внизу — график партии: линии обеих пар, цель пунктиром.
    await expect(app.endChart.locator('polyline')).toHaveCount(2);
    await expect(app.endChart.locator('[data-chart="target"]')).toContainText('301');

    await test.step('законченная партия: сдачи не открываются, завершать нечего', async () => {
      await app.endOpenSheet();
      await app.sheet.expectSubtitle('партия окончена');
      await app.sheet.expectScore(324, 0);
      await expect(app.sheet.rows).toHaveCount(0);
      // Кубок — на последней сдаче у победителей.
      await expect(app.sheet.mark('победа')).toHaveCount(1);
      await expect(app.sheet.column(0).last().getByRole('img', { name: 'победа' })).toBeVisible();
      await app.sheet.openMenu();
      await expect(app.sheet.menuItem('Завершить партию')).toBeDisabled();
      await expect(app.sheet.menuItem('Отменить последнюю сдачу')).toBeEnabled();
      await app.sheet.closeMenu();
    });

    await test.step('отмена победной сдачи открывает партию заново; новая победная сдача снова завершает', async () => {
      await app.sheet.undoLastHand();
      await app.sheet.expectScore(162, 0);
      await expect(app.sheet.mark('победа')).toHaveCount(0);
      await app.sheet.expectSubtitle('сдача 2 · сдают Одесса');
      await expect(app.sheet.addHandButton).toBeVisible();
      await expect(app.sheet.rows).toHaveCount(1);
      // После перезапуска партия снова «текущая» на главной.
      await app.restart();
      await app.home.expectCurrentScore(162, 0);
      await app.home.continueMatch();

      await app.playHand('Одесса', 162, 'Нет, записать так');
      await app.expectEnd('Победа «Одесса»');
      await app.endOpenSheet();
      await app.page.getByRole('button', { name: 'Итоги партии' }).click();
    });

    await test.step('главная и история показывают сыгранную партию', async () => {
      await app.page.getByRole('button', { name: 'Закрыть' }).click();
      await app.home.expectNoCurrentMatch();
      await expect(app.home.recentRow('324 : 0').first()).toBeVisible();
      await expect(app.home.recentWinners.first()).toHaveAttribute('data-winner-name', 'Одесса');
      await app.home.openHistory();
      await expect(app.page.locator('.match-card')).toHaveCount(1);
      await expect(app.page.locator('.match-card')).toContainText('2 сдачи');
      await expect(app.page.locator('.match-card')).not.toContainText('Клабор до');
      // Законченная партия открывается на итогах; «Закрыть» — обратно в историю.
      await app.page.locator('.match-card').first().click();
      await app.expectEnd('Победа «Одесса»');
      await app.page.getByRole('button', { name: 'Закрыть' }).click();
      await expect(app.page.locator('.match-card')).toHaveCount(1);
      await app.page.locator('.match-card').first().click();
      await app.expectEnd('Победа «Одесса»');
    });

    await test.step('реванш: те же команды и правила, счёт с нуля', async () => {
      await app.page.getByRole('button', { name: 'Реванш' }).click();
      await expect(app.page.getByLabel('Команда 1')).toHaveValue('Одесса');
      await app.newMatch.start();
      await app.sheet.expectTitle('До 301 · Клабор');
      await app.sheet.expectScore(0, 0);
      await app.sheet.expectSubtitle('сдача 1 · сдают Киев');
      expect((await app.saved()).matches).toHaveLength(2);
    });
  });

  test('старое сохранение со сдачей «Партия!» (досрочное закрытие, функции больше нет): считается как раньше, правка сохраняет её обычной сдачей', async ({ app }) => {
    // Старые правила с полем «можно закрыть досрочно» и старая сдача с closing: закрывшим 100, соперникам 0.
    const oldRules = { ...rulesWith({ target: 501 }), allowClosing: true };
    const old = match([hands.made({ cardsA: 162 }), hands.made({ cardsA: 100 }), { playing: 'B', cardsA: 0, closing: { team: 'A', cards: 100 } }], {
      rules: oldRules,
    });
    await app.open({ matches: [old] });
    await app.home.expectCurrentScore(362, 62);
    await app.home.continueMatch();
    await app.sheet.expectScore(362, 62);
    await expect(app.page.getByText('Партия!')).toHaveCount(0);
    await expect(app.sheet.ledger.getByRole('img', { name: 'партия!' })).toHaveCount(0);

    await app.sheet.editHand(3);
    await app.hand.expectOpen(3);
    // Открылась обычной сдачей: очки закрывших как есть, особых режимов нет.
    await expect(app.hand.pointsInput).toHaveValue('100');
    await expect(app.page.getByText('Партия!')).toHaveCount(0);
    await app.hand.playing('Мы');
    await expect(app.hand.result).toContainText('Мы сыграли');
    await app.hand.save();
    await app.sheet.expectScore(362, 124);
    const saved = (await app.saved()).matches![0]!.hands[2]!.input;
    expect(saved).toMatchObject({ playing: 'A', cardsA: 100 });
    expect(saved.closing ?? null).toBeNull();
  });

  test('висяк и третий бэйт: записка ведёт подсчёт сама', async ({ app }) => {
    await app.open();
    await app.startMatch();
    await app.playHand('Мы', 81);
    await expect(app.page.getByText('Висяк: 81 у «Мы» — решится в следующей сдаче')).toBeVisible();
    await app.sheet.expectScore(0, 81);
    await app.playHand('Мы', 100);
    await app.sheet.expectScore(181, 143);
    await expect(app.page.getByText(/^Висяк:/)).toBeHidden();

    for (const bait of [1, 2, 3]) {
      await app.sheet.addHand();
      await app.hand.playing('Мы');
      await app.hand.points(50);
      await expect(app.hand.resultTitle).toContainText(bait < 3 ? `Б${bait} из 3` : 'Б3 −100');
      await app.hand.save();
    }
    await app.sheet.expectScore(81, 143 + 162 * 3);
    await expect(app.sheet.baitDots(0)).toHaveAccessibleName('Бэйтов: 3 из 3');
  });
});

test.describe('начальный счёт: продолжаем партию с бумаги', () => {
  test('начальный счёт не меньше цели не даёт начать партию', async ({ app }) => {
    await app.open();
    await app.home.newMatch();
    await app.newMatch.playTo(501);
    await app.newMatch.startScore({ Мы: 501 });
    await expect(app.page.getByRole('alert')).toHaveText('Начальный счёт — меньше 501');
    await expect(app.page.getByRole('button', { name: 'Начать партию' })).toBeDisabled();
    await app.newMatch.startScore({ Мы: 500 });
    await expect(app.page.getByRole('alert')).toBeHidden();
    await app.newMatch.start();
    await app.sheet.expectScore(500, 0);
  });

  test('900 : 400, сдача на 120 → победа; счёт с началом виден в записке, на главной и в истории', async ({ app }) => {
    await app.open();
    await app.startMatch(() => app.newMatch.startScore({ Мы: 900, Вы: 400 }));

    await app.sheet.expectScore(900, 400);
    await expect(app.sheet.scoreCard(0)).toContainText('ещё 101');
    await expect(app.sheet.scoreCard(1)).toContainText('ещё 601');
    await expect(app.sheet.startRow).toHaveText('начало900начало400');
    await expect(app.page.getByText('Пока ни одной сдачи')).toBeHidden();
    await app.sheet.expectSubtitle('сдача 1 · сдают Мы');

    await test.step('после перезапуска начало на месте', async () => {
      await app.restart();
      await app.home.expectCurrentScore(900, 400);
      await app.home.continueMatch();
      await app.sheet.expectScore(900, 400);
    });

    await test.step('сдача на 120 доводит до 1020 — победа, партия завершается сама', async () => {
      await app.sheet.addHand();
      await app.hand.points(120);
      await expect(app.hand.resultLine).toHaveText('120 : 42 → 1020 : 442');
      await app.hand.save();
      await app.expectEnd('Победа «Мы»');
    });

    await test.step('записка: кубок и «победа» в шапке, у соперников «проиграли»; прибавка первой сдачи — от начала', async () => {
      await app.endOpenSheet();
      await app.sheet.expectScore(1020, 442);
      await expect(app.sheet.scoreCard(0)).toContainText('победа');
      await expect(app.sheet.scoreCard(1)).toContainText('проиграли');
      await expect(app.page.locator('.score-header')).not.toContainText(/ещё \d/);
      await expect(app.sheet.startRow).toBeVisible();
      await expect(app.sheet.column(0).last()).toContainText('+120');
      await expect(app.sheet.mark('победа')).toHaveCount(1);
      // У проигравших в той же строке — «проиграли»; цветная полоса в шапке — у победителей.
      await expect(app.sheet.column(1).last().getByRole('img', { name: 'проиграли' })).toBeVisible();
      await expect(app.page.locator('.score-card--lead')).toHaveCount(1);
      await expect(app.sheet.scoreCard(0)).toHaveClass(/score-card--lead/);
    });

    await test.step('отмена сдачи возвращает к начальному счёту, реванш — с нуля', async () => {
      await app.sheet.undoLastHand();
      await app.sheet.expectScore(900, 400);
      await expect(app.sheet.startRow).toBeVisible();
      await app.playHand('Мы', 120);
      await app.expectEnd('Победа «Мы»');
      await app.page.getByRole('button', { name: 'Закрыть' }).click();
      await expect(app.home.recentRow('1020 : 442')).toBeVisible();
      await app.home.openHistory();
      await app.page.locator('.match-card').first().click();
      await app.expectEnd('Победа «Мы»');
      await app.page.getByRole('button', { name: 'Реванш' }).click();
      await app.newMatch.start();
      await app.sheet.expectScore(0, 0);
      await expect(app.sheet.startRow).toHaveCount(0);
    });
  });

  test('начальный счёт включили, но оставили 0 : 0 — обычная партия', async ({ app }) => {
    await app.open();
    await app.startMatch(() => app.newMatch.startScore({}));
    await app.sheet.expectScore(0, 0);
    await expect(app.sheet.startRow).toHaveCount(0);
    await app.sheet.expectHands(0);
  });
});

test.describe('расчёт: игра на интерес', () => {
  test('партия на интерес: расчёт в новой партии → строка в записке → победа с марсом → кто кому сколько → реванш на тех же условиях', async ({ app }) => {
    await app.open();
    await app.home.newMatch();
    await expect(app.newMatch.stakeToggle).toHaveAttribute('aria-pressed', 'false');
    await app.newMatch.playTo(301);
    await app.newMatch.stake({ amount: 2 });
    await expect(app.newMatch.stakeExample).toHaveText('Например: 301 : 210 → 18 грн · 301 : 120 → 72 грн (марс ×2)');
    await app.newMatch.start();
    await app.sheet.expectOpen();
    await expect(app.sheet.stakeLine).toHaveText('Расчёт: 2 грн за 10 очков · марс ×2');

    // 324 : 0 — марс: разница 324 → 64,8 → 65 грн, с марсом 130.
    await app.playHand('Мы', 162, 'Нет, записать так');
    await app.playHand('Мы', 162, 'Нет, записать так');
    await app.expectEnd('Победа «Мы»');
    await expect(app.endSettlement).toContainText('Вы → Мы: 130 грн');
    await expect(app.endSettlement).toContainText('разница 324 · 2 грн за 10 очков = 65 грн · марс ×2');
    await expect(app.endSettlement).toContainText('по 65 грн с игрока');

    await test.step('после перезапуска расчёт на месте; реванш — с тем же расчётом', async () => {
      await app.restart();
      await app.home.openHistory();
      // Законченная партия открывается на итогах; записка — по ссылке, «Итоги партии» возвращает обратно.
      await app.page.locator('.match-card').first().click();
      await app.expectEnd('Победа «Мы»');
      await app.endOpenSheet();
      await expect(app.sheet.stakeLine).toHaveText('Расчёт: 2 грн за 10 очков · марс ×2');
      await app.page.getByRole('button', { name: 'Итоги партии' }).click();
      await expect(app.endSettlement).toContainText('Вы → Мы: 130 грн');
      await app.page.getByRole('button', { name: 'Реванш' }).click();
      await expect(app.newMatch.stakeToggle).toHaveAttribute('aria-pressed', 'true');
      await app.newMatch.start();
      await expect(app.sheet.stakeLine).toHaveText('Расчёт: 2 грн за 10 очков · марс ×2');
    });
  });
});

test.describe('расчёт: за партию', () => {
  test('фиксированная цена: способ в новой партии → строка в записке → смена цены в «⋯» → победа с марсом → кто кому сколько → реванш', async ({ app }) => {
    await app.open();
    await app.home.newMatch();
    await app.newMatch.playTo(301);
    await app.newMatch.stake();
    await expect(app.newMatch.stakeMode).toHaveText('За очки');
    await app.newMatch.stake({ mode: 'За партию' });
    await expect(app.newMatch.stakeExample).toHaveText('Проиграли — 100 грн, с марсом — 200 грн');
    await app.newMatch.start();
    await app.sheet.expectOpen();
    await expect(app.sheet.stakeLine).toHaveText('Расчёт: 100 грн за партию · марс ×2');

    await test.step('«Настройки партии» → расчёт: за столом передоговорились — 150 за партию', async () => {
      await app.playHand('Мы', 162, 'Нет, записать так');
      await app.sheet.openMatchSettings();
      await expect(app.newMatch.stakeMode).toHaveText('За партию');
      await app.newMatch.stake({ price: 150 });
      await expect(app.newMatch.stakeExample).toHaveText('Проиграли — 150 грн, с марсом — 300 грн');
      await app.page.getByRole('button', { name: 'Сохранить' }).click();
      await expect(app.sheet.stakeLine).toHaveText('Расчёт: 150 грн за партию · марс ×2');
    });

    // 324 : 0 — марс: цена партии 150, ×2 → 300.
    await app.playHand('Мы', 162, 'Нет, записать так');
    await app.expectEnd('Победа «Мы»');
    await expect(app.endSettlement).toContainText('Вы → Мы: 300 грн');
    await expect(app.endSettlement).toContainText('за партию 150 грн · марс ×2 = 300 грн');
    await expect(app.endSettlement).toContainText('по 150 грн с игрока');

    await test.step('после перезапуска расчёт на месте; реванш — тем же способом; новая партия помнит способ', async () => {
      await app.restart();
      await app.home.openHistory();
      // Законченная партия открывается на итогах; записка — по ссылке, «Итоги партии» возвращает обратно.
      await app.page.locator('.match-card').first().click();
      await app.expectEnd('Победа «Мы»');
      await app.endOpenSheet();
      await expect(app.sheet.stakeLine).toHaveText('Расчёт: 150 грн за партию · марс ×2');
      await app.page.getByRole('button', { name: 'Итоги партии' }).click();
      await expect(app.endSettlement).toContainText('Вы → Мы: 300 грн');
      await app.page.getByRole('button', { name: 'Реванш' }).click();
      await expect(app.newMatch.stakeToggle).toHaveAttribute('aria-pressed', 'true');
      await expect(app.newMatch.stakeMode).toHaveText('За партию');
      await expect(app.newMatch.stakeExample).toHaveText('Проиграли — 150 грн, с марсом — 300 грн');
      await app.newMatch.start();
      await expect(app.sheet.stakeLine).toHaveText('Расчёт: 150 грн за партию · марс ×2');
    });
  });

  test('старое сохранение с расчётом без способа открывается как «за очки»', async ({ app }) => {
    await app.open();
    await app.home.newMatch();
    await app.newMatch.playTo(301);
    await app.newMatch.stake({ amount: 2 });
    await app.newMatch.start();
    await app.playHand('Мы', 162, 'Нет, записать так');
    // Так расчёт сохраняли прежние версии: без способа и цены партии.
    await app.page.evaluate(() => {
      for (const key of Object.keys(localStorage)) {
        const saved = JSON.parse(localStorage.getItem(key)!);
        if (!saved?.state?.matches) continue;
        for (const m of saved.state.matches) if (m.stake) (delete m.stake.mode, delete m.stake.matchAmount);
        if (saved.state.settings?.lastStake) (delete saved.state.settings.lastStake.mode, delete saved.state.settings.lastStake.matchAmount);
        localStorage.setItem(key, JSON.stringify(saved));
      }
    });
    await app.restart();
    await app.home.continueMatch();
    await expect(app.sheet.stakeLine).toHaveText('Расчёт: 2 грн за 10 очков · марс ×2');
    await app.sheet.openMatchSettings();
    await expect(app.newMatch.stakeMode).toHaveText('За очки');
    await app.page.getByRole('button', { name: 'Назад' }).click();
    await app.playHand('Мы', 162, 'Нет, записать так');
    await app.expectEnd('Победа «Мы»');
    await expect(app.endSettlement).toContainText('Вы → Мы: 130 грн');
  });
});

test.describe('главная: какая партия текущая', () => {
  test('текущая — та, с которой работали последней; если последнюю завершили — большой карточки нет', async ({ app }) => {
    await app.open();
    await app.startMatch(() => app.newMatch.teamName(1, 'Долгая'));
    await app.playHand('Долгая', 100);
    await app.back();

    await app.startMatch(async () => {
      await app.newMatch.teamName(1, 'Быстрая');
      await app.newMatch.playTo(301);
    });
    await app.back();
    // Две незаконченные: текущая — только что созданная, первая — в списке.
    await app.home.expectCurrentScore(0, 0);
    await expect(app.home.unfinished('Долгая — Вы')).toBeVisible();

    await app.home.continueMatch();
    await app.playHand('Быстрая', 161);
    await app.playHand('Быстрая', 161);
    await app.expectEnd('Победа «Быстрая»');
    await app.page.getByRole('button', { name: 'Закрыть' }).click();

    await test.step('последней завершили «Быструю» — текущей нет, «Долгая» ждёт в списке', async () => {
      await app.home.expectNoCurrentMatch();
      await expect(app.page.getByText('На паузе')).toBeVisible();
      await expect(app.home.unfinished('Долгая — Вы')).toBeVisible();
      await expect(app.home.recentWinners.first()).toHaveAttribute('data-winner-name', 'Быстрая');
      await app.restart();
      await app.home.expectNoCurrentMatch();
    });

    await test.step('записали сдачу в «Долгой» — она снова текущая', async () => {
      await app.home.unfinished('Долгая — Вы').click();
      await app.playHand('Долгая', 100);
      await app.back();
      await app.home.expectCurrentScore(200, 124);
      await expect(app.page.getByText('На паузе')).toBeHidden();
    });
  });
});

test.describe('похоже на лыжу', () => {
  test('162 без отмеченной лыжи: приложение спрашивает; «Да, лыжа» — со штрафом, «Нет» — как ввели', async ({ app }) => {
    await app.open();
    await app.startMatch();

    await app.sheet.addHand();
    await app.hand.points(162);
    await app.hand.save();
    await expect(app.hand.skiQuestion).toContainText('Лыжа у «Вы»?');
    await expect(app.hand.skiQuestion).toContainText('У них 0 в картах — все взятки у соперников.');
    await app.hand.answerSki('Да, лыжа');
    await app.sheet.expectScore(162, -100);
    await expect(app.sheet.mark('лыжа')).toBeVisible();

    await app.playHand('Мы', 162, 'Нет, записать так');
    await app.sheet.expectScore(324, -100);
    await expect(app.sheet.mark('лыжа')).toHaveCount(1);

    await test.step('0 у играющих — лыжа у них самих', async () => {
      await app.sheet.addHand();
      await app.hand.playing('Вы');
      await app.hand.points(0);
      await app.hand.save();
      await expect(app.hand.skiQuestion).toContainText('Лыжа у «Вы»?');
      await app.hand.answerSki('Да, лыжа');
      await app.sheet.expectScore(486, -200);
    });

    await test.step('лыжа отмечена заранее или очки обычные — вопроса нет', async () => {
      await app.sheet.addHand();
      await app.hand.tap('Лыжа', 2);
      await app.hand.save();
      await app.sheet.expectScore(648, -300);
      await app.playHand('Мы', 161);
      await app.sheet.expectScore(809, -299);
    });

    await test.step('при исправлении сдачи вопроса тоже нет', async () => {
      await app.sheet.editHand(5);
      await app.hand.points(162);
      await app.hand.save();
      await app.sheet.expectScore(810, -300);
    });
  });
});

test.describe('досрочное завершение', () => {
  test('победитель есть, а партия не завершена (старое сохранение): внизу «Завершить партию»', async ({ app }) => {
    const m = match([hands.made({ cardsA: 162 }), hands.made({ cardsA: 162 })], { rules: rulesWith({ target: 301 }) });
    await app.open({ matches: [m] });
    await expect(app.page.getByText('Победа «Мы» — осталось завершить партию')).toBeVisible();
    await app.home.continueMatch();
    await app.sheet.expectSubtitle('победа «Мы»');
    await expect(app.sheet.addHandButton).toBeHidden();

    // Из меню — с подтверждением; можно передумать.
    await app.sheet.openMenu();
    await expect(app.sheet.menuItem('Завершить партию')).toContainText('победа «Мы»');
    await app.sheet.menuItem('Завершить партию').click();
    await expect(app.dialogs.confirm).toContainText('Завершить партию?');
    await app.dialogs.cancel();
    await app.sheet.expectSubtitle('победа «Мы»');

    await app.page.getByRole('button', { name: 'Завершить партию', exact: true }).click();
    await app.expectEnd('Победа «Мы»');
  });

  test('партию без победителя можно завершить через ⋯ — с предупреждением', async ({ app }) => {
    await app.open();
    await app.startMatch();
    await app.playHand('Мы', 100);
    await app.sheet.openMenu();
    await expect(app.sheet.menuItem('Завершить партию')).toContainText('победителя ещё нет');
    await app.sheet.menuItem('Завершить партию').click();
    await expect(app.dialogs.confirm).toContainText('Победителя пока нет — партия закончится досрочно.');
    await app.dialogs.accept('Завершить');
    await expect(app.page.getByText('Партия завершена')).toBeVisible();
    await app.page.getByRole('button', { name: 'Закрыть' }).click();
    await app.home.expectNoCurrentMatch();
    // Без победителя — строка в «Недавних» без золотого ободка.
    await expect(app.home.recentRow('100 : 62')).toBeVisible();
    await expect(app.home.recentRow('100 : 62')).not.toHaveAttribute('data-winner', /./);
  });
});

test.describe('удаление партии', () => {
  test('через ⋯ в записке: спрашивает, после подтверждения — пустая главная', async ({ app }) => {
    await app.open();
    await app.startMatch();
    await app.playHand('Мы', 100);

    await app.sheet.openMenu();
    await app.sheet.menuItem('Удалить партию').click();
    await expect(app.dialogs.confirm).toContainText('Удалить партию?');
    await expect(app.dialogs.confirm).toContainText('Мы 100 : 62 Вы. Это нельзя отменить.');
    await app.dialogs.cancel();
    await app.sheet.expectScore(100, 62);

    await app.sheet.deleteMatch();
    await app.home.expectNoCurrentMatch();
    await app.restart();
    await app.home.expectNoCurrentMatch();
    expect((await app.saved()).matches).toEqual([]);
  });

  test('с главной: текущая удаляется через «⋯», следующая незаконченная становится текущей', async ({ app }) => {
    await app.open();
    await app.startMatch(() => app.newMatch.teamName(1, 'Первые'));
    await app.playHand('Первые', 100);
    await app.back();
    await app.startMatch(() => app.newMatch.teamName(1, 'Вторые'));
    await app.playHand('Вторые', 90);
    await app.back();

    await app.home.expectCurrentScore(90, 72);
    await expect(app.page.getByText('На паузе')).toBeVisible();
    await expect(app.home.unfinished('Первые — Вы')).toContainText('100 : 62');

    await app.home.deleteCurrentMatch();
    await app.home.expectCurrentScore(100, 62);
    await expect(app.page.getByText('На паузе')).toBeHidden();

    await app.home.deleteCurrentMatch();
    await app.home.expectNoCurrentMatch();
  });

  test('новая партия игроками: имена, стол (игрок 1 снизу), кто сдаёт — в записке по имени, дальше по часовой', async ({ app }) => {
    await app.open();
    await app.startMatch(async () => {
      await app.newMatch.players(['Валик', 'Петя', 'Костя', 'Саша']);
      await expect(app.page.getByRole('button', { name: 'Валик: сдаёт первым' })).toHaveClass(/seating__seat--bottom/);
      await app.newMatch.firstDealerPlayer('Костя');
    });
    await expect(app.page.getByTestId('next-deal')).toHaveText('Сдача 1 · сдаёт Костя');
    await app.playHand('Костя·Саша', 100);
    // По часовой от Кости: Валик, Костя, Петя, Саша → следующим сдаёт Петя.
    await expect(app.page.getByTestId('next-deal')).toHaveText('Сдача 2 · сдаёт Петя');
  });

  test('законченная партия удаляется из истории: партия → записка → ⋯ → «Удалить партию»', async ({ app }) => {
    await app.open();
    await app.startMatch(() => app.newMatch.playTo(301));
    await app.playHand('Мы', 162, 'Нет, записать так');
    await app.playHand('Мы', 162, 'Нет, записать так');
    await app.expectEnd('Победа «Мы»');
    await app.page.getByRole('button', { name: 'Закрыть' }).click();
    await app.home.openHistory();
    await expect(app.page.getByRole('button', { name: 'Удалить партию' })).toHaveCount(0);
    await app.page.locator('.match-card').first().click();
    await app.page.getByRole('button', { name: 'Посмотреть записку' }).click();
    await app.sheet.deleteMatch();
    // Партий не осталось — на главной нет ни «Недавних», ни входа в историю.
    await expect(app.page.getByText('Недавние партии')).toBeHidden();
  });
});
