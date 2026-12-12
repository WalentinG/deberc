// Каталог событий аналитики — единый типизированный список. Имена — snake_case.
// Каждое событие описано в EVENT_DOCS (когда отправляется) и таблицей в docs/ANALYTICS.md (тест сверяет).
// В свойствах — только перечисления, числа и да/нет: никаких имён команд, игроков, ников и текста.

type Team = 'A' | 'B';
type Empty = Record<string, never>;

export type ShareWhat = 'match' | 'end' | 'series' | 'round_robin' | 'app' | 'text';
export type ShareMethod = 'telegram' | 'system' | 'viewer' | 'clipboard' | 'cancelled' | 'failed';
export type HandMode = 'normal' | 'bait' | 'penalty';
/** Как ввели очки: своя клавиатура, системная, голосом, подсказка «Лыжа?», без очков (бэйт / штраф). */
export type HandInputMethod = 'keypad' | 'system' | 'voice' | 'ski_prompt' | 'none';

export interface EventProps {
  // ---- Запуск и навигация ----
  app_open: {
    source: 'telegram' | 'browser';
    platform: string;
    tg_version: string;
    lang: string;
    theme: string;
    color_scheme: string;
    app_version: string;
    fullscreen: boolean;
    has_backend: boolean;
    signed_in: boolean;
    matches_total: number;
    unfinished: number;
    first_open: boolean;
    invite_link: boolean;
  };
  screen_view: { screen: string };
  error: { kind: 'error' | 'rejection'; message: string; source: string };

  // ---- Настройки ----
  setting_changed: { key: string; value: string | number | boolean | null; from: string | number | boolean | null };
  default_rule_changed: { key: string; value: string | number | boolean | null; from: string | number | boolean | null };
  settings_reset: Empty;
  whats_new_opened: { had_unseen: boolean };

  // ---- Партии ----
  match_draft_opened: { kind: 'new' | 'rematch' | 'round_robin' | 'round_robin_again' };
  match_created: {
    kind: 'new' | 'rematch';
    preset: string;
    target: number;
    start_score: boolean;
    first_dealer: Team;
    series: 'none' | 'join' | 'new' | 'start';
    stake: 'none' | 'points' | 'match';
    players_picked: number;
    hundred: boolean;
    /** Вписали игроками (с посадкой), а не командами. */
    players_mode: boolean;
  };
  match_finished: {
    hands: number;
    duration_min: number;
    early: boolean;
    diff_bucket: string;
    round_robin: boolean;
    series: boolean;
    stake: boolean;
  };
  match_deleted: { hands: number; finished: boolean };
  match_reopened: { via: 'undo' | 'delete_hand' };
  rematch: { series_continues: boolean };
  stake_changed: { on: boolean; mode: 'none' | 'points' | 'match' };
  /** «Настройки партии»: fields — что поменяли через запятую (target, rules, dealer, start, stake). */
  match_settings_changed: { fields: string; finished: boolean; round_robin: boolean };
  /** «Вернуть сдачу» — стрелка вперёд после «Отменить последнюю сдачу». */
  hand_redone: { hand_no: number };

  // ---- Сдачи ----
  hand_recorded: {
    mode: HandMode;
    outcome: string;
    ski: boolean;
    combos: number;
    bella: boolean;
    input: HandInputMethod;
    hand_no: number;
    penalty_with_score: boolean;
    won_match: boolean;
  };
  hand_edited: { mode: HandMode; outcome: string; hand_no: number; won_match: boolean };
  hand_undone: { hand_no: number; confirm_on: boolean };
  hand_deleted: { hand_no: number };
  ski_prompt_answered: { answer: 'yes' | 'no' };
  voice_input_used: { result: 'ok' | 'partial' | 'empty' };

  // ---- Серии и круговые ----
  series_closed: Empty;
  series_reopened: Empty;
  round_robin_created: { target: number; preset: string; stake: 'none' | 'points' | 'match'; seating: boolean; players_picked: number };
  round_robin_match_created: { match_no: number; seating: boolean };
  round_robin_closed: Empty;
  round_robin_reopened: Empty;
  group_deleted: { kind: 'series' | 'round_robin'; matches: number };

