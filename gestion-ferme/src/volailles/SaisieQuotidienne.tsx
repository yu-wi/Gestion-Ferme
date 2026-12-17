import './SaisieQuotidienne.css';
import chickenLogo from '../assets/chicken.svg';
import IconeEau from '../aquaponie/IconeEau';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { supabase } from '../supabaseClient';
import { chargerPages } from './chargerPages';
import { chargerLotsAvecMouvements } from './volaillesData';
import ModifierSaisieQuotidienne, { type EditionQuotidienne } from './ModifierSaisieQuotidienne';
import {
  cleAliment,
  preparerSaisie,
  repartirLotsQuotidiens,
  suggererAliment,
  suggererConsommations,
  projeterStockQuotidien,
} from './saisieQuotidienne';
import type { LotQuotidien, SaisieQuotidienne, ReferenceQuotidienne } from './saisieQuotidienne';

const aujourdHui = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Martinique' }).format(new Date());
type Stock = { feed_type: string; stock_kg: number };
type Consommation = {
  id: string;
  lot_id: string | null;
  direct_sale_lot_id: string | null;
  date: string;
  feed_type: string;
  quantite_kg: number;
};
type Mortalite = { id: string; lot_id: string; date: string; nombre?: number; quantity?: number };
type Donnees = {
  references: ReferenceQuotidienne[] | null;
  lots: LotQuotidien[];
  stocks: Stock[];
  consommations: Consommation[];
  mortalites: Mortalite[];
  directMortalites: Mortalite[];
};
async function charger(): Promise<Donnees> {
  const [sica, directe, stock, consommations, mortalites, directMortalites, references] = await Promise.all([
    chargerLotsAvecMouvements(true),
    chargerPages((a, b) =>
      supabase
        .from('direct_sale_lots')
        .select('id,name,arrival_date,remaining_quantity')
        .neq('status', 'termine')
        .order('id')
        .range(a, b),
    ),
    supabase.rpc('calculer_stock_aliment'),
    chargerPages((a, b) =>
      supabase
        .from('consommations_aliment')
        .select('lot_id,direct_sale_lot_id,date,feed_type,quantite_kg,id')
        .order('id')
        .range(a, b),
    ),
    chargerPages((a, b) =>
      supabase.from('mortalites_volailles').select('lot_id,date,nombre,id').order('id').range(a, b),
    ),
    chargerPages((a, b) =>
      supabase.from('direct_sale_mortalities').select('lot_id,date,quantity,id').order('id').range(a, b),
    ),
    chargerPages((a, b) =>
      supabase
        .from('feed_reference')
        .select('id,feed_type,age_min_days,age_max_days,daily_consumption_g')
        .order('id')
        .range(a, b),
    ).catch(() => null),
  ]);
  if (stock.error) throw stock.error;
  return {
    lots: [
      ...sica.map((lot) => ({
        id: lot.id,
        nom: String(lot.nom),
        arrivee: String(lot.date_arrivee),
        restants: lot.sujets_restants,
        source: 'sica' as const,
      })),
      ...directe.map((lot) => ({
        id: lot.id,
        nom: lot.name,
        arrivee: lot.arrival_date,
        restants: Number(lot.remaining_quantity),
        source: 'vente_directe' as const,
      })),
    ]
      .filter((lot) => lot.restants >= 0)
      .sort((a, b) => a.nom.localeCompare(b.nom, 'fr', { numeric: true })),
    stocks: stock.data || [],
    consommations,
    mortalites,
    directMortalites,
    references:
      references?.map((r) => ({
        feed_type: r.feed_type,
        age_min_days: Number(r.age_min_days),
        age_max_days: Number(r.age_max_days),
        daily_consumption_g: r.daily_consumption_g == null ? undefined : Number(r.daily_consumption_g),
      })) ?? null,
  };
}
const cleLot = (lot: LotQuotidien) => lot.source + ':' + lot.id;
const categorie = (lot: LotQuotidien) => (lot.source === 'sica' ? 'SICA Madras' : 'Vente directe');
const nombre = (n: number) => n.toLocaleString('fr-FR');
const sacs = (n: number) => nombre(n) + (n > 1 || n < -1 ? ' sacs' : ' sac');
const brouillon = (ligne?: SaisieQuotidienne) =>
  Boolean(ligne && (ligne.sacs || ligne.morts || ligne.secondAliment || ligne.secondSacs));

