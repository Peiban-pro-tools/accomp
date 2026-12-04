-- =====================================================================
-- accomp : structure des tables V1
-- À coller une seule fois dans l'éditeur SQL de Supabase (projet vide).
-- Règles : RLS activée partout, droits (GRANT) explicites, rien pour anon.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 0. Fonction utilitaire : mise à jour automatique de updated_at
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 1. Sources (chaque chiffre et chaque fiche y renvoie)
-- ---------------------------------------------------------------------
create table public.sources (
  id                bigint generated always as identity primary key,
  titre             text not null,
  url               text check (url is null or url ~* '^https?://'),
  editeur           text,
  date_consultation date not null default current_date,
  created_at        timestamptz not null default now()
);
comment on table public.sources is 'Sources des données (titre, lien, date de consultation).';

-- ---------------------------------------------------------------------
-- 2. Bassins France Travail (4 bassins BMO + sous-secteurs plus tard)
-- ---------------------------------------------------------------------
create table public.bassins (
  code         text primary key,
  nom          text not null,
  nom_affiche  text not null,
  couleur      text not null check (couleur ~ '^#[0-9A-Fa-f]{6}$'),
  niveau       text not null default 'bassin' check (niveau in ('bassin', 'sous_secteur')),
  parent_code  text references public.bassins (code),
  source_id    bigint references public.sources (id),
  constraint bassins_parent_coherent check (
    (niveau = 'bassin' and parent_code is null)
    or (niveau = 'sous_secteur' and parent_code is not null)
  )
);
comment on table public.bassins is 'Bassins d''emploi France Travail de l''enquête BMO (codes 7630, 7631, 7632, 7647) et sous-secteurs.';

-- ---------------------------------------------------------------------
-- 3. Agences France Travail
-- ---------------------------------------------------------------------
create table public.agences (
  id             bigint generated always as identity primary key,
  code_agence    text unique,
  nom            text not null,
  commune_insee  text,
  bassin_code    text references public.bassins (code),
  lat            numeric(8,5) check (lat between -90 and 90),
  lng            numeric(8,5) check (lng between -180 and 180),
  source_id      bigint references public.sources (id)
);
comment on table public.agences is 'Agences France Travail de l''Aude et leur bassin.';

