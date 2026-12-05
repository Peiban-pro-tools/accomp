import './styles.css';
import { configComplete } from './config.js';
import { lireSession, surChangementSession, connexion, deconnexion, chargerReference } from './lib/db.js';
import { miseEnPage, initialiserMenu, basculerMenu } from './lib/mise-en-page.js';
import { vueAccueil } from './views/accueil.js';
import { vueCarte } from './views/carte.js';
import { vueProspection } from './views/prospection.js';
import { vueLogement } from './views/logement.js';
import { vueSuivi } from './views/suivi.js';
import { themeValide } from './lib/themes.js';
import { installerFeuilles } from './lib/feuille-mobile.js';
import { vueBientot, vuePlus, vueConnexion, vueMessage } from './views/autres.js';

const app = document.getElementById('app');
installerFeuilles(); // téléphone : panneaux de la carte à trois hauteurs, un seul à la fois
let demonter = null;
let session = null;

function lireRoute() {
  const brut = location.hash.replace(/^#\/?/, '') || 'accueil';
  const [chemin, requete = ''] = brut.split('?');
  const p = new URLSearchParams(requete);
  return { chemin, q: p.get('q') || '', params: Object.fromEntries(p) };
}

function titre(t) { document.title = t ? `${t} · accomp` : 'accomp'; }

async function afficher() {
  if (demonter) { demonter(); demonter = null; }

  if (!configComplete()) {
    app.innerHTML = vueMessage('Configuration incomplète', "L'adresse du projet Supabase n'est pas encore renseignée.");
    return;
  }
  if (!session) {
    titre('Connexion');
    app.innerHTML = vueConnexion();
    return;
  }

  const { chemin, q, params } = lireRoute();
  let ref;
  try {
    ref = await chargerReference();
  } catch (e) {
    app.innerHTML = vueMessage('Données indisponibles', `${e.message}. Vérifiez la connexion internet, puis rechargez la page.`);
    return;
  }

  let vue;
  if (chemin === 'accueil') { vue = vueAccueil(ref); titre('Accueil'); }
  else if (chemin === 'carte') {
    const theme = themeValide(params.theme);
    if (theme === 'emploi') { vue = vueProspection(ref, params); titre('Carte · Emploi'); }
    else if (theme === 'logement') { vue = vueLogement(ref, params); titre('Carte · Logement'); }
    else { vue = vueCarte(ref, params); titre('Carte · Structures'); }
  }
  else if (chemin === 'prospection') {
    // Anciens liens (métier, bassin, structures d'insertion) : thème « Emploi » de la carte.
    if ((params.metier || params.siae || params.bassin) && !params.id && !params.nouveau) { location.replace(`#/carte?${new URLSearchParams({ ...params, theme: 'emploi' })}`); return; }
    vue = vueSuivi(ref, params); titre('Prospection');
  }
  else if (chemin === 'plus') { vue = vuePlus(); titre('Plus'); }
  else if (chemin.startsWith('bientot/')) { vue = vueBientot(chemin.slice(8), q); titre('Bientôt disponible'); }
  else { location.hash = '#/accueil'; return; }

  app.innerHTML = `<div class="app">${miseEnPage(chemin, chemin === 'carte' ? themeValide(params.theme) : null)}${vue.html}</div>`;
  window.scrollTo(0, 0);
  if (vue.monter) demonter = vue.monter(app);
}

// Événements globaux : connexion, déconnexion, recherche
app.addEventListener('submit', async (e) => {
  const f = e.target;
  if (f.dataset.action === 'connexion') {
    e.preventDefault();
    const email = f.email.value.trim();
    const mdp = f.mdp.value;
    if (!email || !mdp) { app.innerHTML = vueConnexion('Indiquez votre adresse e-mail et votre mot de passe.'); return; }
    const bouton = f.querySelector('button[type="submit"]');
    bouton.disabled = true;
    bouton.textContent = 'Connexion…';
    const res = await connexion(email, mdp);
    if (res.erreur) {
      app.innerHTML = vueConnexion('Connexion impossible : adresse e-mail ou mot de passe incorrect.');
      app.querySelector('input[name="email"]').value = email;
    }
  }
  if (f.dataset.action === 'recherche') {
    e.preventDefault();
    const q = (f.q.value || '').trim();
    location.hash = `#/bientot/recherche${q ? `?q=${encodeURIComponent(q)}` : ''}`;
  }
});

app.addEventListener('click', async (e) => {
  const r = e.target.closest('[data-action="replier-menu"]');
  if (r) { basculerMenu(r); return; }
  const a = e.target.closest('[data-action="deconnexion"]');
  if (a) { await deconnexion(); location.hash = '#/accueil'; }
});

initialiserMenu();

window.addEventListener('hashchange', afficher);

(async () => {
  app.innerHTML = '<div class="ecran-centre"><p class="chargement">Chargement…</p></div>';
  if (configComplete()) {
    session = await lireSession();
    surChangementSession((s) => {
      const avant = Boolean(session);
      session = s;
      if (avant !== Boolean(s)) afficher();
    });
  }
  afficher();
})();
