-- Après dashboard-taches-notes.sql, planning-livraisons-sica.sql et journal-modifications.sql.
-- Conserve les politiques RLS existantes. Aucune réécriture des événements historiques.
begin;
alter table public.evenements add column if not exists planning jsonb,
 add column if not exists planning_key text;
create unique index if not exists evenements_planning_unique on public.evenements(planning_key);
alter table public.dashboard_tasks add column if not exists planning jsonb;

-- Une reprogrammation SICA et son suivi sont enregistrés dans la même transaction.
create or replace function public.planning_livraison() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
 if new.planning_key ~ '^sica-[0-9a-f-]{36}-livraison$' and new.planning ? 'schedule' then
   insert into public.sica_delivery_schedule(lot_id,delivery_date)
   values (substring(new.planning_key from 6 for 36)::uuid,(new.planning->>'schedule')::date)
   on conflict(lot_id) do update set delivery_date=excluded.delivery_date;
   new.planning := new.planning - 'schedule';
 end if;
 return new;
end $$;
drop trigger if exists planning_livraison on public.evenements;
create trigger planning_livraison before insert or update on public.evenements
 for each row execute function public.planning_livraison();
create or replace function public.planning_tache() returns trigger
language plpgsql set search_path = '' as $$
begin
 if new.status is distinct from old.status and new.planning is not distinct from old.planning then
  new.planning := coalesce(new.planning,'{}') || jsonb_build_object('status',case when new.status='done' then 'Réalisé' else 'Prévu' end,'done',case when new.status='done' then (now() at time zone 'America/Martinique')::date::text else '' end);
 end if;
 return new;
end $$;
drop trigger if exists planning_tache on public.dashboard_tasks;
create trigger planning_tache before update on public.dashboard_tasks for each row execute function public.planning_tache();
drop trigger if exists business_audit on public.evenements;
create trigger business_audit after insert or update or delete on public.evenements for each row execute function public.record_business_audit();
drop trigger if exists business_audit on public.dashboard_tasks;
create trigger business_audit after insert or update or delete on public.dashboard_tasks for each row execute function public.record_business_audit();
notify pgrst,'reload schema';
commit;
