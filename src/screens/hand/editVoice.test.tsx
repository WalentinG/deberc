import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FEATURES } from '../../features';
import { type HandInput } from '../../domain/types';
import { hands } from '../../test/builders';
import { setSettings } from '../../test/store';
import { button, currentScreen, group, isOn, queryButton, screen, within } from '../../test/ui';
import { openHand, openEdit, points, title, line, result, hint, saveButton, word, chip, freshHand } from './handTest';

beforeEach(freshHand);

describe('исправление сдачи', () => {
  it('открывается с прежним вводом, сохраняет на то же место', async () => {
    const { user, saved } = openEdit([hands.made(), hands.made({ cardsA: 90, combos: { A: ['terz'], B: [] }, bella: 'B' }), hands.made()], 2);
    expect(screen.getByText('Сдача 2')).toBeTruthy();
    expect(points().value).toBe('110');
    expect(isOn(word('Вы').getByRole('button', { name: 'Белла 20' }))).toBe(true);
    await user.clear(points());
    await user.type(points(), '120');
    // Предпросмотр учитывает сдачи до исправляемой.
    expect(line()).toBe('120 : 82 → 220 : 144');
    await user.click(button('Сохранить'));
    expect(saved().map((h) => h.cardsA)).toEqual([100, 100, 100]);
    expect(saved()).toHaveLength(3);
  });

  it.each([
    { name: 'бэйт кнопкой', hand: hands.forcedBait(), on: 'Бэйт' },
    { name: 'штраф', hand: hands.penalty(), on: 'Штраф' },
    { name: 'лыжа', hand: hands.ski(), on: 'Лыжа' },
  ])('режим сдачи восстанавливается: $name', ({ hand, on }) => {
    openEdit([hand], 1);
    expect(isOn(chip(on))).toBe(true);
  });

  describe('наследие: старая сдача с досрочным закрытием (closing)', () => {
    // Ввести такую сдачу больше нельзя, но она могла остаться в старых сохранениях.
    const legacy: Partial<HandInput> = { playing: 'B', cardsA: 0, closing: { team: 'A', cards: 100 }, combos: { A: ['terz'], B: [] } };

    it('открывается обычной сдачей: очки закрывших как есть (карты + за слово), особых режимов нет', () => {
      openEdit([legacy], 1);
      expect(points().value).toBe('120');
      expect(document.querySelectorAll('.chip--dashed[aria-pressed="true"]')).toHaveLength(0);
      expect(queryButton('Партия!')).toBeNull();
      expect(screen.queryByText(/Партия!/)).toBeNull();
    });

    it('при сохранении — обычная сдача без closing', async () => {
      const { user, saved } = openEdit([legacy], 1);
      await user.click(group('Кто играл').getByRole('button', { name: 'Мы' }));
      expect(result()).toContain('Мы сыграли');
      await user.click(button('Сохранить'));
      expect(saved()[0]).toMatchObject({ playing: 'A', cardsA: 100, combos: { A: ['terz'], B: [] } });
      expect(saved()[0]).not.toHaveProperty('closing');
    });
  });

  it('«Удалить сдачу» убирает ее и возвращает в записку', async () => {
    const { user, matchId, saved } = openEdit([hands.made(), hands.bait()], 1);
    await user.click(button('Удалить сдачу'));
    expect(saved().map((h) => h.cardsA)).toEqual([50]);
    expect(currentScreen()).toEqual({ name: 'scoresheet', matchId });
  });

  it('у новой сдачи кнопки «Удалить сдачу» нет', () => {
    openHand();
    expect(queryButton('Удалить сдачу')).toBeNull();
  });
});

describe('голосовой ввод выключен целиком (FEATURES.voiceInput = false)', () => {
  it('даже с сохраненной настройкой кнопки «Сказать сдачу» нет', () => {
    expect(FEATURES.voiceInput).toBe(false);
    setSettings({ voiceInput: true });
    openHand();
    expect(queryButton('Сказать сдачу')).toBeNull();
  });
});

// Сам голосовой ввод: код остается, проверяем его с включенной возможностью.
describe('голосовой ввод', () => {
  beforeEach(() => {
    FEATURES.voiceInput = true;
  });
  afterEach(() => {
    FEATURES.voiceInput = false;
  });

  const sayHand = async (user: ReturnType<typeof openHand>['user'], phrase: string) => {
    await user.click(button('Сказать сдачу'));
    await user.type(screen.getByLabelText('Скажите сдачу'), phrase);
    await user.click(button('Готово'));
  };

  it('по умолчанию выключен — кнопки «Сказать сдачу» нет', () => {
    openHand();
    expect(queryButton('Сказать сдачу')).toBeNull();
  });

  it('«мы сто двенадцать терц» заполняет форму: играли Мы, терц, 112', async () => {
    setSettings({ voiceInput: true });
    const { user, saved } = openHand();
    await sayHand(user, 'мы сто двенадцать терц');
    expect(points().value).toBe('112');
    expect(screen.getByText(/^Игра 182( ·|$)/)).toBeTruthy();
    expect(isOn(group('Кто играл').getByRole('button', { name: 'Мы' }))).toBe(true);
    expect(isOn(word('Мы').getByRole('button', { name: /^Терц/ }))).toBe(true);
    expect(title()).toBe('Мы сыграли');
    expect(line()).toBe('112 : 70 → 112 : 70');
    expect(screen.queryByText(/Понял/)).toBeNull();
    await user.click(saveButton());
    expect(saved()[0]).toMatchObject({ playing: 'A', combos: { A: ['terz'], B: [] } });
  });

  it('«вы пятьдесят шесть бэйт» — бэйт у Вы', async () => {
    setSettings({ voiceInput: true });
    const { user } = openHand();
    await sayHand(user, 'вы пятьдесят шесть бэйт');
    expect(isOn(group('Кто играл').getByRole('button', { name: 'Вы' }))).toBe(true);
    expect(isOn(chip('Бэйт'))).toBe(true);
    expect(title()).toBe('Бэйт у Вы · Б1 из 3');
    expect(line()).toBe('162 : 0 → 162 : 0');
  });

  it('непонятная фраза — подсказка, форма не меняется', async () => {
    setSettings({ voiceInput: true });
    const { user } = openHand();
    await sayHand(user, 'привет как дела');
    expect(hint()).toContain('Не разобрал фразу');
    expect(points().value).toBe('');
  });

  it('число вне диапазона — подсказка, очки не подставляются', async () => {
    setSettings({ voiceInput: true });
    const { user } = openHand();
    await sayHand(user, 'мы двести');
    expect(hint()).toContain('200 не подходит');
    expect(points().value).toBe('');
  });

  it('«Отмена» закрывает поле, ничего не меняя', async () => {
    setSettings({ voiceInput: true });
    const { user } = openHand();
    await user.click(button('Сказать сдачу'));
    const form = screen.getByLabelText('Скажите сдачу').closest('form') as HTMLElement;
    await user.click(within(form).getByRole('button', { name: 'Отмена' }));
    expect(button('Сказать сдачу')).toBeTruthy();
  });
});
