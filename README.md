# accomp

Outil personnel d'accompagnement emploi-formation dans l'Aude (carte de l'emploi par bassin, passerelles, orientation).

Ce dépôt ne contient que du code et des données publiques. Aucune clé secrète, aucune donnée personnelle.

## Site

- Adresse : https://peiban-pro-tools.github.io/accomp/ (connexion obligatoire, inscriptions fermées).
- Publication automatique sur GitHub Pages à chaque envoi sur `main` (`.github/workflows/pages.yml`).
- Développement local : `npm install` puis `npm run dev`.
- La clé Supabase du fichier `src/config.js` est la clé publique (« publishable ») : elle est faite pour être visible. Les données sont protégées par la connexion et la RLS.

## Carte

- Fond : Plan IGN (Géoplateforme, flux WMTS sans clé), affiché avec Leaflet ; pastilles regroupées avec Leaflet.markercluster. Zoom jusqu'au niveau 19 (rue).
- Les bassins sont dessinés à partir des contours officiels des communes ; leur couleur s'efface quand on zoome. Un groupe de fiches au même endroit s'ouvre en liste dans le panneau.
- `src/lib/apercu.js` garde l'ancienne carte dessinée (mini-carte de l'accueil, sans fond).
- Temps de trajet (`src/lib/trajet.js`, bouton sur la carte dans les trois thèmes) : zone atteignable depuis un lieu (ou pour y arriver) en 15, 20, 30 ou 45 min, par le service d'isochrones de l'IGN (`https://data.geopf.fr/navigation/isochrone`, ressource `bdtopo-valhalla`, sans clé, 5 requêtes par seconde au plus). Voiture : temps hors trafic. Scooter 50 cm³ (estimation) : partie commune de la zone « voiture sans autoroute » et de la zone « 45 km/h × durée par la route ». Vélo (estimation) : 15 km/h sur le réseau piéton, sans relief. À pied : profil piéton de l'IGN. Pour 30 et 45 min, bande « moins de la moitié du temps ». Une commune compte si son centre est dans la zone ; les structures selon leur position exacte. Lieu : clic sur la carte, commune (liste locale) ou adresse (géocodage IGN, avec un rappel de ne pas taper l'adresse d'une personne). Rien n'est enregistré : la zone reste en mémoire tant que la page est ouverte.
- Transports (`src/lib/transports.js`, bouton « Transports » sur la carte) : gares SNCF, arrêts des cars liO et des bus urbains (Citibus, RTCA), aires de covoiturage. Clic sur un arrêt ou une gare : départs du jour choisi (ligne par ligne, destination par destination ; trains par axe et par direction) et lignes qui y passent ; clic sur une ligne : tracé en couleur, fiche horaire simplifiée (arrêts principaux) et arrêts dans l'ordre. Mentions automatiques : pas de service le dimanche ou le samedi, période scolaire seulement (vacances de la zone C, académie de Montpellier). Horaires **théoriques** : un avertissement le rappelle sur chaque résultat. Trains : TER (trains et cars) et Intercités, regroupés en 4 axes (Toulouse–Narbonne, Narbonne–Perpignan, Narbonne–Béziers, Carcassonne–Quillan) ; TGV, OUIGO et trains de nuit écartés. Données publiques dans `data/transports/transports-aude.json` et `data/horaires/` (un fichier par ligne, `src/lib/horaires.js`), chargés au premier clic. Les communes desservies sont signalées dans la liste du Temps de trajet.
- Téléphone (`src/lib/feuille-mobile.js`) : les panneaux de la carte montent du bas à trois hauteurs (réduite, moitié, presque plein écran), à changer en glissant ou en touchant la poignée ; un seul panneau visible à la fois (un appui hors des filtres les replie) ; « Voir sur la carte » fait descendre le panneau. Tous les champs à 16 px pour que Safari ne zoome pas la page.
- Vérifier un trajet (`src/lib/verifier-trajet.js` pour le panneau, `src/lib/moteur-trajet.js` pour le calcul ; bouton sur la carte et dans la fiche d'une entreprise) : pour un jour et une heure d'arrivée au travail (ou de départ du travail pour le retour), des solutions combinant les moyens cochés (à pied, vélo, trottinette, scooter 50 et 125, voiture, transports en commun) avec les horaires théoriques de `data/horaires/`. Calcul « Connection Scan » à rebours dans le navigateur (le retour utilise le même calcul sur le temps inversé). Cars liO et trains toujours chargés ; Citibus et RTCA si un de leurs arrêts est à moins de 25 km d'un des deux lieux. Profils testés : à pied aux deux bouts ; moyen garé à l'arrêt côté domicile ; vélo ou trottinette emportés à bord. Premier et dernier kilomètre : distance à vol d'oiseau × 1,3 à vitesse moyenne (à pied 4,5 km/h, vélo 15, trottinette 20, scooter 50 : 30, scooter 125 et voiture : 50), 20 min au plus par défaut pour rejoindre un arrêt en vélo, trottinette, scooter ou voiture (réglable de 5 à 60 min ; si rien n'est trouvé, nouvel essai avec 45 min, signalé), marche maximale réglable de 500 m à 2 km. Être à l'arrêt 2 min avant un bus ou un car, 5 min avant un train. Réglages par défaut : marge 5 min, correspondance 5 min (10 min avec un train). Règles d'emport (`emport()` dans le moteur) d'après le règlement d'accès des cars liO (janvier 2026, art. 4.2), la page « Accès vélo serein » des trains liO, le règlement intérieur de Citibus et celui de la RTCA (juin 2024) ; vélo non plié refusé dans les Intercités et règles des cars TER alignées sur liO [À VÉRIFIER]. Résultats en trois familles, une grosse pastille de couleur chacune (5 décembre 2026) : « Transports en commun » (à pied aux deux bouts, 3 solutions au plus), « Hybride » (un véhicule + car, bus ou train : la meilleure par façon de l'utiliser, sans les combinaisons plus longues que 1,5 fois la plus rapide ou que le même véhicule sur tout le trajet) et « Sans transport en commun ». Un clic ouvre une liste courte (point vert, orange, rouge ou gris = verdict), un clic sur une ligne ouvre le détail. En hybride, une solution par moyen et par arrêt où on le laisse (une gare plus loin avec un train direct reste proposée) ; voiture garée à la gare avec trottinette pliée ou vélo pliant dans le coffre pour la fin du trajet. Rien à l'heure demandée : première arrivée (ou dernier départ) possible ce jour-là, essais toutes les 30 min jusqu'à 5 h. « Voir sur la carte » : tracé des cars et bus d'après leurs lignes, trains de gare en gare, voiture et marche par le service d'itinéraire de l'IGN (`src/lib/trace-itineraire.js`), puis liste des communes de l'Aude traversées. Pendant la vérification, les pastilles de la carte sont cachées (case à décocher). Une solution n'est gardée que si aucune autre ne fait aussi bien ou mieux sur tous les points (heure, correspondances, contraintes, marche). Rien n'est enregistré. Contrôle : sur 1 440 trajets tirés au hasard, chaque solution respecte les horaires des fichiers, les jours de circulation, les correspondances, la marche maximale et les règles d'emport ; après la refonte, 300 trajets tirés au hasard sans erreur (familles, heures, temps d'accès).
- Une seule carte, trois thèmes (`#/carte?theme=structures|emploi|logement`, voir `src/lib/themes.js`).
- Thème Logement (`src/views/logement.js`) : communes coloriées selon le loyer privé T1-T2 ou T3 et plus (en euros par mois), la tension du logement social (demandes pour 1 attribution, T1-T2 ou T3 et plus, 19 communes relevées) ou le parc social (logements pour 100 résidences principales) ; bassins en contour seul ; fiche par commune ; leviers (fiches du script 07 et simulateur APL de la CAF). Palette séquentielle du jaune au rouge brique, seuils fixes (à revoir si les loyers bougent beaucoup d'une année à l'autre).

## Prospection

- Page `#/prospection` (`src/views/suivi.js`, `src/views/suivi.css`, données `src/lib/suivi.js`) : suivi des contacts de prospection (entreprises, partenaires sociaux et institutionnels, logement). Bandeau « À faire » (relances en retard, du jour, des 7 jours), liste filtrable (type, statut, bassin, rattachement régional Montpellier ou Toulouse, recherche), fiche d'un contact (prochaine étape, interlocuteur, journal des échanges), ajout à la main (`#/prospection?nouveau=1`). Statuts : Interlocuteur à trouver, À contacter, Contactée, En discussion, Partenaire, Pas pour l'instant, Sans suite ; à chaque statut, une relance est proposée (délais réglables, gardés dans le navigateur).
- Carnet des partenaires (onglet de la page, `#/prospection?carnet=1`) : contacts au statut « Partenaire », avec ce qu'ils acceptent concrètement (entreprises : immersions, recrutement, visites, ateliers, offres ; partenaires : orientations, co-animation, informations ; logement : logements, Visale, intermédiation locative), métiers ou logements concernés, conditions ; filtres par type et par engagement. Un contact qui passe en « Partenaire » ouvre directement ce formulaire.
- Sur la carte (trois thèmes), chaque partenaire a une pastille à part (carré vert à étoile, `src/lib/couche-partenaires.js`), posée sur la structure, l'entreprise ou, à défaut, le centre de la commune ; clic : ce qu'il accepte et lien vers la fiche du suivi.
- Bouton « Suivre » dans les fiches de la carte (entreprise ou structure, thèmes Emploi et Structures) ; une fois suivie, le bouton mène à la fiche du suivi.
- Les anciens liens `#/prospection?metier=…&bassin=…` ouvrent toujours le thème Emploi de la carte.
- Cahier des charges : document « cahier-des-charges-prospection » du projet Claude « AGIR Aude » (lots suivants : bilan chiffré, guide, personnes par commune).

## Données

- `data/communes-aude.topojson` : contours des 433 communes de l'Aude (code INSEE, nom).
- `data/contexte.topojson` : départements voisins et mer, pour le décor de la carte.
- Source : IGN – ADMIN EXPRESS (COG CARTO), Licence Ouverte 2.0 (Etalab). Détails dans `data/contours-source.json`.
- Pour régénérer : `npm install` puis `npm run contours`.

Le rattachement des communes aux bassins n'est pas dans ces fichiers : il est géré dans la base de données.

## Base de données (Supabase)

Scripts SQL dans `supabase/`, à lancer dans l'ordre dans l'éditeur SQL de Supabase (déjà lancés le 4 décembre 2026) :

1. `01_schema_v1.sql` : tables, RLS et droits explicites (rien pour `anon`).
2. `02_bassins_communes.sql` : 4 bassins BMO et 433 communes (rattachement provisoire par intercommunalité).
3. `03_bmo_2026.sql` : 159 métiers et 370 lignes de l'enquête BMO 2026 pour l'Aude (France Travail).
4. `04_structures_import.sql` : 388 structures de l'Aude importées de trois sources ouvertes (Annuaire de l'administration de la DILA, data·inclusion, FINESS), avec les colonnes qui gardent leur origine. Peut être relancé : il met à jour les fiches importées sans toucher aux fiches saisies, corrigées ou retirées à la main.
5. `05_logement_mobilite.sql` : type « Hébergement temporaire » (masqué par défaut) et fiches logement et mobilité trouvées sur des sources officielles.
6. `06_logement_social.sql` : logement social par commune. Parc RPLS au 1er janvier 2025 (SDES, 148 communes, 19 270 logements) ; demandes en attente et attributions 2025 par typologie et par bailleur (demande-logement-social.gouv.fr, 19 communes, plus de 80 % du parc). Données dans `data/logement/`. Peut être relancé.
7. `07_fiches_modifiables.sql` : colonnes `modifiee_main` (fiche corrigée depuis le site, jamais écrasée par un import), `fermee` (suppression douce : « n'existe plus », rétablissable) et `sans_accueil_physique` (dispositifs affichés dans le point « Sans accueil physique » en mer : FSL de l'Aude, Visale, Plateforme nationale pour le logement des réfugiés). À lancer avant toute nouvelle relance de 04 ou 05.
8. `08_loyers_prives.sql` : loyers du parc privé (carte des loyers 2025, ANIL) pour les 433 communes de l'Aude et 4 types de biens (appartement, T1-T2, T3 et plus, maison), avec la fourchette et le niveau de calcul (commune, maille ou EPCI). Mention obligatoire à l'affichage : « Estimations ANIL, à partir des données du Groupe SeLoger et de leboncoin ». Peut être relancé.

9. `09_entreprises.sql` : nomenclature NAF rév. 2 (INSEE : 21 sections, 88 divisions, 732 sous-classes) et table `entreprises` (établissements actifs de l'Aude, base Sirene), lisible seulement une fois connecté, sans écriture depuis le site. **Les données ne sont pas dans ce dépôt** : les entreprises individuelles portent le nom d'une personne. Elles sont générées dans `prive/` (ignoré par git) en morceaux de 2 500 lignes, à coller l'un après l'autre : `09_entreprises_lot1_partie_NN.sql` (effectif connu, au moins 1 salarié), puis `09_entreprises_lot2_partie_NN.sql` (employeurs à effectif non connu).
10. `prive/10_structures_sirene.sql` (hors dépôt) : agences d'intérim (NAF 78.20Z, type « Emploi ») et auto-écoles (NAF 85.53Z, type « Mobilité ») en activité, ajoutées aux structures (origine `sirene`), sans doublon avec une fiche déjà présente sous un nom proche dans la même commune. Une entreprise individuelle sans enseigne s'appelle « Auto-école à [commune] » (pas de nom de personne dans les structures).

11. `11_rome_secteurs.sql` : fiches ROME 4.0 (France Travail, octobre 2026, 1 923 fiches), classement des fiches ROME par secteur NAF (« Arborescence secteurs NAF du ROME », 3 626 liens) et correspondance FAP 2021 → ROME (DARES, extraite du PDF « Table de correspondance FAP / Libellés PCS / Rome » : 956 liens, 697 pour les métiers du BMO). Sert au filtre « Métier (BMO) » de la Prospection et à la rubrique « Métiers qui recrutent dans ce secteur ». 4 métiers du BMO n'ont pas de code ROME (banque et assurance : QAX02, QBX01, QCX01, QDX01). Rapprochement indicatif. Générateur : `python3 scripts/gen_11_rome.py ARBO_PRINCIPALE.xlsx ARBO_SECTEURS_NAF.xlsx FAP_ROME.csv > supabase/11_rome_secteurs.sql` (le CSV `fap;rome` est tiré du PDF de la DARES avec `pdftotext -layout`).
12. `12_coordonnees_entreprises.sql` : table privée `entreprises_coordonnees` (téléphone, courriel, site, adresse de candidature, interlocuteur avec nom, fonction et ligne directe, note de 500 caractères au plus), une fiche par entreprise et par utilisatrice, visible et modifiable seulement par son autrice. Données personnelles : jamais dans ce dépôt.
13. `13_reclassement_structures.sql` : reclassement après la revue des structures du 4 décembre 2026 (décisions d'Ophélie) : colonne `etiquettes` (filtres « Apprentissage du français », « Santé », « Garde d'enfants »), 50 fiches corrigées (type ou catégorie, dont les 26 sans catégorie), 9 groupes de doublons fusionnés (fiche la plus complète gardée et complétée, 11 fiches retirées avec le motif « Doublon de … », rétablissables). Les fiches déjà corrigées à la main ne sont pas touchées ; les fiches corrigées sont marquées « corrigées à la main » pour qu'un nouvel import ne défasse rien. Revue : `python3 scripts/revue_structures.py structures.csv dossier/` ; générateur : `python3 scripts/gen_13_reclassement.py dossier/revue.csv export-structures.csv supabase/13_reclassement_structures.sql`.
14. `14_suivi_prospection.sql` : tables privées `prospection_suivi` (contacts suivis : type, SIRET ou structure liée, commune, secteur, statut, rattachement régional, prochaine relance, action prévue, interlocuteur avec nom, note) et `prospection_echanges` (journal : date, moyen, interlocuteur, objet, résultat, suite) ; RLS propriétaire et droits explicites ; un échange ne peut viser qu'un contact de la même utilisatrice. Nom de l'interlocuteur permis (décision d'Ophélie du 5 décembre 2026) ; jamais de donnée identifiante d'une personne accompagnée. L'ancienne table `contacts_entreprises` n'est plus utilisée. Contrôle : affiche 0 et 0. Peut être relancé.
14b. `14b_carnet_partenaires.sql` : carnet des partenaires, colonnes `engagements` (liste contrôlée), `metiers_concernes` et `conditions` dans `prospection_suivi`. Numéroté 14b pour laisser 15 et suivants aux trajets. Contrôle : affiche 3. Peut être relancé.

Courriels : depuis le 4 décembre 2026, la base garde aussi les adresses nominatives publiées par data·inclusion. Ce sont des données personnelles : elles restent dans la base protégée et **ne sont jamais dans ce dépôt public**. Le `04_structures_import.sql` du dépôt est généré avec `ACCOMP_COURRIELS=strict` (sans adresses nominatives) ; la version complète est générée sans cette variable dans `prive/` (ignoré par git) et collée directement dans Supabase.

### Mettre à jour le logement social (une fois par an)

1. RPLS : télécharger « Données nationales : régions, départements, EPCI et communes – RPLS au 1er janvier AAAA » (statistiques.developpement-durable.gouv.fr, publié vers janvier), puis `python3 scripts/gen_06_logement_social.py --rpls FICHIER.xlsx`.
2. Demandes et attributions : relever les mêmes communes sur https://www.demande-logement-social.gouv.fr/offres-par-commune et créer les CSV de la nouvelle année sur le modèle de `demande-logement-social-*-2025.csv` ; adapter les noms de fichiers et l'année en tête du générateur.
3. `python3 scripts/gen_06_logement_social.py supabase/06_logement_social.sql`, puis coller le script dans l'éditeur SQL de Supabase.

### Mettre à jour les loyers du privé (une fois par an, nouvelle carte vers décembre)

1. Télécharger les 4 fichiers de la carte des loyers sur data.gouv.fr (« Carte des loyers – Indicateurs de loyers d'annonce par commune »). Ils ont des noms en code : pour les reconnaître, compter les valeurs distinctes de `id_zone` et les comparer au nombre de mailles indiqué dans le guide d'utilisation.
2. `python3 scripts/gen_08_loyers_prives.py --appartement A.json --t1t2 B.json --t3plus C.json --maison D.json` (adapter l'année et les surfaces de référence en tête du script si le guide les change).
3. `python3 scripts/gen_08_loyers_prives.py supabase/08_loyers_prives.sql`, puis coller le script dans l'éditeur SQL de Supabase.

### Mettre à jour les transports (automatique, chaque lundi)

La tâche GitHub « Mettre à jour les transports » (`.github/workflows/maj-transports.yml`) tourne chaque lundi vers 4 h 17 (heure d'hiver) : elle retélécharge tout (`scripts/telecharger_transports.py` lit l'adresse du dernier fichier de chaque réseau dans l'API de transport.data.gouv.fr), refait `data/transports` et `data/horaires`, enregistre le changement dans le dépôt et republie le site. On peut aussi la lancer à la main (onglet Actions → « Mettre à jour les transports » → « Run workflow »).

Sécurité : avec `--controle`, le générateur refuse d'écrire si un réseau perd plus d'un quart de ses lignes, ou la moitié de ses courses avec un nouveau fichier ; la tâche apparaît alors en échec et le site garde les données précédentes.

À la main (même chose, sur un ordinateur) :
1. `python3 scripts/telecharger_transports.py /tmp/tc` (ajouter `--garder rtca=DOSSIER` pour utiliser un fichier RTCA déjà téléchargé et dézippé).
2. `python3 scripts/gen_transports.py --controle --lio /tmp/tc/lio --citibus /tmp/tc/citibus --rtca /tmp/tc/rtca --sncf /tmp/tc/sncf --gares /tmp/tc/gares.json --covoiturage /tmp/tc/covoiturage.geojson --vacances /tmp/tc/vacances.json`
3. Licences : liO, horaires SNCF et gares SNCF sous ODbL (base dérivée publiée sous la même licence, sources citées dans le fichier et dans le site) ; Citibus, RTCA, covoiturage et calendrier scolaire sous Licence Ouverte 2.0.

À surveiller : les fichiers arrivent à échéance (RTCA : 3 janvier 2027 ; Citibus : 2 juillet 2027 ; liO : 31 août 2027 ; SNCF : environ 5 mois glissants). Tant qu'un réseau n'a pas publié son nouveau fichier, le site affiche « horaires publiés jusqu'au … » pour les dates suivantes.

### Mettre à jour les structures

1. Télécharger les fichiers récents : data·inclusion (`structures-inclusion-*.geojson`, `services-inclusion-*.geojson`) et FINESS (`finess-structures-mensuel-*.json.gz`) sur data.gouv.fr ; l'Annuaire de l'administration par son API (adresse dans l'en-tête du script).
2. `python3 scripts/gen_04_structures.py ANNUAIRE.json STRUCTURES.geojson SERVICES.geojson FINESS.json.gz supabase/02_bassins_communes.sql supabase/04_structures_import.sql`
3. Coller le script obtenu dans l'éditeur SQL de Supabase.

Les fiches sans coordonnées sont placées par le service de géocodage de l'IGN (Géoplateforme) ; les réponses sont gardées dans `data/geocodage-cache.json`.

### Mettre à jour les entreprises (Sirene)

1. Clé de l'API Sirene (portail-api.insee.fr) : jamais dans le dépôt. La mettre dans la variable `INSEE_API_KEY`, ou dans un fichier indiqué par `INSEE_API_KEY_FILE`.
2. `python3 scripts/sirene_telecharger.py DOSSIER_HORS_DEPOT` : établissements de l'Aude (effectif connu, employeurs, intérim, auto-écoles), environ 15 minutes (30 requêtes par minute au plus).
3. Nomenclature NAF de l'INSEE (https://www.insee.fr/fr/information/2120875) : `naf2008_liste_n1.xls`, `naf2008_liste_n2.xls`, `naf2008_liste_n5.xls`, `naf2008_5_niveaux.xls` dans un dossier.
4. `python3 scripts/gen_09_entreprises.py DOSSIER_HORS_DEPOT DOSSIER_NAF supabase/02_bassins_communes.sql supabase prive` (paquets Python : `pandas`, `xlrd`, `pyproj`).
5. Coller dans l'éditeur SQL de Supabase : `supabase/09_entreprises.sql`, puis les morceaux de `prive/` dans l'ordre, puis `prive/10_structures_sirene.sql`.

Tri : on ne garde que les établissements **actifs aujourd'hui** (période en cours de Sirene), en diffusion complète. Attention : un filtre `periode(...)` de l'API renvoie aussi des établissements fermés qui ont été actifs dans le passé ; le générateur les écarte. Positions : coordonnées Sirene (Lambert 93), sinon adresse géocodée par l'IGN (cache dans le dossier hors dépôt), sinon centre de la commune.
