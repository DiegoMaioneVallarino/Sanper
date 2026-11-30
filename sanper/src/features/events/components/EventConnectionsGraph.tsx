import { useNavigate } from "react-router-dom";

import {
  LINK_EFFECT_VERB,
  LINK_KIND_LABEL,
  type LinkEffect,
  type StoryDetail,
} from "../../../shared/domain";

const W = 760;
const NODE_W = 216;
const NODE_H = 64;
const ROW = 84;
const COL = { in: 16, center: (W - NODE_W) / 2, out: W - NODE_W - 16 };

/* Corta un título en 2 líneas de ~30 caracteres. */
function lines(title: string, max = 30): [string, string?] {
  if (title.length <= max) return [title];

  const cut = title.lastIndexOf(" ", max);
  const first = title.slice(0, cut > 10 ? cut : max);
  let second = title.slice(first.length).trim();

  if (second.length > max) second = `${second.slice(0, max - 1)}…`;

  return [first, second];
}

/* La relación se lee en la caja del otro acontecimiento. */
const OUT_PHRASE: Record<LinkEffect, string> = {
  increases: "Este lo hace más probable",
  decreases: "Este lo hace menos probable",
  accelerates: "Este lo acelera",
  aggravates: "Este lo agrava",
  related: "Relacionado",
};

const IN_PHRASE: Record<LinkEffect, string> = {
  increases: "Hace más probable este",
  decreases: "Hace menos probable este",
  accelerates: "Acelera este",
  aggravates: "Agrava este",
  related: "Relacionado",
};

export function EventConnectionsGraph({
  detail,
  onPropose,
}: {
  detail: StoryDetail;
  onPropose: () => void;
}) {
  const navigate = useNavigate();

  const approved = detail.links.filter((link) => link.status === "approved");
  const pending = detail.links.filter((link) => link.status === "proposed");

  const incoming = approved.filter((link) => link.direction === "in");
  const outgoing = approved.filter((link) => link.direction === "out");

  const rows = Math.max(incoming.length, outgoing.length, 1);
  const height = rows * ROW + 24;
  const centerY = height / 2 - NODE_H / 2;
  const yOf = (i: number, n: number) =>
    height / 2 - (n * ROW) / 2 + i * ROW + (ROW - NODE_H) / 2;

  const node = (
    key: string,
    x: number,
    y: number,
    title: string,
    subtitle: string,
    onClick?: () => void,
    main = false,
  ) => {
    const [a, b] = lines(title);

    return (
      <g
        key={key}
        className={`ev-node${main ? " ev-node--main" : ""}`}
        transform={`translate(${x} ${y})`}
        onClick={onClick}
        role={onClick ? "link" : undefined}
        tabIndex={onClick ? 0 : undefined}
        onKeyDown={(event) => {
          if (onClick && (event.key === "Enter" || event.key === " ")) onClick();
        }}
      >
        <rect width={NODE_W} height={NODE_H} rx="8" />
        <text x="14" y={b ? 22 : 28} className="ev-node__title">{a}</text>
        {b && <text x="14" y="38" className="ev-node__title">{b}</text>}
        <text x="14" y={NODE_H - 10} className="ev-node__sub">{subtitle}</text>
      </g>
    );
  };

  const edge = (link: (typeof approved)[number], y: number, incomingEdge: boolean) => {
    const x1 = incomingEdge ? COL.in + NODE_W : COL.center + NODE_W;
    const x2 = incomingEdge ? COL.center : COL.out;
    const y1 = incomingEdge ? y + NODE_H / 2 : centerY + NODE_H / 2;
    const y2 = incomingEdge ? centerY + NODE_H / 2 : y + NODE_H / 2;
    const mx = (x1 + x2) / 2;

    return (
      <g key={`e-${link.id}`} className={`ev-edge ev-edge--${link.kind}`}>
        <path
          d={`M${x1} ${y1} C${mx} ${y1} ${mx} ${y2} ${x2 - 6} ${y2}`}
          markerEnd={`url(#ev-arrow-${link.kind})`}
        />
      </g>
    );
  };

  return (
    <div className="ev-graph">
      {approved.length === 0 ? (
        <p className="ev-muted">
          Este acontecimiento todavía no está conectado con otros.
        </p>
      ) : (
        <svg
          viewBox={`0 0 ${W} ${height}`}
          role="img"
          aria-label={`Conexiones de ${detail.story.title}`}
        >
          <defs>
            {(["implication", "mechanism", "precursor"] as const).map((kind) => (
              <marker
                key={kind}
                id={`ev-arrow-${kind}`}
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="7"
                markerHeight="7"
                orient="auto-start-reverse"
              >
                <path d="M0 0L10 5L0 10z" className={`ev-arrow--${kind}`} />
              </marker>
            ))}
          </defs>

          {incoming.map((link, i) => edge(link, yOf(i, incoming.length), true))}
          {outgoing.map((link, i) => edge(link, yOf(i, outgoing.length), false))}

          {incoming.map((link, i) =>
            node(
              link.id,
              COL.in,
              yOf(i, incoming.length),
              link.otherTitle,
              IN_PHRASE[link.effect],
              () => navigate(`/evento/${link.otherStoryId}`),
            ),
          )}

          {node(
            "center",
            COL.center,
            centerY,
            detail.story.title,
            "Este acontecimiento",
            undefined,
            true,
          )}

          {outgoing.map((link, i) =>
            node(
              link.id,
              COL.out,
              yOf(i, outgoing.length),
              link.otherTitle,
              OUT_PHRASE[link.effect],
              () => navigate(`/evento/${link.otherStoryId}`),
            ),
          )}
        </svg>
      )}

      <ul className="ev-legend">
        {(["implication", "mechanism", "precursor"] as const).map((kind) => (
          <li key={kind} className={`ev-legend--${kind}`}>
            {LINK_KIND_LABEL[kind]}
          </li>
        ))}
      </ul>

      {pending.length > 0 && (
        <div className="ev-pending">
          <h3>Propuestas en revisión</h3>
          <ul>
            {pending.map((link) => (
              <li key={link.id}>
                {link.direction === "out" ? "Este acontecimiento" : link.otherTitle}{" "}
                <em>{LINK_EFFECT_VERB[link.effect]}</em>{" "}
                {link.direction === "out" ? link.otherTitle : "este acontecimiento"}
                {link.proposedBy && <small> · @{link.proposedBy}</small>}
                {link.description && <p>{link.description}</p>}
              </li>
            ))}
          </ul>
        </div>
      )}

      <button type="button" className="ev-button" onClick={onPropose}>
        Proponer una conexión
      </button>
    </div>
  );
}
