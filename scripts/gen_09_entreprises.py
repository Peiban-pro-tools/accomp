#!/usr/bin/env python3
"""Génère les scripts SQL des entreprises de l'Aude (Sirene) et des structures intérim / auto-écoles.

Entrées :
  - DOSSIER_SIRENE : fichiers produits par scripts/sirene_telecharger.py (hors dépôt)
  - DOSSIER_NAF : nomenclature NAF rév. 2 de l'INSEE (fichiers publics, Licence Ouverte) :
      https://www.insee.fr/fr/statistiques/fichier/2120875/naf2008_liste_n1.xls
      https://www.insee.fr/fr/statistiques/fichier/2120875/naf2008_liste_n2.xls
      https://www.insee.fr/fr/statistiques/fichier/2120875/naf2008_liste_n5.xls
      https://www.insee.fr/fr/statistiques/fichier/2120875/naf2008_5_niveaux.xls
  - supabase/02_bassins_communes.sql : les 433 communes de l'Aude

Sorties :
  - supabase/09_entreprises.sql                 (dépôt public) : tables naf et entreprises, droits, nomenclature
  - prive/09_entreprises_lot1_partie_NN.sql      (jamais dans le dépôt) : effectif connu (≥ 1 salarié)
  - prive/09_entreprises_lot2_partie_NN.sql      (jamais dans le dépôt) : employeurs à effectif non connu
  - prive/10_structures_sirene.sql               (jamais dans le dépôt) : agences d'intérim et auto-écoles
  - prive/09_resume.json                          comptages pour la vérification

Sans coordonnées dans Sirene, l'adresse est géocodée par le service de l'IGN (Géoplateforme, envoi par lots CSV) ;
résultats gardés dans DOSSIER_SIRENE/geocodage-ign.json pour ne pas refaire les appels.

Les données Sirene restent hors du dépôt : les entreprises individuelles portent le nom d'une personne.

Usage :
  python3 scripts/gen_09_entreprises.py DOSSIER_SIRENE DOSSIER_NAF supabase/02_bassins_communes.sql supabase prive
"""
import csv
import io
import json
import os
import re
import subprocess
import sys
import tempfile
from datetime import date

import pandas as pd
from pyproj import Transformer

(DOSSIER_SIRENE, DOSSIER_NAF, COMMUNES_SQL, SORTIE_PUBLIQUE, SORTIE_PRIVEE) = sys.argv[1:6]

LIGNES_PAR_PARTIE = 2500
AUJOURDHUI = date.today().isoformat()
SOURCE_TITRE = 'Base Sirene des entreprises et de leurs établissements (INSEE), API Sirene 3.11'
SOURCE_URL = 'https://www.data.gouv.fr/fr/datasets/base-sirene-des-entreprises-et-de-leurs-etablissements-siren-siret/'
NAF_TITRE = "Nomenclature d'activités française NAF rév. 2 (INSEE)"
NAF_URL = 'https://www.insee.fr/fr/information/2120875'
LIEN = 'https://annuaire-entreprises.data.gouv.fr/etablissement/{}'

NAF_INTERIM = '78.20Z'
NAF_AUTO_ECOLE = '85.53Z'

COMMUNES = dict(re.findall(r"\('(11\d{3})', '((?:[^']|'')*)'", open(COMMUNES_SQL, encoding='utf-8').read()))
COMMUNES = {k: v.replace("''", "'") for k, v in COMMUNES.items()}
assert len(COMMUNES) == 433, len(COMMUNES)

TRANCHES_CONNUES = {'01', '02', '03', '11', '12', '21', '22', '31', '32', '41', '42', '51', '52', '53'}

# ------------------------------------------------------------------ nomenclature NAF


def lire_liste(nom):
    d = pd.read_excel(os.path.join(DOSSIER_NAF, nom), header=None, dtype=str)
    d = d.iloc[3:, :2].dropna()
    return {c.strip(): re.sub(r'\s+', ' ', l).strip() for c, l in zip(d[0], d[1])}


