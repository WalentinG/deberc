# Анонимная статистика (продуктовая аналитика)

Зачем: видеть, сколько партий создают и доигрывают, какие настройки и фичи используют, где игроки бросают —
и решать, что доводить дальше. «Считаем всё», но **анонимно**: без имён, ников и Telegram id.

Код: `src/analytics/`. Каталог событий — `src/analytics/events.ts` (типизирован; тест сверяет его с таблицей ниже).

## Как подключить

Ключи задаются при сборке через **GitHub → Settings → Secrets and variables → Actions → Variables**
(как `API_URL`). Пусто — сервис не подключается: ни скриптов, ни запросов (это проверяют тесты).

### PostHog (основной)

1. https://eu.posthog.com → зарегистрироваться → создать проект в **EU Cloud** (данные в ЕС).
2. Project settings → **Project API key** (`phc_…`) — это публичный ключ для записи событий, не секрет.
3. GitHub Variables: `POSTHOG_KEY` = `phc_…`. Если проект не в EU Cloud — `POSTHOG_HOST` (например,
   `https://us.i.posthog.com`); по умолчанию `https://eu.i.posthog.com`.
4. В проекте PostHog рекомендуется: Project settings → **Discard client IP data** (IP не храним; страна по GeoIP
   останется) и **Person profiles: always** (свойства пользователя = снимок настроек).
5. Перезапустить деплой: Actions → «CI & Deploy» → Run workflow (или любой push в `main`).

### Google Analytics 4 (по желанию, параллельно)

1. https://analytics.google.com → Admin → Create property → Data stream «Web» (адрес GitHub Pages).
2. **Measurement ID** `G-XXXXXXX` → GitHub Variables: `GA_ID`.
3. Перезапустить деплой. Для пользовательских свойств и параметров в отчётах: Admin → Custom definitions
   → зарегистрировать нужные (`s_ledger_format`, `mode`, `key`… — у GA4 лимит 25 пользовательских свойств,
   поэтому распределение ВСЕХ настроек удобнее смотреть в PostHog).

В CI ключи прокидываются в сборку (`.github/workflows/ci.yml`, шаг `npm run build`):
`VITE_POSTHOG_KEY ← vars.POSTHOG_KEY` (по умолчанию — ключ проекта Klabor Notes, прописан в ci.yml: он публичный), `VITE_POSTHOG_HOST ← vars.POSTHOG_HOST`, `VITE_GA_ID ← vars.GA_ID`.
Локально: `VITE_POSTHOG_KEY=phc_… npm run dev`.

## Решения

- **PostHog — без posthog-js, через HTTP API `POST /batch/`.** Пакет весит ~50 КБ и тащит autocapture, cookies,
  session recording, которые всё равно пришлось бы выключать. Свой адаптер (`posthog.ts`, ~150 строк):
  очередь в памяти, пачка раз в 5 с или по 50 событий, при сворачивании приложения — сразу (`fetch keepalive`).
  Нет сети / 5xx / 429 — пачка возвращается в очередь (не больше 500 событий), ошибки глотаются.
  Очередь не сохраняется между запусками — потерять хвост офлайн-сессии допустимо.
- **GA4 — gtag.js**, подгружается только если задан `GA_ID` и только при первом событии. `client_storage: 'none'`
  (без cookies), `client_id` = id устройства, рекламные сигналы выключены, `page_view` вручную на каждый экран.
  Адрес страницы в GA не уходит (в адресе Mini App у Telegram лежат данные запуска) — только `…?screen=<экран>`.
  Без cookies GA4 считает сессией один запуск приложения.
- **Слой без привязки к сервису** (`core.ts`): `track(event, props)`, `screen(name)`, `identify(id, userProps)`,
  `setUserProps(props)`. Адаптеры: PostHog, GA4, заглушка-память (юнит-тесты) и заглушка в `window`
  (`__KLABOR_ANALYTICS__`, только если массив положил приёмочный тест до загрузки — в проде его нет).
