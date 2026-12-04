-- =====================================================================
-- accomp : logement social (parc RPLS, demandes, attributions, bailleurs)
-- À coller dans l'éditeur SQL de Supabase, après 05_logement_mobilite.sql.
-- Généré par scripts/gen_06_logement_social.py le 2026-12-04.
-- Attendu à la fin : 148 communes RPLS (19270 logements sociaux),
--   97 lignes « typologie » et 67 lignes « bailleur » pour 19 communes.
-- Peut être relancé sans créer de doublons (les chiffres sont mis à jour).
-- Mise à jour : une fois par an (RPLS publié vers janvier ; chiffres 2026 du site à relever).
-- =====================================================================

begin;

-- 1. Tables ------------------------------------------------------------
create table if not exists public.logement_parc (
  annee_ref               smallint not null check (annee_ref between 2000 and 2100),
  commune_insee           text not null references public.communes (code_insee),
  logements               integer check (logements >= 0),
  densite_pour_100_rp     numeric(6,2),
  logements_qpv           integer check (logements_qpv >= 0),
  logements_1p            integer check (logements_1p >= 0),
  logements_2p            integer check (logements_2p >= 0),
  logements_3p            integer check (logements_3p >= 0),
  logements_4p            integer check (logements_4p >= 0),
  logements_5p_plus       integer check (logements_5p_plus >= 0),
  logements_plai          integer check (logements_plai >= 0),
  mises_en_service_rpls_2023 integer check (mises_en_service_rpls_2023 >= 0),
  mises_en_service_rpls_2024 integer check (mises_en_service_rpls_2024 >= 0),
  mises_en_service_rpls_2025 integer check (mises_en_service_rpls_2025 >= 0),
  taux_vacance            numeric(6,2),
  taux_mobilite           numeric(6,2),
  loyer_moyen_m2          numeric(6,2),
  source_id               bigint references public.sources (id),
  primary key (annee_ref, commune_insee)
);
comment on table public.logement_parc is 'Parc social par commune (RPLS, SDES), au 1er janvier de annee_ref. Hors foyers, FJT et résidences sociales. Valeurs vides = secret statistique.';
comment on column public.logement_parc.loyer_moyen_m2 is 'Loyer moyen en euros par m² de surface habitable, hors charges [À VÉRIFIER dans la documentation RPLS].';
comment on column public.logement_parc.mises_en_service_rpls_2025 is 'Colonne « Mises en service au 1er janvier 2025 » du RPLS (idem pour 2024 et 2023).';

create table if not exists public.logement_demande (
  annee                   smallint not null check (annee between 2000 and 2100),
  commune_insee           text not null references public.communes (code_insee),
  typologie               text not null check (typologie in ('T1', 'T2', 'T3', 'T4', 'T5', 'T6')),
  logements               integer check (logements >= 0),
  demandes_en_attente     integer check (demandes_en_attente >= 0),
  logements_attribues     integer check (logements_attribues >= 0),
  source_id               bigint references public.sources (id),
  primary key (annee, commune_insee, typologie)
);
comment on table public.logement_demande is 'Demandes en attente et attributions par commune et typologie (T1 = 1 pièce ou studio). Source : demande-logement-social.gouv.fr. Définition exacte de « demandes en attente » [À VÉRIFIER].';

create table if not exists public.logement_bailleurs (
  annee                   smallint not null check (annee between 2000 and 2100),
  commune_insee           text not null references public.communes (code_insee),
  bailleur                text not null,
  logements               integer check (logements >= 0),
  logements_attribues     integer check (logements_attribues >= 0),
  source_id               bigint references public.sources (id),
  primary key (annee, commune_insee, bailleur)
);
comment on table public.logement_bailleurs is 'Parc et attributions par bailleur et par commune (libellé du bailleur tel que publié). Source : demande-logement-social.gouv.fr.';

create index if not exists logement_parc_commune_idx      on public.logement_parc (commune_insee);
create index if not exists logement_demande_commune_idx   on public.logement_demande (commune_insee);
create index if not exists logement_bailleurs_commune_idx on public.logement_bailleurs (commune_insee);
create index if not exists logement_bailleurs_nom_idx     on public.logement_bailleurs (bailleur);

-- 2. RLS et droits explicites (lecture seule pour les personnes connectées, rien pour anon)
alter table public.logement_parc      enable row level security;
alter table public.logement_demande   enable row level security;
alter table public.logement_bailleurs enable row level security;

drop policy if exists "lecture connectee" on public.logement_parc;
drop policy if exists "lecture connectee" on public.logement_demande;
drop policy if exists "lecture connectee" on public.logement_bailleurs;
create policy "lecture connectee" on public.logement_parc      for select to authenticated using (true);
create policy "lecture connectee" on public.logement_demande   for select to authenticated using (true);
create policy "lecture connectee" on public.logement_bailleurs for select to authenticated using (true);

revoke all on public.logement_parc, public.logement_demande, public.logement_bailleurs from anon, authenticated;
grant select on public.logement_parc, public.logement_demande, public.logement_bailleurs to authenticated;

-- 3. Sources
insert into public.sources (titre, url, editeur, date_consultation)
  select 'SDES, Répertoire des logements locatifs des bailleurs sociaux (RPLS) au 1er janvier 2025, données communales', 'https://www.statistiques.developpement-durable.gouv.fr/recherche?text=RPLS', 'SDES', date '2026-12-04'
  where not exists (select 1 from public.sources where titre = 'SDES, Répertoire des logements locatifs des bailleurs sociaux (RPLS) au 1er janvier 2025, données communales');
