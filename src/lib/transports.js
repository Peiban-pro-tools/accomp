// Couche « Transports » de la carte : gares SNCF, arrêts des cars liO et des bus urbains (Citibus, RTCA),
// aires de covoiturage, et horaires théoriques (départs d'un arrêt, fiche horaire d'une ligne, trains TER et
// Intercités par axe). Données publiques (data/transports/, data/horaires/), chargées au premier clic.
import { icon } from './icons.js';
import { esc, nombre, index } from './outils.js';
import * as H from './horaires.js';

const SITE_TER = 'https://www.ter.sncf.com/occitanie';

let cache = null;
export function chargerTransports() {
  if (!cache) cache = import('../../data/transports/transports-aude.json').then((m) => m.default);
  return cache;
}

// Pour le temps de trajet : ce qui dessert chaque commune (gare, car liO, bus urbain, aire de covoiturage).
let dessertes = null;
export async function dessertesParCommune() {
  if (dessertes) return dessertes;
  const d = await chargerTransports();
  dessertes = new Map();
  const ajouter = (c, t) => { if (!c) return; if (!dessertes.has(c)) dessertes.set(c, new Set()); dessertes.get(c).add(t); };
  for (const g of d.gares) ajouter(g.commune, 'gare');
  for (const a of Object.values(d.arrets)) if (a.r !== 'train') ajouter(a.commune, a.r === 'lio' ? 'car liO' : 'bus urbain');
  for (const c of d.covoiturage) ajouter(c.commune, 'covoiturage');
  return dessertes;
}

// Barre d'outils de la carte (Temps de trajet, Transports), partagée.
export function barreOutils(cadre) {
  let barre = cadre.querySelector('.outils-carte');
  if (!barre) {
    barre = document.createElement('div');
    barre.className = 'outils-carte';
    cadre.appendChild(barre);
  }
  return barre;
}

const COUCHES = [
  ['gare', 'Gares'], ['lio', 'Cars liO'], ['urbain', 'Bus urbains'], ['covoit', 'Aires de covoiturage']
];
const memoire = { types: new Set(COUCHES.map(([k]) => k)), visible: false, date: null, autreJour: false, journee: false };

