import React, { useState, useRef, useCallback, useEffect } from 'react';
import { useLocation } from 'wouter';
import { useCreateListing, useGetSiteSetting, useInitiateMobileMoneyPayment } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { MAKES, modelsForMake } from '@/data/vehicleData';
import LocationPicker from '@/components/LocationPicker';
import { enginesForModel } from '@/data/vehicleEngines';
import { VEHICLE_OPTIONS } from '@/data/vehicleOptions';
import { PAYMENT_METHODS } from '@/data/paymentMethods';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/useAuth';
import { Loader2, ImagePlus, X, VideoIcon, Upload, CheckCircle2, AlertCircle, Star, ChevronRight, ChevronLeft, Car, Camera, Tag, Zap, TrendingUp, ArrowRight, Building2, ShieldCheck, ScanLine } from 'lucide-react';
import VerificationStep from '@/components/VerificationStep';
import VinScanner, { type VinDecodedData } from '@/components/VinScanner';

const MAX_IMAGES = 10;

// cx/cy = camera dot position in an 80×100 viewBox (car front = top, rear = bottom)
// interior=true → camera is inside the car, no direction line
const PHOTO_SLOTS: { label: string; cx: number; cy: number; interior?: boolean }[] = [
  { label: '3/4 avant droit',    cx: 74, cy: 6  },
  { label: '3/4 avant gauche',   cx: 6,  cy: 6  },
  { label: 'Profil gauche',      cx: 2,  cy: 50 },
  { label: 'Profil droit',       cx: 78, cy: 50 },
  { label: '3/4 arrière droit',  cx: 74, cy: 94 },
  { label: '3/4 arrière gauche', cx: 6,  cy: 94 },
  { label: 'Intérieur avant',    cx: 40, cy: 40, interior: true },
  { label: 'Tableau de bord',    cx: 40, cy: 28, interior: true },
  { label: 'Coffre',             cx: 40, cy: 98 },
  { label: 'Moteur',             cx: 40, cy: 2  },
];

function CarSlotIcon({ cx, cy, interior }: { cx: number; cy: number; interior?: boolean }) {
  const carCx = 40, carCy = 50;
  return (
    <svg viewBox="0 0 80 100" className="w-10 h-[3.1rem]" fill="none" aria-hidden>
      {/* Wheels */}
      <rect x="12" y="20" width="8" height="13" rx="2" fill="#e5e7eb" stroke="#d1d5db" strokeWidth="0.5"/>
      <rect x="60" y="20" width="8" height="13" rx="2" fill="#e5e7eb" stroke="#d1d5db" strokeWidth="0.5"/>
      <rect x="12" y="67" width="8" height="13" rx="2" fill="#e5e7eb" stroke="#d1d5db" strokeWidth="0.5"/>
      <rect x="60" y="67" width="8" height="13" rx="2" fill="#e5e7eb" stroke="#d1d5db" strokeWidth="0.5"/>
      {/* Body */}
      <rect x="19" y="14" width="42" height="72" rx="8" fill="#f3f4f6" stroke="#d1d5db" strokeWidth="1"/>
      {/* Windshields */}
      <rect x="23" y="20" width="34" height="13" rx="3" fill="#e2e8f0"/>
      <rect x="23" y="67" width="34" height="11" rx="3" fill="#e2e8f0"/>
      {/* Direction line (exterior only) */}
      {!interior && (
        <line x1={cx} y1={cy} x2={carCx} y2={carCy}
          stroke="#f59e0b" strokeWidth="1.2" strokeDasharray="3 2" opacity="0.55"/>
      )}
      {/* Camera dot */}
      <circle cx={cx} cy={cy} r="4.5" fill="#f59e0b"/>
      <circle cx={cx} cy={cy} r="2"   fill="white"/>
    </svg>
  );
}
const MAX_VIDEO_MB = 100;
const TOTAL_STEPS = 5;

