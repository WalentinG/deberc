import { t, type Lang } from './i18n';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { DEFAULT_PRESET } from './domain/rules';
import { reopenSeries, resolveSeriesPrefs, type SeriesAutoClose, type SeriesDraft, type SeriesStart } from './domain/series';
import type { HandInput, Match, Rules, Stake, Team, TeamId } from './domain/types';
import { roundRobinTemplate, type LayoutIndex, type RoundRobinMatchSetup, type RoundRobinSummary } from './domain/roundRobin';
import { applyMatchEdit, editedFields, matchEditOf, type MatchEdit } from './domain/matchSettings';
import { DEFAULT_THEME_ID, knownThemeId, THEME_RESET, withThemeReset, type SchemeMode } from './themes/themes';

/** Номер разового включения «Кто сдаёт следующим» всем. Поднять — включить всем ещё раз. */
export const NEXT_DEALER_RESET = 1;
/** Сохранение без отметки (или со старой) — «Кто сдаёт следующим» включается и ставится отметка. */
export function withNextDealerOn<S extends { showNextDealer?: boolean; nextDealerReset?: number }>(settings: S): S {
  if ((settings.nextDealerReset ?? 0) >= NEXT_DEALER_RESET) return settings;
  return { ...settings, showNextDealer: true, nextDealerReset: NEXT_DEALER_RESET };
}
import { TOMBSTONE_TTL } from './cloud/merge';
import { stakeMode } from './domain/stake';
import { SIGNED_OUT_VIEW, type AccountView } from './api/account';
import { SYNC_OFF_VIEW, type SyncView } from './api/syncView';
import { EMPTY_SHARED, type SharedState } from './api/shareModel';
import type { PlayedWith, ShareEntity } from './api/client';
import { type HideableMark, type MarkStyle } from './components/marks/icons';
import { track, setEnabled, setUserProps } from './analytics/core';
import { matchCreatedProps, matchFinishedProps, roundRobinProps } from './analytics/matchProps';
import { rulesDiff, settingsDiff, snake } from './analytics/settings';
import { DEFAULT_LEDGER_FORMAT, type DealerStyle, type ScoreHeaderMode, type LedgerAlign, type LedgerFontId, type LedgerFormat } from './components/ledgerView';

export type Screen =
  | { name: 'home' }
  | { name: 'newMatch' }
  /** scope: чьи правила правим — черновика новой партии или «по умолчанию» из настроек. */
  | { name: 'rules'; scope: 'draft' | 'defaults' | 'match' }
  /** Настройки партии (из записки): цель, правила, кто сдаёт, начальный счёт, расчёт — с пересчётом. */
  | { name: 'matchSettings'; matchId: string }
  | { name: 'scoresheet'; matchId: string }
  | { name: 'hand'; matchId: string; handId?: string }
  | { name: 'end'; matchId: string }
  /** Серия партий: счёт по партиям, список партий, общий расчёт. */
  | { name: 'series'; seriesId: string }
  /** Новая круговая: 4 игрока, правила, расчёт, первая пара. */
  | { name: 'newRoundRobin' }
  /** Круговая: таблица игроков, кто кому, партии. */
  | { name: 'roundRobin'; id: string }
  | { name: 'roundRobinSeating'; id: string; layout: LayoutIndex }
  | { name: 'history' }
  | { name: 'settings' }
  /** Настройки → Серии партий. */
  | { name: 'seriesSettings' }
  | { name: 'appearance' }
  | { name: 'ledgerFormat' }
  | { name: 'markStyle' }
  | { name: 'ledgerFont' }
  | { name: 'dealerStyle' }
  | { name: 'scoreHeader' }
  /** Вид записки → Порядок сдач (новые снизу / сверху). */
  | { name: 'handOrder' }
  | { name: 'changelog' }
  /** Справка: как вести записку, правила игры, помощник для спорных сдач. */
  | { name: 'helpHowTo' }
  | { name: 'helpRules' }
  | { name: 'helpDisputes' }
  /** Справка «Ачивки»: все ачивки со значками и условиями; focus — к какой прокрутить (нажали «Все ачивки» у значка). */
  | { name: 'helpAchievements'; focus?: string }
  | { name: 'homeScreenGuide' }
  | { name: 'appQr' }
  | { name: 'wordInput' }
  /** Профиль: аватар, имя, режим онлайн/офлайн, «Выйти на этом телефоне». Только когда сервер настроен. */
  | { name: 'profile' }
  /** Приглашение по ссылке / QR: кто зовёт, во что, с какой ролью, «Присоединиться». Только когда сервер настроен. */
  | { name: 'invite'; code: string }
  /** Общий доступ к партии, серии или круговой: роль, «Отправить в Telegram», QR, участники. */
  | { name: 'share'; entity: ShareEntity; id: string };

