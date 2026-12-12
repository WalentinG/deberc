// «Поделиться» на экране итогов: картинка, которая выглядит как сам экран — кубок, итог, победитель, счёт, расчёт,
// серия, статистика пар (пометки — как в записке, по настройке «Значки»), ачивки и график партии.
// Без списка сдач (он — у «Поделиться» из записки, imageModel.ts).
// Чистые функции: партия → что написано (endImageContent, то же, что на экране, — endSummary) → где стоит (layoutEndImage).
// Рисует тот же рисовальщик (paintImage.ts) цветами текущей темы.

import { ACHIEVEMENT_ICONS } from '../components/achievementIcons';
import {
  CHART_BANDS,
  chartEventKinds,
  chartGeometry,
  chartLineColor,
  endSummary,
  statMarkStyle,
  type EndChart,
  type EndMark,
  type EndSummary,
  type EndTeam,
} from '../components/endSummary';
import { DEFAULT_MARK_STYLE, ICONS, MARK_NAMES, MARK_TONES, type MarkStyle, type MarkTone } from '../components/marks/icons';
import { LAUREL_SVG } from '../components/Laurel';
import type { Match, TeamId } from '../domain/types';
import { t } from '../i18n';
import { IMAGE_SIGNATURE, IMAGE_WIDTH, type ColorToken, type ImageItem, type ShareImageModel, type TextItem } from './imageModel';

export interface EndImageContent extends EndSummary {
  /** «Партия окончена» — как заголовок экрана. */
  title: string;
  signature: string;
  /** Набор значков из настройки «Значки» — как в записке. */
  markStyle: MarkStyle;
}

export function endImageContent(match: Match, matches: readonly Match[], now: number, markStyle: MarkStyle = DEFAULT_MARK_STYLE): EndImageContent {
  return { ...endSummary(match, matches, now), title: t('Партия окончена'), signature: IMAGE_SIGNATURE, markStyle };
}

// Раскладка — крупнее экрана примерно в 2,5 раза, те же карточки и цвета.
const PAD = 56;
const CARD_PAD = 44;
const GAP = 28;
const COL_PAD = 32;
const CHIP_H = 56;
/** Пометка записки на картинке: высота «таблетки» и значок в ней. */
const MARK_H = 48;
const MARK_ICON = 34;
/** График: высота области, зазор между колонками сдач и кант пары у верхнего края полоски. */
const CHART_H = 440;
const BAND_GAP = 4;
const BAND_CAP = 7;

/** Тон пометки (как в записке) → подложка и цвет значка. */
const TONE_FILL: Record<MarkTone, ColorToken> = {
  neutral: 'track',
  danger: 'dangerSoft',
  warning: 'warningSoft',
  success: 'successSoft',
  accent: 'accentSoft',
};
const TONE_COLOR: Record<MarkTone, ColorToken> = { neutral: 'text', danger: 'danger', warning: 'warning', success: 'success', accent: 'accent' };
/** Пометки, которые «словами» рисуются красной рамкой (как .tag--danger в записке). */
const WORD_DANGER = new Set(['bait', 'ski', 'penalty']);
/** Ширину текста без canvas не измерить — оцениваем (рисовальщик ужмёт, если не влезет). */
const textW = (text: string, size: number) => Math.ceil(text.length * size * 0.56);

type TextArgs = Partial<TextItem> & Pick<TextItem, 'x' | 'y' | 'text' | 'size'>;
const textItem = (over: TextArgs, maxWidth: number): TextItem => ({
  kind: 'text',
  weight: 400,
  color: 'text',
  align: 'left',
  font: 'body',
  maxWidth,
  ...over,
});

/** Пометка записки «значок ×N» (или «слово ×N»): ширина — для переноса строк. */
function markChipWidth(mark: EndMark, style: MarkStyle): number {
  const pill = style === 'words' ? textW(t(MARK_NAMES[mark.kind]), 26) + 24 : MARK_ICON + 20;
  return pill + 8 + textW(mark.value, 30);
}

