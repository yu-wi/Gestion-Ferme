import { ClipboardPlus, Droplets, FlaskConical, Sprout } from "lucide-react";
import "../volailles/VolaillesResume.css";
import "./ActionsAquaponie.css";

type Props = {
  onMesure?: () => void;
  onProduit?: () => void;
  onEau?: () => void;
  onCulture?: () => void;
};

export default function ActionsAquaponie({ onMesure, onProduit, onEau, onCulture }: Props) {
  const actions = [
    ["mesure", ClipboardPlus, "Mesure d’eau", "Température, pH, EC", onMesure],
    ["produit", FlaskConical, "Ajout de produit", "Enregistrer un apport", onProduit],
    ["eau", Droplets, "Ajout d’eau", "Enregistrer un volume", onEau],
    ["culture", Sprout, "Nouvelle culture", "Suivi végétal", onCulture],
  ] as const;

  return (
    <section className="vr-actions aqua-actions" aria-label="Actions rapides">
      {actions.map(([type, Icon, titre, detail, ouvrir]) => ouvrir && (
        <button key={type} type="button" data-action={type} aria-haspopup="dialog" onClick={() => ouvrir()}>
          <span className="vr-icon"><Icon aria-hidden="true" /></span>
          <span>
            <strong>{titre}</strong>
            <small>{detail}</small>
          </span>
        </button>
      ))}
    </section>
  );
}