/** Куда ведёт нажатие на партию в списке: законченная — итоги, идущая — записка. */
export const matchScreen = (match: Pick<Match, 'id' | 'finishedAt'>): Screen =>
  match.finishedAt !== null ? { name: 'end', matchId: match.id } : { name: 'scoresheet', matchId: match.id };

/** Черновик новой партии. Живёт в сторе, чтобы не теряться при переходе на «Правила» и обратно. */
/** Отменённые подряд сдачи одной партии (последняя отменённая — в конце). */
export interface UndoneHands {
  matchId: string;
  entries: {
    /** id отменённой сдачи. */
    id: string;
    input: HandInput;
    /** Была ли партия законченной до отмены — «Вернуть» восстановит как было. */
    finishedAt: number | null;
    /** Сдачи партии сразу после отмены: изменились (облако, другой телефон) — вернуть уже нельзя. */
    handIds: string[];
  }[];
}

/** Что вернёт «Вернуть сдачу» (null — нечего): только если с отмены партия не менялась. */
export function canRedo(undone: UndoneHands | null, match: Pick<Match, 'id' | 'hands'> | undefined) {
  if (!undone || !match || undone.matchId !== match.id) return null;
  const entry = undone.entries[undone.entries.length - 1];
  if (!entry) return null;
  const ids = match.hands.map((h) => h.id);
  return ids.length === entry.handIds.length && ids.every((id, i) => id === entry.handIds[i]) ? entry : null;
}

