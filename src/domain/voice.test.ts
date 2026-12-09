import { describe, expect, it } from 'vitest';
import { isEmptyParse, parseVoice } from './voice';

const names = { A: 'Мы', B: 'Вы' };
const parse = (text: string, n = names) => parseVoice(text, n);

describe('голосовой ввод: разбор фразы', () => {
  it('«мы сто двенадцать терц» — играли Мы, 112, терц у Мы', () => {
    const p = parse('Мы сто двенадцать терц');
    expect(p.playing).toBe('A');
    expect(p.points).toEqual({ team: 'A', value: 112 });
    expect(p.combos).toEqual({ A: ['terz'], B: [] });
    expect(p.unknown).toEqual([]);
  });

  it('цифрами, как обычно пишет диктовка: «Мы 112, терц.»', () => {
    const p = parse('Мы 112, терц.');
    expect(p.points).toEqual({ team: 'A', value: 112 });
    expect(p.combos.A).toEqual(['terz']);
  });

  it('«вы играли пятьдесят шесть бэйт» — бэйт у Вы', () => {
    const p = parse('вы играли пятьдесят шесть бэйт');
    expect(p.playing).toBe('B');
    expect(p.points).toEqual({ team: 'B', value: 56 });
    expect(p.bait).toBe(true);
  });

  it('«два терца» и «2 полтинника» — количество комбинаций, а не очки', () => {
    expect(parse('мы два терца').combos.A).toEqual(['terz', 'terz']);
    expect(parse('мы 2 полтинника').combos.A).toEqual(['fifty', 'fifty']);
    expect(parse('мы два терца').points).toBeNull();
  });

  it('комбинации и белла относятся к последней названной команде', () => {
    const p = parse('мы 130 терц, вы белла');
    expect(p.playing).toBe('A');
    expect(p.combos).toEqual({ A: ['terz'], B: [] });
    expect(p.bella).toBe('B');
    expect(p.points).toEqual({ team: 'A', value: 130 });
  });

  it('очки соперников: «мы играли, вы семьдесят»', () => {
    const p = parse('мы играли, вы семьдесят');
    expect(p.playing).toBe('A');
    expect(p.points).toEqual({ team: 'B', value: 70 });
  });

  it('лыжа — у названной команды', () => {
    expect(parse('мы играли вы лыжа').ski).toBe('B');
  });

  it('«партия» больше ничего не значит (досрочного закрытия нет) — непонятое слово', () => {
    const p = parse('мы партия 120');
    expect(p.points).toEqual({ team: 'A', value: 120 });
    expect(p.unknown).toEqual(['партия']);
    expect(p).not.toHaveProperty('closing');
  });

  it('синонимы: полтина, берц, сотня, болт, бела', () => {
    const p = parse('мы полтина берц сотня бела болт');
    expect(p.combos.A).toEqual(['fifty', 'fifty', 'hundred']);
    expect(p.bella).toBe('A');
    expect(p.bait).toBe(true);
  });

  it('числа словами: от «ноль» до «двести двадцать два»', () => {
    expect(parse('мы ноль').points?.value).toBe(0);
    expect(parse('мы девяносто девять').points?.value).toBe(99);
    expect(parse('мы двести двадцать два').points?.value).toBe(222);
    expect(parse('мы сто').points?.value).toBe(100);
    expect(parse('мы восемнадцать').points?.value).toBe(18);
  });

  it('украинский: «ми сто дванадцять терц, ви п’ятдесят»', () => {
    const p = parse('ми сто дванадцять терц, ви пʼятдесят');
    expect(p.playing).toBe('A');
    expect(p.combos.A).toEqual(['terz']);
    expect(p.points).toEqual({ team: 'B', value: 50 });
  });

  it('команды по своим названиям', () => {
    const p = parse('Олег сто тридцать полтинник', { A: 'Дима', B: 'Олег и Миша' });
    expect(p.playing).toBe('B');
    expect(p.points).toEqual({ team: 'B', value: 130 });
    expect(p.combos.B).toEqual(['fifty']);
  });

  it('без названной команды всё относится к первой', () => {
    const p = parse('сто терц');
    expect(p.playing).toBeNull();
    expect(p.points).toEqual({ team: 'A', value: 100 });
  });

  it('непонятные слова собираются отдельно, связки пропускаются', () => {
    const p = parse('мы и ещё сто бананов');
    expect(p.points?.value).toBe(100);
    expect(p.unknown).toEqual(['бананов']);
  });

  it('пустая или непонятная фраза — ничего не распознано', () => {
    expect(isEmptyParse(parse(''))).toBe(true);
    expect(isEmptyParse(parse('привет как дела'))).toBe(true);
    expect(isEmptyParse(parse('мы'))).toBe(false);
  });
});
