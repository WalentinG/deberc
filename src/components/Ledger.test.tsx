import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { dealers } from '../domain/match';
import { computeMatch } from '../domain/scoring';
import type { HandInput } from '../domain/types';
import { hands, match, rulesWith } from '../test/builders';
import { Ledger } from './Ledger';
import { DEALER_STYLES, LEDGER_ALIGNS, LEDGER_FORMATS, resolveLedgerView, type DealerStyle, type LedgerAlign, type LedgerFormat } from './ledgerView';
import { ICONS, MARK_STYLES, MARK_TONES, type IconStyle, type MarkStyle } from './marks/icons';

// Записка во ВСЕХ форматах × ВСЕХ наборах значков. Списки берутся из настроек приложения,
// поэтому новый формат или набор значков попадает в матрицу сам.
// «Символами» — не строки сдач, а строка знаков; у неё свои тесты (SymbolsLedger.test.tsx).
const FORMATS = LEDGER_FORMATS.filter((f) => !f.strip).map((f) => f.id);
const MARKS = MARK_STYLES.map((m) => m.id);
const MATRIX = FORMATS.flatMap((format) => MARKS.map((markStyle) => ({ format, markStyle })));
const isPaper = (format: LedgerFormat) => LEDGER_FORMATS.find((f) => f.id === format)!.paper === true;
/** Набор значков-картинок (не «Словами» и не «Без пометок»). */
const isIconStyle = (m: MarkStyle): m is IconStyle => m !== 'words' && m !== 'none';
/** Номер сдачи в строке (в колонке номера может стоять ещё и стрелка «кто сдавал»). */
const handNo = (row: Element) => {
  // «Номером сбоку»: номер стоит со стороны сдававших — в левой или в правой колонке номеров.
  const nums = [...row.querySelectorAll('.ledger__num')];
  return (nums.length > 0 ? nums.map((n) => n.textContent).join('') : row.firstElementChild!.textContent!).replace(/\D/g, '');
};

/**
 * Пример партии: 2 терца + белла (160 : 62), бэйт у «Вы» с полтиной (372 : 62, Б1), лыжа у «Вы» (534 : −38).
 */
const SAMPLE: Partial<HandInput>[] = [
  { playing: 'A', cardsA: 100, combos: { A: ['terz', 'terz'], B: [] }, bella: 'A' },
  { playing: 'B', cardsA: 110, combos: { A: [], B: ['fifty'] } },
  { playing: 'A', ski: 'B' },
];
const TOTALS = { A: [160, 372, 534], B: [62, 62, -38] };

interface Extra {
  newestFirst?: boolean;
  /** Как показывать, кто сдавал (первыми сдают «Мы»). Не задано или 'off' — не показывать. */
  dealerStyle?: DealerStyle;
  align?: LedgerAlign;
  /** До скольки играют (по умолчанию 1001 — в образце победителя нет). */
  target?: number;
  /** Начальный счёт партии. */
  start?: { A: number; B: number };
}

function renderLedger(format: LedgerFormat, markStyle: MarkStyle, list = SAMPLE, onRowClick?: () => void, extra: Extra = {}) {
  const m = match(list, { ...(extra.target ? { rules: rulesWith({ target: extra.target }) } : {}), ...(extra.start ? { start: extra.start } : {}) });
  // Как на экране записки: вид проходит через resolveLedgerView (бумажные форматы — всегда словами).
  const view = resolveLedgerView({ ledgerFormat: format, markStyle });
  const utils = render(
    <Ledger match={m} state={computeMatch(m)} markStyle={view.markStyle} format={view.format} fontFamily={view.font.family} onRowClick={onRowClick} newestFirst={extra.newestFirst} dealers={extra.dealerStyle && extra.dealerStyle !== 'off' ? dealers(m.firstDealer, m.hands, m.rules).perHand : undefined} dealerStyle={extra.dealerStyle} align={extra.align} />,
  );
  return { ...utils, root: utils.container.firstElementChild as HTMLElement };
}

