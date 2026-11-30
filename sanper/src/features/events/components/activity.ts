import type { ChangeLogEntry } from "../../../shared/domain";

/* Cómo se agrupa cada acción en la pestaña de actividad. */
export type ActivityGroup =
  | "contributions"
  | "reviews"
  | "decisions"
  | "forecasts";

const ACTIONS: Record<string, { label: string; group: ActivityGroup }> = {
  "story:created": { label: "Registró el acontecimiento", group: "decisions" },
  "story:proposed": { label: "Propuso el acontecimiento", group: "contributions" },
  "story:approved": { label: "Aprobó el acontecimiento", group: "reviews" },
  "story:rejected": { label: "Rechazó el acontecimiento", group: "reviews" },
  "story:state_changed": { label: "Cambió el estado", group: "decisions" },
  "version:proposed": { label: "Propuso una versión", group: "contributions" },
  "version:status_changed": { label: "Revisó una versión", group: "reviews" },
  "evidence:added": { label: "Aportó una fuente", group: "contributions" },
  "evidence:checked": { label: "Revisó una fuente", group: "reviews" },
  "link:created": { label: "Creó una conexión", group: "decisions" },
  "link:proposed": { label: "Propuso una conexión", group: "contributions" },
  "link:approved": { label: "Aprobó una conexión", group: "reviews" },
  "link:rejected": { label: "Rechazó una conexión", group: "reviews" },
  "link:removed": { label: "Quitó una conexión", group: "decisions" },
  "question:opened": { label: "Abrió una pregunta", group: "decisions" },
  "question:forecast": { label: "Pronosticó", group: "forecasts" },
  "question:resolved": { label: "Resolvió una pregunta", group: "decisions" },
  "question:annulled": { label: "Anuló una pregunta", group: "decisions" },
};

export function describeEntry(entry: ChangeLogEntry) {
  return (
    ACTIONS[`${entry.entityType}:${entry.action}`] ?? {
      label: `${entry.entityType} · ${entry.action}`,
      group: "decisions" as ActivityGroup,
    }
  );
}

/*
 * Junta acciones repetidas del mismo tipo y el mismo día
 * ("12 pronósticos") para que la actividad se pueda leer.
 */
export interface ActivityRow {
  key: string;
  label: string;
  group: ActivityGroup;
  count: number;
  actors: string[];
  at: string;
  entry: ChangeLogEntry;
}

export function groupActivity(entries: ChangeLogEntry[]): ActivityRow[] {
  const rows: ActivityRow[] = [];

  for (const entry of entries) {
    const { label, group } = describeEntry(entry);
    const day = entry.createdAt.slice(0, 10);
    const last = rows.at(-1);

    if (
      last &&
      last.label === label &&
      last.at.slice(0, 10) === day &&
      group === "forecasts"
    ) {
      last.count++;
      if (entry.actor && !last.actors.includes(entry.actor)) {
        last.actors.push(entry.actor);
      }
      continue;
    }

    rows.push({
      key: String(entry.id),
      label,
      group,
      count: 1,
      actors: entry.actor ? [entry.actor] : [],
      at: entry.createdAt,
      entry,
    });
  }

  return rows;
}
