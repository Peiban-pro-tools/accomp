// Carte de l'Aude dessinée en SVG à partir des contours IGN (ADMIN EXPRESS).
// Les bassins sont formés à l'affichage en regroupant les communes selon la table `communes`.
import { geoConicConformal, geoPath, geoCentroid } from 'd3-geo';
import { feature, merge, mesh } from 'topojson-client';
import communesTopoTexte from '../../data/communes-aude.topojson?raw';
import contexteTopoTexte from '../../data/contexte.topojson?raw';
import sourceContours from '../../data/contours-source.json';
import { ICON_PATHS, TYPES } from './icons.js';

const NS = 'http://www.w3.org/2000/svg';
const ACCENT = '#3F6B4E';
const LARGEUR = 1000;

const communesTopo = JSON.parse(communesTopoTexte);
const contexteTopo = JSON.parse(contexteTopoTexte);
const [X1, Y1, X2, Y2] = sourceContours.cadre_lon_lat;
// d3-geo attend des anneaux extérieurs dans le sens des aiguilles d'une montre
// (l'inverse de la norme GeoJSON) : on remet chaque anneau dans le bon sens.
function aireSignee(anneau) {
  let a = 0;
  for (let i = 0, n = anneau.length - 1; i < n; i++) a += anneau[i][0] * anneau[i + 1][1] - anneau[i + 1][0] * anneau[i][1];
  return a / 2;
}
function redresserPolygone(anneaux) {
  return anneaux.map((r, i) => {
    const horaire = aireSignee(r) < 0;
    return (i === 0) === horaire ? r : [...r].reverse();
  });
}
function redresser(g) {
  if (!g) return g;
  if (g.type === 'Feature') return { ...g, geometry: redresser(g.geometry) };
  if (g.type === 'Polygon') return { ...g, coordinates: redresserPolygone(g.coordinates) };
  if (g.type === 'MultiPolygon') return { ...g, coordinates: g.coordinates.map(redresserPolygone) };
  return g;
}

const cadre = redresser({ type: 'Polygon', coordinates: [[[X1, Y1], [X2, Y1], [X2, Y2], [X1, Y2], [X1, Y1]]] });

// Projection conique conforme proche du Lambert-93, calée sur le cadre de la carte.
const projection = geoConicConformal().parallels([44, 49]).rotate([-3, 0]);
projection.fitWidth(LARGEUR, cadre);
const chemin = geoPath(projection);

const departements = feature(contexteTopo, contexteTopo.objects.departements).features.map(redresser);
const mer = feature(contexteTopo, contexteTopo.objects.mer).features.map(redresser);
const communes = feature(communesTopo, communesTopo.objects.communes).features.map(redresser);
const parCode = new Map(communes.map((f) => [f.properties.code, f]));

// Villes affichées (point au centre de la commune).
const VILLES = [
  ['11069', 'Carcassonne'], ['11262', 'Narbonne'], ['11206', 'Limoux'],
  ['11076', 'Castelnaudary'], ['11304', 'Quillan'], ['11203', 'Lézignan-Corbières']
];

export const SOURCE_CARTE = sourceContours.mention;

// Au large de Port-la-Nouvelle, assez près de la côte pour rester visible quand la carte montre toute l'Aude.
const POSITION_MER = [3.16, 42.99];

// Dispositif sans lieu d'accueil, ou fiche sans position connue.
export const sansAccueil = (s) => Boolean(s.sans_accueil_physique) || s.lat == null || s.lng == null;

function el(nom, attrs = {}, parent) {
  const n = document.createElementNS(NS, nom);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (parent) parent.appendChild(n);
  return n;
}

// Centre d'une commune [lat, lng], pour placer une fiche dont l'adresse n'est pas trouvée.
export function centreCommune(code) {
  const f = parCode.get(code);
  if (!f) return null;
  const [lng, lat] = geoCentroid(f);
  return { lat: Math.round(lat * 1e5) / 1e5, lng: Math.round(lng * 1e5) / 1e5 };
}

// Contours des 433 communes (GeoJSON, propriétés code INSEE et nom), pour colorier la carte par commune.
export const communesGeo = () => communes;

