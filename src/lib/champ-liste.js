// Champ « tapez les premières lettres » avec liste de propositions (commune, métier…).
// Remplace les longues listes déroulantes. Accents et majuscules ignorés ; « st » trouve aussi « Saint ».
// Clavier : flèches, Entrée pour choisir, Échap pour fermer. Le champ n'a pas d'attribut name : il ne déclenche
// pas la recherche du formulaire ; c'est surChoix qui le fait.
import { esc } from './outils.js';

export const normaliser = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/['\u2019`-]/g, ' ').replace(/\bst\b/g, 'saint').replace(/\bste\b/g, 'sainte').replace(/\s+/g, ' ').trim();

// options() → [{ valeur, libelle, detail?, motsCles?, prioritaire? }] (renvoyer les mêmes objets d'un appel à l'autre
// pour profiter du cache des textes normalisés) ; surChoix(valeur) avec '' pour « effacer ».
export function creerChampListe(conteneur, { id, libelle, placeholder, options, surChoix, max = 8, videTexte = 'Aucune proposition' }) {
  conteneur.classList.add('champ-liste');
  conteneur.innerHTML = `
    <label class="visuellement-cache" for="${id}">${esc(libelle)}</label>
    <div class="champ-liste-saisie">
      <input id="${id}" type="text" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="${id}-liste" autocomplete="off" spellcheck="false" placeholder="${esc(placeholder)}">
      <button type="button" class="champ-liste-effacer" aria-label="Effacer : ${esc(libelle)}" hidden>×</button>
    </div>
    <ul class="champ-liste-propositions" id="${id}-liste" role="listbox" hidden></ul>`;
  const champ = conteneur.querySelector('input');
  const liste = conteneur.querySelector('ul');
  const effacer = conteneur.querySelector('.champ-liste-effacer');
  let valeur = '';
  let propositions = [];
  let active = -1;

  const libelleDe = (v) => options().find((o) => o.valeur === v)?.libelle || '';

  // Textes normalisés gardés par option (longues listes : appellations du ROME, près de 14 000 lignes).
  const prepares = new WeakMap();
  const prepare = (o) => {
    let p = prepares.get(o);
    if (!p) {
      p = { libelle: normaliser(o.libelle), mots: normaliser(`${o.libelle} ${o.motsCles || ''}`).split(' ') };
      prepares.set(o, p);
    }
    return p;
  };

  // Ordre : options « prioritaires » (ex. familles de métiers) puis les autres ; dans chaque groupe, celles qui
  // commencent par le texte tapé d'abord.
  function filtrer(texte) {
    const t = normaliser(texte);
    const toutes = options();
    if (!t) return toutes.slice(0, max);
    const mots = t.split(' ');
    const groupes = [[], [], [], []];
    for (const o of toutes) {
      const p = prepare(o);
      if (!mots.every((m) => p.mots.some((c) => c.startsWith(m)))) continue;
      groupes[(o.prioritaire ? 0 : 2) + (p.libelle.startsWith(t) ? 0 : 1)].push(o);
    }
    return groupes.flat().slice(0, max);
  }

  function ouvrir(texte) {
    propositions = filtrer(texte);
    active = propositions.length ? 0 : -1;
    liste.innerHTML = propositions.length
      ? propositions.map((o, i) => `<li role="option" id="${id}-o${i}" data-i="${i}" aria-selected="${i === active}"><span>${esc(o.libelle)}</span>${o.detail ? `<small>${esc(o.detail)}</small>` : ''}</li>`).join('')
      : `<li class="vide">${esc(videTexte)}</li>`;
    liste.hidden = false;
    champ.setAttribute('aria-expanded', 'true');
    champ.setAttribute('aria-activedescendant', active >= 0 ? `${id}-o${active}` : '');
  }
  function fermer() {
    liste.hidden = true;
    champ.setAttribute('aria-expanded', 'false');
    champ.removeAttribute('aria-activedescendant');
  }
  function afficher() {
    champ.value = valeur ? libelleDe(valeur) : '';
    effacer.hidden = !valeur;
    conteneur.classList.toggle('rempli', Boolean(valeur));
  }
  function choisir(v) {
    fermer();
    const change = v !== valeur;
    valeur = v;
    afficher();
    if (change) surChoix(v);
  }
  function marquer(i) {
    active = i;
    liste.querySelectorAll('[role="option"]').forEach((li, k) => li.setAttribute('aria-selected', String(k === i)));
    champ.setAttribute('aria-activedescendant', `${id}-o${i}`);
    liste.querySelector(`#${id}-o${i}`)?.scrollIntoView({ block: 'nearest' });
  }

  champ.addEventListener('focus', () => { champ.select(); ouvrir(''); });
  champ.addEventListener('input', () => { effacer.hidden = !champ.value; ouvrir(champ.value); });
  champ.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (liste.hidden) return ouvrir(champ.value);
      if (!propositions.length) return;
      marquer((active + (e.key === 'ArrowDown' ? 1 : -1) + propositions.length) % propositions.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (!liste.hidden && active >= 0) choisir(propositions[active].valeur);
    } else if (e.key === 'Escape') {
      if (!liste.hidden) { e.stopPropagation(); fermer(); afficher(); }
    }
  });
  // Sortie du champ sans choisir : on remet le choix en cours (ou on efface si le champ a été vidé).
  champ.addEventListener('blur', () => setTimeout(() => {
    if (conteneur.contains(document.activeElement)) return;
    fermer();
    if (!champ.value.trim() && valeur) choisir(''); else afficher();
  }, 150));
  liste.addEventListener('mousedown', (e) => e.preventDefault()); // garde le focus dans le champ
  liste.addEventListener('click', (e) => {
    const li = e.target.closest('[data-i]');
    if (li) choisir(propositions[Number(li.dataset.i)].valeur);
  });
  effacer.addEventListener('click', () => { choisir(''); champ.focus(); });

  return {
    // Mise à jour depuis l'extérieur (bassin changé, « Tout effacer »…), sans rappeler surChoix.
    definir(v) { valeur = v || ''; afficher(); },
    valeur: () => valeur,
    rafraichir: afficher,
    champ
  };
}
