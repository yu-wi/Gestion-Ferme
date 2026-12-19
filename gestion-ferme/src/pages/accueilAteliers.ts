import { fonctionBassin, lireInstallation } from '../aquaponie/installation';
import type { WaterMeasure } from '../aquaponie/MesureEau';
import { trierMesuresEau } from '../aquaponie/heureMesure';
import { seuilsEnregistres } from '../aquaponie/situationEau';
import { supabase } from '../supabaseClient';
import { chargerPages } from '../volailles/chargerPages';
import { calculerRationPoissons, trierSuivisPoissons, type SuiviPoissons } from '../aquaponie/poissons';

export async function indicateursAteliers(today: string) {
  const [bassins, eau, cultures, recoltes, lots, suivis, cuves, config] = await Promise.all([
    supabase.from('aquaponie_basins').select('*').order('name'),
    chargerPages<WaterMeasure>((a, b) =>
      supabase
        .from('aquaponie_water_measures')
        .select('*')
        .order('measure_date', { ascending: false })
        .order('id')
        .range(a, b),
    ).then(
      (data) => ({ data: trierMesuresEau(data), error: null }),
      (error) => ({ data: null, error }),
    ),
    supabase.from('aquaponie_cultures').select('status,expected_harvest_at'),
    supabase
      .from('aquaponie_harvests')
      .select('harvest_date')
      .order('harvest_date', { ascending: false })
      .limit(1),
    supabase.from('aquaponie_fish_lots').select('id'),
    chargerPages<SuiviPoissons>((a, b) =>
      supabase.from('aquaponie_fish_observations').select('*').order('id').range(a, b),
    ).catch(() => null),
    supabase.from('aquaponie_tanks').select('id,name').order('name'),
    supabase.from('app_settings').select('key,value').eq('category', 'aquaponie'),
  ]);
  const installation = config.error ? undefined : lireInstallation(config.data ?? []);
  let seuils;
  try {
    if (!config.error) seuils = seuilsEnregistres(config.data ?? []);
  } catch {
    seuils = undefined;
  }
  const reservoirs = cuves.data as { id: string; name: string }[] | null;
  const liste = bassins.data as
    | {
        id: string;
        name: string;
        fish_count: number;
        species: string;
        status: string;
        water_current_l: number | null;
        water_capacity_l: number | null;
        notes: string | null;
      }[]
    | null;
  const points = [
    ...(liste ?? []).map((b) => ({ id: 'bassin:' + b.id, name: 'Bassin · ' + b.name })),
    { id: 'bassin:', name: 'Tous les bassins' },
    ...(reservoirs ?? []).map((c) => ({ id: 'cuve:' + c.id, name: 'Cuve · ' + c.name })),
    { id: 'cuve:', name: 'Toutes les cuves' },
  ];
  const population = bassins.data?.length ? bassins.data.reduce((n, b) => n + Number(b.fish_count), 0) : null;
  const derniers = new Map(
    trierSuivisPoissons(suivis ?? [])
      .reverse()
      .map((s) => [s.lot_id, s]),
  );
  const mesures = lots.data?.map((l) => derniers.get(l.id)) ?? [];
  function biomassePour(lignes: typeof mesures, n: number | null) {
    if (!lignes.length || lignes.reduce((s, m) => s + Number(m?.quantity), 0) !== n) return null;
    let total = 0;
    for (const m of lignes) {
      const ration = m && calculerRationPoissons(Number(m.quantity), Number(m.unit_weight_g));
      if (!ration) return null;
      total += ration.biomasseKg;
    }
    return total;
  }
  const biomasse = biomassePour(mesures, population);
  const bassinsDetails = liste?.map((b) => {
    const kg = biomassePour(
      mesures.filter((m) => m?.basin_id === b.id),
      b.fish_count,
    );
    return {
      ...b,
      fonction: fonctionBassin(b.name, installation),
      kg,
      poids: kg !== null && b.fish_count > 0 ? (kg * 1000) / b.fish_count : null,
    };
  });
  const actives = cultures.data?.filter((c) => c.status !== 'recolte');
  return {
    population,
    installation,
    points,
    bassinsDetails,
    cuves: reservoirs,
    mesures: eau.data,
    seuils,
    biomasse,
    eau: eau.data?.[0]?.measure_date,
    actives: actives?.length,
    prochaine: actives
      ?.map((c) => c.expected_harvest_at)
      .filter((d) => d && d >= today)
      .sort()[0],
    derniere: recoltes.data?.[0]?.harvest_date,
    erreur: !suivis || !seuils || [cuves, bassins, eau, cultures, recoltes, lots].some((r) => r.error),
  };
}
