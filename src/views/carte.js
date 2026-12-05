// Écran 2 (ordinateur) et écran 3 (téléphone) — Carte, thème « Structures ».
import { icon, TYPES, TYPES_MASQUES_PAR_DEFAUT } from '../lib/icons.js';
import { esc, nombre, index, chiffresBmo } from '../lib/outils.js';
import { creerCarte, sansAccueil, centreCommune } from '../lib/carte.js';
import { modifierStructure, retirerStructure, retablirStructure, geocoder } from '../lib/db.js';
import { COUVERTURE } from '../lib/couverture.js';
import { couchePartenaires } from '../lib/couche-partenaires.js';
import { installerPleinEcran } from '../lib/plein-ecran.js';
import { installerOutilsCarte } from '../lib/outils-carte.js';
import { ETIQUETTES, lienTheme, barreCarte, BOUTON_VOIR_CARTE, brancherBarre, synchroniserZoom, basculerFiltres } from '../lib/themes.js';
import { clesSuivies, htmlBoutonSuivre, suivreDepuisCarte, typeDeStructure } from '../lib/suivi.js';

const ORDRE = ['7647', '7630', '7632', '7631'];
const MOBILE = () => window.matchMedia('(max-width: 760px)').matches;
const ORIGINES = {
  annuaire: "Annuaire de l'administration (DILA)", 'data-inclusion': 'data·inclusion', finess: 'FINESS (ANS)',
  recherche: 'Recherche sur sources officielles', sirene: 'Sirene (INSEE)', manuel: 'Saisie manuelle'
};
const dateFr = (d) => (d ? new Date(String(d).slice(0, 10) + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).replace(/^1 /, '1er ') : '');