-- ---------------------------------------------------------------------
-- 4. Communes (rattachement au bassin et à l'agence)
-- ---------------------------------------------------------------------
create table public.communes (
  code_insee     text primary key check (code_insee ~ '^[0-9][0-9AB][0-9]{3}$'),
  nom            text not null,
  epci_siren     text,
  epci_nom       text,
  bassin_code    text references public.bassins (code),
  agence_id      bigint references public.agences (id),
  rattachement   text not null default 'provisoire' check (rattachement in ('provisoire', 'confirme')),
  source_id      bigint references public.sources (id)
);
comment on table public.communes is 'Communes de l''Aude ; rattachement provisoire (intercommunalités) puis confirmé (annuaire des agences).';

alter table public.agences
  add constraint agences_commune_fk foreign key (commune_insee) references public.communes (code_insee);

-- ---------------------------------------------------------------------
-- 5. Métiers (nomenclature de l'enquête BMO)
-- ---------------------------------------------------------------------
create table public.metiers (
  code       text primary key,
  libelle    text not null,
  famille    text,
  code_rome  text,
  source_id  bigint references public.sources (id)
);
comment on table public.metiers is 'Métiers dans la nomenclature BMO ; code_rome à compléter par une table de correspondance (à vérifier).';
comment on column public.metiers.code_rome is 'Correspondance ROME, à remplir plus tard. [À VÉRIFIER : correspondance officielle BMO-ROME]';

-- ---------------------------------------------------------------------
-- 6. Chiffres BMO par année, bassin et métier
-- ---------------------------------------------------------------------
create table public.bmo (
  id               bigint generated always as identity primary key,
  annee            smallint not null check (annee between 2000 and 2100),
  bassin_code      text not null references public.bassins (code),
  metier_code      text not null references public.metiers (code),
  projets          integer check (projets >= 0),
  pct_difficiles   numeric(5,2) check (pct_difficiles between 0 and 100),
  pct_saisonniers  numeric(5,2) check (pct_saisonniers between 0 and 100),
  source_id        bigint references public.sources (id),
  unique (annee, bassin_code, metier_code)
);
comment on table public.bmo is 'Enquête Besoins en main-d''œuvre : projets de recrutement par bassin et par métier. Valeurs vides = non publiées.';

-- ---------------------------------------------------------------------
-- 7. Structures (passerelles de l'annuaire et de la carte)
-- ---------------------------------------------------------------------
create table public.structures (
  id                 uuid primary key default gen_random_uuid(),
  nom                text not null,
  type_besoin        text not null check (type_besoin in ('emploi', 'formation', 'logement', 'droits', 'mobilite')),
  commune_insee      text references public.communes (code_insee),
  adresse            text,
  lat                numeric(8,5) check (lat between -90 and 90),
  lng                numeric(8,5) check (lng between -180 and 180),
  apporte            text,
  pour_qui           text,
  comment_orienter   text,
  site_web           text check (site_web is null or site_web ~* '^https?://'),
  telephone_accueil  text,
  email_accueil      text,
  date_verification  date,
  source_id          bigint references public.sources (id),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
comment on table public.structures is 'Structures partenaires. Contact générique uniquement (accueil), jamais le nom d''une personne.';

create trigger structures_updated_at
  before update on public.structures
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 8. Solutions de mobilité
-- ---------------------------------------------------------------------
create table public.solutions_mobilite (
  id                 uuid primary key default gen_random_uuid(),
  nom                text not null,
  categorie          text not null check (categorie in ('permis', 'transport', 'vehicule', 'financement', 'autre')),
  description        text,
  age_min            smallint check (age_min between 0 and 120),
  age_max            smallint check (age_max between 0 and 120),
  conditions         text,
  montant            text,
  territoire         text not null default 'aude' check (territoire in ('bassin', 'aude', 'region', 'national')),
  bassin_code        text references public.bassins (code),
  structure_id       uuid references public.structures (id) on delete set null,
  date_verification  date,
  source_id          bigint references public.sources (id),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint solutions_ages_coherents check (age_min is null or age_max is null or age_min <= age_max),
  constraint solutions_bassin_coherent check (territoire <> 'bassin' or bassin_code is not null)
);
comment on table public.solutions_mobilite is 'Aides au permis, transport, véhicules, financements, avec conditions d''âge et de territoire.';

create trigger solutions_mobilite_updated_at
  before update on public.solutions_mobilite
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 9. Sigles (lexique et « Sigle du jour »)
-- ---------------------------------------------------------------------
create table public.sigles (
  id          bigint generated always as identity primary key,
  sigle       text not null,
  developpe   text not null,
  definition  text,
  source_id   bigint references public.sources (id),
  created_at  timestamptz not null default now(),
  unique (sigle, developpe)
);
comment on table public.sigles is 'Lexique des sigles (un même sigle peut avoir plusieurs sens).';

-- ---------------------------------------------------------------------
-- 10. Données privées : offres repérées
-- ---------------------------------------------------------------------
create table public.offres_reperees (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  lien           text not null check (lien ~* '^https?://'),
  intitule       text,
  metier_code    text references public.metiers (code),
  bassin_code    text references public.bassins (code),
  type_contrat   text check (type_contrat in ('cdi', 'cdd', 'interim', 'alternance', 'saisonnier', 'autre')),
  statut         text not null default 'reperee' check (statut in ('reperee', 'transmise', 'pourvue', 'expiree')),
  date_reperage  date not null default current_date,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
comment on table public.offres_reperees is 'Offres repérées par l''utilisatrice. Privé : visible uniquement par son auteur.';

create trigger offres_reperees_updated_at
  before update on public.offres_reperees
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 11. Données privées : contacts entreprises (prospection)
-- ---------------------------------------------------------------------
create table public.contacts_entreprises (
  id                      uuid primary key default gen_random_uuid(),
  user_id                 uuid not null default auth.uid() references auth.users (id) on delete cascade,
  entreprise              text not null,
  secteur                 text,
  commune_insee           text references public.communes (code_insee),
  fonction_interlocuteur  text,
  date_echange            date,
  resume                  text check (resume is null or char_length(resume) <= 500),
  date_relance            date,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);
comment on table public.contacts_entreprises is 'Prospection. Privé. Pas de nom de personne : seulement la fonction. Données fictives tant que l''usage n''est pas validé par le chef de service.';

create trigger contacts_entreprises_updated_at
  before update on public.contacts_entreprises
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- 12. Index sur les clés étrangères et les filtres fréquents
-- ---------------------------------------------------------------------
create index bassins_parent_idx               on public.bassins (parent_code);
create index agences_bassin_idx               on public.agences (bassin_code);
create index agences_commune_idx              on public.agences (commune_insee);
create index communes_bassin_idx              on public.communes (bassin_code);
create index communes_agence_idx              on public.communes (agence_id);
create index bmo_bassin_idx                   on public.bmo (bassin_code);
create index bmo_metier_idx                   on public.bmo (metier_code);
create index structures_type_idx              on public.structures (type_besoin);
create index structures_commune_idx           on public.structures (commune_insee);
create index solutions_bassin_idx             on public.solutions_mobilite (bassin_code);
create index solutions_structure_idx          on public.solutions_mobilite (structure_id);
create index offres_user_idx                  on public.offres_reperees (user_id);
create index offres_metier_idx                on public.offres_reperees (metier_code);
create index offres_bassin_idx                on public.offres_reperees (bassin_code);
create index contacts_user_idx                on public.contacts_entreprises (user_id);
create index contacts_commune_idx             on public.contacts_entreprises (commune_insee);

-- ---------------------------------------------------------------------
-- 13. Row Level Security (activée explicitement sur chaque table)
-- ---------------------------------------------------------------------
alter table public.sources               enable row level security;
alter table public.bassins               enable row level security;
alter table public.agences               enable row level security;
alter table public.communes              enable row level security;
alter table public.metiers               enable row level security;
alter table public.bmo                   enable row level security;
alter table public.structures            enable row level security;
alter table public.solutions_mobilite    enable row level security;
alter table public.sigles                enable row level security;
alter table public.offres_reperees       enable row level security;
alter table public.contacts_entreprises  enable row level security;

-- Référence : lecture pour les personnes connectées
create policy "lecture connectee" on public.sources            for select to authenticated using (true);
create policy "lecture connectee" on public.bassins            for select to authenticated using (true);
create policy "lecture connectee" on public.agences            for select to authenticated using (true);
create policy "lecture connectee" on public.communes           for select to authenticated using (true);
create policy "lecture connectee" on public.metiers            for select to authenticated using (true);
create policy "lecture connectee" on public.bmo                for select to authenticated using (true);
create policy "lecture connectee" on public.structures         for select to authenticated using (true);
create policy "lecture connectee" on public.solutions_mobilite for select to authenticated using (true);
create policy "lecture connectee" on public.sigles             for select to authenticated using (true);

-- Référence modifiable depuis l'interface : structures, solutions, sigles, sources
create policy "ajout connecte"        on public.structures         for insert to authenticated with check (true);
create policy "modification connectee" on public.structures        for update to authenticated using (true) with check (true);
create policy "suppression connectee" on public.structures         for delete to authenticated using (true);

create policy "ajout connecte"        on public.solutions_mobilite for insert to authenticated with check (true);
create policy "modification connectee" on public.solutions_mobilite for update to authenticated using (true) with check (true);
create policy "suppression connectee" on public.solutions_mobilite for delete to authenticated using (true);

create policy "ajout connecte"        on public.sigles             for insert to authenticated with check (true);
create policy "modification connectee" on public.sigles            for update to authenticated using (true) with check (true);
create policy "suppression connectee" on public.sigles             for delete to authenticated using (true);

create policy "ajout connecte"        on public.sources            for insert to authenticated with check (true);
create policy "modification connectee" on public.sources           for update to authenticated using (true) with check (true);
create policy "suppression connectee" on public.sources            for delete to authenticated using (true);

-- Privé : chaque ligne n'est visible et modifiable que par son auteur
create policy "proprietaire uniquement" on public.offres_reperees
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "proprietaire uniquement" on public.contacts_entreprises
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------
-- 14. Droits explicites (GRANT) : rien pour anon
-- ---------------------------------------------------------------------
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke all on function public.set_updated_at() from public, anon, authenticated;

-- Lecture seule (modifiées uniquement par script dans l'éditeur SQL)
grant select on public.bassins, public.agences, public.communes, public.metiers, public.bmo
  to authenticated;

-- Lecture et écriture depuis l'interface
grant select, insert, update, delete on
  public.sources, public.structures, public.solutions_mobilite, public.sigles,
  public.offres_reperees, public.contacts_entreprises
  to authenticated;

grant usage, select on all sequences in schema public to authenticated;

commit;