/** Итоги команды по строкам — как их видит пользователь в этом формате. */
function shownTotals(root: HTMLElement, format: LedgerFormat): { A: string[]; B: string[] } {
  const texts = (nodes: Iterable<Element>) => [...nodes].map((n) => n.textContent ?? '');
  if (format === 'paper') {
    const [a, b] = [...root.querySelectorAll('.paper__col')];
    return { A: texts(a!.querySelectorAll('.paper__total')), B: texts(b!.querySelectorAll('.paper__total')) };
  }
  const rows = [...root.querySelectorAll('.ledger__row:not(.ledger__row--head):not(.ledger__row--next):not(.ledger__row--start)')];
  const cell = (row: Element, i: number): string => {
    const c = row.children[i]!;
    if (format === 'symbols') return c.querySelector('svg[role="img"]')?.getAttribute('aria-label') ?? c.querySelector('b')!.textContent!;
    if (format === 'classic') return c.querySelector('.ledger__total')!.textContent!.replace('= ', '');
    return c.querySelector('.lcell__total')!.textContent!;
  };
  return { A: rows.map((r) => cell(r, 1)), B: rows.map((r) => cell(r, 2)) };
}

describe.each(MATRIX)('записка: формат $format × значки $markStyle', ({ format, markStyle }) => {
  const paper = isPaper(format);

  it('названия команд и нарастающие итоги обеих команд', () => {
    const { root, getByText } = renderLedger(format, markStyle);
    expect(getByText('Мы')).toBeTruthy();
    expect(getByText('Вы')).toBeTruthy();
    expect(shownTotals(root, format)).toEqual({ A: TOTALS.A.map(String), B: TOTALS.B.map(String) });
  });

  it('бэйт помечен «Б1» именно у получившей его команды', () => {
    const { root } = renderLedger(format, markStyle);
    const icons = !paper && isIconStyle(markStyle);
    if (icons) {
      const mark = root.querySelector('[aria-label="бэйт 1"]')!;
      expect(mark.querySelector('.mark__suffix')!.textContent).toBe('1');
      expect(root.textContent).not.toContain('Б1');
    } else {
      expect(root.textContent!.match(/Б1/g)).toHaveLength(1);
    }
    // Пометка стоит в колонке «Вы», в строке второй сдачи.
    const holder = (icons ? root.querySelector('[aria-label="бэйт 1"]') : [...root.querySelectorAll('*')].find((n) => n.children.length === 0 && n.textContent!.includes('Б1')))!;
    if (format === 'paper') {
      expect(holder.closest('.paper__col')!.querySelector('.paper__name')!.textContent).toBe('Вы');
    } else {
      const row = holder.closest('.ledger__row')!;
      expect(handNo(row)).toBe('2');
      expect(row.children[2]!.contains(holder)).toBe(true);
    }
  });

  const marksTitle = paper
    ? 'бумажный формат: значков нет никогда'
    : markStyle === 'words'
      ? 'пометки словами'
      : markStyle === 'none'
        ? 'без пометок: только «Б1» у бэйта'
        : 'пометки значками выбранного набора';
  it(marksTitle, () => {
    const { root } = renderLedger(format, markStyle);
    const marks = [...root.querySelectorAll('.mark')];
    if (paper) {
      expect(marks).toHaveLength(0);
      expect(root.querySelectorAll('.tag')).toHaveLength(0);
      return;
    }
    if (markStyle === 'words') {
      expect(marks).toHaveLength(0);
      expect([...root.querySelectorAll('.tag')].map((t) => t.textContent).filter((t) => !t!.startsWith('−'))).toEqual(['2×терц', 'белла', 'Б1', 'полтина', 'лыжа']);
      return;
    }
    if (!isIconStyle(markStyle)) {
      // «Без пометок»: комбинации, белла и лыжа не рисуются вовсе — остаётся только номер бэйта.
      expect(marks).toHaveLength(0);
      expect([...root.querySelectorAll('.tag')].map((t) => t.textContent).filter((t) => !t!.startsWith('−'))).toEqual(['Б1']);
      return;
    }
    expect(marks.map((m) => m.getAttribute('aria-label'))).toEqual(['2 × терц', 'белла', 'бэйт 1', 'полтина', 'лыжа']);
    expect(marks[0]!.querySelector('.mark__count')!.textContent).toBe('2×');
    // Значок — из выбранного набора.
    expect(marks[0]!.querySelector('svg')!.innerHTML).toBe(render(<svg dangerouslySetInnerHTML={{ __html: ICONS[markStyle].terz }} />).container.querySelector('svg')!.innerHTML);
    expect(marks[4]!.className).toContain(`mark--${MARK_TONES[markStyle].ski}`);
  });

  it('шрифт: бумажные — рукописный, остальные — выбранный', () => {
    const { root } = renderLedger(format, markStyle);
    expect(root.style.fontFamily).toContain(paper ? 'Caveat' : 'apple-system');
  });

  it('сдачу можно открыть нажатием — только если передан обработчик', async () => {
    const onRowClick = vi.fn();
    const clickable = renderLedger(format, markStyle, SAMPLE, onRowClick);
    const rowButtons = clickable.getAllByRole('button', { name: 'Сдача 2, исправить' });
    // «Как на бумаге» — по кнопке в каждом столбике, остальные — одна строка.
    expect(rowButtons).toHaveLength(format === 'paper' ? 2 : 1);
    await userEvent.click(rowButtons[0]!);
    expect(onRowClick).toHaveBeenCalledTimes(1);
    expect(onRowClick.mock.calls[0]![0]).toMatchObject({ index: 1, baitNo: 1 });
    clickable.unmount();

    expect(renderLedger(format, markStyle).queryAllByRole('button')).toHaveLength(0);
  });

  it('пустая партия: шапка и «Пока ни одной сдачи»', () => {
    const { getByText, root } = renderLedger(format, markStyle, []);
    expect(getByText('Пока ни одной сдачи')).toBeTruthy();
    expect(root.querySelectorAll('.ledger__row:not(.ledger__row--head):not(.ledger__row--next)')).toHaveLength(0);
  });
});

