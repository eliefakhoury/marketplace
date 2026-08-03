import React, { useState, useRef, useCallback } from 'react';
import { useLocation } from 'wouter';
import { useCreateListing, useUpdateListing } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/useAuth';
import { Loader2, ImagePlus, X, VideoIcon, Upload, CheckCircle2, AlertCircle } from 'lucide-react';

const MAX_IMAGES = 10;
const MAX_VIDEO = 1;
const MAX_IMAGE_MB = 10;
const MAX_VIDEO_MB = 100;

interface MediaFile {
  id: string;
  file: File;
  previewUrl: string;   // blob URL for local preview
  objectPath: string | null; // path returned by storage after upload
  status: 'pending' | 'uploading' | 'done' | 'error';
  progress: number;
  error?: string;
}

async function requestPresignedUrl(file: File, token: string): Promise<{ uploadURL: string; objectPath: string }> {
  const res = await fetch('/api/storage/uploads/request-url', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ name: file.name, size: file.size, contentType: file.type || 'application/octet-stream' }),
  });
  if (!res.ok) throw new Error('Impossible d\'obtenir l\'URL d\'upload');
  return res.json();
}

async function uploadToGcs(file: File, uploadURL: string): Promise<void> {
  const res = await fetch(uploadURL, {
    method: 'PUT',
    body: file,
    headers: { 'Content-Type': file.type || 'application/octet-stream' },
  });
  if (!res.ok) throw new Error('Échec de l\'upload vers le stockage');
}

