import React, { useState } from 'react';
import { useRoute, useLocation } from 'wouter';
import {
  useGetListing,
  useSetListingOffer,
  useRenewListing,
  useGetListingFees,
  RenewListingBodyDurationDays,
} from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { Tag, RefreshCw, ArrowLeft, Lock, CheckCircle2 } from 'lucide-react';

const DURATION_OPTIONS = [7, 15, 30, 60, 90];

const fmt = (n: number) => new Intl.NumberFormat('fr-FR').format(n) + ' FCFA';

export default function ListingManagePage() {
  const [, params] = useRoute('/account/listings/:id/manage');
  const [, setLocation] = useLocation();
  const listingId = Number(params?.id);
  const { toast } = useToast();

  const { data: listing, isLoading, refetch } = useGetListing({ id: listingId });

  // ── Price-reduction state ──────────────────────────────────────────────────
  const [newPriceRaw, setNewPriceRaw] = useState('');
  const { mutate: setOffer, isPending: offerPending } = useSetListingOffer();
  const [priceJustReduced, setPriceJustReduced] = useState(false);

  // ── Renewal state ──────────────────────────────────────────────────────────
  const [days, setDays] = useState<number>(30);
  const [renewNewPriceRaw, setRenewNewPriceRaw] = useState('');
  const { data: fees = [] } = useGetListingFees();
  const { mutate: renewListing, isPending: renewPending } = useRenewListing();

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <RefreshCw className="w-6 h-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!listing) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <p className="text-muted-foreground">Annonce introuvable.</p>
      </div>
    );
  }

  // ── Price-reduction logic ──────────────────────────────────────────────────
  const currentPrice: number = listing.price as number;
  const originalPrice: number | null = (listing as any).originalPrice ?? null;
  const hasActiveOffer = originalPrice != null;
  const priceUnlocked = hasActiveOffer || priceJustReduced;

  const numericPrice = parseInt(newPriceRaw.replace(/\s/g, ''), 10);
  const priceIsValid = !isNaN(numericPrice) && numericPrice > 0;
  const priceIsLower = priceIsValid && numericPrice < currentPrice;

  const handleSavePrice = () => {
    if (!priceIsValid) { toast({ title: 'Prix invalide', variant: 'destructive' }); return; }
    setOffer(
      { id: listingId, data: { newPrice: numericPrice } },
      {
        onSuccess: () => {
          if (priceIsLower) {
            toast({ title: '🏷️ Prix réduit !', description: 'Le badge "Réduit" est maintenant visible sur l\'annonce.' });
            setPriceJustReduced(true);
          } else {
            toast({ title: 'Prix mis à jour' });
          }
          refetch();
          setNewPriceRaw('');
        },
        onError: () => toast({ title: 'Erreur', variant: 'destructive' }),
      },
    );
  };

  const handleRemoveOffer = () => {
    if (!originalPrice) return;
    setOffer(
      { id: listingId, data: { newPrice: originalPrice } },
      {
        onSuccess: () => {
          toast({ title: 'Offre retirée', description: 'Le prix original est rétabli.' });
          setPriceJustReduced(false);
          refetch();
        },
        onError: () => toast({ title: 'Erreur', variant: 'destructive' }),
      },
    );
  };

  // ── Renewal logic ──────────────────────────────────────────────────────────
  const isDealer = (listing as any).dealerRadiusKm != null;
  const feeEntry = fees.find((f: any) => f.durationDays === days);
  const feeXof: number = feeEntry?.priceXof ?? 0;

  const base = (listing.status === 'live' && listing.expiresAt && new Date(listing.expiresAt) > new Date())
    ? new Date(listing.expiresAt)
    : new Date();
  const newExpiry = new Date(base);
  newExpiry.setDate(newExpiry.getDate() + days);

  const renewNumericPrice = renewNewPriceRaw === '' ? null : Number(renewNewPriceRaw.replace(/\s/g, ''));
  const renewPriceError = isDealer && renewNumericPrice !== null && renewNumericPrice >= currentPrice
    ? 'Le nouveau prix doit être inférieur au prix actuel.'
    : null;
  const renewCanSubmit = !isDealer || (renewNumericPrice !== null && renewNumericPrice > 0 && renewNumericPrice < currentPrice);

  const handleRenew = () => {
    renewListing(
      {
        listingId,
        data: {
          durationDays: days as RenewListingBodyDurationDays,
          ...(isDealer && renewNumericPrice ? { newPrice: renewNumericPrice } : {}),
        },
      },
      {
        onSuccess: () => {
          toast({ title: 'Prolongation demandée ✓', description: 'Elle sera visible après validation.' });
          setLocation('/account');
        },
        onError: (err: any) => toast({ title: 'Erreur', description: err?.message ?? undefined, variant: 'destructive' }),
      },
    );
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-lg mx-auto px-4 py-8 space-y-8">

        {/* Back + title */}
        <div className="space-y-1">
          <button
            onClick={() => setLocation('/account')}
            className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors mb-3"
          >
            <ArrowLeft className="w-4 h-4" />
            Retour à mes annonces
          </button>
          <h1 className="text-2xl font-bold">Gérer l'annonce</h1>
          <p className="text-muted-foreground text-sm line-clamp-1">{listing.title}</p>
        </div>

        {/* ── Section 1: Réduire le prix ──────────────────────────────────── */}
        <section className="rounded-2xl border bg-card p-6 space-y-5">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-lg bg-green-100 flex items-center justify-center flex-shrink-0">
              <Tag className="w-5 h-5 text-green-700" />
            </span>
            <div>
              <h2 className="font-bold text-base">Réduire le prix</h2>
              <p className="text-xs text-muted-foreground">Affiche un badge "Réduit" et le prix barré sur l'annonce</p>
            </div>
            {priceUnlocked && (
              <CheckCircle2 className="w-5 h-5 text-green-600 ml-auto flex-shrink-0" />
            )}
          </div>

          {/* Current price summary */}
          <div className="rounded-xl bg-muted/60 border px-4 py-3 text-sm space-y-1">
            {hasActiveOffer ? (
              <>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Prix original</span>
                  <span className="line-through text-muted-foreground">{fmt(originalPrice!)}</span>
                </div>
                <div className="flex justify-between font-medium">
                  <span>Prix actuel (offre)</span>
                  <span className="text-green-700">{fmt(currentPrice)}</span>
                </div>
              </>
            ) : (
              <div className="flex justify-between font-medium">
                <span>Prix actuel</span>
                <span>{fmt(currentPrice)}</span>
              </div>
            )}
          </div>

          {/* Input */}
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Nouveau prix (FCFA)</label>
            <Input
              type="number"
              min={1}
              value={newPriceRaw}
              onChange={e => setNewPriceRaw(e.target.value)}
              placeholder={`Inférieur à ${new Intl.NumberFormat('fr-FR').format(currentPrice)}`}
              className="h-10 text-base"
            />
            {priceIsValid && priceIsLower && (
              <p className="text-xs text-green-700 font-medium flex items-center gap-1">
                <Tag className="w-3 h-3" />
                Le badge "Réduit" et le prix barré apparaîtront sur l'annonce.
              </p>
            )}
          </div>

          <div className="flex gap-3">
            {hasActiveOffer && (
              <Button variant="outline" className="flex-1 text-muted-foreground hover:text-destructive" onClick={handleRemoveOffer} disabled={offerPending}>
                Retirer l'offre
              </Button>
            )}
            <Button
              className="flex-1 bg-green-600 hover:bg-green-700 text-white gap-1.5"
              onClick={handleSavePrice}
              disabled={!priceIsValid || offerPending || numericPrice === currentPrice}
            >
              {offerPending ? <><RefreshCw className="w-4 h-4 animate-spin" />...</> : priceIsLower ? <><Tag className="w-4 h-4" />Réduire le prix</> : 'Mettre à jour'}
            </Button>
          </div>
        </section>

        {/* ── Section 2: Prolonger ─────────────────────────────────────────── */}
        <section className={`rounded-2xl border bg-card p-6 space-y-5 transition-opacity ${!priceUnlocked ? 'opacity-50 pointer-events-none' : ''}`}>
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
              {priceUnlocked
                ? <RefreshCw className="w-5 h-5 text-primary" />
                : <Lock className="w-5 h-5 text-muted-foreground" />
              }
            </span>
            <div>
              <h2 className="font-bold text-base">Prolonger l'annonce</h2>
              <p className="text-xs text-muted-foreground">
                {priceUnlocked
                  ? 'Choisissez une durée pour prolonger votre annonce'
                  : 'Réduisez d\'abord le prix pour débloquer cette section'}
              </p>
            </div>
          </div>

          {/* Duration picker */}
          <div className="space-y-2">
            <p className="text-sm font-medium">Choisir une durée</p>
            <div className="grid grid-cols-5 gap-1.5">
              {DURATION_OPTIONS.map(d => {
                const f = fees.find((x: any) => x.durationDays === d);
                return (
                  <button key={d} type="button" onClick={() => setDays(d)}
                    className={`flex flex-col items-center py-2 rounded-lg border-2 text-xs font-medium transition-all ${
                      days === d ? 'border-primary bg-primary/5 text-primary' : 'border-border text-muted-foreground hover:border-primary/40'
                    }`}>
                    <span className="text-sm font-bold">{d}</span>
                    <span>jours</span>
                    {f && (
                      <span className={`mt-0.5 text-[9px] ${days === d ? 'text-primary/70' : 'text-muted-foreground'}`}>
                        {f.priceXof === 0 ? 'Gratuit' : `${(f.priceXof / 1000).toFixed(0)}k`}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Dealer price reduction requirement */}
          {isDealer && (
            <div className="space-y-1.5">
              <p className="text-sm font-medium">Nouveau prix <span className="text-destructive">*</span></p>
              <p className="text-xs text-muted-foreground">
                Prix actuel : <span className="font-semibold">{fmt(currentPrice)}</span> — doit être réduit pour prolonger.
              </p>
              <div className="relative">
                <input
                  type="number"
                  min={1}
                  max={currentPrice - 1}
                  value={renewNewPriceRaw}
                  onChange={e => setRenewNewPriceRaw(e.target.value)}
                  placeholder={`< ${new Intl.NumberFormat('fr-FR').format(currentPrice)}`}
                  className="w-full rounded-lg border bg-background px-3 py-2 pr-16 text-sm focus:outline-none focus:ring-2 focus:ring-accent"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground pointer-events-none">FCFA</span>
              </div>
              {renewPriceError && <p className="text-xs text-destructive">{renewPriceError}</p>}
            </div>
          )}

          {/* Summary */}
          <div className="rounded-xl bg-muted/60 border px-4 py-3 space-y-1.5 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Nouvelle expiration</span>
              <span className="font-semibold">
                {newExpiry.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}
              </span>
            </div>
            <div className="flex justify-between items-center border-t pt-1.5 mt-1.5">
              <span className="text-muted-foreground">Frais de prolongation</span>
              <span className={`font-bold text-base ${feeXof === 0 ? 'text-green-600' : 'text-foreground'}`}>
                {feeXof === 0 ? 'Gratuit' : fmt(feeXof)}
              </span>
            </div>
            {feeXof > 0 && (
              <p className="text-xs text-muted-foreground pt-0.5">
                Règlement par mobile money ou en agence après soumission.
              </p>
            )}
          </div>

          <Button
            className="w-full bg-accent text-accent-foreground hover:bg-accent/90"
            onClick={handleRenew}
            disabled={renewPending || !renewCanSubmit}
          >
            {renewPending
              ? <><RefreshCw className="w-4 h-4 mr-1.5 animate-spin" />...</>
              : feeXof === 0 ? 'Prolonger gratuitement' : `Prolonger — ${fmt(feeXof)}`}
          </Button>
        </section>

      </div>
    </div>
  );
}
