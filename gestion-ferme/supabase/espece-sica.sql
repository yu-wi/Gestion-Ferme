-- À exécuter dans le SQL Editor Supabase avant d'utiliser les formulaires SICA.
-- NULL conserve les lots existants sans déduire leur espèce du numéro de lot.
begin;
alter table public.lots_volailles
  add column if not exists species text
  constraint lots_volailles_species_check check (species in ('poulet', 'pintade'));
notify pgrst, 'reload schema';
commit;
