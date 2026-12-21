import { useRef, type ReactNode } from "react";
import {
  ArrowRight,
  ChartNoAxesCombined,
  Droplet,
  Droplets,
  Fish,
  FlaskConical,
  Plus,
  Sprout,
  TriangleAlert,
  Waves,
} from "lucide-react";
import AnalyseEau from "./AnalyseEau";
import { trierMesuresEau } from "./heureMesure";
import { libellesEau, suiviPoint } from "./suiviResume";
import type { MesureAnalyseEau } from "./analyseEau";
import type { AjoutProduitEau } from "./ajoutsProduits";
import type { SeuilsEau } from "./seuilsEau";
import "./ResumeAquaponie.css";

type Bassin = {
  id: string;
  name: string;
  species: string;
  fish_count: number;
  water_current_l: number | null;
  water_capacity_l: number | null;
  status: string;
};
type Props = {
  bassins: Bassin[];
  cuves: { id: string; name: string }[];
  mesures: MesureAnalyseEau[];
  cultures: { id: string; name: string }[];
  ajouts: AjoutProduitEau[];
  ajoutsEau: AjoutProduitEau[];
  seuils: SeuilsEau;
  loading: boolean;
  erreur: string;
  onRecharger: () => void;
  onBassins: () => void;
  onParametres: () => void;
  onMesure: (id?: string, type?: "bassin" | "cuve") => void;
  onCulture: () => void;
  onProduit: () => void;
  onEau: () => void;
  renderCulture: (id: string) => ReactNode;
};
const nombre = (v: number | null | undefined) =>
  v == null
    ? "—"
    : Number(v).toLocaleString("fr-FR", { maximumFractionDigits: 3 });

