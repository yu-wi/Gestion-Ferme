import { ActionIcon } from '../components/ActionButton';
import PageHeader from '../components/PageHeader';
import Poissons from '../aquaponie/Poissons';
import AjoutsEauCircuit from '../aquaponie/AjoutsEauCircuit';
import {useSearchParams} from 'react-router-dom';
import {ongletAquaponie,type AquaTab} from '../aquaponie/navigationAquaponie';
import ResumeAquaponie from '../aquaponie/ResumeAquaponie';
import IconeEau, {type NomIconeEau} from '../aquaponie/IconeEau';
import { useSeuilsEau } from '../aquaponie/useSeuilsEau';
import type { AjoutProduitEau } from '../aquaponie/ajoutsProduits';
import AjoutsProduitsEau from '../aquaponie/AjoutsProduitsEau';
import AnalyseEau from '../aquaponie/AnalyseEau';
import { chargerPages } from '../volailles/chargerPages';
import { heureMesureValide, trierMesuresEau, heureMartinique, dateMartinique } from '../aquaponie/heureMesure';
import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import toast from "react-hot-toast";
import ModalCloseButton from "../components/ModalCloseButton";
import { supabase } from "../supabaseClient";
import { formatDateCourte, formatNombre } from "../outils/formatNombre";

type BasinStatus = "stable" | "surveillance" | "probleme";
type CultureStatus = "semis" | "croissance" | "pret" | "recolte";
type HarvestDestination = "vente" | "autoconsommation" | "perte";
type WaterTargetType = "bassin" | "cuve";

type Basin = {
  id: string;
  name: string;
  species: string;
  fish_count: number;
  water_capacity_l: number | null;
  water_current_l: number | null;
  status: BasinStatus;
  notes: string | null;
  created_at: string;
};

type WaterMeasure = {
  id: string;
  basin_id: string | null;
  tank_id: string | null;
  target_type: WaterTargetType;
  measure_date: string;
  measure_time?: string | null;
  temperature_c: number | null;
  ph: number | null;
  no2: number | null;
  no3: number | null;
  conductivity: number | null;
  oxygen_mg_l: number | null;
  notes: string | null;
};

type WaterTank = {
  id: string;
  name: string;
  water_capacity_l: number | null;
  water_current_l: number | null;
  notes: string | null;
  created_at: string;
};

type AquaCulture = {
  id: string;
  name: string;
  variety: string | null;
  location: string | null;
  planted_at: string;
  expected_harvest_at: string | null;
  quantity: number | null;
  growth_percent: number;
  status: CultureStatus;
  notes: string | null;
};

type Harvest = {
  id: string;
  culture_id: string | null;
  harvest_date: string;
  weight_kg: number;
  destination: HarvestDestination;
  value_eur: number | null;
  notes: string | null;
};

const todayIso = () => new Date().toISOString().split("T")[0];
const statusLabel: Record<BasinStatus, string> = {
  stable: "Stable",
  surveillance: "À surveiller",
  probleme: "Problème",
};
const cultureStatusLabel: Record<CultureStatus, string> = {
  semis: "Semis",
  croissance: "Croissance",
  pret: "Prêt à récolter",
  recolte: "Récolté",
};
const destinationLabel: Record<HarvestDestination, string> = {
  vente: "Vente",
  autoconsommation: "Autoconsommation",
  perte: "Perte",
};

const emptyBasinForm = {
  name: "",
  species: "",
  fish_count: "",
  water_capacity_l: "",
  water_current_l: "",
  status: "stable" as BasinStatus,
  notes: "",
};

const emptyMeasureForm = {
  target_type: "bassin" as WaterTargetType,
  basin_id: "",
  tank_id: "",
  measure_date: dateMartinique(),
  measure_time: "",
  temperature_c: "",
  ph: "",
  conductivity: "",
  notes: "",
};

const emptyTankForm = {
  name: "",
  water_capacity_l: "",
  water_current_l: "",
  notes: "",
};

const emptyCultureForm = {
  name: "",
  variety: "",
  location: "",
  planted_at: todayIso(),
  expected_harvest_at: "",
  quantity: "",
  status: "croissance" as CultureStatus,
  notes: "",
};

const emptyHarvestForm = {
  culture_id: "",
  harvest_date: todayIso(),
  weight_kg: "",
  destination: "vente" as HarvestDestination,
  value_eur: "",
  notes: "",
};

