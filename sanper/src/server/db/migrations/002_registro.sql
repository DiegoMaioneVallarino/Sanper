-- ============================================================
-- Sanper · 002 · Registro de eventos (fase 1 del documento
-- "Eventos, vínculos y probabilidades")
--
-- Una Story es el evento del registro. Se le agregan:
--   1. Estado y su historial (rumor → amenaza → anunciado → en curso → ...)
--   2. Versiones en disputa y evidencia con niveles 1–4
--   3. Vínculos entre eventos: implicación, mecanismo, precursor
--   4. Preguntas de probabilidad y pronósticos de personas
--   5. change_log: registro de solo-agregar de todo cambio
-- ============================================================

-- ------------------------------------------------------------
-- 1. Estado del evento
-- ------------------------------------------------------------

ALTER TABLE stories
  ADD COLUMN state text NOT NULL DEFAULT 'announced'
  CHECK (state IN ('rumor','threatened','announced','ongoing','ended','reversed'));

CREATE TABLE story_states (
  id          bigserial PRIMARY KEY,
  story_id    text NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  state       text NOT NULL
              CHECK (state IN ('rumor','threatened','announced','ongoing','ended','reversed')),
  note        text NOT NULL DEFAULT '',
  changed_by  uuid REFERENCES users(id),
  changed_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX story_states_story_idx ON story_states (story_id, changed_at DESC);

-- Estado inicial de las historias que ya existen.
INSERT INTO story_states (story_id, state, note, changed_at)
SELECT id, state, 'Estado inicial', started_at FROM stories;

-- ------------------------------------------------------------
-- 2. Versiones y evidencia
-- ------------------------------------------------------------

CREATE TABLE story_versions (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  story_id       text NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  title          text NOT NULL,
  narrative      text NOT NULL DEFAULT '',
  status         text NOT NULL DEFAULT 'unverified'
                 CHECK (status IN ('unverified','disputed','verified','discarded')),
  status_reason  text NOT NULL DEFAULT '',
  created_by     uuid REFERENCES users(id),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX story_versions_story_idx ON story_versions (story_id);

CREATE TRIGGER story_versions_updated_at
  BEFORE UPDATE ON story_versions
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Nivel 1 mención · 2 corroboración independiente · 3 fuente primaria · 4 dato físico
CREATE TABLE evidence (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  story_id    text NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  version_id  uuid REFERENCES story_versions(id) ON DELETE SET NULL,
  url         text NOT NULL,
  title       text NOT NULL,
  publisher   text NOT NULL DEFAULT '',
  level       smallint NOT NULL CHECK (level BETWEEN 1 AND 4),
  summary     text NOT NULL DEFAULT '',
  stance      text NOT NULL DEFAULT 'supports'
              CHECK (stance IN ('supports','contradicts')),
  added_by    uuid REFERENCES users(id),
  added_at    timestamptz NOT NULL DEFAULT now(),
  checked_by  uuid REFERENCES users(id),
  checked_at  timestamptz,
  UNIQUE (story_id, version_id, url)
);

CREATE INDEX evidence_story_idx ON evidence (story_id);

-- ------------------------------------------------------------
-- 3. Vínculos entre eventos
-- ------------------------------------------------------------

CREATE TABLE story_links (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  from_story   text NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  to_story     text NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  kind         text NOT NULL CHECK (kind IN ('implication','mechanism','precursor')),
  description  text NOT NULL DEFAULT '',
  created_by   uuid REFERENCES users(id),
  created_at   timestamptz NOT NULL DEFAULT now(),
  CHECK (from_story <> to_story),
  UNIQUE (from_story, to_story, kind)
);

CREATE INDEX story_links_to_idx ON story_links (to_story);

-- ------------------------------------------------------------
-- 4. Preguntas y pronósticos
-- ------------------------------------------------------------

CREATE TABLE forecast_questions (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  story_id             text REFERENCES stories(id) ON DELETE SET NULL,
  title                text NOT NULL,
  resolution_criteria  text NOT NULL,
  closes_at            timestamptz NOT NULL,
  status               text NOT NULL DEFAULT 'open'
                       CHECK (status IN ('open','resolved','annulled')),
  outcome              boolean,
  resolved_at          timestamptz,
  -- Probabilidad de la comunidad al resolverse: base para la reputación.
  final_community      real,
  created_by           uuid REFERENCES users(id),
  created_at           timestamptz NOT NULL DEFAULT now(),
  CHECK ((status = 'resolved') = (outcome IS NOT NULL))
);

CREATE INDEX forecast_questions_story_idx ON forecast_questions (story_id);

-- Solo se agregan filas: el pronóstico vigente es el último de cada persona.
CREATE TABLE user_forecasts (
  id           bigserial PRIMARY KEY,
  question_id  uuid NOT NULL REFERENCES forecast_questions(id) ON DELETE CASCADE,
  user_id      uuid NOT NULL REFERENCES users(id),
  -- numeric exacto: con real, 0.99 vale 0.9900000095 y rompe el CHECK.
  probability  numeric(3,2) NOT NULL CHECK (probability BETWEEN 0.01 AND 0.99),
  rationale    text NOT NULL DEFAULT '',
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX user_forecasts_question_idx
  ON user_forecasts (question_id, user_id, created_at DESC);

-- Reputación de pronóstico: 0.5 para cuentas sin historial (1 = historial
-- neutro); se recalcula al resolver cada pregunta.
ALTER TABLE users
  ADD COLUMN forecast_reputation real NOT NULL DEFAULT 0.5
  CHECK (forecast_reputation > 0);

-- ------------------------------------------------------------
-- 5. Registro de cambios (nada se borra)
-- ------------------------------------------------------------

CREATE TABLE change_log (
  id           bigserial PRIMARY KEY,
  entity_type  text NOT NULL,
  entity_id    text NOT NULL,
  story_id     text,
  action       text NOT NULL,
  payload      jsonb NOT NULL DEFAULT '{}'::jsonb,
  actor_id     uuid REFERENCES users(id),
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX change_log_story_idx ON change_log (story_id, created_at DESC);
CREATE INDEX change_log_created_idx ON change_log (created_at DESC);

CREATE OR REPLACE FUNCTION change_log_is_append_only()
RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'change_log es de solo-agregar';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER change_log_no_update
  BEFORE UPDATE OR DELETE ON change_log
  FOR EACH ROW EXECUTE FUNCTION change_log_is_append_only();
