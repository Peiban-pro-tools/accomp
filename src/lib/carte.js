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

function el(nom, attrs = {}, parent) {
  const n = document.createElementNS(NS, nom);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (parent) parent.appendChild(n);
  return n;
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
    surBassin = () => {}, surStructure = () => {}, surFond = () => {}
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

  // Pastilles des structures
  const pastilles = [];
  if (!apercu) {
    for (const s of ref.structures) {
      if (s.lat == null || s.lng == null || !TYPES[s.type_besoin]) continue;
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
      pastilles.push({ s, g, anneau });
      points.push({ x: pos[0], y: pos[1], maj: (sx, sy) => g.setAttribute('transform', `translate(${sx} ${sy})`) });
    }
  }

  // Vue (k = échelle, tx/ty = décalage) et zoom animé
  let vue = { k: 1, tx: 0, ty: 0 };
  let cible = null; // code du bassin ou null
  let anim = null;

  function appliquer(v) {
    vue = v;
    geo.setAttribute('transform', `translate(${v.tx} ${v.ty}) scale(${v.k})`);
    for (const p of points) p.maj(p.x * v.k + v.tx, p.y * v.k + v.ty);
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

  function zoomer(code, anime = true) {
    cible = code;
    const geom = code && bassinsGeo.get(code) ? bassinsGeo.get(code) : aude;
    const fin = vuePour(geom);
    styleBassins();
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

  function filtrer(typesMasques, selection) {
    for (const { s, g, anneau } of pastilles) {
      g.setAttribute('display', typesMasques.has(s.type_besoin) ? 'none' : 'inline');
      anneau.setAttribute('display', s.id === selection ? 'inline' : 'none');
    }
  }

  const obs = new ResizeObserver(() => zoomer(cible, false));
  obs.observe(conteneur);
  zoomer(null, false);

  return { zoomer, filtrer, detruire: () => { obs.disconnect(); if (anim) cancelAnimationFrame(anim); svg.remove(); } };
}
