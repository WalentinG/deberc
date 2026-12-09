// «Записка картинкой»: партия → модель картинки (что и где рисовать, все тексты).
// Чистые функции: ни canvas, ни DOM. Рисует модель отдельный рисовальщик (paintImage.ts) — он ничего не решает.
// Очки не считаются заново: всё берётся из computeMatch / matchStats / settlement / achievements.

import { achievementDef, achievements } from '../domain/achievements';
import { computeMatch } from '../domain/scoring';
import { settlement } from '../domain/stake';
import type { Match, TeamId } from '../domain/types';
import { baitsCount, handsCount, presetName, settlementText, stakeSummary } from '../format';
import { t } from '../i18n';
import { handNotes } from '../shareText';
import type { ThemeTokens } from '../themes/themes';

/** Сколько последних сдач помещается на картинке; остальные — строкой «… ещё N». */
export const IMAGE_MAX_HANDS = 15;
/** Ширина картинки в пикселях. Высота зависит от содержимого. */
export const IMAGE_WIDTH = 1080;
export const IMAGE_SIGNATURE = 'Deberts Notes';

// ---------------------------------------------------------------------------------------------
// 1. Содержимое: какие слова и числа попадут на картинку.
// ---------------------------------------------------------------------------------------------

/** Цвет счёта пары в строке сдачи — как в записке: сыграли / бэйт / висяк. */
export type HandTone = 'made' | 'bait' | 'hanging' | null;

export interface ImageHandRow {
  /** Номер сдачи с единицы. */
  no: number;
  totals: Record<TeamId, number>;
  /** Прибавка за сдачу со знаком: «+100», «−100», «0». */
  delta: Record<TeamId, string>;
  /** Как сыграла пара, которая играла (у соперников — null). */
  tone: Record<TeamId, HandTone>;
  /** Пометки словами: «Б1 Мы · лыжа Вы». */
  note: string;
}

export interface ShareImageContent {
  names: Record<TeamId, string>;
  totals: Record<TeamId, number>;
  winner: TeamId | null;
  /** «Победа «Мы»» / «Партия идёт» / «Партия завершена». */
  status: string;
  /** «до 1001 · Клабор · 12 сдач». */
  meta: string;
  /** «2 бэйта» — под счётом каждой пары. */
  baits: Record<TeamId, string>;
  /** «висяк Мы 81» — если очки висят. */
  hanging: string | null;
  /** Строка расчёта, если играли на интерес: итог («Вы → Мы: 64 грн (по 32 грн с игрока)») или условия. */
  settlement: string | null;
  /** Ачивки: по строке на пару, у которой они есть. */
  achievements: { team: string; titles: string[] }[];
  /** Начальный счёт («начало 300 : 120») — если партию продолжили с бумаги и все сдачи поместились. */
  start: string | null;
  /** «… ещё 5» — столько ранних сдач не поместилось. */
  more: string | null;
  /** Последние сдачи (не больше IMAGE_MAX_HANDS), от ранних к поздним. */
  hands: ImageHandRow[];
  signature: string;
}

const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

export function shareImageContent(match: Match): ShareImageContent {
  const state = computeMatch(match);
  const { teams, rules } = match;
  const finished = match.finishedAt !== null;
  const status = !finished ? t('Партия идёт') : state.winner ? t(`Победа «${teams[state.winner].name}»`) : t('Партия завершена');

  // Расчёт: в законченной партии с победителем — кто кому сколько; иначе — условия, на которых играют.
  let settlementLine: string | null = null;
  if (match.stake) {
    const settled = settlement(match, state);
    if (settled) {
      const text = settlementText(settled, match.stake, teams);
      settlementLine = `${t('расчёт')}: ${text.main} (${text.perPlayer})`;
    } else {
      settlementLine = `${t('расчёт')}: ${stakeSummary(match.stake)}`;
    }
  }

  const earned = achievements(match);
  const order: TeamId[] = state.winner === 'B' ? ['B', 'A'] : ['A', 'B'];

  const hidden = Math.max(0, state.rows.length - IMAGE_MAX_HANDS);
  const hands = state.rows.slice(hidden).map((row): ImageHandRow => {
    const prev = row.index > 0 ? state.rows[row.index - 1]!.totals : state.start;
    const { outcome } = row.result;
    const tone: HandTone = outcome === 'bait' ? 'bait' : outcome === 'hanging' ? 'hanging' : outcome === 'penalty' ? null : 'made';
    // Наследие: старая сдача с досрочным закрытием — заслуга закрывших, а не обязательно игравших.
    const toneTeam = outcome === 'closed' ? (match.hands[row.index]!.input.closing?.team ?? row.playing) : row.playing;
    return {
      no: row.index + 1,
      totals: { ...row.totals },
      delta: { A: signed(row.totals.A - prev.A), B: signed(row.totals.B - prev.B) },
      tone: { A: toneTeam === 'A' ? tone : null, B: toneTeam === 'B' ? tone : null },
      note: handNotes(row, match.hands[row.index]!.input, teams).join(' · '),
    };
  });
  const hasStart = state.start.A !== 0 || state.start.B !== 0;

  return {
    names: { A: teams.A.name, B: teams.B.name },
    totals: { ...state.totals },
    winner: finished ? state.winner : null,
    status,
    meta: [`${t('до')} ${rules.target}`, presetName(rules), handsCount(match.hands.length)].join(' · '),
    baits: { A: baitsCount(state.baits.A), B: baitsCount(state.baits.B) },
    hanging: state.hanging ? `${t('висяк')} ${teams[state.hanging.team].name} ${state.hanging.points}` : null,
    settlement: settlementLine,
    achievements: order
      .filter((team) => earned[team].length > 0)
      .map((team) => ({ team: teams[team].name, titles: earned[team].map((id) => t(achievementDef(id).title)) })),
    start: hasStart && hidden === 0 && hands.length > 0 ? `${t('начало')} ${state.start.A} : ${state.start.B}` : null,
    more: hidden > 0 ? t(`… ещё ${hidden}`) : null,
    hands,
    signature: IMAGE_SIGNATURE,
  };
}

