// Temps de trajet : zone atteignable depuis un lieu (ou pour y arriver) en voiture, scooter, vélo ou à pied.
// Calcul par le service d'isochrones de l'IGN (Géoplateforme, sans clé, 5 requêtes par seconde au plus).
// Rien n'est enregistré : ni dans la base, ni dans l'adresse de la page. La zone reste en mémoire tant que
// la page est ouverte (elle suit d'un thème à l'autre) et disparaît au rechargement.
import polygonClipping from 'polygon-clipping';
import { icon, TYPES } from './icons.js';
import { esc, nombre, index } from './outils.js';
import { centreCommune } from './apercu.js';
import { barreOutils, dessertesParCommune } from './transports.js';

const SERVICE = 'https://data.geopf.fr/navigation/isochrone';
const GEOCODAGE = 'https://data.geopf.fr/geocodage/search';
const SANS_AUTOROUTE = JSON.stringify({ constraintType: 'banned', key: 'waytype', operator: '=', value: 'autoroute' });

export const MODES = {
  voiture: { libelle: 'Voiture', limite: 'Temps estimé hors trafic (vitesses de la BD TOPO de l\'IGN).' },
  scooter: { libelle: 'Scooter', limite: 'Estimation pour un scooter 50 cm³ : routes de la voiture sans autoroute, 45 km/h au plus. Ni feux, ni côtes, ni arrêts : un peu optimiste. Voies express non prises en compte.' },
  velo: { libelle: 'Vélo', limite: 'Estimation : 15 km/h sur les chemins et routes accessibles à pied, sans tenir compte du relief. Dans les Corbières ou la Haute-Vallée, la zone réelle est nettement plus petite.' },
  pied: { libelle: 'À pied', limite: 'Vitesse de marche utilisée par l\'IGN : [À VÉRIFIER].' }
};
export const DUREES = [15, 20, 30, 45];

// Mémoire de la page (pas d'enregistrement).
const memoire = { point: null, lieu: '', mode: 'voiture', minutes: 30, sens: 'departure', zone: null };

// ---------------------------------------------------------------- Calculs

async function isochrone(point, { profile, costType, valeur, sens, sansAutoroute }) {
  const url = new URL(SERVICE);
  const p = url.searchParams;
  p.set('resource', 'bdtopo-valhalla');
  p.set('point', `${point.lng},${point.lat}`);
  p.set('profile', profile);
  p.set('costType', costType);
  // Temps envoyés en secondes (la moitié de 45 min fait 22 min 30).
  p.set('costValue', String(Math.round(costType === 'time' ? valeur * 60 : valeur)));
  if (costType === 'time') p.set('timeUnit', 'second'); else p.set('distanceUnit', 'meter');
  p.set('direction', sens);
  p.set('geometryFormat', 'geojson');
  if (sansAutoroute) p.set('constraints', SANS_AUTOROUTE);
  let r;
  try { r = await fetch(url); } catch { throw new Error('Le service de l\'IGN ne répond pas. Vérifiez la connexion internet.'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.geometry) throw new Error('Aucune route trouvée depuis ce point. Choisissez un lieu sur une route ou dans une commune.');
  return d.geometry;
}

const versMulti = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates);
const deMulti = (m) => (m.length === 1 ? { type: 'Polygon', coordinates: m[0] } : { type: 'MultiPolygon', coordinates: m });

async function zonePour(point, mode, minutes, sens) {
  if (mode === 'voiture') return isochrone(point, { profile: 'car', costType: 'time', valeur: minutes, sens });
  if (mode === 'pied') return isochrone(point, { profile: 'pedestrian', costType: 'time', valeur: minutes, sens });
  if (mode === 'velo') return isochrone(point, { profile: 'pedestrian', costType: 'distance', valeur: minutes * 250, sens });
  // Scooter : atteint seulement ce qui est à la fois à moins de T minutes en voiture sans autoroute
  // et à moins de 45 km/h × T par la route (750 m par minute).
  const [temps, distance] = await Promise.all([
    isochrone(point, { profile: 'car', costType: 'time', valeur: minutes, sens, sansAutoroute: true }),
    isochrone(point, { profile: 'car', costType: 'distance', valeur: minutes * 750, sens, sansAutoroute: true })
  ]);
  const inter = polygonClipping.intersection(versMulti(temps), versMulti(distance));
  if (!inter.length) throw new Error('Zone vide : choisissez un autre point.');
  return deMulti(inter);
}

