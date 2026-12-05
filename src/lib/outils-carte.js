// Outils de la carte communs aux trois thèmes : Temps de trajet et Transports (un seul panneau ouvert à la fois).
import { installerTrajet } from './trajet.js';
import { installerTransports } from './transports.js';

// options : celles de installerTrajet ({ cadre, carte, ref, infoCommune, resume, surCommune }).
export function installerOutilsCarte(options) {
  let transports = null;
  const trajet = installerTrajet({ ...options, surOuverture: () => transports?.fermer() });
  transports = installerTransports({ cadre: options.cadre, carte: options.carte, ref: options.ref, surOuverture: () => trajet.fermer() });
  return {
    // Une fiche du thème s'ouvre : on ferme les panneaux des outils (zone et transports restent sur la carte).
    fermer: () => { trajet.fermer(); transports.fermer(); },
    rafraichir: () => trajet.rafraichir(),
    redessiner: () => { trajet.redessiner(); transports.redessiner(); },
    detruire: () => { trajet.detruire(); transports.detruire(); }
  };
}
