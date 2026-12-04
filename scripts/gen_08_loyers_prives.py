#!/usr/bin/env python3
"""Génère supabase/08_loyers_prives.sql (loyers du parc privé par commune de l'Aude).

Source : « Carte des loyers » 2025, indicateurs de loyers d'annonce par commune (ANIL et ministère
chargé du logement, à partir des données du Groupe SeLoger et de leboncoin), data.gouv.fr.
Loyers d'annonce charges comprises, en euros par m², pour des biens loués vides mis en location
au 3e trimestre 2025. Mention obligatoire : « Estimations ANIL, à partir des données du Groupe
SeLoger et de leboncoin ».

Les 4 fichiers de data.gouv.fr portent des noms en code. Pour les reconnaître : le guide
d'utilisation donne le nombre de mailles de chaque fichier (millésime 2025 : appartements 3 079,
T1-T2 1 976, T3 et plus 2 145, maisons 2 217) ; compter les valeurs distinctes de « id_zone ».

Usage :
  # (une fois par an) extraire l'Aude des 4 fichiers JSON :
  python3 scripts/gen_08_loyers_prives.py --appartement A.json --t1t2 B.json --t3plus C.json --maison D.json
  # produire le script SQL à partir du CSV de data/logement/ :
  python3 scripts/gen_08_loyers_prives.py supabase/08_loyers_prives.sql
"""
import csv
import json
import os
import sys

RACINE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
CSV_LOYERS = os.path.join(RACINE, 'data', 'logement', 'loyers-prives-aude-2025.csv')
ANNEE = 2025
DATE = '2026-12-04'
SOURCE = ("Carte des loyers 2025, indicateurs de loyers d'annonce par commune. "
          "Estimations ANIL, à partir des données du Groupe SeLoger et de leboncoin")
URL = 'https://www.data.gouv.fr/datasets/carte-des-loyers-indicateurs-de-loyers-dannonce-par-commune-en-2025'

# Type de bien -> surface de référence du millésime 2025 (guide d'utilisation, décembre 2025)
TYPES = {'appartement': 52, 't1t2': 37, 't3plus': 72, 'maison': 92}
COLONNES = ['annee', 'commune_insee', 'commune', 'type_bien', 'surface_ref_m2', 'loyer_m2', 'loyer_m2_bas',
            'loyer_m2_haut', 'niveau_calcul', 'annonces_commune', 'annonces_zone', 'r2_ajuste']


def noms_communes():
    # Noms officiels (IGN) : les libellés du fichier source ont parfois des accents abîmés (« Albičres »).
    with open(os.path.join(RACINE, 'data', 'communes-aude.topojson'), encoding='utf-8') as f:
        topo = json.load(f)
    objet = next(iter(topo['objects'].values()))
    return {g['properties']['code']: g['properties']['nom'] for g in objet['geometries']}


def extraire(fichiers):
    noms = noms_communes()
    lignes = []
    for type_bien, chemin in fichiers.items():
        with open(chemin, encoding='utf-8') as f:
            donnees = json.load(f)
        aude = [x for x in donnees if str(x['DEP']) == '11']
        for x in aude:
            lignes.append({
                'annee': ANNEE, 'commune_insee': x['INSEE_C'], 'commune': noms[x['INSEE_C']], 'type_bien': type_bien,
                'surface_ref_m2': TYPES[type_bien],
                'loyer_m2': round(x['loypredm2'], 2), 'loyer_m2_bas': round(x['lwr.IPm2'], 2),
                'loyer_m2_haut': round(x['upr.IPm2'], 2), 'niveau_calcul': x['TYPPRED'],
                'annonces_commune': x['nbobs_com'], 'annonces_zone': x['nbobs_mail'],
                'r2_ajuste': round(x['R2_adj'], 3),
            })
        print(f'{type_bien} : {len(aude)} communes de l\'Aude ({chemin})')
    lignes.sort(key=lambda d: (d['commune_insee'], list(TYPES).index(d['type_bien'])))
    with open(CSV_LOYERS, 'w', newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, fieldnames=COLONNES)
        w.writeheader()
        w.writerows(lignes)
    print(f'{len(lignes)} lignes écrites dans {CSV_LOYERS}')


def q(v):
    return "'" + str(v).replace("'", "''") + "'"


