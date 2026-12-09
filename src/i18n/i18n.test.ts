import { afterEach, describe, expect, it } from 'vitest';
import { setLang, t } from './index';

describe('i18n', () => {
  afterEach(() => setLang('ru'));

  it('по-русски — как есть', () => {
    setLang('ru');
    expect(t('Новая партия')).toBe('Новая партия');
  });

  it('по-украински — точный ключ и шаблон', () => {
    setLang('uk');
    expect(t('Новая партия')).toBe('Нова партія');
    expect(t('Сдача 5')).toBe('Роздача 5');
    expect(t('Игра 182: от 20 до 182')).toBe('Гра 182: від 20 до 182');
    expect(t('счёт станет 99 : 83')).toBe('рахунок стане 99 : 83');
  });

  it('сохраняет пробелы по краям и не ломается без перевода', () => {
    setLang('uk');
    expect(t(' Запишется ')).toBe(' Запишеться ');
    expect(t('строка без перевода')).toBe('строка без перевода');
  });
});
