// Écran 2 (ordinateur) et écran 3 (téléphone) — Carte de l'emploi.
import { icon, TYPES } from '../lib/icons.js';
import { esc, nombre, index, chiffresBmo } from '../lib/outils.js';
import { creerCarte, SOURCE_CARTE } from '../lib/carte.js';

const ORDRE = ['7647', '7630', '7632', '7631'];
const MOBILE = () => window.matchMedia('(max-width: 760px)').matches;

export function vueCarte(ref) {
  const idx = index(ref);
  const bassins = ORDRE.map((c) => idx.bassin.get(c)).filter(Boolean);
  const etat = { bassin: null, selection: null, masques: new Set() };

  const html = `
    <main class="contenu page-carte" id="contenu">
      <header class="entete-carte">
        <h1>Carte de l'emploi</h1>
        <span class="mention">Limites des bassins provisoires (par intercommunalité) · chiffres : enquête BMO 2026, France Travail</span>
      </header>
      <div class="filtres">
        <form class="recherche recherche-carte" role="search" data-action="recherche">
          ${icon('loupe', 18)}
          <label for="qm" class="visuellement-cache">Rechercher</label>
          <input id="qm" name="q" type="search" placeholder="Structure, métier, sigle…" autocomplete="off">
        </form>
        <div class="filtre-ligne" role="group" aria-label="Zoom">
          <span class="filtre-libelle">Zoom</span>
          <button type="button" class="pilule pilule-zoom" data-bassin="">Toute l'Aude</button>
          ${bassins.map((b) => `<button type="button" class="pilule pilule-zoom" data-bassin="${esc(b.code)}">${esc(b.nom_affiche)}</button>`).join('')}
        </div>
        <div class="filtre-ligne" role="group" aria-label="Types de besoins affichés">
          <span class="filtre-libelle">Besoins</span>
          ${Object.entries(TYPES).map(([k, t]) => `<button type="button" class="pilule pilule-type" data-type="${k}" aria-pressed="true"><span class="rond" style="background:${t.color}"></span>${esc(t.label)}</button>`).join('')}
        </div>
      </div>
      <div class="zone-carte">
        <div class="cadre-carte" id="cadre-carte">
          <div class="encart-zone" aria-live="polite"><strong id="encart-nom"></strong><span id="encart-nb"></span></div>
          <button type="button" class="bouton-recadrer" data-action="toute-aude" aria-label="Revenir à toute l'Aude" title="Revenir à toute l'Aude">${icon('recadrer')}</button>
          <span class="source-carte">Contours : ${esc(SOURCE_CARTE)}</span>
        </div>
        <aside class="fiche" id="fiche" aria-live="polite"></aside>
      </div>
    </main>`;

  function structuresVisibles() {
    return ref.structures.filter((s) => !etat.masques.has(s.type_besoin)
      && (!etat.bassin || idx.bassinDeCommune.get(s.commune_insee) === etat.bassin));
  }

  function nomZone() {
    return etat.bassin ? idx.bassin.get(etat.bassin)?.nom_affiche : "Toute l'Aude";
  }

  function htmlFiche() {
    const s = ref.structures.find((x) => x.id === etat.selection);
    if (s) {
      const t = TYPES[s.type_besoin];
      const ville = idx.nomCommune.get(s.commune_insee) || '';
      const b = idx.bassin.get(idx.bassinDeCommune.get(s.commune_insee));
      const champ = (v) => (v ? esc(v) : '[à venir]');
      return `
        <span class="poignee" aria-hidden="true"></span>
        <div class="fiche-haut">
          <span class="badge" style="background:${t.color}">${esc(t.label)}</span>
          <button type="button" class="bouton-fermer" data-action="fermer" aria-label="Fermer la fiche">${icon('fermer', 16)}</button>
        </div>
        <div><h2>${esc(s.nom)}</h2><span class="sous-titre">${esc(ville)}${b ? ` · ${esc(b.nom_affiche)}` : ''}</span></div>
        <div class="rubrique"><strong>Ce qu'elle apporte</strong><span>${champ(s.apporte)}</span></div>
        <div class="rubrique rubrique-pour-qui"><strong>Pour qui</strong><span>${champ(s.pour_qui)}</span></div>
        <div class="rubrique"><strong>Comment orienter</strong><span>${champ(s.comment_orienter)}</span></div>
        <div class="fiche-actions">
          <a class="bouton" href="#/bientot/passerelles">Voir la fiche complète</a>
          <a class="bouton bouton-secondaire bouton-contacts" href="#/bientot/passerelles">Contacts</a>
        </div>`;
    }
    const c = chiffresBmo(ref, etat.bassin);
    const nbStruct = structuresVisibles().length;
    return `
      <span class="sur-titre">Zone affichée</span>
      <h2>${esc(nomZone())}</h2>
      <div class="chiffres">
        <div class="ligne"><span>Structures repérées</span><strong>${nbStruct ? nombre(nbStruct) : '[à venir]'}</strong></div>
        <div class="ligne"><span>Projets de recrutement 2026</span><strong>${nombre(c.total)}</strong></div>
        <div class="ligne"><span>Demandeurs d'emploi</span><strong>[à venir]</strong></div>
      </div>
      <p class="petite-note">Projets publiés par l'enquête BMO 2026, hors chiffres non publiés (secret statistique).</p>
      <div class="rubrique">
        <strong class="sur-titre">Métiers qui recrutent le plus</strong>
        <ol class="metiers">
          ${c.top.map((m) => `<li><span>${esc(m.libelle)}${m.saisonConnue && m.saisonniers ? `<span class="saison">dont ${nombre(m.saisonniers)} saisonniers</span>` : ''}</span><span class="nb">${nombre(m.projets)}</span></li>`).join('')}
        </ol>
      </div>
      <p class="aide">Cliquez sur un bassin pour zoomer, ou sur une pastille pour ouvrir la fiche de la structure.</p>`;
  }

  return {
    html,
    monter(racine) {
      const cadre = racine.querySelector('#cadre-carte');
      const fiche = racine.querySelector('#fiche');
      const filtres = racine.querySelector('.filtres');

      const carte = creerCarte(cadre, {
        ref,
        marges: () => (MOBILE()
          ? { haut: filtres.offsetHeight + 30, droite: 16, bas: 70, gauche: 16 }
          : { haut: 28, droite: 28, bas: 28, gauche: 28 }),
        surBassin: (code) => choisirBassin(code),
        surStructure: (id) => { etat.selection = id; maj(); },
        surFond: () => { if (etat.selection) { etat.selection = null; maj(); } }
      });

      function choisirBassin(code) {
        etat.bassin = code || null;
        etat.selection = null;
        carte.zoomer(etat.bassin);
        maj();
      }

      function maj() {
        racine.querySelectorAll('[data-bassin]').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.bassin || null) === etat.bassin)));
        racine.querySelectorAll('[data-type]').forEach((b) => b.setAttribute('aria-pressed', String(!etat.masques.has(b.dataset.type))));
        racine.querySelector('#encart-nom').textContent = nomZone();
        const n = structuresVisibles().length;
        racine.querySelector('#encart-nb').textContent = n ? `${nombre(n)} structure${n > 1 ? 's' : ''} affichée${n > 1 ? 's' : ''}` : 'Aucune structure enregistrée [à venir]';
        fiche.classList.toggle('zone', !etat.selection);
        fiche.innerHTML = htmlFiche();
        carte.filtrer(etat.masques, etat.selection);
      }

      const surClic = (e) => {
        const b = e.target.closest('[data-bassin]');
        if (b) return choisirBassin(b.dataset.bassin);
        const t = e.target.closest('[data-type]');
        if (t) {
          const k = t.dataset.type;
          if (etat.masques.has(k)) etat.masques.delete(k); else etat.masques.add(k);
          const sel = ref.structures.find((x) => x.id === etat.selection);
          if (sel && etat.masques.has(sel.type_besoin)) etat.selection = null;
          return maj();
        }
        const a = e.target.closest('[data-action]');
        if (!a) return;
        if (a.dataset.action === 'fermer') { etat.selection = null; maj(); }
        if (a.dataset.action === 'toute-aude') choisirBassin(null);
      };
      racine.addEventListener('click', surClic);
      maj();
      return () => { racine.removeEventListener('click', surClic); carte.detruire(); };
    }
  };
}
