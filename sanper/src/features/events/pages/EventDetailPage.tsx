import { EventEntityLinks } from "../components/EventEntityLinks";
import { useCallback, useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";

import type { StoryDetail } from "../../../shared/domain";

import { isEditorMode } from "../../../app/api";
import { mockStories } from "../../stories/data/mockStories";
import { useSanperStoriesState } from "../../stories/hooks/useSanperStories";

import { eventsApi } from "../api/events.api";
import { EventActivity } from "../components/EventActivity";
import { EventChronology } from "../components/EventChronology";
import { EventConnectionsGraph } from "../components/EventConnectionsGraph";
import { EventForecasts } from "../components/EventForecasts";
import { EventHeader } from "../components/EventHeader";
import { EventSummary } from "../components/EventSummary";
import { PlayerChip, usePlayer } from "../play/kit";
import {
  ConnectPlay,
  FixPlay,
  PlayMenu,
  SourcePlay,
  type PlayKind,
} from "../play/plays";

import "../events.css";

const TABS = [
  { id: "resumen", label: "Resumen" },
  { id: "cronologia", label: "Cronología" },
  { id: "conexiones", label: "Conexiones" },
  { id: "pronosticos", label: "Pronósticos" },
  { id: "actividad", label: "Actividad" },
  { id: "entidades", label: "Entidades e impactos" },
] as const;

type TabId = (typeof TABS)[number]["id"];

const PLAY_KINDS: PlayKind[] = ["menu", "fuente", "correccion", "conectar", "pronostico"];

export function EventDetailPage() {
  const { id = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const { stories } = useSanperStoriesState();

  const [detail, setDetail] = useState<StoryDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const tabParam = params.get("tab");
  const tab: TabId = TABS.some((t) => t.id === tabParam) ? (tabParam as TabId) : "resumen";

  const raw = params.get("contribuir");
  /* "version" era el nombre anterior de "correccion". */
  const playParam = (raw === "version" ? "correccion" : raw) as PlayKind | null;
  const play = playParam && PLAY_KINDS.includes(playParam) ? playParam : null;

  const player = usePlayer();

  const update = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value === null) next.delete(key);
      else next.set(key, value);
    }
    setParams(next, { replace: true });
  };

  const reload = useCallback(async () => {
    try {
      setDetail(await eventsApi.detail(id));
      setError(null);
    } catch (cause) {
      setDetail(null);
      setError(cause instanceof Error ? cause.message : "No disponible.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    setLoading(true);
    void reload();
  }, [reload]);

  /* "¿Pasará?" no es una ventana: lleva a la pestaña de pronósticos. */
  useEffect(() => {
    if (play === "pronostico") update({ contribuir: null, tab: "pronosticos" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [play]);

  if (loading) {
    return (
      <div className="ev-shell">
        <main className="ev-page"><p className="ev-muted">Cargando…</p></main>
      </div>
    );
  }

  if (!detail) {
    const fallback = stories.find((story) => story.id === id) ?? mockStories.find((story) => story.id === id);

    return (
      <div className="ev-shell">
      <main className="ev-page">
        <Link to="/global" className="ev-link">← Mapa global</Link>
        {fallback && <h1 className="ev-title">{fallback.title}</h1>}
        {fallback && <p className="ev-lede">{fallback.summary}</p>}
        <p className="ev-error">
          {fallback?.id.startsWith("demo-")
            ? "Este es un acontecimiento de demostración: sólo existe en el mapa de prueba."
            : `No se pudo cargar el acontecimiento (${error}).`}
        </p>
        {fallback && <EventEntityLinks key={id} eventId={id} eventTitle={fallback.title} />}
      </main>
      </div>
    );
  }

  const afterPlay = async () => {
    await reload();
    await player.refresh();
  };

  const closePlay = () => update({ contribuir: null });

  return (
    <div className="ev-shell">
    <main className="ev-page">
      <div className="ev-player">
        <PlayerChip stats={player.stats} />
      </div>

      <EventHeader detail={detail} onContribute={() => update({ contribuir: "menu" })} />

      <nav className="ev-tabs" role="tablist" aria-label="Secciones del acontecimiento">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            className={tab === item.id ? "is-active" : ""}
            onClick={() => update({ tab: item.id === "resumen" ? null : item.id })}
          >
            {item.label}
          </button>
        ))}
      </nav>

      <div className="ev-panel" role="tabpanel">
        {tab === "resumen" && (
          <EventSummary detail={detail} onOpenTab={(next) => update({ tab: next })} />
        )}
        {tab === "cronologia" && <EventChronology detail={detail} />}
        {tab === "conexiones" && (
          <EventConnectionsGraph
            detail={detail}
            onPropose={() => update({ contribuir: "conectar" })}
          />
        )}
        {tab === "pronosticos" && <EventForecasts detail={detail} player={player} reload={reload} />}
        {tab === "entidades" && <EventEntityLinks key={id} eventId={id} eventTitle={detail.story.title} />}
        {tab === "actividad" && <EventActivity detail={detail} />}
      </div>

      {isEditorMode() && (
        <p className="ev-editor-link">
          <Link to={`/moderacion?evento=${encodeURIComponent(detail.story.id)}`}>
            Herramientas editoriales para este acontecimiento →
          </Link>
        </p>
      )}

      {play === "menu" && (
        <PlayMenu
          hasQuestion={detail.questions.some((q) => q.status === "open")}
          onPick={(kind) =>
            kind === "pronostico"
              ? update({ contribuir: null, tab: "pronosticos" })
              : update({ contribuir: kind })
          }
          onClose={closePlay}
        />
      )}

      {play === "fuente" && (
        <SourcePlay
          storyId={detail.story.id}
          versions={detail.versions}
          player={player}
          onClose={closePlay}
          onDone={afterPlay}
        />
      )}

      {play === "correccion" && (
        <FixPlay storyId={detail.story.id} player={player} onClose={closePlay} onDone={afterPlay} />
      )}

      {play === "conectar" && (
        <ConnectPlay
          from={{ id: detail.story.id, title: detail.story.title }}
          stories={stories}
          player={player}
          onClose={closePlay}
          onDone={afterPlay}
        />
      )}

    </main>
    </div>
  );
}
