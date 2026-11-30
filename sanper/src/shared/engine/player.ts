/*
 * Puntos y niveles.
 *
 * Los puntos se ganan cuando lo aportado se VERIFICA, no al
 * enviarlo: así el juego premia aportar cosas buenas, no aportar
 * mucho. Lo pendiente se muestra como "puntos por ganar".
 */

export const POINTS = {
  sourceStrong: 10, // fuente revisada con nivel 2 a 4
  sourceWeak: 3, // fuente revisada con nivel 1
  connection: 15, // conexión aprobada
  event: 25, // acontecimiento publicado
  version: 20, // versión verificada
  forecast: 2, // por pregunta pronosticada
  accuracy: 100, // × ventaja de reputación sobre 1
} as const;

export interface PlayerCounts {
  sourcesStrong: number;
  sourcesWeak: number;
  sourcesPending: number;
  connectionsApproved: number;
  connectionsPending: number;
  eventsPublished: number;
  eventsPending: number;
  versionsVerified: number;
  versionsPending: number;
  forecasts: number;
  forecastReputation: number;
  activeDays: number;
}

export interface PlayerStats {
  points: number;
  pendingPoints: number;
  level: number;
  levelStart: number;
  nextLevelAt: number;
  activeDays: number;
}

const LEVEL_STEP = 40;

/* Nivel n empieza en 40·(n−1)² puntos: 0, 40, 160, 360, 640… */
export function levelFor(points: number) {
  const level = Math.floor(Math.sqrt(Math.max(0, points) / LEVEL_STEP)) + 1;

  return {
    level,
    levelStart: LEVEL_STEP * (level - 1) ** 2,
    nextLevelAt: LEVEL_STEP * level ** 2,
  };
}

export function playerStats(counts: PlayerCounts): PlayerStats {
  const accuracyBonus = Math.max(
    0,
    Math.round((counts.forecastReputation - 1) * POINTS.accuracy),
  );

  const points =
    counts.sourcesStrong * POINTS.sourceStrong +
    counts.sourcesWeak * POINTS.sourceWeak +
    counts.connectionsApproved * POINTS.connection +
    counts.eventsPublished * POINTS.event +
    counts.versionsVerified * POINTS.version +
    counts.forecasts * POINTS.forecast +
    accuracyBonus;

  /* Lo pendiente se promete con el valor alto (si se verifica bien). */
  const pendingPoints =
    counts.sourcesPending * POINTS.sourceStrong +
    counts.connectionsPending * POINTS.connection +
    counts.eventsPending * POINTS.event +
    counts.versionsPending * POINTS.version;

  return {
    points,
    pendingPoints,
    ...levelFor(points),
    activeDays: counts.activeDays,
  };
}
