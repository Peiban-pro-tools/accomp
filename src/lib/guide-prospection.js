// Contenu du guide « Mon plan de prospection » (lot 4), validé par Ophélie le 5 décembre 2026 (12 h 31).
// Source : document « guide-prospection-contenu.md » du projet Claude « AGIR Aude », sources vérifiées le 5 décembre 2026.
// Les points encore à vérifier sont écrits comme des consignes (« à vérifier avant d'en parler »), jamais comme des faits.
// Mise en forme : **gras** ; chaque bloc a un titre et des paragraphes (p) ou une liste (l) ou une liste numérotée (n).

export const REPERES = {
  titre: 'Avant de commencer',
  blocs: [
    { titre: 'Votre rôle', p: ['Vous prospectez pour ouvrir des portes aux personnes accompagnées, pas pour « placer » des candidats. L\'employeur, le partenaire ou le propriétaire reste libre ; la personne aussi.'] },
    { titre: 'Le cadre', p: ['La stratégie (secteurs prioritaires, partenaires déjà engagés, ce qui remonte dans le reporting) se valide avec le chef de service. Avant de démarcher une entreprise ou un partenaire, vérifiez qu\'un collègue d\'AGIR, de France Travail ou d\'une autre structure ne travaille pas déjà avec lui.'] },
    {
      titre: 'Une idée pour tenir le cap : la méthode IOD',
      p: [
        'L\'Intervention sur l\'offre et la demande, conçue par l\'association Transfer (Bordeaux), part du constat que les employeurs recrutent souvent sur des critères qui écartent les personnes éloignées de l\'emploi. Elle agit donc des deux côtés : sur la demande des personnes et sur l\'offre des entreprises.',
        'Ses principes : **partir des besoins réels de l\'employeur** plutôt que du profil des candidats, **présenter une personne précise** rapidement plutôt qu\'une pile de CV, et **accompagner l\'entreprise** avant, pendant et après le recrutement.'
      ],
      source: 'Centre Inffo, « La méthode Iod : un accompagnement approfondi pour l\'insertion des plus éloignés de l\'emploi », 2011.'
    }
  ]
};

