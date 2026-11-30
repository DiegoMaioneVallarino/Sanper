/* npx tsx src/shared/engine/forecast.check.ts */
import assert from "node:assert/strict";
import { weightedMedian, communityProbability, brierScore, reputationFromHistory, evidenceSummary, recencyWeight } from "./forecast";

assert.equal(weightedMedian([]), null);
assert.equal(weightedMedian([{ value: 0.3, weight: 1 }]), 0.3);
assert.ok(Math.abs((weightedMedian([{ value: 0.2, weight: 1 }, { value: 0.4, weight: 1 }]) ?? 0) - 0.3) < 1e-9);
// Un bloque de 3 cuentas nuevas (peso 0.2) poniendo 99% no mueve a 4 pronosticadores con reputación 1
const now = Date.parse("2026-11-25T00:00:00Z");
const honest = [0.1, 0.12, 0.15, 0.2].map((p) => ({ probability: p, reputation: 1, updatedAt: "2026-11-24T00:00:00Z" }));
const brigade = [0.99, 0.99, 0.99].map((p) => ({ probability: p, reputation: 0.2, updatedAt: "2026-11-24T12:00:00Z" }));
const c = communityProbability([...honest, ...brigade], now)!;
assert.ok(c <= 0.2, `brigada movió la mediana a ${c}`);
console.log("comunidad con brigada:", c);
// Pronósticos viejos pesan menos
assert.ok(Math.abs(recencyWeight("2026-11-11T00:00:00Z", now) - 0.5) < 1e-9);
assert.equal(brierScore(0.8, true).toFixed(2), "0.04");
assert.equal(reputationFromHistory([]), 0.5);
assert.equal(reputationFromHistory([{ userBrier: 0.1, communityBrier: 0.1 }]), 1);
assert.ok(reputationFromHistory([{ userBrier: 0.05, communityBrier: 0.25 }]) > 1);
assert.ok(reputationFromHistory([{ userBrier: 0.6, communityBrier: 0.1 }]) < 1);
assert.equal(evidenceSummary([{ level: 1, stance: "supports" }]).suggested, "unverified");
assert.equal(evidenceSummary([{ level: 3, stance: "supports" }]).suggested, "verified");
assert.equal(evidenceSummary([{ level: 3, stance: "supports" }, { level: 2, stance: "contradicts" }]).suggested, "disputed");
console.log("forecast.check: OK");
