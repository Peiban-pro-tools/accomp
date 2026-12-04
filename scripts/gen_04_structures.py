#!/usr/bin/env python3
"""Génère supabase/04_structures_import.sql : structures de l'Aude importées de trois sources ouvertes.

Sources (fichiers à télécharger, non versionnés) :
  1. Annuaire de l'administration (DILA), export JSON filtré sur l'Aude :
     https://api-lannuaire.service-public.fr/api/explore/v2.1/catalog/datasets/api-lannuaire-administration/exports/json?where=startswith(code_insee_commune,"11")
  2. data·inclusion (Plateforme de l'inclusion), data.gouv.fr :
     structures-inclusion-AAAA-MM-JJ.geojson et services-inclusion-AAAA-MM-JJ.geojson
  3. FINESS - Structures (Agence du numérique en santé), data.gouv.fr :
     finess-structures-mensuel-AAAAMM.json.gz

Usage (version publique du dépôt, sans adresses nominatives) :
  ACCOMP_COURRIELS=strict python3 scripts/gen_04_structures.py ... supabase/04_structures_import.sql
Usage (version complète, à coller dans Supabase, jamais versionnée) :
  python3 scripts/gen_04_structures.py ... prive/04_structures_import_courriels.sql
Arguments :
  python3 scripts/gen_04_structures.py ANNUAIRE.json STRUCTURES.geojson SERVICES.geojson FINESS.json.gz COMMUNES_SQL SORTIE.sql
"""
import gzip
import json
import math
import os
import re
import sys
import unicodedata

(ANNUAIRE, DI_STRUCT, DI_SERV, FINESS, COMMUNES_SQL, SORTIE) = sys.argv[1:7]

DATE_CONSULTATION = '2026-12-04'

# ---------------------------------------------------------------- communes de l'Aude (table communes)
COMMUNES = dict(re.findall(r"\('(11\d{3})', '((?:[^']|'')*)'", open(COMMUNES_SQL, encoding='utf-8').read()))
BASSIN = dict(re.findall(r"\('(11\d{3})', '(?:[^']|'')*', '[^']*', '(?:[^']|'')*', '(\d{4})'", open(COMMUNES_SQL, encoding='utf-8').read()))
assert len(COMMUNES) == 433, len(COMMUNES)


def norm(t):
    t = unicodedata.normalize('NFKD', t or '').encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+', ' ', t).strip()


def propre(t):
    if t is None:
        return None
    t = re.sub(r'\s+', ' ', str(t)).strip()
    return t or None


SIGLES_NOMS = {'CPH', 'CADA', 'CHRS', 'CHU', 'FAOL', 'ADAFF', 'UDAF', 'FJT', 'SOS', 'AUA', 'PEP', 'ADPEP', 'SEM', 'CCAS', 'CIAS', 'SAS'}
PETITS_MOTS = {'de', 'du', 'des', 'la', 'le', 'les', 'et', 'aux', 'au', 'pour', 'en', 'sur'}


def casse(t):
    """Remet en casse lisible un nom écrit tout en capitales (FINESS)."""
    if not t or not t.isupper():
        return t
    mots = []
    for i, m in enumerate(t.split()):
        nu = re.sub(r'[^A-Z]', '', m)
        if nu in SIGLES_NOMS:
            mots.append(m)
        elif i > 0 and m.lower() in PETITS_MOTS:
            mots.append(m.lower())
        elif i > 0 and re.match(r"^[DL]'", m):
            mots.append(m[0].lower() + "'" + m[2:].capitalize())
        else:
            mots.append('-'.join(x.upper() if re.sub(r'[^A-Z]', '', x) in SIGLES_NOMS else x.capitalize() for x in m.split('-')))
    return ' '.join(mots)


def coupe(t, n):
    """Coupe un texte à n caractères au plus, si possible à la fin d'une phrase."""
    t = propre(t)
    if not t or len(t) <= n:
        return t
    morceau = t[:n]
    fin = max(morceau.rfind('. '), morceau.rfind('.\n'))
    if fin > n * 0.5:
        return morceau[:fin + 1]
    return morceau[:morceau.rfind(' ')].rstrip(' ,;:') + '…'


def tel(t):
    t = propre(t)
    if not t:
        return None
    chiffres = re.sub(r'\D', '', t)
    if chiffres.startswith('33') and len(chiffres) == 11:
        chiffres = '0' + chiffres[2:]
    if len(chiffres) == 10:
        return ' '.join(chiffres[i:i + 2] for i in range(0, 10, 2))
    return t


