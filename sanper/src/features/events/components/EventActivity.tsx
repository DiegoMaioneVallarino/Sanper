import { useMemo, useState } from "react";

import type { StoryDetail } from "../../../shared/domain";

import { groupActivity, type ActivityGroup } from "./activity";
import { fmtDate, fmtTime } from "./ui";

const FILTERS: { id: "all" | ActivityGroup; label: string }[] = [
  { id: "all", label: "Todo" },
  { id: "contributions", label: "Aportaciones" },
  { id: "reviews", label: "Verificaciones" },
  { id: "decisions", label: "Decisiones editoriales" },
  { id: "forecasts", label: "Pronósticos" },
];

export function EventActivity({ detail }: { detail: StoryDetail }) {
  const [filter, setFilter] = useState<"all" | ActivityGroup>("all");

  const rows = useMemo(() => groupActivity(detail.log), [detail.log]);
  const visible = rows.filter((row) => filter === "all" || row.group === filter);

  const days = new Map<string, typeof visible>();

  for (const row of visible) {
    const day = row.at.slice(0, 10);
    days.set(day, [...(days.get(day) ?? []), row]);
  }

  return (
    <div className="ev-activity">
      <div className="ev-chips" role="group" aria-label="Filtrar actividad">
        {FILTERS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={filter === item.id ? "is-active" : ""}
            aria-pressed={filter === item.id}
            onClick={() => setFilter(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {visible.length === 0 && <p className="ev-muted">Nada en este filtro.</p>}

      {[...days.entries()].map(([day, items]) => (
        <section key={day}>
          <h3>{fmtDate.format(Date.parse(`${day}T12:00:00Z`))}</h3>
          <ul>
            {items.map((row) => (
              <li key={row.key} className={`ev-activity--${row.group}`}>
                <time>{fmtTime.format(Date.parse(row.at))}</time>
                <span>
                  {row.actors.length > 0 && (
                    <strong>
                      {row.actors.slice(0, 3).map((a) => `@${a}`).join(", ")}
                      {row.actors.length > 3 && ` y ${row.actors.length - 3} más`}
                    </strong>
                  )}{" "}
                  {row.count > 1
                    ? `${row.label.toLowerCase()} · ${row.count} veces`
                    : row.label.toLowerCase()}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <p className="ev-muted">
        Nada se borra: todo cambio queda registrado con fecha y autor.
      </p>
    </div>
  );
}
