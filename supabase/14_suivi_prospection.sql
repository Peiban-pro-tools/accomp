-- =====================================================================
-- accomp : suivi de la prospection (page « Prospection »)
-- À coller dans l'éditeur SQL de Supabase, après 13_reclassement_structures.sql. Peut être relancé.
-- Données privées : chaque ligne n'est visible et modifiable que par son autrice.
-- Décision d'Ophélie (5 décembre 2026) : le nom de l'interlocuteur est permis, comme pour les
-- coordonnées d'entreprises (script 12). Jamais de nom ni de donnée identifiante d'une personne
-- accompagnée (initiales seulement, par exemple « Mme A. »).
-- =====================================================================
begin;

-- Contacts suivis : entreprises (SIRET), structures de la carte, ou saisie à la main.
create table if not exists public.prospection_suivi (
  id                       uuid primary key default gen_random_uuid(),
  user_id                  uuid not null default auth.uid() references auth.users (id) on delete cascade,
  type_contact             text not null default 'entreprise' check (type_contact in ('entreprise', 'partenaire', 'logement')),
  siret                    text references public.entreprises (siret) on delete set null,
  structure_id             uuid references public.structures (id) on delete set null,
  nom                      text not null check (char_length(nom) between 1 and 200),
  commune_insee            text references public.communes (code_insee),
  secteur                  text check (secteur is null or char_length(secteur) <= 200),
  statut                   text not null default 'a_contacter' check (statut in
                             ('a_trouver', 'a_contacter', 'contactee', 'en_discussion', 'partenaire', 'pas_maintenant', 'sans_suite')),
  rattachement             text check (rattachement is null or rattachement in ('montpellier', 'toulouse', 'les_deux')),
  prochaine_relance        date,
  action_prevue            text check (action_prevue is null or char_length(action_prevue) <= 200),
  interlocuteur_nom        text check (interlocuteur_nom is null or char_length(interlocuteur_nom) <= 120),
  interlocuteur_fonction   text check (interlocuteur_fonction is null or char_length(interlocuteur_fonction) <= 120),
  telephone                text check (telephone is null or char_length(telephone) <= 40),
  courriel                 text check (courriel is null or (char_length(courriel) <= 200 and courriel ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  note                     text check (note is null or char_length(note) <= 1000),
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);
comment on table public.prospection_suivi is 'Prospection : contacts suivis (entreprises, partenaires, logement). Privé : visible uniquement par son autrice. Contient des données personnelles (interlocuteur). Jamais de donnée identifiante d''une personne accompagnée.';

create unique index if not exists prospection_suivi_siret_uniq on public.prospection_suivi (user_id, siret) where siret is not null;
create unique index if not exists prospection_suivi_structure_uniq on public.prospection_suivi (user_id, structure_id) where structure_id is not null;
create index if not exists prospection_suivi_relance_idx on public.prospection_suivi (user_id, prochaine_relance);

drop trigger if exists prospection_suivi_updated_at on public.prospection_suivi;
create trigger prospection_suivi_updated_at
  before update on public.prospection_suivi
  for each row execute function public.set_updated_at();

-- Journal des échanges d'un contact suivi.
create table if not exists public.prospection_echanges (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  suivi_id        uuid not null references public.prospection_suivi (id) on delete cascade,
  date_echange    date not null default current_date,
  moyen           text not null default 'appel' check (moyen in ('appel', 'mail', 'visite', 'rendez_vous', 'salon', 'autre')),
  interlocuteur   text check (interlocuteur is null or char_length(interlocuteur) <= 200),
  objet           text check (objet is null or char_length(objet) <= 300),
  resultat        text check (resultat is null or char_length(resultat) <= 1000),
  suite           text check (suite is null or char_length(suite) <= 300),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
comment on table public.prospection_echanges is 'Prospection : journal des échanges avec un contact suivi. Privé : visible uniquement par son autrice. Jamais de donnée identifiante d''une personne accompagnée.';
create index if not exists prospection_echanges_suivi_idx on public.prospection_echanges (suivi_id, date_echange desc);

drop trigger if exists prospection_echanges_updated_at on public.prospection_echanges;
create trigger prospection_echanges_updated_at
  before update on public.prospection_echanges
  for each row execute function public.set_updated_at();

-- Row Level Security : propriétaire seulement. Un échange ne peut viser qu'un contact de la même autrice.
alter table public.prospection_suivi enable row level security;
drop policy if exists "proprietaire lit" on public.prospection_suivi;
drop policy if exists "proprietaire ajoute" on public.prospection_suivi;
drop policy if exists "proprietaire modifie" on public.prospection_suivi;
drop policy if exists "proprietaire supprime" on public.prospection_suivi;
create policy "proprietaire lit" on public.prospection_suivi for select to authenticated using (user_id = (select auth.uid()));
create policy "proprietaire ajoute" on public.prospection_suivi for insert to authenticated with check (user_id = (select auth.uid()));
create policy "proprietaire modifie" on public.prospection_suivi for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "proprietaire supprime" on public.prospection_suivi for delete to authenticated using (user_id = (select auth.uid()));

alter table public.prospection_echanges enable row level security;
drop policy if exists "proprietaire lit" on public.prospection_echanges;
drop policy if exists "proprietaire ajoute" on public.prospection_echanges;
drop policy if exists "proprietaire modifie" on public.prospection_echanges;
drop policy if exists "proprietaire supprime" on public.prospection_echanges;
create policy "proprietaire lit" on public.prospection_echanges for select to authenticated using (user_id = (select auth.uid()));
create policy "proprietaire ajoute" on public.prospection_echanges for insert to authenticated
  with check (user_id = (select auth.uid())
    and exists (select 1 from public.prospection_suivi s where s.id = suivi_id and s.user_id = (select auth.uid())));
create policy "proprietaire modifie" on public.prospection_echanges for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid())
    and exists (select 1 from public.prospection_suivi s where s.id = suivi_id and s.user_id = (select auth.uid())));
create policy "proprietaire supprime" on public.prospection_echanges for delete to authenticated using (user_id = (select auth.uid()));

-- Droits explicites (règle du projet : GRANT + RLS sur chaque nouvelle table).
revoke all on public.prospection_suivi from anon, authenticated;
revoke all on public.prospection_echanges from anon, authenticated;
grant select, insert, update, delete on public.prospection_suivi to authenticated;
grant select, insert, update, delete on public.prospection_echanges to authenticated;

-- L'ancienne table contacts_entreprises (script 01) n'est pas utilisée par le site : le journal est dans prospection_echanges.
comment on table public.contacts_entreprises is 'Ancienne table de prospection, non utilisée par le site (remplacée par prospection_suivi et prospection_echanges, script 14).';

-- Contrôle : doit afficher 0 et 0 la première fois
select (select count(*) from public.prospection_suivi) as contacts_suivis,
       (select count(*) from public.prospection_echanges) as echanges;
commit;
