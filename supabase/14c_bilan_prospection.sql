-- =====================================================================
-- accomp : bilan de la prospection (page « Prospection », lot 3)
-- À coller dans l'éditeur SQL de Supabase, après 14b_carnet_partenaires.sql. Peut être relancé.
-- Numéroté « 14c » pour laisser les numéros 15 et suivants au chantier des trajets.
-- 1. Date d'entrée dans le carnet (statut « Partenaire »), remplie automatiquement.
-- 2. Ce à quoi un échange a abouti (immersion, embauche, visite, atelier, logement), sans nom de personne.
-- 3. Objectifs fixés par l'utilisatrice (privés).
-- =====================================================================
begin;

-- 1. Partenaire depuis
alter table public.prospection_suivi add column if not exists partenaire_depuis date;
comment on column public.prospection_suivi.partenaire_depuis is 'Date du premier passage au statut « Partenaire » (remplie automatiquement, gardée même si le statut change ensuite).';

create or replace function public.prospection_partenaire_depuis()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.statut = 'partenaire' and new.partenaire_depuis is null then
    new.partenaire_depuis := current_date;
  end if;
  return new;
end;
$$;
drop trigger if exists prospection_suivi_partenaire_depuis on public.prospection_suivi;
create trigger prospection_suivi_partenaire_depuis
  before insert or update on public.prospection_suivi
  for each row execute function public.prospection_partenaire_depuis();

-- Partenaires déjà enregistrés : date de la dernière modification, faute de mieux.
update public.prospection_suivi set partenaire_depuis = updated_at::date
where statut = 'partenaire' and partenaire_depuis is null;

-- 2. Aboutissements d'un échange
alter table public.prospection_echanges add column if not exists aboutissements text[] not null default '{}';
alter table public.prospection_echanges drop constraint if exists prospection_echanges_aboutissements_check;
alter table public.prospection_echanges add constraint prospection_echanges_aboutissements_check
  check (aboutissements <@ array['immersion', 'embauche', 'visite', 'atelier', 'logement']::text[]);
comment on column public.prospection_echanges.aboutissements is 'Ce à quoi l''échange a abouti : immersion, embauche, visite, atelier, logement. Jamais de nom de personne accompagnée.';

-- 3. Objectifs (une ligne par utilisatrice)
create table if not exists public.prospection_objectifs (
  user_id             uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  contacts_semaine    integer check (contacts_semaine is null or contacts_semaine between 0 and 100),
  echanges_semaine    integer check (echanges_semaine is null or echanges_semaine between 0 and 200),
  partenaires_mois    integer check (partenaires_mois is null or partenaires_mois between 0 and 100),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
comment on table public.prospection_objectifs is 'Objectifs de prospection fixés par l''utilisatrice. Privé.';
drop trigger if exists prospection_objectifs_updated_at on public.prospection_objectifs;
create trigger prospection_objectifs_updated_at
  before update on public.prospection_objectifs
  for each row execute function public.set_updated_at();

alter table public.prospection_objectifs enable row level security;
drop policy if exists "proprietaire lit" on public.prospection_objectifs;
drop policy if exists "proprietaire ajoute" on public.prospection_objectifs;
drop policy if exists "proprietaire modifie" on public.prospection_objectifs;
drop policy if exists "proprietaire supprime" on public.prospection_objectifs;
create policy "proprietaire lit" on public.prospection_objectifs for select to authenticated using (user_id = (select auth.uid()));
create policy "proprietaire ajoute" on public.prospection_objectifs for insert to authenticated with check (user_id = (select auth.uid()));
create policy "proprietaire modifie" on public.prospection_objectifs for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "proprietaire supprime" on public.prospection_objectifs for delete to authenticated using (user_id = (select auth.uid()));
revoke all on public.prospection_objectifs from anon, authenticated;
grant select, insert, update, delete on public.prospection_objectifs to authenticated;
revoke all on function public.prospection_partenaire_depuis() from public, anon;

-- Contrôle : doit afficher 1, 1 et 0 la première fois
select (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'prospection_suivi' and column_name = 'partenaire_depuis') as partenaire_depuis,
       (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'prospection_echanges' and column_name = 'aboutissements') as aboutissements,
       (select count(*) from public.prospection_objectifs) as objectifs;
commit;
