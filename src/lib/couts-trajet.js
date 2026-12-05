// Coûts des trajets d'une semaine (lot B) : titre de transport le moins cher pour la personne, carburant ou coût
// complet d'un véhicule, part de l'employeur, part du salaire. Rien n'est enregistré.
// Sources consultées le 5 décembre 2026 (voir claude/trajets-lot-b-tarifs.md dans le projet « AGIR Aude »).
import { SEMAINES_PAR_MOIS } from './semaine-trajet.js';

export const TARIFS = {
  lio: {
    nom: 'Car liO', ticket: 2, carnet: { n: 10, prix: 15 }, mensuel: 44, annuel: 420,
    jeune: { mensuel: 20, annuel: 195 }, flex: true,
    source: 'Fichier officiel des tarifs liO (GTFS, version du 5 décembre 2026) ; appli FAIRTIQ : ter.sncf.com/occitanie'
  },
  citibus: {
    nom: 'Citibus (Grand Narbonne)', ticket: 1.2, carnet: { n: 10, prix: 9 }, mensuel: 20, annuel: 120,
    jeune: { mensuel: 12, annuel: 84 },
    source: 'citibus.fr, Titres et tarifs (date des tarifs non indiquée)'
  },
  rtca: {
    nom: 'RTCA (Carcassonne Agglo)', ticket: 1.2, carnet: { n: 10, prix: 10 }, mensuel: 30, annuel: 300, annuelAVerifier: true,
    note: '1 € le ticket avec l\'appli RTCA (1,20 € à bord).',
    source: 'Boutique en ligne RTCA (abonnement Atout Bus) ; Office de tourisme du Grand Carcassonne (mai 2026)'
  }
};
export const PART_EMPLOYEUR = 0.5; // abonnements seulement (Code du travail, R3261-1 ; service-public.fr F37900)

// Valeurs proposées, toutes modifiables.
export const HYPOTHESES_DEFAUT = {
  jeune: false, salaire: null, trainAller: null, trainAbo: null,
  prixLitre: 2, conso: { voiture: 6, scooter125: 3, scooter50: 2.5 },
  complet: false, cv: 5, stationnement: null
};

// Barème kilométrique 2026 (frais réels), non revalorisé depuis 2023 ; il couvre notamment carburant, assurance,
// entretien, pneus et dépréciation (service-public.fr A14686, 9 avril 2026). d = km par an.
const BAREME_VOITURE = {
  3: [0.529, [0.316, 1065], 0.370], 4: [0.606, [0.340, 1330], 0.407], 5: [0.636, [0.357, 1395], 0.427],
  6: [0.665, [0.374, 1457], 0.447], 7: [0.697, [0.394, 1515], 0.470]
};
export function bareme(moyen, d, cv = 5) {
  if (moyen === 'voiture') {
    const [a, [b, c], e] = BAREME_VOITURE[Math.min(7, Math.max(3, cv))];
    return d <= 5000 ? a * d : d <= 20000 ? b * d + c : e * d;
  }
  // Scooter 125 : motocyclette de 1 ou 2 CV ; scooter 50 : cyclomoteur.
  const [a, [b, c], e] = moyen === 'scooter125' ? [0.395, [0.099, 891], 0.248] : [0.315, [0.079, 711], 0.198];
  return d <= 3000 ? a * d : d <= 6000 ? b * d + c : e * d;
}

export const euros = (x) => `${(Math.round(x * 100) / 100).toLocaleString('fr-FR', { minimumFractionDigits: x % 1 ? 2 : 0, maximumFractionDigits: 2 })} €`;
const NOMS_VEHICULES = { voiture: 'Voiture', scooter125: 'Scooter 125', scooter50: 'Scooter 50' };

// Titres possibles pour n trajets par mois sur un réseau ; chacun avec son coût et ce qui reste à payer
// une fois la part de l'employeur déduite (abonnements seulement).
export function titresReseau(cle, n, { jeune }) {
  const t = TARIFS[cle];
  const titres = [];
  const ajouter = (libelle, mois, abonnement = false, engagement = false) => titres.push({ libelle, mois, abonnement, engagement, reste: mois * (abonnement ? 1 - PART_EMPLOYEUR : 1) });
  const nt = Math.round(n * 10) / 10;
  ajouter(`${nt.toLocaleString('fr-FR')} tickets à ${euros(t.ticket)}`, n * t.ticket);
  ajouter(`Carnet de ${t.carnet.n} (${euros(t.carnet.prix / t.carnet.n)} le trajet)`, n * t.carnet.prix / t.carnet.n);
  if (t.flex && !jeune) {
    const m = Math.min(t.mensuel, t.ticket * Math.min(n, 5) + Math.max(1, t.ticket / 2) * Math.max(0, n - 5));
    ajouter('Appli FAIRTIQ, formule +=Flex (27 à 59 ans)', m);
  }
  const mensuel = jeune && t.jeune ? t.jeune.mensuel : t.mensuel;
  const annuel = jeune && t.jeune ? t.jeune.annuel : t.annuel;
  ajouter(`Abonnement mensuel${jeune && t.jeune ? ' moins de 26 ans' : ''}`, mensuel, true);
  ajouter(`Abonnement annuel${jeune && t.jeune ? ' moins de 26 ans' : ''} (${euros(annuel)}, engagement d'un an)`, annuel / 12, true, true);
  return titres;
}

