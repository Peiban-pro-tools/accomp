// Carte, thème « Emploi » (le suivi des contacts est dans la page Prospection, src/views/suivi.js) : entreprises de l'Aude (base Sirene),
// structures d'insertion par l'activité économique et métiers qui recrutent (BMO).
// Rien n'est affiché tant qu'on n'a pas choisi une commune, un métier, un domaine d'activité ou un nom.
// Filtres regroupés en trois questions (Où ? Quoi ? Quelles entreprises ?), styles dans filtres-emploi.css.
import { icon, TYPES } from '../lib/icons.js';
import { esc, nombre, index, chiffresBmo } from '../lib/outils.js';
import { creerCarte, COULEUR_ENTREPRISE, centreCommune } from '../lib/carte.js';
import { chargerNaf, chercherEntreprises, compterEntreprises, compterEntreprisesParCommunes, chargerLiensMetiers, siretsRenseignes, lireCoordonnees, enregistrerCoordonnees, effacerCoordonnees, CHAMPS_COORDONNEES, entreprisesParSirets, chargerAppellations, secteursDeRomes, metiersDeActivite, activitesRetenues, etatApprentissage, oublierLiensMetiers } from '../lib/db.js';
import { couchePartenaires } from '../lib/couche-partenaires.js';
import { installerPleinEcran } from '../lib/plein-ecran.js';
import { dansZone, MODES as MODES_TRAJET } from '../lib/trajet.js';
import { entreprisesQuiRecrutent, potentielEtablissement, arretProche, niveau, scoreTexte, zoneCommune, zoneBassin, zoneTrajet, apprendreActivites, RAYONS, RAYON_DEFAUT, RAYON_ARRET_M } from '../lib/france-travail.js';
import { creerChampListe } from '../lib/champ-liste.js';
import { MOTS_CLES, motCleOffres, motCleAppellation, lienOffres, lienOffresZone, RAYON_FICHE } from '../lib/offres-francetravail.js';
import './emploi-lbb.css';
import './filtres-emploi.css';
import { installerOutilsCarte } from '../lib/outils-carte.js';
import { lienTheme, estSiae, barreCarte, BOUTON_VOIR_CARTE, brancherBarre, synchroniserZoom, basculerFiltres } from '../lib/themes.js';
import { clesSuivies, htmlBoutonSuivre, suivreDepuisCarte, typeDeStructure } from '../lib/suivi.js';

const ORDRE = ['7647', '7630', '7632', '7631'];
const MOBILE = () => window.matchMedia('(max-width: 760px)').matches;
const PAR_PAGE = 200;
// Tranches d'effectif salarié de l'INSEE
const TRANCHES = {
  '01': '1 ou 2 salariés', '02': '3 à 5 salariés', '03': '6 à 9 salariés', 11: '10 à 19 salariés', 12: '20 à 49 salariés',
  21: '50 à 99 salariés', 22: '100 à 199 salariés', 31: '200 à 249 salariés', 32: '250 à 499 salariés', 41: '500 à 999 salariés',
  42: '1 000 à 1 999 salariés', 51: '2 000 à 4 999 salariés', 52: '5 000 à 9 999 salariés', 53: '10 000 salariés et plus'
};
const GROUPES_TAILLE = [
  { libelle: '1 à 9 salariés', codes: ['01', '02', '03'] },
  { libelle: '10 à 49 salariés', codes: ['11', '12'] },
  { libelle: '50 salariés et plus', codes: ['21', '22', '31', '32', '41', '42', '51', '52', '53'] }
];
// « 1er juillet 2026 » et non « 1 juillet 2026 »
const dateFr = (d) => (d ? new Date(String(d).slice(0, 10) + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).replace(/^1 /, '1er ') : '');
const effectifLbb = (i) => (i?.headcount_min != null ? `${nombre(i.headcount_min)}${i.headcount_max != null && i.headcount_max !== i.headcount_min ? ` à ${nombre(i.headcount_max)}` : ''} salariés (La Bonne Boîte)` : 'Effectif non connu');
const effectif = (e) => (e.tranche_effectif ? `${TRANCHES[e.tranche_effectif] || e.tranche_effectif}${e.annee_effectif ? ` (${e.annee_effectif})` : ''}` : 'Effectif non connu');

