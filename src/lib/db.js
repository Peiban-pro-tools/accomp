// Accès aux données (Supabase). Toutes les lectures demandent une session :
// le rôle anon n'a aucun droit sur les tables.
import { createClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_KEY, ANNEE_BMO, configComplete } from '../config.js';

export const supabase = configComplete()
  ? createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true } })
  : null;

export async function lireSession() {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session;
}

export function surChangementSession(cb) {
  if (!supabase) return;
  supabase.auth.onAuthStateChange((_evt, session) => cb(session));
}

export async function connexion(email, motDePasse) {
  if (!supabase) return { erreur: 'configuration' };
  const { error } = await supabase.auth.signInWithPassword({ email, password: motDePasse });
  return error ? { erreur: error.message } : {};
}

export async function deconnexion() {
  cache = null;
  if (supabase) await supabase.auth.signOut();
}

let cache = null;

function verifier(res, table) {
  if (res.error) throw new Error(`Lecture impossible (${table}) : ${res.error.message}`);
  return res.data;
}

// Données de référence, chargées une fois par session.
export async function chargerReference() {
  if (cache) return cache;
  const [bassins, communes, bmo, structures, sigles] = await Promise.all([
    supabase.from('bassins').select('code, nom, nom_affiche, couleur, niveau').eq('niveau', 'bassin').order('code'),
    supabase.from('communes').select('code_insee, nom, bassin_code').range(0, 999),
    supabase.from('bmo').select('bassin_code, metier_code, projets, projets_saisonniers, metiers(libelle)').eq('annee', ANNEE_BMO).range(0, 1999),
    supabase.from('structures').select(COLONNES_STRUCTURE).order('created_at', { ascending: false }).range(0, 4999),
    supabase.from('sigles').select('sigle, developpe, definition').order('sigle').range(0, 1999)
  ]);
  const toutes = verifier(structures, 'structures');
  cache = {
    bassins: verifier(bassins, 'bassins'),
    communes: verifier(communes, 'communes'),
    bmo: verifier(bmo, 'bmo'),
    // Fiches en service ; les fiches retirées (« n'existe plus ») sont gardées à part pour pouvoir les rétablir.
    structures: toutes.filter((s) => !s.fermee),
    retirees: toutes.filter((s) => s.fermee),
    sigles: verifier(sigles, 'sigles')
  };
  return cache;
}

const COLONNES_STRUCTURE = 'id, id_origine, nom, type_besoin, categorie, commune_insee, adresse, lat, lng, apporte, pour_qui, comment_orienter, telephone_accueil, email_accueil, site_web, horaires, origine, lien_origine, date_maj_origine, modifiee_main, fermee, fermee_le, fermee_motif, sans_accueil_physique, etiquettes, created_at, updated_at';

// Champs qu'on peut corriger depuis le site.
export const CHAMPS_MODIFIABLES = ['nom', 'type_besoin', 'categorie', 'commune_insee', 'adresse', 'lat', 'lng', 'apporte',
  'pour_qui', 'comment_orienter', 'telephone_accueil', 'email_accueil', 'site_web', 'horaires', 'sans_accueil_physique', 'etiquettes'];

function remplacerDansCache(fiche) {
  if (!cache) return;
  cache.structures = cache.structures.filter((s) => s.id !== fiche.id);
  cache.retirees = cache.retirees.filter((s) => s.id !== fiche.id);
  (fiche.fermee ? cache.retirees : cache.structures).unshift(fiche);
}

async function ecrire(id, champs) {
  const res = await supabase.from('structures').update(champs).eq('id', id).select(COLONNES_STRUCTURE).single();
  if (res.error) throw new Error(res.error.message);
  remplacerDansCache(res.data);
  return res.data;
}

// Correction d'une fiche : marquée « modifiée à la main » pour que les imports ne l'écrasent plus.
export function modifierStructure(id, champs) {
  const propres = Object.fromEntries(Object.entries(champs).filter(([k]) => CHAMPS_MODIFIABLES.includes(k)));
  return ecrire(id, { ...propres, modifiee_main: true });
}