insert into public.sources (titre, url, editeur, date_consultation)
  select 'demande-logement-social.gouv.fr, Offres par commune, année 2025 (relevé commune par commune)', 'https://www.demande-logement-social.gouv.fr/offres-par-commune', 'Ministère du Logement', date '2026-12-04'
  where not exists (select 1 from public.sources where titre = 'demande-logement-social.gouv.fr, Offres par commune, année 2025 (relevé commune par commune)');

-- 4. Parc social par commune (RPLS au 1er janvier 2025)
insert into public.logement_parc (annee_ref, commune_insee, logements, densite_pour_100_rp, logements_qpv, logements_1p, logements_2p, logements_3p, logements_4p, logements_5p_plus, logements_plai, mises_en_service_rpls_2023, mises_en_service_rpls_2024, mises_en_service_rpls_2025, taux_vacance, taux_mobilite, loyer_moyen_m2, source_id)
select 2025, v.commune_insee, v.logements, v.densite_pour_100_rp, v.logements_qpv, v.logements_1p, v.logements_2p, v.logements_3p, v.logements_4p, v.logements_5p_plus, v.logements_plai, v.mises_en_service_rpls_2023, v.mises_en_service_rpls_2024, v.mises_en_service_rpls_2025, v.taux_vacance, v.taux_mobilite, v.loyer_moyen_m2, s.id
from (values
  ('11005', 64, 10.63, 0, 0, 13, 27, 23, 1, 16, 0, 0, 0, 1.56, 3.12, 6.05),
  ('11008', 8, 3.68, 0, 0, 2, 6, 0, 0, 4, 0, 0, 0, 0.0, 12.5, null),
  ('11009', 97, 13.46, 0, 1, 23, 45, 26, 2, 15, 0, 7, 0, 4.26, 11.7, 6.06),
  ('11012', 22, 2.36, 0, 0, 4, 9, 4, 5, 3, 0, 0, 0, 0.0, 9.09, 5.34),
  ('11014', 33, 4.96, 0, 0, 0, 12, 21, 0, 3, 0, 0, 0, 3.03, 3.03, 6.21),
  ('11015', 3, 2.4, 0, 0, 0, 1, 2, 0, 0, 0, 0, 0, 0.0, 0.0, null),
  ('11018', 37, 6.72, 0, 0, 3, 14, 20, 0, 2, 0, 0, 0, 0.0, 2.7, 6.14),
  ('11021', 35, 14.4, 0, 0, 0, 21, 12, 2, 0, 0, 0, 0, 6.67, 13.33, 6.67),
  ('11022', 17, 3.17, 0, 5, 0, 12, 0, 0, 0, 0, 2, 0, 12.5, 0.0, 5.9),
  ('11023', 14, 4.56, 0, 0, 0, 7, 7, 0, 2, 0, 0, 0, 0.0, 7.14, 6.48),
  ('11027', 48, 13.97, 0, 0, 9, 11, 28, 0, 10, 0, 0, 13, 2.08, 5.71, 5.93),
  ('11028', 7, 3.66, 0, 0, 1, 6, 0, 0, 7, 0, 0, 0, 14.29, 14.29, null),
  ('11034', 39, 8.98, 0, 0, 6, 9, 20, 4, 5, 0, 0, 0, 0.0, 10.26, 7.05),
  ('11037', 23, 4.93, 0, 0, 3, 3, 2, 15, 2, 0, 0, 1, 0.0, 0.0, 4.5),
  ('11040', 36, 5.0, 0, 0, 8, 13, 15, 0, 6, 6, 0, 0, 2.78, 5.56, 6.48),
  ('11041', 32, 5.08, 0, 0, 6, 10, 16, 0, 12, 0, 0, 0, 0.0, 3.12, 6.34),
  ('11049', 158, 10.44, 0, 8, 26, 59, 54, 11, 17, 0, 12, 0, 0.68, 7.43, 5.94),
  ('11056', 2, 2.2, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0.0, 50.0, null),
  ('11059', 2, 2.97, 0, 0, 0, 2, 0, 0, 1, 0, 0, 0, 0.0, 0.0, null),
  ('11061', 2, 1.44, 0, 0, 0, 0, 2, 0, 1, 0, 0, 0, 0.0, 0.0, null),
  ('11064', 8, 4.59, 0, 0, 0, 0, 8, 0, 0, 0, 0, 0, 0.0, 0.0, null),
  ('11067', 12, 1.5, 0, 0, 0, 0, 12, 0, 4, 0, 0, 0, 0.0, 25.0, 5.97),
  ('11068', 140, 20.84, 0, 0, 20, 49, 56, 15, 20, 0, 50, 0, 3.28, 6.56, 6.09),
  ('11069', 4730, 20.27, 2750, 340, 804, 1669, 1510, 407, 250, 2, 7, 0, 2.39, 8.13, 6.2),
  ('11072', 2, 2.34, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0.0, 0.0, null),
  ('11076', 923, 16.77, 0, 5, 198, 357, 262, 101, 92, 30, 0, 19, 3.67, 8.65, 5.91),
  ('11080', 3, 3.51, 0, 0, 0, 3, 0, 0, 0, 0, 0, 0, 0.0, 33.33, null),
  ('11081', 42, 5.49, 0, 0, 0, 23, 16, 3, 5, 0, 0, 0, 0.0, 11.9, 6.35),
  ('11084', 33, 7.69, 0, 0, 4, 8, 20, 1, 11, 0, 0, 0, 0.0, 6.06, 6.24),
  ('11086', 29, 7.46, 0, 0, 0, 5, 24, 0, 6, 0, 0, 0, 0.0, 6.9, 6.3),
  ('11088', 28, 3.66, 0, 0, 6, 12, 9, 1, 10, 0, 0, 28, 46.43, 0.0, 6.21),
  ('11089', 2, 1.02, 0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0.0, 0.0, null),
  ('11091', 25, 4.81, 0, 1, 9, 2, 11, 2, 0, 0, 0, 0, 0.0, 10.0, 5.35),
  ('11098', 29, 7.04, 0, 0, 0, 0, 29, 0, 8, 0, 0, 0, 0.0, 17.24, 5.84),
  ('11099', 44, 4.04, 0, 0, 10, 24, 9, 1, 5, 0, 0, 0, 7.32, 7.32, 5.91),
  ('11102', 5, 1.95, 0, 0, 0, 4, 1, 0, 2, 0, 0, 0, 0.0, 60.0, null),
  ('11103', 73, 14.35, 0, 0, 10, 21, 26, 16, 5, 0, 0, 0, 1.52, 4.55, 5.98),
  ('11106', 232, 8.64, 0, 9, 48, 86, 78, 11, 57, 0, 29, 16, 1.76, 4.74, 6.43),
  ('11115', 35, 9.07, 0, 0, 0, 15, 11, 9, 0, 0, 0, 0, 2.94, 8.82, 5.37),
  ('11116', 85, 4.59, 0, 4, 23, 34, 23, 1, 16, 0, 0, 0, 0.0, 6.17, 6.5),
  ('11124', 17, 5.71, 0, 0, 0, 6, 9, 2, 0, 0, 0, 0, 0.0, 6.25, 6.56),
  ('11126', 4, 1.72, 0, 0, 0, 0, 4, 0, 0, 0, 0, 0, 0.0, 0.0, null),
  ('11129', 106, 11.56, 0, 10, 8, 34, 31, 23, 0, 0, 0, 0, 14.13, 11.96, 5.54),
  ('11130', 2, 1.69, 0, 0, 0, 1, 1, 0, 2, 0, 0, 0, 0.0, 50.0, null),
  ('11132', 6, 1.02, 0, 0, 0, 1, 3, 2, 2, 0, 0, 0, 0.0, 0.0, null),
  ('11136', 36, 10.34, 0, 0, 0, 13, 23, 0, 8, 0, 0, 0, 5.71, 17.14, 6.01),
  ('11138', 9, 3.43, 0, 0, 2, 3, 4, 0, 3, 0, 9, 0, 0.0, 11.11, null),
  ('11140', 59, 9.94, 0, 0, 16, 26, 12, 5, 14, 0, 0, 46, 1.69, 15.38, 6.11),
  ('11144', 17, 2.98, 0, 0, 0, 8, 8, 1, 5, 0, 0, 0, 0.0, 5.88, 6.03),
  ('11145', 97, 4.51, 0, 1, 18, 35, 43, 0, 29, 0, 0, 1, 0.0, 4.21, 6.26),
  ('11146', 7, 4.95, 0, 0, 0, 0, 5, 2, 0, 0, 0, 0, 0.0, 14.29, null),
  ('11151', 30, 12.11, 0, 0, 4, 13, 13, 0, 8, 0, 0, 0, 0.0, 3.33, 5.99),
  ('11153', 5, 4.39, 0, 0, 0, 0, 5, 0, 1, 0, 0, 0, 0.0, 0.0, null),
  ('11164', 27, 3.74, 0, 0, 6, 11, 7, 3, 10, 0, 14, 0, 0.0, 0.0, 6.21),
  ('11170', 134, 4.78, 0, 0, 23, 55, 53, 3, 23, 0, 2, 1, 0.75, 2.26, 6.27),
  ('11172', 22, 7.44, 0, 0, 0, 16, 5, 1, 0, 0, 0, 0, 4.76, 4.76, 6.52),
  ('11178', 10, 1.85, 0, 0, 0, 1, 9, 0, 4, 0, 0, 0, 0.0, 0.0, null),
  ('11179', 6, 13.19, 0, 0, 0, 0, 6, 0, 0, 0, 0, 0, 0.0, 16.67, null),
  ('11185', 5, 1.91, 0, 0, 1, 2, 1, 1, 2, 0, 0, 0, 0.0, 0.0, 6.26),
  ('11188', 93, 10.75, 0, 3, 12, 36, 42, 0, 29, 5, 0, 0, 0.0, 12.9, 6.29),
  ('11192', 109, 27.17, 0, 80, 5, 10, 14, 0, 9, 80, 27, 2, 0.0, 100.0, 6.01),
  ('11194', 13, 17.69, 0, 0, 2, 0, 8, 3, 1, 0, 0, 0, 7.69, 7.69, 6.4),
  ('11197', 56, 20.14, 0, 0, 10, 11, 32, 3, 14, 0, 0, 37, 1.79, 5.26, 5.72),
  ('11198', 8, 1.6, 0, 0, 4, 2, 2, 0, 0, 0, 0, 0, 0.0, 12.5, null),
  ('11199', 63, 9.41, 0, 11, 0, 9, 33, 10, 8, 0, 0, 24, 0.0, 0.0, 6.0),
  ('11201', 16, 4.51, 0, 0, 0, 5, 10, 1, 5, 0, 0, 0, 0.0, 6.25, 5.69),
  ('11202', 199, 7.65, 0, 1, 42, 61, 65, 30, 22, 21, 0, 0, 1.05, 6.32, 6.01),
  ('11203', 642, 13.28, 207, 4, 38, 214, 291, 95, 46, 0, 5, 0, 0.64, 8.97, 5.8),
  ('11206', 649, 12.77, 166, 37, 68, 224, 252, 68, 119, 26, 40, 10, 2.83, 6.71, 5.92),
  ('11215', 38, 9.55, 0, 1, 4, 22, 9, 2, 5, 0, 0, 0, 0.0, 2.63, 6.71),
  ('11217', 29, 4.81, 0, 0, 2, 14, 11, 2, 7, 0, 0, 0, 3.45, 3.45, 6.7),
  ('11220', 14, 4.11, 0, 0, 0, 2, 10, 2, 0, 0, 0, 0, 0.0, 15.38, 6.65),
  ('11222', 2, 2.31, 0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0.0, 0.0, null),
  ('11225', 30, 7.16, 0, 0, 4, 12, 13, 1, 9, 0, 0, 0, 0.0, 10.0, 5.8),
  ('11240', 1, 0.35, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0.0, 0.0, null),
  ('11251', 13, 3.4, 0, 0, 1, 5, 7, 0, 5, 0, 0, 0, 0.0, 0.0, 6.13),
  ('11253', 14, 3.55, 0, 0, 0, 2, 10, 2, 2, 0, 0, 0, 0.0, 14.29, 5.9),
  ('11254', 52, 5.95, 0, 0, 3, 24, 25, 0, 26, 0, 0, 0, 0.0, 7.69, 6.04),
  ('11255', 23, 3.95, 0, 0, 2, 16, 5, 0, 3, 0, 0, 0, 0.0, 4.35, 6.43),
  ('11257', 9, 8.11, 0, 0, 0, 0, 9, 0, 2, 0, 0, 0, 0.0, 37.5, null),
  ('11258', 4, 0.45, 0, 0, 2, 2, 0, 0, 1, 0, 0, 0, 0.0, 0.0, null),
  ('11259', 33, 7.17, 0, 0, 0, 5, 28, 0, 3, 0, 0, 0, 0.0, 6.25, 6.26),
  ('11260', 9, 12.33, 0, 0, 0, 4, 3, 2, 0, 0, 0, 0, 0.0, 0.0, null),
  ('11261', 15, 4.57, 0, 0, 0, 3, 12, 0, 4, 0, 0, 0, 0.0, 0.0, 6.21),
  ('11262', 6174, 20.86, 2463, 240, 1124, 2588, 1828, 394, 598, 13, 28, 14, 2.82, 7.19, 6.15),
  ('11266', 563, 18.29, 0, 0, 73, 216, 227, 47, 37, 0, 5, 0, 0.73, 7.44, 5.82),
  ('11267', 21, 3.83, 0, 0, 5, 8, 7, 1, 5, 0, 8, 0, 0.0, 0.0, 5.86),
  ('11268', 1, 2.09, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0.0, 0.0, null),
  ('11269', 93, 7.83, 0, 0, 15, 44, 31, 3, 16, 0, 0, 0, 0.0, 12.09, 6.52),
  ('11272', 34, 2.99, 0, 0, 5, 8, 21, 0, 8, 0, 4, 0, 0.0, 14.71, 6.09),
  ('11276', 31, 11.65, 0, 0, 2, 8, 15, 6, 4, 0, 0, 0, 0.0, 9.68, 5.27),
  ('11279', 75, 6.22, 0, 0, 23, 17, 26, 9, 14, 0, 0, 6, 0.0, 8.7, 7.19),
  ('11280', 63, 12.35, 0, 0, 10, 31, 22, 0, 18, 0, 0, 60, 41.27, 33.33, 6.17),
  ('11281', 76, 14.13, 0, 0, 9, 20, 46, 1, 19, 36, 0, 12, 0.0, 10.94, 6.07),
  ('11284', 21, 10.7, 0, 0, 0, 8, 12, 1, 3, 0, 0, 0, 4.76, 0.0, 6.46),
  ('11285', 28, 5.09, 0, 0, 15, 13, 0, 0, 5, 18, 0, 0, 0.0, 7.14, 6.94),
  ('11286', 14, 2.66, 0, 0, 0, 4, 8, 2, 2, 0, 0, 0, 7.14, 28.57, 6.04),
  ('11288', 38, 5.52, 0, 0, 0, 12, 25, 1, 9, 8, 2, 0, 0.0, 2.63, 5.9),
  ('11293', 15, 3.51, 0, 0, 6, 5, 4, 0, 5, 0, 0, 0, 0.0, 20.0, 6.01),
  ('11295', 18, 3.07, 0, 0, 1, 4, 11, 2, 12, 0, 0, 0, 0.0, 5.56, 5.59),
  ('11299', 5, 1.7, 0, 0, 1, 4, 0, 0, 0, 0, 0, 0, 20.0, 0.0, null),
  ('11301', 42, 7.87, 0, 0, 0, 6, 34, 2, 4, 0, 0, 0, 4.76, 2.38, 6.08),
  ('11302', 4, 2.71, 0, 0, 0, 2, 2, 0, 0, 0, 0, 0, 0.0, 0.0, null),
  ('11304', 252, 15.28, 0, 3, 39, 74, 75, 61, 5, 0, 0, 0, 6.72, 13.45, 5.22),
  ('11308', 6, 3.37, 0, 0, 0, 3, 3, 0, 2, 0, 0, 0, 0.0, 0.0, null),
  ('11311', 3, 2.46, 0, 0, 0, 2, 0, 1, 0, 0, 0, 0, 0.0, 0.0, null),
  ('11315', 34, 3.62, 0, 0, 6, 11, 13, 4, 8, 0, 0, 0, 2.94, 14.71, 6.06),
  ('11319', 3, 7.14, 0, 0, 1, 0, 2, 0, 3, 0, 0, 0, 0.0, 33.33, null),
  ('11325', 44, 19.78, 0, 0, 8, 4, 26, 6, 6, 0, 0, 0, 0.0, 0.0, 5.95),
  ('11327', 17, 6.67, 0, 0, 0, 6, 10, 1, 5, 0, 0, 0, 0.0, 0.0, 6.29),
  ('11336', 10, 4.17, 0, 0, 0, 2, 4, 4, 2, 0, 0, 0, 0.0, 0.0, null),
  ('11339', 4, 1.57, 0, 0, 0, 1, 3, 0, 1, 0, 0, 0, 0.0, 25.0, null),
  ('11344', 14, 4.27, 0, 0, 0, 6, 6, 2, 0, 0, 0, 0, 0.0, 22.22, 4.95),
  ('11353', 36, 4.27, 0, 0, 5, 13, 14, 4, 4, 0, 0, 0, 0.0, 11.43, 6.62),
  ('11360', 10, 1.12, 0, 0, 4, 4, 2, 0, 0, 0, 0, 0, 0.0, 20.0, null),
  ('11361', 19, 4.75, 0, 0, 8, 6, 5, 0, 6, 0, 0, 0, 0.0, 11.11, 5.97),
  ('11366', 13, 5.25, 0, 0, 0, 5, 7, 1, 2, 0, 0, 0, 0.0, 0.0, 6.06),
  ('11367', 68, 16.55, 0, 0, 0, 44, 12, 12, 5, 0, 0, 0, 0.0, 7.35, 6.07),
  ('11369', 106, 8.07, 0, 1, 18, 38, 42, 7, 23, 0, 20, 7, 1.92, 8.25, 6.47),
  ('11370', 53, 3.67, 0, 0, 4, 29, 17, 3, 10, 0, 0, 0, 1.92, 7.69, 6.18),
  ('11371', 30, 8.63, 0, 0, 5, 12, 9, 4, 5, 0, 0, 10, 0.0, 20.0, 7.42),
  ('11372', 34, 18.34, 0, 0, 2, 13, 16, 3, 3, 0, 0, 0, 0.0, 11.76, 6.01),
  ('11379', 236, 8.69, 0, 8, 53, 95, 71, 9, 59, 0, 59, 33, 0.43, 11.56, 6.43),
  ('11381', 4, 5.88, 0, 0, 0, 2, 2, 0, 0, 0, 0, 0, 0.0, 0.0, null),
  ('11386', 8, 4.4, 0, 0, 0, 2, 6, 0, 3, 0, 0, 0, 0.0, 12.5, null),
  ('11391', 2, 14.88, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0.0, 0.0, null),
  ('11392', 4, 2.75, 0, 0, 2, 1, 1, 0, 1, 0, 0, 0, 0.0, 50.0, null),
  ('11396', 12, 4.25, 0, 0, 0, 3, 9, 0, 4, 0, 0, 0, 0.0, 33.33, 6.13),
  ('11397', 418, 16.84, 0, 4, 14, 152, 179, 69, 6, 0, 0, 0, 6.33, 8.61, 5.65),
  ('11398', 24, 18.58, 0, 0, 4, 12, 8, 0, 4, 0, 0, 0, 0.0, 12.5, 6.49),
  ('11401', 32, 7.73, 0, 0, 0, 32, 0, 0, 0, 0, 0, 0, 0.0, 9.68, 6.68),
  ('11404', 47, 11.29, 0, 0, 8, 16, 18, 5, 15, 0, 0, 0, 0.0, 2.13, 5.92),
  ('11405', 10, 3.56, 0, 0, 0, 2, 8, 0, 0, 0, 0, 4, 0.0, 20.0, null),
  ('11410', 3, 0.75, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0.0, 0.0, null),
  ('11418', 52, 9.99, 0, 0, 12, 18, 22, 0, 15, 0, 0, 14, 3.92, 13.51, 6.16),
  ('11421', 38, 14.66, 0, 0, 4, 17, 17, 0, 11, 0, 0, 0, 0.0, 15.79, 6.08),
  ('11422', 8, 5.11, 0, 0, 5, 3, 0, 0, 3, 0, 0, 6, 0.0, 0.0, null),
  ('11425', 42, 5.7, 0, 0, 0, 6, 36, 0, 7, 0, 0, 0, 2.38, 4.76, 5.87),
  ('11426', 46, 8.36, 0, 0, 8, 7, 31, 0, 9, 0, 0, 0, 2.17, 6.52, 6.09),
  ('11428', 1, 0.88, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 100.0, 0.0, null),
  ('11429', 124, 6.37, 0, 1, 29, 44, 47, 3, 36, 37, 0, 0, 1.64, 9.84, 6.21),
  ('11430', 27, 4.7, 0, 0, 0, 11, 15, 1, 6, 0, 0, 0, 0.0, 7.41, 5.98),
  ('11432', 1, 0.77, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0.0, 100.0, null),
  ('11433', 85, 17.78, 0, 1, 12, 34, 25, 13, 11, 0, 0, 6, 1.18, 8.86, 5.88),
  ('11434', 37, 6.32, 0, 0, 13, 7, 9, 8, 7, 0, 0, 8, 5.41, 6.9, 5.26),
  ('11435', 7, 7.89, 0, 0, 0, 1, 6, 0, 1, 0, 0, 0, 0.0, 14.29, null),
  ('11437', 14, 3.74, 0, 0, 8, 3, 3, 0, 3, 0, 0, 0, 0.0, 7.69, 6.37),
  ('11441', 24, 1.99, 0, 0, 0, 15, 9, 0, 6, 1, 0, 3, 0.0, 10.0, 5.86)
) as v (commune_insee, logements, densite_pour_100_rp, logements_qpv, logements_1p, logements_2p, logements_3p, logements_4p, logements_5p_plus, logements_plai, mises_en_service_rpls_2023, mises_en_service_rpls_2024, mises_en_service_rpls_2025, taux_vacance, taux_mobilite, loyer_moyen_m2)
join public.sources s on s.titre = 'SDES, Répertoire des logements locatifs des bailleurs sociaux (RPLS) au 1er janvier 2025, données communales'
on conflict (annee_ref, commune_insee) do update set
  logements = excluded.logements,
  densite_pour_100_rp = excluded.densite_pour_100_rp,
  logements_qpv = excluded.logements_qpv,
  logements_1p = excluded.logements_1p,
  logements_2p = excluded.logements_2p,
  logements_3p = excluded.logements_3p,
  logements_4p = excluded.logements_4p,
  logements_5p_plus = excluded.logements_5p_plus,
  logements_plai = excluded.logements_plai,
  mises_en_service_rpls_2023 = excluded.mises_en_service_rpls_2023,
  mises_en_service_rpls_2024 = excluded.mises_en_service_rpls_2024,
  mises_en_service_rpls_2025 = excluded.mises_en_service_rpls_2025,
  taux_vacance = excluded.taux_vacance,
  taux_mobilite = excluded.taux_mobilite,
  loyer_moyen_m2 = excluded.loyer_moyen_m2,
  source_id = excluded.source_id;

