// Page « Prospection », onglet « Bilan » (lot 3) : chiffres d'une période, objectifs, mois par mois, export CSV.
// Les objectifs servent de repère, pas de jugement : on affiche « réalisé sur visé », sans couleur d'alerte.
import { esc, nombre } from '../lib/outils.js';
import { STATUTS, TYPES_COURTS, MOYENS, ABOUTISSEMENTS, ABOUTISSEMENT, isoJour, ajouterJours } from '../lib/suivi.js';

export const PERIODES = [
  ['mois', 'Ce mois-ci'], ['mois-1', 'Le mois dernier'], ['3mois', 'Les 3 derniers mois'],
  ['12mois', 'Les 12 derniers mois'], ['tout', 'Depuis le début'], ['perso', 'Dates choisies']
];
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

const premierDuMois = (iso, decalage = 0) => {
  const d = new Date(`${iso.slice(0, 7)}-01T12:00:00`);
  d.setMonth(d.getMonth() + decalage);
  return isoJour(d);
};
const dernierDuMois = (iso) => ajouterJours(premierDuMois(iso, 1), -1);
const dateFr = (iso) => {
  const d = new Date(`${iso}T12:00:00`);
  return `${d.getDate() === 1 ? '1er' : d.getDate()} ${MOIS[d.getMonth()]} ${d.getFullYear()}`;
};
const joursEntre = (a, b) => Math.round((new Date(`${b}T12:00:00`) - new Date(`${a}T12:00:00`)) / 86400000) + 1;

// Bornes [début, fin] d'une période ; « depuis le début » part du premier contact ou échange.
export function bornes(periode, du, au, premier) {
  const j = isoJour();
  if (periode === 'mois') return [premierDuMois(j), j];
  if (periode === 'mois-1') { const d = premierDuMois(j, -1); return [d, dernierDuMois(d)]; }
  if (periode === '3mois') return [premierDuMois(j, -2), j];
  if (periode === '12mois') return [premierDuMois(j, -11), j];
  if (periode === 'tout') return [premier || j, j];
  const a = du || premierDuMois(j);
  const b = au || j;
  return a <= b ? [a, b] : [b, a];
}

const dedans = (d, [a, b]) => Boolean(d) && d >= a && d <= b;
const jourDe = (ts) => (ts ? String(ts).slice(0, 10) : '');

// Chiffres d'une période.
export function calculer(suivis, echanges, periode) {
  const parId = new Map(suivis.map((s) => [s.id, s]));
  const nouveaux = suivis.filter((s) => dedans(jourDe(s.created_at), periode));
  const ech = echanges.filter((e) => dedans(e.date_echange, periode));
  const partenaires = suivis.filter((s) => dedans(s.partenaire_depuis, periode));
  const parType = (l) => Object.keys(TYPES_COURTS).map((k) => [k, l.filter((s) => s.type_contact === k).length]);
  const about = Object.fromEntries(ABOUTISSEMENTS.map(([k]) => [k, ech.filter((e) => (e.aboutissements || []).includes(k)).length]));
  return {
    periode,
    nouveaux: nouveaux.length,
    nouveauxParType: parType(nouveaux),
    echanges: ech.length,
    echangesParMoyen: Object.keys(MOYENS).map((k) => [k, ech.filter((e) => e.moyen === k).length]).filter(([, n]) => n),
    echangesParType: parType(ech.map((e) => parId.get(e.suivi_id)).filter(Boolean)),
    contactsJoints: new Set(ech.map((e) => e.suivi_id)).size,
    partenaires: partenaires.length,
    about,
    lignesEchanges: ech
  };
}

// Six derniers mois (le mois en cours compris).
export function moisParMois(suivis, echanges, n = 6) {
  const j = isoJour();
  return Array.from({ length: n }, (_, i) => {
    const debut = premierDuMois(j, i - n + 1);
    const p = [debut, dernierDuMois(debut)];
    const c = calculer(suivis, echanges, p);
    const d = new Date(`${debut}T12:00:00`);
    return { libelle: `${MOIS[d.getMonth()]} ${d.getFullYear()}`, ...c };
  });
}

// Objectif ramené à la période : par semaine (contacts, échanges) ou par mois (partenaires).
export function vise(objectif, periode, unite) {
  if (objectif == null || objectif === '' || Number(objectif) <= 0) return null;
  const jours = joursEntre(periode[0], periode[1]);
  return Math.max(1, Math.round(Number(objectif) * jours / (unite === 'semaine' ? 7 : 30.44)));
}

