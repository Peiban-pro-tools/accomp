"""Revue des structures d'accomp (4 décembre 2026) : signale les fiches douteuses et propose un classement.
Ne modifie rien : produit revue.csv (une ligne par fiche) et resume.json, lus par gen_13_reclassement.py.
Usage : python3 scripts/revue_structures.py <export structures.csv> <dossier de sortie>"""
import csv, json, re, sys, unicodedata
from collections import defaultdict

SRC, OUT = sys.argv[1], sys.argv[2]
TYPES = {'emploi': 'Emploi', 'formation': 'Formation', 'logement': 'Logement', 'droits': 'Droits et démarches',
         'mobilite': 'Mobilité', 'hebergement': 'Hébergement temporaire'}
NUM = "Aide au numérique et aux démarches en ligne"

def cle(s):
    s = unicodedata.normalize('NFD', s.lower())
    s = ''.join(ch for ch in s if unicodedata.category(ch) != 'Mn')
    return re.sub(r'[^a-z0-9]', '', s.replace('*', ''))

rows = list(csv.DictReader(open(SRC, encoding='utf-8')))
for r in rows:
    r['sig'], r['ptype'], r['pcat'], r['prop'] = [], r['type_besoin'], r['categorie'], ''

def proposer(r, motif, type_=None, cat=None):
    r['sig'].append(motif)
    if type_: r['ptype'] = type_
    if cat is not None: r['pcat'] = cat

# Propositions au cas par cas (fiches sans catégorie ou mal rangées), repérées en lisant les fiches
CAS = {
    'PIMMS MEDIATION DU NARBONNAIS': ('Sans catégorie', None, 'France Services'),
    'AIDE MUTUELLE A L INSERTION - CENTRE SOCIAL LEZIGNAN': ('Sans catégorie', None, 'Centre social'),
    'MSA GRAND SUD': ('Sans catégorie', None, 'MSA'),
    'Le Psycholab': ("Sans catégorie ; activité de psychologie : relève plutôt de la santé (type à créer ?)", None, 'Santé – psychologie'),
    "Banque de France de l'Aude": ('Sans catégorie', None, 'Banque de France (surendettement, droit au compte)'),
    "FEDERATION DEPARTEMENTALE FAMILLES RURALES DE L'AUDE": ('Sans catégorie', None, 'Association familiale'),
    "ASSOCIATION DEPARTEMENTALE POUR LE DEVELOPPEMENT DE L'INSERTION ADDI": ("Micro-crèche d'insertion rangée en « Droits » : c'est une garde d'enfants", None, "Garde d'enfants – micro-crèche d'insertion"),
    'ASSOCIATION ENTRAIDE CASTANS': ('Sans catégorie ; se présente comme association intermédiaire', None, 'Association intermédiaire (AI)'),
    'ASF/CSF': ("Sans catégorie ; espace de vie sociale + chantier d'insertion", None, "Atelier et chantier d'insertion (ACI)"),
    "AUDYSSÉES COOPÉRATIVE DE TRANSITION ÉCOLOGIQUE EN HAUTE VALLEE DE L'AUDE CTE - HVA": ('Sans catégorie ; coopérative de territoire', None, 'Coopérative de territoire'),
    "DEVELOP EMPLOI AGRICOLE RURALE DE L'AUDE ADEAR11": ('Sans catégorie ; accompagnement de projets agricoles', None, "Création d'entreprise (agriculture)"),
    'LE PARCHEMIN': ('Sans catégorie ; « emploi de transition » : structure d’insertion par l’activité économique, nature exacte à vérifier', None, 'Insertion par l’activité économique [À VÉRIFIER : ACI, EI ou AI]'),
    "L'ENVOL ARTISTIQUE": ("Sans catégorie ; accompagnement de projets artistiques : utile pour AGIR ?", None, 'Accompagnement de projets artistiques'),
    "COMMUNE D ALET-LES-BAINS MAIRIE": ("Sans catégorie ; c'est un chantier d'insertion", None, "Atelier et chantier d'insertion (ACI)"),
    'AMICALE LAIQUE DE CARCASSONNE': ("Sans catégorie ; doublon probable de « Amicale Laique Carcassonne » (ACI, même adresse)", None, "Atelier et chantier d'insertion (ACI)"),
    'CENTRE DE FORMATION PROFESSIONNELLE DU MIDI': ("Rangé en « Emploi » sans catégorie : c'est d'abord un organisme de formation", 'formation', 'Organisme de formation'),
    'EMPLOI & PARTAGE': ('Sans catégorie ; mises à disposition de salariés en insertion', None, 'Association intermédiaire (AI)'),
    'FEDERATION AUDOISE DES OEUVRES LAIQUES FAOL': ("Sans catégorie ; fédération d'éducation populaire", None, 'Éducation populaire'),
    'SERVICE ACCOMPAGNEMENT SAVS (APF FRANCE HANDICAP — APF)': ("Rangé en « Emploi » : c'est un service d'accompagnement à la vie sociale (handicap)", 'droits', 'Handicap – accompagnement (SAVS)'),
    'régie de quartiers du Carcassonnais': ("Sans catégorie ; fiche « chapeau » des 6 ACI/EI de la Régie (même adresse)", None, 'Régie de quartier'),
    'AIDE MUTUELLE A L INSERTION A.M.I': ('Sans catégorie', None, 'Centre social'),
    'LE COMPTOIR DES ENTREPRENEURS': ("Sans catégorie ; coopérative d'activités et d'emploi", None, "Création d'entreprise (coopérative d'activités et d'emploi)"),
    'Soliservice': ('Sans catégorie ; se présente comme association intermédiaire', None, 'Association intermédiaire (AI)'),
    'EMMAUS LESPINASSIERE': ("Rangé en « Logement » : hébergement et travail (communauté Emmaüs)", 'hebergement', 'Communauté Emmaüs'),
    "ASSOCIATION DEPARTEMENTALE DES PUPILLES DE L'ENSEIGNEMENT PUBLIC DE L'AUDE — LES PEP 11": ("Rangé en « Logement » : résidence Habitat Jeunes = foyer de jeunes travailleurs", 'hebergement', 'Foyer de jeunes travailleurs (FJT)'),
    'Ideal (ACI)': ('Sans catégorie ; réparation, vente et location de voitures', None, 'Garage solidaire'),
}
for r in rows:
    if r['nom'] in CAS:
        motif, t, c = CAS[r['nom']]
        proposer(r, motif, t, c)

