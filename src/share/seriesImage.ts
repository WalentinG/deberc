// «Поделиться» на экране серии: итог серии одной картинкой — счёт по партиям, общий расчёт и партии строками.
// Чистые функции, как imageModel.ts: серия → что написано (seriesImageContent) → где стоит (layoutSeriesImage).
// Рисует тот же рисовальщик (paintImage.ts). Счёт и суммы не считаются здесь — их дают seriesSummary / seriesRows.

import { seriesRows, type PairIndex, type SeriesSummary } from '../domain/series';
import { matchesCount, money, seriesTotalText } from '../format';
import { t } from '../i18n';
import { IMAGE_SIGNATURE, IMAGE_WIDTH, type ImageItem, type ShareImageModel, type TextItem } from './imageModel';

/** Сколько последних партий помещается на картинке; остальные — строкой «… ещё N». */
export const SERIES_IMAGE_MAX_MATCHES = 15;

export interface SeriesImageRow {
  /** Номер партии в серии. */
  no: number;
  /** Счёт партии в парах серии: слева — её первая пара. */
  totals: [number, number];
  winner: PairIndex | null;
  /** «победа Мы · 100 грн» / «идёт» / «без победителя». */
  note: string;
}

export interface SeriesImageContent {
  names: [string, string];
  /** Счёт по партиям. */
  wins: [number, number];
  /** Кто ведёт по партиям; null — поровну. */
  leader: PairIndex | null;
  /** «Серия · 3 партии · идёт». */
  meta: string;
  /** Общий расчёт: по строке на валюту — «общий расчёт: Вы → Мы: 140 грн (по 70 грн с игрока)». */
  totals: string[];
  /** «… ещё 5» — столько ранних партий не поместилось. */
  more: string | null;
  rows: SeriesImageRow[];
  signature: string;
}

export function seriesImageContent(series: SeriesSummary): SeriesImageContent {
  const { names, wins } = series;
  const all = seriesRows(series);
  const hidden = Math.max(0, all.length - SERIES_IMAGE_MAX_MATCHES);
  const rows = all.slice(hidden).map((r): SeriesImageRow => {
    const result =
      r.winner !== null ? `${t('победа')} ${names[r.winner]}` : r.match.finishedAt === null ? t('идёт') : t('без победителя');
    const paid = r.transfer ? ` · ${money(r.transfer.amount, r.transfer)}` : '';
    return { no: r.no, totals: r.totals, winner: r.winner, note: result + paid };
  });
  return {
    names,
    wins,
    leader: wins[0] === wins[1] ? null : wins[0] > wins[1] ? 0 : 1,
    meta: [t('Серия'), matchesCount(series.matches.length), series.closedAt !== null ? t('закончена') : t('идёт')].join(' · '),
    totals: series.totals.map((total) => {
      const text = seriesTotalText(total, names);
      return `${t('общий расчёт')}: ${text.main}${text.perPlayer ? ` (${text.perPlayer})` : ''}`;
    }),
    more: hidden > 0 ? t(`… ещё ${hidden}`) : null,
    rows,
    signature: IMAGE_SIGNATURE,
  };
}

// Раскладка — в том же стиле, что у записки картинкой: карточки на фоне, крупный счёт, строки с разделителями.
const PAD = 56;
const CARD_PAD = 44;
const GAP = 28;
const ROW = 68;

