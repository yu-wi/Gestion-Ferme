import { PageIcon } from '../components/PageHeader';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import { formatNombre } from '../outils/formatNombre';
import Courbes from '../climat/Courbes';
import {
  cycle,
  exposition,
  phases,
  saison,
  saisons,
  type ReferencePhase,
  type Historique,
} from '../climat/exposition';
import { historique, sainteLuce } from '../climat/archives';
import { bilan, grouper, indicateurs, unite, type Indice, type LotEco } from './economieSica';
import { afficher, legende, urlLot } from './mesuresEco';
import { TableauEco } from './TableauEco';

const mesures: Indice[] = [
  'margeSujet',
  'margeInitial',
  'margeKg',
  'taux',
  'resultat',
  'alimentKg',
  'ca',
  'mortalite',
  'consommation',
  'poidsMoyen',
  'duree',
  'aliment',
];
const fmt = (v: number | null, u: string) => (v === null ? '—' : formatNombre(v, 1) + ' ' + u);
// Calendrier annuel hors année bissextile pour les bornes reconduites chaque année.
const anneeCalendrier = 2001;
const saisonsInitiales = ['02-01', '05-01', '07-01', '11-01'];
const chaleurs = ['30', '32', '35'];
function reglages(key: string, defaut: string[]) {
  try {
    const t = JSON.parse(localStorage.getItem(key) || 'null');
    if (Array.isArray(t) && t.length === defaut.length && t.every((s) => typeof s === 'string')) return t;
  } catch {
    /* stockage privé */
  }
  return defaut;
}
function modifier(key: string, v: string[], i: number, s: string) {
  const next = v.map((x, j) => (j === i ? s : x));
  try {
    localStorage.setItem(key, JSON.stringify(next));
  } catch {
    /* session seule */
  }
  return next;
}
const kTemp = 'ferme:climat:seuils',
  kSaison = 'ferme:climat:saisons';
