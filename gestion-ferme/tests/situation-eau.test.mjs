import test from 'node:test';
import assert from 'node:assert/strict';
import { derniersReleves, rappelsEau, seuilsEnregistres } from '../src/aquaponie/situationEau.ts';
const base = {
  measure_date: '2026-03-01',
  measure_time: '10:00',
  target_type: 'bassin',
  basin_id: 'a',
  ph: null,
  conductivity: null,
};
const mesures = [
  { ...base, target_type: 'cuve', tank_id: 'a', basin_id: null, ph: 8 },
  { ...base, temperature_c: 28 },
  { ...base, measure_time: '08:15', ph: 5, conductivity: 0 },
];
test('Dernière valeur par point et par champ, y compris zéro', () => {
  const lignes = derniersReleves(mesures, 'bassin:a', {});
  assert.deepEqual(
    lignes.map((l) => l.valeur),
    [28, 5, 0],
  );
  assert.equal(lignes[1].mesure.measure_time, '08:15');
  assert.deepEqual(
    derniersReleves(mesures, 'cuve:a', {}).map((l) => l.valeur),
    [null, 8, null],
  );
  assert.ok(derniersReleves(mesures, 'bassin:', {}).every((l) => l.valeur === null));
});
test('Seuls les seuils explicitement enregistrés produisent des rappels', () => {
  const now = Date.parse('2026-03-02T14:01:00Z');
  assert.deepEqual(rappelsEau(mesures, 'bassin:a', seuilsEnregistres([]), now), []);
  const seuils = seuilsEnregistres([
    { key: 'aquaponie_ph_min', value: '6' },
    { key: 'aquaponie_measure_max_hours', value: '24' },
  ]);
  assert.equal(rappelsEau(mesures, 'bassin:a', seuils, now).length, 2);
  assert.equal(rappelsEau(mesures, 'bassin:a', seuils, now - 60000).length, 1);
});
