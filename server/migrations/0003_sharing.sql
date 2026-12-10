-- Общий доступ (этап 4): приглашения по ссылке / QR (docs/API.md → «Общий доступ»).
-- Роли участников живут в members (0002): owner / editor / viewer. Здесь — только приглашения.
--
-- Приглашение — многоразовая ссылка: кто откроет её до expires_at (и пока её не отозвали), получит role
-- на сущность. entity_type / entity_id — как в members ('match' или 'group'); kind — что это для людей
-- (match / series / roundRobin), нужно для превью и проверки, что серию не выдают за круговую.

CREATE TABLE invites (
  code        TEXT    PRIMARY KEY,
  entity_type TEXT    NOT NULL CHECK (entity_type IN ('match', 'group')),
  entity_id   TEXT    NOT NULL,
  kind        TEXT    NOT NULL CHECK (kind IN ('match', 'series', 'roundRobin')),
  role        TEXT    NOT NULL CHECK (role IN ('editor', 'viewer')),
  created_by  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  TEXT    NOT NULL,
  expires_at  TEXT    NOT NULL,
  revoked_at  TEXT,
  uses        INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_invites_entity ON invites (entity_type, entity_id);

-- Для «С кем играл» и списков участников: все участники одной сущности.
CREATE INDEX idx_members_entity ON members (entity_type, entity_id);
