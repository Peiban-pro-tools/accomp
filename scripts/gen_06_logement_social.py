#!/usr/bin/env python3
"""Génère supabase/06_logement_social.sql (logement social : parc, demandes, attributions, bailleurs).

Deux sources publiques, gardées séparées (dates et périmètres différents) :
1. RPLS au 1er janvier 2025 (SDES) : le parc social de chaque commune de l'Aude (taille, mises en service,
   vacance, mobilité, loyer moyen). Fichier « Données nationales : régions, départements, EPCI et communes ».
2. demande-logement-social.gouv.fr, « Offres par commune », année 2025 : demandes en attente et logements
   attribués par typologie, et parc et attributions par bailleur. Relevé à la main commune par commune
   (19 communes, plus de 80 % du parc social de l'Aude) dans data/logement/*.csv.

Usage :
  # (une fois par an) extraire l'Aude du fichier RPLS national :
  python3 scripts/gen_06_logement_social.py --rpls FICHIER_RPLS.xlsx
  # produire le script SQL à partir des trois CSV de data/logement/ :
  python3 scripts/gen_06_logement_social.py supabase/06_logement_social.sql
"""
import csv
import os
import sys

RACINE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
DOSSIER = os.path.join(RACINE, 'data', 'logement')
CSV_RPLS = os.path.join(DOSSIER, 'rpls-aude-2025.csv')
CSV_TYPO = os.path.join(DOSSIER, 'demande-logement-social-typologies-2025.csv')
CSV_BAIL = os.path.join(DOSSIER, 'demande-logement-social-bailleurs-2025.csv')
DATE = '2026-12-04'

SOURCE_RPLS = ("SDES, Répertoire des logements locatifs des bailleurs sociaux (RPLS) au 1er janvier 2025, "
               "données communales")
URL_RPLS = 'https://www.statistiques.developpement-durable.gouv.fr/recherche?text=RPLS'
SOURCE_DLS = ("demande-logement-social.gouv.fr, Offres par commune, année 2025 "
              "(relevé commune par commune)")
URL_DLS = 'https://www.demande-logement-social.gouv.fr/offres-par-commune'

# Colonnes RPLS gardées : nom dans le fichier -> nom dans la base
COLONNES_RPLS = [
    ('nb_ls', 'logements'), ('densite', 'densite_pour_100_rp'), ('nb_ls_en_qpv', 'logements_qpv'),
    ('nb_ls_1piece', 'logements_1p'), ('nb_ls_2piece', 'logements_2p'), ('nb_ls_3piece', 'logements_3p'),
    ('nb_ls_4piece', 'logements_4p'), ('nb_ls_5piece_plus', 'logements_5p_plus'),
    ('nb_ls_plai', 'logements_plai'),
    ('nv_mes_2023', 'mises_en_service_rpls_2023'), ('nv_mes_2024', 'mises_en_service_rpls_2024'),
    ('nv_mes', 'mises_en_service_rpls_2025'),
    ('tx_vac', 'taux_vacance'), ('tx_mob', 'taux_mobilite'), ('loymoy', 'loyer_moyen_m2'),
]
DECIMALES = {'densite_pour_100_rp', 'taux_vacance', 'taux_mobilite', 'loyer_moyen_m2'}


def extraire_rpls(xlsx):
    import openpyxl
    wb = openpyxl.load_workbook(xlsx, read_only=True)
    lignes = list(wb['COMMUNE'].iter_rows(values_only=True))
    entete = lignes[5]
    ix = {k: i for i, k in enumerate(entete)}
    sortie = []
    for r in lignes[6:]:
        code = r[ix['DEPCOM_ARM']]
        if not code or not str(code).startswith('11'):
            continue
        ligne = {'commune_insee': str(code), 'commune': str(r[ix['LIBCOM_DEP']]).replace(' (11)', '')}
        for src, dst in COLONNES_RPLS:
            v = r[ix[src]]
            if v in (None, '', 's', 'nd', '*') or isinstance(v, str):
                ligne[dst] = ''  # secret statistique ou non disponible
            else:
                ligne[dst] = round(float(v), 2) if dst in DECIMALES else int(v)
        sortie.append(ligne)
    sortie.sort(key=lambda d: d['commune_insee'])
    with open(CSV_RPLS, 'w', newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, fieldnames=['commune_insee', 'commune'] + [d for _, d in COLONNES_RPLS])
        w.writeheader()
        w.writerows(sortie)
    print(f'{len(sortie)} communes de l\'Aude écrites dans {CSV_RPLS}')


