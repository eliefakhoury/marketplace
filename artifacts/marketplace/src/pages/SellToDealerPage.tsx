import React, { useState, useRef, useCallback } from 'react';
import { useLocation } from 'wouter';
import { useCreateListing, useInitiateMobileMoneyPayment, useGetSiteSetting } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { MAKES, modelsForMake } from '@/data/vehicleData';
import LocationPicker from '@/components/LocationPicker';
import { enginesForModel } from '@/data/vehicleEngines';
import { VEHICLE_OPTIONS } from '@/data/vehicleOptions';
import { PAYMENT_METHODS, BUYER_PAYMENT_METHODS } from '@/data/paymentMethods';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/useAuth';
import {
  Loader2, ImagePlus, ImageIcon, X, Upload, CheckCircle2, AlertCircle,
  Star, ChevronRight, ChevronLeft, Car, Camera, Tag, Building2,
  Globe, ShieldCheck, ScanLine, Handshake, Wrench, Check, VideoIcon,
} from 'lucide-react';
import VerificationStep from '@/components/VerificationStep';
import VinScanner, { type VinDecodedData } from '@/components/VinScanner';

const MAX_IMAGES = 14;
const MAX_VIDEO_MB = 100;
const SLOT_IMG_V = 33; // bump to bust browser cache on ghost images
const TOTAL_STEPS = 6;

type SlotKind =
  | 'quarter-front-right' | 'quarter-front-left'
  | 'quarter-rear-right'  | 'quarter-rear-left'
  | 'profile-left' | 'profile-right'
  | 'interior' | 'dashboard' | 'trunk' | 'engine' | 'front' | 'rear' | 'interior-front' | 'interior-rear' | 'extra';

