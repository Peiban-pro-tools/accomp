// Ce que la base couvre (et ne couvre pas) pour chaque type de besoin.
// À mettre à jour à chaque nouvel import. Dernière mise à jour : 4 décembre 2026 (import Sirene).
export const COUVERTURE = {
  emploi: {
    couvre: "Agences France Travail, Missions locales, Cap emploi, structures d'insertion par l'activité économique (chantiers d'insertion, entreprises d'insertion, ETTI), GEIQ, aide à la création d'entreprise, chambres consulaires, agences d'intérim en activité (Sirene, sans contact). Les entreprises sont dans le thème Emploi de la carte.",
    manque: "Groupements d'employeurs hors GEIQ, associations intermédiaires [à vérifier], contacts des agences d'intérim."
  },
  formation: {
    couvre: 'GRETA, AFPA, centres d’information et d’orientation (CIO), points Information jeunesse.',
    manque: "La plupart des organismes de formation (liste publique des organismes et Carif-Oref Occitanie, à importer), ateliers de français et ateliers sociolinguistiques, écoles de la deuxième chance [à vérifier]."
  },
  logement: {
    couvre: "Bailleurs sociaux trouvés sur les sites officiels, ADIL, intermédiation locative, pensions de famille et maisons relais, et les dispositifs sans accueil physique (point en mer).",
    manque: "Liste complète des bailleurs présents dans l'Aude (portail de la demande de logement social à consulter), agences immobilières, résidences sociales [à vérifier]."
  },
  droits: {
    couvre: "CCAS, France Services, Maisons départementales des solidarités, CAF, CPAM, MSA, préfecture et sous-préfectures, points-justice, points conseil budget, aide au numérique.",
    manque: "Permanences d'associations (accès aux droits des étrangers, interprétariat), domiciliation administrative, services de santé (PASS, centres de santé) [à vérifier]."
  },
  mobilite: {
    couvre: 'Plateformes de mobilité et location solidaire de véhicules repérées, auto-écoles en activité (Sirene, sans contact).',
    manque: "Contacts des auto-écoles, auto-écoles sociales, garages solidaires, transport à la demande, lauréat de l'appel à projets mobilité de France Travail."
  },
  hebergement: {
    couvre: 'CHRS, centres d’accueil, CADA, CPH, foyers de jeunes travailleurs, centres parentaux (fichier FINESS).',
    manque: "Places d'hébergement d'urgence (115 et SIAO), hébergement citoyen [à vérifier]. Repère seulement : l'objectif reste le logement durable."
  }
};
