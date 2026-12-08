import type { Rules } from './types';

export interface RulesPreset {
  id: string;
  title: string;
  description: string;
  rules: Rules;
}

export const RULE_PRESETS: RulesPreset[] = [
  {
    id: 'klabor-1001',
    title: 'Клабор, большая (1001)',
    description: 'Одесские правила: 3-й бэйт −100, лыжа −100, ровно 1000 — сгорает.',
    rules: { target: 1001, baitPenaltyFrom: 3, baitPenalty: 100, skiPenalty: 100, burnAt: 1000 },
  },
  {
    id: 'klabor-501',
    title: 'Клабор, маленькая (501)',
    description: 'Одесские правила до 501: 3-й бэйт −100, лыжа −100.',
    rules: { target: 501, baitPenaltyFrom: 3, baitPenalty: 100, skiPenalty: 100, burnAt: null },
  },
  {
    id: 'kharkiv-501',
    title: 'Харьковский (501)',
    description: '3 байта −100, игра без взяток −50.',
    rules: { target: 501, baitPenaltyFrom: 3, baitPenalty: 100, skiPenalty: 50, burnAt: null },
  },
];

export const DEFAULT_PRESET = RULE_PRESETS[0]!;
