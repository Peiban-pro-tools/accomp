// Carte, thème « Emploi » (le suivi des contacts est dans la page Prospection, src/views/suivi.js) : entreprises de l'Aude (base Sirene),
// structures d'insertion par l'activité économique et métiers qui recrutent (BMO).
// Rien n'est affiché tant qu'on n'a pas choisi un secteur, une commune ou un nom.
import { icon, TYPES } from '../lib/icons.js';
import { esc, nombre, index, chiffresBmo } from '../lib/outils.js';
import { creerCarte, COULEUR_ENTREPRISE, centreCommune } from '../lib/carte.js';
import { chargerNaf, chercherEntreprises, compterEntreprises, compterEntreprisesParCommunes, chargerLiensMetiers, siretsRenseignes, lireCoordonnees, enregistrerCoordonnees, effacerCoordonnees, CHAMPS_COORDONNEES } from '../lib/db.js';
import { couchePartenaires } from '../lib/couche-partenaires.js';
import { installerPleinEcran } from '../lib/plein-ecran.js';
import { dansZone } from '../lib/trajet.js';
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
// « 1er juillet 2026 » et non « 1 juillet 2026 »
const dateFr = (d) => (d ? new Date(String(d).slice(0, 10) + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).replace(/^1 /, '1er ') : '');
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
  // Métiers du BMO (code → libellé, projets dans toute l'Aude), pour le filtre « Métier ».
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
    suivis: { siret: new Map(), structure: new Map() }, erreurSuivi: '', ajoutSuivi: false
  };

  const nbSiae = ref.structures.filter(estSiae).length;

  const html = `
    <main class="contenu page-carte page-prospection" id="contenu">
      <header class="entete-carte">
        <h1>Carte</h1>
        <span class="mention">Entreprises : base Sirene (INSEE) · limites des bassins provisoires</span>
      </header>
      <div class="filtres">
        ${barreCarte('emploi', etat.bassin, bassins)}
        <div class="panneau-filtres">
          <div class="filtre-ligne ligne-zoom" role="group" aria-label="Zone">
            <span class="filtre-libelle">Zone</span>
            <button type="button" class="pilule pilule-zoom" data-bassin="">Toute l'Aude</button>
            ${bassins.map((b) => `<button type="button" class="pilule pilule-zoom" data-bassin="${esc(b.code)}">${esc(b.nom_affiche)}</button>`).join('')}
          </div>
          <form class="filtre-ligne filtres-prospection" data-action="chercher" role="search" aria-label="Rechercher des entreprises">
            <span class="filtre-libelle">Chercher</span>
            <label class="choix"><span class="visuellement-cache">Commune</span><select name="commune" id="p-commune"></select></label>
            <label class="choix"><span class="visuellement-cache">Métier qui recrute (BMO)</span><select name="metier" id="p-metier"><option value="">Tous les métiers (BMO)</option></select></label>
            <label class="choix"><span class="visuellement-cache">Secteur</span><select name="section" id="p-section"><option value="">Tous les secteurs</option></select></label>
            <label class="choix"><span class="visuellement-cache">Activité</span><select name="division" id="p-division" disabled><option value="">Toutes les activités</option></select></label>
            <label class="choix"><span class="visuellement-cache">Taille</span>
              <select name="taille" id="p-taille">
                <option value="">Toutes tailles (1 salarié et plus)</option>
                <option value="10">10 salariés et plus</option>
                <option value="50">50 salariés et plus</option>
              </select>
            </label>
            <label class="choix choix-texte"><span class="visuellement-cache">Nom de l'entreprise</span><input name="texte" id="p-texte" type="search" placeholder="Nom (3 lettres au moins)" autocomplete="off"></label>
            <label class="case-filtre"><input type="checkbox" name="inconnus" id="p-inconnus">Avec les employeurs à effectif non connu</label>
            <button type="button" class="pilule pilule-structures" data-action="siae" aria-pressed="false" title="Chantiers d'insertion (ACI), entreprises d'insertion (EI), intérim d'insertion (ETTI), associations intermédiaires (AI), GEIQ">${icon('emploi', 16)}Structures d'insertion (${nombre(nbSiae)})</button>
            <button type="button" class="pilule pilule-structures" data-action="structures" aria-pressed="false">${icon('passerelles', 16)}Afficher aussi les structures</button>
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
  const entreprise = (siret) => etat.resultats?.find((e) => e.siret === siret);
  const structure = (id) => ref.structures.find((s) => s.id === id);
  const libelleNaf = (code) => (code && etat.naf?.libelle.get(code)) || '';
  const haut = (gauche, libelle) => `
    <span class="poignee" aria-hidden="true"></span>
    <div class="fiche-haut">${gauche}<button type="button" class="bouton-fermer" data-action="fermer" aria-label="${esc(libelle)}">${icon('fermer', 16)}</button></div>`;
  const ligneEntreprise = (e) => `<li><button type="button" data-entreprise="${esc(e.siret)}"><span class="rond" style="background:${COULEUR_ENTREPRISE}">${icon('entreprise', 14)}</span><span>${esc(e.nom)}<small>${esc([idx.nomCommune.get(e.commune_insee), effectif(e)].filter(Boolean).join(' · '))}</small></span></button></li>`;
  const ligneStructure = (s) => `<li><button type="button" data-structure="${esc(s.id)}"><span class="rond" style="background:${TYPES[s.type_besoin].color}">${icon(s.type_besoin, 14)}</span><span>${esc(s.nom)}${s.categorie ? `<small>${esc(s.categorie)}</small>` : ''}</span></button></li>`;

  function htmlAccueil() {
    const c = etat.comptes;
    return `
      <span class="sur-titre">Thème Emploi</span>
      <h2>Trouver des entreprises</h2>
      ${etat.erreur ? `<p class="message-erreur" role="alert">${esc(etat.erreur)}</p>` : ''}
      <p class="aide">Choisissez un secteur, une commune ou tapez un nom : les entreprises s'affichent alors sur la carte et dans la liste.</p>
      <div class="chiffres">
        <div class="ligne"><span>Effectif connu (1 salarié et plus)</span><strong>${c ? nombre(c.lot1) : '…'}</strong></div>
        <div class="ligne"><span>Employeurs à effectif non connu</span><strong>${c ? (c.lot2 ? nombre(c.lot2) : '[à venir]') : '…'}</strong></div>
      </div>
      <p class="petite-note">Établissements actifs de l'Aude, base Sirene de l'INSEE. Les intérims et les auto-écoles sont dans les structures (bouton « Afficher aussi les structures »). Les établissements en diffusion partielle ne sont pas repris.</p>
      <p class="aide">Le bouton « Structures d'insertion » montre les chantiers et entreprises d'insertion, l'intérim d'insertion, les associations intermédiaires et les GEIQ, sans recherche préalable.</p>
      <div class="rubrique"><strong>Métiers qui recrutent</strong><span>Choisissez un métier dans le filtre « Métier (BMO) » : la recherche montre les entreprises des secteurs où il s'exerce. La fiche d'une entreprise indique aussi les métiers qui recrutent dans son secteur (rapprochement indicatif).</span></div>`;
  }

  function htmlResultats() {
    if (etat.chargement) return `<span class="sur-titre">${esc(nomZone())}</span><h2>Recherche…</h2><p class="aide">Lecture des entreprises.</p>`;
    const r = etat.resultats || [];
    const reparti = GROUPES_TAILLE.map((g) => ({ ...g, n: r.filter((e) => g.codes.includes(e.tranche_effectif)).length }));
    const inconnus = r.filter((e) => !e.tranche_effectif).length;
    const secteur = [etat.metier ? metiersBmo.get(etat.metier)?.libelle : '', etat.division ? libelleNaf(etat.division) : etat.section ? libelleNaf(etat.section) : ''].filter(Boolean).join(' · ');
    return `
      <span class="sur-titre">${esc(nomZone())}${secteur ? ` · ${esc(secteur)}` : ''}</span>
      <h2>${nombre(etat.total)} entreprise${etat.total > 1 ? 's' : ''}</h2>
      ${etat.erreur ? `<p class="message-erreur" role="alert">${esc(etat.erreur)}</p>` : ''}
      ${etat.total > r.length ? `<p class="encadre-alerte"><span>Seules les ${nombre(r.length)} premières (les plus grandes) sont sur la carte : précisez la commune ou l'activité.</span></p>` : ''}
      ${r.length ? `<div class="chiffres">
        ${reparti.map((g) => `<div class="ligne"><span>${esc(g.libelle)}</span><strong>${nombre(g.n)}</strong></div>`).join('')}
        ${inconnus ? `<div class="ligne"><span>Effectif non connu</span><strong>${nombre(inconnus)}</strong></div>` : ''}
      </div>` : '<p class="aide">Aucune entreprise ne correspond. Élargissez la zone ou le secteur.</p>'}
      <ul class="liste-groupe">${r.slice(0, etat.affichees).map(ligneEntreprise).join('')}</ul>
      ${r.length > etat.affichees ? `<button type="button" class="bouton bouton-secondaire bouton-petit" data-action="plus">Afficher ${nombre(Math.min(PAR_PAGE, r.length - etat.affichees))} de plus</button>` : ''}
      ${etat.metier ? `<p class="petite-note">Métier « ${esc(metiersBmo.get(etat.metier)?.libelle)} » : entreprises des secteurs où s'exercent ses métiers ROME (${esc((etat.liens?.metierRomes.get(etat.metier) || []).map((r) => r.code).join(', '))}). Rapprochement indicatif : une entreprise du secteur n'emploie pas forcément ce métier.</p>` : ''}
      <p class="petite-note">Classées de la plus grande à la plus petite. Source : base Sirene (INSEE). Effectif = tranche déclarée, souvent de l'année n-2.</p>`;
  }

  function htmlEntreprise(e) {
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
      ${htmlCoordonnees(e)}
      ${htmlMetiersSecteur(e, b)}
      <div class="rubrique rubrique-contacts"><strong>Pour aller plus loin</strong>
        <a href="https://annuaire-entreprises.data.gouv.fr/etablissement/${esc(e.siret)}" target="_blank" rel="noopener">Fiche sur l'Annuaire des entreprises</a>
        <a href="https://www.google.com/search?q=${recherche}" target="_blank" rel="noopener">Chercher un site ou un téléphone</a>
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
    const codes = etat.liens.divisionMetiers.get(e.division) || new Set();
    const lignes = chiffresBmo(ref, bassin?.code || null);
    const projets = new Map();
    for (const l of ref.bmo) {
      if (bassin && l.bassin_code !== bassin.code) continue;
      if (codes.has(l.metier_code) && l.projets) projets.set(l.metier_code, (projets.get(l.metier_code) || 0) + l.projets);
    }
    const liste = [...projets].sort((a, b) => b[1] - a[1]).slice(0, 6);
    // ROME du métier qui s'exercent dans le secteur de l'entreprise
    const romesDuSecteur = (code) => (etat.liens.metierRomes.get(code) || []).filter((r) => etat.liens.romeDivisions.get(r.code)?.has(e.division));
    return `<div class="rubrique"><strong>Métiers qui recrutent dans ce secteur</strong>
      ${liste.length ? `<ol class="metiers">${liste.map(([code, n]) => `<li><span>${etat.metier === code ? '<b>' : ''}${esc(metiersBmo.get(code)?.libelle || code)}${etat.metier === code ? '</b>' : ''}<span class="saison">ROME ${esc(romesDuSecteur(code).map((r) => r.code).slice(0, 4).join(', '))}</span></span><span class="nb">${nombre(n)}</span></li>`).join('')}</ol>
      <span class="horaires">Projets de recrutement BMO 2026, ${esc(bassin?.nom_affiche || "toute l'Aude")}. Rapprochement indicatif par les codes ROME (DARES, France Travail) : l'entreprise n'emploie pas forcément ces métiers.</span>`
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
      let trajet = null;
      let minuterie = null;
      let detruit = false;

      // Structures masquées sauf si un bouton est activé (l'hébergement temporaire reste masqué) :
      // « Afficher aussi les structures » les montre toutes, « Structures d'insertion » seulement celles-là.
      const masques = () => new Set(Object.keys(TYPES).filter((k) => !(etat.structures || etat.siae) || k === 'hebergement'));
      const garder = () => (!etat.structures && etat.siae ? estSiae : null);

      function remplirCommunes() {
        const liste = communesTriees.filter((c) => !etat.bassin || c.bassin_code === etat.bassin);
        if (etat.commune && !liste.some((c) => c.code_insee === etat.commune)) etat.commune = '';
        form.commune.innerHTML = '<option value="">Toutes les communes</option>'
          + liste.map((c) => `<option value="${esc(c.code_insee)}"${c.code_insee === etat.commune ? ' selected' : ''}>${esc(c.nom)}</option>`).join('');
      }
      function remplirMetiers() {
        const avecLien = [...metiersBmo.values()].filter((m) => etat.liens?.metierDivisions.get(m.code)?.size)
          .sort((a, b) => a.libelle.localeCompare(b.libelle, 'fr'));
        form.metier.innerHTML = '<option value="">Tous les métiers (BMO)</option>'
          + avecLien.map((m) => `<option value="${esc(m.code)}"${m.code === etat.metier ? ' selected' : ''}>${esc(m.libelle)} (${nombre(m.projets)} projets)</option>`).join('');
      }
      function remplirNaf() {
        if (!etat.naf) return;
        form.section.innerHTML = '<option value="">Tous les secteurs</option>'
          + etat.naf.sections.map((s) => `<option value="${esc(s.code)}"${s.code === etat.section ? ' selected' : ''}>${esc(s.libelle)}</option>`).join('');
        const divisions = etat.naf.divisions.filter((d) => d.parent === etat.section);
        form.division.disabled = !etat.section;
        form.division.innerHTML = '<option value="">Toutes les activités</option>'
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
        if (siret && etat.renseignees.has(siret) && !etat.coordonnees.has(siret)) {
          lireCoordonnees(siret).then((c) => { if (c) etat.coordonnees.set(siret, c); if (!detruit && etat.selection === siret) maj(); })
            .catch((e) => { etat.erreur = `Coordonnées illisibles : ${e.message}`; if (!detruit) maj(); });
        }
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
        racine.querySelectorAll('.pilule-theme[href]').forEach((a) => { a.href = lienTheme(new URLSearchParams(a.getAttribute('href').split('?')[1]).get('theme'), etat.bassin); });
        racine.querySelector('#encart-nom').textContent = nomZone();
        const n = etat.resultats?.length || 0;
        racine.querySelector('#encart-nb').textContent = !criteres() ? (etat.siae ? `${nombre(nbSiae)} structures d'insertion dans l'Aude · choisissez un secteur pour les entreprises` : 'Choisissez un secteur ou une commune')
          : etat.chargement ? 'Recherche…' : `${nombre(n)} entreprise${n > 1 ? 's' : ''} sur la carte`;
        racine.querySelector('#resume-filtres').textContent = [nomZone(), etat.metier ? metiersBmo.get(etat.metier)?.libelle : '', etat.section ? libelleNaf(etat.division || etat.section) : ''].filter(Boolean).join(' · ');
        fiche.classList.toggle('zone', !criteres() && !etat.selection && !etat.liste);
        fiche.classList.toggle('resultats', criteres() && !etat.selection && !etat.liste);
        fiche.innerHTML = htmlFiche();
        carte.filtrer(masques(), etat.selection, false, garder());
      }

      async function chercher() {
        const numero = ++etat.recherche;
        Object.assign(etat, { selection: null, liste: null, affichees: PAR_PAGE, erreur: '' });
        if (!criteres()) {
          etat.resultats = null; etat.total = 0; etat.chargement = false;
          carte.entreprises([]);
          return maj();
        }
        etat.chargement = true; maj();
        const communes = etat.commune ? [etat.commune] : etat.bassin ? ref.communes.filter((c) => c.bassin_code === etat.bassin).map((c) => c.code_insee) : null;
        try {
          if (etat.metier && !etat.liens) etat.liens = await chargerLiensMetiers();
          const divisions = etat.metier ? [...(etat.liens.metierDivisions.get(etat.metier) || [])] : null;
          const r = await chercherEntreprises({ communes, divisions, section: etat.section, division: etat.division, taille: etat.taille, inconnus: etat.inconnus, texte: etat.texte.length >= 3 ? etat.texte : '' });
          if (numero !== etat.recherche || detruit) return; // une recherche plus récente est en cours
          Object.assign(etat, { resultats: r.lignes, total: r.total, chargement: false });
          carte.entreprises(r.lignes, etat.renseignees);
          maj();
          carte.cadrerEntreprises();
        } catch (e) {
          if (numero !== etat.recherche || detruit) return;
          Object.assign(etat, { resultats: [], total: 0, chargement: false, erreur: `Recherche impossible : ${e.message}` });
          carte.entreprises([]);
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
          const ville = idx.nomCommune.get(en.commune_insee) || '';
          const point = en.lat != null ? { lat: Number(en.lat), lng: Number(en.lng) } : centreCommune(en.commune_insee);
          if (point) trajet.verifierVers(point, `${en.nom}${ville ? `, ${ville}` : ''}${en.lat == null ? ' (centre de la commune)' : ''}`);
          return;
        }
        if (action === 'suivre') return suivre();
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
      // « Suivre » : ajoute l'entreprise ou la structure ouverte au suivi de la prospection.
      async function suivre() {
        const en = entreprise(etat.selection);
        const st = en ? null : structure(etat.selection);
        if ((!en && !st) || etat.ajoutSuivi) return;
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
        if (f.name === 'texte') return; // le nom est cherché pendant la frappe (voir surSaisie)
        if (f.name === 'metier') etat.metier = f.value;
        if (f.name === 'section') { etat.section = f.value; etat.division = ''; remplirNaf(); }
        if (f.name === 'division') etat.division = f.value;
        if (f.name === 'commune') etat.commune = f.value;
        if (f.name === 'taille') etat.taille = f.value;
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
          entreprisesZone = await compterEntreprisesParCommunes(communes.map((c) => c.code));
          const total = [...entreprisesZone.values()].reduce((a, b) => a + b, 0);
          const siae = ref.structures.filter((x) => estSiae(x) && !x.fermee && x.lat != null && dansZone(zone.exterieure, Number(x.lng), Number(x.lat))).length;
          const codesBassins = [...new Set(communes.map((c) => idx.bassinDeCommune.get(c.code)).filter(Boolean))];
          return `
            <div class="chiffres">
              <div class="ligne"><span>Entreprises (1 salarié et plus) des communes</span><strong>${nombre(total)}</strong></div>
              <div class="ligne"><span>Structures d'insertion dans la zone</span><strong>${nombre(siae)}</strong></div>
            </div>
            ${codesBassins.length ? `<div class="rubrique"><strong>Bassins BMO touchés</strong><span>${codesBassins.map((b) => `<a href="${lienTheme('emploi', b)}">${esc(idx.bassin.get(b)?.nom_affiche || b)}</a>`).join(' · ')}</span></div>` : ''}`;
        }
      });
      maj();

      chargerNaf().then((naf) => { etat.naf = naf; remplirNaf(); if (!detruit) maj(); })
        .catch((e) => { etat.erreur = `Nomenclature indisponible : ${e.message}. Le script 09 a-t-il été lancé ?`; if (!detruit) maj(); });
      chargerLiensMetiers().then((l) => { etat.liens = l; remplirMetiers(); if (!detruit) { maj(); if (etat.metier) chercher(); } })
        .catch((e) => { etat.erreur = `Lien métiers indisponible : ${e.message}. Le script 11 a-t-il été lancé ?`; if (!detruit) maj(); });
      siretsRenseignes().then((s) => { etat.renseignees = s; if (!detruit && etat.resultats) { carte.entreprises(etat.resultats, s); maj(); } })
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

