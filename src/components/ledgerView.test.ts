import { describe, expect, it } from 'vitest';
import { MARK_STYLES, type MarkStyle } from './marks/icons';
import {
  DEALER_STYLES,
  DEFAULT_LEDGER_FONT,
  ledgerFontFamily,
  DEFAULT_LEDGER_FORMAT,
  LEDGER_ALIGNS,
  LEDGER_FONTS,
  LEDGER_FORMATS,
  PAPER_FONT,
  resolveLedgerView,
  type DealerStyle,
  type LedgerFontId,
} from './ledgerView';

// Матрица «формат × значки × шрифт» — источник тех же списков, что и в настройках:
// новый формат/набор значков/шрифт попадает сюда автоматически.
const FORMATS = LEDGER_FORMATS.map((f) => f.id);
const MARKS = MARK_STYLES.map((m) => m.id);
const FONTS = LEDGER_FONTS.map((f) => f.id);
const DEALERS = DEALER_STYLES.map((d) => d.id);
const ALIGNS = LEDGER_ALIGNS.map((a) => a.id);

describe('resolveLedgerView: формат × значки × шрифт', () => {
  it(`все ${FORMATS.length * MARKS.length * FONTS.length} сочетаний`, () => {
    for (const ledgerFormat of FORMATS) {
      const paper = LEDGER_FORMATS.find((f) => f.id === ledgerFormat)!.paper === true;
      for (const markStyle of MARKS) {
        for (const ledgerFont of FONTS) {
          const view = resolveLedgerView({ ledgerFormat, markStyle, ledgerFont });
          const name = `${ledgerFormat} × ${markStyle} × ${ledgerFont}`;
          expect(view.format, name).toBe(ledgerFormat);
          expect(view.paper, name).toBe(paper);
          // Бумажные форматы: пометки словами, шрифт рукописный — что бы ни было в настройках.
          expect(view.markStyle, name).toBe(paper ? 'words' : markStyle);
          expect(view.font.id, name).toBe(paper ? PAPER_FONT : ledgerFont);
        }
      }
    }
  });

  it('порядок сдач × «кто сдавал» × расположение цифр: умолчания и все сочетания с любым форматом и значками', () => {
    // С 0.15.1 новые сдачи по умолчанию снизу.
    expect(resolveLedgerView({})).toMatchObject({ newestFirst: false, dealerStyle: 'off', align: 'left' });
    for (const ledgerFormat of FORMATS) {
      for (const markStyle of MARKS) {
        for (const newestFirst of [undefined, true, false]) {
          for (const dealerStyle of [undefined, ...DEALERS]) {
            for (const ledgerAlign of [undefined, ...ALIGNS]) {
              const view = resolveLedgerView({ ledgerFormat, markStyle, newestFirst, dealerStyle, ledgerAlign });
              const name = `${ledgerFormat} × ${markStyle} × ${newestFirst} × ${dealerStyle} × ${ledgerAlign}`;
              expect(view.newestFirst, name).toBe(newestFirst ?? false);
              expect(view.dealerStyle, name).toBe(dealerStyle ?? 'off');
              expect(view.align, name).toBe(ledgerAlign ?? 'left');
              // Эти настройки не зависят от формата и ничего в нём не меняют.
              expect(view.format, name).toBe(ledgerFormat);
              expect(view.markStyle, name).toBe(view.paper ? 'words' : markStyle);
            }
          }
        }
      }
    }
  });

  it.each([
    // Старый тумблер showDealer (до 0.14) и новый dealerStyle: новый сильнее.
    { showDealer: undefined, dealerStyle: undefined, expected: 'off' },
    { showDealer: false, dealerStyle: undefined, expected: 'off' },
    { showDealer: true, dealerStyle: undefined, expected: 'icon' },
    { showDealer: true, dealerStyle: 'off', expected: 'off' },
    { showDealer: true, dealerStyle: 'tint', expected: 'tint' },
    { showDealer: false, dealerStyle: 'arrow', expected: 'arrow' },
    { showDealer: true, dealerStyle: 'что-то новое', expected: 'icon' },
    { showDealer: false, dealerStyle: 'что-то новое', expected: 'off' },
  ])('кто сдавал: showDealer=$showDealer, dealerStyle=$dealerStyle → $expected', ({ showDealer, dealerStyle, expected }) => {
    expect(resolveLedgerView({ showDealer, dealerStyle: dealerStyle as DealerStyle | undefined }).dealerStyle).toBe(expected);
  });

  it('неизвестное расположение цифр → слева', () => {
    expect(resolveLedgerView({ ledgerAlign: 'diagonal' as never }).align).toBe('left');
  });

  it('бумажные форматы — ровно «Как на бумаге» и «Символами»', () => {
    expect(LEDGER_FORMATS.filter((f) => f.paper).map((f) => f.id)).toEqual(['paper', 'symbols']);
  });

  it('пустые настройки (старые сохранения) — значения по умолчанию', () => {
    const view = resolveLedgerView({});
    expect(view.format).toBe(DEFAULT_LEDGER_FORMAT);
    expect(view.markStyle).toBe('playful');
    expect(view.font.id).toBe(DEFAULT_LEDGER_FONT);
    expect(view.paper).toBe(false);
  });

  it.each(['inline', 'table', '', 'PAPER'])('неизвестный формат «%s» (старое значение) → формат по умолчанию', (ledgerFormat) => {
    const view = resolveLedgerView({ ledgerFormat, markStyle: 'line', ledgerFont: 'mono' });
    expect(view.format).toBe(DEFAULT_LEDGER_FORMAT);
    expect(view.paper).toBe(false);
    // Остальные настройки при этом сохраняются.
    expect(view.markStyle).toBe('line');
    expect(view.font.id).toBe('mono');
  });

  it('неизвестный шрифт → системный', () => {
    expect(resolveLedgerView({ ledgerFont: 'comic' as LedgerFontId }).font.id).toBe('system');
  });

  it('значки не заданы → по умолчанию, в бумажном формате — словами', () => {
    for (const ledgerFormat of FORMATS) {
      const view = resolveLedgerView({ ledgerFormat });
      expect(view.markStyle).toBe<MarkStyle>(view.paper ? 'words' : 'playful');
    }
  });
});