// options : { cadre, carte: () => carte, ref, surOuverture() }
export function installerTransports({ cadre, carte: obtenirCarte, ref, surOuverture = () => {} }) {
  const idx = index(ref);
  const zoneCarte = cadre.parentElement;
  const bouton = document.createElement('button');
  bouton.type = 'button';
  bouton.className = 'bouton-outil';
  bouton.setAttribute('aria-pressed', 'false');
  bouton.innerHTML = `${icon('bus', 18)}<span>Transports</span>`;
  barreOutils(cadre).appendChild(bouton);

  const panneau = document.createElement('aside');
  panneau.className = 'fiche panneau-transports';
  panneau.setAttribute('aria-live', 'polite');
  panneau.setAttribute('aria-label', 'Transports');
  panneau.hidden = true;
  zoneCarte.appendChild(panneau);

  const etat = { ouvert: false, donnees: null, erreur: '', vue: null }; // vue : { type: 'arret'|'ligne'|'gare'|'aire', id }
  let detruit = false;
  if (!memoire.date) memoire.date = H.aujourdhui();
  // Horaires : calculés à la demande puis gardés ici (clé : vue + date) ; le panneau est redessiné à l'arrivée.
  const horaires = new Map();
  function blocHoraires(cle, calcul) {
    const h = horaires.get(cle);
    if (h !== undefined) return h;
    horaires.set(cle, '<p class="chargement">Chargement des horaires…</p>');
    calcul().then((html) => { horaires.set(cle, html); }).catch((e) => {
      horaires.set(cle, `<p class="message-erreur" role="alert">Horaires indisponibles : ${esc(e.message)}</p>`);
    }).then(() => { if (!detruit && etat.ouvert) { const y = panneau.scrollTop; maj(); panneau.scrollTop = y; } });
    return horaires.get(cle);
  }

  const reseau = (r) => etat.donnees?.reseaux[r] || { nom: r, site: '' };
  const puce = (l) => `<span class="puce-ligne" style="background:${esc(l.col)};color:${esc(l.txt)}">${esc(l.c || '?')}</span>`;
  let idxH = null; // index des horaires (mentions des lignes), chargé avec les transports
  const mentionsLigne = (id) => idxH?.lignes[id]?.m || [];
  const ligneBouton = (id) => {
    const l = etat.donnees.lignes[id];
    const m = mentionsLigne(id).includes('scolaire') ? ' · période scolaire seulement' : '';
    return l ? `<li><button type="button" class="bouton-ligne" data-tc-ligne="${esc(id)}">${puce(l)}<span>${esc(l.n || '')}<small>${esc(reseau(l.r).nom)}${m}</small></span></button></li>` : '';
  };
  const replie = (titre, ids) => `<details class="replie-lignes"><summary>${titre}</summary><ul class="liste-lignes">${ids.map(ligneBouton).join('')}</ul></details>`;
  const triLignes = (ids) => [...ids].sort((x, y) => (etat.donnees.lignes[x].c || '').localeCompare(etat.donnees.lignes[y].c || '', 'fr', { numeric: true }) || x.localeCompare(y));

  // Choix du jour, commun à tous les horaires du panneau : Aujourd'hui, Demain ou un autre jour.
  function choixJour() {
    const d = memoire.date;
    const auj = H.aujourdhui(); const dem = H.ajouterJours(auj, 1);
    const autre = memoire.autreJour || (d !== auj && d !== dem);
    const notes = [];
    if (idxH && H.estVacances(d, idxH)) notes.push('vacances scolaires');
    if (H.estFerie(d)) notes.push('jour férié');
    const fin = idxH ? Object.values(idxH.fin).sort().pop() : '';
    const bouton = (cle, libelle, actif) => `<button type="button" class="choix-jour-bouton" data-tc="${cle}" aria-pressed="${actif}">${libelle}</button>`;
    return `<div class="choix-jour">
        ${bouton('aujourdhui', 'Aujourd\'hui', !autre && d === auj)}${bouton('demain', 'Demain', !autre && d === dem)}${bouton('autre-jour', 'Autre jour', autre)}
        ${autre ? `<input type="date" data-tc-date aria-label="Choisir le jour" value="${esc(d)}"${idxH ? ` min="${esc(idxH.base)}" max="${esc(fin)}"` : ''}>` : ''}
        ${autre || notes.length ? `<span class="jour-long">${autre ? esc(H.dateLongue(d)) : ''}${autre && notes.length ? ' · ' : ''}${esc(notes.join(' · '))}</span>` : ''}
      </div>`;
  }
  const avertissement = () => `<details class="note-horaires"><summary>Horaires prévus, à confirmer</summary>${esc(H.AVERTISSEMENT)}</details>`;

  // Prochains départs (aujourd'hui : à partir de maintenant ; autre jour : les premiers), ou toute la journée.
  const PROCHAINS = 5;
  function minuteDepart() {
    if (memoire.date !== H.aujourdhui()) return -1;
    const n = new Date();
    return n.getHours() * 60 + n.getMinutes();
  }
  const cleHoraires = () => `${memoire.date}|${memoire.journee ? 'j' : `p${Math.floor(minuteDepart() / 5)}`}`;
  function choisir(xs) {
    if (memoire.journee) return { montres: xs, restants: xs.length };
    const apres = xs.filter((x) => x.t >= minuteDepart());
    return { montres: apres.slice(0, PROCHAINS), restants: apres.length };
  }
  const basculeJournee = () => `<button type="button" class="lien-changer" data-tc="journee">${memoire.journee ? 'Prochains départs seulement' : 'Toute la journée'}</button>`;
  const motProchain = () => (memoire.date === H.aujourdhui() ? 'prochains' : 'premiers');

  // Départs d'un arrêt (bus, cars) : par ligne puis par destination, heures en pastilles.
  async function htmlDepartsBus(aid, ids) {
    const idx = await H.chargerIndex();
    const blocs = [];
    let scol = false;
    for (const lid of ids) {
      const l = etat.donnees.lignes[lid];
      const hv = H.horsValidite(idx, l.r, memoire.date);
      if (hv) { blocs.push(`<div class="depart-ligne">${puce(l)} <span class="petite-note">${esc(hv)}</span></div>`); continue; }
      const f = await H.chargerLigne(lid);
      const ds = f ? H.departs(f, idx, aid, memoire.date) : [];
      if (!ds.length) {
        const m = mentionsLigne(lid).filter((x) => x !== 'scolaire-partiel').map((x) => H.MENTIONS[x]);
        blocs.push(`<div class="depart-ligne">${puce(l)} <span class="petite-note">Aucun départ ce jour-là${m.length ? ` (${esc(m.join(' ; ').toLowerCase())})` : ''}.</span></div>`);
        continue;
      }
      const parDest = new Map();
      for (const x of ds) { if (!parDest.has(x.dest)) parDest.set(x.dest, []); parDest.get(x.dest).push(x); }
      const lignesDest = [...parDest].map(([dest, xs]) => {
        const pastille = (x) => { if (x.scolaire) scol = true; return `<span class="heure${x.scolaire ? ' heure-scolaire' : ''}">${H.heure(x.t)}${x.scolaire ? '*' : ''}</span>`; };
        const { montres, restants } = choisir(xs);
        const dernier = `dernier ${H.heure(xs[xs.length - 1].t)}`;
        const info = memoire.journee
          ? (xs.length > 1 ? `${nombre(xs.length)} départs, premier ${H.heure(xs[0].t)}, ${dernier}` : `1 départ, à ${H.heure(xs[0].t)}`)
          : (montres.length ? (restants > montres.length ? dernier : '') : `plus de départ aujourd'hui (${dernier})`);
        return `<div class="vers"><span>Vers <strong>${esc(dest)}</strong>${info ? ` · ${info}` : ''}</span>${montres.length ? `<div class="heures">${montres.map(pastille).join('')}</div>` : ''}</div>`;
      }).join('');
      blocs.push(`<div class="depart-ligne"><div class="titre-depart">${puce(l)} <strong>${esc(l.n || '')}</strong></div>${lignesDest}</div>`);
    }
    return `${blocs.join('')}${basculeJournee()}${scol ? '<p class="petite-note">* Période scolaire seulement : pas de passage pendant les vacances.</p>' : ''}`;
  }

  // Départs d'une gare (trains et cars TER, Intercités) : par axe et par direction, une ligne par train.
  async function htmlDepartsTrain(aid) {
    const idx = await H.chargerIndex();
    const hv = H.horsValidite(idx, 'train', memoire.date);
    if (hv) return `<p class="petite-note">${esc(hv)}</p>`;
    const a = etat.donnees.arrets[aid];
    const blocs = [];
    let total = 0;
    for (const lid of triLignes(a.lignes)) {
      const l = etat.donnees.lignes[lid];
      const f = await H.chargerLigne(lid);
      const ds = f ? H.departs(f, idx, aid, memoire.date) : [];
      for (const sens of [0, 1]) {
        const xs = ds.filter((x) => x.sens === sens);
        if (!xs.length) continue;
        total += xs.length;
        const vers = etat.donnees.arrets[l.sens[sens][l.sens[sens].length - 1]]?.nom || '';
        const { montres } = choisir(xs);
        const lignes = montres.map((x) => `<li><span class="heure">${H.heure(x.t)}</span> <span>${esc(x.dest)}</span>${x.mode ? ` <small class="mode-train">${esc(H.MODES[x.mode])}</small>` : ''}</li>`).join('');
        blocs.push(`<div class="depart-ligne"><strong>Direction ${esc(vers)}</strong>${lignes ? `<ul class="liste-trains">${lignes}</ul>` : `<span class="petite-note">Plus de départ aujourd'hui (dernier ${H.heure(xs[xs.length - 1].t)}).</span>`}</div>`);
      }
    }
    if (!total) return '<p class="petite-note">Aucun train ni car TER ce jour-là.</p>';
    return `${blocs.join('')}${basculeJournee()}<p class="petite-note">Destination finale du train. « Car TER » : car qui remplace ou complète le train. TGV, OUIGO et trains de nuit non affichés.</p>`;
  }

  // Fiche horaire simplifiée d'une ligne pour le jour choisi : arrêts principaux en lignes, courses en colonnes.
  async function htmlFiche(lid) {
    const idx = await H.chargerIndex();
    const l = etat.donnees.lignes[lid];
    const hv = H.horsValidite(idx, l.r, memoire.date);
    if (hv) return `<p class="petite-note">${esc(hv)}</p>`;
    const f = await H.chargerLigne(lid);
    if (!f) return '<p class="petite-note">Pas d\'horaires pour cette ligne.</p>';
    let scol = false;
    const parts = l.sens.map((liste, sens) => {
      const arrets = H.arretsPrincipaux(liste, l.r === 'train' ? 12 : 8);
      const cs = H.fiche(f, idx, sens, arrets, memoire.date);
      const vers = etat.donnees.arrets[liste[liste.length - 1]]?.nom || '?';
      if (!cs.length) return `<details class="sens-ligne"${sens === 0 ? ' open' : ''}><summary>Vers ${esc(vers)} <small>(aucune course ce jour-là)</small></summary></details>`;
      if (cs.some((c) => c.scolaire)) scol = true;
      const tete = cs.map((c) => `<th scope="col">${c.scolaire ? '*' : ''}${c.mode ? esc(['', 'Car', 'IC', 'Car rés.'][c.mode]) : ''}${c.num ? `<small>${c.mode ? '<br>' : ''}${esc(c.num)}</small>` : ''}</th>`).join('');
      const lignes = arrets.map((a, i) => `<tr><th scope="row">${esc(etat.donnees.arrets[a]?.nom || '?')}</th>${cs.map((c) => `<td>${c.heures[i] === null ? '–' : H.heure(c.heures[i])}</td>`).join('')}</tr>`).join('');
      return `<details class="sens-ligne"${sens === 0 ? ' open' : ''}><summary>Vers ${esc(vers)} <small>(${nombre(cs.length)} course${cs.length > 1 ? 's' : ''})</small></summary>
        <div class="tableau-horaires" tabindex="0" role="region" aria-label="Fiche horaire vers ${esc(vers)}"><table><thead><tr><th scope="col"></th>${tete}</tr></thead><tbody>${lignes}</tbody></table></div></details>`;
    }).join('');
    return `${parts}<p class="petite-note">Arrêts principaux seulement ; « – » : la course ne passe pas à cet arrêt.${scol ? ' * Période scolaire seulement.' : ''}${l.r === 'train' ? ' En tête de colonne : numéro du train ; IC : Intercités ; Car : car TER ; Car rés. : car sur réservation.' : ''}</p>`;
  }
  const lienSite = (r) => (reseau(r).site ? `<a href="${esc(reseau(r).site)}" target="_blank" rel="noopener">Horaires sur le site ${esc(reseau(r).nom)}</a>` : '');
  // Lignes qui s'arrêtent à moins de 400 m d'un point (pour une gare ou une aire de covoiturage).
  function lignesProches(lat, lng) {
    const ids = new Set();
    for (const a of Object.values(etat.donnees.arrets)) {
      if (a.r === 'train') continue;
      const dx = (a.lng - lng) * 81000; const dy = (a.lat - lat) * 111000;
      if (dx * dx + dy * dy < 400 * 400) a.lignes.forEach((l) => ids.add(l));
    }
    return [...ids].sort((x, y) => (etat.donnees.lignes[x].c || '').localeCompare(etat.donnees.lignes[y].c || '', 'fr', { numeric: true }));
  }

  const haut = (titre) => `
    <span class="poignee" aria-hidden="true"></span>
    <div class="fiche-haut">${titre}<button type="button" class="bouton-fermer" data-tc="fermer" aria-label="Fermer le panneau Transports">${icon('fermer', 16)}</button></div>`;
  const retour = '<button type="button" class="lien-changer" data-tc="accueil">Retour aux transports</button>';

  function htmlAccueil() {
    const d = etat.donnees;
    const nb = (r) => Object.values(d.arrets).filter((a) => a.commune && (r === 'lio' ? a.r === 'lio' : a.r === 'citibus' || a.r === 'rtca')).length;
    const comptes = { gare: d.gares.length, lio: nb('lio'), urbain: nb('urbain'), covoit: d.covoiturage.length };
    return `
      ${haut('<span class="sur-titre">Transports</span>')}
      <h2>Gares, cars, bus et covoiturage</h2>
      <p class="aide">Cliquez sur un arrêt ou une gare pour voir les départs du jour et les lignes qui y passent, puis sur une ligne pour l'afficher en entier sur la carte avec sa fiche horaire.</p>
      <div class="rubrique"><strong>Afficher</strong>
        <ul class="cases-tc">${COUCHES.map(([k, l]) => `<li><label><input type="checkbox" data-tc-type="${k}"${memoire.types.has(k) ? ' checked' : ''}> <span class="symbole symbole-${k}">${k === 'gare' ? icon('train', 13) : k === 'covoit' ? icon('voiture', 13) : ''}</span>${l} <small>(${nombre(comptes[k])})</small></label></li>`).join('')}</ul>
      </div>
      <p class="petite-note">Les arrêts de cars liO apparaissent en zoomant un peu, ceux des bus urbains en zoomant sur la ville. Bus urbains : Citibus (Grand Narbonne) et RTCA (Carcassonne Agglo) ; autres villes [à venir]. Trains : TER (trains et cars) et Intercités ; TGV, OUIGO et trains de nuit non affichés.</p>
      ${idxH ? `<p class="petite-note">Horaires prévus valables jusqu'au : ${['lio', 'citibus', 'rtca', 'train'].map((r) => `${esc(reseau(r).nom)} ${esc(H.dateCourte(idxH.fin[r]))}`).join(' ; ')}. Mise à jour automatique chaque semaine (fichiers du ${esc(H.dateCourte(idxH.genere))}).</p>` : ''}
      <div class="rubrique"><strong>Sites des réseaux</strong>
        <span>${['lio', 'citibus', 'rtca'].map((r) => (reseau(r).site ? `<a href="${esc(reseau(r).site)}" target="_blank" rel="noopener">${esc(reseau(r).nom)}</a>` : esc(reseau(r).nom))).join(' · ')} · <a href="${SITE_TER}" target="_blank" rel="noopener">TER Occitanie</a></span>
      </div>
      <button type="button" class="bouton bouton-secondaire" data-tc="masquer">Masquer les transports</button>
      <p class="petite-note">Sources (fichier du ${esc(d.genere.split('-').reverse().join('/'))}) : ${d.sources.map((s) => `<a href="${esc(s.lien)}" target="_blank" rel="noopener">${esc(s.nom)}</a> (${esc(s.licence)})`).join(' ; ')}.</p>`;
  }

  function htmlArret(id) {
    const a = etat.donnees.arrets[id];
    const lignes = triLignes(a.lignes);
    const train = a.r === 'train';
    const departs = blocHoraires(`arret|${id}|${cleHoraires()}`, () => (train ? htmlDepartsTrain(id) : htmlDepartsBus(id, lignes)));
    return `
      ${haut(`<span class="sur-titre">${train ? 'Gare' : 'Arrêt'} · ${esc(reseau(a.r).nom)}</span>`)}
      <div><h2>${esc(a.nom)}</h2><span class="sous-titre">${esc(idx.nomCommune.get(a.commune) || 'Hors de l\'Aude')}</span></div>
      <div class="rubrique"><strong>Départs</strong></div>
      ${choixJour()}
      <div class="departs">${departs}</div>
      ${avertissement()}
      ${replie(lignes.length > 1 ? `${nombre(lignes.length)} lignes passent ici` : '1 ligne passe ici', lignes)}
      ${lienSite(a.r)}
      ${retour}`;
  }

  function htmlLigne(id) {
    const l = etat.donnees.lignes[id];
    const arret = (aid) => {
      const a = etat.donnees.arrets[aid];
      return a ? `<li><button type="button" class="lien-commune" data-tc-centrer="${esc(aid)}">${esc(a.nom)}</button>${a.commune ? '' : '<span class="nb">hors Aude</span>'}</li>` : '';
    };
    const sens = l.sens.map((s, i) => {
      const premier = etat.donnees.arrets[s[0]]?.nom; const dernier = etat.donnees.arrets[s[s.length - 1]]?.nom;
      return `<details class="sens-ligne"><summary>Vers ${esc(dernier || '?')} <small>(depuis ${esc(premier || '?')}, ${nombre(s.length)} arrêts)</small></summary><ol class="arrets-ligne" style="--couleur-ligne:${esc(l.col)}">${s.map(arret).join('')}</ol></details>`;
    }).join('');
    const mentions = mentionsLigne(id).map((m) => H.MENTIONS[m]);
    const ficheH = blocHoraires(`ligne|${id}|${memoire.date}`, () => htmlFiche(id));
    return `
      ${haut(`<span class="sur-titre">Ligne · ${esc(reseau(l.r).nom)}</span>`)}
      <div class="titre-ligne">${puce(l)}<h2>${esc(l.n || `Ligne ${l.c}`)}</h2></div>
      ${mentions.length ? `<ul class="mentions-ligne">${mentions.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>` : ''}
      <div class="rubrique"><strong>Fiche horaire</strong></div>
      ${choixJour()}
      <div class="fiche-horaire">${ficheH}</div>
      ${avertissement()}
      <div class="rubrique"><strong>Arrêts</strong></div>
      ${sens}
      <p class="petite-note">${l.r === 'train' ? 'Gares de l\'axe dans l\'ordre ; tracé simplifié de gare à gare. Tous les trains ne s\'arrêtent pas partout.' : 'Arrêts du trajet le plus courant, dans l\'ordre. Certains services font un trajet plus court ou une variante : vérifier sur le site du réseau.'}</p>
      ${lienSite(l.r)}
      <button type="button" class="bouton bouton-secondaire" data-tc="effacer-ligne">Effacer la ligne</button>
      ${retour}`;
  }

  function htmlGare(i) {
    const g = etat.donnees.gares[i];
    const lignes = lignesProches(g.lat, g.lng);
    const a = g.arret && etat.donnees.arrets[g.arret];
    const trains = a ? blocHoraires(`arret|${g.arret}|${cleHoraires()}`, () => htmlDepartsTrain(g.arret)) : '';
    return `
      ${haut('<span class="sur-titre">Gare SNCF</span>')}
      <div><h2>${esc(g.nom)}</h2><span class="sous-titre">${esc(idx.nomCommune.get(g.commune) || '')}</span></div>
      ${a ? `<div class="rubrique"><strong>Départs des trains et cars TER</strong></div>
      ${choixJour()}
      <div class="departs">${trains}</div>
      ${avertissement()}
      ${replie(`Axes ferroviaires (${nombre(a.lignes.length)})`, triLignes(a.lignes))}` : '<p class="petite-note">Aucun train ni car TER trouvé dans le fichier SNCF pour cette gare.</p>'}
      <a href="${SITE_TER}" target="_blank" rel="noopener">Horaires sur le site TER Occitanie</a>
      ${lignes.length ? replie(`Cars et bus à moins de 400 m (${nombre(lignes.length)})`, lignes) : '<p class="petite-note">Aucun arrêt de car ou de bus repéré à moins de 400 m.</p>'}
      ${retour}`;
  }

  function htmlAire(i) {
    const c = etat.donnees.covoiturage[i];
    const lignes = lignesProches(c.lat, c.lng);
    return `
      ${haut('<span class="sur-titre">Aire de covoiturage</span>')}
      <div><h2>${esc(c.nom)}</h2><span class="sous-titre">${esc(idx.nomCommune.get(c.commune) || '')}</span></div>
      <div class="chiffres">
        <div class="ligne"><span>Places</span><strong>${c.places ? nombre(c.places) : '[non renseigné]'}</strong></div>
        <div class="ligne"><span>Gratuit</span><strong>${c.gratuit ? 'oui' : '[non renseigné]'}</strong></div>
        ${c.horaires ? `<div class="ligne"><span>Horaires</span><strong>${esc(c.horaires)}</strong></div>` : ''}
      </div>
      ${c.ligne_lio ? `<p class="petite-note">Ligne liO signalée à proximité : ${esc(c.ligne_lio)}.</p>` : ''}
      ${lignes.length ? `<div class="rubrique"><strong>Lignes à moins de 400 m</strong></div><ul class="liste-lignes">${lignes.map(ligneBouton).join('')}</ul>` : ''}
      ${retour}`;
  }

  function htmlPanneau() {
    if (etat.erreur) return `${haut('<span class="sur-titre">Transports</span>')}<p class="message-erreur" role="alert">${esc(etat.erreur)}</p>`;
    if (!etat.donnees) return `${haut('<span class="sur-titre">Transports</span>')}<p class="chargement">Chargement des transports…</p>`;
    const v = etat.vue;
    if (v?.type === 'arret') return htmlArret(v.id);
    if (v?.type === 'ligne') return htmlLigne(v.id);
    if (v?.type === 'gare') return htmlGare(v.id);
    if (v?.type === 'aire') return htmlAire(v.id);
    return htmlAccueil();
  }

  function maj() {
    bouton.setAttribute('aria-pressed', String(memoire.visible));
    zoneCarte.classList.toggle('transports-ouvert', etat.ouvert);
    panneau.hidden = !etat.ouvert;
    if (etat.ouvert) panneau.innerHTML = htmlPanneau();
  }

  function voir(vue) {
    etat.vue = vue;
    if (!etat.ouvert) { etat.ouvert = true; surOuverture(); }
    maj();
    panneau.scrollTop = 0;
  }

  async function activer() {
    memoire.visible = true;
    etat.ouvert = true;
    surOuverture();
    maj();
    try {
      [etat.donnees, idxH] = await Promise.all([chargerTransports(), H.chargerIndex()]);
      if (detruit) return;
      obtenirCarte().afficherTransports(etat.donnees, {
        surArret: (id) => voir({ type: 'arret', id }),
        surGare: (i) => voir({ type: 'gare', id: i }),
        surAire: (i) => voir({ type: 'aire', id: i })
      }, memoire.types);
    } catch (e) {
      etat.erreur = `Transports indisponibles : ${e.message}`;
    }
    if (!detruit) maj();
  }

  function desactiver() {
    memoire.visible = false;
    etat.ouvert = false;
    etat.vue = null;
    obtenirCarte().effacerTransports();
    maj();
  }

  bouton.addEventListener('click', () => {
    if (!memoire.visible) return activer();
    if (!etat.ouvert) { etat.ouvert = true; surOuverture(); return maj(); }
    return desactiver();
  });

  panneau.addEventListener('click', (e) => {
    const l = e.target.closest('[data-tc-ligne]');
    if (l) {
      const id = l.dataset.tcLigne;
      obtenirCarte().afficherLigne(etat.donnees.lignes[id], etat.donnees.arrets, (aid) => voir({ type: 'arret', id: aid }));
      return voir({ type: 'ligne', id });
    }
    const c = e.target.closest('[data-tc-centrer]');
    if (c) { const a = etat.donnees.arrets[c.dataset.tcCentrer]; return obtenirCarte().centrerSur(a.lat, a.lng); }
    const act = e.target.closest('[data-tc]');
    if (!act) return;
    const t = act.dataset.tc;
    if (t === 'fermer') { etat.ouvert = false; return maj(); }
    if (t === 'masquer') return desactiver();
    if (t === 'accueil') return voir(null);
    if (t === 'effacer-ligne') { obtenirCarte().effacerLigne(); return voir(null); }
    if (t === 'aujourdhui') { memoire.date = H.aujourdhui(); memoire.autreJour = false; return maj(); }
    if (t === 'demain') { memoire.date = H.ajouterJours(H.aujourdhui(), 1); memoire.autreJour = false; return maj(); }
    if (t === 'autre-jour') { memoire.autreJour = true; maj(); return panneau.querySelector('[data-tc-date]')?.focus(); }
    if (t === 'journee') { memoire.journee = !memoire.journee; return maj(); }
  });
  panneau.addEventListener('change', (e) => {
    if (e.target.matches('[data-tc-date]')) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) { memoire.date = e.target.value; maj(); }
      return;
    }
    const k = e.target.dataset?.tcType;
    if (!k) return;
    if (e.target.checked) memoire.types.add(k); else memoire.types.delete(k);
    obtenirCarte().typesTransports(memoire.types);
  });

  // Couche déjà activée dans un autre thème : on la remet (panneau fermé).
  if (memoire.visible) {
    Promise.all([chargerTransports(), H.chargerIndex()]).then(([d, ih]) => {
      if (detruit) return;
      etat.donnees = d;
      idxH = ih;
      obtenirCarte().afficherTransports(d, {
        surArret: (id) => voir({ type: 'arret', id }),
        surGare: (i) => voir({ type: 'gare', id: i }),
        surAire: (i) => voir({ type: 'aire', id: i })
      }, memoire.types);
      maj();
    }).catch(() => {});
  }
  maj();

  return {
    fermer: () => { if (etat.ouvert) { etat.ouvert = false; maj(); } },
    // Après une reconstruction de la carte.
    redessiner: () => {
      if (memoire.visible && etat.donnees) {
        obtenirCarte().afficherTransports(etat.donnees, {
          surArret: (id) => voir({ type: 'arret', id }),
          surGare: (i) => voir({ type: 'gare', id: i }),
          surAire: (i) => voir({ type: 'aire', id: i })
        }, memoire.types);
      }
    },
    detruire() {
      detruit = true;
      bouton.remove();
      panneau.remove();
      zoneCarte.classList.remove('transports-ouvert');
    }
  };
}
