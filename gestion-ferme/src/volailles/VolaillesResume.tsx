import { ChoixEspeceSica } from './ChoixEspeceSica';
import { erreurEspece, especeSica, type LotAvecEspece, type EspeceSica } from './especeSica';
import './VolaillesResume.css';
import PageHeader, { PageIcon, type PageIconName } from '../components/PageHeader';
import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { verifierConsommationIdentique } from "./controlesCoherenceService";
import toast from "react-hot-toast";
import ModalCloseButton from "../components/ModalCloseButton";
import { supabase } from "../supabaseClient";
import { dateDepuisArrivee, genererEvenementsVolailles, reglesSuiviVolaille } from "../outils/evenementsVolailles";
import { formatNombre } from "../outils/formatNombre";

type SicaLot = LotAvecEspece & {
  id: string;
  nom: string;
  batiment: string | null;
  date_arrivee: string;
  quantite: number;
  sujets_restants: number | null;
  nb_morts: number | null;
  is_active: boolean;
};

type DirectLot = {
  id: string;
  name: string;
  species: "poulet" | "pintade";
  arrival_date: string;
  initial_quantity: number;
  remaining_quantity: number;
  mortality_count: number;
  location: string | null;
  status: "elevage" | "pret" | "termine";
};

type UnifiedLot = {
  id: string;
  source: "sica" | "vente_directe";
  label: string;
  restants: number;
  dateArrivee: string;
};

type FeedReference = {
  feed_type: string;
  daily_consumption_g: number;
  age_min_days: number;
  age_max_days: number;
};

type FeedDeliveryLine = {
  feedType: string;
  sacs: string;
};

type AlertItem = {
  id: string;
  title: string;
  detail: string;
  lot: string;
  icon: PageIconName;
  open: () => void;
  tone: "info" | "warning" | "danger";
  date?: Date;
};

const priority = { danger: 0, warning: 1, info: 2 };
const eventIcons = { vaccin: "vaccin", rappel: "vaccin", analyse: "produit", livraison: "livraison" } as const;
const previewLimit = 6;

const todayStart = () => {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  return date;
};

const formatDate = (value: string) =>
  new Date(`${value}T00:00:00`).toLocaleDateString("fr-FR");

const directSpeciesLabel = (species: DirectLot["species"]) =>
  species === "pintade" ? "Pintades" : "Poulets";

const directStatusLabel: Record<DirectLot["status"], string> = {
  elevage: "En élevage",
  pret: "Prêt à vendre",
  termine: "Clôturé",
};

const POIDS_SAC_KG = 25;
const nouvelleLigneLivraison = (): FeedDeliveryLine => ({
  feedType: "",
  sacs: "",
});
const DEFAULT_MORTALITY_ALERT_THRESHOLD = 15;

const todayIso = () => {
  const date = new Date();
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
};

const ageEntreDates = (dateArrivee: string, dateCible: string) => {
  const arrivee = new Date(`${dateArrivee}T00:00:00`);
  const cible = new Date(`${dateCible}T00:00:00`);
  return Math.max(0, Math.floor((cible.getTime() - arrivee.getTime()) / 86400000));
};