for r in rows:
    n = r['nom']
    ml = re.search(r'mission loc|mloa', n, re.I)
    fs = re.search(r"france services|pom'?s\b|pimms", n, re.I)
    if r['categorie'] == NUM and ml:
        proposer(r, "Mission locale rangée en « Aide au numérique » (catégorie du service, pas de la structure)", 'emploi', 'Mission locale')
    elif r['categorie'] == NUM and fs:
        proposer(r, "France Services rangé en « Aide au numérique » (catégorie du service, pas de la structure)", 'droits', 'France Services')
    elif r['type_besoin'] == 'emploi' and r['categorie'] == NUM:
        proposer(r, "Lieu d'aide au numérique rangé en « Emploi »", 'droits')
    if r['categorie'] == 'CHRS':
        proposer(r, 'Libellé à harmoniser', None, "Centre d'hébergement et de réinsertion sociale (CHRS)")
    if r['categorie'] == 'Pension de famille – maison relais':
        proposer(r, "À trancher : logement accompagné durable (Logement) ou à ranger avec l'hébergement temporaire ?")
    if r['nom'] == "Mairie d'Alairac" and r['commune'] != 'Alairac':
        proposer(r, f"Placée à {r['commune']} alors que le nom indique Alairac : position à vérifier")

# Doublons : même nom (normalisé) à la même commune, ou même adresse avec noms proches
par_nom = defaultdict(list)
for r in rows:
    par_nom[(cle(re.sub(r'\s*-\s*(carcassonne|narbonne)\s*$', '', r['nom'], flags=re.I)), r['commune'])].append(r)
def meme_lieu(g):
    adr = {cle(x['adresse']) for x in g if x['adresse']}
    return len(adr) <= 1
groupes = [g for g in par_nom.values() if len(g) > 1 and meme_lieu(g)]
# Cas repérés à la lecture (même adresse, même structure, noms différents)
MANUELS = [
    ['AUDE MENAGE & SERVICES PARTICULIERS', 'Aude Ménage et Services Particuliers - Carcassonne'],
    ['AUDE MENAGE SERVICE PROFESSIONNELS', 'Aude Ménage & Services Professionnels - Carcassonne'],
    ['ERGOS 11 631', 'ERGOS Carcassonne'],
    ['AMICALE LAIQUE DE CARCASSONNE', 'Amicale Laique Carcassonne'],
    ['PIMMS MEDIATION DU NARBONNAIS', 'PIMMS MEDIATION DU NARBONNAIS FRANCE SERVICES', 'France services Pimms Médiation du Narbonnais - Narbonne'],
    ['POMS Soulatgé', "France Services POM'S de Soulatgé *"],
    ['MLOA Limoux', 'Mission Locale Ouest Audois / MLOA - Limoux'],
    ['MLOA Lézignan-Corbières', 'Mission Locale Ouest Audois Lézignan-Corbières', 'Mission locale ouest audois / MLOA - MJC - Lézignan-Corbières*'],
    ['Association Syndicale des Familles', 'ASF/CSF'],
]
par = defaultdict(list)
for r in rows: par[r['nom']].append(r)
for noms in MANUELS:
    g = [r for n in noms for r in par.get(n, [])]
    if len(g) > 1 and not any(set(map(id, g)) == set(map(id, x)) for x in groupes):
        groupes.append(g)
