// Tracé d'un itinéraire de « Vérifier un trajet » qui suit les routes et les lignes (demande du 5 décembre 2026),
// et liste des communes traversées (pour repérer, plus tard, les autres personnes accompagnées sur le chemin).
// - Cars et bus : morceau du tracé de la ligne (traces de transports-aude.json) entre la montée et la descente.
// - Trains : le fichier ne donne que les gares ; on relie les gares desservies.
// - Voiture, scooter, à pied, vélo, trottinette : service d'itinéraire de l'IGN (Géoplateforme, sans clé),
//   appelé seulement quand on affiche la solution sur la carte. Sans réponse : trait direct en pointillés.
import { geoContains } from 'd3-geo';
import { communesGeo } from './apercu.js';

const ITINERAIRE = 'https://data.geopf.fr/navigation/itineraire';
const cache = new Map();

const d2 = (a, b) => { const x = (a[1] - b[1]) * Math.cos((a[0] * Math.PI) / 180); const y = a[0] - b[0]; return x * x + y * y; };

// Morceau du tracé d'une ligne entre deux points (montée, descente). null si le tracé est trop loin des arrêts.
export function morceauTrace(traces, a, b) {
  let meilleur = null;
  for (const t of traces || []) {
    if (t.length < 2) continue;
    let ia = 0; let ib = 0;
    for (let i = 1; i < t.length; i++) { if (d2(t[i], a) < d2(t[ia], a)) ia = i; if (d2(t[i], b) < d2(t[ib], b)) ib = i; }
    const ecart = d2(t[ia], a) + d2(t[ib], b);
    if (ia === ib) continue;
    if (!meilleur || ecart < meilleur.ecart) meilleur = { ecart, t, ia, ib };
  }
  // Environ 1,5 km d'écart au plus entre le tracé et chaque arrêt.
  if (!meilleur || meilleur.ecart > 2 * (0.0135 ** 2)) return null;
  const { t, ia, ib } = meilleur;
  const morceau = ia < ib ? t.slice(ia, ib + 1) : t.slice(ib, ia + 1).reverse();
  return [a, ...morceau, b];
}

// Itinéraire routier IGN : { coords: [[lat, lng]…], km, min } ou null.
export async function routeIGN(de, vers, moyen) {
  const voiture = moyen === 'voiture' || moyen === 'scooter50' || moyen === 'scooter125';
  const cle = `${voiture ? 'car' : 'pedestrian'}|${de.lat.toFixed(5)},${de.lng.toFixed(5)}|${vers.lat.toFixed(5)},${vers.lng.toFixed(5)}`;
  if (!cache.has(cle)) {
    const p = new URLSearchParams({
      resource: 'bdtopo-osrm', start: `${de.lng},${de.lat}`, end: `${vers.lng},${vers.lat}`,
      profile: voiture ? 'car' : 'pedestrian', optimization: voiture ? 'fastest' : 'shortest',
      geometryFormat: 'geojson', getSteps: 'false', distanceUnit: 'kilometer', timeUnit: 'minute'
    });
    cache.set(cle, fetch(`${ITINERAIRE}?${p}`).then((r) => (r.ok ? r.json() : null)).then((d) => (d?.geometry?.coordinates?.length
      ? { coords: d.geometry.coordinates.map(([lng, lat]) => [lat, lng]), km: d.distance, min: d.duration } : null))
      .catch(() => { cache.delete(cle); return null; }));
  }
  return cache.get(cle);
}

// Communes traversées par une suite de traits, dans l'ordre du trajet (un point tous les 300 m environ).
let index = null;
function indexCommunes() {
  if (!index) {
    const liste = communesGeo();
    index = (Array.isArray(liste) ? liste : liste?.features || []).map((f) => {
      let w = 180; let s = 90; let e = -180; let n = -90;
      const voir = (c) => { if (typeof c[0] === 'number') { w = Math.min(w, c[0]); e = Math.max(e, c[0]); s = Math.min(s, c[1]); n = Math.max(n, c[1]); } else c.forEach(voir); };
      voir(f.geometry.coordinates);
      return { f, w, s, e, n, nom: f.properties.nom, code: f.properties.code };
    });
  }
  return index;
}
export function communesTraversees(lignes) {
  const idx = indexCommunes();
  const vues = []; const deja = new Set();
  let derniere = null;
  const tester = (lat, lng) => {
    if (derniere && derniere.w <= lng && lng <= derniere.e && derniere.s <= lat && lat <= derniere.n && geoContains(derniere.f, [lng, lat])) return;
    const c = idx.find((x) => x.w <= lng && lng <= x.e && x.s <= lat && lat <= x.n && geoContains(x.f, [lng, lat]));
    if (!c) return;
    derniere = c;
    if (!deja.has(c.code)) { deja.add(c.code); vues.push({ code: c.code, nom: c.nom }); }
  };
  for (const coords of lignes) {
    for (let i = 0; i < coords.length; i++) {
      const [lat, lng] = coords[i];
      tester(lat, lng);
      if (i + 1 < coords.length) {
        const [lat2, lng2] = coords[i + 1];
        const km = Math.sqrt(d2(coords[i], coords[i + 1])) * 111;
        const pas = Math.floor(km / 0.3);
        for (let k = 1; k < pas; k++) tester(lat + ((lat2 - lat) * k) / pas, lng + ((lng2 - lng) * k) / pas);
      }
    }
  }
  return vues;
}
