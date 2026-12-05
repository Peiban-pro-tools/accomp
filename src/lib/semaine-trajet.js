// « La semaine » (lot B des trajets) : pour chaque jour travaillé, les trajets à faire (aller, retour, et ceux de la
// coupure si la personne rentre chez elle), et pour chaque solution (transports en commun, chaque combinaison
// hybride, chaque moyen direct) le verdict du jour = le pire verdict de ses trajets.
// Module sans dépendance au navigateur : le réseau de chaque jour est fourni par la fonction `reseau(date)`.
import { verifier, profils, LONG_QUOTIDIEN, DETOUR } from './moteur-trajet.js';

export const JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
export const JOURS_COURTS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
export const SEMAINES_PAR_MOIS = 52 / 12; // 4,33 semaines par mois (validé le 5 décembre 2026), jours fériés non retirés
export const ACCES_SECOURS = 45; // min pour rejoindre un arrêt en véhicule si aucune combinaison hybride ne marche
const VEHICULES = ['voiture', 'scooter125', 'scooter50'];

const hm = (t) => { const m = Math.round(t); return `${Math.floor(m / 60)} h ${String(((m % 60) + 60) % 60).padStart(2, '0')}`; };
const enMinutes = (hm) =>{ const [h, m] = String(hm).split(':').map(Number); return h * 60 + m; };

// Verdicts (mêmes règles que « Un trajet »).
export const verdictSolution = (s) => (!s ? 'rouge' : s.contraintes.length ? 'orange' : 'vert');
// À pied, à vélo, en trottinette : plus d'1 h = long, plus de 2 h = pas réaliste chaque jour ;
// en voiture ou en scooter : plus d'1 h 30 = long.
export const verdictDirect = (d) => {
  if (!d) return 'rouge';
  if (VEHICULES.includes(d.moyen)) return d.min > LONG_QUOTIDIEN * 1.5 ? 'orange' : 'vert';
  return d.min > LONG_QUOTIDIEN * 2 ? 'rouge' : d.min > LONG_QUOTIDIEN ? 'orange' : 'vert';
};
const RANG = { vert: 0, orange: 1, rouge: 2 };
export const pire = (a, b) => (a === null ? b : b === null ? a : RANG[b] > RANG[a] ? b : a);

// Trajets d'une journée. plages : [{ debut: 'HH:MM', fin: 'HH:MM' }] (1 ou 2).
// Sans retour à la maison pendant la coupure : aller au début de la 1re plage, retour à la fin de la dernière.
export function trajetsDuJour(plages, rentre) {
  const p = plages.filter((x) => x.debut && x.fin).map((x) => ({ debut: enMinutes(x.debut), fin: enMinutes(x.fin) })).sort((a, b) => a.debut - b.debut);
  if (!p.length) return [];
  if (p.length === 1 || !rentre) return [{ sens: 'aller', heure: p[0].debut }, { sens: 'retour', heure: p[p.length - 1].fin }];
  return p.flatMap((x) => [{ sens: 'aller', heure: x.debut }, { sens: 'retour', heure: x.fin }]);
}

// Horaires incohérents : fin avant le début, 2e plage qui commence avant la fin de la 1re.
export function erreursPlages(plages) {
  const err = [];
  const p = plages.map((x) => ({ debut: x.debut ? enMinutes(x.debut) : null, fin: x.fin ? enMinutes(x.fin) : null }));
  p.forEach((x, i) => {
    if (x.debut === null || x.fin === null) err.push(`Plage ${i + 1} : heure manquante.`);
    else if (x.fin <= x.debut) err.push(`Plage ${i + 1} : la fin doit être après le début.`);
  });
  if (p.length === 2 && p[0].fin !== null && p[1].debut !== null && p[1].debut < p[0].fin) err.push('La 2e plage commence avant la fin de la 1re.');
  return err;
}

// Lignes du tableau (une par solution) pour les moyens de la personne.
export function lignesSemaine(moyens, options) {
  const L = [];
  if (moyens.has('tc')) {
    L.push({ cle: 'tc', famille: 'tc' });
    for (const p of profils(moyens, options)) if (p.id !== 'pied') L.push({ cle: `h:${p.id}`, famille: 'hybride', profil: p });
  }
  for (const m of ['voiture', 'scooter125', 'scooter50', 'trottinette', 'velo', 'pied']) if (moyens.has(m)) L.push({ cle: `d:${m}`, famille: 'directs', moyen: m });
  return L;
}

