import type {
  ChangeLogEntry,
  EventState,
  Evidence,
  EvidenceLevel,
  EvidenceStance,
  ForecastQuestion,
  LinkEffect,
  LinkKind,
  LinkStatus,
  ModerationQueue,
  Story,
  StoryDetail,
  StoryLinkDetail,
  StoryStateChange,
  StoryVersion,
  VersionStatus,
} from "../../shared/domain";

import { EFFECT_TO_KIND } from "../../shared/domain";

import {
  brierScore,
  communityProbability,
  reputationFromHistory,
} from "../../shared/engine";

import type { Queryable } from "../db/pool";
import { getStory } from "./stories.repo";

/* ============================================================
   Registro de cambios
   ============================================================ */

export async function logChange(
  db: Queryable,
  entry: {
    entityType: string;
    entityId: string;
    storyId: string | null;
    action: string;
    payload?: Record<string, unknown>;
    actorId: string | null;
  },
): Promise<void> {
  await db.query(
    `INSERT INTO change_log (entity_type, entity_id, story_id, action, payload, actor_id)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6)`,
    [
      entry.entityType,
      entry.entityId,
      entry.storyId,
      entry.action,
      JSON.stringify(entry.payload ?? {}),
      entry.actorId,
    ],
  );
}

export async function listChangeLog(
  db: Queryable,
  options: { storyId?: string; limit: number },
): Promise<ChangeLogEntry[]> {
  const { rows } = await db.query<{
    id: string;
    entity_type: string;
    entity_id: string;
    action: string;
    payload: Record<string, unknown>;
    actor: string | null;
    created_at: Date;
  }>(
    `SELECT c.id, c.entity_type, c.entity_id, c.action, c.payload,
            u.handle AS actor, c.created_at
       FROM change_log c
       LEFT JOIN users u ON u.id = c.actor_id
      WHERE ($1::text IS NULL OR c.story_id = $1)
      ORDER BY c.created_at DESC, c.id DESC
      LIMIT $2`,
    [options.storyId ?? null, options.limit],
  );

  return rows.map((row) => ({
    id: Number(row.id),
    entityType: row.entity_type,
    entityId: row.entity_id,
    action: row.action,
    payload: row.payload,
    actor: row.actor,
    createdAt: row.created_at.toISOString(),
  }));
}

/* ============================================================
   Eventos (Story) y su estado
   ============================================================ */