- **Где ставим события.** Централизованно, чтобы новое считалось само:
  - стор (`store.ts`): `patchSettings` → `setting_changed` для ЛЮБОЙ настройки + свойство пользователя;
    тема, правила по умолчанию, создание / конец / удаление партий, серии, круговые, расчёт;
  - подписка на стор (`wire.ts`): смена экрана → `screen_view`, вход / выход, синхронизация, тумблер из облака;
  - общие компоненты: значки `ActionBar` и меню «⋯» `ActionSheet` → `ui_action`, окно подтверждения → `dialog_answered`;
  - фасад общего доступа (`api/index.ts` → `sharing`): приглашения и участники;
  - точечно — то, что знает только экран: способ ввода сдачи, «Лыжа?», голос, «Поделиться», QR.
- **Новая настройка** попадает в `setting_changed` автоматически; в снимок настроек — через строку в
  `SETTING_VALUES` (`analytics/settings.ts`; это `Record` по ключам `AppSettings`, без строки TypeScript не соберёт).
- **Подписи кнопок и заголовки окон → ключ словаря** (`uiKey.ts`): русская строка из `i18n/uk/`; с подставленным
  именем — шаблон (`Лыжа у {0}?`); всё незнакомое — `other`. Так в событие не попадает имя команды.

## Приватность

- **Id устройства** — случайный UUID в localStorage (`dn-anon-id`). Id запуска (сессии) — UUID v7.
- **Никогда не отправляем**: Telegram id, имена команд и игроков, ник, имя/фото профиля, текст (голосовой ввод,
  названия), коды приглашений, адрес страницы. В свойствах — только перечисления, числа, да/нет (строки ≤ 100
  символов, объекты и массивы отбрасываются слоем). Тесты проверяют по именам команд, что их нет ни в одном свойстве.
- **Вошёл на сервер** — передаём только `u_` + 32 hex от SHA-256(`klabor-analytics-v1:` + Telegram id). Это склеивает
  устройства одного человека (PostHog `$identify`, GA4 `user_id`). Честно: это псевдонимизация, а не анонимизация —
  соль лежит в открытом коде, и id (≈10 цифр) в принципе можно подобрать перебором; зато сам id не лежит в событиях
  в открытом виде. Соль менять нельзя (сломается склейка) — только вместе с префиксом `v1`. Вышел — события снова от
  id устройства.
- **Ошибки JS** (`error`): текст без адресов, длинных чисел, текста в кавычках, ≤ 100 символов; не больше 5 за запуск,
  одинаковые — один раз; файл — только имя.
- **Тумблер** «Настройки → Приложение → Отправлять анонимную статистику» (у нового игрока с 0.90.0 выключен; у прежних — включён). Выключение
  немедленно останавливает отправку: очереди очищаются, gtag получает `ga-disable-<ID>`, событие о самом выключении
  не уходит. «Сбросить настройки» выбор не трогает. Настройка синхронизируется между устройствами вместе с остальными.

### Для будущей политики конфиденциальности

> Klabor собирает анонимную статистику использования: какие экраны открываются, какие настройки выбраны, сколько
> партий и сдач записано, какие функции используются, ошибки приложения. Мы не собираем имена команд и игроков,
> ваш Telegram id, имя, ник и фото. Устройство обозначается случайным идентификатором; если вы вошли через Telegram,
> вместо id используется его необратимый хэш — чтобы считать ваши устройства одним пользователем. Данные
> обрабатывают PostHog (EU Cloud, Германия) и, если подключено, Google Analytics 4. IP-адрес не сохраняется.
> Отключить: Настройки → Приложение → «Отправлять анонимную статистику».

## Общие свойства

У каждого события: `app_version`, `source` (`telegram` | `browser`), `platform` (`tg.platform`: ios, android,
tdesktop, macos, weba…; в браузере `web`). PostHog добавляет `$session_id`, `distinct_id`.

