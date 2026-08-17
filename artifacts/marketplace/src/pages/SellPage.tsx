import React, { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import { useLocation } from 'wouter';
import { useCreateListing, useGetSiteSetting, useInitiateMobileMoneyPayment, useGetMyDealer, customFetch } from '@workspace/api-client-react';
import {
  DndContext,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  closestCenter,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  useSortable,
  rectSortingStrategy,
  arrayMove,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { MAKES, modelsForMake } from '@/data/vehicleData';
import LocationPicker from '@/components/LocationPicker';
import { enginesForModel } from '@/data/vehicleEngines';
import { VEHICLE_OPTIONS } from '@/data/vehicleOptions';
import { PAYMENT_METHODS } from '@/data/paymentMethods';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/useAuth';
import { Loader2, ImagePlus, ImageIcon, X, VideoIcon, Upload, CheckCircle2, AlertCircle, AlertTriangle, Star, ChevronRight, ChevronLeft, Car, Camera, Tag, Zap, TrendingUp, ArrowRight, Building2, ShieldCheck, ScanLine, Wrench, Handshake, MapPin, Check, CreditCard, GripVertical, Eye, Bold, Italic, Link, Sparkles } from 'lucide-react';
import VerificationStep from '@/components/VerificationStep';
import ListingCard from '@/components/ListingCard';
import VinScanner, { type VinDecodedData } from '@/components/VinScanner';

const MAX_IMAGES = 14;

type SlotKind =
  | 'quarter-front-right' | 'quarter-front-left'
  | 'quarter-rear-right'  | 'quarter-rear-left'
  | 'profile-left' | 'profile-right'
  | 'interior' | 'dashboard' | 'trunk' | 'engine' | 'front' | 'rear' | 'interior-front' | 'interior-rear' | 'extra';

// Individual guide photos for specific slots.  Add more entries as photos become available.
// insetPx overrides the default 12 px inset (higher = smaller visible image).
const SLOT_IMG_V = 33; // bump to bust browser cache on ghost images

const SLOT_IMAGE: Partial<Record<SlotKind, {
  src: string;
  objectPosition?: string;
  insetPx?: number;
  objectFit?: 'cover' | 'contain';
  wizardScale?: number;
  gridScale?: number;
  opacity?: number;
  hideLabel?: boolean;
  /** Separate camera-icon image to composite over the car diagram */
  cameraIconSrc?: string;
  /** Icon width as % of the slot's width (default 20) */
  cameraIconSize?: number;
  /** Distance from bottom of slot in px (default 6) */
  cameraIconBottom?: number;
}>> = {
  'quarter-front-right': { src: 'slot-qfr-v4.jpg',          insetPx: 0, objectFit: 'contain', objectPosition: 'center calc(50% + 22px)', wizardScale: 1.35, gridScale: 1.1, opacity: 68, hideLabel: true },
  'quarter-front-left':  { src: 'slot-qfl-v7.jpg',          insetPx: 0, objectFit: 'contain', objectPosition: 'center calc(50% + 22px)', wizardScale: 1.35, gridScale: 1.1, opacity: 68, hideLabel: true },
  'profile-left':        { src: 'slot-profile-right-v7.jpg', insetPx: 0, objectFit: 'contain', objectPosition: 'center calc(50% + 22px)', wizardScale: 1.35, gridScale: 1.1, opacity: 68, hideLabel: true },
  'profile-right':       { src: 'slot-profile-left-v7.jpg',  insetPx: 0, objectFit: 'contain', objectPosition: 'center calc(50% + 22px)', wizardScale: 1.35, gridScale: 1.1, opacity: 68, hideLabel: true },
  'quarter-rear-right':  { src: 'slot-qrr-v2.jpg',          insetPx: 0, objectFit: 'contain', objectPosition: 'center calc(50% + 22px)', wizardScale: 1.35, gridScale: 1.1, opacity: 68, hideLabel: true },
  'quarter-rear-left':   { src: 'slot-qrl-v2.jpg',          insetPx: 0, objectFit: 'contain', objectPosition: 'center calc(50% + 22px)', wizardScale: 1.35, gridScale: 1.1, opacity: 68, hideLabel: true },
  'front':               { src: 'slot-front-v5.jpg',        insetPx: 0, objectFit: 'contain', objectPosition: 'center calc(50% + 22px)', wizardScale: 1.35, gridScale: 1.1, opacity: 68, hideLabel: true },
  'rear':                { src: 'slot-rear-v3.jpg',         insetPx: 0, objectFit: 'contain', objectPosition: 'center calc(50% + 22px)', wizardScale: 1.35, gridScale: 1.1, opacity: 68, hideLabel: true },
  'trunk':               { src: 'slot-trunk-v3.jpg',        insetPx: 0, objectFit: 'contain', objectPosition: 'center calc(50% + 22px)', wizardScale: 1.35, gridScale: 1.1, opacity: 68, hideLabel: true },
  'engine':              { src: 'slot-engine-v2.jpg',       insetPx: 0, objectFit: 'contain', objectPosition: 'center calc(50% + 22px)', wizardScale: 1.35, gridScale: 1.1, opacity: 68, hideLabel: true },
  'interior':            { src: 'slot-front.jpg' },
  'dashboard':           { src: 'slot-dashboard.jpg', insetPx: 16 },
  'interior-front':      { src: 'slot-rear.jpg' },
  'interior-rear':       { src: 'slot-interior-rear.jpg' },
};

const PHOTO_SLOTS: { label: string; kind: SlotKind; hint: string }[] = [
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

// ── Photo/Video Book templates ────────────────────────────────────────────────
// Each template defines which slots to guide the seller through.
// 'all' = use the full PHOTO_SLOTS list; [] = no slot restriction (libre).
const ESSENTIEL_KINDS: SlotKind[] = ['quarter-front-right', 'rear', 'profile-left', 'engine', 'dashboard', 'interior'];
const STANDARD_KINDS: SlotKind[]  = ['quarter-front-right', 'profile-right', 'quarter-rear-right', 'rear', 'quarter-rear-left', 'profile-left', 'front', 'engine', 'dashboard', 'interior'];

export interface BookTemplate {
  id: string;
  name: string;
  emoji: string;
  desc: string;
  /** Slot kinds to use, or 'all' for full PHOTO_SLOTS, or [] for free-form. */
  kinds: SlotKind[] | 'all' | [];
  /** Whether a video slot is shown. */
  includeVideo: boolean;
}

const BOOK_TEMPLATES: BookTemplate[] = [
  { id: 'libre',    name: 'Libre',        emoji: '📷', desc: 'Ajoutez vos photos librement, sans contrainte.',           kinds: [],           includeVideo: false },
  { id: 'essentiel',name: 'Essentiel',    emoji: '⭐', desc: '6 clichés clés pour une annonce efficace.',                kinds: ESSENTIEL_KINDS, includeVideo: false },
  { id: 'standard', name: 'Standard',     emoji: '✨', desc: '10 photos guidées, extérieur + intérieur.',               kinds: STANDARD_KINDS,  includeVideo: false },
  { id: 'premium',  name: 'Premium 360°', emoji: '🏆', desc: 'Book professionnel complet avec vidéo 360° incluse.',     kinds: 'all',        includeVideo: true  },
];


/* ── 3/4 front perspective ──────────────────────────────────────────────────
   Sedan silhouette with distinct roofline + wheel arches (not a rectangle).
   flip=false → front face RIGHT (avant droit)
   flip=true  → front face LEFT  (avant gauche)                          */
function QuarterFrontIcon({ flip }: { flip?: boolean }) {
  return (
    <svg viewBox="0 0 96 60" className="w-[3.4rem] h-[2.2rem]" fill="none" aria-hidden>
      <g transform={flip ? 'scale(-1,1) translate(-96,0)' : undefined}>
        <ellipse cx="46" cy="57" rx="42" ry="2" fill="#e5e7eb"/>

        {/* ── Hood top surface (slopes from A-pillar top down to front face top) */}
        <path d="M54,10 L74,14 L88,32 L60,28 Z" fill="#f0f2f5" stroke="#9ca3af" strokeWidth="0.9"/>

        {/* ── Left-side sedan body outline: roofline → wheel arches → sill ── */}
        <path d="
          M12,12 L54,10
          L60,28 L60,42
          Q52,50 44,50 Q36,50 30,42
          L22,42
          Q16,50 10,50 Q6,50 6,44
          L6,28 Q8,16 12,12 Z"
          fill="#f3f4f6" stroke="#9ca3af" strokeWidth="1.2"/>

        {/* ── Door windows on left side ── */}
        <path d="M28,14 L54,10 L60,28 L28,34 Z" fill="#dbeafe" stroke="#93c5fd" strokeWidth="0.8" opacity="0.75"/>
        {/* B-pillar splits the window area */}
        <line x1="38" y1="12" x2="42" y2="34" stroke="#9ca3af" strokeWidth="1.1"/>
        {/* Window bottom line (beltline on left side) */}
        <line x1="12" y1="30" x2="60" y2="28" stroke="#9ca3af" strokeWidth="0.6" opacity="0.5"/>

        {/* ── Front face panel (bumper-only height, not bus-height) ── */}
        <path d="M60,28 L88,32 L88,52 L60,48 Z" fill="#e8edf5" stroke="#9ca3af" strokeWidth="1.2"/>

        {/* ── Windshield visible strip on front face ── */}
        <path d="M60,28 L74,30 L74,38 L60,36 Z" fill="#dbeafe" stroke="#93c5fd" strokeWidth="0.7" opacity="0.7"/>

        {/* ── A-pillar ── */}
        <line x1="54" y1="10" x2="60" y2="48" stroke="#9ca3af" strokeWidth="1.4"/>

        {/* ── Side mirror ── */}
        <rect x="58" y="30" width="4" height="3" rx="1" fill="#e5e7eb" stroke="#9ca3af" strokeWidth="0.7"/>

        {/* ── Headlight (front face) ── */}
        <rect x="62" y="33" width="24" height="9" rx="2" fill="#fef9c3" stroke="#f59e0b" strokeWidth="0.9"/>

        {/* ── Grille (front face) ── */}
        <rect x="62" y="44" width="24" height="7" rx="1.5" fill="#e5e7eb" stroke="#9ca3af" strokeWidth="0.8"/>
        <line x1="62" y1="47" x2="86" y2="47" stroke="#9ca3af" strokeWidth="0.5"/>
        <line x1="70" y1="44" x2="70" y2="51" stroke="#9ca3af" strokeWidth="0.5"/>
        <line x1="78" y1="44" x2="78" y2="51" stroke="#9ca3af" strokeWidth="0.5"/>

        {/* ── Front-right wheel (nearest, largest — under front face) ── */}
        <circle cx="76" cy="54" r="9" fill="#f9fafb" stroke="#9ca3af" strokeWidth="1.2"/>
        <circle cx="76" cy="54" r="5.5" fill="#e5e7eb" stroke="#9ca3af" strokeWidth="0.9"/>
        <circle cx="76" cy="54" r="1.8" fill="#9ca3af"/>

        {/* ── Front-left wheel (far, under left body) ── */}
        <circle cx="44" cy="52" r="7" fill="#f9fafb" stroke="#9ca3af" strokeWidth="1"/>
        <circle cx="44" cy="52" r="4.5" fill="#e5e7eb" stroke="#9ca3af" strokeWidth="0.8"/>
        <circle cx="44" cy="52" r="1.5" fill="#9ca3af"/>

        {/* ── Rear-left wheel (farthest) ── */}
        <circle cx="10" cy="51" r="6" fill="#f9fafb" stroke="#9ca3af" strokeWidth="1"/>
        <circle cx="10" cy="51" r="3.5" fill="#e5e7eb" stroke="#9ca3af" strokeWidth="0.7"/>
        <circle cx="10" cy="51" r="1.2" fill="#9ca3af"/>
      </g>
    </svg>
  );
}

/* ── 3/4 rear perspective ────────────────────────────────────────────────────
   flip=false → rear face RIGHT (arrière droit)
   flip=true  → rear face LEFT  (arrière gauche)                         */
function QuarterRearIcon({ flip }: { flip?: boolean }) {
  return (
    <svg viewBox="0 0 96 60" className="w-[3.4rem] h-[2.2rem]" fill="none" aria-hidden>
      <g transform={flip ? 'scale(-1,1) translate(-96,0)' : undefined}>
        <ellipse cx="46" cy="57" rx="42" ry="2" fill="#e5e7eb"/>

        {/* ── Trunk/roof top surface ── */}
        <path d="M54,10 L74,14 L88,32 L60,28 Z" fill="#f0f2f5" stroke="#9ca3af" strokeWidth="0.9"/>

        {/* ── Left-side sedan body outline (same car proportions as front icon) ── */}
        <path d="
          M12,12 L54,10
          L60,28 L60,42
          Q52,50 44,50 Q36,50 30,42
          L22,42
          Q16,50 10,50 Q6,50 6,44
          L6,28 Q8,16 12,12 Z"
          fill="#f3f4f6" stroke="#9ca3af" strokeWidth="1.2"/>

        {/* ── Door windows on left side ── */}
        <path d="M28,14 L54,10 L60,28 L28,34 Z" fill="#dbeafe" stroke="#93c5fd" strokeWidth="0.8" opacity="0.75"/>
        <line x1="38" y1="12" x2="42" y2="34" stroke="#9ca3af" strokeWidth="1.1"/>
        <line x1="12" y1="30" x2="60" y2="28" stroke="#9ca3af" strokeWidth="0.6" opacity="0.5"/>

        {/* ── Rear face panel ── */}
        <path d="M60,28 L88,32 L88,52 L60,48 Z" fill="#e8edf5" stroke="#9ca3af" strokeWidth="1.2"/>

        {/* ── Rear window strip on face ── */}
        <path d="M60,28 L74,30 L74,36 L60,34 Z" fill="#dbeafe" stroke="#93c5fd" strokeWidth="0.7" opacity="0.7"/>

        {/* ── C-pillar ── */}
        <line x1="54" y1="10" x2="60" y2="48" stroke="#9ca3af" strokeWidth="1.4"/>

        {/* ── Tail lights (rear face) ── */}
        <rect x="62" y="33" width="24" height="12" rx="2" fill="#fca5a5" stroke="#f87171" strokeWidth="0.9"/>
        <line x1="74" y1="33" x2="74" y2="45" stroke="#f87171" strokeWidth="0.8"/>

        {/* ── Reflector strip ── */}
        <rect x="62" y="46" width="24" height="3.5" rx="1" fill="#fef3c7" stroke="#f59e0b" strokeWidth="0.7"/>

        {/* ── Bumper / licence plate ── */}
        <rect x="60" y="49" width="28" height="5" rx="1.5" fill="#e5e7eb" stroke="#9ca3af" strokeWidth="0.8"/>
        <rect x="68" y="49" width="12" height="4.5" rx="1" fill="#f9fafb" stroke="#9ca3af" strokeWidth="0.6"/>

        {/* ── Rear-right wheel (nearest) ── */}
        <circle cx="76" cy="54" r="9" fill="#f9fafb" stroke="#9ca3af" strokeWidth="1.2"/>
        <circle cx="76" cy="54" r="5.5" fill="#e5e7eb" stroke="#9ca3af" strokeWidth="0.9"/>
        <circle cx="76" cy="54" r="1.8" fill="#9ca3af"/>

        {/* ── Rear-left wheel (far, under left body) ── */}
        <circle cx="44" cy="52" r="7" fill="#f9fafb" stroke="#9ca3af" strokeWidth="1"/>
        <circle cx="44" cy="52" r="4.5" fill="#e5e7eb" stroke="#9ca3af" strokeWidth="0.8"/>
        <circle cx="44" cy="52" r="1.5" fill="#9ca3af"/>

        {/* ── Front-left wheel (farthest) ── */}
        <circle cx="10" cy="51" r="6" fill="#f9fafb" stroke="#9ca3af" strokeWidth="1"/>
        <circle cx="10" cy="51" r="3.5" fill="#e5e7eb" stroke="#9ca3af" strokeWidth="0.7"/>
        <circle cx="10" cy="51" r="1.2" fill="#9ca3af"/>
      </g>
    </svg>
  );
}

/* ── Side-profile silhouette ──────────────────────────────────────────────
   viewBox 0 0 96 60, car faces RIGHT. Flip with transform for right side. */
function ProfileIcon({ flip }: { flip?: boolean }) {
  return (
    <svg viewBox="0 0 96 60" className="w-[3.4rem] h-[2.2rem]" fill="none" aria-hidden>
      <g transform={flip ? 'scale(-1,1) translate(-96,0)' : undefined}>
        {/* Ground shadow */}
        <ellipse cx="48" cy="58" rx="40" ry="2.2" fill="#e5e7eb"/>
        {/* Body silhouette */}
        <path d="M8,46 L8,40 Q9,36 13,34 L17,21 Q22,11 30,8 L36,4 Q39,3 44,3 L65,3 Q70,3 73,6 L78,15 Q82,22 84,32 L85,40 Q85,44 85,46 Z"
          fill="#f3f4f6" stroke="#9ca3af" strokeWidth="1.2"/>
        {/* Front windshield */}
        <path d="M30,8 L22,30 L48,30 L50,8 Z" fill="#dbeafe" stroke="#93c5fd" strokeWidth="0.9" opacity="0.75"/>
        {/* Rear window */}
        <path d="M65,3 L73,9 L61,30 L52,30 L54,3 Z" fill="#dbeafe" stroke="#93c5fd" strokeWidth="0.9" opacity="0.75"/>
        {/* B-pillar */}
        <line x1="50" y1="3" x2="52" y2="30" stroke="#9ca3af" strokeWidth="1.3"/>
        {/* Door bottom line */}
        <line x1="22" y1="30" x2="85" y2="40" stroke="#9ca3af" strokeWidth="0.7" opacity="0.5"/>
        {/* Roof rail */}
        <line x1="36" y1="4" x2="65" y2="3" stroke="#d1d5db" strokeWidth="0.8"/>
        {/* Side mirror */}
        <rect x="6" y="22" width="5" height="4" rx="1" fill="#e5e7eb" stroke="#9ca3af" strokeWidth="0.7"/>
        {/* Wheel arches */}
        <path d="M8,46 Q8,57 19,57 Q30,57 30,46" fill="#f3f4f6" stroke="#9ca3af" strokeWidth="1.1"/>
        <path d="M63,46 Q63,57 74,57 Q85,57 85,46" fill="#f3f4f6" stroke="#9ca3af" strokeWidth="1.1"/>
        {/* Front wheel */}
        <circle cx="19" cy="49" r="10" fill="#f9fafb" stroke="#9ca3af" strokeWidth="1.2"/>
        <circle cx="19" cy="49" r="6" fill="#e5e7eb" stroke="#9ca3af" strokeWidth="0.9"/>
        <circle cx="19" cy="49" r="1.8" fill="#9ca3af"/>
        {/* Rear wheel */}
        <circle cx="74" cy="49" r="10" fill="#f9fafb" stroke="#9ca3af" strokeWidth="1.2"/>
        <circle cx="74" cy="49" r="6" fill="#e5e7eb" stroke="#9ca3af" strokeWidth="0.9"/>
        <circle cx="74" cy="49" r="1.8" fill="#9ca3af"/>
      </g>
    </svg>
  );
}

/* ── Interior (steering wheel view) ─────────────────────────────────────── */
function InteriorIcon() {
  return (
    <svg viewBox="0 0 80 80" className="w-11 h-11" fill="none" aria-hidden>
      {/* Windshield / sky */}
      <path d="M8,12 Q40,5 72,12 L68,40 Q40,35 12,40 Z" fill="#dbeafe" stroke="#93c5fd" strokeWidth="1" opacity="0.6"/>
      {/* A-pillars */}
      <line x1="8" y1="12" x2="12" y2="40" stroke="#6b7280" strokeWidth="3" strokeLinecap="round"/>
      <line x1="72" y1="12" x2="68" y2="40" stroke="#6b7280" strokeWidth="3" strokeLinecap="round"/>
      {/* Dashboard top */}
      <rect x="10" y="42" width="60" height="9" rx="3" fill="#d1d5db" stroke="#9ca3af" strokeWidth="1"/>
      {/* Instrument binnacle */}
      <rect x="26" y="42" width="28" height="7" rx="2" fill="#e5e7eb" stroke="#9ca3af" strokeWidth="0.7"/>
      {/* Steering column */}
      <rect x="37" y="51" width="6" height="12" rx="2" fill="#d1d5db" stroke="#9ca3af" strokeWidth="0.8"/>
      {/* Steering wheel rim */}
      <circle cx="40" cy="70" r="12" fill="none" stroke="#4b5563" strokeWidth="3.5"/>
      {/* Spokes */}
      <line x1="40" y1="58" x2="40" y2="65" stroke="#4b5563" strokeWidth="2.8" strokeLinecap="round"/>
      <line x1="29" y1="76" x2="35" y2="71" stroke="#4b5563" strokeWidth="2.8" strokeLinecap="round"/>
      <line x1="51" y1="76" x2="45" y2="71" stroke="#4b5563" strokeWidth="2.8" strokeLinecap="round"/>
      {/* Hub */}
      <circle cx="40" cy="70" r="4" fill="#e5e7eb" stroke="#9ca3af" strokeWidth="1.2"/>
    </svg>
  );
}

/* ── Dashboard (gauge cluster) ──────────────────────────────────────────── */
function DashboardIcon() {
  return (
    <svg viewBox="0 0 80 80" className="w-11 h-11" fill="none" aria-hidden>
      {/* Panel */}
      <rect x="5" y="16" width="70" height="52" rx="6" fill="#f3f4f6" stroke="#9ca3af" strokeWidth="1.2"/>
      {/* Binnacle */}
      <rect x="14" y="20" width="52" height="40" rx="4" fill="#e5e7eb" stroke="#9ca3af" strokeWidth="0.9"/>
      {/* Speedometer */}
      <circle cx="29" cy="40" r="13" fill="#f9fafb" stroke="#9ca3af" strokeWidth="1.1"/>
      <path d="M18,46 A13,13 0 1,1 40,27" fill="none" stroke="#d1d5db" strokeWidth="1.5"/>
      <path d="M18,46 A13,13 0 0,1 36,28" fill="none" stroke="#6b7280" strokeWidth="1.5"/>
      <line x1="29" y1="40" x2="37" y2="31" stroke="#ef4444" strokeWidth="1.8" strokeLinecap="round"/>
      <circle cx="29" cy="40" r="2.2" fill="#6b7280"/>
      {/* Tachometer */}
      <circle cx="51" cy="40" r="13" fill="#f9fafb" stroke="#9ca3af" strokeWidth="1.1"/>
      <path d="M40,46 A13,13 0 1,1 62,27" fill="none" stroke="#d1d5db" strokeWidth="1.5"/>
      <path d="M40,46 A13,13 0 0,1 58,29" fill="none" stroke="#6b7280" strokeWidth="1.5"/>
      <line x1="51" y1="40" x2="45" y2="31" stroke="#ef4444" strokeWidth="1.8" strokeLinecap="round"/>
      <circle cx="51" cy="40" r="2.2" fill="#6b7280"/>
      {/* Center info display */}
      <rect x="32" y="55" width="16" height="5" rx="2" fill="#bfdbfe" stroke="#93c5fd" strokeWidth="0.7"/>
    </svg>
  );
}

/* ── Trunk (rear view, open lid) ────────────────────────────────────────── */
function TrunkIcon() {
  return (
    <svg viewBox="0 0 80 80" className="w-11 h-11" fill="none" aria-hidden>
      {/* Open trunk lid (arc) */}
      <path d="M14,44 Q40,8 66,44" fill="#f3f4f6" stroke="#9ca3af" strokeWidth="1.2" strokeDasharray="3,2"/>
      {/* Trunk cavity */}
      <path d="M14,44 Q40,56 66,44 L66,48 Q40,60 14,48 Z" fill="#e2e8f0" stroke="#9ca3af" strokeWidth="0.7"/>
      {/* Rear body */}
      <path d="M10,48 L10,70 Q10,74 14,74 L66,74 Q70,74 70,70 L70,48 Q55,56 40,56 Q25,56 10,48 Z"
        fill="#f3f4f6" stroke="#9ca3af" strokeWidth="1.2"/>
      {/* Tail lights */}
      <rect x="12" y="49" width="14" height="12" rx="2" fill="#fca5a5" stroke="#f87171" strokeWidth="0.9"/>
      <rect x="54" y="49" width="14" height="12" rx="2" fill="#fca5a5" stroke="#f87171" strokeWidth="0.9"/>
      {/* Reflectors */}
      <rect x="12" y="62" width="14" height="4" rx="1" fill="#fef3c7" stroke="#f59e0b" strokeWidth="0.7"/>
      <rect x="54" y="62" width="14" height="4" rx="1" fill="#fef3c7" stroke="#f59e0b" strokeWidth="0.7"/>
      {/* Plate */}
      <rect x="29" y="63" width="22" height="8" rx="1.5" fill="#f9fafb" stroke="#9ca3af" strokeWidth="0.9"/>
      {/* Hinge dot */}
      <circle cx="40" cy="44" r="2" fill="#9ca3af"/>
    </svg>
  );
}

/* ── Engine (front view, open hood) ─────────────────────────────────────── */
function EngineIcon() {
  return (
    <svg viewBox="0 0 80 80" className="w-11 h-11" fill="none" aria-hidden>
      {/* Open hood arc */}
      <path d="M12,40 Q40,6 68,40" fill="#f3f4f6" stroke="#9ca3af" strokeWidth="1.2" strokeDasharray="3,2"/>
      {/* Engine bay */}
      <path d="M12,40 Q40,50 68,40 L68,44 Q40,54 12,44 Z" fill="#e2e8f0" stroke="#9ca3af" strokeWidth="0.7"/>
      {/* Engine block */}
      <rect x="24" y="14" width="32" height="22" rx="3" fill="#e5e7eb" stroke="#9ca3af" strokeWidth="1"/>
      {/* Valve cover ridges */}
      <line x1="24" y1="20" x2="56" y2="20" stroke="#9ca3af" strokeWidth="0.6"/>
      <line x1="24" y1="26" x2="56" y2="26" stroke="#9ca3af" strokeWidth="0.6"/>
      <line x1="24" y1="32" x2="56" y2="32" stroke="#9ca3af" strokeWidth="0.6"/>
      {/* Ancillaries */}
      <circle cx="19" cy="22" r="5" fill="#d1d5db" stroke="#9ca3af" strokeWidth="0.9"/>
      <circle cx="61" cy="22" r="5" fill="#d1d5db" stroke="#9ca3af" strokeWidth="0.9"/>
      {/* Air intake top */}
      <rect x="31" y="8" width="18" height="8" rx="2" fill="#d1d5db" stroke="#9ca3af" strokeWidth="0.8"/>
      {/* Front body */}
      <path d="M10,44 L10,68 Q10,72 14,72 L66,72 Q70,72 70,68 L70,44 Q55,52 40,52 Q25,52 10,44 Z"
        fill="#f3f4f6" stroke="#9ca3af" strokeWidth="1.2"/>
      {/* Headlights */}
      <rect x="12" y="46" width="16" height="10" rx="2" fill="#fef9c3" stroke="#f59e0b" strokeWidth="0.9"/>
      <rect x="52" y="46" width="16" height="10" rx="2" fill="#fef9c3" stroke="#f59e0b" strokeWidth="0.9"/>
      {/* Grille */}
      <rect x="28" y="47" width="24" height="14" rx="2" fill="#e5e7eb" stroke="#9ca3af" strokeWidth="0.8"/>
      <line x1="28" y1="51" x2="52" y2="51" stroke="#9ca3af" strokeWidth="0.5"/>
      <line x1="28" y1="55" x2="52" y2="55" stroke="#9ca3af" strokeWidth="0.5"/>
      <line x1="36" y1="47" x2="36" y2="61" stroke="#9ca3af" strokeWidth="0.5"/>
      <line x1="44" y1="47" x2="44" y2="61" stroke="#9ca3af" strokeWidth="0.5"/>
      {/* Hinge dot */}
      <circle cx="40" cy="40" r="2" fill="#9ca3af"/>
    </svg>
  );
}

/* ── Dispatcher ─────────────────────────────────────────────────────────── */
function CarSlotIcon({ kind }: { kind: SlotKind }) {
  switch (kind) {
    case 'profile-left':         return <ProfileIcon />;
    case 'profile-right':        return <ProfileIcon flip />;
    case 'interior':             return <InteriorIcon />;
    case 'dashboard':            return <DashboardIcon />;
    case 'trunk':                return <TrunkIcon />;
    case 'engine':               return <EngineIcon />;
    case 'quarter-front-right':  return <QuarterFrontIcon />;
    case 'quarter-front-left':   return <QuarterFrontIcon flip />;
    case 'quarter-rear-right':   return <QuarterRearIcon />;
    case 'quarter-rear-left':    return <QuarterRearIcon flip />;
    case 'front':                return <Camera className="w-5 h-5 text-gray-300" />;
    case 'rear':                 return <Camera className="w-5 h-5 text-gray-300" />;
    case 'interior-front':       return <Camera className="w-5 h-5 text-gray-300" />;
    case 'interior-rear':        return <Camera className="w-5 h-5 text-gray-300" />;
    case 'extra':                return <ImagePlus className="w-5 h-5 text-gray-300" />;
  }
}
const MAX_VIDEO_MB = 100;
const MAX_PHOTO_MB = 15;
const TOTAL_STEPS = 6;

// ── Boost config ────────────────────────────────────────────────────────────
const VEHICLE_COLORS = [
  { value: 'blanc',   label: 'Blanc',              hex: '#FFFFFF' },
  { value: 'noir',    label: 'Noir',               hex: '#1a1a1a' },
  { value: 'gris',    label: 'Gris / Argent',      hex: '#9ca3af' },
  { value: 'rouge',   label: 'Rouge',              hex: '#dc2626' },
  { value: 'bleu',    label: 'Bleu',               hex: '#2563eb' },
  { value: 'vert',    label: 'Vert',               hex: '#16a34a' },
  { value: 'beige',   label: 'Beige / Champagne',  hex: '#d4b896' },
  { value: 'marron',  label: 'Marron / Bordeaux',  hex: '#7c3a2d' },
  { value: 'orange',  label: 'Orange',             hex: '#ea580c' },
  { value: 'jaune',   label: 'Jaune',              hex: '#eab308' },
  { value: 'autre',   label: 'Autre',              hex: '#e5e7eb' },
];

const BOOST_DURATIONS = [7, 15, 30] as const;
const BOOST_OPTIONS = [
  {
    key: 'sponsored_banner' as const,
    label: 'À la une',
    description: "Votre annonce apparaît dans le bandeau d'accueil vu par tous les visiteurs.",
    Icon: Star,
    color: 'amber' as const,
  },
  {
    key: 'top_category' as const,
    label: 'Top catégorie',
    description: "Votre annonce s'affiche en tête de sa catégorie dans les résultats.",
    Icon: TrendingUp,
    color: 'blue' as const,
  },
] as const;
const BOOST_PRICES: Record<string, Record<number, number>> = {
  sponsored_banner: { 7: 25_000, 15: 45_000, 30: 80_000 },
  top_category:     { 7: 15_000, 15: 27_000, 30: 48_000 },
};

interface MediaFile {
  id: string;
  file: File;
  previewUrl: string;
  objectPath: string | null;
  status: 'pending' | 'uploading' | 'done' | 'error';
  progress: number;
  error?: string;
}

async function requestPresignedUrl(file: File, token: string) {
  const res = await fetch('/api/storage/uploads/request-url', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ name: file.name, size: file.size, contentType: file.type || 'application/octet-stream' }),
  });
  if (!res.ok) throw new Error("Impossible d'obtenir l'URL d'upload");
  return res.json() as Promise<{ uploadURL: string; objectPath: string }>;
}

