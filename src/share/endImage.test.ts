import { afterEach, describe, expect, it } from 'vitest';
import type { HandInput, Match } from '../domain/types';
import { setLang } from '../i18n';
import { hands, match, rulesWith, stakeByMatch, stakeWith } from '../test/builders';
import { endImageContent, endImageModel, layoutEndImage } from './endImage';
import { ICONS } from '../components/marks/icons';
import { LAUREL_SVG } from '../components/Laurel';
import { IMAGE_WIDTH, type CircleItem, type LineItem, type PolylineItem, type RectItem, type ShareImageModel, type SvgItem, type TextItem } from './imageModel';

// «Поделиться» на экране итогов: партия → что написано (как на экране) → где стоит. Canvas не нужен.

const NOW = 1_000_000_000;
const texts = (m: ShareImageModel) => m.items.filter((i): i is TextItem => i.kind === 'text');
const strings = (m: ShareImageModel) => texts(m).map((i) => i.text);
const find = (m: ShareImageModel, text: string) => texts(m).find((i) => i.text === text)!;
const svgs = (m: ShareImageModel) => m.items.filter((i): i is SvgItem => i.kind === 'svg');
const polylines = (m: ShareImageModel) => m.items.filter((i): i is PolylineItem => i.kind === 'polyline');
const lines = (m: ShareImageModel) => m.items.filter((i): i is LineItem => i.kind === 'line');

const big = hands.made({ cardsA: 162 });
const won: Partial<HandInput>[] = [big, big];
const to301 = rulesWith({ target: 301 });
const finished = (list: Partial<HandInput>[], over: Parameters<typeof match>[1] = {}) =>
  match(list, { rules: to301, createdAt: NOW - 3_660_000, finishedAt: NOW, ...over });
