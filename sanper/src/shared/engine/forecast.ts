/*
 * Cálculo de pronósticos comunitarios.
 *
 * - Mediana ponderada: resiste a grupos que ponen 99% en bloque.
 * - Peso = reputación × decaimiento por antigüedad (vida media 14 días).
 * - Brier para medir aciertos y recalcular reputación.
 */

const DAY_MS = 86_400_000;

export const RECENCY_HALF_LIFE_DAYS = 14;

export interface WeightedForecast {
  probability: number;
  reputation: number;
  updatedAt: string;
}

export function recencyWeight(
  updatedAt: string,
  now: number,
  halfLifeDays = RECENCY_HALF_LIFE_DAYS,
): number {
  const ageDays = Math.max(0, (now - Date.parse(updatedAt)) / DAY_MS);
  return Math.pow(2, -ageDays / halfLifeDays);
}

/*
 * Mediana ponderada: el valor donde se acumula la mitad del peso.
 * Si el corte cae justo entre dos valores, se promedian.
 */
export function weightedMedian(
  items: { value: number; weight: number }[],
): number | null {
  const valid = items
    .filter((item) => item.weight > 0 && Number.isFinite(item.value))
    .sort((a, b) => a.value - b.value);

  if (valid.length === 0) return null;

  const total = valid.reduce((sum, item) => sum + item.weight, 0);
  const half = total / 2;

  let cumulative = 0;

  for (let i = 0; i < valid.length; i++) {
    cumulative += valid[i].weight;

    if (Math.abs(cumulative - half) < 1e-9 && i + 1 < valid.length) {
      return (valid[i].value + valid[i + 1].value) / 2;
    }

    if (cumulative > half) {
      return valid[i].value;
    }
  }

  return valid[valid.length - 1].value;
}

/* Probabilidad de la comunidad con los pronósticos vigentes. */
export function communityProbability(
  forecasts: WeightedForecast[],
  now: number = Date.now(),
): number | null {
  return weightedMedian(
    forecasts.map((forecast) => ({
      value: forecast.probability,
      weight:
        forecast.reputation * recencyWeight(forecast.updatedAt, now),
    })),
  );
}

export function brierScore(probability: number, outcome: boolean): number {
  const observed = outcome ? 1 : 0;
  return (probability - observed) ** 2;
}

export const REPUTATION_MIN = 0.2;
export const REPUTATION_MAX = 5;

/* Sin preguntas resueltas: la mitad del peso de alguien con historial neutro. */
export const NEW_ACCOUNT_REPUTATION = 0.5;

/*
 * Reputación a partir del historial: cuánto mejor (menor) fue el
 * Brier de la persona que el de la comunidad en las mismas preguntas.
 * Sin historial = NEW_ACCOUNT_REPUTATION. Con historial neutro = 1.
 * Cada pregunta mueve poco; muchas mueven mucho.
 */
export function reputationFromHistory(
  history: { userBrier: number; communityBrier: number }[],
): number {
  if (history.length === 0) return NEW_ACCOUNT_REPUTATION;

  const advantage = history.reduce(
    (sum, row) => sum + (row.communityBrier - row.userBrier),
    0,
  );

  const reputation = Math.exp(advantage * 2);

  return Math.min(REPUTATION_MAX, Math.max(REPUTATION_MIN, reputation));
}

/*
 * Resumen de evidencia de una versión, para sugerir su estado.
 * El editor decide; esto sólo orienta.
 */
export function evidenceSummary(
  evidence: { level: number; stance: "supports" | "contradicts" }[],
  minimumLevel = 2,
) {
  const supporting = evidence.filter((e) => e.stance === "supports");
  const contradicting = evidence.filter((e) => e.stance === "contradicts");

  const maxSupportLevel = supporting.reduce(
    (max, e) => Math.max(max, e.level),
    0,
  );

  const maxContradictLevel = contradicting.reduce(
    (max, e) => Math.max(max, e.level),
    0,
  );

  let suggested: "unverified" | "disputed" | "verified" | "discarded" =
    "unverified";

  if (maxContradictLevel >= minimumLevel && maxSupportLevel >= minimumLevel) {
    suggested = "disputed";
  } else if (maxContradictLevel >= minimumLevel) {
    suggested = "discarded";
  } else if (maxSupportLevel >= minimumLevel) {
    suggested = "verified";
  }

  return {
    supporting: supporting.length,
    contradicting: contradicting.length,
    maxSupportLevel,
    maxContradictLevel,
    meetsMinimum: maxSupportLevel >= minimumLevel,
    suggested,
  };
}
