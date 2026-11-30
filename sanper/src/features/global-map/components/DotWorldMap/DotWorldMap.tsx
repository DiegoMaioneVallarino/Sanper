import type {TradeRoute} from "../../workspace/routes";
import type {Point} from "../../workspace/model";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import type { LinkKind, Story } from "../../../../shared/domain";

import { worldCapitals } from "../../data/worldCapitals";

import {
  cellToCoordinates,
  coordinatesToCell,
  loadLandGrid,
  type LandGrid,
} from "../../utils/landGrid";

import "./DotWorldMap.css";

/* Columnas de la cuadrícula: más = cuadros más pequeños. */
const GRID_COLUMNS = 190;

/* Tamaño del cuadro dentro de su celda. */
const SQUARE_RATIO = 0.72;

const COLORS = {
  land: "rgba(150, 190, 168, 0.20)",
  landHover: "rgba(190, 225, 205, 0.55)",
  capital: "rgba(242, 213, 138, 0.55)",
  involved: "rgba(229, 72, 77, 0.92)",
  affected: "rgba(233, 154, 24, 0.78)",
  tint: {
    high: "rgba(229, 72, 77, 0.26)",
    medium: "rgba(233, 154, 24, 0.22)",
    monitoring: "rgba(160, 175, 168, 0.26)",
  },
};

const RELEVANCE_LABEL: Record<Story["relevance"], string> = {
  high: "Alta relevancia",
  medium: "Relevancia media",
  monitoring: "Seguimiento",
};

const countryNames = new Intl.DisplayNames(["es"], {
  type: "region",
});

function countryName(code: string): string {
  try {
    return countryNames.of(code.toUpperCase()) ?? code.toUpperCase();
  } catch {
    return code.toUpperCase();
  }
}

interface Layout {
  cell: number;
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
}

interface HoverState {
  code: string | null;
  x: number;
  y: number;
}

export interface DotWorldMapProps {
  stories: Story[];
  selectedStoryId: string | null;
  highlightedStoryId: string | null;
  /* Historias que acaban de aparecer en la línea de tiempo: laten. */
  freshStoryIds: Set<string>;
  onSelectStory: (storyId: string | null) => void;
  onHighlightStory: (storyId: string | null) => void;
  /*
   * Modo juego: "story" = tocar un acontecimiento lo elige;
   * "point" = tocar tierra suelta un pin.
   */
  pickMode?: "story" | "point" | null;
  /* Acontecimiento del que sale la línea en el modo "story". */
  pickFromId?: string | null;
  onPickStory?: (storyId: string) => void;
  onPickPoint?: (point: {
    latitude: number;
    longitude: number;
    countryCode: string | null;
  }) => void;
  showCapitals?: boolean;
  showLinks?: boolean;
  selectedCountry?: string | null;
  onSelectCountry?: (point: {latitude: number; longitude: number; countryCode: string | null}) => void;
  workspaceMarkers?: {id: string; name: string; latitude: number; longitude: number}[];
  workspaceLinks?: {id: string; from: string; to: string; label?:string; direction?:"directed"|"mutual"}[];
  onWorkspaceMarker?: (id: string) => void;
  tradeRoutes?: TradeRoute[];
  routeDraft?: Point[];
  pin?: { latitude: number; longitude: number } | null;
}