MOTS_GENERIQUES = {
    'contact', 'contacts', 'accueil', 'info', 'infos', 'information', 'secretariat', 'direction', 'recrutement',
    'recrutements', 'insertion', 'mairie', 'ccas', 'cias', 'emploi', 'services', 'service', 'france', 'prefecture',
    'creche', 'creches', 'petiteenfance', 'admin', 'administration', 'association', 'asso', 'siege', 'rh', 'aude',
    'narbonne', 'carcassonne', 'limoux', 'castelnaudary', 'lezignan', 'quillan', 'agence', 'antenne', 'bureau',
    'formation', 'formations', 'social', 'solidarite', 'logement', 'mobilite', 'atelier', 'chantier', 'pole',
    'permanence', 'centre', 'maison', 'mds', 'ape', 'cada', 'cph', 'chrs', 'bij', 'pij', 'mission', 'locale',
}


# Option B (décision du 4 décembre 2026) : on garde aussi les adresses nominatives publiées par
# data·inclusion. Ce sont des données personnelles : à ne pas exporter hors de l'outil.
# ACCOMP_COURRIELS=strict remet l'ancien filtre partout (sert à comparer avant/après).
COURRIELS_STRICTS = os.environ.get('ACCOMP_COURRIELS') == 'strict'


def courriel(t, nominatif_permis=False):
    """Adresse de contact. Hors data·inclusion : écarte les adresses qui ressemblent à prénom.nom."""
    t = propre(t)
    if not t or '@' not in t:
        return None
    t = t.split()[0].strip(';,').lower()
    if nominatif_permis and not COURRIELS_STRICTS:
        return t
    local = t.split('@')[0]
    parties = [p for p in re.split(r'[._-]', local) if p]
    if len(parties) == 2 and all(p.isalpha() for p in parties) and not (set(parties) & MOTS_GENERIQUES):
        return None
    return t


def url(t):
    t = propre(t)
    if not t:
        return None
    t = t.split()[0]
    if not re.match(r'^https?://', t, re.I):
        t = 'https://' + t.lstrip('/')
    return t


def distance_m(a, b):
    if None in (a['lat'], a['lng'], b['lat'], b['lng']):
        return 1e9
    dy = (a['lat'] - b['lat']) * 111_000
    dx = (a['lng'] - b['lng']) * 111_000 * math.cos(math.radians(a['lat']))
    return math.hypot(dx, dy)


def fiche(**k):
    base = dict(nom=None, type_besoin=None, categorie=None, commune_insee=None, adresse=None, lat=None, lng=None,
                apporte=None, pour_qui=None, comment_orienter=None, site_web=None, telephone_accueil=None,
                email_accueil=None, horaires=None, origine=None, id_origine=None, lien_origine=None,
                date_maj_origine=None, siret=None, famille=None)
    base.update(k)
    return base


# =========================================================== 1. Annuaire de l'administration
PIVOTS = {
    # pivot : (type de besoin, catégorie affichée, famille pour les doublons)
    'france_travail': ('emploi', 'France Travail', 'france-travail'),
    'mission_locale': ('emploi', 'Mission locale', 'mission-locale'),
    'cap_emploi': ('emploi', 'Cap emploi', 'cap-emploi'),
    'cci': ('emploi', "Chambre de commerce et d'industrie", 'cci'),
    'chambre_metier': ('emploi', "Chambre de métiers et de l'artisanat", 'cma'),
    'chambre_agriculture': ('emploi', "Chambre d'agriculture", 'chambre-agri'),
    'afpa': ('formation', 'AFPA', 'afpa'),
    'greta': ('formation', 'GRETA', 'greta'),
    'cio': ('formation', "Centre d'information et d'orientation (CIO)", 'cio'),
    'cij': ('formation', 'Information jeunesse', 'cij'),
    'france_services': ('droits', 'France Services', 'france-services'),
    'ccas': ('droits', 'CCAS', 'ccas'),
    'mds': ('droits', 'Maison départementale des solidarités', 'mds'),
    'caf': ('droits', 'CAF', 'caf'),
    'cpam': ('droits', 'CPAM', 'cpam'),
    'msa': ('droits', 'MSA', 'msa'),
    'point_justice': ('droits', 'Point-justice', 'point-justice'),
    'mjd': ('droits', 'Maison de justice et du droit', 'mjd'),
    'cidf': ('droits', "Centre d'information sur les droits des femmes et des familles (CIDFF)", 'cidff'),
    'prefecture': ('droits', 'Préfecture', 'prefecture'),
    'sous_pref': ('droits', 'Sous-préfecture', 'prefecture'),
    'point_accueil_numerique': ('droits', "Point d'accueil numérique", 'numerique'),
    'pcb': ('droits', 'Point conseil budget', 'pcb'),
    'maison_handicapees': ('droits', 'Maison départementale des personnes handicapées (MDPH)', 'mdph'),
    'droit_travail': ('droits', 'Inspection du travail', 'inspection-travail'),
    'bdf': ('droits', 'Banque de France (surendettement, droit au compte)', 'bdf'),
}
ORDRE_PIVOTS = list(PIVOTS)


