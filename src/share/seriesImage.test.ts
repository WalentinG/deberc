import { afterEach, describe, expect, it } from 'vitest';
import { seriesSummary } from '../domain/series';
import type { HandInput, Match } from '../domain/types';
import { setLang } from '../i18n';
import { hands, match, rulesWith, stakeByMatch } from '../test/builders';
import type { ShareImageModel, TextItem } from './imageModel';
import { layoutSeriesImage, SERIES_IMAGE_MAX_MATCHES, seriesImageContent, seriesImageModel } from './seriesImage';

// «Поделиться» на экране серии: серия → что написано на картинке и где это стоит. Canvas не нужен.

const big = hands.made({ cardsA: 162 });
const theirs = hands.made({ playing: 'B', cardsA: 0 });
const NOW = 1_000_000_000;
let seq = 0;
/** Партия серии «s» до 301: победа «Мы» (A), «Вы» (B) или идёт (null); price — цена партии. */
function game(winner: 'A' | 'B' | null, price?: number, currency = 'грн', names: [string, string] = ['Мы', 'Вы']): Match {
  const hs: Partial<HandInput>[] = winner === 'A' ? [big, big] : winner === 'B' ? [theirs, theirs] : [big];
  const at = NOW - 1_000_000 + ++seq * 1000;
  return match(hs, {
    id: `g${seq}`,
    createdAt: at,
    finishedAt: winner ? at + 1 : null,
    rules: rulesWith({ target: 301 }),
    teams: { A: { name: names[0], players: ['', ''] }, B: { name: names[1], players: ['', ''] } },
    seriesId: 's',
    stake: price === undefined ? undefined : stakeByMatch({ matchAmount: price, mars: 'none', currency }),
  });
}
const series = (games: Match[], now = NOW) => seriesSummary(games, 's', now)!;
const texts = (m: ShareImageModel) => m.items.filter((i): i is TextItem => i.kind === 'text').map((i) => i.text);

afterEach(() => setLang('ru'));

describe('что написано на картинке серии', () => {
  it('счёт по партиям, лидер, общий расчёт со взаимозачётом, партии строками', () => {
    const c = seriesImageContent(series([game('A', 100), game('B', 60), game('A', 100), game(null, 100)]));
    expect(c.names).toEqual(['Мы', 'Вы']);
    expect(c.wins).toEqual([2, 1]);
    expect(c.leader).toBe(0);
    expect(c.meta).toBe('Серия · 4 партии · идёт');
    expect(c.totals).toEqual(['общий расчёт: Вы → Мы: 140 грн (по 70 грн с игрока)']);
    expect(c.rows.map((r) => [r.no, r.totals, r.note])).toEqual([
      [1, [324, 0], 'победа Мы · 100 грн'],
      [2, [0, 324], 'победа Вы · 60 грн'],
      [3, [324, 0], 'победа Мы · 100 грн'],
      [4, [162, 0], 'идёт'],
    ]);
    expect(c.more).toBeNull();
  });

  it('без расчёта — строк расчёта нет; поровну — лидера нет; разные валюты — по строке', () => {
    const plain = seriesImageContent(series([game('A'), game('B')]));
    expect(plain.totals).toEqual([]);
    expect(plain.leader).toBeNull();
    expect(plain.rows.map((r) => r.note)).toEqual(['победа Мы', 'победа Вы']);
    expect(seriesImageContent(series([game('A', 100), game('B', 5, '$'), game('B', 100)])).totals).toEqual([
      'общий расчёт: Мы — Вы: в расчёте (грн)',
      'общий расчёт: Мы → Вы: 5 $ (по 2,5 $ с игрока)',
    ]);
  });

  it('пары сели на другие стороны — счёт партии всё равно в парах серии', () => {
    const c = seriesImageContent(series([game('A'), game('A', undefined, 'грн', ['Вы', 'Мы'])]));
    expect(c.wins).toEqual([1, 1]);
    expect(c.rows.map((r) => r.totals)).toEqual([[0, 324], [324, 0]]);
  });

  it('серия закончена (12 часов без партий) — «закончена»', () => {
    expect(seriesImageContent(series([game('A'), game('B')], NOW + 13 * 60 * 60 * 1000)).meta).toBe('Серия · 2 партии · закончена');
  });

  it('длинная серия: последние партии и «… ещё N»', () => {
    const many = Array.from({ length: SERIES_IMAGE_MAX_MATCHES + 3 }, () => game('A'));
    const c = seriesImageContent(series(many));
    expect(c.rows).toHaveLength(SERIES_IMAGE_MAX_MATCHES);
    expect(c.rows[0]!.no).toBe(4);
    expect(c.more).toBe('… ещё 3');
  });

  it('по-украински', () => {
    setLang('uk');
    const c = seriesImageContent(series([game('A', 100), game(null)]));
    expect(c.meta).toBe('Серія · 2 партії · триває');
    expect(c.totals).toEqual(['загальний розрахунок: Вы → Мы: 100 грн (по 50 грн з гравця)']);
    expect(c.rows.map((r) => r.note)).toEqual(['перемога Мы · 100 грн', 'триває']);
  });
});

describe('раскладка картинки серии', () => {
  it('всё нужное нарисовано, внутри ширины и высоты; alt — счёт и расчёт словами', () => {
    const model = seriesImageModel(series([game('A', 100), game('B', 60)]));
    expect(texts(model)).toEqual(expect.arrayContaining(['Мы', 'Вы', '1', ':', 'общий расчёт: Вы → Мы: 40 грн (по 20 грн с игрока)', 'победа Вы · 60 грн', 'Deberts Notes']));
    for (const item of model.items) {
      if (item.kind === 'text') {
        expect(item.y).toBeLessThanOrEqual(model.height);
        expect(item.x).toBeGreaterThanOrEqual(0);
        expect(item.x).toBeLessThanOrEqual(model.width);
      }
    }
    expect(model.alt).toBe('Серия: Мы 1 : 1 Вы. общий расчёт: Вы → Мы: 40 грн (по 20 грн с игрока)');
    expect(model.items.some((i) => i.kind === 'icon')).toBe(false);
  });

  it('у лидера по партиям — кубок и зелёный счёт; длиннее серия — выше картинка', () => {
    const two = layoutSeriesImage(seriesImageContent(series([game('A'), game('A')])));
    expect(two.items.filter((i) => i.kind === 'icon')).toHaveLength(1);
    expect(two.items.find((i): i is TextItem => i.kind === 'text' && i.text === '2' && i.size === 156)!.color).toBe('success');
    const four = seriesImageModel(series([game('A'), game('A'), game('B'), game('B')]));
    expect(four.height).toBeGreaterThan(two.height - 80);
  });
});
