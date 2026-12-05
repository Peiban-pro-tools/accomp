// Moteur de « Vérifier un trajet » : recherche d'itinéraires sur les horaires théoriques (data/horaires/),
// méthode « Connection Scan » à rebours (on part de l'heure d'arrivée voulue au travail et on remonte le temps).
// Le retour (quitter le travail à telle heure) utilise le même calcul sur le temps inversé.
// Module sans dépendance au navigateur : tout ce qui vient des fichiers est passé en paramètre.

// Vitesses moyennes = hypothèses de travail, affichées comme estimations (approche validée le 5 décembre 2026).
export const MOYENS = {
  pied: { libelle: 'À pied', court: 'À pied', kmh: 4.5 },
  velo: { libelle: 'Vélo', court: 'Vélo', kmh: 15 },
  trottinette: { libelle: 'Trottinette électrique', court: 'Trottinette', kmh: 20 },
  scooter50: { libelle: 'Scooter 50 cm³', court: 'Scooter 50', kmh: 30 },
  scooter125: { libelle: 'Scooter 125 cm³', court: 'Scooter 125', kmh: 50 },
  voiture: { libelle: 'Voiture', court: 'Voiture', kmh: 50 },
  tc: { libelle: 'Transports en commun', court: 'Transports' }
};
export const DETOUR = 1.3; // distance à vol d'oiseau × 1,3 = distance estimée sur la route
export const ACCES_DEFAUT = 20; // minutes au plus pour rejoindre un arrêt en vélo, trottinette, scooter ou voiture (réglable de 5 à 60)
export const LONG_QUOTIDIEN = 60; // minutes : au-delà, un trajet direct à pied, à vélo ou en trottinette est signalé « long »
const INFINI = Number.POSITIVE_INFINITY;

// Lignes urbaines (bus) ; les autres lignes Citibus et RTCA sont des cars (interurbain, scolaire).
const URBAINS = { citibus: new Set(['1', '2', '3', '4', 'CIT1', 'CIT2']), rtca: new Set(['1', '2', '3', '4', '5', '6', '7', '8', 'NAV3']) };

// Gares où un stationnement vélo sécurisé est signalé (ter.sncf.com, garesetconnexions.sncf, 5 décembre 2026).
export const ABRIS_VELO = {
  'train:87615286': 'Carcassonne : arceaux et abri vélo fermé de 30 places, gratuit sur inscription',
  'train:87615039': 'Castelnaudary : abri vélo sécurisé, sur inscription',
  'train:87781104': 'Narbonne : consignes individuelles et abri fermé'
};

export function categorie(lid, mode, meta) {
  const r = lid.split(':')[0];
  if (r === 'train') return mode === 2 ? 'intercites' : mode === 0 ? 'train' : 'car-ter';
  if (r === 'lio') return 'lio';
  const code = meta?.c || '';
  if (r === 'citibus') return URBAINS.citibus.has(code) ? 'citibus-urbain' : 'citibus-car';
  if (r === 'rtca') return URBAINS.rtca.has(code) ? 'rtca-urbain' : 'rtca-car';
  return 'car';
}
export const estTrain = (cat) => cat === 'train' || cat === 'intercites';

