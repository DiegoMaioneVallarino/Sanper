import { useState } from "react";
import { Link } from "react-router-dom";

import {
  EVIDENCE_LEVEL_LABEL,
  LINK_EFFECT_VERB,
  VERSION_STATUS_LABEL,
  type StoryDetail,
  type StoryLinkDetail,
} from "../../../shared/domain";

import { describeEntry } from "./activity";
import {
  evidenceLine,
  percent,
  relativeTime,
  StateChip,
  STATE_SENTENCE,
} from "./ui";

/* Qué tan segura es una consecuencia, en palabras. */
function consequenceNote(
  link: StoryLinkDetail,
  sourceOngoing: boolean,
): string {
  if (link.kind === "implication") {
    return sourceOngoing
      ? "Consecuencia segura mientras dure"
      : "Sería segura si el acontecimiento ocurre";
  }

  if (link.kind === "mechanism") {
    return "Presión probable · magnitud incierta";
  }

  return link.effect === "decreases"
    ? "Lo hace menos probable"
    : "Lo hace más probable";
}

const VERSION_ICON = {
  verified: "✓",
  disputed: "◐",
  unverified: "○",
  discarded: "×",
} as const;

export function EventSummary({
  detail,
  onOpenTab,
}: {
  detail: StoryDetail;
  onOpenTab: (tab: "pronosticos" | "conexiones" | "actividad") => void;
}) {
  const { story } = detail;
  const state = story.state ?? "announced";
  const [open, setOpen] = useState<string | null>(null);

  const versions = detail.versions.filter((v) => v.status !== "discarded");
  const discarded = detail.versions.length - versions.length;

  const repercussions = detail.links.filter(
    (link) => link.direction === "out" && link.status === "approved",
  );

  const question = detail.questions.find((q) => q.status === "open");
  /* El último cambio con contenido (no un pronóstico suelto). */
  const latest = detail.log.find(
    (entry) => !(entry.entityType === "question" && entry.action === "forecast"),
  );

  return (
    <div className="ev-summary">
      <section>
        <h2>¿Qué está pasando?</h2>
        <p className="ev-prose">{STATE_SENTENCE[state]}</p>

        {versions.length > 0 && (
          <ul className="ev-facts">
            {versions.map((version) => {
              const expanded = open === version.id;

              return (
                <li key={version.id} className={`ev-fact ev-fact--${version.status}`}>
                  <span className="ev-fact__icon" aria-hidden="true">
                    {VERSION_ICON[version.status]}
                  </span>

                  <div>
                    <strong>{version.title}</strong>
                    <button
                      type="button"
                      className="ev-fact__evidence"
                      aria-expanded={expanded}
                      onClick={() => setOpen(expanded ? null : version.id)}
                    >
                      {VERSION_STATUS_LABEL[version.status]} ·{" "}
                      {evidenceLine(version.evidence)}
                    </button>

                    {expanded && (
                      <div className="ev-fact__detail">
                        {version.narrative && <p>{version.narrative}</p>}
                        <ul>
                          {version.evidence.map((e) => (
                            <li key={e.id}>
                              <a href={e.url} target="_blank" rel="noreferrer">
                                {e.title}
                              </a>
                              <small>
                                {e.publisher && `${e.publisher} · `}
                                {e.checked
                                  ? EVIDENCE_LEVEL_LABEL[e.level]
                                  : "Pendiente de revisión"}
                                {e.stance === "contradicts" && " · la contradice"}
                              </small>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {versions.length === 0 && (
          <p className="ev-muted">
            Todavía nadie ha propuesto un relato de lo ocurrido. Puedes ser la
            primera persona en hacerlo con «Contribuir».
          </p>
        )}

        {discarded > 0 && (
          <p className="ev-muted">
            {discarded} {discarded === 1 ? "versión descartada" : "versiones descartadas"} por
            la evidencia (en Actividad).
          </p>
        )}
      </section>

      {repercussions.length > 0 && (
        <section>
          <h2>Posibles repercusiones</h2>
          <div className="ev-cards">
            {repercussions.map((link) => (
              <Link
                key={link.id}
                to={`/evento/${link.otherStoryId}`}
                className={`ev-card ev-card--${link.kind}`}
              >
                <small>
                  {link.effect === "related"
                    ? "Relacionado"
                    : `Este acontecimiento ${LINK_EFFECT_VERB[link.effect]}`}
                </small>
                <strong>{link.otherTitle}</strong>
                <span className="ev-card__foot">
                  <StateChip state={link.otherState} />
                  {consequenceNote(link, state === "ongoing")}
                </span>
              </Link>
            ))}
          </div>
          <button type="button" className="ev-link" onClick={() => onOpenTab("conexiones")}>
            Ver todas las conexiones →
          </button>
        </section>
      )}

      {question && (
        <section className="ev-callout">
          <small>Pregunta abierta</small>
          <strong>{question.title}</strong>
          <p>
            {question.community === null
              ? `${question.forecasters} ${question.forecasters === 1 ? "persona ha" : "personas han"} pronosticado. Da el tuyo para ver el de la comunidad.`
              : `La comunidad estima ${percent(question.community)}.`}
          </p>
          <button type="button" className="ev-button" onClick={() => onOpenTab("pronosticos")}>
            {question.myForecast === null ? "Dar mi pronóstico" : "Ver pronóstico"}
          </button>
        </section>
      )}

      {latest && (
        <section className="ev-latest">
          <h2>Última actualización</h2>
          <p>
            <strong>{describeEntry(latest).label}</strong>
            {latest.actor && <> · @{latest.actor}</>} ·{" "}
            {relativeTime(latest.createdAt)}
          </p>
          <button type="button" className="ev-link" onClick={() => onOpenTab("actividad")}>
            Ver toda la actividad →
          </button>
        </section>
      )}
    </div>
  );
}