describe('списки настроек вида записки', () => {
  it('идентификаторы не повторяются, у каждого варианта есть название и описание', () => {
    expect(new Set(ALIGNS).size).toBe(LEDGER_ALIGNS.length);
    expect(ALIGNS[0]).toBe('left');
    expect(DEALERS[0]).toBe('off');
    for (const list of [LEDGER_FORMATS, LEDGER_FONTS, MARK_STYLES, DEALER_STYLES]) {
      expect(new Set(list.map((x) => x.id)).size).toBe(list.length);
      for (const item of list) {
        expect(item.title).toBeTruthy();
        expect(item.description).toBeTruthy();
      }
    }
  });

  it('значения по умолчанию есть в списках', () => {
    expect(FORMATS).toContain(DEFAULT_LEDGER_FORMAT);
    expect(FONTS).toContain(DEFAULT_LEDGER_FONT);
    expect(FONTS).toContain(PAPER_FONT);
    expect(resolveLedgerView({}).format).toBe(DEFAULT_LEDGER_FORMAT);
  });

  it('у каждого шрифта есть группа, шрифты одной группы стоят подряд', () => {
    const groups = LEDGER_FONTS.map((f) => f.group);
    expect(groups.every(Boolean)).toBe(true);
    const runs = groups.filter((g, i) => g !== groups[i - 1]);
    expect(new Set(runs).size).toBe(runs.length);
    expect(FONTS).toContain('oswald');
    expect(FONTS).not.toContain('inter');
  });

  it('системный шрифт ничего не грузит, остальные — из Google Fonts', () => {
    for (const f of LEDGER_FONTS) {
      expect(f.family).toBeTruthy();
      if (f.id === 'system') expect(f.google).toBeNull();
      else expect(f.google).toMatch(/^[A-Za-z+]+(:wght@[\d;]+)?$/);
    }
  });
});

describe('какие пометки показывать (hiddenMarks)', () => {
  it('по умолчанию ничего не скрыто; мусор и неизвестные пометки отбрасываются, бэйт скрыть нельзя', () => {
    expect(resolveLedgerView({}).hiddenMarks).toEqual([]);
    expect(resolveLedgerView({ hiddenMarks: ['bella', 'bait' as never, 'oops' as never, 'terz'] }).hiddenMarks).toEqual(['terz', 'bella']);
    expect(resolveLedgerView({ hiddenMarks: 'bella' as never }).hiddenMarks).toEqual([]);
  });

  it('в бумажном формате настройка не действует', () => {
    expect(resolveLedgerView({ ledgerFormat: 'paper', hiddenMarks: ['bella'] }).hiddenMarks).toEqual([]);
  });
});

describe('ledgerFontFamily: шрифт цифр темы', () => {
  const theme = "'Theme Num', monospace";
  it('у темы со своим шрифтом цифр он действует, пока в «Шрифте» — «Системный»', () => {
    expect(ledgerFontFamily(resolveLedgerView({}), theme)).toBe(theme);
    expect(ledgerFontFamily(resolveLedgerView({ ledgerFont: 'system' }), theme)).toBe(theme);
  });
  it('выбранный шрифт и рукописный бумажных форматов важнее темы; без шрифта темы — как раньше', () => {
    expect(ledgerFontFamily(resolveLedgerView({ ledgerFont: 'rubik' }), theme)).toContain('Rubik');
    expect(ledgerFontFamily(resolveLedgerView({ ledgerFormat: 'paper' }), theme)).toContain('Caveat');
    expect(ledgerFontFamily(resolveLedgerView({}))).toBe(resolveLedgerView({}).font.family);
  });
});