// Calcule la zone (et, pour 30 et 45 min, la bande « moins de la moitié du temps »).
export async function calculerZone(point, mode, minutes, sens) {
  const [exterieure, interieure] = await Promise.all([
    zonePour(point, mode, minutes, sens),
    minutes >= 30 ? zonePour(point, mode, minutes / 2, sens) : Promise.resolve(null)
  ]);
  return { point, mode, minutes, sens, exterieure, interieure };
}

// Point dans un polygone (règle du rayon), trous compris.
function dansAnneau(x, y, anneau) {
  let dedans = false;
  for (let i = 0, j = anneau.length - 1; i < anneau.length; j = i++) {
    const [xi, yi] = anneau[i]; const [xj, yj] = anneau[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dedans = !dedans;
  }
  return dedans;
}
export function dansZone(geom, lng, lat) {
  if (!geom) return false;
  return versMulti(geom).some((poly) => dansAnneau(lng, lat, poly[0]) && !poly.slice(1).some((t) => dansAnneau(lng, lat, t)));
}

export const duree = (min) => (Number.isInteger(min) ? `${min} min` : `${Math.floor(min)} min ${String(Math.round((min % 1) * 60)).padStart(2, '0')}`);

const distanceKm = (a, b) => {
  const r = Math.PI / 180;
  const x = (b.lng - a.lng) * r * Math.cos(((a.lat + b.lat) / 2) * r);
  const y = (b.lat - a.lat) * r;
  return Math.sqrt(x * x + y * y) * 6371;
};

// Communes dont le centre est dans la zone, de la plus proche à la plus éloignée (à vol d'oiseau).
export function communesDansZone(ref, zone) {
  const liste = [];
  for (const c of ref.communes) {
    const centre = centreCommune(c.code_insee);
    if (!centre || !dansZone(zone.exterieure, centre.lng, centre.lat)) continue;
    liste.push({ code: c.code_insee, proche: zone.interieure ? dansZone(zone.interieure, centre.lng, centre.lat) : true, km: distanceKm(zone.point, centre) });
  }
  return liste.sort((a, b) => a.km - b.km);
}

// Géocodage d'une adresse (IGN), résultats proches de l'Aude en premier.
async function chercherAdresse(texte) {
  const url = new URL(GEOCODAGE);
  url.searchParams.set('q', texte);
  url.searchParams.set('limit', '5');
  url.searchParams.set('lat', '43.1');
  url.searchParams.set('lon', '2.4');
  const r = await fetch(url);
  if (!r.ok) throw new Error('Le service d\'adresses de l\'IGN ne répond pas.');
  const d = await r.json();
  return (d.features || []).map((f) => ({ libelle: f.properties.label, lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] }));
}

// ---------------------------------------------------------------- Interface

