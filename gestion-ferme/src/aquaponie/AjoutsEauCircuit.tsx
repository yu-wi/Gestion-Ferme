import IconeEau from './IconeEau';
import {preparerAjoutEauCircuit} from './ajoutsEauCircuit';
import {useCallback,useEffect,useImperativeHandle,useRef,useState,type Ref} from 'react';
import toast from 'react-hot-toast';
import {supabase} from '../supabaseClient';
import {chargerPages} from '../volailles/chargerPages';
import ActionModal from '../components/ActionModal';
import {dateMartinique,heureMartinique} from './heureMesure';
import {trierAjoutsProduits,type AjoutProduitEau,type FormulaireProduit} from './ajoutsProduits';
const table='aquaponie_water_additions';
const installation='Le journal des ajouts d’eau doit être activé : exécutez supabase/aquaponie-ajouts-eau.sql dans Supabase SQL Editor.';
const messageErreur=(e:unknown)=>{const code=(e as {code?:string})?.code;return ['PGRST205','42P01','PGRST204','42703'].includes(code||'')?installation:e instanceof Error?e.message:'Opération impossible. Réessayez ou actualisez les données.';};
export default function AjoutsEauCircuit({onChange,controle,saisieSeule=false}:{saisieSeule?:boolean;controle?:Ref<import('./ajoutsProduits').ControleAjout>;onChange?:(ajouts:AjoutProduitEau[])=>void}){
  const [ajouts,setAjouts]=useState<AjoutProduitEau[]>([]),[loading,setLoading]=useState(true),[erreur,setErreur]=useState('');
  const [form,setForm]=useState<FormulaireProduit|null>(null),[ancien,setAncien]=useState<AjoutProduitEau|null>(null),[saving,setSaving]=useState(false),[erreurForm,setErreurForm]=useState('');
  const [recherche,setRecherche]=useState(''),[debut,setDebut]=useState(''),[fin,setFin]=useState(''),[limite,setLimite]=useState(20);
  const verrou=useRef(false),panneau=useRef<HTMLDivElement>(null);
  const charger=useCallback(async()=>{setLoading(true);setErreur('');try{const rows = trierAjoutsProduits(await chargerPages((a,b)=>supabase.from(table).select('*').order('addition_date',{ascending:false}).order('addition_time',{ascending:false}).order('id').range(a,b)) as AjoutProduitEau[]);
    setAjouts(current => {
      if (!saisieSeule) return rows;
      const ids = new Set(rows.map(row => row.id));
      return trierAjoutsProduits([...rows, ...current.filter(row => !ids.has(row.id))]);
    });
  }catch(e){setErreur(messageErreur(e));}finally{setLoading(false);}},[saisieSeule]);
  useEffect(()=>{if(!saisieSeule || onChange)void charger();},[charger,saisieSeule,onChange]);
  useEffect(()=>{onChange?.(ajouts);},[ajouts,onChange]);

  const ouvrir=(a?:AjoutProduitEau)=>{setAncien(a||null);setErreurForm('');setForm(a?{id:a.id,nom:a.product_name,quantite:String(a.quantity),unite:a.unit,date:a.addition_date,heure:a.addition_time.slice(0,5),cible:a.target_type,cibleId:a.basin_id||a.tank_id||'',notes:a.notes||''}:{id:crypto.randomUUID(),nom:'Eau',quantite:'',unite:'L',date:dateMartinique(),heure:heureMartinique(),cible:'systeme',cibleId:'',notes:''});};
  useImperativeHandle(controle,()=>({ouvrir:(a?:AjoutProduitEau)=>{if(!verrou.current)ouvrir(a);},supprimer:(a:AjoutProduitEau)=>void supprimer(a)}));
  const enregistrer=async()=>{if(!form||verrou.current)return;verrou.current=true;setSaving(true);setErreurForm('');try{
    const payload=preparerAjoutEauCircuit(form);
    const requete=ancien?supabase.from(table).update(payload).eq('id',ancien.id).eq('updated_at',ancien.updated_at):supabase.from(table).upsert(payload,{onConflict:'id'});
    const {data,error}=await requete.select('*').single();if(error)throw error;
    setAjouts(lignes=>trierAjoutsProduits([...lignes.filter(l=>l.id!==data.id),data as AjoutProduitEau]));setForm(null);setErreur('');toast.success(ancien?'Ajout modifié.':'Ajout d’eau enregistré.',{id:'ajout-eau-circuit'});
  }catch(e){setErreurForm(messageErreur(e));panneau.current?.focus();}finally{verrou.current=false;setSaving(false);}};
  const supprimer=async(a:AjoutProduitEau)=>{if(verrou.current||!window.confirm(`Supprimer l’ajout d’eau du ${a.addition_date} à ${a.addition_time.slice(0,5)} ?`))return;verrou.current=true;setSaving(true);try{const {error}=await supabase.from(table).delete().eq('id',a.id).eq('updated_at',a.updated_at).select('id').single();if(error)throw error;setAjouts(lignes=>lignes.filter(l=>l.id!==a.id));toast.success('Ajout supprimé.');}catch(e){setErreur(messageErreur(e));}finally{verrou.current=false;setSaving(false);}};
  const visibles=ajouts.filter(a=>(!recherche||`${a.notes||''} ${a.target_label}`.toLocaleLowerCase('fr').includes(recherche.toLocaleLowerCase('fr')))&&(!debut||a.addition_date>=debut)&&(!fin||a.addition_date<=fin));
  const changer=(cle:keyof FormulaireProduit,valeur:string)=>setForm(f=>f?{...f,[cle]:valeur}:null);
  if(saisieSeule && !form && !erreur)return null;
  return <section className="water-products" aria-label="Ajouts d’eau dans le circuit">
    {erreur&&<div className="daily-alert" role="alert">{erreur}<button type="button" onClick={()=>void charger()} disabled={loading}>Réessayer</button></div>}
    {!saisieSeule && <details className="water-products-history"><summary>Historique des ajouts d’eau {!loading&&!erreur&&`(${ajouts.length})`}</summary>
      <div className="water-products-filters"><label>Observation<input type="search" value={recherche} onChange={e=>{setRecherche(e.target.value);setLimite(20);}}/></label><label>À partir du<input type="date" value={debut} onChange={e=>{setDebut(e.target.value);setLimite(20);}}/></label><label>Jusqu’au<input type="date" value={fin} onChange={e=>{setFin(e.target.value);setLimite(20);}}/></label></div>
      {debut&&fin&&debut>fin&&<p role="alert">La date de début doit précéder la date de fin.</p>}
      {loading?<p role="status">Chargement des ajouts…</p>:<>{visibles.slice(0,limite).map(a=><article key={a.id} className="water-product-row"><div><strong>{a.product_name}</strong><span>{a.target_label}</span><small>{a.addition_date.split('-').reverse().join('/')} à {a.addition_time.slice(0,5)}</small>{a.notes&&<p>{a.notes}</p>}</div><b>{Number(a.quantity).toLocaleString('fr-FR',{maximumFractionDigits:20})} {a.unit==='unite'?(Number(a.quantity)===1?'unité':'unités'):a.unit}</b><div className="water-product-actions"><button type="button" disabled={saving} aria-label={`Modifier l’ajout d’eau du ${a.addition_date}`} onClick={()=>ouvrir(a)}>✎ Modifier</button><button type="button" disabled={saving} aria-label={`Supprimer l’ajout d’eau du ${a.addition_date}`} onClick={()=>void supprimer(a)}>Supprimer</button></div></article>)}{!visibles.length&&!erreur&&<p>Aucun ajout pour les filtres sélectionnés.</p>}{visibles.length>limite&&<button type="button" onClick={()=>setLimite(n=>n+20)}>Afficher les ajouts suivants</button>}</>}
    </details>}
    {form&&<ActionModal panelRef={panneau} accent="water" size="standard" title={ancien?'Modifier l’ajout d’eau':'Enregistrer un ajout d’eau'} subtitle="Indiquez la quantité réellement ajoutée." icon={<IconeEau nom="goutte"/>} onClose={()=>setForm(null)} saving={saving} onSave={enregistrer}>
 {erreurForm&&<p className="daily-alert" role="alert">{erreurForm}</p>}
      <fieldset disabled={saving} className="water-product-form"><label>Quantité d’eau ajoutée (L)<input type="number" inputMode="decimal" min="0" step="any" aria-required="true" value={form.quantite} onChange={e=>changer('quantite',e.target.value)}/></label>
        <div className="water-product-form-pair"><label>Date d’ajout<input type="date" aria-required="true" value={form.date} onChange={e=>changer('date',e.target.value)}/></label><label>Heure d’ajout (Martinique)<input type="time" aria-required="true" value={form.heure} onChange={e=>changer('heure',e.target.value)}/></label></div>
      </fieldset>
    </ActionModal>}
  </section>;
}
