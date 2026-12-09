// «Поделиться» на экране итогов: картинка, которая выглядит как сам экран — итог, победитель, счёт, расчёт,
// серия, статистика пар плитками со значками и ачивки. Без списка сдач (он — у «Поделиться» из записки, imageModel.ts).
// Чистые функции: партия → что написано (endImageContent, то же, что на экране, — endSummary) → где стоит (layoutEndImage).
// Рисует тот же рисовальщик (paintImage.ts) цветами текущей темы.

import { ACHIEVEMENT_ICONS } from '../components/achievementIcons';
import { endSummary, type EndSummary, type EndTeam, type EndTileTone } from '../components/endSummary';
import { ICONS } from '../components/marks/icons';
import type { Match } from '../domain/types';
import { t } from '../i18n';
import { IMAGE_SIGNATURE, IMAGE_WIDTH, type ColorToken, type ImageItem, type ShareImageModel, type TextItem } from './imageModel';

export interface EndImageContent extends EndSummary {
  /** «Партия окончена» — как заголовок экрана. */
  title: string;
  signature: string;
}

export function endImageContent(match: Match, matches: readonly Match[], now: number): EndImageContent {
  return { ...endSummary(match, matches, now), title: t('Партия окончена'), signature: IMAGE_SIGNATURE };
}

// Раскладка — крупнее экрана примерно в 2,5 раза, те же карточки и цвета.
const PAD = 56;
const CARD_PAD = 44;
const GAP = 28;
const COL_PAD = 32;
const TILE_GAP = 16;
const TILE_H = 128;
/** Плитка с пометкой («штраф ×1») — выше, пометка строкой ниже подписи. */
const TILE_NOTE_H = 160;
const CHIP_H = 56;

const TILE_FILL: Record<EndTileTone, ColorToken> = { accent: 'accentSoft', warning: 'warningSoft', danger: 'dangerSoft' };
const TILE_ICON: Record<EndTileTone, ColorToken> = { accent: 'accent', warning: 'warning', danger: 'danger' };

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

/** Секция пары: возвращает её содержимое (без подложки) и высоту. x, y — левый верхний угол секции. */
function teamColumn(team: EndTeam, x: number, y: number, w: number): { items: ImageItem[]; height: number } {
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

  // Плитки по две в ряд.
  const tileW = (inner - TILE_GAP) / 2;
  for (let i = 0; i < team.tiles.length; i += 2) {
    const row = team.tiles.slice(i, i + 2);
    const h = row.some((tile) => tile.note) ? TILE_NOTE_H : TILE_H;
    row.forEach((tile, j) => {
      const tx = x0 + j * (tileW + TILE_GAP);
      items.push({ kind: 'rect', x: tx, y: cy, w: tileW, h, radius: 24, fill: tile.zero ? 'track' : TILE_FILL[tile.tone] });
      items.push({ kind: 'svg', svg: ICONS.line[tile.kind], x: tx + 20, y: cy + 20, size: 40, color: tile.zero ? 'muted' : TILE_ICON[tile.tone] });
      items.push(
        textItem(
          { x: tx + 72, y: cy + 56, text: tile.value, size: 46, weight: 700, font: 'num', color: tile.zero ? 'muted' : 'text' },
          tileW - 72 - 16,
        ),
      );
      items.push(textItem({ x: tx + 20, y: cy + 102, text: tile.label, size: 26, color: 'hint' }, tileW - 36));
      if (tile.note) items.push(textItem({ x: tx + 20, y: cy + 136, text: tile.note, size: 24, color: 'danger' }, tileW - 36));
    });
    cy += h + TILE_GAP;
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

  // --- Заголовок и победитель: типографикой, без кубка ---
  y += 34;
  text({ x: mid, y, text: c.title, size: 34, weight: 700, color: 'hint', align: 'center' });
  y += 100;
  text({ x: mid, y, text: c.status, size: 76, weight: 800, align: 'center' });
  if (c.facts) {
    y += 56;
    text({ x: mid, y, text: c.facts, size: 32, color: 'hint', align: 'center' });
  }

  // --- Счёт ---
  y = card(y + 44, (y0) => {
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
      if (s.totals.length === 0) {
        cy += 48;
        text({ x: mid, y: cy, text: t('Партий с расчётом пока нет'), size: 28, color: 'hint', align: 'center' });
      }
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
  const columns = c.teams.map((team, i) => teamColumn(team, left + i * (colW + GAP), y, colW));
  const colH = Math.max(...columns.map((col) => col.height));
  columns.forEach((column, i) => {
    items.push({ kind: 'rect', x: left + i * (colW + GAP), y, w: colW, h: colH, radius: 36, fill: 'surface', stroke: 'border' });
    items.push(...column.items);
  });
  y += colH;

  // --- Подпись ---
  y += 60;
  text({ x: mid, y, text: c.signature, size: 26, weight: 600, color: 'hint', align: 'center' });
  y += PAD - 16;

  const score = `${c.names.A} ${c.totals.A} : ${c.totals.B} ${c.names.B}`;
  return { width: W, height: Math.round(y), background: 'bg', items, alt: `${score}. ${c.status}` };
}

/** Партия → готовая к рисованию картинка итогов. matches и now нужны для блока «Серия». */
export const endImageModel = (match: Match, matches: readonly Match[], now: number): ShareImageModel =>
  layoutEndImage(endImageContent(match, matches, now));
