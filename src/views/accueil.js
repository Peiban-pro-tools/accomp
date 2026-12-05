// Écran 1 — Accueil : le menu sert à naviguer, l'accueil sert à agir.
import { icon, TYPES } from '../lib/icons.js';
import { esc, dateDuJour, index, nombre } from '../lib/outils.js';
import { creerCarte, SOURCE_CARTE } from '../lib/apercu.js';
import { THEMES, lienTheme } from '../lib/themes.js';

const ACTIONS = [
  { route: 'bientot/offre', icone: 'ajouter', titre: 'Enregistrer une offre repérée', texte: 'Lien, métier, bassin, type de contrat : en 30 secondes.' },
  { route: 'bientot/structure', icone: 'structure', titre: 'Ajouter une structure', texte: "Une nouvelle passerelle pour l'annuaire et la carte." },
  { route: 'prospection?nouveau=1', icone: 'contact', titre: 'Ajouter un contact', texte: 'Entreprise, partenaire, logement : une relance à prévoir.' },
  { route: 'bientot/sigles', icone: 'loupe', titre: 'Chercher un sigle', texte: 'Retrouver un sigle et son sens en un instant.' }
];

// Ordre de la légende, comme dans la maquette (d'ouest en est).
const ORDRE = ['7647', '7630', '7632', '7631'];

function sigleDuJour(sigles) {
  if (!sigles.length) return null;
  const jour = Math.floor(Date.now() / 86400000);
  return sigles[jour % sigles.length];
}

export function vueAccueil(ref) {
  const idx = index(ref);
  const sigle = sigleDuJour(ref.sigles);
  const bassins = ORDRE.map((c) => idx.bassin.get(c)).filter(Boolean);
  const recents = ref.structures.filter((s) => s.origine === 'manuel').slice(0, 3);

  const html = `
    <main class="contenu" id="contenu">
      <header class="entete">
        <div>
          <p class="date">${esc(dateDuJour())}</p>
          <h1>Bonjour Ophélie</h1>
        </div>
        <form class="recherche" role="search" data-action="recherche">
          ${icon('loupe', 18)}
          <label for="q" class="visuellement-cache">Rechercher</label>
          <input id="q" name="q" type="search" placeholder="Une structure, un métier, un sigle…" autocomplete="off">
        </form>
      </header>

      <section class="actions" aria-labelledby="titre-actions">
        <h2 class="sur-titre" id="titre-actions">Actions rapides</h2>
        <div class="grille-actions">
          ${ACTIONS.map((a) => `
            <a class="tuile" href="#/${a.route}">
              <span class="tuile-icone">${icon(a.icone, 22)}</span>
              <span class="tuile-texte"><strong>${esc(a.titre)}</strong><span>${esc(a.texte)}</span></span>
            </a>`).join('')}
        </div>
      </section>

      <div class="rangee">
        <section class="panneau apercu" aria-labelledby="titre-apercu">
          <div class="panneau-titre">
            <h2 id="titre-apercu">La carte</h2>
          </div>
          <p class="apercu-intro">Une seule carte de l'Aude, avec plusieurs thèmes. On passe de l'un à l'autre en haut de la carte, sans perdre le bassin choisi.</p>
          <div class="raccourcis-themes">
            ${THEMES.map((t) => (t.bientot
              ? `<span class="raccourci-theme" aria-disabled="true"><span class="tuile-icone">${icon(t.icone, 20)}</span><span><strong>${esc(t.libelle)} <small>bientôt</small></strong><span>${esc(t.aide)}</span></span></span>`
              : `<a class="raccourci-theme" href="${lienTheme(t.code)}"><span class="tuile-icone">${icon(t.icone, 20)}</span><span><strong>${esc(t.libelle)}</strong><span>${esc(t.aide)}</span></span></a>`)).join('')}
          </div>
          <div class="apercu-corps">
            <div class="apercu-carte" id="apercu-carte"></div>
            <ul class="legende">
              ${bassins.map((b) => `<li><span class="carre" style="background:${esc(b.couleur)}"></span>${esc(b.nom_affiche)}</li>`).join('')}
              <li><span class="note">Limites provisoires (par intercommunalité), à confirmer avec les agences France Travail. Contours : ${esc(SOURCE_CARTE)}.</span></li>
            </ul>
          </div>
        </section>

        <div class="colonne-droite">
          <section class="sigle-du-jour" aria-label="Sigle du jour">
            <span class="sur-titre">Sigle du jour</span>
            ${sigle
              ? `<strong class="sigle">${esc(sigle.sigle)}</strong><span>${esc(sigle.developpe)}${sigle.definition ? ` : ${esc(sigle.definition)}` : ''}</span>`
              : '<span>Le lexique est encore vide. Le premier sigle ajouté apparaîtra ici [à venir].</span>'}
          </section>
          <section class="panneau" aria-labelledby="titre-ajouts">
            <h2 class="petit" id="titre-ajouts">Ajouts récents</h2>
            ${recents.length
              ? recents.map((s) => {
                  const t = TYPES[s.type_besoin];
                  const ville = idx.nomCommune.get(s.commune_insee) || '';
                  return `<div class="ajout"><span class="rond" style="background:${t ? t.color : '#999'}">${icon(s.type_besoin, 16)}</span><span>${esc(s.nom)}${ville ? ` — ${esc(ville)}` : ''}</span></div>`;
                }).join('')
              : `<p class="vide">Aucun ajout manuel pour l'instant. ${nombre(ref.structures.length)} structures importées des sources officielles.</p>`}
          </section>
        </div>
      </div>
    </main>`;

  return {
    html,
    monter(racine) {
      const carte = creerCarte(racine.querySelector('#apercu-carte'), {
        ref, mode: 'apercu', marges: () => ({ haut: 14, droite: 14, bas: 14, gauche: 14 })
      });
      return () => carte.detruire();
    }
  };
}
