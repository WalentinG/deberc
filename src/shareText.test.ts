import { describe, expect, it } from 'vitest';
import { setLang } from './i18n';
import { matchShareText } from './shareText';
import { hands, match, rulesWith, stakeByMatch, stakeWith } from './test/builders';

// Текст для «Поделиться»: итог партии и короткие строки по сдачам.

/** Терц, бэйт, висяк, лыжа, штраф с пересдачей, висяк у соперников. Счёт 344 : 205. */
const running = () =>
  match([
    hands.made({ combos: { A: ['terz'], B: [] } }),
    hands.bait(),
    hands.hanging(),
    hands.ski(),
    hands.penalty(),
    hands.hanging({ playing: 'B' }),
  ]);

/** Законченная партия до 301 с начальным счётом; вторая сдача — старая (наследие), закрытая досрочно. */
const finished = () =>
  match([hands.made({ cardsA: 162 }), hands.made({ cardsA: 162, closing: { team: 'A', cards: 150 } })], {
    rules: rulesWith({ target: 301 }),
    finishedAt: 5,
    start: { A: 10, B: 20 },
  });

describe('итог партии («Поделиться в чат»)', () => {
  it('законченная партия: команды, счёт, победитель, число сдач, правила', () => {
    expect(matchShareText(finished())).toBe(['Мы 322 : 20 Вы', 'Победа «Мы» · 2 сдачи · Клабор до 301', 'ачивки Мы: Марс'].join('\n'));
  });

  it('партия идёт: победителя нет, незакрытый висяк — отдельной строкой', () => {
    expect(matchShareText(running())).toBe(['Мы 344 : 205 Вы', 'Партия идёт · 6 сдач · Клабор до 1001', 'висяк Вы 81'].join('\n'));
  });

  it('завершили досрочно, без победителя', () => {
    expect(matchShareText(match([hands.made()], { finishedAt: 1 })).split('\n')[1]).toBe('Партия завершена · 1 сдача · Клабор до 1001');
  });

  it('пустая партия и свои названия команд', () => {
    const m = match([], { teams: { A: { name: 'Одесса', players: ['', ''] }, B: { name: 'Киев', players: ['', ''] } }, rules: rulesWith({ baitPenalty: 50 }) });
    expect(matchShareText(m, { hands: true })).toBe(['Одесса 0 : 0 Киев', 'Партия идёт · 0 сдач · Свои до 1001'].join('\n'));
  });
});

describe('ачивки в тексте', () => {
  const theirBait = hands.bait({ playing: 'B', cardsA: 100 });
  /** «Мы» 1210 : 200 «Вы»: у «Мы» марс, 5 сдач подряд впереди и две лыжи соперникам, у «Вы» три бэйта подряд. */
  const withBoth = () =>
    match([hands.ski(), hands.ski(), theirBait, theirBait, theirBait], { start: { A: 400, B: 500 }, finishedAt: 5 });

  it('по строке на пару: названия через запятую, после итога и до сдач', () => {
    expect(matchShareText(withBoth(), { hands: true }).split('\n').slice(0, 6)).toEqual([
      'Мы 1210 : 200 Вы',
      'Победа «Мы» · 5 сдач · Клабор до 1001',
      'Вы: 3 бэйта',
      'ачивки Мы: Марс, На волне, Инструктор по лыжам',
      'ачивки Вы: Два болта подряд, Три болта',
      '',
    ]);
  });

  it('у пары без ачивок строки нет; победа без ачивок — текст как раньше', () => {
    const plain = match([hands.made({ cardsA: 162 })], { start: { A: 900, B: 700 }, finishedAt: 5 });
    expect(matchShareText(plain)).toBe(['Мы 1062 : 700 Вы', 'Победа «Мы» · 1 сдача · Клабор до 1001'].join('\n'));
  });

  it('партия идёт или завершена без победителя — без ачивок', () => {
    expect(matchShareText(running())).not.toContain('ачивки');
    expect(matchShareText(match([hands.ski()], { finishedAt: 1 }))).not.toContain('ачивки');
  });

  it('по-украински', () => {
    setLang('uk');
    expect(matchShareText(withBoth()).split('\n').slice(2)).toEqual(['Вы: 3 бейти', 'ачивки Мы: Марс, На хвилі, Інструктор з лиж', 'ачивки Вы: Два болти поспіль, Три болти']);
  });
});

describe('записка со сдачами («Поделиться запиской»)', () => {
  it('строка на сдачу: нарастающий счёт и пометки — бэйт, висяк, лыжа, штраф', () => {
    expect(matchShareText(running(), { hands: true }).split('\n').slice(3)).toEqual([
      '',
      '1. 120 : 62',
      '2. 120 : 224 · Б1 Мы',
      '3. 120 : 305 · висяк Мы',
      '4. 363 : 205 · лыжа Вы',
      '5. 263 : 205 · штраф Мы −100 · пересдача',
      '6. 344 : 205 · висяк Вы',
    ]);
  });

  it('начальный счёт; старая сдача с досрочным закрытием считается как раньше, без пометки', () => {
    expect(matchShareText(finished(), { hands: true }).split('\n').slice(3)).toEqual(['', 'начало 10 : 20', '1. 172 : 20', '2. 322 : 20']);
  });

  it('штраф вместе со сдачей: размер штрафа — как ввели, без пометки «пересдача»', () => {
    const m = match([hands.made({ ski: 'B', penalty: { team: 'B', points: 50, withScore: true } })]);
    expect(matchShareText(m, { hands: true }).split('\n').pop()).toBe('1. 162 : -150 · лыжа Вы · штраф Вы −50');
  });

  it('последняя строка сдач совпадает со счётом в шапке', () => {
    const [head, , , , ...rows] = matchShareText(running(), { hands: true }).split('\n');
    expect(head).toBe('Мы 344 : 205 Вы');
    expect(rows[rows.length - 1]).toContain('344 : 205');
  });

  it('по-украински', () => {
    setLang('uk');
    const text = matchShareText(finished(), { hands: true });
    expect(text.split('\n')).toEqual(['Мы 322 : 20 Вы', 'Перемога «Мы» · 2 роздачі · Клабор до 301', 'ачивки Мы: Марс', '', 'початок 10 : 20', '1. 172 : 20', '2. 322 : 20']);
    expect(matchShareText(running(), { hands: true })).toContain('5. 263 : 205 · штраф Мы −100 · перероздача');
  });
});

