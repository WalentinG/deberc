// Язык интерфейса. Исходные строки пишем по-русски прямо в коде и оборачиваем в t():
//   t('Новая партия'), t(`Сдача ${n}`)
// Переводы — в словарях (uk/ — по разделам интерфейса). Ключ — русская строка; переменные части в ключе пишутся как {0}, {1}…
//   'Сдача {0}': 'Роздача {0}'
// Если перевода нет — показываем русскую строку (ничего не ломается).

import type { ReactNode } from 'react';
import { UK } from './uk';

export type Lang = 'ru' | 'uk';
/** title — полное название (для скринридера), short — на переключателе в настройках. */
export const LANGS: { id: Lang; title: string; short: string }[] = [
  { id: 'ru', title: 'Русский', short: 'RU' },
  { id: 'uk', title: 'Українська', short: 'UA' },
];

const DICTS: Record<Exclude<Lang, 'ru'>, Record<string, string>> = { uk: UK };

let current: Lang = 'ru';
export const setLang = (lang: Lang) => {
  current = lang;
  if (typeof document !== 'undefined') document.documentElement.lang = lang;
};
export const getLang = () => current;

interface Pattern {
  re: RegExp;
  to: string;
  specificity: number;
}
const patternCache = new Map<Lang, Pattern[]>();

function patterns(lang: Exclude<Lang, 'ru'>): Pattern[] {
  let list = patternCache.get(lang);
  if (!list) {
    list = Object.entries(DICTS[lang])
      .filter(([k]) => /\{\d+\}/.test(k))
      .map(([k, to]) => ({
        re: new RegExp('^' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\{(\d+)\\\}/g, '(.+?)') + '$', 's'),
        to,
        specificity: k.replace(/\{\d+\}/g, '').length,
      }))
      // Сначала более конкретные шаблоны: «Игра {0}: от {1} до {2}» раньше, чем «Игра {0}».
      .sort((a, b) => b.specificity - a.specificity);
    patternCache.set(lang, list);
  }
  return list;
}

/** Перевод строки на текущий язык. Работает и для уже подставленных значений: t(`Сдача ${n}`). */
export function t(text: string): string {
  if (current === 'ru' || !text) return text;
  // Фрагменты JSX бывают с пробелами по краям: ищем по обрезанной строке, пробелы возвращаем.
  const core = text.trim();
  if (core !== text) {
    const lead = text.slice(0, text.indexOf(core));
    return lead + t(core) + text.slice(lead.length + core.length);
  }
  const dict = DICTS[current];
  const exact = dict[text];
  if (exact !== undefined) return exact;
  for (const p of patterns(current)) {
    const m = p.re.exec(text);
    if (m) return p.to.replace(/\{(\d+)\}/g, (_, i: string) => m[Number(i) + 1] ?? '');
  }
  return text;
}

/**
 * Длинный справочный текст на обоих языках сразу (см. src/help/): его удобнее держать парой рядом,
 * чем ключом-абзацем в словаре.
 */
export type Localized = Record<Lang, string>;
export const loc = (text: Localized): string => text[current];

/** Для пропсов-узлов: строку переводим, остальное оставляем как есть. */
export function tn(node: ReactNode): ReactNode {
  return typeof node === 'string' ? t(node) : node;
}

/** Язык по умолчанию: из Telegram (language_code), иначе русский. */
export function detectLang(telegramLanguageCode: string | undefined): Lang {
  return telegramLanguageCode?.startsWith('uk') ? 'uk' : 'ru';
}

/** Короткое имя для экранов: `t` там часто занято переменной команды. */
export const tr = t;
