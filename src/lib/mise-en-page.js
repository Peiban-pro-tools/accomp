// Menu à gauche (ordinateur) et menu en bas (téléphone).
import { icon, LOGO } from './icons.js';

export const ENTREES = [
  { route: 'accueil', libelle: 'Accueil', icone: 'accueil' },
  { route: 'carte', libelle: 'Carte', icone: 'carte' },
  { route: 'bientot/passerelles', libelle: 'Passerelles', icone: 'passerelles' },
  { route: 'bientot/orientation', libelle: 'Orientation', icone: 'orientation' },
  // Raccourci vers le thème « Emploi » de la carte.
  { route: 'carte?theme=emploi', cle: 'prospection', libelle: 'Prospection', icone: 'prospection' },
  { route: 'bientot/kit-employeur', libelle: 'Kit employeur', icone: 'kit' },
  { route: 'bientot/sigles', libelle: 'Lexique des sigles', icone: 'sigles' }
];

const MOBILE = ['accueil', 'carte', 'bientot/passerelles', 'bientot/orientation'];

// routeActive : chemin de la page ; sur la carte, le thème Emploi allume l'entrée « Prospection ».
export function miseEnPage(routeActive, theme = null) {
  const active = routeActive === 'carte' && theme === 'emploi' ? 'prospection' : routeActive;
  const actif = (r) => (r === active ? ' aria-current="page"' : '');
  const lien = (e) => `<a href="#/${e.route}"${actif(e.cle || e.route)} title="${e.libelle}">${icon(e.icone)}<span class="libelle">${e.libelle}</span></a>`;
  const replie = document.documentElement.classList.contains('menu-replie');
  const plusActif = routeActive === 'plus' || (routeActive.startsWith('bientot/') && !MOBILE.includes(routeActive));
  return `
    <nav class="menu" aria-label="Menu principal">
      <div class="menu-haut">
        ${LOGO}
        <button type="button" class="bouton-replier" data-action="replier-menu" aria-expanded="${!replie}" aria-label="${replie ? 'Déplier le menu' : 'Replier le menu'}" title="${replie ? 'Déplier le menu' : 'Replier le menu'}">${icon(replie ? 'deplier' : 'replier', 18)}</button>
      </div>
      ${ENTREES.map(lien).join('')}
      <div class="menu-bas-de-page">
        <button type="button" class="lien-menu" data-action="deconnexion" title="Se déconnecter">${icon('sortie')}<span class="libelle">Se déconnecter</span></button>
      </div>
    </nav>
    <nav class="menu-mobile" aria-label="Menu principal">
      ${ENTREES.filter((e) => MOBILE.includes(e.route)).map((e) => `<a href="#/${e.route}"${actif(e.route)}${active === 'prospection' && e.route === 'carte' ? ' aria-current="page"' : ''}>${icon(e.icone, 22)}${e.court || e.libelle}</a>`).join('')}
      <a href="#/plus"${plusActif ? ' aria-current="page"' : ''}>${icon('plus', 22)}Plus</a>
    </nav>`;
}

// Menu replié ou non : choix gardé d'une visite à l'autre (si le navigateur le permet).
const CLE_MENU = 'accomp.menuReplie';
export function initialiserMenu() {
  let replie = false;
  try { replie = localStorage.getItem(CLE_MENU) === '1'; } catch { /* stockage indisponible */ }
  document.documentElement.classList.toggle('menu-replie', replie);
}
export function basculerMenu(bouton) {
  const replie = document.documentElement.classList.toggle('menu-replie');
  try { localStorage.setItem(CLE_MENU, replie ? '1' : '0'); } catch { /* stockage indisponible */ }
  if (bouton) {
    bouton.setAttribute('aria-expanded', String(!replie));
    bouton.setAttribute('aria-label', replie ? 'Déplier le menu' : 'Replier le menu');
    bouton.title = replie ? 'Déplier le menu' : 'Replier le menu';
    bouton.innerHTML = icon(replie ? 'deplier' : 'replier', 18);
  }
}