**Свойства пользователя** (при запуске и при каждом изменении): `s_<настройка>` — каждая настройка `AppSettings`
действующим значением (`s_ledger_format`, `s_mark_style`, `s_newest_first`, `s_dealer_style`, `s_show_next_dealer`,
`s_ledger_align`, `s_ledger_font`, `s_hidden_marks`, `s_ledger_collapsed`, `s_color_scheme`,
`s_language`, `s_haptics`, `s_confirm_undo`, `s_show_keypad`, `s_voice_input`, `s_fullscreen`, `s_keep_awake`,
`s_series_enabled`, `s_series_rematch`, `s_series_auto_close`, `s_series_ledger_line`, `s_analytics`), `s_theme`,
правила по умолчанию `rules_preset`, `rules_target`, `rules_bait_penalty_from`, `rules_bait_penalty`,
`rules_ski_penalty`, `rules_hanging`, `rules_hundred`, `rules_manual_penalty`; `lang`, `app_version`, `source`,
`platform`, `signed_in`.

## Каталог событий

| Событие | Когда | Параметры |
|---|---|---|
| `app_open` | запуск приложения | source, platform, tg_version, lang, theme, color_scheme, app_version, fullscreen, has_backend, signed_in, matches_total, unfinished, first_open, invite_link |
| `screen_view` | смена экрана (по стеку навигации); PostHog — `$pageview` (`$pathname=/<экран>`), GA4 — `page_view` | screen |
| `error` | ошибка JS / необработанный Promise (≤ 5 за запуск) | kind (error/rejection), message (очищено), source (имя файла) |
| `setting_changed` | любое изменение настройки через `patchSettings`, смена темы | key (snake_case: ledger_format, theme…), value, from |
| `default_rule_changed` | сохранили «Правила по умолчанию» — по событию на правило | key (preset, target, ski_penalty…), value, from |
| `settings_reset` | «Сбросить настройки» | — |
| `whats_new_opened` | открыли «Что нового» | had_unseen |
| `match_draft_opened` | открыли «Новую партию» / «Новую круговую» (начало воронки) | kind: new / rematch / round_robin / round_robin_again |
| `match_created` | «Начать партию» | kind (new/rematch), preset (klabor/kharkiv/custom), target, start_score, first_dealer, series (none/join/new/start), stake (none/points/match), players_picked (из «С кем играл»), hundred, players_mode (вписали игроками, с посадкой) |
| `match_finished` | партия закончена (победной сдачей или «Завершить партию») | hands, duration_min, early (досрочно, без победителя), diff_bucket (0-99/100-299/300-599/600+), round_robin, series, stake |
| `match_deleted` | партия удалена | hands, finished |
| `match_reopened` | законченную партию открыли снова | via: undo / delete_hand |
| `rematch` | «Реванш» на итогах | series_continues |
| `stake_changed` | сохранили расчёт идущей партии | on, mode |
| `hand_redone` | «Вернуть сдачу» после отмены | hand_no |
| `match_settings_changed` | сохранили «Настройки партии» (записка пересчиталась) | fields (target, rules, dealer, start, stake через запятую), finished, round_robin |
| `hand_recorded` | записали новую сдачу | mode (normal/bait/penalty), outcome (made/bait/hanging/penalty), ski, combos (число), bella, input (keypad/system/voice/ski_prompt/none), hand_no, penalty_with_score, won_match |
| `hand_edited` | сохранили правку сдачи | mode, outcome, hand_no, won_match |
| `hand_undone` | «Отменить последнюю сдачу» | hand_no, confirm_on |
| `hand_deleted` | «Удалить сдачу» в правке | hand_no |
| `ski_prompt_answered` | ответ на «Лыжа у …?» | answer: yes / no |
| `voice_input_used` | «Сказать сдачу» → «Готово» | result: ok / partial / empty |
| `series_closed` | «Закончить серию» | — |
| `series_reopened` | «Возобновить серию» | — |
| `round_robin_created` | «Начать круговую» | target, preset, stake, seating, players_picked |
| `round_robin_match_created` | каждая партия круговой | match_no, seating |
| `round_robin_closed` | «Закончить круговую» | — |
| `round_robin_reopened` | «Возобновить круговую» | — |
| `group_deleted` | удалили серию или круговую целиком | kind, matches |
| `share` | любое «Поделиться» | what (match/end/series/round_robin/app/text), method (telegram/system/viewer/clipboard/cancelled/failed) |
| `invite_created` | создана ссылка-приглашение | entity, role, ok, error |
| `invite_sent` | приглашение отправлено в Telegram или показан QR | entity, via: telegram / qr |
| `invite_opened` | открыли приглашение (превью) | ok, error |
| `invite_accepted` | «Присоединиться» | ok, error, entity |
| `invite_revoked` | «Отозвать ссылку» | ok |
| `member_role_changed` | сменили роль участника | role, ok |
| `member_removed` | убрали участника или вышли сами | self, ok |
| `qr_scanned` | «Присоединиться по QR» — отсканировали | valid |
| `home_screen_add` | «Добавить на главный экран» | — |
| `external_link` | «Написать автору» | target |
| `sign_in` | вход на сервер (тихий или кнопкой) | result: ok / failed |
| `sign_out` | «Выйти на этом телефоне» | — |
| `sync_result` | синхронизация: смена «удалась ↔ ошибка» и каждая ручная | ok, manual |
| `ui_action` | значок вверху экрана или пункт меню «⋯» | action (ключ подписи), surface (bar/menu), screen |
| `dialog_answered` | ответ в окне подтверждения | dialog (ключ заголовка), answer (ok/cancel/dismiss), screen |

