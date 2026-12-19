import SituationAquaponie from './SituationAquaponie'
import {rappelsEau} from '../aquaponie/situationEau'
import {trierMesuresEau} from '../aquaponie/heureMesure'
import PageHeader, {
  PageIcon,
  type PageIconName,
} from "../components/PageHeader";
import "./Accueil.css";
import { chargerLotsAvecMouvements } from "../volailles/volaillesData";
import { indicateursAteliers } from "./accueilAteliers";
import { construirePlanning, DEFAULT_POULTRY_SETTINGS, lotsFor, compare, diff, inventories } from "../planning/model";
import {forecasts,read} from "../planning/data";
import { repartirLotsQuotidiens } from "../volailles/saisieQuotidienne";
import { chargerPages } from "../volailles/chargerPages";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { v4 as uuidv4 } from "uuid";
import toast from "react-hot-toast";
import { supabase } from "../supabaseClient";
import ModalCloseButton from "../components/ModalCloseButton";
type AccueilProps = {
  userName: string;
};

type DashboardEvent = ReturnType<typeof construirePlanning>[number];
type LotDashboard = {
  id: string;
  nom: string;
  batiment: string;
  date_arrivee: string;
  quantite: number;
  sujets_restants: number | null;
  nb_morts: number | null;
  resultat_brut: number | null;
  is_active: boolean;
};

type DirectLotDashboard = {
  id: string;
  name: string;
  species: "poulet" | "pintade";
  arrival_date: string;
  initial_quantity: number;
  remaining_quantity: number;
  mortality_count: number;
  status: "elevage" | "pret" | "termine";
};

type FeedMovement = {
  feed_type: string;
  quantite_kg: number;
  date?: string;
};

type FeedStockSummary = {
  feed_type: string;
  entrees_kg: number;
  consommations_kg: number;
  stock_kg: number;
};

type MeteoJour = {
  date: string;
  code: number;
  temperatureMax: number;
  temperatureMin: number;
  pluie: number;
  vent: number;
};

type MeteoSainteLuce = {
  temperature: number;
  ressenti: number;
  code: number;
  vent: number;
  pluie: number;
  jours: MeteoJour[];
};

type DashboardAlert = {
  id: string;
  title: string;
  detail: string;
  icon: PageIconName;
  tone: "danger" | "warning" | "info";
  priority: number;
  to: string;
};

type DashboardTask = {
  id: string;
  title: string;
  description: string | null;
  due_date: string | null;
  status: "todo" | "done";
  priority: "normal" | "urgent";
  created_at: string;
};

type DashboardNote = {
  id: string;
  title: string;
  content: string | null;
  category: string | null;
  is_pinned: boolean;
  created_at: string;
};

const POIDS_SAC_KG = 25;
const METEO_URL =
  "https://api.open-meteo.com/v1/forecast?latitude=14.4685&longitude=-60.9214&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max&timezone=America%2FMartinique&forecast_days=4";
const formatNombre = (value: number, decimals = 0) =>
  value.toLocaleString("fr-FR", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

const formatDate = (value: string) =>
  new Date(`${value}T00:00:00`).toLocaleDateString("fr-FR");

const todayIso = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Martinique" }).format(
    new Date(),
  );

const formatDateOptionnelle = (value: string | null) =>
  value ? formatDate(value) : "Sans échéance";

const dateDuJour = () =>
  new Date().toLocaleDateString("fr-FR", {
    timeZone: "America/Martinique",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

function iconeMeteo(code: number): PageIconName {
  if (code === 0) return "soleil";
  if ([95, 96, 99].includes(code)) return "orage";
  if ([1, 2].includes(code)) return "eclaircies";
  if ([45, 48].includes(code)) return "brume";
  if ([51, 53, 55, 56, 57].includes(code)) return "bruine";
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return "pluie";
  return "nuage";
}

const meteoCode = (code: number) => {
  if (code === 0) return { label: "Ensoleillé" };
  if ([1, 2].includes(code)) return { label: "Éclaircies" };
  if (code === 3) return { label: "Couvert" };
  if ([45, 48].includes(code)) return { label: "Brume" };
  if ([51, 53, 55, 56, 57].includes(code)) return { label: "Bruine" };
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code))
    return { label: "Pluie" };
  if ([95, 96, 99].includes(code)) return { label: "Orage" };
  return { label: "Variable" };
};

