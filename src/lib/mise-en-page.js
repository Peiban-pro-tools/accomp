// Menu à gauche (ordinateur) et menu en bas (téléphone).
import { icon, LOGO } from './icons.js';

export const ENTREES = [
  { route: 'accueil', libelle: 'Accueil', icone: 'accueil' },
  { route: 'carte', libelle: "Carte de l'emploi", court: 'Carte', icone: 'carte' },
  { route: 'bientot/passerelles', libelle: 'Passerelles', icone: 'passerelles' },
  { route: 'bientot/orientation', libelle: 'Orientation', icone: 'orientation' },
  { route: 'bientot/prospection', libelle: 'Prospection', icone: 'prospection' },
  { route: 'bientot/kit-employeur', libelle: 'Kit employeur', icone: 'kit' },
  { route: 'bientot/sigles', libelle: 'Lexique des sigles', icone: 'sigles' }
];

const MOBILE = ['accueil', 'carte', 'bientot/passerelles', 'bientot/orientation'];

export function miseEnPage(routeActive) {
  const actif = (r) => (r === routeActive ? ' aria-current="page"' : '');
  const lien = (e) => `<a href="#/${e.route}"${actif(e.route)}>${icon(e.icone)}${e.libelle}</a>`;
  const plusActif = routeActive === 'plus' || (routeActive.startsWith('bientot/') && !MOBILE.includes(routeActive));
  return `
    <nav class="menu" aria-label="Menu principal">
      ${LOGO}
      ${ENTREES.map(lien).join('')}
      <div class="menu-bas-de-page">
        <button type="button" class="lien-menu" data-action="deconnexion">${icon('sortie')}Se déconnecter</button>
      </div>
    </nav>
    <nav class="menu-mobile" aria-label="Menu principal">
      ${ENTREES.filter((e) => MOBILE.includes(e.route)).map((e) => `<a href="#/${e.route}"${actif(e.route)}>${icon(e.icone, 22)}${e.court || e.libelle}</a>`).join('')}
      <a href="#/plus"${plusActif ? ' aria-current="page"' : ''}>${icon('plus', 22)}Plus</a>
    </nav>`;
}