SECTIONS = lire_liste('naf2008_liste_n1.xls')
DIVISIONS = lire_liste('naf2008_liste_n2.xls')
SOUS_CLASSES = lire_liste('naf2008_liste_n5.xls')
_niv = pd.read_excel(os.path.join(DOSSIER_NAF, 'naf2008_5_niveaux.xls'), dtype=str)
SECTION_DE_DIVISION = dict(zip(_niv['NIV2'].str.strip(), _niv['NIV1'].str.strip()))
assert len(SECTIONS) == 21 and len(DIVISIONS) == 88 and len(SOUS_CLASSES) == 732, (len(SECTIONS), len(DIVISIONS), len(SOUS_CLASSES))

# ------------------------------------------------------------------ outils

LAMBERT = Transformer.from_crs('EPSG:2154', 'EPSG:4326', always_xy=True)

SIGLES = {'SARL', 'SAS', 'SASU', 'EURL', 'SCI', 'SCEA', 'GAEC', 'EARL', 'SA', 'SNC', 'SELARL', 'SELAS', 'SCP', 'SCM',
          'EHPAD', 'SDIS', 'CCAS', 'CIAS', 'ADMR', 'SNCF', 'EDF', 'GDF', 'CHU', 'CH', 'ESAT', 'IME', 'SSIAD', 'SAAD', 'AFPA',
          'GRETA', 'BTP', 'SCOP', 'SCIC', 'GIE', 'CFA', 'UDAF', 'ADPEP', 'FAOL', 'ADAFF', 'CAF', 'CPAM', 'MSA', 'URSSAF',
          'LCL', 'BNP', 'SFR', 'EPHAD', 'SIVOM', 'SIVU', 'SICTOM', 'SMICTOM', 'GEIQ', 'ETTI', 'ACI', 'AI', 'EI', 'ONF',
          'DDTM', 'DDETSPP', 'OPH', 'SEM', 'SPL', 'PMI', 'CMP', 'CMPP', 'SESSAD', 'MAS', 'FAM', 'MECS', 'CHRS', 'CADA',
          'II', 'III', 'IV', 'VI', 'VII', 'VIII', 'IX', 'XI', 'XII', 'TP', 'BP', 'SNC', 'CE', 'CFDT', 'CGT', 'FO', 'SOS'}
PETITS = {'de', 'du', 'des', 'la', 'le', 'les', 'et', 'aux', 'au', 'pour', 'en', 'sur', 'sous', 'a', 'à', 'd', 'l', 'un', 'une', 'par'}
TYPES_VOIE = {
    'AV': 'avenue', 'AVE': 'avenue', 'BD': 'boulevard', 'CHE': 'chemin', 'CHEM': 'chemin', 'PL': 'place', 'RTE': 'route',
    'IMP': 'impasse', 'ALL': 'allée', 'ALLEE': 'allée', 'QU': 'quai', 'QUAI': 'quai', 'CRS': 'cours', 'LOT': 'lotissement',
    'LD': 'lieu-dit', 'RES': 'résidence', 'HAM': 'hameau', 'FG': 'faubourg', 'SQ': 'square', 'PROM': 'promenade',
    'MTE': 'montée', 'CAR': 'carrefour', 'PAS': 'passage', 'PASS': 'passage', 'RPT': 'rond-point', 'RLE': 'ruelle',
    'SEN': 'sentier', 'TRA': 'traverse', 'VOI': 'voie', 'CITE': 'cité', 'CTRE': 'centre', 'DOM': 'domaine', 'ESP': 'esplanade',
    'PRV': 'parvis', 'PARC': 'parc', 'PONT': 'pont', 'PORT': 'port', 'QUA': 'quartier', 'RUE': 'rue', 'ROC': 'rocade',
    'CHS': 'chaussée', 'GR': 'grande rue', 'HLE': 'halle', 'MAR': 'marché', 'MAIL': 'mail', 'PLN': 'plaine', 'PLT': 'plateau',
    'ZA': 'ZA', 'ZAC': 'ZAC', 'ZI': 'ZI', 'ZONE': 'zone', 'VC': 'voie communale', 'CHV': 'chemin vicinal', 'CR': 'chemin rural',
    'ECA': 'écart', 'ENC': 'enclos', 'TSSE': 'terrasse', 'TRT': 'terrain', 'ANSE': 'anse', 'BRG': 'bourg', 'COR': 'corniche',
    'DSC': 'descente', 'FRM': 'ferme', 'GPE': 'groupe', 'ILOT': 'îlot', 'LIEU': 'lieu', 'MAS': 'mas', 'PTR': 'petite rue',
    'RDE': 'ronde', 'RAID': 'raidillon', 'SENTE': 'sente', 'VLA': 'villa', 'VLGE': 'village', 'COIN': 'coin'
}