const Accueil: React.FC<AccueilProps> = () => {
  const [ateliers, setAteliers] =
    useState<Awaited<ReturnType<typeof indicateursAteliers>>>();
  const [progress, setProgress] =
    useState<ReturnType<typeof repartirLotsQuotidiens>>();
  const [errors, setErrors] = useState<string[]>([]);
  const [seuilMortalite, setSeuilMortalite] = useState(15);
  const [expanded, setExpanded] = useState(false);
  const [today, setToday] = useState(todayIso);
  useEffect(() => {
    const timer = window.setInterval(() => setToday(todayIso()), 60000);
    return () => window.clearInterval(timer);
  }, []);
  const [events, setEvents] = useState<DashboardEvent[]>([]);
  const [lots, setLots] = useState<LotDashboard[]>([]);
  const [directLots, setDirectLots] = useState<DirectLotDashboard[]>([]);
  const [consommations, setConsommations] = useState<FeedMovement[]>([]);
  const [livraisonsAliment, setLivraisonsAliment] = useState<FeedMovement[]>(
    [],
  );
  const [stockAlimentServeurKg, setStockAlimentServeurKg] = useState<
    number | null
  >(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [meteo, setMeteo] = useState<MeteoSainteLuce | null>(null);
  const [meteoOpen, setMeteoOpen] = useState(false);
  const [meteoErreur, setMeteoErreur] = useState(false);
  const [tasks, setTasks] = useState<DashboardTask[]>([]);
  const [notes, setNotes] = useState<DashboardNote[]>([]);
  const [taskTableReady, setTaskTableReady] = useState(true);
  const [noteTableReady, setNoteTableReady] = useState(true);
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [noteModalOpen, setNoteModalOpen] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [taskForm, setTaskForm] = useState({
    title: "",
    description: "",
    due_date: todayIso(),
    priority: "normal" as DashboardTask["priority"],
  });
  const [noteForm, setNoteForm] = useState({
    title: "",
    content: "",
    category: "",
    is_pinned: false,
  });
  useEffect(() => {
    const chargerTableauDeBord = async () => {
      setProgress(undefined);
      const [
        eventRes,orders,inventory,
        lotsRes,
        directLotsRes,
        consommationsRes,
        livraisonsRes,
        tasksRes,
        notesRes,
        aqua,
        schedules,
        settings,
        sicaQuotidien,
        stockRes,
        directMorts,
      ] = await Promise.all([
        read("evenements").then(data=>({data,error:null})).catch(error=>({data:[],error})),
        read("direct_sale_orders","id,lot_id,delivery_date,status").catch(()=>null),
        supabase.from("monthly_inventory_snapshots").select("snapshot_date").gte("snapshot_date",today),
        supabase
          .from("lots_volailles")
          .select(
            "id, nom, species, batiment, date_arrivee, quantite, sujets_restants, nb_morts, resultat_brut, is_active",
          )
          .eq("is_active", true)
          .order("date_arrivee", { ascending: false }),
        supabase
          .from("direct_sale_lots")
          .select(
            "id, name, location, species, arrival_date, initial_quantity, remaining_quantity, mortality_count, status",
          )
          .neq("status", "termine")
          .order("arrival_date", { ascending: false }),
        chargerPages((a, b) =>
          supabase
            .from("consommations_aliment")
            .select("lot_id,direct_sale_lot_id,feed_type,quantite_kg,date")
            .order("id")
            .range(a, b),
        )
          .then((data) => ({ data, error: null }))
          .catch((error: unknown) => ({ data: null, error })),
        chargerPages((a, b) =>
          supabase
            .from("livraisons_aliment")
            .select("feed_type,quantite_kg,date")
            .order("id")
            .range(a, b),
        )
          .then((data) => ({ data, error: null }))
          .catch((error: unknown) => ({ data: null, error })),
        supabase
          .from("dashboard_tasks")
          .select(
            "id, title, description, due_date, status, priority, created_at",
          )
          .order("status", { ascending: false })
          .order("due_date", { ascending: true }),
        supabase
          .from("dashboard_notes")
          .select("id, title, content, category, is_pinned, created_at")
          .order("is_pinned", { ascending: false })
          .order("created_at", { ascending: false }),
        indicateursAteliers(today),
        supabase
          .from("sica_delivery_schedule")
          .select("id,lot_id,delivery_date")
          .order("delivery_date"),
        supabase
          .from("app_settings")
          .select("key,value")
          .eq("category", "volailles"),
        chargerLotsAvecMouvements(true).catch(() => null),
        supabase.rpc("calculer_stock_aliment"),
        supabase
          .from("direct_sale_mortalities")
          .select("lot_id,date")
          .eq("date", today),
      ]);
      setAteliers(aqua);
      if (eventRes.error) console.error("Erreur événements :", eventRes.error);
      if (lotsRes.error) console.error("Erreur lots :", lotsRes.error);
      if (directLotsRes.error && directLotsRes.error.code !== "42P01")
        console.error("Erreur lots vente directe :", directLotsRes.error);
      if (consommationsRes.error)
        console.error("Erreur consommations :", consommationsRes.error);
      if (livraisonsRes.error)
        console.error("Erreur livraisons d'aliment :", livraisonsRes.error);

      if (stockRes.error) {
        setStockAlimentServeurKg(null);
      } else {
        setStockAlimentServeurKg(
          ((stockRes.data || []) as FeedStockSummary[]).reduce(
            (total, item) => total + (Number(item.stock_kg) || 0),
            0,
          ),
        );
      }
      if (tasksRes.error) {
        console.error("Erreur tâches :", tasksRes.error);
        setTaskTableReady(false);
      } else {
        setTaskTableReady(true);
        setTasks((tasksRes.data || []) as DashboardTask[]);
      }
      if (notesRes.error) {
        console.error("Erreur notes :", notesRes.error);
        setNoteTableReady(false);
      } else {
        setNoteTableReady(true);
        setNotes((notesRes.data || []) as DashboardNote[]);
      }

      const lotsData = (lotsRes.data || []) as LotDashboard[];
      const active = lotsData.filter((l) => l.is_active);
      const directs = (directLotsRes.data ?? []).filter(
        (l) => l.status !== "termine",
      );
      const config = { ...DEFAULT_POULTRY_SETTINGS };
      for (const { key, value } of settings.data ?? []) {
        if (
          key === "mortality_alert_threshold" &&
          Number.isFinite(Number(value))
        )
          setSeuilMortalite(Number(value));
        if (Object.hasOwn(config, key) && Number.isFinite(Number(value)))
          config[key as keyof typeof config] = Number(value);
      }
      setEvents(
        [...construirePlanning(
          eventRes.data ?? [],
          active,
          directs,
          schedules.data ?? [],
          config,
        ), ...(inventory.error?[]:inventories(inventory.data.map(x=>x.snapshot_date),Number(today.slice(0,4)),today)), ...forecasts(orders||[],lotsFor(active,directs,schedules.data??[],config))]
        .filter(e=>!["Réalisé","Annulé"].includes(e.status)).sort(compare),
      );
      const issues = [];
      if (lotsRes.error || directLotsRes.error) issues.push("effectifs");
      if (inventory.error || !orders || eventRes.error || settings.error || schedules.error)
        issues.push("planning");
      if (aqua.erreur) issues.push("aquaponie");
      if (stockRes.error && (consommationsRes.error || livraisonsRes.error))
        issues.push("stock");
      if (consommationsRes.error) issues.push("autonomie");
      if (
        !sicaQuotidien ||
        directMorts.error ||
        consommationsRes.error ||
        issues.includes("effectifs")
      )
        issues.push("saisie quotidienne");
      else
        setProgress(
          repartirLotsQuotidiens(
            [
              ...sicaQuotidien
                .filter((l) => l.sujets_restants >= 0)
                .map((l) => ({
                  id: l.id,
                  nom: l.nom,
                  arrivee: l.date_arrivee,
                  restants: l.sujets_restants ?? l.quantite,
                  source: "sica" as const,
                })),
              ...directs
                .filter((l) => Number(l.remaining_quantity) >= 0)
                .map((l) => ({
                  id: l.id,
                  nom: l.name,
                  arrivee: l.arrival_date,
                  restants: l.remaining_quantity,
                  source: "vente_directe" as const,
                })),
            ],
            today,
            consommationsRes.data ?? [],
            sicaQuotidien.flatMap((l) => l.mortalites),
            directMorts.data ?? [],
          ),
        );
      setErrors(issues);
      setLots(lotsData);
      setDirectLots(
        (directLotsRes.data || []).map((lot) => ({
          ...lot,
          initial_quantity: Number(lot.initial_quantity) || 0,
          remaining_quantity: Number(lot.remaining_quantity) || 0,
          mortality_count: Number(lot.mortality_count) || 0,
        })) as DirectLotDashboard[],
      );
      setConsommations(
        (consommationsRes.data || []).map((item) => ({
          ...item,
          quantite_kg: Number(item.quantite_kg) || 0,
        })) as FeedMovement[],
      );
      setLivraisonsAliment(
        (livraisonsRes.data || []).map((item) => ({
          ...item,
          quantite_kg: Number(item.quantite_kg) || 0,
        })) as FeedMovement[],
      );
      setLoading(false);
    };

    chargerTableauDeBord().catch(() => {
      setErrors(["chargement", "effectifs", "stock", "planning"]);
      setTaskTableReady(false);
      setNoteTableReady(false);
      setLoading(false);
    });
  }, [today]);

  useEffect(() => {
    const chargerMeteo = async () => {
      try {
        const response = await fetch(METEO_URL);
        if (!response.ok) throw new Error(`Météo HTTP ${response.status}`);
        const data = await response.json();
        const jours: MeteoJour[] = (data.daily?.time || []).map(
          (date: string, index: number) => ({
            date,
            code: Number(data.daily.weather_code?.[index]) || 0,
            temperatureMax: Number(data.daily.temperature_2m_max?.[index]) || 0,
            temperatureMin: Number(data.daily.temperature_2m_min?.[index]) || 0,
            pluie:
              Number(data.daily.precipitation_probability_max?.[index]) || 0,
            vent: Number(data.daily.wind_speed_10m_max?.[index]) || 0,
          }),
        );
        setMeteo({
          temperature: Number(data.current?.temperature_2m) || 0,
          ressenti: Number(data.current?.apparent_temperature) || 0,
          code: Number(data.current?.weather_code) || 0,
          vent: Number(data.current?.wind_speed_10m) || 0,
          pluie: jours[0]?.pluie || 0,
          jours,
        });
        setMeteoErreur(false);
      } catch (error) {
        console.error("Erreur chargement météo :", error);
        setMeteoErreur(true);
      }
    };
    chargerMeteo();
  }, []);

  const lotsActifs = useMemo(() => lots.filter((lot) => lot.is_active), [lots]);
  const directLotsActifs = useMemo(
    () => directLots.filter((lot) => lot.status !== "termine"),
    [directLots],
  );
  const totalLotsActifs = lotsActifs.length + directLotsActifs.length;
  const sujetsInitiaux =
    lotsActifs.reduce((total, lot) => total + (Number(lot.quantite) || 0), 0) +
    directLotsActifs.reduce(
      (total, lot) => total + (Number(lot.initial_quantity) || 0),
      0,
    );
  const sujetsRestants =
    lotsActifs.reduce(
      (total, lot) =>
        total +
        (lot.sujets_restants == null
          ? Number(lot.quantite) || 0
          : Number(lot.sujets_restants) || 0),
      0,
    ) +
    directLotsActifs.reduce(
      (total, lot) => total + (Number(lot.remaining_quantity) || 0),
      0,
    );
  const mortalites =
    lotsActifs.reduce((total, lot) => total + (Number(lot.nb_morts) || 0), 0) +
    directLotsActifs.reduce(
      (total, lot) => total + (Number(lot.mortality_count) || 0),
      0,
    );
  const stockKgLocal =
    livraisonsAliment.reduce((total, item) => total + item.quantite_kg, 0) -
    consommations.reduce((total, item) => total + item.quantite_kg, 0);
  const stockKg = stockAlimentServeurKg ?? stockKgLocal;
  const debutSuivi = new Date(today + "T00:00:00");
  debutSuivi.setDate(debutSuivi.getDate() - 6);
  const debutIso = [
    debutSuivi.getFullYear(),
    String(debutSuivi.getMonth() + 1).padStart(2, "0"),
    String(debutSuivi.getDate()).padStart(2, "0"),
  ].join("-");
  const consommationSeptJours = consommations
    .filter((item) => item.date && item.date >= debutIso && item.date <= today)
    .reduce((total, item) => total + item.quantite_kg, 0);
  const consommationMoyenne = consommationSeptJours / 7;
  const autonomieJours =
    consommationMoyenne > 0
      ? Math.max(0, stockKg) / consommationMoyenne
      : Number.POSITIVE_INFINITY;

  const stockOk = !errors.includes("stock");
  const effectifOk = !errors.includes("effectifs");
  const alertesPrioritaires = useMemo(() => {
    const alertes: DashboardAlert[] = [];
    if(ateliers?.seuils && ateliers.mesures) for(const point of ateliers.points){
      const messages=rappelsEau(ateliers.mesures,point.id,ateliers.seuils,Date.now())
      if(messages.length)alertes.push({id:'eau-'+point.id,title:'Aquaponie · '+point.name,detail:messages.join(' · '),icon:'poisson',tone:'warning',priority:0,to:'/aquaponie?onglet=parametres'})
    }
    lotsActifs.forEach((lot) => {
      const tauxMortalite =
        lot.quantite > 0
          ? ((Number(lot.nb_morts) || 0) / lot.quantite) * 100
          : 0;
      if (tauxMortalite > seuilMortalite) {
        alertes.push({
          id: `mortalite-${lot.id}`,
          title: `Mortalité à surveiller · ${lot.nom}`,
          detail: `${formatNombre(tauxMortalite, 1)} % du lot`,
          icon: "mortalite",
          tone: "danger",
          priority: 0,
          to: "/volailles/sica",
        });
      }

    });
    for(const e of events){
      const n=diff(e.iso,today)
      if(n>3||n>0&&!["Vaccination","Livraison","Analyse sanitaire","Alerte"].includes(e.kind))continue
      alertes.push({id:e.id,title:e.title+(e.lotLabel?" · Lot "+e.lotLabel:""),detail:[e.workshop,e.building,n<0?"En retard":n===0?"Aujourd’hui":formatDate(e.iso)].filter(Boolean).join(" · "),icon:e.kind==="Vaccination"?"vaccin":e.kind==="Livraison"?"livraison":"calendrier",tone:n<0||e.kind==="Alerte"?"danger":"warning",priority:n,to:"/planning?event="+encodeURIComponent(e.id)})
    }

    for (const lot of directLotsActifs) {
      if (lot.status === "pret")
        alertes.push({
          id: "direct-" + lot.id,
          title: "Lot prêt à vendre · " + lot.name,
          detail:
            "Vente directe · " +
            formatNombre(lot.remaining_quantity) +
            " sujets",
          tone: "info",
          priority: 0,
          icon: "vente",
          to: "/volailles/vente-directe",
        });
    }
    if (
      stockOk &&
      (autonomieJours <= 7 ||
        stockKg < 0 ||
        (stockKg === 0 && (consommations.length || livraisonsAliment.length)))
    ) {
      alertes.push({
        id: "stock-aliment",
        title:
          stockKg <= 0 ? "Rupture d’aliment" : "Commande d’aliment à anticiper",
        detail:
          stockKg <= 0
            ? `Volailles · ${stockKg} kg`
            : `Volailles · Stock estimé pour ${Math.max(0, Math.floor(autonomieJours))} jour(s)`,
        icon: "stock",
        tone: stockKg <= 0 || autonomieJours <= 3 ? "danger" : "warning",
        priority: stockKg <= 0 ? 0 : autonomieJours,
        to: "/volailles/alimentation?onglet=stock",
      });
    }

    const meteoDuJour = meteo?.jours[0];
    if (meteoDuJour && (meteoDuJour.pluie >= 70 || meteoDuJour.vent >= 50)) {
      alertes.push({
        id: "meteo-vigilance",
        title: "Météo · Sainte-Luce",
        detail:
          meteoDuJour.pluie >= 70
            ? `${Math.round(meteoDuJour.pluie)} % de risque de pluie`
            : `Rafales jusqu’à ${Math.round(meteoDuJour.vent)} km/h`,
        icon: iconeMeteo(meteoDuJour.code),
        tone: "info",
        priority: 0,
        to: "/",
      });
    }

    const rank = { danger: 0, warning: 1, info: 2 };
    return alertes.sort(
      (a, b) => rank[a.tone] - rank[b.tone] || a.priority - b.priority,
    );
  }, [
    today,events,ateliers,
    seuilMortalite,
    directLotsActifs,
    lotsActifs,
    stockOk,
    stockKg,
    autonomieJours,
    consommations,
    livraisonsAliment,
    meteo,
  ]);
  const restants = Math.max(0, sujetsRestants);
  const sortis = Math.max(0, sujetsInitiaux - restants - mortalites);
  const pct = (n: number) =>
    sujetsInitiaux ? formatNombre((n / sujetsInitiaux) * 100, 1) + " %" : "—";
  const semaine = events.filter(
    (e) =>
      e.iso >= today &&
      e.iso <=
        new Date(Date.parse(today) + 7 * 86400000).toISOString().slice(0, 10),
  );
  const pending = tasks.filter((t) => t.status === "todo");
  const sorted = [...tasks].sort(
    (a, b) =>
      b.status.localeCompare(a.status) ||
      b.priority.localeCompare(a.priority) ||
      (a.due_date || "z").localeCompare(b.due_date || "z"),
  );
  const stock = stockOk
    ? (stockKg / POIDS_SAC_KG).toLocaleString("fr-FR", {
        maximumFractionDigits: 3,
      }) + " sacs"
    : "Indisponible";
  const shortDate = (d?: string) => (d ? formatDate(d.slice(0, 10)) : "—");
  const openTaskModal = (task?: DashboardTask) => {
    if (task) {
      setEditingTaskId(task.id);
      setTaskForm({
        title: task.title,
        description: task.description || "",
        due_date: task.due_date || todayIso(),
        priority: task.priority || "normal",
      });
    } else {
      setEditingTaskId(null);
      setTaskForm({
        title: "",
        description: "",
        due_date: todayIso(),
        priority: "normal",
      });
    }
    setTaskModalOpen(true);
  };

  const openNoteModal = (note?: DashboardNote) => {
    if (note) {
      setEditingNoteId(note.id);
      setNoteForm({
        title: note.title,
        content: note.content || "",
        category: note.category || "",
        is_pinned: Boolean(note.is_pinned),
      });
    } else {
      setEditingNoteId(null);
      setNoteForm({ title: "", content: "", category: "", is_pinned: false });
    }
    setNoteModalOpen(true);
  };

  const saveTask = async () => {
    if (saving || !taskForm.title.trim()) {
      toast.error("Ajoute un titre pour la tâche.");
      return;
    }
    setSaving(true);
    const payload = {
      title: taskForm.title.trim(),
      description: taskForm.description.trim() || null,
      due_date: taskForm.due_date || null,
      priority: taskForm.priority,
    };
    const request = editingTaskId
      ? supabase
          .from("dashboard_tasks")
          .update(payload)
          .eq("id", editingTaskId)
          .select()
          .single()
      : supabase
          .from("dashboard_tasks")
          .insert({ id: uuidv4(), ...payload })
          .select()
          .single();
    const { data, error } = await request;
    setSaving(false);
    if (error) {
      console.error("Erreur sauvegarde tâche :", error);
      toast.error("La tâche n'a pas pu être enregistrée.");
      return;
    }
    setTasks((current) =>
      editingTaskId
        ? current.map((item) =>
            item.id === editingTaskId ? (data as DashboardTask) : item,
          )
        : [data as DashboardTask, ...current],
    );
    setTaskModalOpen(false);
    toast.success(editingTaskId ? "Tâche modifiée." : "Tâche ajoutée.");
  };

  const toggleTaskStatus = async (task: DashboardTask) => {
    const nextStatus: DashboardTask["status"] =
      task.status === "done" ? "todo" : "done";
    const { error } = await supabase
      .from("dashboard_tasks")
      .update({ status: nextStatus })
      .eq("id", task.id);
    if (error) {
      toast.error("La tâche n'a pas pu être mise à jour.");
      return;
    }
    setTasks((current) =>
      current.map((item) =>
        item.id === task.id ? { ...item, status: nextStatus } : item,
      ),
    );
    toast.success(
      nextStatus === "done" ? "Tâche terminée." : "Tâche remise à faire.",
    );
  };

  const deleteTask = async (task: DashboardTask) => {
    if (!window.confirm("Supprimer cette tâche ?")) return;
    const { error } = await supabase
      .from("dashboard_tasks")
      .delete()
      .eq("id", task.id);
    if (error) {
      toast.error("La tâche n'a pas pu être supprimée.");
      return;
    }
    setTasks((current) => current.filter((item) => item.id !== task.id));
    toast.success("Tâche supprimée.");
  };

  const saveNote = async () => {
    if (saving || !noteForm.title.trim()) {
      toast.error("Ajoute un titre pour la note.");
      return;
    }
    setSaving(true);
    const payload = {
      title: noteForm.title.trim(),
      content: noteForm.content.trim() || null,
      category: noteForm.category.trim() || null,
      is_pinned: noteForm.is_pinned,
    };
    const request = editingNoteId
      ? supabase
          .from("dashboard_notes")
          .update(payload)
          .eq("id", editingNoteId)
          .select()
          .single()
      : supabase
          .from("dashboard_notes")
          .insert({ id: uuidv4(), ...payload })
          .select()
          .single();
    const { data, error } = await request;
    setSaving(false);
    if (error) {
      console.error("Erreur sauvegarde note :", error);
      toast.error("La note n'a pas pu être enregistrée.");
      return;
    }
    setNotes((current) =>
      editingNoteId
        ? current.map((item) =>
            item.id === editingNoteId ? (data as DashboardNote) : item,
          )
        : [data as DashboardNote, ...current],
    );
    setNoteModalOpen(false);
    toast.success(editingNoteId ? "Note modifiée." : "Note ajoutée.");
  };

  const toggleNotePinned = async (note: DashboardNote) => {
    const { error } = await supabase
      .from("dashboard_notes")
      .update({ is_pinned: !note.is_pinned })
      .eq("id", note.id);
    if (error) {
      toast.error("La note n'a pas pu être mise à jour.");
      return;
    }
    setNotes((current) =>
      current.map((item) =>
        item.id === note.id ? { ...item, is_pinned: !item.is_pinned } : item,
      ),
    );
  };

  const deleteNote = async (note: DashboardNote) => {
    if (!window.confirm("Supprimer cette note ?")) return;
    const { error } = await supabase
      .from("dashboard_notes")
      .delete()
      .eq("id", note.id);
    if (error) {
      toast.error("La note n'a pas pu être supprimée.");
      return;
    }
    setNotes((current) => current.filter((item) => item.id !== note.id));
    toast.success("Note supprimée.");
  };

  if (loading) {
    return (
      <div role="status" className="dashboard-loading">
        Chargement du tableau de bord...
      </div>
    );
  }

  return (
    <div className="dashboard-page farm-home">
      <PageHeader
        icon="accueil"
        title="Tableau de bord"
        subtitle="Pilotez votre exploitation et retrouvez vos priorités du jour."
      >
        <button
          type="button"
          className="dashboard-weather-widget"
          onClick={() => setMeteoOpen(true)}
          aria-label="Afficher les prévisions météo de Sainte-Luce"
        >
          <span className="dashboard-weather-icon">
            <PageIcon
              name={
                meteo
                  ? iconeMeteo(meteo.code)
                  : meteoErreur
                    ? "alerte"
                    : "historique"
              }
            />
          </span>
          <span>
            <strong>
              {meteo
                ? `${Math.round(meteo.temperature)} °C`
                : meteoErreur
                  ? "Indisponible"
                  : "Chargement"}
            </strong>
            <small>
              {meteo
                ? `Pluie ${Math.round(meteo.pluie)} % · Vent ${Math.round(meteo.vent)} km/h`
                : "Sainte-Luce"}
            </small>
          </span>
        </button>
        <div className="dashboard-date">
          <span>{dateDuJour()}</span>
        </div>
      </PageHeader>

      {errors.length > 0 && (
        <div role="alert">
          Données incomplètes · {errors.join(", ")}{" "}
          <button onClick={() => window.location.reload()}>Réessayer</button>
        </div>
      )}
      <section>
        <h2>Mes ateliers</h2>
        <div className="fh-grid">
          {(
            [
              [
                "Volailles",
                "volaille",
                "blue",
                "/volailles",
                [
                  [
                    "Sujets présents",
                    effectifOk ? formatNombre(restants) : "—",
                  ],
                  ["Lots actifs", effectifOk ? totalLotsActifs : "—"],
                  ["Aliment", stock],
                ],
              ],
              [
                "Aquaponie",
                "poisson",
                "cyan",
                "/aquaponie",
                [
                  ["Poissons", ateliers?.population ?? "—"],
                  [
                    "Biomasse",
                    ateliers?.biomasse != null
                      ? formatNombre(ateliers.biomasse, 2) + " kg"
                      : "—",
                  ],
                  ["Contrôle eau", shortDate(ateliers?.eau)],
                ],
              ],
              ["Ovins", "ovins", "ochre", "/ovins", []],
              [
                "Cultures",
                "plante",
                "green",
                "/cultures",
                [
                  ["En aquaponie", ateliers?.actives ?? "—"],
                  ["Prochaine récolte", shortDate(ateliers?.prochaine)],
                  ["Dernière récolte", shortDate(ateliers?.derniere)],
                ],
              ],
            ] as const
          ).map(([name, icon, color, to, rows]) => (
            <Link
              className="fh-card fh-work"
              data-tone={color}
              to={to}
              key={name}
            >
              <strong>
                <i>
                  <PageIcon name={icon} />
                </i>
                {name}
                <PageIcon name="chevron" />
              </strong>
              {rows.length ? (
                rows.map(([label, value]) => (
                  <span key={label}>
                    {label}
                    <b>{value}</b>
                  </span>
                ))
              ) : (
                <small>Suivi du troupeau indisponible</small>
              )}
            </Link>
          ))}
        </div>
      </section>
      <section>
        <div className="fh-head">
          <h2>Alertes et points de vigilance</h2>
          {alertesPrioritaires.length > 4 && (
            <button
              onClick={() => setExpanded(!expanded)}
              aria-expanded={expanded}
            >
              {expanded
                ? "Réduire"
                : "Tout voir (" + alertesPrioritaires.length + ")"}
            </button>
          )}
        </div>
        {alertesPrioritaires.length ? (
          <div
            className="fh-grid fh-alerts"
            style={expanded ? { maxHeight: "none" } : undefined}
          >
            {alertesPrioritaires.slice(0, expanded ? undefined : 4).map((a) => (
              <Link
                key={a.id}
                className="fh-card fh-line"
                data-tone={a.tone}
                to={a.to}
                onClick={
                  a.id === "meteo-vigilance"
                    ? (e) => {
                        e.preventDefault();
                        setMeteoOpen(true);
                      }
                    : undefined
                }
              >
                <i>
                  <PageIcon name={a.icon} />
                </i>
                <div>
                  <b>{a.title}</b>
                  <small>{a.detail}</small>
                </div>
                <PageIcon name="chevron" />
              </Link>
            ))}
          </div>
        ) : (
          <div
            className="fh-card fh-line"
            data-tone={errors.length || meteoErreur ? "warning" : "green"}
          >
            <PageIcon
              name={errors.length || meteoErreur ? "alerte" : "valide"}
            />
            {errors.length || meteoErreur
              ? "Aucune alerte connue · Sources partielles"
              : "Aucune alerte en cours"}
          </div>
        )}
      </section>
      <section>
        <h2>Actions rapides</h2>
        <div className="fh-grid fh-actions">
          <Link to="/volailles/saisie-quotidienne" data-tone="blue">
            <PageIcon name="releve" />
            Saisie quotidienne
          </Link>
          <Link
            to="/volailles"
            state={{ actionAccueil: "mortalite" }}
            data-tone="danger"
          >
            <PageIcon name="mortalite" />
            Saisir une mortalité
          </Link>
          <Link
            to="/volailles"
            state={{ actionAccueil: "livraison" }}
            data-tone="purple"
          >
            <PageIcon name="livraison" />
            Livraison d’aliment
          </Link>
          <button
            data-tone="warning"
            disabled={!taskTableReady}
            onClick={() => openTaskModal()}
          >
            <PageIcon name="plus" />
            Ajouter une tâche
          </button>
        </div>
      </section>
      <div className="fh-pair">
        <section className="fh-card">
          <div className="fh-head">
            <h2>
              <PageIcon name="calendrier" />
              Ma journée
            </h2>
            <Link to="/planning">
              Planning complet <PageIcon name="chevron" />
            </Link>
          </div>
          <small>Aujourd’hui et les 7 prochains jours</small>
          <div className="fh-list">
            {semaine.map((e) => (
              <Link className="fh-row" key={e.id} to={"/planning?event="+encodeURIComponent(e.id)}>
                <time dateTime={e.iso}>
                  {e.iso === today
                    ? "Aujourd’hui"
                    : formatDate(e.iso).slice(0, 5)}
                </time>
                {e.title}{e.lotLabel?" · Lot "+e.lotLabel:""}
                <PageIcon name="chevron" />
              </Link>
            ))}
          </div>
          {!semaine.length && (
            <p>
              {errors.includes("planning") || !effectifOk
                ? "Planning incomplet"
                : "Aucun événement prévu."}
            </p>
          )}
        </section>
        <section className="fh-card">
          <div className="fh-head">
            <h2>
              <PageIcon name="taches" />
              Tâches à faire
            </h2>
            <button disabled={!taskTableReady} onClick={() => openTaskModal()}>
              <PageIcon name="plus" />
              Ajouter une tâche
            </button>
          </div>
          {!taskTableReady ? (
            <p>Tâches indisponibles.</p>
          ) : (
            <>
              <small>{pending.length} en attente</small>
              <div className="fh-list">
                {sorted.map((t) => {
                  const late =
                    t.status === "todo" && t.due_date && t.due_date < today;
                  return (
                    <div className="fh-row" key={t.id}>
                      <input
                        aria-label={t.title}
                        type="checkbox"
                        checked={t.status === "done"}
                        onChange={() => toggleTaskStatus(t)}
                      />
                      <div>
                        <b>{t.title}</b>
                        {t.description && <small>{t.description}</small>}
                        <small
                          className={
                            late ||
                            (t.priority === "urgent" && t.status === "todo")
                              ? "fh-red"
                              : ""
                          }
                        >
                          {t.status === "done"
                            ? "Terminée"
                            : t.priority === "urgent"
                              ? "Urgente"
                              : "Normale"}{" "}
                          · {late ? "En retard · " : ""}
                          {formatDateOptionnelle(t.due_date)}
                        </small>
                      </div>
                      <button
                        title="Modifier la tâche"
                        onClick={() => openTaskModal(t)}
                      >
                        <PageIcon name="modifier" />
                      </button>
                      <button
                        title="Supprimer la tâche"
                        onClick={() => deleteTask(t)}
                      >
                        <PageIcon name="supprimer" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </section>
      </div>
      <section className="fh-card">
        <div className="fh-head">
          <h2>
            <PageIcon name="volaille" />
            Situation de l’atelier volailles
          </h2>
          <Link to="/volailles">
            Résumé volailles
            <PageIcon name="chevron" />
          </Link>
        </div>
        {effectifOk && (
          <>
            <div className="fh-grid fh-stats">
              {[
                ["Sujets présents", formatNombre(restants)],
                ["Lots actifs", totalLotsActifs],
                ["Sujets sortis", formatNombre(sortis)],
                ["Mortalité cumulée", pct(mortalites)],
              ].map(([label, v]) => (
                <div key={label}>
                  {label}
                  <strong>{v}</strong>
                </div>
              ))}
            </div>
            {Boolean(sujetsInitiaux) && (
              <>
                <div className="fh-bar">
                  {[restants, sortis, mortalites].map((n, i) => (
                    <span key={i} style={{ flex: n }} />
                  ))}
                </div>
                <div className="fh-key">
                  {[restants, sortis, mortalites].map((n, i) => (
                    <span key={i}>
                      {["Présents", "Sortis", "Mortalités"][i]}{" "}
                      <b>{formatNombre(n)}</b> · {pct(n)}
                    </span>
                  ))}
                </div>
              </>
            )}
          </>
        )}
        <div className="fh-foot">
          <Link to="/volailles/alimentation?onglet=stock">
            <PageIcon name="stock" />
            <div>
              Stock et commandes
              <small>
                {stock} · Autonomie{" "}
                {stockOk && Number.isFinite(autonomieJours)
                  ? Math.floor(autonomieJours) + " j"
                  : "non estimable"}
              </small>
            </div>
            <PageIcon name="chevron" />
          </Link>
          <Link to="/volailles/saisie-quotidienne">
            <PageIcon name="releve" />
            <div>
              Saisie quotidienne
              <small>
                {progress
                  ? progress.renseignes.length +
                    " lots renseignés · " +
                    progress.aRenseigner.length +
                    " à renseigner"
                  : "Progression indisponible"}
              </small>
            </div>
            <PageIcon name="chevron" />
          </Link>
        </div>
      </section>
      <SituationAquaponie data={ateliers} onSaved={m=>setAteliers(a=>{
        if(!a)return a
        const mesures=trierMesuresEau([m,...(a.mesures??[]).filter(row=>row.id!==m.id)])
        return {...a,mesures,eau:mesures[0].measure_date}
      })}/>
      <section className="fh-card">
        <div className="fh-head">
          <h2>
            <PageIcon name="releve" />
            Bloc-notes
          </h2>
          <button disabled={!noteTableReady} onClick={() => openNoteModal()}>
            <PageIcon name="plus" />
            Nouvelle note
          </button>
        </div>
        {!noteTableReady ? (
          <p>Notes indisponibles.</p>
        ) : !notes.length ? (
          <small>Aucune note enregistrée.</small>
        ) : (
          <div className="fh-notes">
            {[...notes]
              .sort((a, b) => Number(b.is_pinned) - Number(a.is_pinned))
              .map((n) => (
                <article className="fh-row" key={n.id}>
                  <div>
                    <b>{n.title}</b>
                    <small>
                      {n.category && n.category + " · "}
                      {shortDate(n.created_at)}
                    </small>
                    {n.content}
                  </div>
                  <button
                    title={n.is_pinned ? "Désépingler" : "Épingler"}
                    aria-pressed={n.is_pinned}
                    onClick={() => toggleNotePinned(n)}
                  >
                    <svg
                      viewBox="0 0 24 24"
                      fill={n.is_pinned ? "currentColor" : "none"}
                      stroke="currentColor"
                      strokeWidth="1.7"
                    >
                      <path d="M7 3h10l-2 2v5l4 4v1H5v-1l4-4V5ZM12 15v7" />
                    </svg>
                  </button>
                  <button
                    title="Modifier la note"
                    onClick={() => openNoteModal(n)}
                  >
                    <PageIcon name="modifier" />
                  </button>
                  <button
                    title="Supprimer la note"
                    onClick={() => deleteNote(n)}
                  >
                    <PageIcon name="supprimer" />
                  </button>
                </article>
              ))}
          </div>
        )}
      </section>
      {taskModalOpen && (
        <div className="poultry-modal-backdrop">
          <section className="poultry-modal poultry-modal-small">
            <ModalCloseButton
              onClick={() => setTaskModalOpen(false)}
              disabled={saving}
            />
            <div className="poultry-modal-header">
              <span className="poultry-modal-icon">
                <PageIcon name="taches" />
              </span>
              <div>
                <h2>
                  {editingTaskId ? "Modifier la tâche" : "Ajouter une tâche"}
                </h2>
                <p>Notez une action à suivre sur l’exploitation.</p>
              </div>
            </div>
            <div className="poultry-form-stack">
              <label>
                Titre
                <input
                  value={taskForm.title}
                  onChange={(event) =>
                    setTaskForm((current) => ({
                      ...current,
                      title: event.target.value,
                    }))
                  }
                />
              </label>
              <label>
                Description
                <input
                  value={taskForm.description}
                  onChange={(event) =>
                    setTaskForm((current) => ({
                      ...current,
                      description: event.target.value,
                    }))
                  }
                />
              </label>
              <label>
                Échéance
                <input
                  type="date"
                  value={taskForm.due_date}
                  onChange={(event) =>
                    setTaskForm((current) => ({
                      ...current,
                      due_date: event.target.value,
                    }))
                  }
                />
              </label>
              <label>
                Priorité
                <select
                  value={taskForm.priority}
                  onChange={(event) =>
                    setTaskForm((current) => ({
                      ...current,
                      priority: event.target.value as DashboardTask["priority"],
                    }))
                  }
                >
                  <option value="normal">Normale</option>
                  <option value="urgent">Urgente</option>
                </select>
              </label>
            </div>
            <div className="poultry-modal-actions">
              <button
                type="button"
                className="poultry-modal-primary"
                onClick={saveTask}
                disabled={saving}
              >
                Enregistrer
              </button>
              <button
                type="button"
                className="poultry-modal-secondary"
                onClick={() => setTaskModalOpen(false)}
                disabled={saving}
              >
                Annuler
              </button>
            </div>
          </section>
        </div>
      )}

      {noteModalOpen && (
        <div className="poultry-modal-backdrop">
          <section className="poultry-modal poultry-modal-small">
            <ModalCloseButton
              onClick={() => setNoteModalOpen(false)}
              disabled={saving}
            />
            <div className="poultry-modal-header">
              <span className="poultry-modal-icon">
                <PageIcon name="releve" />
              </span>
              <div>
                <h2>{editingNoteId ? "Modifier la note" : "Nouvelle note"}</h2>
                <p>Conservez une information importante.</p>
              </div>
            </div>
            <div className="poultry-form-stack">
              <label>
                Titre
                <input
                  value={noteForm.title}
                  onChange={(event) =>
                    setNoteForm((current) => ({
                      ...current,
                      title: event.target.value,
                    }))
                  }
                />
              </label>
              <label>
                Note
                <input
                  value={noteForm.content}
                  onChange={(event) =>
                    setNoteForm((current) => ({
                      ...current,
                      content: event.target.value,
                    }))
                  }
                />
              </label>
              <label>
                Catégorie
                <input
                  value={noteForm.category}
                  onChange={(event) =>
                    setNoteForm((current) => ({
                      ...current,
                      category: event.target.value,
                    }))
                  }
                  placeholder="Ex. Organisation"
                />
              </label>
              <label className="dashboard-checkbox-field">
                <input
                  type="checkbox"
                  checked={noteForm.is_pinned}
                  onChange={(event) =>
                    setNoteForm((current) => ({
                      ...current,
                      is_pinned: event.target.checked,
                    }))
                  }
                />{" "}
                Épingler la note
              </label>
            </div>
            <div className="poultry-modal-actions">
              <button
                type="button"
                className="poultry-modal-primary"
                onClick={saveNote}
                disabled={saving}
              >
                Enregistrer
              </button>
              <button
                type="button"
                className="poultry-modal-secondary"
                onClick={() => setNoteModalOpen(false)}
                disabled={saving}
              >
                Annuler
              </button>
            </div>
          </section>
        </div>
      )}

      {meteoOpen && (
        <div
          className="poultry-modal-backdrop"
          onClick={() => setMeteoOpen(false)}
        >
          <div
            className="weather-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              className="weather-modal-close"
              onClick={() => setMeteoOpen(false)}
              aria-label="Fermer"
            >
              ×
            </button>
            <div className="weather-modal-heading">
              <span>
                <PageIcon name={meteo ? iconeMeteo(meteo.code) : "nuage"} />
              </span>
              <div>
                <h2>Météo à Sainte-Luce</h2>
                <p>
                  {meteo
                    ? `${meteoCode(meteo.code).label} · Ressenti ${Math.round(meteo.ressenti)} °C`
                    : "Prévisions temporairement indisponibles."}
                </p>
              </div>
            </div>
            {meteo && (
              <>
                <div className="weather-current">
                  <strong>{Math.round(meteo.temperature)} °C</strong>
                  <span>Pluie {Math.round(meteo.pluie)} %</span>
                  <span>Vent {Math.round(meteo.vent)} km/h</span>
                </div>
                <div className="weather-forecast">
                  {meteo.jours.slice(0, 3).map((jour) => (
                    <article key={jour.date}>
                      <strong>
                        {new Date(`${jour.date}T00:00:00`).toLocaleDateString(
                          "fr-FR",
                          { weekday: "short" },
                        )}
                      </strong>
                      <span className="weather-forecast-icon">
                        <PageIcon name={iconeMeteo(jour.code)} />
                      </span>
                      <b>
                        {Math.round(jour.temperatureMax)}° /{" "}
                        {Math.round(jour.temperatureMin)}°
                      </b>
                      <small>
                        Pluie {Math.round(jour.pluie)} % · Vent{" "}
                        {Math.round(jour.vent)} km/h
                      </small>
                    </article>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default Accueil;
