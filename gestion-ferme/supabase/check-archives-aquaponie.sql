-- Lecture seule. Comparer les résultats avant et après activation, en dehors de toute saisie.
select (now() at time zone 'America/Martinique')::date as date_locale,
 (select sum(fish_count) from public.aquaponie_basins) as effectif_bassins,
 (select sum(water_current_l) from public.aquaponie_basins) as litres_bassins,
 (select sum(water_current_l) from public.aquaponie_tanks) as litres_cuves,
 (select count(*) from public.aquaponie_cultures where status<>'recolte') as cultures_actives,
 (select sum(quantity) from public.aquaponie_water_additions) as apports_eau_l;
select product_name,unit,sum(quantity) from public.aquaponie_product_additions group by 1,2 order by 1,2;
with last_obs as (
 select distinct on (lot_id) * from public.aquaponie_fish_observations
 order by lot_id,observed_on desc,created_at desc,id
) select lot_id,quantity,unit_weight_g,quantity*unit_weight_g/1000 as biomasse_kg from last_obs order by lot_id;

-- Empreintes des lignes sources par exercice. Les références nulles sont facultatives.
with e as (
 select 'mesures' source,measure_date d,id,to_jsonb(x) j from public.aquaponie_water_measures x
 union all select 'produits',addition_date,id,to_jsonb(x) from public.aquaponie_product_additions x
 union all select 'eau',addition_date,id,to_jsonb(x) from public.aquaponie_water_additions x
 union all select 'poissons',observed_on,id,to_jsonb(x) from public.aquaponie_fish_observations x
 union all select 'cultures',planted_at,id,to_jsonb(x) from public.aquaponie_cultures x
 union all select 'recoltes',harvest_date,id,to_jsonb(x) from public.aquaponie_harvests x
)
select extract(year from d) exercice,source,count(*) lignes,count(distinct id) identifiants,
 md5(string_agg(md5(j::text),'' order by id)) empreinte,
 count(*) filter(where
 (j->>'basin_id' is not null and not exists(select from public.aquaponie_basins b where b.id=(j->>'basin_id')::uuid)) or
 (j->>'tank_id' is not null and not exists(select from public.aquaponie_tanks t where t.id=(j->>'tank_id')::uuid)) or
 (j->>'culture_id' is not null and not exists(select from public.aquaponie_cultures c where c.id=(j->>'culture_id')::uuid)) or
 (j->>'lot_id' is not null and not exists(select from public.aquaponie_fish_lots l where l.id=(j->>'lot_id')::uuid))) references_invalides
from e group by 1,2 order by 1,2;
