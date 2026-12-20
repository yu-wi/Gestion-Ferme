import { ChoixEspeceSica } from "./ChoixEspeceSica";
import { erreurEspece, type EspeceSica } from "./especeSica";
import { genererEvenementsVolailles } from "../outils/evenementsVolailles";
import { verifierConsommationIdentique } from "./controlesCoherenceService";
import { useEffect, useState } from "react";
import { PageIcon } from "../components/PageHeader";
import ActionModal from "../components/ActionModal";
import toast from "react-hot-toast";
import { supabase } from "../supabaseClient";
import { formatNombre } from "../outils/formatNombre";
type UnifiedLot = {
  id: string;
  source: "sica" | "vente_directe";
  label: string;
  restants: number;
  dateArrivee: string;
};

type FeedDeliveryLine = {
  feedType: string;
  sacs: string;
};

const POIDS_SAC_KG = 25;
const nouvelleLigneLivraison = (): FeedDeliveryLine => ({
  feedType: "",
  sacs: "",
});

export type ActionVolaille = "mortalite" | "livraison" | "consommation" | "lot";
type Sica = {
  id: string;
  nom: string;
  sujets_restants: number | null;
  quantite: number;
  date_arrivee: string;
};
type Direct = {
  id: string;
  name: string;
  remaining_quantity: number;
  arrival_date: string;
  mortality_count: number;
  status: string;
};
export function lotsDeSaisie(
  sicaLots: Sica[],
  directLots: Direct[],
): UnifiedLot[] {
  return [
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
}
const alimentsParDefaut = ["starter", "croissance", "finition"];
function typesAliments(rows: { feed_type: string }[]) {
  return Array.from(
    new Set(
      rows.map((item) => String(item.feed_type || "").trim()).filter(Boolean),
    ),
  );
}
type Props = {
  action: ActionVolaille;
  allLots: UnifiedLot[];
  directLots: Direct[];
  date: string;
  references?: FeedReference[];
  onClose: () => void;
  onSaved: () => void;
};
type FeedReference = {
  feed_type: string;
  daily_consumption_g: number;
  age_min_days: number;
  age_max_days: number;
};

export const ageEntreDates = (dateArrivee: string, dateCible: string) => {
  const arrivee = new Date(`${dateArrivee}T00:00:00`);
  const cible = new Date(`${dateCible}T00:00:00`);
  return Math.max(
    0,
    Math.floor((cible.getTime() - arrivee.getTime()) / 86400000),
  );
};

export async function chargerReferencesSaisie(): Promise<FeedReference[]> {
  const { data } = await supabase
    .from("feed_reference")
    .select("feed_type, daily_consumption_g, age_min_days, age_max_days")
    .order("age_min_days");
  return (data ?? []).map((item) => ({
    feed_type: String(item.feed_type || ""),
    daily_consumption_g: Number(item.daily_consumption_g) || 0,
    age_min_days: Number(item.age_min_days) || 0,
    age_max_days: Number(item.age_max_days) || 0,
  }));
}
export default function SaisieRapideVolaille(props: Props) {
  const { action, references } = props;
  const [loaded, setLoaded] = useState<FeedReference[]>();
  useEffect(() => {
    if (references || (action !== "consommation" && action !== "livraison"))
      return;
    let active = true;
    void chargerReferencesSaisie().then((rows) => {
      if (active) setLoaded(rows);
    });
    return () => {
      active = false;
    };
  }, [action, references]);
  const feedReferences = references ?? loaded;
  const options = typesAliments(feedReferences ?? []);
  const feedTypes = feedReferences
    ? options.length
      ? options
      : alimentsParDefaut
    : [];
  if (action === "lot") return <NouveauLot {...props} />;
  if (action === "consommation")
    return (
      <Consommation
        {...props}
        feedTypes={feedTypes}
        feedReferences={feedReferences ?? []}
      />
    );
  return <MortaliteLivraison {...props} feedTypes={feedTypes} />;
}

function MortaliteLivraison({
  action,
  allLots,
  directLots,
  date,
  onClose,
  onSaved,
  feedTypes,
}: Props & { feedTypes: string[] }) {
  const [saving, setSaving] = useState(false);
  const [mortalityLotKey, setMortalityLotKey] = useState("");
  const [mortalityDate, setMortalityDate] = useState(date);
  const [mortalityCount, setMortalityCount] = useState("");
  const [deliveryDate, setDeliveryDate] = useState(date);
  const [deliveryLines, setDeliveryLines] = useState<FeedDeliveryLine[]>([
    nouvelleLigneLivraison(),
  ]);
  const saveMortality = async () => {
    const selected = allLots.find(
      (lot) => `${lot.source}:${lot.id}` === mortalityLotKey,
    );
    const count = Number(mortalityCount);
    if (!selected || !mortalityDate || !Number.isFinite(count) || count <= 0) {
      toast.error("Choisissez un lot, une date et un nombre positif.");
      return;
    }
    if (count > selected.restants) {
      toast.error(
        `Il ne reste que ${formatNombre(selected.restants)} sujets dans ce lot.`,
      );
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
        onSaved();
      }
    } else {
      const lot = directLots.find((item) => item.id === selected.id);
      if (!lot) {
        setSaving(false);
        return;
      }
      const remainingQuantity = Math.max(0, lot.remaining_quantity - count);
      const { error: mortalityError } = await supabase
        .from("direct_sale_mortalities")
        .insert({
          lot_id: selected.id,
          date: mortalityDate,
          quantity: count,
        });
      if (mortalityError) {
        console.error(
          "Erreur détail mortalité vente directe :",
          mortalityError,
        );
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
        onSaved();
      }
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
          !line.feedType || !Number.isFinite(line.bags) || line.bags <= 0,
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
    const { error } = await supabase
      .from("livraisons_aliment")
      .insert(payloads);
    if (error) {
      console.error("Erreur livraison aliment :", error);
      toast.error("La livraison d'aliment n'a pas pu être enregistrée.");
    } else {
      toast.success(
        payloads.length > 1
          ? "Livraisons d'aliment ajoutées au stock."
          : "Livraison d'aliment ajoutée au stock.",
      );
      onSaved();
    }
    setSaving(false);
  };

  return action === "mortalite" ? (
    <ActionModal
      title={<>Saisir une mortalité</>}
      subtitle={<>Choisissez un lot SICA Madras ou Vente directe.</>}
      icon={<PageIcon name="mortalite" />}
      accent="danger"
      size="compact"
      onClose={onClose}
      saving={saving}
      onSave={saveMortality}
    >
      <div className="poultry-form-grid">
        <label>
          Lot
          <select
            aria-required="true"
            value={mortalityLotKey}
            onChange={(event) => setMortalityLotKey(event.target.value)}
          >
            <option value="">Choisir un lot</option>
            {allLots.map((lot) => (
              <option
                key={`${lot.source}-${lot.id}`}
                value={`${lot.source}:${lot.id}`}
              >
                {lot.label} · {formatNombre(lot.restants)} restants
              </option>
            ))}
          </select>
        </label>
        <label>
          Date
          <input
            type="date"
            aria-required="true"
            value={mortalityDate}
            onChange={(event) => setMortalityDate(event.target.value)}
          />
        </label>
        <label>
          Nombre
          <input
            type="number"
            min="1"
            aria-required="true"
            value={mortalityCount}
            onChange={(event) => setMortalityCount(event.target.value)}
          />
        </label>
      </div>
    </ActionModal>
  ) : (
    <ActionModal
      title={<>Ajouter une livraison d'aliment</>}
      subtitle={<>Enregistrer une entrée de sacs de 25 kg dans le stock.</>}
      icon={<PageIcon name="livraison" />}
      accent="poultry"
      size="wide"
      onClose={onClose}
      saving={saving}
      onSave={saveFeedDelivery}
      label="Ajouter au stock"
    >
      <div className="poultry-form-stack">
        <label>
          Date
          <input
            type="date"
            aria-required="true"
            value={deliveryDate}
            onChange={(event) => setDeliveryDate(event.target.value)}
          />
        </label>
      </div>
      <div className="direct-sale-product-lines feed-delivery-lines">
        {deliveryLines.map((line, index) => (
          <div className="direct-sale-product-line" key={index}>
            <div className="direct-sale-product-line-heading">
              <strong>Aliment {index + 1}</strong>
              {deliveryLines.length > 1 && (
                <button
                  type="button"
                  aria-label="Retirer cet aliment"
                  onClick={() =>
                    setDeliveryLines((lines) =>
                      lines.filter((_, lineIndex) => lineIndex !== index),
                    )
                  }
                >
                  <PageIcon name="supprimer" />
                </button>
              )}
            </div>
            <div className="poultry-form-grid">
              <label>
                Aliment
                <select
                  aria-required="true"
                  value={line.feedType}
                  onChange={(event) =>
                    setDeliveryLines((lines) =>
                      lines.map((item, lineIndex) =>
                        lineIndex === index
                          ? { ...item, feedType: event.target.value }
                          : item,
                      ),
                    )
                  }
                >
                  <option value="">Choisir un aliment</option>
                  {feedTypes.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Sacs livrés (25 kg)
                <input
                  type="number"
                  min="1"
                  step="1"
                  aria-required="true"
                  value={line.sacs}
                  onChange={(event) =>
                    setDeliveryLines((lines) =>
                      lines.map((item, lineIndex) =>
                        lineIndex === index
                          ? { ...item, sacs: event.target.value }
                          : item,
                      ),
                    )
                  }
                />
              </label>
            </div>
          </div>
        ))}
        <button
          type="button"
          className="direct-sale-add-line"
          onClick={() =>
            setDeliveryLines((lines) => [...lines, nouvelleLigneLivraison()])
          }
        >
          <PageIcon name="plus" /> Ajouter un autre aliment
        </button>
      </div>
    </ActionModal>
  );
}

function Consommation({
  allLots,
  date,
  feedTypes,
  feedReferences,
  onClose,
  onSaved,
}: Props & { feedTypes: string[]; feedReferences: FeedReference[] }) {
  const [saving, setSaving] = useState(false);
  const [feedLotKey, setFeedLotKey] = useState("");
  const [feedDate, setFeedDate] = useState(date);
  const [feedType, setFeedType] = useState(feedTypes[0] ?? "");
  const [feedBags, setFeedBags] = useState("");
  const [feedSecondType, setFeedSecondType] = useState("");
  const [feedSecondBags, setFeedSecondBags] = useState("");
  const [showSecondFeed, setShowSecondFeed] = useState(false);
  const selectedFeedLot =
    allLots.find((lot) => `${lot.source}:${lot.id}` === feedLotKey) || null;
  const feedSuggestion =
    selectedFeedLot && feedDate
      ? (() => {
          const age = ageEntreDates(selectedFeedLot.dateArrivee, feedDate);
          const reference = feedReferences.find(
            (item) => age >= item.age_min_days && age <= item.age_max_days,
          );
          if (!reference) return null;
          const sacs =
            (reference.daily_consumption_g * selectedFeedLot.restants) /
            1000 /
            POIDS_SAC_KG;
          return { age, reference, sacs };
        })()
      : null;

  const firstType = feedTypes[0];
  useEffect(() => {
    if (firstType) setFeedType((current) => current || firstType);
  }, [firstType]);
  useEffect(() => {
    if (feedSuggestion) {
      setFeedType(feedSuggestion.reference.feed_type);
    }
  }, [feedSuggestion?.reference.feed_type]);

  const saveFeedConsumption = async () => {
    if (saving) return;
    const selected = allLots.find(
      (lot) => `${lot.source}:${lot.id}` === feedLotKey,
    );
    const bags = Number(feedBags);
    const secondTypeRenseigne = feedSecondType.trim() !== "";
    const secondBagsRenseigne = feedSecondBags.trim() !== "";
    const secondBags = Number(feedSecondBags);
    if (
      !selected ||
      !feedDate ||
      !feedType ||
      !Number.isFinite(bags) ||
      bags <= 0
    ) {
      toast.error("Complétez le lot, la date, l'aliment et le nombre de sacs.");
      return;
    }
    if (feedDate < selected.dateArrivee) {
      toast.error("La consommation ne peut pas précéder l’arrivée du lot.");
      return;
    }
    if (secondTypeRenseigne || secondBagsRenseigne) {
      if (
        !secondTypeRenseigne ||
        !Number.isFinite(secondBags) ||
        secondBags <= 0
      ) {
        toast.error("Complétez le deuxième aliment ou laissez-le vide.");
        return;
      }
      if (
        feedType.trim().toLowerCase() === feedSecondType.trim().toLowerCase()
      ) {
        toast.error("Choisissez deux aliments différents pour la transition.");
        return;
      }
    }

    setSaving(true);
    const primaryPayload = {
      lot_id: selected.source === "sica" ? selected.id : null,
      direct_sale_lot_id:
        selected.source === "vente_directe" ? selected.id : null,
      source_type: selected.source,
      date: feedDate,
      feed_type: feedType,
      quantite_kg: bags * POIDS_SAC_KG,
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
      const doublon = await verifierConsommationIdentique(
        selected.id,
        selected.source,
        feedDate,
        payloads,
      );
      if (
        doublon &&
        !window.confirm(
          "Une consommation identique existe déjà pour ce lot, ce jour et cet aliment. Confirmer une saisie supplémentaire ?",
        )
      ) {
        setSaving(false);
        return;
      }
    } catch (error) {
      console.error("Erreur contrôle consommation :", error);
      toast.error(
        "Impossible de vérifier les consommations existantes. Réessayez avant d’enregistrer.",
      );
      setSaving(false);
      return;
    }
    const { error } = await supabase
      .from("consommations_aliment")
      .insert(payloads);
    if (error) {
      console.error("Erreur consommation :", error);
      toast.error("La consommation n'a pas pu être enregistrée.");
    } else {
      toast.success("Consommation enregistrée.");
      onSaved();
    }
    setSaving(false);
  };

  return (
    <ActionModal
      title={<>Saisir une consommation</>}
      subtitle={<>Enregistrer les sacs consommés par un lot.</>}
      icon={<PageIcon name="aliment" />}
      accent="poultry"
      size="wide"
      onClose={onClose}
      saving={saving}
      onSave={saveFeedConsumption}
    >
      <div className="poultry-form-grid">
        <label>
          Lot
          <select
            aria-required="true"
            value={feedLotKey}
            onChange={(event) => setFeedLotKey(event.target.value)}
          >
            <option value="">Choisir un lot</option>
            {allLots.map((lot) => (
              <option
                key={`${lot.source}-${lot.id}`}
                value={`${lot.source}:${lot.id}`}
              >
                {lot.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Date
          <input
            type="date"
            aria-required="true"
            value={feedDate}
            onChange={(event) => setFeedDate(event.target.value)}
          />
        </label>
        <label>
          Aliment
          <select
            aria-required="true"
            value={feedType}
            onChange={(event) => setFeedType(event.target.value)}
          >
            <option value="">Choisir un aliment</option>
            {feedTypes.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </select>
        </label>
        <label>
          Sacs consommés (25 kg)
          <input
            type="number"
            min="1"
            step="1"
            aria-required="true"
            value={feedBags}
            onChange={(event) => setFeedBags(event.target.value)}
          />
        </label>
      </div>
      {feedSuggestion && (
        <div className="feed-suggestion">
          <div>
            <strong>
              Suggestion : {Math.ceil(feedSuggestion.sacs)} sacs de{" "}
              {feedSuggestion.reference.feed_type}
            </strong>
            <span>
              {selectedFeedLot?.label} · {feedSuggestion.age} jours ·{" "}
              {formatNombre(selectedFeedLot?.restants || 0)} sujets restants
            </span>
          </div>
          <button
            type="button"
            onClick={() => setFeedBags(String(Math.ceil(feedSuggestion.sacs)))}
          >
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
                aria-label="Retirer le deuxième aliment"
                onClick={() => {
                  setShowSecondFeed(false);
                  setFeedSecondType("");
                  setFeedSecondBags("");
                }}
              >
                <PageIcon name="supprimer" />
              </button>
            </div>
            <div className="poultry-form-grid">
              <label>
                Aliment
                <select
                  autoFocus
                  value={feedSecondType}
                  onChange={(event) => setFeedSecondType(event.target.value)}
                >
                  <option value="">Choisir un aliment</option>
                  {feedTypes.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Sacs consommés (25 kg)
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={feedSecondBags}
                  onChange={(event) => setFeedSecondBags(event.target.value)}
                  placeholder="Ex. 2"
                />
              </label>
            </div>
          </div>
        ) : (
          <button
            type="button"
            className="direct-sale-add-line"
            onClick={() => setShowSecondFeed(true)}
          >
            <PageIcon name="plus" /> Ajouter un deuxième aliment
          </button>
        )}
      </div>
    </ActionModal>
  );
}
function NouveauLot({ date, onClose, onSaved }: Props) {
  const [step, setStep] = useState<"choix" | "sica" | "direct">("choix");
  const [saving, setSaving] = useState(false);
  const [newSicaSpecies, setNewSicaSpecies] = useState<EspeceSica | "">("");
  const [newSicaName, setNewSicaName] = useState("");
  const [newSicaQuantity, setNewSicaQuantity] = useState("");
  const [newSicaArrivalDate, setNewSicaArrivalDate] = useState(date);
  const [newSicaBuilding, setNewSicaBuilding] = useState("");
  const [newDirectName, setNewDirectName] = useState("");
  const [newDirectSpecies, setNewDirectSpecies] = useState<
    "poulet" | "pintade"
  >("poulet");
  const [newDirectQuantity, setNewDirectQuantity] = useState("");
  const [newDirectArrivalDate, setNewDirectArrivalDate] = useState(date);
  const [newDirectLocation, setNewDirectLocation] = useState("");
  const saveNewSicaLot = async () => {
    if (!newSicaSpecies) {
      toast.error("Choisissez une espèce.");
      return;
    }
    const quantity = Number(newSicaQuantity);
    if (
      !newSicaName.trim() ||
      !newSicaArrivalDate ||
      !newSicaBuilding.trim() ||
      !Number.isInteger(quantity) ||
      quantity <= 0
    ) {
      toast.error(
        "Complétez le numéro du lot, le bâtiment, la date et l'effectif.",
      );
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
      evenements: genererEvenementsVolailles(
        newSicaArrivalDate,
        newSicaSpecies,
        newSicaBuilding,
      ).map(({ title, date }) => ({
        title,
        date: date.toISOString(),
      })),
      couleur: "#15803d",
      sujets_restants: quantity,
      nb_morts: 0,
      is_active: true,
    });
    if (error) {
      console.error("Erreur création lot SICA :", error);
      toast.error(erreurEspece(error, "Le lot SICA n'a pas pu être créé."));
    } else {
      toast.success("Lot SICA créé.");
      onSaved();
    }
    setSaving(false);
  };

  const saveNewDirectLot = async () => {
    const quantity = Number(newDirectQuantity);
    if (
      !newDirectName.trim() ||
      !newDirectArrivalDate ||
      !newDirectLocation.trim() ||
      !Number.isInteger(quantity) ||
      quantity <= 0
    ) {
      toast.error(
        "Complétez le numéro du lot, l'emplacement, la date et l'effectif.",
      );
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
      console.error("Erreur création lot vente directe :", error);
      toast.error("Le lot Vente directe n'a pas pu être créé.");
    } else {
      toast.success("Lot Vente directe créé.");
      onSaved();
    }
    setSaving(false);
  };

  if (step === "choix")
    return (
      <ActionModal
        title={<>Nouveau lot</>}
        subtitle={<>Choisissez le type de lot à créer.</>}
        icon={<PageIcon name="plus" />}
        accent="poultry"
        size="compact"
        onClose={onClose}
        saving={saving}
      >
        <div className="poultry-shortcuts">
          <button type="button" onClick={() => setStep("sica")}>
            <span>
              <PageIcon name="lots" />
            </span>
            <div>
              <strong>Lot SICA Madras</strong>
              <small>Coopérative</small>
            </div>
          </button>
          <button type="button" onClick={() => setStep("direct")}>
            <span>
              <PageIcon name="vente" />
            </span>
            <div>
              <strong>Lot Vente directe</strong>
              <small>Poulets ou pintades</small>
            </div>
          </button>
        </div>
      </ActionModal>
    );
  if (step === "sica")
    return (
      <ActionModal
        title={<>Nouveau lot SICA Madras</>}
        subtitle={<>Créer un lot de production coopérative.</>}
        icon={<PageIcon name="lots" />}
        accent="poultry"
        size="standard"
        onClose={onClose}
        saving={saving}
        onSave={saveNewSicaLot}
        label="Créer le lot"
      >
        <div className="poultry-form-grid">
          <label>
            N° lot
            <input
              type="text"
              aria-required="true"
              value={newSicaName}
              onChange={(event) => setNewSicaName(event.target.value)}
              placeholder="Ex. 2426"
            />
          </label>
          <ChoixEspeceSica
            valeur={newSicaSpecies}
            changer={setNewSicaSpecies}
          />
          <label>
            Bâtiment
            <input
              type="text"
              aria-required="true"
              value={newSicaBuilding}
              onChange={(event) => setNewSicaBuilding(event.target.value)}
              placeholder="Ex. 972AFV"
            />
          </label>
          <label>
            Date d'arrivée
            <input
              type="date"
              aria-required="true"
              value={newSicaArrivalDate}
              onChange={(event) => setNewSicaArrivalDate(event.target.value)}
            />
          </label>
          <label>
            Effectif
            <input
              type="number"
              min="1"
              step="1"
              aria-required="true"
              value={newSicaQuantity}
              onChange={(event) => setNewSicaQuantity(event.target.value)}
            />
          </label>
        </div>
      </ActionModal>
    );
  return (
    <ActionModal
      title={<>Nouveau lot Vente directe</>}
      subtitle={<>Créer un lot destiné à la vente directe.</>}
      icon={<PageIcon name="vente" />}
      accent="poultry"
      size="standard"
      onClose={onClose}
      saving={saving}
      onSave={saveNewDirectLot}
      label="Créer le lot"
    >
      <div className="poultry-form-grid">
        <label>
          N° lot
          <input
            type="text"
            aria-required="true"
            value={newDirectName}
            onChange={(event) => setNewDirectName(event.target.value)}
            placeholder="Ex. P2426"
          />
        </label>
        <label>
          Espèce
          <select
            value={newDirectSpecies}
            onChange={(event) =>
              setNewDirectSpecies(event.target.value as "poulet" | "pintade")
            }
          >
            <option value="poulet">Poulets</option>
            <option value="pintade">Pintades</option>
          </select>
        </label>
        <label>
          Emplacement
          <input
            type="text"
            aria-required="true"
            value={newDirectLocation}
            onChange={(event) => setNewDirectLocation(event.target.value)}
            placeholder="Ex. Loge 1"
          />
        </label>
        <label>
          Date d'arrivée
          <input
            type="date"
            aria-required="true"
            value={newDirectArrivalDate}
            onChange={(event) => setNewDirectArrivalDate(event.target.value)}
          />
        </label>
        <label>
          Effectif
          <input
            type="number"
            min="1"
            step="1"
            aria-required="true"
            value={newDirectQuantity}
            onChange={(event) => setNewDirectQuantity(event.target.value)}
          />
        </label>
      </div>
    </ActionModal>
  );
}
