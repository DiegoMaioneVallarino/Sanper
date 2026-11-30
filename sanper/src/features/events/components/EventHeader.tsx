import { Link } from "react-router-dom";

import type { StoryDetail } from "../../../shared/domain";

import { sectorConfig } from "../../stories/config/sectors";
import { fmtDay, StateChip } from "./ui";

/* Personas distintas que han hecho algo en el registro del evento. */
function contributors(detail: StoryDetail): number {
  return new Set(
    detail.log.map((entry) => entry.actor).filter(Boolean),
  ).size;
}

export function EventHeader({
  detail,
  onContribute,
}: {
  detail: StoryDetail;
  onContribute: () => void;
}) {
  const { story } = detail;

  const contributions =
    detail.versions.length +
    detail.looseEvidence.length +
    detail.versions.reduce((sum, v) => sum + v.evidence.length, 0);

  const connections = detail.links.filter(
    (link) => link.status === "approved",
  ).length;

  const region =
    story.location?.name ?? story.territories[0]?.name ?? "Sin ubicación";

  return (
    <header className="ev-header">
      <nav className="ev-crumbs" aria-label="Ruta">
        <Link to="/global">Mapa global</Link>
        <span aria-hidden="true">/</span>
        <span>{region}</span>
      </nav>

      {story.publication === "proposed" && (
        <p className="ev-banner">
          Propuesto por la comunidad · en revisión. Todavía no aparece en el
          mapa.
        </p>
      )}

      <div className="ev-header__meta">
        {story.state && <StateChip state={story.state} />}
        <span>
          {story.sectors.map((s) => sectorConfig[s].label).join(" · ")}
        </span>
      </div>

      <h1>{story.title}</h1>

      {story.summary && <p className="ev-lede">{story.summary}</p>}

      <p className="ev-header__since">
        Seguimiento desde el {fmtDay.format(Date.parse(story.startedAt))}
        {story.id.startsWith("demo-") && " · Escenario de demostración"}
      </p>

      <div className="ev-stats">
        <div>
          <strong>{contributions}</strong>
          <span>Aportaciones</span>
        </div>
        <div>
          <strong>{connections}</strong>
          <span>Conexiones</span>
        </div>
        <div>
          <strong>{contributors(detail)}</strong>
          <span>Colaboradores</span>
        </div>
      </div>

      <button
        type="button"
        className="ev-button ev-button--primary ev-contribute"
        onClick={onContribute}
      >
        <span aria-hidden="true">+</span> Contribuir al acontecimiento
      </button>
    </header>
  );
}