describe.each(MATRIX)('порядок сдач и «кто сдавал»: формат $format × значки $markStyle', ({ format, markStyle }) => {
  const paper = isPaper(format);
  const reversed = { A: [...TOTALS.A].reverse().map(String), B: [...TOTALS.B].reverse().map(String) };
  const straight = { A: TOTALS.A.map(String), B: TOTALS.B.map(String) };

  it.each([
    { newestFirst: true, expected: reversed, name: 'новые сверху' },
    { newestFirst: false, expected: straight, name: 'по порядку' },
    { newestFirst: undefined, expected: straight, name: 'не задано — по порядку' },
  ])('$name: меняется только порядок строк, не итоги', ({ newestFirst, expected }) => {
    const { root } = renderLedger(format, markStyle, SAMPLE, undefined, { newestFirst });
    expect(shownTotals(root, format)).toEqual(expected);
    // Крупно/подсвечена всё равно последняя по времени сдача, где бы она ни стояла.
    if (format === 'paper') {
      expect([...root.querySelectorAll('.paper__total--last')].map((n) => n.textContent)).toEqual(['534', '-38']);
    } else {
      expect(handNo(root.querySelector('.ledger__row--last')!)).toBe('3');
      const numbers = [...root.querySelectorAll('.ledger__row:not(.ledger__row--head):not(.ledger__row--next)')].map(handNo);
      expect(numbers).toEqual(newestFirst ? ['3', '2', '1'] : ['1', '2', '3']);
    }
  });

  it('при любом порядке нажатие открывает ту самую сдачу', async () => {
    const onRowClick = vi.fn();
    const { getAllByRole } = renderLedger(format, markStyle, SAMPLE, onRowClick, { newestFirst: true });
    await userEvent.click(getAllByRole('button', { name: 'Сдача 1, исправить' })[0]!);
    expect(onRowClick.mock.calls[0]![0]).toMatchObject({ index: 0, totals: { A: 160, B: 62 } });
  });

  /**
   * Пометки «сдавали»: в какой сдаче (номер) и у какой команды — как бы они ни выглядели.
   * Значком: значок/тег/буква у пары. Фоном: подложка ячейки. Обводкой: рамка ячейки.
   * Стрелкой: ‹ или › у номера сдачи. Номером сбоку: номер сдачи стоит со стороны сдававших.
   * «Как на бумаге»: фон и обводка — на строке итога («обвели ручкой»), остальное — буква «с» у прибавки.
   */
  function dealerMarks(root: HTMLElement, style: DealerStyle): string[] {
    const at = (n: Element) => {
      const row = n.closest('.ledger__row')!;
      return `${handNo(row)}${row.children[1]!.contains(n) ? 'A' : 'B'}`;
    };
    if (format === 'paper') {
      const lineClass = style === 'tint' ? 'paper__line--tint' : style === 'outline' ? 'paper__line--outline' : null;
      return [...root.querySelectorAll('.paper__col')]
        .flatMap((col, c) =>
          [...col.querySelectorAll('.paper__line')].flatMap((line, i) => {
            const letter = / с$/.test(line.querySelector('.paper__delta')!.textContent!);
            // Способы не смешиваются: либо строка помечена классом, либо буква.
            if (lineClass) expect(letter).toBe(false);
            else expect(line.className).not.toMatch(/paper__line--(tint|outline)/);
            return (lineClass ? line.classList.contains(lineClass) : letter) ? [`${i + 1}${'AB'[c]}`] : [];
          }),
        )
        .sort();
    }
    if (style === 'tint') return [...root.querySelectorAll('.lcol--dealer')].map(at).sort();
    if (style === 'outline') return [...root.querySelectorAll('.lcol--outline')].map(at).sort();
    if (style === 'number') {
      expect(root.className).toContain('ledger--num-side');
      return [...root.querySelectorAll('.ledger__row:not(.ledger__row--head):not(.ledger__row--next)')]
        .map((row) => {
          const left = row.firstElementChild!.textContent!;
          const right = row.querySelector('.ledger__num--right')!.textContent!;
          // Номер ровно с одной стороны: слева — сдавали «Мы», справа — «Вы».
          expect([left !== '', right !== '']).toContain(true);
          expect(left !== '' && right !== '').toBe(false);
          return `${left || right}${left !== '' ? 'A' : 'B'}`;
        })
        .sort();
    }
    if (style === 'deck') {
      expect(root.className).toContain('ledger--num-side');
      // Значок карт у номера: слева — сдавали «Мы», в правой колонке — «Вы». Номер всегда слева.
      return [...root.querySelectorAll('.ledger__deck--num')]
        .map((d) => `${handNo(d.closest('.ledger__row')!)}${d.closest('.ledger__num--right') ? 'B' : 'A'}`)
        .sort();
    }
    if (style === 'arrow') {
      return [...root.querySelectorAll('.ledger__num .dealer-arrow')]
        .map((a) => {
          expect(a.getAttribute('aria-label')).toBe('сдавали');
          // Стрелка смотрит в сторону сдававших: ‹ — первая колонка, › — вторая.
          return `${handNo(a.closest('.ledger__row')!)}${a.textContent === '‹' ? 'A' : a.textContent === '›' ? 'B' : '?'}`;
        })
        .sort();
    }
    if (format === 'symbols') return [...root.querySelectorAll('.lcell__word.muted')].filter((n) => n.textContent === 'С').map(at).sort();
    if (isIconStyle(markStyle)) return [...root.querySelectorAll('[aria-label="сдавали"]')].map(at).sort();
    return [...root.querySelectorAll('.tag')].filter((n) => n.textContent === 'сдавали').map(at).sort();
  }
  /** Сколько на экране следов каждого способа — чтобы способы не смешивались. */
  const traces = (root: HTMLElement) => ({
    tint: root.querySelectorAll('.lcol--dealer').length,
    outline: root.querySelectorAll('.lcol--outline').length,
    arrow: root.querySelectorAll('.dealer-arrow').length,
    number: root.querySelector('.ledger__deck--num') ? 0 : root.querySelectorAll('.ledger__num--right').length,
    deck: root.querySelectorAll('.ledger__deck--num').length,
    icon: root.querySelectorAll('.mark[aria-label="сдавали"]').length + [...root.querySelectorAll('.tag, .lcell__word.muted')].filter((n) => ['сдавали', 'С'].includes(n.textContent!)).length,
  });

  it.each([undefined, 'off'] as const)('«кто сдавал» = %s — пометок нет', (dealerStyle) => {
    const { root } = renderLedger(format, markStyle, SAMPLE, undefined, { dealerStyle });
    expect(traces(root)).toEqual({ tint: 0, outline: 0, arrow: 0, number: 0, deck: 0, icon: 0 });
    expect(root.className).not.toContain('ledger--num-side');
    expect(root.textContent).not.toContain('сдавали');
    if (format === 'paper') expect(dealerMarks(root, 'icon')).toEqual([]);
  });

  it.each(DEALER_STYLES.filter((d) => d.id !== 'off').map((d) => d.id))('«кто сдавал» = %s: сдававшая пара отмечена в каждой сдаче — и только этим способом', (dealerStyle) => {
    for (const newestFirst of [false, true]) {
      const { root, unmount } = renderLedger(format, markStyle, SAMPLE, undefined, { dealerStyle, newestFirst });
      expect(dealerMarks(root, dealerStyle)).toEqual(['1A', '2B', '3A']);
      if (format !== 'paper') {
        expect(traces(root)).toEqual({ tint: 0, outline: 0, arrow: 0, number: 0, deck: 0, icon: 0, [dealerStyle]: 3 });
      }
      // Итоги от пометок не меняются.
      expect(shownTotals(root, format)).toEqual(newestFirst ? reversed : straight);
      if (!paper && markStyle === 'none' && dealerStyle === 'icon') {
        expect([...root.querySelectorAll('.tag')].map((t) => t.textContent).filter((t) => !t!.startsWith('−')).sort()).toEqual(['Б1', 'сдавали', 'сдавали', 'сдавали']);
      }
      unmount();
    }
  });

  it('после штрафа-пересдачи пометка «сдавали» остаётся у той же пары (правило по умолчанию)', () => {
    const { root } = renderLedger(format, markStyle, [hands.made(), hands.penalty(), hands.made()], undefined, { dealerStyle: 'icon' });
    expect(dealerMarks(root, 'icon')).toEqual(['1A', '2B', '3B']);
  });

  it.each([undefined, ...LEDGER_ALIGNS.map((a) => a.id)])('расположение цифр = %s: класс на записке, колонки пар размечены, содержимое то же', (align) => {
    const { root } = renderLedger(format, markStyle, SAMPLE, undefined, { align });
    expect(root.className).toContain(`ledger--align-${align ?? 'left'}`);
    expect(LEDGER_ALIGNS.filter((a) => root.classList.contains(`ledger--align-${a.id}`))).toHaveLength(1);
    // По колонке на пару в шапке и в каждой сдаче («Как на бумаге» — два столбика).
    const perTeam = format === 'paper' ? 1 : SAMPLE.length + 1;
    expect(root.querySelectorAll('.lcol--A')).toHaveLength(perTeam);
    expect(root.querySelectorAll('.lcol--B')).toHaveLength(perTeam);
    expect(shownTotals(root, format)).toEqual(straight);
  });
});