export interface NewStoryInput {
  title: string;
  summary: string;
  sectors: Story["sectors"];
  importance: Story["importance"];
  relevance: Story["relevance"];
  state: EventState;
  startedAt: string;
  location: Story["location"] | null;
  countries: Story["countries"];
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

export async function createStory(
  db: Queryable,
  input: NewStoryInput,
  actorId: string | null,
  /* "proposed" = lo propone alguien de la comunidad; no sale en el mapa. */
  publication: "proposed" | "active" = "active",
): Promise<string> {
  const id = `${slugify(input.title) || "evento"}-${Math.random()
    .toString(36)
    .slice(2, 7)}`;

  await db.query(
    `INSERT INTO stories (
       id, title, summary, sectors, importance, relevance, state,
       location_name, latitude, longitude, started_at, updated_at, created_by, status
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $11, $12, $13)`,
    [
      id,
      input.title,
      input.summary,
      input.sectors,
      input.importance,
      input.relevance,
      input.state,
      input.location?.name ?? null,
      input.location?.latitude ?? null,
      input.location?.longitude ?? null,
      input.startedAt,
      actorId,
      publication,
    ],
  );

  for (const country of input.countries) {
    await db.query(
      `INSERT INTO story_countries (story_id, country_code, role)
       VALUES ($1, $2, $3)
       ON CONFLICT DO NOTHING`,
      [id, country.countryCode.toUpperCase(), country.role],
    );
  }

  await db.query(
    `INSERT INTO story_states (story_id, state, note, changed_by, changed_at)
     VALUES ($1, $2, 'Estado inicial', $3, $4)`,
    [id, input.state, actorId, input.startedAt],
  );

  await logChange(db, {
    entityType: "story",
    entityId: id,
    storyId: id,
    action: publication === "proposed" ? "proposed" : "created",
    payload: { title: input.title, state: input.state },
    actorId,
  });

  return id;
}

export async function reviewStory(
  db: Queryable,
  storyId: string,
  approve: boolean,
  reason: string,
  actorId: string | null,
): Promise<boolean> {
  const { rows } = await db.query<{ status: string }>(
    "SELECT status FROM stories WHERE id = $1 FOR UPDATE",
    [storyId],
  );

  if (!rows[0]) return false;

  if (rows[0].status !== "proposed") {
    throw new RegistryError("Este acontecimiento ya fue revisado.", 409);
  }

  await db.query(
    "UPDATE stories SET status = $2, updated_at = now() WHERE id = $1",
    [storyId, approve ? "active" : "rejected"],
  );

  await logChange(db, {
    entityType: "story",
    entityId: storyId,
    storyId,
    action: approve ? "approved" : "rejected",
    payload: { reason },
    actorId,
  });

  return true;
}

export async function setStoryState(
  db: Queryable,
  storyId: string,
  state: EventState,
  note: string,
  actorId: string | null,
): Promise<boolean> {
  const previous = await db.query<{ state: EventState }>(
    "SELECT state FROM stories WHERE id = $1 FOR UPDATE",
    [storyId],
  );

  const before = previous.rows[0];

  if (!before) return false;

  await db.query(
    "UPDATE stories SET state = $2, updated_at = now() WHERE id = $1",
    [storyId, state],
  );

  await db.query(
    `INSERT INTO story_states (story_id, state, note, changed_by)
     VALUES ($1, $2, $3, $4)`,
    [storyId, state, note, actorId],
  );

  await logChange(db, {
    entityType: "story",
    entityId: storyId,
    storyId,
    action: "state_changed",
    payload: { from: before.state, to: state, note },
    actorId,
  });

  return true;
}

/* ============================================================
   Versiones y evidencia
   ============================================================ */

export async function addVersion(
  db: Queryable,
  storyId: string,
  input: { title: string; narrative: string },
  actorId: string | null,
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO story_versions (story_id, title, narrative, created_by)
     VALUES ($1, $2, $3, $4)
     RETURNING id`,
    [storyId, input.title, input.narrative, actorId],
  );

  await logChange(db, {
    entityType: "version",
    entityId: rows[0].id,
    storyId,
    action: "proposed",
    payload: { title: input.title },
    actorId,
  });

  return rows[0].id;
}

export async function setVersionStatus(
  db: Queryable,
  versionId: string,
  status: VersionStatus,
  reason: string,
  actorId: string | null,
): Promise<boolean> {
  const { rows } = await db.query<{ story_id: string; status: VersionStatus }>(
    "SELECT story_id, status FROM story_versions WHERE id = $1 FOR UPDATE",
    [versionId],
  );

  const row = rows[0];

  if (!row) return false;

  await db.query(
    `UPDATE story_versions
        SET status = $2, status_reason = $3
      WHERE id = $1`,
    [versionId, status, reason],
  );

  await logChange(db, {
    entityType: "version",
    entityId: versionId,
    storyId: row.story_id,
    action: "status_changed",
    payload: { from: row.status, to: status, reason },
    actorId,
  });

  return true;
}

export interface NewEvidenceInput {
  versionId: string | null;
  url: string;
  title: string;
  publisher: string;
  level: EvidenceLevel;
  summary: string;
  stance: EvidenceStance;
}

export async function addEvidence(
  db: Queryable,
  storyId: string,
  input: NewEvidenceInput,
  actorId: string | null,
): Promise<string> {
  if (input.versionId) {
    const { rowCount } = await db.query(
      "SELECT 1 FROM story_versions WHERE id = $1 AND story_id = $2",
      [input.versionId, storyId],
    );

    if (!rowCount) {
      throw new RegistryError("La versión no pertenece a este evento.", 400);
    }
  }

  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO evidence (story_id, version_id, url, title, publisher, level, summary, stance, added_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING id`,
    [
      storyId,
      input.versionId,
      input.url,
      input.title,
      input.publisher,
      input.level,
      input.summary,
      input.stance,
      actorId,
    ],
  );

