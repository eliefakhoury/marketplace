/**
 * AuctionSellPage — third selling path on AutoMoto.
 * Sellers fill in vehicle details, upload photos, set auction parameters,
 * then a listing + auction record are created in two API calls.
 *
 * Route: /sell/enchere  (protected)
 */
import React, { useState, useRef, useCallback } from 'react';
import { useLocation } from 'wouter';
import { useCreateListing } from '@workspace/api-client-react';
import { customFetch } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import { MAKES, modelsForMake } from '@/data/vehicleData';
import {
  Loader2, ImagePlus, X, ChevronLeft, ChevronRight,
  Gavel, Car, Camera, Check, AlertCircle,
} from 'lucide-react';

// ── Upload helpers (same pattern as SellPage) ─────────────────────────────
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
    method: 'PUT', body: file,
    headers: { 'Content-Type': file.type || 'application/octet-stream' },
  });
  if (!res.ok) throw new Error("Échec de l'upload");
}

// ── Types ────────────────────────────────────────────────────────────────
interface PhotoItem {
  id: string;
  file: File;
  previewUrl: string;
  objectPath: string | null;
  status: 'pending' | 'uploading' | 'done' | 'error';
}

const AUCTION_DURATIONS = [
  { value: '1', label: '1 jour' },
  { value: '3', label: '3 jours' },
  { value: '5', label: '5 jours' },
  { value: '7', label: '7 jours' },
];

const STEPS = [
  { n: 1, label: 'Véhicule', icon: Car },
  { n: 2, label: 'Photos',   icon: Camera },
  { n: 3, label: 'Enchère',  icon: Gavel },
];

