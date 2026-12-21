import test from "node:test";
import assert from "node:assert/strict";
import { suiviPoint } from "../src/aquaponie/suiviResume.ts";
import { analyserEau, sourcesAnalyseEau } from "../src/aquaponie/analyseEau.ts";

const seuils = { ph: 6, conductivity: 500, delaiHeures: 24 };
const date = "2026-03-20";
const maintenant = Date.parse(date + "T13:00:00-04:00");
const bassin = {
  id: "m1",
  measure_date: date,
  measure_time: "10:00",
  target_type: "bassin",
  basin_id: "b",
  temperature_c: 23,
  ph: 5,
  conductivity: 620,
};
const cuve = {
  ...bassin,
  id: "m2",
  target_type: "cuve",
  tank_id: "t",
  basin_id: null,
  temperature_c: 28,
  ph: 7,
  conductivity: 440,
};
const partiel = {
  ...bassin,
  id: "m3",
  measure_time: "11:00",
  temperature_c: null,
  ph: null,
  conductivity: 500,
};
const mesures = [partiel, bassin, cuve];

test("Résumé : sépare bassin et cuve et conserve les derniers paramètres mesurés", () => {
  const b = suiviPoint(mesures, "bassin", "b", seuils, maintenant);
  assert.deepEqual(
    b.valeurs.map((v) => v.valeur),
    [23, 5, 500],
  );
  assert.ok(b.messages.includes("pH non renseigné"));
  assert.ok(
    b.messages.some((m) => m.includes("pH 5") && m.includes("seuil de 6")),
  );
  assert.deepEqual(
    suiviPoint(mesures, "cuve", "t", seuils, maintenant).messages,
    ["EC 440 µS/cm · sous le seuil de 500 µS/cm"],
  );
  assert.deepEqual(suiviPoint([], "bassin", "b", seuils, maintenant).messages, [
    "Aucun relevé enregistré",
  ]);
});

test("Résumé : respecte les seuils inclusifs et le délai des bassins", () => {
  const lignes = [{ ...partiel, ph: 6 }];
  assert.deepEqual(
    suiviPoint(lignes, "bassin", "b", seuils, maintenant).messages,
    [],
  );
  assert.match(
    suiviPoint(lignes, "bassin", "b", seuils, maintenant + 86400000)
      .messages[0],
    /24 h/,
  );
});

test("Résumé : la température utilise seulement les températures mesurées", () => {
  const sources = sourcesAnalyseEau(
    [{ id: "b", name: "B1" }],
    [{ id: "t", name: "CT1" }],
    mesures,
  );
  const graphe = analyserEau(
    mesures,
    sources,
    ["b", "cuve:t"],
    "temperature_c",
    date,
    "semaine",
  );
  assert.equal(graphe.nbPoints, 2);
  assert.deepEqual(
    graphe.series.flatMap((s) => s.points.map((p) => p.valeur)),
    [23, 28],
  );
  assert.ok(graphe.domaine[0] > 0 && graphe.domaine[1] < 40);
  assert.equal(graphe.fin - graphe.debut, 7 * 86400000);
});