// Une journée. base : { maison, travail, reglages, moyens, options, contexte }.
export function calculerJour(R, trajets, lignes, base) {
  const res = [];
  trajets.forEach((t, i) => {
    const params = { ...base, sens: t.sens, heure: t.heure, max: 1, maxHybride: 100, filtreHybride: false };
    // Retour : le véhicule est repris là où il a été garé à l'aller qui précède.
    const allerPrec = t.sens === 'retour' && i > 0 && res[i - 1].sens === 'aller' ? res[i - 1] : null;
    const imposes = {};
    if (allerPrec) {
      for (const l of lignes) {
        const s = allerPrec.parLigne[l.cle]?.s;
        if (l.famille === 'hybride' && l.profil.gare && s) imposes[l.profil.id] = s.arretDomicile;
      }
      params.arretsImposes = imposes;
    }
    const sortie = verifier(R, params);
    const parLigne = {};
    for (const l of lignes) {
      if (l.famille === 'tc') {
        const s = sortie.tc[0] || null;
        parLigne[l.cle] = { s, v: verdictSolution(s), raisons: s ? [] : sortie.raisons };
      } else if (l.famille === 'hybride') {
        const s = sortie.hybride.find((x) => x.profil.id === l.profil.id) || null;
        const gare = imposes[l.profil.id];
        const raisons = s ? [] : gare
          ? [`Aucun retour possible jusqu'à l'arrêt où le véhicule est garé le matin (${R.arrets?.[gare]?.nom || gare}).`]
          : ['Aucune solution avec cette combinaison à cette heure.'];
        parLigne[l.cle] = { s, v: verdictSolution(s), raisons };
      } else {
        const d = sortie.directs.find((x) => x.moyen === l.moyen) || null;
        parLigne[l.cle] = { d, v: verdictDirect(d), raisons: [] };
      }
    }
    // Coupure passée à la maison : il faut être rentré avant de repartir.
    const retourPrec = t.sens === 'aller' && i > 0 && res[i - 1].sens === 'retour' ? res[i - 1] : null;
    if (retourPrec) {
      for (const l of lignes) {
        const avant = retourPrec.parLigne[l.cle]; const x = parLigne[l.cle];
        const a = avant.s || avant.d; const b = x.s || x.d;
        if (a && b && avant.v !== 'rouge' && b.depart < a.arrivee) {
          x.v = 'rouge';
          x.raisons = [`Pas le temps de rentrer pendant la coupure : arrivée à la maison vers ${hm(a.arrivee)}, il faudrait repartir vers ${hm(b.depart)}.`];
        }
      }
    }
    res.push({ ...t, parLigne });
  });
  return res;
}

// La semaine. jours : 7 éléments { date, travaille, plages } ; reseau(date) → Promise<{ R, hors }> (appelée seulement
// si les transports en commun sont cochés) ; contexte(date) → { date, ferie, weekend } ; progres(fait, total).
export async function calculerSemaine({ jours, rentre, reseau, contexte, base, progres = () => {}, pause = () => Promise.resolve() }) {
  const lignes = lignesSemaine(base.moyens, base.options);
  const aFaire = jours.map((j, i) => ({ ...j, i, trajets: j.travaille ? trajetsDuJour(j.plages, rentre) : [] }));
  const total = aFaire.filter((j) => j.trajets.length).length;
  const reseaux = new Map();
  const passe = async (accesMax) => {
    let fait = 0;
    const sortie = [];
    for (const j of aFaire) {
      if (!j.trajets.length) { sortie.push({ date: j.date, repos: true, trajets: [], hors: [] }); continue; }
      progres(fait, total);
      await pause();
      let R = null; let hors = [];
      if (base.moyens.has('tc')) {
        if (!reseaux.has(j.date)) reseaux.set(j.date, await reseau(j.date));
        ({ R } = reseaux.get(j.date));
        hors = [...(reseaux.get(j.date).hors?.values?.() || [])];
      }
      const trajets = calculerJour(R, j.trajets, lignes, { ...base, reglages: { ...base.reglages, accesMax }, contexte: contexte(j.date) });
      sortie.push({ date: j.date, repos: false, trajets, hors });
      fait++;
    }
    progres(total, total);
    return sortie;
  };
  // Verdict de chaque ligne pour chaque jour.
  const verdicts = (joursRes) => {
    for (const l of lignes) l.jours = joursRes.map((j) => (j.repos ? null : j.trajets.reduce((v, t) => pire(v, t.parLigne[l.cle].v), null)));
  };
  let joursRes = await passe(base.reglages.accesMax);
  verdicts(joursRes);
  let accesRelache = null;
  // Aucune combinaison hybride faisable un seul jour de la semaine : nouvel essai avec 45 min pour rejoindre un
  // arrêt (territoire rural : voiture jusqu'à une gare), signalé dans le tableau.
  const hybrides = lignes.filter((l) => l.famille === 'hybride');
  const aucun = hybrides.length && hybrides.every((l) => l.jours.every((v) => v === null || v === 'rouge'));
  if (aucun && total && base.reglages.accesMax < ACCES_SECOURS) {
    joursRes = await passe(ACCES_SECOURS);
    verdicts(joursRes);
    accesRelache = ACCES_SECOURS;
  }
  return { lignes, jours: joursRes, accesRelache, rentre };
}

// Ce qu'une solution utilise dans la semaine : trajets faisables, réseaux (un titre par réseau et par trajet),
// kilomètres faits avec chaque véhicule.
export function usageSemaine(resultat, cle) {
  const u = { trajets: 0, faisables: 0, parReseau: {}, km: {}, joursPasFaisables: 0 };
  for (const j of resultat.jours) {
    if (j.repos) continue;
    let ok = true;
    for (const t of j.trajets) {
      u.trajets++;
      const x = t.parLigne[cle];
      if (x.v === 'rouge') { ok = false; continue; }
      u.faisables++;
      if (x.d) {
        if (VEHICULES.includes(x.d.moyen)) u.km[x.d.moyen] = (u.km[x.d.moyen] || 0) + x.d.km;
        continue;
      }
      const reseaux = new Set(x.s.rides.map((r) => (r.co.lid.split(':')[0])));
      for (const r of reseaux) u.parReseau[r] = (u.parReseau[r] || 0) + 1;
      for (const e of x.s.etapes) {
        if (e.type === 'jambe' && !e.correspondance && VEHICULES.includes(e.moyen) && e.km != null) u.km[e.moyen] = (u.km[e.moyen] || 0) + e.km * DETOUR;
      }
    }
    if (!ok) u.joursPasFaisables++;
  }
  return u;
}