def propre(t):
    if t is None:
        return None
    t = re.sub(r'\s+', ' ', str(t)).strip()
    return t or None


def casse(t):
    """Nom écrit tout en capitales → casse lisible, en gardant les sigles."""
    t = propre(t)
    if not t or not t.isupper():
        return t
    mots = []
    for i, m in enumerate(t.split(' ')):
        lettres = re.sub(r'[^A-ZÀ-Ý]', '', m)
        if lettres in SIGLES or (len(lettres) >= 2 and not re.search(r'[AEIOUYÀÂÉÈÊËÎÏÔÛÙÜ]', lettres)):
            mots.append(m)
        elif i > 0 and m.lower() in PETITS:
            mots.append(m.lower())
        elif re.match(r"^[DL]'", m):
            mots.append(m[0].lower() + "'" + m[2:].capitalize() if i > 0 else m[0] + "'" + m[2:].capitalize())
        else:
            mots.append('-'.join(x.capitalize() for x in m.split('-')))
    return ' '.join(mots)


def periode_courante(e):
    for p in e.get('periodesEtablissement') or []:
        if p.get('dateFin') is None:
            return p
    return None


def nom_personne(ul):
    prenom = ul.get('prenomUsuelUniteLegale') or ul.get('prenom1UniteLegale')
    nom = ul.get('nomUsageUniteLegale') or ul.get('nomUniteLegale')
    if not nom:
        return None
    return casse(' '.join(x for x in [prenom, nom] if x))


def noms(e, p):
    ul = e.get('uniteLegale') or {}
    raison = casse(ul.get('denominationUniteLegale')) or nom_personne(ul)
    affiche = (casse(p.get('enseigne1Etablissement')) or casse(p.get('denominationUsuelleEtablissement'))
               or casse(ul.get('denominationUsuelle1UniteLegale')) or raison)
    return affiche, (raison if raison and raison != affiche else None)


def adresse(e):
    a = e.get('adresseEtablissement') or {}
    tv = (a.get('typeVoieEtablissement') or '').strip()
    tv = TYPES_VOIE.get(tv.upper(), tv.lower()) if tv else ''
    voie = ' '.join(x for x in [
        a.get('numeroVoieEtablissement'), (a.get('indiceRepetitionEtablissement') or '').lower() or None,
        tv or None, casse('X ' + a['libelleVoieEtablissement'])[2:] if a.get('libelleVoieEtablissement') else None] if x)
    comp = casse(a.get('complementAdresseEtablissement'))
    commune = COMMUNES.get(a.get('codeCommuneEtablissement'), casse(a.get('libelleCommuneEtablissement')))
    ligne = ', '.join(x for x in [voie or comp, f"{a.get('codePostalEtablissement') or ''} {commune}".strip()] if x)
    return propre(ligne)


def position(e):
    """(lat, lng, source) : coordonnées Sirene, sinon géocodage IGN de l'adresse, sinon (None, None, None)."""
    a = e.get('adresseEtablissement') or {}
    try:
        x = float(a.get('coordonneeLambertAbscisseEtablissement'))
        y = float(a.get('coordonneeLambertOrdonneeEtablissement'))
        lng, lat = LAMBERT.transform(x, y)
        # Garde-fou : la position doit tomber dans l'Aude ou à ses abords.
        if 42.5 <= lat <= 43.75 and 1.6 <= lng <= 3.3:
            return round(lat, 5), round(lng, 5), 'sirene'
    except (TypeError, ValueError):
        pass
    g = cache_geo.get(e['siret'])
    if g:
        return g[0], g[1], 'ign-rue' if g[2] == 'street' else 'ign-lieu' if g[2] == 'locality' else 'ign'
    return None, None, None


# ------------------------------------------------------------------ géocodage IGN des adresses sans coordonnées

CACHE_GEO = os.path.join(DOSSIER_SIRENE, 'geocodage-ign.json')
cache_geo = json.load(open(CACHE_GEO, encoding='utf-8')) if os.path.exists(CACHE_GEO) else {}


def texte_voie(e):
    a = e.get('adresseEtablissement') or {}
    if not a.get('libelleVoieEtablissement'):
        return None
    return ' '.join(x for x in [a.get('numeroVoieEtablissement'), a.get('indiceRepetitionEtablissement'),
                                a.get('typeVoieEtablissement'), a.get('libelleVoieEtablissement')] if x)


