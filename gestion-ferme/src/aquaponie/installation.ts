export const capacites = [
  { key: 'aquaponie_nft', label: 'Places NFT', initial: '440' },
  { key: 'aquaponie_pots', label: 'Pots de culture', initial: '144' },
] as const;
export const fonctions = [
  { key: 'aquaponie_b1_fonction', code: 'B1', initial: 'Reproducteurs' },
  { key: 'aquaponie_b2_fonction', code: 'B2', initial: 'Pré-grossissement' },
  { key: 'aquaponie_b3_fonction', code: 'B3', initial: 'Grossissement' },
  { key: 'aquaponie_b4_fonction', code: 'B4', initial: 'Juvéniles' },
] as const;
export type Installation = Record<string, string>;
export function lireInstallation(rows: { key: string; value: string }[]): Installation {
  const valeurs = new Map(rows.map((r) => [r.key, r.value]));
  return Object.fromEntries(
    [...capacites, ...fonctions].map((c) => [c.key, valeurs.get(c.key) ?? c.initial]),
  );
}
export function nombrePlaces(value?: string) {
  return value && /^\d+$/.test(value.trim()) && Number.isSafeInteger(Number(value)) ? Number(value) : null;
}
export function fonctionBassin(name: string, installation?: Installation) {
  const code = name
    ?.trim()
    .toUpperCase()
    .match(/^(?:BASSIN[\s-]*)?B[\s-]*0*([1-4])\b/)?.[1];
  const champ = fonctions.find((f) => f.code === 'B' + code);
  return champ ? installation?.[champ.key]?.trim() || null : null;
}
export function lignesInstallation(form: Installation) {
  return [...capacites, ...fonctions].map((c) => {
    const label = 'label' in c ? c.label : 'Fonction du bassin ' + c.code;
    let value = form[c.key].trim();
    if ('label' in c) {
      const n = nombrePlaces(value);
      if (n === null) throw new Error(label + ' · Indiquez un nombre entier positif ou nul.');
      value = String(n);
    }
    return { key: c.key, label, value, category: 'aquaponie' };
  });
}
