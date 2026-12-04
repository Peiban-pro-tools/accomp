#!/usr/bin/env python3
"""Génère supabase/05_logement_mobilite.sql.

1. Ajoute le type « hebergement » (hébergement temporaire, masqué par défaut sur la carte) et y range
   les fiches importées qui relèvent de l'hébergement (CHRS, centres d'accueil, CPH, CADA, FJT, centres parentaux).
2. Ajoute des fiches relevées à la main sur des sources publiques (origine « recherche »), chacune avec sa source :
   bailleurs sociaux, ADIL, intermédiation locative, mobilité.

Usage : python3 scripts/gen_05_logement_mobilite.py supabase/05_logement_mobilite.sql
"""
import json
import os
import sys
import urllib.parse
import urllib.request

SORTIE = sys.argv[1]
DATE = '2026-12-04'
CACHE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data', 'geocodage-cache.json')

DEMANDE_HLM = ("Demande de logement social : en ligne sur demande-logement-social.gouv.fr ou au guichet d'un bailleur. "
               "La demande vaut pour tout le département ; le bailleur contacte le demandeur si un logement correspond.")

FICHES = [
    # --- Logement durable : bailleurs sociaux ---------------------------------------------------------
    dict(id='habitat-audois-siege', nom='Habitat Audois – siège et point d\'accueil', type='logement',
         categorie='Bailleur social (office public de l\'habitat de l\'Aude)', insee='11069',
         adresse='1 place Saint-Étienne, 11000 Carcassonne',
         apporte="Office public de l'habitat du Département : plus de 7 200 logements sociaux dans plus de 110 communes de l'Aude.",
         pour_qui='Ménages sous plafonds de ressources du logement social.',
         orienter=DEMANDE_HLM, tel='04 68 10 32 50', mail='aude@habitat-audois.fr',
         site='https://www.habitat-audois.fr', horaires='Lundi au vendredi : 9 h à 12 h, 13 h à 16 h 30',
         lien='https://www.habitat-audois.fr/', source='Site d\'Habitat Audois (consulté le 4 décembre 2026)'),
    dict(id='alogea-siege', nom='Alogea – siège', type='logement',
         categorie='Bailleur social (entreprise sociale pour l\'habitat)', insee='11069',
         adresse='6 rue Barbès, 11000 Carcassonne',
         apporte="Entreprise sociale pour l'habitat présente dans l'Aude et l'Ariège. [À VÉRIFIER : agences et horaires d'accueil sur alogea.fr]",
         pour_qui='Ménages sous plafonds de ressources du logement social.',
         orienter=DEMANDE_HLM, site='https://www.alogea.fr',
         lien='https://www.alogea.fr', source='Avis de marchés publics d\'Alogea (TED, BOAMP 2025) pour l\'adresse ; site d\'Alogea'),
    dict(id='marcou-habitat-siege', nom='Marcou Habitat – siège', type='logement',
         categorie='Bailleur social (coopérative HLM)', insee='11069',
         adresse='4 boulevard Marcou, 11000 Carcassonne',
         apporte="Coopérative HLM présente dans l'Aude et les départements voisins.",
         pour_qui='Ménages sous plafonds de ressources du logement social.',
         orienter=DEMANDE_HLM, tel='04 68 71 00 88',
         lien=None, source='Liste des organismes HLM de la préfecture des Pyrénées-Orientales (janvier 2022)'),
    dict(id='marcou-habitat-narbonne', nom='Marcou Habitat – Narbonne', type='logement',
         categorie='Bailleur social (coopérative HLM)', insee='11262',
         adresse='6 avenue Pierre Sémard, 11100 Narbonne',
         apporte="Implantation de Marcou Habitat à Narbonne. [À VÉRIFIER : accueil du public et horaires]",
         pour_qui='Ménages sous plafonds de ressources du logement social.',
         orienter=DEMANDE_HLM,
         lien='https://acceslibre.beta.gouv.fr/app/11-narbonne/a/immobilier/erp/marcou-habitat/', source='Acceslibre (beta.gouv.fr)'),
    dict(id='domitia-habitat-siege', nom='Domitia Habitat – siège', type='logement',
         categorie='Bailleur social (office public de l\'habitat du Grand Narbonne)', insee='11262',
         adresse='27 rue Nicolas Leblanc, 11100 Narbonne',
         apporte="Office public de l'habitat rattaché au Grand Narbonne. [À VÉRIFIER : point d'accueil des demandeurs]",
         pour_qui='Ménages sous plafonds de ressources du logement social.',
         orienter=DEMANDE_HLM, tel='04 68 65 56 55', site='https://www.domitia-habitat.fr',
         lien='https://www.domitia-habitat.fr', source='Avis de marchés publics de Domitia Habitat (2026)'),
    # --- Logement durable : information, intermédiation ----------------------------------------------
    dict(id='adil-11', nom="ADIL de l'Aude", type='logement',
         categorie="Agence départementale d'information sur le logement", insee='11069',
         adresse='Maison de l\'architecture et de l\'environnement, 28 avenue Claude Bernard, 11000 Carcassonne',
         apporte="Information gratuite, neutre et personnalisée sur le logement : location, bail, aides, droits et obligations des locataires, mal-logement.",
         pour_qui='Tous publics : locataires, futurs locataires, propriétaires.',
         orienter="Sur rendez-vous. Permanences dans le département, notamment à Narbonne (Maison de l'habitat du Grand Narbonne, 8 avenue Maréchal-Foch) et à la CAF de Carcassonne : voir le site.",
         tel='04 68 11 56 20', site='https://www.anil.org/adil-11/',
         lien='https://www.anil.org/adil-11/horaires-et-permanences/', source="Site de l'ADIL de l'Aude (ANIL)"),
    dict(id='hdm-iml', nom='Habitat Développement Méditerranée', type='logement',
         categorie='Intermédiation locative (parc privé)', insee='11069',
         adresse='4 impasse des Caroubiers, 11000 Carcassonne',
         apporte="Opérateur agréé pour l'intermédiation locative : un organisme loue ou gère un logement privé pour le proposer à un ménage en difficulté. [À VÉRIFIER : liste de 2018, activité actuelle]",
         pour_qui='Ménages en difficulté d\'accès au logement.',
         orienter="Orientation par un travailleur social. [À VÉRIFIER : passage par le SIAO pour ce dispositif dans l'Aude]",
         lien=None, source="Liste des associations agréées pour l'intermédiation locative, ministère de la Transition écologique (février 2018)"),
    # --- Mobilité -------------------------------------------------------------------------------------
    dict(id='mobil-activ', nom="Mobil'Activ – plateforme mobilité", type='mobilite',
         categorie='Plateforme de mobilité', insee='11009', adresse='Centre social Michel-Escande, 11170 Alzonne',
         apporte="Accompagnement à la mobilité et location de véhicules à moindre coût (vélo, scooter, véhicule électrique, avec ou sans permis).",
         pour_qui="Personnes en recherche d'emploi ou en parcours d'insertion qui ont des difficultés pour se déplacer.",
         orienter="Porté par le CIAS Carcassonne Agglo Solidarité. [À VÉRIFIER : territoire couvert et modalités d'orientation]",
         site='https://www.aude.fr/beneficier-de-la-plateforme-mobilite',
         lien='https://www.aude.fr/beneficier-de-la-plateforme-mobilite', source="Site du Département de l'Aude"),
    dict(id='aude-mobilite', nom='Aude Mobilité', type='mobilite',
         categorie='Location solidaire de véhicules', insee='11262', adresse='11100 Narbonne',
         apporte="Association créée en 2024 : location de voitures et de scooters à tarif réduit pour l'insertion. [À VÉRIFIER : adresse et conditions]",
         pour_qui='Personnes en situation de précarité sociale ou professionnelle, Narbonne et environs.',
         orienter=None, site='https://www.helloasso.com/associations/aude-mobilite',
         lien='https://www.helloasso.com/associations/aude-mobilite', source="Page de l'association sur HelloAsso"),
]