def geocoder_lot(demandes):
    """demandes : {clé: (adresse, code INSEE)} → complète le cache {clé: [lat, lng, type] ou None}."""
    a_faire = [(k, v) for k, v in demandes.items() if k not in cache_geo]
    for i in range(0, len(a_faire), 1000):
        morceau = a_faire[i:i + 1000]
        with tempfile.NamedTemporaryFile('w', suffix='.csv', delete=False, encoding='utf-8', newline='') as f:
            w = csv.writer(f)
            w.writerow(['cle', 'adresse', 'citycode'])
            for k, (adr, code) in morceau:
                w.writerow([k, adr, code])
            chemin = f.name
        sortie = subprocess.run(['curl', '-s', '--max-time', '300', '-X', 'POST', 'https://data.geopf.fr/geocodage/search/csv',
                                 '-F', f'data=@{chemin}', '-F', 'columns=adresse', '-F', 'citycode=citycode'],
                                capture_output=True, text=True, check=True).stdout
        os.remove(chemin)
        for r in csv.DictReader(io.StringIO(sortie)):
            ok = (r.get('result_status') == 'ok' and r.get('result_citycode') == r['citycode']
                  and float(r.get('result_score') or 0) >= 0.5 and r.get('result_type') in ('housenumber', 'street', 'locality'))
            cache_geo[r['cle']] = [round(float(r['latitude']), 5), round(float(r['longitude']), 5), r['result_type']] if ok else None
        print(f'  géocodage IGN : {min(i + 1000, len(a_faire))} / {len(a_faire)}', flush=True)
    with open(CACHE_GEO, 'w', encoding='utf-8') as f:
        json.dump(cache_geo, f)


def sql(v):
    if v is None:
        return 'null'
    if isinstance(v, bool):
        return 'true' if v else 'false'
    if isinstance(v, (int, float)):
        return repr(v)
    return "'" + str(v).replace("'", "''") + "'"


def lire(nom):
    with open(os.path.join(DOSSIER_SIRENE, f'{nom}.jsonl'), encoding='utf-8') as f:
        return [json.loads(l) for l in f]


# ------------------------------------------------------------------ sélection

comptes = {'exclus': {}}


def exclure(motif):
    comptes['exclus'][motif] = comptes['exclus'].get(motif, 0) + 1


def retenir(e):
    """Renvoie (période courante, NAF) si l'établissement est actif, diffusible et dans l'Aude ; sinon None."""
    p = periode_courante(e)
    if not p or p.get('etatAdministratifEtablissement') != 'A':
        exclure('fermé aujourd\'hui (actif seulement dans le passé)')
        return None
    if e.get('statutDiffusionEtablissement') != 'O':
        exclure('diffusion partielle')
        return None
    code = (e.get('adresseEtablissement') or {}).get('codeCommuneEtablissement')
    if code not in COMMUNES:
        exclure('commune hors Aude')
        return None
    naf = p.get('activitePrincipaleEtablissement') if p.get('nomenclatureActivitePrincipaleEtablissement') == 'NAFRev2' else None
    if naf not in SOUS_CLASSES:
        naf = None
    return p, naf


meta = json.load(open(os.path.join(DOSSIER_SIRENE, 'meta.json'), encoding='utf-8'))
date_extraction = min(r['date'][:10] for r in meta['requetes'].values() if 'date' in r) if any('date' in r for r in meta['requetes'].values()) else meta.get('date', AUJOURDHUI)[:10]

# Adresses à géocoder : établissements actifs sans coordonnées Sirene utilisables
demandes = {}
for nom_fichier in ('effectif', 'employeurs', 'interim', 'auto-ecoles'):
    for e in lire(nom_fichier):
        p = periode_courante(e)
        if not p or p.get('etatAdministratifEtablissement') != 'A':
            continue
        code = (e.get('adresseEtablissement') or {}).get('codeCommuneEtablissement')
        if code in COMMUNES and position(e)[2] is None and texte_voie(e):
            demandes[e['siret']] = (texte_voie(e), code)
geocoder_lot(demandes)
comptes['exclus'] = {}

