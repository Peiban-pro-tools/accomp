// Page « Prospection » : suivi des contacts (entreprises, partenaires, logement), relances et journal des échanges.
// Cahier des charges : claude/cahier-des-charges-prospection.md (lot 1, validé le 5 décembre 2026).
// Données privées (script 14). Jamais de donnée identifiante d'une personne accompagnée.
import './suivi.css';
import { icon } from '../lib/icons.js';
import { htmlBilan, exporterBilan, exporterJournal } from './suivi-bilan.js';
import { htmlGuide } from './suivi-guide.js';
import { htmlAgenda, deplacer } from './suivi-agenda.js';
import { creerVueChantiers } from './suivi-chantiers.js';
import { creerChampListe } from '../lib/champ-liste.js';
import { chargerLiensMetiers, chargerAppellations } from '../lib/db.js';
import { TYPES_CHANTIER, LIBELLE_TYPE_LONG, UNITES, listerChantiers, ajouterChantier, modifierChantier, supprimerChantier, listerRattachements, rattacher, detacher } from '../lib/chantiers.js';
import { esc, nombre, index } from '../lib/outils.js';
import {
  STATUTS, STATUT, TYPES_CONTACT, TYPES_COURTS, COULEURS_TYPE, RATTACHEMENTS, MOYENS, ENGAGEMENTS, ENGAGEMENT, ABOUTISSEMENTS, ABOUTISSEMENT, lireDelais, enregistrerDelais,
  isoJour, ajouterJours, proposition, listerSuivis, derniersEchanges, lireSuivi, ajouterSuivi, modifierSuivi, supprimerSuivi,
  listerEchanges, ajouterEchange, supprimerEchange, listerTousEchanges, lireObjectifs, enregistrerObjectifs
} from '../lib/suivi.js';

const ORDRE = ['7647', '7630', '7632', '7631'];
const COURRIEL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const RAPPEL = 'Pas de nom ni de donnée identifiante d\'une personne accompagnée : initiales seulement (par exemple « Mme A. »).';

// « 1er décembre 2026 », « 5 déc. »
const dateLongue = (d) => (d ? new Date(`${String(d).slice(0, 10)}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).replace(/^1 /, '1er ') : '');
const dateCourte = (d) => (d ? new Date(`${String(d).slice(0, 10)}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }).replace(/^1 /, '1er ') : '');

function pastille(code) {
  const s = STATUT[code] || STATUT.a_contacter;
  return `<span class="sv-statut" style="--c:${s.couleur}"><span class="sv-point"></span>${esc(s.libelle)}</span>`;
}

// Petites icônes des formulaires (trait, 24 × 24).
const PICTOS = {
  appel: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  visite: '<path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-6h6v6"/>',
  rendez_vous: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
  salon: '<circle cx="9" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M15 14.5c3 0 6 2 6 5.5"/>',
  autre: '<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>',
  entreprise: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18"/>',
  partenaire: '<path d="M8 12 4 8l4-4 3 3M16 12l4-4-4-4-3 3M7 11l4 4a2 2 0 0 0 3 0l3-3M10 14l-2 2M12 16l-1.5 1.5"/>',
  logement: '<path d="M3 11 12 4l9 7M5 10v10h14V10M10 20v-5h4v5"/>',
  qui: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8"/>',
  contact: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>',
  suite: '<path d="M4 12h14M13 6l6 6-6 6"/>',
  resultat: '<path d="m5 12 5 5L20 7"/>',
  note: '<path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4"/>',
  // Types de chantier (lot P1)
  emploi: '<path d="M4 8h16v11H4zM9 8V6h6v2"/>',
  formation: '<path d="M2 9l10-5 10 5-10 5zM6 11v5c3 2 9 2 12 0v-5"/>',
  partenaire_social: '<circle cx="9" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M15 14.5c3 0 6 2 6 5.5"/>',
  action_collective: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18M8 14h3v3H8z"/>',
  repere: '<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>'
};
const picto = (k, taille = 18) => `<svg width="${taille}" height="${taille}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PICTOS[k] || ''}</svg>`;
// Choix unique en gros boutons (moyen d'échange, type de contact).
function choixBoutons(nom, legende, liste, choisi) {
  return `<fieldset class="sv-choix"><legend>${esc(legende)}</legend><div class="sv-choix-liste">${liste.map(([k, lib, couleur]) => `
    <label class="sv-choix-item"${couleur ? ` style="--c:${couleur}"` : ''}><input type="radio" name="${nom}" value="${k}"${k === choisi ? ' checked' : ''}><span>${picto(k, 22)}${esc(lib)}</span></label>`).join('')}</div></fieldset>`;
}
// Choix multiple en étiquettes qui s'allument.
function etiquettesChoix(nom, liste, choisis = []) {
  return `<div class="sv-etiquettes">${liste.map(([k, lib]) => `<label class="sv-etiquette-choix"><input type="checkbox" name="${nom}" value="${k}"${choisis.includes(k) ? ' checked' : ''}><span>${esc(lib)}</span></label>`).join('')}</div>`;
}
// Bloc titré d'un formulaire, sur fond teinté.
const bloc = (icone, titre, contenu, classe = '') => `<fieldset class="sv-bloc-form ${classe}"><legend>${picto(icone, 16)}${esc(titre)}</legend>${contenu}</fieldset>`;
const couleurType = (t) => COULEURS_TYPE[t] || '#5F665F';
const options = (liste, choisi, vide = '') => `${vide ? `<option value="">${esc(vide)}</option>` : ''}${liste.map(([v, l]) => `<option value="${esc(v)}"${v === choisi ? ' selected' : ''}>${esc(l)}</option>`).join('')}`;

