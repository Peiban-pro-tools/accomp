// Carte : les partenaires du suivi de prospection (statut « Partenaire ») ont une pastille à part,
// un petit carré vert à étoile, posé en haut à droite du lieu (pour rester visible sur la pastille d'une structure).
// Clic : nom, ce qu'ils acceptent, lien vers la fiche du suivi. Lot 2 du cahier des charges de la Prospection.
import './couche-partenaires.css';
import L from './leaflet-global.js';
import { centreCommune } from './carte.js';
import { listerPartenaires, ENGAGEMENT, TYPES_COURTS } from './suivi.js';
import { esc } from './outils.js';

const ETOILE = '<svg width="12" height="12" viewBox="0 0 24 24" fill="#FFFFFF" aria-hidden="true"><path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z"/></svg>';

export function couchePartenaires(ref) {
  const structures = new Map(ref.structures.map((s) => [s.id, s]));
  let donnees = null;
  let couche = null;
  let carteL = null;
  let chargement = null;
  let fini = false;

  // Position : structure liée, puis entreprise (SIRET), puis centre de la commune.
  function position(p) {
    const s = p.structure_id ? structures.get(p.structure_id) : null;
    if (s && s.lat != null) return { lat: Number(s.lat), lng: Number(s.lng), approx: false };
    const e = p.entreprise;
    if (e && e.lat != null) return { lat: Number(e.lat), lng: Number(e.lng), approx: false };
    const c = centreCommune(e?.commune_insee || s?.commune_insee || p.commune_insee);
    return c ? { ...c, approx: true } : null;
  }

  function bulle(p, approx) {
    const eng = (p.engagements || []).map((k) => `<li>${esc(ENGAGEMENT[k] || k)}</li>`).join('');
    return `<div class="bulle-partenaire">
      <strong>${esc(p.nom)}</strong><span>Partenaire · ${esc(TYPES_COURTS[p.type_contact] || '')}${approx ? ' · placé au centre de la commune' : ''}</span>
      ${eng ? `<ul>${eng}</ul>` : '<span class="vide">Ce qu\'il accepte : à renseigner.</span>'}
      <a href="#/prospection?id=${encodeURIComponent(p.id)}">Ouvrir dans le suivi</a></div>`;
  }

  function dessiner() {
    if (fini || !carteL || !donnees) return;
    if (couche) couche.remove();
    couche = L.layerGroup();
    for (const p of donnees) {
      const pos = position(p);
      if (!pos) continue;
      const m = L.marker([pos.lat, pos.lng], {
        icon: L.divIcon({ className: 'partenaire-leaflet', html: `<span class="badge-partenaire">${ETOILE}</span>`, iconSize: [22, 22], iconAnchor: [0, 22] }),
        zIndexOffset: 2000, title: `Partenaire : ${p.nom}`, alt: `Partenaire : ${p.nom}`, keyboard: true
      });
      m.bindPopup(bulle(p, pos.approx), { className: 'popup-partenaire', maxWidth: 280 });
      couche.addLayer(m);
    }
    couche.addTo(carteL);
  }

  return {
    // À appeler après chaque création de la carte (les thèmes recréent parfois la carte).
    attacher(carte) {
      carteL = carte?.leaflet || null;
      if (!chargement) chargement = listerPartenaires().then((d) => { donnees = d; dessiner(); }).catch(() => { donnees = []; });
      else dessiner();
    },
    detruire() { fini = true; if (couche) couche.remove(); couche = null; carteL = null; }
  };
}
