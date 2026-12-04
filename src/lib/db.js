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

const COLONNES_STRUCTURE = 'id, nom, type_besoin, categorie, commune_insee, adresse, lat, lng, apporte, pour_qui, comment_orienter, telephone_accueil, email_accueil, site_web, horaires, origine, lien_origine, date_maj_origine, modifiee_main, fermee, fermee_le, fermee_motif, sans_accueil_physique, created_at, updated_at';

// Champs qu'on peut corriger depuis le site.
export const CHAMPS_MODIFIABLES = ['nom', 'type_besoin', 'categorie', 'commune_insee', 'adresse', 'lat', 'lng', 'apporte',
  'pour_qui', 'comment_orienter', 'telephone_accueil', 'email_accueil', 'site_web', 'horaires', 'sans_accueil_physique'];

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
