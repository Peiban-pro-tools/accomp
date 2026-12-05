// « Vérifier un trajet » : pour un jour et une heure, comment une personne peut aller au travail (ou en revenir)
// avec ses moyens réels, seuls ou combinés aux cars, bus et trains (horaires théoriques de data/horaires/).
// Rien n'est enregistré : les lieux et réglages restent en mémoire tant que la page est ouverte.
import { icon } from './icons.js';
import { esc, index } from './outils.js';
import { centreCommune } from './apercu.js';
import { barreOutils, chargerTransports } from './transports.js';
import * as H from './horaires.js';
import { feuilleReduite } from './feuille-mobile.js';
import { morceauTrace, routeIGN, communesTraversees } from './trace-itineraire.js';
import { MOYENS, reseauDuJour, verifier, distanceKm, DETOUR, ACCES_DEFAUT, estTrain } from './moteur-trajet.js';
import { JOURS, JOURS_COURTS, calculerSemaine, usageSemaine, erreursPlages, verdictDirect, SEMAINES_PAR_MOIS } from './semaine-trajet.js';
import { coutSolution, HYPOTHESES_DEFAUT, PART_EMPLOYEUR, TARIFS, euros } from './couts-trajet.js';

const GEOCODAGE = 'https://data.geopf.fr/geocodage/search';
const ORDRE_MOYENS = ['pied', 'velo', 'trottinette', 'scooter50', 'scooter125', 'voiture', 'tc'];
const ICONES = { pied: 'pied', velo: 'velo', trottinette: 'trottinette', scooter50: 'scooter', scooter125: 'scooter', voiture: 'voiture', tc: 'bus' };
const RAYON_RESEAU_URBAIN = 25; // km : on charge Citibus ou RTCA si un de leurs arrêts est à moins de 25 km d'un des deux lieux
const LIBELLE_TC = { train: 'Train TER', intercites: 'Intercités', 'car-ter': 'Car TER', lio: 'Car liO', 'citibus-urbain': 'Bus Citibus', 'citibus-car': 'Car Citibus', 'rtca-urbain': 'Bus RTCA', 'rtca-car': 'Car RTCA' };

// Mémoire de la page (pas d'enregistrement).
const memoire = {
  maison: null, travail: null, // { point: { lat, lng }, lieu }
  date: null, autreJour: false, sens: 'aller', heureAller: '08:00', heureRetour: '17:00',
  moyens: new Set(['pied', 'tc']), veloPliant: false, trottinettePliable: true,
  marge: 5, marcheMax: 1000, corrBus: 5, corrTrain: 10, accesMax: ACCES_DEFAUT,
  epure: true, // carte épurée pendant la vérification : pastilles des structures, entreprises, logements cachées
  communes: null, // communes traversées par la solution affichée sur la carte
  // Affichage des résultats : famille ouverte ('tc' | 'hybride' | 'directs'), solution détaillée, solution sur la carte.
  resultat: null, famille: null, detail: null, surCarte: null,
  onglet: 'trajet', // 'trajet' (un trajet) | 'semaine' (lot B : la semaine et les coûts)
  semaine: {
    lundi: null, memes: true, rentre: false,
    jours: Array.from({ length: 7 }, (_, i) => ({ travaille: i < 5, plages: [{ debut: '08:00', fin: '17:00' }] })),
    resultat: null, ouvert: null // ouvert : { cle, j } = case du tableau dont le détail est affiché
  },
  hyp: { ...HYPOTHESES_DEFAUT, conso: { ...HYPOTHESES_DEFAUT.conso } }, hypOuvert: false
};

const minutes = (hm) => { const [h, m] = hm.split(':').map(Number); return h * 60 + m; };
const heureTexte = (t, arrondi = Math.round) => {
  const m = arrondi(t);
  const x = ((m % 1440) + 1440) % 1440;
  return `${Math.floor(x / 60)} h ${String(x % 60).padStart(2, '0')}${m >= 1440 ? ' (lendemain)' : m < 0 ? ' (veille)' : ''}`;
};
const duree = (min) => {
  const m = Math.max(1, Math.ceil(min - 0.01));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
};
const km = (x) => `${x < 10 ? x.toFixed(1).replace('.', ',') : Math.round(x)} km`;

// Géocodage d'une adresse (IGN), résultats proches de l'Aude en premier.
async function chercherAdresse(texte) {
  const url = new URL(GEOCODAGE);
  url.searchParams.set('q', texte);
  url.searchParams.set('limit', '5');
  url.searchParams.set('lat', '43.1');
  url.searchParams.set('lon', '2.4');
  let r;
  try { r = await fetch(url); } catch { throw new Error('Le service d\'adresses de l\'IGN ne répond pas. Vérifiez la connexion internet.'); }
  if (!r.ok) throw new Error('Le service d\'adresses de l\'IGN ne répond pas.');
  const d = await r.json();
  return (d.features || []).map((f) => ({ libelle: f.properties.label, lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] }));
}

// Chargement des horaires utiles pour un jour : cars liO et trains toujours ; Citibus et RTCA s'ils sont proches.
async function preparerReseau(date, maison, travail) {
  const [idx, tr] = await Promise.all([H.chargerIndex(), chargerTransports()]);
  if (date < idx.base) throw new Error(`Horaires disponibles à partir du ${H.dateCourte(idx.base)} seulement.`);
  const hors = new Map();
  for (const r of Object.keys(idx.fin)) { const m = H.horsValidite(idx, r, date); if (m) hors.set(r, m); }
  const proche = new Map();
  for (const a of Object.values(tr.arrets)) {
    if (a.r !== 'citibus' && a.r !== 'rtca') continue;
    if (Math.min(distanceKm(maison, a), distanceKm(travail, a)) <= RAYON_RESEAU_URBAIN) proche.set(a.r, true);
  }
  const ids = Object.keys(idx.lignes).filter((lid) => {
    const r = lid.split(':')[0];
    if (hors.has(r)) return false;
    return r === 'lio' || r === 'train' || proche.get(r);
  });
  const fichiers = await Promise.all(ids.map((lid) => H.chargerLigne(lid).then((f) => [lid, f])));
  const R = reseauDuJour({ lignes: new Map(fichiers), arrets: tr.arrets, metas: tr.lignes, idx, date });
  return { R, idx, tr, hors };
}

