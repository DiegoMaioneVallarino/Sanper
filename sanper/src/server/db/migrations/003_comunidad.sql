-- ============================================================
-- Sanper · 003 · Contribución de la comunidad
--
-- 1. Acontecimientos propuestos por usuarios (no salen en el
--    mapa hasta que un editor los aprueba).
-- 2. Vínculos con dirección del efecto ("hace menos probable"
--    no se podía expresar) y con estado de revisión: la gente
--    propone en lenguaje humano, el editor clasifica.
-- ============================================================

-- ------------------------------------------------------------
-- 1. Acontecimientos propuestos
-- ------------------------------------------------------------

ALTER TABLE stories DROP CONSTRAINT stories_status_check;

ALTER TABLE stories
  ADD CONSTRAINT stories_status_check
  CHECK (status IN ('proposed','active','archived','rejected'));

-- ------------------------------------------------------------
-- 2. Vínculos: efecto y revisión
--
--   effect       lo que dijo la persona
--   increases    hace más probable que suceda      → precursor
--   decreases    hace menos probable que suceda    → precursor (signo -)
--   accelerates  acelera su desarrollo             → mecanismo
--   aggravates   agrava sus consecuencias          → mecanismo
--   related      relacionado, efecto desconocido   → lo clasifica un editor
--
--   La implicación necesaria sólo la asigna un editor.
-- ------------------------------------------------------------

ALTER TABLE story_links ALTER COLUMN kind DROP NOT NULL;

ALTER TABLE story_links
  ADD COLUMN effect text NOT NULL DEFAULT 'increases'
  CHECK (effect IN ('increases','decreases','accelerates','aggravates','related'));

ALTER TABLE story_links
  ADD COLUMN status text NOT NULL DEFAULT 'approved'
  CHECK (status IN ('proposed','approved','rejected'));

ALTER TABLE story_links
  ADD COLUMN reviewed_by uuid REFERENCES users(id),
  ADD COLUMN reviewed_at timestamptz;

-- Un vínculo aprobado siempre tiene tipo.
ALTER TABLE story_links
  ADD CONSTRAINT story_links_kind_when_approved
  CHECK (status <> 'approved' OR kind IS NOT NULL);

-- Vínculos que ya existían: efecto acorde a su tipo.
UPDATE story_links
   SET effect = CASE kind WHEN 'mechanism' THEN 'aggravates' ELSE 'increases' END;

CREATE INDEX story_links_status_idx ON story_links (status) WHERE status = 'proposed';
