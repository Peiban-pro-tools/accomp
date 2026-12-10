// Chantiers de prospection (plan de prospection, lot P1 ; script 14f).
// Un chantier = un besoin à couvrir, avec une cible chiffrée, une échéance et des contacts du suivi rattachés.
// Données privées (RLS). Jamais de donnée identifiante d'une personne accompagnée.
import { supabase } from './db.js';
import { isoJour } from './suivi.js';

// Types de chantier : libellé, couleur, champs affichés, unité proposée par défaut.
export const TYPES_CHANTIER = {
  emploi: { libelle: 'Emploi', couleur: '#2F6DB5', metier: true, unite: 'partenaires' },
  formation: { libelle: 'Formation', couleur: '#A85A14', metier: true, unite: 'partenaires' },
  logement: { libelle: 'Logement', couleur: '#1F7A6C', typologie: true, unite: 'logements' },
  partenaire_social: { libelle: 'Partenaire social', couleur: '#6E4FA8', theme: true, unite: 'partenaires' },
  action_collective: { libelle: 'Action collective', couleur: '#8A6D1F', metier: true, unite: 'engagements' }
};
export const LIBELLE_TYPE_LONG = {
  emploi: 'Emploi', formation: 'Formation', logement: 'Logement',
  partenaire_social: 'Partenaire social (français, mobilité, garde d\'enfants…)', action_collective: 'Action collective (session, POEI…)'
};
export const THEMES = { francais: 'Français', mobilite: 'Mobilité', garde_enfants: "Garde d'enfants", sante: 'Santé', droits: 'Accès aux droits', autre: 'Autre' };
export const TYPOLOGIES = { t1_t2: 'T1-T2', t3_plus: 'T3 et plus', toutes: 'Toutes tailles' };
export const PRIORITES = { haute: { libelle: 'Priorité haute', court: 'Haute', couleur: '#8A2E21' }, moyenne: { libelle: 'Priorité moyenne', court: 'Moyenne', couleur: '#A85A14' }, basse: { libelle: 'Priorité basse', court: 'Basse', couleur: '#5F6B78' } };
export const STATUTS_CHANTIER = {
  actif: { libelle: 'Actif', couleur: '#2F6DB5' },
  en_pause: { libelle: 'En pause', couleur: '#5F6B78' },
  atteint: { libelle: 'Atteint', couleur: '#3F6B4E' },
  abandonne: { libelle: 'Abandonné', couleur: '#8A2E21' }
};
// Unité de la cible : [singulier, pluriel, comment c'est compté].
export const UNITES = {
  partenaires: ['partenaire obtenu', 'partenaires obtenus', 'Contacts rattachés passés au statut « Partenaire » depuis le début du chantier.'],
  engagements: ['engagement employeur', 'engagements employeurs', 'Partenaires obtenus depuis le début du chantier qui accueillent des immersions ou recrutent (carnet des partenaires).'],
  immersions: ['immersion', 'immersions', 'Immersions cochées dans les échanges des contacts rattachés, depuis le début du chantier.'],
  embauches: ['embauche', 'embauches', 'Embauches cochées dans les échanges des contacts rattachés, depuis le début du chantier.'],
  logements: ['logement', 'logements', 'Logements cochés dans les échanges des contacts rattachés, depuis le début du chantier.'],
  visites_ateliers: ['visite ou atelier', 'visites ou ateliers', "Visites d'entreprise et interventions en atelier cochées dans les échanges, depuis le début du chantier."],
  contacts: ['contact pris', 'contacts pris', 'Contacts rattachés avec au moins un échange noté depuis le début du chantier.']
};
const ORDRE_PRIORITE = { haute: 0, moyenne: 1, basse: 2 };

export const CHAMPS_CHANTIER = ['type_chantier', 'intitule', 'bassins', 'metier_libelle', 'fap_code', 'appellation_ogr', 'romes', 'typologie', 'theme',
  'cible_nombre', 'cible_unite', 'date_debut', 'echeance', 'priorite', 'origine', 'statut', 'note'];
const COLONNES = `id, ${CHAMPS_CHANTIER.join(', ')}, created_at, updated_at`;

function verifier(res, quoi) {
  if (res.error) {
    const m = res.error.message || '';
    if (/does not exist|schema cache|Could not find/i.test(m)) throw new Error(`${quoi} : tables des chantiers absentes. Le script 14f_chantiers_prospection.sql a-t-il été lancé dans Supabase ?`);
    if (/duplicate key|unique/i.test(m)) throw new Error('Ce contact est déjà rattaché à ce chantier.');
    if (/prospection_chantiers_dates/i.test(m)) throw new Error("L'échéance doit tomber après la date de début.");
    throw new Error(`${quoi} : ${m}`);
  }
  return res.data;
}
const propre = (champs) => Object.fromEntries(Object.entries(champs).map(([k, v]) => [k, typeof v === 'string' ? (v.trim() || null) : v]));

