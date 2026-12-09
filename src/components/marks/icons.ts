// Значки для пометок в записке (лыжа, болт, терц…). Три набора: линейные, заливка, игривые.
// Каждый значок — содержимое <svg viewBox="0 0 24 24">. Цвет — currentColor (задаётся тоном пометки),
// у игривых местами — второй цвет из токенов темы. Никаких hex: всё через var(--dn-*).

export type MarkKind =
  | 'ski'
  | 'bait'
  | 'terz'
  | 'fifty'
  | 'hundred'
  | 'bella'
  | 'penalty'
  | 'hanging'
  | 'closing'
  | 'dealer'
  | 'win'
  | 'lose';

/** Как показывать пометки в записке. */
/** none — без пометок, только номер бэйта «Б1». */
export type MarkStyle = 'words' | 'line' | 'fill' | 'playful' | 'none';
export type IconStyle = Exclude<MarkStyle, 'words' | 'none'>;

export const DEFAULT_MARK_STYLE: MarkStyle = 'playful';

export const MARK_NAMES: Record<MarkKind, string> = {
  ski: 'лыжа',
  bait: 'бэйт',
  terz: 'терц',
  fifty: 'полтина',
  hundred: 'сотня',
  bella: 'белла',
  penalty: 'штраф',
  hanging: 'висяк',
  closing: 'партия!',
  dealer: 'сдавали',
  win: 'победа',
  lose: 'проиграли',
};

/**
 * Пометки, которые можно скрыть по одной (Настройки → Значки → «Какие пометки показывать»).
 * Бэйт не скрывается: номер бэйта нужен для счёта штрафов. Победа и «проиграли» видны всегда.
 * «Кто сдавал» — отдельная настройка.
 */
export const HIDEABLE_MARKS = ['terz', 'fifty', 'hundred', 'bella', 'ski', 'penalty', 'closing'] as const satisfies readonly MarkKind[];
export type HideableMark = (typeof HIDEABLE_MARKS)[number];

/** Тон пометки: каким цветом рисовать значок/тег. */
export type MarkTone = 'neutral' | 'danger' | 'warning' | 'success' | 'accent';

export const MARK_TONES: Record<IconStyle, Record<MarkKind, MarkTone>> = {
  line: {
    ski: 'danger',
    bait: 'danger',
    terz: 'neutral',
    fifty: 'neutral',
    hundred: 'neutral',
    bella: 'neutral',
    penalty: 'danger',
    hanging: 'warning',
    closing: 'success',
    dealer: 'neutral',
    win: 'success',
    lose: 'neutral',
  },
  fill: {
    ski: 'danger',
    bait: 'danger',
    terz: 'neutral',
    fifty: 'neutral',
    hundred: 'neutral',
    bella: 'neutral',
    penalty: 'danger',
    hanging: 'warning',
    closing: 'success',
    dealer: 'neutral',
    win: 'success',
    lose: 'neutral',
  },
  playful: {
    ski: 'accent',
    bait: 'danger',
    terz: 'accent',
    fifty: 'warning',
    hundred: 'success',
    bella: 'danger',
    penalty: 'danger',
    hanging: 'warning',
    closing: 'success',
    dealer: 'accent',
    win: 'warning',
    lose: 'neutral',
  },
};

const L = 'fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"';
const SQ = 'stroke="none" fill="currentColor"';
const P =
  'fill="currentColor" fill-opacity=".2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"';
const PS = 'fill="currentColor" fill-opacity="1" stroke="none"';

/** n карт в ряд — для терца, полтины, сотни. */
function cardsRow(n: number, style: 'line' | 'fill'): string {
  const gap = 1.2;
  const total = 21;
  const w = (total - gap * (n - 1)) / n;
  const rects = Array.from({ length: n }, (_, i) => {
    const x = (1.5 + i * (w + gap)).toFixed(2);
    return `<rect x="${x}" y="${style === 'line' ? 6 : 5.5}" width="${w.toFixed(2)}" height="${style === 'line' ? 12 : 13}" rx="1.2"/>`;
  }).join('');
  return style === 'line' ? `<g ${L}>${rects}</g>` : `<g fill="currentColor">${rects}</g>`;
}

/** n карт веером — игривый вариант. */
function cardsFan(n: number): string {
  const spread = n === 3 ? 20 : n === 4 ? 13.5 : 11;
  return (
    `<g ${P}>` +
    Array.from({ length: n }, (_, i) => {
      const angle = (i - (n - 1) / 2) * spread;
      return `<rect x="9" y="4.5" width="6" height="11.5" rx="1.4" transform="rotate(${angle} 12 21)"/>`;
    }).join('') +
    '</g>'
  );
}