export default function SellPage() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const { isAuthenticated } = useAuth();
  const createListing = useCreateListing();
  const updateListing = useUpdateListing();

  const [formData, setFormData] = useState({
    title: '', make: '', model: '',
    year: new Date().getFullYear().toString(),
    price: '', mileage: '', location: '',
    vehicleType: 'car', condition: 'used', description: '',
    durationDays: 30,
  });

  const [images, setImages] = useState<MediaFile[]>([]);
  const [video, setVideo] = useState<MediaFile | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const imageInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);

  const token = localStorage.getItem('automoto_token') ?? '';

  // ── Upload a single file immediately after selection ─────────────────────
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

  // ── Handle image file picks ───────────────────────────────────────────────
  const handleImagePick = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (!picked.length) return;

    const remaining = MAX_IMAGES - images.length;
    const toAdd = picked.slice(0, remaining);

    const newFiles: MediaFile[] = toAdd.map(f => ({
      id: crypto.randomUUID(),
      file: f,
      previewUrl: URL.createObjectURL(f),
      objectPath: null,
      status: 'pending',
      progress: 0,
    }));

    setImages(prev => [...prev, ...newFiles]);

    for (const mf of newFiles) {
      uploadMedia(mf, (update) =>
        setImages(prev => prev.map(x => x.id === mf.id ? { ...x, ...update } : x))
      );
    }
  }, [images.length, uploadMedia]);

  // ── Handle video file pick ────────────────────────────────────────────────
  const handleVideoPick = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > MAX_VIDEO_MB * 1024 * 1024) {
      toast({ title: 'Vidéo trop lourde', description: `Maximum ${MAX_VIDEO_MB} Mo`, variant: 'destructive' });
      return;
    }

    const mf: MediaFile = {
      id: crypto.randomUUID(),
      file,
      previewUrl: URL.createObjectURL(file),
      objectPath: null,
      status: 'pending',
      progress: 0,
    };

    setVideo(mf);
    uploadMedia(mf, (update) => setVideo(prev => prev ? { ...prev, ...update } : null));
  }, [uploadMedia, toast]);

  const removeImage = (id: string) => {
    setImages(prev => {
      const removed = prev.find(x => x.id === id);
      if (removed) URL.revokeObjectURL(removed.previewUrl);
      return prev.filter(x => x.id !== id);
    });
  };

  const removeVideo = () => {
    if (video) URL.revokeObjectURL(video.previewUrl);
    setVideo(null);
  };

  // ── Form submit ───────────────────────────────────────────────────────────
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const pendingUploads = [
      ...images.filter(m => m.status === 'uploading' || m.status === 'pending'),
      ...(video && (video.status === 'uploading' || video.status === 'pending') ? [video] : []),
    ];
    if (pendingUploads.length > 0) {
      toast({ title: 'Upload en cours', description: 'Veuillez attendre la fin des uploads', variant: 'destructive' });
      return;
    }

    setSubmitting(true);
    try {
      // 1. Create the listing (no media yet)
      const listing = await new Promise<any>((resolve, reject) => {
        createListing.mutate({
          data: {
            title: formData.title,
            make: formData.make,
            model: formData.model,
            year: parseInt(formData.year),
            price: parseInt(formData.price),
            mileage: formData.mileage ? parseInt(formData.mileage) : undefined,
            location: formData.location,
            vehicleType: formData.vehicleType as any,
            condition: formData.condition as any,
            description: formData.description,
            durationDays: formData.durationDays as any,
          }
        }, { onSuccess: resolve, onError: reject });
      });

      const listingId = listing.id;

      // 2. Attach uploaded images one by one
      const uploadedImages = images.filter(m => m.status === 'done' && m.objectPath);
      for (const img of uploadedImages) {
        await fetch(`/api/listings/${listingId}/images`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ imageUrl: `/api/storage${img.objectPath}` }),
        });
      }

      // 3. Attach video URL if uploaded
      const videoPath = video?.status === 'done' && video.objectPath
        ? `/api/storage${video.objectPath}`
        : null;

      if (videoPath) {
        await fetch(`/api/listings/${listingId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ videoUrl: videoPath }),
        });
      }

      toast({ title: 'Annonce créée ! 🎉', description: 'Votre annonce est en cours de validation.' });
      setLocation(`/listings/${listingId}`);
    } catch {
      toast({ title: 'Erreur', description: 'Impossible de créer l\'annonce', variant: 'destructive' });
    } finally {
      setSubmitting(false);
    }
  };

  const allUploading = [...images, ...(video ? [video] : [])].some(
    m => m.status === 'uploading' || m.status === 'pending'
  );

  return (
    <div className="container mx-auto px-4 py-8 max-w-2xl">
      <h1 className="text-3xl font-bold mb-2">Déposer une annonce</h1>
      <p className="text-muted-foreground mb-8">Jusqu'à {MAX_IMAGES} photos et 1 vidéo</p>

      <form onSubmit={handleSubmit} className="space-y-8">

        {/* ── MEDIA SECTION ──────────────────────────────────────────────── */}
        <div className="bg-card rounded-2xl border p-6 shadow-sm space-y-4">
          <h2 className="font-semibold text-lg">Photos & Vidéo</h2>

          {/* Images grid */}
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
            {images.map(img => (
              <div key={img.id} className="relative aspect-square rounded-lg overflow-hidden border bg-muted group">
                <img src={img.previewUrl} alt="" className="w-full h-full object-cover" />

                {/* Upload status overlay */}
                {img.status === 'uploading' && (
                  <div className="absolute inset-0 bg-black/50 flex flex-col items-center justify-center gap-1">
                    <Loader2 className="w-5 h-5 text-white animate-spin" />
                    <span className="text-white text-xs">{img.progress}%</span>
                  </div>
                )}
                {img.status === 'done' && (
                  <div className="absolute bottom-1 right-1">
                    <CheckCircle2 className="w-4 h-4 text-green-400 drop-shadow" />
                  </div>
                )}
                {img.status === 'error' && (
                  <div className="absolute inset-0 bg-red-900/60 flex items-center justify-center">
                    <AlertCircle className="w-5 h-5 text-red-200" />
                  </div>
                )}

                {/* Remove button */}
                <button
                  type="button"
                  onClick={() => removeImage(img.id)}
                  className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/60 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity hover:bg-red-600"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}

            {/* Add image button */}
            {images.length < MAX_IMAGES && (
              <button
                type="button"
                onClick={() => imageInputRef.current?.click()}
                className="aspect-square rounded-lg border-2 border-dashed border-border hover:border-primary/50 flex flex-col items-center justify-center gap-1 text-muted-foreground hover:text-primary transition-colors"
              >
                <ImagePlus className="w-6 h-6" />
                <span className="text-xs">{images.length}/{MAX_IMAGES}</span>
              </button>
            )}
          </div>

          <input
            ref={imageInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={handleImagePick}
          />

          {/* Video row */}
          <div className="border-t pt-4">
            <p className="text-sm font-medium mb-2 flex items-center gap-2">
              <VideoIcon className="w-4 h-4" /> Vidéo de présentation (facultatif)
            </p>

            {video ? (
              <div className="flex items-center gap-3 p-3 bg-muted rounded-lg">
                <video src={video.previewUrl} className="w-20 h-14 object-cover rounded" muted />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{video.file.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {(video.file.size / 1024 / 1024).toFixed(1)} Mo
                  </p>
                  {video.status === 'uploading' && (
                    <div className="flex items-center gap-2 mt-1">
                      <div className="flex-1 h-1.5 bg-border rounded-full overflow-hidden">
                        <div className="h-full bg-primary transition-all" style={{ width: `${video.progress}%` }} />
                      </div>
                      <span className="text-xs">{video.progress}%</span>
                    </div>
                  )}
                  {video.status === 'done' && (
                    <p className="text-xs text-green-600 flex items-center gap-1 mt-1">
                      <CheckCircle2 className="w-3 h-3" /> Uploadée
                    </p>
                  )}
                  {video.status === 'error' && (
                    <p className="text-xs text-red-500 flex items-center gap-1 mt-1">
                      <AlertCircle className="w-3 h-3" /> {video.error}
                    </p>
                  )}
                </div>
                <button type="button" onClick={removeVideo} className="text-muted-foreground hover:text-destructive">
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => videoInputRef.current?.click()}
                className="w-full py-4 border-2 border-dashed border-border rounded-lg flex flex-col items-center gap-2 text-muted-foreground hover:text-primary hover:border-primary/50 transition-colors"
              >
                <Upload className="w-5 h-5" />
                <span className="text-sm">Ajouter une vidéo (max {MAX_VIDEO_MB} Mo)</span>
              </button>
            )}

            <input
              ref={videoInputRef}
              type="file"
              accept="video/*"
              className="hidden"
              onChange={handleVideoPick}
            />
          </div>
        </div>

        {/* ── DURATION ────────────────────────────────────────────────────── */}
        <div className="bg-card rounded-2xl border p-6 shadow-sm space-y-4">
          <div>
            <h2 className="font-semibold text-lg">Durée de publication</h2>
            <p className="text-sm text-muted-foreground mt-0.5">
              L'annonce sera automatiquement retirée à la fin de la période. Vous recevrez un message WhatsApp pour la renouveler.
            </p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {([7, 15, 30, 60, 90] as const).map(days => (
              <button
                key={days}
                type="button"
                onClick={() => setFormData(f => ({ ...f, durationDays: days }))}
                className={`flex flex-col items-center justify-center py-3 px-2 rounded-xl border-2 text-sm font-medium transition-all ${
                  formData.durationDays === days
                    ? 'border-primary bg-primary/5 text-primary'
                    : 'border-border text-muted-foreground hover:border-primary/40 hover:text-foreground'
                }`}
              >
                <span className="text-lg font-bold">{days}</span>
                <span className="text-xs">jours</span>
              </button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            Expire le : <span className="font-medium text-foreground">
              {new Date(Date.now() + formData.durationDays * 24 * 60 * 60 * 1000).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}
            </span>
          </p>
        </div>

        {/* ── VEHICLE INFO ────────────────────────────────────────────────── */}
        <div className="bg-card rounded-2xl border p-6 shadow-sm space-y-4">
          <h2 className="font-semibold text-lg">Informations du véhicule</h2>

          <div className="grid grid-cols-2 gap-4">
            <div className="col-span-2 space-y-1.5">
              <label className="text-sm font-medium">Titre de l'annonce *</label>
              <Input required value={formData.title}
                onChange={e => setFormData(f => ({ ...f, title: e.target.value }))}
                placeholder="Ex: Toyota Corolla 2018 très propre" />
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

            <div className="space-y-1.5">
              <label className="text-sm font-medium">Marque *</label>
              <Input required value={formData.make}
                onChange={e => setFormData(f => ({ ...f, make: e.target.value }))}
                placeholder="Toyota, Honda..." />
            </div>

            <div className="space-y-1.5">
              <label className="text-sm font-medium">Modèle *</label>
              <Input required value={formData.model}
                onChange={e => setFormData(f => ({ ...f, model: e.target.value }))}
                placeholder="Corolla, Civic..." />
            </div>

            <div className="space-y-1.5">
              <label className="text-sm font-medium">Année *</label>
              <Input required type="number" min="1900" max={new Date().getFullYear() + 1}
                value={formData.year}
                onChange={e => setFormData(f => ({ ...f, year: e.target.value }))} />
            </div>

            <div className="space-y-1.5">
              <label className="text-sm font-medium">Kilométrage</label>
              <Input type="number" min="0" value={formData.mileage}
                onChange={e => setFormData(f => ({ ...f, mileage: e.target.value }))}
                placeholder="Ex: 45000" />
            </div>

            <div className="col-span-2 space-y-1.5">
              <label className="text-sm font-medium">Prix (FCFA) *</label>
              <Input required type="number" min="0" value={formData.price}
                onChange={e => setFormData(f => ({ ...f, price: e.target.value }))}
                placeholder="Ex: 7500000" />
            </div>

            <div className="col-span-2 space-y-1.5">
              <label className="text-sm font-medium">Localisation *</label>
              <Input required value={formData.location}
                onChange={e => setFormData(f => ({ ...f, location: e.target.value }))}
                placeholder="Ex: Abidjan, Cocody" />
            </div>

            <div className="col-span-2 space-y-1.5">
              <label className="text-sm font-medium">Description</label>
              <Textarea rows={4} value={formData.description}
                onChange={e => setFormData(f => ({ ...f, description: e.target.value }))}
                placeholder="Décrivez votre véhicule : équipements, historique, état général..." />
            </div>
          </div>
        </div>

        <Button
          type="submit"
          className="w-full h-12 text-base bg-accent text-accent-foreground hover:bg-accent/90"
          disabled={submitting || allUploading}
        >
          {submitting ? (
            <><Loader2 className="w-5 h-5 mr-2 animate-spin" /> Publication en cours...</>
          ) : allUploading ? (
            <><Loader2 className="w-5 h-5 mr-2 animate-spin" /> Upload en cours...</>
          ) : (
            'Publier l\'annonce'
          )}
        </Button>
      </form>
    </div>
  );
}
