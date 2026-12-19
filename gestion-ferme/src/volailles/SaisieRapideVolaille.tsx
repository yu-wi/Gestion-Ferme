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

export const POIDS_SAC_KG = 25;
const nouvelleLigneLivraison = (): FeedDeliveryLine => ({
  feedType: "",
  sacs: "",
});

export type ActionVolaille = "mortalite" | "livraison";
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
export const alimentsParDefaut = ["starter", "croissance", "finition"];
export function typesAliments(rows: { feed_type: string }[]) {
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
  types?: string[];
  onClose: () => void;
  onSaved: () => void;
};
export default function SaisieRapideVolaille({
  action,
  allLots,
  directLots,
  date,
  types,
  onClose,
  onSaved,
}: Props) {
  const [saving, setSaving] = useState(false);
  const [references, setReferences] = useState<string[]>([]);
  const feedTypes = types ?? references;
  useEffect(() => {
    if (action !== "livraison" || types) return;
    let active = true;
    void supabase
      .from("feed_reference")
      .select("feed_type")
      .order("age_min_days")
      .then(({ data }) => {
        const options = typesAliments(data ?? []);
        if (active) setReferences(options.length ? options : alimentsParDefaut);
      });
    return () => {
      active = false;
    };
  }, [action, types]);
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
