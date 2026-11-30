import { useEffect, useState, type ReactNode } from "react";

import {
  EVENT_STATE_LABEL,
  EVIDENCE_LEVEL_LABEL,
  type EventState,
  type Evidence,
  type EvidenceLevel,
} from "../../../shared/domain";

import { getUserHandle, setUserHandle } from "../../../app/api";

/* ── Fechas ── */

export const fmtDay = new Intl.DateTimeFormat("es-MX", {
  day: "numeric",
  month: "long",
});

export const fmtDate = new Intl.DateTimeFormat("es-MX", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

export const fmtTime = new Intl.DateTimeFormat("es-MX", {
  hour: "2-digit",
  minute: "2-digit",
});

export function relativeTime(iso: string, now = Date.now()): string {
  const minutes = Math.round((now - Date.parse(iso)) / 60_000);

  if (minutes < 1) return "hace un momento";
  if (minutes < 60) return `hace ${minutes} min`;

  const hours = Math.round(minutes / 60);
  if (hours < 24) return `hace ${hours} h`;

  const days = Math.round(hours / 24);
  if (days < 30) return `hace ${days} ${days === 1 ? "día" : "días"}`;

  return fmtDate.format(Date.parse(iso));
}

export function percent(value: number) {
  return `${Math.round(value * 100)}%`;
}

/* ── Estado del acontecimiento, en palabras ── */

export const STATE_SENTENCE: Record<EventState, string> = {
  rumor: "Por ahora es un rumor: hay menciones, pero ninguna confirmación oficial.",
  threatened: "Hay una amenaza formal, pero todavía no ha ocurrido.",
  announced: "Se anunció oficialmente; aún no se verifica que esté ocurriendo.",
  ongoing: "Está ocurriendo: hay pruebas verificadas.",
  ended: "Ya terminó.",
  reversed: "Se revirtió o se desmintió.",
};

export function StateChip({ state }: { state: EventState }) {
  return (
    <span className={`ev-state ev-state--${state}`}>
      {EVENT_STATE_LABEL[state]}
    </span>
  );
}

/* "2 fuentes · la más sólida: fuente primaria" */
export function evidenceLine(evidence: Evidence[]): string {
  const supporting = evidence.filter((e) => e.stance === "supports");

  if (evidence.length === 0) return "Sin fuentes todavía";

  const strongest: number = supporting.reduce(
    (max: number, e) => Math.max(max, e.level),
    0,
  );

  const contradicting = evidence.length - supporting.length;

  return [
    `${evidence.length} ${evidence.length === 1 ? "fuente" : "fuentes"}`,
    strongest
      ? `la más sólida: ${EVIDENCE_LEVEL_LABEL[strongest as EvidenceLevel].toLowerCase()}`
      : null,
    contradicting ? `${contradicting} en contra` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/* ── Acciones contra la API ── */

export function useAction(onDone?: () => Promise<void> | void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);

    try {
      await action();
      await onDone?.();
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Algo falló.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  return { busy, error, run, setError };
}

export function ErrorLine({ error }: { error: string | null }) {
  return error ? (
    <p className="ev-error" role="alert">
      {error}
    </p>
  ) : null;
}

/* ── Ventana modal ── */

export function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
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
    <div className="ev-modal" role="presentation" onClick={onClose}>
      <div
        className="ev-modal__panel"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="ev-modal__head">
          <h2>{title}</h2>
          <button type="button" onClick={onClose} aria-label="Cerrar">
            ×
          </button>
        </header>
        {children}
      </div>
    </div>
  );
}

/*
 * Pide un nombre de usuario sólo cuando hace falta (al contribuir).
 * Provisional hasta que exista inicio de sesión.
 */
export function useHandle() {
  const [handle, setHandle] = useState(getUserHandle());

  return {
    handle,
    save(value: string) {
      const clean = value.trim().toLowerCase();
      setUserHandle(clean || null);
      setHandle(clean || null);
    },
  };
}

export function HandlePrompt({
  onSaved,
}: {
  onSaved: (handle: string) => void;
}) {
  const [value, setValue] = useState("");
  const valid = /^[a-z0-9_]{3,24}$/.test(value.trim().toLowerCase());

  return (
    <form
      className="ev-handle"
      onSubmit={(event) => {
        event.preventDefault();
        if (!valid) return;
        const clean = value.trim().toLowerCase();
        setUserHandle(clean);
        onSaved(clean);
      }}
    >
      <p>
        Para contribuir, elige un nombre de usuario. Aparecerá junto a tus
        aportaciones.
      </p>
      <div className="ev-row">
        <input
          value={value}
          autoFocus
          placeholder="tu_nombre"
          aria-label="Nombre de usuario"
          onChange={(event) => setValue(event.target.value)}
        />
        <button type="submit" className="ev-button" disabled={!valid}>
          Continuar
        </button>
      </div>
      <small>3 a 24 caracteres: letras, números o guion bajo.</small>
    </form>
  );
}