function markChip(mark: EndMark, style: MarkStyle, x: number, y: number): ImageItem[] {
  const items: ImageItem[] = [];
  let pill: number;
  if (style === 'words' || style === 'none') {
    const word = t(MARK_NAMES[mark.kind]);
    pill = textW(word, 26) + 24;
    const danger = WORD_DANGER.has(mark.kind);
    items.push({ kind: 'rect', x, y: y + 4, w: pill, h: MARK_H - 8, radius: 12, ...(danger ? { stroke: 'danger' as const } : { fill: 'accentSoft' as const }) });
    items.push(textItem({ x: x + pill / 2, y: y + 33, text: word, size: 26, weight: 700, align: 'center', color: danger ? 'danger' : 'text' }, pill - 12));
  } else {
    const tone = MARK_TONES[style][mark.kind];
    pill = MARK_ICON + 20;
    items.push({ kind: 'rect', x, y, w: pill, h: MARK_H, radius: MARK_H / 2, fill: TONE_FILL[tone] });
    items.push({ kind: 'svg', svg: ICONS[style][mark.kind], x: x + 10, y: y + (MARK_H - MARK_ICON) / 2, size: MARK_ICON, color: TONE_COLOR[tone] });
  }
  items.push(textItem({ x: x + pill + 8, y: y + 35, text: mark.value, size: 30, weight: 700, font: 'num' }, textW(mark.value, 30) + 20));
  return items;
}

/** График партии в карточке: события полосками (под линиями), линии пар, цель пунктиром, легенда. Возвращает низ. */
function chartItems(chart: EndChart, names: Record<TeamId, string>, x: number, y: number, w: number): { items: ImageItem[]; bottom: number } {
  const items: ImageItem[] = [];
  const labels = [...chart.y.ticks.map(String), String(chart.target ?? '')];
  const left = Math.max(...labels.map((l) => textW(l, 26))) + 22;
  const frame = { width: w, height: CHART_H, left, right: 110, top: 30, bottom: 56 };
  const g = chartGeometry(chart, frame, BAND_GAP);
  const X = (v: number) => x + v;
  const Y = (v: number) => y + v;
  const { x0, x1, y1 } = g.plot;

  // Полоски событий — первыми, под сеткой и линиями; кант сверху — цветом линии пары.
  for (const b of g.bands) {
    const { color, alpha } = CHART_BANDS[b.kind];
    items.push({ kind: 'rect', x: X(b.x), y: Y(b.y), w: b.w, h: b.h, radius: 0, fill: color, alpha });
    const inset = Math.min(1.5, b.w / 6);
    items.push({ kind: 'rect', x: X(b.x + inset), y: Y(b.y), w: b.w - 2 * inset, h: BAND_CAP, radius: BAND_CAP / 2, fill: chartLineColor(chart, b.team) });
  }

  for (const tick of g.yTicks) {
    items.push({ kind: 'line', x1: X(x0), y1: Y(tick.y), x2: X(x1), y2: Y(tick.y), color: tick.value === 0 ? 'border' : 'separator', width: 2 });
    items.push(textItem({ x: X(x0 - 14), y: Y(tick.y + 9), text: String(tick.value), size: 26, color: 'hint', align: 'right', font: 'num' }, left - 14));
  }
  if (g.target) {
    items.push({ kind: 'line', x1: X(x0), y1: Y(g.target.y), x2: X(x1), y2: Y(g.target.y), color: 'hint', width: 2, dash: [12, 12], alpha: 0.7 });
    items.push(textItem({ x: X(x0 - 14), y: Y(g.target.y + 9), text: String(g.target.value), size: 26, weight: 700, color: 'hint', align: 'right', font: 'num' }, left - 14));
  }
  for (const tick of g.xTicks) {
    items.push(textItem({ x: X(tick.x), y: Y(y1 + 40), text: String(tick.value), size: 26, color: 'hint', align: 'center', font: 'num' }, 80));
  }

  const order: TeamId[] = chart.winner === 'B' ? ['A', 'B'] : ['B', 'A'];
  const last = chart.series.A.length - 1;
  const endY = { A: g.lines.A[last]![1], B: g.lines.B[last]![1] };
  if (Math.abs(endY.A - endY.B) < 34) {
    const up: TeamId = chart.series.A[last]! >= chart.series.B[last]! ? 'A' : 'B';
    const mid = (endY.A + endY.B) / 2;
    endY[up] = mid - 17;
    endY[up === 'A' ? 'B' : 'A'] = mid + 17;
  }
  for (const team of order) {
    const color = chartLineColor(chart, team);
    const main = color !== 'hint';
    items.push({ kind: 'polyline', points: g.lines[team].map(([px, py]) => [X(px), Y(py)]), color, width: main ? 6 : 4.5, alpha: main ? 1 : 0.75 });
    const [ex, ey] = g.lines[team][last]!;
    items.push({ kind: 'circle', x: X(ex), y: Y(ey), r: 9, fill: color, stroke: 'surface', strokeWidth: 4 });
    const value = String(chart.series[team][last]);
    items.push(textItem({ x: X(ex + 18), y: Y(endY[team] + 10), text: value, size: 30, weight: 700, font: 'num' }, frame.right - 20));
  }
  // Легенда: пары (цвет линии) и какие события были — по центру строкой.
  const kinds = chartEventKinds(chart);
  type Key = { width: number; draw: (kx: number, ky: number) => void };
  const keys: Key[] = [];
  for (const team of [...order].reverse()) {
    const name = names[team];
    const color = chartLineColor(chart, team);
    keys.push({
      width: 40 + 10 + textW(name, 26),
      draw: (kx, ky) => {
        items.push({ kind: 'line', x1: kx, y1: ky - 9, x2: kx + 40, y2: ky - 9, color, width: 6 });
        items.push(textItem({ x: kx + 50, y: ky, text: name, size: 26, color: 'hint' }, textW(name, 26) + 30));
      },
    });
  }
  for (const k of kinds) {
    const word = t(MARK_NAMES[k]);
    const { color, alpha } = CHART_BANDS[k];
    keys.push({
      width: 26 + 10 + textW(word, 26),
      draw: (kx, ky) => {
        items.push({ kind: 'rect', x: kx, y: ky - 28, w: 26, h: 32, radius: 5, fill: color, alpha });
        items.push(textItem({ x: kx + 36, y: ky, text: word, size: 26, color: 'hint' }, textW(word, 26) + 30));
      },
    });
  }
  const GAPX = 34;
  let ky = y + CHART_H + 44;
  // Переносим по строкам, каждую строку — по центру.
  let row: Key[] = [];
  const flush = () => {
    const total = row.reduce((sum, k) => sum + k.width, 0) + GAPX * (row.length - 1);
    let kx = x + (w - total) / 2;
    for (const k of row) {
      k.draw(kx, ky);
      kx += k.width + GAPX;
    }
    row = [];
  };
  let rowW = 0;
  for (const key of keys) {
    if (row.length > 0 && rowW + GAPX + key.width > w) {
      flush();
      ky += 44;
      rowW = 0;
    }
    rowW += (row.length > 0 ? GAPX : 0) + key.width;
    row.push(key);
  }
  flush();
  return { items, bottom: ky + 8 };
}

