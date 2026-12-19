-- Après archives-volailles.sql et inventaire-pintades-sica.sql. pg_cron en UTC.
-- Exécuter avant le 1er janvier en Martinique. Aucune reprise rétroactive.
begin;
create table if not exists public.poultry_report_start(
 singleton boolean primary key check(singleton), first_year integer not null
);
alter table public.poultry_report_start enable row level security;
revoke all on public.poultry_report_start from public,anon,authenticated;
insert into public.poultry_report_start values(true,extract(year from statement_timestamp() at time zone 'America/Martinique'))
on conflict do nothing;

create table if not exists public.poultry_year_reports(
 year integer primary key, captured_at timestamptz not null default clock_timestamp(),
 version integer not null, lots jsonb not null, prices jsonb not null, rates jsonb not null
);
alter table public.poultry_year_reports enable row level security;
revoke all on public.poultry_year_reports from public,anon,authenticated;
grant select on public.poultry_year_reports to authenticated;
drop policy if exists read_year_reports on public.poultry_year_reports;
do $$ begin
 if to_regprocedure('public.is_active_app_user()') is not null then
   create policy read_year_reports on public.poultry_year_reports for select to authenticated using(public.is_active_app_user());
 else
   create policy read_year_reports on public.poultry_year_reports for select to authenticated using(true);
 end if;
end $$;

-- Figer les agrégats par lot et tous les paramètres de calcul, sans données clients.
create or replace function public.capture_poultry_reports() returns void
language plpgsql security definer set search_path='' as $$
declare
 boundary date := date_trunc('year',statement_timestamp() at time zone 'America/Martinique')::date;
 y integer := extract(year from boundary)-1;
begin
 if exists(select from public.poultry_year_reports where year=y)
 or not exists(select from public.poultry_report_start where first_year<=y) then return; end if;
 with sica as (
   select l.* from public.lots_volailles l where not l.is_active
   and l.poultry_closed_on>=make_date(y,1,1) and l.poultry_closed_on<boundary
 ), direct as (
   select l.* from public.direct_sale_lots l where l.status='termine'
   and l.poultry_closed_on>=make_date(y,1,1) and l.poultry_closed_on<boundary
 ), sales as (
   select lot_id, sum(quantite) delivered, sum(poids) kg, jsonb_agg(jsonb_build_object('quantite',quantite)) deliveries,
     bool_or(poids is null) missing
   from public.livraisons_volailles where date<boundary and lot_id in (select id from sica) group by lot_id
 ), invoices as (
   select lot_id, sum(quantity_delivered) delivered, sum(total_weight) kg,
    bool_or(total_weight is null) missing,sum(amount_invoiced) revenue,bool_or(amount_invoiced is null) unpriced
   from public.direct_sale_deliveries where delivery_date<boundary and lot_id in (select id from direct) group by lot_id
 ), losses as (
   select lot_id,sum(nombre) deaths from public.mortalites_volailles
   where date<boundary and lot_id in (select id from sica) group by lot_id
 ), costs as (
   select lot_id,jsonb_agg(jsonb_build_object('type_charge',type_charge,'montant',montant) order by type_charge,montant) expenses
   from public.charges where lot_id in (select id from sica) group by lot_id
 ), feed as (
   select lot_id,jsonb_agg(jsonb_build_object('feed_type',feed_type,'quantite_kg',kg) order by feed_type) consumption
   from (select lot_id,feed_type,sum(quantite_kg) kg from public.consommations_aliment
    where date<boundary and lot_id in (select id from sica) group by lot_id,feed_type) f group by lot_id
 ), records as (
   select l.id::text id,'sica' kind,l.nom label,l.batiment building,l.species,
    l.poultry_closed_on closed,l.quantite initial,coalesce(m.deaths,0) deaths,coalesce(s.delivered,0) delivered,
    case when not s.missing then s.kg end kg,l.resultat_brut revenue,coalesce(s.deliveries,'[]'::jsonb) deliveries,
    coalesce(c.expenses,'[]'::jsonb) expenses,coalesce(f.consumption,'[]'::jsonb) consumption,
    t.value frozen
   from sica l left join sales s on s.lot_id=l.id left join losses m on m.lot_id=l.id
   left join costs c on c.lot_id=l.id left join feed f on f.lot_id=l.id
   left join public.app_settings t on t.category='lot_tariffs' and t.key='lot_tariffs:'||l.id::text
   union all
   select l.id::text,'direct',l.name,l.location,l.species,l.poultry_closed_on,
    l.initial_quantity,l.mortality_count,coalesce(i.delivered,0),case when not i.missing then i.kg end,
    case when not coalesce(i.unpriced,false) then coalesce(i.revenue,0) end,'[]'::jsonb,'[]'::jsonb,'[]'::jsonb,null
   from direct l left join invoices i on i.lot_id=l.id
 )
 insert into public.poultry_year_reports(year,version,lots,prices,rates)
 select y,1,coalesce(jsonb_agg(to_jsonb(r) order by closed,kind,id),'[]'),
  coalesce((select jsonb_agg(jsonb_build_object('feed_type',feed_type,'feed_price_ht',feed_price_ht) order by age_min_days) from public.feed_reference),'[]'),
  coalesce((select jsonb_agg(jsonb_build_object('key',key,'value',value) order by key)
   from public.app_settings where category='volailles' and key in
   ('poultry_collection_price_ht','poultry_collection_vat','poultry_transport_price_ht','poultry_transport_vat')),'[]')
 from records r on conflict(year) do nothing;
end $$;
revoke execute on function public.capture_poultry_reports() from public,anon,authenticated;

-- Si le planificateur tarde, capturer avant la première modification de toute source.
create or replace function public.guard_poultry_reports() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 perform public.capture_poultry_reports();
 return null;
end $$;
revoke execute on function public.guard_poultry_reports() from public,anon,authenticated;
do $$ declare t text;
begin
 foreach t in array array['lots_volailles','direct_sale_lots','livraisons_volailles','direct_sale_deliveries',
  'mortalites_volailles','direct_sale_mortalities','charges','consommations_aliment','feed_reference','app_settings']
 loop
 execute format('create or replace trigger guard_reports before insert or update or delete or truncate on public.%I
 for each statement execute function public.guard_poultry_reports()',t);
 end loop;
end $$;
select cron.schedule('poultry-reports-martinique','0 4 1 1 *','select public.capture_poultry_reports()');
notify pgrst,'reload schema';
commit;