// Champs du formulaire de coordonnées : [nom, libellé, type, aide]
const FORMULAIRE = [
  ['telephone', "Téléphone de l'entreprise", 'tel', ''],
  ['courriel', 'Courriel', 'email', ''],
  ['site_web', 'Site web', 'text', 'https://…'],
  ['adresse_recrutement', 'Adresse pour les candidatures', 'text', 'Si elle diffère de l\'adresse Sirene'],
  ['interlocuteur_nom', "Nom de l'interlocuteur", 'text', ''],
  ['interlocuteur_fonction', 'Fonction', 'text', 'Ex. : responsable RH, gérant'],
  ['interlocuteur_telephone', 'Ligne directe', 'tel', ''],
  ['interlocuteur_courriel', "Courriel de l'interlocuteur", 'email', '']
];
const COURRIEL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function vueProspection(ref, params = {}) {
  const idx = index(ref);
  // Métiers du BMO (code → libellé, projets dans toute l'Aude), pour le filtre « Métier ».
  const metiersBmo = new Map();
  for (const l of ref.bmo) {
    const m = metiersBmo.get(l.metier_code) || { code: l.metier_code, libelle: l.metiers?.libelle || l.metier_code, projets: 0 };
    m.projets += l.projets || 0;
    metiersBmo.set(l.metier_code, m);
  }
  const bassins = ORDRE.map((c) => idx.bassin.get(c)).filter(Boolean);
  const communesTriees = [...ref.communes].sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  const etat = {
    bassin: ORDRE.includes(params.bassin) ? params.bassin : null, commune: '', section: '', division: '', taille: '', inconnus: false, texte: '',
    metier: metiersBmo.has(params.metier) ? params.metier : '', liens: null, renseignees: new Set(), coordonnees: new Map(),
    edition: null, enregistrement: false, effacer: false, erreurCoord: '',
    structures: false, siae: params.siae === '1', resultats: null, total: 0, recherche: 0, chargement: false, erreur: '',
    selection: null, liste: null, affichees: PAR_PAGE, naf: null, comptes: null,
    // Suivi de la prospection (page Prospection) : contacts déjà suivis, par SIRET et par structure.
    suivis: { siret: new Map(), structure: new Map() }, erreurSuivi: '', ajoutSuivi: false,
    // La Bonne Boîte (lot FT2) : résultats pour le métier et la zone, mode de zone, potentiels des fiches, arrêts proches.
    lbb: null, rayon: RAYON_DEFAUT, modeZone: 'rayon', seulLbb: false, potentiels: new Map(), arrets: new Map(),
    // Lot FT4 : appellations du ROME (« a:<code OGR> » dans etat.metier), activités retirées à la main, « élargir »
    // (secteurs entiers au lieu des activités observées), apprentissage des activités en cours.
    appellations: null, appParOgr: new Map(), nafExclus: new Set(), elargir: false, apprentissage: null
  };
  // Onglet du groupe « Quoi ? » : par métier (BMO) ou par domaine d'activité (sections et divisions NAF).
  etat.quoi = etat.section ? 'secteur' : 'metier';

  const nbSiae = ref.structures.filter(estSiae).length;
  let trajet = null; // outils de la carte (Temps de trajet, Transports, Vérifier un trajet), installés au montage

  const html = `
    <main class="contenu page-carte page-prospection" id="contenu">
      <header class="entete-carte">
        <h1>Carte</h1>
        <span class="mention">Entreprises : base Sirene (INSEE) · limites des bassins provisoires</span>
      </header>
      <div class="filtres">
        ${barreCarte('emploi', etat.bassin, bassins)}
        <div class="panneau-filtres">
          <form class="filtres-prospection" data-action="chercher" role="search" aria-label="Rechercher des entreprises">
            <div class="resume-choix" id="resume-choix" aria-live="polite"></div>
            <div class="groupes-filtres">
            <fieldset class="groupe-filtre">
              <legend>${icon('repere', 16)}Où ?</legend>
              <div class="ligne-zoom pilules-bassin" role="group" aria-label="Bassin">
                <button type="button" class="pilule pilule-zoom" data-bassin="">Toute l'Aude</button>
                ${bassins.map((b) => `<button type="button" class="pilule pilule-zoom" data-bassin="${esc(b.code)}">${esc(b.nom_affiche)}</button>`).join('')}
              </div>
              <div id="p-commune-champ"></div>
            </fieldset>
            <fieldset class="groupe-filtre">
              <legend>${icon('emploi', 16)}Quoi ?</legend>
              <div class="onglets-quoi" role="group" aria-label="Chercher par">
                <button type="button" class="onglet-quoi" data-action="quoi" data-valeur="metier" aria-pressed="true">Par métier</button>
                <button type="button" class="onglet-quoi" data-action="quoi" data-valeur="secteur" aria-pressed="false">Par domaine d'activité</button>
              </div>
              <div class="quoi-metier" id="p-metier-champ"></div>
              <div class="quoi-secteur" hidden>
                <label class="choix"><span class="visuellement-cache">Domaine d'activité</span><select name="section" id="p-section"><option value="">Tous les domaines</option></select></label>
                <label class="choix"><span class="visuellement-cache">Activité précise</span><select name="division" id="p-division" disabled><option value="">Activité précise (choisir d'abord un domaine)</option></select></label>
              </div>
            </fieldset>
            <fieldset class="groupe-filtre">
              <legend>${icon('entreprise', 16)}Quelles entreprises ?</legend>
              <div class="pilules-taille" role="group" aria-label="Taille de l'entreprise">
                <button type="button" class="pilule pilule-choix" data-action="taille" data-valeur="" aria-pressed="true">Toutes tailles</button>
                <button type="button" class="pilule pilule-choix" data-action="taille" data-valeur="10" aria-pressed="false">10 salariés et +</button>
                <button type="button" class="pilule pilule-choix" data-action="taille" data-valeur="50" aria-pressed="false">50 salariés et +</button>
              </div>
              <label class="choix choix-texte"><span class="visuellement-cache">Nom de l'entreprise</span><input name="texte" id="p-texte" type="search" placeholder="Nom de l'entreprise (3 lettres au moins)" autocomplete="off"></label>
              <details class="plus-options">
                <summary>Plus d'options</summary>
                <label class="case-filtre"><input type="checkbox" name="inconnus" id="p-inconnus">Inclure les employeurs à effectif non connu</label>
              </details>
            </fieldset>
            </div>
            <div class="afficher-aussi" role="group" aria-label="Afficher aussi sur la carte">
              <span class="afficher-aussi-titre">Afficher aussi sur la carte :</span>
              <button type="button" class="pilule pilule-structures" data-action="siae" aria-pressed="false" title="Chantiers d'insertion (ACI), entreprises d'insertion (EI), intérim d'insertion (ETTI), associations intermédiaires (AI), GEIQ">${icon('emploi', 16)}Structures d'insertion (${nombre(nbSiae)})</button>
              <button type="button" class="pilule pilule-structures" data-action="structures" aria-pressed="false">${icon('passerelles', 16)}Toutes les structures</button>
            </div>
          </form>
          ${BOUTON_VOIR_CARTE}
        </div>
      </div>
      <div class="zone-carte">
        <div class="cadre-carte" id="cadre-carte">
          <div class="encart-zone" aria-live="polite"><strong id="encart-nom"></strong><span id="encart-nb"></span></div>
          <div class="boutons-carte">
            <button type="button" class="bouton-carte bouton-plein-ecran" data-action="plein-ecran" aria-pressed="false" aria-label="Afficher la carte en plein écran" title="Plein écran">${icon('agrandir')}</button>
            <button type="button" class="bouton-carte" data-action="toute-aude" aria-label="Revenir à toute l'Aude" title="Revenir à toute l'Aude">${icon('recadrer')}</button>
          </div>
        </div>
        <aside class="fiche" id="fiche" aria-live="polite"></aside>
      </div>
    </main>`;

  const criteres = () => Boolean(etat.commune || etat.metier || etat.section || etat.division || etat.texte.length >= 3);
  const nomZone = () => (etat.commune ? idx.nomCommune.get(etat.commune) : etat.bassin ? idx.bassin.get(etat.bassin)?.nom_affiche : "Toute l'Aude");
  const entreprise = (siret) => etat.resultats?.find((e) => e.siret === siret)
    || etat.lbb?.enBase?.get(siret) || etat.lbb?.horsBase?.find((e) => e.siret === siret);
  const lbbPret = () => Boolean(etat.lbb?.items);
  const itemLbb = (siret) => etat.lbb?.parSiret?.get(siret) || null;
  // Métier choisi : famille du BMO (code FAP) ou appellation du ROME (« a:<code OGR> », une seule fiche ROME).
  const appChoisie = () => (etat.metier.startsWith('a:') ? etat.appParOgr.get(etat.metier.slice(2)) || null : null);
  const fapChoisi = () => { const a = appChoisie(); return a ? etat.liens?.romeMetiers.get(a.rome)?.[0] || '' : etat.metier; };
  const romesChoisis = () => { const a = appChoisie(); return a ? [a.rome] : (etat.liens?.metierRomes.get(etat.metier) || []).map((r) => r.code); };
  const nomMetier = () => appChoisie()?.libelle || metiersBmo.get(etat.metier)?.libelle || '';
  const motCle = () => { const a = appChoisie(); return a ? motCleAppellation(a.libelle) : etat.metier ? motCleOffres(etat.metier, nomMetier()) : ''; };
  const secteursChoisis = () => secteursDeRomes(etat.liens, romesChoisis(), { elargir: etat.elargir });
  const villeDe = (e) => idx.nomCommune.get(e.commune_insee) || e.ville || '';
  // Établissements repérés par La Bonne Boîte, dans leur ordre (du plus fort au plus faible potentiel).
  const listeLbb = () => (etat.lbb?.items || []).map((i) => (etat.resultats?.find((e) => e.siret === i.siret)) || etat.lbb.enBase.get(i.siret) || etat.lbb.horsBase.find((e) => e.siret === i.siret)).filter(Boolean);
  const listeAffichee = () => (etat.seulLbb && lbbPret() ? listeLbb() : etat.resultats || []);
  const pointDe = (e) => (e.lat != null ? { lat: Number(e.lat), lng: Number(e.lng) } : centreCommune(e.commune_insee));
  const etiquette = (cle, texte, titre = '') => `<span class="lbb-etiquette ${cle}"${titre ? ` title="${esc(titre)}"` : ''}>${esc(texte)}</span>`;
  function etiquettesLbb(e) {
    const i = itemLbb(e.siret);
    const a = etat.arrets.get(e.siret);
    const morceaux = [];
    if (i) { const n = niveau(i); morceaux.push(etiquette(n.cle, n.court, scoreTexte(i))); }
    if (i?.proche) morceaux.push(etiquette('proche', 'Proche'));
    if (a && !a.chargement) morceaux.push(etiquette('arret', `${a.type === 'gare' ? 'Gare' : 'Arrêt'} à ${nombre(a.m)} m`, `${a.nom} (${a.type}), à vol d'oiseau`));
    if (e.hors_base) morceaux.push(etiquette('hors', e.departement && e.departement !== '11' ? "Hors de l'Aude" : "Absente de la base d'accomp"));
    return morceaux.length ? `<span class="lbb-etiquettes">${morceaux.join('')}</span>` : '';
  }
  const structure = (id) => ref.structures.find((s) => s.id === id);
  const libelleNaf = (code) => (code && etat.naf?.libelle.get(code)) || '';
  const haut = (gauche, libelle) => `
    <span class="poignee" aria-hidden="true"></span>
    <div class="fiche-haut">${gauche}<button type="button" class="bouton-fermer" data-action="fermer" aria-label="${esc(libelle)}">${icon('fermer', 16)}</button></div>`;
  const ligneEntreprise = (e) => `<li><button type="button" data-entreprise="${esc(e.siret)}"><span class="rond" style="background:${COULEUR_ENTREPRISE}">${icon('entreprise', 14)}</span><span>${esc(e.nom)}<small>${esc([villeDe(e), e.hors_base ? effectifLbb(e.lbb) : effectif(e)].filter(Boolean).join(' · '))}</small>${etiquettesLbb(e)}</span></button></li>`;
  const ligneStructure = (s) => `<li><button type="button" data-structure="${esc(s.id)}"><span class="rond" style="background:${TYPES[s.type_besoin].color}">${icon(s.type_besoin, 14)}</span><span>${esc(s.nom)}${s.categorie ? `<small>${esc(s.categorie)}</small>` : ''}</span></button></li>`;

  function htmlAccueil() {
    const c = etat.comptes;
    return `
      <span class="sur-titre">Thème Emploi</span>
      <h2>Trouver des entreprises</h2>
      ${etat.erreur ? `<p class="message-erreur" role="alert">${esc(etat.erreur)}</p>` : ''}
      <p class="aide">Répondez à une question des filtres (Où ? Quoi ? ou le nom d'une entreprise) : les entreprises s'affichent alors sur la carte et dans la liste.</p>
      <div class="chiffres">
        <div class="ligne"><span>Effectif connu (1 salarié et plus)</span><strong>${c ? nombre(c.lot1) : '…'}</strong></div>
        <div class="ligne"><span>Employeurs à effectif non connu</span><strong>${c ? (c.lot2 ? nombre(c.lot2) : '[à venir]') : '…'}</strong></div>
      </div>
      <p class="petite-note">Établissements actifs de l'Aude, base Sirene de l'INSEE. Les intérims et les auto-écoles sont dans les structures (bouton « Toutes les structures », sous les filtres). Les établissements en diffusion partielle ne sont pas repris.</p>
      <p class="aide">Le bouton « Structures d'insertion » montre les chantiers et entreprises d'insertion, l'intérim d'insertion, les associations intermédiaires et les GEIQ, sans recherche préalable.</p>
      <div class="rubrique"><strong>Métiers qui recrutent</strong><span>Tapez un métier dans « Quoi ? », onglet « Par métier » : la recherche montre les entreprises des secteurs où il s'exerce. La fiche d'une entreprise indique aussi les métiers qui recrutent dans son secteur (rapprochement indicatif).</span></div>
      <div class="rubrique"><strong>Entreprises qui peuvent recruter</strong><span>Avec un métier et une commune (ou un bassin, ou une zone « Temps de trajet »), La Bonne Boîte de France Travail signale les établissements susceptibles d'embaucher pour ce métier. C'est une prévision, pas une offre d'emploi.</span></div>
      ${htmlApprentissage()}`;
  }

  // Lot FT4 : apprentissage des activités où s'exerce chaque métier (La Bonne Boîte, toute l'Aude).
  function htmlApprentissage() {
    if (!etat.liens) return '';
    const a = etatApprentissage(etat.liens);
    const p = etat.apprentissage;
    let corps;
    if (p?.enCours) {
      corps = `<span>En cours : code ROME ${nombre(p.n)} sur ${nombre(p.total)}${p.code ? ` (${esc(p.code)})` : ''}. Laissez cette page ouverte ; vous pouvez arrêter et reprendre plus tard.</span>
        <span class="lbb-boutons"><button type="button" class="bouton bouton-secondaire bouton-petit" data-action="apprendre-arreter"${p.arret ? ' disabled' : ''}>${p.arret ? 'Arrêt…' : 'Arrêter'}</button></span>`;
    } else {
      const fait = p?.resultat;
      const bilan = fait ? `<span class="horaires">${fait.fini ? 'Terminé' : 'Interrompu'} : ${nombre(fait.faits)} code${fait.faits > 1 ? 's' : ''} ROME lu${fait.faits > 1 ? 's' : ''}, ${nombre(fait.appels)} appel${fait.appels > 1 ? 's' : ''} à France Travail.${fait.erreurs.length ? ` Erreurs : ${esc(fait.erreurs.slice(0, 3).join(' ; '))}${fait.erreurs.length > 3 ? '…' : ''}` : ''}</span>` : '';
      const reste = a.total - a.observes;
      corps = `<span>${a.observes ? `${nombre(a.observes)} métiers ROME du BMO sur ${nombre(a.total)} ont des activités observées.${reste ? ` Les ${nombre(reste)} autres restent sur le secteur entier (pas encore lus, ou aucun établissement repéré dans l'Aude).` : ''}` : "Pas encore fait : la recherche par métier utilise le secteur entier (ex. « Action sociale sans hébergement » mêle crèches et aide à domicile). Compter 15 à 25 minutes, page ouverte. À faire une fois, puis tous les 6 mois environ."}</span>
        ${bilan}
        <span class="lbb-boutons">${reste ? `<button type="button" class="bouton bouton-secondaire bouton-petit" data-action="apprendre">${a.observes ? 'Compléter' : 'Apprendre les activités des métiers'}</button>` : ''}${a.observes ? '<button type="button" class="bouton bouton-secondaire bouton-petit" data-action="apprendre-tout">Tout relire</button>' : ''}</span>`;
    }
    return `<div class="rubrique apprentissage"><strong>Activités des métiers (La Bonne Boîte)</strong>${corps}</div>`;
  }

  // Lot FT4 : activités retenues pour le métier choisi, avec retrait possible et « élargir ».
  function htmlSecteursMetier() {
    if (!etat.metier || !etat.liens) return '';
    const romes = romesChoisis();
    const s = secteursChoisis();
    const activites = [...s.nafs].sort((a, b) => b[1].nb - a[1].nb);
    const puce = ([naf, v]) => {
      const retiree = etat.nafExclus.has(naf);
      return `<button type="button" class="etiquette-activite${retiree ? ' retiree' : ''}" data-action="activite" data-valeur="${esc(naf)}" aria-pressed="${!retiree}" title="${retiree ? 'Remettre' : 'Retirer'} : ${esc(libelleNaf(naf) || naf)}"><span>${esc(libelleNaf(naf) || naf)} <small>${esc(naf)} · ${nombre(v.nb)}</small></span>${retiree ? '<span aria-hidden="true">+</span>' : icon('fermer', 12)}</button>`;
    };
    const divisions = [...s.divisions.keys()].sort();
    return `<div class="rubrique secteurs-metier"><strong>Activités cherchées pour « ${esc(nomMetier())} »</strong>
      ${activites.length ? `<span class="horaires">Activités où La Bonne Boîte (France Travail) a repéré des établissements qui recrutent ce métier (codes ROME ${esc(s.observes.join(', '))}), avec leur nombre. Touchez une activité pour la retirer ou la remettre.</span>
        <span class="activites">${activites.slice(0, 12).map(puce).join('')}</span>
        ${activites.length > 12 ? `<details><summary>${nombre(activites.length - 12)} autres activités</summary><span class="activites">${activites.slice(12).map(puce).join('')}</span></details>` : ''}` : ''}
      ${s.ignores.length ? `<span class="horaires">Sans établissement repéré dans l'Aude, donc non cherchés : ${esc(s.ignores.join(', '))}.</span>` : ''}
      ${divisions.length ? `<span class="horaires">${etat.elargir ? 'Secteurs entiers' : "Activités pas encore apprises (voir l'accueil du thème Emploi) : secteurs entiers"} : ${divisions.map((d) => `${esc(libelleNaf(d) || d)} (${esc(d)})`).join(' · ')}.</span>` : ''}
      ${!activites.length && !divisions.length ? `<span>Aucun secteur connu pour ${esc(romes.join(', ') || 'ce métier')} (métier présent dans tous les secteurs) : précisez avec un domaine d'activité ou le nom.</span>` : ''}
      <span class="lbb-boutons">${s.observes.length || etat.elargir ? `<button type="button" class="bouton bouton-secondaire bouton-petit" data-action="elargir">${etat.elargir ? 'Revenir aux activités observées' : 'Élargir aux secteurs entiers'}</button>` : ''}${etat.nafExclus.size ? `<button type="button" class="bouton bouton-secondaire bouton-petit" data-action="remettre-activites">Remettre les activités retirées (${nombre(etat.nafExclus.size)})</button>` : ''}</span>
      <span class="horaires">Rapprochement indicatif : une entreprise de ces activités n'emploie pas forcément ce métier.</span>
    </div>`;
  }

  function htmlResultats() {
    if (etat.chargement) return `<span class="sur-titre">${esc(nomZone())}</span><h2>Recherche…</h2><p class="aide">Lecture des entreprises.</p>`;
    if (etat.seulLbb && lbbPret()) return htmlResultatsLbb();
    const r = etat.resultats || [];
    const reparti = GROUPES_TAILLE.map((g) => ({ ...g, n: r.filter((e) => g.codes.includes(e.tranche_effectif)).length }));
    const inconnus = r.filter((e) => !e.tranche_effectif).length;
    const secteur = [etat.metier ? nomMetier() : '', etat.division ? libelleNaf(etat.division) : etat.section ? libelleNaf(etat.section) : ''].filter(Boolean).join(' · ');
    const horsBase = etat.lbb?.horsBase || [];
    return `
      <span class="sur-titre">${esc(nomZone())}${secteur ? ` · ${esc(secteur)}` : ''}</span>
      <h2>${nombre(etat.total)} entreprise${etat.total > 1 ? 's' : ''}</h2>
      ${etat.erreur ? `<p class="message-erreur" role="alert">${esc(etat.erreur)}</p>` : ''}
      ${etat.metier ? htmlBlocLbb() : ''}
      ${etat.total > r.length ? `<p class="encadre-alerte"><span>Seules les ${nombre(r.length)} premières (les plus grandes) sont sur la carte : précisez la commune ou l'activité.</span></p>` : ''}
      ${r.length ? `<div class="chiffres">
        ${reparti.map((g) => `<div class="ligne"><span>${esc(g.libelle)}</span><strong>${nombre(g.n)}</strong></div>`).join('')}
        ${inconnus ? `<div class="ligne"><span>Effectif non connu</span><strong>${nombre(inconnus)}</strong></div>` : ''}
      </div>` : '<p class="aide">Aucune entreprise ne correspond. Élargissez la zone ou le secteur.</p>'}
      <ul class="liste-groupe">${r.slice(0, etat.affichees).map(ligneEntreprise).join('')}</ul>
      ${r.length > etat.affichees ? `<button type="button" class="bouton bouton-secondaire bouton-petit" data-action="plus">Afficher ${nombre(Math.min(PAR_PAGE, r.length - etat.affichees))} de plus</button>` : ''}
      ${horsBase.length ? `<div class="rubrique"><strong>Repérées par La Bonne Boîte, absentes de la base d'accomp (${nombre(horsBase.length)})</strong>
        <span class="horaires">Établissements hors de l'Aude, en diffusion partielle dans Sirene ou pas encore dans la base : ils sont sur la carte, bordure en pointillés.</span></div>
        <ul class="liste-groupe">${horsBase.slice(0, 20).map(ligneEntreprise).join('')}</ul>
        ${horsBase.length > 20 ? '<p class="petite-note">Les autres : cochez « Seulement les entreprises repérées par La Bonne Boîte ».</p>' : ''}` : ''}
      ${htmlSecteursMetier()}
      <p class="petite-note">Classées de la plus grande à la plus petite. Source : base Sirene (INSEE). Effectif = tranche déclarée, souvent de l'année n-2.</p>`;
  }

  // Liste « Seulement les entreprises repérées par La Bonne Boîte », du plus fort au plus faible potentiel.
  function htmlResultatsLbb() {
    const l = listeLbb();
    const forts = l.filter((e) => itemLbb(e.siret)?.is_high_potential).length;
    const hors = l.filter((e) => e.hors_base).length;
    return `
      <span class="sur-titre">${esc(nomMetier())} · ${esc(etat.lbb.zone.libelle)}</span>
      <h2>${nombre(l.length)} entreprise${l.length > 1 ? 's' : ''} qui peu${l.length > 1 ? 'vent' : 't'} recruter</h2>
      ${etat.erreur ? `<p class="message-erreur" role="alert">${esc(etat.erreur)}</p>` : ''}
      ${htmlBlocLbb()}
      <div class="chiffres">
        <div class="ligne"><span>Fort potentiel d'embauche</span><strong>${nombre(forts)}</strong></div>
        <div class="ligne"><span>Peut recruter</span><strong>${nombre(l.length - forts)}</strong></div>
        ${hors ? `<div class="ligne"><span>dont absentes de la base d'accomp</span><strong>${nombre(hors)}</strong></div>` : ''}
      </div>
      ${l.length ? '' : '<p class="aide">La Bonne Boîte ne signale aucun établissement pour ce métier dans cette zone. Élargissez le rayon ou essayez un bassin.</p>'}
      <ul class="liste-groupe">${l.slice(0, etat.affichees).map(ligneEntreprise).join('')}</ul>
      ${l.length > etat.affichees ? `<button type="button" class="bouton bouton-secondaire bouton-petit" data-action="plus">Afficher ${nombre(Math.min(PAR_PAGE, l.length - etat.affichees))} de plus</button>` : ''}
      <p class="petite-note">Classées du plus fort au plus faible potentiel. Les autres critères de recherche (secteur, taille, nom) ne s'appliquent pas à cette liste.</p>`;
  }

  // Bloc « Qui peut recruter pour ce métier ? » : zone, état de la lecture, case « Seulement… ».
  function htmlBlocLbb() {
    const z = trajet?.zone?.() || null;
    const l = etat.lbb;
    const pilule = (action, valeur, texte, actif) => `<button type="button" class="lbb-pilule" data-action="${action}" data-valeur="${esc(String(valeur))}" aria-pressed="${actif}">${esc(texte)}</button>`;
    let zoneHtml = '';
    if (z || etat.modeZone === 'trajet') {
      zoneHtml += `<div class="ligne-pilules" role="group" aria-label="Zone de La Bonne Boîte">${pilule('lbb-mode', 'rayon', etat.commune ? 'Rayon autour de la commune' : 'Commune ou bassin', etat.modeZone === 'rayon')}${pilule('lbb-mode', 'trajet', 'Zone du temps de trajet', etat.modeZone === 'trajet')}</div>`;
    }
    if (etat.modeZone === 'trajet') {
      if (!z) zoneHtml += '<span class="horaires">La zone du temps de trajet a été effacée : tracez-en une autre (bouton « Temps de trajet ») ou revenez au rayon.</span>';
    } else if (etat.commune) {
      zoneHtml += `<div class="ligne-pilules" role="group" aria-label="Rayon autour de ${esc(idx.nomCommune.get(etat.commune) || '')}">${RAYONS.map((r) => pilule('lbb-rayon', r, `${r} km`, etat.rayon === r)).join('')}</div>`;
    }
    let etatHtml = '';
    if (l?.besoinZone) etatHtml = `<p class="aide">Choisissez une commune ou un bassin${z ? '' : ', ou tracez une zone avec « Temps de trajet »,'} pour savoir quelles entreprises peuvent recruter pour ce métier.</p>`;
    else if (l?.sansRome) etatHtml = '<p class="aide">Pas de code ROME connu pour ce métier : La Bonne Boîte ne peut pas être interrogée.</p>';
    else if (l?.chargement) etatHtml = `<p class="aide">Interrogation de La Bonne Boîte…${l.avancement ? ` (${esc(l.avancement)})` : ''}</p>`;
    else if (l?.erreur) etatHtml = `<p class="message-erreur" role="alert">${esc(l.erreur)}</p><button type="button" class="bouton bouton-secondaire bouton-petit" data-action="lbb-reessayer">Réessayer</button>`;
    else if (l?.items) {
      const forts = l.items.filter((i) => i.is_high_potential).length;
      const dansListe = etat.seulLbb ? 0 : (etat.resultats || []).filter((e) => l.parSiret.has(e.siret)).length;
      etatHtml = `<p class="lbb-compte"><b>${nombre(l.items.length)}</b> établissement${l.items.length > 1 ? 's' : ''} ${esc(l.zone.libelle)}, dont <b>${nombre(forts)}</b> à fort potentiel.${!etat.seulLbb && etat.resultats ? ` ${nombre(dansListe)} dans la liste ci-dessous.` : ''}</p>
        ${l.items.length ? `<label class="lbb-case"><input type="checkbox" data-action="lbb-seul"${etat.seulLbb ? ' checked' : ''}>Seulement les entreprises repérées par La Bonne Boîte (classées par potentiel)</label>` : ''}
        ${l.tronque ? '<span class="horaires">Lecture limitée (8 codes ROME et 500 établissements par code au plus) : précisez la zone.</span>' : ''}`;
    }
    // Lot FT3 : lien vers les offres en cours sur francetravail.fr (même zone ; toute l'Aude si aucune zone).
    const offres = motCle() ? lienOffresZone(motCle(), l?.zone || null) : null;
    const offresHtml = offres?.url ? `<div class="lbb-offres">
        <a class="bouton bouton-secondaire bouton-petit" href="${esc(offres.url)}" target="_blank" rel="noopener">${icon('emploi', 16)}Voir les offres en cours</a>
        <span class="horaires">Sur francetravail.fr : recherche « ${esc(motCle())} » ${esc(offres.lieu)}, offres des sites partenaires comprises.${offres.note ? ` ${esc(offres.note)}` : ''} Les offres ne sont pas reliées aux entreprises ci-dessous.</span>
      </div>` : '';
    const dateDonnees = l?.donneesDu ? new Date(l.donneesDu).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).replace(/^1 /, '1er ') : '';
    return `<div class="bloc-lbb">
      <strong>${icon('emploi', 16)}Qui peut recruter pour ce métier ?</strong>
      ${zoneHtml}
      ${etatHtml}
      ${offresHtml}
      ${l?.items?.length ? `<div class="lbb-legende"><span><i style="background:#2E6B3F"></i>Fort potentiel</span><span><i style="background:#8DBE95"></i>Peut recruter</span><span><i style="background:#FFFFFF;border:1.5px dashed #5F665F"></i>Absente de la base d'accomp</span></div>` : ''}
      <span class="horaires">La Bonne Boîte (France Travail) : prévision tirée des embauches passées, pas une offre d'emploi. Utile pour cibler une candidature spontanée.${l?.romes?.length ? ` Codes ROME : ${esc(l.romes.join(', '))}.` : ''}${dateDonnees ? ` Lu le ${esc(dateDonnees)}.` : ''} Pas de transports en commun dans la zone du temps de trajet : voir « Vérifier un trajet » sur chaque fiche.</span>
    </div>`;
  }

  // Potentiel d'embauche (La Bonne Boîte) : pour le métier cherché, et tous métiers (recherche par SIRET).
  function htmlPotentiel(e) {
    const pourMetier = itemLbb(e.siret);
    const p = etat.potentiels.get(e.siret);
    const ligne = (i, qui) => { const n = niveau(i); return `<span class="niveau-lbb">${etiquette(n.cle, n.libelle, scoreTexte(i))}<span class="qui">${esc(qui)}</span></span>`; };
    let tous = '';
    if (!p || p.chargement) tous = '<span>Lecture du potentiel tous métiers…</span>';
    else if (p.erreur) tous = `<span class="message-erreur">${esc(p.erreur)}</span>`;
    else if (p.item) tous = ligne(p.item, 'tous métiers confondus');
    else tous = '<span>Pas signalée par La Bonne Boîte (tous métiers).</span>';
    return `<div class="rubrique rubrique-lbb"><strong>Potentiel d'embauche (La Bonne Boîte)</strong>
      ${pourMetier ? ligne(pourMetier, `pour « ${nomMetier()} »`) : ''}
      ${pourMetier?.proche ? `<span class="niveau-lbb">${etiquette('proche', 'Proche')}<span class="qui">dans la moitié du temps de trajet choisi</span></span>` : ''}
      ${tous}
      <span class="horaires">Prévision de France Travail tirée des embauches passées, pas une offre d'emploi. Le niveau « tous métiers » est notre lecture de la donnée, à confirmer.</span>
    </div>`;
  }

  // Arrêt de car, de bus ou gare à moins de 500 m (à vol d'oiseau).
  function htmlArret(e) {
    const a = etat.arrets.get(e.siret);
    if (!a || a.chargement) return '<div class="rubrique"><strong>Arrêt le plus proche</strong><span>Recherche…</span></div>';
    if (a.erreur) return `<div class="rubrique"><strong>Arrêt le plus proche</strong><span>${esc(a.erreur)}</span></div>`;
    return `<div class="rubrique"><strong>Arrêt le plus proche</strong>
      <span>${a.vide ? `Aucun arrêt de car ou de bus ni gare à moins de ${nombre(RAYON_ARRET_M)} m.` : `${a.type === 'gare' ? 'Gare' : `Arrêt (${esc(a.type)})`} à ${nombre(a.m)} m : ${esc(a.nom)}`}</span>
      <span class="horaires">À vol d'oiseau${e.lat == null ? ", depuis le centre de la commune (position de l'établissement inconnue)" : ''}. Un arrêt proche ne dit rien des horaires : vérifiez avec « Vérifier un trajet ».</span>
    </div>`;
  }

  // Établissement signalé par La Bonne Boîte mais absent de la base Sirene d'accomp.
  function htmlEntrepriseHorsBase(e) {
    const i = e.lbb;
    return `
      ${haut(`<span class="badge" style="background:${COULEUR_ENTREPRISE}">Entreprise</span>`, 'Fermer la fiche')}
      <div><h2>${esc(e.nom)}</h2><span class="sous-titre">${esc(villeDe(e))}${e.departement && e.departement !== '11' ? ` (${esc(i.department || e.departement)})` : ''}</span></div>
      <p class="encadre-alerte"><span>Repérée par La Bonne Boîte, absente de la base d'accomp (${e.departement && e.departement !== '11' ? "hors de l'Aude" : 'diffusion partielle dans Sirene ou établissement récent'}) : informations de France Travail seulement.</span></p>
      ${e.raison_sociale ? `<div class="rubrique"><strong>Raison sociale</strong><span>${esc(e.raison_sociale)}</span></div>` : ''}
      <div class="rubrique"><strong>Activité</strong><span>${i.naf_label ? `${esc(i.naf_label)} <small class="code">${esc(i.naf || '')}</small>` : '[à venir]'}</span></div>
      <div class="rubrique"><strong>Effectif</strong><span>${esc(effectifLbb(i))}</span></div>
      <div class="rubrique rubrique-contacts"><strong>Lieu</strong><span>${esc([i.postcode, i.city].filter(Boolean).join(' '))}</span><button type="button" class="bouton bouton-secondaire bouton-petit bouton-verif-entreprise" data-action="verifier-trajet">${icon('itineraire', 16)}Vérifier un trajet vers cette entreprise</button></div>
      ${htmlPotentiel(e)}
      ${htmlArret(e)}
      <div class="rubrique rubrique-contacts"><strong>Pour aller plus loin</strong>
        <a href="https://annuaire-entreprises.data.gouv.fr/etablissement/${esc(e.siret)}" target="_blank" rel="noopener">Fiche sur l'Annuaire des entreprises</a>
        <a href="https://www.google.com/search?q=${encodeURIComponent(`${e.nom} ${i.city || ''}`)}" target="_blank" rel="noopener">Chercher un site ou un téléphone</a>
        ${lienOffresFiche(e)}
      </div>
      <p class="petite-note">Source : La Bonne Boîte (France Travail). SIRET ${esc(e.siret)}. Pour suivre cet établissement, ajoutez-le à la main dans la page Prospection.</p>
      ${etat.liste ? '<div class="fiche-actions"><button type="button" class="bouton bouton-secondaire" data-action="retour-liste">Retour à la liste</button></div>' : ''}`;
  }

  // Lot FT3 : offres du métier choisi autour de la commune de l'établissement (pas les offres de l'établissement lui-même).
  function lienOffresFiche(e) {
    const code = e.commune_insee || e.lbb?.citycode;
    if (!motCle() || !code) return '';
    const url = lienOffres(motCle(), { insee: code, rayon: RAYON_FICHE });
    return `<a href="${esc(url)}" target="_blank" rel="noopener">Offres « ${esc(motCle())} » à ${RAYON_FICHE} km autour de ${esc(villeDe(e) || 'cette commune')} (francetravail.fr)</a>
        <span class="horaires">Offres du métier dans le secteur, pas forcément de cet établissement.</span>`;
  }

  function htmlEntreprise(e) {
    if (e.hors_base) return htmlEntrepriseHorsBase(e);
    const ville = idx.nomCommune.get(e.commune_insee) || '';
    const b = idx.bassin.get(idx.bassinDeCommune.get(e.commune_insee));
    const recherche = encodeURIComponent(`${e.nom} ${ville}`);
    return `
      ${haut(`<span class="badge" style="background:${COULEUR_ENTREPRISE}">Entreprise</span>`, 'Fermer la fiche')}
      <div><h2>${esc(e.nom)}</h2><span class="sous-titre">${esc(ville)}${b ? ` · ${esc(b.nom_affiche)}` : ''}</span></div>
      ${e.raison_sociale ? `<div class="rubrique"><strong>Raison sociale</strong><span>${esc(e.raison_sociale)}</span></div>` : ''}
      <div class="rubrique"><strong>Activité</strong><span>${e.naf ? `${esc(libelleNaf(e.naf) || e.naf)} <small class="code">${esc(e.naf)}</small>` : '[à venir]'}</span></div>
      <div class="rubrique"><strong>Effectif</strong><span>${esc(effectif(e))}</span></div>
      <div class="rubrique rubrique-contacts"><strong>Adresse</strong><span>${esc(e.adresse || '[à venir]')}</span>${e.lat == null ? '<span class="horaires">Position inconnue : placée au centre de la commune.</span>' : ''}<button type="button" class="bouton bouton-secondaire bouton-petit bouton-verif-entreprise" data-action="verifier-trajet">${icon('itineraire', 16)}Vérifier un trajet vers cette entreprise</button></div>
      <div class="rubrique"><strong>Établissement</strong><span>${e.siege ? 'Siège de l\'entreprise' : 'Établissement secondaire'}${e.ess ? ' · Économie sociale et solidaire' : ''}${e.date_creation ? ` · créé le ${esc(dateFr(e.date_creation))}` : ''}</span></div>
      ${htmlPotentiel(e)}
      ${htmlArret(e)}
      ${htmlCoordonnees(e)}
      ${htmlMetiersSecteur(e, b)}
      <div class="rubrique rubrique-contacts"><strong>Pour aller plus loin</strong>
        <a href="https://annuaire-entreprises.data.gouv.fr/etablissement/${esc(e.siret)}" target="_blank" rel="noopener">Fiche sur l'Annuaire des entreprises</a>
        <a href="https://www.google.com/search?q=${recherche}" target="_blank" rel="noopener">Chercher un site ou un téléphone</a>
        ${lienOffresFiche(e)}
      </div>
      <p class="petite-note">Source : base Sirene (INSEE)${e.date_maj_sirene ? `, mise à jour du ${esc(dateFr(e.date_maj_sirene))}` : ''}. SIRET ${esc(e.siret)}.</p>
      <div class="fiche-actions">
        ${htmlBoutonSuivre(etat.suivis.siret.get(e.siret), etat.erreurSuivi, etat.ajoutSuivi)}
        ${etat.liste ? '<button type="button" class="bouton bouton-secondaire" data-action="retour-liste">Retour à la liste</button>' : ''}
      </div>`;
  }

  // Métiers du BMO du bassin de l'entreprise dont un métier ROME s'exerce dans son secteur (division NAF).
  function htmlMetiersSecteur(e, bassin) {
    if (!etat.liens) return '<div class="rubrique"><strong>Métiers qui recrutent dans ce secteur</strong><span>Chargement…</span></div>';
    const codes = metiersDeActivite(etat.liens, e.naf, e.division);
    const lignes = chiffresBmo(ref, bassin?.code || null);
    const projets = new Map();
    for (const l of ref.bmo) {
      if (bassin && l.bassin_code !== bassin.code) continue;
      if (codes.has(l.metier_code) && l.projets) projets.set(l.metier_code, (projets.get(l.metier_code) || 0) + l.projets);
    }
    const liste = [...projets].sort((a, b) => b[1] - a[1]).slice(0, 6);
    // ROME du métier qui s'exercent dans le secteur de l'entreprise
    const romesDuSecteur = (code) => (etat.liens.metierRomes.get(code) || []).filter((r) => {
      const act = activitesRetenues(etat.liens, r.code);
      return act ? act.some((o) => o.naf === e.naf) : etat.liens.romeDivisions.get(r.code)?.has(e.division);
    });
    const fap = fapChoisi();
    return `<div class="rubrique"><strong>Métiers qui recrutent dans ce secteur</strong>
      ${liste.length ? `<ol class="metiers">${liste.map(([code, n]) => `<li><span>${fap === code ? '<b>' : ''}${esc(metiersBmo.get(code)?.libelle || code)}${fap === code ? '</b>' : ''}<span class="saison">ROME ${esc(romesDuSecteur(code).map((r) => r.code).slice(0, 4).join(', '))}</span></span><span class="nb">${nombre(n)}</span></li>`).join('')}</ol>
      <span class="horaires">Projets de recrutement BMO 2026, ${esc(bassin?.nom_affiche || "toute l'Aude")}. Rapprochement indicatif par les codes ROME (DARES, France Travail) et les activités observées par La Bonne Boîte : l'entreprise n'emploie pas forcément ces métiers.</span>`
      : `<span>Aucun métier du BMO publié pour ce secteur dans ce bassin${lignes.masques ? ' (certains chiffres ne sont pas publiés)' : ''}.</span>`}
    </div>`;
  }

  function htmlCoordonnees(e) {
    if (etat.edition === e.siret) {
      // Après une erreur, on garde ce qui a été tapé.
      const c = etat.brouillon || etat.coordonnees.get(e.siret) || {};
      return `<form class="form-fiche formulaire-fiche" data-action="coordonnees" novalidate>
        <strong class="sur-titre">Coordonnées</strong>
        ${etat.erreurCoord ? `<p class="message-erreur" role="alert">${esc(etat.erreurCoord)}</p>` : ''}
        ${FORMULAIRE.map(([k, l, t, aide]) => `<label class="champ"><span>${esc(l)}</span><input name="${k}" type="${t}" value="${esc(c[k] || '')}" placeholder="${esc(aide)}" maxlength="${k.includes('courriel') ? 200 : k === 'site_web' || k === 'adresse_recrutement' ? 300 : 120}"></label>`).join('')}
        <label class="champ"><span>Note (500 caractères au plus)</span><textarea name="note" rows="3" maxlength="500">${esc(c.note || '')}</textarea></label>
        <p class="petite-note">Le nom et la ligne directe d'une personne sont des données personnelles : notez seulement ce qui sert, et effacez-les quand ils ne servent plus.</p>
        <div class="fiche-actions">
          <button type="submit" class="bouton"${etat.enregistrement ? ' disabled' : ''}>${etat.enregistrement ? 'Enregistrement…' : 'Enregistrer'}</button>
          <button type="button" class="bouton bouton-secondaire" data-action="coord-annuler">Annuler</button>
        </div>
      </form>`;
    }
    const c = etat.coordonnees.get(e.siret);
    if (etat.renseignees.has(e.siret) && !c) return '<div class="rubrique"><strong>Coordonnées</strong><span>Chargement…</span></div>';
    if (!c) {
      return `<div class="rubrique"><strong>Coordonnées</strong><span>Pas de contact dans Sirene.</span>
        <button type="button" class="bouton bouton-secondaire bouton-petit" data-action="coord-modifier">Ajouter les coordonnées</button></div>`;
    }
    const lien = (v, type) => (type === 'tel' ? `<a href="tel:${esc(v.replace(/[^+\d]/g, ''))}">${esc(v)}</a>` : type === 'mail' ? `<a href="mailto:${esc(v)}">${esc(v)}</a>` : `<a href="${esc(v)}" target="_blank" rel="noopener">${esc(v)}</a>`);
    const interlocuteur = [c.interlocuteur_nom, c.interlocuteur_fonction].filter(Boolean).join(', ');
    return `<div class="rubrique rubrique-contacts"><strong>Coordonnées</strong>
      ${c.telephone ? lien(c.telephone, 'tel') : ''}${c.courriel ? lien(c.courriel, 'mail') : ''}${c.site_web ? lien(c.site_web, 'web') : ''}
      ${c.adresse_recrutement ? `<span>Candidatures : ${esc(c.adresse_recrutement)}</span>` : ''}
      ${interlocuteur ? `<span>Interlocuteur : ${esc(interlocuteur)}</span>` : ''}
      ${c.interlocuteur_telephone ? lien(c.interlocuteur_telephone, 'tel') : ''}${c.interlocuteur_courriel ? lien(c.interlocuteur_courriel, 'mail') : ''}
      ${c.note ? `<span class="note-libre">${esc(c.note)}</span>` : ''}
      <span class="horaires">Noté par vous${c.updated_at ? `, mis à jour le ${esc(dateFr(c.updated_at))}` : ''}.</span>
      <div class="fiche-actions">
        <button type="button" class="bouton bouton-secondaire bouton-petit" data-action="coord-modifier">Modifier</button>
        ${etat.effacer
          ? '<button type="button" class="bouton bouton-danger bouton-petit" data-action="coord-effacer-oui">Confirmer l\'effacement</button><button type="button" class="bouton bouton-secondaire bouton-petit" data-action="coord-effacer-non">Garder</button>'
          : '<button type="button" class="bouton bouton-secondaire bouton-petit" data-action="coord-effacer">Effacer</button>'}
      </div>
    </div>`;
  }

  function htmlStructure(s) {
    const t = TYPES[s.type_besoin];
    const ville = idx.nomCommune.get(s.commune_insee) || '';
    return `
      ${haut(`<span class="badge" style="background:${t.color}">${esc(t.label)}</span>`, 'Fermer la fiche')}
      <div><h2>${esc(s.nom)}</h2><span class="sous-titre">${s.categorie ? `${esc(s.categorie)} · ` : ''}${esc(ville)}</span></div>
      <div class="rubrique"><strong>Ce qu'elle apporte</strong><span>${esc(s.apporte || '[à venir]')}</span></div>
      <div class="rubrique rubrique-contacts"><strong>Contacts d'accueil</strong>${[s.adresse, s.telephone_accueil, s.email_accueil].filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join('') || '<span>[à venir]</span>'}</div>
      <p class="petite-note">Pour corriger cette fiche, ouvrez-la dans le thème Structures.</p>
      <div class="fiche-actions">
        ${htmlBoutonSuivre(etat.suivis.structure.get(s.id), etat.erreurSuivi, etat.ajoutSuivi)}
        <a class="bouton bouton-secondaire" href="${lienTheme('structures', etat.bassin)}">Thème Structures</a>
        ${etat.liste ? '<button type="button" class="bouton bouton-secondaire" data-action="retour-liste">Retour à la liste</button>' : ''}
      </div>`;
  }

  function htmlListe() {
    const ent = etat.liste.entreprises.map(entreprise).filter(Boolean);
    const st = etat.liste.structures.map(structure).filter(Boolean);
    const n = ent.length + st.length;
    return `
      ${haut('<span class="sur-titre">Au même endroit</span>', 'Fermer la liste')}
      <h2>${nombre(n)} fiche${n > 1 ? 's' : ''}</h2>
      <ul class="liste-groupe">${st.map(ligneStructure).join('')}${ent.map(ligneEntreprise).join('')}</ul>`;
  }

  function htmlFiche() {
    if (etat.selection) {
      const e = entreprise(etat.selection);
      if (e) return htmlEntreprise(e);
      const s = structure(etat.selection);
      if (s) return htmlStructure(s);
    }
    if (etat.liste) return htmlListe();
    return criteres() ? htmlResultats() : htmlAccueil();
  }

  return {
    html,
    monter(racine) {
      const partenaires = couchePartenaires(ref);
      const cadre = racine.querySelector('#cadre-carte');
      const fiche = racine.querySelector('#fiche');
      const filtres = racine.querySelector('.filtres');
      brancherBarre(racine);
      // Rien n'est affiché tant qu'on n'a rien choisi : on ouvre les critères au départ.
      if (!criteres()) basculerFiltres(racine, filtres, true);
      const page = racine.querySelector('.page-prospection');
      const form = racine.querySelector('form[data-action="chercher"]');
      // Échap ne quitte pas le plein écran pendant la saisie des coordonnées.
      const plein = installerPleinEcran(racine, page, filtres, () => !etat.edition);
      let carte = null;
      let minuterie = null;
      let detruit = false;

      // Structures masquées sauf si un bouton est activé (l'hébergement temporaire reste masqué) :
      // « Toutes les structures » les montre toutes, « Structures d'insertion » seulement celles-là.
      const masques = () => new Set(Object.keys(TYPES).filter((k) => !(etat.structures || etat.siae) || k === 'hebergement'));
      const garder = () => (!etat.structures && etat.siae ? estSiae : null);

      // Commune et métier : champs « tapez les premières lettres » (src/lib/champ-liste.js).
      const champCommune = creerChampListe(racine.querySelector('#p-commune-champ'), {
        id: 'p-commune', libelle: 'Commune', placeholder: 'Commune : tapez les premières lettres',
        videTexte: 'Aucune commune de ce nom dans la zone choisie',
        options: () => communesTriees.filter((c) => !etat.bassin || c.bassin_code === etat.bassin)
          .map((c) => ({ valeur: c.code_insee, libelle: c.nom, detail: idx.bassin.get(c.bassin_code)?.nom_affiche || '' })),
        surChoix: (v) => { etat.commune = v; chercher(); }
      });
      // Propositions du champ « Métier » : familles du BMO d'abord (prioritaires), puis appellations du ROME (lot FT4).
      let optionsMetier = null;
      function listeMetiers() {
        if (optionsMetier) return optionsMetier;
        if (!etat.liens) return [];
        const bmo = [...metiersBmo.values()].filter((m) => etat.liens.metierRomes.get(m.code)?.length)
          .sort((a, b) => a.libelle.localeCompare(b.libelle, 'fr'))
          .map((m) => ({
            valeur: m.code, libelle: m.libelle, prioritaire: true, detail: `Famille de métiers (BMO) · ${nombre(m.projets)} projets d'embauche dans l'Aude`,
            motsCles: [MOTS_CLES[m.code], ...(etat.liens.metierRomes.get(m.code) || []).map((r) => r.libelle)].filter(Boolean).join(' ')
          }));
        const apps = (etat.appellations || []).map((a) => {
          const fap = etat.liens.romeMetiers.get(a.rome)?.[0];
          return { valeur: `a:${a.ogr}`, libelle: a.libelle, detail: `Fiche ROME ${a.rome}${fap && metiersBmo.get(fap) ? ` · ${metiersBmo.get(fap).libelle}` : ''}` };
        });
        const liste = [...bmo, ...apps];
        if (etat.appellations) optionsMetier = liste; // gardée une fois les appellations chargées
        return liste;
      }
      const champMetier = creerChampListe(racine.querySelector('#p-metier-champ'), {
        id: 'p-metier', libelle: 'Métier', placeholder: 'Métier : tapez (ex. cuisinier, maçon)', max: 10,
        videTexte: 'Aucun métier trouvé : essayez un autre mot',
        options: listeMetiers,
        surChoix: (v) => { etat.metier = v; etat.nafExclus = new Set(); etat.elargir = false; chercher(); }
      });
      function remplirCommunes() {
        if (etat.commune && !communesTriees.some((c) => c.code_insee === etat.commune && (!etat.bassin || c.bassin_code === etat.bassin))) etat.commune = '';
        champCommune.definir(etat.commune);
      }
      function remplirMetiers() { champMetier.definir(etat.metier); }
      function remplirNaf() {
        if (!etat.naf) return;
        form.section.innerHTML = '<option value="">Tous les domaines</option>'
          + etat.naf.sections.map((s) => `<option value="${esc(s.code)}"${s.code === etat.section ? ' selected' : ''}>${esc(s.libelle)}</option>`).join('');
        const divisions = etat.naf.divisions.filter((d) => d.parent === etat.section);
        form.division.disabled = !etat.section;
        form.division.innerHTML = `<option value="">${etat.section ? 'Toutes les activités du domaine' : "Activité précise (choisir d'abord un domaine)"}</option>`
          + divisions.map((d) => `<option value="${esc(d.code)}"${d.code === etat.division ? ' selected' : ''}>${esc(d.libelle)}</option>`).join('');
      }

      function construireCarte() {
        carte = creerCarte(cadre, {
          ref,
          marges: () => (MOBILE()
            // Sur téléphone, la feuille du bas couvre une partie de la carte : on cadre au-dessus.
            // (le panneau des filtres, quand il est ouvert, n'est pas compté : il se referme pour voir la carte).
            ? { haut: 90, droite: 16, bas: fiche.classList.contains('zone') ? 70 : Math.min(fiche.offsetHeight, cadre.offsetHeight * 0.45) + 16, gauche: 16 }
            : plein.actif() ? { haut: 80, droite: fiche.offsetWidth + 110, bas: 40, gauche: 40 }
              : { haut: 28, droite: 60, bas: 28, gauche: 28 }),
          surBassin: (code) => choisirBassin(code),
          surEntreprise: (siret) => ouvrir({ selection: siret }),
          surStructure: (id) => ouvrir({ selection: id }),
          surGroupe: (structures, entreprises) => ouvrir({ selection: null, liste: { structures, entreprises } }),
          surSansAccueil: () => {},
          surFond: () => { if (etat.selection || etat.liste) ouvrir({ selection: null, liste: null }); }
        });
        partenaires.attacher(carte); // pastilles des partenaires du suivi de prospection
        carte.zoomer(etat.bassin, false);
      }

      function ouvrir(ch) {
        if (trajet && (ch.selection || ch.liste)) trajet.fermer();
        if ('selection' in ch && ch.selection !== etat.selection) Object.assign(etat, { edition: null, effacer: false, erreurCoord: '', erreurSuivi: '' });
        Object.assign(etat, ch);
        maj();
        fiche.scrollTop = 0;
        const siret = etat.selection;
        const en = siret ? entreprise(siret) : null;
        if (en) { lirePotentiel(en.siret); chercherArrets([en]); }
        if (siret && etat.renseignees.has(siret) && !etat.coordonnees.has(siret)) {
          lireCoordonnees(siret).then((c) => { if (c) etat.coordonnees.set(siret, c); if (!detruit && etat.selection === siret) maj(); })
            .catch((e) => { etat.erreur = `Coordonnées illisibles : ${e.message}`; if (!detruit) maj(); });
        }
      }

      // ---------------------------------------------------------------- La Bonne Boîte (lot FT2)
      let compteurLbb = 0;

      // Potentiel tous métiers d'un établissement (chargé à l'ouverture de sa fiche, gardé 7 jours par la fonction).
      function lirePotentiel(siret) {
        const avant = etat.potentiels.get(siret);
        if (avant && !avant.erreur) return;
        etat.potentiels.set(siret, { chargement: true });
        potentielEtablissement(siret)
          .then((item) => { etat.potentiels.set(siret, { item }); })
          .catch((e) => { etat.potentiels.set(siret, { erreur: `La Bonne Boîte : ${e.message}` }); })
          .finally(() => { if (!detruit && etat.selection === siret) maj(); });
      }

      // Arrêt de car, de bus ou gare à moins de 500 m, pour une liste d'établissements.
      async function chercherArrets(liste) {
        const a_faire = liste.filter((e) => !etat.arrets.has(e.siret));
        if (!a_faire.length) return;
        for (const e of a_faire) etat.arrets.set(e.siret, { chargement: true });
        try {
          for (const e of a_faire) {
            const a = await arretProche(pointDe(e));
            etat.arrets.set(e.siret, a || { vide: true });
          }
        } catch (err) {
          for (const e of a_faire) etat.arrets.set(e.siret, { erreur: `Arrêts illisibles : ${err.message}` });
        }
        if (!detruit) maj();
      }

      // Zone de La Bonne Boîte : temps de trajet, commune (rayon) ou bassin ; null si rien n'est choisi.
      function zoneLbb() {
        if (etat.modeZone === 'trajet') {
          const z = trajet?.zone();
          if (!z) return null;
          const libelle = `à ${z.minutes} min ${z.mode === 'pied' ? 'à pied' : z.mode === 'velo' ? 'à vélo' : `en ${MODES_TRAJET[z.mode].libelle.toLowerCase()}`} ${z.sens === 'arrival' ? 'pour arriver au lieu choisi' : 'du lieu choisi'}`;
          return zoneTrajet(ref, z, libelle);
        }
        if (etat.commune) return zoneCommune(ref, etat.commune, etat.rayon);
        if (etat.bassin) return zoneBassin(ref, idx.bassin.get(etat.bassin));
        return null;
      }

      // Lecture de La Bonne Boîte pour le métier choisi (codes ROME du BMO) et la zone.
      async function chargerLbb(forcer = false) {
        if (!etat.metier || !etat.liens) { compteurLbb++; etat.lbb = null; etat.seulLbb = false; return; }
        const romes = romesChoisis();
        const zone = zoneLbb();
        if (!romes.length || !zone) {
          compteurLbb++;
          etat.lbb = romes.length ? { besoinZone: true } : { sansRome: true, zone }; // zone gardée pour le lien des offres (FT3)
          etat.seulLbb = false;
          majCarte(); maj();
          return;
        }
        const cle = `${etat.metier}|${zone.cle}`;
        if (!forcer && etat.lbb?.cle === cle && !etat.lbb.erreur) return;
        const numero = ++compteurLbb;
        etat.lbb = { cle, zone, romes, chargement: true, avancement: '' };
        maj();
        try {
          const r = await entreprisesQuiRecrutent(romes, zone, {
            surAvancement: (n, t) => { if (numero === compteurLbb && t > 1 && !detruit) { etat.lbb.avancement = `code ROME ${n} sur ${t}`; maj(); } }
          });
          const lignes = r.items.length ? await entreprisesParSirets(r.items.map((i) => i.siret)) : [];
          if (numero !== compteurLbb || detruit) return;
          const enBase = new Map(lignes.map((e) => [e.siret, e]));
          const horsBase = r.items.filter((i) => !enBase.has(i.siret)).map((i) => ({
            siret: i.siret, nom: i.office_name || i.company_name || 'Établissement sans nom',
            raison_sociale: i.company_name && i.company_name !== (i.office_name || i.company_name) ? i.company_name : '',
            commune_insee: i.citycode, ville: i.city, departement: i.department_number,
            lat: i.location?.lat ?? null, lng: i.location?.lon ?? null, naf: i.naf, hors_base: true, lbb: i
          }));
          Object.assign(etat.lbb, { ...r, chargement: false, parSiret: new Map(r.items.map((i) => [i.siret, i])), enBase, horsBase });
          if (!r.items.length) etat.seulLbb = false;
          chercherArrets(listeLbb());
        } catch (e) {
          if (numero !== compteurLbb || detruit) return;
          Object.assign(etat.lbb, { chargement: false, erreur: `La Bonne Boîte ne répond pas : ${e.message}` });
          etat.seulLbb = false;
        }
        majCarte(); maj();
        if (etat.seulLbb) carte.cadrerEntreprises();
        if (zone.type === 'trajet') trajet?.rafraichir();
      }

      // Pastilles des entreprises : liste affichée (+ établissements absents de la base, hors du mode « Seulement… »).
      function majCarte() {
        const base = listeAffichee();
        const liste = etat.seulLbb && lbbPret() ? base : [...base, ...(etat.lbb?.horsBase || [])];
        carte.entreprises(liste.map((e) => {
          const i = itemLbb(e.siret);
          const marques = [i ? (i.is_high_potential ? 'potentiel-fort' : 'potentiel-oui') : '', e.hors_base ? 'hors-base' : ''].filter(Boolean).join(' ');
          return marques ? { ...e, marques } : e;
        }), etat.renseignees);
      }

      async function enregistrer(f) {
        const siret = etat.selection;
        const valeurs = Object.fromEntries(CHAMPS_COORDONNEES.map((k) => [k, f.elements[k]?.value.trim() || '']));
        if (valeurs.site_web && !/^https?:\/\//i.test(valeurs.site_web)) valeurs.site_web = `https://${valeurs.site_web}`;
        const mauvais = ['courriel', 'interlocuteur_courriel'].find((k) => valeurs[k] && !COURRIEL.test(valeurs[k]));
        etat.brouillon = valeurs;
        if (mauvais) { etat.erreurCoord = 'Adresse de courriel incomplète (il manque @ ou le domaine).'; maj(); fiche.querySelector(`[name="${mauvais}"]`)?.focus(); return; }
        if (!Object.values(valeurs).some(Boolean)) { etat.erreurCoord = 'Remplissez au moins un champ.'; return maj(); }
        etat.enregistrement = true; etat.erreurCoord = ''; maj();
        try {
          const ligne = await enregistrerCoordonnees(siret, valeurs, etat.coordonnees.get(siret)?.id || null);
          etat.coordonnees.set(siret, ligne);
          etat.renseignees.add(siret);
          carte.marquerRenseignee(siret, true);
          Object.assign(etat, { edition: null, enregistrement: false, brouillon: null });
        } catch (e) {
          Object.assign(etat, { enregistrement: false, erreurCoord: `Enregistrement impossible : ${e.message}` });
        }
        if (!detruit) maj();
      }

      async function effacer() {
        const siret = etat.selection;
        const c = etat.coordonnees.get(siret);
        if (!c) return;
        try {
          await effacerCoordonnees(c.id);
          etat.coordonnees.delete(siret);
          etat.renseignees.delete(siret);
          carte.marquerRenseignee(siret, false);
          etat.effacer = false;
        } catch (e) {
          etat.erreur = `Effacement impossible : ${e.message}`;
        }
        if (!detruit) maj();
      }

      function maj() {
        synchroniserZoom(racine, etat.bassin);
        racine.querySelectorAll('[data-bassin]').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.bassin || null) === etat.bassin)));
        racine.querySelector('[data-action="structures"]').setAttribute('aria-pressed', String(etat.structures));
        racine.querySelector('[data-action="siae"]').setAttribute('aria-pressed', String(etat.siae));
        majFiltres();
        racine.querySelectorAll('.pilule-theme[href]').forEach((a) => { a.href = lienTheme(new URLSearchParams(a.getAttribute('href').split('?')[1]).get('theme'), etat.bassin); });
        racine.querySelector('#encart-nom').textContent = nomZone();
        const n = listeAffichee().length;
        racine.querySelector('#encart-nb').textContent = !criteres() ? (etat.siae ? `${nombre(nbSiae)} structures d'insertion dans l'Aude · choisissez un métier ou un domaine pour les entreprises` : 'Choisissez une commune, un métier ou un domaine')
          : etat.chargement ? 'Recherche…' : etat.seulLbb && lbbPret() ? `${nombre(n)} entreprise${n > 1 ? 's' : ''} qui peu${n > 1 ? 'vent' : 't'} recruter`
            : `${nombre(n)} entreprise${n > 1 ? 's' : ''} sur la carte`;
        racine.querySelector('#resume-filtres').textContent = [nomZone(), etat.metier ? nomMetier() : '', etat.section ? libelleNaf(etat.division || etat.section) : ''].filter(Boolean).join(' · ');
        fiche.classList.toggle('zone', !criteres() && !etat.selection && !etat.liste);
        fiche.classList.toggle('resultats', criteres() && !etat.selection && !etat.liste);
        fiche.innerHTML = htmlFiche();
        carte.filtrer(masques(), etat.selection, false, garder());
      }

      // Onglets « Quoi ? », boutons de taille et étiquettes « Vos choix ».
      function majFiltres() {
        racine.querySelectorAll('[data-action="quoi"]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.valeur === etat.quoi)));
        racine.querySelector('.quoi-metier').hidden = etat.quoi !== 'metier';
        racine.querySelector('.quoi-secteur').hidden = etat.quoi !== 'secteur';
        racine.querySelectorAll('[data-action="taille"]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.valeur === etat.taille)));
        const choix = [];
        if (etat.bassin) choix.push(['bassin', `Bassin : ${idx.bassin.get(etat.bassin)?.nom_affiche || ''}`]);
        if (etat.commune) choix.push(['commune', `Commune : ${idx.nomCommune.get(etat.commune) || ''}`]);
        if (etat.metier) choix.push(['metier', `Métier : ${nomMetier()}`]);
        if (etat.section) choix.push(['section', `Domaine : ${libelleNaf(etat.section)}`]);
        if (etat.division) choix.push(['division', `Activité : ${libelleNaf(etat.division)}`]);
        if (etat.taille) choix.push(['taille', `${etat.taille} salariés et +`]);
        if (etat.texte.length >= 3) choix.push(['texte', `Nom : « ${etat.texte} »`]);
        if (etat.inconnus) choix.push(['inconnus', 'Avec effectif non connu']);
        if (etat.siae) choix.push(['siae', "Structures d'insertion"]);
        if (etat.structures) choix.push(['structures', 'Toutes les structures']);
        racine.querySelector('#resume-choix').innerHTML = choix.length
          ? `<span class="resume-choix-titre">Vos choix :</span>${choix.map(([cle, texte]) => `<button type="button" class="etiquette-choix" data-action="retirer-choix" data-valeur="${cle}" aria-label="Retirer : ${esc(texte)}"><span>${esc(texte)}</span>${icon('fermer', 14)}</button>`).join('')}${choix.length > 1 ? '<button type="button" class="lien-tout-effacer" data-action="tout-effacer">Tout effacer</button>' : ''}`
          : '';
      }

      // Retire un choix (étiquette ×) ; renvoie vrai s'il faut relancer la recherche.
      function retirerChoix(cle) {
        if (cle === 'bassin') { choisirBassin(''); return false; }
        if (cle === 'commune') { etat.commune = ''; champCommune.definir(''); }
        if (cle === 'metier') { etat.metier = ''; etat.nafExclus = new Set(); etat.elargir = false; champMetier.definir(''); }
        if (cle === 'section') { etat.section = ''; etat.division = ''; remplirNaf(); }
        if (cle === 'division') { etat.division = ''; remplirNaf(); }
        if (cle === 'taille') etat.taille = '';
        if (cle === 'texte') { etat.texte = ''; form.texte.value = ''; }
        if (cle === 'inconnus') { etat.inconnus = false; form.inconnus.checked = false; }
        if (cle === 'siae') { etat.siae = false; maj(); return false; }
        if (cle === 'structures') { etat.structures = false; maj(); return false; }
        return true;
      }

      async function chercher() {
        const numero = ++etat.recherche;
        Object.assign(etat, { selection: null, liste: null, affichees: PAR_PAGE, erreur: '' });
        if (!criteres()) {
          etat.resultats = null; etat.total = 0; etat.chargement = false;
          chargerLbb();
          carte.entreprises([]);
          return maj();
        }
        etat.chargement = true; maj();
        const communes = etat.commune ? [etat.commune] : etat.bassin ? ref.communes.filter((c) => c.bassin_code === etat.bassin).map((c) => c.code_insee) : null;
        try {
          if (etat.metier && !etat.liens) etat.liens = await chargerLiensMetiers();
          chargerLbb(); // en parallèle de la recherche Sirene ; ne relit rien si le métier et la zone n'ont pas changé
          const sm = etat.metier ? secteursChoisis() : null;
          const nafs = sm ? [...sm.nafs.keys()].filter((n) => !etat.nafExclus.has(n)) : null;
          const divisions = sm ? [...sm.divisions.keys()] : null;
          const r = await chercherEntreprises({ communes, nafs, divisions, section: etat.section, division: etat.division, taille: etat.taille, inconnus: etat.inconnus, texte: etat.texte.length >= 3 ? etat.texte : '' });
          if (numero !== etat.recherche || detruit) return; // une recherche plus récente est en cours
          Object.assign(etat, { resultats: r.lignes, total: r.total, chargement: false });
          majCarte();
          maj();
          carte.cadrerEntreprises();
        } catch (e) {
          if (numero !== etat.recherche || detruit) return;
          Object.assign(etat, { resultats: [], total: 0, chargement: false, erreur: `Recherche impossible : ${e.message}` });
          majCarte();
          maj();
        }
      }

      function choisirBassin(code) {
        etat.bassin = code || null;
        remplirCommunes();
        carte.zoomer(etat.bassin);
        chercher();
      }

      const surClic = (e) => {
        const b = e.target.closest('[data-bassin]');
        if (b) return choisirBassin(b.dataset.bassin);
        const en = e.target.closest('[data-entreprise]');
        if (en) { ouvrir({ selection: en.dataset.entreprise }); carte.montrer(en.dataset.entreprise); return; }
        const st = e.target.closest('[data-structure]');
        if (st) return ouvrir({ selection: st.dataset.structure });
        const a = e.target.closest('[data-action]');
        if (!a) return;
        const action = a.dataset.action;
        if (action === 'fermer') return ouvrir(etat.selection && etat.liste ? { selection: null } : { selection: null, liste: null });
        if (action === 'retour-liste') return ouvrir({ selection: null });
        if (action === 'verifier-trajet') {
          // Lieu de travail = position de l'établissement (ou centre de la commune si elle est inconnue).
          const en = entreprise(etat.selection);
          if (!en || !trajet) return;
          const ville = villeDe(en);
          const point = en.lat != null ? { lat: Number(en.lat), lng: Number(en.lng) } : centreCommune(en.commune_insee);
          if (point) trajet.verifierVers(point, `${en.nom}${ville ? `, ${ville}` : ''}${en.lat == null ? ' (centre de la commune)' : ''}`);
          return;
        }
        if (action === 'suivre') return suivre();
        if (action === 'quoi') {
          const v = a.dataset.valeur === 'secteur' ? 'secteur' : 'metier';
          if (v === etat.quoi) return;
          etat.quoi = v;
          // Un seul mode à la fois : on retire le critère de l'autre onglet pour ne rien laisser de caché.
          const avait = v === 'secteur' ? Boolean(etat.metier) : Boolean(etat.section || etat.division);
          if (v === 'secteur') { etat.metier = ''; champMetier.definir(''); } else { etat.section = ''; etat.division = ''; remplirNaf(); }
          return avait ? chercher() : maj();
        }
        if (action === 'taille') { etat.taille = a.dataset.valeur || ''; return chercher(); }
        if (action === 'activite') {
          const naf = a.dataset.valeur;
          if (etat.nafExclus.has(naf)) etat.nafExclus.delete(naf); else etat.nafExclus.add(naf);
          return chercher();
        }
        if (action === 'remettre-activites') { etat.nafExclus = new Set(); return chercher(); }
        if (action === 'elargir') { etat.elargir = !etat.elargir; return chercher(); }
        if (action === 'apprendre' || action === 'apprendre-tout') return apprendre(action === 'apprendre-tout');
        if (action === 'apprendre-arreter') { if (etat.apprentissage) etat.apprentissage.arret = true; return maj(); }
        if (action === 'retirer-choix') { if (retirerChoix(a.dataset.valeur)) chercher(); return; }
        if (action === 'tout-effacer') {
          ['commune', 'metier', 'section', 'taille', 'texte', 'inconnus'].forEach(retirerChoix);
          etat.siae = false; etat.structures = false;
          if (etat.bassin) return choisirBassin('');
          return chercher();
        }
        if (action === 'lbb-rayon') { etat.rayon = Number(a.dataset.valeur) || RAYON_DEFAUT; return chargerLbb(); }
        if (action === 'lbb-mode') { etat.modeZone = a.dataset.valeur === 'trajet' ? 'trajet' : 'rayon'; return chargerLbb(); }
        if (action === 'lbb-reessayer') return chargerLbb(true);
        if (action === 'lbb-seul') {
          etat.seulLbb = a.checked && lbbPret();
          etat.affichees = PAR_PAGE;
          majCarte(); maj();
          if (listeAffichee().length) carte.cadrerEntreprises();
          return;
        }
        if (action === 'plus') { etat.affichees += PAR_PAGE; return maj(); }
        if (action === 'coord-modifier') { Object.assign(etat, { edition: etat.selection, effacer: false, erreurCoord: '', brouillon: null }); maj(); fiche.querySelector('input')?.focus(); return; }
        if (action === 'coord-annuler') { Object.assign(etat, { edition: null, erreurCoord: '', brouillon: null }); return maj(); }
        if (action === 'coord-effacer') { etat.effacer = true; return maj(); }
        if (action === 'coord-effacer-non') { etat.effacer = false; return maj(); }
        if (action === 'coord-effacer-oui') return effacer();
        if (action === 'structures') { etat.structures = !etat.structures; return maj(); }
        if (action === 'siae') { etat.siae = !etat.siae; return maj(); }
        if (action === 'toute-aude') return choisirBassin(null);
        if (action === 'plein-ecran') {
          plein.basculer();
          // Recadrer une fois la page redimensionnée : la liste couvre la droite de la carte en plein écran.
          setTimeout(() => { if (!detruit) { if (etat.resultats?.length) carte.cadrerEntreprises(); else carte.zoomer(etat.bassin); } }, 400);
          return;
        }
        if (action === 'filtres') {
          basculerFiltres(racine, filtres);
        }
      };
      // Lot FT4 : apprentissage des activités (La Bonne Boîte sur toute l'Aude, code ROME par code ROME).
      async function apprendre(tout) {
        if (!etat.liens || etat.apprentissage?.enCours) return;
        const a = etatApprentissage(etat.liens);
        const romes = tout ? a.romes : a.romes.filter((r) => !etat.liens.romeNafs.has(r));
        if (!romes.length) return;
        etat.apprentissage = { enCours: true, n: 0, total: romes.length, code: '', arret: false };
        maj();
        let resultat;
        try {
          resultat = await apprendreActivites(ref, romes, {
            surAvancement: (n, total, code) => { Object.assign(etat.apprentissage, { n, total, code }); if (!detruit && !criteres()) maj(); },
            arreter: () => detruit || etat.apprentissage?.arret
          });
        } catch (e) {
          resultat = { fini: false, faits: 0, appels: 0, etablissements: 0, erreurs: [e.message] };
        }
        if (detruit) return;
        oublierLiensMetiers();
        try { etat.liens = await chargerLiensMetiers(); } catch { /* on garde les liens précédents */ }
        optionsMetier = null;
        etat.apprentissage = { enCours: false, resultat };
        if (detruit) return;
        if (etat.metier) chercher(); else maj();
      }

      // « Suivre » : ajoute l'entreprise ou la structure ouverte au suivi de la prospection.
      async function suivre() {
        const en = entreprise(etat.selection);
        const st = en ? null : structure(etat.selection);
        if ((!en && !st) || etat.ajoutSuivi || en?.hors_base) return;
        Object.assign(etat, { ajoutSuivi: true, erreurSuivi: '' }); maj();
        try {
          const l = en
            ? await suivreDepuisCarte({ type_contact: 'entreprise', siret: en.siret, nom: en.nom, commune_insee: en.commune_insee, secteur: libelleNaf(en.naf) || null })
            : await suivreDepuisCarte({ type_contact: typeDeStructure(st), structure_id: st.id, nom: st.nom, commune_insee: st.commune_insee, secteur: st.categorie || null });
          if (en) etat.suivis.siret.set(en.siret, l); else etat.suivis.structure.set(st.id, l);
        } catch (e) { etat.erreurSuivi = e.message; }
        etat.ajoutSuivi = false;
        if (!detruit) maj();
      }
      const surChangement = (e) => {
        const f = e.target;
        if (!form.contains(f)) return; // les champs de la fiche ne relancent pas la recherche
        if (!f.name || f.name === 'texte') return; // champs « tapez les lettres » : voir creerChampListe ; le nom : voir surSaisie
        if (f.name === 'section') { etat.section = f.value; etat.division = ''; remplirNaf(); }
        if (f.name === 'division') etat.division = f.value;
        if (f.name === 'inconnus') etat.inconnus = f.checked;
        chercher();
      };
      const surSaisie = (e) => {
        if (e.target.name !== 'texte' || !form.contains(e.target)) return;
        clearTimeout(minuterie);
        minuterie = setTimeout(() => {
          const t = e.target.value.trim();
          const avant = etat.texte.length >= 3 ? etat.texte : '';
          etat.texte = t;
          if ((t.length >= 3 ? t : '') !== avant) chercher();
        }, 400);
      };
      const surEnvoi = (e) => {
        if (e.target === form) e.preventDefault();
        if (e.target.matches('form[data-action="coordonnees"]')) { e.preventDefault(); enregistrer(e.target); }
      };

      racine.addEventListener('click', surClic);
      racine.addEventListener('change', surChangement);
      racine.addEventListener('input', surSaisie);
      racine.addEventListener('submit', surEnvoi);
      remplirCommunes();
      construireCarte();
      // Temps de trajet : entreprises (effectif connu) par commune, structures d'insertion et bassins BMO de la zone.
      let entreprisesZone = new Map();
      trajet = installerOutilsCarte({
        cadre, carte: () => carte, ref,
        infoCommune: (code) => (entreprisesZone.has(code) ? `${nombre(entreprisesZone.get(code))} entr.` : ''),
        resume: async (zone, communes) => {
          // Nouvelle zone et La Bonne Boîte réglée sur le temps de trajet : nouvelle lecture.
          if (etat.metier && etat.modeZone === 'trajet' && etat.lbb?.zone?.zoneObjet !== zone) chargerLbb();
          entreprisesZone = await compterEntreprisesParCommunes(communes.map((c) => c.code));
          const total = [...entreprisesZone.values()].reduce((a, b) => a + b, 0);
          const siae = ref.structures.filter((x) => estSiae(x) && !x.fermee && x.lat != null && dansZone(zone.exterieure, Number(x.lng), Number(x.lat))).length;
          const codesBassins = [...new Set(communes.map((c) => idx.bassinDeCommune.get(c.code)).filter(Boolean))];
          return `
            <div class="chiffres">
              <div class="ligne"><span>Entreprises (1 salarié et plus) des communes</span><strong>${nombre(total)}</strong></div>
              <div class="ligne"><span>Structures d'insertion dans la zone</span><strong>${nombre(siae)}</strong></div>
              ${etat.lbb?.items && etat.lbb.zone?.zoneObjet === zone ? `<div class="ligne"><span>Peuvent recruter : ${esc(nomMetier())} (La Bonne Boîte)</span><strong>${nombre(etat.lbb.items.length)}</strong></div>
              <div class="ligne"><span>dont fort potentiel</span><strong>${nombre(etat.lbb.items.filter((i) => i.is_high_potential).length)}</strong></div>` : ''}
            </div>
            ${etat.metier && etat.modeZone !== 'trajet' ? '<p class="petite-note">Pour voir les entreprises qui peuvent recruter dans cette zone : thème Emploi, bloc « Qui peut recruter pour ce métier ? », bouton « Zone du temps de trajet ».</p>' : ''}
            ${codesBassins.length ? `<div class="rubrique"><strong>Bassins BMO touchés</strong><span>${codesBassins.map((b) => `<a href="${lienTheme('emploi', b)}">${esc(idx.bassin.get(b)?.nom_affiche || b)}</a>`).join(' · ')}</span></div>` : ''}`;
        }
      });
      maj();

      chargerNaf().then((naf) => { etat.naf = naf; remplirNaf(); if (!detruit) maj(); })
        .catch((e) => { etat.erreur = `Nomenclature indisponible : ${e.message}. Le script 09 a-t-il été lancé ?`; if (!detruit) maj(); });
      chargerLiensMetiers().then((l) => { etat.liens = l; optionsMetier = null; remplirMetiers(); if (!detruit) { maj(); if (etat.metier) chercher(); } })
        .catch((e) => { etat.erreur = `Lien métiers indisponible : ${e.message}. Le script 11 a-t-il été lancé ?`; if (!detruit) maj(); });
      // Appellations du ROME (lot FT4) : fichier public chargé en arrière-plan, sans bloquer la page.
      chargerAppellations().then((liste) => {
        etat.appellations = liste;
        etat.appParOgr = new Map(liste.map((a) => [a.ogr, a]));
        optionsMetier = null;
      }).catch(() => { /* le champ garde les familles du BMO */ });
      siretsRenseignes().then((s) => { etat.renseignees = s; if (!detruit && etat.resultats) { majCarte(); maj(); } })
        .catch(() => {});
      clesSuivies().then((c) => { etat.suivis = c; if (!detruit && etat.selection) maj(); }).catch(() => {});
      compterEntreprises().then((c) => { etat.comptes = c; if (!detruit && !criteres()) maj(); })
        .catch(() => { etat.comptes = { lot1: 0, lot2: 0 }; if (!detruit) maj(); });

      return () => {
        detruit = true;
        clearTimeout(minuterie);
        racine.removeEventListener('click', surClic);
        racine.removeEventListener('change', surChangement);
        racine.removeEventListener('input', surSaisie);
        racine.removeEventListener('submit', surEnvoi);
        trajet.detruire();
        plein.detruire();
        partenaires.detruire();
        carte.detruire();
      };
    }
  };
}

