// Page « Prospection », onglet « Guide » (lot 4) : le plan de prospection en 6 étapes, les repères et l'action collective.
import { esc } from '../lib/outils.js';
import { REPERES, ETAPES, ACTION_COLLECTIVE } from '../lib/guide-prospection.js';

// **gras** → <b>, après échappement.
// Espaces insécables dans les guillemets et avant « : ; ? ! » (pas de « orphelin en fin de ligne).
const texte = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/« /g, '«\u00a0').replace(/ »/g, '\u00a0»').replace(/ ([:;?!])/g, '\u00a0$1');

function htmlBloc(b) {
  const corps = [
    ...(b.p || []).map((x) => `<p>${texte(x)}</p>`),
    b.l ? `<ul>${b.l.map((x) => `<li>${texte(x)}</li>`).join('')}</ul>` : '',
    b.n ? `<ol>${b.n.map((x) => `<li>${texte(x)}</li>`).join('')}</ol>` : ''
  ].join('');
  return `<div class="sg-bloc${b.encadre ? ' sg-encadre' : ''}"><h4>${esc(b.titre)}</h4>${corps}${b.source ? `<p class="petite-note">Source : ${esc(b.source)}</p>` : ''}</div>`;
}

function htmlSection(s, numero = null) {
  const principaux = s.blocs.filter((b) => !b.variante);
  const variantes = s.blocs.filter((b) => b.variante);
  return `
    <div class="sg-tete" style="--c:${s.couleur || '#3F6B4E'}">
      ${numero ? `<span class="sg-numero" aria-hidden="true">${numero}</span>` : ''}
      <div><span class="sur-titre">${numero ? `Étape ${numero} sur ${ETAPES.length}` : esc(s.sousTitre || 'Repères')}</span><h3>${esc(s.titre)}</h3></div>
    </div>
    ${s.objectif ? `<p class="sg-objectif" style="--c:${s.couleur}"><b>Objectif.</b> ${texte(s.objectif)}</p>` : ''}
    ${principaux.map(htmlBloc).join('')}
    ${variantes.length ? `<div class="sg-variantes">${variantes.map((b, i) => `<div class="sg-variante sg-variante-${i}">${htmlBloc(b)}</div>`).join('')}</div>` : ''}
    ${s.liens ? `<div class="sv-actions">${s.liens.map(([l, h]) => `<a class="bouton bouton-secondaire bouton-petit" href="${h}">${esc(l)}</a>`).join('')}</div>` : ''}`;
}

// section : 'reperes', 'collectif' ou le numéro d'étape (0 à 5).
export function htmlGuide(section) {
  const pilule = (cle, libelle, couleur, num = '') => `<button type="button" class="sg-pas${String(section) === String(cle) ? ' sg-actif' : ''}" data-guide="${cle}" style="--c:${couleur}"${String(section) === String(cle) ? ' aria-current="step"' : ''}>${num ? `<span class="sg-pas-num">${num}</span>` : ''}<span>${esc(libelle)}</span></button>`;
  const i = typeof section === 'number' ? section : null;
  const contenu = section === 'reperes' ? htmlSection(REPERES) : section === 'collectif' ? htmlSection({ ...ACTION_COLLECTIVE, couleur: '#8A6D1F' }) : htmlSection(ETAPES[i], i + 1);
  const nav = i == null ? '' : `<div class="sg-nav">
      ${i > 0 ? `<button type="button" class="bouton bouton-secondaire bouton-petit" data-guide="${i - 1}">← Étape ${i}</button>` : '<button type="button" class="bouton bouton-secondaire bouton-petit" data-guide="reperes">← Repères</button>'}
      ${i < ETAPES.length - 1 ? `<button type="button" class="bouton bouton-petit" data-guide="${i + 1}">Étape ${i + 2} : ${esc(ETAPES[i + 1].court)} →</button>` : '<button type="button" class="bouton bouton-petit" data-guide="collectif">Action collective →</button>'}
    </div>`;
  return `
    <h2 id="titre-liste" class="visuellement-cache">Guide de prospection</h2>
    <nav class="sg-parcours" aria-label="Étapes du guide">
      ${pilule('reperes', 'Repères', '#5F665F')}
      ${ETAPES.map((e, k) => pilule(k, e.court, e.couleur, k + 1)).join('')}
      ${pilule('collectif', 'Action collective', '#8A6D1F')}
    </nav>
    <article class="sg-contenu">${contenu}${nav}</article>`;
}
