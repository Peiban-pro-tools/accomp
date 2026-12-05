// Carte, thème « Logement » : communes coloriées selon le loyer privé (ANIL), la tension du logement social
// (demande-logement-social.gouv.fr) ou la place du parc social (RPLS) ; fiche par commune ; leviers.
import { icon, TYPES } from '../lib/icons.js';
import { esc, nombre, index } from '../lib/outils.js';
import { creerCarte, sansAccueil } from '../lib/carte.js';
import { chargerLogement } from '../lib/db.js';
import { couchePartenaires } from '../lib/couche-partenaires.js';
import { installerPleinEcran } from '../lib/plein-ecran.js';
import { lienTheme, barreCarte, BOUTON_VOIR_CARTE, brancherBarre, synchroniserZoom, basculerFiltres } from '../lib/themes.js';
import { installerOutilsCarte } from '../lib/outils-carte.js';

const ORDRE = ['7647', '7630', '7632', '7631'];
const MOBILE = () => window.matchMedia('(max-width: 760px)').matches;

// Du jaune au rouge brique : plus c'est foncé, plus c'est cher ou tendu (choix d'Ophélie, 4 décembre 2026).
const PALETTE = ['#F6E8B3', '#EEBA70', '#E0843E', '#C1552C', '#933428', '#621D1C'];
const GRIS = '#E9E7E0';

const SIMULATEUR_APL = 'https://wwwd.caf.fr/wps/portal/caffr/aidesetdemarches/mesdemarches/faireunesimulation/lelogement#/preparation';
const SITE_DEMANDE = 'https://www.demande-logement-social.gouv.fr/offres-par-commune';
// Fiches « leviers » du script 07 (structures sans accueil physique, valables pour toute l'Aude).
const LEVIERS = ['recherche--fsl-aude', 'recherche--visale', 'recherche--pnlr'];

const TYPOS = { petits: ['T1', 'T2'], grands: ['T3', 'T4', 'T5', 'T6'] };
const LIBELLE_TYPO = { petits: 'T1-T2', grands: 'T3 et plus' };