export interface MatchDraft {
  /** Названия пар. Игроков у обычной партии больше не вписывают (поле убрали); у старых партий они могут остаться. */
  names: Record<TeamId, string>;
  rules: Rules;
  firstDealer: TeamId;
  /** Начальный счёт; null — с нуля. */
  start?: Record<TeamId, number> | null;
  /** Расчёт (игра на интерес); null — без расчёта. */
  stake?: Stake | null;
  /** Реванш: id партии, после которой играем, — с ней новая партия может составить серию. */
  rematchOf?: string;
  /** Карточка «Серия»: что тронули руками (тумблер, «начать новую серию»). См. domain/series.ts: seriesChoice. */
  series?: SeriesDraft;
  /** С какой партии уже подставили правила и расчёт продолжаемой серии — чтобы не подставлять поверх правок ещё раз. */
  prefilledFrom?: string;
  /** Черновик «Новой круговой»: имена четырёх игроков и первая пара (правила, расчёт, кто сдаёт — общие поля выше). */
  roundRobin?: {
    players: string[];
    layout: LayoutIndex;
    userIds?: (number | null)[];
    /** «Порядок за столом» включён: кто где сидит (индексы игроков по часовой) и кто сдаёт первым. Нет — выключен. */
    seating?: { table: number[]; dealer: number };
  };
  /**
   * Игроки за столом обычной партии (только когда сервер настроен): 4 места — A1, A2, B1, B2 — с именем и,
   * если выбран по аватарке из «С кем играл», Telegram id. Нет — поле не показывали.
   */
  players?: { names: string[]; userIds: (number | null)[] };
  /** Партию вписывают игроками (4 имени, пары 1·2 и 3·4), а не названиями команд; тогда обязательна посадка. */
  playersMode?: boolean;
  /** Посадка партии игроками: места по часовой и кто сдаёт первым (индексы [A1, A2, B1, B2]). */
  seating?: { table: number[]; dealer: number };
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
  /** Ввод сдачи: над «Записать» — счёт партии двумя крупными блоками (сейчас / каким станет). По умолчанию выключено. */
  handScore?: boolean;
  /** «За слово» при вводе сдачи: 'combos' — терцы, полтины, белла по отдельности; 'game' — номер игры (182, 202…). Не задано — комбинациями. */
  wordInput?: 'combos' | 'game';
  /** Полноэкранный режим Telegram (Bot API 8.0+). Не задано — выключен. */
  fullscreen?: boolean;
  /** Не давать экрану гаснуть, пока открыта записка или ввод сдачи незаконченной партии. Не задано — выключено. */
  keepAwake?: boolean;
  /** Пометки в записке: словами или значками (см. components/marks). Не задано — игривые. */
  markStyle?: MarkStyle;
  /** Пометки, которые не показывать в записке (терц, белла…). Не задано — показывать все. */
  hiddenMarks?: HideableMark[];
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
  /** Показывать, кто сдаёт следующим: строка следующей сдачи с колодой у сдающих. Не задано — да. */
  showNextDealer?: boolean;
  /** Разовое включение «Кто сдаёт следующим» всем (0.71.0) уже применено. */
  nextDealerReset?: number;
  /** Расположение цифр в записке. Не задано — слева. */
  ledgerAlign?: LedgerAlign;
  /** Последний расчёт, с которым играли, — его предлагаем, когда расчёт включают в новой партии. */
  lastStake?: Stake;
  /** Какой разовый сброс темы уже применён (см. THEME_RESET в themes.ts). */
  themeReset?: number;
  /** Счёт вверху записки: не показывать / обычный / авто / крупный. Не задано — авто. */
  scoreHeader?: ScoreHeaderMode;
  /** Старый тумблер «Счёт вверху» (до 0.30): false читается как «не показывать». */
  showScoreHeader?: boolean;
  /** История сдач свёрнута. Не задано — развёрнута. */
  ledgerCollapsed?: boolean;
  /**
   * Светлая / тёмная схема для любой темы (Оформление). Не задано — «Авто»: как в Telegram (в браузере — как в системе).
   * Сбрасывается в явное 'auto', чтобы сброс дошёл через облако до других устройств.
   */
  colorScheme?: SchemeMode;
  /** Язык интерфейса. Не задано — по языку Telegram. */
  language?: Lang;
  /** Последняя версия, чей «Что нового» пользователь открывал. */
  seenVersion?: string;
  // Серии партий (см. domain/series.ts: resolveSeriesPrefs). Не задано — как до этих настроек.
  /** Серии вообще. Не задано — включены. Выключены — серий нигде нет, но seriesId партий не стираются. */
  seriesEnabled?: boolean;
  /** «Реванш продолжает серию»: есть что продолжать — тумблер «Серия» в новой партии включён сам. Не задано — да. */
  seriesRematch?: boolean;
  /** Серия заканчивается сама через 3 / 6 / 12 / 24 часа без событий или никогда. Не задано — 12. Для новых серий — по умолчанию. */
  seriesAutoClose?: SeriesAutoClose;
  /** Чип серии в записке. Не задано — да. */
  seriesLedgerLine?: boolean;
  /** «Отправлять анонимную статистику» (docs/ANALYTICS.md). Не задано — включено. */
  analytics?: boolean;
}

/** off — облака нет (браузер, старый Telegram); ok — синхронизируется; error — облако не ответило. */
export type CloudStatus = 'off' | 'ok' | 'error';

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

/** Картинка на весь экран — показывается окном ImageViewer («Поделиться картинкой» без системного окна). */
export interface ImageRequest {
  /** Адрес картинки (data:). */
  src: string;
  /** Что на картинке — словами. */
  alt: string;
}

interface State {
  /** Открытое окно подтверждения. Не сохраняется. */
  confirm: ConfirmRequest | null;
  ask(request: ConfirmRequest): void;
  closeConfirm(): void;
  /** Открытая картинка на весь экран. Не сохраняется. */
  image: ImageRequest | null;
  showImage(image: ImageRequest): void;
  closeImage(): void;

