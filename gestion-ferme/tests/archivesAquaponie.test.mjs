import test from 'node:test'
import assert from 'node:assert/strict'
import {annual} from '../src/aquaponie/bilanAnnuel.ts'
import {sourcesAnalyseEau,analyserEau,couleursEau} from '../src/aquaponie/analyseEau.ts'
import {ongletsAquaponie} from '../src/aquaponie/navigationAquaponie.ts'
const sources=sourcesAnalyseEau([{id:'b',name:'B1'}],[{id:'b',name:'CT1'}],[])
const row=(kind,item,day='2025-12-31')=>({kind,item,day})
test('Archives après Récoltes, bornes inclusives et exclusives sans modifier les sources',()=>{
 assert.deepEqual(ongletsAquaponie.slice(-2).map(o=>o.id),['recoltes','archives'])
 const events=[row('volume',{quantity:10},'2025-01-01'),row('volume',{quantity:14}),row('volume',{quantity:20},'2026-01-01')]
 const initial=structuredClone(events)
 const b=annual(2025,events,sources)
 assert.equal(b.cards[2][1],24)
 assert.equal(b.summary[0].rows[5][1],2)
 assert.equal(b.monthly[0].volume,10)
 assert.equal(b.monthly[1].volume,undefined)
 assert.equal(b.monthly[11].volume,14)
 assert.equal(annual(2026,events,sources).cards[2][1],20)
 assert.deepEqual(events,initial)
})
test('Séparation des points et valeurs absentes, vrais zéros conservés',()=>{
 const b=annual(2025,[row('water',{basin_id:'b',ph:6}),row('water',{basin_id:'b',ph:8}),row('water',{basin_id:'b',ph:null}),row('water',{target_type:'cuve',tank_id:'b',conductivity:0})],sources)
 assert.deepEqual(b.monthly[11].readings[0].ph,{mean:7,min:6,max:8,n:2,total:14})
 assert.equal(b.monthly[11].readings[1].conductivity.mean,0)
 assert.equal(b.monthly[11].readings[0].conductivity,null)
 assert.equal(b.points[1].color,couleursEau[1])
})
test('Pas de cumul entre unités ou destinations, ni de mouvement déduit des effectifs',()=>{
 const b=annual(2025,[...['kg','g','kg'].map((unit,i)=>row('product',{unit,quantity:1,product_name:'X',target_label:String(i)})),row('fish',{quantity:16}),row('fish',{quantity:14})],sources)
 assert.deepEqual(b.summary[2].rows,[['X','kg',2,2],['X','g',1,1]])
 assert.equal(b.summary[3].rows.length,3)
 assert.equal(b.history[3].rows.length,2)
 assert.equal(b.history[4].rows.length,0)
})
test('La courbe courante accepte des relevés des deux exercices',()=>{
 const rows=['2025-12-31','2026-01-01'].map((d,i)=>({id:String(i),basin_id:'b',measure_date:d,measure_time:'10:00',ph:7}))
 assert.equal(analyserEau(rows,sources,['b'],'ph','2026-01-01','semaine').nbPoints,2)
})
