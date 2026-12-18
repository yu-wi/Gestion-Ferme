import { formatNombre } from '../outils/formatNombre';
import { bilan, indicateurs, unite, type Indice, type LotEco } from './economieSica';
export const urlLot = (l: LotEco) => '/volailles/sica/historique/' + l.id + '/analyse';
export const dateFr = (d?: string | null) => (d ? d.split('-').reverse().join('/') : '—');
export const afficher = (k: Indice, v: number | null) =>
  v == null ? '—' : formatNombre(v, 2) + ' ' + unite(k);
export function legende(l: LotEco, k: Indice) {
  const b = bilan([l]);
  return [
    'Lot ' +
      l.nom +
      ' · ' +
      (l.espece || 'Espèce non renseignée') +
      ' · ' +
      (l.batiment || 'Bâtiment inconnu'),
    dateFr(l.date) + ' – ' + dateFr(l.dateFin) + ' · ' + (b.duree ?? '—') + ' j',
    indicateurs[k] + ' · ' + afficher(k, b[k]),
    'Mortalité ' +
      afficher('mortalite', b.mortalite) +
      ' · Poids moyen ' +
      afficher('poidsMoyen', b.poidsMoyen),
    l.incomplet ? 'Charges incomplètes' : l.estime ? 'Estimation à valider' : '',
  ]
    .filter(Boolean)
    .join('\n');
}
