#!/usr/bin/env python3
"""Génère supabase/11_rome_secteurs.sql : fiches ROME, classement des fiches ROME par secteur NAF,
et (quand la table de la DARES est disponible) correspondance FAP 2021 → ROME pour les métiers du BMO.

Sources (Licence Ouverte) :
  - France Travail, ROME 4.0, « Arborescence principale » et « Arborescence secteurs NAF du ROME » (octobre 2026) :
    https://www.francetravail.org/opendata/repertoire-operationnel-des-meti.html
  - DARES, « Nomenclature des familles professionnelles 2021 – Table de correspondance FAP / Libellés PCS / Rome »
    (PDF) : fichier facultatif FAP_ROME.csv (colonnes fap;rome) extrait de ce PDF.

Usage :
  python3 scripts/gen_11_rome.py ARBO_PRINCIPALE.xlsx ARBO_SECTEURS_NAF.xlsx [FAP_ROME.csv] > supabase/11_rome_secteurs.sql
"""
import csv
import re
import sys
from datetime import date

import pandas as pd

ARBO, SECTEURS = sys.argv[1], sys.argv[2]
FAP_ROME = sys.argv[3] if len(sys.argv) > 3 else None
AUJ = date.today().isoformat()
ROME_TITRE = 'ROME 4.0 (France Travail) : fiches métiers et classement par secteur NAF'
ROME_URL = 'https://www.francetravail.org/opendata/repertoire-operationnel-des-meti.html'
FAP_TITRE = 'DARES, nomenclature des familles professionnelles 2021 : correspondance FAP / ROME'
FAP_URL = 'https://dares.travail-emploi.gouv.fr/sites/default/files/7ee92d53dcc3dd755c63cfe1b1bd429a/Dares_Nomenclature_FAP2021_descriptif.pdf'


def sql(v):
    return 'null' if v is None else "'" + str(v).replace("'", "''") + "'"


# Fiches ROME : première ligne « lettre, 2 chiffres, 2 chiffres, libellé » de chaque fiche dans l'arborescence principale.
d = pd.read_excel(ARBO, sheet_name=1, header=None, dtype=str).fillna('')
fiches, domaines = {}, {}
for a, b, c, lib, ogr in d.itertuples(index=False):
    a, b, c, lib = a.strip(), b.strip(), c.strip(), re.sub(r'\s+', ' ', lib).strip()
    if re.fullmatch(r'[A-N]', a) and not b:
        domaines[a] = lib
    elif re.fullmatch(r'[A-N]', a) and re.fullmatch(r'\d{2}', b) and re.fullmatch(r'\d{2}', c):
        fiches.setdefault(f'{a}{b}{c}', lib)  # la première ligne d'une fiche porte son intitulé
assert len(fiches) == 1923, len(fiches)

# Classement par secteur NAF : en-tête « numéro de secteur », puis les fiches ROME de ce secteur.
s = pd.read_excel(SECTEURS, sheet_name=1, header=None, dtype=str).fillna('')
rome_naf, secteur = set(), None
for a, b in s.itertuples(index=False):
    a = a.strip()
    if re.fullmatch(r'\d{1,2}', a):
        secteur = a.zfill(2)
    elif re.fullmatch(r'[A-N]\d{4}', a):
        assert a in fiches, a
        rome_naf.add((a, None if secteur == '00' else secteur))
transverses = {r for r, d_ in rome_naf if d_ is None}
assert len({r for r, _ in rome_naf}) == 1923

fap_rome = set()
if FAP_ROME:
    with open(FAP_ROME, encoding='utf-8') as f:
        for l in csv.DictReader(f, delimiter=';'):
            fap_rome.add((l['fap'].strip()[:5], l['rome'].strip()))