export default function ResumeAquaponie({
  bassins,
  cuves,
  mesures,
  cultures,
  ajouts,
  ajoutsEau,
  seuils,
  loading,
  erreur,
  onRecharger,
  onBassins,
  onParametres,
  onMesure,
  onCulture,
  onProduit,
  onEau,
  renderCulture,
}: Props) {
  const alertesRef = useRef<HTMLElement>(null);
  const ordonnees = trierMesuresEau(mesures);
  const maintenant = Date.now();
  const etats = bassins.map((b) => ({
    ...b,
    type: "bassin" as const,
    ...suiviPoint(ordonnees, "bassin", b.id, seuils, maintenant),
  }));
  const reservoirs = cuves.map((c) => ({
    ...c,
    type: "cuve" as const,
    ...suiviPoint(ordonnees, "cuve", c.id, seuils, maintenant),
  }));
  const points = [...etats, ...reservoirs].filter((p) => p.messages.length);
  const total = points.reduce((n, p) => n + p.messages.length, 0);
  const diversite = new Set(cultures.map((c) => c.name)).size;
  const inconnu = loading || !!erreur;
  const qualite = inconnu
    ? "À vérifier"
    : total
      ? "À surveiller"
      : !bassins.length
        ? "Sans bilan"
        : "Seuils respectés";
  const actions = [
    [Droplet, "Mesure d’eau", "Température, pH, EC", () => onMesure()],
    [FlaskConical, "Ajout de produit", "Enregistrer un apport", onProduit],
    [Droplets, "Ajout d’eau", "Enregistrer un volume", onEau],
    [Sprout, "Nouvelle culture", "Suivi végétal", onCulture],
  ] as const;
  const voirAlertes = () => {
    alertesRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    alertesRef.current?.focus({ preventScroll: true });
  };
  return (
    <section className="aqua-resume ar">
      <section className="ar-panel ar-quick">
        <h2>Actions rapides</h2>
        <div className="ar-grid">
          {actions.map(([Icon, titre, detail, ouvrir]) => (
            <button
              type="button"
              aria-haspopup="dialog"
              key={titre}
              onClick={ouvrir}
            >
              <Icon />
              <span>
                <strong>{titre}</strong>
                <small>{detail}</small>
              </span>
            </button>
          ))}
        </div>
      </section>
      <div className="ar-grid ar-kpis">
        <article>
          <Fish />
          <div>
            <h3>Bassins actifs</h3>
            <b>{bassins.length}</b>
            <small>
              {nombre(
                bassins.reduce((n, b) => n + Number(b.fish_count || 0), 0),
              )}{" "}
              poissons
            </small>
          </div>
        </article>
        <article>
          <Sprout />
          <div>
            <h3>Cultures en cours</h3>
            <b>{cultures.length}</b>
            <small>
              {diversite}{" "}
              {diversite > 1 ? "cultures distinctes" : "culture distincte"}
            </small>
          </div>
        </article>
        <article>
          <Droplet />
          <div>
            <h3>Qualité de l’eau</h3>
            <strong
              className={
                inconnu || total ? "ar-warn" : bassins.length ? "ar-ok" : ""
              }
            >
              {qualite}
            </strong>
            <small>
              {inconnu ? "Seuils indisponibles" : "Derniers relevés"}
            </small>
          </div>
        </article>
        <article>
          <TriangleAlert />
          <div>
            <h3>Alertes actives</h3>
            <b className={!inconnu && total ? "ar-warn" : ""}>
              {inconnu ? "—" : total}
            </b>
            <button onClick={voirAlertes}>
              Voir les alertes <ArrowRight />
            </button>
          </div>
        </article>
      </div>
      <div className="ar-columns">
        <article className="ar-panel">
          <header>
            <h2>
              <Fish />
              État des bassins
            </h2>
            <button onClick={onBassins}>
              Voir tous les bassins <ArrowRight />
            </button>
          </header>
          {etats.map((b) => (
            <div key={b.id} className="ar-basin">
              <div className="ar-id">
                <strong>{b.name}</strong>
                <span>{b.species}</span>
                <small>
                  {nombre(b.fish_count)} poissons · {nombre(b.water_current_l)}{" "}
                  / {nombre(b.water_capacity_l)} L
                </small>
              </div>
              <small
                className={
                  b.status === "probleme"
                    ? "ar-problem"
                    : b.status !== "stable"
                      ? "ar-warn"
                      : ""
                }
              >
                {b.status === "stable"
                  ? "État déclaré stable"
                  : b.status === "probleme"
                    ? "Problème signalé"
                    : "À surveiller"}
              </small>
              <div className="ar-values">
                {b.valeurs.map(({ key, valeur, bas, mesure }) => (
                  <div key={key} title={mesure?.measure_date}>
                    <small>{libellesEau[key][0]}</small>
                    <b className={bas && !inconnu ? "ar-warn" : ""}>
                      {nombre(valeur)}
                      {valeur != null && libellesEau[key][1]}
                    </b>
                  </div>
                ))}
              </div>
              {!inconnu && b.messages.length > 0 && (
                <small className="ar-warn">Eau à vérifier</small>
              )}
            </div>
          ))}
          {!bassins.length && <p>Aucun bassin enregistré.</p>}
        </article>
        <section className="ar-panel" ref={alertesRef} tabIndex={-1}>
          <header>
            <h2>
              <Waves />
              Surveillance de l’eau
            </h2>
            <button onClick={onParametres}>
              Paramètres eau <ArrowRight />
            </button>
          </header>
          {loading ? (
            <p role="status">Chargement des seuils…</p>
          ) : erreur ? (
            <p role="alert">
              {erreur} <button onClick={onRecharger}>Réessayer</button>
            </p>
          ) : (
            <>
              {points.map((p) => (
                <button
                  className="ar-alert"
                  key={p.type + p.id}
                  onClick={() => onMesure(p.id, p.type)}
                  title="Enregistrer une mesure"
                >
                  <TriangleAlert />
                  <span>
                    <strong>
                      {p.type === "cuve" ? "Cuve" : "Bassin"} · {p.name}
                    </strong>
                    {p.messages.map((m) => (
                      <small key={m}>{m}</small>
                    ))}
                  </span>
                  <ArrowRight />
                </button>
              ))}
              {!total && <p>Aucune alerte active.</p>}
            </>
          )}
        </section>
      </div>
      <article className="ar-panel ar-chart">
        <h2>
          <ChartNoAxesCombined />
          Évolution des paramètres d’eau
        </h2>
        <AnalyseEau
          compact
          cuves={cuves}
          ajoutsEau={ajoutsEau}
          mesures={mesures}
          bassins={bassins}
          ajouts={ajouts}
        />
      </article>
      <article className="ar-panel">
        <header>
          <h2>
            <Sprout />
            Cultures en cours
          </h2>
          <button onClick={onCulture}>
            <Plus />
            Ajouter une culture
          </button>
        </header>
        {cultures.length ? (
          cultures.map((c) => <div key={c.id}>{renderCulture(c.id)}</div>)
        ) : (
          <div className="ar-empty">
            <Sprout />
            Aucune culture en cours
          </div>
        )}
      </article>
    </section>
  );
}
