-- accomp – script 14e : activités précises (NAF à 5 caractères) observées pour chaque métier ROME (lot FT4, partie 1)
-- 10 décembre 2026. À coller dans Supabase → SQL Editor → Run, APRÈS 11_rome_secteurs.sql et 14d_ft_cache.sql,
-- et AVANT de déployer la nouvelle version de la fonction « france-travail » (ft4-2026-12-10).
-- Peut être relancé sans risque.
--
-- Principe : chaque recherche La Bonne Boîte (par code ROME) renvoie des établissements avec leur activité précise
-- (ex. 8790B). La fonction serveur les note ici ; accomp en déduit les activités où chaque métier s'exerce vraiment,
-- au lieu de toute la division NAF (ex. « 88 » mêlait crèches et aide à domicile, sans les CHRS de la division 87).
-- Aucune donnée personnelle : SIRET d'établissements, code ROME, code NAF.

begin;

insert into public.sources (titre, url, editeur, date_consultation)
  select 'La Bonne Boîte v2 (France Travail) : activités des établissements repérés pour chaque métier ROME',
         'https://francetravail.io/data/api/la-bonne-boite', 'France Travail', date '2026-12-10'
  where not exists (select 1 from public.sources
                    where titre = 'La Bonne Boîte v2 (France Travail) : activités des établissements repérés pour chaque métier ROME');

-- 1. Établissements vus (un par métier ROME et par SIRET) : lu et écrit seulement par la fonction serveur.
create table if not exists public.rome_naf_etab (
  rome_code  text        not null references public.rome (code) on delete cascade,
  siret      text        not null check (siret ~ '^[0-9]{14}$'),
  naf        text        not null references public.naf (code),
  vu_le      timestamptz not null default now(),
  primary key (rome_code, siret)
);
comment on table public.rome_naf_etab is
  'Établissements repérés par La Bonne Boîte pour un métier ROME, avec leur activité NAF (format accomp, ex. 87.90B). Écrit par la fonction serveur france-travail.';

-- 2. Synthèse lue par le site : nombre d'établissements par métier ROME et activité précise.
create table if not exists public.rome_naf_observe (
  rome_code  text        not null references public.rome (code) on delete cascade,
  naf        text        not null references public.naf (code),
  nb_etab    integer     not null check (nb_etab > 0),
  maj_le     timestamptz not null default now(),
  primary key (rome_code, naf)
);
comment on table public.rome_naf_observe is
  'Activités NAF précises observées pour chaque métier ROME (nombre d''établissements repérés par La Bonne Boîte). Utilisée en priorité par le filtre métier du thème Emploi ; la division NAF (rome_naf) reste en secours.';
create index if not exists rome_naf_observe_naf_idx on public.rome_naf_observe (naf);

-- 3. Code NAF de La Bonne Boîte (8790B) → format accomp (87.90B). Renvoie null si le format est inconnu.
create or replace function public.naf_accomp(p text) returns text
  language sql immutable
as $$
  select case
    when upper(trim(p)) ~ '^[0-9]{4}[A-Z]$' then substr(upper(trim(p)), 1, 2) || '.' || substr(upper(trim(p)), 3)
    when upper(trim(p)) ~ '^[0-9]{2}\.[0-9]{2}[A-Z]$' then upper(trim(p))
    else null end;
$$;

-- 4. Note une liste d'établissements [{ "rome": "K1201", "siret": "…", "naf": "8790B" }, …] et met la synthèse à jour
--    pour les métiers concernés. Renvoie le nombre d'établissements retenus.
create or replace function public.ft_noter_observations(p jsonb) returns integer
  language plpgsql
  set search_path = public
as $$
declare
  n integer;
begin
  with brut as (
    select distinct on (e->>'rome', e->>'siret')
           upper(e->>'rome') as rome_code, e->>'siret' as siret, public.naf_accomp(e->>'naf') as naf
    from jsonb_array_elements(coalesce(p, '[]'::jsonb)) e
    where jsonb_typeof(e) = 'object'
  ), valides as (
    select b.* from brut b
    where b.siret ~ '^[0-9]{14}$'
      and exists (select 1 from public.rome r where r.code = b.rome_code)
      and exists (select 1 from public.naf f where f.code = b.naf)
  ), ecrits as (
    insert into public.rome_naf_etab (rome_code, siret, naf, vu_le)
    select rome_code, siret, naf, now() from valides
    on conflict (rome_code, siret) do update set naf = excluded.naf, vu_le = excluded.vu_le
    returning rome_code
  )
  select count(*) into n from ecrits;

  -- Synthèse refaite pour les métiers touchés
  delete from public.rome_naf_observe o
  where o.rome_code in (select distinct upper(e->>'rome') from jsonb_array_elements(coalesce(p, '[]'::jsonb)) e where jsonb_typeof(e) = 'object');
  insert into public.rome_naf_observe (rome_code, naf, nb_etab, maj_le)
  select t.rome_code, t.naf, count(*), now()
  from public.rome_naf_etab t
  where t.rome_code in (select distinct upper(e->>'rome') from jsonb_array_elements(coalesce(p, '[]'::jsonb)) e where jsonb_typeof(e) = 'object')
  group by t.rome_code, t.naf;

  return n;
end;
$$;

-- 5. Droits : RLS partout ; le site lit seulement la synthèse ; la fonction SQL est réservée à la fonction serveur.
alter table public.rome_naf_etab    enable row level security;
alter table public.rome_naf_observe enable row level security;
drop policy if exists "lecture connectee" on public.rome_naf_observe;
create policy "lecture connectee" on public.rome_naf_observe for select to authenticated using (true);

revoke all on table public.rome_naf_etab, public.rome_naf_observe from anon, authenticated;
grant select on table public.rome_naf_observe to authenticated;
grant select, insert, update, delete on table public.rome_naf_etab, public.rome_naf_observe to service_role;

revoke all on function public.ft_noter_observations(jsonb) from public, anon, authenticated;
grant execute on function public.ft_noter_observations(jsonb) to service_role;
grant execute on function public.naf_accomp(text) to anon, authenticated, service_role;

-- 6. Reprise des recherches déjà gardées dans le cache (essais des 9 et 10 décembre) : elles comptent aussi.
select public.ft_noter_observations(coalesce(jsonb_agg(
         jsonb_build_object(
           'rome', coalesce(i->>'rome', substring(c.cle from 'rome=([A-N][0-9]{4})')),
           'siret', i->>'siret',
           'naf', i->>'naf'))
       , '[]'::jsonb))
from public.ft_cache c
cross join lateral jsonb_array_elements(case when jsonb_typeof(c.reponse->'items') = 'array' then c.reponse->'items' else '[]'::jsonb end) i
where c.cle like 'lbb/recherche?%';

commit;

-- Contrôle (deux nombres : métiers ROME déjà observés, lignes de synthèse ; 0 et 0 est normal avant le premier apprentissage)
select (select count(distinct rome_code) from public.rome_naf_observe) as metiers_observes,
       (select count(*) from public.rome_naf_observe) as lignes;
