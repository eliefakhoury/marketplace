/**
 * WantedAdsPage — Buyer wishlist ("Je cherche") page.
 *
 * Route: /cherche  (public browsing, auth required for posting)
 */
import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { customFetch } from '@workspace/api-client-react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { MapPin, Car, Trash2, Plus, Search, Loader2, AlertCircle } from 'lucide-react';
import SeoHead from '@/components/SeoHead';

// ── Types ─────────────────────────────────────────────────────────────────────
interface WantedAd {
  id: number;
  userId: number;
  make: string | null;
  model: string | null;
  yearMin: number | null;
  yearMax: number | null;
  priceMax: number | null;
  mileageMax: number | null;
  fuelType: string | null;
  transmission: string | null;
  bodyType: string | null;
  description: string | null;
  location: string | null;
  isActive: boolean;
  createdAt: string;
  expiresAt: string;
}

interface WantedAdsPage {
  items: WantedAd[];
  page: number;
  limit: number;
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function formatPrice(price: number | null): string {
  if (!price) return '';
  return new Intl.NumberFormat('fr-FR').format(price) + ' FCFA';
}

function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

// ── WantedAdCard ──────────────────────────────────────────────────────────────
function WantedAdCard({
  ad,
  isOwn,
  onDelete,
}: {
  ad: WantedAd;
  isOwn: boolean;
  onDelete: (id: number) => void;
}) {
  const title =
    [ad.make, ad.model].filter(Boolean).join(' ') || 'Véhicule recherché';

  const specs: string[] = [];
  if (ad.yearMin && ad.yearMax) specs.push(`${ad.yearMin}–${ad.yearMax}`);
  else if (ad.yearMin) specs.push(`à partir de ${ad.yearMin}`);
  else if (ad.yearMax) specs.push(`jusqu'à ${ad.yearMax}`);
  if (ad.fuelType) specs.push(ad.fuelType);
  if (ad.transmission) specs.push(ad.transmission);

  return (
    <article className="relative bg-white dark:bg-card rounded-2xl border border-border shadow-sm hover:shadow-md transition-shadow p-5 flex flex-col gap-3">
      {/* Badge */}
      {isOwn && (
        <span className="absolute top-3 right-3 bg-primary/10 text-primary text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wide">
          Mon annonce
        </span>
      )}

      {/* Header */}
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-accent/10 flex items-center justify-center flex-shrink-0">
          <Car className="w-5 h-5 text-accent" />
        </div>
        <div className="flex-1 min-w-0">
          <h3 className="font-bold text-base truncate">{title}</h3>
          {specs.length > 0 && (
            <p className="text-xs text-muted-foreground mt-0.5">{specs.join(' · ')}</p>
          )}
        </div>
      </div>

      {/* Budget */}
      {ad.priceMax && (
        <div className="flex items-center gap-1.5 text-sm font-semibold text-emerald-600">
          Budget max : {formatPrice(ad.priceMax)}
        </div>
      )}

      {/* Mileage */}
      {ad.mileageMax && (
        <p className="text-xs text-muted-foreground">
          Kilométrage max : {ad.mileageMax.toLocaleString('fr-FR')} km
        </p>
      )}

      {/* Description */}
      {ad.description && (
        <p className="text-sm text-muted-foreground line-clamp-3">{ad.description}</p>
      )}

      {/* Footer */}
      <div className="flex items-center justify-between mt-auto pt-2 border-t border-border/50">
        <div className="flex items-center gap-1 text-xs text-muted-foreground">
          {ad.location && (
            <>
              <MapPin className="w-3 h-3" />
              <span>{ad.location}</span>
              <span className="mx-1">·</span>
            </>
          )}
          <span>Posté le {formatDate(ad.createdAt)}</span>
        </div>

        {isOwn && (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <button
                className="p-1.5 rounded-lg text-destructive hover:bg-destructive/10 transition-colors"
                title="Supprimer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Supprimer l'annonce ?</AlertDialogTitle>
                <AlertDialogDescription>
                  Cette action est irréversible.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Annuler</AlertDialogCancel>
                <AlertDialogAction
                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  onClick={() => onDelete(ad.id)}
                >
                  Supprimer
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </div>
    </article>
  );
}

// ── PostWantedAdForm ───────────────────────────────────────────────────────────
function PostWantedAdForm({ onSuccess }: { onSuccess: () => void }) {
  const { toast } = useToast();
  const [form, setForm] = useState({
    make: '',
    model: '',
    yearMin: '',
    yearMax: '',
    priceMax: '',
    mileageMax: '',
    fuelType: '',
    transmission: '',
    bodyType: '',
    description: '',
    location: '',
  });

  const mutation = useMutation({
    mutationFn: (data: typeof form) =>
      customFetch('/api/wanted-ads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...data,
          yearMin:    data.yearMin    ? Number(data.yearMin)    : undefined,
          yearMax:    data.yearMax    ? Number(data.yearMax)    : undefined,
          priceMax:   data.priceMax   ? Number(data.priceMax)   : undefined,
          mileageMax: data.mileageMax ? Number(data.mileageMax) : undefined,
          fuelType:     data.fuelType     || undefined,
          transmission: data.transmission || undefined,
          bodyType:     data.bodyType     || undefined,
        }),
      }),
    onSuccess: () => {
      toast({ title: 'Annonce publiée !', description: 'Votre recherche est maintenant visible par les vendeurs.' });
      onSuccess();
    },
    onError: (err: any) => {
      toast({ title: 'Erreur', description: err?.message ?? 'Une erreur est survenue.', variant: 'destructive' });
    },
  });

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm(prev => ({ ...prev, [key]: e.target.value }));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.make.trim() && !form.description.trim()) {
      toast({ title: 'Champ requis', description: 'Indiquez au moins une marque ou une description.', variant: 'destructive' });
      return;
    }
    mutation.mutate(form);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="make">Marque</Label>
          <Input id="make" placeholder="Toyota, BMW…" value={form.make} onChange={set('make')} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="model">Modèle</Label>
          <Input id="model" placeholder="Corolla, X5…" value={form.model} onChange={set('model')} />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="yearMin">Année min</Label>
          <Input id="yearMin" type="number" placeholder="2015" value={form.yearMin} onChange={set('yearMin')} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="yearMax">Année max</Label>
          <Input id="yearMax" type="number" placeholder="2023" value={form.yearMax} onChange={set('yearMax')} />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="priceMax">Budget max (FCFA)</Label>
          <Input id="priceMax" type="number" placeholder="5 000 000" value={form.priceMax} onChange={set('priceMax')} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="mileageMax">Kilométrage max (km)</Label>
          <Input id="mileageMax" type="number" placeholder="100 000" value={form.mileageMax} onChange={set('mileageMax')} />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label>Carburant</Label>
          <Select value={form.fuelType} onValueChange={v => setForm(p => ({ ...p, fuelType: v === '__none' ? '' : v }))}>
            <SelectTrigger>
              <SelectValue placeholder="Indifférent" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__none">Indifférent</SelectItem>
              <SelectItem value="essence">Essence</SelectItem>
              <SelectItem value="diesel">Diesel</SelectItem>
              <SelectItem value="hybride">Hybride</SelectItem>
              <SelectItem value="electrique">Électrique</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>Transmission</Label>
          <Select value={form.transmission} onValueChange={v => setForm(p => ({ ...p, transmission: v === '__none' ? '' : v }))}>
            <SelectTrigger>
              <SelectValue placeholder="Indifférent" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__none">Indifférent</SelectItem>
              <SelectItem value="manuelle">Manuelle</SelectItem>
              <SelectItem value="automatique">Automatique</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="location">Localisation souhaitée</Label>
        <Input id="location" placeholder="Abidjan, Plateau…" value={form.location} onChange={set('location')} />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="description">Description / critères supplémentaires</Label>
        <Textarea
          id="description"
          placeholder="Décrivez le véhicule que vous recherchez (état, options, couleur…)"
          rows={4}
          value={form.description}
          onChange={set('description')}
        />
      </div>

      <Button type="submit" className="w-full" disabled={mutation.isPending}>
        {mutation.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
        Publier ma recherche
      </Button>
    </form>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function WantedAdsPage() {
  const { isAuthenticated, user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [dialogOpen, setDialogOpen] = useState(false);

  // Public listing
  const { data, isLoading, error, refetch } = useQuery<WantedAdsPage>({
    queryKey: ['wanted-ads'],
    queryFn: () => customFetch('/api/wanted-ads?limit=50'),
  });

  // Own ads
  const { data: myAds = [] } = useQuery<WantedAd[]>({
    queryKey: ['wanted-ads-mine'],
    queryFn: () => customFetch('/api/wanted-ads/mine'),
    enabled: isAuthenticated,
  });

  const myAdIds = new Set((myAds as WantedAd[]).map((a: WantedAd) => a.id));

  // Delete mutation
  const deleteMutation = useMutation({
    mutationFn: (id: number) =>
      customFetch(`/api/wanted-ads/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['wanted-ads'] });
      queryClient.invalidateQueries({ queryKey: ['wanted-ads-mine'] });
      toast({ title: 'Annonce supprimée' });
    },
    onError: () => {
      toast({ title: 'Erreur lors de la suppression', variant: 'destructive' });
    },
  });

  const handleSuccess = () => {
    setDialogOpen(false);
    queryClient.invalidateQueries({ queryKey: ['wanted-ads'] });
    queryClient.invalidateQueries({ queryKey: ['wanted-ads-mine'] });
  };

  return (
    <div className="min-h-screen bg-background">
      <SeoHead
        title="Je cherche un véhicule — AutoMoto"
        description="Publiez votre annonce de recherche de voiture, moto ou camion. Les vendeurs vous contacteront dès qu'un véhicule correspond à vos critères."
        canonicalPath="/cherche"
      />

      {/* Hero */}
      <section className="bg-gradient-to-br from-blue-600 to-blue-800 text-white py-10 px-4">
        <div className="max-w-4xl mx-auto">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center">
              <Search className="w-5 h-5" />
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold">Je cherche un véhicule</h1>
          </div>
          <p className="text-blue-100 text-sm max-w-xl mb-5">
            Publiez votre annonce de recherche. Les vendeurs vous contacteront dès qu'un véhicule correspond à vos critères.
          </p>

          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogTrigger asChild>
              <Button
                className="bg-white text-blue-700 hover:bg-blue-50 font-semibold gap-2"
                onClick={() => {
                  if (!isAuthenticated) {
                    window.location.href = '/login';
                  }
                }}
              >
                <Plus className="w-4 h-4" />
                Publier ma recherche
              </Button>
            </DialogTrigger>
            {isAuthenticated && (
              <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                  <DialogTitle>Publier ma recherche</DialogTitle>
                </DialogHeader>
                <PostWantedAdForm onSuccess={handleSuccess} />
              </DialogContent>
            )}
          </Dialog>
        </div>
      </section>

      {/* My ads section (if any) */}
      {isAuthenticated && (myAds as WantedAd[]).length > 0 && (
        <section className="max-w-4xl mx-auto px-4 pt-8">
          <h2 className="text-lg font-bold mb-4">Mes annonces en cours</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-2">
            {(myAds as WantedAd[]).map((ad: WantedAd) => (
              <WantedAdCard
                key={ad.id}
                ad={ad}
                isOwn={true}
                onDelete={(id) => deleteMutation.mutate(id)}
              />
            ))}
          </div>
        </section>
      )}

      {/* All ads grid */}
      <section className="max-w-4xl mx-auto px-4 py-8">
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-lg font-bold">Recherches d'acheteurs</h2>
          {data && (
            <p className="text-sm text-muted-foreground">
              {data.items.length} annonce{data.items.length !== 1 ? 's' : ''}
            </p>
          )}
        </div>

        {isLoading && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="rounded-2xl border border-border bg-white p-5 space-y-3 animate-pulse">
                <div className="flex gap-3">
                  <div className="w-10 h-10 rounded-xl bg-gray-100" />
                  <div className="flex-1 space-y-2">
                    <div className="h-4 bg-gray-100 rounded w-1/2" />
                    <div className="h-3 bg-gray-100 rounded w-1/3" />
                  </div>
                </div>
                <div className="h-3 bg-gray-100 rounded w-3/4" />
                <div className="h-3 bg-gray-100 rounded w-2/3" />
              </div>
            ))}
          </div>
        )}

        {error && (
          <div className="flex flex-col items-center gap-3 py-16 text-center">
            <AlertCircle className="w-10 h-10 text-muted-foreground" />
            <p className="text-muted-foreground">Impossible de charger les annonces.</p>
            <Button variant="outline" onClick={() => refetch()}>Réessayer</Button>
          </div>
        )}

        {!isLoading && !error && data && (
          <>
            {data.items.length === 0 ? (
              <div className="flex flex-col items-center gap-4 py-20 text-center">
                <div className="w-16 h-16 rounded-2xl bg-blue-50 border border-blue-100 flex items-center justify-center">
                  <Search className="w-8 h-8 text-blue-400" />
                </div>
                <div>
                  <h3 className="text-lg font-bold mb-1">Aucune recherche publiée</h3>
                  <p className="text-sm text-muted-foreground max-w-xs">
                    Soyez le premier à publier votre annonce de recherche.
                  </p>
                </div>
                <Button
                  className="bg-blue-600 hover:bg-blue-700 text-white gap-2"
                  onClick={() => isAuthenticated ? setDialogOpen(true) : (window.location.href = '/login')}
                >
                  <Plus className="w-4 h-4" />
                  Publier ma recherche
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {data.items.map((ad) => (
                  <WantedAdCard
                    key={ad.id}
                    ad={ad}
                    isOwn={myAdIds.has(ad.id)}
                    onDelete={(id) => deleteMutation.mutate(id)}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