const content = (m: Match, all: Match[] = [m]) => endImageContent(m, all, NOW);
const model = (m: Match, all: Match[] = [m], markStyle?: Parameters<typeof endImageModel>[3]) => endImageModel(m, all, NOW, markStyle);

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
  it('победа: заголовок экрана, кубок, победитель, факты, счёт; без списка сдач', () => {
    const c = content(finished(won));
    expect(c.title).toBe('Партия окончена');
    expect(c.status).toBe('Победа «Мы»');
    expect(c.facts).toBe('2 сдачи · 1 ч 1 мин');
    expect(c.winner).toBe('A');
    expect(c.totals).toEqual({ A: 324, B: 0 });
    expect(c.settlement).toBeNull();
    expect(c.series).toBeNull();
    expect(c.signature).toBe('Klabor');
    const m = model(finished(won));
    // Как на экране: золотой лавровый венок, внутри «ПОБЕДА» и имя; кубка нет.
    const wreath = svgs(m).find((s) => s.svg === LAUREL_SVG)!;
    expect(wreath.color).toBe('warning');
    expect(wreath.x + wreath.size / 2).toBe(IMAGE_WIDTH / 2);
    expect(wreath.y).toBeGreaterThan(find(m, 'Партия окончена').y);
    const kicker = find(m, 'ПОБЕДА');
    const name = find(m, '«Мы»');
    expect(kicker.y).toBeGreaterThan(wreath.y);
    expect(name.y).toBeGreaterThan(kicker.y);
    expect(name.y).toBeLessThan(wreath.y + wreath.size);
    expect(texts(m).some((t) => t.text === 'Победа «Мы»')).toBe(false);
    expect(m.alt).toBe('Мы 324 : 0 Вы. Победа «Мы»');
  });

  it('статистика пар: пометки как в записке (только ненулевые); победители первыми', () => {
    const c = content(realistic);
    expect(c.teams.map((t) => t.name)).toEqual(['Мы', 'Вы']);
    const [ours, theirs] = c.teams;
    expect(ours!.played.text).toBe('3 из 4');
    expect(ours!.marks.map((m) => [m.kind, m.value])).toEqual([
      ['terz', '×3'],
      ['bella', '×1'],
      ['penalty', '−100'],
    ]);
    expect(theirs!.marks.map((m) => m.kind)).toEqual(['fifty', 'bella', 'bait', 'ski', 'penalty']);
    expect(ours!.wordPoints).toBe(80);
    expect(ours!.best).toEqual({ points: 263, no: 4 });
    // По умолчанию — игривые значки, как в записке.
    expect(c.markStyle).toBe('playful');
    expect(svgs(model(realistic)).some((s) => s.svg === ICONS.playful.terz)).toBe(true);
    expect(strings(model(realistic))).toEqual(expect.arrayContaining(['×3', '−100', '−200']));
  });

  it.each(['line', 'fill', 'playful'] as const)('значки «%s» — тем же набором, что в записке (и на графике)', (style) => {
    const m = model(realistic, [realistic], style);
    expect(svgs(m).some((s) => s.svg === ICONS[style].terz)).toBe(true);
    expect(svgs(m).some((s) => s.svg === ICONS[style].bait)).toBe(true);
    // Наборы не смешиваются.
    const other = style === 'line' ? 'fill' : 'line';
    expect(svgs(m).some((s) => s.svg === ICONS[other].terz)).toBe(false);
  });

  it('«Словами» и «Без пометок» — пометки словами; на графике — линейные значки', () => {
    for (const style of ['words', 'none'] as const) {
      const m = model(realistic, [realistic], style);
      expect(strings(m)).toEqual(expect.arrayContaining(['терц', 'белла', 'бэйт', 'лыжа', 'штраф', '×3']));
      expect(svgs(m).some((s) => s.svg === ICONS.line.terz)).toBe(false);
      expect(svgs(m).some((s) => s.svg === ICONS.line.bait)).toBe(true);
      // Бэйт словами — красной рамкой, как в записке.
      expect(find(m, 'бэйт').color).toBe('danger');
    }
  });

  it('нули не показываем: в спокойной партии пометок нет', () => {
    const c = content(finished(won));
    expect(c.teams.map((t) => t.marks)).toEqual([[], []]);
    expect(c.teams[1]!.best).toBeNull();
    const m = model(finished(won));
    expect(strings(m)).toContain('Лучшая сдача');
    expect(strings(m)).toContain('—');
    expect(strings(m).some((s) => s.startsWith('×'))).toBe(false);
  });

  it('без победителя: «Партия завершена», зелёного нет, пары в порядке команд, ачивок нет', () => {
    const m = model(finished([hands.made()]));
    const c = content(finished([hands.made()]));
    expect(c.status).toBe('Партия завершена');
    expect(c.facts).toBe('1 сдача · 1 ч 1 мин');
    expect(c.teams.map((t) => t.name)).toEqual(['Мы', 'Вы']);
    expect(c.teams.every((t) => !t.winner && t.achievements.length === 0)).toBe(true);
    expect(texts(m).some((t) => t.color === 'success')).toBe(false);
    // Без победителя — без венка, «Партия завершена»; линии графика — акцент и приглушённая.
    expect(svgs(m).some((s) => s.svg === LAUREL_SVG)).toBe(false);
    expect(find(m, 'Партия завершена')).toBeTruthy();
    expect(polylines(m).map((p) => p.color).sort()).toEqual(['accent', 'hint']);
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
    // 324 : −200 за две сдачи — «Всухую», «Скорострел» и «Инструктор» у «Мы».
    const m = finished([hands.ski(), hands.ski()]);
    const c = content(m);
    expect(c.teams[0]!.achievements.map((a) => [a.title, a.icon, a.soft])).toEqual([
      ['Всухую', 'dry', false],
      ['Скорострел', 'fast', false],
      ['Инструктор', 'skiInstructor', false],
    ]);
    expect(c.teams[1]!.achievements).toEqual([]);
    const img = model(m);
    const chip = find(img, 'Всухую');
    expect(chip.weight).toBe(600);
    // Значок ачивки стоит слева от названия, на той же строке.
    const icon = svgs(img).find((s) => s.size === 32 && Math.abs(s.y + 26 - chip.y) < 20)!;
    expect(icon.x).toBeLessThan(chip.x);
  });

  it('мягкие анти-ачивки «Два болта подряд» и «Три болта» — серым', () => {
    const theirBait = hands.bait({ playing: 'B', cardsA: 100 });
    const c = content(finished([theirBait, theirBait, theirBait], { rules: rulesWith({ target: 1001 }), start: { A: 600, B: 600 } }));
    expect(c.teams[1]!.achievements).toEqual([
      expect.objectContaining({ title: 'Два болта подряд', icon: 'twoBolts', soft: true }),
      expect.objectContaining({ title: 'Три болта', icon: 'bolt', soft: true }),
    ]);
  });

  it('по-украински', () => {
    setLang('uk');
    const c = content(finished(won));
    expect(c.title).toBe('Партію завершено');
    // Названия пар — как записаны в партии.
    expect(c.status).toBe('Перемога «Мы»');
    expect(content(realistic).teams[1]!.marks.find((m) => m.kind === 'bait')!.label).toBe('Бейти');
    expect(strings(model(finished(won)))).toContain('Графік партії');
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
          expect(item.x).toBeGreaterThanOrEqual(0);
          expect(item.x + item.size).toBeLessThanOrEqual(m.width);
          expect(item.y + item.size).toBeLessThan(m.height);
        } else if (item.kind === 'polyline') {
          for (const [x, y] of item.points) {
            expect(x).toBeGreaterThanOrEqual(0);
            expect(x).toBeLessThanOrEqual(m.width);
            expect(y).toBeLessThan(m.height);
          }
        }
      }
      const columns = m.items.filter((i): i is RectItem => i.kind === 'rect' && i.radius === 36 && i.w < m.width / 2);
      expect(columns.map((c) => c.h)).toEqual([columns[0]!.h, columns[0]!.h]);
      expect(columns[1]!.x).toBeGreaterThan(columns[0]!.x + columns[0]!.w);
    }
  });

  it('победитель — типографикой: в венке имя и очки зелёным, под венком — очки и имя проигравших', () => {
    const m = model(finished(won));
    expect(find(m, '«Мы»').size).toBeGreaterThanOrEqual(70);
    expect(find(m, '324').color).toBe('success');
    expect(find(m, '324').size).toBeGreaterThanOrEqual(80);
    expect(find(m, '0').color).toBe('text');
    expect(find(m, 'Вы').y).toBeGreaterThan(find(m, '0').y);
    expect(texts(m).filter((t) => t.text === 'Мы').some((t) => t.color === 'success')).toBe(true);
  });

  it('пометки — цветами записки из токенов темы: мягкая подложка, цветной значок', () => {
    const m = model(realistic, [realistic], 'line');
    const fills = new Set(m.items.flatMap((i) => (i.kind === 'rect' && i.fill ? [i.fill] : [])));
    expect([...fills]).toEqual(expect.arrayContaining(['track', 'dangerSoft', 'success', 'surface']));
    const terz = svgs(m).find((s) => s.svg === ICONS.line.terz)!;
    expect(terz.color).toBe('text');
    const bait = svgs(m).find((s) => s.svg === ICONS.line.bait)!;
    expect(bait.color).toBe('danger');
  });

  it('график партии внизу, под статистикой: линии пар (победители зелёным), цель пунктиром, события значками', () => {
    const m = model(realistic, [realistic], 'line');
    const title = find(m, 'График партии');
    expect(title.y).toBeGreaterThan(find(m, 'Статистика').y);
    expect(title.y).toBeLessThan(find(m, 'Klabor').y);
    const [first, second] = polylines(m);
    // Главная линия рисуется последней — поверх.
    expect([first!.color, second!.color]).toEqual(['hint', 'success']);
    expect(second!.width).toBeGreaterThan(first!.width);
    expect(second!.points).toHaveLength(10);
    // Цель партии — пунктиром, подписана.
    expect(lines(m).filter((l) => l.dash)).toHaveLength(1);
    expect(strings(m)).toContain('1001');
    // Значков событий на графике нет — только полоски.
    const below = (s: SvgItem) => s.y > title.y;
    expect(svgs(m).filter(below)).toEqual([]);
    expect(m.items.filter((i): i is CircleItem => i.kind === 'circle' && i.fill === 'surface')).toHaveLength(0);
    expect(strings(m)).toEqual(expect.arrayContaining(['бэйт', 'лыжа', 'штраф', 'висяк', '1019', '127']));
  });

  it('события — мягкими полосками на всю высоту графика под линиями; кант — цветом пары; легенда — образцы полосок', () => {
    const m = model(realistic, [realistic], 'line');
    const title = find(m, 'График партии');
    const translucent = m.items.filter((i): i is RectItem => i.kind === 'rect' && i.alpha !== undefined && i.y > title.y);
    const legendY = find(m, 'бэйт').y;
    const bands = translucent.filter((r) => r.y < legendY - 40);
    const keys = translucent.filter((r) => r.y >= legendY - 40);
    // 7 частей: 3 бэйта, висяк, лыжа, ручной штраф, штраф за 3-й бэйт.
    expect(bands.map((b) => b.fill)).toEqual(['danger', 'warning', 'accent', 'danger', 'danger', 'danger', 'danger']);
    for (const b of translucent) expect(b.alpha).toBeLessThanOrEqual(0.3);
    // Все — одной высоты (вся область), под линиями.
    expect(new Set(bands.map((b) => b.h)).size).toBe(1);
    expect(new Set(bands.map((b) => b.y)).size).toBe(1);
    const firstLine = m.items.findIndex((i) => i.kind === 'polyline');
    for (const b of bands) expect(m.items.indexOf(b)).toBeLessThan(firstLine);
    // 3-й бэйт «Вы» (8-я сдача): бэйт и штраф — две половины одной колонки, штраф гуще.
    const [bait8, penalty8] = bands.slice(5);
    expect(penalty8!.x).toBeCloseTo(bait8!.x + bait8!.w);
    expect(penalty8!.w).toBeCloseTo(bait8!.w);
    expect(penalty8!.alpha).toBeGreaterThan(bait8!.alpha!);
    expect(bands[0]!.w).toBeCloseTo(bait8!.w * 2);
    // Кант у верхнего края полоски — цветом линии пары («Вы» — приглушённо, «Мы» — зелёным).
    const caps = m.items.filter((i): i is RectItem => i.kind === 'rect' && i.alpha === undefined && i.y === bands[0]!.y && i.h < 10);
    expect(caps.map((c) => c.fill)).toEqual(['hint', 'success', 'hint', 'success', 'hint', 'hint', 'hint']);
    // Легенда — образцы тех же цветов в порядке: бэйт, лыжа, штраф, висяк.
    expect(keys.map((k) => [k.fill, k.alpha])).toEqual([
      ['danger', bands[0]!.alpha],
      ['accent', bands[2]!.alpha],
      ['danger', penalty8!.alpha],
      ['warning', bands[1]!.alpha],
    ]);
  });

  it('спокойная партия — на графике ни полосок, ни легенды событий', () => {
    const m = model(finished(won));
    expect(m.items.filter((i) => i.kind === 'rect' && i.alpha !== undefined)).toEqual([]);
    expect(strings(m)).not.toContain('бэйт');
  });

  it('расчёт и серия добавляют высоту, сдачи — нет', () => {
    const plain = layoutEndImage(content(finished(won)));
    const staked = layoutEndImage(content(finished(won, { stake: stakeWith() })));
    expect(staked.height).toBeGreaterThan(plain.height);
    // Строк сдач на картинке итогов нет: ни прибавок, ни промежуточных счетов.
    const m90 = hands.made({ cardsA: 90 });
    const four = strings(model(finished([m90, m90, m90, big])));
    expect(four.filter((t) => /^\+\d+$/.test(t) || t === '90' || t === '180')).toEqual([]);
  });
});