export const ETAPES = [
  {
    titre: 'Connaître le territoire', court: 'Territoire', couleur: '#2F6DB5',
    objectif: 'Savoir où sont les besoins (employeurs, logements) et où sont les personnes accompagnées.',
    blocs: [
      { titre: 'À faire', l: [
        'Regarder les **métiers qui recrutent** (BMO) par bassin, dans le thème Emploi de la carte, en repérant les métiers durables et pas seulement saisonniers.',
        'Repérer **où vivent aujourd\'hui les personnes accompagnées** (votre fichier Excel, onglet « Par commune »).',
        'Utiliser l\'outil **Temps de trajet** de la carte depuis ces communes : ce qui est atteignable à pied, à vélo, en voiture ; et **Transports** pour les cars et les trains.',
        'Noter ce que vous savez déjà : partenaires d\'AGIR existants, entreprises qui ont déjà embauché des personnes accompagnées (à demander à l\'équipe la première semaine).'
      ] },
      { titre: 'Ce que vous obtenez', p: ['Deux ou trois zones où se croisent des personnes accompagnées, des métiers qui recrutent et des trajets réalistes.'] },
      { titre: 'Partenaires sociaux', variante: true, p: ['Repérer les structures du thème Structures autour de ces zones : qui fait quoi, qui manque (français, garde d\'enfants, mobilité).'] },
      { titre: 'Logement', variante: true, p: ['Thème Logement : tension du logement social, loyers du privé, communes réalistes pour un T1-T2 ou un T3, présence d\'agences immobilières et d\'organismes d\'intermédiation locative.'] }
    ],
    liens: [['Carte, thème Emploi', '#/carte?theme=emploi'], ['Carte, thème Logement', '#/carte?theme=logement']]
  },
  {
    titre: 'Cibler', court: 'Cibler', couleur: '#6E4FA8',
    objectif: 'Choisir peu de cibles, mais les bonnes.',
    blocs: [
      { titre: 'À faire', l: [
        'Retenir **2 ou 3 secteurs prioritaires par zone**, en croisant : métiers qui recrutent, projets des personnes accompagnées (fichier Excel : métier visé, niveau de français, mobilité), accessibilité.',
        'Dans le thème Emploi de la carte, filtrer les entreprises de ces secteurs et de ces zones, puis en **suivre une dizaine** (bouton « Suivre »), au statut « À contacter ».',
        'Privilégier au départ des entreprises qui ont des besoins réguliers et une taille suffisante pour accueillir une immersion.',
        'Fixer un **objectif réaliste** (par exemple 5 nouveaux contacts par semaine) dans l\'onglet Bilan.'
      ] },
      { titre: 'Piège à éviter', p: ['Démarcher « tout le monde » : on s\'épuise et on ne fidélise personne.'] },
      { titre: 'Partenaires sociaux', variante: true, p: ['Cibler d\'abord les structures vers lesquelles vous orientez le plus, ou celles qui manquent sur une zone.'] },
      { titre: 'Logement', variante: true, p: ['Cibler les agences immobilières des communes réalistes, les organismes d\'intermédiation locative du département et les bailleurs sociaux. La liste des organismes agréés pour l\'intermédiation locative dans l\'Aude est à demander à la DDETS de l\'Aude ou au SIAO.'] }
    ],
    liens: [['Chercher des entreprises', '#/carte?theme=emploi'], ['Fixer mes objectifs', '#/prospection?bilan=1']]
  },
  {
    titre: 'Préparer son offre', court: 'Offre', couleur: '#A85A14',
    objectif: 'Savoir dire en deux phrases ce que vous apportez, du point de vue de l\'interlocuteur.',
    blocs: [
      { titre: 'Ce que vous pouvez proposer à un employeur', l: [
        'Des **candidats préparés** et motivés, présentés un par un, en fonction du poste.',
        'Un **suivi après l\'embauche** : un interlocuteur si une difficulté apparaît (administratif, logement, transport, compréhension des consignes).',
        '**L\'immersion (PMSMP)** pour se découvrir sans engagement : la personne découvre le métier, l\'employeur la voit à l\'œuvre, sans rémunération versée par l\'entreprise ; la personne garde son statut. En principe un mois au plus, renouvelable une fois, dans la limite de 60 jours sur 12 mois. Prescription : France Travail, missions locales, Cap emploi, structures d\'insertion par l\'activité économique (sauf ETTI), conseils départementaux, ou une structure qui a reçu une délégation. En pratique : la demande se fait en ligne, puis la personne la fait valider par son conseiller. On peut la proposer dès le premier rendez-vous, en précisant que c\'est le conseiller qui valide.',
        '**Des aides à l\'embauche** éventuelles : il n\'existe pas d\'aide générale réservée au recrutement d\'une personne réfugiée. Les aides dépendent du contrat et de la situation de la personne. Réflexe : orienter l\'employeur vers son conseiller entreprises France Travail et l\'outil « Mes aides à l\'embauche ». **Ne citer aucun montant de mémoire.**',
        '**Des programmes de formation pour les personnes réfugiées**, par exemple Aktion Réfugiés (AKTO) : français et métier pour les personnes sous protection internationale, sur des métiers prioritaires. Secteurs et sessions en Occitanie : à demander à AKTO.',
        '**Une présentation de l\'entreprise** aux personnes accompagnées (visite, intervention en atelier), qui l\'aide à se faire connaître.'
      ], source: 'Service-public.fr, fiche F14102 (PMSMP), vérifiée le 20 mars 2026 ; décret n° 2014-1360 du 13 novembre 2014 ; France Travail, « Mes aides à l\'embauche ».' },
      { titre: 'Partenaires sociaux', variante: true, p: ['Ce que vous apportez : une connaissance fine des personnes accompagnées, des orientations préparées (dossier complet, personne informée), la possibilité de co-animer un atelier.'] },
      { titre: 'Logement (propriétaires, agences)', variante: true, l: [
        '**Garantie Visale** (Action Logement) : une caution gratuite qui protège le propriétaire en cas de loyers impayés et, selon les cas, de dégradations. Le locataire obtient un visa, puis le propriétaire signe le contrat de cautionnement **avant** le bail. Pour une personne de 31 ans et plus, salariée du privé : une promesse d\'embauche (prise de poste dans les 3 mois) ou un contrat récent suffit, sous plafonds de loyer et de ressources. **Visale devient un argument dès qu\'il y a une promesse d\'embauche.** Vérifier chaque situation avec le simulateur de visale.fr (plafonds révisés, cas des personnes sans emploi).',
        '**Intermédiation locative** : un organisme agréé se place entre le propriétaire et le ménage, en **mandat de gestion** (le ménage est directement locataire) ou en **location/sous-location** (l\'organisme loue, le ménage sous-loue). Pour le propriétaire : loyers garantis et remise en état en cas de dégradation. Peut se combiner avec **Loc\'Avantages** (convention avec l\'Anah, réduction d\'impôt plus forte avec l\'intermédiation, prime d\'intermédiation locative). Montants à vérifier sur france-renov.gouv.fr avant d\'en parler (mise à jour annoncée après la loi de finances 2026).',
        'Pour toute question juridique d\'un propriétaire : **l\'ADIL de l\'Aude** (conseil gratuit sur la location), plutôt que de répondre vous-même.',
        '**Le suivi** : un interlocuteur pendant l\'accompagnement, qui aide le ménage à s\'installer et à gérer son budget.'
      ], source: 'Service-public.fr, fiche F32320 (Visale), vérifiée le 23 janvier 2026 ; service-public.fr, logement conventionné Anah, vérifiée le 11 mars 2026 ; economie.gouv.fr, Loc\'Avantages.' }
    ]
  },
  {
    titre: 'Contacter', court: 'Contacter', couleur: '#1F7A6C',
    objectif: 'Au premier contact, obtenir un rendez-vous, pas une embauche.',
    blocs: [
      { titre: 'Trame d\'appel (2 minutes)', n: [
        'Qui vous êtes : « Ophélie Vidal, du programme AGIR, Groupe SOS. J\'accompagne vers l\'emploi des personnes installées dans l\'Aude. »',
        'Pourquoi eux : « J\'ai vu que vous recrutez souvent des [métier] » ou « que votre secteur cherche du monde sur le bassin de [zone]. »',
        'Ce que vous proposez, en une phrase (étape 3).',
        'La demande : « Est-ce que je pourrais passer vous voir vingt minutes pour comprendre vos besoins ? »',
        'Noter tout de suite dans le journal : date, interlocuteur, résultat, date de relance.'
      ], encadre: true },
      { titre: 'Trame de mail', p: ['Si l\'appel n\'aboutit pas : 5 à 6 lignes, mêmes éléments, une seule demande (un rendez-vous), vos coordonnées.'] },
      { titre: 'Si la réponse est « non »', p: ['Demander si vous pouvez rappeler dans quelques mois, et noter « Pas pour l\'instant ». Un non aujourd\'hui n\'est pas un non définitif.'] },
      { titre: 'Partenaires sociaux', variante: true, p: ['Proposer un temps d\'échange pour se présenter mutuellement et convenir de la manière de s\'orienter les personnes.'] },
      { titre: 'Logement', variante: true, p: ['Avec une agence : demander un rendez-vous avec la personne qui gère la location ; présenter Visale et l\'intermédiation locative comme des garanties pour leurs propriétaires.'] }
    ],
    liens: [['Mes relances', '#/prospection']]
  },
  {
    titre: 'Rencontrer', court: 'Rencontrer', couleur: '#B3406E',
    objectif: 'Comprendre les besoins de l\'interlocuteur avant de parler de votre public.',
    blocs: [
      { titre: 'Trame du premier rendez-vous', n: [
        'Écouter d\'abord : quels postes, quels moments de l\'année, quelles difficultés de recrutement, comment se passe l\'intégration des nouveaux.',
        'Repérer ce qui compte vraiment pour le poste (et ce qui est une habitude : CV, niveau d\'écrit, permis…). C\'est le cœur de la méthode IOD.',
        'Présenter votre offre en lien avec ce que vous venez d\'entendre.',
        'Proposer une suite concrète : une immersion, une visite pour un groupe, un premier candidat.',
        'Après le rendez-vous : compte rendu court dans le journal, statut « En discussion », date de relance.'
      ], encadre: true },
      { titre: 'À garder en tête', p: ['Ne jamais parler d\'une personne accompagnée sans son accord, et ne donner que ce qui est utile au poste.'] },
      { titre: 'Partenaires sociaux', variante: true, p: ['Convenir concrètement : comment orienter, quel interlocuteur, quel retour l\'un vers l\'autre.'] },
      { titre: 'Logement', variante: true, p: ['Comprendre ce qui inquiète le propriétaire ou l\'agence (impayés, dégradations, vacance du logement) et y répondre avec les leviers de l\'étape 3.'] }
    ]
  },
  {
    titre: 'Fidéliser', court: 'Fidéliser', couleur: '#3F6B4E',
    objectif: 'Passer d\'un contact à un partenaire.',
    blocs: [
      { titre: 'À faire', l: [
        'Donner des nouvelles, même sans demande : un point après chaque immersion ou embauche, un message tous les deux mois (relance proposée automatiquement au statut « Partenaire »).',
        'Faire un retour honnête quand ça ne marche pas, et chercher ensemble ce qui peut changer.',
        'Proposer des actions qui valorisent le partenaire : visite d\'entreprise pour un groupe, intervention en atelier, témoignage.',
        'Noter dans le carnet des partenaires **ce qu\'il accepte concrètement**, pour savoir vers qui se tourner.',
        'Remercier.'
      ] },
      { titre: 'Partenaires sociaux', variante: true, p: ['Faire un bilan des orientations une ou deux fois par an.'] },
      { titre: 'Logement', variante: true, p: ['Rester joignable pour le propriétaire pendant l\'installation ; un propriétaire rassuré sur un premier logement en confie parfois un deuxième.'] }
    ],
    liens: [['Carnet des partenaires', '#/prospection?carnet=1']]
  }
];

