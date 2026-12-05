#!/usr/bin/env python3
"""accomp : couche « Transports » de la carte (arrêts, lignes, gares, aires de covoiturage de l'Aude).

Sans horaires : on garde les arrêts, le tracé des lignes et l'ordre des arrêts, sens par sens.

Usage :
  python3 scripts/gen_transports.py --lio DOSSIER_GTFS_LIO --citibus DOSSIER_GTFS_CITIBUS --rtca DOSSIER_GTFS_RTCA \
      --gares gares.json --covoiturage covoiturage.geojson [--sortie data/transports/transports-aude.json]

Sources (à télécharger à chaque mise à jour, idéalement à la rentrée de septembre) :
  - liO (cars régionaux, Région Occitanie) : https://transport.data.gouv.fr/datasets/reseau-lio-occitanie (ODbL)
  - Citibus (Grand Narbonne) : https://transport.data.gouv.fr/datasets/offre-de-transport-communaute-dagglomeration-le-grand-narbonne (Licence Ouverte 2.0)
  - RTCA (Carcassonne Agglo) : https://transport.data.gouv.fr/datasets/reseau-rtca (Licence Ouverte 2.0)
  - Gares de voyageurs (SNCF) : https://ressources.data.sncf.com/explore/dataset/gares-de-voyageurs/ (ODbL)
    API : .../api/explore/v2.1/catalog/datasets/gares-de-voyageurs/records?where=startswith(codeinsee,"11")&limit=100
  - Aires de covoiturage (Région Occitanie) : https://data.laregion.fr/explore/dataset/infrastructures-de-covoiturage-en-occitanie-v2/ (Licence Ouverte 2.0)
    Export GeoJSON filtré : .../exports/geojson?where=startswith(insee,"11")
"""
import argparse
import csv
import json
import math
import os
import sys
from collections import Counter, defaultdict
from datetime import date

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


# ---------------------------------------------------------------- Communes de l'Aude (contours IGN du dépôt)

def charger_communes():
    topo = json.load(open(os.path.join(RACINE, 'data', 'communes-aude.topojson'), encoding='utf-8'))
    tr = topo['transform']
    arcs = topo['arcs']

    def arc(i):
        a = arcs[i if i >= 0 else ~i]
        x = y = 0
        pts = []
        for dx, dy in a:
            x += dx
            y += dy
            pts.append((x * tr['scale'][0] + tr['translate'][0], y * tr['scale'][1] + tr['translate'][1]))
        return pts if i >= 0 else pts[::-1]

    communes = []
    for g in topo['objects']['communes']['geometries']:
        polys = [g['arcs']] if g['type'] == 'Polygon' else g['arcs']
        anneaux = []
        for p in polys:
            pts = []
            for i in p[0]:
                pts += arc(i)
            anneaux.append(pts)
        xs = [x for a in anneaux for x, _ in a]
        ys = [y for a in anneaux for _, y in a]
        communes.append((g['properties']['code'], anneaux, (min(xs), min(ys), max(xs), max(ys))))
    return communes


def dans_anneau(x, y, anneau):
    dedans = False
    for i in range(len(anneau)):
        x1, y1 = anneau[i]
        x2, y2 = anneau[i - 1]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            dedans = not dedans
    return dedans


def commune_de(communes, lng, lat):
    for code, anneaux, (x0, y0, x1, y1) in communes:
        if x0 <= lng <= x1 and y0 <= lat <= y1 and any(dans_anneau(lng, lat, a) for a in anneaux):
            return code
    return None


# ---------------------------------------------------------------- Outils

def lire(dossier, nom):
    chemin = os.path.join(dossier, nom)
    if not os.path.exists(chemin):
        return []
    with open(chemin, encoding='utf-8-sig', newline='') as f:
        return list(csv.DictReader(f))


def distance_m(a, b):
    r = math.pi / 180
    x = (b[1] - a[1]) * r * math.cos((a[0] + b[0]) / 2 * r)
    y = (b[0] - a[0]) * r
    return math.hypot(x, y) * 6371000


