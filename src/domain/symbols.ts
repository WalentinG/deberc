/**
 * Запись числа символами, как в клаборе на бумаге:
 * палка — 20, круг — 50, перечёркнутый круг — 100.
 * Остаток пишут мелкой цифрой: снизу (+) прибавляют, сверху (−) вычитают.
 * В одной записи — либо сверху, либо снизу. Берём вариант с меньшей цифрой,
 * при равенстве — с меньшим числом символов, потом — снизу.
 */
export interface SymbolNotation {
  hundreds: number;
  circle: boolean;
  sticks: number;
  /** Цифра снизу: прибавить. */
  below: number;
  /** Цифра сверху: вычесть. */
  above: number;
}

export function toSymbols(n: number): SymbolNotation {
  if (!Number.isInteger(n) || n < 0) throw new Error('toSymbols: нужно целое неотрицательное число');
  let best: { key: [number, number, number]; s: SymbolNotation } | null = null;
  const h = Math.floor(n / 100);
  for (const a of [h, h + 1]) {
    for (const b of [0, 1]) {
      for (let c = 0; c <= 4; c++) {
        if (50 * b + 20 * c >= 100) continue;
        const d = n - (100 * a + 50 * b + 20 * c);
        if (Math.abs(d) >= 20) continue;
        const key: [number, number, number] = [Math.abs(d), a + b + c, d >= 0 ? 0 : 1];
        if (!best || less(key, best.key)) {
          best = { key, s: { hundreds: a, circle: b === 1, sticks: c, below: d > 0 ? d : 0, above: d < 0 ? -d : 0 } };
        }
      }
    }
  }
  return best!.s;
}

const less = (a: number[], b: number[]) => {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i]! < b[i]!;
  return false;
};

/** Обратно в число — для проверки. */
export function fromSymbols(s: SymbolNotation): number {
  return s.hundreds * 100 + (s.circle ? 50 : 0) + s.sticks * 20 + s.below - s.above;
}
