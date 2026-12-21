import test from "node:test";
import assert from "node:assert/strict";
import { analyserEau } from "../src/aquaponie/analyseEau.ts";
import { preparerRapportEau } from "../src/aquaponie/rapportEau.ts";

const sources = [{ id: "b", name: "B1" }];
for (const [period, days] of [
  ["semaine", 7],
  ["15", 15],
  ["30", 30],
  ["90", 90],
]) {
  test("Fenêtre glissante Martinique de " + days + " jours", () => {
    const d = analyserEau(
      [],
      sources,
      ["b"],
      "conductivity",
      "2026-01-02",
      period,
    );
    assert.equal(d.fin - d.debut, days * 86400000);
    assert.equal(new Date(d.fin).toISOString(), "2026-01-03T04:00:00.000Z");
  });
}
test("Période personnalisée inclusive et export de température sans interpolation", () => {
  const rows = [
    "2025-12-30",
    "2025-12-31",
    "2026-01-01",
    "2026-01-02",
    "2026-01-03",
  ].map((date, i) => ({
    id: String(i),
    basin_id: "b",
    measure_date: date,
    measure_time: "23:59",
    temperature_c: i === 2 ? null : i,
  }));
  const d = analyserEau(
    rows,
    sources,
    ["b"],
    "temperature_c",
    "2026-01-02",
    "personnalisee",
    "2025-12-31",
  );
  const r = preparerRapportEau(d, [], "Température (°C)", "personnalisee");
  assert.equal(r.debut, "2025-12-31");
  assert.equal(r.fin, "2026-01-02");
  assert.deepEqual(
    r.releves.map((m) => m.valeur),
    [1, null, 3],
  );
  assert.equal(d.nbPoints, 2);
});
