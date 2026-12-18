export type EspeceSica = 'poulet' | 'pintade';
export type LotAvecEspece = {species?: string | null; espece?: string | null};

export function especeSica(lot: LotAvecEspece): EspeceSica | undefined {
  for (const valeur of [lot.species, lot.espece]) {
    const cle = valeur?.trim().toLowerCase().replace(/s$/, '');
    if (cle === 'poulet' || cle === 'pintade') return cle;
  }
}

export function libelleSica(lot: LotAvecEspece) {
  const espece = especeSica(lot);
  return espece === 'poulet' ? 'Poulets' : espece === 'pintade' ? 'Pintades' : 'Espèce non renseignée';
}

export function filtreSica(lot: LotAvecEspece, filtre: string) {
  return !filtre || (especeSica(lot) ?? 'inconnue') === filtre;
}

export function erreurEspece(error: {code?:string;message?:string}, defaut:string) {
  return ['PGRST204','42703'].includes(error.code ?? '') && error.message?.includes('species')
    ? 'Colonne espèce absente. Exécutez supabase/espece-sica.sql dans Supabase.'
    : defaut;
}
