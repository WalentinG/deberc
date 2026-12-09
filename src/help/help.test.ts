import { describe, expect, it } from 'vitest';
import type { Localized } from '../i18n';
import { RULE_PRESETS } from '../domain/rules';
import { BASE_GAME_POINTS, BELLA_POINTS, COMBINATION_POINTS } from '../domain/types';
import { HOUSE_RULES_NOTE, HOW_TO, RULES_REFERENCE } from './content';
import { DISPUTES } from './disputes';

// Справочные тексты: у каждого есть русский и украинский вариант, а числа сходятся с тем, как считает приложение.

/** Буквы, которых нет в украинском алфавите, и украинские, которых нет в русском. */
const RUSSIAN_ONLY = /[ыэъёЫЭЪЁ]/;
const UKRAINIAN_ONLY = /[іїєґІЇЄҐ]/;

function expectLocalized(text: Localized, where: string) {
  expect(text.ru.trim(), `${where}: нет русского текста`).not.toBe('');
  expect(text.uk.trim(), `${where}: нет украинского текста`).not.toBe('');
  expect(text.uk, `${where}: перевод совпадает с русским`).not.toBe(text.ru);
  expect(RUSSIAN_ONLY.test(text.uk), `${where}: в украинском тексте русские буквы — ${text.uk}`).toBe(false);
  expect(UKRAINIAN_ONLY.test(text.ru), `${where}: в русском тексте украинские буквы — ${text.ru}`).toBe(false);
  // Числа (очки, штрафы) в переводе те же.
  const numbers = (s: string) => (s.match(/\d+/g) ?? []).join(' ');
  expect(numbers(text.uk), `${where}: числа в переводе`).toBe(numbers(text.ru));
}

describe('помощник для спорных сдач: данные', () => {
  it('у каждого случая — вопрос, ответ и «в приложении» на двух языках', () => {
    for (const d of DISPUTES) {
      expectLocalized(d.question, `${d.id}: вопрос`);
      expectLocalized(d.answer, `${d.id}: ответ`);
      if (d.inApp) expectLocalized(d.inApp, `${d.id}: в приложении`);
    }
  });

  it('id не повторяются', () => {
    const ids = DISPUTES.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('нет досрочного закрытия «Партия!» — функцию убрали', () => {
    expect(DISPUTES.map((d) => d.id)).not.toContain('closing-wrong');
    const all = JSON.stringify([DISPUTES, HOW_TO, RULES_REFERENCE]);
    expect(all).not.toMatch(/Партия!|Партія!/);
  });

  it('есть все типичные споры', () => {
    expect(DISPUTES.map((d) => d.id)).toEqual(
      expect.arrayContaining(['equal', 'terz', 'combo-no-trick', 'bella-taken', 'renounce', 'cut', 'ski', 'third-bait']),
    );
  });

  it.each([
    ['renounce', '«Штраф»'],
    ['cut', '«Штраф»'],
    ['ski', '«Лыжа»'],
    ['combo-no-trick', '«Лыжа»'],
    ['bella-taken', '«Белла 20»'],
    ['terz', '«За слово»'],
    ['equal', '«Кто играл»'],
    ['third-bait', 'в правилах'],
  ])('%s: подсказка называет кнопку или настройку приложения — %s', (id, control) => {
    expect(DISPUTES.find((d) => d.id === id)!.inApp!.ru).toContain(control);
  });

  it('оговорка «правила везде разные» — одна на экран, а не в каждом ответе', () => {
    expectLocalized(HOUSE_RULES_NOTE, 'оговорка');
    for (const d of DISPUTES) expect(d.answer.ru).not.toContain(HOUSE_RULES_NOTE.ru);
  });
});

describe('«Как вести записку» и «Правила»: тексты', () => {
  it.each([
    ['как вести записку', HOW_TO],
    ['правила', RULES_REFERENCE],
  ])('%s: все разделы и пункты на двух языках', (name, sections) => {
    expect(sections.length).toBeGreaterThan(0);
    for (const s of sections) {
      // Заголовок вроде «Висяк» на обоих языках пишется одинаково — проверяем только, что он есть.
      expect(s.title.ru && s.title.uk, `${name}: заголовок`).toBeTruthy();
      expect(RUSSIAN_ONLY.test(s.title.uk), s.title.uk).toBe(false);
      expect(s.items.length).toBeGreaterThan(0);
      s.items.forEach((item, i) => expectLocalized(item, `${name} / ${s.title.ru} / ${i + 1}`));
    }
  });

  it('очки в справочнике — те же, что в подсчёте приложения', () => {
    const text = RULES_REFERENCE.flatMap((s) => s.items.map((i) => i.ru)).join('\n');
    expect(text).toContain(`Всего в сдаче ${BASE_GAME_POINTS} очка`);
    // Карты: 4 туза, 4 десятки, 4 короля, 4 дамы, 3 некозырных валета, козырные валет и девятка, послед.
    expect(11 * 4 + 10 * 4 + 4 * 4 + 3 * 4 + 2 * 3 + 20 + 14 + 10).toBe(BASE_GAME_POINTS);
    for (const part of ['Козырный валет — 20', 'козырная девятка — 14', 'Туз — 11', 'десятка — 10', 'король — 4', 'дама — 3', 'валет — 2', '(«послед») — 10']) {
      expect(text).toContain(part);
    }
    expect(text).toContain(`три карты подряд в одной масти — ${COMBINATION_POINTS.terz}`);
    expect(text).toContain(`четыре подряд — ${COMBINATION_POINTS.fifty}`);
    expect(text).toContain(`пять подряд — ${COMBINATION_POINTS.hundred}`);
    expect(text).toContain(`козырные король и дама — ${BELLA_POINTS}`);
    expect(text).toContain(`с терцем — ${BASE_GAME_POINTS + COMBINATION_POINTS.terz}, с полтиной — ${BASE_GAME_POINTS + COMBINATION_POINTS.fifty}`);
  });

  it('штрафы в справочнике — как в пресетах правил', () => {
    const text = RULES_REFERENCE.flatMap((s) => s.items.map((i) => i.ru)).join('\n');
    const klabor = RULE_PRESETS.find((p) => p.id === 'klabor-1001')!.rules;
    const kharkiv = RULE_PRESETS.find((p) => p.id === 'kharkiv-501')!.rules;
    expect(klabor.baitPenaltyFrom).toBe(3);
    expect(text).toContain(`за третий бэйт в партии и за каждый следующий — минус ${klabor.baitPenalty}`);
    expect(text).toContain(`минус ${klabor.skiPenalty} в клаборе, минус ${kharkiv.skiPenalty} в харьковском варианте`);
    expect(text).toContain('до 501 (маленькая) или до 1001 (большая)');
  });
});
