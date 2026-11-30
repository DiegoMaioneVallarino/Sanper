import type { StoryDetail } from "../../../shared/domain";

import { describeEntry } from "./activity";
import { fmtDate, fmtTime, StateChip } from "./ui";

interface Moment {
  key: string;
  at: string;
  title: string;
  note?: string;
  state?: NonNullable<StoryDetail["story"]["state"]>;
}

/* Lo que cambió la historia del acontecimiento (sin pronósticos sueltos). */
const KEY_ACTIONS = new Set([
  "story:created",
  "story:proposed",
  "story:approved",
  "version:status_changed",
  "evidence:checked",
  "link:approved",
  "link:created",
  "question:opened",
  "question:resolved",
]);

export function EventChronology({ detail }: { detail: StoryDetail }) {
  const moments: Moment[] = [
    ...detail.states.map((change) => ({
      key: `s-${change.id}`,
      at: change.changedAt,
      title: "Cambio de estado",
      note: change.note,
      state: change.state,
    })),
    ...detail.log
      .filter((entry) =>
        KEY_ACTIONS.has(`${entry.entityType}:${entry.action}`),
      )
      .map((entry) => {
        const payload = entry.payload as Record<string, unknown>;
        return {
          key: `l-${entry.id}`,
          at: entry.createdAt,
          title: describeEntry(entry).label,
          note:
            typeof payload.reason === "string" && payload.reason
              ? payload.reason
              : typeof payload.title === "string"
                ? payload.title
                : undefined,
        };
      }),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));

  const days = new Map<string, Moment[]>();

  for (const moment of moments) {
    const day = moment.at.slice(0, 10);
    days.set(day, [...(days.get(day) ?? []), moment]);
  }

  if (moments.length === 0) {
    return <p className="ev-muted">Todavía no hay movimientos.</p>;
  }

  return (
    <ol className="ev-chrono">
      {[...days.entries()].map(([day, items]) => (
        <li key={day}>
          <h3>{fmtDate.format(Date.parse(`${day}T12:00:00Z`))}</h3>
          <ul>
            {items.map((moment) => (
              <li key={moment.key}>
                <time>{fmtTime.format(Date.parse(moment.at))}</time>
                <div>
                  <strong>
                    {moment.title}
                    {moment.state && <> · <StateChip state={moment.state} /></>}
                  </strong>
                  {moment.note && <p>{moment.note}</p>}
                </div>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}
