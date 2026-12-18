export function indicateursComparaison(lot: {
  resultat: number | null; aliment: number | null; livres: number; poids: number;
  morts: number; initial: number; consommation: number | null;
}) {
  return {
    margeSujet: lot.livres > 0 && lot.resultat !== null ? lot.resultat / lot.livres : null,
    alimentKg: lot.poids > 0 && lot.aliment !== null ? lot.aliment / lot.poids : null,
    mortalite: lot.initial > 0 ? lot.morts / lot.initial * 100 : null,
    consommation: lot.consommation,
    ratioAliment: lot.poids > 0 && lot.consommation !== null ? lot.consommation / lot.poids : null,
  };
}

export type IndicateursComparaison = ReturnType<typeof indicateursComparaison>;
export function comparerMesures(a: number | null, b: number | null, croissant: boolean) {
  if (a === null) return b === null ? 0 : 1;
  if (b === null) return -1;
  return croissant ? a - b : b - a;
}

export function selectionnerLotsRecents<T extends { id: string; date: string; dateFin?: string | null }>(lots: T[], limite: number | null): T[] {
  const dateTri = (lot: T) => lot.dateFin || lot.date;
  const tries = [...lots].sort((a, b) => dateTri(b).localeCompare(dateTri(a)) || a.id.localeCompare(b.id));
  return limite === null ? tries : tries.slice(0, limite);
}

type DonneesProduction = Parameters<typeof indicateursComparaison>[0];
export type MesureProduction = 'mortalite' | 'margeSujet' | 'alimentKg' | 'poidsMoyen' | 'livraison';

// Un coût ou un résultat incomplet ne doit pas être dilué dans le volume du bâtiment.
export function bilanProduction(lots: DonneesProduction[]) {
  const somme = (key: keyof DonneesProduction) => lots.reduce((n, l) => n + Number(l[key]), 0);
  const initial = somme('initial'),
    morts = somme('morts'),
    livres = somme('livres'),
    poids = somme('poids');
  const mesures = indicateursComparaison({
    initial,
    morts,
    livres,
    poids,
    consommation: null,
    resultat: lots.every((l) => l.resultat !== null) ? somme('resultat') : null,
    aliment: lots.every((l) => l.aliment !== null) ? somme('aliment') : null,
  });
  return {
    initial,
    morts,
    livres,
    poids,
    ...mesures,
    livraison: initial > 0 ? (livres / initial) * 100 : null,
    poidsMoyen: livres > 0 && poids > 0 ? poids / livres : null,
  };
}

export function grouperBatiments<T extends DonneesProduction & { batiment: string; espece?: string }>(
  lots: T[],
) {
  const groupes = new Map<string, T[]>();
  for (const lot of lots) {
    const cle = JSON.stringify([lot.batiment?.trim() || '', lot.espece || '']);
    const groupe = groupes.get(cle) ?? [];
    groupe.push(lot);
    groupes.set(cle, groupe);
  }
  return Array.from(groupes, ([id, lignes]) => ({
    id,
    nom: lignes[0].batiment?.trim() || 'Bâtiment non renseigné',
    espece: lignes[0].espece,
    lignes,
    bilan: bilanProduction(lignes),
  })).sort((a, b) => a.nom.localeCompare(b.nom, 'fr', { numeric: true }));
}
