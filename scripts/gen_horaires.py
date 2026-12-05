"""accomp : horaires théoriques des cars, bus et trains (module utilisé par gen_transports.py).

Produit dans data/horaires/ :
  index.json             validité de chaque réseau, vacances scolaires (zone C, académie de Montpellier),
                         mentions de chaque ligne (pas de service le dimanche, période scolaire seulement…)
  <réseau>/<ligne>.json  toutes les courses de la ligne, chargé seulement quand on clique sur un arrêt ou une ligne

Format d'un fichier de ligne :
  {"a": [identifiants d'arrêts (mêmes que transports-aude.json)],
   "d": [destinations],
   "j": [jours de circulation de chaque calendrier : bits en base64, bit n = jour « base + n »],
   "jf": [mentions de chaque calendrier : 1 = période scolaire seulement, 2 = vacances scolaires seulement],
   "s": [[course, …] pour le sens 0, … pour le sens 1]}
  course = [calendrier, destination, mode, [arrêt, minutes, arrêt, minutes, …], numéro de train (trains seulement)]
  minutes depuis minuit du jour de service (peut dépasser 1440) ; arrêt négatif (-i-1) = descente seulement.
  mode (trains) : 0 train TER, 1 car TER, 2 Intercités, 3 car Intercités sur réservation ; 0 pour les cars et bus.
"""
import base64
import csv
import json
import math
import os
import re
from collections import defaultdict
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

UN_JOUR = timedelta(days=1)


def lire(dossier, nom):
    chemin = os.path.join(dossier, nom)
    if not os.path.exists(chemin):
        return []
    with open(chemin, encoding='utf-8-sig', newline='') as f:
        return list(csv.DictReader(f))


def jour(s):
    return date(int(s[:4]), int(s[4:6]), int(s[6:8]))


def minutes(h):
    if not h:
        return None
    p = h.strip().split(':')
    return int(p[0]) * 60 + int(p[1])


# ---------------------------------------------------------------- Jours fériés et vacances scolaires