  matches: Match[];
  /** Удалённые партии: id → когда удалили. Нужны, чтобы удаление дошло до облака и других устройств. */
  deleted: Record<string, number>;
  /** Когда меняли тему, настройки или правила по умолчанию — для слияния с облаком. */
  settingsAt?: number;
  /** Где сейчас хранятся данные: только здесь, в облаке Telegram, или облако не отвечает. Не сохраняется. */
  cloud: CloudStatus;
  /** Вход на сервер и режим соединения (см. api/account.ts). Не сохраняется: токен и профиль — в своих ключах localStorage. */
  account: AccountView;
  /** Синхронизация партий с сервером (см. api/sync.ts): когда была, сколько ждёт отправки. Не сохраняется. */
  sync: SyncView;
  /** Общий доступ: мои роли в общих партиях и группах, их участники (api/shareModel.ts). Сохраняется — работает без сети. */
  shared: SharedState;
  /** «С кем играл» (GET /v1/people) — кэш для выбора игроков без сети. userId — чей кэш. */
  people: { userId: number | null; list: PlayedWith[] };
  /** По каким партиям / группам в этом запуске создали приглашение — их записка сверяется часто. Не сохраняется. */
  liveHints: Record<string, true>;
  themeId: string;
  settings: AppSettings;
  /** Правила, с которыми создаётся новая партия. */
  defaultRules: Rules;
  /** Черновик новой партии. Не сохраняется. */
  draft: MatchDraft | null;
  /** Черновик «Настроек партии» (правила правятся на отдельном экране). Не сохраняется. */
  matchEdit: MatchEdit | null;
  /**
   * Отменённые подряд сдачи (стрелка «Отменить» в записке) — их можно вернуть стрелкой «Вернуть».
   * Любая другая правка партии сбрасывает. Не сохраняется.
   */
  undone: UndoneHands | null;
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
  /** «Настройки партии»: начать правку с текущих значений партии. */
  startMatchEdit(matchId: string): void;
  patchMatchEdit(patch: Partial<MatchEdit>): void;
  /** Сохранить «Настройки партии»: всё пересчитается из сдач; в круговой расчёт — во всех её партиях. */
  applyMatchSettings(edit: MatchEdit): void;
  /** Черновик новой круговой: пустой или «Сыграть ещё такую же» — те же игроки, правила и расчёт. */
  startRoundRobinDraft(from?: Pick<RoundRobinSummary, 'players' | 'rules' | 'stake' | 'userIds'>): void;
  setDefaultRules(rules: Rules): void;
  patchSettings(patch: Partial<AppSettings>): void;

  createMatch(
    teams: Record<TeamId, Team>,
    rules: Rules,
    firstDealer: TeamId,
    start?: Record<TeamId, number> | null,
    stake?: Stake | null,
    /** Серия, в которую встаёт партия (см. domain/series.ts: seriesChoice); нет — партия сама по себе. */
    series?: SeriesStart | null,
    /** Партия игроками: посадка и кто сдаёт первым (см. Match.seating). */
    seating?: { table: number[]; dealer: number } | null,
  ): string;
  /** Партия круговой (первая или следующая) — см. domain/roundRobin.ts. Возвращает id партии. */
  createRoundRobinMatch(setup: RoundRobinMatchSetup): string;
  /** «Закончить круговую» / «Возобновить»: отметка во всех партиях круговой. */
  closeRoundRobin(id: string): void;
  reopenRoundRobin(id: string): void;
  /** «Закончить серию»: отметка во всех партиях серии — новые партии в неё больше не попадут. */
  closeSeries(seriesId: string): void;
  /** «Возобновить серию»: снимает закрытие, ставит отметку возобновления; другая идущая серия тех же пар закрывается. */
  reopenSeries(seriesId: string): void;
  /** Меняет или убирает (null) расчёт партии. Заданный расчёт запоминается как последний. */
  setStake(matchId: string, stake: Stake | null): void;
  addHand(matchId: string, input: HandInput): void;
  updateHand(matchId: string, handId: string, input: HandInput): void;
  removeHand(matchId: string, handId: string): void;
  /** «Отменить последнюю сдачу» из записки: убирает её и запоминает — её можно вернуть (redoHand). */
  undoHand(matchId: string): void;
  /** «Вернуть сдачу»: последнюю отменённую — обратно, как была (и законченность партии тоже). */
  redoHand(matchId: string): void;
  finishMatch(matchId: string): void;
  deleteMatch(matchId: string): void;
  setTheme(id: string): void;
  /** Вернуть вид записки, оформление и правила по умолчанию к исходным (партии, язык и расчёт не трогаем). */
  resetSettings(): void;
}

/** Меняет партию и отмечает время изменения. */
const patchMatch = (matches: Match[], id: string, fn: (m: Match) => Match) =>
  matches.map((m) => (m.id === id ? { ...fn(m), updatedAt: Date.now() } : m));

