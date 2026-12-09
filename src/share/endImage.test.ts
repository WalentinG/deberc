import { afterEach, describe, expect, it } from 'vitest';
import type { HandInput, Match } from '../domain/types';
import { setLang } from '../i18n';
import { hands, match, rulesWith, stakeByMatch, stakeWith } from '../test/builders';
import { endImageContent, endImageModel, layoutEndImage } from './endImage';
import { IMAGE_WIDTH, type RectItem, type ShareImageModel, type SvgItem, type TextItem } from './imageModel';

// «Поделиться» на экране итогов: партия → что написано (как на экране) → где стоит. Canvas не нужен.

const NOW = 1_000_000_000;
const texts = (m: ShareImageModel) => m.items.filter((i): i is TextItem => i.kind === 'text');
const strings = (m: ShareImageModel) => texts(m).map((i) => i.text);
const find = (m: ShareImageModel, text: string) => texts(m).find((i) => i.text === text)!;
const svgs = (m: ShareImageModel) => m.items.filter((i): i is SvgItem => i.kind === 'svg');

const big = hands.made({ cardsA: 162 });
const won: Partial<HandInput>[] = [big, big];
const to301 = rulesWith({ target: 301 });
const finished = (list: Partial<HandInput>[], over: Parameters<typeof match>[1] = {}) =>
  match(list, { rules: to301, createdAt: NOW - 3_660_000, finishedAt: NOW, ...over });
const content = (m: Match, all: Match[] = [m]) => endImageContent(m, all, NOW);
const model = (m: Match, all: Match[] = [m]) => endImageModel(m, all, NOW);

/** Та же партия, что в EndScreen.test.tsx: до 1001, «Мы» победили 1019 : 127 — бэйты, лыжа, беллы, терцы, штрафы. */
const realistic = finished(
  [
    hands.made({ combos: { A: ['terz'], B: [] } }),
    hands.bait({ playing: 'B', cardsA: 100 }),
    hands.hanging(),
    hands.ski({ bella: 'A' }),
    hands.penalty(),
    hands.made({ playing: 'B', cardsA: 40, combos: { A: [], B: ['fifty'] } }),
    hands.forcedBait({ playing: 'B', bella: 'B' }),
    hands.bait({ playing: 'B', cardsA: 100 }),
    hands.made({ cardsA: 150, combos: { A: ['terz', 'terz'], B: [] } }),
  ],
  { rules: rulesWith({ target: 1001 }) },
);

afterEach(() => setLang('ru'));

