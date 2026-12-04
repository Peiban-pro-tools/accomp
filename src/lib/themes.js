// Carte à thèmes : une seule carte, plusieurs entrées (Structures, Emploi, Logement).
import { icon } from './icons.js';
import { esc } from './outils.js';

export const THEMES = [
  { code: 'structures', libelle: 'Structures', icone: 'passerelles', aide: 'Les lieux utiles pour les démarches : droits, emploi, formation, logement, mobilité.' },
  { code: 'emploi', libelle: 'Emploi', icone: 'emploi', aide: "Les entreprises du département, les structures d'insertion et les métiers qui recrutent." },
  { code: 'logement', libelle: 'Logement', icone: 'logement', aide: 'Logement social et logement privé : où chercher, à quel prix. Bientôt disponible.', bientot: true }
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

// Étiquettes des structures (colonne etiquettes, script 13) : servent de filtres.
export const ETIQUETTES = {
  francais: 'Apprentissage du français',
  sante: 'Santé',
  garde_enfants: "Garde d'enfants"
};

// Structures d'insertion par l'activité économique (et GEIQ), d'après leur catégorie.
const SIAE = /\((ACI|EI|ETTI|AI|GEIQ)\)|insertion par l.activit[ée] [ée]conomique|r[ée]gie de quartier/i;
export const estSiae = (s) => s.type_besoin === 'emploi' && SIAE.test(s.categorie || '');
