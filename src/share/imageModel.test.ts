import { describe, expect, it } from 'vitest';
import type { HandInput } from '../domain/types';
import { setLang } from '../i18n';
import { hands, match, rulesWith, stakeWith } from '../test/builders';
import {
  IMAGE_MAX_HANDS,
  IMAGE_WIDTH,
  layoutShareImage,
  matchImageModel,
  shareImageContent,
  type ShareImageModel,
  type TextItem,
} from './imageModel';

// «Записка картинкой»: партия → что написано на картинке (shareImageContent) и где это стоит (layoutShareImage).
// Сам canvas здесь не нужен.

const texts = (model: ShareImageModel) => model.items.filter((i): i is TextItem => i.kind === 'text');
const strings = (model: ShareImageModel) => texts(model).map((i) => i.text);
const find = (model: ShareImageModel, text: string) => texts(model).find((i) => i.text === text)!;

const won: Partial<HandInput>[] = [hands.made({ cardsA: 162 }), hands.made({ cardsA: 162 })];
const finished = (list: Partial<HandInput>[], over: Parameters<typeof match>[1] = {}) => match(list, { finishedAt: 60_000, ...over });

describe('что написано на картинке', () => {
  it('законченная партия: пары, счёт, победитель, «до 301 · Клабор», бэйты, подпись', () => {
    const c = shareImageContent(finished(won, { rules: rulesWith({ target: 301 }) }));
    expect(c.names).toEqual({ A: 'Мы', B: 'Вы' });
    expect(c.totals).toEqual({ A: 324, B: 0 });
    expect(c.winner).toBe('A');
    expect(c.status).toBe('Победа «Мы»');
    expect(c.meta).toBe('до 301 · Клабор · 2 сдачи');
    expect(c.baits).toEqual({ A: '0 бэйтов', B: '0 бэйтов' });
    expect(c.settlement).toBeNull();
    expect(c.hanging).toBeNull();
    expect(c.signature).toBe('Deberts Notes');
  });

  it('сдачи: нарастающий счёт, прибавка со знаком, пометки и цвет игравших', () => {
    const c = shareImageContent(match([hands.made(), hands.bait(), hands.hanging(), hands.ski(), hands.penalty()]));
    expect(c.hands.map((h) => [h.no, h.totals.A, h.totals.B, h.delta.A, h.delta.B, h.note])).toEqual([
      [1, 100, 62, '+100', '+62', ''],
      [2, 100, 224, '0', '+162', 'Б1 Мы'],
      [3, 100, 305, '0', '+81', 'висяк Мы'],
      [4, 343, 205, '+243', '−100', 'лыжа Вы'],
      [5, 243, 205, '−100', '0', 'штраф Мы −100 · пересдача'],
    ]);
    expect(c.hands.map((h) => h.tone.A)).toEqual(['made', 'bait', 'hanging', 'made', null]);
    expect(c.hands.every((h) => h.tone.B === null)).toBe(true);
    expect(c.baits.A).toBe('1 бэйт');
    expect(c.more).toBeNull();
  });

  it('длинная партия: только последние 15 сдач, остальные — «… ещё N»', () => {
    const c = shareImageContent(match(Array.from({ length: 22 }, () => hands.made({ cardsA: 82 })), { rules: rulesWith({ target: 5001 }) }));
    expect(c.hands).toHaveLength(IMAGE_MAX_HANDS);
    expect(c.hands[0]!.no).toBe(8);
    expect(c.hands[14]!.no).toBe(22);
    expect(c.more).toBe('… ещё 7');
    // Прибавка первой показанной сдачи считается от скрытой предыдущей.
    expect(c.hands[0]!.delta).toEqual({ A: '+82', B: '+80' });
    expect(c.meta).toBe('до 5001 · Клабор · 22 сдачи');
  });

  it('ровно 15 сдач помещаются целиком', () => {
    const c = shareImageContent(match(Array.from({ length: 15 }, () => hands.made({ cardsA: 82 })), { rules: rulesWith({ target: 5001 }) }));
    expect(c.hands).toHaveLength(15);
    expect(c.more).toBeNull();
  });

  it('незаконченная партия: текущий счёт, «Партия идёт», без победителя и ачивок', () => {
    const c = shareImageContent(match([hands.made(), hands.bait()]));
    expect(c.status).toBe('Партия идёт');
    expect(c.winner).toBeNull();
    expect(c.totals).toEqual({ A: 100, B: 224 });
    expect(c.achievements).toEqual([]);
  });

  it('победитель есть, но партию ещё не завершили — кубка пока нет', () => {
    const c = shareImageContent(match(won, { rules: rulesWith({ target: 301 }) }));
    expect(c.winner).toBeNull();
    expect(c.status).toBe('Партия идёт');
  });

  it('завершили без победителя: «Партия завершена», никто не выделен', () => {
    const c = shareImageContent(finished([hands.made()]));
    expect(c.status).toBe('Партия завершена');
    expect(c.winner).toBeNull();
    expect(c.achievements).toEqual([]);
  });

  it('висяк: строка «висяк Мы 81»', () => {
    expect(shareImageContent(match([hands.hanging()])).hanging).toBe('висяк Мы 81');
  });

  it('с расчётом: кто кому сколько и по сколько с игрока', () => {
    const c = shareImageContent(finished(won, { rules: rulesWith({ target: 301 }), stake: stakeWith() }));
    expect(c.settlement).toBe('расчёт: Вы → Мы: 64 грн (по 32 грн с игрока)');
  });

  it('с расчётом, но победителя ещё нет — условия игры', () => {
    expect(shareImageContent(match([hands.made()], { stake: stakeWith() })).settlement).toBe('расчёт: 1 грн за 10 очков · марс ×2');
    expect(shareImageContent(finished([hands.made()], { stake: stakeWith() })).settlement).toBe('расчёт: 1 грн за 10 очков · марс ×2');
  });

  it('ачивки: по строке на пару, победители первыми', () => {
    // «Вы» победили всухую за две сдачи, обе — лыжа у «Мы».
    const skiA = () => hands.ski({ playing: 'B', ski: 'A' });
    const c = shareImageContent(finished([skiA(), skiA()], { rules: rulesWith({ target: 301 }) }));
    expect(c.winner).toBe('B');
    expect(c.achievements).toEqual([{ team: 'Вы', titles: ['Всухую', 'Быстрая партия', 'Инструктор по лыжам'] }]);
  });

  it('начальный счёт: строка «начало», пока все сдачи помещаются', () => {
    const start = { A: 300, B: 120 };
    expect(shareImageContent(match([hands.made()], { start })).start).toBe('начало 300 : 120');
    expect(shareImageContent(match([hands.made()], { start })).hands[0]!.delta).toEqual({ A: '+100', B: '+62' });
    const many = match(Array.from({ length: 16 }, () => hands.made({ cardsA: 82 })), { start, rules: rulesWith({ target: 5001 }) });
    expect(shareImageContent(many).start).toBeNull();
    expect(shareImageContent(match([], { start })).start).toBeNull();
  });

  it('по-украински — без русских строк', () => {
    setLang('uk');
    const m = finished([...won, hands.bait()], { rules: rulesWith({ target: 301 }), stake: stakeWith(), teams: { A: { name: 'Одеса', players: ['', ''] }, B: { name: 'Київ', players: ['', ''] } } });
    const all = strings(matchImageModel(m)).join('\n');
    expect(all).toContain('Перемога «Одеса»');
    expect(all).toContain('розрахунок: Київ → Одеса');
    expect(all).not.toMatch(/[ыэъёЫЭЪЁ]/);
  });
});

