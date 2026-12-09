import { t, type Lang } from './i18n';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { DEFAULT_PRESET } from './domain/rules';
import type { HandInput, Match, Rules, Team, TeamId } from './domain/types';
import { TELEGRAM_THEME_ID } from './themes/themes';
import { DEFAULT_MARK_STYLE, type MarkStyle } from './components/marks/icons';
import { DEFAULT_LEDGER_FORMAT, type DealerStyle, type LedgerAlign, type LedgerFontId, type LedgerFormat } from './components/ledgerView';

export type Screen =
  | { name: 'home' }
  | { name: 'newMatch' }
  /** scope: чьи правила правим — черновика новой партии или «по умолчанию» из настроек. */
  | { name: 'rules'; scope: 'draft' | 'defaults' }
  | { name: 'scoresheet'; matchId: string }
  | { name: 'hand'; matchId: string; handId?: string }
  | { name: 'end'; matchId: string }
  | { name: 'history' }
  | { name: 'settings' }
  | { name: 'appearance' }
  | { name: 'ledgerFormat' }
  | { name: 'markStyle' }
  | { name: 'ledgerFont' }
  | { name: 'dealerStyle' }
  | { name: 'changelog' };

/** Черновик новой партии. Живёт в сторе, чтобы не теряться при переходе на «Правила» и обратно. */
export interface MatchDraft {
  names: Record<TeamId, string>;
  /** Имена игроков одной строкой через запятую (необязательно). */
  players: Record<TeamId, string>;
  rules: Rules;
  firstDealer: TeamId;
  /** Начальный счёт; null — с нуля. */
  start?: Record<TeamId, number> | null;
}

export interface AppSettings {
  /** Вибрация при записи сдачи. */
  haptics: boolean;
  /** Спрашивать подтверждение перед «Отменить последнюю сдачу». */
  confirmUndo: boolean;
  /** Показывать свою цифровую клавиатуру при вводе сдачи (иначе — системная цифровая). */
  showKeypad?: boolean;
  /** Голосовой ввод сдачи (диктовка с клавиатуры телефона). Не задано — выключен. */
  voiceInput?: boolean;
  /** Пометки в записке: словами или значками (см. components/marks). Не задано — игривые. */
  markStyle?: MarkStyle;
  /** Формат записки (см. components/Ledger). Не задано — «прибавка над итогом». */
  ledgerFormat?: LedgerFormat;
  /** Шрифт цифр записки (в бумажных форматах не используется). */
  ledgerFont?: LedgerFontId;
  /** Новые сдачи сверху в записке. Не задано — нет (снизу). */
  newestFirst?: boolean;
  /** Помечать в записке, кто сдавал. Не задано — нет. */
  showDealer?: boolean;
  /** Как показывать, кто сдавал. Не задано — не показывать. */
  dealerStyle?: DealerStyle;
  /** Расположение цифр в записке. Не задано — слева. */
  ledgerAlign?: LedgerAlign;
  /** Карточки со счётом над запиской. Не задано — показывать. */
  showScoreHeader?: boolean;
  /** История сдач свёрнута. Не задано — развёрнута. */
  ledgerCollapsed?: boolean;
  /** Язык интерфейса. Не задано — по языку Telegram. */
  language?: Lang;
  /** Последняя версия, чей «Что нового» пользователь открывал. */
  seenVersion?: string;
}

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

/** Запрос подтверждения — показывается окном ConfirmDialog. */
export interface ConfirmRequest {
  title: string;
  text?: string;
  okLabel: string;
  danger?: boolean;
  onOk: () => void;
  /** Своя вторая кнопка вместо «Отмена». */
  cancelLabel?: string;
  onCancel?: () => void;
}

interface State {
  /** Открытое окно подтверждения. Не сохраняется. */
  confirm: ConfirmRequest | null;
  ask(request: ConfirmRequest): void;
  closeConfirm(): void;

  matches: Match[];
  themeId: string;
  settings: AppSettings;
  /** Правила, с которыми создаётся новая партия. */
  defaultRules: Rules;
  /** Черновик новой партии. Не сохраняется. */
  draft: MatchDraft | null;
  /** Стек экранов: последний — текущий. Не сохраняется. */
  stack: Screen[];

  go(screen: Screen): void;
  back(): void;
  reset(screen: Screen): void;
  /** На главную, без истории переходов. */
  goHome(): void;

  /** Начинает черновик: пустой или «реванш» — с командами и правилами прошлой партии. */
  startDraft(rematchOf?: Match): void;
  patchDraft(patch: Partial<MatchDraft>): void;
  setDefaultRules(rules: Rules): void;
  patchSettings(patch: Partial<AppSettings>): void;

  createMatch(teams: Record<TeamId, Team>, rules: Rules, firstDealer: TeamId, start?: Record<TeamId, number> | null): string;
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
      settings: { haptics: true, confirmUndo: false, showKeypad: false, markStyle: DEFAULT_MARK_STYLE, ledgerFormat: DEFAULT_LEDGER_FORMAT },
      defaultRules: { ...DEFAULT_PRESET.rules },
      draft: null,
      stack: [{ name: 'home' }],
      confirm: null,
      ask: (confirm) => set({ confirm }),
      closeConfirm: () => set({ confirm: null }),

      go: (screen) => set((s) => ({ stack: [...s.stack, screen] })),
      back: () => set((s) => ({ stack: s.stack.length > 1 ? s.stack.slice(0, -1) : s.stack })),
      reset: (screen) => set({ stack: [{ name: 'home' }, screen] }),
      goHome: () => set({ stack: [{ name: 'home' }] }),

      startDraft: (rematchOf) =>
        set((s) => ({
          draft: rematchOf
            ? {
                names: { A: rematchOf.teams.A.name, B: rematchOf.teams.B.name },
                players: { A: joinPlayers(rematchOf.teams.A), B: joinPlayers(rematchOf.teams.B) },
                rules: { ...rematchOf.rules },
                firstDealer: rematchOf.firstDealer,
              }
            : { names: { A: t('Мы'), B: t('Вы') }, players: { A: '', B: '' }, rules: { ...s.defaultRules }, firstDealer: 'A' },
        })),
      patchDraft: (patch) => set((s) => ({ draft: s.draft ? { ...s.draft, ...patch } : s.draft })),
      setDefaultRules: (defaultRules) => set({ defaultRules }),
      patchSettings: (patch) => set((s) => ({ settings: { ...s.settings, ...patch } })),

      createMatch: (teams, rules, firstDealer, start) => {
        const id = uid();
        const match: Match = { id, createdAt: Date.now(), teams, rules, firstDealer, hands: [], finishedAt: null };
        if (start && (start.A !== 0 || start.B !== 0)) match.start = { ...start };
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
          // Отмена сдачи снова открывает завершённую партию — можно исправить победную сдачу.
          matches: patchMatch(s.matches, matchId, (m) => ({
            ...m,
            hands: m.hands.filter((h) => h.id !== handId),
            finishedAt: null,
          })),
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
      partialize: (s) => ({
        matches: s.matches,
        themeId: s.themeId,
        settings: s.settings,
        defaultRules: s.defaultRules,
      }),
    },
  ),
);

/** Игроки команды одной строкой: «Я, Дима». */
export function joinPlayers(team: Team): string {
  return team.players.filter(Boolean).join(', ');
}

/** «Я, Дима» → ['Я', 'Дима']; лишние имена отбрасываем. */
export function splitPlayers(text: string): [string, string] {
  const [a = '', b = ''] = text.split(',').map((p) => p.trim()).filter(Boolean);
  return [a, b];
}
