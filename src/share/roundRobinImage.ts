// «Поделиться» на экране круговой: таблица игроков и «кто кому» одной картинкой.
// Чистые функции, как seriesImage.ts: круговая → что написано (roundRobinImageContent) → где стоит (layoutRoundRobinImage).
// Рисует тот же рисовальщик (paintImage.ts). Ничего не считает — всё из roundRobinSummary.

import type { RoundRobinSummary } from '../domain/roundRobin';
import { debtText, matchesCount, signedMoney, signedPoints } from '../format';
import { t } from '../i18n';
import { IMAGE_SIGNATURE, IMAGE_WIDTH, type ImageItem, type ShareImageModel, type TextItem } from './imageModel';

export interface RoundRobinImageRow {
  place: number;
  name: string;
  /** «2–1». */
  record: string;
  /** «+162». */
  diff: string;
  /** «+50 грн» (несколько валют — через запятую); без расчёта — пусто. */
  money: string;
  lead: boolean;
  /** Знак денег: для цвета. */
  sign: number;
}

export interface RoundRobinImageContent {
  /** «Круговая · 3 партии · идёт». */
  meta: string;
  /** «Вася · Петя · Дима · Коля». */
  players: string;
  rows: RoundRobinImageRow[];
  /** «Кто кому»: «Дима → Вася: 50 грн»; все в расчёте — одна строка; без расчёта — пусто. */
  debts: string[];
  signature: string;
}

export function roundRobinImageContent(s: RoundRobinSummary): RoundRobinImageContent {
  const withMoney = s.balances.length > 0;
  return {
    meta: [t('Круговая'), matchesCount(s.matches.length), s.closedAt !== null ? t('закончена') : t('идёт')].join(' · '),
    players: s.players.join(' · '),
    rows: s.standings.map((r) => ({
      place: r.place,
      name: r.name,
      record: `${r.wins}–${r.losses}`,
      diff: signedPoints(r.diff),
      money: withMoney ? r.money.map((m) => signedMoney(m.amount, m.currency)).join(', ') : '',
      lead: r.place === 1 && r.played > 0,
      sign: Math.sign(r.money[0]?.amount ?? 0),
    })),
    debts: !withMoney ? [] : s.debts.length === 0 ? [t('Все в расчёте')] : s.debts.map((d) => debtText(d, s.players)),
    signature: IMAGE_SIGNATURE,
  };
}

const PAD = 56;
const CARD_PAD = 44;
const GAP = 28;
const ROW = 76;

export function layoutRoundRobinImage(c: RoundRobinImageContent): ShareImageModel {
  const W = IMAGE_WIDTH;
  const items: ImageItem[] = [];
  const left = PAD;
  const right = W - PAD;
  const inner = right - left;
  const mid = W / 2;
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

  // --- Таблица игроков ---
  const x0 = left + CARD_PAD;
  const x1 = right - CARD_PAD;
  const col = { place: x0, name: x0 + 60, record: x0 + 470, diff: x0 + 610, money: x1 };
  y = card(y, (y0) => {
    let cy = y0 + 30;
    text({ x: mid, y: cy, text: c.meta, size: 32, color: 'hint', align: 'center' });
    cy += 56;
    text({ x: mid, y: cy, text: c.players, size: 36, weight: 600, align: 'center' });
    cy += 40;
    for (const r of c.rows) {
      items.push({ kind: 'line', x1: x0, y1: cy, x2: x1, y2: cy, color: 'separator' });
      const base = cy + 50;
      if (r.lead) items.push({ kind: 'icon', icon: 'trophy', x: col.place - 6, y: base - 34, size: 40, color: 'accent' });
      else text({ x: col.place, y: base, text: String(r.place), size: 32, color: 'hint', font: 'num', maxWidth: 50 });
      text({ x: col.name, y: base, text: r.name, size: 38, weight: 700, color: r.lead ? 'success' : 'text', maxWidth: 400 });
      text({ x: col.record, y: base, text: r.record, size: 34, weight: 600, align: 'center', font: 'num', maxWidth: 120 });
      text({ x: col.diff, y: base, text: r.diff, size: 30, color: 'hint', align: 'center', font: 'num', maxWidth: 140 });
      if (r.money) {
        text({ x: col.money, y: base, text: r.money, size: 32, weight: 700, align: 'right', font: 'num', maxWidth: 220, color: r.sign > 0 ? 'success' : r.sign < 0 ? 'danger' : 'hint' });
      }
      cy += ROW;
    }
    return cy - 16;
  });

  // --- Кто кому ---
  if (c.debts.length > 0) {
    y = card(y + GAP, (y0) => {
      let cy = y0 + 24;
      text({ x: x0, y: cy, text: t('Кто кому'), size: 26, weight: 600, color: 'hint' });
      for (const line of c.debts) {
        cy += 58;
        text({ x: x0, y: cy, text: line, size: 36, weight: 600 });
      }
      return cy + 8;
    });
  }

  y += 60;
  text({ x: mid, y, text: c.signature, size: 26, weight: 600, color: 'hint', align: 'center' });
  y += PAD - 16;

  const table = c.rows.map((r) => `${r.place}. ${r.name} ${r.record}${r.money ? ` ${r.money}` : ''}`).join(', ');
  return { width: W, height: Math.round(y), background: 'bg', items, alt: [`${t('Круговая')}: ${table}`, ...c.debts].join('. ') };
}

/** Круговая → готовая к рисованию модель картинки. */
export const roundRobinImageModel = (summary: RoundRobinSummary): ShareImageModel => layoutRoundRobinImage(roundRobinImageContent(summary));