entreprises = {}
for nom_fichier in ('effectif', 'employeurs'):
    for e in lire(nom_fichier):
        if e['siret'] in entreprises:
            continue
        r = retenir(e)
        if not r:
            continue
        p, naf = r
        if naf in (NAF_INTERIM, NAF_AUTO_ECOLE):
            exclure('intérim ou auto-école (mis dans les structures)')
            continue
        tranche = e.get('trancheEffectifsEtablissement')
        employeur = p.get('caractereEmployeurEtablissement') == 'O'
        if tranche in TRANCHES_CONNUES:
            lot = 1
        elif employeur and tranche in (None, 'NN'):
            lot = 2
        else:
            exclure('0 salarié')
            continue
        ul = e.get('uniteLegale') or {}
        affiche, raison = noms(e, p)
        if not affiche:
            exclure('sans nom')
            continue
        lat, lng, source_pos = position(e)
        division = naf[:2] if naf else None
        entreprises[e['siret']] = {
            'siret': e['siret'], 'siren': e['siren'], 'nom': affiche, 'raison_sociale': raison, 'naf': naf,
            'division': division, 'section': SECTION_DE_DIVISION.get(division) if division else None,
            'tranche_effectif': tranche if lot == 1 else None,
            'annee_effectif': int(e['anneeEffectifsEtablissement']) if lot == 1 and e.get('anneeEffectifsEtablissement') else None,
            'employeur': employeur, 'lot': lot, 'commune_insee': e['adresseEtablissement']['codeCommuneEtablissement'],
            'adresse': adresse(e), 'lat': lat, 'lng': lng, 'source_position': source_pos, 'siege': bool(e.get('etablissementSiege')),
            'categorie_juridique': ul.get('categorieJuridiqueUniteLegale'),
            'ess': ul.get('economieSocialeSolidaireUniteLegale') == 'O',
            'date_creation': e.get('dateCreationEtablissement'),
            'date_maj_sirene': (e.get('dateDernierTraitementEtablissement') or '')[:10] or None,
        }

COLONNES = ['siret', 'siren', 'nom', 'raison_sociale', 'naf', 'division', 'section', 'tranche_effectif', 'annee_effectif',
            'employeur', 'lot', 'commune_insee', 'adresse', 'lat', 'lng', 'source_position', 'siege', 'categorie_juridique', 'ess',
            'date_creation', 'date_maj_sirene']

# ------------------------------------------------------------------ 09 public : schéma + nomenclature

naf_lignes = []
for c, l in SECTIONS.items():
    naf_lignes.append((c, 'section', l, None))
for c, l in DIVISIONS.items():
    naf_lignes.append((c, 'division', l, SECTION_DE_DIVISION[c]))
for c, l in SOUS_CLASSES.items():
    naf_lignes.append((c, 'sous_classe', l, c[:2]))