// Emport à bord. objet : 'velo' (non plié), 'velo-pliant', 'trottinette' (pliée).
// Résultat : null = refusé ; sinon { contrainte: texte ou '', note: texte ou '' }.
// Sources : règlement d'accès liO autocars (janvier 2026, art. 4.2) ; ter.sncf.com/occitanie (Accès vélo serein) ;
// règlement intérieur Citibus (citibus.fr) ; règlement intérieur RTCA (juin 2024, art. 2.1 et 2.8).
export function emport(objet, cat, { date, ferie, weekend }) {
  const ete = date.slice(5) >= '07-01' && date.slice(5) <= '08-31';
  if (objet === 'velo') {
    if (cat !== 'train') return null;
    if (ete || ferie || weekend) return { contrainte: 'Vélo dans le train : réservation gratuite obligatoire ce jour-là (places limitées)', note: '' };
    return { contrainte: '', note: 'Vélo dans le train : sans réservation, 6 vélos au plus par rame' };
  }
  const plie = objet === 'velo-pliant' ? 'Vélo pliant' : 'Trottinette pliée';
  if (estTrain(cat)) return { contrainte: '', note: `${plie} : accepté${objet === 'trottinette' ? 'e' : ''} dans le train comme bagage, sans réservation` };
  if (cat === 'lio' || cat === 'car-ter') return { contrainte: `${plie} : en soute seulement, s'il reste de la place (place non garantie), batterie amovible retirée`, note: '' };
  if (cat === 'citibus-urbain') return null; // vélos interdits ; trottinettes seulement dans les cars à soute
  if (cat === 'citibus-car') return objet === 'velo-pliant' ? null : { contrainte: `${plie} : seulement dans les cars équipés de soute, place non garantie`, note: '' };
  if (cat === 'rtca-urbain') return objet === 'velo-pliant' ? { contrainte: 'Vélo pliant : à bord s\'il reste de la place', note: '' } : { contrainte: 'Trottinette pliée : le règlement RTCA n\'en parle pas, transport non garanti', note: '' };
  if (cat === 'rtca-car') return objet === 'velo-pliant' ? { contrainte: 'Vélo pliant : plié, sous housse, en soute', note: '' } : { contrainte: 'Trottinette pliée : le règlement RTCA n\'en parle pas, transport non garanti', note: '' };
  return null;
}

// Distance à vol d'oiseau en km.
export function distanceKm(a, b) {
  const r = Math.PI / 180;
  const x = (b.lng - a.lng) * r * Math.cos(((a.lat + b.lat) / 2) * r);
  const y = (b.lat - a.lat) * r;
  return Math.sqrt(x * x + y * y) * 6371;
}
// Durée estimée en minutes (distance × 1,3 à la vitesse moyenne du moyen).
export const minutesPour = (km, moyen) => (km * DETOUR / MOYENS[moyen].kmh) * 60;

const circule = (f, s, k) => k >= 0 && k < f.bits[s].length * 8 && (f.bits[s][k >> 3] >> (k & 7)) & 1;
const ecartJours = (iso, base) => Math.round((Date.UTC(...iso.split('-').map((x, i) => Number(x) - (i === 1 ? 1 : 0))) - Date.UTC(...base.split('-').map((x, i) => Number(x) - (i === 1 ? 1 : 0)))) / 86400000);

// ---------------------------------------------------------------- Réseau du jour

// Construit les connexions (un tronçon entre deux arrêts consécutifs d'une course) qui circulent ce jour-là.
// lignes : Map lid → fichier de ligne (bits décodés) ; arrets : { id: { lat, lng, nom } } ; metas : lignes de transports-aude.json.
export function reseauDuJour({ lignes, arrets, metas, idx, date }) {
  const k = ecartJours(date, idx.base);
  const ids = []; const numero = new Map();
  const num = (id) => { let n = numero.get(id); if (n === undefined) { n = ids.length; ids.push(id); numero.set(id, n); } return n; };
  const courses = []; const c = { dep: [], arr: [], td: [], ta: [], course: [], pos: [], monte: [], descend: [] };
  for (const [lid, f] of lignes) {
    if (!f) continue;
    const meta = metas[lid];
    f.s.forEach((liste, sens) => {
      for (const co of liste) {
        const p = co[3];
        const tard = p[p.length - 1] >= 1440;
        for (const decalage of tard ? [0, -1] : [0]) {
          if (!circule(f, co[0], k + decalage)) continue;
          const shift = decalage * 1440;
          if (p[p.length - 1] + shift < 0) continue;
          const mode = co[2];
          const cat = categorie(lid, mode, meta);
          const ci = courses.length;
          courses.push({ lid, sens, p, shift, cat, mode, num: co[4] || '', dest: f.d[co[1]], scolaire: f.jf[co[0]] === 1, vacances: f.jf[co[0]] === 2, a: f.a });
          for (let n = 0; n + 3 < p.length; n += 2) {
            const iu = p[n] >= 0 ? p[n] : -p[n] - 1;
            const iv = p[n + 2] >= 0 ? p[n + 2] : -p[n + 2] - 1;
            const u = f.a[iu]; const v = f.a[iv];
            if (!arrets[u] || !arrets[v]) continue;
            const td = p[n + 1] + shift; const ta = p[n + 3] + shift;
            if (ta < 0) continue;
            c.dep.push(num(u)); c.arr.push(num(v)); c.td.push(td); c.ta.push(ta);
            c.course.push(ci); c.pos.push(n);
            c.monte.push(p[n] >= 0); c.descend.push(true);
          }
        }
      }
    });
  }
  const pos = ids.map((id) => ({ lat: arrets[id].lat, lng: arrets[id].lng }));
  return { ids, pos, courses, c, n: c.dep.length, arrets, metas };
}

