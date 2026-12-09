import { expect, test, type App } from './support/app';

// Правила партии меняют ввод сдачи. Каждое правило проверяем в обе стороны: выключено и включено.

/** Новая партия с правилами, изменёнными на экране «Правила игры». */
async function matchWithRules(app: App, change: (app: App) => Promise<void>) {
  await app.open();
  await app.startMatch(async () => {
    await app.newMatch.openRules();
    await change(app);
    await app.rules.save();
  });
}

test.describe('правило «Сотня»', () => {
  test('выключена (по умолчанию): чипа «Сотня» нет', async ({ app }) => {
    await app.open();
    await app.startMatch();
    await app.sheet.addHand();
    await expect(app.hand.comboChip('Мы', 'Терц')).toBeVisible();
    await expect(app.hand.comboChip('Мы', 'Сотня')).toHaveCount(0);
  });

  test('включена: сотню можно записать, но не больше двух', async ({ app }) => {
    await matchWithRules(app, () => app.rules.set('Сотня — 5 подряд', true));
    await app.sheet.addHand();
    await app.hand.combo('Мы', 'Сотня');
    await app.hand.combo('Мы', 'Сотня');
    await expect(app.hand.gameBadge).toHaveText('Игра 362');
    await app.hand.combo('Мы', 'Сотня');
    await expect(app.hand.hint).toHaveText('Не больше 2 сотен у команды');
    await app.hand.points(250);
    await app.hand.save();
    await app.sheet.expectScore(250, 112);
    await expect(app.sheet.ledger.getByRole('img', { name: '2 × сотня' })).toBeVisible();
  });
});

test.describe('правило «Можно закрыть досрочно»', () => {
  test('включено (по умолчанию): кнопка «Партия!» есть', async ({ app }) => {
    await app.open();
    await app.startMatch();
    await app.sheet.addHand();
    await expect(app.hand.special('Партия!')).toBeVisible();
  });

  test('выключено: кнопки «Партия!» нет, остальные особые случаи на месте', async ({ app }) => {
    await matchWithRules(app, () => app.rules.set('Можно закрыть досрочно', false));
    await app.sheet.addHand();
    await expect(app.hand.special('Бэйт')).toBeVisible();
    await expect(app.hand.special('Лыжа')).toBeVisible();
    await expect(app.hand.special('Штраф')).toBeVisible();
    await expect(app.hand.special('Партия!')).toHaveCount(0);
  });
});

test.describe('правило «Штраф: можно записать и сдачу»', () => {
  test('выключено (по умолчанию): штраф — всегда пересдача', async ({ app }) => {
    await app.open();
    await app.startMatch();
    await app.sheet.addHand();
    await app.hand.tap('Штраф');
    await expect(app.page.getByText('Сдача не записывается — пересдача.')).toBeVisible();
    await expect(app.page.getByRole('group', { name: 'Что со сдачей' })).toHaveCount(0);
    await expect(app.hand.pointsInput).toBeHidden();
    await app.hand.save();
    await app.sheet.expectScore(-100, 0);
  });

  test('включено: можно выбрать «Записать сдачу» — очки и штраф вместе', async ({ app }) => {
    await matchWithRules(app, () => app.rules.set('Можно записать и сдачу', true));
    await app.sheet.addHand();
    await app.hand.tap('Штраф');
    await app.hand.penaltyTo('Вы');
    await app.hand.penaltyKind('Записать сдачу');
    await expect(app.hand.saveButton).toBeDisabled();
    await app.hand.points(100);
    await expect(app.hand.result).toContainText('Запишется 100 : 62');
    await expect(app.hand.result).toContainText('штраф Вы −100');
    await app.hand.save();
    await app.sheet.expectScore(100, -38);
  });
});

