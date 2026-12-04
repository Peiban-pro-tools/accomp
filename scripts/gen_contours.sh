#!/usr/bin/env bash
# Génère les contours utilisés par la carte d'accomp.
#
# Source : IGN, ADMIN EXPRESS COG CARTO (dernière édition), service WFS de la Géoplateforme.
# Licence : Licence Ouverte / Open Licence 2.0 (Etalab). Mention à afficher : « IGN – ADMIN EXPRESS ».
#
# Fichiers produits :
#   data/communes-aude.topojson : les 433 communes de l'Aude (code INSEE + nom).
#     Le bassin n'est PAS dans ce fichier : il vient de la table `communes` de Supabase,
#     et le site regroupe les communes par bassin au moment de l'affichage.
#   data/contexte.topojson : décor de la carte, découpé au cadre de la carte
#     (couche `departements` = départements voisins ; couche `mer`).
#   data/contours-source.json : date de génération et source.
#
# Utilisation (depuis la racine du dépôt) : npm install && bash scripts/gen_contours.sh
set -euo pipefail

WFS="https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&OUTPUTFORMAT=application/json&SRSNAME=EPSG:4326"
COUCHE="ADMINEXPRESS-COG-CARTO.LATEST"

# Cadre de la carte (longitude min, latitude min, longitude max, latitude max) :
# l'Aude au centre, avec une partie seulement des départements voisins et la mer.
CADRE="1.45,42.55,3.50,43.68"

# Simplification des tracés (pourcentage de points gardés) et précision des coordonnées.
SIMPLIF="8%"
QUANTIF="100000"

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
mkdir -p data

echo "1/4 Téléchargement des communes de l'Aude…"
curl -sSf -m 120 "${WFS}&TYPENAMES=${COUCHE}:commune&CQL_FILTER=code_insee_du_departement='11'&COUNT=1000" -o "$TMP/communes.json"

echo "2/4 Téléchargement des départements compris dans le cadre…"
IFS=, read -r X1 Y1 X2 Y2 <<< "$CADRE"
# BBOX en EPSG:4326 : ordre latitude, longitude.
curl -sSf -m 120 "${WFS}&TYPENAMES=${COUCHE}:departement&BBOX=${Y1},${X1},${Y2},${X2},urn:ogc:def:crs:EPSG::4326&COUNT=100" -o "$TMP/departements.json"

echo "3/4 Communes : simplification et TopoJSON…"
npx mapshaper -i "$TMP/communes.json" name=communes \
  -filter-fields code_insee,nom_officiel \
  -rename-fields code=code_insee,nom=nom_officiel \
  -simplify "$SIMPLIF" keep-shapes \
  -o data/communes-aude.topojson format=topojson quantization="$QUANTIF"

echo "4/4 Contexte : départements voisins et mer…"
# Rectangle du cadre.
cat > "$TMP/cadre.json" <<EOF
{"type":"FeatureCollection","features":[{"type":"Feature","properties":{},"geometry":{"type":"Polygon","coordinates":[[[${X1},${Y1}],[${X2},${Y1}],[${X2},${Y2}],[${X1},${Y2}],[${X1},${Y1}]]]}}]}
EOF
# Mer = cadre moins toutes les terres françaises du cadre ; on ne garde que le plus grand
# morceau (la Méditerranée), ce qui écarte les zones hors de France (Andorre, Espagne).
npx mapshaper -i "$TMP/cadre.json" name=mer \
  -erase "$TMP/departements.json" \
  -explode \
  -each 'surface=this.area' \
  -sort surface descending \
  -filter 'this.id === 0' \
  -each 'nom="Mer Méditerranée"' \
  -filter-fields nom \
  -o "$TMP/mer.json" format=geojson
npx mapshaper -i "$TMP/departements.json" name=departements \
  -filter 'code_insee !== "11"' \
  -clip "$TMP/cadre.json" \
  -filter-fields code_insee,nom_officiel \
  -rename-fields code=code_insee,nom=nom_officiel \
  -i "$TMP/mer.json" name=mer combine-files \
  -simplify "$SIMPLIF" keep-shapes \
  -o data/contexte.topojson format=topojson quantization="$QUANTIF" target=*

cat > data/contours-source.json <<EOF
{
  "source": "IGN, ADMIN EXPRESS COG CARTO, dernière édition (${COUCHE}), service WFS de la Géoplateforme",
  "licence": "Licence Ouverte / Open Licence 2.0 (Etalab)",
  "mention": "IGN – ADMIN EXPRESS",
  "genere_le": "$(date -u +%Y-%m-%d)",
  "cadre_lon_lat": [${X1}, ${Y1}, ${X2}, ${Y2}],
  "simplification": "${SIMPLIF}"
}
EOF
echo "Terminé."
ls -la data/