// Arrêts voisins (à pied, à moins de `metres` estimés), calculés une fois par recherche.
function voisinsAPied(pos, metres) {
  const km = metres / 1000 / DETOUR;
  const n = pos.length;
  const v = Array.from({ length: n }, (_, i) => [[i, 0]]);
  // Tri par latitude pour limiter les comparaisons.
  const ordre = [...pos.keys()].sort((a, b) => pos[a].lat - pos[b].lat);
  const dLat = km / 111;
  for (let x = 0; x < n; x++) {
    const i = ordre[x];
    for (let y = x + 1; y < n; y++) {
      const j = ordre[y];
      if (pos[j].lat - pos[i].lat > dLat) break;
      const d = distanceKm(pos[i], pos[j]);
      if (d <= km && d > 0) { const m = minutesPour(d, 'pied'); v[i].push([j, m]); v[j].push([i, m]); }
    }
  }
  return v;
}

// ---------------------------------------------------------------- Recherche

// Profils testés : à pied aux deux bouts ; moyen garé à l'arrêt côté domicile ; vélo ou trottinette emportés à bord.
export function profils(moyens, { veloPliant, trottinettePliable }) {
  const liste = [{ id: 'pied', maison: 'pied', travail: 'pied', objet: null }];
  for (const m of ['velo', 'trottinette', 'scooter50', 'scooter125', 'voiture']) {
    if (moyens.has(m)) liste.push({ id: `${m}-gare`, maison: m, travail: 'pied', objet: null, gare: m });
  }
  if (moyens.has('velo')) liste.push({ id: 'velo-bord', maison: 'velo', travail: 'velo', objet: veloPliant ? 'velo-pliant' : 'velo' });
  if (moyens.has('trottinette') && trottinettePliable) liste.push({ id: 'trottinette-bord', maison: 'trottinette', travail: 'trottinette', objet: 'trottinette' });
  // Voiture garée à la gare, trottinette pliée ou vélo pliant sortis du coffre pour la suite (demande du 5 décembre 2026).
  if (moyens.has('voiture') && moyens.has('trottinette') && trottinettePliable) liste.push({ id: 'voiture-trottinette', maison: 'voiture', travail: 'trottinette', objet: 'trottinette', gare: 'voiture' });
  if (moyens.has('voiture') && moyens.has('velo') && veloPliant) liste.push({ id: 'voiture-velo', maison: 'voiture', travail: 'velo', objet: 'velo-pliant', gare: 'voiture' });
  return liste;
}

// Durée d'un trajet entre un point et un arrêt avec un moyen (null si trop loin).
function jambe(km, moyen, marcheMax, accesMax = ACCES_DEFAUT) {
  if (moyen === 'pied') return km * DETOUR * 1000 <= marcheMax ? minutesPour(km, 'pied') : null;
  const m = minutesPour(km, moyen);
  return m <= accesMax ? m : null;
}

