import React, { useState, useRef, useCallback, useEffect } from 'react';
import { useLocation, useParams } from 'wouter';
import { useQuery } from '@tanstack/react-query';
import { useGetListing, useUpdateListing, useSetListingOffer, useRenewListing, useGetListingFees, useGetSiteSetting, RenewListingBodyDurationDays, customFetch } from '@workspace/api-client-react';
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
import {
  Loader2, ImagePlus, X, AlertCircle,
  ChevronLeft, ChevronRight, Pencil, Clock,
  Tag, RefreshCw, Camera, Star, Check, CalendarDays, Trash2, Plus,
  Bold, Italic, Link,
} from 'lucide-react';

const DURATION_OPTIONS = [7, 15, 30, 45];

const MAX_IMAGES = 10;

interface MediaFile {
  id: string;
  file: File;
  previewUrl: string;
  objectPath: string | null;
  status: 'pending' | 'uploading' | 'done' | 'error';
  progress: number;
  error?: string;
}

type PhotoSlot = { kind: 'existing'; url: string } | { kind: 'new'; mf: MediaFile };

async function requestPresignedUrl(file: File, token: string, listingId: number) {
  const res = await fetch('/api/storage/uploads/request-url', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      name: file.name, size: file.size,
      contentType: file.type || 'application/octet-stream',
      listingId,
    }),
  });
  if (!res.ok) throw new Error("Impossible d'obtenir l'URL d'upload");
  return res.json() as Promise<{ uploadURL: string; objectPath: string }>;
}

async function uploadToGcs(file: File, uploadURL: string) {
  const res = await fetch(uploadURL, {
    method: 'PUT', body: file,
    headers: { 'Content-Type': file.type || 'application/octet-stream' },
  });
  if (!res.ok) throw new Error("Échec de l'upload");
}

// ── Photo wizard constants (mirrors SellPage) ───────────────────────────────
type SlotKind =
  | 'quarter-front-right' | 'quarter-front-left'
  | 'quarter-rear-right'  | 'quarter-rear-left'
  | 'profile-left' | 'profile-right'
  | 'interior' | 'dashboard' | 'trunk' | 'engine' | 'front' | 'rear' | 'interior-front' | 'interior-rear' | 'extra';

const SLOT_IMG_V = 33;

const SLOT_IMAGE: Partial<Record<SlotKind, {
  src: string; objectPosition?: string; insetPx?: number;
  objectFit?: 'cover' | 'contain'; wizardScale?: number; gridScale?: number;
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
    default:                     return <Camera className="w-5 h-5 text-gray-300" />;
  }
}