def horaires_annuaire(plages):
    if isinstance(plages, str):
        plages = json.loads(plages)
    morceaux = []
    for p in plages or []:
        def h(v):
            if not v:
                return None
            hh, mm = v.split(':')[:2]
            return f"{int(hh)} h" + (f" {mm}" if mm != '00' else '')
        creneaux = []
        for i in (1, 2, 3):
            d, f = h(p.get(f'valeur_heure_debut_{i}')), h(p.get(f'valeur_heure_fin_{i}'))
            if d and f:
                creneaux.append(f"{d} à {f}")
        if not creneaux:
            continue
        jours = p['nom_jour_debut'] if p['nom_jour_debut'] == p['nom_jour_fin'] else f"{p['nom_jour_debut']} au {p['nom_jour_fin'].lower()}"
        texte = f"{jours} : {', '.join(creneaux)}"
        if propre(p.get('commentaire')):
            texte += f" ({propre(p['commentaire'])})"
        morceaux.append(texte)
    return ' ; '.join(morceaux) or None


def liste_json(v):
    if isinstance(v, str):
        try:
            return json.loads(v)
        except ValueError:
            return []
    return v or []


annuaire = []
for r in json.load(open(ANNUAIRE, encoding='utf-8')):
    pivots = [p['type_service_local'] for p in liste_json(r.get('pivot'))]
    retenus = [p for p in ORDRE_PIVOTS if p in pivots]
    if not retenus:
        continue
    type_besoin, categorie, famille = PIVOTS[retenus[0]]
    adr = (liste_json(r.get('adresse')) or [{}])[0]
    insee = r.get('code_insee_commune')
    if insee not in COMMUNES or re.search(r"maison d'arr[êe]t", r.get('nom') or '', re.I):
        continue
    lat = float(adr['latitude']) if adr.get('latitude') else None
    lng = float(adr['longitude']) if adr.get('longitude') else None
    rue = ', '.join(x for x in [propre(adr.get('numero_voie')), propre(adr.get('complement1'))] if x)
    adresse = ', '.join(x for x in [rue, ' '.join(x for x in [propre(adr.get('code_postal')), propre(adr.get('nom_commune'))] if x)] if x)
    tels = liste_json(r.get('telephone'))
    sites = [s.get('valeur') for s in liste_json(r.get('site_internet')) if s.get('valeur')]
    annuaire.append(fiche(
        nom=propre(r['nom']), type_besoin=type_besoin, categorie=categorie, commune_insee=insee, adresse=adresse or None,
        lat=lat, lng=lng, apporte=coupe(r.get('mission'), 500),
        site_web=url(sites[0]) if sites else None,
        telephone_accueil=tel(tels[0]['valeur']) if tels else None,
        email_accueil=courriel(r.get('adresse_courriel')),
        horaires=horaires_annuaire(r.get('plage_ouverture')),
        origine='annuaire', id_origine=r['id'], lien_origine=r.get('url_service_public'),
        date_maj_origine=(r.get('date_modification_datetime') or '')[:10] or None,
        siret=r.get('siret'), famille=famille))

# =========================================================== 2. FINESS : hébergement et logement accompagné
SIAO = "Demande par le SIAO de l'Aude, ou par le 115 en cas d'urgence : pas de candidature directe."
CATEGORIES_FINESS = {
    '214': ("Centre d'hébergement et de réinsertion sociale (CHRS)", "Hébergement avec accompagnement social, pour des personnes en grande difficulté.", SIAO),
    '219': ("Centre d'accueil (hors CHRS)", "Accueil ou hébergement de personnes en difficulté, hors CHRS (hébergement d'urgence, accueil de jour…).", SIAO),
    '216': ("Résidence hôtelière à vocation sociale", "Logement temporaire meublé à loyer modéré.", None),
    '258': ("Pension de famille – maison relais", "Logement durable et accompagné, pour des personnes isolées qui ont connu la rue ou l'hébergement.", "Demande par le SIAO de l'Aude."),
    '257': ("Foyer de jeunes travailleurs (FJT)", "Logement temporaire meublé pour des jeunes en emploi, en formation ou en insertion.", None),
    '256': ("Foyer de travailleurs migrants", "Logement en foyer.", None),
    '259': ("Résidence sociale", "Logement temporaire meublé avec accompagnement.", None),
    '442': ("Centre provisoire d'hébergement (CPH)", "Hébergement et accompagnement de réfugiés et de bénéficiaires de la protection subsidiaire.", "Admission décidée par l'OFII : pas de candidature directe."),
    '443': ("Centre d'accueil pour demandeurs d'asile (CADA)", "Hébergement et accompagnement de demandeurs d'asile pendant l'examen de leur demande.", "Réservé aux demandeurs d'asile ; orientation par l'OFII."),
    '166': ("Centre parental – centre maternel", "Hébergement et accompagnement de parents avec de jeunes enfants.", None),
}

