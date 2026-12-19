import test from 'node:test';
import assert from 'node:assert/strict';
import { bilans } from '../src/volailles/bilansAnnuels.ts';
import { creerTarifsFiges } from '../src/volailles/tarifsFiges.ts';
import { tarifsChargesParDefaut } from '../src/volailles/tarifsCharges.ts';

const frozen = JSON.stringify(
  creerTarifsFiges([{ feed_type: 'A', feed_price_ht: 10 }], tarifsChargesParDefaut, 'archivage'),
);
const lot = {
  kind: 'sica',
  initial: 10,
  delivered: 8,
  deaths: 2,
  kg: 16,
  closed: '2025-01-15',
  revenue: 100,
  deliveries: [{ quantite: 8 }],
  expenses: ['achat_poussins', 'livraison', 'ramassage'].map((type_charge) => ({ type_charge, montant: 5 })),
  consumption: [{ feed_type: 'A', quantite_kg: 25 }],
  frozen,
};
const photo = {
  year: 2025,
  version: 1,
  lots: [lot],
  prices: [{ feed_type: 'A', feed_price_ht: 50 }],
  rates: [],
};
test('Bilans pondérés et séparation des exercices', () => {
  const [prod, eco] = bilans(
    { ...photo, lots: [lot, { ...lot, initial: 90, deaths: 3, delivered: 87, kg: 174 }] },
    { ...photo, year: 2024 },
  );
  assert.deepEqual(prod.tableaux[0].lignes[0].slice(6), [5, 5, 190, 2]);
  assert.equal(eco.tableaux[0].lignes[1][0], 2024);
  assert.equal(eco.tableaux[0].lignes[1][4], 25.21);
  assert.equal(eco.tableaux[1].lignes[0][3], 200);
});
test('Pas de marge sur données incomplètes ou en vente directe', () => {
  for (const patch of [{ frozen: 'invalide' }, { kind: 'direct' }, { expenses: [] }, { revenue: null }]) {
    const [, eco] = bilans({ ...photo, lots: [lot, { ...lot, ...patch }] });
    assert.equal(eco.tableaux[0].lignes.at(-1)[5], null);
  }
});
test('Aucun ratio artificiel et estimations signalées', () => {
  const [prod, eco] = bilans({
    ...photo,
    lots: [{ ...lot, initial: 0, kg: null, delivered: 0, revenue: 0, frozen: null }],
  });
  assert.equal(prod.tableaux[0].lignes[0][7], null);
  assert.deepEqual(eco.tableaux[0].lignes[0].slice(6), [null, null, null, 'Estimé']);
});
