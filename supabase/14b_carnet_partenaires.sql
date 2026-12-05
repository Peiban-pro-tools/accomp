-- =====================================================================
-- accomp : carnet des partenaires (page « Prospection », lot 2)
-- À coller dans l'éditeur SQL de Supabase, après 14_suivi_prospection.sql. Peut être relancé.
-- Numéroté « 14b » pour laisser les numéros 15 et suivants au chantier des trajets.
-- Ajoute au suivi ce que le partenaire accepte concrètement, les métiers ou logements concernés et les conditions.
-- =====================================================================
begin;

alter table public.prospection_suivi add column if not exists engagements text[] not null default '{}';
alter table public.prospection_suivi add column if not exists metiers_concernes text;
alter table public.prospection_suivi add column if not exists conditions text;

alter table public.prospection_suivi drop constraint if exists prospection_suivi_engagements_check;
alter table public.prospection_suivi add constraint prospection_suivi_engagements_check check (engagements <@ array[
  -- entreprises
  'immersion', 'recrutement', 'visite', 'atelier', 'offres',
  -- partenaires sociaux et institutionnels
  'orientations', 'coanimation', 'informations',
  -- logement
  'logements', 'visale', 'iml'
]::text[]);
alter table public.prospection_suivi drop constraint if exists prospection_suivi_metiers_check;
alter table public.prospection_suivi add constraint prospection_suivi_metiers_check check (metiers_concernes is null or char_length(metiers_concernes) <= 300);
alter table public.prospection_suivi drop constraint if exists prospection_suivi_conditions_check;
alter table public.prospection_suivi add constraint prospection_suivi_conditions_check check (conditions is null or char_length(conditions) <= 500);

comment on column public.prospection_suivi.engagements is 'Ce que le partenaire accepte : immersion, recrutement, visite, atelier, offres (entreprises) ; orientations, coanimation, informations (partenaires) ; logements, visale, iml (logement).';

-- Les droits et la RLS du script 14 s'appliquent aussi à ces colonnes.
-- Contrôle : doit afficher 3
select count(*) as colonnes_ajoutees from information_schema.columns
where table_schema = 'public' and table_name = 'prospection_suivi' and column_name in ('engagements', 'metiers_concernes', 'conditions');
commit;
