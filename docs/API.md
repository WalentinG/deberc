# API Deberts Notes (v1)

Контракт между Mini App (фронтенд) и сервером `server/`. Сервер — Hono на Node + SQLite (Docker на сервере владельца).
Как запустить и задеплоить — [server/README.md](../server/README.md).

- Базовый адрес: переменная репозитория GitHub `API_URL` → при сборке фронтенда `import.meta.env.VITE_API_URL`
  (например `https://api.example.com`, без `/v1` и слэша в конце; пусто — сервера нет, приложение работает локально).
  Локально — `http://localhost:8787`. Все пути — с префиксом `/v1`.
- Тела запросов и ответов — JSON (`Content-Type: application/json`). Поля ответов — camelCase.
- Время — строки ISO 8601 в UTC (`2026-12-10T12:00:00.000Z`).
- CORS: разрешены `https://walenting.github.io`, `http://localhost:5173`, `http://127.0.0.1:5173`
  (переопределяется переменной `ALLOWED_ORIGINS`). Разрешённые заголовки: `Authorization`, `Content-Type`.
  Куки не используются.

## Эндпоинты

### `GET /v1/health`

Жив ли сервер. Без авторизации.

```json
200 { "ok": true, "version": "0.1.0" }
```

### `POST /v1/auth/telegram`

Вход по `initData` из Telegram Mini App. Без авторизации.

Запрос:

```json
{ "initData": "<строка Telegram.WebApp.initData как есть, без изменений>" }
```

Сервер проверяет подпись по
[официальному алгоритму](https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app)
(`secret = HMAC_SHA256("WebAppData", BOT_TOKEN)`, `hash = HMAC_SHA256(secret, data_check_string)`),
затем свежесть `auth_date` (не старше `AUTH_MAX_AGE_SECONDS`, по умолчанию 24 ч; «из будущего» — не больше чем на 60 с),
затем наличие `user`. При успехе создаёт пользователя или обновляет его данные из Telegram и выдаёт токен.

Ответ `200`:

```json
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9....",
  "expiresAt": "2027-01-09T12:00:00.000Z",
  "user": {
    "id": 111222333,
    "firstName": "Alice",
    "lastName": "Doe",
    "username": "alice",
    "languageCode": "ru",
    "isPremium": true,
    "photoUrl": "https://t.me/i/userpic/320/alice.svg",
    "allowsWriteToPm": true,
    "createdAt": "2026-12-10T12:00:00.000Z",
    "lastSeenAt": "2026-12-10T12:00:00.000Z"
  }
}
```

`user` — объект `Profile`: `id` — Telegram user id (число), `firstName` — строка; `lastName`, `username`,
`languageCode`, `photoUrl` — строка или `null`; `isPremium`, `allowsWriteToPm` — `boolean`;
`createdAt` — первый вход, `lastSeenAt` — последний вход (`/me` его не меняет).

Ошибки: `400 bad_request` (тело не JSON или нет строки `initData`), `401 invalid_init_data` (нет `hash`/`auth_date`
или подпись не сошлась), `401 init_data_expired` (initData старая), `400 user_missing` (в initData нет `user`
или в нём нет `id`/`first_name`), `500 misconfigured` (на сервере не заданы секреты).

### `GET /v1/me`

Профиль текущего пользователя. Заголовок `Authorization: Bearer <token>`.

```json
200 { "user": { ...Profile } }
```

Ошибки: `401 unauthorized` (нет заголовка, токен испорчен/чужой, пользователя больше нет),
`401 token_expired` (срок токена вышел).

## Ошибки

Любая ошибка — один формат:

```json
{ "error": { "code": "init_data_expired", "message": "initData is too old, reopen the Mini App" } }
```

Фронтенд ветвится по `code` (стабилен); `message` — для логов, на английском, может меняться, пользователю не показывать.

| HTTP | `code` | Когда | Что делать фронтенду |
|---|---|---|---|
| 400 | `bad_request` | тело запроса не то | баг клиента — в лог |
| 400 | `user_missing` | в initData нет пользователя (например, открыто не из чата/меню бота) | работать без входа |
| 401 | `invalid_init_data` | подпись initData не сошлась | работать без входа |
| 401 | `init_data_expired` | initData старше TTL (приложение открыто давно) | работать без входа до следующего запуска Mini App |
| 401 | `unauthorized` | нет токена / токен недействителен / пользователь удалён | удалить токен, войти заново через `/auth/telegram` |
| 401 | `token_expired` | срок токена вышел | удалить токен, войти заново через `/auth/telegram` |
| 404 | `not_found` | нет такого пути | баг клиента |
| 500 | `misconfigured` | на сервере не заданы `BOT_TOKEN`/`JWT_SECRET` | работать без входа, повторить позже |
| 500 | `internal` | всё остальное | работать без входа, повторить позже |

Сетевые ошибки и 5xx не должны мешать игре: приложение остаётся полностью рабочим локально.

## Токен

- JWT, алгоритм HS256, подписан секретом сервера `JWT_SECRET`. Срок — 30 дней с момента входа.
- Полезная нагрузка: `{ "sub": "<telegram id строкой>", "iat": <unix-сек>, "exp": <unix-сек>, "iss": "deberts-notes" }`.
- Для фронтенда токен непрозрачен: разбирать его не нужно, срок берите из `expiresAt` ответа.
- Отзыва токенов пока нет (смена `JWT_SECRET` разлогинивает всех).

## Как фронтенду хранить и обновлять токен

1. **Хранить** `{ token, expiresAt, userId }` в `localStorage` под отдельным ключом (например, `dn-auth`),
   не в zustand-сторе партий и не в Telegram CloudStorage (токен привязан к устройству, синхронизировать его не нужно).
   Если `userId` не совпадает с `Telegram.WebApp.initDataUnsafe.user.id` — это другой аккаунт Telegram на том же
   устройстве: токен выбросить и войти заново.
2. **Входить** при старте Mini App, если токена нет, срок вышел или до конца срока осталось меньше 7 дней:
   `POST /v1/auth/telegram` с `Telegram.WebApp.initData`. initData свежая при каждом открытии Mini App,
   поэтому «обновление» токена — это просто повторный вход; отдельного refresh-эндпоинта нет.
3. **Запросы** — с заголовком `Authorization: Bearer <token>`.
4. **На `401 unauthorized` / `401 token_expired`** — удалить токен и один раз попробовать войти заново с текущей
   initData; если вход не удался (initData уже старая) — продолжать без сервера до следующего запуска.
5. **Вне Telegram** (обычный браузер, разработка) `initData` пустая — вход не выполняется, приложение работает локально.

## Где это во фронтенде

Клиент, сессия и режимы онлайн/офлайн — `src/api/` (см. `docs/SPEC.md` → «Сервер и вход»), экран — `ProfileScreen`.

## Что будет дальше

- Таблица `matches` (миграция `0001_init.sql`) — заготовка под синхронизацию партий: `(owner_id, id)` — ключ,
  `data` — партия целиком (JSON, ввод сдач), `version` — для оптимистичной блокировки, `deleted_at` — мягкое удаление.
  Эндпоинтов для неё пока нет.
