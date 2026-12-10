# Deberts Notes — сервер (API)

Бэкенд Mini App: вход через Telegram и (позже) синхронизация партий.
TypeScript + [Hono](https://hono.dev), прод — Cloudflare Workers + D1 (SQLite).
Контракт API — [docs/API.md](../docs/API.md).

```
server/
  src/app.ts        приложение Hono: маршруты /v1/*, CORS, единый формат ошибок
  src/telegram.ts   проверка подписи initData (HMAC-SHA256, Web Crypto)
  src/token.ts      сессионный токен (JWT HS256, 30 дней)
  src/users.ts      upsert / чтение пользователя
  src/db.ts         подмножество API D1, которым пользуется сервер
  src/sqlite.ts     D1-совместимая обёртка над node:sqlite — для тестов и локального запуска
  src/worker.ts     точка входа Cloudflare Workers
  src/dev.ts        локальный сервер на Node (без Cloudflare)
  migrations/       схема D1 (`wrangler d1 migrations apply`)
  test/             тесты (vitest)
  wrangler.toml     конфиг Workers с плейсхолдерами
```

## Локально (без аккаунта Cloudflare)

Нужен Node ≥ 22.18 (встроенные `node:sqlite` и запуск `.ts` без сборки).

```bash
cd server
npm install
npm test            # тесты
npm run typecheck   # tsc --noEmit
cp .dev.vars.example .dev.vars   # вписать BOT_TOKEN и JWT_SECRET (тестового бота)
npm run dev         # http://localhost:8787/v1/health, база — server/local.sqlite
```

Предупреждение `ExperimentalWarning: SQLite is an experimental feature` — нормально (это только тесты и локальный запуск).

Проверить вход руками: открыть Mini App тестового бота, в консоли взять `Telegram.WebApp.initData` и
`curl -X POST localhost:8787/v1/auth/telegram -H 'Content-Type: application/json' -d '{"initData":"..."}'`.

Можно и через настоящий рантайм Workers: `npx wrangler dev` (локальная D1 в `.wrangler/`; перед этим
`npx wrangler d1 migrations apply deberts-notes --local`). Секреты он тоже берёт из `.dev.vars`.

## Деплой на Cloudflare

Один раз:

```bash
cd server
npx wrangler login                                   # аккаунт Cloudflare (бесплатного плана хватает)
npx wrangler d1 create deberts-notes                 # выведет database_id → вписать в wrangler.toml вместо <D1_DATABASE_ID>
npx wrangler d1 migrations apply deberts-notes --remote
npx wrangler secret put BOT_TOKEN                    # токен бота от @BotFather
npx wrangler secret put JWT_SECRET                   # длинная случайная строка, например: openssl rand -base64 48
```

Каждый раз: `npx wrangler deploy` (новые миграции — сначала `npx wrangler d1 migrations apply deberts-notes --remote`).
Адрес будет вида `https://deberts-notes-api.<аккаунт>.workers.dev`; проверка — `GET /v1/health`.

Несекретные настройки — `[vars]` в `wrangler.toml`: `AUTH_MAX_AGE_SECONDS` (TTL initData, по умолчанию 86400),
`ALLOWED_ORIGINS` (через запятую). Реальные токены в репозиторий не кладём: `.dev.vars` в `.gitignore`.

Автодеплоя сервера из CI пока нет — в CI только typecheck и тесты (job `server` в `.github/workflows/ci.yml`).
Когда понадобится: секрет `CLOUDFLARE_API_TOKEN` в GitHub и шаг `npx wrangler deploy`.

## Решения

- **Hono + Workers + D1** — как задано: бесплатно, без своих серверов, близко к пользователям.
- **Хранилище в тестах — встроенный `node:sqlite`, а не better-sqlite3 / Miniflare.** Нативный better-sqlite3
  требует сборки/скачивания бинарников, Miniflare тяжёлый. `node:sqlite` есть в Node 22 из коробки, это тот же SQLite,
  что и в D1, поэтому тесты гоняют настоящий SQL из `migrations/`. Сервер работает с узким интерфейсом `Db`
  (`prepare().bind().first()/run()/all()` — подмножество D1), обёртка `src/sqlite.ts` реализует его поверх `node:sqlite`.
  Модуль грузится через `createRequire`, потому что Vite 5 (vitest 2) не знает `node:sqlite`.
- **Без `@cloudflare/workers-types` и без wrangler в зависимостях** — свой интерфейс `Db` на три метода, wrangler —
  через `npx` при деплое. Зависимости: `hono`, `@hono/node-server` (локальный запуск); dev — `typescript`, `vitest`, `@types/node`.
- **TypeScript без сборки**: импорты с расширением `.ts` (`allowImportingTsExtensions`), Node ≥ 22.18 запускает их
  напрямую, wrangler (esbuild) собирает сам. Поэтому только «стираемый» синтаксис TS (без enum и т.п.).
- **Проверка initData на Web Crypto** (`crypto.subtle`), сравнение hash без раннего выхода. Поле `signature`
  (Ed25519 для сторонних проверок) не проверяем, но оно, как и требует алгоритм, входит в data_check_string.
  `auth_date` из будущего допускается не больше чем на 60 с (расхождение часов).
- **Коды ответов:** плохая подпись и старая initData — 401 (`invalid_init_data`, `init_data_expired`);
  нет `user` — 400 `user_missing` (подпись верна, но войти некем). Подпись проверяется раньше свежести,
  чтобы по неподписанным данным ничего не сообщать.
- **Токен — JWT HS256** (`hono/jwt`), 30 дней, `sub` — Telegram id строкой, `iss = "deberts-notes"`.
  Срок проверяем сами по часам приложения (их подменяют тесты). Refresh-токена нет: initData свежая при каждом
  открытии Mini App, повторный вход и есть обновление. Отзыв — только сменой `JWT_SECRET`.
- **`/me` не обновляет `last_seen_at`** — запись в базу только при входе (меньше записей в D1).
  `/me` на удалённого пользователя — 401 `unauthorized`, чтобы клиент перелогинился.
- **Схема:** `users.id` — Telegram id (INTEGER PK), булевы — 0/1, время — ISO-строки UTC. `matches` — только DDL:
  ключ `(owner_id, id)` (id партии приходит с клиента), JSON в `data`, `version`, мягкое удаление `deleted_at`.
  Миграции идемпотентны (`IF NOT EXISTS`), локальный сервер применяет их при старте.
- **CORS:** `walenting.github.io`, `localhost:5173`, `127.0.0.1:5173`; переопределяется `ALLOWED_ORIGINS`.
  Telegram открывает Mini App с того же адреса GitHub Pages, так что этого достаточно.
- **Версия сервера** (`src/version.ts`) — отдельная от фронтенда, сверяется тестом с `server/package.json`.
- **Пока нет:** rate limiting (на бесплатном Workers можно включить правилами Cloudflare), логирования запросов,
  автодеплоя сервера.
