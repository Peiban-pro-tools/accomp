# accomp

Outil personnel d'accompagnement emploi-formation dans l'Aude (carte de l'emploi par bassin, passerelles, orientation).

Ce dépôt ne contient que du code et des données publiques. Aucune clé secrète, aucune donnée personnelle.

## Site

- Adresse : https://peiban-pro-tools.github.io/accomp/ (connexion obligatoire, inscriptions fermées).
- Publication automatique sur GitHub Pages à chaque envoi sur `main` (`.github/workflows/pages.yml`).
- Développement local : `npm install` puis `npm run dev`.
- La clé Supabase du fichier `src/config.js` est la clé publique (« publishable ») : elle est faite pour être visible. Les données sont protégées par la connexion et la RLS.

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
4. `04_structures_import.sql` : 388 structures de l'Aude importées de trois sources ouvertes (Annuaire de l'administration de la DILA, data·inclusion, FINESS), avec les colonnes qui gardent leur origine. Peut être relancé : il met à jour les fiches importées sans toucher aux fiches saisies à la main.

### Mettre à jour les structures

1. Télécharger les fichiers récents : data·inclusion (`structures-inclusion-*.geojson`, `services-inclusion-*.geojson`) et FINESS (`finess-structures-mensuel-*.json.gz`) sur data.gouv.fr ; l'Annuaire de l'administration par son API (adresse dans l'en-tête du script).
2. `python3 scripts/gen_04_structures.py ANNUAIRE.json STRUCTURES.geojson SERVICES.geojson FINESS.json.gz supabase/02_bassins_communes.sql supabase/04_structures_import.sql`
3. Coller le script obtenu dans l'éditeur SQL de Supabase.

Les fiches sans coordonnées sont placées par le service de géocodage de l'IGN (Géoplateforme) ; les réponses sont gardées dans `data/geocodage-cache.json`.