finess = []
for pm in json.load(gzip.open(FINESS, 'rt', encoding='utf-8'))['pmej']:
    for e in pm.get('ege') or []:
        info = e['informationsGeneralesEGE']
        cat = e.get('categorieentiteGeographiqueExercice')
        if cat not in CATEGORIES_FINESS or info.get('dateFermeture') or e.get('etatObjet') != 'A':
            continue
        adr = (e.get('adresse') or [{}])[0]
        insee = adr.get('cogCommune')
        if insee not in COMMUNES:
            continue
        geo = adr.get('coordonneesGeographique') or {}
        libelle, apporte, orienter = CATEGORIES_FINESS[cat]
        nom_brut = norm(info.get('nomEgeLong') or info.get('nomEgeCourt'))
        if cat == '219' and not re.search(r'urgence|hebergement|chu', nom_brut):
            orienter = None  # accueil de jour : pas de passage par le SIAO
        nom = propre(info.get('nomEgeLong') or info.get('nomEgeCourt'))
        nom = casse(nom)
        tels = [c['telecom'].get('telephone') for c in e.get('contact') or [] if c.get('telecom') and c['telecom'].get('telephone')]
        mails = [c['telecom'].get('courriel') for c in e.get('contact') or [] if c.get('telecom') and c['telecom'].get('courriel')]
        rue = propre(adr.get('ligneQuatre'))
        rue = casse(rue)
        ville = ' '.join(x for x in [propre(adr.get('codePostal')), COMMUNES[insee].replace("''", "'")] if x)
        gestionnaire = propre(pm['informationsGeneralesPMEJ'].get('denominationPm'))
        gestionnaire = casse(gestionnaire)
        finess.append(fiche(
            nom=nom, type_besoin='logement', categorie=libelle, commune_insee=insee,
            adresse=', '.join(x for x in [rue, ville] if x),
            lat=float(geo['directionLatitude']) if geo.get('directionLatitude') else None,
            lng=float(geo['directionLongitude']) if geo.get('directionLongitude') else None,
            apporte=apporte + (f" Gestionnaire : {gestionnaire}." if gestionnaire else ''),
            comment_orienter=orienter,
            telephone_accueil=tel(tels[0]) if tels else None, email_accueil=courriel(mails[0]) if mails else None,
            origine='finess', id_origine=info['numFinessEge'],
            lien_origine=None, date_maj_origine=(e.get('dateDerniereMaj') or '')[:10] or None,
            siret=info.get('siret'), famille='finess-' + cat))