  await logChange(db, {
    entityType: "evidence",
    entityId: rows[0].id,
    storyId,
    action: "added",
    payload: {
      url: input.url,
      level: input.level,
      stance: input.stance,
      versionId: input.versionId,
    },
    actorId,
  });

  return rows[0].id;
}

/*
 * El editor revisa una fuente y le asigna su nivel (quien la
 * aportó no necesita saber qué es un "nivel de evidencia").
 */
export async function checkEvidence(
  db: Queryable,
  evidenceId: string,
  level: EvidenceLevel | null,
  actorId: string | null,
): Promise<boolean> {
  const { rows } = await db.query<{ story_id: string; level: number }>(
    `UPDATE evidence
        SET checked_by = $2,
            checked_at = now(),
            level = COALESCE($3::smallint, level)
      WHERE id = $1
      RETURNING story_id, level`,
    [evidenceId, actorId, level],
  );

  if (!rows[0]) return false;

  await logChange(db, {
    entityType: "evidence",
    entityId: evidenceId,
    storyId: rows[0].story_id,
    action: "checked",
    payload: { level: rows[0].level },
    actorId,
  });

  return true;
}

/* ============================================================
   Vínculos
   ============================================================ */

const DEFAULT_EFFECT: Record<LinkKind, LinkEffect> = {
  implication: "increases",
  mechanism: "aggravates",
  precursor: "increases",
};

/* Vínculo creado directamente por un editor: queda aprobado. */
export async function addLink(
  db: Queryable,
  input: {
    fromStoryId: string;
    toStoryId: string;
    kind: LinkKind;
    effect?: LinkEffect;
    description: string;
  },
  actorId: string | null,
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO story_links
       (from_story, to_story, kind, effect, description, created_by,
        status, reviewed_by, reviewed_at)
     VALUES ($1, $2, $3, $4, $5, $6, 'approved', $6, now())
     RETURNING id`,
    [
      input.fromStoryId,
      input.toStoryId,
      input.kind,
      input.effect ?? DEFAULT_EFFECT[input.kind],
      input.description,
      actorId,
    ],
  );

  await logChange(db, {
    entityType: "link",
    entityId: rows[0].id,
    storyId: input.fromStoryId,
    action: "created",
    payload: { to: input.toStoryId, kind: input.kind },
    actorId,
  });

  return rows[0].id;
}

/*
 * Conexión propuesta por la comunidad en lenguaje humano.
 * Queda pendiente; el tipo sugerido sale de EFFECT_TO_KIND.
 */
export async function proposeLink(
  db: Queryable,
  input: {
    fromStoryId: string;
    toStoryId: string;
    effect: LinkEffect;
    description: string;
  },
  actorId: string,
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO story_links
       (from_story, to_story, kind, effect, description, created_by, status)
     VALUES ($1, $2, $3, $4, $5, $6, 'proposed')
     RETURNING id`,
    [
      input.fromStoryId,
      input.toStoryId,
      EFFECT_TO_KIND[input.effect],
      input.effect,
      input.description,
      actorId,
    ],
  );

  await logChange(db, {
    entityType: "link",
    entityId: rows[0].id,
    storyId: input.fromStoryId,
    action: "proposed",
    payload: { to: input.toStoryId, effect: input.effect },
    actorId,
  });

  return rows[0].id;
}