describe.each(MATRIX)('начальный счёт: формат $format × значки $markStyle', ({ format, markStyle }) => {
  const START = { A: 500, B: 300 };
  const list = [hands.made({ cardsA: 90 }), hands.made({ cardsA: 100 })]; // 590 : 372, 690 : 434

  /** Строки записки сверху вниз: 'начало' или номер сдачи; и итоги первой пары в них. */
  function lines(root: HTMLElement) {
    if (format === 'paper') {
      const col = root.querySelector('.paper__col')!;
      const all = [...col.querySelectorAll('.paper__line')];
      return { kinds: all.map((l) => (l.querySelector('.paper__delta') ? 'сдача' : 'начало')), totalsA: all.map((l) => l.querySelector('.paper__total')!.textContent) };
    }
    const rows = [...root.querySelectorAll('.ledger__row:not(.ledger__row--head):not(.ledger__row--next)')];
    const total = (row: Element) =>
      row.classList.contains('ledger__row--start')
        ? row.querySelector('.lcol--A .lcell__total')!.textContent
        : shownTotals(root, format).A[rows.filter((r) => !r.classList.contains('ledger__row--start')).indexOf(row)];
    return { kinds: rows.map((r) => (r.classList.contains('ledger__row--start') ? 'начало' : 'сдача')), totalsA: rows.map(total) };
  }

  it('без начального счёта строки «начало» нет', () => {
    const { root } = renderLedger(format, markStyle, list);
    expect(lines(root).kinds).toEqual(['сдача', 'сдача']);
    expect(root.querySelector('.ledger__row--start')).toBeNull();
  });

  it.each([
    { newestFirst: false, kinds: ['начало', 'сдача', 'сдача'], totalsA: ['500', '590', '690'] },
    { newestFirst: true, kinds: ['сдача', 'сдача', 'начало'], totalsA: ['690', '590', '500'] },
  ])('строка «начало» стоит перед первой сдачей (новые сверху: $newestFirst), итоги идут от неё', ({ newestFirst, kinds, totalsA }) => {
    const { root } = renderLedger(format, markStyle, list, undefined, { start: START, newestFirst });
    expect(lines(root)).toEqual({ kinds, totalsA });
    if (format !== 'paper') {
      const start = root.querySelector('.ledger__row--start')!;
      expect(start.textContent).toBe('0начало500начало300');
      // Начало — не сдача: его нельзя открыть на исправление.
      expect(start.tagName).toBe('DIV');
    }
  });

  it('прибавка первой сдачи считается от начального счёта, а не от нуля', () => {
    const { root } = renderLedger(format, markStyle, list, undefined, { start: START });
    if (format === 'paper') {
      expect([...root.querySelector('.paper__col')!.querySelectorAll('.paper__delta')].map((d) => d.textContent)).toEqual(['+90', '+100']);
    } else if (format === 'stacked' || format === 'side') {
      const first = root.querySelectorAll('.ledger__row:not(.ledger__row--head):not(.ledger__row--next):not(.ledger__row--start)')[0]!;
      expect(first.querySelector('.lcol--A .lcell__delta')!.textContent).toContain('+90');
      expect(first.querySelector('.lcol--B .lcell__delta')!.textContent).toContain('+72');
    }
    expect(root.textContent).not.toContain('+590');
  });

  it('партия только началась: вместо «Пока ни одной сдачи» — строка «начало»', () => {
    const { root, queryByText } = renderLedger(format, markStyle, [], undefined, { start: START });
    expect(queryByText('Пока ни одной сдачи')).toBeNull();
    expect(root.textContent).toContain('500');
    expect(root.textContent).toContain('300');
  });

  it('«номером сбоку»: у строки «начало» номера нет, сетка та же', () => {
    if (format === 'paper') return;
    const { root } = renderLedger(format, markStyle, list, undefined, { start: START, dealerStyle: 'number' });
    const start = root.querySelector('.ledger__row--start')!;
    expect(start.firstElementChild!.textContent).toBe('');
    expect(start.children).toHaveLength(root.querySelector('.ledger__row--head')!.children.length);
  });
});

