// Carte de l'emploi : fond Plan IGN (Géoplateforme) avec Leaflet, bassins dessinés à partir des contours
// officiels des communes (IGN – ADMIN EXPRESS) et pastilles des structures regroupées quand elles sont proches.
import L from './leaflet-global.js';
import 'leaflet.markercluster';
import { ICON_PATHS, TYPES, icon } from './icons.js';
import { contoursBassins, centreCommune, sansAccueil, SOURCE_CARTE, frontieresDepartements, communesGeo } from './apercu.js';

export { centreCommune, sansAccueil };

// Entreprises (page Prospection) : pastilles gris foncé, pour ne pas les confondre avec les types de besoins.
export const COULEUR_ENTREPRISE = '#46504A';

const ACCENT = '#3F6B4E';
// Au large de Port-la-Nouvelle, assez près de la côte pour rester visible quand la carte montre toute l'Aude.
const POSITION_MER = [42.99, 3.16];
// Zone dans laquelle on peut se déplacer (l'Aude et ses abords).
const LIMITES = L.latLngBounds([42.25, 1.1], [43.95, 3.85]);
// Au-delà de ce zoom, un clic sur un bassin ne zoome plus dessus (on regarde les rues).
const ZOOM_BASSINS = 10;
// Groupe dont toutes les pastilles tiennent dans ce rayon : on montre la liste au lieu de zoomer.
const RAYON_LISTE_M = 40;

const PLAN_IGN = 'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0'
  + '&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&STYLE=normal&TILEMATRIXSET=PM&FORMAT=image/png'
  + '&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}';

// classes : marques de plus (La Bonne Boîte : « potentiel-fort », « potentiel-oui », « hors-base »).
function iconePastille(type, choisie, renseignee = false, classes = '') {
  const couleur = type === 'entreprise' ? COULEUR_ENTREPRISE : TYPES[type].color;
  return L.divIcon({
    className: 'pastille-leaflet',
    html: `<span class="pastille${choisie ? ' choisie' : ''}${renseignee ? ' renseignee' : ''}${classes ? ` ${classes}` : ''}" style="background:${couleur}"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[type]}</svg></span>`,
    iconSize: [30, 30], iconAnchor: [15, 15]
  });
}

function iconeGroupe(n) {
  const taille = n >= 50 ? 44 : n >= 10 ? 38 : 32;
  return L.divIcon({
    className: 'groupe-leaflet',
    html: `<span class="groupe" style="width:${taille}px;height:${taille}px">${n}</span>`,
    iconSize: [taille, taille], iconAnchor: [taille / 2, taille / 2]
  });
}

function iconeMer(n, actif) {
  return L.divIcon({
    className: 'mer-leaflet',
    html: `<span class="mer-point${actif ? ' actif' : ''}">${n}</span><span class="mer-libelle">Sans accueil<br>physique</span>`,
    iconSize: [40, 40], iconAnchor: [20, 20]
  });
}

