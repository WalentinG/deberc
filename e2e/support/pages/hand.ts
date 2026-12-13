import { expect, type Locator, type Page } from '@playwright/test';
import { esc, startsWith, L } from './text';

type Special = 'Бэйт' | 'Лыжа' | 'Штраф';
/** Ответ на вопрос «Лыжа у …?» при записи сдачи, где у одной пары 0 в картах. */
export type SkiAnswer = 'Да, лыжа' | 'Нет, записать так';

export class HandPage {
  constructor(private page: Page) {}
  private group(label: string) {
    return this.page.getByRole('group', { name: L(label) });
  }
  private word(team: string): Locator {
    // Колонка чипов пары: по data-team (полное название пары) — шапки с именем над чипами больше нет, она в карточке счета.
    return this.page.locator(`.combo-team[data-team="${L(team)}"]`);
  }
  async expectOpen(n: number) {
    await expect(this.page.locator('.topbar__title')).toHaveText(L(`Сдача ${n}`));
  }
  playingButton(team: string): Locator {
    return this.group('Кто играл').getByRole('button', { name: L(team), exact: true });
  }
  /**
   * «Кто играл» — и ввод очков этой пары. (Само приложение после выбора ставит ввод на соперников играющих —
   * их очки записывают чаще; сценарии тестов пишут очки играющих, поэтому переключаемся на них.)
   */
  async playing(team: string) {
    this.manualEntry = false;
    await this.playingButton(team).click();
    // Приложение поставило ввод на соперников — сценарии пишут очки играющих (и с цифровым блоком тоже).
    const field = this.page.getByLabel(L(`Вводить очки команды ${L(team)}`), { exact: true });
    if (await field.count()) await field.click();
  }
  /** Ввод переключали на другую пару вручную (enterFor) — тогда points() пишет туда, а не играющим. */
  private manualEntry = false;
  /** Добавляет комбинацию команде: «Терц», «Полтина», «Сотня» (повторный вызов — еще одна). */
  async combo(team: string, kind: 'Терц' | 'Полтина' | 'Сотня') {
    await this.comboChip(team, kind).click();
  }
  /** Убирает одну комбинацию команды кнопкой «−». */
  async removeCombo(team: string, kind: 'Терц' | 'Полтина' | 'Сотня') {
    await this.word(team).getByRole('button', { name: L(`Убрать: ${L(kind)}`) }).click();
  }
  comboChip(team: string, kind: string): Locator {
    return this.word(team).getByRole('button', { name: new RegExp(`^${esc(L(kind))}( \\d+$|:)`) });
  }
  async bella(team: string) {
    await this.word(team).getByRole('button', { name: L('Белла 20') }).click();
  }
  /** Чип особого случая — по началу названия. */
  special(name: Special): Locator {
    return this.page.locator('.chip--dashed').filter({ hasText: startsWith(name) });
  }
  async tap(name: Special, times = 1) {
    for (let i = 0; i < times; i++) await this.special(name).click();
  }
  /** Поле очков той пары, за которую вводим (поле второй пары показывает ее авто-итог). */
  get pointsInput(): Locator {
    return this.page.locator('.entry-input:not(.entry-input--auto)');
  }
  /**
   * Очки играющих (как в сценариях тестов). Само приложение открывает ввод на соперниках играющих — их очки
   * записывают чаще; поэтому, если ввод не переключали вручную, сначала ставим его на играющих.
   */
  async points(value: number | string) {
    if (!this.manualEntry) {
      const playing = this.page.locator('.hand-top__team[aria-pressed="true"]');
      if (await playing.count()) {
        const name = await playing.getAttribute('aria-label');
        const field = this.page.getByLabel(L(`Вводить очки команды ${name}`), { exact: true });
        if (await field.count()) await field.click();
      }
    }
    await this.pointsInput.fill(String(value));
  }
  /** Ввод очков этой пары (если уже на ней — ничего не делаем). */
  async enterFor(team: string) {
    this.manualEntry = true;
    const field = this.page.getByLabel(L(`Вводить очки команды ${L(team)}`), { exact: true });
    if (await field.count()) await field.click();
  }
  /** Значок лыжи или штрафа на карточке пары вверху — у кого они записаны. */
  mark(team: string, kind: 'ski' | 'penalty'): Locator {
    return this.playingButton(team).locator(`.hand-top__mark--${kind}`);
  }
  /** Штраф этой паре («Штраф» уже включен): он сначала у игравших, еще нажатие — у их соперников. */
  async penaltyTo(team: string) {
    if ((await this.mark(team, 'penalty').count()) === 0) await this.special('Штраф').click();
    await expect(this.mark(team, 'penalty')).toBeVisible();
  }
  /** Тумблер в панели штрафа (оба по умолчанию выключены). */
  penaltyToggle(name: 'Записать сдачу' | 'Пересдает тот же'): Locator {
    return this.page.locator(`.panel .toggle[aria-label="${L(name)}"]`);
  }
  async penaltyOption(name: 'Записать сдачу' | 'Пересдает тот же', on = true) {
    const t = this.penaltyToggle(name);
    if ((await t.getAttribute('aria-pressed')) !== String(on)) await t.click();
    await expect(t).toHaveAttribute('aria-pressed', String(on));
  }
  async key(digits: string) {
    for (const d of digits) await this.group('Цифры').getByRole('button', { name: d, exact: true }).click();
  }
  /** Своя клавиатура: «Очистить» поле очков. */
  async clear() {
    await this.group('Цифры').getByRole('button', { name: L('Очистить') }).click();
  }
  get keypad(): Locator {
    return this.group('Цифры');
  }
  /** Кнопка голосового ввода (есть, только если включено в настройках). */
  get voiceButton(): Locator {
    return this.page.getByRole('button', { name: L('Сказать сдачу') });
  }
  /** Голосовой ввод: открыть поле, «продиктовать» фразу (в тесте — набрать) и нажать «Готово». */
  async say(phrase: string) {
    await this.voiceButton.click();
    await this.page.getByLabel(L('Скажите сдачу')).fill(phrase);
    await this.page.getByRole('button', { name: L('Готово') }).click();
  }
  /** Окно результата — всегда две строки: resultTitle (что произошло) и resultLine (что запишется → счет после). */
  get result(): Locator {
    return this.page.locator('.result');
  }
  get resultTitle(): Locator {
    return this.page.locator('.result__title');
  }
  get resultLine(): Locator {
    return this.page.locator('.result__line');
  }
  /** Предупреждение ввода — заменяет первую строку окна результата. */
  get hint(): Locator {
    return this.page.locator('.result__title.danger');
  }
  get gameBadge(): Locator {
    // «Игра N»: с клавиатурой телефона — подзаголовком под «Сдача N» (справа «Записать»), со своей — значком справа вверху.
    return this.page.locator('.topbar__subtitle, .topbar .badge');
  }
  get saveButton(): Locator {
    return this.page.getByRole('button', { name: new RegExp(`^(${esc(L('Записать'))}|${esc(L('Сохранить'))})$`) });
  }
  async save() {
    this.manualEntry = false;
    await this.saveButton.click();
  }
  /** Окно «Лыжа у «…»?»: «Да, лыжа» или «Нет, записать так». */
  get skiQuestion(): Locator {
    return this.page.getByRole('alertdialog').filter({ hasText: startsWith('Лыжа') });
  }
  async answerSki(answer: SkiAnswer) {
    await this.skiQuestion.getByRole('button', { name: L(answer), exact: true }).click();
    await expect(this.skiQuestion).toBeHidden();
  }
  async remove() {
    await this.page.getByRole('button', { name: L('Удалить сдачу') }).click();
  }
  async cancel() {
    this.manualEntry = false;
    await this.page.getByRole('button', { name: L('Отмена'), exact: true }).click();
  }
  /** Карточки «Очки за сдачу» только для чтения (бэйт, лыжа): сколько получит команда. */
  readOnlyPoints(team: string): Locator {
    return this.page.getByLabel(L(`${L(team)} получат`)).locator('.entry-card__value');
  }
}