// options : { cadre, carte: () => carte, ref, surOuverture() }
export function installerVerifier({ cadre, carte: obtenirCarte, ref, surOuverture = () => {} }) {
  const idxRef = index(ref);
  const zoneCarte = cadre.parentElement;
  const bouton = document.createElement('button');
  bouton.type = 'button';
  bouton.className = 'bouton-outil bouton-verifier';
  bouton.setAttribute('aria-pressed', 'false');
  bouton.innerHTML = `${icon('itineraire', 18)}<span class="libelle-long">Vérifier un trajet</span><span class="libelle-court">Vérifier</span>`;
  barreOutils(cadre).appendChild(bouton);

  const panneau = document.createElement('aside');
  panneau.className = 'fiche panneau-trajet panneau-verifier';
  panneau.setAttribute('aria-live', 'polite');
  panneau.setAttribute('aria-label', 'Vérifier un trajet');
  panneau.hidden = true;
  zoneCarte.appendChild(panneau);

  if (!memoire.date) memoire.date = H.aujourdhui();
  const etat = { ouvert: false, edition: null, choixPoint: null, adresses: { maison: null, travail: null }, calcul: false, erreur: '', idxH: null, jeton: 0, calculSemaine: null, erreurSemaine: '', jetonSemaine: 0 };
  let detruit = false;
  H.chargerIndex().then((i) => { etat.idxH = i; if (!detruit && etat.ouvert) maj(); }).catch(() => {});

  const nomsCommunes = [...ref.communes].sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  const parNom = new Map(nomsCommunes.map((c) => [c.nom.toLowerCase(), c.code_insee]));

  // ------------------------------------------------------------ Formulaire

  function blocLieu(cote) {
    const lieu = memoire[cote];
    const titre = cote === 'maison' ? 'Départ (domicile)' : 'Lieu de travail';
    const ouvert = !lieu || etat.edition === cote || etat.adresses[cote];
    const rappel = cote === 'maison'
      ? 'Une commune ou une rue proche, jamais l\'adresse exacte de la personne. Rien n\'est enregistré.'
      : 'L\'adresse de l\'employeur, ou un clic sur la carte.';
    const ad = etat.adresses[cote];
    return `<div class="rubrique"><strong>${titre}</strong>
      ${lieu ? `<p class="lieu-choisi">${icon('repere', 16)}<span>${esc(lieu.lieu)}</span></p>` : ''}
      ${lieu && !ouvert ? `<button type="button" class="lien-changer" data-v="changer" data-cote="${cote}">Changer</button>` : ''}
      <div class="choix-lieu"${ouvert ? '' : ' hidden'}>
        <button type="button" class="bouton bouton-secondaire" data-v="point" data-cote="${cote}">Cliquer sur la carte</button>
        <label class="champ-trajet"><span>Une commune</span><input type="text" list="verif-communes" data-commune="${cote}" placeholder="Nom de la commune" autocomplete="off"></label>
        <form class="champ-trajet" data-form-adresse="${cote}"><span>${cote === 'maison' ? 'Une rue proche' : 'Une adresse'}</span>
          <span class="ligne-adresse"><input type="text" data-adresse="${cote}" placeholder="${cote === 'maison' ? 'Rue, quartier, lieu public…' : 'Adresse, entreprise…'}" autocomplete="off"><button type="submit" class="bouton bouton-secondaire">Chercher</button></span>
        </form>
        <p class="petite-note rappel">${rappel}</p>
        ${ad ? (ad.length ? `<ul class="liste-adresses">${ad.map((a, i) => `<li><button type="button" data-v="adresse" data-cote="${cote}" data-i="${i}">${esc(a.libelle)}</button></li>`).join('')}</ul>` : '<p class="petite-note">Aucune adresse trouvée.</p>') : ''}
      </div>
    </div>`;
  }

  function blocJour() {
    const d = memoire.date;
    const auj = H.aujourdhui(); const dem = H.ajouterJours(auj, 1);
    const autre = memoire.autreJour || (d !== auj && d !== dem);
    const idx = etat.idxH;
    const notes = [];
    if (H.estFerie(d)) notes.push('jour férié');
    if (idx && H.estVacances(d, idx)) notes.push('vacances scolaires');
    const fin = idx ? Object.values(idx.fin).sort().pop() : '';
    const b = (cle, lib, actif) => `<button type="button" class="choix-jour-bouton" data-v="jour" data-jour="${cle}" aria-pressed="${actif}">${lib}</button>`;
    return `<div class="rubrique"><strong>Jour</strong><div class="choix-jour">
      ${b('aujourdhui', 'Aujourd\'hui', !autre && d === auj)}${b('demain', 'Demain', !autre && d === dem)}${b('autre', 'Autre jour', autre)}
      ${autre ? `<input type="date" data-date aria-label="Choisir le jour" value="${esc(d)}"${idx ? ` min="${esc(idx.base)}" max="${esc(fin)}"` : ''}>` : ''}
      <span class="jour-long">${esc(H.dateLongue(d))}${notes.length ? ` · ${esc(notes.join(' · '))}` : ''}</span>
    </div></div>`;
  }

  function blocMoyens() {
    const m = memoire.moyens;
    const caseMoyen = (k) => `<li><label><input type="checkbox" data-moyen="${k}"${m.has(k) ? ' checked' : ''}>${icon(ICONES[k], 18)}<span>${esc(MOYENS[k].libelle)}</span></label>
      ${k === 'velo' && m.has('velo') ? `<label class="sous-option"><input type="checkbox" data-option="veloPliant"${memoire.veloPliant ? ' checked' : ''}>Vélo pliant</label>` : ''}
      ${k === 'trottinette' && m.has('trottinette') ? `<label class="sous-option"><input type="checkbox" data-option="trottinettePliable"${memoire.trottinettePliable ? ' checked' : ''}>Elle se plie</label>` : ''}
      ${k === 'scooter125' && m.has('scooter125') ? '<span class="sous-option petite-note">Permis A1, ou permis B depuis 2 ans et formation de 7 heures.</span>' : ''}
    </li>`;
    return `<div class="rubrique"><strong>Moyens de la personne</strong><ul class="cases-tc cases-moyens">${ORDRE_MOYENS.map(caseMoyen).join('')}</ul></div>`;
  }

  function blocReglages() {
    const sel = (cle, valeurs, suffixe) => `<select data-reglage="${cle}">${valeurs.map((v) => `<option value="${v}"${memoire[cle] === v ? ' selected' : ''}>${typeof suffixe === 'function' ? suffixe(v) : `${v} ${suffixe}`}</option>`).join('')}</select>`;
    const metres = (v) => (v >= 1000 ? `${String(v / 1000).replace('.', ',')} km` : `${v} m`);
    return `<details class="reglages-verif"${memoire.reglagesOuverts ? ' open' : ''}><summary>Réglages</summary>
      <label>Marge d'arrivée au travail ${sel('marge', [5, 10, 15, 20], 'min')}</label>
      <label>Marche maximale (départ, arrivée, correspondance) ${sel('marcheMax', [500, 750, 1000, 1250, 1500, 1750, 2000], metres)}</label>
      <label>Correspondance entre deux bus ou cars ${sel('corrBus', [5, 10, 15], 'min')}</label>
      <label>Correspondance avec un train ${sel('corrTrain', [10, 15, 20], 'min')}</label>
      <label>Vélo, trottinette, scooter ou voiture jusqu'à l'arrêt ${sel('accesMax', [5, 10, 15, 20, 30, 45, 60], 'min au plus')}</label>
    </details>`;
  }

  function htmlFormulaire() {
    const aller = memoire.sens === 'aller';
    return `
      <span class="poignee" aria-hidden="true"></span>
      <div class="fiche-haut"><span class="sur-titre">Vérifier un trajet</span><button type="button" class="bouton-fermer" data-v="fermer" aria-label="Fermer la vérification de trajet">${icon('fermer', 16)}</button></div>
      <h2>Est-ce faisable avec ses moyens&nbsp;?</h2>
      <div class="onglets-verif" role="tablist" aria-label="Un trajet ou toute la semaine">
        <button type="button" role="tab" data-v="onglet" data-onglet="trajet" aria-selected="${memoire.onglet === 'trajet'}">Un trajet</button>
        <button type="button" role="tab" data-v="onglet" data-onglet="semaine" aria-selected="${memoire.onglet === 'semaine'}">La semaine</button>
      </div>
      <label class="case-epuree"><input type="checkbox" data-epure${memoire.epure ? ' checked' : ''}>Cacher les pastilles de la carte (structures, entreprises, logements)</label>
      ${blocLieu('maison')}
      ${blocLieu('travail')}
      <datalist id="verif-communes">${nomsCommunes.map((c) => `<option value="${esc(c.nom)}">`).join('')}</datalist>
      ${memoire.onglet === 'semaine' ? htmlOngletSemaine() : `${blocJour()}
      <div class="rubrique"><strong>Trajet</strong>
        <div class="ligne-pilules">
          <button type="button" class="pilule pilule-zoom" data-v="sens" data-sens="aller" aria-pressed="${aller}">Aller au travail</button>
          <button type="button" class="pilule pilule-zoom" data-v="sens" data-sens="retour" aria-pressed="${!aller}">Retour</button>
        </div>
        <label class="champ-heure">${aller ? 'Arriver au travail à' : 'Quitter le travail à'} <input type="time" data-heure value="${aller ? memoire.heureAller : memoire.heureRetour}" step="300"></label>
      </div>
      ${blocMoyens()}
      ${blocReglages()}
      <button type="button" class="bouton bouton-verifier-trajet" data-v="verifier">Vérifier</button>
      <div class="resultat-verif" aria-live="polite">${htmlResultat()}</div>`}`;
  }

  // ------------------------------------------------------------ Résultats

  function puce(R, lid) {
    const l = R.metas[lid];
    return `<span class="puce-ligne" style="background:${esc(l?.col || '#1E2420')};color:${esc(l?.txt || '#FFFFFF')}">${esc(l?.c || lid.split(':')[1])}</span>`;
  }

  function htmlEtape(R, e) {
    if (e.type === 'attente') {
      if (e.avance) return `<li class="etape etape-attente">${icon('horloge', 16)}<span>Être à l'arrêt ${duree(e.min)} avant</span></li>`;
      return e.min >= 1 ? `<li class="etape etape-attente">${icon('horloge', 16)}<span>Attente ${duree(e.min)} à ${esc(e.lieu)}</span></li>` : '';
    }
    if (e.type === 'jambe') {
      const m = MOYENS[e.moyen];
      const texte = e.correspondance
        ? `Correspondance à pied : ${esc(e.de)} → ${esc(e.vers)}, ${duree(e.min)}`
        : `${esc(m.libelle)} : ${esc(e.de)} → ${esc(e.vers)}, ${duree(e.min)}${e.km != null ? ` (environ ${km(e.km * DETOUR)}, estimation)` : ''}`;
      return `<li class="etape etape-jambe">${icon(ICONES[e.moyen] || 'pied', 16)}<span>${texte}</span></li>`;
    }
    const r = e.ride; const co = r.co;
    const type = co.mode === 3 ? 'Car sur réservation' : LIBELLE_TC[co.cat] || 'Car';
    return `<li class="etape etape-ligne">${puce(R, co.lid)}<span><b>${heureTexte(r.tDepart)}</b> ${esc(e.de)} → <b>${heureTexte(r.tArrivee)}</b> ${esc(e.vers)}
      <small>${esc(type)}${co.num ? ` n° ${esc(co.num)}` : ''} · direction ${esc(co.dest || '')}</small></span></li>`;
  }

  // Familles de solutions (une grosse pastille chacune) ; leur couleur ne sert qu'à les reconnaître,
  // le vert, l'orange, le rouge et le gris restent réservés au verdict.
  const FAMILLES = {
    tc: { titre: 'Transports en commun', sous: 'À pied jusqu\'aux arrêts, puis car, bus ou train', icone: 'bus' },
    hybride: { titre: 'Hybride', sous: 'Vélo, trottinette, scooter ou voiture + car, bus ou train', icone: 'itineraire' },
    directs: { titre: 'Sans transport en commun', sous: 'Tout le trajet à pied, à vélo, en scooter ou en voiture', icone: 'voiture' }
  };
  const VERDICTS = { vert: 'Faisable', orange: 'Faisable avec contraintes', rouge: 'Pas faisable', gris: 'Non testé' };
  const pointVerdict = (v) => `<span class="point-verdict point-${v}" role="img" aria-label="${VERDICTS[v]}" title="${VERDICTS[v]}"></span>`;
  const verdictSolution = (s) => (s.contraintes.length ? 'orange' : 'vert');
  // Verdict des trajets directs : voir semaine-trajet.js (mêmes règles pour un trajet et pour la semaine).

  // Icônes des moyens d'une solution : accès au premier arrêt, puis chaque car, bus ou train.
  function iconesSolution(s) {
    const liste = [ICONES[s.profil.maison] || 'pied'];
    for (const e of s.etapes) if (e.type === 'ligne') liste.push(estTrain(e.ride.co.cat) ? 'train' : 'bus');
    if (s.profil.travail && s.profil.travail !== 'pied' && s.profil.travail !== s.profil.maison) liste.push(ICONES[s.profil.travail]);
    return `<span class="icones-solution">${liste.map((n) => icon(n, 16)).join('<span class="fleche-icones" aria-hidden="true">›</span>')}</span>`;
  }

  function htmlSolution(R, s, cle) {
    const aller = memoire.resultat.sens === 'aller';
    const v = verdictSolution(s);
    const total = s.arrivee - s.depart;
    const resume = [`${duree(total)} en tout`, `${s.correspondances} correspondance${s.correspondances > 1 ? 's' : ''}`];
    if (aller && s.attenteTravail >= 1) resume.push(`arrivée ${duree(s.attenteTravail)} avant l'heure (marge comprise)`);
    if (!aller && s.depart - memoire.resultat.heure >= 1) resume.push(`${duree(s.depart - memoire.resultat.heure)} d'attente après le travail`);
    const variantes = (s.variantes || []).map(libelleVariante);
    const actif = memoire.surCarte === cle;
    return `<article class="solution">
      <div class="solution-haut"><span class="verdict verdict-${v === 'vert' ? 'faisable' : 'avec-contraintes'}">${VERDICTS[v]}</span><span class="solution-moyen">${esc(libelleProfil(s.profil))}</span></div>
      <p class="solution-heures">${aller ? 'Départ' : 'Départ du travail'} <b>${heureTexte(s.depart, Math.floor)}</b> → arrivée <b>${heureTexte(s.arrivee, Math.ceil)}</b></p>
      <p class="petite-note">${esc(resume.join(' · '))}</p>
      <ol class="etapes">${s.etapes.map((e) => htmlEtape(R, e)).join('')}</ol>
      ${s.contraintes.length ? `<ul class="contraintes">${s.contraintes.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>` : ''}
      ${s.notes.length ? `<ul class="notes-solution">${s.notes.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>` : ''}
      ${variantes.length ? `<p class="petite-note">Même trajet possible : ${esc(variantes.join(' ; '))}.</p>` : ''}
      <button type="button" class="bouton bouton-secondaire bouton-petit" data-v="carte" data-cle="${cle}" aria-pressed="${actif}">${actif ? 'Retirer de la carte' : 'Voir sur la carte'}</button>
      ${htmlCommunes(cle)}
    </article>`;
  }

  // Communes traversées (dans l'Aude), connues une fois la solution affichée sur la carte.
  function htmlCommunes(cle) {
    if (memoire.surCarte !== cle) return '';
    const cm = memoire.communes;
    if (!cm || cm.cle !== cle) return '<p class="petite-note">Calcul du tracé et des communes traversées…</p>';
    if (!cm.liste.length) return '';
    return `<div class="communes-traversees"><strong>Communes traversées dans l'Aude (${cm.liste.length})</strong>
      <p>${cm.liste.map((x) => esc(x.nom)).join(' · ')}</p>
      ${cm.ign ? '' : '<p class="petite-note">Une partie du tracé n\'a pas pu être calculée par l\'IGN : trait direct, communes approximatives.</p>'}</div>`;
  }

  function htmlDirect(d, cle) {
    const aller = memoire.resultat.sens === 'aller';
    const v = verdictDirect(d);
    const actif = memoire.surCarte === cle;
    const note = v === 'rouge' ? 'Plus de 2 heures : pas réaliste pour un trajet quotidien.'
      : v === 'orange' ? 'Long pour un trajet quotidien.' : '';
    return `<article class="solution">
      <div class="solution-haut"><span class="verdict verdict-${v === 'vert' ? 'faisable' : v === 'orange' ? 'avec-contraintes' : 'impossible'}">${VERDICTS[v]}</span><span class="solution-moyen">${esc(MOYENS[d.moyen].libelle)}</span></div>
      <p class="solution-heures">${aller ? 'Départ' : 'Départ du travail'} <b>${heureTexte(d.depart, Math.floor)}</b> → arrivée <b>${heureTexte(d.arrivee, Math.ceil)}</b></p>
      <p class="petite-note">${duree(d.min)} · environ ${km(d.km)} (estimation : distance à vol d'oiseau × 1,3, sans relief ni trafic)</p>
      ${note ? `<ul class="contraintes"><li>${esc(note)}</li></ul>` : ''}
      <button type="button" class="bouton bouton-secondaire bouton-petit" data-v="carte" data-cle="${cle}" aria-pressed="${actif}">${actif ? 'Retirer de la carte' : 'Voir sur la carte'}</button>
      ${htmlCommunes(cle)}
    </article>`;
  }

  function libelleProfil(p) {
    if (p.id === 'pied') return 'À pied + transports';
    if (p.id.endsWith('-bord')) return `${MOYENS[p.maison].court} emporté à bord`;
    if (p.gare && p.travail !== 'pied') return `${MOYENS[p.maison].court} jusqu'à l'arrêt + ${MOYENS[p.travail].court.toLowerCase()} pliable`;
    return `${MOYENS[p.maison].court} jusqu'à l'arrêt`;
  }
  const libelleVariante = (id) => {
    if (id === 'pied') return 'à pied jusqu\'à l\'arrêt';
    const [m, type] = id.split('-');
    if (type === 'bord') return `${MOYENS[m].libelle.toLowerCase()} emporté à bord`;
    if (type === 'gare') return `${MOYENS[m].libelle.toLowerCase()} ${m === 'voiture' || m === 'trottinette' ? 'garée' : 'garé'} à l'arrêt`;
    return `${MOYENS[m].libelle.toLowerCase()} garée à l'arrêt, ${MOYENS[type].libelle.toLowerCase()} pliable ensuite`;
  };

  // Ce que montre chaque famille : liste (avec verdict), meilleure solution, ou pourquoi il n'y a rien.
  function familles(res) {
    const { sortie, moyens } = res;
    const tcCoche = moyens.has('tc');
    const vehicule = ['velo', 'trottinette', 'scooter50', 'scooter125', 'voiture'].some((m) => moyens.has(m));
    const ligneTc = (s) => ({ v: verdictSolution(s), depart: s.depart, arrivee: s.arrivee, min: s.arrivee - s.depart, icones: iconesSolution(s), corr: s.correspondances, libelle: libelleProfil(s.profil) });
    const directs = sortie.directs.map((d) => ({ d, v: verdictDirect(d), depart: d.depart, arrivee: d.arrivee, min: d.min, icones: `<span class="icones-solution">${icon(ICONES[d.moyen], 16)}</span>`, libelle: MOYENS[d.moyen].libelle }));
    return {
      tc: !tcCoche ? { gris: 'Transports en commun non cochés dans les moyens de la personne.' }
        : { lignes: sortie.tc.map(ligneTc), raisons: sortie.raisons },
      hybride: !tcCoche ? { gris: 'Transports en commun non cochés dans les moyens de la personne.' }
        : !vehicule ? { gris: 'Aucun vélo, trottinette, scooter ou voiture coché.' }
          : { lignes: sortie.hybride.map(ligneTc), raisons: sortie.raisonsHybride },
      directs: !sortie.directs.length ? { gris: 'Aucun moyen individuel coché (à pied, vélo, scooter, voiture…).' }
        : { lignes: directs, raisons: [] }
    };
  }

  function htmlPastille(cle, f) {
    const F = FAMILLES[cle];
    let v = 'gris'; let texte = f.gris || '';
    if (!f.gris) {
      if (!f.lignes.length) { v = 'rouge'; texte = 'Pas de solution'; }
      else {
        const meilleure = f.lignes.find((l) => l.v === 'vert') || f.lignes.find((l) => l.v === 'orange') || f.lignes[0];
        v = meilleure.v;
        const resume = `départ ${heureTexte(meilleure.depart, Math.floor)}, ${duree(meilleure.min)}`;
        texte = f.lignes.length > 1 ? `${f.lignes.length} solutions · la meilleure : ${resume}` : `1 solution : ${resume}`;
      }
    }
    const ouverte = memoire.famille === cle;
    return `<button type="button" class="pastille-famille famille-${cle}" data-v="famille" data-famille="${cle}" aria-expanded="${ouverte}"${f.gris ? ' aria-disabled="true"' : ''}>
      <span class="pastille-icone">${icon(F.icone, 22)}</span>
      <span class="pastille-texte"><strong>${F.titre}</strong><span>${esc(texte)}</span></span>
      <span class="pastille-verdict">${pointVerdict(v)}</span>
    </button>`;
  }

  function htmlListe(R, cle, f, res) {
    if (f.gris) return `<p class="petite-note liste-vide">${esc(f.gris)}</p>`;
    if (memoire.detail !== null && f.lignes[memoire.detail]) {
      const i = memoire.detail;
      const contenu = cle === 'directs' ? htmlDirect(f.lignes[i].d, `${cle}:${i}`) : htmlSolution(R, res.sortie[cle][i], `${cle}:${i}`);
      return `<div class="detail-solution">
        ${f.lignes.length > 1 ? `<button type="button" class="lien-retour" data-v="liste">‹ Retour à la liste (${f.lignes.length} solutions)</button>` : ''}
        ${contenu}
      </div>`;
    }
    if (!f.lignes.length) {
      const autre = res.autreHeure?.[cle];
      const texteAutre = autre ? (res.sens === 'aller'
        ? `Pas possible pour ${heureTexte(res.heure)} ce jour-là. Première arrivée possible : ${heureTexte(autre.s.arrivee, Math.ceil)} (départ ${heureTexte(autre.s.depart, Math.floor)}, ${esc(libelleProfil(autre.s.profil).toLowerCase())}).`
        : `Pas possible en partant à ${heureTexte(res.heure)} ce jour-là. Il faudrait quitter le travail à ${heureTexte(autre.heure)} au plus tard (arrivée ${heureTexte(autre.s.arrivee, Math.ceil)}, ${esc(libelleProfil(autre.s.profil).toLowerCase())}).`) : '';
      return `<div class="liste-vide">${texteAutre ? `<p class="message-autre-heure">${texteAutre}</p>` : ''}<ul class="raisons">${f.raisons.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>
        ${cle === 'tc' && res.relache ? `<p class="petite-note">Avec 2 km de marche au plus : départ ${heureTexte(res.relache.depart, Math.floor)}, arrivée ${heureTexte(res.relache.arrivee, Math.ceil)}. Changez la marche maximale dans les réglages pour voir le détail.</p>` : ''}
        ${cle === 'hybride' && res.relacheHybride ? `<p class="petite-note">Avec 45 min au plus pour rejoindre un arrêt : ${esc(libelleProfil(res.relacheHybride.profil).toLowerCase())}, départ ${heureTexte(res.relacheHybride.depart, Math.floor)}, arrivée ${heureTexte(res.relacheHybride.arrivee, Math.ceil)}. Changez ce temps dans les réglages pour voir le détail.</p>` : ''}
        ${cle === 'hybride' && !res.relacheHybride ? '<p class="petite-note">Le temps maximal pour rejoindre un arrêt se change dans les réglages.</p>' : ''}</div>`;
    }
    return `<ul class="liste-solutions">${f.lignes.map((l, i) => `<li><button type="button" class="ligne-solution" data-v="detail" data-i="${i}">
      ${pointVerdict(l.v)}
      <span class="ligne-heures"><b>${heureTexte(l.depart, Math.floor)}</b> → <b>${heureTexte(l.arrivee, Math.ceil)}</b><small>${esc(l.libelle)}${l.corr ? ` · ${l.corr} corresp.` : ''}</small></span>
      <span class="ligne-droite"><span class="ligne-duree">${duree(l.min)}</span>${l.icones}</span>
    </button></li>`).join('')}</ul>`;
  }

  function htmlResultat() {
    if (etat.erreur) return `<p class="message-erreur" role="alert">${esc(etat.erreur)}</p>`;
    if (etat.calcul) return '<p class="chargement">Recherche dans les horaires…</p>';
    const res = memoire.resultat;
    if (!res) return '';
    const { R, sens, heure } = res;
    const aller = sens === 'aller';
    const titre = aller
      ? `Arriver à ${res.travail} avant ${heureTexte(heure)} (${heureTexte(heure - res.marge)} avec la marge), ${H.dateLongue(res.date)}`
      : `Quitter ${res.travail} à ${heureTexte(heure)} pour rentrer, ${H.dateLongue(res.date)}`;
    const hors = [...res.hors.values()];
    const f = familles(res);
    return `
      <p class="rappel-verif">${esc(titre)}</p>
      ${hors.length ? `<ul class="contraintes">${hors.map((h) => `<li>${esc(h)}</li>`).join('')}</ul>` : ''}
      <div class="pastilles-familles">
        ${['tc', 'hybride', 'directs'].map((cle) => `${htmlPastille(cle, f[cle])}${memoire.famille === cle ? `<div class="contenu-famille famille-${cle}">${htmlListe(R, cle, f[cle], res)}</div>` : ''}`).join('')}
      </div>
      <p class="legende-verdicts">${['vert', 'orange', 'rouge', 'gris'].map((v) => `<span>${pointVerdict(v)}${VERDICTS[v]}</span>`).join('')}</p>
      <div class="fiche-actions">
        <button type="button" class="bouton" data-v="inverser">${aller ? 'Vérifier le retour' : 'Vérifier l\'aller'}</button>
      </div>
      <details class="note-horaires"><summary>Horaires prévus, à confirmer</summary>
        ${esc(H.AVERTISSEMENT)} Les temps à pied, à vélo, en trottinette, en scooter et en voiture sont des estimations (distance à vol d'oiseau × 1,3 ; à pied 4,5 km/h, vélo 15, trottinette 20, scooter 50 : 30, scooter 125 et voiture : 50 km/h ; ni relief, ni trafic, ni stationnement). Il faut être à l'arrêt 2 min avant un bus ou un car, 5 min avant un train. Pas de transport à la demande ni de covoiturage dans ce calcul.
      </details>`;
  }

  // ------------------------------------------------------------ La semaine (lot B)

  const dateDe = (lundi, j) => H.ajouterJours(lundi, j);
  const jourSemaine = (iso) => (new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7; // 0 = lundi
  const hhmmTexte = (t) => `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(Math.round(t % 60)).padStart(2, '0')}`;

  // Lundis proposés : de la semaine en cours (ou de la suivante le week-end) jusqu'à la fin des horaires publiés.
  function lundisPossibles() {
    const auj = H.aujourdhui();
    const js = jourSemaine(auj);
    let l = js >= 5 ? H.ajouterJours(auj, 7 - js) : H.ajouterJours(auj, -js);
    const idx = etat.idxH;
    if (idx) while (H.ajouterJours(l, 6) < idx.base) l = H.ajouterJours(l, 7);
    const fin = idx ? Object.values(idx.fin).sort().pop() : H.ajouterJours(l, 56);
    const liste = [];
    while (liste.length < 10 && l <= fin) { liste.push(l); l = H.ajouterJours(l, 7); }
    return liste.length ? liste : [l];
  }

  // Jours réellement calculés : si « mêmes horaires », mardi à vendredi recopient le lundi.
  function joursEffectifs() {
    const S = memoire.semaine;
    return S.jours.map((j, i) => {
      const src = S.memes && i < 5 ? S.jours[0] : j;
      return { date: dateDe(S.lundi, i), travaille: src.travaille, plages: src.plages.map((p) => ({ ...p })) };
    });
  }

  function erreursPlanning() {
    const S = memoire.semaine;
    const err = [];
    const lignes = S.memes ? [[0, 'Lundi à vendredi'], [5, 'Samedi'], [6, 'Dimanche']] : JOURS.map((n, i) => [i, n]);
    for (const [i, nom] of lignes) {
      if (!S.jours[i].travaille) continue;
      for (const e of erreursPlages(S.jours[i].plages)) err.push(`${nom} : ${e}`);
    }
    if (!joursEffectifs().some((j) => j.travaille)) err.push('Aucun jour travaillé.');
    return err;
  }

  function ligneJourPlanning(i, nom) {
    const j = memoire.semaine.jours[i];
    const plages = j.travaille ? `<span class="plages-jour">${j.plages.map((p, k) => `<span class="plage">
        <input type="time" step="300" data-s="debut" data-j="${i}" data-k="${k}" value="${esc(p.debut)}" aria-label="${esc(nom)}, plage ${k + 1} : début">
        <span aria-hidden="true">–</span>
        <input type="time" step="300" data-s="fin" data-j="${i}" data-k="${k}" value="${esc(p.fin)}" aria-label="${esc(nom)}, plage ${k + 1} : fin">
        ${k === 1 ? `<button type="button" class="bouton-retirer-plage" data-v="plage-suppr" data-j="${i}" aria-label="Retirer la 2e plage (${esc(nom)})">${icon('fermer', 14)}</button>` : ''}
      </span>`).join('')}
      ${j.plages.length < 2 ? `<button type="button" class="lien-changer" data-v="plage-ajout" data-j="${i}">+ Ajouter une 2e plage</button>` : ''}</span>` : '';
    return `<li class="jour-planning">
      <span class="nom-jour">${esc(nom)}</span>
      <span class="ligne-pilules">
        <button type="button" class="pilule pilule-zoom" data-v="travaille" data-j="${i}" data-t="1" aria-pressed="${j.travaille}">Travaille</button>
        <button type="button" class="pilule pilule-zoom" data-v="travaille" data-j="${i}" data-t="0" aria-pressed="${!j.travaille}">Repos</button>
      </span>
      ${plages}
    </li>`;
  }

  function blocPlanning() {
    const S = memoire.semaine;
    const lundis = lundisPossibles();
    if (!S.lundi || !lundis.includes(S.lundi)) S.lundi = lundis[0];
    const idx = etat.idxH;
    const notes = [];
    for (let i = 0; i < 7; i++) {
      const d = dateDe(S.lundi, i);
      if (H.estFerie(d)) notes.push(`${JOURS[i].toLowerCase()} férié`);
    }
    if (idx && [0, 4].some((i) => H.estVacances(dateDe(S.lundi, i), idx))) notes.push('vacances scolaires (horaires de vacances)');
    const lignes = S.memes ? [[0, 'Lundi → vendredi'], [5, 'Samedi'], [6, 'Dimanche']] : JOURS.map((n, i) => [i, n]);
    const deuxPlages = joursEffectifs().some((j) => j.travaille && j.plages.length === 2);
    const err = erreursPlanning();
    return `<div class="rubrique rubrique-semaine"><strong>Horaires de travail</strong>
      <label class="champ-semaine">Semaine du <select data-s="lundi">${lundis.map((l) => `<option value="${l}"${l === S.lundi ? ' selected' : ''}>${esc(H.dateLongue(l))}</option>`).join('')}</select></label>
      ${notes.length ? `<p class="petite-note">Cette semaine : ${esc(notes.join(' · '))}.</p>` : ''}
      <label class="case-epuree"><input type="checkbox" data-s="memes"${S.memes ? ' checked' : ''}>Mêmes horaires du lundi au vendredi</label>
      <ul class="planning-semaine">${lignes.map(([i, nom]) => ligneJourPlanning(i, nom)).join('')}</ul>
      ${deuxPlages ? `<label class="case-epuree"><input type="checkbox" data-s="rentre"${S.rentre ? ' checked' : ''}>Rentre chez elle pendant la coupure</label>
        <p class="petite-note">Sinon, elle reste sur place : un aller le matin, un retour le soir.</p>` : ''}
      <ul class="erreurs-planning" aria-live="polite">${err.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>
    </div>`;
  }

  function htmlOngletSemaine() {
    return `${blocPlanning()}
      ${blocMoyens()}
      ${blocReglages()}
      <button type="button" class="bouton bouton-verifier-trajet" data-v="verifier-semaine">Vérifier la semaine</button>
      <div class="resultat-verif resultat-semaine" aria-live="polite">${htmlResultatSemaine()}</div>`;
  }

  const FAMILLE_COURTE = { tc: 'Transports en commun', hybride: 'Hybride', directs: 'Sans transport en commun' };
  function libelleLigne(l) {
    if (l.famille === 'tc') return 'Transports en commun (à pied jusqu\'aux arrêts)';
    if (l.famille === 'hybride') return libelleProfil(l.profil);
    return MOYENS[l.moyen].libelle;
  }

  function htmlTableauSemaine(res) {
    const S = memoire.semaine;
    const tete = res.jours.map((j, i) => {
      const n = Number(j.date.slice(8));
      const ferie = H.estFerie(j.date);
      return `<th scope="col" title="${esc(H.dateLongue(j.date))}${ferie ? ' (férié)' : ''}"><abbr title="${JOURS[i]}">${JOURS_COURTS[i]}</abbr><small>${n}${ferie ? '*' : ''}</small></th>`;
    }).join('');
    // Le nom de chaque solution sur sa propre ligne, ses 7 points dessous (le panneau est étroit).
    const corps = res.lignes.map((l) => `<tr class="ligne-${l.famille} titre-solution">
      <th colspan="7" scope="colgroup"><span class="nom-solution"><span class="barre-famille" title="${FAMILLE_COURTE[l.famille]}"></span>${esc(libelleLigne(l))}</span></th></tr>
    <tr class="ligne-${l.famille} points-solution">
      ${l.jours.map((v, j) => {
        if (v === null) return '<td class="repos"><span aria-label="Repos">–</span></td>';
        const actif = S.ouvert && S.ouvert.cle === l.cle && S.ouvert.j === j;
        return `<td><button type="button" class="case-jour" data-v="jour-semaine" data-cle="${esc(l.cle)}" data-j="${j}" aria-pressed="${Boolean(actif)}" aria-label="${esc(libelleLigne(l))}, ${JOURS[j]} : ${VERDICTS[v]}">${pointVerdict(v)}</button></td>`;
      }).join('')}
    </tr>`).join('');
    return `<div class="defile-tableau"><table class="tableau-semaine">
      <thead><tr>${tete}</tr></thead>
      <tbody>${corps}</tbody>
    </table></div>`;
  }

  // Détail d'une case : chaque trajet du jour avec la solution retenue.
  function htmlDetailJour(res) {
    const S = memoire.semaine;
    if (!S.ouvert) return '';
    const l = res.lignes.find((x) => x.cle === S.ouvert.cle);
    const jour = res.jours[S.ouvert.j];
    if (!l || !jour || jour.repos) return '';
    const items = jour.trajets.map((t, k) => {
      const x = t.parLigne[l.cle];
      const titre = t.sens === 'aller' ? `Aller : arriver au travail à ${heureTexte(t.heure)}` : `Retour : quitter le travail à ${heureTexte(t.heure)}`;
      let corps = '';
      if (x.s) {
        const s = x.s;
        corps = `<span class="trajet-jour-heures">Départ <b>${heureTexte(s.depart, Math.floor)}</b> → arrivée <b>${heureTexte(s.arrivee, Math.ceil)}</b> · ${duree(s.arrivee - s.depart)} ${iconesSolution(s)}</span>
          ${s.contraintes.length ? `<ul class="contraintes">${s.contraintes.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>` : ''}`;
      } else if (x.d) {
        corps = `<span class="trajet-jour-heures">Départ <b>${heureTexte(x.d.depart, Math.floor)}</b> → arrivée <b>${heureTexte(x.d.arrivee, Math.ceil)}</b> · ${duree(x.d.min)} · environ ${km(x.d.km)} (estimation)</span>`;
      }
      const raisons = x.raisons?.length ? `<ul class="raisons">${x.raisons.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>` : '';
      const ouvrir = x.s || x.d
        ? `<button type="button" class="bouton bouton-secondaire bouton-petit" data-v="ouvrir-trajet" data-k="${k}">Voir le détail et la carte</button>` : '';
      return `<li class="trajet-jour">${pointVerdict(x.v)}<span class="trajet-jour-texte"><b>${esc(titre)}</b>${corps}${raisons}${ouvrir}</span></li>`;
    }).join('');
    return `<div class="detail-jour famille-${l.famille}">
      <div class="detail-jour-haut"><strong>${esc(H.dateLongue(jour.date))} · ${esc(libelleLigne(l))}</strong>
        <button type="button" class="bouton-fermer" data-v="fermer-jour" aria-label="Fermer le détail du jour">${icon('fermer', 14)}</button></div>
      <ol class="trajets-jour">${items}</ol>
      ${l.famille === 'hybride' ? '<p class="petite-note">Le détail s\'ouvre dans « Un trajet », qui peut y proposer un autre arrêt au retour ; ici, le retour part toujours de l\'arrêt où le véhicule a été laissé le matin.</p>' : ''}
    </div>`;
  }
  
  // Coûts : un tableau (cartes sur téléphone), le détail des calculs, les hypothèses modifiables.
  function htmlCouts(res) {
    const h = memoire.hyp;
    const lignes = res.lignes.map((l) => ({ l, u: usageSemaine(res, l.cle) })).map((x) => ({ ...x, c: coutSolution(x.u, x.l, h) }));
    const pct = (x) => `${(Math.round(x * 1000) / 10).toLocaleString('fr-FR')} %`;
    const rangs = lignes.map(({ l, u, c }) => {
      const nom = `<th scope="row"><span class="nom-solution"><span class="barre-famille"></span>${esc(libelleLigne(l))}</span></th>`;
      if (c.rien) return `<tr class="ligne-${l.famille}">${nom}<td colspan="5" data-label="Coût">Pas faisable cette semaine.</td></tr>`;
      const gratuit = !c.postes.length && !c.manque.length;
      const incomplet = c.manque.length > 0;
      const titres = gratuit ? 'Aucun frais de transport' : c.postes.map((p) => `${esc(p.nom)} : ${esc(p.titre.charAt(0).toLowerCase() + p.titre.slice(1))}`).join('<br>') + (incomplet ? `${c.postes.length ? '<br>' : ''}<em>Prix du train à saisir</em>` : '');
      const jours = l.jours.filter((v) => v !== null);
      const aucunJour = jours.every((v) => v === 'rouge');
      const partiel = u.joursPasFaisables ? `<small class="alerte-cout">${aucunJour ? 'Aucun jour entièrement faisable' : 'Pas faisable tous les jours'} : trajets faisables seulement</small>` : '';
      const plus = incomplet ? ' + train' : '';
      return `<tr class="ligne-${l.famille}">${nom}
        <td data-label="Par semaine"><span>${euros(c.semaine)}${plus}</span></td>
        <td data-label="Par mois"><span>${euros(c.mois)}${plus}${partiel}</span></td>
        <td data-label="Titre retenu"><span>${titres}</span></td>
        <td data-label="Après l'employeur"><span>${euros(c.reste)}${plus} par mois${c.employeur > 0 ? `<small>employeur : ${euros(c.employeur)}</small>` : ''}</span></td>
        <td data-label="Part du salaire"><span>${h.salaire > 0 ? `${pct(c.reste / h.salaire)}${plus ? ' (sans le train)' : ''}` : '—'}</span></td>
      </tr>`;
    }).join('');
    const details = lignes.filter(({ c }) => !c.rien && (c.postes.length || c.manque.length || c.notes.length)).map(({ l, c }) => `<li><strong>${esc(libelleLigne(l))}</strong><ul>
      ${c.postes.map((p) => `<li>${esc(p.libelle)} : ${esc(p.titre)} = ${euros(p.mois)} par mois${p.employeur > 0 ? ` (dont ${euros(p.employeur)} pour l'employeur)` : ''}</li>`).join('')}
      ${c.manque.map((m) => `<li>${esc(m)}</li>`).join('')}
      ${c.notes.map((m) => `<li>${esc(m)}</li>`).join('')}</ul></li>`).join('');
    return `<div class="defile-tableau"><table class="tableau-couts">
        <thead><tr><th scope="col">Solution</th><th scope="col">Par semaine</th><th scope="col">Par mois</th><th scope="col">Titre retenu</th><th scope="col">Après l'employeur</th><th scope="col">Part du salaire</th></tr></thead>
        <tbody>${rangs}</tbody></table></div>
      ${details ? `<details class="note-horaires"><summary>Détail des calculs</summary><ul class="detail-couts">${details}</ul></details>` : ''}`;
  }

  function htmlHypotheses(res) {
    const h = memoire.hyp;
    const moyens = res.moyens;
    const champ = (cle, lib, val, { suffixe = '€', pas = '0.01', aide = '' } = {}) => `<label class="champ-hyp"><span>${lib}${aide ? `<small>${aide}</small>` : ''}</span>
      <span class="champ-unite"><input type="number" inputmode="decimal" min="0" step="${pas}" data-h="${cle}" value="${val ?? ''}"><span>${suffixe}</span></span></label>`;
    const train = res.lignes.some((l) => usageSemaine(res, l.cle).parReseau.train);
    const vehicules = ['voiture', 'scooter125', 'scooter50'].filter((m) => moyens.has(m));
    return `<details class="reglages-verif hypotheses-couts"${memoire.hypOuvert ? ' open' : ''}><summary>Hypothèses de calcul</summary>
      <label class="case-epuree"><input type="checkbox" data-h="jeune"${h.jeune ? ' checked' : ''}>Moins de 26 ans (tarifs jeunes)</label>
      ${champ('salaire', 'Salaire net par mois (facultatif)', h.salaire, { pas: '1' })}
      ${train ? `${champ('trainAller', 'Train : prix d\'un aller', h.trainAller, { aide: 'Simulateur : ter.sncf.com/occitanie' })}
        ${champ('trainAbo', 'Train : abonnement mensuel (si connu)', h.trainAbo)}` : ''}
      ${vehicules.length ? `${champ('prixLitre', 'Prix du litre de carburant', h.prixLitre, { aide: 'Environ 2 € dans l\'Aude fin novembre 2026 ; à jour sur prix-carburants.gouv.fr' })}
        ${vehicules.map((m) => champ(`conso.${m}`, `Consommation : ${MOYENS[m].libelle.toLowerCase()}`, h.conso[m], { suffixe: 'L/100 km', pas: '0.1' })).join('')}
        <label class="case-epuree"><input type="checkbox" data-h="complet"${h.complet ? ' checked' : ''}>Coût complet (barème kilométrique : carburant, assurance, entretien, usure)</label>
        ${h.complet && moyens.has('voiture') ? `<label class="champ-hyp"><span>Puissance de la voiture</span><select data-h="cv">${[3, 4, 5, 6, 7].map((v) => `<option value="${v}"${h.cv === v ? ' selected' : ''}>${v === 3 ? '3 CV et moins' : v === 7 ? '7 CV et plus' : `${v} CV`}</option>`).join('')}</select></label>` : ''}
        ${champ('stationnement', 'Stationnement, s\'il est payant (facultatif)', h.stationnement, { suffixe: '€ / mois', aide: 'Voiture ou scooter garé près du travail' })}` : ''}
      <p class="petite-note">Mois = ${String(Math.round(SEMAINES_PAR_MOIS * 100) / 100).replace('.', ',')} semaines (52 ÷ 12), jours fériés non retirés. Un titre par réseau et par trajet, correspondances comprises (car liO : correspondance gratuite dans les 2 heures ; Citibus : à vérifier). Titre retenu : le moins cher pour la personne, sans engagement d'un an, une fois déduits les ${Math.round(PART_EMPLOYEUR * 100)} % de l'employeur sur les abonnements (les tickets ne sont pas remboursés). Distances estimées : vol d'oiseau × 1,3. Barème kilométrique 2026 (service-public.fr, 9 avril 2026). Tarifs : ${esc(Object.values(TARIFS).map((t) => t.source).join(' ; '))}.</p>
    </details>`;
  }

  function htmlAides() {
    const aides = [
      ['Employeur', 'Prise en charge obligatoire de 50 % des abonnements de transport public pour le trajet domicile-travail ; les tickets à l\'unité ne sont pas remboursés.', 'service-public.fr, fiche F37900'],
      ['SolidariO\' (train liO)', 'Pour les bénéficiaires d\'une protection internationale pendant 2 ans après l\'ouverture des droits (et d\'autres publics : demandeurs d\'emploi, RSA…) : 20 trajets gratuits valables 6 mois, puis 75 % de réduction. Demande en ligne, par courrier ou en point d\'accueil.', 'ter.sncf.com/occitanie, carte solidaire'],
      ['CitiMobil (Citibus, Grand Narbonne)', 'Gratuit sous conditions pour des demandeurs d\'emploi et allocataires du RSA ; coupons à retirer du 5 au 15 du mois.', 'citibus.fr, titres et tarifs'],
      ['Pass Solidarité (RTCA, Carcassonne Agglo)', 'Gratuit, hors frais de dossier ; conditions à vérifier auprès de l\'agence de la mobilité.', 'carcassonne-agglo.fr'],
      ['Formule +=0 (12 à 26 ans, appli FAIRTIQ)', 'Trains et cars liO : gratuit à partir de 11 trajets dans le mois.', 'ter.sncf.com/occitanie'],
      ['France Travail, aide à la mobilité', 'Pour une reprise d\'emploi : frais de déplacement pris en charge 1 mois au plus, sur justificatifs ; conditions de distance à vérifier.', 'service-public.fr, fiche F1640'],
      ['Plateforme mobilité du Département de l\'Aude', 'Existence et contacts à vérifier.', '']
    ];
    return `<aside class="aides-trajet"><strong>Aides possibles (à vérifier avec la personne)</strong>
      <p class="petite-note">L'outil ne calcule pas les droits : il signale les pistes.</p>
      <ul>${aides.map(([t, d, s]) => `<li><b>${esc(t)}</b> : ${esc(d)}${s ? ` <small>Source : ${esc(s)}.</small>` : ''}</li>`).join('')}</ul>
    </aside>`;
  }

  function htmlResultatSemaine() {
    if (etat.erreurSemaine) return `<p class="message-erreur" role="alert">${esc(etat.erreurSemaine)}</p>`;
    if (etat.calculSemaine) {
      const { fait, total } = etat.calculSemaine;
      return `<p class="chargement">Calcul de la semaine… ${total ? `jour ${Math.min(fait + 1, total)} sur ${total}` : ''}</p>`;
    }
    const res = memoire.semaine.resultat;
    if (!res) return '';
    const hors = [...new Set(res.jours.flatMap((j) => j.hors))];
    return `<p class="rappel-verif">${esc(`Semaine du ${H.dateLongue(res.lundi)} · ${res.travail}`)}</p>
      ${res.rentre ? '<p class="petite-note">Elle rentre chez elle pendant la coupure : 4 trajets ces jours-là.</p>' : ''}
      ${hors.length ? `<ul class="contraintes">${hors.map((h) => `<li>${esc(h)}</li>`).join('')}</ul>` : ''}
      ${res.accesRelache ? `<p class="message-autre-heure">Aucune combinaison hybride avec ${res.accesMax} min au plus pour rejoindre un arrêt : calculé avec ${res.accesRelache} min.</p>` : ''}
      ${res.lignes.length ? htmlTableauSemaine(res) : '<p class="petite-note">Aucun moyen coché.</p>'}
      ${htmlDetailJour(res)}
      <p class="legende-verdicts">${['vert', 'orange', 'rouge'].map((v) => `<span>${pointVerdict(v)}${VERDICTS[v]}</span>`).join('')}<span>– Repos</span></p>
      <p class="petite-note">Le point d'un jour = le pire de ses trajets (aller, retour). Touchez un point pour voir le détail.</p>
      <section class="couts-semaine"><h3>Combien ça coûte&nbsp;?</h3>
        <div class="zone-couts">${htmlCouts(res)}</div>
        ${htmlHypotheses(res)}
      </section>
      ${htmlAides()}
      <details class="note-horaires"><summary>Horaires prévus, à confirmer</summary>${esc(H.AVERTISSEMENT)} Rien n'est enregistré.</details>`;
  }

  async function calculerLaSemaine() {
    if (!memoire.maison || !memoire.travail) { etat.erreurSemaine = 'Choisissez le départ et le lieu de travail.'; return maj(); }
    const err = erreursPlanning();
    if (err.length) { etat.erreurSemaine = 'Horaires à corriger : voir sous le planning.'; return maj(); }
    const jeton = ++etat.jetonSemaine;
    etat.erreurSemaine = ''; etat.calculSemaine = { fait: 0, total: 0 };
    memoire.semaine.ouvert = null;
    maj();
    try {
      const maison = memoire.maison.point; const travail = memoire.travail.point;
      const moyens = new Set(memoire.moyens);
      const reglages = { marge: memoire.marge, marcheMax: memoire.marcheMax, corrBus: memoire.corrBus, corrTrain: memoire.corrTrain, accesMax: memoire.accesMax };
      const options = { veloPliant: memoire.veloPliant, trottinettePliable: memoire.trottinettePliable };
      let arrets = null;
      const res = await calculerSemaine({
        jours: joursEffectifs(), rentre: memoire.semaine.rentre,
        reseau: async (date) => { const r = await preparerReseau(date, maison, travail); arrets = r.R.arrets; return r; },
        contexte: (date) => { const js = jourSemaine(date); return { date, ferie: H.estFerie(date), weekend: js >= 5 }; },
        base: { maison, travail, reglages, moyens, options },
        progres: (fait, total) => {
          if (jeton !== etat.jetonSemaine || detruit) return;
          etat.calculSemaine = { fait, total };
          const zone = panneau.querySelector('.resultat-semaine');
          if (zone) zone.innerHTML = htmlResultatSemaine();
        },
        pause: () => new Promise((r) => setTimeout(r, 0))
      });
      if (detruit || jeton !== etat.jetonSemaine) return;
      memoire.semaine.resultat = { ...res, lundi: memoire.semaine.lundi, travail: memoire.travail.lieu, moyens, arrets, accesMax: reglages.accesMax };
      etat.calculSemaine = null;
      maj();
      panneau.querySelector('.resultat-semaine')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    } catch (e) {
      if (detruit || jeton !== etat.jetonSemaine) return;
      etat.calculSemaine = null;
      etat.erreurSemaine = `Vérification impossible : ${e.message}`;
      maj();
    }
  }

  // Horaires modifiés : le résultat ne correspond plus ; seules les erreurs et la zone de résultat changent
  // (pas de réaffichage complet pour ne pas perdre la saisie en cours).
  function apresHoraire() {
    memoire.semaine.resultat = null; memoire.semaine.ouvert = null; etat.erreurSemaine = '';
    const err = panneau.querySelector('.erreurs-planning');
    if (err) err.innerHTML = erreursPlanning().map((e) => `<li>${esc(e)}</li>`).join('');
    const zone = panneau.querySelector('.resultat-semaine');
    if (zone) zone.innerHTML = htmlResultatSemaine();
  }

  // ------------------------------------------------------------ Carte

  // Tracé qui suit les lignes et les routes ; les communes traversées sont calculées à la fin (affichées dans le détail).
  function montrerSurCarte(cle) {
    const res = memoire.resultat;
    const c = obtenirCarte();
    if (cle === null || !res) { memoire.surCarte = null; c.effacerItineraire?.(); return; }
    const [famille, n] = cle.split(':');
    const s = res.sortie[famille]?.[Number(n)];
    if (!s) return;
    memoire.surCarte = cle;
    const { R } = res;
    const debut = res.sens === 'aller' ? res.maisonPt : res.travailPt;
    const fin = res.sens === 'aller' ? res.travailPt : res.maisonPt;
    const ll = (p) => [p.lat, p.lng];
    const pt = (id) => [R.arrets[id].lat, R.arrets[id].lng];
    // Segments : { coords, couleur, pointille, route: { de, vers, moyen } (à demander à l'IGN) }
    const segments = []; const points = [];
    if (famille === 'directs') {
      segments.push({ coords: [ll(debut), ll(fin)], couleur: '#1E2420', pointille: true, route: { de: debut, vers: fin, moyen: s.moyen } });
    } else {
      const lignes = s.etapes.filter((e) => e.type === 'ligne');
      lignes.forEach((e, i) => {
        const r = e.ride; const co = r.co;
        const arrets = [];
        for (let k = r.n1; k <= r.n2; k += 2) { const ia = co.p[k] >= 0 ? co.p[k] : -co.p[k] - 1; const id = co.a[ia]; if (R.arrets[id]) arrets.push(pt(id)); }
        if (!arrets.length) return;
        const morceau = estTrain(co.cat) ? null : morceauTrace(R.metas[co.lid]?.traces, arrets[0], arrets[arrets.length - 1]);
        // Avant la ligne : accès depuis le départ, ou correspondance à pied depuis la ligne précédente.
        if (i === 0) {
          const j = s.etapes.find((x) => x.type === 'jambe' && !x.correspondance);
          segments.push({ coords: [ll(debut), arrets[0]], couleur: '#1E2420', pointille: true, route: { de: debut, vers: { lat: arrets[0][0], lng: arrets[0][1] }, moyen: j?.moyen || 'pied' } });
        } else {
          const prec = segments[segments.length - 1].coords;
          segments.push({ coords: [prec[prec.length - 1], arrets[0]], couleur: '#1E2420', pointille: true });
        }
        segments.push({ coords: morceau || arrets, couleur: R.metas[co.lid]?.col || '#1E2420' });
        points.push({ lat: arrets[0][0], lng: arrets[0][1], libelle: `${heureTexte(r.tDepart)} ${e.de}` });
        points.push({ lat: arrets[arrets.length - 1][0], lng: arrets[arrets.length - 1][1], libelle: `${heureTexte(r.tArrivee)} ${e.vers}` });
      });
      const derniere = [...s.etapes].reverse().find((x) => x.type === 'jambe' && !x.correspondance);
      const prec = segments[segments.length - 1].coords;
      const depuis = prec[prec.length - 1];
      segments.push({ coords: [depuis, ll(fin)], couleur: '#1E2420', pointille: true, route: { de: { lat: depuis[0], lng: depuis[1] }, vers: fin, moyen: derniere?.moyen || 'pied' } });
    }
    points.push({ lat: res.maisonPt.lat, lng: res.maisonPt.lng, libelle: 'Domicile', grand: true });
    points.push({ lat: res.travailPt.lat, lng: res.travailPt.lng, libelle: 'Travail', grand: true });
    const dessiner = () => c.afficherItineraire({ traits: segments.map(({ coords, couleur, pointille }) => ({ coords, couleur, pointille })), points });
    dessiner();
    // Routes de l'IGN, puis communes traversées.
    const aRouter = segments.filter((x) => x.route);
    Promise.all(aRouter.map((x) => routeIGN(x.route.de, x.route.vers, x.route.moyen).then((r) => {
      if (r) { x.coords = r.coords; x.ign = r; }
    }))).then(() => {
      if (memoire.surCarte !== cle || memoire.resultat !== res) return;
      dessiner();
      memoire.communes = { cle, liste: communesTraversees(segments.map((x) => x.coords)), ign: aRouter.every((x) => x.ign) };
      maj();
    });
  }

  // ------------------------------------------------------------ Calcul

  async function calculer() {
    if (!memoire.maison || !memoire.travail) { etat.erreur = 'Choisissez le départ et le lieu de travail.'; return maj(); }
    const jeton = ++etat.jeton;
    etat.calcul = true; etat.erreur = '';
    memoire.surCarte = null; obtenirCarte().effacerItineraire?.();
    maj();
    try {
      const sens = memoire.sens; const date = memoire.date;
      const heure = minutes(sens === 'aller' ? memoire.heureAller : memoire.heureRetour);
      const maison = memoire.maison.point; const travail = memoire.travail.point;
      const { R, hors } = await preparerReseau(date, maison, travail);
      if (detruit || jeton !== etat.jeton) return;
      const jourSemaine = new Date(`${date}T12:00:00Z`).getUTCDay();
      const contexte = { date, ferie: H.estFerie(date), weekend: jourSemaine === 0 || jourSemaine === 6 };
      const moyens = new Set(memoire.moyens);
      const reglages = { marge: memoire.marge, marcheMax: memoire.marcheMax, corrBus: memoire.corrBus, corrTrain: memoire.corrTrain, accesMax: memoire.accesMax };
      const options = { veloPliant: memoire.veloPliant, trottinettePliable: memoire.trottinettePliable };
      const params = { maison, travail, sens, heure, reglages, moyens, options, contexte };
      const sortie = verifier(R, params);
      let relache = null;
      if (moyens.has('tc') && !sortie.tc.length && reglages.marcheMax < 2000) {
        relache = verifier(R, { ...params, moyens: new Set(['pied', 'tc']), reglages: { ...reglages, marcheMax: 2000 }, max: 1 }).tc[0] || null;
      }
      // Hybride vide : nouvel essai avec 45 min pour rejoindre un arrêt (territoire rural : voiture jusqu'à une gare).
      let relacheHybride = null;
      if (sortie.hybrideTeste && !sortie.hybride.length && reglages.accesMax < 45) {
        relacheHybride = verifier(R, { ...params, reglages: { ...reglages, accesMax: 45 } }).hybride[0] || null;
      }
      // Rien ce jour-là à cette heure : quelle est la première heure possible (aller) ou la dernière (retour) ?
      // Essais toutes les 30 min, jusqu'à 5 heures d'écart.
      const autreHeure = {};
      const vides = ['tc', 'hybride'].filter((f) => moyens.has('tc') && (f === 'tc' || sortie.hybrideTeste) && !sortie[f].length && !(f === 'hybride' && relacheHybride));
      for (let ecart = 30; vides.length && ecart <= 300; ecart += 30) {
        const h = sens === 'aller' ? heure + ecart : heure - ecart;
        if (h < 0 || h > 1439) break;
        const essai = verifier(R, { ...params, heure: h });
        for (const f of [...vides]) {
          if (essai[f].length) { autreHeure[f] = { heure: h, s: essai[f][0] }; vides.splice(vides.indexOf(f), 1); }
        }
      }
      memoire.resultat = { R, sortie, relache, relacheHybride, autreHeure, hors, sens, heure, date, marge: memoire.marge, moyens, maisonPt: maison, travailPt: travail, travail: memoire.travail.lieu };
      // Rien n'est ouvert d'office : les trois pastilles résument, un clic ouvre la liste.
      memoire.famille = null; memoire.detail = null;
      etat.calcul = false;
      maj();
      panneau.querySelector('.resultat-verif')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    } catch (e) {
      if (detruit || jeton !== etat.jeton) return;
      etat.calcul = false;
      etat.erreur = `Vérification impossible : ${e.message}`;
      maj();
    }
  }

  // ------------------------------------------------------------ Affichage et événements

  function maj() {
    bouton.setAttribute('aria-pressed', String(etat.ouvert));
    zoneCarte.classList.toggle('verifier-ouvert', etat.ouvert && !etat.choixPoint);
    zoneCarte.classList.toggle('carte-epuree', etat.ouvert && memoire.epure);
    cadre.classList.toggle('choix-point', Boolean(etat.choixPoint));
    panneau.hidden = !etat.ouvert || Boolean(etat.choixPoint);
    if (panneau.hidden) return;
    // Garder ce qui est tapé dans les champs pendant la mise à jour.
    const garde = [...panneau.querySelectorAll('input[data-commune], input[data-adresse]')].map((x) => [x.dataset.commune ? `c-${x.dataset.commune}` : `a-${x.dataset.adresse}`, x.value]);
    const defilement = panneau.scrollTop;
    panneau.innerHTML = htmlFormulaire();
    for (const [cle, v] of garde) {
      const [t, cote] = cle.split('-');
      const champ = panneau.querySelector(t === 'c' ? `input[data-commune="${cote}"]` : `input[data-adresse="${cote}"]`);
      if (champ) champ.value = v;
    }
    panneau.scrollTop = defilement;
  }

  // Les réglages changent : l'ancien résultat ne correspond plus.
  function invalider() {
    if (memoire.resultat) { memoire.resultat = null; memoire.surCarte = null; obtenirCarte().effacerItineraire?.(); }
    memoire.semaine.resultat = null; memoire.semaine.ouvert = null;
  }

  function choisirLieu(cote, point, lieu) {
    memoire[cote] = { point: { lat: Math.round(point.lat * 1e5) / 1e5, lng: Math.round(point.lng * 1e5) / 1e5 }, lieu };
    etat.adresses[cote] = null;
    if (etat.edition === cote) etat.edition = null;
    invalider();
    maj();
  }

  const surClicCarte = (e) => {
    if (!etat.choixPoint || bouton.contains(e.target) || e.target.closest('.boutons-carte, .legende-carte')) return;
    e.stopPropagation(); e.preventDefault();
    const p = obtenirCarte().pointDepuisEvenement(e);
    const cote = etat.choixPoint;
    etat.choixPoint = null;
    choisirLieu(cote, p, `Point choisi sur la carte (${p.lat.toFixed(3).replace('.', ',')} ; ${p.lng.toFixed(3).replace('.', ',')})`);
  };
  cadre.addEventListener('click', surClicCarte, true);

  function ouvrir() {
    if (etat.ouvert) return;
    etat.ouvert = true;
    surOuverture();
    maj();
  }
  const surBouton = () => {
    if (etat.choixPoint) { etat.choixPoint = null; return maj(); }
    if (etat.ouvert) { etat.ouvert = false; return maj(); }
    ouvrir();
  };
  bouton.addEventListener('click', surBouton);

  const surClic = (e) => {
    const a = e.target.closest('[data-v]');
    if (!a) return;
    const v = a.dataset.v; const cote = a.dataset.cote;
    if (v === 'fermer') { etat.ouvert = false; return maj(); }
    if (v === 'changer') { etat.edition = cote; return maj(); }
    if (v === 'point') { etat.choixPoint = cote; return maj(); }
    if (v === 'adresse') { const ad = etat.adresses[cote][Number(a.dataset.i)]; return choisirLieu(cote, ad, ad.libelle); }
    if (v === 'jour') {
      const j = a.dataset.jour;
      if (j === 'aujourdhui') { memoire.date = H.aujourdhui(); memoire.autreJour = false; }
      else if (j === 'demain') { memoire.date = H.ajouterJours(H.aujourdhui(), 1); memoire.autreJour = false; }
      else memoire.autreJour = true;
      invalider(); return maj();
    }
    if (v === 'sens') { memoire.sens = a.dataset.sens; invalider(); return maj(); }
    if (v === 'verifier') return calculer();
    // La semaine
    if (v === 'onglet') { memoire.onglet = a.dataset.onglet; return maj(); }
    if (v === 'travaille') {
      memoire.semaine.jours[Number(a.dataset.j)].travaille = a.dataset.t === '1';
      invalider(); return maj();
    }
    if (v === 'plage-ajout') {
      const j = memoire.semaine.jours[Number(a.dataset.j)];
      // Par défaut : la journée est coupée de 12 h à 13 h 30.
      const fin = j.plages[0].fin;
      j.plages = [{ debut: j.plages[0].debut, fin: '12:00' }, { debut: '13:30', fin }];
      invalider(); return maj();
    }
    if (v === 'plage-suppr') {
      const j = memoire.semaine.jours[Number(a.dataset.j)];
      j.plages = [{ debut: j.plages[0].debut, fin: j.plages[1].fin }];
      invalider(); return maj();
    }
    if (v === 'verifier-semaine') return calculerLaSemaine();
    if (v === 'jour-semaine') {
      const o = { cle: a.dataset.cle, j: Number(a.dataset.j) };
      const S = memoire.semaine;
      S.ouvert = S.ouvert && S.ouvert.cle === o.cle && S.ouvert.j === o.j ? null : o;
      maj();
      return panneau.querySelector('.detail-jour')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
    if (v === 'fermer-jour') { memoire.semaine.ouvert = null; return maj(); }
    if (v === 'ouvrir-trajet') {
      // Le trajet choisi s'ouvre dans « Un trajet » (détail complet, carte, communes traversées).
      const res = memoire.semaine.resultat; const o = memoire.semaine.ouvert;
      const jour = res?.jours[o?.j]; const t = jour?.trajets[Number(a.dataset.k)];
      if (!t) return;
      const l = res.lignes.find((x) => x.cle === o.cle);
      memoire.onglet = 'trajet';
      memoire.date = jour.date; memoire.autreJour = true;
      memoire.sens = t.sens;
      if (t.sens === 'aller') memoire.heureAller = hhmmTexte(t.heure); else memoire.heureRetour = hhmmTexte(t.heure);
      memoire.famille = null; memoire.detail = null;
      calculer().then(() => {
        if (detruit || !memoire.resultat || !l) return;
        memoire.famille = l.famille;
        const f = familles(memoire.resultat)[l.famille] || {};
        memoire.detail = f.lignes?.length === 1 ? 0 : null;
        maj();
      });
      return;
    }
    if (v === 'inverser') { memoire.sens = memoire.sens === 'aller' ? 'retour' : 'aller'; return calculer(); }
    if (v === 'famille') {
      if (a.getAttribute('aria-disabled') === 'true') return;
      memoire.famille = memoire.famille === a.dataset.famille ? null : a.dataset.famille;
      // Une seule solution : le détail s'ouvre directement.
      const f = familles(memoire.resultat)[memoire.famille] || {};
      memoire.detail = f.lignes?.length === 1 ? 0 : null;
      return maj();
    }
    if (v === 'detail') { memoire.detail = Number(a.dataset.i); maj(); return panneau.querySelector('.detail-solution')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
    if (v === 'liste') { memoire.detail = null; return maj(); }
    if (v === 'carte') {
      const cle = a.dataset.cle;
      montrerSurCarte(memoire.surCarte === cle ? null : cle);
      // Téléphone : le panneau descend pour laisser voir l'itinéraire.
      if (memoire.surCarte !== null) feuilleReduite(panneau);
      return maj();
    }
  };
  panneau.addEventListener('click', surClic);

  const surChange = (e) => {
    const t = e.target;
    if (t.dataset.commune) {
      const code = parNom.get(t.value.trim().toLowerCase());
      if (!code) return;
      const centre = centreCommune(code);
      if (centre) { t.value = ''; choisirLieu(t.dataset.commune, centre, `${idxRef.nomCommune.get(code)} (centre de la commune)`); }
      return;
    }
    if (t.matches('[data-epure]')) { memoire.epure = t.checked; return maj(); }
    if (t.dataset.s) {
      const S = memoire.semaine; const cle = t.dataset.s;
      if (cle === 'lundi') { S.lundi = t.value; invalider(); return maj(); }
      if (cle === 'memes') {
        S.memes = t.checked;
        // En décochant, chaque jour de la semaine part des horaires communs.
        if (!t.checked) for (let i = 1; i < 5; i++) S.jours[i] = { travaille: S.jours[0].travaille, plages: S.jours[0].plages.map((p) => ({ ...p })) };
        invalider(); return maj();
      }
      if (cle === 'rentre') { S.rentre = t.checked; invalider(); return maj(); }
      if ((cle === 'debut' || cle === 'fin') && t.value) {
        S.jours[Number(t.dataset.j)].plages[Number(t.dataset.k)][cle] = t.value;
        return apresHoraire();
      }
      return;
    }
    if (t.dataset.h) {
      // Hypothèses de coût : seul le tableau des coûts est recalculé (la saisie en cours est gardée).
      const h = memoire.hyp; const cle = t.dataset.h;
      if (cle === 'jeune' || cle === 'complet') { h[cle] = t.checked; memoire.hypOuvert = true; return maj(); }
      if (cle === 'cv') h.cv = Number(t.value);
      else {
        const x = t.value === '' ? null : Number(String(t.value).replace(',', '.'));
        const val = x === null || !Number.isFinite(x) || x < 0 ? null : x;
        if (cle.startsWith('conso.')) h.conso[cle.slice(6)] = val ?? HYPOTHESES_DEFAUT.conso[cle.slice(6)];
        else if (cle === 'prixLitre') h.prixLitre = val ?? HYPOTHESES_DEFAUT.prixLitre;
        else h[cle] = val;
      }
      const res = memoire.semaine.resultat;
      const zone = panneau.querySelector('.zone-couts');
      if (res && zone) zone.innerHTML = htmlCouts(res);
      return;
    }
    if (t.dataset.moyen) { if (t.checked) memoire.moyens.add(t.dataset.moyen); else memoire.moyens.delete(t.dataset.moyen); invalider(); return maj(); }
    if (t.dataset.option) { memoire[t.dataset.option] = t.checked; invalider(); return maj(); }
    if (t.dataset.reglage) { memoire[t.dataset.reglage] = Number(t.value); memoire.reglagesOuverts = true; invalider(); return maj(); }
    if (t.matches('[data-date]') && t.value) { memoire.date = t.value; invalider(); return maj(); }
    if (t.matches('[data-heure]') && t.value) {
      if (memoire.sens === 'aller') memoire.heureAller = t.value; else memoire.heureRetour = t.value;
      invalider(); return maj();
    }
  };
  panneau.addEventListener('change', surChange);
  const surBascule = (e) => {
    if (e.target.matches('.hypotheses-couts')) memoire.hypOuvert = e.target.open;
    else if (e.target.matches('.reglages-verif')) memoire.reglagesOuverts = e.target.open;
  };
  panneau.addEventListener('toggle', surBascule, true);

  const surEnvoi = async (e) => {
    const cote = e.target.dataset?.formAdresse;
    if (!cote) return;
    e.preventDefault();
    const texte = panneau.querySelector(`input[data-adresse="${cote}"]`).value.trim();
    if (texte.length < 3) return;
    try {
      etat.adresses[cote] = await chercherAdresse(texte);
      etat.erreur = '';
    } catch (err) {
      etat.adresses[cote] = null; etat.erreur = err.message;
    }
    if (!detruit) maj();
  };
  panneau.addEventListener('submit', surEnvoi);

  // Une vérification déjà faite (dans un autre thème) reste affichée, sans le tracé.
  memoire.surCarte = null;
  maj();

  return {
    actif: () => etat.ouvert,
    fermer: () => { if (etat.ouvert || etat.choixPoint) { etat.ouvert = false; etat.choixPoint = null; maj(); } },
    // Depuis la fiche d'une entreprise : lieu de travail rempli, panneau ouvert.
    verifierVers(point, lieu) {
      memoire.travail = { point: { lat: point.lat, lng: point.lng }, lieu };
      memoire.sens = 'aller';
      invalider();
      etat.edition = null;
      if (!etat.ouvert) ouvrir(); else maj();
      if (memoire.maison) calculer();
      else panneau.querySelector('input[data-commune="maison"]')?.focus();
    },
    redessiner: () => { if (memoire.surCarte !== null) montrerSurCarte(memoire.surCarte); },
    detruire() {
      detruit = true;
      cadre.removeEventListener('click', surClicCarte, true);
      bouton.remove();
      panneau.remove();
      zoneCarte.classList.remove('verifier-ouvert', 'carte-epuree');
    }
  };
}