## Идеи дашбордов (PostHog)

- **Партий в день**: Trends → `match_created`, total count, interval day; рядом `match_finished`.
- **Активные игроки**: Trends → `app_open`, unique users, DAU / WAU; разбивка по `source`, `platform`.
- **Воронка партии**: Funnels → `match_draft_opened` → `match_created` → `hand_recorded` → `match_finished`
  (окно 1 день). Разбивка по `preset`, `target`, `kind` (новая / реванш).
- **Распределение каждой настройки**: Trends → `app_open`, unique users, breakdown по свойству пользователя
  `s_ledger_format` (и так же `s_mark_style`, `s_dealer_style`, `s_theme`, `s_language`…); визуализация — pie.
  Например, **доля «Новые сдачи сверху»** = breakdown по `s_newest_first`.
- **Что переключают**: Trends → `setting_changed`, breakdown по `key`; таблица `key × value`.
- **Способ ввода сдачи**: `hand_recorded` breakdown по `input` (своя клавиатура / голос / подсказка).
- **Режимы сдачи**: `hand_recorded` breakdown по `mode`, `outcome`; доля лыж, бэйтов, штрафов.
- **Длительность и длина партии**: `match_finished` — среднее `duration_min`, `hands`; доля `early`.
- **Серии и круговые**: `match_created` breakdown по `series`; `round_robin_created` по дням.
- **Отмены и правки** (удобство ввода): `hand_undone`, `hand_edited` на 100 `hand_recorded`.
- **Поделиться**: `share` breakdown по `what` × `method`.
- **Самые нажимаемые значки и пункты «⋯»**: `ui_action` breakdown по `action`, фильтр по `screen`.
- **Ошибки**: `error` breakdown по `message`, по `app_version`.
- **Удержание**: Retention → `app_open` → `match_created`, неделя к неделе.

## Тесты

- `src/analytics/analytics.test.ts` — слой (общие свойства, только простые значения, обрезка), выключение,
  без ключей нет адаптеров, адаптер PostHog (пачки, хост, `$pageview`/`$set`/`$identify`, офлайн, повтор, выключение,
  keepalive), снимок настроек (каждая настройка), diff, свойства партии без имён, id/хэш, очистка ошибок, `uiKey`,
  все события каталога описаны здесь.
- `src/screens/analytics.test.tsx` — экраны: тумблер → `setting_changed` и свойство; тумблер статистики (выключение
  останавливает всё); `match_created`, `hand_recorded` (способы ввода), «Лыжа?», `ui_action`, `dialog_answered`,
  `match_deleted`; без ключей — ни скриптов, ни запросов; запуск — `app_open` и снимок всех настроек; адаптер GA4.
- `e2e/analytics.spec.ts` — партия в браузере собирает ожидаемую последовательность событий через заглушку;
  без ключей ни одного запроса к posthog / google; выключили статистику — событий нет.
