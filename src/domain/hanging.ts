import { other, type HandOutcome, type Hanging, type TeamId } from './types';

/**
 * Висяк — ничья в сдаче (играющие набрали ровно столько же, сколько соперники).
 *
 * Вся логика висяка живёт здесь. Чтобы поменять правило или добавить вариант:
 *   1. добавь значение в `HangingMode`;
 *   2. опиши его функцией в `HANGING_POLICIES`;
 *   3. добавь тест в `hanging.test.ts` и строчку в docs/RULES.md.
 * scoreHand и экраны менять не нужно.
 */

/**
 * Варианты правила висяка.
 * - `carry` — соперники сразу пишут своё, очки играющих зависают до следующей сдачи. В следующей сдаче
 *   висячие очки забирает их команда, если выиграла, или соперники — если та получила бэйт.
 *   Новый висяк у той же команды копится вместе с прошлым.
 */
export type HangingMode = 'carry';

export const DEFAULT_HANGING_MODE: HangingMode = 'carry';

export const HANGING_MODE_TITLES: Record<HangingMode, string> = {
  carry: 'Очки играющих висят до следующей сдачи',
};

export interface HangingContext {
  outcome: HandOutcome;
  playing: TeamId;
  /** Очки каждой команды за сдачу: карты + свои комбинации + белла. */
  raw: Record<TeamId, number>;
  /** Висяк, пришедший с прошлой сдачи. */
  hangingIn: Hanging | null;
}

export interface HangingEffect {
  /** Сколько добавить каждой команде к записи за сдачу (поверх обычного подсчёта). */
  bonus: Record<TeamId, number>;
  /** Висяк, который уходит в следующую сдачу. */
  hangingOut: Hanging | null;
}

type HangingPolicy = (ctx: HangingContext) => HangingEffect;

const carry: HangingPolicy = ({ outcome, playing, raw, hangingIn }) => {
  const bonus: Record<TeamId, number> = { A: 0, B: 0 };
  const owner = hangingIn?.team ?? null;
  const points = hangingIn?.points ?? 0;

  if (outcome === 'penalty') {
    // Сдача не состоялась — висяк ждёт следующую.
    return { bonus, hangingOut: hangingIn };
  }
  if (outcome === 'closed') {
    // Наследие (старые сдачи с досрочным закрытием): висяк забирают закрывшие, если он их; чужой висяк сгорает вместе с партией.
    if (owner === playing) bonus[owner] += points;
    return { bonus, hangingOut: null };
  }
  if (outcome === 'made') {
    if (owner) bonus[owner] += points;
    return { bonus, hangingOut: null };
  }
  if (outcome === 'bait') {
    // Висяк уходит соперникам получивших бэйт — даже если висяк был не у играющих.
    if (owner) bonus[other(playing)] += points;
    return { bonus, hangingOut: null };
  }
  // Снова висяк: прошлый висяк той же команды копится, чужой — достаётся своему владельцу.
  if (owner && owner !== playing) bonus[owner] += points;
  const carried = owner === playing ? points : 0;
  return { bonus, hangingOut: { team: playing, points: raw[playing] + carried } };
};

export const HANGING_POLICIES: Record<HangingMode, HangingPolicy> = { carry };

/** Применяет правило висяка; неизвестный или не заданный режим (старые партии) — `carry`. */
export function applyHanging(mode: HangingMode | undefined, ctx: HangingContext): HangingEffect {
  const policy = HANGING_POLICIES[mode ?? DEFAULT_HANGING_MODE] ?? HANGING_POLICIES[DEFAULT_HANGING_MODE];
  return policy(ctx);
}
