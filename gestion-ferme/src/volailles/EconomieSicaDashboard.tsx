import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { PageIcon, type PageIconName } from '../components/PageHeader';
import { ActionIcon } from '../components/ActionButton';
import { formatMontant, formatNombre } from '../outils/formatNombre';
import Courbes from '../climat/Courbes';
import {
  minimiser,
  bilan,
  chronologie,
  evolutions,
  grouper,
  indicateurs,
  simuler,
  unite,
  type Bilan,
  type Indice,
  type LotEco,
} from './economieSica';
import { comparerMesures, selectionnerLotsRecents } from './comparaisonLots';
import { afficher, legende, urlLot } from './mesuresEco';
import { TableauEco } from './TableauEco';
import ClimatSica from './ClimatSica';
import './EconomieSica.css';

const cartes: Indice[] = [
  'ca',
  'charges',
  'resultat',
  'taux',
  'margeKg',
  'margeSujet',
  'margeInitial',
  'caMoyen',
];
const icones: PageIconName[] = [
  'vente',
  'stock',
  'analyse',
  'releve',
  'livraison',
  'volaille',
  'lots',
  'calendrier',
];
const libelles: Record<string, string> = {
  aliment: 'Alimentation',
  achat_poussins: 'Achat de poussins',
  ramassage: 'Ramassage',
  livraison: 'Livraison',
  divers: 'Divers',
};
const signe = (n: number | null) => (n === null || n === 0 ? 'grey' : n > 0 ? 'green' : 'red');
type Props = { lots: LotEco[] };
function Repartition({
  lignes,
}: {
  lignes: { label: string; v: number | null; color: string; url?: string; note?: string }[];
}) {
  const max = Math.max(0, ...lignes.map((l) => Math.abs(l.v ?? 0)));
  return (
    <div className="eco-bars">
      {lignes.map(({ label, v, color, url, note }, i) => {
        const body = (
          <>
            <span>{label}</span>
            <div>
              <i style={{ width: (max ? (Math.abs(v ?? 0) * 100) / max : 0) + '%' }} />
            </div>
            <b>
              {afficher('ca', v)} {note}
            </b>
          </>
        );
        const props = { 'data-color': color, title: [label, afficher('ca', v), note].join(' · ') };
        return url ? (
          <Link key={url} {...props} to={url}>
            {body}
          </Link>
        ) : (
          <div key={i} tabIndex={0} {...props}>
            {body}
          </div>
        );
      })}
    </div>
  );
}
function Evolution({ lots }: Props) {
  const [mode, setMode] = useState('Lot');
  const [k, setK] = useState<Indice>('margeSujet');
  const groupes = chronologie(lots, mode);
  const dates = groupes.flatMap((g) => g.lots);
  const vals = groupes.map((g) => g.mesures[k]).filter((v): v is number => v !== null);
  const moyenne = ['resultat', 'ca'].includes(k)
    ? vals.length
      ? vals.reduce((s, n) => s + n, 0) / vals.length
      : null
    : bilan(dates)[k];
  const points = groupes.map(({ x, mesures, lots }) => ({
    x,
    y: mesures[k],
    url: mode === 'Lot' ? urlLot(lots[0]) : undefined,
    texte:
      mode === 'Lot'
        ? legende(lots[0], k)
        : new Date(x).toLocaleDateString('fr-FR', { timeZone: 'UTC' }) +
          ' · ' +
          lots.length +
          ' lots · ' +
          afficher(k, mesures[k]),
  }));
  return (
    <section className="sp-panel">
      <div className="comparison-heading">
        <h2>Évolution de la rentabilité</h2>
        <div className="eco-controls">
          <select
            aria-label="Indicateur de rentabilité"
            value={k}
            onChange={(e) => setK(e.target.value as Indice)}
          >
            {evolutions.map((key) => (
              <option key={key} value={key}>
                {indicateurs[key]}
              </option>
            ))}
          </select>
          <select
            aria-label="Regroupement chronologique"
            value={mode}
            onChange={(e) => setMode(e.target.value)}
          >
            {['Lot', 'Mois', 'Trimestre', 'Année'].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </div>
      </div>
      <small>
        Dernière livraison · {dates.length} lots datés sur {lots.length} · {vals.length} valeurs disponibles
        sur {groupes.length}. Le filtre « Toutes » permet de comparer les années.
      </small>
      <Courbes points={points} unite={unite(k)} moyenne={moyenne} />
      {chronologie(lots, 'Année').length > 1 && (
        <details className="eco-sub">
          <summary>
            Comparer les années de livraison
            <PageIcon name="chevron" />
          </summary>
          <TableauEco
            groupes={chronologie(lots, 'Année').map((g) => ({
              titre: String(new Date(g.x).getUTCFullYear()),
              lots: g.lots,
            }))}
            colonnes={evolutions}
          />
        </details>
      )}
    </section>
  );
}

function Comparer({ lots }: Props) {
  const [limite, setLimite] = useState(5);
  const [tri, setTri] = useState<Indice>('margeSujet');
  const [details, setDetails] = useState(false);
  const cols: Indice[] = [
    'ca',
    'charges',
    'resultat',
    'margeInitial',
    'margeSujet',
    'margeKg',
    'taux',
    'alimentKg',
    'mortalite',
  ];
  if (details) cols.push('consommation', 'ratioAliment');
  const lignes = selectionnerLotsRecents(lots, limite || null)
    .map((l) => ({ titre: l.nom, lots: [l], v: bilan([l])[tri] }))
    .sort((a, b) => comparerMesures(a.v, b.v, minimiser.includes(tri)) || a.titre.localeCompare(b.titre));
  return (
    <section className="sp-panel">
      <div className="comparison-heading">
        <h2>Comparaison des performances des lots</h2>
        <div className="eco-controls">
          <label>
            Lots à comparer
            <select value={limite} onChange={(e) => setLimite(Number(e.target.value))}>
              <option value="5">5 derniers lots</option>
              <option value="10">10 derniers lots</option>
              <option value="0">Tous les lots filtrés</option>
            </select>
          </label>
          <label>
            Trier par
            <select value={tri} onChange={(e) => setTri(e.target.value as Indice)}>
              {cols.map((k) => (
                <option key={k} value={k}>
                  {indicateurs[k]}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
      <label className="comparison-extra">
        <input
          type="checkbox"
          checked={details}
          onChange={(e) => {
            setDetails(e.target.checked);
            if (['consommation', 'ratioAliment'].includes(tri)) setTri('margeSujet');
          }}
        />
        Indicateurs alimentaires détaillés
      </label>
      <small>
        {lignes.length} sur {lots.length} lots filtrés · Vert pour la valeur la plus favorable, orange pour la
        moins favorable. Les volumes et charges dépendent aussi de la taille du lot.
      </small>
      <TableauEco groupes={lignes} colonnes={cols} individuel classement />
    </section>
  );
}
function Simulation({ b }: { b: Bilan }) {
  const labels = [
    'Prix de l’aliment (%)',
    'Mortalité (points)',
    'Poids moyen (%)',
    'Prix de vente (%)',
    'Consommation (%)',
  ];
  const initial = labels.map(() => '0');
  const [valeurs, setValeurs] = useState(initial);
  const estime = simuler(
    b,
    valeurs.map((v) => (v === '' ? NaN : Number(v))),
  );
  const ecart = estime !== null && b.resultat !== null ? estime - b.resultat : null;
  return (
    <details className="sp-panel eco-fold">
      <summary>
        Simulateur économique
        <PageIcon name="chevron" />
      </summary>
      <p>
        Variations relatives, sauf mortalité en points. Les survivants supplémentaires sont supposés livrés, à
        autres sorties constantes. Le CA varie avec le poids vendu et son prix. Seuls le prix et la
        consommation modifient la charge alimentaire. Autres charges fixes.
      </p>
      <div className="eco-controls">
        {labels.map((label, i) => (
          <label key={label}>
            {label}
            <input
              type="number"
              step="any"
              value={valeurs[i]}
              onChange={(e) => setValeurs(valeurs.map((v, j) => (j === i ? e.target.value : v)))}
            />
          </label>
        ))}
        <button onClick={() => setValeurs(initial)}>Réinitialiser</button>
      </div>
      <div className="sp-strip" aria-live="polite">
        Actuel <b>{afficher('resultat', b.resultat)}</b>Simulé <b>{afficher('resultat', estime)}</b>Écart{' '}
        <b data-color={signe(ecart)}>{afficher('resultat', ecart)}</b>
      </div>
      {estime === null && (
        <p>
          Simulation impossible. Vérifiez les données du lot, les variations et les effectifs disponibles.
        </p>
      )}
    </details>
  );
}
export default function EconomieSicaDashboard({
  lots,
  children,
  seuil,
}: Props & { children: ReactNode; seuil: number }) {
  const b = bilan(lots);
  const postes = grouper(
    lots.flatMap((l) => l.postes),
    (p) => p.type_charge,
  )
    .map(([k, rows]) => ({ k, label: libelles[k] || k, v: rows.reduce((s, p) => s + p.montant, 0) }))
    .sort((a, c) => c.v - a.v);
  const principal = postes[0];
  const positifs = lots.filter((l) => l.resultat !== null && l.resultat > 0).length;
  const pertes = lots.filter((l) => l.resultat !== null && l.resultat < 0).length;
  const manquants = lots.filter((l) => l.resultat === null).length;
  const estimes = lots.filter((l) => l.estime).length;
  const alerte = lots.filter((l) => l.initial > 0 && (l.morts / l.initial) * 100 > seuil);
  const mois = chronologie(lots, 'Mois');
  const m = mois.at(-1),
    avant = mois.at(-2);
  const delta =
    m && avant && m.mesures.margeSujet !== null && avant.mesures.margeSujet !== null
      ? m.mesures.margeSujet - avant.mesures.margeSujet
      : null;
  const tone = pertes || alerte.length ? 'red' : estimes || manquants ? 'orange' : signe(b.resultat);
  const propositions = lots.reduce((s, l) => s + l.propositions, 0);
  const groupes = grouper(
    lots,
    (l) => (l.batiment || 'Sans bâtiment') + ' · ' + (l.espece || 'Espèce inconnue'),
  ).map(([titre, lots]) => ({ titre, lots }));
  return (
    <>
      <section className="sp-cards eco-cards" aria-label="Bilan économique global">
        {cartes.map((k, i) => (
          <article
            key={k}
            className="sp-panel"
            data-color={
              i === 0 || i === 7 ? 'blue' : i === 1 ? 'orange' : i === 2 ? signe(b.resultat) : 'violet'
            }
          >
            <i>{i === 0 ? <ActionIcon name="money" /> : <PageIcon name={icones[i]} />}</i>
            <div>
              {indicateurs[k]}
              <strong>{afficher(k, b[k])}</strong>
              {i === 2 && (
                <small>
                  {manquants
                    ? 'Données incomplètes'
                    : estimes
                      ? 'Dont charges estimées'
                      : 'Selon charges connues'}
                </small>
              )}
            </div>
          </article>
        ))}
      </section>
      <section className="sp-panel sp-summary" data-color={tone}>
        <i>
          <PageIcon name={tone === 'red' || tone === 'orange' ? 'alerte' : 'analyse'} />
        </i>
        <div>
          <h2>Synthèse et points de vigilance</h2>
          <p>
            <b>
              {b.resultat === null
                ? 'Résultat global non calculable'
                : b.resultat > 0
                  ? 'Excédent calculé'
                  : b.resultat < 0
                    ? 'Déficit calculé'
                    : 'Équilibre'}
            </b>{' '}
            · {positifs} bénéficiaires · {pertes} déficitaires · {lots.length - positifs - pertes - manquants}{' '}
            à l’équilibre · {manquants} non calculables. Bilan de gestion hors charges non saisies.
          </p>
          {estimes > 0 && (
            <p>
              {estimes} lots avec frais proposés à valider ({formatMontant(propositions)}).{' '}
              {b.resultat !== null &&
                'Résultat sur charges enregistrées et aliment valorisé, hors propositions non validées · ' +
                  formatMontant(b.resultat + propositions)}
            </p>
          )}
          {principal && principal.v > 0 && (
            <p>
              Premier poste · {principal.label} ({formatMontant(principal.v)}).{' '}
              {principal.k === 'aliment'
                ? 'Comparer la consommation par kg livré et les prix des sacs entre lots.'
                : 'Vérifier le montant par sujet et les tarifs de ce poste.'}
            </p>
          )}
          {alerte.length > 0 && (
            <p>
              Mortalité supérieure à {seuil} % · {alerte.map((l) => l.nom).join(', ')}
            </p>
          )}
          <p>
            {delta !== null && avant && m
              ? 'Variation de marge par sujet livré entre ' +
                new Date(avant.x).toLocaleDateString('fr-FR', {
                  month: 'long',
                  year: 'numeric',
                  timeZone: 'UTC',
                }) +
                ' et ' +
                new Date(m.x).toLocaleDateString('fr-FR', {
                  month: 'long',
                  year: 'numeric',
                  timeZone: 'UTC',
                }) +
                ' · ' +
                formatMontant(delta)
              : 'Évolution mensuelle indisponible sur cette sélection.'}
          </p>
        </div>
      </section>
      <section className="sp-panel">
        <h2>Répartition économique</h2>
        <small>
          Charges connues · Alimentation{' '}
          {b.aliment !== null && b.charges && b.charges > 0
            ? formatNombre((100 * b.aliment) / b.charges, 1) + ' %'
            : '—'}{' '}
          · Montants TTC selon les fiches.
        </small>
        <div className="eco-grid">
          <div>
            <h3>Postes de dépenses</h3>
            <Repartition
              lignes={postes.map((p) => ({
                ...p,
                color: p.k === 'aliment' ? 'violet' : 'orange',
                note: b.charges && b.charges > 0 ? formatNombre((p.v / b.charges) * 100, 1) + ' %' : '',
              }))}
            />
          </div>
          <div>
            <h3>Recettes et dépenses</h3>
            <Repartition
              lignes={(['ca', 'charges', 'resultat'] as const).map((k, i) => ({
                label: indicateurs[k],
                v: b[k],
                color: ['blue', 'orange', signe(b.resultat)][i],
              }))}
            />
          </div>
        </div>
        <h3>Contribution au résultat par lot</h3>
        <Repartition
          lignes={lots.map((l) => ({
            label: l.nom,
            v: l.resultat,
            color: signe(l.resultat),
            url: urlLot(l),
          }))}
        />
      </section>
      <Evolution lots={lots} />
      <ClimatSica lots={lots} />
      <Comparer lots={lots} />
      <section className="sp-panel">
        <h2>Rentabilité par bâtiment</h2>
        <small>Tous les lots filtrés, regroupés par bâtiment et espèce renseignée.</small>
        <TableauEco
          groupes={groupes}
          colonnes={[
            'ca',
            'charges',
            'resultat',
            'resultatMoyen',
            'margeInitial',
            'margeSujet',
            'margeKg',
            'mortalite',
            'poidsMoyen',
          ]}
        />
      </section>
      <Simulation b={b} />
      <details className="sp-panel sp-detail">
        <summary>
          Détail économique par lot · {lots.length}
          <PageIcon name="chevron" />
        </summary>
        {children}
      </details>
      <details className="sp-panel eco-fold">
        <summary>
          Comment lire les indicateurs ?<PageIcon name="chevron" />
        </summary>
        <p>
          Le CA correspond aux ventes saisies dans la fiche. Le résultat calculé retranche les charges connues
          du CA. Ce solde peut inclure des estimations et ne constitue pas un bénéfice comptable définitif.
          Les achats saisis sont repris tels quels. L’aliment est valorisé en sacs de 25 kg au prix HT majoré
          de TVA. Ramassage et livraison proposés incluent leur TVA respective. Les tarifs figés sont
          prioritaires.
        </p>
        <p>
          Le taux de marge est le résultat divisé par le CA, en %. Les marges unitaires divisent le résultat
          par les kg livrés, les sujets livrés ou les sujets à l’arrivée. Le coût alimentaire par kg rapporte
          la charge alimentaire au poids livré. Le ratio aliment/poids utilise les kg consommés et livrés,
          sans mesure du gain de poids vif.
        </p>
        <p>
          Les années suivent la dernière livraison et les dates personnalisées filtrent les arrivées. Le tri
          s’applique après sélection des lots récents par dernière livraison ou, à défaut, arrivée. Les lots
          sans livraison datée sont exclus des courbes et de l’exposition. Les ratios sont recalculés sur les
          cumuls. La moyenne des montants porte sur les périodes représentées et calculables.
        </p>
        <p>
          « — » indique une mesure indisponible, une base nulle ou une charge requise manquante. Les charges
          affichées peuvent être partielles. Les lots non calculables empêchent le calcul du résultat du
          groupe. Seul le tableau de comparaison est limité par le nombre de lots choisi.
        </p>
      </details>
    </>
  );
}
