// Тексты для page objects: подписи ищутся на языке теста (app.useLang).
import { t as L } from '../../../src/i18n';

export { L };
// Подписи в page objects написаны по-русски и переводятся тем же словарём, что и приложение (L = t из src/i18n).
// Поэтому один и тот же сценарий можно прогнать на любом языке: app.useLang('uk').
/** Экранирует строку для RegExp. */
export const esc = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** «Начинается с подписи» — для кнопок, у которых после названия идёт подсказка. */
export const startsWith = (text: string) => new RegExp(`^${esc(L(text))}`);