export const ICONS: Record<IconStyle, Record<MarkKind, string>> = {
  line: {
    ski: `<g ${L}><path d="M3 20.5 14.5 6.5c1-1.2 2.3-1.5 3.3-1"/><path d="M8 22 19.5 8c1-1.2 2.3-1.5 3.3-1"/><path d="M8 12.9l1.5 1.2M13 14.4l1.5 1.2"/></g>`,
    bait: `<g ${L}><path d="M7 3.5h10V8H7z"/><path d="M9.5 8v10.5L12 21l2.5-2.5V8"/><path d="M9.5 11.5l5 1.5M9.5 15l5 1.5"/></g>`,
    terz: cardsRow(3, 'line'),
    fifty: cardsRow(4, 'line'),
    hundred: cardsRow(5, 'line'),
    bella: `<g ${L}><path d="M5 12 4 5.5 8.5 8.5 12 3.5l3.5 5L20 5.5 19 12z"/><path d="M12 21c-2.9-2-4.4-3.4-4.4-5a2.2 2.2 0 0 1 4.4-.6 2.2 2.2 0 0 1 4.4.6c0 1.6-1.5 3-4.4 5z"/></g>`,
    penalty: `<g ${L}><circle cx="12" cy="12" r="8.5"/><path d="M8 12h8"/></g>`,
    hanging: `<g ${L}><path d="M5 4h14M12 4l3.6 10.2"/><circle cx="16.6" cy="17" r="3"/><path d="M6.5 17.5c1.2 1.6 2.6 2.4 4.3 2.7" stroke-dasharray="1.5 2.6"/></g>`,
    closing: `<g ${L}><path d="M6 21V3.5M6 4.5h12.5l-3 4 3 4H6"/><rect x="6" y="4.5" width="4" height="4" ${SQ}/><rect x="10" y="8.5" width="4" height="4" ${SQ}/></g>`,
    dealer: `<g ${L}><rect x="7" y="3.5" width="11" height="15" rx="2"/><path d="M5 7v11.5A2 2 0 0 0 7 20.5h9"/><path d="M10.5 8.5h4M10.5 11.5h4"/></g>`,
    win: `<g ${L}><path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4v1.5A3.5 3.5 0 0 0 7.5 11M17 6h3v1.5a3.5 3.5 0 0 1-3.5 3.5"/><path d="M12 14v4M8.5 20.5h7"/></g>`,
    lose: `<g ${L}><circle cx="12" cy="12" r="8.5"/><path d="M8.5 16.2c1.9-1.9 5.1-1.9 7 0"/><path d="M9 9.8h.01M15 9.8h.01" stroke-width="2.6"/></g>`,
  },
  fill: {
    ski: '<g fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"><path d="M3.5 20 14 7.5c1-1.2 2.2-1.6 3.4-1.2"/><path d="M9 21.5 19 9.5c1-1.2 2.2-1.6 3.2-1.2"/></g>',
    bait: '<g fill="currentColor"><rect x="5.5" y="2.5" width="13" height="5.5" rx="1.2"/><rect x="9" y="9.2" width="6" height="2.6" rx=".9"/><rect x="9" y="12.9" width="6" height="2.6" rx=".9"/><rect x="9" y="16.6" width="6" height="2.6" rx=".9"/><path d="M10 20.3h4l-2 2.2z"/></g>',
    terz: cardsRow(3, 'fill'),
    fifty: cardsRow(4, 'fill'),
    hundred: cardsRow(5, 'fill'),
    bella:
      '<g fill="currentColor"><path d="M4.6 12.5 3.5 4.8 8.4 8 12 2.8 15.6 8l4.9-3.2-1.1 7.7z"/><path d="M12 21.8c-3.3-2.3-5-3.9-5-5.8a2.6 2.6 0 0 1 5-.9 2.6 2.6 0 0 1 5 .9c0 1.9-1.7 3.5-5 5.8z"/></g>',
    penalty: '<path fill="currentColor" fill-rule="evenodd" d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM7.5 10.75h9v2.5h-9z"/>',
    hanging:
      '<g fill="currentColor"><rect x="4" y="3" width="16" height="2.6" rx="1.3"/><path d="M11.2 5.2l1.7-.6 3.4 9.6-1.7.6z"/><circle cx="16.6" cy="17.3" r="3.7"/></g>',
    closing:
      '<g fill="currentColor"><rect x="5" y="2.5" width="2.4" height="19" rx="1.2"/><path d="M8.4 4h11.1l-3 4.25 3 4.25H8.4z"/></g>',
    dealer: '<g fill="currentColor"><rect x="7" y="3" width="12" height="16" rx="2.2"/><path d="M4.5 7h1.8v12.2a1 1 0 0 0 1 1H17v1.8H7.3a2.8 2.8 0 0 1-2.8-2.8z"/></g>',
    win: '<g fill="currentColor"><path d="M6.5 3.5h11V9a5.5 5.5 0 0 1-11 0z"/><path d="M11 14h2v4.5h-2zM8 19.5h8v2H8z"/></g><g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6.5 6H4v1.5A3.5 3.5 0 0 0 7.5 11M17.5 6H20v1.5a3.5 3.5 0 0 1-3.5 3.5"/></g>',
    lose: '<path fill="currentColor" fill-rule="evenodd" d="M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zm-3 5.6a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6zm6 0a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6zM7.8 16.4l1.3 1.1c1.6-1.6 4.2-1.6 5.8 0l1.3-1.1c-2.3-2.3-6.1-2.3-8.4 0z"/>',
  },
  playful: {
    // Две лыжи с загнутыми носами, наклонены; крепления — вторым цветом.
    ski:
      '<g transform="rotate(-25 12 12)" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M8 21V7.5c0-2.4 1.3-4.3 3.2-4.6" fill="none" stroke="currentColor" stroke-width="2.6"/>' +
      '<path d="M14.5 21V7.5c0-2.4 1.3-4.3 3.2-4.6" fill="none" stroke="currentColor" stroke-width="2.6"/>' +
      '<rect x="6.3" y="12.3" width="3.4" height="3.6" rx="1.2" fill="var(--dn-danger)"/>' +
      '<rect x="12.8" y="12.3" width="3.4" height="3.6" rx="1.2" fill="var(--dn-danger)"/>' +
      '</g>',
    bait: `<g ${P} transform="rotate(35 12 12)"><rect x="7" y="2.5" width="10" height="5" rx="1.5"/><path d="M9.5 7.5h5V18L12 21l-2.5-3z"/><path d="M9.5 11l5 1.5M9.5 14.5l5 1.5" fill="none"/></g>`,
    terz: cardsFan(3),
    fifty: cardsFan(4),
    hundred: cardsFan(5),
    // Корона — золотом (warning), сердце — красным (danger).
    bella:
      '<g stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M4.3 13.2 3.2 6.4l4.6 3.4L12 4.2l4.2 5.6 4.6-3.4-1.1 6.8z" fill="var(--dn-warning)" fill-opacity=".25" stroke="var(--dn-warning)" stroke-width="1.8"/>' +
      '<circle cx="3.2" cy="6.1" r="1.3" fill="var(--dn-warning)"/><circle cx="12" cy="3.6" r="1.3" fill="var(--dn-warning)"/><circle cx="20.8" cy="6.1" r="1.3" fill="var(--dn-warning)"/>' +
      '<path d="M12 22.6c-2.5-1.7-3.8-2.9-3.8-4.4a1.9 1.9 0 0 1 3.8-.5 1.9 1.9 0 0 1 3.8.5c0 1.5-1.3 2.7-3.8 4.4z" fill="var(--dn-danger)"/>' +
      '</g>',
    penalty: `<g ${P}><rect x="4" y="4" width="16" height="16" rx="5" transform="rotate(-8 12 12)"/><path d="M8 12h8" stroke-width="2.4" fill="none"/></g>`,
    hanging: `<g ${P}><path d="M5 4h14M12 4l3.6 10" fill="none"/><circle cx="16.6" cy="17" r="3.2" fill-opacity=".5"/><path d="M5 15.5c.8 2 2.3 3.6 4.5 4.6" fill="none" stroke-dasharray="1.5 2.6"/></g>`,
    closing: `<g ${P}><path d="M6 21.5V3.5" fill="none"/><path d="M6 4.6c3-1.8 5 1.6 8 .4 1.6-.6 3-1 5-.2v7.8c-2-.8-3.4-.4-5 .2-3 1.2-5-2.2-8-.4z"/><rect x="8.6" y="6.2" width="3" height="3" ${PS}/><rect x="13" y="8.6" width="3" height="3" ${PS}/></g>`,
    dealer: `<g ${P}><rect x="8" y="3" width="10" height="14" rx="2" transform="rotate(10 13 10)"/><rect x="5" y="5.5" width="10" height="14" rx="2" transform="rotate(-8 10 12)"/><path d="M8.6 10.6l1.4 1.7 1.4-1.7-1.4-1.7z" ${PS}/></g>`,
    win: `<g ${P}><path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4v1.5A3.5 3.5 0 0 0 7.5 11M17 6h3v1.5a3.5 3.5 0 0 1-3.5 3.5" fill="none"/><path d="M12 14v4M8.5 20.5h7" fill="none"/></g><path d="M12 5.6l.95 1.9 2.05.3-1.5 1.45.35 2.05L12 10.3l-1.85.95.35-2.05L9 7.8l2.05-.3z" ${PS}/>`,
    lose: `<g ${P}><circle cx="12" cy="12" r="8.5"/><path d="M8.5 16.2c1.9-1.9 5.1-1.9 7 0" fill="none"/><path d="M9 9.8h.01M15 9.8h.01" stroke-width="2.6"/></g><path d="M16.6 10.8c.7 1 .9 1.8.5 2.4-.4.5-1.1.5-1.5 0-.4-.6-.2-1.4.5-2.4z" ${PS}/>`,
  },
};

export const MARK_STYLES: { id: MarkStyle; title: string; description: string }[] = [
  { id: 'playful', title: 'Игривые', description: 'Цветные значки с наклоном — весело и сразу видно, что было в сдаче.' },
  { id: 'line', title: 'Линейные', description: 'Тонкий контур в духе Telegram, спокойно и аккуратно.' },
  { id: 'fill', title: 'Заливка', description: 'Плотные значки — лучше всех читаются на маленьком экране.' },
  { id: 'words', title: 'Словами', description: 'Без значков: «терц», «белла», «лыжа», «Б1» — как на бумаге.' },
  { id: 'none', title: 'Без пометок', description: 'Только «Б1» у бэйта. Остальное видно по цифрам.' },
];