/** Секция пары: возвращает её содержимое (без подложки) и высоту. x, y — левый верхний угол секции. */
function teamColumn(team: EndTeam, x: number, y: number, w: number, style: MarkStyle): { items: ImageItem[]; height: number } {
  const items: ImageItem[] = [];
  const x0 = x + COL_PAD;
  const x1 = x + w - COL_PAD;
  const inner = x1 - x0;
  const text = (over: TextArgs) => items.push(textItem(over, inner));
  let cy = y + COL_PAD;

  // Название пары.
  cy += 42;
  text({ x: x0, y: cy, text: team.name, size: 42, weight: 700, color: team.winner ? 'success' : 'text' });

  // «Сыграли игр 3 из 4» и полоска.
  cy += 56;
  text({ x: x0, y: cy, text: t('Сыграли игр'), size: 28, color: 'hint', maxWidth: inner - 130 });
  text({ x: x1, y: cy, text: team.played.text, size: 34, weight: 700, align: 'right', font: 'num', maxWidth: 130 });
  cy += 20;
  items.push({ kind: 'rect', x: x0, y: cy, w: inner, h: 12, radius: 6, fill: 'track' });
  const share = team.played.of > 0 ? team.played.made / team.played.of : 0;
  if (share > 0) items.push({ kind: 'rect', x: x0, y: cy, w: Math.max(12, inner * share), h: 12, radius: 6, fill: 'success' });
  cy += 12 + 28;

  // Пометки — как в записке: «значок ×N» в строку, с переносом.
  if (team.marks.length > 0) {
    let cx = x0;
    for (const mark of team.marks) {
      const w = markChipWidth(mark, style);
      if (cx > x0 && cx + w > x1) {
        cx = x0;
        cy += MARK_H + 12;
      }
      items.push(...markChip(mark, style, cx, cy));
      cx += w + 22;
    }
    cy += MARK_H + 8;
  }

  // «За слово» и лучшая сдача — тихими строками.
  const line = (label: string, value: string) => {
    cy += 40;
    text({ x: x0, y: cy, text: label, size: 28, color: 'hint', maxWidth: inner - 150 });
    text({ x: x1, y: cy, text: value, size: 30, weight: 700, align: 'right', font: 'num', maxWidth: 150 });
  };
  cy += 4;
  line(t('За слово'), String(team.wordPoints));
  line(t('Лучшая сдача'), team.best ? `${team.best.points} №${team.best.no}` : '—');

  // Ачивки — значками-«таблетками», переносятся на следующую строку.
  if (team.achievements.length > 0) {
    cy += 28;
    let cx = x0;
    for (const a of team.achievements) {
      // Ширину текста здесь не измерить (нет canvas) — оцениваем; рисовальщик ужмёт, если не влезет.
      const chipW = Math.min(inner, 54 + Math.ceil(a.title.length * 17) + 22);
      if (cx > x0 && cx + chipW > x1) {
        cx = x0;
        cy += CHIP_H + 12;
      }
      items.push({ kind: 'rect', x: cx, y: cy, w: chipW, h: CHIP_H, radius: CHIP_H / 2, fill: a.soft ? 'track' : 'accentSoft' });
      items.push({ kind: 'svg', svg: ACHIEVEMENT_ICONS[a.icon], x: cx + 14, y: cy + 12, size: 32, color: a.soft ? 'hint' : 'accent' });
      items.push(textItem({ x: cx + 54, y: cy + 38, text: a.title, size: 28, weight: 600 }, chipW - 54 - 18));
      cx += chipW + 12;
    }
    cy += CHIP_H;
  }

  return { items, height: cy + COL_PAD - y };
}

