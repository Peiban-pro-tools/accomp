// Outils de la carte communs aux trois thèmes : Temps de trajet, Transports et Vérifier un trajet
// (un seul panneau ouvert à la fois).
import { installerTrajet } from './trajet.js';
import { installerTransports } from './transports.js';
import { installerVerifier } from './verifier-trajet.js';

// options : celles de installerTrajet ({ cadre, carte, ref, infoCommune, resume, surCommune }).
export function installerOutilsCarte(options) {
  let transports = null; let verif = null;
  const trajet = installerTrajet({ ...options, surOuverture: () => { transports?.fermer(); verif?.fermer(); } });
  transports = installerTransports({ cadre: options.cadre, carte: options.carte, ref: options.ref, surOuverture: () => { trajet.fermer(); verif?.fermer(); } });
  verif = installerVerifier({ cadre: options.cadre, carte: options.carte, ref: options.ref, surOuverture: () => { trajet.fermer(); transports.fermer(); options.surVerifier?.(); } });
  return {
    // Une fiche du thème s'ouvre : on ferme les panneaux des outils (zone et transports restent sur la carte).
    fermer: () => { trajet.fermer(); transports.fermer(); verif.fermer(); },
    rafraichir: () => trajet.rafraichir(),
    // Zone « Temps de trajet » en cours (ou null), pour La Bonne Boîte dans le thème Emploi.
    zone: () => trajet.zone(),
    redessiner: () => { trajet.redessiner(); transports.redessiner(); verif.redessiner(); },
    // Ouvre « Vérifier un trajet » avec ce lieu de travail (fiche d'une entreprise).
    verifierVers: (point, lieu) => verif.verifierVers(point, lieu),
    detruire: () => { trajet.detruire(); transports.detruire(); verif.detruire(); }
  };
}