function ligneMeteo(e: ReturnType<typeof exposition>) {
  return (
    <>
      <td>{e.jours}</td>
      <td>{fmt(e.moy, '°C')}</td>
      <td>{fmt(e.min, '°C')}</td>
      <td>{fmt(e.max, '°C')}</td>
      <td>{fmt(e.humidite, '%')}</td>
      {e.chaud.map((v, i) => (
        <td key={i}>{v ?? '—'}</td>
      ))}
      <td>{fmt(e.pluie, 'mm')}</td>
      <td>{fmt(e.vent, 'km/h')}</td>
    </>
  );
}
export default function ClimatSica({ lots }: { lots: LotEco[] }) {
  const [meteo, setMeteo] = useState<Historique>(new Map());
  const [etat, setEtat] = useState('Chargement des archives…');
  const [retry, relancer] = useState(0);
  const [refs, setRefs] = useState<ReferencePhase[]>([]);
  const [k, setK] = useState<Indice>('margeSujet');
  const [c, setC] = useState('moy');
  const [seuils, setSeuils] = useState(() => reglages(kTemp, chaleurs));
  const [debuts, setDebuts] = useState(() => reglages(kSaison, saisonsInitiales));
  const [phase, setPhase] = useState('Cycle complet');
  const cycles = useMemo(() => lots.map((l) => ({ l, dates: cycle(l.date, l.dateFin) })), [lots]);
  const cle = [...new Set(cycles.flatMap((x) => x.dates))].sort().join(',');
  useEffect(() => {
    let actif = true;
    supabase
      .from('feed_reference')
      .select('feed_type,age_min_days,age_max_days')
      .then(({ data }) => {
        if (actif) setRefs(data ?? []);
      });
    return () => {
      actif = false;
    };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    if (!cle) {
      setEtat('Aucun cycle daté exploitable.');
      return;
    }
    setEtat('Chargement des archives…');
    const timer = window.setTimeout(async () => {
      try {
        const data = await historique(cle.split(','), sainteLuce, controller.signal);
        if (controller.signal.aborted) return;
        setMeteo(data.jours);
        setEtat(
          data.erreur
            ? 'Accès météo indisponible ou partiel.'
            : !data.persistant
              ? 'Cache local indisponible.'
              : data.jours.size !== cle.split(',').length ||
                  [...data.jours.values()].some((j) => Object.values(j).includes(null))
                ? 'Archives incomplètes · Les mesures manquantes sont exclues.'
                : data.jours.size
                  ? 'Historique en cache dans ce navigateur.'
                  : 'Aucune observation disponible.',
        );
      } catch {
        if (!controller.signal.aborted) setEtat('Archives indisponibles.');
      }
    }, 350);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [cle, retry]);
  const valide = debuts.every((d, i) => /^\d\d-\d\d$/.test(d) && (!i || d > debuts[i - 1]));
  const tempOk = seuils.every((v) => v.trim() && Number.isFinite(Number(v)));
  const seuil = tempOk ? seuils.map(Number) : [];
  const metriques: Record<string, [string, string]> = {
    moy: ['Température moyenne', '°C'],
    min: ['Température minimale', '°C'],
    max: ['Température maximale', '°C'],
    humidite: ['Humidité moyenne', '%'],
    pluie: ['Pluie cumulée', 'mm'],
    vent: ['Vent maximal', 'km/h'],
  };
  seuil.forEach((v, i) => {
    metriques['t' + i] = ['Jours au-dessus de ' + v + ' °C', 'j'];
  });
  const climateKey = metriques[c] ? c : 'moy';
  const [lib, unit] = metriques[climateKey];
  const decoupes = cycles.map(({ l, dates }) => ({ l, dates, groupes: phases(dates, refs) }));
  const choix = ['Cycle complet', ...new Set(decoupes.flatMap((x) => [...x.groupes.keys()]))];
  const active = choix.includes(phase) ? phase : choix[0];
  const lignes = decoupes
    .map(({ l, dates, groupes }) => {
      const d = active === choix[0] ? dates : (groupes.get(active) ?? []);
      const e = exposition(d, meteo, seuil);
      const val = climateKey.startsWith('t')
        ? e.chaud[Number(climateKey.slice(1))]
        : e[climateKey as 'moy' | 'min' | 'max' | 'humidite' | 'pluie' | 'vent'];
      const b = bilan([l]);
      return { l, e, dates, d, val, b, s: saison(dates, debuts) };
    })
    .sort((a, b) => (a.l.dateFin ?? '').localeCompare(b.l.dateFin ?? ''));
  const points = lignes.flatMap(({ l, val, b, d }) =>
    !d.length || !l.dateFin || val === null || b[k] === null
      ? []
      : [
          {
            x: Date.parse(l.dateFin),
            y: b[k],
            second: val,
            url: urlLot(l),
            texte: legende(l, k) + '\n' + lib + ' · ' + fmt(val, unit),
          },
        ],
  );
  const groupes = grouper(lignes, (x) => x.s.nom).map(([titre, rows]) => {
    const e = exposition(
      rows.flatMap((r) => r.dates),
      meteo,
      [],
    );
    const complet = rows.every((r) => r.dates.length);
    return {
      titre,
      lots: rows.map((r) => r.l),
      climat: [fmt(complet ? e.moy : null, '°C'), fmt(complet ? e.humidite : null, '%')],
    };
  });
  return (
    <>
      <section className="sp-panel">
        <h2>Rentabilité et conditions climatiques</h2>
        <p className="eco-note">
          Données extérieures de Sainte-Luce ·{' '}
          <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
            Open-Meteo
          </a>
          . Elles ne mesurent pas les conditions à l’intérieur des bâtiments. Une corrélation ne démontre pas
          une causalité.
        </p>
        <div className="eco-controls">
          <label>
            Performance
            <select value={k} onChange={(e) => setK(e.target.value as Indice)}>
              {mesures.map((m) => (
                <option key={m} value={m}>
                  {indicateurs[m]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Exposition
            <select value={climateKey} onChange={(e) => setC(e.target.value)}>
              {Object.entries(metriques).map(([id, [label]]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Phase
            <select value={active} onChange={(e) => setPhase(e.target.value)}>
              {choix.map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          <button onClick={() => relancer((n) => n + 1)}>Réessayer</button>
        </div>
        <p role="status">
          {etat} {points.length} lots sur {lots.length} avec les deux mesures disponibles.
        </p>
        {points.length > 0 && (
          <div className="eco-grid">
            <div>
              <h3>Évolution par dernière livraison</h3>
              <small>
                <b className="eco-left">{indicateurs[k]} à gauche</b> ·{' '}
                <b className="eco-right">{lib} à droite</b>
              </small>
              <Courbes points={points} unite={unite(k)} seconde={unit} />
            </div>
            <div>
              <h3>Dispersion par lot</h3>
              <small>{indicateurs[k]} selon l’exposition</small>
              <Courbes
                points={points
                  .map((p) => ({ ...p, x: p.second, second: undefined }))
                  .sort((a, b) => a.x - b.x)}
                unite={unite(k)}
                axeX={lib + ' (' + unit + ')'}
              />
            </div>
          </div>
        )}
        <details className="eco-sub">
          <summary>
            Exposition par lot et seuils de chaleur
            <PageIcon name="chevron" />
          </summary>
          <p>
            Jours comptés de l’arrivée à la dernière livraison incluses. Un dépassement correspond au maximum
            quotidien strictement supérieur au seuil. Les phases suivent les plages d’âge non ambiguës des
            références alimentaires actuelles. La météo de la phase est comparée aux performances du lot
            entier. Une journée manquante rend la mesure concernée indisponible sur la période.
          </p>
          <div className="eco-controls">
            {seuils.map((v, i) => (
              <label key={i}>
                Seuil {i + 1} (°C)
                <input
                  type="number"
                  step="any"
                  value={v}
                  onChange={(e) => setSeuils(modifier(kTemp, seuils, i, e.target.value))}
                />
              </label>
            ))}
          </div>
          {!tempOk && <p role="alert">Complétez les trois seuils.</p>}
          <div className="eco-scroll" tabIndex={0}>
            <table>
              <thead>
                <tr>
                  <th>Lot · {active}</th>
                  <th>Jours attendus</th>
                  <th>Jours complets</th>
                  <th>Moyenne</th>
                  <th>Min.</th>
                  <th>Max.</th>
                  <th>Humidité</th>
                  {seuil.map((v, i) => (
                    <th key={i}>Jours &gt; {v} °C</th>
                  ))}
                  <th>Pluie</th>
                  <th>Vent max.</th>
                  <th>{indicateurs[k]}</th>
                </tr>
              </thead>
              <tbody>
                {lignes.map(({ l, d, e, b }) => (
                  <tr key={l.id}>
                    <td>
                      <Link to={urlLot(l)}>{l.nom}</Link>
                    </td>
                    <td>{d.length || '—'}</td>
                    {ligneMeteo(e)}
                    <td>{afficher(k, b[k])}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </section>
      <section className="sp-panel">
        <h2>Comparaison saisonnière</h2>
        <small>
          Cycles entiers · Une ligne distincte rassemble les lots exposés à plusieurs saisons. Température et
          humidité pondérées par jours d’élevage. Données descriptives, sans conclusion statistique.
        </small>
        {valide ? (
          <TableauEco
            groupes={groupes}
            colonnes={[
              'mortalite',
              'poidsMoyen',
              'duree',
              'alimentKg',
              'margeInitial',
              'margeSujet',
              'margeKg',
              'taux',
            ]}
          />
        ) : (
          <p role="alert">Indiquez les quatre débuts de saison dans l’ordre du calendrier.</p>
        )}
        <details className="eco-sub">
          <summary>
            Calendrier et exposition de chaque lot
            <PageIcon name="chevron" />
          </summary>
          <p>Début de chaque période, reconduit chaque année. Repères proposés à ajuster localement.</p>
          <div className="eco-controls">
            {saisons.map((s, i) => (
              <label key={s}>
                {s}
                <select
                  aria-label={'Mois · ' + s}
                  value={debuts[i].slice(0, 2)}
                  onChange={(e) => setDebuts(modifier(kSaison, debuts, i, e.target.value + '-01'))}
                >
                  {Array.from({ length: 12 }, (_, m) => (
                    <option key={m} value={String(m + 1).padStart(2, '0')}>
                      {new Date(anneeCalendrier, m, 1).toLocaleDateString('fr-FR', { month: 'long' })}
                    </option>
                  ))}
                </select>
                <select
                  aria-label={'Jour · ' + s}
                  value={debuts[i].slice(3)}
                  onChange={(e) =>
                    setDebuts(modifier(kSaison, debuts, i, debuts[i].slice(0, 3) + e.target.value))
                  }
                >
                  {Array.from(
                    { length: new Date(anneeCalendrier, Number(debuts[i].slice(0, 2)), 0).getDate() },
                    (_, j) => (
                      <option key={j} value={String(j + 1).padStart(2, '0')}>
                        {j + 1}
                      </option>
                    ),
                  )}
                </select>
              </label>
            ))}
          </div>
          {valide &&
            lignes.map(({ l, s }) => (
              <p key={l.id}>
                <Link to={urlLot(l)}>{l.nom}</Link> · {s.nom} · {s.detail}
              </p>
            ))}
        </details>
      </section>
    </>
  );
}