with open(os.path.join(SORTIE_PUBLIQUE, '09_entreprises.sql'), 'w', encoding='utf-8') as f:
    f.write(f"""-- =====================================================================
-- accomp : entreprises de l'Aude (base Sirene de l'INSEE) et nomenclature NAF
-- À coller dans l'éditeur SQL de Supabase, après les scripts 01 à 08.
-- Généré le {AUJOURDHUI} par scripts/gen_09_entreprises.py. Peut être relancé.
-- Ensuite : les morceaux prive/09_entreprises_lot1_partie_NN.sql (puis lot 2),
-- et prive/10_structures_sirene.sql. Ces fichiers ne sont jamais dans le dépôt.
-- =====================================================================

begin;

-- 1. Sources
insert into public.sources (titre, url, editeur, date_consultation)
  select {sql(SOURCE_TITRE)}, {sql(SOURCE_URL)}, 'INSEE', date {sql(date_extraction)}
  where not exists (select 1 from public.sources where titre = {sql(SOURCE_TITRE)});
update public.sources set date_consultation = date {sql(date_extraction)} where titre = {sql(SOURCE_TITRE)};
insert into public.sources (titre, url, editeur, date_consultation)
  select {sql(NAF_TITRE)}, {sql(NAF_URL)}, 'INSEE', date {sql(AUJOURDHUI)}
  where not exists (select 1 from public.sources where titre = {sql(NAF_TITRE)});

-- 2. Nomenclature NAF rév. 2 (sections, divisions, sous-classes)
create table if not exists public.naf (
  code     text primary key,
  niveau   text not null check (niveau in ('section', 'division', 'sous_classe')),
  libelle  text not null,
  parent   text references public.naf (code)
);
comment on table public.naf is 'Nomenclature NAF rév. 2 (INSEE) : 21 sections, 88 divisions, 732 sous-classes.';

insert into public.naf (code, niveau, libelle, parent) values
""")
    f.write(',\n'.join(f'  ({sql(c)}, {sql(n)}, {sql(l)}, {sql(p)})' for c, n, l, p in naf_lignes))
    f.write("""
on conflict (code) do update set niveau = excluded.niveau, libelle = excluded.libelle, parent = excluded.parent;

-- 3. Entreprises (établissements). Table séparée des structures.
create table if not exists public.entreprises (
  siret                text primary key check (siret ~ '^[0-9]{14}$'),
  siren                text not null check (siren ~ '^[0-9]{9}$'),
  nom                  text not null,
  raison_sociale       text,
  naf                  text references public.naf (code),
  division             text references public.naf (code),
  section              text references public.naf (code),
  tranche_effectif     text check (tranche_effectif is null or tranche_effectif in
                         ('01','02','03','11','12','21','22','31','32','41','42','51','52','53')),
  annee_effectif       smallint,
  employeur            boolean not null default false,
  lot                  smallint not null check (lot in (1, 2)),
  commune_insee        text not null references public.communes (code_insee),
  adresse              text,
  lat                  numeric(8,5) check (lat between -90 and 90),
  lng                  numeric(8,5) check (lng between -180 and 180),
  source_position      text check (source_position is null or source_position in ('sirene', 'ign', 'ign-rue', 'ign-lieu')),
  siege                boolean not null default false,
  categorie_juridique  text,
  ess                  boolean not null default false,
  date_creation        date,
  date_maj_sirene      date,
  importe_le           date not null default current_date,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
comment on table public.entreprises is 'Établissements actifs de l''Aude (Sirene) : lot 1 = effectif connu d''au moins 1 salarié ; lot 2 = employeurs à effectif non connu. Hors diffusion partielle. Intérim et auto-écoles sont dans les structures.';
comment on column public.entreprises.tranche_effectif is 'Tranche d''effectif salarié de l''INSEE (01 = 1 ou 2 salariés … 53 = 10 000 et plus). Vide pour le lot 2.';
comment on column public.entreprises.lat is 'Position : coordonnées Lambert 93 de Sirene, ou à défaut géocodage IGN de l''adresse. Vide si inconnue : la carte prend alors le centre de la commune.';
comment on column public.entreprises.source_position is 'sirene = coordonnées Sirene ; ign = adresse géocodée au numéro ; ign-rue = milieu de la rue ; ign-lieu = lieu-dit ; vide = centre de la commune.';

drop trigger if exists entreprises_updated_at on public.entreprises;
create trigger entreprises_updated_at
  before update on public.entreprises
  for each row execute function public.set_updated_at();

create index if not exists entreprises_commune_idx  on public.entreprises (commune_insee);
create index if not exists entreprises_naf_idx      on public.entreprises (naf);
create index if not exists entreprises_division_idx on public.entreprises (division);
create index if not exists entreprises_section_idx  on public.entreprises (section);
create index if not exists entreprises_lot_idx      on public.entreprises (lot);
create index if not exists naf_parent_idx           on public.naf (parent);

-- 4. Sécurité : lecture pour la personne connectée seulement ; écriture par script (éditeur SQL).
alter table public.naf         enable row level security;
alter table public.entreprises enable row level security;
drop policy if exists "lecture connectee" on public.naf;
drop policy if exists "lecture connectee" on public.entreprises;
create policy "lecture connectee" on public.naf         for select to authenticated using (true);
create policy "lecture connectee" on public.entreprises for select to authenticated using (true);
revoke all on public.naf, public.entreprises from anon, authenticated;
grant select on public.naf, public.entreprises to authenticated;

-- 5. Contrôle : doit afficher 21, 88 et 732
select niveau, count(*) from public.naf group by niveau order by niveau;

commit;
""")

# ------------------------------------------------------------------ 09 privé : données par morceaux

os.makedirs(SORTIE_PRIVEE, exist_ok=True)
for ancien in os.listdir(SORTIE_PRIVEE):
    if re.match(r'09_entreprises_lot\d_partie_\d+\.sql$', ancien):
        os.remove(os.path.join(SORTIE_PRIVEE, ancien))

