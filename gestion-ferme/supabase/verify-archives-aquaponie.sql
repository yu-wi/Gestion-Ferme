-- Vérification après activation, en lecture seule depuis le SQL Editor.
select jobname,schedule,active,command,current_setting('cron.timezone',true) as timezone
from cron.job where jobname='aquaponie-year-martinique';

with events as (
 select extract(year from day)::int as year, count(*) as n, count(distinct (kind,id)) as distinct_events
 from public.aquaponie_events group by 1
), years as (
 select generate_series(least(2025,(select min(year) from events)),
 extract(year from statement_timestamp() at time zone 'America/Martinique')::int) as year
)
select y.year, c.closed_at at time zone 'America/Martinique' as cloture_locale,
 c.records as a_la_cloture,coalesce(e.n,0) as lignes,
 case when coalesce(e.n,0)<>coalesce(e.distinct_events,0) then 'Doublons à vérifier'
 when y.year=extract(year from statement_timestamp() at time zone 'America/Martinique')
 then case when c.year is null then 'Ouvert' else 'Clôture prématurée à vérifier' end
 when c.year is null then 'Clôture manquante'
 when c.records<>coalesce(e.n,0) then 'Écart à examiner' else 'Archivé' end as controle
from years y left join events e using(year) left join public.aquaponie_exercises c using(year) order by y.year;