describe.each(MATRIX)('пометка победы: формат $format × значки $markStyle', ({ format, markStyle }) => {
  /** Где стоит пометка победы: номер сдачи и пара. Кубок, слово «победа» или ★ на бумаге. */
  function winMarks(root: HTMLElement, newestFirst = false): string[] {
    if (format === 'paper') {
      // На бумаге у строк нет номеров — считаем по месту в столбике.
      return [...root.querySelectorAll('.paper__col')].flatMap((col, c) => {
        const lines = [...col.querySelectorAll('.paper__delta')];
        return lines.flatMap((d, i) => (d.textContent!.includes('★') ? [`${newestFirst ? lines.length - i : i + 1}${'AB'[c]}`] : []));
      });
    }
    const nodes = isIconStyle(markStyle) ? [...root.querySelectorAll('[aria-label="победа"]')] : [...root.querySelectorAll('.tag')].filter((n) => n.textContent === 'победа');
    return nodes.map((n) => {
      const row = n.closest('.ledger__row')!;
      return `${handNo(row)}${row.children[1]!.contains(n) ? 'A' : 'B'}`;
    });
  }

  /** Пометка «проиграли» (грустный смайлик или слово): номер сдачи и пара. На бумаге и в «Символами» её нет. */
  function loseMarks(root: HTMLElement): string[] {
    const nodes = isIconStyle(markStyle) ? [...root.querySelectorAll('[aria-label="проиграли"]')] : [...root.querySelectorAll('.tag')].filter((n) => n.textContent === 'проиграли');
    return nodes.map((n) => {
      const row = n.closest('.ledger__row')!;
      return `${handNo(row)}${row.children[1]!.contains(n) ? 'A' : 'B'}`;
    });
  }
  const cellsHaveMarks = format !== 'paper' && format !== 'symbols';

  it('победителя нет — пометок победы и поражения нет', () => {
    const { root } = renderLedger(format, markStyle);
    expect(winMarks(root)).toEqual([]);
    expect(loseMarks(root)).toEqual([]);
    expect(root.textContent).not.toMatch(/победа|проиграли|★/);
  });

  it.each([false, true])('у проигравших на той же последней сдаче — «проиграли» (новые сверху: %s)', (newestFirst) => {
    const { root } = renderLedger(format, markStyle, SAMPLE, undefined, { target: 301, newestFirst });
    expect(loseMarks(root)).toEqual(cellsHaveMarks ? ['3B'] : []);
  });

  // В образце «Мы» проходят 301 уже во второй сдаче, но пометка — всегда на последней строке.
  it.each([false, true])('победили «Мы» (новые сверху: %s) — одна пометка, на последней сдаче у победителей', (newestFirst) => {
    const { root } = renderLedger(format, markStyle, SAMPLE, undefined, { target: 301, newestFirst });
    // «Символами» пометки не рисует вовсе — победу там видно только по шапке записки.
    expect(winMarks(root, newestFirst)).toEqual(format === 'symbols' ? [] : ['3A']);
  });

  it('победили «Вы» — пометка в их колонке', () => {
    const { root } = renderLedger(format, markStyle, [hands.made({ playing: 'B', cardsA: 0 }), hands.made({ playing: 'B', cardsA: 0 })], undefined, { target: 301 });
    expect(winMarks(root)).toEqual(format === 'symbols' ? [] : ['2B']);
  });
});

