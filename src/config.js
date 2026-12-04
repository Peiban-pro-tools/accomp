// Connexion à Supabase.
// La clé « publishable » est faite pour être visible dans le code d'un site :
// sans connexion, le rôle anon n'a accès à aucune table (RLS + droits explicites).
// Ne jamais mettre ici la clé « secret » ni « service_role ».
export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || 'https://hhjdgepjrjouaxrjsycf.supabase.co';
export const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_KEY || 'sb_publishable_o6vTfcHxUDEqIFJqSibjxA_foBsLZg1';

export const ANNEE_BMO = 2026;

export const configComplete = () => /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(SUPABASE_URL);
