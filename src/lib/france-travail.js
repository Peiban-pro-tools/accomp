// France Travail (lot FT2) : La Bonne Boîte, par la fonction serveur « france-travail » (supabase/functions/france-travail).
// Le site n'a aucun secret : la fonction reçoit le jeton de session de l'utilisatrice et garde les réponses 7 jours.
// Tests réels du 9 décembre 2026 : 100 résultats par page au plus, résultats NON triés par score (on trie ici),
// « location » = { lat, lon } ; « potentiel » (par SIRET) donne un score sans métier : probablement tous métiers
// confondus [À VÉRIFIER], alors que la recherche par code ROME donne le score pour ce métier.
import { supabase } from './db.js';
import { centreCommune } from './apercu.js';
import { dansZone } from './trajet.js';
import { chargerTransports } from './transports.js';

const PAGE = 100;
const PAGES_MAX = 5; // 500 établissements au plus par code ROME
const ROMES_MAX = 8;
const PAUSE_MS = 550; // La Bonne Boîte : 2 appels par seconde au plus (seulement si la réponse ne vient pas du cache)
export const RAYONS = [10, 20, 30];
export const RAYON_DEFAUT = 20;
export const RAYON_ARRET_M = 500;

const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

// Appel de la fonction serveur. Renvoie { resultat, source } ou lève une erreur au message lisible.
export async function appelerFranceTravail(corps) {
  if (!supabase) throw new Error('Connexion à la base non configurée.');
  const { data, error } = await supabase.functions.invoke('france-travail', { body: corps });
  if (error) {
    let message = error.message;
    try {
      const d = await error.context?.json?.();
      if (d?.erreur) message = d.erreur;
    } catch { /* réponse sans corps JSON */ }
    throw new Error(message || 'France Travail ne répond pas.');
  }
  if (!data?.ok) throw new Error(data?.erreur || 'Réponse inattendue de la fonction France Travail.');
  return { resultat: data.resultat || {}, source: data.source, donneesDu: data.donnees_du };
}

// Niveau en mots (le chiffre reste en infobulle).
export const niveau = (item) => (item?.is_high_potential
  ? { cle: 'fort', libelle: "Fort potentiel d'embauche", court: 'Fort potentiel' }
  : { cle: 'oui', libelle: 'Peut recruter', court: 'Peut recruter' });
export const scoreTexte = (item) => (item?.hiring_potential != null ? `Score La Bonne Boîte : ${Math.round(item.hiring_potential)} sur 100` : '');

