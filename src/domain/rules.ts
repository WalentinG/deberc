import { DEFAULT_HANGING_MODE } from './hanging';
import type { Rules } from './types';

export interface RulesPreset {
  id: string;
  /** Короткое имя семейства правил: «Клабор», «Харьков». */
  shortTitle: string;
  title: string;
  description: string;
  rules: Rules;
}

export const RULE_PRESETS: RulesPreset[] = [
  {
    id: 'klabor-1001',
    shortTitle: 'Клабор',
    title: 'Клабор, большая (1001)',
    description: 'Одесские правила: 3-й бэйт −100, лыжа −100.',
    rules: { target: 1001, baitPenaltyFrom: 3, baitPenalty: 100, skiPenalty: 100, hanging: 'carry' },
  },
  {
    id: 'klabor-501',
    shortTitle: 'Клабор',
    title: 'Клабор, маленькая (501)',
    description: 'Одесские правила до 501: 3-й бэйт −100, лыжа −100.',
    rules: { target: 501, baitPenaltyFrom: 3, baitPenalty: 100, skiPenalty: 100, hanging: 'carry' },
  },
  {
    id: 'kharkiv-501',
    shortTitle: 'Харьков',
    title: 'Харьковский (501)',
    description: '3 байта −100, игра без взяток −50.',
    rules: { target: 501, baitPenaltyFrom: 3, baitPenalty: 100, skiPenalty: 50, hanging: 'carry' },
  },
];

export const DEFAULT_PRESET = RULE_PRESETS[0]!;

/**
 * Какому пресету соответствуют правила. «До скольки играем» не учитываем (его меняют отдельно).
 * null — «Свои правила».
 */
export function findPreset(rules: Rules): RulesPreset | null {
  return (
    RULE_PRESETS.find(
      (p) =>
        p.rules.baitPenaltyFrom === rules.baitPenaltyFrom &&
        p.rules.baitPenalty === rules.baitPenalty &&
        p.rules.skiPenalty === rules.skiPenalty &&
        (p.rules.hanging ?? DEFAULT_HANGING_MODE) === (rules.hanging ?? DEFAULT_HANGING_MODE),
    ) ?? null
  );
}

/** Меняет «до скольки играем». */
export function setTarget(rules: Rules, target: number): Rules {
  return { ...rules, target };
}

/**
 * Применяет пресет, не трогая то, чего в пресетах нет: цель партии, сотню, «Партия!»,
 * размер ручного штрафа, «штраф + сдача» и кто пересдаёт. Пресет задаёт только штрафы и висяк.
 */
export function applyPreset(rules: Rules, preset: RulesPreset): Rules {
  return {
    ...rules,
    baitPenaltyFrom: preset.rules.baitPenaltyFrom,
    baitPenalty: preset.rules.baitPenalty,
    skiPenalty: preset.rules.skiPenalty,
    hanging: preset.rules.hanging,
  };
}

/** Начальный счёт должен быть меньше цели партии — иначе партия выиграна, не начавшись. */
export function validateStart(start: Record<'A' | 'B', number> | null | undefined, target: number): string[] {
  if (!start || !(target > 0)) return [];
  return start.A >= target || start.B >= target ? [`Начальный счёт — меньше ${target}`] : [];
}
