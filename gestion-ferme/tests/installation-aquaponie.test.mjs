import test from 'node:test'
import assert from 'node:assert/strict'
import {lireInstallation,lignesInstallation,fonctionBassin} from '../src/aquaponie/installation.ts'
test('AP-01 initialise les capacités et identifie B1 à B4 sans confondre B10',()=>{
 const form=lireInstallation([])
 assert.deepEqual([form.aquaponie_nft,form.aquaponie_pots],['440','144'])
 assert.deepEqual(['B1','b2','Bassin B3','B04','B10'].map(n=>fonctionBassin(n,form)),['Reproducteurs','Pré-grossissement','Grossissement','Juvéniles',null])
})
test('Les réglages enregistrés priment et les seuils restent indépendants',()=>{
 const form=lireInstallation([{key:'aquaponie_pots',value:'0'},{key:'aquaponie_b1_fonction',value:'Nurserie'},{key:'aquaponie_ph_min',value:'6'}])
 const rows=lignesInstallation(form)
 assert.equal(rows.length,6)
 assert.equal(lireInstallation(rows).aquaponie_pots,'0')
 assert.equal(fonctionBassin('B1',lireInstallation(rows)),'Nurserie')
 for(const v of ['','-1','1.5'])assert.throws(()=>lignesInstallation({...form,aquaponie_nft:v}))
})