function StepIndicator({ current }: { current: number }) {
  return (
    <div className="flex items-center gap-0 mb-8">
      {STEPS.map((s, i) => {
        const Icon = s.icon;
        const done    = current > s.n;
        const active  = current === s.n;
        return (
          <React.Fragment key={s.n}>
            <div className="flex flex-col items-center gap-1">
              <div className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors ${
                done ? 'bg-green-500 text-white' : active ? 'bg-amber-500 text-white' : 'bg-gray-100 text-muted-foreground'
              }`}>
                {done ? <Check className="w-4 h-4" /> : <Icon className="w-4 h-4" />}
              </div>
              <span className={`text-[10px] font-medium ${active ? 'text-amber-600' : done ? 'text-green-600' : 'text-muted-foreground'}`}>
                {s.label}
              </span>
            </div>
            {i < STEPS.length - 1 && (
              <div className={`flex-1 h-[2px] mx-2 mb-4 ${done ? 'bg-green-400' : 'bg-gray-200'}`} />
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}

export default function AuctionSellPage() {
  const [, navigate] = useLocation();
  const { user, token } = useAuth();
  const { toast } = useToast();
  const createListing = useCreateListing();

  // ── Step ──────────────────────────────────────────────────────────────
  const [step, setStep] = useState(1);

  // ── Step 1: Vehicle ───────────────────────────────────────────────────
  const [make, setMake]         = useState('');
  const [model, setModel]       = useState('');
  const [year, setYear]         = useState('');
  const [vehicleType, setVehicleType] = useState<'car'|'van'|'motorbike'|'ev'>('car');
  const [condition, setCondition]     = useState<'new'|'used'>('used');
  const [fuelType, setFuelType]       = useState('');
  const [mileage, setMileage]         = useState('');
  const [color, setColor]             = useState('');
  const [location, setLocation]       = useState('');
  const [description, setDescription] = useState('');
  const [step1Error, setStep1Error]   = useState('');

  // ── Step 2: Photos ────────────────────────────────────────────────────
  const [photos, setPhotos]     = useState<PhotoItem[]>([]);
  const fileRef                 = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  // ── Step 3: Auction ───────────────────────────────────────────────────
  const [startPrice, setStartPrice]       = useState('');
  const [hasReserve, setHasReserve]       = useState(false);
  const [reservePrice, setReservePrice]   = useState('');
  const [durationDays, setDurationDays]   = useState('3');
  const [step3Error, setStep3Error]       = useState('');

  // ── Submission ────────────────────────────────────────────────────────
  const [submitting, setSubmitting] = useState(false);

  // ─────────────────────────────────────────────────────────────────────
  // Step 1 validation
  const validateStep1 = () => {
    if (!make) return 'Veuillez sélectionner une marque';
    if (!model) return 'Veuillez saisir un modèle';
    if (!year || isNaN(Number(year)) || Number(year) < 1900 || Number(year) > new Date().getFullYear() + 1)
      return 'Année invalide';
    if (!location.trim()) return 'Veuillez indiquer une localisation';
    return '';
  };

  const nextStep1 = () => {
    const err = validateStep1();
    if (err) { setStep1Error(err); return; }
    setStep1Error('');
    setStep(2);
  };

  // ─────────────────────────────────────────────────────────────────────
  // Step 2: Photo upload
  const handleFileChange = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (!files.length) return;
    e.target.value = '';

    if (photos.length + files.length > 14) {
      toast({ title: 'Maximum 14 photos', variant: 'destructive' });
      return;
    }

    const newItems: PhotoItem[] = files.map((f) => ({
      id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      file: f,
      previewUrl: URL.createObjectURL(f),
      objectPath: null,
      status: 'pending' as const,
    }));

    setPhotos((prev) => [...prev, ...newItems]);
    setUploading(true);

    for (const item of newItems) {
      setPhotos((prev) => prev.map((p) => p.id === item.id ? { ...p, status: 'uploading' } : p));
      try {
        if (!token) throw new Error('Non authentifié');
        const { uploadURL, objectPath } = await requestPresignedUrl(item.file, token);
        await uploadToGcs(item.file, uploadURL);
        setPhotos((prev) => prev.map((p) =>
          p.id === item.id ? { ...p, status: 'done', objectPath: `/api/storage/objects${objectPath}` } : p
        ));
      } catch {
        setPhotos((prev) => prev.map((p) => p.id === item.id ? { ...p, status: 'error' } : p));
      }
    }

    setUploading(false);
  }, [photos.length, token, toast]);

  const removePhoto = (id: string) =>
    setPhotos((prev) => prev.filter((p) => p.id !== id));

  const nextStep2 = () => {
    const ready = photos.filter((p) => p.status === 'done');
    if (ready.length < 1) {
      toast({ title: 'Ajoutez au moins 1 photo', variant: 'destructive' }); return;
    }
    if (uploading) {
      toast({ title: 'Attendez la fin des uploads', variant: 'destructive' }); return;
    }
    setStep(3);
  };

  // ─────────────────────────────────────────────────────────────────────
  // Step 3 validation
  const validateStep3 = () => {
    const sp = Number(startPrice);
    if (!startPrice || isNaN(sp) || sp < 1000)
      return 'Le prix de départ doit être ≥ 1 000 FCFA';
    if (hasReserve) {
      const rp = Number(reservePrice);
      if (!reservePrice || isNaN(rp) || rp < sp)
        return 'Le prix de réserve doit être supérieur au prix de départ';
    }
    return '';
  };

  // ─────────────────────────────────────────────────────────────────────
  // Final submit
  const handleSubmit = async () => {
    const err = validateStep3();
    if (err) { setStep3Error(err); return; }
    setStep3Error('');
    setSubmitting(true);

    try {
      const imageUrls = photos.filter((p) => p.status === 'done' && p.objectPath).map((p) => p.objectPath!);
      const sp = Number(startPrice);
      const dur = Number(durationDays);
      const title = `${year} ${make} ${model}`.trim();

      // Map auction duration to a valid listing durationDays
      const listingDurationDays = dur <= 7 ? 7 : dur <= 15 ? 15 : 30;

      // Create listing
      const listing = await createListing.mutateAsync({
        title,
        make,
        model,
        year: Number(year),
        price: sp,
        vehicleType,
        condition,
        location,
        durationDays: listingDurationDays,
        fuelType: fuelType || undefined,
        mileage: mileage ? Number(mileage) : undefined,
        color: color || undefined,
        description: description || undefined,
        images: imageUrls,
      } as any);

      if (!listing?.id) throw new Error("Annonce non créée");

      // Create auction
      const auction = await customFetch<{ id: number }>('/api/auctions', {
        method: 'POST',
        body: JSON.stringify({
          listingId: listing.id,
          startPrice: sp,
          reservePrice: hasReserve && reservePrice ? Number(reservePrice) : undefined,
          durationDays: dur,
        }),
      });

      toast({ title: '🎉 Enchère créée !', description: 'Elle sera visible dès validation de votre annonce.' });
      navigate(`/encheres/${auction.id}`);
    } catch (e: any) {
      const msg = e?.data?.error ?? e?.message ?? 'Erreur inattendue';
      if (e?.status === 402) {
        toast({
          title: 'Frais de publication requis',
          description: msg,
          variant: 'destructive',
        });
      } else {
        toast({ title: 'Erreur', description: msg, variant: 'destructive' });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const models = make ? modelsForMake(make) : [];

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <div className="border-b bg-white sticky top-0 z-10">
        <div className="max-w-2xl mx-auto px-4 h-14 flex items-center gap-3">
          {step > 1 && (
            <button onClick={() => setStep((s) => s - 1)} className="p-1.5 rounded-lg hover:bg-gray-100 transition-colors">
              <ChevronLeft className="w-5 h-5" />
            </button>
          )}
          <div className="w-9 h-9 rounded-lg bg-amber-50 flex items-center justify-center">
            <Gavel className="w-5 h-5 text-amber-600" />
          </div>
          <h1 className="font-bold text-base">Vendre par enchère</h1>
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-4 py-8">
        <StepIndicator current={step} />

        {/* ── Step 1: Vehicle ─────────────────────────────────────── */}
        {step === 1 && (
          <div className="space-y-5">
            <div>
              <h2 className="text-xl font-bold mb-1">Votre véhicule</h2>
              <p className="text-sm text-muted-foreground">Renseignez les caractéristiques du véhicule mis aux enchères.</p>
            </div>

            {step1Error && (
              <div className="flex items-center gap-2 text-destructive text-sm bg-destructive/10 rounded-lg px-3 py-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                {step1Error}
              </div>
            )}

            {/* Make */}
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Marque *</label>
              <Select value={make} onValueChange={(v) => { setMake(v); setModel(''); }}>
                <SelectTrigger><SelectValue placeholder="Sélectionner une marque" /></SelectTrigger>
                <SelectContent>
                  {MAKES.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>

            {/* Model */}
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Modèle *</label>
              {models.length > 0 ? (
                <Select value={model} onValueChange={setModel}>
                  <SelectTrigger><SelectValue placeholder="Sélectionner un modèle" /></SelectTrigger>
                  <SelectContent>
                    {models.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}
                  </SelectContent>
                </Select>
              ) : (
                <Input
                  value={model} onChange={(e) => setModel(e.target.value)}
                  placeholder="Ex : Corolla, Clio, i20…"
                />
              )}
            </div>

            <div className="grid grid-cols-2 gap-4">
              {/* Year */}
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Année *</label>
                <Input
                  type="number" value={year} onChange={(e) => setYear(e.target.value)}
                  placeholder="Ex : 2019" min={1960} max={new Date().getFullYear() + 1}
                />
              </div>

              {/* Vehicle type */}
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Type</label>
                <Select value={vehicleType} onValueChange={(v) => setVehicleType(v as any)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="car">Voiture</SelectItem>
                    <SelectItem value="van">Utilitaire</SelectItem>
                    <SelectItem value="motorbike">Moto</SelectItem>
                    <SelectItem value="ev">Électrique</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              {/* Condition */}
              <div className="space-y-1.5">
                <label className="text-sm font-medium">État</label>
                <Select value={condition} onValueChange={(v) => setCondition(v as any)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="used">Occasion</SelectItem>
                    <SelectItem value="new">Neuf</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Fuel type */}
              {vehicleType !== 'ev' && (
                <div className="space-y-1.5">
                  <label className="text-sm font-medium">Carburant</label>
                  <Select value={fuelType} onValueChange={setFuelType}>
                    <SelectTrigger><SelectValue placeholder="Sélectionner" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="essence">Essence</SelectItem>
                      <SelectItem value="diesel">Diesel</SelectItem>
                      <SelectItem value="hybride">Hybride</SelectItem>
                      <SelectItem value="gpl">GPL</SelectItem>
                      <SelectItem value="autre">Autre</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-4">
              {/* Mileage */}
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Kilométrage (km)</label>
                <Input
                  type="number" value={mileage} onChange={(e) => setMileage(e.target.value)}
                  placeholder="Ex : 45000" min={0}
                />
              </div>

              {/* Color */}
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Couleur</label>
                <Input
                  value={color} onChange={(e) => setColor(e.target.value)}
                  placeholder="Ex : Blanc, Gris…"
                />
              </div>
            </div>

            {/* Location */}
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Localisation *</label>
              <Input
                value={location} onChange={(e) => setLocation(e.target.value)}
                placeholder="Ex : Abidjan, Cocody"
              />
            </div>

            {/* Description */}
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Description</label>
              <Textarea
                value={description} onChange={(e) => setDescription(e.target.value)}
                placeholder="État général, historique d'entretien, options…"
                rows={4}
              />
            </div>

            <Button
              onClick={nextStep1}
              className="w-full h-12 bg-amber-500 hover:bg-amber-600 text-white rounded-xl font-semibold"
            >
              Continuer <ChevronRight className="w-4 h-4 ml-1" />
            </Button>
          </div>
        )}

        {/* ── Step 2: Photos ──────────────────────────────────────── */}
        {step === 2 && (
          <div className="space-y-5">
            <div>
              <h2 className="text-xl font-bold mb-1">Photos du véhicule</h2>
              <p className="text-sm text-muted-foreground">
                Minimum 1 photo · Maximum 14 photos. Des photos de qualité augmentent les enchères.
              </p>
            </div>

            {/* Photo grid */}
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
              {photos.map((p) => (
                <div key={p.id} className="relative aspect-square rounded-xl overflow-hidden bg-gray-100 border border-border">
                  <img src={p.previewUrl} alt="" className="w-full h-full object-cover" />
                  {p.status === 'uploading' && (
                    <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
                      <Loader2 className="w-5 h-5 text-white animate-spin" />
                    </div>
                  )}
                  {p.status === 'error' && (
                    <div className="absolute inset-0 bg-red-500/70 flex items-center justify-center">
                      <AlertCircle className="w-5 h-5 text-white" />
                    </div>
                  )}
                  <button
                    onClick={() => removePhoto(p.id)}
                    className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/60 flex items-center justify-center hover:bg-black/80 transition-colors"
                  >
                    <X className="w-3 h-3 text-white" />
                  </button>
                </div>
              ))}

              {photos.length < 14 && (
                <button
                  onClick={() => fileRef.current?.click()}
                  className="aspect-square rounded-xl border-2 border-dashed border-gray-200 hover:border-amber-400 hover:bg-amber-50 flex flex-col items-center justify-center gap-1 transition-colors"
                >
                  <ImagePlus className="w-6 h-6 text-muted-foreground" />
                  <span className="text-xs text-muted-foreground">Ajouter</span>
                </button>
              )}
            </div>

            <input
              ref={fileRef} type="file" accept="image/*" multiple className="hidden"
              onChange={handleFileChange}
            />

            <Button
              onClick={nextStep2}
              disabled={uploading}
              className="w-full h-12 bg-amber-500 hover:bg-amber-600 text-white rounded-xl font-semibold"
            >
              {uploading ? <><Loader2 className="w-4 h-4 animate-spin mr-2" />Upload en cours…</> : <>Continuer <ChevronRight className="w-4 h-4 ml-1" /></>}
            </Button>
          </div>
        )}

        {/* ── Step 3: Auction settings ─────────────────────────────── */}
        {step === 3 && (
          <div className="space-y-5">
            <div>
              <h2 className="text-xl font-bold mb-1">Paramètres de l'enchère</h2>
              <p className="text-sm text-muted-foreground">
                Fixez le prix de départ et la durée. Les acheteurs enchériront jusqu'à la fin du compte à rebours.
              </p>
            </div>

            {step3Error && (
              <div className="flex items-center gap-2 text-destructive text-sm bg-destructive/10 rounded-lg px-3 py-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                {step3Error}
              </div>
            )}

            {/* Start price */}
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Prix de départ (FCFA) *</label>
              <div className="relative">
                <Input
                  type="number" value={startPrice} onChange={(e) => setStartPrice(e.target.value)}
                  placeholder="Ex : 500000"
                  className="pr-16"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">FCFA</span>
              </div>
              <p className="text-xs text-muted-foreground">
                La première offre doit être au moins égale à ce montant.
              </p>
            </div>

            {/* Reserve price */}
            <div className="space-y-3 rounded-xl border border-border p-4 bg-gray-50">
              <div className="flex items-center gap-3">
                <input
                  type="checkbox" id="hasReserve" checked={hasReserve}
                  onChange={(e) => setHasReserve(e.target.checked)}
                  className="w-4 h-4 accent-amber-500"
                />
                <label htmlFor="hasReserve" className="text-sm font-medium cursor-pointer">
                  Définir un prix de réserve (optionnel)
                </label>
              </div>
              {hasReserve && (
                <div className="space-y-1.5 pt-1">
                  <p className="text-xs text-muted-foreground">
                    Montant minimum secret en dessous duquel vous ne vendrez pas. Non visible par les enchérisseurs.
                  </p>
                  <div className="relative">
                    <Input
                      type="number" value={reservePrice} onChange={(e) => setReservePrice(e.target.value)}
                      placeholder={startPrice ? `Min ${Number(startPrice).toLocaleString('fr-CI')} FCFA` : 'Ex : 800000'}
                      className="pr-16"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">FCFA</span>
                  </div>
                </div>
              )}
            </div>

            {/* Duration */}
            <div className="space-y-2">
              <label className="text-sm font-medium">Durée de l'enchère *</label>
              <div className="grid grid-cols-4 gap-2">
                {AUCTION_DURATIONS.map((d) => (
                  <button
                    key={d.value}
                    onClick={() => setDurationDays(d.value)}
                    className={`py-2.5 px-3 rounded-xl text-sm font-medium border transition-colors ${
                      durationDays === d.value
                        ? 'bg-amber-500 text-white border-amber-500'
                        : 'border-border hover:border-amber-300 hover:bg-amber-50'
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Summary */}
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-2">
              <p className="text-sm font-semibold text-amber-800">Résumé de votre enchère</p>
              <div className="text-sm space-y-1 text-amber-700">
                <div className="flex justify-between">
                  <span>Véhicule</span>
                  <span className="font-medium">{year} {make} {model}</span>
                </div>
                <div className="flex justify-between">
                  <span>Prix de départ</span>
                  <span className="font-medium">{startPrice ? `${Number(startPrice).toLocaleString('fr-CI')} FCFA` : '—'}</span>
                </div>
                {hasReserve && reservePrice && (
                  <div className="flex justify-between">
                    <span>Réserve (confidentiel)</span>
                    <span className="font-medium">{Number(reservePrice).toLocaleString('fr-CI')} FCFA</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span>Durée</span>
                  <span className="font-medium">{AUCTION_DURATIONS.find((d) => d.value === durationDays)?.label}</span>
                </div>
              </div>
            </div>

            <Button
              onClick={handleSubmit}
              disabled={submitting}
              className="w-full h-12 bg-amber-500 hover:bg-amber-600 text-white rounded-xl font-semibold"
            >
              {submitting
                ? <><Loader2 className="w-4 h-4 animate-spin mr-2" />Création en cours…</>
                : <>🔨 Lancer l'enchère</>
              }
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
