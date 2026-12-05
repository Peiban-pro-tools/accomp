// Téléphone : les panneaux de la carte (fiches, Vérifier un trajet, Temps de trajet, Transports, Filtres)
// montent du bas comme des « feuilles » à trois hauteurs (réduite, moitié, presque tout l'écran).
// - Un seul panneau visible à la fois : les filtres ouverts passent devant les fiches (CSS) ; un appui
//   ailleurs que dans les filtres (carte, outils) les replie, comme une feuille ordinaire.
// - La petite barre du haut (et l'en-tête du panneau) se glisse pour changer la hauteur ; un appui la fait
//   passer à la hauteur suivante.
// Demande d'Ophélie du 5 décembre 2026 (captures iPhone : panneaux empilés, carte invisible, panneaux bloqués).

const HAUTEURS = ['reduit', 'moitie', 'plein'];
const PART = { reduit: 0.28, moitie: 0.55, plein: 0.9 };
const telephone = () => window.matchMedia('(max-width: 760px)').matches;

// Hauteur disponible au-dessus du menu du bas.
function disponible() {
  const menu = document.querySelector('.menu-mobile');
  return window.innerHeight - (menu ? menu.offsetHeight : 72);
}

const feuilles = () => [
  ...document.querySelectorAll('.page-carte .fiche:not(.zone)'),
  ...document.querySelectorAll('.page-carte .filtres.ouverts .panneau-filtres')
];
const visible = (el) => el.offsetParent !== null || getComputedStyle(el).position === 'fixed' && getComputedStyle(el).display !== 'none';

// Pour « Voir sur la carte » : le panneau descend pour laisser voir l'itinéraire.
export function feuilleReduite(el) {
  if (el && telephone()) el.dataset.hauteur = 'reduit';
}

let vues = new Set();
function verifier() {
  if (!telephone()) return;
  const page = document.querySelector('.page-carte');
  if (!page) { vues = new Set(); return; }
  // Poignée et bouton de fermeture en haut du panneau des filtres (une seule fois).
  const pf = page.querySelector('.panneau-filtres');
  if (pf && !pf.querySelector(':scope > .haut-feuille')) {
    pf.insertAdjacentHTML('afterbegin', `<div class="haut-feuille"><span class="poignee" aria-hidden="true"></span>
      <button type="button" class="bouton-fermer" data-action="filtres" aria-label="Fermer les filtres">✕</button></div>`);
  }
  const maintenant = new Set(feuilles().filter((el) => !el.hidden && visible(el) && el.innerHTML.trim()));
  for (const el of maintenant) {
    if (!el.dataset.hauteur) el.dataset.hauteur = 'moitie';
    // Une fiche qui vient de s'ouvrir replie les filtres.
    if (!vues.has(el) && el.classList.contains('fiche')) {
      fermerFiltres(page);
    }
  }
  // Un panneau refermé reprend la hauteur moitié à sa prochaine ouverture.
  for (const el of vues) if (!maintenant.has(el)) delete el.dataset.hauteur;
  vues = maintenant;
}

let attente = 0;
const plusTard = () => { if (!attente) attente = requestAnimationFrame(() => { attente = 0; verifier(); }); };

// Glisser la poignée ou l'en-tête.
let glisse = null;
function debut(e) {
  if (!telephone() || e.button > 0) return;
  const prise = e.target.closest('.poignee, .fiche-haut, .haut-feuille');
  if (!prise || e.target.closest('button, a, input, select, label')) return;
  const el = prise.closest('.fiche, .panneau-filtres');
  if (!el) return;
  glisse = { el, y: e.clientY, h: el.getBoundingClientRect().height, bouge: false, id: e.pointerId };
}
function mouvement(e) {
  if (!glisse || e.pointerId !== glisse.id) return;
  const dy = e.clientY - glisse.y;
  if (!glisse.bouge && Math.abs(dy) < 6) return;
  glisse.bouge = true;
  e.preventDefault();
  const max = disponible() * PART.plein;
  glisse.hauteur = Math.min(max, Math.max(80, glisse.h - dy));
  glisse.el.style.height = `${glisse.hauteur}px`;
  glisse.el.classList.add('en-glisse');
  document.body.classList.add('glisse-feuille');
}
function fin(e) {
  if (!glisse || e.pointerId !== glisse.id) return;
  const { el, bouge, hauteur } = glisse;
  glisse = null;
  el.classList.remove('en-glisse');
  document.body.classList.remove('glisse-feuille');
  if (!bouge) {
    // Un appui sur la poignée (le haut du panneau) : hauteur suivante.
    if (!e.target.closest('.poignee') && e.clientY - el.getBoundingClientRect().top > 28) return;
    const i = HAUTEURS.indexOf(el.dataset.hauteur || 'moitie');
    el.dataset.hauteur = HAUTEURS[(i + 1) % HAUTEURS.length];
    return;
  }
  apresGlisse = true;
  setTimeout(() => { apresGlisse = false; }, 400);
  const part = hauteur / disponible();
  el.style.height = '';
  el.dataset.hauteur = HAUTEURS.reduce((a, b) => (Math.abs(PART[b] - part) < Math.abs(PART[a] - part) ? b : a));
}

function fermerFiltres(page) {
  const filtres = page?.querySelector('.filtres.ouverts');
  if (!filtres) return;
  filtres.classList.remove('ouverts');
  page.querySelector('.bouton-filtres')?.setAttribute('aria-expanded', 'false');
}
// Appui hors des filtres ouverts : on les replie (l'appui garde son effet : ouvrir une fiche, un outil…).
let apresGlisse = false;
function appuiAilleurs(e) {
  // Le clic qui suit un glissement (souris) ne doit rien déclencher.
  if (apresGlisse) { apresGlisse = false; e.stopPropagation(); e.preventDefault(); return; }
  if (!telephone()) return;
  const page = document.querySelector('.page-carte');
  if (!page?.querySelector('.filtres.ouverts')) return;
  if (e.target.closest('.panneau-filtres, .bouton-filtres, .menu-mobile')) return;
  fermerFiltres(page);
}

export function installerFeuilles() {
  new MutationObserver(plusTard).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'hidden'] });
  window.addEventListener('resize', plusTard);
  // Phase de capture : la carte (Leaflet) arrête la propagation de certains événements.
  document.addEventListener('click', appuiAilleurs, true);
  document.addEventListener('pointerdown', debut, true);
  document.addEventListener('pointermove', mouvement, { passive: false, capture: true });
  document.addEventListener('pointerup', fin, true);
  document.addEventListener('pointercancel', fin, true);
  plusTard();
}