function IconeMortalite() {
  return (
    <svg
      className="sq-mort-icon"
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 12h5l3-8 3 16 3-8h4" />
    </svg>
  );
}

export default function SaisieQuotidienne() {
  const [filtre, setFiltre] = useState<'tous' | 'attente' | 'saisis'>('tous');
  const [selection, setSelection] = useState('');
  const [ficheMobile, setFicheMobile] = useState(false);
  const stock = useRef<HTMLDialogElement>(null);
  const liste = useRef<HTMLDivElement>(null);
  const fiche = useRef<HTMLElement>(null);
  const [triInverse, setTriInverse] = useState(false);
  const [date, setDate] = useState(aujourdHui);
  const [donnees, setDonnees] = useState<Donnees | null>(null);
  const [lignes, setLignes] = useState<Record<string, SaisieQuotidienne>>({});
  const [chargement, setChargement] = useState(true);
  const [edition, setEdition] = useState<EditionQuotidienne | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [correction, setCorrection] = useState(false);
  const [succes, setSucces] = useState('');
  const verrou = useRef(false);
  const tentative = useRef<{ id: string; date: string; lignes: ReturnType<typeof preparerSaisie> } | null>(null);
  const chargerInitial = useCallback(async () => {
    setChargement(true);
    setMessage('');
    try {
      setDonnees(await charger());
    } catch {
      setMessage('Impossible de charger les lots et les stocks. Réessayez.');
    } finally {
      setChargement(false);
    }
  }, []);
  useEffect(() => {
    void chargerInitial();
  }, [chargerInitial]);
  const suggestionPourLot = (lot: LotQuotidien) => suggererAliment(lot.arrivee, date, donnees?.references || []);
  const alimentPourLot = (lot: LotQuotidien) => {
    const saisi = lignes[`${lot.source}:${lot.id}`]?.aliment;
    if (saisi !== undefined) return saisi;
    const suggestion = suggestionPourLot(lot);
    return suggestion
      ? donnees?.stocks.find((s) => cleAliment(s.feed_type) === cleAliment(suggestion.aliment))?.feed_type ||
          suggestion.aliment
      : '';
  };
  const modifier = (
    lot: LotQuotidien,
    champ: 'aliment' | 'sacs' | 'morts' | 'secondAliment' | 'secondSacs',
    valeur: string,
  ) => {
    const cle = `${lot.source}:${lot.id}`;
    setLignes((ancien) => ({
      ...ancien,
      [cle]: {
        ...(ancien[cle] || {
          lot_id: lot.id,
          source: lot.source,
          aliment: alimentPourLot(lot),
          sacs: '',
          morts: '',
        }),
        [champ]: valeur,
      },
    }));
    setMessage('');
    setSucces('');
  };
  const enregistrer = async () => {
    if (verrou.current || !donnees) return;
    verrou.current = true;
    setSaving(true);
    setMessage('');
    setSucces('');
    try {
      // Relecture des stocks et effectifs ; le serveur les verifie encore dans la transaction.
      if (!tentative.current) {
        const actualisees = await charger();
        setDonnees(actualisees);
        const payload = preparerSaisie(
          date,
          aujourdHui(),
          Object.values(lignes),
          actualisees.lots,
          actualisees.stocks,
        );
        const doublon = payload.find(
          (ligne) =>
            (ligne.quantite_kg > 0 &&
              actualisees.consommations.some(
                (c) =>
                  c.date === date &&
                  (ligne.source === 'sica' ? c.lot_id === ligne.lot_id : c.direct_sale_lot_id === ligne.lot_id),
              )) ||
            (ligne.morts > 0 &&
              (ligne.source === 'sica' ? actualisees.mortalites : actualisees.directMortalites).some(
                (m) => m.date === date && m.lot_id === ligne.lot_id,
              )),
        );
        if (doublon) {
          setFiltre('tous');
          setSelection(doublon.source + ':' + doublon.lot_id);
          setFicheMobile(true);
          throw new Error('Vérifiez les données déjà enregistrées avant de reprendre.');
        }
        tentative.current = { id: crypto.randomUUID(), date, lignes: payload };
      }
      // Rejouer exactement la requete envoyee si sa reponse s'est perdue.
      const envoi = tentative.current;
      const { error } = await supabase.rpc(
        envoi.lignes.some((l) => (l.second_quantite_kg || 0) > 0)
          ? 'enregistrer_saisie_quotidienne_v2'
          : 'enregistrer_saisie_quotidienne',
        { p_id: envoi.id, p_date: envoi.date, p_lignes: envoi.lignes },
      );
      if (error) {
        if (error.code) tentative.current = null;
        if (error.code === 'PGRST202' || error.code === '42883')
          throw new Error(
            'La saisie groupée à deux aliments doit être activée : réexécutez supabase/saisie-quotidienne.sql dans Supabase SQL Editor.',
          );
        throw new Error(error.message || 'Enregistrement impossible. Réessayez avec les mêmes valeurs.');
      }
      setLignes({});
      tentative.current = null;
      setSelection('');
      setFiltre('tous');
      setFicheMobile(false);
      const confirmation = `${envoi.lignes.length} lot(s) enregistré(s). Les consommations et mortalités sont à jour.`;
      setSucces(confirmation);
      toast.success(confirmation, { id: `saisie-quotidienne-${envoi.id}`, duration: 5000 });
      try {
        setDonnees(await charger());
      } catch {
        setMessage('Enregistrement réussi. Actualisez la page pour voir les nouveaux totaux.');
      }
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : 'Connexion interrompue. Réessayez avec les mêmes valeurs.',
      );
    } finally {
      verrou.current = false;
      setSaving(false);
    }
  };
  const { aRenseigner, renseignes } = donnees
    ? repartirLotsQuotidiens(
        donnees.lots,
        date,
        donnees.consommations,
        donnees.mortalites,
        donnees.directMortalites,
      )
    : { aRenseigner: [], renseignes: [] };
  const lots = [...aRenseigner, ...renseignes];
  const totalSacs = Object.values(lignes).reduce(
    (n, l) => n + (Number(l.sacs) || 0) + (Number(l.secondSacs) || 0),
    0,
  );
  const totalMorts = Object.values(lignes).reduce((n, l) => n + (Number(l.morts) || 0), 0);
  const projection = projeterStockQuotidien(donnees?.stocks || [], Object.values(lignes));
  const demandes = projection.aliments.filter((a) => a.demande > 0);
  const manqueStock = demandes.some((a) => a.restant < 0);
  const lotsAffiches = (filtre === 'attente' ? aRenseigner : filtre === 'saisis' ? renseignes : lots)
    .slice()
    .sort((a, b) => (triInverse ? -1 : 1) * a.nom.localeCompare(b.nom, 'fr', { numeric: true }));
  const utiliserSuggestion = (lot: LotQuotidien, s: ReturnType<typeof suggererConsommations>[number]) => {
    if (!donnees) return;
    const cle = `${lot.source}:${lot.id}`;
    const aliment =
      donnees.stocks.find((stock) => cleAliment(stock.feed_type) === cleAliment(s.aliment))?.feed_type ||
      s.aliment;
    setLignes((avant) => ({
      ...avant,
      [cle]: {
        ...(avant[cle] || { lot_id: lot.id, source: lot.source, morts: '' }),
        aliment,
        sacs: String(s.sacs),
      },
    }));
    setMessage('');
    setSucces('');
  };
  const blocage = correction || saving || !!tentative.current;
  const saisis = new Set(renseignes);
  const premier = lotsAffiches.find((l) => !saisis.has(l)) ?? lotsAffiches[0];
  const actif = lotsAffiches.find((l) => cleLot(l) === selection) ?? premier;
  const position = lotsAffiches.indexOf(actif);
  const identifiant = actif ? cleLot(actif) : '';
  useEffect(() => {
    const panneau = liste.current;
    const bouton = panneau?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (panneau && bouton && panneau.clientHeight) {
      const haut = bouton.offsetTop;
      if (haut < panneau.scrollTop || haut + bouton.offsetHeight > panneau.scrollTop + panneau.clientHeight)
        panneau.scrollTop = haut - (panneau.clientHeight - bouton.offsetHeight) / 2;
    }
    fiche.current?.scrollTo(0, 0);
  }, [identifiant, ficheMobile, filtre, triInverse]);

  const choisir = (lot: LotQuotidien) => {
    setSelection(cleLot(lot));
    setFicheMobile(true);
  };
  const changerDate = (valeur: string) => {
    if (
      Object.values(lignes).some(brouillon) &&
      !window.confirm('Changer de date et abandonner les brouillons de cette journée ?')
    )
      return;
    setDate(valeur);
    setLignes({});
    setSelection('');
    setFicheMobile(false);
    setFiltre('tous');
    setSucces('');
    setMessage('');
  };

  const afficherLot = (lot: LotQuotidien) => {
    if (!donnees) return null;
    const cle = `${lot.source}:${lot.id}`;
    const ligne = lignes[cle];
    const consos = donnees.consommations.filter(
      (c) => c.date === date && (lot.source === 'sica' ? c.lot_id === lot.id : c.direct_sale_lot_id === lot.id),
    );
    const morts = (lot.source === 'sica' ? donnees.mortalites : donnees.directMortalites).filter(
      (m) => m.date === date && m.lot_id === lot.id,
    );
    const suggestions = suggererConsommations(lot.arrivee, date, lot.restants, donnees.references || []);
    const alimentChoisi = alimentPourLot(lot);
    const tousTypes = [
      ...donnees.stocks.map((s) => s.feed_type),
      ...(donnees.references || []).map((r) => r.feed_type),
      alimentChoisi,
    ].filter(Boolean);
    const types = tousTypes.filter(
      (type, i, tous) => tous.findIndex((t) => cleAliment(t) === cleAliment(type)) === i,
    );
    const conflitAliment = consos.length > 0 && !!(Number(ligne?.sacs) || Number(ligne?.secondSacs));
    const conflitMorts = morts.length > 0 && !!Number(ligne?.morts);
    const age = Math.round((Date.parse(date) - Date.parse(lot.arrivee)) / 86400000);
    const aliments = consos.length ? consos.map((c) => c.feed_type) : [alimentChoisi, ligne?.secondAliment];
    const previsions = [...new Set(aliments.filter((a): a is string => !!a).map(cleAliment))];
    const champsAliment = (second = false) => (
      <div className="sq-fields">
        <label>
          {second ? 'Deuxième aliment' : 'Aliment'}
          <select
            disabled={!lot.restants}
            value={second ? ligne?.secondAliment : alimentChoisi}
            onChange={(e) => modifier(lot, second ? 'secondAliment' : 'aliment', e.target.value)}
          >
            <option value="">Choisir…</option>
            {types.map((type) => (
              <option key={type} disabled={second && cleAliment(type) === cleAliment(alimentChoisi)}>
                {type}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>
            {second ? 'Quantité 2' : 'Quantité'} <small>(sacs de 25 kg)</small>
          </span>
          <input
            type="number"
            inputMode="numeric"
            min={second ? 1 : 0}
            step="1"
            disabled={!lot.restants}
            placeholder="—"
            value={(second ? ligne?.secondSacs : ligne?.sacs) ?? ''}
            onChange={(e) => modifier(lot, second ? 'secondSacs' : 'sacs', e.target.value)}
          />
        </label>
      </div>
    );
    return (
      <>
        <div className="sq-identity">
          <div>
            <h2>Lot {lot.nom}</h2>
            <small>
              {categorie(lot)} · {nombre(lot.restants)} sujets restants · {age} jours
            </small>
          </div>
          <div className="sq-nav">
            <button className="sq-back" onClick={() => setFicheMobile(false)}>
              ‹ Liste
            </button>
            <button
              aria-label="Lot précédent"
              disabled={position <= 0}
              onClick={() => choisir(lotsAffiches[position - 1])}
            >
              ‹ Lot précédent
            </button>
            <button
              aria-label="Lot suivant"
              disabled={position >= lotsAffiches.length - 1}
              onClick={() => choisir(lotsAffiches[position + 1])}
            >
              Lot suivant ›
            </button>
          </div>
        </div>
        <fieldset key={cle} disabled={blocage}>
          <legend className="sr-only">Saisie du lot {lot.nom}</legend>
          {(conflitAliment || conflitMorts) && (
            <div className="daily-alert">
              Une saisie a déjà été enregistrée pour ce lot. Brouillon en conflit
              {conflitAliment && <strong> · {sacs(Number(ligne.sacs) + Number(ligne.secondSacs || 0))}</strong>}
              {conflitMorts && <strong> · {ligne.morts} mortalité(s)</strong>}
              <button
                onClick={() => {
                  setLignes((avant) => ({
                    ...avant,
                    [cle]: {
                      ...avant[cle],
                      ...(conflitAliment ? { sacs: '', secondAliment: undefined, secondSacs: undefined } : {}),
                      ...(conflitMorts ? { morts: '' } : {}),
                    },
                  }));
                  setMessage('');
                }}
              >
                Écarter les valeurs en conflit
              </button>
            </div>
          )}
          <h3 className="sq-feed-title">
            <IconeEau nom="produit" /> Alimentation
          </h3>
          {consos.length ? (
            <div className="sq-record">
              <span>
                ✓ {consos.map((c) => c.feed_type + ' · ' + sacs(Number(c.quantite_kg) / 25)).join(' / ')}
              </span>
              <button
                aria-label="Modifier l’alimentation"
                onClick={() =>
                  setEdition({
                    lot,
                    type: 'aliment',
                    mouvements: consos.map((c) => ({
                      id: c.id,
                      date: c.date,
                      quantite: Number(c.quantite_kg),
                      aliment: c.feed_type,
                    })),
                  })
                }
              >
                <IconeEau nom="modifier" /> Modifier
              </button>
            </div>
          ) : !lot.restants ? (
            <p>Aucun sujet restant.</p>
          ) : (
            <>
              <div className="sq-feed">
                {champsAliment()}
                <div className="sq-tips">
                  {suggestions.length ? (
                    suggestions.map((s) => (
                      <div className="sq-tip" key={s.aliment}>
                        <div>
                          <small>
                            <IconeEau nom="produit" /> Suggestion
                          </small>
                          <strong>
                            {sacs(s.sacs)} de {s.aliment}
                          </strong>
                        </div>
                        <button
                          disabled={cleAliment(ligne?.secondAliment || '') === cleAliment(s.aliment)}
                          onClick={() => utiliserSuggestion(lot, s)}
                        >
                          Utiliser
                        </button>
                        <small>
                          {s.age} jours · {nombre(s.sujets)} sujets · {nombre(s.ration)} g / sujet / jour
                        </small>
                      </div>
                    ))
                  ) : (
                    <small>Suggestion indisponible pour cet âge. Indiquez la quantité distribuée.</small>
                  )}
                </div>
              </div>
              {ligne?.secondAliment !== undefined ? (
                <div className="sq-second">
                  {champsAliment(true)}
                  <button
                    onClick={() => {
                      setLignes((avant) => ({
                        ...avant,
                        [cle]: { ...avant[cle], secondAliment: undefined, secondSacs: undefined },
                      }));
                      setMessage('');
                    }}
                  >
                    Retirer le deuxième aliment
                  </button>
                </div>
              ) : (
                <button className="sq-add" onClick={() => modifier(lot, 'secondAliment', '')}>
                  ＋ Ajouter un deuxième aliment
                </button>
              )}
            </>
          )}
          <div className="sq-mort">
            <h3>
              <IconeMortalite /> Mortalités du jour
            </h3>
            {morts.length ? (
              <div className="sq-record">
                <span>✓ Déjà enregistrées · {morts.reduce((n, m) => n + Number(m.nombre ?? m.quantity), 0)}</span>
                <button
                  aria-label="Modifier la mortalité"
                  onClick={() =>
                    setEdition({
                      lot,
                      type: 'mortalite',
                      mouvements: morts.map((m) => ({
                        id: m.id,
                        date: m.date,
                        quantite: Number(m.nombre ?? m.quantity),
                      })),
                    })
                  }
                >
                  <IconeEau nom="modifier" /> Modifier
                </button>
              </div>
            ) : (
              <input
                aria-label="Mortalités du jour"
                inputMode="numeric"
                type="number"
                disabled={!lot.restants}
                min="0"
                step="1"
                max={lot.restants}
                placeholder="—"
                value={ligne?.morts ?? ''}
                onChange={(e) => modifier(lot, 'morts', e.target.value)}
              />
            )}
          </div>
          {previsions.length > 0 && (
            <div className="sq-forecast" aria-live="polite">
              ⓘ Après les saisies de tous les lots
              {previsions.map((id) => {
                const bilan = projection.aliments.find((a) => cleAliment(a.aliment) === id);
                return (
                  <strong key={id} className={bilan && bilan.restant < 0 ? 'sq-short' : ''}>
                    {sacs((bilan?.restant ?? 0) / 25)} de {bilan?.aliment ?? id}
                  </strong>
                );
              })}
            </div>
          )}
        </fieldset>
      </>
    );
  };

  const filtres = [
    ['tous', 'Tous', lots.length],
    ['attente', 'À renseigner', aRenseigner.length],
    ['saisis', 'Saisis', renseignes.length],
  ] as const;
  return (
    <div className="daily-page sq">
      <header className="sq-top">
        <div className="sq-title">
          <span className="sq-logo" aria-hidden="true" style={{ maskImage: `url(${chickenLogo})` }} />
          <div>
            <h1>Saisie quotidienne</h1>
            <p>Alimentation et mortalités de vos lots en une seule fois.</p>
          </div>
        </div>
        <input
          type="date"
          aria-label="Date de saisie"
          value={date}
          max={aujourdHui()}
          disabled={blocage || !!edition}
          onChange={(e) => changerDate(e.target.value)}
        />
        <small>ⓘ Sacs entiers de 25 kg · Les champs vides sont ignorés</small>
      </header>
      {message && (
        <div role="alert" className="daily-alert">
          {message} {!donnees && <button onClick={() => void chargerInitial()}>Réessayer</button>}
        </div>
      )}
      {succes && (
        <p role="status" className="daily-success">
          ✓ {succes}
        </p>
      )}
      {chargement ? (
        <p role="status">Chargement des lots et des stocks…</p>
      ) : (
        donnees && (
          <>
            {donnees.references === null && (
              <p className="daily-alert" role="status">
                Références alimentaires indisponibles. Vous pouvez choisir l’aliment et enregistrer les quantités
                normalement.
              </p>
            )}
            <div className="sq-overview">
              <section className="sq-progress sq-box" aria-label="Progression">
                <div
                  className="sq-ring"
                  role="progressbar"
                  aria-label="Lots renseignés"
                  aria-valuemin={0}
                  aria-valuemax={lots.length || 1}
                  aria-valuenow={renseignes.length}
                >
                  <svg viewBox="0 0 48 48" aria-hidden="true">
                    <circle cx="24" cy="24" r="21" />
                    <circle
                      cx="24"
                      cy="24"
                      r="21"
                      pathLength="100"
                      strokeDasharray={`${lots.length ? (renseignes.length / lots.length) * 100 : 0} 100`}
                    />
                  </svg>
                  <b>
                    {renseignes.length}/{lots.length}
                  </b>
                </div>
                <div className="sq-count">
                  <strong>Lots saisis</strong>
                  <small>
                    {renseignes.length} sur {lots.length} lots
                  </small>
                </div>
                <div>
                  <b>✓ {renseignes.length}</b>
                  <small>Déjà saisis</small>
                </div>
                <div>
                  <b>{aRenseigner.length}</b>
                  <small>À renseigner</small>
                </div>
              </section>
              <button className="sq-stock sq-box" onClick={() => stock.current?.showModal()}>
                <IconeEau nom="bassin" />
                <strong>Stock disponible par aliment</strong>
                <span>
                  Voir le stock <IconeEau nom="chevron" />
                </span>
              </button>
              <dialog ref={stock} aria-labelledby="sq-stock-title">
                <div className="sq-line">
                  <h2 id="sq-stock-title">Stock par aliment</h2>
                  <button aria-label="Fermer" onClick={() => stock.current?.close()}>
                    ✕
                  </button>
                </div>
                <p>En sacs de 25 kg, tous lots confondus.</p>
                {projection.aliments.length ? (
                  projection.aliments.map((a) => (
                    <div className="sq-stock-line" key={a.aliment}>
                      <strong>{a.aliment}</strong>
                      <span>{sacs(a.disponible / 25)} disponibles</span>
                      <small>En attente · {sacs(a.demande / 25)}</small>
                      <b className={a.restant < 0 ? 'sq-short' : ''}>Après saisie · {sacs(a.restant / 25)}</b>
                    </div>
                  ))
                ) : (
                  <p>Aucun stock disponible.</p>
                )}
                <Link to="/volailles/alimentation">Gérer le stock →</Link>
              </dialog>
            </div>
            <div className={'sq-work' + (ficheMobile && actif ? ' sq-open' : '')}>
              <section className="sq-list sq-box" aria-label="Lots du jour">
                <div className="sq-line">
                  <h2>
                    <button title="Inverser le tri par numéro" onClick={() => setTriInverse((v) => !v)}>
                      Lots du jour ({lots.length}) {triInverse ? '↓' : '↑'}
                    </button>
                  </h2>
                  <div className="sq-filters" role="group" aria-label="Filtrer les lots">
                    {filtres.map(([id, label, n]) => (
                      <button key={id} aria-pressed={filtre === id} onClick={() => setFiltre(id)}>
                        {label} ({n})
                      </button>
                    ))}
                  </div>
                </div>
                <div className="sq-rows" ref={liste}>
                  {lotsAffiches.map((lot) => {
                    const id = cleLot(lot);
                    const fait = saisis.has(lot);
                    const enCours = brouillon(lignes[id]);
                    return (
                      <button
                        key={id}
                        className={'sq-row' + (fait ? ' sq-done' : '') + (enCours ? ' sq-draft' : '')}
                        aria-pressed={identifiant === id}
                        onClick={() => choisir(lot)}
                      >
                        <span className="sq-mark" aria-hidden="true">
                          {fait ? '✓' : enCours ? '✎' : '○'}
                        </span>
                        <span>
                          <strong>{lot.nom}</strong>
                          <small>
                            {categorie(lot)} · {nombre(lot.restants)} sujets
                          </small>
                        </span>
                        <span className={fait && !enCours ? 'sr-only' : 'sq-badge'}>
                          {enCours ? 'Brouillon' : fait ? 'Saisi' : 'À renseigner'}
                        </span>
                        <IconeEau nom="chevron" />
                      </button>
                    );
                  })}
                  {!lotsAffiches.length && (
                    <p>{lots.length ? 'Aucun lot pour ce filtre.' : 'Aucun lot actif disponible à cette date.'}</p>
                  )}
                </div>
              </section>
              <article className="sq-editor sq-box" ref={fiche} aria-label="Saisie du lot sélectionné">
                {actif ? afficherLot(actif) : <p>Sélectionnez une autre date ou un autre filtre.</p>}
              </article>
            </div>
            <div className="sq-bottom sq-box">
              {manqueStock && (
                <p role="alert" className="sq-short">
                  Stock insuffisant ·{' '}
                  {demandes
                    .filter((a) => a.restant < 0)
                    .map((a) => a.aliment)
                    .join(', ')}
                  . Réduisez les quantités.
                </p>
              )}
              {projection.incomplet && (
                <p role="status">La prévision exclut les quantités invalides ou sans aliment.</p>
              )}
              <div className="sq-totals">
                <strong>Total du jour</strong>
                <span>
                  <IconeEau nom="produit" />
                  {sacs(totalSacs)}
                </span>
                <span>
                  <IconeMortalite />
                  {nombre(totalMorts)} mortalité{totalMorts > 1 ? 's' : ''}
                </span>
                <button
                  onClick={() => void enregistrer()}
                  disabled={saving || correction || !lots.length || (totalSacs <= 0 && totalMorts <= 0)}
                >
                  {saving
                    ? 'Enregistrement…'
                    : tentative.current
                      ? '↻ Réessayer l’enregistrement'
                      : '✓ Enregistrer la journée'}
                </button>
              </div>
            </div>
          </>
        )
      )}
      {edition && donnees && (
        <ModifierSaisieQuotidienne
          edition={edition}
          aliments={donnees.stocks.map((s) => s.feed_type)}
          onClose={() => setEdition(null)}
          onSaved={async () => {
            setEdition(null);
            setCorrection(true);
            setMessage('');
            setSucces('Modification enregistrée.');
            toast.success('Modification enregistrée.', { id: 'correction-quotidienne', duration: 5000 });
            try {
              setDonnees(await charger());
            } catch {
              setMessage('Modification enregistrée. Actualisez la page pour afficher les données à jour.');
            } finally {
              setCorrection(false);
            }
          }}
        />
      )}
    </div>
  );
}
