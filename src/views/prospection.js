// Prospection : entreprises de l'Aude (base Sirene) sur la même carte que la Carte de l'emploi.
// Rien n'est affiché tant qu'on n'a pas choisi un secteur, une commune ou un nom.
import { icon, TYPES } from '../lib/icons.js';
import { esc, nombre, index } from '../lib/outils.js';
import { creerCarte, COULEUR_ENTREPRISE } from '../lib/carte.js';
import { chargerNaf, chercherEntreprises, compterEntreprises } from '../lib/db.js';
import { installerPleinEcran } from '../lib/plein-ecran.js';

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

export function vueProspection(ref) {
  const idx = index(ref);
  const bassins = ORDRE.map((c) => idx.bassin.get(c)).filter(Boolean);
  const communesTriees = [...ref.communes].sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  const etat = {
    bassin: null, commune: '', section: '', division: '', taille: '', inconnus: false, texte: '',
    structures: false, resultats: null, total: 0, recherche: 0, chargement: false, erreur: '',
    selection: null, liste: null, affichees: PAR_PAGE, naf: null, comptes: null
  };

  const html = `
    <main class="contenu page-carte page-prospection" id="contenu">
      <header class="entete-carte">
        <h1>Prospection</h1>
        <span class="mention">Entreprises : base Sirene (INSEE) · limites des bassins provisoires</span>
      </header>
      <div class="filtres">
        <button type="button" class="bouton-filtres" data-action="filtres" aria-expanded="false">${icon('filtres', 18)}<span>Filtres</span><span class="resume-filtres" id="resume-filtres"></span></button>
        <div class="filtre-ligne" role="group" aria-label="Zone">
          <span class="filtre-libelle">Zone</span>
          <button type="button" class="pilule pilule-zoom" data-bassin="">Toute l'Aude</button>
          ${bassins.map((b) => `<button type="button" class="pilule pilule-zoom" data-bassin="${esc(b.code)}">${esc(b.nom_affiche)}</button>`).join('')}
        </div>
        <form class="filtre-ligne filtres-prospection" data-action="chercher" role="search" aria-label="Rechercher des entreprises">
          <span class="filtre-libelle">Chercher</span>
          <label class="choix"><span class="visuellement-cache">Commune</span><select name="commune" id="p-commune"></select></label>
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
          <button type="button" class="pilule pilule-structures" data-action="structures" aria-pressed="false">${icon('passerelles', 16)}Afficher aussi les structures</button>
        </form>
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

  const criteres = () => Boolean(etat.commune || etat.section || etat.division || etat.texte.length >= 3);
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
      <span class="sur-titre">Prospection</span>
      <h2>Trouver des entreprises</h2>
      ${etat.erreur ? `<p class="message-erreur" role="alert">${esc(etat.erreur)}</p>` : ''}
      <p class="aide">Choisissez un secteur, une commune ou tapez un nom : les entreprises s'affichent alors sur la carte et dans la liste.</p>
      <div class="chiffres">
        <div class="ligne"><span>Effectif connu (1 salarié et plus)</span><strong>${c ? nombre(c.lot1) : '…'}</strong></div>
        <div class="ligne"><span>Employeurs à effectif non connu</span><strong>${c ? (c.lot2 ? nombre(c.lot2) : '[à venir]') : '…'}</strong></div>
      </div>
      <p class="petite-note">Établissements actifs de l'Aude, base Sirene de l'INSEE. Les intérims et les auto-écoles sont dans les structures (bouton « Afficher aussi les structures »). Les établissements en diffusion partielle ne sont pas repris.</p>
      <div class="rubrique"><strong>Métiers qui recrutent dans ce secteur</strong><span>[à venir] Le lien entre secteurs d'activité et métiers de l'enquête BMO reste à construire.</span></div>`;
  }

  function htmlResultats() {
    if (etat.chargement) return `<span class="sur-titre">${esc(nomZone())}</span><h2>Recherche…</h2><p class="aide">Lecture des entreprises.</p>`;
    const r = etat.resultats || [];
    const reparti = GROUPES_TAILLE.map((g) => ({ ...g, n: r.filter((e) => g.codes.includes(e.tranche_effectif)).length }));
    const inconnus = r.filter((e) => !e.tranche_effectif).length;
    const secteur = etat.division ? libelleNaf(etat.division) : etat.section ? libelleNaf(etat.section) : '';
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
      <div class="rubrique rubrique-contacts"><strong>Adresse</strong><span>${esc(e.adresse || '[à venir]')}</span>${e.lat == null ? '<span class="horaires">Position inconnue : placée au centre de la commune.</span>' : ''}</div>
      <div class="rubrique"><strong>Établissement</strong><span>${e.siege ? 'Siège de l\'entreprise' : 'Établissement secondaire'}${e.ess ? ' · Économie sociale et solidaire' : ''}${e.date_creation ? ` · créé le ${esc(dateFr(e.date_creation))}` : ''}</span></div>
      <div class="rubrique rubrique-contacts"><strong>Pour aller plus loin</strong>
        <a href="https://annuaire-entreprises.data.gouv.fr/etablissement/${esc(e.siret)}" target="_blank" rel="noopener">Fiche sur l'Annuaire des entreprises</a>
        <a href="https://www.google.com/search?q=${recherche}" target="_blank" rel="noopener">Chercher un site ou un téléphone</a>
      </div>
      <p class="petite-note">Source : base Sirene (INSEE)${e.date_maj_sirene ? `, mise à jour du ${esc(dateFr(e.date_maj_sirene))}` : ''}. SIRET ${esc(e.siret)}. Pas de contact dans Sirene : à compléter après échange.</p>
      <div class="fiche-actions">
        <a class="bouton" href="#/bientot/contact">Noter un contact</a>
        ${etat.liste ? '<button type="button" class="bouton bouton-secondaire" data-action="retour-liste">Retour à la liste</button>' : ''}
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
      <p class="petite-note">Pour corriger cette fiche, ouvrez-la dans la Carte de l'emploi.</p>
      <div class="fiche-actions">
        <a class="bouton" href="#/carte">Carte de l'emploi</a>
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
      const cadre = racine.querySelector('#cadre-carte');
      const fiche = racine.querySelector('#fiche');
      const filtres = racine.querySelector('.filtres');
      const page = racine.querySelector('.page-prospection');
      const form = racine.querySelector('form[data-action="chercher"]');
      const plein = installerPleinEcran(racine, page, filtres);
      let carte = null;
      let minuterie = null;
      let detruit = false;

      // Toutes les structures masquées sauf si le bouton est activé (l'hébergement temporaire reste masqué).
      const masques = () => new Set(Object.keys(TYPES).filter((k) => !etat.structures || k === 'hebergement'));

      function remplirCommunes() {
        const liste = communesTriees.filter((c) => !etat.bassin || c.bassin_code === etat.bassin);
        if (etat.commune && !liste.some((c) => c.code_insee === etat.commune)) etat.commune = '';
        form.commune.innerHTML = '<option value="">Toutes les communes</option>'
          + liste.map((c) => `<option value="${esc(c.code_insee)}"${c.code_insee === etat.commune ? ' selected' : ''}>${esc(c.nom)}</option>`).join('');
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
        carte.zoomer(etat.bassin, false);
      }

      function ouvrir(ch) {
        Object.assign(etat, ch);
        maj();
        fiche.scrollTop = 0;
      }

      function maj() {
        racine.querySelectorAll('[data-bassin]').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.bassin || null) === etat.bassin)));
        racine.querySelector('[data-action="structures"]').setAttribute('aria-pressed', String(etat.structures));
        racine.querySelector('#encart-nom').textContent = nomZone();
        const n = etat.resultats?.length || 0;
        racine.querySelector('#encart-nb').textContent = !criteres() ? 'Choisissez un secteur ou une commune'
          : etat.chargement ? 'Recherche…' : `${nombre(n)} entreprise${n > 1 ? 's' : ''} sur la carte`;
        racine.querySelector('#resume-filtres').textContent = [nomZone(), etat.section ? libelleNaf(etat.division || etat.section) : ''].filter(Boolean).join(' · ');
        fiche.classList.toggle('zone', !criteres() && !etat.selection && !etat.liste);
        fiche.classList.toggle('resultats', criteres() && !etat.selection && !etat.liste);
        fiche.innerHTML = htmlFiche();
        carte.filtrer(masques(), etat.selection);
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
          const r = await chercherEntreprises({ communes, section: etat.section, division: etat.division, taille: etat.taille, inconnus: etat.inconnus, texte: etat.texte.length >= 3 ? etat.texte : '' });
          if (numero !== etat.recherche || detruit) return; // une recherche plus récente est en cours
          Object.assign(etat, { resultats: r.lignes, total: r.total, chargement: false });
          carte.entreprises(r.lignes);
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
        if (action === 'plus') { etat.affichees += PAR_PAGE; return maj(); }
        if (action === 'structures') { etat.structures = !etat.structures; return maj(); }
        if (action === 'toute-aude') return choisirBassin(null);
        if (action === 'plein-ecran') {
          plein.basculer();
          // Recadrer une fois la page redimensionnée : la liste couvre la droite de la carte en plein écran.
          setTimeout(() => { if (!detruit) { if (etat.resultats?.length) carte.cadrerEntreprises(); else carte.zoomer(etat.bassin); } }, 400);
          return;
        }
        if (action === 'filtres') {
          const ouvert = filtres.classList.toggle('ouverts');
          a.setAttribute('aria-expanded', String(ouvert));
        }
      };
      const surChangement = (e) => {
        const f = e.target;
        if (!form.contains(f)) return;
        if (f.name === 'texte') return; // le nom est cherché pendant la frappe (voir surSaisie)
        if (f.name === 'section') { etat.section = f.value; etat.division = ''; remplirNaf(); }
        if (f.name === 'division') etat.division = f.value;
        if (f.name === 'commune') etat.commune = f.value;
        if (f.name === 'taille') etat.taille = f.value;
        if (f.name === 'inconnus') etat.inconnus = f.checked;
        chercher();
      };
      const surSaisie = (e) => {
        if (e.target.name !== 'texte') return;
        clearTimeout(minuterie);
        minuterie = setTimeout(() => {
          const t = e.target.value.trim();
          const avant = etat.texte.length >= 3 ? etat.texte : '';
          etat.texte = t;
          if ((t.length >= 3 ? t : '') !== avant) chercher();
        }, 400);
      };
      const surEnvoi = (e) => { if (e.target === form) e.preventDefault(); };

      racine.addEventListener('click', surClic);
      racine.addEventListener('change', surChangement);
      racine.addEventListener('input', surSaisie);
      racine.addEventListener('submit', surEnvoi);
      remplirCommunes();
      construireCarte();
      maj();

      chargerNaf().then((naf) => { etat.naf = naf; remplirNaf(); if (!detruit) maj(); })
        .catch((e) => { etat.erreur = `Nomenclature indisponible : ${e.message}. Le script 09 a-t-il été lancé ?`; if (!detruit) maj(); });
      compterEntreprises().then((c) => { etat.comptes = c; if (!detruit && !criteres()) maj(); })
        .catch(() => { etat.comptes = { lot1: 0, lot2: 0 }; if (!detruit) maj(); });

      return () => {
        detruit = true;
        clearTimeout(minuterie);
        racine.removeEventListener('click', surClic);
        racine.removeEventListener('change', surChangement);
        racine.removeEventListener('input', surSaisie);
        racine.removeEventListener('submit', surEnvoi);
        plein.detruire();
        carte.detruire();
      };
    }
  };
}