# =========================================================== 3. data·inclusion
SOURCES_EXCLUES = {'ma-boussole-aidants', 'monenfant', 'carif-oref', 'finess'}
RESEAUX_EXCLUS = {'cmp', 'csapa', 'esat', 'pjj', 'spip', 'ase', 'conseillers-numeriques-x'}
RESEAU_TYPE = {
    'aci': ('emploi', "Atelier et chantier d'insertion (ACI)"), 'ei': ('emploi', "Entreprise d'insertion (EI)"),
    'etti': ('emploi', "Entreprise de travail temporaire d'insertion (ETTI)"), 'ai': ('emploi', 'Association intermédiaire (AI)'),
    'eiti': ('emploi', "Entreprise d'insertion par le travail indépendant (EITI)"),
    'geiq': ('emploi', "Groupement d'employeurs pour l'insertion et la qualification (GEIQ)"),
    'chantier-ecole': ('emploi', 'Chantier école'), 'face': ('emploi', 'Fondation FACE'),
    'reseau-bge': ('emploi', "Création d'entreprise (BGE)"), 'initiative-france': ('emploi', "Création d'entreprise (Initiative France)"),
    'adie': ('emploi', "Microcrédit et création d'entreprise (Adie)"), 'reseau-entreprendre': ('emploi', "Création d'entreprise (Réseau Entreprendre)"),
    'france-travail': ('emploi', 'France Travail'), 'mission-locale': ('emploi', 'Mission locale'),
    'cap-emploi-reseau-cheops': ('emploi', 'Cap emploi'), 'afpa': ('formation', 'AFPA'),
    'unea': ('emploi', 'Entreprise adaptée'),
    'mobin': ('mobilite', 'Plateforme de mobilité (Mob’in)'),
    'chrs': ('logement', 'CHRS'), 'chu': ('logement', "Centre d'hébergement d'urgence"), 'cada': ('logement', 'CADA'),
    'cph': ('logement', 'CPH'),
    'france-service': ('droits', 'France Services'), 'ccas-cias': ('droits', 'CCAS / CIAS'), 'caf': ('droits', 'CAF'),
    'maisons-des-solidarites': ('droits', 'Maison départementale des solidarités'), 'cidff': ('droits', 'CIDFF'),
    'points-conseil-budget': ('droits', 'Point conseil budget'), 'aidants-connect': ('droits', 'Aidants Connect'),
    'conseillers-numeriques': ('droits', 'Conseiller numérique'),
    'action-logement': ('logement', 'Action Logement'),
}
FAMILLE_RESEAU = {
    'france-travail': 'france-travail', 'mission-locale': 'mission-locale', 'cap-emploi-reseau-cheops': 'cap-emploi',
    'afpa': 'afpa', 'france-service': 'france-services', 'ccas-cias': 'ccas', 'caf': 'caf',
    'maisons-des-solidarites': 'mds', 'cidff': 'cidff', 'points-conseil-budget': 'pcb',
    'chrs': 'finess-214', 'chu': 'finess-219', 'cada': 'finess-443', 'cph': 'finess-442',
}
THEME_TYPE = {
    'trouver-un-emploi': 'emploi', 'preparer-sa-candidature': 'emploi', 'choisir-un-metier': 'emploi',
    'creer-une-entreprise': 'emploi', 'remobilisation': 'emploi',
    'se-former': 'formation', 'lecture-ecriture-calcul': 'formation',
    'logement-hebergement': 'logement', 'mobilite': 'mobilite',
    'difficultes-administratives-ou-juridiques': 'droits', 'numerique': 'droits', 'difficultes-financieres': 'droits',
    'famille': 'droits', 'equipement-et-alimentation': 'droits', 'sante': 'droits',
}
PUBLICS = {
    'tous-publics': 'tous publics', 'demandeurs-emploi': "demandeurs d'emploi",
    'beneficiaires-des-minimas-sociaux': 'bénéficiaires des minima sociaux', 'jeunes': 'jeunes', 'familles': 'familles',
    'personnes-en-situation-de-handicap': 'personnes en situation de handicap',
    'personnes-en-situation-durgence': "personnes en situation d'urgence", 'seniors': 'seniors',
    'residents-qpv-frr': 'habitants des quartiers prioritaires ou des zones rurales (QPV, ZFRR)',
    'personnes-exilees': 'personnes exilées', 'femmes': 'femmes', 'actifs': 'actifs', 'etudiants': 'étudiants',
    'personnes-en-situation-juridique-specifique': 'personnes en situation juridique particulière',
}
MODES = {
    'telephoner': 'téléphoner', 'envoyer-un-courriel': 'envoyer un courriel', 'se-presenter': 'se présenter sur place',
    'utiliser-lien-mobilisation': 'remplir le formulaire en ligne',
}

services_par_structure = {}
for f in json.load(open(DI_SERV, encoding='utf-8'))['features']:
    p = f['properties']
    services_par_structure.setdefault(p.get('structure_id'), []).append(p)

