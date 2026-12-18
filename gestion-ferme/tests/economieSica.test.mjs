import test from 'node:test';
import assert from 'node:assert/strict';
import { bilan, chronologie, simuler } from '../src/volailles/economieSica.ts';
import { cycle, exposition, phases, saison } from '../src/climat/exposition.ts';
import { decoder, historique } from '../src/climat/archives.ts';

const a = {
  id: 'a',
  date: '2023-12-01',
  dateFin: '2024-01-01',
  initial: 100,
  livres: 80,
  morts: 20,
  poids: 160,
  charges: 300,
  ca: 500,
  resultat: 200,
  aliment: 120,
  consommation: 300,
};
const b = {
  ...a,
  id: 'b',
  dateFin: '2024-01-31',
  initial: 10,
  livres: 10,
  morts: 0,
  poids: 30,
  charges: 70,
  ca: 50,
  resultat: -20,
  aliment: 15,
};
test('économie groupée par dernière livraison, ratios sur cumuls et périodes civiles', () => {
  const lots = [
    a,
    b,
    { ...b, id: 'c', dateFin: '2024-04-15' },
    { ...a, id: 'd', dateFin: null },
    { ...a, id: 'e', dateFin: '2025-01-01' },
  ];
  const mois = chronologie(lots, 'Mois');
  assert.equal(mois.length, 3);
  assert.equal(chronologie(lots, 'Année').length, 2);
  assert.equal(chronologie(lots, 'Trimestre').length, 3);
  const s = mois[0].mesures;
  assert.equal(s.taux, (180 / 550) * 100);
  assert.equal(s.margeSujet, 2);
  assert.equal(s.margeInitial, 180 / 110);
  assert.equal(s.margeKg, 180 / 190);
  assert.equal(s.alimentKg, 135 / 190);
  assert.equal(s.mortalite, (20 / 110) * 100);
  assert.equal(chronologie(lots, 'Lot')[1].x - chronologie(lots, 'Lot')[0].x, 30 * 86400000);
});
test('un montant manquant ne devient pas un bénéfice et zéro reste distinct', () => {
  const s = bilan([a, { ...b, resultat: null, aliment: null }]);
  for (const key of ['resultat', 'taux', 'margeSujet', 'margeInitial', 'alimentKg', 'margeKg'])
    assert.equal(s[key], null);
  assert.equal(bilan([{ ...a, resultat: 0 }]).margeSujet, 0);
  assert.equal(bilan([{ ...a, ca: 0 }]).taux, null);
  assert.equal(bilan([{ ...a, livres: 0 }]).margeSujet, null);
});
test('simulation isolée et bornée, variations combinées', () => {
  const s = Object.freeze(bilan([a]));
  assert.equal(simuler(s, [0, 0, 0, 0, 0]), 200);
  assert.equal(simuler(s, [0, 4, 0, 0, 0]), 175);
  assert.ok(Math.abs(simuler(s, [10, 0, 10, 10, 10]) - (200 + 380 * 0.21)) < 1e-8);
  assert.equal(simuler(s, [0, 90, 0, 0, 0]), null);
});
test('cycle inclusif, années bissextiles, seuils stricts, données incomplètes et phases', () => {
  const d = cycle('2024-02-28', '2024-03-01');
  assert.equal(d.length, 3);
  const meteo = new Map(
    d.map((date, i) => [
      date,
      { moy: 20 + i, min: 18, max: [30, 32, 36][i], pluie: 3, vent: 10, humidite: 80 },
    ]),
  );
  const ex = exposition(d, meteo, [30, 32, 35]);
  assert.equal(ex.moy, 21);
  assert.deepEqual(ex.chaud, [2, 1, 1]);
  assert.equal(ex.pluie, 9);
  meteo.delete(d[1]);
  assert.equal(exposition(d, meteo, []).moy, null);
  assert.deepEqual(
    phases(d, [{ age_min_days: 0, age_max_days: 1, feed_type: 'Starter' }]).get('Démarrage'),
    d.slice(0, 2),
  );
  assert.deepEqual(cycle('2024-03-04', null), []);
});
test('un lot traversant deux saisons ne compte pas deux fois', () => {
  const seuils = ['02-01', '05-01', '07-01', '11-01'];
  assert.equal(saison(['2024-01-02'], seuils).nom, 'Transition avant carême');
  assert.equal(saison(['2024-04-30', '2024-05-01'], seuils).nom, 'Cycles mixtes');
});
test('humidité incomplète indisponible, zéro pluie conservé', () => {
  const d = '2024-02-10';
  const rows = decoder({
    daily: { time: [d], precipitation_sum: [0] },
    hourly: { time: [d + 'T00:00'], relative_humidity_2m: [90] },
  });
  assert.equal(rows.get(d).pluie, 0);
  assert.equal(rows.get(d).humidite, null);
});
test('cache climatique par source, aucun appel répété et pas de données inventées', async () => {
  const mem = new Map();
  const ancien = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (k) => mem.get(k), setItem: (k, v) => mem.set(k, v) },
  });
  try {
    const jours = ['2024-02-01'];
    const signal = new AbortController().signal;
    let appels = 0;
    const source = {
      id: 'station',
      charger: async () => {
        appels++;
        return new Map([[jours[0], { moy: 23, min: 19, max: 30, pluie: 0, vent: 15, humidite: 77 }]]);
      },
    };
    await historique(jours, source, signal);
    await historique(jours, source, signal);
    assert.equal(appels, 1);
    const panne = await historique(
      jours,
      {
        id: 'capteur',
        charger: async () => {
          throw new Error();
        },
      },
      signal,
    );
    assert.equal(panne.jours.size, 0);
    assert.equal(panne.erreur, true);
  } finally {
    if (ancien) Object.defineProperty(globalThis, 'localStorage', ancien);
    else delete globalThis.localStorage;
  }
});
