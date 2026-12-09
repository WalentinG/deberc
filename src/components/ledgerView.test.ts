import { describe, expect, it } from 'vitest';
import { MARK_STYLES, type MarkStyle } from './marks/icons';
import {
  DEFAULT_LEDGER_FONT,
  DEFAULT_LEDGER_FORMAT,
  LEDGER_FONTS,
  LEDGER_FORMATS,
  PAPER_FONT,
  resolveLedgerView,
  type LedgerFontId,
} from './ledgerView';

// Матрица «формат × значки × шрифт» — источник тех же списков, что и в настройках:
// новый формат/набор значков/шрифт попадает сюда автоматически.
const FORMATS = LEDGER_FORMATS.map((f) => f.id);
const MARKS = MARK_STYLES.map((m) => m.id);
const FONTS = LEDGER_FONTS.map((f) => f.id);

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

  it('порядок сдач и «кто сдавал»: умолчания (новые сверху, без пометки) и все сочетания с любым форматом', () => {
    expect(resolveLedgerView({})).toMatchObject({ newestFirst: true, showDealer: false });
    for (const ledgerFormat of FORMATS) {
      for (const markStyle of MARKS) {
        for (const newestFirst of [undefined, true, false]) {
          for (const showDealer of [undefined, true, false]) {
            const view = resolveLedgerView({ ledgerFormat, markStyle, newestFirst, showDealer });
            const name = `${ledgerFormat} × ${markStyle} × ${newestFirst} × ${showDealer}`;
            expect(view.newestFirst, name).toBe(newestFirst ?? true);
            expect(view.showDealer, name).toBe(showDealer ?? false);
            // Эти настройки не зависят от формата и ничего в нём не меняют.
            expect(view.format, name).toBe(ledgerFormat);
          }
        }
      }
    }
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
    for (const list of [LEDGER_FORMATS, LEDGER_FONTS, MARK_STYLES]) {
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
    expect(LEDGER_FORMATS[0]!.id).toBe(DEFAULT_LEDGER_FORMAT);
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
