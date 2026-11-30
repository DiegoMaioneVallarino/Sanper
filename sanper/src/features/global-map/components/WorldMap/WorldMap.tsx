import {RouteEditor} from "../../workspace/RouteEditor";
import type {TradeRoute} from "../../workspace/routes";
import { worldCapitals } from "../../data/worldCapitals";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import type {
  Sector,
  Story,
} from "../../../../shared/domain";

import { sectorConfig } from "../../../stories/config/sectors";
import { SectorIcon } from "../../../stories/components/SectorIcon/SectorIcon";

import { DotWorldMap } from "../DotWorldMap/DotWorldMap";
import {
  EventTimeline,
  timelineRange,
} from "../EventTimeline/EventTimeline";
import { StoryCard } from "./StoryCard";
import { Link, useSearchParams } from "react-router-dom";

import { usePlayer } from "../../../events/play/kit";
import {
  ConnectPlay,
  countryName,
  RegisterPlay,
  type PlacePreset,
} from "../../../events/play/plays";

import "./WorldMap.css";
import {loadWorkspace,kinds} from "../../workspace/model";
import type {Point,Kind} from "../../workspace/model";
import {MarkerEditor,ConnectionEditor} from "../../workspace/WorkspacePanel";
import "../../workspace/workspace.css";

interface WorldMapProps {
  stories: Story[];
}

type SectorFilter = "all" | Sector;

const sectors: Sector[] = [
  "geopolitics",
  "economy",
  "markets",
  "technology",
  "energy",
  "science",
  "business",
];

/* Duración de la reproducción completa de la línea de tiempo. */
const PLAYBACK_MS = 12_000;

/* Un acontecimiento "late" en el mapa durante sus primeros días. */
const FRESH_WINDOW_MS = 4 * 86_400_000;

/* Jugadas que se hacen directamente sobre el mapa. */
type MapMode =
  | null
  | { type: "connect"; from: Story }
  | { type: "pin" };

type MapPlay =
  | null
  | { type: "connect"; from: Story; to: Story }
  | { type: "register"; preset: PlacePreset };