export async function listerChantiers() {
  return verifier(await supabase.from('prospection_chantiers').select(COLONNES).order('created_at').range(0, 999), 'Lecture des chantiers');
}
export async function ajouterChantier(champs) {
  return verifier(await supabase.from('prospection_chantiers').insert(propre(champs)).select(COLONNES), 'Ajout du chantier')[0];
}
export async function modifierChantier(id, champs) {
  const l = verifier(await supabase.from('prospection_chantiers').update(propre(champs)).eq('id', id).select(COLONNES), 'Enregistrement du chantier');
  if (!l.length) throw new Error('Enregistrement : chantier introuvable (supprimé entre-temps ?).');
  return l[0];
}
export async function supprimerChantier(id) {
  verifier(await supabase.from('prospection_chantiers').delete().eq('id', id).select('id'), 'Suppression du chantier');
}
export async function listerRattachements() {
  return verifier(await supabase.from('prospection_chantier_contacts').select('chantier_id, suivi_id, rattache_le').range(0, 9999), 'Lecture des rattachements');
}
export async function rattacher(chantierId, suiviId) {
  return verifier(await supabase.from('prospection_chantier_contacts').insert({ chantier_id: chantierId, suivi_id: suiviId }).select('chantier_id, suivi_id, rattache_le'), 'Rattachement')[0];
}
export async function detacher(chantierId, suiviId) {
  verifier(await supabase.from('prospection_chantier_contacts').delete().eq('chantier_id', chantierId).eq('suivi_id', suiviId).select('chantier_id'), 'Détachement');
}

// ---------- Calculs ----------
const jours = (a, b) => Math.round((new Date(`${b}T12:00:00`) - new Date(`${a}T12:00:00`)) / 86400000);

// Avancement d'un chantier. Seuls comptent les échanges datés et les partenaires obtenus à partir de la date
// de début du chantier (décision d'Ophélie du 10 décembre 2026 : un partenaire déjà acquis ne remplit pas un
// nouveau chantier).
// ch : chantier ; ids : identifiants des contacts rattachés ; suivis : Map id → contact ; echanges : tous les échanges.
export function avancement(ch, ids, suivis, echanges, aujourdHui = isoJour()) {
  const debut = ch.date_debut || '0000-00-00';
  const lies = new Set(ids);
  const contacts = ids.map((id) => suivis.get(id)).filter(Boolean);
  const ech = (echanges || []).filter((e) => lies.has(e.suivi_id) && e.date_echange >= debut);
  const abouti = { immersion: 0, embauche: 0, visite: 0, atelier: 0, logement: 0 };
  for (const e of ech) for (const a of e.aboutissements || []) if (a in abouti) abouti[a]++;
  const obtenus = contacts.filter((s) => s.partenaire_depuis && s.partenaire_depuis >= debut);
  const engages = obtenus.filter((s) => (s.engagements || []).some((k) => k === 'immersion' || k === 'recrutement'));
  const contactes = new Set(ech.map((e) => e.suivi_id));
  const realise = {
    partenaires: obtenus.length,
    engagements: engages.length,
    immersions: abouti.immersion,
    embauches: abouti.embauche,
    logements: abouti.logement,
    visites_ateliers: abouti.visite + abouti.atelier,
    contacts: contactes.size
  }[ch.cible_unite] ?? 0;
  const cible = ch.cible_nombre || 0;
  const reste = ch.echeance ? jours(aujourdHui, ch.echeance) : null;
  return {
    realise, cible, part: cible ? Math.min(1, realise / cible) : 0, atteinte: cible > 0 && realise >= cible,
    rattaches: contacts.length, contactes: contactes.size, echanges: ech.length, partenaires: obtenus.length, abouti,
    joursRestants: reste, semainesRestantes: reste == null ? null : Math.max(0, Math.ceil(reste / 7)), depassee: reste != null && reste < 0
  };
}

// Tri : actifs d'abord, puis priorité, puis échéance la plus proche.
export function trierChantiers(l) {
  const rang = { actif: 0, en_pause: 1, atteint: 2, abandonne: 3 };
  return [...l].sort((a, b) => (rang[a.statut] - rang[b.statut]) || (ORDRE_PRIORITE[a.priorite] - ORDRE_PRIORITE[b.priorite])
    || (a.echeance || '9999').localeCompare(b.echeance || '9999') || a.intitule.localeCompare(b.intitule, 'fr'));
}

// « 1 partenaire obtenu », « 3 partenaires obtenus »
export function texteUnite(unite, n) {
  const u = UNITES[unite] || UNITES.partenaires;
  return n > 1 ? u[1] : u[0];
}