// ---------------------------------------------------------------------------------------------
// 2. Раскладка: где что стоит. Цвета — именами токенов темы, шрифты — ролями.
// ---------------------------------------------------------------------------------------------

export type ColorToken = keyof ThemeTokens;
/** body — шрифт интерфейса, num — шрифт цифр записки (из настроек «Вид записки»). */
export type FontRole = 'body' | 'num';

export interface TextItem {
  kind: 'text';
  /** Точка привязки по горизонтали (смысл зависит от align) и базовая линия текста. */
  x: number;
  y: number;
  text: string;
  size: number;
  weight: 400 | 600 | 700 | 800;
  color: ColorToken;
  align: 'left' | 'center' | 'right';
  font: FontRole;
  /** Шире не рисуем: рисовальщик уменьшает кегль, а если мало — обрезает с «…». */
  maxWidth: number;
}
export interface RectItem {
  kind: 'rect';
  x: number;
  y: number;
  w: number;
  h: number;
  radius: number;
  fill?: ColorToken;
  stroke?: ColorToken;
  /** Прозрачность 0–1 (по умолчанию 1): полоски событий на графике итогов. */
  alpha?: number;
}
export interface LineItem {
  kind: 'line';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: ColorToken;
  /** Толщина (по умолчанию 2). */
  width?: number;
  /** Пунктир: [штрих, пробел]. */
  dash?: [number, number];
  /** Прозрачность 0–1 (по умолчанию 1). */
  alpha?: number;
}
/** Ломаная (линия графика): скруглённые углы и концы. */
export interface PolylineItem {
  kind: 'polyline';
  points: [number, number][];
  color: ColorToken;
  width: number;
  alpha?: number;
}
/** Круг: точка на графике, подложка под значком. */
export interface CircleItem {
  kind: 'circle';
  x: number;
  y: number;
  r: number;
  fill: ColorToken;
  stroke?: ColorToken;
  strokeWidth?: number;
}
export interface IconItem {
  kind: 'icon';
  icon: 'trophy';
  /** Левый верхний угол и сторона квадрата. */
  x: number;
  y: number;
  size: number;
  color: ColorToken;
}
/** Значок из SVG-разметки (содержимое <svg viewBox="0 0 24 24">): пометки записки, ачивки. currentColor — color. */
export interface SvgItem {
  kind: 'svg';
  svg: string;
  /** Левый верхний угол и сторона квадрата. */
  x: number;
  y: number;
  size: number;
  color: ColorToken;
}
export type ImageItem = TextItem | RectItem | LineItem | IconItem | SvgItem | PolylineItem | CircleItem;

export interface ShareImageModel {
  width: number;
  height: number;
  background: ColorToken;
  /** В порядке рисования: подложки раньше текста. */
  items: ImageItem[];
  /** Описание картинки словами — для alt. */
  alt: string;
}

const PAD = 56; // поля картинки
const CARD_PAD = 44; // поля внутри карточки
const GAP = 28; // между карточками
const ROW = 68; // высота строки сдачи

