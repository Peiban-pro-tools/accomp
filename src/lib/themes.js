// Carte à thèmes : une seule carte, plusieurs entrées (Structures, Emploi, Logement).
import { icon } from './icons.js';
import { esc } from './outils.js';

export const THEMES = [
  { code: 'structures', libelle: 'Structures', icone: 'passerelles', aide: 'Les lieux utiles pour les démarches : droits, emploi, formation, logement, mobilité.' },
  { code: 'emploi', libelle: 'Emploi', icone: 'emploi', aide: "Les entreprises du département, les structures d'insertion et les métiers qui recrutent." },
  { code: 'logement', libelle: 'Logement', icone: 'logement', aide: 'Logement social et logement privé : où chercher, à quel prix, avec quels leviers.' }
];

export const themeValide = (code) => (THEMES.some((t) => t.code === code && !t.bientot) ? code : 'structures');

// Adresse d'un thème ; on garde le bassin choisi quand on change de thème.
export function lienTheme(code, bassin) {
  const p = new URLSearchParams({ theme: code });
  if (bassin) p.set('bassin', bassin);
  return `#/carte?${p}`;
}

// Rangée « Thème » au-dessus des filtres (toujours visible, même filtres repliés).
export function ligneThemes(actif, bassin = null) {
  return `
    <nav class="filtre-ligne ligne-themes" aria-label="Thème de la carte">
      <span class="filtre-libelle">Thème</span>
      ${THEMES.map((t) => (t.bientot
        ? `<span class="pilule pilule-theme" aria-disabled="true" title="${esc(t.aide)}">${icon(t.icone, 16)}${esc(t.libelle)}<small>bientôt</small></span>`
        : `<a class="pilule pilule-theme" href="${lienTheme(t.code, bassin)}"${t.code === actif ? ' aria-current="page"' : ''} title="${esc(t.aide)}">${icon(t.icone, 16)}${esc(t.libelle)}</a>`)).join('')}
    </nav>`;
}

// Barre au-dessus de la carte, commune aux trois thèmes : Thème, Zoom (liste déroulante) et bouton « Filtres ».
// Les autres réglages sont dans .panneau-filtres, déplié sous la barre (ordinateur) ou en feuille du bas (téléphone).
export function barreCarte(actif, bassin, bassins) {
  return `
    <div class="barre-carte">
      ${ligneThemes(actif, bassin)}
      <label class="choix-zoom"><span class="visuellement-cache">Zoom</span>
        <select data-zoom><option value="">Toute l'Aude</option>${bassins.map((b) => `<option value="${esc(b.code)}"${b.code === bassin ? ' selected' : ''}>${esc(b.nom_affiche)}</option>`).join('')}</select>
      </label>
      <button type="button" class="bouton-filtres" data-action="filtres" aria-expanded="false">${icon('filtres', 18)}<span>Filtres</span><span class="resume-filtres" id="resume-filtres"></span></button>
    </div>`;
}
export const BOUTON_VOIR_CARTE = '<button type="button" class="bouton voir-carte" data-action="filtres">Voir la carte</button>';

// La liste déroulante du zoom passe par les boutons de bassin (même comportement que le clic).
export function brancherBarre(racine) {
  racine.querySelector('[data-zoom]')?.addEventListener('change', (e) => {
    racine.querySelector(`.ligne-zoom [data-bassin="${CSS.escape(e.target.value)}"]`)?.click();
  });
}
export function synchroniserZoom(racine, bassin) {
  const s = racine.querySelector('[data-zoom]');
  if (s) s.value = bassin || '';
}
export function basculerFiltres(racine, filtres, ouvrir = !filtres.classList.contains('ouverts')) {
  filtres.classList.toggle('ouverts', ouvrir);
  racine.querySelector('.bouton-filtres')?.setAttribute('aria-expanded', String(ouvrir));
}

// Étiquettes des structures (colonne etiquettes, script 13) : servent de filtres.
export const ETIQUETTES = {
  francais: 'Apprentissage du français',
  sante: 'Santé',
  garde_enfants: "Garde d'enfants"
};

// Structures d'insertion par l'activité économique (et GEIQ), d'après leur catégorie.
const SIAE = /\((ACI|EI|ETTI|AI|GEIQ)\)|insertion par l.activit[ée] [ée]conomique|r[ée]gie de quartier/i;
export const estSiae = (s) => s.type_besoin === 'emploi' && SIAE.test(s.categorie || '');