export function WorldMap({ stories }: WorldMapProps) {
  const [params, setParams] = useSearchParams();
  const player = usePlayer();

  const [workspace,setWorkspace]=useState(loadWorkspace);
  const [tool,setTool]=useState<"explore"|"entity"|"connect"|"route">("explore");
  const [routePoints,setRoutePoints]=useState<Point[]>([]);
  const [editingRoute,setEditingRoute]=useState<TradeRoute|null>(null);
  const [routeSession,setRouteSession]=useState(0);
  function startRoute(){setTool("route");setMode(null);setDraft(null);setOrigin(null);setDestination(null);setRoutePoints([]);setEditingRoute(null);setRouteSession(n=>n+1);setWorkspace(w=>({...w,routesVisible:true}));}
  const [country,setCountry]=useState<Point|null>(null);
  const [draft,setDraft]=useState<Point|null>(null);
  const [entityId,setEntityId]=useState<string|null>(null);
  const [origin,setOrigin]=useState<string|null>(null);
  const [destination,setDestination]=useState<string|null>(null);
  const [kindFilter,setKindFilter]=useState<Kind|"all">("all");
  const [storageError,setStorageError]=useState(false);
  useEffect(()=>{try{localStorage.setItem("sanper-map-workspace-v1",JSON.stringify(workspace));setStorageError(false);}catch{setStorageError(true);}},[workspace]);
  const localMarkers=workspace.entities ? workspace.markers.filter(m=>kindFilter==="all"||m.kind===kindFilter):[];
  const entity=workspace.markers.find(m=>m.id===entityId);
  const from=workspace.markers.find(m=>m.id===origin), to=workspace.markers.find(m=>m.id===destination);
  useEffect(()=>{
    const id=params.get("entity"), code=params.get("country");
    if(id){setEntityId(id);setCountry(null);setSelectedId(null);setKindFilter("all");setWorkspace(w=>({...w,entities:true}));}
    if(code){const capital=worldCapitals.find(c=>c.countryCode===code);if(capital)setCountry({...capital,countryCode:code});setEntityId(null);}
    if(params.get("newEntity")==="1")setTool("entity");
    if(id||code||params.has("newEntity")){const next=new URLSearchParams(params);next.delete("entity");next.delete("country");next.delete("newEntity");setParams(next,{replace:true});}
  },[params,setParams]);
  const [mode, setMode] = useState<MapMode>(null);
  const [mapPlay, setMapPlay] = useState<MapPlay>(null);

  /* /global?registrar=1 (desde "Señalarlo en el mapa") entra al modo pin. */
  useEffect(() => {
    if (params.get("registrar") === "1") {
      setTool("explore");setMode({ type: "pin" });
      const next = new URLSearchParams(params);
      next.delete("registrar");
      setParams(next, { replace: true });
    }
  }, [params, setParams]);

  const [activeSector, setActiveSector] =
    useState<SectorFilter>("all");

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);

  const sectorStories = useMemo(
    () =>
      activeSector === "all"
        ? stories
        : stories.filter((story) =>
            story.sectors.includes(activeSector),
          ),
    [stories, activeSector],
  );

  /* El rango usa todas las historias para no saltar al filtrar. */
  const range = useMemo(() => timelineRange(stories), [stories]);

  const [cursor, setCursor] = useState(range.end);
  const [playing, setPlaying] = useState(false);

  /* Último valor del cursor, para arrancar la reproducción desde ahí. */
  const cursorRef = useRef(cursor);
  cursorRef.current = cursor;

  /* Si llegan historias nuevas (API), el cursor vuelve a "hoy". */
  useEffect(() => {
    setCursor(range.end);
    setPlaying(false);
  }, [range.end]);

  /* Reproducción: avanza el cursor del inicio al final. */
  useEffect(() => {
    if (!playing) return;

    let frame = 0;
    const from = cursorRef.current;
    const startedAt = performance.now();
    const step = (range.end - range.start) / PLAYBACK_MS;

    const tick = (now: number) => {
      const next = from + (now - startedAt) * step;

      if (next >= range.end) {
        setCursor(range.end);
        setPlaying(false);
        return;
      }

      setCursor(next);
      frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);

    return () => cancelAnimationFrame(frame);
  }, [playing, range]);

  const visibleStories = useMemo(
    () =>
      sectorStories.filter(
        (story) => Date.parse(story.startedAt) <= cursor,
      ),
    [sectorStories, cursor],
  );

  const freshStoryIds = useMemo(
    () =>
      new Set(
        visibleStories
          .filter(
            (story) =>
              cursor - Date.parse(story.startedAt) <= FRESH_WINDOW_MS ||
              (cursor >= range.end &&
                story.relevance === "high"),
          )
          .map((story) => story.id),
      ),
    [visibleStories, cursor, range.end],
  );

  const selectedStory =
    visibleStories.find((story) => story.id === selectedId) ?? null;

  /* Si la historia seleccionada deja de verse, se cierra la tarjeta. */
  useEffect(() => {
    if (selectedId && !selectedStory) {
      setSelectedId(null);
    }
  }, [selectedId, selectedStory]);

  function togglePlay() {
    if (playing) {
      setPlaying(false);
      return;
    }

    if (cursor >= range.end) {
      cursorRef.current = range.start;
      setCursor(range.start);
    }

    setSelectedId(null);
    setPlaying(true);
  }

  return (
    <div className="world-map">
      <div className="workspace-toolbar">
        <strong>Map Workspace <small>· Local</small></strong><Link to="/atlas" className="workspace-atlas-link">Atlas de entidades ↗</Link><Link to="/investigacion" className="workspace-atlas-link">Misiones ↗</Link>
        <button aria-pressed={tool==="explore"&&!mode} onClick={()=>{setTool("explore");setMode(null);setOrigin(null);setDestination(null);setDraft(null);}}>Explorar</button>
        <button aria-pressed={mode?.type==="pin"} onClick={()=>{setTool("explore");setMode({type:"pin"});setDraft(null);setOrigin(null);setDestination(null);}}>+ Evento</button>
        <button aria-pressed={tool==="entity"} onClick={()=>{setTool("entity");setMode(null);setDraft(null);setOrigin(null);setDestination(null);}}>+ Entidad</button>
        <button aria-pressed={tool==="connect"} onClick={()=>{setTool("connect");setMode(null);setOrigin(null);setDestination(null);setDraft(null);setWorkspace(w=>({...w,entities:true}));setKindFilter("all");}}>Conectar entidades</button>
        <button aria-pressed={tool==="route"} onClick={startRoute}>Rutas</button>
        <details><summary>Capas</summary><div className="workspace-layers">{([['events','Eventos'],['entities','Entidades locales'],['capitals','Capitales'],['links','Conexiones'],['routesVisible','Rutas comerciales']] as const).map(([key,label])=><label key={key}><input type="checkbox" checked={workspace[key]} onChange={e=>setWorkspace(w=>({...w,[key]:e.target.checked}))}/>{label}</label>)}</div></details>
        <select aria-label="Tipo de entidad" value={kindFilter} onChange={e=>setKindFilter(e.target.value as Kind|"all")}><option value="all">Todas las entidades</option>{kinds.map(k=><option key={k}>{k}</option>)}</select>
      </div>
      <div className="workspace-legend">{workspace.events&&<span>● Eventos</span>}{workspace.entities&&<span>◆ Entidades propuestas</span>}{workspace.capitals&&<span>· Capitales</span>}{workspace.links&&<span>┄ Conexiones</span>}{workspace.routesVisible&&<span>━ Rutas comerciales</span>}{storageError&&<span>No se pudo guardar localmente</span>}</div>
      {tool!=="explore"&&<div className="workspace-hint">{tool==="route"?"Pulsa el mapa para añadir puntos a la ruta":tool==="entity"?"Selecciona una ubicación en el mapa":origin?"Selecciona la entidad de destino":"Selecciona la entidad de origen"}</div>}

      <div className="world-map__filters">
        <button
          className={`world-map__filter ${
            activeSector === "all" ? "world-map__filter--active" : ""
          }`}
          type="button"
          onClick={() => setActiveSector("all")}
        >
          Todos
          <span className="world-map__filter-count">
            {stories.length}
          </span>
        </button>

        {sectors.map((sector) => {
          const count = stories.filter((story) =>
            story.sectors.includes(sector),
          ).length;

          return (
            <button
              key={sector}
              className={`world-map__filter ${
                activeSector === sector
                  ? "world-map__filter--active"
                  : ""
              }`}
              type="button"
              onClick={() => setActiveSector(sector)}
            >
              <SectorIcon sector={sector} size={13} />
              {sectorConfig[sector].label}
              <span className="world-map__filter-count">{count}</span>
            </button>
          );
        })}

        <button
          type="button"
          className="world-map__register"
          onClick={() => {
            setSelectedId(null);
            setTool("explore");setMode({ type: "pin" });
          }}
        >
          + Registrar acontecimiento
        </button>
      </div>

      {tool==="route"&&<RouteEditor key={routeSession} routes={workspace.routes} points={routePoints} markers={workspace.markers} editing={editingRoute} onStart={startRoute} onPoints={setRoutePoints} onUndo={()=>setRoutePoints(p=>p.slice(0,-1))} onCancel={()=>setTool("explore")} onEdit={r=>{setEditingRoute(r);setRoutePoints(r.points);setRouteSession(n=>n+1);}} onDelete={id=>{setWorkspace(w=>({...w,routes:w.routes.filter(r=>r.id!==id)}));if(editingRoute?.id===id)startRoute();}} onSave={r=>{setWorkspace(w=>({...w,routes:[...w.routes.filter(x=>x.id!==r.id),r]}));setTool("explore");}}/>}
      <div className="world-map__canvas">
        <DotWorldMap
          stories={workspace.events ? visibleStories : []}
          showCapitals={workspace.capitals}
          showLinks={workspace.links}
          selectedCountry={country?.countryCode}
          workspaceMarkers={localMarkers}
          workspaceLinks={workspace.connections}
          tradeRoutes={workspace.routesVisible?workspace.routes.filter(r=>tool!=="route"||r.id!==editingRoute?.id):[]}
          routeDraft={tool==="route"?routePoints:[]}
          onSelectCountry={point=>{setCountry(point);setEntityId(null);setSelectedId(null);setPlaying(false);}}
          onWorkspaceMarker={id=>{setSelectedId(null);setCountry(null);if(tool==="connect"){if(!origin)setOrigin(id);else if(origin!==id)setDestination(id);}else setEntityId(id);}}
          selectedStoryId={mode?.type === "connect" ? mode.from.id : selectedId}
          highlightedStoryId={highlightedId}
          freshStoryIds={freshStoryIds}
          onSelectStory={(id) => {
            setPlaying(false);
            setSelectedId(id);setCountry(null);setEntityId(null);
          }}
          onHighlightStory={setHighlightedId}
          pickMode={mode?.type === "connect" ? "story" : mode?.type === "pin" || tool === "entity" || tool === "route" ? "point" : null}
          pickFromId={mode?.type === "connect" ? mode.from.id : null}
          onPickStory={(id) => {
            const to = stories.find((s) => s.id === id);
            if (mode?.type === "connect" && to) {
              setMapPlay({ type: "connect", from: mode.from, to });
              setMode(null);
            }
          }}
          onPickPoint={(point) => {
            if(tool==="route" && !mode){setRoutePoints(p=>[...p,point]);return;}
            if(tool==="entity" && !mode){setDraft(point);setTool("explore");setCountry(null);setEntityId(null);setSelectedId(null);return;}
            setMapPlay({
              type: "register",
              preset: {
                ...point,
                name: point.countryCode ? countryName(point.countryCode) : "Punto en el mapa",
              },
            });
            setMode(null);
          }}
          pin={mapPlay?.type === "register" ? mapPlay.preset : draft}
        />

        {mode && (
          <div className="world-map__mode" role="status">
            <span>
              {mode.type === "connect"
                ? `Toca el acontecimiento al que afecta «${mode.from.title}»`
                : "Toca el lugar donde está pasando"}
            </span>
            <button type="button" onClick={() => setMode(null)}>
              Cancelar
            </button>
          </div>
        )}

        {workspace.events && selectedStory && !mode && !draft && tool==="explore" && (
          <div><Link to={`/evento/${encodeURIComponent(selectedStory.id)}?tab=entidades`}>Vincular entidades e impactos →</Link><StoryCard
            story={selectedStory}
            allStories={visibleStories}
            onClose={() => setSelectedId(null)}
            onSelectStory={setSelectedId}
            onConnect={() => {
              setMode({ type: "connect", from: selectedStory });
              setSelectedId(null);
            }}
            onRegisterNear={() => {
              if (!selectedStory.location) return;
              setMapPlay({
                type: "register",
                preset: {
                  latitude: selectedStory.location.latitude,
                  longitude: selectedStory.location.longitude,
                  countryCode: selectedStory.countries.find((c) => c.role === "involved")?.countryCode ?? null,
                  name: selectedStory.location.name,
                },
              });
              setSelectedId(null);
            }}
          /></div>
        )}
      </div>

      {country && <section className="workspace-context"><button onClick={()=>setCountry(null)}>Cerrar ×</button><strong>{country.countryCode ? countryName(country.countryCode) : "Ubicación"}</strong><small>{visibleStories.filter(s=>s.countries.some(c=>c.countryCode.toUpperCase()===country.countryCode)).length} acontecimientos visibles · {workspace.markers.filter(m=>m.countryCode===country.countryCode).length} entidades locales</small>{country.countryCode&&<Link to={`/atlas?id=country:${country.countryCode}`}>Abrir ficha del territorio</Link>}{country.countryCode&&<Link to={`/investigacion?country=${country.countryCode}`}>Misiones del territorio</Link>}<button onClick={()=>{setDraft(country);setCountry(null);}}>+ Entidad aquí</button><button onClick={()=>{setMapPlay({type:"register",preset:{...country,name:country.countryCode?countryName(country.countryCode):"Ubicación"}});setCountry(null);}}>+ Evento aquí</button>{visibleStories.filter(s=>s.countries.some(c=>c.countryCode.toUpperCase()===country.countryCode)).map(s=><button key={s.id} onClick={()=>{setSelectedId(s.id);setCountry(null);setWorkspace(w=>({...w,events:true}));}}>{s.title}</button>)}</section>}
      {entity && <section className="workspace-context"><button onClick={()=>setEntityId(null)}>Cerrar ×</button><strong>{entity.name}</strong><small>{entity.kind} · Propuesta local sin verificar</small><Link to={`/atlas?id=${encodeURIComponent(entity.id)}`}>Abrir ficha en Atlas</Link><a href={entity.source} target="_blank" rel="noreferrer">Consultar fuente</a><button onClick={()=>{setTool("connect");setOrigin(entity.id);setDestination(null);setEntityId(null);}}>Conectar desde aquí</button>{workspace.connections.filter(c=>c.from===entity.id||c.to===entity.id).map(c=><small key={c.id}>{workspace.markers.find(m=>m.id===c.from)?.name} → {c.label} → {workspace.markers.find(m=>m.id===c.to)?.name}</small>)}</section>}
      {draft && <MarkerEditor key={`${draft.latitude}:${draft.longitude}`} point={draft} onCancel={()=>setDraft(null)} onSave={m=>{setWorkspace(w=>({...w,entities:true,markers:[...w.markers,m]}));setKindFilter("all");setDraft(null);setEntityId(m.id);}}/>}
      {from&&to&&<ConnectionEditor key={`${from.id}:${to.id}`} from={from} to={to} onCancel={()=>{setOrigin(null);setDestination(null);setTool("explore");}} onSave={c=>{setWorkspace(w=>({...w,links:true,connections:[...w.connections,c]}));setOrigin(null);setDestination(null);setTool("explore");setEntityId(c.from);}}/>}
      <EventTimeline
        stories={sectorStories}
        range={range}
        cursor={cursor}
        playing={playing}
        selectedStoryId={selectedId}
        highlightedStoryId={highlightedId}
        onCursorChange={(time) => {
          setPlaying(false);
          setCursor(time);
        }}
        onTogglePlay={togglePlay}
        onSelectStory={(id) => {
          setPlaying(false);
          setSelectedId(id);
        }}
        onHighlightStory={setHighlightedId}
      />

      {mapPlay?.type === "connect" && (
        <ConnectPlay
          from={{ id: mapPlay.from.id, title: mapPlay.from.title }}
          presetTarget={{ id: mapPlay.to.id, title: mapPlay.to.title }}
          stories={stories}
          player={player}
          onClose={() => setMapPlay(null)}
          onDone={() => player.refresh()}
        />
      )}

      {mapPlay?.type === "register" && (
        <RegisterPlay
          preset={mapPlay.preset}
          player={player}
          onClose={() => setMapPlay(null)}
          onDone={() => player.refresh()}
        />
      )}
    </div>
  );
}