export function creerCarte(conteneur, options) {
  const {
    ref, marges = () => ({ haut: 24, droite: 24, bas: 24, gauche: 24 }),
    surBassin = () => {}, surStructure = () => {}, surFond = () => {}, surGroupe = () => {}, surSansAccueil = () => {},
    surEntreprise = () => {},
    // Thème Logement : communes coloriées. { couleur(code) → couleur ou null, bulle(code) → texte, surCommune(code) }
    // Dans ce mode, les bassins ne sont plus remplis : on garde seulement leur contour.
    communes = null
  } = options;

  const div = document.createElement('div');
  div.className = 'carte-leaflet';
  conteneur.prepend(div);

  const carte = L.map(div, {
    zoomControl: false, minZoom: 7, maxZoom: 19, zoomSnap: 0.25, zoomDelta: 1, wheelPxPerZoomLevel: 90,
    maxBounds: LIMITES, maxBoundsViscosity: 0.8, attributionControl: true
  });
  carte.attributionControl.setPrefix(false);
  L.tileLayer(PLAN_IGN, {
    maxZoom: 19, minZoom: 6, tileSize: 256, crossOrigin: true,
    attribution: `Fond : <a href="https://geoservices.ign.fr/planign" target="_blank" rel="noopener">Plan IGN</a> · Contours : ${SOURCE_CARTE}`
  }).addTo(carte);
  L.control.zoom({ position: 'topright', zoomInTitle: 'Zoomer', zoomOutTitle: 'Dézoomer' }).addTo(carte);
  L.control.scale({ position: 'bottomright', imperial: false }).addTo(carte);

  // Bassins
  const bassinsGeo = contoursBassins(ref.communes);
  const bassinsInfo = new Map(ref.bassins.map((b) => [b.code, b]));
  const couchesBassins = new Map();
  const tout = L.latLngBounds([]);
  let cible = null;
  for (const [code, geom] of bassinsGeo) {
    const info = bassinsInfo.get(code);
    const couche = L.geoJSON(geom, {
      interactive: !communes,
      style: { color: '#FFFFFF', weight: 2, fillColor: info ? info.couleur : '#CCCCCC', fillOpacity: communes ? 0 : 0.42 }
    });
    if (!communes) {
      couche.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        if (carte.getZoom() < ZOOM_BASSINS) surBassin(code); else surFond();
      });
      couche.bindTooltip(info ? info.nom_affiche : code, { sticky: true, direction: 'top', className: 'bulle-bassin' });
    }
    couche.addTo(carte);
    couchesBassins.set(code, couche);
    tout.extend(couche.getBounds());
  }

  // Limites des départements, au-dessus des bassins : l'Aude en trait foncé, les voisins en tirets.
  const limites = frontieresDepartements();
  const traitAude = L.geoJSON(limites.aude, { interactive: false, style: { color: '#1E2420', weight: 2.5, opacity: 0.75, fill: false } }).addTo(carte);
  const traitVoisins = L.geoJSON(limites.voisins, { interactive: false, style: { color: '#4A514B', weight: 1.8, opacity: 0.7, dashArray: '8 6', fill: false } }).addTo(carte);

  // Communes coloriées (thème Logement), sous les contours des bassins.
  let coucheCommunes = null;
  let communeChoisie = null;
  const NON_RENSEIGNE = '#E9E7E0';
  function styleCommune(code) {
    const z = carte.getZoom();
    // Plus on zoome, plus la couleur s'efface pour laisser lire les rues.
    const opacite = z < 10 ? 0.8 : z < 11.5 ? 0.62 : z < 13 ? 0.42 : 0.25;
    const couleur = communes.couleur(code);
    const choisie = code === communeChoisie;
    return {
      fillColor: couleur || NON_RENSEIGNE, fillOpacity: couleur ? opacite : opacite * 0.7,
      color: choisie ? '#1E2420' : '#FFFFFF', weight: choisie ? 3 : 0.6, opacity: choisie ? 1 : 0.9
    };
  }
  if (communes) {
    carte.createPane('communes').style.zIndex = 390;
    coucheCommunes = L.geoJSON({ type: 'FeatureCollection', features: communesGeo() }, {
      pane: 'communes',
      style: (f) => styleCommune(f.properties.code),
      onEachFeature: (f, couche) => {
        couche.bindTooltip(() => communes.bulle(f.properties.code), { sticky: true, direction: 'top', className: 'bulle-bassin' });
        couche.on('click', (e) => { L.DomEvent.stopPropagation(e); communes.surCommune(f.properties.code); });
      }
    }).addTo(carte);
  }
  function colorierCommunes() {
    if (!coucheCommunes) return;
    coucheCommunes.eachLayer((c) => {
      c.setStyle(styleCommune(c.feature.properties.code));
      if (c.feature.properties.code === communeChoisie) c.bringToFront();
    });
  }
  function choisirCommune(code) {
    communeChoisie = code || null;
    colorierCommunes();
  }

  function styleBassins() {
    const z = carte.getZoom();
    if (communes) {
      // Thème Logement : contour seul ; le bassin choisi en trait plus épais.
      for (const [code, couche] of couchesBassins) {
        const actif = code === cible;
        couche.setStyle({ fillOpacity: 0, color: actif ? ACCENT : '#1E2420', weight: actif ? 3.5 : 1.6, opacity: actif ? 1 : 0.55 });
        if (actif) couche.bringToFront();
      }
      colorierCommunes();
      traitVoisins.bringToFront();
      traitAude.bringToFront();
      return;
    }
    // Plus on zoome, plus la couleur s'efface pour laisser lire les rues.
    const attenuation = z < 9.5 ? 1 : z < 11 ? 0.55 : z < 13 ? 0.3 : 0.12;
    for (const [code, couche] of couchesBassins) {
      const actif = code === cible;
      const base = cible ? (actif ? 0.55 : 0.16) : 0.42;
      const couleur = bassinsInfo.get(code)?.couleur || '#CCCCCC';
      couche.setStyle({
        fillOpacity: base * attenuation,
        color: actif ? ACCENT : (z >= 11 ? couleur : '#FFFFFF'),
        weight: actif ? 4 : (z >= 11 ? 3 : 2)
      });
      if (actif) couche.bringToFront();
    }
    traitVoisins.bringToFront();
    traitAude.bringToFront();
  }

  // Pastilles des structures (regroupées quand elles sont proches)
  const groupes = L.markerClusterGroup({
    showCoverageOnHover: false, zoomToBoundsOnClick: false, spiderfyOnMaxZoom: false,
    maxClusterRadius: (z) => (z >= 16 ? 24 : 44), iconCreateFunction: (c) => iconeGroupe(c.getChildCount())
  });
  groupes.on('clusterclick', (e) => {
    const membres = e.layer.getAllChildMarkers();
    const b = e.layer.getBounds();
    const etendue = b.getNorthWest().distanceTo(b.getSouthEast());
    if (etendue < RAYON_LISTE_M || carte.getZoom() >= carte.getMaxZoom() - 0.5) {
      // Deux listes : les structures, puis les entreprises (page Prospection).
      surGroupe(membres.map((m) => m.options.idStructure).filter(Boolean), membres.map((m) => m.options.idEntreprise).filter(Boolean));
    } else {
      e.layer.zoomToBounds({ padding: [50, 50], maxZoom: 18 });
    }
  });
  carte.addLayer(groupes);

  const marqueurs = new Map();
  for (const s of ref.structures) {
    if (sansAccueil(s) || !TYPES[s.type_besoin]) continue;
    const m = L.marker([Number(s.lat), Number(s.lng)], {
      icon: iconePastille(s.type_besoin, false), idStructure: s.id, title: `${TYPES[s.type_besoin].label} : ${s.nom}`,
      alt: s.nom, keyboard: true, riseOnHover: true
    });
    m.on('click', (e) => { L.DomEvent.stopPropagation(e); surStructure(s.id); });
    marqueurs.set(s.id, { m, s });
  }

  // Point « Sans accueil physique » en mer
  const pointMer = L.marker(POSITION_MER, { icon: iconeMer(0, false), keyboard: true, title: 'Dispositifs sans accueil physique', zIndexOffset: 500 });
  pointMer.on('click', (e) => { L.DomEvent.stopPropagation(e); surSansAccueil(); });
  pointMer.addTo(carte);

  carte.on('click', () => surFond());
  carte.on('zoomend', styleBassins);

  // Entreprises : remplacées à chaque recherche. Sans position Sirene, au centre de la commune.
  // renseignees : SIRET des entreprises dont l'utilisatrice a noté les coordonnées (pastille cerclée).
  // marques : classes de plus par SIRET (e.marques, La Bonne Boîte), gardées pour les changements d'icône.
  const marqueursEntreprises = new Map();
  const marques = new Map();
  let renseignees = new Set();
  function entreprises(liste, dejaRenseignees = renseignees) {
    renseignees = dejaRenseignees;
    marqueursEntreprises.clear();
    marques.clear();
    for (const e of liste) {
      const pos = e.lat != null ? { lat: Number(e.lat), lng: Number(e.lng) } : centreCommune(e.commune_insee);
      if (!pos) continue;
      if (e.marques) marques.set(e.siret, e.marques);
      const m = L.marker([pos.lat, pos.lng], {
        icon: iconePastille('entreprise', false, renseignees.has(e.siret), e.marques || ''), idEntreprise: e.siret, title: `Entreprise : ${e.nom}`,
        alt: e.nom, keyboard: true, riseOnHover: true
      });
      m.on('click', (ev) => { L.DomEvent.stopPropagation(ev); surEntreprise(e.siret); });
      marqueursEntreprises.set(e.siret, m);
    }
  }

  let selectionCourante = null;
  // garder : filtre de plus sur les structures (étiquettes, structures d'insertion), ou null.
  function filtrer(typesMasques, selection, merOuverte = false, garder = null) {
    groupes.clearLayers();
    const visibles = [];
    for (const { m, s } of marqueurs.values()) {
      if (typesMasques.has(s.type_besoin) || (garder && !garder(s))) continue;
      if (s.id === selection || s.id === selectionCourante) m.setIcon(iconePastille(s.type_besoin, s.id === selection));
      visibles.push(m);
    }
    for (const [siret, m] of marqueursEntreprises) {
      if (siret === selection || siret === selectionCourante) m.setIcon(iconePastille('entreprise', siret === selection, renseignees.has(siret), marques.get(siret) || ''));
      visibles.push(m);
    }
    groupes.addLayers(visibles);
    selectionCourante = selection;
    const n = ref.structures.filter((s) => sansAccueil(s) && !typesMasques.has(s.type_besoin) && (!garder || garder(s))).length;
    pointMer.setIcon(iconeMer(n, merOuverte));
    pointMer.setOpacity(n ? 1 : 0);
  }

  function vueBornes(bornes, anime) {
    const m = marges();
    carte.fitBounds(bornes, {
      paddingTopLeft: [m.gauche, m.haut], paddingBottomRight: [m.droite, m.bas],
      animate: anime, duration: 0.3
    });
  }

  function zoomer(code, anime = true) {
    cible = code;
    const couche = code && couchesBassins.get(code);
    vueBornes(couche ? couche.getBounds() : tout, anime);
    styleBassins();
  }

  // Centre la carte sur une structure choisie dans une liste (sans changer le zoom s'il est déjà fort).
  function montrer(id) {
    const m = marqueurs.get(id)?.m || marqueursEntreprises.get(id);
    if (!m) return;
    groupes.zoomToShowLayer(m, () => {});
  }

  // Cadre la carte sur les entreprises affichées (sans dépasser le zoom 14 pour garder le repère des rues).
  // Après une saisie de coordonnées : met à jour le cercle d'une pastille.
  function marquerRenseignee(siret, oui) {
    if (oui) renseignees.add(siret); else renseignees.delete(siret);
    marqueursEntreprises.get(siret)?.setIcon(iconePastille('entreprise', siret === selectionCourante, oui, marques.get(siret) || ''));
  }

  // ---------------------------------------------------------------- Temps de trajet
  // Zone atteignable dessinée par-dessus la carte : hors zone atténué (jamais effacé), zone en contour accent,
  // bande intérieure (moins de la moitié du temps) un peu plus marquée. Rien n'est cliquable dans ce volet.
  const voletTrajet = carte.createPane('trajet');
  voletTrajet.style.zIndex = 620;
  voletTrajet.style.pointerEvents = 'none';
  let couchesTrajet = [];
  const versLeaflet = (anneau) => anneau.map(([lng, lat]) => [lat, lng]);
  const polygones = (geom) => (geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates);
  function effacerZone() {
    for (const c of couchesTrajet) c.remove();
    couchesTrajet = [];
  }
  function afficherZone(zone) {
    effacerZone();
    if (!zone) return;
    const opts = { pane: 'trajet', interactive: false };
    // Masque : un grand rectangle percé par la zone ; les trous de la zone (endroits non atteints) restent atténués.
    const monde = [[-89, -179], [-89, 179], [89, 179], [89, -179]];
    const ext = polygones(zone.exterieure);
    const masque = [[monde, ...ext.map((p) => versLeaflet(p[0]))], ...ext.flatMap((p) => p.slice(1).map((t) => [versLeaflet(t)]))];
    couchesTrajet.push(L.polygon(masque, { ...opts, stroke: false, fillColor: '#FFFFFF', fillOpacity: 0.6 }));
    if (zone.interieure) {
      couchesTrajet.push(L.polygon(polygones(zone.interieure).map((p) => p.map(versLeaflet)), { ...opts, color: ACCENT, weight: 2, dashArray: '6 6', fillColor: ACCENT, fillOpacity: 0.12 }));
    }
    couchesTrajet.push(L.polygon(ext.map((p) => p.map(versLeaflet)), { ...opts, color: ACCENT, weight: 3, fill: false }));
    couchesTrajet.push(L.circleMarker([zone.point.lat, zone.point.lng], { ...opts, radius: 7, color: '#FFFFFF', weight: 3, fillColor: '#1E2420', fillOpacity: 1 }));
    for (const c of couchesTrajet) c.addTo(carte);
  }
  // basMini : place à garder en bas (panneau du temps de trajet sur téléphone).
  function cadrerZone(zone, basMini = 0) {
    if (!zone) return;
    const b = L.geoJSON(zone.exterieure).getBounds();
    const m = marges();
    carte.fitBounds(b, { paddingTopLeft: [m.gauche, m.haut], paddingBottomRight: [m.droite, Math.max(m.bas, basMini)], animate: true, duration: 0.3 });
  }
  const pointDepuisEvenement = (e) => carte.mouseEventToLatLng(e);
  function cadrerCommune(code) {
    const f = communesGeo().find((x) => x.properties.code === code);
    if (!f) return;
    const m = marges();
    carte.fitBounds(L.geoJSON(f).getBounds(), { paddingTopLeft: [m.gauche, m.haut], paddingBottomRight: [m.droite, m.bas], maxZoom: 13, animate: true, duration: 0.3 });
  }

  // ---------------------------------------------------------------- Transports (gares, arrêts, aires de covoiturage, lignes)
  // Volet sous la zone du temps de trajet ; arrêts affichés selon le zoom pour ne pas noyer la carte.
  carte.createPane('transports').style.zIndex = 610;
  carte.createPane('ligneTC').style.zIndex = 605;
  const coucheTC = { gare: L.layerGroup(), lio: L.layerGroup(), urbain: L.layerGroup(), covoit: L.layerGroup() };
  let coucheLigne = null;
  let tcVisibles = null;
  const ZOOM_TC = { gare: 0, covoit: 0, lio: 9.5, urbain: 12 };
  function iconeTC(type, choisi) {
    const nom = type === 'gare' ? 'train' : 'voiture';
    return L.divIcon({
      className: '', iconSize: [26, 26], iconAnchor: [13, 13],
      html: `<span class="pastille-tc pastille-${type}${choisi ? ' choisie' : ''}">${icon(nom, 15)}</span>`
    });
  }
  function majVisibiliteTC() {
    const z = carte.getZoom();
    for (const [k, g] of Object.entries(coucheTC)) {
      const voir = tcVisibles && tcVisibles.has(k) && z >= ZOOM_TC[k];
      if (voir && !carte.hasLayer(g)) g.addTo(carte);
      if (!voir && carte.hasLayer(g)) g.remove();
    }
  }
  carte.on('zoomend', majVisibiliteTC);
  // donnees : { arrets, gares, covoiturage } ; actions : { surArret(id), surGare(i), surAire(i) } ; types : Set des couches visibles.
  function afficherTransports(donnees, actions, types) {
    for (const g of Object.values(coucheTC)) g.clearLayers();
    const opts = { pane: 'transports', bubblingMouseEvents: false };
    for (const [id, a] of Object.entries(donnees.arrets)) {
      if (!a.commune || a.r === 'train') continue; // hors de l'Aude : seulement avec leur ligne ; gares : pictogramme à part
      const urbain = a.r !== 'lio';
      const m = L.circleMarker([a.lat, a.lng], {
        ...opts, radius: urbain ? 4 : 5.5, color: urbain ? '#1E2420' : '#FFFFFF', weight: urbain ? 1.5 : 2,
        fillColor: urbain ? '#FFFFFF' : '#1E2420', fillOpacity: 1
      });
      m.bindTooltip(a.nom, { direction: 'top', className: 'bulle-bassin' });
      m.on('click', () => actions.surArret(id));
      m.addTo(urbain ? coucheTC.urbain : coucheTC.lio);
    }
    donnees.gares.forEach((g, i) => {
      L.marker([g.lat, g.lng], { ...opts, icon: iconeTC('gare') }).bindTooltip(`Gare de ${g.nom}`, { direction: 'top', className: 'bulle-bassin' })
        .on('click', () => actions.surGare(i)).addTo(coucheTC.gare);
    });
    donnees.covoiturage.forEach((c, i) => {
      L.marker([c.lat, c.lng], { ...opts, icon: iconeTC('covoit') }).bindTooltip(c.nom, { direction: 'top', className: 'bulle-bassin' })
        .on('click', () => actions.surAire(i)).addTo(coucheTC.covoit);
    });
    tcVisibles = types;
    majVisibiliteTC();
  }
  function typesTransports(types) { tcVisibles = types; majVisibiliteTC(); }
  function effacerLigne() { if (coucheLigne) { coucheLigne.remove(); coucheLigne = null; } }
  // Ligne choisie : tracé à la couleur du réseau (avec un liseré blanc), tous ses arrêts, cadrage.
  function afficherLigne(ligne, arrets, surArret) {
    effacerLigne();
    coucheLigne = L.layerGroup();
    for (const t of ligne.traces) {
      L.polyline(t, { pane: 'ligneTC', color: '#FFFFFF', weight: 9, opacity: 0.9, interactive: false }).addTo(coucheLigne);
      L.polyline(t, { pane: 'ligneTC', color: ligne.col, weight: 5, opacity: 1, interactive: false }).addTo(coucheLigne);
    }
    const ids = [...new Set(ligne.sens.flat())];
    for (const id of ids) {
      const a = arrets[id];
      if (!a) continue;
      L.circleMarker([a.lat, a.lng], { pane: 'transports', radius: 5.5, color: ligne.col, weight: 3, fillColor: '#FFFFFF', fillOpacity: 1, bubblingMouseEvents: false })
        .bindTooltip(a.nom, { direction: 'top', className: 'bulle-bassin' }).on('click', () => surArret(id)).addTo(coucheLigne);
    }
    coucheLigne.addTo(carte);
    const b = L.latLngBounds(ligne.traces.flat());
    const m = { ...marges() };
    // Téléphone : le panneau Transports remonte du bas et couvre la carte ; on cadre la ligne au-dessus.
    const panneau = conteneur.parentElement?.querySelector('.panneau-transports:not([hidden])');
    if (panneau) {
      const rc = conteneur.getBoundingClientRect(); const rp = panneau.getBoundingClientRect();
      const recouvre = Math.min(rc.right, rp.right) - Math.max(rc.left, rp.left);
      if (recouvre > rc.width / 2 && rp.top < rc.bottom) m.bas = Math.max(m.bas, rc.bottom - rp.top + 16);
    }
    if (b.isValid()) carte.fitBounds(b, { paddingTopLeft: [m.gauche, m.haut], paddingBottomRight: [m.droite, m.bas], maxZoom: 14, animate: true, duration: 0.3 });
  }
  // ---------------------------------------------------------------- Vérifier un trajet
  // Itinéraire : lignes à leur couleur, marche et deux-roues en pointillés, domicile et travail en repères.
  carte.createPane('itineraire').style.zIndex = 607;
  let coucheItin = null;
  function effacerItineraire() { if (coucheItin) { coucheItin.remove(); coucheItin = null; } }
  function afficherItineraire({ traits, points }) {
    effacerItineraire();
    coucheItin = L.layerGroup();
    const opts = { pane: 'itineraire', interactive: false };
    for (const t of traits) {
      if (!t.pointille) L.polyline(t.coords, { ...opts, color: '#FFFFFF', weight: 9, opacity: 0.9 }).addTo(coucheItin);
      L.polyline(t.coords, { ...opts, color: t.couleur, weight: t.pointille ? 4 : 5, opacity: 1, dashArray: t.pointille ? '2 8' : null, lineCap: 'round' }).addTo(coucheItin);
    }
    for (const p of points) {
      L.circleMarker([p.lat, p.lng], { pane: 'itineraire', radius: p.grand ? 8 : 5, color: p.grand ? '#FFFFFF' : '#1E2420', weight: p.grand ? 3 : 2, fillColor: p.grand ? '#1E2420' : '#FFFFFF', fillOpacity: 1, bubblingMouseEvents: false })
        .bindTooltip(p.libelle, { direction: 'top', className: 'bulle-bassin', permanent: Boolean(p.grand) }).addTo(coucheItin);
    }
    coucheItin.addTo(carte);
    const b = L.latLngBounds([...traits.flatMap((t) => t.coords), ...points.map((p) => [p.lat, p.lng])]);
    const m = { ...marges() };
    const panneau = conteneur.parentElement?.querySelector('.panneau-verifier:not([hidden])');
    if (panneau) {
      const rc = conteneur.getBoundingClientRect(); const rp = panneau.getBoundingClientRect();
      const recouvre = Math.min(rc.right, rp.right) - Math.max(rc.left, rp.left);
      if (recouvre > rc.width / 2 && rp.top < rc.bottom) m.bas = Math.max(m.bas, rc.bottom - rp.top + 16);
    }
    if (b.isValid()) carte.fitBounds(b, { paddingTopLeft: [m.gauche, m.haut], paddingBottomRight: [m.droite, m.bas], maxZoom: 15, animate: true, duration: 0.3 });
  }

  function centrerSur(lat, lng, zoom = 15) { carte.setView([lat, lng], Math.max(carte.getZoom(), zoom), { animate: true }); }
  function effacerTransports() { tcVisibles = null; majVisibiliteTC(); effacerLigne(); }

  function cadrerEntreprises() {
    if (!marqueursEntreprises.size) return;
    const b = L.latLngBounds([...marqueursEntreprises.values()].map((m) => m.getLatLng()));
    const m = marges();
    carte.fitBounds(b.pad(0.05), { paddingTopLeft: [m.gauche, m.haut], paddingBottomRight: [m.droite, m.bas], maxZoom: 14, animate: true, duration: 0.3 });
  }

  const obs = new ResizeObserver(() => carte.invalidateSize({ pan: false }));
  obs.observe(conteneur);
  zoomer(null, false);

  return {
    zoomer, filtrer, montrer, entreprises, cadrerEntreprises, marquerRenseignee, colorierCommunes, choisirCommune,
    afficherZone, effacerZone, cadrerZone, pointDepuisEvenement, cadrerCommune,
    afficherTransports, typesTransports, afficherLigne, effacerLigne, centrerSur, effacerTransports,
    afficherItineraire, effacerItineraire,
    leaflet: carte, // carte Leaflet, pour les couches ajoutées par d'autres modules (partenaires du suivi)
    detruire: () => { obs.disconnect(); carte.remove(); div.remove(); }
  };
}
