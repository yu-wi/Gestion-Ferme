-- Après archives-volailles.sql. Ne recalcule aucune photographie existante.
begin;
alter table public.lots_volailles
  add column if not exists species text
  constraint lots_volailles_species_check check (species in ('poulet', 'pintade'));
-- Barèmes de valorisationInventaire.ts, interpolation linéaire en grammes.
create or replace function public.poultry_unit_value(profile text, age_days int)
returns numeric language sql immutable strict set search_path='' as $$
 with points as (
 select (i-1)*7 as d,g from unnest(case (case when profile='sica_pintade' then 'pintade' else profile end)
 when 'sica' then array[40,160,380,700,1000,1300,1550,1750,1900,2000,2100]
 when 'poulet' then array[40,160,380,700,1000,1300,1550,1750,1900,2000,2000]
 when 'pintade' then array[30,80,170,300,450,620,780,920,1040,1150,1240,1300,1360]
 end) with ordinality t(g,i)
 union all select 90,1400 where profile in ('pintade','sica_pintade')
 ), segments as (select d,g,lead(d) over(order by d) nd,lead(g) over(order by d) ng from points)
 select round((g+coalesce((ng-g)::numeric*(age_days-d)/(nd-d),0)) *
 (case profile when 'sica_pintade' then 6.87 when 'sica' then 3.5 when 'poulet' then 8.5 else 11 end)/1000,8)
 from segments where d<=greatest(age_days,0) order by d desc limit 1
$$;

create or replace function public.capture_poultry_year() returns void
language plpgsql security definer set search_path='' as $$
declare
 cutoff date := date_trunc('year',statement_timestamp() at time zone 'America/Martinique')::date - 1;
 y int := extract(year from cutoff);
begin
 if not exists(select from public.poultry_archive_start where first_year<=y)
 or exists(select from public.poultry_year_inventory where year=y) then return; end if;
 with movements as (
  select lower(trim(feed_type)) label,quantite_kg::numeric kg from public.livraisons_aliment where date<=cutoff
  union all
  select lower(trim(feed_type)),-quantite_kg::numeric from public.consommations_aliment where date<=cutoff
 ), stock as (
  select 'Aliments' as category,label,round(greatest(sum(kg),0)/25,2) quantity,
   (select feed_price_ht::numeric from public.feed_reference where lower(trim(feed_type))=m.label
    and feed_price_ht is not null order by age_min_days desc,feed_price_ht desc limit 1) price
  from movements m group by label
  union all
  select case when species='pintade' then 'SICA Madras · pintade' else 'SICA Madras' end,nom,greatest(coalesce(sujets_restants,quantite),0),
   public.poultry_unit_value(case when species='pintade' then 'sica_pintade' else 'sica' end,cutoff-date_arrivee::date)
  from public.lots_volailles where is_active is not false and date_arrivee<=cutoff
  union all
  select 'Vente directe · '||species,name,greatest(coalesce(remaining_quantity,initial_quantity),0),
   public.poultry_unit_value(species,cutoff-arrival_date)
  from public.direct_sale_lots where status<>'termine' and arrival_date<=cutoff
 ), lines as (select *,round(quantity*price,2) amount from stock where quantity>0)
 insert into public.poultry_year_inventory(year,items,total)
 select y,coalesce(jsonb_agg(to_jsonb(l) order by category,label),'[]'),
 case when count(*)=count(amount) then coalesce(sum(amount),0) end from lines l
 on conflict do nothing;
end $$;
revoke execute on function public.capture_poultry_year() from public,anon,authenticated;

notify pgrst, 'reload schema';
commit;
