// Icônes à traits fins (reprises de la maquette). Jamais d'emoji.
const P = {
  accueil: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  carte: '<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>',
  passerelles: '<circle cx="6" cy="12" r="3"/><circle cx="18" cy="6" r="3"/><circle cx="18" cy="18" r="3"/><path d="M9 11l6-4M9 13l6 4"/>',
  orientation: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
  prospection: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"/>',
  kit: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h5"/>',
  sigles: '<path d="M4 5h16M4 12h10M4 19h7"/>',
  plus: '<path d="M5 12h.01M12 12h.01M19 12h.01"/>',
  ajouter: '<path d="M12 5v14M5 12h14"/>',
  structure: '<path d="M4 21V8l8-5 8 5v13M9 21v-6h6v6"/>',
  contact: '<path d="M4 5h16v11H8l-4 4zM8 10h8"/>',
  loupe: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  fermer: '<path d="M6 6l12 12M18 6L6 18"/>',
  train: '<rect x="6" y="3" width="12" height="13" rx="3"/><path d="M6 10h12M9 20l-1.5 2M15 20l1.5 2M9 13.5h.01M15 13.5h.01"/>',
  voiture: '<path d="M5 16V11l2-5h10l2 5v5"/><path d="M4 16h16v3H4z"/><path d="M7.5 13.5h.01M16.5 13.5h.01"/>',
  bus: '<rect x="5" y="3" width="14" height="15" rx="3"/><path d="M5 11h14M8 21v-3M16 21v-3M8.5 14.5h.01M15.5 14.5h.01"/>',
  horloge: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  repere: '<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  recadrer: '<circle cx="12" cy="12" r="6"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>',
  agrandir: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  reduire: '<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>',
  filtres: '<path d="M4 6h16M7 12h10M10 18h4"/>',
  replier: '<path d="M15 6l-6 6 6 6"/>',
  deplier: '<path d="M9 6l6 6-6 6"/>',
  velo: '<circle cx="6" cy="16" r="3.5"/><circle cx="18" cy="16" r="3.5"/><path d="M6 16l4-8h5l3 8M10 8l3 8M9 5h3"/>',
  pied: '<circle cx="13" cy="4.5" r="1.8"/><path d="M10 21l2-6-2-3 1-4 3 2 3 1M11 8l-3 3v3M12 15l3 6"/>',
  trottinette: '<circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.5 18h7M17 16l-3-12h3"/>',
  scooter: '<circle cx="6" cy="17" r="2.5"/><circle cx="18" cy="17" r="2.5"/><path d="M8.5 17h7l-1-6h-4l-2 6M14 11l2-6h2M4 13h5"/>',
  itineraire: '<circle cx="6" cy="19" r="2"/><circle cx="18" cy="5" r="2"/><path d="M8 19h7a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h7"/>',
  sortie: '<path d="M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 17l5-5-5-5M15 12H3"/>',
  // Types de besoins
  emploi: '<path d="M4 8h16v11H4zM9 8V6h6v2"/>',
  formation: '<path d="M2 9l10-5 10 5-10 5zM6 11v5c3 2 9 2 12 0v-5"/>',
  logement: '<path d="M4 11l8-6 8 6v9H4zM10 20v-5h4v5"/>',
  droits: '<path d="M12 4v16M5 8h14M5 8l-3 6h6zM19 8l-3 6h6z"/>',
  mobilite: '<path d="M5 16V7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v9zM5 12h14M8 19v-3M16 19v-3"/>',
  entreprise: '<path d="M3 21h18M5 21V5l8-2v18M13 9h6v12M8 8h2M8 12h2M8 16h2M16 13h1M16 17h1"/>',
  hebergement: '<path d="M3 19V7M3 14h18v5M21 14v-2a3 3 0 0 0-3-3h-7v5M7 11.5h.01"/>'
};

export const ICON_PATHS = P;

export function icon(name, size = 20, extra = '') {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${P[name] || ''}</svg>`;
}

export const LOGO = `<span class="logo"><span class="logo-carre"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 19c3-6 5-6 7-3s4 3 7-3"/><circle cx="5" cy="19" r="1.5"/><circle cx="19" cy="13" r="1.5"/></svg></span><span class="logo-texte">accomp</span></span>`;

export const TYPES = {
  emploi: { label: 'Emploi', color: '#2F6DB5' },
  formation: { label: 'Formation', color: '#A85A14' },
  logement: { label: 'Logement', color: '#1F7A6C' },
  droits: { label: 'Droits et démarches', color: '#6E4FA8' },
  mobilite: { label: 'Mobilité', color: '#B3406E' },
  hebergement: { label: 'Hébergement temporaire', color: '#5B6B66' }
};

// Types masqués à l'ouverture de la carte (repères seulement).
export const TYPES_MASQUES_PAR_DEFAUT = ['hebergement'];