// Distance à vol d'oiseau, en km.
export function distanceKm(a, b) {
  const r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r;
  const dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

// Commune de l'Aude dont le centre est le plus proche d'un point.
function communeLaPlusProche(ref, point) {
  let meilleure = null;
  for (const c of ref.communes) {
    const centre = centreCommune(c.code_insee);
    if (!centre) continue;
    const d = distanceKm(point, centre);
    if (!meilleure || d < meilleure.d) meilleure = { code: c.code_insee, nom: c.nom, centre, d };
  }
  return meilleure;
}

const plafond = (km) => Math.min(199, Math.max(1, Math.ceil(km)));

// ---------------------------------------------------------------- Zones de recherche
// Chaque zone : { cle, citycode, distance, libelle, garder(item) → bool, proche(item) → bool }.

export function zoneCommune(ref, code, rayon = RAYON_DEFAUT) {
  const nom = ref.communes.find((c) => c.code_insee === code)?.nom || code;
  return { cle: `c:${code}:${rayon}`, type: 'commune', citycode: code, distance: rayon, libelle: `à ${rayon} km autour de ${nom}`, garder: () => true, proche: () => false };
}

// Bassin : interrogé depuis la commune la plus proche du centre du bassin, avec un rayon qui couvre toutes ses communes ;
// on ne garde ensuite que les établissements des communes du bassin.
export function zoneBassin(ref, bassin) {
  const z = zoneDeCommunes(ref.communes.filter((c) => c.bassin_code === bassin.code));
  return z && { ...z, cle: `b:${bassin.code}`, type: 'bassin', libelle: `bassin ${bassin.nom_affiche}` };
}

// Zone qui couvre une liste de communes : départ depuis la commune la plus proche de leur centre, rayon qui les couvre,
// établissements de ces communes seulement.
function zoneDeCommunes(communes) {
  const centres = communes.map((c) => centreCommune(c.code_insee)).filter(Boolean);
  if (!centres.length) return null;
  const milieu = { lat: centres.reduce((a, c) => a + c.lat, 0) / centres.length, lng: centres.reduce((a, c) => a + c.lng, 0) / centres.length };
  let depart = null;
  for (const c of communes) {
    const centre = centreCommune(c.code_insee);
    if (!centre) continue;
    const d = distanceKm(milieu, centre);
    if (!depart || d < depart.d) depart = { code: c.code_insee, centre, d };
  }
  const rayon = plafond(Math.max(...centres.map((c) => distanceKm(depart.centre, c))) + 3);
  const codes = new Set(communes.map((c) => c.code_insee));
  return { citycode: depart.code, distance: rayon, garder: (i) => codes.has(i.citycode), proche: () => false };
}

// Temps de trajet : interrogé depuis la commune la plus proche du point de départ, rayon qui couvre la zone ;
// on ne garde que les établissements dans la zone (« proche » : dans la bande « moins de la moitié du temps »).
export function zoneTrajet(ref, zone, libelleTrajet) {
  const depart = communeLaPlusProche(ref, zone.point);
  if (!depart) return null;
  const anneaux = zone.exterieure.type === 'Polygon' ? zone.exterieure.coordinates : zone.exterieure.coordinates.flat();
  let loin = 0;
  for (const anneau of anneaux) for (const [lng, lat] of anneau) loin = Math.max(loin, distanceKm(depart.centre, { lat, lng }));
  const pos = (i) => (i.location ? { lng: Number(i.location.lon), lat: Number(i.location.lat) } : null);
  return {
    cle: `t:${zone.point.lat},${zone.point.lng}:${zone.mode}:${zone.minutes}:${zone.sens}`,
    type: 'trajet', citycode: depart.code, distance: plafond(loin + 2), libelle: libelleTrajet, zoneObjet: zone,
    garder: (i) => { const p = pos(i); return Boolean(p) && dansZone(zone.exterieure, p.lng, p.lat); },
    proche: (i) => { const p = pos(i); return Boolean(p && zone.interieure) && dansZone(zone.interieure, p.lng, p.lat); }
  };
}

// ---------------------------------------------------------------- La Bonne Boîte

// Établissements qui peuvent recruter pour ces codes ROME dans la zone : toutes les pages, sans doublon
// (un établissement repéré pour plusieurs codes garde son meilleur score), triés du plus fort au plus faible potentiel.
export async function entreprisesQuiRecrutent(romes, zone, { surAvancement = () => {} } = {}) {
  const codes = romes.slice(0, ROMES_MAX);
  const parSiret = new Map();
  let tronque = romes.length > ROMES_MAX;
  let depuisCache = true;
  let donneesDu = null;
  const appel = async (corps) => {
    const r = await appelerFranceTravail(corps);
    if (r.source !== 'cache') { depuisCache = false; await attendre(PAUSE_MS); }
    if (r.donneesDu && (!donneesDu || r.donneesDu < donneesDu)) donneesDu = r.donneesDu;
    return r.resultat;
  };
  for (const [n, rome] of codes.entries()) {
    surAvancement(n + 1, codes.length);
    let page = 1;
    let total = 0;
    do {
      const res = await appel({ action: 'recherche', rome, citycode: zone.citycode, distance: zone.distance, page, page_size: PAGE });
      total = Number(res.hits) || 0;
      for (const item of res.items || []) {
        if (!item?.siret) continue;
        const avant = parSiret.get(item.siret);
        const romesItem = new Set([...(avant?.romes || []), rome]);
        const fort = Boolean(item.is_high_potential || avant?.is_high_potential);
        const garde = !avant || (item.hiring_potential || 0) > (avant.hiring_potential || 0) ? { ...item } : avant;
        parSiret.set(item.siret, { ...garde, romes: romesItem, is_high_potential: fort });
      }
      page += 1;
    } while ((page - 1) * PAGE < total && page <= PAGES_MAX);
    if (total > PAGES_MAX * PAGE) tronque = true;
  }
  const items = [...parSiret.values()]
    .filter((i) => zone.garder(i))
    .map((i) => ({ ...i, proche: zone.proche(i) }))
    .sort((a, b) => Number(b.is_high_potential) - Number(a.is_high_potential) || (b.hiring_potential || 0) - (a.hiring_potential || 0));
  return { items, tronque, depuisCache, donneesDu, romes: codes };
}

// Potentiel d'un établissement par son SIRET (tous métiers, [À VÉRIFIER]) : l'objet de La Bonne Boîte, ou null.
const potentiels = new Map();
export function potentielEtablissement(siret) {
  if (!potentiels.has(siret)) {
    const p = appelerFranceTravail({ action: 'potentiel', siret: [siret] })
      .then((r) => (r.resultat.items || []).find((i) => i.siret === siret) || null);
    p.catch(() => potentiels.delete(siret)); // une erreur n'est pas gardée : nouvel essai à la prochaine ouverture
    potentiels.set(siret, p);
  }
  return potentiels.get(siret);
}

// ---------------------------------------------------------------- Arrêt le plus proche

const RESEAUX = { lio: 'car liO', citibus: 'bus Citibus', rtca: 'bus RTCA', train: 'gare' };
let arrets = null;
async function listeArrets() {
  if (!arrets) {
    arrets = chargerTransports().then((d) => Object.values(d.arrets).map((a) => ({ nom: a.nom, lat: Number(a.lat), lng: Number(a.lng), type: RESEAUX[a.r] || 'arrêt' })));
    arrets.catch(() => { arrets = null; });
  }
  return arrets;
}

// Arrêt de car, de bus ou gare à moins de 500 m (à vol d'oiseau) : { nom, type, m } ou null.
export async function arretProche(point) {
  if (!point || point.lat == null || point.lng == null) return null;
  const liste = await listeArrets();
  let meilleur = null;
  for (const a of liste) {
    if (Math.abs(a.lat - point.lat) > 0.006 || Math.abs(a.lng - point.lng) > 0.009) continue; // environ 650 m
    const m = distanceKm(point, a) * 1000;
    if (m <= RAYON_ARRET_M && (!meilleur || m < meilleur.m)) meilleur = { nom: a.nom, type: a.type, m: Math.round(m / 10) * 10 };
  }
  return meilleur;
}

// ---------------------------------------------------------------- Apprentissage des activités (lot FT4)
// Pour chaque code ROME, La Bonne Boîte est interrogée sur toute l'Aude (depuis la commune la plus proche du centre,
// rayon qui couvre le département) ; la fonction serveur note l'activité (NAF) de chaque établissement repéré
// (script 14e). Trois pages au plus par code : assez pour connaître les activités, sans user le quota.
const PAGES_APPRENTISSAGE = 3;

export function zoneAude(ref) {
  const z = zoneDeCommunes(ref.communes);
  return z && { ...z, cle: 'aude', type: 'aude', libelle: "dans toute l'Aude" };
}

// romes : codes à apprendre ; surAvancement(n, total, code) ; arreter() → vrai pour s'interrompre (reprise possible :
// les réponses déjà lues restent 7 jours dans le cache et ne coûtent plus d'appel à France Travail).
export async function apprendreActivites(ref, romes, { surAvancement = () => {}, arreter = () => false } = {}) {
  const zone = zoneAude(ref);
  if (!zone) throw new Error('Communes de l\'Aude introuvables.');
  let appels = 0;
  let etablissements = 0;
  const erreurs = [];
  for (const [n, rome] of romes.entries()) {
    if (arreter()) return { fini: false, faits: n, appels, etablissements, erreurs };
    surAvancement(n + 1, romes.length, rome);
    let page = 1;
    let total = 0;
    try {
      do {
        const r = await appelerFranceTravail({ action: 'recherche', rome, citycode: zone.citycode, distance: zone.distance, page, page_size: PAGE });
        if (r.source !== 'cache') { appels += 1; await attendre(PAUSE_MS); }
        total = Number(r.resultat?.hits) || 0;
        etablissements += (r.resultat?.items || []).length;
        page += 1;
      } while ((page - 1) * PAGE < total && page <= PAGES_APPRENTISSAGE && !arreter());
    } catch (e) {
      erreurs.push(`${rome} : ${e.message}`);
      if (/quota/i.test(e.message)) await attendre(5000);
      if (erreurs.length >= 10) return { fini: false, faits: n, appels, etablissements, erreurs, arretErreurs: true };
    }
  }
  return { fini: true, faits: romes.length, appels, etablissements, erreurs };
}