def q(v):
    if v is None:
        return 'null'
    if isinstance(v, float):
        return f'{v:.5f}'
    return "'" + str(v).replace("'", "''") + "'"


cache = json.load(open(CACHE, encoding='utf-8')) if os.path.exists(CACHE) else {}
for f in FICHES:
    cle = f['adresse'] + '|' + f['insee']
    if cle not in cache:
        params = {'q': f['adresse'], 'citycode': f['insee'], 'limit': 1}
        u = 'https://data.geopf.fr/geocodage/search?' + urllib.parse.urlencode(params)
        r = json.load(urllib.request.urlopen(u, timeout=20))
        feat = (r.get('features') or [None])[0]
        cache[cle] = feat['geometry']['coordinates'] + [feat['properties'].get('score')] if feat else None
    c = cache.get(cle)
    f['lng'], f['lat'] = (c[0], c[1]) if c else (None, None)
    print(f"{f['nom']}: {c}")
json.dump(cache, open(CACHE, 'w', encoding='utf-8'), ensure_ascii=False, indent=0)

titres = sorted({f['source'] for f in FICHES})
sql = f"""-- =====================================================================
-- accomp : logement durable, hébergement temporaire et mobilité
-- À coller dans l'éditeur SQL de Supabase, après 04_structures_import.sql.
-- Généré par scripts/gen_05_logement_mobilite.py le {DATE}.
-- Attendu à la fin : {len(FICHES)} fiches « recherche » ; les fiches d'hébergement passent dans le type « hebergement ».
-- Peut être relancé sans créer de doublons.
-- =====================================================================

begin;

-- 1. Nouveau type « hebergement » et nouvelle origine « recherche »
alter table public.structures drop constraint if exists structures_type_besoin_check;
alter table public.structures add constraint structures_type_besoin_check
  check (type_besoin in ('emploi', 'formation', 'logement', 'droits', 'mobilite', 'hebergement'));
alter table public.structures drop constraint if exists structures_origine_check;
alter table public.structures add constraint structures_origine_check
  check (origine in ('manuel', 'annuaire', 'data-inclusion', 'finess', 'recherche', 'sirene'));

-- 2. L'hébergement temporaire devient un type à part (repère, masqué par défaut sur la carte)
update public.structures set type_besoin = 'hebergement', updated_at = now()
where type_besoin = 'logement' and origine in ('finess', 'data-inclusion') and not modifiee_main
  and (categorie ~* '(CHRS|réinsertion sociale|centre d''accueil|hébergement d''urgence|CPH|provisoire d''hébergement|CADA|demandeurs d''asile|jeunes travailleurs|centre parental|maternel)');

-- 3. Sources
"""
for t in titres:
    sql += (f"insert into public.sources (titre, url, editeur, date_consultation)\n"
            f"  select {q(t)}, null, null, date '{DATE}' where not exists (select 1 from public.sources where titre = {q(t)});\n")