MAJ = ', '.join(f'{c} = excluded.{c}' for c in COLONNES if c != 'siret')
parties = {}
for lot in (1, 2):
    lignes = sorted((x for x in entreprises.values() if x['lot'] == lot), key=lambda x: x['siret'])
    morceaux = [lignes[i:i + LIGNES_PAR_PARTIE] for i in range(0, len(lignes), LIGNES_PAR_PARTIE)]
    parties[lot] = []
    for i, m in enumerate(morceaux, 1):
        nom = f'09_entreprises_lot{lot}_partie_{i:02d}.sql'
        parties[lot].append(nom)
        with open(os.path.join(SORTIE_PRIVEE, nom), 'w', encoding='utf-8') as f:
            f.write(f"""-- accomp : entreprises de l'Aude, lot {lot} ({'effectif connu, au moins 1 salarié' if lot == 1 else 'employeurs à effectif non connu'}), partie {i} sur {len(morceaux)}
-- Source : base Sirene (INSEE), extraction du {date_extraction}. Généré le {AUJOURDHUI}. NE PAS METTRE DANS LE DÉPÔT.
-- À lancer après supabase/09_entreprises.sql. Peut être relancé sans doublons.
begin;
insert into public.entreprises ({', '.join(COLONNES)}, importe_le) values
""")
            f.write(',\n'.join('  (' + ', '.join(sql(x[c]) for c in COLONNES) + f', {sql(AUJOURDHUI)})' for x in m))
            f.write(f"""
on conflict (siret) do update set {MAJ}, importe_le = excluded.importe_le, updated_at = now();
commit;
-- Contrôle : nombre d'entreprises du lot {lot} déjà chargées (à la dernière partie : {len(lignes)})
select count(*) as entreprises_lot{lot} from public.entreprises where lot = {lot};
""")

# ------------------------------------------------------------------ 10 privé : intérim et auto-écoles

structures = []
noms_personnes = 0
for nom_fichier, naf_attendu, type_besoin, categorie, apporte in (
        ('interim', NAF_INTERIM, 'emploi', "Agence d'emploi (intérim)",
         "Agence de travail temporaire : elle recrute des intérimaires et les met à disposition d'entreprises pour des missions."),
        ('auto-ecoles', NAF_AUTO_ECOLE, 'mobilite', 'Auto-école',
         "Établissement d'enseignement de la conduite (code de la route et permis).")):
    for e in lire(nom_fichier):
        r = retenir(e)
        if not r or r[1] != naf_attendu:
            continue
        p = r[0]
        ul = e.get('uniteLegale') or {}
        enseigne = (casse(p.get('enseigne1Etablissement')) or casse(p.get('denominationUsuelleEtablissement'))
                    or casse(ul.get('denominationUsuelle1UniteLegale')))
        commune = COMMUNES[e['adresseEtablissement']['codeCommuneEtablissement']]
        if enseigne:
            nom = enseigne
        elif ul.get('denominationUniteLegale'):
            nom = casse(ul['denominationUniteLegale'])
        else:
            # Entreprise individuelle sans enseigne : la table structures ne porte pas de nom de personne.
            nom = f'{categorie} à {commune}'
            noms_personnes += 1
        lat, lng, _ = position(e)
        structures.append({
            'nom': nom, 'type_besoin': type_besoin, 'categorie': categorie,
            'commune_insee': e['adresseEtablissement']['codeCommuneEtablissement'], 'adresse': adresse(e),
            'lat': lat, 'lng': lng, 'apporte': apporte, 'origine': 'sirene', 'id_origine': e['siret'],
            'lien_origine': LIEN.format(e['siret']),
            'date_maj_origine': (e.get('dateDernierTraitementEtablissement') or '')[:10] or None,
        })

COL_S = ['nom', 'type_besoin', 'categorie', 'commune_insee', 'adresse', 'lat', 'lng', 'apporte', 'origine', 'id_origine',
         'lien_origine', 'date_maj_origine']