/** Отметка «закончили» / «возобновили» круговую — во все её партии (действует более поздняя). */
const stampRoundRobin = (matches: Match[], id: string, field: 'closedAt' | 'reopenedAt') => {
  // Строго позже прежних отметок — даже если нажали дважды в одну миллисекунду.
  const own = matches.filter((m) => m.roundRobin?.id === id);
  const now = Math.max(Date.now(), ...own.map((m) => Math.max(m.roundRobin?.closedAt ?? 0, m.roundRobin?.reopenedAt ?? 0) + 1));
  return matches.map((m) => (m.roundRobin?.id === id ? { ...m, roundRobin: { ...m.roundRobin, [field]: now }, updatedAt: now } : m));
};

/** Последний использованный расчёт — в настройках: вместе с ними сохраняется и уходит в облако. */
const rememberStake = (s: Pick<State, 'settings'>, stake: Stake | null | undefined) =>
  stake ? { settings: { ...s.settings, lastStake: { ...stake } }, settingsAt: Date.now() } : {};

/** Настройки нового пользователя — к ним же возвращает «Сбросить настройки». */
/** Настройки нового пользователя (выбраны владельцем: прибавка над итогом, цифры по центру, линейные значки,
 *  сдававшие — номером сбоку, полноэкранный режим). У старых сохранений незаданное поле читается как раньше. */
const defaultSettings = (): AppSettings => ({
  haptics: true,
  confirmUndo: false,
  showKeypad: false,
  markStyle: 'line',
  ledgerFormat: DEFAULT_LEDGER_FORMAT,
  ledgerAlign: 'center',
  dealerStyle: 'number',
  fullscreen: true,
  colorScheme: 'auto',
  themeReset: THEME_RESET,
  showNextDealer: true,
  nextDealerReset: NEXT_DEALER_RESET,
});

