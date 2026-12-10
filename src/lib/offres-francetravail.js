// France Travail (lot FT3) : liens tout prêts vers la recherche d'offres de francetravail.fr.
// Aucun appel d'API, aucune donnée copiée : l'API Offres d'emploi v2 n'est plus ouverte (décembre 2026).
// Format testé le 9 décembre 2026 : https://candidat.francetravail.fr/offres/recherche?motsCles=…&lieux=…&rayon=…
//   – lieux : code INSEE de la commune (11069), département avec D (11D), région avec R ;
//   – rayon : km à vol d'oiseau autour de la commune ;
//   – motsCles : un code ROME donne très peu de résultats (G1602 à Carcassonne, 20 km : 2 offres ; « cuisinier » : 24),
//     on utilise donc un mot-clé simple par métier du BMO (table ci-dessous), à relire par Ophélie.
//   – offresPartenaires=true : offres des sites partenaires incluses (choix d'Ophélie).

const BASE = 'https://candidat.francetravail.fr/offres/recherche';
export const RAYON_OFFRES_MAX = 100; // valeur la plus haute proposée par francetravail.fr
export const RAYON_FICHE = 10; // fiche entreprise : offres du métier à 10 km autour de la commune de l'établissement

// Mot-clé de recherche pour chaque métier du BMO (code FAP) : le mot qu'un employeur met dans le titre de son offre.
export const MOTS_CLES = {
  A0X40: 'agriculteur', A0X41: 'éleveur', A0X42: 'bûcheron', A0X43: "conducteur d'engins agricoles",
  A1X40: 'maraîcher', A1X41: 'jardinier', A1X42: 'viticulture', A2X70: "chef d'exploitation agricole",
  A3X41: 'marin', A3X90: 'patron de pêche',
  B0X30: 'manœuvre travaux publics', B0X31: 'ouvrier travaux publics', B0X32: 'coffreur bancheur', B1X31: 'maçon',
  B1X33: 'charpentier', B1X34: 'couvreur', B1X38: 'tailleur de pierre', B2X30: 'carreleur',
  B2X32: 'électricien bâtiment', B2X35: 'monteur réseaux électriques', B2X36: 'peintre en bâtiment', B2X37: 'aide menuisier',
  B2X38: 'menuisier', B5X40: "conducteur d'engins", B6X70: 'géomètre', B6X71: "chargé d'études BTP",
  B6X72: 'dessinateur bâtiment', B6X73: 'chef de chantier', B6X74: 'conducteur de travaux', B7X92: 'ingénieur travaux',
  C0X30: 'câbleur', C2X70: 'technicien électronique',
  D0X30: "opérateur d'usinage", D0X31: 'usineur', D1X30: 'chaudronnier', D1X32: 'tuyauteur',
  D2X30: 'monteur assembleur', D2X32: 'peintre industriel', D6X70: 'technicien mécanique',
  E0X30: 'pilote de ligne de production', E2X20: 'opérateur de production plasturgie', E2X40: 'conducteur de ligne plasturgie',
  E3X20: 'agent de production agroalimentaire', E3X40: 'conducteur de ligne agroalimentaire', E4X30: 'conducteur de machine papier',
  E5X80: "chef d'équipe production",
  F0X30: 'maroquinier', F0X32: 'textile', F0X33: 'couturier', F1X31: 'scieur', F2X30: 'imprimeur',
  G0A40: 'agent de maintenance', G0A41: 'électricien de maintenance', G0A43: "agent d'entretien bâtiment",
  G0B40: 'carrossier', G0B41: 'mécanicien automobile', G1X70: 'technicien HSE', G1X71: 'technicien automobile',
  G1X72: 'technicien de maintenance', G1X74: 'frigoriste',
  H0X40: 'contrôleur qualité', H0X90: 'technicien qualité', H0X92: 'technicien méthodes', H1X90: 'responsable de production',
  H1X93: 'ingénieur qualité',
  J0X30: 'manutentionnaire', J0X31: 'déménageur', J0X32: 'cariste', J0X33: 'préparateur de commandes', J0X34: 'magasinier',
  J1X80: 'responsable logistique', J2X40: 'distributeur', J3X40: 'chauffeur', J3X41: 'conducteur de bus',
  J3X42: 'chauffeur livreur', J3X43: 'chauffeur poids lourd', J4X60: "agent d'accompagnement", J4X62: 'agent transport',
  J4X63: 'agent de billetterie', J5X40: "agent d'exploitation transport", J6X92: 'responsable logistique',
  K0X32: 'blanchisserie',
  L0X60: 'secrétaire', L1X60: 'comptable', L2X60: "agent d'accueil", L2X61: 'agent administratif',
  L3X80: 'assistant de direction', L4X80: 'assistant administratif', L4X81: 'comptable', L4X82: "chargé d'études",
  L5X90: 'responsable administratif et financier', L5X91: 'juriste', L6X90: 'directeur',
  M1X80: 'développeur', M1X81: 'technicien informatique', M2X90: 'ingénieur informatique', N0X70: 'technicien R&D',
  N1X90: 'ingénieur R&D', P3X90: 'juriste',
  QAX02: 'banque', QBX01: 'gestionnaire assurance', QCX01: 'conseiller bancaire', QDX01: 'conseiller assurance',
  R0X60: 'employé libre-service', R0X61: 'caissier', R1X60: 'vendeur alimentaire', R1X61: 'vendeur bricolage',
  R1X62: 'vendeur prêt-à-porter', R1X67: 'téléconseiller', R1X68: 'assistant commercial', R2X80: 'commercial',
  R2X83: 'conseiller commercial', R3X80: 'responsable de rayon', R3X84: 'négociateur immobilier', R4X90: 'acheteur',
  R4X92: 'directeur de magasin', R4X93: 'agent immobilier',
  S0X40: 'boucher', S0X42: 'boulanger', S1X20: 'employé polyvalent restauration', S1X40: 'cuisinier',
  S1X80: 'chef cuisinier', S2X60: "employé d'étage", S2X61: 'serveur', S2X80: 'responsable de salle',
  S2X81: 'gouvernante', S3X90: 'directeur restaurant',
  T0X60: 'coiffeur', T1X60: 'aide ménagère', T2A60: 'aide à domicile', T2B60: 'assistant maternel',
  T3X61: 'agent de sécurité', T4X60: "agent d'entretien", T4X61: 'agent de service hospitalier', T4X62: 'agent de collecte',
  T6X61: 'employé polyvalent',
  U0X80: 'chargé de communication', U0X91: 'documentaliste', U1X80: 'technicien spectacle', U1X82: 'graphiste',
  U1X91: 'artiste',
  V0X60: 'aide-soignant', V1X80: 'infirmier', V2X90: 'médecin', V2X93: 'pharmacien', V3X70: 'préparateur en pharmacie',
  V3X71: 'opticien', V3X80: 'kinésithérapeute', V3X90: 'psychologue', V4X80: "conseiller en insertion professionnelle",
  V4X83: 'éducateur spécialisé', V4X84: 'accompagnant éducatif et social', V4X85: 'travailleur social',
  V5X81: 'animateur', V5X82: 'éducateur sportif', V5X84: 'AESH',
  W0X80: 'professeur des écoles', W0X90: 'professeur', W1X80: 'formateur'
};

