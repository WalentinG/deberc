import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { DEFAULT_PRESET } from './domain/rules';
import type { HandInput, Match, Rules, Team, TeamId } from './domain/types';
import { TELEGRAM_THEME_ID } from './themes/themes';

export type Screen =
  | { name: 'home' }
  | { name: 'newMatch' }
  | { name: 'scoresheet'; matchId: string }
  | { name: 'hand'; matchId: string; handId?: string }
  | { name: 'settings' };

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

interface State {
  matches: Match[];
  themeId: string;
  /** Стек экранов: последний — текущий. Не сохраняется. */
  stack: Screen[];

  go(screen: Screen): void;
  back(): void;
  reset(screen: Screen): void;

  createMatch(teams: Record<TeamId, Team>, rules: Rules, firstDealer: TeamId): string;
  addHand(matchId: string, input: HandInput): void;
  updateHand(matchId: string, handId: string, input: HandInput): void;
  removeHand(matchId: string, handId: string): void;
  finishMatch(matchId: string): void;
  deleteMatch(matchId: string): void;
  setTheme(id: string): void;
}

const patchMatch = (matches: Match[], id: string, fn: (m: Match) => Match) =>
  matches.map((m) => (m.id === id ? fn(m) : m));

export const useStore = create<State>()(
  persist(
    (set) => ({
      matches: [],
      themeId: TELEGRAM_THEME_ID,
      stack: [{ name: 'home' }],

      go: (screen) => set((s) => ({ stack: [...s.stack, screen] })),
      back: () => set((s) => ({ stack: s.stack.length > 1 ? s.stack.slice(0, -1) : s.stack })),
      reset: (screen) => set({ stack: [{ name: 'home' }, screen] }),

      createMatch: (teams, rules, firstDealer) => {
        const id = uid();
        const match: Match = { id, createdAt: Date.now(), teams, rules, firstDealer, hands: [], finishedAt: null };
        set((s) => ({ matches: [match, ...s.matches] }));
        return id;
      },
      addHand: (matchId, input) =>
        set((s) => ({
          matches: patchMatch(s.matches, matchId, (m) => ({
            ...m,
            hands: [...m.hands, { id: uid(), input, createdAt: Date.now() }],
          })),
        })),
      updateHand: (matchId, handId, input) =>
        set((s) => ({
          matches: patchMatch(s.matches, matchId, (m) => ({
            ...m,
            hands: m.hands.map((h) => (h.id === handId ? { ...h, input } : h)),
          })),
        })),
      removeHand: (matchId, handId) =>
        set((s) => ({
          matches: patchMatch(s.matches, matchId, (m) => ({ ...m, hands: m.hands.filter((h) => h.id !== handId) })),
        })),
      finishMatch: (matchId) =>
        set((s) => ({ matches: patchMatch(s.matches, matchId, (m) => ({ ...m, finishedAt: Date.now() })) })),
      deleteMatch: (matchId) => set((s) => ({ matches: s.matches.filter((m) => m.id !== matchId) })),
      setTheme: (themeId) => set({ themeId }),
    }),
    {
      name: 'deberts-notes',
      version: 1,
      // Навигацию не сохраняем — после перезапуска открываемся на главной.
      partialize: (s) => ({ matches: s.matches, themeId: s.themeId }),
    },
  ),
);

export const defaultRules = (): Rules => ({ ...DEFAULT_PRESET.rules });
