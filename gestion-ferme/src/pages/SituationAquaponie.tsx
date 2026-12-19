import { capacites, nombrePlaces } from '../aquaponie/installation';
import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { PageIcon } from '../components/PageHeader';
import IconeEau from '../aquaponie/IconeEau';
import { MesureEau, AquaModal, type WaterMeasure } from '../aquaponie/MesureEau';
import AjoutsProduitsEau from '../aquaponie/AjoutsProduitsEau';
import { cible, derniersReleves, statutBassin as statuts } from '../aquaponie/situationEau';
import type { indicateursAteliers } from './accueilAteliers';
import './SituationAquaponie.css';

type Data = Awaited<ReturnType<typeof indicateursAteliers>>;
const absent = 'Non renseigné';
const nombre = (n: number | null | undefined, u = '') =>
  n == null ? absent : Number(n).toLocaleString('fr-FR', { maximumFractionDigits: 3 }) + u;
const champs = {
  temperature_c: ['Température', ' °C', 'temperature'],
  ph: ['pH', '', 'produit'],
  conductivity: ['Conductivité', ' µS/cm', 'ec'],
} as const;
export default function SituationAquaponie({
  data,
  onSaved,
}: {
  data?: Data;
  onSaved: (m: WaterMeasure) => void;
}) {
  const produit = useRef<{ ouvrir: () => void }>(null);
  const [choix, setChoix] = useState('');
  const [mesure, setMesure] = useState(false);
  const [fiche, setFiche] = useState('');
  const bassins = data?.bassinsDetails;
  const bassin = bassins?.find((b) => b.id === fiche);
  const pointVoulu = choix || (data?.mesures?.length ? cible(data.mesures[0]) : undefined);
  const point = data?.points.find((p) => p.id === pointVoulu)?.id ?? data?.points[0].id ?? 'bassin:';

  const pret = !!bassins && !!data?.cuves;
  return (
    <section className="fh-card fh-aqua">
      <div className="fh-head">
        <div>
          <h2>
            <PageIcon name="poisson" />
            Situation de l’atelier Aquaponie
          </h2>
          <small>Installation AP-01</small>
        </div>
        <Link to="/aquaponie">
          Résumé aquaponie
          <PageIcon name="chevron" />
        </Link>
      </div>
      {!data ? (
        <p role="status">Chargement de l’installation…</p>
      ) : (
        <>
          <div className="aq-stats">
            {[
              [
                'Bassins peuplés',
                bassins ? bassins.filter((b) => b.fish_count > 0).length + ' / ' + bassins.length : absent,
              ],
              ['Poissons présents', nombre(data.population)],
              ...capacites.map((c) => [c.label, nombre(nombrePlaces(data.installation?.[c.key]))]),
            ].map(([label, v]) => (
              <div key={label}>
                <small>{label}</small>
                <strong>{v}</strong>
              </div>
            ))}
          </div>
          <div className="aq-tools">
            <h3>Derniers paramètres d’eau</h3>
            <select aria-label="Point de mesure" value={point} onChange={(e) => setChoix(e.target.value)}>
              {data.points.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          {!data.seuils && <p role="alert">Seuils indisponibles · Surveillance suspendue</p>}
          {!data.mesures ? (
            <p role="alert">Historique des mesures indisponible.</p>
          ) : (
            <div className="aq-readings">
              {derniersReleves(data.mesures, point, data.seuils ?? {}).map(
                ({ key, mesure: m, valeur, bas, seuil }) => {
                  const [label, unit, icone] = champs[key];
                  return (
                    <div key={key}>
                      <span>
                        <IconeEau nom={icone} />
                        {label}
                      </span>
                      <strong>{nombre(valeur, unit)}</strong>
                      {m && (
                        <small>
                          {m.measure_date.split('-').reverse().join('/')} ·{' '}
                          {m.measure_time?.slice(0, 5) ?? 'Heure inconnue'}
                        </small>
                      )}
                      {m && seuil !== undefined && (
                        <small className={bas ? 'aq-low' : 'aq-ok'}>
                          {bas ? 'Sous le seuil' : 'Minimum respecté'} · {nombre(seuil, unit)}
                        </small>
                      )}
                    </div>
                  );
                },
              )}
            </div>
          )}
          <div className="aq-tools aq-actions">
            <button disabled={!pret || !data.mesures} onClick={() => setMesure(true)}>
              <IconeEau nom="goutte" />
              Enregistrer une mesure
            </button>
            <button disabled={!pret} onClick={() => produit.current?.ouvrir()}>
              <IconeEau nom="produit" />
              Ajouter un produit
            </button>
          </div>
          {!pret && <p role="alert">Liste des bassins ou cuves indisponible.</p>}
          <details>
            <summary>Situation des bassins</summary>
            {bassins?.length === 0 && <p>Aucun bassin enregistré.</p>}
            {bassins?.map((b) => (
              <button className="aq-line" key={b.id} onClick={() => setFiche(b.id)}>
                <strong>{b.name}</strong>
                <span>Fonction · {b.fonction ?? absent}</span>
                <span>{nombre(b.fish_count, ' poissons')}</span>
                <span>Poids moyen · {nombre(b.poids, ' g')}</span>
                <span>Biomasse · {nombre(b.kg, ' kg')}</span>
                <span>{statuts[b.status] ?? b.status}</span>
                <PageIcon name="chevron" />
              </button>
            ))}
          </details>
          {createPortal(
            <div className="aq-home-dialogs">
              {pret && (
                <AjoutsProduitsEau saisieSeule controle={produit} bassins={bassins} cuves={data.cuves!} />
              )}
              {pret && mesure && (
                <MesureEau
                  bassins={bassins}
                  cuves={data.cuves!}
                  point={{ type: point.startsWith('cuve:') ? 'cuve' : 'bassin', id: point.split(':')[1] }}
                  closeModal={() => setMesure(false)}
                  onSaved={(m) => {
                    setChoix(cible(m));
                    onSaved(m);
                  }}
                />
              )}
              {bassin && (
                <AquaModal
                  title={bassin.name}
                  icon={<IconeEau nom="bassin" />}
                  onClose={() => setFiche('')}
                  subtitle={[bassin.fonction, bassin.species].filter(Boolean).join(' · ')}
                >
                  <p>
                    {statuts[bassin.status]} · {nombre(bassin.fish_count, ' poissons')}
                  </p>
                  <p>
                    Poids moyen · {nombre(bassin.poids, ' g')} — Biomasse · {nombre(bassin.kg, ' kg')}
                  </p>
                  <p>
                    Eau · {nombre(bassin.water_current_l, ' L')} / {nombre(bassin.water_capacity_l, ' L')}
                  </p>
                  <p>{bassin.notes}</p>
                  <Link to="/aquaponie?onglet=bassins">Gestion des bassins</Link>
                </AquaModal>
              )}
            </div>,
            document.body,
          )}
        </>
      )}
    </section>
  );
}
