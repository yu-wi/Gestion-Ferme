import { alertesBassinEau } from "./alertesEau.ts";
import { cible, derniersReleves } from "./situationEau.ts";
import type { MesureAnalyseEau } from "./analyseEau.ts";
import type { SeuilsEau } from "./seuilsEau.ts";

export const libellesEau = {
  temperature_c: ["Température", " °C"],
  ph: ["pH", ""],
  conductivity: ["EC", " µS/cm"],
} as const;

// Relevés fournis du plus récent au plus ancien, comme sur l’accueil.
export function suiviPoint(
  mesures: MesureAnalyseEau[],
  type: "bassin" | "cuve",
  id: string,
  seuils: SeuilsEau,
  maintenant: number,
) {
  const point = type + ":" + id;
  const valeurs = derniersReleves(mesures, point, seuils);
  const dernier = mesures.find((m) => cible(m) === point);
  const messages =
    type === "bassin"
      ? alertesBassinEau(mesures, id, maintenant, seuils).filter(
          (m) => !m.includes("sous le seuil"),
        )
      : [];
  // Une mesure partielle peut laisser un ancien écart sans nouvelle mesure de contrôle.
  for (const { key, valeur, mesure, bas, seuil } of valeurs) {
    if (!bas || valeur == null || seuil == null) continue;
    const [nom, unite] = libellesEau[key];
    const date =
      mesure && mesure !== dernier
        ? " · " + mesure.measure_date.split("-").reverse().join("/")
        : "";
    messages.push(
      nom +
        " " +
        valeur.toLocaleString("fr-FR") +
        unite +
        " · sous le seuil de " +
        seuil.toLocaleString("fr-FR") +
        unite +
        date,
    );
  }
  return { valeurs, messages };
}
