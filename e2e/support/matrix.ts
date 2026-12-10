// Измерения «матрицы настроек». Списки берутся из кода приложения, поэтому новый формат,
// набор значков или готовая тема попадают в матрицу сами. Новое измерение (новая настройка вида) —
// добавь сюда и в settings-matrix.spec.ts (см. docs/TESTING.md).

import { DEALER_STYLES, LEDGER_ALIGNS, LEDGER_FORMATS } from '../../src/components/ledgerView';
import { MARK_STYLES } from '../../src/components/marks/icons';
import type { Match, Rules } from '../../src/domain/types';
import { LANGS } from '../../src/i18n';
import { hands, match, rulesWith } from '../../src/test/builders';
import { PREVIEW_TOKENS, TELEGRAM_THEME_ID, THEMES, themeTokens, type SchemeMode } from '../../src/themes/themes';

// «Символами» — строка знаков, а не строки сдач: в матрицу записки не входит (свои тесты).
export const FORMATS = LEDGER_FORMATS.filter((f) => !f.strip).map((f) => ({ id: f.id, paper: f.paper === true }));
export const MARKS = MARK_STYLES.map((m) => m.id);
export const DEALERS = DEALER_STYLES.map((d) => d.id);
export const ALIGNS = LEDGER_ALIGNS.map((a) => a.id);

export interface ThemeCase {
  /** Имя для названий тестов и файлов. */
  name: string;
  themeId: string;
  /** Схема устройства (в браузере она вместо схемы Telegram). */
  colorScheme: 'light' | 'dark';
  /** Режим из «Оформления»; не задан — «Авто». */
  mode?: SchemeMode;
  /** Ожидаемый фон экрана (--dn-bg). */
  bg: string;
}

/**
 * «Как в Telegram» в светлой и тёмной схеме + все готовые темы (темы поверх Telegram — тоже в обеих схемах)
 * + режим «Светлая»/«Тёмная» против схемы устройства для каждой темы поверх Telegram.
 */
export const THEME_CASES: ThemeCase[] = [
  { name: 'telegram-light', themeId: TELEGRAM_THEME_ID, colorScheme: 'light', bg: PREVIEW_TOKENS.light.bg },
  { name: 'telegram-dark', themeId: TELEGRAM_THEME_ID, colorScheme: 'dark', bg: PREVIEW_TOKENS.dark.bg },
  ...THEMES.filter((t) => t.tokens !== null).map((t) => ({ name: t.id, themeId: t.id, colorScheme: t.scheme ?? ('light' as const), bg: t.tokens!.bg })),
  ...THEMES.filter((t) => !t.comingSoon && t.overTelegram).flatMap((t) =>
    (['light', 'dark'] as const).map((scheme) => ({ name: `${t.id}-${scheme}`, themeId: t.id, colorScheme: scheme, bg: themeTokens(t, undefined, scheme).bg })),
  ),
  ...THEMES.filter((t) => !t.comingSoon && t.tokens === null).flatMap((t) =>
    (['light', 'dark'] as const).map((mode) => ({
      name: `${t.id}-force-${mode}`,
      themeId: t.id,
      colorScheme: mode === 'dark' ? ('light' as const) : ('dark' as const),
      mode,
      bg: themeTokens(t, undefined, mode).bg,
    })),
  ),
];

/**
 * Партия-образец для скриншотов: в ней есть всё, что умеет показывать записка.
 * 2 терца + белла → бэйт → лыжа → висяк у «Вы» → штраф-пересдача. Счёт 303 : 124.
 */
export function sampleMatch(rules?: Rules, names?: { A: string; B: string }): Match {
  const m = sampleHands(rules);
  if (names) {
    m.teams.A.name = names.A;
    m.teams.B.name = names.B;
  }
  return m;
}

function sampleHands(rules?: Rules): Match {
  return match(
    [
      hands.made({ combos: { A: ['terz', 'terz'], B: [] }, bella: 'A' }),
      hands.bait(),
      hands.ski(),
      hands.hanging({ playing: 'B' }),
      hands.penalty(),
    ],
    rules ? { rules } : {},
  );
}
export const SAMPLE_SCORE = { A: 303, B: 124 };
export const SAMPLE_HANDS = 5;

/**
 * Языки интерфейса. Для каждого — названия команд без чужих букв (в «Мы/Вы» есть «ы», которой нет в украинском),
 * чтобы проверка «на экране нет непереведённых строк» была честной.
 */
export const LANG_CASES = LANGS.map((l) => ({
  lang: l.id,
  names: l.id === 'uk' ? { A: 'Одеса', B: 'Київ' } : { A: 'Мы', B: 'Вы' },
}));

/** Все сочетания переключателей правил, влияющих на ввод сдачи. */
export const RULE_TOGGLE_CASES = [false, true].flatMap((hundred) =>
  [false, true].map((penaltyWithScore) => ({
    name: `сотня ${hundred ? 'вкл' : 'выкл'}, штраф+сдача ${penaltyWithScore ? 'вкл' : 'выкл'}`,
    file: `hundred-${+hundred}_penaltyscore-${+penaltyWithScore}`,
    hundred,
    penaltyWithScore,
    rules: rulesWith({ hundred, penaltyWithScore }),
  })),
);

/** #0f3d2e → rgb(15, 61, 46) — так цвет возвращает браузер. */
export function rgb(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${n >> 16}, ${(n >> 8) & 255}, ${n & 255})`;
}

/** Полный перебор матрицы: `npm run test:e2e:full` (E2E_FULL=1). По умолчанию — выборка, см. lean(). */
export const FULL_MATRIX = process.env.E2E_FULL === '1';

/**
 * Выборка из сочетаний для обычного прогона: каждое значение каждого измерения встречается хотя бы раз.
 * Берём по одному сочетанию, которое закрывает больше всего ещё не встречавшихся значений (порядок
 * детерминированный — выборка одна и та же на любой машине). При E2E_FULL=1 возвращает все сочетания.
 * Полный перебор «каждый с каждым» — на уровне компонентов (Ledger.test.tsx), там он занимает секунды.
 */
export function lean<T>(cases: T[], ...dims: Array<(c: T) => unknown>): T[] {
  if (FULL_MATRIX) return cases;
  const seen = dims.map(() => new Set<unknown>());
  const gain = (c: T) => dims.filter((d, i) => !seen[i]!.has(d(c))).length;
  const picked: T[] = [];
  for (;;) {
    let best: T | undefined;
    let bestGain = 0;
    for (const c of cases) {
      const g = gain(c);
      if (g > bestGain) {
        best = c;
        bestGain = g;
      }
    }
    if (best === undefined) return picked;
    picked.push(best);
    dims.forEach((d, i) => seen[i]!.add(d(best as T)));
  }
}