print(f"""-- =====================================================================
-- accomp : métiers ROME, secteurs d'activité et lien avec les métiers du BMO
-- Généré le {AUJ} par scripts/gen_11_rome.py. Peut être relancé.
-- À lancer après 09_entreprises.sql (table naf).
-- =====================================================================
begin;

insert into public.sources (titre, url, editeur, date_consultation)
  select {sql(ROME_TITRE)}, {sql(ROME_URL)}, 'France Travail', date {sql(AUJ)}
  where not exists (select 1 from public.sources where titre = {sql(ROME_TITRE)});
insert into public.sources (titre, url, editeur, date_consultation)
  select {sql(FAP_TITRE)}, {sql(FAP_URL)}, 'DARES', date {sql(AUJ)}
  where not exists (select 1 from public.sources where titre = {sql(FAP_TITRE)});

create table if not exists public.rome (
  code         text primary key check (code ~ '^[A-N][0-9]{{4}}$'),
  libelle      text not null,
  domaine      text not null,
  transverse   boolean not null default false
);
comment on table public.rome is 'Fiches ROME 4.0 (France Travail). transverse = métier présent dans tous les secteurs (« Transverse aux secteurs »).';

create table if not exists public.rome_naf (
  rome_code  text not null references public.rome (code) on delete cascade,
  division   text not null references public.naf (code),
  primary key (rome_code, division)
);
comment on table public.rome_naf is 'Secteurs NAF (divisions) où s''exerce chaque fiche ROME, selon l''arborescence secteurs NAF du ROME (France Travail). Rapprochement indicatif.';

create table if not exists public.fap_rome (
  fap_code   text not null references public.metiers (code) on delete cascade,
  rome_code  text not null references public.rome (code) on delete cascade,
  primary key (fap_code, rome_code)
);
comment on table public.fap_rome is 'Correspondance familles professionnelles (FAP 2021, métiers du BMO) → fiches ROME, d''après la DARES.';
create index if not exists rome_naf_division_idx on public.rome_naf (division);
create index if not exists fap_rome_rome_idx on public.fap_rome (rome_code);

insert into public.rome (code, libelle, domaine, transverse) values""")
print(',\n'.join(f'  ({sql(c)}, {sql(l)}, {sql(domaines[c[0]])}, {"true" if c in transverses else "false"})' for c, l in sorted(fiches.items())))
print("""on conflict (code) do update set libelle = excluded.libelle, domaine = excluded.domaine, transverse = excluded.transverse;

delete from public.rome_naf;
insert into public.rome_naf (rome_code, division) values""")
print(',\n'.join(f'  ({sql(r)}, {sql(d_)})' for r, d_ in sorted(x for x in rome_naf if x[1])) + ';')
if fap_rome:
    print('\ndelete from public.fap_rome;\ninsert into public.fap_rome (fap_code, rome_code)\nselect v.f, v.r from (values')
    print(',\n'.join(f'  ({sql(f_)}, {sql(r)})' for f_, r in sorted(fap_rome)))
    print(') as v (f, r)\nwhere exists (select 1 from public.metiers m where m.code = v.f) and exists (select 1 from public.rome x where x.code = v.r)\non conflict do nothing;')
print("""
alter table public.rome enable row level security;
alter table public.rome_naf enable row level security;
alter table public.fap_rome enable row level security;
drop policy if exists "lecture connectee" on public.rome;
drop policy if exists "lecture connectee" on public.rome_naf;
drop policy if exists "lecture connectee" on public.fap_rome;
create policy "lecture connectee" on public.rome for select to authenticated using (true);
create policy "lecture connectee" on public.rome_naf for select to authenticated using (true);
create policy "lecture connectee" on public.fap_rome for select to authenticated using (true);
revoke all on public.rome, public.rome_naf, public.fap_rome from anon, authenticated;
grant select on public.rome, public.rome_naf, public.fap_rome to authenticated;
""")
print(f"-- Contrôle : 1923 fiches ROME, {len(transverses)} transverses, {sum(1 for x in rome_naf if x[1])} liens ROME-secteur, {len(fap_rome)} liens FAP-ROME (avant filtrage)")
print("select (select count(*) from public.rome) as rome, (select count(*) from public.rome_naf) as rome_naf, (select count(*) from public.fap_rome) as fap_rome;\ncommit;")