inclusion = []
for f in json.load(open(DI_STRUCT, encoding='utf-8'))['features']:
    p = f['properties']
    insee = p.get('code_insee')
    if insee not in COMMUNES or p.get('source') in SOURCES_EXCLUES:
        continue
    reseaux = p.get('reseaux_porteurs') or []
    if set(reseaux) & RESEAUX_EXCLUS:
        continue
    if p.get('source') == 'mes-aides' and re.search(r'garage|norauto|automobile', p['nom'], re.I):
        continue
    services = services_par_structure.get(p['id'], [])
    # Type de besoin : d'abord le réseau porteur, sinon le thème le plus fréquent des services.
    type_besoin, categorie = None, None
    for r in RESEAU_TYPE:  # ordre de priorité du dictionnaire
        if r in reseaux:
            type_besoin, categorie = RESEAU_TYPE[r]
            break
    if not type_besoin:
        compte = {}
        for s in services:
            for t in {t.split('--')[0] for t in s.get('thematiques') or []}:
                if t in THEME_TYPE:
                    compte[THEME_TYPE[t]] = compte.get(THEME_TYPE[t], 0) + 1
        if p.get('source') == 'mediation-numerique' and not compte:
            compte = {'droits': 1}
        if not compte:
            continue
        # En cas d'égalité, ordre fixe (résultat identique à chaque génération).
        PRIORITE = ['mobilite', 'logement', 'formation', 'emploi', 'droits']
        type_besoin = max(sorted(compte), key=lambda k: (compte[k], -PRIORITE.index(k)))
    if p.get('source') == 'mediation-numerique' and not categorie:
        categorie = 'Aide au numérique et aux démarches en ligne'
    noms_services = []
    for s in sorted(services, key=lambda s: -(s.get('score_qualite') or 0)):
        n = propre(s.get('nom'))
        if n and n not in noms_services:
            noms_services.append(n)
    apporte_parts = []
    if propre(p.get('description')):
        apporte_parts.append(coupe(p['description'], 300))
    if noms_services:
        apporte_parts.append('Services : ' + ' ; '.join(noms_services[:6]) + ('…' if len(noms_services) > 6 else '') + '.')
    publics = []
    for s in services:
        for x in s.get('publics') or []:
            if x in PUBLICS and PUBLICS[x] not in publics:
                publics.append(PUBLICS[x])
    if 'tous publics' in publics and len(publics) > 1:
        publics.remove('tous publics')
    modes, par = [], set()
    conditions = None
    for s in sorted(services, key=lambda s: -(s.get('score_qualite') or 0)):
        for m in s.get('modes_mobilisation') or []:
            if m in MODES and MODES[m] not in modes:
                modes.append(MODES[m])
        par |= set(s.get('mobilisable_par') or [])
        if not conditions and propre(s.get('conditions_acces')):
            conditions = coupe(s['conditions_acces'].replace('\n', ' ; '), 250)
    orienter = []
    if par == {'professionnels'}:
        orienter.append('Sur orientation d\'un professionnel.')
    elif par == {'usagers'}:
        orienter.append('La personne peut s\'adresser directement à la structure.')
    elif par:
        orienter.append('Par un professionnel ou directement par la personne.')
    if modes:
        orienter.append('Pour la mobiliser : ' + ', '.join(modes) + '.')
    if conditions:
        orienter.append('Conditions : ' + conditions)
    famille = next((FAMILLE_RESEAU[r] for r in reseaux if r in FAMILLE_RESEAU), None)
    lat, lng = p.get('latitude'), p.get('longitude')
    rue = ', '.join(x for x in [propre(p.get('adresse')), propre(p.get('complement_adresse'))] if x)
    ville = ' '.join(x for x in [propre(p.get('code_postal')), COMMUNES[insee].replace("''", "'")] if x)
    inclusion.append(fiche(
        nom=propre(p['nom']), type_besoin=type_besoin, categorie=categorie, commune_insee=insee,
        adresse=', '.join(x for x in [rue, ville] if x), lat=lat, lng=lng,
        apporte=' '.join(apporte_parts) or None,
        pour_qui=(publics[0][0].upper() + ', '.join(publics)[1:] + '.') if publics else None,
        comment_orienter=' '.join(orienter) or None,
        site_web=url(p.get('site_web')), telephone_accueil=tel(p.get('telephone')),
        email_accueil=courriel(p.get('courriel'), nominatif_permis=True), horaires=coupe(p.get('horaires_accueil'), 300),
        origine='data-inclusion', id_origine=p['id'], lien_origine=p.get('lien_source'),
        date_maj_origine=p.get('date_maj'), siret=p.get('siret'), famille=famille))

# =========================================================== Géocodage des fiches sans coordonnées (IGN)
import os
import urllib.parse
import urllib.request

CACHE = os.path.join(os.path.dirname(SORTIE), '..', 'data', 'geocodage-cache.json')
cache = json.load(open(CACHE, encoding='utf-8')) if os.path.exists(CACHE) else {}
for g in annuaire + finess + inclusion:
    if g['lat'] is not None or not g['adresse']:
        continue
    cle = g['adresse'] + '|' + g['commune_insee']
    if cle not in cache:
        u = 'https://data.geopf.fr/geocodage/search?' + urllib.parse.urlencode(
            {'q': g['adresse'], 'citycode': g['commune_insee'], 'limit': 1, 'index': 'address'})
        try:
            r = json.load(urllib.request.urlopen(u, timeout=20))
            feat = (r.get('features') or [None])[0]
            cache[cle] = feat['geometry']['coordinates'] + [feat['properties'].get('score')] if feat else None
        except Exception as erreur:  # réseau indisponible : on garde la fiche sans point
            print('géocodage impossible', g['nom'], erreur)
            continue
    if cache.get(cle) and (cache[cle][2] or 0) >= 0.5:
        g['lng'], g['lat'] = cache[cle][0], cache[cle][1]
json.dump(cache, open(CACHE, 'w', encoding='utf-8'), ensure_ascii=False, indent=0)

