import { supabase } from "../supabaseClient";
import { chargerPages } from "../volailles/chargerPages";
import {
  calculerRationPoissons,
  trierSuivisPoissons,
  type SuiviPoissons,
} from "../aquaponie/poissons";

export async function indicateursAteliers(today: string) {
  const [bassins, eau, cultures, recoltes, lots, suivis] = await Promise.all([
    supabase.from("aquaponie_basins").select("fish_count"),
    supabase
      .from("aquaponie_water_measures")
      .select("measure_date")
      .order("measure_date", { ascending: false })
      .limit(1),
    supabase.from("aquaponie_cultures").select("status,expected_harvest_at"),
    supabase
      .from("aquaponie_harvests")
      .select("harvest_date")
      .order("harvest_date", { ascending: false })
      .limit(1),
    supabase.from("aquaponie_fish_lots").select("id"),
    chargerPages<SuiviPoissons>((a, b) =>
      supabase
        .from("aquaponie_fish_observations")
        .select("*")
        .order("id")
        .range(a, b),
    ).catch(() => null),
  ]);
  const population = bassins.data?.length
    ? bassins.data.reduce((n, b) => n + Number(b.fish_count), 0)
    : null;
  const derniers = new Map(
    trierSuivisPoissons(suivis ?? [])
      .reverse()
      .map((s) => [s.lot_id, s]),
  );
  const mesures = lots.data?.map((l) => derniers.get(l.id)) ?? [];
  const poids = mesures.map((m) =>
    m
      ? calculerRationPoissons(Number(m.quantity), Number(m.unit_weight_g))
          ?.biomasseKg
      : undefined,
  );
  // Ne pas extrapoler une pesée partielle à l'ensemble des bassins.
  const biomasse =
    mesures.length &&
    poids.every((v) => v != null) &&
    mesures.reduce((n, m) => n + Number(m?.quantity), 0) === population
      ? poids.reduce<number>((n, v) => n + (v ?? 0), 0)
      : null;
  const actives = cultures.data?.filter((c) => c.status !== "recolte");
  return {
    population,
    biomasse,
    eau: eau.data?.[0]?.measure_date,
    actives: actives?.length,
    prochaine: actives
      ?.map((c) => c.expected_harvest_at)
      .filter((d) => d && d >= today)
      .sort()[0],
    derniere: recoltes.data?.[0]?.harvest_date,
    erreur:
      !suivis || [bassins, eau, cultures, recoltes, lots].some((r) => r.error),
  };
}