describe('что написано на картинке итогов', () => {
  it('победа: заголовок экрана, победитель, факты, счёт; без сдач и без кубка', () => {
    const c = content(finished(won));
    expect(c.title).toBe('Партия окончена');
    expect(c.status).toBe('Победа «Мы»');
    expect(c.facts).toBe('2 сдачи · 1 ч 1 мин');
    expect(c.winner).toBe('A');
    expect(c.totals).toEqual({ A: 324, B: 0 });
    expect(c.settlement).toBeNull();
    expect(c.series).toBeNull();
    expect(c.signature).toBe('Deberts Notes');
    const m = model(finished(won));
    expect(m.items.some((i) => i.kind === 'icon')).toBe(false);
    expect(m.items.some((i) => i.kind === 'line')).toBe(false);
    expect(m.alt).toBe('Мы 324 : 0 Вы. Победа «Мы»');
  });

  it('статистика пар — плитками: значок, число, подпись; победители первыми; нули у одной пары приглушены', () => {
    const c = content(realistic);
    expect(c.teams.map((t) => t.name)).toEqual(['Мы', 'Вы']);
    const [ours, theirs] = c.teams;
    expect(ours!.played.text).toBe('3 из 4');
    expect(ours!.tiles.map((t) => [t.kind, t.value, t.zero])).toEqual([
      ['terz', '3', false],
      ['fifty', '0', true],
      ['bella', '1', false],
      ['bait', '0', true],
      ['ski', '0', true],
      ['penalty', '−100', false],
    ]);
    expect(theirs!.tiles.find((t) => t.kind === 'bait')).toMatchObject({ value: '3', note: 'штраф ×1', tone: 'danger' });
    expect(ours!.tiles.find((t) => t.kind === 'bella')!.tone).toBe('warning');
    expect(ours!.tiles.find((t) => t.kind === 'terz')!.tone).toBe('accent');
    expect(ours!.wordPoints).toBe(80);
    expect(ours!.best).toEqual({ points: 263, no: 4 });
  });

  it('нули: в спокойной партии — только бэйты, плиток с нулями у обеих пар нет', () => {
    const c = content(finished(won));
    expect(c.teams.map((t) => t.tiles.map((x) => `${x.label} ${x.value}`))).toEqual([['Бэйты 0'], ['Бэйты 0']]);
    expect(c.teams[1]!.best).toBeNull();
    const m = model(finished(won));
    // Одна плитка на пару — один значок на пару; ачивок «Всухую» — значок-«таблетка».
    expect(svgs(m).filter((s) => s.size === 40)).toHaveLength(2);
    expect(strings(m)).toContain('Лучшая сдача');
    expect(strings(m)).toContain('—');
  });

  it('без победителя: «Партия завершена», зелёного нет, пары в порядке команд, ачивок нет', () => {
    const m = model(finished([hands.made()]));
    const c = content(finished([hands.made()]));
    expect(c.status).toBe('Партия завершена');
    expect(c.facts).toBe('1 сдача · 1 ч 1 мин');
    expect(c.teams.map((t) => t.name)).toEqual(['Мы', 'Вы']);
    expect(c.teams.every((t) => !t.winner && t.achievements.length === 0)).toBe(true);
    expect(texts(m).some((t) => t.color === 'success')).toBe(false);
    expect(m.alt).toBe('Мы 100 : 62 Вы. Партия завершена');
  });

  it('с расчётом: кто кому, из чего сложилось, по сколько с игрока; без победителя — условия', () => {
    const c = content(finished(won, { stake: stakeWith() }));
    expect(c.settlement).toEqual({
      settled: true,
      main: 'Вы → Мы: 64 грн',
      lines: ['разница 324 · 1 грн за 10 очков = 32 грн · марс ×2', 'по 32 грн с игрока'],
    });
    expect(strings(model(finished(won, { stake: stakeWith() })))).toEqual(expect.arrayContaining(['Расчёт', 'Вы → Мы: 64 грн', 'по 32 грн с игрока']));
    expect(content(finished([hands.made()], { stake: stakeWith() })).settlement).toEqual({
      settled: false,
      main: 'Победителя нет — рассчитываться не за что',
      lines: ['1 грн за 10 очков · марс ×2'],
    });
  });

  it('с серией: номер партии, счёт по партиям и общий расчёт', () => {
    const game = (id: string, at: number, list: Partial<HandInput>[]) =>
      finished(list, { id, createdAt: at, finishedAt: at + 1000, seriesId: 's', stake: stakeByMatch({ matchAmount: 100, mars: 'none' }) });
    const theirs = hands.made({ playing: 'B', cardsA: 0 });
    const all = [game('g1', NOW - 50_000, won), game('g2', NOW - 40_000, [theirs, theirs]), game('g3', NOW - 30_000, won)];
    const c = endImageContent(all[2]!, all, NOW);
    expect(c.series).toMatchObject({ no: 3, label: 'Серия · партия 3', score: 'Мы 2 : 1 Вы' });
    expect(c.series!.totals).toEqual([{ main: 'Вы → Мы: 100 грн', perPlayer: 'по 50 грн с игрока' }]);
    const m = endImageModel(all[2]!, all, NOW);
    expect(strings(m)).toEqual(expect.arrayContaining(['Серия · партия 3', 'Мы 2 : 1 Вы', 'Вы → Мы: 100 грн']));
  });

  it('ачивки — значками-«таблетками» в секции своей пары', () => {
    // 324 : −100 — «Всухую» и «Лыжники» у «Мы».
    const m = finished([hands.ski(), big]);
    const c = content(m);
    expect(c.teams[0]!.achievements.map((a) => [a.title, a.icon, a.soft])).toEqual([
      ['Всухую', 'dry', false],
      ['Лыжники', 'ski', false],
    ]);
    expect(c.teams[1]!.achievements).toEqual([]);
    const img = model(m);
    const chip = find(img, 'Всухую');
    expect(chip.weight).toBe(600);
    // Значок ачивки стоит слева от названия, на той же строке.
    const icon = svgs(img).find((s) => s.size === 32 && Math.abs(s.y + 26 - chip.y) < 20)!;
    expect(icon.x).toBeLessThan(chip.x);
  });

  it('мягкая анти-ачивка «Три болта» — серым', () => {
    const theirBait = hands.bait({ playing: 'B', cardsA: 100 });
    const c = content(finished([theirBait, theirBait, theirBait], { rules: rulesWith({ target: 1001 }), start: { A: 600, B: 600 } }));
    expect(c.teams[1]!.achievements).toEqual([expect.objectContaining({ title: 'Три болта', soft: true })]);
  });

  it('по-украински', () => {
    setLang('uk');
    const c = content(finished(won));
    expect(c.title).toBe('Партію завершено');
    // Названия пар — как записаны в партии.
    expect(c.status).toBe('Перемога «Мы»');
    expect(c.teams[0]!.tiles[0]!.label).toBe('Бейти');
  });
});

