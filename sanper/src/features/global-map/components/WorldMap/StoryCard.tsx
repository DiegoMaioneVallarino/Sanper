import { Link } from "react-router-dom";

import {
  EVENT_STATE_LABEL,
  LINK_KIND_VERB,
  type Story,
} from "../../../../shared/domain";

import { sectorConfig } from "../../../stories/config/sectors";
import { SectorIcon } from "../../../stories/components/SectorIcon/SectorIcon";

const RELEVANCE_LABEL: Record<Story["relevance"], string> = {
  high: "Alta relevancia",
  medium: "Relevancia media",
  monitoring: "Seguimiento",
};

const dateFormat = new Intl.DateTimeFormat("es-MX", {
  day: "numeric",
  month: "short",
});

const countryNames = new Intl.DisplayNames(["es"], {
  type: "region",
});

function name(code: string) {
  try {
    return countryNames.of(code) ?? code;
  } catch {
    return code;
  }
}

interface StoryCardProps {
  story: Story;
  /* Para mostrar el título de los acontecimientos vinculados. */
  allStories: Story[];
  onClose: () => void;
  onSelectStory: (storyId: string) => void;
  /* Jugadas sobre el mapa. */
  onConnect: () => void;
  onRegisterNear: () => void;
}

/* Detalle del acontecimiento seleccionado, sobre el mapa. */
export function StoryCard({
  story,
  allStories,
  onClose,
  onSelectStory,
  onConnect,
  onRegisterNear,
}: StoryCardProps) {
  const titles = new Map(allStories.map((s) => [s.id, s.title]));
  const links = (story.links ?? []).filter((link) => titles.has(link.toStoryId));

  const involved = story.countries
    .filter((country) => country.role === "involved")
    .map((country) => name(country.countryCode));

  const affected = story.countries
    .filter((country) => country.role === "affected")
    .map((country) => name(country.countryCode));

  const started = dateFormat.format(Date.parse(story.startedAt));
  const updated = dateFormat.format(Date.parse(story.updatedAt));

  return (
    <article
      className={[
        "story-card",
        `story-card--${story.relevance}`,
        /* La tarjeta va del lado contrario al acontecimiento. */
        (story.location?.longitude ?? 0) > 20 ? "story-card--left" : "",
      ].join(" ")}
      aria-live="polite"
    >
      <header className="story-card__top">
        <span className="story-card__relevance">
          <i aria-hidden="true" />
          {RELEVANCE_LABEL[story.relevance]}
          {story.state && (
            <em className={`story-card__state story-card__state--${story.state}`}>
              {EVENT_STATE_LABEL[story.state]}
            </em>
          )}
        </span>

        <button
          type="button"
          className="story-card__close"
          onClick={onClose}
          aria-label="Cerrar"
        >
          ×
        </button>
      </header>

      <h3>{story.title}</h3>

      <p>{story.summary}</p>

      <dl className="story-card__facts">
        {story.location && (
          <>
            <dt>Lugar</dt>
            <dd>{story.location.name}</dd>
          </>
        )}

        <dt>Fechas</dt>
        <dd>
          {started === updated
            ? started
            : `${started} → ${updated}`}
        </dd>

        {involved.length > 0 && (
          <>
            <dt>Involucrados</dt>
            <dd>
              <i className="story-card__swatch story-card__swatch--involved" />
              {involved.join(", ")}
            </dd>
          </>
        )}

        {affected.length > 0 && (
          <>
            <dt>Afectados</dt>
            <dd>
              <i className="story-card__swatch story-card__swatch--affected" />
              {affected.join(", ")}
            </dd>
          </>
        )}
      </dl>

      {links.length > 0 && (
        <ul className="story-card__links">
          {links.map((link) => (
            <li key={link.id} className={`story-card__link--${link.kind}`}>
              <span>{LINK_KIND_VERB[link.kind]}</span>{" "}
              <button type="button" onClick={() => onSelectStory(link.toStoryId)}>
                {titles.get(link.toStoryId)}
              </button>
            </li>
          ))}
        </ul>
      )}

      <Link className="story-card__open" to={`/evento/${story.id}`}>
        Ver el acontecimiento completo →
      </Link>

      <ul className="story-card__actions">
        <li>
          <Link to={`/evento/${story.id}?contribuir=fuente`}>Añadir información</Link>
        </li>
        <li>
          <button type="button" onClick={onConnect}>
            Conectar con otro acontecimiento
          </button>
        </li>
        {story.location && (
          <li>
            <button type="button" onClick={onRegisterNear}>
              Registrar un acontecimiento cercano
            </button>
          </li>
        )}
      </ul>

      <footer className="story-card__footer">
        <span className="story-card__sectors">
          {story.sectors.map((sector) => (
            <span key={sector} title={sectorConfig[sector].label}>
              <SectorIcon sector={sector} size={12} />
            </span>
          ))}
        </span>

        <span>
          {story.articleIds.length} artículos ·{" "}
          {story.sourceIds.length} fuentes
        </span>
      </footer>
    </article>
  );
}
