-- Пользователи Telegram. id — Telegram user id (до 2^52, помещается в INTEGER).
-- Время — ISO 8601 UTC (TEXT), булевы — INTEGER 0/1.
CREATE TABLE IF NOT EXISTS users (
  id                 INTEGER PRIMARY KEY,
  first_name         TEXT    NOT NULL,
  last_name          TEXT,
  username           TEXT,
  language_code      TEXT,
  is_premium         INTEGER NOT NULL DEFAULT 0,
  photo_url          TEXT,
  allows_write_to_pm INTEGER NOT NULL DEFAULT 0,
  created_at         TEXT    NOT NULL,
  last_seen_at       TEXT    NOT NULL
);

-- Заготовка под синхронизацию партий (логики пока нет).
-- id — id партии с клиента (строка, как в сторе фронтенда), data — партия целиком (JSON, ввод сдач, не итоги).
-- version растёт при каждой записи (оптимистичная блокировка), deleted_at — «мягкое» удаление,
-- чтобы удаление тоже доезжало до других устройств.
CREATE TABLE IF NOT EXISTS matches (
  id          TEXT    NOT NULL,
  owner_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  data        TEXT    NOT NULL,
  version     INTEGER NOT NULL DEFAULT 1,
  created_at  TEXT    NOT NULL,
  updated_at  TEXT    NOT NULL,
  deleted_at  TEXT,
  PRIMARY KEY (owner_id, id)
);

CREATE INDEX IF NOT EXISTS idx_matches_owner_updated ON matches (owner_id, updated_at);
