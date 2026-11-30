import {
  useCallback,
  useEffect,
  useState,
  type ReactNode,
} from "react";

import type { PlayerStats } from "../../../shared/engine/player";

import { apiRequest, getUserHandle, setUserHandle } from "../../../app/api";

import { Icon, type IconName } from "./icons";

import "./play.css";

/* ── Pantalla de jugada: una pregunta a la vez ───────────── */

export function PlaySheet({
  step,
  steps,
  onBack,
  onClose,
  children,
}: {
  step: number;
  steps: number;
  onBack?: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="play" role="dialog" aria-modal="true">
      <div className="play__panel">
        <header className="play__top">
          {onBack ? (
            <button type="button" className="play__icon" onClick={onBack} aria-label="Atrás">
              <Icon name="back" />
            </button>
          ) : (
            <span />
          )}

          <ol className="play__dots" aria-label={`Paso ${step + 1} de ${steps}`}>
            {Array.from({ length: steps }, (_, i) => (
              <li key={i} className={i <= step ? "is-on" : ""} />
            ))}
          </ol>

          <button type="button" className="play__icon" onClick={onClose} aria-label="Cerrar">
            <Icon name="x" />
          </button>
        </header>

        <div className="play__body" key={step}>
          {children}
        </div>
      </div>
    </div>
  );
}

export function PlayQuestion({
  kicker,
  title,
  hint,
}: {
  kicker?: string;
  title: string;
  hint?: string;
}) {
  return (
    <div className="play__q">
      {kicker && <small>{kicker}</small>}
      <h2>{title}</h2>
      {hint && <p>{hint}</p>}
    </div>
  );
}

/* ── Mosaicos grandes para tocar ─────────────────────────── */

export function Tile({
  icon,
  title,
  text,
  tone,
  selected,
  onClick,
}: {
  icon?: IconName;
  title: string;
  text?: string;
  tone?: "good" | "bad" | "warn" | "info";
  selected?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`tile${tone ? ` tile--${tone}` : ""}${selected ? " is-selected" : ""}`}
      aria-pressed={selected}
      onClick={onClick}
    >
      {icon && (
        <span className="tile__icon">
          <Icon name={icon} />
        </span>
      )}
      <span className="tile__text">
        <strong>{title}</strong>
        {text && <span>{text}</span>}
      </span>
    </button>
  );
}

export function Tiles({
  children,
  columns = 1,
}: {
  children: ReactNode;
  columns?: 1 | 2;
}) {
  return <div className={`tiles tiles--${columns}`}>{children}</div>;
}

export function BigButton({
  children,
  disabled,
  onClick,
  ghost,
}: {
  children: ReactNode;
  disabled?: boolean;
  onClick: () => void;
  ghost?: boolean;
}) {
  return (
    <button
      type="button"
      className={`big-button${ghost ? " big-button--ghost" : ""}`}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

/* Un solo campo, grande. Enter = continuar. */
export function BigInput({
  value,
  placeholder,
  type = "text",
  label,
  onChange,
  onSubmit,
}: {
  value: string;
  placeholder: string;
  type?: "text" | "url";
  label: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
}) {
  return (
    <input
      className="big-input"
      autoFocus
      type={type}
      value={value}
      aria-label={label}
      placeholder={placeholder}
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          onSubmit();
        }
      }}
    />
  );
}

export function PlayError({ error }: { error: string | null }) {
  return error ? <p className="play__error" role="alert">{error}</p> : null;
}

/* ── Jugador: nombre, puntos y nivel ─────────────────────── */

export interface PlayerState extends PlayerStats {
  handle: string;
}

export function usePlayer() {
  const [handle, setHandle] = useState(getUserHandle());
  const [stats, setStats] = useState<PlayerState | null>(null);

  const refresh = useCallback(async () => {
    if (!getUserHandle()) {
      setStats(null);
      return;
    }

    try {
      setStats(await apiRequest<PlayerState>("/api/me"));
    } catch {
      setStats(null);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh, handle]);

  return {
    handle,
    stats,
    refresh,
    join(name: string) {
      const clean = name.trim().toLowerCase();
      setUserHandle(clean);
      setHandle(clean);
    },
  };
}

export function PlayerChip({ stats }: { stats: PlayerState | null }) {
  if (!stats) return null;

  const span = stats.nextLevelAt - stats.levelStart;
  const progress = span > 0 ? (stats.points - stats.levelStart) / span : 0;

  return (
    <div className="player-chip" title={`${stats.points} puntos · ${stats.pendingPoints} por ganar`}>
      <span className="player-chip__level">Nv {stats.level}</span>
      <span className="player-chip__name">@{stats.handle}</span>
      <span className="player-chip__bar" aria-hidden="true">
        <i style={{ width: `${Math.round(progress * 100)}%` }} />
      </span>
      <span className="player-chip__pts">{stats.points} pts</span>
    </div>
  );
}

/* Primer paso si aún no tiene nombre. */
export function JoinStep({ onJoin }: { onJoin: (handle: string) => void }) {
  const [value, setValue] = useState("");
  const clean = value.trim().toLowerCase();
  const valid = /^[a-z0-9_]{3,24}$/.test(clean);

  return (
    <>
      <PlayQuestion
        kicker="Antes de empezar"
        title="¿Cómo te llamamos?"
        hint="Tu nombre aparece junto a lo que aportes y en la tabla de puntos."
      />
      <BigInput
        value={value}
        label="Nombre de usuario"
        placeholder="tu_nombre"
        onChange={setValue}
        onSubmit={() => valid && onJoin(clean)}
      />
      <p className="play__small">3 a 24 letras, números o guion bajo.</p>
      <BigButton disabled={!valid} onClick={() => onJoin(clean)}>
        Jugar
      </BigButton>
    </>
  );
}

/* Pantalla final: qué ganó o qué puede ganar. */
export function PlayDone({
  title,
  text,
  points,
  pending = true,
  onAgain,
  onClose,
}: {
  title: string;
  text: string;
  points: number;
  pending?: boolean;
  onAgain?: () => void;
  onClose: () => void;
}) {
  return (
    <div className="play-done">
      <div className="play-done__burst" aria-hidden="true">
        <Icon name="check" size={44} />
      </div>
      <h2>{title}</h2>
      <p>{text}</p>
      <div className="play-done__pts">
        <strong>+{points}</strong>
        <span>{pending ? "puntos cuando se verifique" : "puntos"}</span>
      </div>
      <div className="play-done__actions">
        {onAgain && (
          <BigButton ghost onClick={onAgain}>
            Otra jugada
          </BigButton>
        )}
        <BigButton onClick={onClose}>Listo</BigButton>
      </div>
    </div>
  );
}