export function vueSuivi(ref, params = {}) {
  const idx = index(ref);
  const communes = [...ref.communes].sort((a, b) => a.nom.localeCompare(b.nom, 'fr')).map((c) => [c.code_insee, c.nom]);
  const bassins = ORDRE.map((c) => idx.bassin.get(c)).filter(Boolean);
  const metiersBmo = new Map();
  for (const l of ref.bmo) if (!metiersBmo.has(l.metier_code)) metiersBmo.set(l.metier_code, { code: l.metier_code, libelle: l.metiers?.libelle || l.metier_code });
  const vueCh = creerVueChantiers({
    idx, bassins, picto, choixBoutons, etiquettesChoix, bloc, options, pastille, dateLongue, dateCourte, couleurType,
    hautPanneau: (g) => hautPanneau(g), suivis: () => etat.suivis, aujourdHui: () => isoJour()
  });
  const suivisParId = () => new Map((etat.suivis || []).map((s) => [s.id, s]));
  const etat = {
    suivis: null, derniers: new Map(), erreur: '', message: '',
    filtre: { texte: '', type: '', statut: '', bassin: '', rattachement: '' },
    onglet: params.chantiers || params.chantier ? 'chantiers' : params.carnet ? 'carnet' : params.bilan ? 'bilan' : params.guide ? 'guide' : params.agenda ? 'agenda' : 'suivi', guide: 'reperes',
    // Chantiers (lot P1, script 14f) : liste, rattachements, tous les échanges (pour l'avancement), métier du formulaire
    ch: { liste: null, liens: [], echanges: null, erreur: '', filtre: 'actifs', brouillon: null, metier: null },
    agenda: { mode: 'semaine', ref: isoJour(), echanges: null }, carnet: { texte: '', type: '', engagement: '' },
    bilan: { periode: 'mois', du: '', au: '', echanges: null, objectifs: null, erreur: '', messageObjectifs: '', ouvrirObjectifs: false },
    // panneau : null | { mode: 'fiche', id } | { mode: 'ajout' } | { mode: 'delais' } | { mode: 'chantier', id } | { mode: 'chantier-ajout' }
    panneau: params.nouveau ? { mode: 'ajout' } : params.id ? { mode: 'fiche', id: params.id } : params.chantier ? { mode: 'chantier', id: params.chantier } : null,
    fiche: null, echanges: null, sousMode: '', confirmer: '', erreurPanneau: '', occupe: false
  };

  const html = `
    <main class="contenu page-suivi" id="contenu">
      <header class="entete sv-entete">
        <div>
          <h1>Prospection</h1>
          <p class="aide">Vos contacts, vos relances et le journal des échanges. Pour trouver des entreprises : <a class="sv-lien" href="#/carte?theme=emploi">carte, thème Emploi</a>.</p>
        </div>
        <div class="sv-boutons-entete">
          <button type="button" class="bouton" data-action="ajouter">${icon('ajouter', 18)}Ajouter un contact</button>
          <button type="button" class="bouton bouton-secondaire" data-action="delais">${icon('horloge', 18)}Délais des relances</button>
        </div>
      </header>
      <div class="sv-message" aria-live="polite"></div>
      <section class="panneau sv-afaire" aria-labelledby="titre-afaire"></section>
      <div class="sv-zone">
        <section class="panneau sv-liste" aria-labelledby="titre-liste"></section>
        <aside class="panneau sv-panneau" aria-live="polite" hidden></aside>
      </div>
    </main>`;

  // ---------- Calculs ----------
  const aujourdHui = () => isoJour();
  const bassinDe = (s) => idx.bassinDeCommune.get(s.commune_insee) || '';
  function filtres() {
    const f = etat.filtre;
    const t = f.texte.trim().toLocaleLowerCase('fr');
    return (etat.suivis || []).filter((s) => (!f.type || s.type_contact === f.type)
      && (!f.statut || s.statut === f.statut)
      && (!f.bassin || bassinDe(s) === f.bassin)
      && (!f.rattachement || (f.rattachement === 'aucun' ? !s.rattachement : s.rattachement === f.rattachement))
      && (!t || [s.nom, s.secteur, s.interlocuteur_nom, idx.nomCommune.get(s.commune_insee)].some((x) => (x || '').toLocaleLowerCase('fr').includes(t))))
      .sort((a, b) => (a.prochaine_relance || '9999').localeCompare(b.prochaine_relance || '9999') || a.nom.localeCompare(b.nom, 'fr'));
  }
  function groupesAFaire() {
    const j = aujourdHui();
    const semaine = ajouterJours(j, 7);
    const actifs = (etat.suivis || []).filter((s) => s.prochaine_relance && s.statut !== 'sans_suite');
    const tri = (a, b) => a.prochaine_relance.localeCompare(b.prochaine_relance) || a.nom.localeCompare(b.nom, 'fr');
    return [
      { titre: 'En retard', classe: 'retard', l: actifs.filter((s) => s.prochaine_relance < j).sort(tri) },
      { titre: "Aujourd'hui", classe: 'jour', l: actifs.filter((s) => s.prochaine_relance === j).sort(tri) },
      { titre: 'Dans les 7 jours', classe: 'semaine', l: actifs.filter((s) => s.prochaine_relance > j && s.prochaine_relance <= semaine).sort(tri) }
    ];
  }

  // ---------- Affichage ----------
  function htmlAFaire() {
    if (!etat.suivis) return '<h2 id="titre-afaire">À faire</h2><p class="vide">Chargement…</p>';
    const g = groupesAFaire();
    const n = g.reduce((a, x) => a + x.l.length, 0);
    const item = (s) => `<li><button type="button" class="sv-item" data-ouvrir="${esc(s.id)}" style="--t:${couleurType(s.type_contact)}">
        <span class="sv-item-date">${esc(dateCourte(s.prochaine_relance))}</span>
        <span class="sv-item-texte"><strong>${esc(s.nom)}</strong><small>${esc(s.action_prevue || STATUT[s.statut]?.libelle || '')}</small></span></button></li>`;
    return `
      <div class="panneau-titre"><h2 id="titre-afaire">À faire</h2>${n ? `<span class="sv-compte">${nombre(n)}</span>` : ''}</div>
      ${n ? `<div class="sv-groupes">${g.filter((x) => x.l.length).map((x) => `
        <div class="sv-groupe sv-${x.classe}"><h3>${esc(x.titre)} <span>(${nombre(x.l.length)})</span></h3><ul>${x.l.map(item).join('')}</ul></div>`).join('')}</div>`
    : `<p class="vide">${etat.suivis.length ? 'Aucune relance prévue dans les 7 jours.' : 'Aucun contact suivi pour l\'instant. Ajoutez-en un, ou utilisez le bouton « Suivre » sur une fiche de la carte.'}</p>`}`;
  }

  function htmlSuivi() {
    if (etat.erreur) return `<h2 id="titre-liste">Mon suivi</h2><p class="message-erreur" role="alert">${esc(etat.erreur)}</p>`;
    if (!etat.suivis) return '<h2 id="titre-liste">Mon suivi</h2><p class="vide">Chargement…</p>';
    const f = etat.filtre;
    const l = filtres();
    const total = etat.suivis.length;
    const partenaires = etat.suivis.filter((s) => s.statut === 'partenaire').length;
    const j = aujourdHui();
    const ligne = (s) => {
      const ville = idx.nomCommune.get(s.commune_insee) || '';
      const ouvert = etat.panneau?.mode === 'fiche' && etat.panneau.id === s.id;
      const retard = s.prochaine_relance && s.prochaine_relance < j && s.statut !== 'sans_suite';
      return `<li><button type="button" class="sv-ligne${ouvert ? ' sv-ouvert' : ''}" data-ouvrir="${esc(s.id)}"${ouvert ? ' aria-current="true"' : ''} style="--t:${couleurType(s.type_contact)}">
        <span class="sv-col-nom"><strong>${esc(s.nom)}</strong><small><span class="sv-type">${picto(s.type_contact, 13)}${esc(TYPES_COURTS[s.type_contact] || '')}</span>${ville ? ` · ${esc(ville)}` : ''}</small></span>
        <span class="sv-col-statut">${pastille(s.statut)}</span>
        <span class="sv-col-date"><small>Dernier échange</small>${etat.derniers.has(s.id) ? esc(dateCourte(etat.derniers.get(s.id))) : '—'}</span>
        <span class="sv-col-date${retard ? ' sv-en-retard' : ''}"><small>Relance</small>${s.prochaine_relance ? esc(dateCourte(s.prochaine_relance)) : '—'}</span>
      </button></li>`;
    };
    return `
      <div class="panneau-titre"><h2 id="titre-liste" class="visuellement-cache">Mon suivi</h2><span class="aide">${nombre(total)} contact${total > 1 ? 's' : ''}${partenaires ? ` · ${nombre(partenaires)} partenaire${partenaires > 1 ? 's' : ''}` : ''}</span></div>
      <form class="sv-filtres" role="search" aria-label="Filtrer le suivi" data-action="filtrer">
        <label class="sv-champ sv-champ-texte"><span class="visuellement-cache">Rechercher</span><input name="texte" type="search" placeholder="Nom, secteur, interlocuteur, commune…" value="${esc(f.texte)}" autocomplete="off"></label>
        <label class="sv-champ"><span class="visuellement-cache">Type</span><select name="type">${options(Object.entries(TYPES_COURTS), f.type, 'Tous les types')}</select></label>
        <label class="sv-champ"><span class="visuellement-cache">Statut</span><select name="statut">${options(STATUTS.map((s) => [s.code, s.libelle]), f.statut, 'Tous les statuts')}</select></label>
        <label class="sv-champ"><span class="visuellement-cache">Bassin</span><select name="bassin">${options(bassins.map((b) => [b.code, b.nom_affiche]), f.bassin, 'Tous les bassins')}</select></label>
        <label class="sv-champ"><span class="visuellement-cache">Rattachement régional</span><select name="rattachement">${options([...Object.entries(RATTACHEMENTS), ['aucun', 'Non renseigné']], f.rattachement, 'Rattachement : tous')}</select></label>
      </form>
      ${l.length ? `<ul class="sv-lignes">${l.map(ligne).join('')}</ul>`
    : `<p class="vide">${total ? 'Aucun contact ne correspond à ces filtres.' : 'Votre suivi est vide.'}</p>`}`;
  }

  function onglets() {
    const n = (etat.suivis || []).filter((s) => s.statut === 'partenaire').length;
    const b = (code, libelle) => `<button type="button" role="tab" class="sv-onglet" data-onglet="${code}" aria-selected="${etat.onglet === code}">${libelle}</button>`;
    return `<div class="sv-onglets" role="tablist" aria-label="Affichage">${b('suivi', '<span class="sv-long">Mon suivi</span><span class="sv-court">Suivi</span>')}${b('chantiers', 'Chantiers')}${b('agenda', 'Agenda')}${b('carnet', `Carnet<span class="sv-long"> des partenaires</span>${n ? ` (${nombre(n)})` : ''}`)}${b('bilan', 'Bilan')}${b('guide', 'Guide')}</div>`;
  }
  function htmlListe() {
    if (etat.onglet === 'chantiers') return `${onglets()}${etat.erreur ? `<p class="message-erreur" role="alert">${esc(etat.erreur)}</p>` : vueCh.htmlListe(etat.ch, suivisParId(), etat.panneau?.mode === 'chantier' ? etat.panneau.id : null)}`;
    if (etat.onglet === 'agenda') return `${onglets()}${etat.erreur ? `<p class="message-erreur" role="alert">${esc(etat.erreur)}</p>` : htmlAgenda(etat.suivis, etat.agenda)}`;
    if (etat.onglet === 'guide') return `${onglets()}${htmlGuide(etat.guide)}`;
    if (etat.onglet === 'bilan') return `${onglets()}${etat.erreur ? `<p class="message-erreur" role="alert">${esc(etat.erreur)}</p>` : htmlBilan(etat.suivis, etat.bilan, idx, bassins)}`;
    return `${onglets()}${etat.onglet === 'carnet' ? htmlCarnet() : htmlSuivi()}`;
  }

  // Carnet : les contacts au statut « Partenaire », avec ce qu'ils acceptent concrètement.
  function htmlCarnet() {
    if (etat.erreur) return `<h2 id="titre-liste" class="visuellement-cache">Carnet des partenaires</h2><p class="message-erreur" role="alert">${esc(etat.erreur)}</p>`;
    if (!etat.suivis) return '<p class="vide">Chargement…</p>';
    const f = etat.carnet;
    const t = f.texte.trim().toLocaleLowerCase('fr');
    const tous = etat.suivis.filter((s) => s.statut === 'partenaire');
    const l = tous.filter((s) => (!f.type || s.type_contact === f.type)
      && (!f.engagement || (s.engagements || []).includes(f.engagement))
      && (!t || [s.nom, s.secteur, s.metiers_concernes, s.conditions, s.interlocuteur_nom, idx.nomCommune.get(s.commune_insee)].some((x) => (x || '').toLocaleLowerCase('fr').includes(t))))
      .sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
    const groupes = Object.entries(ENGAGEMENTS).map(([type, liste]) => `<optgroup label="${esc(TYPES_COURTS[type])}">${liste.map(([k, lib]) => `<option value="${k}"${k === f.engagement ? ' selected' : ''}>${esc(lib)}</option>`).join('')}</optgroup>`).join('');
    const carte = (s) => {
      const ville = idx.nomCommune.get(s.commune_insee) || '';
      const contact = [
        s.interlocuteur_nom || s.interlocuteur_fonction ? `<span>${esc([s.interlocuteur_nom, s.interlocuteur_fonction].filter(Boolean).join(', '))}</span>` : '',
        s.telephone ? `<a href="tel:${esc(s.telephone.replace(/\s/g, ''))}">${esc(s.telephone)}</a>` : '',
        s.courriel ? `<a href="mailto:${esc(s.courriel)}">${esc(s.courriel)}</a>` : ''
      ].filter(Boolean).join('');
      return `<li class="sv-partenaire" style="--t:${couleurType(s.type_contact)}">
        <button type="button" class="sv-partenaire-nom" data-ouvrir="${esc(s.id)}"><strong>${esc(s.nom)}</strong><small>${esc(TYPES_COURTS[s.type_contact] || '')}${ville ? ` · ${esc(ville)}` : ''}${s.rattachement ? ` · ${esc(RATTACHEMENTS[s.rattachement])}` : ''}</small></button>
        ${(s.engagements || []).length ? `<ul class="sv-puces">${s.engagements.map((k) => `<li>${esc(ENGAGEMENT[k] || k)}</li>`).join('')}</ul>` : '<p class="sv-a-renseigner">Ce qu\'il accepte : à renseigner.</p>'}
        ${s.metiers_concernes ? `<p><b>${s.type_contact === 'logement' ? 'Logements' : 'Métiers'} :</b> ${esc(s.metiers_concernes)}</p>` : ''}
        ${s.conditions ? `<p><b>Conditions :</b> ${esc(s.conditions)}</p>` : ''}
        ${contact ? `<div class="sv-contact">${contact}</div>` : ''}
        <p class="sv-dernier">Dernier échange : ${etat.derniers.has(s.id) ? esc(dateLongue(etat.derniers.get(s.id))) : 'aucun'}</p>
      </li>`;
    };
    return `
      <div class="panneau-titre"><h2 id="titre-liste" class="visuellement-cache">Carnet des partenaires</h2><span class="aide">${nombre(tous.length)} partenaire${tous.length > 1 ? 's' : ''}</span></div>
      <form class="sv-filtres" role="search" aria-label="Filtrer le carnet" data-action="filtrer-carnet">
        <label class="sv-champ sv-champ-texte"><span class="visuellement-cache">Rechercher</span><input name="texte" type="search" placeholder="Nom, métier, condition, commune…" value="${esc(f.texte)}" autocomplete="off"></label>
        <label class="sv-champ"><span class="visuellement-cache">Type</span><select name="type">${options(Object.entries(TYPES_COURTS), f.type, 'Tous les types')}</select></label>
        <label class="sv-champ"><span class="visuellement-cache">Ce qu'il accepte</span><select name="engagement"><option value="">Accepte : tout</option>${groupes}</select></label>
      </form>
      ${l.length ? `<ul class="sv-partenaires">${l.map(carte).join('')}</ul>`
    : `<p class="vide">${tous.length ? 'Aucun partenaire ne correspond à ces filtres.' : 'Aucun partenaire pour l\'instant. Un contact entre dans le carnet quand son statut devient « Partenaire ».'}</p>`}`;
  }

  // --- Panneau : fiche d'un contact ---
  function htmlFiche() {
    const s = etat.fiche;
    if (!s) return `${hautPanneau('Contact')}<p class="vide">${etat.erreurPanneau ? esc(etat.erreurPanneau) : 'Chargement…'}</p>`;
    if (etat.sousMode === 'modifier') return htmlFormContact(s);
    if (etat.sousMode === 'engagements') return htmlFormEngagements(s);
    const ville = idx.nomCommune.get(s.commune_insee) || '';
    const b = idx.bassin.get(bassinDe(s));
    const contact = [
      s.interlocuteur_nom || s.interlocuteur_fonction ? `<span>${esc([s.interlocuteur_nom, s.interlocuteur_fonction].filter(Boolean).join(', '))}</span>` : '',
      s.telephone ? `<a href="tel:${esc(s.telephone.replace(/\s/g, ''))}">${esc(s.telephone)}</a>` : '',
      s.courriel ? `<a href="mailto:${esc(s.courriel)}">${esc(s.courriel)}</a>` : ''
    ].filter(Boolean).join('');
    const j = aujourdHui();
    const retard = s.prochaine_relance && s.prochaine_relance < j && s.statut !== 'sans_suite';
    return `
      ${hautPanneau(`<span class="badge sv-badge" style="background:${couleurType(s.type_contact)}">${picto(s.type_contact, 15)}${esc(TYPES_COURTS[s.type_contact] || '')}</span>`)}
      ${etat.message ? `<p class="message-ok">${esc(etat.message)}</p>` : ''}
      ${etat.erreurPanneau ? `<p class="message-erreur" role="alert">${esc(etat.erreurPanneau)}</p>` : ''}
      <div><h2 tabindex="-1">${esc(s.nom)}</h2><span class="sous-titre">${esc([ville, b?.nom_affiche].filter((x, i, l) => x && l.indexOf(x) === i).join(' · ') || 'Commune non renseignée')}</span></div>
      <form class="sv-etape${retard ? ' sv-etape-retard' : ''}" data-action="etape" novalidate>
        <div class="sv-etape-haut">${pastille(s.statut)}${retard ? '<span class="sv-en-retard">Relance en retard</span>' : ''}</div>
        <label class="sv-champ">Statut<select name="statut">${options(STATUTS.map((x) => [x.code, x.libelle]), s.statut)}</select></label>
        <div class="sv-deux">
          <label class="sv-champ">Prochaine relance<input type="date" name="prochaine_relance" value="${esc(s.prochaine_relance || '')}"></label>
          <label class="sv-champ">Action prévue<input name="action_prevue" maxlength="200" value="${esc(s.action_prevue || '')}"></label>
        </div>
        <div class="sv-actions"><button type="submit" class="bouton bouton-petit"${etat.occupe ? ' disabled' : ''}>Enregistrer l'étape</button>
          <button type="button" class="bouton bouton-secondaire bouton-petit" data-action="noter">${icon('ajouter', 16)}Noter un échange</button></div>
      </form>
      ${etat.sousMode === 'echange' ? htmlFormEchange(s) : ''}
      ${s.statut === 'partenaire' || (s.engagements || []).length ? htmlEngagements(s) : ''}
      ${vueCh.htmlChantiersDuContact(etat.ch, s, etat)}
      <div class="rubrique rubrique-contacts"><strong>Interlocuteur</strong>${contact || '<span>Non renseigné</span>'}</div>
      ${s.secteur ? `<div class="rubrique"><strong>Secteur ou métier</strong><span>${esc(s.secteur)}</span></div>` : ''}
      <div class="rubrique"><strong>Rattachement régional</strong><span>${esc(RATTACHEMENTS[s.rattachement] || 'Non renseigné')}</span></div>
      ${s.note ? `<div class="rubrique"><strong>Note</strong><span class="sv-note">${esc(s.note)}</span></div>` : ''}
      ${s.siret ? `<div class="rubrique rubrique-contacts"><strong>Entreprise</strong><span>SIRET ${esc(s.siret)}</span><a href="https://annuaire-entreprises.data.gouv.fr/etablissement/${esc(s.siret)}" target="_blank" rel="noopener">Fiche sur l'Annuaire des entreprises</a></div>` : ''}
      ${s.structure_id ? '<p class="petite-note">Fiche liée à une structure de la carte (thème Structures).</p>' : ''}
      <section class="sv-journal" aria-labelledby="titre-journal">
        <h3 id="titre-journal">Journal des échanges</h3>
        ${htmlJournal()}
      </section>
      <div class="fiche-actions sv-actions-bas">
        <button type="button" class="bouton bouton-secondaire bouton-petit" data-action="modifier">Modifier les informations</button>
        ${etat.confirmer === 'suivi'
    ? '<span class="sv-confirmer"><span>Le contact et tout son journal seront effacés.</span><button type="button" class="bouton bouton-danger bouton-petit" data-action="supprimer-oui">Confirmer</button><button type="button" class="bouton bouton-secondaire bouton-petit" data-action="supprimer-non">Garder</button></span>'
    : '<button type="button" class="bouton bouton-danger bouton-petit" data-action="supprimer">Ne plus suivre</button>'}
      </div>`;
  }

  function htmlEngagements(s) {
    const l = s.engagements || [];
    return `<div class="rubrique sv-rubrique-carnet"><strong>Ce qu'il accepte</strong>
      ${l.length ? `<ul class="sv-puces">${l.map((k) => `<li>${esc(ENGAGEMENT[k] || k)}</li>`).join('')}</ul>` : '<span class="sv-a-renseigner">À renseigner.</span>'}
      ${s.metiers_concernes ? `<span><b>${s.type_contact === 'logement' ? 'Logements concernés' : 'Métiers concernés'} :</b> ${esc(s.metiers_concernes)}</span>` : ''}
      ${s.conditions ? `<span><b>Conditions :</b> ${esc(s.conditions)}</span>` : ''}
      <button type="button" class="bouton bouton-secondaire bouton-petit" data-action="engagements">${l.length || s.metiers_concernes || s.conditions ? 'Modifier' : 'Renseigner'}</button></div>`;
  }

  function htmlFormEngagements(s) {
    const choix = s.engagements || [];
    const propres = ENGAGEMENTS[s.type_contact] || [];
    // Cases du type du contact, plus celles déjà cochées d'un autre type (pour ne rien perdre si le type a changé).
    const autres = choix.filter((k) => !propres.some(([c]) => c === k)).map((k) => [k, ENGAGEMENT[k] || k]);
    const logement = s.type_contact === 'logement';
    return `
      ${hautPanneau('<span class="sur-titre">Carnet des partenaires</span>')}
      ${etat.message ? `<p class="message-ok">${esc(etat.message)}</p>` : ''}
      ${etat.erreurPanneau ? `<p class="message-erreur" role="alert">${esc(etat.erreurPanneau)}</p>` : ''}
      <div><h2 tabindex="-1">${esc(s.nom)}</h2><span class="sous-titre">Ce qu'il accepte concrètement</span></div>
      <form class="form-fiche sv-form" data-action="enregistrer-engagements" novalidate>
        ${bloc('resultat', 'Accepte de…', etiquettesChoix('engagements', [...propres, ...autres], choix), 'sv-bloc-vert')}
        <label class="sv-champ">${logement ? 'Types de logement concernés' : 'Métiers concernés'}<input name="metiers_concernes" maxlength="300" value="${esc(s.metiers_concernes || '')}" placeholder="${logement ? 'Ex. : T1-T2 à Narbonne' : 'Ex. : maçon, agent d\'entretien'}"></label>
        <label class="sv-champ">Conditions<textarea name="conditions" maxlength="500" placeholder="${logement ? 'Ex. : garant demandé, ressources minimales' : 'Ex. : niveau de français A2, permis B, horaires décalés'}">${esc(s.conditions || '')}</textarea></label>
        <p class="petite-note">${esc(RAPPEL)}</p>
        <div class="sv-actions">
          <button type="submit" class="bouton bouton-petit"${etat.occupe ? ' disabled' : ''}>${etat.occupe ? 'Enregistrement…' : 'Enregistrer'}</button>
          <button type="button" class="bouton bouton-secondaire bouton-petit" data-action="annuler-sous">Annuler</button>
        </div>
      </form>`;
  }

  function htmlJournal() {
    if (!etat.echanges) return '<p class="vide">Chargement…</p>';
    if (!etat.echanges.length) return '<p class="vide">Aucun échange noté.</p>';
    return `<ol class="sv-echanges">${etat.echanges.map((e) => `
      <li>
        <div class="sv-echange-haut"><strong>${esc(dateLongue(e.date_echange))}</strong><span class="etiquette">${esc(MOYENS[e.moyen] || e.moyen)}</span>${e.interlocuteur ? `<span class="aide">${esc(e.interlocuteur)}</span>` : ''}</div>
        ${e.objet ? `<p><b>Objet :</b> ${esc(e.objet)}</p>` : ''}
        ${e.resultat ? `<p><b>Résultat :</b> ${esc(e.resultat)}</p>` : ''}
        ${e.suite ? `<p><b>Suite :</b> ${esc(e.suite)}</p>` : ''}
        ${(e.aboutissements || []).length ? `<ul class="sv-puces">${e.aboutissements.map((k) => `<li>${esc(ABOUTISSEMENT[k] || k)}</li>`).join('')}</ul>` : ''}
        ${etat.confirmer === `echange:${e.id}`
    ? `<span class="sv-confirmer"><button type="button" class="bouton bouton-danger bouton-petit" data-action="effacer-echange-oui" data-id="${esc(e.id)}">Effacer cet échange</button><button type="button" class="bouton bouton-secondaire bouton-petit" data-action="effacer-echange-non">Garder</button></span>`
    : `<button type="button" class="sv-lien-discret" data-action="effacer-echange" data-id="${esc(e.id)}">Effacer</button>`}
      </li>`).join('')}</ol>`;
  }

  function htmlFormEchange(s) {
    const p = proposition(s.statut);
    return `
      <form class="form-fiche sv-form sv-form-echange" data-action="echange" novalidate>
        <h3>Noter un échange</h3>
        ${bloc('appel', "L'échange", `
          ${choixBoutons('moyen', 'Moyen', Object.entries(MOYENS), 'appel')}
          <div class="sv-deux">
            <label class="sv-champ">Date<input type="date" name="date_echange" required value="${esc(aujourdHui())}"></label>
            <label class="sv-champ">Interlocuteur<input name="interlocuteur" maxlength="200" value="${esc([s.interlocuteur_nom, s.interlocuteur_fonction].filter(Boolean).join(', '))}"></label>
          </div>
          <label class="sv-champ">Objet<input name="objet" maxlength="300" placeholder="Ex. : présentation d'AGIR, proposition d'immersion"></label>`, 'sv-bloc-bleu')}
        ${bloc('resultat', "Ce qui en est sorti", `
          <label class="sv-champ">Résultat<textarea name="resultat" maxlength="1000" placeholder="Ce qui a été dit, convenu, refusé…"></textarea></label>
          <div class="sv-champ sv-sans-libelle"><span>A abouti à… (facultatif)</span>${etiquettesChoix('aboutissements', ABOUTISSEMENTS)}</div>
          <p class="petite-note">${esc(RAPPEL)}</p>`, 'sv-bloc-vert sv-aboutissements')}
        ${bloc('suite', 'La suite', `
          <label class="sv-champ">Suite à donner<input name="suite" maxlength="300"></label>
          <label class="sv-champ">Statut<select name="statut" data-proposer>${options(STATUTS.map((x) => [x.code, x.libelle]), s.statut)}</select></label>
          <div class="sv-deux">
            <label class="sv-champ">Prochaine relance<input type="date" name="prochaine_relance" value="${esc(p.relance)}"></label>
            <label class="sv-champ">Action prévue<input name="action_prevue" maxlength="200" value="${esc(p.action)}"></label>
          </div>`, 'sv-bloc-ocre')}
        <div class="sv-actions">
          <button type="submit" class="bouton bouton-petit"${etat.occupe ? ' disabled' : ''}>${etat.occupe ? 'Enregistrement…' : 'Enregistrer l\'échange'}</button>
          <button type="button" class="bouton bouton-secondaire bouton-petit" data-action="annuler-sous">Annuler</button>
        </div>
      </form>`;
  }

  // Formulaire d'ajout (s = null) ou de modification d'un contact.
  function htmlFormContact(s) {
    const v = s || etat.brouillon || {};
    const statut = v.statut || 'a_contacter';
    const p = s ? { relance: s.prochaine_relance || '', action: s.action_prevue || '' } : proposition(statut);
    const champ = (nom, libelle, attrs = '') => `<label class="sv-champ">${libelle}<input name="${nom}" value="${esc(v[nom] || '')}" ${attrs}></label>`;
    return `
      ${hautPanneau(`<span class="sur-titre">${s ? 'Modifier le contact' : 'Nouveau contact'}</span>`)}
      ${etat.erreurPanneau ? `<p class="message-erreur" role="alert">${esc(etat.erreurPanneau)}</p>` : ''}
      <form class="form-fiche sv-form" data-action="${s ? 'enregistrer-contact' : 'ajouter-contact'}" novalidate>
        ${bloc('qui', 'Qui ?', `
          ${choixBoutons('type_contact', 'Type', Object.entries(TYPES_COURTS).map(([k, l]) => [k, l, couleurType(k)]), v.type_contact || 'entreprise')}
          ${champ('nom', 'Nom *', 'required maxlength="200" placeholder="Entreprise, structure, agence, OPCO…"')}
          <div class="sv-deux">
            <label class="sv-champ">Commune<select name="commune_insee">${options(communes, v.commune_insee || '', 'Non renseignée')}</select></label>
            <label class="sv-champ">Rattachement régional<select name="rattachement">${options(Object.entries(RATTACHEMENTS), v.rattachement || '', 'Non renseigné')}</select></label>
          </div>
          ${champ('secteur', 'Secteur ou métier', 'maxlength="200"')}`, 'sv-bloc-bleu')}
        ${bloc('contact', "L'interlocuteur", `
          <div class="sv-deux">
            ${champ('interlocuteur_nom', 'Nom', 'maxlength="120"')}
            ${champ('interlocuteur_fonction', 'Fonction', 'maxlength="120" placeholder="Ex. : responsable RH"')}
            ${champ('telephone', 'Téléphone', 'type="tel" maxlength="40"')}
            ${champ('courriel', 'Courriel', 'type="email" maxlength="200"')}
          </div>`, 'sv-bloc-violet')}
        ${s ? '' : bloc('suite', 'La suite', `
          <label class="sv-champ">Statut<select name="statut" data-proposer>${options(STATUTS.map((x) => [x.code, x.libelle]), statut)}</select></label>
          <div class="sv-deux">
            <label class="sv-champ">Prochaine relance<input type="date" name="prochaine_relance" value="${esc(p.relance)}"></label>
            <label class="sv-champ">Action prévue<input name="action_prevue" maxlength="200" value="${esc(p.action)}"></label>
          </div>`, 'sv-bloc-ocre')}
        ${bloc('note', 'Note', `<label class="sv-champ"><span class="visuellement-cache">Note</span><textarea name="note" maxlength="1000">${esc(v.note || '')}</textarea></label>
          <p class="petite-note">${esc(RAPPEL)}</p>`, 'sv-bloc-gris')}
        <div class="sv-actions">
          <button type="submit" class="bouton bouton-petit"${etat.occupe ? ' disabled' : ''}>${etat.occupe ? 'Enregistrement…' : s ? 'Enregistrer' : 'Ajouter au suivi'}</button>
          <button type="button" class="bouton bouton-secondaire bouton-petit" data-action="${s ? 'annuler-sous' : 'fermer'}">Annuler</button>
        </div>
      </form>`;
  }

  function htmlDelais() {
    const d = lireDelais();
    return `
      ${hautPanneau('<span class="sur-titre">Délais des relances</span>')}
      <p class="aide">Quand vous changez le statut d'un contact, la prochaine relance est proposée à ce délai. Vous pouvez toujours changer la date à la main. Réglage gardé dans ce navigateur.</p>
      ${etat.message ? `<p class="message-ok">${esc(etat.message)}</p>` : ''}
      ${etat.erreurPanneau ? `<p class="message-erreur" role="alert">${esc(etat.erreurPanneau)}</p>` : ''}
      <form class="form-fiche sv-form" data-action="delais" novalidate>
        ${STATUTS.filter((s) => d[s.code][0]).map((s) => `<label class="sv-champ sv-delai">${esc(s.libelle)}<span><input type="number" name="${s.code}" min="1" max="730" step="1" inputmode="numeric" value="${d[s.code][0]}"> jours</span><small>${esc(d[s.code][1])}</small></label>`).join('')}
        <div class="sv-actions">
          <button type="submit" class="bouton bouton-petit">Enregistrer</button>
          <button type="button" class="bouton bouton-secondaire bouton-petit" data-action="delais-defaut">Revenir aux délais d'origine</button>
        </div>
      </form>`;
  }

  function hautPanneau(gauche) {
    return `<div class="fiche-haut">${gauche}<button type="button" class="bouton-fermer" data-action="fermer" aria-label="Fermer">${icon('fermer', 16)}</button></div>`;
  }

  return {
    html,
    monter(racine) {
      let detruit = false;
      const zAFaire = racine.querySelector('.sv-afaire');
      const zListe = racine.querySelector('.sv-liste');
      const zPanneau = racine.querySelector('.sv-panneau');
      const zMessage = racine.querySelector('.sv-message');

      // Adresse de la page : garde le contact ouvert (lien direct depuis la carte), sans recharger la page.
      function adresse() {
        const p = etat.panneau;
        const h = p?.mode === 'fiche' ? `#/prospection?id=${encodeURIComponent(p.id)}` : p?.mode === 'ajout' ? '#/prospection?nouveau=1'
          : p?.mode === 'chantier' ? `#/prospection?chantier=${encodeURIComponent(p.id)}` : etat.onglet === 'chantiers' ? '#/prospection?chantiers=1' : etat.onglet === 'carnet' ? '#/prospection?carnet=1' : etat.onglet === 'bilan' ? '#/prospection?bilan=1' : etat.onglet === 'guide' ? '#/prospection?guide=1' : etat.onglet === 'agenda' ? '#/prospection?agenda=1' : '#/prospection';
        if (location.hash !== h) history.replaceState(null, '', h);
      }
      function majListe() {
        if (detruit) return;
        zAFaire.innerHTML = htmlAFaire();
        // La liste est redessinée sauf la barre de filtres en cours de frappe (le curseur reste dans le champ).
        const actif = document.activeElement;
        const garder = actif && zListe.contains(actif) && actif.name === 'texte' ? { pos: actif.selectionStart } : null;
        zListe.innerHTML = htmlListe();
        if (garder) { const c = zListe.querySelector('input[name="texte"]'); c.focus(); try { c.setSelectionRange(garder.pos, garder.pos); } catch { /* champ sans sélection */ } }
      }
      function majPanneau(focus = false) {
        if (detruit) return;
        const p = etat.panneau;
        zPanneau.hidden = !p;
        racine.querySelector('.page-suivi').classList.toggle('sv-avec-panneau', Boolean(p));
        if (!p) { zPanneau.innerHTML = ''; adresse(); return; }
        if (p.mode === 'chantier') {
          const ch = (etat.ch.liste || []).find((c) => c.id === p.id) || null;
          zPanneau.innerHTML = !etat.ch.liste && !etat.ch.erreur ? `${hautPanneau('Chantier')}<p class="vide">Chargement…</p>` : vueCh.htmlFiche(etat.ch, ch, suivisParId(), { ...etat, erreurPanneau: etat.erreurPanneau || etat.ch.erreur });
        } else if (p.mode === 'chantier-ajout') zPanneau.innerHTML = vueCh.htmlForm(etat.ch, null, etat);
        else zPanneau.innerHTML = p.mode === 'fiche' ? htmlFiche() : p.mode === 'ajout' ? htmlFormContact(null) : htmlDelais();
        monterChamps();
        adresse();
        if (focus) (zPanneau.querySelector('h2, input[name="nom"], input') || zPanneau).focus?.();
      }
      // Champs « tapez les lettres » du panneau des chantiers : métier (formulaire) et contact à rattacher (fiche).
      const liensMetiers = { liens: null, apps: null, options: null };
      function optionsMetier() {
        if (liensMetiers.options) return liensMetiers.options;
        const l = liensMetiers.liens;
        if (!l) return [];
        const bmo = [...metiersBmo.values()].filter((m) => l.metierRomes.get(m.code)?.length).sort((a, b) => a.libelle.localeCompare(b.libelle, 'fr'))
          .map((m) => ({ valeur: m.code, libelle: m.libelle, prioritaire: true, detail: 'Famille de métiers (BMO)', motsCles: (l.metierRomes.get(m.code) || []).map((r) => r.libelle).join(' ') }));
        const apps = (liensMetiers.apps || []).map((a) => ({ valeur: `a:${a.ogr}`, libelle: a.libelle, detail: `Fiche ROME ${a.rome}` }));
        const liste = [...bmo, ...apps];
        if (liensMetiers.apps) liensMetiers.options = liste;
        return liste;
      }
      function metierDe(v) {
        const l = liensMetiers.liens;
        if (!v || !l) return null;
        if (v.startsWith('a:')) {
          const a = (liensMetiers.apps || []).find((x) => x.ogr === v.slice(2));
          return a ? { libelle: a.libelle, fap_code: l.romeMetiers.get(a.rome)?.[0] || null, appellation_ogr: a.ogr, romes: [a.rome] } : null;
        }
        const m = metiersBmo.get(v);
        return m ? { libelle: m.libelle, fap_code: m.code, appellation_ogr: null, romes: (l.metierRomes.get(v) || []).map((r) => r.code) } : null;
      }
      function monterChamps() {
        const zm = zPanneau.querySelector('#ch-metier-champ');
        if (zm) {
          const champ = creerChampListe(zm, {
            id: 'ch-metier', libelle: 'Métier', placeholder: 'Métier : tapez (ex. maçon, aide à domicile)', max: 10,
            videTexte: liensMetiers.liens ? 'Aucun métier trouvé : essayez un autre mot' : 'Chargement des métiers…',
            options: optionsMetier,
            surChoix: (v) => {
              etat.ch.metier = v ? metierDe(v) : null;
              const info = zPanneau.querySelector('.ch-metier-choisi');
              if (info) info.remove();
              const m = etat.ch.metier;
              if (m) zm.insertAdjacentHTML('afterend', `<small class="ch-metier-choisi">Choisi : ${esc(m.libelle)}${m.romes.length ? ` (fiche${m.romes.length > 1 ? 's' : ''} ROME ${esc(m.romes.join(', '))})` : ''}</small>`);
            }
          });
          // Valeur déjà choisie : affichée dans le champ (le libellé suffit, la valeur est gardée dans etat.ch.metier).
          const m = etat.ch.metier;
          if (m) { const c = zm.querySelector('input'); c.value = m.libelle; zm.querySelector('.champ-liste-effacer').hidden = false; }
          if (!liensMetiers.liens) chargerLiensMetiers().then((l) => { liensMetiers.liens = l; liensMetiers.options = null; }).catch(() => {});
          if (!liensMetiers.apps) chargerAppellations().then((a) => { liensMetiers.apps = a; liensMetiers.options = null; }).catch(() => {});
        }
        const zr = zPanneau.querySelector('#ch-rattacher-champ');
        if (zr && etat.panneau?.mode === 'chantier') {
          const chId = etat.panneau.id;
          creerChampListe(zr, {
            id: 'ch-rattacher', libelle: 'Contact à rattacher', placeholder: 'Nom du contact : tapez les premières lettres', max: 10,
            videTexte: 'Aucun contact de ce nom (ou déjà rattaché)',
            options: () => {
              const deja = new Set(vueCh.idsDe(etat.ch, chId));
              return (etat.suivis || []).filter((x) => !deja.has(x.id)).sort((a, b) => a.nom.localeCompare(b.nom, 'fr'))
                .map((x) => ({ valeur: x.id, libelle: x.nom, detail: [TYPES_COURTS[x.type_contact], idx.nomCommune.get(x.commune_insee), STATUT[x.statut]?.libelle].filter(Boolean).join(' · '), motsCles: x.secteur || '' }));
            },
            surChoix: (v) => { if (v) lierContact(chId, v); }
          });
        }
      }
      async function lierContact(chantierId, suiviId) {
        etat.erreurPanneau = ''; etat.message = '';
        try {
          const l = await rattacher(chantierId, suiviId);
          etat.ch.liens = [...etat.ch.liens, l];
          const s = (etat.suivis || []).find((x) => x.id === suiviId);
          etat.message = `« ${s?.nom || 'Contact'} » rattaché au chantier.`;
        } catch (e) { etat.erreurPanneau = e.message; }
        etat.sousMode = '';
        majPanneau(); majListe();
      }
      // Chantiers et rattachements ; les échanges (pour l'avancement) à la demande.
      async function chargerChantiers() {
        try {
          const [l, r] = await Promise.all([listerChantiers(), listerRattachements()]);
          Object.assign(etat.ch, { liste: l, liens: r, erreur: '' });
        } catch (e) { Object.assign(etat.ch, { erreur: e.message, liste: etat.ch.liste }); }
      }
      async function chargerEchangesChantiers() {
        try { etat.ch.echanges = await listerTousEchanges(); } catch { etat.ch.echanges = etat.ch.echanges || []; }
        if (etat.onglet === 'chantiers') majListe();
        if (etat.panneau?.mode === 'chantier') majPanneau();
      }
      const ouvrirChantier = (id) => {
        Object.assign(etat, { panneau: { mode: 'chantier', id }, fiche: null, echanges: null, sousMode: '', confirmer: '', erreurPanneau: '', message: '' });
        majPanneau(true); majListe();
        if (window.matchMedia('(max-width: 760px)').matches) window.scrollTo(0, 0);
        if (!etat.ch.echanges) chargerEchangesChantiers();
      };
      function remplacerChantier(c) {
        etat.ch.liste = [...(etat.ch.liste || []).filter((x) => x.id !== c.id), c];
      }
      // Lecture et contrôle du formulaire de chantier ; renvoie { champs } ou { erreur }.
      function lireChantier(f) {
        const fd = new FormData(f);
        const v = Object.fromEntries(fd.entries());
        const type = v.type_chantier || 'emploi';
        const t = TYPES_CHANTIER[type];
        const brouillon = { ...v, bassins: fd.getAll('bassins') };
        etat.ch.brouillon = brouillon;
        if (!(v.intitule || '').trim()) return { erreur: "Indiquez l'intitulé du chantier." };
        const n = Number(v.cible_nombre);
        if (!Number.isInteger(n) || n < 1 || n > 500) return { erreur: 'Nombre visé : un nombre entier entre 1 et 500.' };
        if (v.echeance && v.date_debut && v.echeance < v.date_debut) return { erreur: "L'échéance doit tomber après la date de début." };
        const m = t.metier ? etat.ch.metier : null;
        return {
          champs: {
            type_chantier: type, intitule: v.intitule, priorite: v.priorite || 'moyenne', bassins: brouillon.bassins,
            metier_libelle: m?.libelle || null, fap_code: m?.fap_code || null, appellation_ogr: m?.appellation_ogr || null, romes: m?.romes || [],
            typologie: t.typologie ? v.typologie || null : null, theme: t.theme ? v.theme || null : null,
            cible_nombre: n, cible_unite: v.cible_unite || t.unite, date_debut: v.date_debut || isoJour(), echeance: v.echeance || null, note: v.note
          }
        };
      }
      function annoncer(t) { zMessage.innerHTML = t ? `<p class="message-ok">${esc(t)}</p>` : ''; }

      async function charger() {
        try {
          const [s, d] = await Promise.all([listerSuivis(), derniersEchanges(), chargerChantiers()]);
          etat.suivis = s; etat.derniers = d; etat.erreur = '';
        } catch (e) { etat.erreur = e.message; etat.suivis = etat.suivis || null; }
        majListe();
        if (etat.panneau?.mode === 'chantier') majPanneau();
      }
      async function ouvrirFiche(id) {
        Object.assign(etat, { panneau: { mode: 'fiche', id }, fiche: (etat.suivis || []).find((s) => s.id === id) || null, echanges: null, sousMode: '', confirmer: '', erreurPanneau: '', message: '' });
        majPanneau(true); majListe();
        if (window.matchMedia('(max-width: 760px)').matches) window.scrollTo(0, 0);
        try {
          const [s, ech] = await Promise.all([etat.fiche ? Promise.resolve(etat.fiche) : lireSuivi(id), listerEchanges(id)]);
          if (etat.panneau?.id !== id) return;
          if (!s) { etat.erreurPanneau = 'Ce contact n\'est plus dans votre suivi.'; etat.fiche = null; }
          else { etat.fiche = s; etat.echanges = ech; }
        } catch (e) { etat.erreurPanneau = e.message; etat.echanges = etat.echanges || []; }
        majPanneau();
      }
      // Bilan : tous les échanges et les objectifs, relus à chaque ouverture de l'onglet.
      async function chargerBilan() {
        Object.assign(etat.bilan, { erreur: '', messageObjectifs: '' });
        try {
          const [ech, obj] = await Promise.all([listerTousEchanges(), lireObjectifs()]);
          Object.assign(etat.bilan, { echanges: ech, objectifs: obj });
        } catch (e) { etat.bilan.erreur = e.message; etat.bilan.echanges = etat.bilan.echanges || []; }
        if (etat.onglet === 'bilan') majListe();
      }
      // Agenda : les échanges déjà faits (en gris), relus à chaque ouverture de l'onglet.
      async function chargerAgenda() {
        try { etat.agenda.echanges = await listerTousEchanges(); } catch { etat.agenda.echanges = etat.agenda.echanges || []; }
        if (etat.onglet === 'agenda') majListe();
      }
      function fermer() {
        Object.assign(etat, { panneau: null, fiche: null, echanges: null, sousMode: '', confirmer: '', erreurPanneau: '', message: '', brouillon: null });
        Object.assign(etat.ch, { brouillon: null, metier: null });
        majPanneau(); majListe();
      }
      function remplacer(s) {
        etat.suivis = [...(etat.suivis || []).filter((x) => x.id !== s.id), s];
        if (etat.fiche?.id === s.id) etat.fiche = s;
      }
      const lire = (f) => Object.fromEntries(new FormData(f).entries());
      // Contact devenu partenaire sans rien de noté dans le carnet : on propose tout de suite de le renseigner.
      function nouveauPartenaire(s) {
        if (s.statut === 'partenaire' && !(s.engagements || []).length && !s.metiers_concernes && !s.conditions) {
          etat.sousMode = 'engagements';
          etat.message = 'Contact passé en « Partenaire » : notez ce qu\'il accepte concrètement (vous pourrez le faire plus tard).';
        }
      }

      // Contrôles du formulaire de contact ; renvoie un message d'erreur ou ''.
      function controler(v) {
        if (!(v.nom || '').trim()) return 'Indiquez le nom du contact.';
        if (v.courriel && !COURRIEL.test(v.courriel.trim())) return 'Le courriel ne semble pas valide (exemple : nom@domaine.fr).';
        return '';
      }

      async function envoyer(f) {
        const action = f.dataset.action;
        if (action === 'filtrer' || action === 'filtrer-carnet' || action === 'periode' || action === 'filtrer-chantiers') return;
        if (etat.occupe) return;
        const v = lire(f);
        if (action === 'objectifs') {
          const o = {};
          for (const [k, max] of [['contacts_semaine', 100], ['echanges_semaine', 200], ['partenaires_mois', 100]]) {
            const brut = (v[k] ?? '').trim();
            const n = brut === '' ? null : Number(brut);
            if (n != null && (!Number.isInteger(n) || n < 0 || n > max)) { etat.bilan.messageObjectifs = `Un nombre entier entre 0 et ${max}, ou vide.`; etat.bilan.ouvrirObjectifs = true; return majListe(); }
            o[k] = n;
          }
          try {
            etat.bilan.objectifs = await enregistrerObjectifs(o, etat.bilan.objectifs);
            etat.bilan.messageObjectifs = 'Objectifs enregistrés.';
          } catch (e) { etat.bilan.messageObjectifs = e.message; }
          etat.bilan.ouvrirObjectifs = true;
          return majListe();
        }
        etat.erreurPanneau = ''; etat.message = '';
        try {
          if (action === 'ajouter-chantier' || action === 'enregistrer-chantier') {
            const r = lireChantier(f);
            if (r.erreur) { etat.erreurPanneau = r.erreur; majPanneau(); zPanneau.querySelector('[role="alert"]')?.scrollIntoView({ block: 'nearest' }); return; }
            etat.occupe = true; majPanneau();
            const c = action === 'ajouter-chantier' ? await ajouterChantier({ ...r.champs, origine: 'manuel', statut: 'actif' }) : await modifierChantier(etat.panneau.id, r.champs);
            remplacerChantier(c);
            Object.assign(etat.ch, { brouillon: null, metier: null });
            etat.occupe = false;
            if (action === 'ajouter-chantier') { etat.onglet = 'chantiers'; ouvrirChantier(c.id); etat.message = 'Chantier créé. Rattachez-y maintenant les contacts de votre suivi.'; majPanneau(); return; }
            Object.assign(etat, { sousMode: '', message: 'Chantier enregistré.' });
            majPanneau(); majListe();
            return;
          }
          if (action === 'rattacher-contact') {
            if (!v.chantier_id) { etat.erreurPanneau = 'Choisissez un chantier.'; return majPanneau(); }
            return lierContact(v.chantier_id, etat.fiche.id);
          }
          if (action === 'ajouter-contact') {
            etat.brouillon = v;
            const err = controler(v);
            if (err) { etat.erreurPanneau = err; return majPanneau(); }
            etat.occupe = true; majPanneau();
            const s = await ajouterSuivi({ ...v, rattachement: v.rattachement || null, commune_insee: v.commune_insee || null, prochaine_relance: v.prochaine_relance || null });
            etat.occupe = false; etat.brouillon = null;
            remplacer(s);
            annoncer(`« ${s.nom} » ajouté au suivi.`);
            await ouvrirFiche(s.id);
            return;
          }
          if (action === 'enregistrer-contact') {
            const err = controler(v);
            if (err) { etat.erreurPanneau = err; return majPanneau(); }
            etat.occupe = true; majPanneau();
            const s = await modifierSuivi(etat.fiche.id, { ...v, rattachement: v.rattachement || null, commune_insee: v.commune_insee || null });
            remplacer(s);
            Object.assign(etat, { occupe: false, sousMode: '', message: 'Informations enregistrées.' });
            majPanneau(); majListe();
            return;
          }
          if (action === 'enregistrer-engagements') {
            etat.occupe = true; majPanneau();
            const s = await modifierSuivi(etat.fiche.id, { engagements: new FormData(f).getAll('engagements'), metiers_concernes: v.metiers_concernes, conditions: v.conditions });
            remplacer(s);
            Object.assign(etat, { occupe: false, sousMode: '', message: 'Carnet mis à jour.' });
            majPanneau(); majListe();
            return;
          }
          if (action === 'etape') {
            etat.occupe = true;
            const s = await modifierSuivi(etat.fiche.id, { statut: v.statut, prochaine_relance: v.prochaine_relance || null, action_prevue: v.action_prevue });
            remplacer(s);
            Object.assign(etat, { occupe: false, message: 'Étape enregistrée.' });
            nouveauPartenaire(s);
            majPanneau(); majListe();
            return;
          }
          if (action === 'echange') {
            if (!v.date_echange) { etat.erreurPanneau = 'Indiquez la date de l\'échange.'; return majPanneau(); }
            etat.occupe = true; majPanneau();
            const id = etat.fiche.id;
            await ajouterEchange({ suivi_id: id, date_echange: v.date_echange, moyen: v.moyen, interlocuteur: v.interlocuteur, objet: v.objet, resultat: v.resultat, suite: v.suite, aboutissements: new FormData(f).getAll('aboutissements') });
            etat.bilan.echanges = null; // le bilan sera relu
            etat.agenda.echanges = null;
            etat.ch.echanges = null;
            const s = await modifierSuivi(id, { statut: v.statut, prochaine_relance: v.prochaine_relance || null, action_prevue: v.action_prevue });
            remplacer(s);
            etat.echanges = await listerEchanges(id);
            if (!etat.derniers.get(id) || etat.derniers.get(id) < v.date_echange) etat.derniers.set(id, v.date_echange);
            Object.assign(etat, { occupe: false, sousMode: '', message: 'Échange noté.' });
            nouveauPartenaire(s);
            majPanneau(); majListe();
            return;
          }
          if (action === 'delais') {
            const jours = {};
            for (const s of STATUTS) {
              if (!(s.code in v)) continue;
              const n = Number(v[s.code]);
              if (!Number.isInteger(n) || n < 1 || n > 730) { etat.erreurPanneau = `Délai pour « ${s.libelle} » : un nombre de jours entre 1 et 730.`; return majPanneau(); }
              jours[s.code] = n;
            }
            etat.message = enregistrerDelais(jours) ? 'Délais enregistrés.' : 'Ce navigateur ne permet pas de garder le réglage : délais d\'origine utilisés.';
            return majPanneau();
          }
        } catch (e) {
          etat.occupe = false;
          etat.erreurPanneau = e.message;
          majPanneau();
        }
      }

      const surClic = async (e) => {
        const o = e.target.closest('[data-ouvrir]');
        if (o) return ouvrirFiche(o.dataset.ouvrir);
        const cc = e.target.closest('[data-chantier]');
        if (cc) { etat.onglet = 'chantiers'; return ouvrirChantier(cc.dataset.chantier); }
        const ag = e.target.closest('[data-agenda]');
        if (ag) {
          const v = ag.dataset.agenda;
          const a = etat.agenda;
          if (v === 'prec' || v === 'suiv') a.ref = deplacer(a, v);
          else if (v === 'auj') a.ref = isoJour();
          else if (v === 'semaine' || v === 'mois') a.mode = v;
          else if (v.startsWith('jour:')) { a.ref = v.slice(5); a.mode = 'semaine'; }
          majListe();
          zListe.querySelector(`[data-agenda="${v.startsWith('jour:') ? 'semaine' : v}"]`)?.focus();
          return;
        }
        const gd = e.target.closest('[data-guide]');
        if (gd) {
          const v = gd.dataset.guide;
          etat.guide = /^\d+$/.test(v) ? Number(v) : v;
          majListe();
          zListe.querySelector('.sg-contenu h3')?.scrollIntoView({ block: 'nearest' });
          zListe.querySelector('.sg-actif')?.scrollIntoView({ block: 'nearest', inline: 'center' });
          return;
        }
        const og = e.target.closest('[data-onglet]');
        if (og) { etat.onglet = og.dataset.onglet; majListe(); adresse(); zListe.querySelector(`[data-onglet="${etat.onglet}"]`)?.focus(); if (etat.onglet === 'bilan') chargerBilan(); if (etat.onglet === 'agenda') chargerAgenda(); if (etat.onglet === 'chantiers' && !etat.ch.echanges) chargerEchangesChantiers(); return; }
        const a = e.target.closest('[data-action]');
        if (!a || a.tagName === 'FORM') return;
        const action = a.dataset.action;
        if (action === 'ajouter') { Object.assign(etat, { panneau: { mode: 'ajout' }, erreurPanneau: '', brouillon: null, message: '' }); majPanneau(true); majListe(); return; }
        if (action === 'delais') { Object.assign(etat, { panneau: { mode: 'delais' }, erreurPanneau: '', message: '' }); majPanneau(true); majListe(); return; }
        if (action === 'delais-defaut') { enregistrerDelais({}); etat.message = 'Délais d\'origine rétablis.'; return majPanneau(); }
        if (action === 'fermer') return fermer();
        if (action === 'nouveau-chantier') {
          Object.assign(etat, { panneau: { mode: 'chantier-ajout' }, erreurPanneau: '', message: '', sousMode: '', confirmer: '' });
          Object.assign(etat.ch, { brouillon: null, metier: null });
          majPanneau(true); majListe(); zPanneau.querySelector('input[name="intitule"]')?.focus(); return;
        }
        if (action === 'modifier-chantier') {
          const c = etat.ch.liste.find((x) => x.id === etat.panneau.id);
          etat.ch.metier = c?.metier_libelle ? { libelle: c.metier_libelle, fap_code: c.fap_code, appellation_ogr: c.appellation_ogr, romes: c.romes || [] } : null;
          etat.ch.brouillon = null;
          Object.assign(etat, { sousMode: 'modifier-chantier', message: '', erreurPanneau: '' }); majPanneau(); zPanneau.querySelector('input[name="intitule"]')?.focus(); return;
        }
        if (action === 'statut-chantier') {
          try {
            const c = await modifierChantier(etat.panneau.id, { statut: a.dataset.statut });
            remplacerChantier(c);
            etat.message = { atteint: 'Chantier marqué comme atteint.', en_pause: 'Chantier mis en pause.', actif: 'Chantier remis en cours.', abandonne: 'Chantier abandonné (il reste visible dans le filtre « Abandonnés »).' }[c.statut] || '';
          } catch (err) { etat.erreurPanneau = err.message; }
          majPanneau(); majListe(); return;
        }
        if (action === 'supprimer-chantier') { etat.confirmer = 'chantier'; return majPanneau(); }
        if (action === 'supprimer-chantier-oui') {
          const c = etat.ch.liste.find((x) => x.id === etat.panneau.id);
          try {
            await supprimerChantier(c.id);
            etat.ch.liste = etat.ch.liste.filter((x) => x.id !== c.id);
            etat.ch.liens = etat.ch.liens.filter((l) => l.chantier_id !== c.id);
            fermer();
            annoncer(`Chantier « ${c.intitule} » supprimé.`);
          } catch (err) { etat.erreurPanneau = err.message; etat.confirmer = ''; majPanneau(); }
          return;
        }
        if (action === 'detacher') { etat.confirmer = `detacher:${a.dataset.id}`; return majPanneau(); }
        if (action === 'detacher-non') { etat.confirmer = ''; return majPanneau(); }
        if (action === 'detacher-oui') {
          const chId = etat.panneau.id;
          try {
            await detacher(chId, a.dataset.id);
            etat.ch.liens = etat.ch.liens.filter((l) => !(l.chantier_id === chId && l.suivi_id === a.dataset.id));
            Object.assign(etat, { confirmer: '', message: 'Contact détaché du chantier (il reste dans votre suivi).' });
          } catch (err) { etat.erreurPanneau = err.message; etat.confirmer = ''; }
          majPanneau(); majListe(); return;
        }
        if (action === 'rattacher') { Object.assign(etat, { sousMode: 'rattacher', message: '', erreurPanneau: '' }); majPanneau(); zPanneau.querySelector('select[name="chantier_id"]')?.focus(); return; }
        if (action === 'noter') { Object.assign(etat, { sousMode: 'echange', message: '', erreurPanneau: '' }); majPanneau(); zPanneau.querySelector('.sv-form-echange input[name="objet"]')?.focus(); return; }
        if (action === 'export-bilan') return exporterBilan(etat.suivis, etat.bilan);
        if (action === 'export-journal') return exporterJournal(etat.suivis, etat.bilan, idx);
        if (action === 'engagements') { Object.assign(etat, { sousMode: 'engagements', message: '', erreurPanneau: '' }); majPanneau(); return; }
        if (action === 'modifier') { Object.assign(etat, { sousMode: 'modifier', message: '', erreurPanneau: '' }); majPanneau(); zPanneau.querySelector('input[name="nom"]')?.focus(); return; }
        if (action === 'annuler-sous') { Object.assign(etat, { sousMode: '', erreurPanneau: '' }); return majPanneau(); }
        if (action === 'supprimer') { etat.confirmer = 'suivi'; return majPanneau(); }
        if (action === 'supprimer-non' || action === 'effacer-echange-non') { etat.confirmer = ''; return majPanneau(); }
        if (action === 'effacer-echange') { etat.confirmer = `echange:${a.dataset.id}`; return majPanneau(); }
        if (action === 'supprimer-oui') {
          const s = etat.fiche;
          try {
            await supprimerSuivi(s.id);
            etat.suivis = etat.suivis.filter((x) => x.id !== s.id);
            etat.derniers.delete(s.id);
            etat.ch.liens = etat.ch.liens.filter((l) => l.suivi_id !== s.id);
            fermer();
            annoncer(`« ${s.nom} » retiré du suivi.`);
          } catch (err) { etat.erreurPanneau = err.message; etat.confirmer = ''; majPanneau(); }
          return;
        }
        if (action === 'effacer-echange-oui') {
          try {
            await supprimerEchange(a.dataset.id);
            etat.echanges = etat.echanges.filter((x) => x.id !== a.dataset.id);
            etat.confirmer = ''; etat.message = 'Échange effacé.';
            const plusRecent = etat.echanges[0]?.date_echange;
            if (plusRecent) etat.derniers.set(etat.fiche.id, plusRecent); else etat.derniers.delete(etat.fiche.id);
            majPanneau(); majListe();
          } catch (err) { etat.erreurPanneau = err.message; etat.confirmer = ''; majPanneau(); }
        }
      };
      const surChangement = (e) => {
        const c = e.target;
        const f = c.form;
        if (!f) return;
        if (f.dataset.action === 'filtrer') { etat.filtre[c.name] = c.value; return majListe(); }
        if (f.dataset.action === 'filtrer-carnet') { etat.carnet[c.name] = c.value; return majListe(); }
        if (f.dataset.action === 'filtrer-chantiers') { etat.ch.filtre = c.value; return majListe(); }
        // Formulaire de chantier : le type montre ses champs et propose son unité ; l'unité affiche comment elle est comptée.
        if (f.classList.contains('ch-form')) {
          if (c.name === 'type_chantier') {
            const t = TYPES_CHANTIER[c.value];
            for (const z of f.querySelectorAll('[data-pour]')) z.hidden = !t[z.dataset.pour];
            const aide = f.querySelector('.ch-type-aide');
            if (aide) aide.textContent = LIBELLE_TYPE_LONG[c.value];
            if (f.cible_unite.dataset.uniteAuto === '1') f.cible_unite.value = t.unite;
          }
          if (c.name === 'cible_unite') f.cible_unite.dataset.uniteAuto = '0';
          if (c.name === 'type_chantier' || c.name === 'cible_unite') f.querySelector('.ch-unite-aide').textContent = UNITES[f.cible_unite.value][2];
          return;
        }
        if (f.dataset.action === 'periode') { etat.bilan[c.name] = c.value; etat.bilan.ouvrirObjectifs = false; return majListe(); }
        // Statut choisi : la prochaine relance et l'action sont proposées selon le délai réglé.
        if (c.name === 'statut' && (c.hasAttribute('data-proposer') || f.dataset.action === 'etape')) {
          const p = proposition(c.value);
          if (f.prochaine_relance) f.prochaine_relance.value = p.relance;
          if (f.action_prevue) f.action_prevue.value = p.action;
        }
      };
      const surSaisie = (e) => {
        const c = e.target;
        if (c.form?.dataset.action === 'filtrer' && c.name === 'texte') { etat.filtre.texte = c.value; majListe(); }
        if (c.form?.dataset.action === 'filtrer-carnet' && c.name === 'texte') { etat.carnet.texte = c.value; majListe(); }
      };
      const surEnvoi = (e) => { e.preventDefault(); envoyer(e.target); };
      const surTouche = (e) => { if (e.key === 'Escape' && etat.panneau) fermer(); };

      racine.addEventListener('click', surClic);
      racine.addEventListener('change', surChangement);
      racine.addEventListener('input', surSaisie);
      racine.addEventListener('submit', surEnvoi);
      document.addEventListener('keydown', surTouche);
      majListe();
      majPanneau();
      charger().then(() => { if (etat.panneau?.mode === 'fiche') ouvrirFiche(etat.panneau.id); if (etat.onglet === 'chantiers') chargerEchangesChantiers(); if (etat.onglet === 'bilan') chargerBilan(); if (etat.onglet === 'agenda') chargerAgenda(); });

      return () => {
        detruit = true;
        racine.removeEventListener('click', surClic);
        racine.removeEventListener('change', surChangement);
        racine.removeEventListener('input', surSaisie);
        racine.removeEventListener('submit', surEnvoi);
        document.removeEventListener('keydown', surTouche);
      };
    }
  };
}

