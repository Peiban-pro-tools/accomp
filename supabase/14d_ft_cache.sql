-- accomp – script 14d : cache des réponses France Travail (lot FT1)
-- 9 décembre 2026. À coller dans Supabase → SQL Editor → Run.
-- Table utilisée uniquement par la fonction serveur « france-travail » (clé service_role).
-- Le site (anon, authenticated) n'y a aucun accès direct.

create table if not exists public.ft_cache (
  cle        text primary key,
  reponse    jsonb       not null,
  cree_le    timestamptz not null default now(),
  expire_le  timestamptz not null
);

comment on table public.ft_cache is
  'Cache des réponses des API France Travail (La Bonne Boîte…), 7 jours par défaut. Écrit et lu seulement par la fonction serveur france-travail.';

create index if not exists ft_cache_expire_le_idx on public.ft_cache (expire_le);

-- RLS activée, aucune règle : personne d'autre que service_role ne peut lire ou écrire.
alter table public.ft_cache enable row level security;

-- GRANT explicites (règle Supabase depuis le 30 octobre 2026)
revoke all on table public.ft_cache from anon, authenticated;
grant select, insert, update, delete on table public.ft_cache to service_role;