export function layoutSeriesImage(c: SeriesImageContent): ShareImageModel {
  const W = IMAGE_WIDTH;
  const items: ImageItem[] = [];
  const left = PAD;
  const right = W - PAD;
  const inner = right - left;
  const mid = W / 2;
  const col: [number, number] = [left + inner / 4, right - inner / 4];
  let y = PAD;

  const text = (over: Partial<TextItem> & Pick<TextItem, 'x' | 'y' | 'text' | 'size'>): void => {
    items.push({ kind: 'text', weight: 400, color: 'text', align: 'left', font: 'body', maxWidth: inner - 2 * CARD_PAD, ...over });
  };
  const card = (top: number, fill: (y0: number) => number): number => {
    const at = items.length;
    const bottom = fill(top + CARD_PAD) + CARD_PAD;
    items.splice(at, 0, { kind: 'rect', x: left, y: top, w: inner, h: bottom - top, radius: 36, fill: 'surface', stroke: 'border' });
    return bottom;
  };
  const half = inner / 2 - CARD_PAD - 40;

  // --- Счёт по партиям и общий расчёт ---
  y = card(y, (y0) => {
    let cy = y0 + 30;
    text({ x: mid, y: cy, text: c.meta, size: 32, color: 'hint', align: 'center' });
    cy += 36;
    if (c.leader !== null) {
      items.push({ kind: 'icon', icon: 'trophy', x: col[c.leader] - 36, y: cy, size: 72, color: 'accent' });
      cy += 72 + 8;
    }
    cy += 48;
    for (const p of [0, 1] as const) {
      text({ x: col[p], y: cy, text: c.names[p], size: 44, weight: 600, color: 'hint', align: 'center', maxWidth: half });
    }
    cy += 150;
    for (const p of [0, 1] as const) {
      text({
        x: col[p],
        y: cy,
        text: String(c.wins[p]),
        size: 156,
        weight: 800,
        color: c.leader === p ? 'success' : 'text',
        align: 'center',
        font: 'num',
        maxWidth: half,
      });
    }
    text({ x: mid, y: cy - 22, text: ':', size: 72, color: 'muted', align: 'center', maxWidth: 40 });
    cy += 24;
    for (const line of c.totals) {
      cy += 54;
      text({ x: mid, y: cy, text: line, size: 32, weight: 600, align: 'center' });
    }
    return cy + 8;
  });

  // --- Партии ---
  if (c.rows.length > 0) {
    const x0 = left + CARD_PAD;
    const x1 = right - CARD_PAD;
    const scoreX: [number, number] = [x0 + 220, x0 + 300];
    const noteLeft = x0 + 460;
    y = card(y + GAP, (y0) => {
      let cy = y0 + 24;
      text({ x: x0, y: cy, text: t('Партии'), size: 26, weight: 600, color: 'hint' });
      cy += 20;
      if (c.more) {
        items.push({ kind: 'line', x1: x0, y1: cy, x2: x1, y2: cy, color: 'separator' });
        text({ x: x0, y: cy + 44, text: c.more, size: 30, color: 'hint' });
        cy += ROW;
      }
      for (const r of c.rows) {
        items.push({ kind: 'line', x1: x0, y1: cy, x2: x1, y2: cy, color: 'separator' });
        const base = cy + 46;
        text({ x: x0, y: base, text: String(r.no), size: 28, color: 'hint', font: 'num', maxWidth: 70 });
        for (const p of [0, 1] as const) {
          text({
            x: scoreX[p] + (p === 0 ? -20 : 20),
            y: base,
            text: String(r.totals[p]),
            size: 38,
            weight: 700,
            color: r.winner === p ? 'success' : 'text',
            align: p === 0 ? 'right' : 'left',
            font: 'num',
            maxWidth: 140,
          });
        }
        text({ x: (scoreX[0] + scoreX[1]) / 2, y: base, text: ':', size: 34, color: 'muted', align: 'center', maxWidth: 20 });
        text({ x: x1, y: base, text: r.note, size: 28, color: 'hint', align: 'right', maxWidth: x1 - noteLeft });
        cy += ROW;
      }
      return cy - 12;
    });
  }

  // --- Подпись ---
  y += 60;
  text({ x: mid, y, text: c.signature, size: 26, weight: 600, color: 'hint', align: 'center' });
  y += PAD - 16;

  const score = `${t('Серия')}: ${c.names[0]} ${c.wins[0]} : ${c.wins[1]} ${c.names[1]}`;
  return { width: W, height: Math.round(y), background: 'bg', items, alt: [score, ...c.totals].join('. ') };
}

/** Серия → готовая к рисованию модель картинки. */
export const seriesImageModel = (series: SeriesSummary): ShareImageModel => layoutSeriesImage(seriesImageContent(series));
