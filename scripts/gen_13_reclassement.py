"""Génère supabase/13_reclassement_structures.sql à partir de la revue des structures (4 décembre 2026).
Décisions d'Ophélie : toutes les propositions de la revue sont validées (fusion des doublons, catégories
manquantes, corrections de type et de catégorie), étiquettes pour le français, la santé et la garde d'enfants.

Usage : python3 scripts/gen_13_reclassement.py <revue.csv> <export structures.csv> <sortie .sql>
- revue.csv : sortie de scripts/revue_structures.py
- export structures.csv : export de la table structures (colonnes de 04/05/07) pour choisir la fiche gardée
"""
import csv, sys
from collections import defaultdict
from datetime import date

REVUE, EXPORT, SORTIE = sys.argv[1:4]
revue = list(csv.DictReader(open(REVUE, encoding='utf-8')))
export = {f"{r['origine']}:{r['id_origine']}": r for r in csv.DictReader(open(EXPORT, encoding='utf-8'))}

CHAMPS_COMPLETES = ['categorie', 'adresse', 'apporte', 'pour_qui', 'comment_orienter', 'site_web',
                    'telephone_accueil', 'email_accueil', 'horaires', 'lat', 'lng']
# Étiquettes (filtres de la carte) : codes stables, libellés dans le site.
ETIQUETTES = {'francais': 'Apprentissage du français', 'sante': 'Santé', 'garde_enfants': "Garde d'enfants"}
NOMS_GARDES = {  # groupe → nom affiché de la fiche gardée (repris des noms des fiches du groupe, accents et capitales rétablis)
    'D01': 'Aude Ménage et Services Particuliers', 'D02': 'Aude Ménage & Services Professionnels',
    'D03': 'Ergos Carcassonne', 'D04': 'Amicale laïque de Carcassonne',
    'D05': 'France Services – Pimms Médiation du Narbonnais', 'D06': "France Services POM'S de Soulatgé",
    'D07': 'Mission locale Ouest Audois – Limoux', 'D08': 'Mission locale Ouest Audois – Lézignan-Corbières',
    'D09': 'ASF/CSF – Association syndicale des familles',
}
POSE = {  # nom de la fiche → étiquettes
    "ASSOCIATION DEPARTEMENTALE POUR LE DEVELOPPEMENT DE L'INSERTION ADDI": ['garde_enfants'],
    'Le Psycholab': ['sante'],
    "FAOL CREPA (LIGUE DE L'ENSEIGNEMENT DE L'AUDE - FAOL — LEA - FAOL)": ['francais'],
}

def q(v):
    return 'null' if v is None or v == '' else "'" + str(v).replace("'", "''") + "'"

def cle_sql(k):
    o, i = k.split(':', 1)
    return f"({q(o)}, {q(i)})"

def score(k):
    e = export[k]
    return (sum(1 for c in CHAMPS_COMPLETES if e.get(c)), e.get('date_maj_origine') or '', e.get('origine') == 'data-inclusion')

# 1. Groupes de doublons : fiche gardée = la plus complète, puis la plus récente
groupes = defaultdict(list)
for r in revue:
    if r['groupe']:
        groupes[r['groupe']].append(r)
fusions = []
for g, membres in sorted(groupes.items()):
    cles = [m['Clé (ne pas modifier)'] for m in membres]
    gardee = max(cles, key=score)
    fusions.append((g, gardee, [c for c in cles if c != gardee]))
assert set(NOMS_GARDES) == {g for g, _, _ in fusions}, 'nom manquant pour un groupe'
retirees = {c for _, _, autres in fusions for c in autres}

# 2. Reclassements (hors fiches retirées comme doublons)
reclass = []
for r in revue:
    k = r['Clé (ne pas modifier)']
    if k in retirees:
        continue
    if r['type_propose'] != r['type_code'] or r['categorie_proposee'] != r['categorie_code']:
        reclass.append((k, r['Nom'], r['type_propose'], r['categorie_proposee'] or None))

nom = {r['Clé (ne pas modifier)']: r['Nom'] for r in revue}
etiq = [(k, POSE[r['Nom']]) for r in revue if r['Nom'] in POSE for k in [r['Clé (ne pas modifier)']]]
assert len(etiq) == len(POSE), 'étiquette : fiche introuvable'

# Nombres attendus (base issue des scripts 04, 05, 07, sans correction à la main)
en_service = len(revue) - len(retirees)
types_apres = defaultdict(int)
for r in revue:
    k = r['Clé (ne pas modifier)']
    if k not in retirees:
        types_apres[r['type_propose']] += 1
sans_cat = sum(1 for r in revue if r['Clé (ne pas modifier)'] not in retirees and not r['categorie_proposee'])