// Le titre retenu : le moins cher pour la personne (après la part de l'employeur), sans engagement d'un an.
function choisir(titres) {
  const sans = titres.filter((x) => !x.engagement);
  const meilleur = sans.reduce((a, b) => (b.reste < a.reste - 0.001 || (Math.abs(b.reste - a.reste) < 0.001 && b.mois < a.mois) ? b : a));
  const annuel = titres.find((x) => x.engagement);
  return { meilleur, annuel: annuel && annuel.reste < meilleur.reste - 0.5 ? annuel : null };
}

// Coût d'une solution. u : usageSemaine ; ligne : ligne du tableau ; h : hypothèses.
export function coutSolution(u, ligne, h) {
  const postes = []; const manque = []; const notes = [];
  if (!u.faisables) return { rien: true, postes, manque, notes, mois: 0, employeur: 0, reste: 0 };
  for (const [cle, parSemaine] of Object.entries(u.parReseau)) {
    const n = parSemaine * SEMAINES_PAR_MOIS;
    if (cle === 'train') {
      const options = [];
      if (h.trainAller > 0) options.push({ libelle: `${(Math.round(n * 10) / 10).toLocaleString('fr-FR')} billets à ${euros(h.trainAller)}`, mois: n * h.trainAller, abonnement: false, reste: n * h.trainAller });
      if (h.trainAbo > 0) options.push({ libelle: 'Abonnement mensuel train', mois: h.trainAbo, abonnement: true, reste: h.trainAbo * (1 - PART_EMPLOYEUR) });
      if (!options.length) { manque.push('Prix du train à saisir dans les hypothèses de calcul (simulateur ter.sncf.com).'); continue; }
      const { meilleur } = choisir(options);
      postes.push({ nom: 'Train', libelle: `Train (${parSemaine} trajet${parSemaine > 1 ? 's' : ''} par semaine)`, titre: meilleur.libelle, mois: meilleur.mois, employeur: meilleur.mois - meilleur.reste });
      continue;
    }
    if (!TARIFS[cle]) { manque.push(`Tarif du réseau « ${cle} » inconnu.`); continue; }
    const { meilleur, annuel } = choisir(titresReseau(cle, n, h));
    postes.push({ nom: TARIFS[cle].nom, libelle: `${TARIFS[cle].nom} (${parSemaine} trajet${parSemaine > 1 ? 's' : ''} par semaine)`, titre: meilleur.libelle, mois: meilleur.mois, employeur: meilleur.mois - meilleur.reste });
    if (annuel) notes.push(`${TARIFS[cle].nom} : avec l'abonnement annuel, ${euros(annuel.reste)} par mois pour la personne (engagement d'un an).`);
    if (TARIFS[cle].note) notes.push(TARIFS[cle].note);
  }
  for (const [moyen, kmSemaine] of Object.entries(u.km)) {
    const kmMois = kmSemaine * SEMAINES_PAR_MOIS;
    const km = Math.round(kmSemaine);
    if (h.complet) {
      const mois = bareme(moyen, kmSemaine * 52, h.cv) / 12;
      postes.push({ nom: NOMS_VEHICULES[moyen], libelle: `${NOMS_VEHICULES[moyen]} (${km} km par semaine)`, titre: `Coût complet, barème kilométrique${moyen === 'voiture' ? ` ${h.cv >= 7 ? '7 CV et plus' : h.cv <= 3 ? '3 CV et moins' : `${h.cv} CV`}` : ''}`, mois, employeur: 0 });
    } else {
      const conso = h.conso[moyen];
      const mois = kmMois * conso / 100 * h.prixLitre;
      postes.push({ nom: NOMS_VEHICULES[moyen], libelle: `${NOMS_VEHICULES[moyen]} (${km} km par semaine)`, titre: `Carburant seul (${String(conso).replace('.', ',')} L/100 km à ${euros(h.prixLitre)} le litre)`, mois, employeur: 0 });
    }
  }
  if (ligne.famille === 'directs' && ['voiture', 'scooter125', 'scooter50'].includes(ligne.moyen) && h.stationnement > 0) {
    postes.push({ nom: 'Stationnement', libelle: 'Stationnement', titre: 'Montant saisi', mois: h.stationnement, employeur: 0 });
  }
  const mois = postes.reduce((a, p) => a + p.mois, 0);
  const employeur = postes.reduce((a, p) => a + p.employeur, 0);
  return { rien: false, postes, manque, notes, mois, employeur, reste: mois - employeur, semaine: mois / SEMAINES_PAR_MOIS, resteSemaine: (mois - employeur) / SEMAINES_PAR_MOIS };
}