export function layoutEndImage(c: EndImageContent): ShareImageModel {
  const W = IMAGE_WIDTH;
  const items: ImageItem[] = [];
  const left = PAD;
  const right = W - PAD;
  const inner = right - left;
  const mid = W / 2;
  const col = { A: left + inner / 4, B: right - inner / 4 };
  const half = inner / 2 - CARD_PAD - 40;
  let y = PAD;

  const text = (over: TextArgs) => items.push(textItem(over, inner - 2 * CARD_PAD));
  /** Карточка: подложка рисуется раньше содержимого, а высота известна только после него. */
  const card = (top: number, fill: (y0: number) => number): number => {
    const at = items.length;
    const bottom = fill(top + CARD_PAD) + CARD_PAD;
    items.splice(at, 0, { kind: 'rect', x: left, y: top, w: inner, h: bottom - top, radius: 36, fill: 'surface', stroke: 'border' });
    return bottom;
  };

  // --- Заголовок и победитель: как на экране — золотой лавровый венок, внутри «ПОБЕДА» и имя ---
  y += 34;
  text({ x: mid, y, text: c.title, size: 34, weight: 700, color: 'hint', align: 'center' });
  if (c.winner) {
    const S = 420; // сторона квадрата, в который вписан венок (сам венок ниже: 200×170)
    y += 10;
    items.push({ kind: 'svg', svg: LAUREL_SVG, x: mid - S / 2, y, size: S, color: 'warning' });
    const cy = y + S / 2;
    const name = `«${c.names[c.winner]}»`;
    const size = wreathNameSize(c.names[c.winner]);
    // Как на экране: в венке «ПОБЕДА», имя и очки победителей зелёным; под венком — очки проигравших и их имя.
    text({ x: mid, y: cy - 62, text: t('Победа').toUpperCase(), size: 28, weight: 700, color: 'hint', align: 'center', maxWidth: 270 });
    text({ x: mid, y: cy - 14 + Math.round(size * 0.5), text: name, size, weight: 800, align: 'center', maxWidth: 290 });
    text({ x: mid, y: cy + 92, text: String(c.totals[c.winner]), size: 84, weight: 800, color: 'success', align: 'center', font: 'num', maxWidth: 290 });
    y += S - 10;
    const loser: TeamId = c.winner === 'A' ? 'B' : 'A';
    // Очки проигравших — чуть мельче очков победителей в венке (84).
    y += 80;
    text({ x: mid, y, text: String(c.totals[loser]), size: 72, weight: 800, align: 'center', font: 'num', maxWidth: inner });
    y += 48;
    text({ x: mid, y, text: c.names[loser], size: 34, weight: 600, color: 'hint', align: 'center', maxWidth: inner });
  } else {
    y += 100;
    text({ x: mid, y, text: c.status, size: 76, weight: 800, align: 'center' });
  }
  if (c.facts) {
    y += 56;
    text({ x: mid, y, text: c.facts, size: 32, color: 'hint', align: 'center' });
  }

  // --- Счёт (без победителя — он и так в венке и под ним) ---
  if (!c.winner) y = card(y + 44, (y0) => {
    let cy = y0 + 36;
    for (const team of ['A', 'B'] as const) {
      const win = c.winner === team;
      text({ x: col[team], y: cy, text: c.names[team], size: 38, weight: 600, color: win ? 'success' : 'hint', align: 'center', maxWidth: half });
    }
    cy += 140;
    for (const team of ['A', 'B'] as const) {
      const win = c.winner === team;
      text({ x: col[team], y: cy, text: String(c.totals[team]), size: 132, weight: 800, color: win ? 'success' : 'text', align: 'center', font: 'num', maxWidth: half });
    }
    text({ x: mid, y: cy - 22, text: ':', size: 64, color: 'hint', align: 'center', maxWidth: 40 });
    return cy + 12;
  });

  // --- Расчёт ---
  if (c.settlement) {
    const s = c.settlement;
    y = card(y + GAP, (y0) => {
      let cy = y0 + 28;
      text({ x: mid, y: cy, text: t('Расчёт'), size: 28, weight: 600, color: 'hint', align: 'center' });
      cy += s.settled ? 58 : 50;
      text({ x: mid, y: cy, text: s.main, size: s.settled ? 46 : 34, weight: s.settled ? 700 : 400, align: 'center' });
      for (const line of s.lines) {
        cy += 44;
        text({ x: mid, y: cy, text: line, size: 28, color: 'hint', align: 'center' });
      }
      return cy + 6;
    });
  }

  // --- Серия ---
  if (c.series) {
    const s = c.series;
    y = card(y + GAP, (y0) => {
      let cy = y0 + 28;
      text({ x: mid, y: cy, text: s.label, size: 28, weight: 600, color: 'hint', align: 'center' });
      cy += 58;
      text({ x: mid, y: cy, text: s.score, size: 46, weight: 700, align: 'center' });
      for (const total of s.totals) {
        cy += 52;
        text({ x: mid, y: cy, text: total.main, size: 36, weight: 700, align: 'center' });
        if (total.perPlayer) {
          cy += 42;
          text({ x: mid, y: cy, text: total.perPlayer, size: 28, color: 'hint', align: 'center' });
        }
      }
      return cy + 6;
    });
  }

  // --- Статистика: по секции на пару, рядом; победители слева ---
  y += GAP + 44;
  text({ x: left + 8, y, text: t('Статистика'), size: 30, weight: 600, color: 'hint' });
  y += 24;
  const colW = (inner - GAP) / 2;
  const markStyle = statMarkStyle(c.markStyle);
  const columns = c.teams.map((team, i) => teamColumn(team, left + i * (colW + GAP), y, colW, markStyle));
  const colH = Math.max(...columns.map((col) => col.height));
  columns.forEach((column, i) => {
    items.push({ kind: 'rect', x: left + i * (colW + GAP), y, w: colW, h: colH, radius: 36, fill: 'surface', stroke: 'border' });
    items.push(...column.items);
  });
  y += colH;

  // --- График партии ---
  if (c.chart) {
    const chart = c.chart;
    y += GAP + 44;
    text({ x: left + 8, y, text: t('График партии'), size: 30, weight: 600, color: 'hint' });
    y += 24;
    y = card(y, (y0) => {
      const drawn = chartItems(chart, c.names, left + CARD_PAD - 12, y0 - 8, inner - 2 * CARD_PAD + 24);
      items.push(...drawn.items);
      return drawn.bottom - 8;
    });
  }

  // --- Подпись ---
  y += 60;
  text({ x: mid, y, text: c.signature, size: 26, weight: 600, color: 'hint', align: 'center' });
  y += PAD - 16;

  const score = `${c.names.A} ${c.totals.A} : ${c.totals.B} ${c.names.B}`;
  return { width: W, height: Math.round(y), background: 'bg', items, alt: `${score}. ${c.status}` };
}

/** Партия → готовая к рисованию картинка итогов. matches и now нужны для блока «Серия». */
export const endImageModel = (match: Match, matches: readonly Match[], now: number, markStyle?: MarkStyle): ShareImageModel =>
  layoutEndImage(endImageContent(match, matches, now, markStyle));

/** Размер имени в венке на картинке: длинное — мельче (как на экране итогов). */
function wreathNameSize(name: string): number {
  const n = [...name].length;
  return n <= 5 ? 76 : n <= 8 ? 60 : n <= 11 ? 46 : 36;
}