export function DotWorldMap({
  stories,
  selectedStoryId,
  highlightedStoryId,
  freshStoryIds,
  onSelectStory,
  onHighlightStory,
  pickMode = null,
  pickFromId = null,
  onPickStory,
  onPickPoint,
  showCapitals = true, showLinks = true, selectedCountry = null, onSelectCountry,
  workspaceMarkers = [], workspaceLinks = [], onWorkspaceMarker, tradeRoutes=[], routeDraft=[],
  pin = null,
}: DotWorldMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [grid, setGrid] = useState<LandGrid | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [hover, setHover] = useState<HoverState | null>(null);

  /* 1. Cargar la cuadrícula (una vez por sesión). */
  useEffect(() => {
    let active = true;

    loadLandGrid(GRID_COLUMNS)
      .then((loaded) => {
        if (active) setGrid(loaded);
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(
            cause instanceof Error
              ? cause.message
              : "No se pudo cargar el mapa.",
          );
        }
      });

    return () => {
      active = false;
    };
  }, []);

  /* 2. Seguir el tamaño del contenedor. */
  useEffect(() => {
    const container = containerRef.current;

    if (!container) return;

    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize({ width, height });
    });

    observer.observe(container);

    return () => observer.disconnect();
  }, []);

  /* 3. Geometría: cuadros siempre cuadrados, mapa centrado. */
  const layout = useMemo<Layout | null>(() => {
    if (!grid || size.width === 0 || size.height === 0) {
      return null;
    }

    const cell = Math.min(
      size.width / grid.cols,
      size.height / grid.visibleRows,
    );

    return {
      cell,
      offsetX: (size.width - cell * grid.cols) / 2,
      offsetY: (size.height - cell * grid.visibleRows) / 2,
      width: size.width,
      height: size.height,
    };
  }, [grid, size]);

  /* Índice de país por código y viceversa. */
  const codeIndex = useMemo(() => {
    const map = new Map<string, number>();
    grid?.codes.forEach((code, i) => map.set(code, i + 1));
    return map;
  }, [grid]);

  const focusStory = useMemo(
    () =>
      stories.find((story) => story.id === selectedStoryId) ??
      stories.find((story) => story.id === highlightedStoryId) ??
      null,
    [stories, selectedStoryId, highlightedStoryId],
  );

  /*
   * Color por país:
   * - historia enfocada: involucrados en rojo, afectados en ámbar;
   * - resto de historias visibles: tinte suave por relevancia.
   */
  const countryColors = useMemo(() => {
    const colors = new Map<number, string>();

    const rank = { high: 0, medium: 1, monitoring: 2 } as const;

    const ordered = [...stories].sort(
      (a, b) => rank[b.relevance] - rank[a.relevance],
    );

    for (const story of ordered) {
      for (const { countryCode, role } of story.countries) {
        if (role !== "involved") continue;

        const index = codeIndex.get(countryCode.toLowerCase());

        if (index) colors.set(index, COLORS.tint[story.relevance]);
      }
    }

    if (focusStory) {
      for (const { countryCode, role } of focusStory.countries) {
        const index = codeIndex.get(countryCode.toLowerCase());

        if (!index) continue;

        colors.set(
          index,
          role === "involved" ? COLORS.involved : COLORS.affected,
        );
      }
    }

    return colors;
  }, [stories, focusStory, codeIndex]);

  const capitalCells = useMemo(() => {
    const cells = new Set<number>();

    if (!grid) return cells;

    for (const capital of worldCapitals) {
      const { col, row } = coordinatesToCell(
        grid,
        capital.latitude,
        capital.longitude,
      );

      cells.add(row * grid.cols + col);
    }

    return cells;
  }, [grid]);

  const hoveredIndex = hover?.code
    ? codeIndex.get(hover.code) ?? null
    : null;

  /* 4. Dibujar. */
  useEffect(() => {
    const canvas = canvasRef.current;

    if (!canvas || !grid || !layout) return;

    const ratio = window.devicePixelRatio || 1;

    canvas.width = Math.round(layout.width * ratio);
    canvas.height = Math.round(layout.height * ratio);
    canvas.style.width = `${layout.width}px`;
    canvas.style.height = `${layout.height}px`;

    const context = canvas.getContext("2d");

    if (!context) return;

    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, layout.width, layout.height);

    const square = layout.cell * SQUARE_RATIO;
    const inset = (layout.cell - square) / 2;

    for (let row = 0; row < grid.visibleRows; row++) {
      for (let col = 0; col < grid.cols; col++) {
        const position = row * grid.cols + col;
        const value = grid.cells[position];

        if (value < 0) continue;

        let fill = COLORS.land;

        if (value > 0 && grid.codes[value - 1].toUpperCase() === selectedCountry) {
          fill = "rgba(86, 190, 180, .85)";
        } else if (value > 0 && countryColors.has(value)) {
          fill = countryColors.get(value) as string;
        } else if (value > 0 && value === hoveredIndex) {
          fill = COLORS.landHover;
        } else if (showCapitals && capitalCells.has(position)) {
          fill = COLORS.capital;
        }

        context.fillStyle = fill;
        context.fillRect(
          layout.offsetX + col * layout.cell + inset,
          layout.offsetY + row * layout.cell + inset,
          square,
          square,
        );
      }
    }
  }, [grid, layout, countryColors, capitalCells, hoveredIndex, selectedCountry, showCapitals]);

  /* Posición en píxeles de cada acontecimiento. */
  const markers = useMemo(() => {
    if (!grid || !layout) return [];

    return stories
      .filter((story) => story.location)
      .map((story) => {
        const location = story.location as NonNullable<Story["location"]>;
        const { col, row } = coordinatesToCell(
          grid,
          location.latitude,
          location.longitude,
        );

        return {
          story,
          x: layout.offsetX + (col + 0.5) * layout.cell,
          y: layout.offsetY + (row + 0.5) * layout.cell,
        };
      });
  }, [stories, grid, layout]);

  const markerSize = layout ? Math.max(layout.cell * 2.2, 11) : 11;

  /*
   * Vínculos del acontecimiento enfocado: salientes (A → B) y
   * entrantes (B → A), sólo entre acontecimientos visibles.
   */
  const linkLines = useMemo(() => {
    if (!focusStory) return [];

    const position = new Map(
      markers.map((marker) => [marker.story.id, marker]),
    );

    const lines: {
      id: string;
      kind: LinkKind;
      from: { x: number; y: number };
      to: { x: number; y: number };
      incoming: boolean;
    }[] = [];

    const source = position.get(focusStory.id);

    for (const link of focusStory.links ?? []) {
      const target = position.get(link.toStoryId);

      if (source && target) {
        lines.push({ id: link.id, kind: link.kind, from: source, to: target, incoming: false });
      }
    }

    for (const story of stories) {
      for (const link of story.links ?? []) {
        if (link.toStoryId !== focusStory.id) continue;

        const origin = position.get(story.id);

        if (origin && source) {
          lines.push({ id: link.id, kind: link.kind, from: origin, to: source, incoming: true });
        }
      }
    }

    return lines;
  }, [focusStory, markers, stories, markerSize]);

  function cellAt(clientX: number, clientY: number) {
    const canvas = canvasRef.current;

    if (!canvas || !grid || !layout) return null;

    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;

    const col = Math.floor((x - layout.offsetX) / layout.cell);
    const row = Math.floor((y - layout.offsetY) / layout.cell);

    if (
      col < 0 ||
      row < 0 ||
      col >= grid.cols ||
      row >= grid.visibleRows
    ) {
      return { x, y, code: null, col, row, land: false };
    }

    const value = grid.cells[row * grid.cols + col];

    return {
      x,
      y,
      code: value > 0 ? grid.codes[value - 1] : null,
      col,
      row,
      land: value >= 0,
    };
  }

  function storiesForCountry(code: string) {
    return stories.filter((story) =>
      story.countries.some(
        (country) => country.countryCode.toLowerCase() === code,
      ),
    );
  }

  const hoverStories = hover?.code ? storiesForCountry(hover.code) : [];


  return (
    <div className="dot-map" ref={containerRef}>
      <canvas
        ref={canvasRef}
        className="dot-map__canvas"
        onMouseMove={(event) =>
          setHover(cellAt(event.clientX, event.clientY))
        }
        onMouseLeave={() => setHover(null)}
        style={pickMode === "point" ? { cursor: "copy" } : undefined}
        onClick={(event) => {
          const target = cellAt(event.clientX, event.clientY);

          if (pickMode === "point") {
            if (target && grid && target.col >= 0 && target.col < grid.cols && target.row >= 0 && target.row < grid.visibleRows) {
              onPickPoint?.(cellToCoordinates(grid, target.col, target.row));
            }
            return;
          }

          if (pickMode === "story") return;

          if (target?.code && grid && onSelectCountry) {
            onSelectCountry(cellToCoordinates(grid, target.col, target.row));
            return;
          }
          const related = target?.code
            ? storiesForCountry(target.code)
            : [];

          onSelectStory(related[0]?.id ?? null);
        }}
      />

      {!grid && !error && (
        <p className="dot-map__status">Cargando mapa…</p>
      )}

      {error && <p className="dot-map__status">{error}</p>}

      {showLinks && linkLines.length > 0 && layout && (
        <svg
          className="dot-map__links"
          width={layout.width}
          height={layout.height}
          aria-hidden="true"
        >
          <defs>
            {(["implication", "mechanism", "precursor"] as const).map((kind) => (
              <marker
                key={kind}
                id={`dot-map-arrow-${kind}`}
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="7"
                markerHeight="7"
                orient="auto-start-reverse"
              >
                <path d="M0 0L10 5L0 10z" className={`dot-map__arrow--${kind}`} />
              </marker>
            ))}
          </defs>

          {linkLines.map((line) => {
            /* Curva suave: el punto de control se aparta de la recta. */
            const mx = (line.from.x + line.to.x) / 2;
            const my = (line.from.y + line.to.y) / 2;
            const dx = line.to.x - line.from.x;
            const dy = line.to.y - line.from.y;
            const bend = 0.18;
            const cx = mx - dy * bend;
            const cy = my + dx * bend;

            /* La flecha termina antes del marcador para no taparlo. */
            const length = Math.hypot(line.to.x - cx, line.to.y - cy) || 1;
            const gap = markerSize * 0.9;
            const ex = line.to.x - ((line.to.x - cx) / length) * gap;
            const ey = line.to.y - ((line.to.y - cy) / length) * gap;

            return (
              <path
                key={`${line.id}-${line.incoming ? "in" : "out"}`}
                className={`dot-map__link dot-map__link--${line.kind}${
                  line.incoming ? " dot-map__link--incoming" : ""
                }`}
                d={`M${line.from.x} ${line.from.y} Q${cx} ${cy} ${ex} ${ey}`}
                markerEnd={`url(#dot-map-arrow-${line.kind})`}
              />
            );
          })}
        </svg>
      )}

      {pin && grid && layout && (() => {
        const { col, row } = coordinatesToCell(grid, pin.latitude, pin.longitude);
        return (
          <span
            className="dot-map__pin"
            style={{
              left: layout.offsetX + (col + 0.5) * layout.cell,
              top: layout.offsetY + (row + 0.5) * layout.cell,
            }}
            aria-hidden="true"
          />
        );
      })()}

      {grid && layout && (() => {
        const project = (m: {id:string;name:string;latitude:number;longitude:number}) => {
          const {col,row} = coordinatesToCell(grid,m.latitude,m.longitude);
          return {...m,x:layout.offsetX+(col+.5)*layout.cell,y:layout.offsetY+(row+.5)*layout.cell};
        };
        const visible = (m: {y:number}) => m.y >= layout.offsetY && m.y < layout.offsetY + grid.visibleRows*layout.cell;
        const points = workspaceMarkers.map(project).filter(visible);
        const endpoints = [...points,...worldCapitals.map(c=>project({...c,id:`country:${c.countryCode}`,name:c.city})).filter(visible)];
        return <>
          <svg className="dot-map__links" width={layout.width} height={layout.height} aria-hidden="true">
            {[...tradeRoutes.map(r=>({...r,draft:false})),{id:"draft",name:"Borrador",points:routeDraft,status:"desconocida",chokepoints:[],draft:true}].map(r=>{const ps=r.points.map((p,i)=>project({...p,id:String(i),name:r.name}));const color=r.draft?"#fff":r.status==="interrumpida"?"#ef7777":r.status==="restringida"?"#eab66b":"#72b8ff";return <g key={r.id}><title>{r.name}</title>{ps.slice(1).map((b,i)=>{const a=ps[i];return visible(a)&&visible(b)&&Math.abs(r.points[i].longitude-r.points[i+1].longitude)<=180?<line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={color} strokeWidth="2.5" strokeDasharray={r.draft?"4 3":undefined}/>:null;})}{ps.map((p,i)=>visible(p)?<circle key={i} cx={p.x} cy={p.y} r={r.chokepoints.includes(i)?5:2.5} fill={r.chokepoints.includes(i)?"#ffb65e":color}/>:null)}</g>;})}
          </svg>
          {showLinks && <svg className="dot-map__links" width={layout.width} height={layout.height} aria-hidden="true">
            <defs><marker id="workspace-arrow" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto-start-reverse"><path d="M0 0 L6 3 L0 6 Z" fill="#69d7ca"/></marker></defs>
            {workspaceLinks.map(l => {const a=endpoints.find(p=>p.id===l.from), b=endpoints.find(p=>p.id===l.to); return a && b ? <g key={l.id}><title>{l.label}</title><line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#69d7ca" strokeDasharray="5 3" markerEnd="url(#workspace-arrow)" markerStart={l.direction==="mutual"?"url(#workspace-arrow)":undefined}/></g> : null;})}
          </svg>}
          {points.map(m=><button key={m.id} type="button" className="workspace-marker" style={{left:m.x,top:m.y,pointerEvents:pickMode ? "none" : undefined}} title={m.name} aria-label={m.name} onClick={()=>onWorkspaceMarker?.(m.id)}/>)}
        </>;
      })()}
      {markers.map(({ story, x, y }) => {
        const isSelected = story.id === selectedStoryId;
        const isHighlighted = story.id === highlightedStoryId;
        const isFresh = freshStoryIds.has(story.id);

        return (
          <button
            key={story.id}
            type="button"
            className={[
              "dot-map__marker",
              `dot-map__marker--${story.relevance}`,
              `dot-map__marker--state-${story.state ?? "announced"}`,
              isFresh ? "dot-map__marker--fresh" : "",
              isSelected ? "dot-map__marker--selected" : "",
              isHighlighted ? "dot-map__marker--highlighted" : "",
              pickMode === "story" && story.id !== pickFromId ? "dot-map__marker--pickable" : "",
              pickMode === "story" && story.id === pickFromId ? "dot-map__marker--origin" : "",
            ].join(" ")}
            style={{
              pointerEvents: pickMode === "point" ? "none" : undefined,
              left: x,
              top: y,
              width: markerSize,
              height: markerSize,
            }}
            aria-label={`${story.title}, ${story.location?.name ?? ""}`}
            aria-pressed={isSelected}
            onMouseEnter={() => onHighlightStory(story.id)}
            onMouseLeave={() => onHighlightStory(null)}
            onFocus={() => onHighlightStory(story.id)}
            onBlur={() => onHighlightStory(null)}
            onClick={() => {
              if (pickMode === "story") {
                if (story.id !== pickFromId) onPickStory?.(story.id);
                return;
              }
              onSelectStory(isSelected ? null : story.id);
            }}
          >
            <span className="dot-map__marker-ring" />

            {isHighlighted && !isSelected && (
              <span className="dot-map__tooltip" role="tooltip">
                <small>
                  {RELEVANCE_LABEL[story.relevance]} ·{" "}
                  {story.location?.name}
                </small>
                <strong>{story.title}</strong>
              </span>
            )}
          </button>
        );
      })}

      {hover?.code && !highlightedStoryId && (
        <div
          className="dot-map__country"
          style={{ left: hover.x, top: hover.y }}
        >
          <strong>{countryName(hover.code)}</strong>
          <span>
            {hoverStories.length === 0
              ? "Sin acontecimientos"
              : hoverStories.length === 1
                ? "1 acontecimiento"
                : `${hoverStories.length} acontecimientos`}
          </span>
        </div>
      )}
    </div>
  );
}
