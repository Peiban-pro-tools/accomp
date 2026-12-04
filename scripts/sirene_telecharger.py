#!/usr/bin/env python3
"""Télécharge depuis l'API Sirene (INSEE) les établissements de l'Aude utiles à accomp.

La clé n'est jamais dans le dépôt : elle est lue dans la variable INSEE_API_KEY,
ou à défaut dans le fichier indiqué par INSEE_API_KEY_FILE (par défaut ~/secrets/insee_key).

Usage :
  python3 scripts/sirene_telecharger.py DOSSIER_SORTIE [effectif employeurs interim auto-ecoles]
Produit dans DOSSIER_SORTIE (hors dépôt : les noms d'entrepreneurs individuels sont des données personnelles) :
  effectif.jsonl     établissements actifs de l'Aude avec un effectif connu (tranche différente de NN et 00)
  employeurs.jsonl   établissements de l'Aude marqués employeurs (au moins une période active et employeur)
  interim.jsonl      NAF 78.20Z (travail temporaire), actifs
  auto-ecoles.jsonl  NAF 85.53Z (enseignement de la conduite), actifs
  meta.json          date, requêtes, totaux annoncés par l'API

API : https://api.insee.fr/api-sirene/3.11/siret (en-tête X-INSEE-Api-Key-Integration).
Limite de l'API : 30 requêtes par minute ; on attend 2,5 s entre deux requêtes.
"""
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone

API = 'https://api.insee.fr/api-sirene/3.11/siret'
PAUSE = 2.5

REQUETES = {
    # Effectif connu d'au moins 1 salarié, que l'établissement soit marqué employeur ou non (lot 1)
    'effectif': 'codeCommuneEtablissement:11* AND periode(etatAdministratifEtablissement:A)'
                ' AND -trancheEffectifsEtablissement:NN AND -trancheEffectifsEtablissement:00',
    # Marqués employeurs (le lot 2 = ceux dont l'effectif n'est pas connu)
    'employeurs': 'codeCommuneEtablissement:11* AND periode(etatAdministratifEtablissement:A AND caractereEmployeurEtablissement:O)',
    'interim': 'codeCommuneEtablissement:11* AND periode(etatAdministratifEtablissement:A AND activitePrincipaleEtablissement:78.20Z)',
    'auto-ecoles': 'codeCommuneEtablissement:11* AND periode(etatAdministratifEtablissement:A AND activitePrincipaleEtablissement:85.53Z)',
}


def cle():
    k = os.environ.get('INSEE_API_KEY')
    if k:
        return k.strip()
    chemin = os.path.expanduser(os.environ.get('INSEE_API_KEY_FILE', '~/secrets/insee_key'))
    with open(chemin, encoding='utf-8') as f:
        return f.read().strip()


def appel(params, k, essais=5):
    url = API + '?' + urllib.parse.urlencode(params)
    for i in range(essais):
        req = urllib.request.Request(url, headers={'X-INSEE-Api-Key-Integration': k, 'Accept': 'application/json'})
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code == 404:  # aucun résultat
                return {'header': {'total': 0}, 'etablissements': []}
            if e.code in (429, 500, 502, 503, 504) and i < essais - 1:
                time.sleep(20 * (i + 1))
                continue
            raise
        except urllib.error.URLError:
            if i < essais - 1:
                time.sleep(20 * (i + 1))
                continue
            raise


def telecharger(nom, q, sortie, k):
    total, n, curseur = None, 0, '*'
    with open(os.path.join(sortie, f'{nom}.jsonl'), 'w', encoding='utf-8') as f:
        while True:
            d = appel({'q': q, 'nombre': 1000, 'curseur': curseur, 'tri': 'siret'}, k)
            h = d['header']
            total = h.get('total', 0) if total is None else total
            for e in d.get('etablissements', []):
                f.write(json.dumps(e, ensure_ascii=False) + '\n')
                n += 1
            suivant = h.get('curseurSuivant')
            print(f'  {nom} : {n} / {total}', flush=True)
            if not suivant or suivant == curseur or not d.get('etablissements'):
                break
            curseur = suivant
            time.sleep(PAUSE)
    return total, n


def main():
    sortie = sys.argv[1]
    choix = sys.argv[2:] or list(REQUETES)
    os.makedirs(sortie, exist_ok=True)
    k = cle()
    chemin_meta = os.path.join(sortie, 'meta.json')
    meta = {'api': API, 'requetes': {}}
    if os.path.exists(chemin_meta):
        with open(chemin_meta, encoding='utf-8') as f:
            meta = json.load(f)
    for nom in choix:
        q = REQUETES[nom]
        total, n = telecharger(nom, q, sortie, k)
        meta['requetes'][nom] = {'q': q, 'total_annonce': total, 'recus': n,
                                 'date': datetime.now(timezone.utc).isoformat(timespec='seconds')}
        assert n == total, f'{nom} : {n} reçus pour {total} annoncés'
        time.sleep(PAUSE)
    with open(os.path.join(sortie, 'meta.json'), 'w', encoding='utf-8') as f:
        json.dump(meta, f, ensure_ascii=False, indent=2)
    print(json.dumps(meta, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