with open(os.path.join(SORTIE_PRIVEE, '10_structures_sirene.sql'), 'w', encoding='utf-8') as f:
    f.write(f"""-- accomp : agences d'intérim (NAF 78.20Z) et auto-écoles (NAF 85.53Z) de l'Aude, dans les structures
-- Source : base Sirene (INSEE), extraction du {date_extraction}. Généré le {AUJOURDHUI}. NE PAS METTRE DANS LE DÉPÔT.
-- À lancer après supabase/09_entreprises.sql. Peut être relancé : les fiches corrigées ou retirées ne sont pas écrasées.
-- Sans position Sirene, la fiche est placée au centre de sa commune par le site.
begin;
-- Clé de comparaison des noms : minuscules, sans accents ni ponctuation.
create or replace function public.accomp_cle_nom(t text) returns text language sql immutable as $f$
  select regexp_replace(lower(translate(coalesce(t, ''), 'ÉÈÊËÀÂÄÎÏÔÖÛÜÙÇéèêëàâäîïôöûüùç', 'EEEEAAAIIOOUUUCeeeeaaaiioouuuc')), '[^a-z0-9]', '', 'g')
$f$;
revoke all on function public.accomp_cle_nom(text) from public, anon, authenticated;
insert into public.structures ({', '.join(COL_S)}, date_verification, source_id)
select {', '.join('v.' + c for c in COL_S)}, date {sql(date_extraction)}, s.id
from (values
""")
    f.write(',\n'.join('  (' + ', '.join(sql(x[c]) for c in COL_S[:5]) + f", {sql(x['lat'])}::numeric, {sql(x['lng'])}::numeric, "
                       + ', '.join(sql(x[c]) for c in COL_S[7:11]) + f", {sql(x['date_maj_origine'])}::date)" for x in structures))
    f.write(f"""
) as v ({', '.join(COL_S)})
join public.sources s on s.titre = {sql(SOURCE_TITRE)}
-- Pas de doublon avec une fiche déjà présente dans la même commune sous un nom proche (ex. ETTI de data·inclusion).
where not exists (
  select 1 from public.structures x
  where x.origine <> 'sirene' and x.commune_insee = v.commune_insee
    and (public.accomp_cle_nom(x.nom) like '%' || public.accomp_cle_nom(v.nom) || '%'
      or public.accomp_cle_nom(v.nom) like '%' || public.accomp_cle_nom(x.nom) || '%'))
on conflict (origine, id_origine) where id_origine is not null do update set
  nom = excluded.nom, type_besoin = excluded.type_besoin, categorie = excluded.categorie,
  commune_insee = excluded.commune_insee, adresse = excluded.adresse, lat = excluded.lat, lng = excluded.lng,
  apporte = excluded.apporte, lien_origine = excluded.lien_origine, date_maj_origine = excluded.date_maj_origine,
  date_verification = excluded.date_verification, source_id = excluded.source_id, updated_at = now()
where not structures.modifiee_main and not structures.fermee;
commit;
-- Contrôle : au plus {sum(1 for x in structures if x['type_besoin'] == 'emploi')} (emploi) et {sum(1 for x in structures if x['type_besoin'] == 'mobilite')} (mobilite) : les doublons de fiches existantes sont écartés
select type_besoin, count(*) from public.structures where origine = 'sirene' group by type_besoin order by type_besoin;
""")

# ------------------------------------------------------------------ résumé

resume = {
    'date_extraction': date_extraction,
    'lot1': sum(1 for x in entreprises.values() if x['lot'] == 1),
    'lot2': sum(1 for x in entreprises.values() if x['lot'] == 2),
    'sans_position': sum(1 for x in entreprises.values() if x['lat'] is None),
    'positions': {k: sum(1 for x in entreprises.values() if x['source_position'] == k) for k in ('sirene', 'ign', 'ign-rue', 'ign-lieu', None)},
    'sans_naf': sum(1 for x in entreprises.values() if x['naf'] is None),
    'parties': parties,
    'structures_interim': sum(1 for x in structures if x['type_besoin'] == 'emploi'),
    'structures_auto_ecoles': sum(1 for x in structures if x['type_besoin'] == 'mobilite'),
    'structures_sans_position': sum(1 for x in structures if x['lat'] is None),
    'structures_entreprise_individuelle_sans_enseigne': noms_personnes,
    'exclus': comptes['exclus'],
}
with open(os.path.join(SORTIE_PRIVEE, '09_resume.json'), 'w', encoding='utf-8') as f:
    json.dump(resume, f, ensure_ascii=False, indent=2)
print(json.dumps(resume, ensure_ascii=False, indent=2))
