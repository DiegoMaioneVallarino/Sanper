import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";

import {
  EVENT_STATE_LABEL,
  SECTORS,
  type EventState,
  type ForecastQuestion,
  type LinkEffect,
  type LinkPreview,
  type Sector,
  type Story,
  type StoryVersion,
} from "../../../shared/domain";

import { POINTS } from "../../../shared/engine/player";

import { worldCapitals } from "../../global-map/data/worldCapitals";
import { sectorConfig } from "../../stories/config/sectors";

import { eventsApi } from "../api/events.api";
import { Icon, type IconName } from "./icons";
import {
  BigButton,
  BigInput,
  JoinStep,
  PlayDone,
  PlayError,
  PlayQuestion,
  PlaySheet,
  Tile,
  Tiles,
  usePlayer,
} from "./kit";

type Player = ReturnType<typeof usePlayer>;

interface PlayProps {
  player: Player;
  onClose: () => void;
  onDone: () => Promise<void> | void;
}

function useSubmit() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Algo falló.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  return { busy, error, submit };
}

const countryNames = new Intl.DisplayNames(["es"], { type: "region" });
export function countryName(code: string) {
  try {
    return countryNames.of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
}

/* ════════════════════════════════════════════════════════
   Menú: ¿qué quieres hacer?
   ════════════════════════════════════════════════════════ */

export type PlayKind = "menu" | "fuente" | "correccion" | "conectar" | "pronostico";

export function PlayMenu({
  hasQuestion,
  onPick,
  onClose,
}: {
  hasQuestion: boolean;
  onPick: (kind: PlayKind) => void;
  onClose: () => void;
}) {
  return (
    <PlaySheet step={0} steps={1} onClose={onClose}>
      <PlayQuestion kicker="Contribuir" title="¿Qué tienes?" />
      <Tiles>
        <Tile icon="link" title="Tengo una fuente" text="Un enlace que lo confirma o lo contradice" onClick={() => onPick("fuente")} />
        <Tile icon="scale" title="Algo no cuadra" text="Pasó otra cosa, falta un dato o una cifra está mal" onClick={() => onPick("correccion")} />
        <Tile icon="branch" title="Esto afecta a otra cosa" text="Conéctalo con otro acontecimiento" onClick={() => onPick("conectar")} />
        {hasQuestion && (
          <Tile icon="target" title="¿Pasará?" text="Da tu pronóstico y compáralo con la comunidad" onClick={() => onPick("pronostico")} />
        )}
      </Tiles>
    </PlaySheet>
  );
}

/* ════════════════════════════════════════════════════════
   Tengo una fuente
   ════════════════════════════════════════════════════════ */

export function SourcePlay({
  storyId,
  versions,
  player,
  onClose,
  onDone,
}: PlayProps & { storyId: string; versions: StoryVersion[] }) {
  const live = versions.filter((v) => v.status !== "discarded");
  const steps = player.handle ? (live.length ? 3 : 2) : live.length ? 4 : 3;

  const [step, setStep] = useState(0);
  const [url, setUrl] = useState("");
  const [preview, setPreview] = useState<LinkPreview | null>(null);
  const [stance, setStance] = useState<"supports" | "contradicts">("supports");
  const [done, setDone] = useState(false);
  const reading = useSubmit();
  const sending = useSubmit();

  const offset = player.handle ? 0 : 1;

  async function send(versionId: string | null, chosen = stance) {
    const ok = await sending.submit(() =>
      eventsApi.addSource(storyId, {
        versionId,
        url,
        title: preview?.title || url,
        publisher: preview?.siteName ?? "",
        stance: chosen,
      }),
    );
    if (ok) {
      setDone(true);
      await onDone();
    }
  }

  if (done) {
    return (
      <PlaySheet step={steps - 1} steps={steps} onClose={onClose}>
        <PlayDone
          title="¡Fuente agregada!"
          text="Un editor la va a revisar. Si es sólida, sumas puntos."
          points={POINTS.sourceStrong}
          onClose={onClose}
        />
      </PlaySheet>
    );
  }

  return (
    <PlaySheet step={step} steps={steps} onClose={onClose} onBack={step > 0 ? () => setStep(step - 1) : undefined}>
      {!player.handle && step === 0 && <JoinStep onJoin={(h) => { player.join(h); setStep(1); }} />}

      {step === offset && (
        <>
          <PlayQuestion kicker="Tengo una fuente" title="Pega el enlace" hint="Una noticia, un comunicado, un dato. Nosotros leemos el resto." />
          <BigInput type="url" value={url} label="Enlace" placeholder="https://…" onChange={(v) => { setUrl(v); setPreview(null); }} onSubmit={() => undefined} />
          {preview ? (
            <div className="link-card">
              <small>{preview.siteName}</small>
              <strong>{preview.title}</strong>
            </div>
          ) : (
            <PlayError error={reading.error ? `No pudimos leerlo (${reading.error}). Puedes seguir igual.` : null} />
          )}
          <BigButton
            disabled={!/^https?:\/\/\S+\.\S+/.test(url) || reading.busy}
            onClick={async () => {
              if (!preview && !reading.error) {
                const ok = await reading.submit(async () => setPreview(await eventsApi.preview(url)));
                if (!ok) return;
              }
              setStep(step + 1);
            }}
          >
            {reading.busy ? "Leyendo…" : preview || reading.error ? "Seguir" : "Leer enlace"}
          </BigButton>
        </>
      )}

      {step === offset + 1 && (
        <>
          <PlayQuestion title="¿Qué dice esta fuente?" />
          <Tiles columns={2}>
            <Tile icon="check" tone="good" title="Lo confirma" onClick={() => { setStance("supports"); if (live.length) setStep(step + 1); else void send(null, "supports"); }} />
            <Tile icon="x" tone="bad" title="Lo contradice" onClick={() => { setStance("contradicts"); if (live.length) setStep(step + 1); else void send(null, "contradicts"); }} />
          </Tiles>
          <PlayError error={sending.error} />
        </>
      )}

      {live.length > 0 && step === offset + 2 && (
        <>
          <PlayQuestion title="¿Sobre qué parte?" />
          <Tiles>
            {live.map((version) => (
              <Tile key={version.id} icon="doc" title={version.title} onClick={() => send(version.id)} />
            ))}
            <Tile icon="globe" title="El acontecimiento en general" onClick={() => send(null)} />
          </Tiles>
          <PlayError error={sending.error} />
        </>
      )}
    </PlaySheet>
  );
}

/* ════════════════════════════════════════════════════════
   Algo no cuadra
   ════════════════════════════════════════════════════════ */

const FIX_KINDS: { icon: IconName; title: string; ask: string }[] = [
  { icon: "scale", title: "Pasó otra cosa", ask: "¿Qué pasó en realidad?" },
  { icon: "plus", title: "Falta un dato importante", ask: "¿Qué falta?" },
  { icon: "hash", title: "Una cifra o una fecha no cuadra", ask: "¿Cuál es el dato correcto?" },
];

export function FixPlay({ storyId, player, onClose, onDone }: PlayProps & { storyId: string }) {
  const offset = player.handle ? 0 : 1;
  const steps = 2 + offset;
  const [step, setStep] = useState(0);
  const [kind, setKind] = useState(0);
  const [text, setText] = useState("");
  const [done, setDone] = useState(false);
  const sending = useSubmit();

  async function send() {
    const ok = await sending.submit(() => eventsApi.suggestVersion(storyId, text, FIX_KINDS[kind].title));
    if (ok) {
      setDone(true);
      await onDone();
    }
  }

  if (done) {
    return (
      <PlaySheet step={steps - 1} steps={steps} onClose={onClose}>
        <PlayDone
          title="¡Anotado!"
          text="Tu versión aparece como «sin verificar». Si alguien aporta fuentes que la respaldan, ganas puntos."
          points={POINTS.version}
          onClose={onClose}
        />
      </PlaySheet>
    );
  }

  return (
    <PlaySheet step={step} steps={steps} onClose={onClose} onBack={step > 0 ? () => setStep(step - 1) : undefined}>
      {!player.handle && step === 0 && <JoinStep onJoin={(h) => { player.join(h); setStep(1); }} />}

      {step === offset && (
        <>
          <PlayQuestion kicker="Algo no cuadra" title="¿Qué es?" />
          <Tiles>
            {FIX_KINDS.map((option, i) => (
              <Tile key={option.title} icon={option.icon} title={option.title} onClick={() => { setKind(i); setStep(step + 1); }} />
            ))}
          </Tiles>
        </>
      )}

      {step === offset + 1 && (
        <>
          <PlayQuestion title={FIX_KINDS[kind].ask} hint="En una frase. Después puedes sumar una fuente." />
          <BigInput value={text} label="Tu versión" placeholder="Escribe aquí…" onChange={setText} onSubmit={() => text.trim() && void send()} />
          <BigButton disabled={!text.trim() || sending.busy} onClick={send}>Enviar</BigButton>
          <PlayError error={sending.error} />
        </>
      )}
    </PlaySheet>
  );
}

/* ════════════════════════════════════════════════════════
   Esto afecta a otra cosa (conectar)
   ════════════════════════════════════════════════════════ */

const EFFECT_TILES: { effect: LinkEffect; icon: IconName; title: string; tone?: "good" | "bad" | "warn" | "info" }[] = [
  { effect: "increases", icon: "up", title: "Lo hace más probable", tone: "warn" },
  { effect: "decreases", icon: "down", title: "Lo hace menos probable", tone: "good" },
  { effect: "accelerates", icon: "fast", title: "Lo acelera", tone: "info" },
  { effect: "aggravates", icon: "flame", title: "Lo empeora", tone: "bad" },
  { effect: "related", icon: "question", title: "Están relacionados, no sé cómo" },
];

export function ConnectPlay({
  from,
  presetTarget,
  stories,
  player,
  onClose,
  onDone,
}: PlayProps & {
  from: { id: string; title: string };
  presetTarget?: { id: string; title: string };
  stories: Story[];
}) {
  const offset = player.handle ? 0 : 1;
  const pickStep = presetTarget ? -1 : offset;
  const effectStep = presetTarget ? offset : offset + 1;
  const steps = effectStep + 2;

  const [step, setStep] = useState(0);
  const [target, setTarget] = useState(presetTarget ?? null);
  const [query, setQuery] = useState("");
  const [effect, setEffect] = useState<LinkEffect | null>(null);
  const [why, setWhy] = useState("");
  const [done, setDone] = useState(false);
  const sending = useSubmit();

  const candidates = useMemo(() => {
    const q = query.trim().toLowerCase();
    return stories
      .filter((s) => s.id !== from.id)
      .filter((s) => !q || s.title.toLowerCase().includes(q))
      .slice(0, 6);
  }, [stories, query, from.id]);

  async function send() {
    if (!target || !effect) return;
    const ok = await sending.submit(() =>
      eventsApi.proposeConnection({ fromStoryId: from.id, toStoryId: target.id, effect, description: why }),
    );
    if (ok) {
      setDone(true);
      await onDone();
    }
  }

  const pair = (
    <div className="pair">
      <span>{from.title}</span>
      <i className={`pair__line${effect ? ` pair__line--${effect}` : ""}`} aria-hidden="true" />
      <span className={target ? "" : "is-empty"}>{target?.title ?? "¿?"}</span>
    </div>
  );

  if (done) {
    return (
      <PlaySheet step={steps - 1} steps={steps} onClose={onClose}>
        {pair}
        <PlayDone
          title="¡Conexión propuesta!"
          text="Queda como hipótesis. Si un editor la aprueba, aparece en el mapa y sumas puntos."
          points={POINTS.connection}
          onClose={onClose}
        />
      </PlaySheet>
    );
  }

  return (
    <PlaySheet step={step} steps={steps} onClose={onClose} onBack={step > 0 ? () => setStep(step - 1) : undefined}>
      {!player.handle && step === 0 && <JoinStep onJoin={(h) => { player.join(h); setStep(1); }} />}

      {step === pickStep && (
        <>
          <PlayQuestion kicker="Conectar" title="¿A qué afecta?" />
          {pair}
          <BigInput value={query} label="Buscar acontecimiento" placeholder="Busca…" onChange={setQuery} onSubmit={() => undefined} />
          <Tiles>
            {candidates.map((story) => (
              <Tile
                key={story.id}
                icon="globe"
                title={story.title}
                text={story.state ? EVENT_STATE_LABEL[story.state] : undefined}
                onClick={() => { setTarget({ id: story.id, title: story.title }); setStep(step + 1); }}
              />
            ))}
          </Tiles>
        </>
      )}

      {step === effectStep && (
        <>
          <PlayQuestion kicker="Conectar" title="¿Cómo lo afecta?" />
          {pair}
          <Tiles>
            {EFFECT_TILES.map((option) => (
              <Tile
                key={option.effect}
                icon={option.icon}
                tone={option.tone}
                title={option.title}
                selected={effect === option.effect}
                onClick={() => { setEffect(option.effect); setStep(step + 1); }}
              />
            ))}
          </Tiles>
        </>
      )}

      {step === effectStep + 1 && (
        <>
          <PlayQuestion title="¿Por qué? (opcional)" hint="El dato, la ruta o la decisión que los une. Ayuda al editor a aprobarla." />
          {pair}
          <BigInput value={why} label="Por qué" placeholder="Porque…" onChange={setWhy} onSubmit={() => void send()} />
          <BigButton disabled={sending.busy} onClick={send}>{why.trim() ? "Enviar" : "Enviar sin explicar"}</BigButton>
          <PlayError error={sending.error} />
        </>
      )}
    </PlaySheet>
  );
}

/* ════════════════════════════════════════════════════════
   ¿Pasará? (tarjeta en la pestaña de pronósticos)
   ════════════════════════════════════════════════════════ */

const QUICK: { value: number; label: string }[] = [
  { value: 5, label: "Casi imposible" },
  { value: 20, label: "Poco probable" },
  { value: 50, label: "Puede ser" },
  { value: 75, label: "Probable" },
  { value: 95, label: "Casi seguro" },
];

export function ForecastCard({
  question,
  player,
  onDone,
}: {
  question: ForecastQuestion;
  player: Player;
  onDone: () => Promise<void> | void;
}) {
  const [value, setValue] = useState(Math.round((question.myForecast ?? 0.5) * 100));
  const [shown, setShown] = useState<number | null>(null);
  const [name, setName] = useState("");
  const sending = useSubmit();

  const open = question.status === "open" && Date.parse(question.closesAt) > Date.now();
  const community = question.community === null ? null : Math.round(question.community * 100);

  /* Animación: el número de la comunidad "cuenta" hasta su valor. */
  useEffect(() => {
    if (community === null || question.myForecast === null) return;
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 700);
      setShown(Math.round(community * (1 - (1 - t) ** 3)));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [community, question.myForecast]);

  const diff = community !== null && question.myForecast !== null
    ? Math.round(question.myForecast * 100) - community
    : null;

  return (
    <article className="forecast">
      <small className="forecast__kicker">¿Pasará?</small>
      <h3>{question.title}</h3>
      <p className="forecast__rule">Se decide con: {question.resolutionCriteria}</p>

      {question.myForecast !== null && community !== null ? (
        <div className="forecast__reveal">
          <div>
            <span>Tú</span>
            <strong>{Math.round(question.myForecast * 100)}%</strong>
          </div>
          <div>
            <span>Comunidad</span>
            <strong>{shown ?? community}%</strong>
          </div>
          <p>
            {diff === 0
              ? "Piensas igual que la comunidad."
              : `Estás ${Math.abs(diff ?? 0)} puntos ${diff! > 0 ? "por encima" : "por debajo"} de la comunidad. Si aciertas más que ella, subes de nivel.`}
          </p>
        </div>
      ) : (
        <p className="forecast__hidden">
          {question.forecasters} {question.forecasters === 1 ? "persona ya jugó" : "personas ya jugaron"}. Su número se revela cuando des el tuyo.
        </p>
      )}

      {question.status === "resolved" && (
        <p className="forecast__result">{question.outcome ? "Ocurrió" : "No ocurrió"}</p>
      )}

      {open && !player.handle && (
        <div className="forecast__join">
          <BigInput value={name} label="Nombre de usuario" placeholder="Elige tu nombre para jugar" onChange={setName} onSubmit={() => /^[a-z0-9_]{3,24}$/.test(name.trim().toLowerCase()) && player.join(name)} />
        </div>
      )}

      {open && player.handle && (
        <>
          <div className="quick">
            {QUICK.map((option) => (
              <button key={option.value} type="button" className={value === option.value ? "is-on" : ""} onClick={() => setValue(option.value)}>
                <b>{option.value}%</b>
                {option.label}
              </button>
            ))}
          </div>
          <div className="dial">
            <input type="range" min={1} max={99} value={value} aria-label="Probabilidad" onChange={(e) => setValue(Number(e.target.value))} />
            <output>{value}%</output>
          </div>
          <BigButton
            disabled={sending.busy}
            onClick={async () => {
              const ok = await sending.submit(() => eventsApi.forecast(question.id, value / 100, ""));
              if (ok) await onDone();
            }}
          >
            {question.myForecast === null ? "Jugar mi pronóstico" : "Cambiar mi pronóstico"}
          </BigButton>
          <PlayError error={sending.error} />
        </>
      )}
    </article>
  );
}

/* ════════════════════════════════════════════════════════
   Registrar un acontecimiento
   ════════════════════════════════════════════════════════ */

const CERTAINTY: { state: EventState; icon: IconName; title: string; text: string }[] = [
  { state: "rumor", icon: "question", title: "Se rumora", text: "Nadie lo ha confirmado" },
  { state: "threatened", icon: "flame", title: "Alguien amenaza", text: "Dijo que lo haría" },
  { state: "announced", icon: "megaphone", title: "Se anunció", text: "Es oficial, con fecha" },
  { state: "ongoing", icon: "bolt", title: "Ya está pasando", text: "Hay pruebas" },
];

const SECTOR_ICON: Record<Sector, IconName> = {
  geopolitics: "globe",
  economy: "hash",
  markets: "up",
  technology: "bolt",
  energy: "flame",
  science: "eye",
  business: "doc",
};

export interface PlacePreset {
  latitude: number;
  longitude: number;
  countryCode: string | null;
  name: string;
}

export function RegisterPlay({
  preset,
  player,
  onClose,
  onDone,
}: PlayProps & { preset?: PlacePreset }) {
  const navigate = useNavigate();
  const offset = player.handle ? 0 : 1;
  const whereStep = preset ? -1 : offset + 2;
  const certaintyStep = preset ? offset + 2 : offset + 3;
  const steps = certaintyStep + 2;

  const [step, setStep] = useState(0);
  const [url, setUrl] = useState("");
  const [noLink, setNoLink] = useState(false);
  const [preview, setPreview] = useState<LinkPreview | null>(null);
  const [title, setTitle] = useState("");
  const [query, setQuery] = useState("");
  const [country, setCountry] = useState<string | null>(preset?.countryCode ?? null);
  const [state, setState] = useState<EventState>("rumor");
  const [sectors, setSectors] = useState<Sector[]>([]);
  const [result, setResult] = useState<{ id: string; publication: string } | null>(null);
  const reading = useSubmit();
  const sending = useSubmit();

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return worldCapitals
      .filter((c) => countryName(c.countryCode).toLowerCase().includes(q))
      .slice(0, 6);
  }, [query]);

  async function send() {
    const capital = worldCapitals.find((c) => c.countryCode === country);
    const location = preset
      ? { name: preset.name, latitude: preset.latitude, longitude: preset.longitude }
      : capital
        ? { name: countryName(capital.countryCode), latitude: capital.latitude, longitude: capital.longitude }
        : null;

    const ok = await sending.submit(async () => {
      setResult(
        await eventsApi.createEvent({
          title,
          summary: preview?.description ?? "",
          sectors,
          importance: "regional",
          relevance: "monitoring",
          state,
          startedAt: preview?.publishedAt ?? new Date().toISOString(),
          location,
          countries: country ? [{ countryCode: country, role: "involved" }] : [],
          source: url && !noLink ? { url, title: preview?.title || title, publisher: preview?.siteName ?? "" } : undefined,
        }),
      );
    });

    if (ok) await onDone();
  }

  if (result) {
    return (
      <PlaySheet step={steps - 1} steps={steps} onClose={onClose}>
        <PlayDone
          title={result.publication === "proposed" ? "¡Lo registraste!" : "¡Publicado!"}
          text={
            result.publication === "proposed"
              ? "Está en revisión. Cuando un editor lo publique aparecerá en el mapa y sumarás puntos."
              : "Ya está en el mapa."
          }
          points={POINTS.event}
          pending={result.publication === "proposed"}
          onClose={() => navigate(`/evento/${result.id}`)}
        />
      </PlaySheet>
    );
  }

  return (
    <PlaySheet step={step} steps={steps} onClose={onClose} onBack={step > 0 ? () => setStep(step - 1) : undefined}>
      {!player.handle && step === 0 && <JoinStep onJoin={(h) => { player.join(h); setStep(1); }} />}

      {step === offset && (
        <>
          <PlayQuestion
            kicker={preset ? `Nuevo acontecimiento · ${preset.name}` : "Nuevo acontecimiento"}
            title="¿Qué está pasando?"
            hint={noLink ? "Cuéntalo en una frase." : "Pega el enlace de la noticia. Nosotros leemos el título."}
          />
          {noLink ? (
            <BigInput value={title} label="Qué pasa" placeholder="Por ejemplo: bloquean el puerto de…" onChange={setTitle} onSubmit={() => title.trim() && setStep(step + 2)} />
          ) : (
            <BigInput type="url" value={url} label="Enlace" placeholder="https://…" onChange={(v) => { setUrl(v); setPreview(null); }} onSubmit={() => undefined} />
          )}
          <PlayError error={reading.error ? `No pudimos leer el enlace (${reading.error}).` : null} />
          <BigButton
            disabled={noLink ? !title.trim() : !/^https?:\/\/\S+\.\S+/.test(url) || reading.busy}
            onClick={async () => {
              if (noLink) return setStep(step + 2);
              await reading.submit(async () => {
                const data = await eventsApi.preview(url);
                setPreview(data);
                setTitle(data.title);
              });
              setStep(step + 1);
            }}
          >
            {reading.busy ? "Leyendo…" : "Seguir"}
          </BigButton>
          <button type="button" className="play__textlink" onClick={() => setNoLink(!noLink)}>
            {noLink ? "Tengo un enlace" : "No tengo enlace"}
          </button>
        </>
      )}

      {step === offset + 1 && (
        <>
          <PlayQuestion title="¿Así se llama?" hint="Corrígelo si hace falta." />
          {preview && (
            <div className="link-card">
              <small>{preview.siteName}</small>
              <strong>{preview.title || "Sin título"}</strong>
            </div>
          )}
          <BigInput value={title} label="Título" placeholder="Qué pasa, en una frase" onChange={setTitle} onSubmit={() => title.trim() && setStep(step + 1)} />
          <BigButton disabled={!title.trim()} onClick={() => setStep(step + 1)}>Así está bien</BigButton>
        </>
      )}

      {step === whereStep && (
        <>
          <PlayQuestion title="¿Dónde?" />
          <Tiles>
            <Tile icon="pin" title="Señalarlo en el mapa" text="Toca el lugar exacto" onClick={() => navigate("/global?registrar=1")} />
          </Tiles>
          <BigInput value={query} label="País" placeholder="o escribe un país…" onChange={setQuery} onSubmit={() => undefined} />
          <Tiles>
            {matches.map((c) => (
              <Tile key={c.countryCode} icon="globe" title={countryName(c.countryCode)} selected={country === c.countryCode} onClick={() => { setCountry(c.countryCode); setStep(step + 1); }} />
            ))}
          </Tiles>
          <button type="button" className="play__textlink" onClick={() => { setCountry(null); setStep(step + 1); }}>
            No lo sé
          </button>
        </>
      )}

      {step === certaintyStep && (
        <>
          <PlayQuestion title="¿Qué tan seguro es?" />
          <Tiles columns={2}>
            {CERTAINTY.map((option) => (
              <Tile key={option.state} icon={option.icon} title={option.title} text={option.text} selected={state === option.state} onClick={() => { setState(option.state); setStep(step + 1); }} />
            ))}
          </Tiles>
        </>
      )}

      {step === certaintyStep + 1 && (
        <>
          <PlayQuestion title="¿De qué va?" hint="Toca uno o varios." />
          <Tiles columns={2}>
            {SECTORS.map((sector) => (
              <Tile
                key={sector}
                icon={SECTOR_ICON[sector]}
                title={sectorConfig[sector].label}
                selected={sectors.includes(sector)}
                onClick={() => setSectors(sectors.includes(sector) ? sectors.filter((s) => s !== sector) : [...sectors, sector])}
              />
            ))}
          </Tiles>
          <BigButton disabled={sending.busy} onClick={send}>
            {sending.busy ? "Enviando…" : "Registrar"}
          </BigButton>
          <PlayError error={sending.error} />
        </>
      )}
    </PlaySheet>
  );
}

/* Acceso rápido a la versión de Icon para otros módulos. */
export { Icon };
