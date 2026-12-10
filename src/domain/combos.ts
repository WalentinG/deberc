import {
  BASE_GAME_POINTS,
  BELLA_POINTS,
  COMBINATION_POINTS,
  other,
  RULE_DEFAULTS,
  type CombinationKind,
  type HandInput,
  type Rules,
  type TeamId,
} from './types';

/**
 * Комбинации («за слово») и ввод очков.
 *
 * Правила:
 * - Комбинации (терц, полтина, сотня) засчитываются только ОДНОЙ команде — той, у кого старше.
 *   Белла — отдельно, её получает тот, кто её забрал.
 * - У команды не больше MAX_COMBOS_PER_TEAM комбинаций: у каждого из двух игроков 8 карт,
 *   значит максимум по 2 комбинации на руку (2 полтины = 8 карт). Итого: 4 терца, 4 полтины,
 *   3 полтины + терц и т.п.
 * - Сотни на команду не больше двух (5 карт: у игрока помещается одна). Сотня — только если
 *   включена в правилах.
 */

export const MAX_COMBOS_PER_TEAM = 4;
export const MAX_HUNDREDS_PER_TEAM = 2;

export const COMBO_TITLES: Record<CombinationKind, string> = { terz: 'Терц', fifty: 'Полтина', hundred: 'Сотня' };

/** Какие комбинации доступны при этих правилах. */
export function availableCombos(rules: Rules): CombinationKind[] {
  return (rules.hundred ?? RULE_DEFAULTS.hundred) ? ['terz', 'fifty', 'hundred'] : ['terz', 'fifty'];
}

export const countCombo = (combos: readonly CombinationKind[], kind: CombinationKind) =>
  combos.filter((k) => k === kind).length;

/** Можно ли добавить комбинацию kind команде team. Если нельзя — причина для подсказки. */
export function canAddCombo(
  combos: Record<TeamId, CombinationKind[]>,
  team: TeamId,
  kind: CombinationKind,
  rules: Rules,
): { ok: true } | { ok: false; reason: string } {
  if (!availableCombos(rules).includes(kind)) return { ok: false, reason: 'Сотня выключена в правилах' };
  if (combos[other(team)].length > 0) return { ok: false, reason: 'Комбинации уже записаны соперникам' };
  if (combos[team].length >= MAX_COMBOS_PER_TEAM) {
    return { ok: false, reason: `Не больше ${MAX_COMBOS_PER_TEAM} комбинаций у команды` };
  }
  if (kind === 'hundred' && countCombo(combos[team], 'hundred') >= MAX_HUNDREDS_PER_TEAM) {
    return { ok: false, reason: `Не больше ${MAX_HUNDREDS_PER_TEAM} сотен у команды` };
  }
  return { ok: true };
}

/** Все ошибки в комбинациях (для проверки ввода целиком). */
export function validateCombos(combos: Record<TeamId, CombinationKind[]>, rules: Rules): string[] {
  const errors: string[] = [];
  if (combos.A.length > 0 && combos.B.length > 0) errors.push('Комбинации засчитываются только одной команде');
  const allowed = availableCombos(rules);
  for (const t of ['A', 'B'] as const) {
    if (combos[t].some((k) => !allowed.includes(k))) errors.push('Сотня выключена в правилах');
    if (combos[t].length > MAX_COMBOS_PER_TEAM) errors.push(`Не больше ${MAX_COMBOS_PER_TEAM} комбинаций у команды`);
    if (countCombo(combos[t], 'hundred') > MAX_HUNDREDS_PER_TEAM) {
      errors.push(`Не больше ${MAX_HUNDREDS_PER_TEAM} сотен у команды`);
    }
  }
  return [...new Set(errors)];
}

/** Очки «за слово» команды: её комбинации (если взяла хоть одну взятку) + белла. */
export function wordPoints(input: Pick<HandInput, 'combos' | 'bella' | 'ski'>, team: TeamId): number {
  const combos = input.ski === team ? 0 : input.combos[team].reduce((s, k) => s + COMBINATION_POINTS[k], 0);
  return combos + (input.bella === team ? BELLA_POINTS : 0);
}

/** «Номер» игры: 162 + всё, что сказали за слово обе команды. */
export function gameNumberOf(input: Pick<HandInput, 'combos' | 'bella' | 'ski'>): number {
  return BASE_GAME_POINTS + wordPoints(input, 'A') + wordPoints(input, 'B');
}

/**
 * Ввод очков: пользователь вводит ИТОГ команды за сдачу — карты вместе с её «за слово».
 * Допустимый диапазон: от её «за слово» (0 в картах) до «за слово» + 162 (все карты).
 */
export function entryRange(input: Pick<HandInput, 'combos' | 'bella' | 'ski'>, team: TeamId): { min: number; max: number } {
  const word = wordPoints(input, team);
  return { min: word, max: word + BASE_GAME_POINTS };
}