const toNumberOrNull = (value: string) => {
  if (value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

export default function Aquaponie() {
  const {seuils,loading:seuilsLoading,erreur:seuilsErreur,charger:chargerSeuils}=useSeuilsEau();
  const [searchParams,setSearchParams]=useSearchParams();
  const activeTab=ongletAquaponie(searchParams.toString());
  const setActiveTab=(onglet:AquaTab)=>setSearchParams(anciens=>{const suivants=new URLSearchParams(anciens);if(onglet==='resume')suivants.delete('onglet');else suivants.set('onglet',onglet);return suivants;});
  const [bassins, setBassins] = useState<Basin[]>([]);
  const [cuves, setCuves] = useState<WaterTank[]>([]);
  const formulaireEau=useRef<{ouvrir:()=>void}>(null);
  const [ajoutsEau,setAjoutsEau]=useState<AjoutProduitEau[]>([]);
  const [eauResumeErreur,setEauResumeErreur]=useState('');
  const formulaireProduit=useRef<{ouvrir:()=>void}>(null);
  const [produitsResumeErreur,setProduitsResumeErreur]=useState('');
  const [ajoutsProduits, setAjoutsProduits] = useState<AjoutProduitEau[]>([]);
  const [mesures, setMesures] = useState<WaterMeasure[]>([]);
  const [cultures, setCultures] = useState<AquaCulture[]>([]);
  const [recoltes, setRecoltes] = useState<Harvest[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [databaseReady, setDatabaseReady] = useState(true);
  const [modal, setModal] = useState<null | "bassin" | "cuve" | "mesure" | "culture" | "recolte">(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [basinForm, setBasinForm] = useState(emptyBasinForm);
  const [tankForm, setTankForm] = useState(emptyTankForm);
  const [measureForm, setMeasureForm] = useState(emptyMeasureForm);
  const [cultureForm, setCultureForm] = useState(emptyCultureForm);
  const [harvestForm, setHarvestForm] = useState(emptyHarvestForm);

  const chargerAquaponie = async () => {
    setLoading(true);
    const [basinResult, tankResult, measureResult, cultureResult, harvestResult] = await Promise.all([
      supabase.from("aquaponie_basins").select("*").order("created_at", { ascending: false }),
      supabase.from("aquaponie_tanks").select("*").order("created_at", { ascending: false }),
      chargerPages((debut, fin) => supabase.from("aquaponie_water_measures").select("*").order("measure_date", { ascending: false }).order("id").range(debut, fin)).then(data => ({data,error:null}), error => ({data:[],error})),
      supabase.from("aquaponie_cultures").select("*").order("planted_at", { ascending: false }),
      supabase.from("aquaponie_harvests").select("*").order("harvest_date", { ascending: false }).limit(200),
    ]);

    const errors = [basinResult.error, tankResult.error, measureResult.error, cultureResult.error, harvestResult.error].filter(Boolean);
    if (errors.length) {
      console.error("Erreur chargement aquaponie :", errors);
      setDatabaseReady(false);
      setBassins([]);
      setCuves([]);
      setMesures([]);
      setCultures([]);
      setRecoltes([]);
    } else {
      setDatabaseReady(true);
      setBassins((basinResult.data || []) as Basin[]);
      setCuves((tankResult.data || []) as WaterTank[]);
      setMesures(trierMesuresEau((measureResult.data || []) as WaterMeasure[]));
      setCultures((cultureResult.data || []) as AquaCulture[]);
      setRecoltes((harvestResult.data || []) as Harvest[]);
    }
    setLoading(false);
  };

  useEffect(() => {
    chargerAquaponie();
  }, []);

  useEffect(()=>{if(activeTab!=="resume")return;let annule=false;chargerPages((a,b)=>supabase.from('aquaponie_product_additions').select('*').order('addition_date',{ascending:false}).order('id').range(a,b)).then(data=>{if(!annule){setAjoutsProduits(data as AjoutProduitEau[]);setProduitsResumeErreur('');}},()=>{if(!annule)setProduitsResumeErreur('Ajouts de produits indisponibles. Actualisez la page pour réessayer.');});return()=>{annule=true;};},[activeTab]);
  useEffect(()=>{if(activeTab!=="resume")return;let annule=false;chargerPages((a,b)=>supabase.from('aquaponie_water_additions').select('*').order('addition_date',{ascending:false}).order('id').range(a,b)).then(data=>{if(!annule){setAjoutsEau(data as AjoutProduitEau[]);setEauResumeErreur('');}},()=>{if(!annule)setEauResumeErreur('Journal d’eau à activer avec supabase/aquaponie-ajouts-eau.sql, ou connexion à vérifier.');});return()=>{annule=true;};},[activeTab]);

  const basinById = useMemo(() => new Map(bassins.map((bassin) => [bassin.id, bassin])), [bassins]);
  const tankById = useMemo(() => new Map(cuves.map((cuve) => [cuve.id, cuve])), [cuves]);
  const cultureById = useMemo(() => new Map(cultures.map((culture) => [culture.id, culture])), [cultures]);
  const latestMeasure = mesures[0];
  const activeCultures = cultures.filter((culture) => culture.status !== "recolte");

  const closeModal = () => {
    setModal(null);
    setEditingId(null);
  };

  const openBasin = (bassin?: Basin) => {
    if (bassin) {
      setEditingId(bassin.id);
      setBasinForm({
        name: bassin.name,
        species: bassin.species,
        fish_count: String(bassin.fish_count || ""),
        water_capacity_l: bassin.water_capacity_l == null ? "" : String(bassin.water_capacity_l),
        water_current_l: bassin.water_current_l == null ? "" : String(bassin.water_current_l),
        status: bassin.status,
        notes: bassin.notes || "",
      });
    } else {
      setEditingId(null);
      setBasinForm(emptyBasinForm);
    }
    setModal("bassin");
  };

  const openTank = (cuve?: WaterTank) => {
    if (cuve) {
      setEditingId(cuve.id);
      setTankForm({
        name: cuve.name,
        water_capacity_l: cuve.water_capacity_l == null ? "" : String(cuve.water_capacity_l),
        water_current_l: cuve.water_current_l == null ? "" : String(cuve.water_current_l),
        notes: cuve.notes || "",
      });
    } else {
      setEditingId(null);
      setTankForm(emptyTankForm);
    }
    setModal("cuve");
  };

  const openMeasure = (measure?: WaterMeasure) => {
    if (measure) {
      setEditingId(measure.id);
      setMeasureForm({
        target_type: measure.target_type || (measure.tank_id ? "cuve" : "bassin"),
        basin_id: measure.basin_id || "",
        tank_id: measure.tank_id || "",
        measure_date: measure.measure_date,
        measure_time: measure.measure_time?.slice(0,5) || "",
        temperature_c: measure.temperature_c == null ? "" : String(measure.temperature_c),
        ph: measure.ph == null ? "" : String(measure.ph),
        conductivity: measure.conductivity == null ? "" : String(measure.conductivity),
        notes: measure.notes || "",
      });
    } else {
      setEditingId(null);
      setMeasureForm({ ...emptyMeasureForm, measure_date: dateMartinique(), measure_time: heureMartinique(), basin_id: bassins[0]?.id || "", tank_id: cuves[0]?.id || "" });
    }
    setModal("mesure");
  };

  const openCulture = (culture?: AquaCulture) => {
    if (culture) {
      setEditingId(culture.id);
      setCultureForm({
        name: culture.name,
        variety: culture.variety || "",
        location: culture.location || "",
        planted_at: culture.planted_at,
        expected_harvest_at: culture.expected_harvest_at || "",
        quantity: culture.quantity == null ? "" : String(culture.quantity),
        status: culture.status,
        notes: culture.notes || "",
      });
    } else {
      setEditingId(null);
      setCultureForm(emptyCultureForm);
    }
    setModal("culture");
  };

  const openHarvest = (harvest?: Harvest, cultureId?: string) => {
    if (harvest) {
      setEditingId(harvest.id);
      setHarvestForm({
        culture_id: harvest.culture_id || "",
        harvest_date: harvest.harvest_date,
        weight_kg: String(harvest.weight_kg || ""),
        destination: harvest.destination,
        value_eur: harvest.value_eur == null ? "" : String(harvest.value_eur),
        notes: harvest.notes || "",
      });
    } else {
      setEditingId(null);
      setHarvestForm({ ...emptyHarvestForm, culture_id: cultureId || activeCultures[0]?.id || "" });
    }
    setModal("recolte");
  };

  const saveBasin = async () => {
    if (!basinForm.name.trim()) {
      toast.error("Ajoutez le nom du bassin.");
      return;
    }
    setSaving(true);
    const payload = {
      name: basinForm.name.trim(),
      species: basinForm.species.trim() || "Non renseigné",
      fish_count: Number(basinForm.fish_count) || 0,
      water_capacity_l: toNumberOrNull(basinForm.water_capacity_l),
      water_current_l: toNumberOrNull(basinForm.water_current_l),
      status: basinForm.status,
      notes: basinForm.notes.trim() || null,
    };
    const request = editingId
      ? supabase.from("aquaponie_basins").update(payload).eq("id", editingId).select().single()
      : supabase.from("aquaponie_basins").insert(payload).select().single();
    const { data, error } = await request;
    setSaving(false);
    if (error) {
      toast.error("Le bassin n'a pas pu être enregistré.");
      return;
    }
    setBassins((current) => editingId ? current.map((item) => item.id === editingId ? data as Basin : item) : [data as Basin, ...current]);
    toast.success(editingId ? "Bassin modifié." : "Bassin ajouté.");
    closeModal();
  };

  const saveTank = async () => {
    if (!tankForm.name.trim()) {
      toast.error("Ajoutez le nom de la cuve.");
      return;
    }
    setSaving(true);
    const payload = {
      name: tankForm.name.trim(),
      water_capacity_l: toNumberOrNull(tankForm.water_capacity_l),
      water_current_l: toNumberOrNull(tankForm.water_current_l),
      notes: tankForm.notes.trim() || null,
    };
    const request = editingId
      ? supabase.from("aquaponie_tanks").update(payload).eq("id", editingId).select().single()
      : supabase.from("aquaponie_tanks").insert(payload).select().single();
    const { data, error } = await request;
    setSaving(false);
    if (error) {
      toast.error("La cuve n'a pas pu être enregistrée.");
      return;
    }
    setCuves((current) => editingId ? current.map((item) => item.id === editingId ? data as WaterTank : item) : [data as WaterTank, ...current]);
    toast.success(editingId ? "Cuve modifiée." : "Cuve ajoutée.");
    closeModal();
  };

  const saveMeasure = async () => {
    if (saving) return;
    if (!measureForm.measure_date || !heureMesureValide(measureForm.measure_time)) {
      toast.error("Ajoutez une date et une heure de mesure valides.");
      return;
    }
    setSaving(true);
    const payload = {
      target_type: measureForm.target_type,
      basin_id: measureForm.target_type === "bassin" ? measureForm.basin_id || null : null,
      tank_id: measureForm.target_type === "cuve" ? measureForm.tank_id || null : null,
      measure_date: measureForm.measure_date,
      measure_time: measureForm.measure_time,
      temperature_c: toNumberOrNull(measureForm.temperature_c),
      ph: toNumberOrNull(measureForm.ph),
      conductivity: toNumberOrNull(measureForm.conductivity),
      notes: measureForm.notes.trim() || null,
    };
    const request = editingId
      ? supabase.from("aquaponie_water_measures").update(payload).eq("id", editingId).select().single()
      : supabase.from("aquaponie_water_measures").insert(payload).select().single();
    const { data, error } = await request;
    setSaving(false);
    if (error) {
      toast.error(error.code === 'PGRST204' || error.code === '42703' ? "Le champ heure doit être activé : exécutez supabase/aquaponie-heure-mesure.sql dans Supabase SQL Editor." : "La mesure n'a pas pu être enregistrée.");
      return;
    }
    setMesures((current) => trierMesuresEau(editingId ? current.map((item) => item.id === editingId ? data as WaterMeasure : item) : [data as WaterMeasure, ...current]));
    toast.success(editingId ? "Mesure modifiée." : "Mesure enregistrée.");
    closeModal();
  };

  const saveCulture = async () => {
    if (!cultureForm.name.trim() || !cultureForm.planted_at) {
      toast.error("Ajoutez la culture et la date de plantation.");
      return;
    }
    setSaving(true);
    const payload = {
      name: cultureForm.name.trim(),
      variety: cultureForm.variety.trim() || null,
      location: cultureForm.location.trim() || null,
      planted_at: cultureForm.planted_at,
      expected_harvest_at: cultureForm.expected_harvest_at || null,
      quantity: toNumberOrNull(cultureForm.quantity),
      growth_percent: editingId ? cultures.find((culture) => culture.id === editingId)?.growth_percent || 0 : 0,
      status: cultureForm.status,
      notes: cultureForm.notes.trim() || null,
    };
    const request = editingId
      ? supabase.from("aquaponie_cultures").update(payload).eq("id", editingId).select().single()
      : supabase.from("aquaponie_cultures").insert(payload).select().single();
    const { data, error } = await request;
    setSaving(false);
    if (error) {
      toast.error("La culture n'a pas pu être enregistrée.");
      return;
    }
    setCultures((current) => editingId ? current.map((item) => item.id === editingId ? data as AquaCulture : item) : [data as AquaCulture, ...current]);
    toast.success(editingId ? "Culture modifiée." : "Culture ajoutée.");
    closeModal();
  };

  const saveHarvest = async () => {
    if (!harvestForm.harvest_date || !harvestForm.weight_kg.trim()) {
      toast.error("Ajoutez la date et le poids récolté.");
      return;
    }
    setSaving(true);
    const payload = {
      culture_id: harvestForm.culture_id || null,
      harvest_date: harvestForm.harvest_date,
      weight_kg: Number(harvestForm.weight_kg) || 0,
      destination: harvestForm.destination,
      value_eur: toNumberOrNull(harvestForm.value_eur),
      notes: harvestForm.notes.trim() || null,
    };
    const request = editingId
      ? supabase.from("aquaponie_harvests").update(payload).eq("id", editingId).select().single()
      : supabase.from("aquaponie_harvests").insert(payload).select().single();
    const { data, error } = await request;
    setSaving(false);
    if (error) {
      toast.error("La récolte n'a pas pu être enregistrée.");
      return;
    }
    setRecoltes((current) => editingId ? current.map((item) => item.id === editingId ? data as Harvest : item) : [data as Harvest, ...current]);
    toast.success(editingId ? "Récolte modifiée." : "Récolte enregistrée.");
    closeModal();
  };

  const deleteRow = async (table: string, id: string, label: string, setter: (id: string) => void) => {
    if (!window.confirm(`Supprimer ${label} ?`)) return;
    const { error } = await supabase.from(table).delete().eq("id", id);
    if (error) {
      toast.error("La suppression n'a pas pu être effectuée.");
      return;
    }
    setter(id);
    toast.success("Suppression effectuée.");
  };

  if (loading) return <div className="dashboard-loading">Chargement de l'aquaponie...</div>;

  const entetes = {
    resume: ['Résumé aquaponie', 'Vue d’ensemble de votre système aquaponique.', 'goutte'],
    parametres: ['Paramètres eau', 'Suivez les mesures et la qualité de l’eau.', 'produit'],
    poissons: ['Lots de poissons', 'Suivez les effectifs et la croissance des poissons.', 'poisson'],
    bassins: ['Bassins aquaponie', 'Consultez les bassins et leurs caractéristiques.', 'bassin'],
    cuves: ['Cuves aquaponie', 'Suivez les cuves de votre installation.', 'cuve'],
    cultures: ['Cultures aquaponie', 'Suivez les plantations et leur développement.', 'plante'],
    recoltes: ['Récoltes aquaponie', 'Consultez les quantités récoltées par culture.', 'recolte'],
  } as const;
  const [titre, description, icone] = entetes[activeTab];

  return (
    <div className="aquaponie-page">

      <nav className="poultry-tabs aquaponie-tabs aquaponie-navigation" aria-label="Sections aquaponie">
        <button type="button" className={activeTab === "resume" ? "poultry-tab-active" : ""} onClick={() => setActiveTab("resume")}>Résumé</button>
        <button type="button" className={activeTab === "parametres" ? "poultry-tab-active" : ""} onClick={() => setActiveTab("parametres")}>Paramètres eau</button>
        <button type="button" className={activeTab === "poissons" ? "poultry-tab-active" : ""} onClick={() => setActiveTab("poissons")}>Poissons</button>
        <button type="button" className={activeTab === "bassins" ? "poultry-tab-active" : ""} onClick={() => setActiveTab("bassins")}>Bassins</button>
        <button type="button" className={activeTab === "cuves" ? "poultry-tab-active" : ""} onClick={() => setActiveTab("cuves")}>Cuves</button>
        <button type="button" className={activeTab === "cultures" ? "poultry-tab-active" : ""} onClick={() => setActiveTab("cultures")}>Cultures</button>
        <button type="button" className={activeTab === "recoltes" ? "poultry-tab-active" : ""} onClick={() => setActiveTab("recoltes")}>Récoltes</button>
      </nav>

      <PageHeader icon={icone} title={titre} subtitle={description}>
        {activeTab === "resume" && (
          <>
            <button type="button" onClick={() => openMeasure()}>
              <ActionIcon name="add" /> Mesure eau
            </button>
            <button type="button" onClick={() => openCulture()}>
              <ActionIcon name="add" /> Culture
            </button>
          </>
        )}
      </PageHeader>


      {!databaseReady && (
        <section className="aquaponie-setup">
          Exécutez <strong>supabase/aquaponie-suivi.sql</strong> dans Supabase pour activer cette page.
        </section>
      )}

      {activeTab === "resume" && <ResumeAquaponie cuves={cuves} ajoutsEau={ajoutsEau} bassins={bassins} mesures={mesures} cultures={activeCultures} ajouts={ajoutsProduits} seuils={seuils} loading={seuilsLoading} erreur={seuilsErreur} onRecharger={()=>void chargerSeuils()} onBassins={()=>setActiveTab('bassins')} onMesure={id=>{openMeasure();setMeasureForm(f=>({...f,target_type:'bassin',basin_id:id}));}} onCulture={()=>openCulture()} renderCulture={id=>{const c=activeCultures.find(c=>c.id===id);return c?<CultureCard culture={c} onEdit={()=>openCulture(c)}/>:null;}} produitsErreur={[produitsResumeErreur,eauResumeErreur].filter(Boolean).join(' ')}/>}

      {activeTab === "poissons" && <Poissons bassins={bassins}/>}

      {activeTab === "bassins" && (
        <section className="aquaponie-panel">
          <PanelHeading title="Bassins" action="Ajouter un bassin" onClick={() => openBasin()} />
          <div className="aquaponie-table-wrap">
            <table className="aquaponie-table">
              <thead><tr><th>Bassin</th><th>Espèce</th><th>Poissons</th><th>Capacité eau</th><th>Eau réelle</th><th>État</th><th>Actions</th></tr></thead>
              <tbody>
                {bassins.map((bassin) => (
                  <tr key={bassin.id}>
                    <td>{bassin.name}</td>
                    <td>{bassin.species}</td>
                    <td>{formatNombre(bassin.fish_count)}</td>
                    <td>{bassin.water_capacity_l == null ? "–" : `${formatNombre(Number(bassin.water_capacity_l))} L`}</td>
                    <td>{bassin.water_current_l == null ? "–" : `${formatNombre(Number(bassin.water_current_l))} L`}</td>
                    <td><span className={`aquaponie-status aquaponie-status-${bassin.status}`}>{statusLabel[bassin.status]}</span></td>
                    <td><RowActions onEdit={() => openBasin(bassin)} onDelete={() => deleteRow("aquaponie_basins", bassin.id, "ce bassin", (id) => setBassins((current) => current.filter((item) => item.id !== id)))} /></td>
                  </tr>
                ))}
                {!bassins.length && <tr><td colSpan={7}><EmptyState label="Aucun bassin enregistré." /></td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {activeTab === "cuves" && (
        <section className="aquaponie-panel">
          <PanelHeading title="Cuves et citernes" action="Ajouter une cuve" onClick={() => openTank()} />
          <div className="aquaponie-table-wrap">
            <table className="aquaponie-table">
              <thead><tr><th>Cuve</th><th>Capacité eau</th><th>Eau réelle</th><th>Notes</th><th>Actions</th></tr></thead>
              <tbody>
                {cuves.map((cuve) => (
                  <tr key={cuve.id}>
                    <td>{cuve.name}</td>
                    <td>{cuve.water_capacity_l == null ? "–" : `${formatNombre(Number(cuve.water_capacity_l))} L`}</td>
                    <td>{cuve.water_current_l == null ? "–" : `${formatNombre(Number(cuve.water_current_l))} L`}</td>
                    <td>{cuve.notes || "–"}</td>
                    <td><RowActions onEdit={() => openTank(cuve)} onDelete={() => deleteRow("aquaponie_tanks", cuve.id, "cette cuve", (id) => setCuves((current) => current.filter((item) => item.id !== id)))} /></td>
                  </tr>
                ))}
                {!cuves.length && <tr><td colSpan={5}><EmptyState label="Aucune cuve enregistrée." /></td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {activeTab === "parametres" && (
        <section className="water-parameters-page">
          <div className="water-latest-panel"><div className="water-latest-title"><span aria-hidden="true"><IconeEau nom="releve"/></span><div><h2>Dernier relevé</h2><p><IconeEau nom="calendrier"/> {latestMeasure?`${latestMeasure.measure_date.split('-').reverse().join('/')} à ${latestMeasure.measure_time?.slice(0,5)||'heure non renseignée'}`:'Aucun relevé enregistré'}</p></div></div>
          <div className="aquaponie-last-measure">
            <MeasureValue icone="temperature" label="Température" value={latestMeasure?.temperature_c} suffix="°C" />
            <MeasureValue icone="produit" label="pH" value={latestMeasure?.ph} />
            <MeasureValue icone="ec" label="EC" value={latestMeasure?.conductivity} />
          </div><button type="button" className="water-new-measure" onClick={()=>openMeasure()}><IconeEau nom="plus"/> Enregistrer une mesure</button></div>
          <AnalyseEau cuves={cuves} ajoutsEau={ajoutsEau} onAjouterEau={()=>formulaireEau.current?.ouvrir()} onAjouterProduit={()=>formulaireProduit.current?.ouvrir()} onSupprimer={id=>void deleteRow("aquaponie_water_measures",id,"cette mesure",idSupprime=>setMesures(lignes=>lignes.filter(m=>m.id!==idSupprime)))} ajouts={ajoutsProduits} mesures={mesures} bassins={bassins} onModifier={id=>{const mesure=mesures.find(m=>m.id===id);if(mesure)openMeasure(mesure);}}/>
          <AjoutsProduitsEau controle={formulaireProduit} bassins={bassins} cuves={cuves} onChange={setAjoutsProduits}/>
          <AjoutsEauCircuit controle={formulaireEau} onChange={setAjoutsEau}/>
          <details className="aquaponie-measure-timeline aquaponie-releves-details">
            <summary>Derniers relevés ({Math.min(mesures.length, 8)})</summary>
            {mesures.slice(0, 8).map((mesure) => (
              <article key={mesure.id} className="aquaponie-measure-row">
                <div>
                  <strong>{formatDateCourte(new Date(`${mesure.measure_date}T00:00:00`))} · {mesure.measure_time?.slice(0,5) || "Heure non renseignée"}</strong>
                  <small>
                    {mesure.target_type === "cuve" ? "Cuve" : "Bassin"} · {mesure.target_type === "cuve" ? (mesure.tank_id ? tankById.get(mesure.tank_id)?.name || "Cuve" : "Toutes les cuves") : (mesure.basin_id ? basinById.get(mesure.basin_id)?.name || "Bassin" : "Tous les bassins")}
                  </small>
                </div>
                <p>
                  <span>Temp. {mesure.temperature_c ?? "–"}</span>
                  <span>pH {mesure.ph ?? "–"}</span><span>EC {mesure.conductivity ?? "–"}</span>
                </p>
                <RowActions onEdit={() => openMeasure(mesure)} onDelete={() => deleteRow("aquaponie_water_measures", mesure.id, "cette mesure", (id) => setMesures((current) => current.filter((item) => item.id !== id)))} />
              </article>
            ))}
            {!mesures.length && <EmptyState label="Aucune mesure enregistrée." />}
          </details>
        </section>
      )}

      {activeTab === "cultures" && (
        <section className="aquaponie-panel">
          <PanelHeading title="Cultures en cours" action="Ajouter une culture" onClick={() => openCulture()} />
          <div className="aquaponie-culture-grid">
            {cultures.map((culture) => (
              <article key={culture.id} className="aquaponie-culture-card">
                <CultureCard culture={culture} onEdit={() => openCulture(culture)} />
                <div className="aquaponie-card-actions">
                  <button type="button" onClick={() => openHarvest(undefined, culture.id)}>Récolter</button>
                  <button type="button" onClick={() => openCulture(culture)}>Modifier</button>
                  <button type="button" onClick={() => deleteRow("aquaponie_cultures", culture.id, "cette culture", (id) => setCultures((current) => current.filter((item) => item.id !== id)))}>Supprimer</button>
                </div>
              </article>
            ))}
            {!cultures.length && <EmptyState label="Aucune culture enregistrée." />}
          </div>
        </section>
      )}

      {activeTab === "recoltes" && (
        <section className="aquaponie-panel">
          <PanelHeading title="Récoltes" action="Saisir une récolte" onClick={() => openHarvest()} />
          <div className="aquaponie-table-wrap">
            <table className="aquaponie-table">
              <thead><tr><th>Date</th><th>Culture</th><th>Poids</th><th>Destination</th><th>Valeur</th><th>Actions</th></tr></thead>
              <tbody>
                {recoltes.map((recolte) => (
                  <tr key={recolte.id}>
                    <td>{formatDateCourte(new Date(`${recolte.harvest_date}T00:00:00`))}</td>
                    <td>{recolte.culture_id ? cultureById.get(recolte.culture_id)?.name || "Culture" : "Non liée"}</td>
                    <td>{formatNombre(recolte.weight_kg, 2)} kg</td>
                    <td>{destinationLabel[recolte.destination]}</td>
                    <td>{recolte.value_eur == null ? "–" : `${formatNombre(recolte.value_eur, 2)} €`}</td>
                    <td><RowActions onEdit={() => openHarvest(recolte)} onDelete={() => deleteRow("aquaponie_harvests", recolte.id, "cette récolte", (id) => setRecoltes((current) => current.filter((item) => item.id !== id)))} /></td>
                  </tr>
                ))}
                {!recoltes.length && <tr><td colSpan={6}><EmptyState label="Aucune récolte enregistrée." /></td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {modal === "bassin" && (
        <AquaModal title={editingId ? "Modifier le bassin" : "Ajouter un bassin"} icon="▣" onClose={closeModal}>
          <div className="aquaponie-form-grid">
            <label>Nom<input value={basinForm.name} onChange={(event) => setBasinForm({ ...basinForm, name: event.target.value })} placeholder="Ex. Bassin 1" /></label>
            <label>Espèce<input value={basinForm.species} onChange={(event) => setBasinForm({ ...basinForm, species: event.target.value })} placeholder="Ex. Tilapia" /></label>
            <label>Nombre de poissons<input type="number" value={basinForm.fish_count} onChange={(event) => setBasinForm({ ...basinForm, fish_count: event.target.value })} /></label>
            <label>Capacité eau (L)<input type="number" min="0" step="1" value={basinForm.water_capacity_l} onChange={(event) => setBasinForm({ ...basinForm, water_capacity_l: event.target.value })} /></label>
            <label>Quantité eau réelle (L)<input type="number" min="0" step="1" value={basinForm.water_current_l} onChange={(event) => setBasinForm({ ...basinForm, water_current_l: event.target.value })} /></label>
            <label>État<select value={basinForm.status} onChange={(event) => setBasinForm({ ...basinForm, status: event.target.value as BasinStatus })}><option value="stable">Stable</option><option value="surveillance">À surveiller</option><option value="probleme">Problème</option></select></label>
            <label className="aquaponie-field-wide">Note<textarea value={basinForm.notes} onChange={(event) => setBasinForm({ ...basinForm, notes: event.target.value })} /></label>
          </div>
          <ModalActions onSave={saveBasin} onCancel={closeModal} saving={saving} />
        </AquaModal>
      )}

      {modal === "cuve" && (
        <AquaModal title={editingId ? "Modifier la cuve" : "Ajouter une cuve"} icon="≈" onClose={closeModal}>
          <div className="aquaponie-form-grid">
            <label>Nom<input value={tankForm.name} onChange={(event) => setTankForm({ ...tankForm, name: event.target.value })} placeholder="Ex. Citerne réserve 1" /></label>
            <label>Capacité eau (L)<input type="number" min="0" step="1" value={tankForm.water_capacity_l} onChange={(event) => setTankForm({ ...tankForm, water_capacity_l: event.target.value })} /></label>
            <label>Quantité eau réelle (L)<input type="number" min="0" step="1" value={tankForm.water_current_l} onChange={(event) => setTankForm({ ...tankForm, water_current_l: event.target.value })} /></label>
            <label className="aquaponie-field-wide">Note<textarea value={tankForm.notes} onChange={(event) => setTankForm({ ...tankForm, notes: event.target.value })} /></label>
          </div>
          <ModalActions onSave={saveTank} onCancel={closeModal} saving={saving} />
        </AquaModal>
      )}

      {modal === "mesure" && (
        <AquaModal title={editingId ? "Modifier la mesure" : "Enregistrer une mesure"} icon="≋" onClose={closeModal}>
          <div className="aquaponie-form-grid">
            <label>Catégorie<select value={measureForm.target_type} onChange={(event) => setMeasureForm({ ...measureForm, target_type: event.target.value as WaterTargetType })}><option value="bassin">Bassin</option><option value="cuve">Cuve</option></select></label>
            {measureForm.target_type === "bassin" ? (
              <label>Bassin<select value={measureForm.basin_id} onChange={(event) => setMeasureForm({ ...measureForm, basin_id: event.target.value })}><option value="">Tous les bassins</option>{bassins.map((bassin) => <option key={bassin.id} value={bassin.id}>{bassin.name}</option>)}</select></label>
            ) : (
              <label>Cuve<select value={measureForm.tank_id} onChange={(event) => setMeasureForm({ ...measureForm, tank_id: event.target.value })}><option value="">Toutes les cuves</option>{cuves.map((cuve) => <option key={cuve.id} value={cuve.id}>{cuve.name}</option>)}</select></label>
            )}
            <label>Date<input type="date" value={measureForm.measure_date} onChange={(event) => setMeasureForm({ ...measureForm, measure_date: event.target.value })} /></label>
            <label>Heure de mesure (Martinique)<input type="time" value={measureForm.measure_time} onChange={(event) => setMeasureForm({ ...measureForm, measure_time: event.target.value })} /></label>
            <label>Température (°C)<input type="number" step="0.1" value={measureForm.temperature_c} onChange={(event) => setMeasureForm({ ...measureForm, temperature_c: event.target.value })} /></label>
            <label>pH<input type="number" step="0.1" value={measureForm.ph} onChange={(event) => setMeasureForm({ ...measureForm, ph: event.target.value })} /></label>
            <label>Conductivité<input type="number" step="0.01" value={measureForm.conductivity} onChange={(event) => setMeasureForm({ ...measureForm, conductivity: event.target.value })} /></label>
          </div>
          <ModalActions onSave={saveMeasure} onCancel={closeModal} saving={saving} />
        </AquaModal>
      )}

      {modal === "culture" && (
        <AquaModal title={editingId ? "Modifier la culture" : "Ajouter une culture"} icon="🌱" onClose={closeModal}>
          <div className="aquaponie-form-grid">
            <label>Culture<input value={cultureForm.name} onChange={(event) => setCultureForm({ ...cultureForm, name: event.target.value })} placeholder="Ex. Salade" /></label>
            <label>Variété<input value={cultureForm.variety} onChange={(event) => setCultureForm({ ...cultureForm, variety: event.target.value })} placeholder="Ex. Batavia" /></label>
            <label>Emplacement<input value={cultureForm.location} onChange={(event) => setCultureForm({ ...cultureForm, location: event.target.value })} placeholder="Ex. Bac 1" /></label>
            <label>Date plantation<input type="date" value={cultureForm.planted_at} onChange={(event) => setCultureForm({ ...cultureForm, planted_at: event.target.value })} /></label>
            <label>Récolte prévue<input type="date" value={cultureForm.expected_harvest_at} onChange={(event) => setCultureForm({ ...cultureForm, expected_harvest_at: event.target.value })} /></label>
            <label>Quantité<input type="number" value={cultureForm.quantity} onChange={(event) => setCultureForm({ ...cultureForm, quantity: event.target.value })} /></label>
            <label>Statut<select value={cultureForm.status} onChange={(event) => setCultureForm({ ...cultureForm, status: event.target.value as CultureStatus })}><option value="semis">Semis</option><option value="croissance">Croissance</option><option value="pret">Prêt à récolter</option><option value="recolte">Récolté</option></select></label>
            <label className="aquaponie-field-wide">Note<textarea value={cultureForm.notes} onChange={(event) => setCultureForm({ ...cultureForm, notes: event.target.value })} /></label>
          </div>
          <ModalActions onSave={saveCulture} onCancel={closeModal} saving={saving} />
        </AquaModal>
      )}

      {modal === "recolte" && (
        <AquaModal title={editingId ? "Modifier la récolte" : "Saisir une récolte"} icon="✓" onClose={closeModal}>
          <div className="aquaponie-form-grid">
            <label>Culture<select value={harvestForm.culture_id} onChange={(event) => setHarvestForm({ ...harvestForm, culture_id: event.target.value })}><option value="">Non liée</option>{cultures.map((culture) => <option key={culture.id} value={culture.id}>{culture.name}</option>)}</select></label>
            <label>Date<input type="date" value={harvestForm.harvest_date} onChange={(event) => setHarvestForm({ ...harvestForm, harvest_date: event.target.value })} /></label>
            <label>Poids (kg)<input type="number" step="0.01" value={harvestForm.weight_kg} onChange={(event) => setHarvestForm({ ...harvestForm, weight_kg: event.target.value })} /></label>
            <label>Destination<select value={harvestForm.destination} onChange={(event) => setHarvestForm({ ...harvestForm, destination: event.target.value as HarvestDestination })}><option value="vente">Vente</option><option value="autoconsommation">Autoconsommation</option><option value="perte">Perte</option></select></label>
            <label>Valeur (€)<input type="number" step="0.01" value={harvestForm.value_eur} onChange={(event) => setHarvestForm({ ...harvestForm, value_eur: event.target.value })} /></label>
            <label className="aquaponie-field-wide">Note<textarea value={harvestForm.notes} onChange={(event) => setHarvestForm({ ...harvestForm, notes: event.target.value })} /></label>
          </div>
          <ModalActions onSave={saveHarvest} onCancel={closeModal} saving={saving} />
        </AquaModal>
      )}
    </div>
  );
}

function PanelHeading({ title, action, onClick }: { title: string; action: string; onClick: () => void }) {
  return (
    <div className="aquaponie-panel-heading">
      <h2>{title}</h2>
      <button type="button" onClick={onClick}>{action}</button>
    </div>
  );
}

function CultureCard({ culture, onEdit }: { culture: AquaCulture; onEdit: () => void }) {
  return (
    <div className="aquaponie-culture-mini">
      <div>
        <strong>{culture.name}</strong>
        <small>{culture.variety || "Variété non renseignée"} · {culture.location || "Emplacement libre"}</small>
      </div>
      <em>{culture.expected_harvest_at ? `Récolte ${formatDateCourte(new Date(`${culture.expected_harvest_at}T00:00:00`))}` : cultureStatusLabel[culture.status]}</em>
      <button type="button" onClick={onEdit}>Modifier</button>
    </div>
  );
}

function MeasureValue({ label, value, suffix = "", icone }: { label: string; value?: number | null; suffix?: string; icone?: NomIconeEau }) {
  return <div className={`water-value water-value-${icone}`}><span className="water-icon-bubble"><IconeEau nom={icone||"releve"}/></span><div className="water-value-text"><small>{label}</small><strong>{value == null ? "–" : `${formatNombre(value, 2)} ${suffix}`}</strong></div></div>;
}

function RowActions({ onEdit, onDelete }: { onEdit: () => void; onDelete: () => void }) {
  return <div className="aquaponie-row-actions"><button type="button" onClick={onEdit}>✎</button><button type="button" onClick={onDelete}>⌫</button></div>;
}

function EmptyState({ label }: { label: string }) {
  return <div className="aquaponie-empty">{label}</div>;
}

function AquaModal({ title, icon, onClose, children }: { title: string; icon: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="poultry-modal-backdrop">
      <section className="poultry-modal poultry-modal-medium aquaponie-modal">
        <ModalCloseButton onClick={onClose} />
        <div className="poultry-modal-header">
          <span className="poultry-modal-icon">{icon}</span>
          <div><h2>{title}</h2><p>Complétez les informations de suivi aquaponique.</p></div>
        </div>
        {children}
      </section>
    </div>
  );
}

function ModalActions({ onSave, onCancel, saving }: { onSave: () => void; onCancel: () => void; saving: boolean }) {
  return (
    <div className="poultry-modal-actions">
      <button type="button" className="poultry-modal-primary" onClick={onSave} disabled={saving}>{saving ? "Enregistrement..." : "Enregistrer"}</button>
      <button type="button" className="poultry-modal-secondary" onClick={onCancel} disabled={saving}>Annuler</button>
    </div>
  );
}