// Guide diagram images — one per slot kind.  Bump SLOT_IMG_V whenever a file changes.
const SLOT_IMAGE: Partial<Record<SlotKind, {
  src: string; insetPx?: number; objectFit?: 'contain' | 'cover';
  objectPosition?: string; wizardScale?: number; gridScale?: number;
  opacity?: number; hideLabel?: boolean;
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


function QuarterFrontIcon({ flip }: { flip?: boolean }) {
  return (
    <svg viewBox="0 0 96 60" className="w-[3.4rem] h-[2.2rem]" fill="none" aria-hidden>
      <g transform={flip ? 'scale(-1,1) translate(-96,0)' : undefined}>
        <ellipse cx="46" cy="57" rx="42" ry="2" fill="#e5e7eb"/>
        <path d="M54,10 L74,14 L88,32 L60,28 Z" fill="#f0f2f5" stroke="#9ca3af" strokeWidth="0.9"/>
        <path d="M12,12 L54,10 L60,28 L60,42 Q52,50 44,50 Q36,50 30,42 L22,42 Q16,50 10,50 Q6,50 6,44 L6,28 Q8,16 12,12 Z" fill="#f3f4f6" stroke="#9ca3af" strokeWidth="1.2"/>
        <path d="M28,14 L54,10 L60,28 L28,34 Z" fill="#dbeafe" stroke="#93c5fd" strokeWidth="0.8" opacity="0.75"/>
        <line x1="38" y1="12" x2="42" y2="34" stroke="#9ca3af" strokeWidth="1.1"/>
        <line x1="12" y1="30" x2="60" y2="28" stroke="#9ca3af" strokeWidth="0.6" opacity="0.5"/>
        <path d="M60,28 L88,32 L88,52 L60,48 Z" fill="#e8edf5" stroke="#9ca3af" strokeWidth="1.2"/>
        <path d="M60,28 L74,30 L74,38 L60,36 Z" fill="#dbeafe" stroke="#93c5fd" strokeWidth="0.7" opacity="0.7"/>
        <line x1="54" y1="10" x2="60" y2="48" stroke="#9ca3af" strokeWidth="1.4"/>
        <rect x="58" y="30" width="4" height="3" rx="1" fill="#e5e7eb" stroke="#9ca3af" strokeWidth="0.7"/>
        <rect x="62" y="33" width="24" height="9" rx="2" fill="#fef9c3" stroke="#f59e0b" strokeWidth="0.9"/>
        <rect x="62" y="44" width="24" height="7" rx="1.5" fill="#e5e7eb" stroke="#9ca3af" strokeWidth="0.8"/>
        <line x1="62" y1="47" x2="86" y2="47" stroke="#9ca3af" strokeWidth="0.5"/>
        <line x1="70" y1="44" x2="70" y2="51" stroke="#9ca3af" strokeWidth="0.5"/>
        <line x1="78" y1="44" x2="78" y2="51" stroke="#9ca3af" strokeWidth="0.5"/>
        <circle cx="76" cy="54" r="9" fill="#f9fafb" stroke="#9ca3af" strokeWidth="1.2"/>
        <circle cx="76" cy="54" r="5.5" fill="#e5e7eb" stroke="#9ca3af" strokeWidth="0.9"/>
        <circle cx="76" cy="54" r="1.8" fill="#9ca3af"/>
        <circle cx="44" cy="52" r="7" fill="#f9fafb" stroke="#9ca3af" strokeWidth="1"/>
        <circle cx="44" cy="52" r="4.5" fill="#e5e7eb" stroke="#9ca3af" strokeWidth="0.8"/>
        <circle cx="44" cy="52" r="1.5" fill="#9ca3af"/>
        <circle cx="10" cy="51" r="6" fill="#f9fafb" stroke="#9ca3af" strokeWidth="1"/>
        <circle cx="10" cy="51" r="3.5" fill="#e5e7eb" stroke="#9ca3af" strokeWidth="0.7"/>
        <circle cx="10" cy="51" r="1.2" fill="#9ca3af"/>
      </g>
    </svg>
  );
}
function QuarterRearIcon({ flip }: { flip?: boolean }) {
  return (
    <svg viewBox="0 0 96 60" className="w-[3.4rem] h-[2.2rem]" fill="none" aria-hidden>
      <g transform={flip ? 'scale(-1,1) translate(-96,0)' : undefined}>
        <ellipse cx="46" cy="57" rx="42" ry="2" fill="#e5e7eb"/>
        <path d="M54,10 L74,14 L88,32 L60,28 Z" fill="#f0f2f5" stroke="#9ca3af" strokeWidth="0.9"/>
        <path d="M12,12 L54,10 L60,28 L60,42 Q52,50 44,50 Q36,50 30,42 L22,42 Q16,50 10,50 Q6,50 6,44 L6,28 Q8,16 12,12 Z" fill="#f3f4f6" stroke="#9ca3af" strokeWidth="1.2"/>
        <path d="M28,14 L54,10 L60,28 L28,34 Z" fill="#dbeafe" stroke="#93c5fd" strokeWidth="0.8" opacity="0.75"/>
        <line x1="38" y1="12" x2="42" y2="34" stroke="#9ca3af" strokeWidth="1.1"/>
        <line x1="12" y1="30" x2="60" y2="28" stroke="#9ca3af" strokeWidth="0.6" opacity="0.5"/>
        <path d="M60,28 L88,32 L88,52 L60,48 Z" fill="#e8edf5" stroke="#9ca3af" strokeWidth="1.2"/>
        <path d="M60,28 L74,30 L74,36 L60,34 Z" fill="#dbeafe" stroke="#93c5fd" strokeWidth="0.7" opacity="0.7"/>
        <line x1="54" y1="10" x2="60" y2="48" stroke="#9ca3af" strokeWidth="1.4"/>
        <rect x="62" y="33" width="24" height="12" rx="2" fill="#fca5a5" stroke="#f87171" strokeWidth="0.9"/>
        <line x1="74" y1="33" x2="74" y2="45" stroke="#f87171" strokeWidth="0.8"/>
        <rect x="62" y="46" width="24" height="3.5" rx="1" fill="#fef3c7" stroke="#f59e0b" strokeWidth="0.7"/>
        <rect x="60" y="49" width="28" height="5" rx="1.5" fill="#e5e7eb" stroke="#9ca3af" strokeWidth="0.8"/>
        <rect x="68" y="49" width="12" height="4.5" rx="1" fill="#f9fafb" stroke="#9ca3af" strokeWidth="0.6"/>
        <circle cx="76" cy="54" r="9" fill="#f9fafb" stroke="#9ca3af" strokeWidth="1.2"/>
        <circle cx="76" cy="54" r="5.5" fill="#e5e7eb" stroke="#9ca3af" strokeWidth="0.9"/>
        <circle cx="76" cy="54" r="1.8" fill="#9ca3af"/>
        <circle cx="44" cy="52" r="7" fill="#f9fafb" stroke="#9ca3af" strokeWidth="1"/>
        <circle cx="44" cy="52" r="4.5" fill="#e5e7eb" stroke="#9ca3af" strokeWidth="0.8"/>
        <circle cx="44" cy="52" r="1.5" fill="#9ca3af"/>
        <circle cx="10" cy="51" r="6" fill="#f9fafb" stroke="#9ca3af" strokeWidth="1"/>
        <circle cx="10" cy="51" r="3.5" fill="#e5e7eb" stroke="#9ca3af" strokeWidth="0.7"/>
        <circle cx="10" cy="51" r="1.2" fill="#9ca3af"/>
      </g>
    </svg>
  );
}
function ProfileIcon({ flip }: { flip?: boolean }) {
  return (
    <svg viewBox="0 0 96 60" className="w-[3.4rem] h-[2.2rem]" fill="none" aria-hidden>
      <g transform={flip ? 'scale(-1,1) translate(-96,0)' : undefined}>
        <ellipse cx="48" cy="58" rx="40" ry="2.2" fill="#e5e7eb"/>
        <path d="M8,46 L8,40 Q9,36 13,34 L17,21 Q22,11 30,8 L36,4 Q39,3 44,3 L65,3 Q70,3 73,6 L78,15 Q82,22 84,32 L85,40 Q85,44 85,46 Z" fill="#f3f4f6" stroke="#9ca3af" strokeWidth="1.2"/>
        <path d="M30,8 L22,30 L48,30 L50,8 Z" fill="#dbeafe" stroke="#93c5fd" strokeWidth="0.9" opacity="0.75"/>
        <path d="M65,3 L73,9 L61,30 L52,30 L54,3 Z" fill="#dbeafe" stroke="#93c5fd" strokeWidth="0.9" opacity="0.75"/>
        <line x1="50" y1="3" x2="52" y2="30" stroke="#9ca3af" strokeWidth="1.3"/>
        <line x1="22" y1="30" x2="85" y2="40" stroke="#9ca3af" strokeWidth="0.7" opacity="0.5"/>
        <line x1="36" y1="4" x2="65" y2="3" stroke="#d1d5db" strokeWidth="0.8"/>
        <rect x="6" y="22" width="5" height="4" rx="1" fill="#e5e7eb" stroke="#9ca3af" strokeWidth="0.7"/>
        <path d="M8,46 Q8,57 19,57 Q30,57 30,46" fill="#f3f4f6" stroke="#9ca3af" strokeWidth="1.1"/>
        <path d="M63,46 Q63,57 74,57 Q85,57 85,46" fill="#f3f4f6" stroke="#9ca3af" strokeWidth="1.1"/>
        <circle cx="19" cy="49" r="10" fill="#f9fafb" stroke="#9ca3af" strokeWidth="1.2"/>
        <circle cx="19" cy="49" r="6" fill="#e5e7eb" stroke="#9ca3af" strokeWidth="0.9"/>
        <circle cx="19" cy="49" r="1.8" fill="#9ca3af"/>
        <circle cx="74" cy="49" r="10" fill="#f9fafb" stroke="#9ca3af" strokeWidth="1.2"/>
        <circle cx="74" cy="49" r="6" fill="#e5e7eb" stroke="#9ca3af" strokeWidth="0.9"/>
        <circle cx="74" cy="49" r="1.8" fill="#9ca3af"/>
      </g>
    </svg>
  );
}
function InteriorIcon() {
  return (
    <svg viewBox="0 0 80 80" className="w-11 h-11" fill="none" aria-hidden>
      <path d="M8,12 Q40,5 72,12 L68,40 Q40,35 12,40 Z" fill="#dbeafe" stroke="#93c5fd" strokeWidth="1" opacity="0.6"/>
      <line x1="8" y1="12" x2="12" y2="40" stroke="#6b7280" strokeWidth="3" strokeLinecap="round"/>
      <line x1="72" y1="12" x2="68" y2="40" stroke="#6b7280" strokeWidth="3" strokeLinecap="round"/>
      <rect x="10" y="42" width="60" height="9" rx="3" fill="#d1d5db" stroke="#9ca3af" strokeWidth="1"/>
      <rect x="26" y="42" width="28" height="7" rx="2" fill="#e5e7eb" stroke="#9ca3af" strokeWidth="0.7"/>
      <rect x="37" y="51" width="6" height="12" rx="2" fill="#d1d5db" stroke="#9ca3af" strokeWidth="0.8"/>
      <circle cx="40" cy="70" r="12" fill="none" stroke="#4b5563" strokeWidth="3.5"/>
      <line x1="40" y1="58" x2="40" y2="65" stroke="#4b5563" strokeWidth="2.8" strokeLinecap="round"/>
      <line x1="29" y1="76" x2="35" y2="71" stroke="#4b5563" strokeWidth="2.8" strokeLinecap="round"/>
      <line x1="51" y1="76" x2="45" y2="71" stroke="#4b5563" strokeWidth="2.8" strokeLinecap="round"/>
      <circle cx="40" cy="70" r="4" fill="#e5e7eb" stroke="#9ca3af" strokeWidth="1.2"/>
    </svg>
  );
}
function DashboardIcon() {
  return (
    <svg viewBox="0 0 80 80" className="w-11 h-11" fill="none" aria-hidden>
      <rect x="5" y="16" width="70" height="52" rx="6" fill="#f3f4f6" stroke="#9ca3af" strokeWidth="1.2"/>
      <rect x="14" y="20" width="52" height="40" rx="4" fill="#e5e7eb" stroke="#9ca3af" strokeWidth="0.9"/>
      <circle cx="29" cy="40" r="13" fill="#f9fafb" stroke="#9ca3af" strokeWidth="1.1"/>
      <path d="M18,46 A13,13 0 1,1 40,27" fill="none" stroke="#d1d5db" strokeWidth="1.5"/>
      <path d="M18,46 A13,13 0 0,1 36,28" fill="none" stroke="#6b7280" strokeWidth="1.5"/>
      <line x1="29" y1="40" x2="37" y2="31" stroke="#ef4444" strokeWidth="1.8" strokeLinecap="round"/>
      <circle cx="29" cy="40" r="2.2" fill="#6b7280"/>
      <circle cx="51" cy="40" r="13" fill="#f9fafb" stroke="#9ca3af" strokeWidth="1.1"/>
      <path d="M40,46 A13,13 0 1,1 62,27" fill="none" stroke="#d1d5db" strokeWidth="1.5"/>
      <path d="M40,46 A13,13 0 0,1 58,29" fill="none" stroke="#6b7280" strokeWidth="1.5"/>
      <line x1="51" y1="40" x2="45" y2="31" stroke="#ef4444" strokeWidth="1.8" strokeLinecap="round"/>
      <circle cx="51" cy="40" r="2.2" fill="#6b7280"/>
      <rect x="32" y="55" width="16" height="5" rx="2" fill="#bfdbfe" stroke="#93c5fd" strokeWidth="0.7"/>
    </svg>
  );
}
function TrunkIcon() {
  return (
    <svg viewBox="0 0 80 80" className="w-11 h-11" fill="none" aria-hidden>
      <path d="M14,44 Q40,8 66,44" fill="#f3f4f6" stroke="#9ca3af" strokeWidth="1.2" strokeDasharray="3,2"/>
      <path d="M14,44 Q40,56 66,44 L66,48 Q40,60 14,48 Z" fill="#e2e8f0" stroke="#9ca3af" strokeWidth="0.7"/>
      <path d="M10,48 L10,70 Q10,74 14,74 L66,74 Q70,74 70,70 L70,48 Q55,56 40,56 Q25,56 10,48 Z" fill="#f3f4f6" stroke="#9ca3af" strokeWidth="1.2"/>
      <rect x="12" y="49" width="14" height="12" rx="2" fill="#fca5a5" stroke="#f87171" strokeWidth="0.9"/>
      <rect x="54" y="49" width="14" height="12" rx="2" fill="#fca5a5" stroke="#f87171" strokeWidth="0.9"/>
      <rect x="12" y="62" width="14" height="4" rx="1" fill="#fef3c7" stroke="#f59e0b" strokeWidth="0.7"/>
      <rect x="54" y="62" width="14" height="4" rx="1" fill="#fef3c7" stroke="#f59e0b" strokeWidth="0.7"/>
      <rect x="29" y="63" width="22" height="8" rx="1.5" fill="#f9fafb" stroke="#9ca3af" strokeWidth="0.9"/>
      <circle cx="40" cy="44" r="2" fill="#9ca3af"/>
    </svg>
  );
}
function EngineIcon() {
  return (
    <svg viewBox="0 0 80 80" className="w-11 h-11" fill="none" aria-hidden>
      <path d="M12,40 Q40,6 68,40" fill="#f3f4f6" stroke="#9ca3af" strokeWidth="1.2" strokeDasharray="3,2"/>
      <path d="M12,40 Q40,50 68,40 L68,44 Q40,54 12,44 Z" fill="#e2e8f0" stroke="#9ca3af" strokeWidth="0.7"/>
      <rect x="24" y="14" width="32" height="22" rx="3" fill="#e5e7eb" stroke="#9ca3af" strokeWidth="1"/>
      <line x1="24" y1="20" x2="56" y2="20" stroke="#9ca3af" strokeWidth="0.6"/>
      <line x1="24" y1="26" x2="56" y2="26" stroke="#9ca3af" strokeWidth="0.6"/>
      <line x1="24" y1="32" x2="56" y2="32" stroke="#9ca3af" strokeWidth="0.6"/>
      <circle cx="19" cy="22" r="5" fill="#d1d5db" stroke="#9ca3af" strokeWidth="0.9"/>
      <circle cx="61" cy="22" r="5" fill="#d1d5db" stroke="#9ca3af" strokeWidth="0.9"/>
      <rect x="31" y="8" width="18" height="8" rx="2" fill="#d1d5db" stroke="#9ca3af" strokeWidth="0.8"/>
      <path d="M10,44 L10,68 Q10,72 14,72 L66,72 Q70,72 70,68 L70,44 Q55,52 40,52 Q25,52 10,44 Z" fill="#f3f4f6" stroke="#9ca3af" strokeWidth="1.2"/>
      <rect x="12" y="46" width="16" height="10" rx="2" fill="#fef9c3" stroke="#f59e0b" strokeWidth="0.9"/>
      <rect x="52" y="46" width="16" height="10" rx="2" fill="#fef9c3" stroke="#f59e0b" strokeWidth="0.9"/>
      <rect x="28" y="47" width="24" height="14" rx="2" fill="#e5e7eb" stroke="#9ca3af" strokeWidth="0.8"/>
      <line x1="28" y1="51" x2="52" y2="51" stroke="#9ca3af" strokeWidth="0.5"/>
      <line x1="28" y1="55" x2="52" y2="55" stroke="#9ca3af" strokeWidth="0.5"/>
      <line x1="36" y1="47" x2="36" y2="61" stroke="#9ca3af" strokeWidth="0.5"/>
      <line x1="44" y1="47" x2="44" y2="61" stroke="#9ca3af" strokeWidth="0.5"/>
      <circle cx="40" cy="40" r="2" fill="#9ca3af"/>
    </svg>
  );
}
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
  const res = await fetch(uploadURL, { method: 'PUT', body: file, headers: { 'Content-Type': file.type || 'application/octet-stream' } });
  if (!res.ok) throw new Error("Échec de l'upload");
}

