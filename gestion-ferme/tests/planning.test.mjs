import test from 'node:test';
import assert from 'node:assert/strict';
import {
  blank,
  clear,
  construirePlanning,
  dates,
  days,
  DEFAULT_POULTRY_SETTINGS as config,
  lotsFor,
  matches,
  occupation,
  state,
} from '../src/planning/model.ts';
const start = '2026-01-01',
  now = '2026-01-15';
const s = { id: 'a', nom: '43', batiment: 'A', date_arrivee: start, is_active: true };
const d = { id: 'b', name: '44', location: 'A', arrival_date: start, status: 'actif', species: 'pintade' };
const schedule = [{ lot_id: 'a', delivery_date: '2026-04-12' }];
const plan = (rows = [], lot = s) => construirePlanning(rows, [lot], [d], schedule, config, now);
test('Les mois utilisent uniquement les semaines ISO nécessaires', () => {
  assert.equal(days(new Date(2021, 1, 1), 'Mois').length, 28);
  assert.equal(days(new Date(2026, 1, 1), 'Mois').length, 35);
  assert.equal(days(new Date(2026, 2, 1), 'Mois').length, 42);
  assert.equal(days(new Date(2026, 2, 1), 'Semaine')[0].getDay(), 1);
});
test('Récurrences ancrées au jour initial et intervalles personnalisés', () => {
  assert.deepEqual(dates('2024-01-31', 'mois', 1, 3), ['2024-01-31', '2024-02-29', '2024-03-31']);
  assert.deepEqual(dates(start, 'semaine', 2, 2), [start, now]);
  assert.throws(() => dates(start, 'jour', 0, 2));
});
test('Échéances réelles, quatre filtres, statuts et historique', () => {
  const list = plan();
  assert.equal(list.find((x) => x.delivery).iso, schedule[0].delivery_date);
  assert.equal(list.find((x) => x.kind === 'Vente').iso, '2026-04-01');
  assert.equal(
    list.filter((x) =>
      matches(
        x,
        { ...clear, kind: 'Traitement', building: 'A', workshop: 'Volailles', status: 'En retard' },
        now,
      ),
    ).length,
    5,
  );
  assert.equal(state({ ...blank(start), status: 'Annulé' }, now), 'Annulé');
  assert.equal(state({ ...blank(start), status: 'Réalisé' }, now), 'Réalisé');
  assert.equal(plan([], { ...s, is_active: false }).filter((x) => x.lot === 'sica-a').length, 1);
});
test('Le suivi automatique ne duplique pas une intervention et respecte la nouvelle date source', () => {
  const row = {
    planning_key: 'sica-a-ronaxan',
    planning: { status: 'Reporté', base: '2026-01-06', move: now },
  };
  const list = plan([row]);
  assert.equal(list.length, plan().length);
  assert.equal(list.find((x) => x.id === row.planning_key).iso, now);
  assert.equal(
    plan([row], { ...s, date_arrivee: now }).find((x) => x.id === row.planning_key).iso,
    '2026-01-20',
  );
});
test('La disponibilité pour vente ne clôture pas l’occupation et la cohabitation reste autorisée par défaut', () => {
  const lots = lotsFor([s], [d], schedule, config);
  const result = occupation(lots, [], {}, now);
  assert.equal(result[1].end, '');
  assert.equal(result[0].issue, undefined);
  assert.equal(occupation(lots, [], { A: { exclusive: true } }, now)[0].issue, 'Lots incompatibles');
  assert.equal(
    occupation(lots, [{ ...blank(now), kind: 'Entretien et maintenance', building: 'A' }], {}, now)[0].issue,
    'Conflit de maintenance',
  );
});
test('Vide sanitaire uniquement si configuré, jours inclusifs et détection de conflit', () => {
  const lots = lotsFor([{ ...s, is_active: false, poultry_closed_on: now }], [], [], config);
  assert.equal(occupation(lots, [], {}, now).length, 1);
  const result = occupation(
    lots,
    [{ ...blank('2026-01-18'), building: 'A', kind: 'Réception' }],
    { A: { days: 3 } },
    now,
  );
  assert.equal(result[1].end, '2026-01-18');
  assert.equal(result[2].issue, 'Conflit sanitaire');
});
test('Une seule capture par jour et aucun historique inventé', async () => {
  const { inventories } = await import('../src/planning/model.ts');
  const items = inventories([start, start], 2026, now);
  assert.equal(items.filter((x) => x.status === 'Réalisé').length, 1);
  assert.equal(items.filter((x) => x.iso === '2026-01-31' && x.status === 'Prévu').length, 1);
  assert.ok(items.every((x) => x.iso >= now || x.iso === start));
});
test('Le retard tient compte de l’heure de Martinique lorsqu’elle est renseignée', () => {
  assert.equal(state({ ...blank(now), time: '08:15' }, now, '08:16'), 'En retard');
  assert.equal(state({ ...blank(now), time: '08:15' }, now, '08:14'), 'Prévu');
  assert.equal(state(blank(now), now, '23:59'), 'Prévu');
});
test('Pintades SICA et directes : conserver réception, Ronaxan et sortie uniquement', () => {
  const events = plan([], {...s, species:'pintade'});
  for (const [lot, sortie] of [['sica-a','Livraison'],['direct-b','Vente']]) {
    const group = events.filter(e=>e.lot===lot);
    assert.deepEqual(group.map(e=>e.kind), ['Réception','Traitement',sortie]);
    assert.equal(group[1].title,'Ronaxan');
  }
  const poulets = construirePlanning([], [{...s,species:'poulet'}], [{...d,species:'poulet'}], [], config, now);
  assert.equal(poulets.filter(e=>e.title==='Hydrostart').length,6);
  assert.equal(poulets.filter(e=>e.kind==='Vaccination').length,2);
  assert.equal(poulets.filter(e=>e.kind==='Analyse sanitaire').length,1);
});
test('Les fiches pintades excluent vaccins et analyses, les anciens lots restent inchangés', async () => {
  const {genererEvenementsVolailles}=await import('../src/outils/evenementsVolailles.ts');
  assert.deepEqual(genererEvenementsVolailles(start,'pintade').map(e=>e.key),['reception','ouverture-poussiniere','livraison']);
  assert.equal(genererEvenementsVolailles(start).length,6);
});
test('972AKS exclut les rappels pour les deux filières sans changer les dates de sortie', async () => {
  const { genererEvenementsVolailles } = await import('../src/outils/evenementsVolailles.ts');
  for (const species of ['poulet', 'pintade', undefined]) {
    const lot = { ...s, species, batiment: ' 972aks ' };
    const events = construirePlanning([], [lot], [{ ...d, location: '972AKS', species: species || 'poulet' }], schedule, config, now);
    assert.deepEqual(events.filter(e => e.lot === 'sica-a').map(e => e.title), ['Réception','Ronaxan','Livraison prévue']);
    assert.deepEqual(events.filter(e => e.lot === 'direct-b').map(e => e.title), ['Réception','Ronaxan','Lot prêt à vendre']);
    assert.equal(events.find(e => e.delivery).iso, schedule[0].delivery_date);
    assert.deepEqual(genererEvenementsVolailles(start, species, lot.batiment).map(e => e.key), ['reception','ouverture-poussiniere','livraison']);
  }
  assert.equal(genererEvenementsVolailles(start,'poulet','972AKS2').length,6);
});
test('Occupation directe : dernière livraison par lot terminé, indépendamment de la clôture et de l’ordre de saisie', () => {
  const lot = { ...d, status: 'termine', poultry_closed_on: now };
  const sales = [
    { lot_id: lot.id, delivery_date: '2026-01-10' },
    { lot_id: 'autre', delivery_date: '2026-01-14' },
    { lot_id: lot.id, delivery_date: '2026-01-08' },
  ];
  const bars = occupation(lotsFor([], [lot], [], config, sales), [], { A: { days: 2 } }, now);
  assert.equal(bars[0].end, '2026-01-10');
  assert.equal(bars[1].start, '2026-01-11');
  const missing = occupation(lotsFor([], [lot], [], config), [], { A: { days: 2 } }, now);
  assert.equal(missing.length, 1);
  assert.equal(missing[0].issue, 'À renseigner');
  assert.equal(missing[0].end, '');
});
test('En élevage et prêt à vendre : une livraison partielle ne libère pas le bâtiment', () => {
  for (const status of ['elevage', 'pret']) {
    const lots = lotsFor([], [{ ...d, status }], [], config, [{ lot_id: d.id, delivery_date: start }]);
    const bars = occupation(lots, [], { A: { days: 2 } }, now);
    assert.equal(bars.length, 1);
    assert.equal(bars[0].end, '');
    assert.equal(bars[0].issue, undefined);
  }
});