describe('статистика в тексте', () => {
  /** «Вы» победили 1012 : 908. У «Мы»: 2 бэйта, терц, белла; у «Вы»: 5 терцев и полтина. */
  const stats = () =>
    match(
      [
        hands.made({ combos: { A: ['terz'], B: [] }, bella: 'A' }),
        hands.bait(),
        hands.bait(),
        hands.made({ playing: 'B', cardsA: 40, combos: { A: [], B: ['terz', 'terz', 'fifty'] } }),
        hands.made({ playing: 'B', cardsA: 40, combos: { A: [], B: ['terz', 'terz', 'terz'] } }),
      ],
      { start: { A: 688, B: 232 }, finishedAt: 5 },
    );

  it('законченная партия: по короткой строке на пару, победители первыми, перед ачивками', () => {
    const lines = matchShareText(stats()).split('\n');
    expect(lines[0]).toBe('Мы 908 : 1012 Вы');
    expect(lines.slice(2, 4)).toEqual(['Вы: 5 терцев, за слово 150', 'Мы: 2 бэйта, 1 терц, 1 белла, за слово 40']);
    expect(lines.slice(4).every((l) => l.startsWith('ачивки'))).toBe(true);
  });

  it('нули не пишем; у пары без событий строки нет', () => {
    expect(matchShareText(finished()).split('\n')).toHaveLength(3);
    const oneBait = match([hands.bait()], { finishedAt: 1 });
    expect(matchShareText(oneBait).split('\n').slice(2)).toEqual(['Мы: 1 бэйт']);
  });

  it('пока партия идёт — без статистики', () => {
    expect(matchShareText(running()).split('\n')).toHaveLength(3);
  });

  it('без победителя — в порядке команд; со сдачами статистика идёт до строк сдач', () => {
    const early = match([hands.bait({ playing: 'B', cardsA: 100, bella: 'B' }), hands.bait()], { finishedAt: 1 });
    expect(matchShareText(early, { hands: true }).split('\n').slice(1, 5)).toEqual([
      'Партия завершена · 2 сдачи · Клабор до 1001',
      'Мы: 1 бэйт',
      'Вы: 1 бэйт, 1 белла, за слово 20',
      '',
    ]);
  });

  it('по-украински — со склонениями', () => {
    setLang('uk');
    expect(matchShareText(stats()).split('\n').slice(2, 4)).toEqual(['Вы: 5 терців, за слово 150', 'Мы: 2 бейти, 1 терц, 1 бела, за слово 40']);
  });
});

describe('расчёт (игра на интерес)', () => {
  it('законченная партия с победителем: строка «кто кому сколько» сразу под итогом', () => {
    // 322 : 20 до 301 — разница 302 → 30 грн, марс ×2 → 60.
    expect(matchShareText({ ...finished(), stake: stakeWith() })).toBe(
      ['Мы 322 : 20 Вы', 'Победа «Мы» · 2 сдачи · Клабор до 301', 'расчёт: Вы → Мы: 60 грн (по 30 грн с игрока)', 'ачивки Мы: Марс'].join('\n'),
    );
    expect(matchShareText({ ...finished(), stake: stakeWith({ amount: 5, mars: 'bonus', marsBonus: 150, currency: '₴' }) }).split('\n')[2]).toBe(
      'расчёт: Вы → Мы: 301 ₴ (по 150,5 ₴ с игрока)',
    );
  });

  it('расчёт «за партию»: та же строка, сумма — цена партии (с марсом)', () => {
    expect(matchShareText({ ...finished(), stake: stakeByMatch() }).split('\n')[2]).toBe('расчёт: Вы → Мы: 200 грн (по 100 грн с игрока)');
    expect(matchShareText({ ...finished(), stake: stakeByMatch({ mars: 'none' }) }).split('\n')[2]).toBe('расчёт: Вы → Мы: 100 грн (по 50 грн с игрока)');
    expect(matchShareText(match([hands.made()], { finishedAt: 1, stake: stakeByMatch() }))).not.toContain('расчёт');
  });

  it('без расчёта, без победителя или пока партия идёт — строки нет', () => {
    expect(matchShareText({ ...finished(), stake: null })).not.toContain('расчёт');
    expect(matchShareText(match([hands.made()], { finishedAt: 1, stake: stakeWith() }))).not.toContain('расчёт');
    expect(matchShareText({ ...running(), stake: stakeWith() }, { hands: true })).not.toContain('расчёт');
  });

  it('по-украински', () => {
    setLang('uk');
    expect(matchShareText({ ...finished(), stake: stakeWith() }).split('\n')[2]).toBe('розрахунок: Вы → Мы: 60 грн (по 30 грн з гравця)');
  });
});