def paques(a):
    g = a % 19
    c = a // 100
    h = (c - c // 4 - (8 * c + 13) // 25 + 19 * g + 15) % 30
    i = h - (h // 28) * (1 - (h // 28) * (29 // (h + 1)) * ((21 - g) // 11))
    j = (a + a // 4 + i + 2 - c + c // 4) % 7
    m = 3 + (i - j + 40) // 44
    return date(a, m, i - j + 28 - 31 * (m // 4))


def feries(annee):
    p = paques(annee)
    return {date(annee, 1, 1), p + UN_JOUR, date(annee, 5, 1), date(annee, 5, 8), p + 39 * UN_JOUR, p + 50 * UN_JOUR,
            date(annee, 7, 14), date(annee, 8, 15), date(annee, 11, 1), date(annee, 11, 11), date(annee, 12, 25)}


def lire_vacances(chemin):
    """Périodes [début, fin] (dates incluses) des vacances des élèves, académie de Montpellier (zone C)."""
    paris = ZoneInfo('Europe/Paris')
    donnees = json.load(open(chemin, encoding='utf-8'))
    periodes = set()
    for r in donnees.get('results', donnees):
        if r.get('population') not in ('-', 'Élèves', None):
            continue
        d = datetime.fromisoformat(r['start_date']).astimezone(paris).date()
        f = datetime.fromisoformat(r['end_date']).astimezone(paris).date()
        # La fin est le jour de la reprise (minuit) ; un « pont » a la même date de début et de fin.
        periodes.add((d, max(d, f - UN_JOUR)))
    return sorted(periodes)


# ---------------------------------------------------------------- Calendriers

def calendriers(dossier):
    """service_id -> ensemble des dates de circulation (calendar.txt + calendar_dates.txt)."""
    jours = defaultdict(set)
    noms = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
    for c in lire(dossier, 'calendar.txt'):
        d, f = jour(c['start_date']), jour(c['end_date'])
        actifs = [c[n] == '1' for n in noms]
        while d <= f:
            if actifs[d.weekday()]:
                jours[c['service_id']].add(d)
            d += UN_JOUR
    for c in lire(dossier, 'calendar_dates.txt'):
        d = jour(c['date'])
        if c['exception_type'] == '1':
            jours[c['service_id']].add(d)
        else:
            jours[c['service_id']].discard(d)
    return jours


class Fenetre:
    """Jours couverts par les fichiers d'horaires : de la date de génération à la fin de validité (400 jours au plus)."""

    def __init__(self, base, fin, vacances, debut_flux=None, detecter=True):
        self.detecter = detecter
        self.base = base
        self.fin = min(fin, base + 400 * UN_JOUR)
        self.flux = (debut_flux or base, fin)
        self.n = (self.fin - self.base).days + 1
        # Pour repérer les services « période scolaire seulement », on ne garde que les vraies vacances
        # (une semaine ou plus) : certains cars scolaires roulent le jour du pont de l'Ascension.
        self.vac = set()
        for d, f in vacances:
            if (f - d).days < 6:
                continue
            while d <= f:
                self.vac.add(d)
                d += UN_JOUR
        self.feries = set()
        for a in range(self.flux[0].year, fin.year + 1):
            self.feries |= feries(a)

    def bits(self, dates):
        b = bytearray(math.ceil(self.n / 8))
        for d in dates:
            i = (d - self.base).days
            if 0 <= i < self.n:
                b[i >> 3] |= 1 << (i & 7)
        return base64.b64encode(bytes(b)).decode()

    def mention(self, dates):
        """1 = période scolaire seulement ; 2 = vacances scolaires seulement ; 0 sinon.

        On regarde les jours de semaine (hors fériés) de toute la période du calendrier, élargie de 3 semaines de
        chaque côté sans sortir du fichier : un calendrier qui s'arrête la veille des vacances et ne reprend pas
        pendant les vacances circule « en période scolaire seulement »."""
        if not dates or not self.detecter:
            return 0
        d0 = max(min(dates) - 21 * UN_JOUR, self.flux[0])
        d1 = min(max(dates) + 21 * UN_JOUR, self.flux[1])
        dans = dates
        vac_sem, ecole_sem = [], []
        d = d0
        while d <= d1:
            if d.weekday() < 5 and d not in self.feries:
                (vac_sem if d in self.vac else ecole_sem).append(d)
            d += UN_JOUR
        roule = set(dans)
        en_vac = sum(1 for x in vac_sem if x in roule)
        en_ecole = sum(1 for x in ecole_sem if x in roule)
        if len(vac_sem) >= 3 and en_vac == 0 and en_ecole >= 5:
            return 1
        if len(ecole_sem) >= 3 and en_ecole == 0 and en_vac >= 3:
            return 2
        return 0


def nom_fichier(lid):
    reseau, _, rid = lid.partition(':')
    return f"{reseau}/{re.sub(r'[^A-Za-z0-9_-]+', '_', rid).strip('_') or 'ligne'}.json"


# ---------------------------------------------------------------- Écriture

def ecrire_ligne(dossier_sortie, lid, arrets_ordre, courses_par_sens, calendrier, fenetre, nb_sens):
    """courses_par_sens : {sens: [(service_id, destination, mode, [(arret, minutes, descente_seule)], numero)]}"""
    a_idx, d_idx, j_idx = {}, {}, {}
    a, d, j, jf = [], [], [], []

    def idx(table, liste, cle):
        if cle not in table:
            table[cle] = len(liste)
            liste.append(cle)
        return table[cle]

    for aid in arrets_ordre:
        idx(a_idx, a, aid)
    sens = [[] for _ in range(nb_sens)]
    total = 0
    for si, courses in courses_par_sens.items():
        for svc, dest, mode, passages, numero in courses:
            dates = calendrier.get(svc, set())
            if not any(fenetre.base - UN_JOUR <= x <= fenetre.fin for x in dates):
                continue
            if svc not in j_idx:
                j_idx[svc] = len(j)
                j.append(fenetre.bits(dates))
                jf.append(fenetre.mention(dates))
            p = []
            for aid, t, descente in passages:
                i = idx(a_idx, a, aid)
                p += [-i - 1 if descente else i, t]
            c = [j_idx[svc], idx(d_idx, d, dest), mode, p]
            if numero:
                c.append(numero)
            sens[si].append(c)
            total += 1
    for s in sens:
        s.sort(key=lambda c: (c[3][1], c[1]))
    chemin = os.path.join(dossier_sortie, nom_fichier(lid))
    os.makedirs(os.path.dirname(chemin), exist_ok=True)
    with open(chemin, 'w', encoding='utf-8') as f:
        json.dump({'a': a, 'd': d, 'j': j, 'jf': jf, 's': sens}, f, ensure_ascii=False, separators=(',', ':'))

    # Mentions de la ligne (pour l'index) : sur toute la période couverte.
    jours_ligne = set()
    for svc in j_idx:
        jours_ligne |= {x for x in calendrier[svc] if fenetre.base <= x <= fenetre.fin}
    mentions = []
    if total:
        if not any(x.weekday() == 6 and x not in fenetre.feries for x in jours_ligne):
            mentions.append('dimanche')
        if not any(x.weekday() == 5 for x in jours_ligne):
            mentions.append('samedi')
        drapeaux = [jf[c[0]] for s in sens for c in s]
        if drapeaux and all(x == 1 for x in drapeaux):
            mentions.append('scolaire')
        elif any(x == 1 for x in drapeaux):
            mentions.append('scolaire-partiel')
        if drapeaux and all(x == 2 for x in drapeaux):
            mentions.append('vacances')
    return {'f': nom_fichier(lid), 'n': total, 'm': mentions}
