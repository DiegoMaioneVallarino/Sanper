import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";

import {
  EVENT_STATES,
  EVENT_STATE_LABEL,
  EVIDENCE_LEVEL_LABEL,
  LINK_EFFECT_VERB,
  LINK_KINDS,
  LINK_KIND_LABEL,
  VERSION_STATUS_LABEL,
  type EventState,
  type EvidenceLevel,
  type LinkKind,
  type ModerationQueue,
  type VersionStatus,
} from "../../../shared/domain";

import { evidenceSummary } from "../../../shared/engine/forecast";
import { isEditorMode, setEditorMode } from "../../../app/api";
import { useSanperStoriesState } from "../../stories/hooks/useSanperStories";

import { eventsApi } from "../api/events.api";
import { ErrorLine, fmtDate, relativeTime, useAction } from "../components/ui";

import "../events.css";

type Section = "eventos" | "fuentes" | "versiones" | "conexiones" | "preguntas" | "herramientas";

const LEVEL_HELP: Record<EvidenceLevel, string> = {
  1: "Una nota o publicación que lo menciona",
  2: "Dos medios serios que no se citan entre sí",
  3: "Documento o declaración oficial",
  4: "Datos físicos: buques, satélite, mercado",
};

const STATE_REQUIREMENT: Record<EventState, string> = {
  rumor: "Una fuente, sin confirmación oficial.",
  threatened: "Declaración de un actor con capacidad de hacerlo.",
  announced: "Decisión oficial con fecha, o 2 fuentes independientes.",
  ongoing: "Datos o 2 fuentes que lo verifican en el lugar.",
  ended: "Fin verificado con el mismo estándar.",
  reversed: "Desmentido o reversión verificada.",
};

function Item({
  title,
  meta,
  children,
}: {
  title: ReactNode;
  meta?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <article className="ev-mod-item">
      <h3>{title}</h3>
      {meta && <div className="ev-mod-item__meta">{meta}</div>}
      {children}
    </article>
  );
}

/* Cada tarjeta lleva su propio estado de envío y su motivo. */
function ReviewActions({
  reasonRequired,
  actions,
  reload,
}: {
  reasonRequired?: boolean;
  actions: { label: string; danger?: boolean; run: (reason: string) => Promise<unknown> }[];
  reload: () => Promise<void>;
}) {
  const [reason, setReason] = useState("");
  const { busy, error, run } = useAction(reload);

  return (
    <>
      <div className="ev-mod-item__actions">
        <input
          value={reason}
          placeholder={reasonRequired ? "Motivo (obligatorio)" : "Motivo (opcional)"}
          onChange={(event) => setReason(event.target.value)}
        />
        {actions.map((action) => (
          <button
            key={action.label}
            type="button"
            className={`ev-button${action.danger ? " ev-button--danger" : ""}`}
            disabled={busy || (reasonRequired && !reason.trim())}
            onClick={() => run(() => action.run(reason))}
          >
            {action.label}
          </button>
        ))}
      </div>
      <ErrorLine error={error} />
    </>
  );
}

function SourceReview({
  item,
  reload,
}: {
  item: ModerationQueue["uncheckedEvidence"][number];
  reload: () => Promise<void>;
}) {
  const { busy, error, run } = useAction(reload);

  return (
    <Item
      title={<a href={item.url} target="_blank" rel="noreferrer">{item.title}</a>}
      meta={
        <>
          {item.publisher && `${item.publisher} · `}
          {item.stance === "contradicts" ? "La contradice" : "La respalda"} ·{" "}
          <Link to={`/evento/${item.storyId}`}>{item.storyTitle}</Link>
          {item.versionTitle && ` · versión: ${item.versionTitle}`}
          {item.addedBy && ` · @${item.addedBy}`} · {relativeTime(item.addedAt)}
        </>
      }
    >
      <p>Abre la fuente y elige qué tan sólida es:</p>
      <div className="ev-levels">
        {([1, 2, 3, 4] as const).map((level) => (
          <button
            key={level}
            type="button"
            disabled={busy}
            onClick={() => run(() => eventsApi.reviewSource(item.id, level))}
          >
            <b>{EVIDENCE_LEVEL_LABEL[level]}</b>
            {LEVEL_HELP[level]}
          </button>
        ))}
      </div>
      <ErrorLine error={error} />
    </Item>
  );
}