describe('где что стоит', () => {
  it('ширина 1080; всё внутри картинки; секции пар — рядом и одной высоты', () => {
    for (const m of [model(realistic), model(finished(won, { stake: stakeWith() })), model(finished([hands.made()]))]) {
      expect(m.width).toBe(IMAGE_WIDTH);
      for (const item of m.items) {
        if (item.kind === 'text') {
          const leftEdge = item.align === 'left' ? item.x : item.align === 'right' ? item.x - item.maxWidth : item.x - item.maxWidth / 2;
          expect(leftEdge).toBeGreaterThanOrEqual(0);
          expect(leftEdge + item.maxWidth).toBeLessThanOrEqual(m.width);
          expect(item.y).toBeLessThan(m.height);
        } else if (item.kind === 'rect') {
          expect(item.x + item.w).toBeLessThanOrEqual(m.width);
          expect(item.y + item.h).toBeLessThan(m.height);
        } else if (item.kind === 'svg') {
          expect(item.x + item.size).toBeLessThanOrEqual(m.width);
        }
      }
      const columns = m.items.filter((i): i is RectItem => i.kind === 'rect' && i.radius === 36 && i.w < m.width / 2);
      expect(columns.map((c) => c.h)).toEqual([columns[0]!.h, columns[0]!.h]);
      expect(columns[1]!.x).toBeGreaterThan(columns[0]!.x + columns[0]!.w);
    }
  });

  it('победитель — типографикой: крупный заголовок, счёт и название победителей зелёные', () => {
    const m = model(finished(won));
    expect(find(m, 'Победа «Мы»').size).toBeGreaterThanOrEqual(70);
    expect(find(m, '324').color).toBe('success');
    expect(find(m, '324').size).toBeGreaterThan(100);
    expect(find(m, '0').color).toBe('text');
    expect(texts(m).filter((t) => t.text === 'Мы').some((t) => t.color === 'success')).toBe(true);
  });

  it('цвета плиток — из токенов темы: подложка мягкая, значок цветной; ноль — приглушён', () => {
    const m = model(realistic);
    const fills = new Set(m.items.flatMap((i) => (i.kind === 'rect' && i.fill ? [i.fill] : [])));
    expect([...fills]).toEqual(expect.arrayContaining(['accentSoft', 'warningSoft', 'dangerSoft', 'track', 'success', 'surface']));
    // Значки плиток — цветом тона; «Три болта» у «Вы» — серым (hint).
    expect(new Set(svgs(m).map((s) => s.color))).toEqual(new Set(['accent', 'warning', 'danger', 'muted', 'hint']));
    // Пометка «штраф ×1» — мягким красным.
    expect(find(m, 'штраф ×1').color).toBe('danger');
  });

  it('расчёт и серия добавляют высоту, сдачи — нет', () => {
    const plain = layoutEndImage(content(finished(won)));
    const staked = layoutEndImage(content(finished(won, { stake: stakeWith() })));
    expect(staked.height).toBeGreaterThan(plain.height);
    // Три сдачи вместо двух (ачивка тоже одна — «Марс» вместо «Всухую») — та же высота.
    expect(model(finished([hands.made(), big, big])).height).toBe(plain.height);
  });
});