// Couleur et icône de chaque chiffre (palette de la carte).
const INDIC = {
  contacts: ['#2F6DB5', '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6.5 6.5-6.5s6.5 2.9 6.5 6.5M18 8v6M15 11h6"/>'],
  echanges: ['#6E4FA8', '<path d="M4 5h11a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H9l-4 3v-3H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM19 9h1a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-1v3l-3-3h-4"/>'],
  partenaires: ['#3F6B4E', '<path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z"/>'],
  immersions: ['#A85A14', '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"/>'],
  embauches: ['#1F7A6C', '<path d="m5 12 5 5L20 7"/>'],
  autres: ['#B3406E', '<path d="M3 11 12 4l9 7M5 10v10h14V10"/>']
};
function tuile(titre, n, cible, aide = '', indic = 'contacts') {
  const pct = cible ? Math.min(100, Math.round((n / cible) * 100)) : 0;
  const [couleur, chemin] = INDIC[indic];
  return `<div class="sv-tuile" style="--c:${couleur}">
    <span class="sv-tuile-titre"><span class="sv-tuile-icone"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${chemin}</svg></span>${esc(titre)}</span>
    <strong class="sv-tuile-nombre">${nombre(n)}</strong>
    ${cible ? `<span class="sv-tuile-objectif">sur ${nombre(cible)} visé${cible > 1 ? 's' : ''}</span>
      <span class="sv-barre" role="img" aria-label="${nombre(n)} sur ${nombre(cible)}"><span style="width:${pct}%"></span></span>` : ''}
    ${aide ? `<span class="sv-tuile-aide">${esc(aide)}</span>` : ''}
  </div>`;
}

function petitTableau(titre, lignes, vide = 'Rien sur la période.') {
  const l = lignes.filter(([, n]) => n);
  return `<div class="sv-detail"><h4>${esc(titre)}</h4>${l.length
    ? `<ul>${l.map(([lib, n]) => `<li><span>${esc(lib)}</span><strong>${nombre(n)}</strong></li>`).join('')}</ul>`
    : `<p class="vide">${esc(vide)}</p>`}</div>`;
}

// Mois par mois : une petite barre colorée à côté de chaque nombre (longueur relative au plus grand mois).
const COLONNES_MOIS = [[(m) => m.nouveaux, 'contacts'], [(m) => m.echanges, 'echanges'], [(m) => m.partenaires, 'partenaires'], [(m) => m.about.immersion, 'immersions'], [(m) => m.about.embauche, 'embauches']];
const max = (mois, lire) => Math.max(...mois.map(lire), 0);
const cellule = (n, plus, indic) => `<td><span class="sv-cellule"><span class="sv-mini" style="--c:${INDIC[indic][0]};--p:${plus ? Math.round((n / plus) * 100) : 0}%" aria-hidden="true"></span>${nombre(n)}</span></td>`;

