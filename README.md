# accomp

Outil personnel d'accompagnement emploi-formation dans l'Aude (carte de l'emploi par bassin, passerelles, orientation).

Ce dépôt ne contient que du code et des données publiques. Aucune clé secrète, aucune donnée personnelle.

## Données

- `data/communes-aude.topojson` : contours des 433 communes de l'Aude (code INSEE, nom).
- `data/contexte.topojson` : départements voisins et mer, pour le décor de la carte.
- Source : IGN – ADMIN EXPRESS (COG CARTO), Licence Ouverte 2.0 (Etalab). Détails dans `data/contours-source.json`.
- Pour régénérer : `npm install` puis `npm run contours`.

Le rattachement des communes aux bassins n'est pas dans ces fichiers : il est géré dans la base de données.