// ── Boost config ────────────────────────────────────────────────────────────
const VEHICLE_COLORS = [
  { value: 'blanc',   label: 'Blanc' },
  { value: 'noir',    label: 'Noir' },
  { value: 'gris',    label: 'Gris / Argent' },
  { value: 'rouge',   label: 'Rouge' },
  { value: 'bleu',    label: 'Bleu' },
  { value: 'vert',    label: 'Vert' },
  { value: 'beige',   label: 'Beige / Champagne' },
  { value: 'marron',  label: 'Marron / Bordeaux' },
  { value: 'orange',  label: 'Orange' },
  { value: 'jaune',   label: 'Jaune' },
  { value: 'autre',   label: 'Autre' },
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
  { n: 5, label: 'Boost',        icon: Zap         },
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
                  ? 'bg-accent border-accent text-accent-foreground'
                  : active
                  ? 'bg-foreground border-foreground text-background'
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
              <span className={`text-xs font-medium whitespace-nowrap ${active ? 'text-foreground' : done ? 'text-accent' : 'text-muted-foreground'}`}>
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

// ── Section card ───────────────────────────────────────────────────────────
function SectionCard({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
      <div className="px-6 py-5 border-b border-gray-100">
        <h3 className="font-semibold text-base">{title}</h3>
        {subtitle && <p className="text-xs text-muted-foreground mt-0.5">{subtitle}</p>}
      </div>
      <div className="p-6">{children}</div>
    </div>
  );
}

export default function SellPage() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const { isAuthenticated, user } = useAuth();
  const createListing = useCreateListing();
  const { mutate: initiateMobileMoney, isPending: boostPending } = useInitiateMobileMoneyPayment();
  useGetSiteSetting('sell-dialog-hero');

  const [step, setStep] = useState(1);
  const [identityVerified, setIdentityVerified] = useState(false);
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

  // ── Dealer broadcast state (step 3) ─────────────────────────────────────
  const [broadcastDealers, setBroadcastDealers] = useState(false);
  const [dealerRadius,     setDealerRadius]     = useState<0 | 25 | 50 | 100>(0);

  // ── Boost state (step 4) ────────────────────────────────────────────────
  const [boostEnabled,  setBoostEnabled]  = useState(false);
  const [boostTypes,    setBoostTypes]    = useState<Set<'sponsored_banner' | 'top_category'>>(new Set(['sponsored_banner']));
  const [boostDays,     setBoostDays]     = useState<number>(7);
  const [boostProvider, setBoostProvider] = useState('');
  const [boostPhone,    setBoostPhone]    = useState(() => (user as any)?.phone ?? '');

  const toggleBoostType = (t: 'sponsored_banner' | 'top_category') =>
    setBoostTypes(prev => {
      const next = new Set(prev);
      if (next.has(t)) { next.delete(t); } else { next.add(t); }
      return next;
    });

  const imageInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const token = localStorage.getItem('automoto_token') ?? '';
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
    setFeatures([]);
    setPaymentMethods([]);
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
    }));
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
    if (!formData.price) { toast({ title: 'Prix requis', description: 'Veuillez saisir un prix', variant: 'destructive' }); return false; }
    return true;
  };

  const validateStep4 = () => {
    if (!identityVerified) {
      toast({ title: 'Vérification requise', description: 'Veuillez vérifier votre identité avant de continuer.', variant: 'destructive' });
      return false;
    }
    return true;
  };

  const handleNext = () => {
    if (step === 1 && !validateStep1()) return;
    if (step === 3 && !validateStep3()) return;
    if (step === 4 && !validateStep4()) return;
    setStep(s => Math.min(s + 1, TOTAL_STEPS));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const handleBack = () => { setStep(s => Math.max(s - 1, 1)); window.scrollTo({ top: 0, behavior: 'smooth' }); };

  const handleSubmit = async () => {
    if (!isAuthenticated) { setLocation('/login'); return; }
    if (allUploading) { toast({ title: 'Upload en cours', description: 'Veuillez attendre la fin des uploads', variant: 'destructive' }); return; }
    if (boostEnabled && !boostProvider) { toast({ title: 'Opérateur requis', description: 'Choisissez votre opérateur mobile money pour le boost.', variant: 'destructive' }); return; }
    if (boostEnabled && !boostPhone.trim()) { toast({ title: 'Numéro requis', description: 'Entrez votre numéro mobile money pour le boost.', variant: 'destructive' }); return; }

    setSubmitting(true);
    try {
      const listing = await new Promise<any>((resolve, reject) => {
        createListing.mutate({
          data: {
            title: `${formData.make} ${formData.model} ${formData.year}`.trim(), make: formData.make, model: formData.model,
            year: parseInt(formData.year), price: parseInt(formData.price),
            minPrice: formData.minPrice ? parseInt(formData.minPrice) : undefined,
            mileage: formData.mileage ? parseInt(formData.mileage) : undefined,
            location: formData.location, vehicleType: formData.vehicleType as any,
            condition: formData.condition as any,
            fuelType: formData.vehicleType !== 'ev' ? formData.fuelType as any : undefined,
            engineSize: formData.vehicleType !== 'ev' ? (formData.engineSize || undefined) : undefined,
            color: formData.color || undefined,
            description: formData.description,
            durationDays: formData.durationDays as any,
            features,
            paymentMethods,
            ...(broadcastDealers ? { dealerRadiusKm: dealerRadius } : {}),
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

      if (boostEnabled) {
        // Derive single featureType from the selected set
        const featureType: 'sponsored_banner' | 'top_category' | 'both_boosts' =
          boostTypes.has('sponsored_banner') && boostTypes.has('top_category') ? 'both_boosts'
          : boostTypes.has('top_category') ? 'top_category'
          : 'sponsored_banner';
        const boostTotal    = Array.from(boostTypes).reduce((s, t) => s + (BOOST_PRICES[t]?.[boostDays as 7|15|30] ?? 0), 0);
        const publishingFee = feeMap[formData.durationDays] ?? 0;
        const combinedTotal = boostTotal + publishingFee;
        initiateMobileMoney(
          { data: { listingId: listing.id, provider: boostProvider as any, phone: boostPhone.trim(), amount: combinedTotal, returnUrl: `${window.location.origin}/account?boost_pending=1`, featureType: featureType as any, durationDays: boostDays as any } },
          {
            onSuccess: (result: any) => {
              const redirectUrl: string = result.redirectUrl ?? '';
              if (redirectUrl.includes('/dev-complete/')) {
                const safeUrl = redirectUrl.replace(/^http:\/\//, 'https://');
                fetch(safeUrl, { headers: { Authorization: `Bearer ${token}` } })
                  .finally(() => { window.location.href = `${window.location.origin}/account?boost_pending=1`; });
              } else {
                window.location.href = redirectUrl;
              }
            },
            onError: (err: any) => {
              const msg = err?.response?.data?.error ?? "Erreur lors de l'initialisation du paiement boost.";
              toast({ title: 'Erreur boost', description: msg, variant: 'destructive' });
              setSubmitting(false);
            },
          },
        );
      } else {
        toast({ title: '🎉 Annonce soumise !', description: "Notre équipe la vérifie et vous notifiera dès qu'elle sera publiée.", duration: 6000 });
        handleClose();
        setLocation(`/listings/${listing.id}`);
      }
    } catch {
      toast({ title: 'Erreur', description: "Impossible de créer l'annonce", variant: 'destructive' });
      setSubmitting(false);
    }
  };

  const engines = enginesForModel(formData.make, formData.model);
  const fee = feeMap[formData.durationDays];
  const expiry = new Date(Date.now() + formData.durationDays * 86400000).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

  return (
    <div className="min-h-screen bg-gray-50">

      {/* Dark top bar */}
      <div className="bg-[#040e24] text-white">
        <div className="max-w-6xl mx-auto px-6 py-5 flex items-center justify-between">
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
        <div className="max-w-6xl mx-auto px-6 py-5">
          <StepIndicator current={step} />
        </div>
      </div>

      {/* Content */}
      <div className="max-w-6xl mx-auto px-6 py-8 space-y-5">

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

            <SectionCard title="Informations générales" subtitle="Type, état, carburant et localisation">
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
                        {VEHICLE_COLORS.map(c => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </Field>
                </div>
                <div className="col-span-2 space-y-1.5">
                  <label className="text-sm font-medium text-foreground">Localisation<span className="text-destructive ml-0.5">*</span></label>
                  <LocationPicker required value={formData.location} onChange={loc => setFormData(f => ({ ...f, location: loc }))} />
                </div>
              </div>
            </SectionCard>

            <SectionCard title="Marque & Modèle" subtitle="Identifiez précisément votre véhicule">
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

        {/* ══ STEP 2 — PHOTOS & OPTIONS ════════════════════════════════ */}
        {step === 2 && (
          <>
            <SectionCard title="Photos" subtitle="Cliquez sur un emplacement pour ajouter la photo correspondante.">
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
                        {images.length > 1 && (
                          <button type="button" onClick={() => setMainImageId(img.id)}
                            className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full flex items-center justify-center transition-all ${
                              isMain ? 'bg-accent text-accent-foreground opacity-100' : 'bg-black/50 text-yellow-300 opacity-0 group-hover:opacity-100'
                            }`}
                            title={isMain ? 'Photo principale' : 'Définir comme photo principale'}>
                            <Star className={`w-3 h-3 ${isMain ? 'fill-accent-foreground' : 'fill-yellow-300'}`} />
                          </button>
                        )}
                        {isMain && images.length > 1 && (
                          <span className="absolute bottom-0 left-0 right-0 text-center text-[9px] font-semibold bg-accent/80 text-accent-foreground py-0.5">
                            Principale
                          </span>
                        )}
                        <button type="button" onClick={() => removeImage(img.id)}
                          className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-black/60 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity hover:bg-red-600">
                          <X className="w-2.5 h-2.5" />
                        </button>
                      </div>
                    );
                  }
                  // Empty guide slot
                  return (
                    <button
                      key={`slot-${i}`}
                      type="button"
                      onClick={() => imageInputRef.current?.click()}
                      className="aspect-square rounded-xl border-2 border-dashed border-gray-200 hover:border-amber-300 flex flex-col items-center justify-center gap-1 bg-gray-50 hover:bg-amber-50/40 transition-colors group"
                    >
                      <CarSlotIcon cx={slot.cx} cy={slot.cy} interior={slot.interior} />
                      <span className="text-[8.5px] font-medium text-gray-400 group-hover:text-amber-600 text-center px-1 leading-tight transition-colors">
                        {slot.label}
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 text-[11px] text-muted-foreground">{images.length}/{MAX_IMAGES} photos · La première sera affichée en couverture</p>
              <input ref={imageInputRef} type="file" accept="image/*" multiple className="hidden" onChange={handleImagePick} />
            </SectionCard>

            <SectionCard title="Vidéo" subtitle={`Facultatif — maximum ${MAX_VIDEO_MB} Mo`}>
              {video ? (
                <div className="flex items-center gap-3 p-3 bg-gray-50 rounded-xl border border-gray-200">
                  <video src={video.previewUrl} className="w-16 h-11 object-cover rounded-lg" muted />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{video.file.name}</p>
                    {video.status === 'uploading' && (
                      <div className="flex items-center gap-2 mt-1">
                        <div className="flex-1 h-1 bg-border rounded-full overflow-hidden">
                          <div className="h-full bg-accent transition-all" style={{ width: `${video.progress}%` }} />
                        </div>
                        <span className="text-xs">{video.progress}%</span>
                      </div>
                    )}
                    {video.status === 'done' && <p className="text-xs text-green-600 flex items-center gap-1 mt-1"><CheckCircle2 className="w-3 h-3" /> Uploadée</p>}
                    {video.status === 'error' && <p className="text-xs text-red-500 mt-1">{video.error}</p>}
                  </div>
                  <button type="button" onClick={removeVideo} className="text-muted-foreground hover:text-destructive flex-shrink-0"><X className="w-4 h-4" /></button>
                </div>
              ) : (
                <button type="button" onClick={() => videoInputRef.current?.click()}
                  className="w-full py-4 border-2 border-dashed border-gray-200 rounded-xl flex items-center justify-center gap-2 text-sm text-muted-foreground hover:text-accent hover:border-accent/40 transition-colors bg-gray-50">
                  <Upload className="w-4 h-4" /> Ajouter une vidéo
                </button>
              )}
              <input ref={videoInputRef} type="file" accept="video/*" className="hidden" onChange={handleVideoPick} />
            </SectionCard>

            <SectionCard title="Documents du véhicule">
              <div className="space-y-3">
                <Checkbox checked={features.includes('carte_grise')} onChange={() => toggleFeature('carte_grise')} label="Carte grise présente et en règle" />
                <Checkbox checked={features.includes('vignette')} onChange={() => toggleFeature('vignette')} label="Vignette présente et en date" />
              </div>
            </SectionCard>

            <SectionCard title="Options & équipements" subtitle="Sélectionnez tout ce qui est présent sur le véhicule">
              <div className="space-y-6">
                {VEHICLE_OPTIONS.map(group => (
                  <div key={group.group}>
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-3">{group.group}</p>
                    <div className="grid grid-cols-2 gap-x-4 gap-y-2.5">
                      {group.options.map(opt => (
                        <Checkbox key={opt.key} checked={features.includes(opt.key)} onChange={() => toggleFeature(opt.key)} label={opt.label} />
                      ))}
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
            <SectionCard title="Prix" subtitle="Définissez votre prix de vente">
              <div className="grid grid-cols-2 gap-4">
                <Field label="Prix affiché (FCFA)" required>
                  <Input type="number" min="0" value={formData.price} onChange={e => setFormData(f => ({ ...f, price: e.target.value }))} placeholder="Ex: 7 500 000" />
                </Field>
                <Field label="Prix minimum accepté (FCFA)" hint="Confidentiel — visible uniquement par vous. Sert à guider vos négociations.">
                  <Input type="number" min="0" value={formData.minPrice} onChange={e => setFormData(f => ({ ...f, minPrice: e.target.value }))} placeholder="Ex: 6 500 000" />
                </Field>
              </div>
            </SectionCard>

            {/* Dealer broadcast toggle */}
            <button type="button" onClick={() => setBroadcastDealers(v => !v)}
              style={{ padding: broadcastDealers ? '1.5rem' : '1.25rem' }}
              className={`w-full text-left flex items-center gap-4 rounded-2xl border-2 transition-all ${
                broadcastDealers ? 'border-blue-400 bg-blue-50' : 'border-gray-200 bg-white hover:border-blue-300'
              }`}>
              <div className={`w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0 transition-colors ${broadcastDealers ? 'bg-blue-500' : 'bg-gray-100'}`}>
                <Building2 className={`w-5 h-5 ${broadcastDealers ? 'text-white' : 'text-gray-400'}`} />
              </div>
              <div className="flex-1 min-w-0">
                <p className={`font-semibold ${broadcastDealers ? 'text-blue-900' : 'text-foreground'}`}>
                  Vendre à un concessionnaire <span className="text-xs font-normal text-muted-foreground ml-1">— facultatif</span>
                </p>
                <p className="text-sm text-muted-foreground mt-0.5">Diffusez votre véhicule aux concessionnaires agrées pour recevoir leurs meilleures offres.</p>
              </div>
              <div className={`w-11 h-6 rounded-full flex-shrink-0 relative transition-colors ${broadcastDealers ? 'bg-blue-500' : 'bg-gray-200'}`}>
                <div className={`absolute top-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${broadcastDealers ? 'translate-x-5.5' : 'translate-x-0.5'}`} />
              </div>
            </button>

            {broadcastDealers && (
              <div className="rounded-2xl border border-blue-200 bg-blue-50/60 p-5 space-y-3 -mt-2">
                <p className="text-sm font-medium text-blue-900">Zone de diffusion</p>
                <div className="flex gap-2 flex-wrap">
                  {([
                    { value: 0   as const, label: 'National' },
                    { value: 25  as const, label: '25 km'    },
                    { value: 50  as const, label: '50 km'    },
                    { value: 100 as const, label: '100 km'   },
                  ]).map(opt => (
                    <button key={opt.value} type="button" onClick={() => setDealerRadius(opt.value)}
                      className={`px-4 py-2 rounded-full text-sm font-medium border-2 transition-colors ${
                        dealerRadius === opt.value
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white text-foreground border-blue-200 hover:border-blue-400'
                      }`}>
                      {opt.label}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-blue-700">
                  {dealerRadius === 0
                    ? 'Tous les concessionnaires AutoMoto pourront vous faire une offre.'
                    : `Seuls les concessionnaires situés à moins de ${dealerRadius} km recevront votre annonce.`}
                </p>
              </div>
            )}

            <SectionCard title="Durée de publication" subtitle="L'annonce est retirée automatiquement. Vous recevrez un WhatsApp pour la renouveler.">
              <div className="grid grid-cols-5 gap-2">
                {([7, 15, 30, 60, 90] as const).map(days => {
                  const price = feeMap[days];
                  const selected = formData.durationDays === days;
                  return (
                    <button key={days} type="button" onClick={() => setFormData(f => ({ ...f, durationDays: days }))}
                      className={`flex flex-col items-center py-3 px-1 rounded-xl border-2 transition-all ${
                        selected ? 'border-accent bg-accent/5 text-accent' : 'border-gray-200 text-muted-foreground hover:border-accent/40'
                      }`}>
                      <span className="text-lg font-bold leading-tight">{days}</span>
                      <span className="text-xs">jours</span>
                      {price !== undefined && (
                        <span className={`text-[10px] mt-1 font-semibold ${selected ? 'text-accent' : 'text-muted-foreground'}`}>
                          {price === 0 ? 'Gratuit' : new Intl.NumberFormat('fr-FR').format(price)}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center justify-between mt-4 pt-4 border-t border-gray-100 text-sm">
                <span className="text-muted-foreground">Expire le <span className="font-medium text-foreground">{expiry}</span></span>
                {fee !== undefined && (
                  <span className="font-semibold text-foreground">
                    {fee === 0 ? 'Gratuit' : `${new Intl.NumberFormat('fr-FR').format(fee)} FCFA`}
                  </span>
                )}
              </div>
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
                  ['Photos', `${images.length} photo${images.length !== 1 ? 's' : ''}`],
                  ['Options', `${features.length} sélectionnée${features.length !== 1 ? 's' : ''}`],
                  ['Durée', `${formData.durationDays} jours`],
                ].map(([k, v]) => (
                  <div key={String(k)}>
                    <dt className="text-muted-foreground text-xs">{k}</dt>
                    <dd className="font-medium mt-0.5">{v}</dd>
                  </div>
                ))}
              </dl>
            </SectionCard>
          </>
        )}

        {/* ══ STEP 5 — BOOST ═══════════════════════════════════════════ */}
        {step === 5 && (() => {
          const boostTotal    = Array.from(boostTypes).reduce((s, t) => s + (BOOST_PRICES[t]?.[boostDays as 7|15|30] ?? 0), 0);
          const availablePM   = PAYMENT_METHODS.filter(m => m.available);
          const unavailablePM = PAYMENT_METHODS.filter(m => !m.available);

          return (
            <>
              {/* Enable-boost toggle card */}
              <button type="button" onClick={() => setBoostEnabled(v => !v)}
                style={{ padding: boostEnabled ? '2rem' : '1.25rem' }}
                className={`w-full text-left flex items-center gap-4 rounded-2xl border-2 transition-all ${
                  boostEnabled ? 'border-amber-400 bg-amber-50' : 'border-gray-200 bg-white hover:border-amber-300'
                }`}>
                <div className={`w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0 transition-colors ${boostEnabled ? 'bg-amber-400' : 'bg-gray-100'}`}>
                  <Zap className={`w-5 h-5 ${boostEnabled ? 'text-white' : 'text-gray-400'}`} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className={`font-semibold ${boostEnabled ? 'text-amber-800' : 'text-foreground'}`}>
                    Booster mon annonce <span className="text-xs font-normal text-muted-foreground ml-1">— facultatif</span>
                  </p>
                  <p className="text-sm text-muted-foreground mt-0.5">Obtenez plus de vues grâce à une mise en avant payante.</p>
                </div>
                {/* Visual toggle */}
                <div className={`w-11 h-6 rounded-full flex-shrink-0 relative transition-colors ${boostEnabled ? 'bg-amber-400' : 'bg-gray-200'}`}>
                  <div className={`absolute top-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${boostEnabled ? 'translate-x-5.5' : 'translate-x-0.5'}`} />
                </div>
              </button>

              {/* Boost form — type + duration only */}
              {boostEnabled && (
                <>
                  <SectionCard title="① Type de mise en avant" subtitle="Sélectionnez un ou plusieurs types de boost">
                    <div className="space-y-3">
                      {BOOST_OPTIONS.map(opt => {
                        const Icon = opt.Icon;
                        const isSelected = boostTypes.has(opt.key);
                        return (
                          <button key={opt.key} type="button" onClick={() => toggleBoostType(opt.key)}
                            className={`w-full text-left flex items-start gap-3 p-4 rounded-xl border-2 transition-all ${
                              isSelected ? 'border-accent bg-accent/5' : 'border-gray-200 hover:border-accent/40'
                            }`}>
                            <div className={`w-5 h-5 mt-0.5 rounded border-2 flex items-center justify-center flex-shrink-0 transition-colors ${
                              isSelected ? 'bg-accent border-accent' : 'border-gray-300'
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
                                <span className={`font-semibold ${isSelected ? 'text-accent' : ''}`}>{opt.label}</span>
                                <span className={`text-sm font-bold flex-shrink-0 ${isSelected ? 'text-accent' : 'text-muted-foreground'}`}>
                                  {new Intl.NumberFormat('fr-FR').format(BOOST_PRICES[opt.key][boostDays])} FCFA
                                </span>
                              </div>
                              <p className="text-sm text-muted-foreground mt-0.5">{opt.description}</p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </SectionCard>

                  <SectionCard title="② Durée du boost">
                    <div className="grid grid-cols-3 gap-3">
                      {BOOST_DURATIONS.map(d => {
                        const price = Array.from(boostTypes).reduce((s, t) => s + (BOOST_PRICES[t]?.[d] ?? 0), 0);
                        return (
                          <button key={d} type="button" onClick={() => setBoostDays(d)}
                            className={`flex flex-col items-center py-4 rounded-xl border-2 transition-all ${
                              boostDays === d ? 'border-accent bg-accent/5 text-accent' : 'border-gray-200 text-muted-foreground hover:border-accent/40'
                            }`}>
                            <span className="text-2xl font-bold leading-tight">{d}</span>
                            <span className="text-sm">jours</span>
                            <span className={`text-xs mt-1 font-semibold ${boostDays === d ? 'text-accent/80' : 'text-muted-foreground'}`}>
                              {new Intl.NumberFormat('fr-FR').format(price)} FCFA
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </SectionCard>
                </>
              )}

              {/* Total summary — always shown; boost lines added when enabled */}
              <div className="rounded-2xl bg-white border border-gray-200 overflow-hidden">
                <div className="px-5 py-3 space-y-2">
                  {fee !== undefined && (
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-muted-foreground">Frais de publication ({formData.durationDays} jours)</span>
                      <span className={`font-semibold ${fee === 0 ? 'text-emerald-600' : 'text-foreground'}`}>
                        {fee === 0 ? 'Gratuit' : `${new Intl.NumberFormat('fr-FR').format(fee)} FCFA`}
                      </span>
                    </div>
                  )}
                  {boostEnabled && Array.from(boostTypes).map(t => {
                    const opt = BOOST_OPTIONS.find(o => o.key === t)!;
                    const price = BOOST_PRICES[t]?.[boostDays as 7|15|30] ?? 0;
                    return (
                      <div key={t} className="flex items-center justify-between text-sm">
                        <span className="text-muted-foreground">Boost — {opt.label} · {boostDays} jours</span>
                        <span className="font-semibold text-foreground">{new Intl.NumberFormat('fr-FR').format(price)} FCFA</span>
                      </div>
                    );
                  })}
                </div>
                <div className="border-t border-gray-200 px-5 py-3 flex items-center justify-between bg-gray-50">
                  <p className="font-semibold text-foreground">Total à payer</p>
                  <span className="text-lg font-bold text-foreground">
                    {new Intl.NumberFormat('fr-FR').format((fee ?? 0) + (boostEnabled ? boostTotal : 0))} FCFA
                  </span>
                </div>
              </div>

              {/* Payment operator — always last before publish */}
              <SectionCard title="Opérateur mobile money">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {availablePM.map(m => (
                    <button key={m.key} type="button" onClick={() => setBoostProvider(m.key)}
                      className={`px-3 py-2.5 rounded-lg border-2 text-sm font-medium transition-all ${
                        boostProvider === m.key ? 'border-accent bg-accent/5 text-accent' : 'border-border text-muted-foreground hover:border-accent/40'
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
              </SectionCard>

              <SectionCard title="Numéro mobile money">
                <Input
                  placeholder="+225 07 00 00 00 00"
                  value={boostPhone}
                  onChange={e => setBoostPhone(e.target.value)}
                  type="tel"
                  className="h-11"
                />
                <p className="text-sm text-muted-foreground mt-2">Le numéro associé à votre compte mobile money.</p>
              </SectionCard>

              {/* spacer so content clears the sticky nav */}
              <div className="h-4" />
            </>
          );
        })()}

        {/* ══ STEP 4 — VÉRIFICATION ════════════════════════════════════ */}
        {step === 4 && (
          <VerificationStep onStatusChange={(canProceed) => setIdentityVerified(canProceed)} />
        )}

      </div>

      {/* VIN scanner dialog */}
      <VinScanner open={vinScanOpen} onOpenChange={setVinScanOpen} onDecoded={handleVinDecoded} />

      {/* Sticky nav bar */}
      <div className="sticky bottom-0 bg-white border-t border-gray-200 z-10">
        <div className="max-w-6xl mx-auto px-6 py-4 flex gap-3">
          {step > 1 && (
            <Button type="button" variant="outline" onClick={handleBack} className="h-11 px-5 gap-1.5 border-gray-200" disabled={submitting || boostPending}>
              <ChevronLeft className="w-4 h-4" /> Retour
            </Button>
          )}
          {step < 5 && (
            <Button type="button" onClick={handleNext} className="flex-1 h-11 text-base bg-accent text-accent-foreground hover:bg-accent/90 border-transparent gap-1.5">
              Continuer <ChevronRight className="w-4 h-4" />
            </Button>
          )}
          {step === 5 && (
            <Button type="button" onClick={handleSubmit}
              className={`flex-1 h-11 text-base gap-2 ${boostEnabled ? 'bg-amber-500 hover:bg-amber-600 text-white' : 'bg-accent text-accent-foreground hover:bg-accent/90 border-transparent'}`}
              disabled={submitting || boostPending || allUploading}>
              {(submitting || boostPending)
                ? <><Loader2 className="w-4 h-4 animate-spin" /> {boostEnabled ? 'Redirection vers le paiement…' : 'Publication en cours…'}</>
                : allUploading
                  ? <><Loader2 className="w-4 h-4 animate-spin" /> Upload en cours…</>
                  : boostEnabled
                    ? <><Zap className="w-4 h-4" /> Publier et booster — {new Intl.NumberFormat('fr-FR').format((feeMap[formData.durationDays] ?? 0) + Array.from(boostTypes).reduce((s, t) => s + (BOOST_PRICES[t]?.[boostDays as 7|15|30] ?? 0), 0))} FCFA</>
                    : "Publier l'annonce"}
            </Button>
          )}
        </div>
      </div>

    </div>
  );
}
