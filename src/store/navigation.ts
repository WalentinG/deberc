// Навигация (стек экранов) и окна поверх экрана. Не сохраняется: после перезапуска открываемся на главной.
import type { ShareEntity } from '../api/client';
import type { LayoutIndex } from '../domain/roundRobin';
import type { Match } from '../domain/types';
import type { Slice } from './state';

export type Screen =
  | { name: 'home' }
  | { name: 'newMatch' }
  /** scope: чьи правила правим — черновика новой партии или «по умолчанию» из настроек. */
  | { name: 'rules'; scope: 'draft' | 'defaults' | 'match' }
  /** Настройки партии (из записки): цель, правила, кто сдает, начальный счет, расчет — с пересчетом. */
  | { name: 'matchSettings'; matchId: string }
  | { name: 'scoresheet'; matchId: string }
  | { name: 'hand'; matchId: string; handId?: string }
  | { name: 'end'; matchId: string }
  /** Серия партий: счет по партиям, список партий, общий расчет. */
  | { name: 'series'; seriesId: string }
  /** Новая круговая: 4 игрока, правила, расчет, первая пара. */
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
  /** Вид записки → Строка сдач (со штрихами / спокойная). */
  | { name: 'dealBar' }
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
  /** Приглашение по ссылке / QR: кто зовет, во что, с какой ролью, «Присоединиться». Только когда сервер настроен. */
  | { name: 'invite'; code: string }
  /** Общий доступ к партии, серии или круговой: роль, «Отправить в Telegram», QR, участники. */
  | { name: 'share'; entity: ShareEntity; id: string };

/** Куда ведет нажатие на партию в списке: законченная — итоги, идущая — записка. */
export const matchScreen = (match: Pick<Match, 'id' | 'finishedAt'>): Screen =>
  match.finishedAt !== null ? { name: 'end', matchId: match.id } : { name: 'scoresheet', matchId: match.id };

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

export interface NavigationSlice {
  /** Открытое окно подтверждения. Не сохраняется. */
  confirm: ConfirmRequest | null;
  ask(request: ConfirmRequest): void;
  closeConfirm(): void;
  /** Открытая картинка на весь экран. Не сохраняется. */
  image: ImageRequest | null;
  showImage(image: ImageRequest): void;
  closeImage(): void;
  /** Стек экранов: последний — текущий. Не сохраняется. */
  stack: Screen[];

  go(screen: Screen): void;
  back(): void;
  reset(screen: Screen): void;
  /** На главную, без истории переходов. */
  goHome(): void;
}

export const createNavigation: Slice<NavigationSlice> = (set) => ({
  stack: [{ name: 'home' }],
  confirm: null,
  ask: (confirm) => set({ confirm }),
  closeConfirm: () => set({ confirm: null }),
  image: null,
  showImage: (image) => set({ image }),
  closeImage: () => set({ image: null }),

  go: (screen) => set((s) => ({ stack: [...s.stack, screen] })),
  // Открыта картинка на весь экран — «Назад» сначала закрывает ее.
  back: () => set((s) => (s.image ? { image: null } : { stack: s.stack.length > 1 ? s.stack.slice(0, -1) : s.stack })),
  reset: (screen) => set({ stack: [{ name: 'home' }, screen] }),
  goHome: () => set({ stack: [{ name: 'home' }] }),
});
