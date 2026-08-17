// ── Shared photo-book template definitions ────────────────────────────────────
// Single source of truth for PHOTO_SLOTS and BOOK_TEMPLATES.
// Used by both the seller sell form (SellPage) and the dealer deposit panel
// (DealerDashboardPage) so both experiences stay in sync.

export type SlotKind =
  | 'quarter-front-right' | 'quarter-front-left'
  | 'quarter-rear-right'  | 'quarter-rear-left'
  | 'profile-left' | 'profile-right'
  | 'interior' | 'dashboard' | 'trunk' | 'engine' | 'front' | 'rear' | 'interior-front' | 'interior-rear' | 'extra';

export interface PhotoSlot {
  label: string;
  kind: SlotKind;
  hint: string;
}

export const PHOTO_SLOTS: PhotoSlot[] = [
  // — Exterior 360° walk-around (clockwise from front-right) —
  { label: '3/4 avant droit',    kind: 'quarter-front-right', hint: "À environ 3–4 m, à 45° avant droit. Capot, phare avant droit et roue avant droite doivent être tous visibles dans le cadre." },
  { label: 'Profil droit',       kind: 'profile-right',       hint: "Placez-vous à mi-longueur côté droit, à 4 m. Le véhicule doit occuper toute la largeur du cadre, des roues au toit." },
  { label: '3/4 arrière droit',  kind: 'quarter-rear-right',  hint: "À environ 3 m, à 45° arrière droit. Feu arrière, coffre et roue arrière droite doivent être nets et bien cadrés." },
  { label: 'Vue arrière',        kind: 'rear',                hint: "Face arrière, bien centré à 3 m. Capturez la plaque, les feux, le pare-chocs et tout le bas de caisse arrière." },
  { label: 'Coffre',             kind: 'trunk',               hint: "Ouvrez le coffre en grand. Depuis l'arrière, montrez le volume intérieur et l'état du plancher. Videz-le de préférence." },
  { label: '3/4 arrière gauche', kind: 'quarter-rear-left',   hint: "À environ 3 m, à 45° arrière gauche. Feu arrière gauche et roue arrière gauche doivent être bien visibles et nets." },
  { label: 'Profil gauche',      kind: 'profile-left',        hint: "À mi-longueur côté gauche, à 4 m. Cadrez tout le flanc — roues, portes, vitres et toit — de bout en bout." },
  { label: '3/4 avant gauche',   kind: 'quarter-front-left',  hint: "À environ 3–4 m, à 45° avant gauche. Phare avant gauche, calandre et roue avant gauche doivent tous apparaître." },
  { label: 'Vue de face',        kind: 'front',               hint: "Face avant, bien centré à 3 m. Montrez la calandre, les deux phares et la plaque d'immatriculation dans le même cadre." },
  { label: 'Moteur',             kind: 'engine',              hint: "Ouvrez le capot en grand. Depuis l'avant, cadrez tout le compartiment moteur. Nettoyez les traces d'huile visibles si possible." },
  // — Interior —
  { label: 'Tableau de bord',    kind: 'dashboard',           hint: "Depuis le siège conducteur, cadrez tout le tableau de bord. Le compteur, l'écran central et les commandes doivent être lisibles." },
  { label: 'Habitacle',          kind: 'interior',            hint: "Installez-vous sur la banquette arrière et photographiez le tableau de bord et l'habitacle avant pour montrer l'ensemble de l'intérieur." },
  { label: 'Intérieur avant',    kind: 'interior-front',      hint: "Ouvrez la portière avant. Depuis l'extérieur ou le seuil de porte, photographiez les sièges avant pour montrer leur état et leur finition." },
  { label: 'Intérieur arrière',  kind: 'interior-rear',       hint: "Ouvrez la porte arrière. Montrez la banquette entière — état du tissu ou cuir, espace aux jambes et propreté de la moquette." },
];

// ── Template slot-kind sets ───────────────────────────────────────────────────
export const ESSENTIEL_KINDS: SlotKind[] = [
  'quarter-front-right', 'rear', 'profile-left', 'engine', 'dashboard', 'interior',
];

export const STANDARD_KINDS: SlotKind[] = [
  'quarter-front-right', 'profile-right', 'quarter-rear-right', 'rear',
  'quarter-rear-left', 'profile-left', 'front', 'engine', 'dashboard', 'interior',
];

// ── Template definitions ──────────────────────────────────────────────────────
export interface BookTemplate {
  id: string;
  name: string;
  emoji: string;
  desc: string;
  /** Slot kinds to guide through — 'all' = full PHOTO_SLOTS, [] = free-form (Libre). */
  kinds: SlotKind[] | 'all' | [];
  /** Whether a video step is included at the end. */
  includeVideo: boolean;
}

export const BOOK_TEMPLATES: BookTemplate[] = [
  { id: 'libre',     name: 'Libre',        emoji: '📷', desc: 'Ajoutez vos photos librement, sans contrainte.',       kinds: [],              includeVideo: false },
  { id: 'essentiel', name: 'Essentiel',    emoji: '⭐', desc: '6 clichés clés pour une annonce efficace.',             kinds: ESSENTIEL_KINDS, includeVideo: false },
  { id: 'standard',  name: 'Standard',     emoji: '✨', desc: '10 photos guidées, extérieur + intérieur.',             kinds: STANDARD_KINDS,  includeVideo: false },
  { id: 'premium',   name: 'Premium 360°', emoji: '🏆', desc: 'Book professionnel complet avec vidéo 360° incluse.',   kinds: 'all',           includeVideo: true  },
];

// ── Utility ───────────────────────────────────────────────────────────────────
/** Resolve a template's kinds to a concrete PhotoSlot array. */
export function resolveSlots(template: BookTemplate): PhotoSlot[] {
  const { kinds } = template;
  if (kinds === 'all' || (Array.isArray(kinds) && kinds.length === 0)) return PHOTO_SLOTS;
  return (kinds as SlotKind[]).map(k => PHOTO_SLOTS.find(s => s.kind === k)).filter((s): s is PhotoSlot => !!s);
}