export default function VolaillesResume() {
  const [sicaLots, setSicaLots] = useState<SicaLot[]>([]);
  const [directLots, setDirectLots] = useState<DirectLot[]>([]);
  const [loading, setLoading] = useState(true);
  const [directAvailable, setDirectAvailable] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedTypes, setFeedTypes] = useState<string[]>(["starter", "croissance", "finition"]);
  const [feedReferences, setFeedReferences] = useState<FeedReference[]>([]);
  const [mortalityAlertThreshold, setMortalityAlertThreshold] = useState(DEFAULT_MORTALITY_ALERT_THRESHOLD);
  const [mortalityModalOpen, setMortalityModalOpen] = useState(false);
  const [feedModalOpen, setFeedModalOpen] = useState(false);
  const [feedDeliveryModalOpen, setFeedDeliveryModalOpen] = useState(false);
  const [newLotChoiceModalOpen, setNewLotChoiceModalOpen] = useState(false);
  const [newSicaLotModalOpen, setNewSicaLotModalOpen] = useState(false);
  const [newDirectLotModalOpen, setNewDirectLotModalOpen] = useState(false);
  const [mortalityLotKey, setMortalityLotKey] = useState("");
  const [mortalityDate, setMortalityDate] = useState(todayIso());
  const [mortalityCount, setMortalityCount] = useState("");
  const [feedLotKey, setFeedLotKey] = useState("");
  const [feedDate, setFeedDate] = useState(todayIso());
  const [feedType, setFeedType] = useState("");
  const [feedBags, setFeedBags] = useState("");
  const [feedSecondType, setFeedSecondType] = useState("");
  const [feedSecondBags, setFeedSecondBags] = useState("");
  const [showSecondFeed, setShowSecondFeed] = useState(false);
  const [feedNote, setFeedNote] = useState("");
  const [deliveryDate, setDeliveryDate] = useState(todayIso());
  const [deliveryLines, setDeliveryLines] = useState<FeedDeliveryLine[]>([
    nouvelleLigneLivraison(),
  ]);
  const [newSicaSpecies, setNewSicaSpecies] = useState<EspeceSica | "">("");
  const [newSicaName, setNewSicaName] = useState("");
  const [newSicaQuantity, setNewSicaQuantity] = useState("");
  const [newSicaArrivalDate, setNewSicaArrivalDate] = useState(todayIso());
  const [newSicaBuilding, setNewSicaBuilding] = useState("");
  const [newDirectName, setNewDirectName] = useState("");
  const [newDirectSpecies, setNewDirectSpecies] = useState<DirectLot["species"]>("poulet");
  const [newDirectQuantity, setNewDirectQuantity] = useState("");
  const [newDirectArrivalDate, setNewDirectArrivalDate] = useState(todayIso());
  const [newDirectLocation, setNewDirectLocation] = useState("");
  const [sicaDetailLot, setSicaDetailLot] = useState<SicaLot | null>(null);
  const [directDetailLot, setDirectDetailLot] = useState<DirectLot | null>(null);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      const [sicaResult, directResult, feedReferenceResult, settingsResult] = await Promise.all([
        supabase
          .from("lots_volailles")
          .select("id, nom, species, batiment, date_arrivee, quantite, sujets_restants, nb_morts, is_active")
          .eq("is_active", true)
          .order("date_arrivee", { ascending: false }),
        supabase
          .from("direct_sale_lots")
          .select("*")
          .neq("status", "termine")
          .order("arrival_date", { ascending: false }),
        supabase
          .from("feed_reference")
          .select("feed_type, daily_consumption_g, age_min_days, age_max_days")
          .order("age_min_days"),
        supabase
          .from("app_settings")
          .select("key, value")
          .eq("key", "mortality_alert_threshold")
          .maybeSingle(),
      ]);

      if (sicaResult.error) {
        console.error("Erreur chargement résumé volailles :", sicaResult.error);
        toast.error("Le résumé volailles n'a pas pu être chargé.");
      } else {
        setSicaLots((sicaResult.data || []) as SicaLot[]);
      }

      if (directResult.error) {
        setDirectAvailable(false);
        setDirectLots([]);
      } else {
        setDirectAvailable(true);
        setDirectLots((directResult.data || []) as DirectLot[]);
      }

      if (!feedReferenceResult.error) {
        setFeedReferences(
          (feedReferenceResult.data || []).map((item) => ({
            feed_type: String(item.feed_type || ""),
            daily_consumption_g: Number(item.daily_consumption_g) || 0,
            age_min_days: Number(item.age_min_days) || 0,
            age_max_days: Number(item.age_max_days) || 0,
          }))
        );
        const types = Array.from(
          new Set((feedReferenceResult.data || []).map((item) => String(item.feed_type || "").trim()).filter(Boolean))
        );
        if (types.length) setFeedTypes(types);
      }

      if (!settingsResult.error && settingsResult.data) {
        const value = Number(settingsResult.data.value);
        if (Number.isFinite(value)) setMortalityAlertThreshold(value);
      }

      setLoading(false);
    };
    load();
  }, []);

  const reloadLots = async () => {
    const [sicaResult, directResult] = await Promise.all([
      supabase
        .from("lots_volailles")
        .select("id, nom, species, batiment, date_arrivee, quantite, sujets_restants, nb_morts, is_active")
        .eq("is_active", true)
        .order("date_arrivee", { ascending: false }),
      supabase
        .from("direct_sale_lots")
        .select("*")
        .neq("status", "termine")
        .order("arrival_date", { ascending: false }),
    ]);
    if (!sicaResult.error) setSicaLots((sicaResult.data || []) as SicaLot[]);
    if (!directResult.error) setDirectLots((directResult.data || []) as DirectLot[]);
  };

  const allLots: UnifiedLot[] = [
    ...sicaLots.map((lot) => ({
      id: lot.id,
      source: "sica" as const,
      label: `SICA · ${lot.nom}`,
      restants: lot.sujets_restants ?? lot.quantite ?? 0,
      dateArrivee: lot.date_arrivee,
    })),
    ...directLots.map((lot) => ({
      id: lot.id,
      source: "vente_directe" as const,
      label: `Vente directe · ${lot.name}`,
      restants: Number(lot.remaining_quantity) || 0,
      dateArrivee: lot.arrival_date,
    })),
  ];

  const selectedFeedLot = allLots.find((lot) => `${lot.source}:${lot.id}` === feedLotKey) || null;
  const feedSuggestion = selectedFeedLot && feedDate
    ? (() => {
        const age = ageEntreDates(selectedFeedLot.dateArrivee, feedDate);
        const reference = feedReferences.find(
          (item) => age >= item.age_min_days && age <= item.age_max_days
        );
        if (!reference) return null;
        const sacs = (reference.daily_consumption_g * selectedFeedLot.restants) / 1000 / POIDS_SAC_KG;
        return { age, reference, sacs };
      })()
    : null;

  const openMortalityShortcut = () => {
    setMortalityLotKey("");
    setMortalityDate(todayIso());
    setMortalityCount("");
    setMortalityModalOpen(true);
  };

  const openFeedShortcut = () => {
    setFeedLotKey("");
    setFeedDate(todayIso());
    setFeedType(feedTypes[0] || "");
    setFeedBags("");
    setFeedSecondType("");
    setFeedSecondBags("");
    setShowSecondFeed(false);
    setFeedNote("");
    setFeedModalOpen(true);
  };

  const openFeedDeliveryShortcut = () => {
    setDeliveryDate(todayIso());
    setDeliveryLines([nouvelleLigneLivraison()]);
    setFeedDeliveryModalOpen(true);
  };

  const openNewSicaLot = () => {
    setNewSicaSpecies("");
    setNewSicaName("");
    setNewSicaQuantity("");
    setNewSicaArrivalDate(todayIso());
    setNewSicaBuilding("");
    setNewSicaLotModalOpen(true);
  };

  const openNewDirectLot = () => {
    setNewDirectName("");
    setNewDirectSpecies("poulet");
    setNewDirectQuantity("");
    setNewDirectArrivalDate(todayIso());
    setNewDirectLocation("");
    setNewDirectLotModalOpen(true);
  };

  useEffect(() => {
    if (feedSuggestion) {
      setFeedType(feedSuggestion.reference.feed_type);
    }
  }, [feedSuggestion?.reference.feed_type]);

  const saveMortality = async () => {
    const selected = allLots.find((lot) => `${lot.source}:${lot.id}` === mortalityLotKey);
    const count = Number(mortalityCount);
    if (!selected || !mortalityDate || !Number.isFinite(count) || count <= 0) {
      toast.error("Choisissez un lot, une date et un nombre positif.");
      return;
    }
    if (count > selected.restants) {
      toast.error(`Il ne reste que ${formatNombre(selected.restants)} sujets dans ce lot.`);
      return;
    }

    setSaving(true);
    if (selected.source === "sica") {
      const { error } = await supabase.from("mortalites_volailles").insert({
        lot_id: selected.id,
        date: mortalityDate,
        nombre: count,
      });
      if (error) {
        console.error("Erreur mortalité SICA :", error);
        toast.error("La mortalité n'a pas pu être enregistrée.");
      } else {
        toast.success("Mortalité enregistrée.");
        setMortalityModalOpen(false);
        await reloadLots();
      }
    } else {
      const lot = directLots.find((item) => item.id === selected.id);
      if (!lot) {
        setSaving(false);
        return;
      }
      const remainingQuantity = Math.max(0, lot.remaining_quantity - count);
      const { error: mortalityError } = await supabase.from("direct_sale_mortalities").insert({
        lot_id: selected.id,
        date: mortalityDate,
        quantity: count,
      });
      if (mortalityError) {
        console.error("Erreur détail mortalité vente directe :", mortalityError);
        toast.error("La mortalité n'a pas pu être enregistrée.");
        setSaving(false);
        return;
      }
      const { error } = await supabase
        .from("direct_sale_lots")
        .update({
          mortality_count: lot.mortality_count + count,
          remaining_quantity: remainingQuantity,
          status: remainingQuantity === 0 ? "termine" : lot.status,
        })
        .eq("id", selected.id);
      if (error) {
        console.error("Erreur mortalité vente directe :", error);
        toast.error("La mortalité n'a pas pu être enregistrée.");
      } else {
        toast.success("Mortalité enregistrée.");
        setMortalityModalOpen(false);
        await reloadLots();
      }
    }
    setSaving(false);
  };

  const saveFeedConsumption = async () => {
    if (saving) return;
    const selected = allLots.find((lot) => `${lot.source}:${lot.id}` === feedLotKey);
    const bags = Number(feedBags);
    const secondTypeRenseigne = feedSecondType.trim() !== "";
    const secondBagsRenseigne = feedSecondBags.trim() !== "";
    const secondBags = Number(feedSecondBags);
    if (!selected || !feedDate || !feedType || !Number.isFinite(bags) || bags <= 0) {
      toast.error("Complétez le lot, la date, l'aliment et le nombre de sacs.");
      return;
    }
    if (feedDate < selected.dateArrivee) {
      toast.error('La consommation ne peut pas précéder l’arrivée du lot.'); return;
    }
    if (secondTypeRenseigne || secondBagsRenseigne) {
      if (!secondTypeRenseigne || !Number.isFinite(secondBags) || secondBags <= 0) {
        toast.error("Complétez le deuxième aliment ou laissez-le vide.");
        return;
      }
      if (feedType.trim().toLowerCase() === feedSecondType.trim().toLowerCase()) {
        toast.error("Choisissez deux aliments différents pour la transition.");
        return;
      }
    }

    setSaving(true);
    const primaryPayload = {
      lot_id: selected.source === "sica" ? selected.id : null,
      direct_sale_lot_id: selected.source === "vente_directe" ? selected.id : null,
      source_type: selected.source,
      date: feedDate,
      feed_type: feedType,
      quantite_kg: bags * POIDS_SAC_KG,
      note: feedNote.trim() || null,
    };
    const payloads = secondTypeRenseigne
      ? [
          primaryPayload,
          {
            ...primaryPayload,
            feed_type: feedSecondType,
            quantite_kg: secondBags * POIDS_SAC_KG,
          },
        ]
      : [primaryPayload];
    try {
      const doublon = await verifierConsommationIdentique(selected.id, selected.source, feedDate, payloads);
      if (doublon && !window.confirm('Une consommation identique existe déjà pour ce lot, ce jour et cet aliment. Confirmer une saisie supplémentaire ?')) { setSaving(false); return; }
    } catch (error) {
      console.error('Erreur contrôle consommation :', error);
      toast.error('Impossible de vérifier les consommations existantes. Réessayez avant d’enregistrer.'); setSaving(false); return;
    }
    const { error } = await supabase.from("consommations_aliment").insert(payloads);
    if (error) {
      console.error("Erreur consommation depuis résumé :", error);
      toast.error("La consommation n'a pas pu être enregistrée.");
    } else {
      toast.success("Consommation enregistrée.");
      setFeedSecondType("");
      setFeedSecondBags("");
      setShowSecondFeed(false);
      setFeedModalOpen(false);
    }
    setSaving(false);
  };

  const saveFeedDelivery = async () => {
  const lignes = deliveryLines.map((line) => ({
    feedType: line.feedType,
    bags: Number(line.sacs),
  }));
  if (
    !deliveryDate ||
      lignes.length === 0 ||
      lignes.some(
        (line) =>
          !line.feedType ||
          !Number.isFinite(line.bags) ||
          line.bags <= 0
      )
    ) {
      toast.error("Complétez la date, l'aliment et le nombre de sacs.");
      return;
    }

    setSaving(true);
    const payloads = lignes.map((line) => ({
      date: deliveryDate,
      feed_type: line.feedType,
      quantite_kg: line.bags * POIDS_SAC_KG,
      fournisseur: null,
      prix_total_ht: null,
      note: null,
    }));
    const { error } = await supabase.from("livraisons_aliment").insert(payloads);
    if (error) {
      console.error("Erreur livraison aliment depuis résumé :", error);
      toast.error("La livraison d'aliment n'a pas pu être enregistrée.");
    } else {
      toast.success(payloads.length > 1 ? "Livraisons d'aliment ajoutées au stock." : "Livraison d'aliment ajoutée au stock.");
      setDeliveryLines([nouvelleLigneLivraison()]);
      setFeedDeliveryModalOpen(false);
    }
    setSaving(false);
  };

  const saveNewSicaLot = async () => {
    if (!newSicaSpecies) {
      toast.error("Choisissez une espèce.");
      return;
    }
    const quantity = Number(newSicaQuantity);
    if (!newSicaName.trim() || !newSicaArrivalDate || !newSicaBuilding.trim() || !Number.isInteger(quantity) || quantity <= 0) {
      toast.error("Complétez le numéro du lot, le bâtiment, la date et l'effectif.");
      return;
    }

    setSaving(true);
    const { error } = await supabase.from("lots_volailles").insert({
      species: newSicaSpecies,
      nom: newSicaName.trim(),
      quantite: quantity,
      date_arrivee: newSicaArrivalDate,
      batiment: newSicaBuilding.trim(),
      mortalites: [],
      evenements: genererEvenementsVolailles(newSicaArrivalDate, newSicaSpecies, newSicaBuilding).map(({ title, date }) => ({
        title,
        date: date.toISOString(),
      })),
      couleur: "#15803d",
      sujets_restants: quantity,
      nb_morts: 0,
      is_active: true,
    });
    if (error) {
      console.error("Erreur création lot SICA depuis résumé :", error);
      toast.error(erreurEspece(error, "Le lot SICA n'a pas pu être créé."));
    } else {
      toast.success("Lot SICA créé.");
      setNewSicaLotModalOpen(false);
      await reloadLots();
    }
    setSaving(false);
  };

  const saveNewDirectLot = async () => {
    const quantity = Number(newDirectQuantity);
    if (!newDirectName.trim() || !newDirectArrivalDate || !newDirectLocation.trim() || !Number.isInteger(quantity) || quantity <= 0) {
      toast.error("Complétez le numéro du lot, l'emplacement, la date et l'effectif.");
      return;
    }

    setSaving(true);
    const { error } = await supabase.from("direct_sale_lots").insert({
      name: newDirectName.trim(),
      species: newDirectSpecies,
      arrival_date: newDirectArrivalDate,
      initial_quantity: quantity,
      remaining_quantity: quantity,
      mortality_count: 0,
      status: "elevage",
      location: newDirectLocation.trim(),
      notes: null,
    });
    if (error) {
      console.error("Erreur création lot vente directe depuis résumé :", error);
      toast.error("Le lot Vente directe n'a pas pu être créé.");
    } else {
      toast.success("Lot Vente directe créé.");
      setNewDirectLotModalOpen(false);
      await reloadLots();
    }
    setSaving(false);
  };

  const [expanded, setExpanded] = useState(false);
  const alertes = useMemo(() => {
    const items: AlertItem[] = [];
    const now = todayStart();

    sicaLots.forEach((lot) => {
      reglesSuiviVolaille(especeSica(lot), lot.batiment).forEach((regle) => {
        const date = dateDepuisArrivee(lot.date_arrivee, regle.jour);
        const jours = Math.round((date.getTime() - now.getTime()) / 86400000);
        if (jours < 0 || jours > 7) return;
        items.push({
          id: `sica-${lot.id}-${regle.key}`,
          title: regle.key === "livraison" ? "Livraison indicative (J70)" : regle.title,
          lot: lot.nom,
          detail: jours === 0 ? "Aujourd’hui" : `Dans ${jours} j`,
          icon: eventIcons[regle.key],
          tone: regle.tone,
          open: () => setSicaDetailLot(lot),
          date,
        });
      });

      const taux = lot.quantite > 0 ? ((lot.nb_morts || 0) / lot.quantite) * 100 : 0;
      if (taux > mortalityAlertThreshold) {
        items.push({
          id: `mortalite-${lot.id}`,
          title: "Mortalité à surveiller",
          lot: lot.nom,
          detail: `${formatNombre(taux, 1)} %`,
          icon: "mortalite",
          tone: "danger",
          open: () => setSicaDetailLot(lot),
        });
      }
    });

    directLots.forEach((lot) => {
      if (lot.status === "pret") {
        items.push({
          id: `direct-${lot.id}`,
          title: "Lot prêt à vendre",
          lot: lot.name,
          detail: `${formatNombre(lot.remaining_quantity)} sujets disponibles`,
          icon: "vente",
          tone: "info",
          open: () => setDirectDetailLot(lot),
        });
      }
    });

    return items.sort((a, b) => priority[a.tone] - priority[b.tone] ||
      (a.date ?? now).getTime() - (b.date ?? now).getTime());
  }, [directLots, mortalityAlertThreshold, sicaLots]);

  // Raccourcis de l’accueil, consommés une seule fois après chargement.
  const { state, pathname } = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    if (loading) return;
    if (state?.actionAccueil === "mortalite") openMortalityShortcut();
    else if (state?.actionAccueil === "livraison") openFeedDeliveryShortcut();
    else return;
    navigate(pathname, { replace: true, state: null });
  }, [loading, state, pathname, navigate]);

  if (loading) {
    return <div className="dashboard-loading">Chargement du résumé volailles...</div>;
  }

  return (
    <div className="poultry-page poultry-summary-page">
      <PageHeader
        icon="volaille"
        title="Résumé volailles"
        subtitle="Vos actions du jour, vos lots actifs et les prochaines échéances."
      />


      {!directAvailable && (
        <div className="direct-sale-setup">
          <strong>Vente directe non initialisée</strong>
          <span>Les données de vente directe apparaîtront après installation de la table Supabase.</span>
        </div>
      )}

      <section className="vr-actions" aria-label="Raccourcis de saisie">
        {(
          [
            ["danger", "mortalite", "Saisir mortalité", "SICA ou vente directe", openMortalityShortcut],
            ["feed", "aliment", "Saisir alimentation", "Consommation quotidienne", openFeedShortcut],
            ["delivery", "livraison", "Livraison aliment", "Ajouter au stock", openFeedDeliveryShortcut],
            ["new", "plus", "Nouveau lot", "SICA ou vente directe", () => setNewLotChoiceModalOpen(true)],
          ] as const
        ).map(([tone, icon, title, description, open]) => (
          <button key={tone} type="button" className={`vr-${tone}`} onClick={open}>
            <span className="vr-icon">
              <PageIcon name={icon} />
            </span>
            <span>
              <strong>{title}</strong>
              <small>{description}</small>
            </span>
          </button>
        ))}
      </section>
      <div className="vr-grid">
        {(["sica", "vente_directe"] as const).map((source) => {
          const direct = source === "vente_directe";
          const title = direct ? "Vente directe" : "SICA Madras";
          const path = direct ? "/volailles/vente-directe" : "/volailles/sica";
          const lots = allLots.filter((lot) => lot.source === source);
          const total = lots.reduce((sum, lot) => sum + Number(lot.restants), 0);
          return (
            <article key={source} className={direct ? "vr-panel vr-direct" : "vr-panel"}>
              <header>
                <span className="vr-icon">
                  <PageIcon name={direct ? "vente" : "lots"} />
                </span>
                <div>
                  <h2>Lots actifs {title}</h2>
                  {(!direct || directAvailable) && (
                    <small>
                      {formatNombre(lots.length)} lot{lots.length > 1 ? "s" : ""} ·{" "}
                      <b>{formatNombre(total)}</b> sujet{total > 1 ? "s restants" : " restant"}
                    </small>
                  )}
                </div>
                <Link to={path} aria-label={`Voir la gestion ${title}`}>
                  Voir la gestion <PageIcon name="chevron" />
                </Link>
              </header>
              {direct
                ? directLots.slice(0, previewLimit).map((lot) => (
                    <button
                      key={lot.id}
                      type="button"
                      className="vr-row"
                      onClick={() => setDirectDetailLot(lot)}
                    >
                      <strong>{lot.name}</strong>
                      <span>
                        <span className={`vr-species vr-${lot.species}`}>
                          {directSpeciesLabel(lot.species)}
                        </span>{" "}
                        · {lot.location || "Emplacement non renseigné"}
                      </span>
                      <b>
                        {formatNombre(lot.remaining_quantity)} <small>sujets</small>
                      </b>
                      <PageIcon name="chevron" />
                    </button>
                  ))
                : sicaLots.slice(0, previewLimit).map((lot) => (
                    <button
                      key={lot.id}
                      type="button"
                      className="vr-row"
                      onClick={() => setSicaDetailLot(lot)}
                    >
                      <strong>{lot.nom}</strong>
                      <span>
                        {lot.batiment || "Bâtiment non renseigné"} · Arrivé le {formatDate(lot.date_arrivee)}
                      </span>
                      <b>
                        {formatNombre(lot.sujets_restants ?? lot.quantite)} <small>sujets</small>
                      </b>
                      <PageIcon name="chevron" />
                    </button>
                  ))}
              {!lots.length && (
                <p>
                  {direct && !directAvailable ? "Vente directe indisponible." : `Aucun lot ${title} actif.`}
                </p>
              )}
              <Link className="vr-footer" to={path}>
                Voir tous les lots {title} <PageIcon name="chevron" />
              </Link>
            </article>
          );
        })}
        <article className="vr-panel vr-alerts">
          <header>
            <span className="vr-icon">
              <PageIcon name="calendrier" />
            </span>
            <h2>Échéances d’élevage et alertes</h2>
            <Link to="/planning">
              Voir le planning <PageIcon name="chevron" />
            </Link>
          </header>
          {alertes.slice(0, expanded ? undefined : previewLimit).map((item) => (
            <button type="button" key={item.id} className={`vr-alert vr-${item.tone}`} onClick={item.open}>
              <span className="vr-icon">
                <PageIcon name={item.icon} />
              </span>
              <strong>{item.title}</strong>
              <b>Lot {item.lot}</b>
              <span>{item.detail}</span>
              <span>{item.date?.toLocaleDateString("fr-FR")}</span>
              <PageIcon name="chevron" />
            </button>
          ))}
          {!alertes.length && <p>Aucune alerte en cours</p>}
          {alertes.length > previewLimit ? (
            <button
              className="vr-footer"
              type="button"
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? "Réduire la liste" : `Voir toutes les alertes (${formatNombre(alertes.length)})`}{" "}
              <PageIcon name="chevron" />
            </button>
          ) : (
            <Link className="vr-footer" to="/planning">
              Voir toutes les alertes ({formatNombre(alertes.length)}) <PageIcon name="chevron" />
            </Link>
          )}
        </article>
      </div>

      {sicaDetailLot && (
        <div className="poultry-modal-backdrop">
          <section className="poultry-modal poultry-modal-large poultry-lot-detail">
            <ModalCloseButton onClick={() => setSicaDetailLot(null)} disabled={saving} />
            <div className="poultry-modal-header poultry-detail-heading">
              <span className="poultry-modal-icon"><PageIcon name="lots" /></span>
              <div>
                <h2>Lot {sicaDetailLot.nom}</h2>
                <p>{sicaDetailLot.batiment || "Bâtiment non renseigné"} · Arrivé le {formatDate(sicaDetailLot.date_arrivee)} · {ageEntreDates(sicaDetailLot.date_arrivee, todayIso())} jours</p>
              </div>
            </div>
            <div className="poultry-detail-kpis">
              <div><span><PageIcon name="volaille" /></span><small>Effectif initial</small><strong>{formatNombre(sicaDetailLot.quantite)}</strong></div>
              <div><span><PageIcon name="valide" /></span><small>Sujets restants</small><strong>{formatNombre(sicaDetailLot.sujets_restants ?? sicaDetailLot.quantite)}</strong></div>
              <div><span className="poultry-detail-danger"><PageIcon name="mortalite" /></span><small>Mortalités</small><strong>{formatNombre(sicaDetailLot.nb_morts || 0)}</strong></div>
              <div><span>%</span><small>Taux mortalité</small><strong>{formatNombre(sicaDetailLot.quantite > 0 ? ((sicaDetailLot.nb_morts || 0) / sicaDetailLot.quantite) * 100 : 0, 2)} %</strong></div>
            </div>
            <div className="poultry-detail-grid">
              <section className="poultry-detail-section">
                <h3><span><PageIcon name="lots" /></span> Informations</h3>
                <p><b>Bâtiment :</b> {sicaDetailLot.batiment || "Non renseigné"}</p>
                <p><b>Date d'arrivée :</b> {formatDate(sicaDetailLot.date_arrivee)}</p>
                <p><b>Statut :</b> Lot actif</p>
              </section>
              <section className="poultry-detail-section">
                <h3><span><PageIcon name="chevron" /></span> Gestion complète</h3>
                <p>La fiche complète du lot reste disponible dans la page Lots SICA Madras pour les livraisons, ventes et historiques détaillés.</p>
                <Link className="poultry-detail-action-link" to="/volailles/sica" onClick={() => setSicaDetailLot(null)}>Ouvrir Lots SICA Madras</Link>
              </section>
            </div>
          </section>
        </div>
      )}

      {directDetailLot && (
        <div className="poultry-modal-backdrop">
          <section className="poultry-modal poultry-modal-large poultry-lot-detail">
            <ModalCloseButton onClick={() => setDirectDetailLot(null)} disabled={saving} />
            <div className="poultry-modal-header poultry-detail-heading">
              <span className="poultry-modal-icon"><PageIcon name="vente" /></span>
              <div>
                <h2>Lot {directDetailLot.name}</h2>
                <p>{directSpeciesLabel(directDetailLot.species)} · {directDetailLot.location || "Emplacement non renseigné"} · {ageEntreDates(directDetailLot.arrival_date, todayIso())} jours</p>
              </div>
            </div>
            <div className="poultry-detail-kpis">
              <div><span><PageIcon name="volaille" /></span><small>Effectif initial</small><strong>{formatNombre(directDetailLot.initial_quantity)}</strong></div>
              <div><span><PageIcon name="valide" /></span><small>Sujets restants</small><strong>{formatNombre(directDetailLot.remaining_quantity)}</strong></div>
              <div><span className="poultry-detail-danger"><PageIcon name="mortalite" /></span><small>Mortalités</small><strong>{formatNombre(directDetailLot.mortality_count)}</strong></div>
              <div><span>%</span><small>Taux mortalité</small><strong>{formatNombre(directDetailLot.initial_quantity > 0 ? (directDetailLot.mortality_count / directDetailLot.initial_quantity) * 100 : 0, 2)} %</strong></div>
            </div>
            <div className="poultry-detail-grid">
              <section className="poultry-detail-section">
                <h3><span><PageIcon name="vente" /></span> Informations</h3>
                <p><b>Espèce :</b> {directSpeciesLabel(directDetailLot.species)}</p>
                <p><b>Emplacement :</b> {directDetailLot.location || "Non renseigné"}</p>
                <p><b>Statut :</b> {directStatusLabel[directDetailLot.status]}</p>
              </section>
              <section className="poultry-detail-section">
                <h3><span><PageIcon name="chevron" /></span> Gestion complète</h3>
                <p>La fiche complète du lot reste disponible dans la page Vente directe pour les commandes, livraisons, règlements et historiques détaillés.</p>
                <Link className="poultry-detail-action-link" to="/volailles/vente-directe" onClick={() => setDirectDetailLot(null)}>Ouvrir Vente directe</Link>
              </section>
            </div>
          </section>
        </div>
      )}

      {mortalityModalOpen && (
        <div className="poultry-modal-backdrop">
          <section className="poultry-modal poultry-modal-medium">
            <ModalCloseButton onClick={() => setMortalityModalOpen(false)} disabled={saving} />
            <div className="poultry-modal-header">
              <span className="poultry-modal-icon"><PageIcon name="mortalite" /></span>
              <div><h2>Saisir une mortalité</h2><p>Choisissez un lot SICA Madras ou Vente directe.</p></div>
            </div>
            <div className="poultry-form-grid">
              <label>Lot<select value={mortalityLotKey} onChange={(event) => setMortalityLotKey(event.target.value)}>
                <option value="">Choisir un lot</option>
                {allLots.map((lot) => <option key={`${lot.source}-${lot.id}`} value={`${lot.source}:${lot.id}`}>{lot.label} · {formatNombre(lot.restants)} restants</option>)}
              </select></label>
              <label>Date<input type="date" value={mortalityDate} onChange={(event) => setMortalityDate(event.target.value)} /></label>
              <label>Nombre<input type="number" min="1" value={mortalityCount} onChange={(event) => setMortalityCount(event.target.value)} /></label>
            </div>
            <div className="poultry-modal-actions">
              <button type="button" className="poultry-modal-secondary" onClick={() => setMortalityModalOpen(false)} disabled={saving}>Annuler</button>
              <button type="button" className="poultry-modal-primary" onClick={saveMortality} disabled={saving}>{saving ? "Enregistrement..." : "Enregistrer"}</button>
            </div>
          </section>
        </div>
      )}

      {feedModalOpen && (
        <div className="poultry-modal-backdrop">
          <section className="poultry-modal poultry-modal-medium">
            <ModalCloseButton onClick={() => setFeedModalOpen(false)} disabled={saving} />
            <div className="poultry-modal-header">
              <span className="poultry-modal-icon"><PageIcon name="aliment" /></span>
              <div><h2>Saisir une consommation</h2><p>Enregistrer les sacs consommés par un lot.</p></div>
            </div>
            <div className="poultry-form-grid">
              <label>Lot<select value={feedLotKey} onChange={(event) => setFeedLotKey(event.target.value)}>
                <option value="">Choisir un lot</option>
                {allLots.map((lot) => <option key={`${lot.source}-${lot.id}`} value={`${lot.source}:${lot.id}`}>{lot.label}</option>)}
              </select></label>
              <label>Date<input type="date" value={feedDate} onChange={(event) => setFeedDate(event.target.value)} /></label>
              <label>Aliment<select value={feedType} onChange={(event) => setFeedType(event.target.value)}>
                <option value="">Choisir un aliment</option>
                {feedTypes.map((type) => <option key={type} value={type}>{type}</option>)}
              </select></label>
              <label>Sacs consommés (25 kg)<input type="number" min="1" step="1" value={feedBags} onChange={(event) => setFeedBags(event.target.value)} /></label>
            </div>
            {feedSuggestion && (
              <div className="feed-suggestion">
                <div>
                  <strong>Suggestion : {Math.ceil(feedSuggestion.sacs)} sacs de {feedSuggestion.reference.feed_type}</strong>
                  <span>{selectedFeedLot?.label} · {feedSuggestion.age} jours · {formatNombre(selectedFeedLot?.restants || 0)} sujets restants</span>
                </div>
                <button type="button" onClick={() => setFeedBags(String(Math.ceil(feedSuggestion.sacs)))}>
                  Utiliser
                </button>
              </div>
            )}
            <div className="feed-transition-lines">
              {showSecondFeed ? (
                <div className="direct-sale-product-line">
                  <div className="direct-sale-product-line-heading">
                    <strong>Aliment de transition</strong>
                    <button
                      type="button"
                      onClick={() => {
                        setShowSecondFeed(false);
                        setFeedSecondType("");
                        setFeedSecondBags("");
                      }}
                    >
                      ⌫
                    </button>
                  </div>
                  <div className="poultry-form-grid">
                    <label>Aliment<select value={feedSecondType} onChange={(event) => setFeedSecondType(event.target.value)}>
                      <option value="">Choisir un aliment</option>
                      {feedTypes.map((type) => <option key={type} value={type}>{type}</option>)}
                    </select></label>
                    <label>Sacs consommés (25 kg)<input type="number" min="1" step="1" value={feedSecondBags} onChange={(event) => setFeedSecondBags(event.target.value)} placeholder="Ex. 2" /></label>
                  </div>
                </div>
              ) : (
                <button type="button" className="direct-sale-add-line" onClick={() => setShowSecondFeed(true)}>
                  ＋ Ajouter un deuxième aliment
                </button>
              )}
            </div>
            <div className="poultry-form-stack feed-note-field">
              <label>Note facultative<input type="text" value={feedNote} onChange={(event) => setFeedNote(event.target.value)} /></label>
            </div>
            <div className="poultry-modal-actions">
              <button type="button" className="poultry-modal-secondary" onClick={() => setFeedModalOpen(false)} disabled={saving}>Annuler</button>
              <button type="button" className="poultry-modal-primary" onClick={saveFeedConsumption} disabled={saving}>{saving ? "Enregistrement..." : "Enregistrer"}</button>
            </div>
          </section>
        </div>
      )}

      {feedDeliveryModalOpen && (
        <div className="poultry-modal-backdrop">
          <section className="poultry-modal poultry-modal-medium">
            <ModalCloseButton onClick={() => setFeedDeliveryModalOpen(false)} disabled={saving} />
            <div className="poultry-modal-header">
              <span className="poultry-modal-icon"><PageIcon name="livraison" /></span>
              <div><h2>Ajouter une livraison d'aliment</h2><p>Enregistrer une entrée de sacs de 25 kg dans le stock.</p></div>
            </div>
            <div className="poultry-form-stack">
              <label>Date<input type="date" value={deliveryDate} onChange={(event) => setDeliveryDate(event.target.value)} /></label>
            </div>
            <div className="direct-sale-product-lines feed-delivery-lines">
              {deliveryLines.map((line, index) => (
                <div className="direct-sale-product-line" key={index}>
                  <div className="direct-sale-product-line-heading">
                    <strong>Aliment {index + 1}</strong>
                    {deliveryLines.length > 1 && (
                      <button type="button" onClick={() => setDeliveryLines((lines) => lines.filter((_, lineIndex) => lineIndex !== index))}>⌫</button>
                    )}
                  </div>
                  <div className="poultry-form-grid">
                    <label>Aliment<select value={line.feedType} onChange={(event) => setDeliveryLines((lines) => lines.map((item, lineIndex) => lineIndex === index ? { ...item, feedType: event.target.value } : item))}>
                      <option value="">Choisir un aliment</option>
                      {feedTypes.map((type) => <option key={type} value={type}>{type}</option>)}
                    </select></label>
                    <label>Sacs livrés (25 kg)<input type="number" min="1" step="1" value={line.sacs} onChange={(event) => setDeliveryLines((lines) => lines.map((item, lineIndex) => lineIndex === index ? { ...item, sacs: event.target.value } : item))} /></label>
                  </div>
                </div>
              ))}
              <button type="button" className="direct-sale-add-line" onClick={() => setDeliveryLines((lines) => [...lines, nouvelleLigneLivraison()])}>
                ＋ Ajouter un autre aliment
              </button>
            </div>
            <div className="poultry-modal-actions">
              <button type="button" className="poultry-modal-secondary" onClick={() => setFeedDeliveryModalOpen(false)} disabled={saving}>Annuler</button>
              <button type="button" className="poultry-modal-primary" onClick={saveFeedDelivery} disabled={saving}>{saving ? "Enregistrement..." : "Ajouter au stock"}</button>
            </div>
          </section>
        </div>
      )}

      {newLotChoiceModalOpen && (
        <div className="poultry-modal-backdrop">
          <section className="poultry-modal poultry-modal-medium">
            <ModalCloseButton onClick={() => setNewLotChoiceModalOpen(false)} disabled={saving} />
            <div className="poultry-modal-header">
              <span className="poultry-modal-icon"><PageIcon name="plus" /></span>
              <div><h2>Nouveau lot</h2><p>Choisissez le type de lot à créer.</p></div>
            </div>
            <div className="poultry-shortcuts">
              <button type="button" onClick={() => { setNewLotChoiceModalOpen(false); openNewSicaLot(); }}>
                <span><PageIcon name="lots" /></span><div><strong>Lot SICA Madras</strong><small>Coopérative</small></div>
              </button>
              <button type="button" onClick={() => { setNewLotChoiceModalOpen(false); openNewDirectLot(); }}>
                <span><PageIcon name="vente" /></span><div><strong>Lot Vente directe</strong><small>Poulets ou pintades</small></div>
              </button>
            </div>
          </section>
        </div>
      )}

      {newSicaLotModalOpen && (
        <div className="poultry-modal-backdrop">
          <section className="poultry-modal poultry-modal-medium">
            <ModalCloseButton onClick={() => setNewSicaLotModalOpen(false)} disabled={saving} />
            <div className="poultry-modal-header">
              <span className="poultry-modal-icon"><PageIcon name="lots" /></span>
              <div><h2>Nouveau lot SICA Madras</h2><p>Créer un lot de production coopérative.</p></div>
            </div>
            <div className="poultry-form-grid">
              <label>N° lot<input type="text" value={newSicaName} onChange={(event) => setNewSicaName(event.target.value)} placeholder="Ex. 2426" /></label>
              <ChoixEspeceSica valeur={newSicaSpecies} changer={setNewSicaSpecies} />
              <label>Bâtiment<input type="text" value={newSicaBuilding} onChange={(event) => setNewSicaBuilding(event.target.value)} placeholder="Ex. 972AFV" /></label>
              <label>Date d'arrivée<input type="date" value={newSicaArrivalDate} onChange={(event) => setNewSicaArrivalDate(event.target.value)} /></label>
              <label>Effectif<input type="number" min="1" step="1" value={newSicaQuantity} onChange={(event) => setNewSicaQuantity(event.target.value)} /></label>
            </div>
            <div className="poultry-modal-actions">
              <button type="button" className="poultry-modal-secondary" onClick={() => setNewSicaLotModalOpen(false)} disabled={saving}>Annuler</button>
              <button type="button" className="poultry-modal-primary" onClick={saveNewSicaLot} disabled={saving}>{saving ? "Enregistrement..." : "Créer le lot"}</button>
            </div>
          </section>
        </div>
      )}

      {newDirectLotModalOpen && (
        <div className="poultry-modal-backdrop">
          <section className="poultry-modal poultry-modal-medium">
            <ModalCloseButton onClick={() => setNewDirectLotModalOpen(false)} disabled={saving} />
            <div className="poultry-modal-header">
              <span className="poultry-modal-icon"><PageIcon name="vente" /></span>
              <div><h2>Nouveau lot Vente directe</h2><p>Créer un lot destiné à la vente directe.</p></div>
            </div>
            <div className="poultry-form-grid">
              <label>N° lot<input type="text" value={newDirectName} onChange={(event) => setNewDirectName(event.target.value)} placeholder="Ex. P2426" /></label>
              <label>Espèce<select value={newDirectSpecies} onChange={(event) => setNewDirectSpecies(event.target.value as DirectLot["species"])}>
                <option value="poulet">Poulets</option>
                <option value="pintade">Pintades</option>
              </select></label>
              <label>Emplacement<input type="text" value={newDirectLocation} onChange={(event) => setNewDirectLocation(event.target.value)} placeholder="Ex. Loge 1" /></label>
              <label>Date d'arrivée<input type="date" value={newDirectArrivalDate} onChange={(event) => setNewDirectArrivalDate(event.target.value)} /></label>
              <label>Effectif<input type="number" min="1" step="1" value={newDirectQuantity} onChange={(event) => setNewDirectQuantity(event.target.value)} /></label>
            </div>
            <div className="poultry-modal-actions">
              <button type="button" className="poultry-modal-secondary" onClick={() => setNewDirectLotModalOpen(false)} disabled={saving}>Annuler</button>
              <button type="button" className="poultry-modal-primary" onClick={saveNewDirectLot} disabled={saving}>{saving ? "Enregistrement..." : "Créer le lot"}</button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
