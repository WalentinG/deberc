// Вид записки: формат, значки, шрифт. Здесь же правило «бумажных» форматов:
// в них значки и шрифт не настраиваются (пометки словами, шрифт рукописный).

import { useEffect } from 'react';
import { DEFAULT_MARK_STYLE, type MarkStyle, HIDEABLE_MARKS, type HideableMark } from './marks/icons';

/**
 * Формат записки:
 * - rounds  — список по кругам: номер, кто сдавал, прибавка каждой пары (итогов нет — они в счете вверху);
 * - stacked — прибавка мелко (+182), под ней крупно итог (по умолчанию);
 * - side    — итог крупно, рядом мелко прибавка — одна строка на сдачу;
 * - classic — крупно очки за сдачу, мелко итог «= 182»;
 * - paper   — как на бумаге: столбики итогов, старые зачеркнуты;
 * - symbols — символами: палка 20, круг 50, перечеркнутый круг 100.
 */
export type LedgerFormat = 'rounds' | 'stacked' | 'side' | 'classic' | 'paper' | 'symbols';
export const DEFAULT_LEDGER_FORMAT: LedgerFormat = 'stacked';

export interface LedgerFormatInfo {
  id: LedgerFormat;
  title: string;
  description: string;
  /** «Бумажный» формат: значки и шрифт не настраиваются. */
  paper?: boolean;
  /** Свой вид, не общие строки записки («Символами» — строка знаков у пары, «По кругам» — список): «кто сдавал», расположение и значки не действуют. */
  strip?: boolean;
}

export const LEDGER_FORMATS: LedgerFormatInfo[] = [
  {
    id: 'rounds',
    title: 'По кругам',
    description: 'Список сдач по кругам: кто сдавал и сколько записала каждая пара. Итог — в счете вверху.',
    strip: true,
  },
  { id: 'stacked', title: 'Прибавка над итогом', description: 'Сверху мелко «+182», под ней крупно счет.' },
  { id: 'side', title: 'Итог и прибавка рядом', description: 'Крупно счет, рядом мелко «+182». Одна строка на сдачу.' },
  { id: 'classic', title: 'Очки за сдачу', description: 'Крупно — сколько записали за сдачу, мелко итог «= 182».' },
  {
    id: 'paper',
    title: 'Как на бумаге',
    description: 'Столбик итогов, старые зачеркнуты, последний крупно. Рукописный шрифт, пометки словами.',
    paper: true,
  },
  {
    id: 'symbols',
    title: 'Символами',
    description: 'Как на бумаге: у пары одна строка знаков. Палка — 20, пять палок коробкой — 100, круг — 50, перечеркнутый круг — 100; остаток мелкой цифрой сверху или снизу, старая зачеркнута.',
    paper: true,
    strip: true,
  },
];

/** Расположение цифр в колонках: слева (как раньше), зеркально (Мы слева, Вы справа), по центру,
 *  к центру (Мы прижаты вправо, Вы влево — цифры сходятся к линии между колонками). */
export type LedgerAlign = 'left' | 'mirror' | 'center' | 'inward';
export const LEDGER_ALIGNS: { id: LedgerAlign; title: string }[] = [
  { id: 'left', title: 'Слева' },
  { id: 'mirror', title: 'Зеркально' },
  { id: 'center', title: 'По центру' },
  { id: 'inward', title: 'К центру' },
];

/** Порядок сдач в записке (настройка newestFirst): новые снизу, как на бумаге, или сразу под счетом. */
export type HandOrder = 'bottom' | 'top';
export const HAND_ORDERS: { id: HandOrder; title: string; description: string; newestFirst: boolean }[] = [
  { id: 'bottom', title: 'Новые снизу', description: 'как на бумаге: сверху вниз', newestFirst: false },
  { id: 'top', title: 'Новые сверху', description: 'последняя сдача сразу под счетом', newestFirst: true },
];
export const handOrder = (newestFirst: boolean): HandOrder => (newestFirst ? 'top' : 'bottom');

/**
 * Счет вверху записки (карточки пар): не показывать, обычный (в ряд, размер не меняется),
 * авто (обычный, а при свернутой истории — крупный на весь экран) или всегда крупный (пары друг под другом).
 */
