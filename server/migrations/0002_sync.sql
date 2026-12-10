-- Синхронизация партий, сдач, серий и круговых (docs/API.md → POST /v1/sync).
-- НЕ идемпотентна: применяется один раз (на своём сервере — учёт в schema_migrations, см. src/sqlite.ts;
-- в Cloudflare D1 — учёт wrangler в d1_migrations).
--
-- Храним ВВОД, а не итоги: счёт сервер не считает и не хранит, его считает computeMatch на телефоне.
-- Время записей (updated_at, deleted_at) — миллисекунды с телефона (для last-write-wins),
-- служебное время сервера (created_at, server_updated_at) — ISO-строки UTC.
-- seq — номер изменения на сервере (общий счётчик sync_counter): по нему отдаются изменения «после курсора».

-- Черновик таблицы из 0001 (ключ owner_id+id, эндпоинтов не было, данных нет) — заменяем.
DROP TABLE IF EXISTS matches;

-- Общий счётчик изменений: каждая запись при изменении получает следующий seq.
CREATE TABLE sync_counter (
  id  INTEGER PRIMARY KEY CHECK (id = 1),
  seq INTEGER NOT NULL
);
INSERT INTO sync_counter (id, seq) VALUES (1, 0);

-- «Группа» — серия партий или круговая. id — seriesId / roundRobin.id партий на телефоне.
-- Нужна как сущность, к которой можно выдать доступ (этап 4: доступ к группе открывает все её партии).
-- Состояние серии/круговой (закрыта, возобновлена, настройки) по-прежнему живёт в партиях.
CREATE TABLE groups (
  id                TEXT    PRIMARY KEY,
  owner_id          INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind              TEXT    NOT NULL CHECK (kind IN ('series', 'roundRobin')),
  data              TEXT    NOT NULL DEFAULT '{}',
  updated_at        INTEGER NOT NULL,
  deleted_at        INTEGER,
  seq               INTEGER NOT NULL,
  updated_by        INTEGER,
  created_at        TEXT    NOT NULL,
  server_updated_at TEXT    NOT NULL
);
CREATE INDEX idx_groups_seq ON groups (seq);
CREATE INDEX idx_groups_owner ON groups (owner_id);

-- Партия без сдач: команды, правила, расчёт, кто сдаёт, конец, серия, круговая (JSON в data).
-- series_id / round_robin_id вынесены из data для проверки доступа через группу.
CREATE TABLE matches (
  id                TEXT    PRIMARY KEY,
  owner_id          INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  series_id         TEXT,
  round_robin_id    TEXT,
  data              TEXT    NOT NULL,
  updated_at        INTEGER NOT NULL,
  deleted_at        INTEGER,
  seq               INTEGER NOT NULL,
  updated_by        INTEGER,
  created_at        TEXT    NOT NULL,
  server_updated_at TEXT    NOT NULL
);
CREATE INDEX idx_matches_seq ON matches (seq);
CREATE INDEX idx_matches_owner ON matches (owner_id);
CREATE INDEX idx_matches_series ON matches (series_id);
CREATE INDEX idx_matches_round_robin ON matches (round_robin_id);

-- Сдача: ввод игрока ({ input, createdAt } в data). Своя запись — две сдачи с двух телефонов не мешают друг другу.
CREATE TABLE hands (
  match_id          TEXT    NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  id                TEXT    NOT NULL,
  data              TEXT    NOT NULL,
  updated_at        INTEGER NOT NULL,
  deleted_at        INTEGER,
  seq               INTEGER NOT NULL,
  updated_by        INTEGER,
  created_at        TEXT    NOT NULL,
  server_updated_at TEXT    NOT NULL,
  PRIMARY KEY (match_id, id)
);
CREATE INDEX idx_hands_seq ON hands (seq);

-- Кто имеет доступ к партии или группе и с какой ролью. Пока только владельцы (role = 'owner');
-- этап 4 (ссылка/QR) добавит editor/viewer. Проверка — src/access.ts.
CREATE TABLE members (
  entity_type TEXT    NOT NULL CHECK (entity_type IN ('match', 'group')),
  entity_id   TEXT    NOT NULL,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role        TEXT    NOT NULL CHECK (role IN ('owner', 'editor', 'viewer')),
  created_at  TEXT    NOT NULL,
  PRIMARY KEY (entity_type, entity_id, user_id)
);
CREATE INDEX idx_members_user ON members (user_id, entity_type);
