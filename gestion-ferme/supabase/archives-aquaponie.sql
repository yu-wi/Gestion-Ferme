-- SQL Editor, propriétaire. Prérequis dans ARCHIVES-AQUAPONIE.md. pg_cron UTC.
begin;
do $$ begin
 if coalesce(current_setting('cron.timezone',true),'UTC') not in ('GMT','UTC','Etc/UTC','Etc/GMT') then
 raise exception 'Le planificateur pg_cron doit être en UTC comme pour Volailles.';
 end if;
end $$;
create table if not exists public.aquaponie_exercises(
 year int primary key, closed_at timestamptz not null default clock_timestamp(),
 records bigint not null check(records>=0)
);
alter table public.aquaponie_exercises enable row level security;
revoke all on public.aquaponie_exercises from public,anon,authenticated;
grant select on public.aquaponie_exercises to authenticated;
drop policy if exists aqua_read on public.aquaponie_exercises;
create policy aqua_read on public.aquaponie_exercises for select to authenticated
using (exists(select from public.app_profiles where user_id=auth.uid() and is_active));

-- Seules les transitions datées font foi. Ne jamais utiliser la récolte prévue.
create or replace function public.aqua_operations()
returns table(kind text,id uuid,day date,item jsonb)
language sql stable security definer set search_path=pg_catalog,public as $$
 select case when table_name='aquaponie_cultures' then 'end' else 'equipment' end,id,
 (occurred_at at time zone 'America/Martinique')::date,
 jsonb_build_object('name',coalesce(new_values,old_values)->>'name','operation',operation,
 'source',table_name,'record',record_id,'at',occurred_at,
 'fields',(select string_agg(k,', ' order by k) from jsonb_object_keys(coalesce(new_values,old_values)) k
 where k not in ('updated_at','created_at') and old_values->k is distinct from new_values->k))
 from public.audit_events
 where (table_name in ('aquaponie_basins','aquaponie_tanks') or
 (table_name='aquaponie_cultures' and new_values->>'status'='recolte' and old_values->>'status' is distinct from 'recolte'))
 and (session_user='postgres' and auth.uid() is null or exists(select from public.app_profiles where user_id=auth.uid() and is_active))
$$;
revoke all on function public.aqua_operations() from public,anon;
grant execute on function public.aqua_operations() to authenticated;
do $$ declare t text; begin
 foreach t in array array['aquaponie_basins','aquaponie_tanks','aquaponie_cultures'] loop
 execute format('drop trigger if exists business_audit on public.%I',t);
 execute format('create trigger business_audit after insert or update or delete on public.%I for each row execute function public.record_business_audit()',t);
 end loop;
end $$;

create or replace view public.aquaponie_events with (security_invoker=true) as
 select 'water'::text kind,m.id,m.measure_date as day,to_jsonb(m) item from public.aquaponie_water_measures m
 union all select 'product',a.id,a.addition_date,to_jsonb(a) from public.aquaponie_product_additions a
 union all select 'volume',v.id,v.addition_date,to_jsonb(v) from public.aquaponie_water_additions v
 union all select 'fish',f.id,f.observed_on,to_jsonb(f)||jsonb_build_object('name',l.name) from public.aquaponie_fish_observations f left join public.aquaponie_fish_lots l on f.lot_id=l.id
 union all select 'start',c.id,c.planted_at,to_jsonb(c) from public.aquaponie_cultures c
 union all select 'harvest',h.id,h.harvest_date,to_jsonb(h)||jsonb_build_object('name',c.name) from public.aquaponie_harvests h left join public.aquaponie_cultures c on h.culture_id=c.id
 -- Les créations précédant l'installation du journal disposent déjà d'un horodatage.
 union all select 'equipment',b.id,(b.created_at at time zone 'America/Martinique')::date,
 jsonb_build_object('name',b.name,'operation','INSERT','source','aquaponie_basins','at',b.created_at)
 from public.aquaponie_basins b where not exists(select from public.aqua_operations() o where o.item->>'source'='aquaponie_basins' and o.item->>'record'=b.id::text and o.item->>'operation'='INSERT')
 union all select 'equipment',t.id,(t.created_at at time zone 'America/Martinique')::date,
 jsonb_build_object('name',t.name,'operation','INSERT','source','aquaponie_tanks','at',t.created_at)
 from public.aquaponie_tanks t where not exists(select from public.aqua_operations() o where o.item->>'source'='aquaponie_tanks' and o.item->>'record'=t.id::text and o.item->>'operation'='INSERT')
 union all select * from public.aqua_operations();
revoke all on public.aquaponie_events from public,anon;
grant select on public.aquaponie_events to authenticated;

create or replace function public.close_aqua_years() returns void
language plpgsql security definer set search_path=pg_catalog,public as $$
declare y int; first_year int; previous int:=extract(year from statement_timestamp() at time zone 'America/Martinique')::int-1;
 closed public.aquaponie_exercises;
begin
 perform pg_advisory_xact_lock(hashtext('aquaponie_exercises'));
 select least(2025,extract(year from min(day))::int) into first_year from public.aquaponie_events where isfinite(day);
 for y in first_year..previous loop
  if exists(select from public.aquaponie_exercises where year=y) then continue; end if;
  begin
   insert into public.aquaponie_exercises(year,records)
   select y,count(*) from public.aquaponie_events where day>=make_date(y,1,1) and day<make_date(y+1,1,1)
   returning * into closed;
   insert into public.audit_events(actor_label,table_name,operation,record_id,new_values)
   values('Clôture automatique','aquaponie_exercises','INSERT',y,to_jsonb(closed)||jsonb_build_object('atelier','Aquaponie','automatique',true,'résultat','Archivé'));
  exception when others then
   insert into public.audit_events(actor_label,table_name,operation,record_id,new_values)
   values('Échec clôture automatique','aquaponie_exercises','INSERT',y,jsonb_build_object('année',y,'résultat',sqlerrm));
  end;
 end loop;
