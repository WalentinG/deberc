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
    description: 'Одесские правила: 3-й бэйт −100, лыжа −100, ровно 1000 — сгорает.',
    rules: { target: 1001, baitPenaltyFrom: 3, baitPenalty: 100, skiPenalty: 100, burnAt: 1000 },
  },
  {
    id: 'klabor-501',
    shortTitle: 'Клабор',
    title: 'Клабор, маленькая (501)',
    description: 'Одесские правила до 501: 3-й бэйт −100, лыжа −100.',
    rules: { target: 501, baitPenaltyFrom: 3, baitPenalty: 100, skiPenalty: 100, burnAt: null },
  },
  {
    id: 'kharkiv-501',
    shortTitle: 'Харьков',
    title: 'Харьковский (501)',
    description: '3 байта −100, игра без взяток −50.',
    rules: { target: 501, baitPenaltyFrom: 3, baitPenalty: 100, skiPenalty: 50, burnAt: null },
  },
];

export const DEFAULT_PRESET = RULE_PRESETS[0]!;

/**
 * Какому пресету соответствуют правила. «До скольки играем» не учитываем (его меняют отдельно),
 * сгорание сравниваем как включено/выключено. null — «Свои правила».
 */
export function findPreset(rules: Rules): RulesPreset | null {
  return (
    RULE_PRESETS.find(
      (p) =>
        p.rules.baitPenaltyFrom === rules.baitPenaltyFrom &&
        p.rules.baitPenalty === rules.baitPenalty &&
        p.rules.skiPenalty === rules.skiPenalty &&
        (p.rules.burnAt !== null) === (rules.burnAt !== null),
    ) ?? null
  );
}

/** Сгорание всегда на «ровно target − 1» (1000 при игре до 1001). */
export function setBurn(rules: Rules, on: boolean): Rules {
  return { ...rules, burnAt: on ? rules.target - 1 : null };
}

/** Меняет «до скольки играем»; порог сгорания (если включён) сдвигается следом. */
export function setTarget(rules: Rules, target: number): Rules {
  return setBurn({ ...rules, target }, rules.burnAt !== null);
}