-- 5. Demandes et attributions par typologie
insert into public.logement_demande (annee, commune_insee, typologie, logements, demandes_en_attente, logements_attribues, source_id)
select v.annee, v.commune_insee, v.typologie, v.logements, v.demandes, v.attribues, s.id
from (values
  (2025, '11262', 'T1', 132, 547, 24),
  (2025, '11262', 'T2', 1089, 1449, 80),
  (2025, '11262', 'T3', 2523, 1189, 233),
  (2025, '11262', 'T4', 1762, 854, 109),
  (2025, '11262', 'T5', 357, 155, 18),
  (2025, '11262', 'T6', 12, 0, 1),
  (2025, '11069', 'T1', 289, 390, 41),
  (2025, '11069', 'T2', 781, 793, 73),
  (2025, '11069', 'T3', 1634, 627, 129),
  (2025, '11069', 'T4', 1458, 470, 103),
  (2025, '11069', 'T5', 381, 117, 19),
  (2025, '11069', 'T6', 7, 0, 1),
  (2025, '11076', 'T1', 4, 85, 0),
  (2025, '11076', 'T2', 194, 188, 12),
  (2025, '11076', 'T3', 342, 189, 36),
  (2025, '11076', 'T4', 250, 129, 19),
  (2025, '11076', 'T5', 86, 19, 6),
  (2025, '11076', 'T6', 1, 0, 0),
  (2025, '11206', 'T1', 23, 46, 2),
  (2025, '11206', 'T2', 63, 155, 17),
  (2025, '11206', 'T3', 210, 102, 39),
  (2025, '11206', 'T4', 225, 71, 49),
  (2025, '11206', 'T5', 47, 14, 4),
  (2025, '11206', 'T6', 4, 0, 0),
  (2025, '11203', 'T1', 2, 31, 0),
  (2025, '11203', 'T2', 37, 102, 4),
  (2025, '11203', 'T3', 204, 116, 15),
  (2025, '11203', 'T4', 275, 87, 19),
  (2025, '11203', 'T5', 84, 18, 3),
  (2025, '11203', 'T6', 3, 0, 0),
  (2025, '11266', 'T2', 73, 111, 4),
  (2025, '11266', 'T3', 210, 96, 16),
  (2025, '11266', 'T4', 221, 53, 14),
  (2025, '11266', 'T5', 47, 6, 3),
  (2025, '11397', 'T1', 4, 14, 1),
  (2025, '11397', 'T2', 14, 43, 2),
  (2025, '11397', 'T3', 146, 36, 19),
  (2025, '11397', 'T4', 172, 45, 15),
  (2025, '11397', 'T5', 59, 5, 1),
  (2025, '11304', 'T1', 1, 12, 1),
  (2025, '11304', 'T2', 39, 20, 4),
  (2025, '11304', 'T3', 70, 10, 5),
  (2025, '11304', 'T4', 70, 7, 6),
  (2025, '11304', 'T5', 53, 4, 2),
  (2025, '11304', 'T6', 5, 0, 1),
  (2025, '11379', 'T1', 6, 14, 8),
  (2025, '11379', 'T2', 51, 60, 12),
  (2025, '11379', 'T3', 92, 61, 9),
  (2025, '11379', 'T4', 69, 34, 5),
  (2025, '11379', 'T5', 9, 4, 1),
  (2025, '11106', 'T1', 9, 8, 1),
  (2025, '11106', 'T2', 47, 65, 6),
  (2025, '11106', 'T3', 85, 44, 18),
  (2025, '11106', 'T4', 76, 47, 9),
  (2025, '11106', 'T5', 10, 5, 1),
  (2025, '11202', 'T1', 1, 24, 0),
  (2025, '11202', 'T2', 41, 82, 3),
  (2025, '11202', 'T3', 58, 75, 2),
  (2025, '11202', 'T4', 60, 32, 2),
  (2025, '11202', 'T5', 30, 5, 1),
  (2025, '11049', 'T1', 7, 12, 1),
  (2025, '11049', 'T2', 25, 44, 13),
  (2025, '11049', 'T3', 57, 46, 14),
  (2025, '11049', 'T4', 50, 37, 12),
  (2025, '11049', 'T5', 8, 7, 3),
  (2025, '11049', 'T6', 1, 0, 0),
  (2025, '11068', 'T2', 20, 17, 4),
  (2025, '11068', 'T3', 39, 17, 4),
  (2025, '11068', 'T4', 52, 12, 4),
  (2025, '11068', 'T5', 10, 3, 0),
  (2025, '11068', 'T6', 1, 0, 0),
  (2025, '11170', 'T2', 23, 183, 0),
  (2025, '11170', 'T3', 55, 108, 1),
  (2025, '11170', 'T4', 53, 45, 0),
  (2025, '11170', 'T5', 3, 4, 0),
  (2025, '11429', 'T1', 1, 13, 0),
  (2025, '11429', 'T2', 28, 47, 7),
  (2025, '11429', 'T3', 43, 51, 2),
  (2025, '11429', 'T4', 47, 25, 0),
  (2025, '11429', 'T5', 3, 5, 0),
  (2025, '11192', 'T2', 5, 1, 3),
  (2025, '11192', 'T3', 10, 7, 4),
  (2025, '11192', 'T4', 14, 5, 11),
  (2025, '11129', 'T1', 10, 6, 1),
  (2025, '11129', 'T2', 7, 12, 1),
  (2025, '11129', 'T3', 32, 5, 5),
  (2025, '11129', 'T4', 29, 3, 2),
  (2025, '11129', 'T5', 14, 0, 1),
  (2025, '11369', 'T1', 1, 4, 0),
  (2025, '11369', 'T2', 15, 28, 1),
  (2025, '11369', 'T3', 32, 32, 4),
  (2025, '11369', 'T4', 42, 15, 2),
  (2025, '11369', 'T5', 6, 4, 0),
  (2025, '11369', 'T6', 1, 0, 0),
  (2025, '11398', 'T2', 4, 6, 1),
  (2025, '11398', 'T3', 12, 1, 2),
  (2025, '11398', 'T4', 8, 3, 2)
) as v (annee, commune_insee, typologie, logements, demandes, attribues)
join public.sources s on s.titre = 'demande-logement-social.gouv.fr, Offres par commune, année 2025 (relevé commune par commune)'
on conflict (annee, commune_insee, typologie) do update set
  logements = excluded.logements, demandes_en_attente = excluded.demandes_en_attente,
  logements_attribues = excluded.logements_attribues, source_id = excluded.source_id;