  // ---- Поделиться, QR, приглашения ----
  share: { what: ShareWhat; method: ShareMethod };
  invite_created: { entity: string; role: string; ok: boolean; error: string };
  invite_sent: { entity: string; via: 'telegram' | 'qr' };
  invite_opened: { ok: boolean; error: string };
  invite_accepted: { ok: boolean; error: string; entity: string };
  invite_revoked: { ok: boolean };
  member_role_changed: { role: string; ok: boolean };
  member_removed: { self: boolean; ok: boolean };
  qr_scanned: { valid: boolean };
  home_screen_add: Empty;
  external_link: { target: 'author' };

  // ---- Аккаунт и синхронизация ----
  sign_in: { result: 'ok' | 'failed' };
  sign_out: Empty;
  sync_result: { ok: boolean; manual: boolean };

  // ---- Общие действия интерфейса ----
  /** Значок вверху экрана или пункт меню «⋯». action — подпись (ключ словаря, без имён). */
  ui_action: { action: string; surface: 'bar' | 'menu'; screen: string };
  /** Окно подтверждения: что ответили. dialog — заголовок (ключ словаря, без имён). */
  dialog_answered: { dialog: string; answer: 'ok' | 'cancel' | 'dismiss'; screen: string };
}

export type EventName = keyof EventProps;

/** Когда отправляется каждое событие — для docs/ANALYTICS.md (тест проверяет, что все события описаны). */
export const EVENT_DOCS: Record<EventName, string> = {
  app_open: 'запуск приложения',
  screen_view: 'смена экрана (стек навигации)',
  error: 'ошибка JS (не больше 5 за запуск, одинаковые — один раз)',
  setting_changed: 'любое изменение настройки (patchSettings), темы, кроме служебных',
  default_rule_changed: 'сохранили «Правила по умолчанию» — по событию на каждое изменённое правило',
  settings_reset: '«Сбросить настройки»',
  whats_new_opened: 'открыли «Что нового»',
  match_draft_opened: 'открыли «Новую партию» / «Новую круговую» (начало воронки)',
  match_created: '«Начать партию»',
  match_finished: 'партия закончена (победной сдачей или «Завершить партию»)',
  match_deleted: 'партия удалена',
  match_reopened: 'законченную партию открыли снова (отменили / удалили сдачу)',
  rematch: '«Реванш» на итогах',
  stake_changed: 'сохранили расчёт идущей партии',
  match_settings_changed: 'сохранили «Настройки партии» (записка пересчиталась)',
  hand_redone: '«Вернуть сдачу» после отмены',
  hand_recorded: 'записали новую сдачу',
  hand_edited: 'сохранили правку сдачи',
  hand_undone: '«Отменить последнюю сдачу»',
  hand_deleted: '«Удалить сдачу» в правке',
  ski_prompt_answered: 'ответ на «Лыжа у …?»',
  voice_input_used: '«Сказать сдачу» → «Готово»',
  series_closed: '«Закончить серию»',
  series_reopened: '«Возобновить серию»',
  round_robin_created: '«Начать круговую»',
  round_robin_match_created: 'следующая партия круговой',
  round_robin_closed: '«Закончить круговую»',
  round_robin_reopened: '«Возобновить круговую»',
  group_deleted: 'удалили серию или круговую целиком',
  share: 'любое «Поделиться» (картинкой, текстом, приложением)',
  invite_created: 'создана ссылка-приглашение (общий доступ)',
  invite_sent: 'приглашение отправлено в Telegram или показан QR',
  invite_opened: 'открыли приглашение (превью загрузилось или ошибка)',
  invite_accepted: '«Присоединиться» по приглашению',
  invite_revoked: '«Отозвать ссылку»',
  member_role_changed: 'сменили роль участника',
  member_removed: 'убрали участника или вышли сами',
  qr_scanned: 'отсканировали QR «Присоединиться по QR»',
  home_screen_add: '«Добавить на главный экран»',
  external_link: '«Написать автору»',
  sign_in: 'вход на сервер (тихий или кнопкой) удался / не удался',
  sign_out: '«Выйти на этом телефоне»',
  sync_result: 'синхронизация: смена «удалась ↔ ошибка» и каждая ручная',
  ui_action: 'значок вверху экрана или пункт меню «⋯»',
  dialog_answered: 'ответ в окне подтверждения',
};
