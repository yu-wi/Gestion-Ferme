import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { PageIcon, type PageIconName } from '../components/PageHeader';
import { formatNombre, formatMontant, formatPoids } from '../outils/formatNombre';
import type { LotComparaison } from './ComparaisonLots';
import {
  bilanProduction,
  grouperBatiments,
  type MesureProduction,
  type IndicateursComparaison,
} from './comparaisonLots';
import './ProductionSica.css';

type Props = { lots: LotComparaison[]; seuil: number };
const titres: Record<MesureProduction, string> = {
  mortalite: 'Taux de mortalité',
  margeSujet: 'Marge par sujet livré',
  alimentKg: 'Coût alimentaire par kg livré TTC',
  poidsMoyen: 'Poids moyen à la livraison',
  livraison: 'Taux de livraison',
};
function valeur(key: MesureProduction, v: number | null) {
  if (v === null) return '—';
  if (key === 'mortalite' || key === 'livraison') return formatNombre(v, 2) + ' %';
  return key === 'poidsMoyen' ? formatPoids(v) : formatMontant(v);
}
const nombreLots = (n: number) => (n === 1 ? '1 lot' : formatNombre(n) + ' lots');

export function FiltresSica({ children, total }: { children: ReactNode; total: number }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="sp-panel sp-filter" aria-label="Filtres d’analyse">
      <button
        className="sp-disclosure"
        aria-controls="sp-controls"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        Filtres · {nombreLots(total)}
        <PageIcon name="chevron" />
      </button>
      <div id="sp-controls" className={open ? 'sp-open' : ''}>
        {children}
        <b aria-live="polite">{nombreLots(total)}</b>
      </div>
    </section>
  );
}