lignes = []
for f in FICHES:
    lignes.append('  (' + ', '.join(q(x) for x in [
        f['nom'], f['type'], f['categorie'], f['insee'], f['adresse'],
        round(f['lat'], 5) if f['lat'] is not None else None, round(f['lng'], 5) if f['lng'] is not None else None,
        f['apporte'], f.get('pour_qui'), f.get('orienter'), f.get('site'), f.get('tel'), f.get('mail'), f.get('horaires'),
        'recherche', f['id'], f.get('lien'), f['source']]) + ')')

sql += f"""
-- 4. Fiches relevées sur des sources publiques
insert into public.structures (nom, type_besoin, categorie, commune_insee, adresse, lat, lng, apporte, pour_qui,
  comment_orienter, site_web, telephone_accueil, email_accueil, horaires, origine, id_origine, lien_origine,
  date_maj_origine, date_verification, source_id)
select v.nom, v.type_besoin, v.categorie, v.commune_insee, v.adresse, v.lat, v.lng, v.apporte, v.pour_qui,
  v.comment_orienter, v.site_web, v.telephone_accueil, v.email_accueil, v.horaires, v.origine, v.id_origine,
  v.lien_origine, date '{DATE}', date '{DATE}', s.id
from (values
{',\n'.join(lignes)}
) as v (nom, type_besoin, categorie, commune_insee, adresse, lat, lng, apporte, pour_qui, comment_orienter, site_web,
        telephone_accueil, email_accueil, horaires, origine, id_origine, lien_origine, source_titre)
join public.sources s on s.titre = v.source_titre
on conflict (origine, id_origine) where id_origine is not null do update set
  nom = excluded.nom, type_besoin = excluded.type_besoin, categorie = excluded.categorie,
  commune_insee = excluded.commune_insee, adresse = excluded.adresse, lat = excluded.lat, lng = excluded.lng,
  apporte = excluded.apporte, pour_qui = excluded.pour_qui, comment_orienter = excluded.comment_orienter,
  site_web = excluded.site_web, telephone_accueil = excluded.telephone_accueil, email_accueil = excluded.email_accueil,
  horaires = excluded.horaires, lien_origine = excluded.lien_origine, date_maj_origine = excluded.date_maj_origine,
  date_verification = excluded.date_verification, source_id = excluded.source_id, updated_at = now()
where not structures.modifiee_main and not structures.fermee;

-- 5. Contrôle
select type_besoin, count(*) from public.structures group by type_besoin order by type_besoin;

commit;
"""
open(SORTIE, 'w', encoding='utf-8').write(sql)
print('écrit', SORTIE)