export function layoutShareImage(c: ShareImageContent): ShareImageModel {
  const W = IMAGE_WIDTH;
  const items: ImageItem[] = [];
  const left = PAD;
  const right = W - PAD;
  const inner = right - left;
  const mid = W / 2;
  const col: Record<TeamId, number> = { A: left + inner / 4, B: right - inner / 4 };
  let y = PAD;

  const text = (over: Partial<TextItem> & Pick<TextItem, 'x' | 'y' | 'text' | 'size'>): void => {
    items.push({ kind: 'text', weight: 400, color: 'text', align: 'left', font: 'body', maxWidth: inner - 2 * CARD_PAD, ...over });
  };
  /** Карточка: подложка рисуется раньше содержимого, а высота известна только после него. */
  const card = (top: number, fill: (y0: number) => number): number => {
    const at = items.length;
    const bottom = fill(top + CARD_PAD) + CARD_PAD;
    items.splice(at, 0, { kind: 'rect', x: left, y: top, w: inner, h: bottom - top, radius: 36, fill: 'surface', stroke: 'border' });
    return bottom;
  };

  // --- Счёт ---
  y = card(y, (y0) => {
    let cy = y0 + 30;
    text({ x: mid, y: cy, text: c.meta, size: 32, color: 'hint', align: 'center' });
    cy += 36;
    if (c.winner) {
      items.push({ kind: 'icon', icon: 'trophy', x: col[c.winner] - 36, y: cy, size: 72, color: 'accent' });
      cy += 72 + 8;
    }
    cy += 48;
    for (const team of ['A', 'B'] as const) {
      text({ x: col[team], y: cy, text: c.names[team], size: 44, weight: 600, color: 'hint', align: 'center', maxWidth: inner / 2 - CARD_PAD - 40 });
    }
    cy += 150;
    for (const team of ['A', 'B'] as const) {
      text({
        x: col[team],
        y: cy,
        text: String(c.totals[team]),
        size: 156,
        weight: 800,
        color: c.winner === team ? 'success' : 'text',
        align: 'center',
        font: 'num',
        maxWidth: inner / 2 - CARD_PAD - 40,
      });
    }
    text({ x: mid, y: cy - 22, text: ':', size: 72, color: 'muted', align: 'center', maxWidth: 40 });
    cy += 56;
    for (const team of ['A', 'B'] as const) {
      text({ x: col[team], y: cy, text: c.baits[team], size: 30, color: 'hint', align: 'center', maxWidth: inner / 2 - CARD_PAD - 40 });
    }
    cy += 76;
    text({ x: mid, y: cy, text: c.status, size: 48, weight: 800, align: 'center' });
    if (c.hanging) {
      cy += 50;
      text({ x: mid, y: cy, text: c.hanging, size: 30, color: 'warning', align: 'center' });
    }
    if (c.settlement) {
      cy += 54;
      text({ x: mid, y: cy, text: c.settlement, size: 32, color: 'hint', align: 'center' });
    }
    return cy + 8;
  });

  // --- Ачивки ---
  if (c.achievements.length > 0) {
    y = card(y + GAP, (y0) => {
      let cy = y0 + 24;
      text({ x: left + CARD_PAD, y: cy, text: t('Ачивки'), size: 26, weight: 600, color: 'hint' });
      for (const a of c.achievements) {
        cy += 52;
        text({ x: left + CARD_PAD, y: cy, text: `${a.team}: ${a.titles.join(' · ')}`, size: 34, weight: 600 });
      }
      return cy + 6;
    });
  }

  // --- Сдачи ---
  if (c.hands.length > 0) {
    const x0 = left + CARD_PAD;
    const x1 = right - CARD_PAD;
    // Колонки: №, счёт пары (итог вправо, прибавка рядом), пометки — к правому краю.
    const totalX: Record<TeamId, number> = { A: x0 + 190, B: x0 + 420 };
    const noteLeft = x0 + 540;
    y = card(y + GAP, (y0) => {
      let cy = y0 + 24;
      text({ x: x0, y: cy, text: '№', size: 26, weight: 600, color: 'hint' });
      for (const team of ['A', 'B'] as const) {
        text({ x: totalX[team], y: cy, text: c.names[team], size: 26, weight: 600, color: 'hint', align: 'right', maxWidth: 190 });
      }
      cy += 20;
      const lead = [c.more, c.start].filter((s): s is string => s !== null);
      for (const line of lead) {
        items.push({ kind: 'line', x1: x0, y1: cy, x2: x1, y2: cy, color: 'separator' });
        text({ x: x0, y: cy + 44, text: line, size: 30, color: 'hint' });
        cy += ROW;
      }
      for (const h of c.hands) {
        items.push({ kind: 'line', x1: x0, y1: cy, x2: x1, y2: cy, color: 'separator' });
        const base = cy + 46;
        text({ x: x0, y: base, text: String(h.no), size: 28, color: 'hint', font: 'num', maxWidth: 70 });
        for (const team of ['A', 'B'] as const) {
          const tone = h.tone[team];
          text({
            x: totalX[team],
            y: base,
            text: String(h.totals[team]),
            size: 38,
            weight: 700,
            color: tone === 'made' ? 'success' : tone === 'bait' ? 'danger' : tone === 'hanging' ? 'warning' : 'text',
            align: 'right',
            font: 'num',
            maxWidth: 140,
          });
          text({ x: totalX[team] + 12, y: base, text: h.delta[team], size: 26, color: 'hint', font: 'num', maxWidth: 100 });
        }
        if (h.note) text({ x: x1, y: base, text: h.note, size: 28, color: 'hint', align: 'right', maxWidth: x1 - noteLeft });
        cy += ROW;
      }
      return cy - 12;
    });
  }

  // --- Подпись ---
  y += 60;
  text({ x: mid, y, text: c.signature, size: 26, weight: 600, color: 'hint', align: 'center' });
  y += PAD - 16;

  const score = `${c.names.A} ${c.totals.A} : ${c.totals.B} ${c.names.B}`;
  return { width: W, height: Math.round(y), background: 'bg', items, alt: `${score}. ${c.status}` };
}

/** Партия → готовая к рисованию модель картинки. */
export const matchImageModel = (match: Match): ShareImageModel => layoutShareImage(shareImageContent(match));
