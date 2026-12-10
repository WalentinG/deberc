# Deberts Notes — сервер (API)

Бэкенд Mini App: вход через Telegram и синхронизация партий, сдач, серий и круговых между телефонами игрока.
Обычный Node.js-сервер: TypeScript + [Hono](https://hono.dev) + файл SQLite. Миграции применяются сами при старте.
Контракт API — [docs/API.md](../docs/API.md).

## Запуск на своём сервере (Docker) — основной путь

Нужно: Linux-сервер (или ПК, который всегда включён) и домен, A-запись которого указывает на этот сервер.
Порты 80 и 443 должны быть открыты.

1. **Поставить Docker** с плагином compose: <https://docs.docker.com/engine/install/>.
2. **Взять код и настройки:**
   ```bash
   git clone https://github.com/WalentinG/deberc.git
   cd deberc/server
   cp .env.example .env
   ```
3. **Вписать в `.env`** две строки: `BOT_TOKEN=` (токен от @BotFather) и `DOMAIN=` (например `api.example.com`).
   Остальное можно не трогать. `JWT_SECRET` сервер при первом запуске создаст сам и сохранит рядом с базой.
4. **Запустить:**
   ```bash
   docker compose up -d
   ```
   Поднимутся два контейнера. `api` — сервер, база лежит в томе `data`. `caddy` — HTTPS: сертификат Let's Encrypt
   для `DOMAIN` он получает и продлевает сам.
5. **Проверить:** открыть `https://<домен>/v1/health`, должно прийти `{"ok":true,"version":"…"}`.
   Если нет — `docker compose logs api caddy`.
6. **Прописать адрес в GitHub:** репозиторий → Settings → Secrets and variables → Actions → Variables →
   New repository variable `API_URL` = `https://<домен>` (без `/v1` и слэша в конце).
   Или из консоли: `gh variable set API_URL --body https://<домен>`. Сборка фронтенда получает его как `VITE_API_URL`.

Обновление: `git pull && docker compose up -d --build`. Остановка: `docker compose down`.
База и секрет хранятся в томе и переживают пересборку. Удалить их вместе с томами: `docker compose down -v`.

Резервная копия (база и `jwt-secret`): остановить API, скопировать том, запустить снова.
```bash
docker compose stop api && docker compose cp api:/data ./backup-$(date +%F) && docker compose start api
```

### Без домена: Cloudflare Tunnel

Если домена или белого IP нет (домашний ПК за роутером), можно запустить только API и выставить его наружу туннелем:

```bash
docker compose up -d api                                # API на http://127.0.0.1:8787, Caddy не нужен
cloudflared tunnel --url http://localhost:8787          # cloudflared: https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/
```

`cloudflared` выведет адрес вида `https://<случайные-слова>.trycloudflare.com`, его и прописать в `API_URL`.
Быстрый туннель без аккаунта меняет адрес при каждом перезапуске, так что он годится для проверки.
Для постоянной работы нужен именованный туннель с аккаунтом Cloudflare (`cloudflared tunnel create …`) или домен с Caddy.

## Без Docker: `npm start`

Нужен Node ≥ 22.18 (встроенный `node:sqlite` и запуск `.ts` без сборки).

```bash
cd server
npm ci --omit=dev
cp .env.example .env        # вписать BOT_TOKEN
npm start                   # http://localhost:8787/v1/health, база — server/data/deberts.sqlite
```

HTTPS в этом случае нужно обеспечить самому: nginx/Caddy перед сервером или туннель.

## Настройки (`.env` или переменные окружения)

| Переменная | По умолчанию | Что это |
|---|---|---|
| `BOT_TOKEN` | — (обязательно) | токен бота, которым подписана initData. Без него сервер не стартует |
| `JWT_SECRET` | создаётся сам | секрет подписи токенов входа. Пусто — генерируется и хранится в `jwt-secret` рядом с базой (права 0600). Смена = разлогинить всех |
| `DOMAIN` | — | домен для HTTPS через Caddy (только docker compose) |
| `PORT` | `8787` | порт API |
| `DB_PATH` | `./data/deberts.sqlite` | файл базы. В Docker всегда `/data/deberts.sqlite` (том) |
| `ALLOWED_ORIGINS` | GitHub Pages + localhost:5173 | откуда можно ходить в API из браузера, через запятую |
| `AUTH_MAX_AGE_SECONDS` | `86400` | сколько initData считается свежей |

Переменные окружения важнее файла `.env`.

## Разработка

```bash
cd server
npm install
npm test            # тесты (vitest): логика, API, настоящий HTTP-сервер с файлом базы, конфиг
npm run typecheck   # tsc --noEmit
npm run dev         # как npm start, но перезапускается при изменениях
```

Предупреждение `ExperimentalWarning: SQLite is an experimental feature` нормальное (в Docker оно скрыто).

Проверить вход вручную: открыть Mini App бота, в консоли взять `Telegram.WebApp.initData`, затем
`curl -X POST localhost:8787/v1/auth/telegram -H 'Content-Type: application/json' -d '{"initData":"..."}'`.

```
server/
  src/main.ts       `npm start`: .env → конфиг → сервер
  src/config.ts     настройки из env, автогенерация JWT_SECRET
  src/server.ts     Node-сервер: @hono/node-server + SQLite-файл, миграции при старте
  src/app.ts        приложение Hono: маршруты /v1/*, CORS, единый формат ошибок
  src/storage.ts    интерфейсы репозиториев (Storage, UserRepo, SyncRepo) и их SQL-реализация
  src/sync.ts       POST /v1/sync: проверка записей, last-write-wins, tombstone, выборка после курсора
  src/access.ts     права: canRead / canWrite (владелец, members, доступ через группу) и те же правила на SQL
  src/users.ts      SQL пользователей
  src/telegram.ts   проверка подписи initData (HMAC-SHA256, Web Crypto)
  src/token.ts      сессионный токен (JWT HS256, 30 дней)
  src/db.ts         мини-интерфейс SQL-базы (prepare/bind/first/run/all — подмножество D1)
  src/sqlite.ts     этот интерфейс поверх node:sqlite + применение миграций (журнал schema_migrations)
  src/worker.ts     точка входа Cloudflare Workers (опция, см. ниже)
  migrations/       схема (SQL, применяются по порядку имён)
  test/             тесты
  Dockerfile, docker-compose.yml, Caddyfile, .env.example
  wrangler.toml     конфиг для Cloudflare Workers (опция)
```

## Решения

- **Свой сервер в первую очередь.** Владелец разворачивает сам: Docker + compose, Caddy даёт HTTPS без ручной
  возни с сертификатами. Один процесс Node и один файл SQLite: для записок с друзьями этого хватает с большим запасом,
  бэкап — это копирование одного файла.
- **SQLite через встроенный `node:sqlite`**, а не better-sqlite3: не нужны нативная сборка и скачивание бинарников,
  меньше зависимостей в образе. Включены WAL и `busy_timeout`. Модуль грузится через `createRequire`,
  потому что Vite 5 (vitest 2) не знает `node:sqlite`.
- **Хранилище за интерфейсами репозиториев** (`src/storage.ts`: `Storage { users: UserRepo }`). Маршруты не знают
  про SQL. Синхронизация партий, серий, круговых и приглашения с ролями добавятся как новые репозитории в `Storage`.
  Реализация на SQL работает поверх мини-интерфейса `Db`, который поддерживают и `node:sqlite`, и Cloudflare D1.
  Поэтому Workers-вариант сохранён без дублирования.
- **Миграции при старте, с журналом.** Файлы `migrations/*.sql` применяются по порядку имён, каждая один раз и в
  транзакции; применённые записываются в `schema_migrations`. `0001` идемпотентна, поэтому базы, созданные до журнала,
  просто «доприменяют» её. В Cloudflare D1 журнал ведёт wrangler (`d1_migrations`).
- **`JWT_SECRET` необязателен.** Если пуст, сервер создаёт случайный и хранит его в файле `jwt-secret` рядом с базой,
  в том же томе. Токены переживают перезапуск, а владельцу не нужно ничего придумывать.
- **Без `BOT_TOKEN` сервер не стартует** и пишет понятную ошибку. Работающий сервер, на котором никто не может войти,
  хуже, чем явное падение.
- **TypeScript без сборки:** импорты с `.ts`, Node ≥ 22.18 запускает их напрямую. Поэтому используется только
  «стираемый» синтаксис TS (без enum и т.п.). В образе `node:22-slim` нет dev-зависимостей.
- **Проверка initData на Web Crypto**, hash сравнивается без раннего выхода. Поле `signature` (Ed25519) не проверяется,
  но, как требует алгоритм, входит в data_check_string. `auth_date` из будущего допускается не больше чем на 60 с.
  Подпись проверяется раньше свежести.
- **Коды ответов:** плохая подпись и старая initData дают 401 (`invalid_init_data`, `init_data_expired`).
  Отсутствие `user` даёт 400 `user_missing`.
- **Токен — JWT HS256** (`hono/jwt`) на 30 дней, `sub` — Telegram id строкой. Refresh-токена нет: initData свежая
  при каждом открытии Mini App, так что повторный вход и есть обновление.
- **`/me` не обновляет `last_seen_at`:** в базу пишем только при входе.
- **Схема:** `users.id` — Telegram id, булевы — 0/1, служебное время сервера — ISO-строки UTC. Таблицы синхронизации —
  `migrations/0002_sync.sql` и docs/API.md → «Модель данных и доступ». Черновик `matches` из 0001 (ключ `owner_id+id`,
  без эндпоинтов и данных) миграция 0002 заменяет.
- **CORS:** `walenting.github.io`, `localhost:5173`, `127.0.0.1:5173`, список переопределяется через `ALLOWED_ORIGINS`.
- **CI** (job `server`): typecheck, тесты, `docker build` и запуск контейнера с проверкой `/v1/health`.
  Автодеплоя сервера нет, владелец обновляет его сам (`git pull && docker compose up -d --build`).
- **Синхронизация — по записям, а не партиями целиком.** Партия (без сдач) и каждая сдача — отдельные записи со своим
  `updatedAt` с телефона: две сдачи, записанные на двух телефонах без сети, не затирают друг друга. Last-write-wins по
  `updatedAt`; при равном времени и разном содержимом побеждает пришедшее последним (так все телефоны сходятся к одному);
  то же содержимое — ничего не меняется (повторная отправка идемпотентна, новых изменений не создаёт).
- **Удаление — tombstone** (`deleted_at`), запись не стирается: иначе старая правка с телефона без сети её бы вернула.
  Удаление партии не трогает её сдачи; сдачи удалённой партии не отдаются, а если партию «воскресили» правкой новее
  удаления (продолжили играть на другом телефоне) — её сдачи отдаются заново. Сдачу удалённой партии сервер всё равно
  принимает: она пригодится, если партия вернётся. Tombstone пока не чистятся (их мало; чистка — когда понадобится).
- **Время записи — с телефона** (`updatedAt`, мс). Часы телефонов могут расходиться: это осознанная плата за простоту.
  Время из будущего дальше чем на год отклоняется (`invalid`); подправлять время сервер не стал бы — иначе телефон,
  у которого локальное «новее», отправлял бы запись снова и снова.
- **Курсор — общий счётчик изменений `seq`** (`sync_counter`): каждая запись при изменении получает следующий номер,
  ответ отдаёт записи с `seq` больше курсора. Обмены идут строго по очереди (замок в процессе, `withLock`), чтобы
  курсор не «перескочил» номер, который другой запрос уже взял, но ещё не записал. Для одного процесса Node этого
  достаточно; для Workers/D1 с параллельными изолятами понадобится Durable Object или повтор хвоста курсора.
- **Группы (серии и круговые) — явные записи `groups`.** На телефоне серия — это партии с одним `seriesId`, круговая —
  с одним `roundRobin.id`; эти id и есть id группы на сервере (серия получает id уже при создании реванша —
  `createMatch(..., series)`). Группу создаёт сервер, когда приходит партия со ссылкой на неё (владелец — автор
  партии); телефон групп не шлёт, но контракт это позволяет. Состояние серии/круговой (закрыта, возобновлена,
  настройки) по-прежнему живёт в партиях — группа нужна как сущность для прав (этап 4: доступ к группе открывает
  все её партии).
- **Права — одна функция** `canRead` / `canWrite` (`src/access.ts`) и её SQL-двойник для выборки (`READABLE_*`).
  Владелец — `owner_id`, плюс запись `owner` в `members` при создании. Пишут `owner` и `editor`, читают все роли.
  Чужая запись с тем же id — `forbidden` (id партий генерирует телефон, совпадение — только злонамеренно).
  Этап 4 добавит в `members` editor/viewer по ссылке/QR; при выдаче доступа нужно переотдать записи группы новому
  участнику (поднять их `seq` или сбросить ему курсор) — его курсор уже прошёл их.
- **К сдачам в ответе приложены их партии**, даже если партия менялась вне этой страницы: телефону не нужно держать
  «сирот», а повторно пришедшая партия применяется идемпотентно.
- **Лимиты:** до 500 изменений и 2 МБ на запрос, 32 КБ на запись, до 500 записей в ответе (`hasMore`).
- **Пока нет:** rate limiting и журнала запросов.

## Опция: Cloudflare Workers + D1

Тот же код может работать в Cloudflare без своего сервера (`src/worker.ts`, `wrangler.toml`):

```bash
cd server
npx wrangler login
npx wrangler d1 create deberts-notes                    # database_id → в wrangler.toml вместо <D1_DATABASE_ID>
npx wrangler d1 migrations apply deberts-notes --remote
npx wrangler secret put BOT_TOKEN
npx wrangler secret put JWT_SECRET                      # здесь обязателен: openssl rand -base64 48
npx wrangler deploy                                     # → https://deberts-notes-api.<аккаунт>.workers.dev
```

Локально в рантайме Workers: `npx wrangler dev`. Секреты в этом случае берутся из `.dev.vars`
(формат как у `.env`), а локальная D1 создаётся командой `npx wrangler d1 migrations apply deberts-notes --local`.
