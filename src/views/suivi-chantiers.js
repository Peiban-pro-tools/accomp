// Page « Prospection », onglet « Chantiers » (plan de prospection, lot P1, validé par Ophélie le 10 décembre 2026).
// Affichage seulement : les événements sont gérés dans suivi.js. Données : src/lib/chantiers.js (script 14f).
import { esc, nombre } from '../lib/outils.js';
import { icon } from '../lib/icons.js';
import {
  TYPES_CHANTIER, LIBELLE_TYPE_LONG, THEMES, TYPOLOGIES, PRIORITES, STATUTS_CHANTIER, UNITES, avancement, trierChantiers, texteUnite
} from '../lib/chantiers.js';

export const RAPPEL_CHANTIER = "Pas de nom ni de donnée identifiante d'une personne accompagnée dans l'intitulé ou la note : on décrit un besoin, pas une personne.";
const FILTRES = { actifs: 'En cours (actifs et en pause)', actif: 'Actifs', en_pause: 'En pause', atteint: 'Atteints', abandonne: 'Abandonnés', tous: 'Tous' };

// ctx : { idx, bassins, picto, choixBoutons, etiquettesChoix, bloc, options, pastille, dateLongue, dateCourte, hautPanneau }
export function creerVueChantiers(ctx) {
  const { idx, bassins, choixBoutons, etiquettesChoix, bloc, options, pastille, dateLongue, dateCourte, hautPanneau } = ctx;
  const couleur = (t) => TYPES_CHANTIER[t]?.couleur || '#5F665F';
  const badgeStatut = (s) => { const x = STATUTS_CHANTIER[s] || STATUTS_CHANTIER.actif; return `<span class="sv-statut" style="--c:${x.couleur}"><span class="sv-point"></span>${esc(x.libelle)}</span>`; };
  const badgePriorite = (p) => { const x = PRIORITES[p] || PRIORITES.moyenne; return `<span class="ch-priorite" style="--c:${x.couleur}" title="${esc(x.libelle)}">${esc(x.libelle)}</span>`; };
  const territoire = (ch) => ((ch.bassins || []).length ? ch.bassins.map((c) => idx.bassin.get(c)?.nom_affiche || c).join(', ') : "Toute l'Aude");
  function precision(ch) {
    const t = TYPES_CHANTIER[ch.type_chantier] || {};
    if (t.metier) return ch.metier_libelle || '';
    if (t.typologie) return ch.typologie ? TYPOLOGIES[ch.typologie] : '';
    if (t.theme) return ch.theme ? THEMES[ch.theme] : '';
    return '';
  }
  // « dans 6 semaines », « échéance dépassée de 3 jours », « aujourd'hui »
  function texteEcheance(a, ch) {
    if (!ch.echeance) return 'Sans échéance';
    if (a.joursRestants < 0) return `Échéance dépassée (${dateCourte(ch.echeance)})`;
    if (a.joursRestants === 0) return "Échéance aujourd'hui";
    if (a.joursRestants < 14) return `${dateCourte(ch.echeance)} · dans ${a.joursRestants} jour${a.joursRestants > 1 ? 's' : ''}`;
    return `${dateCourte(ch.echeance)} · dans ${a.semainesRestantes} semaines`;
  }
  const barre = (a, ch) => `<div class="ch-avance" style="--c:${couleur(ch.type_chantier)}">
      <div class="ch-avance-texte"><strong>${nombre(a.realise)} sur ${nombre(a.cible)}</strong> ${esc(texteUnite(ch.cible_unite, a.cible))}</div>
      <div class="ch-barre" role="progressbar" aria-valuemin="0" aria-valuemax="${a.cible}" aria-valuenow="${Math.min(a.realise, a.cible)}" aria-label="Avancement"><span style="width:${Math.round(a.part * 100)}%"></span></div>
    </div>`;

  // ids des contacts rattachés à un chantier
  const idsDe = (st, id) => st.liens.filter((l) => l.chantier_id === id).map((l) => l.suivi_id);
  const calcul = (st, ch, suivis) => avancement(ch, idsDe(st, ch.id), suivis, st.echanges || []);

  // ---------- Liste ----------
  function htmlListe(st, suivisParId, ouvert) {
    if (st.erreur) return `<p class="message-erreur" role="alert">${esc(st.erreur)}</p>`;
    if (!st.liste) return '<p class="vide">Chargement…</p>';
    const f = st.filtre;
    const l = trierChantiers(st.liste.filter((c) => (f === 'tous' ? true : f === 'actifs' ? c.statut === 'actif' || c.statut === 'en_pause' : c.statut === f)));
    const actifs = st.liste.filter((c) => c.statut === 'actif').length;
    const carte = (ch) => {
      const a = calcul(st, ch, suivisParId);
      const p = precision(ch);
      const estOuvert = ouvert === ch.id;
      return `<li><button type="button" class="ch-carte${estOuvert ? ' sv-ouvert' : ''}${ch.statut !== 'actif' ? ' ch-inactif' : ''}" data-chantier="${esc(ch.id)}" style="--t:${couleur(ch.type_chantier)}"${estOuvert ? ' aria-current="true"' : ''}>
        <span class="ch-carte-haut"><span class="sv-type">${esc(TYPES_CHANTIER[ch.type_chantier]?.libelle || '')}</span>${ch.statut === 'actif' ? badgePriorite(ch.priorite) : badgeStatut(ch.statut)}</span>
        <strong class="ch-intitule">${esc(ch.intitule)}</strong>
        <small>${esc([territoire(ch), p].filter(Boolean).join(' · '))}</small>
        ${barre(a, ch)}
        <span class="ch-carte-bas"><span class="${a.depassee && ch.statut === 'actif' ? 'sv-en-retard' : ''}">${esc(texteEcheance(a, ch))}</span><span>${nombre(a.rattaches)} contact${a.rattaches > 1 ? 's' : ''} rattaché${a.rattaches > 1 ? 's' : ''}</span></span>
        ${a.atteinte && ch.statut === 'actif' ? '<span class="ch-atteinte">Cible atteinte : à confirmer dans la fiche</span>' : ''}
      </button></li>`;
    };
    return `
      <div class="panneau-titre ch-titre"><h2 id="titre-liste" class="visuellement-cache">Chantiers</h2>
        <span class="aide">${nombre(actifs)} chantier${actifs > 1 ? 's' : ''} actif${actifs > 1 ? 's' : ''}${st.echanges ? '' : ' · calcul de l\'avancement…'}</span>
        <button type="button" class="bouton bouton-petit" data-action="nouveau-chantier">${icon('ajouter', 16)}Nouveau chantier</button></div>
      <p class="aide ch-intro">Un chantier = un besoin à couvrir ou un objectif fixé avec le chef de service (par exemple « 3 entreprises du BTP partenaires, bassin de Narbonne, d'ici le 31 mars »). Rattachez-y les contacts de votre suivi : l'avancement se calcule tout seul.</p>
      <form class="sv-filtres" aria-label="Filtrer les chantiers" data-action="filtrer-chantiers">
        <label class="sv-champ"><span class="visuellement-cache">Statut des chantiers</span><select name="filtre">${options(Object.entries(FILTRES), f)}</select></label>
      </form>
      ${l.length ? `<ul class="ch-cartes">${l.map(carte).join('')}</ul>`
    : `<p class="vide">${st.liste.length ? 'Aucun chantier dans cette catégorie.' : 'Aucun chantier pour l\'instant. Créez le premier avec « Nouveau chantier ».'}</p>`}`;
  }

  // ---------- Fiche d'un chantier ----------
  function htmlFiche(st, ch, suivisParId, p) {
    if (!ch) return `${hautPanneau('Chantier')}<p class="vide">${esc(p.erreurPanneau || 'Ce chantier n\'existe plus.')}</p>`;
    if (p.sousMode === 'modifier-chantier') return htmlForm(st, ch, p);
    const a = calcul(st, ch, suivisParId);
    const ids = idsDe(st, ch.id);
    const contacts = ids.map((id) => suivisParId.get(id)).filter(Boolean).sort((x, y) => x.nom.localeCompare(y.nom, 'fr'));
    const t = TYPES_CHANTIER[ch.type_chantier] || {};
    const detail = [
      ['Contacts rattachés', a.rattaches],
      ['Contactés depuis le début', a.contactes],
      ['Échanges notés', a.echanges],
      ['Partenaires obtenus', a.partenaires],
      ['Immersions', a.abouti.immersion],
      ['Embauches', a.abouti.embauche],
      ['Visites ou ateliers', a.abouti.visite + a.abouti.atelier],
      ['Logements', a.abouti.logement]
    ].filter(([, n], i) => i < 4 || n > 0);
    const ligneContact = (s) => `<li class="ch-contact" style="--t:${ctx.couleurType(s.type_contact)}">
        <button type="button" class="ch-contact-nom" data-ouvrir="${esc(s.id)}"><strong>${esc(s.nom)}</strong><small>${esc(idx.nomCommune.get(s.commune_insee) || '')}</small></button>
        ${pastille(s.statut)}
        ${p.confirmer === `detacher:${s.id}`
    ? `<span class="sv-confirmer"><button type="button" class="bouton bouton-danger bouton-petit" data-action="detacher-oui" data-id="${esc(s.id)}">Détacher</button><button type="button" class="bouton bouton-secondaire bouton-petit" data-action="detacher-non">Garder</button></span>`
    : `<button type="button" class="sv-lien-discret" data-action="detacher" data-id="${esc(s.id)}" aria-label="Détacher ${esc(s.nom)} de ce chantier">Détacher</button>`}
      </li>`;
    const libres = (ctx.suivis() || []).filter((s) => !ids.includes(s.id)).length;
    return `
      ${hautPanneau(`<span class="badge sv-badge" style="background:${couleur(ch.type_chantier)}">${esc(t.libelle || '')}</span>`)}
      ${p.message ? `<p class="message-ok">${esc(p.message)}</p>` : ''}
      ${p.erreurPanneau ? `<p class="message-erreur" role="alert">${esc(p.erreurPanneau)}</p>` : ''}
      <div><h2 tabindex="-1">${esc(ch.intitule)}</h2><span class="sous-titre">${esc([territoire(ch), precision(ch)].filter(Boolean).join(' · '))}</span></div>
      <div class="ch-etat">${badgeStatut(ch.statut)}${badgePriorite(ch.priorite)}${ch.origine === 'file_active' ? '<span class="ch-origine">Besoins de la file active</span>' : ''}</div>
      ${a.atteinte && ch.statut === 'actif' ? `<div class="ch-proposition"><p><strong>Cible atteinte.</strong> Voulez-vous marquer ce chantier comme atteint ?</p><div class="sv-actions"><button type="button" class="bouton bouton-petit" data-action="statut-chantier" data-statut="atteint">Marquer comme atteint</button></div></div>` : ''}
      <section class="ch-bloc-avance" aria-label="Avancement">
        ${barre(a, ch)}
        <p class="ch-echeance${a.depassee && ch.statut === 'actif' ? ' sv-en-retard' : ''}">${esc(texteEcheance(a, ch))}${a.cible > a.realise && a.semainesRestantes > 0 && ch.statut === 'actif' ? ` · reste ${nombre(a.cible - a.realise)} à obtenir` : ''}</p>
        <dl class="ch-detail">${detail.map(([l, n]) => `<div><dt>${esc(l)}</dt><dd>${nombre(n)}</dd></div>`).join('')}</dl>
        <p class="petite-note">${esc(UNITES[ch.cible_unite]?.[2] || '')} Début du chantier : ${esc(dateLongue(ch.date_debut))}.${st.echanges ? '' : ' Échanges en cours de lecture…'}</p>
      </section>
      <section class="ch-contacts-bloc" aria-labelledby="titre-ch-contacts">
        <h3 id="titre-ch-contacts">Contacts rattachés (${nombre(contacts.length)})</h3>
        ${contacts.length ? `<ul class="ch-contacts">${contacts.map(ligneContact).join('')}</ul>` : '<p class="vide">Aucun contact rattaché pour l\'instant.</p>'}
        ${libres ? `<div class="ch-rattacher"><span class="sv-champ">Ajouter un contact déjà suivi</span><div id="ch-rattacher-champ"></div></div>`
    : `<p class="petite-note">${(ctx.suivis() || []).length ? 'Tous vos contacts sont déjà rattachés à ce chantier.' : 'Votre suivi est vide : ajoutez d\'abord des contacts (bouton « Ajouter un contact » ou « Suivre » sur la carte).'}</p>`}
      </section>
      ${ch.note ? `<div class="rubrique"><strong>Note</strong><span class="sv-note">${esc(ch.note)}</span></div>` : ''}
      <div class="fiche-actions sv-actions-bas">
        <button type="button" class="bouton bouton-secondaire bouton-petit" data-action="modifier-chantier">Modifier</button>
        ${ch.statut === 'actif' ? '<button type="button" class="bouton bouton-secondaire bouton-petit" data-action="statut-chantier" data-statut="en_pause">Mettre en pause</button>' : '<button type="button" class="bouton bouton-secondaire bouton-petit" data-action="statut-chantier" data-statut="actif">Remettre en cours</button>'}
        ${ch.statut !== 'abandonne' ? '<button type="button" class="bouton bouton-secondaire bouton-petit" data-action="statut-chantier" data-statut="abandonne">Abandonner</button>' : ''}
        ${p.confirmer === 'chantier'
    ? '<span class="sv-confirmer"><span>Le chantier sera effacé (les contacts restent dans le suivi).</span><button type="button" class="bouton bouton-danger bouton-petit" data-action="supprimer-chantier-oui">Confirmer</button><button type="button" class="bouton bouton-secondaire bouton-petit" data-action="supprimer-non">Garder</button></span>'
    : '<button type="button" class="bouton bouton-danger bouton-petit" data-action="supprimer-chantier">Supprimer</button>'}
      </div>`;
  }

  // ---------- Formulaire (création ou modification) ----------
  function htmlForm(st, ch, p) {
    const v = st.brouillon || ch || {};
    const type = v.type_chantier || 'emploi';
    const t = TYPES_CHANTIER[type];
    const cache = (cle) => (TYPES_CHANTIER[type][cle] ? '' : ' hidden');
    const metier = st.metier;
    return `
      ${hautPanneau(`<span class="sur-titre">${ch ? 'Modifier le chantier' : 'Nouveau chantier'}</span>`)}
      ${p.erreurPanneau ? `<p class="message-erreur" role="alert">${esc(p.erreurPanneau)}</p>` : ''}
      <form class="form-fiche sv-form ch-form" data-action="${ch ? 'enregistrer-chantier' : 'ajouter-chantier'}" novalidate>
        ${bloc('qui', 'Le besoin', `
          ${choixBoutons('type_chantier', 'Type de chantier', Object.keys(TYPES_CHANTIER).map((k) => [k, TYPES_CHANTIER[k].libelle, TYPES_CHANTIER[k].couleur]), type)}
          <p class="petite-note ch-type-aide">${esc(LIBELLE_TYPE_LONG[type])}</p>
          <label class="sv-champ">Intitulé *<input name="intitule" required maxlength="200" value="${esc(v.intitule || '')}" placeholder="Ex. : 3 entreprises du BTP partenaires à Narbonne"></label>
          <label class="sv-champ">Priorité<select name="priorite">${options(Object.entries(PRIORITES).map(([k, x]) => [k, x.court]), v.priorite || 'moyenne')}</select></label>`, 'sv-bloc-bleu')}
        ${bloc('repere', 'Où et quoi ?', `
          <div class="sv-champ sv-sans-libelle"><span>Bassins (aucun coché = toute l'Aude)</span>${etiquettesChoix('bassins', bassins.map((b) => [b.code, b.nom_affiche]), v.bassins || [])}</div>
          <div class="sv-champ" data-pour="metier"${cache('metier')}><span>Métier (famille du BMO ou appellation du ROME)</span><div id="ch-metier-champ"></div>
            ${metier?.libelle ? `<small class="ch-metier-choisi">Choisi : ${esc(metier.libelle)}${metier.romes?.length ? ` (fiche${metier.romes.length > 1 ? 's' : ''} ROME ${esc(metier.romes.join(', '))})` : ''}</small>` : ''}</div>
          <label class="sv-champ" data-pour="typologie"${cache('typologie')}>Typologie recherchée<select name="typologie">${options(Object.entries(TYPOLOGIES), v.typologie || '', 'Non précisée')}</select></label>
          <label class="sv-champ" data-pour="theme"${cache('theme')}>Thème<select name="theme">${options(Object.entries(THEMES), v.theme || '', 'Non précisé')}</select></label>`, 'sv-bloc-violet')}
        ${bloc('resultat', 'La cible', `
          <div class="sv-deux">
            <label class="sv-champ">Nombre visé *<input name="cible_nombre" type="number" min="1" max="500" step="1" inputmode="numeric" required value="${esc(v.cible_nombre ?? '')}"></label>
            <label class="sv-champ">Ce qu'on compte<select name="cible_unite" data-unite-auto="${ch ? '0' : '1'}">${options(Object.entries(UNITES).map(([k, u]) => [k, u[1].charAt(0).toUpperCase() + u[1].slice(1)]), v.cible_unite || t.unite)}</select></label>
            <label class="sv-champ">Début du chantier<input type="date" name="date_debut" value="${esc(v.date_debut || ctx.aujourdHui())}"></label>
            <label class="sv-champ">Échéance<input type="date" name="echeance" value="${esc(v.echeance || '')}"></label>
          </div>
          <p class="petite-note ch-unite-aide">${esc(UNITES[v.cible_unite || t.unite][2])}</p>`, 'sv-bloc-vert')}
        ${bloc('note', 'Note', `<label class="sv-champ"><span class="visuellement-cache">Note</span><textarea name="note" maxlength="1000" placeholder="Ex. : objectif fixé avec le chef de service le…">${esc(v.note || '')}</textarea></label>
          <p class="petite-note">${esc(RAPPEL_CHANTIER)}</p>`, 'sv-bloc-gris')}
        <div class="sv-actions">
          <button type="submit" class="bouton bouton-petit"${p.occupe ? ' disabled' : ''}>${p.occupe ? 'Enregistrement…' : ch ? 'Enregistrer' : 'Créer le chantier'}</button>
          <button type="button" class="bouton bouton-secondaire bouton-petit" data-action="${ch ? 'annuler-sous' : 'fermer'}">Annuler</button>
        </div>
      </form>`;
  }

  // ---------- Dans la fiche d'un contact : ses chantiers ----------
  function htmlChantiersDuContact(st, s, p) {
    if (st.erreur || !st.liste) return '';
    const miens = st.liens.filter((l) => l.suivi_id === s.id).map((l) => st.liste.find((c) => c.id === l.chantier_id)).filter(Boolean);
    const possibles = trierChantiers(st.liste.filter((c) => (c.statut === 'actif' || c.statut === 'en_pause') && !miens.includes(c)));
    const formulaire = p.sousMode === 'rattacher'
      ? `<form class="ch-form-rattacher" data-action="rattacher-contact" novalidate>
          <label class="sv-champ">Chantier<select name="chantier_id">${options(possibles.map((c) => [c.id, `${c.intitule} (${TYPES_CHANTIER[c.type_chantier]?.libelle || ''})`]), '')}</select></label>
          <div class="sv-actions"><button type="submit" class="bouton bouton-petit"${p.occupe ? ' disabled' : ''}>Rattacher</button><button type="button" class="bouton bouton-secondaire bouton-petit" data-action="annuler-sous">Annuler</button></div>
        </form>`
      : possibles.length ? '<button type="button" class="bouton bouton-secondaire bouton-petit" data-action="rattacher">Rattacher à un chantier</button>'
        : st.liste.length ? '' : '<span class="petite-note">Aucun chantier créé (onglet « Chantiers »).</span>';
    return `<div class="rubrique ch-rubrique"><strong>Chantiers</strong>
      ${miens.length ? `<ul class="ch-puces">${miens.map((c) => `<li><button type="button" class="sv-lien-discret ch-lien" data-chantier="${esc(c.id)}" style="--t:${couleur(c.type_chantier)}">${esc(c.intitule)}</button></li>`).join('')}</ul>` : '<span>Rattaché à aucun chantier.</span>'}
      ${formulaire}</div>`;
  }

  return { htmlListe, htmlFiche, htmlForm, htmlChantiersDuContact, idsDe };
}