// Une recherche à rebours pour un profil. Repère « moteur » : origine = domicile, destination = travail.
// inverse = true pour le retour (temps et sens des connexions inversés).
function rechercheProfil(R, { profil, limite, inverse, reglages, contexte, voisins, distMaison, distTravail, arretImpose = null }) {
  const N = R.ids.length; const C = R.c;
  const { corrBus, corrTrain, marcheMax } = reglages;
  // Attente à l'arrêt avant de monter : 2 min pour un bus ou un car, 5 min pour un train (hypothèse affichée).
  const avantMontee = (train) => (train ? 5 : 2);
  // Connexions dans le repère moteur.
  const dep = inverse ? C.arr : C.dep; const arr = inverse ? C.dep : C.arr;
  const monte = inverse ? C.descend : C.monte; const descend = inverse ? C.monte : C.descend;
  const td = (i) => (inverse ? -C.ta[i] : C.td[i]);
  const ta = (i) => (inverse ? -C.td[i] : C.ta[i]);
  // Courses utilisables avec ce profil (emport à bord).
  const utilisable = R.courses.map((co) => !profil.objet || emport(profil.objet, co.cat, contexte) !== null);
  const train = R.courses.map((co) => estTrain(co.cat));

  // Sortie vers le travail (repère moteur) : heure limite d'arrivée à chaque arrêt.
  const sortie = new Float64Array(N).fill(-1);
  for (let s = 0; s < N; s++) { const m = jambe(distTravail[s], profil.travail, marcheMax, reglages.accesMax); if (m !== null) sortie[s] = m; }
  // Le tampon avant montée s'applique côté travail au retour (on y monte), côté domicile à l'aller.
  const limiteSortie = (s, tr) => (sortie[s] < 0 ? -INFINI : limite - sortie[s] - (inverse ? avantMontee(tr) : 0));

  const D = [new Float64Array(N).fill(-INFINI), new Float64Array(N).fill(-INFINI)]; // 0 : bus/car, 1 : train
  const rec = [new Array(N).fill(null), new Array(N).fill(null)];
  const sortieCourse = new Array(R.courses.length).fill(null);

  const descendreA = (v, t, tr) => {
    if (t <= limiteSortie(v, tr)) return { type: 'sortie', stop: v, t, sortie: sortie[v] };
    for (const [w, marche] of voisins[v]) {
      for (const cl of [0, 1]) {
        const corr = tr || cl === 1 ? corrTrain : corrBus;
        const delai = w === v ? corr : Math.max(corr, marche + 2);
        if (t + delai <= D[cl][w]) return { type: 'corresp', stop: v, t, vers: w, marche: w === v ? 0 : marche, suite: rec[cl][w] };
      }
    }
    return null;
  };

  // Ordre : départ le plus tard d'abord ; à égalité, la suite de la course d'abord (sinon on pourrait « descendre »
  // avant d'être monté quand deux arrêts ont la même minute).
  const sensCourse = inverse ? 1 : -1;
  const ordre = [...Array(R.n).keys()].sort((a, b) => td(b) - td(a) || (C.course[a] === C.course[b] ? sensCourse * (C.pos[a] - C.pos[b]) : 0));
  for (const i of ordre) {
    const ci = C.course[i];
    if (!utilisable[ci]) continue;
    if (td(i) > limite) continue;
    const tr = train[ci];
    if (descend[i]) {
      const ex = descendreA(arr[i], ta(i), tr);
      const old = sortieCourse[ci];
      if (ex && (!old || (ex.type === 'sortie' && (old.type !== 'sortie' || ex.sortie < old.sortie)))) sortieCourse[ci] = { ...ex, conn: i };
    }
    const ex = sortieCourse[ci];
    if (ex && monte[i] && (inverse ? C.pos[ex.conn] <= C.pos[i] : C.pos[ex.conn] >= C.pos[i])) {
      const u = dep[i]; const cl = tr ? 1 : 0;
      if (td(i) > D[cl][u]) { D[cl][u] = td(i); rec[cl][u] = { t: td(i), conn: i, course: ci, sortie: ex }; }
    }
  }

  // Départs possibles depuis le domicile.
  const res = [];
  for (let s = 0; s < N; s++) {
    // Retour d'une semaine : le véhicule attend à l'arrêt où il a été laissé le matin.
    if (arretImpose && R.ids[s] !== arretImpose) continue;
    const m = jambe(distMaison[s], profil.maison, marcheMax, reglages.accesMax);
    if (m === null) continue;
    for (const cl of [0, 1]) {
      const r = rec[cl][s];
      if (!r) continue;
      res.push({ profil, acces: m, stop: s, depart: r.t - (inverse ? 0 : avantMontee(cl === 1)) - m, rec: r });
    }
  }
  return res;
}

// Remet un itinéraire trouvé dans le temps réel : liste des trajets en car, bus ou train dans l'ordre.
function trajetsReels(R, cand, inverse) {
  const rides = []; const marches = [];
  let r = cand.rec;
  while (r) {
    const co = R.courses[r.course];
    const nb = R.c.pos[r.conn]; const ne = R.c.pos[r.sortie.conn];
    const n1 = Math.min(nb, ne); const n2 = Math.max(nb, ne) + 2;
    const ia = (x) => (x >= 0 ? x : -x - 1);
    rides.push({ course: r.course, co, n1, n2, de: co.a[ia(co.p[n1])], vers: co.a[ia(co.p[n2])], tDepart: co.p[n1 + 1] + co.shift, tArrivee: co.p[n2 + 1] + co.shift });
    if (r.sortie.type === 'sortie') break;
    marches.push(r.sortie.marche);
    r = r.sortie.suite;
  }
  if (inverse) { rides.reverse(); marches.reverse(); }
  return { rides, marches };
}