// bilan : { periode, du, au, echanges, objectifs, erreur, messageObjectifs }, idx : index des communes et bassins.
export function htmlBilan(suivis, bilan, idx, bassins) {
  if (bilan.erreur) return `<p class="message-erreur" role="alert">${esc(bilan.erreur)}</p>`;
  if (!suivis || !bilan.echanges) return '<p class="vide">Chargement du bilan…</p>';
  const premier = [...suivis.map((s) => jourDe(s.created_at)), ...bilan.echanges.map((e) => e.date_echange)].filter(Boolean).sort()[0];
  const p = bornes(bilan.periode, bilan.du, bilan.au, premier);
  const c = calculer(suivis, bilan.echanges, p);
  const o = bilan.objectifs || {};
  const mois = moisParMois(suivis, bilan.echanges);
  const statuts = STATUTS.map((s) => [s.libelle, suivis.filter((x) => x.statut === s.code).length]);
  const parBassin = bassins.map((b) => {
    const l = suivis.filter((s) => idx.bassinDeCommune.get(s.commune_insee) === b.code);
    return [b.nom_affiche, l.length, l.filter((s) => s.statut === 'partenaire').length];
  });
  const sansCommune = suivis.filter((s) => !idx.bassinDeCommune.get(s.commune_insee));
  const options = PERIODES.map(([k, l]) => `<option value="${k}"${k === bilan.periode ? ' selected' : ''}>${esc(l)}</option>`).join('');
  return `
    <h2 id="titre-liste" class="visuellement-cache">Bilan</h2>
    <form class="sv-filtres sv-periode" data-action="periode" aria-label="Période du bilan">
      <label class="sv-champ">Période<select name="periode">${options}</select></label>
      ${bilan.periode === 'perso' ? `
        <label class="sv-champ">Du<input type="date" name="du" value="${esc(bilan.du || p[0])}"></label>
        <label class="sv-champ">Au<input type="date" name="au" value="${esc(bilan.au || p[1])}"></label>` : ''}
    </form>
    <p class="aide sv-periode-texte">Du ${esc(dateFr(p[0]))} au ${esc(dateFr(p[1]))}.</p>

    <div class="sv-tuiles">
      ${tuile('Nouveaux contacts', c.nouveaux, vise(o.contacts_semaine, p, 'semaine'), '', 'contacts')}
      ${tuile('Échanges', c.echanges, vise(o.echanges_semaine, p, 'semaine'), `avec ${nombre(c.contactsJoints)} contact${c.contactsJoints > 1 ? 's' : ''}`, 'echanges')}
      ${tuile('Nouveaux partenaires', c.partenaires, vise(o.partenaires_mois, p, 'mois'), '', 'partenaires')}
      ${tuile('Immersions obtenues', c.about.immersion, null, '', 'immersions')}
      ${tuile('Embauches', c.about.embauche, null, '', 'embauches')}
      ${tuile('Visites, ateliers, logements', c.about.visite + c.about.atelier + c.about.logement, null, '', 'autres')}
    </div>

    <div class="sv-details">
      ${petitTableau('Nouveaux contacts par type', c.nouveauxParType.map(([k, n]) => [TYPES_COURTS[k], n]))}
      ${petitTableau('Échanges par moyen', c.echangesParMoyen.map(([k, n]) => [MOYENS[k], n]))}
      ${petitTableau('Échanges par type de contact', c.echangesParType.map(([k, n]) => [TYPES_COURTS[k], n]))}
      ${petitTableau('Aboutissements', ABOUTISSEMENTS.map(([k, l]) => [l, c.about[k]]))}
    </div>

    <section class="sv-bloc" aria-labelledby="titre-mois">
      <h3 id="titre-mois">Mois par mois</h3>
      <div class="sv-tableau-defile">
        <table class="sv-tableau">
          <thead><tr><th scope="col">Mois</th><th scope="col">Nouveaux contacts</th><th scope="col">Échanges</th><th scope="col">Nouveaux partenaires</th><th scope="col">Immersions</th><th scope="col">Embauches</th></tr></thead>
          <tbody>${mois.map((m) => `<tr><th scope="row">${esc(m.libelle)}</th>${COLONNES_MOIS.map(([lire, indic]) => cellule(lire(m), max(mois, lire), indic)).join('')}</tr>`).join('')}</tbody>
        </table>
      </div>
    </section>

    <section class="sv-bloc" aria-labelledby="titre-etat">
      <h3 id="titre-etat">Aujourd'hui</h3>
      <div class="sv-details">
        ${petitTableau('Contacts par statut', statuts, 'Aucun contact suivi.')}
        <div class="sv-detail"><h4>Par bassin</h4><ul>${parBassin.map(([b, n, pa]) => `<li><span>${esc(b)}</span><strong>${nombre(n)}${pa ? ` <small>dont ${nombre(pa)} partenaire${pa > 1 ? 's' : ''}</small>` : ''}</strong></li>`).join('')}
          ${sansCommune.length ? `<li><span>Commune non renseignée</span><strong>${nombre(sansCommune.length)}</strong></li>` : ''}</ul></div>
      </div>
    </section>

    <details class="sv-bloc sv-objectifs"${bilan.ouvrirObjectifs ? ' open' : ''}>
      <summary>Mes objectifs</summary>
      <p class="aide">Des repères que vous fixez vous-même, à valider avec votre chef de service si besoin. Laisser vide : pas d'objectif.</p>
      ${bilan.messageObjectifs ? `<p class="${bilan.messageObjectifs.startsWith('Objectifs') ? 'message-ok' : 'message-erreur'}">${esc(bilan.messageObjectifs)}</p>` : ''}
      <form class="form-fiche sv-form sv-form-objectifs" data-action="objectifs" novalidate>
        <div class="sv-deux">
          <label class="sv-champ">Nouveaux contacts par semaine<input type="number" name="contacts_semaine" min="0" max="100" step="1" inputmode="numeric" value="${esc(o.contacts_semaine ?? '')}"></label>
          <label class="sv-champ">Échanges par semaine<input type="number" name="echanges_semaine" min="0" max="200" step="1" inputmode="numeric" value="${esc(o.echanges_semaine ?? '')}"></label>
          <label class="sv-champ">Nouveaux partenaires par mois<input type="number" name="partenaires_mois" min="0" max="100" step="1" inputmode="numeric" value="${esc(o.partenaires_mois ?? '')}"></label>
        </div>
        <div class="sv-actions"><button type="submit" class="bouton bouton-petit">Enregistrer les objectifs</button></div>
      </form>
    </details>

    <section class="sv-bloc" aria-labelledby="titre-export">
      <h3 id="titre-export">Exporter</h3>
      <p class="aide">Fichiers CSV qui s'ouvrent dans Excel ou LibreOffice, pour un compte rendu ou un tableau demandé par le Groupe SOS. Le journal exporté ne contient ni les interlocuteurs ni leurs coordonnées ; relisez quand même les textes libres (objet, résultat) avant de l'envoyer.</p>
      <div class="sv-actions">
        <button type="button" class="bouton bouton-secondaire bouton-petit" data-action="export-bilan">Télécharger le bilan de la période</button>
        <button type="button" class="bouton bouton-secondaire bouton-petit" data-action="export-journal">Télécharger le journal de la période</button>
      </div>
    </section>`;
}