describe('записка: содержимое клеток по форматам', () => {
  const cellsOf = (format: LedgerFormat, list: Partial<HandInput>[], markStyle: MarkStyle = 'words') => {
    const { root } = renderLedger(format, markStyle, list);
    return [...root.querySelectorAll('.ledger__row:not(.ledger__row--head):not(.ledger__row--next)')].map((r) => [...r.children].map((c) => c.textContent));
  };

  it('stacked: прибавка над итогом', () => {
    expect(cellsOf('stacked', [hands.made(), hands.bait()])).toEqual([
      ['1', '+100100', '+6262'],
      ['2', '0 (50)Б1100', '+162224'],
    ]);
  });

  it('side: итог и прибавка рядом, пометки отдельной строкой', () => {
    expect(cellsOf('side', [hands.made(), hands.bait()])).toEqual([
      ['1', '100+100', '62+62'],
      ['2', '1000 (50)Б1', '224+162'],
    ]);
  });

  it('classic: очки за сдачу и «= итог», штраф отдельным тегом', () => {
    expect(cellsOf('classic', [hands.made(), hands.ski()])).toEqual([
      ['1', '100= 100', '62= 62'],
      ['2', '162= 262', '0лыжа−100= -38'],
    ]);
  });

  it('третий бэйт: в записке видно −100', () => {
    const three = [hands.bait(), hands.bait(), hands.bait()];
    expect(cellsOf('stacked', three)[2]).toEqual(['3', '−100Б3-100', '+162486']);
    expect(cellsOf('classic', three)[2]).toEqual(['3', '0 (50)Б3−100= -100', '162= 486']);
  });

  it('висяк: «вис. 81» у играющих', () => {
    expect(cellsOf('stacked', [hands.hanging()])[0]).toEqual(['1', 'вис. 810', '+8181']);
    expect(cellsOf('classic', [hands.hanging()])[0]).toEqual(['1', 'вис. 81= 0', '81= 81']);
  });

  it('symbols: как на бумаге — у каждой пары одна строка знаков, нажатие на знак открывает его сдачу', () => {
    const onRowClick = vi.fn();
    const { root } = renderLedger('symbols', 'playful', SAMPLE, onRowClick);
    const rows = [...root.querySelectorAll('.sym__row')];
    expect(rows).toHaveLength(2);
    expect(rows[0]!.querySelector('.sym__name')!.textContent).toBe('Мы');
    expect(rows[0]!.querySelectorAll('.sym__glyph').length).toBeGreaterThan(0);
    // Подпись строки — итог пары.
    expect(rows[0]!.getAttribute('aria-label')).toMatch(/^Мы: \d+$/);
    // Последняя сдача выделена.
    expect(root.querySelector('.sym__glyph--new')).not.toBeNull();
    (rows[0]!.querySelector('button.sym__glyph') as HTMLButtonElement).click();
    expect(onRowClick).toHaveBeenCalledTimes(1);
    expect(root.querySelector('.ledger__row')).toBeNull();
  });

  it('paper: последний итог крупно, рядом прибавка с бэйтом', () => {
    const { root } = renderLedger('paper', 'fill');
    const [a, b] = [...root.querySelectorAll('.paper__col')];
    expect(a!.querySelectorAll('.paper__total--last')).toHaveLength(1);
    expect(a!.querySelector('.paper__total--last')!.textContent).toBe('534');
    expect([...b!.querySelectorAll('.paper__delta')].map((d) => d.textContent)).toEqual(['+62', '0 (102) Б1', '−100']);
  });

  it('последняя сдача подсвечена (и подсветку можно выключить)', () => {
    const m = match(SAMPLE);
    const on = render(<Ledger match={m} state={computeMatch(m)} markStyle="words" />);
    expect(on.container.querySelectorAll('.ledger__row--last')).toHaveLength(1);
    on.unmount();
    const off = render(<Ledger match={m} state={computeMatch(m)} markStyle="words" highlightLast={false} />);
    expect(off.container.querySelectorAll('.ledger__row--last')).toHaveLength(0);
  });
});

describe('«За слово» номером игры', () => {
  it('в записке нет пометок терца, полтины, беллы — комбинации подобраны приложением', async () => {
    const { cellMarks } = await import('./Ledger');
    const m = match([hands.made({ combos: { A: ['terz', 'fifty'], B: [] }, bella: 'A', wordGame: true })]);
    const row = computeMatch(m).rows[0]!;
    expect(cellMarks(row, 'A', m.hands[0]!.input).map((x) => x.kind)).toEqual([]);
    const plain = match([hands.made({ combos: { A: ['terz'], B: [] }, bella: 'A' })]);
    expect(cellMarks(computeMatch(plain).rows[0]!, 'A', plain.hands[0]!.input).map((x) => x.kind)).toEqual(['terz', 'bella']);
  });
});
