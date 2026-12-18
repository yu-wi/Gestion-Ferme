import { cycle, jourMs, type SourceClimat, type Historique, type Jour } from './exposition.ts';

const champs = {
  moy: 'temperature_2m_mean',
  min: 'temperature_2m_min',
  max: 'temperature_2m_max',
  pluie: 'precipitation_sum',
  vent: 'wind_speed_10m_max',
};
const nombre = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
// L'humidité est moyennée sur les 24 heures locales. La Martinique ne change pas d'heure.
export function decoder(data: {
  daily: Record<string, unknown[]>;
  hourly: { time: string[]; relative_humidity_2m: unknown[] };
}) {
  const out: Historique = new Map();
  const heures = new Map<string, number[]>();
  data.hourly.time.forEach((t, i) => {
    const h = nombre(data.hourly.relative_humidity_2m[i]);
    const d = t.slice(0, 10);
    if (h !== null) heures.set(d, [...(heures.get(d) ?? []), h]);
  });
  data.daily.time.forEach((date, i) => {
    if (typeof date !== 'string') return;
    const h = heures.get(date);
    const row = Object.fromEntries(
      Object.entries(champs).map(([k, v]) => [k, nombre(data.daily[v]?.[i])]),
    ) as Jour;
    row.humidite = h?.length === 24 ? h.reduce((a, b) => a + b, 0) / 24 : null;
    if (Object.values(row).some(Number.isFinite)) out.set(date, row);
  });
  return out;
}
export const sainteLuce: SourceClimat = {
  id: 'openmeteo:14.4685:-60.9214:v1',
  async charger(debut, fin, signal) {
    const query = new URLSearchParams({
      latitude: '14.4685',
      longitude: '-60.9214',
      timezone: 'America/Martinique',
      daily: Object.values(champs).join(','),
      hourly: 'relative_humidity_2m',
      start_date: debut,
      end_date: fin,
    });
    const res = await fetch('https://archive-api.open-meteo.com/v1/archive?' + query, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
    });
    if (!res.ok) throw new Error('Archives météo indisponibles');
    return decoder(await res.json());
  },
};

// Cache par source et journée, sans identifiant de lot ni donnée économique.
export async function historique(dates: string[], source: SourceClimat, signal: AbortSignal) {
  const jours: Historique = new Map();
  let persistant = true,
    erreur = false;
  const cle = (d: string) => 'ferme:climat:' + source.id + ':' + d;
  const manquants = [...new Set(dates)].sort().filter((d) => {
    try {
      const j = JSON.parse(localStorage.getItem(cle(d)) || 'null');
      if (j && [j.moy, j.min, j.max, j.pluie, j.vent, j.humidite].every(Number.isFinite)) {
        jours.set(d, j);
        return false;
      }
    } catch {
      persistant = false;
    }
    return true;
  });
  for (let i = 0; i < manquants.length;) {
    signal.throwIfAborted();
    const debut = manquants[i++];
    while (
      i < manquants.length &&
      Date.parse(manquants[i]) - Date.parse(manquants[i - 1]) === jourMs &&
      Date.parse(manquants[i]) - Date.parse(debut) < 365 * jourMs
    )
      i++;
    const fin = manquants[i - 1];
    try {
      const bloc = await source.charger(debut, fin, signal);
      for (const d of cycle(debut, fin)) {
        const j = bloc.get(d);
        if (!j) continue;
        jours.set(d, j);
        if (Object.values(j).every(Number.isFinite))
          try {
            localStorage.setItem(cle(d), JSON.stringify(j));
          } catch {
            persistant = false;
          }
      }
    } catch {
      signal.throwIfAborted();
      erreur = true;
      break;
    }
  }
  return { jours, persistant, erreur };
}
