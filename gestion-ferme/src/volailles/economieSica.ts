import type { LotComparaison } from './ComparaisonLots';
import { bilanProduction } from './comparaisonLots.ts';
import { jourMs } from '../climat/exposition.ts';
export type LotEco = LotComparaison & {
  ca: number | null;
  charges: number;
  postes: { type_charge: string; montant: number }[];
  propositions: number;
};
export const indicateurs = {
  ca: 'Chiffre d’affaires',
  charges: 'Charges',
  resultat: 'Résultat net calculé',
  taux: 'Taux de marge',
  margeKg: 'Marge / kg livré',
  margeSujet: 'Marge / sujet livré',
  margeInitial: 'Marge / sujet initial',
  caMoyen: 'CA moyen / lot',
  resultatMoyen: 'Résultat moyen / lot',
  alimentKg: 'Aliment / kg livré',
  mortalite: 'Mortalité',
  poidsMoyen: 'Poids moyen livré',
  duree: 'Durée moyenne',
  consommation: 'Aliment consommé',
  ratioAliment: 'Aliment / poids livré',
  aliment: 'Coût alimentaire',
};
export type Indice = keyof typeof indicateurs;
export const unite = (k: Indice) =>
  (
    ({
      mortalite: '%',
      taux: '%',
      duree: 'j',
      consommation: 'kg',
      poidsMoyen: 'kg',
      ratioAliment: 'kg/kg',
    }) as Partial<Record<Indice, string>>
  )[k] ?? '€';
export const evolutions: Indice[] = [
  'margeSujet',
  'margeInitial',
  'margeKg',
  'taux',
  'resultat',
  'alimentKg',
  'ca',
];
export function bilan(lots: LotEco[]) {
  const prod = bilanProduction(lots);
  const somme = (k: 'ca' | 'aliment' | 'consommation' | 'resultat' | 'charges') =>
    lots.length && lots.every((l) => l[k] != null) ? lots.reduce((s, l) => s + Number(l[k]), 0) : null;
  const ca = somme('ca'),
    charges = somme('charges'),
    resultat = somme('resultat'),
    consommation = somme('consommation');
  const div = (v: number | null, n: number | null) => (v !== null && n && n > 0 ? v / n : null);
  const durees = lots.map((l) => (l.dateFin ? (Date.parse(l.dateFin) - Date.parse(l.date)) / jourMs : NaN));
  const taux = div(resultat, ca);
  return {
    ...prod,
    ca,
    charges,
    resultat,
    consommation,
    aliment: somme('aliment'),
    taux: taux === null ? null : taux * 100,
    margeKg: div(resultat, prod.poids),
    margeInitial: div(resultat, prod.initial),
    caMoyen: div(ca, lots.length),
    resultatMoyen: div(resultat, lots.length),
    ratioAliment: div(consommation, prod.poids),
    duree: durees.every((d) => Number.isFinite(d) && d >= 0)
      ? div(
          durees.reduce((s, d) => s + d, 0),
          lots.length,
        )
      : null,
  };
}
export type Bilan = ReturnType<typeof bilan>;
export function grouper<T>(lots: T[], cle: (l: T) => string) {
  const map = new Map<string, T[]>();
  for (const lot of lots) {
    const k = cle(lot);
    const g = map.get(k) ?? [];
    g.push(lot);
    map.set(k, g);
  }
  return [...map.entries()];
}
export function chronologie(lots: LotEco[], mode: string) {
  const dates = lots
    .filter((l) => l.dateFin && Number.isFinite(Date.parse(l.dateFin)))
    .sort((a, b) => a.dateFin!.localeCompare(b.dateFin!));
  return grouper(dates, (l) => {
    const date = l.dateFin!,
      annee = date.slice(0, 4);
    if (mode === 'Année') return annee + '-01-01';
    if (mode === 'Trimestre')
      return (
        annee + '-' + String(1 + 3 * Math.floor((Number(date.slice(5, 7)) - 1) / 3)).padStart(2, '0') + '-01'
      );
    if (mode === 'Mois') return date.slice(0, 7) + '-01';
    return l.id;
  }).map(([k, g]) => ({ x: Date.parse(mode === 'Lot' ? g[0].dateFin! : k), lots: g, mesures: bilan(g) }));
}
export function simuler(b: Bilan, v: number[]) {
  const [prixAliment, mortalite, poids, vente, consommation] = v;
  if (
    b.resultat === null ||
    b.ca === null ||
    b.aliment === null ||
    b.mortalite === null ||
    !b.livres ||
    !b.poids ||
    v.some((x) => !Number.isFinite(x)) ||
    [prixAliment, poids, vente, consommation].some((x) => x < -100)
  )
    return null;
  const livres = b.livres - (b.initial * mortalite) / 100;
  if (livres < 0 || mortalite + b.mortalite < 0 || mortalite + b.mortalite > 100 || livres > b.initial)
    return null;
  const recettes = b.ca * (livres / b.livres) * (1 + poids / 100) * (1 + vente / 100);
  const cout = b.aliment * (1 + prixAliment / 100) * (1 + consommation / 100);
  return b.resultat + (recettes - b.ca) - (cout - b.aliment);
}

export const minimiser: Indice[] = ['charges', 'alimentKg', 'mortalite', 'ratioAliment', 'consommation'];