export const useStore = create<State>()(
  persist(
    (set, get) => ({
      matches: [],
      deleted: {},
      cloud: 'off',
      account: SIGNED_OUT_VIEW,
      sync: SYNC_OFF_VIEW,
      shared: EMPTY_SHARED,
      people: { userId: null, list: [] },
      liveHints: {},
      themeId: DEFAULT_THEME_ID,
      settings: defaultSettings(),
      defaultRules: { ...DEFAULT_PRESET.rules },
      draft: null,
      matchEdit: null,
      undone: null,
      stack: [{ name: 'home' }],
      confirm: null,
      ask: (confirm) => set({ confirm }),
      closeConfirm: () => set({ confirm: null }),
      image: null,
      showImage: (image) => set({ image }),
      closeImage: () => set({ image: null }),

      go: (screen) => set((s) => ({ stack: [...s.stack, screen] })),
      // Открыта картинка на весь экран — «Назад» сначала закрывает её.
      back: () => set((s) => (s.image ? { image: null } : { stack: s.stack.length > 1 ? s.stack.slice(0, -1) : s.stack })),
      reset: (screen) => set({ stack: [{ name: 'home' }, screen] }),
      goHome: () => set({ stack: [{ name: 'home' }] }),

      startDraft: (rematchOf) => {
        track('match_draft_opened', { kind: rematchOf ? 'rematch' : 'new' });
        if (rematchOf) track('rematch', { series_continues: Boolean(rematchOf.seriesId) });
        set((s) => ({
          draft: rematchOf
            ? {
                names: { A: rematchOf.teams.A.name, B: rematchOf.teams.B.name },
                rules: { ...rematchOf.rules },
                firstDealer: rematchOf.firstDealer,
                // Реванш — на тех же условиях. В новой партии расчёт выключен, пока его не включат.
                stake: rematchOf.stake ? { ...rematchOf.stake } : null,
                rematchOf: rematchOf.id,
                // Те же игроки за столом (выбранные по аватарке — тоже).
                ...(rematchOf.teams.A.userIds || rematchOf.teams.B.userIds
                  ? {
                      players: {
                        names: [...rematchOf.teams.A.players, ...rematchOf.teams.B.players],
                        userIds: [...(rematchOf.teams.A.userIds ?? [null, null]), ...(rematchOf.teams.B.userIds ?? [null, null])],
                      },
                    }
                  : {}),
              }
            : { names: { A: t('Мы'), B: t('Вы') }, rules: { ...s.defaultRules }, firstDealer: 'A', stake: null },
        }));
      },
      startRoundRobinDraft: (from) => {
        track('match_draft_opened', { kind: from ? 'round_robin_again' : 'round_robin' });
        set((s) => {
          const tpl: ReturnType<typeof roundRobinTemplate> = from
            ? roundRobinTemplate(from)
            : { players: ['', '', '', ''], rules: { ...s.defaultRules }, stake: null };
          return {
            draft: {
              names: { A: '', B: '' },
              rules: tpl.rules,
              firstDealer: 'A',
              stake: tpl.stake,
              roundRobin: { players: tpl.players, layout: 0, ...(tpl.userIds ? { userIds: tpl.userIds } : {}) },
            },
          };
        });
      },
      patchDraft: (patch) => set((s) => ({ draft: s.draft ? { ...s.draft, ...patch } : s.draft })),
      startMatchEdit: (matchId) => {
        const match = get().matches.find((m) => m.id === matchId);
        set({ matchEdit: match ? matchEditOf(match) : null });
      },
      patchMatchEdit: (patch) => set((s) => ({ matchEdit: s.matchEdit ? { ...s.matchEdit, ...patch } : s.matchEdit })),
      applyMatchSettings: (edit) => {
        const match = get().matches.find((m) => m.id === edit.matchId);
        if (!match) return;
        const fields = editedFields(match, edit);
        if (fields.length === 0) return;
        track('match_settings_changed', {
          fields: fields.join(','),
          finished: match.finishedAt !== null,
          round_robin: Boolean(match.roundRobin),
        });
        set((s) => ({ matches: applyMatchEdit(s.matches, edit, Date.now()), undone: null, ...(fields.includes('stake') ? rememberStake(s, edit.stake) : {}) }));
      },
      setDefaultRules: (defaultRules) => {
        const changes = rulesDiff(get().defaultRules, defaultRules);
        set({ defaultRules, settingsAt: Date.now() });
        for (const c of changes) track('default_rule_changed', c);
        if (changes.length) setUserProps(Object.fromEntries(changes.map((c) => ['rules_' + c.key, c.value])));
      },
      // Любая настройка — событие setting_changed и свойство пользователя (новые настройки считаются сами, см. analytics/settings.ts).
      patchSettings: (patch) => {
        const prev = get().settings;
        const next = { ...prev, ...patch };
        // Выключили статистику — отправка останавливается до записи в стор (последнего события не будет).
        if (next.analytics === false) setEnabled(false);
        set({ settings: next, settingsAt: Date.now() });
        if (next.analytics !== false) setEnabled(true);
        const changes = settingsDiff(prev, next, Object.keys(patch));
        for (const c of changes) track('setting_changed', { key: snake(c.key), value: c.value, from: c.from });
        if (changes.length) setUserProps(Object.fromEntries(changes.map((c) => ['s_' + snake(c.key), c.value])));
      },
      resetSettings: () => {
        track('settings_reset');
        set((s) => ({
          // Язык, «Что нового», последний расчёт и выбор про статистику — не настройки вида: их не трогаем. Партии тоже.
          settings: {
            ...defaultSettings(),
            language: s.settings.language,
            seenVersion: s.settings.seenVersion,
            lastStake: s.settings.lastStake,
            ...(s.settings.analytics !== undefined ? { analytics: s.settings.analytics } : {}),
          },
          themeId: DEFAULT_THEME_ID,
          defaultRules: { ...DEFAULT_PRESET.rules },
          settingsAt: Date.now(),
        }));
      },

      createMatch: (teams, rules, firstDealer, start, stake, series, seating) => {
        const id = uid();
        const now = Date.now();
        const match: Match = { id, createdAt: now, teams, rules, firstDealer, hands: [], finishedAt: null, updatedAt: now };
        if (seating) match.seating = { table: [...seating.table], dealer: seating.dealer };
        if (start && (start.A !== 0 || start.B !== 0)) match.start = { ...start };
        if (stake) match.stake = { ...stake };
        set((s) => {
          let matches = s.matches;
          if (series?.kind === 'join') match.seriesId = series.seriesId;
          // Новая серия с этой партии — она первая.
          if (series?.kind === 'new') match.seriesId = uid();
          // Реванш (или новая партия) после партии без серии: серия начинается с неё — обе получают один новый seriesId.
          if (series?.kind === 'start' && matches.some((m) => m.id === series.withMatch && !m.seriesId)) {
            const seriesId = uid();
            match.seriesId = seriesId;
            matches = patchMatch(matches, series.withMatch, (m) => ({ ...m, seriesId }));
          }
          return { matches: [match, ...matches], ...rememberStake(s, stake) };
        });
        track('match_created', matchCreatedProps(match, get().draft, series));
        return id;
      },
      createRoundRobinMatch: (setup) => {
        const id = uid();
        const now = Date.now();
        const match: Match = {
          id,
          createdAt: now,
          teams: setup.teams,
          rules: { ...setup.rules },
          firstDealer: setup.firstDealer,
          hands: [],
          finishedAt: null,
          updatedAt: now,
          roundRobin: { ...setup.roundRobin },
        };
        if (setup.stake) match.stake = { ...setup.stake };
        const before = get().matches.filter((m) => m.roundRobin?.id === setup.roundRobin.id).length;
        set((s) => ({ matches: [match, ...s.matches], ...rememberStake(s, setup.stake) }));
        if (before === 0) track('round_robin_created', roundRobinProps(match));
        track('round_robin_match_created', { match_no: before + 1, seating: Array.isArray(setup.roundRobin.table) });
        return id;
      },
      closeRoundRobin: (id) => {
        track('round_robin_closed');
        set((s) => ({ matches: stampRoundRobin(s.matches, id, 'closedAt') }));
      },
      reopenRoundRobin: (id) => {
        track('round_robin_reopened');
        set((s) => ({ matches: stampRoundRobin(s.matches, id, 'reopenedAt') }));
      },
      closeSeries: (seriesId) => {
        track('series_closed');
        set((s) => {
          const now = Date.now();
          return { matches: s.matches.map((m) => (m.seriesId === seriesId ? { ...m, seriesClosedAt: now, updatedAt: now } : m)) };
        });
      },
      reopenSeries: (seriesId) => {
        track('series_reopened');
        set((s) => ({ matches: reopenSeries(s.matches, seriesId, Date.now(), resolveSeriesPrefs(s.settings).idleMs) }));
      },
      setStake: (matchId, stake) => {
        track('stake_changed', { on: Boolean(stake), mode: stake ? stakeMode(stake) : 'none' });
        set((s) => ({
          matches: patchMatch(s.matches, matchId, (m) => ({ ...m, stake: stake ? { ...stake } : null })),
          ...rememberStake(s, stake),
        }));
      },
      addHand: (matchId, input) =>
        set((s) => {
          const now = Date.now();
          return {
            matches: patchMatch(s.matches, matchId, (m) => ({
              ...m,
              hands: [...m.hands, { id: uid(), input, createdAt: now, updatedAt: now }],
            })),
            undone: null,
          };
        }),
      updateHand: (matchId, handId, input) =>
        set((s) => ({
          matches: patchMatch(s.matches, matchId, (m) => ({
            ...m,
            hands: m.hands.map((h) => (h.id === handId ? { ...h, input, updatedAt: Date.now() } : h)),
          })),
          undone: null,
        })),
      removeHand: (matchId, handId) =>
        set((s) => ({
          // Отмена сдачи снова открывает завершённую партию — можно исправить победную сдачу.
          matches: patchMatch(s.matches, matchId, (m) => ({
            ...m,
            hands: m.hands.filter((h) => h.id !== handId),
            finishedAt: null,
          })),
          undone: null,
        })),
      undoHand: (matchId) =>
        set((s) => {
          const match = s.matches.find((m) => m.id === matchId);
          const last = match?.hands[match.hands.length - 1];
          if (!match || !last) return {};
          const prev = s.undone?.matchId === matchId ? s.undone.entries : [];
          const hands = match.hands.slice(0, -1);
          return {
            // Отмена сдачи снова открывает завершённую партию — можно исправить победную сдачу.
            matches: patchMatch(s.matches, matchId, (m) => ({ ...m, hands, finishedAt: null })),
            undone: { matchId, entries: [...prev, { id: last.id, input: last.input, finishedAt: match.finishedAt, handIds: hands.map((h) => h.id) }] },
          };
        }),
      redoHand: (matchId) =>
        set((s) => {
          const match = s.matches.find((m) => m.id === matchId);
          const entry = canRedo(s.undone, match);
          if (!match || !entry || !s.undone) return {};
          const now = Date.now();
          // Новый id: прежний мог уже уйти в облако/на сервер как удалённый. В более ранних отменах — тоже новый.
          const id = uid();
          const entries = s.undone.entries.slice(0, -1).map((e) => ({ ...e, handIds: e.handIds.map((h) => (h === entry.id ? id : h)) }));
          return {
            matches: patchMatch(s.matches, matchId, (m) => ({
              ...m,
              hands: [...m.hands, { id, input: entry.input, createdAt: now, updatedAt: now }],
              finishedAt: entry.finishedAt,
            })),
            undone: entries.length > 0 ? { matchId, entries } : null,
          };
        }),
      finishMatch: (matchId) => {
        const match = get().matches.find((m) => m.id === matchId);
        set((s) => ({ matches: patchMatch(s.matches, matchId, (m) => ({ ...m, finishedAt: Date.now() })), undone: null }));
        if (match && match.finishedAt === null) track('match_finished', matchFinishedProps(match, Date.now()));
      },
      deleteMatch: (matchId) => {
        const match = get().matches.find((m) => m.id === matchId);
        if (match) track('match_deleted', { hands: match.hands.length, finished: match.finishedAt !== null });
        set((s) => ({
          matches: s.matches.filter((m) => m.id !== matchId),
          // Совсем старые отметки стираем, чтобы список не рос бесконечно.
          deleted: {
            ...Object.fromEntries(Object.entries(s.deleted).filter(([, at]) => Date.now() - at < TOMBSTONE_TTL)),
            [matchId]: Date.now(),
          },
        }));
      },
      setTheme: (themeId) => {
        const from = get().themeId;
        set({ themeId, settingsAt: Date.now() });
        if (from !== themeId) {
          track('setting_changed', { key: 'theme', value: themeId, from });
          setUserProps({ s_theme: themeId });
        }
      },
    }),
    {
      name: 'deberts-notes',
      version: 2,
      // 1 → 2: у сдач появился updatedAt (синхронизация сдач по отдельности) — старым ставим время записи.
      migrate: (persisted, version) => migratePersisted(persisted, version) as never,
      // Удалённая или неизвестная тема из старого сохранения (например, «Зелёное сукно») — тема по умолчанию.
      // Разовый сброс темы (THEME_RESET): старое сохранение получает тему по умолчанию; время настроек — сейчас,
      // чтобы старые настройки из облака её не перебили.
      merge: (persisted, current) => {
        const saved = (persisted ?? {}) as Partial<State>;
        const loaded = { ...current, ...saved, themeId: knownThemeId(saved.themeId ?? current.themeId) };
        const themed = withThemeReset({ themeId: loaded.themeId, settings: loaded.settings });
        // Разовое включение «Кто сдаёт следующим» всем (NEXT_DEALER_RESET); дальше выбор игрока сохраняется.
        const reset = { ...themed, settings: withNextDealerOn(themed.settings) };
        return reset.settings === loaded.settings ? loaded : { ...loaded, ...reset, settingsAt: Date.now() };
      },
      // Навигацию не сохраняем — после перезапуска открываемся на главной.
      partialize: (s) => ({
        matches: s.matches,
        deleted: s.deleted,
        shared: s.shared,
        people: s.people,
        settingsAt: s.settingsAt,
        themeId: s.themeId,
        settings: s.settings,
        defaultRules: s.defaultRules,
      }),
    },
  ),
);

/** Миграции сохранённого стора (persist). Чистая функция — проверяется в store.test.ts. */
export function migratePersisted(persisted: unknown, version: number): unknown {
  const saved = (persisted ?? {}) as { matches?: Match[] };
  if (version < 2 && Array.isArray(saved.matches)) {
    return {
      ...saved,
      matches: saved.matches.map((m) =>
        Array.isArray(m?.hands) ? { ...m, hands: m.hands.map((h) => (h.updatedAt === undefined ? { ...h, updatedAt: h.createdAt } : h)) } : m,
      ),
    };
  }
  return saved;
}

/** Игроки команды одной строкой: «Я, Дима». */
export function joinPlayers(team: Team): string {
  return team.players.filter(Boolean).join(', ');
}
