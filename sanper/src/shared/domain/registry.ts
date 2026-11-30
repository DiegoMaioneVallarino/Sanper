import type { Story } from "./story";

/*
 * Registro de eventos: estado, versiones, evidencia, vínculos
 * y pronósticos. Ver "Sanper — Eventos, vínculos y probabilidades".
 *
 * Regla central: lo que ya pasó se prueba con evidencia;
 * lo que no ha pasado se pronostica con probabilidades.
 */

/* ── Estado del evento ── */

export const EVENT_STATES = [
  "rumor",
  "threatened",
  "announced",
  "ongoing",
  "ended",
  "reversed",
] as const;

export type EventState = (typeof EVENT_STATES)[number];

export const EVENT_STATE_LABEL: Record<EventState, string> = {
  rumor: "Rumor",
  threatened: "Amenaza",
  announced: "Anunciado",
  ongoing: "En curso",
  ended: "Terminado",
  reversed: "Revertido",
};

/* Qué vínculos salientes se activan en cada estado. */
export const ACTIVE_LINKS_BY_STATE: Record<EventState, LinkKind[]> = {
  rumor: [],
  threatened: ["precursor"],
  announced: ["precursor", "mechanism"],
  ongoing: ["precursor", "mechanism", "implication"],
  ended: [],
  reversed: [],
};

export interface StoryStateChange {
  id: number;
  state: EventState;
  note: string;
  changedBy: string | null;
  changedAt: string;
}

/* ── Versiones y evidencia ── */

export const VERSION_STATUSES = [
  "unverified",
  "disputed",
  "verified",
  "discarded",
] as const;

export type VersionStatus = (typeof VERSION_STATUSES)[number];

export const VERSION_STATUS_LABEL: Record<VersionStatus, string> = {
  unverified: "Sin verificar",
  disputed: "En disputa",
  verified: "Verificada",
  discarded: "Descartada",
};

export type EvidenceLevel = 1 | 2 | 3 | 4;

export const EVIDENCE_LEVEL_LABEL: Record<EvidenceLevel, string> = {
  1: "Mención",
  2: "Corroboración independiente",
  3: "Fuente primaria",
  4: "Dato físico",
};

export type EvidenceStance = "supports" | "contradicts";

export interface Evidence {
  id: string;
  versionId: string | null;
  url: string;
  title: string;
  publisher: string;
  level: EvidenceLevel;
  summary: string;
  stance: EvidenceStance;
  addedBy: string | null;
  addedAt: string;
  checked: boolean;
}

export interface StoryVersion {
  id: string;
  title: string;
  narrative: string;
  status: VersionStatus;
  statusReason: string;
  createdBy: string | null;
  createdAt: string;
  evidence: Evidence[];
}

/* ── Vínculos entre eventos ── */

export const LINK_KINDS = [
  "implication",
  "mechanism",
  "precursor",
] as const;

export type LinkKind = (typeof LINK_KINDS)[number];

export const LINK_KIND_LABEL: Record<LinkKind, string> = {
  implication: "Implicación necesaria",
  mechanism: "Mecanismo",
  precursor: "Precursor",
};

/* Frase corta para leer el vínculo: "A obliga / empuja / hace más probable B". */
export const LINK_KIND_VERB: Record<LinkKind, string> = {
  implication: "obliga a",
  mechanism: "empuja hacia",
  precursor: "hace más probable",
};

/*
 * Efecto en lenguaje humano: lo que elige quien contribuye.
 * El motor lo traduce a un tipo (LinkKind); la implicación
 * necesaria sólo la asigna un editor.
 */
export const LINK_EFFECTS = [
  "increases",
  "decreases",
  "accelerates",
  "aggravates",
  "related",
] as const;

export type LinkEffect = (typeof LINK_EFFECTS)[number];

export const LINK_EFFECT_LABEL: Record<LinkEffect, string> = {
  increases: "Hace más probable que suceda",
  decreases: "Hace menos probable que suceda",
  accelerates: "Acelera su desarrollo",
  aggravates: "Agrava sus consecuencias",
  related: "Está relacionado, pero no conozco el efecto",
};

