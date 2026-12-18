import { libelleSica, type LotAvecEspece } from "./especeSica";
import "./AnalyseLot.css";
import PageHeader, { PageIcon } from '../components/PageHeader';
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { chargerTarifsFiges, figerTarifsLot } from "./tarifsFigesService";
import type { TarifsFiges } from "./tarifsFiges";
import FicheClotureImpression from "./FicheClotureImpression";
import { creerFicheCloture, type ConsoFiche, type ReferenceFiche } from "./ficheCloture";
import { ActionButton, ActionIcon, ActionLink } from "../components/ActionButton";
import StatutCharge from "./StatutCharge";
import FinaliserLotModal from "./FinaliserLotModal";
import { enregistrerFinalisationLot } from "./finalisationLotService";
import type { SaisieFinalisation, VerificationFinalisation } from "./finalisationLot";
import ChargeValider from "./ChargeValider";
import { categoriesChargesProposees, calculerChargesLivraisons, lireTarifsCharges, tarifsChargesParDefaut, type CategorieAutomatique } from "./tarifsCharges";
import toast from "react-hot-toast";
import { supabase } from "../supabaseClient";
import { formatMontant, formatNombre, formatPoids } from "../outils/formatNombre";
import { calculerChargesLot } from "./chargesLot";
import { chargerPages } from "./chargerPages";
import { calculerCoutAliment } from "./coutAliment";
import {
  chargerLotsAvecMouvements,
  type LivraisonVolaille,
  type MortaliteVolaille,
} from "./volaillesData";

type LotAnalyse = LotAvecEspece & {
  id: string;
  is_active: boolean;
  nom: string;
  quantite: number;
  date_arrivee: string;
  batiment: string;
  age: number;
  nb_morts: number;
  sujets_restants: number;
  resultat_brut: number | null;
  resultat_net: number | null;
  autoconsommation: number;
  quantite_retenue: number | null;
  total_poids_livre: number;
  livraisons: LivraisonVolaille[];
  mortalites: MortaliteVolaille[];
};

type Charge = { id?: string | number; type_charge: string; montant: number };

const chargeLabels: Record<string, string> = {
  aliment: "Aliment",
  achat_poussins: "Achat poussins",
  ramassage: "Ramassage",
  livraison: "Livraison",
};
const chargeColors: Record<string, string> = {
  aliment: "var(--ferme-action)",
  achat_poussins: "var(--ferme-attente)",
  ramassage: "var(--ferme-stock)",
  livraison: "var(--ferme-planning)",
};
const chargeColor = (type: string, index: number) =>
  chargeColors[type] ?? `hsl(${(index * 137.5 + 325) % 360} 45% 45%)`;