def generer(sortie):
    with open(CSV_LOYERS, encoding='utf-8') as f:
        lignes = list(csv.DictReader(f))
    n_communes = len({r['commune_insee'] for r in lignes})
    valeurs = (',\n  ').join(
        f"({r['annee']}, {q(r['commune_insee'])}, {q(r['type_bien'])}, {r['surface_ref_m2']}, {r['loyer_m2']}, "
        f"{r['loyer_m2_bas']}, {r['loyer_m2_haut']}, {q(r['niveau_calcul'])}, {r['annonces_commune']}, "
        f"{r['annonces_zone']}, {r['r2_ajuste']})" for r in lignes)
    sql = f"""-- =====================================================================
-- accomp : loyers du parc privé par commune (carte des loyers {ANNEE})
-- À coller dans l'éditeur SQL de Supabase, après 07_fiches_modifiables.sql.
-- Généré par scripts/gen_08_loyers_prives.py le {DATE}.
-- Attendu à la fin : {len(lignes)} lignes ({n_communes} communes × 4 types de biens).
-- Peut être relancé sans créer de doublons (les chiffres sont mis à jour).
-- Mise à jour : une fois par an (nouvelle carte publiée vers décembre sur data.gouv.fr).
-- Mention obligatoire à l'affichage : « Estimations ANIL, à partir des données du Groupe SeLoger et de leboncoin ».
-- =====================================================================

begin;

-- 1. Table -------------------------------------------------------------
create table if not exists public.logement_loyers_prives (
  annee              smallint not null check (annee between 2000 and 2100),
  commune_insee      text not null references public.communes (code_insee),
  type_bien          text not null check (type_bien in ('appartement', 't1t2', 't3plus', 'maison')),
  surface_ref_m2     smallint not null check (surface_ref_m2 > 0),
  loyer_m2           numeric(6,2) not null check (loyer_m2 > 0),
  loyer_m2_bas       numeric(6,2) check (loyer_m2_bas > 0),
  loyer_m2_haut      numeric(6,2) check (loyer_m2_haut > 0),
  niveau_calcul      text not null check (niveau_calcul in ('commune', 'maille', 'EPCI')),
  annonces_commune   integer check (annonces_commune >= 0),
  annonces_zone      integer check (annonces_zone >= 0),
  r2_ajuste          numeric(4,3),
  source_id          bigint references public.sources (id),
  primary key (annee, commune_insee, type_bien)
);
comment on table public.logement_loyers_prives is 'Loyers d''annonce du parc privé, charges comprises, en euros par m² (biens loués vides). Estimations ANIL, à partir des données du Groupe SeLoger et de leboncoin. Loyer estimé d''un bien type = loyer_m2 × surface_ref_m2.';
comment on column public.logement_loyers_prives.niveau_calcul is 'commune : plus de 100 annonces dans la commune ; maille ou EPCI : estimation faite sur un groupe de communes voisines (à signaler à l''affichage).';
comment on column public.logement_loyers_prives.loyer_m2_bas is 'Borne basse de l''intervalle de prédiction (idem loyer_m2_haut pour la borne haute).';

create index if not exists logement_loyers_prives_commune_idx on public.logement_loyers_prives (commune_insee);

-- 2. RLS et droits explicites (lecture seule pour les personnes connectées, rien pour anon)
alter table public.logement_loyers_prives enable row level security;
drop policy if exists "lecture connectee" on public.logement_loyers_prives;
create policy "lecture connectee" on public.logement_loyers_prives for select to authenticated using (true);
revoke all on public.logement_loyers_prives from anon, authenticated;
grant select on public.logement_loyers_prives to authenticated;

-- 3. Source
insert into public.sources (titre, url, editeur, date_consultation)
  select {q(SOURCE)}, {q(URL)}, 'ANIL', date '{DATE}'
  where not exists (select 1 from public.sources where titre = {q(SOURCE)});

-- 4. Données
insert into public.logement_loyers_prives (annee, commune_insee, type_bien, surface_ref_m2, loyer_m2, loyer_m2_bas,
  loyer_m2_haut, niveau_calcul, annonces_commune, annonces_zone, r2_ajuste, source_id)
select v.annee, v.commune_insee, v.type_bien, v.surface_ref_m2, v.loyer_m2, v.loyer_m2_bas, v.loyer_m2_haut,
  v.niveau_calcul, v.annonces_commune, v.annonces_zone, v.r2_ajuste, s.id
from (values
  {valeurs}
) as v (annee, commune_insee, type_bien, surface_ref_m2, loyer_m2, loyer_m2_bas, loyer_m2_haut, niveau_calcul,
        annonces_commune, annonces_zone, r2_ajuste)
join public.sources s on s.titre = {q(SOURCE)}
on conflict (annee, commune_insee, type_bien) do update set
  surface_ref_m2 = excluded.surface_ref_m2, loyer_m2 = excluded.loyer_m2, loyer_m2_bas = excluded.loyer_m2_bas,
  loyer_m2_haut = excluded.loyer_m2_haut, niveau_calcul = excluded.niveau_calcul,
  annonces_commune = excluded.annonces_commune, annonces_zone = excluded.annonces_zone,
  r2_ajuste = excluded.r2_ajuste, source_id = excluded.source_id;

-- 5. Contrôle
select type_bien, count(*) as communes, round(avg(loyer_m2), 2) as loyer_m2_moyen,
  count(*) filter (where niveau_calcul = 'commune') as calcul_communal
from public.logement_loyers_prives where annee = {ANNEE}
group by type_bien order by type_bien;

commit;
"""
    with open(sortie, 'w', encoding='utf-8') as f:
        f.write(sql)
    print(f'{sortie} écrit : {len(lignes)} lignes, {n_communes} communes.')


if __name__ == '__main__':
    args = sys.argv[1:]
    if len(args) == 8 and args[0].startswith('--'):
        fichiers = {}
        for i in range(0, 8, 2):
            cle = {'--appartement': 'appartement', '--t1t2': 't1t2', '--t3plus': 't3plus', '--maison': 'maison'}[args[i]]
            fichiers[cle] = args[i + 1]
        extraire(fichiers)
    elif len(args) == 1:
        generer(args[0])
    else:
        print(__doc__)
        sys.exit(1)
