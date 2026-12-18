import test from 'node:test';
import assert from 'node:assert/strict';
import {especeSica,libelleSica,filtreSica} from '../src/volailles/especeSica.ts';

test('SICA : un lot sans espèce reste non renseigné quel que soit son numéro',()=>{
  for (const lot of [{nom:'P4226'}, {species:null}, {species:'autre'}]) {
    assert.equal(especeSica(lot),undefined);
    assert.ok(filtreSica(lot,'inconnue'));
    assert.ok(filtreSica(lot,''));
    assert.ok(!filtreSica(lot,'poulet'));
  }
});
test('SICA : filtre et libellé cohérents pour les deux espèces et les anciens champs',()=>{
  const lots=[{species:'pintade',espece:'poulet'},{species:'poulet'},{espece:' Pintades '},{}];
  assert.deepEqual(lots.filter(l=>filtreSica(l,'pintade')).map(libelleSica),['Pintades','Pintades']);
  assert.deepEqual(lots.filter(l=>filtreSica(l,'poulet')).map(libelleSica),['Poulets']);
});
