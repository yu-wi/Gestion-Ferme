import { instantMesureEau, type MesureAnalyseEau } from './analyseEau.ts';
import { champsSeuilsEau, lireSeuilsEau, type SeuilsEau } from './seuilsEau.ts';
export function seuilsEnregistres(rows: { key: string; value: string }[]) {
  const valeurs = lireSeuilsEau(rows);
  const actifs: Partial<SeuilsEau> = {};
  for (const { champ, key } of champsSeuilsEau)
    if (rows.some((r) => r.key === key)) actifs[champ] = valeurs[champ];
  return actifs;
}
export function cible(m: MesureAnalyseEau) {
  return m.target_type === 'cuve' || (!m.target_type && m.tank_id)
    ? 'cuve:' + (m.tank_id ?? '')
    : 'bassin:' + (m.basin_id ?? '');
}
// Les mesures sont déjà triées par date et heure décroissantes.
export function derniersReleves(mesures: MesureAnalyseEau[], point: string, seuils: Partial<SeuilsEau>) {
  const lignes = mesures.filter((m) => cible(m) === point);
  return (['temperature_c', 'ph', 'conductivity'] as const).map((key) => {
    const mesure = lignes.find((m) => m[key] != null && Number.isFinite(Number(m[key])));
    const valeur = mesure ? Number(mesure[key]) : null;
    const seuil = key === 'temperature_c' ? undefined : seuils[key];
    return { key, mesure, valeur, seuil, bas: valeur !== null && seuil !== undefined && valeur < seuil };
  });
}
export function rappelsEau(
  mesures: MesureAnalyseEau[],
  point: string,
  seuils: Partial<SeuilsEau>,
  now: number,
) {
  const messages = derniersReleves(mesures, point, seuils)
    .filter((v) => v.bas)
    .map(
      (v) =>
        (v.key === 'ph' ? 'pH' : 'Conductivité') + ' sous le seuil de ' + v.seuil?.toLocaleString('fr-FR'),
    );
  const m = mesures.find((m) => cible(m) === point);
  const date = m && instantMesureEau(m.measure_date, m.measure_time);
  if (
    point.startsWith('bassin:') &&
    date != null &&
    seuils.delaiHeures !== undefined &&
    now - date > seuils.delaiHeures * 3600000
  )
    messages.push('Dernier relevé de plus de ' + seuils.delaiHeures + ' h');
  return messages;
}

export const toNumberOrNull = (value: string) => {
  if (value.trim() === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

export const statutBassin: Record<string, string> = {
  stable: 'Stable',
  surveillance: 'À surveiller',
  probleme: 'Problème',
};
