// Plein écran d'une page à carte (Carte de l'emploi, Prospection) : même comportement partout.
import { icon } from './icons.js';

// page : élément qui passe en plein écran ; filtres : bloc de filtres repliable ;
// peutQuitterParEchap() : faux pendant une saisie (Échap ne doit pas faire perdre le formulaire).
export function installerPleinEcran(racine, page, filtres, peutQuitterParEchap = () => true) {
  const actif = () => page.classList.contains('plein-ecran');

  function appliquer(oui) {
    page.classList.toggle('plein-ecran', oui);
    filtres.classList.remove('ouverts');
    racine.querySelector('[data-action="filtres"]')?.setAttribute('aria-expanded', 'false');
    const b = racine.querySelector('.bouton-plein-ecran');
    if (!b) return;
    b.setAttribute('aria-pressed', String(oui));
    b.setAttribute('aria-label', oui ? 'Quitter le plein écran' : 'Afficher la carte en plein écran');
    b.title = oui ? 'Quitter le plein écran (Échap)' : 'Plein écran';
    b.innerHTML = icon(oui ? 'reduire' : 'agrandir');
  }

  function basculer() {
    if (!actif()) {
      appliquer(true);
      // Vrai plein écran du navigateur quand il est disponible ; sinon la carte couvre la fenêtre.
      if (page.requestFullscreen) page.requestFullscreen().catch(() => {});
    } else {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      appliquer(false);
    }
  }

  const surChangement = () => { if (!document.fullscreenElement && actif()) appliquer(false); };
  const surTouche = (e) => {
    if (e.key !== 'Escape' || !actif() || document.fullscreenElement) return;
    if (!peutQuitterParEchap()) return;
    appliquer(false);
  };
  document.addEventListener('fullscreenchange', surChangement);
  document.addEventListener('keydown', surTouche);

  return {
    actif,
    basculer,
    detruire() {
      document.removeEventListener('fullscreenchange', surChangement);
      document.removeEventListener('keydown', surTouche);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    }
  };
}