export function vueCarte(ref, params = {}) {
  const idx = index(ref);
  const bassins = ORDRE.map((c) => idx.bassin.get(c)).filter(Boolean);
  const communesTriees = [...ref.communes].sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  // mode : null (fiche ou zone), 'edition', 'retrait', 'retirees'
  // liste : { titre, aide, ids } pour les pastilles regroupées et le point en mer
  const etat = { bassin: ORDRE.includes(params.bassin) ? params.bassin : null, etiquettes: new Set(), selection: null, liste: null, mode: null, message: '', erreur: '', enCours: false, masques: new Set(TYPES_MASQUES_PAR_DEFAUT),
    // Suivi de la prospection : structures déjà suivies (page Prospection).
    suivis: new Map(), erreurSuivi: '', ajoutSuivi: false };

  const parEtiquette = (k) => ref.structures.filter((s) => (s.etiquettes || []).includes(k)).length;
  // Étiquettes choisies : on garde les structures qui en ont au moins une (aucune choisie = toutes).
  const garder = () => (etat.etiquettes.size ? (s) => (s.etiquettes || []).some((e) => etat.etiquettes.has(e)) : null);

  const html = `
    <main class="contenu page-carte" id="contenu">
      <header class="entete-carte">
        <h1>Carte</h1>
        <span class="mention">Limites des bassins provisoires (par intercommunalité) · chiffres : enquête BMO 2026, France Travail</span>
      </header>
      <div class="filtres">
        <form class="recherche recherche-carte" role="search" data-action="recherche">
          ${icon('loupe', 18)}
          <label for="qm" class="visuellement-cache">Rechercher</label>
          <input id="qm" name="q" type="search" placeholder="Structure, métier, sigle…" autocomplete="off">
        </form>
        ${barreCarte('structures', etat.bassin, bassins)}
        <div class="panneau-filtres">
          <div class="filtre-ligne ligne-zoom" role="group" aria-label="Zoom">
            <span class="filtre-libelle">Zoom</span>
            <button type="button" class="pilule pilule-zoom" data-bassin="">Toute l'Aude</button>
            ${bassins.map((b) => `<button type="button" class="pilule pilule-zoom" data-bassin="${esc(b.code)}">${esc(b.nom_affiche)}</button>`).join('')}
          </div>
          <div class="filtre-ligne" role="group" aria-label="Types de besoins affichés">
            <span class="filtre-libelle">Besoins</span>
            ${Object.entries(TYPES).map(([k, t]) => `<button type="button" class="pilule pilule-type" data-type="${k}" aria-pressed="true"><span class="rond" style="background:${t.color}"></span>${esc(t.label)}</button>`).join('')}
          </div>
          <div class="filtre-ligne" role="group" aria-label="Filtrer par étiquette">
            <span class="filtre-libelle">Filtrer</span>
            ${Object.entries(ETIQUETTES).map(([k, l]) => `<button type="button" class="pilule pilule-etiquette" data-etiquette="${k}" aria-pressed="false">${esc(l)}<small>${nombre(parEtiquette(k))}</small></button>`).join('')}
          </div>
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

  const trouver = (id) => ref.structures.find((x) => x.id === id) || ref.retirees.find((x) => x.id === id);

  // Pastilles de la zone (les dispositifs sans accueil physique sont comptés à part, dans le point en mer).
  function structuresVisibles() {
    const g = garder();
    return ref.structures.filter((s) => !sansAccueil(s) && !etat.masques.has(s.type_besoin) && (!g || g(s))
      && (!etat.bassin || idx.bassinDeCommune.get(s.commune_insee) === etat.bassin));
  }
  const listeMer = () => { const g = garder(); return ref.structures.filter((s) => sansAccueil(s) && !etat.masques.has(s.type_besoin) && (!g || g(s))); };
  const nomZone = () => (etat.bassin ? idx.bassin.get(etat.bassin)?.nom_affiche : "Toute l'Aude");
  const messages = () => `${etat.message ? `<p class="message-ok" role="status">${esc(etat.message)}</p>` : ''}${etat.erreur ? `<p class="message-erreur" role="alert">${esc(etat.erreur)}</p>` : ''}`;
  const haut = (gauche, libelleFermer) => `
    <span class="poignee" aria-hidden="true"></span>
    <div class="fiche-haut">${gauche}<button type="button" class="bouton-fermer" data-action="fermer" aria-label="${esc(libelleFermer)}">${icon('fermer', 16)}</button></div>`;

  function htmlLecture(s) {
    const t = TYPES[s.type_besoin];
    const ville = idx.nomCommune.get(s.commune_insee) || '';
    const b = idx.bassin.get(idx.bassinDeCommune.get(s.commune_insee));
    const champ = (v) => (v ? esc(v) : '[à venir]');
    const coord = [
      s.adresse ? `<span>${esc(s.adresse)}</span>` : '',
      s.telephone_accueil ? `<a href="tel:${esc(s.telephone_accueil.replace(/\s/g, ''))}">${esc(s.telephone_accueil)}</a>` : '',
      s.email_accueil ? `<a href="mailto:${esc(s.email_accueil)}">${esc(s.email_accueil)}</a>` : '',
      s.site_web ? `<a href="${esc(s.site_web)}" target="_blank" rel="noopener">Site internet</a>` : '',
      s.horaires ? `<span class="horaires">${esc(s.horaires)}</span>` : ''
    ].filter(Boolean).join('');
    const lieu = sansAccueil(s)
      ? (s.sans_accueil_physique ? 'Sans accueil physique' : 'Adresse non localisée')
      : `${esc(ville)}${b ? ` · ${esc(b.nom_affiche)}` : ''}`;
    let source = s.origine && s.origine !== 'manuel'
      ? `Source : ${s.lien_origine ? `<a href="${esc(s.lien_origine)}" target="_blank" rel="noopener">${esc(ORIGINES[s.origine] || s.origine)}</a>` : esc(ORIGINES[s.origine] || s.origine)}${s.date_maj_origine ? `, mise à jour du ${esc(dateFr(s.date_maj_origine))}` : ''}. À vérifier avant d'orienter.`
      : 'Saisie manuelle.';
    if (s.modifiee_main && s.origine !== 'manuel') source += ` Corrigée à la main le ${esc(dateFr(s.updated_at))} : les imports ne l'écrasent plus.`;
    return `
      ${haut(`<span class="badge" style="background:${t.color}">${esc(t.label)}</span>`, 'Fermer la fiche')}
      ${messages()}
      <div><h2>${esc(s.nom)}</h2><span class="sous-titre">${s.categorie ? `${esc(s.categorie)} · ` : ''}${lieu}</span></div>
      ${(s.etiquettes || []).length ? `<div class="etiquettes">${s.etiquettes.map((e) => `<span class="etiquette">${esc(ETIQUETTES[e] || e)}</span>`).join('')}</div>` : ''}
      <div class="rubrique"><strong>Ce qu'elle apporte</strong><span>${champ(s.apporte)}</span></div>
      <div class="rubrique rubrique-pour-qui"><strong>Pour qui</strong><span>${champ(s.pour_qui)}</span></div>
      <div class="rubrique"><strong>Comment orienter</strong><span>${champ(s.comment_orienter)}</span></div>
      <div class="rubrique rubrique-contacts"><strong>Contacts d'accueil</strong>${coord || '<span>[à venir]</span>'}</div>
      <p class="petite-note">${source}</p>
      <div class="fiche-actions">
        ${htmlBoutonSuivre(etat.suivis.get(s.id), etat.erreurSuivi, etat.ajoutSuivi)}
        <a class="bouton" href="#/bientot/passerelles">Voir la fiche complète</a>
        <button type="button" class="bouton bouton-secondaire" data-action="modifier">Modifier</button>
        <button type="button" class="bouton bouton-danger bouton-petit" data-action="retirer">N'existe plus</button>
      </div>`;
  }

  function htmlEdition(s) {
    const zone = (nom, libelle, v, attrs = '') => `<label class="champ">${libelle}<textarea name="${nom}" ${attrs}>${esc(v)}</textarea></label>`;
    const ligne = (nom, libelle, v, type = 'text', attrs = '') => `<label class="champ">${libelle}<input name="${nom}" type="${type}" value="${esc(v)}" ${attrs}></label>`;
    return `
      ${haut('<span class="sur-titre">Modifier la fiche</span>', 'Annuler la modification')}
      ${messages()}
      <form class="form-fiche" data-action="enregistrer" novalidate>
        ${ligne('nom', 'Nom', s.nom, 'text', 'required maxlength="200"')}
        <label class="champ">Type de besoin
          <select name="type_besoin">${Object.entries(TYPES).map(([k, t]) => `<option value="${k}"${k === s.type_besoin ? ' selected' : ''}>${esc(t.label)}</option>`).join('')}</select>
        </label>
        ${ligne('categorie', 'Catégorie', s.categorie, 'text', 'maxlength="150"')}
        <fieldset class="champ cases-etiquettes"><legend>Étiquettes (filtres de la carte)</legend>
          ${Object.entries(ETIQUETTES).map(([k, l]) => `<label class="case"><input type="checkbox" name="etiquettes" value="${k}"${(s.etiquettes || []).includes(k) ? ' checked' : ''}>${esc(l)}</label>`).join('')}
        </fieldset>
        <label class="case"><input type="checkbox" name="sans_accueil_physique"${s.sans_accueil_physique ? ' checked' : ''}>Sans accueil physique (aide, plateforme, numéro national)</label>
        <label class="champ">Commune
          <select name="commune_insee"><option value="">Aucune</option>${communesTriees.map((c) => `<option value="${esc(c.code_insee)}"${c.code_insee === s.commune_insee ? ' selected' : ''}>${esc(c.nom)}</option>`).join('')}</select>
        </label>
        ${ligne('adresse', 'Adresse', s.adresse, 'text', 'maxlength="300"')}
        ${zone('apporte', "Ce qu'elle apporte", s.apporte, 'maxlength="1500"')}
        ${zone('pour_qui', 'Pour qui', s.pour_qui, 'maxlength="1000"')}
        ${zone('comment_orienter', 'Comment orienter', s.comment_orienter, 'maxlength="1000"')}
        ${ligne('telephone_accueil', "Téléphone d'accueil", s.telephone_accueil, 'tel', 'maxlength="40"')}
        ${ligne('email_accueil', 'Courriel', s.email_accueil, 'email', 'maxlength="200"')}
        ${ligne('site_web', 'Site internet', s.site_web, 'url', 'maxlength="300" placeholder="https://"')}
        ${zone('horaires', 'Horaires', s.horaires, 'maxlength="300"')}
        <p class="petite-note">Une fiche corrigée ici n'est plus écrasée par les imports. Si l'adresse change, la position est recherchée avec le service de l'IGN.</p>
        <div class="fiche-actions">
          <button type="submit" class="bouton"${etat.enCours ? ' disabled' : ''}>${etat.enCours ? 'Enregistrement…' : 'Enregistrer'}</button>
          <button type="button" class="bouton bouton-secondaire" data-action="annuler">Annuler</button>
        </div>
      </form>`;
  }

  function htmlRetrait(s) {
    return `
      ${haut('<span class="sur-titre">Retirer la fiche</span>', 'Annuler')}
      ${messages()}
      <h2>${esc(s.nom)}</h2>
      <form class="form-fiche" data-action="confirmer-retrait" novalidate>
        <div class="encadre-alerte">
          <span>La fiche sera marquée « n'existe plus » : elle disparaît de la carte et les imports ne la feront pas revenir. Vous pourrez la rétablir depuis « Fiches retirées ».</span>
        </div>
        <label class="champ">Motif (facultatif)<textarea name="motif" maxlength="300" placeholder="Fermée, déménagée, doublon…"></textarea></label>
        <div class="fiche-actions">
          <button type="submit" class="bouton bouton-danger"${etat.enCours ? ' disabled' : ''}>${etat.enCours ? 'Retrait…' : 'Confirmer le retrait'}</button>
          <button type="button" class="bouton bouton-secondaire" data-action="annuler">Annuler</button>
        </div>
      </form>`;
  }

  function htmlListe() {
    const liste = etat.liste.ids.map(trouver).filter((x) => x && !x.fermee);
    return `
      ${haut(`<span class="sur-titre">${esc(etat.liste.titre)}</span>`, 'Fermer la liste')}
      ${messages()}
      <h2>${nombre(liste.length)} ${liste.length > 1 ? 'fiches' : 'fiche'}</h2>
      ${etat.liste.aide ? `<p class="aide">${esc(etat.liste.aide)}</p>` : ''}
      <ul class="liste-groupe">
        ${liste.map((x) => `<li><button type="button" data-structure="${esc(x.id)}"><span class="rond" style="background:${TYPES[x.type_besoin].color}">${icon(x.type_besoin, 14)}</span><span>${esc(x.nom)}${x.categorie ? `<small>${esc(x.categorie)}</small>` : ''}</span></button></li>`).join('')}
      </ul>`;
  }

  function htmlRetirees() {
    return `
      ${haut('<span class="sur-titre">Fiches retirées</span>', 'Fermer la liste')}
      ${messages()}
      <h2>${nombre(ref.retirees.length)} ${ref.retirees.length > 1 ? 'fiches' : 'fiche'}</h2>
      <p class="aide">Ces fiches n'apparaissent plus sur la carte et les imports les ignorent.</p>
      <ul class="liste-groupe">
        ${ref.retirees.map((x) => `<li style="display:flex;gap:8px;align-items:center"><span style="flex:1;font-size:14px">${esc(x.nom)}<small style="display:block;color:var(--texte-2);font-size:12px">Retirée le ${esc(dateFr(x.fermee_le))}${x.fermee_motif ? ` · ${esc(x.fermee_motif)}` : ''}</small></span><button type="button" class="bouton bouton-secondaire bouton-petit" style="width:auto" data-retablir="${esc(x.id)}">Rétablir</button></li>`).join('') || '<li class="vide">Aucune fiche retirée.</li>'}
      </ul>`;
  }

  function htmlZone() {
    const c = chiffresBmo(ref, etat.bassin);
    const nbStruct = structuresVisibles().length;
    const parType = (k) => ref.structures.filter((s) => s.type_besoin === k).length;
    return `
      <span class="sur-titre">Zone affichée</span>
      <h2>${esc(nomZone())}</h2>
      ${messages()}
      <div class="chiffres">
        <div class="ligne"><span>Structures repérées</span><strong>${nbStruct ? nombre(nbStruct) : '[à venir]'}</strong></div>
        <div class="ligne"><span>Projets de recrutement 2026</span><strong>${nombre(c.total)}</strong></div>
        <div class="ligne"><span>Demandeurs d'emploi</span><strong>[à venir]</strong></div>
      </div>
      <p class="petite-note">Projets publiés par l'enquête BMO 2026, hors chiffres non publiés (secret statistique).</p>
      <div class="rubrique">
        <strong class="sur-titre">Métiers qui recrutent le plus</strong>
        <ol class="metiers">
          ${c.top.map((m) => `<li><span><a href="${lienTheme('emploi', etat.bassin)}&metier=${encodeURIComponent(m.code)}" title="Voir les entreprises des secteurs de ce métier">${esc(m.libelle)}</a>${m.saisonConnue && m.saisonniers ? `<span class="saison">dont ${nombre(m.saisonniers)} saisonniers</span>` : ''}</span><span class="nb">${nombre(m.projets)}</span></li>`).join('')}
        </ol>
      </div>
      <p class="aide">Cliquez sur un bassin pour zoomer, ou sur une pastille pour ouvrir la fiche de la structure. Le point en mer regroupe les dispositifs sans accueil physique.</p>
      <details class="couverture">
        <summary>Ce que la base couvre, et ce qui manque</summary>
        <dl>
          ${Object.entries(TYPES).map(([k, t]) => `<div><dt><span class="rond" style="background:${t.color}"></span>${esc(t.label)} · ${nombre(parType(k))} fiches (toute l'Aude)</dt><dd><strong>Couvre :</strong> ${esc(COUVERTURE[k]?.couvre || '[à venir]')}</dd><dd><strong>Manque :</strong> ${esc(COUVERTURE[k]?.manque || '[à venir]')}</dd></div>`).join('')}
        </dl>
      </details>
      ${ref.retirees.length ? `<button type="button" class="lien-discret" data-action="voir-retirees">Fiches retirées (${nombre(ref.retirees.length)})</button>` : ''}`;
  }

  function htmlFiche() {
    const s = etat.selection ? trouver(etat.selection) : null;
    if (s && etat.mode === 'edition') return htmlEdition(s);
    if (s && etat.mode === 'retrait') return htmlRetrait(s);
    if (s) return htmlLecture(s);
    if (etat.mode === 'retirees') return htmlRetirees();
    if (etat.liste) return htmlListe();
    return htmlZone();
  }

  return {
    html,
    monter(racine) {
      const partenaires = couchePartenaires(ref);
      const cadre = racine.querySelector('#cadre-carte');
      const fiche = racine.querySelector('#fiche');
      const filtres = racine.querySelector('.filtres');
      brancherBarre(racine);
      const page = racine.querySelector('.page-carte');
      // Échap ne fait pas perdre une saisie en cours.
      const plein = installerPleinEcran(racine, page, filtres, () => etat.mode !== 'edition' && etat.mode !== 'retrait');
      const enPleinEcran = plein.actif;
      let carte = null;
      let trajet = null;

      function construireCarte() {
        if (carte) carte.detruire();
        carte = creerCarte(cadre, {
          ref,
          marges: () => (MOBILE()
            ? { haut: filtres.offsetHeight + 30, droite: 16, bas: 70, gauche: 16 }
            // En plein écran, la fiche ouverte couvre la droite de la carte : on cadre à côté.
            : enPleinEcran() ? { haut: 80, droite: fiche.classList.contains('zone') ? 80 : fiche.offsetWidth + 110, bas: 40, gauche: 40 }
              : { haut: 28, droite: 60, bas: 28, gauche: 28 }),
          surBassin: (code) => choisirBassin(code),
          surStructure: (id) => ouvrir({ selection: id, liste: null }),
          surGroupe: (ids) => ouvrir({ selection: null, liste: { titre: 'Structures regroupées', ids } }),
          surSansAccueil: () => ouvrir({
            selection: null,
            liste: { titre: 'Sans accueil physique', aide: "Aides, plateformes et dispositifs sans lieu d'accueil, ou fiches sans adresse localisée.", ids: listeMer().map((s) => s.id), mer: true }
          }),
          // Un clic sur le fond ne fait pas perdre une saisie en cours.
          surFond: () => {
            if (etat.mode === 'edition' || etat.mode === 'retrait') return;
            if (etat.selection || etat.liste || etat.mode) ouvrir({ selection: null, liste: null });
          }
        });
        partenaires.attacher(carte); // pastilles des partenaires du suivi de prospection
        carte.zoomer(etat.bassin, false);
        if (trajet) trajet.redessiner();
      }

      function ouvrir(changements) {
        if (trajet && (changements.selection || changements.liste || changements.mode)) trajet.fermer();
        Object.assign(etat, { mode: null, message: '', erreur: '', enCours: false, erreurSuivi: '' }, changements);
        maj();
        fiche.scrollTop = 0; // chaque nouveau contenu du panneau s'ouvre en haut
      }

      function choisirBassin(code) {
        etat.bassin = code || null;
        ouvrir({ selection: null, liste: null });
        carte.zoomer(etat.bassin);
      }

      function maj() {
        synchroniserZoom(racine, etat.bassin);
        racine.querySelectorAll('[data-bassin]').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.bassin || null) === etat.bassin)));
        racine.querySelectorAll('[data-type]').forEach((b) => b.setAttribute('aria-pressed', String(!etat.masques.has(b.dataset.type))));
        racine.querySelectorAll('[data-etiquette]').forEach((b) => b.setAttribute('aria-pressed', String(etat.etiquettes.has(b.dataset.etiquette))));
        // Le thème suit le bassin choisi.
        racine.querySelectorAll('.pilule-theme[href]').forEach((a) => { a.href = lienTheme(new URLSearchParams(a.getAttribute('href').split('?')[1]).get('theme'), etat.bassin); });
        racine.querySelector('#encart-nom').textContent = nomZone();
        const nbTypes = Object.keys(TYPES).length - etat.masques.size;
        racine.querySelector('#resume-filtres').textContent = `${nomZone()} · ${nbTypes} besoin${nbTypes > 1 ? 's' : ''} sur ${Object.keys(TYPES).length}${etat.etiquettes.size ? ` · ${[...etat.etiquettes].map((e) => ETIQUETTES[e]).join(', ')}` : ''}`;
        const n = structuresVisibles().length;
        racine.querySelector('#encart-nb').textContent = n ? `${nombre(n)} structure${n > 1 ? 's' : ''} affichée${n > 1 ? 's' : ''}` : 'Aucune structure enregistrée [à venir]';
        fiche.classList.toggle('zone', !etat.selection && !etat.liste && !etat.mode);
        fiche.innerHTML = htmlFiche();
        carte.filtrer(etat.masques, etat.selection, Boolean(etat.liste?.mer), garder());
      }

      async function enregistrer(form) {
        const s = trouver(etat.selection);
        const val = (n) => (form.elements[n].value || '').trim() || null;
        const champs = {
          nom: val('nom'), type_besoin: form.elements.type_besoin.value, categorie: val('categorie'),
          commune_insee: form.elements.commune_insee.value || null, adresse: val('adresse'), apporte: val('apporte'),
          pour_qui: val('pour_qui'), comment_orienter: val('comment_orienter'), telephone_accueil: val('telephone_accueil'),
          email_accueil: val('email_accueil'), site_web: val('site_web'), horaires: val('horaires'),
          sans_accueil_physique: form.elements.sans_accueil_physique.checked,
          etiquettes: [...form.querySelectorAll('input[name="etiquettes"]:checked')].map((c) => c.value).sort()
        };
        if (!champs.nom) { etat.erreur = 'Le nom est obligatoire.'; return maj(); }
        if (champs.email_accueil && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(champs.email_accueil)) { etat.erreur = "Le courriel n'a pas l'air valide."; return maj(); }
        if (champs.site_web && !/^https?:\/\//i.test(champs.site_web)) champs.site_web = `https://${champs.site_web}`;
        // Garder la saisie si une erreur oblige à réafficher le formulaire.
        Object.assign(s, champs);

        etat.enCours = true; etat.erreur = ''; maj();
        let note = '';
        const lieuChange = champs.adresse !== (s._adresseAvant ?? null) || champs.commune_insee !== (s._communeAvant ?? null);
        if (champs.sans_accueil_physique) {
          champs.lat = null; champs.lng = null;
        } else if (lieuChange || s.lat == null) {
          const ville = idx.nomCommune.get(champs.commune_insee) || '';
          const pos = await geocoder([champs.adresse, ville].filter(Boolean).join(' '), champs.commune_insee);
          const repli = pos || (champs.commune_insee ? centreCommune(champs.commune_insee) : null);
          champs.lat = repli?.lat ?? null; champs.lng = repli?.lng ?? null;
          if (!pos && repli) note = " Adresse non trouvée : la fiche est placée au centre de la commune.";
          if (!repli) note = ' Sans commune ni adresse trouvée : la fiche est rangée dans le point en mer.';
        }
        try {
          await modifierStructure(s.id, champs);
          construireCarte();
          ouvrir({ message: `Fiche enregistrée.${note}` });
        } catch (e) {
          etat.enCours = false; etat.erreur = `Enregistrement impossible : ${e.message}`; maj();
        }
      }

      async function confirmerRetrait(form) {
        etat.enCours = true; maj();
        try {
          const s = trouver(etat.selection);
          await retirerStructure(s.id, (form.elements.motif.value || '').trim());
          construireCarte();
          ouvrir({ selection: null, liste: null, message: `« ${s.nom} » est retirée de la carte.` });
        } catch (e) {
          etat.enCours = false; etat.erreur = `Retrait impossible : ${e.message}`; maj();
        }
      }

      async function retablir(id) {
        try {
          const s = await retablirStructure(id);
          construireCarte();
          ouvrir({ mode: 'retirees', message: `« ${s.nom} » est rétablie.` });
        } catch (e) {
          etat.erreur = `Rétablissement impossible : ${e.message}`; maj();
        }
      }

      const surClic = (e) => {
        const b = e.target.closest('[data-bassin]');
        if (b) return choisirBassin(b.dataset.bassin);
        const t = e.target.closest('[data-type]');
        if (t) {
          const k = t.dataset.type;
          if (etat.masques.has(k)) etat.masques.delete(k); else etat.masques.add(k);
          const sel = trouver(etat.selection);
          if (sel && etat.masques.has(sel.type_besoin) && !etat.mode) etat.selection = null;
          if (etat.liste?.mer) etat.liste.ids = listeMer().map((s) => s.id);
          return maj();
        }
        const et = e.target.closest('[data-etiquette]');
        if (et) {
          const k = et.dataset.etiquette;
          if (etat.etiquettes.has(k)) etat.etiquettes.delete(k); else etat.etiquettes.add(k);
          const g = garder();
          const sel = trouver(etat.selection);
          if (sel && g && !g(sel) && !etat.mode) etat.selection = null;
          if (etat.liste?.mer) etat.liste.ids = listeMer().map((s) => s.id);
          return maj();
        }
        const st = e.target.closest('[data-structure]');
        if (st) return ouvrir({ selection: st.dataset.structure });
        const r = e.target.closest('[data-retablir]');
        if (r) return retablir(r.dataset.retablir);
        const a = e.target.closest('[data-action]');
        if (!a) return;
        const action = a.dataset.action;
        if (action === 'suivre') return suivre();
        if (action === 'fermer') {
          if (etat.mode && etat.selection) return ouvrir({});
          if (etat.selection && etat.liste) return ouvrir({ selection: null });
          return ouvrir({ selection: null, liste: null });
        }
        if (action === 'annuler') return ouvrir({});
        if (action === 'modifier') {
          const s = trouver(etat.selection);
          s._adresseAvant = s.adresse ?? null; s._communeAvant = s.commune_insee ?? null;
          return ouvrir({ mode: 'edition' });
        }
        if (action === 'retirer') return ouvrir({ mode: 'retrait' });
        if (action === 'voir-retirees') return ouvrir({ selection: null, liste: null, mode: 'retirees' });
        if (action === 'toute-aude') choisirBassin(null);
        if (action === 'plein-ecran') plein.basculer();
        if (action === 'filtres') {
          basculerFiltres(racine, filtres);
        }
      };
      const surEnvoi = (e) => {
        const f = e.target;
        if (f.dataset.action === 'enregistrer') { e.preventDefault(); enregistrer(f); }
        if (f.dataset.action === 'confirmer-retrait') { e.preventDefault(); confirmerRetrait(f); }
      };
      racine.addEventListener('click', surClic);
      racine.addEventListener('submit', surEnvoi);
      construireCarte();
      // Temps de trajet : nombre de structures en service dans chaque commune de la zone.
      trajet = installerOutilsCarte({
        cadre, carte: () => carte, ref,
        infoCommune: (code) => {
          const n = ref.structures.filter((x) => x.commune_insee === code && !x.fermee).length;
          return n ? `${nombre(n)} ${n > 1 ? 'structures' : 'structure'}` : '';
        }
      });
      maj();
      let fini = false;
      clesSuivies().then((c) => { etat.suivis = c.structure; if (!fini && etat.selection) maj(); }).catch(() => {});
      // « Suivre » : ajoute la structure ouverte au suivi de la prospection.
      async function suivre() {
        const s = trouver(etat.selection);
        if (!s || etat.ajoutSuivi) return;
        Object.assign(etat, { ajoutSuivi: true, erreurSuivi: '' }); maj();
        try {
          etat.suivis.set(s.id, await suivreDepuisCarte({ type_contact: typeDeStructure(s), structure_id: s.id, nom: s.nom, commune_insee: s.commune_insee, secteur: s.categorie || null }));
        } catch (e) { etat.erreurSuivi = e.message; }
        etat.ajoutSuivi = false;
        if (!fini) maj();
      }
      return () => {
        fini = true;
        racine.removeEventListener('click', surClic); racine.removeEventListener('submit', surEnvoi);
        trajet.detruire();
        plein.detruire();
        partenaires.detruire();
        carte.detruire();
      };
    }
  };
}