// Limites à tracer sur la carte Leaflet : contour de l'Aude et frontières entre départements voisins.
export function frontieresDepartements() {
  const aude = merge(communesTopo, communesTopo.objects.communes.geometries);
  const voisins = mesh(contexteTopo, contexteTopo.objects.departements, (a, b) => a !== b);
  return { aude, voisins };
}

// Contours des bassins (MultiPolygon) à partir du rattachement commune → bassin.
export function contoursBassins(communesRef) {
  const parBassin = new Map();
  for (const c of communesRef) {
    if (!c.bassin_code) continue;
    if (!parBassin.has(c.bassin_code)) parBassin.set(c.bassin_code, []);
    parBassin.get(c.bassin_code).push(c.code_insee);
  }
  const geoms = communesTopo.objects.communes.geometries;
  const res = new Map();
  for (const [code, liste] of parBassin) {
    const ens = new Set(liste);
    res.set(code, redresser(merge(communesTopo, geoms.filter((g) => ens.has(g.properties.code)))));
  }
  return res;
}

export function creerCarte(conteneur, options) {
  const {
    ref, mode = 'complet', marges = () => ({ haut: 24, droite: 24, bas: 24, gauche: 24 }),
    surBassin = () => {}, surStructure = () => {}, surFond = () => {}, surGroupe = () => {}, surSansAccueil = () => {}
  } = options;
  const apercu = mode === 'apercu';
  const bassinsGeo = contoursBassins(ref.communes);
  const bassinsInfo = new Map(ref.bassins.map((b) => [b.code, b]));
  const aude = { type: 'MultiPolygon', coordinates: [...bassinsGeo.values()].flatMap((g) => g.coordinates) };

  const svg = el('svg', {
    class: 'carte-svg', role: 'img',
    'aria-label': apercu ? "Carte des bassins d'emploi de l'Aude" : "Carte de l'Aude, de ses bassins d'emploi et des départements voisins"
  });
  conteneur.appendChild(svg);
  const fond = el('rect', { x: 0, y: 0, width: '100%', height: '100%', fill: apercu ? '#EEF3F6' : '#EDEBE4' }, svg);
  fond.addEventListener('click', () => surFond());
  const geo = el('g', {}, svg);
  const etiquettes = el('g', { class: 'carte-etiquettes' }, svg);
  const coucheGroupes = el('g', { class: 'carte-groupes' }, svg);

  // Décor : mer et départements voisins
  if (!apercu) {
    for (const f of mer) el('path', { d: chemin(f), fill: '#DCEAF2' }, geo);
    for (const f of departements) el('path', { d: chemin(f), fill: '#EDEBE4' }, geo);
    // Frontières entre départements voisins uniquement (pas les bords du cadre).
    const frontieres = mesh(contexteTopo, contexteTopo.objects.departements, (a, b) => a !== b);
    el('path', { d: chemin(frontieres), fill: 'none', stroke: '#FFFFFF', 'stroke-width': 2, 'vector-effect': 'non-scaling-stroke' }, geo);
  }

  // Bassins
  const pathsBassins = new Map();
  for (const [code, g] of bassinsGeo) {
    const info = bassinsInfo.get(code);
    const p = el('path', {
      d: chemin(g), fill: info ? info.couleur : '#CCCCCC', stroke: '#FFFFFF', 'stroke-width': 2,
      'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke', class: apercu ? '' : 'carte-bassin'
    }, geo);
    if (!apercu) {
      p.setAttribute('tabindex', '0');
      p.setAttribute('role', 'button');
      p.setAttribute('aria-label', `Zoomer sur le bassin ${info ? info.nom_affiche : code}`);
      p.addEventListener('click', () => surBassin(code));
      p.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); surBassin(code); } });
    }
    pathsBassins.set(code, p);
  }

  // Éléments positionnés en coordonnées écran (taille constante pendant le zoom)
  const points = []; // { x, y, maj(k,tx,ty) }
  if (!apercu) {
    for (const f of departements) {
      const [x, y] = chemin.centroid(f);
      const t = el('text', { class: 'carte-dep', 'text-anchor': 'middle' }, etiquettes);
      t.textContent = f.properties.nom.toUpperCase();
      const demi = t.textContent.length * 4.8 + 10;
      points.push({ x, y, maj: (sx, sy) => {
        const w = conteneur.clientWidth || 600;
        const h = conteneur.clientHeight || 400;
        // Nom caché si le département est hors de la vue, sinon gardé entier à l'écran.
        const visible = sx > 0 && sx < w && sy > 0 && sy < h;
        t.setAttribute('display', visible ? 'inline' : 'none');
        t.setAttribute('x', Math.min(Math.max(sx, demi), w - demi));
        t.setAttribute('y', Math.min(Math.max(sy, 26), h - 14));
      } });
    }
    for (const f of mer) {
      const [x, y] = chemin.centroid(f);
      const t = el('text', { class: 'carte-mer', 'text-anchor': 'middle' }, etiquettes);
      t.textContent = 'Mer Méditerranée';
      points.push({ x, y, maj: (sx, sy) => { t.setAttribute('x', sx); t.setAttribute('y', sy); t.setAttribute('transform', `rotate(-90 ${sx} ${sy})`); } });
    }
  }
  for (const [code, nom] of VILLES) {
    const f = parCode.get(code);
    if (!f) continue;
    const [x, y] = projection(geoCentroid(f));
    const c = el('circle', { r: apercu ? 4 : 4.5, fill: '#1E2420' }, etiquettes);
    let t = null;
    if (!apercu) {
      t = el('text', { class: 'carte-ville' }, etiquettes);
      t.textContent = nom;
    }
    points.push({ x, y, maj: (sx, sy) => {
      c.setAttribute('cx', sx); c.setAttribute('cy', sy);
      if (t) {
        const w = conteneur.clientWidth || 600;
        t.setAttribute('display', sx > 0 && sx < w ? 'inline' : 'none');
        t.setAttribute('x', sx + 9); t.setAttribute('y', sy + 4);
      }
    } });
  }

  // Pastilles des structures (sauf celles sans accueil physique : elles vont dans le point en mer)
  const pastilles = [];
  if (!apercu) {
    for (const s of ref.structures) {
      if (sansAccueil(s) || !TYPES[s.type_besoin]) continue;
      const pos = projection([Number(s.lng), Number(s.lat)]);
      if (!pos) continue;
      const g = el('g', { class: 'carte-pastille', tabindex: '0', role: 'button', 'aria-label': `${TYPES[s.type_besoin].label} : ${s.nom}` }, etiquettes);
      const anneau = el('circle', { r: 19, fill: 'none', stroke: ACCENT, 'stroke-width': 3, display: 'none' }, g);
      el('circle', { r: 13, fill: TYPES[s.type_besoin].color, stroke: '#FFFFFF', 'stroke-width': 2.5 }, g);
      const ic = el('g', { fill: 'none', stroke: '#FFFFFF', 'stroke-width': 2.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', transform: 'translate(-7 -7) scale(0.58)' }, g);
      ic.innerHTML = ICON_PATHS[s.type_besoin];
      const ouvrir = (e) => { e.stopPropagation(); surStructure(s.id); };
      g.addEventListener('click', ouvrir);
      g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ouvrir(e); } });
      const p = { s, g, anneau, x: pos[0], y: pos[1], sx: 0, sy: 0, visible: true };
      pastilles.push(p);
      points.push({ x: pos[0], y: pos[1], maj: (sx, sy) => { p.sx = sx; p.sy = sy; g.setAttribute('transform', `translate(${sx} ${sy})`); } });
    }
  }

  // Point « Sans accueil physique » en mer : dispositifs sans lieu d'accueil ou sans adresse.
  let pointMer = null;
  if (!apercu) {
    const pos = projection(POSITION_MER);
    const g = el('g', { class: 'carte-mer-point', tabindex: '0', role: 'button' }, etiquettes);
    const rond = el('circle', { r: 18, fill: '#FFFFFF', stroke: ACCENT, 'stroke-width': 2.5 }, g);
    const nb = el('text', { 'text-anchor': 'middle', dy: '0.35em', class: 'carte-mer-nb' }, g);
    const lib = el('text', { 'text-anchor': 'middle', class: 'carte-mer-libelle' }, g);
    el('tspan', { x: 0, y: 34 }, lib).textContent = 'Sans accueil';
    el('tspan', { x: 0, y: 48 }, lib).textContent = 'physique';
    const ouvrir = (e) => { e.stopPropagation(); surSansAccueil(); };
    g.addEventListener('click', ouvrir);
    g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ouvrir(e); } });
    pointMer = { g, rond, nb };
    points.push({ x: pos[0], y: pos[1], maj: (sx, sy) => g.setAttribute('transform', `translate(${sx} ${sy})`) });
  }
  function majPointMer(typesMasques, actif) {
    if (!pointMer) return;
    const n = ref.structures.filter((s) => sansAccueil(s) && !typesMasques.has(s.type_besoin)).length;
    pointMer.nb.textContent = String(n);
    pointMer.g.setAttribute('display', n ? 'inline' : 'none');
    pointMer.g.setAttribute('aria-label', `${n} dispositif${n > 1 ? 's' : ''} sans accueil physique : voir la liste`);
    pointMer.rond.setAttribute('stroke-width', actif ? 4 : 2.5);
  }

  // Regroupement des pastilles proches en une pastille chiffrée
  const RAYON_GROUPE = 30;
  let selectionCourante = null;
  const groupesSvg = [];
  function pastilleGroupe(i) {
    if (groupesSvg[i]) return groupesSvg[i];
    const g = el('g', { class: 'carte-groupe', tabindex: '0', role: 'button' }, coucheGroupes);
    const rond = el('circle', { r: 16, fill: ACCENT, stroke: '#FFFFFF', 'stroke-width': 2.5 }, g);
    const t = el('text', { 'text-anchor': 'middle', dy: '0.35em', class: 'carte-groupe-nb' }, g);
    const obj = { g, rond, t, membres: [] };
    const ouvrir = (e) => { e.stopPropagation(); ouvrirGroupe(obj.membres); };
    g.addEventListener('click', ouvrir);
    g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ouvrir(e); } });
    groupesSvg[i] = obj;
    return obj;
  }
  function regrouper() {
    if (apercu) return;
    const libres = pastilles.filter((p) => p.visible && p.s.id !== selectionCourante);
    const groupes = [];
    for (const p of libres) {
      const gr = groupes.find((q) => Math.abs(q.cx - p.sx) < RAYON_GROUPE && Math.abs(q.cy - p.sy) < RAYON_GROUPE);
      if (gr) { gr.m.push(p); gr.cx = (gr.cx * (gr.m.length - 1) + p.sx) / gr.m.length; gr.cy = (gr.cy * (gr.m.length - 1) + p.sy) / gr.m.length; } else groupes.push({ cx: p.sx, cy: p.sy, m: [p] });
    }
    let n = 0;
    for (const gr of groupes) {
      if (gr.m.length === 1) { gr.m[0].g.setAttribute('display', 'inline'); continue; }
      for (const p of gr.m) p.g.setAttribute('display', 'none');
      const o = pastilleGroupe(n++);
      o.membres = gr.m.map((p) => p);
      o.rond.setAttribute('r', gr.m.length >= 50 ? 21 : gr.m.length >= 10 ? 18 : 15);
      o.t.textContent = String(gr.m.length);
      o.g.setAttribute('aria-label', `${gr.m.length} structures regroupées : zoomer`);
      o.g.setAttribute('transform', `translate(${gr.cx} ${gr.cy})`);
      o.g.setAttribute('display', 'inline');
    }
    for (let i = n; i < groupesSvg.length; i++) groupesSvg[i].g.setAttribute('display', 'none');
  }
  function ouvrirGroupe(membres) {
    const xs = membres.map((p) => p.x), ys = membres.map((p) => p.y);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const w = conteneur.clientWidth || 600, h = conteneur.clientHeight || 400;
    // Toutes au même endroit (ou presque) : on montre la liste au lieu de zoomer.
    const kMax = vuePour(aude).k * 25; // à peu près l'échelle d'un quartier
    // Trop serrées même au zoom maximal (ou zoom maximal déjà atteint) : on montre la liste.
    if (Math.max(x1 - x0, y1 - y0) * kMax < RAYON_GROUPE * 1.5 || vue.k >= kMax * 0.95) { surGroupe(membres.map((p) => p.s.id)); return; }
    const m = marges();
    const lw = Math.max(40, w - m.gauche - m.droite - 60), lh = Math.max(40, h - m.haut - m.bas - 60);
    const k = Math.min(kMax, lw / Math.max(x1 - x0, 1e-6), lh / Math.max(y1 - y0, 1e-6));
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    animer({ k, tx: m.gauche + 30 + lw / 2 - cx * k, ty: m.haut + 30 + lh / 2 - cy * k });
  }

  // Vue (k = échelle, tx/ty = décalage) et zoom animé
  let vue = { k: 1, tx: 0, ty: 0 };
  let cible = null; // code du bassin ou null
  let anim = null;

  function appliquer(v) {
    vue = v;
    geo.setAttribute('transform', `translate(${v.tx} ${v.ty}) scale(${v.k})`);
    for (const p of points) p.maj(p.x * v.k + v.tx, p.y * v.k + v.ty);
    regrouper();
  }

  function vuePour(geom) {
    const w = conteneur.clientWidth || 600;
    const h = conteneur.clientHeight || 400;
    const m = marges();
    const [[x0, y0], [x1, y1]] = chemin.bounds(geom);
    const lw = Math.max(40, w - m.gauche - m.droite);
    const lh = Math.max(40, h - m.haut - m.bas);
    const k = Math.min(lw / (x1 - x0), lh / (y1 - y0));
    return {
      k,
      tx: m.gauche + (lw - (x1 - x0) * k) / 2 - x0 * k,
      ty: m.haut + (lh - (y1 - y0) * k) / 2 - y0 * k
    };
  }

  function animer(fin, anime = true) {
    if (anim) cancelAnimationFrame(anim);
    const reduit = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!anime || reduit) { appliquer(fin); return; }
    const debut = { ...vue };
    const t0 = performance.now();
    const pas = (t) => {
      const u = Math.min(1, (t - t0) / 300);
      const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
      appliquer({ k: debut.k + (fin.k - debut.k) * e, tx: debut.tx + (fin.tx - debut.tx) * e, ty: debut.ty + (fin.ty - debut.ty) * e });
      if (u < 1) anim = requestAnimationFrame(pas);
    };
    anim = requestAnimationFrame(pas);
  }

  function zoomer(code, anime = true) {
    cible = code;
    const geom = code && bassinsGeo.get(code) ? bassinsGeo.get(code) : aude;
    styleBassins();
    animer(vuePour(geom), anime);
  }

  function styleBassins() {
    for (const [code, p] of pathsBassins) {
      const actif = code === cible;
      const op = apercu ? 0.55 : (cible ? (actif ? 0.55 : 0.16) : 0.42);
      p.setAttribute('fill-opacity', op);
      p.setAttribute('stroke', actif ? ACCENT : '#FFFFFF');
      p.setAttribute('stroke-width', actif ? 4 : 2);
      if (actif) geo.appendChild(p); // contour sélectionné au premier plan
    }
  }

  function filtrer(typesMasques, selection, merOuverte = false) {
    selectionCourante = selection;
    majPointMer(typesMasques, merOuverte);
    for (const p of pastilles) {
      p.visible = !typesMasques.has(p.s.type_besoin);
      p.g.setAttribute('display', p.visible ? 'inline' : 'none');
      p.anneau.setAttribute('display', p.s.id === selection ? 'inline' : 'none');
      if (p.s.id === selection) etiquettes.appendChild(p.g);
    }
    regrouper();
  }

  const obs = new ResizeObserver(() => zoomer(cible, false));
  obs.observe(conteneur);
  zoomer(null, false);

  return { zoomer, filtrer, detruire: () => { obs.disconnect(); if (anim) cancelAnimationFrame(anim); svg.remove(); } };
}