const STEPS = [
  { n: 1, label: 'Véhicule',     icon: Car          },
  { n: 2, label: 'Photos',       icon: Camera       },
  { n: 3, label: 'Publication',  icon: Tag          },
  { n: 4, label: 'Vérification', icon: ShieldCheck  },
  { n: 5, label: 'Services',     icon: Wrench       },
  { n: 6, label: 'Paiement',     icon: CheckCircle2 },
];

// ── Step indicator ──────────────────────────────────────────────────────────
function StepIndicator({ current }: { current: number }) {
  return (
    <div className="flex items-center gap-0">
      {STEPS.map((s, i) => {
        const Icon = s.icon;
        const done   = current > s.n;
        const active = current === s.n;
        return (
          <React.Fragment key={s.n}>
            <div className="flex flex-col items-center gap-1">
              <div className={`w-10 h-10 rounded-full flex items-center justify-center transition-all border-2 ${
                done   ? 'bg-[#040e24] border-[#040e24] text-white'
                : active ? 'bg-amber-400 border-amber-400 text-white'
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
              <span className={`text-xs font-medium whitespace-nowrap ${active ? 'text-amber-400' : 'text-muted-foreground'}`}>
                {s.label}
              </span>
            </div>
            {i < STEPS.length - 1 && (
              <div className={`h-0.5 flex-1 mx-3 mb-4 transition-all ${current > s.n ? 'bg-accent' : 'bg-gray-200'}`} />
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}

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

function Field({ label, required, hint, children }: { label: string; required?: boolean; hint?: string; children: React.ReactNode }) {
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

const VEHICLE_COLORS = [
  { value: 'blanc',   label: 'Blanc',             hex: '#FFFFFF' },
  { value: 'noir',    label: 'Noir',              hex: '#1a1a1a' },
  { value: 'gris',    label: 'Gris / Argent',     hex: '#9ca3af' },
  { value: 'rouge',   label: 'Rouge',             hex: '#dc2626' },
  { value: 'bleu',    label: 'Bleu',              hex: '#2563eb' },
  { value: 'vert',    label: 'Vert',              hex: '#16a34a' },
  { value: 'beige',   label: 'Beige / Champagne', hex: '#d4b896' },
  { value: 'marron',  label: 'Marron / Bordeaux', hex: '#7c3a2d' },
  { value: 'orange',  label: 'Orange',            hex: '#ea580c' },
  { value: 'jaune',   label: 'Jaune',             hex: '#eab308' },
  { value: 'autre',   label: 'Autre',             hex: '#e5e7eb' },
];

export default function SellToDealerPage() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const { isAuthenticated, user } = useAuth();
  const createListing = useCreateListing();

  const [step, setStep] = useState(1);
  const [identityVerified, setIdentityVerified] = useState(false);
  const [verificationRole, setVerificationRole] = useState<'owner' | 'representative' | null>(null);
  const [vinScanOpen,   setVinScanOpen]   = useState(false);
  const [extraMakes,    setExtraMakes]    = useState<string[]>([]);
  const [extraModels,   setExtraModels]   = useState<Record<string, string[]>>({});

  const [formData, setFormData] = useState({
    make: '', model: '',
    year: new Date().getFullYear().toString(),
    price: '', minPrice: '', mileage: '', location: '',
    vehicleType: 'car', condition: 'used', fuelType: 'essence', engineSize: '', color: '', description: '',
    durationDays: 30,
  });
  const [features, setFeatures]           = useState<string[]>([]);
  const toggleFeature = (key: string) =>
    setFeatures(f => f.includes(key) ? f.filter(x => x !== key) : [...f, key]);
  const [paymentMethods, setPaymentMethods] = useState<string[]>([]);
  const togglePayment = (key: string) =>
    setPaymentMethods(f => f.includes(key) ? f.filter(x => x !== key) : [...f, key]);
  const [images, setImages]               = useState<MediaFile[]>([]);
  const [mainImageId, setMainImageId]     = useState<string | null>(null);
  const [video, setVideo]                 = useState<MediaFile | null>(null);
  const [submitting, setSubmitting]       = useState(false);

  // ── Step 4 — network broadcast + payment state ─────────────────────────────
  const [radiusProvider, setRadiusProvider] = useState('');
  const [radiusPhone,    setRadiusPhone]    = useState(() => (user as any)?.phone ?? '');

  const { mutate: initiateMobileMoney, isPending: paymentPending } = useInitiateMobileMoneyPayment();

  // Flat network broadcast fee + card content from admin settings
  const { data: natPriceData }    = useGetSiteSetting('dealer_radius_national_price',      { query: { retry: false } as any });
  const { data: networkDescData } = useGetSiteSetting('dealer_network_card_description',   { query: { retry: false } as any });
  const { data: networkImgData }  = useGetSiteSetting('dealer_network_card_image',         { query: { retry: false } as any });
  const parseNum = (data: any, fallback: number) => {
    const v = data?.value ? parseInt(data.value, 10) : NaN;
    return isNaN(v) ? fallback : v;
  };
  const networkFee    = parseNum(natPriceData, 100_000);
  const networkDesc   = (networkDescData as any)?.value || null;
  const networkImgUrl = (networkImgData as any)?.value
    ? `/api/storage/objects/${((networkImgData as any).value as string).replace(/^\/objects\//, '')}`
    : null;

  // ── Step 5 — services settings ──────────────────────────────────────────────
  const { data: technicianCitiesData } = useGetSiteSetting('mechanic_technician_cities',  { query: { retry: false } as any });
  const { data: inspectionFeeData }    = useGetSiteSetting('mechanic_inspection_fee',     { query: { retry: false } as any });
  const { data: managedFeeData }       = useGetSiteSetting('managed_service_fee',         { query: { retry: false } as any });
  const { data: mechCardImgData }      = useGetSiteSetting('mechanic_check_card_image',   { query: { retry: false } as any });
  const { data: managedCardImgData }   = useGetSiteSetting('managed_service_card_image',  { query: { retry: false } as any });
  const { data: mechBadgeImgData }     = useGetSiteSetting('mechanic_badge_image',         { query: { retry: false } as any });
  const { data: conciergeBadgeImgData }= useGetSiteSetting('concierge_badge_image',        { query: { retry: false } as any });
  const { data: conciergeEnabledData } = useGetSiteSetting('concierge_enabled',           { query: { retry: false } as any });
  const { data: conciergeMinData }     = useGetSiteSetting('concierge_min_price',         { query: { retry: false } as any });

  const technicianCities: string[] = ((technicianCitiesData as any)?.value ?? 'Abidjan')
    .split(',').map((c: string) => c.trim()).filter(Boolean);
  const sellerCity = formData.location.split(',')[0]?.trim() ?? '';
  const hasDedicatedTechnician = sellerCity
    ? technicianCities.some(c => c.toLowerCase() === sellerCity.toLowerCase())
    : true;
  const inspectionFee     = Number((inspectionFeeData as any)?.value ?? 25_000);
  const managedServiceFee = Number((managedFeeData as any)?.value ?? 5);
  const conciergeEnabled  = (conciergeEnabledData as any)?.value !== 'false';
  const conciergeMinPrice = Number((conciergeMinData as any)?.value ?? 0);
  const listingPrice      = Number(formData.price.replace(/\s/g, '')) || 0;
  const showConciergeCard = conciergeEnabled && (conciergeMinPrice === 0 || listingPrice >= conciergeMinPrice);
  const mechCardImgUrl    = (mechCardImgData as any)?.value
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

  // Services state
  const [wantsVehicleCheck,   setWantsVehicleCheck]   = useState<boolean | null>(null);
  const [wantsManagedService, setWantsManagedService] = useState<boolean | null>(null);
  const [inspectionDate,      setInspectionDate]      = useState('');
  const [inspectionTime,      setInspectionTime]      = useState('');
  const [inspectionConfirmed, setInspectionConfirmed] = useState(false);
  const [originalInspectionDate, setOriginalInspectionDate] = useState('');
  const [originalInspectionTime, setOriginalInspectionTime] = useState('');
  const [availableSlots, setAvailableSlots] = useState<{ time: string; available: boolean }[]>([]);
  const [slotsLoading,   setSlotsLoading]   = useState(false);
  const [calendarMonth,  setCalendarMonth]  = useState<{ year: number; month: number }>(() => {
    const d = new Date(); return { year: d.getFullYear(), month: d.getMonth() };
  });

  const imageInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const wizardImageInputRef = useRef<HTMLInputElement>(null);
  const wizardCameraInputRef = useRef<HTMLInputElement>(null);
  const wizardVideoInputRef = useRef<HTMLInputElement>(null);
  const [photoMode, setPhotoMode] = useState<'wizard' | 'grid'>('wizard');
  const [wizardSlot, setWizardSlot] = useState(0);
  const [hideNumberPlate, setHideNumberPlate] = useState(false);
  const token = localStorage.getItem('automoto_token') ?? '';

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
    const toAdd = picked.slice(0, MAX_IMAGES - images.length);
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

  const handleWizardImagePick = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (!picked.length) return;
    const toAdd = picked.slice(0, MAX_IMAGES - images.length);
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

  const reset = () => {
    setFormData({ make: '', model: '', year: new Date().getFullYear().toString(), price: '', minPrice: '', mileage: '', location: '', vehicleType: 'car', condition: 'used', fuelType: 'essence', engineSize: '', color: '', description: '', durationDays: 30 });
    setFeatures([]); setPaymentMethods([]);
    setImages([]); setVideo(null); setMainImageId(null);
    setStep(1);
  };

  const handleClose = () => { reset(); setLocation('/sell'); };

  const allUploading = [...images, ...(video ? [video] : [])].some(m => m.status === 'uploading' || m.status === 'pending');

  const handleVinDecoded = (data: VinDecodedData) => {
    const rawMake  = (data.make  ?? '').trim();
    const rawModel = (data.model ?? '').trim();

    const resolvedMake  = MAKES.find(m => m.toLowerCase() === rawMake.toLowerCase()) ?? rawMake;
    const staticModels  = resolvedMake ? modelsForMake(resolvedMake) : [];
    const resolvedModel = staticModels.find(m => m.toLowerCase() === rawModel.toLowerCase()) ?? rawModel;

    if (resolvedMake && !MAKES.includes(resolvedMake)) {
      setExtraMakes(prev => prev.includes(resolvedMake) ? prev : [...prev, resolvedMake]);
    }
    if (resolvedMake && resolvedModel && !staticModels.includes(resolvedModel)) {
      setExtraModels(prev => {
        const cur = prev[resolvedMake] ?? [];
        return cur.includes(resolvedModel) ? prev : { ...prev, [resolvedMake]: [...cur, resolvedModel] };
      });
    }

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
    }));
    const filled = [resolvedMake, resolvedModel, data.year].filter(Boolean).join(' ');
    toast({ title: 'Formulaire pré-rempli ✓', description: filled || 'VIN décodé avec succès' });
  };

  const validateStep1 = () => {
    if (!formData.make)     { toast({ title: 'Marque requise',       description: 'Veuillez sélectionner une marque', variant: 'destructive' }); return false; }
    if (!formData.model)    { toast({ title: 'Modèle requis',        description: 'Veuillez saisir un modèle',        variant: 'destructive' }); return false; }
    if (!formData.year)     { toast({ title: 'Année requise',        variant: 'destructive' }); return false; }
    if (!formData.location) { toast({ title: 'Localisation requise', variant: 'destructive' }); return false; }
    return true;
  };

  const validateStep3 = () => {
    if (!formData.price) { toast({ title: 'Prix requis', description: 'Veuillez saisir un prix indicatif', variant: 'destructive' }); return false; }

    return true;
  };

  const validateStep4 = () => {
    if (!identityVerified) {
      toast({ title: 'Vérification requise', description: 'Veuillez vérifier votre identité avant de continuer.', variant: 'destructive' });
      return false;
    }
    return true;
  };

  const validateStep5 = () => {
    if (wantsVehicleCheck === null) {
      toast({ title: 'Contrôle mécanique', description: 'Veuillez répondre à la question sur le contrôle mécanique.', variant: 'destructive' });
      return false;
    }
    if (wantsVehicleCheck === true && !(inspectionConfirmed && inspectionDate && inspectionTime)) {
      toast({ title: 'Créneau requis', description: "Veuillez confirmer votre rendez-vous de contrôle pour continuer.", variant: 'destructive' });
      return false;
    }
    return true;
  };

  const handleNext = () => {
    if (!import.meta.env.DEV) {
      if (step === 1 && !validateStep1()) return;
      if (step === 3 && !validateStep3()) return;
      if (step === 4 && !validateStep4()) return;
      if (step === 5 && !validateStep5()) return;
    }
    setStep(s => Math.min(s + 1, TOTAL_STEPS));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const handleBack = () => {
    // On the verification step, go back to the role picker first
    // rather than exiting the step entirely.
    if (step === 4 && verificationRole !== null) {
      setVerificationRole(null);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setStep(s => Math.max(s - 1, 1));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async () => {
    if (!isAuthenticated) { setLocation('/login'); return; }
    if (!radiusProvider) { toast({ title: 'Opérateur requis', description: 'Choisissez votre opérateur mobile money', variant: 'destructive' }); return; }
    if (!radiusPhone.trim()) { toast({ title: 'Numéro requis', description: 'Entrez votre numéro mobile money', variant: 'destructive' }); return; }
    if (allUploading) { toast({ title: 'Upload en cours', description: 'Veuillez attendre la fin des uploads', variant: 'destructive' }); return; }

    setSubmitting(true);
    try {
      const listing = await new Promise<any>((resolve, reject) => {
        createListing.mutate({
          data: {
            title: `${formData.make} ${formData.model} ${formData.year}`.trim(),
            make: formData.make, model: formData.model,
            year: parseInt(formData.year),
            price: parseInt(formData.price),
            minPrice: formData.minPrice ? parseInt(formData.minPrice) : undefined,
            mileage: formData.mileage ? parseInt(formData.mileage) : undefined,
            location: formData.location,
            vehicleType: formData.vehicleType as any,
            condition: formData.condition as any,
            fuelType: formData.vehicleType !== 'ev' ? formData.fuelType as any : undefined,
            engineSize: formData.vehicleType !== 'ev' ? (formData.engineSize || undefined) : undefined,
            color: formData.color || undefined,
            description: formData.description,
            durationDays: formData.durationDays as any,
            features,
            paymentMethods,
            ...(wantsManagedService === true ? { wantsManagedService: true } : {}),
          }
        }, { onSuccess: resolve, onError: reject });
      });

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

      // Initiate mobile money payment for dealer radius broadcast
      initiateMobileMoney(
        {
          data: {
            listingId:          listing.id,
            provider:           radiusProvider as any,
            phone:              radiusPhone.trim(),
            amount:             0, // server derives from settings
            returnUrl:          `${window.location.origin}/account?dealer_radius_pending=1`,
            featureType:        'dealer_radius' as any,
            radiusKm:           undefined, // always national broadcast
            ...(wantsVehicleCheck ? { includeInspectionFee: true } : {}),
          } as any,
        },
        {
          onSuccess: (result: any) => {
            const redirectUrl: string = result.redirectUrl ?? '';
            // In dev mode the redirectUrl is the /dev-complete/ endpoint which
            // requires an Authorization header that browser navigation cannot send.
            // Call it via fetch (with the token) then navigate to account manually.
            if (redirectUrl.includes('/dev-complete/')) {
              // Server builds devCompleteUrl with http:// (proxy strips TLS).
              // Upgrade to https so browsers don't block a mixed-content fetch.
              const safeUrl = redirectUrl.replace(/^http:\/\//, 'https://');
              fetch(safeUrl, {
                headers: { Authorization: `Bearer ${token}` },
              }).catch(() => {}).finally(() => {
                setSubmitting(false);
                setLocation('/account');
              });
            } else {
              // Production: redirect to the real payment gateway
              window.location.href = redirectUrl;
            }
          },
          onError: (err: any) => {
            const msg = err?.response?.data?.error ?? "Erreur lors de l'initialisation du paiement.";
            toast({ title: 'Erreur paiement', description: msg, variant: 'destructive' });
            setSubmitting(false);
          },
        },
      );
    } catch {
      toast({ title: 'Erreur', description: "Impossible de soumettre l'annonce", variant: 'destructive' });
      setSubmitting(false);
    }
  };

  const engines = enginesForModel(formData.make, formData.model);
  const availablePM   = PAYMENT_METHODS.filter(m => m.available);
  const unavailablePM = PAYMENT_METHODS.filter(m => !m.available);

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
              Pour vendre votre véhicule, vous devez d'abord vérifier votre identité. Cela garantit la sécurité des transactions pour tous les utilisateurs.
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
        <div className="max-w-[1320px] mx-auto px-4 sm:px-6 py-5 flex items-center justify-between">
          <div>
            <h1 className="text-lg font-bold">Vendre à un concessionnaire</h1>
            <p className="text-white/60 text-xs mt-0.5">Étape {step} sur {TOTAL_STEPS} — Gratuit</p>
          </div>
          <button type="button" onClick={handleClose} className="text-white/50 hover:text-white transition-colors text-sm">
            Annuler
          </button>
        </div>
      </div>

      {/* Step indicator */}
      <div className="bg-white border-b border-gray-200 sticky top-0 z-10">
        <div className="max-w-[1320px] mx-auto px-4 sm:px-6 py-5">
          <StepIndicator current={step} />
        </div>
      </div>

      {/* Content */}
      <div className="max-w-[1320px] mx-auto px-4 sm:px-6 py-8 space-y-5">

        {/* ══ STEP 1 — VÉHICULE ════════════════════════════════════════ */}
        {step === 1 && (
          <>
            {/* VIN scanner hero — top of form */}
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
                <Field label="Année" required>
                  <Input type="number" min="1900" max={new Date().getFullYear() + 1} value={formData.year} onChange={e => setFormData(f => ({ ...f, year: e.target.value }))} />
                </Field>
                <Field label="Kilométrage">
                  <Input type="number" min="0" value={formData.mileage} onChange={e => setFormData(f => ({ ...f, mileage: e.target.value }))} placeholder="Ex: 45 000" />
                </Field>
              </div>
            </SectionCard>

            <SectionCard title="Description">
              <Field label="Décrivez votre véhicule">
                <Textarea rows={4} autoCapitalize="sentences" value={formData.description} onChange={e => setFormData(f => ({ ...f, description: e.target.value }))} placeholder="Équipements, historique, état général, raison de la vente…" />
              </Field>
            </SectionCard>
          </>
        )}

        {/* ══ STEP 2 — PHOTOS ══════════════════════════════════════════ */}
        {step === 2 && (
          <>
            <SectionCard title="Photos & Vidéo" subtitle="Suivez le guide pour présenter le véhicule sous son meilleur jour.">
              {/* ── WIZARD MODE ── */}
              {photoMode === 'wizard' ? (() => {
                const isVideoStep = wizardSlot === PHOTO_SLOTS.length;
                const slot = !isVideoStep ? PHOTO_SLOTS[wizardSlot] : null;
                const guideImg = slot ? SLOT_IMAGE[slot.kind] : null;
                const totalSteps = PHOTO_SLOTS.length + 1;
                const filledCount = images.length + (video ? 1 : 0);
                return (
                  <div className="space-y-5">
                    {/* Progress bar */}
                    <div>
                      <div className="flex justify-start items-center mb-2">
                        <span className="text-xs text-gray-400">Étape {wizardSlot + 1} / {totalSteps}</span>
                      </div>
                      <div className="flex gap-0.5">
                        {PHOTO_SLOTS.map((_, i) => (
                          <button key={i} type="button" onClick={() => setWizardSlot(i)}
                            className={`h-1.5 flex-1 rounded-full transition-colors ${
                              images[i] ? 'bg-accent' : i === wizardSlot ? 'bg-accent/40' : 'bg-gray-200 hover:bg-gray-300'
                            }`} />
                        ))}
                        <button type="button" onClick={() => setWizardSlot(PHOTO_SLOTS.length)}
                          className={`h-1.5 flex-1 rounded-full transition-colors ${
                            video ? 'bg-accent' : wizardSlot === PHOTO_SLOTS.length ? 'bg-accent/40' : 'bg-gray-200 hover:bg-gray-300'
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
                                {`Photo ${wizardSlot + 1} sur ${PHOTO_SLOTS.length}`}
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
                            <button type="button" onClick={() => setWizardSlot(s => s - 1)}
                              className="flex items-center gap-1 px-3 py-2 rounded-lg border border-gray-200 text-sm text-gray-600 hover:bg-gray-50 transition-colors">
                              <ChevronLeft className="w-4 h-4" /> Précédent
                            </button>
                          )}
                          <button type="button"
                            onClick={() => { wizardSlot >= PHOTO_SLOTS.length ? setPhotoMode('grid') : setWizardSlot(s => s + 1); }}
                            className="flex-1 flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-gray-100 hover:bg-gray-200 text-sm font-medium text-gray-700 transition-colors">
                            {wizardSlot >= PHOTO_SLOTS.length ? 'Voir toutes les photos' : <>{images.length > wizardSlot ? 'Suivant' : 'Passer'} <ChevronRight className="w-4 h-4" /></>}
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Footer */}
                    <div className="flex items-center justify-between pt-2 border-t border-gray-100">
                      <p className="text-[11px] text-muted-foreground">{images.length}/{MAX_IMAGES} photos · La première sera affichée en couverture</p>
                      <button type="button" onClick={() => setPhotoMode('grid')}
                        className="text-[11px] text-gray-400 hover:text-gray-600 underline transition-colors">Voir la grille</button>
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
                <div className="grid grid-cols-4 sm:grid-cols-5 gap-2">
                  {PHOTO_SLOTS.map((slot, i) => {
                    const img = images[i];
                    if (img) {
                      const isMain = img.id === mainImageId;
                      return (
                        <div key={img.id} className={`relative aspect-square rounded-xl overflow-hidden bg-muted group border-2 transition-colors ${isMain ? 'border-accent' : 'border-border'}`}>
                          <img src={img.previewUrl} alt="" className="w-full h-full object-cover" />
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
                          <button type="button" onClick={() => setMainImageId(img.id)} disabled={isMain}
                            className={`absolute bottom-0 left-0 right-0 flex items-center justify-center gap-1 py-1 transition-colors ${isMain ? 'bg-accent/90 text-accent-foreground cursor-default' : 'bg-black/45 text-white hover:bg-black/65 cursor-pointer'}`}
                            title={isMain ? 'Photo principale' : 'Définir comme photo principale'}>
                            <Star className={`w-3 h-3 ${isMain ? 'fill-accent-foreground' : 'fill-yellow-300'}`} />
                            <span className="text-[9px] font-semibold leading-none">{isMain ? 'Photo principale' : 'Définir en principale'}</span>
                          </button>
                          <button type="button" onClick={() => removeImage(img.id)}
                            className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-black/60 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity hover:bg-red-600">
                            <X className="w-2.5 h-2.5" />
                          </button>
                        </div>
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
                            <Camera className={`z-10 w-4 h-4 text-gray-400 group-hover:text-gray-500 transition-colors ${guideImg.hideLabel ? 'absolute top-1.5 right-1.5' : 'relative'}`} />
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
              </div>
              )}
              <input ref={wizardImageInputRef} type="file" accept="image/*" className="hidden" onChange={handleWizardImagePick} />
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

        {/* ══ STEP 3 — PRIX & DÉTAILS ══════════════════════════════════ */}
        {step === 3 && (
          <>
            <SectionCard title="Prix de vente souhaité" subtitle="Indiquez le prix que vous espérez obtenir — les concessionnaires feront leurs offres en dessous ou en dessus">
              <div className="grid grid-cols-2 gap-4">
                <Field label="Prix souhaité (FCFA)" required>
                  <Input type="number" min="0" value={formData.price} onChange={e => setFormData(f => ({ ...f, price: e.target.value }))} placeholder="Ex: 7 500 000" />
                </Field>
                <Field label="Prix minimum accepté (FCFA)" hint="Confidentiel — visible uniquement par vous. Guide vos négociations.">
                  <Input type="number" min="0" value={formData.minPrice} onChange={e => setFormData(f => ({ ...f, minPrice: e.target.value }))} placeholder="Ex: 6 500 000" />
                </Field>
              </div>
            </SectionCard>

            {/* Network broadcast card */}
            <div className="rounded-2xl border-2 border-gray-200 bg-white overflow-hidden shadow-sm">
              <div className="flex flex-col lg:flex-row">
                {/* Left — content */}
                <div className="flex-1 p-8 space-y-6">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-foreground/10 flex items-center justify-center flex-shrink-0">
                      <Globe className="w-5 h-5 text-foreground" />
                    </div>
                    <div>
                      <p className="font-bold text-xl leading-tight text-foreground">Diffusion nationale — réseau AutoMoto</p>
                      <p className="text-xs text-muted-foreground mt-0.5">Couverture complète, un seul paiement</p>
                    </div>
                  </div>

                  {networkDesc ? (
                    <p className="text-sm text-muted-foreground leading-relaxed">{networkDesc}</p>
                  ) : (
                    <p className="text-sm text-muted-foreground leading-relaxed">
                      Votre annonce sera partagée avec{' '}
                      <span className="text-foreground font-semibold">+200 concessionnaires agréés</span>{' '}
                      partout en Côte d'Ivoire, ainsi qu'avec nos{' '}
                      <span className="text-foreground font-semibold">exportateurs partenaires</span>{' '}
                      en Afrique de l'Ouest. Chaque concessionnaire recevra votre annonce et pourra vous soumettre une offre — libre à vous de l'accepter ou de la refuser.
                    </p>
                  )}

                  <div className="grid grid-cols-2 gap-3">
                    {([
                      { label: 'Concessionnaires', value: '+200' },
                      { label: 'Pays sous-région', value: '6' },
                      { label: 'Durée de diffusion', value: '30 jours' },
                      { label: 'Acheteurs potentiels', value: '+50 000' },
                    ] as const).map(s => (
                      <div key={s.label} className="rounded-xl bg-gray-50 border border-gray-100 px-4 py-3">
                        <p className="text-xl font-bold tabular-nums text-foreground">{s.value}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">{s.label}</p>
                      </div>
                    ))}
                  </div>

                  <div className="flex items-end justify-between pt-3 border-t border-gray-200">
                    <p className="text-sm text-muted-foreground">Forfait unique — diffusion immédiate</p>
                    <div className="text-right">
                      <p className="text-3xl font-bold tabular-nums text-foreground">{new Intl.NumberFormat('fr-FR').format(networkFee)}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">FCFA</p>
                    </div>
                  </div>
                </div>

                {/* Right — admin image or fallback SVG diagram */}
                <div className="lg:w-80 flex-shrink-0 bg-gray-50 border-t lg:border-t-0 lg:border-l border-gray-200 flex items-center justify-center p-6">
                  {networkImgUrl ? (
                    <img src={networkImgUrl} alt="Réseau concessionnaires AutoMoto" className="w-full h-full object-contain rounded-xl" />
                  ) : (
                  <svg viewBox="0 0 280 240" className="w-full max-w-[280px]" aria-hidden="true">
                    <defs>
                      <radialGradient id="hubGlow" cx="50%" cy="50%" r="50%">
                        <stop offset="0%" stopColor="#ffffff" stopOpacity="0.3" />
                        <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
                      </radialGradient>
                    </defs>

                    {/* Surrounding region — faint */}
                    <ellipse cx="140" cy="120" rx="128" ry="108" fill="white" fillOpacity="0.03" stroke="white" strokeOpacity="0.06" strokeWidth="1" />

                    {/* Ivory Coast outline */}
                    <path
                      d="M55,180 L50,160 L45,135 L48,105 L55,80 L65,58 L82,40 L108,30 L145,28 L175,33 L210,50 L218,78 L220,108 L215,135 L210,158 L215,178 L208,196 L185,206 L158,210 L128,208 L96,204 L75,196 L60,188 Z"
                      fill="white" fillOpacity="0.08"
                      stroke="white" strokeOpacity="0.25" strokeWidth="1.5"
                    />

                    {/* CI label */}
                    <text x="130" y="122" textAnchor="middle" fill="white" fillOpacity="0.35" fontSize="9" fontWeight="600" letterSpacing="1.5">CÔTE D'IVOIRE</text>

                    {/* Lines from hub to CI dealers */}
                    {([
                      [138, 118], [162, 90], [80, 192], [56, 130],
                      [108, 128], [158, 44], [200, 128], [138, 158], [204, 84],
                    ] as [number,number][]).map(([x, y], i) => (
                      <line key={i} x1="206" y1="194" x2={x} y2={y}
                        stroke="white" strokeOpacity="0.25" strokeWidth="1"
                        strokeDasharray="3 3" />
                    ))}

                    {/* Lines from hub to sub-regional exporters */}
                    {([
                      [248, 168], [22, 155], [26, 108], [152, 10], [248, 112],
                    ] as [number,number][]).map(([x, y], i) => (
                      <line key={i} x1="206" y1="194" x2={x} y2={y}
                        stroke="#60a5fa" strokeOpacity="0.4" strokeWidth="1"
                        strokeDasharray="4 4" />
                    ))}

                    {/* CI dealer dots */}
                    {([
                      [138, 118], [162, 90], [80, 192], [56, 130],
                      [108, 128], [158, 44], [200, 128], [138, 158], [204, 84],
                    ] as [number,number][]).map(([x, y], i) => (
                      <circle key={i} cx={x} cy={y} r="3.5" fill="white" fillOpacity="0.7" />
                    ))}

                    {/* Sub-regional exporter dots */}
                    {([
                      [248, 168], [22, 155], [26, 108], [152, 10], [248, 112],
                    ] as [number,number][]).map(([x, y], i) => (
                      <circle key={i} cx={x} cy={y} r="4" fill="#60a5fa" fillOpacity="0.8" />
                    ))}

                    {/* Hub glow */}
                    <circle cx="206" cy="194" r="18" fill="url(#hubGlow)" />
                    {/* Hub ring */}
                    <circle cx="206" cy="194" r="8" fill="none" stroke="white" strokeOpacity="0.4" strokeWidth="1.5" />
                    {/* Hub dot */}
                    <circle cx="206" cy="194" r="5" fill="white" />

                    {/* Hub label */}
                    <text x="206" y="216" textAnchor="middle" fill="white" fillOpacity="0.7" fontSize="7.5" fontWeight="700">Abidjan</text>

                    {/* Legend */}
                    <circle cx="20" cy="224" r="3.5" fill="white" fillOpacity="0.7" />
                    <text x="28" y="227" fill="white" fillOpacity="0.5" fontSize="7">Concessionnaires CI</text>
                    <circle cx="130" cy="224" r="3.5" fill="#60a5fa" fillOpacity="0.8" />
                    <text x="138" y="227" fill="white" fillOpacity="0.5" fontSize="7">Exportateurs sous-région</text>
                  </svg>
                  )}
                </div>
              </div>
            </div>

            <SectionCard title="Modes de paiement acceptés" subtitle="Comment souhaitez-vous être payé ?">
              <div className="grid grid-cols-2 gap-3">
                {BUYER_PAYMENT_METHODS.filter(m => m.available).map(m => (
                  <button key={m.key} type="button" onClick={() => togglePayment(m.key)}
                    className={`px-3 py-2.5 rounded-lg border-2 text-sm font-medium transition-all ${
                      paymentMethods.includes(m.key) ? 'border-foreground bg-foreground text-white' : 'border-gray-200 text-gray-700 hover:border-gray-400 hover:bg-gray-100'
                    }`}>
                    {m.label}
                  </button>
                ))}
                {BUYER_PAYMENT_METHODS.filter(m => !m.available).map(m => (
                  <button key={m.key} type="button" disabled
                    className="flex items-center justify-between px-3 py-2.5 rounded-lg border-2 text-sm font-medium border-border bg-muted/30 text-muted-foreground/50 cursor-not-allowed">
                    <span>{m.label}</span><span className="text-[10px] ml-1">Bientôt</span>
                  </button>
                ))}
              </div>
            </SectionCard>

            {/* Summary */}
            <SectionCard title="Récapitulatif" subtitle="Vérifiez avant de continuer">
              <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
                {[
                  ['Véhicule', `${formData.make} ${formData.model} ${formData.year}`.trim() || '—'],
                  ['Type', { car: 'Voiture', motorbike: 'Moto', van: 'Camion / Van', ev: 'Électrique' }[formData.vehicleType] ?? formData.vehicleType],
                  ['État', formData.condition === 'new' ? 'Neuf' : 'Occasion'],
                  ['Kilométrage', formData.mileage ? `${Number(formData.mileage).toLocaleString('fr-FR')} km` : '—'],
                  ['Localisation', formData.location || '—'],
                  ['Prix souhaité', formData.price ? `${Number(formData.price).toLocaleString('fr-FR')} FCFA` : '—'],
                ].map(([k, v]) => (
                  <React.Fragment key={k}>
                    <dt className="text-muted-foreground">{k}</dt>
                    <dd className="font-medium">{v}</dd>
                  </React.Fragment>
                ))}
              </dl>
            </SectionCard>
          </>
        )}

        {/* ══ STEP 6 — PAIEMENT ════════════════════════════════════════ */}
        {step === 6 && (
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

            <SectionCard title="Choisissez votre méthode de paiement">
              {/* Line items */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">Diffusion réseau national AutoMoto</span>
                  <span className="text-xs font-semibold text-foreground">{new Intl.NumberFormat('fr-FR').format(networkFee)} FCFA</span>
                </div>
                {wantsVehicleCheck && (
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">Contrôle mécanique 18 points{inspectionDate && inspectionTime ? ` — ${new Date(inspectionDate + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} à ${inspectionTime}` : ''}</span>
                    <span className="text-xs font-semibold text-foreground">{new Intl.NumberFormat('fr-FR').format(inspectionFee)} FCFA</span>
                  </div>
                )}
              </div>

              {/* Total row */}
              {(() => {
                const grandTotal = networkFee + (wantsVehicleCheck ? inspectionFee : 0);
                return (
                  <div className="flex items-center justify-between pt-3 mt-3 border-t border-gray-200">
                    <p className="text-sm font-semibold text-foreground">Total à payer</p>
                    <span className="text-sm font-bold text-foreground">{new Intl.NumberFormat('fr-FR').format(grandTotal)} FCFA</span>
                  </div>
                );
              })()}

              {/* Payment method + number */}
              <div className="mt-5 pt-5 border-t border-gray-200 space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {availablePM.map(m => (
                    <button key={m.key} type="button" onClick={() => setRadiusProvider(m.key)}
                      className={`px-3 py-2.5 rounded-lg border-2 text-sm font-medium transition-all ${
                        radiusProvider === m.key ? 'border-foreground bg-foreground text-white' : 'border-gray-200 text-gray-700 hover:border-gray-400 hover:bg-gray-100'
                      }`}>
                      {m.label}
                    </button>
                  ))}
                  {unavailablePM.map(m => (
                    <button key={m.key} type="button" disabled
                      className="flex items-center justify-between px-3 py-2.5 rounded-lg border-2 text-sm font-medium border-border bg-muted/30 text-muted-foreground/50 cursor-not-allowed">
                      <span>{m.label}</span><span className="text-[10px] ml-1">Bientôt</span>
                    </button>
                  ))}
                </div>
                <div>
                  <Input
                    placeholder="+225 07 00 00 00 00"
                    value={radiusPhone}
                    onChange={e => setRadiusPhone(e.target.value)}
                    type="tel"
                    className="h-11"
                  />
                  <p className="text-sm text-muted-foreground mt-2">Le numéro associé à votre compte mobile money.</p>
                </div>
              </div>
            </SectionCard>

            <div className="h-4" />
          </>
        )}

        {/* ══ STEP 5 — SERVICES ════════════════════════════════════════ */}
        {step === 5 && (
          <div className="space-y-4">
            {/* Mechanic check card */}
            {(() => {
              return (
                <div className="bg-white rounded-2xl border-2 border-gray-200 shadow-sm overflow-hidden transition-colors flex min-h-[360px]">
                  <div className="flex-1 p-8 space-y-5 min-w-0 flex flex-col">
                    <div className="flex items-center gap-3">
                      {mechBadgeImgUrl ? (
                        <img src={mechBadgeImgUrl} alt="Badge AutoMoto" className="w-12 h-12 rounded-xl object-contain flex-shrink-0" />
                      ) : (
                        <div className="w-12 h-12 flex-shrink-0 flex items-center justify-center">
                          <svg viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg" className="w-12 h-12">
                            <path d="M24 4L6 11v12c0 10.5 7.5 20.3 18 23 10.5-2.7 18-12.5 18-23V11L24 4Z" fill="#1e3a5f"/>
                            <path d="M24 4L6 11v12c0 10.5 7.5 20.3 18 23 10.5-2.7 18-12.5 18-23V11L24 4Z" fill="url(#shieldGradD)"/>
                            <defs>
                              <linearGradient id="shieldGradD" x1="24" y1="4" x2="24" y2="46" gradientUnits="userSpaceOnUse">
                                <stop stopColor="#1e40af"/><stop offset="1" stopColor="#1e3a5f"/>
                              </linearGradient>
                            </defs>
                            <path d="M15 24l6.5 6.5L33 19" stroke="#f59e0b" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"/>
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
                              <Check className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" strokeWidth={3} />{item}
                            </li>
                          ))}
                        </ul>
                    <p className="text-sm font-bold text-gray-900 mt-auto">{new Intl.NumberFormat('fr-FR').format(inspectionFee)} FCFA</p>
                    {wantsManagedService && !(inspectionConfirmed && inspectionDate && inspectionTime) && (
                      <p className="text-xs text-red-600 bg-transparent border border-red-200 rounded-lg px-3 py-2 flex items-start gap-1.5">
                        <Check className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" strokeWidth={3} />
                        Le contrôle mécanique est obligatoire avec le service conciergerie. Choisissez votre créneau ci-dessous.
                      </p>
                    )}
                    <div className="flex gap-3">
                      <button type="button"
                        onClick={() => {
                          if (inspectionConfirmed && inspectionDate && inspectionTime) {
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
                        }`}>
                        {wantsVehicleCheck === true && inspectionConfirmed && inspectionDate && inspectionTime ? 'Modifier' : 'Oui, ajouter'}
                      </button>
                      {!wantsManagedService && (
                        <button type="button"
                          onClick={() => { setWantsVehicleCheck(false); setInspectionDate(''); setInspectionTime(''); setAvailableSlots([]); setInspectionConfirmed(false); }}
                          className={`flex-1 py-2.5 rounded-xl text-sm font-semibold border-2 transition-all ${
                            wantsVehicleCheck === false
                              ? 'border-foreground bg-foreground text-white'
                              : 'border-gray-200 bg-white text-gray-700 hover:border-gray-400 hover:bg-gray-100'
                          }`}>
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
                      const firstDow = new Date(year, month, 1).getDay();
                      const offset   = (firstDow + 6) % 7;
                      const daysInMonth = new Date(year, month + 1, 0).getDate();
                      const cells: (number | null)[] = [...Array(offset).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];
                      const todayMidnight = new Date(); todayMidnight.setHours(0,0,0,0);
                      const minTs = todayMidnight.getTime() + 86400000;
                      const maxTs = todayMidnight.getTime() + 30 * 86400000;
                      const DAY_LABELS = ['Lun','Mar','Mer','Jeu','Ven','Sam','Dim'];
                      const MONTH_NAMES = ['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];
                      const prevMonth = () => setCalendarMonth(m => { const d = new Date(m.year, m.month - 1, 1); return { year: d.getFullYear(), month: d.getMonth() }; });
                      const nextMonth = () => setCalendarMonth(m => { const d = new Date(m.year, m.month + 1, 1); return { year: d.getFullYear(), month: d.getMonth() }; });
                      const canGoPrev = new Date(year, month, 1).getTime() > new Date(todayMidnight.getFullYear(), todayMidnight.getMonth(), 1).getTime();
                      const canGoNext = new Date(year, month + 1, 1).getTime() <= new Date(todayMidnight.getFullYear(), todayMidnight.getMonth() + 1, 1).getTime();
                      async function pickDay(day: number) {
                        const d = new Date(year, month, day);
                        const iso = d.toISOString().split('T')[0];
                        setInspectionDate(iso); setInspectionTime(''); setAvailableSlots([]); setSlotsLoading(true);
                        try {
                          const r = await fetch(`/api/inspection-slots?date=${iso}`);
                          if (!r.ok) throw new Error("Erreur créneaux");
                          const json = await r.json();
                          setAvailableSlots(json.slots ?? []);
                        } catch (err) {
                          setAvailableSlots([]);
                          console.error("Inspection slots fetch failed:", err);
                        } finally { setSlotsLoading(false); }
                      }
                      return (
                        <div className="border-t border-gray-100 pt-3 space-y-3">
                          <div className="flex items-center justify-between">
                            <p className="text-xs font-semibold text-gray-700 uppercase tracking-wide">Date et créneau</p>
                            {originalInspectionDate && originalInspectionTime && (
                              <button type="button" onClick={() => { setInspectionDate(originalInspectionDate); setInspectionTime(originalInspectionTime); setOriginalInspectionDate(''); setOriginalInspectionTime(''); setInspectionConfirmed(true); }}
                                className="text-xs text-gray-400 hover:text-gray-600 transition-colors">Annuler</button>
                            )}
                          </div>
                          <div className="rounded-xl border border-gray-200 overflow-hidden">
                            <div className="flex items-center justify-between px-3 py-2 bg-gray-50 border-b border-gray-100">
                              <button type="button" onClick={prevMonth} disabled={!canGoPrev} className={`w-6 h-6 flex items-center justify-center rounded transition-colors ${canGoPrev ? 'hover:bg-gray-200 text-gray-600' : 'text-gray-300 cursor-not-allowed'}`}><ChevronLeft className="w-3 h-3" /></button>
                              <span className="text-xs font-semibold text-gray-800">{MONTH_NAMES[month]} {year}</span>
                              <button type="button" onClick={nextMonth} disabled={!canGoNext} className={`w-6 h-6 flex items-center justify-center rounded transition-colors ${canGoNext ? 'hover:bg-gray-200 text-gray-600' : 'text-gray-300 cursor-not-allowed'}`}><ChevronRight className="w-3 h-3" /></button>
                            </div>
                            <div className="grid grid-cols-7 border-b border-gray-100">
                              {DAY_LABELS.map(l => <div key={l} className="py-1 text-center text-[10px] font-semibold text-muted-foreground">{l}</div>)}
                            </div>
                            <div className="grid grid-cols-7 p-1.5 gap-0.5">
                              {cells.map((day, idx) => {
                                if (!day) return <div key={`e${idx}`} />;
                                const ts = new Date(year, month, day).getTime();
                                const dow = idx % 7;
                                const disabled = dow === 6 || ts < minTs || ts > maxTs;
                                const iso = new Date(year, month, day).toISOString().split('T')[0];
                                const isSelected = iso === inspectionDate;
                                const isToday = ts === todayMidnight.getTime();
                                return (
                                  <button key={day} type="button" disabled={disabled} onClick={() => pickDay(day)}
                                    className={`h-7 w-full flex items-center justify-center rounded-lg text-xs font-medium transition-all ${disabled ? 'text-gray-200 cursor-not-allowed' : isSelected ? 'bg-foreground text-white' : isToday ? 'border border-gray-300 text-gray-700 hover:bg-gray-100' : 'text-gray-700 hover:bg-gray-100 hover:text-gray-900'}`}>
                                    {day}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                          {inspectionDate && (
                            <div className="space-y-1.5">
                              <p className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide">
                                {new Date(inspectionDate + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}
                              </p>
                              {slotsLoading ? (
                                <div className="flex items-center gap-2 text-xs text-muted-foreground py-1"><Loader2 className="w-3 h-3 animate-spin" /> Chargement…</div>
                              ) : availableSlots.length === 0 ? (
                                <p className="text-xs text-red-500">Aucun créneau disponible — choisissez une autre date.</p>
                              ) : (
                                <div className="grid grid-cols-5 gap-1.5">
                                  {availableSlots.map(({ time, available }) => (
                                    <button key={time} type="button" disabled={!available} onClick={() => setInspectionTime(time)}
                                      className={`py-1.5 rounded-lg text-xs font-semibold border transition-all text-center ${!available ? 'border-gray-100 bg-gray-50 text-gray-300 cursor-not-allowed' : inspectionTime === time ? 'border-foreground bg-foreground text-white' : 'border-gray-200 text-gray-700 hover:border-gray-300 hover:bg-gray-100'}`}>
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
                                <p className="text-xs font-medium text-gray-700">{new Date(inspectionDate + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })} à {inspectionTime}</p>
                              </div>
                              {(() => {
                                const unchanged = !!originalInspectionDate && inspectionDate === originalInspectionDate && inspectionTime === originalInspectionTime;
                                return (
                                  <button type="button" onClick={() => { setOriginalInspectionDate(''); setOriginalInspectionTime(''); setInspectionConfirmed(true); }}
                                    className="w-full py-2.5 rounded-xl text-sm font-semibold bg-foreground text-white hover:opacity-80 transition-all">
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
                  <div className="w-64 flex-shrink-0 self-stretch">
                    <img src={mechCardImgUrl ?? '/mechanic-placeholder.jpg'} alt="Contrôle mécanique" className="w-full h-full object-cover" />
                  </div>
                </div>
              );
            })()}

            {/* Concierge card */}
            {showConciergeCard && (
              <div className={`bg-white rounded-2xl border-2 shadow-sm overflow-hidden transition-colors flex min-h-[360px] ${wantsManagedService === true ? 'border-emerald-400' : 'border-gray-200'}`}>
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
                          <Check className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" strokeWidth={3} />{item}
                        </li>
                      ))}
                    </ul>
                  <p className="text-sm font-bold text-gray-900 mt-auto">Nos honoraires : {managedServiceFee} % de commission — uniquement si la vente est conclue</p>
                  <div className="flex gap-3">
                    <button type="button"
                      onClick={() => { setWantsManagedService(true); setWantsVehicleCheck(true); if (!(inspectionConfirmed && inspectionDate && inspectionTime)) { setInspectionDate(''); setInspectionTime(''); setAvailableSlots([]); setInspectionConfirmed(false); setOriginalInspectionDate(''); setOriginalInspectionTime(''); } }}
                      className={`flex-1 py-2.5 rounded-xl text-sm font-semibold border-2 transition-all ${wantsManagedService === true ? 'border-foreground bg-foreground text-white' : 'border-gray-200 bg-white text-gray-700 hover:border-gray-400 hover:bg-gray-100'}`}>
                      Accepter
                    </button>
                    <button type="button"
                      onClick={() => { setWantsManagedService(false); setWantsVehicleCheck(false); setInspectionDate(''); setInspectionTime(''); setAvailableSlots([]); setInspectionConfirmed(false); setOriginalInspectionDate(''); setOriginalInspectionTime(''); }}
                      className={`flex-1 py-2.5 rounded-xl text-sm font-semibold border-2 transition-all ${wantsManagedService === false ? 'border-foreground bg-foreground text-white' : 'border-gray-200 bg-white text-gray-700 hover:border-gray-400 hover:bg-gray-100'}`}>
                      Non merci
                    </button>
                  </div>
                </div>
                <div className="w-64 flex-shrink-0 self-stretch">
                  <img src={managedCardImgUrl ?? '/managed-service-placeholder.jpg'} alt="Service de gestion complète" className="w-full h-full object-cover" />
                </div>
              </div>
            )}
          </div>
        )}

        {/* ══ STEP 4 — VÉRIFICATION ════════════════════════════════════ */}
        {step === 4 && (
          <VerificationStep
            onStatusChange={(canProceed) => setIdentityVerified(canProceed)}
            sellerRole={verificationRole}
            onSellerRoleChange={setVerificationRole}
          />
        )}

      </div>

      {/* VIN scanner dialog */}
      <VinScanner open={vinScanOpen} onOpenChange={setVinScanOpen} onDecoded={handleVinDecoded} />

      {/* Sticky nav bar */}
      <div className="sticky bottom-0 bg-white border-t border-gray-200 z-10">
        <div className="max-w-[1320px] mx-auto px-4 sm:px-6 py-4 flex gap-3">
          {step > 1 && (
            <Button type="button" variant="outline" onClick={handleBack} className="h-11 px-5 gap-1.5 border-gray-200" disabled={submitting}>
              <ChevronLeft className="w-4 h-4" /> Retour
            </Button>
          )}
          {step < 6 && (
            <Button type="button" onClick={handleNext} className="flex-1 h-11 text-base bg-accent text-accent-foreground hover:bg-accent/90 border-transparent gap-1.5">
              Continuer <ChevronRight className="w-4 h-4" />
            </Button>
          )}
          {step === 6 && (
            <Button type="button" onClick={handleSubmit}
              className="flex-1 h-11 text-base gap-2 bg-accent text-accent-foreground hover:bg-accent/90 border-transparent"
              disabled={submitting || paymentPending || allUploading}>
              {(submitting || paymentPending)
                ? <><Loader2 className="w-4 h-4 animate-spin" /> Redirection vers le paiement…</>
                : allUploading
                  ? <><Loader2 className="w-4 h-4 animate-spin" /> Upload en cours…</>
                  : <><Building2 className="w-4 h-4" /> Payer — {new Intl.NumberFormat('fr-FR').format(networkFee + (wantsVehicleCheck ? inspectionFee : 0))} FCFA</>

              }
            </Button>
          )}
        </div>
      </div>

    </div>
  );
}