test.describe('правило «После штрафа пересдаёт»', () => {
  /** Сдача 1 (сдают Мы) → штраф-пересдача на сдаче 2 (сдают Вы) → кто сдаёт дальше? */
  async function playUntilRedeal(app: App) {
    await app.sheet.expectSubtitle('сдача 1 · сдают Мы');
    await app.playHand('Мы', 100);
    await app.sheet.expectSubtitle('сдача 2 · сдают Вы');
    await app.sheet.addHand();
    await app.hand.tap('Штраф');
    await app.hand.save();
  }

  test('тот же (по умолчанию): после штрафа сдают те же', async ({ app }) => {
    await app.open();
    await app.startMatch();
    await playUntilRedeal(app);
    await app.sheet.expectSubtitle('сдача 3 · сдают Вы');
    await app.playHand('Мы', 100);
    await app.sheet.expectSubtitle('сдача 4 · сдают Мы');
    // На главной очередь та же.
    await app.back();
    await expect(app.page.getByText('Сдача 4 · сдают Мы')).toBeVisible();
  });

  test('следующий: очередь идёт дальше, как после обычной сдачи', async ({ app }) => {
    await matchWithRules(app, () => app.rules.redealBy('следующий'));
    await playUntilRedeal(app);
    await app.sheet.expectSubtitle('сдача 3 · сдают Мы');
    // Отмена штрафа возвращает очередь.
    await app.sheet.undoLastHand();
    await app.sheet.expectSubtitle('сдача 2 · сдают Вы');
  });
});

test.describe('бэйт и лыжа вместе', () => {
  test('при бэйте лыжу можно отметить только у получивших бэйт; очки видны, но не вводятся', async ({ app }) => {
    await app.open();
    await app.startMatch();
    await app.sheet.addHand();
    await app.hand.tap('Бэйт');
    await expect(app.hand.pointsInput).toBeHidden();
    await expect(app.hand.readOnlyPoints('Мы')).toHaveText('0');
    await expect(app.hand.readOnlyPoints('Вы')).toHaveText('162');

    await app.hand.tap('Лыжа');
    await expect(app.hand.special('Лыжа')).toHaveText('Лыжа у Мы');
    await expect(app.hand.result).toContainText('штраф Мы −100');
    // Смена играющих переносит и бэйт, и лыжу.
    await app.hand.playing('Вы');
    await expect(app.hand.special('Лыжа')).toHaveText('Лыжа у Вы');
    await expect(app.hand.special('Бэйт')).toHaveText('Бэйт у Вы');
    await expect(app.hand.readOnlyPoints('Мы')).toHaveText('162');
    // Второе нажатие снимает лыжу, а не отдаёт её соперникам.
    await app.hand.tap('Лыжа');
    await expect(app.hand.special('Лыжа')).toHaveText('Лыжа');
    await app.hand.tap('Лыжа');
    await app.hand.save();

    await app.sheet.expectScore(162, -100);
    await expect(app.sheet.mark('бэйт', ' 1')).toBeVisible();
    await expect(app.sheet.mark('лыжа')).toBeVisible();
    await expect(app.sheet.baitDots(1)).toHaveAccessibleName('Бэйтов: 1 из 3');
  });

  test('штраф-пересдача: лыжа недоступна и штраф за неё не снимается', async ({ app }) => {
    await app.open();
    await app.startMatch();
    await app.sheet.addHand();
    await app.hand.tap('Лыжа', 2);
    await expect(app.hand.special('Лыжа')).toHaveText('Лыжа у Вы');
    await app.hand.tap('Штраф');
    await expect(app.hand.special('Лыжа')).toBeDisabled();
    await expect(app.hand.special('Лыжа')).toHaveText('Лыжа');
    await expect(app.hand.result).toContainText('счёт станет -100 : 0');
    await app.hand.save();
    await app.sheet.expectScore(-100, 0);
    await expect(app.sheet.mark('лыжа')).toHaveCount(0);
  });

  test('обычная лыжа: очки только для чтения, вводить нечего', async ({ app }) => {
    await app.open();
    await app.startMatch();
    await app.sheet.addHand();
    await app.hand.tap('Лыжа', 2);
    await expect(app.hand.pointsInput).toBeHidden();
    await expect(app.hand.readOnlyPoints('Мы')).toHaveText('162');
    await expect(app.hand.readOnlyPoints('Вы')).toHaveText('0');
  });
});

test.describe('висяк', () => {
  test('следующую сдачу по умолчанию играет пара с висяком', async ({ app }) => {
    await app.open();
    await app.startMatch();
    await app.playHand('Вы', 81);
    await expect(app.page.getByText('Висяк: 81 у «Вы» — решится в следующей сдаче')).toBeVisible();
    await app.sheet.addHand();
    await expect(app.hand.playingButton('Вы')).toHaveAttribute('aria-pressed', 'true');
    // Очки вводятся тоже за них.
    await app.hand.points(100);
    await expect(app.hand.result).toContainText('Вы сыграли');
    await app.hand.save();
    await app.sheet.expectScore(81 + 62, 100 + 81);

    // Без висяка — снова первая команда.
    await app.sheet.addHand();
    await expect(app.hand.playingButton('Мы')).toHaveAttribute('aria-pressed', 'true');
  });
});