// Installe le bouton « Temps de trajet » sur la carte et son panneau.
// options : { cadre, carte (fonction qui renvoie la carte courante : elle peut être reconstruite), ref, infoCommune(code) → texte court, resume(zone, communes) → html ou Promise,
//             surCommune(code) (facultatif), avantOuverture() (facultatif) }
export function installerTrajet({ cadre, carte: obtenirCarte, ref, infoCommune = () => '', resume = null, surCommune = null, surOuverture = () => {} }) {
  const idx = index(ref);
  const zoneCarte = cadre.parentElement;
  const bouton = document.createElement('button');
  bouton.type = 'button';
  bouton.className = 'bouton-outil bouton-trajet';
  bouton.setAttribute('aria-pressed', 'false');
  bouton.innerHTML = `${icon('horloge', 18)}<span class="libelle-long">Temps de trajet</span><span class="libelle-court">Trajet</span>`;
  barreOutils(cadre).prepend(bouton);

  const panneau = document.createElement('aside');
  panneau.className = 'fiche panneau-trajet';
  panneau.setAttribute('aria-live', 'polite');
  panneau.setAttribute('aria-label', 'Temps de trajet');
  panneau.hidden = true;
  zoneCarte.appendChild(panneau);

  let dessertes = null;
  dessertesParCommune().then((d) => { dessertes = d; if (!detruit && etat.communes) maj(); }).catch(() => {});
  const etat = { ouvert: false, changerLieu: false, choixPoint: false, adresses: null, calcul: false, erreur: '', communes: null, resumeHtml: '', jeton: 0 };
  let detruit = false;

  const nomsCommunes = [...ref.communes].sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  const parNom = new Map(nomsCommunes.map((c) => [c.nom.toLowerCase(), c.code_insee]));

  const pilules = (attr, valeurs, actif) => valeurs.map(([v, l]) => `<button type="button" class="pilule pilule-zoom" data-${attr}="${v}" aria-pressed="${String(v) === String(actif)}">${l}</button>`).join('');

  function htmlResultat() {
    if (etat.erreur) return `<p class="message-erreur" role="alert">${esc(etat.erreur)}</p>`;
    if (etat.calcul) return '<p class="chargement">Calcul de la zone…</p>';
    if (!memoire.zone || !etat.communes) return '';
    const m = memoire.minutes;
    const liste = etat.communes;
    const tc = (code) => {
      const d = dessertes?.get(code);
      return d ? `<span class="dessertes">${[...d].map((t) => `<span class="etiquette-tc">${esc(t)}</span>`).join('')}</span>` : '';
    };
    const ligne = (c) => `<li><span class="commune-trajet"><button type="button" class="lien-commune" data-trajet-commune="${esc(c.code)}">${esc(idx.nomCommune.get(c.code) || c.code)}</button>${tc(c.code)}</span><span class="nb">${esc(infoCommune(c.code) || '')}</span></li>`;
    const groupes = memoire.zone.interieure
      ? [[`Moins de ${duree(m / 2)}`, liste.filter((c) => c.proche)], [`De ${duree(m / 2)} à ${duree(m)}`, liste.filter((c) => !c.proche)]]
      : [[`Moins de ${duree(m)}`, liste]];
    // Structures (position exacte) dans la zone, par type de besoin.
    const parType = new Map();
    for (const s of ref.structures) {
      if (s.lat == null || s.lng == null || !dansZone(memoire.zone.exterieure, Number(s.lng), Number(s.lat))) continue;
      parType.set(s.type_besoin, (parType.get(s.type_besoin) || 0) + 1);
    }
    const types = Object.keys(TYPES).filter((t) => parType.get(t));
    return `
      <div class="resultat-trajet">
      <div class="chiffres">
        <div class="ligne"><span>Communes dans la zone</span><strong>${nombre(liste.length)}</strong></div>
        ${memoire.zone.interieure ? `<div class="ligne"><span>dont à moins de ${duree(m / 2)}</span><strong>${nombre(liste.filter((c) => c.proche).length)}</strong></div>` : ''}
        <div class="ligne"><span>Structures dans la zone</span><strong>${nombre([...parType.values()].reduce((a, b) => a + b, 0))}</strong></div>
      </div>
      ${types.length ? `<ul class="types-zone">${types.map((t) => `<li><span class="rond" style="background:${TYPES[t].color}"></span>${esc(TYPES[t].label)} : ${nombre(parType.get(t))}</li>`).join('')}</ul>` : ''}
      ${etat.resumeHtml || ''}
      ${groupes.filter(([, l]) => l.length).map(([titre, l]) => `<div class="rubrique"><strong class="sur-titre">${titre}</strong><ol class="metiers">${l.map(ligne).join('')}</ol></div>`).join('') || '<p class="petite-note">Aucune commune dont le centre est dans la zone.</p>'}
      <p class="petite-note">Une commune compte si son centre est dans la zone ; les structures comptent selon leur position exacte. Étiquettes : gare, car liO, bus urbain ou aire de covoiturage dans la commune. Communes classées de la plus proche à la plus éloignée, à vol d'oiseau.</p>
      <button type="button" class="bouton bouton-secondaire" data-trajet="effacer">Effacer la zone</button>
      </div>`;
  }

  function htmlPanneau() {
    const choisi = Boolean(memoire.point);
    const ouvert = !choisi || etat.changerLieu || etat.adresses;
    return `
      <span class="poignee" aria-hidden="true"></span>
      <div class="fiche-haut"><span class="sur-titre">Temps de trajet</span><button type="button" class="bouton-fermer" data-trajet="fermer" aria-label="Fermer le temps de trajet">${icon('fermer', 16)}</button></div>
      <h2>Jusqu'où, en combien de temps&nbsp;?</h2>
      <div class="rubrique"><strong>Lieu</strong>
        ${choisi ? `<p class="lieu-choisi">${icon('repere', 16)}<span>${esc(memoire.lieu)}</span></p>` : '<p class="petite-note">Choisissez d\'abord un lieu : sur la carte, une commune ou une adresse.</p>'}
        ${choisi && !ouvert ? '<button type="button" class="lien-changer" data-trajet="changer-lieu">Changer de lieu</button>' : ''}
        <div class="choix-lieu"${ouvert ? '' : ' hidden'}>
          <button type="button" class="bouton bouton-secondaire" data-trajet="point" aria-pressed="${etat.choixPoint}">${etat.choixPoint ? 'Cliquez sur la carte…' : 'Cliquer sur la carte'}</button>
          <label class="champ-trajet"><span>Une commune</span><input type="text" list="trajet-communes" id="trajet-commune" placeholder="Nom de la commune" autocomplete="off"></label>
          <datalist id="trajet-communes">${nomsCommunes.map((c) => `<option value="${esc(c.nom)}">`).join('')}</datalist>
          <form class="champ-trajet" data-trajet-form="adresse"><span>Une adresse</span>
            <span class="ligne-adresse"><input type="text" id="trajet-adresse" placeholder="Rue, lieu public, entreprise…" autocomplete="off"><button type="submit" class="bouton bouton-secondaire">Chercher</button></span>
          </form>
          <p class="petite-note rappel">Ne tapez pas l'adresse exacte d'une personne accompagnée : une rue proche ou un lieu public suffit. L'adresse est envoyée au service de l'IGN et n'est pas enregistrée.</p>
          ${etat.adresses ? (etat.adresses.length ? `<ul class="liste-adresses">${etat.adresses.map((a, i) => `<li><button type="button" data-trajet-adresse="${i}">${esc(a.libelle)}</button></li>`).join('')}</ul>` : '<p class="petite-note">Aucune adresse trouvée.</p>') : ''}
        </div>
      </div>
      <div class="rubrique"><strong>Mode</strong><div class="ligne-pilules">${pilules('trajet-mode', Object.entries(MODES).map(([k, v]) => [k, v.libelle]), memoire.mode)}</div></div>
      <div class="rubrique"><strong>Durée</strong><div class="ligne-pilules">${pilules('trajet-duree', DUREES.map((d) => [d, `${d} min`]), memoire.minutes)}</div></div>
      <div class="rubrique"><strong>Sens</strong><div class="ligne-pilules">${pilules('trajet-sens', [['departure', 'Depuis ce lieu'], ['arrival', 'Pour arriver à ce lieu']], memoire.sens)}</div></div>
      <p class="petite-note">${esc(MODES[memoire.mode].limite)} Pas de transports en commun pour l'instant.</p>
      ${htmlResultat()}`;
  }

  function maj() {
    bouton.setAttribute('aria-pressed', String(etat.ouvert));
    zoneCarte.classList.toggle('trajet-ouvert', etat.ouvert && !etat.choixPoint);
    zoneCarte.classList.toggle('trajet-choix-point', etat.choixPoint);
    cadre.classList.toggle('choix-point', etat.choixPoint);
    panneau.hidden = !etat.ouvert || etat.choixPoint;
    if (!panneau.hidden) {
      // Garder ce qui est tapé dans les champs pendant la mise à jour.
      const commune = panneau.querySelector('#trajet-commune')?.value || '';
      const adresse = panneau.querySelector('#trajet-adresse')?.value || '';
      panneau.innerHTML = htmlPanneau();
      panneau.querySelector('#trajet-commune').value = commune;
      panneau.querySelector('#trajet-adresse').value = adresse;
    }
  }

  async function calculer() {
    if (!memoire.point) return maj();
    const jeton = ++etat.jeton;
    etat.calcul = true; etat.erreur = '';
    maj();
    try {
      const zone = await calculerZone(memoire.point, memoire.mode, memoire.minutes, memoire.sens);
      if (detruit || jeton !== etat.jeton) return;
      memoire.zone = zone;
      etat.communes = communesDansZone(ref, zone);
      etat.resumeHtml = '';
      obtenirCarte().afficherZone(zone);
      etat.calcul = false;
      maj();
      // Sur téléphone, le panneau couvre le bas de la carte : on cadre la zone au-dessus de lui.
      const mobile = window.matchMedia('(max-width: 760px)').matches;
      obtenirCarte().cadrerZone(zone, mobile && !panneau.hidden ? panneau.offsetHeight + 16 : 0);
      if (mobile) panneau.querySelector('.resultat-trajet')?.scrollIntoView({ block: 'start' });
      if (resume) {
        const html = await resume(zone, etat.communes);
        if (detruit || jeton !== etat.jeton) return;
        etat.resumeHtml = html || '';
        maj();
      }
    } catch (e) {
      if (detruit || jeton !== etat.jeton) return;
      etat.calcul = false;
      etat.erreur = e.message;
      maj();
    }
  }

  function choisirPoint(point, lieu) {
    memoire.point = { lat: Math.round(point.lat * 1e5) / 1e5, lng: Math.round(point.lng * 1e5) / 1e5 };
    memoire.lieu = lieu;
    etat.adresses = null;
    etat.changerLieu = false;
    calculer();
  }

  function effacer() {
    etat.jeton++;
    memoire.zone = null; memoire.point = null; memoire.lieu = '';
    etat.communes = null; etat.resumeHtml = ''; etat.erreur = ''; etat.calcul = false;
    obtenirCarte().effacerZone();
    maj();
  }

  // Choix d'un point sur la carte : on capte le clic avant les couches de la carte.
  const surClicCarte = (e) => {
    if (!etat.choixPoint || bouton.contains(e.target) || e.target.closest('.boutons-carte, .legende-carte')) return;
    e.stopPropagation(); e.preventDefault();
    const p = obtenirCarte().pointDepuisEvenement(e);
    etat.choixPoint = false;
    choisirPoint(p, `Point choisi sur la carte (${p.lat.toFixed(3).replace('.', ',')} ; ${p.lng.toFixed(3).replace('.', ',')})`);
  };
  cadre.addEventListener('click', surClicCarte, true);

  const surBouton = () => {
    if (etat.choixPoint) { etat.choixPoint = false; return maj(); }
    etat.ouvert = !etat.ouvert;
    if (etat.ouvert) surOuverture();
    maj();
    if (etat.ouvert && memoire.zone) {
      const mobile = window.matchMedia('(max-width: 760px)').matches;
      obtenirCarte().cadrerZone(memoire.zone, mobile ? panneau.offsetHeight + 16 : 0);
    }
  };
  bouton.addEventListener('click', surBouton);

  const surClicPanneau = async (e) => {
    const c = e.target.closest('[data-trajet-commune]');
    if (c) {
      obtenirCarte().cadrerCommune(c.dataset.trajetCommune);
      if (surCommune) surCommune(c.dataset.trajetCommune);
      return;
    }
    const a = e.target.closest('[data-trajet-adresse]');
    if (a) { const ad = etat.adresses[Number(a.dataset.trajetAdresse)]; return choisirPoint(ad, ad.libelle); }
    const mo = e.target.closest('[data-trajet-mode]');
    if (mo) { memoire.mode = mo.dataset.trajetMode; return calculer(); }
    const du = e.target.closest('[data-trajet-duree]');
    if (du) { memoire.minutes = Number(du.dataset.trajetDuree); return calculer(); }
    const se = e.target.closest('[data-trajet-sens]');
    if (se) { memoire.sens = se.dataset.trajetSens; return calculer(); }
    const act = e.target.closest('[data-trajet]');
    if (!act) return;
    if (act.dataset.trajet === 'fermer') { etat.ouvert = false; return maj(); }
    if (act.dataset.trajet === 'effacer') return effacer();
    if (act.dataset.trajet === 'point') { etat.choixPoint = !etat.choixPoint; return maj(); }
    if (act.dataset.trajet === 'changer-lieu') { etat.changerLieu = true; return maj(); }
  };
  panneau.addEventListener('click', surClicPanneau);

  const surChange = (e) => {
    if (e.target.id !== 'trajet-commune') return;
    const code = parNom.get(e.target.value.trim().toLowerCase());
    if (!code) return;
    const centre = centreCommune(code);
    if (centre) choisirPoint(centre, `${idx.nomCommune.get(code)} (centre de la commune)`);
  };
  panneau.addEventListener('change', surChange);

  const surEnvoi = async (e) => {
    if (!e.target.matches('[data-trajet-form="adresse"]')) return;
    e.preventDefault();
    const texte = panneau.querySelector('#trajet-adresse').value.trim();
    if (texte.length < 3) return;
    try {
      etat.adresses = await chercherAdresse(texte);
      etat.erreur = '';
    } catch (err) {
      etat.adresses = null; etat.erreur = err.message;
    }
    if (!detruit) maj();
  };
  panneau.addEventListener('submit', surEnvoi);

  function recalculerResume() {
    if (!memoire.zone || !resume) return;
    const jeton = etat.jeton;
    Promise.resolve(resume(memoire.zone, etat.communes))
      .then((h) => { if (!detruit && jeton === etat.jeton) { etat.resumeHtml = h || ''; maj(); } })
      .catch(() => {});
  }

  // Une zone déjà calculée (dans un autre thème) est redessinée.
  if (memoire.zone) {
    etat.communes = communesDansZone(ref, memoire.zone);
    obtenirCarte().afficherZone(memoire.zone);
    recalculerResume();
  }
  maj();

  return {
    actif: () => etat.ouvert,
    // Ferme le panneau (la zone reste dessinée) ; le bouton le rouvre tel quel.
    fermer: () => { if (etat.ouvert || etat.choixPoint) { etat.ouvert = false; etat.choixPoint = false; maj(); } },
    // Quand les données d'un thème arrivent : refaire le résumé et la liste.
    rafraichir: () => { recalculerResume(); maj(); },
    // Liste des communes de la zone courante (ou null), pour les vues.
    communes: () => etat.communes,
    zone: () => memoire.zone,
    // Après une reconstruction de la carte : redessiner la zone.
    redessiner: () => { if (memoire.zone) obtenirCarte().afficherZone(memoire.zone); },
    detruire() {
      detruit = true;
      cadre.removeEventListener('click', surClicCarte, true);
      bouton.remove();
      panneau.remove();
      zoneCarte.classList.remove('trajet-ouvert', 'trajet-choix-point');
    }
  };
}