def q(v):
    if v is None or v == '':
        return 'null'
    if isinstance(v, (int, float)):
        return str(v)
    return "'" + str(v).replace("'", "''") + "'"


def lire(chemin):
    with open(chemin, encoding='utf-8') as f:
        return list(csv.DictReader(f))


def generer(sortie):
    rpls = lire(CSV_RPLS)
    typo = lire(CSV_TYPO)
    bail = lire(CSV_BAIL)
    cols = [d for _, d in COLONNES_RPLS]

    def valeurs_rpls(r):
        return '(' + ', '.join([q(r['commune_insee'])] + [r[c] if r[c] != '' else 'null' for c in cols]) + ')'

    def valeurs_typo(r):
        return f"({r['annee']}, {q(r['commune_insee'])}, {q(r['typologie'])}, {r['logements']}, {r['demandes_en_attente']}, {r['logements_attribues']})"

    def valeurs_bail(r):
        return f"({r['annee']}, {q(r['commune_insee'])}, {q(r['bailleur'])}, {r['logements']}, {r['logements_attribues']})"

    n_communes_dls = len({r['commune_insee'] for r in typo})
    total_rpls = sum(int(r['logements'] or 0) for r in rpls)

    sql = f"""-- =====================================================================
-- accomp : logement social (parc RPLS, demandes, attributions, bailleurs)
-- À coller dans l'éditeur SQL de Supabase, après 05_logement_mobilite.sql.
-- Généré par scripts/gen_06_logement_social.py le {DATE}.
-- Attendu à la fin : {len(rpls)} communes RPLS ({total_rpls} logements sociaux),
--   {len(typo)} lignes « typologie » et {len(bail)} lignes « bailleur » pour {n_communes_dls} communes.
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
  select {q(SOURCE_RPLS)}, {q(URL_RPLS)}, 'SDES', date '{DATE}'
  where not exists (select 1 from public.sources where titre = {q(SOURCE_RPLS)});
insert into public.sources (titre, url, editeur, date_consultation)
  select {q(SOURCE_DLS)}, {q(URL_DLS)}, 'Ministère du Logement', date '{DATE}'
  where not exists (select 1 from public.sources where titre = {q(SOURCE_DLS)});

-- 4. Parc social par commune (RPLS au 1er janvier 2025)
insert into public.logement_parc (annee_ref, commune_insee, {', '.join(cols)}, source_id)
select 2025, v.commune_insee, {', '.join('v.' + c for c in cols)}, s.id
from (values
  {(','+chr(10)+'  ').join(valeurs_rpls(r) for r in rpls)}
) as v (commune_insee, {', '.join(cols)})
join public.sources s on s.titre = {q(SOURCE_RPLS)}
on conflict (annee_ref, commune_insee) do update set
  {(','+chr(10)+'  ').join(f'{c} = excluded.{c}' for c in cols)},
  source_id = excluded.source_id;

-- 5. Demandes et attributions par typologie
insert into public.logement_demande (annee, commune_insee, typologie, logements, demandes_en_attente, logements_attribues, source_id)
select v.annee, v.commune_insee, v.typologie, v.logements, v.demandes, v.attribues, s.id
from (values
  {(','+chr(10)+'  ').join(valeurs_typo(r) for r in typo)}
) as v (annee, commune_insee, typologie, logements, demandes, attribues)
join public.sources s on s.titre = {q(SOURCE_DLS)}
on conflict (annee, commune_insee, typologie) do update set
  logements = excluded.logements, demandes_en_attente = excluded.demandes_en_attente,
  logements_attribues = excluded.logements_attribues, source_id = excluded.source_id;

-- 6. Parc et attributions par bailleur
insert into public.logement_bailleurs (annee, commune_insee, bailleur, logements, logements_attribues, source_id)
select v.annee, v.commune_insee, v.bailleur, v.logements, v.attribues, s.id
from (values
  {(','+chr(10)+'  ').join(valeurs_bail(r) for r in bail)}
) as v (annee, commune_insee, bailleur, logements, attribues)
join public.sources s on s.titre = {q(SOURCE_DLS)}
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
"""
    with open(sortie, 'w', encoding='utf-8') as f:
        f.write(sql)
    print(f'{sortie} écrit : {len(rpls)} communes RPLS, {len(typo)} typologies, {len(bail)} bailleurs.')


if __name__ == '__main__':
    if len(sys.argv) == 3 and sys.argv[1] == '--rpls':
        extraire_rpls(sys.argv[2])
    elif len(sys.argv) == 2:
        generer(sys.argv[1])
    else:
        print(__doc__)
        sys.exit(1)