// Recherche complète. Paramètres :
//   R (reseauDuJour), maison et travail ({ lat, lng }), sens ('aller' | 'retour'), heure (minutes depuis minuit),
//   reglages { marge, marcheMax, corrBus, corrTrain, accesMax }, moyens (Set), options { veloPliant, trottinettePliable },
//   contexte { date, ferie, weekend }.
//   filtreHybride (vrai par défaut) : écarter les combinaisons qui n'apportent rien par rapport aux autres ;
//   la semaine passe faux pour avoir chaque combinaison telle quelle.
//   arretsImposes { idProfil: idArrêt } : arrêt où le véhicule a été garé (retour d'une semaine, même gare qu'à l'aller).
// Résultat par famille (affichage validé le 5 décembre 2026) :
//   tc : à pied jusqu'aux arrêts + cars, bus ou trains (3 solutions au plus) ;
//   hybride : vélo, trottinette, scooter ou voiture combinés aux transports (la meilleure par moyen) ;
//   directs : tout le trajet sans transport en commun (estimations).
// Une solution n'est gardée que si aucune autre ne fait aussi bien ou mieux sur tous les points à la fois
// (heure, correspondances, contraintes, marche).
export function verifier(R, { maison, travail, sens, heure, reglages, moyens, options, contexte, max = 3, maxHybride = 5, filtreHybride = true, arretsImposes = null }) {
  const inverse = sens === 'retour';
  const limite = inverse ? -heure : heure - reglages.marge;
  const directs = directsPour(maison, travail, moyens, { sens, heure, reglages });
  const vide = { tc: [], hybride: [], directs, raisons: [], raisonsHybride: [], limite, hybrideTeste: false };
  if (!moyens.has('tc')) return vide;
  const distMaison = R.pos.map((p) => distanceKm(maison, p));
  const distTravail = R.pos.map((p) => distanceKm(travail, p));
  const voisins = voisinsAPied(R.pos, reglages.marcheMax);
  const tous = profils(moyens, options);
  const passe = (liste, lim) => {
    const candidats = [];
    for (const profil of liste) {
      const arretImpose = profil.gare ? arretsImposes?.[profil.id] || null : null;
      candidats.push(...rechercheProfil(R, { profil, limite: lim, inverse, reglages, contexte, voisins, distMaison, distTravail, arretImpose }));
    }
    return trier(R, candidats, { inverse, heure, reglages, contexte, maison, travail });
  };

  // Transports en commun (à pied aux deux bouts) : les 2 meilleures, puis la précédente (aller : arriver plus tôt)
  // ou la suivante (retour : partir plus tard), jusqu'à `max` solutions.
  const aPied = tous.filter((p) => p.id === 'pied');
  const tc = [];
  const vues = new Set();
  const prendre = (liste, n) => {
    let pris = 0;
    for (const x of liste) {
      if (tc.length >= max || pris >= n) break;
      if (vues.has(x.courses)) continue;
      vues.add(x.courses); tc.push(x); pris++;
    }
    return pris;
  };
  prendre(passe(aPied, limite), 2);
  let lim = limite;
  for (let essai = 0; essai < 3 && tc.length < max && tc.length; essai++) {
    const ref = tc[tc.length - 1];
    lim = inverse ? Math.min(lim, -(ref.depart + 1)) : Math.min(lim, ref.arrivee - 1);
    if (!prendre(passe(aPied, lim), 1)) break;
  }
  const raisons = tc.length ? [] : diagnostic(R, { maison, travail, inverse, limite, heure, reglages, distMaison, distTravail });

  // Hybride : la meilleure solution pour chaque façon d'utiliser un véhicule ; une solution qui prend les mêmes
  // cars ou trains qu'une solution à pied sans faire gagner plus de 10 min n'apporte rien et n'est pas gardée.
  const vehicules = tous.filter((p) => p.id !== 'pied');
  const hybride = [];
  if (vehicules.length) {
    // La meilleure pour chaque moyen et chaque arrêt où on le laisse (une gare proche avec plus de
    // correspondances, une gare plus loin avec un train direct… : à comparer, notamment pour les frais).
    const parProfil = new Map();
    for (const x of passe(vehicules, limite)) {
      const doublon = filtreHybride && tc.find((t) => t.courses === x.courses);
      if (doublon && (inverse ? x.arrivee > doublon.arrivee - 10 : x.depart < doublon.depart + 10)) continue;
      const cle = `${x.profil.id}|${x.arretDomicile}`;
      if (!parProfil.has(cle)) parProfil.set(cle, x);
    }
    // Une combinaison beaucoup plus longue que la plus rapide trouvée (+50 % et +30 min) n'est pas gardée.
    const liste = [...parProfil.values()];
    const plusCourte = Math.min(...liste.map((x) => x.arrivee - x.depart), ...tc.map((x) => x.arrivee - x.depart));
    // Ni une combinaison qui prend plus d'une fois et demie le temps du même véhicule sur tout le trajet.
    const direct = (m) => directs.find((x) => x.moyen === m)?.min ?? INFINI;
    hybride.push(...liste.filter((x) => { if (!filtreHybride) return true; const d = x.arrivee - x.depart; return d <= Math.max(plusCourte * 1.5, plusCourte + 30) && d <= direct(x.profil.maison) * 1.5; })
      .sort((a, b) => meilleure(a, b, inverse)).slice(0, maxHybride));
  }
  const raisonsHybride = vehicules.length && !hybride.length
    ? [`Aucune combinaison utile ce jour-là à cette heure avec ${reglages.accesMax ?? ACCES_DEFAUT} min au plus pour rejoindre un arrêt${tc.length ? ' (ou elle ne fait pas mieux que les transports en commun à pied)' : ''}.`]
    : [];
  return { tc, hybride, directs, raisons, raisonsHybride, limite, hybrideTeste: vehicules.length > 0 };
}

