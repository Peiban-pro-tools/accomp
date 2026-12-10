-- =====================================================================
-- accomp : chantiers de prospection (page « Prospection », plan de prospection, lot P1)
-- À coller dans l'éditeur SQL de Supabase, après 14e_rome_naf_observe.sql. Peut être relancé.
-- Numéroté « 14f » pour laisser les numéros 15 et suivants au chantier des trajets.
-- Un chantier = un besoin à couvrir (emploi, formation, logement, partenaire social, action collective),
-- avec une cible chiffrée, une échéance et des contacts du suivi rattachés.
-- Données privées : chaque ligne n'est visible et modifiable que par son autrice.
-- Jamais de nom ni de donnée identifiante d'une personne accompagnée.
-- =====================================================================
begin;

create table if not exists public.prospection_chantiers (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  type_chantier    text not null default 'emploi' check (type_chantier in ('emploi', 'formation', 'logement', 'partenaire_social', 'action_collective')),
  intitule         text not null check (char_length(intitule) between 1 and 200),
  -- Territoire : codes des bassins (vide = toute l'Aude).
  bassins          text[] not null default '{}' check (cardinality(bassins) <= 10),
  -- Métier (emploi, formation, action collective) : famille du BMO (code FAP) ou appellation du ROME.
  metier_libelle   text check (metier_libelle is null or char_length(metier_libelle) <= 200),
  fap_code         text check (fap_code is null or char_length(fap_code) <= 20),
  appellation_ogr  text check (appellation_ogr is null or char_length(appellation_ogr) <= 20),
  romes            text[] not null default '{}' check (cardinality(romes) <= 20),
  -- Logement : typologie recherchée ; partenaire social : thème.
  typologie        text check (typologie is null or typologie in ('t1_t2', 't3_plus', 'toutes')),
  theme            text check (theme is null or theme in ('francais', 'mobilite', 'garde_enfants', 'sante', 'droits', 'autre')),
  cible_nombre     integer not null check (cible_nombre between 1 and 500),
  cible_unite      text not null default 'partenaires' check (cible_unite in
                     ('partenaires', 'engagements', 'immersions', 'embauches', 'logements', 'visites_ateliers', 'contacts')),
  date_debut       date not null default current_date,
  echeance         date,
  priorite         text not null default 'moyenne' check (priorite in ('haute', 'moyenne', 'basse')),
  origine          text not null default 'manuel' check (origine in ('manuel', 'file_active')),
  statut           text not null default 'actif' check (statut in ('actif', 'en_pause', 'atteint', 'abandonne')),
  note             text check (note is null or char_length(note) <= 1000),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint prospection_chantiers_dates check (echeance is null or echeance >= date_debut)
);
comment on table public.prospection_chantiers is 'Prospection : chantiers (besoins à couvrir, objectifs fixés avec le chef de service). Privé : visible uniquement par son autrice. Jamais de donnée identifiante d''une personne accompagnée.';
comment on column public.prospection_chantiers.origine is 'manuel = objectif ajouté à la main ; file_active = proposé depuis le résumé des besoins (lot P4, après accord du chef de service).';
comment on column public.prospection_chantiers.date_debut is 'Seuls les échanges et les partenaires obtenus à partir de cette date (ou de la date de rattachement du contact, si elle est plus tardive) comptent pour l''avancement.';
create index if not exists prospection_chantiers_user_idx on public.prospection_chantiers (user_id, statut);

drop trigger if exists prospection_chantiers_updated_at on public.prospection_chantiers;
create trigger prospection_chantiers_updated_at
  before update on public.prospection_chantiers
  for each row execute function public.set_updated_at();

-- Contacts du suivi rattachés à un chantier (un contact peut servir plusieurs chantiers).
create table if not exists public.prospection_chantier_contacts (
  chantier_id   uuid not null references public.prospection_chantiers (id) on delete cascade,
  suivi_id      uuid not null references public.prospection_suivi (id) on delete cascade,
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  rattache_le   date not null default current_date,
  created_at    timestamptz not null default now(),
  primary key (chantier_id, suivi_id)
);
comment on table public.prospection_chantier_contacts is 'Prospection : contacts du suivi rattachés à un chantier. Privé : visible uniquement par son autrice.';
create index if not exists prospection_chantier_contacts_suivi_idx on public.prospection_chantier_contacts (suivi_id);

-- Row Level Security : propriétaire seulement. Un rattachement ne peut relier qu'un chantier et un contact de la même autrice.
alter table public.prospection_chantiers enable row level security;
drop policy if exists "proprietaire lit" on public.prospection_chantiers;
drop policy if exists "proprietaire ajoute" on public.prospection_chantiers;
drop policy if exists "proprietaire modifie" on public.prospection_chantiers;
drop policy if exists "proprietaire supprime" on public.prospection_chantiers;
create policy "proprietaire lit" on public.prospection_chantiers for select to authenticated using (user_id = (select auth.uid()));
create policy "proprietaire ajoute" on public.prospection_chantiers for insert to authenticated with check (user_id = (select auth.uid()));
create policy "proprietaire modifie" on public.prospection_chantiers for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "proprietaire supprime" on public.prospection_chantiers for delete to authenticated using (user_id = (select auth.uid()));

alter table public.prospection_chantier_contacts enable row level security;
drop policy if exists "proprietaire lit" on public.prospection_chantier_contacts;
drop policy if exists "proprietaire ajoute" on public.prospection_chantier_contacts;
drop policy if exists "proprietaire modifie" on public.prospection_chantier_contacts;
drop policy if exists "proprietaire supprime" on public.prospection_chantier_contacts;
create policy "proprietaire lit" on public.prospection_chantier_contacts for select to authenticated using (user_id = (select auth.uid()));
create policy "proprietaire ajoute" on public.prospection_chantier_contacts for insert to authenticated
  with check (user_id = (select auth.uid())
    and exists (select 1 from public.prospection_chantiers c where c.id = chantier_id and c.user_id = (select auth.uid()))
    and exists (select 1 from public.prospection_suivi s where s.id = suivi_id and s.user_id = (select auth.uid())));
create policy "proprietaire modifie" on public.prospection_chantier_contacts for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid())
    and exists (select 1 from public.prospection_chantiers c where c.id = chantier_id and c.user_id = (select auth.uid()))
    and exists (select 1 from public.prospection_suivi s where s.id = suivi_id and s.user_id = (select auth.uid())));
create policy "proprietaire supprime" on public.prospection_chantier_contacts for delete to authenticated using (user_id = (select auth.uid()));

-- Droits explicites (règle du projet : GRANT + RLS sur chaque nouvelle table).
revoke all on public.prospection_chantiers from anon, authenticated;
revoke all on public.prospection_chantier_contacts from anon, authenticated;
grant select, insert, update, delete on public.prospection_chantiers to authenticated;
grant select, insert, update, delete on public.prospection_chantier_contacts to authenticated;

-- Contrôle : doit afficher 0 et 0 la première fois
select (select count(*) from public.prospection_chantiers) as chantiers,
       (select count(*) from public.prospection_chantier_contacts) as rattachements;
commit;
