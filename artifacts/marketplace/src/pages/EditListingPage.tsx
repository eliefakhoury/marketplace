import React, { useState, useRef, useCallback, useEffect } from 'react';
import { useLocation, useParams } from 'wouter';
import { useGetListing, useUpdateListing, useSetListingOffer, useRenewListing, useGetListingFees, useGetSiteSetting, RenewListingBodyDurationDays } from '@workspace/api-client-react';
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
import {
  Loader2, ImagePlus, X, AlertCircle, GripVertical,
  ChevronLeft, ChevronRight, Pencil, Clock,
  Tag, RefreshCw,
} from 'lucide-react';

const DURATION_OPTIONS = [7, 15, 30, 60, 90];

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

// ── Field ────────────────────────────────────────────────────────────────────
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
  const [renewDays, setRenewDays] = useState(30);
  const [renewPriceRaw, setRenewPriceRaw] = useState('');
  const { data: fees = [] } = useGetListingFees();
  const { mutate: renewListing, isPending: renewPending } = useRenewListing();
  const { data: discountSetting } = useGetSiteSetting('renewal_discount_percent', { query: { retry: false } as any });
  const renewalDiscountPct = Math.max(0, Math.min(100, Number((discountSetting as any)?.value ?? 0)));
  const token = localStorage.getItem('automoto_token') ?? '';

  // ── Form state ──────────────────────────────────────────────────────────
  const [form, setForm] = useState({
    make: '', model: '', year: String(new Date().getFullYear()),
    price: '', minPrice: '', mileage: '', location: '',
    vehicleType: 'car', condition: 'used', fuelType: 'essence',
    engineSize: '', description: '',
  });
  const [features, setFeatures] = useState<string[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<string[]>([]);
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
      minPrice:    listing.minPrice ? String(listing.minPrice) : '',
      mileage:     listing.mileage ? String(listing.mileage) : '',
      location:    listing.location ?? '',
      vehicleType: listing.vehicleType ?? 'car',
      condition:   listing.condition ?? 'used',
      fuelType:    listing.fuelType ?? 'essence',
      engineSize:  listing.engineSize ?? '',
      description: listing.description ?? '',
    });
    setFeatures(listing.features ?? []);
    setPaymentMethods(listing.paymentMethods ?? []);
    setPhotos((listing.images ?? []).map((url: string) => ({ kind: 'existing' as const, url })));
    setSeeded(true);
  }, [listing, seeded]);

  // ── Photo management ────────────────────────────────────────────────────
  const imageInputRef = useRef<HTMLInputElement>(null);
  const dragIndexRef  = useRef<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);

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

    updateListing(
      {
        listingId,
        data: {
          title:       `${form.make} ${form.model} ${form.year}`.trim(),
          make:        form.make,
          model:       form.model,
          year:        parseInt(form.year),
          price:       parseInt(form.price),
          minPrice:    form.minPrice ? parseInt(form.minPrice) : undefined,
          mileage:     form.mileage ? parseInt(form.mileage) : undefined,
          location:    form.location,
          vehicleType: form.vehicleType as any,
          condition:   form.condition as any,
          fuelType:    form.vehicleType !== 'ev' ? form.fuelType as any : null,
          engineSize:  form.vehicleType !== 'ev' ? (form.engineSize || undefined) : null,
          description: form.description,
          features,
          paymentMethods,
          images: finalImages,
        },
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
      setLocation('/account');
    } else if (!seeded) {
      setLocation('/account');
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
      <div className="bg-white border-b border-gray-200 sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex items-center gap-3">
          <button onClick={() => setLocation('/account')} className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors">
            <ChevronLeft className="w-4 h-4" />Retour
          </button>
          <span className="text-muted-foreground/40">|</span>
          <span className="text-sm font-medium">Modifier l'annonce</span>
        </div>
      </div>

      {/* Dark top bar */}
      <div className="bg-[#040e24] text-white">
        <div className="max-w-6xl mx-auto px-6 py-5 flex items-center justify-between">
          <div>
            <h1 className="text-lg font-bold flex items-center gap-2">
              <Pencil className="w-4 h-4" /> Modifier l'annonce
            </h1>
            <p className="text-white/60 text-xs mt-0.5">
              Toute modification est re-validée par notre équipe avant republication.
            </p>
          </div>
          <button type="button" onClick={handleCancel} className="text-white/50 hover:text-white transition-colors text-sm">
            Annuler
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="max-w-6xl mx-auto px-6 py-8 space-y-5">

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

          const feeEntry = fees.find((f: any) => f.durationDays === renewDays);
          const feeXof: number = feeEntry?.priceXof ?? 0;
          const base = (listing.expiresAt && new Date(listing.expiresAt) > new Date()) ? new Date(listing.expiresAt) : new Date();
          const newExpiry = new Date(base); newExpiry.setDate(newExpiry.getDate() + renewDays);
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
                            className={`flex flex-col items-center py-3 px-1 rounded-xl border-2 transition-all ${sel ? 'border-green-600 bg-green-50 text-green-700' : 'border-gray-200 text-muted-foreground hover:border-green-400/60'}`}>
                            <span className="text-lg font-bold leading-tight">−{pct}%</span>
                            <span className={`text-[10px] mt-1 font-semibold ${sel ? 'text-green-600' : 'text-muted-foreground'}`}>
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
                        className={`flex flex-col items-center py-3 px-1 rounded-xl border-2 transition-all ${selected ? 'border-accent bg-accent/5 text-accent' : 'border-gray-200 text-muted-foreground hover:border-accent/40'}`}>
                        <span className="text-lg font-bold leading-tight">{d}</span>
                        <span className="text-xs">jours</span>
                        {f && discounted !== null ? (
                          <span className="flex flex-col items-center mt-1 gap-0">
                            <span className={`text-[9px] line-through ${selected ? 'text-accent/50' : 'text-muted-foreground/60'}`}>{new Intl.NumberFormat('fr-FR').format(f.priceXof)}</span>
                            <span className={`text-[10px] font-semibold ${selected ? 'text-accent' : 'text-muted-foreground'}`}>{discounted === 0 ? 'Gratuit' : new Intl.NumberFormat('fr-FR').format(discounted)}</span>
                          </span>
                        ) : (
                          f && <span className={`text-[10px] mt-1 font-semibold ${selected ? 'text-accent' : 'text-muted-foreground'}`}>{f.priceXof === 0 ? 'Gratuit' : new Intl.NumberFormat('fr-FR').format(f.priceXof)}</span>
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
                <div className="rounded-xl bg-muted/60 border px-4 py-3 space-y-1.5 text-sm">
                  {daysLeft !== null && (
                    <div className="flex justify-between pb-1.5 mb-0.5 border-b">
                      <span className="text-muted-foreground">Temps restant</span>
                      <span className={`font-semibold ${daysLeft <= 3 ? 'text-destructive' : daysLeft <= 7 ? 'text-amber-600' : 'text-foreground'}`}>
                        {daysLeft > 0 ? `${daysLeft} jour${daysLeft > 1 ? 's' : ''}` : 'Expiré'}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between"><span className="text-muted-foreground">Nouvelle expiration</span><span className="font-semibold">{newExpiry.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}</span></div>
                  <div className="flex justify-between items-center border-t pt-1.5 mt-1.5"><span className="text-muted-foreground">Frais</span><span className={`font-bold text-base ${feeXof === 0 ? 'text-green-600' : ''}`}>{feeXof === 0 ? 'Gratuit' : fmt(feeXof)}</span></div>
                </div>
                <Button type="button" className="w-full bg-accent text-accent-foreground hover:bg-accent/90" disabled={renewPending}
                  onClick={() => renewListing({ listingId, data: { durationDays: renewDays as RenewListingBodyDurationDays, ...(isDealer && renewNumeric && renewNumeric < currentPrice ? { newPrice: renewNumeric } : {}) } },
                    { onSuccess: () => { toast({ title: 'Prolongation demandée ✓', description: 'Elle sera visible après validation.' }); setLocation('/account'); }, onError: (err: any) => toast({ title: 'Erreur', description: err?.message, variant: 'destructive' }) })}>
                  {renewPending ? <><RefreshCw className="w-4 h-4 mr-1.5 animate-spin" />…</> : feeXof === 0 ? 'Prolonger gratuitement' : `Prolonger — ${fmt(feeXof)}`}
                </Button>
              </div>
            </SectionCard>
          </>);
        })()}

        {/* ── Photos ─────────────────────────────────────────────────── */}
        <SectionCard
          title="Photos"
          subtitle={`La première photo sera la photo principale. Jusqu'à ${MAX_IMAGES} photos.`}
        >
          {photos.length > 1 && (
            <p className="text-xs text-muted-foreground flex items-center gap-1 mb-3">
              <GripVertical className="w-3 h-3 flex-shrink-0" />
              Glissez-déposez pour réorganiser
            </p>
          )}
          <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
            {photos.map((slot, idx) => {
              const previewUrl = slot.kind === 'existing' ? slot.url : slot.mf.previewUrl;
              const isUploading = slot.kind === 'new' && (slot.mf.status === 'uploading' || slot.mf.status === 'pending');
              const isError = slot.kind === 'new' && slot.mf.status === 'error';
              const progress = slot.kind === 'new' ? slot.mf.progress : 100;
              const isFirst = idx === 0;
              return (
                <div
                  key={slot.kind === 'existing' ? slot.url : slot.mf.id}
                  draggable
                  onDragStart={e => handleDragStart(e, idx)}
                  onDragOver={e => handleDragOver(e, idx)}
                  onDragLeave={handleDragLeave}
                  onDrop={e => handleDrop(e, idx)}
                  onDragEnd={handleDragEnd}
                  className={`relative aspect-square rounded-xl overflow-hidden bg-muted group border-2 cursor-grab active:cursor-grabbing transition-all
                    ${isFirst ? 'border-primary' : 'border-border'}
                    ${dragOverIdx === idx ? 'ring-2 ring-primary ring-offset-1 scale-105' : ''}
                  `}
                >
                  <img src={previewUrl} alt="" className="w-full h-full object-cover pointer-events-none" />
                  {isUploading && (
                    <div className="absolute inset-0 bg-black/50 flex flex-col items-center justify-center gap-1">
                      <Loader2 className="w-4 h-4 text-white animate-spin" />
                      <span className="text-white text-xs">{progress}%</span>
                    </div>
                  )}
                  {isError && (
                    <div className="absolute inset-0 bg-red-900/60 flex items-center justify-center">
                      <AlertCircle className="w-4 h-4 text-red-200" />
                    </div>
                  )}
                  {isFirst && photos.length > 1 && !isUploading && (
                    <span className="absolute bottom-0 left-0 right-0 text-center text-[9px] font-semibold bg-primary/80 text-white py-0.5">
                      Principale
                    </span>
                  )}
                  <button type="button" onClick={() => removePhoto(idx)}
                    className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-black/60 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity hover:bg-red-600 z-10">
                    <X className="w-3 h-3" />
                  </button>
                  {photos.length > 1 && !isUploading && (
                    <div className="absolute bottom-0 left-0 right-0 flex justify-between px-0.5 pb-0.5 opacity-0 group-hover:opacity-100 transition-opacity z-10"
                      style={{ bottom: isFirst && photos.length > 1 ? '1rem' : undefined }}>
                      <button type="button" onClick={() => movePhoto(idx, idx - 1)} disabled={idx === 0}
                        className="w-5 h-5 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-black/80 disabled:opacity-30">
                        <ChevronLeft className="w-3 h-3" />
                      </button>
                      <button type="button" onClick={() => movePhoto(idx, idx + 1)} disabled={idx === photos.length - 1}
                        className="w-5 h-5 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-black/80 disabled:opacity-30">
                        <ChevronRight className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
            {photos.length < MAX_IMAGES && (
              <button type="button" onClick={() => imageInputRef.current?.click()}
                className="aspect-square rounded-xl border-2 border-dashed border-gray-200 hover:border-primary/50 flex flex-col items-center justify-center gap-1 text-muted-foreground hover:text-primary transition-colors">
                <ImagePlus className="w-5 h-5" />
                <span className="text-xs">Ajouter</span>
              </button>
            )}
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
            <Field label="Année" required>
              <Input type="number" min="1900" max={new Date().getFullYear() + 1}
                value={form.year} onChange={e => setForm(f => ({ ...f, year: e.target.value }))} />
            </Field>
            <Field label="Kilométrage">
              <Input type="number" min="0" value={form.mileage}
                onChange={e => setForm(f => ({ ...f, mileage: e.target.value }))} placeholder="Ex: 45 000" />
            </Field>
          </div>
        </SectionCard>

        <SectionCard title="Description">
          <Textarea rows={4} value={form.description}
            onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
            placeholder="Équipements, historique, état général, raison de la vente…" />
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
          </div>
        </SectionCard>

        {/* ── Documents ───────────────────────────────────────────────── */}
        <SectionCard title="Documents du véhicule">
          <div className="space-y-3">
            <Checkbox checked={features.includes('carte_grise')} onChange={() => toggleFeature('carte_grise')} label="Carte grise présente et en règle" />
            <Checkbox checked={features.includes('vignette')} onChange={() => toggleFeature('vignette')} label="Vignette présente et en date" />
          </div>
        </SectionCard>

        {/* ── Options ─────────────────────────────────────────────────── */}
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


      </div>

      {/* Sticky nav */}
      <div className="sticky bottom-0 bg-white border-t border-gray-200 z-10">
        <div className="max-w-6xl mx-auto px-6 py-4 flex gap-3">
          <Button type="button" variant="outline" onClick={handleCancel} disabled={isPending} className="h-11 px-6 border-gray-200">
            Annuler
          </Button>
          <Button type="button" onClick={handleSubmit} disabled={isPending || anyUploading}
            className="flex-1 h-11 text-base bg-accent text-accent-foreground hover:bg-accent/90 gap-2">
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
