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
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/useAuth';
import { Loader2, ImagePlus, X, VideoIcon, Upload, CheckCircle2, AlertCircle, Star } from 'lucide-react';

const MAX_IMAGES = 10;
const MAX_VIDEO_MB = 100;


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


interface SellModalProps {
  open: boolean;
  onClose: () => void;
}

export default function SellModal({ open, onClose }: SellModalProps) {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const { isAuthenticated } = useAuth();
  const createListing = useCreateListing();
  const { data: heroBanner } = useGetSiteSetting('sell-dialog-hero');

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
  }, [images.length, uploadMedia]);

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
  };

  const handleClose = () => { reset(); onClose(); };

  const handleOpenChange = (o: boolean) => { if (!o) handleClose(); };

  const allUploading = [...images, ...(video ? [video] : [])].some(m => m.status === 'uploading' || m.status === 'pending');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated) { setLocation('/login'); onClose(); return; }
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
        description: 'Notre équipe la vérifie et vous notifiera dès qu\'elle sera publiée.',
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

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-3xl w-full p-0 gap-0 overflow-hidden max-h-[90vh] flex flex-col">
        {/* Hero banner (admin-configurable, falls back to placeholder) */}
        <div className="flex-shrink-0 overflow-hidden">
          <img
            src={
              heroBanner?.value
                ? `/api/storage/objects/${heroBanner.value.replace(/^\/objects\//, '')}`
                : 'https://images.unsplash.com/photo-1492144534655-ae79c964c9d7?w=1200&h=300&fit=crop&auto=format'
            }
            alt=""
            className="w-full object-cover max-h-72"
          />
        </div>

        {/* Header */}
        <DialogHeader className="px-6 pt-6 pb-4 border-b flex-shrink-0">
          <DialogTitle className="text-xl font-bold">Déposer une annonce</DialogTitle>
          <DialogDescription>Jusqu'à {MAX_IMAGES} photos et 1 vidéo</DialogDescription>
        </DialogHeader>

        {/* Scrollable body */}
        <div className="overflow-y-auto flex-1">
          <form id="sell-form" onSubmit={handleSubmit}>
            <div className="divide-y divide-border">

              {/* ── PHOTOS & VIDEO ─────────────────────────────────────────── */}
              <div className="p-6 space-y-4">
                <h3 className="font-semibold">Photos & Vidéo</h3>

                <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                  {images.map(img => {
                    const isMain = img.id === mainImageId;
                    return (
                      <div key={img.id} className={`relative aspect-square rounded-lg overflow-hidden bg-muted group border-2 transition-colors ${isMain ? 'border-primary' : 'border-border'}`}>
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
                        {/* Main image star — always visible when main, hover-visible otherwise */}
                        {images.length > 1 && (
                          <button type="button" onClick={() => setMainImageId(img.id)}
                            className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full flex items-center justify-center transition-all ${
                              isMain
                                ? 'bg-primary text-white opacity-100'
                                : 'bg-black/50 text-yellow-300 opacity-0 group-hover:opacity-100 hover:bg-black/70'
                            }`}
                            title={isMain ? 'Photo principale' : 'Définir comme photo principale'}>
                            <Star className={`w-3 h-3 ${isMain ? 'fill-white' : 'fill-yellow-300'}`} />
                          </button>
                        )}
                        {isMain && images.length > 1 && (
                          <span className="absolute bottom-0 left-0 right-0 text-center text-[9px] font-semibold bg-primary/80 text-white py-0.5 leading-tight">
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
                      className="aspect-square rounded-lg border-2 border-dashed border-border hover:border-primary/50 flex flex-col items-center justify-center gap-1 text-muted-foreground hover:text-primary transition-colors">
                      <ImagePlus className="w-5 h-5" />
                      <span className="text-xs">{images.length}/{MAX_IMAGES}</span>
                    </button>
                  )}
                </div>
                <input ref={imageInputRef} type="file" accept="image/*" multiple className="hidden" onChange={handleImagePick} />

                {/* Video */}
                <div className="border-t pt-3">
                  <p className="text-sm font-medium mb-2 flex items-center gap-1.5 text-muted-foreground">
                    <VideoIcon className="w-3.5 h-3.5" /> Vidéo (facultatif, max {MAX_VIDEO_MB} Mo)
                  </p>
                  {video ? (
                    <div className="flex items-center gap-3 p-3 bg-muted rounded-lg">
                      <video src={video.previewUrl} className="w-16 h-11 object-cover rounded" muted />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">{video.file.name}</p>
                        {video.status === 'uploading' && (
                          <div className="flex items-center gap-2 mt-1">
                            <div className="flex-1 h-1 bg-border rounded-full overflow-hidden">
                              <div className="h-full bg-primary transition-all" style={{ width: `${video.progress}%` }} />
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
                      className="w-full py-3 border-2 border-dashed border-border rounded-lg flex items-center justify-center gap-2 text-sm text-muted-foreground hover:text-primary hover:border-primary/50 transition-colors">
                      <Upload className="w-4 h-4" /> Ajouter une vidéo
                    </button>
                  )}
                  <input ref={videoInputRef} type="file" accept="video/*" className="hidden" onChange={handleVideoPick} />
                </div>
              </div>

              {/* ── VEHICLE INFO ──────────────────────────────────────────── */}
              <div className="p-6 space-y-4">
                <h3 className="font-semibold">Informations du véhicule</h3>
                <div className="grid grid-cols-2 gap-4">
                  <div className="col-span-2 space-y-2">
                    <label className="text-sm font-medium">Localisation du véhicule *</label>
                    <LocationPicker
                      required
                      value={formData.location}
                      onChange={loc => setFormData(f => ({ ...f, location: loc }))}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium">Type *</label>
                    <Select value={formData.vehicleType} onValueChange={v => setFormData(f => ({ ...f, vehicleType: v }))}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="car">Voiture</SelectItem>
                        <SelectItem value="motorbike">Moto</SelectItem>
                        <SelectItem value="van">Camion / Van</SelectItem>
                        <SelectItem value="ev">Électrique</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium">État *</label>
                    <Select value={formData.condition} onValueChange={v => setFormData(f => ({ ...f, condition: v }))}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="used">Occasion</SelectItem>
                        <SelectItem value="new">Neuf</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  {formData.vehicleType !== 'ev' && (
                    <div className="space-y-1.5">
                      <label className="text-sm font-medium">Carburant *</label>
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
                    </div>
                  )}
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium">Marque *</label>
                    <Select
                      value={formData.make}
                      onValueChange={v => setFormData(f => ({ ...f, make: v, model: '', engineSize: '' }))}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Sélectionner une marque" />
                      </SelectTrigger>
                      <SelectContent className="max-h-60">
                        {MAKES.map(make => (
                          <SelectItem key={make} value={make}>{make}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium">Modèle *</label>
                    {formData.make && modelsForMake(formData.make).length > 0 ? (
                      <Select
                        value={formData.model}
                        onValueChange={v => setFormData(f => ({ ...f, model: v, engineSize: '' }))}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Sélectionner un modèle" />
                        </SelectTrigger>
                        <SelectContent className="max-h-60">
                          {modelsForMake(formData.make).map(model => (
                            <SelectItem key={model} value={model}>{model}</SelectItem>
                          ))}
                          <SelectItem value="Autre">Autre</SelectItem>
                        </SelectContent>
                      </Select>
                    ) : (
                      <Input
                        required
                        autoCapitalize="words"
                        value={formData.model}
                        onChange={e => setFormData(f => ({ ...f, model: e.target.value, engineSize: '' }))}
                        placeholder={formData.make ? 'Saisir le modèle' : 'Choisir la marque d\'abord'}
                        disabled={!formData.make}
                      />
                    )}
                  </div>
                  {(() => {
                    const engines = enginesForModel(formData.make, formData.model);
                    return engines.length > 0 ? (
                      <div className="space-y-1.5">
                        <label className="text-sm font-medium">Motorisation</label>
                        <Select value={formData.engineSize} onValueChange={v => setFormData(f => ({ ...f, engineSize: v }))}>
                          <SelectTrigger><SelectValue placeholder="Sélectionner" /></SelectTrigger>
                          <SelectContent>
                            {engines.map(e => (
                              <SelectItem key={e} value={e}>{e}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    ) : null;
                  })()}
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium">Année *</label>
                    <Input required type="number" min="1900" max={new Date().getFullYear() + 1} value={formData.year} onChange={e => setFormData(f => ({ ...f, year: e.target.value }))} />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium">Kilométrage</label>
                    <Input type="number" min="0" value={formData.mileage} onChange={e => setFormData(f => ({ ...f, mileage: e.target.value }))} placeholder="Ex: 45000" />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium">Prix affiché (FCFA) *</label>
                    <Input required type="number" min="0" value={formData.price} onChange={e => setFormData(f => ({ ...f, price: e.target.value }))} placeholder="Ex: 7500000" />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium">Prix minimum accepté (FCFA)</label>
                    <Input
                      type="number"
                      min="0"
                      value={formData.minPrice}
                      onChange={e => setFormData(f => ({ ...f, minPrice: e.target.value }))}
                      placeholder="Ex: 6500000"
                    />
                    <p className="text-[11px] text-muted-foreground leading-tight">
                      Confidentiel — visible uniquement par vous. Sert à guider vos négociations.
                    </p>
                  </div>
                  <div className="col-span-2 space-y-1.5">
                    <label className="text-sm font-medium">Description</label>
                    <Textarea rows={3} autoCapitalize="sentences" value={formData.description} onChange={e => setFormData(f => ({ ...f, description: e.target.value }))} placeholder="Équipements, historique, état général..." />
                  </div>
                  <div className="col-span-2 space-y-2">
                    <label className="text-sm font-medium">Documents du véhicule</label>
                    {([
                      { key: 'carte_grise', label: 'Carte grise présente et en règle' },
                      { key: 'vignette', label: 'Vignette présente et en date' },
                    ] as const).map(doc => (
                      <label key={doc.key} className="flex items-center gap-2.5 cursor-pointer group">
                        <div
                          onClick={() => toggleFeature(doc.key)}
                          className={`w-4 h-4 rounded border-2 flex-shrink-0 flex items-center justify-center transition-colors ${
                            features.includes(doc.key)
                              ? 'bg-primary border-primary'
                              : 'border-border group-hover:border-primary/50'
                          }`}
                        >
                          {features.includes(doc.key) && (
                            <svg className="w-2.5 h-2.5 text-primary-foreground" fill="none" viewBox="0 0 10 8">
                              <path d="M1 4l3 3 5-6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                            </svg>
                          )}
                        </div>
                        <span className="text-sm">{doc.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>

              {/* ── OPTIONS & ÉQUIPEMENTS ─────────────────────────────────── */}
              <div className="p-6 space-y-5">
                <div>
                  <h3 className="font-semibold">Options &amp; équipements</h3>
                  <p className="text-xs text-muted-foreground mt-0.5">Sélectionnez tout ce qui est présent sur le véhicule.</p>
                </div>
                {VEHICLE_OPTIONS.map(group => (
                  <div key={group.group} className="space-y-2">
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">{group.group}</p>
                    <div className="grid grid-cols-2 gap-x-4 gap-y-2">
                      {group.options.map(opt => (
                        <label key={opt.key} className="flex items-center gap-2.5 cursor-pointer group">
                          <div
                            onClick={() => toggleFeature(opt.key)}
                            className={`w-4 h-4 rounded border-2 flex-shrink-0 flex items-center justify-center transition-colors ${
                              features.includes(opt.key)
                                ? 'bg-primary border-primary'
                                : 'border-border group-hover:border-primary/50'
                            }`}
                          >
                            {features.includes(opt.key) && (
                              <svg className="w-2.5 h-2.5 text-primary-foreground" fill="none" viewBox="0 0 10 8">
                                <path d="M1 4l3 3 5-6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                              </svg>
                            )}
                          </div>
                          <span className="text-sm">{opt.label}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              {/* ── DURATION ──────────────────────────────────────────────── */}
              <div className="p-6 space-y-3 border-t">
                <div>
                  <h3 className="font-semibold">Durée de publication</h3>
                  <p className="text-xs text-muted-foreground mt-0.5">L'annonce est retirée automatiquement et vous recevrez un WhatsApp pour la renouveler.</p>
                </div>
                <div className="grid grid-cols-5 gap-2">
                  {([7, 15, 30, 60, 90] as const).map(days => {
                    const price = feeMap[days];
                    const selected = formData.durationDays === days;
                    return (
                      <button key={days} type="button" onClick={() => setFormData(f => ({ ...f, durationDays: days }))}
                        className={`flex flex-col items-center py-2.5 px-1 rounded-xl border-2 text-sm font-medium transition-all ${
                          selected
                            ? 'border-primary bg-primary/5 text-primary'
                            : 'border-border text-muted-foreground hover:border-primary/40'
                        }`}>
                        <span className="text-base font-bold">{days}</span>
                        <span className="text-xs">jours</span>
                        {price !== undefined && (
                          <span className={`text-[10px] mt-0.5 leading-tight font-semibold ${selected ? 'text-primary' : 'text-muted-foreground'}`}>
                            {price === 0 ? 'Gratuit' : new Intl.NumberFormat('fr-FR').format(price)}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Expire le : <span className="font-medium text-foreground">
                    {new Date(Date.now() + formData.durationDays * 86400000).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}
                  </span></span>
                  {feeMap[formData.durationDays] !== undefined && (
                    <span className="font-semibold text-foreground">
                      Frais : {feeMap[formData.durationDays] === 0 ? 'Gratuit' : new Intl.NumberFormat('fr-FR').format(feeMap[formData.durationDays]) + ' FCFA'}
                    </span>
                  )}
                </div>
              </div>

              {/* ── MODES DE PAIEMENT ─────────────────────────────────────── */}
              <div className="px-6 py-4 space-y-2.5 border-t">
                <p className="text-sm font-semibold">Modes de paiement acceptés</p>
                <div className="flex flex-wrap gap-2">
                  {PAYMENT_METHODS.map(method => {
                    const selected = paymentMethods.includes(method.key);
                    const soon = !method.available;
                    return (
                      <button
                        key={method.key}
                        type="button"
                        disabled={soon}
                        onClick={() => !soon && togglePayment(method.key)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-medium transition-all ${
                          soon
                            ? 'border-border/40 text-muted-foreground/40 cursor-not-allowed'
                            : selected
                            ? 'border-primary bg-primary/8 text-primary'
                            : 'border-border text-muted-foreground hover:border-primary/50 hover:text-foreground'
                        }`}
                      >
                        {selected && !soon && (
                          <svg className="w-2.5 h-2.5 flex-shrink-0" fill="none" viewBox="0 0 10 8">
                            <path d="M1 4l3 3 5-6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
                          </svg>
                        )}
                        {method.label}
                        {soon && <span className="text-[9px] opacity-60">·bientôt</span>}
                      </button>
                    );
                  })}
                </div>
              </div>

            </div>
          </form>
        </div>

        {/* Sticky footer */}
        <div className="px-6 py-4 border-t bg-background flex-shrink-0">
          <Button form="sell-form" type="submit" className="w-full h-11 text-base bg-accent text-accent-foreground hover:bg-accent/90" disabled={submitting || allUploading}>
            {submitting ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Publication en cours…</>
              : allUploading ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Upload en cours…</>
              : "Publier l'annonce"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