/* El editor aprueba (fijando el tipo, incluida la implicación) o rechaza. */
export async function reviewLink(
  db: Queryable,
  linkId: string,
  approve: boolean,
  kind: LinkKind | null,
  actorId: string | null,
): Promise<boolean> {
  const { rows } = await db.query<{
    from_story: string;
    kind: LinkKind | null;
    status: LinkStatus;
  }>(
    "SELECT from_story, kind, status FROM story_links WHERE id = $1 FOR UPDATE",
    [linkId],
  );

  const link = rows[0];

  if (!link) return false;

  if (link.status !== "proposed") {
    throw new RegistryError("Esta conexión ya fue revisada.", 409);
  }

  const finalKind = kind ?? link.kind;

  if (approve && !finalKind) {
    throw new RegistryError("Elige el tipo de vínculo para aprobarla.", 400);
  }

  await db.query(
    `UPDATE story_links
        SET status = $2, kind = $3, reviewed_by = $4, reviewed_at = now()
      WHERE id = $1`,
    [linkId, approve ? "approved" : "rejected", finalKind, actorId],
  );

  await logChange(db, {
    entityType: "link",
    entityId: linkId,
    storyId: link.from_story,
    action: approve ? "approved" : "rejected",
    payload: { kind: finalKind },
    actorId,
  });

  return true;
}

export async function removeLink(
  db: Queryable,
  linkId: string,
  actorId: string | null,
): Promise<boolean> {
  const { rows } = await db.query<{
    from_story: string;
    to_story: string;
    kind: LinkKind;
  }>(
    `DELETE FROM story_links WHERE id = $1
     RETURNING from_story, to_story, kind`,
    [linkId],
  );

  if (!rows[0]) return false;

  /* El vínculo se quita, pero el registro guarda que existió. */
  await logChange(db, {
    entityType: "link",
    entityId: linkId,
    storyId: rows[0].from_story,
    action: "removed",
    payload: { to: rows[0].to_story, kind: rows[0].kind },
    actorId,
  });

  return true;
}

/* ============================================================
   Preguntas y pronósticos
   ============================================================ */

