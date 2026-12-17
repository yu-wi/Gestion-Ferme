-- Contrôles en lecture seule depuis le SQL Editor.
select now() at time zone 'America/Martinique' as heure_locale,
 current_setting('cron.timezone',true) as fuseau_cron,first_year as premiere_annee
from public.poultry_archive_start;
select jobid,jobname,schedule,active,command from cron.job where jobname='poultry-year-martinique';
select r.start_time,r.status,r.return_message from cron.job_run_details r join cron.job j using(jobid)
 where j.jobname='poultry-year-martinique' order by r.start_time desc limit 5;
select year,captured_at,jsonb_array_length(items) as lignes,total from public.poultry_year_inventory order by year desc;
select * from public.poultry_archives order by poultry_closed_on desc;
-- Dates à vérifier, en particulier les clôtures manuelles antérieures à l’installation.
select 'SICA' as filiere,id,nom,date_arrivee,poultry_closed_on from public.lots_volailles
where not is_active
union all
select 'Direct',id,name,arrival_date,poultry_closed_on from public.direct_sale_lots
where status='termine'
order by poultry_closed_on nulls first;
