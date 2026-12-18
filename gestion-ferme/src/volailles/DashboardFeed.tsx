import "./Consommations.css";
import "./StockCommandes.css";
import { ActionIcon } from '../components/ActionButton';
import PageHeader, { PageIcon } from '../components/PageHeader';
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { verifierConsommationIdentique } from "./controlesCoherenceService";
import { joursSansSaisie } from "./controlesCoherence";
import { chargerPages } from "./chargerPages";
import toast from "react-hot-toast";
import { supabase } from "../supabaseClient";
import ModalCloseButton from "../components/ModalCloseButton";
import { formatDateCourte, formatMontant, formatNombre } from "../outils/formatNombre";

type Lot = {
  id: string;
  nom: string;
  quantite: number;
  sujets_restants: number;
  date_arrivee: string;
  source: "sica" | "vente_directe";
};

type FeedReference = {
  id: string;
  feed_type: string;
  daily_consumption_g: number;
  age_min_days: number;
  age_max_days: number;
  feed_price_ht?: number;
};

type Consommation = {
  id: string;
  lot_id: string | null;
  direct_sale_lot_id: string | null;
  source_type: "sica" | "vente_directe";
  date: string;
  feed_type: string;
  quantite_kg: number;
  note?: string | null;
};

type LivraisonStock = {
  id: string;
  date: string;
  feed_type: string;
  quantite_kg: number;
  fournisseur?: string | null;
  prix_total_ht?: number | null;
  note?: string | null;
};

type FeedDeliveryLine = {
  feedType: string;
  sacs: string;
};

const cleLot = (lot: Lot) => `${lot.source}:${lot.id}`;

function Origine({ lot }: { lot: Lot }) {
  return <span className="fc-origin" data-source={lot.source}>{lot.source === "sica" ? "SICA Madras" : "Vente directe"}</span>;
}

function Aliment({ name }: { name: string }) {
  return <span className="fc-food" data-food={normaliserAliment(name)}>{name || "—"}</span>;
}

type StockRow = {
  feedType: string;
  entrees: number;
  consommations: number;
  stock: number;
};

type StockServeurRow = {
  feed_type: string;
  entrees_kg: number;
  consommations_kg: number;
  stock_kg: number;
};

type PrevisionRow = {
  feedType: string;
  besoinSacs: number;
  stockSacs: number;
  aCommanderSacs: number;
};

type LotFeedCostRow = {
  feedType: string;
  quantiteKg: number;
  sacs: number;
  prixSac: number;
  cout: number;
};

const POIDS_SAC_KG = 25;
const PREVISION_JOURS = 7;
const HORIZON_AUTONOMIE_JOURS = 180;
const DELAI_COMMANDE_JOURS = 3;
const ORDRE_ALIMENTS = ["starter", "croissance", "finition"];
const enSacs = (quantiteKg: number) => quantiteKg / POIDS_SAC_KG;
const nouvelleLigneLivraison = (): FeedDeliveryLine => ({
  feedType: "",
  sacs: "",
});
const sacsEntiers = (quantiteSacs: number) =>
  Math.max(0, Math.round(quantiteSacs));
const normaliserAliment = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
const comparerAliments = (a: string, b: string) => {
  const indexA = ORDRE_ALIMENTS.indexOf(normaliserAliment(a));
  const indexB = ORDRE_ALIMENTS.indexOf(normaliserAliment(b));
  const rangA = indexA === -1 ? ORDRE_ALIMENTS.length : indexA;
  const rangB = indexB === -1 ? ORDRE_ALIMENTS.length : indexB;
  return rangA - rangB || a.localeCompare(b, "fr");
};
const memeAliment = (a: string, b: string) =>
  normaliserAliment(a) === normaliserAliment(b);
const libelleAliment = (value: string) => {
  const normalized = normaliserAliment(value);
  return ORDRE_ALIMENTS.includes(normalized) ? normalized : value.trim();
};
const aujourdHui = () => {
  const date = new Date();
  const annee = date.getFullYear();
  const mois = String(date.getMonth() + 1).padStart(2, "0");
  const jour = String(date.getDate()).padStart(2, "0");
  return `${annee}-${mois}-${jour}`;
};

const ajouterJoursIso = (value: string, jours: number) => {
  const date = new Date(`${value}T00:00:00`);
  date.setDate(date.getDate() + jours);
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
};

const ageEntreDates = (dateArrivee: string, dateCible: string) => {
  const arrivee = new Date(`${dateArrivee}T00:00:00`);
  const cible = new Date(`${dateCible}T00:00:00`);
  return Math.floor((cible.getTime() - arrivee.getTime()) / 86400000);
};

const ageAuJour = (dateArrivee: string, decalageJours = 0) => {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() + decalageJours);
  const dateCible = [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
  return Math.max(0, ageEntreDates(dateArrivee, dateCible));
};

const formatDate = (date: string) =>
  new Date(`${date}T00:00:00`).toLocaleDateString("fr-FR");