-- 6. Parc et attributions par bailleur
insert into public.logement_bailleurs (annee, commune_insee, bailleur, logements, logements_attribues, source_id)
select v.annee, v.commune_insee, v.bailleur, v.logements, v.attribues, s.id
from (values
  (2025, '11262', 'DOMITIA HABITAT OPH', 3406, 284),
  (2025, '11262', 'ALOGEA', 1050, 71),
  (2025, '11262', 'S.C.P. MARCOU HABITAT', 562, 33),
  (2025, '11262', 'O.P.H. DE L''AUDE - HABITAT AUDOIS', 307, 20),
  (2025, '11262', 'SA HLM TROIS MOULINS HABITAT', 160, 19),
  (2025, '11262', 'S.A. ERILIA', 153, 9),
  (2025, '11262', '3F OCCITANIE', 117, 15),
  (2025, '11262', 'S.A. PROMOLOGIS S.A M.A.I HLM', 55, 11),
  (2025, '11262', 'Patrimoine S.A Languedocienne', 54, 3),
  (2025, '11262', 'FONCIERE RU 01/2011', 10, 0),
  (2025, '11262', 'FONCIERE D''HABITAT ET HUMANISME', 1, 0),
  (2025, '11262', 'S.A. FDI HABITAT', 0, 0),
  (2025, '11203', 'O.P.H. DE L''AUDE - HABITAT AUDOIS', 387, 31),
  (2025, '11203', 'S.C.P. MARCOU HABITAT', 152, 6),
  (2025, '11203', 'ALOGEA', 66, 4),
  (2025, '11069', 'O.P.H. DE L''AUDE - HABITAT AUDOIS', 2334, 187),
  (2025, '11069', 'ALOGEA', 1564, 128),
  (2025, '11069', 'S.C.P. MARCOU HABITAT', 612, 47),
  (2025, '11069', 'Patrimoine S.A Languedocienne', 25, 4),
  (2025, '11069', 'FONCIERE DI 01/2005', 15, 0),
  (2025, '11069', 'S.E.M. CDC Habitat', 0, 0),
  (2025, '11206', 'ALOGEA', 177, 18),
  (2025, '11206', 'O.P.H. DE L''AUDE - HABITAT AUDOIS', 173, 68),
  (2025, '11206', 'S.C.P. MARCOU HABITAT', 154, 20),
  (2025, '11206', 'S.A. ERILIA', 68, 5),
  (2025, '11076', 'O.P.H. DE L''AUDE - HABITAT AUDOIS', 391, 30),
  (2025, '11076', 'ALOGEA', 300, 18),
  (2025, '11076', 'SA HLM TROIS MOULINS HABITAT', 101, 12),
  (2025, '11076', 'S.C.P. MARCOU HABITAT', 50, 5),
  (2025, '11076', 'S.A. ERILIA', 35, 8),
  (2025, '11076', 'S.E.M. CDC Habitat', 0, 0),
  (2025, '11202', 'ALOGEA', 190, 8),
  (2025, '11304', 'O.P.H. DE L''AUDE - HABITAT AUDOIS', 228, 19),
  (2025, '11304', 'ALOGEA', 10, 0),
  (2025, '11304', 'S.C.P. MARCOU HABITAT', 0, 0),
  (2025, '11398', 'O.P.H. DE L''AUDE - HABITAT AUDOIS', 16, 4),
  (2025, '11398', 'S.C.P. MARCOU HABITAT', 8, 1),
  (2025, '11266', 'ALOGEA', 295, 19),
  (2025, '11266', 'O.P.H. DE L''AUDE - HABITAT AUDOIS', 226, 17),
  (2025, '11266', 'S.C.P. MARCOU HABITAT', 30, 1),
  (2025, '11397', 'O.P.H. DE L''AUDE - HABITAT AUDOIS', 306, 23),
  (2025, '11397', 'ALOGEA', 89, 15),
  (2025, '11379', 'S.C.P. MARCOU HABITAT', 147, 18),
  (2025, '11379', 'Patrimoine S.A Languedocienne', 69, 9),
  (2025, '11379', 'ALOGEA', 11, 2),
  (2025, '11379', 'O.P.H. DE L''AUDE - HABITAT AUDOIS', 0, 0),
  (2025, '11106', 'S.C.P. MARCOU HABITAT', 145, 14),
  (2025, '11106', 'ALOGEA', 74, 20),
  (2025, '11106', 'DOMITIA HABITAT OPH', 6, 1),
  (2025, '11106', 'CDC HABITAT SOCIAL SA H.L.M.', 2, 0),
  (2025, '11049', 'O.P.H. DE L''AUDE - HABITAT AUDOIS', 93, 5),
  (2025, '11049', 'S.C.P. MARCOU HABITAT', 52, 12),
  (2025, '11049', 'ALOGEA', 3, 26),
  (2025, '11068', 'O.P.H. DE L''AUDE - HABITAT AUDOIS', 122, 12),
  (2025, '11068', 'ALOGEA', 0, 0),
  (2025, '11170', 'S.C.P. MARCOU HABITAT', 73, 5),
  (2025, '11170', 'O.P.H. DE L''AUDE - HABITAT AUDOIS', 61, 0),
  (2025, '11429', 'S.C.P. MARCOU HABITAT', 54, 5),
  (2025, '11429', 'ALOGEA', 34, 4),
  (2025, '11429', 'O.P.H. DE L''AUDE - HABITAT AUDOIS', 34, 0),
  (2025, '11192', 'O.P.H. DE L''AUDE - HABITAT AUDOIS', 29, 18),
  (2025, '11192', 'ALOGEA', 0, 0),
  (2025, '11129', 'ALOGEA', 75, 8),
  (2025, '11129', 'S.C.P. MARCOU HABITAT', 17, 2),
  (2025, '11369', 'O.P.H. DE L''AUDE - HABITAT AUDOIS', 37, 1),
  (2025, '11369', 'ALOGEA', 30, 4),
  (2025, '11369', 'DOMITIA HABITAT OPH', 30, 2)
) as v (annee, commune_insee, bailleur, logements, attribues)
join public.sources s on s.titre = 'demande-logement-social.gouv.fr, Offres par commune, année 2025 (relevé commune par commune)'
on conflict (annee, commune_insee, bailleur) do update set
  logements = excluded.logements, logements_attribues = excluded.logements_attribues,
  source_id = excluded.source_id;

-- 7. Contrôle
select 'logement_parc' as table_, count(*) as lignes, sum(logements) as logements from public.logement_parc where annee_ref = 2025
union all
select 'logement_demande', count(*), sum(demandes_en_attente) from public.logement_demande where annee = 2025
union all
select 'logement_bailleurs', count(*), sum(logements_attribues) from public.logement_bailleurs where annee = 2025;

commit;