export function BilanSica({ lots, seuil, retenue }: Props & { retenue: number }) {
  const b = bilanProduction(lots);
  const alertes = lots.filter((l) => l.initial > 0 && (l.morts / l.initial) * 100 > seuil);
  const incoherents = lots.filter(
    (l) => l.initial <= 0 || l.morts + l.livres > l.initial || l.morts < 0 || l.livres < 0,
  );
  const manquants = lots.filter((l) => l.livres <= 0 || l.poids <= 0);
  const incomplets = lots.filter((l) => l.incomplet).length;
  const estimes = lots.filter((l) => l.estime).length;
  const noms = (items: LotComparaison[]) => items.map((l) => l.nom).join(', ');
  const critique = alertes.length > 0 || incoherents.length > 0;
  const points = [
    alertes.length ? 'Mortalité au-dessus de ' + formatNombre(seuil, 2) + ' % · ' + noms(alertes) : '',
    incoherents.length ? 'Effectifs à vérifier · ' + noms(incoherents) : '',
    manquants.length ? 'Livraisons ou poids à vérifier · ' + noms(manquants) : '',
    b.livraison !== null && b.livraison < 80 ? 'Livraison inférieure au repère de 80 %' : '',
    b.poidsMoyen !== null && b.poidsMoyen < 2 ? 'Poids moyen inférieur au repère de 2 kg' : '',
    incomplets ? 'Charges incomplètes pour ' + nombreLots(incomplets) : '',
    estimes ? 'Charges estimées à valider pour ' + nombreLots(estimes) : '',
  ].filter(Boolean);
  const cards: [PageIconName, string, string, string, string][] = [
    ['lots', 'Lots analysés', formatNombre(lots.length), 'Lots clôturés', 'blue'],
    [
      'livraison',
      'Sujets livrés',
      formatNombre(b.livres),
      valeur('livraison', b.livraison) + ' de l’effectif initial',
      'blue',
    ],
    [
      'mortalite',
      'Mortalité',
      valeur('mortalite', b.mortalite),
      formatNombre(b.morts) + ' sujets perdus',
      'red',
    ],
    ['analyse', 'Poids moyen', valeur('poidsMoyen', b.poidsMoyen), 'Par sujet livré', 'violet'],
  ];
  return (
    <>
      <section aria-label="Bilan global de production">
        <div className="sp-cards">
          {cards.map(([icon, title, value, detail, tone]) => (
            <article className="sp-panel" key={title} data-color={tone}>
              <i>
                <PageIcon name={icon} />
              </i>
              <div>
                {title}
                <strong>{value}</strong>
                <small>{detail}</small>
              </div>
            </article>
          ))}
        </div>
        <div className="sp-strip sp-panel">
          <span>
            Effectif initial <b>{formatNombre(b.initial)}</b>
          </span>
          <span>
            Poids total livré <b>{formatPoids(b.poids)}</b>
          </span>
          <span>
            Quantité retenue <b>{formatNombre(retenue)}</b>
          </span>
        </div>
      </section>
      <section
        className="sp-panel sp-summary"
        data-color={critique ? 'red' : points.length ? 'orange' : 'green'}
      >
        <i>
          <PageIcon name={points.length ? 'alerte' : 'valide'} />
        </i>
        <div>
          <h2>Synthèse et points de vigilance</h2>
          <p>
            Sur {nombreLots(lots.length)} · Mortalité {valeur('mortalite', b.mortalite)} · Livraison{' '}
            {valeur('livraison', b.livraison)} · Poids moyen {valeur('poidsMoyen', b.poidsMoyen)}
          </p>
          {points.length ? (
            <ul>
              {points.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          ) : (
            <p>Aucun point de vigilance détecté.</p>
          )}
        </div>
      </section>
    </>
  );
}

function echelle(values: (number | null)[]) {
  const min = Math.min(0, ...values.map((v) => v ?? 0)),
    max = Math.max(0, ...values.map((v) => v ?? 0));
  const amplitude = max - min || 1;
  return { origine: (-min / amplitude) * 100, amplitude };
}
function Barre({
  label,
  info,
  v,
  metric,
  scale,
  seuil,
  embedded = false,
}: {
  embedded?: boolean;
  label: string;
  info: string;
  v: number | null;
  metric: MesureProduction;
  scale: ReturnType<typeof echelle>;
  seuil: number;
}) {
  const width = (Math.abs(v ?? 0) / scale.amplitude) * 100;
  const negative = v !== null && v < 0;
  const color =
    v === null
      ? 'grey'
      : negative
        ? 'red'
        : metric === 'mortalite'
          ? v > seuil
            ? 'red'
            : 'grey'
          : metric === 'alimentKg'
            ? 'violet'
            : 'blue';
  const text = valeur(metric, v);
  const tip = [label, info, titres[metric], v === null ? 'Non calculable' : text].filter(Boolean).join(' · ');
  return (
    <div
      className={scale.origine > 0 ? 'sp-bar signed' : 'sp-bar'}
      data-color={color}
      data-tip={tip}
      aria-label={tip}
      role="img"
      tabIndex={embedded ? undefined : 0}
    >
      <b>{label}</b>
      <div className="sp-axis">
        <span style={{ left: scale.origine + '%' }} />
        <div style={{ left: scale.origine - (negative ? width : 0) + '%', width: width + '%' }} />
        <strong
          style={
            negative ? { right: 100 - scale.origine + width + '%' } : { left: scale.origine + width + '%' }
          }
        >
          {text}
        </strong>
      </div>
    </div>
  );
}

export function GraphiquesLots({
  lots,
  seuil,
  total,
}: {
  lots: (LotComparaison & { mesures: IndicateursComparaison })[];
  seuil: number;
  total: number;
}) {
  return (
    <div className="sp-charts">
      {(['mortalite', 'margeSujet'] as const).map((metric) => {
        const scale = echelle(lots.map((l) => l.mesures[metric]));
        return (
          <section className="sp-panel" key={metric}>
            <h2>{metric === 'mortalite' ? 'Mortalité par lot' : titres[metric]}</h2>
            <small>
              {nombreLots(lots.length)} sur {total} ·{' '}
              {metric === 'mortalite' ? 'Seuil d’alerte ' + formatNombre(seuil, 2) + ' %' : 'En euros TTC'}
            </small>
            {lots.map((l) => (
              <Barre
                key={l.id}
                label={l.nom}
                info={[
                  l.batiment,
                  l.espece,
                  l.estime ? 'Estimation' : '',
                  l.incomplet ? 'Charges incomplètes' : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
                metric={metric}
                scale={scale}
                v={l.mesures[metric]}
                seuil={seuil}
              />
            ))}
          </section>
        );
      })}
    </div>
  );
}

export function Batiments({ lots, seuil }: Props) {
  const [metric, setMetric] = useState<MesureProduction>('mortalite');
  const groupes = grouperBatiments(lots);
  const scale = echelle(groupes.map((g) => g.bilan[metric]));
  return (
    <section className="sp-panel sp-buildings">
      <div className="comparison-heading">
        <h2>Analyse par bâtiment</h2>
        <select
          aria-label="Indicateur par bâtiment"
          value={metric}
          onChange={(e) => setMetric(e.target.value as MesureProduction)}
        >
          {Object.entries(titres).map(([k, t]) => (
            <option key={k} value={k}>
              {t}
            </option>
          ))}
        </select>
      </div>
      <small>
        Tous les lots filtrés ({lots.length}) · Ratios calculés sur les cumuls. Dépliez un bâtiment pour
        consulter ses lots.
      </small>
      {groupes.map((g) => (
        <details key={g.id}>
          <summary>
            <PageIcon name="chevron" />
            <span>
              {g.nom}
              {g.espece ? ' · ' + g.espece : ''}
              <small>
                {nombreLots(g.lignes.length)}
                {(metric === 'margeSujet' || metric === 'alimentKg') && g.lignes.some((l) => l.estime)
                  ? ' · Estimation'
                  : ''}
              </small>
            </span>
            <Barre
              embedded
              label=""
              info={g.nom}
              v={g.bilan[metric]}
              metric={metric}
              scale={scale}
              seuil={seuil}
            />
          </summary>
          {g.lignes.map((l) => (
            <Link key={l.id} to={'/volailles/sica/historique/' + l.id + '/analyse'}>
              Lot {l.nom}
              {l.estime ? ' · Estimation' : ''}
              <b>{valeur(metric, bilanProduction([l])[metric])}</b>
            </Link>
          ))}
        </details>
      ))}
    </section>
  );
}