// Regroupe les candidats : une solution par suite de cars, bus ou trains (les autres moyens possibles pour la même
// suite sont gardés comme variantes), sans les solutions moins bonnes en tout point avec le même moyen.
function trier(R, candidats, { inverse, heure, reglages, contexte, maison, travail }) {
  const parCle = new Map();
  for (const c of candidats) {
    const { rides, marches } = trajetsReels(R, c, inverse);
    const cle = `${c.profil.id}|${rides.map((x) => x.course).join(',')}`;
    const old = parCle.get(cle);
    const s = construireSolution(R, c, rides, marches, { inverse, heure, reglages, contexte, maison, travail });
    if (!old || meilleure(s, old, inverse) < 0) parCle.set(cle, s);
  }
  let liste = [...parCle.values()];
  liste = liste.filter((x) => !liste.some((y) => y !== x && y.profil.id === x.profil.id
    && (inverse ? y.arrivee <= x.arrivee : y.depart >= x.depart)
    && y.correspondances <= x.correspondances && y.contraintes.length <= x.contraintes.length
    && y.accesDomicile <= x.accesDomicile + 0.5
    && meilleure(y, x, inverse) < 0));
  liste.sort((a, b) => meilleure(a, b, inverse));
  // Même suite de cars, bus ou trains avec un autre moyen : une seule solution, les autres moyens en variantes.
  // À pied passe devant si ça ne fait pas perdre plus de 10 min (personne n'a besoin d'un véhicule).
  const groupes = new Map();
  for (const s of liste) { if (!groupes.has(s.courses)) groupes.set(s.courses, []); groupes.get(s.courses).push(s); }
  const res = [];
  for (const g of groupes.values()) {
    const pied = g.find((x) => x.profil.id === 'pied');
    const tete = pied && (inverse ? pied.arrivee <= g[0].arrivee + 10 : pied.depart >= g[0].depart - 10) ? pied : g[0];
    tete.variantes = g.filter((x) => x !== tete && (inverse ? x.arrivee > tete.arrivee - 10 : x.depart < tete.depart + 10)).map((x) => x.profil.id);
    res.push(tete);
    for (const x of g) if (x !== tete && !tete.variantes.includes(x.profil.id)) { x.variantes = []; res.push(x); }
  }
  res.sort((x, y) => meilleure(x, y, inverse));
  return res;
}