describe('где что стоит', () => {
  const long = finished(
    [...Array.from({ length: 20 }, () => hands.made({ cardsA: 82 })), hands.bait(), hands.ski(), hands.made({ cardsA: 162 })],
    { stake: stakeWith(), rules: rulesWith({ target: 1001 }) },
  );

  it('ширина 1080; всё содержимое внутри картинки; подложки раньше текста', () => {
    for (const m of [match(), match([hands.made()]), long]) {
      const model = matchImageModel(m);
      expect(model.width).toBe(IMAGE_WIDTH);
      expect(model.background).toBe('bg');
      for (const item of model.items) {
        if (item.kind === 'text') {
          expect(item.y).toBeLessThan(model.height);
          expect(item.y - item.size).toBeGreaterThan(0);
          expect(item.maxWidth).toBeGreaterThan(0);
          const leftEdge = item.align === 'left' ? item.x : item.align === 'right' ? item.x - item.maxWidth : item.x - item.maxWidth / 2;
          expect(leftEdge).toBeGreaterThanOrEqual(0);
          expect(leftEdge + item.maxWidth).toBeLessThanOrEqual(model.width);
        } else if (item.kind === 'rect') {
          expect(item.x + item.w).toBeLessThanOrEqual(model.width);
          expect(item.y + item.h).toBeLessThan(model.height);
        }
      }
      expect(model.items[0]!.kind).toBe('rect');
    }
  });

  it('на картинке есть всё: счёт, победа, расчёт, ачивки, сдачи, «… ещё», подпись', () => {
    const model = matchImageModel(long);
    const all = strings(model);
    const c = shareImageContent(long);
    for (const s of ['Мы', 'Вы', String(c.totals.A), String(c.totals.B), 'Победа «Мы»', c.meta, c.settlement!, '… ещё 8', 'Ачивки', 'Deberts Notes']) {
      expect(all).toContain(s);
    }
    expect(all.some((s) => s.startsWith('Мы: '))).toBe(true);
    expect(model.alt).toBe(`Мы ${c.totals.A} : ${c.totals.B} Вы. Победа «Мы»`);
  });

  it('кубок — над победившей парой; счёт победителей зелёный; без победителя кубка нет', () => {
    const model = matchImageModel(finished(won, { rules: rulesWith({ target: 301 }) }));
    const trophy = model.items.find((i) => i.kind === 'icon')!;
    const name = find(model, 'Мы');
    expect(trophy.kind === 'icon' && trophy.x + trophy.size / 2).toBe(name.x);
    expect(trophy.y).toBeLessThan(name.y);
    expect(find(model, '324').color).toBe('success');
    expect(find(model, '324').size).toBeGreaterThan(100);
    expect(matchImageModel(match([hands.made()])).items.some((i) => i.kind === 'icon')).toBe(false);
  });

  it('цвет счёта игравших в строке сдачи — как в записке', () => {
    const model = matchImageModel(match([hands.made({ cardsA: 101 }), hands.bait({ cardsA: 51 }), hands.hanging()]));
    // Нарастающий счёт «Мы»: 101 → 101 → 101; берём по строкам (сверху вниз).
    const rows = texts(model).filter((i) => i.text === '101' && i.size < 100).sort((a, b) => a.y - b.y);
    expect(rows.map((i) => i.color)).toEqual(['success', 'danger', 'warning']);
  });

  it('чем больше сдач, тем выше картинка — но не выше, чем на 15 сдач', () => {
    const tall = (n: number) =>
      layoutShareImage(shareImageContent(match(Array.from({ length: n }, () => hands.made({ cardsA: 82 })), { rules: rulesWith({ target: 9001 }) }))).height;
    expect(tall(0)).toBeLessThan(tall(1));
    expect(tall(1)).toBeLessThan(tall(15));
    // 16-я сдача добавляет только строку «… ещё 1», дальше высота не растёт.
    expect(tall(16)).toBeGreaterThan(tall(15));
    expect(tall(40)).toBe(tall(16));
  });

  it('пустая партия: счёт 0 : 0 и подпись, без таблицы сдач', () => {
    const model = matchImageModel(match());
    expect(strings(model)).toEqual(['до 1001 · Клабор · 0 сдач', 'Мы', 'Вы', '0', '0', ':', '0 бэйтов', '0 бэйтов', 'Партия идёт', 'Deberts Notes']);
    expect(model.items.filter((i) => i.kind === 'rect')).toHaveLength(1);
  });
});