# =========================================================== Doublons
# Priorité : annuaire > FINESS > data·inclusion. Un doublon de data·inclusion complète la fiche gardée.
def meme_structure(a, b):
    if a['commune_insee'] != b['commune_insee']:
        return False
    d = distance_m(a, b)
    if a['origine'] == b['origine']:
        # Dans une même source, seulement les vrais doublons : même nom au même endroit.
        return norm(a['nom']) == norm(b['nom']) and d < 150
    if a['siret'] and b['siret'] and a['siret'] == b['siret'] and a['type_besoin'] == b['type_besoin'] and d < 150:
        return True
    if a['famille'] and a['famille'] == b['famille'] and d < 1500:
        return True
    vides = {'de', 'du', 'des', 'la', 'le', 'les', 'l', 'd', 'et'}
    ta, tb = set(norm(a['nom']).split()) - vides, set(norm(b['nom']).split()) - vides
    if ta and tb and len(ta & tb) / len(ta | tb) >= 0.6 and d < 300:
        return True
    return False


JOURNAL = []
gardes, fusions, ecartes = [], 0, 0
for liste in (annuaire, finess, inclusion):
    for x in liste:
        double = next((g for g in gardes if meme_structure(g, x)), None)
        if double is None:
            gardes.append(x)
            continue
        ecartes += 1
        JOURNAL.append((x['origine'], x['nom'], x['commune_insee'], '=>', double['origine'], double['nom']))
        if x['origine'] == 'data-inclusion':
            for champ in ('pour_qui', 'comment_orienter', 'site_web', 'telephone_accueil', 'email_accueil', 'horaires'):
                if not double[champ] and x[champ]:
                    double[champ] = x[champ]
                    fusions += 1

# Dédoublonnage interne à une même source (mêmes identifiants)
vus, final = set(), []
for g in gardes:
    cle = (g['origine'], g['id_origine'])
    if cle in vus:
        continue
    vus.add(cle)
    final.append(g)

# =========================================================== SQL
def q(v):
    if v is None:
        return 'null'
    if isinstance(v, float):
        return f"{v:.5f}"
    return "'" + str(v).replace("'", "''") + "'"


SOURCES = {
    'annuaire': ("Annuaire de l'administration – services locaux (Base de données locales)",
                 'https://lannuaire.service-public.gouv.fr/', "Direction de l'information légale et administrative (DILA)"),
    'data-inclusion': ("Référentiel de l'offre d'insertion sociale et professionnelle – data·inclusion (fichiers du 23 novembre 2026)",
                       'https://www.data.gouv.fr/datasets/referentiel-de-loffre-dinsertion-sociale-et-professionnelle-data-inclusion', "Plateforme de l'inclusion"),
    'finess': ('FINESS – Structures (fichier mensuel de novembre 2026)',
               'https://www.data.gouv.fr/datasets/finess-structures-1', 'Agence du numérique en santé (ANS)'),
}

lignes = []
for g in sorted(final, key=lambda g: (g['type_besoin'], g['commune_insee'], g['nom'] or '')):
    src = SOURCES[g['origine']][0]
    lignes.append('  (' + ', '.join([
        q(g['nom']), q(g['type_besoin']), q(g['categorie']), q(g['commune_insee']), q(g['adresse']),
        q(round(g['lat'], 5) if g['lat'] is not None else None), q(round(g['lng'], 5) if g['lng'] is not None else None),
        q(g['apporte']), q(g['pour_qui']), q(g['comment_orienter']), q(g['site_web']), q(g['telephone_accueil']),
        q(g['email_accueil']), q(g['horaires']), q(g['origine']), q(g['id_origine']), q(g['lien_origine']),
        q(g['date_maj_origine']), q(src)]) + ')')

compte = {}
for g in final:
    compte[g['type_besoin']] = compte.get(g['type_besoin'], 0) + 1
compte_bassin = {}
for g in final:
    compte_bassin[BASSIN[g['commune_insee']]] = compte_bassin.get(BASSIN[g['commune_insee']], 0) + 1
compte_origine = {}
for g in final:
    compte_origine[g['origine']] = compte_origine.get(g['origine'], 0) + 1

