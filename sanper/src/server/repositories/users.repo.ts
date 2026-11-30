import type { Queryable } from "../db/pool";

export interface UserRef {
  id: string;
  handle: string;
  role: string;
  forecastReputation: number;
}

export const HANDLE_PATTERN = /^[a-z0-9_]{3,24}$/;

/*
 * Identidad provisional mientras no hay login: el frontend manda
 * un nombre de usuario y se crea la cuenta si no existe.
 * Sólo sirve para desarrollo y pruebas cerradas.
 */
export async function findOrCreateUser(
  db: Queryable,
  handle: string,
): Promise<UserRef> {
  const { rows } = await db.query<{
    id: string;
    handle: string;
    role: string;
    forecast_reputation: number;
  }>(
    `INSERT INTO users (handle, display_name)
     VALUES ($1, $1)
     ON CONFLICT (handle) DO UPDATE SET handle = EXCLUDED.handle
     RETURNING id, handle, role, forecast_reputation`,
    [handle],
  );

  const row = rows[0];

  return {
    id: row.id,
    handle: row.handle,
    role: row.role,
    forecastReputation: row.forecast_reputation,
  };
}

/* Conteos para puntos y nivel (ver shared/engine/player.ts). */
export async function getPlayerCounts(
  db: Queryable,
  userId: string,
): Promise<import("../../shared/engine").PlayerCounts> {
  const { rows } = await db.query<{
    sources_strong: number;
    sources_weak: number;
    sources_pending: number;
    connections_approved: number;
    connections_pending: number;
    events_published: number;
    events_pending: number;
    versions_verified: number;
    versions_pending: number;
    forecasts: number;
    reputation: number;
    active_days: number;
  }>(
    `SELECT
       (SELECT count(*) FROM evidence WHERE added_by = $1 AND checked_at IS NOT NULL AND level >= 2)::int AS sources_strong,
       (SELECT count(*) FROM evidence WHERE added_by = $1 AND checked_at IS NOT NULL AND level = 1)::int AS sources_weak,
       (SELECT count(*) FROM evidence WHERE added_by = $1 AND checked_at IS NULL)::int AS sources_pending,
       (SELECT count(*) FROM story_links WHERE created_by = $1 AND status = 'approved')::int AS connections_approved,
       (SELECT count(*) FROM story_links WHERE created_by = $1 AND status = 'proposed')::int AS connections_pending,
       (SELECT count(*) FROM stories WHERE created_by = $1 AND status = 'active')::int AS events_published,
       (SELECT count(*) FROM stories WHERE created_by = $1 AND status = 'proposed')::int AS events_pending,
       (SELECT count(*) FROM story_versions WHERE created_by = $1 AND status = 'verified')::int AS versions_verified,
       (SELECT count(*) FROM story_versions WHERE created_by = $1 AND status IN ('unverified','disputed'))::int AS versions_pending,
       (SELECT count(DISTINCT question_id) FROM user_forecasts WHERE user_id = $1)::int AS forecasts,
       (SELECT forecast_reputation FROM users WHERE id = $1) AS reputation,
       (SELECT count(DISTINCT date_trunc('day', created_at)) FROM change_log
         WHERE actor_id = $1 AND created_at > now() - interval '7 days')::int AS active_days`,
    [userId],
  );

  const row = rows[0];

  return {
    sourcesStrong: row.sources_strong,
    sourcesWeak: row.sources_weak,
    sourcesPending: row.sources_pending,
    connectionsApproved: row.connections_approved,
    connectionsPending: row.connections_pending,
    eventsPublished: row.events_published,
    eventsPending: row.events_pending,
    versionsVerified: row.versions_verified,
    versionsPending: row.versions_pending,
    forecasts: row.forecasts,
    forecastReputation: row.reputation ?? 0.5,
    activeDays: row.active_days,
  };
}