// Aller : partir le plus tard possible ; retour : arriver le plus tôt possible. Puis moins de correspondances.
function meilleure(a, b, inverse) {
  const t = inverse ? a.arrivee - b.arrivee : b.depart - a.depart;
  if (Math.abs(t) > 0.5) return t;
  return a.etapes.length - b.etapes.length || a.contraintes.length - b.contraintes.length;
}

function construireSolution(R, c, rides, marches, { inverse, heure, reglages, contexte, maison, travail }) {
  const p = c.profil;
  const etapes = []; const contraintes = []; const notes = [];
  const ajouter = (liste, t) => { if (t && !liste.includes(t)) liste.push(t); };
  const nomArret = (id) => R.arrets?.[id]?.nom || id;
  const premier = rides[0]; const dernier = rides[rides.length - 1];
  const tampon = (ride) => (estTrain(ride.co.cat) ? 5 : 2);
  // Côté domicile à l'aller, côté travail au retour : jambe d'accès (en minutes estimées).
  const kmVers = (pt, id) => distanceKm(pt, R.arrets[id]);
  let depart; let arrivee;
  if (!inverse) {
    const acces = c.acces;
    depart = premier.tDepart - tampon(premier) - acces;
    etapes.push({ type: 'jambe', moyen: p.maison, de: 'Domicile', vers: nomArret(premier.de), arret: premier.de, min: acces, km: kmVers(maison, premier.de) });
  } else {
    const km = kmVers(travail, premier.de);
    const m = minutesPour(km, p.travail);
    depart = premier.tDepart - tampon(premier) - m;
    etapes.push({ type: 'jambe', moyen: p.travail, de: 'Travail', vers: nomArret(premier.de), arret: premier.de, min: m, km });
  }
  rides.forEach((r, i) => {
    const prec = i === 0 ? null : rides[i - 1];
    if (prec) {
      const marche = marches[i - 1];
      if (prec.vers !== r.de) etapes.push({ type: 'jambe', moyen: p.objet && p.travail !== 'pied' ? p.travail : 'pied', correspondance: true, de: nomArret(prec.vers), vers: nomArret(r.de), arret: r.de, min: marche, km: null });
      etapes.push({ type: 'attente', min: r.tDepart - prec.tArrivee - (prec.vers !== r.de ? marche : 0), lieu: nomArret(r.de) });
    } else {
      etapes.push({ type: 'attente', min: tampon(r), lieu: nomArret(r.de), avance: true });
    }
    etapes.push({ type: 'ligne', ride: r, de: nomArret(r.de), vers: nomArret(r.vers) });
    const libLigne = `Ligne ${R.metas?.[r.co.lid]?.c || r.co.lid.split(':')[1]}`;
    if (r.co.scolaire) ajouter(contraintes, `${libLigne} : période scolaire seulement, rien pendant les vacances`);
    if (r.co.vacances) ajouter(contraintes, `${libLigne} : vacances scolaires seulement`);
    if (r.co.mode === 3) ajouter(contraintes, `${libLigne} : car sur réservation`);
    if (p.objet) {
      const e = emport(p.objet, r.co.cat, contexte);
      if (e) { ajouter(contraintes, e.contrainte); ajouter(notes, e.note); }
    }
  });
  if (!inverse) {
    const km = kmVers(travail, dernier.vers);
    const m = minutesPour(km, p.travail);
    arrivee = dernier.tArrivee + m;
    etapes.push({ type: 'jambe', moyen: p.travail, de: nomArret(dernier.vers), vers: 'Travail', arret: dernier.vers, min: m, km });
  } else {
    const m = c.acces;
    arrivee = dernier.tArrivee + m;
    etapes.push({ type: 'jambe', moyen: p.maison, de: nomArret(dernier.vers), vers: 'Domicile', arret: dernier.vers, min: m, km: kmVers(maison, dernier.vers) });
  }
  // Moyen garé côté domicile.
  if (p.gare) {
    const arretGare = inverse ? dernier.vers : premier.de;
    const lib = MOYENS[p.gare].court;
    if ((p.gare === 'velo' || p.gare === 'trottinette') && ABRIS_VELO[arretGare]) ajouter(notes, `Stationnement : ${ABRIS_VELO[arretGare]}`);
    else ajouter(contraintes, `${lib} ${p.gare === 'voiture' || p.gare === 'trottinette' ? 'garée' : 'garé'} à ${nomArret(arretGare)} : stationnement à vérifier sur place`);
  }
  const attenteTravail = inverse ? 0 : heure - reglages.marge - arrivee;
  // Temps passé avec le moyen côté domicile (voiture jusqu'à la gare…) : moins, c'est moins de frais.
  const accesDomicile = c.acces;
  const arretDomicile = inverse ? dernier.vers : premier.de;
  return {
    profil: p, etapes, contraintes, notes, depart, arrivee, attenteTravail, accesDomicile, arretDomicile,
    courses: rides.map((r) => r.course).join(','), rides, correspondances: rides.length - 1
  };
}