// Suppression douce : la fiche n'existe plus, elle est masquée et les imports l'ignorent.
export function retirerStructure(id, motif) {
  return ecrire(id, { fermee: true, fermee_le: new Date().toISOString().slice(0, 10), fermee_motif: motif || null });
}

export function retablirStructure(id) {
  return ecrire(id, { fermee: false, fermee_le: null, fermee_motif: null });
}

// Position d'une adresse (service de géocodage de l'IGN, Géoplateforme). Renvoie null si rien de sûr.
export async function geocoder(adresse, codeInsee) {
  if (!adresse) return null;
  const url = new URL('https://data.geopf.fr/geocodage/search');
  url.searchParams.set('q', adresse);
  url.searchParams.set('limit', '1');
  if (codeInsee) url.searchParams.set('citycode', codeInsee);
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    const f = (await r.json()).features?.[0];
    if (!f || f.properties.score < 0.5) return null;
    const [lng, lat] = f.geometry.coordinates;
    return { lat: Math.round(lat * 1e5) / 1e5, lng: Math.round(lng * 1e5) / 1e5 };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- Prospection : entreprises (base Sirene)

let cacheNaf = null;
// Nomenclature NAF (sections, divisions, sous-classes), chargée une fois.
export async function chargerNaf() {
  if (cacheNaf) return cacheNaf;
  const res = await supabase.from('naf').select('code, niveau, libelle, parent').order('code').range(0, 1999);
  const lignes = verifier(res, 'naf');
  cacheNaf = {
    sections: lignes.filter((l) => l.niveau === 'section'),
    divisions: lignes.filter((l) => l.niveau === 'division'),
    libelle: new Map(lignes.map((l) => [l.code, l.libelle]))
  };
  return cacheNaf;
}

const COLONNES_ENTREPRISE = 'siret, siren, nom, raison_sociale, naf, division, section, tranche_effectif, annee_effectif, employeur, lot, commune_insee, adresse, lat, lng, siege, ess, date_creation, date_maj_sirene';
// Tranches d'effectif à partir de 10 et de 50 salariés (codes INSEE).
export const TRANCHES_10 = ['11', '12', '21', '22', '31', '32', '41', '42', '51', '52', '53'];
export const TRANCHES_50 = ['21', '22', '31', '32', '41', '42', '51', '52', '53'];
export const MAX_ENTREPRISES = 6000;

// Recherche d'entreprises. Le serveur renvoie 1 000 lignes au plus par appel : on lit par pages.
// filtres : { communes: [codes INSEE] | null, section, division, taille: '' | '10' | '50', inconnus: bool, texte }
export async function chercherEntreprises(f) {
  const requete = (debut) => {
    let q = supabase.from('entreprises').select(COLONNES_ENTREPRISE, debut === 0 ? { count: 'exact' } : undefined);
    if (f.communes) q = q.in('commune_insee', f.communes);
    if (f.divisions) q = q.in('division', f.divisions.length ? f.divisions : ['--']);
    if (f.division) q = q.eq('division', f.division);
    else if (f.section) q = q.eq('section', f.section);
    if (f.taille === '10') q = q.in('tranche_effectif', TRANCHES_10);
    else if (f.taille === '50') q = q.in('tranche_effectif', TRANCHES_50);
    else if (!f.inconnus) q = q.eq('lot', 1);
    if (f.texte) {
      const t = f.texte.replace(/[%_,()*]/g, ' ').trim();
      if (t) q = q.or(`nom.ilike.%${t}%,raison_sociale.ilike.%${t}%`);
    }
    return q.order('lot').order('tranche_effectif', { ascending: false, nullsFirst: false }).order('nom').range(debut, debut + 999);
  };
  const premiere = await requete(0);
  const lignes = [...verifier(premiere, 'entreprises')];
  const total = premiere.count ?? lignes.length;
  while (lignes.length < Math.min(total, MAX_ENTREPRISES)) {
    const page = verifier(await requete(lignes.length), 'entreprises');
    if (!page.length) break;
    lignes.push(...page);
  }
  return { lignes: lignes.slice(0, MAX_ENTREPRISES), total };
}

// Nombre d'entreprises chargées, par lot (pour l'accueil de la page).
export async function compterEntreprises() {
  const [l1, l2] = await Promise.all([1, 2].map((lot) => supabase.from('entreprises').select('siret', { count: 'exact', head: true }).eq('lot', lot)));
  if (l1.error) throw new Error(`Lecture impossible (entreprises) : ${l1.error.message}`);
  return { lot1: l1.count ?? 0, lot2: l2.count ?? 0 };
}

// ---------------------------------------------------------------- Métiers du BMO ↔ ROME ↔ secteurs (script 11)

async function toutLire(table, colonnes, ordre) {
  const lignes = [];
  for (let debut = 0; ; debut += 1000) {
    const page = verifier(await supabase.from(table).select(colonnes).order(ordre).range(debut, debut + 999), table);
    lignes.push(...page);
    if (page.length < 1000) return lignes;
  }
}

let cacheLiens = null;
// Fiches Sirene d'une liste de SIRET (La Bonne Boîte, lot FT2), par paquets de 200.
export async function entreprisesParSirets(sirets) {
  const liste = [...new Set(sirets)].filter((s) => /^\d{14}$/.test(s));
  const lignes = [];
  for (let i = 0; i < liste.length; i += 200) {
    const res = await supabase.from('entreprises').select(COLONNES_ENTREPRISE).in('siret', liste.slice(i, i + 200));
    lignes.push(...verifier(res, 'entreprises'));
  }
  return lignes;
}

// metierRomes : code BMO → [{ code, libelle }] ; metierDivisions : code BMO → Set(divisions NAF) ;
// divisionMetiers : division NAF → Set(codes BMO). Rapprochement indicatif (FAP 2021 DARES, ROME 4.0 France Travail).
export async function chargerLiensMetiers() {
  if (cacheLiens) return cacheLiens;
  const [faps, romes, secteurs] = await Promise.all([
    toutLire('fap_rome', 'fap_code, rome_code', 'fap_code'),
    toutLire('rome', 'code, libelle', 'code'),
    toutLire('rome_naf', 'rome_code, division', 'rome_code')
  ]);
  const libelle = new Map(romes.map((r) => [r.code, r.libelle]));
  const divisionsDeRome = new Map();
  for (const s of secteurs) {
    if (!divisionsDeRome.has(s.rome_code)) divisionsDeRome.set(s.rome_code, new Set());
    divisionsDeRome.get(s.rome_code).add(s.division);
  }
  const metierRomes = new Map();
  const metierDivisions = new Map();
  const divisionMetiers = new Map();
  for (const { fap_code: f, rome_code: r } of faps) {
    if (!metierRomes.has(f)) { metierRomes.set(f, []); metierDivisions.set(f, new Set()); }
    metierRomes.get(f).push({ code: r, libelle: libelle.get(r) || r });
    for (const d of divisionsDeRome.get(r) || []) {
      metierDivisions.get(f).add(d);
      if (!divisionMetiers.has(d)) divisionMetiers.set(d, new Set());
      divisionMetiers.get(d).add(f);
    }
  }
  cacheLiens = { metierRomes, metierDivisions, divisionMetiers, romeDivisions: divisionsDeRome };
  return cacheLiens;
}

// ---------------------------------------------------------------- Coordonnées des entreprises (script 12, privé)

export const CHAMPS_COORDONNEES = ['telephone', 'courriel', 'site_web', 'adresse_recrutement', 'interlocuteur_nom',
  'interlocuteur_fonction', 'interlocuteur_telephone', 'interlocuteur_courriel', 'note'];

// SIRET des entreprises déjà renseignées (pour cercler leurs pastilles).
export async function siretsRenseignes() {
  const lignes = await toutLire('entreprises_coordonnees', 'siret', 'siret');
  return new Set(lignes.map((l) => l.siret));
}

export async function lireCoordonnees(siret) {
  const res = await supabase.from('entreprises_coordonnees').select(`id, siret, updated_at, ${CHAMPS_COORDONNEES.join(', ')}`).eq('siret', siret).limit(1);
  return verifier(res, 'entreprises_coordonnees')[0] || null;
}

// Ajoute ou modifie (une seule fiche de coordonnées par entreprise).
export async function enregistrerCoordonnees(siret, champs, id = null) {
  const valeurs = Object.fromEntries(CHAMPS_COORDONNEES.map((k) => [k, champs[k]?.trim() || null]));
  const res = id
    ? await supabase.from('entreprises_coordonnees').update(valeurs).eq('id', id).select()
    : await supabase.from('entreprises_coordonnees').insert({ siret, ...valeurs }).select();
  const ligne = verifier(res, 'entreprises_coordonnees')[0];
  if (!ligne) throw new Error("L'enregistrement n'a pas été accepté.");
  return ligne;
}

export async function effacerCoordonnees(id) {
  verifier(await supabase.from('entreprises_coordonnees').delete().eq('id', id).select('id'), 'entreprises_coordonnees');
}

// ---------------------------------------------------------------- Logement (scripts 06 et 08)

let cacheLogement = null;
// Parc social (RPLS), demandes et attributions par typologie, bailleurs, loyers du parc privé (ANIL).
// On garde l'année la plus récente de chaque table.
export async function chargerLogement() {
  if (cacheLogement) return cacheLogement;
  const [parc, demande, bailleurs, loyers] = await Promise.all([
    toutLire('logement_parc', '*', 'commune_insee'),
    toutLire('logement_demande', 'annee, commune_insee, typologie, logements, demandes_en_attente, logements_attribues', 'commune_insee'),
    toutLire('logement_bailleurs', 'annee, commune_insee, bailleur, logements, logements_attribues', 'commune_insee'),
    toutLire('logement_loyers_prives', 'annee, commune_insee, type_bien, surface_ref_m2, loyer_m2, loyer_m2_bas, loyer_m2_haut, niveau_calcul, annonces_commune', 'commune_insee')
  ]);
  const derniere = (lignes, col) => {
    const max = Math.max(...lignes.map((l) => l[col]));
    return { annee: Number.isFinite(max) ? max : null, lignes: lignes.filter((l) => l[col] === max) };
  };
  const p = derniere(parc, 'annee_ref');
  const d = derniere(demande, 'annee');
  const b = derniere(bailleurs, 'annee');
  const l = derniere(loyers, 'annee');
  const grouper = (lignes) => {
    const m = new Map();
    for (const x of lignes) { if (!m.has(x.commune_insee)) m.set(x.commune_insee, []); m.get(x.commune_insee).push(x); }
    return m;
  };
  cacheLogement = {
    anneeParc: p.annee, anneeDemande: d.annee, anneeLoyers: l.annee,
    parc: new Map(p.lignes.map((x) => [x.commune_insee, x])),
    demande: grouper(d.lignes),
    bailleurs: grouper(b.lignes),
    loyers: grouper(l.lignes)
  };
  return cacheLogement;
}

// Temps de trajet : nombre d'entreprises (effectif connu, 1 salarié et plus) par commune, pour une liste de communes.
export async function compterEntreprisesParCommunes(codes) {
  const compte = new Map();
  if (!codes.length) return compte;
  for (let debut = 0; ; debut += 1000) {
    const res = await supabase.from('entreprises').select('commune_insee').eq('lot', 1).in('commune_insee', codes).order('siret').range(debut, debut + 999);
    const page = verifier(res, 'entreprises');
    for (const l of page) compte.set(l.commune_insee, (compte.get(l.commune_insee) || 0) + 1);
    if (page.length < 1000) break;
  }
  return compte;
}
