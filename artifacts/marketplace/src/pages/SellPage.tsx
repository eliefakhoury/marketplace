import React, { useState, useRef, useCallback, useEffect } from 'react';
import { useLocation } from 'wouter';
import { useCreateListing, useGetSiteSetting } from '@workspace/api-client-react';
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
import { Loader2, ImagePlus, X, VideoIcon, Upload, CheckCircle2, AlertCircle, Star, ChevronRight, ChevronLeft, Car, Camera, Tag } from 'lucide-react';

const MAX_IMAGES = 10;
const MAX_VIDEO_MB = 100;
const TOTAL_STEPS = 3;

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
  { n: 1, label: 'Véhicule', icon: Car },
  { n: 2, label: 'Photos & Options', icon: Camera },
  { n: 3, label: 'Publication', icon: Tag },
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
  const { isAuthenticated } = useAuth();
  const createListing = useCreateListing();
  useGetSiteSetting('sell-dialog-hero');

  const [step, setStep] = useState(1);

  const [formData, setFormData] = useState({
    make: '', model: '',
    year: new Date().getFullYear().toString(),
    price: '', minPrice: '', mileage: '', location: '',
    vehicleType: 'car', condition: 'used', fuelType: 'essence', engineSize: '', description: '',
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
    setFormData({ make: '', model: '', year: new Date().getFullYear().toString(), price: '', minPrice: '', mileage: '', location: '', vehicleType: 'car', condition: 'used', fuelType: 'essence', engineSize: '', description: '', durationDays: 30 });
    setFeatures([]);
    setPaymentMethods([]);
    setImages([]); setVideo(null); setMainImageId(null);
    setStep(1);
  };

  const handleClose = () => { reset(); setLocation('/sell'); };

  const allUploading = [...images, ...(video ? [video] : [])].some(m => m.status === 'uploading' || m.status === 'pending');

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

  const handleNext = () => {
    if (step === 1 && !validateStep1()) return;
    setStep(s => Math.min(s + 1, TOTAL_STEPS));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const handleBack = () => { setStep(s => Math.max(s - 1, 1)); window.scrollTo({ top: 0, behavior: 'smooth' }); };

  const handleSubmit = async () => {
    if (!isAuthenticated) { setLocation('/login'); return; }
    if (!validateStep3()) return;
    if (allUploading) { toast({ title: 'Upload en cours', description: 'Veuillez attendre la fin des uploads', variant: 'destructive' }); return; }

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
            description: formData.description,
            durationDays: formData.durationDays as any,
            features,
            paymentMethods,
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

      toast({
        title: '🎉 Annonce soumise !',
        description: "Notre équipe la vérifie et vous notifiera dès qu'elle sera publiée.",
        duration: 6000,
      });
      handleClose();
      setLocation(`/listings/${listing.id}`);
    } catch {
      toast({ title: 'Erreur', description: "Impossible de créer l'annonce", variant: 'destructive' });
    } finally {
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
        <div className="max-w-5xl mx-auto px-6 py-5 flex items-center justify-between">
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
        <div className="max-w-5xl mx-auto px-6 py-5">
          <StepIndicator current={step} />
        </div>
      </div>

      {/* Content */}
      <div className="max-w-5xl mx-auto px-6 py-8 space-y-5">

        {/* ══ STEP 1 — VÉHICULE ════════════════════════════════════════ */}
        {step === 1 && (
          <>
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
                <div className={`${formData.vehicleType !== 'ev' ? '' : 'col-span-2'} space-y-1.5`}>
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
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Modèle" required>
                  {formData.make && modelsForMake(formData.make).length > 0 ? (
                    <Select value={formData.model} onValueChange={v => setFormData(f => ({ ...f, model: v, engineSize: '' }))}>
                      <SelectTrigger><SelectValue placeholder="Sélectionner" /></SelectTrigger>
                      <SelectContent className="max-h-60">
                        {modelsForMake(formData.make).map(model => <SelectItem key={model} value={model}>{model}</SelectItem>)}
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
            <SectionCard title="Photos" subtitle={`Ajoutez jusqu'à ${MAX_IMAGES} photos. La première sera la photo principale.`}>
              <div className="grid grid-cols-4 sm:grid-cols-5 gap-2">
                {images.map(img => {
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
                })}
                {images.length < MAX_IMAGES && (
                  <button type="button" onClick={() => imageInputRef.current?.click()}
                    className="aspect-square rounded-xl border-2 border-dashed border-gray-200 hover:border-accent/50 flex flex-col items-center justify-center gap-1 text-muted-foreground hover:text-accent transition-colors bg-gray-50">
                    <ImagePlus className="w-5 h-5" />
                    <span className="text-xs font-medium">{images.length}/{MAX_IMAGES}</span>
                  </button>
                )}
              </div>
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

            <SectionCard title="Modes de paiement acceptés">
              <div className="flex flex-wrap gap-2">
                {PAYMENT_METHODS.map(method => {
                  const selected = paymentMethods.includes(method.key);
                  const soon = !method.available;
                  return (
                    <button key={method.key} type="button" disabled={soon} onClick={() => !soon && togglePayment(method.key)}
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
                      {method.label}
                      {soon && <span className="text-[9px] opacity-60">· bientôt</span>}
                    </button>
                  );
                })}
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

      </div>

      {/* Sticky nav bar */}
      <div className="sticky bottom-0 bg-white border-t border-gray-200 z-10">
        <div className="max-w-5xl mx-auto px-6 py-4 flex gap-3">
          {step > 1 && (
            <Button type="button" variant="outline" onClick={handleBack} className="h-11 px-5 gap-1.5 border-gray-200">
              <ChevronLeft className="w-4 h-4" /> Retour
            </Button>
          )}
          {step < TOTAL_STEPS ? (
            <Button type="button" onClick={handleNext} className="flex-1 h-11 text-base bg-accent text-accent-foreground hover:bg-accent/90 gap-1.5">
              Continuer <ChevronRight className="w-4 h-4" />
            </Button>
          ) : (
            <Button type="button" onClick={handleSubmit} className="flex-1 h-11 text-base bg-accent text-accent-foreground hover:bg-accent/90" disabled={submitting || allUploading}>
              {submitting ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Publication en cours…</>
                : allUploading ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Upload en cours…</>
                : "Publier l'annonce"}
            </Button>
          )}
        </div>
      </div>

    </div>
  );
}
