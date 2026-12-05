// Suivi de la prospection (script 14) : contacts suivis et journal des échanges.
// Données privées : chaque ligne n'est visible que par son autrice (RLS).
import { supabase } from './db.js';

export const STATUTS = [
  { code: 'a_trouver', libelle: 'Interlocuteur à trouver', couleur: '#8A6D1F' },
  { code: 'a_contacter', libelle: 'À contacter', couleur: '#5F6B78' },
  { code: 'contactee', libelle: 'Contactée', couleur: '#2F6DB5' },
  { code: 'en_discussion', libelle: 'En discussion', couleur: '#6E4FA8' },
  { code: 'partenaire', libelle: 'Partenaire', couleur: '#3F6B4E' },
  { code: 'pas_maintenant', libelle: "Pas pour l'instant", couleur: '#A85A14' },
  { code: 'sans_suite', libelle: 'Sans suite', couleur: '#8A2E21' }
];
export const STATUT = Object.fromEntries(STATUTS.map((s) => [s.code, s]));

export const TYPES_CONTACT = {
  entreprise: 'Entreprise',
  partenaire: 'Partenaire social ou institutionnel',
  logement: 'Logement (agence, propriétaire, bailleur)'
};
// Couleur de chaque type de contact : la même que sur la carte (Emploi, Droits et démarches, Logement).
export const COULEURS_TYPE = { entreprise: '#2F6DB5', partenaire: '#6E4FA8', logement: '#1F7A6C' };
export const TYPES_COURTS = { entreprise: 'Entreprise', partenaire: 'Partenaire', logement: 'Logement' };

export const RATTACHEMENTS = { montpellier: 'Montpellier', toulouse: 'Toulouse', les_deux: 'Montpellier et Toulouse' };

// Ce que le partenaire accepte concrètement (carnet des partenaires), selon le type de contact.
export const ENGAGEMENTS = {
  entreprise: [['immersion', 'Accueille des immersions (PMSMP)'], ['recrutement', 'Recrute'], ['visite', "Fait visiter l'entreprise"], ['atelier', 'Intervient en atelier'], ['offres', 'Transmet ses offres']],
  partenaire: [['orientations', 'Reçoit des orientations'], ['coanimation', 'Co-anime des ateliers'], ['informations', 'Échange des informations sur les dispositifs']],
  logement: [['logements', 'Propose des logements'], ['visale', 'Accepte la garantie Visale'], ['iml', "Travaille en intermédiation locative"]]
};
export const ENGAGEMENT = Object.fromEntries(Object.values(ENGAGEMENTS).flat());

// Ce à quoi un échange a abouti (bilan chiffré), sans nom de personne.
export const ABOUTISSEMENTS = [['immersion', 'Une immersion (PMSMP)'], ['embauche', 'Une embauche'], ['visite', "Une visite d'entreprise"], ['atelier', 'Une intervention en atelier'], ['logement', 'Un logement']];
export const ABOUTISSEMENT = Object.fromEntries(ABOUTISSEMENTS);

export const MOYENS = { appel: 'Appel', mail: 'Mail', visite: 'Visite', rendez_vous: 'Rendez-vous', salon: 'Salon ou forum', autre: 'Autre' };

// Action proposée selon le statut : [délai en jours, texte]. Réglable par Ophélie (gardé dans ce navigateur).
export const DELAIS_DEFAUT = {
  a_trouver: [15, "Trouver l'interlocuteur (demander : quel site ou quel conseiller couvre l'Aude ?)"],
  a_contacter: [7, 'Premier contact'],
  contactee: [7, 'Relancer'],
  en_discussion: [15, 'Faire le point'],
  partenaire: [60, 'Prendre des nouvelles'],
  pas_maintenant: [180, 'Recontacter'],
  sans_suite: [null, '']
};
const CLE_DELAIS = 'accomp.delaisProspection';
export function lireDelais() {
  const d = Object.fromEntries(Object.entries(DELAIS_DEFAUT).map(([k, v]) => [k, [...v]]));
  try {
    const brut = JSON.parse(localStorage.getItem(CLE_DELAIS) || '{}');
    for (const [k, n] of Object.entries(brut)) if (d[k] && Number.isInteger(n) && n > 0 && n <= 730) d[k][0] = n;
  } catch { /* stockage indisponible : délais par défaut */ }
  return d;
}
export function enregistrerDelais(jours) {
  try { localStorage.setItem(CLE_DELAIS, JSON.stringify(jours)); return true; } catch { return false; }
}

