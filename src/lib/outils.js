// Petits outils communs.
export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export const nombre = (n) => new Intl.NumberFormat('fr-FR').format(n);

export function dateDuJour(d = new Date()) {
  const t = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }).format(d);
  return t.charAt(0).toUpperCase() + t.slice(1);
}

// Index des communes et des bassins pour les recherches rapides.
export function index(ref) {
  const bassinDeCommune = new Map(ref.communes.map((c) => [c.code_insee, c.bassin_code]));
  const nomCommune = new Map(ref.communes.map((c) => [c.code_insee, c.nom]));
  const bassin = new Map(ref.bassins.map((b) => [b.code, b]));
  return { bassinDeCommune, nomCommune, bassin };
}

// Chiffres BMO d'une zone (un bassin ou toute l'Aude si code = null).
export function chiffresBmo(ref, code) {
  const lignes = ref.bmo.filter((l) => !code || l.bassin_code === code);
  const parMetier = new Map();
  let total = 0;
  let masques = 0;
  for (const l of lignes) {
    if (l.projets == null) { masques++; continue; }
    total += l.projets;
    const cle = l.metier_code;
    const m = parMetier.get(cle) || { code: cle, libelle: l.metiers?.libelle || cle, projets: 0, saisonniers: 0, saisonConnue: true };
    m.projets += l.projets;
    // Valeur vide = non publiée : on n'affiche alors pas la part saisonnière.
    if (l.projets_saisonniers == null) m.saisonConnue = false;
    else m.saisonniers += l.projets_saisonniers;
    parMetier.set(cle, m);
  }
  const top = [...parMetier.values()].sort((a, b) => b.projets - a.projets).slice(0, 5);
  return { total, masques, top, nbMetiers: parMetier.size };
}