export default function AnalyseLot() {
  const { lotId } = useParams();
  const navigate = useNavigate();
  const [lot, setLot] = useState<LotAnalyse | null>(null);
  const [lotsDisponibles, setLotsDisponibles] = useState<LotAnalyse[]>([]);
  const [charges, setCharges] = useState<Charge[]>([]);
  const [coutAliment, setCoutAliment] = useState<number | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [tarifs, setTarifs] = useState(tarifsChargesParDefaut);
  const [tarifsFiges, setTarifsFiges] = useState<TarifsFiges | null>(null);
  const [consoFiche, setConsoFiche] = useState<ConsoFiche[]>([]);
  const [referencesFiche, setReferencesFiche] = useState<ReferenceFiche[]>([]);
  const [exporting, setExporting] = useState(false);
  const [reload, setReload] = useState(0);
  const [seuilMortalite,setSeuilMortalite] = useState<number|null>(null);
  const [saving, setSaving] = useState(false);
  const [formulaire, setFormulaire] = useState<VerificationFinalisation | null>(null);
  const [erreurSaisie, setErreurSaisie] = useState("");
  const saveLock = useRef(false);

  useEffect(() => {
    let active = true;
    const charger = async () => {
      setLoading(true);
      setErreur(null);
      if (!lotId) {
        setLoading(false);
        return;
      }
      try {
        const [lots, chargesResult, consommationsResult, referencesResult, tarifsResult, snapshots] = await Promise.all([
          chargerLotsAvecMouvements(false),
          chargerPages((debut, fin) => supabase.from("charges").select("id, type_charge, montant").eq("lot_id", lotId).order("id").range(debut, fin)),
          chargerPages((debut, fin) => supabase.from("consommations_aliment").select("date, feed_type, quantite_kg").eq("lot_id", lotId).order("id").range(debut, fin)),
          supabase.from("feed_reference").select("feed_type, feed_price_ht").order("age_min_days"),
          supabase.from("app_settings").select("key, value").eq("category", "volailles"),
          chargerTarifsFiges(),
        ]);
        if (tarifsResult.error) throw tarifsResult.error;
        const tarifsCharges = lireTarifsCharges(tarifsResult.data || []);
        if (referencesResult.error) throw referencesResult.error;
        const snapshot = snapshots.get(lotId);
        const cout = calculerCoutAliment(consommationsResult, snapshot?.references ?? referencesResult.data ?? [], snapshot?.tvaAliment);
        if (!active) return;
        const lotsArchives = lots as LotAnalyse[];
        const seuil = tarifsResult.data?.find(row=>row.key==="mortality_alert_threshold")?.value;
        setSeuilMortalite(seuil!=null && String(seuil).trim() && Number.isFinite(Number(seuil)) ? Number(seuil) : null);
        setLotsDisponibles(lotsArchives);
        setLot(lotsArchives.find((item) => item.id === lotId) || null);
        setCharges(chargesResult.map((charge) => ({ ...charge, montant: Number(charge.montant) || 0 })));
        setCoutAliment(cout);
        setTarifs(snapshot?.tarifs ?? tarifsCharges);
        setTarifsFiges(snapshot ?? null);
        setConsoFiche(consommationsResult.map(row=>({date:row.date || "",feed_type:row.feed_type,quantite_kg:Number(row.quantite_kg)})));
        setReferencesFiche((snapshot?.references ?? referencesResult.data ?? []).map(row=>({feed_type:row.feed_type,feed_price_ht:row.feed_price_ht==null ? null : Number(row.feed_price_ht)})));
      } catch (error) {
        if (!active) return;
        console.error("Erreur chargement analyse lot :", error);
        setErreur(error instanceof Error ? error.message : "L’analyse du lot n’a pas pu être chargée. Veuillez réessayer.");
        toast.error("L'analyse du lot n'a pas pu être chargée.");
      }
      if (active) setLoading(false);
    };
    charger();
    return () => { active = false; };
  }, [lotId, reload]);

  const donnees = useMemo(() => {
    if (!lot) return null;
    const quantiteLivree = lot.livraisons.reduce((total, livraison) => total + Number(livraison.quantite || 0), 0);
    const totalPoids = Number(lot.total_poids_livre) || 0;
    const poidsMoyen = quantiteLivree > 0 ? totalPoids / quantiteLivree : 0;
    const tauxMortalite = lot.quantite > 0 ? (Number(lot.nb_morts || 0) / lot.quantite) * 100 : 0;
    const aValider = categoriesChargesProposees(charges, lot.livraisons);
    const propositions = calculerChargesLivraisons(lot.livraisons, tarifs);
    const chargesAnalyse = calculerChargesLot(charges, lot.livraisons, coutAliment, tarifs);
    const totalCharges = chargesAnalyse.reduce((total, charge) => total + charge.montant, 0);
    const chiffreAffaires = Number(lot.resultat_brut) || 0;
    const resultat = chiffreAffaires - totalCharges;
    const tauxMarge = chiffreAffaires > 0 ? (resultat / chiffreAffaires) * 100 : 0;
    const repartition = Object.entries(chargesAnalyse.reduce<Record<string, number>>((totaux, charge) => {
      totaux[charge.type_charge] = (totaux[charge.type_charge] || 0) + charge.montant;
      return totaux;
    }, {})).map(([type, montant]) => ({ type, label: type === "aliment" && coutAliment !== null ? "Aliment consommé (TTC)" : chargeLabels[type] || "Divers", montant })).sort((a, b) => b.montant - a.montant);
    const segments = repartition.reduce((acc, charge, index) => {
      const debut = acc.fin;
      const fin = index === repartition.length - 1 || totalCharges <= 0 ? 360 : debut + (charge.montant / totalCharges) * 360;
      acc.segments.push(`${chargeColor(charge.type,index)} ${debut}deg ${fin}deg`);
      acc.fin = fin;
      return acc;
    }, { segments: [] as string[], fin: 0 }).segments;
    const fiche = creerFicheCloture(lot, chargesAnalyse, { aValider, alimentCalcule:coutAliment!==null,
      consommations:consoFiche, tarifs, references:referencesFiche, tvaAliment:tarifsFiges?.tvaAliment ?? .021, gel:tarifsFiges });
    return { fiche, aValider, propositions, quantiteLivree, totalPoids, poidsMoyen, tauxMortalite, totalCharges, chiffreAffaires, resultat, tauxMarge, repartition, segments };
  }, [lot, charges, coutAliment, tarifs, tarifsFiges, consoFiche, referencesFiche]);

  const enregistrerCharge = async (type: CategorieAutomatique, montant: number, id?: string | number) => {
    if (!lot || saveLock.current || !Number.isFinite(montant) || montant < 0) return false;
    saveLock.current = true;
    setSaving(true);
    try {
      const query = id != null
        ? supabase.from("charges").update({ montant }).eq("id", id).eq("lot_id", lot.id)
        : supabase.from("charges").insert({ lot_id: lot.id, lot_nom: lot.nom, type_charge: type, montant, date: new Date().toLocaleDateString("en-CA") });
      const { data, error } = await query.select("id, type_charge, montant").single();
      if (error) throw error;
      setCharges((current) => [...current.filter((charge) => charge.id !== data.id), { ...data, montant: Number(data.montant) }]);
      toast.success("Charge enregistrée.");
      return true;
    } catch (error) {
      console.error("Erreur enregistrement charge :", error);
      toast.error("La charge n’a pas pu être enregistrée. Veuillez réessayer.");
      return false;
    } finally {
      saveLock.current = false;
      setSaving(false);
    }
  };

  const figer = async () => {
    if (!lotId || saveLock.current) return;
    saveLock.current = true;
    setSaving(true);
    try {
      await figerTarifsLot(lotId, "historique");
      setReload(value => value + 1);
      toast.success("Tarifs actuels figés pour ce lot.");
    } catch (error) {
      console.error("Erreur gel des tarifs :", error);
      toast.error("Les tarifs n’ont pas pu être figés. Aucun changement de tarif n’a été appliqué au lot.");
    } finally { saveLock.current = false; setSaving(false); }
  };

  const ouvrirAction = (tache: VerificationFinalisation) => {
    if (saving) return;
    setErreurSaisie('');
    if (tache.action === 'tarifs') { document.getElementById('tarifs-du-lot')?.scrollIntoView({ block: 'start' }); document.querySelector<HTMLButtonElement>('#tarifs-du-lot button')?.focus({preventScroll:true}); }
    else if (tache.action === 'validation') { document.getElementById(`validation-${tache.categorie}`)?.scrollIntoView({block:'start'}); document.querySelector<HTMLButtonElement>(`#validation-${tache.categorie} button`)?.focus({preventScroll:true}); }
    else setFormulaire(tache);
  };
  const sauvegarderFinalisation = async (saisie: SaisieFinalisation) => {
    if (!lot || !formulaire || saveLock.current) return;
    saveLock.current = true; setSaving(true); setErreurSaisie('');
    try {
      if (await enregistrerFinalisationLot(lot.id, formulaire, saisie)) {
        setFormulaire(null); setReload(v=>v+1); toast.success('Donnée enregistrée. Les vérifications du lot sont actualisées.', { id: `finalisation-${lot.id}` });
      }
    } catch (error) { setErreurSaisie(error instanceof Error ? error.message : 'Enregistrement impossible. Réessayez.'); }
    finally { saveLock.current = false; setSaving(false); }
  };

  const exporterExcel = async () => {
    if (!donnees || exporting) return;
    setExporting(true);
    try { const { exporterFicheExcel } = await import("../outils/exportFicheCloture"); exporterFicheExcel(donnees.fiche); }
    catch (error) { console.error("Erreur export fiche :", error); toast.error("Le fichier Excel n’a pas pu être créé."); }
    finally { setExporting(false); }
  };

  if (loading) return <div className="history-loading">Chargement de l’analyse...</div>;
  if (erreur) return <div className="history-page"><p className="history-empty" role="alert">{erreur}</p><ActionLink icon="back" label="Retour à l’historique SICA" to="/volailles/sica/historique" /></div>;
  if (!lot || !donnees) return <div className="history-page"><div className="history-empty">Lot introuvable.</div></div>;

  const completed = donnees.fiche.verifications.filter((v) => v.fait);
  const pending = donnees.fiche.raisons.length > 0;
  const estimated = donnees.aValider.length > 0;
  const marginLabel = estimated ? "Marge nette estimée" : "Marge nette";
  const sign = donnees.resultat > 0 ? "green" : donnees.resultat < 0 ? "red" : "neutral";
  const highMortality = seuilMortalite !== null && donnees.tauxMortalite > seuilMortalite;

  return (
    <div className="lot-analysis-page la">
      <div className="lot-analysis-breadcrumb">
        <Link to="/volailles/sica/historique">Historique SICA</Link>
        <PageIcon name="chevron" />
        <span>{lot.nom}</span>
        <PageIcon name="chevron" />
        <strong>Analyse complète</strong>
      </div>
      <PageHeader
        icon="analyse"
        title={
          <>
            Analyse du lot {lot.nom}{" "}
            <span className="page-status">{lot.is_active ? "En cours" : "Terminé"}</span>
          </>
        }
        subtitle={
          <>
            {libelleSica(lot)} · Bâtiment {lot.batiment} · Arrivé le {formatDate(lot.date_arrivee)} · {lot.age || 0} jours
            d’élevage
          </>
        }
      >
        <ActionButton icon="print" label="PDF / Imprimer" disabled={saving} onClick={() => window.print()} />
        <ActionButton
          icon="download"
          label={exporting ? "Création…" : "Excel"}
          disabled={saving || exporting}
          onClick={exporterExcel}
        />
        <ActionLink icon="back" label="Retour à l’historique SICA" to="/volailles/sica/historique" />
      </PageHeader>
      <label className="lot-analysis-selector">
        Lot analysé
        <select
          disabled={saving || !!formulaire}
          value={lot.id}
          onChange={(event) => navigate(`/volailles/sica/historique/${event.target.value}/analyse`)}
        >
          {lotsDisponibles.map((item) => (
            <option key={item.id} value={item.id}>
              Lot {item.nom} · {libelleSica(item)} · {item.batiment}
            </option>
          ))}
        </select>
      </label>

      <section className="la-metrics" aria-label="Indicateurs principaux">
        <HistoryMetric
          tone={sign}
          icon={<ActionIcon name="money" />}
          label={estimated ? "Résultat net estimé" : "Résultat net"}
          value={formatMontant(donnees.resultat)}
          note={`Taux de marge · ${formatNombre(donnees.tauxMarge, 1)} %`}
        />
        <HistoryMetric
          tone="blue"
          icon={<PageIcon name="volaille" />}
          label="Sujets livrés"
          value={formatNombre(donnees.quantiteLivree)}
          note={`Sur ${formatNombre(lot.quantite)} sujets arrivés`}
        />
        <HistoryMetric
          tone="purple"
          icon={<WeightIcon />}
          label="Poids total livré"
          value={formatPoids(donnees.totalPoids)}
          note={`Poids moyen · ${formatPoids(donnees.poidsMoyen).replace(" ", " ")}`}
        />
        <HistoryMetric
          tone="red"
          icon={<PageIcon name="mortalite" />}
          label="Taux de mortalité"
          value={`${formatNombre(donnees.tauxMortalite, 1)} %`}
          note={`${formatNombre(lot.nb_morts || 0)} sujets perdus`}
        />
      </section>
      <section
        className="la-box la-check"
        aria-labelledby="finaliser-titre"
        data-tone={pending ? "amber" : "green"}
      >
        <div className="la-check-head">
          <span className="la-icon">
            <PageIcon name="taches" />
          </span>
          <h2 id="finaliser-titre">Finalisation du lot</h2>
          <div className="la-progress">
            <span>
              {completed.length} / {donnees.fiche.verifications.length} vérifications terminées
            </span>
            <progress
              aria-label="Vérifications terminées"
              value={completed.length}
              max={donnees.fiche.verifications.length}
            />
          </div>
          <strong role="status">{pending ? "À compléter" : "Prêt à clôturer"}</strong>
        </div>
        {pending ? (
          <>
            <p>Les exports restent provisoires tant que des vérifications manquent.</p>
            <ul className="lot-finalisation-tasks">
              {donnees.fiche.verifications
                .filter((v) => !v.fait)
                .map((tache) => (
                  <li key={tache.id}>
                    <span>{tache.raison}</span>
                    <button type="button" disabled={saving} onClick={() => ouvrirAction(tache)}>
                      {tache.action === "validation"
                        ? "Valider le calcul"
                        : tache.action === "tarifs"
                          ? "Figer les tarifs"
                          : tache.action === "effectifs"
                            ? "Vérifier les effectifs"
                            : "Renseigner"}{" "}
                      <PageIcon name="chevron" />
                    </button>
                  </li>
                ))}
            </ul>
          </>
        ) : (
          <p>
            Les charges, les recettes et les effectifs sont renseignés. La fiche complète est prête à être
            exportée.
          </p>
        )}
        <div className="la-help">
          <details key={lot.id}>
            <summary>
              <PageIcon name="chevron" />
              Voir les points vérifiés
            </summary>
            <ul>
              {completed.map((v) => (
                <li key={v.id}>
                  <PageIcon name="valide" />
                  {v.libelle}
                </li>
              ))}
            </ul>
          </details>
          <details>
            <summary>
              <PageIcon name="chevron" />
              Comment exporter la fiche ?
            </summary>
            <p>
              Le bouton PDF ouvre la fenêtre d’impression. Choisissez « Enregistrer au format PDF ». Les
              exports restent provisoires tant que des vérifications manquent.
            </p>
          </details>
        </div>
      </section>
      <FicheClotureImpression fiche={donnees.fiche} />
      <section id="tarifs-du-lot" className="la-tariffs">
        {tarifsFiges ? (
          <>
            <ActionIcon name="lock" />
            <p>
              Tarifs figés le{" "}
              {new Date(tarifsFiges.date).toLocaleDateString("fr-FR", { timeZone: "America/Martinique" })}
              {tarifsFiges.origine === "historique"
                ? " à partir des prix disponibles lors du gel"
                : " lors de l’archivage"}
              . Les changements de tarifs généraux ne modifient plus ce lot.
            </p>
          </>
        ) : (
          <>
            <PageIcon name="historique" />
            <p>
              Les tarifs de ce lot ancien ne sont pas encore figés. Le gel conservera les prix actuels sans
              reconstituer les prix d’origine.
            </p>
            <button type="button" disabled={saving} onClick={figer}>
              Figer les tarifs actuels
            </button>
          </>
        )}
      </section>
      <section className="la-box la-economy">
        <header>
          <h2>Bilan économique</h2>
          <dl>
            <div>
              <dt>Total produits</dt>
              <dd>{formatMontant(donnees.chiffreAffaires)}</dd>
            </div>
            <div>
              <dt>Total charges{estimated ? " estimées" : ""}</dt>
              <dd>{formatMontant(donnees.totalCharges)}</dd>
            </div>
            <div>
              <dt>{marginLabel}</dt>
              <dd data-sign={sign}>{formatMontant(donnees.resultat)}</dd>
            </div>
          </dl>
        </header>
        <div className="la-grid">
          <article id="detail-economique">
            <h3>Détail économique</h3>
            {estimated && (
              <p className="la-note">
                Les totaux incluent les charges proposées. Validez-les avec la coche ou corrigez le montant
                TTC avec le crayon.
              </p>
            )}
            <table aria-label="Détail économique">
              <tbody>
                <tr>
                  <th scope="row">Vente des volailles</th>
                  <td>{formatMontant(donnees.chiffreAffaires)}</td>
                </tr>
                <tr className="la-total">
                  <th scope="row">Total produits</th>
                  <td>{formatMontant(donnees.chiffreAffaires)}</td>
                </tr>
                {donnees.repartition
                  .filter((c) => c.type !== "ramassage" && c.type !== "livraison")
                  .map((c) => (
                    <tr key={c.type}>
                      <th scope="row">{c.label}</th>
                      <td>{formatMontant(c.montant)}</td>
                    </tr>
                  ))}
                {(["ramassage", "livraison"] as const).map((type) => {
                  const enregistrees = charges.filter((charge) => charge.type_charge === type);
                  const detail =
                    type === "ramassage"
                      ? `${formatNombre(donnees.quantiteLivree)} sujets × ${formatNombre(Number(tarifs.poultry_collection_price_ht), 4)} € HT + TVA ${formatNombre(Number(tarifs.poultry_collection_vat), 1)} %`
                      : `${lot.livraisons.length} livraison(s) × ${formatMontant(Number(tarifs.poultry_transport_price_ht))} HT + TVA ${formatNombre(Number(tarifs.poultry_transport_vat), 1)} %`;
                  if (!enregistrees.length && !lot.livraisons.length) return null;
                  return (
                    <tr key={type} id={`validation-${type}`} className="lot-finalisation-validation">
                      <td colSpan={2}>
                        {enregistrees.length ? (
                          enregistrees.map((charge) => (
                            <ChargeValider
                              key={`${lot.id}-${charge.id}`}
                              label={chargeLabels[type]}
                              montant={charge.montant}
                              enregistree
                              detail={detail}
                              disabled={saving}
                              onSave={(montant) => enregistrerCharge(type, montant, charge.id)}
                            />
                          ))
                        ) : lot.livraisons.length > 0 ? (
                          <ChargeValider
                            key={`${lot.id}-${type}`}
                            label={chargeLabels[type]}
                            montant={donnees.propositions[type]}
                            enregistree={false}
                            detail={detail}
                            disabled={saving}
                            onSave={(montant) => enregistrerCharge(type, montant)}
                          />
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
                <tr className="la-total">
                  <th scope="row">Total charges{estimated ? " estimées" : ""}</th>
                  <td>{formatMontant(donnees.totalCharges)}</td>
                </tr>
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">{marginLabel}</th>
                  <td data-sign={sign}>{formatMontant(donnees.resultat)}</td>
                </tr>
                <tr>
                  <th scope="row">Taux de marge</th>
                  <td data-sign={sign}>{formatNombre(donnees.tauxMarge, 1)} %</td>
                </tr>
              </tfoot>
            </table>
          </article>
          <article className="la-breakdown">
            <h3>Répartition des charges</h3>
            {estimated && (
              <p className="la-note">
                <StatutCharge statut="estime" /> {donnees.aValider.length} charge(s) à valider dans le détail
                économique.
              </p>
            )}
            {donnees.totalCharges > 0 ? (
              <>
                <div
                  className="la-ring"
                  style={{ background: `conic-gradient(${donnees.segments.join(", ")})` }}
                >
                  <span>
                    Total charges<strong>{formatMontant(donnees.totalCharges)}</strong>
                  </span>
                </div>
                <ul>
                  {donnees.repartition.map((charge, index) => (
                    <li key={charge.type}>
                      <i style={{ background: chargeColor(charge.type, index) }} />
                      <span>
                        {charge.label}
                        {donnees.aValider.some((type) => type === charge.type) && (
                          <StatutCharge statut="estime" />
                        )}
                      </span>
                      <b>{formatMontant(charge.montant)}</b>
                      <span>{((charge.montant / donnees.totalCharges) * 100).toFixed(0)} %</span>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="la-note">Aucune charge enregistrée.</p>
            )}
            {coutAliment !== null && (
              <p className="la-note">
                Montant TTC, TVA de {formatNombre((tarifsFiges?.tvaAliment ?? 0.021) * 100, 2)} % incluse.
              </p>
            )}
          </article>
        </div>
      </section>
      <div className="la-grid la-production">
        <section className="la-box la-performance">
          <h2>Performances de production</h2>
          <dl>
            <div>
              <dt>Âge à la livraison</dt>
              <dd>{lot.age || 0} jours</dd>
            </div>
            <div>
              <dt>Poids moyen à la livraison</dt>
              <dd>{formatPoids(donnees.poidsMoyen)}</dd>
            </div>
            <div>
              <dt>Taux de mortalité</dt>
              <dd data-sign="red">{formatNombre(donnees.tauxMortalite, 1)} %</dd>
            </div>
            <div>
              <dt>Quantité retenue</dt>
              <dd>{formatNombre(lot.quantite_retenue || 0)}</dd>
            </div>
            <div>
              <dt>Autoconsommation</dt>
              <dd>{formatNombre(lot.autoconsommation || 0)}</dd>
            </div>
            <div>
              <dt>Sujets restants</dt>
              <dd>{formatNombre(lot.sujets_restants || 0)}</dd>
            </div>
          </dl>
        </section>

        <section className="la-box la-points">
          <h2>Points clés du lot</h2>
          <p data-tone={sign}>
            <PageIcon name={donnees.resultat > 0 ? "valide" : donnees.resultat < 0 ? "alerte" : "releve"} />
            {marginLabel} {donnees.resultat > 0 ? "positive" : donnees.resultat < 0 ? "négative" : "nulle"}.
          </p>
          <p data-tone="blue">
            <WeightIcon />
            Poids moyen final · {formatPoids(donnees.poidsMoyen)}
          </p>
          <p data-tone="purple">
            <PageIcon name="analyse" />
            Part de l’aliment dans les charges ·{" "}
            {donnees.totalCharges > 0
              ? (
                  ((donnees.repartition.find((c) => c.type === "aliment")?.montant || 0) /
                    donnees.totalCharges) *
                  100
                ).toFixed(0)
              : 0}{" "}
            %
          </p>
          <p data-tone={highMortality ? "red" : "neutral"}>
            <PageIcon name={highMortality ? "alerte" : "mortalite"} />
            Mortalité · {formatNombre(donnees.tauxMortalite, 1)} %
            {highMortality && ` · Seuil actuel de ${seuilMortalite} % dépassé`}
          </p>
        </section>
      </div>
      <details className="la-box la-history" data-tone="teal" key={`livraisons-${lot.id}`}>
        <summary>
          <span className="la-icon">
            <PageIcon name="livraison" />
          </span>
          <strong>Historique des livraisons</strong>
          <span>
            {lot.livraisons.length} livraison{lot.livraisons.length > 1 ? "s" : ""} ·{" "}
            {formatNombre(donnees.quantiteLivree)} sujets
          </span>
          <PageIcon name="chevron" />
        </summary>
        <div className="la-scroll">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Quantité</th>
                <th>Poids total</th>
                <th>Poids moyen</th>
              </tr>
            </thead>
            <tbody>
              {lot.livraisons.map((livraison) => (
                <tr key={livraison.id}>
                  <td>{formatDate(livraison.date)}</td>
                  <td>{livraison.quantite}</td>
                  <td>{livraison.poids.toFixed(2)} kg</td>
                  <td>
                    {livraison.quantite > 0 ? (livraison.poids / livraison.quantite).toFixed(2) : "0.00"} kg
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>Total</td>
                <td>{donnees.quantiteLivree}</td>
                <td>{donnees.totalPoids.toFixed(2)} kg</td>
                <td>{formatPoids(donnees.poidsMoyen)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </details>
      <details className="la-box la-history" data-tone="red" key={`mortalites-${lot.id}`}>
        <summary>
          <span className="la-icon">
            <PageIcon name="mortalite" />
          </span>
          <strong>Historique des mortalités</strong>
          <span>
            {lot.mortalites.length} saisie{lot.mortalites.length > 1 ? "s" : ""} ·{" "}
            {formatNombre(lot.nb_morts || 0)} sujets perdus
          </span>
          <PageIcon name="chevron" />
        </summary>
        <div className="la-scroll">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Nombre</th>
              </tr>
            </thead>
            <tbody>
              {lot.mortalites.map((mortalite) => (
                <tr key={mortalite.id}>
                  <td>{formatDate(mortalite.date)}</td>
                  <td>{mortalite.nombre}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>Total</td>
                <td>{lot.nb_morts || 0}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </details>

      {formulaire && (
        <FinaliserLotModal
          key={`${lot.id}-${formulaire.id}`}
          lot={lot}
          tache={formulaire}
          saving={saving}
          erreur={erreurSaisie}
          onClose={() => {
            if (!saving) setFormulaire(null);
          }}
          onSave={sauvegarderFinalisation}
          onAction={ouvrirAction}
        />
      )}
    </div>
  );
}

function WeightIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="3" width="18" height="18" rx="4" />
      <path d="M7 9a7 7 0 0 1 10 0M12 13l3-4" />
    </svg>
  );
}

function HistoryMetric({
  tone,
  icon,
  label,
  value,
  note,
}: {
  tone: string;
  icon: React.ReactNode;
  label: string;
  value: string;
  note: string;
}) {
  return (
    <article className="la-box" data-tone={tone}>
      <span className="la-icon">{icon}</span>
      <div>
        <small>{label}</small>
        <strong>{value}</strong>
        <span>{note}</span>
      </div>
    </article>
  );
}

function formatDate(date: string) {
  if (!date) return "—";
  return new Date(`${date}T00:00:00`).toLocaleDateString("fr-FR");
}