num = 0
for g in groupes:
    num += 1
    for r in g:
        autres = [x for x in g if x is not r]
        lst = ' ; '.join(f"« {x['nom']} » ({TYPES[x['type_besoin']]}{', ' + x['categorie'] if x['categorie'] else ''})" for x in autres)
        meme_commune = all(x['commune'] == r['commune'] for x in autres)
        r['sig'].append(f"Doublon possible (groupe D{num:02d}){'' if meme_commune else ', communes différentes'} : {lst}")
        r['groupe'] = f'D{num:02d}'

# Mots-clés des nouveaux filtres demandés (français, santé, garde d'enfants)
THEMES = {
    'Apprentissage du français': r"fran[cç]ais langue|\bfle\b|alphab|illettr|cours de fran|\basl\b|apprentissage du fran|savoirs de base",
    'Santé': r"\bsant[ée]\b|m[ée]dical|\bsoins\b|psycholog",
    "Garde d'enfants": r"cr[eè]che|garde d.enfant|petite enfance|assistant.? maternel|multi.?accueil",
}
for r in rows:
    txt = (r['nom'] + ' ' + r['apporte']).lower()
    r['themes'] = ', '.join(t for t, rx in THEMES.items() if re.search(rx, txt))

def prop(r):
    t, c = r['ptype'] != r['type_besoin'], r['pcat'] != r['categorie']
    if r.get('groupe') and not (t or c): return 'Fusionner ou garder (à décider)'
    parts = []
    if t: parts.append(f"Type : {TYPES[r['ptype']]}")
    if c: parts.append(f"Catégorie : {r['pcat']}")
    return ' · '.join(parts) or ('Garder (à trancher)' if r['sig'] else '')

out = []
for r in rows:
    r['prop'] = prop(r)
    out.append({
        'Signalement': ' | '.join(r['sig']),
        'Proposition': r['prop'],
        'Nom': r['nom'].strip(),
        'Type actuel': TYPES[r['type_besoin']],
        'Catégorie actuelle': r['categorie'] or '(aucune)',
        'Commune': r['commune'] or ('Sans accueil physique' if r['sans_accueil_physique'] == 't' else ''),
        'Bassin': r['bassin'],
        'Piste de filtre (mots-clés, à confirmer)': r['themes'],
        'Ce qu’elle apporte (début)': (r['apporte'][:180] + '…') if len(r['apporte']) > 180 else r['apporte'],
        'Origine': {'annuaire': 'Annuaire (DILA)', 'data-inclusion': 'data·inclusion', 'finess': 'FINESS', 'recherche': 'Recherche', 'manuel': 'Saisie'}.get(r['origine'], r['origine']),
        'Clé (ne pas modifier)': f"{r['origine']}:{r['id_origine']}",
        'groupe': r.get('groupe', ''),
        'type_propose': r['ptype'], 'categorie_proposee': r['pcat'], 'type_code': r['type_besoin'], 'categorie_code': r['categorie'],
        '_tri': (0 if r['sig'] else 1, r.get('groupe', 'Z'), r['type_besoin'], r['categorie'], r['nom']),
    })
out.sort(key=lambda x: x['_tri'])
cols = [k for k in out[0] if not k.startswith('_')]
with open(OUT + '/revue.csv', 'w', encoding='utf-8', newline='') as f:
    w = csv.DictWriter(f, cols, extrasaction='ignore'); w.writeheader(); w.writerows(out)
resume = {
    'total': len(rows), 'signalees': sum(1 for r in rows if r['sig']),
    'groupes_doublons': num,
    'changement_type': sum(1 for r in rows if r['ptype'] != r['type_besoin']),
    'changement_categorie': sum(1 for r in rows if r['pcat'] != r['categorie']),
    'sans_categorie': sum(1 for r in rows if not r['categorie']),
    'themes': {t: [r['nom'] for r in rows if t in r['themes']] for t in THEMES},
    'cles_vides': sum(1 for r in rows if not r['id_origine']),
}
json.dump(resume, open(OUT + '/resume.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(json.dumps(resume, ensure_ascii=False, indent=1))
