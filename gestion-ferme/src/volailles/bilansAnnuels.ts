import { calculerChargesLot } from './chargesLot.ts';
import { calculerCoutAliment } from './coutAliment.ts';
import { categoriesChargesProposees, lireTarifsCharges } from './tarifsCharges.ts';
import { lireTarifsFiges } from './tarifsFiges.ts';
import { bilanProduction } from './comparaisonLots.ts';
import { grouper } from './economieSica.ts';

type Lot = {
  id: string;
  kind: 'sica' | 'direct';
  label: string;
  building: string | null;
  species: string | null;
  closed: string;
  initial: number;
  deaths: number;
  delivered: number;
  kg: number | null;
  revenue: number | null;
  deliveries: { quantite: number }[];
  expenses: { type_charge: string; montant: number | null }[];
  consumption: { feed_type: string; quantite_kg: number }[];
  frozen: string | null;
};
export type PhotoBilan = {
  year: number;
  version: number;
  captured_at: string;
  lots: Lot[];
  prices: { feed_type: string; feed_price_ht: number | null }[];
  rates: { key: string; value: string }[];
};
export type Cellule = string | number | null;
export type Tableau = { titre: string; colonnes: string[]; lignes: Cellule[][] };
export type Rapport = { titre: string; note: string; tableaux: Tableau[] };
const filiere = (l: Lot) => (l.kind === 'sica' ? 'SICA Madras' : 'Vente directe');
function valoriser(l: Lot, p: PhotoBilan) {
  const incomplet = { charges: null, etat: 'Incomplet' };
  if (l.kind === 'direct') return { charges: null, etat: 'CA seul' };
  try {
    const gel = l.frozen === null ? null : lireTarifsFiges(l.frozen);
    const cout = calculerCoutAliment(l.consumption, gel?.references ?? p.prices, gel?.tvaAliment);
    const saisies = l.expenses.map((c) => ({ ...c, montant: c.montant ?? NaN }));
    const postes = calculerChargesLot(saisies, l.deliveries, cout, gel?.tarifs ?? lireTarifsCharges(p.rates));
    if (
      saisies.some((c) => !Number.isFinite(c.montant)) ||
      !['aliment', 'achat_poussins', 'ramassage', 'livraison'].every((k) =>
        postes.some((c) => c.type_charge === k),
      )
    )
      return incomplet;
    const charges = postes.reduce((s, c) => s + c.montant, 0);
    if (!Number.isFinite(charges)) return incomplet;
    const estime = !gel || categoriesChargesProposees(saisies, l.deliveries).length > 0;
    return { charges, etat: l.revenue === null ? 'Incomplet' : estime ? 'Estimé' : 'Calculé' };
  } catch {
    return incomplet;
  }
}
function preparer(p: PhotoBilan) {
  return p.lots.map((l) => {
    const v = valoriser(l, p);
    return {
      ...l,
      ...v,
      livres: l.delivered,
      morts: l.deaths,
      poids: l.kg ?? 0,
      aliment: null,
      consommation: null,
      resultat: l.revenue === null || v.charges === null ? null : l.revenue - v.charges,
    };
  });
}
type Groupe = ReturnType<typeof preparer>;
function production(l: Groupe) {
  const b = bilanProduction(l);
  const poids = l.every((x) => x.kg !== null);
  return [
    l.length,
    b.initial,
    b.livres,
    b.livraison,
    b.morts,
    b.mortalite,
    poids ? b.poids : null,
    poids ? b.poidsMoyen : null,
  ];
}
function economie(l: Groupe) {
  const somme = (k: 'revenue' | 'charges' | 'resultat') =>
    l.every((x) => x[k] !== null) ? l.reduce((s, x) => s + Number(x[k]), 0) : null;
  const ca = somme('revenue'),
    r = somme('resultat');
  const b = bilanProduction(l);
  return [
    l.length,
    ca,
    somme('charges'),
    r,
    r !== null && ca !== null && ca > 0 ? (100 * r) / ca : null,
    b.margeSujet,
    r !== null && b.poids > 0 && l.every((x) => x.kg !== null) ? r / b.poids : null,
    l.some((x) => x.etat === 'Incomplet')
      ? 'Incomplet'
      : l.some((x) => x.etat === 'Estimé')
        ? 'Estimé'
        : l[0].etat,
  ];
}
export function bilans(photo: PhotoBilan, autre?: PhotoBilan): Rapport[] {
  const lots = preparer(photo);
  const annees = [
    { year: photo.year, lots },
    ...(autre ? [{ year: autre.year, lots: preparer(autre) }] : []),
  ];
  const periode = annees.map((a) => a.year).join(' / ');
  const tableaux = (indic: (l: Groupe) => Cellule[], champs: string[], eco: boolean): Tableau[] => [
    {
      titre: 'Synthèse annuelle',
      colonnes: ['Année', 'Filière', ...champs],
      lignes: annees.flatMap((a) => grouper(a.lots, filiere).map(([f, g]) => [a.year, f, ...indic(g)])),
    },
    {
      titre: (eco ? 'Évolution par mois de clôture' : 'Comparaison des bâtiments') + ' · ' + photo.year,
      colonnes: [eco ? 'Mois' : 'Bâtiment', 'Filière', ...(eco ? [] : ['Espèce']), ...champs],
      lignes: grouper(lots, (l) =>
        JSON.stringify([eco ? l.closed.slice(0, 7) : l.building, l.kind, eco ? null : l.species]),
      ).map(([, g]) => {
        const l = g[0];
        return [
          eco ? l.closed.slice(0, 7) : l.building,
          filiere(l),
          ...(eco ? [] : [l.species]),
          ...indic(g),
        ];
      }),
    },
    {
      titre: 'Détail par lot · ' + photo.year,
      colonnes: ['Lot', 'Filière', 'Espèce', 'Bâtiment', 'Clôture', ...champs.slice(1)],
      lignes: lots.map((l) => [
        l.label,
        filiere(l),
        l.species,
        l.building,
        l.closed.split('-').reverse().join('/'),
        ...indic([l]).slice(1),
      ]),
    },
  ];
  const note =
    'Lots classés par année de clôture en Martinique. Le tiret indique une valeur indisponible ou sans objet.';
  return [
    {
      titre: 'Bilan de production · ' + periode,
      note,
      tableaux: tableaux(
        production,
        ['Lots', 'Initial', 'Livrés', 'Livrés (%)', 'Pertes', 'Mortalité (%)', 'Poids (kg)', 'Kg / livré'],
        false,
      ),
    },
    {
      titre: 'Bilan économique · ' + periode,
      note:
        note +
        ' SICA : résultat sur charges suivies, aliment valorisé TTC si consommations. Estimé si tarifs du lot non figés ou charges proposées. Hors bilan comptable. Vente directe : CA facturé seul.',
      tableaux: tableaux(
        economie,
        ['Lots', 'CA (€)', 'Charges (€)', 'Résultat (€)', 'Marge (%)', '€ / livré', '€ / kg', 'Base'],
        true,
      ),
    },
  ];
}
export function afficher(v: Cellule) {
  return typeof v === 'number'
    ? v.toLocaleString('fr-FR', { maximumFractionDigits: 2 }).replace(/[\u202f\u00a0]/g, ' ')
    : (v ?? '—');
}