const euros = (n) => `${nombre(Math.round(n))} €`;
const virgule = (n, d = 1) => new Intl.NumberFormat('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }).format(n);
const pourcent = (n) => (n == null ? '[non publié]' : `${virgule(Number(n))} %`);
const classe = (v, seuils) => seuils.filter((s) => v >= s).length;
const mediane = (v) => {
  if (!v.length) return null;
  const t = [...v].sort((a, b) => a - b);
  const m = Math.floor(t.length / 2);
  return t.length % 2 ? t[m] : (t[m - 1] + t[m]) / 2;
};

export function vueLogement(ref, params = {}) {
  const idx = index(ref);
  const bassins = ORDRE.map((c) => idx.bassin.get(c)).filter(Boolean);
  const INDICATEURS = ['loyer_petits', 'loyer_grands', 'tension', 'parc'];
  const etat = {
    bassin: ORDRE.includes(params.bassin) ? params.bassin : null,
    indicateur: INDICATEURS.includes(params.indicateur) ? params.indicateur : 'loyer_petits',
    typo: params.typo === 'grands' ? 'grands' : 'petits',
    commune: null, selection: null, liste: null, structures: false, donnees: null, erreur: ''
  };

  const html = `
    <main class="contenu page-carte page-logement" id="contenu">
      <header class="entete-carte">
        <h1>Carte</h1>
        <span class="mention">Loyers : estimations ANIL 2025 · logement social : RPLS (SDES) et demande-logement-social.gouv.fr, 2025</span>
      </header>
      <div class="filtres">
        ${barreCarte('logement', etat.bassin, bassins)}
        <div class="panneau-filtres">
          <div class="filtre-ligne ligne-zoom" role="group" aria-label="Zoom">
            <span class="filtre-libelle">Zoom</span>
            <button type="button" class="pilule pilule-zoom" data-bassin="">Toute l'Aude</button>
            ${bassins.map((b) => `<button type="button" class="pilule pilule-zoom" data-bassin="${esc(b.code)}">${esc(b.nom_affiche)}</button>`).join('')}
          </div>
          <div class="filtre-ligne" role="group" aria-label="Indicateur affiché">
            <span class="filtre-libelle">Couleurs</span>
            <button type="button" class="pilule pilule-zoom" data-indicateur="loyer_petits">Loyer privé T1-T2</button>
            <button type="button" class="pilule pilule-zoom" data-indicateur="loyer_grands">Loyer privé T3 et plus</button>
            <button type="button" class="pilule pilule-zoom" data-indicateur="tension">Tension sociale</button>
            <button type="button" class="pilule pilule-zoom" data-indicateur="parc">Parc social</button>
          </div>
          <div class="filtre-ligne" role="group" aria-label="Typologie et structures">
            <span class="filtre-libelle">Afficher</span>
            <span class="groupe-typo" id="groupe-typo">
              <button type="button" class="pilule pilule-zoom" data-typo="petits">Demandes T1-T2</button>
              <button type="button" class="pilule pilule-zoom" data-typo="grands">Demandes T3 et plus</button>
            </span>
            <button type="button" class="pilule pilule-structures" data-action="structures" aria-pressed="false"><span class="rond" style="background:${TYPES.logement.color}"></span>Structures Logement<small id="nb-structures"></small></button>
          </div>
          ${BOUTON_VOIR_CARTE}
        </div>
      </div>
      <div class="zone-carte">
        <div class="cadre-carte" id="cadre-carte">
          <div class="legende-carte" id="legende-carte" aria-live="polite"></div>
          <div class="boutons-carte">
            <button type="button" class="bouton-carte bouton-plein-ecran" data-action="plein-ecran" aria-pressed="false" aria-label="Afficher la carte en plein écran" title="Plein écran">${icon('agrandir')}</button>
            <button type="button" class="bouton-carte" data-action="toute-aude" aria-label="Revenir à toute l'Aude" title="Revenir à toute l'Aude">${icon('recadrer')}</button>
          </div>
        </div>
        <aside class="fiche" id="fiche" aria-live="polite"><p class="chargement">Chargement des données logement…</p></aside>
      </div>
    </main>`;

  // ---------------------------------------------------------------- Calculs
  const D = () => etat.donnees;
  const loyer = (code, type) => {
    const l = D()?.loyers.get(code)?.find((x) => x.type_bien === type);
    if (!l) return null;
    const s = Number(l.surface_ref_m2);
    return {
      surface: s, m2: Number(l.loyer_m2), mois: Number(l.loyer_m2) * s,
      bas: l.loyer_m2_bas != null ? Number(l.loyer_m2_bas) * s : null,
      haut: l.loyer_m2_haut != null ? Number(l.loyer_m2_haut) * s : null,
      estime: l.niveau_calcul !== 'commune', annonces: l.annonces_commune
    };
  };
  const demandes = (code, typo) => {
    const lignes = D()?.demande.get(code);
    if (!lignes) return null;
    let d = 0; let a = 0;
    for (const l of lignes) if (TYPOS[typo].includes(l.typologie)) { d += l.demandes_en_attente || 0; a += l.logements_attribues || 0; }
    return { demandes: d, attributions: a };
  };

  // Pour chaque indicateur : seuils, libellés de la légende, valeur d'une commune → { classe, texte }.
  const DEF = {
    loyer_petits: {
      court: 'Loyer privé T1-T2', titre: 'Loyer privé T1-T2, par mois', type: 't1t2',
      seuils: [410, 430, 450, 480], legende: ['moins de 410 €', '410 à 430 €', '430 à 450 €', '450 à 480 €', '480 € et plus'],
      note: '37 m², charges comprises (estimations ANIL 2025).'
    },
    loyer_grands: {
      court: 'Loyer privé T3 et plus', titre: 'Loyer privé T3 et plus, par mois', type: 't3plus',
      seuils: [540, 580, 620, 680], legende: ['moins de 540 €', '540 à 580 €', '580 à 620 €', '620 à 680 €', '680 € et plus'],
      note: '72 m², charges comprises (estimations ANIL 2025).'
    },
    tension: {
      court: 'Tension sociale', titre: 'Demandes pour 1 attribution',
      seuils: [3, 6, 10, 20], legende: ['moins de 3', '3 à 6', '6 à 10', '10 à 20', '20 et plus', 'aucune attribution'],
      note: 'Logement social, demandes en attente et attributions 2025, 19 communes relevées.'
    },
    parc: {
      court: 'Parc social', titre: 'Logements sociaux pour 100 résidences principales',
      seuils: [3, 6, 10, 15], legende: ['aucun au RPLS', 'moins de 3', '3 à 6', '6 à 10', '10 à 15', '15 et plus'],
      note: 'Parc des bailleurs sociaux au 1er janvier 2025 (RPLS, SDES).'
    }
  };

  function valeur(code, ind = etat.indicateur) {
    const def = DEF[ind];
    if (ind === 'loyer_petits' || ind === 'loyer_grands') {
      const l = loyer(code, def.type);
      if (!l) return { classe: null, texte: 'loyer non disponible' };
      return { classe: classe(l.mois, def.seuils), texte: `${euros(l.mois)} par mois${l.estime ? ' (estimation sur communes voisines)' : ''}`, tri: l.mois };
    }
    if (ind === 'tension') {
      const t = demandes(code, etat.typo);
      if (!t) return { classe: null, texte: 'non relevé' };
      if (!t.demandes && !t.attributions) return { classe: null, texte: 'aucune demande relevée' };
      if (!t.attributions) return { classe: 5, texte: `${nombre(t.demandes)} demandes ${LIBELLE_TYPO[etat.typo]}, aucune attribution`, tri: Infinity };
      const r = t.demandes / t.attributions;
      return { classe: classe(r, def.seuils), texte: `${virgule(r)} demandes pour 1 attribution (${LIBELLE_TYPO[etat.typo]})`, tri: r };
    }
    const p = D()?.parc.get(code);
    if (!p) return { classe: 0, texte: 'aucun logement social au RPLS', tri: 0 };
    if (p.densite_pour_100_rp == null) return { classe: null, texte: `${nombre(p.logements ?? 0)} logements sociaux`, tri: 0 };
    const v = Number(p.densite_pour_100_rp);
    return { classe: 1 + classe(v, def.seuils), texte: `${nombre(p.logements ?? 0)} logements sociaux, ${virgule(v)} pour 100 résidences principales`, tri: v };
  }
  const couleur = (code) => {
    if (!D()) return null;
    const c = valeur(code).classe;
    return c == null ? null : PALETTE[c];
  };

  const communesZone = () => ref.communes.filter((c) => !etat.bassin || c.bassin_code === etat.bassin);
  const nomZone = () => (etat.bassin ? idx.bassin.get(etat.bassin)?.nom_affiche : "Toute l'Aude");
  const structuresLogement = () => ref.structures.filter((s) => s.type_besoin === 'logement');
  const trouver = (id) => ref.structures.find((x) => x.id === id);

  // ---------------------------------------------------------------- Panneaux
  const haut = (gauche, libelle) => `
    <span class="poignee" aria-hidden="true"></span>
    <div class="fiche-haut">${gauche}<button type="button" class="bouton-fermer" data-action="fermer" aria-label="${esc(libelle)}">${icon('fermer', 16)}</button></div>`;

  function htmlLegende(compacte = false) {
    const def = DEF[etat.indicateur];
    // Une couleur par libellé, dans l'ordre de la palette (loyers : 5 classes ; tension et parc : 6).
    const items = def.legende.map((l, i) => `<li><span class="carre" style="background:${PALETTE[i]}"></span>${esc(l)}</li>`);
    if (etat.indicateur === 'tension') items.push(`<li><span class="carre" style="background:${GRIS}"></span>non relevé</li>`);
    if (compacte) {
      const titre = etat.indicateur === 'tension' ? `${def.titre} (${LIBELLE_TYPO[etat.typo]})` : def.titre;
      return `<strong>${esc(titre)}</strong><ul>${items.join('')}</ul>`;
    }
    return `<ul class="legende legende-logement">${items.join('')}</ul>`;
  }

  function htmlLeviers() {
    const fiches = LEVIERS.map((k) => ref.structures.find((s) => s.id_origine === k)).filter(Boolean);
    return `
      <details class="leviers">
        <summary>Leviers pour accéder à un logement</summary>
        ${fiches.map((s) => `
          <div class="levier">
            <strong>${esc(s.nom)}</strong>
            ${s.apporte ? `<span>${esc(s.apporte)}</span>` : ''}
            ${s.pour_qui ? `<span><em>Pour qui :</em> ${esc(s.pour_qui)}</span>` : ''}
            ${s.comment_orienter ? `<span><em>Comment orienter :</em> ${esc(s.comment_orienter)}</span>` : ''}
            ${s.lien_origine ? `<a href="${esc(s.lien_origine)}" target="_blank" rel="noopener">Source officielle</a>` : ''}
          </div>`).join('') || '<p class="petite-note">Fiches leviers introuvables dans la base [à venir].</p>'}
        <div class="levier">
          <strong>Aide au logement (APL)</strong>
          <span>Estimer le montant avec le simulateur officiel de la CAF, à partir du loyer visé.</span>
          <a href="${SIMULATEUR_APL}" target="_blank" rel="noopener">Simulateur de la CAF</a>
        </div>
        <p class="petite-note">Autres leviers à ajouter (DossierFacile, ADIL, intermédiation locative) : [à venir].</p>
      </details>`;
  }

  const SOURCES = `
    <p class="petite-note">Sources : estimations ANIL, à partir des données du Groupe SeLoger et de leboncoin (carte des loyers 2025) ;
    SDES, répertoire des logements locatifs des bailleurs sociaux (RPLS) au 1er janvier 2025 ;
    <a href="${SITE_DEMANDE}" target="_blank" rel="noopener">demande-logement-social.gouv.fr</a>, relevé 2025 de 19 communes.</p>`;

  function htmlZone() {
    if (etat.erreur) return `<p class="message-erreur" role="alert">${esc(etat.erreur)}</p>`;
    if (!D()) return '<p class="chargement">Chargement des données logement…</p>';
    const def = DEF[etat.indicateur];
    const codes = communesZone().map((c) => c.code_insee);
    // « Villes relevées » = les 19 communes du relevé de la demande (plus de 80 % du parc social).
    const villes = codes.filter((c) => D().demande.has(c));
    const ligneVille = (c, texte) => `<li><button type="button" class="lien-commune" data-commune="${esc(c)}">${esc(idx.nomCommune.get(c))}</button><span class="nb">${texte}</span></li>`;
    let chiffres = '';
    let liste = '';
    if (etat.indicateur.startsWith('loyer')) {
      const montants = codes.map((c) => loyer(c, def.type)?.mois).filter((v) => v != null);
      const triees = villes.map((c) => [c, loyer(c, def.type)]).filter(([, l]) => l).sort((a, b) => a[1].mois - b[1].mois);
      chiffres = `
        <div class="ligne"><span>Loyer médian des communes</span><strong>${montants.length ? euros(mediane(montants)) : '[à venir]'}</strong></div>
        <div class="ligne"><span>Écart entre communes</span><strong>${montants.length ? `${euros(Math.min(...montants))} à ${euros(Math.max(...montants))}` : '[à venir]'}</strong></div>`;
      liste = triees.length ? `<div class="rubrique"><strong class="sur-titre">Villes relevées, de la moins chère à la plus chère</strong><ol class="metiers">${triees.map(([c, l]) => ligneVille(c, euros(l.mois))).join('')}</ol></div>` : '';
    } else if (etat.indicateur === 'tension') {
      let d = 0; let a = 0;
      for (const c of villes) { const t = demandes(c, etat.typo); d += t.demandes; a += t.attributions; }
      const triees = villes.map((c) => [c, valeur(c)]).filter(([, v]) => v.classe != null).sort((x, y) => x[1].tri - y[1].tri);
      chiffres = `
        <div class="ligne"><span>Demandes en attente ${LIBELLE_TYPO[etat.typo]}</span><strong>${villes.length ? nombre(d) : 'non relevé'}</strong></div>
        <div class="ligne"><span>Attributions 2025</span><strong>${villes.length ? nombre(a) : 'non relevé'}</strong></div>
        <div class="ligne"><span>Demandes pour 1 attribution</span><strong>${a ? virgule(d / a) : (villes.length ? 'aucune attribution' : 'non relevé')}</strong></div>`;
      liste = triees.length ? `<div class="rubrique"><strong class="sur-titre">Villes relevées, de la moins tendue à la plus tendue</strong><ol class="metiers">${triees.map(([c, v]) => ligneVille(c, v.tri === Infinity ? 'aucune attr.' : virgule(v.tri))).join('')}</ol></div>` : '';
    } else {
      let n = 0;
      const avec = codes.filter((c) => D().parc.has(c));
      for (const c of avec) n += D().parc.get(c).logements || 0;
      const triees = avec.map((c) => [c, D().parc.get(c).logements || 0]).sort((x, y) => y[1] - x[1]).slice(0, 8);
      chiffres = `
        <div class="ligne"><span>Logements sociaux</span><strong>${nombre(n)}</strong></div>
        <div class="ligne"><span>Communes qui en ont</span><strong>${nombre(avec.length)} sur ${nombre(codes.length)}</strong></div>`;
      liste = triees.length ? `<div class="rubrique"><strong class="sur-titre">Communes où le parc est le plus grand</strong><ol class="metiers">${triees.map(([c, v]) => ligneVille(c, nombre(v))).join('')}</ol></div>` : '';
    }
    const limite = etat.indicateur.startsWith('loyer')
      ? `<p class="petite-note">Seules ${nombre(ref.communes.filter((c) => loyer(c.code_insee, def.type) && !loyer(c.code_insee, def.type).estime).length)} communes de l'Aude ont assez d'annonces pour un calcul propre ; les autres loyers sont estimés à partir des communes voisines. Un écart de 20 € entre deux villages ne veut rien dire : regardez la fourchette dans la fiche.</p>`
      : etat.indicateur === 'tension'
        ? "<p class=\"petite-note\">Les petites communes ont peu d'attributions : leur chiffre change beaucoup d'une année à l'autre. Définition exacte des « demandes en attente » : [À VÉRIFIER].</p>"
        : '';
    return `
      <span class="sur-titre">Zone affichée</span>
      <h2>${esc(nomZone())}</h2>
      <div class="rubrique"><strong>${esc(def.titre)}${etat.indicateur === 'tension' ? ` (${LIBELLE_TYPO[etat.typo]})` : ''}</strong><span class="petite-note">${esc(def.note)}</span></div>
      ${htmlLegende()}
      <div class="chiffres">${chiffres}</div>
      ${limite}
      ${liste}
      <p class="aide">Cliquez sur une commune pour ouvrir sa fiche : loyers, parc social, demandes, bailleurs.</p>
      ${htmlLeviers()}
      ${SOURCES}`;
  }

  function htmlCommune(code) {
    const nom = idx.nomCommune.get(code) || code;
    const b = idx.bassin.get(idx.bassinDeCommune.get(code));
    const ligneLoyer = (type, libelle) => {
      const l = loyer(code, type);
      if (!l) return `<div class="ligne"><span>${libelle}</span><strong>[à venir]</strong></div>`;
      return `<div class="ligne"><span>${libelle}<small class="surface">${l.surface} m²</small></span><strong>${euros(l.mois)}<small>${l.bas != null && l.haut != null ? `de ${euros(l.bas)} à ${euros(l.haut)} · ` : ''}${virgule(l.m2, 2)} €/m²</small></strong></div>`;
    };
    const estime = loyer(code, 't1t2')?.estime;

    const p = D().parc.get(code);
    const parc = p ? `
      <div class="chiffres">
        <div class="ligne"><span>Logements sociaux</span><strong>${p.logements != null ? nombre(p.logements) : '[non publié]'}</strong></div>
        <div class="ligne"><span>Pour 100 résidences principales</span><strong>${p.densite_pour_100_rp != null ? virgule(Number(p.densite_pour_100_rp)) : '[non publié]'}</strong></div>
        <div class="ligne"><span>Taille des logements (pièces)</span></div>
        <ul class="tailles">${[[p.logements_1p, '1 p.'], [p.logements_2p, '2 p.'], [p.logements_3p, '3 p.'], [p.logements_4p, '4 p.'], [p.logements_5p_plus, '5 p. et +']].map(([v, l]) => `<li><strong>${v == null ? '–' : nombre(v)}</strong><small>${l}</small></li>`).join('')}</ul>
        <div class="ligne"><span>Loyer moyen hors charges</span><strong>${p.loyer_moyen_m2 != null ? `${virgule(Number(p.loyer_moyen_m2), 2)} €/m²` : '[non publié]'}</strong></div>
        <div class="ligne"><span>Logements vacants</span><strong>${pourcent(p.taux_vacance)}</strong></div>
        <div class="ligne"><span>Mobilité (logements libérés)</span><strong>${pourcent(p.taux_mobilite)}</strong></div>
        <div class="ligne"><span>Mises en service 2023 · 2024 · 2025</span><strong>${[p.mises_en_service_rpls_2023, p.mises_en_service_rpls_2024, p.mises_en_service_rpls_2025].map((v) => (v == null ? '–' : nombre(v))).join(' · ')}</strong></div>
      </div>
      <p class="petite-note">Mobilité : part des logements qui ont changé de locataire dans l'année. Plus elle est basse, plus il est rare qu'un logement se libère. Valeurs vides : secret statistique.</p>`
      : '<p class="petite-note">Aucun logement social recensé dans cette commune au RPLS (1er janvier 2025).</p>';

    const lignesDemande = D().demande.get(code);
    let demande = `<p class="petite-note">Commune non relevée : chiffres à lire sur <a href="${SITE_DEMANDE}" target="_blank" rel="noopener">demande-logement-social.gouv.fr</a>.</p>`;
    if (lignesDemande) {
      const triees = [...lignesDemande].sort((a, b) => a.typologie.localeCompare(b.typologie));
      const ratio = (d, a) => (a ? virgule(d / a) : (d ? 'aucune' : '–'));
      const fragile = triees.some((l) => l.demandes_en_attente > 0 && l.logements_attribues > 0 && l.logements_attribues < 5);
      let td = 0; let ta = 0; let tl = 0;
      for (const l of triees) { td += l.demandes_en_attente || 0; ta += l.logements_attribues || 0; tl += l.logements || 0; }
      demande = `
        <table class="tableau-logement">
          <thead><tr><th scope="col">Type</th><th scope="col">Parc</th><th scope="col">Demandes</th><th scope="col">Attribués</th><th scope="col">Pour 1</th></tr></thead>
          <tbody>${triees.map((l) => `<tr><th scope="row">${esc(l.typologie)}</th><td>${nombre(l.logements ?? 0)}</td><td>${nombre(l.demandes_en_attente ?? 0)}</td><td>${nombre(l.logements_attribues ?? 0)}</td><td>${ratio(l.demandes_en_attente || 0, l.logements_attribues || 0)}</td></tr>`).join('')}</tbody>
          <tfoot><tr><th scope="row">Total</th><td>${nombre(tl)}</td><td>${nombre(td)}</td><td>${nombre(ta)}</td><td>${ratio(td, ta)}</td></tr></tfoot>
        </table>
        <p class="petite-note">« Pour 1 » : demandes en attente pour 1 logement attribué en 2025.${fragile ? " Moins de 5 attributions sur certaines lignes : chiffre fragile." : ''}</p>`;
    }

    const bailleurs = (D().bailleurs.get(code) || []).sort((a, b) => (b.logements || 0) - (a.logements || 0));
    const listeBailleurs = bailleurs.length
      ? `<ul class="liste-bailleurs">${bailleurs.map((x) => `<li><span>${esc(x.bailleur)}</span><span class="nb">${nombre(x.logements ?? 0)} logements · ${nombre(x.logements_attribues ?? 0)} attribués</span></li>`).join('')}</ul>`
      : '<p class="petite-note">Bailleurs : non relevés pour cette commune.</p>';

    return `
      ${haut('<span class="badge" style="background:' + TYPES.logement.color + '">Logement</span>', 'Fermer la fiche')}
      <div><h2>${esc(nom)}</h2><span class="sous-titre">${b ? esc(b.nom_affiche) : ''}</span></div>
      <div class="rubrique"><strong>Logement privé (loyer par mois, charges comprises)</strong></div>
      <div class="chiffres chiffres-loyers">
        ${ligneLoyer('t1t2', 'T1-T2')}
        ${ligneLoyer('t3plus', 'T3 et plus')}
        ${ligneLoyer('maison', 'Maison')}
      </div>
      <p class="petite-note">${estime ? "Peu d'annonces dans cette commune : loyers estimés à partir des communes voisines. " : ''}Estimations ANIL, à partir des données du Groupe SeLoger et de leboncoin (2025).</p>
      <div class="rubrique"><strong>Logement social</strong></div>
      ${parc}
      <div class="rubrique"><strong>Demandes et attributions 2025</strong></div>
      ${demande}
      <div class="rubrique"><strong>Bailleurs sociaux</strong></div>
      ${listeBailleurs}
      ${htmlLeviers()}
      ${SOURCES}`;
  }

  function htmlStructure(s) {
    const champ = (v) => (v ? esc(v) : '[à venir]');
    const ville = idx.nomCommune.get(s.commune_insee) || '';
    return `
      ${haut(`<span class="badge" style="background:${TYPES.logement.color}">${esc(TYPES.logement.label)}</span>`, 'Fermer la fiche')}
      <div><h2>${esc(s.nom)}</h2><span class="sous-titre">${s.categorie ? `${esc(s.categorie)} · ` : ''}${sansAccueil(s) ? 'Sans accueil physique' : esc(ville)}</span></div>
      <div class="rubrique"><strong>Ce qu'elle apporte</strong><span>${champ(s.apporte)}</span></div>
      <div class="rubrique"><strong>Comment orienter</strong><span>${champ(s.comment_orienter)}</span></div>
      <div class="fiche-actions"><a class="bouton bouton-secondaire" href="${lienTheme('structures', etat.bassin)}">Voir dans le thème Structures</a></div>`;
  }

  function htmlListe() {
    const liste = etat.liste.map(trouver).filter(Boolean);
    return `
      ${haut('<span class="sur-titre">Structures Logement</span>', 'Fermer la liste')}
      <h2>${nombre(liste.length)} ${liste.length > 1 ? 'fiches' : 'fiche'}</h2>
      <ul class="liste-groupe">
        ${liste.map((x) => `<li><button type="button" data-structure="${esc(x.id)}"><span class="rond" style="background:${TYPES.logement.color}">${icon('logement', 14)}</span><span>${esc(x.nom)}${x.categorie ? `<small>${esc(x.categorie)}</small>` : ''}</span></button></li>`).join('')}
      </ul>`;
  }

  function htmlFiche() {
    if (etat.selection && trouver(etat.selection)) return htmlStructure(trouver(etat.selection));
    if (etat.liste) return htmlListe();
    if (etat.commune && D()) return htmlCommune(etat.commune);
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
      const page = racine.querySelector('.page-logement');
      const plein = installerPleinEcran(racine, page, filtres, () => true);
      let detruit = false;
      let trajet = null;

      // Structures : toutes masquées, sauf le type Logement quand le bouton est activé.
      const masques = () => new Set(Object.keys(TYPES).filter((k) => !(etat.structures && k === 'logement')));

      const carte = creerCarte(cadre, {
        ref,
        marges: () => (MOBILE()
          ? { haut: 90, droite: 16, bas: fiche.classList.contains('zone') ? 70 : Math.min(fiche.offsetHeight, cadre.offsetHeight * 0.45) + 16, gauche: 16 }
          : plein.actif() ? { haut: 80, droite: fiche.classList.contains('zone') ? 80 : fiche.offsetWidth + 110, bas: 40, gauche: 40 }
            : { haut: 28, droite: 60, bas: 28, gauche: 28 }),
        surBassin: (code) => choisirBassin(code),
        surStructure: (id) => ouvrir({ selection: id, liste: null }),
        surGroupe: (ids) => ouvrir({ selection: null, liste: ids }),
        surSansAccueil: () => ouvrir({ selection: null, liste: structuresLogement().filter(sansAccueil).map((s) => s.id) }),
        surFond: () => { if (etat.commune || etat.selection || etat.liste) ouvrir({ commune: null, selection: null, liste: null }); },
        communes: {
          couleur,
          bulle: (code) => `<strong>${esc(idx.nomCommune.get(code) || code)}</strong><br>${esc(D() ? valeur(code).texte : 'chargement…')}`,
          surCommune: (code) => ouvrir({ commune: code, selection: null, liste: null })
        }
      });
      partenaires.attacher(carte); // pastilles des partenaires du suivi de prospection

      function ouvrir(changements) {
        if (trajet && (changements.commune || changements.selection || changements.liste)) trajet.fermer();
        Object.assign(etat, changements);
        maj();
        fiche.scrollTop = 0;
      }

      function choisirBassin(code) {
        etat.bassin = code || null;
        ouvrir({ commune: null, selection: null, liste: null });
        carte.zoomer(etat.bassin);
      }

      function maj() {
        synchroniserZoom(racine, etat.bassin);
        racine.querySelectorAll('[data-bassin]').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.bassin || null) === etat.bassin)));
        racine.querySelectorAll('[data-indicateur]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.indicateur === etat.indicateur)));
        racine.querySelectorAll('[data-typo]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.typo === etat.typo)));
        racine.querySelector('#groupe-typo').hidden = etat.indicateur !== 'tension';
        racine.querySelector('[data-action="structures"]').setAttribute('aria-pressed', String(etat.structures));
        racine.querySelector('#nb-structures').textContent = nombre(structuresLogement().length);
        racine.querySelectorAll('.pilule-theme[href]').forEach((a) => { a.href = lienTheme(new URLSearchParams(a.getAttribute('href').split('?')[1]).get('theme'), etat.bassin); });
        const def = DEF[etat.indicateur];
        racine.querySelector('#resume-filtres').textContent = `${nomZone()} · ${def.court}${etat.indicateur === 'tension' ? ` ${LIBELLE_TYPO[etat.typo]}` : ''}`;
        racine.querySelector('#legende-carte').innerHTML = htmlLegende(true);
        fiche.classList.toggle('zone', !etat.commune && !etat.selection && !etat.liste);
        fiche.innerHTML = htmlFiche();
        carte.choisirCommune(etat.commune);
        carte.filtrer(masques(), etat.selection, false);
      }

      const surClic = (e) => {
        const b = e.target.closest('[data-bassin]');
        if (b) return choisirBassin(b.dataset.bassin);
        const i = e.target.closest('[data-indicateur]');
        if (i) { etat.indicateur = i.dataset.indicateur; return maj(); }
        const t = e.target.closest('[data-typo]');
        if (t) { etat.typo = t.dataset.typo; return maj(); }
        const c = e.target.closest('[data-commune]');
        if (c) return ouvrir({ commune: c.dataset.commune, selection: null, liste: null });
        const st = e.target.closest('[data-structure]');
        if (st) return ouvrir({ selection: st.dataset.structure });
        const a = e.target.closest('[data-action]');
        if (!a) return;
        const action = a.dataset.action;
        if (action === 'fermer') {
          if (etat.selection && etat.liste) return ouvrir({ selection: null });
          return ouvrir({ commune: null, selection: null, liste: null });
        }
        if (action === 'structures') {
          etat.structures = !etat.structures;
          if (!etat.structures) { etat.selection = null; etat.liste = null; }
          return maj();
        }
        if (action === 'toute-aude') choisirBassin(null);
        if (action === 'plein-ecran') plein.basculer();
        if (action === 'filtres') {
          basculerFiltres(racine, filtres);
        }
      };
      racine.addEventListener('click', surClic);
      carte.zoomer(etat.bassin, false);
      // Temps de trajet : loyer T1-T2 et tension de chaque commune ; loyer médian de la zone.
      trajet = installerOutilsCarte({
        cadre, carte: () => carte, ref,
        infoCommune: (code) => {
          if (!D()) return '';
          const l = loyer(code, 't1t2');
          const t = demandes(code, 'petits');
          const tension = t && t.attributions ? ` · tension ${virgule(t.demandes / t.attributions)}` : t && t.demandes ? ' · aucune attribution' : '';
          return l ? `T1-T2 ${euros(l.mois)}${tension}` : '';
        },
        resume: (zone, communes) => {
          if (!D()) return '';
          const montants = communes.map((c) => loyer(c.code, 't1t2')?.mois).filter((v) => v != null);
          const relevees = communes.filter((c) => D().demande.has(c.code)).length;
          return `<div class="chiffres">
            <div class="ligne"><span>Loyer privé T1-T2 médian des communes</span><strong>${montants.length ? euros(mediane(montants)) : '[à venir]'}</strong></div>
            <div class="ligne"><span>Villes relevées (logement social)</span><strong>${nombre(relevees)}</strong></div>
          </div>`;
        },
        surCommune: (code) => ouvrir({ commune: code, selection: null, liste: null })
      });
      maj();

      chargerLogement()
        .then((d) => { if (detruit) return; etat.donnees = d; carte.colorierCommunes(); maj(); trajet.rafraichir(); })
        .catch((e) => { if (detruit) return; etat.erreur = `${e.message}. Vérifiez la connexion internet, puis rechargez la page.`; maj(); });

      return () => {
        detruit = true;
        racine.removeEventListener('click', surClic);
        trajet.detruire();
        plein.detruire();
        partenaires.detruire();
        carte.detruire();
      };
    }
  };
}
