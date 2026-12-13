import { afterEach, describe, expect, it } from 'vitest';
import { setLang, t } from './index';
import { UK, UK_SECTIONS } from './uk';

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
    expect(t('Очки команды Мы')).toBe('Очки команди Мы');
  });

  it('сохраняет пробелы по краям и не ломается без перевода', () => {
    setLang('uk');
    expect(t(' сыграли ')).toBe(' зіграли ');
    expect(t('строка без перевода')).toBe('строка без перевода');
  });

  it('словарь по разделам: ключ встречается только в одном разделе', () => {
    const seen = new Map<string, string>();
    const repeated: string[] = [];
    for (const [section, dict] of Object.entries(UK_SECTIONS)) {
      for (const key of Object.keys(dict)) {
        if (seen.has(key)) repeated.push(`${key}: ${seen.get(key)} и ${section}`);
        seen.set(key, section);
      }
    }
    expect(repeated).toEqual([]);
    expect(Object.keys(UK)).toHaveLength(seen.size);
  });
});