end $$;
revoke all on function public.close_aqua_years() from public,anon,authenticated;

-- Le verrou repose sur la date même si le serveur de planification est indisponible.
create or replace function public.guard_aqua_year() returns trigger
language plpgsql security invoker set search_path=pg_catalog,public as $$
declare boundary date:=date_trunc('year',statement_timestamp() at time zone 'America/Martinique')::date;
begin
 if (to_jsonb(old)->>tg_argv[0])::date<boundary or (to_jsonb(new)->>tg_argv[0])::date<boundary then
  -- Une culture pérenne peut évoluer sans réécrire sa date de plantation.
  if tg_table_name='aquaponie_cultures' and tg_op='UPDATE'
    and (to_jsonb(old)-array['updated_at','status','growth_percent','expected_harvest_at','location','notes'])
       = (to_jsonb(new)-array['updated_at','status','growth_percent','expected_harvest_at','location','notes'])
    and to_jsonb(old)->>'status'<>'recolte' then return new; end if;
  if tg_op<>'UPDATE' or current_user<>pg_get_userbyid((select proowner from pg_proc where oid='public.correct_aqua_event(text,uuid,text,numeric,jsonb,text)'::regprocedure))
    or current_setting('aqua.correction',true) is distinct from old.id::text then
    raise exception 'Exercice en lecture seule. Utilisez Archives aquaponie.'; end if;
 end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;

-- Déverrouillage d'une seule ligne pour une seule transaction. Aucune fenêtre ouverte aux autres sessions.
create or replace function public.correct_aqua_event(p_kind text,p_id uuid,p_field text,p_value numeric,p_expected jsonb,p_reason text)
returns void language plpgsql security definer set search_path=pg_catalog,public as $$
declare t text; d text; before_row jsonb; after_row jsonb; y int; actor text; meta jsonb;
begin
 select username into actor from public.app_profiles where user_id=auth.uid() and is_active and role='admin';
 if not found or nullif(trim(p_reason),'') is null or p_value is null or p_value::text in ('NaN','Infinity','-Infinity') then raise exception 'Accès ou correction invalide'; end if;
 select tbl,dt into t,d from (values
 ('water','aquaponie_water_measures','measure_date',array['ph','conductivity','temperature_c']),
 ('product','aquaponie_product_additions','addition_date',array['quantity']),
 ('volume','aquaponie_water_additions','addition_date',array['quantity']),
 ('fish','aquaponie_fish_observations','observed_on',array['quantity','unit_weight_g']),
 ('start','aquaponie_cultures','planted_at',array['quantity']),
 ('harvest','aquaponie_harvests','harvest_date',array['weight_kg','value_eur'])
 ) a(kind,tbl,dt,fields) where kind=p_kind and p_field=any(fields);
 if t is null or (p_kind in ('fish','start') and p_field='quantity' and trunc(p_value)<>p_value) then raise exception 'Champ non autorisé'; end if;
 execute format('select to_jsonb(x) from public.%I x where id=$1 for update',t) into before_row using p_id;
 y:=extract(year from (before_row->>d)::date);
 if before_row is distinct from p_expected or not exists(select from public.aquaponie_exercises where year=y)
 or before_row->p_field=to_jsonb(p_value) then raise exception 'Exercice indisponible ou valeur inchangée ou obsolète'; end if;
 meta:=jsonb_build_object('année',y,'motif',p_reason,'table',t,'champ',p_field);
 insert into public.audit_events(actor_id,actor_label,table_name,operation,record_id,new_values)
 values(auth.uid(),actor,'aquaponie_exercises','UPDATE',p_id,meta||'{"étape":"Déverrouillage"}');
 perform set_config('aqua.correction',p_id::text,true);
 execute format('update public.%I x set %I=$1 where id=$2 returning to_jsonb(x)',t,p_field) into after_row using p_value,p_id;
 perform set_config('aqua.correction','',true);
 insert into public.audit_events(actor_id,actor_label,table_name,operation,record_id,old_values,new_values)
 values(auth.uid(),actor,t,'UPDATE',p_id,before_row,after_row||meta),
 (auth.uid(),actor,'aquaponie_exercises','UPDATE',p_id,null,meta||'{"étape":"Reverrouillage"}');
end $$;
revoke all on function public.correct_aqua_event(text,uuid,text,numeric,jsonb,text) from public,anon;
grant execute on function public.correct_aqua_event(text,uuid,text,numeric,jsonb,text) to authenticated;
do $$ declare r record; begin
 for r in select * from (values ('aquaponie_water_measures','measure_date'),('aquaponie_product_additions','addition_date'),
 ('aquaponie_water_additions','addition_date'),('aquaponie_fish_observations','observed_on'),('aquaponie_harvests','harvest_date'),('aquaponie_cultures','planted_at')) a(t,d) loop
 execute format('drop trigger if exists guard_aqua_year on public.%I',r.t);
 execute format('create trigger guard_aqua_year before insert or update or delete on public.%I for each row execute function public.guard_aqua_year(%L)',r.t,r.d);
 end loop;
end $$;
select public.close_aqua_years();
-- Chaque jour à minuit en Martinique, y compris le 1er janvier. Les années closes sont ignorées.
select cron.schedule('aquaponie-year-martinique','0 4 * * *','select public.close_aqua_years()');
commit;
