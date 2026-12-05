#!/usr/bin/env python3
"""accomp : télécharge les données des transports (une fois par semaine, par la tâche GitHub « Mettre à jour les transports »).

Usage :
  python3 scripts/telecharger_transports.py DOSSIER [--garder rtca=DOSSIER_RTCA_DEJA_DEZIPPE ...]

Produit dans DOSSIER :
  lio/, citibus/, rtca/, sncf/   fichiers GTFS dézippés
  gares.json                     gares de voyageurs de l'Aude (SNCF)
  covoiturage.geojson            aires de covoiturage de l'Aude (Région Occitanie)
  vacances.json                  vacances scolaires de l'académie de Montpellier (zone C), Éducation nationale

L'adresse de chaque fichier GTFS est lue à chaque fois dans l'API de transport.data.gouv.fr (point d'accès
national) : quand un réseau publie un nouveau fichier, il est pris automatiquement.
"""
import argparse
import io
import json
import os
import sys
import urllib.request
import zipfile

API_PAN = 'https://transport.data.gouv.fr/api/datasets'
JEUX = {
    'lio': 'reseau-lio-occitanie',
    'citibus': 'offre-de-transport-communaute-dagglomeration-le-grand-narbonne',
    'rtca': 'reseau-rtca',
    'sncf': 'horaires-sncf',
}
GARES = ('https://ressources.data.sncf.com/api/explore/v2.1/catalog/datasets/gares-de-voyageurs/records'
         '?where=startswith(codeinsee,%2211%22)&limit=100')
COVOITURAGE = ('https://data.laregion.fr/api/explore/v2.1/catalog/datasets/infrastructures-de-covoiturage-en-occitanie-v2/'
               'exports/geojson?where=startswith(insee,%2211%22)')
VACANCES = ('https://data.education.gouv.fr/api/explore/v2.1/catalog/datasets/fr-en-calendrier-scolaire/records'
            '?where=location%3D%22Montpellier%22&limit=100&select=description,start_date,end_date,annee_scolaire,population')


def lire_url(url, essais=3):
    derniere = None
    for _ in range(essais):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'accomp (outil personnel, mise a jour hebdomadaire)'})
            with urllib.request.urlopen(req, timeout=180) as r:
                return r.read()
        except Exception as e:  # noqa: BLE001 - on réessaie puis on remonte l'erreur
            derniere = e
    raise RuntimeError(f'{url} : {derniere}')


def adresses_gtfs():
    jeux = json.loads(lire_url(API_PAN))
    trouve = {}
    for d in jeux:
        for code, slug in JEUX.items():
            if d.get('slug') != slug:
                continue
            gtfs = [r for r in d.get('resources', []) if r.get('format') == 'GTFS' and r.get('is_available', True)]
            # Ressource la plus récente (fin de validité la plus tardive).
            gtfs.sort(key=lambda r: ((r.get('metadata') or {}).get('end_date') or ''), reverse=True)
            if gtfs:
                r = gtfs[0]
                trouve[code] = {'urls': [u for u in (r.get('url'), r.get('original_url')) if u],
                                'fin': (r.get('metadata') or {}).get('end_date'), 'licence': d.get('licence')}
    return trouve


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('dossier')
    ap.add_argument('--garder', action='append', default=[], help='reseau=DOSSIER : ne pas télécharger ce réseau, utiliser ce dossier')
    a = ap.parse_args()
    os.makedirs(a.dossier, exist_ok=True)
    garder = dict(g.split('=', 1) for g in a.garder)

    adresses = adresses_gtfs()
    bilan = {}
    for code in JEUX:
        cible = os.path.join(a.dossier, code)
        if code in garder:
            if os.path.abspath(garder[code]) != os.path.abspath(cible):
                os.symlink(os.path.abspath(garder[code]), cible)
            bilan[code] = 'fichier fourni'
            continue
        if code not in adresses:
            raise SystemExit(f'Pas de fichier GTFS trouvé pour {code} sur transport.data.gouv.fr')
        contenu, erreurs = None, []
        for url in adresses[code]['urls']:
            try:
                contenu = lire_url(url)
                break
            except RuntimeError as e:
                erreurs.append(str(e))
        if contenu is None:
            raise SystemExit(f'{code} : téléchargement impossible ({" ; ".join(erreurs)})')
        zipfile.ZipFile(io.BytesIO(contenu)).extractall(cible)
        bilan[code] = f"{len(contenu) // 1024} Ko, valable jusqu'au {adresses[code]['fin']}, licence {adresses[code]['licence']}"

    open(os.path.join(a.dossier, 'gares.json'), 'wb').write(lire_url(GARES))
    open(os.path.join(a.dossier, 'covoiturage.geojson'), 'wb').write(lire_url(COVOITURAGE))
    open(os.path.join(a.dossier, 'vacances.json'), 'wb').write(lire_url(VACANCES))
    for k, v in bilan.items():
        print(f'{k} : {v}')
    print('gares, covoiturage, vacances : téléchargés')


if __name__ == '__main__':
    sys.exit(main())