function ConnectionReview({
  item,
  reload,
}: {
  item: ModerationQueue["proposedLinks"][number];
  reload: () => Promise<void>;
}) {
  const [kind, setKind] = useState<LinkKind | "">(item.suggestedKind ?? "");
  const { busy, error, run } = useAction(reload);

  return (
    <Item
      title={
        <>
          <Link to={`/evento/${item.fromStoryId}`}>{item.fromTitle}</Link>{" "}
          <em>{LINK_EFFECT_VERB[item.effect]}</em>{" "}
          <Link to={`/evento/${item.toStoryId}`}>{item.toTitle}</Link>
        </>
      }
      meta={<>{item.proposedBy && `@${item.proposedBy} · `}{relativeTime(item.proposedAt)}</>}
    >
      <p>{item.description}</p>
      <div className="ev-mod-item__actions">
        <select value={kind} onChange={(event) => setKind(event.target.value as LinkKind)}>
          <option value="">Tipo para el motor…</option>
          {LINK_KINDS.map((value) => (
            <option key={value} value={value}>{LINK_KIND_LABEL[value]}</option>
          ))}
        </select>
        <button
          type="button"
          className="ev-button ev-button--primary"
          disabled={busy || !kind}
          onClick={() => run(() => eventsApi.reviewConnection(item.id, true, kind || null))}
        >
          Aprobar
        </button>
        <button
          type="button"
          className="ev-button ev-button--danger"
          disabled={busy}
          onClick={() => run(() => eventsApi.reviewConnection(item.id, false, null))}
        >
          Rechazar
        </button>
      </div>
      {kind === "implication" && (
        <p className="ev-warning">
          Implicación necesaria = si el origen está en curso, el destino es
          seguro (física, geografía, leyes). Úsala sólo si no hay excepción posible.
        </p>
      )}
      <ErrorLine error={error} />
    </Item>
  );
}

function EventTools({
  storyId,
  reload,
}: {
  storyId: string;
  reload: () => Promise<void>;
}) {
  const { stories } = useSanperStoriesState();
  const story = stories.find((s) => s.id === storyId);

  const [state, setState] = useState<EventState>(story?.state ?? "announced");
  const [note, setNote] = useState("");
  const stateAction = useAction(reload);

  const [question, setQuestion] = useState("");
  const [criteria, setCriteria] = useState("");
  const [closes, setCloses] = useState("");
  const questionAction = useAction(reload);

  const [target, setTarget] = useState("");
  const [kind, setKind] = useState<LinkKind>("implication");
  const [why, setWhy] = useState("");
  const linkAction = useAction(reload);

  return (
    <>
      <Item title="Cambiar estado" meta={story ? `Actual: ${EVENT_STATE_LABEL[story.state ?? "announced"]}` : undefined}>
        <div className="ev-mod-item__actions">
          <select value={state} onChange={(e) => setState(e.target.value as EventState)}>
            {EVENT_STATES.map((value) => (
              <option key={value} value={value}>{EVENT_STATE_LABEL[value]}</option>
            ))}
          </select>
          <input value={note} placeholder="Motivo y fuente del cambio" onChange={(e) => setNote(e.target.value)} />
          <button
            type="button"
            className="ev-button ev-button--primary"
            disabled={stateAction.busy || !note.trim()}
            onClick={async () => {
              const ok = await stateAction.run(() => eventsApi.setState(storyId, state, note));
              if (ok) setNote("");
            }}
          >
            Guardar
          </button>
        </div>
        <p className="ev-hint">Requisito para «{EVENT_STATE_LABEL[state]}»: {STATE_REQUIREMENT[state]}</p>
        <ErrorLine error={stateAction.error} />
      </Item>

      <Item title="Abrir una pregunta de pronóstico">
        <div className="ev-form">
          <input value={question} placeholder="¿Ocurrirá X antes de la fecha Y?" onChange={(e) => setQuestion(e.target.value)} />
          <textarea rows={2} value={criteria} placeholder="Qué dato o fuente decide si ocurrió" onChange={(e) => setCriteria(e.target.value)} />
          <div className="ev-row">
            <label>Cierra el <input type="date" value={closes} onChange={(e) => setCloses(e.target.value)} /></label>
            <button
              type="button"
              className="ev-button ev-button--primary"
              disabled={questionAction.busy || !question || !criteria || !closes}
              onClick={async () => {
                const ok = await questionAction.run(() =>
                  eventsApi.openQuestion({
                    storyId,
                    title: question,
                    resolutionCriteria: criteria,
                    closesAt: new Date(`${closes}T23:59:00`).toISOString(),
                  }),
                );
                if (ok) {
                  setQuestion("");
                  setCriteria("");
                  setCloses("");
                }
              }}
            >
              Abrir pregunta
            </button>
          </div>
          <p className="ev-hint">No se permiten preguntas sobre la muerte o el daño a personas concretas.</p>
          <ErrorLine error={questionAction.error} />
        </div>
      </Item>

      <Item title="Conectar directamente (incluye implicaciones necesarias)">
        <div className="ev-mod-item__actions">
          <select value={kind} onChange={(e) => setKind(e.target.value as LinkKind)}>
            {LINK_KINDS.map((value) => (
              <option key={value} value={value}>{LINK_KIND_LABEL[value]}</option>
            ))}
          </select>
          <select value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="">Acontecimiento destino…</option>
            {stories.filter((s) => s.id !== storyId).map((s) => (
              <option key={s.id} value={s.id}>{s.title}</option>
            ))}
          </select>
        </div>
        <div className="ev-mod-item__actions">
          <input value={why} placeholder="El dato o canal que los une" onChange={(e) => setWhy(e.target.value)} />
          <button
            type="button"
            className="ev-button ev-button--primary"
            disabled={linkAction.busy || !target}
            onClick={async () => {
              const ok = await linkAction.run(() =>
                eventsApi.addConnection({ fromStoryId: storyId, toStoryId: target, kind, description: why }),
              );
              if (ok) {
                setTarget("");
                setWhy("");
              }
            }}
          >
            Conectar
          </button>
        </div>
        <ErrorLine error={linkAction.error} />
      </Item>
    </>
  );
}