// Trajets directs (sans transport en commun), estimés.
function directsPour(maison, travail, moyens, { sens, heure, reglages }) {
  const km = distanceKm(maison, travail);
  const res = [];
  for (const m of ['voiture', 'scooter125', 'scooter50', 'trottinette', 'velo', 'pied']) {
    if (!moyens.has(m)) continue;
    const min = minutesPour(km, m);
    res.push({ moyen: m, min, km: km * DETOUR, depart: sens === 'aller' ? heure - reglages.marge - min : heure, arrivee: sens === 'aller' ? heure - reglages.marge : heure + min });
  }
  return res;
}

// Pourquoi rien ne marche : arrêts trop loin, pas de passage ce jour-là, premier passage trop tard, dernier trop tôt.
function diagnostic(R, { inverse, limite, heure, reglages, distMaison, distTravail }) {
  const raisons = [];
  const kmMax = reglages.marcheMax / 1000 / DETOUR;
  const proches = (dist) => dist.map((d, i) => [d, i]).filter(([d]) => d <= kmMax).map(([, i]) => i);
  const plusProche = (dist) => Math.min(...dist);
  const pm = proches(distMaison); const pt = proches(distTravail);
  const km = (x) => { const m = x * DETOUR * 1000; return m < 2000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`; };
  if (!R.ids.length) { raisons.push('Aucun car, bus ou train ne circule ce jour-là dans les horaires chargés.'); return raisons; }
  if (!pm.length) raisons.push(`Arrêt le plus proche du domicile : environ ${km(plusProche(distMaison))} (marche maximale réglée à ${reglages.marcheMax} m).`);
  if (!pt.length) raisons.push(`Arrêt le plus proche du travail : environ ${km(plusProche(distTravail))} (marche maximale réglée à ${reglages.marcheMax} m).`);
  if (pm.length && pt.length) {
    const setT = new Set(pt);
    const C = R.c;
    if (!inverse) {
      let premiere = INFINI;
      for (let i = 0; i < R.n; i++) if (setT.has(C.arr[i]) && C.ta[i] < premiere) premiere = C.ta[i];
      if (premiere === INFINI) raisons.push('Aucun car, bus ou train ne passe ce jour-là près du travail.');
      else if (premiere > limite) raisons.push(`Premier passage près du travail à ${hhmm(premiere)} : trop tard pour arriver avant ${hhmm(heure)} avec ${reglages.marge} min de marge.`);
      else raisons.push('Des cars, bus ou trains passent près du travail, mais aucun ne relie le domicile à temps avec les moyens cochés.');
    } else {
      let dernier = -INFINI;
      for (let i = 0; i < R.n; i++) if (setT.has(C.dep[i]) && C.monte[i] && C.td[i] > dernier) dernier = C.td[i];
      if (dernier === -INFINI) raisons.push('Aucun car, bus ou train ne part ce jour-là près du travail.');
      else if (dernier < heure) raisons.push(`Dernier départ près du travail à ${hhmm(dernier)}, donc avant ${hhmm(heure)}.`);
      else raisons.push('Des cars, bus ou trains partent près du travail, mais aucun ne ramène au domicile avec les moyens cochés.');
    }
  }
  return raisons;
}

export const hhmm = (t) => {
  const m = Math.round(t);
  const j = Math.floor(m / 1440);
  const x = ((m % 1440) + 1440) % 1440;
  return `${Math.floor(x / 60)} h ${String(x % 60).padStart(2, '0')}${j > 0 ? ' (lendemain)' : j < 0 ? ' (veille)' : ''}`;
};
