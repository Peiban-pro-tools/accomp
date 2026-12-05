// Horaires théoriques des cars, bus et trains (data/horaires/, produit par scripts/gen_transports.py).
// Un petit fichier par ligne, chargé seulement quand on clique sur un arrêt, une gare ou une ligne.

const fichiers = import.meta.glob('../../data/horaires/*/*.json');
let index = null;
const lignes = new Map();

export function chargerIndex() {
  if (!index) index = import('../../data/horaires/index.json').then((m) => m.default);
  return index;
}

export async function chargerLigne(lid) {
  if (!lignes.has(lid)) {
    lignes.set(lid, chargerIndex().then((idx) => {
      const info = idx.lignes[lid];
      const f = info && fichiers[`../../data/horaires/${info.f}`];
      if (!f) return null;
      return f().then((m) => {
        const d = m.default;
        // Jours de circulation : bits décodés une fois pour toutes.
        d.bits = d.j.map((b) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0)));
        return d;
      });
    }).catch((e) => { lignes.delete(lid); throw e; }));
  }
  return lignes.get(lid);
}

// ---------------------------------------------------------------- Dates

const UN_JOUR = 86400000;
const versDate = (iso) => { const [a, m, j] = iso.split('-').map(Number); return new Date(Date.UTC(a, m - 1, j)); };
export const versIso = (d) => d.toISOString().slice(0, 10);
export function aujourdhui() {
  const d = new Date();
  return versIso(new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())));
}
export const ajouterJours = (iso, n) => versIso(new Date(versDate(iso).getTime() + n * UN_JOUR));
const ecart = (iso, base) => Math.round((versDate(iso) - versDate(base)) / UN_JOUR);

export function dateLongue(iso) {
  return versDate(iso).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}
export const dateCourte = (iso) => iso.split('-').reverse().join('/');

function paques(a) {
  const g = a % 19; const c = Math.floor(a / 100);
  const h = (c - Math.floor(c / 4) - Math.floor((8 * c + 13) / 25) + 19 * g + 15) % 30;
  const i = h - Math.floor(h / 28) * (1 - Math.floor(h / 28) * Math.floor(29 / (h + 1)) * Math.floor((21 - g) / 11));
  const j = (a + Math.floor(a / 4) + i + 2 - c + Math.floor(c / 4)) % 7;
  const m = 3 + Math.floor((i - j + 40) / 44);
  return versIso(new Date(Date.UTC(a, m - 1, i - j + 28 - 31 * Math.floor(m / 4))));
}
export function estFerie(iso) {
  const a = Number(iso.slice(0, 4)); const p = paques(a);
  const fixes = ['01-01', '05-01', '05-08', '07-14', '08-15', '11-01', '11-11', '12-25'].map((x) => `${a}-${x}`);
  return fixes.includes(iso) || [1, 39, 50].some((n) => ajouterJours(p, n) === iso);
}
export function estVacances(iso, idx) {
  return idx.vacances.some(([d, f]) => d <= iso && iso <= f);
}

// ---------------------------------------------------------------- Calculs

const circule = (f, s, k) => k >= 0 && (f.bits[s][k >> 3] >> (k & 7)) & 1;
export const heure = (t) => `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;

// Validité d'un réseau pour une date : null si couverte, sinon un message.
export function horsValidite(idx, reseau, iso) {
  if (iso < idx.base) return `Horaires disponibles à partir du ${dateCourte(idx.base)}.`;
  const fin = idx.fin[reseau];
  if (fin && iso > fin) return `Horaires publiés jusqu'au ${dateCourte(fin)} seulement : rien pour cette date.`;
  return null;
}

// Départs d'un arrêt un jour donné, pour une ligne : [{ t, sens, dest, mode, num, scolaire, vacances }].
// On compte aussi les courses de la veille qui passent après minuit.
export function departs(f, idx, aid, iso) {
  const k = ecart(iso, idx.base);
  const i = f.a.indexOf(aid);
  if (i < 0) return [];
  const res = [];
  f.s.forEach((courses, sens) => {
    for (const c of courses) {
      const p = c[3];
      for (let n = 0; n < p.length; n += 2) {
        if (p[n] !== i) continue; // arrêt négatif : descente seulement
        const t = p[n + 1];
        const ok = t < 1440 ? circule(f, c[0], k) : circule(f, c[0], k - 1);
        if (ok) res.push({ t: t % 1440, sens, dest: f.d[c[1]], mode: c[2], num: c[4] || '', scolaire: f.jf[c[0]] === 1, vacances: f.jf[c[0]] === 2 });
      }
    }
  });
  return res.sort((a, b) => a.t - b.t);
}

// Fiche horaire d'un sens pour un jour : courses du jour et heure de passage aux arrêts demandés.
export function fiche(f, idx, sens, arrets, iso) {
  const k = ecart(iso, idx.base);
  const pos = arrets.map((a) => f.a.indexOf(a));
  const courses = [];
  for (const c of f.s[sens] || []) {
    if (!circule(f, c[0], k)) continue;
    const p = c[3];
    const heures = pos.map((i) => {
      if (i < 0) return null;
      for (let n = 0; n < p.length; n += 2) if (p[n] === i || p[n] === -i - 1) return p[n + 1];
      return null;
    });
    if (heures.some((h) => h !== null)) courses.push({ heures, mode: c[2], num: c[4] || '', scolaire: f.jf[c[0]] === 1, vacances: f.jf[c[0]] === 2, debut: p[1] });
  }
  return courses.sort((a, b) => a.debut - b.debut);
}

// Arrêts principaux d'un sens (8 au plus, premier et dernier compris, répartis le long du trajet).
export function arretsPrincipaux(liste, max = 8) {
  if (liste.length <= max) return liste;
  const choisis = new Set([0, liste.length - 1]);
  for (let n = 1; n < max - 1; n++) choisis.add(Math.round((n * (liste.length - 1)) / (max - 1)));
  return [...choisis].sort((a, b) => a - b).map((i) => liste[i]);
}

export const MODES = ['', 'Car TER', 'Intercités', 'Car sur réservation'];
export const MENTIONS = {
  dimanche: 'Pas de service le dimanche',
  samedi: 'Pas de service le samedi',
  scolaire: 'Période scolaire seulement : rien pendant les vacances',
  'scolaire-partiel': 'Certains services en période scolaire seulement',
  vacances: 'Vacances scolaires seulement'
};
export const AVERTISSEMENT = 'Horaires prévus (théoriques) : à confirmer sur le site ou l\'application du réseau avant de les donner à une personne. Ni retards, ni grèves, ni travaux de dernière minute.';
