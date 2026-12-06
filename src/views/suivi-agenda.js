// Page « Prospection », onglet « Agenda » : les relances posées sur les jours (semaine ou mois),
// et les échanges déjà faits, en plus discret. Rien n'est envoyé vers un autre agenda.
import { esc, nombre } from '../lib/outils.js';
import { STATUT, COULEURS_TYPE, MOYENS, isoJour, ajouterJours } from '../lib/suivi.js';

const JOURS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
const JOURS_COURTS = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'];
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

const date = (iso) => new Date(`${iso}T12:00:00`);
const lundiDe = (iso) => ajouterJours(iso, -((date(iso).getDay() + 6) % 7));
const premierDuMois = (iso) => `${iso.slice(0, 7)}-01`;
const moisSuivant = (iso, n) => { const d = date(premierDuMois(iso)); d.setMonth(d.getMonth() + n); return isoJour(d); };
const jourFr = (iso) => { const d = date(iso); return `${d.getDate() === 1 ? '1er' : d.getDate()} ${MOIS[d.getMonth()]}`; };

// Déplacement : 'prec' / 'suiv' d'une semaine ou d'un mois.
export function deplacer(agenda, sens) {
  const n = sens === 'suiv' ? 1 : -1;
  return agenda.mode === 'mois' ? moisSuivant(agenda.ref, n) : ajouterJours(agenda.ref, 7 * n);
}

function parJour(suivis, echanges) {
  const relances = new Map();
  for (const s of suivis) {
    if (!s.prochaine_relance || s.statut === 'sans_suite') continue;
    if (!relances.has(s.prochaine_relance)) relances.set(s.prochaine_relance, []);
    relances.get(s.prochaine_relance).push(s);
  }
  for (const l of relances.values()) l.sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  const parId = new Map(suivis.map((s) => [s.id, s]));
  const faits = new Map();
  for (const e of echanges || []) {
    const s = parId.get(e.suivi_id);
    if (!s) continue;
    if (!faits.has(e.date_echange)) faits.set(e.date_echange, []);
    faits.get(e.date_echange).push({ ...e, s });
  }
  return { relances, faits };
}

const relance = (s, j) => `<button type="button" class="sa-relance${s.prochaine_relance < j ? ' sa-retard' : ''}" data-ouvrir="${esc(s.id)}" style="--t:${COULEURS_TYPE[s.type_contact] || '#5F665F'}">
    <strong>${esc(s.nom)}</strong><small>${esc(s.action_prevue || STATUT[s.statut]?.libelle || '')}</small></button>`;
const fait = (e) => `<button type="button" class="sa-fait" data-ouvrir="${esc(e.s.id)}"><span aria-hidden="true">✓</span> ${esc(MOYENS[e.moyen] || '')} · ${esc(e.s.nom)}</button>`;

export function htmlAgenda(suivis, agenda) {
  if (!suivis) return '<p class="vide">Chargement…</p>';
  const j = isoJour();
  const { relances, faits } = parJour(suivis, agenda.echanges);
  const retard = suivis.filter((s) => s.prochaine_relance && s.prochaine_relance < j && s.statut !== 'sans_suite').length;
  let titre;
  let corps;
  if (agenda.mode === 'mois') {
    const debut = premierDuMois(agenda.ref);
    const d0 = date(debut);
    titre = `${MOIS[d0.getMonth()]} ${d0.getFullYear()}`;
    const premier = lundiDe(debut);
    const fin = ajouterJours(moisSuivant(debut, 1), -1);
    const cases = [];
    for (let x = premier; x <= fin || cases.length % 7; x = ajouterJours(x, 1)) cases.push(x);
    corps = `<div class="sa-mois" role="grid" aria-label="${esc(titre)}">
      ${JOURS_COURTS.map((n) => `<div class="sa-entete" role="columnheader">${n}</div>`).join('')}
      ${cases.map((x) => {
    const r = relances.get(x) || [];
    const f = faits.get(x) || [];
    const hors = x.slice(0, 7) !== debut.slice(0, 7);
    return `<div class="sa-case${hors ? ' sa-hors' : ''}${x === j ? ' sa-auj' : ''}" role="gridcell">
          <button type="button" class="sa-num" data-agenda="jour:${x}" aria-label="Semaine du ${esc(jourFr(x))}">${date(x).getDate()}</button>
          ${r.slice(0, 3).map((s) => relance(s, j)).join('')}
          ${r.length > 3 ? `<button type="button" class="sa-plus" data-agenda="jour:${x}">+ ${nombre(r.length - 3)}</button>` : ''}
          ${r.length ? `<span class="sa-pastille" aria-hidden="true">${nombre(r.length)}</span>` : ''}
          ${f.length ? `<span class="sa-faits-nb">${nombre(f.length)} échange${f.length > 1 ? 's' : ''}</span>` : ''}
        </div>`;
  }).join('')}
    </div>`;
  } else {
    const lundi = lundiDe(agenda.ref);
    const jours = Array.from({ length: 7 }, (_, k) => ajouterJours(lundi, k));
    titre = `Semaine du ${jourFr(jours[0])} au ${jourFr(jours[6])} ${date(jours[6]).getFullYear()}`;
    corps = `<div class="sa-semaine">${jours.map((x, k) => {
      const r = relances.get(x) || [];
      const f = faits.get(x) || [];
      const weekend = k >= 5;
      return `<section class="sa-jour${x === j ? ' sa-auj' : ''}${weekend ? ' sa-weekend' : ''}${!r.length && !f.length ? ' sa-vide' : ''}" aria-label="${JOURS[k]} ${esc(jourFr(x))}">
        <h4><span>${JOURS[k]}</span> ${date(x).getDate()}${x === j ? ' <em>aujourd\'hui</em>' : ''}</h4>
        ${r.map((s) => relance(s, j)).join('')}
        ${f.map(fait).join('')}
        ${!r.length && !f.length ? '<p class="sa-rien">—</p>' : ''}
      </section>`;
    }).join('')}</div>`;
  }
  return `
    <h2 id="titre-liste" class="visuellement-cache">Agenda des relances</h2>
    <div class="sa-barre">
      <div class="sa-nav">
        <button type="button" class="bouton bouton-secondaire bouton-petit" data-agenda="prec" aria-label="${agenda.mode === 'mois' ? 'Mois précédent' : 'Semaine précédente'}">‹</button>
        <button type="button" class="bouton bouton-secondaire bouton-petit" data-agenda="auj">Aujourd'hui</button>
        <button type="button" class="bouton bouton-secondaire bouton-petit" data-agenda="suiv" aria-label="${agenda.mode === 'mois' ? 'Mois suivant' : 'Semaine suivante'}">›</button>
      </div>
      <h3 class="sa-titre">${esc(titre)}</h3>
      <div class="sa-modes" role="group" aria-label="Affichage">
        <button type="button" data-agenda="semaine" aria-pressed="${agenda.mode !== 'mois'}">Semaine</button>
        <button type="button" data-agenda="mois" aria-pressed="${agenda.mode === 'mois'}">Mois</button>
      </div>
    </div>
    ${retard ? `<p class="sa-alerte">${nombre(retard)} relance${retard > 1 ? 's' : ''} en retard, sur les jours passés (en rouge).</p>` : ''}
    ${corps}
    <p class="petite-note">Les relances viennent de la date « Prochaine relance » de chaque contact ; les échanges déjà notés apparaissent en gris, avec une coche. Pour déplacer une relance, ouvrez la fiche et changez la date.</p>`;
}