// ── Checkbox ────────────────────────────────────────────────────────────────
function Checkbox({ checked, onChange, label }: { checked: boolean; onChange: () => void; label: string }) {
  return (
    <label className="flex items-center gap-2.5 cursor-pointer group" onClick={onChange}>
      <div className={`w-4 h-4 rounded border-2 flex-shrink-0 flex items-center justify-center transition-colors ${checked ? 'bg-primary border-primary' : 'border-border group-hover:border-primary/50'}`}>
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

// ── Section card ─────────────────────────────────────────────────────────────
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

// ── Field ────────────────────────────────────────────────────────────────────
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

export default function EditListingPage() {
  const { id } = useParams<{ id: string }>();
  const listingId = Number(id);
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const { data: listing, isLoading, refetch: refetchListing } = useGetListing(listingId);
  const { mutate: updateListing, isPending } = useUpdateListing();

  // ── Price reduction ──────────────────────────────────────────────────────
  const [offerPriceRaw, setOfferPriceRaw] = useState('');   // selected % (e.g. "5")
  const [manualPriceRaw, setManualPriceRaw] = useState(''); // typed absolute price
  const [priceJustReduced, setPriceJustReduced] = useState(false);
  const { mutate: setOffer, isPending: offerPending } = useSetListingOffer();

  // ── Renewal ──────────────────────────────────────────────────────────────
  const [renewDays, setRenewDays] = useState<number | null>(null);
  const [renewPriceRaw, setRenewPriceRaw] = useState('');
  const { data: fees = [] } = useGetListingFees();
  const { mutate: renewListing, isPending: renewPending } = useRenewListing();
  const { data: discountSetting } = useGetSiteSetting('renewal_discount_percent', { query: { retry: false } as any });
  const renewalDiscountPct = Math.max(0, Math.min(100, Number((discountSetting as any)?.value ?? 0)));
  const token = localStorage.getItem('automoto_token') ?? '';

  // ── Availability slots ───────────────────────────────────────────────────
  const { data: availabilitySlots = [], refetch: refetchSlots } = useQuery<any[]>({
    queryKey: ['availability-slots', listingId],
    queryFn: () => customFetch<any[]>(`/api/listings/${listingId}/availability`),
    enabled: !!listingId,
    staleTime: 30_000,
  });
  const [slotDate, setSlotDate] = useState('');
  const [slotFrom, setSlotFrom] = useState('09:00');
  const [slotTo, setSlotTo] = useState('18:00');
  const [addingSlot, setAddingSlot] = useState(false);

  const handleAddSlot = async () => {
    if (!slotDate) return;
    setAddingSlot(true);
    try {
      await customFetch(`/api/listings/${listingId}/availability`, {
        method: 'POST',
        body: JSON.stringify({ availableDate: slotDate, availableFrom: slotFrom, availableTo: slotTo }),
      });
      await refetchSlots();
      setSlotDate('');
      setSlotFrom('09:00');
      setSlotTo('18:00');
      toast({ title: 'Créneau ajouté' });
    } catch {
      toast({ title: 'Erreur lors de l\'ajout du créneau', variant: 'destructive' });
    } finally {
      setAddingSlot(false);
    }
  };

  const handleDeleteSlot = async (slotId: number) => {
    try {
      await customFetch(`/api/listings/${listingId}/availability/${slotId}`, { method: 'DELETE' });
      await refetchSlots();
      toast({ title: 'Créneau supprimé' });
    } catch {
      toast({ title: 'Erreur lors de la suppression', variant: 'destructive' });
    }
  };

  // ── Form state ──────────────────────────────────────────────────────────
  const [form, setForm] = useState({
    make: '', model: '', year: String(new Date().getFullYear()),
    price: '', minPrice: '', originalPrice: '', mileage: '', location: '',
    vehicleType: 'car', condition: 'used', fuelType: 'essence', isNegotiable: false, isUrgent: false,
    engineSize: '', engineVariant: '', transmission: '', doors: '', bodyType: '', description: '', videoUrl: '',
  });
  const [features, setFeatures] = useState<string[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<string[]>([]);
  const [sellerTags, setSellerTags] = useState<string[]>([]);
  const [customTagInput, setCustomTagInput] = useState<string>('');
  const [photos, setPhotos] = useState<PhotoSlot[]>([]);
  const [done, setDone] = useState(false);
  const [seeded, setSeeded] = useState(false);

  // Seed form once listing loads
  useEffect(() => {
    if (!listing || seeded) return;
    setForm({
      make:        listing.make ?? '',
      model:       listing.model ?? '',
      year:        String(listing.year ?? new Date().getFullYear()),
      price:       String(listing.price ?? ''),
      minPrice:      listing.minPrice ? String(listing.minPrice) : '',
      originalPrice: listing.originalPrice ? String(listing.originalPrice) : '',
      mileage:       listing.mileage ? String(listing.mileage) : '',
      location:    listing.location ?? '',
      vehicleType: listing.vehicleType ?? 'car',
      condition:   listing.condition ?? 'used',
      fuelType:    listing.fuelType ?? 'essence',
      isNegotiable: (listing as any).isNegotiable ?? false,
      isUrgent: (listing as any).isUrgent ?? false,
      engineSize:  listing.engineSize ?? '',
      engineVariant: (listing as any).engineVariant ?? '',
      transmission: (listing as any).transmission ?? '',
      doors:        (listing as any).doors ? String((listing as any).doors) : '',
      bodyType:     (listing as any).bodyType ?? '',
      description: listing.description ?? '',
      videoUrl:    listing.videoUrl ?? '',
    });
    setFeatures(listing.features ?? []);
    setPaymentMethods(listing.paymentMethods ?? []);
    setSellerTags((listing as any).sellerTags ?? []);
    setPhotos((listing.images ?? []).map((url: string) => ({ kind: 'existing' as const, url })));
    setSeeded(true);
  }, [listing, seeded]);

  // ── Photo management ────────────────────────────────────────────────────
  const imageInputRef      = useRef<HTMLInputElement>(null);
  const dragIndexRef       = useRef<number | null>(null);
  const touchDragFrom      = useRef<number | null>(null);
  const touchLongPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const descriptionTextareaRef = useRef<HTMLTextAreaElement>(null);
  const [dragOverIdx,      setDragOverIdx]      = useState<number | null>(null);
  const [touchDraggingIdx, setTouchDraggingIdx] = useState<number | null>(null);
  const [touchOverIdx,     setTouchOverIdx]     = useState<number | null>(null);

  const uploadMedia = useCallback(async (mf: MediaFile, update: (u: Partial<MediaFile>) => void) => {
    update({ status: 'uploading', progress: 10 });
    try {
      const { uploadURL, objectPath } = await requestPresignedUrl(mf.file, token, listingId);
      update({ progress: 40 });
      await uploadToGcs(mf.file, uploadURL);
      update({ status: 'done', objectPath, progress: 100 });
    } catch (err: any) {
      update({ status: 'error', error: err.message ?? 'Erreur upload' });
    }
  }, [token, listingId]);

  const handleImagePick = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (!picked.length) return;
    const slots = MAX_IMAGES - photos.length;
    if (slots <= 0) return;
    const toAdd = picked.slice(0, slots);
    const newFiles: MediaFile[] = toAdd.map(f => ({
      id: crypto.randomUUID(), file: f,
      previewUrl: URL.createObjectURL(f), objectPath: null,
      status: 'pending' as const, progress: 0,
    }));
    setPhotos(prev => [...prev, ...newFiles.map(mf => ({ kind: 'new' as const, mf }))]);
    for (const mf of newFiles) {
      uploadMedia(mf, u =>
        setPhotos(prev => prev.map(s =>
          s.kind === 'new' && s.mf.id === mf.id ? { kind: 'new', mf: { ...s.mf, ...u } } : s
        ))
      );
    }
  }, [photos.length, uploadMedia]);

  const removePhoto = (index: number) =>
    setPhotos(prev => {
      const s = prev[index];
      if (s.kind === 'new') URL.revokeObjectURL(s.mf.previewUrl);
      return prev.filter((_, i) => i !== index);
    });

  const movePhoto = (from: number, to: number) => {
    if (to < 0 || to >= photos.length) return;
    setPhotos(prev => {
      const next = [...prev];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return next;
    });
  };

  const handleDragStart  = (e: React.DragEvent, i: number) => { dragIndexRef.current = i; e.dataTransfer.effectAllowed = 'move'; };
  const handleDragOver   = (e: React.DragEvent, i: number) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setDragOverIdx(i); };
  const handleDragLeave  = () => setDragOverIdx(null);
  const handleDrop       = (e: React.DragEvent, i: number) => {
    e.preventDefault(); setDragOverIdx(null);
    if (dragIndexRef.current === null || dragIndexRef.current === i) return;
    movePhoto(dragIndexRef.current, i);
    dragIndexRef.current = null;
  };
  const handleDragEnd    = () => { dragIndexRef.current = null; setDragOverIdx(null); };

  // ── Touch-drag handlers (mobile reordering) ─────────────────────────────
  // touch-action:none on each card lets the browser hand all touch events to JS,
  // so we can track the finger position without fighting passive-listener restrictions.
  const handleTouchStart = (i: number) => {
    touchDragFrom.current = i;
    touchLongPressTimer.current = setTimeout(() => {
      setTouchDraggingIdx(i);
    }, 300);
  };
  const handleTouchMove  = (e: React.TouchEvent) => {
    if (touchDraggingIdx === null) return;
    const touch = e.touches[0];
    const cards = document.querySelectorAll('[data-photo-card]');
    let found: number | null = null;
    cards.forEach(el => {
      const rect = el.getBoundingClientRect();
      if (touch.clientX >= rect.left && touch.clientX <= rect.right &&
          touch.clientY >= rect.top  && touch.clientY <= rect.bottom) {
        const idx = Number((el as HTMLElement).dataset.photoCard);
        if (!isNaN(idx)) found = idx;
      }
    });
    setTouchOverIdx(found);
  };
  const handleTouchEnd   = () => {
    if (touchLongPressTimer.current !== null) {
      clearTimeout(touchLongPressTimer.current);
      touchLongPressTimer.current = null;
    }
    if (touchDraggingIdx !== null && touchOverIdx !== null && touchDraggingIdx !== touchOverIdx) {
      movePhoto(touchDraggingIdx, touchOverIdx);
    }
    touchDragFrom.current = null;
    setTouchDraggingIdx(null);
    setTouchOverIdx(null);
    setDragOverIdx(null);
  };

  const anyUploading = photos.some(s => s.kind === 'new' && (s.mf.status === 'uploading' || s.mf.status === 'pending'));

  // ── Unsaved-changes guard ───────────────────────────────────────────────
  useEffect(() => {
    if (!seeded) return;
    const handler = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [seeded]);

  const toggleFeature = (key: string) => setFeatures(f => f.includes(key) ? f.filter(x => x !== key) : [...f, key]);
  const togglePayment = (key: string) => setPaymentMethods(f => f.includes(key) ? f.filter(x => x !== key) : [...f, key]);

  // ── Submit ──────────────────────────────────────────────────────────────
  const handleSubmit = () => {
    if (!form.price) {
      toast({ title: 'Prix requis', variant: 'destructive' });
      return;
    }
    if (anyUploading) {
      toast({ title: 'Upload en cours', description: 'Attendez la fin des uploads.', variant: 'destructive' });
      return;
    }
    const finalImages = photos
      .filter(s => s.kind === 'existing' || (s.kind === 'new' && s.mf.status === 'done' && s.mf.objectPath))
      .map(s => s.kind === 'existing' ? s.url : `/api/storage${s.mf.objectPath!}`);

    if (finalImages.length === 0) {
      toast({ title: 'Au moins une photo est requise', variant: 'destructive' });
      return;
    }

    updateListing(
      {
        listingId,
        data: {
          title:       `${form.make} ${form.model} ${form.year}`.trim(),
          make:        form.make,
          model:       form.model,
          year:        parseInt(form.year),
          price:       parseInt(form.price),
          minPrice:      form.minPrice ? parseInt(form.minPrice) : undefined,
          originalPrice: (form as any).originalPrice ? parseInt((form as any).originalPrice) : undefined,
          mileage:       form.mileage ? parseInt(form.mileage) : undefined,
          location:    form.location,
          vehicleType: form.vehicleType as any,
          condition:   form.condition as any,
          fuelType:    form.vehicleType !== 'ev' ? form.fuelType as any : null,
          engineSize:  form.vehicleType !== 'ev' ? (form.engineSize || undefined) : null,
          engineVariant: (form as any).engineVariant || undefined,
          transmission: (form as any).transmission || undefined,
          doors:         (form as any).doors ? parseInt((form as any).doors) : undefined,
          bodyType:      (form.vehicleType === 'car' || form.vehicleType === 'van') ? ((form as any).bodyType || undefined) : undefined,
          description: form.description,
          videoUrl:    form.videoUrl || undefined,
          isNegotiable: form.isNegotiable,
          isUrgent: (form as any).isUrgent,
          sellerTags: sellerTags.length > 0 ? sellerTags : [],
          features,
          paymentMethods,
          images: finalImages,
        } as any,
      },
      {
        onSuccess: () => {
          setDone(true);
          toast({ title: 'Annonce mise à jour ✓', description: 'Elle sera republication après validation par notre équipe.' });
        },
        onError: () => toast({ title: 'Erreur', description: "Impossible de modifier l'annonce.", variant: 'destructive' }),
      },
    );
  };

  const handleCancel = () => {
    if (seeded && window.confirm('Vous avez des modifications non sauvegardées. Quitter quand même ?')) {
      window.history.back();
    } else if (!seeded) {
      window.history.back();
    }
  };

  const engines = enginesForModel(form.make, form.model);

  // ── Loading ─────────────────────────────────────────────────────────────
  if (isLoading || !seeded) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  // ── Success ─────────────────────────────────────────────────────────────
  if (done) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center px-6">
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-10 max-w-sm w-full text-center space-y-4">
          <div className="w-14 h-14 rounded-full bg-amber-100 flex items-center justify-center mx-auto">
            <Clock className="w-7 h-7 text-amber-600" />
          </div>
          <p className="text-base font-semibold">Modification soumise</p>
          <p className="text-sm text-muted-foreground">Votre annonce est en cours d'examen. Elle sera publiée dès validation par notre équipe.</p>
          <Button className="w-full" onClick={() => setLocation('/account')}>
            Retour à mon compte
          </Button>
        </div>
      </div>
    );
  }

  // ── Form ─────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-gray-50">


      {/* Dark top bar */}
      <div className="bg-[#040e24] text-white">
        <div className="max-w-[1320px] mx-auto px-6 py-5 flex items-center justify-between">
          <div>
            <h1 className="text-lg font-bold flex items-center gap-2">
              <Pencil className="w-4 h-4" /> Modifier l'annonce
            </h1>
            <p className="text-white/60 text-xs mt-0.5">
              Toute modification est re-validée par notre équipe avant republication.
            </p>
          </div>
          <button type="button" onClick={handleCancel}
            className="flex items-center gap-1.5 text-white/70 hover:text-white transition-colors text-sm">
            <ChevronLeft className="w-4 h-4" /> Retour
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="max-w-[1320px] mx-auto px-6 py-8 space-y-5">

        {/* ── Réduire le prix (live only) ───────────────────────────── */}
        {listing?.status === 'live' && (() => {
          const currentPrice = listing.price as number;
          const originalPrice = (listing as any).originalPrice as number | null;
          const hasActiveOffer = originalPrice != null;
          const priceReductionUsed = !!(listing as any).priceReductionUsed;
          const REDUCTION_OPTIONS = [5, 10, 15, 20];
          const maxAllowedPrice = Math.floor(currentPrice * 0.95); // 5 % minimum
          const selectedPct = offerPriceRaw === '' ? null : Number(offerPriceRaw);
          // Manual input wins when filled in; % buttons win otherwise
          const usingManual = manualPriceRaw !== '';
          const manualDiscount = usingManual ? parseInt(manualPriceRaw.replace(/\s/g, ''), 10) : NaN;
          const numericOffer = usingManual
            ? currentPrice - manualDiscount
            : selectedPct != null ? Math.floor(currentPrice * (1 - selectedPct / 100)) : NaN;
          const minDiscount = currentPrice - maxAllowedPrice; // minimum FCFA amount = 5%
          const offerIsValid = !isNaN(numericOffer) && numericOffer > 0 && numericOffer < currentPrice;
          const offerMeets5Pct = offerIsValid && numericOffer <= maxAllowedPrice;
          const offerIsLower = offerIsValid;
          const fmt = (n: number) => new Intl.NumberFormat('fr-FR').format(n) + ' FCFA';

          const feeEntry = renewDays != null ? fees.find((f: any) => f.durationDays === renewDays) : null;
          const feeXof: number = feeEntry?.priceXof ?? 0;
          const base = (listing.expiresAt && new Date(listing.expiresAt) > new Date()) ? new Date(listing.expiresAt) : new Date();
          const newExpiry = renewDays != null ? new Date(base.getTime() + renewDays * 86400000) : null;
          const isDealer = (listing as any).dealerRadiusKm != null;
          const renewNumeric = renewPriceRaw === '' ? null : Number(renewPriceRaw.replace(/\s/g, ''));
          const daysLeft = listing.expiresAt ? Math.ceil((new Date(listing.expiresAt).getTime() - Date.now()) / 86400000) : null;

          return (<>
            <SectionCard title="Réduire le prix" subtitle={`Affiche un badge "Réduit" et le prix barré sur l'annonce. Une seule réduction autorisée par campagne (minimum 5%). Les acheteurs qui ont mis l'annonce en favoris${isDealer ? ' ainsi que les concessionnaires avec des offres actives' : ''} seront notifiés automatiquement.`}>
              <div className="space-y-4">
                {hasActiveOffer ? (
                  <div className="rounded-xl bg-muted/60 border px-4 py-3 text-sm space-y-1">
                    <div className="flex justify-between"><span className="text-muted-foreground">Prix original</span><span className="line-through text-muted-foreground">{fmt(originalPrice!)}</span></div>
                    <div className="flex justify-between font-medium"><span>Prix actuel (offre)</span><span className="text-green-700">{fmt(currentPrice)}</span></div>
                  </div>
                ) : (
                  <div className="rounded-xl bg-muted/60 border px-4 py-3 text-sm flex justify-between font-medium">
                    <span>Prix actuel</span><span>{fmt(currentPrice)}</span>
                  </div>
                )}

                {priceReductionUsed && !hasActiveOffer ? (
                  <div className="rounded-xl bg-muted/40 border border-dashed px-4 py-3 text-sm text-muted-foreground flex items-center gap-2">
                    <Tag className="w-4 h-4 flex-shrink-0" />
                    Réduction déjà utilisée pour cette campagne. Vous ne pouvez réduire le prix qu'une seule fois par annonce.
                  </div>
                ) : !hasActiveOffer ? (
                  <div className="space-y-3">
                    <label className="text-sm font-medium">Choisissez le pourcentage de réduction</label>
                    <div className="grid grid-cols-4 gap-2">
                      {REDUCTION_OPTIONS.map(pct => {
                        const newP = Math.floor(currentPrice * (1 - pct / 100));
                        const sel = !usingManual && selectedPct === pct;
                        return (
                          <button key={pct} type="button"
                            onClick={() => { setOfferPriceRaw(sel ? '' : String(pct)); setManualPriceRaw(''); }}
                            className={`flex flex-col items-center py-3 px-1 rounded-xl border-2 transition-all ${sel ? 'border-gray-800 bg-gray-800 text-white' : 'border-gray-200 bg-gray-100 text-gray-700 hover:border-gray-300 hover:bg-gray-200'}`}>
                            <span className="text-lg font-bold leading-tight">−{pct}%</span>
                            <span className={`text-[10px] mt-1 font-semibold ${sel ? 'text-white/80' : 'text-gray-500'}`}>
                              {new Intl.NumberFormat('fr-FR').format(newP)} FCFA
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-sm font-medium text-muted-foreground">Ou saisissez le montant de la remise (FCFA)</label>
                      <div className="relative">
                        <input
                          type="number"
                          min={minDiscount}
                          value={manualPriceRaw}
                          onChange={e => { setManualPriceRaw(e.target.value); setOfferPriceRaw(''); }}
                          placeholder={`Min. ${new Intl.NumberFormat('fr-FR').format(minDiscount)} FCFA (5%)`}
                          className="w-full h-10 rounded-lg border border-gray-200 px-3 pr-14 text-sm focus:outline-none focus:ring-2 focus:ring-green-500/30"
                        />
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground pointer-events-none">FCFA</span>
                      </div>
                      {usingManual && !isNaN(manualDiscount) && manualDiscount > 0 && !offerMeets5Pct && (
                        <p className="text-xs text-destructive">Remise minimum : {fmt(minDiscount)} ({new Intl.NumberFormat('fr-FR').format(5)}%)</p>
                      )}
                      {usingManual && offerMeets5Pct && (
                        <p className="text-xs text-muted-foreground">Nouveau prix : {fmt(numericOffer)}</p>
                      )}
                    </div>
                    {offerMeets5Pct && (
                      <p className="text-xs text-green-700 font-medium flex items-center gap-1">
                        <Tag className="w-3 h-3" />Le badge "Réduit" apparaîtra — nouveau prix : {fmt(numericOffer)}
                      </p>
                    )}
                  </div>
                ) : null}

                <div className="flex gap-3">
                  {hasActiveOffer && (
                    <button type="button" className="text-sm text-muted-foreground hover:text-destructive underline underline-offset-2" disabled={offerPending}
                      onClick={() => setOffer({ id: listingId, data: { newPrice: originalPrice! } }, { onSuccess: () => { toast({ title: 'Offre retirée' }); setPriceJustReduced(false); refetchListing(); }, onError: (err: any) => toast({ title: 'Erreur', description: err?.message, variant: 'destructive' }) })}>
                      Retirer l'offre
                    </button>
                  )}
                  {!hasActiveOffer && !priceReductionUsed && (
                    <Button type="button" className="bg-green-600 hover:bg-green-700 text-white gap-1.5"
                      disabled={!offerMeets5Pct || offerPending}
                      onClick={() => setOffer({ id: listingId, data: { newPrice: numericOffer } }, { onSuccess: () => { toast({ title: '🏷️ Prix réduit !' }); setPriceJustReduced(true); refetchListing(); setOfferPriceRaw(''); }, onError: (err: any) => toast({ title: 'Erreur', description: err?.message, variant: 'destructive' }) })}>
                      {offerPending ? <><RefreshCw className="w-4 h-4 animate-spin" />…</> : <><Tag className="w-4 h-4" />Réduire le prix</>}
                    </Button>
                  )}
                </div>
              </div>
            </SectionCard>

            <SectionCard title="Prolonger l'annonce" subtitle={renewalDiscountPct > 0 ? `Offre spéciale — ${renewalDiscountPct}% de remise sur tous les frais de renouvellement` : 'Choisissez une durée pour prolonger votre annonce'}>
              <div className="space-y-4">
                {renewalDiscountPct > 0 && (
                  <div className="flex items-center gap-2 bg-accent/10 border border-accent/30 rounded-lg px-3 py-2">
                    <Tag className="w-4 h-4 text-accent flex-shrink-0" />
                    <span className="text-sm font-semibold text-accent">{renewalDiscountPct}% de remise sur le renouvellement</span>
                  </div>
                )}
                <div className="grid grid-cols-5 gap-2">
                  {DURATION_OPTIONS.map(d => {
                    const f = fees.find((x: any) => x.durationDays === d);
                    const selected = renewDays === d;
                    const discounted = renewalDiscountPct > 0 && f && f.priceXof > 0
                      ? Math.round(f.priceXof * (1 - renewalDiscountPct / 100))
                      : null;
                    return (
                      <button key={d} type="button" onClick={() => setRenewDays(d)}
                        className={`flex flex-col items-center py-3 px-1 rounded-xl border-2 transition-all ${selected ? 'border-gray-800 bg-gray-800 text-white' : 'border-gray-200 bg-gray-100 text-gray-700 hover:border-gray-300 hover:bg-gray-200'}`}>
                        <span className="text-lg font-bold leading-tight">{d}</span>
                        <span className="text-xs opacity-80">jours</span>
                        {f && discounted !== null ? (
                          <span className="flex flex-col items-center mt-1 gap-0">
                            <span className={`text-[9px] line-through ${selected ? 'text-white/50' : 'text-gray-400'}`}>{new Intl.NumberFormat('fr-FR').format(f.priceXof)}</span>
                            <span className={`text-[10px] font-semibold ${selected ? 'text-white' : 'text-gray-600'}`}>{discounted === 0 ? 'Gratuit' : new Intl.NumberFormat('fr-FR').format(discounted)}</span>
                          </span>
                        ) : (
                          f && <span className={`text-[10px] mt-1 font-semibold ${selected ? 'text-white/80' : 'text-gray-500'}`}>{f.priceXof === 0 ? 'Gratuit' : new Intl.NumberFormat('fr-FR').format(f.priceXof)}</span>
                        )}
                      </button>
                    );
                  })}
                </div>
                {isDealer && (
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium">Nouveau prix de vente</label>
                    <p className="text-xs text-muted-foreground">Prix actuel : <span className="font-semibold">{fmt(currentPrice)}</span> — entrez un prix inférieur pour prolonger avec une réduction.</p>
                    <div className="relative">
                      <input type="number" min={1} max={currentPrice - 1} value={renewPriceRaw} onChange={e => setRenewPriceRaw(e.target.value)}
                        placeholder={`Inférieur à ${new Intl.NumberFormat('fr-FR').format(currentPrice)}`}
                        className="w-full rounded-lg border bg-background px-3 py-2 pr-16 text-sm focus:outline-none focus:ring-2 focus:ring-accent" />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground pointer-events-none">FCFA</span>
                    </div>
                  </div>
                )}
                {renewDays != null && (
                  <div className="rounded-xl bg-muted/60 border px-4 py-3 space-y-1.5 text-sm">
                    {daysLeft !== null && (
                      <div className="flex justify-between pb-1.5 mb-0.5 border-b">
                        <span className="text-muted-foreground">Temps restant</span>
                        <span className={`font-semibold ${daysLeft <= 3 ? 'text-destructive' : daysLeft <= 7 ? 'text-amber-600' : 'text-foreground'}`}>
                          {daysLeft > 0 ? `${daysLeft} jour${daysLeft > 1 ? 's' : ''}` : 'Expiré'}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between"><span className="text-muted-foreground">Nouvelle expiration</span><span className="font-semibold">{newExpiry!.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}</span></div>
                    <div className="flex justify-between items-center border-t pt-1.5 mt-1.5"><span className="text-muted-foreground">Frais</span><span className={`font-bold text-base ${feeXof === 0 ? 'text-green-600' : ''}`}>{feeXof === 0 ? 'Gratuit' : fmt(feeXof)}</span></div>
                  </div>
                )}
                <Button type="button" className="w-full bg-accent text-accent-foreground hover:bg-accent/90 border-transparent" disabled={renewPending || renewDays == null}
                  onClick={() => renewListing({ listingId, data: { durationDays: renewDays as RenewListingBodyDurationDays, ...(isDealer && renewNumeric && renewNumeric < currentPrice ? { newPrice: renewNumeric } : {}) } },
                    { onSuccess: () => { toast({ title: 'Prolongation demandée ✓', description: 'Elle sera visible après validation.' }); setLocation('/account'); }, onError: (err: any) => toast({ title: 'Erreur', description: err?.message, variant: 'destructive' }) })}>
                  {renewPending ? <><RefreshCw className="w-4 h-4 mr-1.5 animate-spin" />…</> : renewDays == null ? 'Choisir une durée' : feeXof === 0 ? 'Prolonger gratuitement' : `Prolonger — ${fmt(feeXof)}`}
                </Button>
              </div>
            </SectionCard>
          </>);
        })()}

        {/* ── Photos ─────────────────────────────────────────────────── */}
        <SectionCard title="Photos" subtitle={`La première photo sera la photo principale. Jusqu'à ${MAX_IMAGES} photos.`}>
          <div className="space-y-3">
            <p className="text-[11px] text-muted-foreground">{photos.length}/{MAX_IMAGES} photos · La première sera affichée en couverture</p>
            <div className="grid grid-cols-4 sm:grid-cols-5 gap-2">
              {PHOTO_SLOTS.map((pslot, i) => {
                const photo = photos[i];
                if (photo) {
                  const isMain    = i === 0;
                  const pUrl      = photo.kind === 'existing' ? photo.url : photo.mf.previewUrl;
                  const uploading = photo.kind === 'new' && (photo.mf.status === 'uploading' || photo.mf.status === 'pending');
                  const err       = photo.kind === 'new' && photo.mf.status === 'error';
                  const prog      = photo.kind === 'new' ? photo.mf.progress : 100;
                  return (
                    <div key={photo.kind === 'existing' ? photo.url : photo.mf.id}
                      data-photo-index={i}
                      data-photo-card={i}
                      draggable
                      onDragStart={e => handleDragStart(e, i)}
                      onDragOver={e => handleDragOver(e, i)}
                      onDragLeave={handleDragLeave}
                      onDrop={e => handleDrop(e, i)}
                      onDragEnd={handleDragEnd}
                      onTouchStart={() => handleTouchStart(i)}
                      onTouchMove={handleTouchMove}
                      onTouchEnd={handleTouchEnd}
                      style={{ touchAction: touchDraggingIdx !== null ? 'none' : 'manipulation' }}
                      className={`relative aspect-square rounded-xl overflow-hidden bg-muted group border-2 cursor-grab active:cursor-grabbing transition-all
                        ${isMain ? 'border-accent' : 'border-border'}
                        ${dragOverIdx === i || touchOverIdx === i ? 'ring-2 ring-blue-400 bg-blue-50' : ''}
                        ${touchDraggingIdx === i ? 'ring-2 ring-primary shadow-xl scale-105 opacity-80 z-50' : ''}`}>
                      <img src={pUrl} alt="" className="w-full h-full object-cover" />
                      {uploading && (
                        <div className="absolute inset-0 bg-black/50 flex flex-col items-center justify-center gap-1">
                          <Loader2 className="w-4 h-4 text-white animate-spin" />
                          <span className="text-white text-xs">{prog}%</span>
                        </div>
                      )}
                      {err && (
                        <div className="absolute inset-0 bg-red-900/60 flex items-center justify-center">
                          <AlertCircle className="w-4 h-4 text-red-200" />
                        </div>
                      )}
                      <button type="button" onClick={() => !isMain && movePhoto(i, 0)} disabled={isMain}
                        className={`absolute bottom-0 left-0 right-0 flex items-center justify-center gap-1 py-1 transition-colors ${
                          isMain ? 'bg-accent/90 text-accent-foreground cursor-default' : 'bg-black/45 text-white hover:bg-black/65 cursor-pointer'
                        }`}>
                        <Star className={`w-3 h-3 ${isMain ? 'fill-accent-foreground' : 'fill-yellow-300'}`} />
                        <span className="text-[9px] font-semibold leading-none">{isMain ? 'Photo principale' : 'Définir en principale'}</span>
                      </button>
                      <button type="button" onClick={() => removePhoto(i)}
                        className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-black/60 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity hover:bg-red-600">
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  );
                }
                const guideImg = SLOT_IMAGE[pslot.kind];
                return (
                  <button key={`slot-${i}`} type="button"
                    onClick={() => imageInputRef.current?.click()}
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
                        {!guideImg.hideLabel && <span className="relative z-10 text-[8.5px] font-medium text-gray-500 group-hover:text-gray-600 text-center px-1 leading-tight transition-colors">{pslot.label}</span>}
                      </>
                    ) : (
                      <>
                        <CarSlotIcon kind={pslot.kind} />
                        <span className="text-[8.5px] font-medium text-gray-400 group-hover:text-gray-600 text-center px-1 leading-tight transition-colors">{pslot.label}</span>
                      </>
                    )}
                  </button>
                );
              })}
              {/* Extra photos beyond the guide slots */}
              {photos.slice(PHOTO_SLOTS.length).map((photo, ei) => {
                const realIdx   = PHOTO_SLOTS.length + ei;
                const pUrl      = photo.kind === 'existing' ? photo.url : photo.mf.previewUrl;
                const uploading = photo.kind === 'new' && (photo.mf.status === 'uploading' || photo.mf.status === 'pending');
                return (
                  <div key={photo.kind === 'existing' ? photo.url : photo.mf.id}
                    data-photo-index={realIdx}
                    data-photo-card={realIdx}
                    draggable
                    onDragStart={e => handleDragStart(e, realIdx)}
                    onDragOver={e => handleDragOver(e, realIdx)}
                    onDragLeave={handleDragLeave}
                    onDrop={e => handleDrop(e, realIdx)}
                    onDragEnd={handleDragEnd}
                    onTouchStart={() => handleTouchStart(realIdx)}
                    onTouchMove={handleTouchMove}
                    onTouchEnd={handleTouchEnd}
                    style={{ touchAction: touchDraggingIdx !== null ? 'none' : 'manipulation' }}
                    className={`relative aspect-square rounded-xl overflow-hidden bg-muted group border-2 cursor-grab active:cursor-grabbing border-border
                      ${dragOverIdx === realIdx || touchOverIdx === realIdx ? 'ring-2 ring-blue-400 bg-blue-50' : ''}
                      ${touchDraggingIdx === realIdx ? 'ring-2 ring-primary shadow-xl scale-105 opacity-80 z-50' : ''}`}>
                    <img src={pUrl} alt="" className="w-full h-full object-cover" />
                    {uploading && (
                      <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
                        <Loader2 className="w-4 h-4 text-white animate-spin" />
                      </div>
                    )}
                    <button type="button" onClick={() => removePhoto(realIdx)}
                      className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-black/60 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity hover:bg-red-600">
                      <X className="w-2.5 h-2.5" />
                    </button>
                  </div>
                );
              })}
              {photos.length < MAX_IMAGES && (
                <button type="button" onClick={() => imageInputRef.current?.click()}
                  className="aspect-square rounded-xl border-2 border-dashed border-gray-200 hover:border-gray-400 flex flex-col items-center justify-center gap-1 bg-gray-50 hover:bg-gray-100 transition-colors group">
                  <ImagePlus className="w-5 h-5 text-gray-400 group-hover:text-gray-600 transition-colors" />
                  <span className="text-[8.5px] font-medium text-gray-400 group-hover:text-gray-600 transition-colors">Ajouter</span>
                </button>
              )}
            </div>
          </div>
          <input ref={imageInputRef} type="file" accept="image/*" multiple className="hidden" onChange={handleImagePick} />
          {anyUploading && (
            <p className="text-xs text-muted-foreground flex items-center gap-1.5 mt-3">
              <Loader2 className="w-3 h-3 animate-spin" />Upload en cours…
            </p>
          )}
        </SectionCard>

        {/* ── Véhicule ────────────────────────────────────────────────── */}
        <SectionCard title="Informations générales" subtitle="Type, état, carburant et localisation">
          <div className="grid grid-cols-2 gap-4">
            <Field label="Type" required>
              <Select value={form.vehicleType} onValueChange={v => setForm(f => ({ ...f, vehicleType: v }))}>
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
              <Select value={form.condition} onValueChange={v => setForm(f => ({ ...f, condition: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="used">Occasion</SelectItem>
                  <SelectItem value="new">Neuf</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            {form.vehicleType !== 'ev' && (
              <Field label="Carburant" required>
                <Select value={form.fuelType} onValueChange={v => setForm(f => ({ ...f, fuelType: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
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
            <div className={`${form.vehicleType !== 'ev' ? '' : 'col-span-2'} space-y-1.5`}>
              <label className="text-sm font-medium text-foreground">Localisation<span className="text-destructive ml-0.5">*</span></label>
              <LocationPicker required value={form.location} onChange={loc => setForm(f => ({ ...f, location: loc }))} />
            </div>
          </div>
        </SectionCard>

        <SectionCard title="Marque & Modèle">
          <div className="grid grid-cols-2 gap-4">
            <Field label="Marque" required>
              <Select value={form.make} onValueChange={v => setForm(f => ({ ...f, make: v, model: '', engineSize: '' }))}>
                <SelectTrigger><SelectValue placeholder="Sélectionner" /></SelectTrigger>
                <SelectContent className="max-h-60">
                  {MAKES.map(m => <SelectItem key={m} value={m}>{m}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Modèle" required>
              {form.make && modelsForMake(form.make).length > 0 ? (
                <Select value={form.model} onValueChange={v => setForm(f => ({ ...f, model: v, engineSize: '' }))}>
                  <SelectTrigger><SelectValue placeholder="Sélectionner" /></SelectTrigger>
                  <SelectContent className="max-h-60">
                    {modelsForMake(form.make).map(m => <SelectItem key={m} value={m}>{m}</SelectItem>)}
                    <SelectItem value="Autre">Autre</SelectItem>
                  </SelectContent>
                </Select>
              ) : (
                <Input value={form.model}
                  onChange={e => setForm(f => ({ ...f, model: e.target.value, engineSize: '' }))}
                  placeholder={form.make ? 'Saisir le modèle' : "Choisir la marque d'abord"}
                  disabled={!form.make} />
              )}
            </Field>
            {engines.length > 0 && (
              <Field label="Motorisation">
                <Select value={form.engineSize} onValueChange={v => setForm(f => ({ ...f, engineSize: v }))}>
                  <SelectTrigger><SelectValue placeholder="Sélectionner" /></SelectTrigger>
                  <SelectContent>
                    {engines.map(e => <SelectItem key={e} value={e}>{e}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
            )}
            <Field label="Variante moteur (optionnel)">
              <Input value={(form as any).engineVariant || ''} onChange={e => setForm(f => ({ ...f, engineVariant: e.target.value }))} placeholder="ex: 2.0 TDI, 1.6 VTi, V6 Turbo..." />
            </Field>
            <Field label="Année" required>
              <Input type="number" min="1900" max={new Date().getFullYear() + 1}
                value={form.year} onChange={e => setForm(f => ({ ...f, year: e.target.value }))} />
            </Field>
            <Field label="Kilométrage">
              <Input type="number" min="0" value={form.mileage}
                onChange={e => setForm(f => ({ ...f, mileage: e.target.value }))} placeholder="Ex: 45 000" />
            </Field>
            {form.vehicleType !== 'motorbike' && (
              <Field label="Boîte de vitesses">
                <Select value={(form as any).transmission || ''} onValueChange={v => setForm(f => ({ ...f, transmission: v }))}>
                  <SelectTrigger><SelectValue placeholder="Sélectionner" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="manual">Manuelle</SelectItem>
                    <SelectItem value="automatic">Automatique</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
            )}
            {(form.vehicleType === 'car' || form.vehicleType === 'van') && (
              <Field label="Nombre de portes">
                <Select value={(form as any).doors || ''} onValueChange={v => setForm(f => ({ ...f, doors: v }))}>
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
            {(form.vehicleType === 'car' || form.vehicleType === 'van') && (
              <Field label="Type de carrosserie (optionnel)">
                <Select value={(form as any).bodyType || ''} onValueChange={v => setForm(f => ({ ...f, bodyType: v }))}>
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
            <MarkdownToolbar textareaRef={descriptionTextareaRef} setValue={v => setForm(f => ({ ...f, description: v }))} />
            <Textarea ref={descriptionTextareaRef} rows={4} value={form.description}
              onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
              placeholder="Équipements, historique, état général, raison de la vente…" />
          </Field>
          <Field label="Lien video (optionnel)">
            <Input
              type="url"
              value={form.videoUrl}
              onChange={e => setForm(f => ({ ...f, videoUrl: e.target.value }))}
              placeholder="https://youtube.com/watch?v=..."
              className={form.videoUrl && !form.videoUrl.startsWith('http') ? 'border-destructive' : ''}
            />
            {form.videoUrl && !form.videoUrl.startsWith('http') && (
              <p className="text-xs text-destructive mt-1">Le lien doit commencer par http</p>
            )}
          </Field>
        </SectionCard>

        {/* ── Prix ────────────────────────────────────────────────────── */}
        <SectionCard title="Prix">
          <div className="grid grid-cols-2 gap-4">
            <Field label="Prix affiché (FCFA)" required>
              <Input type="number" min="0" value={form.price}
                onChange={e => setForm(f => ({ ...f, price: e.target.value }))} placeholder="Ex: 7 500 000" />
            </Field>
            <Field label="Prix minimum accepté (FCFA)" hint="Confidentiel — visible uniquement par vous.">
              <Input type="number" min="0" value={form.minPrice}
                onChange={e => setForm(f => ({ ...f, minPrice: e.target.value }))} placeholder="Ex: 6 500 000" />
            </Field>
            <Field label="Ancien prix / barré (FCFA)" hint="Facultatif — affiche un prix barré pour mettre en avant une réduction." className="col-span-2">
              <Input type="number" min="0" value={(form as any).originalPrice ?? ''}
                onChange={e => setForm(f => ({ ...f, originalPrice: e.target.value }))} placeholder="Ex: 8 000 000" />
            </Field>
          </div>
          <div className="flex items-center gap-2 mt-2">
            <input
              type="checkbox"
              id="negotiable"
              checked={form.isNegotiable ?? false}
              onChange={e => setForm(f => ({ ...f, isNegotiable: e.target.checked }))}
              className="w-4 h-4 rounded border-border"
            />
            <label htmlFor="negotiable" className="text-sm text-muted-foreground cursor-pointer">
              Prix négociable
            </label>
          </div>
          <label className='flex items-center gap-3 cursor-pointer mt-3'>
            <Switch checked={(form as any).isUrgent ?? false} onCheckedChange={v => setForm(f => ({ ...f, isUrgent: v }))} />
            <div><p className='font-medium text-sm'>🔴 Vente urgente</p><p className='text-xs text-muted-foreground'>Attire plus d&apos;acheteurs pressés</p></div>
          </label>
        </SectionCard>

        {/* ── Options ─────────────────────────────────────────────────── */}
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

        {/* ── Paiement ────────────────────────────────────────────────── */}
        <SectionCard title="Modes de paiement acceptés">
          <div className="flex flex-wrap gap-2">
            {PAYMENT_METHODS.map(method => {
              const selected = paymentMethods.includes(method.key);
              const soon = !method.available;
              return (
                <button key={method.key} type="button" disabled={soon}
                  onClick={() => !soon && togglePayment(method.key)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-medium transition-all ${
                    soon ? 'border-border/40 text-muted-foreground/40 cursor-not-allowed'
                      : selected ? 'border-accent bg-accent/10 text-accent'
                      : 'border-border text-muted-foreground hover:border-accent/50 hover:text-foreground'
                  }`}>
                  {selected && !soon && (
                    <svg className="w-2.5 h-2.5 flex-shrink-0" fill="none" viewBox="0 0 10 8">
                      <path d="M1 4l3 3 5-6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
                    </svg>
                  )}
                  {method.label}{soon && <span className="text-[9px] opacity-60"> · bientôt</span>}
                </button>
              );
            })}
          </div>
        </SectionCard>

        {/* ── Disponibilités essai ─────────────────────────────────────── */}
        <SectionCard title="Créneaux d'essai" subtitle="Proposez des créneaux pour les essais routiers. Les acheteurs pourront en réserver un.">
          <div className="space-y-4">
            {/* Add slot form */}
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
              <div className="space-y-1.5 sm:col-span-2">
                <label className="text-xs font-medium text-muted-foreground">Date</label>
                <Input
                  type="date"
                  value={slotDate}
                  onChange={e => setSlotDate(e.target.value)}
                  min={new Date().toISOString().split('T')[0]}
                  className="h-9 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">De</label>
                <Input
                  type="time"
                  value={slotFrom}
                  onChange={e => setSlotFrom(e.target.value)}
                  className="h-9 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">À</label>
                <Input
                  type="time"
                  value={slotTo}
                  onChange={e => setSlotTo(e.target.value)}
                  className="h-9 text-sm"
                />
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              onClick={handleAddSlot}
              disabled={!slotDate || addingSlot}
              className="flex items-center gap-1.5 bg-accent text-accent-foreground hover:bg-accent/90"
            >
              {addingSlot ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              Ajouter un créneau
            </Button>

            {/* Existing slots */}
            {availabilitySlots.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-gray-100">
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Créneaux existants</p>
                <div className="flex flex-col gap-2">
                  {availabilitySlots.map((slot: any) => {
                    const d = new Date(slot.availableDate + 'T00:00:00');
                    const label = d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
                    return (
                      <div
                        key={slot.id}
                        className={`flex items-center justify-between gap-3 px-3 py-2 rounded-lg border text-sm ${
                          slot.isBooked
                            ? 'border-green-200 bg-green-50 text-green-800'
                            : 'border-border bg-muted/30 text-foreground'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <CalendarDays className="w-4 h-4 flex-shrink-0 text-muted-foreground" />
                          <span className="font-medium capitalize">{label}</span>
                          <span className="text-muted-foreground">{slot.availableFrom?.slice(0,5)} – {slot.availableTo?.slice(0,5)}</span>
                          {slot.isBooked && <span className="text-xs font-semibold text-green-700 bg-green-100 px-1.5 py-0.5 rounded-full">Réservé</span>}
                        </div>
                        {!slot.isBooked && (
                          <button
                            type="button"
                            onClick={() => handleDeleteSlot(slot.id)}
                            className="text-muted-foreground hover:text-destructive transition-colors p-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </SectionCard>


      </div>

      {/* Sticky nav */}
      <div className="sticky bottom-0 bg-white border-t border-gray-200 z-10">
        <div className="max-w-[1320px] mx-auto px-6 py-4 flex gap-3">
          <Button type="button" variant="outline" onClick={handleCancel} disabled={isPending} className="h-11 px-6 border-gray-200">
            Annuler
          </Button>
          <Button type="button" variant="outline" disabled={isPending}
            className="h-11 px-4 border-gray-200 hidden sm:flex items-center gap-1.5"
            onClick={async () => {
              if (!confirm('Créer une copie de cette annonce ?')) return;
              try {
                const res = await customFetch(`/api/listings/${listingId}/duplicate`, { method: 'POST' }) as any;
                const copy = await res.json();
                if (copy?.id) { toast({ title: 'Annonce dupliquée', description: 'Vous pouvez maintenant la modifier.' }); setLocation(`/sell/modifier/${copy.id}`); }
              } catch { toast({ title: 'Erreur lors de la duplication', variant: 'destructive' }); }
            }}>
            <Tag className="w-4 h-4" />Dupliquer
          </Button>
          <Button type="button" onClick={handleSubmit} disabled={isPending || anyUploading}
            className="flex-1 h-11 text-base bg-accent text-accent-foreground hover:bg-accent/90 border-transparent gap-2">
            {isPending
              ? <><Loader2 className="w-4 h-4 animate-spin" />Enregistrement…</>
              : anyUploading
              ? <><Loader2 className="w-4 h-4 animate-spin" />Upload en cours…</>
              : <><Pencil className="w-4 h-4" />Enregistrer les modifications</>}
          </Button>
        </div>
      </div>

    </div>
  );
}