export type ScoreHeaderMode = 'off' | 'compact' | 'auto' | 'big';
export const SCORE_HEADERS: { id: ScoreHeaderMode; title: string; description: string }[] = [
  { id: 'off', title: 'Не показывать', description: 'Только записка. Свернули историю — остается последняя сдача, крупно.' },
  { id: 'compact', title: 'Обычный', description: 'Две карточки в ряд. Размер не меняется, даже когда история свернута.' },
  { id: 'auto', title: 'Авто', description: 'Обычный, а когда история свернута — крупный, на весь экран.' },
  { id: 'big', title: 'Крупный', description: 'Всегда крупно: пары друг под другом, записка ниже.' },
];
export const DEFAULT_SCORE_HEADER: ScoreHeaderMode = 'auto';
/** Режим счета вверху из настроек; старый тумблер «Счет вверху» (0.21–0.29): выключен — «не показывать». */
export function resolveScoreHeader(s: { scoreHeader?: ScoreHeaderMode; showScoreHeader?: boolean }): ScoreHeaderMode {
  if (SCORE_HEADERS.some((h) => h.id === s.scoreHeader)) return s.scoreHeader!;
  return s.showScoreHeader === false ? 'off' : DEFAULT_SCORE_HEADER;
}

/** Как показывать, кто сдавал: не показывать, значком, фоном ячейки, стрелкой у номера сдачи. */
export type DealerStyle = 'off' | 'icon' | 'tint' | 'outline' | 'arrow' | 'number' | 'deck';
export const DEALER_STYLES: { id: DealerStyle; title: string; description: string }[] = [
  { id: 'off', title: 'Не показывать', description: 'Только подзаголовок «сдают …» для следующей сдачи.' },
  { id: 'icon', title: 'Значком', description: 'Значок колоды у сдававшей пары (в бумажных форматах — буква «с»).' },
  { id: 'tint', title: 'Фоном', description: 'Мягкая серая подложка у ячейки сдававшей пары.' },
  {
    id: 'outline',
    title: 'Обводкой',
    description: 'Ячейка сдававших обведена. У каждого формата своя: рамка, «обвели ручкой» на бумаге, пунктир у символов.',
  },
  { id: 'arrow', title: 'Стрелкой у номера', description: 'Маленькая стрелка у номера сдачи — в сторону сдававших. Ячейки остаются чистыми.' },
  { id: 'number', title: 'Номером сбоку', description: 'Номер сдачи пишется с той стороны, где сдававшие: слева от «Мы» или справа от «Вы».' },
  { id: 'deck', title: 'Картами у номера', description: 'Значок карт у номера сдачи — с той стороны, где сдававшие: слева у «Мы» или справа у «Вы». Тот же значок — в строке следующей сдачи.' },
];

/** Строка над запиской (кто сдает и «Все сдачи»): со штрихами сдач или спокойная, текстом. */
export type DealBarStyle = 'strokes' | 'calm';
export const DEAL_BARS: { id: DealBarStyle; title: string; description: string }[] = [
  { id: 'strokes', title: 'Со штрихами', description: 'Штрих на каждую сдачу, по четыре — круг. Выше — крупнее сдача, цвет — кто играл.' },
  { id: 'calm', title: 'Спокойная', description: 'Плашка «кто сдает» и «Все сдачи · N» текстом, без штрихов.' },
];
export const DEFAULT_DEAL_BAR: DealBarStyle = 'strokes';
export const resolveDealBar = (s: { dealBar?: DealBarStyle | string }): DealBarStyle =>
  DEAL_BARS.some((d) => d.id === s.dealBar) ? (s.dealBar as DealBarStyle) : DEFAULT_DEAL_BAR;

export type LedgerFontId = 'system' | 'manrope' | 'rubik' | 'oswald' | 'mono' | 'neucha' | 'caveat';
export const DEFAULT_LEDGER_FONT: LedgerFontId = 'system';

export interface LedgerFont {
  id: LedgerFontId;
  title: string;
  description: string;
  /** Группа в списке: обычные, узкие, табло, рукописные. */
  group: string;
  /** CSS font-family. */
  family: string;
  /** Параметр Google Fonts (css2), null — системный, ничего не грузим. */
  google: string | null;
}