test.describe('штрафы из правил', () => {
  test('свои штрафы: бэйт со 2-го −150, лыжа −50, ручной штраф −200', async ({ app }) => {
    await matchWithRules(app, async () => {
      await app.rules.step('Штраф за бэйты', 'Больше');
      await app.rules.step('На каком бэйте штраф', 'Меньше');
      await app.rules.step('Штраф за лыжу', 'Меньше');
      await app.rules.step('Штраф по умолчанию', 'Больше', 2);
    });
    await app.sheet.expectTitle('До 1001 · Свои');
    await expect(app.sheet.baitDots(0)).toHaveAccessibleName('Бэйтов: 0 из 2');

    await app.playHand('Мы', 50);
    await app.sheet.addHand();
    await app.hand.playing('Мы');
    await app.hand.points(50);
    await expect(app.hand.result).toContainText('Б2, штраф −150');
    await app.hand.save();
    await app.sheet.expectScore(-150, 324);

    await app.sheet.addHand();
    await app.hand.tap('Лыжа', 2);
    await expect(app.hand.result).toContainText('штраф Вы −50');
    await app.hand.save();
    await app.sheet.expectScore(12, 274);

    await app.sheet.addHand();
    await app.hand.tap('Штраф');
    await expect(app.hand.result).toContainText('Штраф Мы −200');
    await app.hand.save();
    await app.sheet.expectScore(-188, 274);
  });

  test('пресет «Харьков»: лыжа −50; цель партии и переключатели пресет не трогает', async ({ app }) => {
    await matchWithRules(app, async () => {
      await app.rules.set('Сотня — 5 подряд', true);
      await app.rules.preset('Харьков');
      await expect(app.rules.toggle('Сотня — 5 подряд')).toHaveAttribute('aria-pressed', 'true');
    });
    await app.sheet.expectTitle('До 1001 · Харьков');
    await app.sheet.addHand();
    await expect(app.hand.comboChip('Мы', 'Сотня')).toBeVisible();
    await app.hand.cancel();
    await app.sheet.addHand();
    await app.hand.tap('Лыжа', 2);
    await app.hand.save();
    await app.sheet.expectScore(162, -50);
  });
});

test.describe('правила по умолчанию (Настройки)', () => {
  test('новые партии берут их, уже идущая партия не меняется', async ({ app }) => {
    await app.open();
    await app.startMatch();
    await app.back();

    await app.home.openSettings();
    await app.settings.open('Правила по умолчанию');
    await app.rules.set('Сотня — 5 подряд', true);
    await app.rules.set('Можно закрыть досрочно', false);
    await app.rules.save();
    await app.back();

    await test.step('старая партия — по своим правилам', async () => {
      await app.home.continueMatch();
      await app.sheet.addHand();
      await expect(app.hand.comboChip('Мы', 'Сотня')).toHaveCount(0);
      await expect(app.hand.special('Партия!')).toBeVisible();
      await app.hand.cancel();
      await app.back();
    });

    await test.step('новая партия — по новым, и после перезапуска тоже', async () => {
      await app.restart();
      await app.startMatch();
      await app.sheet.addHand();
      await expect(app.hand.comboChip('Мы', 'Сотня')).toBeVisible();
      await expect(app.hand.special('Партия!')).toHaveCount(0);
    });
  });
});

