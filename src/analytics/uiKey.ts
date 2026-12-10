// Подпись кнопки / заголовок окна → стабильный ключ для аналитики, без персональных данных.
// Ключ — русская строка из словаря (src/i18n/uk.ts). Подпись с подставленным именем («Лыжа у «Зорро»?»)
// превращается в шаблон словаря («Лыжа у «{0}»?»); всё, чего нет в словаре, — 'other'.

import { UK } from '../i18n/uk';

interface Pattern {
  re: RegExp;
  key: string;
  specificity: number;
}

let byValue: Map<string, string> | null = null;
let patterns: Pattern[] | null = null;

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const toRe = (template: string) => new RegExp('^' + escape(template).replace(/\\\{\d+\\\}/g, '.+?') + '$', 's');

function init() {
  byValue = new Map();
  patterns = [];
  for (const [ru, uk] of Object.entries(UK)) {
    if (!byValue.has(uk)) byValue.set(uk, ru);
    if (/\{\d+\}/.test(ru)) {
      const specificity = ru.replace(/\{\d+\}/g, '').length;
      patterns.push({ re: toRe(ru), key: ru, specificity }, { re: toRe(uk), key: ru, specificity });
    }
  }
  // Сначала более конкретные шаблоны: «Игра {0}: от {1} до {2}» раньше, чем «Игра {0}».
  patterns.sort((a, b) => b.specificity - a.specificity);
}

export function uiKey(text: string | undefined | null): string {
  if (!text) return 'other';
  const core = text.trim();
  if (Object.prototype.hasOwnProperty.call(UK, core)) return core;
  if (!byValue) init();
  const back = byValue!.get(core);
  if (back) return back;
  for (const p of patterns!) if (p.re.test(core)) return p.key;
  return 'other';
}
