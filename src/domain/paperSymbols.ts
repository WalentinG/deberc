import { toSymbols } from './symbols';

/**
 * Запись счёта символами, как в бумажной записке клабора: у пары одна строка, которая растёт слева направо.
 *
 * - ⊗ (перечёркнутый круг) — 100, ○ (круг) — 50, палка — 20.
 * - Палки складываются в «коробку»: три стоячие, потом нижняя и верхняя лёжа — пять палок, 100 очков.
 *   Новые палки дописываются к последней коробке, пока она не полная.
 * - Остаток меньше 20 пишут мелкой цифрой у последнего знака: снизу — прибавить, сверху — вычесть
 *   («при хороших плохих не бывает» — одна цифра). После следующей сдачи старую цифру зачёркивают.
 * - Счёт уменьшился (штраф) — последние знаки зачёркивают, пока не хватит; недостающее дописывают.
 *
 * На входе — итог пары после каждой сдачи (и начальный счёт), на выходе — что нарисовано. Чистая функция.
 */

export type GlyphKind = 'hundred' | 'fifty' | 'sticks';

export interface Glyph {
  kind: GlyphKind;
  /** Сколько палок в коробке (1–5); у кругов — 0. */
  strokes: number;
  /** Зачёркнут (счёт уменьшили) — больше не считается. */
  struck: boolean;
  /** В какой сдаче нарисован (индекс сдачи; −1 — начальный счёт). */
  hand: number;
}

export interface Note {
  /** У какого знака цифра (индекс в glyphs); −1 — знаков ещё нет. */
  glyph: number;
  /** Сколько очков (всегда положительное). */
  value: number;
  /** Сверху — вычесть, снизу — прибавить. */
  above: boolean;
  /** Зачёркнута — устарела. */
  crossed: boolean;
}

export interface PaperStrip {
  glyphs: Glyph[];
  notes: Note[];
}

export const glyphValue = (g: Glyph): number => (g.kind === 'hundred' ? 100 : g.kind === 'fifty' ? 50 : 20 * g.strokes);

/** Полная коробка палок. */
export const BOX_STROKES = 5;

/**
 * Строит строку символов по итогам пары: start — начальный счёт (0 — нет), totals[i] — итог после сдачи i.
 */
export function paperStrip(start: number, totals: readonly number[]): PaperStrip {
  const glyphs: Glyph[] = [];
  const notes: Note[] = [];
  let committed = 0; // сумма незачёркнутых знаков
  let prev = 0;

  const lastActive = () => {
    for (let i = glyphs.length - 1; i >= 0; i--) if (!glyphs[i]!.struck) return i;
    return -1;
  };

  const write = (total: number, hand: number) => {
    if (total === prev) return;
    prev = total;
    for (const n of notes) n.crossed = true;

    // Уменьшили — зачёркиваем последние знаки, пока лишнего не останется меньше 20.
    while (committed - total >= 20) {
      const i = lastActive();
      if (i < 0) break;
      glyphs[i]!.struck = true;
      committed -= glyphValue(glyphs[i]!);
    }

    const need = total - committed;
    if (need >= 20) {
      const s = toSymbols(need);
      for (let k = 0; k < s.hundreds; k++) glyphs.push({ kind: 'hundred', strokes: 0, struck: false, hand });
      if (s.circle) glyphs.push({ kind: 'fifty', strokes: 0, struck: false, hand });
      for (let k = 0; k < s.sticks; k++) {
        const last = glyphs[glyphs.length - 1];
        if (last && !last.struck && last.kind === 'sticks' && last.strokes < BOX_STROKES) last.strokes++;
        else glyphs.push({ kind: 'sticks', strokes: 1, struck: false, hand });
      }
      committed += s.hundreds * 100 + (s.circle ? 50 : 0) + s.sticks * 20;
    }

    const rest = total - committed;
    if (rest !== 0) notes.push({ glyph: lastActive(), value: Math.abs(rest), above: rest < 0, crossed: false });
  };

  write(start, -1);
  totals.forEach((t, i) => write(t, i));
  return { glyphs, notes };
}

/** Что сейчас записано: незачёркнутые знаки плюс/минус незачёркнутая цифра. Для проверки. */
export function stripValue(strip: PaperStrip): number {
  const glyphs = strip.glyphs.filter((g) => !g.struck).reduce((s, g) => s + glyphValue(g), 0);
  const note = strip.notes.find((n) => !n.crossed);
  return glyphs + (note ? (note.above ? -note.value : note.value) : 0);
}
