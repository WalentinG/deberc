// Вид записки: формат, значки, шрифт. Здесь же правило «бумажных» форматов:
// в них значки и шрифт не настраиваются (пометки словами, шрифт рукописный).

import { useEffect } from 'react';
import { DEFAULT_MARK_STYLE, type MarkStyle } from './marks/icons';

/**
 * Формат записки:
 * - stacked — прибавка мелко (+182), под ней крупно итог (по умолчанию);
 * - side    — итог крупно, рядом мелко прибавка — одна строка на сдачу;
 * - classic — крупно очки за сдачу, мелко итог «= 182»;
 * - paper   — как на бумаге: столбики итогов, старые зачёркнуты;
 * - symbols — символами: палка 20, круг 50, перечёркнутый круг 100.
 */
export type LedgerFormat = 'stacked' | 'side' | 'classic' | 'paper' | 'symbols';
export const DEFAULT_LEDGER_FORMAT: LedgerFormat = 'stacked';

export interface LedgerFormatInfo {
  id: LedgerFormat;
  title: string;
  description: string;
  /** «Бумажный» формат: значки и шрифт не настраиваются. */
  paper?: boolean;
}

export const LEDGER_FORMATS: LedgerFormatInfo[] = [
  { id: 'stacked', title: 'Прибавка над итогом', description: 'Сверху мелко «+182», под ней крупно счёт.' },
  { id: 'side', title: 'Итог и прибавка рядом', description: 'Крупно счёт, рядом мелко «+182». Одна строка на сдачу.' },
  { id: 'classic', title: 'Классика', description: 'Крупно очки за сдачу, мелко итог «= 182».' },
  {
    id: 'paper',
    title: 'Как на бумаге',
    description: 'Столбик итогов, старые зачёркнуты, последний крупно. Рукописный шрифт, пометки словами.',
    paper: true,
  },
  {
    id: 'symbols',
    title: 'Символами',
    description: 'Палка — 20, круг — 50, перечёркнутый круг — 100, остаток цифрой сверху или снизу.',
    paper: true,
  },
];

export type LedgerFontId = 'system' | 'inter' | 'manrope' | 'rubik' | 'mono' | 'neucha' | 'caveat';
export const DEFAULT_LEDGER_FONT: LedgerFontId = 'system';

export interface LedgerFont {
  id: LedgerFontId;
  title: string;
  description: string;
  /** CSS font-family. */
  family: string;
  /** Параметр Google Fonts (css2), null — системный, ничего не грузим. */
  google: string | null;
}

export const LEDGER_FONTS: LedgerFont[] = [
  {
    id: 'system',
    title: 'Системный',
    description: 'Как в Telegram: SF на iPhone, Roboto на Android.',
    family: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
    google: null,
  },
  { id: 'inter', title: 'Inter', description: 'Ровные цифры, столбики не скачут.', family: "'Inter', sans-serif", google: 'Inter:wght@400;600;700;800' },
  { id: 'manrope', title: 'Manrope', description: 'Мягкий и современный.', family: "'Manrope', sans-serif", google: 'Manrope:wght@400;600;700;800' },
  { id: 'rubik', title: 'Rubik', description: 'Округлый, дружелюбный.', family: "'Rubik', sans-serif", google: 'Rubik:wght@400;600;700;800' },
  {
    id: 'mono',
    title: 'JetBrains Mono',
    description: 'Моноширинный — как табло, всё по колонкам.',
    family: "'JetBrains Mono', monospace",
    google: 'JetBrains+Mono:wght@400;600;700;800',
  },
  { id: 'neucha', title: 'Neucha', description: 'Рукописный, как карандашом.', family: "'Neucha', cursive", google: 'Neucha' },
  { id: 'caveat', title: 'Caveat', description: 'Рукописный, пожирнее.', family: "'Caveat', cursive", google: 'Caveat:wght@500;700' },
];

/** Шрифт бумажных форматов — не меняется. */
export const PAPER_FONT: LedgerFontId = 'caveat';

export interface LedgerViewSettings {
  ledgerFormat?: LedgerFormat | string;
  markStyle?: MarkStyle;
  ledgerFont?: LedgerFontId;
}

export interface LedgerView {
  format: LedgerFormat;
  markStyle: MarkStyle;
  font: LedgerFont;
  paper: boolean;
}

/** Итоговый вид записки с учётом правил бумажных форматов и старых значений (например, «inline»). */
export function resolveLedgerView(s: LedgerViewSettings): LedgerView {
  const info = LEDGER_FORMATS.find((f) => f.id === s.ledgerFormat) ?? LEDGER_FORMATS[0]!;
  const paper = info.paper === true;
  const fontId = paper ? PAPER_FONT : (s.ledgerFont ?? DEFAULT_LEDGER_FONT);
  return {
    format: info.id,
    markStyle: paper ? 'words' : (s.markStyle ?? DEFAULT_MARK_STYLE),
    font: LEDGER_FONTS.find((f) => f.id === fontId) ?? LEDGER_FONTS[0]!,
    paper,
  };
}

/** Подгружает шрифт из Google Fonts (один раз на шрифт). */
export function useFont(font: LedgerFont): void {
  useEffect(() => loadFont(font), [font]);
}

export function loadFont(font: LedgerFont): void {
  if (!font.google) return;
  const id = `font-${font.id}`;
  if (document.getElementById(id)) return;
  const link = document.createElement('link');
  link.id = id;
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?family=${font.google}&display=swap`;
  document.head.appendChild(link);
}