export async function createQuestion(
  db: Queryable,
  input: {
    storyId: string | null;
    title: string;
    resolutionCriteria: string;
    closesAt: string;
  },
  actorId: string | null,
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO forecast_questions (story_id, title, resolution_criteria, closes_at, created_by)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id`,
    [
      input.storyId,
      input.title,
      input.resolutionCriteria,
      input.closesAt,
      actorId,
    ],
  );

  await logChange(db, {
    entityType: "question",
    entityId: rows[0].id,
    storyId: input.storyId,
    action: "opened",
    payload: { title: input.title, closesAt: input.closesAt },
    actorId,
  });

  return rows[0].id;
}

export async function addForecast(
  db: Queryable,
  questionId: string,
  userId: string,
  probability: number,
  rationale: string,
): Promise<void> {
  const { rows } = await db.query<{
    status: string;
    closes_at: Date;
    story_id: string | null;
  }>(
    "SELECT status, closes_at, story_id FROM forecast_questions WHERE id = $1",
    [questionId],
  );

  const question = rows[0];

  if (!question) {
    throw new RegistryError("La pregunta no existe.", 404);
  }

  if (question.status !== "open" || question.closes_at.getTime() <= Date.now()) {
    throw new RegistryError("La pregunta ya no acepta pronósticos.", 409);
  }

  await db.query(
    `INSERT INTO user_forecasts (question_id, user_id, probability, rationale)
     VALUES ($1, $2, $3, $4)`,
    [questionId, userId, probability, rationale],
  );

  await logChange(db, {
    entityType: "question",
    entityId: questionId,
    storyId: question.story_id,
    action: "forecast",
    payload: { probability },
    actorId: userId,
  });
}

interface ForecastRow {
  question_id: string;
  user_id: string;
  probability: number;
  created_at: Date;
  reputation: number;
}

async function loadForecasts(
  db: Queryable,
  questionIds: string[],
): Promise<ForecastRow[]> {
  if (questionIds.length === 0) return [];

  const { rows } = await db.query<ForecastRow>(
    `SELECT f.question_id, f.user_id, f.probability::float8 AS probability, f.created_at,
            u.forecast_reputation AS reputation
       FROM user_forecasts f
       JOIN users u ON u.id = f.user_id
      WHERE f.question_id = ANY($1::uuid[])
      ORDER BY f.created_at`,
    [questionIds],
  );

  return rows;
}

/* Pronóstico vigente de cada persona hasta el instante `at`. */
function latestByUser(rows: ForecastRow[], at: number) {
  const latest = new Map<string, ForecastRow>();

  for (const row of rows) {
    if (row.created_at.getTime() > at) continue;
    latest.set(row.user_id, row);
  }

  return [...latest.values()];
}

function communityAt(rows: ForecastRow[], at: number): number | null {
  return communityProbability(
    latestByUser(rows, at).map((row) => ({
      probability: row.probability,
      reputation: row.reputation,
      updatedAt: row.created_at.toISOString(),
    })),
    at,
  );
}

/* Una probabilidad por día, del primer pronóstico al cierre (o hoy). */
function dailyHistory(rows: ForecastRow[], until: number) {
  if (rows.length === 0) return [];

  const day = 86_400_000;
  const first = rows[0].created_at.getTime();
  const start = Math.floor(first / day) * day;
  const history: { date: string; probability: number }[] = [];

  for (let t = start + day - 1; t < until + day; t += day) {
    const at = Math.min(t, until);
    const probability = communityAt(rows, at);

    if (probability !== null) {
      history.push({
        date: new Date(at).toISOString().slice(0, 10),
        probability,
      });
    }
  }

  return history;
}

export async function listQuestions(
  db: Queryable,
  options: { storyId: string },
  viewerId: string | null,
): Promise<ForecastQuestion[]> {
  const { rows } = await db.query<{
    id: string;
    story_id: string | null;
    title: string;
    resolution_criteria: string;
    closes_at: Date;
    status: ForecastQuestion["status"];
    outcome: boolean | null;
    resolved_at: Date | null;
    final_community: number | null;
  }>(
    `SELECT id, story_id, title, resolution_criteria, closes_at,
            status, outcome, resolved_at, final_community
       FROM forecast_questions
      WHERE story_id = $1
      ORDER BY status = 'open' DESC, closes_at`,
    [options.storyId],
  );

  const forecasts = await loadForecasts(
    db,
    rows.map((row) => row.id),
  );

  const now = Date.now();

  return rows.map((row) => {
    const own = forecasts.filter((f) => f.question_id === row.id);
    const until = Math.min(
      now,
      row.resolved_at?.getTime() ?? row.closes_at.getTime(),
    );

    const mine = viewerId
      ? latestByUser(own, now).find((f) => f.user_id === viewerId)
      : undefined;

    const resolved = row.status !== "open";

    /* Se revela después de pronosticar, o al resolverse. */
    const community =
      mine || resolved
        ? row.final_community ?? communityAt(own, until)
        : null;

    return {
      id: row.id,
      storyId: row.story_id,
      title: row.title,
      resolutionCriteria: row.resolution_criteria,
      closesAt: row.closes_at.toISOString(),
      status: row.status,
      outcome: row.outcome,
      resolvedAt: row.resolved_at?.toISOString() ?? null,
      forecasters: new Set(own.map((f) => f.user_id)).size,
      community,
      myForecast: mine?.probability ?? null,
      history: mine || resolved ? dailyHistory(own, until) : [],
    };
  });
}

/*
 * Resuelve (outcome true/false) o anula (null) una pregunta y
 * recalcula la reputación de quienes pronosticaron.
 */
export async function resolveQuestion(
  db: Queryable,
  questionId: string,
  outcome: boolean | null,
  actorId: string | null,
): Promise<boolean> {
  const { rows } = await db.query<{ story_id: string | null; status: string }>(
    "SELECT story_id, status FROM forecast_questions WHERE id = $1 FOR UPDATE",
    [questionId],
  );

  const question = rows[0];

  if (!question) return false;

  if (question.status !== "open") {
    throw new RegistryError("La pregunta ya está cerrada.", 409);
  }

  const forecasts = await loadForecasts(db, [questionId]);
  const now = Date.now();
  const finalCommunity = communityAt(forecasts, now);

  await db.query(
    `UPDATE forecast_questions
        SET status = $2, outcome = $3, resolved_at = now(), final_community = $4
      WHERE id = $1`,
    [questionId, outcome === null ? "annulled" : "resolved", outcome, finalCommunity],
  );

  await logChange(db, {
    entityType: "question",
    entityId: questionId,
    storyId: question.story_id,
    action: outcome === null ? "annulled" : "resolved",
    payload: { outcome, finalCommunity },
    actorId,
  });

  if (outcome !== null) {
    const userIds = [...new Set(forecasts.map((f) => f.user_id))];

    for (const userId of userIds) {
      await recomputeReputation(db, userId);
    }
  }

  return true;
}

/* Reputación = ventaja de Brier frente a la comunidad en preguntas resueltas. */
async function recomputeReputation(
  db: Queryable,
  userId: string,
): Promise<void> {
  const { rows } = await db.query<{
    probability: number;
    outcome: boolean;
    final_community: number | null;
  }>(
    `SELECT DISTINCT ON (q.id)
            f.probability::float8 AS probability, q.outcome, q.final_community
       FROM forecast_questions q
       JOIN user_forecasts f ON f.question_id = q.id
      WHERE q.status = 'resolved'
        AND f.user_id = $1
        AND f.created_at <= q.resolved_at
      ORDER BY q.id, f.created_at DESC`,
    [userId],
  );

  const history = rows
    .filter((row) => row.final_community !== null)
    .map((row) => ({
      userBrier: brierScore(row.probability, row.outcome),
      communityBrier: brierScore(row.final_community as number, row.outcome),
    }));

  await db.query(
    "UPDATE users SET forecast_reputation = $2 WHERE id = $1",
    [userId, reputationFromHistory(history)],
  );
}

/* ============================================================
   Ficha completa
   ============================================================ */

export async function getStoryDetail(
  db: Queryable,
  storyId: string,
  viewerId: string | null,
): Promise<StoryDetail | null> {
  const story = await getStory(db, storyId);

  if (!story) return null;

  const states = await db.query<{
    id: string;
    state: EventState;
    note: string;
    changed_by: string | null;
    changed_at: Date;
  }>(
    `SELECT s.id, s.state, s.note, u.handle AS changed_by, s.changed_at
       FROM story_states s
       LEFT JOIN users u ON u.id = s.changed_by
      WHERE s.story_id = $1
      ORDER BY s.changed_at DESC, s.id DESC`,
    [storyId],
  );

  const versions = await db.query<{
    id: string;
    title: string;
    narrative: string;
    status: VersionStatus;
    status_reason: string;
    created_by: string | null;
    created_at: Date;
  }>(
    `SELECT v.id, v.title, v.narrative, v.status, v.status_reason,
            u.handle AS created_by, v.created_at
       FROM story_versions v
       LEFT JOIN users u ON u.id = v.created_by
      WHERE v.story_id = $1
      ORDER BY array_position(ARRAY['verified','disputed','unverified','discarded'], v.status),
               v.created_at`,
    [storyId],
  );

  const evidence = await db.query<{
    id: string;
    version_id: string | null;
    url: string;
    title: string;
    publisher: string;
    level: EvidenceLevel;
    summary: string;
    stance: EvidenceStance;
    added_by: string | null;
    added_at: Date;
    checked_at: Date | null;
  }>(
    `SELECT e.id, e.version_id, e.url, e.title, e.publisher, e.level,
            e.summary, e.stance, u.handle AS added_by, e.added_at, e.checked_at
       FROM evidence e
       LEFT JOIN users u ON u.id = e.added_by
      WHERE e.story_id = $1
      ORDER BY e.level DESC, e.added_at`,
    [storyId],
  );

  const toEvidence = (row: (typeof evidence.rows)[number]): Evidence => ({
    id: row.id,
    versionId: row.version_id,
    url: row.url,
    title: row.title,
    publisher: row.publisher,
    level: row.level,
    summary: row.summary,
    stance: row.stance,
    addedBy: row.added_by,
    addedAt: row.added_at.toISOString(),
    checked: row.checked_at !== null,
  });

  const links = await db.query<{
    id: string;
    kind: LinkKind | null;
    effect: LinkEffect;
    status: LinkStatus;
    description: string;
    direction: "out" | "in";
    other_id: string;
    other_title: string;
    other_state: EventState;
    proposed_by: string | null;
  }>(
    `SELECT l.id, l.kind, l.effect, l.status, l.description, 'out' AS direction,
            o.id AS other_id, o.title AS other_title, o.state AS other_state,
            u.handle AS proposed_by
       FROM story_links l
       JOIN stories o ON o.id = l.to_story
       LEFT JOIN users u ON u.id = l.created_by
      WHERE l.from_story = $1 AND l.status <> 'rejected'
     UNION ALL
     SELECT l.id, l.kind, l.effect, l.status, l.description, 'in' AS direction,
            o.id, o.title, o.state, u.handle
       FROM story_links l
       JOIN stories o ON o.id = l.from_story
       LEFT JOIN users u ON u.id = l.created_by
      WHERE l.to_story = $1 AND l.status <> 'rejected'`,
    [storyId],
  );

  const statesList: StoryStateChange[] = states.rows.map((row) => ({
    id: Number(row.id),
    state: row.state,
    note: row.note,
    changedBy: row.changed_by,
    changedAt: row.changed_at.toISOString(),
  }));

  const versionList: StoryVersion[] = versions.rows.map((row) => ({
    id: row.id,
    title: row.title,
    narrative: row.narrative,
    status: row.status,
    statusReason: row.status_reason,
    createdBy: row.created_by,
    createdAt: row.created_at.toISOString(),
    evidence: evidence.rows
      .filter((e) => e.version_id === row.id)
      .map(toEvidence),
  }));

  const linkList: StoryLinkDetail[] = links.rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    effect: row.effect,
    status: row.status,
    proposedBy: row.proposed_by,
    description: row.description,
    direction: row.direction,
    otherStoryId: row.other_id,
    otherTitle: row.other_title,
    otherState: row.other_state,
  }));

  return {
    story,
    states: statesList,
    versions: versionList,
    looseEvidence: evidence.rows
      .filter((e) => e.version_id === null)
      .map(toEvidence),
    links: linkList,
    questions: await listQuestions(db, { storyId }, viewerId),
    log: await listChangeLog(db, { storyId, limit: 50 }),
  };
}

/* Error con código HTTP, para que las rutas respondan bien. */
export class RegistryError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/* ============================================================
   Cola de moderación
   ============================================================ */

export async function getModerationQueue(
  db: Queryable,
): Promise<ModerationQueue> {
  const stories = await db.query<{
    id: string;
    title: string;
    summary: string;
    proposed_by: string | null;
    created_at: Date;
    source_url: string | null;
  }>(
    `SELECT s.id, s.title, s.summary, u.handle AS proposed_by, s.created_at,
            (SELECT e.url FROM evidence e WHERE e.story_id = s.id
              ORDER BY e.added_at LIMIT 1) AS source_url
       FROM stories s
       LEFT JOIN users u ON u.id = s.created_by
      WHERE s.status = 'proposed'
      ORDER BY s.created_at`,
  );

  const evidence = await db.query<{
    id: string;
    story_id: string;
    story_title: string;
    version_title: string | null;
    url: string;
    title: string;
    publisher: string;
    level: EvidenceLevel;
    stance: EvidenceStance;
    added_by: string | null;
    added_at: Date;
  }>(
    `SELECT e.id, e.story_id, s.title AS story_title, v.title AS version_title,
            e.url, e.title, e.publisher, e.level, e.stance,
            u.handle AS added_by, e.added_at
       FROM evidence e
       JOIN stories s ON s.id = e.story_id
       LEFT JOIN story_versions v ON v.id = e.version_id
       LEFT JOIN users u ON u.id = e.added_by
      WHERE e.checked_at IS NULL AND s.status <> 'rejected'
      ORDER BY e.added_at
      LIMIT 200`,
  );

  const versions = await db.query<{
    id: string;
    story_id: string;
    story_title: string;
    title: string;
    narrative: string;
    status: VersionStatus;
    proposed_by: string | null;
    evidence_count: number;
    max_support: number | null;
    max_contradict: number | null;
  }>(
    `SELECT v.id, v.story_id, s.title AS story_title, v.title, v.narrative, v.status,
            u.handle AS proposed_by,
            count(e.id)::int AS evidence_count,
            max(e.level) FILTER (WHERE e.stance = 'supports') AS max_support,
            max(e.level) FILTER (WHERE e.stance = 'contradicts') AS max_contradict
       FROM story_versions v
       JOIN stories s ON s.id = v.story_id
       LEFT JOIN users u ON u.id = v.created_by
       LEFT JOIN evidence e ON e.version_id = v.id
      WHERE v.status IN ('unverified', 'disputed') AND s.status <> 'rejected'
      GROUP BY v.id, s.title, u.handle
      ORDER BY v.created_at
      LIMIT 200`,
  );

  const links = await db.query<{
    id: string;
    from_story: string;
    from_title: string;
    to_story: string;
    to_title: string;
    effect: LinkEffect;
    kind: LinkKind | null;
    description: string;
    proposed_by: string | null;
    created_at: Date;
  }>(
    `SELECT l.id, l.from_story, f.title AS from_title, l.to_story, t.title AS to_title,
            l.effect, l.kind, l.description, u.handle AS proposed_by, l.created_at
       FROM story_links l
       JOIN stories f ON f.id = l.from_story
       JOIN stories t ON t.id = l.to_story
       LEFT JOIN users u ON u.id = l.created_by
      WHERE l.status = 'proposed'
      ORDER BY l.created_at`,
  );

  const questions = await db.query<{
    id: string;
    story_id: string | null;
    story_title: string | null;
    title: string;
    resolution_criteria: string;
    closes_at: Date;
    forecasters: number;
  }>(
    `SELECT q.id, q.story_id, s.title AS story_title, q.title, q.resolution_criteria,
            q.closes_at,
            (SELECT count(DISTINCT f.user_id)::int FROM user_forecasts f
              WHERE f.question_id = q.id) AS forecasters
       FROM forecast_questions q
       LEFT JOIN stories s ON s.id = q.story_id
      WHERE q.status = 'open' AND q.closes_at <= now()
      ORDER BY q.closes_at`,
  );

  return {
    proposedStories: stories.rows.map((row) => ({
      id: row.id,
      title: row.title,
      summary: row.summary,
      proposedBy: row.proposed_by,
      proposedAt: row.created_at.toISOString(),
      sourceUrl: row.source_url,
    })),
    uncheckedEvidence: evidence.rows.map((row) => ({
      id: row.id,
      storyId: row.story_id,
      storyTitle: row.story_title,
      versionTitle: row.version_title,
      url: row.url,
      title: row.title,
      publisher: row.publisher,
      level: row.level,
      stance: row.stance,
      addedBy: row.added_by,
      addedAt: row.added_at.toISOString(),
    })),
    pendingVersions: versions.rows.map((row) => ({
      id: row.id,
      storyId: row.story_id,
      storyTitle: row.story_title,
      title: row.title,
      narrative: row.narrative,
      status: row.status,
      proposedBy: row.proposed_by,
      evidenceCount: row.evidence_count,
      maxSupportLevel: row.max_support ?? 0,
      maxContradictLevel: row.max_contradict ?? 0,
    })),
    proposedLinks: links.rows.map((row) => ({
      id: row.id,
      fromStoryId: row.from_story,
      fromTitle: row.from_title,
      toStoryId: row.to_story,
      toTitle: row.to_title,
      effect: row.effect,
      suggestedKind: row.kind,
      description: row.description,
      proposedBy: row.proposed_by,
      proposedAt: row.created_at.toISOString(),
    })),
    questionsToResolve: questions.rows.map((row) => ({
      id: row.id,
      storyId: row.story_id,
      storyTitle: row.story_title,
      title: row.title,
      resolutionCriteria: row.resolution_criteria,
      closesAt: row.closes_at.toISOString(),
      forecasters: row.forecasters,
    })),
  };
}
