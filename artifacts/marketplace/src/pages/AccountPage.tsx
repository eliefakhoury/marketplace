import { Link, useLocation } from 'wouter';
import { useSellModal } from '@/context/SellModalContext';
import { useAuth } from '@/hooks/useAuth';
import { PAYMENT_METHODS } from '@/data/paymentMethods';
import { MAKES, modelsForMake } from '@/data/vehicleData';
import LocationPicker from '@/components/LocationPicker';
import { enginesForModel } from '@/data/vehicleEngines';
import { VEHICLE_OPTIONS } from '@/data/vehicleOptions';
import React, { useState, useRef, useCallback, useEffect } from 'react';
import { useGetMyListings, useDeleteListing, useMarkListingAsSold, useUpdateMe, useRenewListing, useGetListingFees, usePayPremiumFeature, useInitiateMobileMoneyPayment, useSetListingOffer, useUpdateListing } from '@workspace/api-client-react';
import { useGetSavedListings, useUnsaveListing } from '@/hooks/useSavedListings';
import { useToast } from '@/hooks/use-toast';
import ListingCard from '@/components/ListingCard';
import PriceDisplay from '@/components/PriceDisplay';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import {
  User, Heart, Settings, Plus, Trash2, Edit3, Eye,
  Clock, CheckCircle, XCircle, Building2, ChevronLeft, ChevronRight, LogOut, MapPin, RefreshCw, AlertTriangle,
  Zap, Star, TrendingUp, Tag, Pencil, Info, Loader2, ImagePlus, X, AlertCircle, GripVertical
} from 'lucide-react';

type Tab = 'annonces' | 'favoris' | 'parametres';

const STATUS_CONFIG = {
  live:     { label: 'En ligne',     icon: CheckCircle,   className: 'bg-emerald-100 text-emerald-700 border-emerald-200' },
  pending:  { label: 'En attente',   icon: Clock,         className: 'bg-amber-100 text-amber-700 border-amber-200' },
  rejected: { label: 'Rejetée',      icon: XCircle,       className: 'bg-red-100 text-red-700 border-red-200' },
  expired:  { label: 'Expirée',      icon: AlertTriangle, className: 'bg-orange-100 text-orange-700 border-orange-200' },
  sold:     { label: 'Vendu',        icon: CheckCircle,   className: 'bg-blue-100 text-blue-700 border-blue-200' },
} as const;

const DURATION_OPTIONS = [7, 15, 30, 60, 90] as const;

