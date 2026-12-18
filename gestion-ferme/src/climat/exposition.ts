export type Jour = {
  moy: number | null;
  min: number | null;
  max: number | null;
  humidite: number | null;
  pluie: number | null;
  vent: number | null;
};
export type Historique = Map<string, Jour>;
export type SourceClimat = {
  id: string;
  charger: (debut: string, fin: string, signal: AbortSignal) => Promise<Historique>;
};
export type ReferencePhase = { feed_type: string; age_min_days: number; age_max_days: number };
export const jourMs = 86400000;
export const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export function cycle(debut: string, fin?: string | null) {
  if (!fin || !debut) return [];
  const n = (Date.parse(fin) - Date.parse(debut)) / jourMs;
  if (!Number.isInteger(n) || n < 0) return [];
  return Array.from({ length: n + 1 }, (_, i) => iso(Date.parse(debut) + i * jourMs));
}
export function exposition(dates: string[], meteo: Historique, seuils: number[]) {
  const serie = (key: keyof Jour) =>
    dates.map((d) => meteo.get(d)?.[key]).filter((n): n is number => Number.isFinite(n));
  const mesure = (key: keyof Jour, fn: (v: number[]) => number) => {
    const v = serie(key);
    return v.length && v.length === dates.length ? fn(v) : null;
  };
  const somme = (v: number[]) => v.reduce((a, b) => a + b, 0);
  const moyenne = (v: number[]) => somme(v) / v.length;
  return {
    moy: mesure('moy', moyenne),
    min: mesure('min', (v) => Math.min(...v)),
    max: mesure('max', (v) => Math.max(...v)),
    humidite: mesure('humidite', moyenne),
    pluie: mesure('pluie', somme),
    vent: mesure('vent', (v) => Math.max(...v)),
    jours: dates.filter((d) => {
      const j = meteo.get(d);
      return j && Object.values(j).every(Number.isFinite);
    }).length,
    chaud: seuils.map((s) => mesure('max', (v) => v.filter((t) => t > s).length)),
  };
}
export function phases(dates: string[], refs: ReferencePhase[]) {
  const groupes = new Map<string, string[]>();
  for (const [age, d] of dates.entries()) {
    const r = refs.filter(
      (x) =>
        x.age_min_days != null && x.age_max_days != null && age >= x.age_min_days && age <= x.age_max_days,
    );
    if (r.length !== 1) continue;
    const type = r[0].feed_type.toLowerCase();
    const phase = /starter|d[ée]marrage/.test(type)
      ? 'Démarrage'
      : /croissance/.test(type)
        ? 'Croissance'
        : /finition/.test(type)
          ? 'Finition'
          : null;
    if (phase) groupes.set(phase, [...(groupes.get(phase) ?? []), d]);
  }
  return groupes;
}
export const saisons = ['Carême', 'Transition avant hivernage', 'Hivernage', 'Transition avant carême'];
export function saison(dates: string[], debuts: string[]) {
  const counts = new Map<string, number>();
  for (const date of dates) {
    const md = date.slice(5);
    const i = debuts.filter((d) => d <= md).length - 1;
    const s = saisons.at(i)!;
    counts.set(s, (counts.get(s) ?? 0) + 1);
  }
  return {
    nom: counts.size > 1 ? 'Cycles mixtes' : ([...counts.keys()][0] ?? 'Cycle non daté'),
    detail: Array.from(counts, ([s, n]) => s + ' · ' + n + ' j').join(' / '),
  };
}
