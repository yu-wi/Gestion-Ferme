import IconeEau from './IconeEau'
import {useCallback,useEffect,useImperativeHandle,useRef,useState,type Ref} from 'react';
import toast from 'react-hot-toast';
import {supabase} from '../supabaseClient';
import {chargerPages} from '../volailles/chargerPages';
import ActionModal from '../components/ActionModal';
import {dateMartinique,heureMartinique} from './heureMesure';
import {destinationCT1,produitsCircuit,preparerAjoutProduit,trierAjoutsProduits,unitesProduit,type AjoutProduitEau,type FormulaireProduit} from './ajoutsProduits';
const table='aquaponie_product_additions';
const installation='Le journal des produits doit être activé : exécutez supabase/aquaponie-ajouts-produits.sql dans Supabase SQL Editor.';
const messageErreur=(e:unknown)=>{const code=(e as {code?:string})?.code;return ['PGRST205','42P01','PGRST204','42703'].includes(code||'')?installation:e instanceof Error?e.message:'Opération impossible. Réessayez ou actualisez les données.';};
export default function AjoutsProduitsEau({bassins,cuves,onChange,controle,saisieSeule}:{saisieSeule?:boolean;controle?:Ref<import('./ajoutsProduits').ControleAjout>;onChange?:(ajouts:AjoutProduitEau[])=>void;bassins:{id:string;name:string}[];cuves:{id:string;name:string}[]}){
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
  useEffect(()=>{void charger();},[charger]);
  useEffect(()=>{onChange?.(ajouts);},[ajouts,onChange]);

  const ouvrir=(a?:AjoutProduitEau)=>{setAncien(a||null);setErreurForm('');setForm(a?{id:a.id,nom:a.product_name,quantite:String(a.quantity),unite:a.unit,date:a.addition_date,heure:a.addition_time.slice(0,5),cible:a.target_type,cibleId:a.basin_id||a.tank_id||'',notes:a.notes||''}:{id:crypto.randomUUID(),nom:'',quantite:'',unite:'g',date:dateMartinique(),heure:heureMartinique(),cible:'cuve',cibleId:'',notes:''});};
  useImperativeHandle(controle,()=>({ouvrir:(a?:AjoutProduitEau)=>{if(!verrou.current)ouvrir(a);},supprimer:(a:AjoutProduitEau)=>void supprimer(a)}));
  const enregistrer=async()=>{if(!form||verrou.current)return;verrou.current=true;setSaving(true);setErreurForm('');try{
    const saisie = ancien ? form : { ...form, ...destinationCT1(bassins, cuves) };
    const payload=preparerAjoutProduit(saisie,bassins,cuves,ancien);
    const requete=ancien?supabase.from(table).update(payload).eq('id',ancien.id).eq('updated_at',ancien.updated_at):supabase.from(table).upsert(payload,{onConflict:'id'});
    const {data,error}=await requete.select('*').single();if(error)throw error;
    setAjouts(lignes=>trierAjoutsProduits([...lignes.filter(l=>l.id!==data.id),data as AjoutProduitEau]));setForm(null);setErreur('');toast.success(ancien?'Ajout modifié.':'Ajout de produit enregistré.',{id:'ajout-produit-eau'});
  }catch(e){setErreurForm(messageErreur(e));panneau.current?.focus();}finally{verrou.current=false;setSaving(false);}};
  const supprimer=async(a:AjoutProduitEau)=>{if(verrou.current||!window.confirm(`Supprimer l’ajout de ${a.product_name} ?`))return;verrou.current=true;setSaving(true);try{const {error}=await supabase.from(table).delete().eq('id',a.id).eq('updated_at',a.updated_at).select('id').single();if(error)throw error;setAjouts(lignes=>lignes.filter(l=>l.id!==a.id));toast.success('Ajout supprimé.');}catch(e){setErreur(messageErreur(e));}finally{verrou.current=false;setSaving(false);}};
  const visibles=ajouts.filter(a=>(!recherche||`${a.product_name} ${a.target_label}`.toLocaleLowerCase('fr').includes(recherche.toLocaleLowerCase('fr')))&&(!debut||a.addition_date>=debut)&&(!fin||a.addition_date<=fin));
  const changer=(cle:keyof FormulaireProduit,valeur:string)=>setForm(f=>f?{...f,[cle]:valeur}:null);
  if(saisieSeule && !form && !erreur)return null;
  return <section className={saisieSeule?"aqua-quick-product":"water-products"} aria-label="Ajouts de produits dans l’eau">
    {erreur&&<div className="daily-alert" role="alert">{erreur}<button type="button" onClick={()=>void charger()} disabled={loading}>Réessayer</button></div>}
    {!saisieSeule&&<details className="water-products-history"><summary>Historique des ajouts {!loading&&!erreur&&`(${ajouts.length})`}</summary>
      <div className="water-products-filters"><label>Produit ou destination<input type="search" value={recherche} onChange={e=>{setRecherche(e.target.value);setLimite(20);}}/></label><label>À partir du<input type="date" value={debut} onChange={e=>{setDebut(e.target.value);setLimite(20);}}/></label><label>Jusqu’au<input type="date" value={fin} onChange={e=>{setFin(e.target.value);setLimite(20);}}/></label></div>
      {debut&&fin&&debut>fin&&<p role="alert">La date de début doit précéder la date de fin.</p>}
      {loading?<p role="status">Chargement des ajouts…</p>:<>{visibles.slice(0,limite).map(a=><article key={a.id} className="water-product-row"><div><strong>{a.product_name}</strong><span>{a.target_label}</span><small>{a.addition_date.split('-').reverse().join('/')} à {a.addition_time.slice(0,5)}</small>{a.notes&&<p>{a.notes}</p>}</div><b>{Number(a.quantity).toLocaleString('fr-FR',{maximumFractionDigits:20})} {a.unit==='unite'?(Number(a.quantity)===1?'unité':'unités'):a.unit}</b><div className="water-product-actions"><button type="button" disabled={saving} aria-label={`Modifier l’ajout de ${a.product_name}`} onClick={()=>ouvrir(a)}>✎ Modifier</button><button type="button" disabled={saving} aria-label={`Supprimer l’ajout de ${a.product_name}`} onClick={()=>void supprimer(a)}>Supprimer</button></div></article>)}{!visibles.length&&!erreur&&<p>Aucun ajout pour les filtres sélectionnés.</p>}{visibles.length>limite&&<button type="button" onClick={()=>setLimite(n=>n+20)}>Afficher les ajouts suivants</button>}</>}
    </details>}
    {form&&<ActionModal panelRef={panneau} accent="water" size="wide" title={ancien?'Modifier l’ajout de produit':'Enregistrer un ajout de produit'} subtitle={ancien ? ancien.target_label : "Ajout dans CT1"} icon={<IconeEau nom="produit"/>} onClose={()=>setForm(null)} saving={saving} onSave={enregistrer}>
 {erreurForm&&<p className="daily-alert" role="alert">{erreurForm}</p>}
      <fieldset disabled={saving} className="water-product-form">
        <label>Nom du produit
          <select required value={form.nom} onChange={e=>changer('nom',e.target.value)}>
            <option value="" disabled>Choisir un produit</option>
            {ancien && !produitsCircuit.includes(ancien.product_name) && (
              <option value={ancien.product_name}>{ancien.product_name}</option>
            )}
            {produitsCircuit.map(nom=><option key={nom} value={nom}>{nom}</option>)}
          </select>
        </label>
        <div className="water-product-form-pair"><label>Quantité ajoutée<input type="number" inputMode="decimal" min="0" step="any" aria-required="true" value={form.quantite} onChange={e=>changer('quantite',e.target.value)}/></label><label>Unité<select aria-required="true" value={form.unite} onChange={e=>changer('unite',e.target.value)}><option value="">Choisir…</option>{unitesProduit.map(u=><option key={u.valeur} value={u.valeur}>{u.libelle}</option>)}</select></label></div>
        <div className="water-product-form-pair"><label>Date d’ajout<input type="date" aria-required="true" value={form.date} onChange={e=>changer('date',e.target.value)}/></label><label>Heure d’ajout (Martinique)<input type="time" aria-required="true" value={form.heure} onChange={e=>changer('heure',e.target.value)}/></label></div>
      </fieldset>
    </ActionModal>}
  </section>;
}