export const ACTION_COLLECTIVE = {
  titre: 'Projet d\'action collective',
  sousTitre: 'Formation avant embauche en alternance',
  blocs: [
    { titre: 'L\'idée', p: [
      'Réunir assez d\'employeurs d\'un même métier pour monter une formation collective adaptée aux personnes accompagnées : français à visée professionnelle, puis métier en alternance.',
      'C\'est le principe du « New HOPE » : plus d\'hébergement ni de repas pris en charge ; le français passe par une **POEI** ; l\'OPCO ou la fédération s\'engage sur des profils précis ; à l\'information collective, les employeurs choisissent les personnes et s\'engagent à les embaucher en alternance. **Il faut environ 10 personnes** pour lancer une session.'
    ] },
    { titre: 'Ce que dit la POEI (France Travail)', l: [
      'Pour chaque personne, l\'employeur dépose une offre d\'emploi à France Travail, dans un secteur qui recrute difficilement.',
      'Formation de 450 heures au plus (jusqu\'à 600 heures pour les publics prioritaires ; à vérifier auprès de France Travail pour les personnes sous protection internationale).',
      'À la sortie : CDI, CDD d\'au moins 6 mois, ou contrat de professionnalisation ou d\'apprentissage d\'au moins 6 mois.',
      'La personne doit être inscrite à France Travail.',
      'Un tuteur ne peut pas suivre plus de 3 personnes en POEI en même temps (à prévoir chez les petits employeurs).',
      'L\'OPCO peut être à l\'initiative de la POEI et peut la cofinancer.'
    ], source: 'France Travail, pages employeur sur la POEI ; service-public.fr, aide au financement d\'une formation avant embauche ; OPCO EP, fiche POEI.' },
    { titre: 'Priorité : l\'OPCO ou la fédération d\'abord', p: ['Dans la pratique, ce sont souvent eux qui s\'engagent et qui trouvent eux-mêmes les entreprises parmi leurs adhérents, plutôt que de convaincre chaque employeur un par un.'] },
    { titre: 'Les étapes', n: [
      '**Choisir un métier** (ou deux métiers proches) : qui recrute dans l\'Aude (BMO), qui correspond aux projets des personnes accompagnées (fichier Excel : métier visé), et pour lequel un organisme de formation peut accueillir le groupe.',
      '**Trouver l\'OPCO ou la fédération du métier** et obtenir son engagement (contacts déjà connus : AKTO, Constructys, OPCO EP). C\'est la priorité.',
      '**Trouver l\'organisme de formation**, sans se limiter à l\'AFPA. Pistes dans l\'Aude, à contacter (demander à chacun s\'il accepte une POEI et s\'il propose du français à visée professionnelle) : AFPA Carcassonne (maçon, maintenance des bâtiments, menuisier agenceur, conducteur livreur, propreté) ; GRETA-CFA Aude Pyrénées-Orientales (Narbonne) ; Purple Campus Carcassonne et Narbonne (certification CLOE de français) ; BTP CFA Occitanie (Lézignan-Corbières) ; CFA agricole de l\'Aude (Carcassonne, Narbonne) et CFA-CFPPA de Castelnaudary. Outil de recherche : catalogue du Carif-Oref Occitanie, filtre « Français à visée professionnelle ».',
      '**Rassembler les employeurs**, si l\'OPCO ou la fédération ne le fait pas : viser **12 à 15 employeurs intéressés pour environ 10 engagements fermes**. Ce qu\'on leur demande : déposer une offre à France Travail, venir à l\'information collective, embaucher en alternance à la sortie.',
      '**Repérer les candidats** en parallèle : métier visé, niveau de français, mobilité, inscription à France Travail.',
      '**Préparer ce que la formation ne couvre plus** : le logement et la mobilité jusqu\'au lieu de formation et à l\'entreprise. C\'est l\'apport d\'AGIR, et l\'argument auprès de l\'OPCO et de l\'organisme : vous apportez des candidats et la levée des freins.'
    ] },
    { titre: 'Questions à poser à l\'organisme de formation et à l\'OPCO', l: [
      'Quels métiers et quels plateaux techniques sont possibles, et à quelles dates ?',
      'Combien de personnes au minimum, combien d\'employeurs engagés ?',
      'Qui finance quoi (France Travail, OPCO) ? Combien d\'heures de français ?',
      'Qui organise l\'information collective ? Quels prérequis (niveau de français, inscription à France Travail) ?',
      'Quels délais entre l\'accord et le démarrage ?'
    ], encadre: true },
    { titre: 'Dans l\'outil', p: ['Suivez l\'OPCO, l\'organisme de formation et chaque employeur dans « Mon suivi » (statut « Interlocuteur à trouver » tant que vous n\'avez pas le bon contact ; rattachement Montpellier ou Toulouse).'] },
    { titre: 'Le cadre', p: ['Présenter l\'idée au chef de service avant tout engagement d\'AGIR auprès d\'un organisme de formation ou d\'un OPCO. L\'organisme et l\'OPCO portent la formation ; AGIR apporte les candidats, les entreprises et l\'accompagnement global.'] }
  ]
};