// Date au format AAAA-MM-JJ, à l'heure locale.
export function isoJour(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export function ajouterJours(iso, n) {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return isoJour(d);
}
// Proposition pour un statut : { relance, action } (relance vide pour « Sans suite »).
export function proposition(statut, depuis = isoJour()) {
  const [n, action] = lireDelais()[statut] || [null, ''];
  return { relance: n ? ajouterJours(depuis, n) : '', action };
}

const COLONNES = 'id, type_contact, siret, structure_id, nom, commune_insee, secteur, statut, rattachement, prochaine_relance, action_prevue, interlocuteur_nom, interlocuteur_fonction, telephone, courriel, note, engagements, metiers_concernes, conditions, partenaire_depuis, created_at, updated_at';
export const CHAMPS_SUIVI = ['type_contact', 'siret', 'structure_id', 'nom', 'commune_insee', 'secteur', 'statut', 'rattachement', 'prochaine_relance',
  'action_prevue', 'interlocuteur_nom', 'interlocuteur_fonction', 'telephone', 'courriel', 'note', 'engagements', 'metiers_concernes', 'conditions'];
const COLONNES_ECHANGE = 'id, suivi_id, date_echange, moyen, interlocuteur, objet, resultat, suite, aboutissements, created_at';

function verifier(res, quoi) {
  if (res.error) {
    const m = res.error.message || '';
    if (/partenaire_depuis|aboutissements|prospection_objectifs/i.test(m)) throw new Error(`${quoi} : colonnes du bilan absentes. Le script 14c_bilan_prospection.sql a-t-il été lancé dans Supabase ?`);
    if (/engagements|metiers_concernes|conditions/i.test(m)) throw new Error(`${quoi} : colonnes du carnet absentes. Le script 14b_carnet_partenaires.sql a-t-il été lancé dans Supabase ?`);
    if (/does not exist|schema cache|Could not find/i.test(m)) throw new Error(`${quoi} : tables absentes. Le script 14_suivi_prospection.sql a-t-il été lancé dans Supabase ?`);
    if (/duplicate key|unique/i.test(m)) throw new Error('Ce contact est déjà dans votre suivi.');
    throw new Error(`${quoi} : ${m}`);
  }
  return res.data;
}
const propre = (champs) => Object.fromEntries(Object.entries(champs).map(([k, v]) => [k, typeof v === 'string' ? (v.trim() || null) : v]));

export async function listerSuivis() {
  const res = await supabase.from('prospection_suivi').select(COLONNES).order('nom').range(0, 4999);
  return verifier(res, 'Lecture du suivi');
}
// Dernier échange de chaque contact (date), pour la liste.
export async function derniersEchanges() {
  const res = await supabase.from('prospection_echanges').select('suivi_id, date_echange').order('date_echange', { ascending: false }).range(0, 9999);
  const m = new Map();
  for (const e of verifier(res, 'Lecture des échanges')) if (!m.has(e.suivi_id)) m.set(e.suivi_id, e.date_echange);
  return m;
}
export async function lireSuivi(id) {
  const res = await supabase.from('prospection_suivi').select(COLONNES).eq('id', id).limit(1);
  return verifier(res, 'Lecture du contact')[0] || null;
}
export async function ajouterSuivi(champs) {
  const res = await supabase.from('prospection_suivi').insert(propre(champs)).select(COLONNES);
  return verifier(res, 'Ajout au suivi')[0];
}
export async function modifierSuivi(id, champs) {
  const res = await supabase.from('prospection_suivi').update(propre(champs)).eq('id', id).select(COLONNES);
  const l = verifier(res, 'Enregistrement');
  if (!l.length) throw new Error('Enregistrement : contact introuvable (supprimé entre-temps ?).');
  return l[0];
}
export async function supprimerSuivi(id) {
  verifier(await supabase.from('prospection_suivi').delete().eq('id', id).select('id'), 'Suppression');
}
export async function listerEchanges(suiviId) {
  const res = await supabase.from('prospection_echanges').select(COLONNES_ECHANGE).eq('suivi_id', suiviId).order('date_echange', { ascending: false }).range(0, 999);
  return verifier(res, 'Lecture du journal');
}
export async function ajouterEchange(champs) {
  const res = await supabase.from('prospection_echanges').insert(propre(champs)).select(COLONNES_ECHANGE);
  return verifier(res, "Ajout de l'échange")[0];
}
export async function supprimerEchange(id) {
  verifier(await supabase.from('prospection_echanges').delete().eq('id', id).select('id'), "Suppression de l'échange");
}

// Contacts déjà suivis, repérés par SIRET et par fiche de structure (pour le bouton « Suivre » de la carte).
export async function clesSuivies() {
  const res = await supabase.from('prospection_suivi').select('id, siret, structure_id, statut').range(0, 4999);
  const l = verifier(res, 'Lecture du suivi');
  return {
    siret: new Map(l.filter((x) => x.siret).map((x) => [x.siret, x])),
    structure: new Map(l.filter((x) => x.structure_id).map((x) => [x.structure_id, x]))
  };
}

// ---------- Bouton « Suivre » des fiches de la carte ----------
// suivi : ligne déjà suivie ({ id, statut }) ou null ; erreur : message éventuel.
export function htmlBoutonSuivre(suivi, erreur = '', occupe = false) {
  const e = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  if (suivi) {
    return `<a class="bouton bouton-secondaire" href="#/prospection?id=${encodeURIComponent(suivi.id)}" title="Ouvrir dans la page Prospection">Suivi : ${e(STATUT[suivi.statut]?.libelle || '')}</a>`;
  }
  return `<button type="button" class="bouton" data-action="suivre"${occupe ? ' disabled' : ''}>${occupe ? 'Ajout…' : 'Suivre'}</button>${erreur ? `<p class="message-erreur" role="alert" style="flex-basis:100%">${e(erreur)}</p>` : ''}`;
}
// Ajoute une fiche de la carte au suivi (statut « À contacter », relance proposée) et renvoie la ligne.
export async function suivreDepuisCarte({ type_contact, siret = null, structure_id = null, nom, commune_insee = null, secteur = null }) {
  const p = proposition('a_contacter');
  return ajouterSuivi({ type_contact, siret, structure_id, nom, commune_insee, secteur, statut: 'a_contacter', prochaine_relance: p.relance || null, action_prevue: p.action });
}
// Type de contact d'une structure de la carte.
export const typeDeStructure = (s) => (s.type_besoin === 'logement' || s.type_besoin === 'hebergement' ? 'logement' : 'partenaire');

// Partenaires (statut « Partenaire ») avec de quoi les placer sur la carte : structure, entreprise (SIRET) ou commune.
export async function listerPartenaires() {
  const res = await supabase.from('prospection_suivi').select('id, type_contact, siret, structure_id, nom, commune_insee, engagements').eq('statut', 'partenaire').range(0, 1999);
  const l = verifier(res, 'Lecture des partenaires');
  const sirets = [...new Set(l.filter((x) => x.siret).map((x) => x.siret))];
  const positions = new Map();
  for (let i = 0; i < sirets.length; i += 200) {
    const r = await supabase.from('entreprises').select('siret, lat, lng, commune_insee').in('siret', sirets.slice(i, i + 200));
    for (const e of verifier(r, 'Position des entreprises')) positions.set(e.siret, e);
  }
  return l.map((x) => ({ ...x, entreprise: x.siret ? positions.get(x.siret) || null : null }));
}

// ---------- Bilan (lot 3) ----------
// Tous les échanges (pour le bilan) : date, moyen, aboutissements, contact.
export async function listerTousEchanges() {
  const res = await supabase.from('prospection_echanges').select('id, suivi_id, date_echange, moyen, objet, resultat, suite, aboutissements').order('date_echange').range(0, 9999);
  return verifier(res, 'Lecture des échanges');
}
export async function lireObjectifs() {
  const res = await supabase.from('prospection_objectifs').select('user_id, contacts_semaine, echanges_semaine, partenaires_mois').limit(1);
  return verifier(res, 'Lecture des objectifs')[0] || null;
}
export async function enregistrerObjectifs(o, existant) {
  const res = existant
    ? await supabase.from('prospection_objectifs').update(o).eq('user_id', existant.user_id).select('user_id, contacts_semaine, echanges_semaine, partenaires_mois')
    : await supabase.from('prospection_objectifs').insert(o).select('user_id, contacts_semaine, echanges_semaine, partenaires_mois');
  return verifier(res, 'Enregistrement des objectifs')[0];
}
