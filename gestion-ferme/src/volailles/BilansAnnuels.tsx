import { useState } from 'react';
import { PageIcon } from '../components/PageHeader';
import { afficher, bilans, type PhotoBilan, type Rapport, type Tableau } from './bilansAnnuels';

function Grille({ table }: { table: Tableau }) {
  return (
    <div className="annual-scroll" tabIndex={0}>
      <table aria-label={table.titre}>
        <thead>
          <tr>
            {table.colonnes.map((c) => (
              <th key={c}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.lignes.map((row, i) => (
            <tr key={i}>
              {row.map((v, j) => (
                <td key={j} className={typeof v === 'number' && v < 0 ? 'negative' : ''}>
                  {afficher(v)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function Bilan({ rapport: r }: { rapport: Rapport }) {
  const [etat, setEtat] = useState('');
  async function telecharger(format: 'PDF' | 'Excel') {
    setEtat('Préparation…');
    try {
      const { exporter } = await import('./exportBilans');
      const url = URL.createObjectURL(await exporter(r, format));
      const a = document.createElement('a');
      a.href = url;
      a.download = r.titre.replaceAll('/', '-') + (format === 'PDF' ? '.pdf' : '.xlsx');
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      setEtat('');
    } catch {
      setEtat('Échec de l’export. Réessayez.');
    }
  }
  return (
    <section className="direct-sale-panel annual-panel">
      <div className="annual-head">
        <h2>
          <PageIcon name="analyse" />
          {r.titre}
        </h2>
        {(['PDF', 'Excel'] as const).map((f) => (
          <button key={f} disabled={etat === 'Préparation…'} onClick={() => telecharger(f)}>
            {f}
          </button>
        ))}
        <span role="status">{etat}</span>
      </div>
      <Grille table={r.tableaux[0]} />
      <p>{r.note}</p>
      {r.tableaux.slice(1).map((t, i) => (
        <details key={t.titre} open={i === 0}>
          <summary>{t.titre}</summary>
          <Grille table={t} />
        </details>
      ))}
    </section>
  );
}
export default function BilansAnnuels({
  annee,
  photos,
}: {
  annee: number;
  photos: PhotoBilan[] | null | undefined;
}) {
  const [choix, setChoix] = useState<number>();
  const photo = photos?.find((p) => p.year === annee);
  if (!photo || photo.version !== 1)
    return (
      <section className="direct-sale-panel">
        <h2>Bilans de production et économique</h2>
        <p>
          {photos === undefined
            ? 'Chargement des bilans…'
            : photos === null
              ? 'Bilans indisponibles. Vérifiez la connexion et l’installation de supabase/bilans-annuels-volailles.sql.'
              : photo
                ? 'Version de bilan non prise en charge.'
                : 'Aucun bilan figé pour ' +
                  annee +
                  '. Les données actuelles ne sont pas utilisées pour reconstituer cette année.'}
        </p>
      </section>
    );
  if (!photo.lots.length) return <p>Aucun lot clôturé lors de la capture de {annee}.</p>;
  const autres = photos?.filter((p) => p.year !== annee && p.version === 1 && p.lots.length) ?? [];
  const comparaison = autres.find((p) => p.year === (choix ?? annee - 1));
  return (
    <>
      <div className="annual-head">
        <span>
          Capture du {new Date(photo.captured_at).toLocaleString('fr-FR', { timeZone: 'America/Martinique' })}{' '}
          · Martinique
        </span>
        {!!autres.length && (
          <label>
            Comparer avec{' '}
            <select value={comparaison?.year ?? 0} onChange={(e) => setChoix(Number(e.target.value))}>
              <option value={0}>Aucune autre année</option>
              {autres.map((p) => (
                <option key={p.year}>{p.year}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      {bilans(photo, comparaison).map((r) => (
        <Bilan key={r.titre} rapport={r} />
      ))}
    </>
  );
}