def simplifier(points, tolerance=0.00008):
    """Douglas-Peucker sur [lat, lng] (tolérance en degrés, environ 8 m)."""
    if len(points) < 3:
        return points

    def dist(p, a, b):
        if a == b:
            return math.hypot(p[0] - a[0], p[1] - a[1])
        dx, dy = b[0] - a[0], b[1] - a[1]
        t = max(0, min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)))
        return math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy)

    garder = [False] * len(points)
    garder[0] = garder[-1] = True
    pile = [(0, len(points) - 1)]
    while pile:
        i, j = pile.pop()
        dmax, k = 0, None
        for m in range(i + 1, j):
            d = dist(points[m], points[i], points[j])
            if d > dmax:
                dmax, k = d, m
        if k is not None and dmax > tolerance:
            garder[k] = True
            pile += [(i, k), (k, j)]
    return [p for p, g in zip(points, garder) if g]


def couleur(c, defaut):
    c = (c or '').strip().lstrip('#')
    return f'#{c.upper()}' if len(c) == 6 else defaut


SIGLES = {'SNCF', 'ZA', 'ZI', 'ZAE', 'CC', 'CAF', 'CPAM', 'ZAC', 'CHU', 'CFA', 'AFPA', 'IUT', 'EDF', 'HLM', 'IME', 'ESAT', 'EHPAD', 'MJC', 'CCI'}


def joli_nom(n):
    """Les noms liO sont en capitales : « ABEILHAN - AV. F. MISTRAL » → « Abeilhan - Av. F. Mistral »."""
    n = ' '.join(n.split())
    if ' - ' in n:
        # « BRAM - Gare SNCF » : chaque morceau tout en capitales est remis en minuscules (sauf sigles courts).
        return ' - '.join(joli_nom(m) if m == m.upper() and len(m) >= 3 and m not in SIGLES else m for m in n.split(' - '))
    if n != n.upper():
        return n
    petits = {'de', 'du', 'des', 'la', 'le', 'les', 'et', 'en', 'sur', 'sous', 'à', 'au', 'aux', "d'", "l'"}
    mots = []
    for i, m in enumerate(n.lower().split(' ')):
        if m.upper() in SIGLES:
            mots.append(m.upper())
            continue
        if i and m in petits:
            mots.append(m)
            continue
        parties = []
        for j, p in enumerate(m.split('-')):
            if j and p in petits:
                parties.append(p)
            elif p.startswith(("d'", "l'")) and len(p) > 2:
                parties.append(p[:2] + p[2:].capitalize())
            else:
                parties.append(p.capitalize())
        mots.append('-'.join(parties))
    return ' '.join(mots)


# ---------------------------------------------------------------- Réseaux GTFS