/** Шрифты по группам — в этом порядке и показываются. Все с кириллицей. */
export const LEDGER_FONTS: LedgerFont[] = [
  {
    id: 'system',
    title: 'Системный',
    description: 'Как в Telegram: SF на iPhone, Roboto на Android.',
    group: 'Обычные',
    family: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
    google: null,
  },
  { id: 'manrope', title: 'Manrope', description: 'Мягкий и современный.', group: 'Обычные', family: "'Manrope', sans-serif", google: 'Manrope:wght@400;600;700;800' },
  { id: 'rubik', title: 'Rubik', description: 'Округлый, дружелюбный.', group: 'Обычные', family: "'Rubik', sans-serif", google: 'Rubik:wght@400;600;700;800' },
  {
    id: 'oswald',
    title: 'Oswald',
    description: 'Узкий и высокий, как на табло стадиона — большие цифры влезают в колонку.',
    group: 'Узкие',
    family: "'Oswald', sans-serif",
    google: 'Oswald:wght@400;500;600;700',
  },
  {
    id: 'mono',
    title: 'JetBrains Mono',
    description: 'Все цифры одной ширины — столбики ровные.',
    group: 'Табло',
    family: "'JetBrains Mono', monospace",
    google: 'JetBrains+Mono:wght@400;600;700;800',
  },
  { id: 'neucha', title: 'Neucha', description: 'Как карандашом.', group: 'Рукописные', family: "'Neucha', cursive", google: 'Neucha' },
  { id: 'caveat', title: 'Caveat', description: 'Как ручкой, пожирнее.', group: 'Рукописные', family: "'Caveat', cursive", google: 'Caveat:wght@500;700' },
];

/** Шрифт бумажных форматов — не меняется. */
export const PAPER_FONT: LedgerFontId = 'caveat';

export interface LedgerViewSettings {
  ledgerFormat?: LedgerFormat | string;
  markStyle?: MarkStyle;
  ledgerFont?: LedgerFontId;
  newestFirst?: boolean;
  /** Старое значение (до 0.14): true = значком. */
  showDealer?: boolean;
  dealerStyle?: DealerStyle;
  /** Строка следующей сдачи с колодой у сдающих. Не задано — да (включено по умолчанию с 0.71.0). */
  showNextDealer?: boolean;
  ledgerAlign?: LedgerAlign;
  hiddenMarks?: HideableMark[];
}

export interface LedgerView {
  format: LedgerFormat;
  markStyle: MarkStyle;
  font: LedgerFont;
  paper: boolean;
  /** Новые сдачи сверху (по умолчанию нет — снизу, как на бумаге). */
  newestFirst: boolean;
  /** Как показывать, кто сдавал (по умолчанию не показывать). */
  dealerStyle: DealerStyle;
  /** Кто сдает следующим: внизу записки пустая строка следующей сдачи с колодой у сдающих (по умолчанию вкл.). */
  nextDealer: boolean;
  /** Расположение цифр в колонках. */
  align: LedgerAlign;
  /** Пометки, которые игрок скрыл (в бумажных форматах не действует — там пометок-значков нет). */
  hiddenMarks: HideableMark[];
}

/** Итоговый вид записки с учетом правил бумажных форматов и старых значений (например, «inline»). */
export function resolveLedgerView(s: LedgerViewSettings): LedgerView {
  const info = LEDGER_FORMATS.find((f) => f.id === s.ledgerFormat) ?? LEDGER_FORMATS.find((f) => f.id === DEFAULT_LEDGER_FORMAT)!;
  const paper = info.paper === true;
  const fontId = paper ? PAPER_FONT : (s.ledgerFont ?? DEFAULT_LEDGER_FONT);
  return {
    format: info.id,
    markStyle: paper ? 'words' : (s.markStyle ?? DEFAULT_MARK_STYLE),
    font: LEDGER_FONTS.find((f) => f.id === fontId) ?? LEDGER_FONTS[0]!,
    paper,
    newestFirst: s.newestFirst ?? false,
    dealerStyle: DEALER_STYLES.some((d) => d.id === s.dealerStyle) ? s.dealerStyle! : s.showDealer ? 'icon' : 'off',
    nextDealer: s.showNextDealer !== false,
    align: LEDGER_ALIGNS.some((a) => a.id === s.ledgerAlign) ? s.ledgerAlign! : 'left',
    hiddenMarks: paper || !Array.isArray(s.hiddenMarks) ? [] : HIDEABLE_MARKS.filter((k) => s.hiddenMarks!.includes(k)),
  };
}

/**
 * Шрифт цифр записки с учетом темы: у темы со своим шрифтом цифр («Записка в клетку», «Табло») он действует,
 * пока в «Шрифте» оставлен «Системный». Выбранный игроком шрифт и рукописный бумажных форматов — важнее.
 */
export function ledgerFontFamily(view: LedgerView, themeNumFont?: string): string {
  return themeNumFont && !view.paper && view.font.id === DEFAULT_LEDGER_FONT ? themeNumFont : view.font.family;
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