export default function DashboardFeed() {
  const [lots, setLots] = useState<Lot[]>([]);
  const [references, setReferences] = useState<FeedReference[]>([]);
  const [consommations, setConsommations] = useState<Consommation[]>([]);
  const [livraisons, setLivraisons] = useState<LivraisonStock[]>([]);
  const [stockServeur, setStockServeur] = useState<StockRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [directConsumptionReady, setDirectConsumptionReady] = useState(true);
  const [consommationModalOpen, setConsommationModalOpen] = useState(false);
  const [livraisonModalOpen, setLivraisonModalOpen] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const onglet = searchParams.get('onglet') === 'stock' ? 'stock' : searchParams.get('onglet') === 'references' ? 'references' : 'consommations';
  const onglets = [{ cle: 'consommations', label: 'Consommations', icone: 'aliment' }, { cle: 'stock', label: 'Stock et commandes', icone: 'stock' }, { cle: 'references', label: 'Références', icone: 'releve' }] as const;
  const changerOnglet = (valeur: string) => {
    setSearchParams(ancien => { const suivant = new URLSearchParams(ancien); suivant.set('onglet', valeur); return suivant; });
  };
  const [historyModal, setHistoryModal] = useState<"consommations" | "livraisons" | null>(null);
  const [referenceModalOpen, setReferenceModalOpen] = useState(false);
  const [referenceEnModification, setReferenceEnModification] =
    useState<FeedReference | null>(null);
  const [referenceType, setReferenceType] = useState("");
  const [referenceAgeMin, setReferenceAgeMin] = useState("");
  const [referenceAgeMax, setReferenceAgeMax] = useState("");
  const [referenceConso, setReferenceConso] = useState("");
  const [referencePrix, setReferencePrix] = useState("");
  const [consumptionSearch, setConsumptionSearch] = useState("");
  const [consumptionSourceFilter, setConsumptionSourceFilter] = useState<"tous" | "sica" | "vente_directe">("tous");
  const [consumptionStatusFilter, setConsumptionStatusFilter] = useState<"tous" | "renseigne" | "a_renseigner">("tous");
  const [deliverySearch, setDeliverySearch] = useState("");
  const [deliveryFeedFilter, setDeliveryFeedFilter] = useState("tous");
  const [coutOuvert, setCoutOuvert] = useState(false);
  const [selectedLotCostKey, setSelectedLotCostKey] = useState("");

  const [consommationLotId, setConsommationLotId] = useState("");
  const [consommationDate, setConsommationDate] = useState(aujourdHui());
  const [suiviConsommationDate, setSuiviConsommationDate] = useState(aujourdHui());
  const [consommationType, setConsommationType] = useState("");
  const [consommationSacs, setConsommationSacs] = useState("");
  const [consommationSecondType, setConsommationSecondType] = useState("");
  const [consommationSecondSacs, setConsommationSecondSacs] = useState("");
  const [afficherDeuxiemeAliment, setAfficherDeuxiemeAliment] = useState(false);
  const [consommationNote, setConsommationNote] = useState("");
  const [consommationEnModification, setConsommationEnModification] =
    useState<Consommation | null>(null);

  const [livraisonDate, setLivraisonDate] = useState(aujourdHui());
  const [livraisonType, setLivraisonType] = useState("");
  const [livraisonSacs, setLivraisonSacs] = useState("");
  const [livraisonLignes, setLivraisonLignes] = useState<FeedDeliveryLine[]>([
    nouvelleLigneLivraison(),
  ]);
  const [livraisonEnModification, setLivraisonEnModification] =
    useState<LivraisonStock | null>(null);

  const chargerDonnees = async () => {
    const [lotsResult, directLotsResult, refsResult, livraisonsResult] =
      await Promise.all([
        supabase
          .from("lots_volailles")
          .select("id, nom, quantite, sujets_restants, date_arrivee")
          .eq("is_active", true)
          .order("nom"),
        supabase
          .from("direct_sale_lots")
          .select(
            "id, name, initial_quantity, remaining_quantity, arrival_date"
          )
          .neq("status", "termine")
          .order("name"),
        supabase
          .from("feed_reference")
          .select(
            "id, feed_type, daily_consumption_g, age_min_days, age_max_days, feed_price_ht"
          )
          .order("age_min_days"),
        supabase
          .from("livraisons_aliment")
          .select(
            "id, date, feed_type, quantite_kg, fournisseur, prix_total_ht, note"
          )
          .order("date", { ascending: false }),
      ]);

    const consommationsEtendues = await chargerPages((debut, fin) => supabase
      .from("consommations_aliment").select("id, lot_id, direct_sale_lot_id, source_type, date, feed_type, quantite_kg, note")
      .order("date", { ascending: false }).order("id").range(debut, fin))
      .then(data => ({ data, error: null as unknown }), error => ({ data: [], error }));

    let consommationEtendueDisponible = true;
    let consommationError = consommationsEtendues.error;
    let consommationRows = (consommationsEtendues.data || []) as unknown as Array<
      Record<string, unknown>
    >;
    if (consommationsEtendues.error) {
      const ancienResultat = await chargerPages((debut, fin) => supabase
        .from("consommations_aliment").select("id, lot_id, date, feed_type, quantite_kg, note")
        .order("date", { ascending: false }).order("id").range(debut, fin))
        .then(data => ({ data, error: null as unknown }), error => ({ data: [], error }));
      if (!ancienResultat.error) {
        consommationEtendueDisponible = false;
        consommationError = null;
        consommationRows = (ancienResultat.data || []) as unknown as Array<
          Record<string, unknown>
        >;
      } else {
        consommationError = ancienResultat.error;
      }
    }
    setDirectConsumptionReady(consommationEtendueDisponible);

    const stockResult = await supabase.rpc("calculer_stock_aliment");
    if (!stockResult.error) {
      setStockServeur(
        ((stockResult.data || []) as StockServeurRow[]).map((item) => ({
          feedType: libelleAliment(String(item.feed_type || "")),
          entrees: Number(item.entrees_kg) || 0,
          consommations: Number(item.consommations_kg) || 0,
          stock: Number(item.stock_kg) || 0,
        }))
      );
    } else {
      setStockServeur([]);
      console.info("Calcul serveur du stock indisponible, calcul local utilisé.", stockResult.error);
    }

    const error =
      lotsResult.error ||
      directLotsResult.error ||
      refsResult.error ||
      consommationError ||
      livraisonsResult.error;

    if (error) {
      console.error("Erreur chargement alimentation:", error);
      toast.error("Le suivi d'alimentation n'a pas pu être chargé.");
    } else {
      const lotsSica = (lotsResult.data || []).map((lot) => ({
        ...lot,
        source: "sica" as const,
      }));
      const lotsVenteDirecte = (directLotsResult.data || []).map((lot) => ({
        id: lot.id,
        nom: lot.name,
        quantite: Number(lot.initial_quantity) || 0,
        sujets_restants: Number(lot.remaining_quantity) || 0,
        date_arrivee: lot.arrival_date,
        source: "vente_directe" as const,
      }));
      setLots([...lotsSica, ...lotsVenteDirecte] as Lot[]);
      setReferences(
        (refsResult.data || []).map((item) => ({
          ...item,
          feed_type: libelleAliment(String(item.feed_type || "")),
          daily_consumption_g: Number(item.daily_consumption_g) || 0,
          age_min_days: Number(item.age_min_days) || 0,
          age_max_days: Number(item.age_max_days) || 0,
          feed_price_ht: Number(item.feed_price_ht) || 0,
        })) as FeedReference[]
      );
      setConsommations(
        consommationRows.map((item) => ({
          id: String(item.id || ""),
          lot_id: item.lot_id ? String(item.lot_id) : null,
          direct_sale_lot_id: item.direct_sale_lot_id
            ? String(item.direct_sale_lot_id)
            : null,
          source_type:
            consommationEtendueDisponible &&
            item.source_type === "vente_directe"
              ? "vente_directe"
              : "sica",
          date: String(item.date || ""),
          feed_type: libelleAliment(String(item.feed_type || "")),
          quantite_kg: Number(item.quantite_kg) || 0,
          note: item.note == null ? null : String(item.note),
        })) as Consommation[]
      );
      setLivraisons(
        (livraisonsResult.data || []).map((item) => ({
          ...item,
          feed_type: libelleAliment(String(item.feed_type || "")),
          quantite_kg: Number(item.quantite_kg) || 0,
          prix_total_ht:
            item.prix_total_ht == null ? null : Number(item.prix_total_ht) || 0,
        })) as LivraisonStock[]
      );
    }
    setLoading(false);
  };

  useEffect(() => {
    chargerDonnees();
  }, []);

  const typesAliment = useMemo(
    () =>
      Array.from(
        new Map([
          ...references.map((item) => item.feed_type),
          ...consommations.map((item) => item.feed_type),
          ...livraisons.map((item) => item.feed_type),
          ...stockServeur.map((item) => item.feedType),
        ]
          .map(libelleAliment)
          .filter(Boolean)
          .map((feedType) => [normaliserAliment(feedType), feedType]))
          .values()
      ).sort(comparerAliments),
    [references, consommations, livraisons, stockServeur]
  );

  useEffect(() => {
    if (!selectedLotCostKey && lots.length) {
      setSelectedLotCostKey(`${lots[0].source}:${lots[0].id}`);
    }
  }, [lots, selectedLotCostKey]);

  const prixSacParAliment = useMemo(() => {
    const prix = new Map<string, number>();
    references.forEach((reference) => {
      const key = normaliserAliment(reference.feed_type);
      if (!key || prix.has(key)) return;
      prix.set(key, Number(reference.feed_price_ht) || 0);
    });
    return prix;
  }, [references]);

  const selectedLotCost = useMemo(
    () => lots.find((lot) => `${lot.source}:${lot.id}` === selectedLotCostKey) || null,
    [lots, selectedLotCostKey]
  );

  const lotFeedCostRows = useMemo<LotFeedCostRow[]>(() => {
    if (!selectedLotCost) return [];

    const quantites = new Map<string, { feedType: string; quantiteKg: number }>();
    consommations
      .filter((consommation) =>
        selectedLotCost.source === "vente_directe"
          ? consommation.source_type === "vente_directe" &&
            consommation.direct_sale_lot_id === selectedLotCost.id
          : consommation.source_type !== "vente_directe" &&
            consommation.lot_id === selectedLotCost.id
      )
      .forEach((consommation) => {
        const key = normaliserAliment(consommation.feed_type);
        const current = quantites.get(key) || {
          feedType: consommation.feed_type,
          quantiteKg: 0,
        };
        current.quantiteKg += Number(consommation.quantite_kg) || 0;
        quantites.set(key, current);
      });

    return Array.from(quantites.values())
      .map((item) => {
        const sacs = enSacs(item.quantiteKg);
        const prixSac = prixSacParAliment.get(normaliserAliment(item.feedType)) || 0;
        return {
          feedType: item.feedType,
          quantiteKg: item.quantiteKg,
          sacs,
          prixSac,
          cout: sacs * prixSac,
        };
      })
      .sort((a, b) => comparerAliments(a.feedType, b.feedType));
  }, [consommations, prixSacParAliment, selectedLotCost]);

  const lotFeedCostTotal = lotFeedCostRows.reduce(
    (total, row) => total + row.cout,
    0
  );

  useEffect(() => {
    if (!consommationType && typesAliment.length) {
      setConsommationType(typesAliment[0]);
    }
    if (!livraisonType && typesAliment.length) {
      setLivraisonType(typesAliment[0]);
    }
  }, [typesAliment, consommationType, livraisonType]);

  const lotConsommationSelectionne = useMemo(
    () =>
      lots.find(
        (lot) => `${lot.source}:${lot.id}` === consommationLotId
      ) || null,
    [lots, consommationLotId]
  );

  const suggestionConsommation = useMemo(() => {
    if (!lotConsommationSelectionne || !consommationDate) return null;

    const age = ageEntreDates(
      lotConsommationSelectionne.date_arrivee,
      consommationDate
    );
    if (age < 0) return null;

    const reference = references.find(
      (item) => age >= item.age_min_days && age <= item.age_max_days
    );
    if (!reference) return null;

    const sujets =
      lotConsommationSelectionne.sujets_restants == null
        ? Number(lotConsommationSelectionne.quantite) || 0
        : Number(lotConsommationSelectionne.sujets_restants) || 0;
    const sacs =
      (reference.daily_consumption_g * sujets) /
      1000 /
      POIDS_SAC_KG;

    return { age, reference, sujets, sacs };
  }, [lotConsommationSelectionne, consommationDate, references]);

  useEffect(() => {
    if (suggestionConsommation && !consommationEnModification) {
      setConsommationType(suggestionConsommation.reference.feed_type);
    }
  }, [suggestionConsommation, consommationEnModification]);

  const stock = useMemo<StockRow[]>(
    () => {
      if (stockServeur.length > 0) {
        return [...stockServeur].sort((a, b) => comparerAliments(a.feedType, b.feedType));
      }

      return typesAliment.map((feedType) => {
        const entrees = livraisons
          .filter((item) => memeAliment(item.feed_type, feedType))
          .reduce((total, item) => total + item.quantite_kg, 0);
        const sorties = consommations
          .filter((item) => memeAliment(item.feed_type, feedType))
          .reduce((total, item) => total + item.quantite_kg, 0);
        return {
          feedType,
          entrees,
          consommations: sorties,
          stock: entrees - sorties,
        };
      });
    },
    [typesAliment, livraisons, consommations, stockServeur]
  );

  const prevision = useMemo<PrevisionRow[]>(() => {
    const besoins = new Map<string, number>();

    lots.forEach((lot) => {
      const sujets =
        lot.sujets_restants == null
          ? Number(lot.quantite) || 0
          : Number(lot.sujets_restants) || 0;
      if (sujets <= 0) return;

      for (let jour = 0; jour < PREVISION_JOURS; jour += 1) {
        const age = ageAuJour(lot.date_arrivee, jour);
        const reference = references.find(
          (item) => age >= item.age_min_days && age <= item.age_max_days
        );
        if (!reference) continue;
        const besoin = (reference.daily_consumption_g * sujets) / 1000;
        besoins.set(
          reference.feed_type,
          (besoins.get(reference.feed_type) || 0) + besoin
        );
      }
    });

    return Array.from(
      new Set([...typesAliment, ...Array.from(besoins.keys())])
    )
      .map((feedType) => {
        const besoinKg = Array.from(besoins.entries())
          .filter(([type]) => memeAliment(type, feedType))
          .reduce((total, [, quantite]) => total + quantite, 0);
        const besoinSacs = enSacs(besoinKg);
        const stockSacs = enSacs(
          stock.find((item) => memeAliment(item.feedType, feedType))?.stock || 0
        );
        const aCommanderSacs = Math.ceil(
          Math.max(0, besoinSacs - stockSacs)
        );
        return {
          feedType,
          besoinSacs,
          stockSacs,
          aCommanderSacs,
        };
      })
      .filter((item) => item.besoinSacs > 0 || item.stockSacs !== 0)
      .sort((a, b) => comparerAliments(a.feedType, b.feedType));
  }, [lots, references, stock, typesAliment]);

  const autonomieStock = useMemo(() => {
    const stockRestant = new Map(
      stock.map((item) => [normaliserAliment(item.feedType), Math.max(0, item.stock)])
    );
    let consommationTrouvee = false;

    for (let jour = 0; jour <= HORIZON_AUTONOMIE_JOURS; jour += 1) {
      const besoinsDuJour = new Map<string, number>();

      lots.forEach((lot) => {
        const sujets =
          lot.sujets_restants == null
            ? Number(lot.quantite) || 0
            : Number(lot.sujets_restants) || 0;
        if (sujets <= 0) return;

        const age = ageAuJour(lot.date_arrivee, jour);
        const reference = references.find(
          (item) => age >= item.age_min_days && age <= item.age_max_days
        );
        if (!reference) return;

        consommationTrouvee = true;
        const besoinKg = (reference.daily_consumption_g * sujets) / 1000;
        besoinsDuJour.set(
          reference.feed_type,
          (besoinsDuJour.get(reference.feed_type) || 0) + besoinKg
        );
      });

      for (const [feedType, besoinKg] of besoinsDuJour) {
        const stockKey = normaliserAliment(feedType);
        const disponibleKg = stockRestant.get(stockKey) || 0;
        if (disponibleKg < besoinKg) {
          const dateRupture = new Date();
          dateRupture.setHours(0, 0, 0, 0);
          dateRupture.setDate(dateRupture.getDate() + jour);
          const dateFinStock = new Date(dateRupture);
          if (jour > 0) dateFinStock.setDate(dateFinStock.getDate() - 1);

          const dateCommande = new Date(dateRupture);
          dateCommande.setDate(dateCommande.getDate() - DELAI_COMMANDE_JOURS);
          const maintenant = new Date();
          maintenant.setHours(0, 0, 0, 0);
          if (dateCommande < maintenant) dateCommande.setTime(maintenant.getTime());

          return { dateRupture, dateFinStock, dateCommande, feedType };
        }
        stockRestant.set(stockKey, disponibleKg - besoinKg);
      }
    }

    return consommationTrouvee
      ? { dateRupture: null, dateFinStock: null, dateCommande: null, feedType: "" }
      : null;
  }, [lots, references, stock]);

  const joursSansReference = useMemo(() => {
    let total = 0;
    lots.forEach((lot) => {
      const sujets =
        lot.sujets_restants == null
          ? Number(lot.quantite) || 0
          : Number(lot.sujets_restants) || 0;
      if (sujets <= 0) return;
      for (let jour = 0; jour < PREVISION_JOURS; jour += 1) {
        const age = ageAuJour(lot.date_arrivee, jour);
        if (
          !references.some(
            (item) => age >= item.age_min_days && age <= item.age_max_days
          )
        ) {
          total += 1;
        }
      }
    });
    return total;
  }, [lots, references]);

  const enregistrerConsommation = async () => {
    const nombreSacs = Number(consommationSacs);
    const secondTypeRenseigne = consommationSecondType.trim() !== "";
    const secondSacsRenseigne = consommationSecondSacs.trim() !== "";
    const nombreSecondSacs = Number(consommationSecondSacs);
    if (
      saving ||
      !consommationLotId ||
      !consommationDate ||
      !consommationType ||
      !Number.isFinite(nombreSacs) ||
      nombreSacs <= 0
    ) {
      toast.error("Complétez le lot, la date, l'aliment et la quantité.");
      return;
    }
    if (!consommationEnModification && (secondTypeRenseigne || secondSacsRenseigne)) {
      if (!secondTypeRenseigne || !Number.isFinite(nombreSecondSacs) || nombreSecondSacs <= 0) {
        toast.error("Complétez le deuxième aliment ou laissez-le vide.");
        return;
      }
      if (memeAliment(consommationType, consommationSecondType)) {
        toast.error("Choisissez deux aliments différents pour la transition.");
        return;
      }
    }
    const demandes = [
      {
        type: consommationType,
        sacs: nombreSacs,
        ancienneQuantiteKg:
          consommationEnModification &&
          memeAliment(consommationEnModification.feed_type, consommationType)
            ? consommationEnModification.quantite_kg
            : 0,
      },
      ...(!consommationEnModification && secondTypeRenseigne
        ? [{ type: consommationSecondType, sacs: nombreSecondSacs, ancienneQuantiteKg: 0 }]
        : []),
    ];
    for (const demande of demandes) {
      const stockAlimentKg =
        stock.find((item) => memeAliment(item.feedType, demande.type))?.stock ||
        0;
      const stockDisponibleKg = stockAlimentKg + demande.ancienneQuantiteKg;
      const quantiteDemandeeKg = demande.sacs * POIDS_SAC_KG;
      if (quantiteDemandeeKg > stockDisponibleKg) {
        toast.error(
          `Stock insuffisant : ${sacsEntiers(enSacs(stockDisponibleKg))} sac(s) disponible(s) en ${demande.type}.`
        );
        return;
      }
    }
    if (
      lotConsommationSelectionne?.source === "vente_directe" &&
      !directConsumptionReady
    ) {
      toast.error(
        "La mise à jour Supabase pour les lots Vente directe doit être appliquée."
      );
      return;
    }

    if (!lotConsommationSelectionne || consommationDate < lotConsommationSelectionne.date_arrivee) {
      toast.error('La consommation doit concerner un lot existant, à partir de sa date d’arrivée.'); return;
    }
    setSaving(true);
    try {
      const doublon = await verifierConsommationIdentique(lotConsommationSelectionne.id, lotConsommationSelectionne.source,
        consommationDate, demandes.map(demande => ({ feed_type: demande.type, quantite_kg: demande.sacs * POIDS_SAC_KG })), consommationEnModification?.id);
      if (doublon && !window.confirm('Une consommation identique existe déjà pour ce lot, ce jour et cet aliment. Confirmer une saisie supplémentaire ?')) { setSaving(false); return; }
    } catch (error) {
      console.error('Erreur contrôle consommation :', error);
      toast.error('Impossible de vérifier les consommations existantes. Réessayez avant d’enregistrer.'); setSaving(false); return;
    }
    const valeursCommunes = {
      date: consommationDate,
      feed_type: consommationType,
      quantite_kg: nombreSacs * POIDS_SAC_KG,
      note: consommationNote.trim() || null,
    };
    const valeurs = directConsumptionReady ? {
      lot_id:
        lotConsommationSelectionne?.source === "sica"
          ? lotConsommationSelectionne.id
          : null,
      direct_sale_lot_id:
        lotConsommationSelectionne?.source === "vente_directe"
          ? lotConsommationSelectionne.id
          : null,
      source_type: lotConsommationSelectionne?.source || "sica",
      ...valeursCommunes,
    } : {
      lot_id: lotConsommationSelectionne?.id || null,
      ...valeursCommunes,
    };
    const valeursSecondaires = !consommationEnModification && secondTypeRenseigne
      ? directConsumptionReady ? {
        lot_id:
          lotConsommationSelectionne?.source === "sica"
            ? lotConsommationSelectionne.id
            : null,
        direct_sale_lot_id:
          lotConsommationSelectionne?.source === "vente_directe"
            ? lotConsommationSelectionne.id
            : null,
        source_type: lotConsommationSelectionne?.source || "sica",
        date: consommationDate,
        feed_type: consommationSecondType,
        quantite_kg: nombreSecondSacs * POIDS_SAC_KG,
        note: consommationNote.trim() || null,
      } : {
        lot_id: lotConsommationSelectionne?.id || null,
        date: consommationDate,
        feed_type: consommationSecondType,
        quantite_kg: nombreSecondSacs * POIDS_SAC_KG,
        note: consommationNote.trim() || null,
      }
      : null;
    const resultat = consommationEnModification
      ? await supabase
          .from("consommations_aliment")
          .update(valeurs)
          .eq("id", consommationEnModification.id)
          .select("*")
          .single()
      : valeursSecondaires
      ? await supabase
          .from("consommations_aliment")
          .insert([valeurs, valeursSecondaires])
          .select("*")
      : await supabase
          .from("consommations_aliment")
          .insert(valeurs)
          .select("*")
          .single();
    const { data, error } = resultat;

    if (error) {
      console.error("Erreur consommation aliment:", error);
      toast.error("La consommation n'a pas pu être enregistrée.");
    } else if (data) {
      const lignes = (Array.isArray(data) ? data : [data]) as unknown as Array<Record<string, unknown>>;
      const nouvellesConsommations = lignes.map((ligne) => ({
        id: String(ligne.id || ""),
        lot_id: ligne.lot_id ? String(ligne.lot_id) : null,
        direct_sale_lot_id: ligne.direct_sale_lot_id
          ? String(ligne.direct_sale_lot_id)
          : null,
        source_type:
          ligne.source_type === "vente_directe" ? "vente_directe" : "sica",
        date: String(ligne.date || ""),
        feed_type: libelleAliment(String(ligne.feed_type || "")),
        quantite_kg: Number(ligne.quantite_kg) || 0,
        note: ligne.note == null ? null : String(ligne.note),
      } as Consommation));
      setConsommations((items) => [
        ...nouvellesConsommations,
        ...items.filter((item) => !nouvellesConsommations.some((consommation) => consommation.id === item.id)),
      ]);
      await chargerDonnees();
      setConsommationSacs("");
      setConsommationSecondType("");
      setConsommationSecondSacs("");
      setAfficherDeuxiemeAliment(false);
      setConsommationNote("");
      setConsommationEnModification(null);
      setConsommationModalOpen(false);
      toast.success(
        consommationEnModification
          ? "Consommation modifiée."
          : "Consommation enregistrée."
      );
    }
    setSaving(false);
  };

  const enregistrerLivraison = async () => {
    const lignes = livraisonEnModification
      ? [{ feedType: livraisonType, sacs: livraisonSacs }]
      : livraisonLignes;
    const lignesValides = lignes.map((ligne) => ({
      feedType: ligne.feedType,
      sacs: Number(ligne.sacs),
    }));
    if (
      saving ||
      !livraisonDate ||
      lignesValides.length === 0 ||
      lignesValides.some(
        (ligne) =>
          !ligne.feedType ||
          !Number.isFinite(ligne.sacs) ||
          ligne.sacs <= 0
      )
    ) {
      toast.error("Complétez la date, l'aliment et une quantité positive.");
      return;
    }

    setSaving(true);
    const payloads = lignesValides.map((ligne) => ({
      date: livraisonDate,
      feed_type: ligne.feedType,
      quantite_kg: ligne.sacs * POIDS_SAC_KG,
      fournisseur: null,
      prix_total_ht: null,
    }));
    const resultat = livraisonEnModification
      ? await supabase
          .from("livraisons_aliment")
          .update(payloads[0])
          .eq("id", livraisonEnModification.id)
          .select(
            "id, date, feed_type, quantite_kg, fournisseur, prix_total_ht, note"
          )
          .single()
      : await supabase
          .from("livraisons_aliment")
          .insert(payloads)
          .select(
            "id, date, feed_type, quantite_kg, fournisseur, prix_total_ht, note"
          );
    const { data, error } = resultat;

    if (error) {
      console.error("Erreur livraison aliment:", error);
      toast.error("La livraison n'a pas pu être enregistrée.");
    } else if (data) {
      const livraisonsEnregistrees = (Array.isArray(data) ? data : [data]).map((item) => ({
        ...item,
        feed_type: libelleAliment(String(item.feed_type || "")),
        quantite_kg: Number(item.quantite_kg) || 0,
        prix_total_ht:
          item.prix_total_ht == null ? null : Number(item.prix_total_ht) || 0,
      })) as LivraisonStock[];
      setLivraisons((items) => [
        ...livraisonsEnregistrees,
        ...items.filter((item) => !livraisonsEnregistrees.some((livraison) => livraison.id === item.id)),
      ]);
      await chargerDonnees();
      setLivraisonSacs("");
      setLivraisonLignes([nouvelleLigneLivraison()]);
      setLivraisonEnModification(null);
      setLivraisonModalOpen(false);
      toast.success(
        livraisonEnModification
          ? "Livraison modifiée."
          : livraisonsEnregistrees.length > 1
          ? "Livraisons ajoutées au stock."
          : "Livraison ajoutée au stock."
      );
    }
    setSaving(false);
  };

  const modifierConsommation = (item: Consommation) => {
    setConsommationEnModification(item);
    setConsommationLotId(
      item.source_type === "vente_directe"
        ? `vente_directe:${item.direct_sale_lot_id}`
        : `sica:${item.lot_id}`
    );
    setConsommationDate(item.date);
    setConsommationType(item.feed_type);
    setConsommationSacs(String(sacsEntiers(enSacs(item.quantite_kg))));
    setConsommationSecondType("");
    setConsommationSecondSacs("");
    setAfficherDeuxiemeAliment(false);
    setConsommationNote(item.note || "");
    setConsommationModalOpen(true);
  };

  const annulerModificationConsommation = () => {
    setConsommationEnModification(null);
    setConsommationLotId("");
    setConsommationDate(aujourdHui());
    setConsommationSacs("");
    setConsommationSecondType("");
    setConsommationSecondSacs("");
    setAfficherDeuxiemeAliment(false);
    setConsommationNote("");
  };

  const modifierLivraison = (item: LivraisonStock) => {
    setLivraisonEnModification(item);
    setLivraisonDate(item.date);
    setLivraisonType(item.feed_type);
    setLivraisonSacs(String(sacsEntiers(enSacs(item.quantite_kg))));
    setLivraisonLignes([
      {
        feedType: item.feed_type,
        sacs: String(sacsEntiers(enSacs(item.quantite_kg))),
      },
    ]);
    setLivraisonModalOpen(true);
  };

  const annulerModificationLivraison = () => {
    setLivraisonEnModification(null);
    setLivraisonDate(aujourdHui());
    setLivraisonType("");
    setLivraisonSacs("");
    setLivraisonLignes([nouvelleLigneLivraison()]);
  };

  const supprimerConsommation = async (item: Consommation) => {
    if (saving || !window.confirm("Supprimer cette consommation ?")) return;
    setSaving(true);
    const { error } = await supabase
      .from("consommations_aliment")
      .delete()
      .eq("id", item.id);
    if (error) {
      toast.error("La consommation n'a pas pu être supprimée.");
    } else {
      setConsommations((items) => items.filter((ligne) => ligne.id !== item.id));
      await chargerDonnees();
      if (consommationEnModification?.id === item.id) {
        annulerModificationConsommation();
      }
      toast.success("Consommation supprimée.");
    }
    setSaving(false);
  };

  const supprimerLivraison = async (item: LivraisonStock) => {
    if (saving || !window.confirm("Supprimer cette livraison de stock ?")) return;
    setSaving(true);
    const { error } = await supabase
      .from("livraisons_aliment")
      .delete()
      .eq("id", item.id);
    if (error) {
      toast.error("La livraison n'a pas pu être supprimée.");
    } else {
      setLivraisons((items) => items.filter((ligne) => ligne.id !== item.id));
      await chargerDonnees();
      if (livraisonEnModification?.id === item.id) {
        annulerModificationLivraison();
      }
      toast.success("Livraison supprimée.");
    }
    setSaving(false);
  };

  const ouvrirNouvelleReference = () => {
    setReferenceEnModification(null);
    setReferenceType("");
    setReferenceAgeMin("");
    setReferenceAgeMax("");
    setReferenceConso("");
    setReferencePrix("");
    setReferenceModalOpen(true);
  };

  const ouvrirModificationReference = (reference: FeedReference) => {
    setReferenceEnModification(reference);
    setReferenceType(reference.feed_type);
    setReferenceAgeMin(String(reference.age_min_days));
    setReferenceAgeMax(String(reference.age_max_days));
    setReferenceConso(String(reference.daily_consumption_g));
    setReferencePrix(String(reference.feed_price_ht || 0));
    setReferenceModalOpen(true);
  };

  const enregistrerReference = async () => {
    const ageMin = Number(referenceAgeMin);
    const ageMax = Number(referenceAgeMax);
    const consommation = Number(referenceConso);
    const prix = Number(referencePrix);
    if (
      saving ||
      !referenceType.trim() ||
      !Number.isInteger(ageMin) ||
      !Number.isInteger(ageMax) ||
      ageMin < 0 ||
      ageMax < ageMin ||
      !Number.isFinite(consommation) ||
      consommation <= 0 ||
      !Number.isFinite(prix) ||
      prix < 0
    ) {
      toast.error("Vérifiez le type, les âges, la consommation et le prix.");
      return;
    }

    const chevauchement = references.some(
      (item) =>
        item.id !== referenceEnModification?.id &&
        ageMin <= item.age_max_days &&
        ageMax >= item.age_min_days
    );
    if (chevauchement) {
      toast.error("Cette tranche d’âge chevauche une référence existante.");
      return;
    }

    setSaving(true);
    const valeurs = {
      feed_type: referenceType.trim(),
      age_min_days: ageMin,
      age_max_days: ageMax,
      daily_consumption_g: consommation,
      feed_price_ht: prix,
    };
    const resultat = referenceEnModification
      ? await supabase
          .from("feed_reference")
          .update(valeurs)
          .eq("id", referenceEnModification.id)
          .select(
            "id, feed_type, daily_consumption_g, age_min_days, age_max_days, feed_price_ht"
          )
          .single()
      : await supabase
          .from("feed_reference")
          .insert(valeurs)
          .select(
            "id, feed_type, daily_consumption_g, age_min_days, age_max_days, feed_price_ht"
          )
          .single();
    const { data, error } = resultat;

    if (error) {
      console.error("Erreur référence alimentaire:", error);
      toast.error("La référence n'a pas pu être enregistrée.");
    } else if (data) {
      const reference = {
        ...data,
        daily_consumption_g: Number(data.daily_consumption_g) || 0,
        age_min_days: Number(data.age_min_days) || 0,
        age_max_days: Number(data.age_max_days) || 0,
        feed_price_ht: Number(data.feed_price_ht) || 0,
      } as FeedReference;
      setReferences((items) =>
        [...items.filter((item) => item.id !== reference.id), reference].sort(
          (a, b) => a.age_min_days - b.age_min_days
        )
      );
      setReferenceModalOpen(false);
      toast.success(
        referenceEnModification ? "Référence modifiée." : "Référence ajoutée."
      );
    }
    setSaving(false);
  };

  const supprimerReference = async (reference: FeedReference) => {
    if (
      saving ||
      !window.confirm(
        "Supprimer cette référence ? Les anciennes saisies de stock resteront conservées."
      )
    ) {
      return;
    }
    setSaving(true);
    const { error } = await supabase
      .from("feed_reference")
      .delete()
      .eq("id", reference.id);
    if (error) {
      toast.error("La référence n'a pas pu être supprimée.");
    } else {
      setReferences((items) =>
        items.filter((item) => item.id !== reference.id)
      );
      toast.success("Référence supprimée.");
    }
    setSaving(false);
  };

  const rappelsConsommation = lots.filter(lot => lot.sujets_restants > 0).map(lot => ({
    lot, dates: joursSansSaisie(lot.date_arrivee, aujourdHui(), consommations.filter(item =>
      item.source_type === lot.source && (lot.source === "sica" ? item.lot_id === lot.id : item.direct_sale_lot_id === lot.id)).map(item => item.date)),
  })).filter(item => item.dates.length > 0);

  const consommationsDuSuivi = consommations.filter((item) => item.date === suiviConsommationDate);
  const sacsJour = sacsEntiers(enSacs(consommationsDuSuivi.reduce((sum, item) => sum + item.quantite_kg, 0)));
  const totalSacsLot = lotFeedCostRows.reduce((total, row) => total + row.sacs, 0);

  // Un enregistrement à zéro compte comme une saisie, comme dans les rappels.
  const journee = lots
    .map((lot) => {
      const entries = consommationsDuSuivi.filter(
        (item) =>
          item.source_type === lot.source &&
          (lot.source === "vente_directe" ? item.direct_sale_lot_id === lot.id : item.lot_id === lot.id),
      );
      return { lot, entries, status: entries.length ? "renseigne" : "a_renseigner" };
    })
    .filter(
      ({ lot, entries }) => entries.length || !lot.date_arrivee || lot.date_arrivee <= suiviConsommationDate,
    );
  const lotsRenseignesSuivi = journee.filter((row) => row.entries.length).length;
  const lotsARenseigner = journee.length - lotsRenseignesSuivi;
  const progression = journee.length ? Math.round((lotsRenseignesSuivi * 100) / journee.length) : 0;
  const consumptionFollowUp = journee.filter(
    ({ lot, status }) =>
      lot.nom.toLowerCase().includes(consumptionSearch.toLowerCase()) &&
      (consumptionSourceFilter === "tous" || lot.source === consumptionSourceFilter) &&
      (consumptionStatusFilter === "tous" || status === consumptionStatusFilter),
  );
  const ouvrirSaisie = (lot?: Lot, date = suiviConsommationDate) => {
    annulerModificationConsommation();
    if (lot) setConsommationLotId(cleLot(lot));
    setConsommationDate(date);
    setConsommationModalOpen(true);
  };
  const suiviEstAujourdhui = suiviConsommationDate >= aujourdHui();
  const changerDateSuivi = (jours: number) => {
    setSuiviConsommationDate((date) => {
      const prochaineDate = ajouterJoursIso(date, jours);
      return prochaineDate > aujourdHui() ? aujourdHui() : prochaineDate;
    });
  };
  const debutMois = aujourdHui().slice(0, 8) + "01";
  const livraisonsMois = livraisons.filter(
    (item) => item.date >= debutMois && item.date <= aujourdHui()
  );
  const totalLivraisonsMoisKg = livraisonsMois.reduce(
    (total, item) => total + item.quantite_kg,
    0
  );
  const deliveryRows = livraisons
    .filter((item) => {
      const matchSearch =
        item.feed_type.toLowerCase().includes(deliverySearch.toLowerCase());
      const matchFeed =
        deliveryFeedFilter === "tous" || item.feed_type === deliveryFeedFilter;
      return matchSearch && matchFeed;
    })
    .slice(0, 6);
  const stockTotal = stock.reduce((total, item) => total + item.stock, 0);
  const besoinTotalSacs = prevision.reduce(
    (total, item) => total + item.besoinSacs,
    0
  );
  const commandeTotaleSacs = prevision.reduce(
    (total, item) => total + item.aCommanderSacs,
    0
  );

  const sacsMois = sacsEntiers(enSacs(totalLivraisonsMoisKg));
  const ruptureAujourdhui = autonomieStock?.dateRupture?.toDateString() === new Date().toDateString();
  const commanderMaintenant = autonomieStock?.dateCommande?.toDateString() === new Date().toDateString();

  const deliveryTable = (rows: LivraisonStock[]) => (
    <table className="fs-table" aria-label="Livraisons d’aliment">
      <thead>
        <tr>
          <th>Aliment</th>
          <th>Date de livraison</th>
          <th>Quantité</th>
          <th>Actions</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((item) => (
          <tr key={item.id}>
            <th scope="row">
              <FoodLabel name={item.feed_type} />
            </th>
            <td>{formatDate(item.date)}</td>
            <td>
              +{sacsEntiers(enSacs(item.quantite_kg))} sac{item.quantite_kg > POIDS_SAC_KG ? "s" : ""}
            </td>
            <td>
              <DeliveryActions
                saving={saving}
                edit={() => modifierLivraison(item)}
                remove={() => supprimerLivraison(item)}
              />
            </td>
          </tr>
        ))}
        {!rows.length && (
          <tr>
            <td colSpan={4} className="fc-empty">
              Aucune livraison ne correspond aux filtres.
            </td>
          </tr>
        )}
      </tbody>
    </table>
  );

  if (loading) return <div className="feed-loading">Chargement...</div>;

  return (
    <div className="feed-page">
      <PageHeader
        icon="aliment"
        title="Suivi de l’alimentation"
        subtitle="Consommations quotidiennes, stock disponible et besoins sur 7 jours."
      >
        {onglet === "consommations" && (
          <>
            <Link className="page-secondary fc-daily" to="/volailles/saisie-quotidienne">
              <ActionIcon name="edit" /> Saisie quotidienne
            </Link>
            <button
              type="button"
              className="page-primary"
              onClick={() => {
                annulerModificationConsommation()
                setConsommationModalOpen(true)
              }}
            >
              <ActionIcon name="add" /> Une consommation
            </button>
          </>
        )}
        {onglet === "stock" && (
          <button
            type="button"
            className="page-primary"
            onClick={() => {
              annulerModificationLivraison()
              setLivraisonModalOpen(true)
            }}
          >
            <ActionIcon name="add" /> Ajouter une livraison
          </button>
        )}
        {onglet === "references" && (
          <button type="button" className="page-primary" onClick={ouvrirNouvelleReference}>
            <ActionIcon name="add" /> Ajouter une référence
          </button>
        )}
      </PageHeader>



      {!directConsumptionReady && (
        <div className="feed-warning">
          ⓘ Le suivi des lots Vente directe nécessite la mise à jour
          Supabase <code>alimentation-vente-directe.sql</code>. Les données
          SICA Madras restent accessibles.
        </div>
      )}

      <div className="feed-content-tabs" role="tablist" aria-label="Contenu alimentation">
        {onglets.map((item, index) => <button key={item.cle} id={`feed-tab-${item.cle}`} type="button" role="tab" aria-selected={onglet === item.cle} aria-controls={`feed-panel-${item.cle}`} tabIndex={onglet === item.cle ? 0 : -1} onClick={() => changerOnglet(item.cle)} onKeyDown={event => {
          const cible = event.key === 'ArrowRight' ? (index + 1) % onglets.length : event.key === 'ArrowLeft' ? (index + onglets.length - 1) % onglets.length : event.key === 'Home' ? 0 : event.key === 'End' ? onglets.length - 1 : null;
          if (cible === null) return;
          event.preventDefault(); changerOnglet(onglets[cible].cle); document.getElementById(`feed-tab-${onglets[cible].cle}`)?.focus();
        }}><PageIcon name={item.icone} /> {item.label}</button>)}
      </div>
      {onglet === "consommations" && (
        <div
          id="feed-panel-consommations"
          className="feed-tab-panel feed-daily-dashboard"
          role="tabpanel"
          aria-labelledby="feed-tab-consommations"
        >
          <section className="fc-metrics" aria-label="Suivi quotidien" aria-live="polite">
            <div>
              <span className="fc-icon">
                <PageIcon name="aliment" />
              </span>
              <span>
                Consommation du jour
                <strong>
                  {formatNombre(sacsJour)} sac{sacsJour > 1 ? "s" : ""}
                </strong>
              </span>
            </div>
            <div className="fc-done">
              <span className="fc-icon">
                <PageIcon name="valide" />
              </span>
              <span>
                Lots renseignés
                <strong>
                  {lotsRenseignesSuivi} <small>/ {journee.length}</small>
                </strong>
              </span>
            </div>
            <div className="fc-todo">
              <span className="fc-icon">
                <PageIcon name="alerte" />
              </span>
              <span>
                Lots à renseigner<strong>{lotsARenseigner}</strong>
              </span>
            </div>
            <div className="fc-progress">
              <span>Progression des saisies</span>
              <strong>{progression} %</strong>
              <progress max={100} value={progression} aria-label="Progression des saisies" />
            </div>
          </section>

          {!!rappelsConsommation.length && (
            <details className="fc-missing">
              <summary>
                <PageIcon name="alerte" />
                <span>
                  <b>
                    {rappelsConsommation.length} lot{rappelsConsommation.length > 1 ? "s" : ""}
                  </b>{" "}
                  avec des jours sans saisie sur les 7 derniers jours terminés
                </span>
                <span className="fc-toggle">
                  <span>Voir le détail</span>
                  <span>Masquer</span>
                  <PageIcon name="chevron" />
                </span>
              </summary>
              <p>
                Les jours indiqués correspondent aux saisies absentes depuis l’arrivée du lot. Sélectionnez
                une date pour la renseigner.
              </p>
              <table aria-label="Jours sans saisie">
                <thead>
                  <tr>
                    <th>Lot</th>
                    <th>Origine</th>
                    <th>Jours manquants</th>
                    <th>Dates à renseigner</th>
                  </tr>
                </thead>
                <tbody>
                  {rappelsConsommation.map(({ lot, dates }) => (
                    <tr key={cleLot(lot)}>
                      <th scope="row">{lot.nom}</th>
                      <td>
                        <Origine lot={lot} />
                      </td>
                      <td>{dates.length} j</td>
                      <td>
                        {dates.map((date) => (
                          <button
                            type="button"
                            key={date}
                            aria-label={`Saisir le ${formatDate(date)} pour le lot ${lot.nom}`}
                            onClick={() => ouvrirSaisie(lot, date)}
                          >
                            {formatDate(date)}
                          </button>
                        ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          )}

          <section className="fc-panel">
            <header>
              <h2>Consommations par lot</h2>
              <div className="fc-date">
                <button type="button" aria-label="Jour précédent" onClick={() => changerDateSuivi(-1)}>
                  <PageIcon name="chevron" />
                </button>
                <label className="fc-calendar">
                  <PageIcon name="calendrier" />
                  <span>{formatDate(suiviConsommationDate)}</span>
                  <input
                    type="date"
                    aria-label="Date des consommations"
                    value={suiviConsommationDate}
                    max={aujourdHui()}
                    onChange={(event) => {
                      const date = event.currentTarget.value;
                      if (date && event.currentTarget.validity.valid && date <= aujourdHui())
                        setSuiviConsommationDate(date);
                    }}
                  />
                </label>
                <button
                  type="button"
                  aria-label="Jour suivant"
                  onClick={() => changerDateSuivi(1)}
                  disabled={suiviEstAujourdhui}
                >
                  <PageIcon name="chevron" />
                </button>
                <button type="button" onClick={() => setSuiviConsommationDate(aujourdHui())}>
                  Aujourd’hui
                </button>
              </div>
            </header>
            <div className="fc-filters">
              <input
                aria-label="Rechercher un lot"
                type="search"
                value={consumptionSearch}
                onChange={(event) => setConsumptionSearch(event.target.value)}
                placeholder="Rechercher un lot..."
              />
              <select
                aria-label="Origine"
                value={consumptionSourceFilter}
                onChange={(event) =>
                  setConsumptionSourceFilter(event.target.value as "tous" | "sica" | "vente_directe")
                }
              >
                <option value="tous">Toutes origines</option>
                <option value="sica">SICA Madras</option>
                <option value="vente_directe">Vente directe</option>
              </select>
              <select
                aria-label="Statut"
                value={consumptionStatusFilter}
                onChange={(event) =>
                  setConsumptionStatusFilter(event.target.value as "tous" | "renseigne" | "a_renseigner")
                }
              >
                <option value="tous">Tous statuts</option>
                <option value="renseigne">Renseignés</option>
                <option value="a_renseigner">À renseigner</option>
              </select>
              <span aria-live="polite">
                {consumptionFollowUp.length} lot{consumptionFollowUp.length > 1 ? "s" : ""}
              </span>
              <button type="button" className="fc-save" onClick={() => ouvrirSaisie()}>
                <ActionIcon name="add" />
                Enregistrer
              </button>
            </div>
            <table className="fc-lots" aria-label="Consommations par lot">
              <thead>
                <tr>
                  <th>Lot</th>
                  <th>Origine</th>
                  <th>Type d’aliment</th>
                  <th className="fc-amount">Quantité (25 kg/sac)</th>
                  <th>Statut</th>
                  <th>Action</th>
                </tr>
              </thead>
              {consumptionFollowUp.map(({ lot, entries }) => {
                const done = entries.length > 0;
                const lines = done ? entries : [null];
                return (
                  <tbody key={cleLot(lot)}>
                    {lines.map((item, index) => (
                      <tr key={item?.id ?? "vide"}>
                        {index === 0 && (
                          <>
                            <th scope="rowgroup" rowSpan={lines.length}>
                              {lot.nom}
                              {entries.length > 1 && (
                                <small className="fc-subtotal">
                                  {formatNombre(
                                    sacsEntiers(
                                      entries.reduce((sum, item) => sum + enSacs(item.quantite_kg), 0),
                                    ),
                                  )}{" "}
                                  sacs
                                </small>
                              )}
                            </th>
                            <td rowSpan={lines.length}>
                              <Origine lot={lot} />
                            </td>
                          </>
                        )}
                        <td className="fc-type">{item ? <Aliment name={item.feed_type} /> : "—"}</td>
                        <td className="fc-amount">
                          {item ? (
                            <b>
                              {formatNombre(sacsEntiers(enSacs(item.quantite_kg)))} sac
                              {item.quantite_kg > POIDS_SAC_KG ? "s" : ""}
                            </b>
                          ) : (
                            "—"
                          )}
                        </td>
                        {index === 0 && (
                          <td className="fc-state" rowSpan={lines.length}>
                            <span className={done ? "fc-done" : "fc-todo"}>
                              <PageIcon name={done ? "valide" : "alerte"} />
                              {done ? "Renseigné" : "À renseigner"}
                            </span>
                          </td>
                        )}
                        <td className="fc-action">
                          <button
                            type="button"
                            aria-label={`${item ? "Modifier" : "Saisir"} · ${lot.nom}${item ? " · " + item.feed_type : ""}`}
                            onClick={() => (item ? modifierConsommation(item) : ouvrirSaisie(lot))}
                          >
                            <ActionIcon name={item ? "edit" : "add"} />
                            {item ? "Modifier" : "Saisir"}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                );
              })}
              {!consumptionFollowUp.length && (
                <tbody>
                  <tr>
                    <td className="fc-empty" colSpan={6}>
                      Aucun lot ne correspond à cette date et aux filtres.
                    </td>
                  </tr>
                </tbody>
              )}
            </table>
            {!!consommations.length && (
              <button className="fc-history" type="button" onClick={() => setHistoryModal("consommations")}>
                Voir toutes les consommations <PageIcon name="chevron" />
              </button>
            )}
          </section>

          <section className="fc-panel fc-cost">
            <header>
              <button
                type="button"
                aria-expanded={coutOuvert}
                aria-controls="fc-detail"
                onClick={() => setCoutOuvert(!coutOuvert)}
              >
                <span className="fc-icon">
                  <ActionIcon name="money" />
                </span>
                <span>
                  <strong>Coût alimentaire par lot</strong>
                  <small>Estimation aux prix HT actuels des références alimentaires.</small>
                </span>
                <PageIcon name="chevron" />
              </button>
              <select
                aria-label="Lot pour le coût alimentaire"
                value={selectedLotCostKey}
                onChange={(event) => setSelectedLotCostKey(event.target.value)}
              >
                <option value="">Choisir un lot</option>
                {lots.map((lot) => (
                  <option key={`${lot.source}:${lot.id}`} value={`${lot.source}:${lot.id}`}>
                    {lot.source === "vente_directe" ? "Vente directe" : "SICA"} · {lot.nom}
                  </option>
                ))}
              </select>
            </header>
            <div id="fc-detail" hidden={!coutOuvert}>
              {selectedLotCost ? (
                <>
                  <div className="fc-totals">
                    <div>
                      Sacs depuis le début du lot<strong>{formatNombre(totalSacsLot, 1)} sacs</strong>
                    </div>
                    <div>
                      Coût total estimé HT<strong>{formatMontant(lotFeedCostTotal)}</strong>
                    </div>
                  </div>
                  <table aria-label="Coût alimentaire par lot">
                    <thead>
                      <tr>
                        <th>Aliment</th>
                        <th>
                          Sacs<span className="fc-long"> consommés</span>
                        </th>
                        <th>Prix du sac HT</th>
                        <th>Coût estimé HT</th>
                      </tr>
                    </thead>
                    <tbody>
                      {lotFeedCostRows.map((row) => (
                        <tr key={row.feedType}>
                          <th scope="row">
                            <Aliment name={row.feedType} />
                          </th>
                          <td>{formatNombre(row.sacs, 1)}</td>
                          <td>{formatMontant(row.prixSac)}</td>
                          <td>
                            <b>{formatMontant(row.cout)}</b>
                          </td>
                        </tr>
                      ))}
                      {!lotFeedCostRows.length && (
                        <tr>
                          <td colSpan={4} className="fc-empty">
                            Aucune consommation enregistrée pour ce lot.
                          </td>
                        </tr>
                      )}
                    </tbody>
                    {!!lotFeedCostRows.length && (
                      <tfoot>
                        <tr>
                          <th>Total</th>
                          <td>{formatNombre(totalSacsLot, 1)}</td>
                          <td>–</td>
                          <td>{formatMontant(lotFeedCostTotal)}</td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </>
              ) : (
                <p className="fc-empty">Sélectionnez un lot pour afficher le récapitulatif.</p>
              )}
            </div>
          </section>
        </div>
      )}
      {onglet === "stock" && (
        <div
          id="feed-panel-stock"
          className="feed-tab-panel feed-daily-dashboard fs-dashboard"
          role="tabpanel"
          aria-labelledby="feed-tab-stock"
        >
          <section className="fs-available">
            <header>
              <h2>Stock disponible</h2>
              <small>Sacs de {POIDS_SAC_KG} kg</small>
            </header>
            <div className="fs-cards">
              {stock.map(({ feedType: name, stock: kg }) => {
                const need = prevision.find((item) => memeAliment(item.feedType, name))?.aCommanderSacs;
                const status =
                  kg < 0
                    ? "Stock négatif"
                    : kg === 0
                      ? "Rupture de stock"
                      : need
                        ? "Stock faible"
                        : "En stock";
                return (
                  <article
                    className="fc-panel"
                    key={name}
                    data-level={kg <= 0 ? "danger" : need ? "warning" : "ok"}
                  >
                    <FoodLabel name={name} />
                    <strong>
                      <StockQuantity sacs={enSacs(kg)} unit />
                    </strong>
                    <span
                      className="fs-status"
                      title={kg > 0 && need ? "Le stock ne couvre pas les besoins à 7 jours" : undefined}
                    >
                      {status}
                    </span>
                  </article>
                );
              })}
            </div>
            {!stock.length && <p className="fc-empty">Aucun mouvement de stock enregistré.</p>}
          </section>

          <section className="fc-panel fs-forecast">
            <header>
              <span className="fc-icon">
                <PageIcon name="calendrier" />
              </span>
              <div>
                <h2>Prévision de commande à {PREVISION_JOURS} jours</h2>
                <small>Selon l’âge et l’effectif restant des lots actifs et le stock disponible.</small>
              </div>
            </header>
            {joursSansReference > 0 && (
              <p className="fs-warning">
                <PageIcon name="alerte" />
                <span>
                  <b>
                    {joursSansReference} {joursSansReference === 1 ? "journée" : "journées"} de lot sans
                    référence alimentaire.
                  </b>{" "}
                  La prévision peut être sous-estimée.
                </span>
              </p>
            )}
            <table aria-label="Prévision en sacs">
              <thead>
                <tr>
                  <th>Aliment</th>
                  <th>Besoin à {PREVISION_JOURS} jours</th>
                  <th>Stock disponible</th>
                  <th>Sacs à commander</th>
                </tr>
              </thead>
              <tbody>
                {prevision.map((item) => (
                  <tr key={item.feedType}>
                    <th scope="row">
                      <FoodLabel name={item.feedType} />
                    </th>
                    <td>{Math.ceil(item.besoinSacs)}</td>
                    <td className={item.stockSacs <= 0 ? "fs-danger" : undefined}>
                      <StockQuantity sacs={item.stockSacs} />
                    </td>
                    <td>
                      {item.aCommanderSacs > 0 ? (
                        <strong className="fs-order">{item.aCommanderSacs}</strong>
                      ) : (
                        0
                      )}
                    </td>
                  </tr>
                ))}
                {!prevision.length && (
                  <tr>
                    <td className="fc-empty" colSpan={4}>
                      Aucun besoin ni stock à afficher.
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">Total</th>
                  <td>{Math.ceil(besoinTotalSacs)}</td>
                  <td className={stockTotal <= 0 ? "fs-danger" : undefined}>
                    <StockQuantity sacs={enSacs(stockTotal)} />
                  </td>
                  <td>
                    <strong className={commandeTotaleSacs > 0 ? "fs-order" : undefined}>
                      {commandeTotaleSacs}
                    </strong>
                  </td>
                </tr>
              </tfoot>
            </table>
            {(prevision.some(
              (item) =>
                !Number.isInteger(item.besoinSacs) || !Number.isInteger(item.stockSacs) || item.stockSacs < 0,
            ) ||
              commandeTotaleSacs > 0) && (
              <p className="fs-note">
                Les totaux de besoin et de stock sont calculés avant arrondi. Les commandes additionnent les
                manques arrondis au sac supérieur par aliment, stocks négatifs inclus.
              </p>
            )}
            <div className="fs-dates">
              <div data-level={ruptureAujourdhui ? "danger" : commanderMaintenant ? "warning" : undefined}>
                <PageIcon name="alerte" />
                <div>
                  <span>Rupture de stock prévue</span>
                  <strong>
                    {autonomieStock?.dateRupture
                      ? formatDateCourte(autonomieStock.dateRupture)
                      : autonomieStock
                        ? `Après ${HORIZON_AUTONOMIE_JOURS} j`
                        : "Non calculée"}
                    {autonomieStock?.feedType && (
                      <>
                        {" "}
                        · <span className="fs-name">{autonomieStock.feedType}</span>
                      </>
                    )}
                  </strong>
                  {autonomieStock?.dateFinStock && (
                    <small>
                      {ruptureAujourdhui
                        ? "Stock insuffisant aujourd’hui"
                        : `${commanderMaintenant ? "Imminente · " : ""}Stock jusqu’au ${formatDateCourte(autonomieStock.dateFinStock)}`}
                    </small>
                  )}
                </div>
              </div>
              <div data-level={commanderMaintenant ? "warning" : undefined}>
                <PageIcon name="calendrier" />
                <div>
                  <span>Date de commande conseillée</span>
                  <strong>
                    {autonomieStock?.dateCommande
                      ? formatDateCourte(autonomieStock.dateCommande)
                      : autonomieStock
                        ? "Pas nécessaire"
                        : "À définir"}
                    {commanderMaintenant && " · Commander aujourd’hui"}
                  </strong>
                  <small>Anticipation de {DELAI_COMMANDE_JOURS} jours</small>
                </div>
              </div>
            </div>
          </section>

          <details className="fc-panel fs-deliveries">
            <summary>
              <span className="fc-icon">
                <PageIcon name="livraison" />
              </span>
              <span>
                <strong>Suivi des livraisons d’aliment</strong>
                <small>
                  {livraisonsMois.length} livraison{livraisonsMois.length > 1 ? "s" : ""} ce mois · {sacsMois}{" "}
                  sac{sacsMois > 1 ? "s réceptionnés" : " réceptionné"}
                </small>
              </span>
              <PageIcon name="chevron" />
            </summary>
            <div className="fs-body">
              <div className="fs-stats">
                <div>
                  <PageIcon name="livraison" />
                  <span>
                    Livraisons ce mois<b>{livraisonsMois.length}</b>
                  </span>
                </div>
                <div>
                  <PageIcon name="stock" />
                  <span>
                    Sacs reçus ce mois<b>{sacsMois}</b>
                  </span>
                </div>
                <div>
                  <PageIcon name="calendrier" />
                  <span>
                    Dernière livraison<b>{livraisons[0] ? formatDate(livraisons[0].date) : "Aucune"}</b>
                  </span>
                </div>
              </div>
              <div className="fc-filters">
                <input
                  type="search"
                  aria-label="Rechercher un aliment"
                  value={deliverySearch}
                  onChange={(event) => setDeliverySearch(event.target.value)}
                  placeholder="Rechercher un aliment…"
                />
                <select
                  aria-label="Filtrer par aliment"
                  value={deliveryFeedFilter}
                  onChange={(event) => setDeliveryFeedFilter(event.target.value)}
                >
                  <option value="tous">Tous aliments</option>
                  {typesAliment.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="fc-save"
                  onClick={() => {
                    annulerModificationLivraison();
                    setLivraisonModalOpen(true);
                  }}
                >
                  <ActionIcon name="add" />
                  Enregistrer
                </button>
              </div>
              {deliveryTable(deliveryRows)}
              {livraisons.length > 6 && (
                <button type="button" className="fc-history" onClick={() => setHistoryModal("livraisons")}>
                  Voir toutes les livraisons <PageIcon name="chevron" />
                </button>
              )}
            </div>
          </details>
        </div>
      )}
      {onglet === 'references' && <div id="feed-panel-references" className="feed-tab-panel" role="tabpanel" aria-labelledby="feed-tab-references">
      <section className="feed-panel"><div className="feed-panel-heading"><div><h2>Références alimentaires</h2><p>Consommation prévisionnelle par âge et prix HT d’un sac de 25 kg.</p></div></div><div className="feed-reference-heading"><span>{references.length} référence(s)</span></div><div className="feed-table-wrap"><table className="feed-table feed-reference-table"><thead><tr><th>Aliment</th><th>Âge minimum</th><th>Âge maximum</th><th>Consommation / sujet / jour</th><th>Prix du sac HT</th><th>Actions</th></tr></thead><tbody>{references.map((reference, index) => <tr key={reference.id}><td><span className={`feed-type-icon feed-type-${index % 3}`}>⌁</span>{reference.feed_type}</td><td>{reference.age_min_days} jours</td><td>{reference.age_max_days} jours</td><td>{reference.daily_consumption_g} g</td><td>{(reference.feed_price_ht || 0).toFixed(2)} €</td><td><div className="feed-row-actions"><button type="button" title="Modifier" onClick={() => ouvrirModificationReference(reference)}>✎</button><button type="button" title="Supprimer" onClick={() => supprimerReference(reference)}>🗑</button></div></td></tr>)}{!references.length && <tr><td colSpan={6}><div className="feed-empty">Aucune référence alimentaire. Ajoutez une référence pour préparer vos prévisions.</div></td></tr>}</tbody></table></div></section>      </div>}

      {consommationModalOpen && (
        <div className="poultry-modal-backdrop">
          <div className="poultry-modal poultry-modal-medium">
            <ModalCloseButton onClick={() => { setConsommationModalOpen(false); annulerModificationConsommation(); }} disabled={saving} />
            <div className="poultry-modal-header">
              <span className="poultry-modal-icon">▥</span>
              <div>
                <h2>{consommationEnModification ? "Modifier la consommation" : "Saisir une consommation"}</h2>
                <p>Enregistrer les sacs consommés par un lot.</p>
              </div>
            </div>
            <div className="poultry-form-grid">
              <label>Lot<select value={consommationLotId} onChange={(event) => setConsommationLotId(event.target.value)}>
                <option value="">Choisir un lot</option>
                <optgroup label="Lots SICA Madras">{lots.filter((lot) => lot.source === "sica").map((lot) => <option key={`sica-${lot.id}`} value={`sica:${lot.id}`}>{lot.nom}</option>)}</optgroup>
                <optgroup label="Lots Vente directe">{lots.filter((lot) => lot.source === "vente_directe").map((lot) => <option key={`vente-${lot.id}`} value={`vente_directe:${lot.id}`}>{lot.nom}</option>)}</optgroup>
              </select></label>
              <label>Date<input type="date" value={consommationDate} onChange={(event) => setConsommationDate(event.target.value)} /></label>
              <label>Type d’aliment<select value={consommationType} onChange={(event) => setConsommationType(event.target.value)}>
                <option value="">Choisir un aliment</option>
                {typesAliment.map((type) => <option key={type} value={type}>{type}</option>)}
              </select></label>
              <label>Nombre de sacs consommés (25 kg)<input type="number" min={1} step={1} value={consommationSacs} onChange={(event) => setConsommationSacs(event.target.value)} /></label>
            </div>
            {suggestionConsommation && (
              <div className="feed-suggestion">
                <div>
                  <strong>Suggestion : {Math.ceil(suggestionConsommation.sacs)} sacs de {suggestionConsommation.reference.feed_type}</strong>
                  <span>{lotConsommationSelectionne?.source === "vente_directe" ? "Vente directe" : "SICA Madras"} · Lot âgé de {suggestionConsommation.age} jours · {suggestionConsommation.sujets} sujets.</span>
                </div>
                <button type="button" onClick={() => setConsommationSacs(String(Math.ceil(suggestionConsommation.sacs)))}>Utiliser</button>
              </div>
            )}
            {!consommationEnModification && (
              <div className="feed-transition-lines">
                {afficherDeuxiemeAliment ? (
                  <div className="direct-sale-product-line">
                    <div className="direct-sale-product-line-heading">
                      <strong>Aliment de transition</strong>
                      <button
                        type="button"
                        onClick={() => {
                          setAfficherDeuxiemeAliment(false);
                          setConsommationSecondType("");
                          setConsommationSecondSacs("");
                        }}
                      >
                        ⌫
                      </button>
                    </div>
                    <div className="poultry-form-grid">
                      <label>Type d’aliment<select value={consommationSecondType} onChange={(event) => setConsommationSecondType(event.target.value)}>
                        <option value="">Choisir un aliment</option>
                        {typesAliment.map((type) => <option key={type} value={type}>{type}</option>)}
                      </select></label>
                      <label>Nombre de sacs consommés (25 kg)<input type="number" min={1} step={1} value={consommationSecondSacs} onChange={(event) => setConsommationSecondSacs(event.target.value)} placeholder="Ex. 2" /></label>
                    </div>
                  </div>
                ) : (
                  <button type="button" className="direct-sale-add-line" onClick={() => setAfficherDeuxiemeAliment(true)}>
                    ＋ Ajouter un deuxième aliment
                  </button>
                )}
              </div>
            )}
            <div className="poultry-form-stack feed-note-field">
              <label>Note facultative<input type="text" value={consommationNote} onChange={(event) => setConsommationNote(event.target.value)} /></label>
            </div>
            <div className="poultry-modal-actions">
              <button type="button" className="poultry-modal-primary" onClick={enregistrerConsommation} disabled={saving}>{saving ? "Enregistrement..." : "▣ Enregistrer la consommation"}</button>
              <button type="button" className="poultry-modal-secondary" onClick={() => { setConsommationModalOpen(false); annulerModificationConsommation(); }}>Annuler</button>
            </div>
          </div>
        </div>
      )}

      {livraisonModalOpen && (
        <div className="poultry-modal-backdrop">
          <div className="poultry-modal poultry-modal-medium">
            <ModalCloseButton onClick={() => { setLivraisonModalOpen(false); annulerModificationLivraison(); }} disabled={saving} />
            <div className="poultry-modal-header">
              <span className="poultry-modal-icon"><PageIcon name="livraison" /></span>
              <div>
                <h2>{livraisonEnModification ? "Modifier la livraison" : "Ajouter une livraison au stock"}</h2>
                <p>Enregistrer une ou plusieurs entrées de sacs de 25 kg.</p>
              </div>
            </div>
            <div className="poultry-form-stack">
              <label>Date<input type="date" value={livraisonDate} onChange={(event) => setLivraisonDate(event.target.value)} /></label>
            </div>
            {livraisonEnModification ? (
              <>
                <div className="poultry-form-grid">
                  <label>Type d’aliment<select value={livraisonType} onChange={(event) => setLivraisonType(event.target.value)}>
                    <option value="">Choisir un aliment</option>
                    {typesAliment.map((type) => <option key={type} value={type}>{type}</option>)}
                  </select></label>
                  <label>Nombre de sacs livrés (25 kg)<input type="number" min={1} step={1} value={livraisonSacs} onChange={(event) => setLivraisonSacs(event.target.value)} /></label>
                </div>
              </>
            ) : (
              <div className="direct-sale-product-lines feed-delivery-lines">
                {livraisonLignes.map((ligne, index) => (
                  <div className="direct-sale-product-line" key={index}>
                    <div className="direct-sale-product-line-heading">
                      <strong>Aliment {index + 1}</strong>
                      {livraisonLignes.length > 1 && (
                        <button type="button" onClick={() => setLivraisonLignes((lignes) => lignes.filter((_, lineIndex) => lineIndex !== index))} aria-label="Retirer cet aliment"><PageIcon name="supprimer" /></button>
                      )}
                    </div>
                    <div className="poultry-form-grid">
                      <label>Type d’aliment<select value={ligne.feedType} onChange={(event) => setLivraisonLignes((lignes) => lignes.map((item, lineIndex) => lineIndex === index ? { ...item, feedType: event.target.value } : item))}>
                        <option value="">Choisir un aliment</option>
                        {typesAliment.map((type) => <option key={type} value={type}>{type}</option>)}
                      </select></label>
                      <label>Nombre de sacs livrés (25 kg)<input type="number" min={1} step={1} value={ligne.sacs} onChange={(event) => setLivraisonLignes((lignes) => lignes.map((item, lineIndex) => lineIndex === index ? { ...item, sacs: event.target.value } : item))} /></label>
                    </div>
                  </div>
                ))}
                <button type="button" className="direct-sale-add-line" onClick={() => setLivraisonLignes((lignes) => [...lignes, nouvelleLigneLivraison()])}>
                  Ajouter un autre aliment
                </button>
              </div>
            )}
            <div className="poultry-modal-actions">
              <button type="button" className="poultry-modal-primary" onClick={enregistrerLivraison} disabled={saving}>{saving ? "Enregistrement..." : "Ajouter au stock"}</button>
              <button type="button" className="poultry-modal-secondary" onClick={() => { setLivraisonModalOpen(false); annulerModificationLivraison(); }}>Annuler</button>
            </div>
          </div>
        </div>
      )}

      {historyModal === "consommations" && <div className="poultry-modal-backdrop"><div className="poultry-modal poultry-modal-large feed-history-modal"><ModalCloseButton onClick={() => setHistoryModal(null)} disabled={saving} /><div className="poultry-modal-header"><span className="poultry-modal-icon">▥</span><div><h2>Toutes les consommations</h2><p>{consommations.length} saisie(s) enregistrée(s).</p></div></div><div className="feed-full-history">{consommations.map((item) => { const lotId = item.source_type === "vente_directe" ? item.direct_sale_lot_id : item.lot_id; const lot = lots.find((candidate) => candidate.id === lotId && candidate.source === item.source_type); const lotLabel = lot?.nom || (lotId ? "Lot supprimé" : "Historique sans lot"); return <Mouvement key={item.id} titre={`${lotLabel} · ${item.feed_type}`} sousTitre={`${item.source_type === "vente_directe" ? "Vente directe" : "SICA Madras"} · ${formatDate(item.date)}`} valeur={`-${sacsEntiers(enSacs(item.quantite_kg))} sacs`} onEdit={() => modifierConsommation(item)} onDelete={() => supprimerConsommation(item)} saving={saving} />; })}</div></div></div>}

      {historyModal === "livraisons" && !livraisonModalOpen && (
        <div className="poultry-modal-backdrop">
          <div className="poultry-modal poultry-modal-large feed-history-modal">
            <ModalCloseButton onClick={() => setHistoryModal(null)} disabled={saving} />
            <div className="poultry-modal-header">
              <span className="poultry-modal-icon"><PageIcon name="livraison" /></span>
              <div><h2>Toutes les livraisons de stock</h2><p>{livraisons.length} entrée(s) enregistrée(s).</p></div>
            </div>
            <div className="feed-full-history feed-daily-dashboard fs-dashboard">{deliveryTable(livraisons)}</div>
          </div>
        </div>
      )}



      {referenceModalOpen && <div className="poultry-modal-backdrop poultry-modal-backdrop-front"><div className="poultry-modal poultry-modal-small"><ModalCloseButton onClick={() => setReferenceModalOpen(false)} disabled={saving} /><div className="poultry-modal-header"><span className="poultry-modal-icon">⌁</span><div><h2>{referenceEnModification ? "Modifier la référence" : "Ajouter une référence"}</h2><p>Les tranches d’âge ne doivent pas se chevaucher.</p></div></div><div className="poultry-form-stack"><label>Type d’aliment<input type="text" value={referenceType} onChange={(event) => setReferenceType(event.target.value)} placeholder="Ex. Démarrage" /></label><label>Âge minimum (jours)<input type="number" min={0} step={1} value={referenceAgeMin} onChange={(event) => setReferenceAgeMin(event.target.value)} /></label><label>Âge maximum (jours)<input type="number" min={0} step={1} value={referenceAgeMax} onChange={(event) => setReferenceAgeMax(event.target.value)} /></label><label>Consommation par sujet et par jour (g)<input type="number" min={0.01} step="0.01" value={referenceConso} onChange={(event) => setReferenceConso(event.target.value)} /></label><label>Prix HT d’un sac de 25 kg (€)<input type="number" min={0} step="0.01" value={referencePrix} onChange={(event) => setReferencePrix(event.target.value)} /></label></div><div className="poultry-modal-actions"><button type="button" className="poultry-modal-primary" onClick={enregistrerReference} disabled={saving}>{saving ? "Enregistrement..." : "▣ Enregistrer"}</button><button type="button" className="poultry-modal-secondary" onClick={() => setReferenceModalOpen(false)}>Annuler</button></div></div></div>}
    </div>
  );
}

// Ne pas appliquer le plancher à zéro de sacsEntiers aux soldes de stock.
// Le poids signé reste visible lorsque la conversion donne une fraction de sac.
function StockQuantity({ sacs, unit = false }: { sacs: number; unit?: boolean }) {
  const rounded = Math.round(sacs);
  const fraction = !Number.isInteger(sacs);
  return (
    <>
      {fraction && rounded !== 0 && "≈ "}
      {fraction && rounded === 0
        ? sacs.toLocaleString("fr-FR", { maximumFractionDigits: 10 })
        : formatNombre(rounded)}
      {unit && <small> {Math.abs(sacs) > 1 ? "sacs" : "sac"}</small>}
      {fraction && (
        <small className="fs-weight">
          {(sacs * POIDS_SAC_KG).toLocaleString("fr-FR", { maximumFractionDigits: 10 })} kg
        </small>
      )}
    </>
  );
}

function FoodLabel({ name }: { name: string }) {
  const type = normaliserAliment(name);
  return (
    <span className="fc-food" data-food={type}>
      <span className="fc-icon">
        <PageIcon
          name={
            type === "starter"
              ? "plante"
              : type === "croissance"
                ? "aliment"
                : type === "finition"
                  ? "recolte"
                  : "stock"
          }
        />
      </span>
      {name}
    </span>
  );
}

function DeliveryActions({
  saving,
  edit,
  remove,
}: {
  saving: boolean;
  edit: () => void;
  remove: () => void;
}) {
  return (
    <div className="fs-actions">
      <button
        type="button"
        title="Modifier"
        aria-label="Modifier la livraison"
        onClick={edit}
        disabled={saving}
      >
        <ActionIcon name="edit" />
      </button>
      <button
        type="button"
        title="Supprimer"
        aria-label="Supprimer la livraison"
        onClick={remove}
        disabled={saving}
      >
        <PageIcon name="supprimer" />
      </button>
    </div>
  );
}

function Mouvement({
  titre,
  sousTitre,
  valeur,
  onEdit,
  onDelete,
  saving,
}: {
  titre: string;
  sousTitre: string;
  valeur: string;
  onEdit: () => void;
  onDelete: () => void;
  saving: boolean;
}) {
  return (
    <div className="feed-movement">
      <div>
        <strong>{titre}</strong>
        <small>{sousTitre}</small>
      </div>
      <b>{valeur}</b>
      <div className="feed-row-actions">
        <button type="button" title="Modifier" onClick={onEdit} disabled={saving}>✎</button>
        <button type="button" title="Supprimer" onClick={onDelete} disabled={saving}>🗑</button>
      </div>
    </div>
  );
}