// Mot-clé de secours : première partie du libellé (avant la virgule, « et » ou une parenthèse).
export function motCleDepuisLibelle(libelle = '') {
  return String(libelle).split(/,| et |\(| - /)[0].trim();
}

export function motCleOffres(codeMetier, libelle = '') {
  return MOTS_CLES[codeMetier] || motCleDepuisLibelle(libelle);
}

// Lien de recherche. lieu = { insee, rayon } pour une commune, ou { departement: '11' } ; renvoie null sans mot-clé.
export function lienOffres(motCle, lieu = { departement: '11' }) {
  const mot = String(motCle || '').trim();
  if (!mot) return null;
  const p = new URLSearchParams();
  p.set('motsCles', mot);
  if (lieu?.insee) {
    p.set('lieux', lieu.insee);
    p.set('rayon', String(Math.min(RAYON_OFFRES_MAX, Math.max(0, Math.ceil(Number(lieu.rayon) || 0)))));
  } else {
    p.set('lieux', `${lieu?.departement || '11'}D`);
  }
  p.set('offresPartenaires', 'true');
  p.set('tri', '0');
  return `${BASE}?${p.toString().replace(/\+/g, '%20')}`;
}

// Lien pour une zone du bloc « Qui peut recruter ? » (zoneCommune, zoneBassin, zoneTrajet de france-travail.js) ;
// sans zone : toute l'Aude. Renvoie { url, lieu, note }.
export function lienOffresZone(motCle, zone) {
  if (!zone?.citycode) return { url: lienOffres(motCle, { departement: '11' }), lieu: "dans toute l'Aude", note: '' };
  const rayon = Math.min(RAYON_OFFRES_MAX, zone.distance);
  const note = zone.type === 'trajet'
    ? `Rayon de ${rayon} km à vol d'oiseau qui couvre la zone : francetravail.fr ne connaît pas le temps de trajet.`
    : zone.type === 'bassin' ? `Rayon de ${rayon} km qui couvre le bassin : des offres voisines peuvent apparaître.` : '';
  return { url: lienOffres(motCle, { insee: zone.citycode, rayon }), lieu: zone.libelle, note };
}

// Lot FT4 : mot-clé tiré d'une appellation du ROME, au masculin (forme courante des titres d'offres).
// « Maçon / Maçonne en rénovation » → « Maçon en rénovation » ; « Agent / Agente de cuisine » → « Agent de cuisine » ;
// « Assistant social / Assistante sociale de secteur » → « Assistant social de secteur ». Sans « / » : inchangé.
export function motCleAppellation(libelle = '') {
  const t = String(libelle).replace(/\s+/g, ' ').trim();
  const i = t.indexOf(' / ');
  if (i < 0) return t;
  const masculin = t.slice(0, i).trim();
  const suite = t.slice(i + 3).trim().split(' ');
  const n = masculin.split(' ').length;
  return [masculin, ...suite.slice(n)].join(' ').trim();
}