export function ModerationPage() {
  const [params, setParams] = useSearchParams();
  const { stories } = useSanperStoriesState();

  const [editor, setEditor] = useState(isEditorMode());
  const [queue, setQueue] = useState<ModerationQueue | null>(null);
  const [error, setError] = useState<string | null>(null);

  const eventId = params.get("evento") ?? "";
  const [section, setSection] = useState<Section>(eventId ? "herramientas" : "eventos");

  const reload = useCallback(async () => {
    try {
      setQueue(await eventsApi.queue());
      setError(null);
    } catch (cause) {
      setQueue(null);
      setError(cause instanceof Error ? cause.message : "No disponible.");
    }
  }, []);

  useEffect(() => {
    if (editor) void reload();
  }, [editor, reload]);

  const counts: Record<Section, number> = {
    eventos: queue?.proposedStories.length ?? 0,
    fuentes: queue?.uncheckedEvidence.length ?? 0,
    versiones: queue?.pendingVersions.length ?? 0,
    conexiones: queue?.proposedLinks.length ?? 0,
    preguntas: queue?.questionsToResolve.length ?? 0,
    herramientas: 0,
  };

  const sections: { id: Section; label: string }[] = [
    { id: "eventos", label: "Acontecimientos propuestos" },
    { id: "fuentes", label: "Fuentes por revisar" },
    { id: "versiones", label: "Versiones por decidir" },
    { id: "conexiones", label: "Conexiones propuestas" },
    { id: "preguntas", label: "Preguntas por resolver" },
    { id: "herramientas", label: "Herramientas por acontecimiento" },
  ];

  return (
    <main className="ev-page ev-page--wide">
      <Link to="/global" className="ev-link">← Mapa global</Link>
      <h1 className="ev-title">Espacio editorial</h1>

      <label className="ev-row ev-muted">
        <input
          type="checkbox"
          checked={editor}
          onChange={(event) => {
            setEditorMode(event.target.checked);
            setEditor(event.target.checked);
          }}
        />
        Usar herramientas editoriales en este navegador. El servidor exige
        además el token de editor (EDITOR_TOKEN).
      </label>

      {!editor ? null : error ? (
        <p className="ev-error">{error}</p>
      ) : !queue ? (
        <p className="ev-muted">Cargando la cola…</p>
      ) : (
        <div className="ev-mod-grid">
          <nav className="ev-mod-nav" aria-label="Secciones de moderación">
            {sections.map((item) => (
              <button
                key={item.id}
                type="button"
                className={section === item.id ? "is-active" : ""}
                onClick={() => setSection(item.id)}
              >
                {item.label}
                {counts[item.id] > 0 && <b>{counts[item.id]}</b>}
              </button>
            ))}
          </nav>

          <section>
            {section === "eventos" && (
              queue.proposedStories.length === 0 ? <p className="ev-muted">Nada pendiente.</p> :
              queue.proposedStories.map((item) => (
                <Item
                  key={item.id}
                  title={<Link to={`/evento/${item.id}`}>{item.title}</Link>}
                  meta={<>{item.proposedBy && `@${item.proposedBy} · `}{relativeTime(item.proposedAt)}{item.sourceUrl && <> · <a href={item.sourceUrl} target="_blank" rel="noreferrer">fuente</a></>}</>}
                >
                  {item.summary && <p>{item.summary}</p>}
                  <ReviewActions
                    reload={reload}
                    actions={[
                      { label: "Publicar en el mapa", run: (r) => eventsApi.reviewEvent(item.id, true, r) },
                      { label: "Rechazar", danger: true, run: (r) => eventsApi.reviewEvent(item.id, false, r) },
                    ]}
                  />
                </Item>
              ))
            )}

            {section === "fuentes" && (
              queue.uncheckedEvidence.length === 0 ? <p className="ev-muted">Nada pendiente.</p> :
              queue.uncheckedEvidence.map((item) => <SourceReview key={item.id} item={item} reload={reload} />)
            )}

            {section === "versiones" && (
              queue.pendingVersions.length === 0 ? <p className="ev-muted">Nada pendiente.</p> :
              queue.pendingVersions.map((item) => {
                const suggested = evidenceSummary([
                  ...(item.maxSupportLevel ? [{ level: item.maxSupportLevel, stance: "supports" as const }] : []),
                  ...(item.maxContradictLevel ? [{ level: item.maxContradictLevel, stance: "contradicts" as const }] : []),
                ]).suggested;

                return (
                  <Item
                    key={item.id}
                    title={item.title}
                    meta={<><Link to={`/evento/${item.storyId}`}>{item.storyTitle}</Link> · {VERSION_STATUS_LABEL[item.status]} · {item.evidenceCount} fuentes{item.proposedBy && ` · @${item.proposedBy}`}</>}
                  >
                    {item.narrative && <p>{item.narrative}</p>}
                    <p className="ev-hint">Según su evidencia, se sugiere: {VERSION_STATUS_LABEL[suggested]}.</p>
                    <ReviewActions
                      reasonRequired
                      reload={reload}
                      actions={(["verified", "disputed", "discarded"] as VersionStatus[])
                        .filter((s) => s !== item.status)
                        .map((status) => ({
                          label: VERSION_STATUS_LABEL[status],
                          danger: status === "discarded",
                          run: (reason: string) => eventsApi.decideVersion(item.id, status, reason),
                        }))}
                    />
                  </Item>
                );
              })
            )}

            {section === "conexiones" && (
              queue.proposedLinks.length === 0 ? <p className="ev-muted">Nada pendiente.</p> :
              queue.proposedLinks.map((item) => <ConnectionReview key={item.id} item={item} reload={reload} />)
            )}

            {section === "preguntas" && (
              queue.questionsToResolve.length === 0 ? <p className="ev-muted">Ninguna pregunta ha cerrado sin resolverse.</p> :
              queue.questionsToResolve.map((item) => (
                <Item
                  key={item.id}
                  title={item.title}
                  meta={<>Cerró el {fmtDate.format(Date.parse(item.closesAt))} · {item.forecasters} personas{item.storyTitle && <> · <Link to={`/evento/${item.storyId}`}>{item.storyTitle}</Link></>}</>}
                >
                  <p>Se decide con: {item.resolutionCriteria}</p>
                  <ReviewActions
                    reload={reload}
                    actions={[
                      { label: "Ocurrió", run: () => eventsApi.resolveQuestion(item.id, true) },
                      { label: "No ocurrió", run: () => eventsApi.resolveQuestion(item.id, false) },
                      { label: "Anular", danger: true, run: () => eventsApi.resolveQuestion(item.id, null) },
                    ]}
                  />
                </Item>
              ))
            )}

            {section === "herramientas" && (
              <>
                <div className="ev-mod-item__actions">
                  <select
                    value={eventId}
                    aria-label="Acontecimiento"
                    onChange={(e) => setParams(e.target.value ? { evento: e.target.value } : {}, { replace: true })}
                  >
                    <option value="">Elige un acontecimiento…</option>
                    {stories.map((s) => (
                      <option key={s.id} value={s.id}>{s.title}</option>
                    ))}
                  </select>
                </div>
                {eventId && <div style={{ marginTop: 16 }}><EventTools key={eventId} storyId={eventId} reload={reload} /></div>}
              </>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
