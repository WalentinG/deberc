// Ссылки наружу — в одном месте, чтобы их было легко заменить.

/** «Написать автору» — личка автора в Telegram (внутри Telegram открывается без браузера). */
export const AUTHOR_LINK = 'https://t.me/WA1ENTIN';

/** Бот приложения в Telegram. */
export const BOT_USERNAME = 'Klabor_Deberc_Bot';

/**
 * Ссылка на приложение — «Поделиться приложением» и подпись к записке в чате.
 * `?startapp` — ссылка на главное мини-приложение бота: Telegram показывает карточку бота и сразу открывает приложение
 * (в @BotFather у бота должно быть включено Main App).
 */
export const APP_LINK = `https://t.me/${BOT_USERNAME}?startapp`;

/** Сайт приложения — открывается в обычном браузере (вне Telegram). */
export const WEB_LINK = 'https://walenting.github.io/deberc/';