// ---------- Export CSV (séparateur « ; », encodage UTF-8 avec BOM pour Excel) ----------
const celluleCsv = (v) => {
  const s = String(v ?? '');
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
function telecharger(nom, lignes) {
  const texte = '﻿' + lignes.map((l) => l.map(celluleCsv).join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob([texte], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url; a.download = nom;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exporterBilan(suivis, bilan) {
  const premier = [...suivis.map((s) => jourDe(s.created_at)), ...bilan.echanges.map((e) => e.date_echange)].filter(Boolean).sort()[0];
  const p = bornes(bilan.periode, bilan.du, bilan.au, premier);
  const c = calculer(suivis, bilan.echanges, p);
  const o = bilan.objectifs || {};
  const l = [['Bilan de la prospection', `du ${dateFr(p[0])} au ${dateFr(p[1])}`, ''], ['Indicateur', 'Réalisé', 'Visé']];
  const ligne = (lib, n, cible) => l.push([lib, n, cible ?? '']);
  ligne('Nouveaux contacts', c.nouveaux, vise(o.contacts_semaine, p, 'semaine'));
  for (const [k, n] of c.nouveauxParType) ligne(`  dont ${TYPES_COURTS[k].toLowerCase()}`, n);
  ligne('Échanges', c.echanges, vise(o.echanges_semaine, p, 'semaine'));
  for (const [k, n] of c.echangesParMoyen) ligne(`  dont ${MOYENS[k].toLowerCase()}`, n);
  ligne('Contacts joints', c.contactsJoints);
  ligne('Nouveaux partenaires', c.partenaires, vise(o.partenaires_mois, p, 'mois'));
  for (const [k, lib] of ABOUTISSEMENTS) ligne(`Aboutissement : ${lib.charAt(0).toLowerCase()}${lib.slice(1)}`, c.about[k]);
  l.push(['', '', '']);
  l.push(['Contacts suivis aujourd\'hui, par statut', '', '']);
  for (const s of STATUTS) ligne(s.libelle, suivis.filter((x) => x.statut === s.code).length);
  telecharger(`bilan-prospection_${p[0]}_${p[1]}.csv`, l);
}

export function exporterJournal(suivis, bilan, idx) {
  const premier = [...suivis.map((s) => jourDe(s.created_at)), ...bilan.echanges.map((e) => e.date_echange)].filter(Boolean).sort()[0];
  const p = bornes(bilan.periode, bilan.du, bilan.au, premier);
  const parId = new Map(suivis.map((s) => [s.id, s]));
  const l = [['Date', 'Contact', 'Type', 'Commune', 'Moyen', 'Objet', 'Résultat', 'Suite à donner', 'Aboutissements']];
  for (const e of bilan.echanges.filter((x) => dedans(x.date_echange, p))) {
    const s = parId.get(e.suivi_id) || {};
    l.push([e.date_echange, s.nom || '', TYPES_COURTS[s.type_contact] || '', idx.nomCommune.get(s.commune_insee) || '', MOYENS[e.moyen] || e.moyen,
      e.objet || '', e.resultat || '', e.suite || '', (e.aboutissements || []).map((k) => ABOUTISSEMENT[k] || k).join(', ')]);
  }
  telecharger(`journal-prospection_${p[0]}_${p[1]}.csv`, l);
}
