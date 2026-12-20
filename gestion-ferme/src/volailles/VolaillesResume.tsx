import { dateMartinique } from "../aquaponie/heureMesure";
import SaisieRapideVolaille, { type ActionVolaille, lotsDeSaisie, chargerReferencesSaisie, ageEntreDates } from './SaisieRapideVolaille';
import { especeSica, type LotAvecEspece } from './especeSica';
import './VolaillesResume.css';
import PageHeader, { PageIcon, type PageIconName } from '../components/PageHeader';
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import ModalCloseButton from "../components/ModalCloseButton";
import { supabase } from "../supabaseClient";
import { dateDepuisArrivee, reglesSuiviVolaille } from "../outils/evenementsVolailles";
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

const DEFAULT_MORTALITY_ALERT_THRESHOLD = 15;

const todayIso = () => {
  const date = new Date();
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
};

export default function VolaillesResume() {
  const [sicaLots, setSicaLots] = useState<SicaLot[]>([]);
  const [directLots, setDirectLots] = useState<DirectLot[]>([]);
  const [loading, setLoading] = useState(true);
  const [directAvailable, setDirectAvailable] = useState(true);
  const [feedReferences, setFeedReferences] = useState<Awaited<ReturnType<typeof chargerReferencesSaisie>>>([]);
  const [mortalityAlertThreshold, setMortalityAlertThreshold] = useState(DEFAULT_MORTALITY_ALERT_THRESHOLD);
  const [actionVolaille, setActionVolaille] = useState<ActionVolaille | null>(null);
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
        chargerReferencesSaisie(),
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

      setFeedReferences(feedReferenceResult);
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

  const allLots = lotsDeSaisie(sicaLots, directLots);

  const openMortalityShortcut = () => setActionVolaille("mortalite");

  const openFeedShortcut = () => setActionVolaille("consommation");
  const openFeedDeliveryShortcut = () => setActionVolaille("livraison");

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
            ["new", "plus", "Nouveau lot", "SICA ou vente directe", () => setActionVolaille("lot")],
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
            <ModalCloseButton onClick={() => setSicaDetailLot(null)} />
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
            <ModalCloseButton onClick={() => setDirectDetailLot(null)} />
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

      {actionVolaille && (
        <SaisieRapideVolaille
          action={actionVolaille}
          allLots={allLots}
          directLots={directLots}
          references={feedReferences}
          date={dateMartinique()}
          onClose={() => setActionVolaille(null)}
          onSaved={() => {
            setActionVolaille(null);
            if (actionVolaille === "mortalite" || actionVolaille === "lot") void reloadLots();
          }}
        />
      )}
    </div>
  );
}