test.describe('ввод сдачи: умолчания и авто-пересчёт', () => {
  test('«Кто играл» по умолчанию — сдающая пара: сдача 1 — Мы, сдача 2 — Вы', async ({ app }) => {
    await app.open();
    await app.startMatch();
    await app.sheet.expectSubtitle('сдача 1 · сдают Мы');
    await app.sheet.addHand();
    await expect(app.hand.playingButton('Мы')).toHaveAttribute('aria-pressed', 'true');
    await app.hand.points(100);
    await app.hand.save();

    await app.sheet.expectSubtitle('сдача 2 · сдают Вы');
    await app.sheet.addHand();
    await expect(app.hand.playingButton('Вы')).toHaveAttribute('aria-pressed', 'true');
    // Очки вводятся за играющих.
    await app.hand.points(100);
    await expect(app.hand.result).toContainText('Вы сыграли');
    await app.hand.save();
    await app.sheet.expectScore(162, 162);
  });

  test('первыми сдают «Вы» — они и выбраны в первой сдаче', async ({ app }) => {
    await app.open();
    await app.startMatch(() => app.newMatch.firstDealer('Вы'));
    await app.sheet.addHand();
    await expect(app.hand.playingButton('Вы')).toHaveAttribute('aria-pressed', 'true');
  });

  test('очки уже введены, меняем «за слово»: 100 → терц и белла → 140 → убрали терц → 120', async ({ app }) => {
    await app.open();
    await app.startMatch();
    await app.sheet.addHand();
    await app.hand.points(100);
    await app.hand.combo('Мы', 'Терц');
    await app.hand.bella('Мы');
    await expect(app.hand.pointsInput).toHaveValue('140');
    await expect(app.hand.gameBadge).toHaveText('Игра 202');
    await expect(app.hand.result).toContainText('Запишется 140 : 62');
    await app.hand.removeCombo('Мы', 'Терц');
    await expect(app.hand.pointsInput).toHaveValue('120');
    // «За слово» соперников своё число не меняет.
    await app.hand.combo('Вы', 'Полтина');
    await expect(app.hand.pointsInput).toHaveValue('120');
    await expect(app.hand.result).toContainText('Запишется 120 : 112');
    await app.hand.save();
    await app.sheet.expectScore(120, 112);
  });

  test('лыжу включили и сняли — введённые очки те же', async ({ app }) => {
    await app.open();
    await app.startMatch();
    await app.sheet.addHand();
    await app.hand.combo('Мы', 'Терц');
    await app.hand.points(120);
    await app.hand.tap('Лыжа', 3);
    await expect(app.hand.pointsInput).toHaveValue('120');
    await app.hand.save();
    await app.sheet.expectScore(120, 62);
  });
});

test.describe('ограничения ввода', () => {
  test('очки вне диапазона ввести нельзя; комбинации только одной команде и не больше четырёх', async ({ app }) => {
    await app.open();
    await app.startMatch();
    await app.sheet.addHand();

    await app.hand.pointsInput.pressSequentially('163');
    await expect(app.hand.pointsInput).toHaveValue('16');
    await expect(app.hand.hint).toHaveText('Больше 162 не бывает: 162 в картах + 0 за слово');

    await app.hand.combo('Мы', 'Терц');
    // Введённые 16 выросли на терц.
    await expect(app.hand.pointsInput).toHaveValue('36');
    await app.hand.combo('Вы', 'Полтина');
    await expect(app.hand.hint).toHaveText('Комбинации уже записаны соперникам');
    for (let i = 0; i < 4; i++) await app.hand.combo('Мы', 'Терц');
    await expect(app.hand.hint).toHaveText('Не больше 4 комбинаций у команды');
    await expect(app.hand.gameBadge).toHaveText('Игра 242');
    await expect(app.hand.pointsInput).toHaveValue('96');

    // Меньше сказанного «за слово» записать нельзя.
    await app.hand.points(70);
    await expect(app.hand.result).toContainText('У Мы не меньше 80 — столько сказали за слово');
    await expect(app.hand.saveButton).toBeDisabled();
    await app.hand.points(180);
    await app.hand.save();
    await app.sheet.expectScore(180, 62);
  });

  test('можно ввести очки соперников — свои посчитаются сами', async ({ app }) => {
    await app.open();
    await app.startMatch();
    await app.sheet.addHand();
    await app.hand.enterFor('Вы');
    await app.hand.points(62);
    await expect(app.hand.result).toContainText('Запишется 100 : 62');
    await app.hand.save();
    await app.sheet.expectScore(100, 62);
  });

  test('удаление сдачи с экрана исправления', async ({ app }) => {
    await app.open();
    await app.startMatch();
    await app.playHand('Мы', 100);
    await app.playHand('Вы', 100);
    await app.sheet.expectScore(162, 162);
    await app.sheet.editHand(1);
    await app.hand.remove();
    await app.sheet.expectScore(62, 100);
    await app.sheet.expectHands(1);
  });
});