def traiter_reseau(code, dossier, communes, filtrer_aude, sortie_arrets, sortie_lignes):
    stops = {s['stop_id']: s for s in lire(dossier, 'stops.txt')}
    routes = {r['route_id']: r for r in lire(dossier, 'routes.txt')}
    agences = {a['agency_id']: a for a in lire(dossier, 'agency.txt')}
    trips = lire(dossier, 'trips.txt')
    trips_par_id = {t['trip_id']: t for t in trips}

    # Séquence d'arrêts de chaque service (sans horaires).
    sequences = defaultdict(list)
    for st in lire(dossier, 'stop_times.txt'):
        if st['trip_id'] in trips_par_id:
            sequences[st['trip_id']].append((int(st['stop_sequence']), st['stop_id']))
    for t in sequences:
        sequences[t] = tuple(s for _, s in sorted(sequences[t]))

    # Regroupement des quais : par station parente si elle existe, sinon même nom à moins de 200 m.
    def position(s):
        return (float(s['stop_lat']), float(s['stop_lon']))

    groupe = {}
    groupes = {}
    par_nom = defaultdict(list)
    for sid, s in stops.items():
        if s.get('location_type') not in ('', '0', None):
            continue
        parent = s.get('parent_station')
        if parent and parent in stops:
            gid = f'{code}:{parent}'
            if gid not in groupes:
                groupes[gid] = {'nom': stops[parent]['stop_name'], 'pos': [position(stops[parent])]}
            groupe[sid] = gid
            continue
        nom = s['stop_name'].strip()
        trouve = None
        for gid in par_nom[nom.lower()]:
            if distance_m(groupes[gid]['pos'][0], position(s)) < 200:
                trouve = gid
                break
        if not trouve:
            trouve = f'{code}:{sid}'
            groupes[trouve] = {'nom': nom, 'pos': []}
            par_nom[nom.lower()].append(trouve)
        groupes[trouve]['pos'].append(position(s))
        groupe[sid] = trouve

    for g in groupes.values():
        g['lat'] = sum(p[0] for p in g['pos']) / len(g['pos'])
        g['lng'] = sum(p[1] for p in g['pos']) / len(g['pos'])
        g['commune'] = commune_de(communes, g['lng'], g['lat'])

    # Lignes : on garde celles qui ont au moins un arrêt dans l'Aude.
    trips_par_route = defaultdict(list)
    for t in trips:
        if t['trip_id'] in sequences:
            trips_par_route[t['route_id']].append(t)

    formes_utiles = set()
    lignes = {}
    for rid, ts in trips_par_route.items():
        arrets_route = {groupe[s] for t in ts for s in sequences[t['trip_id']] if s in groupe}
        if filtrer_aude and not any(groupes[g]['commune'] for g in arrets_route):
            continue
        r = routes[rid]
        sens = []
        for d in ('0', '1'):
            tsd = [t for t in ts if (t.get('direction_id') or '0') == d]
            if not tsd:
                continue
            motifs = Counter(tuple(dict.fromkeys(groupe[s] for s in sequences[t['trip_id']] if s in groupe)) for t in tsd)
            total = sum(motifs.values())
            # Motif retenu : le plus long parmi ceux qui font au moins 20 % des services de ce sens.
            frequents = [m for m, n in motifs.items() if n >= 0.2 * total] or [motifs.most_common(1)[0][0]]
            sens.append(list(max(frequents, key=len)))
        formes = sorted({t['shape_id'] for t in ts if t.get('shape_id')})
        formes_utiles.update(formes)
        agence = agences.get(r.get('agency_id')) or next(iter(agences.values()), {})
        lignes[f'{code}:{rid}'] = {
            'r': code,
            'c': r.get('route_short_name') or '',
            'n': joli_nom((r.get('route_long_name') or '').strip()),
            'col': couleur(r.get('route_color'), '#5F665F'),
            'txt': couleur(r.get('route_text_color'), '#FFFFFF'),
            'site': agence.get('agency_url', ''),
            'formes': formes,
            'sens': sens
        }

    # Tracés : points des formes utiles, simplifiés ; formes identiques fusionnées.
    points = defaultdict(list)
    for p in lire(dossier, 'shapes.txt'):
        if p['shape_id'] in formes_utiles:
            points[p['shape_id']].append((int(p['shape_pt_sequence']), float(p['shape_pt_lat']), float(p['shape_pt_lon'])))
    traces = {}
    for sid, pts in points.items():
        pts.sort()
        traces[sid] = [[round(a, 5), round(b, 5)] for a, b in simplifier([(la, lo) for _, la, lo in pts])]
    for lid, l in lignes.items():
        vus = set()
        l['traces'] = []
        for f in l.pop('formes'):
            t = traces.get(f)
            if t and json.dumps(t) not in vus:
                vus.add(json.dumps(t))
                l['traces'].append(t)
        # Sans tracé publié : on relie les arrêts dans l'ordre.
        if not l['traces']:
            l['traces'] = [[[round(groupes[g]['lat'], 5), round(groupes[g]['lng'], 5)] for g in s] for s in l['sens']]

    # Arrêts : tous ceux des lignes retenues (même hors de l'Aude, pour dessiner la ligne entière).
    lignes_par_arret = defaultdict(set)
    for lid, l in lignes.items():
        for s in l['sens']:
            for g in s:
                lignes_par_arret[g].add(lid)
    for gid, lids in lignes_par_arret.items():
        g = groupes[gid]
        sortie_arrets[gid] = {
            'nom': joli_nom(g['nom']), 'lat': round(g['lat'], 5), 'lng': round(g['lng'], 5),
            'r': code, 'commune': g['commune'], 'lignes': sorted(lids)
        }
    sortie_lignes.update(lignes)
    return len(lignes), sum(1 for g in lignes_par_arret if groupes[g]['commune'])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--lio', required=True)
    ap.add_argument('--citibus', required=True)
    ap.add_argument('--rtca', required=True)
    ap.add_argument('--gares', required=True)
    ap.add_argument('--covoiturage', required=True)
    ap.add_argument('--sortie', default=os.path.join(RACINE, 'data', 'transports', 'transports-aude.json'))
    a = ap.parse_args()

    communes = charger_communes()
    arrets, lignes = {}, {}
    bilan = {}
    bilan['lio'] = traiter_reseau('lio', a.lio, communes, True, arrets, lignes)
    bilan['citibus'] = traiter_reseau('citibus', a.citibus, communes, False, arrets, lignes)
    bilan['rtca'] = traiter_reseau('rtca', a.rtca, communes, False, arrets, lignes)

    g = json.load(open(a.gares, encoding='utf-8'))
    gares = []
    for r in g.get('results', g):
        if not str(r.get('codeinsee', '')).startswith('11'):
            continue
        p = r['position_geographique']
        gares.append({'nom': r['nom'], 'lat': round(p['lat'], 5), 'lng': round(p['lon'], 5), 'commune': r['codeinsee']})
    gares.sort(key=lambda x: x['nom'])

    c = json.load(open(a.covoiturage, encoding='utf-8'))
    aires = []
    for f in (c['features'] if isinstance(c, dict) else c):
        p = f.get('properties', f)
        if not str(p.get('insee', '')).startswith('11') or (p.get('statut') and p['statut'] != 'En service'):
            continue
        lat = p.get('ylat') or (p.get('geo_point_2d') or {}).get('lat')
        lng = p.get('xlong') or (p.get('geo_point_2d') or {}).get('lon')
        aires.append({
            'nom': p.get('nom_lieu') or 'Aire de covoiturage', 'lat': round(float(lat), 5), 'lng': round(float(lng), 5),
            'commune': p.get('insee'), 'places': p.get('nbre_pl') or p.get('nb_pl_cov'),
            'ligne_lio': ' '.join(x for x in [str(p.get('num_lio') or '').strip(), (p.get('nom_lio') or '').strip()] if x and x != 'None'),
            'gratuit': p.get('gratuit') == 'true', 'horaires': p.get('horaires') or ''
        })
    aires.sort(key=lambda x: x['nom'])

    sortie = {
        'genere': date.today().isoformat(),
        'sources': [
            {'nom': 'liO, cars régionaux (Région Occitanie)', 'licence': 'ODbL', 'lien': 'https://transport.data.gouv.fr/datasets/reseau-lio-occitanie'},
            {'nom': 'Citibus, Grand Narbonne', 'licence': 'Licence Ouverte 2.0', 'lien': 'https://transport.data.gouv.fr/datasets/offre-de-transport-communaute-dagglomeration-le-grand-narbonne'},
            {'nom': 'RTCA, Carcassonne Agglo', 'licence': 'Licence Ouverte 2.0', 'lien': 'https://transport.data.gouv.fr/datasets/reseau-rtca'},
            {'nom': 'Gares de voyageurs (SNCF)', 'licence': 'ODbL', 'lien': 'https://ressources.data.sncf.com/explore/dataset/gares-de-voyageurs/'},
            {'nom': 'Aires de covoiturage (Région Occitanie, Département de l\'Aude)', 'licence': 'Licence Ouverte 2.0', 'lien': 'https://data.laregion.fr/explore/dataset/infrastructures-de-covoiturage-en-occitanie-v2/'}
        ],
        'reseaux': {
            'lio': {'nom': 'liO (cars régionaux)', 'site': 'https://www.lio-occitanie.fr/'},
            'citibus': {'nom': 'Citibus (Grand Narbonne)', 'site': 'https://www.citibus.fr/'},
            'rtca': {'nom': 'RTCA (Carcassonne Agglo)', 'site': next((l['site'] for l in lignes.values() if l['r'] == 'rtca' and l['site']), '')}
        },
        'arrets': arrets, 'lignes': lignes, 'gares': gares, 'covoiturage': aires
    }
    os.makedirs(os.path.dirname(a.sortie), exist_ok=True)
    with open(a.sortie, 'w', encoding='utf-8') as f:
        json.dump(sortie, f, ensure_ascii=False, separators=(',', ':'))
    print(f"{a.sortie} : {os.path.getsize(a.sortie) // 1024} Ko")
    for k, (nl, na) in bilan.items():
        print(f"  {k} : {nl} lignes, {na} arrêts dans l'Aude")
    print(f"  gares : {len(gares)} ; aires de covoiturage : {len(aires)}")


if __name__ == '__main__':
    sys.exit(main())
