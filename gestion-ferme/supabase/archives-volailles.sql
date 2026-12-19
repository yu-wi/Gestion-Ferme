-- Exécuter avec le propriétaire de la base, pg_cron activé (UTC).
begin;
alter table public.lots_volailles
  add column if not exists species text
  constraint lots_volailles_species_check check (species in ('poulet', 'pintade'));
alter table public.lots_volailles add column if not exists poultry_closed_on date;
alter table public.direct_sale_lots add column if not exists poultry_closed_on date;

-- Même convention que Volailles.tsx. Ne pas déduire une date du seul âge.
update public.lots_volailles l set poultry_closed_on = (
 select max(date) from public.livraisons_volailles where lot_id=l.id
) where not is_active and poultry_closed_on is null;

-- Vente directe : seulement si les mouvements datés expliquent tout l'effectif.
with mouvements as (
 select lot_id, delivery_date as jour, quantity_delivered as n from public.direct_sale_deliveries
 union all select lot_id, date, quantity from public.direct_sale_mortalities
), bilan as (
 select lot_id,max(jour) jour,sum(n) n from mouvements group by lot_id
)
update public.direct_sale_lots l set poultry_closed_on=b.jour from bilan b
where l.id=b.lot_id and l.status='termine' and l.poultry_closed_on is null
 and l.remaining_quantity=0 and b.n=l.initial_quantity;

create or replace function public.poultry_stamp_close() returns trigger
language plpgsql set search_path='' as $$
declare today_local date := (statement_timestamp() at time zone 'America/Martinique')::date;
begin
 if tg_table_name='lots_volailles' then
   if new.is_active is not false then new.poultry_closed_on:=null;
   elsif tg_op='INSERT' or old.is_active is not false then
     select coalesce(max(date),today_local) into new.poultry_closed_on
     from public.livraisons_volailles where lot_id=new.id;
   end if;
 else
   if new.status<>'termine' then new.poultry_closed_on:=null;
   elsif tg_op='INSERT' or old.status<>'termine' then
     new.poultry_closed_on:=today_local;
   end if;
 end if;
 return new;
end $$;
create or replace trigger poultry_close before insert or update on public.lots_volailles
 for each row execute function public.poultry_stamp_close();
create or replace trigger poultry_close before insert or update on public.direct_sale_lots
 for each row execute function public.poultry_stamp_close();

create or replace view public.poultry_archives with (security_invoker=true) as
select * from (
 select id,nom as label,'sica' as kind,poultry_closed_on from public.lots_volailles where is_active=false
 union all
 select id,name,'direct',poultry_closed_on from public.direct_sale_lots where status='termine'
) x where poultry_closed_on < date_trunc('year',now() at time zone 'America/Martinique')::date;
grant select on public.poultry_archives to authenticated;

create table if not exists public.poultry_year_inventory(
 year integer primary key, captured_at timestamptz not null default clock_timestamp(),
 items jsonb not null, total numeric
);
alter table public.poultry_year_inventory enable row level security;
revoke all on public.poultry_year_inventory from public, anon, authenticated;
grant select on public.poultry_year_inventory to authenticated;
drop policy if exists read_year_inventory on public.poultry_year_inventory;
do $$
begin
 if to_regprocedure('public.is_active_app_user()') is not null then
   create policy read_year_inventory on public.poultry_year_inventory for select to authenticated using(public.is_active_app_user());
 else
   create policy read_year_inventory on public.poultry_year_inventory for select to authenticated using(true);
 end if;
end $$;

-- Première année éligible conservée même en cas de réinstallation.
create table if not exists public.poultry_archive_start(
 singleton boolean primary key check(singleton), first_year int not null
);
revoke all on public.poultry_archive_start from public,anon,authenticated;
insert into public.poultry_archive_start values(true,extract(year from now() at time zone 'America/Martinique'))
on conflict do nothing;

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

-- Si cron est en retard, figer avant la première écriture qui changerait le stock.
create or replace function public.guard_poultry_inventory() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 perform public.capture_poultry_year();
 return null;
end $$;
revoke execute on function public.guard_poultry_inventory() from public,anon,authenticated;
do $$
declare tab text;
begin
 foreach tab in array array['lots_volailles','direct_sale_lots','livraisons_aliment','consommations_aliment','feed_reference']
 loop
 execute format('create or replace trigger guard_year before insert or update or delete or truncate on public.%I
 for each statement execute function public.guard_poultry_inventory()',tab);
 end loop;
end $$;
select cron.schedule('poultry-year-martinique','0 4 1 1 *','select public.capture_poultry_year()');
notify pgrst,'reload schema';
commit;
