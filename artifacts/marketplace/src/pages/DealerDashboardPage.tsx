import React, { useState, useRef, useEffect } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useLocation, useSearch } from 'wouter';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { customFetch, useGetDealerListings, useMarkListingAsSold, useDeleteListing, useRenewListing } from '@workspace/api-client-react';
import LocationPicker from '@/components/LocationPicker';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { DealerMarketplaceContent } from '@/pages/DealerMarketplacePage';
import {
  useGetMyDealer,
  useUpdateDealer,
  useGetDealerStats,
  useGetListingFees,
  useAdminUpdateListingFees,
  useAdminStartPromo,
  useAdminEndPromo,
} from '@workspace/api-client-react';
import {
  ChevronLeft, ChevronRight, Camera, Loader2, Building2, MapPin, Phone, Mail, FileText, GripVertical,
  ExternalLink, Settings2, Zap, ZapOff, Tag, TrendingDown, RotateCcw,
  CheckCircle, CheckCircle2, XCircle, Clock, Eye, EyeOff, BarChart2, Edit2, Check, X,
  Image, User, LayoutDashboard, Car, ShieldCheck, Star, Palette, Type,
  AlignLeft, AlignCenter, AlignRight, Plus, Trash2, Globe, Upload, Play, ChevronUp, ChevronDown, Pencil,
  CreditCard, Headphones, Truck, Wrench, Award, ThumbsUp, Users, Heart, CalendarCheck,
  Search, Link2, Copy, Server, Info, Share2, Newspaper, MessageCircle, Store, AlertCircle, AlertTriangle, ArrowUpDown, HelpCircle,
  Download, FileUp, TrendingUp, Calendar, Minus,
} from 'lucide-react';
import { DndContext, closestCenter, PointerSensor, TouchSensor, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy, horizontalListSortingStrategy, arrayMove } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { proseProps, nameProps, plainProps, capSentences } from '@/lib/textAssist';

// Icon picker options for "Pourquoi nous choisir ?"
// Module-level ref to the page's QueryClient so every displayOptions merge can read the
// authoritative optimistic cache instead of a possibly-stale render snapshot.
let _qcRef: ReturnType<typeof useQueryClient> | null = null;
function latestDispOptsRaw(fallbackRaw?: string | null): Record<string, any> {
  try {
    const raw = ((_qcRef?.getQueryData(['/api/dealers/my']) as any)?.displayOptions ?? fallbackRaw) as string | null | undefined;
    return raw ? JSON.parse(raw) : {};
  } catch { return {}; }
}

// Shared broadcast channel for live-preview sync (one instance, never leaked per-save).
let _dispOptsChannel: BroadcastChannel | null = null;
function postDisplayOptions(dealerId: string | number | null | undefined, displayOptions: string) {
  try {
    if (!_dispOptsChannel) _dispOptsChannel = new BroadcastChannel('dealer-display-options');
    _dispOptsChannel.postMessage({ dealerId, displayOptions });
  } catch { /* BroadcastChannel unsupported — preview sync degrades gracefully */ }
}

// Serializes all displayOptions PATCHes per dealer so rapid saves cannot complete out of order on the server.
// When a dealer's queue drains (success or failure), both dealer caches are invalidated once so the UI
// reconciles with server truth — a failed save therefore rolls back instead of showing unsaved data as saved.
const _dispOptsPatchQueue: Record<string, Promise<unknown>> = {};
const _dispOptsPending: Record<string, number> = {};
const _dispOptsGen: Record<string, number> = {};
function queueDisplayOptionsPatch<T>(dealerKey: string | number | null | undefined, run: () => Promise<T>): Promise<T> {
  if (dealerKey === null || dealerKey === undefined || dealerKey === '') {
    return Promise.reject(new Error('queueDisplayOptionsPatch: missing dealer id'));
  }
  const k = String(dealerKey);
  // New write generation: abort any in-flight reconciliation refetch so its (older)
  // response can never overwrite the optimistic value just written by this save.
  const gen = (_dispOptsGen[k] = (_dispOptsGen[k] ?? 0) + 1);
  // revert:false aborts the in-flight refetch but KEEPS current cache data, so the
  // caller's just-published optimistic value is preserved rather than rolled back.
  _qcRef?.cancelQueries({ queryKey: ['/api/dealers/my'] }, { revert: false });
  _qcRef?.cancelQueries({ queryKey: [`/api/dealers/${k}`] }, { revert: false });
  _dispOptsPending[k] = (_dispOptsPending[k] ?? 0) + 1;
  const next = (_dispOptsPatchQueue[k] ?? Promise.resolve()).then(run, run);
  const settle = () => {
    _dispOptsPending[k] = (_dispOptsPending[k] ?? 1) - 1;
    if (_dispOptsPending[k] <= 0) {
      delete _dispOptsPending[k];
      delete _dispOptsPatchQueue[k];
      // Reconcile with server truth only once the queue is idle AND no newer write
      // generation has started; a newer save also cancels this refetch on enqueue.
      if (_dispOptsGen[k] === gen) {
        _qcRef?.invalidateQueries({ queryKey: ['/api/dealers/my'] });
        _qcRef?.invalidateQueries({ queryKey: [`/api/dealers/${k}`] });
      }
    }
  };
  const wrapped = next.then(
    (v) => { settle(); return v; },
    (e) => { settle(); throw e; },
  );
  _dispOptsPatchQueue[k] = wrapped.catch(() => {});
  return wrapped;
}

const WHY_ICON_OPTIONS = [
  { name: 'ShieldCheck', Comp: ShieldCheck },
  { name: 'CreditCard',  Comp: CreditCard  },
  { name: 'Headphones',  Comp: Headphones  },
  { name: 'Star',        Comp: Star        },
  { name: 'Clock',       Comp: Clock       },
  { name: 'Truck',       Comp: Truck       },
  { name: 'Wrench',      Comp: Wrench      },
  { name: 'Award',       Comp: Award       },
  { name: 'ThumbsUp',    Comp: ThumbsUp    },
  { name: 'MapPin',      Comp: MapPin      },
  { name: 'Phone',       Comp: Phone       },
  { name: 'Zap',         Comp: Zap         },
  { name: 'Users',       Comp: Users       },
  { name: 'Heart',       Comp: Heart       },
  { name: 'CheckCircle', Comp: CheckCircle },
] as const;

type WhyIconName = typeof WHY_ICON_OPTIONS[number]['name'];
function WhyIcon({ name, className }: { name: string; className?: string }) {
  if (name.startsWith('/') || name.startsWith('http')) {
    return <img src={name} alt="" className={`object-contain ${className ?? ''}`} />;
  }
  const opt = WHY_ICON_OPTIONS.find(o => o.name === name);
  if (opt) return <opt.Comp className={className} />;
  return <span className="text-lg leading-none">{name}</span>;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function formatXof(n: number) {
  return new Intl.NumberFormat('fr-FR').format(n) + ' FCFA';
}

async function uploadImage(file: File, token: string | null): Promise<string> {
  const urlRes = await fetch('/api/storage/uploads/request-url', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ name: file.name, size: file.size, contentType: file.type }),
  });
  if (!urlRes.ok) throw new Error('upload-url');
  const { uploadURL, objectPath } = await urlRes.json();
  const putRes = await fetch(uploadURL, { method: 'PUT', body: file, headers: { 'Content-Type': file.type } });
  if (!putRes.ok) throw new Error('put');
  return `/api/storage${objectPath}`;
}

// ── Logo image sharpener ──────────────────────────────────────────────────────
// Converts any raster logo to a crisp PNG at a pixel density that guarantees
// sharpness at the 112 px (w-28) display size up to 3.5× device pixel ratios.
// SVGs are returned unchanged — they are already vector-crisp.
async function sharpLogoFile(original: File): Promise<File> {
  if (original.type === 'image/svg+xml') return original;
  const MAX = 600; // px — enough for 5× DPR headroom at the 112 px preview
  return new Promise<File>((resolve, reject) => {
    const img = new window.Image();
    const objectUrl = URL.createObjectURL(original);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      // Only downscale — never upscale a small logo (upscaling = blurry)
      const scale = Math.min(1, MAX / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.round(img.naturalWidth  * scale);
      const h = Math.round(img.naturalHeight * scale);
      const canvas = document.createElement('canvas');
      canvas.width  = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d')!;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      canvas.toBlob(blob => {
        if (!blob) { reject(new Error('canvas-toBlob')); return; }
        // Always output PNG — lossless + supports transparency
        const name = original.name.replace(/\.(jpe?g|gif|bmp|webp|avif)$/i, '.png');
        resolve(new File([blob], name, { type: 'image/png' }));
      }, 'image/png');
    };
    img.onerror = () => { URL.revokeObjectURL(objectUrl); reject(new Error('img-load')); };
    img.src = objectUrl;
  });
}

// ── Logo uploader ─────────────────────────────────────────────────────────────

function LogoUploader({
  dealerId,
  logoUrl,
  name,
}: {
  dealerId: number;
  logoUrl?: string | null;
  name: string;
}) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const update = useUpdateDealer();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const initials = name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast({ title: 'Fichier invalide', description: 'Sélectionnez une image.', variant: 'destructive' });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast({ title: 'Fichier trop grand', description: 'La photo doit faire moins de 5 Mo.', variant: 'destructive' });
      return;
    }
    setUploading(true);
    try {
      const token = localStorage.getItem('automoto_token');
      // sharpLogoFile can reject on canvas/image-load errors — fall back to original
      const crispFile = await sharpLogoFile(file).catch(() => file);
      const url = await uploadImage(crispFile, token);
      const updated = await update.mutateAsync({ dealerId, data: { logoUrl: url } });
      // Write the fresh dealer directly into both caches — avoids a re-fetch
      // that the HTTP 304 layer would serve stale anyway.
      qc.setQueryData(['/api/dealers/my'], updated);
      qc.setQueryData([`/api/dealers/${dealerId}`], updated);
      toast({ title: 'Logo mis à jour ✓' });
    } catch {
      toast({ title: 'Erreur', description: 'Impossible de mettre à jour le logo.', variant: 'destructive' });
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const handleRemove = async () => {
    setUploading(true);
    try {
      const updated = await update.mutateAsync({ dealerId, data: { logoUrl: null } as any });
      qc.setQueryData(['/api/dealers/my'], updated);
      qc.setQueryData([`/api/dealers/${dealerId}`], updated);
      toast({ title: 'Logo supprimé ✓' });
    } catch {
      toast({ title: 'Erreur', description: 'Impossible de supprimer le logo.', variant: 'destructive' });
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="relative group flex-shrink-0">
      <div className="w-28 h-28 rounded-2xl border-4 border-white shadow-lg overflow-hidden flex items-center justify-center text-primary-foreground font-bold text-3xl"
        style={{ background: logoUrl ? 'repeating-conic-gradient(#e5e7eb 0% 25%, #ffffff 0% 50%) 0 0 / 16px 16px' : undefined, backgroundColor: logoUrl ? undefined : 'hsl(var(--primary))' }}>
        {logoUrl
          ? <img src={logoUrl} alt="Logo" className="w-full h-full object-contain" />
          : initials}
      </div>
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={uploading}
        aria-label="Changer le logo"
        className="absolute inset-0 rounded-2xl flex items-center justify-center bg-black/50 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity disabled:cursor-not-allowed focus:outline-none"
      >
        {uploading
          ? <Loader2 className="w-7 h-7 text-white animate-spin" />
          : <Camera className="w-7 h-7 text-white" />}
      </button>
      {logoUrl && !uploading && (
        <button
          type="button"
          onClick={e => { e.stopPropagation(); handleRemove(); }}
          aria-label="Supprimer le logo"
          className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-destructive text-destructive-foreground flex items-center justify-center shadow-md opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity hover:bg-destructive/90 focus:outline-none z-10"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
      <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={handleFile} />
    </div>
  );
}

// ── Brand logo carousel manager ──────────────────────────────────────────────

function BrandLogoCarouselManager({
  dealerId,
  displayOptions,
}: {
  dealerId: number;
  displayOptions?: string | null;
}) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [uploading, setUploading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const parsed = latestDispOptsRaw(displayOptions);
  const logos: string[] = parsed.brandLogos ?? [];
  const speed: number = parsed.brandCarouselSpeed ?? 30;

  const saveOpts = async (patch: Record<string, unknown> | ((latest: Record<string, any>) => Record<string, unknown>)) => {
    const _lraw = ((qc.getQueryData(['/api/dealers/my']) as any)?.displayOptions ?? (qc.getQueryData([`/api/dealers/${dealerId}`]) as any)?.displayOptions ?? displayOptions) as string | null | undefined;
    const _latest = (() => { try { return _lraw ? JSON.parse(_lraw) : {}; } catch { return {}; } })();
    const resolved = typeof patch === 'function' ? patch(_latest) : patch;
    const next = JSON.stringify({ ..._latest, ...resolved });
    const _updC = (old: any) => old ? { ...old, displayOptions: next } : old;
    qc.setQueryData(['/api/dealers/my'], _updC);
    qc.setQueryData([`/api/dealers/${dealerId}`], _updC);
    postDisplayOptions(dealerId, next);
    await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: next }) }));
  };

  const handleFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (!files.length) return;
    setUploading(true);
    try {
      const token = localStorage.getItem('automoto_token');
      const urls = await Promise.all(files.map(f => uploadImage(f, token)));
      await saveOpts((l) => ({ brandLogos: [...(Array.isArray(l.brandLogos) ? l.brandLogos : []), ...urls] }));
      toast({ title: `${urls.length} logo(s) ajouté(s) ✓` });
    } catch {
      toast({ title: "Erreur lors de l'upload", variant: 'destructive' });
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const removeLogo = async (idx: number) => {
    await saveOpts((l) => ({ brandLogos: (Array.isArray(l.brandLogos) ? l.brandLogos : logos).filter((_: string, i: number) => i !== idx) }));
    toast({ title: 'Logo supprimé ✓' });
  };

  const logoSize: string    = parsed.brandLogoSize ?? 'sm';
  const visible: boolean    = parsed.brandCarouselVisible !== false;
  const position: string    = parsed.brandCarouselPosition ?? 'hero';

  const SPEEDS = [
    { value: 15, label: 'Rapide' },
    { value: 30, label: 'Moyen' },
    { value: 50, label: 'Lent' },
  ];

  const SIZES = [
    { value: 'sm', label: 'Petit' },
    { value: 'lg', label: 'Grand' },
  ];

  const POSITIONS = [
    { value: 'hero',   label: 'Sous le hero' },
    { value: 'tabs',   label: 'Avant les onglets' },
    { value: 'footer', label: 'Avant le pied de page' },
  ];

  return (
    <div className="space-y-4">
      {/* Show / hide toggle */}
      <div className="flex items-center justify-between p-3 rounded-xl border border-border bg-muted/30">
        <div>
          <p className="text-sm font-medium">Afficher le carousel</p>
          <p className="text-xs text-muted-foreground">Visible sur votre vitrine</p>
        </div>
        <button type="button" onClick={() => saveOpts({ brandCarouselVisible: !visible })}
          className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none ${visible ? 'bg-accent' : 'bg-muted-foreground/30'}`}>
          <span className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${visible ? 'translate-x-6' : 'translate-x-1'}`} />
        </button>
      </div>
      {logos.length > 0 ? (
        <div className="flex flex-wrap gap-3">
          {logos.map((url, idx) => (
            <div key={idx} className="relative group w-24 h-16 rounded-xl border border-border bg-white flex items-center justify-center overflow-hidden shadow-sm"
              style={{ background: 'repeating-conic-gradient(#f0f0f0 0% 25%, #ffffff 0% 50%) 0 0 / 12px 12px' }}>
              <img src={url} alt={`Marque ${idx + 1}`} className="max-w-[80%] max-h-[80%] object-contain" />
              <button type="button" onClick={() => removeLogo(idx)}
                className="absolute top-1 right-1 w-5 h-5 rounded-full bg-red-500 text-white text-xs font-bold flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity focus:outline-none">
                ×
              </button>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground italic">Aucun logo ajouté. Ajoutez les marques que vous commercialisez (Toyota, Honda, Renault…).</p>
      )}

      <button type="button" onClick={() => inputRef.current?.click()} disabled={uploading}
        className="flex items-center gap-2 px-4 py-2 rounded-lg border border-dashed border-border text-sm text-muted-foreground hover:border-accent hover:text-accent transition-colors focus:outline-none disabled:opacity-50">
        {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
        Ajouter des logos
      </button>
      <input ref={inputRef} type="file" accept="image/*" multiple className="hidden" onChange={handleFiles} />

      <div className="pt-3 border-t border-border flex flex-col gap-4">
        <div>
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Position sur la vitrine</p>
          <div className="flex items-center gap-2 flex-wrap">
            {POSITIONS.map(({ value, label }) => (
              <button key={value} type="button" onClick={() => saveOpts({ brandCarouselPosition: value })}
                className={`px-4 py-1.5 rounded-lg border text-sm transition-colors focus:outline-none ${position === value ? 'border-accent bg-accent/10 text-accent font-semibold' : 'border-border text-muted-foreground hover:border-accent/50'}`}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Taille des logos</p>
          <div className="flex items-center gap-2">
            {SIZES.map(({ value, label }) => (
              <button key={value} type="button" onClick={() => saveOpts({ brandLogoSize: value })}
                className={`px-4 py-1.5 rounded-lg border text-sm transition-colors focus:outline-none ${logoSize === value ? 'border-accent bg-accent/10 text-accent font-semibold' : 'border-border text-muted-foreground hover:border-accent/50'}`}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Vitesse du défilement</p>
          <div className="flex items-center gap-2">
            {SPEEDS.map(({ value, label }) => (
              <button key={value} type="button" onClick={() => saveOpts({ brandCarouselSpeed: value })}
                className={`px-4 py-1.5 rounded-lg border text-sm transition-colors focus:outline-none ${speed === value ? 'border-accent bg-accent/10 text-accent font-semibold' : 'border-border text-muted-foreground hover:border-accent/50'}`}>
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Cover uploader (multi-photo carousel) ────────────────────────────────────

const MAX_COVERS = 5;
// Storefront cover dimensions — h-[24rem] mobile (384px) / sm:h-[42rem] desktop (672px), full viewport width.
// Update these two constants whenever the storefront cover height changes.
const COVER_HEIGHT_PX = 670;   // matches .hero-standard in index.css
const COVER_WIDTH_PX  = 1920;  // recommended minimum width for full-bleed quality
const HERO_SIZE_OPTIONS = [
  { value: 'small',   label: 'Compact',     dims: '1 920 × 470 px', ratio: '4 : 1' },
  { value: 'default', label: 'Standard',    dims: '1 920 × 670 px', ratio: '3 : 1' },
  { value: 'large',   label: 'Panoramique', dims: '1 920 × 890 px', ratio: '2 : 1' },
];

function normalizeHeroCfg(p: Partial<HeroTextConfig>): HeroTextConfig {
  const baseSize = p.size !== undefined ? Number(p.size) : HERO_TEXT_DEFAULTS.size;
  return {
    ...HERO_TEXT_DEFAULTS,
    ...p,
    text2:   p.text2   !== undefined ? String(p.text2)    : HERO_TEXT_DEFAULTS.text2,
    bold:    p.bold    !== undefined ? Boolean(p.bold)    : HERO_TEXT_DEFAULTS.bold,
    italic:  p.italic  !== undefined ? Boolean(p.italic)  : HERO_TEXT_DEFAULTS.italic,
    shadow:  p.shadow  !== undefined ? Boolean(p.shadow)  : HERO_TEXT_DEFAULTS.shadow,
    // Line-2 style fields — fall back to line-1 values when loading old saved data
    font2:   p.font2   !== undefined ? String(p.font2)    : (p.font   ?? HERO_TEXT_DEFAULTS.font),
    size2:   p.size2   !== undefined ? Number(p.size2)    : Math.max(16, Math.round(baseSize * 0.62)),
    color2:  p.color2  !== undefined ? String(p.color2)   : (p.color  ?? HERO_TEXT_DEFAULTS.color),
    bold2:   p.bold2   !== undefined ? Boolean(p.bold2)   : HERO_TEXT_DEFAULTS.bold2,
    italic2: p.italic2 !== undefined ? Boolean(p.italic2) : HERO_TEXT_DEFAULTS.italic2,
    shadow2: p.shadow2 !== undefined ? Boolean(p.shadow2) : HERO_TEXT_DEFAULTS.shadow2,
  };
}

function parseHeroArr(raw?: string | null): (HeroTextConfig | null)[] {
  try {
    if (!raw) return [];
    const p = JSON.parse(raw);
    if (Array.isArray(p)) return p.map((c: unknown) => c && typeof c === 'object' ? normalizeHeroCfg(c as Partial<HeroTextConfig>) : null);
    if (p && p.text) return [normalizeHeroCfg(p)]; // backward compat: single object → first slot
    return [];
  } catch { return []; }
}

function SortableCoverThumb({ url, isActive, hasText, onSelect, onRemove }: {
  url: string; isActive: boolean; hasText: boolean;
  onSelect: () => void; onRemove: (e: React.MouseEvent) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: url });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.4 : 1, zIndex: isDragging ? 50 : undefined }}
      className={`relative flex-shrink-0 w-16 h-16 rounded-xl overflow-hidden border-2 transition-all touch-none select-none cursor-grab active:cursor-grabbing ${isActive ? 'border-accent' : 'border-transparent'}`}
      onClick={onSelect}
      {...attributes}
      {...listeners}
    >
      <img src={url} alt="" className="w-full h-full object-cover pointer-events-none" draggable={false} />
      {hasText && (
        <div className="absolute bottom-0.5 left-0.5 bg-black/70 rounded px-1 py-px pointer-events-none">
          <Type className="w-2.5 h-2.5 text-white" />
        </div>
      )}
      <button
        type="button"
        onPointerDown={e => e.stopPropagation()}
        onClick={onRemove}
        className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-black/70 text-white text-[10px] flex items-center justify-center hover:bg-red-600 transition-colors z-10"
      >×</button>
    </div>
  );
}

type PostItem = { id: string; title: string; coverImage?: string; body?: string; intro?: string; sections?: unknown[]; seoTitle?: string; seoDescription?: string; createdAt?: string };
type PostKind = 'blog' | 'guide';
function SortablePostRow({ post, kind, onEdit, onDelete }: {
  post: PostItem; kind: PostKind; onEdit: () => void; onDelete: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: post.id });
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.4 : 1 }}
      className="flex items-center gap-3 bg-card border border-border rounded-xl p-3">
      <button type="button" {...attributes} {...listeners}
        className="cursor-grab active:cursor-grabbing text-muted-foreground/40 hover:text-muted-foreground flex-shrink-0 focus:outline-none touch-none select-none">
        <GripVertical className="w-4 h-4" />
      </button>
      {post.coverImage && <img src={post.coverImage} alt="" className="w-14 h-10 object-cover rounded-lg flex-shrink-0" />}
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold truncate">{post.title}</p>
        {post.body && <p className="text-xs text-muted-foreground truncate">{post.body.slice(0, 70)}</p>}
      </div>
      <button type="button" onClick={onEdit}
        className="w-7 h-7 flex items-center justify-center text-muted-foreground hover:text-accent rounded-lg flex-shrink-0 transition-colors">
        <Pencil className="w-3.5 h-3.5" />
      </button>
      <button type="button" onClick={onDelete}
        className="w-7 h-7 flex items-center justify-center text-muted-foreground hover:text-destructive rounded-lg flex-shrink-0 transition-colors">
        <Trash2 className="w-4 h-4" />
      </button>
    </div>
  );
}

function CoverUploader({
  dealerId,
  coverPhotos,
  coverUrl,
  heroText,
  ctaEnabled,
  ctaText,
  ctaColor,
  ctaShape,
  ctaSlideIndex,
  coverDisplayMode,
  coverDarken,
  coverHeroSize,
  onActiveChange,
  onSaveDisplayMode,
  onSaveDarken,
  onSaveHeroSize,
}: {
  dealerId: number;
  coverPhotos?: string[];
  coverUrl?: string | null;
  heroText?: string | null;
  ctaEnabled?: boolean;
  ctaText?: string | null;
  ctaColor?: string | null;
  ctaShape?: string | null;
  ctaSlideIndex?: number;
  coverDisplayMode?: 'slider' | 'random';
  coverDarken?: number;
  coverHeroSize?: string;
  onActiveChange?: (idx: number) => void;
  onSaveDisplayMode?: (mode: 'slider' | 'random') => Promise<void>;
  onSaveDarken?: (v: number) => Promise<void>;
  onSaveHeroSize?: (v: string) => Promise<void>;
}) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const update = useUpdateDealer();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const changeActive = (idx: number) => { setActiveIdx(idx); onActiveChange?.(idx); };
  const [heroTexts, setHeroTexts] = useState<(HeroTextConfig | null)[]>(() => parseHeroArr(heroText));
  const [localDisplayMode, setLocalDisplayMode] = useState<'slider' | 'random'>(coverDisplayMode ?? 'slider');
  const [localDarken, setLocalDarken] = useState<number>(coverDarken ?? 0);
  const [localHeroSize, setLocalHeroSize] = useState<string>(coverHeroSize ?? 'default');

  // Sync heroTexts and localDisplayMode when props change (e.g. after a save invalidates the query)
  useEffect(() => { setHeroTexts(parseHeroArr(heroText)); }, [heroText]);
  useEffect(() => { setLocalDisplayMode(coverDisplayMode ?? 'slider'); }, [coverDisplayMode]);
  useEffect(() => { setLocalDarken(coverDarken ?? 0); }, [coverDarken]);
  useEffect(() => { setLocalHeroSize(coverHeroSize ?? 'default'); }, [coverHeroSize]);

  // Normalise: prefer coverPhotos array, fall back to legacy coverUrl
  const photos: string[] = (coverPhotos && coverPhotos.length > 0)
    ? coverPhotos : (coverUrl ? [coverUrl] : []);

  // Local copy for drag-to-reorder (optimistic)
  const [localPhotos, setLocalPhotos] = useState<string[]>(photos);
  const photosKey = photos.join('\n');
  useEffect(() => { setLocalPhotos(photos); }, [photosKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const coverSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor,   { activationConstraint: { delay: 150, tolerance: 5 } }),
  );

  const handleCoverDragEnd = async (event: any) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIdx = localPhotos.indexOf(active.id as string);
    const newIdx = localPhotos.indexOf(over.id as string);
    if (oldIdx === -1 || newIdx === -1) return;
    const reorderedPhotos = arrayMove(localPhotos, oldIdx, newIdx);
    const reorderedTexts  = arrayMove(heroTexts,   oldIdx, newIdx);
    setLocalPhotos(reorderedPhotos);
    setHeroTexts(reorderedTexts);
    changeActive(reorderedPhotos.indexOf(localPhotos[safeIdx]));
    try { await savePhotos(reorderedPhotos, reorderedTexts); }
    catch { setLocalPhotos(photos); setHeroTexts(parseHeroArr(heroText)); }
  };

  const safeIdx = localPhotos.length > 0 ? Math.min(activeIdx, localPhotos.length - 1) : 0;

  const activeCfg = heroTexts[safeIdx] ?? null;

  // Load Google Font for the active photo's config
  useEffect(() => {
    if (activeCfg?.font && !['Inter', 'Georgia'].includes(activeCfg.font)) {
      loadGoogleFont(activeCfg.font);
    }
  }, [activeCfg?.font]);

  const savePhotos = async (nextPhotos: string[], nextTexts?: (HeroTextConfig | null)[], extras?: Record<string, unknown>) => {
    const data: Record<string, unknown> = { coverPhotos: nextPhotos, coverUrl: nextPhotos[0] ?? null, ...extras };
    if (nextTexts !== undefined) data.heroText = JSON.stringify(nextTexts);
    await update.mutateAsync({ dealerId, data: data as any });
    await qc.invalidateQueries({ queryKey: ['/api/dealers/my'] });
    await qc.invalidateQueries({ queryKey: [`/api/dealers/${dealerId}`] });
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (!files.length) return;
    const available = MAX_COVERS - photos.length;
    const toUpload = files.slice(0, available);
    if (!toUpload.every(f => f.type.startsWith('image/'))) {
      toast({ title: 'Fichier invalide', description: 'Sélectionnez des images uniquement.', variant: 'destructive' });
      return;
    }
    if (toUpload.some(f => f.size > 10 * 1024 * 1024)) {
      toast({ title: 'Fichier trop grand', description: 'Chaque photo doit faire moins de 10 Mo.', variant: 'destructive' });
      return;
    }
    setUploading(true);
    try {
      const token = localStorage.getItem('automoto_token');
      const urls = await Promise.all(toUpload.map(f => uploadImage(f, token)));
      const next = [...photos, ...urls];
      await savePhotos(next, undefined, { ctaEnabled: false });
      changeActive(next.length - 1);
      toast({ title: `${urls.length} photo${urls.length > 1 ? 's' : ''} ajoutée${urls.length > 1 ? 's' : ''} ✓` });
    } catch {
      toast({ title: 'Erreur', description: 'Impossible de mettre à jour la couverture.', variant: 'destructive' });
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const removePhoto = async (idx: number) => {
    const nextPhotos = photos.filter((_, i) => i !== idx);
    const nextTexts = heroTexts.filter((_, i) => i !== idx);
    try {
      await savePhotos(nextPhotos, nextTexts);
      setHeroTexts(nextTexts);
      changeActive(Math.min(safeIdx, Math.max(0, nextPhotos.length - 1)));
      toast({ title: 'Photo supprimée ✓' });
    } catch {
      toast({ title: 'Erreur', description: 'Impossible de supprimer la photo.', variant: 'destructive' });
    }
  };

  const handleTextSave = async (v: string) => {
    let parsed: HeroTextConfig;
    try { parsed = JSON.parse(v); } catch { toast({ title: 'Erreur', description: 'Texte du hero invalide.', variant: 'destructive' }); return; }
    const next = [...heroTexts];
    while (next.length <= safeIdx) next.push(null);
    next[safeIdx] = parsed;
    setHeroTexts(next);
    await update.mutateAsync({ dealerId, data: { heroText: JSON.stringify(next) } as any });
    await qc.invalidateQueries({ queryKey: ['/api/dealers/my'] });
    await qc.invalidateQueries({ queryKey: [`/api/dealers/${dealerId}`] });
    toast({ title: 'Texte mis à jour ✓' });
  };

  const alignClass = activeCfg?.align === 'center' ? 'text-center' : activeCfg?.align === 'right' ? 'text-right' : 'text-left';

  return (
    <div className="space-y-2">
      {/* Main preview */}
      <div className="relative group h-24 sm:h-32 rounded-2xl bg-gradient-to-br from-slate-700 to-slate-900 overflow-hidden flex items-center">
        {photos.length > 0 && (
          <img
            src={photos[safeIdx]}
            alt="Couverture"
            className="absolute inset-0 w-full h-full object-cover transition-opacity duration-300"
          />
        )}
        {/* Darken overlay preview */}
        {localDarken > 0 && (
          <div className="absolute inset-0 pointer-events-none z-[6]" style={{ background: `rgba(0,0,0,${localDarken})` }} />
        )}

        {/* Text + CTA overlay preview */}
        {(activeCfg && (activeCfg.text || activeCfg.text2)) || (ctaEnabled && ctaText && safeIdx === (ctaSlideIndex ?? 0)) ? (
          <div
            className="absolute inset-0 flex items-center pointer-events-none z-10"
            style={{ background: 'radial-gradient(ellipse at center, rgba(0,0,0,.30) 0%, rgba(0,0,0,.06) 70%, transparent 100%)' }}
          >
            <div className="w-full px-6" style={{ textAlign: activeCfg?.align ?? 'left' }}>
              {activeCfg?.text && (
                <span style={{
                  fontFamily: activeCfg.font,
                  fontSize: Math.min(activeCfg.size, 48),
                  color: activeCfg.color,
                  fontWeight: activeCfg.bold !== false ? 700 : 400,
                  fontStyle: activeCfg.italic ? 'italic' : 'normal',
                  textShadow: activeCfg.shadow !== false ? '0 2px 8px rgba(0,0,0,.7)' : 'none',
                  lineHeight: 1.2,
                  display: 'block',
                }}>
                  {activeCfg.text}
                </span>
              )}
              {activeCfg?.text2 && (
                <span style={{
                  fontFamily: (activeCfg as any).font2 ?? activeCfg.font,
                  fontSize: Math.min((activeCfg as any).size2 ?? Math.round(activeCfg.size * 0.62), 30),
                  color: (activeCfg as any).color2 ?? activeCfg.color,
                  fontWeight: ((activeCfg as any).bold2 !== undefined ? (activeCfg as any).bold2 : false) ? 700 : 400,
                  fontStyle: ((activeCfg as any).italic2 ?? false) ? 'italic' : 'normal',
                  textShadow: ((activeCfg as any).shadow2 !== false) ? '0 1px 6px rgba(0,0,0,.7)' : 'none',
                  lineHeight: 1.3,
                  display: 'block',
                  marginTop: '0.3em',
                }}>
                  {activeCfg.text2}
                </span>
              )}
              {ctaEnabled && ctaText && safeIdx === (ctaSlideIndex ?? 0) && (
                <span style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  marginTop: activeCfg?.text ? '1em' : undefined,
                  padding: '6px 16px',
                  backgroundColor: ctaColor || '#f59e0b',
                  color: '#fff',
                  borderRadius: ctaShape === 'pill' ? '999px' : ctaShape === 'square' ? '0px' : '8px',
                  fontSize: '14px',
                  fontWeight: 600,
                }}>
                  {ctaText}
                </span>
              )}
            </div>
          </div>
        ) : null}

        {/* Prev / Next arrows */}
        {photos.length > 1 && (
          <>
            <button type="button" onClick={() => changeActive((safeIdx - 1 + photos.length) % photos.length)}
              className="absolute left-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/50 text-white flex items-center justify-center hover:bg-black/70 transition-colors z-20">‹</button>
            <button type="button" onClick={() => changeActive((safeIdx + 1) % photos.length)}
              className="absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/50 text-white flex items-center justify-center hover:bg-black/70 transition-colors z-20">›</button>
          </>
        )}

        {/* Dot indicators */}
        {photos.length > 1 && (
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex gap-1.5 z-20">
            {photos.map((_, i) => (
              <button key={i} type="button" onClick={() => changeActive(i)}
                className={`w-1.5 h-1.5 rounded-full transition-all ${i === safeIdx ? 'bg-white w-3' : 'bg-white/50'}`} />
            ))}
          </div>
        )}

        {/* Add / upload overlay */}
        {photos.length < MAX_COVERS && (
          <button type="button" onClick={() => inputRef.current?.click()} disabled={uploading}
            aria-label="Ajouter une photo de couverture"
            className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/40 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity disabled:cursor-not-allowed focus:outline-none z-20">
            {uploading
              ? <Loader2 className="w-7 h-7 text-white animate-spin" />
              : <><Camera className="w-7 h-7 text-white" /><span className="text-white text-sm font-medium">{photos.length === 0 ? 'Ajouter une couverture' : 'Ajouter une photo'}</span><span className="text-white/60 text-xs">{photos.length}/{MAX_COVERS} photos</span></>
            }
          </button>
        )}

        {photos.length === MAX_COVERS && (
          <div className="absolute top-3 right-3 bg-black/60 text-white text-xs px-2 py-1 rounded-full z-20">{MAX_COVERS}/{MAX_COVERS} photos</div>
        )}
      </div>

      {/* Amber hero text preview note */}
      {activeCfg?.text && (
        <p className="text-xs text-amber-600 flex items-center gap-1">
          <Eye className="w-3 h-3 flex-shrink-0" />
          Aperçu du texte hero — <button type="button" className="underline hover:opacity-70 transition-opacity" onClick={() => { const el = document.querySelector('[data-hero-text-editor]') as HTMLElement; el?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }}>modifier le texte</button>
        </p>
      )}

      {/* Hero size picker + dynamic dimension guide */}
      <div className="space-y-1.5">
        <p className="text-xs font-medium text-muted-foreground">Hauteur du héros</p>
        <div className="flex gap-2 flex-wrap">
          {HERO_SIZE_OPTIONS.map(opt => (
            <button key={opt.value} type="button"
              onClick={async () => { setLocalHeroSize(opt.value); await onSaveHeroSize?.(opt.value); }}
              className={`px-3 py-1.5 text-xs rounded-lg border transition-all focus:outline-none ${localHeroSize === opt.value ? 'border-accent bg-accent/10 text-accent font-semibold' : 'border-border text-muted-foreground hover:border-accent/50'}`}>
              {opt.label}
            </button>
          ))}
        </div>
        <div className="flex items-start gap-1.5 text-[11px] text-muted-foreground leading-snug">
          <Info className="w-3 h-3 flex-shrink-0 mt-px" />
          <span>
            Dimensions recommandées&nbsp;:&nbsp;
            <strong className="font-semibold text-foreground">{(HERO_SIZE_OPTIONS.find(o => o.value === localHeroSize) ?? HERO_SIZE_OPTIONS[1]).dims}</strong>
            &nbsp;(ratio&nbsp;{(HERO_SIZE_OPTIONS.find(o => o.value === localHeroSize) ?? HERO_SIZE_OPTIONS[1]).ratio}, paysage) · JPG ou PNG · max&nbsp;10&nbsp;Mo
          </span>
        </div>
      </div>

      {/* Thumbnail strip — drag to reorder */}
      {localPhotos.length > 0 && (
        <DndContext sensors={coverSensors} collisionDetection={closestCenter} onDragEnd={handleCoverDragEnd}>
          <SortableContext items={localPhotos} strategy={horizontalListSortingStrategy}>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {localPhotos.map((url, i) => (
                <SortableCoverThumb
                  key={url}
                  url={url}
                  isActive={i === safeIdx}
                  hasText={!!heroTexts[i]?.text}
                  onSelect={() => changeActive(i)}
                  onRemove={e => { e.stopPropagation(); removePhoto(localPhotos.indexOf(url)); }}
                />
              ))}
              {localPhotos.length < MAX_COVERS && (
                <button type="button" onClick={() => inputRef.current?.click()} disabled={uploading}
                  className="flex-shrink-0 w-16 h-16 rounded-xl border-2 border-dashed border-border flex items-center justify-center text-muted-foreground hover:border-accent hover:text-accent transition-colors">
                  <Camera className="w-5 h-5" />
                </button>
              )}
            </div>
          </SortableContext>
        </DndContext>
      )}

      <input ref={inputRef} type="file" accept="image/*" multiple className="hidden" onChange={handleFile} />

      {/* Display mode toggle — only shown when there are multiple photos */}
      {photos.length > 1 && (
        <div className="flex items-center gap-3 py-3 px-1">
          <span className="text-xs text-muted-foreground font-medium shrink-0">Affichage :</span>
          {([
            { value: 'slider', label: 'Diaporama automatique', icon: '▶' },
            { value: 'random', label: 'Photo aléatoire',       icon: '⟳' },
          ] as const).map(opt => (
            <button
              key={opt.value}
              type="button"
              onClick={async () => { setLocalDisplayMode(opt.value); await onSaveDisplayMode?.(opt.value); }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors focus:outline-none ${
                localDisplayMode === opt.value
                  ? 'bg-accent text-accent-foreground border-accent'
                  : 'border-border text-muted-foreground hover:bg-muted'
              }`}
            >
              <span className="text-[11px]">{opt.icon}</span>
              {opt.label}
            </button>
          ))}
        </div>
      )}

      {/* Darken filter — shown whenever there is at least one photo */}
      {photos.length > 0 && (
        <div className="flex items-center gap-3 py-2 px-1">
          <span className="text-xs text-muted-foreground font-medium shrink-0">Filtre sombre :</span>
          {([
            { value: 0,    label: 'Aucun' },
            { value: 0.2,  label: 'Léger' },
            { value: 0.4,  label: 'Moyen' },
            { value: 0.6,  label: 'Fort'  },
          ] as const).map(opt => (
            <button
              key={opt.value}
              type="button"
              onClick={async () => { setLocalDarken(opt.value); await onSaveDarken?.(opt.value); }}
              className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors focus:outline-none ${
                localDarken === opt.value
                  ? 'bg-accent text-accent-foreground border-accent'
                  : 'border-border text-muted-foreground hover:bg-muted'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      )}

      {/* Per-photo text editor — shown when at least one photo exists */}
      {photos.length > 0 && (
        <div className="pt-4 border-t border-border mt-2">
          <div className="flex items-center gap-2 mb-3">
            <Type className="w-4 h-4 text-muted-foreground" />
            <span className="text-sm font-semibold">Texte sur cette photo</span>
            {photos.length > 1 && (
              <span className="text-xs text-muted-foreground ml-auto">Photo {safeIdx + 1} / {photos.length}</span>
            )}
          </div>
          <HeroTextEditor
            key={safeIdx}
            value={activeCfg ? JSON.stringify(activeCfg) : null}
            onSave={handleTextSave}
          />
        </div>
      )}
    </div>
  );
}

// ── Inline editable field ─────────────────────────────────────────────────────

function EditableField({
  label,
  value,
  placeholder,
  multiline = false,
  icon: Icon,
  onSave,
}: {
  label: string;
  value?: string | null;
  placeholder: string;
  multiline?: boolean;
  icon: React.ElementType;
  onSave: (v: string) => void | Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value ?? '');
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();

  // Sync when parent updates
  useEffect(() => { setDraft(value ?? ''); }, [value]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(draft.trim());
      setEditing(false);
    } catch {
      toast({ title: 'Erreur', description: 'Impossible de sauvegarder.', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    setDraft(value ?? '');
    setEditing(false);
  };

  return (
    <div className="group">
      <label className="text-xs font-medium text-muted-foreground mb-1.5 flex items-center gap-1.5">
        <Icon className="w-3.5 h-3.5" />
        {label}
      </label>
      {editing ? (
        <div className="flex gap-2 items-start">
          {multiline ? (
            <Textarea
              value={draft}
              onChange={e => setDraft(e.target.value)}
              placeholder={placeholder}
              rows={3}
              className="text-sm flex-1"
              autoFocus
              autoCapitalize="sentences"
            />
          ) : (
            <Input
              value={draft}
              onChange={e => setDraft(e.target.value)}
              placeholder={placeholder}
              className="text-sm h-9 flex-1"
              autoFocus
              autoCapitalize="sentences"
              onKeyDown={e => { if (e.key === 'Enter') handleSave(); if (e.key === 'Escape') handleCancel(); }}
            />
          )}
          <div className="flex gap-1 flex-shrink-0 mt-0.5">
            <button
              onClick={handleSave}
              disabled={saving}
              className="w-8 h-8 rounded-lg bg-accent text-accent-foreground flex items-center justify-center hover:bg-accent/90 disabled:opacity-50 focus:outline-none"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
            </button>
            <button
              onClick={handleCancel}
              disabled={saving}
              className="w-8 h-8 rounded-lg bg-muted text-muted-foreground flex items-center justify-center hover:bg-muted/80 focus:outline-none"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="w-full text-left flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border border-dashed border-border hover:border-accent/50 hover:bg-accent/5 transition-colors group/field focus:outline-none"
        >
          <span className={`text-sm flex-1 truncate ${value ? 'text-foreground capitalize' : 'text-muted-foreground italic'}`}>
            {value || placeholder}
          </span>
          <Edit2 className="w-3.5 h-3.5 text-muted-foreground/0 group-hover/field:text-muted-foreground transition-colors flex-shrink-0" />
        </button>
      )}
    </div>
  );
}

// ── Admin: listing fees editor ─────────────────────────────────────────────────

const DURATIONS = [7, 15, 30, 45] as const;

function ListingFeesEditor() {
  const { toast } = useToast();
  const { data: fees = [], refetch } = useGetListingFees();
  const updateFees = useAdminUpdateListingFees();
  const startPromo  = useAdminStartPromo();
  const endPromo    = useAdminEndPromo();
  const [edits, setEdits] = useState<Record<number, number>>({});

  const feeMap: Record<number, { price: number; standard: number | null | undefined }> = {};
  DURATIONS.forEach(d => {
    const row = fees.find((f: any) => f.durationDays === d);
    feeMap[d] = { price: edits[d] ?? row?.priceXof ?? 0, standard: row?.standardPriceXof };
  });

  const promoActive = fees.some((f: any) => f.standardPriceXof != null);

  const handleSave = () => {
    updateFees.mutate(
      { data: { fees: DURATIONS.map(d => ({ durationDays: d, priceXof: feeMap[d].price })) } },
      { onSuccess: () => { toast({ title: 'Tarifs mis à jour ✓' }); setEdits({}); refetch(); },
        onError: () => toast({ title: 'Erreur', variant: 'destructive' }) },
    );
  };

  const isBusy = updateFees.isPending || startPromo.isPending || endPromo.isPending;

  return (
    <div className="space-y-6">
      {/* Marketplace CTA */}
      <div className="flex items-center justify-between gap-4 rounded-xl bg-accent/5 border border-accent/30 px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-full bg-accent/10 flex items-center justify-center flex-shrink-0">
            <Building2 className="w-5 h-5 text-accent" />
          </div>
          <div>
            <p className="font-semibold text-foreground text-sm">Place de marché</p>
            <p className="text-xs text-muted-foreground mt-0.5">Parcourez les véhicules diffusés aux concessionnaires.</p>
          </div>
        </div>
        <Button size="sm" className="gap-1.5 bg-accent text-accent-foreground hover:bg-accent/90 border-transparent flex-shrink-0"
          onClick={() => window.location.assign('/dealer/dashboard?section=marketplace')}>
          Voir les annonces
        </Button>
      </div>

      {/* Promo toggle */}
      {promoActive ? (
        <div className="flex items-center justify-between gap-4 rounded-xl bg-green-50 border border-green-200 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-green-100 flex items-center justify-center flex-shrink-0">
              <Zap className="w-5 h-5 text-green-600" />
            </div>
            <div>
              <p className="font-semibold text-green-800 text-sm">Promo en cours — prolongation gratuite</p>
              <p className="text-xs text-green-600 mt-0.5">Les vendeurs prolongent leurs annonces sans frais.</p>
            </div>
          </div>
          <Button variant="outline" size="sm" className="gap-1.5 border-green-300 text-green-700 hover:bg-green-100 flex-shrink-0"
            onClick={() => endPromo.mutate(undefined, { onSuccess: () => { toast({ title: 'Promo terminée' }); refetch(); }, onError: () => toast({ title: 'Erreur', variant: 'destructive' }) })}
            disabled={isBusy}>
            {endPromo.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <><ZapOff className="w-3.5 h-3.5" />Terminer la promo</>}
          </Button>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-4 rounded-xl bg-muted/50 border px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-muted flex items-center justify-center flex-shrink-0">
              <Tag className="w-5 h-5 text-muted-foreground" />
            </div>
            <div>
              <p className="font-semibold text-sm">Aucune promo active</p>
              <p className="text-xs text-muted-foreground mt-0.5">Lancez une offre pour que tous les vendeurs prolongent gratuitement.</p>
            </div>
          </div>
          <Button size="sm" className="gap-1.5 bg-primary text-primary-foreground flex-shrink-0"
            onClick={() => startPromo.mutate(undefined, { onSuccess: () => { toast({ title: '🎉 Promo activée' }); refetch(); }, onError: () => toast({ title: 'Erreur', variant: 'destructive' }) })}
            disabled={isBusy}>
            {startPromo.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <><Zap className="w-3.5 h-3.5" />Lancer une promo gratuite</>}
          </Button>
        </div>
      )}

      {/* Fee cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {DURATIONS.map(days => {
          const { price, standard } = feeMap[days];
          const isPromo = standard != null;
          return (
            <div key={days} className={`border rounded-xl p-4 space-y-3 transition-colors ${isPromo ? 'bg-green-50/60 border-green-200' : 'bg-muted/40 border-border'}`}>
              <div className="flex items-center justify-between">
                <span className="font-semibold text-sm">{days} jours</span>
                {isPromo && <span className="flex items-center gap-1 text-xs text-green-600 font-medium"><TrendingDown className="w-3 h-3" />Promo</span>}
              </div>
              {isPromo ? (
                <div>
                  <span className="text-lg font-bold text-green-700">Gratuit</span>
                  <span className="ml-2 line-through text-muted-foreground text-xs">{formatXof(standard!)}</span>
                </div>
              ) : (
                <div className="space-y-1">
                  <label className="text-xs text-muted-foreground">Frais (FCFA)</label>
                  <Input type="number" min="0" step="100" value={price}
                    onChange={e => setEdits(prev => ({ ...prev, [days]: parseInt(e.target.value) || 0 }))}
                    className="h-8 text-sm" />
                </div>
              )}
            </div>
          );
        })}
      </div>

      {!promoActive && (
        <div className="flex items-center justify-between pt-2 border-t">
          {Object.keys(edits).length > 0
            ? <p className="text-sm text-muted-foreground">Modifications non enregistrées</p>
            : <span />}
          <div className="flex gap-2">
            {Object.keys(edits).length > 0 && (
              <Button variant="ghost" size="sm" className="gap-1.5" onClick={() => setEdits({})} disabled={isBusy}>
                <RotateCcw className="w-3.5 h-3.5" />Annuler
              </Button>
            )}
            <Button size="sm" onClick={handleSave} disabled={isBusy}
              className="bg-accent text-accent-foreground hover:bg-accent/90 border-transparent">
              {updateFees.isPending ? <><Loader2 className="w-4 h-4 mr-1.5 animate-spin" />Enregistrement…</> : 'Enregistrer les tarifs'}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Opening hours editor ──────────────────────────────────────────────────────

const DAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

type DayHours = { day: string; open: boolean; from: string; to: string };

const TIME_SLOTS: string[] = [];
for (let h = 6; h <= 22; h++) {
  TIME_SLOTS.push(`${String(h).padStart(2, '0')}:00`);
  if (h < 22) TIME_SLOTS.push(`${String(h).padStart(2, '0')}:30`);
}

function parseHours(raw: string | null | undefined): DayHours[] {
  try { if (raw) return JSON.parse(raw); } catch {}
  return DAYS.map(day => ({ day, open: day !== 'Dim', from: '08:00', to: '18:00' }));
}

function OpeningHoursEditor({ value, onSave }: { value?: string | null; onSave: (v: string) => Promise<void> }) {
  const [rows, setRows] = useState<DayHours[]>(() => parseHours(value));
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();

  const toggle = (i: number) =>
    setRows(r => r.map((d, idx) => idx === i ? { ...d, open: !d.open } : d));

  const setTime = (i: number, field: 'from' | 'to', val: string) =>
    setRows(r => r.map((d, idx) => idx === i ? { ...d, [field]: val } : d));

  const handleSave = async () => {
    const invalidRow = rows.find(row => row.open && row.from && row.to && row.from >= row.to);
    if (invalidRow) {
      toast({ title: 'Horaires invalides', description: `L'heure de fermeture doit être après l'heure d'ouverture (${invalidRow.day}).`, variant: 'destructive' });
      return;
    }
    setSaving(true);
    await onSave(JSON.stringify(rows));
    setSaving(false);
    toast({ title: 'Horaires enregistrés ✓' });
  };

  const closeWeekend = () =>
    setRows(r => r.map((d, i) => (i === 5 || i === 6) ? { ...d, open: false } : d));

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-end">
        <button
          type="button"
          onClick={closeWeekend}
          className="text-xs px-2.5 py-1 rounded-lg border border-border hover:bg-muted transition-colors text-muted-foreground"
        >
          Fermé le week-end
        </button>
      </div>
      <div className="bg-card border border-border rounded-xl overflow-hidden divide-y divide-border">
        {rows.map((row, i) => (
          <div key={row.day} className="flex items-center gap-3 px-4 py-2.5">
            {/* Day label */}
            <span className="w-8 text-sm font-semibold text-foreground flex-shrink-0">{row.day}</span>

            {/* Toggle */}
            <button
              onClick={() => toggle(i)}
              className={`flex-shrink-0 w-12 h-6 rounded-full transition-colors focus:outline-none relative ${row.open ? 'bg-accent' : 'bg-muted-foreground/30'}`}
            >
              <span className={`absolute top-0.5 w-5 h-5 bg-white rounded-full shadow transition-all ${row.open ? 'left-6' : 'left-0.5'}`} />
            </button>

            {row.open ? (
              <div className="flex items-center gap-2 flex-1">
                <select
                  value={row.from}
                  onChange={e => setTime(i, 'from', e.target.value)}
                  className="flex-1 text-sm border border-border rounded-lg px-2 py-1 bg-background focus:outline-none focus:ring-1 focus:ring-accent"
                >
                  {TIME_SLOTS.map(t => <option key={t} value={t}>{t}</option>)}
                </select>
                <span className="text-muted-foreground text-xs flex-shrink-0">→</span>
                <select
                  value={row.to}
                  onChange={e => setTime(i, 'to', e.target.value)}
                  className="flex-1 text-sm border border-border rounded-lg px-2 py-1 bg-background focus:outline-none focus:ring-1 focus:ring-accent"
                >
                  {TIME_SLOTS.map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
            ) : (
              <span className="text-sm text-muted-foreground italic">Fermé</span>
            )}
          </div>
        ))}
      </div>
      <button
        onClick={handleSave}
        disabled={saving}
        className="flex items-center gap-2 px-4 py-2 bg-accent text-accent-foreground rounded-lg text-sm font-medium hover:bg-accent/90 transition-colors disabled:opacity-50 focus:outline-none"
      >
        {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
        Enregistrer les horaires
      </button>
    </div>
  );
}

// ── Display options editor ────────────────────────────────────────────────────

type DisplayOptions = {
  showDescription: boolean;
  showDescOnHome: boolean;
  showPhone: boolean;
  showEmail: boolean;
  showAddress: boolean;
  showOpeningHours: boolean;
  showLicense: boolean;
  showCallback: boolean;
  showLiveChat: boolean;
  liveChatMode: 'always' | 'opening' | 'custom';
  liveChatFrom: string;
  liveChatTo: string;
};

type DisplayToggleKey = { [K in keyof DisplayOptions]: DisplayOptions[K] extends boolean ? K : never }[keyof DisplayOptions];

const DISPLAY_DEFAULTS: DisplayOptions = {
  showDescription: true,
  showDescOnHome: false,
  showPhone: true,
  showEmail: true,
  showAddress: true,
  showOpeningHours: true,
  showLicense: false,
  showCallback: true,
  showLiveChat: true,
  liveChatMode: 'always',
  liveChatFrom: '08:00',
  liveChatTo: '18:00',
};

const DISPLAY_LABELS: { key: DisplayToggleKey; label: string; desc: string }[] = [
  { key: 'showDescription',  label: 'À propos',                  desc: 'Description de la concession' },
  { key: 'showDescOnHome',   label: 'Description sur l\'accueil', desc: 'Aperçu de la description dans l\'onglet Annonces' },
  { key: 'showPhone',        label: 'Téléphone',                  desc: 'Numéro de téléphone cliquable' },
  { key: 'showEmail',        label: 'Email',                      desc: 'Adresse email cliquable' },
  { key: 'showAddress',      label: 'Adresse',                    desc: 'Ville et adresse physique' },
  { key: 'showOpeningHours', label: "Horaires d'ouverture",       desc: 'Grille des jours et heures' },
  { key: 'showLicense',      label: 'Numéro de licence',          desc: 'Numéro de licence professionnelle' },
  { key: 'showCallback',     label: 'Être rappelé',               desc: 'Bouton de demande de rappel sur la vitrine' },
  { key: 'showLiveChat',     label: 'Chat en direct',             desc: 'Widget de discussion flottant sur la vitrine' },
];

function parseDisplayOptions(raw: string | null | undefined): DisplayOptions {
  try { if (raw) return { ...DISPLAY_DEFAULTS, ...JSON.parse(raw) }; } catch {}
  return { ...DISPLAY_DEFAULTS };
}

function DisplayOptionsEditor({ value, onSave }: { value?: string | null; onSave: (v: string) => void | Promise<void> }) {
  const [opts, setOpts] = useState<DisplayOptions>(() => parseDisplayOptions(value));
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();

  const toggle = (key: DisplayToggleKey) =>
    setOpts(o => ({ ...o, [key]: !o[key] }));

  const handleSave = async () => {
    setSaving(true);
    await onSave(JSON.stringify(opts));
    setSaving(false);
    toast({ title: 'Affichage mis à jour ✓' });
  };

  return (
    <div className="space-y-3">
      <div className="bg-card border border-border rounded-xl divide-y divide-border overflow-hidden">
        {DISPLAY_LABELS.map(({ key, label, desc }) => (
          <div key={key}>
            <div className="flex items-center justify-between gap-4 px-4 py-3">
              <div>
                <p className="text-sm font-medium text-foreground">{label}</p>
                <p className="text-xs text-muted-foreground">{desc}</p>
              </div>
              <button
                onClick={() => toggle(key)}
                className={`flex-shrink-0 w-11 h-6 rounded-full transition-colors focus:outline-none relative ${opts[key] ? 'bg-accent' : 'bg-muted-foreground/30'}`}
              >
                <span className={`absolute top-0.5 w-5 h-5 bg-white rounded-full shadow transition-all ${opts[key] ? 'left-5' : 'left-0.5'}`} />
              </button>
            </div>
            {key === 'showLiveChat' && opts.showLiveChat && (
              <div className="px-4 pb-4 pt-1 space-y-2 bg-muted/30">
                <p className="text-xs font-medium text-muted-foreground">Disponibilité du chat</p>
                {([
                  { v: 'always',  lbl: 'Toujours disponible' },
                  { v: 'opening', lbl: "Selon mes horaires d'ouverture" },
                  { v: 'custom',  lbl: 'Horaires personnalisés' },
                ] as const).map(({ v, lbl }) => (
                  <label key={v} className="flex items-center gap-2 text-sm cursor-pointer">
                    <input
                      type="radio"
                      name="liveChatMode"
                      checked={(opts.liveChatMode || 'always') === v}
                      onChange={() => setOpts(o => ({ ...o, liveChatMode: v }))}
                      className="accent-[var(--accent)] w-3.5 h-3.5"
                    />
                    {lbl}
                  </label>
                ))}
                {opts.liveChatMode === 'custom' && (
                  <div className="flex items-center gap-2 pl-6 pt-1">
                    <span className="text-xs text-muted-foreground">De</span>
                    <input
                      type="time"
                      value={opts.liveChatFrom || '08:00'}
                      onChange={e => setOpts(o => ({ ...o, liveChatFrom: e.target.value }))}
                      className="border border-border rounded-lg px-2 py-1 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-accent/50"
                    />
                    <span className="text-xs text-muted-foreground">à</span>
                    <input
                      type="time"
                      value={opts.liveChatTo || '18:00'}
                      onChange={e => setOpts(o => ({ ...o, liveChatTo: e.target.value }))}
                      className="border border-border rounded-lg px-2 py-1 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-accent/50"
                    />
                  </div>
                )}
                {opts.liveChatMode === 'opening' && (
                  <p className="text-[11px] text-muted-foreground pl-6">Le chat suivra la grille des jours et heures définie dans vos informations.</p>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
      <button
        onClick={handleSave}
        disabled={saving}
        className="flex items-center gap-2 px-4 py-2 bg-accent text-accent-foreground rounded-lg text-sm font-medium hover:bg-accent/90 transition-colors disabled:opacity-50 focus:outline-none"
      >
        {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
        Enregistrer l'affichage
      </button>
    </div>
  );
}

// ── Admin Reviews Manager ─────────────────────────────────────────────────────

function AdminReviewsManager({ dealerId }: { dealerId: number }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<{ id: number; rating: number; comment: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<number | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['adminDealerReviews', dealerId],
    queryFn: () => customFetch<any>(`/api/dealers/${dealerId}/reviews`),
    enabled: !!dealerId,
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['adminDealerReviews', dealerId] });
    qc.invalidateQueries({ queryKey: ['dealerReviews', dealerId] });
    qc.invalidateQueries({ queryKey: ['/api/dealers/my'] });
    qc.invalidateQueries({ queryKey: [`/api/dealers/${dealerId}`] });
  };

  const patch = useMutation({
    mutationFn: ({ id, rating, comment }: { id: number; rating: number; comment: string }) =>
      customFetch(`/api/dealers/${dealerId}/reviews/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ rating, comment: comment || null }),
      }),
    onSuccess: () => { invalidate(); setEditing(null); },
  });

  const remove = useMutation({
    mutationFn: (id: number) =>
      customFetch(`/api/dealers/${dealerId}/reviews/${id}`, { method: 'DELETE' }),
    onSuccess: () => { invalidate(); setConfirmDelete(null); },
  });

  const reviews: any[] = (data as any)?.items ?? [];

  return (
    <section className="bg-card border border-border rounded-2xl overflow-hidden">
      <div className="px-6 py-4 border-b flex items-center gap-3">
        <Star className="w-5 h-5 text-amber-400" />
        <div>
          <h3 className="font-semibold text-foreground">Gestion des avis</h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Modifier ou supprimer les avis laissés sur cette concession.
            {data?.avgRating != null && (
              <span className="ml-2 font-medium text-foreground">
                Moyenne : {Number(data.avgRating).toFixed(1)}/5 ({data.reviewCount} avis)
              </span>
            )}
          </p>
        </div>
      </div>

      <div className="divide-y divide-border">
        {isLoading && (
          <div className="p-6 space-y-3">
            {[1,2,3].map(i => <div key={i} className="h-16 bg-muted animate-pulse rounded-xl" />)}
          </div>
        )}

        {!isLoading && reviews.length === 0 && (
          <div className="p-8 text-center text-muted-foreground text-sm">
            Aucun avis pour cette concession.
          </div>
        )}

        {reviews.map(r => (
          <div key={r.id} className="px-6 py-4">
            {editing?.id === r.id ? (
              /* ── Edit form ── */
              <div className="space-y-3">
                <div className="flex items-center gap-1">
                  {[1,2,3,4,5].map(i => (
                    <button key={i} onClick={() => setEditing(e => e ? { ...e, rating: i } : e)} className="focus:outline-none">
                      <Star className={`w-6 h-6 transition-colors ${i <= editing!.rating ? 'text-amber-400 fill-amber-400' : 'text-muted-foreground/30'}`} />
                    </button>
                  ))}
                  <span className="ml-2 text-sm text-muted-foreground">{editing!.rating}/5</span>
                </div>
                <textarea {...proseProps}
                  value={editing!.comment}
                  onChange={e => setEditing(ev => ev ? { ...ev, comment: e.target.value } : ev)}
                  onBlur={e => { const v = capSentences(e.target.value); if (v !== e.target.value) setEditing(ev => ev ? { ...ev, comment: v } : ev); }}
                  rows={3}
                  className="w-full text-sm border border-border rounded-xl px-3 py-2 bg-background resize-none focus:outline-none focus:ring-1 focus:ring-accent"
                />
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => patch.mutate({ id: r.id, rating: editing!.rating, comment: editing!.comment })}
                    disabled={patch.isPending}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-accent text-accent-foreground rounded-lg text-sm font-medium hover:bg-accent/90 disabled:opacity-50 transition-colors focus:outline-none"
                  >
                    {patch.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                    Enregistrer
                  </button>
                  <button onClick={() => setEditing(null)} className="px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground focus:outline-none">
                    Annuler
                  </button>
                </div>
              </div>
            ) : confirmDelete === r.id ? (
              /* ── Delete confirm ── */
              <div className="flex items-center gap-3">
                <p className="text-sm text-destructive font-medium flex-1">Supprimer cet avis définitivement ?</p>
                <button
                  onClick={() => remove.mutate(r.id)}
                  disabled={remove.isPending}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-destructive text-destructive-foreground rounded-lg text-sm font-medium hover:bg-destructive/90 disabled:opacity-50 transition-colors focus:outline-none"
                >
                  {remove.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <X className="w-3.5 h-3.5" />}
                  Supprimer
                </button>
                <button onClick={() => setConfirmDelete(null)} className="px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground focus:outline-none">
                  Annuler
                </button>
              </div>
            ) : (
              /* ── Read row ── */
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center text-primary-foreground text-xs font-bold flex-shrink-0">
                  {(r.userName ?? 'U').charAt(0).toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-medium">{r.userName ?? 'Utilisateur'}</span>
                    <div className="flex items-center gap-0.5">
                      {[1,2,3,4,5].map(i => (
                        <Star key={i} className={`w-3 h-3 ${i <= r.rating ? 'text-amber-400 fill-amber-400' : 'text-muted-foreground/25'}`} />
                      ))}
                    </div>
                    <span className="text-xs text-muted-foreground ml-auto">
                      {new Date(r.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })}
                    </span>
                  </div>
                  {r.comment && <p className="text-sm text-muted-foreground mt-0.5 line-clamp-2">{r.comment}</p>}
                </div>
                <div className="flex items-center gap-1 flex-shrink-0">
                  <button
                    onClick={() => setEditing({ id: r.id, rating: r.rating, comment: r.comment ?? '' })}
                    title="Modifier"
                    className="p-1.5 rounded-lg hover:bg-muted transition-colors text-muted-foreground hover:text-foreground focus:outline-none"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => setConfirmDelete(r.id)}
                    title="Supprimer"
                    className="p-1.5 rounded-lg hover:bg-destructive/10 transition-colors text-muted-foreground hover:text-destructive focus:outline-none"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

// ── CTA Button Editor ─────────────────────────────────────────────────────────

const CTA_SHAPES = [
  { id: 'rounded',      label: 'Arrondi',   kind: 'solid',  radius: '8px'    },
  { id: 'pill',         label: 'Pilule',    kind: 'solid',  radius: '999px'  },
  { id: 'square',       label: 'Carré',     kind: 'solid',  radius: '0px'    },
  { id: 'text-arrow',   label: 'Texte →',   kind: 'ghost',  radius: '0px'    },
  { id: 'arrow-modern', label: 'Moderne ↗', kind: 'modern', radius: '999px'  },
] as const;

function CtaEditor({
  dealerId, ctaEnabled: initEnabled, ctaText: initText, ctaUrl: initUrl,
  ctaColor: initColor, ctaShape: initShape, ctaSlideIndex: initSlideIndex,
  initSize, initHover, initTextColor, displayOptions,
  coverPhotosCount, activePhotoIdx,
}: {
  dealerId: number; ctaEnabled: boolean; ctaText: string; ctaUrl: string;
  ctaColor: string; ctaShape: string; ctaSlideIndex: number; coverPhotosCount: number;
  activePhotoIdx: number; initSize: string; initHover: string; initTextColor: string; displayOptions?: string | null;
}) {
  const [enabled, setEnabled] = useState(initEnabled);
  const [text, setText] = useState(initText);
  const [url, setUrl] = useState(initUrl);
  const [color, setColor] = useState(initColor || '#f59e0b');
  const [textColor, setTextColor] = useState(initTextColor || '#ffffff');
  const [shape, setShape] = useState(initShape || 'rounded');
  const [size, setSize] = useState(initSize || 'md');
  const [hoverEffect, setHoverEffect] = useState(initHover || 'lighten');
  const [slideIndex, setSlideIndex] = useState(initSlideIndex);
  const [saving, setSaving] = useState(false);
  const [linkMode, setLinkMode] = useState<'page' | 'external'>(() =>
    /^https?:\/\//.test(initUrl) ? 'external' : 'page'
  );
  const update = useUpdateDealer();
  const { toast } = useToast();
  const qc = useQueryClient();
  const { data: customPages } = useQuery<any[]>({
    queryKey: ['myDealerPages'],
    queryFn: () => customFetch('/api/dealers/my/pages'),
  });

  const handleSave = async () => {
    setSaving(true);
    try {
      await update.mutateAsync({
        dealerId,
        data: { ctaEnabled: enabled, ctaText: text || null, ctaUrl: url || null, ctaColor: color, ctaShape: shape, ctaSlideIndex: slideIndex } as any,
      });
      // Save ctaSize + ctaHover + ctaTextColor into displayOptions (no DB column needed)
      const prevDisp = latestDispOptsRaw(displayOptions);
      const newCtaDisp = JSON.stringify({ ...prevDisp, ctaSize: size, ctaHover: hoverEffect, ctaTextColor: textColor });
      postDisplayOptions(dealerId, newCtaDisp);
      const _uq1 = (old: any) => old ? { ...old, displayOptions: newCtaDisp } : old; qc.setQueryData(['/api/dealers/my'], _uq1); qc.setQueryData([`/api/dealers/${dealerId}`], _uq1);
      await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: newCtaDisp }) }));
      toast({ title: 'Bouton mis à jour ✓' });
    } catch {
      toast({ title: 'Erreur lors de la sauvegarde', variant: 'destructive' });
    }
    setSaving(false);
  };

  const previewRadius = CTA_SHAPES.find(s => s.id === shape)?.radius ?? '8px';

  return (
    <div className="space-y-4">
      {/* Enabled toggle */}
      {/* Toggle is "on" only when enabled AND the CTA is assigned to the currently viewed photo */}
      {(() => {
        const onForThisSlide = enabled && slideIndex === activePhotoIdx;
        const toggle = () => {
          if (onForThisSlide) {
            setEnabled(false);
          } else {
            setEnabled(true);
            setSlideIndex(activePhotoIdx);
          }
        };
        return (
          <label className="flex items-center gap-3 cursor-pointer select-none w-fit">
            <button
              type="button"
              onClick={toggle}
              role="switch"
              aria-checked={onForThisSlide}
              className={`relative inline-flex h-6 w-11 flex-shrink-0 items-center rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none ${
                onForThisSlide ? 'bg-accent' : 'bg-muted-foreground/25'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow ring-0 transition-transform duration-200 ease-in-out ${
                  onForThisSlide ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
            <span className="text-sm font-medium">{onForThisSlide ? 'Bouton activé' : 'Bouton désactivé'}</span>
          </label>
        );
      })()}

      {enabled && (
        <div className="space-y-4">
          {/* Text + URL */}
          <div className="space-y-3">
            <div>
              <p className="text-xs text-muted-foreground font-medium mb-1.5">Texte du bouton</p>
              <Input {...proseProps}
                value={text}
                onChange={e => setText(e.target.value)}
                placeholder="Ex : Voir nos offres en cours"
                className="max-w-sm"
              />
            </div>
            <div>
              <p className="text-xs text-muted-foreground font-medium mb-1.5">Destination</p>
              {/* Mode toggle */}
              <div className="inline-flex rounded-lg border border-border bg-muted p-0.5 gap-0.5 mb-2">
                {(['page', 'external'] as const).map(mode => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => {
                      setLinkMode(mode);
                      setUrl(''); // reset url when switching modes
                    }}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors focus:outline-none ${
                      linkMode === mode ? 'bg-card shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {mode === 'page' ? 'Page interne' : 'Lien personnalisé'}
                  </button>
                ))}
              </div>

              {linkMode === 'page' ? (
                <select
                  value={url}
                  onChange={e => setUrl(e.target.value)}
                  className="w-full max-w-sm text-sm rounded-lg border border-border bg-background px-3 py-2 focus:outline-none focus:ring-2 focus:ring-ring block"
                >
                  <option value="">— Choisir une page —</option>
                  <option value={`/dealers/${dealerId}`}>Vitrine principale</option>
                  <option value={`/dealers/${dealerId}?tab=annonces`}>Annonces</option>
                  <option value={`/dealers/${dealerId}?tab=apropos`}>À propos</option>
                  <option value={`/dealers/${dealerId}?tab=contact`}>Contact</option>
                  <option value={`/dealers/${dealerId}?tab=avis`}>Avis</option>
                  {customPages && customPages.length > 0 && (
                    <optgroup label="Pages personnalisées">
                      {customPages.map((p: any) => (
                        <option key={p.id} value={`/dealers/${dealerId}?tab=${p.slug}`}>{p.title}</option>
                      ))}
                    </optgroup>
                  )}
                </select>
              ) : (
                <div className="max-w-sm">
                  <Input {...plainProps}
                    value={url}
                    onChange={e => setUrl(e.target.value)}
                    placeholder="https://example.com ou /listings?make=Toyota"
                    className="w-full"
                  />
                  <p className="text-[11px] text-muted-foreground mt-1">URL complète ou chemin interne. Les liens externes s'ouvrent dans un nouvel onglet.</p>
                </div>
              )}
            </div>
            {coverPhotosCount > 1 && (
              <div>
                <p className="text-xs text-muted-foreground font-medium mb-1.5">Afficher sur la photo</p>
                <select
                  value={slideIndex}
                  onChange={e => setSlideIndex(Number(e.target.value))}
                  className="w-full max-w-sm text-sm rounded-lg border border-border bg-background px-3 py-2 focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  {Array.from({ length: coverPhotosCount }, (_, i) => (
                    <option key={i} value={i}>Photo {i + 1}</option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Color + Shape row */}
          <div className="flex flex-wrap items-end gap-6">
            <div>
              <p className="text-xs text-muted-foreground font-medium mb-1.5">Couleur du fond</p>
              <div className="flex items-center gap-2">
                <label className="relative cursor-pointer">
                  <span
                    className="block w-10 h-10 rounded-xl border-2 border-border shadow-sm"
                    style={{ backgroundColor: color }}
                  />
                  <input
                    type="color"
                    value={color}
                    onChange={e => setColor(e.target.value)}
                    className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                  />
                </label>
                <span className="text-sm font-mono text-muted-foreground">{color}</span>
              </div>
            </div>
            <div>
              <p className="text-xs text-muted-foreground font-medium mb-1.5">Couleur du texte</p>
              <div className="flex items-center gap-2">
                <label className="relative cursor-pointer">
                  <span
                    className="block w-10 h-10 rounded-xl border-2 border-border shadow-sm"
                    style={{ backgroundColor: textColor }}
                  />
                  <input
                    type="color"
                    value={textColor}
                    onChange={e => setTextColor(e.target.value)}
                    className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                  />
                </label>
                <span className="text-sm font-mono text-muted-foreground">{textColor}</span>
              </div>
            </div>
            <div>
              <p className="text-xs text-muted-foreground font-medium mb-1.5">Forme</p>
              <div className="flex flex-wrap gap-2">
                {CTA_SHAPES.map(s => {
                  const active = shape === s.id;
                  if (s.kind === 'ghost') return (
                    <button key={s.id} type="button" onClick={() => setShape(s.id)}
                      className={`px-3 py-1.5 text-xs font-medium border-b-2 transition-colors focus:outline-none ${active ? 'border-accent text-accent' : 'border-transparent text-muted-foreground hover:text-foreground'}`}>
                      Texte <span className="ml-0.5">→</span>
                    </button>
                  );
                  if (s.kind === 'modern') return (
                    <button key={s.id} type="button" onClick={() => setShape(s.id)}
                      className={`px-3 py-1.5 text-xs font-medium border-2 rounded-full flex items-center gap-1 transition-colors focus:outline-none ${active ? 'border-accent text-accent' : 'border-border text-muted-foreground hover:border-accent/50'}`}>
                      Moderne <span className="w-3 h-3 rounded-full border border-current inline-flex items-center justify-center" style={{ fontSize: '8px' }}>↗</span>
                    </button>
                  );
                  return (
                    <button key={s.id} type="button" onClick={() => setShape(s.id)}
                      className={`px-3 py-1.5 text-xs font-medium border transition-colors focus:outline-none ${active ? 'bg-foreground text-background border-foreground' : 'border-border text-muted-foreground hover:border-foreground/40'}`}
                      style={{ borderRadius: s.radius }}>
                      {s.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Size picker */}
          <div>
            <p className="text-xs text-muted-foreground font-medium mb-1.5">Taille</p>
            <div className="flex flex-wrap gap-2">
              {([
                { v: 'xs',  label: 'Micro'      },
                { v: 'sm',  label: 'Petit'      },
                { v: 'md',  label: 'Moyen'      },
                { v: 'lg',  label: 'Grand'      },
                { v: 'xl',  label: 'Très grand' },
                { v: '2xl', label: 'Géant'      },
              ] as const).map(({ v, label }) => (
                <button key={v} type="button" onClick={() => setSize(v)}
                  className={`px-3 py-1.5 text-xs font-medium border rounded-lg transition-colors focus:outline-none ${size === v ? 'bg-foreground text-background border-foreground' : 'border-border text-muted-foreground hover:border-foreground/40'}`}>
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Hover effect picker — each button demonstrates its own effect on hover */}
          <div>
            <p className="text-xs text-muted-foreground font-medium mb-1.5">Effet au survol</p>
            <div className="flex flex-wrap gap-2">
              {([
                { v: 'lighten', label: 'Éclaircir', desc: 'S\'estompe légèrement', selfHover: 'hover:opacity-75 transition-opacity duration-200' },
                { v: 'lift',    label: 'Élever',    desc: 'Monte avec une ombre',  selfHover: 'hover:-translate-y-1 hover:shadow-md transition-all duration-200' },
                { v: 'grow',    label: 'Grossir',   desc: 'S\'agrandit légèrement', selfHover: 'hover:scale-105 transition-transform duration-200' },
              ] as const).map(({ v, label, desc, selfHover }) => (
                <button key={v} type="button" onClick={() => setHoverEffect(v)}
                  className={`px-3 py-1.5 text-xs font-medium border rounded-lg focus:outline-none flex flex-col items-start ${selfHover} ${hoverEffect === v ? 'bg-foreground text-background border-foreground' : 'border-border text-muted-foreground'}`}>
                  <span>{label}</span>
                  <span className={`text-[10px] mt-0.5 ${hoverEffect === v ? 'opacity-60' : 'opacity-50'}`}>{desc}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Live preview */}
          {text && (() => {
            const shapeKind = CTA_SHAPES.find(s => s.id === shape)?.kind ?? 'solid';
            const szCls = size === 'sm' ? 'px-3 py-1.5 text-xs' : size === 'lg' ? 'px-6 py-3 text-base' : 'px-4 py-1.5 text-sm';
            return (
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">Aperçu :</span>
                {shapeKind === 'ghost' ? (
                  <span style={{ color }} className={`${szCls} font-semibold flex items-center gap-1.5`}>
                    {text} <span>→</span>
                  </span>
                ) : shapeKind === 'modern' ? (
                  <span style={{ color, borderColor: color, borderRadius: '9999px' }} className={`${szCls} font-semibold border-2 bg-transparent inline-flex items-center gap-1.5`}>
                    {text}
                    <span className="w-4 h-4 rounded-full border border-current inline-flex items-center justify-center text-[10px]">↗</span>
                  </span>
                ) : (
                  <span style={{ backgroundColor: color, borderRadius: previewRadius, color: textColor }} className={`${szCls} font-semibold inline-flex items-center gap-1`}>
                    {text}
                    <ChevronRight className="w-3.5 h-3.5" />
                  </span>
                )}
              </div>
            );
          })()}
        </div>
      )}

      <button
        onClick={handleSave}
        disabled={saving}
        className="flex items-center gap-2 px-4 py-2 bg-accent text-accent-foreground rounded-lg text-sm font-medium hover:bg-accent/90 transition-colors disabled:opacity-50 focus:outline-none"
      >
        {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
        Enregistrer
      </button>
    </div>
  );
}

// ── Hero Text Editor ──────────────────────────────────────────────────────────

const HERO_FONTS = [
  // System
  { label: 'Inter',               value: 'Inter',               google: false },
  { label: 'Georgia',             value: 'Georgia',             google: false },
  // Modern sans-serif
  { label: 'Poppins',             value: 'Poppins',             google: true  },
  { label: 'Montserrat',          value: 'Montserrat',          google: true  },
  { label: 'DM Sans',             value: 'DM Sans',             google: true  },
  { label: 'Plus Jakarta Sans',   value: 'Plus Jakarta Sans',   google: true  },
  { label: 'Space Grotesk',       value: 'Space Grotesk',       google: true  },
  { label: 'Nunito',              value: 'Nunito',              google: true  },
  { label: 'Raleway',             value: 'Raleway',             google: true  },
  { label: 'Josefin Sans',        value: 'Josefin Sans',        google: true  },
  // Display / bold
  { label: 'Bebas Neue',          value: 'Bebas Neue',          google: true  },
  { label: 'Oswald',              value: 'Oswald',              google: true  },
  { label: 'Anton',               value: 'Anton',               google: true  },
  { label: 'Syne',                value: 'Syne',                google: true  },
  { label: 'Barlow Condensed',    value: 'Barlow Condensed',    google: true  },
  // Serif
  { label: 'Playfair Display',    value: 'Playfair Display',    google: true  },
  { label: 'Cormorant Garamond',  value: 'Cormorant Garamond',  google: true  },
  { label: 'Lora',                value: 'Lora',                google: true  },
  { label: 'DM Serif Display',    value: 'DM Serif Display',    google: true  },
  // Script / decorative
  { label: 'Dancing Script',      value: 'Dancing Script',      google: true  },
  { label: 'Pacifico',            value: 'Pacifico',            google: true  },
  { label: 'Great Vibes',         value: 'Great Vibes',         google: true  },
];

const HERO_SIZES = [20, 28, 36, 48, 60, 72, 96];

function loadGoogleFont(family: string) {
  const id = `gfont-${family.replace(/\s/g, '-')}`;
  if (document.getElementById(id)) return;
  const link = document.createElement('link');
  link.id = id;
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family)}:ital,wght@0,400;0,700;1,400;1,700&display=swap`;
  document.head.appendChild(link);
}

interface HeroTextConfig {
  text: string;   font: string;  size: number;  color: string;  bold: boolean;  italic: boolean;  shadow: boolean;
  text2: string;  font2: string; size2: number; color2: string; bold2: boolean; italic2: boolean; shadow2: boolean;
  align: 'left' | 'center' | 'right';
}

const HERO_TEXT_DEFAULTS: HeroTextConfig = {
  text: '',  font: 'Inter',  size: 36, color: '#ffffff', bold: true,  italic: false, shadow: true,
  text2: '', font2: 'Inter', size2: 22, color2: '#ffffff', bold2: false, italic2: false, shadow2: true,
  align: 'left',
};

function HeroTextEditor({
  value, onSave,
}: {
  value?: string | null;
  onSave: (v: string) => Promise<void>;
}) {
  const parse = (v?: string | null): HeroTextConfig => {
    try { return normalizeHeroCfg(v ? JSON.parse(v) : {}); }
    catch { return { ...HERO_TEXT_DEFAULTS }; }
  };

  const [cfg, setCfg] = useState<HeroTextConfig>(() => parse(value));
  const [saving, setSaving] = useState(false);
  const [activeLine, setActiveLine] = useState<1 | 2>(1);
  const [fontOpen, setFontOpen] = useState(false);
  const fontPickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!fontOpen) return;
    const handler = (e: MouseEvent) => {
      if (fontPickerRef.current && !fontPickerRef.current.contains(e.target as Node)) setFontOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [fontOpen]);

  // Load fonts when they change
  useEffect(() => {
    const f = HERO_FONTS.find(f => f.value === cfg.font);
    if (f?.google) loadGoogleFont(f.value);
  }, [cfg.font]);
  useEffect(() => {
    const f = HERO_FONTS.find(f => f.value === cfg.font2);
    if (f?.google) loadGoogleFont(f.value);
  }, [cfg.font2]);

  const set = <K extends keyof HeroTextConfig>(k: K, v: HeroTextConfig[K]) =>
    setCfg(prev => ({ ...prev, [k]: v }));

  // Route a control change to the active line's field
  const al = activeLine === 1;
  const lFont   = al ? cfg.font   : cfg.font2;
  const lSize   = al ? cfg.size   : cfg.size2;
  const lColor  = al ? cfg.color  : cfg.color2;
  const lBold   = al ? cfg.bold   : cfg.bold2;
  const lItalic = al ? cfg.italic : cfg.italic2;
  const lShadow = al ? cfg.shadow : cfg.shadow2;
  const setL = (
    k1: keyof HeroTextConfig,
    k2: keyof HeroTextConfig,
    v: HeroTextConfig[keyof HeroTextConfig],
  ) => setCfg(prev => ({ ...prev, [al ? k1 : k2]: v }));

  const handleSave = async () => {
    setSaving(true);
    await onSave(JSON.stringify(cfg));
    setSaving(false);
  };

  const ALIGNS: { id: HeroTextConfig['align']; Icon: React.FC<{ className?: string }> }[] = [
    { id: 'left',   Icon: AlignLeft   },
    { id: 'center', Icon: AlignCenter },
    { id: 'right',  Icon: AlignRight  },
  ];

  const taBase = 'w-full text-sm rounded-lg border bg-background px-3 py-2 resize-none focus:outline-none focus:ring-2 focus:ring-ring transition-colors';

  return (
    <div className="space-y-5">
      {/* Text inputs — clicking sets the active line */}
      <div className="space-y-2">
        <div>
          <p className="text-xs text-muted-foreground font-medium mb-1">Ligne 1 <span className="font-normal opacity-60">(titre principal)</span></p>
          <textarea {...proseProps}
            value={cfg.text}
            onChange={e => set('text', e.target.value)}
            onFocus={() => setActiveLine(1)}
            placeholder="Ex : Votre concessionnaire de confiance"
            rows={2}
            className={`${taBase} ${activeLine === 1 ? 'border-foreground/60 ring-1 ring-foreground/20' : 'border-border'}`}
          />
        </div>
        <div>
          <p className="text-xs text-muted-foreground font-medium mb-1">Ligne 2 <span className="font-normal opacity-60">(sous-titre)</span></p>
          <textarea {...proseProps}
            value={cfg.text2}
            onChange={e => set('text2', e.target.value)}
            onFocus={() => setActiveLine(2)}
            placeholder="Ex : À Abidjan depuis 2010"
            rows={2}
            className={`${taBase} ${activeLine === 2 ? 'border-foreground/60 ring-1 ring-foreground/20' : 'border-border'}`}
          />
        </div>
      </div>

      {/* Line selector + controls */}
      <div className="space-y-4">
        {/* Active-line pill */}
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span>Style de</span>
          <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => setActiveLine(1)}
            className={`px-2 py-0.5 rounded font-semibold transition-colors ${activeLine === 1 ? 'bg-foreground text-background' : 'bg-muted text-muted-foreground hover:bg-muted/60'}`}>
            Ligne 1
          </button>
          <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => setActiveLine(2)}
            className={`px-2 py-0.5 rounded font-semibold transition-colors ${activeLine === 2 ? 'bg-foreground text-background' : 'bg-muted text-muted-foreground hover:bg-muted/60'}`}>
            Ligne 2
          </button>
        </div>

        {/* Font + size */}
        <div className="flex flex-wrap items-end gap-4">
          <div className="flex-1 min-w-[180px]">
            <p className="text-xs text-muted-foreground font-medium mb-1.5">Police</p>
            {/* Custom font picker — each option rendered in its own typeface */}
            <div ref={fontPickerRef} className="relative">
              <button
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={() => setFontOpen(v => !v)}
                className="w-full text-sm rounded-lg border border-border bg-background px-3 py-2 focus:outline-none focus:ring-2 focus:ring-ring flex items-center justify-between gap-2"
                style={{ fontFamily: lFont }}
              >
                <span>{lFont || 'Inter'}</span>
                <svg className="w-4 h-4 text-muted-foreground flex-shrink-0" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.085l3.71-3.855a.75.75 0 111.08 1.04l-4.25 4.42a.75.75 0 01-1.08 0L5.21 8.27a.75.75 0 01.02-1.06z" clipRule="evenodd"/></svg>
              </button>
              {fontOpen && (
                <div className="absolute z-50 left-0 top-full mt-1 w-full max-h-64 overflow-y-auto rounded-xl border border-border bg-background shadow-xl py-1">
                  {HERO_FONTS.map(f => {
                    if (f.google) loadGoogleFont(f.value);
                    return (
                      <button
                        key={f.value}
                        type="button"
                        onMouseDown={e => e.preventDefault()}
                        onClick={() => { setL('font', 'font2', f.value); setFontOpen(false); }}
                        className={`w-full text-left px-4 py-2 text-sm transition-colors hover:bg-muted/60 ${lFont === f.value ? 'bg-muted font-semibold' : ''}`}
                        style={{ fontFamily: f.value }}
                      >
                        {f.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
          <div>
            <p className="text-xs text-muted-foreground font-medium mb-1.5">Taille</p>
            <div className="flex gap-1 flex-wrap">
              {HERO_SIZES.map(s => (
                <button
                  type="button"
                  key={s}
                  onMouseDown={e => e.preventDefault()}
                  onClick={() => setL('size', 'size2', s)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors focus:outline-none ${
                    lSize === s
                      ? 'bg-foreground text-background border-foreground'
                      : 'border-border text-muted-foreground hover:border-foreground/40'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Color + align + style */}
        <div className="flex flex-wrap items-end gap-6">
          <div>
            <p className="text-xs text-muted-foreground font-medium mb-1.5">Couleur du texte</p>
            <div className="flex items-center gap-2">
              <label className="relative cursor-pointer">
                <span className="block w-10 h-10 rounded-xl border-2 border-border shadow-sm" style={{ backgroundColor: lColor }} />
                <input type="color" value={lColor} onChange={e => setL('color', 'color2', e.target.value)} className="absolute inset-0 opacity-0 cursor-pointer w-full h-full" />
              </label>
              <span className="text-sm font-mono text-muted-foreground">{lColor}</span>
            </div>
          </div>
          <div>
            <p className="text-xs text-muted-foreground font-medium mb-1.5">Alignement <span className="font-normal opacity-60">(les deux lignes)</span></p>
            <div className="flex gap-1">
              {ALIGNS.map(({ id, Icon }) => (
                <button
                  type="button"
                  key={id}
                  onMouseDown={e => e.preventDefault()}
                  onClick={() => set('align', id)}
                  className={`w-9 h-9 rounded-lg flex items-center justify-center border transition-colors focus:outline-none ${
                    cfg.align === id
                      ? 'bg-foreground text-background border-foreground'
                      : 'border-border text-muted-foreground hover:border-foreground/40'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="text-xs text-muted-foreground font-medium mb-1.5">Style</p>
            <div className="flex gap-1">
              <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => setL('bold', 'bold2', !lBold)} title="Gras"
                className={`w-9 h-9 rounded-lg flex items-center justify-center border text-sm transition-colors focus:outline-none ${lBold ? 'bg-foreground text-background border-foreground font-bold' : 'border-border text-muted-foreground hover:border-foreground/40 font-normal'}`}>
                B
              </button>
              <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => setL('italic', 'italic2', !lItalic)} title="Italique"
                className={`w-9 h-9 rounded-lg flex items-center justify-center border text-sm transition-colors focus:outline-none ${lItalic ? 'bg-foreground text-background border-foreground italic' : 'border-border text-muted-foreground hover:border-foreground/40 not-italic'}`}>
                I
              </button>
              <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => setL('shadow', 'shadow2', !lShadow)} title="Ombre portée"
                className={`w-9 h-9 rounded-lg flex items-center justify-center border text-sm transition-colors focus:outline-none ${lShadow ? 'bg-foreground text-background border-foreground' : 'border-border text-muted-foreground hover:border-foreground/40'}`}>
                <span style={{ textShadow: lShadow ? '2px 2px 4px rgba(0,0,0,0.6)' : 'none' }}>S</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Live preview */}
      <div className="relative rounded-xl overflow-hidden h-28 bg-slate-800 flex items-center justify-center">
        <div className="absolute inset-0 bg-black/30" />
        <div className="relative z-10 w-full px-4" style={{ textAlign: cfg.align ?? 'left' }}>
          {(cfg.text || cfg.text2)
            ? <>
                {cfg.text && (
                  <span style={{
                    fontFamily: cfg.font, fontSize: Math.min(cfg.size, 36), color: cfg.color,
                    fontWeight: cfg.bold ? 700 : 400, fontStyle: cfg.italic ? 'italic' : 'normal',
                    textShadow: cfg.shadow ? '0 1px 4px rgba(0,0,0,.7)' : 'none',
                    lineHeight: 1.2, display: 'block',
                  }}>{cfg.text}</span>
                )}
                {cfg.text2 && (
                  <span style={{
                    fontFamily: cfg.font2, fontSize: Math.min(cfg.size2, 22), color: cfg.color2,
                    fontWeight: cfg.bold2 ? 700 : 400, fontStyle: cfg.italic2 ? 'italic' : 'normal',
                    textShadow: cfg.shadow2 ? '0 1px 3px rgba(0,0,0,.7)' : 'none',
                    lineHeight: 1.3, display: 'block', marginTop: '0.3em',
                  }}>{cfg.text2}</span>
                )}
              </>
            : <span className="text-white/30 text-sm italic">Aperçu — saisissez un texte ci-dessus</span>
          }
        </div>
      </div>

      <button onClick={handleSave} disabled={saving}
        className="flex items-center gap-2 px-4 py-2 bg-accent text-accent-foreground rounded-lg text-sm font-medium hover:bg-accent/90 transition-colors disabled:opacity-50 focus:outline-none">
        {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
        Enregistrer le texte
      </button>
    </div>
  );
}

// ── Color Theme Picker ────────────────────────────────────────────────────────

const BUTTON_COLOR_PRESETS = [
  '#2563EB', '#E53E3E', '#16A34A', '#D97706', '#7C3AED',
  '#DB2777', '#0EA5E9', '#0F172A', '#065F46', '#92400E',
];
const BUTTON_SHAPES = [
  { value: 'rounded',      label: 'Arrondi',  kind: 'solid',  radius: '0.625rem' },
  { value: 'pill',         label: 'Pilule',   kind: 'solid',  radius: '9999px'   },
  { value: 'square',       label: 'Carré',    kind: 'solid',  radius: '0'        },
  { value: 'text-arrow',   label: 'Texte →',  kind: 'ghost',  radius: '0'        },
  { value: 'arrow-modern', label: '↗ Moderne',kind: 'modern', radius: '9999px'   },
] as const;

function IconStyleSection({ dealerId, displayOptions, primaryColor }: {
  dealerId: number;
  displayOptions?: string | null;
  primaryColor?: string | null;
}) {
  const qc = useQueryClient();
  const { toast } = useToast();

  const parsed = React.useMemo(() => {
    try { return displayOptions ? JSON.parse(displayOptions) : {}; } catch { return {}; }
  }, [displayOptions]);

  const iconBgColor: string = parsed.iconBgColor ?? '';
  const iconFgColor: string = parsed.iconFgColor ?? '';
  const iconSizeH2:  string = parsed.iconSizeH2  ?? 'md';
  const iconSizeH3:  string = parsed.iconSizeH3  ?? 'md';
  const pc = primaryColor || '#2563eb';

  const PAIRS = [
    { bg: '',        fg: '',        label: 'Défaut' },
    { bg: '#ffffff', fg: '#6b7280', label: 'Blanc' },
    { bg: '#f0f0ef', fg: '#222222', label: 'Gris foncé' },
    { bg: '#111827', fg: '#ffffff', label: 'Noir' },
    { bg: 'accent',  fg: '#ffffff', label: 'Accent' },
    { bg: '#eff6ff', fg: '#2563eb', label: 'Bleu' },
    { bg: '#f0fdf4', fg: '#16a34a', label: 'Vert' },
    { bg: '#fef3c7', fg: '#d97706', label: 'Ambre' },
    { bg: '#fdf4ff', fg: '#9333ea', label: 'Violet' },
    { bg: '#fff1f2', fg: '#e11d48', label: 'Rose' },
  ];

  // Local size state — deferred; committed only on save button click
  const [localH2Size, setLocalH2Size] = React.useState<string>(parsed.iconSizeH2 ?? 'md');
  const [localH3Size, setLocalH3Size] = React.useState<string>(parsed.iconSizeH3 ?? 'md');
  const [savingSize,  setSavingSize]  = React.useState(false);
  React.useEffect(() => {
    setLocalH2Size(parsed.iconSizeH2 ?? 'md');
    setLocalH3Size(parsed.iconSizeH3 ?? 'md');
  }, [parsed.iconSizeH2, parsed.iconSizeH3]);

  const save = async (patch: Partial<Record<string, string>>, showToast = false) => {
    try {
      const _lraw = ((qc.getQueryData(['/api/dealers/my']) as any)?.displayOptions ?? (qc.getQueryData([`/api/dealers/${dealerId}`]) as any)?.displayOptions ?? displayOptions) as string | null | undefined;
      const _latest = (() => { try { return _lraw ? JSON.parse(_lraw) : {}; } catch { return {}; } })();
      const newOpts = JSON.stringify({ ..._latest, ...patch });
      const _upd = (old: any) => old ? { ...old, displayOptions: newOpts } : old;
      qc.setQueryData(['/api/dealers/my'], _upd);
      qc.setQueryData([`/api/dealers/${dealerId}`], _upd);
      postDisplayOptions(dealerId, newOpts);
      await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, {
        method: 'PATCH',
        body: JSON.stringify({ displayOptions: newOpts }),
      }));
      if (showToast) toast({ title: 'Icônes enregistrées ✓' });
    } catch (err) {
      console.error('[IconStyleSection] save failed:', err);
      toast({ title: 'Erreur lors de la sauvegarde', variant: 'destructive' });
    }
  };

  // Local state for custom pickers
  const [customBg, setCustomBg] = React.useState(iconBgColor && iconBgColor !== 'accent' ? iconBgColor : '#f0f0ef');
  const [customFg, setCustomFg] = React.useState(iconFgColor || '#888888');
  React.useEffect(() => {
    if (iconBgColor && iconBgColor !== 'accent') setCustomBg(iconBgColor);
    else if (!iconBgColor) setCustomBg('#f0f0ef');
  }, [iconBgColor]);
  React.useEffect(() => { if (iconFgColor) setCustomFg(iconFgColor); }, [iconFgColor]);

  const activePair = (p: typeof PAIRS[0]) => iconBgColor === p.bg && iconFgColor === p.fg;
  const isCustomActive = !PAIRS.some(activePair);

  return (
    <div className="bg-card border border-border rounded-2xl p-5 space-y-4">
      {/* Color pairs */}
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">Couleur</p>
        <div className="flex flex-wrap gap-2 items-end">
          {PAIRS.map(pair => {
            const bg = pair.bg === 'accent' ? pc : (pair.bg || '#f0f0ef');
            const fg = pair.fg || '#888888';
            const active = activePair(pair);
            return (
              <button key={pair.label} type="button" title={pair.label}
                onClick={() => save({ iconBgColor: pair.bg, iconFgColor: pair.fg, iconSizeH2, iconSizeH3 })}
                className="flex flex-col items-center gap-1 focus:outline-none">
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center border-2 transition-all ${active ? 'border-accent ring-2 ring-accent/25 scale-110' : 'border-border hover:border-accent/50'}`}
                  style={{ backgroundColor: bg }}>
                  <Star className="w-4 h-4" style={{ color: fg }} />
                </div>
                <span className="text-[10px] text-muted-foreground leading-none">{pair.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Custom combination */}
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">Personnalisé</p>
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-1.5">
            <label className="text-xs text-muted-foreground">Fond</label>
            <input type="color" value={customBg}
              onChange={e => setCustomBg(e.target.value)}
              onBlur={e => save({ iconBgColor: e.target.value, iconFgColor: customFg, iconSizeH2, iconSizeH3 })}
              className="w-8 h-8 rounded-lg border border-border cursor-pointer p-0.5 bg-transparent flex-shrink-0" />
            <input {...plainProps} type="text" value={customBg}
              onChange={e => setCustomBg(e.target.value)}
              onBlur={e => { if (/^#[0-9a-fA-F]{6}$/.test(e.target.value)) save({ iconBgColor: e.target.value, iconFgColor: customFg, iconSizeH2, iconSizeH3 }); }}
              className="w-20 text-xs rounded-lg border border-border bg-background px-2 py-1.5 font-mono focus:outline-none focus:ring-1 focus:ring-accent" />
          </div>
          <div className="flex items-center gap-1.5">
            <label className="text-xs text-muted-foreground">Icône</label>
            <input type="color" value={customFg}
              onChange={e => setCustomFg(e.target.value)}
              onBlur={e => save({ iconBgColor: customBg, iconFgColor: e.target.value, iconSizeH2, iconSizeH3 })}
              className="w-8 h-8 rounded-lg border border-border cursor-pointer p-0.5 bg-transparent flex-shrink-0" />
            <input {...plainProps} type="text" value={customFg}
              onChange={e => setCustomFg(e.target.value)}
              onBlur={e => { if (/^#[0-9a-fA-F]{6}$/.test(e.target.value)) save({ iconBgColor: customBg, iconFgColor: e.target.value, iconSizeH2, iconSizeH3 }); }}
              className="w-20 text-xs rounded-lg border border-border bg-background px-2 py-1.5 font-mono focus:outline-none focus:ring-1 focus:ring-accent" />
          </div>
          {/* Live preview */}
          <div className={`w-9 h-9 rounded-xl flex items-center justify-center border-2 transition-all ${isCustomActive ? 'border-accent ring-2 ring-accent/25' : 'border-border'}`}
            style={{ backgroundColor: customBg }}>
            <Star className="w-4 h-4" style={{ color: customFg }} />
          </div>
          <button type="button"
            onClick={() => save({ iconBgColor: customBg, iconFgColor: customFg, iconSizeH2, iconSizeH3 })}
            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-accent text-accent-foreground focus:outline-none hover:opacity-90 transition-opacity">
            Appliquer
          </button>
        </div>
      </div>

      {/* Sizes — visual preview + explicit save */}
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-3">Taille</p>
        <div className="flex gap-6 flex-wrap mb-4">
          {/* H2 */}
          <div>
            <p className="text-xs text-muted-foreground mb-2">H2</p>
            <div className="flex gap-2">
              {([{ v: 'sm', l: 'S', px: 38 }, { v: 'md', l: 'M', px: 52 }, { v: 'lg', l: 'L', px: 66 }] as const).map(s => {
                const active = localH2Size === s.v;
                const bg = iconBgColor === 'accent' ? pc : (iconBgColor || '#f0f0ef');
                const fg = iconFgColor || '#888888';
                return (
                  <button key={s.v} type="button" onClick={() => setLocalH2Size(s.v)}
                    className={`flex flex-col items-center justify-end gap-2 pb-2 w-24 h-28 rounded-xl border-2 transition-all focus:outline-none ${active ? 'border-accent bg-accent/5' : 'border-border hover:border-accent/40'}`}>
                    <div style={{ width: s.px, height: s.px, backgroundColor: bg, borderRadius: Math.round(s.px * 0.22), flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <Star style={{ color: fg, width: Math.round(s.px * 0.5), height: Math.round(s.px * 0.5) }} />
                    </div>
                    <span className={`text-xs font-semibold leading-none ${active ? 'text-accent' : 'text-muted-foreground'}`}>{s.l}</span>
                  </button>
                );
              })}
            </div>
          </div>
          {/* H3 */}
          <div>
            <p className="text-xs text-muted-foreground mb-2">H3</p>
            <div className="flex gap-2">
              {([{ v: 'sm', l: 'S', px: 26 }, { v: 'md', l: 'M', px: 38 }, { v: 'lg', l: 'L', px: 52 }] as const).map(s => {
                const active = localH3Size === s.v;
                const bg = iconBgColor === 'accent' ? pc : (iconBgColor || '#f0f0ef');
                const fg = iconFgColor || '#888888';
                return (
                  <button key={s.v} type="button" onClick={() => setLocalH3Size(s.v)}
                    className={`flex flex-col items-center justify-end gap-2 pb-2 w-24 h-28 rounded-xl border-2 transition-all focus:outline-none ${active ? 'border-accent bg-accent/5' : 'border-border hover:border-accent/40'}`}>
                    <div style={{ width: s.px, height: s.px, backgroundColor: bg, borderRadius: Math.round(s.px * 0.25), flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <Star style={{ color: fg, width: Math.round(s.px * 0.55), height: Math.round(s.px * 0.55) }} />
                    </div>
                    <span className={`text-xs font-semibold leading-none ${active ? 'text-accent' : 'text-muted-foreground'}`}>{s.l}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
        <button type="button" disabled={savingSize}
          onClick={async () => {
            setSavingSize(true);
            try {
              await save({ iconBgColor, iconFgColor, iconSizeH2: localH2Size, iconSizeH3: localH3Size }, true);
            } finally {
              setSavingSize(false);
            }
          }}
          className="flex items-center gap-2 px-4 py-2 text-sm font-semibold bg-accent text-accent-foreground rounded-xl hover:opacity-90 disabled:opacity-50 transition-opacity focus:outline-none">
          {savingSize ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
          Enregistrer la taille
        </button>
      </div>
    </div>
  );
}

const BANNER_COLOR_PRESETS = [
  '#ffffff', '#000000', '#f59e0b', '#16a34a', '#2563eb',
  '#dc2626', '#7c3aed', '#0f172a', '#f1f5f9', '#fef9c3',
];

function BannerColorPicker({ dealerId, displayOptions }: { dealerId: number; displayOptions?: string | null }) {
  const parsed = latestDispOptsRaw(displayOptions);
  const [color,   setColor]   = useState<string>(parsed.bannerColor   ?? '#000000');
  const [opacity, setOpacity] = useState<number>(parsed.bannerOpacity ?? 0.45);
  const [saving,  setSaving]  = useState(false);
  const { toast } = useToast();
  const qc = useQueryClient();

  useEffect(() => {
    try {
      const p = latestDispOptsRaw(displayOptions);
      if (p.bannerColor   !== undefined) setColor(p.bannerColor);
      if (p.bannerOpacity !== undefined) setOpacity(p.bannerOpacity);
    } catch {}
  }, [displayOptions]);

  // Live preview — broadcast on each change so storefront tabs update instantly
  useEffect(() => {
    const cur = latestDispOptsRaw(displayOptions);
    const bannerOpts = JSON.stringify({ ...cur, bannerColor: color, bannerOpacity: opacity });
    const t = setTimeout(() => {
      postDisplayOptions(dealerId, bannerOpts);
    }, 100);
    return () => clearTimeout(t);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [color, opacity]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const cur = latestDispOptsRaw(displayOptions);
      const bannerOpts = JSON.stringify({ ...cur, bannerColor: color, bannerOpacity: opacity });
      postDisplayOptions(dealerId, bannerOpts);
      const _uqm = (old: any) => old ? { ...old, displayOptions: bannerOpts } : old;
      qc.setQueryData(['/api/dealers/my'], _uqm);
      qc.setQueryData([`/api/dealers/${dealerId}`], _uqm);
      await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, {
        method: 'PATCH',
        body: JSON.stringify({ displayOptions: bannerOpts }),
      }));
      toast({ title: 'Bandeau enregistré ✓' });
    } catch { toast({ title: 'Erreur', variant: 'destructive' }); }
    finally { setSaving(false); }
  };

  return (
    <div className="bg-card border border-border rounded-2xl p-5 space-y-5">
      {/* Color presets */}
      <div>
        <p className="text-xs text-muted-foreground font-semibold uppercase tracking-wide mb-2">Couleur du bandeau</p>
        <div className="flex flex-wrap gap-2">
          {BANNER_COLOR_PRESETS.map(c => (
            <button key={c} type="button" onClick={() => setColor(c)} title={c}
              className={`w-8 h-8 rounded-lg border-2 transition-all focus:outline-none ${color === c ? 'border-foreground scale-110 shadow-md' : 'border-border hover:scale-105'}`}
              style={{ backgroundColor: c }} />
          ))}
        </div>
        <div className="flex items-center gap-2 mt-3">
          <input type="color" value={color} onChange={e => setColor(e.target.value)}
            className="w-10 h-10 rounded-xl border border-border cursor-pointer p-0.5 bg-transparent flex-shrink-0" />
          <input {...plainProps} type="text" value={color} onChange={e => setColor(e.target.value)}
            className="w-24 text-sm rounded-lg border border-border bg-background px-2 py-1.5 font-mono focus:outline-none focus:ring-1 focus:ring-accent" />
        </div>
      </div>

      {/* Opacity slider */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <p className="text-xs text-muted-foreground font-semibold uppercase tracking-wide">Opacité</p>
          <span className="text-sm font-mono text-foreground">{Math.round(opacity * 100)}%</span>
        </div>
        <input
          type="range" min={0} max={1} step={0.01}
          value={opacity}
          onChange={e => setOpacity(Number(e.target.value))}
          className="w-full accent-accent"
        />
      </div>

      {/* Live preview */}
      <div className="relative rounded-xl overflow-hidden border border-border h-20 bg-gradient-to-r from-slate-600 to-slate-800">
        <div
          className="absolute inset-x-0 top-0 h-10 z-10"
          style={{ backgroundColor: color, opacity }}
        />
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="text-white/60 text-xs">Aperçu de la couverture</span>
        </div>
      </div>

      <button onClick={handleSave} disabled={saving}
        className="flex items-center gap-2 text-sm font-semibold px-4 py-2 rounded-xl bg-accent text-accent-foreground hover:opacity-90 disabled:opacity-50 transition-opacity">
        {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
        Enregistrer le bandeau
      </button>
    </div>
  );
}

const FOOTER_COLOR_PRESETS = [
  '#0f172a', '#1e293b', '#111827', '#1c1917',
  '#14532d', '#1e3a5f', '#3b0764', '#7f1d1d',
  '#ffffff', '#f1f5f9',
];

function FooterColorPicker({ dealerId, displayOptions }: { dealerId: number; displayOptions?: string | null }) {
  const parse = (key: string, fallback: unknown) => { try { return displayOptions ? (JSON.parse(displayOptions)[key] ?? fallback) : fallback; } catch { return fallback; } };
  const [color,    setColor]    = useState<string>(() => parse('footerColor',    '#0f172a') as string);
  const [tagline,  setTagline]  = useState<string>(() => parse('footerTagline',  '')        as string);
  const [ftSize,   setFtSize]   = useState<number>(() => parse('footerFontSize', 14)        as number);
  const [ftBold,   setFtBold]   = useState<boolean>(() => parse('footerBold',   false)      as boolean);
  const [ftItalic, setFtItalic] = useState<boolean>(() => parse('footerItalic', false)      as boolean);
  const [ftCaps,   setFtCaps]   = useState<boolean>(() => parse('footerCaps',   false)      as boolean);
  const [ftFont,   setFtFont]   = useState<string>(() => parse('footerFont',    '')         as string);
  const [ftColor,  setFtColor]  = useState<string>(() => parse('footerTextColor', '')       as string);
  const [saving,   setSaving]   = useState(false);
  const { toast } = useToast();
  const qc = useQueryClient();

  useEffect(() => {
    setColor(parse('footerColor',     '#0f172a') as string);
    setTagline(parse('footerTagline', '')        as string);
    setFtSize(parse('footerFontSize', 14)        as number);
    setFtBold(parse('footerBold',     false)     as boolean);
    setFtItalic(parse('footerItalic', false)     as boolean);
    setFtCaps(parse('footerCaps',     false)     as boolean);
    setFtFont(parse('footerFont',     '')        as string);
    setFtColor(parse('footerTextColor', '')      as string);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displayOptions]);

  // Pre-load Google font
  useEffect(() => { if (ftFont) { const f = HERO_FONTS.find(f => f.value === ftFont); if (f?.google) loadGoogleFont(ftFont); } }, [ftFont]);

  // Live preview — broadcast footer changes immediately so storefront tabs update without saving
  useEffect(() => {
    const cur = latestDispOptsRaw(displayOptions);
    const footerOpts = JSON.stringify({
      ...cur,
      footerColor: color, footerTagline: tagline,
      footerFontSize: ftSize, footerBold: ftBold, footerItalic: ftItalic, footerCaps: ftCaps,
      footerFont: ftFont, footerTextColor: ftColor,
    });
    const t = setTimeout(() => {
      postDisplayOptions(dealerId, footerOpts);
    }, 100);
    return () => clearTimeout(t);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [color, tagline, ftSize, ftBold, ftItalic, ftCaps, ftFont, ftColor]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const cur = latestDispOptsRaw(displayOptions);
      const footerOpts = JSON.stringify({
        ...cur,
        footerColor: color, footerTagline: tagline,
        footerFontSize: ftSize, footerBold: ftBold, footerItalic: ftItalic, footerCaps: ftCaps,
        footerFont: ftFont, footerTextColor: ftColor,
      });
      postDisplayOptions(dealerId, footerOpts);
      const _uqm = (old: any) => old ? { ...old, displayOptions: footerOpts } : old;
      qc.setQueryData(['/api/dealers/my'], _uqm);
      qc.setQueryData([`/api/dealers/${dealerId}`], _uqm);
      await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, {
        method: 'PATCH',
        body: JSON.stringify({ displayOptions: footerOpts }),
      }));
      toast({ title: 'Pied de page enregistré ✓' });
    } catch { toast({ title: 'Erreur', variant: 'destructive' }); }
    finally { setSaving(false); }
  };

  const ftStyle: React.CSSProperties = {
    fontFamily: ftFont || undefined, fontSize: ftSize + 'px',
    fontWeight: ftBold ? 700 : undefined, fontStyle: ftItalic ? 'italic' : undefined,
    textTransform: ftCaps ? 'uppercase' : undefined, color: ftColor || undefined,
  };

  return (
    <div className="bg-card border border-border rounded-2xl p-5 space-y-5">

      {/* ── Background colour ── */}
      <div>
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Couleur de fond</p>
        <div className="flex flex-wrap gap-2 mb-3">
          {FOOTER_COLOR_PRESETS.map(c => (
            <button key={c} type="button" onClick={() => setColor(c)} title={c}
              className={`w-8 h-8 rounded-lg border-2 transition-all focus:outline-none ${color === c ? 'border-foreground scale-110 shadow-md' : 'border-border hover:scale-105'}`}
              style={{ backgroundColor: c }} />
          ))}
        </div>
        <div className="flex items-center gap-2">
          <input type="color" value={color} onChange={e => setColor(e.target.value)}
            className="w-10 h-10 rounded-xl border border-border cursor-pointer p-0.5 bg-transparent flex-shrink-0" />
          <input {...plainProps} type="text" value={color} onChange={e => setColor(e.target.value)}
            className="w-24 text-sm rounded-lg border border-border bg-background px-2 py-1.5 font-mono focus:outline-none focus:ring-1 focus:ring-accent" />
        </div>
      </div>

      {/* ── Footer text (tagline) ── */}
      <div>
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5">Texte du footer</p>
        <p className="text-xs text-muted-foreground mb-2">Courte accroche ou slogan affiché sous le nom de votre concession.</p>
        <textarea {...proseProps}
          value={tagline}
          onChange={e => setTagline(e.target.value)}
          rows={2}
          placeholder="Ex : Votre partenaire mobilité de confiance depuis 2010"
          className="w-full text-sm rounded-lg border border-border bg-background px-3 py-2 resize-none focus:outline-none focus:ring-1 focus:ring-accent"
        />
      </div>

      {/* ── Typography ── */}
      <div className="space-y-3">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Style du texte</p>
        {/* Row 1: size + style toggles */}
        <div className="flex flex-wrap items-start gap-4">
          <div>
            <p className="text-xs text-muted-foreground mb-1.5">Taille</p>
            <div className="flex gap-1">
              {([{ value: 12, label: 'Petit' }, { value: 14, label: 'Normal' }, { value: 16, label: 'Grand' }] as const).map(({ value, label }) => (
                <button key={value} type="button" onClick={() => setFtSize(value)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors focus:outline-none ${ftSize === value ? 'border-accent bg-accent/10 text-accent' : 'border-border text-muted-foreground hover:border-accent/50'}`}
                >{label}</button>
              ))}
            </div>
          </div>
          <div>
            <p className="text-xs text-muted-foreground mb-1.5">Style</p>
            <div className="flex gap-1">
              <button type="button" onClick={() => setFtBold(v => !v)}
                className={`w-9 h-9 rounded-lg border text-sm font-bold transition-colors focus:outline-none ${ftBold ? 'border-accent bg-accent/10 text-accent' : 'border-border text-muted-foreground hover:border-accent/50'}`}>B</button>
              <button type="button" onClick={() => setFtItalic(v => !v)}
                className={`w-9 h-9 rounded-lg border text-sm italic transition-colors focus:outline-none ${ftItalic ? 'border-accent bg-accent/10 text-accent' : 'border-border text-muted-foreground hover:border-accent/50'}`}>I</button>
              <button type="button" onClick={() => setFtCaps(v => !v)}
                className={`w-9 h-9 rounded-lg border text-[11px] font-bold tracking-wide transition-colors focus:outline-none ${ftCaps ? 'border-accent bg-accent/10 text-accent' : 'border-border text-muted-foreground hover:border-accent/50'}`}>AA</button>
            </div>
          </div>
        </div>
        {/* Row 2: font + text colour */}
        <div className="flex flex-wrap items-start gap-4">
          <div>
            <p className="text-xs text-muted-foreground mb-1.5">Police</p>
            <select value={ftFont} onChange={e => { const v = e.target.value; const f = HERO_FONTS.find(f => f.value === v); if (f?.google) loadGoogleFont(v); setFtFont(v); }}
              className="h-9 rounded-lg border border-border bg-background text-sm px-2 focus:outline-none focus:border-accent cursor-pointer"
              style={{ fontFamily: ftFont || undefined }}>
              <option value="">Défaut (Inter)</option>
              {HERO_FONTS.filter(f => f.value !== 'Inter').map(f => (
                <option key={f.value} value={f.value} style={{ fontFamily: f.value }}>{f.label}</option>
              ))}
            </select>
          </div>
          <div>
            <p className="text-xs text-muted-foreground mb-1.5">Couleur du texte</p>
            <div className="flex items-center gap-1.5">
              {(['#ffffff', '#e5e7eb', '#9ca3af', '#374151', '#111827'] as const).map(c => (
                <button key={c} type="button" onClick={() => setFtColor(prev => prev === c ? '' : c)}
                  className={`w-7 h-7 rounded-md border-2 transition-all focus:outline-none ${ftColor === c ? 'border-accent scale-110' : 'border-transparent hover:border-border'}`}
                  style={{ backgroundColor: c, boxShadow: c === '#ffffff' ? 'inset 0 0 0 1px #e5e7eb' : undefined }} />
              ))}
              <label className="relative w-7 h-7 rounded-md border border-border overflow-hidden cursor-pointer" title="Couleur personnalisée">
                <span className="absolute inset-0 flex items-center justify-center text-[10px] text-muted-foreground font-bold select-none">+</span>
                <input type="color" className="absolute opacity-0 inset-0 w-full h-full cursor-pointer"
                  value={ftColor || '#ffffff'} onChange={e => setFtColor(e.target.value)} />
              </label>
              {ftColor && <button type="button" onClick={() => setFtColor('')}
                className="text-[10px] text-muted-foreground hover:text-destructive transition-colors focus:outline-none">✕</button>}
            </div>
          </div>
        </div>
      </div>

      {/* ── Live preview ── */}
      <div className="rounded-xl overflow-hidden border border-border text-xs" style={{ backgroundColor: color }}>
        <div className="px-4 py-3 flex gap-6" style={{ ...ftStyle, opacity: 1 }}>
          <span style={{ ...ftStyle, fontWeight: 700, opacity: 1 }}>Nom du concessionnaire</span>
          <span style={{ ...ftStyle, opacity: 0.7 }}>Navigation</span>
          <span style={{ ...ftStyle, opacity: 0.7 }}>Contact</span>
        </div>
        {tagline && <div className="px-4 pb-2" style={{ ...ftStyle, opacity: 0.6, fontSize: '11px' }}>{tagline}</div>}
        <div className="px-4 py-2 flex justify-between" style={{ backgroundColor: 'rgba(0,0,0,0.25)', ...ftStyle, opacity: 0.5, fontSize: '11px' }}>
          <span>© 2026 Nom du concessionnaire</span>
          <span>Propulsé par AutoMoto</span>
        </div>
      </div>

      <button onClick={handleSave} disabled={saving}
        className="flex items-center gap-2 text-sm font-semibold px-4 py-2 rounded-xl bg-accent text-accent-foreground hover:opacity-90 disabled:opacity-50 transition-opacity">
        {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
        Enregistrer le pied de page
      </button>
    </div>
  );
}

function AccentColorPicker({ dealerId, primaryColor, secondaryColor }: { dealerId: number; primaryColor?: string | null; secondaryColor?: string | null }) {
  const [color,   setColor]   = useState<string>(primaryColor ?? '#2563EB');
  const [colorB,  setColorB]  = useState<string>(secondaryColor ?? '');
  const [saving,  setSaving]  = useState(false);
  const { toast } = useToast();
  const qc = useQueryClient();

  useEffect(() => { setColor(primaryColor ?? '#2563EB'); }, [primaryColor]);
  useEffect(() => { setColorB(secondaryColor ?? ''); }, [secondaryColor]);

  // Live preview — broadcast colour changes immediately so storefront tabs update without saving
  useEffect(() => {
    const t = setTimeout(() => {
      try { if (!_dispOptsChannel) _dispOptsChannel = new BroadcastChannel('dealer-display-options'); _dispOptsChannel.postMessage({ dealerId, primaryColor: color, secondaryColor: colorB || null }); } catch {}
    }, 100);
    return () => clearTimeout(t);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [color, colorB]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await customFetch(`/api/dealers/${dealerId}`, {
        method: 'PATCH',
        body: JSON.stringify({ primaryColor: color, secondaryColor: colorB || null }),
      });
      await qc.invalidateQueries({ queryKey: ['/api/dealers/my'] });
      await qc.invalidateQueries({ queryKey: [`/api/dealers/${dealerId}`] });
      toast({ title: 'Couleur d\'accent enregistrée ✓' });
    } catch { toast({ title: 'Erreur', variant: 'destructive' }); }
    finally { setSaving(false); }
  };

  return (
    <div className="bg-card border border-border rounded-2xl p-5 space-y-5">
      {/* Presets */}
      <div>
        <p className="text-xs text-muted-foreground font-semibold uppercase tracking-wide mb-2">Couleur rapide</p>
        <div className="flex flex-wrap gap-2">
          {BUTTON_COLOR_PRESETS.map(c => (
            <button
              key={c}
              type="button"
              onClick={() => setColor(c)}
              title={c}
              className={`w-8 h-8 rounded-lg border-2 transition-all focus:outline-none ${color === c ? 'border-foreground scale-110 shadow-md' : 'border-transparent hover:scale-105 hover:border-border'}`}
              style={{ backgroundColor: c }}
            />
          ))}
        </div>
      </div>

      {/* Custom picker — Couleur A */}
      <div>
        <p className="text-sm font-semibold mb-2">Couleur A — principale <span className="text-xs text-muted-foreground font-normal">(accents, onglets, badges)</span></p>
        <div className="flex items-center gap-2">
          <input type="color" value={color} onChange={e => setColor(e.target.value)}
            className="w-10 h-10 rounded-xl border border-border cursor-pointer p-0.5 bg-transparent flex-shrink-0" />
          <input {...plainProps} type="text" value={color} onChange={e => setColor(e.target.value)}
            className="w-24 text-sm rounded-lg border border-border bg-background px-2 py-1.5 font-mono focus:outline-none focus:ring-1 focus:ring-accent" />
        </div>
      </div>

      {/* Couleur B — secondaire */}
      <div className="border-t border-border pt-4">
        <p className="text-sm font-semibold mb-2">Couleur B — secondaire <span className="text-xs text-muted-foreground font-normal">(fonds de page en mode Auto ; blanc par défaut)</span></p>
        <div className="flex items-center gap-2">
          <input type="color" value={colorB || '#ffffff'} onChange={e => setColorB(e.target.value)}
            className="w-10 h-10 rounded-xl border border-border cursor-pointer p-0.5 bg-transparent flex-shrink-0" />
          <input {...plainProps} type="text" value={colorB} placeholder="#ffffff"
            onChange={e => setColorB(e.target.value)}
            className="w-24 text-sm rounded-lg border border-border bg-background px-2 py-1.5 font-mono focus:outline-none focus:ring-1 focus:ring-accent" />
          {colorB ? (
            <button type="button" onClick={() => setColorB('')}
              className="text-xs px-3 py-1.5 rounded-lg border border-border text-muted-foreground hover:bg-muted transition-colors focus:outline-none">
              Revenir au blanc
            </button>
          ) : (
            <span className="text-xs text-muted-foreground">Blanc (défaut) sélectionné</span>
          )}
        </div>
      </div>

      {/* Preview */}
      <div className="p-4 rounded-xl border border-border/50 bg-muted/20">
        <p className="text-xs text-muted-foreground mb-3">Aperçu — onglets &amp; badges</p>
        <div className="flex items-center gap-1">
          {['Accueil', 'Annonces', 'Contact'].map((tab, i) => (
            <button
              key={tab}
              type="button"
              className="px-3 py-1.5 text-sm font-medium rounded-lg border-b-2 transition-none focus:outline-none"
              style={i === 0
                ? { borderColor: color, color }
                : { borderColor: 'transparent', color: '#9ca3af' }}
            >
              {tab}
            </button>
          ))}
          <span
            className="ml-auto text-xs font-semibold px-2 py-0.5 rounded-full"
            style={{ color, backgroundColor: color + '18' }}
          >
            Premium
          </span>
        </div>
      </div>

      <button type="button" onClick={handleSave} disabled={saving}
        className="flex items-center gap-2 px-4 py-2 text-sm font-semibold bg-accent text-accent-foreground rounded-xl hover:opacity-90 disabled:opacity-50 transition-opacity focus:outline-none">
        {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
        Enregistrer l'accent
      </button>
    </div>
  );
}


function SeoSection({ dealerId, displayOptions, dealerName, dealerCity }: { dealerId: number; displayOptions?: string | null; dealerName?: string | null; dealerCity?: string | null }) {
  const parsed = latestDispOptsRaw(displayOptions);
  const [title,    setTitle]    = useState<string>(parsed.seoTitle       ?? '');
  const [desc,     setDesc]     = useState<string>(parsed.seoDescription ?? '');
  const [keywords, setKeywords] = useState<string>(parsed.seoKeywords    ?? '');
  const [h1,       setH1]       = useState<string>(parsed.seoH1          ?? '');
  const [saving,   setSaving]   = useState(false);
  const [openMeta,   setOpenMeta]   = useState(true);
  const [openAlt,    setOpenAlt]    = useState(false);
  const [openSerp,   setOpenSerp]   = useState(false);
  const [openSocial, setOpenSocial] = useState(false);
  const { toast } = useToast();
  const qc = useQueryClient();

  useEffect(() => {
    const p = latestDispOptsRaw(displayOptions);
    setTitle(p.seoTitle ?? '');
    setDesc(p.seoDescription ?? '');
    setKeywords(p.seoKeywords ?? '');
    setH1(p.seoH1 ?? '');
  }, [displayOptions]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const current = latestDispOptsRaw(displayOptions);
      const newOpts = JSON.stringify({
        ...current,
        seoTitle:       title.trim()    || undefined,
        seoDescription: desc.trim()     || undefined,
        seoKeywords:    keywords.trim() || undefined,
        seoH1:          h1.trim()       || undefined,
      });
      const _upd = (old: any) => old ? { ...old, displayOptions: newOpts } : old;
      qc.setQueryData(['/api/dealers/my'], _upd);
      qc.setQueryData([`/api/dealers/${dealerId}`], _upd);
      postDisplayOptions(dealerId, newOpts);
      await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: newOpts }) }));
      toast({ title: 'SEO enregistré ✓' });
    } catch { toast({ title: 'Erreur', variant: 'destructive' }); }
    finally { setSaving(false); }
  };

  const charBadge = (len: number, max: number) => {
    const pct = len / max;
    return (
      <span className={`text-[10px] tabular-nums ${pct >= 1 ? 'text-destructive' : pct >= 0.8 ? 'text-amber-500' : 'text-muted-foreground'}`}>
        {len}/{max}
      </span>
    );
  };

  // Live previews
  const previewTitle = title || (dealerName ? `${dealerName} — Concessionnaire automobile${dealerCity ? ` à ${dealerCity}` : ''}` : 'Titre de votre vitrine');
  const previewDesc  = desc  || 'Aucune méta-description définie. Ajoutez-en une pour améliorer votre référencement et le taux de clic.';
  const altParts     = [dealerName, dealerCity, 'photo 1'].filter(Boolean);
  const altPreview   = altParts.join(' — ');

  const CollapsibleCard = ({ open, onToggle, icon: Icon, label, children }: { open: boolean; onToggle: () => void; icon: React.ElementType; label: string; children: React.ReactNode }) => (
    <div className="bg-card border border-border rounded-2xl overflow-hidden">
      <button type="button" onClick={onToggle} className="w-full flex items-center justify-between px-5 py-4 text-left focus:outline-none hover:bg-muted/30 transition-colors">
        <div className="flex items-center gap-2">
          <Icon className="w-4 h-4 text-muted-foreground flex-shrink-0" />
          <span className="text-sm font-semibold">{label}</span>
        </div>
        <ChevronDown className={`w-4 h-4 text-muted-foreground transition-transform flex-shrink-0 ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <div className="px-5 pb-5 space-y-5 border-t border-border/40 pt-4">{children}</div>}
    </div>
  );

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold mb-1 flex items-center gap-2"><Search className="w-4 h-4 text-muted-foreground" />SEO — Référencement</h2>
        <p className="text-sm text-muted-foreground">Ces informations sont lues par Google. Remplissez chaque champ pour maximiser votre visibilité dans les résultats de recherche.</p>
      </div>

      {/* ── Core metadata ── */}
      <CollapsibleCard open={openMeta} onToggle={() => setOpenMeta(v => !v)} icon={Search} label="Métadonnées de la page">
        {/* Title */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-sm font-semibold">Titre de la page</label>
            {charBadge(title.length, 60)}
          </div>
          <p className="text-xs text-muted-foreground mb-2">Apparaît dans l'onglet du navigateur et les résultats Google. Idéalement 50–60 caractères.</p>
          <input {...proseProps}
            type="text"
            value={title}
            onChange={e => setTitle(e.target.value)}
            maxLength={60}
            placeholder={dealerName ? `${dealerName} — Concessionnaire automobile${dealerCity ? ` à ${dealerCity}` : ''}` : 'Titre de votre vitrine'}
            className="w-full text-sm rounded-xl border border-border bg-background px-3 py-2 focus:outline-none focus:ring-1 focus:ring-accent"
          />
        </div>

        {/* Description */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-sm font-semibold">Méta-description</label>
            {charBadge(desc.length, 160)}
          </div>
          <p className="text-xs text-muted-foreground mb-2">Résumé affiché sous le titre dans Google. Idéalement 120–160 caractères.</p>
          <textarea {...proseProps}
            value={desc}
            onChange={e => setDesc(e.target.value)}
            maxLength={160}
            rows={3}
            placeholder="Découvrez notre sélection de véhicules d'occasion et neufs. Service de qualité, prix compétitifs."
            className="w-full text-sm rounded-xl border border-border bg-background px-3 py-2 resize-none focus:outline-none focus:ring-1 focus:ring-accent"
          />
        </div>

        {/* H1 */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-sm font-semibold">Titre principal (H1)</label>
            {charBadge(h1.length, 70)}
          </div>
          <p className="text-xs text-muted-foreground mb-2">Titre invisible à l'écran mais lu par Google comme le sujet principal de la page. Si vide, le nom du concessionnaire est utilisé.</p>
          <input {...proseProps}
            type="text"
            value={h1}
            onChange={e => setH1(e.target.value)}
            maxLength={70}
            placeholder={dealerName ?? 'Nom du concessionnaire'}
            className="w-full text-sm rounded-xl border border-border bg-background px-3 py-2 focus:outline-none focus:ring-1 focus:ring-accent"
          />
        </div>

        {/* Keywords */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-sm font-semibold">Mots-clés</label>
            <span className="text-[10px] text-muted-foreground">séparés par des virgules</span>
          </div>
          <p className="text-xs text-muted-foreground mb-2">Peu d'impact direct sur Google, mais utiles pour d'autres moteurs de recherche.</p>
          <input {...plainProps}
            type="text"
            value={keywords}
            onChange={e => setKeywords(e.target.value)}
            placeholder="concessionnaire, voiture occasion, Abidjan, Toyota, Ford"
            className="w-full text-sm rounded-xl border border-border bg-background px-3 py-2 focus:outline-none focus:ring-1 focus:ring-accent"
          />
        </div>

        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="flex items-center gap-2 px-4 py-2 text-sm font-semibold bg-accent text-accent-foreground rounded-xl hover:opacity-90 disabled:opacity-50 transition-opacity focus:outline-none"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
          Enregistrer le SEO
        </button>
      </CollapsibleCard>

      {/* ── Cover photo alt text ── */}
      <CollapsibleCard open={openAlt} onToggle={() => setOpenAlt(v => !v)} icon={Image} label="Texte alternatif des photos de couverture">
        <p className="text-xs text-muted-foreground">Généré automatiquement à partir du nom et de la ville. Visible par Google Images. Met à jour dès que le profil est modifié.</p>
        <div className="rounded-xl border border-border bg-muted/40 px-3 py-2.5 font-mono text-xs text-foreground/80 select-all">
          {altPreview}
        </div>
        {(!dealerName || !dealerCity) && (
          <p className="text-xs text-amber-500 flex items-center gap-1">
            <Info className="w-3 h-3 flex-shrink-0" />
            {!dealerName ? 'Ajoutez un nom dans le profil' : 'Ajoutez une ville dans le profil'} pour compléter le texte alternatif.
          </p>
        )}
      </CollapsibleCard>

      {/* ── Google SERP preview ── */}
      <CollapsibleCard open={openSerp} onToggle={() => setOpenSerp(v => !v)} icon={Eye} label="Aperçu dans Google">
        <div className="space-y-0.5">
          <p className="text-[#1a0dab] text-base font-medium leading-tight truncate">{previewTitle}</p>
          <p className="text-[#006621] text-xs">automoto.ci › concessionnaires › {dealerName?.toLowerCase().replace(/\s+/g, '-') ?? 'votre-vitrine'}</p>
          <p className="text-sm text-gray-600 leading-relaxed line-clamp-2">{previewDesc}</p>
        </div>
      </CollapsibleCard>

      {/* ── Social share preview ── */}
      <CollapsibleCard open={openSocial} onToggle={() => setOpenSocial(v => !v)} icon={Share2} label="Aperçu partage réseaux sociaux">
        <div className="rounded-xl border border-border overflow-hidden max-w-sm">
          <div className="h-28 bg-muted flex items-center justify-center text-muted-foreground text-xs">
            {dealerName ? `Photo de couverture de ${dealerName}` : 'Photo de couverture'}
          </div>
          <div className="px-3 py-2.5 bg-background border-t border-border">
            <p className="text-[10px] text-muted-foreground uppercase tracking-wide">automoto.ci</p>
            <p className="text-sm font-semibold text-foreground leading-tight truncate mt-0.5">{previewTitle}</p>
            <p className="text-xs text-muted-foreground line-clamp-2 mt-0.5">{previewDesc}</p>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">La photo de couverture est utilisée comme image de partage si aucune autre n'est configurée.</p>
      </CollapsibleCard>
    </div>
  );
}

// ── Textarea with inline hyperlink toolbar ──
function LinkedTextarea({ value, onChange, placeholder, rows, className, textareaClassName, autoCapitalize, capitalizeOnBlur }: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  rows?: number;
  className?: string;
  textareaClassName?: string;
  autoCapitalize?: string;
  capitalizeOnBlur?: boolean;
}) {
  const taRef = React.useRef<HTMLTextAreaElement>(null);
  const urlRef = React.useRef<HTMLInputElement>(null);
  const [popup, setPopup] = React.useState(false);
  const [url, setUrl] = React.useState('');
  const [noSel, setNoSel] = React.useState(false);
  // Persist selection before the textarea loses focus (clicking the button clears it)
  const sel = React.useRef({ start: 0, end: 0 });
  const saved = React.useRef({ start: 0, end: 0, text: '' });

  const saveSelection = () => {
    const ta = taRef.current;
    if (!ta) return;
    sel.current = { start: ta.selectionStart ?? 0, end: ta.selectionEnd ?? 0 };
  };

  const openLink = () => {
    const { start, end } = sel.current;
    const text = value.slice(start, end).trim();
    if (!text) { setNoSel(true); setTimeout(() => setNoSel(false), 2000); return; }
    saved.current = { start, end, text };
    setUrl(''); setPopup(true);
    setTimeout(() => urlRef.current?.focus(), 30);
  };

  const apply = () => {
    if (!url.trim()) { setPopup(false); return; }
    const { start, end, text } = saved.current;
    const link = `[${text}](${url.trim()})`;
    onChange(value.slice(0, start) + link + value.slice(end));
    setPopup(false); setUrl('');
  };

  const PAGES = [
    { label: 'Accueil', url: '/' },
    { label: 'Véhicules', url: '#vehicles' },
    { label: 'Blog', url: '#blog' },
    { label: 'Guide', url: '#guide' },
    { label: 'À propos', url: '#about' },
    { label: 'Contact', url: '#contact' },
  ];

  const BASE_TA = 'w-full border border-border rounded-b-xl rounded-t-none bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-accent transition-colors';

  return (
    <div className={`relative ${className ?? ''}`}>
      {/* Mini toolbar */}
      <div className="flex items-center justify-end px-2 py-0.5 bg-muted/30 border border-border border-b-0 rounded-t-xl gap-1">
        {noSel && <span className="text-[10px] text-amber-500 flex-1 pl-1">Sélectionnez du texte d&apos;abord</span>}
        <button type="button" onClick={openLink} title="Transformer la sélection en lien"
          className="flex items-center gap-1 text-[11px] text-muted-foreground hover:text-accent transition-colors px-1.5 py-0.5 rounded hover:bg-accent/10 focus:outline-none">
          <Link2 className="w-3 h-3" />Lien
        </button>
      </div>
      {/* Native textarea (matches shadcn Textarea styling) */}
      <textarea
        ref={taRef} value={value} onChange={e => onChange(e.target.value)}
        placeholder={placeholder} rows={rows}
        spellCheck autoCorrect="on"
        autoCapitalize={autoCapitalize}
        onBlur={capitalizeOnBlur ? (e => { const v = capSentences(e.target.value); if (v !== e.target.value) onChange(v); }) : undefined}
        onSelect={saveSelection} onMouseUp={saveSelection} onKeyUp={saveSelection}
        className={`${BASE_TA} ${textareaClassName ?? 'resize-none'}`}
      />
      {/* URL popup */}
      {popup && (
        <div className="absolute top-8 right-0 z-50 w-72 bg-popover border border-border rounded-xl shadow-xl p-3 space-y-2.5">
          <div className="flex items-center gap-1.5">
            <Link2 className="w-3.5 h-3.5 text-accent flex-shrink-0" />
            <p className="text-xs font-semibold truncate">&ldquo;{saved.current.text}&rdquo;</p>
          </div>
          <input {...plainProps} ref={urlRef} type="text" value={url} onChange={e => setUrl(e.target.value)}
            placeholder="https://exemple.com ou #vehicles"
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); apply(); } if (e.key === 'Escape') setPopup(false); }}
            className="w-full text-xs rounded-lg border border-border bg-background px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-accent" />
          <div>
            <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide mb-1.5">Pages de la vitrine</p>
            <div className="flex flex-wrap gap-1">
              {PAGES.map(p => (
                <button key={p.url} type="button" onClick={() => setUrl(p.url)}
                  className={`text-[10px] px-2 py-0.5 rounded-full border transition-colors ${url === p.url ? 'bg-accent text-accent-foreground border-accent' : 'border-border hover:border-accent/40 hover:bg-accent/10 text-muted-foreground'}`}>
                  {p.label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-0.5">
            <button type="button" onClick={() => setPopup(false)} className="text-xs text-muted-foreground hover:text-foreground px-2 py-1 focus:outline-none">Annuler</button>
            <button type="button" onClick={apply}
              className="text-xs bg-accent text-accent-foreground px-3 py-1.5 rounded-lg hover:bg-accent/90 font-medium focus:outline-none">
              Insérer
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Per-page SEO editor (collapsible, used inside each system page inline panel) ──
function PageSeoEditor({ dealerId, tab, displayOptions, pageLabel, dealerName, dealerCity }: {
  dealerId: number; tab: string; displayOptions?: string | null;
  pageLabel: string; dealerName?: string | null; dealerCity?: string | null;
}) {
  const getPs = () => { try { return displayOptions ? (JSON.parse(displayOptions).pageSeo?.[tab] ?? {}) : {}; } catch { return {}; } };
  const ps = getPs();
  const [title, setTitle] = useState<string>(ps.title ?? '');
  const [desc,  setDesc]  = useState<string>(ps.description ?? '');
  const [h1,    setH1]    = useState<string>(ps.h1 ?? '');
  const [saving, setSaving] = useState(false);
  const [open,   setOpen]   = useState(false);
  const { toast } = useToast();
  const qc = useQueryClient();

  useEffect(() => {
    const ps2 = getPs();
    setTitle(ps2.title ?? '');
    setDesc(ps2.description ?? '');
    setH1(ps2.h1 ?? '');
  }, [displayOptions, tab]);

  const save = async () => {
    setSaving(true);
    try {
      const current = latestDispOptsRaw(displayOptions);
      const pageSeo = { ...(current.pageSeo ?? {}), [tab]: { title: title.trim() || undefined, description: desc.trim() || undefined, h1: h1.trim() || undefined } };
      const newOpts = JSON.stringify({ ...current, pageSeo });
      const _uq3 = (old: any) => old ? { ...old, displayOptions: newOpts } : old; qc.setQueryData(['/api/dealers/my'], _uq3); qc.setQueryData([`/api/dealers/${dealerId}`], _uq3);
      await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: newOpts }) }));
      const _upd = (old: any) => old ? { ...old, displayOptions: newOpts } : old;
      qc.setQueryData(['/api/dealers/my'], _upd);
      qc.setQueryData([`/api/dealers/${dealerId}`], _upd);
      toast({ title: `SEO « ${pageLabel} » enregistré ✓` });
    } catch { toast({ title: 'Erreur', variant: 'destructive' }); }
    finally { setSaving(false); }
  };

  const cb = (len: number, max: number) => {
    const pct = len / max;
    return <span className={`text-[10px] tabular-nums ${pct >= 1 ? 'text-destructive' : pct >= 0.8 ? 'text-amber-500' : 'text-muted-foreground'}`}>{len}/{max}</span>;
  };

  const fallbackTitle = `${pageLabel}${dealerName ? ` — ${dealerName}` : ''}${dealerCity ? ` à ${dealerCity}` : ''}`;
  const previewTitle  = title || fallbackTitle;
  const previewDesc   = desc  || 'Aucune méta-description — ajoutez-en une pour améliorer le taux de clic.';

  // Completion: title ≥ 10 chars AND description ≥ 50 chars
  const titleOk = title.trim().length >= 10;
  const descOk  = desc.trim().length  >= 50;
  const complete = titleOk && descOk;
  const partial  = titleOk || descOk;
  const dotColor = complete ? 'bg-green-500' : partial ? 'bg-amber-400' : 'bg-red-500';
  const statusLabel = complete ? 'Complété' : partial ? 'Incomplet' : 'À compléter';
  const statusText  = complete ? 'text-green-600' : partial ? 'text-amber-500' : 'text-red-500';

  return (
    <div className="border-t border-border/40 pt-3 mt-1">
      <button type="button" onClick={() => setOpen(v => !v)}
        className="flex items-center gap-2 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors w-full focus:outline-none">
        <Search className="w-3.5 h-3.5 flex-shrink-0" />
        SEO — Page <span className="text-foreground font-bold">{pageLabel}</span>
        <span className={`ml-1 text-[10px] font-medium ${statusText}`}>{statusLabel}</span>
        <span className={`w-2 h-2 rounded-full flex-shrink-0 ${dotColor} transition-colors`} />
        <ChevronDown className={`w-3.5 h-3.5 ml-auto flex-shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="mt-3 space-y-3">
          <div>
            <div className="flex items-center justify-between mb-1"><label className="text-xs font-semibold">Titre</label>{cb(title.length, 60)}</div>
            <input {...proseProps} type="text" value={title} onChange={e => setTitle(e.target.value)} maxLength={60} placeholder={fallbackTitle}
              className="w-full text-xs rounded-xl border border-border bg-background px-3 py-1.5 focus:outline-none focus:ring-1 focus:ring-accent" />
          </div>
          <div>
            <div className="flex items-center justify-between mb-1"><label className="text-xs font-semibold">Méta-description</label>{cb(desc.length, 160)}</div>
            <textarea {...proseProps} value={desc} onChange={e => setDesc(e.target.value)} maxLength={160} rows={2} placeholder="Décrivez cette page en 120–160 caractères."
              className="w-full text-xs rounded-xl border border-border bg-background px-3 py-1.5 resize-none focus:outline-none focus:ring-1 focus:ring-accent" />
          </div>
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold">H1 <span className="font-normal text-muted-foreground">(invisible, lu par Google)</span></label>{cb(h1.length, 70)}
            </div>
            <input {...proseProps} type="text" value={h1} onChange={e => setH1(e.target.value)} maxLength={70} placeholder={fallbackTitle}
              className="w-full text-xs rounded-xl border border-border bg-background px-3 py-1.5 focus:outline-none focus:ring-1 focus:ring-accent" />
          </div>
          <div className="rounded-xl border border-border bg-background p-3">
            <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide mb-1.5 flex items-center gap-1"><Eye className="w-3 h-3" />Aperçu Google</p>
            <p className="text-[#1a0dab] text-sm font-medium leading-tight truncate">{previewTitle}</p>
            <p className="text-[#006621] text-[10px]">automoto.ci › {dealerName?.toLowerCase().replace(/\s+/g, '-') ?? 'vitrine'} › {tab}</p>
            <p className="text-xs text-gray-600 line-clamp-2 mt-0.5">{previewDesc}</p>
          </div>
          <button type="button" onClick={save} disabled={saving}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-accent text-accent-foreground rounded-xl hover:opacity-90 disabled:opacity-50 transition-opacity focus:outline-none">
            {saving ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
            Enregistrer le SEO
          </button>
        </div>
      )}
    </div>
  );
}

const TITLE_SIZES = [
  { value: 'sm',  label: 'XS',  css: '0.875rem' },
  { value: 'base',label: 'S',   css: '1.125rem' },
  { value: 'lg',  label: 'M',   css: '1.5rem'   },
  { value: 'xl',  label: 'L',   css: '2rem'     },
  { value: '2xl', label: 'XL',  css: '2.75rem'  },
  { value: '3xl', label: '2XL', css: '3.25rem'  },
  { value: '4xl', label: '3XL', css: '3.75rem'  },
] as const;
const TEXT_SIZES = [
  { value: 'xs',  label: 'XS', css: '0.75rem'  },
  { value: 'sm',  label: 'S',  css: '0.875rem' },
  { value: 'base',label: 'M',  css: '1rem'     },
  { value: 'lg',  label: 'L',  css: '1.125rem' },
] as const;

const FONT_FAMILIES = [
  { value: '',                label: 'Défaut',           google: false },
  { value: 'Inter',           label: 'Inter',            google: false },
  { value: 'Roboto',          label: 'Roboto',           google: true  },
  { value: 'Open Sans',       label: 'Open Sans',        google: true  },
  { value: 'Lato',            label: 'Lato',             google: true  },
  { value: 'Poppins',         label: 'Poppins',          google: true  },
  { value: 'Montserrat',      label: 'Montserrat',       google: true  },
  { value: 'DM Sans',         label: 'DM Sans',          google: true  },
  { value: 'Merriweather',    label: 'Merriweather',     google: true  },
  { value: 'Playfair Display',label: 'Playfair Display', google: true  },
] as const;

// Reusable decorative-icon picker + uploader for a per-card section-header (H2/H3) title.
// Stores either a WHY_ICON_OPTIONS name or an uploaded image URL ('' = no icon).
function SectionTitleIconPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const uploadRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();
  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file) return;
    try { const url = await uploadImage(file, localStorage.getItem('automoto_token')); onChange(url); }
    catch { toast({ title: 'Erreur upload', variant: 'destructive' }); }
  };
  return (
    <div className="relative shrink-0">
      <button type="button"
        onClick={() => setOpen(v => !v)}
        title="Icône du titre de section — couleur et taille définies dans Logo et thème → Icônes"
        className="w-7 h-7 flex items-center justify-center border border-border rounded-lg bg-background hover:border-accent/60 focus:outline-none text-accent">
        {value ? <WhyIcon name={value} className="w-3.5 h-3.5" /> : <Search className="w-3 h-3 text-muted-foreground/40" />}
      </button>
      {open && (
        <div className="absolute z-20 top-full left-0 mt-1 bg-card border border-border rounded-xl p-2 shadow-lg w-[164px]">
          <div className="grid grid-cols-5 gap-1">
            {WHY_ICON_OPTIONS.map(opt => (
              <button key={opt.name} type="button"
                onClick={() => { onChange(opt.name); setOpen(false); }}
                className={`w-7 h-7 flex items-center justify-center rounded-lg transition-colors focus:outline-none ${value === opt.name ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}>
                <opt.Comp className="w-4 h-4" />
              </button>
            ))}
          </div>
          <button type="button"
            onClick={() => { onChange(''); setOpen(false); }}
            className="mt-1 w-full flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-border text-[11px] text-muted-foreground hover:bg-muted transition-colors focus:outline-none">
            Aucune
          </button>
          <button type="button"
            onClick={() => { setOpen(false); uploadRef.current?.click(); }}
            className="mt-1 w-full flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-dashed border-border text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground transition-colors focus:outline-none">
            <Upload className="w-3 h-3" />Importer
          </button>
        </div>
      )}
      <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" ref={uploadRef} className="hidden" onChange={handleUpload} />
    </div>
  );
}

// ── Reusable "Titre de section" field group ────────────────────────────────
// Exposes the section-header controls (title / subtitle / icon + style) for ANY
// card kind. Blank sectionTitle = the card joins the previous section; a filled
// value starts a new section (H2 + colour band) on the storefront. Rendered in a
// collapsed <details> so it never clutters the card editor.
//   card          — the card object (reads sectionTitle* keys, tolerant of missing keys)
//   update        — the editor's existing per-card updater: (field, value) => void
//   sizeOptions   — the title-size chips for this editor's scope (INFO_TITLE_SIZES / _MOD)
function SectionTitleFields({
  card,
  update,
  sizeOptions,
}: {
  card: any;
  update: (field: string, value: string | boolean | undefined) => void;
  sizeOptions: { label: string; value: string }[];
}) {
  const hasSection = !!(card.sectionTitle || card.sectionSubtitle || card.sectionTitleIcon);
  return (
    <details className="rounded-lg bg-muted/40 border border-dashed border-border/60" open={hasSection}>
      <summary className="flex items-center gap-1.5 px-2 py-1.5 cursor-pointer select-none list-none">
        <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground w-7 shrink-0">H2</span>
        <span className="text-[10px] text-muted-foreground flex-1">Titre de section (démarre une nouvelle section)</span>
        {hasSection && <span className="w-1.5 h-1.5 rounded-full bg-accent shrink-0" />}
      </summary>
      <div className="px-2 pb-2 space-y-1.5">
        <p className="text-[9px] text-muted-foreground/70 leading-tight">Vide = la carte rejoint la section précédente.</p>
        <div className="flex items-center gap-1.5">
          <SectionTitleIconPicker value={card.sectionTitleIcon || ''} onChange={v => update('sectionTitleIcon', v)} />
          <Input value={card.sectionTitle || ''} onChange={e => update('sectionTitle', e.target.value)}
            autoCapitalize="sentences" spellCheck={true} autoCorrect="on" placeholder="Ex. : Nos services" className="text-sm h-8 flex-1" />
        </div>
        <Input value={card.sectionSubtitle || ''} onChange={e => update('sectionSubtitle', e.target.value)}
          autoCapitalize="sentences" spellCheck={true} autoCorrect="on" placeholder="Sous-titre (optionnel)" className="text-sm h-8" />
        <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
          <select value={card.sectionTitleFont || ''}
            onChange={e => update('sectionTitleFont', e.target.value)}
            className="h-6 px-1 rounded border border-border bg-background text-[10px] text-foreground focus:outline-none focus:ring-1 focus:ring-ring">
            <option value="">Police</option>
            <option value="serif">Serif</option>
            <option value="monospace">Mono</option>
            <option value="cursive">Déco</option>
          </select>
          {sizeOptions.map(opt => (<button key={opt.value} type="button" onClick={() => update('sectionTitleSize', opt.value)} className={`${opt.value === '' ? 'px-1.5' : 'w-6'} h-6 rounded text-[10px] font-medium border transition-colors focus:outline-none ${(card.sectionTitleSize || '') === opt.value ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:bg-muted'}`}>{opt.label}</button>))}
          {/* B/I/C tristate: undefined=auto(global), true=on, false=off */}
          <button type="button" title={card.sectionTitleBold === undefined ? 'Auto (global)' : ''} onClick={() => { const v=card.sectionTitleBold; update('sectionTitleBold', v===undefined?true:v===true?false:undefined); }}
            className={`h-6 px-1.5 rounded border text-[10px] font-bold transition-colors focus:outline-none ${card.sectionTitleBold===true?'bg-foreground text-background border-foreground':card.sectionTitleBold===false?'border-border text-muted-foreground/50':'border-dashed border-border/60 text-muted-foreground/60 hover:bg-muted'}`}>B</button>
          <button type="button" title={card.sectionTitleItalic === undefined ? 'Auto (global)' : ''} onClick={() => { const v=card.sectionTitleItalic; update('sectionTitleItalic', v===undefined?true:v===true?false:undefined); }}
            className={`h-6 px-1.5 rounded border text-[10px] italic transition-colors focus:outline-none ${card.sectionTitleItalic===true?'bg-foreground text-background border-foreground':card.sectionTitleItalic===false?'border-border text-muted-foreground/50':'border-dashed border-border/60 text-muted-foreground/60 hover:bg-muted'}`}>I</button>
          <button type="button" title={card.sectionTitleCaps === undefined ? 'Auto (global)' : ''} onClick={() => { const v=card.sectionTitleCaps; update('sectionTitleCaps', v===undefined?true:v===true?false:undefined); }}
            className={`h-6 px-1.5 rounded border text-[10px] tracking-widest transition-colors focus:outline-none ${card.sectionTitleCaps===true?'bg-foreground text-background border-foreground':card.sectionTitleCaps===false?'border-border text-muted-foreground/50':'border-dashed border-border/60 text-muted-foreground/60 hover:bg-muted'}`}>C</button>
          <label className="flex items-center gap-1 cursor-pointer" title="Couleur du titre (vide = hérite du global)">
            <span className="text-[10px] text-muted-foreground shrink-0">A</span>
            <div className="relative w-5 h-5 rounded border border-border overflow-hidden">
              <div className="absolute inset-0" style={{ backgroundColor: card.sectionTitleColor || '' }} />
              <input type="color" value={card.sectionTitleColor || '#000000'}
                onChange={e => update('sectionTitleColor', e.target.value)}
                className="absolute inset-0 opacity-0 w-full h-full cursor-pointer" />
            </div>
            {card.sectionTitleColor && (
              <button type="button" onClick={() => update('sectionTitleColor', '')}
                className="text-[9px] text-muted-foreground/60 hover:text-destructive transition-colors focus:outline-none leading-tight">×</button>
            )}
          </label>
        </div>
      </div>
    </details>
  );
}

function TypographySection({ dealerId, displayOptions }: { dealerId: number; displayOptions?: string | null }) {
  const parsed = latestDispOptsRaw(displayOptions);
  // Per-heading keys; fall back to old globalTitleColor/globalTitleSize for existing dealers
  const [h2Color,  setH2Color]  = useState<string>(parsed.h2Color ?? parsed.globalTitleColor ?? '');
  const [h2Size,   setH2Size]   = useState<string>(parsed.h2Size  ?? parsed.globalTitleSize  ?? '');
  const [h2Bold,   setH2Bold]   = useState<boolean>(parsed.h2Bold   ?? true);
  const [h2Italic, setH2Italic] = useState<boolean>(parsed.h2Italic ?? false);
  const [h2Caps,   setH2Caps]   = useState<boolean>(parsed.h2Caps   ?? false);
  const [h3Color,  setH3Color]  = useState<string>(parsed.h3Color ?? parsed.globalTitleColor ?? '');
  const [h3Size,   setH3Size]   = useState<string>(parsed.h3Size  ?? parsed.globalTitleSize  ?? '');
  const [h3Bold,   setH3Bold]   = useState<boolean>(parsed.h3Bold   ?? true);
  const [h3Italic, setH3Italic] = useState<boolean>(parsed.h3Italic ?? false);
  const [h3Caps,   setH3Caps]   = useState<boolean>(parsed.h3Caps   ?? false);
  const [h4Color,  setH4Color]  = useState<string>(parsed.h4Color ?? parsed.globalTitleColor ?? '');
  const [h4Size,   setH4Size]   = useState<string>(parsed.h4Size  ?? parsed.globalTitleSize  ?? '');
  const [h4Bold,   setH4Bold]   = useState<boolean>(parsed.h4Bold   ?? true);
  const [h4Italic, setH4Italic] = useState<boolean>(parsed.h4Italic ?? false);
  const [h4Caps,   setH4Caps]   = useState<boolean>(parsed.h4Caps   ?? false);
  // Card titles (vehicle/blog/guide cards). Empty/undefined = follow H2 (tri-state
  // for bold/italic/caps so "not set" stays absent and the H2 fallback keeps working).
  const [cardEnabled,    setCardEnabled]    = useState<boolean>(
    parsed.cardTitleColor != null || parsed.cardTitleSize != null ||
    parsed.cardTitleBold  != null || parsed.cardTitleItalic != null || parsed.cardTitleCaps != null);
  const [cardColor,      setCardColor]      = useState<string>(parsed.cardTitleColor ?? '');
  const [cardSize,       setCardSize]       = useState<string>(parsed.cardTitleSize  ?? '');
  const [cardBold,       setCardBold]       = useState<boolean | undefined>(parsed.cardTitleBold);
  const [cardItalic,     setCardItalic]     = useState<boolean | undefined>(parsed.cardTitleItalic);
  const [cardCaps,       setCardCaps]       = useState<boolean | undefined>(parsed.cardTitleCaps);
  const [globalFontFamily, setGlobalFontFamily] = useState<string>(parsed.globalFontFamily ?? '');
  const [h2Align,  setH2Align]  = useState<string>(parsed.h2Align  ?? 'center');
  const [h3Align,  setH3Align]  = useState<string>(parsed.h3Align  ?? 'left');
  const [h4Align,  setH4Align]  = useState<string>(parsed.h4Align  ?? 'left');
  const [textColor,  setTextColor]  = useState<string>(parsed.globalTextColor ?? '');
  const [textSize,   setTextSize]   = useState<string>(parsed.globalTextSize  ?? '');
  const [textBold,   setTextBold]   = useState<boolean>(parsed.textBold   ?? false);
  const [textItalic, setTextItalic] = useState<boolean>(parsed.textItalic ?? false);
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();
  const qc = useQueryClient();

  useEffect(() => {
    const p = latestDispOptsRaw(displayOptions);
    setH2Color(p.h2Color  ?? p.globalTitleColor ?? '');
    setH2Size(p.h2Size    ?? p.globalTitleSize  ?? '');
    setH2Bold(p.h2Bold    ?? true);
    setH2Italic(p.h2Italic ?? false);
    setH2Caps(p.h2Caps    ?? false);
    setH3Color(p.h3Color  ?? p.globalTitleColor ?? '');
    setH3Size(p.h3Size    ?? p.globalTitleSize  ?? '');
    setH3Bold(p.h3Bold    ?? true);
    setH3Italic(p.h3Italic ?? false);
    setH3Caps(p.h3Caps    ?? false);
    setH4Color(p.h4Color  ?? p.globalTitleColor ?? '');
    setH4Size(p.h4Size    ?? p.globalTitleSize  ?? '');
    setH4Bold(p.h4Bold    ?? true);
    setH4Italic(p.h4Italic ?? false);
    setH4Caps(p.h4Caps    ?? false);
    setH2Align(p.h2Align  ?? 'center');
    setH3Align(p.h3Align  ?? 'left');
    setH4Align(p.h4Align  ?? 'left');
    setTextColor(p.globalTextColor ?? '');
    setTextSize(p.globalTextSize   ?? '');
    setTextBold(p.textBold   ?? false);
    setTextItalic(p.textItalic ?? false);
    setGlobalFontFamily(p.globalFontFamily ?? '');
    setCardEnabled(
      p.cardTitleColor != null || p.cardTitleSize != null ||
      p.cardTitleBold  != null || p.cardTitleItalic != null || p.cardTitleCaps != null);
    setCardColor(p.cardTitleColor ?? '');
    setCardSize(p.cardTitleSize   ?? '');
    setCardBold(p.cardTitleBold);
    setCardItalic(p.cardTitleItalic);
    setCardCaps(p.cardTitleCaps);
  }, [displayOptions]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const current = latestDispOptsRaw(displayOptions);

      // Reset ALL per-section typography overrides (size + bold/italic/caps) so the
      // global settings govern everything. Individual sections can re-override afterwards;
      // the next global save resets again.
      const resetCards = (arr: any[]) =>
        (arr || []).map((c: any) => ({
          ...c,
          titleSize: '', textSize: '',
          titleFont: '', textFont: '',
          titleColor: '', textColor: '',
          titleBold: undefined, titleItalic: undefined, titleCaps: undefined,
          textBold:  undefined, textItalic:  undefined,
          bold: undefined, italic: undefined, caps: undefined,
          subtitleFont: '', subtitleSize: '', subtitleColor: '',
          subtitleBold: undefined, subtitleItalic: undefined, subtitleCaps: undefined,
          // also clear any per-card section-header overrides
          sectionTitleSize: '', sectionTitleFont: '',
          sectionTitleBold: undefined, sectionTitleItalic: undefined,
          sectionTitleCaps: undefined, sectionTitleColor: '',
        }));

      const newOpts = JSON.stringify({
        ...current,
        h2Color:   h2Color   || undefined,
        h2Size:    h2Size    || undefined,
        h2Bold, h2Italic, h2Caps, h2Align,
        h3Color:   h3Color   || undefined,
        h3Size:    h3Size    || undefined,
        h3Bold, h3Italic, h3Caps, h3Align,
        h4Color:   h4Color   || undefined,
        h4Size:    h4Size    || undefined,
        h4Bold, h4Italic, h4Caps, h4Align,
        globalTextColor: textColor || undefined,
        globalTextSize:  textSize  || undefined,
        textBold, textItalic,
        // Card titles — only persist when the dealer enabled the row. When off, save
        // all five keys as undefined so card titles fall back to the H2 settings.
        cardTitleColor:  cardEnabled ? (cardColor || undefined) : undefined,
        cardTitleSize:   cardEnabled ? (cardSize  || undefined) : undefined,
        cardTitleBold:   cardEnabled ? cardBold   : undefined,
        cardTitleItalic: cardEnabled ? cardItalic : undefined,
        cardTitleCaps:   cardEnabled ? cardCaps   : undefined,
        globalFontFamily: globalFontFamily || undefined,
        // legacy keys cleared — per-heading keys take over
        globalTitleColor: undefined,
        globalTitleSize:  undefined,
        // reset per-section overrides
        infoCards: resetCards(current.infoCards),
        blogInfoCards: resetCards(current.blogInfoCards ?? []),
        guideInfoCards: resetCards(current.guideInfoCards ?? []),
        blogCardDefaults: { titleSize: '', textSize: '' },
        guideCardDefaults: { titleSize: '', textSize: '' },
        aproposCardDefaults: { titleSize: '', textSize: '' },
        whyTitleStyle: { ...(current.whyTitleStyle || {}), size: '', bold: undefined, italic: undefined, caps: undefined, font: '', color: '' },
        homeInfoCards: resetCards(current.homeInfoCards ?? []),
        blogTitleStyle: undefined, blogSubtitleStyle: undefined,
        guideTitleStyle: undefined, guideSubtitleStyle: undefined,
        whyTextStyle:  { ...(current.whyTextStyle  || {}), size: '', bold: undefined, italic: undefined, font: '', color: '', caps: undefined },
        whyParaStyle:  { ...(current.whyParaStyle  || {}), size: '', bold: undefined, italic: undefined, font: '', color: '', caps: undefined },
        // clear why-section heading overrides too
        whySectionBold: undefined,
        whySectionCaps: undefined,
        whySectionItalic: undefined,
        whySectionFont: '',
        whySectionSize: '',
        descriptionSize:      '',
        descriptionTitleSize: '',
        descriptionBold: undefined, descriptionItalic: undefined,
        // Reset per-section font overrides so global font family takes effect everywhere
        descriptionTitleFont: '', descriptionFont: '', descriptionSubtitleFont: '',
        descriptionTitleItalic: undefined, descriptionSubtitleItalic: undefined,
        descriptionTitleBold: undefined, descriptionTitleCaps: undefined,
        descriptionTitleColor: '', descriptionTitleAlign: undefined,
        descriptionSubtitleBold: undefined, descriptionSubtitleCaps: undefined,
        descriptionSubtitleColor: '', descriptionSubtitleAlign: undefined, descriptionSubtitleSize: '',
        sectionTitleFont: '', sectionTitleSize: '', sectionTitleColor: '',
        sectionTitleBold: undefined, sectionTitleItalic: undefined, sectionTitleCaps: undefined,
        // reset reviews + contact per-page title overrides
        reviewsTitleSize: undefined, reviewsTitleBold: undefined, reviewsTitleItalic: undefined, reviewsTitleCaps: undefined, reviewsTitleFont: undefined,
        contactTitleSize: undefined, contactTitleBold: undefined, contactTitleItalic: undefined, contactTitleCaps: undefined, contactTitleFont: undefined,
      });
      // Instant preview — broadcast before network round-trip so the storefront tab updates immediately
      postDisplayOptions(dealerId, newOpts);
      // Save dealer displayOptions
      const _uq4 = (old: any) => old ? { ...old, displayOptions: newOpts } : old; qc.setQueryData(['/api/dealers/my'], _uq4); qc.setQueryData([`/api/dealers/${dealerId}`], _uq4);
      await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: newOpts }) }));
      const _upd = (old: any) => old ? { ...old, displayOptions: newOpts } : old;
      qc.setQueryData(['/api/dealers/my'], _upd);
      qc.setQueryData([`/api/dealers/${dealerId}`], _upd);

      // Reset per-card typography on every custom page
      try {
        const pages = await customFetch<any[]>('/api/dealers/my/pages');
        await Promise.all(
          (pages || []).map(async (page: any) => {
            let parsed: any = null;
            try { parsed = JSON.parse(page.content || '{}'); } catch {}
            if (!parsed?.__infoPage || !Array.isArray(parsed.infoCards)) return;
            const updatedContent = JSON.stringify({
              ...parsed,
              infoCards: resetCards(parsed.infoCards),
            });
            await customFetch(`/api/dealers/my/pages/${page.id}`, {
              method: 'PATCH',
              body: JSON.stringify({ content: updatedContent }),
            });
          })
        );
        qc.invalidateQueries({ queryKey: ['myDealerPages'] });
        qc.invalidateQueries({ queryKey: ['dealerCustomPages', dealerId] });
      } catch { /* non-fatal — CSS injection already overrides per-card sizes */ }

      toast({ title: 'Typographie enregistrée ✓' });
    } catch { toast({ title: 'Erreur', variant: 'destructive' }); }
    finally { setSaving(false); }
  };

  const ToggleBtn = ({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) => (
    <button type="button" onClick={onClick}
      className={`w-7 h-7 rounded-lg border text-xs font-bold transition-all focus:outline-none flex items-center justify-center flex-shrink-0
        ${active ? 'border-accent bg-accent/10 text-accent' : 'border-border text-muted-foreground hover:border-accent/50'}`}>
      {children}
    </button>
  );

  const SizeChips = ({ sizes, value, onChange }: { sizes: readonly { value: string; label: string }[]; value: string; onChange: (v: string) => void }) => (
    <div className="flex gap-1.5 flex-wrap">
      <button type="button" onClick={() => onChange('')}
        className={`px-2.5 py-1 text-[11px] rounded-lg border transition-all focus:outline-none ${!value ? 'border-accent bg-accent/10 text-accent font-semibold' : 'border-border text-muted-foreground hover:border-accent/50'}`}>
        Défaut</button>
      {sizes.map(s => (
        <button key={s.value} type="button" onClick={() => onChange(s.value)}
          className={`px-2.5 py-1 text-xs rounded-lg border transition-all focus:outline-none ${value === s.value ? 'border-accent bg-accent/10 text-accent font-semibold' : 'border-border text-muted-foreground hover:border-accent/50'}`}>
          {s.label}</button>
      ))}
    </div>
  );

  const ColorPicker = ({ color, setColor, defaultHex = '#111827' }: { color: string; setColor: (v: string) => void; defaultHex?: string }) => (
    <div className="flex items-center gap-2">
      <input type="color" value={color || defaultHex} onChange={e => setColor(e.target.value)}
        className={`w-8 h-8 rounded-lg border cursor-pointer p-0.5 bg-transparent flex-shrink-0 ${color ? 'border-border' : 'border-dashed border-muted-foreground/40 opacity-50'}`} />
      <input {...plainProps} type="text" value={color} onChange={e => setColor(e.target.value)} placeholder="Défaut" maxLength={9}
        className="w-24 text-sm rounded-lg border border-border bg-background px-2 py-1 font-mono focus:outline-none focus:ring-1 focus:ring-accent" />
      {color && <button type="button" onClick={() => setColor('')} className="text-xs text-muted-foreground hover:text-foreground transition-colors focus:outline-none">Défaut</button>}
    </div>
  );

  const headings = [
    { level: 'H2', color: h2Color, setColor: setH2Color, size: h2Size, setSize: setH2Size,
      bold: h2Bold, setBold: setH2Bold, italic: h2Italic, setItalic: setH2Italic, caps: h2Caps, setCaps: setH2Caps,
      align: h2Align, setAlign: setH2Align, defaultSize: '1.5rem' },
    { level: 'H3', color: h3Color, setColor: setH3Color, size: h3Size, setSize: setH3Size,
      bold: h3Bold, setBold: setH3Bold, italic: h3Italic, setItalic: setH3Italic, caps: h3Caps, setCaps: setH3Caps,
      align: h3Align, setAlign: setH3Align, defaultSize: '1.125rem' },
    { level: 'H4', color: h4Color, setColor: setH4Color, size: h4Size, setSize: setH4Size,
      bold: h4Bold, setBold: setH4Bold, italic: h4Italic, setItalic: setH4Italic, caps: h4Caps, setCaps: setH4Caps,
      align: h4Align, setAlign: setH4Align, defaultSize: '1rem' },
  ];

  return (
    <div className="bg-card border border-border rounded-2xl p-5 space-y-5">
      {/* Per-heading rows */}
      {headings.map(h => (
        <div key={h.level}>
          <div className="flex items-center gap-2 mb-2">
            <span className="text-[11px] font-bold bg-muted text-muted-foreground px-1.5 py-0.5 rounded tracking-wide">{h.level}</span>
            <p className="text-sm font-semibold">Titres</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <ColorPicker color={h.color} setColor={h.setColor as (v: string) => void} />
            <SizeChips sizes={TITLE_SIZES} value={h.size} onChange={h.setSize as (v: string) => void} />
            <div className="flex gap-1">
              <ToggleBtn active={h.bold} onClick={() => (h.setBold as (v: boolean) => void)(!h.bold)}>
                <span className="font-extrabold">B</span>
              </ToggleBtn>
              <ToggleBtn active={h.italic} onClick={() => (h.setItalic as (v: boolean) => void)(!h.italic)}>
                <span className="italic">I</span>
              </ToggleBtn>
              <ToggleBtn active={h.caps} onClick={() => (h.setCaps as (v: boolean) => void)(!h.caps)}>
                <span className="text-[10px] tracking-wide">AA</span>
              </ToggleBtn>
            </div>
            <div className="flex gap-1">
              {(['left', 'center', 'right'] as const).map(a => (
                <ToggleBtn key={a} active={h.align === a} onClick={() => (h.setAlign as (v: string) => void)(a)}>
                  {a === 'left'   ? <AlignLeft  className="w-3 h-3" /> :
                   a === 'center' ? <AlignCenter className="w-3 h-3" /> :
                                    <AlignRight  className="w-3 h-3" />}
                </ToggleBtn>
              ))}
            </div>
          </div>
        </div>
      ))}

      {/* Card titles — optional override; otherwise follows H2 */}
      <div>
        <div className="flex items-center gap-2 mb-2">
          <span className="text-[11px] font-bold bg-muted text-muted-foreground px-1.5 py-0.5 rounded tracking-wide">Cartes</span>
          <p className="text-sm font-semibold">Titres de cartes</p>
          <label className="flex items-center gap-1.5 ml-auto text-xs text-muted-foreground cursor-pointer select-none">
            <input type="checkbox" checked={cardEnabled} onChange={e => setCardEnabled(e.target.checked)}
              className="accent-[var(--accent,#2563eb)]" />
            Personnaliser
          </label>
        </div>
        {cardEnabled ? (
          <div className="flex flex-wrap items-center gap-3">
            <ColorPicker color={cardColor} setColor={setCardColor} />
            <SizeChips sizes={TITLE_SIZES} value={cardSize} onChange={setCardSize} />
            <div className="flex gap-1">
              <ToggleBtn active={!!cardBold} onClick={() => setCardBold(v => !v)}>
                <span className="font-extrabold">B</span>
              </ToggleBtn>
              <ToggleBtn active={!!cardItalic} onClick={() => setCardItalic(v => !v)}>
                <span className="italic">I</span>
              </ToggleBtn>
              <ToggleBtn active={!!cardCaps} onClick={() => setCardCaps(v => !v)}>
                <span className="text-[10px] tracking-wide">AA</span>
              </ToggleBtn>
            </div>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">Les titres de cartes suivent les réglages H2 par défaut.</p>
        )}
      </div>

      <div className="border-t border-border/50" />

      {/* Body text */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <p className="text-sm font-semibold mb-2">Couleur du texte</p>
          <ColorPicker color={textColor} setColor={setTextColor} defaultHex="#374151" />
        </div>
        <div>
          <p className="text-sm font-semibold mb-2">Taille du texte</p>
          <SizeChips sizes={TEXT_SIZES} value={textSize} onChange={setTextSize} />
        </div>
      </div>
      <div className="flex items-center gap-2">
        <p className="text-sm text-muted-foreground">Style du texte</p>
        <div className="flex gap-1">
          <ToggleBtn active={textBold} onClick={() => setTextBold(v => !v)}>
            <span className="font-extrabold">B</span>
          </ToggleBtn>
          <ToggleBtn active={textItalic} onClick={() => setTextItalic(v => !v)}>
            <span className="italic">I</span>
          </ToggleBtn>
        </div>
      </div>

      {/* Global font family */}
      <div>
        <p className="text-sm font-semibold mb-2">Police de caractères</p>
        <div className="flex gap-1.5 flex-wrap">
          {FONT_FAMILIES.map(f => {
            if (f.google && f.value) loadGoogleFont(f.value);
            return (
              <button key={f.value} type="button"
                onClick={() => setGlobalFontFamily(f.value)}
                style={f.value ? { fontFamily: `'${f.value}', system-ui, sans-serif` } : undefined}
                className={`px-2.5 py-1 text-xs rounded-lg border transition-all focus:outline-none ${globalFontFamily === f.value ? 'border-accent bg-accent/10 text-accent font-semibold' : 'border-border text-muted-foreground hover:border-accent/50'}`}>
                {f.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Live preview */}
      <div className="p-4 rounded-xl border border-border/50 bg-muted/20 space-y-1">
        {headings.map(h => (
          <p key={h.level}
            style={{
              color: h.color || '#111827',
              fontSize: TITLE_SIZES.find(s => s.value === h.size)?.css || h.defaultSize,
              fontWeight: h.bold ? 'bold' : 'normal',
              fontStyle: h.italic ? 'italic' : 'normal',
              textTransform: h.caps ? 'uppercase' : 'none',
              textAlign: h.align as React.CSSProperties['textAlign'],
              fontFamily: globalFontFamily ? `'${globalFontFamily}', system-ui, sans-serif` : undefined,
            }}
            className="leading-snug">
            {h.level} — Titre de section
          </p>
        ))}
        <p style={{
            color: textColor || '#374151',
            fontSize: TEXT_SIZES.find(s => s.value === textSize)?.css,
            fontWeight: textBold ? 'bold' : 'normal',
            fontStyle: textItalic ? 'italic' : 'normal',
            fontFamily: globalFontFamily ? `'${globalFontFamily}', system-ui, sans-serif` : undefined,
          }}
          className="text-sm leading-relaxed pt-1">
          Voici un exemple de texte de paragraphe pour prévisualiser votre typographie globale.
        </p>
      </div>

      <div className="flex items-center gap-3 flex-wrap">
        <button type="button" onClick={handleSave} disabled={saving}
          className="flex items-center gap-2 px-4 py-2 text-sm font-semibold bg-accent text-accent-foreground rounded-xl hover:opacity-90 disabled:opacity-50 transition-opacity focus:outline-none">
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
          Enregistrer la typographie
        </button>
        {(() => {
          // Check if current local state differs from saved displayOptions
          const saved = latestDispOptsRaw(displayOptions);
          const hasChanges =
            (h2Color   || '') !== (saved.h2Color   ?? saved.globalTitleColor ?? '') ||
            (h2Size    || '') !== (saved.h2Size     ?? saved.globalTitleSize  ?? '') ||
            h2Bold    !== (saved.h2Bold    ?? true)  ||
            h2Italic  !== (saved.h2Italic  ?? false) ||
            h2Caps    !== (saved.h2Caps    ?? false)  ||
            (textColor || '') !== (saved.globalTextColor ?? '') ||
            (textSize  || '') !== (saved.globalTextSize  ?? '') ||
            (globalFontFamily || '') !== (saved.globalFontFamily ?? '');
          return hasChanges ? (
            <span className="text-xs text-amber-600 font-medium">Modifications non sauvegardées</span>
          ) : null;
        })()}
      </div>
    </div>
  );
}

// ── Social links ─────────────────────────────────────────────────────────────

const SOCIAL_PLATFORMS = [
  { id: 'instagram', label: 'Instagram',  placeholder: 'https://instagram.com/votre-page', color: '#E1306C',
    svg: 'M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z' },
  { id: 'facebook',  label: 'Facebook',   placeholder: 'https://facebook.com/votre-page', color: '#1877F2',
    svg: 'M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z' },
  { id: 'tiktok',    label: 'TikTok',     placeholder: 'https://tiktok.com/@votre-compte', color: '#000000',
    svg: 'M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z' },
  { id: 'youtube',   label: 'YouTube',    placeholder: 'https://youtube.com/@votre-chaine', color: '#FF0000',
    svg: 'M23.495 6.205a3.007 3.007 0 0 0-2.088-2.088c-1.87-.501-9.396-.501-9.396-.501s-7.507-.01-9.396.501A3.007 3.007 0 0 0 .527 6.205a31.247 31.247 0 0 0-.522 5.805 31.247 31.247 0 0 0 .522 5.783 3.007 3.007 0 0 0 2.088 2.088c1.868.502 9.396.502 9.396.502s7.506 0 9.396-.502a3.007 3.007 0 0 0 2.088-2.088 31.247 31.247 0 0 0 .5-5.783 31.247 31.247 0 0 0-.5-5.805zM9.609 15.601V8.408l6.264 3.602z' },
  { id: 'whatsapp',  label: 'WhatsApp',   placeholder: 'https://wa.me/2250700000000', color: '#25D366',
    svg: 'M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413z' },
  { id: 'twitter',   label: 'X / Twitter', placeholder: 'https://x.com/votre-compte', color: '#000000',
    svg: 'M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.744l7.73-8.835L1.254 2.25H8.08l4.713 6.231 5.45-6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z' },
  { id: 'linkedin',  label: 'LinkedIn',   placeholder: 'https://linkedin.com/company/votre-entreprise', color: '#0A66C2',
    svg: 'M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.605 0 4.276 2.372 4.276 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z' },
] as const;

function SocialLinksEditor({ dealerId, displayOptions }: { dealerId: number; displayOptions?: string | null }) {
  const parsed  = latestDispOptsRaw(displayOptions);
  const initial = (parsed.socialLinks ?? {}) as Record<string, string>;
  const [links, setLinks] = useState<Record<string, string>>(() =>
    Object.fromEntries(SOCIAL_PLATFORMS.map(p => [p.id, initial[p.id] ?? '']))
  );
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();
  const qc = useQueryClient();

  useEffect(() => {
    const p = latestDispOptsRaw(displayOptions);
    const sl = (p.socialLinks ?? {}) as Record<string, string>;
    setLinks(Object.fromEntries(SOCIAL_PLATFORMS.map(px => [px.id, sl[px.id] ?? ''])));
  }, [displayOptions]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const current = latestDispOptsRaw(displayOptions);
      const socialLinks = Object.fromEntries(Object.entries(links).filter(([, v]) => v.trim()));
      const newSocialDisp = JSON.stringify({ ...current, socialLinks });
      postDisplayOptions(dealerId, newSocialDisp);
      const _uqm = (old: any) => old ? { ...old, displayOptions: newSocialDisp } : old;
      qc.setQueryData(['/api/dealers/my'], _uqm);
      qc.setQueryData([`/api/dealers/${dealerId}`], _uqm);
      await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, {
        method: 'PATCH',
        body: JSON.stringify({ displayOptions: newSocialDisp }),
      }));
      toast({ title: 'Réseaux sociaux enregistrés ✓' });
    } catch { toast({ title: 'Erreur lors de la sauvegarde', variant: 'destructive' }); }
    finally { setSaving(false); }
  };

  return (
    <div className="bg-card border border-border rounded-2xl p-5 space-y-3">
      <p className="text-xs text-muted-foreground leading-snug">
        Ajoutez vos liens — ils apparaîtront sous forme d'icônes dans le pied de page de votre vitrine.
      </p>
      <div className="space-y-2">
        {SOCIAL_PLATFORMS.map(p => (
          <div key={p.id} className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0" style={{ backgroundColor: p.color }}>
              <svg viewBox="0 0 24 24" className="w-4 h-4 fill-white" xmlns="http://www.w3.org/2000/svg">
                <path d={p.svg} />
              </svg>
            </div>
            <div className="flex-1 min-w-0">
              <input {...plainProps}
                type="url"
                value={links[p.id] ?? ''}
                onChange={e => setLinks(l => ({ ...l, [p.id]: e.target.value }))}
                placeholder={p.placeholder}
                className="w-full text-sm rounded-lg border border-border bg-background px-3 py-1.5 focus:outline-none focus:ring-1 focus:ring-accent"
              />
            </div>
          </div>
        ))}
      </div>
      <button type="button" onClick={handleSave} disabled={saving}
        className="flex items-center gap-2 px-4 py-2 text-sm font-semibold bg-accent text-accent-foreground rounded-xl hover:opacity-90 disabled:opacity-50 transition-opacity focus:outline-none">
        {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
        Enregistrer les réseaux sociaux
      </button>
    </div>
  );
}

// ── Button theme ──────────────────────────────────────────────────────────────

function ButtonThemePicker({ dealerId, displayOptions }: { dealerId: number; displayOptions?: string | null }) {
  const parsed = latestDispOptsRaw(displayOptions);
  const [btnColor,    setBtnColor]    = useState<string>(parsed.buttonColor     ?? '#2563EB');
  const [btnText,     setBtnText]     = useState<string>(parsed.buttonTextColor ?? '#ffffff');
  const [btnShape,    setBtnShape]    = useState<string>(parsed.buttonShape     ?? 'rounded');
  const [btnSize,     setBtnSize]     = useState<string>(parsed.buttonSize      ?? 'md');
  const [btnHover,    setBtnHover]    = useState<string>(parsed.buttonHover     ?? 'lighten');
  const [saving,      setSaving]      = useState(false);
  const { toast } = useToast();
  const qc = useQueryClient();

  useEffect(() => {
    const p = latestDispOptsRaw(displayOptions);
    setBtnColor(p.buttonColor     ?? '#2563EB');
    setBtnText(p.buttonTextColor  ?? '#ffffff');
    setBtnShape(p.buttonShape     ?? 'rounded');
    setBtnSize(p.buttonSize       ?? 'md');
    setBtnHover(p.buttonHover     ?? 'lighten');
  }, [displayOptions]);

  // Broadcast live preview whenever any value changes so the storefront tab updates in real-time
  const broadcastPreview = (patch: Record<string, string>) => {
    const current = latestDispOptsRaw(displayOptions);
    const preview = JSON.stringify({ ...current, buttonColor: btnColor, buttonTextColor: btnText, buttonShape: btnShape, buttonSize: btnSize, buttonHover: btnHover, ...patch });
    postDisplayOptions(dealerId, preview);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const current = latestDispOptsRaw(displayOptions);
      const newOpts = JSON.stringify({ ...current, buttonColor: btnColor, buttonTextColor: btnText, buttonShape: btnShape, buttonSize: btnSize, buttonHover: btnHover });
      // Broadcast BEFORE the network round-trip so the storefront tab updates immediately
      postDisplayOptions(dealerId, newOpts);
      await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, {
        method: 'PATCH',
        body: JSON.stringify({ displayOptions: newOpts }),
      }));
      toast({ title: 'Thème des boutons enregistré ✓' });
    } catch { toast({ title: 'Erreur', variant: 'destructive' }); }
    finally { setSaving(false); }
  };

  const shapeInfo = BUTTON_SHAPES.find(s => s.value === btnShape) ?? BUTTON_SHAPES[0];
  const shapeRadius = shapeInfo.radius;
  const isGhost  = shapeInfo.kind === 'ghost';
  const isModern = shapeInfo.kind === 'modern';

  return (
    <div className="bg-card border border-border rounded-2xl p-5 space-y-5">
      {/* Color presets */}
      <div>
        <p className="text-xs text-muted-foreground font-semibold uppercase tracking-wide mb-2">Couleur rapide</p>
        <div className="flex flex-wrap gap-2">
          {BUTTON_COLOR_PRESETS.map(c => (
            <button
              key={c}
              type="button"
              onClick={() => setBtnColor(c)}
              title={c}
              className={`w-8 h-8 rounded-lg border-2 transition-all focus:outline-none ${btnColor === c ? 'border-foreground scale-110 shadow-md' : 'border-transparent hover:scale-105 hover:border-border'}`}
              style={{ backgroundColor: c }}
            />
          ))}
        </div>
      </div>

      {/* Color pickers */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <p className="text-sm font-semibold mb-2">Couleur du bouton CTA</p>
          <div className="flex items-center gap-2">
            <input type="color" value={btnColor} onChange={e => setBtnColor(e.target.value)}
              className="w-10 h-10 rounded-xl border border-border cursor-pointer p-0.5 bg-transparent flex-shrink-0" />
            <input {...plainProps} type="text" value={btnColor} onChange={e => setBtnColor(e.target.value)}
              className="w-24 text-sm rounded-lg border border-border bg-background px-2 py-1.5 font-mono focus:outline-none focus:ring-1 focus:ring-accent" />
          </div>
        </div>
        <div>
          <p className="text-sm font-semibold mb-2">Texte du bouton CTA</p>
          <div className="flex items-center gap-2">
            <input type="color" value={btnText} onChange={e => setBtnText(e.target.value)}
              className="w-10 h-10 rounded-xl border border-border cursor-pointer p-0.5 bg-transparent flex-shrink-0" />
            <input {...proseProps} type="text" value={btnText} onChange={e => setBtnText(e.target.value)}
              className="w-24 text-sm rounded-lg border border-border bg-background px-2 py-1.5 font-mono focus:outline-none focus:ring-1 focus:ring-accent" />
          </div>
        </div>
      </div>

      {/* Shape / style selector */}
      <div>
        <p className="text-sm font-semibold mb-2">Style</p>
        <div className="flex flex-wrap gap-2">
          {BUTTON_SHAPES.map(s => {
            const active = btnShape === s.value;
            const base = `text-sm transition-all focus:outline-none `;
            if (s.kind === 'ghost') return (
              <button key={s.value} type="button" onClick={() => setBtnShape(s.value)}
                className={`${base} px-3 py-1.5 border-b-2 ${active ? 'border-accent text-accent font-semibold' : 'border-transparent text-muted-foreground hover:text-foreground'}`}>
                Texte <span className="ml-0.5">→</span>
              </button>
            );
            if (s.kind === 'modern') return (
              <button key={s.value} type="button" onClick={() => setBtnShape(s.value)}
                className={`${base} px-3 py-1.5 border-2 rounded-full flex items-center gap-1.5 ${active ? 'border-accent text-accent font-semibold' : 'border-border text-muted-foreground hover:border-accent/50'}`}>
                Moderne <span className="w-4 h-4 rounded-full border border-current flex items-center justify-center text-[10px]">↗</span>
              </button>
            );
            return (
              <button key={s.value} type="button" onClick={() => setBtnShape(s.value)}
                className={`${base} px-4 py-1.5 border ${active ? 'border-accent bg-accent/10 text-accent font-semibold' : 'border-border text-muted-foreground hover:border-accent/50'}`}
                style={{ borderRadius: s.radius }}>
                {s.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Size picker */}
      <div>
        <p className="text-sm font-semibold mb-2">Taille</p>
        <div className="flex gap-2">
          {([{ v: 'sm', label: 'Petit' }, { v: 'md', label: 'Moyen' }, { v: 'lg', label: 'Grand' }] as const).map(({ v, label }) => (
            <button key={v} type="button" onClick={() => setBtnSize(v)}
              className={`px-3 py-1.5 text-xs font-medium border rounded-lg transition-colors focus:outline-none ${btnSize === v ? 'bg-foreground text-background border-foreground' : 'border-border text-muted-foreground hover:border-foreground/40'}`}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Hover effect picker — each button demonstrates its own effect */}
      <div>
        <p className="text-sm font-semibold mb-2">Effet au survol</p>
        <div className="flex flex-wrap gap-2">
          {([
            { v: 'lighten', label: 'Éclaircir', desc: 'S\'estompe légèrement',  selfHover: 'hover:opacity-75 transition-opacity duration-200' },
            { v: 'lift',    label: 'Élever',    desc: 'Monte avec une ombre',   selfHover: 'hover:-translate-y-1 hover:shadow-md transition-all duration-200' },
            { v: 'grow',    label: 'Grossir',   desc: 'S\'agrandit légèrement', selfHover: 'hover:scale-105 transition-transform duration-200' },
          ] as const).map(({ v, label, desc, selfHover }) => (
            <button key={v} type="button" onClick={() => setBtnHover(v)}
              className={`px-3 py-1.5 text-xs font-medium border rounded-lg focus:outline-none flex flex-col items-start ${selfHover} ${btnHover === v ? 'bg-foreground text-background border-foreground' : 'border-border text-muted-foreground'}`}>
              <span>{label}</span>
              <span className={`text-[10px] mt-0.5 ${btnHover === v ? 'opacity-60' : 'opacity-50'}`}>{desc}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Live preview */}
      {(() => {
        const szCls = btnSize === 'sm' ? 'px-3 py-1.5 text-xs' : btnSize === 'lg' ? 'px-6 py-3 text-base' : 'px-4 py-2 text-sm';
        const szClsSec = btnSize === 'sm' ? 'px-2.5 py-1 text-xs' : btnSize === 'lg' ? 'px-5 py-2.5 text-sm' : 'px-3.5 py-1.5 text-sm';
        const hov = btnHover === 'lift' ? 'hover:-translate-y-1 hover:shadow-md transition-all duration-200'
                  : btnHover === 'grow' ? 'hover:scale-105 transition-transform duration-200'
                  : 'hover:opacity-75 transition-opacity duration-200';
        return (
          <div className="p-4 rounded-xl border border-border/50 bg-muted/20 flex items-center gap-5 flex-wrap">
            {isGhost ? (
              <>
                <button type="button" style={{ color: btnColor }} className={`${szCls} ${hov} font-semibold flex items-center gap-1.5 bg-transparent border-none p-0`}>
                  Voir les annonces <span className="leading-none">→</span>
                </button>
                <button type="button" style={{ color: btnColor }} className={`${szClsSec} ${hov} font-medium flex items-center gap-1.5 bg-transparent border-none p-0 opacity-75`}>
                  Prendre RDV <span className="leading-none">→</span>
                </button>
              </>
            ) : isModern ? (
              <>
                <button type="button" style={{ color: btnColor, borderColor: btnColor, borderRadius: '9999px' }} className={`${szCls} ${hov} font-semibold border-2 bg-transparent flex items-center gap-2`}>
                  Voir les annonces
                  <span className="w-5 h-5 rounded-full border border-current flex items-center justify-center text-[11px]">↗</span>
                </button>
                <button type="button" style={{ color: btnColor, borderColor: btnColor, borderRadius: '9999px' }} className={`${szClsSec} ${hov} font-medium border-2 bg-transparent flex items-center gap-1.5 opacity-75`}>
                  Prendre RDV
                  <span className="w-4 h-4 rounded-full border border-current flex items-center justify-center text-[10px]">↗</span>
                </button>
              </>
            ) : (
              <>
                <button type="button" style={{ backgroundColor: btnColor, color: btnText, borderRadius: shapeRadius }} className={`${szCls} ${hov} font-semibold shadow-sm`}>
                  Voir les annonces
                </button>
                <button type="button" style={{ backgroundColor: btnColor, color: btnText, borderRadius: shapeRadius, opacity: 0.75 }} className={`${szClsSec} ${hov} font-medium shadow-sm`}>
                  Prendre RDV
                </button>
              </>
            )}
            <span className="text-xs text-muted-foreground ml-auto italic">Aperçu</span>
          </div>
        );
      })()}

      <button type="button" onClick={handleSave} disabled={saving}
        className="flex items-center gap-2 px-4 py-2 text-sm font-semibold bg-accent text-accent-foreground rounded-xl hover:opacity-90 disabled:opacity-50 transition-opacity focus:outline-none">
        {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
        Enregistrer le thème
      </button>
    </div>
  );
}

// ── Pages editor ──────────────────────────────────────────────────────────────

type ListingsColumns = '1' | '2' | '3' | '4';
type ListingsMode    = 'grid' | 'carousel';
type ListingsRows    = 'all' | '1' | '2';

const COLUMN_OPTIONS: { value: ListingsColumns; label: string; preview: React.ReactNode }[] = [
  { value: '1', label: '1 col.', preview: <div className="grid grid-cols-1 gap-0.5 w-full">{[0].map(i => <div key={i} className="h-4 rounded-sm bg-current opacity-60" />)}</div> },
  { value: '2', label: '2 col.', preview: <div className="grid grid-cols-2 gap-0.5 w-full">{[0,1].map(i => <div key={i} className="h-4 rounded-sm bg-current opacity-60" />)}</div> },
  { value: '3', label: '3 col.', preview: <div className="grid grid-cols-3 gap-0.5 w-full">{[0,1,2].map(i => <div key={i} className="h-4 rounded-sm bg-current opacity-60" />)}</div> },
  { value: '4', label: '4 col.', preview: <div className="grid grid-cols-4 gap-0.5 w-full">{[0,1,2,3].map(i => <div key={i} className="h-4 rounded-sm bg-current opacity-60" />)}</div> },
];

const MODE_OPTIONS: { value: ListingsMode; label: string; preview: React.ReactNode }[] = [
  { value: 'grid',     label: 'Grille',    preview: <div className="grid grid-cols-3 gap-0.5 w-full">{[0,1,2].map(i => <div key={i} className="h-4 rounded-sm bg-current opacity-60" />)}</div> },
  { value: 'carousel', label: 'Carrousel', preview: <div className="flex gap-0.5 w-full items-center"><div className="w-2 h-3 rounded-sm bg-current opacity-40 flex-shrink-0" /><div className="flex-1 h-4 rounded-sm bg-current opacity-80" /><div className="w-2 h-3 rounded-sm bg-current opacity-40 flex-shrink-0" /><ChevronRight className="w-2.5 h-2.5 flex-shrink-0 ml-0.5" style={{opacity:0.6}} /></div> },
];

const ROW_OPTIONS: { value: ListingsRows; label: string }[] = [
  { value: 'all', label: 'Toutes' },
  { value: '1',   label: '1 ligne' },
  { value: '2',   label: '2 lignes' },
];

const SYSTEM_PAGES: { label: string; tab: string; desc: string; editSection: Section | null; inlineEdit?: boolean }[] = [
  { label: 'Home',          tab: 'annonces',  desc: 'Page d\'accueil de votre vitrine.',                  editSection: null, inlineEdit: true },
  { label: 'Nos véhicules', tab: 'vehicules', desc: 'Catalogue complet avec filtres par marque et budget.', editSection: null, inlineEdit: true },
  { label: 'À propos',      tab: 'apropos',   desc: 'Présentation de votre concession.',                  editSection: null, inlineEdit: true },
  { label: 'Contact',  tab: 'contact',  desc: 'Coordonnées et formulaire de contact.',     editSection: null, inlineEdit: true },
  { label: 'Avis',     tab: 'avis',     desc: 'Avis clients laissés sur votre vitrine.',   editSection: null, inlineEdit: true },
  { label: 'Blog',     tab: 'blog',     desc: 'Articles publiés sur votre vitrine.',          editSection: null, inlineEdit: true },
  { label: 'Guide',    tab: 'guide',    desc: 'Guides et conseils pour vos acheteurs.',       editSection: null, inlineEdit: true },
];

function slugify(s: string) {
  return s.toLowerCase().trim()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

// ── Banner migration utility (Task #227) ─────────────────────────────────────
function migratePageBanners(
  pageBanners: Record<string, any>,
  oldSlug: string,
  newSlug: string
): Record<string, any> {
  if (oldSlug === newSlug || !pageBanners[oldSlug]) return pageBanners;
  const updated = { ...pageBanners };
  updated[newSlug] = updated[oldSlug];
  delete updated[oldSlug];
  return updated;
}

// ── Info Page Block Editor ────────────────────────────────────────────────────

type InfoBlock =
  | { id: string; type: 'text';    title?: string; text: string; size?: string; titleBold?: boolean; titleCaps?: boolean; titleFont?: string; titleSize?: string }
  | { id: string; type: 'card-sm'; icon?: string; title: string; text?: string; titleBold?: boolean; titleCaps?: boolean; titleFont?: string; titleSize?: string }
  | { id: string; type: 'card-lg'; image?: string; title: string; text?: string; cta?: string; ctaUrl?: string; titleBold?: boolean; titleCaps?: boolean; titleFont?: string; titleSize?: string };

const INFO_TEXT_SIZES = [
  { label: 'Défaut', value: '' }, { label: 'XS', value: 'xs' }, { label: 'S', value: 'sm' }, { label: 'M', value: 'base' },
  { label: 'L', value: 'lg' }, { label: 'XL', value: 'xl' },
];
// Title-size chips use the WIDENED title scale (sm:0.875 base:1.125 lg:1.5 xl:2 2xl:2.75)
// via the storefront _sM map, matching the global TITLE_SIZES vocabulary.
const INFO_TITLE_SIZES_MOD = [
  { label: 'Défaut', value: '' }, { label: 'XS', value: 'sm' }, { label: 'S', value: 'base' }, { label: 'M', value: 'lg' },
  { label: 'L', value: 'xl' }, { label: 'XL', value: '2xl' }, { label: '2XL', value: '3xl' }, { label: '3XL', value: '4xl' },
];

function InfoPageBlockEditor({
  pageId, dealerId, initialContent = '', pageTitle = '', onSaved, onCancel,
  displayOptions, primaryColor,
}: {
  pageId?: number; dealerId: number; initialContent?: string; pageTitle?: string;
  onSaved: () => void; onCancel: () => void;
  displayOptions?: string | null;
  primaryColor?: string | null;
}) {
  const { toast } = useToast();
  const qc = useQueryClient();

  const parsed = React.useMemo(() => { try { return JSON.parse(initialContent || '{}'); } catch { return {}; } }, [initialContent]);

  // Page title
  const [title, setTitle] = useState(pageTitle);
  const [titleBold, setTitleBold] = useState<boolean>(parsed.titleBold ?? true);
  const [titleCaps, setTitleCaps] = useState<boolean>(parsed.titleCaps ?? false);

  // Description section
  const [descTitle, setDescTitle] = useState<string>(parsed.descTitle ?? '');
  const [descTitleBold, setDescTitleBold] = useState<boolean>(parsed.descTitleBold ?? true);
  const [descTitleCaps, setDescTitleCaps] = useState<boolean>(parsed.descTitleCaps ?? true);
  const [descTitleSize, setDescTitleSize] = useState<string>(parsed.descTitleSize ?? '');
  const [descTitleFont, setDescTitleFont] = useState<string>(parsed.descTitleFont ?? '');
  const [descSubtitle, setDescSubtitle] = useState<string>(parsed.descSubtitle ?? '');
  const [descSubtitleBold, setDescSubtitleBold] = useState<boolean>(parsed.descSubtitleBold ?? true);
  const [descSubtitleCaps, setDescSubtitleCaps] = useState<boolean>(parsed.descSubtitleCaps ?? false);
  const [aboutText, setAboutText] = useState<string>(parsed.description ?? '');
  const [descSize, setDescSize] = useState<string>(parsed.descSize ?? '');
  const [descFont, setDescFont] = useState<string>(parsed.descFont ?? '');

  // Info cards
  type PageInfoCard = { _id: number; icon: string; subtitleIcon: string; title: string; subtitle: string; text: string; cta: string; ctaUrl: string; ctaBtnSize: string; ctaBg: string; ctaAlign: string; size: 'sm' | 'lg' | 'banner-md' | 'banner' | 'vertical-lg' | 'vertical-md' | 'divider' | 'faq' | string; bgColor?: string; faqTextColor?: string; faqTitleColor?: string; faqBodyColor?: string; titleSize: string; textSize: string; titleFont: string; textFont: string; titleBold?: boolean; titleCaps?: boolean; subtitleBold?: boolean; subtitleCaps?: boolean; image: string; shadow: boolean; sectionTitleIcon?: string };
  const [cards, setCards] = useState<PageInfoCard[]>(() =>
    ((Array.isArray(parsed.infoCards) ? parsed.infoCards : []) as any).map((x: any, i: number) => ({ ...x, _id: i }))
  );
  const nextCardId = useRef(cards.length);
  const [openIconPicker, setOpenIconPicker] = useState<number | null>(null);
  const [uploadingIconId, setUploadingIconId] = useState<number | null>(null);
  const [uploadingBannerId, setUploadingBannerId] = useState<number | null>(null);
  const iconUploadRef = useRef<HTMLInputElement>(null);
  const bannerUploadRef = useRef<HTMLInputElement>(null);
  const uploadingIconTarget = useRef<number | null>(null);
  const uploadingBannerTarget = useRef<number | null>(null);
  const [openSubtitleIconPicker, setOpenSubtitleIconPicker] = useState<number | null>(null);
  const subtitleIconUploadRef = useRef<HTMLInputElement>(null);
  const uploadingSubtitleIconTarget = useRef<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [cardCtaLinkModes, setCardCtaLinkModes] = useState<Record<number, 'page' | 'external'>>({});
  const { data: customPages } = useQuery<any[]>({
    queryKey: ['myDealerPages'],
    queryFn: () => customFetch('/api/dealers/my/pages'),
  });

  // Compute global icon preview style so the editor matches the storefront appearance
  const icoPreview = React.useMemo(() => {
    const _H2D: Record<string, [number, string, number]> = { sm: [36, 'w-4 h-4', 8], md: [48, 'w-6 h-6', 10], lg: [56, 'w-7 h-7', 12] };
    try {
      const p = latestDispOptsRaw(displayOptions);
      const bg: string = String(p.iconBgColor ?? '');
      const fg: string = String(p.iconFgColor ?? '');
      const sz: string = String(p.iconSizeH2 ?? 'md');
      const resolvedBg = bg === 'accent' ? (primaryColor || '#2563eb') : bg;
      const d = _H2D[sz] ?? _H2D.md;
      const boxStyle: React.CSSProperties = { width: d[0], height: d[0], borderRadius: d[2], display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, ...(resolvedBg ? { backgroundColor: resolvedBg } : {}), ...(fg ? { color: fg } : {}) };
      return { boxStyle, cls: (!resolvedBg && !fg) ? 'bg-muted text-muted-foreground' : '', icnCls: d[1] };
    } catch {
      return { boxStyle: { width: 48, height: 48, borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 } as React.CSSProperties, cls: 'bg-muted text-muted-foreground', icnCls: 'w-6 h-6' };
    }
  }, [displayOptions, primaryColor]);

  const addCard    = () => setCards(prev => [...prev, { _id: nextCardId.current++, icon: 'Star', subtitleIcon: '', title: '', subtitle: '', text: '', cta: '', ctaUrl: '', ctaBtnSize: 'md', ctaBg: '', ctaAlign: 'left', size: 'lg',      titleSize: '', textSize: '', titleFont: '', textFont: '', titleBold: undefined, titleCaps: undefined, subtitleBold: undefined, subtitleCaps: undefined, image: '', shadow: false }]);
  const addDivider = () => setCards(prev => [...prev, { _id: nextCardId.current++, icon: '',     subtitleIcon: '', title: '', subtitle: '', text: '', cta: '', ctaUrl: '', ctaBtnSize: 'md', ctaBg: '', ctaAlign: 'left', size: 'divider', titleSize: '', textSize: '', titleFont: '', textFont: '', titleBold: undefined, titleCaps: undefined, subtitleBold: undefined, subtitleCaps: undefined, image: '', shadow: false }]);
  const addTestimonial = () => setCards(prev => [...prev, { _id: nextCardId.current++, icon: '5', subtitleIcon: '', title: 'Client satisfait', subtitle: 'Achat vérifié', text: 'Service impeccable, je recommande vivement cette concession.', cta: '', ctaUrl: '', ctaBtnSize: 'md', ctaBg: '', ctaAlign: 'left', size: 'testimonial', titleSize: '', textSize: '', titleFont: '', textFont: '', titleBold: true, titleCaps: false, subtitleBold: false, subtitleCaps: false, image: '', shadow: false }]);
  const addFaq        = () => setCards(prev => [...prev, { _id: nextCardId.current++, icon: '', subtitleIcon: '', title: 'Question fréquente ?', subtitle: '', text: 'Réponse détaillée ici.', cta: '', ctaUrl: '', ctaBtnSize: 'md', ctaBg: '', ctaAlign: 'left', size: 'faq', bgColor: '', faqTextColor: '', faqTitleColor: '', faqBodyColor: '', titleSize: '', textSize: '', titleFont: '', textFont: '', titleBold: true, titleCaps: false, subtitleBold: false, subtitleCaps: false, image: '', shadow: false }]);
  const updateCard = (id: number, field: string, value: string | boolean) => setCards(prev => prev.map(c => c._id === id ? { ...c, [field]: value } : c));
  const removeCard = (id: number) => setCards(prev => prev.filter(c => c._id !== id));
  const handleCardDragEnd = (event: any) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setCards(prev => {
      const oldIdx = prev.findIndex(c => c._id === (active.id as number));
      const newIdx = prev.findIndex(c => c._id === (over.id  as number));
      return oldIdx >= 0 && newIdx >= 0 ? arrayMove(prev, oldIdx, newIdx) : prev;
    });
  };

  const handleIconUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file || uploadingIconTarget.current === null) return;
    const id = uploadingIconTarget.current; setUploadingIconId(id);
    try { const url = await uploadImage(file, localStorage.getItem('automoto_token')); updateCard(id, 'icon', url); }
    catch { toast({ title: 'Erreur upload', variant: 'destructive' }); }
    setUploadingIconId(null); uploadingIconTarget.current = null;
  };
  const handleBannerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file || uploadingBannerTarget.current === null) return;
    const id = uploadingBannerTarget.current; setUploadingBannerId(id);
    try { const url = await uploadImage(file, localStorage.getItem('automoto_token')); updateCard(id, 'image', url); }
    catch { toast({ title: 'Erreur upload', variant: 'destructive' }); }
    setUploadingBannerId(null); uploadingBannerTarget.current = null;
  };

  const handleSubtitleIconUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file || uploadingSubtitleIconTarget.current === null) return;
    const id = uploadingSubtitleIconTarget.current; uploadingSubtitleIconTarget.current = null;
    try { const url = await uploadImage(file, localStorage.getItem('automoto_token')); updateCard(id, 'subtitleIcon', url); }
    catch { toast({ title: 'Erreur upload', variant: 'destructive' }); }
  };

  const save = async () => {
    if (!title.trim()) return;
    setSaving(true);
    try {
      const st = title.trim();
      const saveTitle = st.charAt(0).toUpperCase() + st.slice(1);
      const cleanCards = cards.map(({ _id, ...rest }) => rest);
      const content = JSON.stringify({ __infoPage: true, titleBold, titleCaps, descTitle, descTitleBold, descTitleCaps, descTitleSize, descTitleFont, descSubtitle, descSubtitleBold, descSubtitleCaps, description: aboutText, descSize, descFont, infoCards: cleanCards });
      const newSlug = slugify(title);
      const oldSlug = slugify(pageTitle);
      if (pageId) {
        await customFetch(`/api/dealers/my/pages/${pageId}`, { method: 'PATCH', body: JSON.stringify({ title: saveTitle, content, slug: newSlug }) });
        // Migrate per-page banner key if slug changed (Task #227)
        if (newSlug !== oldSlug && displayOptions) {
          try {
            const cur = latestDispOptsRaw(displayOptions);
            const migratedBanners = migratePageBanners(cur.pageBanners ?? {}, oldSlug, newSlug);
            if (migratedBanners !== (cur.pageBanners ?? {})) {
              const migOpts = JSON.stringify({ ...cur, pageBanners: migratedBanners });
              postDisplayOptions(dealerId, migOpts);
              const _uq5 = (old: any) => old ? { ...old, displayOptions: migOpts } : old; qc.setQueryData(['/api/dealers/my'], _uq5); qc.setQueryData([`/api/dealers/${dealerId}`], _uq5);
              await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: migOpts }) }));
            }
          } catch { /* non-fatal — banner stays under old key */ }
        }
        toast({ title: 'Page enregistrée ✓' });
      } else {
        await customFetch('/api/dealers/my/pages', { method: 'POST', body: JSON.stringify({ title: saveTitle, content, slug: newSlug }) });
        toast({ title: 'Page créée ✓' });
      }
      await Promise.all([qc.invalidateQueries({ queryKey: ['myDealerPages'] }), qc.invalidateQueries({ queryKey: ['dealerCustomPages'] })]);
      onSaved();
    } catch { toast({ title: 'Erreur', variant: 'destructive' }); }
    setSaving(false);
  };

  return (
    <div className="bg-card border border-accent/30 rounded-2xl p-4 space-y-3">
      <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" ref={iconUploadRef} className="hidden" onChange={handleIconUpload} />
      <input type="file" accept="image/png,image/jpeg,image/webp" ref={bannerUploadRef} className="hidden" onChange={handleBannerUpload} />
      <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" ref={subtitleIconUploadRef} className="hidden" onChange={handleSubtitleIconUpload} />

      {/* SEO section */}
      <div className="bg-muted/40 border border-border/60 rounded-xl p-3 space-y-2.5">
        <div>
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide flex items-center gap-1.5 mb-0.5">
            <svg xmlns="http://www.w3.org/2000/svg" className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
            Contenu SEO
          </p>
          <p className="text-[11px] text-muted-foreground">Non affiché sur la vitrine — indexé par les moteurs de recherche uniquement.</p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground mb-1">Titre de la page <span className="text-destructive font-medium">*</span> <span className="opacity-60">(balise &lt;title&gt;)</span></p>
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground w-7 shrink-0">H1</span>
            <button type="button" title="Gras" onClick={() => setTitleBold(v => !v)}
              className={`w-6 h-6 rounded text-xs font-bold flex items-center justify-center focus:outline-none transition-colors shrink-0 ${titleBold ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted'}`}>B</button>
            <button type="button" title="Majuscules" onClick={() => setTitleCaps(v => !v)}
              className={`px-1.5 h-6 rounded text-[10px] font-medium flex items-center justify-center focus:outline-none transition-colors shrink-0 ${titleCaps ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted'}`}>AA</button>
            <Input value={title} onChange={e => setTitle(e.target.value)} autoFocus autoCapitalize="sentences" className={`text-sm bg-background flex-1 ${!title.trim() ? 'ring-2 ring-destructive/40 border-destructive/40' : ''}`} placeholder="Ex : Nos services de révision auto" />
          </div>
          {!title.trim() && <p className="text-[11px] text-destructive mt-1">Requis — sans titre la page ne peut pas être enregistrée.</p>}
        </div>
        <div>
          <p className="text-xs text-muted-foreground mb-1">Description <span className="opacity-60">(meta description · 120–160 caractères recommandés)</span></p>
          <textarea className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-accent/40"
            rows={3} autoCapitalize="sentences" spellCheck={true} autoCorrect="on" placeholder="Décrivez le contenu de cette page en 1–2 phrases…"
            value={aboutText} onChange={e => setAboutText(e.target.value)} />
        </div>
      </div>

      {/* Fiches informatives */}
      <div className="border-t border-border/60 pt-3 space-y-3">
        <div className="flex items-center justify-between">
          <p className="text-sm font-medium flex items-center gap-2">
            <LayoutDashboard className="w-4 h-4 text-muted-foreground" />Fiches informatives
          </p>
          <div className="flex items-center gap-2">
            <button type="button" onClick={addCard}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-border text-xs text-muted-foreground hover:bg-muted hover:text-foreground transition-colors focus:outline-none">
              <Plus className="w-3.5 h-3.5" />Ajouter une fiche
            </button>
            <button type="button" onClick={addDivider}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-dashed border-border text-xs text-muted-foreground hover:bg-muted hover:text-foreground transition-colors focus:outline-none"
              title="Insérer un séparateur de section">
              <span className="text-sm leading-none font-bold tracking-widest select-none">—</span>Séparateur
            </button>
            <button type="button" onClick={addTestimonial}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-border text-xs text-muted-foreground hover:bg-muted hover:text-foreground transition-colors focus:outline-none"
              title="Ajouter un avis client">
              <Star className="w-3.5 h-3.5" />Témoignage
            </button>
            <button type="button" onClick={addFaq}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-border text-xs text-muted-foreground hover:bg-muted hover:text-foreground transition-colors focus:outline-none"
              title="Ajouter un accordéon Q&A">
              <HelpCircle className="w-3.5 h-3.5" />Q&A
            </button>
          </div>
        </div>
        <CardOrderPanel cards={cards} onDragEnd={handleCardDragEnd} />
        <div>
          <div>
            <div className="space-y-2">
              {cards.map((card) => {
                if (card.size === 'divider') {
                  return (
                    <div key={card._id}>
                      <div className="flex items-center gap-2 py-1">
                        <div className="flex-1 flex items-center gap-2">
                          <div className="flex-1 h-0.5 bg-red-500 rounded-full" />
                          <span className="text-[10px] text-red-500 font-semibold whitespace-nowrap shrink-0 select-none">Séparateur</span>
                          <div className="flex-1 h-0.5 bg-red-500 rounded-full" />
                        </div>
                        <button type="button" onClick={() => removeCard(card._id)}
                          className="w-6 h-6 flex items-center justify-center rounded text-muted-foreground hover:bg-destructive/10 hover:text-destructive focus:outline-none transition-colors">
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                }
                return (
                <div key={card._id}>
                <div className={`flex gap-2 items-start bg-card border border-border rounded-xl p-3 ${card.size === 'banner' || card.size === 'banner-md' || card.size === 'vertical-lg' || card.size === 'vertical-md' ? 'flex-col' : ''}`}>
              {(card.size === 'banner' || card.size === 'banner-md' || card.size === 'vertical-lg' || card.size === 'vertical-md') && (
                <div className="w-full">
                  <div className="relative w-full h-28 rounded-lg overflow-hidden border border-dashed border-border bg-muted/40 flex items-center justify-center cursor-pointer group"
                    onClick={() => { uploadingBannerTarget.current = card._id; bannerUploadRef.current?.click(); }}>
                    {card.image
                      ? <img src={card.image} className="absolute inset-0 w-full h-full object-cover rounded-lg" alt="" />
                      : <div className="flex flex-col items-center gap-1 text-muted-foreground"><Upload className="w-5 h-5" /><span className="text-xs">Photo de la carte</span></div>}
                    <div className="absolute inset-0 bg-black/15 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity rounded-lg">
                      <span className="text-white text-xs font-medium flex items-center gap-1 bg-black/40 px-2 py-1 rounded-full"><Upload className="w-3.5 h-3.5" />Changer</span>
                    </div>
                    {card.image && <div className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-green-500 flex items-center justify-center opacity-0 group-hover:opacity-0 pointer-events-none" style={{ opacity: 1 }}><svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 12 12"><path d="M2 6l3 3 5-5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg></div>}
                  </div>
                  {card.image && (
                    <button type="button" onClick={() => updateCard(card._id, 'image', '')}
                      className="mt-1 text-xs text-muted-foreground hover:text-destructive transition-colors focus:outline-none">
                      Supprimer la photo
                    </button>
                  )}
                </div>
              )}
              <div className="flex-1 min-w-0 space-y-1.5">
                {card.size !== 'divider' && (
                  <SectionTitleFields card={card} sizeOptions={INFO_TITLE_SIZES_MOD}
                    update={(field, value) => updateCard(card._id, field, value as any)} />
                )}
                {card.size === 'faq' ? (
                  <div className="space-y-1.5">
                    <Input value={card.title} onChange={e => updateCard(card._id, 'title', e.target.value)}
                      autoCapitalize="sentences" spellCheck={true} autoCorrect="on" placeholder="Question" className="text-sm h-8" />
                    <textarea value={card.text} onChange={e => updateCard(card._id, 'text', e.target.value)}
                      autoCapitalize="sentences" spellCheck autoCorrect="on" placeholder="Réponse" rows={3}
                      className="w-full text-sm rounded-md border border-input bg-background px-3 py-1.5 resize-none focus:outline-none focus:ring-1 focus:ring-ring" />
                    <div className="flex items-center gap-3 flex-wrap pt-0.5">
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <span className="text-[10px] text-muted-foreground shrink-0">Fond :</span>
                        <div className="relative w-6 h-6 rounded-md border border-border overflow-hidden">
                          <div className="absolute inset-0" style={{ backgroundColor: card.bgColor || '#ffffff' }} />
                          <input type="color" value={card.bgColor || '#ffffff'}
                            onChange={e => updateCard(card._id, 'bgColor', e.target.value)}
                            className="absolute inset-0 opacity-0 w-full h-full cursor-pointer" />
                        </div>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <span className="text-[10px] text-muted-foreground shrink-0">Flèche :</span>
                        <div className="relative w-6 h-6 rounded-md border border-border overflow-hidden">
                          <div className="absolute inset-0" style={{ backgroundColor: card.faqTextColor || '#374151' }} />
                          <input type="color" value={card.faqTextColor || '#374151'}
                            onChange={e => updateCard(card._id, 'faqTextColor', e.target.value)}
                            className="absolute inset-0 opacity-0 w-full h-full cursor-pointer" />
                        </div>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <span className="text-[10px] text-muted-foreground shrink-0">Question :</span>
                        <div className="relative w-6 h-6 rounded-md border border-border overflow-hidden">
                          <div className="absolute inset-0" style={{ backgroundColor: card.faqTitleColor || '#111827' }} />
                          <input type="color" value={card.faqTitleColor || '#111827'}
                            onChange={e => updateCard(card._id, 'faqTitleColor', e.target.value)}
                            className="absolute inset-0 opacity-0 w-full h-full cursor-pointer" />
                        </div>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <span className="text-[10px] text-muted-foreground shrink-0">Réponse :</span>
                        <div className="relative w-6 h-6 rounded-md border border-border overflow-hidden">
                          <div className="absolute inset-0" style={{ backgroundColor: card.faqBodyColor || '#374151' }} />
                          <input type="color" value={card.faqBodyColor || '#374151'}
                            onChange={e => updateCard(card._id, 'faqBodyColor', e.target.value)}
                            className="absolute inset-0 opacity-0 w-full h-full cursor-pointer" />
                        </div>
                      </label>
                       <label className="flex items-center gap-1.5">
                         <span className="text-[10px] text-muted-foreground shrink-0">Police :</span>
                         <select value={card.textFont || ''}
                           onChange={e => { updateCard(card._id, 'textFont', e.target.value); updateCard(card._id, 'titleFont', e.target.value); }}
                           className="h-6 px-1 rounded border border-border bg-background text-[10px] text-foreground focus:outline-none focus:ring-1 focus:ring-ring">
                           <option value="">Défaut</option>
                           <option value="serif">Serif</option>
                           <option value="monospace">Mono</option>
                           <option value="cursive">Déco</option>
                         </select>
                       </label>
                    </div>
                  </div>
                ) : card.size !== 'sm' ? (
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2">
                      <div className="relative shrink-0">
                      <button type="button"
                        onClick={() => setOpenIconPicker(openIconPicker === card._id ? null : card._id)}
                        title="Cliquer pour changer — couleur et taille définies dans Logo et thème → Icônes"
                        className={`rounded-xl ${icoPreview.cls} hover:ring-2 hover:ring-accent/40 focus:outline-none focus:ring-2 focus:ring-accent/40 shrink-0 transition-all`}
                        style={icoPreview.boxStyle}>
                        {card.icon ? <WhyIcon name={card.icon} className={icoPreview.icnCls} /> : <Search className="w-4 h-4 opacity-40" />}
                      </button>
                      {openIconPicker === card._id && (
                        <div className="absolute z-20 top-full left-0 mt-1 bg-card border border-border rounded-xl p-2 shadow-lg w-[164px]">
                          <div className="grid grid-cols-5 gap-1">
                            {WHY_ICON_OPTIONS.map(opt => (
                              <button key={opt.name} type="button"
                                onClick={() => { updateCard(card._id, 'icon', opt.name); setOpenIconPicker(null); }}
                                className={`w-7 h-7 flex items-center justify-center rounded-lg transition-colors focus:outline-none ${card.icon === opt.name ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}>
                                <opt.Comp className="w-4 h-4" />
                              </button>
                            ))}
                          </div>
                          <button type="button"
                            onClick={() => { updateCard(card._id, 'icon', ''); setOpenIconPicker(null); }}
                            className="mt-1 w-full flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-border text-[11px] text-muted-foreground hover:bg-muted transition-colors focus:outline-none">
                            Aucune
                          </button>
                          <button type="button"
                            onClick={() => { uploadingIconTarget.current = card._id; setOpenIconPicker(null); iconUploadRef.current?.click(); }}
                            className="mt-1 w-full flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-dashed border-border text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground transition-colors focus:outline-none">
                            <Upload className="w-3 h-3" />Importer
                          </button>
                        </div>
                      )}
                    </div>
                      <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground w-7 shrink-0">H2</span>
                      <button type="button" title="Gras" onClick={() => { const v = card.titleBold; setCards(prev => prev.map(c => c._id === card._id ? { ...c, titleBold: v === undefined ? true : v === true ? false : undefined } : c)); }}
                        className={`w-6 h-6 rounded text-xs font-bold flex items-center justify-center focus:outline-none transition-colors shrink-0 ${card.titleBold === true ? 'bg-accent text-accent-foreground' : card.titleBold === false ? 'text-muted-foreground/50 hover:bg-muted' : 'border border-dashed border-border text-muted-foreground/60 hover:bg-muted'}`}>B</button>
                      <button type="button" title="Majuscules" onClick={() => { const v = card.titleCaps; setCards(prev => prev.map(c => c._id === card._id ? { ...c, titleCaps: v === undefined ? true : v === true ? false : undefined } : c)); }}
                        className={`px-1.5 h-6 rounded text-[10px] font-medium flex items-center justify-center focus:outline-none transition-colors shrink-0 ${card.titleCaps === true ? 'bg-accent text-accent-foreground' : card.titleCaps === false ? 'text-muted-foreground/50 hover:bg-muted' : 'border border-dashed border-border text-muted-foreground/60 hover:bg-muted'}`}>AA</button>
                      <Input value={card.title} onChange={e => updateCard(card._id, 'title', e.target.value)} autoCapitalize="sentences" spellCheck={true} autoCorrect="on" placeholder="Titre principal" className="text-sm h-8 flex-1" />
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="relative shrink-0">
                        <button type="button"
                          onClick={() => setOpenSubtitleIconPicker(openSubtitleIconPicker === card._id ? null : card._id)}
                          className="w-7 h-7 flex items-center justify-center border border-border rounded-lg bg-background hover:border-accent/60 focus:outline-none text-accent">
                          {card.subtitleIcon ? <WhyIcon name={card.subtitleIcon} className="w-3.5 h-3.5" /> : <Search className="w-3 h-3 text-muted-foreground/40" />}
                        </button>
                        {openSubtitleIconPicker === card._id && (
                          <div className="absolute z-20 top-full left-0 mt-1 bg-card border border-border rounded-xl p-2 shadow-lg w-[164px]">
                            <div className="grid grid-cols-5 gap-1">
                              {WHY_ICON_OPTIONS.map(opt => (
                                <button key={opt.name} type="button"
                                  onClick={() => { updateCard(card._id, 'subtitleIcon', opt.name); setOpenSubtitleIconPicker(null); }}
                                  className={`w-7 h-7 flex items-center justify-center rounded-lg transition-colors focus:outline-none ${card.subtitleIcon === opt.name ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}>
                                  <opt.Comp className="w-4 h-4" />
                                </button>
                              ))}
                            </div>
                            <button type="button"
                              onClick={() => { updateCard(card._id, 'subtitleIcon', ''); setOpenSubtitleIconPicker(null); }}
                              className="mt-1 w-full flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-border text-[11px] text-muted-foreground hover:bg-muted transition-colors focus:outline-none">
                              Aucune
                            </button>
                            <button type="button"
                              onClick={() => { uploadingSubtitleIconTarget.current = card._id; setOpenSubtitleIconPicker(null); subtitleIconUploadRef.current?.click(); }}
                              className="mt-1 w-full flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-dashed border-border text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground transition-colors focus:outline-none">
                              <Upload className="w-3 h-3" />Importer
                            </button>
                          </div>
                        )}
                      </div>
                      <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground w-7 shrink-0">H3</span>
                      <button type="button" title="Gras" onClick={() => { const v = card.subtitleBold; setCards(prev => prev.map(c => c._id === card._id ? { ...c, subtitleBold: v === undefined ? true : v === true ? false : undefined } : c)); }}
                        className={`w-6 h-6 rounded text-xs font-bold flex items-center justify-center focus:outline-none transition-colors shrink-0 ${card.subtitleBold === true ? 'bg-accent text-accent-foreground' : card.subtitleBold === false ? 'text-muted-foreground/50 hover:bg-muted' : 'border border-dashed border-border text-muted-foreground/60 hover:bg-muted'}`}>B</button>
                      <button type="button" title="Majuscules" onClick={() => { const v = card.subtitleCaps; setCards(prev => prev.map(c => c._id === card._id ? { ...c, subtitleCaps: v === undefined ? true : v === true ? false : undefined } : c)); }}
                        className={`px-1.5 h-6 rounded text-[10px] font-medium flex items-center justify-center focus:outline-none transition-colors shrink-0 ${card.subtitleCaps === true ? 'bg-accent text-accent-foreground' : card.subtitleCaps === false ? 'text-muted-foreground/50 hover:bg-muted' : 'border border-dashed border-border text-muted-foreground/60 hover:bg-muted'}`}>AA</button>
                      <Input value={card.subtitle} onChange={e => updateCard(card._id, 'subtitle', e.target.value)} autoCapitalize="sentences" spellCheck={true} autoCorrect="on" placeholder="Sous-titre (optionnel)" className="text-sm h-8 flex-1" />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2">
                      <div className="relative shrink-0">
                      <button type="button"
                        onClick={() => setOpenSubtitleIconPicker(openSubtitleIconPicker === card._id ? null : card._id)}
                        className="w-7 h-7 flex items-center justify-center border border-border rounded-lg bg-background hover:border-accent/60 focus:outline-none text-accent">
                        {card.subtitleIcon ? <WhyIcon name={card.subtitleIcon} className="w-3.5 h-3.5" /> : <Search className="w-3 h-3 text-muted-foreground/40" />}
                      </button>
                      {openSubtitleIconPicker === card._id && (
                        <div className="absolute z-20 top-full left-0 mt-1 bg-card border border-border rounded-xl p-2 shadow-lg w-[164px]">
                          <div className="grid grid-cols-5 gap-1">
                            {WHY_ICON_OPTIONS.map(opt => (
                              <button key={opt.name} type="button"
                                onClick={() => { updateCard(card._id, 'subtitleIcon', opt.name); setOpenSubtitleIconPicker(null); }}
                                className={`w-7 h-7 flex items-center justify-center rounded-lg transition-colors focus:outline-none ${card.subtitleIcon === opt.name ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}>
                                <opt.Comp className="w-4 h-4" />
                              </button>
                            ))}
                          </div>
                          <button type="button"
                            onClick={() => { updateCard(card._id, 'subtitleIcon', ''); setOpenSubtitleIconPicker(null); }}
                            className="mt-1 w-full flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-border text-[11px] text-muted-foreground hover:bg-muted transition-colors focus:outline-none">
                            Aucune
                          </button>
                          <button type="button"
                            onClick={() => { uploadingSubtitleIconTarget.current = card._id; setOpenSubtitleIconPicker(null); subtitleIconUploadRef.current?.click(); }}
                            className="mt-1 w-full flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-dashed border-border text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground transition-colors focus:outline-none">
                            <Upload className="w-3 h-3" />Importer
                          </button>
                        </div>
                      )}
                    </div>
                      <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground w-7 shrink-0">H2</span>
                      <button type="button" title="Gras" onClick={() => { const v = card.subtitleBold; setCards(prev => prev.map(c => c._id === card._id ? { ...c, subtitleBold: v === undefined ? true : v === true ? false : undefined } : c)); }}
                        className={`w-6 h-6 rounded text-xs font-bold flex items-center justify-center focus:outline-none transition-colors shrink-0 ${card.subtitleBold === true ? 'bg-accent text-accent-foreground' : card.subtitleBold === false ? 'text-muted-foreground/50 hover:bg-muted' : 'border border-dashed border-border text-muted-foreground/60 hover:bg-muted'}`}>B</button>
                      <button type="button" title="Majuscules" onClick={() => { const v = card.subtitleCaps; setCards(prev => prev.map(c => c._id === card._id ? { ...c, subtitleCaps: v === undefined ? true : v === true ? false : undefined } : c)); }}
                        className={`px-1.5 h-6 rounded text-[10px] font-medium flex items-center justify-center focus:outline-none transition-colors shrink-0 ${card.subtitleCaps === true ? 'bg-accent text-accent-foreground' : card.subtitleCaps === false ? 'text-muted-foreground/50 hover:bg-muted' : 'border border-dashed border-border text-muted-foreground/60 hover:bg-muted'}`}>AA</button>
                      <Input value={card.subtitle} onChange={e => updateCard(card._id, 'subtitle', e.target.value)} autoCapitalize="sentences" spellCheck={true} autoCorrect="on" placeholder="En-tête de sous-section (optionnel)" className="text-sm h-8 flex-1" />
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="relative shrink-0">
                      <button type="button"
                        onClick={() => setOpenIconPicker(openIconPicker === card._id ? null : card._id)}
                        title="Cliquer pour changer — couleur et taille définies dans Logo et thème → Icônes"
                        className={`rounded-xl ${icoPreview.cls} hover:ring-2 hover:ring-accent/40 focus:outline-none focus:ring-2 focus:ring-accent/40 shrink-0 transition-all`}
                        style={icoPreview.boxStyle}>
                        {card.icon ? <WhyIcon name={card.icon} className={icoPreview.icnCls} /> : <Search className="w-4 h-4 opacity-40" />}
                      </button>
                      {openIconPicker === card._id && (
                        <div className="absolute z-20 top-full left-0 mt-1 bg-card border border-border rounded-xl p-2 shadow-lg w-[164px]">
                          <div className="grid grid-cols-5 gap-1">
                            {WHY_ICON_OPTIONS.map(opt => (
                              <button key={opt.name} type="button"
                                onClick={() => { updateCard(card._id, 'icon', opt.name); setOpenIconPicker(null); }}
                                className={`w-7 h-7 flex items-center justify-center rounded-lg transition-colors focus:outline-none ${card.icon === opt.name ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}>
                                <opt.Comp className="w-4 h-4" />
                              </button>
                            ))}
                          </div>
                          <button type="button"
                            onClick={() => { updateCard(card._id, 'icon', ''); setOpenIconPicker(null); }}
                            className="mt-1 w-full flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-border text-[11px] text-muted-foreground hover:bg-muted transition-colors focus:outline-none">
                            Aucune
                          </button>
                          <button type="button"
                            onClick={() => { uploadingIconTarget.current = card._id; setOpenIconPicker(null); iconUploadRef.current?.click(); }}
                            className="mt-1 w-full flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-dashed border-border text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground transition-colors focus:outline-none">
                            <Upload className="w-3 h-3" />Importer
                          </button>
                        </div>
                      )}
                    </div>
                      <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground w-7 shrink-0">H3</span>
                      <button type="button" title="Gras" onClick={() => { const v = card.titleBold; setCards(prev => prev.map(c => c._id === card._id ? { ...c, titleBold: v === undefined ? true : v === true ? false : undefined } : c)); }}
                        className={`w-6 h-6 rounded text-xs font-bold flex items-center justify-center focus:outline-none transition-colors shrink-0 ${card.titleBold === true ? 'bg-accent text-accent-foreground' : card.titleBold === false ? 'text-muted-foreground/50 hover:bg-muted' : 'border border-dashed border-border text-muted-foreground/60 hover:bg-muted'}`}>B</button>
                      <button type="button" title="Majuscules" onClick={() => { const v = card.titleCaps; setCards(prev => prev.map(c => c._id === card._id ? { ...c, titleCaps: v === undefined ? true : v === true ? false : undefined } : c)); }}
                        className={`px-1.5 h-6 rounded text-[10px] font-medium flex items-center justify-center focus:outline-none transition-colors shrink-0 ${card.titleCaps === true ? 'bg-accent text-accent-foreground' : card.titleCaps === false ? 'text-muted-foreground/50 hover:bg-muted' : 'border border-dashed border-border text-muted-foreground/60 hover:bg-muted'}`}>AA</button>
                      <Input value={card.title} onChange={e => updateCard(card._id, 'title', e.target.value)} autoCapitalize="sentences" spellCheck={true} autoCorrect="on" placeholder="Titre de la fiche" className="text-sm h-8 flex-1" />
                    </div>
                  </div>
                )}
                {card.size !== 'faq' && (() => {
                  const maxLen = card.size === 'sm' ? 80 : card.size === 'lg' ? 200 : 400;
                  const len = card.text?.length ?? 0;
                  const nearLimit = len >= maxLen * 0.75;
                  return (
                    <div className="space-y-0.5">
                      <Input value={card.text} onChange={e => updateCard(card._id, 'text', e.target.value.slice(0, maxLen))}
                        autoCapitalize="sentences" spellCheck={true} autoCorrect="on" placeholder="Description (optionnelle)" className="text-sm h-8" maxLength={maxLen} />
                      {nearLimit && <p className={`text-[10px] text-right pr-1 ${len >= maxLen ? 'text-destructive font-medium' : 'text-muted-foreground'}`}>{len}/{maxLen}</p>}
                    </div>
                  );
                })()}
                {card.size !== 'sm' && card.size !== 'faq' && (
                  <div className="flex items-start gap-1.5 pt-0.5">
                    <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground mt-2 shrink-0">CTA</span>
                    <div className="flex-1 space-y-1 min-w-0">
                      <Input {...proseProps} value={card.cta ?? ''} onChange={e => updateCard(card._id, 'cta', e.target.value)}
                        placeholder="Texte du bouton (optionnel)" className="text-sm h-8" maxLength={50} />
                      {!!(card.cta ?? '') && (
                        <div className="space-y-1">
                          <div className="flex items-center gap-1 flex-wrap">
                            <div className="inline-flex rounded-md border border-border bg-muted p-0.5 gap-0.5">
                              {(['page', 'external'] as const).map(mode => {
                                const curMode = cardCtaLinkModes[card._id] ?? (/^https?:\/\//.test(card.ctaUrl ?? '') ? 'external' : 'page');
                                return (
                                  <button key={mode} type="button"
                                    onClick={() => { setCardCtaLinkModes(prev => ({ ...prev, [card._id]: mode })); updateCard(card._id, 'ctaUrl', ''); }}
                                    className={`px-2 py-0.5 text-[10px] font-medium rounded transition-colors focus:outline-none ${curMode === mode ? 'bg-card shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'}`}>
                                    {mode === 'page' ? 'Page interne' : 'Lien externe'}
                                  </button>
                                );
                              })}
                            </div>
                            {(() => {
                              const curMode = cardCtaLinkModes[card._id] ?? (/^https?:\/\//.test(card.ctaUrl ?? '') ? 'external' : 'page');
                              return curMode === 'page' ? (
                                <select value={card.ctaUrl ?? ''} onChange={e => updateCard(card._id, 'ctaUrl', e.target.value)}
                                  className="flex-1 min-w-0 text-[11px] rounded border border-border bg-background px-2 py-1 focus:outline-none focus:ring-1 focus:ring-ring h-7">
                                  <option value="">— Choisir une page —</option>
                                  <option value={`/dealers/${dealerId}`}>Vitrine principale</option>
                                  <option value={`/dealers/${dealerId}?tab=annonces`}>Annonces</option>
                                  <option value={`/dealers/${dealerId}?tab=apropos`}>À propos</option>
                                  <option value={`/dealers/${dealerId}?tab=contact`}>Contact</option>
                                  <option value={`/dealers/${dealerId}?tab=avis`}>Avis</option>
                                  {customPages && customPages.length > 0 && (
                                    <optgroup label="Pages personnalisées">
                                      {customPages.filter((p: any) => p.id !== pageId).map((p: any) => (
                                        <option key={p.id} value={`/dealers/${dealerId}?tab=${p.slug}`}>{p.title}</option>
                                      ))}
                                    </optgroup>
                                  )}
                                </select>
                              ) : (
                                <Input {...plainProps} value={card.ctaUrl ?? ''} onChange={e => updateCard(card._id, 'ctaUrl', e.target.value)}
                                  placeholder="https://... ou /listings?..." className="flex-1 text-xs h-7 min-w-0" />
                              );
                            })()}
                          </div>
                          {/* Alignment only — size & colour follow global button theme */}
                          <div className="flex items-center gap-2 pt-0.5 border-t border-border/50 mt-0.5">
                            <span className="text-[10px] font-semibold text-accent uppercase tracking-wide shrink-0">Bouton</span>
                            <span className="text-[10px] text-muted-foreground">Align.</span>
                            {([['left','←'],['center','↔'],['right','→']] as const).map(([a, lbl]) => (
                              <button key={a} type="button" onClick={() => updateCard(card._id, 'ctaAlign', a)}
                                className={`w-5 h-5 rounded text-[10px] font-medium border transition-colors focus:outline-none ${(card.ctaAlign || 'left') === a ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:bg-muted'}`}>
                                {lbl}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}
                <div className="flex flex-wrap gap-x-4 gap-y-1.5 items-center">
                  <div className="flex gap-1">
                    {([['sm','Compacte'],['lg','Grande'],['banner-md','Bannière M'],['banner','Bannière'],['vertical-lg','Verticale G'],['vertical-md','Verticale M'],['cta-strip','Bandeau CTA'],['testimonial','Témoignage'],['faq','Q&A']] as const).map(([s, label]) => (
                      <button key={s} type="button" onClick={() => updateCard(card._id, 'size', s)}
                        className={`px-2 py-0.5 rounded text-[11px] font-medium border transition-colors focus:outline-none ${card.size === s ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:bg-muted'}`}>
                        {label}
                      </button>
                    ))}
                    <span className="w-px h-3 bg-border self-center mx-0.5 shrink-0" />
                    <button type="button" title="Ombre portée sous la carte" onClick={() => updateCard(card._id, 'shadow', !card.shadow)}
                      className={`px-2 py-0.5 rounded text-[11px] font-medium border transition-colors focus:outline-none ${card.shadow ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:bg-muted'}`}>
                      Ombre
                    </button>
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="text-[10px] text-muted-foreground">Titre</span>
                    {INFO_TITLE_SIZES_MOD.map(opt => (
                      <button key={opt.value} type="button" onClick={() => updateCard(card._id, 'titleSize', opt.value)}
                        className={`${opt.value === '' ? 'px-1.5' : 'w-6'} h-5 rounded text-[10px] font-medium border transition-colors focus:outline-none ${card.titleSize === opt.value ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:bg-muted'}`}>
                        {opt.label}
                      </button>
                    ))}
                    <span className="w-px h-3 bg-border mx-0.5 shrink-0" />
                    <select value={card.titleFont || ''} onChange={e => updateCard(card._id, 'titleFont', e.target.value)}
                      className="h-5 px-1 rounded border border-border bg-background text-[10px] text-foreground focus:outline-none">
                      <option value="">Défaut</option>
                      <option value="serif">Serif</option>
                      <option value="monospace">Mono</option>
                      <option value="cursive">Déco</option>
                    </select>
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="text-[10px] text-muted-foreground">Texte</span>
                    {INFO_TEXT_SIZES.map(opt => (
                      <button key={opt.value} type="button" onClick={() => updateCard(card._id, 'textSize', opt.value)}
                        className={`${opt.value === '' ? 'px-1.5' : 'w-6'} h-5 rounded text-[10px] font-medium border transition-colors focus:outline-none ${card.textSize === opt.value ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:bg-muted'}`}>
                        {opt.label}
                      </button>
                    ))}
                    <span className="w-px h-3 bg-border mx-0.5 shrink-0" />
                    <select value={card.textFont || ''} onChange={e => updateCard(card._id, 'textFont', e.target.value)}
                      className="h-5 px-1 rounded border border-border bg-background text-[10px] text-foreground focus:outline-none">
                      <option value="">Défaut</option>
                      <option value="serif">Serif</option>
                      <option value="monospace">Mono</option>
                      <option value="cursive">Déco</option>
                    </select>
                  </div>
                </div>
              </div>
              <button type="button" onClick={() => removeCard(card._id)}
                className="flex-shrink-0 w-8 h-8 flex items-center justify-center rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors focus:outline-none">
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
            </div>
            );
              })}
            </div>
          </div>
        </div>
      </div>

      <div className="flex gap-2 pt-1 border-t border-border/60">
        <button type="button" onClick={save} disabled={saving || !title.trim()}
          title={!title.trim() ? 'Ajoutez un titre pour enregistrer' : undefined}
          className="flex items-center gap-1.5 px-4 py-2 bg-accent text-accent-foreground rounded-lg text-sm font-medium hover:bg-accent/90 disabled:opacity-40 disabled:cursor-not-allowed focus:outline-none">
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}Enregistrer
        </button>
        <button type="button" onClick={onCancel} className="px-4 py-2 rounded-lg text-sm text-muted-foreground hover:bg-muted transition-colors focus:outline-none">Annuler</button>
      </div>
    </div>
  );
}

function SortablePageWrapper({ id, children }: { id: string | number; children: React.ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  const style = { transform: CSS.Transform.toString(transform), transition };
  return (
    <div ref={setNodeRef} style={style} className={isDragging ? 'opacity-50 z-10 relative' : ''}>
      <div className="flex items-start gap-1.5">
        <button
          {...attributes} {...listeners}
          className="mt-3.5 p-1 text-muted-foreground/30 hover:text-muted-foreground/60 cursor-grab active:cursor-grabbing focus:outline-none flex-shrink-0 transition-colors rounded"
          tabIndex={-1}
        >
          <GripVertical className="w-4 h-4" />
        </button>
        <div className="flex-1 min-w-0">{children}</div>
      </div>
    </div>
  );
}

// ── Reusable compact card-reorder panel ──────────────────────────────────────
// Renders the same design/layout as the "Ordre des sections" block, used to
// reorder a page's info cards. Works with cards keyed by `_id` (all current
// editors) or `id` (fallback).
function CardOrderPanel({
  cards, onDragEnd, title = 'Ordre des cartes',
  hint = "Glissez pour réorganiser l'ordre d'affichage sur la vitrine.",
}: {
  cards: any[];
  onDragEnd: (event: any) => void;
  title?: string;
  hint?: string;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor,   { activationConstraint: { delay: 200, tolerance: 8 } })
  );
  const cardId = (c: any) => (c?._id ?? c?.id);
  if (!cards || cards.length === 0) return null;

  const _typeLabel = (c: any): string => {
    const s = String(c?.size ?? '');
    if (s === 'faq') return 'Q&A';
    if (s === 'divider') return 'Séparateur';
    if (s === 'testimonial') return 'Témoignage';
    if (s === 'team-member') return 'Équipe';
    if (s === 'banner' || s === 'banner-md') return 'Bannière';
    if (s === 'vertical-lg' || s === 'vertical-md') return 'Verticale';
    if (s === 'cta-strip') return 'Bandeau CTA';
    if (s === 'sm') return 'Fiche';
    return 'Fiche';
  };

  const _rowIcon = (c: any): React.ReactNode => {
    const s = String(c?.size ?? '');
    if (s === 'faq') return <HelpCircle className="w-3.5 h-3.5 text-orange-500" />;
    if (s === 'divider') return <Minus className="w-3.5 h-3.5 text-muted-foreground" />;
    if (s === 'testimonial') return <Star className="w-3.5 h-3.5 text-amber-400" />;
    if (s === 'team-member') return <Users className="w-3.5 h-3.5 text-blue-500" />;
    if (s === 'banner' || s === 'banner-md') return <Image className="w-3.5 h-3.5 text-purple-500" />;
    if (s === 'vertical-lg' || s === 'vertical-md') return <LayoutDashboard className="w-3.5 h-3.5 text-teal-500" />;
    if (s === 'cta-strip') return <Zap className="w-3.5 h-3.5 text-green-500" />;
    return <FileText className="w-3.5 h-3.5 text-muted-foreground" />;
  };

  const _rowLabel = (c: any): string => {
    if (c?.sectionTitle) return String(c.sectionTitle);
    if (c?.title) return String(c.title);
    if (c?.text) return String(c.text).slice(0, 40);
    return _typeLabel(c);
  };

  return (
    <div className="border-t border-border/60 pt-4 space-y-2">
      <p className="text-sm font-medium flex items-center gap-2">
        <GripVertical className="w-4 h-4 text-muted-foreground" />{title}
      </p>
      <p className="text-xs text-muted-foreground">{hint}</p>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={cards.map(cardId)} strategy={verticalListSortingStrategy}>
          <div className="space-y-1.5">
            {cards.map((c) => (
              <SortablePageWrapper key={cardId(c)} id={cardId(c)}>
                <div className="flex items-center gap-3 px-3 py-2.5 bg-card border border-border rounded-xl">
                  <GripVertical className="w-4 h-4 text-muted-foreground/50 shrink-0" />
                  {_rowIcon(c)}
                  <span className="text-sm flex-1 truncate">{_rowLabel(c)}</span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-muted text-muted-foreground shrink-0">
                    {c?.sectionTitle ? 'Section' : _typeLabel(c)}
                  </span>
                </div>
              </SortablePageWrapper>
            ))}
          </div>
        </SortableContext>
      </DndContext>
    </div>
  );
}

type PostSection   = { id: string; image: string; text: string };
type Post          = { id: string; title: string; coverImage: string; intro: string; body: string; sections: PostSection[]; createdAt: string; seoTitle?: string; seoDescription?: string };
type FooterLink    = { id: string; label: string; url: string };
type FooterSection = { id: string; title: string; links: FooterLink[] };

// ── Self-contained page banner uploader — used inline in every page panel ────
function PageBannerUploader({ dealerId, slug, label, displayOptions }: {
  dealerId: number; slug: string; label: string; displayOptions?: string | null;
}) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [uploading, setUploading] = React.useState(false);
  const bannerUrl: string | null = (() => {
    try { const d = JSON.parse(displayOptions ?? '{}'); return (d.pageBanners as Record<string, string>)?.[slug] ?? null; } catch { return null; }
  })();
  const saveBanner = async (url: string | null) => {
    try {
      const cur = latestDispOptsRaw(displayOptions);
      const pageBanners = { ...(cur.pageBanners ?? {}), [slug]: url };
      const bannerOpts = JSON.stringify({ ...cur, pageBanners });
      postDisplayOptions(dealerId, bannerOpts);
      const _uq6 = (old: any) => old ? { ...old, displayOptions: bannerOpts } : old; qc.setQueryData(['/api/dealers/my'], _uq6); qc.setQueryData([`/api/dealers/${dealerId}`], _uq6);
      await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: bannerOpts }) }));
    } catch { toast({ title: 'Erreur', description: "Impossible d'enregistrer la bannière.", variant: 'destructive' }); }
  };
  return (
    <div className="border-t border-border/40 pt-3 mt-1">
      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Bannière de page</p>
      {bannerUrl ? (
        <div className="relative rounded-xl overflow-hidden border border-border group h-20">
          <img src={bannerUrl} alt={label} className="w-full h-full object-cover" />
          <button type="button" onClick={() => saveBanner(null)}
            className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/70 text-white text-xs flex items-center justify-center hover:bg-red-600 transition-colors opacity-0 group-hover:opacity-100">×</button>
          <label className="absolute bottom-1.5 right-8 flex items-center gap-1 px-2 py-0.5 rounded-lg bg-black/60 text-white text-[10px] cursor-pointer hover:bg-black/80 transition-colors opacity-0 group-hover:opacity-100">
            <Camera className="w-3 h-3" />Remplacer
            <input type="file" accept="image/*" className="hidden" onChange={async (e) => {
              const file = e.target.files?.[0]; if (!file) return;
              setUploading(true);
              try { const token = localStorage.getItem('automoto_token'); await saveBanner(await uploadImage(file, token)); }
              finally { setUploading(false); e.target.value = ''; }
            }} />
          </label>
          {uploading && <div className="absolute inset-0 bg-black/40 flex items-center justify-center"><Loader2 className="w-5 h-5 text-white animate-spin" /></div>}
        </div>
      ) : uploading ? (
        <div className="flex items-center justify-center gap-2 h-20 rounded-xl border-2 border-dashed border-accent/50 bg-accent/5 text-accent">
          <Loader2 className="w-4 h-4 animate-spin" /><span className="text-xs font-medium">Téléchargement…</span>
        </div>
      ) : (
        <label className="flex items-center justify-center gap-2 h-20 rounded-xl border-2 border-dashed border-border hover:border-accent cursor-pointer transition-colors text-muted-foreground hover:text-accent">
          <Camera className="w-4 h-4" />
          <span className="text-xs font-medium">Ajouter une bannière — {label}</span>
          <input type="file" accept="image/*" className="hidden" onChange={async (e) => {
            const file = e.target.files?.[0]; if (!file) return;
            setUploading(true);
            try { const token = localStorage.getItem('automoto_token'); await saveBanner(await uploadImage(file, token)); }
            finally { setUploading(false); e.target.value = ''; }
          }} />
        </label>
      )}
    </div>
  );
}

// ── Per-page supplementary section toggles ────────────────────────────────
function PageBottomSectionsEditor({ dealerId, pageKey, displayOptions }: {
  dealerId: number; pageKey: string; displayOptions?: string | null;
}) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const _parse = (o: string | null | undefined) => { try { return JSON.parse(o ?? '{}'); } catch { return {}; } };
  const getInitial = (opts: string | null | undefined, key: string): ('avis' | 'horaires' | 'contenus')[] => {
    const d = _parse(opts);
    const pbs = d.pageBottomSections as Record<string, string[]> | undefined;
    if (pbs && key in pbs) return pbs[key] as ('avis' | 'horaires' | 'contenus')[];
    if (key === 'annonces') {
      const old = d.bottomSections;
      if (Array.isArray(old)) return old as ('avis' | 'horaires' | 'contenus')[];
      const s = d.bottomSection as string | undefined;
      return s ? [s as 'avis' | 'horaires'] : ['avis'];
    }
    return [];
  };
  const [sections, setSections] = React.useState<('avis' | 'horaires' | 'contenus')[]>(() => getInitial(displayOptions, pageKey));
  const [saving, setSaving] = React.useState(false);
  React.useEffect(() => { setSections(getInitial(displayOptions, pageKey)); }, [displayOptions, pageKey]);
  const toggle = (key: 'avis' | 'horaires' | 'contenus') =>
    setSections(prev => prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]);
  const save = async () => {
    setSaving(true);
    try {
      const cur = _parse(displayOptions);
      const pageBottomSections = { ...(cur.pageBottomSections ?? {}), [pageKey]: sections };
      const newOpts = JSON.stringify({ ...cur, pageBottomSections });
      const _uq7 = (old: any) => old ? { ...old, displayOptions: newOpts } : old; qc.setQueryData(['/api/dealers/my'], _uq7); qc.setQueryData([`/api/dealers/${dealerId}`], _uq7);
      await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: newOpts }) }));
      toast({ title: 'Section mise à jour ✓' });
    } catch { toast({ title: 'Erreur', variant: 'destructive' }); }
    finally { setSaving(false); }
  };
  return (
    <div className="border-t border-border/60 pt-4 space-y-3">
      <p className="text-sm font-semibold">Section complémentaire</p>
      <div className="grid grid-cols-2 gap-3">
        {([
          { key: 'avis',     Icon: Star,      label: 'Avis clients',        desc: "Avis clients au bas de la page" },
          { key: 'horaires', Icon: Clock,     label: 'Horaires & Contact',  desc: "Coordonnées et heures d'ouverture" },
          { key: 'contenus', Icon: Newspaper, label: 'Actualités & Guides', desc: "La carte blog & guides" },
        ] as const).map(({ key, Icon, label, desc }) => {
          const on = sections.includes(key);
          return (
            <button key={key} type="button" onClick={() => toggle(key)}
              className={`relative flex flex-col items-center gap-2 p-4 rounded-xl border-2 text-center transition-colors focus:outline-none ${on ? 'border-accent bg-accent/8' : 'border-border bg-background hover:border-accent/40'}`}>
              {on && <Check className="absolute top-2 right-2 w-3.5 h-3.5 text-accent" />}
              <Icon className={`w-5 h-5 ${on ? 'text-accent' : 'text-muted-foreground'}`} />
              <span className={`text-sm font-medium ${on ? 'text-accent' : ''}`}>{label}</span>
              <span className="text-[11px] text-muted-foreground leading-tight">{desc}</span>
            </button>
          );
        })}
      </div>
      <button onClick={save} disabled={saving}
        className="flex items-center gap-1.5 px-4 py-2 bg-accent text-accent-foreground rounded-lg text-sm font-medium hover:bg-accent/90 disabled:opacity-50 focus:outline-none">
        {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
        Enregistrer
      </button>
    </div>
  );
}

function PagesEditor({ dealerId, dealer, onNavigate, initialPage }: { dealerId: number; dealer: any; onNavigate: (s: Section) => void; initialPage?: string }) {
  const { toast } = useToast();
  const qc = useQueryClient();

  // ── Annonces layout editor ──
  const [editingSystem, setEditingSystem] = useState<string | null>(initialPage ?? null);
  const systemCardRefs = useRef<Record<string, HTMLDivElement | null>>({});
  useEffect(() => {
    if (editingSystem) {
      const el = systemCardRefs.current[editingSystem];
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [editingSystem]);
  const currentDispOpts = latestDispOptsRaw(dealer?.displayOptions);
  const getLatestDispOpts = () => { try { const _raw = ((qc.getQueryData(['/api/dealers/my']) as any)?.displayOptions ?? dealer?.displayOptions) as string | null | undefined; return _raw ? JSON.parse(_raw) : {}; } catch { return {}; } };
  // backward-compat: old data stored 'carousel' in listingsColumns
  const _rawCols = currentDispOpts.listingsColumns;
  const [selectedColumns, setSelectedColumns] = useState<ListingsColumns>(
    (_rawCols && _rawCols !== 'carousel' ? _rawCols : '4') as ListingsColumns
  );
  const [selectedMode, setSelectedMode] = useState<ListingsMode>(
    currentDispOpts.listingsMode ?? (_rawCols === 'carousel' ? 'carousel' : 'grid')
  );
  const [selectedRows, setSelectedRows] = useState<ListingsRows>((currentDispOpts.listingsRows ?? 'all') as ListingsRows);
  const [savingLayout, setSavingLayout] = useState(false);

  // ── Nos véhicules layout editor ──
  const [vehColumns, setVehColumns] = useState<ListingsColumns>(
    (currentDispOpts.vehiculesColumns ?? '4') as ListingsColumns
  );
  const [vehRows, setVehRows] = useState<ListingsRows>(
    (currentDispOpts.vehiculesRows ?? '3') as ListingsRows
  );
  const [vehiculeShowBy,  setVehiculeShowBy]  = useState<string>(currentDispOpts.vehiculeShowBy  ?? 'none');
  const [vehiculeShowTag, setVehiculeShowTag] = useState<string>(currentDispOpts.vehiculeShowTag ?? 'new-arrival');
  const [savingVehLayout, setSavingVehLayout] = useState(false);
  const saveVehiculesLayout = async (cols: ListingsColumns, rows: ListingsRows) => {
    setSavingVehLayout(true);
    try {
      const newOpts = JSON.stringify({ ...getLatestDispOpts(), vehiculesColumns: cols, vehiculesRows: rows });
      const _uq8 = (old: any) => old ? { ...old, displayOptions: newOpts } : old; qc.setQueryData(['/api/dealers/my'], _uq8); qc.setQueryData([`/api/dealers/${dealerId}`], _uq8);
      await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: newOpts }) }));
      const _upd = (old: any) => old ? { ...old, displayOptions: newOpts } : old;
      qc.setQueryData(['/api/dealers/my'], _upd);
      qc.setQueryData([`/api/dealers/${dealerId}`], _upd);
      toast({ title: 'Mise en page enregistrée ✓' });
    } catch { toast({ title: 'Erreur', variant: 'destructive' }); }
    setSavingVehLayout(false);
  };
  const saveVehiculesShowBy = async (showBy: string, showTag: string) => {
    try {
      const newOpts = JSON.stringify({ ...getLatestDispOpts(), vehiculeShowBy: showBy, vehiculeShowTag: showTag });
      const _uq9 = (old: any) => old ? { ...old, displayOptions: newOpts } : old; qc.setQueryData(['/api/dealers/my'], _uq9); qc.setQueryData([`/api/dealers/${dealerId}`], _uq9);
      await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: newOpts }) }));
      const _upd = (old: any) => old ? { ...old, displayOptions: newOpts } : old;
      qc.setQueryData(['/api/dealers/my'], _upd);
      qc.setQueryData([`/api/dealers/${dealerId}`], _upd);
      toast({ title: 'Mise en page enregistrée ✓' });
    } catch { toast({ title: 'Erreur', variant: 'destructive' }); }
  };

  // ── À propos inline editor ──
  const [aboutText, setAboutText] = useState<string>(dealer?.description ?? '');
  const [descriptionTitle, setDescriptionTitle] = useState<string>(currentDispOpts.descriptionTitle ?? 'À propos');
  const [descriptionTitleBold, setDescriptionTitleBold] = useState<boolean>(currentDispOpts.descriptionTitleBold ?? true);
  const [descriptionTitleCaps, setDescriptionTitleCaps] = useState<boolean>(currentDispOpts.descriptionTitleCaps ?? true);
  const [descriptionSubtitle, setDescriptionSubtitle] = useState<string>(currentDispOpts.descriptionSubtitle ?? '');
  const [descriptionSubtitleBold, setDescriptionSubtitleBold] = useState<boolean>(currentDispOpts.descriptionSubtitleBold ?? true);
  const [descriptionSubtitleCaps, setDescriptionSubtitleCaps] = useState<boolean>(currentDispOpts.descriptionSubtitleCaps ?? false);
  const [descriptionTitleSize, setDescriptionTitleSize] = useState<string>((currentDispOpts.descriptionTitleSize === 'sm' ? '' : currentDispOpts.descriptionTitleSize) ?? '');
  const [descriptionTitleFont, setDescriptionTitleFont] = useState<string>(currentDispOpts.descriptionTitleFont ?? '');
  const [descriptionSize, setDescriptionSize] = useState<string>((currentDispOpts.descriptionSize === 'base' || currentDispOpts.descriptionSize === 'sm' ? '' : currentDispOpts.descriptionSize) ?? '');
  const [descriptionFont, setDescriptionFont] = useState<string>(currentDispOpts.descriptionFont ?? '');
  const [descriptionCardShadow, setDescriptionCardShadow] = useState<boolean>(currentDispOpts.descriptionCardShadow ?? false);
  const [descriptionTitleIcon, setDescriptionTitleIcon] = useState<string>(currentDispOpts.descriptionTitleIcon ?? '');
  const [descriptionSubtitleIcon, setDescriptionSubtitleIcon] = useState<string>(currentDispOpts.descriptionSubtitleIcon ?? '');
  const [openDescTitleIconPicker, setOpenDescTitleIconPicker] = useState(false);
  const [openDescSubtitleIconPicker, setOpenDescSubtitleIconPicker] = useState(false);
  const [descriptionTitleItalic, setDescriptionTitleItalic] = useState<boolean>(currentDispOpts.descriptionTitleItalic ?? false);
  const [descriptionTitleColor, setDescriptionTitleColor] = useState<string>(currentDispOpts.descriptionTitleColor ?? '');
  const [descriptionTitleAlign, setDescriptionTitleAlign] = useState<string>(currentDispOpts.descriptionTitleAlign ?? '');
  const [descriptionSubtitleSize, setDescriptionSubtitleSize] = useState<string>(currentDispOpts.descriptionSubtitleSize ?? '');
  const [descriptionSubtitleFont, setDescriptionSubtitleFont] = useState<string>(currentDispOpts.descriptionSubtitleFont ?? '');
  const [descriptionSubtitleItalic, setDescriptionSubtitleItalic] = useState<boolean>(currentDispOpts.descriptionSubtitleItalic ?? false);
  const [descriptionSubtitleColor, setDescriptionSubtitleColor] = useState<string>(currentDispOpts.descriptionSubtitleColor ?? '');
  const [descriptionSubtitleAlign, setDescriptionSubtitleAlign] = useState<string>(currentDispOpts.descriptionSubtitleAlign ?? '');
  const [aproposCardDefaults, setAproposCardDefaults] = useState<{titleSize: string; textSize: string}>(currentDispOpts.aproposCardDefaults ?? { titleSize: '', textSize: '' });
  const descTitleIconUploadRef = useRef<HTMLInputElement>(null);
  const descSubtitleIconUploadRef = useRef<HTMLInputElement>(null);
  const [savingAbout, setSavingAbout] = useState(false);

  // ── Heading icons for Blog / Guide / Contact / Reviews / Why-us titles ──
  const [blogTitleIcon,        setBlogTitleIcon]        = useState<string>(currentDispOpts.blogTitleIcon        ?? '');
  const [blogSubtitleIcon,     setBlogSubtitleIcon]     = useState<string>(currentDispOpts.blogSubtitleIcon     ?? '');
  const [guideTitleIcon,       setGuideTitleIcon]       = useState<string>(currentDispOpts.guideTitleIcon       ?? '');
  const [guideSubtitleIcon,    setGuideSubtitleIcon]    = useState<string>(currentDispOpts.guideSubtitleIcon    ?? '');
  const [contactTitleIcon,     setContactTitleIcon]     = useState<string>(currentDispOpts.contactTitleIcon     ?? '');
  const [reviewsTitleIcon,     setReviewsTitleIcon]     = useState<string>(currentDispOpts.reviewsTitleIcon     ?? '');
  const [reviewsFormTitleIcon, setReviewsFormTitleIcon] = useState<string>(currentDispOpts.reviewsFormTitleIcon ?? '');
  const [whySectionIcon,       setWhySectionIcon]       = useState<string>(currentDispOpts.whySectionIcon       ?? '');
  const [openBlogTitleIconPicker,        setOpenBlogTitleIconPicker]        = useState(false);
  const [openBlogSubtitleIconPicker,     setOpenBlogSubtitleIconPicker]     = useState(false);
  const [openGuideTitleIconPicker,       setOpenGuideTitleIconPicker]       = useState(false);
  const [openGuideSubtitleIconPicker,    setOpenGuideSubtitleIconPicker]    = useState(false);
  const [openContactTitleIconPicker,     setOpenContactTitleIconPicker]     = useState(false);
  const [openReviewsTitleIconPicker,     setOpenReviewsTitleIconPicker]     = useState(false);
  const [openReviewsFormTitleIconPicker, setOpenReviewsFormTitleIconPicker] = useState(false);
  const [openWhySectionIconPicker,       setOpenWhySectionIconPicker]       = useState(false);
  const blogTitleIconUploadRef        = useRef<HTMLInputElement>(null);
  const blogSubtitleIconUploadRef     = useRef<HTMLInputElement>(null);
  const guideTitleIconUploadRef       = useRef<HTMLInputElement>(null);
  const guideSubtitleIconUploadRef    = useRef<HTMLInputElement>(null);
  const contactTitleIconUploadRef     = useRef<HTMLInputElement>(null);
  const contactBookingIconUploadRef   = useRef<HTMLInputElement>(null);
  const reviewsTitleIconUploadRef     = useRef<HTMLInputElement>(null);
  const reviewsFormTitleIconUploadRef = useRef<HTMLInputElement>(null);
  const whySectionIconUploadRef       = useRef<HTMLInputElement>(null);
  const makeHeadingIconUpload = (setter: (url: string) => void) => async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file) return;
    try { const url = await uploadImage(file, localStorage.getItem('automoto_token')); setter(url); }
    catch { toast({ title: 'Erreur upload', variant: 'destructive' }); }
  };
  const handleBlogTitleIconUpload        = makeHeadingIconUpload(setBlogTitleIcon);
  const handleBlogSubtitleIconUpload     = makeHeadingIconUpload(setBlogSubtitleIcon);
  const handleGuideTitleIconUpload       = makeHeadingIconUpload(setGuideTitleIcon);
  const handleGuideSubtitleIconUpload    = makeHeadingIconUpload(setGuideSubtitleIcon);
  const handleContactTitleIconUpload     = makeHeadingIconUpload(setContactTitleIcon);
  const handleReviewsTitleIconUpload     = makeHeadingIconUpload(setReviewsTitleIcon);
  const handleReviewsFormTitleIconUpload = makeHeadingIconUpload(setReviewsFormTitleIcon);
  const handleWhySectionIconUpload       = makeHeadingIconUpload(setWhySectionIcon);

  // ── Avis inline editor ──
  const [reviewsPageTitle,     setReviewsPageTitle]     = useState<string>(currentDispOpts.reviewsPageTitle     ?? '');
  const [reviewsTitleBold,     setReviewsTitleBold]     = useState<boolean>(currentDispOpts.reviewsTitleBold     ?? true);
  const [reviewsTitleCaps,     setReviewsTitleCaps]     = useState<boolean>(currentDispOpts.reviewsTitleCaps     ?? false);
  const [reviewsTitleSize,     setReviewsTitleSize]     = useState<string>(currentDispOpts.reviewsTitleSize      ?? '');
  const [reviewsTitleFont,     setReviewsTitleFont]     = useState<string>(currentDispOpts.reviewsTitleFont      ?? '');
  const [reviewsFormTitle,     setReviewsFormTitle]     = useState<string>(currentDispOpts.reviewsFormTitle      ?? '');
  const [reviewsFormTitleBold, setReviewsFormTitleBold] = useState<boolean>(currentDispOpts.reviewsFormTitleBold ?? true);
  const [reviewsFormTitleCaps, setReviewsFormTitleCaps] = useState<boolean>(currentDispOpts.reviewsFormTitleCaps ?? false);
  const [savingAvis, setSavingAvis] = useState(false);
  const saveAvisTypography = async () => {
    setSavingAvis(true);
    try {
      const newOpts = JSON.stringify({ ...getLatestDispOpts(), reviewsPageTitle: reviewsPageTitle.trim(), reviewsTitleBold, reviewsTitleCaps, reviewsTitleSize, reviewsTitleFont, reviewsTitleIcon: reviewsTitleIcon.trim(), reviewsFormTitle: reviewsFormTitle.trim(), reviewsFormTitleBold, reviewsFormTitleCaps, reviewsFormTitleIcon: reviewsFormTitleIcon.trim() });
      const _upd = (old: any) => old ? { ...old, displayOptions: newOpts } : old;
      qc.setQueryData(['/api/dealers/my'], _upd);
      qc.setQueryData([`/api/dealers/${dealerId}`], _upd);
      postDisplayOptions(dealerId, newOpts);
      await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: newOpts }) }));
      toast({ title: 'Avis enregistré ✓' });
    } catch { toast({ title: 'Erreur', variant: 'destructive' }); }
    setSavingAvis(false);
  };

  const DESCRIPTION_SIZES = [
    { label: 'Défaut', value: '' }, { label: 'XS', value: 'xs' }, { label: 'S', value: 'sm' }, { label: 'M', value: 'base' },
    { label: 'L', value: 'lg' }, { label: 'XL', value: 'xl' },
  ];
  const handleDescTitleIconUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file) return;
    try { const url = await uploadImage(file, localStorage.getItem('automoto_token')); setDescriptionTitleIcon(url); }
    catch { toast({ title: 'Erreur upload', variant: 'destructive' }); }
  };
  const handleDescSubtitleIconUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file) return;
    try { const url = await uploadImage(file, localStorage.getItem('automoto_token')); setDescriptionSubtitleIcon(url); }
    catch { toast({ title: 'Erreur upload', variant: 'destructive' }); }
  };
  const saveAbout = async () => {
    setSavingAbout(true);
    try {
      const newOpts = JSON.stringify({ ...getLatestDispOpts(), descriptionSize, descriptionTitleSize, descriptionFont, descriptionTitleFont, descriptionTitleBold, descriptionTitleCaps, descriptionTitleItalic, descriptionTitleColor, descriptionTitleAlign, descriptionSubtitleBold, descriptionSubtitleCaps, descriptionSubtitleItalic, descriptionSubtitleColor, descriptionSubtitleAlign, descriptionSubtitleSize, descriptionSubtitleFont, descriptionTitle: descriptionTitle.trim() || 'À propos', descriptionSubtitle: descriptionSubtitle.trim(), descriptionTitleIcon: descriptionTitleIcon.trim(), descriptionSubtitleIcon: descriptionSubtitleIcon.trim(), descriptionCardShadow, aproposCardDefaults });
      const _uq10 = (old: any) => old ? { ...old, displayOptions: newOpts } : old; qc.setQueryData(['/api/dealers/my'], _uq10); qc.setQueryData([`/api/dealers/${dealerId}`], _uq10);
      await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ description: aboutText.trim() || null, displayOptions: newOpts }) }));
      const _upd = (old: any) => old ? { ...old, displayOptions: newOpts } : old;
      qc.setQueryData(['/api/dealers/my'], _upd);
      qc.setQueryData([`/api/dealers/${dealerId}`], _upd);
      postDisplayOptions(dealerId, newOpts);
      toast({ title: 'À propos enregistré ✓' });
    } catch { toast({ title: 'Erreur', variant: 'destructive' }); }
    setSavingAbout(false);
  };

  // ── Promo video ──
  // Derive URL and thumbnail directly from currentDispOpts (updated every render from dealer prop).
  // "fresh" state is a transient overlay set immediately on upload so the UI updates before the
  // query invalidation/refetch completes; it never resets the server value.
  const [freshVideoUrl, setFreshVideoUrl] = useState<string>('');
  const [freshThumbnail, setFreshThumbnail] = useState<string>('');
  const promoVideoUrl = freshVideoUrl || currentDispOpts.promoVideoUrl || '';
  const promoVideoThumbnail = freshThumbnail || currentDispOpts.promoVideoThumbnail || '';
  // showPromoVideo needs useState because the user can toggle it locally
  const [showPromoVideo, setShowPromoVideo] = useState<boolean>(currentDispOpts.showPromoVideo !== false);
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [uploadingThumbnail, setUploadingThumbnail] = useState(false);
  const promoVideoRef = React.useRef<HTMLInputElement>(null);
  const promoThumbRef = React.useRef<HTMLInputElement>(null);
  const [ytInput, setYtInput] = useState('');
  const [savingYt, setSavingYt] = useState(false);
  const saveYtUrl = async () => {
    const url = ytInput.trim();
    if (!url) return;
    setSavingYt(true);
    try {
      const newOpts = JSON.stringify({ ...getLatestDispOpts(), promoVideoUrl: url, showPromoVideo: true });
      const _uq11 = (old: any) => old ? { ...old, displayOptions: newOpts } : old; qc.setQueryData(['/api/dealers/my'], _uq11); qc.setQueryData([`/api/dealers/${dealerId}`], _uq11);
      await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: newOpts }) }));
      const _upd = (old: any) => old ? { ...old, displayOptions: newOpts } : old;
      qc.setQueryData(['/api/dealers/my'], _upd);
      qc.setQueryData([`/api/dealers/${dealerId}`], _upd);
      setYtInput('');
      toast({ title: 'Lien YouTube enregistré ✓' });
    } catch { toast({ title: 'Erreur', variant: 'destructive' }); }
    setSavingYt(false);
  };
  const togglePromoVideoVisibility = async () => {
    const next = !showPromoVideo;
    setShowPromoVideo(next);
    try {
      const newOpts = JSON.stringify({ ...getLatestDispOpts(), showPromoVideo: next });
      const _uq12 = (old: any) => old ? { ...old, displayOptions: newOpts } : old; qc.setQueryData(['/api/dealers/my'], _uq12); qc.setQueryData([`/api/dealers/${dealerId}`], _uq12);
      await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: newOpts }) }));
      const _upd = (old: any) => old ? { ...old, displayOptions: newOpts } : old;
      qc.setQueryData(['/api/dealers/my'], _upd);
      qc.setQueryData([`/api/dealers/${dealerId}`], _upd);
    } catch { toast({ title: 'Erreur', variant: 'destructive' }); setShowPromoVideo(!next); }
  };

  const handleVideoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingVideo(true);
    try {
      const token = localStorage.getItem('automoto_token');
      const url = await uploadImage(file, token);
      setFreshVideoUrl(url);
      const newOpts = JSON.stringify({ ...getLatestDispOpts(), promoVideoUrl: url });
      const _uq13 = (old: any) => old ? { ...old, displayOptions: newOpts } : old; qc.setQueryData(['/api/dealers/my'], _uq13); qc.setQueryData([`/api/dealers/${dealerId}`], _uq13);
      await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: newOpts }) }));
      const _upd = (old: any) => old ? { ...old, displayOptions: newOpts } : old;
      qc.setQueryData(['/api/dealers/my'], _upd);
      qc.setQueryData([`/api/dealers/${dealerId}`], _upd);
      toast({ title: 'Vidéo enregistrée ✓' });
    } catch { toast({ title: 'Erreur lors du téléchargement', variant: 'destructive' }); }
    setUploadingVideo(false);
  };

  const removePromoVideo = async () => {
    setFreshVideoUrl('');
    try {
      const newOpts = JSON.stringify({ ...getLatestDispOpts(), promoVideoUrl: null });
      const _uq14 = (old: any) => old ? { ...old, displayOptions: newOpts } : old; qc.setQueryData(['/api/dealers/my'], _uq14); qc.setQueryData([`/api/dealers/${dealerId}`], _uq14);
      await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: newOpts }) }));
      const _upd = (old: any) => old ? { ...old, displayOptions: newOpts } : old;
      qc.setQueryData(['/api/dealers/my'], _upd);
      qc.setQueryData([`/api/dealers/${dealerId}`], _upd);
      toast({ title: 'Vidéo supprimée ✓' });
    } catch { toast({ title: 'Erreur', variant: 'destructive' }); }
  };

  const handleThumbnailUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingThumbnail(true);
    try {
      const token = localStorage.getItem('automoto_token');
      const url = await uploadImage(file, token);
      setFreshThumbnail(url);
      const newOpts = JSON.stringify({ ...getLatestDispOpts(), promoVideoThumbnail: url });
      const _uq15 = (old: any) => old ? { ...old, displayOptions: newOpts } : old; qc.setQueryData(['/api/dealers/my'], _uq15); qc.setQueryData([`/api/dealers/${dealerId}`], _uq15);
      await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: newOpts }) }));
      const _upd = (old: any) => old ? { ...old, displayOptions: newOpts } : old;
      qc.setQueryData(['/api/dealers/my'], _upd);
      qc.setQueryData([`/api/dealers/${dealerId}`], _upd);
      toast({ title: 'Miniature enregistrée ✓' });
    } catch { toast({ title: 'Erreur lors du téléchargement', variant: 'destructive' }); }
    setUploadingThumbnail(false);
  };

  const removePromoVideoThumbnail = async () => {
    setFreshThumbnail('');
    try {
      const newOpts = JSON.stringify({ ...getLatestDispOpts(), promoVideoThumbnail: null });
      const _uq16 = (old: any) => old ? { ...old, displayOptions: newOpts } : old; qc.setQueryData(['/api/dealers/my'], _uq16); qc.setQueryData([`/api/dealers/${dealerId}`], _uq16);
      await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: newOpts }) }));
      const _upd = (old: any) => old ? { ...old, displayOptions: newOpts } : old;
      qc.setQueryData(['/api/dealers/my'], _upd);
      qc.setQueryData([`/api/dealers/${dealerId}`], _upd);
    } catch { toast({ title: 'Erreur', variant: 'destructive' }); }
  };

  // ── Contact inline editor ──
  const [contactCity,    setContactCity]    = useState<string>(dealer?.city    ?? '');
  const [contactAddress, setContactAddress] = useState<string>(dealer?.address ?? '');
  const [contactPhone,   setContactPhone]   = useState<string>(dealer?.phone   ?? '');
  const [contactEmail,   setContactEmail]   = useState<string>(dealer?.email   ?? '');
  const [savingContact, setSavingContact] = useState(false);
  const [contactCardShadow, setContactCardShadow] = useState<boolean>(currentDispOpts.contactCardShadow ?? false);
  // ── Contact typography ──
  const [contactPageTitle,        setContactPageTitle]        = useState<string>(currentDispOpts.contactPageTitle        ?? '');
  const [contactTitleBold,        setContactTitleBold]        = useState<boolean>(currentDispOpts.contactTitleBold        ?? true);
  const [contactTitleCaps,        setContactTitleCaps]        = useState<boolean>(currentDispOpts.contactTitleCaps        ?? false);
  const [contactTitleSize,        setContactTitleSize]        = useState<string>(currentDispOpts.contactTitleSize         ?? '');
  const [contactTitleFont,        setContactTitleFont]        = useState<string>(currentDispOpts.contactTitleFont         ?? '');
  const [contactBookingTitle,     setContactBookingTitle]     = useState<string>(currentDispOpts.contactBookingTitle      ?? '');
  const [contactBookingTitleBold, setContactBookingTitleBold] = useState<boolean>(currentDispOpts.contactBookingTitleBold ?? true);
  const [contactBookingTitleCaps, setContactBookingTitleCaps] = useState<boolean>(currentDispOpts.contactBookingTitleCaps ?? false);
  const [contactBookingTitleSize, setContactBookingTitleSize] = useState<string>(currentDispOpts.contactBookingTitleSize ?? '');
  const [contactBookingTitleFont, setContactBookingTitleFont] = useState<string>(currentDispOpts.contactBookingTitleFont ?? '');
  const [contactBookingTitleIcon, setContactBookingTitleIcon] = useState<string>(currentDispOpts.contactBookingTitleIcon ?? '');
  const [openContactBookingIconPicker, setOpenContactBookingIconPicker] = useState(false);
  const handleContactBookingIconUpload = makeHeadingIconUpload(setContactBookingTitleIcon);
  const [contactBookingSubtitle,     setContactBookingSubtitle]     = useState<string>(currentDispOpts.contactBookingSubtitle     ?? '');
  const [contactBookingSubtitleBold, setContactBookingSubtitleBold] = useState<boolean>(currentDispOpts.contactBookingSubtitleBold ?? false);
  const [contactBookingSubtitleCaps, setContactBookingSubtitleCaps] = useState<boolean>(currentDispOpts.contactBookingSubtitleCaps ?? false);
  const [contactBookingSubtitleSize, setContactBookingSubtitleSize] = useState<string>(currentDispOpts.contactBookingSubtitleSize ?? '');
  const [contactBookingSubtitleFont, setContactBookingSubtitleFont] = useState<string>(currentDispOpts.contactBookingSubtitleFont ?? '');
  const [contactBookingSubtitleIcon, setContactBookingSubtitleIcon] = useState<string>(currentDispOpts.contactBookingSubtitleIcon ?? '');
  const [openContactBookingSubIconPicker, setOpenContactBookingSubIconPicker] = useState(false);
  const handleContactBookingSubIconUpload = makeHeadingIconUpload(setContactBookingSubtitleIcon);
  const contactBookingSubIconUploadRef = useRef<HTMLInputElement>(null);
  const [contactBranchesTitle,     setContactBranchesTitle]     = useState<string>(currentDispOpts.contactBranchesTitle     ?? '');
  const [contactBranchesTitleBold, setContactBranchesTitleBold] = useState<boolean>(currentDispOpts.contactBranchesTitleBold ?? true);
  const [contactBranchesTitleCaps, setContactBranchesTitleCaps] = useState<boolean>(currentDispOpts.contactBranchesTitleCaps ?? false);
  const [contactBranchesTitleSize, setContactBranchesTitleSize] = useState<string>(currentDispOpts.contactBranchesTitleSize ?? '');
  const [contactBranchesTitleFont, setContactBranchesTitleFont] = useState<string>(currentDispOpts.contactBranchesTitleFont ?? '');
  const [contactBranchesTitleIcon, setContactBranchesTitleIcon] = useState<string>(currentDispOpts.contactBranchesTitleIcon ?? '');
  const [openContactBranchesIconPicker, setOpenContactBranchesIconPicker] = useState(false);
  const handleContactBranchesIconUpload = makeHeadingIconUpload(setContactBranchesTitleIcon);
  const contactBranchesIconUploadRef = useRef<HTMLInputElement>(null);
  const [contactBranchesSubtitle,     setContactBranchesSubtitle]     = useState<string>(currentDispOpts.contactBranchesSubtitle     ?? '');
  const [contactBranchesSubtitleBold, setContactBranchesSubtitleBold] = useState<boolean>(currentDispOpts.contactBranchesSubtitleBold ?? false);
  const [contactBranchesSubtitleCaps, setContactBranchesSubtitleCaps] = useState<boolean>(currentDispOpts.contactBranchesSubtitleCaps ?? false);
  const [contactBranchesSubtitleSize, setContactBranchesSubtitleSize] = useState<string>(currentDispOpts.contactBranchesSubtitleSize ?? '');
  const [contactBranchesSubtitleFont, setContactBranchesSubtitleFont] = useState<string>(currentDispOpts.contactBranchesSubtitleFont ?? '');
  const [contactBranchesSubtitleIcon, setContactBranchesSubtitleIcon] = useState<string>(currentDispOpts.contactBranchesSubtitleIcon ?? '');
  const [openContactBranchesSubIconPicker, setOpenContactBranchesSubIconPicker] = useState(false);
  const handleContactBranchesSubIconUpload = makeHeadingIconUpload(setContactBranchesSubtitleIcon);
  const contactBranchesSubIconUploadRef = useRef<HTMLInputElement>(null);
  const [savingContactTypo, setSavingContactTypo] = useState(false);
  const saveContactTypography = async () => {
    setSavingContactTypo(true);
    try {
      const newOpts = JSON.stringify({ ...getLatestDispOpts(), contactPageTitle: contactPageTitle.trim(), contactTitleBold, contactTitleCaps, contactTitleSize, contactTitleFont, contactTitleIcon: contactTitleIcon.trim(), contactBookingTitle: contactBookingTitle.trim(), contactBookingTitleBold, contactBookingTitleCaps, contactBookingTitleSize, contactBookingTitleFont, contactBookingTitleIcon: contactBookingTitleIcon.trim(), contactBookingSubtitle: contactBookingSubtitle.trim(), contactBookingSubtitleBold, contactBookingSubtitleCaps, contactBookingSubtitleSize, contactBookingSubtitleFont, contactBookingSubtitleIcon: contactBookingSubtitleIcon.trim(), contactBranchesTitle: contactBranchesTitle.trim(), contactBranchesTitleBold, contactBranchesTitleCaps, contactBranchesTitleSize, contactBranchesTitleFont, contactBranchesTitleIcon: contactBranchesTitleIcon.trim(), contactBranchesSubtitle: contactBranchesSubtitle.trim(), contactBranchesSubtitleBold, contactBranchesSubtitleCaps, contactBranchesSubtitleSize, contactBranchesSubtitleFont, contactBranchesSubtitleIcon: contactBranchesSubtitleIcon.trim() });
      const _upd = (old: any) => old ? { ...old, displayOptions: newOpts } : old;
      qc.setQueryData(['/api/dealers/my'], _upd);
      qc.setQueryData([`/api/dealers/${dealerId}`], _upd);
      postDisplayOptions(dealerId, newOpts);
      await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: newOpts }) }));
      toast({ title: 'Contact enregistré ✓' });
    } catch { toast({ title: 'Erreur', variant: 'destructive' }); }
    setSavingContactTypo(false);
  };
  const saveContact = async () => {
    setSavingContact(true);
    try {
      const newOpts = JSON.stringify({ ...getLatestDispOpts(), contactCardShadow });
      postDisplayOptions(dealerId, newOpts);
      const _uq17 = (old: any) => old ? { ...old, displayOptions: newOpts } : old; qc.setQueryData(['/api/dealers/my'], _uq17); qc.setQueryData([`/api/dealers/${dealerId}`], _uq17);
      await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ city: contactCity.trim() || null, address: contactAddress.trim() || null, phone: contactPhone.trim() || null, email: contactEmail.trim() || null, displayOptions: newOpts }) }));
      const _upd = (old: any) => old ? { ...old, displayOptions: newOpts } : old;
      qc.setQueryData(['/api/dealers/my'], _upd);
      qc.setQueryData([`/api/dealers/${dealerId}`], _upd);
      toast({ title: 'Contact enregistré ✓' });
    } catch { toast({ title: 'Erreur', variant: 'destructive' }); }
    setSavingContact(false);
  };

  // ── Footer link sections ──
  const parseFooterSections = (raw: unknown): FooterSection[] => {
    if (!Array.isArray(raw)) return [];
    return raw
      .filter(s => s !== null && typeof s === 'object' && typeof s.title === 'string' && Array.isArray(s.links))
      .map(s => ({
        id:    typeof s.id === 'string' ? s.id : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        title: s.title as string,
        links: (s.links as unknown[]).filter(
          l => l !== null && typeof l === 'object' && typeof (l as any).label === 'string' && typeof (l as any).url === 'string'
        ).map(l => ({
          id:    typeof (l as any).id === 'string' ? (l as any).id : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
          label: (l as any).label as string,
          url:   (l as any).url   as string,
        })),
      }));
  };
  const [footerSections, setFooterSections] = useState<FooterSection[]>(() => parseFooterSections(currentDispOpts.footerSections));
  const [savingFooter, setSavingFooter] = useState(false);
  const saveFooterSections = async (sections: FooterSection[]) => {
    setSavingFooter(true);
    try {
      const newOpts = JSON.stringify({ ...getLatestDispOpts(), footerSections: sections });
      const _upd = (old: any) => old ? { ...old, displayOptions: newOpts } : old;
      qc.setQueryData(['/api/dealers/my'], _upd);
      qc.setQueryData([`/api/dealers/${dealerId}`], _upd);
      postDisplayOptions(dealerId, newOpts);
      await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: newOpts }) }));
      toast({ title: 'Footer mis à jour ✓' });
    } catch { toast({ title: 'Erreur', variant: 'destructive' }); }
    setSavingFooter(false);
  };

  // ── Blog / Guide posts ──
  // Fetched from the new dealer_posts table via API
  const { data: blogPostsData = [], refetch: refetchBlogPosts } = useQuery({
    queryKey: ['dealerPosts', dealerId, 'blog'],
    queryFn: () => customFetch<any[]>(`/api/dealers/${dealerId}/posts?kind=blog`),
    enabled: !!dealerId,
  });
  const { data: guidePostsData = [], refetch: refetchGuidePosts } = useQuery({
    queryKey: ['dealerPosts', dealerId, 'guide'],
    queryFn: () => customFetch<any[]>(`/api/dealers/${dealerId}/posts?kind=guide`),
    enabled: !!dealerId,
  });
  const blogPosts: Post[] = blogPostsData as Post[];
  const guidePosts: Post[] = guidePostsData as Post[];
  const [addingPost,        setAddingPost]        = useState<'blog' | 'guide' | null>(null);
  const [newPostTitle,      setNewPostTitle]       = useState('');
  const [newPostImage,      setNewPostImage]       = useState('');
  const [newPostBody,       setNewPostBody]        = useState('');
  const [uploadingPostImg,  setUploadingPostImg]   = useState(false);
  const [savingPosts,       setSavingPosts]        = useState<'blog' | 'guide' | null>(null);
  const postImgRef = React.useRef<HTMLInputElement>(null);
  const [newPostIntro,        setNewPostIntro]       = useState('');
  const [newPostSections,     setNewPostSections]    = useState<PostSection[]>([]);
  const [uploadingSectionImg, setUploadingSectionImg]= useState(false);
  const sectionImgRef         = React.useRef<HTMLInputElement>(null);
  const uploadingSectionIdxRef = React.useRef<number>(-1);
  const [newPostSeoTitle,       setNewPostSeoTitle]       = useState('');
  const [newPostSeoDescription, setNewPostSeoDescription] = useState('');
  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  // ── Blog / Guide page meta (title, subtitle) ──
  const [blogTitle,    setBlogTitle]    = useState<string>(() => currentDispOpts.blogTitle    ?? '');
  const [blogSubtitle, setBlogSubtitle] = useState<string>(() => currentDispOpts.blogSubtitle ?? '');
  const [guideTitle,    setGuideTitle]    = useState<string>(() => currentDispOpts.guideTitle    ?? '');
  const [guideSubtitle, setGuideSubtitle] = useState<string>(() => currentDispOpts.guideSubtitle ?? '');
  const [blogTitleStyle,    setBlogTitleStyle]    = React.useState<PageTitleStyle>(() => currentDispOpts.blogTitleStyle    ?? {});
  const [blogSubtitleStyle, setBlogSubtitleStyle] = React.useState<PageTitleStyle>(() => currentDispOpts.blogSubtitleStyle ?? {});
  const [guideTitleStyle,    setGuideTitleStyle]    = React.useState<PageTitleStyle>(() => currentDispOpts.guideTitleStyle    ?? {});
  const [guideSubtitleStyle, setGuideSubtitleStyle] = React.useState<PageTitleStyle>(() => currentDispOpts.guideSubtitleStyle ?? {});
  const [blogCardDefaults,  setBlogCardDefaults]  = React.useState<{titleSize:string,textSize:string}>(() => currentDispOpts.blogCardDefaults  ?? {titleSize:'',textSize:''});
  const [guideCardDefaults, setGuideCardDefaults] = React.useState<{titleSize:string,textSize:string}>(() => currentDispOpts.guideCardDefaults ?? {titleSize:'',textSize:''});
  const [savingPageMeta, setSavingPageMeta] = useState<'blog' | 'guide' | null>(null);
  // Keep posts + titles in sync when dealer data reloads (e.g. after a PATCH or page focus)
  useEffect(() => {
    if (!dealer?.displayOptions) return;
    try {
      const opts = latestDispOptsRaw(dealer?.displayOptions);
      setBlogTitle(opts.blogTitle    ?? '');
      setBlogSubtitle(opts.blogSubtitle ?? '');
      setGuideTitle(opts.guideTitle    ?? '');
      setGuideSubtitle(opts.guideSubtitle ?? '');
      setBlogTitleStyle(opts.blogTitleStyle       ?? {});
      setBlogSubtitleStyle(opts.blogSubtitleStyle ?? {});
      setGuideTitleStyle(opts.guideTitleStyle       ?? {});
      setGuideSubtitleStyle(opts.guideSubtitleStyle ?? {});
      setBlogCardDefaults(opts.blogCardDefaults  ?? {titleSize:'',textSize:''});
      setGuideCardDefaults(opts.guideCardDefaults ?? {titleSize:'',textSize:''});
    } catch {}
  }, [dealer?.displayOptions]);
  const _hasOverride = (s: PageTitleStyle) => Object.values(s).some(v => v !== undefined && v !== '');
  const savePageMeta = async (type: 'blog' | 'guide', title: string, subtitle: string, titleStyle: PageTitleStyle = {}, subtitleStyle: PageTitleStyle = {}, cardDefaults?: {titleSize:string,textSize:string}) => {
    setSavingPageMeta(type);
    const titleKey         = type === 'blog' ? 'blogTitle'         : 'guideTitle';
    const subtitleKey      = type === 'blog' ? 'blogSubtitle'      : 'guideSubtitle';
    const titleStyleKey    = type === 'blog' ? 'blogTitleStyle'    : 'guideTitleStyle';
    const subtitleStyleKey = type === 'blog' ? 'blogSubtitleStyle' : 'guideSubtitleStyle';
    const cardDefaultsKey  = type === 'blog' ? 'blogCardDefaults'  : 'guideCardDefaults';
    const titleIconKey     = type === 'blog' ? 'blogTitleIcon'     : 'guideTitleIcon';
    const subtitleIconKey  = type === 'blog' ? 'blogSubtitleIcon'  : 'guideSubtitleIcon';
    const titleIconVal     = (type === 'blog' ? blogTitleIcon     : guideTitleIcon).trim();
    const subtitleIconVal  = (type === 'blog' ? blogSubtitleIcon  : guideSubtitleIcon).trim();
    try {
      const newOpts = JSON.stringify({ ...getLatestDispOpts(), [titleKey]: title.trim() || undefined, [subtitleKey]: subtitle.trim() || undefined, [titleStyleKey]: _hasOverride(titleStyle) ? titleStyle : undefined, [subtitleStyleKey]: _hasOverride(subtitleStyle) ? subtitleStyle : undefined, [cardDefaultsKey]: cardDefaults, [titleIconKey]: titleIconVal, [subtitleIconKey]: subtitleIconVal });
      const _uq18 = (old: any) => old ? { ...old, displayOptions: newOpts } : old; qc.setQueryData(['/api/dealers/my'], _uq18); qc.setQueryData([`/api/dealers/${dealerId}`], _uq18);
      await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: newOpts }) }));
      // Use setQueryData only (no invalidateQueries) so blogPosts/guidePosts state is not reset by a refetch
      const _upd = (old: any) => old ? { ...old, displayOptions: newOpts } : old;
      qc.setQueryData(['/api/dealers/my'], _upd);
      qc.setQueryData([`/api/dealers/${dealerId}`], _upd);
      postDisplayOptions(dealerId, newOpts);
      toast({ title: 'Enregistré ✓' });
    } catch { toast({ title: 'Erreur', variant: 'destructive' }); }
    setSavingPageMeta(null);
  };
  const [annoncesShowBy,  setAnnoncesShowBy]  = useState<string>(currentDispOpts.annoncesShowBy  ?? 'none');
  const [annoncesShowTag, setAnnoncesShowTag] = useState<string>(currentDispOpts.annoncesShowTag ?? 'new-arrival');

  const saveLayoutOptions = async (cols: ListingsColumns, mode: ListingsMode, rows: ListingsRows) => {
    setSavingLayout(true);
    try {
      const newOpts = JSON.stringify({ ...getLatestDispOpts(), listingsColumns: cols, listingsMode: mode, listingsRows: rows });
      const _uq19 = (old: any) => old ? { ...old, displayOptions: newOpts } : old; qc.setQueryData(['/api/dealers/my'], _uq19); qc.setQueryData([`/api/dealers/${dealerId}`], _uq19);
      await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: newOpts }) }));
      const _upd = (old: any) => old ? { ...old, displayOptions: newOpts } : old;
      qc.setQueryData(['/api/dealers/my'], _upd);
      qc.setQueryData([`/api/dealers/${dealerId}`], _upd);
      postDisplayOptions(dealerId, newOpts);
      toast({ title: 'Mise en page enregistrée ✓' });
    } catch { toast({ title: 'Erreur', variant: 'destructive' }); }
    setSavingLayout(false);
  };
  const saveAnnoncesShowBy = async (showBy: string, showTag: string) => {
    try {
      const newOpts = JSON.stringify({ ...getLatestDispOpts(), annoncesShowBy: showBy, annoncesShowTag: showTag });
      const _uq20 = (old: any) => old ? { ...old, displayOptions: newOpts } : old; qc.setQueryData(['/api/dealers/my'], _uq20); qc.setQueryData([`/api/dealers/${dealerId}`], _uq20);
      await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: newOpts }) }));
      const _upd = (old: any) => old ? { ...old, displayOptions: newOpts } : old;
      qc.setQueryData(['/api/dealers/my'], _upd);
      qc.setQueryData([`/api/dealers/${dealerId}`], _upd);
      postDisplayOptions(dealerId, newOpts);
      toast({ title: 'Mise en page enregistrée ✓' });
    } catch { toast({ title: 'Erreur', variant: 'destructive' }); }
  };

  // ── Info cards ──
  type InfoCard = { _id: number; icon: string; subtitleIcon: string; title: string; subtitle: string; text: string; cta: string; ctaUrl: string; ctaAlign: string; size: 'sm' | 'lg' | 'banner-md' | 'banner' | 'vertical-lg' | 'vertical-md' | 'divider' | 'cta-strip' | 'testimonial' | 'team-member' | 'faq'; bgColor?: string; faqTextColor?: string; faqTitleColor?: string; faqBodyColor?: string; titleSize: string; textSize: string; titleFont: string; textFont: string; titleBold?: boolean; titleItalic?: boolean; titleCaps?: boolean; subtitleBold?: boolean; subtitleItalic?: boolean; subtitleCaps?: boolean; subtitleFont?: string; image: string; shadow: boolean; sectionTitle?: string; sectionSubtitle?: string; sectionTitleFont?: string; sectionTitleSize?: string; sectionTitleBold?: boolean; sectionTitleItalic?: boolean; sectionTitleCaps?: boolean; sectionTitleColor?: string; sectionTitleIcon?: string; };
  type PageTitleStyle = { font?: string; size?: string; bold?: boolean; italic?: boolean; caps?: boolean; color?: string; align?: 'left'|'center'|'right' };
  const INFO_FONT_SIZES = [
    { label: 'Défaut', value: '' }, { label: 'XS', value: 'xs' }, { label: 'S', value: 'sm' }, { label: 'M', value: 'base' },
    { label: 'L', value: 'lg' }, { label: 'XL', value: 'xl' },
  ];
  // Title pickers map their tokens through the WIDENED title scale on the storefront
  // (sm:0.875 base:1.125 lg:1.5 xl:2 2xl:2.75). Offer the same chip labels as the
  // global TITLE_SIZES scale so card titles can reach the larger sizes.
  const INFO_TITLE_SIZES = [
    { label: 'Défaut', value: '' }, { label: 'XS', value: 'sm' }, { label: 'S', value: 'base' }, { label: 'M', value: 'lg' },
    { label: 'L', value: 'xl' }, { label: 'XL', value: '2xl' }, { label: '2XL', value: '3xl' }, { label: '3XL', value: '4xl' },
  ];
  const INFO_TEXT_SIZES  = INFO_FONT_SIZES;
  const [infoCardsTitle, setInfoCardsTitle] = useState<string>(currentDispOpts.infoCardsTitle ?? '');
  const [infoCards, setInfoCards] = useState<InfoCard[]>(
    ((Array.isArray(currentDispOpts.infoCards) ? currentDispOpts.infoCards : []) as any).map((x: any, i: number) => ({
      _id: i, icon: x.icon ?? 'Star', subtitleIcon: x.subtitleIcon ?? '', title: x.title ?? '', subtitle: x.subtitle ?? '', text: x.text ?? '', cta: x.cta ?? '', ctaUrl: x.ctaUrl ?? '', ctaAlign: x.ctaAlign ?? 'left', size: x.size ?? 'lg',
      titleSize: (x.titleSize === 'base' || x.titleSize === 'sm' ? '' : x.titleSize) ?? '', textSize: (x.textSize === 'sm' ? '' : x.textSize) ?? '', titleFont: x.titleFont ?? '', textFont: x.textFont ?? '', titleBold: x.titleBold ?? true, titleCaps: x.titleCaps ?? (x.size === 'lg' || x.size === 'banner' ? true : false), subtitleBold: x.subtitleBold ?? true, subtitleCaps: x.subtitleCaps ?? (x.size === 'sm' ? true : false), image: x.image ?? '',
    }))
  );
  const [openInfoIconPicker, setOpenInfoIconPicker] = useState<number | null>(null);
  const [uploadingInfoIconId, setUploadingInfoIconId] = useState<number | null>(null);
  const [uploadingBannerImageId, setUploadingBannerImageId] = useState<number | null>(null);
  const [openInfoSubtitleIconPicker, setOpenInfoSubtitleIconPicker] = useState<number | null>(null);
  const infoSubtitleIconUploadRef = React.useRef<HTMLInputElement>(null);
  const uploadingInfoSubtitleIconTarget = React.useRef<number | null>(null);
  const infoIconUploadRef = React.useRef<HTMLInputElement>(null);
  const bannerImageUploadRef = React.useRef<HTMLInputElement>(null);
  const nextInfoId = React.useRef(infoCards.length);
  const [lastAddedInfoId, setLastAddedInfoId] = useState<number | null>(null);
  const [infoCtaLinkModes, setInfoCtaLinkModes] = useState<Record<number, 'page' | 'external'>>({});
  const [savingInfoCards, setSavingInfoCards] = useState(false);

  // ── Home page info cards ──
  const [homeInfoCards, setHomeInfoCards] = React.useState<InfoCard[]>(
    ((Array.isArray(currentDispOpts.homeInfoCards) ? currentDispOpts.homeInfoCards : []) as any).map((x: any, i: number) => ({
      _id: i, icon: x.icon ?? '', subtitleIcon: x.subtitleIcon ?? '', title: x.title ?? '',
      subtitle: x.subtitle ?? '', text: x.text ?? '', cta: x.cta ?? '', ctaUrl: x.ctaUrl ?? '',
      ctaAlign: x.ctaAlign ?? 'left', size: x.size ?? 'lg',
      bgColor: x.bgColor ?? '', faqTextColor: x.faqTextColor ?? '',
      titleSize: x.titleSize ?? '', textSize: x.textSize ?? '', titleFont: x.titleFont ?? '',
      textFont: x.textFont ?? '', titleBold: x.titleBold, titleItalic: x.titleItalic, titleCaps: x.titleCaps,
      subtitleBold: x.subtitleBold, subtitleItalic: x.subtitleItalic, subtitleCaps: x.subtitleCaps, subtitleFont: x.subtitleFont ?? '',
      image: x.image ?? '', shadow: x.shadow ?? false,
      sectionTitle: x.sectionTitle ?? '', sectionSubtitle: x.sectionSubtitle ?? '', sectionTitleIcon: x.sectionTitleIcon ?? '',
      sectionTitleFont: x.sectionTitleFont ?? '', sectionTitleSize: x.sectionTitleSize ?? '',
      sectionTitleBold: x.sectionTitleBold, sectionTitleItalic: x.sectionTitleItalic, sectionTitleCaps: x.sectionTitleCaps, sectionTitleColor: x.sectionTitleColor ?? '',
    }))
  );
  const nextHomeInfoId = React.useRef(homeInfoCards.length);
  const [savingHomeCards, setSavingHomeCards] = React.useState(false);
  // Shared save helper — broadcasts so open storefront tabs update live, and
  // invalidates the storefront's own query key (not just /dealers/my).
  const _persistHomeInfoCards = (cards: InfoCard[]) => {
    const clean = cards.map(({ _id, ...rest }) => rest);
    const newOpts = JSON.stringify({ ...getLatestDispOpts(), homeInfoCards: clean });
    postDisplayOptions(dealerId, newOpts);
    const _uq21 = (old: any) => old ? { ...old, displayOptions: newOpts } : old; qc.setQueryData(['/api/dealers/my'], _uq21); qc.setQueryData([`/api/dealers/${dealerId}`], _uq21);
    queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: newOpts }) }))
      .then(() => {
      })
      .catch(() => toast({ title: 'Erreur lors de la sauvegarde', variant: 'destructive' }));
  };

  const handleHomeInfoCardDragEnd = (event: any) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    // Compute new order from the current snapshot (safe — drag events are never
    // called during render, so reading homeInfoCards directly is fine).
    const oldIdx = homeInfoCards.findIndex(c => c._id === (active.id as number));
    const newIdx = homeInfoCards.findIndex(c => c._id === (over.id as number));
    if (oldIdx < 0 || newIdx < 0) return;
    const reordered = arrayMove(homeInfoCards, oldIdx, newIdx);

    // Re-enforce Q&A grouping: if FAQ cards are no longer contiguous after the
    // drag, re-cluster them at the position of the first FAQ in the reordered array.
    const faqCards = reordered.filter(c => c.size === 'faq');
    let result: typeof reordered = reordered;
    if (faqCards.length > 1) {
      const faqIndices = reordered.reduce((acc: number[], c, i) =>
        c.size === 'faq' ? [...acc, i] : acc, []);
      const contiguous = faqIndices.every((idx, i) =>
        i === 0 || idx === faqIndices[i - 1] + 1);
      if (!contiguous) {
        result = [];
        let faqsPlaced = false;
        for (const card of reordered) {
          if (card.size === 'faq') {
            if (!faqsPlaced) { faqCards.forEach(f => result.push(f)); faqsPlaced = true; }
          } else {
            result.push(card);
          }
        }
      }
    }

    setHomeInfoCards(result);
    _persistHomeInfoCards(result);
  };

  const saveHomeInfoCards = async (cards: InfoCard[]) => {
    setSavingHomeCards(true);
    try {
      const clean = cards.map(({ _id, ...rest }) => rest);
      const newOpts = JSON.stringify({ ...getLatestDispOpts(), homeInfoCards: clean });
      postDisplayOptions(dealerId, newOpts);
      const _uq22 = (old: any) => old ? { ...old, displayOptions: newOpts } : old; qc.setQueryData(['/api/dealers/my'], _uq22); qc.setQueryData([`/api/dealers/${dealerId}`], _uq22);
      await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: newOpts }) }));
      toast({ title: 'Fiches enregistrées ✓' });
    } catch { toast({ title: 'Erreur', variant: 'destructive' }); }
    setSavingHomeCards(false);
  };
  const addHomeInfoCard = () => {
    const id = nextHomeInfoId.current++;
    setHomeInfoCards(prev => [...prev, { _id: id, icon: 'Star', subtitleIcon: '', title: '', subtitle: '', text: '', cta: '', ctaUrl: '', ctaAlign: 'left', size: 'lg' as InfoCard['size'], bgColor: '', faqTextColor: '', titleSize: '', textSize: '', titleFont: '', textFont: '', titleBold: undefined, titleItalic: undefined, titleCaps: undefined, subtitleBold: undefined, subtitleItalic: undefined, subtitleCaps: undefined, subtitleFont: '', image: '', shadow: false }]);
  };
  const addHomeFaq = () => {
    const id = nextHomeInfoId.current++;
    const newFaq = { _id: id, icon: '', subtitleIcon: '', title: 'Question fréquente ?', subtitle: '', text: 'Réponse détaillée ici.', cta: '', ctaUrl: '', ctaAlign: 'left', size: 'faq' as InfoCard['size'], bgColor: '', faqTextColor: '', faqTitleColor: '', faqBodyColor: '', titleSize: '', textSize: '', titleFont: '', textFont: '', titleBold: true, titleCaps: false, subtitleBold: false, subtitleCaps: false, image: '', shadow: false, sectionTitle: '', sectionSubtitle: '', sectionTitleFont: '', sectionTitleSize: '', sectionTitleBold: undefined, sectionTitleItalic: undefined, sectionTitleCaps: undefined, sectionTitleColor: '', sectionTitleIcon: '' };
    setHomeInfoCards(prev => {
      // Always insert right after the last existing FAQ card so Q&As stay grouped
      let lastFaqIdx = -1;
      prev.forEach((c, i) => { if (c.size === 'faq') lastFaqIdx = i; });
      if (lastFaqIdx >= 0) {
        const next = [...prev];
        next.splice(lastFaqIdx + 1, 0, newFaq);
        return next;
      }
      return [...prev, newFaq];
    });
  };
  const updateHomeInfoCard = (id: number, field: string, value: string | boolean | undefined) =>
    setHomeInfoCards(prev => prev.map(c => c._id === id ? { ...c, [field]: value } : c));
  const removeHomeInfoCard = (id: number) =>
    setHomeInfoCards(prev => prev.filter(c => c._id !== id));
  const addHomeDivider = () => {
    const id = nextHomeInfoId.current++;
    setHomeInfoCards(prev => [...prev, { _id: id, icon: '', subtitleIcon: '', title: '', subtitle: '', text: '', cta: '', ctaUrl: '', ctaAlign: 'left', size: 'divider' as InfoCard['size'], bgColor: '', faqTextColor: '', titleSize: '', textSize: '', titleFont: '', textFont: '', titleBold: false, titleCaps: false, subtitleBold: false, subtitleCaps: false, image: '', shadow: false }]);
  };

  // ── Blog info cards ──
  const [blogInfoCards, setBlogInfoCards] = React.useState<InfoCard[]>(
    ((Array.isArray(currentDispOpts.blogInfoCards) ? currentDispOpts.blogInfoCards : []) as any).map((x: any, i: number) => ({
      _id: i, icon: x.icon ?? '', subtitleIcon: x.subtitleIcon ?? '', title: x.title ?? '',
      subtitle: x.subtitle ?? '', text: x.text ?? '', cta: x.cta ?? '', ctaUrl: x.ctaUrl ?? '',
      ctaAlign: x.ctaAlign ?? 'left', size: x.size ?? 'lg',
      bgColor: x.bgColor ?? '', faqTextColor: x.faqTextColor ?? '',
      titleSize: x.titleSize ?? '', textSize: x.textSize ?? '', titleFont: x.titleFont ?? '',
      textFont: x.textFont ?? '', titleBold: x.titleBold, titleItalic: x.titleItalic, titleCaps: x.titleCaps,
      subtitleBold: x.subtitleBold, subtitleItalic: x.subtitleItalic, subtitleCaps: x.subtitleCaps, subtitleFont: x.subtitleFont ?? '',
      image: x.image ?? '', shadow: x.shadow ?? false,
      sectionTitle: x.sectionTitle ?? '', sectionSubtitle: x.sectionSubtitle ?? '', sectionTitleIcon: x.sectionTitleIcon ?? '',
      sectionTitleFont: x.sectionTitleFont ?? '', sectionTitleSize: x.sectionTitleSize ?? '',
      sectionTitleBold: x.sectionTitleBold, sectionTitleItalic: x.sectionTitleItalic,
      sectionTitleCaps: x.sectionTitleCaps, sectionTitleColor: x.sectionTitleColor ?? '',
    }))
  );
  const nextBlogInfoId = React.useRef(blogInfoCards.length);
  const [savingBlogCards, setSavingBlogCards] = React.useState(false);
  const _persistBlogInfoCards = (cards: InfoCard[]) => {
    const clean = cards.map(({ _id, ...rest }) => rest);
    const newOpts = JSON.stringify({ ...getLatestDispOpts(), blogInfoCards: clean });
    postDisplayOptions(dealerId, newOpts);
    const _uq23 = (old: any) => old ? { ...old, displayOptions: newOpts } : old; qc.setQueryData(['/api/dealers/my'], _uq23); qc.setQueryData([`/api/dealers/${dealerId}`], _uq23);
    queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: newOpts }) }))
      .catch(() => toast({ title: 'Erreur lors de la sauvegarde', variant: 'destructive' }));
  };
  const handleBlogInfoCardDragEnd = (event: any) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIdx = blogInfoCards.findIndex(c => c._id === (active.id as number));
    const newIdx = blogInfoCards.findIndex(c => c._id === (over.id as number));
    if (oldIdx < 0 || newIdx < 0) return;
    const reordered = arrayMove(blogInfoCards, oldIdx, newIdx);
    setBlogInfoCards(reordered);
    _persistBlogInfoCards(reordered);
  };
  const saveBlogInfoCards = async (cards: InfoCard[]) => {
    setSavingBlogCards(true);
    try {
      const clean = cards.map(({ _id, ...rest }) => rest);
      const newOpts = JSON.stringify({ ...getLatestDispOpts(), blogInfoCards: clean });
      postDisplayOptions(dealerId, newOpts);
      const _uq24 = (old: any) => old ? { ...old, displayOptions: newOpts } : old; qc.setQueryData(['/api/dealers/my'], _uq24); qc.setQueryData([`/api/dealers/${dealerId}`], _uq24);
      await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: newOpts }) }));
      toast({ title: 'Blocs enregistrés ✓' });
    } catch { toast({ title: 'Erreur', variant: 'destructive' }); }
    setSavingBlogCards(false);
  };
  const addBlogInfoCard = () => {
    const id = nextBlogInfoId.current++;
    setBlogInfoCards(prev => [...prev, { _id: id, icon: '', subtitleIcon: '', title: '', subtitle: '', text: '', cta: '', ctaUrl: '', ctaAlign: 'left', size: 'lg' as InfoCard['size'], bgColor: '', faqTextColor: '', titleSize: '', textSize: '', titleFont: '', textFont: '', titleBold: undefined, titleItalic: undefined, titleCaps: undefined, subtitleBold: undefined, subtitleItalic: undefined, subtitleCaps: undefined, subtitleFont: '', image: '', shadow: false }]);
  };
  const addBlogFaq = () => {
    const id = nextBlogInfoId.current++;
    const newFaq: InfoCard = { _id: id, icon: '', subtitleIcon: '', title: 'Question fréquente ?', subtitle: '', text: 'Réponse détaillée ici.', cta: '', ctaUrl: '', ctaAlign: 'left', size: 'faq' as InfoCard['size'], bgColor: '', faqTextColor: '', faqTitleColor: '', faqBodyColor: '', titleSize: '', textSize: '', titleFont: '', textFont: '', titleBold: true, titleCaps: false, subtitleBold: false, subtitleCaps: false, image: '', shadow: false, sectionTitle: '', sectionSubtitle: '', sectionTitleFont: '', sectionTitleSize: '', sectionTitleBold: undefined, sectionTitleItalic: undefined, sectionTitleCaps: undefined, sectionTitleColor: '', sectionTitleIcon: '' };
    setBlogInfoCards(prev => { let lastFaqIdx = -1; prev.forEach((c, i) => { if (c.size === 'faq') lastFaqIdx = i; }); if (lastFaqIdx >= 0) { const next = [...prev]; next.splice(lastFaqIdx + 1, 0, newFaq); return next; } return [...prev, newFaq]; });
  };
  const addBlogDivider = () => {
    const id = nextBlogInfoId.current++;
    setBlogInfoCards(prev => [...prev, { _id: id, icon: '', subtitleIcon: '', title: '', subtitle: '', text: '', cta: '', ctaUrl: '', ctaAlign: 'left', size: 'divider' as InfoCard['size'], bgColor: '', faqTextColor: '', titleSize: '', textSize: '', titleFont: '', textFont: '', titleBold: false, titleCaps: false, subtitleBold: false, subtitleCaps: false, image: '', shadow: false }]);
  };
  const updateBlogInfoCard = (id: number, field: string, value: string | boolean | undefined) =>
    setBlogInfoCards(prev => prev.map(c => c._id === id ? { ...c, [field]: value } : c));
  const removeBlogInfoCard = (id: number) =>
    setBlogInfoCards(prev => prev.filter(c => c._id !== id));

  // ── Guide info cards ──
  const [guideInfoCards, setGuideInfoCards] = React.useState<InfoCard[]>(
    ((Array.isArray(currentDispOpts.guideInfoCards) ? currentDispOpts.guideInfoCards : []) as any).map((x: any, i: number) => ({
      _id: i, icon: x.icon ?? '', subtitleIcon: x.subtitleIcon ?? '', title: x.title ?? '',
      subtitle: x.subtitle ?? '', text: x.text ?? '', cta: x.cta ?? '', ctaUrl: x.ctaUrl ?? '',
      ctaAlign: x.ctaAlign ?? 'left', size: x.size ?? 'lg',
      bgColor: x.bgColor ?? '', faqTextColor: x.faqTextColor ?? '',
      titleSize: x.titleSize ?? '', textSize: x.textSize ?? '', titleFont: x.titleFont ?? '',
      textFont: x.textFont ?? '', titleBold: x.titleBold, titleItalic: x.titleItalic, titleCaps: x.titleCaps,
      subtitleBold: x.subtitleBold, subtitleItalic: x.subtitleItalic, subtitleCaps: x.subtitleCaps, subtitleFont: x.subtitleFont ?? '',
      image: x.image ?? '', shadow: x.shadow ?? false,
      sectionTitle: x.sectionTitle ?? '', sectionSubtitle: x.sectionSubtitle ?? '', sectionTitleIcon: x.sectionTitleIcon ?? '',
      sectionTitleFont: x.sectionTitleFont ?? '', sectionTitleSize: x.sectionTitleSize ?? '',
      sectionTitleBold: x.sectionTitleBold, sectionTitleItalic: x.sectionTitleItalic,
      sectionTitleCaps: x.sectionTitleCaps, sectionTitleColor: x.sectionTitleColor ?? '',
    }))
  );
  const nextGuideInfoId = React.useRef(guideInfoCards.length);
  const [savingGuideCards, setSavingGuideCards] = React.useState(false);
  const _persistGuideInfoCards = (cards: InfoCard[]) => {
    const clean = cards.map(({ _id, ...rest }) => rest);
    const newOpts = JSON.stringify({ ...getLatestDispOpts(), guideInfoCards: clean });
    postDisplayOptions(dealerId, newOpts);
    const _uq25 = (old: any) => old ? { ...old, displayOptions: newOpts } : old; qc.setQueryData(['/api/dealers/my'], _uq25); qc.setQueryData([`/api/dealers/${dealerId}`], _uq25);
    queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: newOpts }) }))
      .catch(() => toast({ title: 'Erreur lors de la sauvegarde', variant: 'destructive' }));
  };
  const handleGuideInfoCardDragEnd = (event: any) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIdx = guideInfoCards.findIndex(c => c._id === (active.id as number));
    const newIdx = guideInfoCards.findIndex(c => c._id === (over.id as number));
    if (oldIdx < 0 || newIdx < 0) return;
    const reordered = arrayMove(guideInfoCards, oldIdx, newIdx);
    setGuideInfoCards(reordered);
    _persistGuideInfoCards(reordered);
  };
  const saveGuideInfoCards = async (cards: InfoCard[]) => {
    setSavingGuideCards(true);
    try {
      const clean = cards.map(({ _id, ...rest }) => rest);
      const newOpts = JSON.stringify({ ...getLatestDispOpts(), guideInfoCards: clean });
      postDisplayOptions(dealerId, newOpts);
      const _uq26 = (old: any) => old ? { ...old, displayOptions: newOpts } : old; qc.setQueryData(['/api/dealers/my'], _uq26); qc.setQueryData([`/api/dealers/${dealerId}`], _uq26);
      await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: newOpts }) }));
      toast({ title: 'Blocs enregistrés ✓' });
    } catch { toast({ title: 'Erreur', variant: 'destructive' }); }
    setSavingGuideCards(false);
  };
  const addGuideInfoCard = () => {
    const id = nextGuideInfoId.current++;
    setGuideInfoCards(prev => [...prev, { _id: id, icon: '', subtitleIcon: '', title: '', subtitle: '', text: '', cta: '', ctaUrl: '', ctaAlign: 'left', size: 'lg' as InfoCard['size'], bgColor: '', faqTextColor: '', titleSize: '', textSize: '', titleFont: '', textFont: '', titleBold: undefined, titleItalic: undefined, titleCaps: undefined, subtitleBold: undefined, subtitleItalic: undefined, subtitleCaps: undefined, subtitleFont: '', image: '', shadow: false }]);
  };
  const addGuideFaq = () => {
    const id = nextGuideInfoId.current++;
    const newFaq: InfoCard = { _id: id, icon: '', subtitleIcon: '', title: 'Question fréquente ?', subtitle: '', text: 'Réponse détaillée ici.', cta: '', ctaUrl: '', ctaAlign: 'left', size: 'faq' as InfoCard['size'], bgColor: '', faqTextColor: '', faqTitleColor: '', faqBodyColor: '', titleSize: '', textSize: '', titleFont: '', textFont: '', titleBold: true, titleCaps: false, subtitleBold: false, subtitleCaps: false, image: '', shadow: false, sectionTitle: '', sectionSubtitle: '', sectionTitleFont: '', sectionTitleSize: '', sectionTitleBold: undefined, sectionTitleItalic: undefined, sectionTitleCaps: undefined, sectionTitleColor: '', sectionTitleIcon: '' };
    setGuideInfoCards(prev => { let lastFaqIdx = -1; prev.forEach((c, i) => { if (c.size === 'faq') lastFaqIdx = i; }); if (lastFaqIdx >= 0) { const next = [...prev]; next.splice(lastFaqIdx + 1, 0, newFaq); return next; } return [...prev, newFaq]; });
  };
  const addGuideDivider = () => {
    const id = nextGuideInfoId.current++;
    setGuideInfoCards(prev => [...prev, { _id: id, icon: '', subtitleIcon: '', title: '', subtitle: '', text: '', cta: '', ctaUrl: '', ctaAlign: 'left', size: 'divider' as InfoCard['size'], bgColor: '', faqTextColor: '', titleSize: '', textSize: '', titleFont: '', textFont: '', titleBold: false, titleCaps: false, subtitleBold: false, subtitleCaps: false, image: '', shadow: false }]);
  };
  const updateGuideInfoCard = (id: number, field: string, value: string | boolean | undefined) =>
    setGuideInfoCards(prev => prev.map(c => c._id === id ? { ...c, [field]: value } : c));
  const removeGuideInfoCard = (id: number) =>
    setGuideInfoCards(prev => prev.filter(c => c._id !== id));

  // ── Home section order (includes enabled complementary sections) ──
  const _enabledBottomSecs: string[] = (() => {
    const pbs = currentDispOpts.pageBottomSections as Record<string, string[]> | undefined;
    if (pbs && 'annonces' in pbs) return pbs['annonces'];
    const old = currentDispOpts.bottomSections;
    if (Array.isArray(old)) return old;
    const s = currentDispOpts.bottomSection as string | undefined;
    return s ? [s] : ['avis'];
  })();
  const [homeSectionOrder, setHomeSectionOrder] = React.useState<string[]>(() => {
    const stored: string[] = currentDispOpts.homeSectionOrder ?? ['whyus', 'infocards'];
    // Keep only valid stored sections, append any enabled bottom secs not yet present
    const fixed = ['whyus', 'infocards'];
    const filtered = stored.filter(s => fixed.includes(s) || _enabledBottomSecs.includes(s));
    const extra = _enabledBottomSecs.filter(s => !filtered.includes(s));
    return [...filtered, ...extra];
  });
  const handleHomeSectionDragEnd = (event: any) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIdx = homeSectionOrder.indexOf(active.id as string);
    const newIdx = homeSectionOrder.indexOf(over.id as string);
    if (oldIdx < 0 || newIdx < 0) return;
    const next = arrayMove(homeSectionOrder, oldIdx, newIdx);
    setHomeSectionOrder(next);
    const newOpts = JSON.stringify({ ...getLatestDispOpts(), homeSectionOrder: next });
    const _uq27 = (old: any) => old ? { ...old, displayOptions: newOpts } : old; qc.setQueryData(['/api/dealers/my'], _uq27); qc.setQueryData([`/api/dealers/${dealerId}`], _uq27);
    queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: newOpts }) }))
      .catch(() => toast({ title: 'Erreur lors de la sauvegarde', variant: 'destructive' }));
  };

  // Scroll newly-added card into view
  React.useEffect(() => {
    if (lastAddedInfoId === null) return;
    const el = document.querySelector(`[data-info-card-id="${lastAddedInfoId}"]`);
    if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); setLastAddedInfoId(null); }
  }, [lastAddedInfoId, infoCards]);
  const handleInfoCardDragEnd = (event: any) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setInfoCards(prev => {
      const oldIdx = prev.findIndex(c => c._id === (active.id as number));
      const newIdx = prev.findIndex(c => c._id === (over.id  as number));
      if (oldIdx < 0 || newIdx < 0) return prev;
      const next = arrayMove(prev, oldIdx, newIdx);
      const clean = next.map(({ _id, ...rest }) => rest);
      const newOpts = JSON.stringify({ ...getLatestDispOpts(), infoCards: clean });
      const _uq28 = (old: any) => old ? { ...old, displayOptions: newOpts } : old; qc.setQueryData(['/api/dealers/my'], _uq28); qc.setQueryData([`/api/dealers/${dealerId}`], _uq28);
      queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: newOpts }) }))
        .catch(() => toast({ title: 'Erreur lors de la sauvegarde', variant: 'destructive' }));
      return next;
    });
  };
  const handleInfoIconUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || uploadingInfoIconId === null) return;
    const id = uploadingInfoIconId;
    setUploadingInfoIconId(null);
    try {
      const token = localStorage.getItem('automoto_token');
      const url = await uploadImage(file, token);
      updateInfoCard(id, 'icon', url);
    } catch {
      toast({ title: 'Erreur lors du téléchargement', variant: 'destructive' });
    }
  };
  const handleBannerImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || uploadingBannerImageId === null) return;
    const id = uploadingBannerImageId;
    setUploadingBannerImageId(null);
    try {
      const token = localStorage.getItem('automoto_token');
      const url = await uploadImage(file, token);
      updateInfoCard(id, 'image', url);
    } catch {
      toast({ title: 'Erreur lors du téléchargement', variant: 'destructive' });
    }
  };
  const handleInfoSubtitleIconUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || uploadingInfoSubtitleIconTarget.current === null) return;
    const id = uploadingInfoSubtitleIconTarget.current; uploadingInfoSubtitleIconTarget.current = null;
    try {
      const token = localStorage.getItem('automoto_token');
      const url = await uploadImage(file, token);
      updateInfoCard(id, 'subtitleIcon', url);
    } catch { toast({ title: 'Erreur lors du téléchargement', variant: 'destructive' }); }
  };
  const addInfoCard = () => {
    const id = nextInfoId.current++;
    setInfoCards(prev => [...prev, { _id: id, icon: 'Star', subtitleIcon: '', title: '', subtitle: '', text: '', cta: '', ctaUrl: '', ctaAlign: 'left', size: 'lg', titleSize: '', textSize: '', titleFont: '', textFont: '', titleBold: true, titleCaps: true, subtitleBold: true, subtitleCaps: false, image: '', shadow: false }]);
    setLastAddedInfoId(id);
  };
  const addInfoDivider = () => {
    const id = nextInfoId.current++;
    setInfoCards(prev => [...prev, { _id: id, icon: '', subtitleIcon: '', title: '', subtitle: '', text: '', cta: '', ctaUrl: '', ctaAlign: 'left', size: 'divider', titleSize: '', textSize: '', titleFont: '', textFont: '', titleBold: true, titleCaps: true, subtitleBold: true, subtitleCaps: false, image: '', shadow: false }]);
    setLastAddedInfoId(id);
  };
  const addCtaStrip = () => {
    const id = nextInfoId.current++;
    setInfoCards(prev => [...prev, { _id: id, icon: 'Zap', subtitleIcon: '', title: 'Offre spéciale', subtitle: '', text: 'Découvrez nos promotions du moment !', cta: 'En savoir plus', ctaUrl: '', ctaAlign: 'center', size: 'cta-strip', bgColor: '', titleSize: '', textSize: '', titleFont: '', textFont: '', titleBold: true, titleCaps: false, subtitleBold: false, subtitleCaps: false, image: '', shadow: false }]);
    setLastAddedInfoId(id);
  };
  const addTeamMember = () => {
    const id = nextInfoId.current++;
    setInfoCards(prev => [...prev, { _id: id, icon: '', subtitleIcon: '', title: '', subtitle: '', text: '', cta: '', ctaUrl: '', ctaAlign: 'left', size: 'team-member' as const, bgColor: '', titleSize: '', textSize: '', titleFont: '', textFont: '', titleBold: false, titleCaps: false, subtitleBold: false, subtitleCaps: false, image: '', shadow: false }]);
    setLastAddedInfoId(id);
  };
  const addFaq = () => {
    const id = nextInfoId.current++;
    setInfoCards(prev => [...prev, { _id: id, icon: '', subtitleIcon: '', title: '', subtitle: '', text: '', cta: '', ctaUrl: '', ctaAlign: 'left', size: 'faq' as const, bgColor: '', faqTextColor: '', faqTitleColor: '', faqBodyColor: '', titleSize: '', textSize: '', titleFont: '', textFont: '', titleBold: false, titleCaps: false, subtitleBold: false, subtitleCaps: false, image: '', shadow: false }]);
    setLastAddedInfoId(id);
  };
  const updateInfoCard = (id: number, field: keyof Omit<InfoCard, '_id'>, value: string | boolean) =>
    setInfoCards(prev => prev.map(x => x._id === id ? { ...x, [field]: value } : x));
  const removeInfoCard = (id: number) => setInfoCards(prev => prev.filter(x => x._id !== id));
  const saveInfoCards = async () => {
    setSavingInfoCards(true);
    try {
      const clean = infoCards.map(({ _id, ...rest }) => rest);
      const newOpts = JSON.stringify({ ...getLatestDispOpts(), infoCards: clean, infoCardsTitle: infoCardsTitle.trim() });
      const _uq29 = (old: any) => old ? { ...old, displayOptions: newOpts } : old; qc.setQueryData(['/api/dealers/my'], _uq29); qc.setQueryData([`/api/dealers/${dealerId}`], _uq29);
      await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: newOpts }) }));
      toast({ title: 'Fiches enregistrées ✓' });
    } catch { toast({ title: 'Erreur', variant: 'destructive' }); }
    setSavingInfoCards(false);
  };

  // ── "Pourquoi nous choisir ?" editor ──
  type WhyStyle = { bold: boolean; italic: boolean; size: string; font: string };
  type WhyItem = { _id: number; icon: string; title: string; text: string; bold: boolean; caps: boolean; ctaLabel?: string; ctaUrl?: string };
  const DEFAULT_WHY_ITEMS: Omit<WhyItem, '_id' | 'bold' | 'caps'>[] = [
    { icon: 'ShieldCheck', title: 'Véhicules vérifiés',    text: 'Tous nos véhicules sont inspectés avant mise en vente.' },
    { icon: 'CreditCard',  title: 'Financement disponible', text: 'Des solutions adaptées à chaque budget.' },
    { icon: 'Headphones',  title: 'Service client dédié',  text: "Notre équipe est à votre écoute avant et après l'achat." },
  ];
  const [whyItems, setWhyItems] = useState<WhyItem[]>(
    (() => {
      const existing = currentDispOpts.whyChooseUs ?? [];
      const source = existing.length > 0 ? existing : DEFAULT_WHY_ITEMS;
      return source.map((x: any, i: number) => ({ _id: i, icon: x.icon ?? '⭐', title: x.title ?? '', text: x.text ?? '', bold: x.bold ?? true, caps: x.caps ?? false }));
    })()
  );
  const [whyDisplayMode, setWhyDisplayMode] = useState<'cards' | 'paragraph'>(
    (currentDispOpts.whyDisplayMode ?? 'cards') as 'cards' | 'paragraph'
  );
  const [whyParagraph, setWhyParagraph] = useState<string>(currentDispOpts.whyParagraph ?? '');
  const [whyTitleStyle, setWhyTitleStyle] = useState<WhyStyle>(
    (() => { const s = currentDispOpts.whyTitleStyle ?? { bold: true, italic: false, size: '', font: '' }; return { ...s, size: s.size === 'sm' ? '' : s.size }; })()
  );
  const [whyTextStyle, setWhyTextStyle] = useState<WhyStyle>(
    (() => { const s = currentDispOpts.whyTextStyle ?? { bold: false, italic: false, size: '', font: '' }; return { ...s, size: s.size === 'xs' ? '' : s.size }; })()
  );
  const [whyParaStyle, setWhyParaStyle] = useState<WhyStyle>(
    (() => { const s = currentDispOpts.whyParaStyle ?? { bold: false, italic: false, size: '', font: '' }; return { ...s, size: s.size === 'sm' ? '' : s.size }; })()
  );
  const [whySectionBold, setWhySectionBold] = useState<boolean | undefined>(currentDispOpts.whySectionBold);
  const [whySectionCaps, setWhySectionCaps] = useState<boolean | undefined>(currentDispOpts.whySectionCaps);
  const [whySectionItalic, setWhySectionItalic] = useState<boolean | undefined>(currentDispOpts.whySectionItalic);
  const [whySectionFont, setWhySectionFont] = useState<string>(currentDispOpts.whySectionFont ?? '');
  const [whySectionSize, setWhySectionSize] = useState<string>(currentDispOpts.whySectionSize ?? '');
  const [savingWhy, setSavingWhy] = useState(false);
  const [openIconPicker, setOpenIconPicker] = useState<number | null>(null);
  const [uploadingIconId, setUploadingIconId] = useState<number | null>(null);
  const whyFileInputRef = React.useRef<HTMLInputElement>(null);
  const nextWhyId = React.useRef(whyItems.length);

  const handleWhyIconUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || uploadingIconId === null) return;
    const id = uploadingIconId;
    setUploadingIconId(null);
    try {
      const token = localStorage.getItem('automoto_token');
      const url = await uploadImage(file, token);
      updateWhyItem(id, 'icon', url);
    } catch {
      toast({ title: 'Erreur lors du téléchargement', variant: 'destructive' });
    }
  };

  const saveWhySection = async () => {
    setSavingWhy(true);
    try {
      const clean = whyItems.map(({ _id, ...rest }) => rest);
      const newOpts = JSON.stringify({
        ...getLatestDispOpts(),
        whyDisplayMode,
        whyParagraph,
        whyTitleStyle,
        whyTextStyle,
        whyParaStyle,
        whyChooseUs: clean,
        whySectionBold,
        whySectionCaps,
        whySectionItalic,
        whySectionFont,
        whySectionSize,
        whySectionIcon: whySectionIcon.trim(),
      });
      const _uq30 = (old: any) => old ? { ...old, displayOptions: newOpts } : old; qc.setQueryData(['/api/dealers/my'], _uq30); qc.setQueryData([`/api/dealers/${dealerId}`], _uq30);
      await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: newOpts }) }));
      postDisplayOptions(dealerId, newOpts);
      toast({ title: 'Section mise à jour ✓' });
    } catch { toast({ title: 'Erreur', variant: 'destructive' }); }
    setSavingWhy(false);
  };

  const addWhyItem = () => {
    const item: WhyItem = { _id: nextWhyId.current++, icon: 'Star', title: '', text: '', bold: true, caps: false, ctaLabel: '', ctaUrl: '' };
    setWhyItems(prev => [...prev, item]);
  };

  const updateWhyItem = (id: number, field: 'icon' | 'title' | 'text' | 'ctaLabel' | 'ctaUrl', value: string) =>
    setWhyItems(prev => prev.map(x => x._id === id ? { ...x, [field]: value } : x));

  const toggleWhyItem = (id: number, field: 'bold' | 'caps') =>
    setWhyItems(prev => prev.map(x => x._id === id ? { ...x, [field]: !x[field] } : x));
  const removeWhyItem = (id: number) =>
    setWhyItems(prev => prev.filter(x => x._id !== id));


  // NOTE: no default `= []` here — undefined while loading lets the effect guard skip,
  // preventing an infinite re-render loop (new [] reference each render ↔ setCustomOrder loop).
  const { data: pages, isLoading } = useQuery<any[]>({
    queryKey: ['myDealerPages'],
    queryFn: () => customFetch<any[]>('/api/dealers/my/pages'),
  });

  const [creatingType, setCreatingType] = useState<'info' | 'tag' | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [newContent, setNewContent] = useState('');
  const [newTagLabels, setNewTagLabels] = useState<string[]>([]);
  const [savingNew, setSavingNew] = useState(false);

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [editOrigSlug, setEditOrigSlug] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const startEdit = (p: any) => { setEditingId(p.id); setEditTitle(p.title); setEditContent(p.content ?? ''); setEditOrigSlug(p.slug ?? ''); };

  const createPage = async () => {
    if (!newTitle.trim()) return;
    setSavingNew(true);
    try {
      let content: string | null = null;
      if (creatingType === 'tag') {
        content = JSON.stringify({ __tagPage: true, tagLabels: newTagLabels.length > 0 ? newTagLabels : [newTitle.trim()], description: newContent.trim() || null });
      } else {
        content = newContent.trim() || null;
      }
      const saveTitle = newTitle.trim().charAt(0).toUpperCase() + newTitle.trim().slice(1);
      await customFetch('/api/dealers/my/pages', { method: 'POST', body: JSON.stringify({ title: saveTitle, content, slug: slugify(newTitle) }) });
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['myDealerPages'] }),
        qc.invalidateQueries({ queryKey: ['dealerCustomPages'] }),
      ]);
      setCreatingType(null); setNewTitle(''); setNewContent(''); setNewTagLabels([]);
      toast({ title: 'Page créée ✓' });
    } catch { toast({ title: 'Erreur', variant: 'destructive' }); }
    setSavingNew(false);
  };

  const savePage = async () => {
    if (!editingId || !editTitle.trim()) return;
    setSavingEdit(true);
    try {
      const saveEditTitle = editTitle.trim().charAt(0).toUpperCase() + editTitle.trim().slice(1);
      const newSlug = slugify(editTitle);
      await customFetch(`/api/dealers/my/pages/${editingId}`, { method: 'PATCH', body: JSON.stringify({ title: saveEditTitle, content: editContent.trim() || null, slug: newSlug }) });

      // Migrate the banner key when the slug changed
      if (editOrigSlug && newSlug !== editOrigSlug && dealerId) {
        try {
          const cur = latestDispOptsRaw(dealer?.displayOptions);
          if (cur.pageBanners && editOrigSlug in cur.pageBanners) {
            const bannerUrl = cur.pageBanners[editOrigSlug];
            const { [editOrigSlug]: _old, ...rest } = cur.pageBanners;
            const next = bannerUrl ? { ...rest, [newSlug]: bannerUrl } : rest;
            const _nq31 = JSON.stringify({ ...cur, pageBanners: next }); const _uq31 = (old: any) => old ? { ...old, displayOptions: _nq31 } : old; qc.setQueryData(['/api/dealers/my'], _uq31); qc.setQueryData([`/api/dealers/${dealerId}`], _uq31);
            await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: _nq31 }) }));
          }
        } catch { toast({ title: 'Page enregistrée, mais la bannière n\u2019a pas pu être migrée', variant: 'destructive' }); }
      }

      await Promise.all([
        qc.invalidateQueries({ queryKey: ['myDealerPages'] }),
        qc.invalidateQueries({ queryKey: ['dealerCustomPages'] }),
        qc.invalidateQueries({ queryKey: ['/api/dealers/my'] }),
      ]);
      setEditingId(null);
      toast({ title: 'Page mise à jour ✓' });
    } catch { toast({ title: 'Erreur', variant: 'destructive' }); }
    setSavingEdit(false);
  };

  const deletePage = async (id: number, slug?: string) => {
    try {
      const pageSlug: string | undefined = slug;

      await customFetch(`/api/dealers/my/pages/${id}`, { method: 'DELETE' });

      // Remove the deleted page's banner from displayOptions.pageBanners
      if (pageSlug && dealerId) {
        try {
          const cur = latestDispOptsRaw(dealer?.displayOptions);
          if (cur.pageBanners && pageSlug in cur.pageBanners) {
            const { [pageSlug]: _removed, ...rest } = cur.pageBanners;
            const _nq32 = JSON.stringify({ ...cur, pageBanners: rest }); const _uq32 = (old: any) => old ? { ...old, displayOptions: _nq32 } : old; qc.setQueryData(['/api/dealers/my'], _uq32); qc.setQueryData([`/api/dealers/${dealerId}`], _uq32);
            await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: _nq32 }) }));
          }
        } catch { toast({ title: 'Page supprimée, mais sa bannière n\u2019a pas pu être nettoyée', variant: 'destructive' }); }
      }

      await Promise.all([
        qc.invalidateQueries({ queryKey: ['myDealerPages'] }),
        qc.invalidateQueries({ queryKey: ['dealerCustomPages'] }),
        qc.invalidateQueries({ queryKey: ['/api/dealers/my'] }),
      ]);
      toast({ title: 'Page supprimée ✓' });
    } catch { toast({ title: 'Erreur', variant: 'destructive' }); }
  };

  // ── Storefront labels (read-only here; defined when editing a listing) ──────
  const storefrontLabels: string[] = (() => { try { return dealer?.displayOptions ? (JSON.parse(dealer.displayOptions).storefrontLabels ?? []) : []; } catch { return []; } })();

  // ── Page ordering ──────────────────────────────────────────────────────────
  const getDispOpts = () => { try { return dealer?.displayOptions ? JSON.parse(dealer.displayOptions) : {}; } catch { return {}; } };
  const savedSysOrder: string[] = (() => {
    try {
      const s = getDispOpts().systemPageOrder;
      if (Array.isArray(s) && s.length > 0) {
        const knownTabs = SYSTEM_PAGES.map(p => p.tab);
        const filtered  = s.filter((t: string) => knownTabs.includes(t));
        const missing   = knownTabs.filter(t => !filtered.includes(t));
        return [...filtered, ...missing];
      }
      return SYSTEM_PAGES.map(p => p.tab);
    } catch { return SYSTEM_PAGES.map(p => p.tab); }
  })();
  const [sysOrder, setSysOrder] = useState<string[]>(savedSysOrder);
  const orderedSystemPages = sysOrder.map(tab => SYSTEM_PAGES.find(p => p.tab === tab)!).filter(Boolean);

  const [customOrder, setCustomOrder] = useState<number[]>([]);
  useEffect(() => {
    if (!Array.isArray(pages)) return;
    const ids = (pages as any[]).map((p: any) => p.id);
    setCustomOrder(prev => {
      const kept = prev.filter(id => ids.includes(id));   // preserve drag order, drop deleted
      const added = ids.filter(id => !prev.includes(id)); // append new entries at the end
      // Stability guard: if nothing changed, return the same reference so React
      // does not schedule another re-render (avoids a secondary loop on refetch).
      if (kept.length === prev.length && added.length === 0) return prev;
      return [...kept, ...added];
    });
  }, [pages]);
  const pagesData: any[] = Array.isArray(pages) ? pages as any[] : [];
  const orderedCustomPages = customOrder.length > 0
    ? customOrder.map(id => pagesData.find((p: any) => p.id === id)).filter(Boolean)
    : pagesData;

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } })
  );

  const handleSysDragEnd = async (event: any) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const newOrder = arrayMove(sysOrder, sysOrder.indexOf(active.id as string), sysOrder.indexOf(over.id as string));
    setSysOrder(newOrder);
    try {
      const newOpts = JSON.stringify({ ...getDispOpts(), systemPageOrder: newOrder });
      const _uq33 = (old: any) => old ? { ...old, displayOptions: newOpts } : old; qc.setQueryData(['/api/dealers/my'], _uq33); qc.setQueryData([`/api/dealers/${dealerId}`], _uq33);
      await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: newOpts }) }));
      qc.setQueryData(['myDealer'], (old: any) => old ? { ...old, displayOptions: newOpts } : old);
    } catch { toast({ title: 'Erreur', variant: 'destructive' }); }
  };

  const handleCustomDragEnd = async (event: any) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const newOrder = arrayMove(customOrder, customOrder.indexOf(active.id as number), customOrder.indexOf(over.id as number));
    setCustomOrder(newOrder);
    try {
      await Promise.all(newOrder.map((id, i) =>
        customFetch(`/api/dealers/my/pages/${id}`, { method: 'PATCH', body: JSON.stringify({ sortOrder: i }) })
      ));
    } catch { toast({ title: 'Erreur', variant: 'destructive' }); }
  };

  const getPagePreview = (p: any): string | null => {
    if (!p.content) return null;
    try {
      const parsed = JSON.parse(p.content);
      if (parsed.__tagPage) {
        const labels = (parsed.tagLabels as string[] | undefined)?.join(', ') ?? '';
        const desc = parsed.description ?? '';
        return `Page offre${labels ? ` · ${labels}` : ''}${desc ? ` · ${desc}` : ''}`;
      }
      if (parsed.__infoPage) {
        // Old block-based format
        if (Array.isArray(parsed.blocks)) {
          const count = parsed.blocks.length;
          if (count === 0) return 'Page d\'info · vide';
          const first = parsed.blocks[0];
          const preview = first.title || first.text || '';
          return `Page d'info · ${count} bloc${count > 1 ? 's' : ''}${preview ? ` · ${preview}` : ''}`;
        }
        // Card-based format (infoCards editor)
        if (Array.isArray(parsed.infoCards)) {
          const count = parsed.infoCards.length;
          const desc = parsed.description || parsed.descTitle || '';
          return `Page info${count > 0 ? ` · ${count} carte${count > 1 ? 's' : ''}` : ' · vide'}${desc ? ` · ${desc}` : ''}`;
        }
        // __infoPage but unrecognised sub-format — still show something useful
        const desc = parsed.description || parsed.descTitle || '';
        return desc ? `Page info · ${desc}` : 'Page info';
      }
    } catch {}
    return p.content?.slice(0, 80) ?? null;
  };

  return (
    <div className="space-y-8">
      {/* System pages */}
      <div>
        <h2 className="text-lg font-bold mb-1 flex items-center gap-2">
          <Globe className="w-4 h-4 text-muted-foreground" />Pages intégrées
        </h2>
        <p className="text-sm text-muted-foreground mb-4">Ces pages font partie de votre vitrine. Cliquez pour les voir.</p>
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleSysDragEnd}>
          <SortableContext items={sysOrder} strategy={verticalListSortingStrategy}>
            <div className="space-y-2">
          {orderedSystemPages.map(p => (
            <SortablePageWrapper id={p.tab} key={p.tab}>
              <div ref={el => { systemCardRefs.current[p.tab] = el; }} className={`flex items-start justify-between gap-3 p-4 rounded-2xl border bg-card transition-colors ${editingSystem === p.tab ? 'border-accent/40' : 'border-border'}`}>
                <div className="min-w-0">
                  <p className="text-sm font-semibold">{p.label}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{p.desc}</p>
                </div>
                <div className="flex items-center gap-1 flex-shrink-0">
                  {(p.editSection || p.inlineEdit) && (
                    <button
                      onClick={() => {
                        if (p.inlineEdit) {
                          setEditingSystem(editingSystem === p.tab ? null : p.tab);
                        } else {
                          onNavigate(p.editSection!);
                        }
                      }}
                      className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors focus:outline-none ${editingSystem === p.tab ? 'bg-accent/10 text-accent' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}
                      title="Modifier"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                  )}
                  <a href={`/dealers/${dealerId}?tab=${p.tab}`} target="_blank" rel="noopener noreferrer"
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                    title="Voir sur la vitrine">
                    <ExternalLink className="w-4 h-4" />
                  </a>
                </div>
              </div>

              {/* Nos véhicules inline layout editor */}
              {p.tab === 'vehicules' && editingSystem === 'vehicules' && (
                <div className="mt-2 bg-muted/40 border border-accent/20 rounded-2xl p-4 space-y-5">
                  <p className="text-sm font-medium">Mise en page du catalogue</p>
                  <div>
                    <p className="text-xs text-muted-foreground mb-2">Colonnes</p>
                    <div className="flex gap-2 flex-wrap">
                      {COLUMN_OPTIONS.map(opt => (
                        <button
                          key={opt.value}
                          onClick={() => { setVehColumns(opt.value); saveVehiculesLayout(opt.value, vehRows); }}
                          disabled={savingVehLayout}
                          className={`flex flex-col items-center gap-1.5 p-3 w-20 rounded-xl border-2 transition-all focus:outline-none disabled:opacity-50 ${
                            vehColumns === opt.value
                              ? 'border-accent bg-accent/10 text-accent'
                              : 'border-border bg-card text-muted-foreground hover:border-accent/40 hover:text-foreground'
                          }`}
                        >
                          <div className="w-full">{opt.preview}</div>
                          <span className="text-[10px] font-medium leading-none">{opt.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <p className="text-xs text-muted-foreground mb-2">Lignes visibles</p>
                    <div className="flex gap-2">
                      {ROW_OPTIONS.map(opt => (
                        <button
                          key={opt.value}
                          onClick={() => { setVehRows(opt.value); saveVehiculesLayout(vehColumns, opt.value); }}
                          disabled={savingVehLayout}
                          className={`px-4 py-2 rounded-xl border-2 text-sm font-medium transition-all focus:outline-none disabled:opacity-50 ${
                            vehRows === opt.value
                              ? 'border-accent bg-accent/10 text-accent'
                              : 'border-border bg-card text-muted-foreground hover:border-accent/40 hover:text-foreground'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Afficher les véhicules par */}
                  <div>
                    <p className="text-xs text-muted-foreground mb-2">Afficher les véhicules par</p>
                    <div className="flex gap-2 flex-wrap mb-3">
                      {([
                        { value: 'none',   label: 'Tous' },
                        { value: 'random', label: 'Aléatoire' },
                        { value: 'tag',    label: 'Par étiquette' },
                      ] as const).map(opt => (
                        <button key={opt.value}
                          onClick={() => {
                            setVehiculeShowBy(opt.value);
                            saveVehiculesShowBy(opt.value, vehiculeShowTag);
                          }}
                          className={`px-4 py-2 rounded-xl border-2 text-sm font-medium transition-all focus:outline-none ${
                            vehiculeShowBy === opt.value
                              ? 'border-accent bg-accent/10 text-accent'
                              : 'border-border bg-card text-muted-foreground hover:border-accent/40'
                          }`}
                        >{opt.label}</button>
                      ))}
                    </div>
                    {vehiculeShowBy === 'tag' && (
                      <div className="flex gap-2 flex-wrap">
                        {([
                          { value: 'new-arrival',     label: 'Nouvelle arrivée' },
                          { value: 'limited-edition', label: 'Édition limitée' },
                          { value: 'offer',           label: 'Offre spéciale' },
                          { value: 'certified',       label: 'Certifié' },
                          { value: 'exclusive',       label: 'Exclusivité' },
                        ] as const).map(tag => (
                          <button key={tag.value}
                            onClick={() => {
                              setVehiculeShowTag(tag.value);
                              saveVehiculesShowBy(vehiculeShowBy, tag.value);
                            }}
                            className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-all focus:outline-none ${
                              vehiculeShowTag === tag.value
                                ? 'border-accent bg-accent/10 text-accent'
                                : 'border-border bg-card text-muted-foreground hover:border-accent/40'
                            }`}
                          >{tag.label}</button>
                        ))}
                      </div>
                    )}
                  </div>

                  <PageBottomSectionsEditor dealerId={dealerId} pageKey="vehicules" displayOptions={dealer?.displayOptions} />
                  {savingVehLayout && (
                    <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                      <Loader2 className="w-3 h-3 animate-spin" />Enregistrement…
                    </p>
                  )}
                </div>
              )}

              {/* Annonces inline layout editor */}
              {p.tab === 'annonces' && editingSystem === 'annonces' && (
                <div className="mt-2 bg-muted/40 border border-accent/20 rounded-2xl p-4 space-y-5">
                  <p className="text-sm font-medium">Mise en page des annonces</p>

                  {/* Columns */}
                  <div>
                    <p className="text-xs text-muted-foreground mb-2">Colonnes</p>
                    <div className="flex gap-2 flex-wrap">
                      {COLUMN_OPTIONS.map(opt => (
                        <button
                          key={opt.value}
                          onClick={() => { setSelectedColumns(opt.value); saveLayoutOptions(opt.value, selectedMode, selectedRows); }}
                          disabled={savingLayout}
                          className={`flex flex-col items-center gap-1.5 p-3 w-20 rounded-xl border-2 transition-all focus:outline-none disabled:opacity-50 ${
                            selectedColumns === opt.value
                              ? 'border-accent bg-accent/10 text-accent'
                              : 'border-border bg-card text-muted-foreground hover:border-accent/40 hover:text-foreground'
                          }`}
                        >
                          <div className="w-full">{opt.preview}</div>
                          <span className="text-[10px] font-medium leading-none">{opt.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Mode — Grille vs Carrousel */}
                  <div>
                    <p className="text-xs text-muted-foreground mb-2">Affichage</p>
                    <div className="flex gap-2">
                      {MODE_OPTIONS.map(opt => (
                        <button
                          key={opt.value}
                          onClick={() => { setSelectedMode(opt.value); saveLayoutOptions(selectedColumns, opt.value, selectedRows); }}
                          disabled={savingLayout}
                          className={`flex flex-col items-center gap-1.5 p-3 w-24 rounded-xl border-2 transition-all focus:outline-none disabled:opacity-50 ${
                            selectedMode === opt.value
                              ? 'border-accent bg-accent/10 text-accent'
                              : 'border-border bg-card text-muted-foreground hover:border-accent/40 hover:text-foreground'
                          }`}
                        >
                          <div className="w-full">{opt.preview}</div>
                          <span className="text-[10px] font-medium leading-none">{opt.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Rows — hidden when carousel */}
                  {selectedMode !== 'carousel' && (
                    <div>
                      <p className="text-xs text-muted-foreground mb-2">Lignes visibles</p>
                      <div className="flex gap-2">
                        {ROW_OPTIONS.map(opt => (
                          <button
                            key={opt.value}
                            onClick={() => { setSelectedRows(opt.value); saveLayoutOptions(selectedColumns, selectedMode, opt.value); }}
                            disabled={savingLayout}
                            className={`px-4 py-2 rounded-xl border-2 text-sm font-medium transition-all focus:outline-none disabled:opacity-50 ${
                              selectedRows === opt.value
                                ? 'border-accent bg-accent/10 text-accent'
                                : 'border-border bg-card text-muted-foreground hover:border-accent/40 hover:text-foreground'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Afficher les annonces par */}
                  <div>
                    <p className="text-xs text-muted-foreground mb-2">Afficher les annonces par</p>
                    <div className="flex gap-2 flex-wrap mb-3">
                      {([
                        { value: 'none',   label: 'Toutes' },
                        { value: 'random', label: 'Aléatoire' },
                        { value: 'tag',    label: 'Par étiquette' },
                      ] as const).map(opt => (
                        <button key={opt.value}
                          onClick={() => { setAnnoncesShowBy(opt.value); saveAnnoncesShowBy(opt.value, annoncesShowTag); }}
                          className={`px-4 py-2 rounded-xl border-2 text-sm font-medium transition-all focus:outline-none ${
                            annoncesShowBy === opt.value
                              ? 'border-accent bg-accent/10 text-accent'
                              : 'border-border bg-card text-muted-foreground hover:border-accent/40'
                          }`}
                        >{opt.label}</button>
                      ))}
                    </div>
                    {annoncesShowBy === 'tag' && (
                      <div className="flex gap-2 flex-wrap">
                        {([
                          { value: 'new-arrival',     label: 'Nouvelle arrivée' },
                          { value: 'limited-edition', label: 'Édition limitée' },
                          { value: 'offer',           label: 'Offre spéciale' },
                          { value: 'certified',       label: 'Certifié' },
                          { value: 'exclusive',       label: 'Exclusivité' },
                        ] as const).map(tag => (
                          <button key={tag.value}
                            onClick={() => { setAnnoncesShowTag(tag.value); saveAnnoncesShowBy(annoncesShowBy, tag.value); }}
                            className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-all focus:outline-none ${
                              annoncesShowTag === tag.value
                                ? 'border-accent bg-accent/10 text-accent'
                                : 'border-border bg-card text-muted-foreground hover:border-accent/40'
                            }`}
                          >{tag.label}</button>
                        ))}
                      </div>
                    )}
                  </div>

                  {savingLayout && (
                    <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                      <Loader2 className="w-3 h-3 animate-spin" />Enregistrement…
                    </p>
                  )}

                  {/* Texte promotionnel */}
                  {(() => {
                    const promoEnabled = (getLatestDispOpts() as any).promoEnabled !== false;
                    return (
                      <div className="border-t border-border/60 pt-4 space-y-2">
                        <div className="flex items-center justify-between">
                          <p className="text-xs font-semibold text-muted-foreground">Bandeau promotionnel</p>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={promoEnabled}
                            onClick={async () => {
                              const cur = getLatestDispOpts();
                              const newOpts = JSON.stringify({ ...cur, promoEnabled: !promoEnabled });
                              const _uq34 = (old: any) => old ? { ...old, displayOptions: newOpts } : old; qc.setQueryData(['/api/dealers/my'], _uq34); qc.setQueryData([`/api/dealers/${dealerId}`], _uq34);
                              await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: newOpts }) }));
                            }}
                            className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring ${promoEnabled ? 'bg-accent' : 'bg-muted'}`}
                          >
                            <span className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-sm ring-0 transition-transform duration-200 ${promoEnabled ? 'translate-x-4' : 'translate-x-0'}`} />
                          </button>
                        </div>
                        {promoEnabled && (
                          <>
                            <input {...proseProps}
                              type="text"
                              defaultValue={(getLatestDispOpts() as any).promoText ?? ''}
                              key={(getLatestDispOpts() as any).promoText ?? 'promo'}
                              placeholder="Ex : ⚡ Promotion -10% ce mois-ci !"
                              className="w-full h-8 px-3 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-1 focus:ring-ring"
                              onBlur={async (e) => {
                                const val = e.target.value.trim();
                                const cur = getLatestDispOpts();
                                const newOpts = JSON.stringify({ ...cur, promoText: val || undefined });
                                const _uq35 = (old: any) => old ? { ...old, displayOptions: newOpts } : old; qc.setQueryData(['/api/dealers/my'], _uq35); qc.setQueryData([`/api/dealers/${dealerId}`], _uq35);
                                await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: newOpts }) }));
                              }}
                            />
                            {/* Colours */}
                            <div className="flex items-center gap-3 flex-wrap">
                              {/* Background colour */}
                              <label className="flex items-center gap-1.5 cursor-pointer">
                                <span className="text-[10px] text-muted-foreground shrink-0">Fond :</span>
                                <div className="relative w-7 h-7 rounded-lg border border-border overflow-hidden">
                                  <div className="absolute inset-0" style={{ backgroundColor: (getLatestDispOpts() as any).promoBgColor || (getLatestDispOpts() as any).primaryColor || '#f59e0b' }} />
                                  <input
                                    type="color"
                                    value={(getLatestDispOpts() as any).promoBgColor || (getLatestDispOpts() as any).primaryColor || '#f59e0b'}
                                    className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
                                    onChange={async (e) => {
                                      const cur = getLatestDispOpts();
                                      const newOpts = JSON.stringify({ ...cur, promoBgColor: e.target.value });
                                      const _uq36 = (old: any) => old ? { ...old, displayOptions: newOpts } : old; qc.setQueryData(['/api/dealers/my'], _uq36); qc.setQueryData([`/api/dealers/${dealerId}`], _uq36);
                                      await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: newOpts }) }));
                                    }}
                                  />
                                </div>
                              </label>
                              {/* Text colour */}
                              <label className="flex items-center gap-1.5 cursor-pointer">
                                <span className="text-[10px] text-muted-foreground shrink-0">Texte :</span>
                                <div className="relative w-7 h-7 rounded-lg border border-border overflow-hidden">
                                  <div className="absolute inset-0" style={{ backgroundColor: (getLatestDispOpts() as any).promoTextColor || '#ffffff' }} />
                                  <input
                                    type="color"
                                    value={(getLatestDispOpts() as any).promoTextColor || '#ffffff'}
                                    className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
                                    onChange={async (e) => {
                                      const cur = getLatestDispOpts();
                                      const newOpts = JSON.stringify({ ...cur, promoTextColor: e.target.value });
                                      const _uq37 = (old: any) => old ? { ...old, displayOptions: newOpts } : old; qc.setQueryData(['/api/dealers/my'], _uq37); qc.setQueryData([`/api/dealers/${dealerId}`], _uq37);
                                      await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: newOpts }) }));
                                    }}
                                  />
                                </div>
                              </label>
                            </div>
                            {/* Height selector */}
                            <div className="flex items-center gap-2">
                              <p className="text-[10px] text-muted-foreground shrink-0">Hauteur :</p>
                              <div className="flex rounded-lg border border-border overflow-hidden text-[10px]">
                                {([['compact','Compact'],['normal','Normal'],['tall','Grand']] as const).map(([val, label], i) => (
                                  <button
                                    key={val}
                                    type="button"
                                    onClick={async () => {
                                      const cur = getLatestDispOpts();
                                      const newOpts = JSON.stringify({ ...cur, promoHeight: val });
                                      const _uq38 = (old: any) => old ? { ...old, displayOptions: newOpts } : old; qc.setQueryData(['/api/dealers/my'], _uq38); qc.setQueryData([`/api/dealers/${dealerId}`], _uq38);
                                      await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: newOpts }) }));
                                    }}
                                    className={`px-2.5 py-1.5 transition-colors focus:outline-none ${i > 0 ? 'border-l border-border' : ''} ${
                                      ((getLatestDispOpts() as any).promoHeight ?? 'normal') === val
                                        ? 'bg-accent text-accent-foreground font-semibold'
                                        : 'text-muted-foreground hover:bg-muted'
                                    }`}
                                  >
                                    {label}
                                  </button>
                                ))}
                              </div>
                            </div>
                            <p className="text-[10px] text-muted-foreground">S'étend sur toute la largeur du site, sous les logos marques.</p>
                          </>
                        )}
                      </div>
                    );
                  })()}

                  {/* Pourquoi nous choisir ? */}
                  <div className="border-t border-border/60 pt-4">
                  <div className="bg-card border border-border rounded-2xl p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 shrink-0">
                        <div className="relative shrink-0">
                          <button type="button"
                            onClick={() => setOpenWhySectionIconPicker(v => !v)}
                            className="w-7 h-7 flex items-center justify-center border border-border rounded-lg bg-background hover:border-accent/60 focus:outline-none text-accent">
                            {whySectionIcon ? <WhyIcon name={whySectionIcon} className="w-3.5 h-3.5" /> : <Search className="w-3 h-3 text-muted-foreground/40" />}
                          </button>
                          {openWhySectionIconPicker && (
                            <div className="absolute z-20 top-full left-0 mt-1 bg-card border border-border rounded-xl p-2 shadow-lg w-[164px]">
                              <div className="grid grid-cols-5 gap-1">
                                {WHY_ICON_OPTIONS.map(opt => (
                                  <button key={opt.name} type="button"
                                    onClick={() => { setWhySectionIcon(opt.name); setOpenWhySectionIconPicker(false); }}
                                    className={`w-7 h-7 flex items-center justify-center rounded-lg transition-colors focus:outline-none ${whySectionIcon === opt.name ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}>
                                    <opt.Comp className="w-4 h-4" />
                                  </button>
                                ))}
                              </div>
                              <button type="button"
                                onClick={() => { setWhySectionIcon(''); setOpenWhySectionIconPicker(false); }}
                                className="mt-1 w-full flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-border text-[11px] text-muted-foreground hover:bg-muted transition-colors focus:outline-none">
                                Aucune
                              </button>
                              <button type="button"
                                onClick={() => { setOpenWhySectionIconPicker(false); whySectionIconUploadRef.current?.click(); }}
                                className="mt-1 w-full flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-dashed border-border text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground transition-colors focus:outline-none">
                                <Upload className="w-3 h-3" />Importer
                              </button>
                            </div>
                          )}
                        </div>
                        <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" ref={whySectionIconUploadRef} className="hidden" onChange={handleWhySectionIconUpload} />
                        <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">H2</span>
                        <select value={whySectionFont} onChange={e => setWhySectionFont(e.target.value)}
                          className="h-6 px-1 rounded border border-border bg-background text-[10px] text-foreground focus:outline-none focus:ring-1 focus:ring-ring">
                          <option value="">Police</option>
                          <option value="serif">Serif</option>
                          <option value="monospace">Mono</option>
                          <option value="cursive">Déco</option>
                        </select>
                        {INFO_TITLE_SIZES.map(opt => (<button key={opt.value} type="button" onClick={() => setWhySectionSize(opt.value)} className={`${opt.value === '' ? 'px-1.5' : 'w-6'} h-6 rounded text-[10px] font-medium border transition-colors focus:outline-none ${(whySectionSize || '') === opt.value ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:bg-muted'}`}>{opt.label}</button>))}
                        {/* B/I/C tristate: undefined=auto(global), true=on, false=off */}
                        <button type="button" title={whySectionBold === undefined ? 'Auto (global)' : ''} onClick={() => setWhySectionBold(v => v === undefined ? true : v === true ? false : undefined)}
                          className={`h-6 px-1.5 rounded border text-[10px] font-bold transition-colors focus:outline-none ${whySectionBold===true?'bg-foreground text-background border-foreground':whySectionBold===false?'border-border text-muted-foreground/50':'border-dashed border-border/60 text-muted-foreground/60 hover:bg-muted'}`}>B</button>
                        <button type="button" title={whySectionItalic === undefined ? 'Auto (global)' : ''} onClick={() => setWhySectionItalic(v => v === undefined ? true : v === true ? false : undefined)}
                          className={`h-6 px-1.5 rounded border text-[10px] italic transition-colors focus:outline-none ${whySectionItalic===true?'bg-foreground text-background border-foreground':whySectionItalic===false?'border-border text-muted-foreground/50':'border-dashed border-border/60 text-muted-foreground/60 hover:bg-muted'}`}>I</button>
                        <button type="button" title={whySectionCaps === undefined ? 'Auto (global)' : ''} onClick={() => setWhySectionCaps(v => v === undefined ? true : v === true ? false : undefined)}
                          className={`h-6 px-1.5 rounded border text-[10px] tracking-widest transition-colors focus:outline-none ${whySectionCaps===true?'bg-foreground text-background border-foreground':whySectionCaps===false?'border-border text-muted-foreground/50':'border-dashed border-border/60 text-muted-foreground/60 hover:bg-muted'}`}>C</button>
                        <p className="text-base font-semibold">Pourquoi nous choisir ?</p>
                      </div>
                      {/* Mode toggle */}
                      <div className="flex rounded-lg border border-border overflow-hidden text-xs">
                        {(['cards', 'paragraph'] as const).map((mode, i) => (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => setWhyDisplayMode(mode)}
                            className={`px-2.5 py-1.5 transition-colors focus:outline-none ${i > 0 ? 'border-l border-border' : ''} ${
                              whyDisplayMode === mode
                                ? 'bg-accent text-accent-foreground font-medium'
                                : 'text-muted-foreground hover:bg-muted'
                            }`}
                          >
                            {mode === 'cards' ? 'Cartes' : 'Paragraphe'}
                          </button>
                        ))}
                      </div>
                      {whyDisplayMode === 'cards' && (
                        <button
                          onClick={addWhyItem}
                          className="flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg bg-accent text-accent-foreground hover:bg-accent/90 focus:outline-none shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5" />Ajouter
                        </button>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground -mt-1">Affiché sur votre vitrine, sous les annonces.</p>

                    {/* Paragraph mode */}
                    {whyDisplayMode === 'paragraph' && (
                      <div className="space-y-2">
                        <Textarea
                          value={whyParagraph}
                          onChange={e => setWhyParagraph(e.target.value)}
                          placeholder="Décrivez en quelques phrases pourquoi les acheteurs devraient vous choisir…"
                          rows={5}
                          autoCapitalize="sentences"
                          className="text-sm resize-none"
                          style={{
                            fontWeight: whyParaStyle.bold ? '700' : undefined,
                            fontStyle: whyParaStyle.italic ? 'italic' : undefined,
                            fontFamily: whyParaStyle.font || undefined,
                            fontSize: ({ xs:'0.75rem', sm:'0.875rem', base:'1rem', lg:'1.125rem' } as Record<string,string>)[whyParaStyle.size],
                          }}
                        />
                        <div className="flex items-center gap-2 p-2.5 rounded-xl bg-muted/50 border border-border/60">
                          <span className="text-[11px] text-muted-foreground w-10 shrink-0">Texte</span>
                          <div className="flex items-center gap-0.5 flex-wrap">
                            <button type="button" title="Gras" onClick={() => setWhyParaStyle(s => ({ ...s, bold: !s.bold }))}
                              className={`w-6 h-6 rounded text-xs font-bold flex items-center justify-center focus:outline-none transition-colors ${whyParaStyle.bold ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted'}`}
                            >B</button>
                            <button type="button" title="Italique" onClick={() => setWhyParaStyle(s => ({ ...s, italic: !s.italic }))}
                              className={`w-6 h-6 rounded text-xs italic flex items-center justify-center focus:outline-none transition-colors ${whyParaStyle.italic ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted'}`}
                            >I</button>
                            <span className="w-px h-4 bg-border mx-0.5 shrink-0" />
                            <button type="button" onClick={() => setWhyParaStyle(s => ({ ...s, size: '' }))}
                              className={`px-1.5 h-6 rounded text-[10px] font-medium flex items-center justify-center focus:outline-none transition-colors ${whyParaStyle.size === '' ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted'}`}
                            >Défaut</button>
                            {(['xs','sm','base','lg'] as string[]).map((val, i) => (
                              <button key={val} type="button" onClick={() => setWhyParaStyle(s => ({ ...s, size: val }))}
                                className={`w-6 h-6 rounded text-[10px] font-medium flex items-center justify-center focus:outline-none transition-colors ${whyParaStyle.size === val ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted'}`}
                              >{['XS','S','M','L'][i]}</button>
                            ))}
                            <span className="w-px h-4 bg-border mx-0.5 shrink-0" />
                            <select value={whyParaStyle.font} onChange={e => setWhyParaStyle(s => ({ ...s, font: e.target.value }))}
                              className="h-6 px-1 rounded border border-border bg-background text-[10px] text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                            >
                              <option value="">Défaut</option>
                              <option value="serif">Serif</option>
                              <option value="monospace">Mono</option>
                              <option value="cursive">Déco</option>
                            </select>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Hidden file input for custom icon upload */}
                    <input
                      ref={whyFileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml"
                      className="hidden"
                      onChange={handleWhyIconUpload}
                    />

                    {/* Global style editor — shown in cards mode only */}
                    {whyDisplayMode === 'cards' && (
                      <div className="space-y-1.5 p-3 rounded-xl bg-muted/50 border border-border/60">
                        {([
                          { label: 'Titres', style: whyTitleStyle, set: setWhyTitleStyle },
                          { label: 'Texte',  style: whyTextStyle,  set: setWhyTextStyle  },
                        ] as { label: string; style: WhyStyle; set: React.Dispatch<React.SetStateAction<WhyStyle>> }[]).map(({ label, style, set }) => (
                          <div key={label} className="flex items-center gap-2">
                            <span className="text-[11px] text-muted-foreground w-10 shrink-0">{label}</span>
                            <div className="flex items-center gap-0.5 flex-wrap">
                              <button type="button" title="Gras" onClick={() => set(s => ({ ...s, bold: !s.bold }))}
                                className={`w-6 h-6 rounded text-xs font-bold flex items-center justify-center focus:outline-none transition-colors ${style.bold ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted'}`}
                              >B</button>
                              <button type="button" title="Italique" onClick={() => set(s => ({ ...s, italic: !s.italic }))}
                                className={`w-6 h-6 rounded text-xs italic flex items-center justify-center focus:outline-none transition-colors ${style.italic ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted'}`}
                              >I</button>
                              <span className="w-px h-4 bg-border mx-0.5 shrink-0" />
                              <button type="button" onClick={() => set(s => ({ ...s, size: '' }))}
                                className={`px-1.5 h-6 rounded text-[10px] font-medium flex items-center justify-center focus:outline-none transition-colors ${style.size === '' ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted'}`}
                              >Défaut</button>
                              {(['xs','sm','base','lg'] as string[]).map((val, i) => (
                                <button key={val} type="button" onClick={() => set(s => ({ ...s, size: val }))}
                                  className={`w-6 h-6 rounded text-[10px] font-medium flex items-center justify-center focus:outline-none transition-colors ${style.size === val ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted'}`}
                                >{['XS','S','M','L'][i]}</button>
                              ))}
                              <span className="w-px h-4 bg-border mx-0.5 shrink-0" />
                              <select value={style.font} onChange={e => set(s => ({ ...s, font: e.target.value }))}
                                className="h-6 px-1 rounded border border-border bg-background text-[10px] text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                              >
                                <option value="">Défaut</option>
                                <option value="serif">Serif</option>
                                <option value="monospace">Mono</option>
                                <option value="cursive">Déco</option>
                              </select>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Cards mode */}
                    <div className={`space-y-2 ${whyDisplayMode !== 'cards' ? 'hidden' : ''}`}>
                      {whyItems.map(item => (
                        <div key={item._id} className="flex gap-2 items-start bg-card border border-border rounded-xl p-3">
                          {/* Icon picker */}
                          <div className="flex-shrink-0 relative">
                            <button
                              type="button"
                              onClick={() => setOpenIconPicker(openIconPicker === item._id ? null : item._id)}
                              className="w-9 h-9 flex items-center justify-center border border-border rounded-lg bg-background hover:border-accent/60 focus:outline-none text-accent"
                            >
                              <WhyIcon name={item.icon} className="w-4 h-4" />
                            </button>
                            {openIconPicker === item._id && (
                              <div className="absolute z-20 top-full left-0 mt-1 bg-card border border-border rounded-xl p-2 shadow-lg w-[160px]">
                                <div className="grid grid-cols-5 gap-1">
                                  {WHY_ICON_OPTIONS.map(opt => (
                                    <button
                                      key={opt.name}
                                      type="button"
                                      onClick={() => { updateWhyItem(item._id, 'icon', opt.name); setOpenIconPicker(null); }}
                                      className={`w-7 h-7 flex items-center justify-center rounded-lg transition-colors focus:outline-none ${
                                        item.icon === opt.name
                                          ? 'bg-accent text-accent-foreground'
                                          : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                                      }`}
                                    >
                                      <opt.Comp className="w-4 h-4" />
                                    </button>
                                  ))}
                                </div>
                                <div className="border-t border-border mt-2 pt-2">
                                  <button
                                    type="button"
                                    onClick={() => { setUploadingIconId(item._id); setOpenIconPicker(null); whyFileInputRef.current?.click(); }}
                                    className="w-full flex items-center gap-1.5 px-2 py-1.5 text-xs text-muted-foreground hover:text-foreground hover:bg-muted rounded-lg focus:outline-none"
                                  >
                                    <Image className="w-3.5 h-3.5" />
                                    Importer une icône…
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                          <div className="flex-1 min-w-0 space-y-1.5">
                            <div className="flex items-center gap-2">
                              <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground w-7 shrink-0">H3</span>
                              <button type="button" title="Gras" onClick={() => toggleWhyItem(item._id, 'bold')}
                                className={`w-6 h-6 rounded text-xs font-bold flex items-center justify-center focus:outline-none transition-colors shrink-0 ${item.bold ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted'}`}>B</button>
                              <button type="button" title="Majuscules" onClick={() => toggleWhyItem(item._id, 'caps')}
                                className={`px-1.5 h-6 rounded text-[10px] font-medium flex items-center justify-center focus:outline-none transition-colors shrink-0 ${item.caps ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted'}`}>AA</button>
                              <Input
                                value={item.title}
                                onChange={e => updateWhyItem(item._id, 'title', e.target.value)}
                                placeholder="Titre (ex : Service rapide)"
                                autoCapitalize="sentences"
                                className="text-sm h-8 flex-1"
                              />
                            </div>
                            <Input
                              value={item.text}
                              onChange={e => updateWhyItem(item._id, 'text', e.target.value)}
                              placeholder="Description courte"
                              autoCapitalize="sentences"
                              className="text-sm h-8"
                            />
                            <div className="flex gap-1.5 mt-1">
                              <Input
                                value={item.ctaLabel ?? ''}
                                onChange={e => updateWhyItem(item._id, 'ctaLabel', e.target.value)}
                                placeholder="Texte du bouton (ex : En savoir plus)"
                                autoCapitalize="sentences"
                                className="text-xs h-7 flex-1"
                              />
                              <Input {...plainProps}
                                value={item.ctaUrl ?? ''}
                                onChange={e => updateWhyItem(item._id, 'ctaUrl', e.target.value)}
                                placeholder="URL du lien"
                                className="text-xs h-7 flex-1"
                              />
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => removeWhyItem(item._id)}
                            className="flex-shrink-0 w-8 h-8 flex items-center justify-center rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors focus:outline-none"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>

                    {(whyItems.length > 0 || whyDisplayMode === 'paragraph') && (
                      <button
                        onClick={saveWhySection}
                        disabled={savingWhy}
                        className="flex items-center gap-1.5 px-4 py-2 bg-accent text-accent-foreground rounded-lg text-sm font-medium hover:bg-accent/90 disabled:opacity-50 focus:outline-none"
                      >
                        {savingWhy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                        Enregistrer
                      </button>
                    )}
                  </div>

                  {/* ── Fiches informatives de la page d'accueil ── */}
                  <div className="border-t border-border/60 pt-4 space-y-3">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <p className="text-sm font-medium flex items-center gap-2">
                        <LayoutDashboard className="w-4 h-4 text-muted-foreground" />Fiches informatives
                      </p>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button type="button" onClick={addHomeInfoCard}
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-border text-xs text-muted-foreground hover:bg-muted hover:text-foreground transition-colors focus:outline-none">
                          <Plus className="w-3.5 h-3.5" />Ajouter une fiche
                        </button>
                        <button type="button" onClick={addHomeFaq}
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-border text-xs text-muted-foreground hover:bg-muted hover:text-foreground transition-colors focus:outline-none">
                          <HelpCircle className="w-3.5 h-3.5" />Q&amp;A
                        </button>
                      </div>
                    </div>
                    {homeInfoCards.length === 0 && (
                      <p className="text-xs text-muted-foreground italic">Aucune fiche. Elles s'afficheront sous les annonces sur votre page d'accueil.</p>
                    )}
                    <CardOrderPanel cards={homeInfoCards} onDragEnd={handleHomeInfoCardDragEnd} />
                    <div>
                      <div>
                        <div className="space-y-2">
                          {homeInfoCards.map((card) => (
                            <div key={card._id}>
                              {card.size === 'divider' ? (
                                <div className="flex items-center gap-2 py-1.5 px-1">
                                  <div className="flex-1 h-px bg-border" />
                                  <span className="text-[10px] text-muted-foreground shrink-0 select-none">Séparateur</span>
                                  <div className="flex-1 h-px bg-border" />
                                  <button type="button" onClick={() => removeHomeInfoCard(card._id)}
                                    className="w-6 h-6 flex items-center justify-center rounded text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors focus:outline-none shrink-0">
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ) : (
                              <div className="flex gap-2 items-start bg-card border border-border rounded-xl p-3">
                                <div className="flex-1 min-w-0 space-y-1.5">
                                  {(card.size as string) !== 'divider' && (
                                    <SectionTitleFields card={card} sizeOptions={INFO_TITLE_SIZES}
                                      update={(field, value) => updateHomeInfoCard(card._id, field, value)} />
                                  )}
                                  {card.size === 'faq' ? (
                                    <div className="space-y-2">
                                      {/* ── Question & answer ── */}
                                      <Input value={card.title} onChange={e => updateHomeInfoCard(card._id, 'title', e.target.value)}
                                        autoCapitalize="sentences" spellCheck={true} autoCorrect="on" placeholder="Question" className="text-sm h-8" />
                                      <textarea value={card.text} onChange={e => updateHomeInfoCard(card._id, 'text', e.target.value)}
                                        autoCapitalize="sentences" spellCheck autoCorrect="on" placeholder="Réponse" rows={3}
                                        className="w-full text-sm rounded-md border border-input bg-background px-3 py-1.5 resize-none focus:outline-none focus:ring-1 focus:ring-ring" />
                                      <div className="flex items-center gap-3 flex-wrap pt-0.5">
                                        <label className="flex items-center gap-1.5 cursor-pointer">
                                          <span className="text-[10px] text-muted-foreground shrink-0">Fond :</span>
                                          <div className="relative w-6 h-6 rounded-md border border-border overflow-hidden">
                                            <div className="absolute inset-0" style={{ backgroundColor: card.bgColor || '#ffffff' }} />
                                            <input type="color" value={card.bgColor || '#ffffff'}
                                              onChange={e => updateHomeInfoCard(card._id, 'bgColor', e.target.value)}
                                              className="absolute inset-0 opacity-0 w-full h-full cursor-pointer" />
                                          </div>
                                        </label>
                                        <label className="flex items-center gap-1.5 cursor-pointer">
                                          <span className="text-[10px] text-muted-foreground shrink-0">Flèche :</span>
                                          <div className="relative w-6 h-6 rounded-md border border-border overflow-hidden">
                                            <div className="absolute inset-0" style={{ backgroundColor: card.faqTextColor || '#374151' }} />
                                            <input type="color" value={card.faqTextColor || '#374151'}
                                              onChange={e => updateHomeInfoCard(card._id, 'faqTextColor', e.target.value)}
                                              className="absolute inset-0 opacity-0 w-full h-full cursor-pointer" />
                                          </div>
                                        </label>
                                        <label className="flex items-center gap-1.5 cursor-pointer">
                                          <span className="text-[10px] text-muted-foreground shrink-0">Question :</span>
                                          <div className="relative w-6 h-6 rounded-md border border-border overflow-hidden">
                                            <div className="absolute inset-0" style={{ backgroundColor: card.faqTitleColor || '#111827' }} />
                                            <input type="color" value={card.faqTitleColor || '#111827'}
                                              onChange={e => updateHomeInfoCard(card._id, 'faqTitleColor', e.target.value)}
                                              className="absolute inset-0 opacity-0 w-full h-full cursor-pointer" />
                                          </div>
                                        </label>
                                        <label className="flex items-center gap-1.5 cursor-pointer">
                                          <span className="text-[10px] text-muted-foreground shrink-0">Réponse :</span>
                                          <div className="relative w-6 h-6 rounded-md border border-border overflow-hidden">
                                            <div className="absolute inset-0" style={{ backgroundColor: card.faqBodyColor || '#374151' }} />
                                            <input type="color" value={card.faqBodyColor || '#374151'}
                                              onChange={e => updateHomeInfoCard(card._id, 'faqBodyColor', e.target.value)}
                                              className="absolute inset-0 opacity-0 w-full h-full cursor-pointer" />
                                          </div>
                                        </label>
                                         <label className="flex items-center gap-1.5">
                                           <span className="text-[10px] text-muted-foreground shrink-0">Police :</span>
                                           <select value={card.textFont || ''}
                                             onChange={e => { updateHomeInfoCard(card._id, 'textFont', e.target.value); updateHomeInfoCard(card._id, 'titleFont', e.target.value); }}
                                             className="h-6 px-1 rounded border border-border bg-background text-[10px] text-foreground focus:outline-none focus:ring-1 focus:ring-ring">
                                             <option value="">Défaut</option>
                                             <option value="serif">Serif</option>
                                             <option value="monospace">Mono</option>
                                             <option value="cursive">Déco</option>
                                           </select>
                                         </label>
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="space-y-1.5">
                                      <Input value={card.title} onChange={e => updateHomeInfoCard(card._id, 'title', e.target.value)}
                                        autoCapitalize="sentences" spellCheck={true} autoCorrect="on" placeholder="Titre" className="text-sm h-8" />
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        <select value={(card as any).titleFont || ''} onChange={e => updateHomeInfoCard(card._id, 'titleFont', e.target.value)} className="h-6 px-1 rounded border border-border bg-background text-[10px] text-foreground focus:outline-none focus:ring-1 focus:ring-ring"><option value="">Police</option><option value="serif">Serif</option><option value="monospace">Mono</option><option value="cursive">Déco</option></select>
                                        <select value={(card as any).titleSize || ''} onChange={e => updateHomeInfoCard(card._id, 'titleSize', e.target.value)} className="h-6 px-1 rounded border border-border bg-background text-[10px] text-foreground focus:outline-none focus:ring-1 focus:ring-ring"><option value="">Taille</option><option value="sm">S</option><option value="base">M</option><option value="lg">L</option><option value="xl">XL</option><option value="2xl">2XL</option></select>
                                        <button type="button" onClick={() => { const v=(card as any).titleBold; updateHomeInfoCard(card._id,'titleBold', v===undefined?true:v===true?false:undefined); }} className={`h-6 px-1.5 rounded border text-[10px] font-bold transition-colors focus:outline-none ${(card as any).titleBold===true?'bg-foreground text-background border-foreground':(card as any).titleBold===false?'border-border text-muted-foreground/50':'border-dashed border-border/60 text-muted-foreground/60 hover:bg-muted'}`}>B</button>
                                        <button type="button" onClick={() => { const v=(card as any).titleItalic; updateHomeInfoCard(card._id,'titleItalic', v===undefined?true:v===true?false:undefined); }} className={`h-6 px-1.5 rounded border text-[10px] italic transition-colors focus:outline-none ${(card as any).titleItalic===true?'bg-foreground text-background border-foreground':(card as any).titleItalic===false?'border-border text-muted-foreground/50':'border-dashed border-border/60 text-muted-foreground/60 hover:bg-muted'}`}>I</button>
                                        <button type="button" onClick={() => { const v=(card as any).titleCaps; updateHomeInfoCard(card._id,'titleCaps', v===undefined?true:v===true?false:undefined); }} className={`h-6 px-1.5 rounded border text-[10px] tracking-widest transition-colors focus:outline-none ${(card as any).titleCaps===true?'bg-foreground text-background border-foreground':(card as any).titleCaps===false?'border-border text-muted-foreground/50':'border-dashed border-border/60 text-muted-foreground/60 hover:bg-muted'}`}>C</button>
                                      </div>
                                      <div className="flex items-center gap-1.5">
                                        <SectionTitleIconPicker value={(card as any).subtitleIcon || ''} onChange={v => updateHomeInfoCard(card._id, 'subtitleIcon', v)} />
                                        <Input value={(card as any).subtitle || ''} onChange={e => updateHomeInfoCard(card._id, 'subtitle', e.target.value)}
                                        autoCapitalize="sentences" spellCheck={true} autoCorrect="on" placeholder="Sous-titre (optionnel)" className="text-sm h-8 flex-1" />
                                      </div>
                                      <textarea value={(card as any).text || ''} onChange={e => updateHomeInfoCard(card._id, 'text', e.target.value)}
                                        autoCapitalize="sentences" spellCheck autoCorrect="on" placeholder="Description" rows={2}
                                        className="w-full text-sm rounded-md border border-input bg-background px-3 py-1.5 resize-none focus:outline-none focus:ring-1 focus:ring-ring" />
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        <select value={(card as any).textFont || ''} onChange={e => updateHomeInfoCard(card._id, 'textFont', e.target.value)} className="h-6 px-1 rounded border border-border bg-background text-[10px] text-foreground focus:outline-none focus:ring-1 focus:ring-ring"><option value="">Police</option><option value="serif">Serif</option><option value="monospace">Mono</option><option value="cursive">Déco</option></select>
                                        <select value={(card as any).textSize || ''} onChange={e => updateHomeInfoCard(card._id, 'textSize', e.target.value)} className="h-6 px-1 rounded border border-border bg-background text-[10px] text-foreground focus:outline-none focus:ring-1 focus:ring-ring"><option value="">Taille</option><option value="sm">S</option><option value="base">M</option><option value="lg">L</option><option value="xl">XL</option></select>
                                        <label className="flex items-center gap-1 cursor-pointer ml-1"><input type="checkbox" checked={!!(card as any).shadow} onChange={e => updateHomeInfoCard(card._id, 'shadow', e.target.checked)} className="w-3.5 h-3.5 accent-accent" /><span className="text-[11px] text-muted-foreground">Ombre</span></label>
                                      </div>
                                    </div>
                                  )}
                                  <div className="flex gap-1 flex-wrap pt-0.5">
                                    {(['sm','lg','banner','faq'] as InfoCard['size'][]).map(s => (
                                      <button key={s as string} type="button" onClick={() => updateHomeInfoCard(card._id, 'size', s as string)}
                                        className={`px-2 py-0.5 rounded text-[11px] font-medium border transition-colors focus:outline-none ${card.size === s ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:bg-muted'}`}>
                                        {s === 'sm' ? 'Compacte' : s === 'lg' ? 'Grande' : s === 'banner' ? 'Bannière' : 'Q&A'}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                                <button type="button" onClick={() => removeHomeInfoCard(card._id)}
                                  className="flex-shrink-0 w-8 h-8 flex items-center justify-center rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors focus:outline-none">
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                    {homeInfoCards.length > 0 && (
                      <button type="button" onClick={() => saveHomeInfoCards(homeInfoCards)} disabled={savingHomeCards}
                        className="flex items-center gap-1.5 px-4 py-2 bg-accent text-accent-foreground rounded-lg text-sm font-medium hover:bg-accent/90 disabled:opacity-50 focus:outline-none">
                        {savingHomeCards ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                        Enregistrer les fiches
                      </button>
                    )}
                  </div>

                  {/* ── Ordre des sections ── */}
                  <div className="border-t border-border/60 pt-4 space-y-2">
                    <p className="text-sm font-medium flex items-center gap-2">
                      <GripVertical className="w-4 h-4 text-muted-foreground" />Ordre des sections
                    </p>
                    <p className="text-xs text-muted-foreground">Glissez pour réorganiser l'ordre d'affichage sur la vitrine.</p>
                    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleHomeSectionDragEnd}>
                      <SortableContext items={homeSectionOrder} strategy={verticalListSortingStrategy}>
                        <div className="space-y-1.5">
                          {homeSectionOrder.map(sec => {
                            const _secLabel: Record<string, string> = {
                              whyus: 'Pourquoi nous choisir ?',
                              infocards: 'Q&As',
                              avis: 'Avis clients',
                              horaires: 'Horaires & Contact',
                              contenus: 'Actualités & Guides',
                            };
                            const _secIcon: Record<string, React.ReactNode> = {
                              whyus: <Star className="w-3.5 h-3.5 text-accent" />,
                              infocards: <LayoutDashboard className="w-3.5 h-3.5 text-accent" />,
                              avis: <Star className="w-3.5 h-3.5 text-amber-400" />,
                              horaires: <MapPin className="w-3.5 h-3.5 text-blue-500" />,
                              contenus: <Newspaper className="w-3.5 h-3.5 text-purple-500" />,
                            };
                            return (
                              <SortablePageWrapper key={sec} id={sec}>
                                <div className="flex items-center gap-3 px-3 py-2.5 bg-card border border-border rounded-xl">
                                  <GripVertical className="w-4 h-4 text-muted-foreground/50 shrink-0" />
                                  {_secIcon[sec] ?? null}
                                  <span className="text-sm flex-1">{_secLabel[sec] ?? sec}</span>
                                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                                    {['avis','horaires','contenus'].includes(sec) ? 'Complémentaire' : 'Section'}
                                  </span>
                                </div>
                              </SortablePageWrapper>
                            );
                          })}
                        </div>
                      </SortableContext>
                    </DndContext>
                  </div>

                  <PageBottomSectionsEditor dealerId={dealerId} pageKey="annonces" displayOptions={dealer?.displayOptions} />
                  </div>
                </div>
              )}

              {/* À propos inline editor */}
              {p.tab === 'apropos' && editingSystem === 'apropos' && (
                <div className="mt-2 bg-muted/40 border border-accent/20 rounded-2xl p-4 space-y-3">
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <div className="relative shrink-0">
                        <button type="button"
                          onClick={() => { setOpenDescTitleIconPicker(v => !v); setOpenDescSubtitleIconPicker(false); }}
                          className="w-7 h-7 flex items-center justify-center border border-border rounded-lg bg-background hover:border-accent/60 focus:outline-none text-accent">
                          {descriptionTitleIcon ? <WhyIcon name={descriptionTitleIcon} className="w-3.5 h-3.5" /> : <Search className="w-3 h-3 text-muted-foreground/40" />}
                        </button>
                        {openDescTitleIconPicker && (
                          <div className="absolute z-20 top-full left-0 mt-1 bg-card border border-border rounded-xl p-2 shadow-lg w-[164px]">
                            <div className="grid grid-cols-5 gap-1">
                              {WHY_ICON_OPTIONS.map(opt => (
                                <button key={opt.name} type="button"
                                  onClick={() => { setDescriptionTitleIcon(opt.name); setOpenDescTitleIconPicker(false); }}
                                  className={`w-7 h-7 flex items-center justify-center rounded-lg transition-colors focus:outline-none ${descriptionTitleIcon === opt.name ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}>
                                  <opt.Comp className="w-4 h-4" />
                                </button>
                              ))}
                            </div>
                            <button type="button"
                              onClick={() => { setDescriptionTitleIcon(''); setOpenDescTitleIconPicker(false); }}
                              className="mt-1 w-full flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-border text-[11px] text-muted-foreground hover:bg-muted transition-colors focus:outline-none">
                              Aucune
                            </button>
                            <button type="button"
                              onClick={() => { setOpenDescTitleIconPicker(false); descTitleIconUploadRef.current?.click(); }}
                              className="mt-1 w-full flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-dashed border-border text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground transition-colors focus:outline-none">
                              <Upload className="w-3 h-3" />Importer
                            </button>
                          </div>
                        )}
                      </div>
                      <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground w-7 shrink-0">H2</span>
                      <button type="button" title="Gras" onClick={() => setDescriptionTitleBold(v => !v)}
                        className={`w-6 h-6 rounded text-xs font-bold flex items-center justify-center focus:outline-none transition-colors shrink-0 ${descriptionTitleBold ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted'}`}>B</button>
                      <button type="button" title="Majuscules" onClick={() => setDescriptionTitleCaps(v => !v)}
                        className={`px-1.5 h-6 rounded text-[10px] font-medium flex items-center justify-center focus:outline-none transition-colors shrink-0 ${descriptionTitleCaps ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted'}`}>AA</button>
                       <button type="button" title="Italique" onClick={() => setDescriptionTitleItalic(v => !v)} className={`w-6 h-6 rounded text-xs italic flex items-center justify-center focus:outline-none transition-colors shrink-0 ${descriptionTitleItalic ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted'}`}>I</button>
                       <label className="w-6 h-6 rounded border border-border overflow-hidden flex items-center justify-center shrink-0 cursor-pointer hover:border-accent/60 relative" title="Couleur H2"><input type="color" value={descriptionTitleColor || '#000000'} onChange={e => setDescriptionTitleColor(e.target.value)} className="absolute opacity-0 inset-0 w-full h-full cursor-pointer" /><div className="w-3.5 h-3.5 rounded-sm border border-border/40" style={{ background: descriptionTitleColor || 'transparent' }} /></label>
                       {(['left','center','right'] as const).map(a => (<button key={a} type="button" onClick={() => setDescriptionTitleAlign(prev => prev === a ? '' : a)} className={`w-6 h-6 rounded text-[10px] flex items-center justify-center border transition-colors focus:outline-none shrink-0 ${descriptionTitleAlign === a ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:bg-muted'}`}>{a === 'left' ? '←' : a === 'center' ? '↔' : '→'}</button>))}
                      <input
                        type="text"
                        value={descriptionTitle}
                        onChange={e => setDescriptionTitle(e.target.value)}
                        autoCapitalize="sentences" spellCheck={true} autoCorrect="on" placeholder="Titre principal (ex : À propos, Notre histoire…)"
                        className="flex-1 rounded-lg border border-border bg-background px-3 py-1.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-accent/40"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="relative shrink-0">
                        <button type="button"
                          onClick={() => { setOpenDescSubtitleIconPicker(v => !v); setOpenDescTitleIconPicker(false); }}
                          className="w-7 h-7 flex items-center justify-center border border-border rounded-lg bg-background hover:border-accent/60 focus:outline-none text-accent">
                          {descriptionSubtitleIcon ? <WhyIcon name={descriptionSubtitleIcon} className="w-3.5 h-3.5" /> : <Search className="w-3 h-3 text-muted-foreground/40" />}
                        </button>
                        {openDescSubtitleIconPicker && (
                          <div className="absolute z-20 top-full left-0 mt-1 bg-card border border-border rounded-xl p-2 shadow-lg w-[164px]">
                            <div className="grid grid-cols-5 gap-1">
                              {WHY_ICON_OPTIONS.map(opt => (
                                <button key={opt.name} type="button"
                                  onClick={() => { setDescriptionSubtitleIcon(opt.name); setOpenDescSubtitleIconPicker(false); }}
                                  className={`w-7 h-7 flex items-center justify-center rounded-lg transition-colors focus:outline-none ${descriptionSubtitleIcon === opt.name ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}>
                                  <opt.Comp className="w-4 h-4" />
                                </button>
                              ))}
                            </div>
                            <button type="button"
                              onClick={() => { setDescriptionSubtitleIcon(''); setOpenDescSubtitleIconPicker(false); }}
                              className="mt-1 w-full flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-border text-[11px] text-muted-foreground hover:bg-muted transition-colors focus:outline-none">
                              Aucune
                            </button>
                            <button type="button"
                              onClick={() => { setOpenDescSubtitleIconPicker(false); descSubtitleIconUploadRef.current?.click(); }}
                              className="mt-1 w-full flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-dashed border-border text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground transition-colors focus:outline-none">
                              <Upload className="w-3 h-3" />Importer
                            </button>
                          </div>
                        )}
                      </div>
                      <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground w-7 shrink-0">H3</span>
                      <button type="button" title="Gras" onClick={() => setDescriptionSubtitleBold(v => !v)}
                        className={`w-6 h-6 rounded text-xs font-bold flex items-center justify-center focus:outline-none transition-colors shrink-0 ${descriptionSubtitleBold ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted'}`}>B</button>
                      <button type="button" title="Majuscules" onClick={() => setDescriptionSubtitleCaps(v => !v)}
                        className={`px-1.5 h-6 rounded text-[10px] font-medium flex items-center justify-center focus:outline-none transition-colors shrink-0 ${descriptionSubtitleCaps ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted'}`}>AA</button>
                       <button type="button" title="Italique" onClick={() => setDescriptionSubtitleItalic(v => !v)} className={`w-6 h-6 rounded text-xs italic flex items-center justify-center focus:outline-none transition-colors shrink-0 ${descriptionSubtitleItalic ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted'}`}>I</button>
                       <label className="w-6 h-6 rounded border border-border overflow-hidden flex items-center justify-center shrink-0 cursor-pointer hover:border-accent/60 relative" title="Couleur H3"><input type="color" value={descriptionSubtitleColor || '#000000'} onChange={e => setDescriptionSubtitleColor(e.target.value)} className="absolute opacity-0 inset-0 w-full h-full cursor-pointer" /><div className="w-3.5 h-3.5 rounded-sm border border-border/40" style={{ background: descriptionSubtitleColor || 'transparent' }} /></label>
                       {(['left','center','right'] as const).map(a => (<button key={a} type="button" onClick={() => setDescriptionSubtitleAlign(prev => prev === a ? '' : a)} className={`w-6 h-6 rounded text-[10px] flex items-center justify-center border transition-colors focus:outline-none shrink-0 ${descriptionSubtitleAlign === a ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:bg-muted'}`}>{a === 'left' ? '←' : a === 'center' ? '↔' : '→'}</button>))}
                      <input
                        type="text"
                        value={descriptionSubtitle}
                        onChange={e => setDescriptionSubtitle(e.target.value)}
                        autoCapitalize="sentences" spellCheck={true} autoCorrect="on" placeholder="Sous-titre (optionnel)"
                        className="flex-1 rounded-lg border border-border bg-background px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-accent/40"
                      />
                    </div>
                    <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" ref={descTitleIconUploadRef} className="hidden" onChange={handleDescTitleIconUpload} />
                    <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" ref={descSubtitleIconUploadRef} className="hidden" onChange={handleDescSubtitleIconUpload} />
                  </div>
                  <textarea
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-accent/40"
                    rows={5}
                    autoCapitalize="sentences" spellCheck={true} autoCorrect="on" placeholder="Décrivez votre concession (spécialités, années d'expérience, services…)"
                    value={aboutText}
                    onChange={e => setAboutText(e.target.value)}
                    onBlur={e => { const v = capSentences(e.target.value); if (v !== e.target.value) setAboutText(v); }}
                  />
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs text-muted-foreground w-16">Titre</span>
                      {DESCRIPTION_SIZES.map(opt => (
                        <button key={opt.value} type="button"
                          onClick={() => setDescriptionTitleSize(opt.value)}
                          className={`${opt.value === '' ? 'px-2' : 'w-7'} h-6 rounded text-[10px] font-medium border transition-colors focus:outline-none ${descriptionTitleSize === opt.value ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:bg-muted'}`}>
                          {opt.label}
                        </button>
                      ))}
                      <span className="w-px h-4 bg-border mx-0.5 shrink-0" />
                      <select value={descriptionTitleFont} onChange={e => setDescriptionTitleFont(e.target.value)}
                        className="h-6 px-1 rounded border border-border bg-background text-[10px] text-foreground focus:outline-none focus:ring-1 focus:ring-ring">
                        <option value="">Défaut</option>
                        <option value="serif">Serif</option>
                        <option value="monospace">Mono</option>
                        <option value="cursive">Déco</option>
                      </select>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                    <div className="flex items-center gap-2 flex-wrap">
                       <span className="text-xs text-muted-foreground w-16">Sous-titre</span>
                       {DESCRIPTION_SIZES.map(opt => (
                         <button key={opt.value} type="button"
                           onClick={() => setDescriptionSubtitleSize(opt.value)}
                           className={`${opt.value === '' ? 'px-2' : 'w-7'} h-6 rounded text-[10px] font-medium border transition-colors focus:outline-none ${descriptionSubtitleSize === opt.value ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:bg-muted'}`}>
                           {opt.label}
                         </button>
                       ))}
                       <span className="w-px h-4 bg-border mx-0.5 shrink-0" />
                       <select value={descriptionSubtitleFont} onChange={e => setDescriptionSubtitleFont(e.target.value)}
                         className="h-6 px-1 rounded border border-border bg-background text-[10px] text-foreground focus:outline-none focus:ring-1 focus:ring-ring">
                         <option value="">Défaut</option>
                         <option value="serif">Serif</option>
                         <option value="monospace">Mono</option>
                         <option value="cursive">Déco</option>
                       </select>
                    </div>
                      <span className="text-xs text-muted-foreground w-16">Texte</span>
                      {DESCRIPTION_SIZES.map(opt => (
                        <button key={opt.value} type="button"
                          onClick={() => setDescriptionSize(opt.value)}
                          className={`${opt.value === '' ? 'px-2' : 'w-7'} h-6 rounded text-[10px] font-medium border transition-colors focus:outline-none ${descriptionSize === opt.value ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:bg-muted'}`}>
                          {opt.label}
                        </button>
                      ))}
                      <span className="w-px h-4 bg-border mx-0.5 shrink-0" />
                      <select value={descriptionFont} onChange={e => setDescriptionFont(e.target.value)}
                        className="h-6 px-1 rounded border border-border bg-background text-[10px] text-foreground focus:outline-none focus:ring-1 focus:ring-ring">
                        <option value="">Défaut</option>
                        <option value="serif">Serif</option>
                        <option value="monospace">Mono</option>
                        <option value="cursive">Déco</option>
                      </select>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <div className="border-t border-border/60 pt-3 space-y-1.5">
                       <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground mb-1">Défauts des blocs</p>
                       <div className="flex items-center gap-1.5 flex-wrap">
                         <span className="text-xs text-muted-foreground w-9">Titre</span>
                         {DESCRIPTION_SIZES.map(opt => (<button key={opt.value} type="button" onClick={() => setAproposCardDefaults(d => ({...d, titleSize: opt.value}))} className={`${opt.value === '' ? 'px-1.5' : 'w-6'} h-6 rounded text-[10px] font-medium border transition-colors focus:outline-none ${aproposCardDefaults.titleSize === opt.value ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:bg-muted'}`}>{opt.label}</button>))}
                       </div>
                       <div className="flex items-center gap-1.5 flex-wrap">
                         <span className="text-xs text-muted-foreground w-9">Texte</span>
                         {DESCRIPTION_SIZES.map(opt => (<button key={opt.value} type="button" onClick={() => setAproposCardDefaults(d => ({...d, textSize: opt.value}))} className={`${opt.value === '' ? 'px-1.5' : 'w-6'} h-6 rounded text-[10px] font-medium border transition-colors focus:outline-none ${aproposCardDefaults.textSize === opt.value ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:bg-muted'}`}>{opt.label}</button>))}
                       </div>
                    </div>
                    <button type="button" title="Ombre portée sur la carte de description" onClick={() => setDescriptionCardShadow(!descriptionCardShadow)}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors focus:outline-none ${descriptionCardShadow ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:bg-muted'}`}>
                      Ombre sur la carte
                    </button>
                    <button
                      onClick={saveAbout}
                      disabled={savingAbout}
                      className="flex items-center gap-1.5 px-4 py-2 bg-accent text-accent-foreground rounded-lg text-sm font-medium hover:bg-accent/90 disabled:opacity-50 focus:outline-none"
                    >
                      {savingAbout ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                      Enregistrer
                    </button>
                  </div>

                  {/* Promo video */}
                  <div className="border-t border-border/60 pt-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-medium flex items-center gap-2"><Play className="w-4 h-4 text-muted-foreground" />Vidéo de présentation</p>
                      {promoVideoUrl && (
                        <button type="button" onClick={togglePromoVideoVisibility}
                          className={`flex items-center gap-1 px-2 py-1 rounded-lg border text-xs font-medium transition-colors focus:outline-none ${showPromoVideo ? 'border-border text-muted-foreground hover:bg-muted' : 'border-accent/40 bg-accent/10 text-accent'}`}>
                          {showPromoVideo ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          {showPromoVideo ? 'Masquer' : 'Afficher'}
                        </button>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">Vidéo promo, présentation de votre équipe ou de votre showroom. Collez un lien YouTube ou téléversez un fichier.</p>
                    {/* YouTube URL input */}
                    <div className="flex gap-2">
                      <input {...plainProps}
                        type="url"
                        value={ytInput}
                        onChange={e => setYtInput(e.target.value)}
                        placeholder="https://www.youtube.com/watch?v=..."
                        className="flex-1 text-sm rounded-xl border border-border bg-background px-3 py-2 focus:outline-none focus:ring-1 focus:ring-accent min-w-0"
                      />
                      <button
                        type="button"
                        onClick={saveYtUrl}
                        disabled={savingYt || !ytInput.trim()}
                        className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-accent text-accent-foreground text-sm font-medium hover:opacity-90 disabled:opacity-50 transition-opacity focus:outline-none flex-shrink-0"
                      >
                        {savingYt ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                        Enregistrer
                      </button>
                    </div>
                    {promoVideoUrl ? (
                      <div className="space-y-3">
                        <video
                          src={promoVideoUrl}
                          poster={promoVideoThumbnail || undefined}
                          controls
                          className="w-full rounded-xl bg-black"
                          style={{ maxHeight: '240px' }}
                        />

                        {/* Thumbnail picker */}
                        <div className="flex items-center gap-3">
                          {promoVideoThumbnail ? (
                            <div className="relative flex-shrink-0 w-20 h-12 rounded-lg overflow-hidden border border-border">
                              <img src={promoVideoThumbnail} alt="Miniature" className="w-full h-full object-cover" />
                              <button
                                type="button"
                                onClick={removePromoVideoThumbnail}
                                className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-black/70 text-white text-[10px] flex items-center justify-center hover:bg-red-600 transition-colors"
                              >×</button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => promoThumbRef.current?.click()}
                              disabled={uploadingThumbnail}
                              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-dashed border-border text-xs text-muted-foreground hover:border-accent/50 hover:text-foreground transition-colors focus:outline-none disabled:opacity-50"
                            >
                              {uploadingThumbnail ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}
                              {uploadingThumbnail ? 'Envoi…' : 'Miniature de couverture'}
                            </button>
                          )}
                          <span className="text-xs text-muted-foreground">Image affichée avant lecture</span>
                        </div>

                        <button
                          onClick={removePromoVideo}
                          className="flex items-center gap-1.5 text-xs text-red-500 hover:text-red-700 transition-colors focus:outline-none"
                        >
                          <Trash2 className="w-3.5 h-3.5" />Supprimer la vidéo
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => promoVideoRef.current?.click()}
                        disabled={uploadingVideo}
                        className="flex items-center justify-center gap-2 w-full px-4 py-3 rounded-xl border-2 border-dashed border-border text-sm text-muted-foreground hover:border-accent/50 hover:text-foreground transition-colors focus:outline-none disabled:opacity-50"
                      >
                        {uploadingVideo ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                        {uploadingVideo ? 'Téléchargement en cours…' : 'Choisir une vidéo'}
                      </button>
                    )}
                    <input ref={promoVideoRef} type="file" accept="video/*" className="hidden" onChange={handleVideoUpload} />
                    <input ref={promoThumbRef} type="file" accept="image/*" className="hidden" onChange={handleThumbnailUpload} />
                  </div>

                  {/* ── Fiches informatives ── */}
                  <div className="border-t border-border/60 pt-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-medium flex items-center gap-2">
                        <LayoutDashboard className="w-4 h-4 text-muted-foreground" />Fiches informatives
                      </p>
                      <div className="flex items-center gap-1.5">
                        <button type="button" onClick={addInfoDivider}
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-border text-xs text-muted-foreground hover:bg-muted hover:text-foreground transition-colors focus:outline-none">
                          — Séparateur
                        </button>
                        <button type="button" onClick={addInfoCard}
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-border text-xs text-muted-foreground hover:bg-muted hover:text-foreground transition-colors focus:outline-none">
                          <Plus className="w-3.5 h-3.5" />Ajouter une fiche
                        </button>
                        <button type="button" onClick={addCtaStrip}
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-border text-xs text-muted-foreground hover:bg-muted hover:text-foreground transition-colors focus:outline-none">
                          <Zap className="w-3.5 h-3.5" />Bandeau CTA
                        </button>
                        <button type="button" onClick={() => {
                          const newCard = { _id: Date.now(), icon: '5', subtitleIcon: '', title: 'Client satisfait', subtitle: 'Achat vérifié', text: 'Service impeccable, je recommande vivement.', cta: '', ctaUrl: '', ctaBtnSize: 'md', ctaBg: '', ctaAlign: 'left', size: 'testimonial' as const, titleSize: '', textSize: '', titleFont: '', textFont: '', titleBold: true, titleCaps: false, subtitleBold: false, subtitleCaps: false, image: '', shadow: false };
                          setInfoCards(prev => [...prev, newCard]);
                        }}
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-border text-xs text-muted-foreground hover:bg-muted hover:text-foreground transition-colors focus:outline-none">
                          <Star className="w-3.5 h-3.5" />Témoignage
                        </button>
                        <button type="button" onClick={addTeamMember}
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-border text-xs text-muted-foreground hover:bg-muted hover:text-foreground transition-colors focus:outline-none">
                          <Users className="w-3.5 h-3.5" />Membre d'équipe
                        </button>
                        <button type="button" onClick={addFaq}
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-border text-xs text-muted-foreground hover:bg-muted hover:text-foreground transition-colors focus:outline-none">
                          <ChevronDown className="w-3.5 h-3.5" />Q&amp;A
                        </button>
                      </div>
                    </div>
                    {infoCards.length === 0 && (
                      <p className="text-xs text-muted-foreground italic">Aucune fiche. Cliquez sur « Ajouter une fiche » pour en créer une.</p>
                    )}
                    <CardOrderPanel cards={infoCards} onDragEnd={handleInfoCardDragEnd} />
                    <div>
                      <div>
                        <div className="space-y-2">
                          {infoCards.map((card) => {
                            if (card.size === 'divider') return (
                              <div key={card._id}>
                                <div data-info-card-id={card._id} className="flex items-center gap-2 py-1">
                                  <div className="flex-1 flex items-center gap-2">
                                    <div className="flex-1 h-0.5 bg-red-500 rounded-full" />
                                    <span className="text-[10px] text-red-500 font-semibold whitespace-nowrap shrink-0 select-none">Séparateur</span>
                                    <div className="flex-1 h-0.5 bg-red-500 rounded-full" />
                                  </div>
                                  <button type="button" onClick={() => removeInfoCard(card._id)}
                                    className="flex-shrink-0 w-8 h-8 flex items-center justify-center rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors focus:outline-none">
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                              </div>
                            );
                            return (
                            <div key={card._id}>
                            <div data-info-card-id={card._id} className={`flex gap-2 items-start bg-card border border-border rounded-xl p-3 ${card.size === 'banner' || card.size === 'banner-md' || card.size === 'vertical-lg' || card.size === 'vertical-md' ? 'flex-col' : ''}`}>
                          {(card.size === 'banner' || card.size === 'banner-md' || card.size === 'vertical-lg' || card.size === 'vertical-md') && (
                            <div className="w-full">
                              <div className="relative w-full h-28 rounded-lg overflow-hidden border border-dashed border-border bg-muted/40 flex items-center justify-center cursor-pointer group"
                                onClick={() => { setUploadingBannerImageId(card._id); bannerImageUploadRef.current?.click(); }}>
                                {card.image
                                  ? <img src={card.image} className="absolute inset-0 w-full h-full object-cover rounded-lg" alt="" />
                                  : <div className="flex flex-col items-center gap-1 text-muted-foreground"><Upload className="w-5 h-5" /><span className="text-xs">Photo de la carte</span></div>}
                                <div className="absolute inset-0 bg-black/15 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity rounded-lg">
                                  <span className="text-white text-xs font-medium flex items-center gap-1 bg-black/40 px-2 py-1 rounded-full"><Upload className="w-3.5 h-3.5" />Changer</span>
                                </div>
                                {card.image && <div className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-green-500 flex items-center justify-center pointer-events-none" style={{ opacity: 1 }}><svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 12 12"><path d="M2 6l3 3 5-5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg></div>}
                              </div>
                              {card.image && (
                                <button type="button" onClick={() => updateInfoCard(card._id, 'image', '')}
                                  className="mt-1 text-xs text-muted-foreground hover:text-destructive transition-colors focus:outline-none">
                                  Supprimer la photo
                                </button>
                              )}
                            </div>
                          )}
                          {/* Round avatar upload for team-member cards */}
                          {card.size === 'team-member' && (
                            <div className="flex-shrink-0 flex flex-col items-center gap-1">
                              <div
                                className="relative w-14 h-14 rounded-full overflow-hidden border-2 border-dashed border-border bg-muted/40 flex items-center justify-center cursor-pointer group"
                                onClick={() => { setUploadingBannerImageId(card._id); bannerImageUploadRef.current?.click(); }}
                              >
                                {card.image
                                  ? <img src={card.image} className="absolute inset-0 w-full h-full object-cover" alt="" />
                                  : <div className="flex flex-col items-center gap-0.5 text-muted-foreground/60"><Camera className="w-3.5 h-3.5" /><span className="text-[9px]">Photo</span></div>}
                                <div className="absolute inset-0 bg-black/20 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                                  <Upload className="w-3.5 h-3.5 text-white" />
                                </div>
                              </div>
                              {card.image && (
                                <button type="button" onClick={() => updateInfoCard(card._id, 'image', '')}
                                  className="text-[9px] text-muted-foreground hover:text-destructive transition-colors focus:outline-none leading-tight">
                                  Suppr.
                                </button>
                              )}
                            </div>
                          )}
                          <div className="flex-1 min-w-0 space-y-1.5">
                            {(card.size as string) !== 'divider' && (
                              <SectionTitleFields card={card} sizeOptions={INFO_TITLE_SIZES}
                                update={(field, value) => updateInfoCard(card._id, field as any, value as any)} />
                            )}
                            {card.size === 'faq' ? (
                              <div className="space-y-2">
                                {/* ── Question & answer ── */}
                                <Input value={card.title} onChange={e => updateInfoCard(card._id, 'title', e.target.value)}
                                  autoCapitalize="sentences" spellCheck={true} autoCorrect="on" placeholder="Question" className="text-sm h-8" />
                                <textarea value={card.text} onChange={e => updateInfoCard(card._id, 'text', e.target.value)}
                                  autoCapitalize="sentences" spellCheck autoCorrect="on" placeholder="Réponse" rows={3}
                                  className="w-full text-sm rounded-md border border-input bg-background px-3 py-1.5 resize-none focus:outline-none focus:ring-1 focus:ring-ring" />
                                {/* Q&A colour controls */}
                                <div className="flex items-center gap-3 pt-0.5 flex-wrap">
                                  <label className="flex items-center gap-1.5 cursor-pointer">
                                    <span className="text-[10px] text-muted-foreground shrink-0">Fond :</span>
                                    <div className="relative w-6 h-6 rounded-md border border-border overflow-hidden">
                                      <div className="absolute inset-0" style={{ backgroundColor: card.bgColor || '#ffffff' }} />
                                      <input type="color" value={card.bgColor || '#ffffff'}
                                        onChange={e => updateInfoCard(card._id, 'bgColor', e.target.value)}
                                        className="absolute inset-0 opacity-0 w-full h-full cursor-pointer" />
                                    </div>
                                  </label>
                                  <label className="flex items-center gap-1.5 cursor-pointer">
                                    <span className="text-[10px] text-muted-foreground shrink-0">Flèche :</span>
                                    <div className="relative w-6 h-6 rounded-md border border-border overflow-hidden">
                                      <div className="absolute inset-0" style={{ backgroundColor: (card as any).faqTextColor || '#374151' }} />
                                      <input type="color" value={(card as any).faqTextColor || '#374151'}
                                        onChange={e => updateInfoCard(card._id, 'faqTextColor', e.target.value)}
                                        className="absolute inset-0 opacity-0 w-full h-full cursor-pointer" />
                                    </div>
                                  </label>
                                  <label className="flex items-center gap-1.5 cursor-pointer">
                                    <span className="text-[10px] text-muted-foreground shrink-0">Question :</span>
                                    <div className="relative w-6 h-6 rounded-md border border-border overflow-hidden">
                                      <div className="absolute inset-0" style={{ backgroundColor: (card as any).faqTitleColor || '#111827' }} />
                                      <input type="color" value={(card as any).faqTitleColor || '#111827'}
                                        onChange={e => updateInfoCard(card._id, 'faqTitleColor', e.target.value)}
                                        className="absolute inset-0 opacity-0 w-full h-full cursor-pointer" />
                                    </div>
                                  </label>
                                  <label className="flex items-center gap-1.5 cursor-pointer">
                                    <span className="text-[10px] text-muted-foreground shrink-0">Réponse :</span>
                                    <div className="relative w-6 h-6 rounded-md border border-border overflow-hidden">
                                      <div className="absolute inset-0" style={{ backgroundColor: (card as any).faqBodyColor || '#374151' }} />
                                      <input type="color" value={(card as any).faqBodyColor || '#374151'}
                                        onChange={e => updateInfoCard(card._id, 'faqBodyColor', e.target.value)}
                                        className="absolute inset-0 opacity-0 w-full h-full cursor-pointer" />
                                    </div>
                                  </label>
                                   <label className="flex items-center gap-1.5">
                                     <span className="text-[10px] text-muted-foreground shrink-0">Police :</span>
                                     <select value={card.textFont || ''}
                                       onChange={e => { updateInfoCard(card._id, 'textFont', e.target.value); updateInfoCard(card._id, 'titleFont', e.target.value); }}
                                       className="h-6 px-1 rounded border border-border bg-background text-[10px] text-foreground focus:outline-none focus:ring-1 focus:ring-ring">
                                       <option value="">Défaut</option>
                                       <option value="serif">Serif</option>
                                       <option value="monospace">Mono</option>
                                       <option value="cursive">Déco</option>
                                     </select>
                                   </label>
                                </div>
                              </div>
                            ) : card.size === 'team-member' ? (
                              <div className="space-y-1.5">
                                <Input value={card.title} onChange={e => updateInfoCard(card._id, 'title', e.target.value)}
                                  autoCapitalize="sentences" spellCheck={true} autoCorrect="on" placeholder="Nom (ex : Marie Koné)" className="text-sm h-8" />
                                <Input value={card.subtitle} onChange={e => updateInfoCard(card._id, 'subtitle', e.target.value)}
                                  autoCapitalize="sentences" spellCheck={true} autoCorrect="on" placeholder="Poste (ex : Conseillère commerciale)" className="text-sm h-8" />
                                <Input value={card.text} onChange={e => updateInfoCard(card._id, 'text', e.target.value.slice(0, 120))}
                                  autoCapitalize="sentences" spellCheck={true} autoCorrect="on" placeholder="Bio courte (optionnel)" className="text-sm h-8" maxLength={120} />
                              </div>
                            ) : card.size !== 'sm' ? (
                              <div className="space-y-1.5">
                                <div className="flex items-center gap-2">
                                  <div className="relative shrink-0">
                                    <button type="button"
                                      onClick={() => setOpenInfoIconPicker(openInfoIconPicker === card._id ? null : card._id)}
                                      className="w-7 h-7 flex items-center justify-center border border-border rounded-lg bg-background hover:border-accent/60 focus:outline-none text-accent">
                                      {card.icon ? <WhyIcon name={card.icon} className="w-3.5 h-3.5" /> : <Search className="w-3 h-3 text-muted-foreground/40" />}
                                    </button>
                                    {openInfoIconPicker === card._id && (
                                      <div className="absolute z-20 top-full left-0 mt-1 bg-card border border-border rounded-xl p-2 shadow-lg w-[164px]">
                                        <div className="grid grid-cols-5 gap-1">
                                          {WHY_ICON_OPTIONS.map(opt => (
                                            <button key={opt.name} type="button"
                                              onClick={() => { updateInfoCard(card._id, 'icon', opt.name); setOpenInfoIconPicker(null); }}
                                              className={`w-7 h-7 flex items-center justify-center rounded-lg transition-colors focus:outline-none ${card.icon === opt.name ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}>
                                              <opt.Comp className="w-4 h-4" />
                                            </button>
                                          ))}
                                        </div>
                                        <button type="button"
                                          onClick={() => { updateInfoCard(card._id, 'icon', ''); setOpenInfoIconPicker(null); }}
                                          className="mt-1 w-full flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-border text-[11px] text-muted-foreground hover:bg-muted transition-colors focus:outline-none">
                                          Aucune
                                        </button>
                                        <button type="button"
                                          onClick={() => { setUploadingInfoIconId(card._id); setOpenInfoIconPicker(null); infoIconUploadRef.current?.click(); }}
                                          className="mt-1 w-full flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-dashed border-border text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground transition-colors focus:outline-none">
                                          <Upload className="w-3 h-3" />Importer
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                  <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground w-7 shrink-0">H2</span>
                                   <button type="button" title="Gras" onClick={() => setInfoCards(prev => prev.map(c => c._id === card._id ? { ...c, titleBold: !card.titleBold } : c))}
                                     className={`w-6 h-6 rounded text-xs font-bold flex items-center justify-center focus:outline-none transition-colors shrink-0 ${card.titleBold === true ? 'bg-accent text-accent-foreground' : card.titleBold === false ? 'text-muted-foreground/50 hover:bg-muted' : 'border border-dashed border-border text-muted-foreground/60 hover:bg-muted'}`}>B</button>
                                   <button type="button" title="Majuscules" onClick={() => setInfoCards(prev => prev.map(c => c._id === card._id ? { ...c, titleCaps: !card.titleCaps } : c))}
                                     className={`px-1.5 h-6 rounded text-[10px] font-medium flex items-center justify-center focus:outline-none transition-colors shrink-0 ${card.titleCaps === true ? 'bg-accent text-accent-foreground' : card.titleCaps === false ? 'text-muted-foreground/50 hover:bg-muted' : 'border border-dashed border-border text-muted-foreground/60 hover:bg-muted'}`}>AA</button>
                                  <Input value={card.title} onChange={e => updateInfoCard(card._id, 'title', e.target.value)}
                                    autoCapitalize="sentences" spellCheck={true} autoCorrect="on" placeholder="Titre principal" className="text-sm h-8 flex-1" />
                                </div>
                                 <div className="flex items-center gap-2">
                                  <div className="relative shrink-0">
                                    <button type="button"
                                      onClick={() => setOpenInfoSubtitleIconPicker(openInfoSubtitleIconPicker === card._id ? null : card._id)}
                                      className="w-7 h-7 flex items-center justify-center border border-border rounded-lg bg-background hover:border-accent/60 focus:outline-none text-accent">
                                      {card.subtitleIcon ? <WhyIcon name={card.subtitleIcon} className="w-3.5 h-3.5" /> : <Search className="w-3 h-3 text-muted-foreground/40" />}
                                    </button>
                                    {openInfoSubtitleIconPicker === card._id && (
                                      <div className="absolute z-20 top-full left-0 mt-1 bg-card border border-border rounded-xl p-2 shadow-lg w-[164px]">
                                        <div className="grid grid-cols-5 gap-1">
                                          {WHY_ICON_OPTIONS.map(opt => (
                                            <button key={opt.name} type="button"
                                              onClick={() => { updateInfoCard(card._id, 'subtitleIcon', opt.name); setOpenInfoSubtitleIconPicker(null); }}
                                              className={`w-7 h-7 flex items-center justify-center rounded-lg transition-colors focus:outline-none ${card.subtitleIcon === opt.name ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}>
                                              <opt.Comp className="w-4 h-4" />
                                            </button>
                                          ))}
                                        </div>
                                        <button type="button"
                                          onClick={() => { updateInfoCard(card._id, 'subtitleIcon', ''); setOpenInfoSubtitleIconPicker(null); }}
                                          className="mt-1 w-full flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-border text-[11px] text-muted-foreground hover:bg-muted transition-colors focus:outline-none">
                                          Aucune
                                        </button>
                                        <button type="button"
                                          onClick={() => { uploadingInfoSubtitleIconTarget.current = card._id; setOpenInfoSubtitleIconPicker(null); infoSubtitleIconUploadRef.current?.click(); }}
                                          className="mt-1 w-full flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-dashed border-border text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground transition-colors focus:outline-none">
                                          <Upload className="w-3 h-3" />Importer
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                   <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground w-7 shrink-0">H3</span>
                                    <button type="button" title="Gras" onClick={() => setInfoCards(prev => prev.map(c => c._id === card._id ? { ...c, subtitleBold: !card.subtitleBold } : c))}
                                      className={`w-6 h-6 rounded text-xs font-bold flex items-center justify-center focus:outline-none transition-colors shrink-0 ${card.subtitleBold === true ? 'bg-accent text-accent-foreground' : card.subtitleBold === false ? 'text-muted-foreground/50 hover:bg-muted' : 'border border-dashed border-border text-muted-foreground/60 hover:bg-muted'}`}>B</button>
                                    <button type="button" title="Majuscules" onClick={() => setInfoCards(prev => prev.map(c => c._id === card._id ? { ...c, subtitleCaps: !card.subtitleCaps } : c))}
                                      className={`px-1.5 h-6 rounded text-[10px] font-medium flex items-center justify-center focus:outline-none transition-colors shrink-0 ${card.subtitleCaps === true ? 'bg-accent text-accent-foreground' : card.subtitleCaps === false ? 'text-muted-foreground/50 hover:bg-muted' : 'border border-dashed border-border text-muted-foreground/60 hover:bg-muted'}`}>AA</button>
                                   <Input value={card.subtitle} onChange={e => updateInfoCard(card._id, 'subtitle', e.target.value)}
                                     autoCapitalize="sentences" spellCheck={true} autoCorrect="on" placeholder="Sous-titre (optionnel)" className="text-sm h-8 flex-1" />
                                 </div>
                              </div>
                            ) : (
                              <div className="space-y-1.5">
                                <div className="flex items-center gap-2">
                                  <div className="relative shrink-0">
                                    <button type="button"
                                      onClick={() => setOpenInfoSubtitleIconPicker(openInfoSubtitleIconPicker === card._id ? null : card._id)}
                                      className="w-7 h-7 flex items-center justify-center border border-border rounded-lg bg-background hover:border-accent/60 focus:outline-none text-accent">
                                      {card.subtitleIcon ? <WhyIcon name={card.subtitleIcon} className="w-3.5 h-3.5" /> : <Search className="w-3 h-3 text-muted-foreground/40" />}
                                    </button>
                                    {openInfoSubtitleIconPicker === card._id && (
                                      <div className="absolute z-20 top-full left-0 mt-1 bg-card border border-border rounded-xl p-2 shadow-lg w-[164px]">
                                        <div className="grid grid-cols-5 gap-1">
                                          {WHY_ICON_OPTIONS.map(opt => (
                                            <button key={opt.name} type="button"
                                              onClick={() => { updateInfoCard(card._id, 'subtitleIcon', opt.name); setOpenInfoSubtitleIconPicker(null); }}
                                              className={`w-7 h-7 flex items-center justify-center rounded-lg transition-colors focus:outline-none ${card.subtitleIcon === opt.name ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}>
                                              <opt.Comp className="w-4 h-4" />
                                            </button>
                                          ))}
                                        </div>
                                        <button type="button"
                                          onClick={() => { updateInfoCard(card._id, 'subtitleIcon', ''); setOpenInfoSubtitleIconPicker(null); }}
                                          className="mt-1 w-full flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-border text-[11px] text-muted-foreground hover:bg-muted transition-colors focus:outline-none">
                                          Aucune
                                        </button>
                                        <button type="button"
                                          onClick={() => { uploadingInfoSubtitleIconTarget.current = card._id; setOpenInfoSubtitleIconPicker(null); infoSubtitleIconUploadRef.current?.click(); }}
                                          className="mt-1 w-full flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-dashed border-border text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground transition-colors focus:outline-none">
                                          <Upload className="w-3 h-3" />Importer
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                  <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground w-7 shrink-0">H2</span>
                                   <SectionTitleIconPicker value={(card as any).subtitleIcon || ''} onChange={v => updateInfoCard(card._id, 'subtitleIcon', v)} />
                                   <button type="button" title="Gras" onClick={() => setInfoCards(prev => prev.map(c => c._id === card._id ? { ...c, subtitleBold: !card.subtitleBold } : c))}
                                     className={`w-6 h-6 rounded text-xs font-bold flex items-center justify-center focus:outline-none transition-colors shrink-0 ${card.subtitleBold === true ? 'bg-accent text-accent-foreground' : card.subtitleBold === false ? 'text-muted-foreground/50 hover:bg-muted' : 'border border-dashed border-border text-muted-foreground/60 hover:bg-muted'}`}>B</button>
                                   <button type="button" title="Majuscules" onClick={() => setInfoCards(prev => prev.map(c => c._id === card._id ? { ...c, subtitleCaps: !card.subtitleCaps } : c))}
                                     className={`px-1.5 h-6 rounded text-[10px] font-medium flex items-center justify-center focus:outline-none transition-colors shrink-0 ${card.subtitleCaps === true ? 'bg-accent text-accent-foreground' : card.subtitleCaps === false ? 'text-muted-foreground/50 hover:bg-muted' : 'border border-dashed border-border text-muted-foreground/60 hover:bg-muted'}`}>AA</button>
                                  <Input value={card.subtitle} onChange={e => updateInfoCard(card._id, 'subtitle', e.target.value)}
                                    autoCapitalize="sentences" spellCheck={true} autoCorrect="on" placeholder="En-tête de sous-section (optionnel)" className="text-sm h-8 flex-1" />
                                </div>
                                <div className="flex items-center gap-2">
                                  <div className="relative shrink-0">
                                    <button type="button"
                                      onClick={() => setOpenInfoIconPicker(openInfoIconPicker === card._id ? null : card._id)}
                                      className="w-7 h-7 flex items-center justify-center border border-border rounded-lg bg-background hover:border-accent/60 focus:outline-none text-accent">
                                      {card.icon ? <WhyIcon name={card.icon} className="w-3.5 h-3.5" /> : <Search className="w-3 h-3 text-muted-foreground/40" />}
                                    </button>
                                    {openInfoIconPicker === card._id && (
                                      <div className="absolute z-20 top-full left-0 mt-1 bg-card border border-border rounded-xl p-2 shadow-lg w-[164px]">
                                        <div className="grid grid-cols-5 gap-1">
                                          {WHY_ICON_OPTIONS.map(opt => (
                                            <button key={opt.name} type="button"
                                              onClick={() => { updateInfoCard(card._id, 'icon', opt.name); setOpenInfoIconPicker(null); }}
                                              className={`w-7 h-7 flex items-center justify-center rounded-lg transition-colors focus:outline-none ${card.icon === opt.name ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}>
                                              <opt.Comp className="w-4 h-4" />
                                            </button>
                                          ))}
                                        </div>
                                        <button type="button"
                                          onClick={() => { updateInfoCard(card._id, 'icon', ''); setOpenInfoIconPicker(null); }}
                                          className="mt-1 w-full flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-border text-[11px] text-muted-foreground hover:bg-muted transition-colors focus:outline-none">
                                          Aucune
                                        </button>
                                        <button type="button"
                                          onClick={() => { setUploadingInfoIconId(card._id); setOpenInfoIconPicker(null); infoIconUploadRef.current?.click(); }}
                                          className="mt-1 w-full flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-dashed border-border text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground transition-colors focus:outline-none">
                                          <Upload className="w-3 h-3" />Importer
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                  <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground w-7 shrink-0">H3</span>
                                  <button type="button" title="Gras" onClick={() => setInfoCards(prev => prev.map(c => c._id === card._id ? { ...c, titleBold: !card.titleBold } : c))}
                                    className={`w-6 h-6 rounded text-xs font-bold flex items-center justify-center focus:outline-none transition-colors shrink-0 ${card.titleBold === true ? 'bg-accent text-accent-foreground' : card.titleBold === false ? 'text-muted-foreground/50 hover:bg-muted' : 'border border-dashed border-border text-muted-foreground/60 hover:bg-muted'}`}>B</button>
                                  <button type="button" title="Majuscules" onClick={() => setInfoCards(prev => prev.map(c => c._id === card._id ? { ...c, titleCaps: !card.titleCaps } : c))}
                                    className={`px-1.5 h-6 rounded text-[10px] font-medium flex items-center justify-center focus:outline-none transition-colors shrink-0 ${card.titleCaps === true ? 'bg-accent text-accent-foreground' : card.titleCaps === false ? 'text-muted-foreground/50 hover:bg-muted' : 'border border-dashed border-border text-muted-foreground/60 hover:bg-muted'}`}>AA</button>
                                  <Input value={card.title} onChange={e => updateInfoCard(card._id, 'title', e.target.value)}
                                    autoCapitalize="sentences" spellCheck={true} autoCorrect="on" placeholder="Titre de la fiche" className="text-sm h-8 flex-1" />
                                </div>
                              </div>
                            )}
                            {card.size !== 'faq' && card.size !== 'team-member' && (() => {
                              const maxLen = card.size === 'sm' ? 80 : card.size === 'lg' ? 200 : 400; // banner/banner-md/vertical-lg/vertical-md all get 400
                              const len = card.text?.length ?? 0;
                              const nearLimit = len >= maxLen * 0.75;
                              return (
                                <div className="space-y-0.5">
                                  <Input value={card.text}
                                    onChange={e => updateInfoCard(card._id, 'text', e.target.value.slice(0, maxLen))}
                                    autoCapitalize="sentences" spellCheck={true} autoCorrect="on" placeholder="Description (optionnelle)" className="text-sm h-8"
                                    maxLength={maxLen} />
                                  {nearLimit && (
                                    <p className={`text-[10px] text-right pr-1 ${len >= maxLen ? 'text-destructive font-medium' : 'text-muted-foreground'}`}>
                                      {len}/{maxLen}
                                    </p>
                                  )}
                                </div>
                              );
                            })()}
                            {/* CTA button */}
                            {card.size !== 'faq' && card.size !== 'team-member' && (
                              <div className="flex items-start gap-1.5 pt-0.5">
                                <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground mt-2 shrink-0">CTA</span>
                                <div className="flex-1 space-y-1 min-w-0">
                                  <Input {...proseProps} value={card.cta ?? ''} onChange={e => updateInfoCard(card._id, 'cta', e.target.value)}
                                    placeholder="Texte du bouton (optionnel)" className="text-sm h-8" maxLength={50} />
                                  <div className="flex items-center gap-1 flex-wrap">
                                    <div className="inline-flex rounded-md border border-border bg-muted p-0.5 gap-0.5">
                                      {(['page', 'external'] as const).map(mode => {
                                        const curMode = infoCtaLinkModes[card._id] ?? (/^https?:\/\//.test(card.ctaUrl ?? '') ? 'external' : 'page');
                                        return (
                                          <button key={mode} type="button"
                                            onClick={() => { setInfoCtaLinkModes(prev => ({ ...prev, [card._id]: mode })); updateInfoCard(card._id, 'ctaUrl', ''); }}
                                            className={`px-2 py-0.5 text-[10px] font-medium rounded transition-colors focus:outline-none ${curMode === mode ? 'bg-card shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'}`}>
                                            {mode === 'page' ? 'Page interne' : 'Lien externe'}
                                          </button>
                                        );
                                      })}
                                    </div>
                                    {(() => {
                                      const curMode = infoCtaLinkModes[card._id] ?? (/^https?:\/\//.test(card.ctaUrl ?? '') ? 'external' : 'page');
                                      return curMode === 'page' ? (
                                        <select value={card.ctaUrl ?? ''} onChange={e => updateInfoCard(card._id, 'ctaUrl', e.target.value)}
                                          className="flex-1 min-w-0 text-[11px] rounded border border-border bg-background px-2 py-1 focus:outline-none focus:ring-1 focus:ring-ring h-7">
                                          <option value="">— Choisir une page —</option>
                                          <option value={`/dealers/${dealerId}`}>Vitrine principale</option>
                                          <option value={`/dealers/${dealerId}?tab=annonces`}>Annonces</option>
                                          <option value={`/dealers/${dealerId}?tab=apropos`}>À propos</option>
                                          <option value={`/dealers/${dealerId}?tab=contact`}>Contact</option>
                                          <option value={`/dealers/${dealerId}?tab=avis`}>Avis</option>
                                        </select>
                                      ) : (
                                        <Input {...plainProps} value={card.ctaUrl ?? ''} onChange={e => updateInfoCard(card._id, 'ctaUrl', e.target.value)}
                                          placeholder="https://... ou /listings?..." className="flex-1 text-xs h-7 min-w-0" />
                                      );
                                    })()}
                                  </div>
                                  <div className="flex items-center gap-2 pt-0.5 border-t border-border/50 mt-0.5">
                                    <span className="text-[10px] font-semibold text-accent uppercase tracking-wide shrink-0">Bouton</span>
                                    <span className="text-[10px] text-muted-foreground">Align.</span>
                                    {([['left','←'],['center','↔'],['right','→']] as const).map(([a, lbl]) => (
                                      <button key={a} type="button" onClick={() => updateInfoCard(card._id, 'ctaAlign', a)}
                                        className={`w-5 h-5 rounded text-[10px] font-medium border transition-colors focus:outline-none ${(card.ctaAlign || 'left') === a ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:bg-muted'}`}>
                                        {lbl}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              </div>
                            )}
                            {/* Card display + font size controls */}
                            <div className="flex flex-wrap gap-x-4 gap-y-1.5 items-center">
                              {/* Compacte / Grande / Bannière */}
                              <div className="flex gap-1">
                                {([['sm','Compacte'],['lg','Grande'],['banner-md','Bannière M'],['banner','Bannière'],['vertical-lg','Verticale G'],['vertical-md','Verticale M'],['cta-strip','Bandeau CTA'],['testimonial','Témoignage'],['team-member','Équipe'],['faq','Q&A']] as const).map(([s, label]) => (
                                  <button key={s} type="button"
                                    onClick={() => updateInfoCard(card._id, 'size', s)}
                                    className={`px-2 py-0.5 rounded text-[11px] font-medium border transition-colors focus:outline-none ${card.size === s ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:bg-muted'}`}>
                                    {label}
                                  </button>
                                ))}
                                <span className="w-px h-3 bg-border self-center mx-0.5 shrink-0" />
                                <button type="button" title="Ombre portée sous la carte" onClick={async () => {
                                  const newCards = infoCards.map(c => c._id === card._id ? { ...c, shadow: !card.shadow } : c);
                                  setInfoCards(newCards);
                                  try {
                                    const clean = newCards.map(({ _id, ...rest }) => rest);
                                    const newOpts = JSON.stringify({ ...getLatestDispOpts(), infoCards: clean, infoCardsTitle: infoCardsTitle.trim() });
                                    const _uq39 = (old: any) => old ? { ...old, displayOptions: newOpts } : old; qc.setQueryData(['/api/dealers/my'], _uq39); qc.setQueryData([`/api/dealers/${dealerId}`], _uq39);
                                    await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: newOpts }) }));
                                    const _upd = (old: any) => old ? { ...old, displayOptions: newOpts } : old;
                                    qc.setQueryData(['/api/dealers/my'], _upd);
                                    qc.setQueryData([`/api/dealers/${dealerId}`], _upd);
                                  } catch {}
                                }}
                                  className={`px-2 py-0.5 rounded text-[11px] font-medium border transition-colors focus:outline-none ${card.shadow ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:bg-muted'}`}>
                                  Ombre
                                </button>
                              </div>
                              {/* Title size */}
                              <div className="flex items-center gap-1">
                                <span className="text-[10px] text-muted-foreground">Titre</span>
                                {INFO_TITLE_SIZES.map(opt => (
                                  <button key={opt.value} type="button"
                                    onClick={() => updateInfoCard(card._id, 'titleSize', opt.value)}
                                    className={`${opt.value === '' ? 'px-1.5' : 'w-6'} h-5 rounded text-[10px] font-medium border transition-colors focus:outline-none ${card.titleSize === opt.value ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:bg-muted'}`}>
                                    {opt.label}
                                  </button>
                                ))}
                               <span className="w-px h-3 bg-border mx-0.5 shrink-0" />
                               <select value={card.titleFont || ''} onChange={e => updateInfoCard(card._id, 'titleFont', e.target.value)}
                                 className="h-5 px-1 rounded border border-border bg-background text-[10px] text-foreground focus:outline-none">
                                 <option value="">Défaut</option>
                                 <option value="serif">Serif</option>
                                 <option value="monospace">Mono</option>
                                 <option value="cursive">Déco</option>
                               </select>
                              </div>
                              {/* Text size */}
                              <div className="flex items-center gap-1">
                                <span className="text-[10px] text-muted-foreground">Texte</span>
                                {INFO_TEXT_SIZES.map(opt => (
                                  <button key={opt.value} type="button"
                                    onClick={() => updateInfoCard(card._id, 'textSize', opt.value)}
                                    className={`${opt.value === '' ? 'px-1.5' : 'w-6'} h-5 rounded text-[10px] font-medium border transition-colors focus:outline-none ${card.textSize === opt.value ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:bg-muted'}`}>
                                    {opt.label}
                                  </button>
                                ))}
                               <span className="w-px h-3 bg-border mx-0.5 shrink-0" />
                               <select value={card.textFont || ''} onChange={e => updateInfoCard(card._id, 'textFont', e.target.value)}
                                 className="h-5 px-1 rounded border border-border bg-background text-[10px] text-foreground focus:outline-none">
                                 <option value="">Défaut</option>
                                 <option value="serif">Serif</option>
                                 <option value="monospace">Mono</option>
                                 <option value="cursive">Déco</option>
                               </select>
                              </div>
                            </div>
                          </div>
                          <button type="button" onClick={() => removeInfoCard(card._id)}
                            className="flex-shrink-0 w-8 h-8 flex items-center justify-center rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors focus:outline-none">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                        </div>
                      ); })}
                        </div>
                      </div>
                    </div>
                    {infoCards.length > 0 && (
                      <button onClick={saveInfoCards} disabled={savingInfoCards}
                        className="flex items-center gap-1.5 px-4 py-2 bg-accent text-accent-foreground rounded-lg text-sm font-medium hover:bg-accent/90 disabled:opacity-50 focus:outline-none">
                        {savingInfoCards ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                        Enregistrer les fiches
                      </button>
                    )}
                    <input ref={infoIconUploadRef} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="hidden" onChange={handleInfoIconUpload} />
                    <input ref={bannerImageUploadRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handleBannerImageUpload} />
                    <input ref={infoSubtitleIconUploadRef} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="hidden" onChange={handleInfoSubtitleIconUpload} />
                  </div>
                  <PageBottomSectionsEditor dealerId={dealerId} pageKey="apropos" displayOptions={dealer?.displayOptions} />
                </div>
              )}

              {/* Contact inline editor */}
              {p.tab === 'contact' && editingSystem === 'contact' && (
                <div className="mt-2 bg-muted/40 border border-accent/20 rounded-2xl p-4 space-y-4">
                  {/* H2 — page title */}
                  <p className="text-sm font-semibold">Titre de la page</p>
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <div className="relative shrink-0">
                        <button type="button"
                          onClick={() => setOpenContactTitleIconPicker(v => !v)}
                          className="w-7 h-7 flex items-center justify-center border border-border rounded-lg bg-background hover:border-accent/60 focus:outline-none text-accent">
                          {contactTitleIcon ? <WhyIcon name={contactTitleIcon} className="w-3.5 h-3.5" /> : <Search className="w-3 h-3 text-muted-foreground/40" />}
                        </button>
                        {openContactTitleIconPicker && (
                          <div className="absolute z-20 top-full left-0 mt-1 bg-card border border-border rounded-xl p-2 shadow-lg w-[164px]">
                            <div className="grid grid-cols-5 gap-1">
                              {WHY_ICON_OPTIONS.map(opt => (
                                <button key={opt.name} type="button"
                                  onClick={() => { setContactTitleIcon(opt.name); setOpenContactTitleIconPicker(false); }}
                                  className={`w-7 h-7 flex items-center justify-center rounded-lg transition-colors focus:outline-none ${contactTitleIcon === opt.name ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}>
                                  <opt.Comp className="w-4 h-4" />
                                </button>
                              ))}
                            </div>
                            <button type="button"
                              onClick={() => { setContactTitleIcon(''); setOpenContactTitleIconPicker(false); }}
                              className="mt-1 w-full flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-border text-[11px] text-muted-foreground hover:bg-muted transition-colors focus:outline-none">
                              Aucune
                            </button>
                            <button type="button"
                              onClick={() => { setOpenContactTitleIconPicker(false); contactTitleIconUploadRef.current?.click(); }}
                              className="mt-1 w-full flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-dashed border-border text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground transition-colors focus:outline-none">
                              <Upload className="w-3 h-3" />Importer
                            </button>
                          </div>
                        )}
                      </div>
                      <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground w-7 shrink-0">H2</span>
                      <button type="button" title="Gras" onClick={() => setContactTitleBold(v => !v)}
                        className={`w-6 h-6 rounded text-xs font-bold flex items-center justify-center focus:outline-none transition-colors shrink-0 ${contactTitleBold ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted'}`}>B</button>
                      <button type="button" title="Majuscules" onClick={() => setContactTitleCaps(v => !v)}
                        className={`px-1.5 h-6 rounded text-[10px] font-medium flex items-center justify-center focus:outline-none transition-colors shrink-0 ${contactTitleCaps ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted'}`}>AA</button>
                      <input type="text" value={contactPageTitle} onChange={e => setContactPageTitle(e.target.value)}
                        autoCapitalize="sentences" spellCheck={true} autoCorrect="on"
                        placeholder="Titre de la page (ex : Nous contacter)"
                        className="flex-1 rounded-lg border border-border bg-background px-3 py-1.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-accent/40" />
                    </div>
                    <div className="flex items-center gap-2 flex-wrap pl-9">
                      <span className="text-xs text-muted-foreground w-10 shrink-0">Taille</span>
                      {DESCRIPTION_SIZES.map(opt => (
                        <button key={opt.value} type="button" onClick={() => setContactTitleSize(opt.value)}
                          className={`${opt.value === '' ? 'px-2' : 'w-7'} h-6 rounded text-[10px] font-medium border transition-colors focus:outline-none ${contactTitleSize === opt.value ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:bg-muted'}`}>
                          {opt.label}
                        </button>
                      ))}
                      <span className="w-px h-4 bg-border mx-0.5 shrink-0" />
                      <select value={contactTitleFont} onChange={e => setContactTitleFont(e.target.value)}
                        className="h-6 px-1 rounded border border-border bg-background text-[10px] text-foreground focus:outline-none focus:ring-1 focus:ring-ring">
                        <option value="">Défaut</option>
                        <option value="serif">Serif</option>
                        <option value="monospace">Mono</option>
                        <option value="cursive">Déco</option>
                      </select>
                    </div>
                  </div>
                  <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" ref={contactTitleIconUploadRef} className="hidden" onChange={handleContactTitleIconUpload} />
                  {/* ── Section : Prendre un rendez-vous ── */}
                  <p className="text-sm font-semibold border-t border-border/60 pt-4">Prendre un rendez-vous</p>
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <div className="relative shrink-0">
                        <button type="button"
                          onClick={() => setOpenContactBookingIconPicker(v => !v)}
                          className="w-7 h-7 flex items-center justify-center border border-border rounded-lg bg-background hover:border-accent/60 focus:outline-none text-accent">
                          {contactBookingTitleIcon ? <WhyIcon name={contactBookingTitleIcon} className="w-3.5 h-3.5" /> : <Search className="w-3 h-3 text-muted-foreground/40" />}
                        </button>
                        {openContactBookingIconPicker && (
                          <div className="absolute z-20 top-full left-0 mt-1 bg-card border border-border rounded-xl p-2 shadow-lg w-[164px]">
                            <div className="grid grid-cols-5 gap-1">
                              {WHY_ICON_OPTIONS.map(opt => (
                                <button key={opt.name} type="button"
                                  onClick={() => { setContactBookingTitleIcon(opt.name); setOpenContactBookingIconPicker(false); }}
                                  className={`w-7 h-7 flex items-center justify-center rounded-lg transition-colors focus:outline-none ${contactBookingTitleIcon === opt.name ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}>
                                  <opt.Comp className="w-4 h-4" />
                                </button>
                              ))}
                            </div>
                            <button type="button"
                              onClick={() => { setContactBookingTitleIcon(''); setOpenContactBookingIconPicker(false); }}
                              className="mt-1 w-full flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-border text-[11px] text-muted-foreground hover:bg-muted transition-colors focus:outline-none">
                              Aucune
                            </button>
                            <button type="button"
                              onClick={() => { setOpenContactBookingIconPicker(false); contactBookingIconUploadRef.current?.click(); }}
                              className="mt-1 w-full flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-dashed border-border text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground transition-colors focus:outline-none">
                              <Upload className="w-3 h-3" />Importer
                            </button>
                          </div>
                        )}
                      </div>
                      <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground w-7 shrink-0">H2</span>
                      <button type="button" title="Gras" onClick={() => setContactBookingTitleBold(v => !v)}
                        className={`w-6 h-6 rounded text-xs font-bold flex items-center justify-center focus:outline-none transition-colors shrink-0 ${contactBookingTitleBold ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted'}`}>B</button>
                      <button type="button" title="Majuscules" onClick={() => setContactBookingTitleCaps(v => !v)}
                        className={`px-1.5 h-6 rounded text-[10px] font-medium flex items-center justify-center focus:outline-none transition-colors shrink-0 ${contactBookingTitleCaps ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted'}`}>AA</button>
                      <input type="text" value={contactBookingTitle} onChange={e => setContactBookingTitle(e.target.value)}
                        autoCapitalize="sentences" spellCheck={true} autoCorrect="on"
                        placeholder="Titre formulaire (ex : Prendre un rendez-vous)"
                        className="flex-1 rounded-lg border border-border bg-background px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-accent/40" />
                    </div>
                    <div className="flex items-center gap-2 flex-wrap pl-9">
                      <span className="text-xs text-muted-foreground w-10 shrink-0">Taille</span>
                      {DESCRIPTION_SIZES.map(opt => (
                        <button key={opt.value} type="button" onClick={() => setContactBookingTitleSize(opt.value)}
                          className={`${opt.value === '' ? 'px-2' : 'w-7'} h-6 rounded text-[10px] font-medium border transition-colors focus:outline-none ${contactBookingTitleSize === opt.value ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:bg-muted'}`}>
                          {opt.label}
                        </button>
                      ))}
                      <span className="w-px h-4 bg-border mx-0.5 shrink-0" />
                      <select value={contactBookingTitleFont} onChange={e => setContactBookingTitleFont(e.target.value)}
                        className="h-6 px-1 rounded border border-border bg-background text-[10px] text-foreground focus:outline-none focus:ring-1 focus:ring-ring">
                        <option value="">Défaut</option>
                        <option value="serif">Serif</option>
                        <option value="monospace">Mono</option>
                        <option value="cursive">Déco</option>
                      </select>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="relative shrink-0">
                        <button type="button"
                          onClick={() => setOpenContactBookingSubIconPicker(v => !v)}
                          className="w-7 h-7 flex items-center justify-center border border-border rounded-lg bg-background hover:border-accent/60 focus:outline-none text-accent">
                          {contactBookingSubtitleIcon ? <WhyIcon name={contactBookingSubtitleIcon} className="w-3.5 h-3.5" /> : <Search className="w-3 h-3 text-muted-foreground/40" />}
                        </button>
                        {openContactBookingSubIconPicker && (
                          <div className="absolute z-20 top-full left-0 mt-1 bg-card border border-border rounded-xl p-2 shadow-lg w-[164px]">
                            <div className="grid grid-cols-5 gap-1">
                              {WHY_ICON_OPTIONS.map(opt => (
                                <button key={opt.name} type="button"
                                  onClick={() => { setContactBookingSubtitleIcon(opt.name); setOpenContactBookingSubIconPicker(false); }}
                                  className={`w-7 h-7 flex items-center justify-center rounded-lg transition-colors focus:outline-none ${contactBookingSubtitleIcon === opt.name ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}>
                                  <opt.Comp className="w-4 h-4" />
                                </button>
                              ))}
                            </div>
                            <button type="button"
                              onClick={() => { setContactBookingSubtitleIcon(''); setOpenContactBookingSubIconPicker(false); }}
                              className="mt-1 w-full flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-border text-[11px] text-muted-foreground hover:bg-muted transition-colors focus:outline-none">
                              Aucune
                            </button>
                            <button type="button"
                              onClick={() => { setOpenContactBookingSubIconPicker(false); contactBookingSubIconUploadRef.current?.click(); }}
                              className="mt-1 w-full flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-dashed border-border text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground transition-colors focus:outline-none">
                              <Upload className="w-3 h-3" />Importer
                            </button>
                          </div>
                        )}
                      </div>
                      <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground w-7 shrink-0">H3</span>
                      <button type="button" title="Gras" onClick={() => setContactBookingSubtitleBold(v => !v)}
                        className={`w-6 h-6 rounded text-xs font-bold flex items-center justify-center focus:outline-none transition-colors shrink-0 ${contactBookingSubtitleBold ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted'}`}>B</button>
                      <button type="button" title="Majuscules" onClick={() => setContactBookingSubtitleCaps(v => !v)}
                        className={`px-1.5 h-6 rounded text-[10px] font-medium flex items-center justify-center focus:outline-none transition-colors shrink-0 ${contactBookingSubtitleCaps ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted'}`}>AA</button>
                      <input type="text" value={contactBookingSubtitle} onChange={e => setContactBookingSubtitle(e.target.value)}
                        autoCapitalize="sentences" spellCheck={true} autoCorrect="on"
                        placeholder="Sous-titre (optionnel)"
                        className="flex-1 rounded-lg border border-border bg-background px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-accent/40" />
                    </div>
                    <div className="flex items-center gap-2 flex-wrap pl-9">
                      <span className="text-xs text-muted-foreground w-10 shrink-0">Taille</span>
                      {DESCRIPTION_SIZES.map(opt => (
                        <button key={opt.value} type="button" onClick={() => setContactBookingSubtitleSize(opt.value)}
                          className={`${opt.value === '' ? 'px-2' : 'w-7'} h-6 rounded text-[10px] font-medium border transition-colors focus:outline-none ${contactBookingSubtitleSize === opt.value ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:bg-muted'}`}>
                          {opt.label}
                        </button>
                      ))}
                      <span className="w-px h-4 bg-border mx-0.5 shrink-0" />
                      <select value={contactBookingSubtitleFont} onChange={e => setContactBookingSubtitleFont(e.target.value)}
                        className="h-6 px-1 rounded border border-border bg-background text-[10px] text-foreground focus:outline-none focus:ring-1 focus:ring-ring">
                        <option value="">Défaut</option>
                        <option value="serif">Serif</option>
                        <option value="monospace">Mono</option>
                        <option value="cursive">Déco</option>
                      </select>
                    </div>
                  </div>
                  <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" ref={contactBookingIconUploadRef} className="hidden" onChange={handleContactBookingIconUpload} />
                  <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" ref={contactBookingSubIconUploadRef} className="hidden" onChange={handleContactBookingSubIconUpload} />
                  {/* ── Section : Nos autres points de vente ── */}
                  <p className="text-sm font-semibold border-t border-border/60 pt-4">Nos autres points de vente</p>
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <div className="relative shrink-0">
                        <button type="button"
                          onClick={() => setOpenContactBranchesIconPicker(v => !v)}
                          className="w-7 h-7 flex items-center justify-center border border-border rounded-lg bg-background hover:border-accent/60 focus:outline-none text-accent">
                          {contactBranchesTitleIcon ? <WhyIcon name={contactBranchesTitleIcon} className="w-3.5 h-3.5" /> : <Search className="w-3 h-3 text-muted-foreground/40" />}
                        </button>
                        {openContactBranchesIconPicker && (
                          <div className="absolute z-20 top-full left-0 mt-1 bg-card border border-border rounded-xl p-2 shadow-lg w-[164px]">
                            <div className="grid grid-cols-5 gap-1">
                              {WHY_ICON_OPTIONS.map(opt => (
                                <button key={opt.name} type="button"
                                  onClick={() => { setContactBranchesTitleIcon(opt.name); setOpenContactBranchesIconPicker(false); }}
                                  className={`w-7 h-7 flex items-center justify-center rounded-lg transition-colors focus:outline-none ${contactBranchesTitleIcon === opt.name ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}>
                                  <opt.Comp className="w-4 h-4" />
                                </button>
                              ))}
                            </div>
                            <button type="button"
                              onClick={() => { setContactBranchesTitleIcon(''); setOpenContactBranchesIconPicker(false); }}
                              className="mt-1 w-full flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-border text-[11px] text-muted-foreground hover:bg-muted transition-colors focus:outline-none">
                              Aucune
                            </button>
                            <button type="button"
                              onClick={() => { setOpenContactBranchesIconPicker(false); contactBranchesIconUploadRef.current?.click(); }}
                              className="mt-1 w-full flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-dashed border-border text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground transition-colors focus:outline-none">
                              <Upload className="w-3 h-3" />Importer
                            </button>
                          </div>
                        )}
                      </div>
                      <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground w-7 shrink-0">H2</span>
                      <button type="button" title="Gras" onClick={() => setContactBranchesTitleBold(v => !v)}
                        className={`w-6 h-6 rounded text-xs font-bold flex items-center justify-center focus:outline-none transition-colors shrink-0 ${contactBranchesTitleBold ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted'}`}>B</button>
                      <button type="button" title="Majuscules" onClick={() => setContactBranchesTitleCaps(v => !v)}
                        className={`px-1.5 h-6 rounded text-[10px] font-medium flex items-center justify-center focus:outline-none transition-colors shrink-0 ${contactBranchesTitleCaps ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted'}`}>AA</button>
                      <input type="text" value={contactBranchesTitle} onChange={e => setContactBranchesTitle(e.target.value)}
                        autoCapitalize="sentences" spellCheck={true} autoCorrect="on"
                        placeholder="Titre section (ex : Nos autres points de vente)"
                        className="flex-1 rounded-lg border border-border bg-background px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-accent/40" />
                    </div>
                    <div className="flex items-center gap-2 flex-wrap pl-9">
                      <span className="text-xs text-muted-foreground w-10 shrink-0">Taille</span>
                      {DESCRIPTION_SIZES.map(opt => (
                        <button key={opt.value} type="button" onClick={() => setContactBranchesTitleSize(opt.value)}
                          className={`${opt.value === '' ? 'px-2' : 'w-7'} h-6 rounded text-[10px] font-medium border transition-colors focus:outline-none ${contactBranchesTitleSize === opt.value ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:bg-muted'}`}>
                          {opt.label}
                        </button>
                      ))}
                      <span className="w-px h-4 bg-border mx-0.5 shrink-0" />
                      <select value={contactBranchesTitleFont} onChange={e => setContactBranchesTitleFont(e.target.value)}
                        className="h-6 px-1 rounded border border-border bg-background text-[10px] text-foreground focus:outline-none focus:ring-1 focus:ring-ring">
                        <option value="">Défaut</option>
                        <option value="serif">Serif</option>
                        <option value="monospace">Mono</option>
                        <option value="cursive">Déco</option>
                      </select>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="relative shrink-0">
                        <button type="button"
                          onClick={() => setOpenContactBranchesSubIconPicker(v => !v)}
                          className="w-7 h-7 flex items-center justify-center border border-border rounded-lg bg-background hover:border-accent/60 focus:outline-none text-accent">
                          {contactBranchesSubtitleIcon ? <WhyIcon name={contactBranchesSubtitleIcon} className="w-3.5 h-3.5" /> : <Search className="w-3 h-3 text-muted-foreground/40" />}
                        </button>
                        {openContactBranchesSubIconPicker && (
                          <div className="absolute z-20 top-full left-0 mt-1 bg-card border border-border rounded-xl p-2 shadow-lg w-[164px]">
                            <div className="grid grid-cols-5 gap-1">
                              {WHY_ICON_OPTIONS.map(opt => (
                                <button key={opt.name} type="button"
                                  onClick={() => { setContactBranchesSubtitleIcon(opt.name); setOpenContactBranchesSubIconPicker(false); }}
                                  className={`w-7 h-7 flex items-center justify-center rounded-lg transition-colors focus:outline-none ${contactBranchesSubtitleIcon === opt.name ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}>
                                  <opt.Comp className="w-4 h-4" />
                                </button>
                              ))}
                            </div>
                            <button type="button"
                              onClick={() => { setContactBranchesSubtitleIcon(''); setOpenContactBranchesSubIconPicker(false); }}
                              className="mt-1 w-full flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-border text-[11px] text-muted-foreground hover:bg-muted transition-colors focus:outline-none">
                              Aucune
                            </button>
                            <button type="button"
                              onClick={() => { setOpenContactBranchesSubIconPicker(false); contactBranchesSubIconUploadRef.current?.click(); }}
                              className="mt-1 w-full flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-dashed border-border text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground transition-colors focus:outline-none">
                              <Upload className="w-3 h-3" />Importer
                            </button>
                          </div>
                        )}
                      </div>
                      <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground w-7 shrink-0">H3</span>
                      <button type="button" title="Gras" onClick={() => setContactBranchesSubtitleBold(v => !v)}
                        className={`w-6 h-6 rounded text-xs font-bold flex items-center justify-center focus:outline-none transition-colors shrink-0 ${contactBranchesSubtitleBold ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted'}`}>B</button>
                      <button type="button" title="Majuscules" onClick={() => setContactBranchesSubtitleCaps(v => !v)}
                        className={`px-1.5 h-6 rounded text-[10px] font-medium flex items-center justify-center focus:outline-none transition-colors shrink-0 ${contactBranchesSubtitleCaps ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted'}`}>AA</button>
                      <input type="text" value={contactBranchesSubtitle} onChange={e => setContactBranchesSubtitle(e.target.value)}
                        autoCapitalize="sentences" spellCheck={true} autoCorrect="on"
                        placeholder="Sous-titre (optionnel)"
                        className="flex-1 rounded-lg border border-border bg-background px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-accent/40" />
                    </div>
                    <div className="flex items-center gap-2 flex-wrap pl-9">
                      <span className="text-xs text-muted-foreground w-10 shrink-0">Taille</span>
                      {DESCRIPTION_SIZES.map(opt => (
                        <button key={opt.value} type="button" onClick={() => setContactBranchesSubtitleSize(opt.value)}
                          className={`${opt.value === '' ? 'px-2' : 'w-7'} h-6 rounded text-[10px] font-medium border transition-colors focus:outline-none ${contactBranchesSubtitleSize === opt.value ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:bg-muted'}`}>
                          {opt.label}
                        </button>
                      ))}
                      <span className="w-px h-4 bg-border mx-0.5 shrink-0" />
                      <select value={contactBranchesSubtitleFont} onChange={e => setContactBranchesSubtitleFont(e.target.value)}
                        className="h-6 px-1 rounded border border-border bg-background text-[10px] text-foreground focus:outline-none focus:ring-1 focus:ring-ring">
                        <option value="">Défaut</option>
                        <option value="serif">Serif</option>
                        <option value="monospace">Mono</option>
                        <option value="cursive">Déco</option>
                      </select>
                    </div>
                  </div>
                  <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" ref={contactBranchesIconUploadRef} className="hidden" onChange={handleContactBranchesIconUpload} />
                  <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" ref={contactBranchesSubIconUploadRef} className="hidden" onChange={handleContactBranchesSubIconUpload} />
                  <div className="flex items-center gap-2 pb-3 border-b border-border/40">
                    <button type="button" disabled={savingContactTypo} onClick={saveContactTypography}
                      className="flex items-center gap-1.5 px-4 py-2 bg-accent text-accent-foreground rounded-lg text-sm font-medium hover:bg-accent/90 disabled:opacity-50 focus:outline-none">
                      {savingContactTypo ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                      Enregistrer
                    </button>
                  </div>
                  <p className="text-sm font-semibold border-t border-border/60 pt-4">Coordonnées de contact</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs text-muted-foreground mb-1 block">Ville</label>
                      <input {...nameProps} type="text" className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-accent/40" value={contactCity} onChange={e => setContactCity(e.target.value)} placeholder="Ex : Abidjan" />
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground mb-1 block">Adresse</label>
                      <input {...nameProps} type="text" className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-accent/40" value={contactAddress} onChange={e => setContactAddress(e.target.value)} placeholder="Ex : Rue des Jardins, Zone 4" />
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground mb-1 block">Téléphone</label>
                      <input {...plainProps} type="tel" className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-accent/40" value={contactPhone} onChange={e => setContactPhone(e.target.value)} placeholder="+225 07 00 00 00 00" />
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground mb-1 block">Email</label>
                      <input {...plainProps} type="email" className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-accent/40" value={contactEmail} onChange={e => setContactEmail(e.target.value)} placeholder="Ex : contact@maconcession.ci" />
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <button type="button" title="Ombre portée sur la carte de contact" onClick={() => setContactCardShadow(!contactCardShadow)}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors focus:outline-none ${contactCardShadow ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:bg-muted'}`}>
                      Ombre sur la carte
                    </button>
                    <button
                      onClick={saveContact}
                      disabled={savingContact}
                      className="flex items-center gap-1.5 px-4 py-2 bg-accent text-accent-foreground rounded-lg text-sm font-medium hover:bg-accent/90 disabled:opacity-50 focus:outline-none"
                    >
                      {savingContact ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                      Enregistrer
                    </button>
                  <PageBottomSectionsEditor dealerId={dealerId} pageKey="contact" displayOptions={dealer?.displayOptions} />
                  </div>
                </div>
              )}


              {/* Avis inline editor */}
              {p.tab === 'avis' && editingSystem === 'avis' && (
                <div className="mt-2 bg-muted/40 border border-accent/20 rounded-2xl p-4 space-y-4">
                  {/* H2 — page title */}
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <div className="relative shrink-0">
                        <button type="button"
                          onClick={() => setOpenReviewsTitleIconPicker(v => !v)}
                          className="w-7 h-7 flex items-center justify-center border border-border rounded-lg bg-background hover:border-accent/60 focus:outline-none text-accent">
                          {reviewsTitleIcon ? <WhyIcon name={reviewsTitleIcon} className="w-3.5 h-3.5" /> : <Search className="w-3 h-3 text-muted-foreground/40" />}
                        </button>
                        {openReviewsTitleIconPicker && (
                          <div className="absolute z-20 top-full left-0 mt-1 bg-card border border-border rounded-xl p-2 shadow-lg w-[164px]">
                            <div className="grid grid-cols-5 gap-1">
                              {WHY_ICON_OPTIONS.map(opt => (
                                <button key={opt.name} type="button"
                                  onClick={() => { setReviewsTitleIcon(opt.name); setOpenReviewsTitleIconPicker(false); }}
                                  className={`w-7 h-7 flex items-center justify-center rounded-lg transition-colors focus:outline-none ${reviewsTitleIcon === opt.name ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}>
                                  <opt.Comp className="w-4 h-4" />
                                </button>
                              ))}
                            </div>
                            <button type="button"
                              onClick={() => { setReviewsTitleIcon(''); setOpenReviewsTitleIconPicker(false); }}
                              className="mt-1 w-full flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-border text-[11px] text-muted-foreground hover:bg-muted transition-colors focus:outline-none">
                              Aucune
                            </button>
                            <button type="button"
                              onClick={() => { setOpenReviewsTitleIconPicker(false); reviewsTitleIconUploadRef.current?.click(); }}
                              className="mt-1 w-full flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-dashed border-border text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground transition-colors focus:outline-none">
                              <Upload className="w-3 h-3" />Importer
                            </button>
                          </div>
                        )}
                      </div>
                      <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground w-7 shrink-0">H2</span>
                      <button type="button" title="Gras" onClick={() => setReviewsTitleBold(v => !v)}
                        className={`w-6 h-6 rounded text-xs font-bold flex items-center justify-center focus:outline-none transition-colors shrink-0 ${reviewsTitleBold ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted'}`}>B</button>
                      <button type="button" title="Majuscules" onClick={() => setReviewsTitleCaps(v => !v)}
                        className={`px-1.5 h-6 rounded text-[10px] font-medium flex items-center justify-center focus:outline-none transition-colors shrink-0 ${reviewsTitleCaps ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted'}`}>AA</button>
                      <input type="text" value={reviewsPageTitle} onChange={e => setReviewsPageTitle(e.target.value)}
                        autoCapitalize="sentences" spellCheck={true} autoCorrect="on"
                        placeholder="Titre de la page (ex : Avis clients)"
                        className="flex-1 rounded-lg border border-border bg-background px-3 py-1.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-accent/40" />
                    </div>
                    <div className="flex items-center gap-2 flex-wrap pl-9">
                      <span className="text-xs text-muted-foreground w-10 shrink-0">Taille</span>
                      {DESCRIPTION_SIZES.map(opt => (
                        <button key={opt.value} type="button" onClick={() => setReviewsTitleSize(opt.value)}
                          className={`${opt.value === '' ? 'px-2' : 'w-7'} h-6 rounded text-[10px] font-medium border transition-colors focus:outline-none ${reviewsTitleSize === opt.value ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:bg-muted'}`}>
                          {opt.label}
                        </button>
                      ))}
                      <span className="w-px h-4 bg-border mx-0.5 shrink-0" />
                      <select value={reviewsTitleFont} onChange={e => setReviewsTitleFont(e.target.value)}
                        className="h-6 px-1 rounded border border-border bg-background text-[10px] text-foreground focus:outline-none focus:ring-1 focus:ring-ring">
                        <option value="">Défaut</option>
                        <option value="serif">Serif</option>
                        <option value="monospace">Mono</option>
                        <option value="cursive">Déco</option>
                      </select>
                    </div>
                  </div>
                  <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" ref={reviewsTitleIconUploadRef} className="hidden" onChange={handleReviewsTitleIconUpload} />
                  {/* H3 — form section title */}
                  <div className="flex items-center gap-2">
                    <div className="relative shrink-0">
                      <button type="button"
                        onClick={() => setOpenReviewsFormTitleIconPicker(v => !v)}
                        className="w-7 h-7 flex items-center justify-center border border-border rounded-lg bg-background hover:border-accent/60 focus:outline-none text-accent">
                        {reviewsFormTitleIcon ? <WhyIcon name={reviewsFormTitleIcon} className="w-3.5 h-3.5" /> : <Search className="w-3 h-3 text-muted-foreground/40" />}
                      </button>
                      {openReviewsFormTitleIconPicker && (
                        <div className="absolute z-20 top-full left-0 mt-1 bg-card border border-border rounded-xl p-2 shadow-lg w-[164px]">
                          <div className="grid grid-cols-5 gap-1">
                            {WHY_ICON_OPTIONS.map(opt => (
                              <button key={opt.name} type="button"
                                onClick={() => { setReviewsFormTitleIcon(opt.name); setOpenReviewsFormTitleIconPicker(false); }}
                                className={`w-7 h-7 flex items-center justify-center rounded-lg transition-colors focus:outline-none ${reviewsFormTitleIcon === opt.name ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}>
                                <opt.Comp className="w-4 h-4" />
                              </button>
                            ))}
                          </div>
                          <button type="button"
                            onClick={() => { setReviewsFormTitleIcon(''); setOpenReviewsFormTitleIconPicker(false); }}
                            className="mt-1 w-full flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-border text-[11px] text-muted-foreground hover:bg-muted transition-colors focus:outline-none">
                            Aucune
                          </button>
                          <button type="button"
                            onClick={() => { setOpenReviewsFormTitleIconPicker(false); reviewsFormTitleIconUploadRef.current?.click(); }}
                            className="mt-1 w-full flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-dashed border-border text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground transition-colors focus:outline-none">
                            <Upload className="w-3 h-3" />Importer
                          </button>
                        </div>
                      )}
                    </div>
                    <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground w-7 shrink-0">H3</span>
                    <button type="button" title="Gras" onClick={() => setReviewsFormTitleBold(v => !v)}
                      className={`w-6 h-6 rounded text-xs font-bold flex items-center justify-center focus:outline-none transition-colors shrink-0 ${reviewsFormTitleBold ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted'}`}>B</button>
                    <button type="button" title="Majuscules" onClick={() => setReviewsFormTitleCaps(v => !v)}
                      className={`px-1.5 h-6 rounded text-[10px] font-medium flex items-center justify-center focus:outline-none transition-colors shrink-0 ${reviewsFormTitleCaps ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted'}`}>AA</button>
                    <input type="text" value={reviewsFormTitle} onChange={e => setReviewsFormTitle(e.target.value)}
                      autoCapitalize="sentences" spellCheck={true} autoCorrect="on"
                      placeholder="Titre formulaire (ex : Laisser un avis)"
                      className="flex-1 rounded-lg border border-border bg-background px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-accent/40" />
                  </div>
                  <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" ref={reviewsFormTitleIconUploadRef} className="hidden" onChange={handleReviewsFormTitleIconUpload} />
                  <div className="flex items-center gap-2 pt-1 border-t border-border/40">
                    <button type="button" disabled={savingAvis} onClick={saveAvisTypography}
                      className="flex items-center gap-1.5 px-4 py-2 bg-accent text-accent-foreground rounded-lg text-sm font-medium hover:bg-accent/90 disabled:opacity-50 focus:outline-none">
                      {savingAvis ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                      Enregistrer
                    </button>
                  </div>
                  <PageBottomSectionsEditor dealerId={dealerId} pageKey="avis" displayOptions={dealer?.displayOptions} />
                </div>
              )}

              {/* ── Blog inline editor ── */}
              {p.tab === 'blog' && editingSystem === 'blog' && (
                <div className="mt-2 bg-muted/40 border border-accent/20 rounded-2xl p-4 space-y-3">
                  {/* Page title & subtitle */}
                  <div className="space-y-3 pb-3 border-b border-border/40">
                    {/* H2 — title */}
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground w-7 shrink-0">H2</span>
                        <span className="text-[10px] text-muted-foreground">Titre de la page Blog</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="relative shrink-0">
                          <button type="button"
                            onClick={() => setOpenBlogTitleIconPicker(v => !v)}
                            className="w-7 h-7 flex items-center justify-center border border-border rounded-lg bg-background hover:border-accent/60 focus:outline-none text-accent">
                            {blogTitleIcon ? <WhyIcon name={blogTitleIcon} className="w-3.5 h-3.5" /> : <Search className="w-3 h-3 text-muted-foreground/40" />}
                          </button>
                          {openBlogTitleIconPicker && (
                            <div className="absolute z-20 top-full left-0 mt-1 bg-card border border-border rounded-xl p-2 shadow-lg w-[164px]">
                              <div className="grid grid-cols-5 gap-1">
                                {WHY_ICON_OPTIONS.map(opt => (
                                  <button key={opt.name} type="button"
                                    onClick={() => { setBlogTitleIcon(opt.name); setOpenBlogTitleIconPicker(false); }}
                                    className={`w-7 h-7 flex items-center justify-center rounded-lg transition-colors focus:outline-none ${blogTitleIcon === opt.name ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}>
                                    <opt.Comp className="w-4 h-4" />
                                  </button>
                                ))}
                              </div>
                              <button type="button"
                                onClick={() => { setBlogTitleIcon(''); setOpenBlogTitleIconPicker(false); }}
                                className="mt-1 w-full flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-border text-[11px] text-muted-foreground hover:bg-muted transition-colors focus:outline-none">
                                Aucune
                              </button>
                              <button type="button"
                                onClick={() => { setOpenBlogTitleIconPicker(false); blogTitleIconUploadRef.current?.click(); }}
                                className="mt-1 w-full flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-dashed border-border text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground transition-colors focus:outline-none">
                                <Upload className="w-3 h-3" />Importer
                              </button>
                            </div>
                          )}
                        </div>
                        <input {...proseProps} type="text" value={blogTitle} onChange={e => setBlogTitle(e.target.value)} onBlur={e => { const v = capSentences(e.target.value); if (v !== e.target.value) setBlogTitle(v); }} placeholder="Tout sur le monde du moteur" className="flex-1 text-sm rounded-xl border border-border bg-background px-3 py-2 focus:outline-none focus:ring-1 focus:ring-accent" />
                      </div>
                      <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" ref={blogTitleIconUploadRef} className="hidden" onChange={handleBlogTitleIconUpload} />
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <select value={blogTitleStyle.font||''} onChange={e=>setBlogTitleStyle(s=>({...s,font:e.target.value}))} className="h-6 px-1 rounded border border-border bg-background text-[10px] text-foreground focus:outline-none focus:ring-1 focus:ring-ring"><option value="">Police</option><option value="serif">Serif</option><option value="monospace">Mono</option><option value="cursive">Déco</option></select>
                        {INFO_TITLE_SIZES.map(opt => (<button key={opt.value} type="button" onClick={() => setBlogTitleStyle(s => ({...s, size: opt.value}))} className={`${opt.value === '' ? 'px-1.5' : 'w-6'} h-6 rounded text-[10px] font-medium border transition-colors focus:outline-none ${(blogTitleStyle.size || '') === opt.value ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:bg-muted'}`}>{opt.label}</button>))}
                        <button type="button" title={blogTitleStyle.bold===undefined?'Auto (global)':''} onClick={()=>setBlogTitleStyle(s=>({...s,bold:s.bold===undefined?true:s.bold===true?false:undefined}))} className={`h-6 px-1.5 rounded border text-[10px] font-bold transition-colors focus:outline-none ${blogTitleStyle.bold===true?'bg-foreground text-background border-foreground':blogTitleStyle.bold===false?'border-border text-muted-foreground/50':'border-dashed border-border/60 text-muted-foreground/60 hover:bg-muted'}`}>B</button>
                        <button type="button" title={blogTitleStyle.italic===undefined?'Auto (global)':''} onClick={()=>setBlogTitleStyle(s=>({...s,italic:s.italic===undefined?true:s.italic===true?false:undefined}))} className={`h-6 px-1.5 rounded border text-[10px] italic transition-colors focus:outline-none ${blogTitleStyle.italic===true?'bg-foreground text-background border-foreground':blogTitleStyle.italic===false?'border-border text-muted-foreground/50':'border-dashed border-border/60 text-muted-foreground/60 hover:bg-muted'}`}>I</button>
                        <button type="button" title={blogTitleStyle.caps===undefined?'Auto (global)':''} onClick={()=>setBlogTitleStyle(s=>({...s,caps:s.caps===undefined?true:s.caps===true?false:undefined}))} className={`h-6 px-1.5 rounded border text-[10px] tracking-widest transition-colors focus:outline-none ${blogTitleStyle.caps===true?'bg-foreground text-background border-foreground':blogTitleStyle.caps===false?'border-border text-muted-foreground/50':'border-dashed border-border/60 text-muted-foreground/60 hover:bg-muted'}`}>C</button>
                         <label className="flex items-center gap-1 cursor-pointer" title="Couleur du titre (vide = hérite du global)">
                           <span className="text-[10px] text-muted-foreground shrink-0">A</span>
                           <div className="relative w-5 h-5 rounded border border-border overflow-hidden">
                             <div className="absolute inset-0" style={{ backgroundColor: blogTitleStyle.color || '' }} />
                             <input type="color" value={blogTitleStyle.color || '#000000'}
                               onChange={e => setBlogTitleStyle(s => ({ ...s, color: e.target.value }))}
                               className="absolute inset-0 opacity-0 w-full h-full cursor-pointer" />
                           </div>
                           {blogTitleStyle.color && (
                             <button type="button" onClick={() => setBlogTitleStyle(s => ({ ...s, color: '' }))}
                               className="text-[9px] text-muted-foreground/60 hover:text-destructive transition-colors focus:outline-none leading-tight">×</button>
                           )}
                         </label>
                         <span className="mx-0.5 w-px h-3 bg-border shrink-0" />
                         {([['left','←'],['center','↔'],['right','→']] as const).map(([a,lbl]) => (
                           <button key={a} type="button" onClick={() => setBlogTitleStyle(s => ({ ...s, align: s.align === a ? undefined : a as 'left'|'center'|'right' }))} className={`w-5 h-5 rounded text-[10px] font-medium border transition-colors focus:outline-none ${blogTitleStyle.align === a ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:bg-muted'}`}>{lbl}</button>
                         ))}
                      </div>
                    </div>
                    {/* H3 — subtitle */}
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground w-7 shrink-0">H3</span>
                        <span className="text-[10px] text-muted-foreground">Sous-titre</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="relative shrink-0">
                          <button type="button"
                            onClick={() => setOpenBlogSubtitleIconPicker(v => !v)}
                            className="w-7 h-7 flex items-center justify-center border border-border rounded-lg bg-background hover:border-accent/60 focus:outline-none text-accent">
                            {blogSubtitleIcon ? <WhyIcon name={blogSubtitleIcon} className="w-3.5 h-3.5" /> : <Search className="w-3 h-3 text-muted-foreground/40" />}
                          </button>
                          {openBlogSubtitleIconPicker && (
                            <div className="absolute z-20 top-full left-0 mt-1 bg-card border border-border rounded-xl p-2 shadow-lg w-[164px]">
                              <div className="grid grid-cols-5 gap-1">
                                {WHY_ICON_OPTIONS.map(opt => (
                                  <button key={opt.name} type="button"
                                    onClick={() => { setBlogSubtitleIcon(opt.name); setOpenBlogSubtitleIconPicker(false); }}
                                    className={`w-7 h-7 flex items-center justify-center rounded-lg transition-colors focus:outline-none ${blogSubtitleIcon === opt.name ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}>
                                    <opt.Comp className="w-4 h-4" />
                                  </button>
                                ))}
                              </div>
                              <button type="button"
                                onClick={() => { setBlogSubtitleIcon(''); setOpenBlogSubtitleIconPicker(false); }}
                                className="mt-1 w-full flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-border text-[11px] text-muted-foreground hover:bg-muted transition-colors focus:outline-none">
                                Aucune
                              </button>
                              <button type="button"
                                onClick={() => { setOpenBlogSubtitleIconPicker(false); blogSubtitleIconUploadRef.current?.click(); }}
                                className="mt-1 w-full flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-dashed border-border text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground transition-colors focus:outline-none">
                                <Upload className="w-3 h-3" />Importer
                              </button>
                            </div>
                          )}
                        </div>
                        <input {...proseProps} type="text" value={blogSubtitle} onChange={e => setBlogSubtitle(e.target.value)} onBlur={e => { const v = capSentences(e.target.value); if (v !== e.target.value) setBlogSubtitle(v); }} placeholder="Articles, actualités et conseils de nos experts." className="flex-1 text-sm rounded-xl border border-border bg-background px-3 py-2 focus:outline-none focus:ring-1 focus:ring-accent" />
                      </div>
                      <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" ref={blogSubtitleIconUploadRef} className="hidden" onChange={handleBlogSubtitleIconUpload} />
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <select value={blogSubtitleStyle.font||''} onChange={e=>setBlogSubtitleStyle(s=>({...s,font:e.target.value}))} className="h-6 px-1 rounded border border-border bg-background text-[10px] text-foreground focus:outline-none focus:ring-1 focus:ring-ring"><option value="">Police</option><option value="serif">Serif</option><option value="monospace">Mono</option><option value="cursive">Déco</option></select>
                        {INFO_TITLE_SIZES.map(opt => (<button key={opt.value} type="button" onClick={() => setBlogSubtitleStyle(s => ({...s, size: opt.value}))} className={`${opt.value === '' ? 'px-1.5' : 'w-6'} h-6 rounded text-[10px] font-medium border transition-colors focus:outline-none ${(blogSubtitleStyle.size || '') === opt.value ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:bg-muted'}`}>{opt.label}</button>))}
                        <button type="button" title={blogSubtitleStyle.bold===undefined?'Auto (global)':''} onClick={()=>setBlogSubtitleStyle(s=>({...s,bold:s.bold===undefined?true:s.bold===true?false:undefined}))} className={`h-6 px-1.5 rounded border text-[10px] font-bold transition-colors focus:outline-none ${blogSubtitleStyle.bold===true?'bg-foreground text-background border-foreground':blogSubtitleStyle.bold===false?'border-border text-muted-foreground/50':'border-dashed border-border/60 text-muted-foreground/60 hover:bg-muted'}`}>B</button>
                        <button type="button" title={blogSubtitleStyle.italic===undefined?'Auto (global)':''} onClick={()=>setBlogSubtitleStyle(s=>({...s,italic:s.italic===undefined?true:s.italic===true?false:undefined}))} className={`h-6 px-1.5 rounded border text-[10px] italic transition-colors focus:outline-none ${blogSubtitleStyle.italic===true?'bg-foreground text-background border-foreground':blogSubtitleStyle.italic===false?'border-border text-muted-foreground/50':'border-dashed border-border/60 text-muted-foreground/60 hover:bg-muted'}`}>I</button>
                        <button type="button" title={blogSubtitleStyle.caps===undefined?'Auto (global)':''} onClick={()=>setBlogSubtitleStyle(s=>({...s,caps:s.caps===undefined?true:s.caps===true?false:undefined}))} className={`h-6 px-1.5 rounded border text-[10px] tracking-widest transition-colors focus:outline-none ${blogSubtitleStyle.caps===true?'bg-foreground text-background border-foreground':blogSubtitleStyle.caps===false?'border-border text-muted-foreground/50':'border-dashed border-border/60 text-muted-foreground/60 hover:bg-muted'}`}>C</button>
                         <label className="flex items-center gap-1 cursor-pointer" title="Couleur du titre (vide = hérite du global)">
                           <span className="text-[10px] text-muted-foreground shrink-0">A</span>
                           <div className="relative w-5 h-5 rounded border border-border overflow-hidden">
                             <div className="absolute inset-0" style={{ backgroundColor: blogSubtitleStyle.color || '' }} />
                             <input type="color" value={blogSubtitleStyle.color || '#000000'}
                               onChange={e => setBlogSubtitleStyle(s => ({ ...s, color: e.target.value }))}
                               className="absolute inset-0 opacity-0 w-full h-full cursor-pointer" />
                           </div>
                           {blogSubtitleStyle.color && (
                             <button type="button" onClick={() => setBlogSubtitleStyle(s => ({ ...s, color: '' }))}
                               className="text-[9px] text-muted-foreground/60 hover:text-destructive transition-colors focus:outline-none leading-tight">×</button>
                           )}
                         </label>
                         <span className="mx-0.5 w-px h-3 bg-border shrink-0" />
                         {([['left','←'],['center','↔'],['right','→']] as const).map(([a,lbl]) => (
                           <button key={a} type="button" onClick={() => setBlogSubtitleStyle(s => ({ ...s, align: s.align === a ? undefined : a as 'left'|'center'|'right' }))} className={`w-5 h-5 rounded text-[10px] font-medium border transition-colors focus:outline-none ${blogSubtitleStyle.align === a ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:bg-muted'}`}>{lbl}</button>
                         ))}
                      </div>
                    </div>
                    {/* Défauts des blocs */}
                    <div className="pt-1.5 border-t border-border/30 space-y-1">
                      <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">Défauts des blocs</p>
                      <div className="flex items-center gap-1">
                        <span className="text-[10px] text-muted-foreground shrink-0 w-9">Titre</span>
                        {INFO_TITLE_SIZES.map(opt => (
                          <button key={opt.value} type="button" onClick={() => setBlogCardDefaults(s => ({...s, titleSize: opt.value}))}
                            className={`${opt.value === '' ? 'px-1.5' : 'w-6'} h-5 rounded text-[10px] font-medium border transition-colors focus:outline-none ${blogCardDefaults.titleSize === opt.value ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:bg-muted'}`}>{opt.label}</button>
                        ))}
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="text-[10px] text-muted-foreground shrink-0 w-9">Texte</span>
                        {INFO_TEXT_SIZES.map(opt => (
                          <button key={opt.value} type="button" onClick={() => setBlogCardDefaults(s => ({...s, textSize: opt.value}))}
                            className={`${opt.value === '' ? 'px-1.5' : 'w-6'} h-5 rounded text-[10px] font-medium border transition-colors focus:outline-none ${blogCardDefaults.textSize === opt.value ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:bg-muted'}`}>{opt.label}</button>
                        ))}
                      </div>
                    </div>
                    <button type="button" disabled={savingPageMeta === 'blog'} onClick={() => savePageMeta('blog', blogTitle, blogSubtitle, blogTitleStyle, blogSubtitleStyle, blogCardDefaults)}
                      className="flex items-center gap-1.5 px-4 py-1.5 bg-accent text-accent-foreground rounded-lg text-xs font-medium hover:bg-accent/90 disabled:opacity-50 focus:outline-none">
                      {savingPageMeta === 'blog' ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}Enregistrer le titre
                    </button>
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <p className="text-sm font-semibold">Articles publiés</p>
                    {addingPost !== 'blog' && (
                      <button type="button"
                        onClick={() => { setAddingPost('blog'); setEditingPostId(null); setNewPostTitle(''); setNewPostImage(''); setNewPostIntro(''); setNewPostBody(''); setNewPostSections([]); setNewPostSeoTitle(''); setNewPostSeoDescription(''); }}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-accent text-accent-foreground rounded-lg text-xs font-medium hover:bg-accent/90 focus:outline-none">
                        <Plus className="w-3.5 h-3.5" />Nouvel article
                      </button>
                    )}
                  </div>
                  {addingPost === 'blog' && (
                    <div className="bg-card border border-border rounded-xl overflow-hidden">
                      {/* Template header */}
                      <div className="bg-muted/50 border-b border-border px-4 py-2.5 flex items-center gap-2.5">
                        <div className="flex gap-1.5">
                          <div className="w-2.5 h-2.5 rounded-full bg-rose-400/70" />
                          <div className="w-2.5 h-2.5 rounded-full bg-amber-400/70" />
                          <div className="w-2.5 h-2.5 rounded-full bg-emerald-400/70" />
                        </div>
                        <p className="text-xs text-muted-foreground font-medium">{editingPostId ? "Modification de l'article" : "Gabarit d'article — structure fixe"}</p>
                      </div>

                      {/* Section 1 — Hero image */}
                      <div className="border-b border-border">
                        <div className="flex items-center gap-2 px-4 py-2 bg-accent/5">
                          <span className="w-5 h-5 rounded-full bg-accent text-accent-foreground text-[10px] font-bold flex items-center justify-center flex-shrink-0">1</span>
                          <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Image principale</p>
                          <span className="ml-auto text-[10px] text-accent font-semibold">Requis</span>
                        </div>
                        <div className="p-4">
                          <input ref={postImgRef} type="file" accept="image/*" className="hidden" onChange={async e => {
                            const f = e.target.files?.[0]; e.target.value = '';
                            if (!f) return;
                            setUploadingPostImg(true);
                            try { const url = await uploadImage(f, localStorage.getItem('automoto_token')); setNewPostImage(url); }
                            catch { toast({ title: 'Erreur upload', variant: 'destructive' }); }
                            setUploadingPostImg(false);
                          }} />
                          {newPostImage ? (
                            <div className="relative rounded-xl overflow-hidden">
                              <img src={newPostImage} alt="" className="w-full h-52 object-cover" />
                              <button type="button" onClick={() => setNewPostImage('')}
                                className="absolute top-3 right-3 w-7 h-7 bg-black/60 rounded-full flex items-center justify-center text-white hover:bg-black/80 transition-colors">
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                          ) : (
                            <button type="button" onClick={() => postImgRef.current?.click()} disabled={uploadingPostImg}
                              className="flex flex-col items-center justify-center gap-2.5 w-full h-44 border-2 border-dashed border-border rounded-xl text-muted-foreground hover:border-accent/40 hover:bg-accent/5 transition-all">
                              {uploadingPostImg ? <Loader2 className="w-7 h-7 animate-spin opacity-40" /> : <>
                                <div className="w-12 h-12 rounded-xl border-2 border-dashed border-border/60 flex items-center justify-center">
                                  <Image className="w-5 h-5 opacity-30" />
                                </div>
                                <div className="text-center">
                                  <p className="text-sm font-medium">Cliquer pour uploader la bannière</p>
                                  <p className="text-xs opacity-50 mt-0.5">Format 16:9 recommandé · JPG, PNG, WebP</p>
                                </div>
                              </>}
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Section 2 — Title */}
                      <div className="border-b border-border">
                        <div className="flex items-center gap-2 px-4 py-2 bg-accent/5">
                          <span className="w-5 h-5 rounded-full bg-accent text-accent-foreground text-[10px] font-bold flex items-center justify-center flex-shrink-0">2</span>
                          <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Titre</p>
                          <span className="ml-auto text-[10px] text-accent font-semibold">Requis</span>
                        </div>
                        <div className="p-4">
                          <Input value={newPostTitle} onChange={e => setNewPostTitle(e.target.value)} placeholder="Ex : Les meilleurs SUV de 2025" autoCapitalize="sentences" className="text-sm font-medium" />
                        </div>
                      </div>

                      {/* Section 3 — Intro */}
                      <div className="border-b border-border">
                        <div className="flex items-center gap-2 px-4 py-2 bg-muted/30">
                          <span className="w-5 h-5 rounded-full border border-border bg-background text-muted-foreground text-[10px] font-bold flex items-center justify-center flex-shrink-0">3</span>
                          <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Introduction</p>
                          <span className="ml-auto text-[10px] text-muted-foreground/60">Optionnel</span>
                        </div>
                        <div className="p-4">
                          <LinkedTextarea value={newPostIntro} onChange={setNewPostIntro} placeholder="Une phrase d'accroche pour introduire l'article…" rows={2} textareaClassName="resize-none" autoCapitalize="sentences" capitalizeOnBlur />
                        </div>
                      </div>

                      {/* Section 4 — Body */}
                      <div className="border-b border-border">
                        <div className="flex items-center gap-2 px-4 py-2 bg-muted/30">
                          <span className="w-5 h-5 rounded-full border border-border bg-background text-muted-foreground text-[10px] font-bold flex items-center justify-center flex-shrink-0">4</span>
                          <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Contenu principal</p>
                          <span className="ml-auto text-[10px] text-muted-foreground/60">Optionnel</span>
                        </div>
                        <div className="p-4">
                          <LinkedTextarea value={newPostBody} onChange={setNewPostBody} placeholder="Rédigez le corps de l'article ici…" rows={5} autoCapitalize="sentences" capitalizeOnBlur />
                        </div>
                      </div>


                       {/* Section SEO — per article */}
                       <div className="border-b border-border">
                         <div className="flex items-center gap-2 px-4 py-2 bg-muted/30">
                           <Search className="w-3.5 h-3.5 text-muted-foreground flex-shrink-0" />
                           <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">SEO de cet article</p>
                           <span className="ml-auto text-[10px] text-muted-foreground/60">Optionnel</span>
                         </div>
                         <div className="p-4 space-y-2">
                           <input {...proseProps} type="text" value={newPostSeoTitle} onChange={e => setNewPostSeoTitle(e.target.value)} maxLength={60}
                             placeholder="Titre SEO (60 car. max) — Ex : Les meilleurs SUV 2025 | AutoMoto"
                             className="w-full text-sm rounded-xl border border-border bg-background px-3 py-2 focus:outline-none focus:ring-1 focus:ring-accent" />
                           <textarea {...proseProps} value={newPostSeoDescription} onChange={e => setNewPostSeoDescription(e.target.value)} maxLength={160} rows={2}
                             placeholder="Méta-description (160 car. max) — résumé affiché par Google sous le titre."
                             className="w-full text-sm rounded-xl border border-border bg-background px-3 py-2 resize-none focus:outline-none focus:ring-1 focus:ring-accent" />
                         </div>
                       </div>

                      {/* Extra sections — image + text */}
                      <input ref={sectionImgRef} type="file" accept="image/*" className="hidden" onChange={async e => {
                        const f = e.target.files?.[0]; e.target.value = '';
                        const idx = uploadingSectionIdxRef.current;
                        if (!f || idx < 0) return;
                        setUploadingSectionImg(true);
                        try { const url = await uploadImage(f, localStorage.getItem('automoto_token')); setNewPostSections(prev => prev.map((s, i) => i === idx ? {...s, image: url} : s)); }
                        catch { toast({ title: 'Erreur upload', variant: 'destructive' }); }
                        setUploadingSectionImg(false);
                        uploadingSectionIdxRef.current = -1;
                      }} />
                      {newPostSections.map((sec, idx) => (
                        <div key={sec.id} className="border-b border-border">
                          <div className="flex items-center justify-between px-4 py-2 bg-muted/30">
                            <div className="flex items-center gap-2">
                              <span className="w-5 h-5 rounded-full border border-border bg-background text-muted-foreground text-[10px] font-bold flex items-center justify-center flex-shrink-0">{5 + idx}</span>
                              <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Section photo + texte</p>
                            </div>
                            <button type="button" onClick={() => setNewPostSections(prev => prev.filter(s => s.id !== sec.id))} className="text-muted-foreground hover:text-destructive transition-colors">
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                          <div className="p-4 flex gap-3">
                            <div className="w-28 flex-shrink-0">
                              {sec.image ? (
                                <div className="relative">
                                  <img src={sec.image} alt="" className="w-full h-24 object-cover rounded-lg" />
                                  <button type="button" onClick={() => setNewPostSections(prev => prev.map(s => s.id === sec.id ? {...s, image: ''} : s))}
                                    className="absolute top-1 right-1 w-5 h-5 bg-black/60 rounded-full flex items-center justify-center text-white hover:bg-black/80">
                                    <X className="w-3 h-3" />
                                  </button>
                                </div>
                              ) : (
                                <button type="button"
                                  onClick={() => { uploadingSectionIdxRef.current = idx; sectionImgRef.current?.click(); }}
                                  className="flex flex-col items-center justify-center gap-1 w-full h-24 border-2 border-dashed border-border rounded-lg text-muted-foreground hover:border-accent/40 transition-colors">
                                  {uploadingSectionImg && uploadingSectionIdxRef.current === idx ? <Loader2 className="w-4 h-4 animate-spin" /> : <><Image className="w-4 h-4 opacity-40" /><span className="text-[10px]">Photo</span></>}
                                </button>
                              )}
                            </div>
                            <LinkedTextarea value={sec.text} onChange={v => setNewPostSections(prev => prev.map(s => s.id === sec.id ? {...s, text: v} : s))} placeholder="Légende ou texte de la section…" rows={4} className="flex-1" textareaClassName="resize-none" autoCapitalize="sentences" capitalizeOnBlur />
                          </div>
                        </div>
                      ))}

                      {/* Footer: add section + actions */}
                      {(() => {
                        const countW = (t: string) => t.trim() ? t.trim().split(/\s+/).length : 0;
                        const blogWc = countW(newPostIntro) + countW(newPostBody) + newPostSections.reduce((a, s) => a + countW(s.text), 0);
                        const overLimit = blogWc > 800;
                        return (
                          <div className="space-y-0">
                            <div className="px-4 pt-2 pb-1 flex items-center gap-2">
                              <div className="flex-1 h-1.5 rounded-full bg-border overflow-hidden">
                                <div className={`h-full rounded-full transition-all ${overLimit ? 'bg-destructive' : blogWc > 640 ? 'bg-amber-400' : 'bg-green-500'}`}
                                  style={{ width: `${Math.min(100, (blogWc / 800) * 100)}%` }} />
                              </div>
                              <span className={`text-[11px] tabular-nums font-medium flex-shrink-0 ${overLimit ? 'text-destructive' : blogWc > 640 ? 'text-amber-500' : 'text-muted-foreground'}`}>
                                {blogWc} / 800 mots
                              </span>
                            </div>
                            <div className="flex items-center justify-between px-4 py-3 bg-muted/20">
                              {newPostSections.length < 4 ? (
                                <button type="button"
                                  onClick={() => setNewPostSections(prev => [...prev, {id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, image: '', text: ''}])}
                                  className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors">
                                  <Plus className="w-3.5 h-3.5" />Ajouter une section photo + texte
                                </button>
                              ) : <span />}
                              <div className="flex gap-2">
                                <button type="button" onClick={() => { setAddingPost(null); setEditingPostId(null); }} className="px-4 py-2 rounded-lg text-sm text-muted-foreground hover:bg-muted transition-colors focus:outline-none">Annuler</button>
                                <button type="button" disabled={!newPostTitle.trim() || (!newPostImage && !editingPostId) || savingPosts === 'blog' || overLimit}
                                  onClick={async () => {
                                    setSavingPosts('blog');
                                    try {
                                      const postObj = {
                                        title: newPostTitle.trim(), coverImage: newPostImage,
                                        intro: newPostIntro.trim(), body: newPostBody.trim(),
                                        sections: newPostSections.filter(s => s.image || s.text.trim()),
                                        seoTitle: newPostSeoTitle.trim() || undefined,
                                        seoDescription: newPostSeoDescription.trim() || undefined,
                                      };
                                      if (editingPostId) {
                                        await customFetch(`/api/dealers/${dealerId}/posts/${editingPostId}`, { method: 'PATCH', body: JSON.stringify(postObj) });
                                      } else {
                                        await customFetch(`/api/dealers/${dealerId}/posts`, { method: 'POST', body: JSON.stringify({ kind: 'blog', ...postObj }) });
                                      }
                                      refetchBlogPosts();
                                      toast({ title: 'Enregistré ✓' });
                                    } catch (err: any) { console.error('[blog publish]', err); toast({ title: 'Erreur', description: err?.message ?? 'Erreur inconnue', variant: 'destructive' }); }
                                    setSavingPosts(null);
                                    setAddingPost(null);
                                    setEditingPostId(null);
                                  }}
                                  className="flex items-center gap-1.5 px-5 py-2 bg-accent text-accent-foreground rounded-lg text-sm font-medium hover:bg-accent/90 disabled:opacity-50 focus:outline-none">
                                  {savingPosts === 'blog' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}{editingPostId ? 'Enregistrer' : "Publier l'article"}
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  )}
                  {blogPosts.length === 0 && addingPost !== 'blog' ? (
                    <p className="text-sm text-muted-foreground text-center py-6 border border-dashed border-border rounded-xl">Aucun article. Cliquez sur « Nouvel article » pour commencer.</p>
                  ) : blogPosts.length > 0 && addingPost !== 'blog' ? (
                    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={async ({ active, over }) => {
                      if (!over || active.id === over.id) return;
                      const oldIdx = blogPosts.findIndex(p => p.id === active.id);
                      const newIdx = blogPosts.findIndex(p => p.id === over.id);
                      if (oldIdx < 0 || newIdx < 0) return;
                      const reordered = arrayMove(blogPosts, oldIdx, newIdx);
                      qc.setQueryData(['dealerPosts', dealerId, 'blog'], reordered);
                      try {
                        await customFetch(`/api/dealers/${dealerId}/posts/reorder`, { method: 'PATCH', body: JSON.stringify({ kind: 'blog', order: reordered.map((p: any) => p.id) }) });
                      } catch { toast({ title: 'Erreur', variant: 'destructive' }); refetchBlogPosts(); }
                    }}>
                      <SortableContext items={blogPosts.map(p => p.id)} strategy={verticalListSortingStrategy}>
                        <div className="space-y-2">
                          {blogPosts.map(post => (
                            <SortablePostRow key={post.id} post={post} kind="blog"
                              onEdit={() => {
                                setNewPostTitle(post.title);
                                setNewPostImage(post.coverImage ?? '');
                                setNewPostIntro(post.intro ?? '');
                                setNewPostBody(post.body ?? '');
                                setNewPostSections(post.sections ?? []);
                                setNewPostSeoTitle(post.seoTitle ?? '');
                                setNewPostSeoDescription(post.seoDescription ?? '');
                                setEditingPostId(post.id);
                                setAddingPost('blog');
                              }}
                              onDelete={async () => {
                                try {
                                  await customFetch(`/api/dealers/${dealerId}/posts/${post.id}`, { method: 'DELETE' });
                                  refetchBlogPosts();
                                } catch { toast({ title: 'Erreur', variant: 'destructive' }); }
                              }}
                            />
                          ))}
                        </div>
                      </SortableContext>
                    </DndContext>
                  ) : null}
                  {/* ── Blocs complémentaires (blog) ── */}
                  <div className="border-t border-border/60 pt-4 space-y-3">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <p className="text-sm font-medium flex items-center gap-2">
                        <LayoutDashboard className="w-4 h-4 text-muted-foreground" />Blocs complémentaires
                      </p>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button type="button" onClick={addBlogInfoCard}
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-border text-xs text-muted-foreground hover:bg-muted hover:text-foreground transition-colors focus:outline-none">
                          <Plus className="w-3.5 h-3.5" />Ajouter un bloc
                        </button>
                        <button type="button" onClick={addBlogFaq}
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-border text-xs text-muted-foreground hover:bg-muted hover:text-foreground transition-colors focus:outline-none">
                          <HelpCircle className="w-3.5 h-3.5" />Q&amp;A
                        </button>
                        <button type="button" onClick={addBlogDivider}
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-border text-xs text-muted-foreground hover:bg-muted hover:text-foreground transition-colors focus:outline-none">
                          <Minus className="w-3.5 h-3.5" />Séparateur
                        </button>
                      </div>
                    </div>
                    {blogInfoCards.length === 0 && (
                      <p className="text-xs text-muted-foreground italic">Aucun bloc. Ils s'afficheront sous les articles publiés.</p>
                    )}
                    <CardOrderPanel cards={blogInfoCards} onDragEnd={handleBlogInfoCardDragEnd} />
                    <div>
                      <div>
                        <div className="space-y-2">
                          {blogInfoCards.map((card) => (
                            <div key={card._id}>
                              {card.size === 'divider' ? (
                                <div className="flex items-center gap-2 py-1.5 px-1">
                                  <div className="flex-1 h-px bg-border" />
                                  <span className="text-[10px] text-muted-foreground shrink-0 select-none">Séparateur</span>
                                  <div className="flex-1 h-px bg-border" />
                                  <button type="button" onClick={() => removeBlogInfoCard(card._id)}
                                    className="w-6 h-6 flex items-center justify-center rounded text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors focus:outline-none shrink-0">
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ) : (
                              <div className="flex gap-2 items-start bg-card border border-border rounded-xl p-3">
                                <div className="flex-1 min-w-0 space-y-1.5">
                                  {(card.size as string) !== 'divider' && (
                                    <SectionTitleFields card={card} sizeOptions={INFO_TITLE_SIZES}
                                      update={(field, value) => updateBlogInfoCard(card._id, field, value)} />
                                  )}
                                  {card.size === 'faq' ? (
                                    <div className="space-y-2">
                                      <Input value={card.title} onChange={e => updateBlogInfoCard(card._id, 'title', e.target.value)} autoCapitalize="sentences" spellCheck={true} autoCorrect="on" placeholder="Question" className="text-sm h-8" />
                                      <textarea value={card.text} onChange={e => updateBlogInfoCard(card._id, 'text', e.target.value)} autoCapitalize="sentences" spellCheck autoCorrect="on" placeholder="Réponse" rows={3} className="w-full text-sm rounded-md border border-input bg-background px-3 py-1.5 resize-none focus:outline-none focus:ring-1 focus:ring-ring" />
                                      <div className="flex items-center gap-3 flex-wrap pt-0.5">
                                        <label className="flex items-center gap-1.5 cursor-pointer"><span className="text-[10px] text-muted-foreground shrink-0">Fond :</span><div className="relative w-6 h-6 rounded-md border border-border overflow-hidden"><div className="absolute inset-0" style={{ backgroundColor: card.bgColor || '#ffffff' }} /><input type="color" value={card.bgColor || '#ffffff'} onChange={e => updateBlogInfoCard(card._id, 'bgColor', e.target.value)} className="absolute inset-0 opacity-0 w-full h-full cursor-pointer" /></div></label>
                                        <label className="flex items-center gap-1.5 cursor-pointer"><span className="text-[10px] text-muted-foreground shrink-0">Flèche :</span><div className="relative w-6 h-6 rounded-md border border-border overflow-hidden"><div className="absolute inset-0" style={{ backgroundColor: card.faqTextColor || '#374151' }} /><input type="color" value={card.faqTextColor || '#374151'} onChange={e => updateBlogInfoCard(card._id, 'faqTextColor', e.target.value)} className="absolute inset-0 opacity-0 w-full h-full cursor-pointer" /></div></label>
                                        <label className="flex items-center gap-1.5 cursor-pointer"><span className="text-[10px] text-muted-foreground shrink-0">Question :</span><div className="relative w-6 h-6 rounded-md border border-border overflow-hidden"><div className="absolute inset-0" style={{ backgroundColor: card.faqTitleColor || '#111827' }} /><input type="color" value={card.faqTitleColor || '#111827'} onChange={e => updateBlogInfoCard(card._id, 'faqTitleColor', e.target.value)} className="absolute inset-0 opacity-0 w-full h-full cursor-pointer" /></div></label>
                                        <label className="flex items-center gap-1.5 cursor-pointer"><span className="text-[10px] text-muted-foreground shrink-0">Réponse :</span><div className="relative w-6 h-6 rounded-md border border-border overflow-hidden"><div className="absolute inset-0" style={{ backgroundColor: card.faqBodyColor || '#374151' }} /><input type="color" value={card.faqBodyColor || '#374151'} onChange={e => updateBlogInfoCard(card._id, 'faqBodyColor', e.target.value)} className="absolute inset-0 opacity-0 w-full h-full cursor-pointer" /></div></label>
                                        <label className="flex items-center gap-1.5"><span className="text-[10px] text-muted-foreground shrink-0">Police :</span><select value={card.textFont || ''} onChange={e => { updateBlogInfoCard(card._id, 'textFont', e.target.value); updateBlogInfoCard(card._id, 'titleFont', e.target.value); }} className="h-6 px-1 rounded border border-border bg-background text-[10px] text-foreground focus:outline-none focus:ring-1 focus:ring-ring"><option value="">Défaut</option><option value="serif">Serif</option><option value="monospace">Mono</option><option value="cursive">Déco</option></select></label>
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="space-y-1.5">
                                      <Input value={card.title} onChange={e => updateBlogInfoCard(card._id, 'title', e.target.value)} autoCapitalize="sentences" spellCheck={true} autoCorrect="on" placeholder="Titre" className="text-sm h-8" />
                                      <div className="flex items-center gap-1.5">
                                        <SectionTitleIconPicker value={(card as any).subtitleIcon || ''} onChange={v => updateBlogInfoCard(card._id, 'subtitleIcon', v)} />
                                        <Input value={card.subtitle} onChange={e => updateBlogInfoCard(card._id, 'subtitle', e.target.value)} autoCapitalize="sentences" spellCheck={true} autoCorrect="on" placeholder="Sous-titre (optionnel)" className="text-sm h-8 flex-1" />
                                      </div>
                                      <textarea value={card.text} onChange={e => updateBlogInfoCard(card._id, 'text', e.target.value)} autoCapitalize="sentences" spellCheck autoCorrect="on" placeholder="Description" rows={2} className="w-full text-sm rounded-md border border-input bg-background px-3 py-1.5 resize-none focus:outline-none focus:ring-1 focus:ring-ring" />
                                      <div className="flex items-center gap-2 flex-wrap">
                                        <input {...proseProps} type="text" value={card.cta} onChange={e => updateBlogInfoCard(card._id, 'cta', e.target.value)} placeholder="Bouton (opt.)" className="h-7 px-2 rounded border border-border bg-background text-xs focus:outline-none focus:ring-1 focus:ring-ring flex-1 min-w-0" />
                                        <input {...plainProps} type="text" value={card.ctaUrl} onChange={e => updateBlogInfoCard(card._id, 'ctaUrl', e.target.value)} placeholder="URL" className="h-7 px-2 rounded border border-border bg-background text-xs focus:outline-none focus:ring-1 focus:ring-ring flex-1 min-w-0" />
                                      </div>
                                    </div>
                                  )}
                                  <div className="flex gap-1 flex-wrap pt-0.5">
                                    {([['sm','Compacte'],['lg','Grande'],['banner-md','Bannière M'],['banner','Bannière'],['vertical-lg','Verticale G'],['vertical-md','Verticale M'],['cta-strip','Bandeau CTA'],['testimonial','Témoignage'],['team-member','Équipe'],['faq','Q&A']] as [InfoCard['size'],string][]).map(([s,lbl]) => (
                                      <button key={s as string} type="button" onClick={() => updateBlogInfoCard(card._id, 'size', s as string)}
                                        className={`px-2 py-0.5 rounded text-[11px] font-medium border transition-colors focus:outline-none ${card.size === s ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:bg-muted'}`}>{lbl}</button>
                                    ))}
                                  </div>
                                  <div className="space-y-1 pt-0.5">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <label className="flex items-center gap-1.5 cursor-pointer mr-1"><input type="checkbox" checked={!!card.shadow} onChange={e => updateBlogInfoCard(card._id, 'shadow', e.target.checked)} className="w-3.5 h-3.5 accent-accent" /><span className="text-[11px] text-muted-foreground">Ombre</span></label>
                                    </div>
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="text-[10px] text-muted-foreground shrink-0 w-8">Titre :</span>
                                      <select value={(card as any).titleFont || ''} onChange={e => updateBlogInfoCard(card._id, 'titleFont', e.target.value)} className="h-6 px-1 rounded border border-border bg-background text-[10px] text-foreground focus:outline-none focus:ring-1 focus:ring-ring"><option value="">Police</option><option value="serif">Serif</option><option value="monospace">Mono</option><option value="cursive">Déco</option></select>
                                      <select value={card.titleSize || ''} onChange={e => updateBlogInfoCard(card._id, 'titleSize', e.target.value)} className="h-6 px-1 rounded border border-border bg-background text-[10px] text-foreground focus:outline-none focus:ring-1 focus:ring-ring">{INFO_TITLE_SIZES.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
                                      <button type="button" onClick={() => { const v=(card as any).titleBold; updateBlogInfoCard(card._id,'titleBold', v===undefined?true:v===true?false:undefined); }} className={`h-6 px-1.5 rounded border text-[10px] font-bold transition-colors focus:outline-none ${(card as any).titleBold===true?'bg-foreground text-background border-foreground':(card as any).titleBold===false?'border-border text-muted-foreground/50':'border-dashed border-border/60 text-muted-foreground/60 hover:bg-muted'}`}>B</button>
                                      <button type="button" onClick={() => { const v=(card as any).titleItalic; updateBlogInfoCard(card._id,'titleItalic', v===undefined?true:v===true?false:undefined); }} className={`h-6 px-1.5 rounded border text-[10px] italic transition-colors focus:outline-none ${(card as any).titleItalic===true?'bg-foreground text-background border-foreground':(card as any).titleItalic===false?'border-border text-muted-foreground/50':'border-dashed border-border/60 text-muted-foreground/60 hover:bg-muted'}`}>I</button>
                                      <button type="button" onClick={() => { const v=(card as any).titleCaps; updateBlogInfoCard(card._id,'titleCaps', v===undefined?true:v===true?false:undefined); }} className={`h-6 px-1.5 rounded border text-[10px] tracking-widest transition-colors focus:outline-none ${(card as any).titleCaps===true?'bg-foreground text-background border-foreground':(card as any).titleCaps===false?'border-border text-muted-foreground/50':'border-dashed border-border/60 text-muted-foreground/60 hover:bg-muted'}`}>C</button>
                                    </div>
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="text-[10px] text-muted-foreground shrink-0 w-8">Texte :</span>
                                      <select value={(card as any).textFont || ''} onChange={e => updateBlogInfoCard(card._id, 'textFont', e.target.value)} className="h-6 px-1 rounded border border-border bg-background text-[10px] text-foreground focus:outline-none focus:ring-1 focus:ring-ring"><option value="">Police</option><option value="serif">Serif</option><option value="monospace">Mono</option><option value="cursive">Déco</option></select>
                                      <select value={card.textSize || ''} onChange={e => updateBlogInfoCard(card._id, 'textSize', e.target.value)} className="h-6 px-1 rounded border border-border bg-background text-[10px] text-foreground focus:outline-none focus:ring-1 focus:ring-ring">{INFO_TEXT_SIZES.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
                                    </div>
                                  </div>
                                </div>
                                <button type="button" onClick={() => removeBlogInfoCard(card._id)}
                                  className="flex-shrink-0 w-8 h-8 flex items-center justify-center rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors focus:outline-none">
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                    {blogInfoCards.length > 0 && (
                      <button type="button" onClick={() => saveBlogInfoCards(blogInfoCards)} disabled={savingBlogCards}
                        className="flex items-center gap-1.5 px-4 py-2 bg-accent text-accent-foreground rounded-lg text-sm font-medium hover:bg-accent/90 disabled:opacity-50 focus:outline-none">
                        {savingBlogCards ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                        Enregistrer les blocs
                      </button>
                    )}
                  </div>
                  <PageBottomSectionsEditor dealerId={dealerId} pageKey="blog" displayOptions={dealer?.displayOptions} />
                </div>
              )}

              {/* ── Guide inline editor ── */}
              {p.tab === 'guide' && editingSystem === 'guide' && (
                <div className="mt-2 bg-muted/40 border border-accent/20 rounded-2xl p-4 space-y-3">
                  {/* Page title & subtitle */}
                  <div className="space-y-3 pb-3 border-b border-border/40">
                    {/* H2 — title */}
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground w-7 shrink-0">H2</span>
                        <span className="text-[10px] text-muted-foreground">Titre de la page Guide</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="relative shrink-0">
                          <button type="button"
                            onClick={() => setOpenGuideTitleIconPicker(v => !v)}
                            className="w-7 h-7 flex items-center justify-center border border-border rounded-lg bg-background hover:border-accent/60 focus:outline-none text-accent">
                            {guideTitleIcon ? <WhyIcon name={guideTitleIcon} className="w-3.5 h-3.5" /> : <Search className="w-3 h-3 text-muted-foreground/40" />}
                          </button>
                          {openGuideTitleIconPicker && (
                            <div className="absolute z-20 top-full left-0 mt-1 bg-card border border-border rounded-xl p-2 shadow-lg w-[164px]">
                              <div className="grid grid-cols-5 gap-1">
                                {WHY_ICON_OPTIONS.map(opt => (
                                  <button key={opt.name} type="button"
                                    onClick={() => { setGuideTitleIcon(opt.name); setOpenGuideTitleIconPicker(false); }}
                                    className={`w-7 h-7 flex items-center justify-center rounded-lg transition-colors focus:outline-none ${guideTitleIcon === opt.name ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}>
                                    <opt.Comp className="w-4 h-4" />
                                  </button>
                                ))}
                              </div>
                              <button type="button"
                                onClick={() => { setGuideTitleIcon(''); setOpenGuideTitleIconPicker(false); }}
                                className="mt-1 w-full flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-border text-[11px] text-muted-foreground hover:bg-muted transition-colors focus:outline-none">
                                Aucune
                              </button>
                              <button type="button"
                                onClick={() => { setOpenGuideTitleIconPicker(false); guideTitleIconUploadRef.current?.click(); }}
                                className="mt-1 w-full flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-dashed border-border text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground transition-colors focus:outline-none">
                                <Upload className="w-3 h-3" />Importer
                              </button>
                            </div>
                          )}
                        </div>
                        <input {...proseProps} type="text" value={guideTitle} onChange={e => setGuideTitle(e.target.value)} onBlur={e => { const v = capSentences(e.target.value); if (v !== e.target.value) setGuideTitle(v); }} placeholder="Nos guides automobiles" className="flex-1 text-sm rounded-xl border border-border bg-background px-3 py-2 focus:outline-none focus:ring-1 focus:ring-accent" />
                      </div>
                      <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" ref={guideTitleIconUploadRef} className="hidden" onChange={handleGuideTitleIconUpload} />
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <select value={guideTitleStyle.font||''} onChange={e=>setGuideTitleStyle(s=>({...s,font:e.target.value}))} className="h-6 px-1 rounded border border-border bg-background text-[10px] text-foreground focus:outline-none focus:ring-1 focus:ring-ring"><option value="">Police</option><option value="serif">Serif</option><option value="monospace">Mono</option><option value="cursive">Déco</option></select>
                        {INFO_TITLE_SIZES.map(opt => (<button key={opt.value} type="button" onClick={() => setGuideTitleStyle(s => ({...s, size: opt.value}))} className={`${opt.value === '' ? 'px-1.5' : 'w-6'} h-6 rounded text-[10px] font-medium border transition-colors focus:outline-none ${(guideTitleStyle.size || '') === opt.value ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:bg-muted'}`}>{opt.label}</button>))}
                        <button type="button" title={guideTitleStyle.bold===undefined?'Auto (global)':''} onClick={()=>setGuideTitleStyle(s=>({...s,bold:s.bold===undefined?true:s.bold===true?false:undefined}))} className={`h-6 px-1.5 rounded border text-[10px] font-bold transition-colors focus:outline-none ${guideTitleStyle.bold===true?'bg-foreground text-background border-foreground':guideTitleStyle.bold===false?'border-border text-muted-foreground/50':'border-dashed border-border/60 text-muted-foreground/60 hover:bg-muted'}`}>B</button>
                        <button type="button" title={guideTitleStyle.italic===undefined?'Auto (global)':''} onClick={()=>setGuideTitleStyle(s=>({...s,italic:s.italic===undefined?true:s.italic===true?false:undefined}))} className={`h-6 px-1.5 rounded border text-[10px] italic transition-colors focus:outline-none ${guideTitleStyle.italic===true?'bg-foreground text-background border-foreground':guideTitleStyle.italic===false?'border-border text-muted-foreground/50':'border-dashed border-border/60 text-muted-foreground/60 hover:bg-muted'}`}>I</button>
                        <button type="button" title={guideTitleStyle.caps===undefined?'Auto (global)':''} onClick={()=>setGuideTitleStyle(s=>({...s,caps:s.caps===undefined?true:s.caps===true?false:undefined}))} className={`h-6 px-1.5 rounded border text-[10px] tracking-widest transition-colors focus:outline-none ${guideTitleStyle.caps===true?'bg-foreground text-background border-foreground':guideTitleStyle.caps===false?'border-border text-muted-foreground/50':'border-dashed border-border/60 text-muted-foreground/60 hover:bg-muted'}`}>C</button>
                         <label className="flex items-center gap-1 cursor-pointer" title="Couleur du titre (vide = hérite du global)">
                           <span className="text-[10px] text-muted-foreground shrink-0">A</span>
                           <div className="relative w-5 h-5 rounded border border-border overflow-hidden">
                             <div className="absolute inset-0" style={{ backgroundColor: guideTitleStyle.color || '' }} />
                             <input type="color" value={guideTitleStyle.color || '#000000'}
                               onChange={e => setGuideTitleStyle(s => ({ ...s, color: e.target.value }))}
                               className="absolute inset-0 opacity-0 w-full h-full cursor-pointer" />
                           </div>
                           {guideTitleStyle.color && (
                             <button type="button" onClick={() => setGuideTitleStyle(s => ({ ...s, color: '' }))}
                               className="text-[9px] text-muted-foreground/60 hover:text-destructive transition-colors focus:outline-none leading-tight">×</button>
                           )}
                         </label>
                         <span className="mx-0.5 w-px h-3 bg-border shrink-0" />
                         {([['left','←'],['center','↔'],['right','→']] as const).map(([a,lbl]) => (
                           <button key={a} type="button" onClick={() => setGuideTitleStyle(s => ({ ...s, align: s.align === a ? undefined : a as 'left'|'center'|'right' }))} className={`w-5 h-5 rounded text-[10px] font-medium border transition-colors focus:outline-none ${guideTitleStyle.align === a ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:bg-muted'}`}>{lbl}</button>
                         ))}
                      </div>
                    </div>
                    {/* H3 — subtitle */}
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground w-7 shrink-0">H3</span>
                        <span className="text-[10px] text-muted-foreground">Sous-titre</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="relative shrink-0">
                          <button type="button"
                            onClick={() => setOpenGuideSubtitleIconPicker(v => !v)}
                            className="w-7 h-7 flex items-center justify-center border border-border rounded-lg bg-background hover:border-accent/60 focus:outline-none text-accent">
                            {guideSubtitleIcon ? <WhyIcon name={guideSubtitleIcon} className="w-3.5 h-3.5" /> : <Search className="w-3 h-3 text-muted-foreground/40" />}
                          </button>
                          {openGuideSubtitleIconPicker && (
                            <div className="absolute z-20 top-full left-0 mt-1 bg-card border border-border rounded-xl p-2 shadow-lg w-[164px]">
                              <div className="grid grid-cols-5 gap-1">
                                {WHY_ICON_OPTIONS.map(opt => (
                                  <button key={opt.name} type="button"
                                    onClick={() => { setGuideSubtitleIcon(opt.name); setOpenGuideSubtitleIconPicker(false); }}
                                    className={`w-7 h-7 flex items-center justify-center rounded-lg transition-colors focus:outline-none ${guideSubtitleIcon === opt.name ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}>
                                    <opt.Comp className="w-4 h-4" />
                                  </button>
                                ))}
                              </div>
                              <button type="button"
                                onClick={() => { setGuideSubtitleIcon(''); setOpenGuideSubtitleIconPicker(false); }}
                                className="mt-1 w-full flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-border text-[11px] text-muted-foreground hover:bg-muted transition-colors focus:outline-none">
                                Aucune
                              </button>
                              <button type="button"
                                onClick={() => { setOpenGuideSubtitleIconPicker(false); guideSubtitleIconUploadRef.current?.click(); }}
                                className="mt-1 w-full flex items-center justify-center gap-1 px-2 py-1 rounded-lg border border-dashed border-border text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground transition-colors focus:outline-none">
                                <Upload className="w-3 h-3" />Importer
                              </button>
                            </div>
                          )}
                        </div>
                        <input {...proseProps} type="text" value={guideSubtitle} onChange={e => setGuideSubtitle(e.target.value)} onBlur={e => { const v = capSentences(e.target.value); if (v !== e.target.value) setGuideSubtitle(v); }} placeholder="Conseils, comparatifs et guides d'achat de nos experts." className="flex-1 text-sm rounded-xl border border-border bg-background px-3 py-2 focus:outline-none focus:ring-1 focus:ring-accent" />
                      </div>
                      <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" ref={guideSubtitleIconUploadRef} className="hidden" onChange={handleGuideSubtitleIconUpload} />
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <select value={guideSubtitleStyle.font||''} onChange={e=>setGuideSubtitleStyle(s=>({...s,font:e.target.value}))} className="h-6 px-1 rounded border border-border bg-background text-[10px] text-foreground focus:outline-none focus:ring-1 focus:ring-ring"><option value="">Police</option><option value="serif">Serif</option><option value="monospace">Mono</option><option value="cursive">Déco</option></select>
                        {INFO_TITLE_SIZES.map(opt => (<button key={opt.value} type="button" onClick={() => setGuideSubtitleStyle(s => ({...s, size: opt.value}))} className={`${opt.value === '' ? 'px-1.5' : 'w-6'} h-6 rounded text-[10px] font-medium border transition-colors focus:outline-none ${(guideSubtitleStyle.size || '') === opt.value ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:bg-muted'}`}>{opt.label}</button>))}
                        <button type="button" title={guideSubtitleStyle.bold===undefined?'Auto (global)':''} onClick={()=>setGuideSubtitleStyle(s=>({...s,bold:s.bold===undefined?true:s.bold===true?false:undefined}))} className={`h-6 px-1.5 rounded border text-[10px] font-bold transition-colors focus:outline-none ${guideSubtitleStyle.bold===true?'bg-foreground text-background border-foreground':guideSubtitleStyle.bold===false?'border-border text-muted-foreground/50':'border-dashed border-border/60 text-muted-foreground/60 hover:bg-muted'}`}>B</button>
                        <button type="button" title={guideSubtitleStyle.italic===undefined?'Auto (global)':''} onClick={()=>setGuideSubtitleStyle(s=>({...s,italic:s.italic===undefined?true:s.italic===true?false:undefined}))} className={`h-6 px-1.5 rounded border text-[10px] italic transition-colors focus:outline-none ${guideSubtitleStyle.italic===true?'bg-foreground text-background border-foreground':guideSubtitleStyle.italic===false?'border-border text-muted-foreground/50':'border-dashed border-border/60 text-muted-foreground/60 hover:bg-muted'}`}>I</button>
                        <button type="button" title={guideSubtitleStyle.caps===undefined?'Auto (global)':''} onClick={()=>setGuideSubtitleStyle(s=>({...s,caps:s.caps===undefined?true:s.caps===true?false:undefined}))} className={`h-6 px-1.5 rounded border text-[10px] tracking-widest transition-colors focus:outline-none ${guideSubtitleStyle.caps===true?'bg-foreground text-background border-foreground':guideSubtitleStyle.caps===false?'border-border text-muted-foreground/50':'border-dashed border-border/60 text-muted-foreground/60 hover:bg-muted'}`}>C</button>
                         <label className="flex items-center gap-1 cursor-pointer" title="Couleur du titre (vide = hérite du global)">
                           <span className="text-[10px] text-muted-foreground shrink-0">A</span>
                           <div className="relative w-5 h-5 rounded border border-border overflow-hidden">
                             <div className="absolute inset-0" style={{ backgroundColor: guideSubtitleStyle.color || '' }} />
                             <input type="color" value={guideSubtitleStyle.color || '#000000'}
                               onChange={e => setGuideSubtitleStyle(s => ({ ...s, color: e.target.value }))}
                               className="absolute inset-0 opacity-0 w-full h-full cursor-pointer" />
                           </div>
                           {guideSubtitleStyle.color && (
                             <button type="button" onClick={() => setGuideSubtitleStyle(s => ({ ...s, color: '' }))}
                               className="text-[9px] text-muted-foreground/60 hover:text-destructive transition-colors focus:outline-none leading-tight">×</button>
                           )}
                         </label>
                         <span className="mx-0.5 w-px h-3 bg-border shrink-0" />
                         {([['left','←'],['center','↔'],['right','→']] as const).map(([a,lbl]) => (
                           <button key={a} type="button" onClick={() => setGuideSubtitleStyle(s => ({ ...s, align: s.align === a ? undefined : a as 'left'|'center'|'right' }))} className={`w-5 h-5 rounded text-[10px] font-medium border transition-colors focus:outline-none ${guideSubtitleStyle.align === a ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:bg-muted'}`}>{lbl}</button>
                         ))}
                      </div>
                    </div>
                    {/* Défauts des blocs */}
                    <div className="pt-1.5 border-t border-border/30 space-y-1">
                      <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">Défauts des blocs</p>
                      <div className="flex items-center gap-1">
                        <span className="text-[10px] text-muted-foreground shrink-0 w-9">Titre</span>
                        {INFO_TITLE_SIZES.map(opt => (
                          <button key={opt.value} type="button" onClick={() => setGuideCardDefaults(s => ({...s, titleSize: opt.value}))}
                            className={`${opt.value === '' ? 'px-1.5' : 'w-6'} h-5 rounded text-[10px] font-medium border transition-colors focus:outline-none ${guideCardDefaults.titleSize === opt.value ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:bg-muted'}`}>{opt.label}</button>
                        ))}
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="text-[10px] text-muted-foreground shrink-0 w-9">Texte</span>
                        {INFO_TEXT_SIZES.map(opt => (
                          <button key={opt.value} type="button" onClick={() => setGuideCardDefaults(s => ({...s, textSize: opt.value}))}
                            className={`${opt.value === '' ? 'px-1.5' : 'w-6'} h-5 rounded text-[10px] font-medium border transition-colors focus:outline-none ${guideCardDefaults.textSize === opt.value ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:bg-muted'}`}>{opt.label}</button>
                        ))}
                      </div>
                    </div>
                    <button type="button" disabled={savingPageMeta === 'guide'} onClick={() => savePageMeta('guide', guideTitle, guideSubtitle, guideTitleStyle, guideSubtitleStyle, guideCardDefaults)}
                      className="flex items-center gap-1.5 px-4 py-1.5 bg-accent text-accent-foreground rounded-lg text-xs font-medium hover:bg-accent/90 disabled:opacity-50 focus:outline-none">
                      {savingPageMeta === 'guide' ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}Enregistrer le titre
                    </button>
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <p className="text-sm font-semibold">Guides publiés</p>
                    {addingPost !== 'guide' && (
                      <button type="button"
                        onClick={() => { setAddingPost('guide'); setEditingPostId(null); setNewPostTitle(''); setNewPostImage(''); setNewPostIntro(''); setNewPostBody(''); setNewPostSections([]); setNewPostSeoTitle(''); setNewPostSeoDescription(''); }}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-accent text-accent-foreground rounded-lg text-xs font-medium hover:bg-accent/90 focus:outline-none">
                        <Plus className="w-3.5 h-3.5" />Nouveau guide
                      </button>
                    )}
                  </div>
                  {addingPost === 'guide' && (
                    <div className="bg-card border border-border rounded-xl overflow-hidden">
                      {/* Template header */}
                      <div className="bg-muted/50 border-b border-border px-4 py-2.5 flex items-center gap-2.5">
                        <div className="flex gap-1.5">
                          <div className="w-2.5 h-2.5 rounded-full bg-rose-400/70" />
                          <div className="w-2.5 h-2.5 rounded-full bg-amber-400/70" />
                          <div className="w-2.5 h-2.5 rounded-full bg-emerald-400/70" />
                        </div>
                        <p className="text-xs text-muted-foreground font-medium">{editingPostId ? "Modification du guide" : "Gabarit de guide — structure fixe"}</p>
                      </div>

                      {/* Section 1 — Thumbnail (optional, small) */}
                      <div className="border-b border-border">
                        <div className="flex items-center gap-2 px-4 py-2 bg-muted/30">
                          <span className="w-5 h-5 rounded-full border border-border bg-background text-muted-foreground text-[10px] font-bold flex items-center justify-center flex-shrink-0">1</span>
                          <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Vignette (miniature de liste)</p>
                          <span className="ml-auto text-[10px] text-muted-foreground/60">Optionnel</span>
                        </div>
                        <div className="p-4 flex items-center gap-4">
                          <input ref={postImgRef} type="file" accept="image/*" className="hidden" onChange={async e => {
                            const f = e.target.files?.[0]; e.target.value = '';
                            if (!f) return;
                            setUploadingPostImg(true);
                            try { const url = await uploadImage(f, localStorage.getItem('automoto_token')); setNewPostImage(url); }
                            catch { toast({ title: 'Erreur upload', variant: 'destructive' }); }
                            setUploadingPostImg(false);
                          }} />
                          {newPostImage ? (
                            <div className="relative flex-shrink-0">
                              <img src={newPostImage} alt="" className="w-24 h-16 object-cover rounded-lg border border-border" />
                              <button type="button" onClick={() => setNewPostImage('')}
                                className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-black/60 rounded-full flex items-center justify-center text-white hover:bg-black/80 transition-colors">
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          ) : (
                            <button type="button" onClick={() => postImgRef.current?.click()} disabled={uploadingPostImg}
                              className="flex flex-col items-center justify-center gap-1.5 w-24 h-16 flex-shrink-0 border-2 border-dashed border-border rounded-lg text-muted-foreground hover:border-accent/40 hover:bg-accent/5 transition-all">
                              {uploadingPostImg ? <Loader2 className="w-4 h-4 animate-spin opacity-40" /> : <>
                                <Image className="w-4 h-4 opacity-30" />
                                <span className="text-[10px]">Vignette</span>
                              </>}
                            </button>
                          )}
                          <p className="text-xs text-muted-foreground leading-relaxed">
                            Petite image affichée dans la liste des guides. Pour illustrer votre contenu, ajoutez des images directement dans les sections photo ci-dessous.
                          </p>
                        </div>
                      </div>

                      {/* Section 2 — Title */}
                      <div className="border-b border-border">
                        <div className="flex items-center gap-2 px-4 py-2 bg-accent/5">
                          <span className="w-5 h-5 rounded-full bg-accent text-accent-foreground text-[10px] font-bold flex items-center justify-center flex-shrink-0">2</span>
                          <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Titre du guide</p>
                          <span className="ml-auto text-[10px] text-accent font-semibold">Requis</span>
                        </div>
                        <div className="p-4">
                          <Input value={newPostTitle} onChange={e => setNewPostTitle(e.target.value)} placeholder="Ex : Comment entretenir votre véhicule" autoCapitalize="sentences" className="text-sm font-medium" />
                        </div>
                      </div>

                      {/* Section 3 — Intro */}
                      <div className="border-b border-border">
                        <div className="flex items-center gap-2 px-4 py-2 bg-muted/30">
                          <span className="w-5 h-5 rounded-full border border-border bg-background text-muted-foreground text-[10px] font-bold flex items-center justify-center flex-shrink-0">3</span>
                          <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Introduction</p>
                          <span className="ml-auto text-[10px] text-muted-foreground/60">Optionnel</span>
                        </div>
                        <div className="p-4">
                          <LinkedTextarea value={newPostIntro} onChange={setNewPostIntro} placeholder="Résumé du guide en une phrase…" rows={2} textareaClassName="resize-none" autoCapitalize="sentences" capitalizeOnBlur />
                        </div>
                      </div>

                      {/* Section 4 — Body */}
                      <div className="border-b border-border">
                        <div className="flex items-center gap-2 px-4 py-2 bg-muted/30">
                          <span className="w-5 h-5 rounded-full border border-border bg-background text-muted-foreground text-[10px] font-bold flex items-center justify-center flex-shrink-0">4</span>
                          <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Contenu principal</p>
                          <span className="ml-auto text-[10px] text-muted-foreground/60">Optionnel</span>
                        </div>
                        <div className="p-4">
                          <LinkedTextarea value={newPostBody} onChange={setNewPostBody} placeholder="Rédigez le contenu du guide ici…" rows={5} autoCapitalize="sentences" capitalizeOnBlur />
                        </div>
                      </div>


                       {/* Section SEO — per guide */}
                       <div className="border-b border-border">
                         <div className="flex items-center gap-2 px-4 py-2 bg-muted/30">
                           <Search className="w-3.5 h-3.5 text-muted-foreground flex-shrink-0" />
                           <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">SEO de ce guide</p>
                           <span className="ml-auto text-[10px] text-muted-foreground/60">Optionnel</span>
                         </div>
                         <div className="p-4 space-y-2">
                           <input {...proseProps} type="text" value={newPostSeoTitle} onChange={e => setNewPostSeoTitle(e.target.value)} maxLength={60}
                             placeholder="Titre SEO (60 car. max) — Ex : Guide entretien voiture | AutoMoto"
                             className="w-full text-sm rounded-xl border border-border bg-background px-3 py-2 focus:outline-none focus:ring-1 focus:ring-accent" />
                           <textarea {...proseProps} value={newPostSeoDescription} onChange={e => setNewPostSeoDescription(e.target.value)} maxLength={160} rows={2}
                             placeholder="Méta-description (160 car. max) — résumé affiché par Google sous le titre."
                             className="w-full text-sm rounded-xl border border-border bg-background px-3 py-2 resize-none focus:outline-none focus:ring-1 focus:ring-accent" />
                         </div>
                       </div>

                      {/* Extra sections — image + text */}
                      <input ref={sectionImgRef} type="file" accept="image/*" className="hidden" onChange={async e => {
                        const f = e.target.files?.[0]; e.target.value = '';
                        const idx = uploadingSectionIdxRef.current;
                        if (!f || idx < 0) return;
                        setUploadingSectionImg(true);
                        try { const url = await uploadImage(f, localStorage.getItem('automoto_token')); setNewPostSections(prev => prev.map((s, i) => i === idx ? {...s, image: url} : s)); }
                        catch { toast({ title: 'Erreur upload', variant: 'destructive' }); }
                        setUploadingSectionImg(false);
                        uploadingSectionIdxRef.current = -1;
                      }} />
                      {newPostSections.map((sec, idx) => (
                        <div key={sec.id} className="border-b border-border">
                          <div className="flex items-center justify-between px-4 py-2 bg-muted/30">
                            <div className="flex items-center gap-2">
                              <span className="w-5 h-5 rounded-full border border-border bg-background text-muted-foreground text-[10px] font-bold flex items-center justify-center flex-shrink-0">{5 + idx}</span>
                              <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Section photo + texte</p>
                            </div>
                            <button type="button" onClick={() => setNewPostSections(prev => prev.filter(s => s.id !== sec.id))} className="text-muted-foreground hover:text-destructive transition-colors">
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                          <div className="p-4 flex gap-3">
                            <div className="w-28 flex-shrink-0">
                              {sec.image ? (
                                <div className="relative">
                                  <img src={sec.image} alt="" className="w-full h-24 object-cover rounded-lg" />
                                  <button type="button" onClick={() => setNewPostSections(prev => prev.map(s => s.id === sec.id ? {...s, image: ''} : s))}
                                    className="absolute top-1 right-1 w-5 h-5 bg-black/60 rounded-full flex items-center justify-center text-white hover:bg-black/80">
                                    <X className="w-3 h-3" />
                                  </button>
                                </div>
                              ) : (
                                <button type="button"
                                  onClick={() => { uploadingSectionIdxRef.current = idx; sectionImgRef.current?.click(); }}
                                  className="flex flex-col items-center justify-center gap-1 w-full h-24 border-2 border-dashed border-border rounded-lg text-muted-foreground hover:border-accent/40 transition-colors">
                                  {uploadingSectionImg && uploadingSectionIdxRef.current === idx ? <Loader2 className="w-4 h-4 animate-spin" /> : <><Image className="w-4 h-4 opacity-40" /><span className="text-[10px]">Photo</span></>}
                                </button>
                              )}
                            </div>
                            <LinkedTextarea value={sec.text} onChange={v => setNewPostSections(prev => prev.map(s => s.id === sec.id ? {...s, text: v} : s))} placeholder="Légende ou texte de la section…" rows={4} className="flex-1" textareaClassName="resize-none" autoCapitalize="sentences" capitalizeOnBlur />
                          </div>
                        </div>
                      ))}

                      {/* Footer: add section + actions */}
                      {(() => {
                        const countW = (t: string) => t.trim() ? t.trim().split(/\s+/).length : 0;
                        const guideWc = countW(newPostIntro) + countW(newPostBody) + newPostSections.reduce((a, s) => a + countW(s.text), 0);
                        const overLimit = guideWc > 600;
                        return (
                          <div className="space-y-0">
                            <div className="px-4 pt-2 pb-1 flex items-center gap-2">
                              <div className="flex-1 h-1.5 rounded-full bg-border overflow-hidden">
                                <div className={`h-full rounded-full transition-all ${overLimit ? 'bg-destructive' : guideWc > 480 ? 'bg-amber-400' : 'bg-green-500'}`}
                                  style={{ width: `${Math.min(100, (guideWc / 600) * 100)}%` }} />
                              </div>
                              <span className={`text-[11px] tabular-nums font-medium flex-shrink-0 ${overLimit ? 'text-destructive' : guideWc > 480 ? 'text-amber-500' : 'text-muted-foreground'}`}>
                                {guideWc} / 600 mots
                              </span>
                            </div>
                            <div className="flex items-center justify-between px-4 py-3 bg-muted/20">
                              {newPostSections.length < 8 ? (
                                <button type="button"
                                  onClick={() => setNewPostSections(prev => [...prev, {id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, image: '', text: ''}])}
                                  className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors">
                                  <Plus className="w-3.5 h-3.5" />Ajouter une section photo + texte
                                </button>
                              ) : <span />}
                              <div className="flex gap-2">
                                <button type="button" onClick={() => { setAddingPost(null); setEditingPostId(null); }} className="px-4 py-2 rounded-lg text-sm text-muted-foreground hover:bg-muted transition-colors focus:outline-none">Annuler</button>
                                <button type="button" disabled={!newPostTitle.trim() || savingPosts === 'guide' || overLimit}
                                  onClick={async () => {
                                    setSavingPosts('guide');
                                    try {
                                      const postObj = {
                                        title: newPostTitle.trim(), coverImage: newPostImage,
                                        intro: newPostIntro.trim(), body: newPostBody.trim(),
                                        sections: newPostSections.filter(s => s.image || s.text.trim()),
                                        seoTitle: newPostSeoTitle.trim() || undefined,
                                        seoDescription: newPostSeoDescription.trim() || undefined,
                                      };
                                      if (editingPostId) {
                                        await customFetch(`/api/dealers/${dealerId}/posts/${editingPostId}`, { method: 'PATCH', body: JSON.stringify(postObj) });
                                      } else {
                                        await customFetch(`/api/dealers/${dealerId}/posts`, { method: 'POST', body: JSON.stringify({ kind: 'guide', ...postObj }) });
                                      }
                                      refetchGuidePosts();
                                      toast({ title: 'Enregistré ✓' });
                                    } catch (err: any) { console.error('[guide publish]', err); toast({ title: 'Erreur', description: err?.message ?? 'Erreur inconnue', variant: 'destructive' }); }
                                    setSavingPosts(null);
                                    setAddingPost(null);
                                    setEditingPostId(null);
                                  }}
                                  className="flex items-center gap-1.5 px-5 py-2 bg-accent text-accent-foreground rounded-lg text-sm font-medium hover:bg-accent/90 disabled:opacity-50 focus:outline-none">
                                  {savingPosts === 'guide' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}{editingPostId ? 'Enregistrer' : 'Publier le guide'}
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  )}
                  {guidePosts.length === 0 && addingPost !== 'guide' ? (
                    <p className="text-sm text-muted-foreground text-center py-6 border border-dashed border-border rounded-xl">Aucun guide. Cliquez sur « Nouveau guide » pour commencer.</p>
                  ) : guidePosts.length > 0 && addingPost !== 'guide' ? (
                    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={async ({ active, over }) => {
                      if (!over || active.id === over.id) return;
                      const oldIdx = guidePosts.findIndex(p => p.id === active.id);
                      const newIdx = guidePosts.findIndex(p => p.id === over.id);
                      if (oldIdx < 0 || newIdx < 0) return;
                      const reordered = arrayMove(guidePosts, oldIdx, newIdx);
                      qc.setQueryData(['dealerPosts', dealerId, 'guide'], reordered);
                      try {
                        await customFetch(`/api/dealers/${dealerId}/posts/reorder`, { method: 'PATCH', body: JSON.stringify({ kind: 'guide', order: reordered.map((p: any) => p.id) }) });
                      } catch { toast({ title: 'Erreur', variant: 'destructive' }); refetchGuidePosts(); }
                    }}>
                      <SortableContext items={guidePosts.map(p => p.id)} strategy={verticalListSortingStrategy}>
                        <div className="space-y-2">
                          {guidePosts.map(post => (
                            <SortablePostRow key={post.id} post={post} kind="guide"
                              onEdit={() => {
                                setNewPostTitle(post.title);
                                setNewPostImage(post.coverImage ?? '');
                                setNewPostIntro(post.intro ?? '');
                                setNewPostBody(post.body ?? '');
                                setNewPostSections(post.sections ?? []);
                                setNewPostSeoTitle(post.seoTitle ?? '');
                                setNewPostSeoDescription(post.seoDescription ?? '');
                                setEditingPostId(post.id);
                                setAddingPost('guide');
                              }}
                              onDelete={async () => {
                                try {
                                  await customFetch(`/api/dealers/${dealerId}/posts/${post.id}`, { method: 'DELETE' });
                                  refetchGuidePosts();
                                } catch { toast({ title: 'Erreur', variant: 'destructive' }); }
                              }}
                            />
                          ))}
                        </div>
                      </SortableContext>
                    </DndContext>
                  ) : null}
                  {/* ── Blocs complémentaires (guide) ── */}
                  <div className="border-t border-border/60 pt-4 space-y-3">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <p className="text-sm font-medium flex items-center gap-2">
                        <LayoutDashboard className="w-4 h-4 text-muted-foreground" />Blocs complémentaires
                      </p>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button type="button" onClick={addGuideInfoCard}
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-border text-xs text-muted-foreground hover:bg-muted hover:text-foreground transition-colors focus:outline-none">
                          <Plus className="w-3.5 h-3.5" />Ajouter un bloc
                        </button>
                        <button type="button" onClick={addGuideFaq}
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-border text-xs text-muted-foreground hover:bg-muted hover:text-foreground transition-colors focus:outline-none">
                          <HelpCircle className="w-3.5 h-3.5" />Q&amp;A
                        </button>
                        <button type="button" onClick={addGuideDivider}
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-border text-xs text-muted-foreground hover:bg-muted hover:text-foreground transition-colors focus:outline-none">
                          <Minus className="w-3.5 h-3.5" />Séparateur
                        </button>
                      </div>
                    </div>
                    {guideInfoCards.length === 0 && (
                      <p className="text-xs text-muted-foreground italic">Aucun bloc. Ils s'afficheront sous les guides publiés.</p>
                    )}
                    <CardOrderPanel cards={guideInfoCards} onDragEnd={handleGuideInfoCardDragEnd} />
                    <div>
                      <div>
                        <div className="space-y-2">
                          {guideInfoCards.map((card) => (
                            <div key={card._id}>
                              {card.size === 'divider' ? (
                                <div className="flex items-center gap-2 py-1.5 px-1">
                                  <div className="flex-1 h-px bg-border" />
                                  <span className="text-[10px] text-muted-foreground shrink-0 select-none">Séparateur</span>
                                  <div className="flex-1 h-px bg-border" />
                                  <button type="button" onClick={() => removeGuideInfoCard(card._id)}
                                    className="w-6 h-6 flex items-center justify-center rounded text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors focus:outline-none shrink-0">
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ) : (
                              <div className="flex gap-2 items-start bg-card border border-border rounded-xl p-3">
                                <div className="flex-1 min-w-0 space-y-1.5">
                                  {(card.size as string) !== 'divider' && (
                                    <SectionTitleFields card={card} sizeOptions={INFO_TITLE_SIZES}
                                      update={(field, value) => updateGuideInfoCard(card._id, field, value)} />
                                  )}
                                  {card.size === 'faq' ? (
                                    <div className="space-y-2">
                                      <Input value={card.title} onChange={e => updateGuideInfoCard(card._id, 'title', e.target.value)} autoCapitalize="sentences" spellCheck={true} autoCorrect="on" placeholder="Question" className="text-sm h-8" />
                                      <textarea value={card.text} onChange={e => updateGuideInfoCard(card._id, 'text', e.target.value)} autoCapitalize="sentences" spellCheck autoCorrect="on" placeholder="Réponse" rows={3} className="w-full text-sm rounded-md border border-input bg-background px-3 py-1.5 resize-none focus:outline-none focus:ring-1 focus:ring-ring" />
                                      <div className="flex items-center gap-3 flex-wrap pt-0.5">
                                        <label className="flex items-center gap-1.5 cursor-pointer"><span className="text-[10px] text-muted-foreground shrink-0">Fond :</span><div className="relative w-6 h-6 rounded-md border border-border overflow-hidden"><div className="absolute inset-0" style={{ backgroundColor: card.bgColor || '#ffffff' }} /><input type="color" value={card.bgColor || '#ffffff'} onChange={e => updateGuideInfoCard(card._id, 'bgColor', e.target.value)} className="absolute inset-0 opacity-0 w-full h-full cursor-pointer" /></div></label>
                                        <label className="flex items-center gap-1.5 cursor-pointer"><span className="text-[10px] text-muted-foreground shrink-0">Flèche :</span><div className="relative w-6 h-6 rounded-md border border-border overflow-hidden"><div className="absolute inset-0" style={{ backgroundColor: card.faqTextColor || '#374151' }} /><input type="color" value={card.faqTextColor || '#374151'} onChange={e => updateGuideInfoCard(card._id, 'faqTextColor', e.target.value)} className="absolute inset-0 opacity-0 w-full h-full cursor-pointer" /></div></label>
                                        <label className="flex items-center gap-1.5 cursor-pointer"><span className="text-[10px] text-muted-foreground shrink-0">Question :</span><div className="relative w-6 h-6 rounded-md border border-border overflow-hidden"><div className="absolute inset-0" style={{ backgroundColor: card.faqTitleColor || '#111827' }} /><input type="color" value={card.faqTitleColor || '#111827'} onChange={e => updateGuideInfoCard(card._id, 'faqTitleColor', e.target.value)} className="absolute inset-0 opacity-0 w-full h-full cursor-pointer" /></div></label>
                                        <label className="flex items-center gap-1.5 cursor-pointer"><span className="text-[10px] text-muted-foreground shrink-0">Réponse :</span><div className="relative w-6 h-6 rounded-md border border-border overflow-hidden"><div className="absolute inset-0" style={{ backgroundColor: card.faqBodyColor || '#374151' }} /><input type="color" value={card.faqBodyColor || '#374151'} onChange={e => updateGuideInfoCard(card._id, 'faqBodyColor', e.target.value)} className="absolute inset-0 opacity-0 w-full h-full cursor-pointer" /></div></label>
                                        <label className="flex items-center gap-1.5"><span className="text-[10px] text-muted-foreground shrink-0">Police :</span><select value={card.textFont || ''} onChange={e => { updateGuideInfoCard(card._id, 'textFont', e.target.value); updateGuideInfoCard(card._id, 'titleFont', e.target.value); }} className="h-6 px-1 rounded border border-border bg-background text-[10px] text-foreground focus:outline-none focus:ring-1 focus:ring-ring"><option value="">Défaut</option><option value="serif">Serif</option><option value="monospace">Mono</option><option value="cursive">Déco</option></select></label>
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="space-y-1.5">
                                      <Input value={card.title} onChange={e => updateGuideInfoCard(card._id, 'title', e.target.value)} autoCapitalize="sentences" spellCheck={true} autoCorrect="on" placeholder="Titre" className="text-sm h-8" />
                                      <div className="flex items-center gap-1.5">
                                        <SectionTitleIconPicker value={(card as any).subtitleIcon || ''} onChange={v => updateGuideInfoCard(card._id, 'subtitleIcon', v)} />
                                        <Input value={card.subtitle} onChange={e => updateGuideInfoCard(card._id, 'subtitle', e.target.value)} autoCapitalize="sentences" spellCheck={true} autoCorrect="on" placeholder="Sous-titre (optionnel)" className="text-sm h-8 flex-1" />
                                      </div>
                                      <textarea value={card.text} onChange={e => updateGuideInfoCard(card._id, 'text', e.target.value)} autoCapitalize="sentences" spellCheck autoCorrect="on" placeholder="Description" rows={2} className="w-full text-sm rounded-md border border-input bg-background px-3 py-1.5 resize-none focus:outline-none focus:ring-1 focus:ring-ring" />
                                      <div className="flex items-center gap-2 flex-wrap">
                                        <input {...proseProps} type="text" value={card.cta} onChange={e => updateGuideInfoCard(card._id, 'cta', e.target.value)} placeholder="Bouton (opt.)" className="h-7 px-2 rounded border border-border bg-background text-xs focus:outline-none focus:ring-1 focus:ring-ring flex-1 min-w-0" />
                                        <input {...plainProps} type="text" value={card.ctaUrl} onChange={e => updateGuideInfoCard(card._id, 'ctaUrl', e.target.value)} placeholder="URL" className="h-7 px-2 rounded border border-border bg-background text-xs focus:outline-none focus:ring-1 focus:ring-ring flex-1 min-w-0" />
                                      </div>
                                    </div>
                                  )}
                                  <div className="flex gap-1 flex-wrap pt-0.5">
                                    {([['sm','Compacte'],['lg','Grande'],['banner-md','Bannière M'],['banner','Bannière'],['vertical-lg','Verticale G'],['vertical-md','Verticale M'],['cta-strip','Bandeau CTA'],['testimonial','Témoignage'],['team-member','Équipe'],['faq','Q&A']] as [InfoCard['size'],string][]).map(([s,lbl]) => (
                                      <button key={s as string} type="button" onClick={() => updateGuideInfoCard(card._id, 'size', s as string)}
                                        className={`px-2 py-0.5 rounded text-[11px] font-medium border transition-colors focus:outline-none ${card.size === s ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:bg-muted'}`}>{lbl}</button>
                                    ))}
                                  </div>
                                  <div className="space-y-1 pt-0.5">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <label className="flex items-center gap-1.5 cursor-pointer mr-1"><input type="checkbox" checked={!!card.shadow} onChange={e => updateGuideInfoCard(card._id, 'shadow', e.target.checked)} className="w-3.5 h-3.5 accent-accent" /><span className="text-[11px] text-muted-foreground">Ombre</span></label>
                                    </div>
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="text-[10px] text-muted-foreground shrink-0 w-8">Titre :</span>
                                      <select value={(card as any).titleFont || ''} onChange={e => updateGuideInfoCard(card._id, 'titleFont', e.target.value)} className="h-6 px-1 rounded border border-border bg-background text-[10px] text-foreground focus:outline-none focus:ring-1 focus:ring-ring"><option value="">Police</option><option value="serif">Serif</option><option value="monospace">Mono</option><option value="cursive">Déco</option></select>
                                      <select value={card.titleSize || ''} onChange={e => updateGuideInfoCard(card._id, 'titleSize', e.target.value)} className="h-6 px-1 rounded border border-border bg-background text-[10px] text-foreground focus:outline-none focus:ring-1 focus:ring-ring">{INFO_TITLE_SIZES.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
                                      <button type="button" onClick={() => { const v=(card as any).titleBold; updateGuideInfoCard(card._id,'titleBold', v===undefined?true:v===true?false:undefined); }} className={`h-6 px-1.5 rounded border text-[10px] font-bold transition-colors focus:outline-none ${(card as any).titleBold===true?'bg-foreground text-background border-foreground':(card as any).titleBold===false?'border-border text-muted-foreground/50':'border-dashed border-border/60 text-muted-foreground/60 hover:bg-muted'}`}>B</button>
                                      <button type="button" onClick={() => { const v=(card as any).titleItalic; updateGuideInfoCard(card._id,'titleItalic', v===undefined?true:v===true?false:undefined); }} className={`h-6 px-1.5 rounded border text-[10px] italic transition-colors focus:outline-none ${(card as any).titleItalic===true?'bg-foreground text-background border-foreground':(card as any).titleItalic===false?'border-border text-muted-foreground/50':'border-dashed border-border/60 text-muted-foreground/60 hover:bg-muted'}`}>I</button>
                                      <button type="button" onClick={() => { const v=(card as any).titleCaps; updateGuideInfoCard(card._id,'titleCaps', v===undefined?true:v===true?false:undefined); }} className={`h-6 px-1.5 rounded border text-[10px] tracking-widest transition-colors focus:outline-none ${(card as any).titleCaps===true?'bg-foreground text-background border-foreground':(card as any).titleCaps===false?'border-border text-muted-foreground/50':'border-dashed border-border/60 text-muted-foreground/60 hover:bg-muted'}`}>C</button>
                                    </div>
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="text-[10px] text-muted-foreground shrink-0 w-8">Texte :</span>
                                      <select value={(card as any).textFont || ''} onChange={e => updateGuideInfoCard(card._id, 'textFont', e.target.value)} className="h-6 px-1 rounded border border-border bg-background text-[10px] text-foreground focus:outline-none focus:ring-1 focus:ring-ring"><option value="">Police</option><option value="serif">Serif</option><option value="monospace">Mono</option><option value="cursive">Déco</option></select>
                                      <select value={card.textSize || ''} onChange={e => updateGuideInfoCard(card._id, 'textSize', e.target.value)} className="h-6 px-1 rounded border border-border bg-background text-[10px] text-foreground focus:outline-none focus:ring-1 focus:ring-ring">{INFO_TEXT_SIZES.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
                                    </div>
                                  </div>
                                </div>
                                <button type="button" onClick={() => removeGuideInfoCard(card._id)}
                                  className="flex-shrink-0 w-8 h-8 flex items-center justify-center rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors focus:outline-none">
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                    {guideInfoCards.length > 0 && (
                      <button type="button" onClick={() => saveGuideInfoCards(guideInfoCards)} disabled={savingGuideCards}
                        className="flex items-center gap-1.5 px-4 py-2 bg-accent text-accent-foreground rounded-lg text-sm font-medium hover:bg-accent/90 disabled:opacity-50 focus:outline-none">
                        {savingGuideCards ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                        Enregistrer les blocs
                      </button>
                    )}
                  </div>
                  <PageBottomSectionsEditor dealerId={dealerId} pageKey="guide" displayOptions={dealer?.displayOptions} />
                </div>
              )}

            </SortablePageWrapper>
          ))}
            </div>
          </SortableContext>
        </DndContext>

      </div>

      {/* Custom pages */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-lg font-bold flex items-center gap-2">
              <LayoutDashboard className="w-4 h-4 text-muted-foreground" />Pages personnalisées
            </h2>
            <p className="text-sm text-muted-foreground mt-0.5">Créez des pages supplémentaires visibles dans les onglets de votre vitrine.</p>
          </div>
          {!creatingType && (
            <div className="flex gap-2 flex-shrink-0">
              <button onClick={() => { setCreatingType('info'); setNewTitle(''); setNewContent(''); }}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border bg-card text-sm font-medium hover:bg-muted transition-colors focus:outline-none">
                <Plus className="w-3.5 h-3.5" />Page d'info
              </button>
              <button onClick={() => { setCreatingType('tag'); setNewTitle(''); setNewContent(''); setNewTagLabels([]); }}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-accent text-accent-foreground text-sm font-medium hover:bg-accent/90 transition-colors focus:outline-none">
                <Plus className="w-3.5 h-3.5" />Page offre
              </button>
            </div>
          )}
        </div>

        {/* New page form */}
        {creatingType === 'info' && (
          <div className="mb-4">
            <InfoPageBlockEditor
              dealerId={dealerId}
              onSaved={() => setCreatingType(null)}
              onCancel={() => setCreatingType(null)}
              displayOptions={dealer?.displayOptions}
              primaryColor={(dealer as any)?.primaryColor}
            />
          </div>
        )}

        {creatingType === 'tag' && (
          <div className="bg-card border border-accent/30 rounded-2xl p-4 mb-4 space-y-3">
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-0.5">Nouvelle page offre</p>
              <p className="text-xs text-muted-foreground">Crée un onglet spécial sur votre vitrine où les acheteurs voient les annonces marquées avec cette étiquette.</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground font-medium mb-1.5">Nom de la page <span className="font-normal">(onglet affiché)</span></p>
              <Input value={newTitle} onChange={e => setNewTitle(e.target.value)} placeholder="Ex : Offre de la semaine, Nouveautés, Promo…" autoFocus autoCapitalize="sentences" className="text-sm" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground font-medium mb-1.5">Étiquettes associées <span className="font-normal">(sélectionnez une ou plusieurs)</span></p>
              {storefrontLabels.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {storefrontLabels.map(label => {
                    const selected = newTagLabels.includes(label);
                    return (
                      <button
                        key={label}
                        type="button"
                        onClick={() => setNewTagLabels(selected ? newTagLabels.filter(l => l !== label) : [...newTagLabels, label])}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-sm font-medium transition-all focus:outline-none ${
                          selected
                            ? 'bg-accent text-accent-foreground border-accent'
                            : 'border-border text-muted-foreground hover:border-accent/50 hover:text-foreground'
                        }`}
                      >
                        {selected && <Check className="w-3 h-3" />}
                        {label}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground italic py-1">
                  Aucun label défini. Les labels s'ajoutent lors de la création ou modification d'une annonce.
                </p>
              )}
              {newTagLabels.length > 0 && (
                <p className="text-[11px] text-muted-foreground mt-1.5">
                  {newTagLabels.length === 1 ? 'Étiquette sélectionnée' : 'Étiquettes sélectionnées'} : <span className="font-medium text-accent">{newTagLabels.join(', ')}</span>
                </p>
              )}
            </div>
            <div>
              <p className="text-xs text-muted-foreground font-medium mb-1.5">Description <span className="font-normal">(optionnel)</span></p>
              <Textarea value={newContent} onChange={e => setNewContent(e.target.value)} placeholder="Ex : Découvrez nos meilleures offres du moment…" rows={3} className="text-sm" autoCapitalize="sentences" />
            </div>
            <div className="flex gap-2">
              <button onClick={createPage} disabled={savingNew || !newTitle.trim()}
                className="flex items-center gap-1.5 px-4 py-2 bg-accent text-accent-foreground rounded-lg text-sm font-medium hover:bg-accent/90 disabled:opacity-50 focus:outline-none">
                {savingNew ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}Créer la page offre
              </button>
              <button onClick={() => setCreatingType(null)} className="px-4 py-2 rounded-lg text-sm text-muted-foreground hover:bg-muted transition-colors focus:outline-none">Annuler</button>
            </div>
          </div>
        )}

        {/* Page list */}
        {isLoading ? (
          <div className="space-y-3">{[1,2].map(i => <div key={i} className="h-16 bg-muted animate-pulse rounded-2xl" />)}</div>
        ) : pagesData.length === 0 && !creatingType ? (
          <div className="border border-dashed border-border rounded-2xl p-8 text-center text-muted-foreground">
            <LayoutDashboard className="w-8 h-8 mx-auto mb-2 opacity-25" />
            <p className="text-sm">Aucune page personnalisée. Cliquez sur « Ajouter » pour en créer une.</p>
          </div>
        ) : (
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleCustomDragEnd}>
            <SortableContext items={customOrder} strategy={verticalListSortingStrategy}>
              <div className="space-y-3">
                {orderedCustomPages.map((p: any) => {
                  if (editingId === p.id) {
                    const isTagPage = (() => { try { return JSON.parse(p.content || '{}')['__tagPage'] === true; } catch { return false; } })();
                    if (!isTagPage) {
                      return (
                        <InfoPageBlockEditor key={p.id} pageId={p.id} dealerId={dealerId} pageTitle={editTitle} initialContent={p.content ?? ''}
                          onSaved={() => setEditingId(null)} onCancel={() => setEditingId(null)}
                          displayOptions={dealer?.displayOptions} primaryColor={(dealer as any)?.primaryColor} />
                      );
                    }
                    return (
                      <div key={p.id} className="bg-card border border-accent/30 rounded-2xl p-4 space-y-3">
                        <Input value={editTitle} onChange={e => setEditTitle(e.target.value)} autoFocus autoCapitalize="sentences" className="text-sm font-medium" />
                        <Textarea value={editContent} onChange={e => setEditContent(e.target.value)} rows={5} placeholder="Contenu de la page…" className="text-sm" autoCapitalize="sentences" />
                        <div className="flex gap-2">
                          <button onClick={savePage} disabled={savingEdit || !editTitle.trim()}
                            className="flex items-center gap-1.5 px-4 py-2 bg-accent text-accent-foreground rounded-lg text-sm font-medium hover:bg-accent/90 disabled:opacity-50 focus:outline-none">
                            {savingEdit ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}Enregistrer
                          </button>
                          <button onClick={() => setEditingId(null)} className="px-4 py-2 rounded-lg text-sm text-muted-foreground hover:bg-muted transition-colors focus:outline-none">Annuler</button>
                        </div>
                      </div>
                    );
                  }
                  return (
                    <SortablePageWrapper id={p.id} key={p.id}>
                      <div className="flex items-start justify-between gap-3 p-4 rounded-2xl border border-border bg-card">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold capitalize">{p.title}</p>
                          {getPagePreview(p) && <p className="text-xs text-muted-foreground mt-0.5 truncate">{getPagePreview(p)}</p>}
                          <a href={`/dealers/${dealerId}?tab=${p.slug}`} target="_blank" rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-accent mt-1 hover:underline">
                            <ExternalLink className="w-3 h-3" />Voir sur la vitrine
                          </a>
                        </div>
                        <div className="flex items-center gap-1 flex-shrink-0">
                          <button onClick={() => startEdit(p)} className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground transition-colors focus:outline-none">
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button onClick={() => { if (window.confirm(`Supprimer la page "${p.title}" ? Cette action est irréversible.`)) deletePage(p.id, p.slug); }} className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors focus:outline-none">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                      <PageBottomSectionsEditor dealerId={dealerId} pageKey={p.slug} displayOptions={dealer?.displayOptions} />
                    </SortablePageWrapper>
                  );
                })}
              </div>
            </SortableContext>
          </DndContext>
        )}
      </div>

      {/* ── Liens dans le footer ── */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-lg font-bold flex items-center gap-2">
              <Link2 className="w-4 h-4 text-muted-foreground" />Liens dans le footer
            </h2>
            <p className="text-sm text-muted-foreground mt-0.5">Ajoutez des colonnes de liens personnalisés dans le footer de votre vitrine.</p>
          </div>
        </div>

        <div className="space-y-4">
          {footerSections.map((section, sIdx) => (
            <div key={section.id} className="bg-card border border-border rounded-2xl p-4 space-y-3">
              {/* Section title + delete */}
              <div className="flex items-center gap-2">
                <input {...proseProps}
                  value={section.title}
                  onChange={e => setFooterSections(prev => prev.map((s, i) => i === sIdx ? { ...s, title: e.target.value } : s))}
                  placeholder="Titre de la colonne (ex : Nos services)"
                  className="flex-1 px-3 py-2 text-sm font-semibold rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-accent"
                />
                <button
                  type="button"
                  onClick={() => setFooterSections(prev => prev.filter((_, i) => i !== sIdx))}
                  className="w-8 h-8 flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-lg transition-colors flex-shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              {/* Link rows */}
              <div className="space-y-2 pl-1">
                {section.links.map((link, lIdx) => (
                  <div key={link.id} className="flex items-center gap-2">
                    <input {...proseProps}
                      value={link.label}
                      onChange={e => setFooterSections(prev => prev.map((s, si) => si !== sIdx ? s : {
                        ...s, links: s.links.map((l, li) => li === lIdx ? { ...l, label: e.target.value } : l)
                      }))}
                      placeholder="Label"
                      className="w-32 flex-shrink-0 px-3 py-1.5 text-sm rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-accent"
                    />
                    <input {...plainProps}
                      value={link.url}
                      onChange={e => setFooterSections(prev => prev.map((s, si) => si !== sIdx ? s : {
                        ...s, links: s.links.map((l, li) => li === lIdx ? { ...l, url: e.target.value } : l)
                      }))}
                      placeholder="https://..."
                      className="flex-1 px-3 py-1.5 text-sm rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-accent"
                    />
                    <button
                      type="button"
                      onClick={() => setFooterSections(prev => prev.map((s, si) => si !== sIdx ? s : {
                        ...s, links: s.links.filter((_, li) => li !== lIdx)
                      }))}
                      className="w-7 h-7 flex items-center justify-center text-muted-foreground hover:text-destructive rounded-lg flex-shrink-0 transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => setFooterSections(prev => prev.map((s, i) => i !== sIdx ? s : {
                    ...s, links: [...s.links, { id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, label: '', url: '' }]
                  }))}
                  className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors pt-1"
                >
                  <Plus className="w-3.5 h-3.5" />Ajouter un lien
                </button>
              </div>
            </div>
          ))}

          <button
            type="button"
            onClick={() => setFooterSections(prev => {
            const isFirst = prev.length === 0;
            return [...prev, {
              id:    `${Date.now()}-${Math.random().toString(36).slice(2)}`,
              title: isFirst ? 'Informations utiles' : '',
              links: isFirst ? [{ id: `${Date.now() + 1}-${Math.random().toString(36).slice(2)}`, label: 'Blog', url: '?tab=blog' }] : [],
            }];
          })}
            className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground border border-dashed border-border rounded-xl px-4 py-3 w-full hover:border-accent/50 transition-colors"
          >
            <Plus className="w-4 h-4" />Ajouter une colonne footer
          </button>

          {footerSections.length > 0 && (
            <div className="flex justify-end">
              <button
                type="button"
                disabled={savingFooter}
                onClick={() => saveFooterSections(footerSections)}
                className="flex items-center gap-1.5 px-4 py-2 bg-accent text-accent-foreground rounded-lg text-sm font-medium hover:bg-accent/90 disabled:opacity-50 focus:outline-none"
              >
                {savingFooter ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                Enregistrer le footer
              </button>
            </div>
          )}
        </div>
      </div>

    </div>
  );
}

// ── Sidebar nav items ─────────────────────────────────────────────────────────

type Section = 'vitrine' | 'logo' | 'pages' | 'content' | 'profil' | 'domaine' | 'seo' | 'admin' | 'annonces' | 'rendez-vous' | 'leads' | 'stats' | 'avis' | 'membres' | 'forfait' | 'marketplace';

const NAV_ITEMS: { id: Section; label: string; icon: React.ElementType; adminOnly?: boolean; badge?: boolean; leadsBadge?: boolean }[] = [
  // Activité — operational sections
  { id: 'annonces',    label: 'Annonces',         icon: Car },
  { id: 'stats',       label: 'Statistiques',     icon: BarChart2 },
  { id: 'rendez-vous', label: 'Rendez-vous',      icon: CalendarCheck, badge: true },
  { id: 'leads',       label: 'Leads',            icon: MessageCircle, leadsBadge: true },
  { id: 'avis',        label: 'Avis clients',     icon: Star },
  { id: 'marketplace', label: 'Place de marché',  icon: Building2 },
  // Vitrine — storefront configuration
  { id: 'profil',      label: 'Profil',           icon: User },
  { id: 'vitrine',     label: 'Vitrine hero',     icon: Image },
  { id: 'logo',        label: 'Logo et thème',    icon: Palette },
  { id: 'pages',       label: 'Pages',            icon: LayoutDashboard },
  { id: 'content',     label: 'Contenu',          icon: Newspaper },
  { id: 'domaine',     label: 'Domaine',          icon: Globe },
  { id: 'seo',         label: 'SEO',              icon: Search },
  // Équipe / Abonnement
  { id: 'membres',     label: 'Membres',          icon: Users },
  { id: 'forfait',     label: 'Forfait',          icon: CreditCard },
  { id: 'admin',       label: 'Administration',   icon: ShieldCheck, adminOnly: true },
];

// Sections that belong under the "Vitrine" collapsible group
const SETTINGS_SECTIONS: Section[] = ['profil', 'vitrine', 'logo', 'pages', 'content', 'domaine', 'seo'];
// Operational sections shown under the "Activité" category
const ACTIVITY_SECTIONS: Section[] = ['annonces', 'stats', 'rendez-vous', 'leads', 'avis', 'marketplace'];
// Team / subscription categories
const TEAM_SECTIONS: Section[] = ['membres'];
const SUBSCRIPTION_SECTIONS: Section[] = ['forfait'];

// ── Content Management section ────────────────────────────────────────────────
// Time-based: keep content published within the last N days; older posts are deleted.
const RETENTION_OPTIONS = [
  { value: 'never', label: 'Aucune limite de durée' },
  { value: '30d',   label: 'Garder les 30 derniers jours seulement' },
  { value: '90d',   label: 'Garder les 3 derniers mois seulement' },
  { value: '180d',  label: 'Garder les 6 derniers mois seulement' },
  { value: '365d',  label: 'Garder la dernière année seulement' },
] as const;

// Count-based: keep only the N most recent posts of each type.
const COUNT_OPTIONS = [
  { value: '0',  label: 'Aucune limite de nombre' },
  { value: '5',  label: 'Garder les 5 plus récents' },
  { value: '10', label: 'Garder les 10 plus récents' },
  { value: '20', label: 'Garder les 20 plus récents' },
  { value: '50', label: 'Garder les 50 plus récents' },
] as const;

type RetentionValue  = typeof RETENTION_OPTIONS[number]['value'];
type CountValue      = typeof COUNT_OPTIONS[number]['value'];

function retentionDays(val: RetentionValue): number | null {
  if (val === 'never') return null;
  return parseInt(val, 10);
}

function ContentSection({ dealerId, dealer }: { dealerId: number; dealer: any }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [deleting, setDeleting]           = React.useState<string | null>(null);
  const [savingTime,  setSavingTime]      = React.useState(false);
  const [savingBlogC, setSavingBlogC]     = React.useState(false);
  const [savingGuideC, setSavingGuideC]   = React.useState(false);
  const autoCleanedRef = React.useRef(false);

  const parseOpts = React.useCallback(
    () => latestDispOptsRaw(dealer?.displayOptions),
    [dealer?.displayOptions],
  );

  const opts = React.useMemo(parseOpts, [parseOpts]);

  // Posts sorted newest-first (used for count-based trimming)
  const blogPosts:  any[] = React.useMemo(
    () => (Array.isArray(opts.blogPosts)  ? [...opts.blogPosts]  : []).sort((a: any, b: any) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [opts],
  );
  const guidePosts: any[] = React.useMemo(
    () => (Array.isArray(opts.guidePosts) ? [...opts.guidePosts] : []).sort((a: any, b: any) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [opts],
  );

  const allPosts = React.useMemo(() => [
    ...blogPosts.map(p  => ({ ...p, _type: 'blog'  as const })),
    ...guidePosts.map(p => ({ ...p, _type: 'guide' as const })),
  ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()), [blogPosts, guidePosts]);

  const retention:   RetentionValue = (opts.contentRetention   as RetentionValue) ?? '365d';
  const blogCount:   CountValue     = (opts.blogRetentionCount  as CountValue)     ?? '0';
  const guideCount:  CountValue     = (opts.guideRetentionCount as CountValue)     ?? '0';

  /* ── auto-clean on mount: apply both time and count rules ── */
  React.useEffect(() => {
    if (autoCleanedRef.current) return;

    // time-based: delete posts older than N days
    const days   = retentionDays(retention);
    const cutoff = days !== null ? Date.now() - days * 86_400_000 : null;

    // count-based: keep only the N most recent (already sorted newest-first)
    const maxBlog  = parseInt(blogCount,  10);
    const maxGuide = parseInt(guideCount, 10);

    const keepBlog  = cutoff !== null
      ? blogPosts.filter(p => new Date(p.createdAt).getTime() >= cutoff)
      : [...blogPosts];
    const keepGuide = cutoff !== null
      ? guidePosts.filter(p => new Date(p.createdAt).getTime() >= cutoff)
      : [...guidePosts];

    const newBlog  = maxBlog  > 0 ? keepBlog.slice(0,  maxBlog)  : keepBlog;
    const newGuide = maxGuide > 0 ? keepGuide.slice(0, maxGuide) : keepGuide;

    const removed = (blogPosts.length - newBlog.length) + (guidePosts.length - newGuide.length);
    if (removed === 0) return;

    autoCleanedRef.current = true;
    const cur = parseOpts();
    const _nAC = JSON.stringify({ ...cur, blogPosts: newBlog, guidePosts: newGuide });
    const _uAC = (old: any) => old ? { ...old, displayOptions: _nAC } : old;
    qc.setQueryData(['/api/dealers/my'], _uAC);
    qc.setQueryData([`/api/dealers/${dealerId}`], _uAC);
    queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, {
      method: 'PATCH',
      body: JSON.stringify({ displayOptions: _nAC }),
    })).then(() => {
      toast({ title: `${removed} contenu${removed > 1 ? 's' : ''} supprimé${removed > 1 ? 's' : ''} automatiquement` });
    }).catch(() => { autoCleanedRef.current = false; });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ── delete single post ── */
  const deletePost = async (id: string, type: 'blog' | 'guide') => {
    setDeleting(id);
    try {
      const cur = parseOpts();
      const key = type === 'blog' ? 'blogPosts' : 'guidePosts';
      const updated = (Array.isArray(cur[key]) ? cur[key] : []).filter((p: any) => p.id !== id);
      const _nDP = JSON.stringify({ ...cur, [key]: updated });
      const _uDP = (old: any) => old ? { ...old, displayOptions: _nDP } : old;
      qc.setQueryData(['/api/dealers/my'], _uDP);
      qc.setQueryData([`/api/dealers/${dealerId}`], _uDP);
      await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, {
        method: 'PATCH',
        body: JSON.stringify({ displayOptions: _nDP }),
      }));
      toast({ title: type === 'blog' ? 'Article supprimé ✓' : 'Guide supprimé ✓' });
    } catch {
      toast({ title: 'Erreur', description: 'Impossible de supprimer ce contenu.', variant: 'destructive' });
    } finally {
      setDeleting(null);
    }
  };

  /* ── save helpers ── */
  const patchOpts = async (patch: Record<string, unknown>, setSaving: (v: boolean) => void) => {
    setSaving(true);
    try {
      const cur = parseOpts();
      const _nPO = JSON.stringify({ ...cur, ...patch });
      const _uPO = (old: any) => old ? { ...old, displayOptions: _nPO } : old;
      qc.setQueryData(['/api/dealers/my'], _uPO);
      qc.setQueryData([`/api/dealers/${dealerId}`], _uPO);
      await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, {
        method: 'PATCH',
        body: JSON.stringify({ displayOptions: _nPO }),
      }));
      toast({ title: 'Paramètre enregistré ✓' });
    } catch {
      toast({ title: 'Erreur', description: 'Impossible de sauvegarder le paramètre.', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  /* ── derived stats ── */
  const newest = allPosts.length > 0 ? allPosts[0] : null;

  const fmtDate = (iso: string) => {
    try { return new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }); }
    catch { return '—'; }
  };

  /* shared select style */
  const selCls = "w-full text-sm border border-border rounded-lg px-3 py-2 bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50";

  return (
    <div className="space-y-6">

      {/* ── header ── */}
      <div>
        <h2 className="text-lg font-bold mb-1 flex items-center gap-2">
          <Newspaper className="w-4 h-4 text-muted-foreground" />Gestion du contenu
        </h2>
        <p className="text-sm text-muted-foreground">
          Vue d'ensemble de vos articles de blog et guides. Gardez votre contenu à jour pour maintenir
          un bon référencement Google.
        </p>
      </div>

      {/* ── stats cards ── */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'Total',       value: allPosts.length,   color: 'text-foreground' },
          { label: 'Blog',        value: blogPosts.length,  color: 'text-blue-600 dark:text-blue-400' },
          { label: 'Guides',      value: guidePosts.length, color: 'text-emerald-600 dark:text-emerald-400' },
          { label: 'Plus récent', value: newest ? fmtDate(newest.createdAt) : '—', color: 'text-foreground', small: true },
        ].map(({ label, value, color, small }) => (
          <div key={label} className="bg-card border border-border rounded-xl p-3">
            <p className="text-[11px] text-muted-foreground mb-1">{label}</p>
            <p className={`font-bold ${small ? 'text-sm' : 'text-2xl'} ${color}`}>{value}</p>
          </div>
        ))}
      </div>

      {/* ── retention settings ── */}
      <div className="bg-card border border-border rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-border/60 flex items-center gap-3">
          <Clock className="w-4 h-4 text-muted-foreground flex-shrink-0" />
          <div>
            <p className="text-sm font-semibold">Suppression automatique</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              Choisissez une règle : soit une durée maximale, soit des limites par nombre.
              Les deux options sont mutuellement exclusives.
            </p>
          </div>
        </div>

        {/* row 1 — time-based */}
        <div className="px-5 py-4 border-b border-border/60 grid grid-cols-1 sm:grid-cols-[1fr_auto_auto] items-center gap-3">
          <div>
            <p className="text-xs font-semibold text-foreground mb-1">① Durée maximale</p>
            <p className="text-[11px] text-muted-foreground">
              Tous les articles et guides publiés avant ce délai seront supprimés.
              {retention !== 'never' && <span className="ml-1 text-amber-600 dark:text-amber-400 font-medium">Active — les options par nombre sont désactivées.</span>}
            </p>
          </div>
          <select
            value={retention}
            onChange={e => patchOpts({ contentRetention: e.target.value }, setSavingTime)}
            disabled={savingTime}
            className={`${selCls} sm:w-72`}
          >
            {RETENTION_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          {savingTime && <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />}
        </div>

        {/* row 2 — blog count (disabled when time rule is active) */}
        {(() => {
          const locked = retention !== 'never';
          return (
            <div className={`px-5 py-4 border-b border-border/60 grid grid-cols-1 sm:grid-cols-[1fr_auto_auto] items-center gap-3 transition-opacity ${locked ? 'opacity-40 pointer-events-none select-none' : ''}`}>
              <div>
                <p className="text-xs font-semibold text-foreground mb-1">② Nombre maximal d'articles Blog</p>
                <p className="text-[11px] text-muted-foreground">
                  {locked
                    ? 'Désactivé — une règle de durée est déjà active.'
                    : `Seuls les N articles Blog les plus récents sont conservés (${blogPosts.length} actuellement).`}
                </p>
              </div>
              <select
                value={blogCount}
                onChange={e => patchOpts({ blogRetentionCount: e.target.value }, setSavingBlogC)}
                disabled={savingBlogC || locked}
                className={`${selCls} sm:w-72`}
              >
                {COUNT_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
              {savingBlogC && <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />}
            </div>
          );
        })()}

        {/* row 3 — guide count (disabled when time rule is active) */}
        {(() => {
          const locked = retention !== 'never';
          return (
            <div className={`px-5 py-4 grid grid-cols-1 sm:grid-cols-[1fr_auto_auto] items-center gap-3 transition-opacity ${locked ? 'opacity-40 pointer-events-none select-none' : ''}`}>
              <div>
                <p className="text-xs font-semibold text-foreground mb-1">③ Nombre maximal de Guides</p>
                <p className="text-[11px] text-muted-foreground">
                  {locked
                    ? 'Désactivé — une règle de durée est déjà active.'
                    : `Seuls les N guides les plus récents sont conservés (${guidePosts.length} actuellement).`}
                </p>
              </div>
              <select
                value={guideCount}
                onChange={e => patchOpts({ guideRetentionCount: e.target.value }, setSavingGuideC)}
                disabled={savingGuideC || locked}
                className={`${selCls} sm:w-72`}
              >
                {COUNT_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
              {savingGuideC && <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />}
            </div>
          );
        })()}
      </div>

      {/* ── posts list ── */}
      {allPosts.length === 0 ? (
        <div className="py-16 text-center text-muted-foreground border border-dashed border-border rounded-2xl">
          <Newspaper className="w-8 h-8 mx-auto mb-3 opacity-20" />
          <p className="text-sm font-medium">Aucun contenu publié.</p>
          <p className="text-xs mt-1 opacity-60">
            Vos articles de blog et guides apparaîtront ici une fois créés depuis la section Pages.
          </p>
        </div>
      ) : (
        <div className="bg-card border border-border rounded-2xl divide-y divide-border/60 overflow-hidden">
          {allPosts.map(post => (
            <div key={post.id} className="flex items-center gap-4 p-4">
              {post.coverImage ? (
                <img src={post.coverImage} alt="" className="w-14 h-10 object-cover rounded-lg flex-shrink-0" loading="lazy" />
              ) : (
                <div className="w-14 h-10 rounded-lg bg-muted flex items-center justify-center flex-shrink-0">
                  <FileText className="w-4 h-4 text-muted-foreground/40" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 mb-0.5">
                  <span className={`text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded-full ${post._type === 'blog' ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300' : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'}`}>
                    {post._type === 'blog' ? 'Blog' : 'Guide'}
                  </span>
                  <p className="text-xs text-muted-foreground">{fmtDate(post.createdAt)}</p>
                </div>
                <p className="text-sm font-semibold text-foreground leading-snug truncate">{post.title}</p>
                {post.intro && <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">{post.intro}</p>}
              </div>
              <button
                type="button"
                disabled={deleting === post.id}
                onClick={async () => {
                  if (!window.confirm(`Supprimer « ${post.title} » ?\n\nCette action est irréversible. Google retirera le contenu de son index lors de sa prochaine exploration.`)) return;
                  await deletePost(post.id, post._type);
                }}
                className="flex-shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-destructive border border-destructive/30 hover:bg-destructive hover:text-white transition-colors disabled:opacity-50 focus:outline-none"
              >
                {deleting === post.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                Supprimer
              </button>
            </div>
          ))}
        </div>
      )}

      {/* ── SEO note ── */}
      <div className="bg-muted/40 border border-border/60 rounded-xl p-4 flex gap-3">
        <Info className="w-4 h-4 text-muted-foreground flex-shrink-0 mt-0.5" />
        <p className="text-xs text-muted-foreground leading-relaxed">
          La suppression retire le contenu immédiatement de votre vitrine. Google le retirera de son index
          lors de sa prochaine exploration (24–72 h). Pour accélérer, utilisez{' '}
          <span className="font-medium text-foreground">Google Search Console → Suppressions d'URL</span>.
        </p>
      </div>
    </div>
  );
}

// ── Tab: Rendez-vous (dealer admin) ──────────────────────────────────────────
export function DealerRendezVous({ dealerId, sellerId, onPendingCount }: { dealerId: number; sellerId?: number; onPendingCount?: (n: number) => void }) {
  const { toast } = useToast();
  const [bookings, setBookings] = React.useState<any[]>([]);
  const [loading, setLoading]   = React.useState(true);
  const [updating, setUpdating] = React.useState<number | null>(null);

  React.useEffect(() => {
    customFetch('/api/bookings/my')
      .then((data: any) => {
        // Show only bookings for this dealer (dealerId match or sellerId match)
        const filtered = data.filter((b: any) =>
          (b.dealerId === dealerId) || (b.listingId === null && b.role === 'seller')
        );
        setBookings(data); // show all seller-side bookings
        onPendingCount?.(data.filter((b: any) => b.role === 'seller' && b.status === 'pending').length);
      })
      .catch(() => toast({ title: 'Erreur', description: 'Impossible de charger les rendez-vous.', variant: 'destructive' }))
      .finally(() => setLoading(false));
  }, [dealerId]);

  const [confirmNoteId, setConfirmNoteId] = React.useState<number | null>(null);
  const [confirmNote, setConfirmNote] = React.useState('');

  const updateStatus = async (id: number, status: 'confirmed' | 'cancelled', sellerNote?: string) => {
    setUpdating(id);
    try {
      const updated: any = await customFetch(`/api/bookings/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, ...(sellerNote ? { sellerNote } : {}) }),
      });
      setBookings(prev => prev.map(b => b.id === id ? { ...b, status: updated.status, sellerNote: updated.sellerNote } : b));
      toast({ title: status === 'confirmed' ? 'Rendez-vous confirmé ✓' : 'Rendez-vous annulé' });
      setConfirmNoteId(null);
      setConfirmNote('');
    } catch {
      toast({ title: 'Erreur', variant: 'destructive' });
    } finally {
      setUpdating(null);
    }
  };

  const now = Date.now();
  const allSellerBookings = bookings
    .filter((b: any) => b.role === 'seller')
    .sort((a: any, b: any) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime());
  const sellerBookings = allSellerBookings.filter((b: any) => new Date(b.scheduledAt).getTime() >= now || b.status === 'pending');
  const pastSellerBookings = allSellerBookings.filter((b: any) => new Date(b.scheduledAt).getTime() < now && b.status !== 'pending');

  if (loading) return (
    <div className="flex justify-center py-16">
      <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
    </div>
  );

  if (!sellerBookings.length) return (
    <div className="py-20 text-center space-y-3">
      <CalendarCheck className="w-12 h-12 mx-auto text-muted-foreground/30" />
      <p className="font-semibold">Aucune demande de rendez-vous</p>
      <p className="text-sm text-muted-foreground">Les demandes de vos clients apparaîtront ici.</p>
    </div>
  );

  const statusBadge = (status: string) => {
    if (status === 'confirmed') return <span className="text-xs px-2.5 py-0.5 rounded-full bg-green-100 text-green-700 font-medium">Confirmé</span>;
    if (status === 'cancelled') return <span className="text-xs px-2.5 py-0.5 rounded-full bg-red-100 text-red-600 font-medium">Annulé</span>;
    return <span className="text-xs px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-700 font-medium">En attente</span>;
  };

  const BookingCard = ({ b }: { b: any }) => {
    const dt = new Date(b.scheduledAt);
    const dateStr = dt.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const timeStr = dt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    const subject = b.dealer ? `Visite concessionnaire` : (b.listing?.title ?? `Annonce #${b.listingId}`);
    const buyerPhone = b.buyer?.phone;
    return (
      <div key={b.id} className="bg-card border border-border rounded-2xl p-5 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            {b.listingId ? (
              <a href={`/listings/${b.listingId}`} target="_blank" rel="noopener noreferrer" className="font-semibold text-sm leading-snug hover:underline text-foreground">{subject}</a>
            ) : (
              <p className="font-semibold text-sm leading-snug">{subject}</p>
            )}
            <p className="text-xs text-muted-foreground mt-0.5">Client : {b.buyer?.name ?? '—'}</p>
          </div>
          {statusBadge(b.status)}
        </div>
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <CalendarCheck className="w-4 h-4 text-primary flex-shrink-0" />
          <span className="capitalize">{dateStr} à {timeStr}</span>
        </div>
        {buyerPhone && (
          <div className="flex items-center gap-2">
            <a href={`tel:${buyerPhone}`}
              className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border border-border hover:bg-muted transition-colors">
              <Phone className="w-3 h-3" /> {buyerPhone}
            </a>
          </div>
        )}
        {b.note && (
          <p className="text-xs text-muted-foreground bg-muted/50 rounded-lg px-3 py-2 italic">"{b.note}"</p>
        )}
        {b.sellerNote && (
          <p className="text-xs text-blue-700 bg-blue-50 border border-blue-100 rounded-lg px-3 py-2">
            <span className="font-semibold">Note interne :</span> {b.sellerNote}
          </p>
        )}
        {b.status === 'pending' && (
          <div className="space-y-2 pt-1">
            {confirmNoteId === b.id ? (
              <div className="space-y-2">
                <textarea {...proseProps}
                  value={confirmNote}
                  onChange={e => setConfirmNote(e.target.value)}
                  onBlur={e => { const v = capSentences(e.target.value); if (v !== e.target.value) setConfirmNote(v); }}
                  placeholder="Note de confirmation (optionnel, visible par l'acheteur)…"
                  rows={2}
                  className="w-full text-xs border border-border rounded-lg px-2 py-1.5 bg-background resize-none focus:outline-none focus:ring-1 focus:ring-accent"
                />
                <div className="flex gap-2">
                  <Button size="sm" className="flex-1 h-8 text-xs" disabled={updating === b.id}
                    onClick={() => updateStatus(b.id, 'confirmed', confirmNote)}>
                    {updating === b.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <CheckCircle className="w-3 h-3 mr-1" />}
                    Confirmer
                  </Button>
                  <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => { setConfirmNoteId(null); setConfirmNote(''); }}>Annuler</Button>
                </div>
              </div>
            ) : (
              <div className="flex gap-2">
                <Button size="sm" className="flex-1 h-8 text-xs" disabled={updating === b.id}
                  onClick={() => setConfirmNoteId(b.id)}>
                  <CheckCircle className="w-3 h-3 mr-1" /> Confirmer
                </Button>
                <Button size="sm" variant="outline"
                  className="flex-1 h-8 text-xs text-destructive border-destructive/30 hover:bg-destructive/5"
                  disabled={updating === b.id}
                  onClick={() => updateStatus(b.id, 'cancelled')}>
                  {updating === b.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <XCircle className="w-3 h-3 mr-1" />}
                  Annuler
                </Button>
              </div>
            )}
          </div>
        )}
        {b.status === 'confirmed' && (
          <div className="flex gap-2 pt-1">
            <Button size="sm" variant="outline"
              className="flex-1 h-8 text-xs text-emerald-700 border-emerald-300 hover:bg-emerald-50"
              disabled={updating === b.id}
              onClick={() => updateStatus(b.id, 'cancelled')}>
              {updating === b.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <CheckCircle className="w-3 h-3 mr-1" />}
              Marquer terminé
            </Button>
          </div>
        )}
      </div>
    );
  };

  const [statsPeriod, setStatsPeriod] = React.useState<'7j' | '30j' | '90j'>('30j');

  // Statement download state
  const [statementMonth, setStatementMonth] = React.useState<string>(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });
  const [statementLoading, setStatementLoading] = React.useState(false);

  const handleDownloadStatement = React.useCallback(async () => {
    if (!dealerId) return;
    setStatementLoading(true);
    try {
      const data = await customFetch<any>(`/api/dealers/${dealerId}/statement?month=${statementMonth}`);

      const PAYMENT_TYPE_LABELS: Record<string, string> = {
        listing_fee: 'Frais de publication',
        sponsored_banner: 'Boost bannière',
        top_category: 'Boost catégorie',
        both_boosts: 'Double boost',
        dealer_radius: 'Boost rayon',
        inspection_fee: 'Frais inspection',
      };
      const STATUS_LABELS: Record<string, string> = {
        completed: 'Payé',
        pending: 'En attente',
        failed: 'Échoué',
        cancelled: 'Annulé',
        refunded: 'Remboursé',
      };
      const LISTING_STATUS_LABELS: Record<string, string> = {
        live: 'En ligne',
        pending: 'En attente',
        rejected: 'Refusé',
        sold: 'Vendu',
        expired: 'Expiré',
      };

      const formatDate = (dateStr: string) => {
        if (!dateStr) return '—';
        try {
          return new Date(dateStr).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
        } catch { return dateStr; }
      };

      const formatAmount = (amount: number) =>
        amount.toLocaleString('fr-FR') + ' XOF';

      const paymentsRows = (data.payments as any[]).map((p: any) => `
        <tr>
          <td>${formatDate(p.createdAt)}</td>
          <td>${PAYMENT_TYPE_LABELS[p.type] ?? p.type}</td>
          <td style="text-align:right">${formatAmount(p.amount)}</td>
          <td><span class="badge badge-${p.status}">${STATUS_LABELS[p.status] ?? p.status}</span></td>
        </tr>`).join('') || '<tr><td colspan="4" style="text-align:center;color:#888">Aucun paiement ce mois-ci</td></tr>';

      const listingsRows = (data.listings as any[]).map((l: any) => `
        <tr>
          <td>${l.title ?? '—'}</td>
          <td><span class="badge badge-${l.status}">${LISTING_STATUS_LABELS[l.status] ?? l.status}</span></td>
          <td style="text-align:right">${formatDate(l.publishedAt)}</td>
          <td style="text-align:right">${(l.views ?? 0).toLocaleString('fr-FR')}</td>
          <td style="text-align:right">${l.savedCount ?? 0}</td>
        </tr>`).join('') || '<tr><td colspan="5" style="text-align:center;color:#888">Aucune annonce publiée ce mois-ci</td></tr>';

      const html = `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <title>Relevé mensuel — ${data.dealerName} — ${data.period}</title>
  <style>
    @media print {
      body { margin: 0; }
      .no-print { display: none !important; }
      .page-break { page-break-before: always; }
    }
    * { box-sizing: border-box; }
    body {
      font-family: 'Helvetica Neue', Arial, sans-serif;
      font-size: 13px;
      color: #1a1a2e;
      background: #f8f9fa;
      margin: 0;
      padding: 32px;
    }
    .container {
      max-width: 800px;
      margin: 0 auto;
      background: #fff;
      border-radius: 12px;
      box-shadow: 0 2px 20px rgba(0,0,0,0.08);
      overflow: hidden;
    }
    .header {
      background: linear-gradient(135deg, #0f172a 0%, #1e3a5f 100%);
      color: #fff;
      padding: 32px 40px 28px;
    }
    .header-brand {
      display: flex;
      align-items: center;
      gap: 12px;
      margin-bottom: 20px;
    }
    .header-logo {
      width: 40px;
      height: 40px;
      background: #f59e0b;
      border-radius: 8px;
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 900;
      font-size: 18px;
      color: #fff;
      flex-shrink: 0;
    }
    .header-brand-name {
      font-size: 20px;
      font-weight: 700;
      letter-spacing: -0.3px;
    }
    .header-brand-sub {
      font-size: 12px;
      opacity: 0.7;
      margin-top: 2px;
    }
    .header-title {
      font-size: 28px;
      font-weight: 700;
      margin: 0 0 4px;
      letter-spacing: -0.5px;
    }
    .header-meta {
      opacity: 0.8;
      font-size: 13px;
    }
    .body {
      padding: 32px 40px;
    }
    .summary-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 16px;
      margin-bottom: 32px;
    }
    .summary-card {
      background: #f8f9fa;
      border-radius: 10px;
      padding: 16px;
      text-align: center;
    }
    .summary-card-value {
      font-size: 22px;
      font-weight: 700;
      color: #0f172a;
      margin-bottom: 4px;
    }
    .summary-card-label {
      font-size: 11px;
      color: #64748b;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }
    .summary-card.highlight .summary-card-value {
      color: #059669;
    }
    h3 {
      font-size: 15px;
      font-weight: 600;
      color: #0f172a;
      margin: 0 0 14px;
      padding-bottom: 10px;
      border-bottom: 2px solid #f1f5f9;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 32px;
    }
    thead th {
      background: #f1f5f9;
      padding: 10px 12px;
      text-align: left;
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      color: #64748b;
      font-weight: 600;
    }
    tbody td {
      padding: 10px 12px;
      border-bottom: 1px solid #f1f5f9;
      vertical-align: middle;
    }
    tbody tr:last-child td {
      border-bottom: none;
    }
    tbody tr:hover {
      background: #fafbfc;
    }
    .badge {
      display: inline-block;
      padding: 2px 8px;
      border-radius: 20px;
      font-size: 11px;
      font-weight: 600;
    }
    .badge-completed, .badge-live { background: #dcfce7; color: #166534; }
    .badge-pending  { background: #fef9c3; color: #854d0e; }
    .badge-failed, .badge-rejected, .badge-cancelled { background: #fee2e2; color: #991b1b; }
    .badge-sold     { background: #dbeafe; color: #1e40af; }
    .badge-refunded, .badge-expired { background: #f3f4f6; color: #374151; }
    .total-row {
      background: #0f172a;
      color: #fff;
    }
    .total-row td {
      border: none;
      padding: 14px 12px;
      font-weight: 700;
      font-size: 14px;
    }
    .footer {
      background: #f8f9fa;
      padding: 20px 40px;
      text-align: center;
      font-size: 11px;
      color: #94a3b8;
      border-top: 1px solid #e2e8f0;
    }
    .print-btn {
      display: block;
      margin: 0 auto 24px;
      padding: 10px 28px;
      background: #0f172a;
      color: #fff;
      border: none;
      border-radius: 8px;
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
    }
  </style>
</head>
<body>
  <div class="no-print" style="text-align:center;padding:16px 0">
    <button class="print-btn" onclick="window.print()">🖨️ Imprimer / Télécharger PDF</button>
  </div>
  <div class="container">
    <div class="header">
      <div class="header-brand">
        <div class="header-logo">A</div>
        <div>
          <div class="header-brand-name">AutoMoto</div>
          <div class="header-brand-sub">Marketplace automobile</div>
        </div>
      </div>
      <div class="header-title">Relevé mensuel</div>
      <div class="header-meta">
        <strong>${data.dealerName}</strong> &nbsp;·&nbsp; ${data.period}
      </div>
    </div>
    <div class="body">
      <div class="summary-grid">
        <div class="summary-card highlight">
          <div class="summary-card-value">${formatAmount(data.totalPaid)}</div>
          <div class="summary-card-label">Total payé</div>
        </div>
        <div class="summary-card">
          <div class="summary-card-value">${data.totalListings}</div>
          <div class="summary-card-label">Annonces publiées</div>
        </div>
        <div class="summary-card">
          <div class="summary-card-value">${data.activeListings}</div>
          <div class="summary-card-label">Annonces actives</div>
        </div>
        <div class="summary-card">
          <div class="summary-card-value">${data.newLeads}</div>
          <div class="summary-card-label">Nouveaux leads</div>
        </div>
      </div>

      <h3>💳 Paiements</h3>
      <table>
        <thead>
          <tr>
            <th>Date</th>
            <th>Type</th>
            <th style="text-align:right">Montant</th>
            <th>Statut</th>
          </tr>
        </thead>
        <tbody>
          ${paymentsRows}
        </tbody>
        ${data.payments.length > 0 ? `<tfoot>
          <tr class="total-row">
            <td colspan="2">Total payé (complété)</td>
            <td style="text-align:right">${formatAmount(data.totalPaid)}</td>
            <td></td>
          </tr>
        </tfoot>` : ''}
      </table>

      <h3>📋 Annonces publiées ce mois</h3>
      <table>
        <thead>
          <tr>
            <th>Titre</th>
            <th>Statut</th>
            <th style="text-align:right">Publié le</th>
            <th style="text-align:right">Vues</th>
            <th style="text-align:right">Favoris</th>
          </tr>
        </thead>
        <tbody>
          ${listingsRows}
        </tbody>
      </table>
    </div>
    <div class="footer">
      Relevé généré le ${new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })} — AutoMoto · marketplace automobile
    </div>
  </div>
</body>
</html>`;

      const blob = new Blob([html], { type: 'text/html' });
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank');
    } catch (err: any) {
      toast({ title: 'Erreur', description: err?.message ?? 'Impossible de générer le relevé.', variant: 'destructive' });
    } finally {
      setStatementLoading(false);
    }
  }, [dealerId, statementMonth, toast]);

  const [rvView, setRvView] = React.useState<'list' | 'calendar'>('list');
  const [calMonth, setCalMonth] = React.useState(() => { const d = new Date(); d.setDate(1); return d; });
  const [selectedCalDay, setSelectedCalDay] = React.useState<string | null>(null);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-lg font-bold mb-1">Rendez-vous</h2>
          <p className="text-sm text-muted-foreground">{sellerBookings.length} à venir · {pastSellerBookings.length} passé{pastSellerBookings.length > 1 ? 's' : ''}</p>
        </div>
        <div className="flex rounded-xl border border-border overflow-hidden text-xs flex-shrink-0">
          {(['list', 'calendar'] as const).map((v, i) => (
            <button key={v} type="button" onClick={() => setRvView(v)}
              className={`px-3 py-2 transition-colors focus:outline-none ${i > 0 ? 'border-l border-border' : ''} ${rvView === v ? 'bg-accent text-accent-foreground font-medium' : 'text-muted-foreground hover:bg-muted'}`}>
              {v === 'list' ? 'Liste' : 'Calendrier'}
            </button>
          ))}
        </div>
      </div>

      {/* Calendar view */}
      {rvView === 'calendar' && (() => {
        const year = calMonth.getFullYear();
        const month = calMonth.getMonth();
        const daysInMonth = new Date(year, month + 1, 0).getDate();
        const firstDay = (new Date(year, month, 1).getDay() + 6) % 7; // Mon=0
        const bookingDays = new Set(
          [...sellerBookings, ...pastSellerBookings].map(b => new Date(b.scheduledAt).toISOString().slice(0, 10))
        );
        const prev = () => setCalMonth(d => { const n = new Date(d); n.setMonth(n.getMonth() - 1); return n; });
        const next = () => setCalMonth(d => { const n = new Date(d); n.setMonth(n.getMonth() + 1); return n; });
        const today = new Date().toISOString().slice(0, 10);
        return (
          <div className="bg-card border border-border rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <button type="button" onClick={prev} className="p-1 rounded hover:bg-muted focus:outline-none"><ChevronLeft className="w-4 h-4" /></button>
              <p className="text-sm font-semibold capitalize">
                {calMonth.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}
              </p>
              <button type="button" onClick={next} className="p-1 rounded hover:bg-muted focus:outline-none"><ChevronRight className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-7 gap-0.5 text-center">
              {['L','M','M','J','V','S','D'].map((d, i) => (
                <div key={i} className="text-[10px] font-semibold text-muted-foreground py-1">{d}</div>
              ))}
              {Array.from({ length: firstDay }, (_, i) => <div key={`e${i}`} />)}
              {Array.from({ length: daysInMonth }, (_, i) => {
                const day = i + 1;
                const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                const hasBooking = bookingDays.has(dateStr);
                const isToday = dateStr === today;
                return (
                  <div key={day} onClick={() => setSelectedCalDay(prev => prev === dateStr ? null : dateStr)} className={`relative flex flex-col items-center justify-center h-9 w-full rounded-lg text-sm cursor-pointer transition-colors ${selectedCalDay === dateStr ? 'bg-primary text-primary-foreground font-bold' : isToday ? 'bg-accent/15 font-bold text-accent' : hasBooking ? 'bg-primary/10 font-semibold text-primary' : 'text-muted-foreground hover:bg-muted'}`}>
                    {day}
                    {hasBooking && <span className="absolute bottom-1 w-1 h-1 rounded-full bg-current opacity-60" />}
                  </div>
                );
              })}
            </div>
            <p className="text-[10px] text-muted-foreground text-center">Les jours avec rendez-vous sont surlignés en bleu.</p>
          </div>
        );
      })()}

      {sellerBookings.length === 0 && rvView === 'list' && (
        <p className="text-sm text-muted-foreground py-4 text-center">Aucun rendez-vous à venir.</p>
      )}
      {/* Upcoming — grouped by day */}
      {rvView === 'list' && (() => {
        const groups: { dateKey: string; label: string; items: any[] }[] = [];
        for (const b of sellerBookings) {
          const dt = new Date(b.scheduledAt);
          const dateKey = dt.toISOString().slice(0, 10);
          const label = dt.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
          const existing = groups.find(g => g.dateKey === dateKey);
          if (existing) existing.items.push(b);
          else groups.push({ dateKey, label, items: [b] });
        }
        const filteredGroups = selectedCalDay ? groups.filter(g => g.dateKey === selectedCalDay) : groups;
        return (
          <>
            {selectedCalDay && (
              <div className="flex items-center gap-2 text-xs text-primary font-medium">
                <span>Filtre : {new Date(selectedCalDay).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</span>
                <button onClick={() => setSelectedCalDay(null)} className="text-muted-foreground hover:text-foreground transition-colors">✕ Effacer</button>
              </div>
            )}
            {filteredGroups.map(g => (
              <div key={g.dateKey} className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground px-1 capitalize">{g.label}</p>
                {g.items.map((b: any) => <BookingCard key={b.id} b={b} />)}
              </div>
            ))}
          </>
        );
      })()}
      {rvView === 'list' && pastSellerBookings.length > 0 && (
        <details className="mt-2">
          <summary className="text-xs text-muted-foreground cursor-pointer hover:text-foreground transition-colors py-1">
            Afficher les {pastSellerBookings.length} rendez-vous passés
          </summary>
          <div className="space-y-3 mt-3 opacity-70">
            {pastSellerBookings.map((b: any) => <BookingCard key={b.id} b={b} />)}
          </div>
        </details>
      )}
    </div>
  );
}


// ── Branches editor ───────────────────────────────────────────────────────────

type Branch = { id: string; name: string; city: string; address: string; phone: string; openingHours: string; lat: string; lng: string; nameBold?: boolean | null; nameCaps?: boolean | null; nameSize?: string; nameFont?: string };

/** Parse and type-guard a raw branches JSON string into a valid Branch array. */
function parseBranches(raw?: string | null): Branch[] {
  try {
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (b): b is Branch =>
        b !== null && typeof b === 'object' &&
        typeof b.name === 'string' && b.name.trim() !== '' &&
        typeof b.city === 'string' && b.city.trim() !== ''
    ).map(b => ({
      id:           typeof b.id           === 'string' ? b.id           : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      name:         b.name,
      city:         b.city,
      address:      typeof b.address      === 'string' ? b.address      : '',
      phone:        typeof b.phone        === 'string' ? b.phone        : '',
      openingHours: typeof b.openingHours === 'string' ? b.openingHours : '',
      lat:          typeof b.lat          === 'string' ? b.lat          : '',
      lng:          typeof b.lng          === 'string' ? b.lng          : '',
      nameBold:     typeof b.nameBold     === 'boolean' ? b.nameBold    : null,
      nameCaps:     typeof b.nameCaps     === 'boolean' ? b.nameCaps    : null,
      nameSize:     typeof b.nameSize     === 'string' ? b.nameSize     : '',
      nameFont:     typeof b.nameFont     === 'string' ? b.nameFont     : '',
    }));
  } catch { return []; }
}

/**
 * Branch editor with two-state persistence model:
 * - `committed` = what is currently saved in the DB (updated only after a successful round-trip)
 * - `drafts`    = local editing state (updated on every keystroke / add)
 *
 * Saving row N submits only committed rows + the current draft for row N, so
 * incomplete drafts for other rows are never sent to the server.
 * `saveBranchWith(id, patch)` merges an optional patch before saving so the
 * OpeningHoursEditor can persist hours in one click without reading stale state.
 */

function BranchLocator({ branch, onLocated }: {
  branch: Branch;
  onLocated: (lat: string, lng: string) => void;
}) {
  const [status, setStatus] = useState<'idle' | 'loading' | 'ok' | 'err'>('idle');

  async function autoGeocode() {
    const query = [branch.address, branch.city].filter(Boolean).join(', ');
    if (!query) { setStatus('err'); return; }
    setStatus('loading');
    try {
      const key = import.meta.env.VITE_OPENCAGE_API_KEY as string | undefined;
      if (!key) throw new Error('no key');
      const res = await fetch(
        `https://api.opencagedata.com/geocode/v1/json?q=${encodeURIComponent(query)}&key=${key}&limit=1`
      );
      const data = await res.json();
      const result = data?.results?.[0];
      if (!result) throw new Error('not found');
      const lat = String(result.geometry.lat);
      const lng = String(result.geometry.lng);
      onLocated(lat, lng);
      setStatus('ok');
    } catch {
      setStatus('err');
    }
  }

  const hasCoords = branch.lat && branch.lng;

  return (
    <div className="border-t border-border pt-3">
      <p className="text-xs text-muted-foreground font-medium mb-2 flex items-center gap-1.5">
        <MapPin className="w-3.5 h-3.5" />Localisation sur la carte <span className="opacity-50">(optionnel)</span>
      </p>

      {/* Auto-locate button */}
      <button
        type="button"
        onClick={autoGeocode}
        disabled={status === 'loading'}
        className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-dashed border-border bg-muted/30 hover:bg-muted/60 transition-colors text-sm text-muted-foreground disabled:opacity-50 mb-3"
      >
        {status === 'loading' ? (
          <><Loader2 className="w-3.5 h-3.5 animate-spin" />Localisation en cours…</>
        ) : status === 'ok' ? (
          <><CheckCircle className="w-3.5 h-3.5 text-green-500" />Coordonnées mises à jour — Enregistrer pour confirmer</>
        ) : status === 'err' ? (
          <><AlertTriangle className="w-3.5 h-3.5 text-amber-500" />Adresse introuvable — saisissez manuellement</>
        ) : (
          <><MapPin className="w-3.5 h-3.5" />Localiser automatiquement depuis l'adresse</>
        )}
      </button>

      {/* Manual override inputs */}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <p className="text-xs text-muted-foreground mb-1">Latitude</p>
          <input {...plainProps}
            value={branch.lat ?? ''}
            onChange={e => onLocated(e.target.value, branch.lng ?? '')}
            placeholder="Ex : 5.3364"
            className="w-full px-3 py-2 text-sm rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-accent font-mono"
          />
        </div>
        <div>
          <p className="text-xs text-muted-foreground mb-1">Longitude</p>
          <input {...plainProps}
            value={branch.lng ?? ''}
            onChange={e => onLocated(branch.lat ?? '', e.target.value)}
            placeholder="Ex : -4.0267"
            className="w-full px-3 py-2 text-sm rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-accent font-mono"
          />
        </div>
      </div>
      {hasCoords && (
        <div className="flex items-center justify-between mt-1.5">
          <p className="text-[10px] text-green-600/80 flex items-center gap-1">
            <CheckCircle className="w-3 h-3" />Coordonnées : {(branch.lat as any)?.toFixed(5)}, {(branch.lng as any)?.toFixed(5)}
          </p>
          <a
            href={`https://www.google.com/maps?q=${branch.lat},${branch.lng}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[10px] text-primary hover:underline"
          >
            Voir sur Maps →
          </a>
        </div>
      )}
    </div>
  );
}

// ── Staff management ─────────────────────────────────────────────────────────
const STAFF_SECTIONS: { id: Section; label: string }[] = [
  { id: 'vitrine',     label: 'Vitrine hero' },
  { id: 'logo',        label: 'Logo et thème' },
  { id: 'pages',       label: 'Pages' },
  { id: 'content',     label: 'Contenu' },
  { id: 'annonces',    label: 'Annonces' },
  { id: 'rendez-vous', label: 'Rendez-vous' },
  { id: 'leads',       label: 'Leads' },
  { id: 'stats',       label: 'Statistiques' },
  { id: 'avis',        label: 'Avis clients' },
  { id: 'domaine',     label: 'Domaine' },
  { id: 'seo',         label: 'SEO' },
];

export function StaffManager({ dealerId }: { dealerId: number }) {
  const { toast } = useToast();
  const token = localStorage.getItem('automoto_token') ?? '';
  const [staff, setStaff] = useState<any[]>([]);
  const [loadingStaff, setLoadingStaff] = useState(true);
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<'seller' | 'manager'>('seller');
  const [adding, setAdding] = useState(false);
  const [removingId, setRemovingId] = useState<number | null>(null);
  const [updatingRoleId, setUpdatingRoleId] = useState<number | null>(null);
  const [permEditing, setPermEditing] = useState<number | null>(null); // staffId being edited
  const [permDraft, setPermDraft] = useState<string[] | null>(null);   // null = full access
  const [savingPerms, setSavingPerms] = useState(false);
  const [uploadingStaffId, setUploadingStaffId] = useState<number | null>(null);
  const staffPhotoRef = React.useRef<HTMLInputElement>(null);

  const handleStaffPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || uploadingStaffId === null) return;
    const id = uploadingStaffId;
    setUploadingStaffId(null);
    try {
      const url = await uploadImage(file, token);
      await fetch(`/api/dealers/${dealerId}/staff/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ photoUrl: url }),
      });
      setStaff(s => s.map(x => x.id === id ? { ...x, photoUrl: url } : x));
      toast({ title: 'Photo mise à jour ✓' });
    } catch {
      toast({ title: 'Erreur lors du téléchargement', variant: 'destructive' });
    }
  };

  const removeStaffPhoto = async (staffId: number) => {
    try {
      await fetch(`/api/dealers/${dealerId}/staff/${staffId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ photoUrl: null }),
      });
      setStaff(s => s.map(x => x.id === staffId ? { ...x, photoUrl: null } : x));
    } catch {
      toast({ title: 'Erreur', variant: 'destructive' });
    }
  };

  const fetchStaff = async () => {
    setLoadingStaff(true);
    try {
      const r = await fetch(`/api/dealers/${dealerId}/staff`, { headers: { Authorization: `Bearer ${token}` } });
      if (r.ok) setStaff(await r.json());
    } catch {}
    setLoadingStaff(false);
  };

  useEffect(() => { fetchStaff(); }, [dealerId]);

  const addStaff = async () => {
    if (!phone.trim()) return;
    setAdding(true);
    try {
      const r = await fetch(`/api/dealers/${dealerId}/staff`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ phone: phone.trim(), role }),
      });
      if (!r.ok) {
        const body = await r.json().catch(() => ({}));
        throw new Error(body.error ?? `Erreur ${r.status}`);
      }
      setPhone('');
      toast({ title: 'Collaborateur ajouté ✓' });
      fetchStaff();
    } catch (e: any) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    }
    setAdding(false);
  };

  const removeStaff = async (staffId: number) => {
    setRemovingId(staffId);
    try {
      await fetch(`/api/dealers/${dealerId}/staff/${staffId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      toast({ title: 'Collaborateur retiré' });
      setStaff(s => s.filter(m => m.id !== staffId));
    } catch {
      toast({ title: 'Erreur', variant: 'destructive' });
    }
    setRemovingId(null);
  };

  const openPermEditor = (m: any) => {
    setPermEditing(m.id);
    // null = full access; array = specific sections
    setPermDraft(m.permissions ?? null);
  };

  const toggleSection = (id: string) => {
    setPermDraft(prev => {
      if (prev === null) {
        // Was full access → restrict to all except this one
        return STAFF_SECTIONS.map(s => s.id).filter(s => s !== id);
      }
      return prev.includes(id) ? prev.filter(s => s !== id) : [...prev, id];
    });
  };

  const savePerms = async () => {
    if (permEditing === null) return;
    setSavingPerms(true);
    try {
      const r = await fetch(`/api/dealers/${dealerId}/staff/${permEditing}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ permissions: permDraft }),
      });
      if (!r.ok) throw new Error();
      setStaff(s => s.map(x => x.id === permEditing ? { ...x, permissions: permDraft } : x));
      toast({ title: 'Droits mis à jour ✓' });
      setPermEditing(null);
    } catch { toast({ title: 'Erreur', variant: 'destructive' }); }
    setSavingPerms(false);
  };

  return (
    <div className="bg-card border border-border rounded-2xl p-5 space-y-4">
      <div>
        <h3 className="text-sm font-semibold flex items-center gap-1.5 mb-0.5">
          <Users className="w-3.5 h-3.5 text-muted-foreground" />Équipe
        </h3>
        <p className="text-xs text-muted-foreground">Ajoutez des collaborateurs et définissez les sections auxquelles ils ont accès.</p>
      </div>

      {/* Current staff */}
      {loadingStaff ? (
        <div className="flex justify-center py-4"><Loader2 className="w-4 h-4 animate-spin text-muted-foreground" /></div>
      ) : staff.length > 0 ? (
        <div className="divide-y divide-border">
          {staff.map(m => {
            const isOwnerRow = m.role === 'owner';
            return (
            <div key={m.id} className="py-3 space-y-2">
              <div className="flex items-center justify-between gap-3">
                {/* Avatar with upload */}
                <div className="flex items-center gap-2.5 flex-1 min-w-0">
                  <div className="relative flex-shrink-0">
                    <div
                      className="w-10 h-10 rounded-full overflow-hidden border border-border bg-muted flex items-center justify-center cursor-pointer group"
                      onClick={() => { setUploadingStaffId(m.id); staffPhotoRef.current?.click(); }}
                      title="Changer la photo"
                    >
                      {(m.photoUrl || m.user?.avatarUrl)
                        ? <img src={m.photoUrl || m.user?.avatarUrl} className="w-full h-full object-cover" alt="" />
                        : <span className="text-xs font-bold text-muted-foreground select-none">
                            {(m.user?.name || '?').split(' ').map((w: string) => w[0]).join('').slice(0, 2).toUpperCase()}
                          </span>}
                      <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 flex items-center justify-center rounded-full transition-opacity">
                        <Camera className="w-3 h-3 text-white" />
                      </div>
                    </div>
                    {m.photoUrl && (
                      <button
                        type="button"
                        onClick={() => removeStaffPhoto(m.id)}
                        className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-destructive text-white flex items-center justify-center hover:bg-destructive/80 transition-colors"
                        title="Supprimer la photo"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{m.user?.name ?? m.user?.phone ?? `Utilisateur #${m.userId}`}</p>
                    <p className="text-xs text-muted-foreground">{m.user?.phone}</p>
                  </div>
                </div>
                {isOwnerRow ? (
                  <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-primary/10 text-primary flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3" />Propriétaire
                  </span>
                ) : (
                  <>
                    <select
                      value={m.role}
                      disabled={updatingRoleId === m.id}
                      onChange={async e => {
                        const newRole = e.target.value as 'seller' | 'manager';
                        setUpdatingRoleId(m.id);
                        try {
                          const r = await fetch(`/api/dealers/${dealerId}/staff/${m.id}`, {
                            method: 'PATCH',
                            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                            body: JSON.stringify({ role: newRole }),
                          });
                          if (!r.ok) throw new Error();
                          setStaff(s => s.map(x => x.id === m.id ? { ...x, role: newRole } : x));
                          toast({ title: 'Rôle mis à jour ✓' });
                        } catch { toast({ title: 'Erreur', variant: 'destructive' }); }
                        setUpdatingRoleId(null);
                      }}
                      className="text-xs rounded-lg border border-border bg-background px-2 py-1 focus:outline-none disabled:opacity-50"
                    >
                      <option value="seller">Vendeur</option>
                      <option value="manager">Manager</option>
                    </select>
                    <button
                      onClick={() => permEditing === m.id ? setPermEditing(null) : openPermEditor(m)}
                      className={`text-xs px-2.5 py-1 rounded-lg border transition-colors focus:outline-none flex items-center gap-1 ${permEditing === m.id ? 'border-accent bg-accent/10 text-accent' : 'border-border text-muted-foreground hover:text-foreground'}`}
                    >
                      <ShieldCheck className="w-3 h-3" />Droits
                    </button>
                    <button
                      onClick={() => removeStaff(m.id)}
                      disabled={removingId === m.id}
                      className="text-xs text-destructive hover:text-destructive/80 transition-colors flex items-center gap-1 disabled:opacity-50"
                    >
                      {removingId === m.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Trash2 className="w-3 h-3" />}
                    </button>
                  </>
                )}
              </div>

              {/* Permissions editor — inline, expands per row */}
              {permEditing === m.id && (
                <div className="ml-0 bg-muted/40 border border-border rounded-xl p-3 space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-foreground">Sections accessibles</p>
                    <button
                      onClick={() => setPermDraft(permDraft === null ? [] : null)}
                      className="text-[10px] text-accent hover:underline focus:outline-none"
                    >
                      {permDraft === null ? 'Tout restreindre' : 'Accès total'}
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {STAFF_SECTIONS.map(({ id, label }) => {
                      const checked = permDraft === null || permDraft.includes(id);
                      return (
                        <label key={id} className="flex items-center gap-2 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleSection(id)}
                            className="w-3.5 h-3.5 rounded accent-accent"
                          />
                          <span className="text-xs text-foreground">{label}</span>
                        </label>
                      );
                    })}
                  </div>
                  {permDraft !== null && (
                    <p className="text-[10px] text-muted-foreground">
                      {permDraft.length === 0
                        ? 'Aucune section — ce collaborateur ne pourra rien voir.'
                        : `${permDraft.length} section${permDraft.length > 1 ? 's' : ''} autorisée${permDraft.length > 1 ? 's' : ''}`}
                    </p>
                  )}
                  <div className="flex gap-2">
                    <button
                      onClick={savePerms}
                      disabled={savingPerms}
                      className="flex items-center gap-1.5 px-3 py-1.5 bg-accent text-accent-foreground rounded-lg text-xs font-medium hover:bg-accent/90 disabled:opacity-50 focus:outline-none"
                    >
                      {savingPerms ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}Enregistrer
                    </button>
                    <button
                      onClick={() => setPermEditing(null)}
                      className="px-3 py-1.5 text-xs text-muted-foreground hover:bg-muted rounded-lg transition-colors focus:outline-none"
                    >
                      Annuler
                    </button>
                  </div>
                </div>
              )}

              {/* Permissions summary badge — only for non-owner rows */}
              {!isOwnerRow && permEditing !== m.id && (
                <div className="flex flex-wrap gap-1 ml-0">
                  {m.permissions === null || m.permissions === undefined ? (
                    <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-medium">
                      <ShieldCheck className="w-2.5 h-2.5" />Accès complet
                    </span>
                  ) : m.permissions.length === 0 ? (
                    <span className="text-[10px] text-muted-foreground italic">Aucun accès</span>
                  ) : (
                    m.permissions.map((p: string) => (
                      <span key={p} className="text-[10px] px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                        {STAFF_SECTIONS.find(s => s.id === p)?.label ?? p}
                      </span>
                    ))
                  )}
                </div>
              )}
            </div>
            );
          })}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground italic">Aucun collaborateur pour l'instant.</p>
      )}

      {/* Hidden file input for staff photo upload */}
      <input ref={staffPhotoRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handleStaffPhotoUpload} />

      {/* Add staff form */}
      <div className="pt-3 border-t border-border space-y-2.5">
        <p className="text-xs font-semibold text-muted-foreground">Ajouter un collaborateur</p>
        <div className="flex gap-2">
          <input {...plainProps}
            type="tel"
            value={phone}
            onChange={e => setPhone(e.target.value)}
            placeholder="Numéro de téléphone"
            className="flex-1 text-sm rounded-xl border border-border bg-background px-3 py-2 focus:outline-none focus:ring-2 focus:ring-accent/40"
          />
          <select
            value={role}
            onChange={e => setRole(e.target.value as 'seller' | 'manager')}
            className="text-sm rounded-xl border border-border bg-background px-3 py-2 focus:outline-none"
          >
            <option value="seller">Vendeur</option>
            <option value="manager">Manager</option>
          </select>
        </div>
        <button
          onClick={addStaff}
          disabled={!phone.trim() || adding}
          className="w-full text-sm py-2 rounded-xl bg-accent text-accent-foreground hover:bg-accent/90 transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50"
        >
          {adding ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
          Ajouter
        </button>
      </div>
    </div>
  );
}

// ── Dealer listings manager ────────────────────────────────────────────────────
export function DealerListingsManager({ dealerId, onSell, onMarketplace, storefrontUrl, allExportListings }: {
  dealerId: number; onSell: () => void; onMarketplace: () => void; storefrontUrl: string; allExportListings?: any[];
}) {
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const [listStatus,  setListStatus]  = useState<'all' | 'live' | 'pending' | 'rejected' | 'expired' | 'sold'>('all');
  const [listVehType, setListVehType] = useState('');
  const [listPage, setListPage] = useState(1);
  const [listSearch, setListSearch] = useState('');
  const [listSort, setListSort] = useState<'newest' | 'price_asc' | 'price_desc' | 'views'>('newest');

  // CSV import dialog state
  const [csvDialogOpen, setCsvDialogOpen] = useState(false);
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [csvPreviewRows, setCsvPreviewRows] = useState<string[][]>([]);
  const [csvImporting, setCsvImporting] = useState(false);
  const [csvResult, setCsvResult] = useState<{ imported: number; errors: Array<{ row: number; message: string }> } | null>(null);
  const csvFileInputRef = useRef<HTMLInputElement>(null);

  const { data, isLoading, refetch } = useGetDealerListings(dealerId, {
    limit: 12, page: listPage,
    sort: listSort as any,
    ...(listStatus  !== 'all' ? { status:      listStatus  as any } : {}),
    ...(listVehType             ? { vehicleType: listVehType as any } : {}),
  } as any);
  const markSold      = useMarkListingAsSold();
  const deleteListing = useDeleteListing();
  const renewListing  = useRenewListing();
  const [actionId, setActionId] = useState<number | null>(null);
  const [selectedListingIds, setSelectedListingIds] = useState<Set<number>>(new Set());
  const [bulkActionLoading, setBulkActionLoading] = useState(false);

  const allFetched: any[] = (data as any)?.items ?? [];
  const listings: any[] = listSearch.trim()
    ? allFetched.filter((l: any) => {
        const q = listSearch.toLowerCase();
        return (l.title ?? '').toLowerCase().includes(q) || (l.make ?? '').toLowerCase().includes(q) || (l.model ?? '').toLowerCase().includes(q);
      })
    : allFetched;
  const total: number   = (data as any)?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / 12));

  // Listings expiring within 7 days (only counted when status filter is 'all' or 'live')
  const expiringSoon: any[] = (listStatus === 'all' || listStatus === 'live')
    ? allFetched.filter((l: any) => {
        if (l.status !== 'live' || !l.expiresAt) return false;
        const msLeft = new Date(l.expiresAt).getTime() - Date.now();
        return msLeft > 0 && msLeft < 7 * 24 * 60 * 60 * 1000;
      })
    : [];

  const STATUS_BADGE: Record<string, string> = {
    live:     'bg-green-100 text-green-700',
    pending:  'bg-amber-100 text-amber-700',
    rejected: 'bg-red-100 text-red-700',
    sold:     'bg-muted text-muted-foreground',
    expired:  'bg-orange-100 text-orange-700',
  };
  const STATUS_LABEL: Record<string, string> = {
    all: 'Toutes', live: 'Active', pending: 'En attente', rejected: 'Refusée', sold: 'Vendue', expired: 'Expirée',
  };

  // CSV template columns
  const CSV_TEMPLATE_HEADER = 'title,make,model,year,price,mileage,fuel,transmission,location,description';
  const CSV_TEMPLATE_EXAMPLE = '"Toyota Corolla 2020","Toyota","Corolla",2020,8500000,45000,"essence","manuelle","Abidjan","Très bon état, entretien régulier"';

  function handleCsvTemplateDownload() {
    const csv = [CSV_TEMPLATE_HEADER, CSV_TEMPLATE_EXAMPLE].join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    a.download = 'modele-import-annonces.csv';
    a.click();
  }

  function parseCsvPreview(text: string): string[][] {
    const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n').filter(l => l.trim());
    return lines.slice(0, 4).map(line => {
      const cols: string[] = [];
      let cur = '';
      let inQuote = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (inQuote) {
          if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
          else if (ch === '"') { inQuote = false; }
          else { cur += ch; }
        } else {
          if (ch === '"') { inQuote = true; }
          else if (ch === ',') { cols.push(cur.trim()); cur = ''; }
          else { cur += ch; }
        }
      }
      cols.push(cur.trim());
      return cols;
    });
  }

  function handleCsvFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    setCsvFile(file);
    setCsvResult(null);
    if (!file) { setCsvPreviewRows([]); return; }
    const reader = new FileReader();
    reader.onload = (ev) => {
      const text = ev.target?.result as string;
      setCsvPreviewRows(parseCsvPreview(text));
    };
    reader.readAsText(file);
  }

  async function handleCsvImport() {
    if (!csvFile) return;
    setCsvImporting(true);
    setCsvResult(null);
    try {
      const formData = new FormData();
      formData.append('file', csvFile);
      const res = await customFetch<{ imported: number; errors: Array<{ row: number; message: string }> }>(
        `/api/dealers/${dealerId}/listings/import-csv`,
        { method: 'POST', body: formData }
      );
      setCsvResult(res);
      if (res.imported > 0) {
        refetch();
        toast({ title: `${res.imported} annonce${res.imported > 1 ? 's' : ''} importée${res.imported > 1 ? 's' : ''} ✓` });
      }
    } catch (err: any) {
      toast({ title: "Erreur d'import", description: err?.message ?? 'Une erreur est survenue.', variant: 'destructive' });
    } finally {
      setCsvImporting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold mb-0.5">Annonces</h2>
          <p className="text-sm text-muted-foreground">Gérez vos véhicules en vente.{total > 0 && <> · <span className="font-medium text-foreground">{total}</span> au total</>}</p>
        </div>
        <div className="flex gap-2">
          <button onClick={onSell}
            className="flex items-center gap-1.5 text-sm px-4 py-2 rounded-xl bg-accent text-accent-foreground hover:bg-accent/90 transition-colors font-medium">
            <Plus className="w-4 h-4" />Déposer
          </button>
          <button
            type="button"
            title="Importer CSV"
            onClick={() => { setCsvDialogOpen(true); setCsvFile(null); setCsvPreviewRows([]); setCsvResult(null); }}
            className="flex items-center gap-1.5 text-sm px-3 py-2 rounded-xl border border-border hover:bg-muted transition-colors"
          >
            <FileUp className="w-3.5 h-3.5" />Importer CSV
          </button>
          <button
            type="button"
            title="Télécharger CSV"
            onClick={() => {
              const rows: string[][] = [['ID','Titre','Statut','Prix','Kilométrage','Année','Localisation','Vues','Favoris','Boost actif','Créé le','Motif du rejet']];
              const csvSource = allExportListings && allExportListings.length > 0 ? allExportListings : (allFetched as any[]);
              csvSource.forEach(l => rows.push([
                String(l.id ?? ''), l.title ?? '', l.status ?? '', String(l.price ?? ''), String(l.mileage ?? ''), String(l.year ?? ''), l.location ?? '', String(l.views ?? 0), String(l.savedCount ?? 0), l.isFeatured ? 'Oui' : 'Non', l.createdAt ? new Date(l.createdAt).toLocaleDateString('fr-FR') : '', l.rejectionReason ?? '',
              ]));
              const csv = rows.map(r => r.map(c => `"${String(c).replace(/"/g,'""')}"`).join(',')).join('\n');
              const a = document.createElement('a');
              a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
              a.download = 'annonces.csv';
              a.click();
            }}
            className="flex items-center gap-1.5 text-sm px-3 py-2 rounded-xl border border-border hover:bg-muted transition-colors"
          >
            <Download className="w-3.5 h-3.5" />CSV
          </button>
          <a href={storefrontUrl} target="_blank" rel="noreferrer"
            className="flex items-center gap-1.5 text-sm px-3 py-2 rounded-xl border border-border hover:bg-muted transition-colors">
            <ExternalLink className="w-3.5 h-3.5" />Vitrine
          </a>
          <button onClick={onMarketplace}
            className="flex items-center gap-1.5 text-sm px-3 py-2 rounded-xl border border-border hover:bg-muted transition-colors">
            <Building2 className="w-3.5 h-3.5" />Place de marché
          </button>
        </div>
      </div>

      {/* CSV Import Dialog */}
      {csvDialogOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-background rounded-2xl shadow-xl w-full max-w-lg flex flex-col max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-5 border-b border-border">
              <h3 className="font-semibold text-base">Importer des annonces via CSV</h3>
              <button onClick={() => setCsvDialogOpen(false)} className="text-muted-foreground hover:text-foreground transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4 flex-1">
              {/* Template download */}
              <div className="flex items-start gap-3 p-3 rounded-xl bg-muted/50 border border-border">
                <Info className="w-4 h-4 text-muted-foreground mt-0.5 shrink-0" />
                <div className="flex-1 text-sm text-muted-foreground">
                  <p className="mb-2">Téléchargez le modèle CSV et remplissez-le avec vos annonces (max 50 lignes).</p>
                  <button
                    type="button"
                    onClick={handleCsvTemplateDownload}
                    className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-background border border-border hover:bg-muted transition-colors font-medium"
                  >
                    <Download className="w-3.5 h-3.5" />Télécharger le modèle
                  </button>
                </div>
              </div>

              {/* File input */}
              <div>
                <label className="block text-sm font-medium mb-1.5">Fichier CSV</label>
                <input
                  ref={csvFileInputRef}
                  type="file"
                  accept=".csv"
                  onChange={handleCsvFileChange}
                  className="block w-full text-sm text-muted-foreground file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-border file:text-xs file:font-medium file:bg-background file:text-foreground hover:file:bg-muted cursor-pointer"
                />
              </div>

              {/* Preview */}
              {csvPreviewRows.length > 0 && (
                <div>
                  <p className="text-xs text-muted-foreground font-medium mb-2">Aperçu (3 premières lignes)</p>
                  <div className="overflow-x-auto rounded-xl border border-border">
                    <table className="text-xs w-full">
                      <tbody>
                        {csvPreviewRows.slice(0, 4).map((row, ri) => (
                          <tr key={ri} className={ri === 0 ? 'bg-muted/70 font-medium' : 'border-t border-border'}>
                            {row.map((cell, ci) => (
                              <td key={ci} className="px-3 py-1.5 whitespace-nowrap max-w-[120px] truncate">{cell}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Import result */}
              {csvResult && (
                <div className={`p-3 rounded-xl text-sm border ${csvResult.imported > 0 ? 'bg-green-50 border-green-200 text-green-800' : 'bg-amber-50 border-amber-200 text-amber-800'}`}>
                  <p className="font-medium">
                    {csvResult.imported} annonce{csvResult.imported !== 1 ? 's' : ''} importée{csvResult.imported !== 1 ? 's' : ''}
                    {csvResult.errors.length > 0 && `, ${csvResult.errors.length} erreur${csvResult.errors.length !== 1 ? 's' : ''}`}
                  </p>
                  {csvResult.errors.length > 0 && (
                    <ul className="mt-2 space-y-1 text-xs list-disc list-inside">
                      {csvResult.errors.map((e, i) => (
                        <li key={i}>Ligne {e.row} : {e.message}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>

            <div className="p-5 border-t border-border flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCsvDialogOpen(false)}
                className="px-4 py-2 text-sm rounded-xl border border-border hover:bg-muted transition-colors"
              >
                Fermer
              </button>
              <button
                type="button"
                onClick={handleCsvImport}
                disabled={!csvFile || csvImporting}
                className="flex items-center gap-1.5 px-4 py-2 text-sm rounded-xl bg-accent text-accent-foreground hover:bg-accent/90 transition-colors font-medium disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {csvImporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileUp className="w-4 h-4" />}
                {csvImporting ? 'Import en cours…' : 'Importer'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Search */}
      <div className="relative">
        <input {...plainProps}
          type="text"
          value={listSearch}
          onChange={e => setListSearch(e.target.value)}
          placeholder="Rechercher par titre, marque, modèle…"
          className="w-full px-4 py-2 pl-9 rounded-xl border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-accent/50"
        />
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
      </div>

      {/* Status filter */}
      <div className="flex gap-2 flex-wrap items-center">
        {(['all','live','pending','rejected','expired','sold'] as const).map(s => (
          <button key={s} onClick={() => { setListStatus(s as any); setListPage(1); }}
            className={`text-xs px-3 py-1.5 rounded-lg border transition-colors ${listStatus === s ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:text-foreground hover:border-foreground/30'}`}>
            {STATUS_LABEL[s] ?? 'Toutes'}
            {s !== 'all' && data && ` (${listings.length})`}
          </button>
        ))}
        {(listStatus !== 'all' || listSearch || listVehType) && (
          <button onClick={() => { setListStatus('all'); setListSearch(''); setListVehType(''); setListPage(1); }}
            className="ml-auto flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground border border-border rounded-lg px-2.5 py-1.5 hover:bg-muted transition-colors focus:outline-none">
            <X className="w-3 h-3" /> Effacer
          </button>
        )}
      </div>

      {/* Vehicle type filter + sort row */}
      <div className="flex gap-2 flex-wrap items-center">
        {[
          { v: '', label: 'Tous types' },
          { v: 'car', label: 'Voitures' },
          { v: 'motorbike', label: 'Motos' },
          { v: 'van', label: 'Vans' },
          { v: 'ev', label: 'Électriques' },
        ].map(({ v, label }) => (
          <button key={v} onClick={() => { setListVehType(v); setListPage(1); }}
            className={`text-xs px-3 py-1.5 rounded-lg border transition-colors ${listVehType === v ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:text-foreground hover:border-foreground/30'}`}>
            {label}
          </button>
        ))}
        <select
          value={listSort}
          onChange={e => { setListSort(e.target.value as any); setListPage(1); }}
          className="ml-auto text-xs rounded-lg border border-border bg-background px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-accent/50 flex items-center gap-1"
        >
          <option value="newest">Plus récents</option>
          <option value="views">Plus vus</option>
          <option value="price_asc">Prix croissant</option>
          <option value="price_desc">Prix décroissant</option>
        </select>
      </div>

      {/* Expiring soon warning */}
      {expiringSoon.length > 0 && (
        <div className="flex items-start gap-2.5 bg-amber-50 border border-amber-200 text-amber-800 rounded-xl px-4 py-3 text-sm">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-amber-500" />
          <div>
            <span className="font-semibold">{expiringSoon.length} annonce{expiringSoon.length > 1 ? 's expirent' : ' expire'} dans moins de 7 jours&nbsp;:</span>
            {' '}{expiringSoon.map((l: any, i: number) => (
              <span key={l.id}>{i > 0 ? ', ' : ''}<button onClick={() => { setListStatus('all'); setListPage(1); }} className="underline hover:text-amber-900 font-medium">{l.title || `${l.make} ${l.model}`}</button></span>
            ))}. Renouvelez-les pour garder leur visibilité.
          </div>
        </div>
      )}

      {isLoading ? (
        <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
      ) : listings.length === 0 ? (
        <div className="text-center py-16 bg-muted/20 rounded-2xl border border-dashed">
          <Car className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
          <p className="font-medium">Aucune annonce {listStatus !== 'all' ? `(${STATUS_LABEL[listStatus]})` : ''}</p>
          <button onClick={onSell} className="mt-3 text-sm text-accent hover:underline">Déposer ma première annonce →</button>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Bulk action bar */}
          {selectedListingIds.size > 0 && (
            <div className="flex items-center gap-3 bg-muted/60 border border-border rounded-xl px-4 py-2.5 text-sm flex-wrap">
              <span className="font-medium text-foreground">{selectedListingIds.size} sélectionnée{selectedListingIds.size > 1 ? 's' : ''}</span>
              <button
                disabled={bulkActionLoading}
                onClick={async () => {
                  setBulkActionLoading(true);
                  try {
                    await Promise.all([...selectedListingIds].map(id =>
                      customFetch(`/api/listings/${id}`, { method: 'PATCH', body: JSON.stringify({ status: 'paused' }), headers: { 'Content-Type': 'application/json' } })
                    ));
                    toast({ title: `✓ ${selectedListingIds.size} annonce${selectedListingIds.size > 1 ? 's désactivées' : ' désactivée'}` });
                    setSelectedListingIds(new Set());
                    refetch();
                  } catch { toast({ title: 'Erreur', variant: 'destructive' }); }
                  setBulkActionLoading(false);
                }}
                className="text-xs px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 text-amber-700 hover:bg-amber-100 transition-colors disabled:opacity-50 font-medium"
              >
                {bulkActionLoading ? <Loader2 className="w-3 h-3 animate-spin inline" /> : 'Désactiver'}
              </button>
              <button
                disabled={bulkActionLoading}
                onClick={async () => {
                  setBulkActionLoading(true);
                  try {
                    await Promise.all([...selectedListingIds].map(id =>
                      customFetch(`/api/listings/${id}`, { method: 'PATCH', body: JSON.stringify({ status: 'active' }), headers: { 'Content-Type': 'application/json' } })
                    ));
                    toast({ title: `✓ ${selectedListingIds.size} annonce${selectedListingIds.size > 1 ? 's activées' : ' activée'}` });
                    setSelectedListingIds(new Set());
                    refetch();
                  } catch { toast({ title: 'Erreur', variant: 'destructive' }); }
                  setBulkActionLoading(false);
                }}
                className="text-xs px-3 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 transition-colors disabled:opacity-50 font-medium"
              >
                {bulkActionLoading ? <Loader2 className="w-3 h-3 animate-spin inline" /> : 'Activer'}
              </button>
              <button
                onClick={() => setSelectedListingIds(new Set())}
                className="text-xs text-muted-foreground hover:text-foreground underline ml-auto"
              >
                Annuler
              </button>
            </div>
          )}

          {/* Select-all header */}
          <div className="flex items-center gap-3 px-3 py-1">
            <input
              type="checkbox"
              checked={listings.length > 0 && listings.every((l: any) => selectedListingIds.has(l.id))}
              onChange={e => {
                if (e.target.checked) {
                  setSelectedListingIds(new Set(listings.map((l: any) => l.id)));
                } else {
                  setSelectedListingIds(new Set());
                }
              }}
              className="w-3.5 h-3.5 rounded accent-accent cursor-pointer"
              title="Tout sélectionner"
            />
            <span className="text-xs text-muted-foreground">Tout sélectionner</span>
          </div>

          {listings.map((l: any) => {
            const thumb = (() => { try { const imgs = JSON.parse(l.images || '[]'); return imgs[0] ? `/api/objects/${imgs[0]}` : null; } catch { return null; } })();
            return (
              <div key={l.id} className="flex items-center gap-4 bg-card border border-border rounded-xl p-3 hover:border-accent/40 transition-colors">
                <input
                  type="checkbox"
                  checked={selectedListingIds.has(l.id)}
                  onChange={e => {
                    setSelectedListingIds(prev => {
                      const next = new Set(prev);
                      if (e.target.checked) next.add(l.id); else next.delete(l.id);
                      return next;
                    });
                  }}
                  onClick={e => e.stopPropagation()}
                  className="w-3.5 h-3.5 rounded accent-accent cursor-pointer flex-shrink-0"
                />
                <div className="w-16 h-12 rounded-lg bg-muted flex-shrink-0 overflow-hidden">
                  {thumb ? <img src={thumb} alt="" className="w-full h-full object-cover" /> : <Car className="w-5 h-5 text-muted-foreground m-auto mt-3" />}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-sm font-medium truncate">{l.title || `${l.make} ${l.model}`}</p>
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_BADGE[l.status] ?? 'bg-muted text-muted-foreground'}`}>
                      {STATUS_LABEL[l.status] ?? l.status}
                    </span>
                    {l.isFeatured && l.featuredUntil && new Date(l.featuredUntil) > new Date() && (() => {
                      const hoursLeft = (new Date(l.featuredUntil).getTime() - Date.now()) / 3_600_000;
                      const urgent = hoursLeft < 24;
                      return (
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium flex items-center gap-1 ${urgent ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'}`}>
                          ⚡ Boosté{urgent && ` — expire dans ${Math.round(hoursLeft)}h`}
                        </span>
                      );
                    })()}
                  </div>
                  <p className="text-xs text-muted-foreground flex items-center gap-2">
                    {l.price?.toLocaleString('fr-FR')} FCFA · {l.views ?? 0} vues{l.savedCount != null ? ` · ${l.savedCount} ♥` : ''}
                    {l.status === 'live' && (
                      <button
                        type="button"
                        onClick={() => {
                          const newPriceStr = prompt(`Nouveau prix pour "${l.title || `${l.make} ${l.model}`}" (actuel : ${l.price?.toLocaleString('fr-FR')} FCFA) :`, String(l.price ?? ''));
                          if (!newPriceStr) return;
                          const newPrice = parseInt(newPriceStr.replace(/\s/g, ''), 10);
                          if (isNaN(newPrice) || newPrice <= 0) { alert('Prix invalide'); return; }
                          customFetch(`/api/listings/${l.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ price: newPrice }),
                            headers: { 'Content-Type': 'application/json' },
                          }).then(() => {
                            toast({ title: '✓ Prix mis à jour', description: `Nouveau prix : ${newPrice.toLocaleString('fr-FR')} FCFA` });
                            refetch();
                          }).catch(() => toast({ title: 'Erreur', variant: 'destructive' }));
                        }}
                        className="text-[10px] px-1.5 py-0.5 rounded border border-border hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                        title="Modifier le prix"
                      >
                        Modifier prix
                      </button>
                    )}
                    {l.status === 'live' && (
                      <select
                        value={l.condition ?? 'used'}
                        onChange={e => {
                          customFetch(`/api/listings/${l.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ condition: e.target.value }),
                            headers: { 'Content-Type': 'application/json' },
                          }).then(() => { toast({ title: '✓ Condition mise à jour' }); refetch(); })
                            .catch(() => toast({ title: 'Erreur', variant: 'destructive' }));
                        }}
                        className="text-[10px] px-1.5 py-0.5 rounded border border-border bg-background text-muted-foreground cursor-pointer"
                        title="Modifier la condition"
                      >
                        <option value="new">Neuf</option>
                        <option value="used">Occasion</option>
                        <option value="damaged">Endommagé</option>
                      </select>
                    )}
                  </p>
                  {(l.status === 'live' || l.status === 'expired') && l.expiresAt && (
                    <p className={`text-xs mt-0.5 ${l.status === 'expired' ? 'text-amber-600' : 'text-muted-foreground'}`}>
                      {l.status === 'expired' ? '⚠ Expirée le ' : 'Expire le '}
                      {new Date(l.expiresAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })}
                      {(() => {
                        const days = Math.ceil((new Date(l.expiresAt).getTime() - Date.now()) / 86400000);
                        return l.status === 'live' && days >= 0 && days <= 30 ? ` (${days}j restants)` : '';
                      })()}
                    </p>
                  )}
                  {l.status === 'rejected' && l.rejectionReason && (
                    <p className="text-xs text-red-600 mt-0.5">↳ {l.rejectionReason}</p>
                  )}
                </div>
                <div className="flex gap-1.5 shrink-0 flex-wrap justify-end">
                  <button
                    onClick={() => window.open(`/listings/${l.id}`, '_blank')}
                    className="text-xs px-2.5 py-1.5 rounded-lg border border-border hover:bg-muted transition-colors flex items-center gap-1"
                    title="Voir l'annonce publique"
                  >
                    <Eye className="w-3 h-3" /> Aperçu
                  </button>
                  <button onClick={() => setLocation(`/sell/modifier/${l.id}`)}
                    className="text-xs px-2.5 py-1.5 rounded-lg border border-border hover:bg-muted transition-colors">
                    Modifier
                  </button>
                  {l.status === 'live' && (
                    <button onClick={() => setLocation(`/sell/boost/${l.id}`)}
                      className="text-xs px-2.5 py-1.5 rounded-lg border border-accent text-accent hover:bg-accent/10 transition-colors">
                      Booster
                    </button>
                  )}
                  {l.status === 'live' && (
                    <button
                      disabled={actionId === l.id}
                      onClick={async () => {
                        if (!confirm('Marquer cet véhicule comme vendu ?')) return;
                        setActionId(l.id);
                        try {
                          await markSold.mutateAsync({ listingId: l.id });
                          toast({ title: 'Annonce marquée comme vendue ✓' });
                          refetch();
                        } catch { toast({ title: 'Erreur', variant: 'destructive' }); }
                        setActionId(null);
                      }}
                      className="text-xs px-2.5 py-1.5 rounded-lg border border-border text-muted-foreground hover:border-muted-foreground transition-colors disabled:opacity-50"
                    >
                      {actionId === l.id ? <Loader2 className="w-3 h-3 animate-spin inline" /> : 'Vendu'}
                    </button>
                  )}
                  {l.status === 'rejected' && (
                    <button
                      disabled={actionId === l.id}
                      onClick={() => setLocation(`/sell/modifier/${l.id}`)}
                      className="text-xs px-2.5 py-1.5 rounded-lg border border-amber-300 text-amber-700 hover:bg-amber-50 transition-colors disabled:opacity-50"
                      title="Corriger et relancer pour validation"
                    >
                      Relancer
                    </button>
                  )}
                  {l.status === 'expired' && (
                    <button
                      disabled={actionId === l.id}
                      onClick={async () => {
                        if (!confirm('Prolonger cette annonce ? Elle sera remise en attente de validation.')) return;
                        setActionId(l.id);
                        try {
                          await renewListing.mutateAsync({ listingId: l.id, data: {} as any });
                          toast({ title: 'Annonce prolongée ✓', description: 'Elle est en attente de validation.' });
                          refetch();
                        } catch { toast({ title: 'Erreur', variant: 'destructive' }); }
                        setActionId(null);
                      }}
                      className="text-xs px-2.5 py-1.5 rounded-lg border border-accent text-accent hover:bg-accent/10 transition-colors disabled:opacity-50"
                    >
                      {actionId === l.id ? <Loader2 className="w-3 h-3 animate-spin inline" /> : 'Prolonger'}
                    </button>
                  )}
                  <button
                    disabled={actionId === l.id}
                    onClick={async () => {
                      if (!confirm('Dupliquer cette annonce ? Elle sera créée en brouillon (en attente de validation).')) return;
                      setActionId(l.id);
                      try {
                        const dup: any = await customFetch(`/api/listings/${l.id}/duplicate`, { method: 'POST' });
                        toast({ title: 'Annonce dupliquée ✓', description: 'Elle est en attente de validation.' });
                        refetch();
                        setLocation(`/sell/modifier/${dup.id}`);
                      } catch { toast({ title: 'Erreur', variant: 'destructive' }); }
                      setActionId(null);
                    }}
                    className="text-xs px-2.5 py-1.5 rounded-lg border border-border text-muted-foreground hover:border-muted-foreground transition-colors disabled:opacity-50"
                  >
                    Dupliquer
                  </button>
                  {l.status === 'sold' && (
                    <button
                      onClick={() => window.open(`/api/listings/${l.id}/invoice`, '_blank')}
                      className="text-xs px-2.5 py-1.5 rounded-lg border border-blue-300 text-blue-700 hover:bg-blue-50 transition-colors"
                    >
                      📄 Facture
                    </button>
                  )}
                  {/* Delete listing — only for non-live/non-pending (sold, rejected, expired) */}
                  {['sold', 'rejected', 'expired'].includes(l.status) && (
                    <button
                      disabled={actionId === l.id}
                      onClick={async () => {
                        if (!confirm('Supprimer définitivement cette annonce ? Cette action est irréversible.')) return;
                        setActionId(l.id);
                        try {
                          await deleteListing.mutateAsync({ listingId: l.id });
                          toast({ title: 'Annonce supprimée ✓' });
                          refetch();
                        } catch { toast({ title: 'Erreur lors de la suppression', variant: 'destructive' }); }
                        setActionId(null);
                      }}
                      className="text-xs px-2.5 py-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 transition-colors disabled:opacity-50"
                    >
                      {actionId === l.id ? <Loader2 className="w-3 h-3 animate-spin inline" /> : 'Supprimer'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {pages > 1 && (
        <div className="flex gap-2 items-center justify-center pt-2">
          <button disabled={listPage <= 1} onClick={() => setListPage(p => p - 1)}
            className="text-sm px-3 py-1.5 rounded-lg border border-border hover:bg-muted disabled:opacity-40 transition-colors">
            ← Précédent
          </button>
          <span className="text-sm text-muted-foreground">{listPage}/{pages}</span>
          <button disabled={listPage >= pages} onClick={() => setListPage(p => p + 1)}
            className="text-sm px-3 py-1.5 rounded-lg border border-border hover:bg-muted disabled:opacity-40 transition-colors">
            Suivant →
          </button>
        </div>
      )}
    </div>
  );
}

function BranchesEditor({ raw, onSave }: { raw?: string | null; onSave: (v: string | null) => Promise<void> }) {
  const { toast } = useToast();

  const [committed, setCommitted] = useState<Branch[]>(() => parseBranches(raw));
  const [drafts,    setDrafts]    = useState<Branch[]>(() => parseBranches(raw));
  const [saving,    setSaving]    = useState<string | null>(null);

  // Sync both states when the server data changes (e.g. after a refetch)
  useEffect(() => {
    const parsed = parseBranches(raw);
    setCommitted(parsed);
    setDrafts(parsed);
  }, [raw]);

  const addBranch = () =>
    setDrafts(prev => [...prev, {
      id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      name: '', city: '', address: '', phone: '', openingHours: '', lat: '', lng: '',
    }]);

  const updateField = (id: string, field: keyof Branch, value: string) =>
    setDrafts(prev => prev.map(b => b.id === id ? { ...b, [field]: value } : b));

  /**
   * Core save: build the server payload from committed rows + the current draft
   * for `id`, optionally merged with `patch` (e.g. updated openingHours from the
   * hours editor). Using `patch` avoids the stale-state problem when the hours
   * editor triggers a save before React has flushed the updateField state change.
   */
  const saveBranchWith = async (id: string, patch: Partial<Branch> = {}) => {
    const currentDraft = drafts.find(b => b.id === id);
    if (!currentDraft) return;
    const draft: Branch = { ...currentDraft, ...patch };

    // Apply the patch to local draft state too (e.g. openingHours update)
    if (Object.keys(patch).length > 0) {
      setDrafts(prev => prev.map(b => b.id === id ? draft : b));
    }

    if (!draft.name.trim()) { toast({ title: 'Le nom est requis',    variant: 'destructive' }); return; }
    if (!draft.city.trim()) { toast({ title: 'La ville est requise', variant: 'destructive' }); return; }

    const alreadyCommitted = committed.some(b => b.id === id);
    const nextCommitted: Branch[] = alreadyCommitted
      ? committed.map(b => b.id === id ? draft : b)
      : [...committed, draft];

    setSaving(id);
    try {
      await onSave(nextCommitted.length > 0 ? JSON.stringify(nextCommitted) : null);
      setCommitted(nextCommitted);
      toast({ title: 'Succursale enregistrée ✓' });
    } catch {
      toast({ title: 'Erreur lors de l\'enregistrement', variant: 'destructive' });
    } finally { setSaving(null); }
  };

  /** Remove a branch. Optimistic UI; rolls back on API failure. */
  const removeBranch = async (id: string) => {
    const prevDrafts = drafts;
    const nextCommitted = committed.filter(b => b.id !== id);
    setDrafts(prev => prev.filter(b => b.id !== id)); // optimistic
    setSaving(id);
    try {
      await onSave(nextCommitted.length > 0 ? JSON.stringify(nextCommitted) : null);
      setCommitted(nextCommitted);
      toast({ title: 'Succursale supprimée' });
    } catch {
      setDrafts(prevDrafts); // roll back
      toast({ title: 'Erreur lors de la suppression', variant: 'destructive' });
    } finally { setSaving(null); }
  };

  return (
    <div className="space-y-3">
      {drafts.map(b => (
        <div key={b.id} className="bg-muted/40 rounded-xl p-4 space-y-4 border border-border">
          {/* ── Contact fields ── */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <p className="text-xs text-muted-foreground mb-1">Nom de la succursale *</p>
              <input {...nameProps} value={b.name} onChange={e => updateField(b.id, 'name', e.target.value)}
                placeholder="Ex : Succursale Zone 4"
                className="w-full px-3 py-2 text-sm rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-accent" />
              <div className="flex items-center gap-2 flex-wrap mt-1.5">
                <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground w-7 shrink-0">H3</span>
                <button type="button" title="Gras" onClick={() => updateField(b.id, 'nameBold', (b.nameBold == null ? true : !b.nameBold) as any)}
                  className={`w-6 h-6 rounded text-xs font-bold flex items-center justify-center focus:outline-none transition-colors shrink-0 ${b.nameBold ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted'}`}>B</button>
                <button type="button" title="Majuscules" onClick={() => updateField(b.id, 'nameCaps', (b.nameCaps == null ? true : !b.nameCaps) as any)}
                  className={`px-1.5 h-6 rounded text-[10px] font-medium flex items-center justify-center focus:outline-none transition-colors shrink-0 ${b.nameCaps ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted'}`}>AA</button>
                <span className="w-px h-4 bg-border mx-0.5 shrink-0" />
                {([{ value: '', label: 'Défaut' }, { value: 'xs', label: 'XS' }, { value: 'sm', label: 'S' }, { value: 'base', label: 'M' }, { value: 'lg', label: 'L' }, { value: 'xl', label: 'XL' }] as const).map(opt => (
                  <button key={opt.value} type="button" onClick={() => {
                    if (opt.value === '') {
                      // "Défaut" = revert this branch name entirely to the global title styles:
                      // clear bold/caps/font overrides too, not just the size
                      setDrafts(prev => prev.map(x => x.id === b.id ? { ...x, nameSize: '', nameBold: null, nameCaps: null, nameFont: '' } : x));
                    } else {
                      updateField(b.id, 'nameSize', opt.value as any);
                    }
                  }}
                    className={`${opt.value === '' ? 'px-2' : 'w-7'} h-6 rounded text-[10px] font-medium border transition-colors focus:outline-none ${(b.nameSize ?? '') === opt.value ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:bg-muted'}`}>
                    {opt.label}
                  </button>
                ))}
                <select value={b.nameFont ?? ''} onChange={e => updateField(b.id, 'nameFont', e.target.value as any)}
                  className="h-6 px-1 rounded border border-border bg-background text-[10px] text-foreground focus:outline-none focus:ring-1 focus:ring-ring">
                  <option value="">Défaut</option>
                  <option value="serif">Serif</option>
                  <option value="monospace">Mono</option>
                  <option value="cursive">Déco</option>
                </select>
              </div>
            </div>
            <div>
              <p className="text-xs text-muted-foreground mb-1">Ville *</p>
              <input {...nameProps} value={b.city} onChange={e => updateField(b.id, 'city', e.target.value)}
                placeholder="Ex : Abidjan"
                className="w-full px-3 py-2 text-sm rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-accent" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground mb-1">Adresse</p>
              <input {...nameProps} value={b.address} onChange={e => updateField(b.id, 'address', e.target.value)}
                placeholder="Ex : Rue des Jardins, Zone 4"
                className="w-full px-3 py-2 text-sm rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-accent" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground mb-1">Téléphone</p>
              <input {...plainProps} value={b.phone} onChange={e => updateField(b.id, 'phone', e.target.value)}
                placeholder="Ex : +225 07 00 00 00 00"
                className="w-full px-3 py-2 text-sm rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-accent" />
            </div>
          </div>

          {/* ── Map position ── */}
          <BranchLocator branch={b} onLocated={(lat, lng) => {
            updateField(b.id, 'lat', lat);
            updateField(b.id, 'lng', lng);
          }} />

          {/* ── Opening hours ── */}
          <div className="border-t border-border pt-3">
            <p className="text-xs text-muted-foreground font-medium mb-2 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" />Horaires d'ouverture de cette succursale
            </p>
            <OpeningHoursEditor
              value={b.openingHours || null}
              onSave={async v => { await saveBranchWith(b.id, { openingHours: v }); }}
            />
          </div>

          {/* ── Row actions ── */}
          <div className="flex justify-end gap-2 border-t border-border pt-3">
            <button type="button" disabled={saving === b.id} onClick={() => removeBranch(b.id)}
              className="text-xs text-destructive hover:text-destructive/80 flex items-center gap-1 px-3 py-1.5 rounded-lg border border-destructive/30 hover:bg-destructive/5 transition-colors disabled:opacity-50">
              {saving === b.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Trash2 className="w-3 h-3" />}
              Supprimer
            </button>
            <button type="button" disabled={saving === b.id} onClick={() => saveBranchWith(b.id)}
              className="text-xs bg-accent text-accent-foreground px-3 py-1.5 rounded-lg hover:bg-accent/90 transition-colors flex items-center gap-1 disabled:opacity-50">
              {saving === b.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
              Enregistrer
            </button>
          </div>
        </div>
      ))}
      <button type="button" onClick={addBranch}
        className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground border border-dashed border-border rounded-xl px-4 py-3 w-full hover:border-accent/50 transition-colors">
        <Plus className="w-4 h-4" /> Ajouter une succursale
      </button>
    </div>
  );
}

// ── Dealer Callback Leads (rappel requests) ───────────────────────────────────

const CALLBACK_STATUS_LABELS: Record<string, string> = {
  new:       'Nouveau',
  contacted: 'Contacté',
  converted: 'Converti',
  lost:      'Perdu',
};
const CALLBACK_STATUS_CLASSES: Record<string, string> = {
  new:       'bg-blue-100 text-blue-700',
  contacted: 'bg-amber-100 text-amber-700',
  converted: 'bg-emerald-100 text-emerald-700',
  lost:      'bg-red-100 text-red-600',
};

export function DealerCallbackLeads({ dealerId }: { dealerId: number }) {
  const qcCB = useQueryClient();

  const { data: callbackLeads, isLoading } = useQuery<any[]>({
    queryKey: ['dealerCallbackLeads', dealerId],
    queryFn: () => customFetch<any[]>(`/api/dealers/${dealerId}/leads`),
    staleTime: 30_000,
  });

  const markContacted = async (leadId: number) => {
    try {
      await customFetch(`/api/dealers/${dealerId}/leads/${leadId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'contacted' }),
      });
      qcCB.invalidateQueries({ queryKey: ['dealerCallbackLeads', dealerId] });
    } catch {}
  };

  const leads = Array.isArray(callbackLeads) ? callbackLeads : [];

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-10">
        <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (leads.length === 0) {
    return (
      <div className="bg-card border border-border rounded-2xl p-10 text-center">
        <Phone className="w-8 h-8 text-muted-foreground/30 mx-auto mb-3" />
        <p className="text-sm text-muted-foreground">Aucune demande de rappel pour le moment.</p>
      </div>
    );
  }

  return (
    <div className="bg-card border border-border rounded-2xl overflow-hidden divide-y divide-border">
      {leads.map((lead: any) => (
        <div key={lead.id} className="p-4 flex items-start gap-4">
          {/* Avatar */}
          <div className="w-10 h-10 rounded-full bg-accent/10 flex items-center justify-center text-accent font-bold text-sm flex-shrink-0">
            {(lead.name ?? 'U').charAt(0).toUpperCase()}
          </div>
          {/* Content */}
          <div className="flex-1 min-w-0 space-y-0.5">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-semibold text-sm text-foreground truncate">{lead.name}</span>
              <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${CALLBACK_STATUS_CLASSES[lead.status] ?? 'bg-muted text-muted-foreground'}`}>
                {CALLBACK_STATUS_LABELS[lead.status] ?? lead.status}
              </span>
            </div>
            <a href={`tel:${lead.phone}`} className="text-xs text-accent hover:underline font-medium">{lead.phone}</a>
            {lead.email && <p className="text-xs text-muted-foreground">{lead.email}</p>}
            {lead.vehicleInterest && <p className="text-xs text-muted-foreground">🚗 {lead.vehicleInterest}</p>}
            {lead.preferredTime && <p className="text-xs text-muted-foreground">⏰ {lead.preferredTime}</p>}
            {lead.message && <p className="text-xs text-muted-foreground italic truncate">"{lead.message}"</p>}
            <p className="text-[10px] text-muted-foreground/60 mt-0.5">
              {lead.createdAt ? new Date(lead.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''}
            </p>
          </div>
          {/* Action */}
          {lead.status === 'new' && (
            <button
              type="button"
              onClick={() => markContacted(lead.id)}
              className="flex-shrink-0 text-xs px-3 py-1.5 rounded-lg bg-amber-100 text-amber-700 hover:bg-amber-200 transition-colors font-medium"
            >
              Marquer comme contacté
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

// ── Dealer Leads (buyer inquiries) ────────────────────────────────────────────

export function DealerLeads({ dealerId, onUnreadCountChange }: { dealerId: number; onUnreadCountChange?: (count: number) => void }) {
  const [, setLocation] = useLocation();
  const [filter, setFilter] = React.useState<'all' | 'unread' | 'replied'>('all');

  const { data: conversations, isLoading } = useQuery<any[]>({
    queryKey: ['dealerLeads', dealerId],
    queryFn: () => customFetch<any[]>('/api/conversations'),
    staleTime: 30_000,
  });

  // Filter to only conversations where the dealer is the seller
  const leads = React.useMemo(() => {
    if (!Array.isArray(conversations)) return [];
    return conversations.filter((c: any) => c.sellerId !== c.buyerId);
  }, [conversations]);

  const unreadCount = React.useMemo(() => leads.filter((c: any) => (c.unreadCount ?? 0) > 0).length, [leads]);

  React.useEffect(() => {
    onUnreadCountChange?.(unreadCount);
  }, [unreadCount, onUnreadCountChange]);

  const filtered = React.useMemo(() => {
    if (filter === 'unread') return leads.filter((c: any) => (c.unreadCount ?? 0) > 0);
    if (filter === 'replied') return leads.filter((c: any) => (c.unreadCount ?? 0) === 0 && c.lastMessage);
    return leads;
  }, [leads, filter]);

  const formatRelativeTime = (dateStr: string | null | undefined) => {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    const now = new Date();
    const diffMs = now.getTime() - d.getTime();
    const diffMin = Math.floor(diffMs / 60000);
    if (diffMin < 1) return "À l'instant";
    if (diffMin < 60) return `Il y a ${diffMin} min`;
    const diffH = Math.floor(diffMin / 60);
    if (diffH < 24) return `Il y a ${diffH}h`;
    const diffD = Math.floor(diffH / 24);
    if (diffD === 1) return 'Hier';
    if (diffD < 7) return `Il y a ${diffD}j`;
    return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-bold mb-1 flex items-center gap-2">
          <MessageCircle className="w-4 h-4 text-accent" />Leads — Demandes acheteurs
        </h2>
        <p className="text-sm text-muted-foreground">Toutes les conversations initiées par des acheteurs sur vos annonces.</p>
      </div>

      {/* Filter bar */}
      <div className="flex gap-2">
        {(['all', 'unread', 'replied'] as const).map(f => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors focus:outline-none ${
              filter === f ? 'bg-accent text-accent-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/80'
            }`}
          >
            {f === 'all' ? 'Tous' : f === 'unread' ? `Non lus${unreadCount > 0 ? ` (${unreadCount})` : ''}` : 'Répondus'}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="bg-card border border-border rounded-2xl p-12 text-center">
          <MessageCircle className="w-10 h-10 text-muted-foreground/30 mx-auto mb-3" />
          <p className="text-sm text-muted-foreground">
            {filter === 'unread' ? 'Aucun message non lu.' : filter === 'replied' ? 'Aucune conversation répondue.' : 'Aucune demande acheteur pour le moment.'}
          </p>
        </div>
      ) : (
        <div className="bg-card border border-border rounded-2xl overflow-hidden divide-y divide-border">
          {filtered.map((conv: any) => {
            const buyerName = conv.otherUser?.name ?? 'Acheteur';
            const listingTitle = conv.listing?.title ?? 'Annonce';
            const lastMsg = conv.lastMessage?.body ?? '';
            const lastTime = conv.lastMessage?.createdAt ?? conv.lastMessageAt;
            const unread = (conv.unreadCount ?? 0) > 0;
            return (
              <div key={conv.id} className="flex items-start gap-4 p-4 hover:bg-muted/30 transition-colors">
                {/* Avatar */}
                <div className={`w-10 h-10 rounded-full flex-shrink-0 flex items-center justify-center text-sm font-bold ${unread ? 'bg-accent text-accent-foreground' : 'bg-primary/10 text-primary'}`}>
                  {conv.otherUser?.avatarUrl
                    ? <img src={conv.otherUser.avatarUrl} alt="" className="w-full h-full object-cover rounded-full" />
                    : buyerName.split(' ').map((w: string) => w[0]).join('').toUpperCase().slice(0, 2) || '?'
                  }
                </div>
                {/* Content */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2 mb-0.5">
                    <span className={`text-sm font-semibold truncate ${unread ? 'text-foreground' : 'text-muted-foreground'}`}>{buyerName}</span>
                    <span className="text-[10px] text-muted-foreground flex-shrink-0">{formatRelativeTime(lastTime)}</span>
                  </div>
                  <p className="text-xs text-accent font-medium truncate mb-0.5">{listingTitle}</p>
                  <p className={`text-xs truncate ${unread ? 'text-foreground font-medium' : 'text-muted-foreground'}`}>{lastMsg || 'Nouvelle conversation'}</p>
                </div>
                {/* Actions */}
                <div className="flex items-center gap-2 flex-shrink-0">
                  {unread && (
                    <span className="w-2 h-2 rounded-full bg-accent flex-shrink-0" />
                  )}
                  <button
                    type="button"
                    onClick={() => setLocation(`/messages/${conv.id}`)}
                    className="text-xs px-3 py-1.5 rounded-lg bg-accent text-accent-foreground hover:bg-accent/90 transition-colors font-medium flex-shrink-0"
                  >
                    Répondre
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

// ── Self-contained stats section ─────────────────────────────────────────────
export function DealerStatsSection({ dealerId, stats, allListingsForStats }: { dealerId: number; stats: any; allListingsForStats: any }) {
  const { toast } = useToast();
  const token = localStorage.getItem('automoto_token') ?? '';
  const [statsPeriod, setStatsPeriod] = React.useState<'7j' | '30j' | '90j'>('30j');
  const [statementMonth, setStatementMonth] = React.useState<string>(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });
  const [statementLoading, setStatementLoading] = React.useState(false);
  const handleDownloadStatement = async () => {
    setStatementLoading(true);
    try {
      const res = await fetch(`/api/dealers/${dealerId}/statement?month=${statementMonth}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Erreur serveur');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `relevé-${statementMonth}.csv`; a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast({ title: 'Téléchargement impossible', variant: 'destructive' });
    } finally { setStatementLoading(false); }
  };
  const allListings: any[] = (allListingsForStats as any)?.items ?? [];
  const topByViews = [...allListings].sort((a, b) => (b.views ?? 0) - (a.views ?? 0)).slice(0, 8);
  const maxViews = Math.max(1, ...topByViews.map(l => l.views ?? 0));
  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h2 className="text-lg font-bold mb-1">Statistiques</h2>
          <p className="text-sm text-muted-foreground">Performance de votre vitrine en temps réel.</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1 bg-muted rounded-lg p-1">
            {(['7j', '30j', '90j'] as const).map(p => (
              <button key={p} type="button" onClick={() => setStatsPeriod(p)}
                className={`text-xs px-3 py-1.5 rounded-md font-medium transition-colors ${statsPeriod === p ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}>
                {p}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <input type="month" value={statementMonth} onChange={e => setStatementMonth(e.target.value)}
              className="text-xs border border-border rounded-md px-2 py-1.5 bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
              max={`${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`} />
            <Button variant="outline" size="sm" onClick={handleDownloadStatement} disabled={statementLoading}
              className="flex items-center gap-1.5 text-xs">
              {statementLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
              Télécharger relevé
            </Button>
          </div>
        </div>
      </div>
      {stats ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {[
            { label: 'Vues totales', value: (stats as any).totalViews ?? 0, color: 'purple' },
            { label: 'Contacts', value: (stats as any).totalConversations ?? 0, color: 'blue' },
            { label: 'Actives', value: (stats as any).activeListed ?? 0, color: 'green' },
            { label: 'Vendues', value: (stats as any).totalSold ?? 0, color: 'amber' },
          ].map(({ label, value, color }) => (
            <div key={label} className={`bg-${color}-50 dark:bg-${color}-950/20 rounded-2xl p-5`}>
              <p className={`text-3xl font-bold text-${color}-600 dark:text-${color}-400`}>{value.toLocaleString('fr-FR')}</p>
              <p className="text-xs text-muted-foreground mt-1">{label}</p>
            </div>
          ))}
        </div>
      ) : <div className="text-sm text-muted-foreground">Chargement…</div>}
      {topByViews.length > 0 && (
        <div className="bg-card border border-border rounded-2xl p-5">
          <h3 className="text-sm font-semibold mb-4 flex items-center gap-2"><Eye className="w-4 h-4 text-purple-500" />Top annonces par vues</h3>
          <div className="space-y-3">
            {topByViews.map((l, i) => {
              const pct = Math.round(((l.views ?? 0) / maxViews) * 100);
              return (
                <div key={l.id} className="flex items-center gap-3">
                  <span className="text-xs text-muted-foreground w-4 text-right flex-shrink-0">{i + 1}</span>
                  <div className="flex-grow min-w-0">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-medium truncate max-w-[200px]">{l.make} {l.model} {l.year}</span>
                      <span className="text-xs text-muted-foreground ml-2 flex-shrink-0">{(l.views ?? 0).toLocaleString('fr-FR')} vues</span>
                    </div>
                    <div className="h-2 bg-muted rounded-full overflow-hidden">
                      <div className="h-full bg-purple-500 rounded-full transition-all" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Self-contained avis section ───────────────────────────────────────────────
export function DealerAvisSection({ dealerId }: { dealerId: number }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const token = localStorage.getItem('automoto_token') ?? '';
  const { data: avisData, isLoading } = useQuery({
    queryKey: ['dealerAvisSection', dealerId],
    queryFn: () => customFetch<any>(`/api/dealers/${dealerId}/reviews`),
    enabled: !!dealerId,
  });
  const [replyTexts, setReplyTexts] = React.useState<Record<number, string>>({});
  const [replyActive, setReplyActive] = React.useState<number | null>(null);
  const [replyLoading, setReplyLoading] = React.useState<number | null>(null);
  const reviewsList: any[] = (avisData as any)?.items ?? [];
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['dealerAvisSection', dealerId] });
    qc.invalidateQueries({ queryKey: ['dealerReviews', dealerId] });
  };
  const submitReply = async (reviewId: number) => {
    const text = replyTexts[reviewId] ?? '';
    if (!text.trim()) return;
    setReplyLoading(reviewId);
    try {
      await customFetch(`/api/dealers/${dealerId}/reviews/${reviewId}/reply`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ reply: text }),
      } as any);
      invalidate(); setReplyActive(null);
      toast({ title: 'Réponse publiée ✓' });
    } catch { toast({ title: 'Erreur', variant: 'destructive' }); }
    finally { setReplyLoading(null); }
  };
  const avgRating = reviewsList.length ? (reviewsList.reduce((s, r) => s + r.rating, 0) / reviewsList.length).toFixed(1) : null;
  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h2 className="text-lg font-bold mb-1 flex items-center gap-2"><Star className="w-4 h-4 text-amber-400" />Avis clients</h2>
          <p className="text-sm text-muted-foreground">Répondez aux avis laissés par vos acheteurs.</p>
        </div>
        {avgRating && (
          <div className="flex items-center gap-2 bg-amber-50 dark:bg-amber-950/20 rounded-xl px-4 py-2">
            <Star className="w-4 h-4 text-amber-400 fill-amber-400" />
            <span className="text-lg font-bold text-amber-600">{avgRating}</span>
            <span className="text-xs text-muted-foreground">/ 5 · {reviewsList.length} avis</span>
          </div>
        )}
      </div>
      {isLoading && <div className="text-sm text-muted-foreground">Chargement…</div>}
      {!isLoading && reviewsList.length === 0 && (
        <div className="bg-card border border-border rounded-2xl p-8 text-center text-muted-foreground text-sm">Aucun avis pour le moment.</div>
      )}
      {reviewsList.map((r: any) => (
        <div key={r.id} className="bg-card border border-border rounded-2xl p-5 space-y-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-full bg-accent/20 flex items-center justify-center text-accent font-semibold text-sm flex-shrink-0">
              {(r.userName ?? 'A')[0].toUpperCase()}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="text-sm font-semibold">{r.userName ?? 'Anonyme'}</p>
                <div className="flex items-center gap-0.5">
                  {[1,2,3,4,5].map(i => (
                    <Star key={i} className={`w-3.5 h-3.5 ${i <= r.rating ? 'text-amber-400 fill-amber-400' : 'text-muted-foreground/20'}`} />
                  ))}
                </div>
                <span className="text-xs text-muted-foreground ml-auto">
                  {new Date(r.createdAt).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}
                </span>
              </div>
              {r.comment && <p className="text-sm text-muted-foreground mt-1">{r.comment}</p>}
            </div>
          </div>
          {r.dealerReply && replyActive !== r.id && (
            <div className="ml-12 bg-muted/40 rounded-xl p-3 border border-border/60">
              <p className="text-xs font-semibold mb-1">Votre réponse</p>
              <p className="text-sm text-muted-foreground">{r.dealerReply}</p>
              <button onClick={() => { setReplyActive(r.id); setReplyTexts(t => ({ ...t, [r.id]: r.dealerReply })); }}
                className="text-xs text-accent hover:underline mt-1 focus:outline-none">Modifier</button>
            </div>
          )}
          {replyActive === r.id ? (
            <div className="ml-12 space-y-2">
              <textarea {...proseProps} value={replyTexts[r.id] ?? ''} onChange={e => setReplyTexts(t => ({ ...t, [r.id]: e.target.value }))}
                onBlur={e => { const v = capSentences(e.target.value); if (v !== e.target.value) setReplyTexts(t => ({ ...t, [r.id]: v })); }}
                placeholder="Rédigez votre réponse publique…" rows={3}
                className="w-full text-sm border border-border rounded-xl px-3 py-2 bg-background resize-none focus:outline-none focus:ring-1 focus:ring-accent" />
              <div className="flex gap-2">
                <button onClick={() => submitReply(r.id)} disabled={!replyTexts[r.id]?.trim() || replyLoading === r.id}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-accent text-accent-foreground rounded-lg text-xs font-medium hover:bg-accent/90 disabled:opacity-50 focus:outline-none">
                  {replyLoading === r.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}Publier
                </button>
                <button onClick={() => setReplyActive(null)}
                  className="px-3 py-1.5 text-xs text-muted-foreground hover:bg-muted rounded-lg transition-colors focus:outline-none">Annuler</button>
              </div>
            </div>
          ) : (
            !r.dealerReply && (
              <div className="ml-12">
                <button onClick={() => { setReplyActive(r.id); setReplyTexts(t => ({ ...t, [r.id]: '' })); }}
                  className="text-xs text-accent hover:underline focus:outline-none">+ Répondre à cet avis</button>
              </div>
            )
          )}
        </div>
      ))}
    </div>
  );
}

export default function DealerDashboardPage() {
  const _qcTop = useQueryClient();
  React.useEffect(() => { _qcRef = _qcTop; return () => { if (_qcRef === _qcTop) _qcRef = null; }; }, [_qcTop]);
  const { user } = useAuth();
  const [, setLocation] = useLocation();
  const search = useSearch();
  const { toast } = useToast();
  const update = useUpdateDealer();
  const qc = useQueryClient();

  // Read ?section= and ?page= from the URL so external links (e.g. Mon compte)
  // can deep-link directly into a specific section and page editor.
  const urlParams = React.useMemo(() => new URLSearchParams(search), [search]);
  const initialSection = (urlParams.get('section') as Section | null) ?? 'vitrine';
  const initialPage    = urlParams.get('page') ?? undefined;

  const [section, setSection] = useState<Section>(() =>
    (['vitrine','logo','pages','content','profil','stats','annonces','rendez-vous','leads','domaine','seo','avis','membres','forfait','admin','marketplace'] as Section[]).includes(initialSection as Section)
      ? initialSection as Section
      : 'vitrine'
  );
  const [settingsOpen, setSettingsOpen] = useState<boolean>(() =>
    SETTINGS_SECTIONS.includes(
      (['vitrine','logo','pages','content','profil','stats','annonces','rendez-vous','leads','domaine','seo','avis','membres','forfait','admin','marketplace'] as Section[]).includes(initialSection as Section)
        ? initialSection as Section
        : 'vitrine'
    )
  );
  // Auto-open settings group when navigating into a settings section from anywhere
  useEffect(() => {
    if (SETTINGS_SECTIONS.includes(section)) setSettingsOpen(true);
  }, [section]);
  const [pendingBookingsCount, setPendingBookingsCount] = useState(0);
  const unreadLeadsCount = 0;
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);
  const [uploadingBannerKey, setUploadingBannerKey] = useState<string | null>(null);

  const { data: dealer, isLoading } = useGetMyDealer();
  const dealerId = (dealer as any)?.id as number | undefined;
  const { data: stats } = useGetDealerStats(dealerId!, { query: { enabled: !!dealerId } } as any);
  const { data: allListingsForStats } = useGetDealerListings(dealerId!, { limit: 500, page: 1 }, { query: { enabled: !!dealerId } } as any);
  const { data: customPages } = useQuery<any[]>({
    queryKey: ['myDealerPages'],
    queryFn: () => customFetch('/api/dealers/my/pages'),
    enabled: !!dealerId,
  });

  const isAdmin  = user?.role === 'admin';
  const hasDealer = !!dealer;

  // Helper used in real-time preview panels — reads the latest parsed displayOptions
  const getLatestDispOpts = () => { try { const _raw = ((qc.getQueryData(['/api/dealers/my']) as any)?.displayOptions ?? (dealer as any)?.displayOptions) as string | null | undefined; return _raw ? JSON.parse(_raw) : {}; } catch { return {}; } };

  // Task #227 — clean up orphaned pageBanner keys after pages load
  useEffect(() => {
    if (!dealerId || !dealer || !Array.isArray(customPages)) return;
    try {
      const cur = latestDispOptsRaw((dealer as any)?.displayOptions);
      const pageBanners: Record<string, string> = cur.pageBanners ?? {};
      if (Object.keys(pageBanners).length === 0) return;
      // Valid keys = system page tabs + custom page slugs
      const SYSTEM_TABS = ['annonces','vehicules','apropos','contact','avis','blog','guide'];
      const customSlugs = (customPages as any[]).map((p: any) => p.slug).filter(Boolean);
      const validSlugs = new Set([...SYSTEM_TABS, ...customSlugs]);
      const cleaned = Object.fromEntries(
        Object.entries(pageBanners).filter(([k]) => validSlugs.has(k))
      );
      if (Object.keys(cleaned).length !== Object.keys(pageBanners).length) {
        const newOpts = JSON.stringify({ ...cur, pageBanners: cleaned });
        const _uq40 = (old: any) => old ? { ...old, displayOptions: newOpts } : old; qc.setQueryData(['/api/dealers/my'], _uq40); qc.setQueryData([`/api/dealers/${dealerId}`], _uq40);
        queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: newOpts }) }))
          .catch(() => toast({ title: 'Erreur lors de la sauvegarde', variant: 'destructive' }));
      }
    } catch { /* non-fatal */ }
  }, [dealerId, (dealer as any)?.displayOptions, customPages]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async (field: string, value: string | null) => {
    if (!dealerId) return;
    const _run = () => update.mutateAsync({ dealerId, data: { [field]: value || null } });
    const updated = await (field === 'displayOptions' ? queueDisplayOptionsPatch(dealerId, _run) : _run());
    qc.setQueryData(['/api/dealers/my'], updated);
    qc.setQueryData([`/api/dealers/${dealerId}`], updated);
    postDisplayOptions(dealerId, (updated as any)?.displayOptions ?? null);
    toast({ title: 'Profil mis à jour ✓' });
  };

  const savePageBackground = async (color: string, key: 'pageBackground' | 'pageBackground2' = 'pageBackground') => {
    if (!dealerId) return;
    try {
      const current = latestDispOptsRaw(d?.displayOptions);
      const newOpts = JSON.stringify({ ...current, [key]: color || undefined });
      await update.mutateAsync({ dealerId, data: { displayOptions: newOpts } as any });
      postDisplayOptions(dealerId, newOpts);
      await qc.invalidateQueries({ queryKey: ['/api/dealers/my'] });
    } catch { toast({ title: 'Erreur', variant: 'destructive' }); }
  };


  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (hasDealer && (dealer as any)?.status !== 'approved' && !isAdmin) {
    const rejected = (dealer as any)?.status === 'rejected';
    return (
      <div className="container mx-auto px-4 py-16 text-center">
        <Building2 className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
        <h2 className="text-xl font-semibold mb-2">
          {rejected ? 'Demande refusée' : "Demande en attente d'approbation"}
        </h2>
        <p className="text-muted-foreground mb-6 max-w-md mx-auto">
          {rejected
            ? "Votre demande d'espace professionnel a été refusée. Contactez notre équipe pour plus d'informations."
            : "Votre demande d'espace professionnel est en cours d'examen par notre équipe. Vous y aurez accès dès qu'elle sera approuvée."}
        </p>
        <Button variant="outline" onClick={() => setLocation('/account')}>Retour à mon compte</Button>
      </div>
    );
  }

  if (!hasDealer && !isAdmin) {
    return (
      <div className="container mx-auto px-4 py-16 text-center">
        <Building2 className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
        <h2 className="text-xl font-semibold mb-2">Accès réservé aux concessionnaires</h2>
        <p className="text-muted-foreground mb-6">Votre compte n'est pas associé à un espace concessionnaire approuvé.</p>
        <Button onClick={() => setLocation('/dealer/register')}>Devenir concessionnaire</Button>
      </div>
    );
  }

  const d = dealer as any;
  // Staff access: owner sees everything; staff sees only their permitted sections
  const isOwner: boolean = (d?.isOwner !== false); // true if isOwner field absent (old API) or explicitly true
  const staffRole: string | undefined = d?.staffRole;
  const canManageMembers = isOwner || staffRole === 'manager';
  const staffPermissions: string[] | null = d?.staffPermissions ?? null; // null = all sections
  const visibleNav = NAV_ITEMS.filter(n => {
    if (n.adminOnly) return isAdmin;
    if (n.id === 'membres') return canManageMembers; // team management: owner/manager only
    if (n.id === 'forfait') return isOwner;          // subscription: owner only
    if (n.id === 'marketplace') return isOwner || staffPermissions === null || staffPermissions.includes('annonces');
    if (isOwner) return true; // owner always has full access
    if (staffPermissions === null) return true; // null = all sections granted
    return staffPermissions.includes(n.id);
  });

  // Pre-computed nav groups for the sidebar (Activité / Vitrine / Équipe / Abonnement)
  const sidebarSettingsNav    = visibleNav.filter(n => SETTINGS_SECTIONS.includes(n.id));
  const sidebarOperationalNav = visibleNav.filter(n => ACTIVITY_SECTIONS.includes(n.id));
  const sidebarTeamNav        = visibleNav.filter(n => TEAM_SECTIONS.includes(n.id));
  const sidebarSubNav         = visibleNav.filter(n => SUBSCRIPTION_SECTIONS.includes(n.id));
  const sidebarAdminNav       = visibleNav.filter(n => n.adminOnly);
  const isSettingsActive      = SETTINGS_SECTIONS.includes(section);

  return (
    <div className="min-h-screen bg-background flex flex-col">

      {/* ── Top bar ── */}
      <div className="bg-[#040e24] text-white flex-shrink-0">
        <div className="max-w-[1400px] mx-auto px-4 py-3 flex items-center gap-3">
          <button
            onClick={() => window.history.back()}
            className="p-1.5 rounded-lg hover:bg-white/10 transition-colors focus:outline-none"
            aria-label="Retour"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <div className="w-8 h-8 rounded-lg bg-white/10 overflow-hidden flex-shrink-0 flex items-center justify-center text-white font-bold text-xs">
            {d?.logoUrl
              ? <img src={d.logoUrl} alt="" className="w-full h-full object-cover" />
              : d?.name?.split(' ').map((w: string) => w[0]).join('').toUpperCase().slice(0, 2) ?? 'C'
            }
          </div>
          <div className="flex-1 min-w-0">
            <h1 className="font-semibold text-sm leading-tight">Espace concessionnaire</h1>
            {d?.name && <p className="text-xs text-white/60 truncate">{d.name}</p>}
          </div>
          {d && (
            <a
              href={`/dealers/${dealerId}`}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1.5 text-xs text-white/70 hover:text-white transition-colors flex-shrink-0"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Voir ma vitrine</span>
            </a>
          )}
        </div>
      </div>

      {/* ── Body: sidebar + content ── */}
      <div className="flex flex-1 max-w-[1400px] mx-auto w-full">

        {/* ── Sidebar ── */}
        <aside className="hidden md:flex flex-col w-56 flex-shrink-0 bg-[#040e24] min-h-full">
          <nav className="flex flex-col gap-0.5 p-3 pt-6">
            {/* ── Activité category ── */}
            {sidebarOperationalNav.length > 0 && (
              <>
                <p className="px-3 pt-1 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-white/35">Activité</p>
                {sidebarOperationalNav.map(({ id, label, icon: Icon, badge, leadsBadge }) => (
                  <button
                    key={id}
                    onClick={() => setSection(id)}
                    className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors text-left w-full focus:outline-none ${
                      section === id ? 'bg-white/15 text-white' : 'text-white/55 hover:text-white/80 hover:bg-white/8'
                    }`}
                  >
                    <Icon className="w-4 h-4 flex-shrink-0" />
                    <span className="flex-1">{label}</span>
                    {badge && pendingBookingsCount > 0 && (
                      <span className="ml-auto bg-amber-500 text-white text-[10px] rounded-full w-4 h-4 flex items-center justify-center flex-shrink-0 font-bold">
                        {pendingBookingsCount > 9 ? '9+' : pendingBookingsCount}
                      </span>
                    )}
                    {leadsBadge && unreadLeadsCount > 0 && (
                      <span className="ml-auto bg-red-500 text-white text-[10px] rounded-full w-4 h-4 flex items-center justify-center flex-shrink-0 font-bold">
                        {unreadLeadsCount > 9 ? '9+' : unreadLeadsCount}
                      </span>
                    )}
                  </button>
                ))}
                <div className="h-px bg-white/10 my-2 mx-1" />
              </>
            )}

            {/* ── Vitrine category (collapsible) ── */}
            {sidebarSettingsNav.length > 0 && (
              <>
                <p className="px-3 pt-1 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-white/35">Vitrine</p>
                <button
                  onClick={() => setSettingsOpen(o => !o)}
                  className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors text-left w-full focus:outline-none ${
                    isSettingsActive && !settingsOpen
                      ? 'bg-white/15 text-white'
                      : 'text-white/55 hover:text-white/80 hover:bg-white/8'
                  }`}
                >
                  <Settings2 className="w-4 h-4 flex-shrink-0" />
                  <span className="flex-1">Paramètres</span>
                  <ChevronDown className={`w-3.5 h-3.5 flex-shrink-0 transition-transform duration-200 ${settingsOpen ? '' : '-rotate-90'}`} />
                </button>
                {settingsOpen && sidebarSettingsNav.map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    onClick={() => setSection(id)}
                    className={`flex items-center gap-3 pl-7 pr-3 py-2.5 rounded-xl text-sm font-medium transition-colors text-left w-full focus:outline-none ${
                      section === id ? 'bg-white/15 text-white' : 'text-white/55 hover:text-white/80 hover:bg-white/8'
                    }`}
                  >
                    <Icon className="w-4 h-4 flex-shrink-0" />
                    <span className="flex-1">{label}</span>
                  </button>
                ))}
              </>
            )}

            {/* ── Équipe category ── */}
            {sidebarTeamNav.length > 0 && (
              <>
                <div className="h-px bg-white/10 my-2 mx-1" />
                <p className="px-3 pt-1 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-white/35">Équipe</p>
                {sidebarTeamNav.map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    onClick={() => setSection(id)}
                    className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors text-left w-full focus:outline-none ${
                      section === id ? 'bg-white/15 text-white' : 'text-white/55 hover:text-white/80 hover:bg-white/8'
                    }`}
                  >
                    <Icon className="w-4 h-4 flex-shrink-0" />
                    <span className="flex-1">{label}</span>
                  </button>
                ))}
              </>
            )}

            {/* ── Abonnement category ── */}
            {sidebarSubNav.length > 0 && (
              <>
                <div className="h-px bg-white/10 my-2 mx-1" />
                <p className="px-3 pt-1 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-white/35">Abonnement</p>
                {sidebarSubNav.map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    onClick={() => setSection(id)}
                    className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors text-left w-full focus:outline-none ${
                      section === id ? 'bg-white/15 text-white' : 'text-white/55 hover:text-white/80 hover:bg-white/8'
                    }`}
                  >
                    <Icon className="w-4 h-4 flex-shrink-0" />
                    <span className="flex-1">{label}</span>
                  </button>
                ))}
              </>
            )}

            {/* ── Admin ── */}
            {sidebarAdminNav.length > 0 && (
              <>
                <div className="h-px bg-white/10 my-2 mx-1" />
                {sidebarAdminNav.map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    onClick={() => setSection(id)}
                    className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors text-left w-full focus:outline-none ${
                      section === id ? 'bg-white/15 text-white' : 'text-white/55 hover:text-white/80 hover:bg-white/8'
                    }`}
                  >
                    <Icon className="w-4 h-4 flex-shrink-0" />
                    <span className="flex-1">{label}</span>
                  </button>
                ))}
              </>
            )}
          </nav>

          {/* Bottom: vitrine link */}
          {d && (
            <div className="mt-auto p-3 pb-6">
              <button type="button" onClick={() => setLocation('/messages')}
                className="flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs text-white/40 hover:text-white/70 hover:bg-white/5 transition-colors w-full text-left focus:outline-none mb-0.5">
                <MessageCircle className="w-3.5 h-3.5 flex-shrink-0" />
                Messages
              </button>
              <a
                href={`/dealers/${(d as any).slug ?? dealerId}/storefront`}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs text-white/40 hover:text-white/70 hover:bg-white/5 transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5 flex-shrink-0" />
                Voir la vitrine publique
              </a>
            </div>
          )}
        </aside>

        {/* ── Mobile tab bar ── */}
        <div className="md:hidden flex overflow-x-auto bg-[#040e24] border-b border-white/10 flex-shrink-0 w-full">
          {visibleNav.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setSection(id)}
              className={`flex flex-col items-center gap-1 px-4 py-2.5 text-[10px] font-medium flex-shrink-0 transition-colors focus:outline-none border-b-2 ${
                section === id
                  ? 'text-white border-accent'
                  : 'text-white/45 border-transparent hover:text-white/70'
              }`}
            >
              <Icon className="w-4 h-4" />
              {label}
            </button>
          ))}
        </div>

        {/* ── Content panel ── */}
        <main className="flex-1 min-w-0 p-6 md:p-8 space-y-6">

          {/* ── PLACE DE MARCHÉ ── */}
          {section === 'marketplace' && <DealerMarketplaceContent />}

          {/* ── VITRINE ── */}
          {section === 'vitrine' && hasDealer && (
            <div className="space-y-8">
              {/* ── Readable storefront URL ── */}
              {d?.slug && (
                <div className="bg-card border border-border rounded-2xl p-5">
                  <h2 className="text-sm font-semibold mb-1 flex items-center gap-2">
                    <Link2 className="w-4 h-4 text-accent" />Votre URL de vitrine
                  </h2>
                  <p className="text-xs text-muted-foreground mb-3">Partagez ce lien avec vos clients. Il est indexé par Google avec votre nom et votre ville.</p>
                  <div className="flex items-center gap-2 flex-wrap">
                    <code className="flex-1 min-w-0 text-xs bg-muted rounded-lg px-3 py-2 font-mono truncate border border-border">
                      {typeof window !== 'undefined' ? `${window.location.origin}/dealers/${d.slug}` : `/dealers/${d.slug}`}
                    </code>
                    <button
                      type="button"
                      onClick={() => { navigator.clipboard.writeText(`${window.location.origin}/dealers/${d.slug}`); toast({ title: 'Lien copié ✓' }); }}
                      className="flex-shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-colors focus:outline-none"
                    >
                      <Copy className="w-3.5 h-3.5" />Copier
                    </button>
                    <a
                      href={`/dealers/${d.slug}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />Voir
                    </a>
                  </div>
                </div>
              )}

              <div>
                <h2 className="text-lg font-bold mb-1">Photos de couverture</h2>
                <p className="text-sm text-muted-foreground mb-3">Ajoutez jusqu'à 5 photos. Elles s'affichent en carousel sur votre vitrine publique.</p>
                <div className="bg-card border border-border rounded-2xl p-5 space-y-5">
                <CoverUploader
                  dealerId={dealerId!}
                  coverPhotos={d?.coverPhotos}
                  coverUrl={d?.coverUrl}
                  heroText={(d as any)?.heroText}
                  ctaEnabled={(d as any)?.ctaEnabled ?? false}
                  ctaText={(d as any)?.ctaText ?? ''}
                  ctaColor={(d as any)?.ctaColor ?? ''}
                  ctaShape={(d as any)?.ctaShape ?? ''}
                  ctaSlideIndex={(d as any)?.ctaSlideIndex ?? 0}
                  coverDisplayMode={(() => { try { return d?.displayOptions ? JSON.parse(d.displayOptions).coverDisplayMode ?? 'slider' : 'slider'; } catch { return 'slider'; } })()}
                  coverDarken={(() => { try { return d?.displayOptions ? (JSON.parse(d.displayOptions).coverDarken ?? 0) : 0; } catch { return 0; } })()}
                  coverHeroSize={(() => { try { return d?.displayOptions ? JSON.parse(d.displayOptions).coverHeroSize ?? 'default' : 'default'; } catch { return 'default'; } })()}
                  onActiveChange={setActivePhotoIdx}
                  onSaveDisplayMode={async (mode) => {
                    const cur = getLatestDispOpts();
                    const modeOpts = JSON.stringify({ ...cur, coverDisplayMode: mode });
                    const _updC = (old: any) => old ? { ...old, displayOptions: modeOpts } : old;
                    qc.setQueryData(['/api/dealers/my'], _updC);
                    qc.setQueryData([`/api/dealers/${dealerId}`], _updC);
                    postDisplayOptions(dealerId, modeOpts);
                    await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: modeOpts }) }));
                  }}
                  onSaveDarken={async (v) => {
                    const cur = getLatestDispOpts();
                    const darkenOpts = JSON.stringify({ ...cur, coverDarken: v });
                    const _updC = (old: any) => old ? { ...old, displayOptions: darkenOpts } : old;
                    qc.setQueryData(['/api/dealers/my'], _updC);
                    qc.setQueryData([`/api/dealers/${dealerId}`], _updC);
                    postDisplayOptions(dealerId, darkenOpts);
                    await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: darkenOpts }) }));
                  }}
                  onSaveHeroSize={async (v) => {
                    const cur = getLatestDispOpts();
                    const newOpts = JSON.stringify({ ...cur, coverHeroSize: v });
                    const _updC = (old: any) => old ? { ...old, displayOptions: newOpts } : old;
                    qc.setQueryData(['/api/dealers/my'], _updC);
                    qc.setQueryData([`/api/dealers/${dealerId}`], _updC);
                    await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: newOpts }) }));
                    postDisplayOptions(dealerId, newOpts);
                  }}
                />
                 {/* ── CTA button — lives on the hero ── */}
                 <div className="border-t border-border pt-5">
                   <h3 className="text-sm font-semibold mb-1 flex items-center gap-1.5">
                     <ExternalLink className="w-3.5 h-3.5 text-muted-foreground" />Bouton d'appel à l'action
                   </h3>
                   <p className="text-xs text-muted-foreground mb-3">Un bouton affiché sur votre photo de couverture — renvoie les visiteurs vers une page ou une offre.</p>
                   <CtaEditor
                     dealerId={dealerId!}
                     ctaEnabled={(d as any)?.ctaEnabled ?? false}
                     ctaText={(d as any)?.ctaText ?? ''}
                     ctaUrl={(d as any)?.ctaUrl ?? ''}
                     ctaColor={(d as any)?.ctaColor ?? ''}
                     ctaShape={(d as any)?.ctaShape ?? ''}
                     ctaSlideIndex={(d as any)?.ctaSlideIndex ?? 0}
                     initSize={(() => { try { return d?.displayOptions ? JSON.parse(d.displayOptions).ctaSize ?? 'md' : 'md'; } catch { return 'md'; } })()}
                     initHover={(() => { try { return d?.displayOptions ? JSON.parse(d.displayOptions).ctaHover ?? 'lighten' : 'lighten'; } catch { return 'lighten'; } })()}
                     initTextColor={(() => { try { return d?.displayOptions ? JSON.parse(d.displayOptions).ctaTextColor ?? '#ffffff' : '#ffffff'; } catch { return '#ffffff'; } })()}
                     displayOptions={d?.displayOptions}
                     coverPhotosCount={d?.coverPhotos?.length ?? (d?.coverUrl ? 1 : 0)}
                     activePhotoIdx={activePhotoIdx}
                   />
                 </div>
              </div>
              </div>

              {/* ── Per-page banners (internal pages) ── */}
              <div>
                <h2 className="text-lg font-bold mb-1 flex items-center gap-2">
                  <Image className="w-4 h-4 text-muted-foreground" />Bannières pages internes
                </h2>
                <p className="text-sm text-muted-foreground mb-4">
                  Chaque page interne peut avoir sa propre bannière affichée en bandeau sous le hero réduit.
                  Format recommandé : <strong>1920 × 380 px</strong> · ratio 5:1.
                </p>
                {(() => {
                  const cur = getLatestDispOpts();
                  const pageBanners: Record<string, string | null> = cur.pageBanners ?? {};
                  const savePageBanner = async (pageKey: string, url: string | null) => {
                    const _latest = getLatestDispOpts();
                    const next = { ...((_latest.pageBanners as Record<string, string | null>) ?? {}), [pageKey]: url };
                    const pbOpts = JSON.stringify({ ..._latest, pageBanners: next });
                    const _updC = (old: any) => old ? { ...old, displayOptions: pbOpts } : old;
                    qc.setQueryData(['/api/dealers/my'], _updC);
                    qc.setQueryData([`/api/dealers/${dealerId}`], _updC);
                    postDisplayOptions(dealerId, pbOpts);
                    await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: pbOpts }) }));
                  };
                  const PAGE_SLOTS = [
                    { key: 'vehicules', label: 'Nos véhicules' },
                    { key: 'apropos',   label: 'À propos' },
                    { key: 'avis',      label: 'Avis clients' },
                    { key: 'contact',   label: 'Contact' },
                    { key: 'blog',      label: 'Blog' },
                    { key: 'guide',     label: 'Guide' },
                    ...(customPages ?? []).map((p: any) => ({ key: p.slug, label: p.title })),
                  ];
                  return (
                    <div className="bg-card border border-border rounded-2xl p-5 space-y-4">
                      {PAGE_SLOTS.map(({ key, label }) => {
                        const url = pageBanners[key] ?? null;
                        return (
                          <div key={key}>
                            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">{label}</p>
                            {url ? (
                              <div className="relative rounded-xl overflow-hidden border border-border group h-20">
                                <img src={url} alt={label} className="w-full h-full object-cover" />
                                <button type="button" onClick={() => savePageBanner(key, null)}
                                  className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/70 text-white text-xs flex items-center justify-center hover:bg-red-600 transition-colors opacity-0 group-hover:opacity-100">×</button>
                              </div>
                            ) : uploadingBannerKey === key ? (
                              <div className="flex items-center justify-center gap-2 h-20 rounded-xl border-2 border-dashed border-accent/50 bg-accent/5 text-accent">
                                <Loader2 className="w-4 h-4 animate-spin" />
                                <span className="text-xs font-medium">Téléchargement…</span>
                              </div>
                            ) : (
                              <label className={`flex items-center justify-center gap-2 h-20 rounded-xl border-2 border-dashed border-border hover:border-accent cursor-pointer transition-colors text-muted-foreground hover:text-accent ${uploadingBannerKey ? 'pointer-events-none opacity-50' : ''}`}>
                                <Camera className="w-4 h-4" />
                                <span className="text-xs font-medium">Ajouter — {label}</span>
                                <input type="file" accept="image/*" className="hidden" onChange={async (e) => {
                                  const file = e.target.files?.[0];
                                  if (!file) return;
                                  setUploadingBannerKey(key);
                                  try {
                                    const token = localStorage.getItem('automoto_token');
                                    const uploaded = await uploadImage(file, token);
                                    await savePageBanner(key, uploaded);
                                  } finally {
                                    setUploadingBannerKey(null);
                                    e.target.value = '';
                                  }
                                }} />
                              </label>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>

              <div>
                <h2 className="text-lg font-bold mb-1 flex items-center gap-2">
                  <Image className="w-4 h-4 text-muted-foreground" />Carousel de marques
                </h2>
                <p className="text-sm text-muted-foreground mb-4">
                  Logos qui défilent automatiquement dans la bande blanche sous votre photo de couverture. Ajoutez autant de marques que vous souhaitez.
                </p>
                <div className="bg-card border border-border rounded-2xl p-5">
                {dealerId && <BrandLogoCarouselManager dealerId={dealerId} displayOptions={d?.displayOptions} />}
                </div>
              </div>
            </div>
          )}

          {/* ── LOGO ET THÈME ── */}
          {section === 'logo' && hasDealer && (
            <div className="space-y-8">
              <div>
                <h2 className="text-lg font-bold mb-1">Logo &amp; accroche</h2>
                <p className="text-sm text-muted-foreground mb-3">Votre logo dans la barre de navigation et la phrase d'accroche affichée à côté.</p>
                <div className="bg-card border border-border rounded-2xl p-5 space-y-4">
                <div className="flex items-start gap-5">
                  <LogoUploader dealerId={dealerId!} logoUrl={d?.logoUrl} name={d?.name ?? 'C'} />
                  <div className="flex-1 min-w-0 pt-1">
                    <p className="text-sm font-semibold mb-2 text-foreground">Conseils pour un logo net</p>
                    <ul className="space-y-1.5 text-xs text-muted-foreground">
                      <li className="flex items-start gap-1.5">
                        <span className="mt-0.5 text-accent font-bold leading-none">✓</span>
                        <span><strong className="text-foreground">Format recommandé&nbsp;: PNG ou SVG</strong> — fond transparent, pas de marge blanche autour du logo.</span>
                      </li>
                      <li className="flex items-start gap-1.5">
                        <span className="mt-0.5 text-accent font-bold leading-none">✓</span>
                        <span><strong className="text-foreground">Résolution&nbsp;: 400 × 400 px minimum</strong> — le logo est automatiquement optimisé pour tous les écrans.</span>
                      </li>
                      <li className="flex items-start gap-1.5">
                        <span className="mt-0.5 text-muted-foreground/50 font-bold leading-none">✗</span>
                        <span>Évitez les JPEG et les logos très petits (&lt; 100 px) — ils perdent en netteté à l'affichage.</span>
                      </li>
                    </ul>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground font-semibold uppercase tracking-wide">Taille dans le bandeau</p>
                {(() => {
                  const cur = (() => { try { return d?.displayOptions ? JSON.parse(d.displayOptions).bannerLogoSize ?? 'md' : 'md'; } catch { return 'md'; } })();
                  const sizes = [
                    { value: 'xs', label: 'Mini',        desc: '20 px', aa: 10 },
                    { value: 'sm', label: 'Petit',       desc: '28 px', aa: 14 },
                    { value: 'md', label: 'Moyen',       desc: '40 px', aa: 18 },
                    { value: 'lg', label: 'Grand',       desc: '56 px', aa: 24 },
                    { value: 'xl', label: 'Très grand',  desc: '72 px', aa: 30 },
                  ];
                  const saveSz = (v: string) => {
                    const prev = latestDispOptsRaw(d?.displayOptions);
                    save('displayOptions', JSON.stringify({ ...prev, bannerLogoSize: v }));
                  };
                  return (
                    <div className="grid grid-cols-5 gap-2">
                      {sizes.map(s => (
                        <button key={s.value} type="button" onClick={() => saveSz(s.value)}
                          className={`flex flex-col items-center gap-1 px-2 py-2.5 rounded-xl border-2 text-sm transition-all focus:outline-none ${cur === s.value ? 'border-accent bg-accent/8 text-accent font-semibold' : 'border-border hover:border-accent/50 text-muted-foreground'}`}>
                          <span style={{ fontSize: s.aa, lineHeight: 1 }}>Aa</span>
                          <span className="font-medium text-xs">{s.label}</span>
                          <span className="text-[10px] opacity-60">{s.desc}</span>
                        </button>
                      ))}
                    </div>
                  );
                })()}
                <div className="border-t border-border pt-4">
                  {(() => {
                    const showTagline: boolean = (() => { try { return d?.displayOptions ? JSON.parse(d.displayOptions).showTagline !== false : true; } catch { return true; } })();
                    const toggleTagline = () => {
                      const prev = latestDispOptsRaw(d?.displayOptions);
                      save('displayOptions', JSON.stringify({ ...prev, showTagline: !showTagline }));
                    };
                    return (
                      <>
                        <div className="flex items-center justify-between mb-3">
                          <p className="text-xs text-muted-foreground font-semibold uppercase tracking-wide">Phrase d'accroche</p>
                          <button
                            type="button"
                            onClick={toggleTagline}
                            className={`relative inline-flex h-5 w-9 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none ${showTagline ? 'bg-accent' : 'bg-muted-foreground/30'}`}
                            role="switch" aria-checked={showTagline}
                          >
                            <span className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition duration-200 ${showTagline ? 'translate-x-4' : 'translate-x-0'}`} />
                          </button>
                        </div>
                        <div className={`transition-opacity ${showTagline ? 'opacity-100' : 'opacity-40 pointer-events-none'}`}>
                  <p className="text-xs text-muted-foreground font-medium mb-1.5">Phrase d'accroche <span className="font-normal">(visible sur votre vitrine, utile pour le référencement)</span></p>
                  <EditableField
                    label="Phrase d'accroche"
                    value={(d as any)?.tagline}
                    placeholder="Ex : Spécialiste des véhicules japonais depuis 2010"
                    icon={Type}
                    onSave={v => save('tagline', v)}
                  />

                  {/* Tagline style controls */}
                  {(() => {
                    const ts = (() => { try { return d?.displayOptions ? (JSON.parse(d.displayOptions).taglineStyle ?? {}) : {}; } catch { return {}; } })();
                    const saveTs = async (patch: Record<string, unknown>) => {
                      const prev = latestDispOptsRaw(d?.displayOptions);
                      await save('displayOptions', JSON.stringify({ ...prev, taglineStyle: { ...ts, ...patch } }));
                    };
                    const preview: React.CSSProperties = {
                      color:      ts.color      || undefined,
                      fontWeight: ts.bold       ? 700 : 400,
                      fontStyle:  ts.italic     ? 'italic' : 'normal',
                      textTransform: ts.caps    ? 'uppercase' : 'none',
                      fontFamily: ts.font       || undefined,
                      fontSize:   ts.size       ? `${ts.size}px` : undefined,
                    };
                    return (
                      <div className="mt-3 bg-muted/40 border border-border rounded-xl p-4 space-y-3">
                        {/* Live preview — split light/dark so any colour is visible */}
                        <p className="text-xs text-muted-foreground font-semibold uppercase tracking-wide mb-1">Style de l'accroche</p>
                        <div className="rounded-lg overflow-hidden border border-border flex">
                          <div className="flex-1 bg-white px-3 py-2">
                            <span style={preview} className="text-sm">{(d as any)?.tagline || 'Aperçu'}</span>
                          </div>
                          <div className="flex-1 bg-slate-900 px-3 py-2">
                            <span style={preview} className="text-sm">{(d as any)?.tagline || 'Aperçu'}</span>
                          </div>
                        </div>


                        {/* Toggles row */}
                        <div className="flex items-center gap-2 flex-wrap">
                          {/* Bold */}
                          <button type="button" onClick={() => saveTs({ bold: !ts.bold })}
                            className={`px-3 py-1.5 rounded-lg border text-sm font-bold transition-colors focus:outline-none ${ts.bold ? 'border-accent bg-accent/10 text-accent' : 'border-border text-muted-foreground hover:border-accent/50'}`}>
                            B
                          </button>
                          {/* Italic */}
                          <button type="button" onClick={() => saveTs({ italic: !ts.italic })}
                            className={`px-3 py-1.5 rounded-lg border text-sm italic transition-colors focus:outline-none ${ts.italic ? 'border-accent bg-accent/10 text-accent' : 'border-border text-muted-foreground hover:border-accent/50'}`}>
                            I
                          </button>
                          {/* Caps */}
                          <button type="button" onClick={() => saveTs({ caps: !ts.caps })}
                            className={`px-3 py-1.5 rounded-lg border text-xs font-semibold tracking-widest transition-colors focus:outline-none ${ts.caps ? 'border-accent bg-accent/10 text-accent' : 'border-border text-muted-foreground hover:border-accent/50'}`}>
                            AA
                          </button>
                          {/* Color swatch + hex */}
                          <div className="flex items-center gap-1.5 ml-auto">
                            <input type="color" value={ts.color || '#374151'}
                              onChange={e => saveTs({ color: e.target.value })}
                              className="w-8 h-8 rounded-lg border border-border cursor-pointer p-0.5 bg-transparent flex-shrink-0" />
                            <input {...plainProps} type="text" value={ts.color || ''}
                              placeholder="#374151"
                              onChange={e => saveTs({ color: e.target.value })}
                              className="w-20 text-xs rounded-lg border border-border bg-background px-2 py-1.5 font-mono focus:outline-none focus:ring-1 focus:ring-accent" />
                          </div>
                        </div>
                        {/* Low-contrast warning */}
                        {(() => {
                          if (!ts.color) return null;
                          const h = (ts.color as string).replace('#', '');
                          if (h.length < 6) return null;
                          const r = parseInt(h.slice(0,2),16), g = parseInt(h.slice(2,4),16), b = parseInt(h.slice(4,6),16);
                          const lum = (r*299 + g*587 + b*114) / 1000;
                          if (lum <= 210) return null;
                          return (
                            <p className="text-xs text-amber-600 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5">
                              ⚠️ Cette couleur est trop claire pour être visible sur fond blanc. Elle sera ignorée sur la vitrine.
                            </p>
                          );
                        })()}
                        {/* Font + size row */}
                        <div className="flex items-center gap-2">
                          <div className="flex-1">
                            <p className="text-[10px] text-muted-foreground mb-1">Police</p>
                            <select value={ts.font || ''}
                              onChange={e => { const v = e.target.value; if (v) loadGoogleFont(v); saveTs({ font: v || undefined }); }}
                              style={{ fontFamily: ts.font ? `'${ts.font}', system-ui` : undefined }}
                              className="w-full text-xs rounded-lg border border-border bg-background px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-accent">
                              <option value="">Défaut</option>
                              {HERO_FONTS.map(f => (
                                <option key={f.value} value={f.value} style={{ fontFamily: f.value }}>{f.label}</option>
                              ))}
                            </select>
                          </div>
                          <div className="w-20 flex-shrink-0">
                            <p className="text-[10px] text-muted-foreground mb-1">Taille (px)</p>
                            <input type="number" value={ts.size || ''}
                              placeholder="14"
                              min={10} max={48}
                              onChange={e => saveTs({ size: e.target.value ? Number(e.target.value) : undefined })}
                              className="w-full text-xs rounded-lg border border-border bg-background px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-accent" />
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                        </div>
                      </>
                    );
                  })()}
                </div>
                </div>
              </div>

              {/* ── Fond de la navigation ── */}
              {(() => {
                const cur = getLatestDispOpts();
                const menuBg = (cur as any).menuBgColor || '';
                const presets = [
                  { label: 'Transparent', value: '' },
                  { label: 'Blanc', value: '#ffffff' },
                  { label: 'Noir', value: '#0f172a' },
                  { label: 'Gris', value: '#f8fafc' },
                  { label: 'Accent', value: 'accent' },
                ];
                return (
                  <div>
                    <h2 className="text-lg font-bold mb-1 flex items-center gap-2">
                      <Palette className="w-4 h-4 text-muted-foreground" />Fond de la navigation
                    </h2>
                    <p className="text-sm text-muted-foreground mb-3">Couleur de fond de la barre de navigation principale sur votre vitrine.</p>
                    <div className="bg-card border border-border rounded-2xl p-5 space-y-3">
                      <div className="flex flex-wrap gap-2">
                        {presets.map(p => (
                          <button key={p.value} type="button"
                            onClick={async () => {
                              const c = getLatestDispOpts();
                              const menuOpts = JSON.stringify({ ...c, menuBgColor: p.value });
                              postDisplayOptions(dealerId, menuOpts);
                              const _uq41 = (old: any) => old ? { ...old, displayOptions: menuOpts } : old; qc.setQueryData(['/api/dealers/my'], _uq41); qc.setQueryData([`/api/dealers/${dealerId}`], _uq41);
                              await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: menuOpts }) }));
                            }}
                            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors focus:outline-none ${menuBg === p.value ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:bg-muted'}`}>
                            {p.value && p.value !== 'accent' && <span className="w-3.5 h-3.5 rounded-full border border-border/50 flex-shrink-0" style={{ background: p.value }} />}
                            {p.label}
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center gap-3">
                        <label className="text-xs text-muted-foreground">Personnalisée</label>
                        <input type="color" defaultValue={menuBg && menuBg !== 'accent' ? menuBg : '#ffffff'}
                          onBlur={async (e) => {
                            const c = getLatestDispOpts();
                            const menuCustomOpts = JSON.stringify({ ...c, menuBgColor: e.target.value });
                            postDisplayOptions(dealerId, menuCustomOpts);
                            const _uq42 = (old: any) => old ? { ...old, displayOptions: menuCustomOpts } : old; qc.setQueryData(['/api/dealers/my'], _uq42); qc.setQueryData([`/api/dealers/${dealerId}`], _uq42);
                            await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: menuCustomOpts }) }));
                          }}
                          className="w-9 h-8 rounded-lg border border-border cursor-pointer p-0.5 bg-transparent focus:outline-none" />
                        {menuBg && <button type="button" onClick={async () => { const c = getLatestDispOpts(); const _o = JSON.stringify({ ...c, menuBgColor: '' }); const _updC = (old: any) => old ? { ...old, displayOptions: _o } : old; qc.setQueryData(['/api/dealers/my'], _updC); qc.setQueryData([`/api/dealers/${dealerId}`], _updC); postDisplayOptions(dealerId, _o); await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: _o }) })); }} className="text-xs text-muted-foreground underline hover:text-foreground transition-colors">Réinitialiser</button>}
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* ── Vidéo de présentation du hero ── */}
              {(() => {
                const heroVidUrl: string = (getLatestDispOpts() as any).heroVideoUrl || '';
                return (
                  <div>
                    <h2 className="text-lg font-bold mb-1 flex items-center gap-2">
                      <Play className="w-4 h-4 text-muted-foreground" />Vidéo du hero
                    </h2>
                    <p className="text-sm text-muted-foreground mb-3">URL d'une vidéo YouTube qui se lit en arrière-plan du hero lorsqu'aucune photo de couverture n'est définie.</p>
                    <div className="bg-card border border-border rounded-2xl p-5 space-y-3">
                      <div className="flex gap-3">
                        <input {...plainProps} type="url"
                          defaultValue={heroVidUrl}
                          key={heroVidUrl}
                          placeholder="https://www.youtube.com/watch?v=…"
                          onBlur={async (e) => {
                            const cur = getLatestDispOpts();
                            const heroVidOpts = JSON.stringify({ ...cur, heroVideoUrl: e.target.value.trim() });
                            postDisplayOptions(dealerId, heroVidOpts);
                            const _uq43 = (old: any) => old ? { ...old, displayOptions: heroVidOpts } : old; qc.setQueryData(['/api/dealers/my'], _uq43); qc.setQueryData([`/api/dealers/${dealerId}`], _uq43);
                            await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: heroVidOpts }) }));
                          }}
                          className="flex-1 h-9 rounded-lg border border-border bg-background text-sm px-3 focus:outline-none focus:ring-1 focus:ring-accent"
                        />
                        {heroVidUrl && (
                          <button type="button" onClick={async () => {
                            const cur = getLatestDispOpts();
                            const _o = JSON.stringify({ ...cur, heroVideoUrl: '' });
                            const _updC = (old: any) => old ? { ...old, displayOptions: _o } : old;
                            qc.setQueryData(['/api/dealers/my'], _updC);
                            qc.setQueryData([`/api/dealers/${dealerId}`], _updC);
                            postDisplayOptions(dealerId, _o);
                            await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: _o }) }));
                          }} className="text-xs text-muted-foreground hover:text-foreground underline px-2 transition-colors">Retirer</button>
                        )}
                      </div>
                      {heroVidUrl && (
                        <p className="text-xs text-muted-foreground">La vidéo se lira en sourdine, en boucle, sans commandes visibles.</p>
                      )}
                    </div>
                  </div>
                );
              })()}

              <div>
                <h2 className="text-lg font-bold mb-1 flex items-center gap-2">
                  <Palette className="w-4 h-4 text-muted-foreground" />Bandeau supérieur
                </h2>
                <p className="text-sm text-muted-foreground mb-3">Bande colorée qui se superpose en haut de la photo de couverture. Choisissez la couleur et l'opacité.</p>
                {dealerId && <BannerColorPicker dealerId={dealerId} displayOptions={d?.displayOptions} />}
              </div>

              <div>
                <h2 className="text-lg font-bold mb-1 flex items-center gap-2">
                  <Palette className="w-4 h-4 text-muted-foreground" />Fond du hero sans photo
                </h2>
                <p className="text-sm text-muted-foreground mb-3">Couleur de fond affichée sur le hero lorsqu'aucune photo de couverture n'est ajoutée.</p>
                {(() => {
                  const heroBgColor: string = (() => { try { return d?.displayOptions ? JSON.parse(d.displayOptions).heroBgColor ?? '' : ''; } catch { return ''; } })();
                  const HERO_BG_PRESETS = [
                    { label: 'Défaut', value: '' },
                    { label: 'Ardoise', value: '#334155' },
                    { label: 'Noir', value: '#0f172a' },
                    { label: 'Marine', value: '#1e3a5f' },
                    { label: 'Vert foncé', value: '#14532d' },
                    { label: 'Bordeaux', value: '#7f1d1d' },
                    { label: 'Violet', value: '#4c1d95' },
                  ];
                  const saveHeroBg = async (val: string) => {
                    const cur = getLatestDispOpts();
                    const heroBgOpts = JSON.stringify({ ...cur, heroBgColor: val });
                    const _updC = (old: any) => old ? { ...old, displayOptions: heroBgOpts } : old;
                    qc.setQueryData(['/api/dealers/my'], _updC);
                    qc.setQueryData([`/api/dealers/${dealerId}`], _updC);
                    postDisplayOptions(dealerId, heroBgOpts);
                    await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: heroBgOpts }) }));
                  };
                  return (
                    <div className="bg-card border border-border rounded-2xl p-4 space-y-3">
                      <div className="flex flex-wrap gap-2">
                        {HERO_BG_PRESETS.map(p => (
                          <button key={p.value} type="button" onClick={() => saveHeroBg(p.value)}
                            className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors focus:outline-none ${heroBgColor === p.value ? 'border-accent bg-accent/10 text-accent' : 'border-border text-muted-foreground hover:bg-muted'}`}
                            style={p.value ? { borderLeftColor: p.value, borderLeftWidth: 3 } : undefined}>
                            {p.label}
                          </button>
                        ))}
                        <div className="flex items-center gap-2 ml-auto">
                          <input type="color" value={heroBgColor || '#334155'}
                            onChange={e => saveHeroBg(e.target.value)}
                            className="w-8 h-8 rounded-lg border border-border cursor-pointer p-0.5 bg-transparent" title="Couleur personnalisée" />
                          <span className="text-xs text-muted-foreground">Personnalisée</span>
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>

              <div>
                <h2 className="text-lg font-bold mb-1 flex items-center gap-2">
                  <LayoutDashboard className="w-4 h-4 text-muted-foreground" />Style du menu
                </h2>
                <p className="text-sm text-muted-foreground mb-3">Apparence de la barre de navigation sur votre vitrine.</p>
                {(() => {
                  const currentMenuStyle: string = (() => { try { return d?.displayOptions ? JSON.parse(d.displayOptions).menuStyle ?? 'underline' : 'underline'; } catch { return 'underline'; } })();
                  const accentColor: string = (d as any)?.primaryColor || 'hsl(var(--accent))';
                  const MENU_STYLES = [
                    { value: 'underline',  label: 'Onglets',    desc: 'Soulignement'     },
                    { value: 'pills',      label: 'Pilules',    desc: 'Fond arrondi'     },
                    { value: 'boxed',      label: 'Boutons',    desc: 'Fond carré'       },
                    { value: 'solid-bar',  label: 'Barre',      desc: 'Couleur pleine'   },
                    { value: 'card-nav',   label: 'Encadré',    desc: 'Carte flottante'  },
                    { value: 'minimal',    label: 'Minimal',    desc: 'Texte seul'       },
                    { value: 'segmented',  label: 'Segmenté',   desc: 'Contrôle iOS'     },
                    { value: 'tab-folder', label: 'Classeur',   desc: 'Onglet dossier'   },
                    { value: 'chip',       label: 'Chips',      desc: 'Badges bordés'    },
                  ] as const;
                  const saveMenuStyle = (v: string) => {
                    const cur = getLatestDispOpts();
                    { const _n = JSON.stringify({ ...cur, menuStyle: v }); const _updC = (old: any) => old ? { ...old, displayOptions: _n } : old; qc.setQueryData(['/api/dealers/my'], _updC); qc.setQueryData([`/api/dealers/${dealerId}`], _updC); save('displayOptions', _n); }
                  };
                  const TABS_P = ['Home', 'Véhicules', 'À propos'];
                  const menuFontSize: number   = (() => { try { return d?.displayOptions ? JSON.parse(d.displayOptions).menuFontSize  ?? 14   : 14;   } catch { return 14;   } })();
                  const menuBold: boolean      = (() => { try { return d?.displayOptions ? JSON.parse(d.displayOptions).menuBold     ?? false : false; } catch { return false; } })();
                  const menuItalic: boolean    = (() => { try { return d?.displayOptions ? JSON.parse(d.displayOptions).menuItalic   ?? false : false; } catch { return false; } })();
                  const menuCaps: boolean      = (() => { try { return d?.displayOptions ? JSON.parse(d.displayOptions).menuCaps     ?? false : false; } catch { return false; } })();
                  const menuSpacing: number    = (() => { try { return d?.displayOptions ? JSON.parse(d.displayOptions).menuSpacing  ?? 0     : 0;     } catch { return 0;     } })();
                  const menuFont: string       = (() => { try { return d?.displayOptions ? JSON.parse(d.displayOptions).menuFont     ?? ''    : '';    } catch { return '';    } })();
                  const menuTextColor: string  = (() => { try { return d?.displayOptions ? JSON.parse(d.displayOptions).menuTextColor ?? ''   : '';    } catch { return '';    } })();
                  // Pre-load selected Google font
                  if (menuFont) { const mf = HERO_FONTS.find(f => f.value === menuFont); if (mf?.google) loadGoogleFont(menuFont); }
                  const saveMenuTypo = (patch: Record<string, unknown>) => {
                    const cur2 = latestDispOptsRaw(d?.displayOptions);
                    save('displayOptions', JSON.stringify({ ...cur2, ...patch }));
                  };
                  return (
                    <div className="bg-card border border-border rounded-2xl p-5 space-y-4">
                    <div className="grid grid-cols-3 gap-3">
                      {MENU_STYLES.map(ms => {
                        const isActive = currentMenuStyle === ms.value;
                        return (
                          <button
                            key={ms.value}
                            type="button"
                            onClick={() => saveMenuStyle(ms.value)}
                            className={`group flex flex-col rounded-xl border-2 transition-all focus:outline-none overflow-hidden text-left ${
                              isActive ? 'border-accent shadow-sm shadow-accent/20' : 'border-border hover:border-accent/50 hover:shadow-sm'
                            }`}
                          >
                            {/* ── Page mock ── */}
                            <div className="bg-muted/40 p-2.5 flex flex-col gap-2">
                              {/* Identity strip (same for all) */}
                              <div className="flex items-center gap-1.5 px-0.5">
                                <div className="w-5 h-5 rounded-md bg-accent/25 flex-shrink-0" />
                                <div className="flex flex-col gap-0.5 flex-1 min-w-0">
                                  <div className="h-1.5 rounded-sm bg-foreground/20 w-full" />
                                  <div className="h-1 rounded-sm bg-foreground/10 w-2/3" />
                                </div>
                              </div>

                              {/* ── Tab area — varies by style ── */}

                              {/* underline: transparent bg, underline indicator */}
                              {ms.value === 'underline' && (
                                <div className="bg-card border border-border/80 rounded-lg px-1.5 py-1 flex gap-0">
                                  {TABS_P.map((t, i) => (
                                    <span key={t} className={`text-[5px] leading-none px-1.5 py-1.5 whitespace-nowrap font-semibold flex-shrink-0 border-b-[1.5px] ${i === 0 ? 'border-accent text-accent' : 'border-transparent text-muted-foreground/40'}`}>{t}</span>
                                  ))}
                                </div>
                              )}

                              {/* pills: rounded-full fill on active */}
                              {ms.value === 'pills' && (
                                <div className="bg-card border border-border/80 rounded-lg px-1.5 py-1.5 flex gap-1">
                                  {TABS_P.map((t, i) => (
                                    <span key={t} className={`text-[5px] leading-none px-1.5 py-1 rounded-full whitespace-nowrap font-semibold flex-shrink-0 ${i !== 0 ? 'text-muted-foreground/40' : 'text-white'}`} style={i === 0 ? { backgroundColor: accentColor } : undefined}>{t}</span>
                                  ))}
                                </div>
                              )}

                              {/* boxed: square-fill on active */}
                              {ms.value === 'boxed' && (
                                <div className="bg-card border border-border/80 rounded-lg px-1.5 py-1.5 flex gap-1">
                                  {TABS_P.map((t, i) => (
                                    <span key={t} className={`text-[5px] leading-none px-1.5 py-1 rounded-md whitespace-nowrap font-semibold flex-shrink-0 ${i !== 0 ? 'text-muted-foreground/40' : 'text-white'}`} style={i === 0 ? { backgroundColor: accentColor } : undefined}>{t}</span>
                                  ))}
                                </div>
                              )}

                              {/* solid-bar: whole strip is brand color, white tabs */}
                              {ms.value === 'solid-bar' && (
                                <div className="rounded-lg px-1.5 py-1.5 flex gap-0" style={{ backgroundColor: accentColor }}>
                                  {TABS_P.map((t, i) => (
                                    <span key={t} className={`text-[5px] leading-none px-1.5 py-1 whitespace-nowrap font-semibold flex-shrink-0 rounded ${i === 0 ? 'bg-white/25 text-white' : 'text-white/60'}`}>{t}</span>
                                  ))}
                                </div>
                              )}

                              {/* card-nav: tabs inside a raised white card with shadow */}
                              {ms.value === 'card-nav' && (
                                <div className="bg-card border border-border rounded-xl shadow-sm px-1.5 py-1 flex gap-0.5">
                                  {TABS_P.map((t, i) => (
                                    <span key={t} className={`text-[5px] leading-none px-1.5 py-1.5 rounded-lg whitespace-nowrap font-semibold flex-shrink-0 ${i === 0 ? '' : 'text-muted-foreground/40'}`} style={i === 0 ? { backgroundColor: accentColor + '22', color: accentColor } : undefined}>{t}</span>
                                  ))}
                                </div>
                              )}

                              {/* minimal: text-only links, no shapes */}
                              {ms.value === 'minimal' && (
                                <div className="bg-card border border-border/80 rounded-lg px-0.5 py-1 flex gap-0">
                                  {TABS_P.map((t, i) => (
                                    <span key={t} className={`text-[5px] leading-none px-2 py-1.5 whitespace-nowrap flex-shrink-0 ${i === 0 ? 'font-bold' : 'text-muted-foreground/40 font-medium'}`} style={i === 0 ? { color: accentColor } : undefined}>{t}</span>
                                  ))}
                                </div>
                              )}

                              {/* segmented: muted container, white/card thumb on active */}
                              {ms.value === 'segmented' && (
                                <div className="bg-muted rounded-lg p-0.5 flex gap-0">
                                  {TABS_P.map((t, i) => (
                                    <span key={t} className={`text-[5px] leading-none px-1.5 py-1.5 rounded-md whitespace-nowrap font-semibold flex-shrink-0 transition-all ${i === 0 ? 'bg-card shadow-sm' : 'text-muted-foreground/50'}`} style={i === 0 ? { color: accentColor } : undefined}>{t}</span>
                                  ))}
                                </div>
                              )}

                              {/* tab-folder: active tab has card bg + top border + rounded-t corners */}
                              {ms.value === 'tab-folder' && (
                                <div className="flex gap-1 items-end pt-1">
                                  {TABS_P.map((t, i) => (
                                    <span key={t} className={`text-[5px] leading-none px-1.5 pt-1.5 pb-1 whitespace-nowrap font-semibold flex-shrink-0 rounded-t-md ${i === 0 ? 'bg-card border border-b-0 border-border shadow-sm -mb-px' : 'text-muted-foreground/40'}`} style={i === 0 ? { color: accentColor } : undefined}>{t}</span>
                                  ))}
                                </div>
                              )}

                              {/* chip: each tab is its own bordered pill/chip */}
                              {ms.value === 'chip' && (
                                <div className="flex gap-1 flex-wrap py-0.5">
                                  {TABS_P.map((t, i) => (
                                    <span key={t} className={`text-[5px] leading-none px-1.5 py-1 rounded-full whitespace-nowrap font-semibold flex-shrink-0 border ${i === 0 ? 'border-current' : 'border-border/60 text-muted-foreground/40'}`} style={i === 0 ? { color: accentColor, borderColor: accentColor, backgroundColor: accentColor + '14' } : undefined}>{t}</span>
                                  ))}
                                </div>
                              )}

                              {/* Content skeleton */}
                              <div className="flex flex-col gap-1 px-0.5 pb-0.5">
                                <div className="h-1 rounded-sm bg-foreground/10 w-4/5" />
                                <div className="h-1 rounded-sm bg-foreground/10 w-full" />
                                <div className="h-1 rounded-sm bg-foreground/10 w-3/5" />
                              </div>
                            </div>

                            {/* Label row */}
                            <div className={`flex items-center justify-between px-3 py-2 border-t ${isActive ? 'border-accent/20 bg-accent/5' : 'border-border/60 bg-card'}`}>
                              <div>
                                <p className={`text-xs font-semibold leading-none ${isActive ? 'text-accent' : 'text-foreground'}`}>{ms.label}</p>
                                <p className="text-[10px] text-muted-foreground mt-0.5 leading-none">{ms.desc}</p>
                              </div>
                              {isActive
                                ? <span className="w-4 h-4 rounded-full bg-accent flex items-center justify-center flex-shrink-0"><Check className="w-2.5 h-2.5 text-white" /></span>
                                : <span className="w-4 h-4 rounded-full border-2 border-border/60 flex-shrink-0" />
                              }
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {/* ── Menu alignment ── */}
                    {(() => {
                      const menuAlign: string = (() => { try { return d?.displayOptions ? JSON.parse(d.displayOptions).menuAlign ?? 'center' : 'center'; } catch { return 'center'; } })();
                      const ALIGN_OPTS = [
                        { value: 'beside-logo', label: 'À côté du logo', icon: '←|' },
                        { value: 'center',      label: 'Centré',          icon: '⬡'  },
                        { value: 'right',       label: 'À droite',        icon: '|→' },
                      ] as const;
                      return (
                        <div>
                          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5">Position du menu</p>
                          <div className="flex gap-2">
                            {ALIGN_OPTS.map(opt => (
                              <button key={opt.value} type="button"
                                onClick={() => { const cur2 = latestDispOptsRaw(d?.displayOptions); save('displayOptions', JSON.stringify({ ...cur2, menuAlign: opt.value })); }}
                                className={`flex-1 flex flex-col items-center gap-1 px-2 py-2 rounded-xl border-2 text-xs transition-all focus:outline-none ${menuAlign === opt.value ? 'border-accent bg-accent/8 text-accent font-semibold' : 'border-border hover:border-accent/50 text-muted-foreground'}`}>
                                <span className="text-base font-mono leading-none">{opt.icon}</span>
                                <span>{opt.label}</span>
                              </button>
                            ))}
                          </div>
                        </div>
                      );
                    })()}

                    {/* ── Menu typography ── */}
                    <div className="mt-4 flex flex-wrap items-center gap-4">
                      {/* Font size */}
                      <div>
                        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5">Taille du texte</p>
                        <div className="flex gap-1">
                          {([{ size: 12, label: 'Petit' }, { size: 14, label: 'Normal' }, { size: 16, label: 'Grand' }] as const).map(({ size, label }) => (
                            <button key={size} type="button"
                              onClick={() => saveMenuTypo({ menuFontSize: size })}
                              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors focus:outline-none ${menuFontSize === size ? 'border-accent bg-accent/10 text-accent' : 'border-border text-muted-foreground hover:border-accent/50'}`}
                            >{label}</button>
                          ))}
                        </div>
                      </div>
                      {/* Bold / Italic / Caps toggles */}
                      <div>
                        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5">Style</p>
                        <div className="flex gap-1">
                          <button type="button"
                            onClick={() => saveMenuTypo({ menuBold: !menuBold })}
                            className={`w-9 h-9 rounded-lg border text-sm font-bold transition-colors focus:outline-none ${menuBold ? 'border-accent bg-accent/10 text-accent' : 'border-border text-muted-foreground hover:border-accent/50'}`}
                          >B</button>
                          <button type="button"
                            onClick={() => saveMenuTypo({ menuItalic: !menuItalic })}
                            className={`w-9 h-9 rounded-lg border text-sm italic transition-colors focus:outline-none ${menuItalic ? 'border-accent bg-accent/10 text-accent' : 'border-border text-muted-foreground hover:border-accent/50'}`}
                          >I</button>
                          <button type="button"
                            onClick={() => saveMenuTypo({ menuCaps: !menuCaps })}
                            className={`w-9 h-9 rounded-lg border text-[11px] font-bold tracking-wide transition-colors focus:outline-none ${menuCaps ? 'border-accent bg-accent/10 text-accent' : 'border-border text-muted-foreground hover:border-accent/50'}`}
                          >AA</button>
                        </div>
                      </div>
                      {/* Link spacing */}
                      <div>
                        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5">Espacement</p>
                        <div className="flex gap-1">
                          {([{ value: 0, label: 'Serré' }, { value: 8, label: 'Normal' }, { value: 16, label: 'Espacé' }, { value: 32, label: 'Large' }] as const).map(({ value, label }) => (
                            <button key={value} type="button"
                              onClick={() => saveMenuTypo({ menuSpacing: value })}
                              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors focus:outline-none ${menuSpacing === value ? 'border-accent bg-accent/10 text-accent' : 'border-border text-muted-foreground hover:border-accent/50'}`}
                            >{label}</button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* ── Row 2: font family + text color ── */}
                    <div className="flex flex-wrap items-start gap-4">
                      {/* Font family */}
                      <div>
                        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5">Police</p>
                        <select
                          value={menuFont}
                          onChange={e => {
                            const v = e.target.value;
                            const mf = HERO_FONTS.find(f => f.value === v);
                            if (mf?.google) loadGoogleFont(v);
                            saveMenuTypo({ menuFont: v });
                          }}
                          className="h-9 rounded-lg border border-border bg-background text-sm px-2 focus:outline-none focus:border-accent cursor-pointer"
                          style={{ fontFamily: menuFont || undefined }}
                        >
                          <option value="">Défaut (Inter)</option>
                          {HERO_FONTS.filter(f => f.value !== 'Inter').map(f => (
                            <option key={f.value} value={f.value} style={{ fontFamily: f.value }}>{f.label}</option>
                          ))}
                        </select>
                      </div>
                      {/* Base text color */}
                      <div>
                        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5">Couleur du texte</p>
                        <div className="flex items-center gap-1.5">
                          {(['#ffffff', '#e5e7eb', '#9ca3af', '#374151', '#111827'] as const).map(c => (
                            <button key={c} type="button"
                              onClick={() => saveMenuTypo({ menuTextColor: menuTextColor === c ? '' : c })}
                              className={`w-7 h-7 rounded-md border-2 transition-all focus:outline-none ${menuTextColor === c ? 'border-accent scale-110' : 'border-transparent hover:border-border'}`}
                              style={{ backgroundColor: c, boxShadow: c === '#ffffff' ? 'inset 0 0 0 1px #e5e7eb' : undefined }}
                            />
                          ))}
                          <label className="relative w-7 h-7 rounded-md border border-border overflow-hidden cursor-pointer" title="Couleur personnalisée">
                            <span className="absolute inset-0 flex items-center justify-center text-[10px] text-muted-foreground font-bold select-none">+</span>
                            <input type="color" className="absolute opacity-0 inset-0 w-full h-full cursor-pointer"
                              value={menuTextColor || '#ffffff'}
                              onChange={e => saveMenuTypo({ menuTextColor: e.target.value })} />
                          </label>
                          {menuTextColor && (
                            <button type="button" onClick={() => saveMenuTypo({ menuTextColor: '' })}
                              className="text-[10px] text-muted-foreground hover:text-destructive transition-colors focus:outline-none">
                              ✕
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                    </div>
                  );
                })()}
              </div>

              <div>
                <h2 className="text-lg font-bold mb-1 flex items-center gap-2">
                  <Palette className="w-4 h-4 text-muted-foreground" />Couleurs du thème — A &amp; B
                </h2>
                <p className="text-sm text-muted-foreground mb-3">Couleur A : onglets actifs, badges et navigation. Couleur B : fonds de page (blanc par défaut), suivie par le mode Auto du fond des pages.</p>
                {dealerId && <AccentColorPicker dealerId={dealerId} primaryColor={(d as any)?.primaryColor} secondaryColor={(d as any)?.secondaryColor} />}
              </div>





              {/* ── Espacement des sections ── */}
              {(() => {
                const curSpacing = (getLatestDispOpts() as any).sectionSpacing ?? 40;
                return (
                  <div>
                    <h2 className="text-lg font-bold mb-1 flex items-center gap-2">
                      <AlignLeft className="w-4 h-4 text-muted-foreground" />Espacement des sections
                    </h2>
                    <p className="text-sm text-muted-foreground mb-3">Espace vertical entre les blocs de contenu sur votre vitrine.</p>
                    <div className="bg-card border border-border rounded-2xl p-5 space-y-3">
                      <div className="flex gap-2">
                        {([['Compact', 24], ['Normal', 40], ['Aéré', 64], ['Large', 80]] as const).map(([label, val]) => (
                          <button key={val} type="button"
                            onClick={async () => {
                              const cur = getLatestDispOpts();
                              const spacingOpts = JSON.stringify({ ...cur, sectionSpacing: val });
                              postDisplayOptions(dealerId, spacingOpts);
                              const _uq44 = (old: any) => old ? { ...old, displayOptions: spacingOpts } : old; qc.setQueryData(['/api/dealers/my'], _uq44); qc.setQueryData([`/api/dealers/${dealerId}`], _uq44);
                              await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: spacingOpts }) }));
                            }}
                            className={`flex-1 h-9 text-xs font-medium rounded-lg border transition-colors focus:outline-none ${(getLatestDispOpts() as any).sectionSpacing === val || (!((getLatestDispOpts() as any).sectionSpacing) && val === 40) ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:bg-muted'}`}>
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* ── Rayon des coins (global card border-radius) ── */}
              {(() => {
                const curRadius = (getLatestDispOpts() as any).cardRadius ?? 16;
                return (
                  <div>
                    <h2 className="text-lg font-bold mb-1 flex items-center gap-2">
                      <Settings2 className="w-4 h-4 text-muted-foreground" />Rayon des coins
                    </h2>
                    <p className="text-sm text-muted-foreground mb-3">Ajuste l'arrondi des cartes et des boutons sur votre vitrine.</p>
                    <div className="bg-card border border-border rounded-2xl p-5 space-y-4">
                      <div className="flex items-center gap-4">
                        <input type="range" min={0} max={32} step={2}
                          defaultValue={curRadius}
                          key={curRadius}
                          onMouseUp={async (e) => {
                            const val = parseInt((e.target as HTMLInputElement).value, 10);
                            const cur = getLatestDispOpts();
                            const radiusOpts = JSON.stringify({ ...cur, cardRadius: val });
                            postDisplayOptions(dealerId, radiusOpts);
                            const _uq45 = (old: any) => old ? { ...old, displayOptions: radiusOpts } : old; qc.setQueryData(['/api/dealers/my'], _uq45); qc.setQueryData([`/api/dealers/${dealerId}`], _uq45);
                            await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: radiusOpts }) }));
                          }}
                          className="flex-1 accent-accent cursor-pointer"
                        />
                        <span className="text-sm font-mono w-8 text-right text-muted-foreground">{(getLatestDispOpts() as any).cardRadius ?? 16}px</span>
                      </div>
                      <div className="flex gap-3">
                        {[0, 8, 16, 24, 32].map(r => (
                          <button key={r} type="button"
                            onClick={async () => {
                              const cur = getLatestDispOpts();
                              const radiusPresetOpts = JSON.stringify({ ...cur, cardRadius: r });
                              postDisplayOptions(dealerId, radiusPresetOpts);
                              const _uq46 = (old: any) => old ? { ...old, displayOptions: radiusPresetOpts } : old; qc.setQueryData(['/api/dealers/my'], _uq46); qc.setQueryData([`/api/dealers/${dealerId}`], _uq46);
                              await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: radiusPresetOpts }) }));
                            }}
                            className={`flex-1 h-8 border text-xs font-medium transition-colors focus:outline-none ${(getLatestDispOpts() as any).cardRadius === r ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:bg-muted'}`}
                            style={{ borderRadius: `${r}px` }}>
                            {r}px
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })()}

              <div>
                <h2 className="text-lg font-bold mb-1 flex items-center gap-2">
                  <Star className="w-4 h-4 text-muted-foreground" />Badge d'avis clients
                </h2>
                <p className="text-sm text-muted-foreground mb-3">Personnalisez la couleur du texte et choisissez où afficher le badge d'avis sur votre vitrine.</p>
                <div className="bg-card border border-border rounded-2xl p-5 space-y-5">
                {/* ── Avis colour ── */}
                {(() => {
                  const avisColor: string = (() => { try { return d?.displayOptions ? JSON.parse(d.displayOptions).avisColor ?? '' : ''; } catch { return ''; } })();
                  const AVIS_PRESETS = [
                    { value: '#000000', label: 'Noir',   color: '#000000' },
                    { value: '#ffffff', label: 'Blanc',  color: '#ffffff' },
                    { value: '#2563eb', label: 'Bleu',   color: '#2563eb' },
                    { value: '#ef4444', label: 'Rouge',  color: '#ef4444' },
                    { value: '#eab308', label: 'Jaune',  color: '#eab308' },
                  ];
                  const saveAvisColor = (v: string) => {
                    const cur = getLatestDispOpts();
                    { const _n = JSON.stringify({ ...cur, avisColor: v }); const _updC = (old: any) => old ? { ...old, displayOptions: _n } : old; qc.setQueryData(['/api/dealers/my'], _updC); qc.setQueryData([`/api/dealers/${dealerId}`], _updC); save('displayOptions', _n); }
                  };
                  return (
                    <div>
                      <p className="text-xs text-muted-foreground font-semibold uppercase tracking-wide mb-2">Couleur du texte des avis clients</p>
                      <div className="flex items-center gap-2 flex-wrap">
                        {AVIS_PRESETS.map(c => (
                          <button key={c.value} type="button" title={c.label}
                            onClick={() => saveAvisColor(c.value)}
                            className={`w-7 h-7 rounded-lg border-2 transition-all focus:outline-none flex-shrink-0 ${avisColor === c.value ? 'border-accent scale-110 shadow-md' : 'border-border hover:scale-105'}`}
                            style={{ backgroundColor: c.color }} />
                        ))}
                        <input type="color" value={avisColor || '#f59e0b'}
                          onChange={e => saveAvisColor(e.target.value)}
                          className="w-7 h-7 rounded-lg border border-border cursor-pointer p-0.5 bg-transparent flex-shrink-0"
                          title="Couleur personnalisée" />
                        {avisColor && (
                          <button type="button" onClick={() => saveAvisColor('')}
                            className="text-xs text-muted-foreground hover:text-destructive transition-colors underline">Réinitialiser</button>
                        )}
                      </div>
                    </div>
                  );
                })()}
                {/* ── Avis badge placement ── */}
                {(() => {
                  const pos: string      = (() => { try { return d?.displayOptions ? JSON.parse(d.displayOptions).avisBadgePos    ?? 'hero'         : 'hero';         } catch { return 'hero';         } })();
                  const heroPos: string     = (() => { try { return d?.displayOptions ? JSON.parse(d.displayOptions).avisBadgeHeroPos     ?? 'bottom-left' : 'bottom-left'; } catch { return 'bottom-left'; } })();
                  const bandeauAlign: string = (() => { try { return d?.displayOptions ? JSON.parse(d.displayOptions).avisBadgeBandeauAlign ?? 'left' : 'left'; } catch { return 'left'; } })();
                  const piedAlign: string    = (() => { try { return d?.displayOptions ? JSON.parse(d.displayOptions).avisBadgePiedAlign    ?? 'left' : 'left'; } catch { return 'left'; } })();
                  const MAIN_OPT = [
                    { value: 'hero',         label: 'Sur la photo',   desc: 'Positionné sur votre photo de couverture' },
                    { value: 'bandeau',      label: 'Sous la photo',  desc: 'Dans la bande blanche sous le hero' },
                    { value: 'pied-de-page', label: 'En bas de page', desc: 'Juste avant le pied de page' },
                  ] as const;
                  const HERO_POS = [
                    { value: 'top-left',     icon: '↖', label: 'Haut gauche' },
                    { value: 'top-center',   icon: '↑', label: 'Haut centre' },
                    { value: 'top-right',    icon: '↗', label: 'Haut droite' },
                    { value: 'bottom-left',  icon: '↙', label: 'Bas gauche' },
                    { value: 'bottom-center',icon: '↓', label: 'Bas centre' },
                    { value: 'bottom-right', icon: '↘', label: 'Bas droite' },
                  ] as const;
                  const save_ = (key: string, v: string) => {
                    const cur = getLatestDispOpts();
                    { const _n = JSON.stringify({ ...cur, [key]: v }); const _updC = (old: any) => old ? { ...old, displayOptions: _n } : old; qc.setQueryData(['/api/dealers/my'], _updC); qc.setQueryData([`/api/dealers/${dealerId}`], _updC); save('displayOptions', _n); }
                  };
                  return (
                    <div>
                      <p className="text-xs text-muted-foreground font-semibold uppercase tracking-wide mb-2">Emplacement du badge d'avis</p>
                      <div className="flex flex-col gap-2">
                        {MAIN_OPT.map(o => (
                          <div key={o.value}>
                            <button type="button" onClick={() => save_('avisBadgePos', o.value)}
                              className={`w-full flex items-start gap-3 px-3 py-2.5 rounded-xl border-2 text-left transition-all focus:outline-none ${pos === o.value ? 'border-accent bg-accent/8' : 'border-border hover:border-accent/40'}`}>
                              <span className={`mt-0.5 w-4 h-4 rounded-full border-2 flex-shrink-0 flex items-center justify-center ${pos === o.value ? 'border-accent' : 'border-muted-foreground/40'}`}>
                                {pos === o.value && <span className="w-2 h-2 rounded-full bg-accent" />}
                              </span>
                              <span>
                                <span className={`block text-sm font-medium ${pos === o.value ? 'text-accent' : 'text-foreground'}`}>{o.label}</span>
                                <span className="block text-xs text-muted-foreground">{o.desc}</span>
                              </span>
                            </button>
                            {pos === 'hero' && o.value === 'hero' && (
                              <div className="mt-2 px-1">
                                <p className="text-xs text-muted-foreground mb-1.5">Position sur la photo</p>
                                <div className="grid grid-cols-3 gap-1.5">
                                  {HERO_POS.map(p => (
                                    <button key={p.value} type="button"
                                      onClick={() => save_('avisBadgeHeroPos', p.value)}
                                      className={`flex flex-col items-center gap-0.5 py-2 rounded-lg border-2 text-xs transition-all focus:outline-none ${heroPos === p.value ? 'border-accent bg-accent/8 text-accent font-semibold' : 'border-border hover:border-accent/40 text-muted-foreground'}`}>
                                      <span className="text-base leading-none">{p.icon}</span>
                                      <span>{p.label}</span>
                                    </button>
                                  ))}
                                </div>
                              </div>
                            )}
                            {pos === 'pied-de-page' && o.value === 'pied-de-page' && (
                              <div className="mt-2 px-1">
                                <p className="text-xs text-muted-foreground mb-1.5">Alignement en bas de page</p>
                                <div className="grid grid-cols-3 gap-1.5">
                                  {([{ value: 'left', icon: '←', label: 'Gauche' }, { value: 'center', icon: '↔', label: 'Centre' }, { value: 'right', icon: '→', label: 'Droite' }] as const).map(p => (
                                    <button key={p.value} type="button"
                                      onClick={() => save_('avisBadgePiedAlign', p.value)}
                                      className={`flex flex-col items-center gap-0.5 py-2 rounded-lg border-2 text-xs transition-all focus:outline-none ${piedAlign === p.value ? 'border-accent bg-accent/8 text-accent font-semibold' : 'border-border hover:border-accent/40 text-muted-foreground'}`}>
                                      <span className="text-base leading-none">{p.icon}</span>
                                      <span>{p.label}</span>
                                    </button>
                                  ))}
                                </div>
                              </div>
                            )}
                            {pos === 'bandeau' && o.value === 'bandeau' && (
                              <div className="mt-2 px-1">
                                <p className="text-xs text-muted-foreground mb-1.5">Alignement dans la bande</p>
                                <div className="grid grid-cols-3 gap-1.5">
                                  {([{ value: 'left', icon: '←', label: 'Gauche' }, { value: 'center', icon: '↔', label: 'Centre' }, { value: 'right', icon: '→', label: 'Droite' }] as const).map(p => (
                                    <button key={p.value} type="button"
                                      onClick={() => save_('avisBadgeBandeauAlign', p.value)}
                                      className={`flex flex-col items-center gap-0.5 py-2 rounded-lg border-2 text-xs transition-all focus:outline-none ${bandeauAlign === p.value ? 'border-accent bg-accent/8 text-accent font-semibold' : 'border-border hover:border-accent/40 text-muted-foreground'}`}>
                                      <span className="text-base leading-none">{p.icon}</span>
                                      <span>{p.label}</span>
                                    </button>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })()}
                </div>
              </div>
              <div>
                <h2 className="text-lg font-bold mb-1 flex items-center gap-2">
                  <Palette className="w-4 h-4 text-muted-foreground" />Thème des boutons
                </h2>
                <p className="text-sm text-muted-foreground mb-3">Couleur, texte et forme appliqués à tous les boutons de votre vitrine.</p>
                {dealerId && <ButtonThemePicker dealerId={dealerId} displayOptions={d?.displayOptions} />}
              </div>

              {/* ── Style des prix (global) ── */}
              <div>
                <h2 className="text-lg font-bold mb-1 flex items-center gap-2">
                  <Palette className="w-4 h-4 text-muted-foreground" />Style des prix
                </h2>
                <p className="text-sm text-muted-foreground mb-3">Couleur, police et taille appliquées à tous les prix affichés sur votre vitrine.</p>
                {(() => {
                  const ps = (() => { try { return d?.displayOptions ? (JSON.parse(d.displayOptions).priceStyle ?? {}) : {}; } catch { return {}; } })();
                  const savePs = async (patch: Record<string, unknown>) => {
                    const prev = latestDispOptsRaw(d?.displayOptions);
                    // Merge from the latest queued options, not the render-time snapshot,
                    // so rapid successive edits don't overwrite each other.
                    const curPs = (prev as any).priceStyle && typeof (prev as any).priceStyle === 'object' ? (prev as any).priceStyle : {};
                    const next = { ...curPs, ...patch };
                    Object.keys(next).forEach(k => { if ((next as any)[k] === undefined) delete (next as any)[k]; });
                    await save('displayOptions', JSON.stringify({ ...prev, priceStyle: next }));
                  };
                  const preview: React.CSSProperties = {
                    color:      ps.color || undefined,
                    fontWeight: ps.bold === false ? 500 : 700,
                    fontStyle:  ps.italic ? 'italic' : 'normal',
                    fontFamily: ps.font ? `'${ps.font}', system-ui` : undefined,
                    fontSize:   ps.size ? `${ps.size}px` : undefined,
                  };
                  return (
                    <div className="bg-card border border-border rounded-2xl p-5 space-y-3">
                      {/* Live preview — split light/dark so any colour is visible */}
                      <div className="rounded-lg overflow-hidden border border-border flex">
                        <div className="flex-1 bg-white px-3 py-2.5">
                          <span style={preview} className="text-lg">12 500 000 FCFA</span>
                        </div>
                        <div className="flex-1 bg-slate-900 px-3 py-2.5">
                          <span style={preview} className="text-lg">12 500 000 FCFA</span>
                        </div>
                      </div>
                      {/* Toggles + colour */}
                      <div className="flex items-center gap-2 flex-wrap">
                        <button type="button" onClick={() => savePs({ bold: ps.bold === false ? true : false })}
                          className={`px-3 py-1.5 rounded-lg border text-sm font-bold transition-colors focus:outline-none ${ps.bold !== false ? 'border-accent bg-accent/10 text-accent' : 'border-border text-muted-foreground hover:border-accent/50'}`}>
                          B
                        </button>
                        <button type="button" onClick={() => savePs({ italic: !ps.italic })}
                          className={`px-3 py-1.5 rounded-lg border text-sm italic transition-colors focus:outline-none ${ps.italic ? 'border-accent bg-accent/10 text-accent' : 'border-border text-muted-foreground hover:border-accent/50'}`}>
                          I
                        </button>
                        <div className="flex items-center gap-1.5 ml-auto">
                          <input type="color" value={ps.color || '#111827'}
                            onChange={e => savePs({ color: e.target.value })}
                            className="w-8 h-8 rounded-lg border border-border cursor-pointer p-0.5 bg-transparent flex-shrink-0" />
                          <input {...plainProps} type="text" value={ps.color || ''}
                            placeholder="#111827"
                            onChange={e => savePs({ color: e.target.value || undefined })}
                            className="w-20 text-xs rounded-lg border border-border bg-background px-2 py-1.5 font-mono focus:outline-none focus:ring-1 focus:ring-accent" />
                        </div>
                      </div>
                      {/* Low-contrast warning */}
                      {(() => {
                        if (!ps.color) return null;
                        const h = (ps.color as string).replace('#', '');
                        if (h.length < 6) return null;
                        const r = parseInt(h.slice(0,2),16), g = parseInt(h.slice(2,4),16), b = parseInt(h.slice(4,6),16);
                        const lum = (r*299 + g*587 + b*114) / 1000;
                        if (lum <= 210) return null;
                        return (
                          <p className="text-xs text-amber-600 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5">
                            ⚠️ Cette couleur est très claire : les prix risquent d'être peu lisibles sur fond blanc.
                          </p>
                        );
                      })()}
                      {/* Per-situation colours */}
                      <div className="border-t border-border pt-3 space-y-2">
                        <p className="text-xs text-muted-foreground font-semibold uppercase tracking-wide">Couleurs selon la situation</p>
                        {([
                          { key: 'offerColor',    label: 'Prix en promotion',       hint: 'quand le véhicule est en réduction', fallback: '#DC2626' },
                          { key: 'oldPriceColor', label: 'Ancien prix barré',        hint: 'affiché à côté du prix réduit',      fallback: '#9CA3AF' },
                          { key: 'rentalColor',   label: 'Tarif de location / jour', hint: 'véhicules proposés à la location',   fallback: '#4F46E5' },
                        ] as const).map(row => (
                          <div key={row.key} className="flex items-center gap-2">
                            <div className="flex-1 min-w-0">
                              <p className="text-xs font-medium">{row.label}</p>
                              <p className="text-[10px] text-muted-foreground truncate">{row.hint}</p>
                            </div>
                            <input type="color" value={ps[row.key] || row.fallback}
                              onChange={e => savePs({ [row.key]: e.target.value })}
                              className="w-8 h-8 rounded-lg border border-border cursor-pointer p-0.5 bg-transparent flex-shrink-0" />
                            <input {...plainProps} type="text" value={ps[row.key] || ''}
                              placeholder="Défaut"
                              onChange={e => savePs({ [row.key]: e.target.value || undefined })}
                              className="w-20 text-xs rounded-lg border border-border bg-background px-2 py-1.5 font-mono focus:outline-none focus:ring-1 focus:ring-accent" />
                          </div>
                        ))}
                      </div>
                      {/* Font + size row */}
                      <div className="flex items-center gap-2">
                        <div className="flex-1">
                          <p className="text-[10px] text-muted-foreground mb-1">Police</p>
                          <select value={ps.font || ''}
                            onChange={e => { const v = e.target.value; if (v) loadGoogleFont(v); savePs({ font: v || undefined }); }}
                            style={{ fontFamily: ps.font ? `'${ps.font}', system-ui` : undefined }}
                            className="w-full text-xs rounded-lg border border-border bg-background px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-accent">
                            <option value="">Défaut</option>
                            {HERO_FONTS.map(f => (
                              <option key={f.value} value={f.value} style={{ fontFamily: f.value }}>{f.label}</option>
                            ))}
                          </select>
                        </div>
                        <div className="w-20 flex-shrink-0">
                          <p className="text-[10px] text-muted-foreground mb-1">Taille (px)</p>
                          <input type="number" value={ps.size || ''}
                            placeholder="20"
                            min={12} max={40}
                            onChange={e => savePs({ size: e.target.value ? Number(e.target.value) : undefined })}
                            className="w-full text-xs rounded-lg border border-border bg-background px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-accent" />
                        </div>
                        {(ps.color || ps.font || ps.size || ps.italic || ps.bold === false) && (
                          <div className="flex-shrink-0 self-end">
                            <button type="button"
                              onClick={() => { const prev = latestDispOptsRaw(d?.displayOptions); const { priceStyle: _ignored, ...rest } = prev as any; save('displayOptions', JSON.stringify(rest)); }}
                              className="text-xs px-3 py-1.5 rounded-lg border border-border text-muted-foreground hover:bg-muted transition-colors focus:outline-none">
                              Réinitialiser
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* ── Page background selector ── */}
              <div>
                <h2 className="text-lg font-bold mb-1">Fond des pages</h2>
                <p className="text-sm text-muted-foreground mb-3">Les sections de votre vitrine alternent entre deux couleurs de fond. Choisissez les deux : Couleur 1 (bandes colorées) et Couleur 2 (bandes claires, blanc par défaut).</p>
                <div className="bg-card border border-border rounded-2xl p-5 space-y-3">
                {(() => {
                  const currentPageBg: string = (() => { try { return d?.displayOptions ? JSON.parse(d.displayOptions).pageBackground ?? '' : ''; } catch { return ''; } })();
                  const currentPageBg2: string = (() => { try { return d?.displayOptions ? JSON.parse(d.displayOptions).pageBackground2 ?? '' : ''; } catch { return ''; } })();
                  // 'auto' = Couleur B (secondaire) si définie, sinon tint dérivé de la couleur principale
                  const autoTint = (() => {
                    const sec = (d as any)?.secondaryColor as string | undefined;
                    if (sec) return sec;
                    const hex = (((d as any)?.primaryColor as string | undefined) || '#2563EB').replace('#', '');
                    if (hex.length < 6) return '#f7f6f4';
                    const mix = (c: number) => Math.round(c + (255 - c) * 0.93);
                    const r = mix(parseInt(hex.slice(0, 2), 16)), g = mix(parseInt(hex.slice(2, 4), 16)), b = mix(parseInt(hex.slice(4, 6), 16));
                    return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
                  })();
                  const BG_OPTIONS: { value: string; label: string; color: string }[] = [
                    { value: '',        label: 'Défaut', color: '#f7f6f4' },
                    { value: 'auto',    label: 'Auto — suit la couleur principale', color: autoTint },
                    { value: '#ffffff', label: 'Blanc',  color: '#ffffff' },
                    { value: '#f5f5f5', label: 'Gris 1', color: '#f5f5f5' },
                    { value: '#ebebeb', label: 'Gris 2', color: '#ebebeb' },
                    { value: '#e0e0e0', label: 'Gris 3', color: '#e0e0e0' },
                    { value: '#d4d4d4', label: 'Gris 4', color: '#d4d4d4' },
                  ];
                  const BG2_OPTIONS: { value: string; label: string; color: string }[] = [
                    { value: '',        label: 'Blanc (défaut)', color: '#ffffff' },
                    { value: 'auto',    label: 'Auto — suit la couleur principale', color: autoTint },
                    { value: '#fafafa', label: 'Gris très clair', color: '#fafafa' },
                    { value: '#f5f5f5', label: 'Gris 1', color: '#f5f5f5' },
                    { value: '#f7f6f4', label: 'Crème',  color: '#f7f6f4' },
                    { value: '#f0f4f8', label: 'Bleuté', color: '#f0f4f8' },
                  ];
                  const renderRow = (
                    title: string, hint: string,
                    opts: { value: string; label: string; color: string }[],
                    cur: string, key: 'pageBackground' | 'pageBackground2', fallback: string,
                  ) => (
                    <div>
                      <p className="text-xs text-muted-foreground font-semibold uppercase tracking-wide mb-0.5">{title}</p>
                      <p className="text-[11px] text-muted-foreground mb-2">{hint}</p>
                      <div className="flex gap-2 flex-wrap items-center">
                        {opts.map(opt => (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => savePageBackground(opt.value, key)}
                            title={opt.label}
                            className={`relative w-10 h-10 rounded-xl border-2 transition-all focus:outline-none flex-shrink-0 ${cur === opt.value ? 'border-accent ring-2 ring-accent/25 scale-105' : 'border-border hover:border-accent/50'}`}
                            style={{ backgroundColor: opt.color }}
                          >
                            {cur === opt.value && (
                              <span className="absolute inset-0 flex items-center justify-center">
                                <Check className="w-3.5 h-3.5 text-accent drop-shadow-sm" />
                              </span>
                            )}
                          </button>
                        ))}
                        <span className="text-xs text-muted-foreground ml-1">
                          {opts.find(o => o.value === cur)?.label ?? (cur && !opts.find(o => o.value === cur) ? 'Personnalisée' : opts[0].label)}
                        </span>
                        <div className="flex items-center gap-1.5 ml-auto">
                          <input type="color" value={(cur && cur !== 'auto' ? cur : fallback)}
                            onChange={e => savePageBackground(e.target.value, key)}
                            className="w-7 h-7 rounded-lg border border-border cursor-pointer p-0.5 bg-transparent"
                            title="Couleur personnalisée" />
                          <span className="text-xs text-muted-foreground">Perso</span>
                        </div>
                      </div>
                    </div>
                  );
                  return (
                    <div className="space-y-4">
                      {renderRow('Couleur 1 — bandes colorées', 'Appliquée aux sections colorées qui alternent sur vos pages.', BG_OPTIONS, currentPageBg, 'pageBackground', '#f7f6f4')}
                      {renderRow('Couleur 2 — bandes claires', 'Appliquée aux sections claires (blanches par défaut) qui alternent avec la Couleur 1.', BG2_OPTIONS, currentPageBg2, 'pageBackground2', '#ffffff')}
                    </div>
                  );
                })()}
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Globe className="w-3.5 h-3.5 flex-shrink-0" />
                  <span>Couleur sur domaine personnalisé → <button type="button" onClick={() => setSection('domaine')} className="underline text-accent hover:opacity-80 focus:outline-none">section Domaine</button></span>
                </div>
                </div>
              </div>

              <div>
                <h2 className="text-lg font-bold mb-1 flex items-center gap-2">
                  <Star className="w-4 h-4 text-muted-foreground" />Icônes
                </h2>
                <p className="text-sm text-muted-foreground mb-3">Couleur et taille des icônes affichées sur votre vitrine.</p>
                {dealerId && <IconStyleSection dealerId={dealerId} displayOptions={d?.displayOptions} primaryColor={(d as any)?.primaryColor} />}
              </div>

              <div>
                <h2 className="text-lg font-bold mb-1 flex items-center gap-2"><Type className="w-4 h-4 text-muted-foreground" />Typographie globale</h2>
                <p className="text-sm text-muted-foreground mb-3">Couleur et taille appliquées aux titres et textes sur toutes les pages de votre vitrine.</p>
                {dealerId && <TypographySection dealerId={dealerId} displayOptions={d?.displayOptions} />}
              </div>

              <div>
                <h2 className="text-lg font-bold mb-1 flex items-center gap-2">
                  <Share2 className="w-4 h-4 text-muted-foreground" />Réseaux sociaux
                </h2>
                <p className="text-sm text-muted-foreground mb-3">Liens vers vos pages sur les réseaux sociaux — affichés dans le pied de page de votre vitrine.</p>
                {dealerId && <SocialLinksEditor dealerId={dealerId} displayOptions={d?.displayOptions} />}
              </div>

              {/* ── Annonces épinglées (À la une) ── */}
              {(() => {
                const allItems: any[] = (allListingsForStats as any)?.items ?? [];
                if (allItems.length === 0) return null;
                const parsed = latestDispOptsRaw(d?.displayOptions);
                const pinnedIds: number[] = Array.isArray(parsed.pinnedListingIds) ? parsed.pinnedListingIds : [];

                const savePinned = async (ids: number[]) => {
                  const newOpts = JSON.stringify({ ...parsed, pinnedListingIds: ids });
                  const _uq47 = (old: any) => old ? { ...old, displayOptions: newOpts } : old; qc.setQueryData(['/api/dealers/my'], _uq47); qc.setQueryData([`/api/dealers/${dealerId}`], _uq47);
                  await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: newOpts }) }));
                };

                const toggle = async (id: number) => {
                  if (pinnedIds.includes(id)) {
                    await savePinned(pinnedIds.filter(x => x !== id));
                  } else if (pinnedIds.length < 5) {
                    await savePinned([...pinnedIds, id]);
                  }
                };

                return (
                  <div>
                    <h2 className="text-lg font-bold mb-1 flex items-center gap-2">
                      <Star className="w-4 h-4 text-amber-500" />Annonces épinglées — <span className="text-muted-foreground">&ldquo;À la une&rdquo;</span>
                    </h2>
                    <p className="text-sm text-muted-foreground mb-3">Sélectionnez jusqu'à 5 annonces à mettre en avant sur la page d'accueil de votre vitrine. Elles s'affichent dans un carrousel doré en haut de la liste.</p>
                    <div className="bg-card border border-border rounded-2xl p-5">
                      {pinnedIds.length >= 5 && (
                        <p className="text-xs text-amber-600 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mb-4 flex items-center gap-1.5">
                          <Star className="w-3 h-3" />Maximum de 5 annonces épinglées atteint.
                        </p>
                      )}
                      <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                        {allItems.filter((l: any) => l.status === 'active' || pinnedIds.includes(l.id)).map((l: any) => {
                          const isPinned = pinnedIds.includes(l.id);
                          const disabled = !isPinned && pinnedIds.length >= 5;
                          return (
                            <button
                              key={l.id}
                              type="button"
                              disabled={disabled}
                              onClick={() => toggle(l.id)}
                              className={`w-full flex items-center gap-3 p-3 rounded-xl border text-left transition-colors focus:outline-none ${isPinned ? 'border-amber-400 bg-amber-50' : 'border-border hover:border-accent/50 hover:bg-muted/40'} ${disabled ? 'opacity-40 cursor-not-allowed' : ''}`}
                            >
                              {l.photos?.[0] ? (
                                <img src={l.photos[0]} alt="" className="w-10 h-10 rounded-lg object-cover flex-shrink-0" />
                              ) : (
                                <div className="w-10 h-10 rounded-lg bg-muted flex-shrink-0" />
                              )}
                              <div className="flex-1 min-w-0">
                                <p className="text-sm font-medium truncate">{l.make} {l.model}</p>
                                <p className="text-xs text-muted-foreground">{l.year} · {l.price ? `${Number(l.price).toLocaleString('fr-FR')} FCFA` : 'Prix non renseigné'}</p>
                              </div>
                              {isPinned && <Star className="w-4 h-4 text-amber-500 fill-amber-400 flex-shrink-0" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              })()}

              <div>
                <h2 className="text-lg font-bold mb-1 flex items-center gap-2">
                  <Palette className="w-4 h-4 text-muted-foreground" />Pied de page
                </h2>
                <p className="text-sm text-muted-foreground mb-3">Couleur de fond et style du texte du footer sur votre vitrine.</p>
                {dealerId && <FooterColorPicker dealerId={dealerId} displayOptions={d?.displayOptions} />}
              </div>
            </div>
          )}

          {/* ── PAGES ── */}
          {section === 'pages' && hasDealer && (
            <PagesEditor dealerId={dealerId!} dealer={d} onNavigate={setSection} initialPage={initialPage} />
          )}

          {/* ── PROFIL ── */}
          {section === 'profil' && hasDealer && (
            <div className="space-y-6">
              {/* Profile completeness bar */}
              {(() => {
                const checks = [
                  { label: 'Nom',           done: !!d?.name },
                  { label: 'Description',   done: !!d?.description },
                  { label: 'Ville',         done: !!d?.city },
                  { label: 'Téléphone',     done: !!d?.phone },
                  { label: 'Logo',          done: !!d?.logoUrl },
                  { label: 'Photo couv.',   done: !!(d?.coverPhotos || d?.coverUrl) },
                  { label: 'Adresse',       done: !!d?.address },
                  { label: 'Email',         done: !!d?.email },
                  { label: 'Horaires',      done: !!d?.openingHours },
                  { label: 'Licence',       done: !!d?.licenseNumber },
                ];
                const done = checks.filter(c => c.done).length;
                const pct  = Math.round((done / checks.length) * 100);
                const color = pct >= 80 ? 'bg-green-500' : pct >= 50 ? 'bg-amber-500' : 'bg-red-400';
                const missing = checks.filter(c => !c.done).map(c => c.label);
                return (
                  <div className="bg-card border border-border rounded-2xl p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-semibold">Complétude du profil</p>
                      <span className={`text-sm font-bold ${pct >= 80 ? 'text-green-600' : pct >= 50 ? 'text-amber-600' : 'text-red-500'}`}>{pct}%</span>
                    </div>
                    <div className="h-2 bg-muted rounded-full overflow-hidden">
                      <div className={`h-full rounded-full transition-all ${color}`} style={{ width: `${pct}%` }} />
                    </div>
                    {missing.length > 0 && (
                      <p className="text-xs text-muted-foreground">Manque : {missing.join(', ')}</p>
                    )}
                  </div>
                );
              })()}
              <div>
                <h2 className="text-lg font-bold mb-1">Informations de la concession</h2>
                <p className="text-sm text-muted-foreground">Cliquez sur un champ pour le modifier. Les acheteurs voient ces informations sur votre vitrine.</p>
              </div>
              <div className="bg-card border border-border rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div className="sm:col-span-2">
                  <EditableField label="Nom de la concession" value={d?.name} placeholder="Nom de votre concession" icon={Building2} onSave={v => save('name', v)} />
                </div>
                <div className="sm:col-span-2">
                  <p className="text-xs text-muted-foreground font-medium mb-1.5 flex items-center gap-1.5"><Car className="w-3.5 h-3.5" />Type de concession</p>
                  <div className="flex flex-wrap gap-2">
                    {(['Concessionnaire officiel', 'Indépendant', 'Importateur', 'Négociant', 'Enchères', 'Location'] as const).map(type => (
                      <button key={type} type="button"
                        onClick={async () => {
                          const cur = getLatestDispOpts();
                          const next = (cur as any).dealerType === type ? '' : type;
                          const dtOpts = JSON.stringify({ ...cur, dealerType: next });
                          postDisplayOptions(dealerId, dtOpts);
                          const _uq48 = (old: any) => old ? { ...old, displayOptions: dtOpts } : old; qc.setQueryData(['/api/dealers/my'], _uq48); qc.setQueryData([`/api/dealers/${dealerId}`], _uq48);
                          await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: dtOpts }) }));
                        }}
                        className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors focus:outline-none ${(getLatestDispOpts() as any).dealerType === type ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:bg-muted'}`}>
                        {type}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <EditableField label="À propos de nous" value={d?.description} placeholder="Décrivez votre concession (spécialités, années d'expérience, services…)" multiline icon={FileText} onSave={v => save('description', v)} />
                </div>
                <EditableField label="Slogan / Phrase d'accroche" value={(d as any)?.tagline ?? ''} placeholder="Ex : Votre partenaire auto de confiance depuis 2010" icon={Star} onSave={v => save('tagline', v || null)} />
                <EditableField label="Ville" value={d?.city} placeholder="Ex : Abidjan" icon={MapPin} onSave={v => save('city', v)} />
                <EditableField label="Adresse" value={d?.address} placeholder="Ex : Rue des Jardins, Zone 4" icon={MapPin} onSave={v => save('address', v)} />
                <EditableField label="Téléphone" value={d?.phone} placeholder="Ex : +225 07 00 00 00 00" icon={Phone} onSave={v => save('phone', v)} />
                <EditableField label="Email" value={d?.email} placeholder="Ex : contact@maconcession.ci" icon={Mail} onSave={v => save('email', v)} />
                <EditableField label="Numéro de licence" value={d?.licenseNumber} placeholder="Numéro de licence professionnelle" icon={FileText} onSave={v => save('licenseNumber', v)} />
                <EditableField label="Année de création" value={(d as any)?.foundingYear ? String((d as any).foundingYear) : ''} placeholder="Ex : 2018" icon={Calendar} onSave={v => { const yr = parseInt(v, 10); (save as any)('foundingYear', isNaN(yr) ? null : yr); }} />
                <EditableField label="WhatsApp (si différent du tél.)" value={(d as any)?.whatsappNumber ?? ''} placeholder="Ex : +225 07 00 00 00 00" icon={Phone} onSave={v => save('whatsappNumber', v || null)} />
                <EditableField label="Site web" value={(d as any)?.websiteUrl ?? ''} placeholder="Ex : https://maconcession.ci" icon={ExternalLink} onSave={v => (save as any)('websiteUrl', v || null)} />
                {/* Langues parlées */}
                <div className="sm:col-span-2">
                  <p className="text-xs text-muted-foreground font-medium mb-2 flex items-center gap-1.5"><Globe className="w-3.5 h-3.5" />Langues de la vitrine (menu de traduction)</p>
                  <p className="text-[11px] text-muted-foreground mb-2">Les langues sélectionnées apparaissent dans le sélecteur de langue en haut de votre vitrine. Le français est toujours inclus.</p>
                  <div className="flex flex-wrap gap-2">
                    {(['Anglais', 'Espagnol', 'Portugais', 'Allemand', 'Chinois'] as const).map(lang => {
                      const langs: string[] = JSON.parse((getLatestDispOpts() as any).languesParlees || '[]');
                      const active = langs.includes(lang);
                      return (
                        <button key={lang} type="button"
                          onClick={async () => {
                            const cur = getLatestDispOpts();
                            const prev: string[] = JSON.parse((cur as any).languesParlees || '[]');
                            const next = active ? prev.filter(l => l !== lang) : [...prev, lang];
                            const _nq49 = JSON.stringify({ ...cur, languesParlees: JSON.stringify(next) }); const _uq49 = (old: any) => old ? { ...old, displayOptions: _nq49 } : old; qc.setQueryData(['/api/dealers/my'], _uq49); qc.setQueryData([`/api/dealers/${dealerId}`], _uq49);
                            await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: _nq49 }) }));
                          }}
                          className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors focus:outline-none ${active ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:bg-muted'}`}>
                          {lang}
                        </button>
                      );
                    })}
                  </div>
                </div>
                {/* Certifications / Accréditations */}
                <div className="sm:col-span-2">
                  <p className="text-xs text-muted-foreground font-medium mb-2 flex items-center gap-1.5"><ShieldCheck className="w-3.5 h-3.5" />Certifications & accréditations</p>
                  <input {...proseProps}
                    type="text"
                    defaultValue={(getLatestDispOpts() as any).certifications || ''}
                    placeholder="Ex : Agrément DGSN, ISO 9001, Membre OICA…"
                    onBlur={async (e) => {
                      const cur = getLatestDispOpts();
                      const _nq50 = JSON.stringify({ ...cur, certifications: e.target.value.trim() }); const _uq50 = (old: any) => old ? { ...old, displayOptions: _nq50 } : old; qc.setQueryData(['/api/dealers/my'], _uq50); qc.setQueryData([`/api/dealers/${dealerId}`], _uq50);
                      await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: _nq50 }) }));
                    }}
                    className="w-full h-9 rounded-lg border border-border bg-background text-sm px-3 focus:outline-none focus:ring-1 focus:ring-accent"
                  />
                </div>
                <LocationPicker
                  initialLat={(() => { try { return d?.displayOptions ? JSON.parse(d.displayOptions).mapLat ?? null : null; } catch { return null; } })()}
                  initialLng={(() => { try { return d?.displayOptions ? JSON.parse(d.displayOptions).mapLng ?? null : null; } catch { return null; } })()}
                  address={d?.address}
                  city={d?.city}
                  onConfirm={async (lat, lng, resolvedAddress, resolvedCity) => {
                    const curOpts = latestDispOptsRaw(d?.displayOptions);
                    const newOpts = JSON.stringify({ ...curOpts, mapLat: lat, mapLng: lng });
                    const body: Record<string, unknown> = { displayOptions: newOpts };
                    if (resolvedAddress) body.address = resolvedAddress;
                    if (resolvedCity)    body.city    = resolvedCity;
                    const updated = await update.mutateAsync({ dealerId: dealerId!, data: body as any });
                    qc.setQueryData(['/api/dealers/my'], updated);
                    qc.setQueryData([`/api/dealers/${dealerId}`], updated);
                    toast({ title: 'Position enregistrée ✓' });
                  }}
                />
                <div className="sm:col-span-2">
                  <p className="text-xs text-muted-foreground font-medium mb-2 flex items-center gap-1.5"><Clock className="w-3.5 h-3.5" />Horaires d'ouverture</p>
                  <OpeningHoursEditor value={d?.openingHours} onSave={v => save('openingHours', v)} />
                </div>
              </div>

              {/* ── Succursales ── */}
              <div className="bg-card border border-border rounded-2xl p-5 space-y-4">
                <div>
                  <h3 className="text-sm font-semibold flex items-center gap-1.5 mb-0.5">
                    <MapPin className="w-3.5 h-3.5 text-muted-foreground" />
                    Succursales
                  </h3>
                  <p className="text-xs text-muted-foreground">Ajoutez vos autres points de vente. Ils apparaîtront sur votre fiche concessionnaire.</p>
                </div>
                <BranchesEditor
                  raw={(d as any)?.branches}
                  onSave={v => save('branches', v ?? '')}
                />
              </div>

              {/* Marques représentées */}
              {(() => {
                const cur = getLatestDispOpts();
                const brands: string[] = Array.isArray(cur.representedBrands) ? cur.representedBrands : [];
                const removeBrand = async (b: string) => {
                  const next = brands.filter(x => x !== b);
                  const _nq51 = JSON.stringify({ ...cur, representedBrands: next }); const _uq51 = (old: any) => old ? { ...old, displayOptions: _nq51 } : old; qc.setQueryData(['/api/dealers/my'], _uq51); qc.setQueryData([`/api/dealers/${dealerId}`], _uq51);
                  await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: _nq51 }) }));
                };
                return (
                  <div className="bg-card border border-border rounded-2xl p-5 space-y-3">
                    <div>
                      <h3 className="text-sm font-semibold flex items-center gap-1.5 mb-0.5">
                        <Car className="w-3.5 h-3.5 text-muted-foreground" />
                        Marques représentées
                      </h3>
                      <p className="text-xs text-muted-foreground">Saisissez chaque marque que vous proposez et appuyez sur Entrée.</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {brands.map((b, i) => (
                        <span key={i} className="flex items-center gap-1 text-xs px-3 py-1.5 rounded-full border border-border bg-muted font-medium">
                          {b}
                          <button type="button" onClick={() => removeBrand(b)} className="ml-0.5 text-muted-foreground hover:text-foreground focus:outline-none">
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                    <div className="flex items-center gap-2">
                      <input {...nameProps}
                        id="brand-input-field"
                        type="text"
                        placeholder="Ex : Toyota, BMW, Mercedes…"
                        className="flex-1 h-8 px-3 rounded-lg border border-border bg-background text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                        onKeyDown={async (e) => {
                          if (e.key === 'Enter' || e.key === ',') {
                            e.preventDefault();
                            const val = (e.target as HTMLInputElement).value.trim().replace(/,$/, '');
                            if (!val || brands.includes(val)) return;
                            const next = [...brands, val];
                            const brandAddOpts = JSON.stringify({ ...getLatestDispOpts(), representedBrands: next });
                            postDisplayOptions(dealerId, brandAddOpts);
                            const _uq52 = (old: any) => old ? { ...old, displayOptions: brandAddOpts } : old; qc.setQueryData(['/api/dealers/my'], _uq52); qc.setQueryData([`/api/dealers/${dealerId}`], _uq52);
                            await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: brandAddOpts }) }));
                            (e.target as HTMLInputElement).value = '';
                          }
                        }}
                      />
                      <button type="button"
                        onClick={async () => {
                          const inp = document.getElementById('brand-input-field') as HTMLInputElement | null;
                          if (!inp) return;
                          const val = inp.value.trim();
                          if (!val || brands.includes(val)) return;
                          const next = [...brands, val];
                          const brandBtnOpts = JSON.stringify({ ...getLatestDispOpts(), representedBrands: next });
                          postDisplayOptions(dealerId, brandBtnOpts);
                          const _uq53 = (old: any) => old ? { ...old, displayOptions: brandBtnOpts } : old; qc.setQueryData(['/api/dealers/my'], _uq53); qc.setQueryData([`/api/dealers/${dealerId}`], _uq53);
                          await queueDisplayOptionsPatch(dealerId, () => customFetch(`/api/dealers/${dealerId}`, { method: 'PATCH', body: JSON.stringify({ displayOptions: brandBtnOpts }) }));
                          inp.value = '';
                        }}
                        className="px-3 h-8 rounded-lg bg-accent text-accent-foreground text-xs font-medium hover:bg-accent/90 transition-colors focus:outline-none">
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })()}

              {/* Notification preferences */}
              <div className="bg-card border border-border rounded-2xl p-5 space-y-4">
                <div>
                  <h3 className="text-sm font-semibold flex items-center gap-1.5 mb-0.5">
                    <Newspaper className="w-3.5 h-3.5 text-muted-foreground" />
                    Notifications
                  </h3>
                  <p className="text-xs text-muted-foreground">Choisissez quand vous souhaitez être notifié.</p>
                </div>
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-medium">Nouvelles annonces autour de moi</p>
                      <p className="text-xs text-muted-foreground">Alertes lorsqu'un vendeur publie un véhicule dans votre zone de recherche.</p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        const updated = await update.mutateAsync({ dealerId: dealerId!, data: { notifyNewListings: !(d as any)?.notifyNewListings } as any });
                        qc.setQueryData(['/api/dealers/my'], updated);
                        qc.setQueryData([`/api/dealers/${dealerId}`], updated);
                      }}
                      className={`relative w-11 h-6 rounded-full transition-colors flex-shrink-0 ${(d as any)?.notifyNewListings ? 'bg-primary' : 'bg-muted-foreground/30'}`}
                    >
                      <span className={`absolute top-1 w-4 h-4 rounded-full bg-white shadow transition-transform ${(d as any)?.notifyNewListings ? 'left-6' : 'left-1'}`} />
                    </button>
                  </div>
                  {/* Additional preference toggles */}
                  {(['notifyNewMessage', 'notifyNewBooking', 'notifyListingExpiry', 'notifyNewReview'] as const).map((key) => {
                    const labels: Record<string, { title: string; desc: string }> = {
                      notifyNewMessage: { title: 'Nouveau message', desc: "Lorsqu'un acheteur vous envoie un message." },
                      notifyNewBooking: { title: 'Nouvelle demande de RDV', desc: "Lorsqu'un acheteur soumet une demande de rendez-vous." },
                      notifyListingExpiry: { title: "Expiration d'annonce", desc: "Rappel 24h avant qu'une annonce expire." },
                      notifyNewReview: { title: 'Nouvel avis', desc: "Lorsqu'un acheteur laisse un avis sur votre concession." },
                    };
                    const { title, desc } = labels[key] ?? { title: key, desc: '' };
                    return (
                      <div key={key} className="flex items-center justify-between gap-4">
                        <div>
                          <p className="text-sm font-medium">{title}</p>
                          <p className="text-xs text-muted-foreground">{desc}</p>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            const updated = await update.mutateAsync({ dealerId: dealerId!, data: { [key]: !(d as any)?.[key] } as any });
                            qc.setQueryData(['/api/dealers/my'], updated);
                            qc.setQueryData([`/api/dealers/${dealerId}`], updated);
                          }}
                          className={`relative w-11 h-6 rounded-full transition-colors flex-shrink-0 ${(d as any)?.[key] ? 'bg-primary' : 'bg-muted-foreground/30'}`}
                        >
                          <span className={`absolute top-1 w-4 h-4 rounded-full bg-white shadow transition-transform ${(d as any)?.[key] ? 'left-6' : 'left-1'}`} />
                        </button>
                      </div>
                    );
                  })}
                  {(d as any)?.notifyNewListings && (
                    <div className="pl-0 flex items-center gap-3">
                      <p className="text-xs text-muted-foreground flex-shrink-0">Rayon de recherche :</p>
                      <div className="flex gap-1.5 flex-wrap">
                        {([25, 50, 100, 200] as const).map(km => (
                          <button
                            key={km}
                            type="button"
                            onClick={async () => {
                              const updated = await update.mutateAsync({ dealerId: dealerId!, data: { notifyRadiusKm: km } as any });
                              qc.setQueryData(['/api/dealers/my'], updated);
                              qc.setQueryData([`/api/dealers/${dealerId}`], updated);
                            }}
                            className={`text-xs px-2.5 py-1 rounded-full border font-medium transition-colors ${(d as any)?.notifyRadiusKm === km ? 'bg-primary text-primary-foreground border-primary' : 'border-border text-muted-foreground hover:border-primary'}`}
                          >
                            {km} km
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={async () => {
                            const updated = await update.mutateAsync({ dealerId: dealerId!, data: { notifyRadiusKm: null } as any });
                            qc.setQueryData(['/api/dealers/my'], updated);
                            qc.setQueryData([`/api/dealers/${dealerId}`], updated);
                          }}
                          className={`text-xs px-2.5 py-1 rounded-full border font-medium transition-colors ${!(d as any)?.notifyRadiusKm ? 'bg-primary text-primary-foreground border-primary' : 'border-border text-muted-foreground hover:border-primary'}`}
                        >
                          National
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div>
                <h2 className="text-lg font-bold mb-1">Affichage sur la vitrine</h2>
                <p className="text-sm text-muted-foreground mb-3">Choisissez quelles informations sont visibles par les acheteurs sur votre page publique.</p>
                <div className="bg-card border border-border rounded-2xl p-5">
                  <DisplayOptionsEditor value={d?.displayOptions} onSave={v => {
                    const preserved = latestDispOptsRaw(d?.displayOptions);
                    const incoming  = (() => { try { return v ? JSON.parse(v) : {}; } catch { return {}; } })();
                    save('displayOptions', JSON.stringify({ ...preserved, ...incoming }));
                  }} />
                </div>
              </div>

              {/* ── Staff management ── */}
              {dealerId && <StaffManager dealerId={dealerId} />}
            </div>
          )}

          {false && (() => {
            // NOTE: This block is disabled (`false &&`) and never renders. The
            // following locals exist only so the dead code typechecks; they are
            // never evaluated at runtime.
            const statsPeriod: '7j' | '30j' | '90j' = '7j';
            const setStatsPeriod = (_p: '7j' | '30j' | '90j') => {};
            const statementMonth = '';
            const setStatementMonth = (_v: string) => {};
            const statementLoading = false;
            const handleDownloadStatement = () => {};
            const allListings: any[] = (allListingsForStats as any)?.items ?? [];
            const topByViews = [...allListings].sort((a, b) => (b.views ?? 0) - (a.views ?? 0)).slice(0, 8);
            const maxViews = Math.max(1, ...topByViews.map(l => l.views ?? 0));
            return (
              <div className="space-y-6">
                <div className="flex items-start justify-between gap-4 flex-wrap">
                  <div>
                    <h2 className="text-lg font-bold mb-1">Statistiques</h2>
                    <p className="text-sm text-muted-foreground">Performance de votre vitrine en temps réel.</p>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <div className="flex items-center gap-1 bg-muted rounded-lg p-1">
                      {(['7j', '30j', '90j'] as const).map(p => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setStatsPeriod(p)}
                          className={`text-xs px-3 py-1.5 rounded-md font-medium transition-colors ${statsPeriod === p ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="month"
                        value={statementMonth}
                        onChange={e => setStatementMonth(e.target.value)}
                        className="text-xs border border-border rounded-md px-2 py-1.5 bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                        max={`${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`}
                      />
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={handleDownloadStatement}
                        disabled={statementLoading}
                        className="flex items-center gap-1.5 text-xs"
                      >
                        {statementLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                        Télécharger relevé
                      </Button>
                    </div>
                  </div>
                </div>
                {stats ? (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                    {[
                      { label: 'Annonces actives', value: (stats as any).liveListings ?? 0, color: 'text-green-600', bg: 'bg-green-50', icon: CheckCircle },
                      { label: 'En attente', value: (stats as any).pendingListings ?? 0, color: 'text-yellow-600', bg: 'bg-yellow-50', icon: Clock },
                      { label: 'Total annonces', value: (stats as any).totalListings ?? 0, color: 'text-blue-600', bg: 'bg-blue-50', icon: BarChart2 },
                      { label: 'Vues totales annonces', value: (stats as any).totalViews ?? 0, color: 'text-purple-600', bg: 'bg-purple-50', icon: Eye },
      { label: 'Vues de la vitrine', value: (stats as any).storefrontViews ?? 0, color: 'text-violet-600', bg: 'bg-violet-50', icon: Store },
                      { label: 'Annonces vendues', value: (stats as any).soldListings ?? 0, color: 'text-orange-600', bg: 'bg-orange-50', icon: CheckCircle2 },
                      { label: 'Messages reçus', value: (stats as any).totalConversations ?? 0, color: 'text-indigo-600', bg: 'bg-indigo-50', icon: MessageCircle },
                      { label: `Contacts (${statsPeriod === '7j' ? '7 jours' : statsPeriod === '30j' ? '30 jours' : '90 jours'})`, value: (stats as any).conversationsLast7Days ?? 0, color: 'text-teal-600', bg: 'bg-teal-50', icon: MessageCircle },
                      { label: 'Favoris ajoutés', value: (stats as any).totalSaved ?? 0, color: 'text-pink-600', bg: 'bg-pink-50', icon: Heart },
                    ].map(({ label, value, color, bg, icon: Icon }) => (
                      <div key={label} className={`${bg} rounded-2xl p-5`}>
                        <Icon className={`w-5 h-5 ${color} mb-3`} />
                        <p className={`text-3xl font-bold ${color}`}>{value.toLocaleString('fr-FR')}</p>
                        <p className="text-xs text-muted-foreground mt-1">{label}</p>
                      </div>
                    ))}
                    {/* Response rate — computed separately */}
                    {(() => {
                      const rate = (stats as any).responseRate;
                      return rate !== null && rate !== undefined ? (
                        <div className="bg-cyan-50 rounded-2xl p-5">
                          <MessageCircle className="w-5 h-5 text-cyan-600 mb-3" />
                          <p className="text-3xl font-bold text-cyan-600">{rate}%</p>
                          <p className="text-xs text-muted-foreground mt-1">Taux de réponse</p>
                        </div>
                      ) : null;
                    })()}
                    {/* Conversion rate — computed separately as it renders a string not a number */}
                    {(() => {
                      const views = (stats as any).totalViews ?? 0;
                      const convs = (stats as any).totalConversations ?? 0;
                      const rate  = views > 0 ? ((convs / views) * 100).toFixed(1) + '%' : '—';
                      return (
                        <div className="bg-teal-50 rounded-2xl p-5">
                          <TrendingUp className="w-5 h-5 text-teal-600 mb-3" />
                          <p className="text-3xl font-bold text-teal-600">{rate}</p>
                          <p className="text-xs text-muted-foreground mt-1">Taux de conversion</p>
                        </div>
                      );
                    })()}
                  </div>
                ) : (
                  <div className="text-sm text-muted-foreground">Chargement…</div>
                )}

                {/* Top listings by views bar chart */}
                {topByViews.length > 0 && (
                  <div className="bg-card border border-border rounded-2xl p-5">
                    <h3 className="text-sm font-semibold mb-4 flex items-center gap-2">
                      <Eye className="w-4 h-4 text-purple-500" />
                      Top annonces par vues
                    </h3>
                    <div className="space-y-3">
                      {topByViews.map((l, i) => {
                        const pct = Math.round(((l.views ?? 0) / maxViews) * 100);
                        return (
                          <div key={l.id} className="flex items-center gap-3">
                            <span className="text-xs text-muted-foreground w-4 text-right flex-shrink-0">{i + 1}</span>
                            <div className="flex-grow min-w-0">
                              <div className="flex items-center justify-between mb-1">
                                <span className="text-xs font-medium truncate max-w-[200px]">{l.make} {l.model} {l.year}</span>
                                <span className="text-xs text-muted-foreground ml-2 flex-shrink-0 flex items-center gap-2">
                                  {(l.views ?? 0).toLocaleString('fr-FR')} vues
                                  {(l as any).conversations != null && <span className="text-blue-500">· {(l as any).conversations} contacts</span>}
                                </span>
                              </div>
                              <div className="h-2 bg-muted rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-purple-500 rounded-full transition-all"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Top marques breakdown */}
                {allListings.length > 0 && (() => {
                  const mkCounts: Record<string, number> = {};
                  for (const l of allListings) if (l.make) mkCounts[l.make] = (mkCounts[l.make] || 0) + 1;
                  const topMakes = Object.entries(mkCounts).sort((a, b) => b[1] - a[1]).slice(0, 8);
                  const maxMk = Math.max(1, ...topMakes.map(([, c]) => c));
                  if (!topMakes.length) return null;
                  return (
                    <div className="bg-card border border-border rounded-2xl p-5">
                      <h3 className="text-sm font-semibold mb-4 flex items-center gap-2">
                        <Car className="w-4 h-4 text-blue-500" />Top marques en stock
                      </h3>
                      <div className="space-y-2.5">
                        {topMakes.map(([make, count]) => {
                          const pct = Math.round((count / maxMk) * 100);
                          return (
                            <div key={make} className="flex items-center gap-3">
                              <span className="text-xs font-medium w-20 truncate">{make}</span>
                              <div className="flex-grow h-2 bg-muted rounded-full overflow-hidden">
                                <div className="h-full bg-blue-500 rounded-full transition-all" style={{ width: `${pct}%` }} />
                              </div>
                              <span className="text-xs text-muted-foreground w-6 text-right flex-shrink-0">{count}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}

                {/* Top villes breakdown */}
                {allListings.length > 0 && (() => {
                  const cityCounts: Record<string, number> = {};
                  for (const l of allListings) {
                    const city = l.location?.split(',')[0]?.trim();
                    if (city) cityCounts[city] = (cityCounts[city] || 0) + 1;
                  }
                  const topCities = Object.entries(cityCounts).sort((a, b) => b[1] - a[1]).slice(0, 6);
                  const maxCity = Math.max(1, ...topCities.map(([, c]) => c));
                  if (topCities.length < 2) return null;
                  return (
                    <div className="bg-card border border-border rounded-2xl p-5">
                      <h3 className="text-sm font-semibold mb-4 flex items-center gap-2">
                        <MapPin className="w-4 h-4 text-emerald-500" />Top villes
                      </h3>
                      <div className="space-y-2.5">
                        {topCities.map(([city, count]) => {
                          const pct = Math.round((count / maxCity) * 100);
                          return (
                            <div key={city} className="flex items-center gap-3">
                              <span className="text-xs font-medium w-20 truncate">{city}</span>
                              <div className="flex-grow h-2 bg-muted rounded-full overflow-hidden">
                                <div className="h-full bg-emerald-500 rounded-full transition-all" style={{ width: `${pct}%` }} />
                              </div>
                              <span className="text-xs text-muted-foreground w-6 text-right flex-shrink-0">{count}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}

                {/* Status distribution mini-chart */}
                {stats && (
                  <div className="bg-card border border-border rounded-2xl p-5">
                    <h3 className="text-sm font-semibold mb-4 flex items-center gap-2">
                      <BarChart2 className="w-4 h-4 text-blue-500" />
                      Répartition par statut
                    </h3>
                    <div className="flex items-end gap-3 h-24">
                      {[
                        { label: 'Actives', value: (stats as any).liveListings ?? 0, color: 'bg-green-500' },
                        { label: 'Attente', value: (stats as any).pendingListings ?? 0, color: 'bg-yellow-500' },
                        { label: 'Vendues', value: (stats as any).soldListings ?? 0, color: 'bg-orange-500' },
                        { label: 'Refusées', value: (stats as any).rejectedListings ?? 0, color: 'bg-red-500' },
                      ].map(({ label, value, color }) => {
                        const total = Math.max(1, (stats as any).totalListings ?? 1);
                        const h = Math.max(4, Math.round((value / total) * 80));
                        return (
                          <div key={label} className="flex flex-col items-center gap-1 flex-1">
                            <span className="text-xs font-bold">{value}</span>
                            <div className="w-full flex items-end justify-center" style={{ height: 64 }}>
                              <div className={`w-full rounded-t-md ${color} transition-all`} style={{ height: `${h}px` }} />
                            </div>
                            <span className="text-[10px] text-muted-foreground text-center leading-tight">{label}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* ── RENDEZ-VOUS ── */}

          {/* ── DOMAINE PERSONNALISÉ ── */}
          {section === 'domaine' && hasDealer && (
            <div className="space-y-6">
              <div>
                <h2 className="text-lg font-bold mb-1 flex items-center gap-2"><Globe className="w-4 h-4 text-muted-foreground" />Domaine personnalisé</h2>
                <p className="text-sm text-muted-foreground">Connectez votre propre nom de domaine à votre vitrine AutoMoto.</p>
              </div>

              {/* Domain input */}
              <div className="bg-card border border-border rounded-2xl p-5 space-y-4">
                <div>
                  <p className="text-sm font-semibold mb-1">Nom de domaine</p>
                  <p className="text-xs text-muted-foreground mb-3">Entrez le domaine ou sous-domaine que vous souhaitez utiliser (sans <code className="bg-muted px-1 rounded">https://</code>).</p>
                </div>
              </div>

              {/* DNS instructions */}
              <div className="bg-card border border-border rounded-2xl p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <Server className="w-4 h-4 text-muted-foreground" />
                  <p className="text-sm font-semibold">Configuration DNS</p>
                </div>
                <p className="text-xs text-muted-foreground">Ajoutez l'enregistrement suivant chez votre registraire de domaine :</p>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-muted/50">
                        <th className="text-left px-3 py-2 rounded-tl-lg font-semibold text-muted-foreground">Type</th>
                        <th className="text-left px-3 py-2 font-semibold text-muted-foreground">Nom / Hôte</th>
                        <th className="text-left px-3 py-2 rounded-tr-lg font-semibold text-muted-foreground">Valeur (CNAME)</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="border-t border-border">
                        <td className="px-3 py-2 font-mono font-bold text-accent">CNAME</td>
                        <td className="px-3 py-2 font-mono text-muted-foreground">@ ou votre sous-domaine</td>
                        <td className="px-3 py-2 font-mono text-foreground select-all">dealers.automoto.ci</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <p className="text-xs text-muted-foreground">La propagation DNS peut prendre jusqu'à 48 heures. Contactez le support une fois votre domaine pointé.</p>
              </div>

              {/* Custom background note */}
              <div className="flex items-start gap-3 p-4 bg-accent/5 border border-accent/20 rounded-xl">
                <Palette className="w-4 h-4 text-accent mt-0.5 flex-shrink-0" />
                <p className="text-xs text-muted-foreground">
                  La <span className="font-semibold text-foreground">couleur de fond personnalisée</span> pour votre domaine propre se configure dans <button type="button" onClick={() => setSection('logo')} className="underline text-accent hover:opacity-80 focus:outline-none">Logo et thème → Fond des pages</button>.
                </p>
              </div>
            </div>
          )}

          {/* ── CONTENT MANAGEMENT ── */}
          {section === 'content' && hasDealer && (
            <ContentSection dealerId={dealerId!} dealer={d} />
          )}

          {/* ── SEO ── */}
          {section === 'seo' && hasDealer && (() => {
            return (
              <>
                <SeoSection dealerId={dealerId!} displayOptions={d?.displayOptions} dealerName={d?.name} dealerCity={d?.city} />
                <section className="bg-card border border-border rounded-2xl overflow-hidden">
                  <div className="px-6 py-4 border-b flex items-center gap-3">
                    <Search className="w-5 h-5 text-muted-foreground flex-shrink-0" />
                    <div>
                      <h3 className="font-semibold text-foreground">SEO des pages</h3>
                      <p className="text-xs text-muted-foreground mt-0.5">Titre et méta-description affichés par Google pour chaque page.</p>
                    </div>
                  </div>
                  <div className="px-6 py-4 space-y-1">
                    <PageSeoEditor dealerId={dealerId!} tab="annonces" displayOptions={d?.displayOptions} pageLabel="Home" dealerName={d?.name} dealerCity={d?.city} />
                    <PageSeoEditor dealerId={dealerId!} tab="vehicules" displayOptions={d?.displayOptions} pageLabel="Nos véhicules" dealerName={d?.name} dealerCity={d?.city} />
                    <PageSeoEditor dealerId={dealerId!} tab="apropos" displayOptions={d?.displayOptions} pageLabel="À propos" dealerName={d?.name} dealerCity={d?.city} />
                    <PageSeoEditor dealerId={dealerId!} tab="contact" displayOptions={d?.displayOptions} pageLabel="Contact" dealerName={d?.name} dealerCity={d?.city} />
                    <PageSeoEditor dealerId={dealerId!} tab="avis" displayOptions={d?.displayOptions} pageLabel="Avis" dealerName={d?.name} dealerCity={d?.city} />
                    <PageSeoEditor dealerId={dealerId!} tab="blog" displayOptions={d?.displayOptions} pageLabel="Blog" dealerName={d?.name} dealerCity={d?.city} />
                    <PageSeoEditor dealerId={dealerId!} tab="guide" displayOptions={d?.displayOptions} pageLabel="Guide" dealerName={d?.name} dealerCity={d?.city} />
                  </div>
                </section>
              </>
            );
          })()}



          {/* ── ANNONCES ── */}
          {section === 'annonces' && hasDealer && (
            <DealerListingsManager
              dealerId={dealerId!}
              onSell={() => setLocation('/sell/formulaire')}
              onMarketplace={() => setSection('marketplace')}
              storefrontUrl={`/dealers/${(d as any)?.slug ?? dealerId}/storefront`}
            />
          )}

          {/* ── STATISTIQUES ── */}
          {section === 'stats' && hasDealer && (
            <DealerStatsSection dealerId={dealerId!} stats={stats} allListingsForStats={allListingsForStats} />
          )}

          {/* ── RENDEZ-VOUS ── */}
          {section === 'rendez-vous' && hasDealer && (
            <DealerRendezVous dealerId={dealerId!} sellerId={(d as any)?.userId} />
          )}

          {/* ── LEADS ── */}
          {section === 'leads' && hasDealer && (
            <div className="space-y-6">
              <div>
                <h2 className="text-lg font-bold mb-1 flex items-center gap-2">
                  <MessageCircle className="w-4 h-4 text-muted-foreground" />Demandes de rappel &amp; Leads
                </h2>
                <p className="text-sm text-muted-foreground">Toutes les demandes de contact et rappels reçus via votre vitrine.</p>
              </div>
              <DealerCallbackLeads dealerId={dealerId!} />
              <DealerLeads dealerId={dealerId!} />
            </div>
          )}

          {/* ── AVIS CLIENTS ── */}
          {section === 'avis' && hasDealer && (
            <DealerAvisSection dealerId={dealerId!} />
          )}

          {/* ── MEMBRES ── */}
          {section === 'membres' && hasDealer && canManageMembers && (
            <div className="space-y-6">
              <div>
                <h2 className="text-lg font-bold mb-1 flex items-center gap-2">
                  <Users className="w-4 h-4 text-muted-foreground" />Membres de la concession
                </h2>
                <p className="text-sm text-muted-foreground">Invitez des collaborateurs et définissez les sections auxquelles ils ont accès.</p>
              </div>
              <StaffManager dealerId={dealerId!} />
            </div>
          )}

          {/* ── FORFAIT / ABONNEMENT ── */}
          {section === 'forfait' && hasDealer && isOwner && (() => {
            const plan: string = (d as any)?.plan ?? 'basic';
            const DEALER_PLAN_CONFIG: Record<string, { label: string; color: string; bg: string; listings: string; boosts: string }> = {
              basic:      { label: 'Standard',      color: 'text-slate-700',   bg: 'bg-slate-100',   listings: '10 annonces',  boosts: '2 boosts / mois' },
              premium:    { label: 'Professionnel', color: 'text-blue-700',    bg: 'bg-blue-100',    listings: '50 annonces',  boosts: '10 boosts / mois' },
              enterprise: { label: 'Entreprise',    color: 'text-emerald-700', bg: 'bg-emerald-100', listings: 'Illimité',     boosts: 'Boosts illimités' },
            };
            const cfg = DEALER_PLAN_CONFIG[plan] ?? DEALER_PLAN_CONFIG['basic'];
            return (
              <div className="space-y-6">
                <div>
                  <h2 className="text-lg font-bold mb-1 flex items-center gap-2">
                    <CreditCard className="w-4 h-4 text-muted-foreground" />Votre forfait concessionnaire
                  </h2>
                  <p className="text-sm text-muted-foreground">Le forfait détermine le nombre d'annonces actives et de mises en avant incluses.</p>
                </div>
                <div className="bg-card border border-border rounded-2xl p-5 space-y-4">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Star className="w-4 h-4 text-muted-foreground flex-shrink-0" />
                    <span className="text-sm font-semibold text-foreground">Forfait actuel</span>
                    <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold ${cfg.bg} ${cfg.color}`}>
                      {cfg.label}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <div className="bg-background border border-border rounded-lg px-3 py-1.5 flex items-center gap-2">
                      <p className="text-[10px] text-muted-foreground">Annonces actives</p>
                      <p className="text-sm font-bold text-foreground">{cfg.listings}</p>
                    </div>
                    <div className="bg-background border border-border rounded-lg px-3 py-1.5 flex items-center gap-2">
                      <p className="text-[10px] text-muted-foreground">Mises en avant</p>
                      <p className="text-sm font-bold text-foreground">{cfg.boosts}</p>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">Pour changer de forfait, contactez l'équipe AutoMoto.</p>
                </div>
              </div>
            );
          })()}

          {/* ── ADMINISTRATION ── */}
          {section === 'admin' && isAdmin && (
            <div className="space-y-6">
              <div>
                <h2 className="text-lg font-bold mb-1">Administration</h2>
                <p className="text-sm text-muted-foreground">Outils réservés aux administrateurs de la plateforme.</p>
              </div>

              {/* Reviews manager */}
              <AdminReviewsManager dealerId={dealerId!} />

              <section className="bg-card border border-border rounded-2xl overflow-hidden">
                <div className="px-6 py-4 border-b flex items-center gap-3">
                  <Settings2 className="w-5 h-5 text-muted-foreground" />
                  <div>
                    <h3 className="font-semibold text-foreground">Tarifs de publication</h3>
                    <p className="text-xs text-muted-foreground mt-0.5">Gérez les frais par durée et lancez des offres promotionnelles.</p>
                  </div>
                </div>
                <div className="p-6">
                  <ListingFeesEditor />
                </div>
              </section>
            </div>
          )}

        </main>
      </div>
    </div>
  );
}