async function uploadToGcs(file: File, uploadURL: string) {
  const res = await fetch(uploadURL, {
    method: 'PUT',
    body: file,
    headers: { 'Content-Type': file.type || 'application/octet-stream' },
  });
  if (!res.ok) throw new Error("Échec de l'upload");
}

type FeeMap = Record<number, number>;

// ── Step indicator ─────────────────────────────────────────────────────────
const STEPS = [
  { n: 1, label: 'Véhicule',     icon: Car         },
  { n: 2, label: 'Photos',       icon: Camera      },
  { n: 3, label: 'Publication',  icon: Tag         },
  { n: 4, label: 'Vérification', icon: ShieldCheck },
  { n: 5, label: 'Services',     icon: Wrench      },
  { n: 6, label: 'Boost',        icon: Zap         },
];

function StepIndicator({ current }: { current: number }) {
  return (
    <div className="flex items-center gap-0">
      {STEPS.map((s, i) => {
        const Icon = s.icon;
        const done = current > s.n;
        const active = current === s.n;
        return (
          <React.Fragment key={s.n}>
            <div className="flex flex-col items-center gap-1">
              <div className={`w-10 h-10 rounded-full flex items-center justify-center transition-all border-2 ${
                done
                  ? 'bg-[#040e24] border-[#040e24] text-white'
                  : active
                  ? 'bg-amber-400 border-amber-400 text-white'
                  : 'bg-background border-gray-200 text-muted-foreground'
              }`}>
                {done ? (
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 10 8">
                    <path d="M1 4l3 3 5-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                ) : (
                  <Icon className="w-4 h-4" />
                )}
              </div>
              <span className={`text-xs font-medium whitespace-nowrap ${active ? 'text-amber-500' : 'text-muted-foreground'}`}>
                {s.label}
              </span>
            </div>
            {i < STEPS.length - 1 && (
              <div className={`h-0.5 flex-1 mx-3 mb-4 transition-all ${current > s.n ? 'bg-gray-400' : 'bg-gray-200'}`} />
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}

// ── Checkbox ───────────────────────────────────────────────────────────────
function Checkbox({ checked, onChange, label }: { checked: boolean; onChange: () => void; label: string }) {
  return (
    <label className="flex items-center gap-2.5 cursor-pointer group">
      <div
        onClick={onChange}
        className={`w-4 h-4 rounded border-2 flex-shrink-0 flex items-center justify-center transition-colors ${
          checked ? 'bg-primary border-primary' : 'border-border group-hover:border-primary/50'
        }`}
      >
        {checked && (
          <svg className="w-2.5 h-2.5 text-primary-foreground" fill="none" viewBox="0 0 10 8">
            <path d="M1 4l3 3 5-6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
        )}
      </div>
      <span className="text-sm">{label}</span>
    </label>
  );
}

// ── Field wrapper ──────────────────────────────────────────────────────────
function Field({ label, required, hint, children }: { label: string; required?: boolean; hint?: string; className?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label className="text-sm font-medium text-foreground">
        {label}{required && <span className="text-destructive ml-0.5">*</span>}
      </label>
      {children}
      {hint && <p className="text-[11px] text-muted-foreground leading-tight">{hint}</p>}
    </div>
  );
}

// ── Section card ───────────────────────────────────────────────────────────
function SectionCard({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  const m = title.match(/^([①②③④⑤⑥⑦⑧⑨⑩])\s*/);
  const step = m?.[1] ?? null;
  const label = m ? title.slice(m[0].length) : title;
  return (
    <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
      <div className="px-6 py-5 border-b border-gray-100">
        <div className="flex items-center gap-2.5">
          {step && (
            <span className="w-5 h-5 rounded-full bg-foreground text-white text-[10px] font-bold flex items-center justify-center flex-shrink-0">
              {step}
            </span>
          )}
          <h3 className="font-semibold text-base">{label}</h3>
        </div>
        {subtitle && <p className="text-xs text-muted-foreground mt-0.5 ml-7">{subtitle}</p>}
      </div>
      <div className="p-6">{children}</div>
    </div>
  );
}

function insertMarkdown(
  textarea: HTMLTextAreaElement,
  setValue: (v: string) => void,
  prefix: string,
  suffix: string,
  placeholder: string,
) {
  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  const value = textarea.value;
  const selected = value.slice(start, end) || placeholder;
  const newValue = value.slice(0, start) + prefix + selected + suffix + value.slice(end);
  setValue(newValue);
  // Restore focus and selection after React re-renders
  requestAnimationFrame(() => {
    textarea.focus();
    const cursorStart = start + prefix.length;
    const cursorEnd = cursorStart + selected.length;
    textarea.setSelectionRange(cursorStart, cursorEnd);
  });
}

function MarkdownToolbar({ textareaRef, setValue }: { textareaRef: React.RefObject<HTMLTextAreaElement | null>; setValue: (v: string) => void }) {
  const apply = (prefix: string, suffix: string, placeholder: string) => {
    if (textareaRef.current) insertMarkdown(textareaRef.current, setValue, prefix, suffix, placeholder);
  };
  return (
    <div className="flex gap-1 mb-1">
      <Button type="button" variant="ghost" size="sm" className="h-7 w-7 p-0" title="Gras" onClick={() => apply('**', '**', 'texte en gras')}>
        <Bold className="h-3.5 w-3.5" />
      </Button>
      <Button type="button" variant="ghost" size="sm" className="h-7 w-7 p-0" title="Italique" onClick={() => apply('_', '_', 'texte en italique')}>
        <Italic className="h-3.5 w-3.5" />
      </Button>
      <Button type="button" variant="ghost" size="sm" className="h-7 w-7 p-0" title="Lien" onClick={() => apply('[', '](url)', 'texte du lien')}>
        <Link className="h-3.5 w-3.5" />
      </Button>
    </div>
  );
}

// ── Sortable photo card for @dnd-kit drag-to-reorder ────────────────────────
function SortablePhotoCard({
  img,
  index,
  isMain,
  onSetMain,
  onRemove,
}: {
  img: MediaFile;
  index: number;
  isMain: boolean;
  onSetMain: () => void;
  onRemove: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: img.id });
  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 50 : undefined,
    opacity: isDragging ? 0.75 : 1,
  };
  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      className={`relative aspect-square rounded-xl overflow-hidden bg-muted group border-2 cursor-grab active:cursor-grabbing transition-all
        ${isMain ? 'border-accent' : 'border-border'}
        ${isDragging ? 'ring-2 ring-primary shadow-xl scale-105' : ''}`}
    >
      <img src={img.previewUrl} alt="" className="w-full h-full object-cover pointer-events-none" />
      {/* Drag handle */}
      <div className="absolute top-0.5 left-0.5 opacity-0 group-hover:opacity-100 transition-opacity" {...listeners}>
        <GripVertical className="w-3.5 h-3.5 text-white drop-shadow cursor-grab" />
      </div>
      {/* Primary badge */}
      {index === 0 && (
        <div className="absolute top-0.5 left-4 bg-green-600 text-white text-[8px] font-bold px-1.5 py-0.5 rounded-full leading-none pointer-events-none">
          ✓ Principale
        </div>
      )}
      {img.status === 'uploading' && (
        <div className="absolute inset-0 bg-black/50 flex flex-col items-center justify-center gap-1">
          <Loader2 className="w-4 h-4 text-white animate-spin" />
          <span className="text-white text-xs">{img.progress}%</span>
        </div>
      )}
      {img.status === 'error' && (
        <div className="absolute inset-0 bg-red-900/60 flex items-center justify-center">
          <AlertCircle className="w-4 h-4 text-red-200" />
        </div>
      )}
      {/* Set as main button for non-first photos */}
      {index > 0 && (
        <button type="button" onClick={onSetMain}
          className="absolute bottom-0 left-0 right-0 flex items-center justify-center gap-1 py-1 bg-black/45 text-white hover:bg-black/65 cursor-pointer transition-colors"
          title="Définir comme photo principale">
          <Star className="w-3 h-3 fill-yellow-300" />
          <span className="text-[9px] font-semibold leading-none">Principale</span>
        </button>
      )}
      <button type="button" onClick={onRemove}
        className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-black/60 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity hover:bg-red-600">
        <X className="w-2.5 h-2.5" />
      </button>
    </div>
  );
}

export default function SellPage() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const { isAuthenticated, user } = useAuth();
  const { data: myDealerProfile } = useGetMyDealer({ query: { retry: false, enabled: isAuthenticated } as any });
  const createListing = useCreateListing();
  const { mutate: initiateMobileMoney, isPending: boostPending } = useInitiateMobileMoneyPayment();
  useGetSiteSetting('sell-dialog-hero');
  const { data: technicianCitiesData } = useGetSiteSetting('mechanic_technician_cities',  { query: { retry: false } as any });
  const { data: inspectionFeeData }    = useGetSiteSetting('mechanic_inspection_fee',     { query: { retry: false } as any });
  const { data: managedFeeData }       = useGetSiteSetting('managed_service_fee',          { query: { retry: false } as any });
  const { data: mechCardImgData }      = useGetSiteSetting('mechanic_check_card_image',   { query: { retry: false } as any });
  const { data: managedCardImgData }   = useGetSiteSetting('managed_service_card_image',  { query: { retry: false } as any });
  const { data: mechBadgeImgData }     = useGetSiteSetting('mechanic_badge_image',         { query: { retry: false } as any });
  const { data: conciergeBadgeImgData }= useGetSiteSetting('concierge_badge_image',        { query: { retry: false } as any });
  const { data: boostCardImgData }     = useGetSiteSetting('boost_card_image',            { query: { retry: false } as any });
  const { data: conciergeEnabledData } = useGetSiteSetting('concierge_enabled',            { query: { retry: false } as any });
  const { data: conciergeMinData }     = useGetSiteSetting('concierge_min_price',          { query: { retry: false } as any });

  const [step, setStep] = useState(1);
  const [identityVerified, setIdentityVerified] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [vinScanOpen,   setVinScanOpen]   = useState(false);
  const [vinInput,      setVinInput]      = useState('');
  const [vinDecoding,   setVinDecoding]   = useState(false);
  const [vinError,      setVinError]      = useState<string | null>(null);
  const [vinDuplicate,  setVinDuplicate]  = useState(false);
  const isMobile = /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const [extraMakes,    setExtraMakes]    = useState<string[]>([]);
  const [extraModels,   setExtraModels]   = useState<Record<string, string[]>>({});

  const [formData, setFormData] = useState({
    make: '', model: '',
    year: new Date().getFullYear().toString(),
    price: '', minPrice: '', originalPrice: '', mileage: '', location: '',
    vehicleType: 'car', condition: 'used', fuelType: 'essence', engineSize: '', engineVariant: '', color: '', transmission: '', doors: '', bodyType: '', description: '',
    durationDays: 0, warrantyText: '', hasWarranty: false, firstOwner: false, isNegotiable: false, isUrgent: false, videoUrl: '',
    vin: '',
    listingType: 'sale' as 'sale' | 'rental' | 'both',
    dailyRate: '',
  });
  const technicianCities: string[] = ((technicianCitiesData as any)?.value ?? 'Abidjan')
    .split(',').map((c: string) => c.trim()).filter(Boolean);
  const sellerCity = formData.location.split(',')[0]?.trim() ?? '';
  const hasDedicatedTechnician = sellerCity
    ? technicianCities.some(c => c.toLowerCase() === sellerCity.toLowerCase())
    : true;
  const inspectionFee     = Number((inspectionFeeData as any)?.value ?? 25000);
  const managedServiceFee = Number((managedFeeData as any)?.value ?? 5);
  const conciergeEnabled  = (conciergeEnabledData as any)?.value !== 'false';
  const conciergeMinPrice = Number((conciergeMinData as any)?.value ?? 0);
  const listingPrice      = Number(formData.price.replace(/\s/g, '')) || 0;
  const showConciergeCard = conciergeEnabled && (conciergeMinPrice === 0 || listingPrice >= conciergeMinPrice);
  const mechCardImgUrl = (mechCardImgData as any)?.value
    ? `/api/storage/objects/${((mechCardImgData as any).value as string).replace(/^\/objects\//, '')}`
    : null;
  const managedCardImgUrl = (managedCardImgData as any)?.value
    ? `/api/storage/objects/${((managedCardImgData as any).value as string).replace(/^\/objects\//, '')}`
    : null;
  const mechBadgeImgUrl = (mechBadgeImgData as any)?.value
    ? `/api/storage/objects/${((mechBadgeImgData as any).value as string).replace(/^\/objects\//, '')}`
    : null;
  const conciergeBadgeImgUrl = (conciergeBadgeImgData as any)?.value
    ? `/api/storage/objects/${((conciergeBadgeImgData as any).value as string).replace(/^\/objects\//, '')}`
    : null;
  const boostCardImgUrl = (boostCardImgData as any)?.value
    ? `/api/storage/objects/${((boostCardImgData as any).value as string).replace(/^\/objects\//, '')}`
    : null;
  const [features, setFeatures] = useState<string[]>([]);
  const toggleFeature = (key: string) =>
    setFeatures(f => f.includes(key) ? f.filter(x => x !== key) : [...f, key]);
  const [paymentMethods, setPaymentMethods] = useState<string[]>([]);
  const togglePayment = (key: string) =>
    setPaymentMethods(f => f.includes(key) ? f.filter(x => x !== key) : [...f, key]);
  const [images, setImages] = useState<MediaFile[]>([]);
  const [mainImageId, setMainImageId] = useState<string | null>(null);
  const [video, setVideo] = useState<MediaFile | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [generatingDescription, setGeneratingDescription] = useState(false);

  // ── AI description generator ──────────────────────────────────────────────
  const handleGenerateDescription = async () => {
    setGeneratingDescription(true);
    try {
      const res = await fetch('/api/listings/generate-description', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          make: formData.make,
          model: formData.model,
          year: formData.year,
          mileage: formData.mileage,
          fuel: formData.fuelType,
          condition: formData.condition,
          transmission: formData.transmission,
          color: formData.color,
          features,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error((err as any).error ?? 'Erreur lors de la génération');
      }
      const { description } = await res.json() as { description: string };
      setFormData(f => ({ ...f, description }));
      toast({ title: '✨ Description générée par IA' });
    } catch (err: any) {
      toast({ title: 'Échec de la génération', description: err.message, variant: 'destructive' });
    } finally {
      setGeneratingDescription(false);
    }
  };

  // ── Price suggestion (value-estimate) ────────────────────────────────────
  const [priceSuggestion, setPriceSuggestion] = useState<{
    estimated: number; min: number; max: number; confidence: string; comparables: number;
  } | null>(null);
  const [priceSuggestionLoading, setPriceSuggestionLoading] = useState(false);

  useEffect(() => {
    const { make, model, year } = formData;
    if (!make || !model || !year) { setPriceSuggestion(null); return; }
    setPriceSuggestionLoading(true);
    const timer = setTimeout(async () => {
      try {
        const url = `/api/listings/value-estimate?make=${encodeURIComponent(make)}&model=${encodeURIComponent(model)}&year=${encodeURIComponent(year)}`;
        const res = await fetch(url);
        if (!res.ok) { setPriceSuggestion(null); return; }
        const data = await res.json();
        if (data.confidence === 'none' || data.estimated == null) {
          setPriceSuggestion(null);
        } else {
          setPriceSuggestion(data);
        }
      } catch {
        setPriceSuggestion(null);
      } finally {
        setPriceSuggestionLoading(false);
      }
    }, 600);
    return () => { clearTimeout(timer); setPriceSuggestionLoading(false); };
  }, [formData.make, formData.model, formData.year]);

  // ── Photo drag-and-drop (reorder) — @dnd-kit ─────────────────────────────
  const photoSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
  );

  // ── Photo upload draft (localStorage persistence) ────────────────────────
  const draftKey = user ? `sell_photo_draft_${user.id}` : null;
  const DRAFT_KEY = user?.id ? `sell_form_draft_${user.id}` : null;
  const [draftBannerDismissed, setDraftBannerDismissed] = useState(false);
  const [hasDraft, setHasDraft] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      const uid = (JSON.parse(localStorage.getItem('automoto_user') ?? 'null') as any)?.id;
      if (!uid) return false;
      const raw = localStorage.getItem(`sell_photo_draft_${uid}`);
      if (!raw) return false;
      const saved = JSON.parse(raw) as { paths: string[] };
      return Array.isArray(saved?.paths) && saved.paths.length > 0;
    } catch { return false; }
  });

  // ── Full form draft (auto-save) ──────────────────────────────────────────
  const [showDraftRestore, setShowDraftRestore] = useState(false);
  const [savedDraft, setSavedDraft] = useState<any>(null);
  const [manualSaveFeedback, setManualSaveFeedback] = useState(false);

  // Auto-save form data 1.5s after last change
  useEffect(() => {
    if (!DRAFT_KEY) return;
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...formData, savedAt: new Date().toISOString() }));
      } catch {}
    }, 1500);
    return () => clearTimeout(timer);
  }, [formData, DRAFT_KEY]);

  // Restore form draft on mount
  useEffect(() => {
    if (!DRAFT_KEY) return;
    try {
      const saved = localStorage.getItem(DRAFT_KEY);
      if (saved) {
        const draft = JSON.parse(saved);
        // Only show restore prompt if there's meaningful data
        if (draft.make || draft.model || draft.price || draft.description) {
          setShowDraftRestore(true);
          setSavedDraft(draft);
        }
      }
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  // Save done image objectPaths to localStorage whenever images change
  useEffect(() => {
    if (!draftKey) return;
    const donePaths = images.filter(m => m.status === 'done' && m.objectPath).map(m => m.objectPath!);
    if (donePaths.length > 0) {
      try { localStorage.setItem(draftKey, JSON.stringify({ paths: donePaths, savedAt: new Date().toISOString() })); } catch {}
    }
  }, [images, draftKey]);

  // Task #47 / #48 — Warn seller before they lose uploaded photos if they
  // navigate away mid-form.  We only block if at least one photo has been
  // successfully uploaded (i.e. it already lives on our storage backend and
  // would become an orphan), not merely selected.  Once the listing is
  // submitted successfully the guard is cleared via the `submitted` flag.
  const [submitted, setSubmitted] = useState(false);
  useEffect(() => {
    const hasDoneImages = images.some(m => m.status === 'done');
    if (!hasDoneImages || submitted) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      // Modern browsers require returnValue to be set to show the dialog.
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [images, submitted]);

  const restoreDraft = () => {
    if (!draftKey) return;
    try {
      const raw = localStorage.getItem(draftKey);
      if (!raw) return;
      const saved = JSON.parse(raw) as { paths: string[] };
      if (!Array.isArray(saved?.paths)) return;
      const restored: MediaFile[] = saved.paths.map(path => ({
        id: crypto.randomUUID(),
        file: new File([], path.split('/').pop() ?? 'image.jpg'),
        previewUrl: `/api/storage/objects${path.replace(/^\/objects/, '')}`,
        objectPath: path,
        status: 'done' as const,
        progress: 100,
      }));
      setImages(restored);
      if (restored.length > 0) setMainImageId(restored[0].id);
      setHasDraft(false);
      setDraftBannerDismissed(true);
    } catch {}
  };

  // Track whether the current images were auto-restored from a draft so we
  // can show the "Effacer le brouillon" dismiss link inside step 2.
  const [draftWasRestored, setDraftWasRestored] = useState(false);

  const clearDraft = () => {
    if (draftKey) { try { localStorage.removeItem(draftKey); } catch {} }
    if (DRAFT_KEY) { try { localStorage.removeItem(DRAFT_KEY); } catch {} }
    setHasDraft(false);
    setDraftBannerDismissed(true);
    setDraftWasRestored(false);
    setShowDraftRestore(false);
    setSavedDraft(null);
  };

  // Auto-restore saved photos on mount (once draftKey is available).
  useEffect(() => {
    if (!draftKey) return;
    try {
      const raw = localStorage.getItem(draftKey);
      if (!raw) return;
      const saved = JSON.parse(raw) as { paths: string[] };
      if (!Array.isArray(saved?.paths) || saved.paths.length === 0) return;
      const restored: MediaFile[] = saved.paths.map(path => ({
        id: crypto.randomUUID(),
        file: new File([], path.split('/').pop() ?? 'image.jpg'),
        previewUrl: `/api/storage/objects${path.replace(/^\/objects/, '')}`,
        objectPath: path,
        status: 'done' as const,
        progress: 100,
      }));
      setImages(restored);
      if (restored.length > 0) setMainImageId(restored[0].id);
      setHasDraft(false);
      setDraftBannerDismissed(true);
      setDraftWasRestored(true);
      toast({
        title: 'Brouillon restauré',
        description: 'Vos photos précédemment ajoutées ont été restaurées.',
      });
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftKey]);

  // ── Phone warning banner ─────────────────────────────────────────────────
  const [phoneBannerDismissed, setPhoneBannerDismissed] = useState(false);

  // ── Storefront tag (dealer only) ────────────────────────────────────────
  const [storefrontTag, setStorefrontTag] = useState<string>('');

  // ── Seller tags ─────────────────────────────────────────────────────────
  const [sellerTags, setSellerTags] = useState<string[]>([]);
  const [customTagInput, setCustomTagInput] = useState<string>('');

  // ── Dealer broadcast state (step 3) ─────────────────────────────────────
  const [broadcastDealers, setBroadcastDealers] = useState(false);
  const [dealerRadius,     setDealerRadius]     = useState<0 | 25 | 50 | 100>(0);

  // ── Boost state (step 4) ────────────────────────────────────────────────
  const [wantsVehicleCheck,   setWantsVehicleCheck]   = useState<boolean | null>(null);
  const [wantsManagedService, setWantsManagedService] = useState<boolean | null>(null);
  const [inspectionDate, setInspectionDate] = useState('');
  const [inspectionTime, setInspectionTime] = useState('');
  const [inspectionConfirmed, setInspectionConfirmed] = useState(false);
  const [originalInspectionDate, setOriginalInspectionDate] = useState('');
  const [originalInspectionTime, setOriginalInspectionTime] = useState('');
  const [availableSlots, setAvailableSlots] = useState<{ time: string; available: boolean }[]>([]);
  const [slotsLoading,   setSlotsLoading]   = useState(false);
  const [calendarMonth,  setCalendarMonth]  = useState<{ year: number; month: number }>(() => {
    const d = new Date(); return { year: d.getFullYear(), month: d.getMonth() };
  });
  const [boostEnabled,  setBoostEnabled]  = useState(false);
  const [boostTypes,    setBoostTypes]    = useState<Set<'sponsored_banner' | 'top_category'>>(new Set(['sponsored_banner']));
  const [boostDays,     setBoostDays]     = useState<number>(7);
  const [boostProvider, setBoostProvider] = useState('');
  const [boostPhone,    setBoostPhone]    = useState(() => (user as any)?.phone ?? '');

  // ── Auction state ─────────────────────────────────────────────────────────
  const [auctionEnabled,   setAuctionEnabled]   = useState(false);
  const [auctionStartingBid, setAuctionStartingBid] = useState('');
  const [auctionReservePrice, setAuctionReservePrice] = useState('');
  const [auctionDuration,  setAuctionDuration]  = useState(24);
  const [auctionScheduleNow, setAuctionScheduleNow] = useState(true);
  const [auctionScheduledAt, setAuctionScheduledAt] = useState('');

  const toggleBoostType = (t: 'sponsored_banner' | 'top_category') =>
    setBoostTypes(prev => {
      const next = new Set(prev);
      if (next.has(t)) { next.delete(t); } else { next.add(t); }
      return next;
    });

  const [wizardSlot, setWizardSlot] = useState(0);
  const [hideNumberPlate, setHideNumberPlate] = useState(false);
  const [photoMode, setPhotoMode] = useState<'wizard' | 'grid'>('wizard');

  // ── Book publication template ──────────────────────────────────────────────
  const { data: bookEnabledData } = useGetSiteSetting('photo_book_enabled', { query: { retry: false } as any });
  const bookTemplatesEnabled = (bookEnabledData as any)?.value !== 'false';
  const [selectedBookTemplate, setSelectedBookTemplate] = useState<BookTemplate>(() => {
    try {
      const saved = localStorage.getItem('automoto_book_template');
      if (saved) return BOOK_TEMPLATES.find(t => t.id === saved) ?? BOOK_TEMPLATES[0];
    } catch { /* SSR / private browsing */ }
    return BOOK_TEMPLATES[0];
  });
  // Resolved slot list from the chosen template (falls back to full PHOTO_SLOTS for Libre)
  const activePhotoSlots: typeof PHOTO_SLOTS = useMemo(() => {
    if (!bookTemplatesEnabled) return PHOTO_SLOTS;
    const { kinds } = selectedBookTemplate;
    if (kinds === 'all' || (Array.isArray(kinds) && kinds.length === 0)) return PHOTO_SLOTS;
    return (kinds as SlotKind[]).map(k => PHOTO_SLOTS.find(s => s.kind === k)).filter((s): s is typeof PHOTO_SLOTS[0] => !!s);
  }, [selectedBookTemplate, bookTemplatesEnabled]);

  const imageInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const wizardImageInputRef = useRef<HTMLInputElement>(null);
  const wizardCameraInputRef = useRef<HTMLInputElement>(null);
  const wizardVideoInputRef = useRef<HTMLInputElement>(null);
  const descriptionTextareaRef = useRef<HTMLTextAreaElement>(null);
  const token = localStorage.getItem('automoto_token') ?? '';

  // ── Prefill from the dealer stock ledger (?stock=<id>&stockDealer=<dealerId>) ──
  const [stockSource, setStockSource] = useState<{ dealerId: number; stockId: number } | null>(null);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sid = Number(params.get('stock'));
    const did = Number(params.get('stockDealer'));
    if (!Number.isInteger(sid) || sid <= 0 || !Number.isInteger(did) || did <= 0 || !token) return;
    (async () => {
      try {
        const res = await fetch(`/api/dealers/${did}/stock/${sid}`, { headers: { Authorization: `Bearer ${token}` } });
        if (!res.ok) return;
        const item = await res.json();
        setStockSource({ dealerId: did, stockId: sid });
        setFormData(f => ({
          ...f,
          make: item.make ?? f.make,
          model: item.model ?? f.model,
          year: item.year != null ? String(item.year) : f.year,
          color: item.color ?? f.color,
          mileage: item.mileage != null ? String(item.mileage) : f.mileage,
          condition: item.condition ?? f.condition,
          vin: item.vin ?? f.vin,
          listingType: item.purpose === 'rental' ? 'rental' : f.listingType,
          price: item.purpose !== 'rental' && item.price != null ? String(item.price) : f.price,
          dailyRate: item.purpose === 'rental' && item.dailyRate != null ? String(item.dailyRate) : f.dailyRate,
        }));
        if (item.make) setExtraMakes(prev => prev.includes(item.make) ? prev : [...prev, item.make]);
        if (item.make && item.model) setExtraModels(prev => ({ ...prev, [item.make]: [...new Set([...(prev[item.make] ?? []), item.model])] }));
        toast({ title: 'Formulaire pré-rempli depuis votre stock', description: [item.make, item.model, item.plate].filter(Boolean).join(' · ') });
      } catch { /* prefill is best-effort */ }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);
  const [feeMap, setFeeMap] = useState<FeeMap>({});

  useEffect(() => {
    fetch('/api/listing-fees')
      .then(r => r.json())
      .then((rows: { durationDays: number; priceXof: number }[]) => {
        const map: FeeMap = {};
        rows.forEach(r => { map[r.durationDays] = r.priceXof; });
        setFeeMap(map);
      })
      .catch(() => {});
  }, []);

  const uploadMedia = useCallback(async (mf: MediaFile, update: (u: Partial<MediaFile>) => void) => {
    update({ status: 'uploading', progress: 10 });
    try {
      const { uploadURL, objectPath } = await requestPresignedUrl(mf.file, token);
      update({ progress: 40 });
      await uploadToGcs(mf.file, uploadURL);
      update({ status: 'done', objectPath, progress: 100 });
    } catch (err: any) {
      update({ status: 'error', error: err.message ?? 'Erreur upload' });
    }
  }, [token]);

  const handleImagePick = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (!picked.length) return;
    const oversized = picked.filter(f => f.size > MAX_PHOTO_MB * 1024 * 1024);
    if (oversized.length) toast({ title: 'Photo trop lourde', description: `Maximum ${MAX_PHOTO_MB} Mo par photo. ${oversized.length} photo(s) ignorée(s).`, variant: 'destructive' });
    const valid = picked.filter(f => f.size <= MAX_PHOTO_MB * 1024 * 1024);
    const toAdd = valid.slice(0, MAX_IMAGES - images.length);
    const newFiles: MediaFile[] = toAdd.map(f => ({
      id: crypto.randomUUID(), file: f,
      previewUrl: URL.createObjectURL(f), objectPath: null,
      status: 'pending', progress: 0,
    }));
    setImages(prev => {
      const next = [...prev, ...newFiles];
      if (!mainImageId && next.length > 0) setMainImageId(next[0].id);
      return next;
    });
    for (const mf of newFiles) {
      uploadMedia(mf, u => setImages(prev => prev.map(x => x.id === mf.id ? { ...x, ...u } : x)));
    }
  }, [images.length, uploadMedia, mainImageId]);

  // ── Photo reorder handler (@dnd-kit) ────────────────────────────────────
  const handlePhotoDragEnd = useCallback((event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setImages(prev => {
      const oldIndex = prev.findIndex(img => img.id === active.id);
      const newIndex = prev.findIndex(img => img.id === over.id);
      if (oldIndex < 0 || newIndex < 0) return prev;
      return arrayMove(prev, oldIndex, newIndex);
    });
  }, []);

  const handleVideoPick = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_VIDEO_MB * 1024 * 1024) {
      toast({ title: 'Vidéo trop lourde', description: `Maximum ${MAX_VIDEO_MB} Mo`, variant: 'destructive' });
      return;
    }
    const mf: MediaFile = { id: crypto.randomUUID(), file, previewUrl: URL.createObjectURL(file), objectPath: null, status: 'pending', progress: 0 };
    setVideo(mf);
    uploadMedia(mf, u => setVideo(prev => prev ? { ...prev, ...u } : null));
  }, [uploadMedia, toast]);

  const removeImage = (id: string) => {
    setImages(prev => {
      const r = prev.find(x => x.id === id);
      if (r) URL.revokeObjectURL(r.previewUrl);
      const next = prev.filter(x => x.id !== id);
      if (id === mainImageId) setMainImageId(next[0]?.id ?? null);
      return next;
    });
  };

  const removeVideo = () => { if (video) URL.revokeObjectURL(video.previewUrl); setVideo(null); };

  const handleWizardImagePick = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (!picked.length) return;
    const oversized = picked.filter(f => f.size > MAX_PHOTO_MB * 1024 * 1024);
    if (oversized.length) toast({ title: 'Photo trop lourde', description: `Maximum ${MAX_PHOTO_MB} Mo par photo. ${oversized.length} photo(s) ignorée(s).`, variant: 'destructive' });
    const valid = picked.filter(f => f.size <= MAX_PHOTO_MB * 1024 * 1024);
    const toAdd = valid.slice(0, MAX_IMAGES - images.length);
    if (!toAdd.length) return;
    const newFiles: MediaFile[] = toAdd.map(f => ({
      id: crypto.randomUUID(), file: f,
      previewUrl: URL.createObjectURL(f), objectPath: null,
      status: 'pending' as const, progress: 0,
    }));
    setImages(prev => {
      const next = [...prev, ...newFiles];
      if (!mainImageId && next.length > 0) setMainImageId(next[0].id);
      return next;
    });
    for (const mf of newFiles) {
      uploadMedia(mf, u => setImages(prev => prev.map(x => x.id === mf.id ? { ...x, ...u } : x)));
    }
  }, [images.length, uploadMedia, mainImageId]);

  const handleWizardVideoPick = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_VIDEO_MB * 1024 * 1024) {
      toast({ title: 'Vidéo trop lourde', description: `Maximum ${MAX_VIDEO_MB} Mo`, variant: 'destructive' });
      return;
    }
    const mf: MediaFile = { id: crypto.randomUUID(), file, previewUrl: URL.createObjectURL(file), objectPath: null, status: 'pending', progress: 0 };
    setVideo(mf);
    uploadMedia(mf, u => setVideo(prev => prev ? { ...prev, ...u } : null));
    setPhotoMode('grid');
  }, [uploadMedia, toast]);

  const reset = () => {
    setFormData({ make: '', model: '', year: new Date().getFullYear().toString(), price: '', minPrice: '', originalPrice: '', mileage: '', location: '', vehicleType: 'car', condition: 'used', fuelType: 'essence', engineSize: '', engineVariant: '', color: '', transmission: '', doors: '', bodyType: '', description: '', durationDays: 0, warrantyText: '', hasWarranty: false, firstOwner: false, isNegotiable: false, isUrgent: false, videoUrl: '', vin: '', listingType: 'sale', dailyRate: '' });
    setFeatures([]);
    setPaymentMethods([]);
    setStorefrontTag('');
    setSellerTags([]);
    setCustomTagInput('');
    setImages([]); setVideo(null); setMainImageId(null);
    setStep(1);
  };

  const handleClose = () => { reset(); setLocation('/sell'); };

  const allUploading = [...images, ...(video ? [video] : [])].some(m => m.status === 'uploading' || m.status === 'pending');

  const handleVinDecoded = (data: VinDecodedData) => {
    const rawMake  = (data.make  ?? '').trim();
    const rawModel = (data.model ?? '').trim();

    // Match against static list (case-insensitive), otherwise keep decoded value
    const resolvedMake  = MAKES.find(m => m.toLowerCase() === rawMake.toLowerCase()) ?? rawMake;
    const staticModels  = resolvedMake ? modelsForMake(resolvedMake) : [];
    const resolvedModel = staticModels.find(m => m.toLowerCase() === rawModel.toLowerCase()) ?? rawModel;

    // Inject into local extras if not in static DB
    if (resolvedMake && !MAKES.includes(resolvedMake)) {
      setExtraMakes(prev => prev.includes(resolvedMake) ? prev : [...prev, resolvedMake]);
    }
    if (resolvedMake && resolvedModel && !staticModels.includes(resolvedModel)) {
      setExtraModels(prev => {
        const cur = prev[resolvedMake] ?? [];
        return cur.includes(resolvedModel) ? prev : { ...prev, [resolvedMake]: [...cur, resolvedModel] };
      });
    }

    // Engine matching: API gives "2.0", options look like "2.0 D-4D"
    const engineOptions = enginesForModel(resolvedMake, resolvedModel);
    const matchedEngine = data.engineSize
      ? (engineOptions.find(e => e.startsWith(data.engineSize!)) ?? '')
      : '';

    setFormData(f => ({
      ...f,
      ...(resolvedMake  ? { make: resolvedMake }  : {}),
      ...(resolvedModel ? { model: resolvedModel } : {}),
      ...(data.year     ? { year: data.year }     : {}),
      vehicleType: data.isEv ? 'ev' : data.vehicleType,
      ...(data.fuelType && !data.isEv ? { fuelType: data.fuelType } : {}),
      ...(matchedEngine ? { engineSize: matchedEngine } : {}),
      ...(data.vin ? { vin: data.vin.toUpperCase() } : {}),
    }));
    setVinDuplicate(false);
    // Check for VIN duplicate after decoding
    if (data.vin && data.vin.length >= 17) {
      fetch(`/api/listings/check-vin?vin=${encodeURIComponent(data.vin)}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      })
        .then(r => r.json())
        .then((result: { exists: boolean }) => { if (result.exists) setVinDuplicate(true); })
        .catch(() => {});
    }
    const filled = [resolvedMake, resolvedModel, data.year].filter(Boolean).join(' ');
    toast({ title: 'Formulaire pré-rempli ✓', description: filled || 'VIN décodé avec succès' });
  };

  const validateStep1 = () => {
    if (!formData.make) { toast({ title: 'Marque requise', description: 'Veuillez sélectionner une marque', variant: 'destructive' }); return false; }
    if (!formData.model) { toast({ title: 'Modèle requis', description: 'Veuillez saisir un modèle', variant: 'destructive' }); return false; }
    if (!formData.year) { toast({ title: 'Année requise', variant: 'destructive' }); return false; }
    if (!formData.location) { toast({ title: 'Localisation requise', variant: 'destructive' }); return false; }
    return true;
  };

  const validateStep3 = () => {
    const needsSalePrice = formData.listingType === 'sale' || formData.listingType === 'both';
    const needsDailyRate = formData.listingType === 'rental' || formData.listingType === 'both';
    if (needsSalePrice) {
      if (!formData.price) { toast({ title: 'Prix requis', description: 'Veuillez saisir un prix de vente', variant: 'destructive' }); return false; }
      const priceNum = parseInt(formData.price, 10);
      if (isNaN(priceNum) || priceNum <= 0) { toast({ title: 'Prix invalide', description: 'Le prix doit être un nombre positif', variant: 'destructive' }); return false; }
    }
    if (needsDailyRate) {
      if (!formData.dailyRate) { toast({ title: 'Prix par jour requis', description: 'Veuillez saisir un prix de location par jour', variant: 'destructive' }); return false; }
      const rateNum = parseInt(formData.dailyRate, 10);
      if (isNaN(rateNum) || rateNum <= 0) { toast({ title: 'Prix par jour invalide', description: 'Le prix par jour doit être un nombre positif', variant: 'destructive' }); return false; }
    }
    return true;
  };

  const validateStep4 = () => {
    if (!identityVerified) {
      toast({ title: 'Vérification requise', description: 'Veuillez vérifier votre identité avant de continuer.', variant: 'destructive' });
      return false;
    }
    return true;
  };

  const handleNext = async () => {
    if (!import.meta.env.DEV) {
      if (step === 1 && !validateStep1()) return;
      // Soft duplicate warning: check if seller already has a listing with same make/model/year
      if (step === 1 && formData.make && formData.model && formData.year) {
        try {
          const existing = await customFetch<any>('/api/listings/my');
          const dupes = (existing?.items ?? []).filter((l: any) =>
            l.make === formData.make &&
            l.model?.toLowerCase() === formData.model.toLowerCase() &&
            String(l.year) === String(formData.year) &&
            l.status !== 'sold'
          );
          if (dupes.length > 0) {
            toast({
              title: 'Annonce similaire existante',
              description: `Vous avez déjà une annonce pour ce véhicule (${formData.make} ${formData.model} ${formData.year}). Vérifiez vos annonces avant de continuer.`,
              variant: 'destructive',
            });
            // Non-blocking: let them continue anyway after the warning
          }
        } catch { /* non-fatal */ }
      }
      if (step === 2 && images.length === 0) {
        toast({ title: 'Photo requise', description: 'Ajoutez au moins une photo de votre véhicule pour continuer.', variant: 'destructive' });
        return;
      }
      if (step === 3 && !validateStep3()) return;
      if (step === 4 && !validateStep4()) return;
      if (step === 5 && wantsManagedService === true && !(inspectionConfirmed && inspectionDate && inspectionTime)) {
        toast({ title: 'Créneau requis', description: "Veuillez choisir et confirmer un créneau d'inspection pour continuer.", variant: 'destructive' });
        return;
      }
    }
    setStep(s => Math.min(s + 1, TOTAL_STEPS));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const [verificationRole, setVerificationRole] = useState<'owner' | 'representative' | null>(null);
  const handleBack = () => {
    if (step === 4 && verificationRole !== null) {
      setVerificationRole(null);
      return;
    }
    setStep(s => Math.max(s - 1, 1));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async () => {
    if (!isAuthenticated) { setLocation('/login'); return; }
    if ((user as any)?.isBanned) { toast({ title: 'Compte suspendu', description: 'Votre compte est suspendu. Contactez le support pour plus d\'informations.', variant: 'destructive' }); return; }
    if (!user?.phone) { toast({ title: 'Numéro requis', description: 'Ajoutez un numéro de téléphone dans votre profil avant de publier une annonce.', variant: 'destructive' }); setLocation('/account?tab=parametres'); return; }
    if (vinDuplicate) { toast({ title: 'VIN en doublon', description: 'Ce numéro de châssis est déjà enregistré dans une annonce active.', variant: 'destructive' }); return; }
    if (allUploading) { toast({ title: 'Upload en cours', description: 'Veuillez attendre la fin des uploads', variant: 'destructive' }); return; }
    // Listing fee is always collected unless concierge waives it; inspection adds to the total
    const needsPayment = !wantsManagedService || Boolean(wantsVehicleCheck);
    if (!formData.durationDays) { toast({ title: 'Durée requise', description: 'Choisissez une durée de publication.', variant: 'destructive' }); return; }
    if (needsPayment && !boostProvider) { toast({ title: 'Opérateur requis', description: 'Choisissez votre opérateur mobile money.', variant: 'destructive' }); return; }
    if (needsPayment && !boostPhone.trim()) { toast({ title: 'Numéro requis', description: 'Entrez votre numéro mobile money.', variant: 'destructive' }); return; }

    setSubmitting(true);
    try {
      const listing = await new Promise<any>((resolve, reject) => {
        createListing.mutate({
          data: {
            title: `${formData.make} ${formData.model} ${formData.year}`.trim(), make: formData.make, model: formData.model,
            year: parseInt(formData.year),
            price: formData.listingType !== 'rental' ? parseInt(formData.price) : parseInt(formData.dailyRate),
            minPrice: formData.minPrice ? parseInt(formData.minPrice) : undefined,
            mileage: formData.mileage ? parseInt(formData.mileage) : undefined,
            location: formData.location, vehicleType: formData.vehicleType as any,
            condition: formData.condition as any,
            fuelType: formData.vehicleType !== 'ev' ? formData.fuelType as any : undefined,
            engineSize: formData.vehicleType !== 'ev' ? (formData.engineSize || undefined) : undefined,
            engineVariant: formData.engineVariant || undefined,
            color: formData.color || undefined,
            transmission: formData.vehicleType !== 'ev' ? (formData.transmission || undefined) : undefined,
            doors: (formData.vehicleType === 'car' || formData.vehicleType === 'van') && formData.doors ? parseInt(formData.doors) : undefined,
            bodyType: (formData.vehicleType === 'car' || formData.vehicleType === 'van') ? (formData.bodyType || undefined) : undefined,
            originalPrice: formData.originalPrice ? parseInt(formData.originalPrice) : undefined,
            description: formData.description,
            durationDays: formData.durationDays as any,
            features,
            paymentMethods,
            ...(broadcastDealers ? { dealerRadiusKm: dealerRadius } : {}),
            ...(wantsManagedService === true ? { wantsManagedService: true } : {}),
            ...(myDealerProfile && storefrontTag ? { storefrontTag } : {}),
            ...(formData.hasWarranty ? { hasWarranty: true } : {}),
            ...(formData.warrantyText.trim() ? { warrantyText: formData.warrantyText.trim() } : {}),
            ...(formData.firstOwner ? { firstOwner: true } : {}),
            isNegotiable: formData.isNegotiable,
            isUrgent: formData.isUrgent,
            ...(sellerTags.length > 0 ? { sellerTags } : {}),
            ...(formData.videoUrl && formData.videoUrl.startsWith('http') ? { videoUrl: formData.videoUrl } : {}),
            ...(formData.vin ? { vin: formData.vin } : {}),
            listingType: formData.listingType,
            ...(formData.dailyRate ? { dailyRate: parseInt(formData.dailyRate) } : {}),
          } as any
        }, { onSuccess: resolve, onError: reject });
      });

      // Marry the new listing up to its stock-ledger row (best-effort)
      if (stockSource) {
        try {
          await fetch(`/api/dealers/${stockSource.dealerId}/stock/${stockSource.stockId}/link`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({ listingId: listing.id }),
          });
        } catch { /* the stock row can be linked manually later */ }
      }

      const orderedImages = mainImageId
        ? [...images.filter(m => m.id === mainImageId), ...images.filter(m => m.id !== mainImageId)]
        : images;
      for (const img of orderedImages.filter(m => m.status === 'done' && m.objectPath)) {
        await fetch(`/api/listings/${listing.id}/images`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ imageUrl: `/api/storage${img.objectPath}` }),
        });
      }

      if (video?.status === 'done' && video.objectPath) {
        await fetch(`/api/listings/${listing.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ videoUrl: `/api/storage${video.objectPath}` }),
        });
      }

      // Create auction if enabled
      if (auctionEnabled && auctionStartingBid) {
        const startsAt = auctionScheduleNow ? new Date() : new Date(auctionScheduledAt);
        const endsAt = new Date(startsAt.getTime() + auctionDuration * 60 * 60 * 1000);
        await fetch('/api/auctions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            listingId: listing.id,
            startingBid: parseInt(auctionStartingBid),
            reservePrice: auctionReservePrice ? parseInt(auctionReservePrice) : undefined,
            startsAt,
            endsAt,
          }),
          credentials: 'include',
        });
      }

      const onPaymentSuccess = (result: any) => {
        const redirectUrl: string = result.redirectUrl ?? '';
        if (redirectUrl.includes('/dev-complete/')) {
          const safeUrl = redirectUrl.replace(/^http:\/\//, 'https://');
          fetch(safeUrl, { headers: { Authorization: `Bearer ${token}` } })
            .catch(() => {})
            .finally(() => { window.location.href = `${window.location.origin}/account?boost_pending=1`; });
        } else {
          window.location.href = redirectUrl;
        }
      };
      const onPaymentError = (err: any) => {
        const msg = err?.response?.data?.error ?? "Erreur lors de l'initialisation du paiement.";
        toast({ title: 'Erreur paiement', description: msg, variant: 'destructive' });
        setSubmitting(false);
      };

      // Draft successfully submitted — clear local photo draft and lift the
      // beforeunload guard so the browser doesn't prompt the seller as they
      // are redirected to the payment page.
      setSubmitted(true);
      clearDraft();

      if (wantsManagedService) {
        if (wantsVehicleCheck) {
          // Concierge: listing is free, pay inspection fee only
          initiateMobileMoney(
            { data: { listingId: listing.id, provider: boostProvider as any, phone: boostPhone.trim(), amount: inspectionFee, returnUrl: `${window.location.origin}/account?listing_pending=1`, featureType: 'inspection_fee' as any } as any },
            { onSuccess: onPaymentSuccess, onError: onPaymentError },
          );
        } else {
          // Concierge with no inspection — truly free
          toast({ title: '🎉 Annonce soumise !', description: auctionEnabled ? "Votre enchère a été créée. Notre équipe vérifiera l'annonce avant publication." : "Notre équipe la vérifie et vous notifiera dès qu'elle sera publiée.", duration: 6000 });
          handleClose();
          setLocation(`/listings/${listing.id}`);
        }
      } else if (boostEnabled) {
        // Listing fee + boost + optional inspection
        const featureType: 'sponsored_banner' | 'top_category' | 'both_boosts' =
          boostTypes.has('sponsored_banner') && boostTypes.has('top_category') ? 'both_boosts'
          : boostTypes.has('top_category') ? 'top_category'
          : 'sponsored_banner';
        const boostTotal    = Array.from(boostTypes).reduce((s, t) => s + (BOOST_PRICES[t]?.[boostDays as 7|15|30] ?? 0), 0);
        const combinedTotal = boostTotal + (feeMap[formData.durationDays] ?? 0) + (wantsVehicleCheck ? inspectionFee : 0);
        initiateMobileMoney(
          { data: { listingId: listing.id, provider: boostProvider as any, phone: boostPhone.trim(), amount: combinedTotal, returnUrl: `${window.location.origin}/account?boost_pending=1`, featureType: featureType as any, durationDays: boostDays as any, ...(wantsVehicleCheck ? { includeInspectionFee: true } : {}) } as any },
          { onSuccess: onPaymentSuccess, onError: onPaymentError },
        );
      } else {
        // No boost — listing fee always due (+ inspection if selected)
        // Omitting featureType → backend defaults to listing_fee
        const listingFee    = feeMap[formData.durationDays] ?? 0;
        const combinedTotal = listingFee + (wantsVehicleCheck ? inspectionFee : 0);
        initiateMobileMoney(
          { data: { listingId: listing.id, provider: boostProvider as any, phone: boostPhone.trim(), amount: combinedTotal, returnUrl: `${window.location.origin}/account?listing_pending=1`, ...(wantsVehicleCheck ? { includeInspectionFee: true } : {}) } as any },
          { onSuccess: onPaymentSuccess, onError: onPaymentError },
        );
      }
    } catch {
      toast({ title: 'Erreur', description: "Impossible de créer l'annonce", variant: 'destructive' });
      setSubmitting(false);
    }
  };

  const engines = enginesForModel(formData.make, formData.model);
  const fee = feeMap[formData.durationDays];
  const expiry = new Date(Date.now() + formData.durationDays * 86400000).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

  // ── Live preview listing object ──────────────────────────────────────────
  const previewListing = {
    id: 0,
    title: (formData.make && formData.model)
      ? `${formData.make} ${formData.model}${formData.year ? ' ' + formData.year : ''}`
      : 'Titre de votre annonce',
    price: formData.price ? Number(formData.price.replace(/\s/g, '')) : null,
    make: formData.make || '',
    model: formData.model || '',
    year: formData.year ? Number(formData.year) : null,
    mileage: formData.mileage ? Number(formData.mileage) : null,
    location: formData.location || '',
    fuelType: formData.fuelType || null,
    vehicleType: formData.vehicleType || 'car',
    condition: formData.condition || 'used',
    images: images.filter(p => p.objectPath).map(p => `/api/storage/objects${p.objectPath!.replace(/^\/objects/, '')}`),
    engineSize: formData.engineSize || null,
    engineVariant: formData.engineVariant || null,
    transmission: formData.transmission || null,
  };

  // ── Identity verification gate ──────────────────────────────────────────
  if (!user?.identityVerifiedAt) {
    return (
      <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center px-4">
        <div className="w-full max-w-lg bg-white rounded-2xl shadow-sm border border-border p-10 text-center space-y-5">
          <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mx-auto">
            <svg className="w-8 h-8 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.501 20.118a7.5 7.5 0 0 1 14.998 0A17.933 17.933 0 0 1 12 21.75c-2.676 0-5.216-.584-7.499-1.632Z" />
            </svg>
          </div>
          <div>
            <h2 className="text-xl font-bold text-gray-900">Vérification d'identité requise</h2>
            <p className="text-sm text-muted-foreground mt-2 leading-relaxed">
              Pour publier une annonce, vous devez d'abord vérifier votre identité. Cela garantit la sécurité des transactions pour tous les utilisateurs.
            </p>
          </div>
          <div className="bg-gray-50 rounded-xl p-4 text-left space-y-2">
            <p className="text-xs font-semibold text-gray-700 uppercase tracking-wide">Ce qu'il vous faut</p>
            {['Un selfie en temps réel', 'Votre carte nationale d\'identité'].map(item => (
              <div key={item} className="flex items-center gap-2 text-sm text-gray-600">
                <svg className="w-4 h-4 text-primary flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                </svg>
                {item}
              </div>
            ))}
          </div>
          <div className="space-y-3 pt-1">
            <button
              onClick={() => setLocation('/account?tab=parametres')}
              className="w-full py-3 rounded-xl bg-accent text-accent-foreground font-semibold text-sm hover:bg-accent/90 transition-colors"
            >
              Vérifier mon identité
            </button>
            <button
              onClick={handleClose}
              className="w-full py-2.5 rounded-xl border border-border text-sm text-muted-foreground hover:bg-gray-50 transition-colors"
            >
              Retour
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">

      {/* Dark top bar */}
      <div className="bg-[#040e24] text-white">
        <div className="max-w-[1320px] mx-auto px-6 py-5 flex items-center justify-between">
          <div>
            <h1 className="text-lg font-bold">Déposer une annonce</h1>
            <p className="text-white/60 text-xs mt-0.5">Étape {step} sur {TOTAL_STEPS}</p>
          </div>
          <button type="button" onClick={handleClose} className="text-white/50 hover:text-white transition-colors text-sm">
            Annuler
          </button>
        </div>
      </div>

      {/* Step indicator */}
      <div className="bg-white border-b border-gray-200 sticky top-0 z-10">
        <div className="max-w-[1320px] mx-auto px-6 py-5">
          <StepIndicator current={step} />
        </div>
      </div>

      {/* Content */}
      <div className="max-w-[1320px] mx-auto px-6 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-5">

        {/* ── Full form draft restore banner ───────────────────────────────── */}
        {showDraftRestore && savedDraft && (
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 flex items-center justify-between gap-3">
            <span className="text-sm text-blue-800">
              📝 Brouillon du{' '}
              {savedDraft?.savedAt
                ? new Date(savedDraft.savedAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })
                : 'session précédente'}{' '}
              trouvé
            </span>
            <div className="flex gap-2 shrink-0">
              <Button size="sm" onClick={() => {
                const { savedAt, ...rest } = savedDraft;
                setFormData(f => ({ ...f, ...rest }));
                setShowDraftRestore(false);
              }}>Restaurer</Button>
              <Button size="sm" variant="ghost" onClick={() => {
                if (DRAFT_KEY) { try { localStorage.removeItem(DRAFT_KEY); } catch {} }
                setShowDraftRestore(false);
                setSavedDraft(null);
              }}>Ignorer</Button>
            </div>
          </div>
        )}

        {/* ── Photo draft restore banner ────────────────────────────────────── */}
        {hasDraft && !draftBannerDismissed && (
          <div className="flex items-start gap-3 bg-blue-50 border border-blue-200 rounded-xl px-4 py-3 text-sm text-blue-800">
            <div className="w-4 h-4 mt-0.5 shrink-0 text-blue-500">📸</div>
            <div className="flex-1 min-w-0">
              <span className="font-semibold">Photos sauvegardées détectées.</span>{' '}
              Vous avez des photos déjà uploadées lors d'une session précédente.{' '}
              <button type="button" onClick={restoreDraft}
                className="underline font-medium hover:text-blue-900 transition-colors">
                Restaurer mes photos
              </button>
            </div>
            <button type="button" onClick={clearDraft}
              aria-label="Ignorer"
              className="shrink-0 text-blue-400 hover:text-blue-700 transition-colors">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* ── No-phone warning banner ───────────────────────────────────────── */}
        {user && !user.phone && !phoneBannerDismissed && (
          <div className="flex items-start gap-3 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-sm text-amber-800">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-amber-500" />
            <div className="flex-1 min-w-0">
              <span className="font-semibold">Numéro de téléphone manquant.</span>{' '}
              Les acheteurs ne pourront pas vous appeler directement.{' '}
              <button type="button" onClick={() => setLocation('/account?tab=parametres')}
                className="underline font-medium hover:text-amber-900 transition-colors">
                Ajouter mon numéro
              </button>
            </div>
            <button type="button" onClick={() => setPhoneBannerDismissed(true)}
              aria-label="Fermer"
              className="shrink-0 text-amber-400 hover:text-amber-700 transition-colors">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* ══ STEP 1 — VÉHICULE ════════════════════════════════════════ */}
        {step === 1 && (
          <>
            {/* VIN entry — camera scanner on mobile, manual input on desktop */}
            {isMobile ? (
              <button
                type="button"
                onClick={() => setVinScanOpen(true)}
                className="w-full flex items-center gap-4 bg-accent text-accent-foreground rounded-2xl px-5 py-4 hover:bg-accent/90 active:scale-[0.99] transition-all shadow-sm"
              >
                <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center flex-shrink-0">
                  <ScanLine className="w-5 h-5" />
                </div>
                <div className="text-left flex-1">
                  <p className="font-semibold text-sm">Scanner le VIN</p>
                  <p className="text-xs opacity-80 mt-0.5">Pointez vers le code-barres — marque, modèle, année et motorisation remplis automatiquement</p>
                </div>
                <ChevronRight className="w-4 h-4 opacity-60 flex-shrink-0" />
              </button>
            ) : (
              <div className="bg-gray-200 text-gray-900 rounded-2xl px-5 py-4 shadow-sm space-y-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-gray-200 flex items-center justify-center flex-shrink-0">
                    <ScanLine className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="font-semibold text-sm">Saisir le numéro VIN</p>
                    <p className="text-xs opacity-80 mt-0.5">Marque, modèle, année et motorisation remplis automatiquement</p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <Input
                    value={vinInput}
                    onChange={e => { setVinInput(e.target.value.toUpperCase()); setVinError(null); setVinDuplicate(false); }}
                    onBlur={async () => {
                      const val = vinInput.trim();
                      if (val.length < 17) return;
                      try {
                        const r = await fetch(`/api/listings/check-vin?vin=${encodeURIComponent(val)}`, {
                          headers: token ? { Authorization: `Bearer ${token}` } : {},
                        });
                        if (!r.ok) return;
                        const d = await r.json();
                        setVinDuplicate(d.exists === true);
                      } catch { /* non-fatal */ }
                    }}
                    placeholder="ex. VF1RFD00H38765432"
                    maxLength={17}
                    className="flex-1 bg-white text-gray-900 placeholder:text-gray-400 border-gray-300 font-mono text-sm h-10"
                  />
                  <Button
                    type="button"
                    disabled={vinInput.length < 11 || vinDecoding}
                    onClick={async () => {
                      setVinDecoding(true);
                      setVinError(null);
                      try {
                        const res = await fetch(`/api/vin/${vinInput.trim()}`);
                        const data = await res.json();
                        if (!res.ok) throw new Error(data.error ?? 'VIN introuvable');
                        handleVinDecoded(data);
                        setVinInput('');
                      } catch (e: any) {
                        setVinError(e.message);
                      } finally {
                        setVinDecoding(false);
                      }
                    }}
                    className="bg-gray-800 text-white hover:bg-gray-700 h-10 px-4 font-semibold text-sm"
                  >
                    {vinDecoding ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Décoder'}
                  </Button>
                </div>
                {vinError && (
                  <p className="text-xs text-red-600 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />{vinError}
                  </p>
                )}
                {vinDuplicate && (
                  <div className="text-amber-600 text-sm flex items-center gap-1">
                    <AlertTriangle className="w-4 h-4" /> Ce numéro de châssis est déjà utilisé pour une annonce active.
                  </div>
                )}
              </div>
            )}

            <SectionCard title="Informations générales" subtitle="Marque, modèle, type, état et localisation">
              <div className="grid grid-cols-2 gap-4">
                <Field label="Type" required>
                  <Select value={formData.vehicleType} onValueChange={v => setFormData(f => ({ ...f, vehicleType: v }))}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="car">Voiture</SelectItem>
                      <SelectItem value="motorbike">Moto</SelectItem>
                      <SelectItem value="van">Camion / Van</SelectItem>
                      <SelectItem value="ev">Électrique</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="État" required>
                  <Select value={formData.condition} onValueChange={v => setFormData(f => ({ ...f, condition: v }))}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="used">Occasion</SelectItem>
                      <SelectItem value="new">Neuf</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
                <div className="col-span-2 flex flex-wrap gap-3 pt-1">
                  {([
                    { key: 'firstOwner', label: 'Première main' },
                    { key: 'hasWarranty', label: 'Sous garantie' },
                  ] as const).map(({ key, label }) => {
                    const active = formData[key] as boolean;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setFormData(f => ({ ...f, [key]: !f[key] }))}
                        className={`flex items-center gap-2 px-4 py-2 rounded-full border text-sm font-medium transition-all ${active ? 'bg-gray-900 text-white border-gray-900' : 'border-border text-muted-foreground hover:border-gray-400 hover:text-foreground'}`}
                      >
                        <span className={`w-4 h-4 rounded-sm border flex items-center justify-center flex-shrink-0 ${active ? 'bg-accent border-accent' : 'border-border'}`}>
                          {active && <svg viewBox="0 0 10 8" className="w-2.5 h-2.5 text-accent-foreground fill-current"><path d="M1 4l2.5 2.5L9 1" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round"/></svg>}
                        </span>
                        {label}
                      </button>
                    );
                  })}
                </div>
                {formData.hasWarranty && (
                  <div className="col-span-2">
                    <label className="text-sm font-medium">Garantie & conditions de vente <span className="text-muted-foreground font-normal">(facultatif)</span></label>
                    <textarea
                      value={formData.warrantyText}
                      onChange={e => setFormData(f => ({ ...f, warrantyText: e.target.value }))}
                      rows={2}
                      maxLength={2000}
                      placeholder="Ex : garantie moteur 3 mois, vendu avec contrôle technique…"
                      className="mt-1 w-full border border-border rounded-lg px-3 py-2 text-sm bg-background resize-y"
                    />
                    <p className="text-xs text-muted-foreground mt-1">Pré-remplira automatiquement les documents de vente (facture, décharge) au moment de la vente.</p>
                  </div>
                )}
                {formData.vehicleType !== 'ev' && (
                  <Field label="Carburant" required>
                    <Select value={formData.fuelType} onValueChange={v => setFormData(f => ({ ...f, fuelType: v }))}>
                      <SelectTrigger><SelectValue placeholder="Sélectionner" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="essence">Essence</SelectItem>
                        <SelectItem value="diesel">Diesel</SelectItem>
                        <SelectItem value="hybride">Hybride</SelectItem>
                        <SelectItem value="gpl">GPL</SelectItem>
                        <SelectItem value="autre">Autre</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                )}
                <div className={formData.vehicleType === 'ev' ? 'col-span-2' : ''}>
                  <Field label="Couleur">
                    <Select value={formData.color} onValueChange={v => setFormData(f => ({ ...f, color: v }))}>
                      <SelectTrigger><SelectValue placeholder="Sélectionner" /></SelectTrigger>
                      <SelectContent>
                        {VEHICLE_COLORS.map(c => (
                          <SelectItem key={c.value} value={c.value}>
                            <span className="flex items-center gap-2">
                              <span
                                className="w-3.5 h-3.5 rounded-full flex-shrink-0 border border-gray-300"
                                style={{ backgroundColor: c.hex }}
                              />
                              {c.label}
                            </span>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                </div>
                <div className="col-span-2 space-y-1.5">
                  <label className="text-sm font-medium text-foreground">Localisation<span className="text-destructive ml-0.5">*</span></label>
                  <LocationPicker required value={formData.location} onChange={loc => setFormData(f => ({ ...f, location: loc }))} />
                </div>
              </div>

              <hr className="border-gray-100 -mx-5" />
              <div className="grid grid-cols-2 gap-4">
                <Field label="Marque" required>
                  <Select value={formData.make} onValueChange={v => setFormData(f => ({ ...f, make: v, model: '', engineSize: '' }))}>
                    <SelectTrigger><SelectValue placeholder="Sélectionner" /></SelectTrigger>
                    <SelectContent className="max-h-60">
                      {MAKES.map(make => <SelectItem key={make} value={make}>{make}</SelectItem>)}
                      {extraMakes.map(make => <SelectItem key={`x-${make}`} value={make}>{make}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Modèle" required>
                  {formData.make && (modelsForMake(formData.make).length > 0 || (extraModels[formData.make]?.length ?? 0) > 0) ? (
                    <Select value={formData.model} onValueChange={v => setFormData(f => ({ ...f, model: v, engineSize: '' }))}>
                      <SelectTrigger><SelectValue placeholder="Sélectionner" /></SelectTrigger>
                      <SelectContent className="max-h-60">
                        {modelsForMake(formData.make).map(model => <SelectItem key={model} value={model}>{model}</SelectItem>)}
                        {(extraModels[formData.make] ?? []).map(model => <SelectItem key={`x-${model}`} value={model}>{model}</SelectItem>)}
                        <SelectItem value="Autre">Autre</SelectItem>
                      </SelectContent>
                    </Select>
                  ) : (
                    <Input
                      autoCapitalize="words"
                      value={formData.model}
                      onChange={e => setFormData(f => ({ ...f, model: e.target.value, engineSize: '' }))}
                      placeholder={formData.make ? 'Saisir le modèle' : "Choisir la marque d'abord"}
                      disabled={!formData.make}
                    />
                  )}
                </Field>
                {engines.length > 0 && (
                  <Field label="Motorisation">
                    <Select value={formData.engineSize} onValueChange={v => setFormData(f => ({ ...f, engineSize: v }))}>
                      <SelectTrigger><SelectValue placeholder="Sélectionner" /></SelectTrigger>
                      <SelectContent>
                        {engines.map(e => <SelectItem key={e} value={e}>{e}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </Field>
                )}
                <Field label="Variante moteur (optionnel)">
                  <Input value={formData.engineVariant} onChange={e => setFormData(f => ({ ...f, engineVariant: e.target.value }))} placeholder="ex: 2.0 TDI, 1.6 VTi, V6 Turbo..." />
                </Field>
                <Field label="Année" required>
                  <Input type="number" min="1900" max={new Date().getFullYear() + 1} value={formData.year} onChange={e => setFormData(f => ({ ...f, year: e.target.value }))} />
                </Field>
                <Field label="Kilométrage">
                  <Input type="number" min="0" value={formData.mileage} onChange={e => setFormData(f => ({ ...f, mileage: e.target.value }))} placeholder="Ex: 45 000" />
                </Field>
                {formData.vehicleType !== 'motorbike' && (
                  <Field label="Boîte de vitesses">
                    <Select value={formData.transmission} onValueChange={v => setFormData(f => ({ ...f, transmission: v }))}>
                      <SelectTrigger><SelectValue placeholder="Sélectionner" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="manual">Manuelle</SelectItem>
                        <SelectItem value="automatic">Automatique</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                )}
                {(formData.vehicleType === 'car' || formData.vehicleType === 'van') && (
                  <Field label="Nombre de portes">
                    <Select value={formData.doors} onValueChange={v => setFormData(f => ({ ...f, doors: v }))}>
                      <SelectTrigger><SelectValue placeholder="Sélectionner" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="2">2 portes</SelectItem>
                        <SelectItem value="3">3 portes</SelectItem>
                        <SelectItem value="4">4 portes</SelectItem>
                        <SelectItem value="5">5 portes</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                )}
                {(formData.vehicleType === 'car' || formData.vehicleType === 'van') && (
                  <Field label="Type de carrosserie (optionnel)">
                    <Select value={formData.bodyType} onValueChange={v => setFormData(f => ({ ...f, bodyType: v }))}>
                      <SelectTrigger><SelectValue placeholder="Sélectionner" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="berline">Berline</SelectItem>
                        <SelectItem value="suv">SUV/4x4</SelectItem>
                        <SelectItem value="hatchback">Citadine</SelectItem>
                        <SelectItem value="break">Break</SelectItem>
                        <SelectItem value="cabriolet">Cabriolet</SelectItem>
                        <SelectItem value="coupe">Coupé</SelectItem>
                        <SelectItem value="monospace">Monospace</SelectItem>
                        <SelectItem value="pick-up">Pick-up</SelectItem>
                        <SelectItem value="utilitaire">Utilitaire</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                )}
              </div>
            </SectionCard>

            {myDealerProfile && (
              <SectionCard title="Étiquette vitrine" subtitle="Permet de filtrer vos annonces par catégorie sur votre page concessionnaire">
                <div className="flex flex-wrap gap-2">
                  {([
                    { value: '',               label: 'Aucune' },
                    { value: 'new-arrival',     label: '🆕 Nouvelle arrivée' },
                    { value: 'limited-edition', label: '💎 Édition limitée' },
                    { value: 'offer',           label: '🏷️ Offre spéciale' },
                    { value: 'certified',       label: '✅ Certifié' },
                    { value: 'exclusive',       label: '⭐ Exclusivité' },
                  ]).map(tag => (
                    <button key={tag.value} type="button"
                      onClick={() => setStorefrontTag(tag.value)}
                      className={`px-4 py-2 rounded-xl border-2 text-sm font-medium transition-all focus:outline-none ${
                        storefrontTag === tag.value
                          ? 'border-accent bg-accent/10 text-accent'
                          : 'border-border bg-card text-muted-foreground hover:border-accent/40'
                      }`}
                    >{tag.label}</button>
                  ))}
                </div>
              </SectionCard>
            )}

            <SectionCard title="Étiquettes vendeur" subtitle="Mettez en avant les points forts de votre véhicule. Maximum 5 étiquettes.">
              {(() => {
                const PRESET_TAGS = ['1er propriétaire', 'Bien entretenu', 'Sans accidents', 'Carnet entretien', 'Contrôle technique OK', 'Climatisation', 'GPS/Navigation', 'Jantes alu', 'Toit ouvrant', 'Garantie', 'Import récent'];
                const MAX_TAGS = 5;
                const toggleTag = (tag: string) => {
                  setSellerTags(prev =>
                    prev.includes(tag) ? prev.filter(t => t !== tag) : prev.length < MAX_TAGS ? [...prev, tag] : prev
                  );
                };
                const addCustomTag = () => {
                  const trimmed = customTagInput.trim().slice(0, 30);
                  if (!trimmed || sellerTags.includes(trimmed) || sellerTags.length >= MAX_TAGS) return;
                  setSellerTags(prev => [...prev, trimmed]);
                  setCustomTagInput('');
                };
                return (
                  <div className="space-y-3">
                    <p className="text-xs text-muted-foreground">{sellerTags.length}/{MAX_TAGS} tags sélectionnés</p>
                    <div className="flex flex-wrap gap-2">
                      {PRESET_TAGS.map(tag => (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => toggleTag(tag)}
                          disabled={!sellerTags.includes(tag) && sellerTags.length >= MAX_TAGS}
                          className={`px-3 py-1.5 rounded-full text-sm font-medium border transition-all focus:outline-none disabled:opacity-40 disabled:cursor-not-allowed ${
                            sellerTags.includes(tag)
                              ? 'border-accent bg-accent/10 text-accent'
                              : 'border-border bg-card text-muted-foreground hover:border-accent/40'
                          }`}
                        >
                          {tag}
                        </button>
                      ))}
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={customTagInput}
                        onChange={e => setCustomTagInput(e.target.value.slice(0, 30))}
                        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addCustomTag(); } }}
                        placeholder="Tag personnalisé (max 30 car.)"
                        className="flex-1 h-9 rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-accent"
                        disabled={sellerTags.length >= MAX_TAGS}
                      />
                      <button
                        type="button"
                        onClick={addCustomTag}
                        disabled={!customTagInput.trim() || sellerTags.length >= MAX_TAGS}
                        className="px-3 py-1.5 rounded-md bg-accent text-accent-foreground text-sm font-medium disabled:opacity-40 disabled:cursor-not-allowed hover:bg-accent/90 transition-colors"
                      >
                        Ajouter
                      </button>
                    </div>
                    {sellerTags.filter(t => !PRESET_TAGS.includes(t)).length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {sellerTags.filter(t => !PRESET_TAGS.includes(t)).map(tag => (
                          <span key={tag} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-sm font-medium border border-accent bg-accent/10 text-accent">
                            {tag}
                            <button type="button" onClick={() => setSellerTags(prev => prev.filter(t2 => t2 !== tag))} className="ml-0.5 hover:text-accent/70">×</button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}
            </SectionCard>

            <SectionCard title="Description">
              <Field label="Décrivez votre véhicule">
                <div className="flex justify-end mb-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={generatingDescription || !formData.make || !formData.model || !formData.year}
                    onClick={handleGenerateDescription}
                    className="flex items-center gap-1.5 text-xs"
                  >
                    {generatingDescription ? (
                      <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Génération en cours...</>
                    ) : (
                      <><Sparkles className="w-3.5 h-3.5" /> Générer avec IA ✨</>
                    )}
                  </Button>
                </div>
                <MarkdownToolbar textareaRef={descriptionTextareaRef} setValue={v => setFormData(f => ({ ...f, description: v }))} />
                <Textarea ref={descriptionTextareaRef} rows={4} autoCapitalize="sentences" value={formData.description} onChange={e => setFormData(f => ({ ...f, description: e.target.value }))} placeholder="Équipements, historique, état général, raison de la vente…" />
              </Field>
              <Field label="Lien video (optionnel)">
                <Input
                  type="url"
                  value={formData.videoUrl}
                  onChange={e => setFormData(f => ({ ...f, videoUrl: e.target.value }))}
                  placeholder="https://youtube.com/watch?v=..."
                  className={formData.videoUrl && !formData.videoUrl.startsWith('http') ? 'border-destructive' : ''}
                />
                {formData.videoUrl && !formData.videoUrl.startsWith('http') && (
                  <p className="text-xs text-destructive mt-1">Le lien doit commencer par http</p>
                )}
              </Field>
            </SectionCard>
          </>
        )}

        {/* ══ STEP 2 — PHOTOS & OPTIONS ════════════════════════════════ */}
        {step === 2 && (
          <>
            <SectionCard title="Photos & Vidéo" subtitle="Suivez le guide pour présenter votre véhicule sous son meilleur jour.">
              {/* ── Book template strip ── */}
              {bookTemplatesEnabled && (
                <div className="mb-4">
                  <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide mb-2">📚 Book de publication</p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {BOOK_TEMPLATES.map(tmpl => {
                      const isActive = selectedBookTemplate.id === tmpl.id;
                      const slotCount = tmpl.kinds === 'all' ? PHOTO_SLOTS.length : Array.isArray(tmpl.kinds) ? (tmpl.kinds as SlotKind[]).length : 0;
                      return (
                        <button
                          key={tmpl.id}
                          type="button"
                          onClick={() => {
                            setSelectedBookTemplate(tmpl);
                            setPhotoMode('wizard');
                            // Jump to first unfilled slot in the new template
                            const newSlots: typeof PHOTO_SLOTS =
                              tmpl.kinds === 'all' || (Array.isArray(tmpl.kinds) && tmpl.kinds.length === 0)
                                ? PHOTO_SLOTS
                                : (tmpl.kinds as SlotKind[]).map(k => PHOTO_SLOTS.find(s => s.kind === k)).filter((s): s is typeof PHOTO_SLOTS[0] => !!s);
                            const firstEmpty = newSlots.findIndex((_, i) => !images[i]);
                            setWizardSlot(firstEmpty === -1 ? newSlots.length : firstEmpty);
                            try { localStorage.setItem('automoto_book_template', tmpl.id); } catch {}
                          }}
                          className={`flex flex-col items-center gap-1.5 py-3 px-2 rounded-xl border-2 text-center transition-all ${
                            isActive
                              ? 'border-accent bg-accent/10 text-accent'
                              : 'border-border text-muted-foreground hover:border-accent/50 hover:bg-muted'
                          }`}
                        >
                          <span className="text-xl leading-none">{tmpl.emoji}</span>
                          <p className={`text-xs font-bold leading-tight ${isActive ? 'text-accent' : ''}`}>{tmpl.name}</p>
                          <p className="text-[9px] opacity-70 leading-snug">
                            {slotCount === 0 ? 'Libre' : `${slotCount} photos`}{tmpl.includeVideo ? ' + vidéo' : ''}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[10px] text-muted-foreground mt-2 leading-snug">{selectedBookTemplate.desc}</p>
                </div>
              )}
              {/* ── Draft dismiss link ── */}
              {draftWasRestored && images.length > 0 && (
                <div className="flex items-center justify-end mb-2">
                  <button
                    type="button"
                    onClick={() => { setImages([]); setMainImageId(null); clearDraft(); }}
                    className="text-[11px] text-gray-400 hover:text-red-500 transition-colors flex items-center gap-1"
                  >
                    <X className="w-3 h-3" /> Effacer le brouillon
                  </button>
                </div>
              )}
              {/* ── WIZARD MODE ── */}
              {photoMode === 'wizard' ? (() => {
                const isVideoStep = wizardSlot === activePhotoSlots.length;
                const slot = !isVideoStep ? activePhotoSlots[wizardSlot] : null;
                const guideImg = slot ? SLOT_IMAGE[slot.kind] : null;
                const totalSteps = activePhotoSlots.length + 1;
                const filledCount = images.length + (video ? 1 : 0);
                return (
                  <div className="space-y-5">
                    {/* Progress bar */}
                    <div>
                      <div className="flex justify-start items-center mb-2">
                        <span className="text-xs text-gray-400">Étape {wizardSlot + 1} / {totalSteps}</span>
                      </div>
                      <div className="flex gap-0.5">
                        {activePhotoSlots.map((_, i) => (
                          <button key={i} type="button" onClick={() => setWizardSlot(i)}
                            className={`h-1.5 flex-1 rounded-full transition-colors ${
                              images[i] ? 'bg-accent' : i === wizardSlot ? 'bg-accent/40' : 'bg-gray-200 hover:bg-gray-300'
                            }`} />
                        ))}
                        <button type="button" onClick={() => setWizardSlot(activePhotoSlots.length)}
                          className={`h-1.5 flex-1 rounded-full transition-colors ${
                            video ? 'bg-accent' : wizardSlot === activePhotoSlots.length ? 'bg-accent/40' : 'bg-gray-200 hover:bg-gray-300'
                          }`} />
                      </div>
                    </div>

                    {/* Main wizard area */}
                    <div className="flex flex-col gap-3">
                      {/* Top row: image | upload buttons */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 items-stretch">
                        {/* Left — guide image */}
                        <div className="relative w-full aspect-video sm:aspect-square rounded-2xl overflow-hidden bg-[#F9FAFB] border border-gray-200 flex items-center justify-center">
                          {isVideoStep ? (
                            <div key="video" className="wizard-guide-fade flex flex-col items-center justify-center gap-4 p-6 text-center w-full">
                              <div className="w-16 h-16 rounded-full bg-gray-100 flex items-center justify-center">
                                <VideoIcon className="w-8 h-8 text-gray-500" />
                              </div>
                              <div>
                                <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-gray-400 uppercase tracking-wide">
                                  <VideoIcon className="w-3 h-3" /> Vidéo 360
                                </span>
                                <h3 className="text-lg font-bold text-gray-900 mt-1">Vidéo 360°</h3>
                                <p className="text-xs text-gray-500 mt-2 leading-relaxed">Faites le tour complet du véhicule en une seule prise continue (30 secondes max).</p>
                                <p className="text-xs text-gray-500 mt-2 leading-relaxed">🔊 <strong>Activez le son.</strong> Commencez près du moteur pour que les acheteurs puissent l'entendre tourner.</p>
                              </div>
                            </div>
                          ) : images[wizardSlot] ? (
                            <img
                              key={`preview-${wizardSlot}`}
                              src={images[wizardSlot].previewUrl}
                              alt={slot!.label}
                              className="wizard-guide-fade w-full h-full object-contain"
                            />
                          ) : guideImg ? (
                            <img
                              key={wizardSlot}
                              src={`${import.meta.env.BASE_URL}assets/${guideImg.src}?v=${SLOT_IMG_V}`}
                              alt={slot!.label}
                              className={`wizard-guide-fade w-full h-full opacity-60 ${guideImg.objectFit === 'contain' ? 'object-contain' : 'object-cover'}`}
                              style={{
                                ...(guideImg.objectPosition ? { objectPosition: guideImg.objectPosition } : {}),
                                ...(guideImg.wizardScale ? { transform: `scale(${guideImg.wizardScale})` } : {}),
                              }}
                            />
                          ) : (
                            <div key={wizardSlot} className="wizard-guide-fade flex flex-col items-center gap-2 text-gray-400 p-6">
                              <CarSlotIcon kind={slot!.kind} />
                            </div>
                          )}
                          {!isVideoStep && slot && !images[wizardSlot] && (
                            <div className="absolute top-0 left-0 right-0 px-3 pt-3 pb-10 pointer-events-none">
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-gray-500 uppercase tracking-wide">
                                <Camera className="w-3 h-3 text-gray-500" />
                                {`Photo ${wizardSlot + 1} sur ${activePhotoSlots.length}`}
                              </span>
                              <h3 className="text-base font-bold text-gray-900 mt-0.5 leading-tight">{slot.label}</h3>
                              <p className="text-xs text-gray-500 mt-0.5 leading-snug">{slot.hint}</p>
                            </div>
                          )}
                        </div>

                        {/* Right — upload buttons */}
                        <div className="aspect-video sm:aspect-square flex flex-col gap-2">
                          {isVideoStep ? (
                            <div className="flex flex-col gap-2 flex-1">
                              <label className={`relative flex-1 border-2 border-dashed rounded-xl flex flex-col items-center justify-center gap-1.5 py-3 transition-colors group cursor-pointer ${video ? 'border-green-300 hover:border-green-400 hover:bg-green-50' : 'border-gray-200 hover:border-gray-400 hover:bg-gray-50'}`}>
                                <input type="file" accept="video/*" capture={"camcorder" as any} className="absolute inset-0 w-full h-full opacity-0 cursor-pointer" onChange={handleWizardVideoPick} />
                                <div className={`w-11 h-11 rounded-full transition-colors flex items-center justify-center ${video ? 'bg-green-100 group-hover:bg-green-200' : 'bg-gray-200 group-hover:bg-gray-300'}`}>
                                  <VideoIcon className={`w-5 h-5 transition-colors ${video ? 'text-green-600 group-hover:text-green-700' : 'text-gray-500 group-hover:text-gray-700'}`} />
                                </div>
                                <span className={`text-[11px] font-medium transition-colors ${video ? 'text-green-700 group-hover:text-green-800' : 'text-gray-500 group-hover:text-gray-700'}`}>{video ? 'Réenregistrer la vidéo' : 'Enregistrer une vidéo'}</span>
                              </label>
                              <button type="button" onClick={() => wizardVideoInputRef.current?.click()}
                                className={`flex-1 border-2 border-dashed rounded-xl flex flex-col items-center justify-center gap-1.5 py-3 transition-colors group ${video ? 'border-green-300 hover:border-green-400 hover:bg-green-50' : 'border-gray-200 hover:border-gray-400 hover:bg-gray-50'}`}>
                                <div className={`w-11 h-11 rounded-full transition-colors flex items-center justify-center ${video ? 'bg-green-100 group-hover:bg-green-200' : 'bg-gray-200 group-hover:bg-gray-300'}`}>
                                  <ImageIcon className={`w-5 h-5 transition-colors ${video ? 'text-green-600 group-hover:text-green-700' : 'text-gray-500 group-hover:text-gray-700'}`} />
                                </div>
                                <span className={`text-[11px] font-medium transition-colors ${video ? 'text-green-700 group-hover:text-green-800' : 'text-gray-500 group-hover:text-gray-700'}`}>Choisir depuis la galerie</span>
                              </button>
                            </div>
                          ) : images.length > wizardSlot ? (
                            <div className="flex flex-col gap-2 flex-1">
                              <label className="relative flex-1 border-2 border-dashed border-green-300 hover:border-green-400 rounded-xl flex flex-col items-center justify-center gap-1.5 py-3 transition-colors hover:bg-green-50 group cursor-pointer">
                                <input type="file" accept="image/*" capture="environment" className="absolute inset-0 w-full h-full opacity-0 cursor-pointer" onChange={handleWizardImagePick} />
                                <div className="w-11 h-11 rounded-full bg-green-100 group-hover:bg-green-200 transition-colors flex items-center justify-center">
                                  <Camera className="w-5 h-5 text-green-600 group-hover:text-green-700 transition-colors" />
                                </div>
                                <span className="text-[11px] font-medium text-green-700 group-hover:text-green-800 transition-colors">Reprendre la photo</span>
                              </label>
                              <button type="button" onClick={() => wizardImageInputRef.current?.click()}
                                className="flex-1 border-2 border-dashed border-green-300 hover:border-green-400 rounded-xl flex flex-col items-center justify-center gap-1.5 py-3 transition-colors hover:bg-green-50 group">
                                <div className="w-11 h-11 rounded-full bg-green-100 group-hover:bg-green-200 transition-colors flex items-center justify-center">
                                  <ImageIcon className="w-5 h-5 text-green-600 group-hover:text-green-700 transition-colors" />
                                </div>
                                <span className="text-[11px] font-medium text-green-700 group-hover:text-green-800 transition-colors">Choisir depuis la galerie</span>
                              </button>
                            </div>
                          ) : (
                            <div className="flex flex-col gap-2 flex-1">
                              {/* Camera — label wraps input directly so iOS opens camera without a file-picker sheet */}
                              <label className="relative flex-1 border-2 border-dashed border-gray-200 hover:border-gray-400 rounded-xl flex flex-col items-center justify-center gap-1.5 py-3 transition-colors hover:bg-gray-50 group cursor-pointer">
                                <input type="file" accept="image/*" capture="environment" className="absolute inset-0 w-full h-full opacity-0 cursor-pointer" onChange={handleWizardImagePick} />
                                <div className="w-11 h-11 rounded-full bg-gray-200 group-hover:bg-gray-300 transition-colors flex items-center justify-center">
                                  <Camera className="w-5 h-5 text-gray-500 group-hover:text-gray-700 transition-colors" />
                                </div>
                                <span className="text-[11px] font-medium text-gray-500 group-hover:text-gray-700 transition-colors">Prendre une photo</span>
                              </label>
                              <button type="button" onClick={() => wizardImageInputRef.current?.click()}
                                className="flex-1 border-2 border-dashed border-gray-200 hover:border-gray-400 rounded-xl flex flex-col items-center justify-center gap-1.5 py-3 transition-colors hover:bg-gray-50 group">
                                <div className="w-11 h-11 rounded-full bg-gray-200 group-hover:bg-gray-300 transition-colors flex items-center justify-center">
                                  <ImageIcon className="w-5 h-5 text-gray-500 group-hover:text-gray-700 transition-colors" />
                                </div>
                                <span className="text-[11px] font-medium text-gray-500 group-hover:text-gray-700 transition-colors">Choisir depuis la galerie</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Bottom row: star + toggle (left) | nav (right) */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 items-center">
                        <div className="flex flex-col gap-2">
                          {!isVideoStep && (
                            <button
                              type="button"
                              onClick={() => images[wizardSlot] && setMainImageId(images[wizardSlot].id)}
                              disabled={!images[wizardSlot] || images[wizardSlot].id === mainImageId}
                              className={`flex items-center justify-center gap-1.5 w-full py-2 rounded-xl text-[11px] font-semibold transition-colors border ${
                                !images[wizardSlot]
                                  ? 'border-transparent invisible'
                                  : images[wizardSlot].id === mainImageId
                                    ? 'border-accent/30 bg-accent/10 text-accent cursor-default'
                                    : 'border-gray-200 bg-gray-50 hover:bg-gray-100 text-gray-600'
                              }`}
                            >
                              <Star className={`w-3.5 h-3.5 ${images[wizardSlot]?.id === mainImageId ? 'fill-accent' : ''}`} />
                              {images[wizardSlot]?.id === mainImageId ? 'Photo principale' : 'Définir en photo principale'}
                            </button>
                          )}
                          {!isVideoStep && (
                            <label className="flex items-center justify-between w-full gap-3 px-1 cursor-pointer select-none">
                              <span className="text-[11px] font-medium text-gray-600">Masquer la plaque d'immatriculation</span>
                              <div className="relative flex-shrink-0">
                                <input type="checkbox" className="sr-only peer" checked={hideNumberPlate} onChange={e => setHideNumberPlate(e.target.checked)} />
                                <div className="w-9 h-5 bg-gray-200 peer-checked:bg-accent rounded-full transition-colors" />
                                <div className="absolute top-0.5 left-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform peer-checked:translate-x-4" />
                              </div>
                            </label>
                          )}
                        </div>
                        <div className="flex gap-2">
                          {wizardSlot > 0 && (
                            <button
                              type="button"
                              onClick={() => setWizardSlot(s => s - 1)}
                              className="flex items-center gap-1 px-3 py-2 rounded-lg border border-gray-200 text-sm text-gray-600 hover:bg-gray-50 transition-colors"
                            >
                              <ChevronLeft className="w-4 h-4" />
                              Précédent
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              if (wizardSlot >= activePhotoSlots.length) {
                                setPhotoMode('grid');
                              } else {
                                setWizardSlot(s => s + 1);
                              }
                            }}
                            className="flex-1 flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-gray-100 hover:bg-gray-200 text-sm font-medium text-gray-700 transition-colors"
                          >
                            {wizardSlot >= activePhotoSlots.length
                              ? 'Voir toutes les photos'
                              : <>{images.length > wizardSlot ? 'Suivant' : 'Passer'} <ChevronRight className="w-4 h-4" /></>}
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Footer */}
                    <div className="flex items-center justify-between pt-2 border-t border-gray-100">
                      <p className="text-[11px] text-muted-foreground">{images.length}/{MAX_IMAGES} photos · La première sera affichée en couverture</p>
                      <button type="button" onClick={() => setPhotoMode('grid')}
                        className="text-[11px] text-gray-400 hover:text-gray-600 underline transition-colors">
                        Voir la grille
                      </button>
                    </div>
                  </div>
                );
              })() : (
              /* ── GRID MODE ── */
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] text-muted-foreground">{images.length}/{MAX_IMAGES} photos · La première sera affichée en couverture</p>
                  <button type="button"
                    onClick={() => { setPhotoMode('wizard'); setWizardSlot(0); }}
                    className="text-[11px] text-accent hover:underline flex items-center gap-1 font-medium">
                    <Camera className="w-3 h-3" /> Guide photo
                  </button>
                </div>
                <DndContext
                  sensors={photoSensors}
                  collisionDetection={closestCenter}
                  onDragEnd={handlePhotoDragEnd}
                >
                  <SortableContext items={images.map(img => img.id)} strategy={rectSortingStrategy}>
                    <div className="grid grid-cols-4 sm:grid-cols-5 gap-2">
                      {activePhotoSlots.map((slot, i) => {
                        const img = images[i];
                        if (img) {
                          return (
                            <SortablePhotoCard
                              key={img.id}
                              img={img}
                              index={i}
                              isMain={img.id === mainImageId}
                              onSetMain={() => {
                                setMainImageId(img.id);
                                setImages(prev => arrayMove(prev, i, 0));
                              }}
                              onRemove={() => removeImage(img.id)}
                            />
                          );
                        }
                        const guideImg = SLOT_IMAGE[slot.kind];
                        return (
                          <button key={`slot-${i}`} type="button" onClick={() => imageInputRef.current?.click()}
                            className="aspect-square rounded-xl border-2 border-dashed border-gray-200 hover:border-gray-400 flex flex-col items-center justify-center gap-1 bg-gray-50 hover:bg-gray-100 transition-colors group relative overflow-hidden">
                            {guideImg ? (
                              <>
                                <img src={`${import.meta.env.BASE_URL}assets/${guideImg.src}?v=${SLOT_IMG_V}`} alt=""
                                  className={`absolute ${guideImg.objectFit === 'contain' ? 'object-contain' : 'object-cover'} rounded-lg grayscale pointer-events-none`}
                                  style={{
                                    inset: `${guideImg.insetPx ?? 12}px`,
                                    width: `calc(100% - ${(guideImg.insetPx ?? 12) * 2}px)`,
                                    height: `calc(100% - ${(guideImg.insetPx ?? 12) * 2}px)`,
                                    ...(guideImg.objectPosition ? { objectPosition: guideImg.objectPosition } : {}),
                                    ...(guideImg.gridScale ? { transform: `scale(${guideImg.gridScale})` } : {}),
                                    opacity: (guideImg.opacity ?? 45) / 100,
                                  }} />
                                {guideImg.cameraIconSrc ? (
                                  <img
                                    src={`${import.meta.env.BASE_URL}assets/${guideImg.cameraIconSrc}?v=${SLOT_IMG_V}`}
                                    alt=""
                                    className="absolute z-10 pointer-events-none"
                                    style={{
                                      width: `${guideImg.cameraIconSize ?? 20}%`,
                                      bottom: `${guideImg.cameraIconBottom ?? 6}px`,
                                      left: '50%',
                                      transform: 'translateX(-50%)',
                                    }}
                                  />
                                ) : (
                                  <Camera className={`z-10 w-4 h-4 text-gray-400 group-hover:text-gray-500 transition-colors ${guideImg.hideLabel ? 'absolute top-1.5 right-1.5' : 'relative'}`} />
                                )}
                                {!guideImg.hideLabel && <span className="relative z-10 text-[8.5px] font-medium text-gray-500 group-hover:text-gray-600 text-center px-1 leading-tight transition-colors">{slot.label}</span>}
                              </>
                            ) : (
                              <>
                                <CarSlotIcon kind={slot.kind} />
                                <span className="text-[8.5px] font-medium text-gray-400 group-hover:text-gray-600 text-center px-1 leading-tight transition-colors">{slot.label}</span>
                              </>
                            )}
                          </button>
                        );
                      })}
                      {/* Extra photos beyond the guide slots */}
                      {images.slice(activePhotoSlots.length).map((img, ei) => {
                        const realIdx = activePhotoSlots.length + ei;
                        return (
                          <SortablePhotoCard
                            key={img.id}
                            img={img}
                            index={realIdx}
                            isMain={img.id === mainImageId}
                            onSetMain={() => {
                              setMainImageId(img.id);
                              setImages(prev => arrayMove(prev, realIdx, 0));
                            }}
                            onRemove={() => removeImage(img.id)}
                          />
                        );
                      })}
                      {/* Video slot */}
                      {video ? (
                        <div className="aspect-square rounded-xl border-2 border-gray-200 bg-gray-900/80 relative overflow-hidden">
                          <video src={video.previewUrl} className="absolute inset-0 w-full h-full object-cover opacity-70" muted />
                          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1">
                            {video.status === 'uploading' && <><Loader2 className="w-4 h-4 text-white animate-spin" /><span className="text-[8.5px] text-white font-medium">{video.progress}%</span></>}
                            {video.status === 'done' && <CheckCircle2 className="w-4 h-4 text-green-400" />}
                            {video.status === 'error' && <AlertCircle className="w-4 h-4 text-red-400" />}
                          </div>
                          <button type="button" onClick={removeVideo} className="absolute top-1 right-1 z-10 bg-black/50 hover:bg-black/70 rounded-full p-0.5 transition-colors">
                            <X className="w-3 h-3 text-white" />
                          </button>
                        </div>
                      ) : (
                        <button type="button" onClick={() => videoInputRef.current?.click()}
                          className="aspect-square rounded-xl border-2 border-dashed border-gray-200 hover:border-gray-400 flex flex-col items-center justify-center gap-1 bg-gray-50 hover:bg-gray-100 transition-colors group">
                          <div className="w-10 h-10 rounded-full bg-gray-100 group-hover:bg-gray-200 flex items-center justify-center transition-colors">
                            <VideoIcon className="w-6 h-6 text-gray-600 group-hover:text-gray-700 transition-colors" />
                          </div>
                          <span className="text-[8.5px] font-semibold text-gray-500 group-hover:text-gray-600 text-center px-1 leading-tight transition-colors">Vidéo 360</span>
                        </button>
                      )}
                    </div>
                  </SortableContext>
                </DndContext>
                {images.length >= 2 && (
                  <p className="text-xs text-muted-foreground mt-2 flex items-center gap-1">
                    <GripVertical className="w-3 h-3" />Glissez pour réorganiser
                  </p>
                )}
              </div>
              )}
              <input ref={wizardImageInputRef} type="file" accept="image/*" className="hidden" onChange={handleWizardImagePick} />
              <input ref={wizardCameraInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleWizardImagePick} />
              <input ref={wizardVideoInputRef} type="file" accept="video/*" className="hidden" onChange={handleWizardVideoPick} />
              <input ref={imageInputRef} type="file" accept="image/*" multiple className="hidden" onChange={handleImagePick} />
              <input ref={videoInputRef} type="file" accept="video/*" className="hidden" onChange={handleVideoPick} />
            </SectionCard>


            <SectionCard title="Options & équipements" subtitle="Sélectionnez tout ce qui est présent sur le véhicule">
              <div className="-mx-6 -mb-6">
                {VEHICLE_OPTIONS.map((group, i) => (
                  <div key={group.group} className={`px-6 py-5 ${i % 2 === 0 ? 'bg-gray-50' : 'bg-white'}`}>
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-3">{group.group}</p>
                    <div className="grid grid-cols-2 gap-x-3 gap-y-0.5">
                      {group.options.map(opt => {
                        const active = features.includes(opt.key);
                        return (
                          <button
                            type="button"
                            key={opt.key}
                            onClick={() => toggleFeature(opt.key)}
                            className={`flex items-center justify-between gap-2 w-full px-3 py-2.5 rounded-lg text-sm text-left transition-all ${
                              active
                                ? 'bg-gray-800 text-white font-medium'
                                : 'text-gray-600 hover:bg-black/5 hover:text-gray-900'
                            }`}
                          >
                            <span>{opt.label}</span>
                            {active && <Check className="w-4 h-4 flex-shrink-0 text-accent" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </SectionCard>

          </>
        )}

        {/* ══ STEP 3 — PUBLICATION ═════════════════════════════════════ */}
        {step === 3 && (
          <>
            {/* Type d'annonce */}
            <SectionCard title="Type d'annonce" subtitle="Choisissez comment vous souhaitez proposer ce véhicule">
              <div className="grid grid-cols-3 gap-2">
                {([
                  { value: 'sale',   label: 'À vendre',        emoji: '🏷️' },
                  { value: 'rental', label: 'À louer',          emoji: '🔑' },
                  { value: 'both',   label: 'Vente ou location', emoji: '🔄' },
                ] as const).map(opt => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setFormData(f => ({ ...f, listingType: opt.value }))}
                    className={`flex flex-col items-center gap-1 py-3 px-2 rounded-xl border-2 transition-all text-sm font-medium ${
                      formData.listingType === opt.value
                        ? 'border-gray-800 bg-gray-800 text-white'
                        : 'border-gray-200 text-muted-foreground hover:border-gray-400 hover:bg-gray-50'
                    }`}
                  >
                    <span className="text-xl">{opt.emoji}</span>
                    <span className="text-xs text-center leading-tight">{opt.label}</span>
                  </button>
                ))}
              </div>
            </SectionCard>

            {/* Auction toggle */}
            {(formData.listingType === 'sale' || formData.listingType === 'both') && (
              <SectionCard title="Enchères" subtitle="Mettez ce véhicule aux enchères pour maximiser son prix de vente">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <p className="font-medium text-foreground">Mettre en vente aux enchères</p>
                    <p className="text-xs text-muted-foreground mt-0.5">Les acheteurs s'affrontent pour obtenir ce véhicule</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAuctionEnabled(v => !v)}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${auctionEnabled ? 'bg-gray-800' : 'bg-gray-300'}`}
                  >
                    <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${auctionEnabled ? 'translate-x-6' : 'translate-x-1'}`} />
                  </button>
                </div>
                {auctionEnabled && (
                  <div className="space-y-4 pt-2 border-t border-border">
                    <div className="grid grid-cols-2 gap-4">
                      <div className="col-span-2 sm:col-span-1">
                        <label className="block text-sm font-medium text-foreground mb-1">Mise de départ (FCFA) <span className="text-red-500">*</span></label>
                        <input
                          type="number"
                          min={100000}
                          step={5000}
                          required={auctionEnabled}
                          value={auctionStartingBid}
                          onChange={e => setAuctionStartingBid(e.target.value)}
                          placeholder="Ex: 500 000"
                          className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/30"
                        />
                        <p className="text-xs text-muted-foreground mt-1">Montant minimum pour débuter les enchères</p>
                      </div>
                      <div className="col-span-2 sm:col-span-1">
                        <label className="block text-sm font-medium text-foreground mb-1">Prix de réserve (FCFA)</label>
                        <input
                          type="number"
                          min={0}
                          step={5000}
                          value={auctionReservePrice}
                          onChange={e => setAuctionReservePrice(e.target.value)}
                          placeholder="Optionnel"
                          className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/30"
                        />
                        <p className="text-xs text-muted-foreground mt-1">Le véhicule ne sera vendu que si ce montant est atteint (optionnel)</p>
                      </div>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-foreground mb-1">Durée de l'enchère</label>
                      <select
                        value={auctionDuration}
                        onChange={e => setAuctionDuration(Number(e.target.value))}
                        className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/30"
                      >
                        <option value={24}>24 heures</option>
                        <option value={48}>48 heures</option>
                        <option value={72}>72 heures</option>
                        <option value={168}>7 jours</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-foreground mb-2">Début</label>
                      <div className="flex flex-col gap-2">
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="radio"
                            name="auctionStart"
                            checked={auctionScheduleNow}
                            onChange={() => setAuctionScheduleNow(true)}
                            className="text-primary"
                          />
                          <span className="text-sm">Immédiatement</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="radio"
                            name="auctionStart"
                            checked={!auctionScheduleNow}
                            onChange={() => setAuctionScheduleNow(false)}
                            className="text-primary"
                          />
                          <span className="text-sm">Planifier</span>
                        </label>
                        {!auctionScheduleNow && (
                          <input
                            type="datetime-local"
                            value={auctionScheduledAt}
                            onChange={e => setAuctionScheduledAt(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/30"
                          />
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </SectionCard>
            )}

            <SectionCard title="Prix" subtitle={formData.listingType === 'rental' ? 'Définissez votre tarif de location' : formData.listingType === 'both' ? 'Définissez vos prix de vente et de location' : 'Définissez votre prix de vente'}>
              <div className="grid grid-cols-2 gap-4">
                {/* Daily rate — shown for rental or both */}
                {(formData.listingType === 'rental' || formData.listingType === 'both') && (
                  <Field label="Prix par jour (FCFA)" required className="col-span-2">
                    <Input type="number" min="0" value={formData.dailyRate} onChange={e => setFormData(f => ({ ...f, dailyRate: e.target.value }))} placeholder="Ex: 25 000" />
                  </Field>
                )}
                {/* Sale price — shown for sale or both */}
                {(formData.listingType === 'sale' || formData.listingType === 'both') && (
                <Field label="Prix de vente (FCFA)" required>
                  <Input type="number" min="0" value={formData.price} onChange={e => setFormData(f => ({ ...f, price: e.target.value }))} placeholder="Ex: 7 500 000" />
                  {priceSuggestionLoading && (
                    <div className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                      <Loader2 className="w-3 h-3 animate-spin" /> Estimation en cours…
                    </div>
                  )}
                  {!priceSuggestionLoading && priceSuggestion && (
                    <div className="mt-2 rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 flex flex-col gap-1">
                      <div className="text-sm text-muted-foreground flex items-center gap-2">
                        <TrendingUp className="w-4 h-4 text-primary flex-shrink-0" />
                        <span>
                          Prix du marché&nbsp;: {new Intl.NumberFormat('fr-FR').format(priceSuggestion.min)}&nbsp;FCFA — {new Intl.NumberFormat('fr-FR').format(priceSuggestion.max)}&nbsp;FCFA
                          <span className="text-muted-foreground/70"> (moy.&nbsp;{new Intl.NumberFormat('fr-FR').format(priceSuggestion.estimated)}&nbsp;FCFA basé sur {priceSuggestion.comparables} annonce{priceSuggestion.comparables > 1 ? 's' : ''} similaire{priceSuggestion.comparables > 1 ? 's' : ''})</span>
                        </span>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="self-start text-xs h-7 px-2 border-primary/30 text-primary hover:bg-primary/10"
                        onClick={() => setFormData(f => ({ ...f, price: String(priceSuggestion.estimated) }))}
                      >
                        Utiliser ce prix
                      </Button>
                    </div>
                  )}
                </Field>
                )}
                {(formData.listingType === 'sale' || formData.listingType === 'both') && (
                <Field label="Prix minimum accepté (FCFA)" hint="Confidentiel — visible uniquement par vous. Sert à guider vos négociations.">
                  <Input type="number" min="0" value={formData.minPrice} onChange={e => setFormData(f => ({ ...f, minPrice: e.target.value }))} placeholder="Ex: 6 500 000" />
                </Field>
                )}
                {(formData.listingType === 'sale' || formData.listingType === 'both') && (
                <Field label="Ancien prix / barré (FCFA)" hint="Facultatif — affiche un prix barré pour mettre en avant une réduction." className="col-span-2">
                  <Input type="number" min="0" value={formData.originalPrice} onChange={e => setFormData(f => ({ ...f, originalPrice: e.target.value }))} placeholder="Ex: 8 000 000" />
                </Field>
                )}
              </div>
              {(formData.listingType === 'sale' || formData.listingType === 'both') && (
              <div className="flex items-center gap-2 mt-2">
                <input
                  type="checkbox"
                  id="negotiable"
                  checked={formData.isNegotiable ?? false}
                  onChange={e => setFormData(f => ({ ...f, isNegotiable: e.target.checked }))}
                  className="w-4 h-4 rounded border-border"
                />
                <label htmlFor="negotiable" className="text-sm text-muted-foreground cursor-pointer">
                  Prix négociable
                </label>
              </div>
              )}
              <label className='flex items-center gap-3 cursor-pointer mt-3'>
                <Switch checked={formData.isUrgent} onCheckedChange={v => setFormData(f => ({ ...f, isUrgent: v }))} />
                <div><p className='font-medium text-sm'>🔴 Vente urgente</p><p className='text-xs text-muted-foreground'>Attire plus d&apos;acheteurs pressés</p></div>
              </label>
            </SectionCard>


            <SectionCard title="Durée de publication" subtitle="L'annonce est retirée automatiquement. Vous recevrez une notification dans l'application pour la renouveler.">
              <div className="grid grid-cols-3 gap-2">
                {([15, 30, 45] as const).map(days => {
                  const price = feeMap[days];
                  const selected = formData.durationDays === days;
                  return (
                    <button key={days} type="button" onClick={() => setFormData(f => ({ ...f, durationDays: days }))}
                      className={`flex flex-col items-center py-3 px-1 rounded-xl border-2 transition-all ${
                        selected ? 'border-gray-800 bg-gray-800 text-white' : 'border-gray-200 text-muted-foreground hover:border-gray-400 hover:bg-gray-50'
                      }`}>
                      <span className="text-lg font-bold leading-tight">{days}</span>
                      <span className="text-xs">jours</span>
                      <span className={`text-[10px] mt-1 font-semibold ${selected ? 'text-white/80' : 'text-muted-foreground'}`}>
                        {price === undefined ? '…' : price === 0 ? 'Gratuit' : `${new Intl.NumberFormat('fr-FR').format(price)} FCFA`}
                      </span>
                    </button>
                  );
                })}
              </div>
              {formData.durationDays > 0 && (
                <div className="flex items-center justify-between mt-4 pt-4 border-t border-gray-100 text-sm">
                  <span className="text-muted-foreground">Expire le <span className="font-medium text-foreground">{expiry}</span></span>
                  {fee !== undefined && (
                    <span className="font-semibold text-foreground">
                      {fee === 0 ? 'Gratuit' : `${new Intl.NumberFormat('fr-FR').format(fee)} FCFA`}
                    </span>
                  )}
                </div>
              )}
            </SectionCard>

            {/* Summary card */}
            <SectionCard title="Récapitulatif" subtitle="Vérifiez avant de publier">
              <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
                {[
                  ['Véhicule', `${formData.make} ${formData.model} ${formData.year}`.trim() || '—'],
                  ['Type', { car: 'Voiture', motorbike: 'Moto', van: 'Camion / Van', ev: 'Électrique' }[formData.vehicleType] ?? formData.vehicleType],
                  ['État', formData.condition === 'new' ? 'Neuf' : 'Occasion'],
                  ['Kilométrage', formData.mileage ? `${Number(formData.mileage).toLocaleString('fr-FR')} km` : '—'],
                  ['Localisation', formData.location || '—'],
                  ...(formData.firstOwner ? [['Première main', '✓ Oui']] : []),
                  ...(formData.hasWarranty ? [['Sous garantie', '✓ Oui']] : []),
                  ...(sellerTags.length > 0 ? [['Étiquettes', sellerTags.join(', ')]] : []),
                  ['Photos', `${images.length} photo${images.length !== 1 ? 's' : ''}`],
                  ['Options', `${features.length} sélectionnée${features.length !== 1 ? 's' : ''}`],
                  ['Durée', formData.durationDays > 0 ? `${formData.durationDays} jours` : '—'],
                ].map(([k, v]) => (
                  <div key={String(k)}>
                    <dt className="text-muted-foreground text-xs">{k}</dt>
                    <dd className="font-medium mt-0.5">{v}</dd>
                  </div>
                ))}
              </dl>
            </SectionCard>

            {/* Phone number warning */}
            {!user?.phone && (
              <div className="flex items-start gap-3 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-sm text-amber-800">
                <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-amber-500" />
                <div className="flex-1 min-w-0">
                  Vous n'avez pas de numéro de téléphone — les acheteurs ne pourront pas vous contacter par appel. Ajoutez-le dans vos{' '}
                  <a href="/account?tab=parametres" target="_blank" rel="noopener noreferrer"
                    className="underline font-medium hover:text-amber-900 transition-colors">
                    paramètres
                  </a>.
                </div>
              </div>
            )}
          </>
        )}

        {/* ══ STEP 5 — SERVICES ════════════════════════════════════════ */}
        {step === 5 && (
          <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-100">
              <h3 className="font-semibold text-base">Services</h3>
              <p className="text-xs text-muted-foreground mt-0.5">Sélectionnez les services qui vous conviennent</p>
            </div>
            <div className="p-6 space-y-4">
            {(() => {
              const today = new Date();
              const minD = new Date(today); minD.setDate(today.getDate() + 1);
              const maxD = new Date(today); maxD.setDate(today.getDate() + 30);
              const minDate = minD.toISOString().split('T')[0];
              const maxDate = maxD.toISOString().split('T')[0];
              return (
                <div className="bg-white rounded-2xl border-2 border-gray-200 shadow-sm overflow-hidden transition-colors flex min-h-[360px]">
                  {/* Content column */}
                  <div className="flex-1 p-8 space-y-5 min-w-0 flex flex-col">
                    <div className="flex items-center gap-3">
                      {mechBadgeImgUrl ? (
                        <img src={mechBadgeImgUrl} alt="Badge AutoMoto" className="w-12 h-12 rounded-xl object-contain flex-shrink-0" />
                      ) : (
                        <div className="w-12 h-12 flex-shrink-0 flex items-center justify-center">
                          <svg viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg" className="w-12 h-12">
                            {/* Shield */}
                            <path d="M24 4L6 11v12c0 10.5 7.5 20.3 18 23 10.5-2.7 18-12.5 18-23V11L24 4Z" fill="#1e3a5f"/>
                            <path d="M24 4L6 11v12c0 10.5 7.5 20.3 18 23 10.5-2.7 18-12.5 18-23V11L24 4Z" fill="url(#shieldGrad)"/>
                            <defs>
                              <linearGradient id="shieldGrad" x1="24" y1="4" x2="24" y2="46" gradientUnits="userSpaceOnUse">
                                <stop stopColor="#1e40af"/>
                                <stop offset="1" stopColor="#1e3a5f"/>
                              </linearGradient>
                            </defs>
                            {/* Checkmark */}
                            <path d="M15 24l6.5 6.5L33 19" stroke="#f59e0b" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"/>
                            {/* AM text */}
                            <text x="24" y="15" textAnchor="middle" fill="#fbbf24" fontSize="5.5" fontWeight="bold" fontFamily="sans-serif">AutoMoto</text>
                          </svg>
                        </div>
                      )}
                      <p className="font-semibold text-gray-900">Vendez 2× plus vite avec le badge AutoMoto ✓</p>
                    </div>
                    <ul className="grid grid-cols-2 gap-x-4 gap-y-1">
                          {[
                            "2× plus de contacts",
                            "Acheteurs rassurés, moins de négociation",
                            hasDedicatedTechnician ? `Déplacement chez vous à ${sellerCity}` : "Centre agréé près de chez vous",
                            "OBD scanner complet + 18 points de contrôle",
                            "Badge AutoMoto affiché sur votre annonce",
                            hasDedicatedTechnician ? "Nos techniciens experts se déplacent chez vous" : "L'un de nos garages partenaires agréés",
                          ].map((item, idx) => (
                            <li key={item} className={`flex items-center gap-2 text-sm text-gray-500${idx >= 2 ? ' mt-2' : ''}`}>
                              <Check className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" strokeWidth={3} />
                              {item}
                            </li>
                          ))}
                        </ul>
                  <p className="text-sm font-bold text-gray-900 mt-auto">
                    {new Intl.NumberFormat('fr-FR').format(inspectionFee)} FCFA
                  </p>

                  {wantsManagedService && !(inspectionConfirmed && inspectionDate && inspectionTime) && (
                    <p className="text-xs text-red-600 bg-transparent border border-red-200 rounded-lg px-3 py-2 flex items-start gap-1.5">
                      <Check className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" strokeWidth={3} />
                      Le contrôle mécanique est obligatoire avec le service conciergerie. Choisissez votre créneau ci-dessous.
                    </p>
                  )}

                  <div className="flex gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        if (inspectionConfirmed && inspectionDate && inspectionTime) {
                          // opening calendar via Modifier — snapshot current confirmed slot
                          setOriginalInspectionDate(inspectionDate);
                          setOriginalInspectionTime(inspectionTime);
                          setInspectionConfirmed(false);
                        } else {
                          setWantsVehicleCheck(true); setInspectionDate(''); setInspectionTime(''); setAvailableSlots([]); setInspectionConfirmed(false);
                          setOriginalInspectionDate(''); setOriginalInspectionTime('');
                        }
                      }}
                      className={`flex-1 py-2.5 rounded-xl text-sm font-semibold border-2 transition-all ${
                        wantsVehicleCheck === true
                          ? 'border-foreground bg-foreground text-white'
                          : 'border-gray-200 bg-white text-gray-700 hover:border-gray-400 hover:bg-gray-100'
                      }`}
                    >
                      {wantsVehicleCheck === true && inspectionConfirmed && inspectionDate && inspectionTime ? 'Modifier' : 'Oui, ajouter'}
                    </button>
                    {!wantsManagedService && (
                      <button
                        type="button"
                        onClick={() => { setWantsVehicleCheck(false); setInspectionDate(''); setInspectionTime(''); setAvailableSlots([]); setInspectionConfirmed(false); }}
                        className={`flex-1 py-2.5 rounded-xl text-sm font-semibold border-2 transition-all ${
                          wantsVehicleCheck === false
                            ? 'border-foreground bg-foreground text-white'
                            : 'border-gray-200 bg-white text-gray-700 hover:border-gray-400 hover:bg-gray-100'
                        }`}
                      >
                        Non merci
                      </button>
                    )}
                  </div>

                  {wantsVehicleCheck === true && inspectionConfirmed && inspectionDate && inspectionTime && (
                    <div className="flex items-center gap-2 bg-gray-50 border border-gray-200 rounded-xl px-4 py-3">
                      <CheckCircle2 className="w-4 h-4 text-gray-500 flex-shrink-0" />
                      <p className="text-sm font-medium text-gray-700">
                        {new Date(inspectionDate + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })} à {inspectionTime}
                      </p>
                    </div>
                  )}

                  {wantsVehicleCheck === true && !inspectionConfirmed && (() => {
                    const { year, month } = calendarMonth;
                    const firstDow = new Date(year, month, 1).getDay(); // 0=Sun
                    const offset   = (firstDow + 6) % 7;               // Mon-first: Sun→6
                    const daysInMonth = new Date(year, month + 1, 0).getDate();
                    const cells: (number | null)[] = [
                      ...Array(offset).fill(null),
                      ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
                    ];
                    const todayMidnight = new Date(); todayMidnight.setHours(0,0,0,0);
                    const minTs = todayMidnight.getTime() + 86400000;
                    const maxTs = todayMidnight.getTime() + 30 * 86400000;
                    const DAY_LABELS = ['Lun','Mar','Mer','Jeu','Ven','Sam','Dim'];
                    const MONTH_NAMES = ['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];

                    const prevMonth = () => setCalendarMonth(m => {
                      const d = new Date(m.year, m.month - 1, 1);
                      return { year: d.getFullYear(), month: d.getMonth() };
                    });
                    const nextMonth = () => setCalendarMonth(m => {
                      const d = new Date(m.year, m.month + 1, 1);
                      return { year: d.getFullYear(), month: d.getMonth() };
                    });

                    const canGoPrev = new Date(year, month, 1).getTime() > new Date(todayMidnight.getFullYear(), todayMidnight.getMonth(), 1).getTime();
                    const canGoNext = new Date(year, month + 1, 1).getTime() <= new Date(todayMidnight.getFullYear(), todayMidnight.getMonth() + 1, 1).getTime();

                    async function pickDay(day: number) {
                      const d = new Date(year, month, day);
                      const iso = d.toISOString().split('T')[0];
                      setInspectionDate(iso);
                      setInspectionTime('');
                      setAvailableSlots([]);
                      setSlotsLoading(true);
                      try {
                        const r = await fetch(`/api/inspection-slots?date=${iso}`);
                        const json = await r.json();
                        setAvailableSlots(json.slots ?? []);
                      } catch { setAvailableSlots([]); }
                      finally { setSlotsLoading(false); }
                    }

                    return (
                      <div className="border-t border-gray-100 pt-3 space-y-3">
                        <div className="flex items-center justify-between">
                          <p className="text-xs font-semibold text-gray-700 uppercase tracking-wide">Date et créneau</p>
                          {originalInspectionDate && originalInspectionTime && (
                            <button
                              type="button"
                              onClick={() => {
                                setInspectionDate(originalInspectionDate);
                                setInspectionTime(originalInspectionTime);
                                setOriginalInspectionDate('');
                                setOriginalInspectionTime('');
                                setInspectionConfirmed(true);
                              }}
                              className="text-xs text-gray-400 hover:text-gray-600 transition-colors"
                            >
                              Annuler
                            </button>
                          )}
                        </div>

                        {/* Calendar */}
                        <div className="rounded-xl border border-gray-200 overflow-hidden">
                          {/* Month header */}
                          <div className="flex items-center justify-between px-3 py-2 bg-gray-50 border-b border-gray-100">
                            <button type="button" onClick={prevMonth} disabled={!canGoPrev}
                              className={`w-6 h-6 flex items-center justify-center rounded transition-colors ${canGoPrev ? 'hover:bg-gray-200 text-gray-600' : 'text-gray-300 cursor-not-allowed'}`}>
                              <ChevronLeft className="w-3 h-3" />
                            </button>
                            <span className="text-xs font-semibold text-gray-800">{MONTH_NAMES[month]} {year}</span>
                            <button type="button" onClick={nextMonth} disabled={!canGoNext}
                              className={`w-6 h-6 flex items-center justify-center rounded transition-colors ${canGoNext ? 'hover:bg-gray-200 text-gray-600' : 'text-gray-300 cursor-not-allowed'}`}>
                              <ChevronRight className="w-3 h-3" />
                            </button>
                          </div>

                          {/* Day-of-week headers */}
                          <div className="grid grid-cols-7 border-b border-gray-100">
                            {DAY_LABELS.map(l => (
                              <div key={l} className="py-1 text-center text-[10px] font-semibold text-muted-foreground">{l}</div>
                            ))}
                          </div>

                          {/* Day cells */}
                          <div className="grid grid-cols-7 p-1.5 gap-0.5">
                            {cells.map((day, idx) => {
                              if (!day) return <div key={`e${idx}`} />;
                              const ts  = new Date(year, month, day).getTime();
                              const dow = (idx) % 7; // 0=Mon … 6=Sun
                              const isSunday  = dow === 6;
                              const isPast    = ts < minTs;
                              const isFuture  = ts > maxTs;
                              const disabled  = isSunday || isPast || isFuture;
                              const iso       = new Date(year, month, day).toISOString().split('T')[0];
                              const isSelected = iso === inspectionDate;
                              const isToday    = ts === todayMidnight.getTime();
                              return (
                                <button
                                  key={day}
                                  type="button"
                                  disabled={disabled}
                                  onClick={() => pickDay(day)}
                                  className={`h-7 w-full flex items-center justify-center rounded-lg text-xs font-medium transition-all
                                    ${disabled
                                      ? 'text-gray-200 cursor-not-allowed'
                                      : isSelected
                                      ? 'bg-foreground text-white'
                                      : isToday
                                      ? 'border border-gray-300 text-gray-700 hover:bg-gray-100'
                                      : 'text-gray-700 hover:bg-gray-100 hover:text-gray-900'
                                    }`}
                                >
                                  {day}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Time slots */}
                        {inspectionDate && (
                          <div className="space-y-1.5">
                            <p className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide">
                              {new Date(inspectionDate + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}
                            </p>
                            {slotsLoading ? (
                              <div className="flex items-center gap-2 text-xs text-muted-foreground py-1">
                                <Loader2 className="w-3 h-3 animate-spin" /> Chargement…
                              </div>
                            ) : availableSlots.length === 0 ? (
                              <p className="text-xs text-red-500">Aucun créneau disponible — choisissez une autre date.</p>
                            ) : (
                              <div className="grid grid-cols-5 gap-1.5">
                                {availableSlots.map(({ time, available }) => (
                                  <button
                                    key={time}
                                    type="button"
                                    disabled={!available}
                                    onClick={() => setInspectionTime(time)}
                                    className={`py-1.5 rounded-lg text-xs font-semibold border transition-all text-center
                                      ${!available
                                        ? 'border-gray-100 bg-gray-50 text-gray-300 cursor-not-allowed'
                                        : inspectionTime === time
                                        ? 'border-foreground bg-foreground text-white'
                                        : 'border-gray-200 text-gray-700 hover:border-gray-300 hover:bg-gray-100'
                                      }`}
                                  >
                                    {time}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        )}

                        {inspectionDate && inspectionTime && (
                          <div className="space-y-3">
                            <div className="flex items-center gap-1.5 bg-gray-50 border border-gray-200 rounded-lg px-3 py-2">
                              <CheckCircle2 className="w-3.5 h-3.5 text-gray-500 flex-shrink-0" />
                              <p className="text-xs font-medium text-gray-700">
                                {new Date(inspectionDate + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })} à {inspectionTime}
                              </p>
                            </div>
                            {(() => {
                              const unchanged = !!originalInspectionDate
                                && inspectionDate === originalInspectionDate
                                && inspectionTime === originalInspectionTime;
                              return (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOriginalInspectionDate('');
                                    setOriginalInspectionTime('');
                                    setInspectionConfirmed(true);
                                  }}
                                  className="w-full py-2.5 rounded-xl text-sm font-semibold bg-foreground text-white hover:opacity-80 transition-all"
                                >
                                  {unchanged ? 'Fermer' : 'Confirmer le rendez-vous'}
                                </button>
                              );
                            })()}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                  </div>
                  {/* Full-height image column */}
                  <div className="w-64 flex-shrink-0 self-stretch">
                    <img
                      src={mechCardImgUrl ?? '/mechanic-placeholder.jpg'}
                      alt="Contrôle mécanique"
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>
              );
            })()}

            {showConciergeCard && <div className={`bg-white rounded-2xl border-2 shadow-sm overflow-hidden transition-colors flex min-h-[360px] ${wantsManagedService === true ? 'border-emerald-400' : 'border-gray-200'}`}>
              {/* Content column */}
              <div className="flex-1 p-8 space-y-5 min-w-0 flex flex-col">
                <div className="flex items-center gap-3">
                  {conciergeBadgeImgUrl ? (
                    <img src={conciergeBadgeImgUrl} alt="Badge conciergerie" className="w-12 h-12 rounded-xl object-contain flex-shrink-0" />
                  ) : (
                    <div className="w-12 h-12 rounded-2xl bg-emerald-50 flex items-center justify-center flex-shrink-0">
                      <Handshake className="w-6 h-6 text-emerald-600" />
                    </div>
                  )}
                  <p className="font-semibold text-gray-900">Service conciergerie — vendez sans stress, on s'occupe de tout ✓</p>
                </div>
                <ul className="grid grid-cols-2 gap-x-4 gap-y-1">
                    {[
                      "Publication gratuite incluse",
                      "Messages acheteurs gérés à votre place",
                      "Visites et rendez-vous organisés par AutoMoto",
                      "Négociations menées en votre nom",
                      "Documents et transfert de propriété pris en charge",
                      "Paiement sécurisé avant remise du véhicule",
                    ].map((item, idx) => (
                      <li key={item} className={`flex items-center gap-2 text-sm text-gray-500${idx >= 2 ? ' mt-2' : ''}`}>
                        <Check className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" strokeWidth={3} />
                        {item}
                      </li>
                    ))}
                  </ul>
                <p className="text-sm font-bold text-gray-900 mt-auto">Nos honoraires : {managedServiceFee} % de commission — uniquement si la vente est conclue</p>
                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={() => { setWantsManagedService(true); setBoostEnabled(false); setWantsVehicleCheck(true); if (!(inspectionConfirmed && inspectionDate && inspectionTime)) { setInspectionDate(''); setInspectionTime(''); setAvailableSlots([]); setInspectionConfirmed(false); setOriginalInspectionDate(''); setOriginalInspectionTime(''); } }}
                    className={`flex-1 py-2.5 rounded-xl text-sm font-semibold border-2 transition-all ${
                      wantsManagedService === true
                        ? 'border-foreground bg-foreground text-white'
                        : 'border-gray-200 bg-white text-gray-700 hover:border-gray-400 hover:bg-gray-100'
                    }`}
                  >
                    Accepter
                  </button>
                  <button
                    type="button"
                    onClick={() => { setWantsManagedService(false); setWantsVehicleCheck(false); setInspectionDate(''); setInspectionTime(''); setAvailableSlots([]); setInspectionConfirmed(false); setOriginalInspectionDate(''); setOriginalInspectionTime(''); }}
                    className={`flex-1 py-2.5 rounded-xl text-sm font-semibold border-2 transition-all ${
                      wantsManagedService === false
                        ? 'border-foreground bg-foreground text-white'
                        : 'border-gray-200 bg-white text-gray-700 hover:border-gray-400 hover:bg-gray-100'
                    }`}
                  >
                    Non merci
                  </button>
                </div>
              </div>
              {/* Full-height image column */}
              <div className="w-64 flex-shrink-0 self-stretch">
                <img
                  src={managedCardImgUrl ?? '/managed-service-placeholder.jpg'}
                  alt="Service de gestion complète"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>}
            </div>
          </div>
        )}

        {/* ══ STEP 6 — BOOST ═══════════════════════════════════════════ */}
        {step === 6 && (() => {
          const boostTotal    = Array.from(boostTypes).reduce((s, t) => s + (BOOST_PRICES[t]?.[boostDays as 7|15|30] ?? 0), 0);
          const availablePM   = PAYMENT_METHODS.filter(m => m.available);
          const unavailablePM = PAYMENT_METHODS.filter(m => !m.available);

          return (
            <>
              {/* ── Reassurance notices ── */}
              {(wantsVehicleCheck || wantsManagedService) && (
                <div className="space-y-2">
                  {wantsVehicleCheck && (
                    <div className="rounded-xl bg-blue-50 border border-blue-100 px-4 py-3.5 flex items-start gap-3">
                      <svg className="w-4 h-4 mt-0.5 flex-shrink-0 text-blue-500" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M12 2a10 10 0 100 20A10 10 0 0012 2z"/></svg>
                      <p className="text-sm text-blue-900 leading-relaxed">
                        <span className="font-semibold">Contrôle mécanique 18 points inclus — </span>
                        votre annonce ne sera pas mise en ligne avant que le contrôle n'ait eu lieu. Vous ne perdrez donc aucun jour sur la durée de diffusion payée.
                      </p>
                    </div>
                  )}
                  {wantsManagedService && (
                    <div className="rounded-xl bg-emerald-50 border border-emerald-100 px-4 py-3.5 flex items-start gap-3">
                      <svg className="w-4 h-4 mt-0.5 flex-shrink-0 text-emerald-600" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M12 2a10 10 0 100 20A10 10 0 0012 2z"/></svg>
                      <p className="text-sm text-emerald-900 leading-relaxed">
                        <span className="font-semibold">Service conciergerie activé — </span>
                        votre annonce ne sera publiée qu'une fois notre équipe prête à prendre en charge votre dossier. Vous ne perdrez aucun temps sur la durée de diffusion.
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Biometric + pending-gates notice */}
              {(() => {
                const gates: string[] = ['la confirmation de votre identité'];
                if (wantsVehicleCheck)   gates.push('la réalisation du contrôle mécanique 18 points');
                if (wantsManagedService) gates.push('la prise en charge par notre équipe conciergerie');
                const gateList = gates.length === 1
                  ? gates[0]
                  : gates.slice(0, -1).join(', ') + ' et ' + gates[gates.length - 1];
                return (
                  <div className="rounded-xl bg-gray-100 border border-gray-200 px-4 py-3.5 flex items-start gap-3">
                    <svg className="w-4 h-4 mt-0.5 flex-shrink-0 text-gray-400" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01M12 2a10 10 0 100 20A10 10 0 0012 2z"/></svg>
                    <p className="text-sm text-gray-700 leading-relaxed">
                      <span className="font-semibold">Votre annonce ne sera publiée qu'après </span>
                      {gateList}. Ces étapes ne réduisent pas votre durée de diffusion — vous ne perdrez aucun temps.
                    </p>
                  </div>
                );
              })()}

              {/* Enable-boost toggle card — hidden when concierge manages the listing */}
              {!wantsManagedService && <div className="rounded-2xl border-2 border-gray-200 shadow-sm overflow-hidden transition-colors">
                {/* Top row: image + toggle */}
                <div className="flex min-h-[220px]">
                  {/* Left image */}
                  <div className="w-52 flex-shrink-0 self-stretch">
                    <img
                      src={boostCardImgUrl ?? '/boost-placeholder.jpg'}
                      alt="Boost"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  {/* Right content — clickable toggle */}
                  <button
                    type="button"
                    onClick={() => setBoostEnabled(v => !v)}
                    className={`flex-1 p-8 text-left flex flex-col justify-center gap-5 transition-colors ${boostEnabled ? 'bg-gray-50' : 'bg-white hover:bg-gray-50'}`}
                  >
                    <div className="flex items-center gap-4">
                      <div className={`w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0 transition-colors ${boostEnabled ? 'bg-gray-800' : 'bg-gray-100'}`}>
                        <Zap className={`w-5 h-5 ${boostEnabled ? 'text-white' : 'text-gray-400'}`} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-foreground">
                          Booster mon annonce <span className="text-xs font-normal text-muted-foreground ml-1">— facultatif</span>
                        </p>
                        <p className="text-sm text-muted-foreground mt-0.5">Obtenez plus de vues grâce à une mise en avant payante.</p>
                      </div>
                      <div className={`w-11 h-6 rounded-full flex-shrink-0 relative transition-colors ${boostEnabled ? 'bg-gray-800' : 'bg-gray-300'}`}>
                        <div className={`absolute top-0.5 w-5 h-5 bg-white rounded-full shadow-md transition-transform ${boostEnabled ? 'translate-x-5.5' : 'translate-x-0.5'}`} />
                      </div>
                    </div>
                  </button>
                </div>

                {/* Slide-down: boost type options */}
                <div className={`grid transition-all duration-300 ease-in-out ${boostEnabled ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
                  <div className="overflow-hidden">
                    <div className="border-t border-gray-100 px-8 py-6 bg-gray-50 space-y-3">
                      <div className="mb-1">
                        <p className="font-semibold text-foreground text-sm">Type de mise en avant</p>
                        <p className="text-xs text-muted-foreground mt-0.5">Sélectionnez un ou plusieurs types de boost</p>
                      </div>
                      {BOOST_OPTIONS.map(opt => {
                        const Icon = opt.Icon;
                        const isSelected = boostTypes.has(opt.key);
                        return (
                          <button key={opt.key} type="button" onClick={() => toggleBoostType(opt.key)}
                            className={`w-full text-left flex items-start gap-3 p-4 rounded-xl border-2 transition-all bg-white ${
                              isSelected ? 'border-gray-800' : 'border-gray-200 hover:border-gray-400 hover:bg-gray-50'
                            }`}>
                            <div className={`w-5 h-5 mt-0.5 rounded border-2 flex items-center justify-center flex-shrink-0 transition-colors ${
                              isSelected ? 'bg-gray-800 border-gray-800' : 'border-gray-300'
                            }`}>
                              {isSelected && (
                                <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 10 8">
                                  <path d="M1 4l3 3 5-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                                </svg>
                              )}
                            </div>
                            <div className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 ${opt.color === 'amber' ? 'bg-amber-100' : 'bg-blue-100'}`}>
                              <Icon className={`w-5 h-5 ${opt.color === 'amber' ? 'text-amber-600' : 'text-blue-600'}`} />
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between gap-2">
                                <span className={`font-semibold ${isSelected ? 'text-foreground' : ''}`}>{opt.label}</span>
                                <span className={`text-sm font-bold flex-shrink-0 ${isSelected ? 'text-foreground' : 'text-muted-foreground'}`}>
                                  {new Intl.NumberFormat('fr-FR').format(BOOST_PRICES[opt.key][boostDays])} FCFA
                                </span>
                              </div>
                              <p className="text-sm text-muted-foreground mt-0.5">{opt.description}</p>
                            </div>
                          </button>
                        );
                      })}

                      {/* Duration grid */}
                      <div className="pt-5 border-t border-gray-200">
                        <p className="font-semibold text-foreground text-sm mb-3">Durée du boost</p>
                        <div className="flex gap-3">
                          {BOOST_DURATIONS.map(d => {
                            const price      = Array.from(boostTypes).reduce((s, t) => s + (BOOST_PRICES[t]?.[d] ?? 0), 0);
                            const unavailable = d > formData.durationDays;
                            return (
                              <button key={d} type="button"
                                onClick={() => !unavailable && setBoostDays(d)}
                                disabled={unavailable}
                                className={`flex-1 flex flex-col items-center py-6 rounded-xl border-2 transition-all ${
                                  unavailable
                                    ? 'border-gray-200 bg-gray-50 text-gray-300 cursor-not-allowed opacity-50'
                                    : boostDays === d
                                      ? 'border-foreground bg-foreground text-white'
                                      : 'bg-white border-gray-200 text-muted-foreground hover:border-gray-400 hover:bg-gray-100'
                                }`}>
                                <span className="text-2xl font-bold leading-tight">{d}</span>
                                <span className="text-sm">jours</span>
                                <span className={`text-xs mt-1 font-semibold ${boostDays === d && !unavailable ? 'text-white/80' : 'text-muted-foreground'}`}>
                                  {unavailable ? 'Non disponible' : `${new Intl.NumberFormat('fr-FR').format(price)} FCFA`}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>}

              {/* Payment section — fees summary + method + number, all in one card */}
              {(() => {
                const effectiveFee = wantsManagedService ? 0 : (fee ?? 0);
                const grandTotal = effectiveFee + (boostEnabled ? boostTotal : 0) + (wantsVehicleCheck ? inspectionFee : 0);
                const needsPayment = !wantsManagedService || Boolean(wantsVehicleCheck);
                return (
                  <SectionCard title={needsPayment ? "Choisissez votre méthode de paiement" : "Récapitulatif des frais"}>
                    {/* Line items */}
                    <div className="space-y-2">
                      {fee !== undefined && (
                        <div className="flex items-start justify-between text-sm gap-3">
                          {wantsManagedService ? (
                            <span className="text-muted-foreground flex-1">
                              Frais de publication ({formData.durationDays} jours)
                              <span className="block text-xs text-emerald-700 font-medium mt-0.5">Offert — en attente de signature de procuration</span>
                            </span>
                          ) : (
                            <span className="text-muted-foreground">Frais de publication ({formData.durationDays} jours)</span>
                          )}
                          {wantsManagedService ? (
                            <span className="text-xs font-semibold text-muted-foreground line-through whitespace-nowrap">
                              {fee === 0 ? 'Gratuit' : `${new Intl.NumberFormat('fr-FR').format(fee)} FCFA`}
                            </span>
                          ) : (
                            <span className={`text-xs font-semibold whitespace-nowrap ${fee === 0 ? 'text-emerald-600' : 'text-foreground'}`}>
                              {fee === 0 ? 'Gratuit' : `${new Intl.NumberFormat('fr-FR').format(fee)} FCFA`}
                            </span>
                          )}
                        </div>
                      )}
                      {wantsVehicleCheck && (
                        <div className="flex items-center justify-between text-sm">
                          <span className="text-muted-foreground">Contrôle mécanique 18 points{inspectionDate && inspectionTime ? ` — ${new Date(inspectionDate + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} à ${inspectionTime}` : ''}</span>
                          <span className="text-xs font-semibold text-foreground">{new Intl.NumberFormat('fr-FR').format(inspectionFee)} FCFA</span>
                        </div>
                      )}
                      {boostEnabled && Array.from(boostTypes).map(t => {
                        const opt = BOOST_OPTIONS.find(o => o.key === t)!;
                        const price = BOOST_PRICES[t]?.[boostDays as 7|15|30] ?? 0;
                        return (
                          <div key={t} className="flex items-center justify-between text-sm">
                            <span className="text-muted-foreground">Boost — {opt.label} · {boostDays} jours</span>
                            <span className="text-xs font-semibold text-foreground">{new Intl.NumberFormat('fr-FR').format(price)} FCFA</span>
                          </div>
                        );
                      })}
                    </div>

                    {/* Total row */}
                    <div className="flex items-center justify-between pt-3 mt-3 border-t border-gray-200">
                      <p className="text-sm font-semibold text-foreground">Total à payer</p>
                      <span className="text-sm font-bold text-foreground">
                        {grandTotal === 0 ? <span className="text-emerald-600">Gratuit</span> : `${new Intl.NumberFormat('fr-FR').format(grandTotal)} FCFA`}
                      </span>
                    </div>

                    {/* Managed service note */}
                    {wantsManagedService && (
                      <div className="mt-3 rounded-lg bg-emerald-50 border border-emerald-100 px-3 py-2.5 flex items-start gap-2 text-xs text-emerald-800">
                        <svg className="w-3.5 h-3.5 mt-0.5 flex-shrink-0 text-emerald-600" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M12 2a10 10 0 100 20A10 10 0 0012 2z"/></svg>
                        <span>En attente de signature de la procuration pour activer votre annonce.</span>
                      </div>
                    )}

                    {/* Payment method + number — only when a charge is due */}
                    {needsPayment && (
                      <div className="mt-5 pt-5 border-t border-gray-200 space-y-4">
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                          {availablePM.map(m => (
                            <button key={m.key} type="button" onClick={() => setBoostProvider(m.key)}
                              className={`px-3 py-2.5 rounded-lg border-2 text-sm font-medium transition-all ${
                                boostProvider === m.key ? 'border-foreground bg-foreground text-white' : 'border-gray-200 text-gray-700 hover:border-gray-400 hover:bg-gray-100'
                              }`}>
                              {m.label}
                            </button>
                          ))}
                          {unavailablePM.map(m => (
                            <button key={m.key} type="button" disabled
                              className="flex items-center justify-between px-3 py-2.5 rounded-lg border-2 text-sm font-medium border-border bg-muted/30 text-muted-foreground/50 cursor-not-allowed">
                              <span>{m.label}</span>
                              <span className="text-[10px] ml-1">Bientôt</span>
                            </button>
                          ))}
                        </div>
                        <div>
                          <Input
                            placeholder="+225 07 00 00 00 00"
                            value={boostPhone}
                            onChange={e => setBoostPhone(e.target.value)}
                            type="tel"
                            className="h-11"
                          />
                          <p className="text-sm text-muted-foreground mt-2">Le numéro associé à votre compte mobile money.</p>
                        </div>
                      </div>
                    )}
                  </SectionCard>
                );
              })()}

              {/* spacer so content clears the sticky nav */}
              <div className="h-4" />
            </>
          );
        })()}

        {/* ══ STEP 4 — VÉRIFICATION ════════════════════════════════════ */}
        {step === 4 && (
          <VerificationStep
            sellerRole={verificationRole}
            onSellerRoleChange={setVerificationRole}
            onStatusChange={(canProceed) => setIdentityVerified(canProceed)}
            vehiclePhotoPaths={images
              .filter((m) => m.status === 'done' && m.objectPath)
              .map((m) => m.objectPath!)}
          />
        )}

          </div>{/* end lg:col-span-2 */}

          {/* Desktop preview column */}
          <div className="hidden lg:block">
            <div className="sticky top-4 space-y-3">
              <p className="text-sm font-semibold text-muted-foreground">Aperçu de votre annonce</p>
              <ListingCard listing={previewListing as any} />
            </div>
          </div>

        </div>{/* end grid */}
      </div>

      {/* Mobile: floating preview button */}
      <button
        className="fixed bottom-20 right-4 z-20 lg:hidden bg-primary text-primary-foreground rounded-full px-4 py-2 text-sm shadow-lg flex items-center gap-2"
        onClick={() => setShowPreview(true)}
      >
        <Eye className="w-4 h-4" /> Aperçu
      </button>

      {/* Mobile: preview overlay */}
      {showPreview && (
        <div className="fixed inset-0 z-50 lg:hidden bg-black/60 flex flex-col">
          <div className="bg-white flex-1 overflow-y-auto p-4 space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold">Aperçu de votre annonce</p>
              <button
                onClick={() => setShowPreview(false)}
                className="text-muted-foreground hover:text-foreground transition-colors"
                aria-label="Fermer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <ListingCard listing={previewListing as any} />
          </div>
        </div>
      )}

      {/* VIN scanner dialog */}
      <VinScanner open={vinScanOpen} onOpenChange={setVinScanOpen} onDecoded={handleVinDecoded} />

      {/* Sticky nav bar */}
      <div className="sticky bottom-0 bg-white border-t border-gray-200 z-10">
        <div className="max-w-[1320px] mx-auto px-6 py-4 flex gap-3">
          {step > 1 && (
            <Button type="button" variant="outline" onClick={handleBack} className="h-11 px-5 gap-1.5 border-gray-200" disabled={submitting || boostPending}>
              <ChevronLeft className="w-4 h-4" /> Retour
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            className="h-11 px-4 gap-1.5 border-gray-200 text-sm shrink-0"
            onClick={() => {
              if (!DRAFT_KEY) return;
              try {
                localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...formData, savedAt: new Date().toISOString() }));
                setManualSaveFeedback(true);
                setTimeout(() => setManualSaveFeedback(false), 2000);
              } catch {}
            }}
          >
            {manualSaveFeedback ? '✓ Sauvegardé !' : 'Sauvegarder brouillon'}
          </Button>
          {step < 6 && (
            <Button type="button" onClick={handleNext} className="flex-1 h-11 text-base bg-accent text-accent-foreground hover:bg-accent/90 border-transparent gap-1.5">
              Continuer <ChevronRight className="w-4 h-4" />
            </Button>
          )}
          {step === 6 && (() => {
            const effectiveBoost = boostEnabled && !wantsManagedService;
            const effectiveFee   = wantsManagedService ? 0 : (fee ?? 0);
            const boostTotal6    = Array.from(boostTypes).reduce((s, t) => s + (BOOST_PRICES[t]?.[boostDays as 7|15|30] ?? 0), 0);
            // Listing fee always collected unless concierge waives it
            const totalDue = effectiveFee + (effectiveBoost ? boostTotal6 : 0) + (wantsVehicleCheck ? inspectionFee : 0);
            const fmtXOF = (n: number) => new Intl.NumberFormat('fr-FR').format(n);
            const label = (submitting || boostPending)
              ? <><Loader2 className="w-4 h-4 animate-spin" /> {effectiveBoost ? 'Redirection vers le paiement…' : 'Publication en cours…'}</>
              : allUploading
                ? <><Loader2 className="w-4 h-4 animate-spin" /> Upload en cours…</>
                : effectiveBoost
                  ? <><Zap className="w-4 h-4" /> Publier et booster — {fmtXOF(totalDue)} FCFA</>
                  : totalDue > 0
                    ? <><CreditCard className="w-4 h-4" /> Payer et soumettre — {fmtXOF(totalDue)} FCFA</>
                    : wantsManagedService
                      ? "Soumettre l'annonce"
                      : "Publier l'annonce";
            return (
              <Button type="button" onClick={handleSubmit}
                className={`flex-1 h-11 text-base gap-2 ${effectiveBoost ? 'bg-amber-500 hover:bg-amber-600 text-white' : 'bg-accent text-accent-foreground hover:bg-accent/90 border-transparent'}`}
                disabled={submitting || boostPending || allUploading}>
                {label}
              </Button>
            );
          })()}
        </div>
      </div>

    </div>
  );
}