/* Frase corta: "A ___ B". */
export const LINK_EFFECT_VERB: Record<LinkEffect, string> = {
  increases: "hace más probable",
  decreases: "hace menos probable",
  accelerates: "acelera",
  aggravates: "agrava",
  related: "se relaciona con",
};

/* Traducción inicial; null = la clasifica un editor. */
export const EFFECT_TO_KIND: Record<LinkEffect, LinkKind | null> = {
  increases: "precursor",
  decreases: "precursor",
  accelerates: "mechanism",
  aggravates: "mechanism",
  related: null,
};

export type LinkStatus = "proposed" | "approved" | "rejected";

/* Vínculo saliente aprobado, tal como viaja con cada Story al mapa. */
export interface StoryLinkRef {
  id: string;
  toStoryId: string;
  kind: LinkKind;
  effect?: LinkEffect;
  description: string;
}

export interface StoryLinkDetail {
  id: string;
  kind: LinkKind | null;
  effect: LinkEffect;
  status: LinkStatus;
  description: string;
  direction: "out" | "in";
  otherStoryId: string;
  otherTitle: string;
  otherState: EventState;
  proposedBy: string | null;
}

/* ── Pronósticos ── */

export type QuestionStatus = "open" | "resolved" | "annulled";

export interface ForecastQuestion {
  id: string;
  storyId: string | null;
  title: string;
  resolutionCriteria: string;
  closesAt: string;
  status: QuestionStatus;
  outcome: boolean | null;
  resolvedAt: string | null;
  forecasters: number;
  /*
   * Probabilidad de la comunidad. null si quien consulta aún
   * no ha pronosticado (para evitar el efecto manada).
   */
  community: number | null;
  myForecast: number | null;
  /* Evolución diaria de la probabilidad de la comunidad. */
  history: { date: string; probability: number }[];
}

/* ── Registro ── */

export interface ChangeLogEntry {
  id: number;
  entityType: string;
  entityId: string;
  action: string;
  payload: Record<string, unknown>;
  actor: string | null;
  createdAt: string;
}

/* ── Moderación ── */

export interface ModerationQueue {
  proposedStories: {
    id: string;
    title: string;
    summary: string;
    proposedBy: string | null;
    proposedAt: string;
    sourceUrl: string | null;
  }[];
  uncheckedEvidence: {
    id: string;
    storyId: string;
    storyTitle: string;
    versionTitle: string | null;
    url: string;
    title: string;
    publisher: string;
    level: EvidenceLevel;
    stance: EvidenceStance;
    addedBy: string | null;
    addedAt: string;
  }[];
  pendingVersions: {
    id: string;
    storyId: string;
    storyTitle: string;
    title: string;
    narrative: string;
    status: VersionStatus;
    proposedBy: string | null;
    evidenceCount: number;
    maxSupportLevel: number;
    maxContradictLevel: number;
  }[];
  proposedLinks: {
    id: string;
    fromStoryId: string;
    fromTitle: string;
    toStoryId: string;
    toTitle: string;
    effect: LinkEffect;
    suggestedKind: LinkKind | null;
    description: string;
    proposedBy: string | null;
    proposedAt: string;
  }[];
  questionsToResolve: {
    id: string;
    storyId: string | null;
    storyTitle: string | null;
    title: string;
    resolutionCriteria: string;
    closesAt: string;
    forecasters: number;
  }[];
}

/* Datos que el servidor lee de una página para prellenar un registro. */
export interface LinkPreview {
  url: string;
  title: string;
  siteName: string;
  description: string;
  publishedAt: string | null;
}

/* Ficha completa de un evento. */
export interface StoryDetail {
  story: Story;
  states: StoryStateChange[];
  versions: StoryVersion[];
  /* Evidencia que aún no se asigna a una versión. */
  looseEvidence: Evidence[];
  links: StoryLinkDetail[];
  questions: ForecastQuestion[];
  log: ChangeLogEntry[];
}