/** Итог команды → очки команды A в картах (так хранится сдача). */
export function cardsAFromTotal(
  input: Pick<HandInput, 'combos' | 'bella' | 'ski'>,
  team: TeamId,
  total: number,
): number {
  const cards = total - wordPoints(input, team);
  return team === 'A' ? cards : BASE_GAME_POINTS - cards;
}

/** Итог команды за сдачу по сохранённой сдаче (для редактирования). */
export function totalFromCardsA(input: Pick<HandInput, 'combos' | 'bella' | 'ski' | 'cardsA'>, team: TeamId): number {
  const cards = team === 'A' ? input.cardsA : BASE_GAME_POINTS - input.cardsA;
  return cards + wordPoints(input, team);
}

/** Итог соперника, если команда team набрала total: остаток от номера игры. */
export function opponentTotal(input: Pick<HandInput, 'combos' | 'bella' | 'ski'>, total: number): number {
  return gameNumberOf(input) - total;
}

/**
 * Пересчёт уже введённого итога, когда изменили «за слово» (добавили/убрали терц, беллу, лыжу):
 * очки в картах остаются прежними, а итог команды сдвигается на разницу её «за слово».
 * Вторая команда считается из номера игры и подстраивается сама.
 */
export function adjustTotalForWord(
  before: Pick<HandInput, 'combos' | 'bella' | 'ski'>,
  after: Pick<HandInput, 'combos' | 'bella' | 'ski'>,
  team: TeamId,
  total: number,
): number {
  const { min, max } = entryRange(after, team);
  const next = total + wordPoints(after, team) - wordPoints(before, team);
  return Math.min(max, Math.max(min, next));
}

// ---------------------------------------------------------------------------------------------
// «За слово — номером игры»: выбираем «Игра 182 / 202 / 212…», комбинации подбираются сами
// ---------------------------------------------------------------------------------------------

/** Самая большая игра для выбора: 162 + 220 (две сотни и терц и т.п.). */
export const MAX_GAME = 382;

/**
 * Как набрать «за слово» bonus очков одной паре: поменьше комбинаций, без беллы, если можно.
 * Белла добавляется, только если без неё не набрать в пределах 4 комбинаций (130 = полтина + 3 терца + белла).
 * Нельзя набрать (30, 10…) — null.
 */
export function wordForBonus(bonus: number, rules: Rules): { combos: CombinationKind[]; bella: boolean } | null {
  if (bonus === 0) return { combos: [], bella: false };
  const maxHundreds = availableCombos(rules).includes('hundred') ? MAX_HUNDREDS_PER_TEAM : 0;
  let best: { combos: CombinationKind[]; bella: boolean } | null = null;
  const size = (w: { combos: CombinationKind[]; bella: boolean }) => w.combos.length + (w.bella ? 1 : 0) + (w.bella ? 0.5 : 0);
  for (let b = 0; b <= 1; b++)
    for (let h = 0; h <= maxHundreds; h++)
      for (let f = 0; f <= MAX_COMBOS_PER_TEAM; f++)
        for (let t = 0; t <= MAX_COMBOS_PER_TEAM; t++) {
          if (h + f + t > MAX_COMBOS_PER_TEAM) continue;
          const sum = h * COMBINATION_POINTS.hundred + f * COMBINATION_POINTS.fifty + t * COMBINATION_POINTS.terz + b * BELLA_POINTS;
          if (sum !== bonus) continue;
          const w = {
            combos: [
              ...Array<CombinationKind>(h).fill('hundred'),
              ...Array<CombinationKind>(f).fill('fifty'),
              ...Array<CombinationKind>(t).fill('terz'),
            ],
            bella: b === 1,
          };
          if (!best || size(w) < size(best)) best = w;
        }
  return best;
}

/** Какие игры можно выбрать при этих правилах: 162, 182, 202, 212 … 382 (только те, что можно набрать). */
export function gameOptions(rules: Rules): number[] {
  const out: number[] = [];
  for (let g = BASE_GAME_POINTS; g <= MAX_GAME; g += 10) if (wordForBonus(g - BASE_GAME_POINTS, rules)) out.push(g);
  return out;
}

/** «За слово» для выбранной игры: всё — паре team (комбинации и, если нужна, белла). */
export function wordForGame(
  game: number,
  team: TeamId,
  rules: Rules,
): { combos: Record<TeamId, CombinationKind[]>; bella: TeamId | null } | null {
  const w = wordForBonus(game - BASE_GAME_POINTS, rules);
  if (!w) return null;
  return { combos: { A: team === 'A' ? w.combos : [], B: team === 'B' ? w.combos : [] }, bella: w.bella ? team : null };
}
