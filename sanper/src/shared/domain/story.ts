import type { Sector } from "./sectors";
import type { EventState, StoryLinkRef } from "./registry";

export type StoryImportance =
  | "local"
  | "national"
  | "regional"
  | "international"
  | "global";

export type StoryRelevance =
  | "high"
  | "medium"
  | "monitoring";

export interface GeoLocation {
  name: string;
  latitude: number;
  longitude: number;
}

export interface StoryTerritory {
  code: string;
  name: string;
}

export type StoryCountryRole =
  | "involved"
  | "affected";

export interface StoryCountryRelation {
  countryCode: string;
  role: StoryCountryRole;
}

/*
 * Story = un acontecimiento real que agrupa
 * artículos de varias fuentes.
 */
export interface Story {
  id: string;

  title: string;
  summary: string;

  sectors: Sector[];

  territories: StoryTerritory[];
  countries: StoryCountryRelation[];

  location?: GeoLocation;

  importance: StoryImportance;
  relevance: StoryRelevance;

  startedAt: string;
  updatedAt: string;

  articleIds: string[];
  sourceIds: string[];

  /* Registro (fase 1). Opcionales: los datos simulados pueden no traerlos. */
  state?: EventState;
  /* Vínculos salientes aprobados hacia otros eventos. */
  links?: StoryLinkRef[];
  /*
   * Publicación: "proposed" = lo propuso alguien de la comunidad y
   * aún no sale en el mapa; "active" = publicado.
   */
  publication?: "proposed" | "active" | "archived" | "rejected";
}
