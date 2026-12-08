// Версия приложения. Источник правды — "version" в package.json (подставляется при сборке, см. vite.config.ts).
//
// Как версионируем (SemVer, пока 0.x):
//   0.MINOR.0 — релиз с новыми возможностями или заметными изменениями;
//   0.x.PATCH — только исправления.
// Каждый релиз: поднять версию в package.json И добавить запись в src/changelog.ts (это проверяет тест).

declare const __APP_VERSION__: string;
declare const __APP_COMMIT__: string;

export const APP_VERSION: string = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0';
export const APP_COMMIT: string = typeof __APP_COMMIT__ === 'string' ? __APP_COMMIT__ : '';