L = []
w = L.append
w(f"""-- =====================================================================
-- accomp : reclassement des structures après la revue du 4 décembre 2026
-- À coller dans l'éditeur SQL de Supabase, après les scripts 01 à 12.
-- Généré par scripts/gen_13_reclassement.py le {date.today().isoformat()}.
--
-- Ce que fait le script (décisions d'Ophélie, 4 décembre 2026) :
--   1. ajoute la colonne « etiquettes » (filtres : français, santé, garde d'enfants) ;
--   2. corrige le type ou la catégorie de {len(reclass)} fiches ;
--   3. fusionne {len(fusions)} groupes de doublons : la fiche la plus complète est gardée et complétée
--      par les autres, qui sont RETIRÉES (motif « Doublon de … », rétablissables dans « Fiches retirées ») ;
--   4. pose les 3 premières étiquettes.
-- Les fiches touchées sont marquées « corrigées à la main » : un nouvel import ne défait pas la correction.
-- Les fiches que vous aviez déjà corrigées à la main dans accomp ne sont PAS reclassées (votre correction gagne).
-- Le script peut être relancé : il ne refait rien deux fois.
-- [À VÉRIFIER] « Mairie d'Alairac » (Conseiller numérique) est placée à Montréal : position non modifiée.
-- =====================================================================

begin;

-- 1. Étiquettes
alter table public.structures add column if not exists etiquettes text[] not null default '{{}}';
alter table public.structures drop constraint if exists structures_etiquettes_check;
alter table public.structures add constraint structures_etiquettes_check
  check (etiquettes <@ array[{', '.join(q(c) for c in ETIQUETTES)}]::text[]);
comment on column public.structures.etiquettes is
  'Filtres de la carte, plusieurs possibles : {', '.join(f"{c} = {l}" for c, l in ETIQUETTES.items()).replace("'", "''")}.';

""")
w("-- 2. Corrections de type et de catégorie (fiches non corrigées à la main seulement)")
w("update public.structures s set type_besoin = v.type_besoin, categorie = v.categorie, modifiee_main = true, updated_at = now()\nfrom (values")
w(',\n'.join(f"  ({q(k.split(':', 1)[0])}, {q(k.split(':', 1)[1])}, {q(t)}, {q(c)})" for k, n, t, c in reclass))
w(""") as v (origine, id_origine, type_besoin, categorie)
where s.origine = v.origine and s.id_origine = v.id_origine
  and not s.modifiee_main and not s.fermee
  and (s.type_besoin is distinct from v.type_besoin or s.categorie is distinct from v.categorie);
""")
w("-- 3. Fusion des doublons (après les corrections)")

for g, gardee, autres in fusions:
    w(f"-- {g} : on garde « {nom[gardee]} » (renommée « {NOMS_GARDES[g]} ») ; on retire " + ', '.join(f"« {nom[a]} »" for a in autres))
    src = f"(origine, id_origine) in ({', '.join(cle_sql(a) for a in autres)})"
    sets = ',\n    '.join(
        f"{c} = coalesce(s.{c}, (select o.{c} from public.structures o where {src.replace('(origine, id_origine)', '(o.origine, o.id_origine)')} and o.{c} is not null order by o.date_maj_origine desc nulls last limit 1))"
        for c in CHAMPS_COMPLETES)
    w(f"""update public.structures s set
    {sets},
    nom = {q(NOMS_GARDES[g])}, modifiee_main = true, updated_at = now()
  where (s.origine, s.id_origine) = {cle_sql(gardee)} and not s.fermee
    and exists (select 1 from public.structures o where (o.origine, o.id_origine) in ({', '.join(cle_sql(a) for a in autres)}) and not o.fermee);
update public.structures set fermee = true, fermee_le = current_date, modifiee_main = true, updated_at = now(),
    fermee_motif = {q(('Doublon de « ' + NOMS_GARDES[g] + ' » (revue du 4 décembre 2026)')[:300])}
  where {src} and not fermee
    and exists (select 1 from public.structures k where (k.origine, k.id_origine) = {cle_sql(gardee)} and not k.fermee);
""")
w("-- 4. Premières étiquettes")
for k, e in etiq:
    w(f"update public.structures set etiquettes = (select array(select distinct x from unnest(etiquettes || array[{', '.join(q(x) for x in e)}]::text[]) x order by x)), updated_at = now()\n"
      f"  where (origine, id_origine) = {cle_sql(k)} and not (etiquettes @> array[{', '.join(q(x) for x in e)}]::text[]); -- {nom[k]}")
w(f"""
commit;

-- 5. Contrôle (attendu, sur une base sans autre correction à la main) :
--    fiches en service des imports 04/05/07 : {en_service} ; retirées comme doublons : {len(retirees)} ;
--    par type : {', '.join(f'{t} {n}' for t, n in sorted(types_apres.items()))} ;
--    sans catégorie : {sans_cat} ; avec une étiquette : {len(etiq)}.
select
  (select count(*) from public.structures where origine in ('annuaire', 'data-inclusion', 'finess', 'recherche') and not fermee) as en_service,
  (select count(*) from public.structures where fermee and fermee_motif like 'Doublon de %') as doublons_retires,
  (select count(*) from public.structures where origine in ('annuaire', 'data-inclusion', 'finess', 'recherche') and not fermee and categorie is null) as sans_categorie,
  (select count(*) from public.structures where etiquettes <> '{{}}') as avec_etiquette;
""")
open(SORTIE, 'w', encoding='utf-8').write('\n'.join(L))
print(f"{len(fusions)} groupes, {len(retirees)} retirées, {len(reclass)} reclassements, {len(etiq)} étiquettes ; attendu : {en_service} en service, {sans_cat} sans catégorie")
