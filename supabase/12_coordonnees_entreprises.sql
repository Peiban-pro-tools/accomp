-- =====================================================================
-- accomp : coordonnées des entreprises saisies par l'utilisatrice (prospection)
-- À coller dans l'éditeur SQL de Supabase, après 09_entreprises.sql. Peut être relancé.
-- Données privées : chaque ligne n'est visible et modifiable que par son autrice.
-- Le nom de l'interlocuteur est permis depuis le 4 décembre 2026 (décision d'Ophélie) :
-- c'est une donnée personnelle, à tenir à jour et à supprimer quand elle ne sert plus.
-- =====================================================================
begin;

create table if not exists public.entreprises_coordonnees (
  id                       uuid primary key default gen_random_uuid(),
  user_id                  uuid not null default auth.uid() references auth.users (id) on delete cascade,
  siret                    text not null references public.entreprises (siret) on delete cascade,
  telephone                text check (telephone is null or char_length(telephone) <= 40),
  courriel                 text check (courriel is null or (char_length(courriel) <= 200 and courriel ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  site_web                 text check (site_web is null or (char_length(site_web) <= 300 and site_web ~* '^https?://')),
  adresse_recrutement      text check (adresse_recrutement is null or char_length(adresse_recrutement) <= 300),
  interlocuteur_nom        text check (interlocuteur_nom is null or char_length(interlocuteur_nom) <= 120),
  interlocuteur_fonction   text check (interlocuteur_fonction is null or char_length(interlocuteur_fonction) <= 120),
  interlocuteur_telephone  text check (interlocuteur_telephone is null or char_length(interlocuteur_telephone) <= 40),
  interlocuteur_courriel   text check (interlocuteur_courriel is null or (char_length(interlocuteur_courriel) <= 200 and interlocuteur_courriel ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  note                     text check (note is null or char_length(note) <= 500),
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  unique (user_id, siret)
);
comment on table public.entreprises_coordonnees is 'Coordonnées d''entreprises notées pendant la prospection. Privé : visible uniquement par son autrice. Contient des données personnelles (interlocuteur).';

drop trigger if exists entreprises_coordonnees_updated_at on public.entreprises_coordonnees;
create trigger entreprises_coordonnees_updated_at
  before update on public.entreprises_coordonnees
  for each row execute function public.set_updated_at();
create index if not exists entreprises_coordonnees_siret_idx on public.entreprises_coordonnees (siret);

alter table public.entreprises_coordonnees enable row level security;
drop policy if exists "proprietaire lit" on public.entreprises_coordonnees;
drop policy if exists "proprietaire ajoute" on public.entreprises_coordonnees;
drop policy if exists "proprietaire modifie" on public.entreprises_coordonnees;
drop policy if exists "proprietaire supprime" on public.entreprises_coordonnees;
create policy "proprietaire lit" on public.entreprises_coordonnees for select to authenticated using (user_id = (select auth.uid()));
create policy "proprietaire ajoute" on public.entreprises_coordonnees for insert to authenticated with check (user_id = (select auth.uid()));
create policy "proprietaire modifie" on public.entreprises_coordonnees for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "proprietaire supprime" on public.entreprises_coordonnees for delete to authenticated using (user_id = (select auth.uid()));
revoke all on public.entreprises_coordonnees from anon, authenticated;
grant select, insert, update, delete on public.entreprises_coordonnees to authenticated;

-- Contrôle : doit afficher 0 la première fois
select count(*) as coordonnees from public.entreprises_coordonnees;
commit;
