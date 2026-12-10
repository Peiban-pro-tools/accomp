#!/usr/bin/env python3
"""Génère data/rome/appellations.json : appellations du ROME 4.0 (France Travail) pour le champ « Métier » du thème Emploi.

Source (Licence Ouverte) : France Travail, ROME 4.0, fichier « RefRomeXml.zip » (fiches emploi-métier),
https://www.francetravail.org/opendata/repertoire-operationnel-des-meti.html
Fichier lu : unix_fiche_emploi_metier_v*_iso8859-15.xml (après dézippage).

Format de sortie, compact : { "source": …, "version": …, "appellations": [[code_ogr, code_rome, libellé], …] }.

Usage :
  python3 scripts/gen_appellations.py unix_fiche_emploi_metier_v462_iso8859-15.xml > data/rome/appellations.json
"""
import json
import re
import sys
import xml.etree.ElementTree as ET
from datetime import date

FICHIER = sys.argv[1]
version = re.search(r'_v(\d+)_', FICHIER)

racine = ET.parse(FICHIER).getroot()  # l'encodage (ISO-8859-15) est déclaré dans le fichier
lignes, vus = [], set()
for fiche in racine:
    code = fiche.findtext('rome/code_rome').strip()
    assert re.fullmatch(r'[A-N]\d{4}', code), code
    # L'intitulé de la fiche compte comme une appellation (« Maçon / Maçonne ») : certaines fiches n'en ont pas d'autre.
    entrees = [fiche.find('rome')] + list(fiche.find('appellations'))
    libelles = set()
    for a in entrees:
        ogr = a.findtext('code_ogr').strip()
        libelle = re.sub(r'\s+', ' ', a.findtext('libelle') or a.findtext('intitule')).strip()
        if ogr in vus or libelle.lower() in libelles:
            continue
        vus.add(ogr)
        libelles.add(libelle.lower())
        lignes.append([int(ogr), code, libelle])

assert len({l[1] for l in lignes}) == 1923, len({l[1] for l in lignes})
assert len(lignes) > 10000, len(lignes)
lignes.sort(key=lambda l: (l[1], l[2]))

json.dump({
    'source': 'ROME 4.0, France Travail (Licence Ouverte), fiches emploi-métier',
    'version': f"v{version.group(1)}" if version else '',
    'genere_le': date.today().isoformat(),
    'appellations': lignes,
}, sys.stdout, ensure_ascii=False, separators=(',', ':'))