function ExpiryInfo({ expiresAt }: { expiresAt?: string | null }) {
  const [now, setNow] = React.useState(() => Date.now());

  React.useEffect(() => {
    if (!expiresAt) return;
    const target = new Date(expiresAt).getTime();
    // Tick every second when ≤ 2 days remain, otherwise every minute
    const ms = target - Date.now() <= 2 * 24 * 60 * 60 * 1000 ? 1000 : 60_000;
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [expiresAt]);

  if (!expiresAt) return null;
  const target = new Date(expiresAt).getTime();
  const diff = target - now;
  if (diff <= 0) return null;

  const totalSecs = Math.floor(diff / 1000);
  const days  = Math.floor(totalSecs / 86400);
  const hours = Math.floor((totalSecs % 86400) / 3600);
  const mins  = Math.floor((totalSecs % 3600) / 60);
  const secs  = totalSecs % 60;

  const urgent  = days < 3;
  const pad = (n: number) => String(n).padStart(2, '0');

  let label: string;
  if (days >= 1) {
    label = `${days}j`;
  } else {
    label = `${pad(hours)}h ${pad(mins)}m`;
  }

  return (
    <span className={`flex items-center gap-1 text-xs px-2 py-0.5 rounded-full font-mono ${
      urgent
        ? 'bg-orange-100 text-orange-700 font-semibold ring-1 ring-orange-300'
        : 'bg-muted text-muted-foreground'
    }`}>
      <Clock className="w-3 h-3 flex-shrink-0" />
      {label}
    </span>
  );
}

function RenewModal({ listing, onClose, onRenewed }: { listing: any; onClose: () => void; onRenewed: () => void }) {
  const [days, setDays] = React.useState<number>(30);
  const { toast } = useToast();
  const { data: fees = [] } = useGetListingFees();
  const { mutate: renewListing, isPending } = useRenewListing();

  // Fee for the selected duration
  const feeEntry = fees.find((f: any) => f.durationDays === days);
  const feeXof: number = feeEntry?.priceXof ?? 0;

  // Stack days on top of current expiry (same logic as the API)
  const base = (listing.status === 'live' && listing.expiresAt && new Date(listing.expiresAt) > new Date())
    ? new Date(listing.expiresAt)
    : new Date();
  const newExpiry = new Date(base);
  newExpiry.setDate(newExpiry.getDate() + days);

  const handleRenew = () => {
    renewListing(
      { listingId: listing.id, data: { durationDays: days } },
      {
        onSuccess: () => {
          toast({ title: 'Prolongation demandée ✓', description: 'Elle sera visible après validation.' });
          onRenewed();
          onClose();
        },
        onError: () => toast({ title: 'Erreur', variant: 'destructive' }),
      },
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div className="bg-card rounded-2xl border shadow-xl p-6 w-full max-w-sm space-y-5" onClick={e => e.stopPropagation()}>
        <div>
          <h3 className="font-bold text-lg">Prolonger l'annonce</h3>
          <p className="text-sm text-muted-foreground mt-1 line-clamp-1">{listing.title}</p>
        </div>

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
              {feeXof === 0 ? 'Gratuit' : `${new Intl.NumberFormat('fr-FR').format(feeXof)} FCFA`}
            </span>
          </div>
          {feeXof > 0 && (
            <p className="text-xs text-muted-foreground pt-0.5">
              Règlement par mobile money ou en agence après soumission.
            </p>
          )}
        </div>

        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={onClose} disabled={isPending}>Annuler</Button>
          <Button className="flex-1 bg-accent text-accent-foreground hover:bg-accent/90" onClick={handleRenew} disabled={isPending}>
            {isPending
              ? <><RefreshCw className="w-4 h-4 mr-1.5 animate-spin" />...</>
              : feeXof === 0 ? 'Prolonger gratuitement' : `Prolonger — ${new Intl.NumberFormat('fr-FR').format(feeXof)} FCFA`}
          </Button>
        </div>
      </div>
    </div>
  );
}

const BOOST_DURATIONS = [7, 15, 30] as const;

const BOOST_OPTIONS = [
  {
    key: 'sponsored_banner' as const,
    label: 'À la une',
    description: "Votre annonce apparaît dans le bandeau d'accueil vu par tous les visiteurs.",
    icon: Star,
    priceXof: 25000,
    color: 'amber',
  },
  {
    key: 'top_category' as const,
    label: 'Top catégorie',
    description: "Votre annonce s'affiche en tête de sa catégorie dans les résultats.",
    icon: TrendingUp,
    priceXof: 15000,
    color: 'blue',
  },
] as const;

function BoostModal({ listing, onClose, onBoosted }: { listing: any; onClose: () => void; onBoosted: () => void }) {
  const { toast } = useToast();
  const { user } = useAuth();
  const [type, setType]         = useState<'sponsored_banner' | 'top_category'>('sponsored_banner');
  const [days, setDays]         = useState<number>(7);
  const [provider, setProvider] = useState<string>('');
  const [phone, setPhone]       = useState(user?.phone ?? '');
  const { mutate: initiateMobileMoney, isPending } = useInitiateMobileMoneyPayment();

  // Integer pricing lookup — must mirror server-side BOOST_PRICES exactly
  const BOOST_DURATION_PRICES: Record<string, Record<number, number>> = {
    sponsored_banner: { 7: 25_000, 15: 45_000, 30: 80_000 },
    top_category:     { 7: 15_000, 15: 27_000, 30: 48_000 },
  };
  const selected    = BOOST_OPTIONS.find(o => o.key === type)!;
  const totalXof    = BOOST_DURATION_PRICES[type]?.[days] ?? selected.priceXof;
  const available   = PAYMENT_METHODS.filter(m => m.available);
  const unavailable = PAYMENT_METHODS.filter(m => !m.available);
  const canSubmit   = !!provider && !!phone.trim() && !isPending;

  const handleBoost = () => {
    if (!provider) {
      toast({ title: 'Opérateur requis', description: 'Choisissez votre opérateur mobile money.', variant: 'destructive' });
      return;
    }
    if (!phone.trim()) {
      toast({ title: 'Numéro requis', description: 'Entrez votre numéro mobile money.', variant: 'destructive' });
      return;
    }

    initiateMobileMoney(
      {
        data: {
          listingId:    listing.id,
          provider:     provider as any,
          phone:        phone.trim(),
          // amount sent for schema validation; server derives the authoritative price
          amount:       totalXof,
          returnUrl:    `${window.location.origin}/account?boost_pending=1`,
          featureType:  type as any,
          durationDays: days as any,
        },
      },
      {
        onSuccess: (result) => {
          onBoosted(); // optimistic refresh
          window.location.href = result.redirectUrl;
        },
        onError: (err: any) => {
          const msg = err?.response?.data?.error ?? "Erreur lors de l'initialisation du paiement.";
          toast({ title: 'Erreur', description: msg, variant: 'destructive' });
        },
      },
    );
  };

  return (
    <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent className="max-w-3xl w-full p-0 gap-0 overflow-hidden max-h-[90vh] flex flex-col">

        {/* Header */}
        <DialogHeader className="px-6 pt-6 pb-4 border-b flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-amber-100 flex items-center justify-center flex-shrink-0">
              <Zap className="w-4 h-4 text-amber-600" />
            </div>
            <div>
              <DialogTitle className="text-xl font-bold">Booster l'annonce</DialogTitle>
              <DialogDescription className="line-clamp-1">{listing.title}</DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {/* Scrollable body */}
        <div className="overflow-y-auto flex-1">
          <div className="divide-y divide-border">

            {/* Placement type */}
            <div className="p-6 space-y-3">
              <h3 className="font-semibold">① Type de mise en avant</h3>
              <div className="space-y-2">
                {BOOST_OPTIONS.map(opt => {
                  const Icon = opt.icon;
                  const isSelected = type === opt.key;
                  return (
                    <button key={opt.key} type="button" onClick={() => setType(opt.key)}
                      className={`w-full text-left flex items-start gap-3 p-4 rounded-xl border-2 transition-all ${
                        isSelected ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/40'
                      }`}>
                      <div className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 ${opt.color === 'amber' ? 'bg-amber-100' : 'bg-blue-100'}`}>
                        <Icon className={`w-5 h-5 ${opt.color === 'amber' ? 'text-amber-600' : 'text-blue-600'}`} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`font-semibold ${isSelected ? 'text-primary' : ''}`}>{opt.label}</span>
                          <span className={`text-sm font-bold flex-shrink-0 ${isSelected ? 'text-primary' : 'text-muted-foreground'}`}>
                            {new Intl.NumberFormat('fr-FR').format(opt.priceXof)} FCFA / sem
                          </span>
                        </div>
                        <p className="text-sm text-muted-foreground mt-0.5">{opt.description}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Duration */}
            <div className="p-6 space-y-3">
              <h3 className="font-semibold">② Durée</h3>
              <div className="grid grid-cols-3 gap-3">
                {BOOST_DURATIONS.map(d => (
                  <button key={d} type="button" onClick={() => setDays(d)}
                    className={`flex flex-col items-center py-3 rounded-xl border-2 text-sm font-medium transition-all ${
                      days === d ? 'border-primary bg-primary/5 text-primary' : 'border-border text-muted-foreground hover:border-primary/40'
                    }`}>
                    <span className="text-lg font-bold">{d}</span>
                    <span>jours</span>
                    <span className={`text-xs mt-0.5 ${days === d ? 'text-primary/70' : 'text-muted-foreground'}`}>
                      {new Intl.NumberFormat('fr-FR').format(selected.priceXof * d / 7)} FCFA
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Total summary */}
            <div className="p-6">
              <div className="rounded-xl bg-amber-50 border border-amber-200 px-5 py-4 flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">Total à payer</p>
                  <p className="text-xs text-amber-700 mt-0.5">{selected.label} · {days} jours</p>
                </div>
                <span className="text-2xl font-bold text-amber-700">
                  {new Intl.NumberFormat('fr-FR').format(totalXof)} FCFA
                </span>
              </div>
            </div>

            {/* Payment provider */}
            <div className="p-6 space-y-3">
              <h3 className="font-semibold">③ Opérateur mobile money</h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {available.map(m => (
                  <button key={m.key} type="button"
                    onClick={() => setProvider(m.key)}
                    className={`flex items-center justify-between px-3 py-2.5 rounded-lg border-2 text-sm font-medium transition-all ${
                      provider === m.key
                        ? 'border-primary bg-primary/5 text-primary'
                        : 'border-border text-muted-foreground hover:border-primary/40'
                    }`}>
                    {m.label}
                  </button>
                ))}
                {unavailable.map(m => (
                  <button key={m.key} type="button" disabled
                    className="flex items-center justify-between px-3 py-2.5 rounded-lg border-2 text-sm font-medium border-border bg-muted/30 text-muted-foreground/50 cursor-not-allowed">
                    <span>{m.label}</span>
                    <span className="text-[10px] text-muted-foreground/50 ml-1">Bientôt</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Phone number */}
            <div className="p-6 space-y-3">
              <h3 className="font-semibold">④ Numéro mobile money</h3>
              <Input
                placeholder="+225 07 00 00 00 00"
                value={phone}
                onChange={e => setPhone(e.target.value)}
                className="h-10"
                type="tel"
              />
              <p className="text-sm text-muted-foreground">Le numéro associé à votre compte mobile money.</p>
            </div>

            {/* How it works */}
            <div className="p-6">
              <div className="rounded-xl bg-muted/60 border px-5 py-4 space-y-1.5 text-sm text-muted-foreground">
                <p className="font-semibold text-foreground">Comment ça marche ?</p>
                <p>1. Cliquez sur "Payer" — vous serez redirigé vers la page de paiement sécurisée.</p>
                <p>2. Confirmez le paiement sur votre téléphone.</p>
                <p>3. Le boost s'active automatiquement dès réception du paiement.</p>
              </div>
            </div>

          </div>
        </div>

        {/* Footer — sticky */}
        <div className="px-6 py-4 border-t flex-shrink-0 flex gap-3 bg-card">
          <Button variant="outline" className="flex-1" onClick={onClose} disabled={isPending}>
            Annuler
          </Button>
          <Button
            className="flex-1 bg-amber-500 hover:bg-amber-600 text-white gap-2"
            onClick={handleBoost}
            disabled={!canSubmit}
          >
            {isPending
              ? <><Zap className="w-4 h-4 animate-pulse" />Redirection…</>
              : <><Zap className="w-4 h-4" />Payer {new Intl.NumberFormat('fr-FR').format(totalXof)} FCFA</>}
          </Button>
        </div>

      </DialogContent>
    </Dialog>
  );
}

function StatusBadge({ status }: { status: string }) {
  const cfg = STATUS_CONFIG[status as keyof typeof STATUS_CONFIG] ?? STATUS_CONFIG.pending;
  const Icon = cfg.icon;
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full border ${cfg.className}`}>
      <Icon className="w-3 h-3" />{cfg.label}
    </span>
  );
}

function UserAvatar({ user }: { user: { name?: string | null; phone: string } }) {
  const initials = user.name
    ? user.name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2)
    : user.phone.slice(-2);
  return (
    <div className="w-16 h-16 rounded-full bg-primary flex items-center justify-center text-primary-foreground font-bold text-xl flex-shrink-0">
      {initials}
    </div>
  );
}

// ── Tab: Mes Annonces ──────────────────────────────────────────────────────────
function OfferModal({ listing, onClose, onSaved }: { listing: any; onClose: () => void; onSaved: () => void }) {
  const { toast } = useToast();
  const [newPrice, setNewPrice] = useState<string>(String(listing.price));
  const { mutate: setOffer, isPending } = useSetListingOffer();

  const numericPrice = parseInt(newPrice.replace(/\s/g, ''), 10);
  const isLower   = !isNaN(numericPrice) && numericPrice < listing.price;
  const isHigher  = !isNaN(numericPrice) && numericPrice > (listing.originalPrice ?? listing.price);
  const isValid   = !isNaN(numericPrice) && numericPrice > 0;

  const handleSubmit = () => {
    if (!isValid) {
      toast({ title: 'Prix invalide', variant: 'destructive' });
      return;
    }
    setOffer(
      { id: listing.id, data: { newPrice: numericPrice } },
      {
        onSuccess: () => {
          if (isLower) {
            toast({ title: '🏷️ Offre créée !', description: 'Le nouveau prix est affiché avec le prix barré sur l\'annonce.' });
          } else {
            toast({ title: 'Prix mis à jour', description: 'L\'offre a été retirée, le nouveau prix est affiché.' });
          }
          onSaved();
        },
        onError: () => toast({ title: 'Erreur', variant: 'destructive' }),
      },
    );
  };

  const hasActiveOffer = listing.originalPrice != null;
  const fmt = (n: number) => new Intl.NumberFormat('fr-FR').format(n) + ' FCFA';

  return (
    <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent className="max-w-md w-full">
        <DialogHeader>
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-green-100 flex items-center justify-center flex-shrink-0">
              <Tag className="w-4 h-4 text-green-700" />
            </div>
            <div>
              <DialogTitle className="text-lg font-bold">Créer une offre</DialogTitle>
              <DialogDescription className="line-clamp-1">{listing.title}</DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-4 pt-2">
          {/* Current price state */}
          <div className="rounded-xl bg-muted/60 border px-4 py-3 text-sm space-y-1">
            {hasActiveOffer ? (
              <>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Prix original</span>
                  <span className="line-through text-muted-foreground">{fmt(listing.originalPrice)}</span>
                </div>
                <div className="flex justify-between font-medium">
                  <span>Prix actuel (offre)</span>
                  <span className="text-green-700">{fmt(listing.price)}</span>
                </div>
              </>
            ) : (
              <div className="flex justify-between font-medium">
                <span>Prix actuel</span>
                <span>{fmt(listing.price)}</span>
              </div>
            )}
          </div>

          {/* New price input */}
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Nouveau prix (FCFA)</label>
            <Input
              type="number"
              min={1}
              value={newPrice}
              onChange={e => setNewPrice(e.target.value)}
              className="h-10 text-base"
              placeholder="Ex: 4 500 000"
            />
            {isValid && isLower && (
              <p className="text-xs text-green-700 font-medium flex items-center gap-1">
                <Tag className="w-3 h-3" />
                Le badge "Réduit" et le prix barré apparaîtront instantanément sur l'annonce.
              </p>
            )}
            {isValid && isHigher && (
              <p className="text-xs text-muted-foreground">
                Le prix augmente — l'offre sera retirée et le nouveau prix affiché normalement.
              </p>
            )}
            {isValid && !isLower && !isHigher && numericPrice !== listing.price && (
              <p className="text-xs text-muted-foreground">Le prix ne change pas.</p>
            )}
          </div>

          {hasActiveOffer && (
            <button
              type="button"
              className="w-full text-sm text-muted-foreground hover:text-destructive underline underline-offset-2 text-left"
              onClick={() => {
                setOffer(
                  { id: listing.id, data: { newPrice: listing.originalPrice } },
                  {
                    onSuccess: () => {
                      toast({ title: 'Offre retirée', description: 'Le prix original est rétabli.' });
                      onSaved();
                    },
                    onError: () => toast({ title: 'Erreur', variant: 'destructive' }),
                  },
                );
              }}
              disabled={isPending}
            >
              Retirer l'offre et rétablir le prix original
            </button>
          )}

          <div className="flex gap-3 pt-1">
            <Button variant="outline" className="flex-1" onClick={onClose} disabled={isPending}>
              Annuler
            </Button>
            <Button
              className="flex-1 bg-green-600 hover:bg-green-700 text-white gap-1.5"
              onClick={handleSubmit}
              disabled={!isValid || isPending || numericPrice === listing.price}
            >
              {isPending ? 'Enregistrement…' : isLower ? <><Tag className="w-4 h-4" />Créer l'offre</> : 'Mettre à jour'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ── EditListingModal ──────────────────────────────────────────────────────────
function EditListingModal({
  listing,
  onClose,
  onSaved,
}: {
  listing: any;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const { mutate: updateListing, isPending } = useUpdateListing();

  const [form, setForm] = useState({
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
  const [features, setFeatures] = useState<string[]>(listing.features ?? []);
  const [paymentMethods, setPaymentMethods] = useState<string[]>(listing.paymentMethods ?? []);
  const [done, setDone] = useState(false);

  // Snapshot initial values so we can detect dirty state without extra state
  const initialFormRef       = useRef(form);
  const initialFeaturesRef   = useRef(features);
  const initialPaymentRef    = useRef(paymentMethods);
  // Snapshot the initial existing-photo URL order so removals and reorders are detected
  const initialPhotoUrlsRef  = useRef<string[]>(
    (listing.images ?? []).map((url: string) => url),
  );

  // ── Image management ────────────────────────────────────────────────────
  type PhotoSlot =
    | { kind: 'existing'; url: string }
    | { kind: 'new'; mf: MediaFile };

  const [photos, setPhotos] = useState<PhotoSlot[]>(
    (listing.images ?? []).map((url: string) => ({ kind: 'existing' as const, url })),
  );
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
  const dragIndexRef = useRef<number | null>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const token = localStorage.getItem('automoto_token') ?? '';

  const totalImageCount = photos.length;

  const uploadMedia = useCallback(async (mf: MediaFile, update: (u: Partial<MediaFile>) => void) => {
    update({ status: 'uploading', progress: 10 });
    try {
      // Pass listingId so the file is stored under a listing-scoped path.
      // This lets the server safely verify ownership before deleting removed images.
      const { uploadURL, objectPath } = await requestPresignedUrl(mf.file, token, listing.id);
      update({ progress: 40 });
      await uploadToPresignedUrl(mf.file, uploadURL);
      update({ status: 'done', objectPath, progress: 100 });
    } catch (err: any) {
      update({ status: 'error', error: err.message ?? 'Erreur upload' });
    }
  }, [token, listing.id]);

  const handleImagePick = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (!picked.length) return;
    const slots = MAX_LISTING_IMAGES - totalImageCount;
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
        setPhotos(prev => prev.map(slot =>
          slot.kind === 'new' && slot.mf.id === mf.id
            ? { kind: 'new', mf: { ...slot.mf, ...u } }
            : slot,
        )),
      );
    }
  }, [totalImageCount, uploadMedia]);

  const removePhoto = (index: number) => {
    setPhotos(prev => {
      const slot = prev[index];
      if (slot.kind === 'new') URL.revokeObjectURL(slot.mf.previewUrl);
      return prev.filter((_, i) => i !== index);
    });
  };

  const movePhoto = (from: number, to: number) => {
    if (to < 0 || to >= photos.length) return;
    setPhotos(prev => {
      const next = [...prev];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return next;
    });
  };

  // Drag-and-drop handlers
  const handleDragStart = (e: React.DragEvent, idx: number) => {
    dragIndexRef.current = idx;
    e.dataTransfer.effectAllowed = 'move';
  };
  const handleDragOver = (e: React.DragEvent, idx: number) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setDragOverIdx(idx);
  };
  const handleDragLeave = () => setDragOverIdx(null);
  const handleDrop = (e: React.DragEvent, idx: number) => {
    e.preventDefault();
    setDragOverIdx(null);
    if (dragIndexRef.current === null || dragIndexRef.current === idx) return;
    movePhoto(dragIndexRef.current, idx);
    dragIndexRef.current = null;
  };
  const handleDragEnd = () => {
    dragIndexRef.current = null;
    setDragOverIdx(null);
  };

  const anyUploading = photos.some(s => s.kind === 'new' && (s.mf.status === 'uploading' || s.mf.status === 'pending'));

  // ── Unsaved-changes guard ────────────────────────────────────────────────
  const hasNewPhotos = photos.some(s => s.kind === 'new');
  const formTouched  =
    JSON.stringify(form)           !== JSON.stringify(initialFormRef.current)     ||
    JSON.stringify(features)       !== JSON.stringify(initialFeaturesRef.current) ||
    JSON.stringify(paymentMethods) !== JSON.stringify(initialPaymentRef.current);
  // Detect existing-photo removals or reorders by comparing current URL sequence
  const currentExistingUrls = photos.filter(s => s.kind === 'existing').map(s => s.url);
  const photosEdited = JSON.stringify(currentExistingUrls) !== JSON.stringify(initialPhotoUrlsRef.current);
  const shouldWarn = anyUploading || hasNewPhotos || formTouched || photosEdited;

  // Attach a beforeunload handler whenever there are unsaved changes so the
  // browser shows its native "Leave site?" dialog if the user refreshes or
  // closes the tab mid-edit.
  useEffect(() => {
    if (!shouldWarn) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      // Setting returnValue is required for Chrome / older browsers
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [shouldWarn]);
  // ─────────────────────────────────────────────────────────────────────────

  const toggleFeature = (key: string) =>
    setFeatures(f => f.includes(key) ? f.filter(x => x !== key) : [...f, key]);
  const togglePayment = (key: string) =>
    setPaymentMethods(f => f.includes(key) ? f.filter(x => x !== key) : [...f, key]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (anyUploading) {
      toast({ title: 'Upload en cours', description: 'Attendez la fin des uploads avant de sauvegarder.', variant: 'destructive' });
      return;
    }
    const finalImages = photos
      .filter(s =>
        s.kind === 'existing' ||
        (s.kind === 'new' && s.mf.status === 'done' && s.mf.objectPath),
      )
      .map(s => s.kind === 'existing' ? s.url : `/api/storage${s.mf.objectPath!}`);

    updateListing(
      {
        listingId: listing.id,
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
          images:      finalImages,
        },
      },
      {
        onSuccess: () => {
          setDone(true);
          toast({ title: 'Annonce mise à jour', description: 'Votre annonce est en cours d\'examen. Elle sera publiée après validation par notre équipe.' });
          onSaved();
        },
        onError: () => toast({ title: 'Erreur', description: 'Impossible de modifier l\'annonce.', variant: 'destructive' }),
      },
    );
  };

  const handleDialogClose = () => {
    if (shouldWarn && !window.confirm('Vous avez des modifications non sauvegardées. Quitter quand même ?')) return;
    onClose();
  };

  return (
    <Dialog open onOpenChange={(o) => { if (!o) handleDialogClose(); }}>
      <DialogContent className="max-w-2xl max-h-[90vh] flex flex-col p-0 gap-0">
        <DialogHeader className="px-6 pt-6 pb-4 flex-shrink-0 border-b">
          <DialogTitle className="text-lg font-semibold flex items-center gap-2">
            <Pencil className="w-4 h-4" />Modifier l'annonce
          </DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground">
            Toute modification entraîne une nouvelle validation par notre équipe avant republication.
          </DialogDescription>
        </DialogHeader>

        {done ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-4 px-6 py-12 text-center">
            <div className="w-14 h-14 rounded-full bg-amber-100 flex items-center justify-center">
              <Clock className="w-7 h-7 text-amber-600" />
            </div>
            <div>
              <p className="text-base font-semibold">Modification soumise avec succès</p>
              <p className="text-sm text-muted-foreground mt-1">Votre annonce est en cours d'examen par notre équipe. Vous recevrez une notification dès sa publication.</p>
            </div>
            <Button onClick={onClose}>Fermer</Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
            <div className="flex-1 overflow-y-auto">

              {/* ── Photos ── */}
              <div className="p-6 space-y-3 border-b">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">Photos</h3>
                  <span className="text-xs text-muted-foreground">{totalImageCount}/{MAX_LISTING_IMAGES}</span>
                </div>

                {totalImageCount === 0 && (
                  <p className="text-sm text-muted-foreground">Aucune photo. Ajoutez jusqu'à {MAX_LISTING_IMAGES} photos.</p>
                )}

                {photos.length > 1 && (
                  <p className="text-xs text-muted-foreground flex items-center gap-1">
                    <GripVertical className="w-3 h-3 flex-shrink-0" />
                    Glissez-déposez pour réorganiser · La 1ère photo sera la photo principale.
                  </p>
                )}

                <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                  {photos.map((slot, idx) => {
                    const previewUrl = slot.kind === 'existing' ? slot.url : slot.mf.previewUrl;
                    const isUploading = slot.kind === 'new' && (slot.mf.status === 'uploading' || slot.mf.status === 'pending');
                    const isError = slot.kind === 'new' && slot.mf.status === 'error';
                    const progress = slot.kind === 'new' ? slot.mf.progress : 100;
                    const isFirst = idx === 0;
                    const isDragTarget = dragOverIdx === idx;

                    return (
                      <div
                        key={slot.kind === 'existing' ? slot.url : slot.mf.id}
                        draggable
                        onDragStart={e => handleDragStart(e, idx)}
                        onDragOver={e => handleDragOver(e, idx)}
                        onDragLeave={handleDragLeave}
                        onDrop={e => handleDrop(e, idx)}
                        onDragEnd={handleDragEnd}
                        className={`relative aspect-square rounded-lg overflow-hidden bg-muted group border-2 cursor-grab active:cursor-grabbing transition-all
                          ${isFirst ? 'border-primary' : 'border-border'}
                          ${isDragTarget ? 'ring-2 ring-primary ring-offset-1 scale-105' : ''}
                        `}
                      >
                        <img src={previewUrl} alt="" className="w-full h-full object-cover pointer-events-none" />

                        {/* Upload overlay */}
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

                        {/* "Principale" label on first image */}
                        {isFirst && photos.length > 1 && !isUploading && (
                          <span className="absolute bottom-0 left-0 right-0 text-center text-[9px] font-semibold bg-primary/80 text-white py-0.5 leading-tight">
                            Principale
                          </span>
                        )}

                        {/* Remove button */}
                        <button
                          type="button"
                          onClick={() => removePhoto(idx)}
                          className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-black/60 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity hover:bg-red-600 z-10"
                        >
                          <X className="w-3 h-3" />
                        </button>

                        {/* Arrow reorder buttons — always visible on touch, hover on desktop */}
                        {photos.length > 1 && !isUploading && (
                          <div className="absolute bottom-0 left-0 right-0 flex justify-between px-0.5 pb-0.5 opacity-0 group-hover:opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity z-10"
                            style={{ bottom: isFirst && photos.length > 1 ? '1rem' : undefined }}>
                            <button
                              type="button"
                              onClick={() => movePhoto(idx, idx - 1)}
                              disabled={idx === 0}
                              className="w-5 h-5 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-black/80 disabled:opacity-30 disabled:cursor-not-allowed"
                              title="Déplacer à gauche"
                            >
                              <ChevronLeft className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => movePhoto(idx, idx + 1)}
                              disabled={idx === photos.length - 1}
                              className="w-5 h-5 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-black/80 disabled:opacity-30 disabled:cursor-not-allowed"
                              title="Déplacer à droite"
                            >
                              <ChevronRight className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {/* Add photo button */}
                  {totalImageCount < MAX_LISTING_IMAGES && (
                    <button
                      type="button"
                      onClick={() => imageInputRef.current?.click()}
                      className="aspect-square rounded-lg border-2 border-dashed border-border hover:border-primary/50 flex flex-col items-center justify-center gap-1 text-muted-foreground hover:text-primary transition-colors"
                    >
                      <ImagePlus className="w-5 h-5" />
                      <span className="text-xs">Ajouter</span>
                    </button>
                  )}
                </div>
                <input ref={imageInputRef} type="file" accept="image/*" multiple className="hidden" onChange={handleImagePick} />
                {anyUploading && (
                  <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                    <Loader2 className="w-3 h-3 animate-spin" />Upload en cours…
                  </p>
                )}
              </div>

              {/* ── Champs principaux ── */}
              <div className="p-6 space-y-4 border-b">
                <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">Informations principales</h3>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium">Type de véhicule *</label>
                    <Select value={form.vehicleType} onValueChange={v => setForm(f => ({ ...f, vehicleType: v }))}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="car">Voiture</SelectItem>
                        <SelectItem value="van">Fourgon / Van</SelectItem>
                        <SelectItem value="motorbike">Moto</SelectItem>
                        <SelectItem value="ev">Véhicule électrique</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium">État *</label>
                    <Select value={form.condition} onValueChange={v => setForm(f => ({ ...f, condition: v }))}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="used">Occasion</SelectItem>
                        <SelectItem value="new">Neuf</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  {form.vehicleType !== 'ev' && (
                    <div className="space-y-1.5">
                      <label className="text-sm font-medium">Carburant *</label>
                      <Select value={form.fuelType} onValueChange={v => setForm(f => ({ ...f, fuelType: v }))}>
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
                    <Select value={form.make} onValueChange={v => setForm(f => ({ ...f, make: v, model: '', engineSize: '' }))}>
                      <SelectTrigger><SelectValue placeholder="Sélectionner" /></SelectTrigger>
                      <SelectContent className="max-h-60">
                        {MAKES.map(m => <SelectItem key={m} value={m}>{m}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium">Modèle *</label>
                    {form.make && modelsForMake(form.make).length > 0 ? (
                      <Select value={form.model} onValueChange={v => setForm(f => ({ ...f, model: v, engineSize: '' }))}>
                        <SelectTrigger><SelectValue placeholder="Sélectionner" /></SelectTrigger>
                        <SelectContent className="max-h-60">
                          {modelsForMake(form.make).map(m => <SelectItem key={m} value={m}>{m}</SelectItem>)}
                          <SelectItem value="Autre">Autre</SelectItem>
                        </SelectContent>
                      </Select>
                    ) : (
                      <Input required value={form.model} onChange={e => setForm(f => ({ ...f, model: e.target.value, engineSize: '' }))} placeholder={form.make ? 'Saisir le modèle' : 'Choisir la marque d\'abord'} disabled={!form.make} />
                    )}
                  </div>
                  {(() => {
                    const engines = enginesForModel(form.make, form.model);
                    return engines.length > 0 ? (
                      <div className="space-y-1.5">
                        <label className="text-sm font-medium">Motorisation</label>
                        <Select value={form.engineSize} onValueChange={v => setForm(f => ({ ...f, engineSize: v }))}>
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
                    <Input required type="number" min="1900" max={new Date().getFullYear() + 1} value={form.year} onChange={e => setForm(f => ({ ...f, year: e.target.value }))} />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium">Kilométrage (km)</label>
                    <Input type="number" min="0" value={form.mileage} onChange={e => setForm(f => ({ ...f, mileage: e.target.value }))} placeholder="Ex: 45 000" />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium">Prix affiché (FCFA) *</label>
                    <Input required type="number" min="0" value={form.price} onChange={e => setForm(f => ({ ...f, price: e.target.value }))} placeholder="Ex: 7 500 000" />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium">Prix minimum accepté (FCFA)</label>
                    <Input type="number" min="0" value={form.minPrice} onChange={e => setForm(f => ({ ...f, minPrice: e.target.value }))} placeholder="Ex: 6 500 000" />
                    <p className="text-[11px] text-muted-foreground">Confidentiel — visible uniquement par vous.</p>
                  </div>
                  <div className="col-span-2 space-y-1.5">
                    <label className="text-sm font-medium">Localisation du véhicule *</label>
                    <LocationPicker
                      required
                      value={form.location}
                      onChange={loc => setForm(f => ({ ...f, location: loc }))}
                    />
                  </div>
                  <div className="col-span-2 space-y-1.5">
                    <label className="text-sm font-medium">Description</label>
                    <Textarea rows={3} value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} placeholder="Équipements, historique, état général…" />
                  </div>
                  <div className="col-span-2 space-y-2">
                    <label className="text-sm font-medium">Documents du véhicule</label>
                    {([
                      { key: 'carte_grise', label: 'Carte grise présente et en règle' },
                      { key: 'vignette', label: 'Vignette présente et en date' },
                    ] as const).map(doc => (
                      <label key={doc.key} className="flex items-center gap-2.5 cursor-pointer group" onClick={() => toggleFeature(doc.key)}>
                        <div className={`w-4 h-4 rounded border-2 flex-shrink-0 flex items-center justify-center transition-colors ${features.includes(doc.key) ? 'bg-primary border-primary' : 'border-border group-hover:border-primary/50'}`}>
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

              {/* ── Options & équipements ── */}
              <div className="p-6 space-y-4 border-b">
                <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">Options &amp; équipements</h3>
                {VEHICLE_OPTIONS.map(group => (
                  <div key={group.group} className="space-y-2">
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">{group.group}</p>
                    <div className="grid grid-cols-2 gap-x-4 gap-y-2">
                      {group.options.map(opt => (
                        <label key={opt.key} className="flex items-center gap-2.5 cursor-pointer group" onClick={() => toggleFeature(opt.key)}>
                          <div className={`w-4 h-4 rounded border-2 flex-shrink-0 flex items-center justify-center transition-colors ${features.includes(opt.key) ? 'bg-primary border-primary' : 'border-border group-hover:border-primary/50'}`}>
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

              {/* ── Modes de paiement ── */}
              <div className="p-6 space-y-3">
                <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">Modes de paiement acceptés</h3>
                <div className="flex flex-wrap gap-2">
                  {PAYMENT_METHODS.map(method => {
                    const selected = paymentMethods.includes(method.key);
                    const soon = !method.available;
                    return (
                      <button key={method.key} type="button" disabled={soon}
                        onClick={() => !soon && togglePayment(method.key)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-medium transition-all ${soon ? 'border-border/40 text-muted-foreground/40 cursor-not-allowed' : selected ? 'border-primary bg-primary/8 text-primary' : 'border-border text-muted-foreground hover:border-primary/50 hover:text-foreground'}`}
                      >
                        {selected && !soon && (
                          <svg className="w-2.5 h-2.5 flex-shrink-0" fill="none" viewBox="0 0 10 8">
                            <path d="M1 4l3 3 5-6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
                          </svg>
                        )}
                        {method.label}{soon && ' (bientôt)'}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* ── Footer ── */}
            <div className="flex gap-3 px-6 py-4 border-t flex-shrink-0">
              <Button type="button" variant="outline" className="flex-1" onClick={onClose} disabled={isPending}>Annuler</Button>
              <Button type="submit" className="flex-1" disabled={isPending || anyUploading}>
                {isPending ? 'Enregistrement…' : anyUploading ? <><Loader2 className="w-4 h-4 mr-1.5 animate-spin" />Upload…</> : <><Pencil className="w-4 h-4 mr-1.5" />Enregistrer les modifications</>}
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function MesAnnonces() {
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const { data, isLoading, refetch } = useGetMyListings({ params: { status: statusFilter as any, limit: 50 } });
  const { mutate: deleteListing } = useDeleteListing();
  const { mutate: markAsSold } = useMarkListingAsSold();

  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const [renewListing, setRenewListing] = useState<any | null>(null);
  const [boostListing, setBoostListing] = useState<any | null>(null);
  const [offerListing, setOfferListing] = useState<any | null>(null);
  const [editListing, setEditListing] = useState<any | null>(null);
  const { openSellModal } = useSellModal();

  const handleDelete = (id: number, title: string) => {
    if (!confirm(`⚠️ Supprimer "${title}" ?\n\nCette action est définitive et irréversible. L'annonce sera supprimée immédiatement et ne pourra pas être récupérée.`)) return;
    deleteListing({ listingId: id }, {
      onSuccess: () => { refetch(); toast({ title: 'Annonce supprimée' }); },
      onError: () => toast({ title: 'Erreur', variant: 'destructive' }),
    });
  };

  const handleMarkSold = (id: number, title: string) => {
    if (!confirm(`Marquer "${title}" comme vendu ?\n\nL'annonce sera retirée des résultats de recherche.`)) return;
    markAsSold({ listingId: id }, {
      onSuccess: () => { refetch(); toast({ title: 'Annonce marquée vendue', description: 'Félicitations pour votre vente !' }); },
      onError: () => toast({ title: 'Erreur', variant: 'destructive', description: 'Impossible de marquer cette annonce.' }),
    });
  };

  const handleConfirmAvailable = async (id: number) => {
    const token = localStorage.getItem('automoto_token') ?? '';
    try {
      await fetch(`/api/listings/${id}/confirm-available`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      refetch();
      toast({ title: 'Disponibilité confirmée', description: 'Merci, votre annonce reste en ligne.' });
    } catch {
      toast({ title: 'Erreur', variant: 'destructive' });
    }
  };

  const filters = [
    { key: 'all',      label: 'Toutes' },
    { key: 'live',     label: 'En ligne' },
    { key: 'pending',  label: 'En attente' },
    { key: 'rejected', label: 'Rejetées' },
    { key: 'expired',  label: 'Expirées' },
    { key: 'sold',     label: 'Vendues' },
  ];

  return (
    <div>
      {renewListing && (
        <RenewModal
          listing={renewListing}
          onClose={() => setRenewListing(null)}
          onRenewed={() => refetch()}
        />
      )}
      {boostListing && (
        <BoostModal
          listing={boostListing}
          onClose={() => setBoostListing(null)}
          onBoosted={() => refetch()}
        />
      )}
      {offerListing && (
        <OfferModal
          listing={offerListing}
          onClose={() => setOfferListing(null)}
          onSaved={() => { refetch(); setOfferListing(null); }}
        />
      )}
      {editListing && (
        <EditListingModal
          listing={editListing}
          onClose={() => setEditListing(null)}
          onSaved={() => { refetch(); setEditListing(null); }}
        />
      )}
      <div className="flex items-center justify-between mb-6">
        <div className="flex gap-2 flex-wrap">
          {filters.map(f => (
            <button
              key={f.key}
              onClick={() => setStatusFilter(f.key)}
              className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors border ${
                statusFilter === f.key
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'bg-background text-muted-foreground border-border hover:border-primary/50'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <Button size="sm" className="bg-accent text-accent-foreground hover:bg-accent/90 hidden sm:flex" onClick={openSellModal}>
          <Plus className="w-4 h-4 mr-1.5" />Nouvelle annonce
        </Button>
      </div>

      {isLoading ? (
        <div className="space-y-3">
          {[1,2,3].map(i => <Skeleton key={i} className="h-24 w-full rounded-xl" />)}
        </div>
      ) : !data?.items?.length ? (
        <div className="text-center py-16 border-2 border-dashed border-border rounded-2xl">
          <div className="w-14 h-14 rounded-full bg-muted flex items-center justify-center mx-auto mb-4">
            <Plus className="w-6 h-6 text-muted-foreground" />
          </div>
          <p className="text-muted-foreground font-medium mb-4">Vous n'avez pas encore d'annonces</p>
          <Button className="bg-accent text-accent-foreground hover:bg-accent/90" onClick={openSellModal}>
            Déposer ma première annonce
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          {data.items.map((listing: any) => (
            <div key={listing.id} className="flex gap-4 bg-card border border-border rounded-xl p-4 hover:border-primary/30 transition-colors">
              <img
                src={listing.images?.[0] || 'https://placehold.co/120x80/eeeeee/aaaaaa?text=Photo'}
                alt={listing.title}
                className="w-24 h-16 object-cover rounded-lg flex-shrink-0"
              />
              <div className="flex-1 min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-foreground truncate">{listing.title}</p>
                    <PriceDisplay price={listing.price} className="text-sm mt-0.5" />
                  </div>
                  <div className="flex flex-col items-end gap-1 flex-shrink-0">
                    <StatusBadge status={listing.status} />
                    {listing.status === 'live' && <ExpiryInfo expiresAt={listing.expiresAt} />}
                  </div>
                </div>
                {listing.rejectionReason && (
                  <p className="text-xs text-red-600 mt-1 line-clamp-1">Motif : {listing.rejectionReason}</p>
                )}
                {listing.availabilityCheckSentAt && listing.status === 'live' && (
                  <div className="mt-2 flex items-center gap-2 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 flex-shrink-0" />
                    <p className="text-xs text-amber-800 font-medium flex-1">Ce véhicule est-il toujours à vendre ?</p>
                    <button
                      onClick={() => handleConfirmAvailable(listing.id)}
                      className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 px-2 py-0.5 rounded bg-emerald-100 hover:bg-emerald-200 transition-colors"
                    >
                      Oui
                    </button>
                    <button
                      onClick={() => handleDelete(listing.id, listing.title)}
                      className="text-xs font-semibold text-red-600 hover:text-red-700 px-2 py-0.5 rounded bg-red-50 hover:bg-red-100 transition-colors"
                    >
                      Retirer
                    </button>
                  </div>
                )}
                <div className="flex items-center gap-3 mt-2 flex-wrap">
                  <span className="flex items-center gap-1 text-xs text-muted-foreground">
                    <Eye className="w-3 h-3" />{listing.views} vues
                  </span>
                  <span className="flex items-center gap-1 text-xs text-muted-foreground">
                    <MapPin className="w-3 h-3" />{listing.location}
                  </span>
                  {listing.status === 'live' && listing.isFeatured && listing.featuredUntil && new Date(listing.featuredUntil) > new Date() && (
                    <span className="flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 font-semibold border border-amber-200">
                      <Star className="w-3 h-3" />À la une
                    </span>
                  )}
                  {listing.status === 'live' && listing.isTopCategory && listing.featuredUntil && new Date(listing.featuredUntil) > new Date() && (
                    <span className="flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 font-semibold border border-blue-200">
                      <TrendingUp className="w-3 h-3" />Top catégorie
                    </span>
                  )}
                </div>
              </div>
              <div className="flex flex-col gap-2 flex-shrink-0">
                {listing.status === 'live' && (
                  <>
                    <Button size="sm"
                      className="h-8 bg-amber-500 hover:bg-amber-600 text-white text-xs px-2.5 gap-1"
                      onClick={() => setBoostListing(listing)}>
                      <Zap className="w-3 h-3" />Booster
                    </Button>
                    <Button size="sm" variant="outline"
                      className="h-8 text-xs px-2.5 gap-1 border-green-600/60 text-green-700 hover:bg-green-50"
                      onClick={() => setOfferListing(listing)}>
                      <Tag className="w-3 h-3" />Offre
                    </Button>
                    <Button size="sm" variant="outline"
                      className="h-8 text-xs px-2.5 gap-1 border-primary/40 text-primary hover:bg-primary/5"
                      onClick={() => setRenewListing(listing)}>
                      <RefreshCw className="w-3 h-3" />Prolonger
                    </Button>
                    <Button size="sm" variant="outline"
                      className="h-8 text-xs px-2.5 gap-1 border-blue-600/40 text-blue-700 hover:bg-blue-50"
                      onClick={() => handleMarkSold(listing.id, listing.title)}>
                      <CheckCircle className="w-3 h-3" />Vendu
                    </Button>
                  </>
                )}
                {/* Modifier button — available for live, pending, and rejected listings */}
                {(listing.status === 'live' || listing.status === 'pending' || listing.status === 'rejected') && (
                  <Button size="sm" variant="outline"
                    className="h-8 text-xs px-2.5 gap-1"
                    onClick={() => setEditListing(listing)}>
                    <Pencil className="w-3 h-3" />Modifier
                  </Button>
                )}
                {listing.status === 'expired' && (
                  <Button size="sm" className="h-8 bg-accent text-accent-foreground hover:bg-accent/90 text-xs px-2.5 gap-1"
                    onClick={() => setRenewListing(listing)}>
                    <RefreshCw className="w-3 h-3" />Renouveler
                  </Button>
                )}
                {listing.status === 'live' && (
                  <Button size="sm" variant="outline"
                    className="h-8 text-xs px-2.5 gap-1"
                    onClick={() => setLocation(`/listings/${listing.id}`)}>
                    <Eye className="w-3 h-3" />Voir
                  </Button>
                )}
                {listing.status !== 'sold' && (
                  <Button size="sm" variant="outline"
                    className="h-8 text-xs px-2.5 gap-1 border-destructive/40 text-destructive hover:bg-destructive/5"
                    onClick={() => handleDelete(listing.id, listing.title)}>
                    <Trash2 className="w-3 h-3" />Supprimer
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Mobile CTA */}
      <div className="sm:hidden mt-6">
        <Button className="w-full bg-accent text-accent-foreground hover:bg-accent/90" onClick={openSellModal}>
          <Plus className="w-4 h-4 mr-2" />Nouvelle annonce
        </Button>
      </div>
    </div>
  );
}

// ── Tab: Mes Favoris ──────────────────────────────────────────────────────────
function MesFavoris() {
  const { data: saved, isLoading } = useGetSavedListings();
  const { mutate: unsave } = useUnsaveListing();
  const { toast } = useToast();

  const handleUnsave = (listingId: number) => {
    unsave(listingId, {
      onSuccess: () => toast({ title: 'Retiré des favoris' }),
    });
  };

  if (isLoading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {[1,2,3,4].map(i => <Skeleton key={i} className="h-64 rounded-xl" />)}
      </div>
    );
  }

  if (!saved?.length) {
    return (
      <div className="text-center py-16 border-2 border-dashed border-border rounded-2xl">
        <div className="w-14 h-14 rounded-full bg-muted flex items-center justify-center mx-auto mb-4">
          <Heart className="w-6 h-6 text-muted-foreground" />
        </div>
        <p className="text-muted-foreground font-medium mb-1">Aucun favori pour l'instant</p>
        <p className="text-sm text-muted-foreground mb-4">Sauvegardez des annonces en cliquant sur le cœur</p>
        <Button asChild variant="outline">
          <Link href="/listings">Parcourir les annonces</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      {saved.map((item) => (
        <div key={item.id} className="relative">
          <ListingCard listing={item.listing as any} />
          <button
            onClick={() => handleUnsave(item.listingId)}
            className="absolute top-3 right-3 z-10 w-8 h-8 rounded-full bg-background/90 backdrop-blur-sm flex items-center justify-center hover:bg-background transition-colors shadow-sm"
            title="Retirer des favoris"
          >
            <Heart className="w-4 h-4 fill-red-500 text-red-500" />
          </button>
        </div>
      ))}
    </div>
  );
}

// ── Tab: Paramètres ───────────────────────────────────────────────────────────
function Parametres() {
  const { user, logout } = useAuth();
  const [, setLocation] = useLocation();
  const { mutate: updateMe, isPending } = useUpdateMe();
  const { toast } = useToast();
  const [name, setName] = useState(user?.name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    updateMe(
      { data: { name: name || undefined, email: email || undefined } },
      {
        onSuccess: () => toast({ title: 'Profil mis à jour ✓' }),
        onError: () => toast({ title: 'Erreur', variant: 'destructive' }),
      },
    );
  };

  const handleLogout = () => {
    logout();
    setLocation('/');
  };

  return (
    <div className="max-w-md space-y-8">
      <form onSubmit={handleSave} className="space-y-5">
        <div className="space-y-1.5">
          <Label htmlFor="phone">Numéro WhatsApp</Label>
          <Input id="phone" value={user?.phone ?? ''} disabled className="bg-muted" />
          <p className="text-xs text-muted-foreground">Le numéro ne peut pas être modifié</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="name">Nom complet</Label>
          <Input
            id="name"
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder="Votre nom"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="email">Email (facultatif)</Label>
          <Input
            id="email"
            type="email"
            value={email}
            onChange={e => setEmail(e.target.value)}
            placeholder="votre@email.com"
          />
        </div>
        <Button type="submit" disabled={isPending} className="w-full bg-primary hover:bg-primary/90">
          {isPending ? 'Enregistrement…' : 'Sauvegarder les modifications'}
        </Button>
      </form>

      <div className="border-t pt-6 space-y-3">
        <p className="text-sm font-medium text-foreground">Espace professionnel</p>
        <button
          onClick={() => setLocation('/dealer/register')}
          className="w-full flex items-center justify-between p-4 bg-accent/5 border border-accent/20 rounded-xl hover:bg-accent/10 transition-colors"
        >
          <div className="flex items-center gap-3">
            <Building2 className="w-5 h-5 text-accent" />
            <div className="text-left">
              <p className="text-sm font-medium text-foreground">Devenir concessionnaire</p>
              <p className="text-xs text-muted-foreground">Ouvrez votre espace professionnel</p>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-muted-foreground" />
        </button>
      </div>

      <div className="border-t pt-6">
        <button
          onClick={handleLogout}
          className="flex items-center gap-2 text-destructive hover:text-destructive/80 transition-colors text-sm font-medium"
        >
          <LogOut className="w-4 h-4" />
          Se déconnecter
        </button>
      </div>
    </div>
  );
}

// ── Main AccountPage ──────────────────────────────────────────────────────────
export default function AccountPage() {
  const { user } = useAuth();
  const { openSellModal } = useSellModal();
  const [activeTab, setActiveTab] = useState<Tab>('annonces');
  const { toast } = useToast();

  // Show a toast when the user returns from the CinetPay payment page
  React.useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has('boost_pending')) {
      toast({
        title: '⏳ Paiement en cours de vérification',
        description: 'Votre boost sera activé automatiquement dès que le paiement sera confirmé.',
        duration: 8000,
      });
      // Clean the query param without a page reload
      const clean = window.location.pathname;
      window.history.replaceState({}, '', clean);
    }
  }, []);  // eslint-disable-line react-hooks/exhaustive-deps
  const { data: myListings } = useGetMyListings({ params: { status: 'all' as any, limit: 1 } });
  const { data: saved } = useGetSavedListings();

  const tabs: { key: Tab; label: string; icon: React.ElementType; count?: number }[] = [
    { key: 'annonces', label: 'Mes annonces', icon: Edit3, count: myListings?.total },
    { key: 'favoris',  label: 'Mes favoris',  icon: Heart,  count: saved?.length },
    { key: 'parametres', label: 'Paramètres', icon: Settings },
  ];

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-4xl mx-auto px-4 py-8">

        {/* Profile header */}
        <div className="flex items-center gap-5 mb-8 p-6 bg-card border border-border rounded-2xl">
          <UserAvatar user={user!} />
          <div className="flex-1 min-w-0">
            <h1 className="text-xl font-bold text-foreground">
              {user?.name || 'Mon compte'}
            </h1>
            <p className="text-muted-foreground text-sm">{user?.phone}</p>
            {user?.email && <p className="text-muted-foreground text-sm">{user.email}</p>}
          </div>
          <Button size="sm" className="hidden sm:flex bg-accent text-accent-foreground hover:bg-accent/90" onClick={openSellModal}>
            <Plus className="w-4 h-4 mr-1.5" />Déposer une annonce
          </Button>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 border-b border-border mb-8 overflow-x-auto">
          {tabs.map(tab => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-2 px-4 py-3 text-sm font-medium whitespace-nowrap border-b-2 transition-colors -mb-px ${
                  activeTab === tab.key
                    ? 'border-primary text-primary'
                    : 'border-transparent text-muted-foreground hover:text-foreground'
                }`}
              >
                <Icon className="w-4 h-4" />
                {tab.label}
                {tab.count !== undefined && tab.count > 0 && (
                  <span className={`text-xs px-1.5 py-0.5 rounded-full font-semibold ${
                    activeTab === tab.key ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground'
                  }`}>
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Tab content */}
        {activeTab === 'annonces' && <MesAnnonces />}
        {activeTab === 'favoris' && <MesFavoris />}
        {activeTab === 'parametres' && <Parametres />}
      </div>
    </div>
  );
}

const MAX_LISTING_IMAGES = 10;

async function requestPresignedUrl(file: File, token: string, listingId?: number) {
  const res = await fetch('/api/storage/uploads/request-url', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      name: file.name,
      size: file.size,
      contentType: file.type || 'application/octet-stream',
      ...(listingId !== undefined ? { listingId } : {}),
    }),
  });
  if (!res.ok) throw new Error("Impossible d'obtenir l'URL d'upload");
  return res.json() as Promise<{ uploadURL: string; objectPath: string }>;
}

interface MediaFile {
  id: string;
  file: File;
  previewUrl: string;
  objectPath: string | null;
  status: 'pending' | 'uploading' | 'done' | 'error';
  progress: number;
  error?: string;
}

async function uploadToPresignedUrl(file: File, uploadURL: string) {
  const res = await fetch(uploadURL, {
    method: 'PUT',
    body: file,
    headers: { 'Content-Type': file.type || 'application/octet-stream' },
  });
  if (!res.ok) throw new Error("Échec de l'upload");
}
