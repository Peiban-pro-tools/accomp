// Pages simples : « Bientôt disponible », « Plus » (téléphone), connexion, erreur.
import { icon, LOGO } from '../lib/icons.js';
import { esc } from '../lib/outils.js';
import { ENTREES } from '../lib/mise-en-page.js';

const BIENTOT = {
  passerelles: { titre: 'Passerelles', texte: "L'annuaire des structures : ce que chacune apporte, pour qui, et comment orienter." },
  orientation: { titre: 'Orientation', texte: "Le moteur d'orientation à partir des critères d'un profil, sans données identifiantes." },
  prospection: { titre: 'Prospection', texte: 'Le suivi des contacts entreprises et des relances.' },
  'kit-employeur': { titre: 'Kit employeur', texte: 'Les documents à présenter aux employeurs.' },
  sigles: { titre: 'Lexique des sigles', texte: 'Retrouver un sigle et son sens en un instant.' },
  offre: { titre: 'Enregistrer une offre repérée', texte: 'Lien, métier, bassin, type de contrat : en 30 secondes.' },
  structure: { titre: 'Ajouter une structure', texte: "Une nouvelle passerelle pour l'annuaire et la carte." },
  contact: { titre: 'Noter un contact entreprise', texte: 'Un échange, une relance à prévoir.' },
  recherche: { titre: 'Recherche', texte: 'La recherche dans les structures, les métiers et les sigles.' }
};

export function vueBientot(cle, q) {
  const p = BIENTOT[cle] || { titre: 'Page introuvable', texte: "Cette page n'existe pas." };
  const connue = Boolean(BIENTOT[cle]);
  return {
    html: `
      <main class="contenu page-simple" id="contenu">
        <h1 style="font-size:28px;letter-spacing:-0.02em">${esc(p.titre)}</h1>
        <section class="panneau">
          ${connue ? '<span class="sur-titre" style="color:var(--accent)">Bientôt disponible</span>' : ''}
          <p>${esc(p.texte)}</p>
          ${q ? `<p class="aide">Votre recherche : « ${esc(q)} ».</p>` : ''}
          <div><a class="bouton bouton-petit" href="#/accueil">Revenir à l'accueil</a></div>
        </section>
      </main>`
  };
}

export function vuePlus() {
  return {
    html: `
      <main class="contenu page-simple" id="contenu">
        <h1 style="font-size:26px;letter-spacing:-0.02em">Plus</h1>
        <nav class="panneau" aria-label="Autres pages" style="gap:4px;padding:10px">
          ${ENTREES.slice(4).map((e) => `<a href="#/${e.route}" style="display:flex;align-items:center;gap:12px;min-height:48px;padding:0 12px;border-radius:10px">${icon(e.icone)}${esc(e.libelle)}</a>`).join('')}
          <button type="button" data-action="deconnexion" style="display:flex;align-items:center;gap:12px;min-height:48px;padding:0 12px;border:0;background:none;border-radius:10px;text-align:left">${icon('sortie')}Se déconnecter</button>
        </nav>
      </main>`
  };
}

export function vueConnexion(message = '') {
  return `
    <div class="ecran-centre">
      <form class="connexion" data-action="connexion" novalidate>
        ${LOGO}
        <h1>Connexion</h1>
        ${message ? `<p class="message-erreur" role="alert">${esc(message)}</p>` : ''}
        <label class="champ">Adresse e-mail
          <input name="email" type="email" autocomplete="username" required>
        </label>
        <label class="champ">Mot de passe
          <input name="mdp" type="password" autocomplete="current-password" required>
        </label>
        <button class="bouton" type="submit" style="height:46px;font-size:15px">Se connecter</button>
        <p class="petite-note">Outil réservé. Les inscriptions sont fermées.</p>
      </form>
    </div>`;
}

export function vueMessage(titre, texte) {
  return `
    <div class="ecran-centre">
      <div class="connexion">
        ${LOGO}
        <h1>${esc(titre)}</h1>
        <p class="aide">${esc(texte)}</p>
      </div>
    </div>`;
}
