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
import { MOYENS, reseauDuJour, verifier, distanceKm, DETOUR, ACCES_DEFAUT, LONG_QUOTIDIEN, estTrain } from './moteur-trajet.js';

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
  resultat: null, famille: null, detail: null, surCarte: null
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
  const etat = { ouvert: false, edition: null, choixPoint: null, adresses: { maison: null, travail: null }, calcul: false, erreur: '', idxH: null, jeton: 0 };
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
      <label class="case-epuree"><input type="checkbox" data-epure${memoire.epure ? ' checked' : ''}>Cacher les pastilles de la carte (structures, entreprises, logements)</label>
      ${blocLieu('maison')}
      ${blocLieu('travail')}
      <datalist id="verif-communes">${nomsCommunes.map((c) => `<option value="${esc(c.nom)}">`).join('')}</datalist>
      ${blocJour()}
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
      <div class="resultat-verif" aria-live="polite">${htmlResultat()}</div>`;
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
  // À pied, à vélo, en trottinette : plus d'1 h = long, plus de 2 h = pas réaliste chaque jour ;
  // en voiture ou en scooter : plus d'1 h 30 = long.
  const verdictDirect = (d) => {
    if (['voiture', 'scooter125', 'scooter50'].includes(d.moyen)) return d.min > LONG_QUOTIDIEN * 1.5 ? 'orange' : 'vert';
    return d.min > LONG_QUOTIDIEN * 2 ? 'rouge' : d.min > LONG_QUOTIDIEN ? 'orange' : 'vert';
  };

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
  const surBascule = (e) => { if (e.target.matches('.reglages-verif')) memoire.reglagesOuverts = e.target.open; };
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

