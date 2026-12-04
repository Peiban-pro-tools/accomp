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
    supabase.from('structures').select('id, nom, type_besoin, categorie, commune_insee, adresse, lat, lng, apporte, pour_qui, comment_orienter, telephone_accueil, email_accueil, site_web, horaires, origine, lien_origine, date_maj_origine, created_at').order('created_at', { ascending: false }).range(0, 1999),
    supabase.from('sigles').select('sigle, developpe, definition').order('sigle').range(0, 1999)
  ]);
  cache = {
    bassins: verifier(bassins, 'bassins'),
    communes: verifier(communes, 'communes'),
    bmo: verifier(bmo, 'bmo'),
    structures: verifier(structures, 'structures'),
    sigles: verifier(sigles, 'sigles')
  };
  return cache;
}