entete = f"""-- =====================================================================
-- accomp : import des structures de l'Aude (annuaire, data·inclusion, FINESS)
-- À coller dans l'éditeur SQL de Supabase, après les scripts 01 à 03 et 07 (colonnes modifiee_main et fermee).
-- Généré par scripts/gen_04_structures.py le {DATE_CONSULTATION}.
-- Attendu : {len(final)} structures. Par type : {', '.join(f'{k} {v}' for k, v in sorted(compte.items()))}.
-- Par origine : {', '.join(f'{k} {v}' for k, v in sorted(compte_origine.items()))}.
-- Par bassin : {', '.join(f'{k} {v}' for k, v in sorted(compte_bassin.items()))}.
-- Ce script peut être relancé : il met à jour les fiches importées sans toucher aux fiches saisies, corrigées ou retirées à la main.
-- =====================================================================

begin;

-- 1. Colonnes pour suivre l'origine de chaque fiche
alter table public.structures
  add column if not exists categorie        text,
  add column if not exists horaires         text,
  add column if not exists origine          text not null default 'manuel',
  add column if not exists id_origine       text,
  add column if not exists lien_origine     text,
  add column if not exists date_maj_origine date;

alter table public.structures drop constraint if exists structures_origine_check;
alter table public.structures add constraint structures_origine_check
  check (origine in ('manuel', 'annuaire', 'data-inclusion', 'finess', 'recherche', 'sirene'));
alter table public.structures drop constraint if exists structures_lien_origine_check;
alter table public.structures add constraint structures_lien_origine_check
  check (lien_origine is null or lien_origine ~* '^https?://');
create unique index if not exists structures_origine_id_idx
  on public.structures (origine, id_origine) where id_origine is not null;

-- 2. Sources
"""
sql_sources = ''
for o, (titre, lien, editeur) in SOURCES.items():
    sql_sources += (f"insert into public.sources (titre, url, editeur, date_consultation)\n"
                    f"  select {q(titre)}, {q(lien)}, {q(editeur)}, date '{DATE_CONSULTATION}'\n"
                    f"  where not exists (select 1 from public.sources where titre = {q(titre)});\n")

corps = f"""
-- 3. Structures (mise à jour si la fiche existe déjà)
insert into public.structures (nom, type_besoin, categorie, commune_insee, adresse, lat, lng, apporte, pour_qui,
  comment_orienter, site_web, telephone_accueil, email_accueil, horaires, origine, id_origine, lien_origine,
  date_maj_origine, date_verification, source_id)
select v.nom, v.type_besoin, v.categorie, v.commune_insee, v.adresse, v.lat, v.lng, v.apporte, v.pour_qui,
  v.comment_orienter, v.site_web, v.telephone_accueil, v.email_accueil, v.horaires, v.origine, v.id_origine,
  v.lien_origine, v.date_maj_origine::date, date '{DATE_CONSULTATION}', s.id
from (values
{',\n'.join(lignes)}
) as v (nom, type_besoin, categorie, commune_insee, adresse, lat, lng, apporte, pour_qui, comment_orienter, site_web,
        telephone_accueil, email_accueil, horaires, origine, id_origine, lien_origine, date_maj_origine, source_titre)
join public.sources s on s.titre = v.source_titre
on conflict (origine, id_origine) where id_origine is not null do update set
  nom = excluded.nom,
  type_besoin = case when structures.type_besoin = 'hebergement' then structures.type_besoin else excluded.type_besoin end,
  categorie = excluded.categorie,
  commune_insee = excluded.commune_insee, adresse = excluded.adresse, lat = excluded.lat, lng = excluded.lng,
  apporte = excluded.apporte, pour_qui = excluded.pour_qui, comment_orienter = excluded.comment_orienter,
  site_web = excluded.site_web, telephone_accueil = excluded.telephone_accueil, email_accueil = excluded.email_accueil,
  horaires = excluded.horaires, lien_origine = excluded.lien_origine, date_maj_origine = excluded.date_maj_origine,
  date_verification = excluded.date_verification, source_id = excluded.source_id, updated_at = now()
-- Les fiches corrigées à la main ou retirées (« n'existe plus ») ne sont jamais écrasées.
where not structures.modifiee_main and not structures.fermee;

-- 4. Contrôle : doit afficher {len(final)}
select count(*) as structures_importees from public.structures where origine in ('annuaire', 'data-inclusion', 'finess');

commit;
"""
open(SORTIE, 'w', encoding='utf-8').write(entete + sql_sources + corps)
if os.environ.get('ACCOMP_RELEVE'):
    json.dump([{k: g[k] for k in ('origine', 'id_origine', 'nom', 'email_accueil')} for g in final],
              open(os.environ['ACCOMP_RELEVE'], 'w', encoding='utf-8'), ensure_ascii=False)

print(f"annuaire {len(annuaire)}, finess {len(finess)}, data·inclusion {len(inclusion)} ; doublons écartés {ecartes}, champs complétés {fusions}")
print('doublons écartés (détail) :', len(JOURNAL))
print('final', len(final), compte, compte_origine, compte_bassin)
sans_coord = [g['nom'] for g in final if g['lat'] is None]
print('sans coordonnées', len(sans_coord), sans_coord[:10])
