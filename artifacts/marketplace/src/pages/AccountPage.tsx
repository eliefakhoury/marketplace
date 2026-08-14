import { Link, useLocation, useSearch } from 'wouter';
import { useAuth } from '@/hooks/useAuth';
import { MAKES, modelsForMake } from '@/data/vehicleData';
import LocationPicker from '@/components/LocationPicker';
import { enginesForModel } from '@/data/vehicleEngines';
import { VEHICLE_OPTIONS } from '@/data/vehicleOptions';
import React, { useState, useRef, useCallback, useEffect, useImperativeHandle } from 'react';
import { useQueryClient, useQuery } from '@tanstack/react-query';
import { useGetMyListings, useDeleteListing, useMarkListingAsSold, useUpdateMe, useRenewListing, useGetListingFees, useSetListingOffer, useRespondDealerOffer, useGetDealerOffers, useGetMyDealerOffers, useGetConversations, useGetMyDealer, useGetMyPayments, useUnblockUser, RenewListingBodyDurationDays, customFetch, useGetDealerStats, useGetDealerListings } from '@workspace/api-client-react';
import { DealerListingsManager, DealerRendezVous, DealerLeads, DealerCallbackLeads } from './DealerDashboardPage';
import { useGetSavedListings, useUnsaveListing, useUpdateSaveFolder } from '@/hooks/useSavedListings';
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
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Switch } from '@/components/ui/switch';
import {
  User, Heart, Settings, Plus, Trash2, Edit3, Eye, CalendarCheck,
  Clock, CheckCircle, CheckCircle2, XCircle, Building2, ChevronLeft, ChevronRight, LogOut, MapPin, RefreshCw, AlertTriangle,
  Zap, Star, TrendingUp, Tag, Pencil, Info, Loader2, ImagePlus, X, AlertCircle, GripVertical, Camera,
  ChevronDown, ChevronUp, CheckCheck, Ban, MessageSquare, FileText, Shield, ShieldCheck, ScanFace, CreditCard, Upload,
  Newspaper, BookOpen, LayoutDashboard, Bell, MessageCircle, Share2, PhoneCall, FolderPlus, Folder, FolderOpen, ArrowUp, BarChart2,
  Eye, CheckCircle, Clock, Store, CheckCircle2, TrendingUp, Heart, MapPin, Car, Download, Phone,
  Gift, Copy, Users, Pause, CheckSquare, Square, Check,
} from 'lucide-react';

type Tab = 'tableau-de-bord' | 'annonces' | 'encheres' | 'favoris' | 'offres' | 'parametres' | 'documentation' | 'rendez-vous' | 'paiements' | 'conciergerie' | 'alertes' | 'notifications' | 'messages' | 'avis' | 'leads' | 'statistiques';

// ── MesPaiements ─────────────────────────────────────────────────────────────
function MesPaiements() {
  const { data: payments, isLoading, isError } = useGetMyPayments();
  const TYPE_LABELS: Record<string, string> = {
    listing_fee:      'Publication d\'annonce',
    sponsored_banner: 'Boost · À la une',
    top_category:     'Boost · Top catégorie',
    both_boosts:      'Boost · À la une + Top catégorie',
    inspection_fee:   'Contrôle mécanique',
    premium:          'Premium',
    conciergerie:     'Service conciergerie',
    concierge_fee:    'Service conciergerie',
    delivery_fee:     'Livraison',
    transfer_fee:     'Transfert de propriété',
    renewal:          'Renouvellement d\'annonce',
  };
  const STATUS_CFG: Record<string, { label: string; cls: string }> = {
    completed: { label: 'Réussi',    cls: 'bg-green-100 text-green-700' },
    pending:   { label: 'En cours',  cls: 'bg-amber-100 text-amber-700' },
    failed:    { label: 'Échoué',    cls: 'bg-red-100 text-red-700'     },
    cancelled: { label: 'Annulé',    cls: 'bg-slate-100 text-slate-600' },
  };

  if (isLoading) return (
    <div className="flex justify-center py-16">
      <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
    </div>
  );
  if (isError) return (
    <div className="py-12 text-center text-destructive">Impossible de charger l'historique.</div>
  );
  if (!payments || payments.length === 0) return (
    <div className="py-16 text-center space-y-3">
      <CreditCard className="w-10 h-10 text-muted-foreground mx-auto" />
      <p className="font-semibold">Aucun paiement pour l'instant</p>
      <p className="text-sm text-muted-foreground">Vos paiements apparaîtront ici après votre première publication d'annonce.</p>
    </div>
  );

  const totalSpent = payments
    .filter((p: any) => p.status === 'completed')
    .reduce((acc: number, p: any) => acc + (p.amount ?? 0), 0);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold">Historique des paiements</h2>
        {totalSpent > 0 && (
          <div className="text-right">
            <p className="text-xs text-muted-foreground">Total dépensé</p>
            <p className="text-sm font-bold">{new Intl.NumberFormat('fr-FR').format(totalSpent)}&nbsp;FCFA</p>
          </div>
        )}
      </div>
      <div className="divide-y divide-border">
        {payments.map(p => {
          const cfg = STATUS_CFG[p.status] ?? { label: p.status, cls: 'bg-muted text-muted-foreground' };
          return (
            <div key={p.id} className="flex items-start sm:items-center gap-4 py-4 flex-col sm:flex-row">
              <div className="w-9 h-9 rounded-xl bg-accent/10 text-accent flex items-center justify-center flex-shrink-0">
                <CreditCard className="w-4 h-4" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-medium text-sm leading-tight">{TYPE_LABELS[p.type] ?? p.type}</p>
                {p.listingId && (
                  <a href={`/listings/${p.listingId}`} className="text-xs text-accent hover:underline mt-0.5 block">Annonce #{p.listingId}</a>
                )}
                <p className="text-xs text-muted-foreground mt-0.5">
                  {new Date(p.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}
                </p>
              </div>
              <div className="flex items-center gap-3 self-start sm:self-auto">
                <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${cfg.cls}`}>{cfg.label}</span>
                <span className="text-sm font-bold tabular-nums">
                  {new Intl.NumberFormat('fr-FR').format(p.amount)}&nbsp;FCFA
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── DealerOffersPanel — shown under listings with dealer broadcast ────────────
function DealerOffersPanel({ listingId }: { listingId: number }) {
  const [open, setOpen] = React.useState(false);
  const { toast } = useToast();
  const { data: offers = [], isLoading, refetch } = useGetDealerOffers(listingId, { query: { enabled: open, queryKey: ['dealer-offers', listingId] } });
  const respond = useRespondDealerOffer();

  const pending  = (offers as any[]).filter((o: any) => o.status === 'pending');
  const accepted = (offers as any[]).filter((o: any) => o.status === 'accepted');
  const rejected = (offers as any[]).filter((o: any) => o.status === 'rejected');

  const handleRespond = (offerId: number, status: 'accepted' | 'rejected') => {
    respond.mutate(
      { id: listingId, offerId, data: { status } },
      {
        onSuccess: () => {
          refetch();
          toast({ title: status === 'accepted' ? '✅ Offre acceptée' : 'Offre refusée', description: status === 'accepted' ? 'Le concessionnaire va vous contacter.' : '' });
        },
        onError: () => toast({ title: 'Erreur', variant: 'destructive' }),
      },
    );
  };

  const offerCount = pending.length + accepted.length + rejected.length;

  return (
    <div className="border-t border-border">
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        className="w-full flex items-center justify-between px-4 py-2.5 hover:bg-muted/40 transition-colors text-left"
      >
        <span className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
          <Building2 className="w-4 h-4 text-accent" />
          Offres concessionnaires
          {pending.length > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-accent text-accent-foreground text-[11px] font-semibold leading-none">
              {pending.length} nouvelle{pending.length > 1 ? 's' : ''}
            </span>
          )}
          {offerCount === 0 && !open && (
            <span className="text-xs text-muted-foreground/60">Aucune offre pour l'instant</span>
          )}
        </span>
        {open ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
      </button>

      {open && (
        <div className="px-4 pb-4 space-y-2">
          {isLoading ? (
            <div className="flex items-center gap-2 py-3 text-sm text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin" />Chargement…
            </div>
          ) : (offers as any[]).length === 0 ? (
            <p className="text-sm text-muted-foreground py-2">Aucun concessionnaire n'a encore fait d'offre.</p>
          ) : (
            (offers as any[]).map((offer: any) => (
              <div key={offer.id} className={`flex items-start gap-3 p-3 rounded-xl border ${
                offer.status === 'accepted' ? 'bg-emerald-50 border-emerald-200' :
                offer.status === 'rejected' ? 'bg-muted/30 border-border opacity-70' :
                'bg-white border-border'
              }`}>
                <div className="w-9 h-9 rounded-full bg-accent/10 flex items-center justify-center flex-shrink-0">
                  <Building2 className="w-4 h-4 text-accent" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <p className="font-semibold text-sm truncate">{offer.dealer?.name ?? `Concessionnaire #${offer.dealerId}`}</p>
                    <span className="font-bold text-sm text-accent whitespace-nowrap">
                      {Number(offer.amount).toLocaleString('fr-FR')} FCFA
                    </span>
                  </div>
                  {offer.dealer?.city && (
                    <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                      <MapPin className="w-3 h-3" />{offer.dealer.city}
                    </p>
                  )}
                  {offer.message && (
                    <p className="text-xs text-muted-foreground mt-1 flex items-start gap-1">
                      <MessageSquare className="w-3 h-3 mt-0.5 flex-shrink-0" />
                      <span className="line-clamp-2">{offer.message}</span>
                    </p>
                  )}
                  {offer.dealer?.phone && (
                    <p className="text-xs text-muted-foreground mt-0.5">📞 {offer.dealer.phone}</p>
                  )}
                </div>
                {offer.status === 'pending' ? (
                  <div className="flex flex-col gap-1.5 flex-shrink-0">
                    <Button size="sm" className="h-7 text-xs px-2.5 gap-1 bg-emerald-600 hover:bg-emerald-700 text-white"
                      onClick={() => handleRespond(offer.id, 'accepted')} disabled={respond.isPending}>
                      <CheckCheck className="w-3 h-3" />Accepter
                    </Button>
                    <Button size="sm" variant="outline" className="h-7 text-xs px-2.5 gap-1 border-destructive/40 text-destructive hover:bg-destructive/5"
                      onClick={() => handleRespond(offer.id, 'rejected')} disabled={respond.isPending}>
                      <Ban className="w-3 h-3" />Refuser
                    </Button>
                  </div>
                ) : (
                  <span className={`text-xs font-semibold px-2 py-1 rounded-full flex-shrink-0 ${
                    offer.status === 'accepted' ? 'bg-emerald-100 text-emerald-700' : 'bg-muted text-muted-foreground'
                  }`}>
                    {offer.status === 'accepted' ? 'Acceptée' : 'Refusée'}
                  </span>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

const STATUS_CONFIG = {
  live:     { label: 'En ligne',     icon: CheckCircle,   className: 'bg-emerald-100 text-emerald-700 border-emerald-200' },
  pending:  { label: 'En attente',   icon: Clock,         className: 'bg-amber-100 text-amber-700 border-amber-200' },
  rejected: { label: 'Rejetée',      icon: XCircle,       className: 'bg-red-100 text-red-700 border-red-200' },
  expired:  { label: 'Expirée',      icon: AlertTriangle, className: 'bg-orange-100 text-orange-700 border-orange-200' },
  sold:     { label: 'Vendu',        icon: CheckCircle,   className: 'bg-blue-100 text-blue-700 border-blue-200' },
} as const;

const DURATION_OPTIONS = [7, 15, 30, 45] as const;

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
  const [newPriceRaw, setNewPriceRaw] = React.useState<string>('');
  const { toast } = useToast();
  const { data: fees = [] } = useGetListingFees();
  const { mutate: renewListing, isPending } = useRenewListing();
  const [provider, setProvider] = React.useState<string>('wave');
  const [payerPhone, setPayerPhone] = React.useState('');
  const [isPaying, setIsPaying] = React.useState(false);

  const isDealer = listing.dealerRadiusKm != null;
  const newPrice = newPriceRaw === '' ? null : Number(newPriceRaw.replace(/\s/g, ''));
  const priceError = isDealer && newPrice !== null && newPrice >= listing.price
    ? 'Le nouveau prix doit être inférieur au prix actuel.'
    : null;
  const canSubmit = (!isDealer || (newPrice !== null && newPrice > 0 && newPrice < listing.price))
    && (feeXof === 0 || payerPhone.trim().length >= 8);

  // Fee for the selected duration
  const feeEntry = fees.find((f: any) => f.durationDays === days);
  const feeXof: number = feeEntry?.priceXof ?? 0;

  // Stack days on top of current expiry (same logic as the API)
  const base = (listing.status === 'live' && listing.expiresAt && new Date(listing.expiresAt) > new Date())
    ? new Date(listing.expiresAt)
    : new Date();
  const newExpiry = new Date(base);
  newExpiry.setDate(newExpiry.getDate() + days);

  const handleRenew = async () => {
    if (feeXof > 0) {
      // Task #24 — initiate mobile money payment before renewing
      setIsPaying(true);
      try {
        const token = localStorage.getItem('automoto_token');
        const res = await fetch('/api/payments/renewal/initiate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ listingId: listing.id, provider, phone: payerPhone.trim(), durationDays: days }),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error((err as any).error ?? 'Erreur lors de l\'initiation du paiement');
        }
        const data = await res.json();
        if (data.free) {
          toast({ title: 'Prolongation confirmée ✓', description: `Votre annonce a été prolongée de ${days} jours.` });
          onRenewed(); onClose();
        } else if (data.redirectUrl) {
          window.location.href = data.redirectUrl;
        } else {
          toast({ title: 'Paiement initié', description: 'Vous recevrez une confirmation par WhatsApp dès validation.' });
          onClose();
        }
      } catch (err: any) {
        toast({ title: 'Erreur', description: err.message ?? undefined, variant: 'destructive' });
      } finally {
        setIsPaying(false);
      }
    } else {
      renewListing(
        { listingId: listing.id, data: { durationDays: days as RenewListingBodyDurationDays, ...(isDealer && newPrice ? { newPrice } : {}) } },
        {
          onSuccess: () => {
            toast({ title: 'Prolongation demandée ✓', description: 'Elle sera visible après validation.' });
            onRenewed();
            onClose();
          },
          onError: (err: any) => toast({ title: 'Erreur', description: err?.message ?? undefined, variant: 'destructive' }),
        },
      );
    }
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
                    days === d ? 'border-gray-800 bg-gray-800 text-white' : 'border-gray-200 bg-gray-100 text-gray-700 hover:border-gray-300 hover:bg-gray-200'
                  }`}>
                  <span className="text-sm font-bold">{d}</span>
                  <span>jours</span>
                  {f && (
                    <span className={`mt-0.5 text-[9px] ${days === d ? 'text-white/70' : 'text-gray-500'}`}>
                      {f.priceXof === 0 ? 'Gratuit' : `${(f.priceXof / 1000).toFixed(0)}k`}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Price reduction — required for dealer-broadcast listings */}
        {isDealer && (
          <div className="space-y-1.5">
            <p className="text-sm font-medium">Nouveau prix <span className="text-destructive">*</span></p>
            <p className="text-xs text-muted-foreground">
              Prix actuel : <span className="font-semibold">{new Intl.NumberFormat('fr-FR').format(listing.price)} FCFA</span> — vous devez le réduire pour prolonger.
            </p>
            <div className="relative">
              <input
                type="number"
                min={1}
                max={listing.price - 1}
                value={newPriceRaw}
                onChange={e => setNewPriceRaw(e.target.value)}
                placeholder={`< ${new Intl.NumberFormat('fr-FR').format(listing.price)}`}
                className="w-full rounded-lg border bg-background px-3 py-2 pr-16 text-sm focus:outline-none focus:ring-2 focus:ring-accent"
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground pointer-events-none">FCFA</span>
            </div>
            {priceError && <p className="text-xs text-destructive">{priceError}</p>}
          </div>
        )}

        {/* Mobile money payment fields — shown when a renewal fee applies */}
        {feeXof > 0 && (
          <div className="space-y-3">
            <p className="text-sm font-medium">Paiement mobile money</p>
            <div className="space-y-2">
              <select
                value={provider}
                onChange={e => setProvider(e.target.value)}
                className="w-full rounded-lg border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-accent"
              >
                <option value="wave">Wave</option>
                <option value="orange_money">Orange Money</option>
                <option value="mtn_momo">MTN MoMo</option>
                <option value="moov_money">Moov Money</option>
                <option value="free_money">Free Money</option>
              </select>
              <input
                type="tel"
                placeholder="Numéro mobile money (ex: +2250700000000)"
                value={payerPhone}
                onChange={e => setPayerPhone(e.target.value)}
                className="w-full rounded-lg border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-accent"
              />
            </div>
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
          <Button className="flex-1 bg-accent text-accent-foreground hover:bg-accent/90 border-transparent" onClick={handleRenew} disabled={isPending || isPaying || !canSubmit}>
            {(isPending || isPaying)
              ? <><RefreshCw className="w-4 h-4 mr-1.5 animate-spin" />...</>
              : feeXof === 0 ? 'Prolonger gratuitement' : `Payer ${new Intl.NumberFormat('fr-FR').format(feeXof)} FCFA`}
          </Button>
        </div>
      </div>
    </div>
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

function UserAvatar({ user, dark }: { user: { name?: string | null; phone: string; avatarUrl?: string | null }; dark?: boolean }) {
  const { mutateAsync: updateMe } = useUpdateMe();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const initials = user?.name
    ? user.name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2)
    : user?.phone?.slice(-2) ?? '?';

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast({ title: 'Fichier invalide', description: 'Veuillez sélectionner une image.', variant: 'destructive' });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast({ title: 'Fichier trop grand', description: 'La photo doit faire moins de 5 Mo.', variant: 'destructive' });
      return;
    }
    // Show local preview immediately
    const localUrl = URL.createObjectURL(file);
    setPreviewUrl(localUrl);
    setUploading(true);
    try {
      const token = localStorage.getItem('automoto_token');
      let uploadURL: string;
      let objectPath: string;
      try {
        const urlRes = await fetch('/api/storage/uploads/request-url', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ name: file.name, size: file.size, contentType: file.type }),
        });
        if (!urlRes.ok) throw new Error();
        ({ uploadURL, objectPath } = await urlRes.json());
      } catch {
        setPreviewUrl(null);
        toast({ title: 'Erreur d\'upload', description: 'Impossible d\'obtenir l\'URL. Réessayez.', variant: 'destructive' });
        return;
      }

      try {
        const putRes = await fetch(uploadURL, {
          method: 'PUT', body: file,
          headers: { 'Content-Type': file.type },
        });
        if (!putRes.ok) throw new Error();
      } catch {
        setPreviewUrl(null);
        toast({ title: 'Échec de l\'envoi', description: 'Vérifiez votre connexion et réessayez.', variant: 'destructive' });
        return;
      }

      try {
        await updateMe({ data: { avatarUrl: `/api/storage${objectPath}` } });
      } catch {
        setPreviewUrl(null);
        toast({ title: 'Photo envoyée mais profil non mis à jour. Réessayez.', variant: 'destructive' });
        return;
      }

      await queryClient.invalidateQueries();
      setPreviewUrl(null);
      toast({ title: 'Photo de profil mise à jour ✓' });
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const handleRemove = async () => {
    setRemoving(true);
    try {
      await updateMe({ data: { avatarUrl: '' } });
      await queryClient.invalidateQueries();
      toast({ title: 'Photo de profil supprimée' });
    } catch {
      toast({ title: 'Erreur', description: 'Impossible de supprimer la photo.', variant: 'destructive' });
    } finally {
      setRemoving(false);
    }
  };

  const displaySrc = previewUrl ?? user.avatarUrl;

  return (
    <div className="relative flex-shrink-0">
      <div className="relative w-16 h-16 group">
        <div className="w-16 h-16 rounded-full bg-primary overflow-hidden flex items-center justify-center text-primary-foreground font-bold text-xl">
          {displaySrc
            ? <img src={displaySrc} alt="Photo de profil" className="w-full h-full object-cover" />
            : initials
          }
        </div>
        {/* Upload overlay */}
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading || removing}
          aria-label="Changer la photo de profil"
          className="absolute inset-0 rounded-full flex items-center justify-center bg-black/50 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity disabled:cursor-not-allowed focus:outline-none"
        >
          {uploading
            ? <Loader2 className="w-5 h-5 text-white animate-spin" />
            : <Camera className="w-5 h-5 text-white" />
          }
        </button>
        {/* Plus badge on the bottom-right */}
        {!uploading && !removing && (
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute bottom-0 right-0 w-5 h-5 rounded-full bg-accent border-2 flex items-center justify-center ${dark ? 'border-[#040e24]' : 'border-background'}`}
          >
            <Plus className="w-3 h-3 text-accent-foreground" />
          </span>
        )}
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleFileChange}
        />
      </div>
      {/* Remove photo link — only shown when there is a current photo */}
      {user.avatarUrl && (
        <button
          type="button"
          onClick={handleRemove}
          disabled={removing || uploading}
          className="mt-1 flex items-center gap-1 text-[10px] text-white/60 hover:text-red-400 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          aria-label="Supprimer la photo de profil"
        >
          {removing
            ? <Loader2 className="w-3 h-3 animate-spin" />
            : <Trash2 className="w-3 h-3" />
          }
          Supprimer
        </button>
      )}
    </div>
  );
}

// ── Tab: Mes Enchères ─────────────────────────────────────────────────────────
function MesEncheres() {
  const { toast } = useToast();
  const [auctions, setAuctions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchAuctions = async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('automoto_token') ?? '';
      const res = await fetch('/api/auctions/my', {
        headers: { Authorization: `Bearer ${token}` },
        credentials: 'include',
      });
      if (res.ok) {
        const data = await res.json();
        setAuctions(Array.isArray(data) ? data : data.auctions ?? []);
      }
    } catch {}
    setLoading(false);
  };

  useEffect(() => { fetchAuctions(); }, []);

  const cancelAuction = async (id: number) => {
    const token = localStorage.getItem('automoto_token') ?? '';
    const res = await fetch(`/api/auctions/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
      credentials: 'include',
    });
    if (res.ok) {
      toast({ title: 'Enchère annulée' });
      fetchAuctions();
    } else {
      toast({ title: 'Erreur', description: "Impossible d'annuler l'enchère.", variant: 'destructive' });
    }
  };

  const statusBadge = (status: string) => {
    switch (status) {
      case 'live':      return <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700">En direct</span>;
      case 'scheduled': return <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-yellow-100 text-yellow-700">Planifiée</span>;
      case 'draft':     return <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-yellow-100 text-yellow-700">Planifiée</span>;
      case 'ended':     return <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-600">Terminée</span>;
      case 'cancelled': return <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-600">Annulée</span>;
      default:          return <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-600">{status}</span>;
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (auctions.length === 0) {
    return (
      <div className="text-center py-12">
        <Tag className="w-10 h-10 mx-auto mb-4 text-muted-foreground opacity-40" />
        <p className="text-muted-foreground font-medium mb-2">Vous n'avez pas encore d'enchères.</p>
        <p className="text-sm text-muted-foreground">Créez une annonce et activez les enchères lors de la publication.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-bold">Mes enchères</h2>
      <div className="rounded-xl border border-border overflow-hidden overflow-x-auto">
        <table className="w-full text-sm min-w-[640px]">
          <thead className="bg-muted/50">
            <tr>
              <th className="text-left px-4 py-3 font-medium">Annonce</th>
              <th className="text-left px-4 py-3 font-medium">Statut</th>
              <th className="text-right px-4 py-3 font-medium">Enchère actuelle</th>
              <th className="text-left px-4 py-3 font-medium">Fin</th>
              <th className="text-right px-4 py-3 font-medium">Offres</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {auctions.map((a: any) => (
              <tr key={a.id} className="hover:bg-muted/30 transition-colors">
                <td className="px-4 py-3">
                  <span className="font-medium line-clamp-1">{a.listing?.title ?? `Annonce #${a.listingId}`}</span>
                </td>
                <td className="px-4 py-3">{statusBadge(a.status)}</td>
                <td className="px-4 py-3 text-right tabular-nums font-semibold">
                  {a.currentBid ? `${Number(a.currentBid).toLocaleString('fr-FR')} FCFA` : '—'}
                </td>
                <td className="px-4 py-3 text-muted-foreground text-xs">
                  {a.endsAt ? new Date(a.endsAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—'}
                </td>
                <td className="px-4 py-3 text-right tabular-nums">{a.bidCount ?? 0}</td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2 justify-end">
                    <a
                      href={`/encheres/${a.id}`}
                      className="text-xs px-2 py-1 rounded-lg border border-border hover:bg-muted transition-colors"
                    >
                      Voir
                    </a>
                    {['draft','scheduled','live'].includes(a.status) && (
                      <button
                        onClick={() => cancelAuction(a.id)}
                        className="text-xs px-2 py-1 rounded-lg border border-red-200 bg-red-50 text-red-600 hover:bg-red-100 transition-colors"
                      >
                        Annuler
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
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


function RecentlyViewed() {
  const [ids, setIds] = useState<number[]>([]);
  const [open, setOpen] = useState(true);
  const [recentListings, setRecentListings] = useState<any[]>([]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem('recently_viewed_listings');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const numIds = parsed.map(Number).filter(Boolean);
          setIds(numIds);
          if (numIds.length > 0) {
            customFetch(`/api/listings/batch?ids=${numIds.join(',')}`)
              .then((data: any) => {
                const listings = Array.isArray(data) ? data : (data?.listings ?? data?.items ?? []);
                setRecentListings(listings);
              })
              .catch(() => {});
          }
        }
      }
    } catch {}
  }, []);

  if (ids.length === 0) return null;

  const handleClear = () => {
    localStorage.removeItem('recently_viewed_listings');
    setIds([]);
    setRecentListings([]);
  };

  return (
    <div className="mt-8 border border-border rounded-2xl overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center justify-between px-5 py-4 bg-muted/50 hover:bg-muted/70 transition-colors text-left"
      >
        <span className="font-semibold text-sm flex items-center gap-2">
          <Eye className="w-4 h-4 text-muted-foreground" />
          Récemment consultés
          <span className="text-xs text-muted-foreground font-normal">({ids.length})</span>
        </span>
        {open ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
      </button>
      {open && (
        <div className="p-4">
          {recentListings.length > 0 ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {recentListings.map(l => <ListingCard key={l.id} listing={l} />)}
            </div>
          ) : (
            <div className="flex flex-wrap gap-2 mb-4">
              {ids.map(id => (
                <a
                  key={id}
                  href={`/listings/${id}`}
                  className="text-xs px-3 py-1.5 rounded-full border border-border bg-background hover:bg-muted transition-colors font-medium"
                >
                  #{id}
                </a>
              ))}
            </div>
          )}
          <button
            type="button"
            onClick={handleClear}
            className="text-xs text-muted-foreground hover:text-destructive underline underline-offset-2 transition-colors mt-3 block"
          >
            Effacer l'historique
          </button>
        </div>
      )}
    </div>
  );
}

// ── ListingViewsChart ─────────────────────────────────────────────────────────
function ListingViewsChart({ listingId }: { listingId: number }) {
  const [data, setData] = React.useState<{ date: string; views: number }[] | null>(null);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    const token = localStorage.getItem('automoto_token') ?? '';
    fetch(`/api/listings/${listingId}/daily-stats`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(r => r.json())
      .then((rows: any[]) => {
        setData(
          rows.map((r: any) => ({
            date: r.date,
            views: Number(r.views),
          })),
        );
      })
      .catch(() => setData([]))
      .finally(() => setLoading(false));
  }, [listingId]);

  // Lazy import recharts to avoid SSR issues
  const [Recharts, setRecharts] = React.useState<any>(null);
  React.useEffect(() => {
    import('recharts').then(m => setRecharts(m));
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-[200px]">
        <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!data || data.length === 0) {
    return (
      <div className="flex items-center justify-center h-[200px] text-sm text-muted-foreground">
        Aucune donnée disponible
      </div>
    );
  }

  if (!Recharts) {
    return (
      <div className="flex items-center justify-center h-[200px]">
        <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } = Recharts;

  return (
    <ResponsiveContainer width="100%" height={200}>
      <LineChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
        <XAxis
          dataKey="date"
          tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }}
          tickFormatter={(v: string) => {
            const d = new Date(v);
            return `${d.getDate()}/${d.getMonth() + 1}`;
          }}
          interval="preserveStartEnd"
        />
        <YAxis
          tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }}
          allowDecimals={false}
          width={28}
        />
        <Tooltip
          formatter={(value: number) => [`${value} vue${value !== 1 ? 's' : ''}`, 'Vues']}
          labelFormatter={(label: string) => {
            const d = new Date(label);
            return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
          }}
          contentStyle={{ fontSize: 12, borderRadius: 8 }}
        />
        <Line
          type="monotone"
          dataKey="views"
          stroke="hsl(var(--accent))"
          strokeWidth={2}
          dot={false}
          activeDot={{ r: 4 }}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}

function MesAnnonces() {
  const { user } = useAuth();
  const [statusFilter, setStatusFilter] = useState<string>('live');
  const [searchQuery, setSearchQuery] = useState('');
  const { data, isLoading, refetch } = useGetMyListings(
    { status: statusFilter as any, limit: 50 },
    { query: { refetchInterval: (query) => {
      const items: any[] = (query.state.data as any)?.items ?? [];
      return items.some((l: any) => l.status === 'pending') ? 30_000 : false;
    }}},
  );
  const [expandedListingId, setExpandedListingId] = useState<number | null>(null);
  const { mutate: deleteListing } = useDeleteListing();
  const { mutate: markAsSold } = useMarkListingAsSold();
  const qc = useQueryClient();

  // ── Bulk selection state ──────────────────────────────────────────────────
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [bulkPending, setBulkPending] = useState(false);
  const [showBulkPriceInput, setShowBulkPriceInput] = useState(false);
  const [bulkNewPrice, setBulkNewPrice] = useState('');

  const toggleSelect = (id: number) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = (items: any[]) => {
    if (selectedIds.size === items.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(items.map((l: any) => l.id)));
    }
  };

  const exitSelectMode = () => {
    setSelectMode(false);
    setSelectedIds(new Set());
    setShowBulkPriceInput(false);
    setBulkNewPrice('');
  };

  const handleBulkDeactivate = async () => {
    if (selectedIds.size === 0) return;
    setBulkPending(true);
    const token = localStorage.getItem('automoto_token') ?? '';
    try {
      await Promise.all(
        Array.from(selectedIds).map(id =>
          fetch(`/api/listings/${id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({ status: 'draft' }),
          })
        )
      );
      qc.invalidateQueries({ queryKey: ['getMyListings'] });
      refetch();
      toast({ title: `${selectedIds.size} annonce${selectedIds.size > 1 ? 's' : ''} désactivée${selectedIds.size > 1 ? 's' : ''}` });
      exitSelectMode();
    } catch {
      toast({ title: 'Erreur', variant: 'destructive' });
    } finally {
      setBulkPending(false);
    }
  };

  const handleBulkDelete = async () => {
    if (selectedIds.size === 0) return;
    if (!confirm(`⚠️ Supprimer ${selectedIds.size} annonce${selectedIds.size > 1 ? 's' : ''} ?\n\nCette action est définitive et irréversible.`)) return;
    setBulkPending(true);
    const token = localStorage.getItem('automoto_token') ?? '';
    try {
      await Promise.all(
        Array.from(selectedIds).map(id =>
          fetch(`/api/listings/${id}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${token}` },
          })
        )
      );
      qc.invalidateQueries({ queryKey: ['getMyListings'] });
      refetch();
      toast({ title: `${selectedIds.size} annonce${selectedIds.size > 1 ? 's' : ''} supprimée${selectedIds.size > 1 ? 's' : ''}` });
      exitSelectMode();
    } catch {
      toast({ title: 'Erreur', variant: 'destructive' });
    } finally {
      setBulkPending(false);
    }
  };

  const handleBulkUpdatePrice = async () => {
    const price = parseInt(bulkNewPrice, 10);
    if (isNaN(price) || price < 0) {
      toast({ title: 'Prix invalide', description: 'Veuillez saisir un prix valide.', variant: 'destructive' });
      return;
    }
    if (selectedIds.size === 0) return;
    setBulkPending(true);
    const token = localStorage.getItem('automoto_token') ?? '';
    try {
      const res = await fetch('/api/listings/bulk', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ ids: Array.from(selectedIds), action: 'update_price', price }),
      });
      if (!res.ok) throw new Error('Failed');
      const data = await res.json();
      qc.invalidateQueries({ queryKey: ['getMyListings'] });
      refetch();
      const count = data.updated ?? selectedIds.size;
      toast({ title: `Prix mis à jour pour ${count} annonce${count > 1 ? 's' : ''}` });
      exitSelectMode();
    } catch {
      toast({ title: 'Erreur', variant: 'destructive' });
    } finally {
      setBulkPending(false);
    }
  };

  const { toast } = useToast();
  const [, setLocation] = useLocation();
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

  const handleToggleReserved = async (id: number, currentlyReserved: boolean) => {
    const token = localStorage.getItem('automoto_token') ?? '';
    const endpoint = currentlyReserved ? 'unreserve' : 'reserve';
    try {
      await fetch(`/api/listings/${id}/${endpoint}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
      });
      refetch();
      toast({ title: currentlyReserved ? 'Réservation retirée' : 'Annonce marquée comme réservée' });
    } catch {
      toast({ title: 'Erreur', variant: 'destructive' });
    }
  };

  const filters = [
    { key: 'all',      label: 'Tous' },
    { key: 'live',     label: 'Actives' },
    { key: 'pending',  label: 'En attente' },
    { key: 'rejected', label: 'Rejetées' },
    { key: 'expired',  label: 'Expirées' },
    { key: 'sold',     label: 'Vendues' },
  ];

  const filteredItems = (data?.items ?? []).filter((l: any) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (l.title ?? '').toLowerCase().includes(q) || (l.make ?? '').toLowerCase().includes(q) || (l.model ?? '').toLowerCase().includes(q);
  });

  return (
    <div>
      {/* Search bar */}
      <div className="relative mb-4">
        <input
          type="text"
          value={searchQuery}
          onChange={e => setSearchQuery(e.target.value)}
          placeholder="Rechercher dans mes annonces..."
          className="w-full px-4 py-2.5 pl-10 rounded-xl border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-accent/50"
        />
        <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
      </div>
      <div className="flex items-center justify-between mb-6">
        <div className="flex gap-2 flex-wrap">
          {filters.map(f => (
            <button
              key={f.key}
              onClick={() => { setStatusFilter(f.key); exitSelectMode(); }}
              className={`px-4 py-2.5 rounded-full text-sm font-medium transition-colors border min-h-[44px] ${
                statusFilter === f.key
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'bg-background text-muted-foreground border-border hover:border-primary/50'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          {filteredItems.length > 0 && (
            <Button
              size="sm"
              variant={selectMode ? 'default' : 'outline'}
              className={`h-9 text-sm px-3 gap-1.5 ${selectMode ? 'bg-primary text-primary-foreground' : ''}`}
              onClick={() => { if (selectMode) { exitSelectMode(); } else { setSelectMode(true); } }}
            >
              <CheckSquare className="w-4 h-4" />
              {selectMode ? 'Annuler' : 'Sélectionner'}
            </Button>
          )}
          <Button size="sm" className="bg-accent text-accent-foreground hover:bg-accent/90 border-transparent hidden sm:flex" onClick={() => { if (!user?.phone) { toast({ title: 'Numéro requis', description: 'Ajoutez un numéro de téléphone avant de déposer une annonce.', variant: 'destructive' }); setLocation('/account?tab=parametres'); return; } setLocation('/sell'); }}>
            <Plus className="w-4 h-4 mr-1.5" />Nouvelle annonce
          </Button>
        </div>
      </div>

      {/* Select-all bar */}
      {selectMode && filteredItems.length > 0 && (
        <div className="flex items-center justify-between bg-muted/50 border border-border rounded-xl px-4 py-2.5 mb-3">
          <button
            type="button"
            className="flex items-center gap-2 text-sm font-medium text-foreground hover:text-primary transition-colors"
            onClick={() => toggleSelectAll(filteredItems)}
          >
            {selectedIds.size === filteredItems.length
              ? <CheckSquare className="w-4 h-4 text-primary" />
              : <Square className="w-4 h-4 text-muted-foreground" />}
            {selectedIds.size === filteredItems.length ? 'Tout désélectionner' : 'Tout sélectionner'}
          </button>
          {selectedIds.size > 0 && (
            <span className="text-xs font-semibold text-primary">
              {selectedIds.size} sélectionnée{selectedIds.size > 1 ? 's' : ''}
            </span>
          )}
        </div>
      )}

      {/* Expiry warning banner */}
      {!isLoading && (() => {
        const soonExpiring = (data?.items ?? []).filter((l: any) => {
          if (!l.expiresAt || l.status !== 'live') return false;
          const days = Math.ceil((new Date(l.expiresAt).getTime() - Date.now()) / (1000 * 60 * 60 * 24));
          return days > 0 && days <= 7;
        });
        if (soonExpiring.length === 0) return null;
        return (
          <Alert className="mb-4 border-amber-300 bg-amber-50 text-amber-900">
            <AlertDescription className="flex items-center justify-between gap-2 flex-wrap">
              <span>
                ⏰ <strong>{soonExpiring.length} annonce{soonExpiring.length > 1 ? 's' : ''}</strong> expirent dans les 7 prochains jours. Renouvelez-les pour maintenir leur visibilité.
              </span>
              <button
                onClick={() => setLocation('/account?tab=paiements')}
                className="text-xs font-semibold underline underline-offset-2 hover:text-amber-700 transition-colors whitespace-nowrap"
              >
                Gérer mes annonces
              </button>
            </AlertDescription>
          </Alert>
        );
      })()}

      {!isLoading && (data?.items?.length ?? 0) > 0 && (searchQuery.trim() || statusFilter !== 'live') && (
        <p className="text-xs text-muted-foreground mb-3">
          {filteredItems.length} annonce{filteredItems.length !== 1 ? 's' : ''} affichée{filteredItems.length !== 1 ? 's' : ''}
        </p>
      )}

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
          <Button className="bg-accent text-accent-foreground hover:bg-accent/90 border-transparent" onClick={() => setLocation('/sell')}>
            Déposer ma première annonce
          </Button>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground text-sm">Aucune annonce correspondante.</div>
      ) : (
        <div className="space-y-3">
          {filteredItems.map((listing: any) => (
            <div
              key={listing.id}
              className={`bg-card border rounded-xl overflow-hidden transition-colors ${
                selectMode && selectedIds.has(listing.id)
                  ? 'border-primary bg-primary/5'
                  : 'border-border hover:border-primary/30'
              }`}
            >
              <div className="flex flex-col sm:flex-row gap-3 sm:gap-4 p-4">
              {/* Checkbox in select mode */}
              {selectMode && (
                <div className="flex items-start pt-1 flex-shrink-0">
                  <button
                    type="button"
                    className="focus:outline-none"
                    onClick={(e) => { e.stopPropagation(); toggleSelect(listing.id); }}
                    aria-label={selectedIds.has(listing.id) ? 'Désélectionner' : 'Sélectionner'}
                  >
                    {selectedIds.has(listing.id)
                      ? <CheckSquare className="w-5 h-5 text-primary" />
                      : <Square className="w-5 h-5 text-muted-foreground" />}
                  </button>
                </div>
              )}
              <img
                src={listing.images?.[0] || 'https://placehold.co/120x80/eeeeee/aaaaaa?text=Photo'}
                alt={listing.title}
                className="w-full h-40 sm:w-24 sm:h-16 object-cover rounded-lg flex-shrink-0"
                onClick={selectMode ? (e) => { e.stopPropagation(); toggleSelect(listing.id); } : undefined}
                style={selectMode ? { cursor: 'pointer' } : undefined}
              />
              <div className="flex-1 min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-foreground truncate">{listing.title}</p>
                    <PriceDisplay price={listing.price} className="text-sm mt-0.5" />
                  </div>
                  <div className="flex flex-col items-end gap-1 flex-shrink-0">
                    <StatusBadge status={listing.status} />
                    {listing.status === 'sold' && listing.soldAt && (
                      <span className="text-[10px] text-muted-foreground">
                        {'Vendu le ' + new Date(listing.soldAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })}
                      </span>
                    )}
                    {listing.isReserved && listing.status !== 'sold' && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300">
                        🔒 Réservé
                      </span>
                    )}
                    {listing.status === 'live' && <ExpiryInfo expiresAt={listing.expiresAt} />}
                  </div>
                </div>
                {listing.rejectionReason && (
                  <p className="text-xs text-red-600 mt-1 line-clamp-1">Motif : {listing.rejectionReason}</p>
                )}
                {listing.status === 'pending' && (
                  <div className="mt-2 flex items-start gap-2 bg-blue-50 border border-blue-200 rounded-lg px-3 py-2">
                    <svg className="w-3.5 h-3.5 text-blue-500 flex-shrink-0 mt-0.5" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm1-12a1 1 0 10-2 0v4a1 1 0 102 0V6zm-1 8a1 1 0 100-2 1 1 0 000 2z" clipRule="evenodd"/></svg>
                    <p className="text-xs text-blue-800">En cours d'examen par notre équipe. Délai habituel : 24 à 48 h. Vous serez notifié dès qu'elle sera publiée.</p>
                  </div>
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
                  {(() => {
                    const daysUntilExpiry = listing.expiresAt
                      ? Math.ceil((new Date(listing.expiresAt).getTime() - Date.now()) / (1000 * 60 * 60 * 24))
                      : null;
                    if (daysUntilExpiry === null) return null;
                    if (daysUntilExpiry <= 0) {
                      return (
                        <span className="flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-red-100 text-red-700 font-semibold border border-red-200">
                          ⏰ Expiré
                        </span>
                      );
                    }
                    if (daysUntilExpiry <= 7) {
                      return (
                        <span className="flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 font-semibold border border-amber-200">
                          ⏰ Expire dans {daysUntilExpiry} j
                        </span>
                      );
                    }
                    return null;
                  })()}
                  {(listing.savedCount ?? 0) > 0 && (
                    <span className="flex items-center gap-1 text-xs text-muted-foreground">
                      <Heart className="w-3 h-3" />{listing.savedCount} favori{listing.savedCount > 1 ? 's' : ''}
                    </span>
                  )}
                  {(listing.conversationCount ?? 0) > 0 && (
                    <span className="flex items-center gap-1 text-xs text-muted-foreground">
                      <MessageCircle className="w-3 h-3" />{listing.conversationCount} conversation{listing.conversationCount > 1 ? 's' : ''}
                    </span>
                  )}
                  {(listing.shareCount ?? 0) > 0 && (
                    <span className="flex items-center gap-1 text-xs text-muted-foreground">
                      <Share2 className="w-3 h-3" />{listing.shareCount} partage{listing.shareCount > 1 ? 's' : ''}
                    </span>
                  )}
                  {(listing.contactCount ?? 0) > 0 && (
                    <span className="flex items-center gap-1 text-xs text-muted-foreground">
                      <PhoneCall className="w-3 h-3" />{listing.contactCount} contact{listing.contactCount > 1 ? 's' : ''}
                    </span>
                  )}
                  <span className="flex items-center gap-1 text-xs text-muted-foreground">
                    <MapPin className="w-3 h-3" />{listing.location}
                  </span>
                  {listing.dealerRadiusKm != null && (
                    <span className="flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-red-100 text-red-700 font-semibold border border-red-200">
                      <Building2 className="w-3 h-3" />Concessionnaires · {listing.dealerRadiusKm === 0 ? 'National' : `${listing.dealerRadiusKm} km`}
                    </span>
                  )}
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
                    {listing.dealerRadiusKm == null && (
                      <Button size="sm"
                        className="h-9 bg-amber-500 hover:bg-amber-600 text-white text-sm px-5 gap-1.5"
                        onClick={() => setLocation(`/sell/boost/${listing.id}`)}>
                        <Zap className="w-3 h-3" />Booster
                      </Button>
                    )}
                    {/* Remonter (bump) button — free, once per 7 days */}
                    {(() => {
                      const lastBumped = (listing as any).lastBumpedAt ? new Date((listing as any).lastBumpedAt) : null;
                      const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
                      const nextBumpAt = lastBumped ? new Date(lastBumped.getTime() + SEVEN_DAYS_MS) : null;
                      const canBump = !nextBumpAt || Date.now() >= nextBumpAt.getTime();
                      const daysLeft = nextBumpAt ? Math.ceil((nextBumpAt.getTime() - Date.now()) / (24 * 60 * 60 * 1000)) : 0;
                      return (
                        <div className="flex flex-col items-stretch gap-0.5">
                          <Button size="sm" variant="outline"
                            disabled={!canBump}
                            className="h-9 text-sm px-5 gap-1.5 border-muted-foreground/30 text-muted-foreground hover:text-foreground disabled:opacity-50"
                            onClick={async () => {
                              try {
                                await customFetch(`/api/listings/${listing.id}/bump`, { method: 'POST' });
                                toast({ title: 'Annonce remontée en tête de liste!' });
                                refetch();
                              } catch (err: any) {
                                if (err?.status === 429) {
                                  const serverMsg = err?.data?.message || err?.message || '';
                                  toast({ title: serverMsg || `Disponible dans ${daysLeft} jour${daysLeft > 1 ? 's' : ''}`, variant: 'destructive' });
                                } else {
                                  toast({ title: 'Erreur lors de la remontée', variant: 'destructive' });
                                }
                              }
                            }}>
                            <ArrowUp className="w-3 h-3" />Remonter
                          </Button>
                          {!canBump && daysLeft > 0 && (
                            <span className="text-[10px] text-muted-foreground text-center leading-tight">
                              dans {daysLeft} j
                            </span>
                          )}
                        </div>
                      );
                    })()}
                    <Button size="sm" variant="outline"
                      className="h-9 text-sm px-5 gap-1.5 border-muted-foreground/30 text-muted-foreground hover:text-foreground"
                      onClick={() => handleMarkSold(listing.id, listing.title)}>
                      <CheckCircle2 className="w-3 h-3" />Vendu
                    </Button>
                    <Button size="sm" variant="outline"
                      className={`h-9 text-sm px-5 gap-1.5 ${listing.isReserved ? 'border-amber-400 text-amber-700 bg-amber-50 hover:bg-amber-100' : 'border-muted-foreground/30 text-muted-foreground hover:text-foreground'}`}
                      onClick={() => handleToggleReserved(listing.id, !!listing.isReserved)}>
                      🔒 {listing.isReserved ? 'Retirer réservation' : 'Réserver'}
                    </Button>
                  </>
                )}
                {/* Modifier button — available for live, pending, and rejected listings */}
                {(listing.status === 'live' || listing.status === 'pending' || listing.status === 'rejected') && (
                  <Button size="sm" variant="outline"
                    className="h-9 text-sm px-5 gap-1.5"
                    onClick={() => setLocation(`/sell/modifier/${listing.id}`)}>
                    <Pencil className="w-3 h-3" />Modifier
                  </Button>
                )}
                {listing.status === 'expired' && (
                  <Button size="sm" className="h-9 bg-accent text-accent-foreground hover:bg-accent/90 border-transparent text-sm px-5 gap-1.5"
                    onClick={() => setLocation(`/sell/modifier/${listing.id}`)}>
                    <RefreshCw className="w-3 h-3" />Renouveler
                  </Button>
                )}
                {listing.status === 'live' && (
                  <Button size="sm" variant="outline"
                    className="h-9 text-sm px-5 gap-1.5"
                    onClick={() => setLocation(`/listings/${listing.id}`)}>
                    <Eye className="w-3 h-3" />Voir
                  </Button>
                )}
                {listing.status === 'sold' && (
                  <Button size="sm" variant="outline"
                    className="h-9 text-sm px-5 gap-1.5 border-blue-300 text-blue-700 hover:bg-blue-50"
                    onClick={() => window.open(`/api/listings/${listing.id}/invoice`, '_blank')}>
                    📄 Facture
                  </Button>
                )}
                {listing.status !== 'sold' && (
                  <Button size="sm" variant="outline"
                    className="h-9 text-sm px-5 gap-1.5 border-destructive/40 text-destructive hover:bg-destructive/5"
                    onClick={() => handleDelete(listing.id, listing.title)}>
                    <Trash2 className="w-3 h-3" />Supprimer
                  </Button>
                )}
                <Button size="sm" variant="outline"
                  className="h-9 text-sm px-5 gap-1.5"
                  onClick={async () => {
                    if (!confirm('Dupliquer cette annonce ? Une copie sera créée en attente de validation.')) return;
                    try {
                      const dup: any = await customFetch(`/api/listings/${listing.id}/duplicate`, { method: 'POST' });
                      setLocation(`/sell/modifier/${dup.id}`);
                    } catch { alert('Erreur lors de la duplication.'); }
                  }}>
                  Dupliquer
                </Button>
              </div>
              </div>
              {/* View stats expand toggle */}
              <div className="border-t border-border">
                <button
                  type="button"
                  onClick={() => setExpandedListingId(expandedListingId === listing.id ? null : listing.id)}
                  className="w-full flex items-center justify-between px-4 py-2.5 hover:bg-muted/40 transition-colors text-left"
                >
                  <span className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                    <TrendingUp className="w-4 h-4 text-accent" />
                    Vues des 30 derniers jours
                  </span>
                  {expandedListingId === listing.id
                    ? <ChevronUp className="w-4 h-4 text-muted-foreground" />
                    : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
                </button>
                {expandedListingId === listing.id && (
                  <div className="px-4 pb-4">
                    <ListingViewsChart listingId={listing.id} />
                  </div>
                )}
              </div>
              {listing.dealerRadiusKm != null && <DealerOffersPanel listingId={listing.id} />}
            </div>
          ))}
        </div>
      )}

      {/* Mobile CTA */}
      <div className="sm:hidden mt-6">
        <Button className="w-full bg-accent text-accent-foreground hover:bg-accent/90 border-transparent" onClick={() => { if (!user?.phone) { toast({ title: 'Numéro requis', description: 'Ajoutez un numéro de téléphone avant de déposer une annonce.', variant: 'destructive' }); setLocation('/account?tab=parametres'); return; } setLocation('/sell'); }}>
          <Plus className="w-4 h-4 mr-2" />Nouvelle annonce
        </Button>
      </div>

      {/* Recently viewed listings */}
      <RecentlyViewed />

      {/* Bulk action toolbar — sticky bottom bar */}
      {selectMode && selectedIds.size > 0 && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 flex flex-col gap-2 bg-card border border-border shadow-2xl rounded-2xl px-5 py-3 w-[calc(100%-2rem)] max-w-lg">
          {showBulkPriceInput ? (
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm font-semibold text-foreground whitespace-nowrap">
                Nouveau prix :
              </span>
              <div className="flex items-center gap-1 flex-1 min-w-0">
                <input
                  type="number"
                  min={0}
                  step={1}
                  placeholder="0"
                  value={bulkNewPrice}
                  onChange={e => setBulkNewPrice(e.target.value)}
                  className="h-8 w-full min-w-0 rounded-lg border border-border bg-background px-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                  autoFocus
                  onKeyDown={e => { if (e.key === 'Enter') handleBulkUpdatePrice(); if (e.key === 'Escape') setShowBulkPriceInput(false); }}
                />
                <span className="text-xs text-muted-foreground whitespace-nowrap">FCFA</span>
              </div>
              <Button
                size="sm"
                className="h-8 bg-primary text-primary-foreground hover:bg-primary/90"
                disabled={bulkPending || !bulkNewPrice}
                onClick={handleBulkUpdatePrice}
              >
                {bulkPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Appliquer'}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="h-8"
                disabled={bulkPending}
                onClick={() => setShowBulkPriceInput(false)}
              >
                Annuler
              </Button>
            </div>
          ) : (
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm font-semibold text-foreground flex-1 whitespace-nowrap">
                {selectedIds.size} sélectionnée{selectedIds.size > 1 ? 's' : ''}
              </span>
              <Button
                size="sm"
                variant="outline"
                className="h-9 gap-1.5 text-primary border-primary/40 hover:bg-primary/5"
                disabled={bulkPending}
                onClick={() => { setBulkNewPrice(''); setShowBulkPriceInput(true); }}
              >
                <Tag className="w-3.5 h-3.5" />
                Modifier le prix
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="h-9 gap-1.5 text-amber-700 border-amber-300 hover:bg-amber-50"
                disabled={bulkPending}
                onClick={handleBulkDeactivate}
              >
                <Pause className="w-3.5 h-3.5" />
                Désactiver
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="h-9 gap-1.5 text-destructive border-destructive/40 hover:bg-destructive/5"
                disabled={bulkPending}
                onClick={handleBulkDelete}
              >
                <Trash2 className="w-3.5 h-3.5" />
                Supprimer
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Tab: Offres concessionnaires ──────────────────────────────────────────────
type MyDealerOffersGroup = {
  listing: { id: number; title: string; price: number; images: string[]; dealerRadiusKm: number | null; status: string };
  offers: any[];
};

function OffresConcessionnaires() {
  const { data = [], isLoading } = useGetMyDealerOffers();
  const respond = useRespondDealerOffer();
  const qc = useQueryClient();
  const { toast } = useToast();

  const handleRespond = (listingId: number, offerId: number, status: 'accepted' | 'rejected') => {
    respond.mutate(
      { id: listingId, offerId, data: { status } },
      {
        onSuccess: () => {
          qc.invalidateQueries({ queryKey: ['getMyDealerOffers'] });
          toast({
            title: status === 'accepted' ? '✅ Offre acceptée' : 'Offre refusée',
            description: status === 'accepted' ? 'Le concessionnaire va vous contacter.' : '',
          });
        },
        onError: () => toast({ title: 'Erreur', variant: 'destructive' }),
      },
    );
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        {[1, 2].map(i => <Skeleton key={i} className="h-48 w-full rounded-2xl" />)}
      </div>
    );
  }

  // Only groups that have offers, or ALL broadcast listings (so seller sees which have 0)
  const broadcastGroups = data.filter(g => g.listing.status !== 'deleted');

  if (!broadcastGroups.length) {
    return (
      <div className="text-center py-16 border-2 border-dashed border-border rounded-2xl">
        <div className="w-14 h-14 rounded-full bg-muted flex items-center justify-center mx-auto mb-4">
          <Building2 className="w-6 h-6 text-muted-foreground" />
        </div>
        <p className="font-semibold text-foreground mb-1">Aucune annonce diffusée aux concessionnaires</p>
        <p className="text-sm text-muted-foreground">Choisissez « Vendre à un concessionnaire » pour recevoir des offres.</p>
      </div>
    );
  }

  const radiusLabel = (km: number | null) => km ? `${km} km` : 'National';

  return (
    <div className="space-y-6">
      {broadcastGroups.map(group => {
        const { listing, offers } = group;
        const pending  = offers.filter((o: any) => o.status === 'pending');
        const accepted = offers.filter((o: any) => o.status === 'accepted');
        const rejected = offers.filter((o: any) => o.status === 'rejected');

        return (
          <div key={listing.id} className="bg-card border border-border rounded-2xl overflow-hidden">
            {/* Listing header */}
            <div className="flex items-center gap-3 p-4 border-b border-border bg-muted/20">
              <img
                src={listing.images?.[0] || 'https://placehold.co/64x44/eeeeee/aaaaaa?text=Photo'}
                alt={listing.title}
                className="w-16 h-11 object-cover rounded-lg flex-shrink-0"
              />
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-sm truncate">{listing.title}</p>
                <p className="text-accent font-bold text-sm">{Number(listing.price).toLocaleString('fr-FR')} FCFA</p>
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
                <span className="text-xs px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 border border-blue-200 font-medium">
                  {radiusLabel(listing.dealerRadiusKm)}
                </span>
                {pending.length > 0 && (
                  <span className="text-xs px-2 py-0.5 rounded-full bg-accent text-accent-foreground font-semibold">
                    {pending.length} nouvelle{pending.length > 1 ? 's' : ''}
                  </span>
                )}
              </div>
            </div>

            {/* Offers list */}
            <div className="divide-y divide-border">
              {offers.length === 0 ? (
                <div className="px-4 py-6 text-center text-sm text-muted-foreground">
                  Aucun concessionnaire n'a encore fait d'offre pour ce véhicule.
                </div>
              ) : (
                [...offers].sort((a: any, b: any) => b.amount - a.amount).map((offer: any, idx: number) => (
                  <div key={offer.id} className={`flex items-start gap-4 px-4 py-4 ${
                    offer.status === 'accepted' ? 'bg-emerald-50/60' :
                    offer.status === 'rejected' ? 'opacity-60' : ''
                  }`}>
                    {/* Dealer avatar */}
                    <div className="w-10 h-10 rounded-full bg-accent/10 flex items-center justify-center flex-shrink-0 mt-0.5">
                      <Building2 className="w-5 h-5 text-accent" />
                    </div>

                    {/* Offer details */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2 flex-wrap">
                        <div>
                          <div className="flex items-center gap-2">
                            <p className="font-semibold text-sm">
                              {offer.dealer?.name ?? `Concessionnaire #${offer.dealerId}`}
                            </p>
                            {idx === 0 && offer.status === 'pending' && offers.length > 1 && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 border border-emerald-200">
                                ★ Meilleure offre
                              </span>
                            )}
                          </div>
                          {offer.dealer?.city && (
                            <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                              <MapPin className="w-3 h-3" />{offer.dealer.city}
                            </p>
                          )}
                        </div>
                        <p className="font-bold text-lg text-accent whitespace-nowrap">
                          {Number(offer.amount).toLocaleString('fr-FR')} FCFA
                        </p>
                      </div>

                      {offer.message && (
                        <p className="text-sm text-muted-foreground mt-2 bg-muted/50 rounded-lg px-3 py-2 flex items-start gap-2">
                          <MessageSquare className="w-3.5 h-3.5 mt-0.5 flex-shrink-0 text-muted-foreground/60" />
                          {offer.message}
                        </p>
                      )}

                      {offer.dealer?.phone && (
                        <p className="text-xs text-muted-foreground mt-2 flex items-center gap-1">
                          📞 <span className="font-medium">{offer.dealer.phone}</span>
                        </p>
                      )}

                      {/* Actions */}
                      {offer.status === 'pending' ? (
                        <div className="flex gap-2 mt-3">
                          <Button
                            size="sm"
                            className="h-8 text-xs gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
                            onClick={() => handleRespond(listing.id, offer.id, 'accepted')}
                            disabled={respond.isPending}
                          >
                            <CheckCheck className="w-3.5 h-3.5" />Accepter l'offre
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8 text-xs gap-1.5 border-destructive/40 text-destructive hover:bg-destructive/5"
                            onClick={() => handleRespond(listing.id, offer.id, 'rejected')}
                            disabled={respond.isPending}
                          >
                            <Ban className="w-3.5 h-3.5" />Refuser
                          </Button>
                        </div>
                      ) : (
                        <div className="mt-2">
                          <span className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full ${
                            offer.status === 'accepted'
                              ? 'bg-emerald-100 text-emerald-700 border border-emerald-200'
                              : 'bg-muted text-muted-foreground border border-border'
                          }`}>
                            {offer.status === 'accepted' ? <><CheckCheck className="w-3 h-3" />Offre acceptée</> : <><Ban className="w-3 h-3" />Offre refusée</>}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Summary footer */}
            {offers.length > 0 && (
              <div className="px-4 py-2.5 bg-muted/20 border-t border-border flex items-center gap-3 text-xs text-muted-foreground flex-wrap">
                <span className="flex items-center gap-1"><Clock className="w-3 h-3" />{pending.length} en attente</span>
                <span className="flex items-center gap-1 text-emerald-700"><CheckCircle className="w-3 h-3" />{accepted.length} acceptée{accepted.length > 1 ? 's' : ''}</span>
                <span className="flex items-center gap-1"><XCircle className="w-3 h-3" />{rejected.length} refusée{rejected.length > 1 ? 's' : ''}</span>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ── Tab: Mes Favoris ──────────────────────────────────────────────────────────
function MesFavoris() {
  const { data: saved, isLoading } = useGetSavedListings();
  const { mutate: unsave } = useUnsaveListing();
  const { mutate: updateFolder } = useUpdateSaveFolder();
  const { toast } = useToast();
  const [sortFav, setSortFav] = useState<'newest' | 'price_asc' | 'price_desc'>('newest');
  const [activeFolder, setActiveFolder] = useState<string | null>(null);
  // popover state: listingId => open
  const [openPopover, setOpenPopover] = useState<number | null>(null);
  const [folderInput, setFolderInput] = useState('');
  const popoverRef = React.useRef<HTMLDivElement>(null);

  // Close popover on outside click
  React.useEffect(() => {
    if (openPopover === null) return;
    const handler = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setOpenPopover(null);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [openPopover]);

  const handleUnsave = (listingId: number) => {
    unsave(listingId, {
      onSuccess: () => toast({ title: 'Retiré des favoris' }),
    });
  };

  const handleAssignFolder = (listingId: number, folder: string | null) => {
    updateFolder({ listingId, folder }, {
      onSuccess: () => {
        toast({ title: folder ? `Dossier «\u00a0${folder}\u00a0» assigné` : 'Dossier retiré' });
        setOpenPopover(null);
        setFolderInput('');
      },
      onError: () => toast({ title: 'Erreur', variant: 'destructive' }),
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

  // Collect unique folder names from saved listings
  const folders = Array.from(
    new Set((saved ?? []).map(s => s.folder).filter((f): f is string => !!f))
  ).sort();

  const sortedFavs = [...(saved ?? [])]
    .filter(s => activeFolder === null || s.folder === activeFolder)
    .sort((a, b) => {
      const la = a.listing as any, lb = b.listing as any;
      if (sortFav === 'price_asc')  return (la.price ?? 0) - (lb.price ?? 0);
      if (sortFav === 'price_desc') return (lb.price ?? 0) - (la.price ?? 0);
      return new Date(b.createdAt ?? 0).getTime() - new Date(a.createdAt ?? 0).getTime();
    });

  return (
    <div className="space-y-4">
      {/* Controls row */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        {/* Folder filter chips */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => setActiveFolder(null)}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border transition-colors ${
              activeFolder === null
                ? 'bg-accent text-accent-foreground border-accent'
                : 'bg-background text-muted-foreground border-border hover:border-accent/60'
            }`}
          >
            Toutes
          </button>
          {folders.map(f => (
            <button
              key={f}
              onClick={() => setActiveFolder(f === activeFolder ? null : f)}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border transition-colors ${
                activeFolder === f
                  ? 'bg-accent text-accent-foreground border-accent'
                  : 'bg-background text-muted-foreground border-border hover:border-accent/60'
              }`}
            >
              <Folder className="w-3 h-3" />
              {f}
            </button>
          ))}
        </div>
        {/* Sort select */}
        <select
          value={sortFav}
          onChange={e => setSortFav(e.target.value as typeof sortFav)}
          className="text-xs h-8 rounded-lg border border-border bg-background px-2 pr-6 appearance-none focus:outline-none focus:ring-1 focus:ring-accent"
        >
          <option value="newest">Ajouté récemment</option>
          <option value="price_asc">Prix croissant</option>
          <option value="price_desc">Prix décroissant</option>
        </select>
      </div>

      {/* Listing cards grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {sortedFavs.map((item) => (
          <div key={item.id} className="relative">
            <ListingCard listing={item.listing as any} />

            {/* Folder tag badge */}
            {item.folder && (
              <div className="absolute top-3 left-3 z-10 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-background/90 backdrop-blur-sm text-xs font-medium text-foreground shadow-sm border border-border">
                <Folder className="w-3 h-3 text-accent" />
                {item.folder}
              </div>
            )}

            {/* Unsave button */}
            <button
              onClick={() => handleUnsave(item.listingId)}
              className="absolute top-3 right-3 z-10 w-8 h-8 rounded-full bg-background/90 backdrop-blur-sm flex items-center justify-center hover:bg-background transition-colors shadow-sm"
              title="Retirer des favoris"
            >
              <Heart className="w-4 h-4 fill-red-500 text-red-500" />
            </button>

            {/* Folder assign button + popover */}
            <div className="absolute top-12 right-3 z-10">
              <button
                onClick={() => {
                  setOpenPopover(openPopover === item.listingId ? null : item.listingId);
                  setFolderInput(item.folder ?? '');
                }}
                className="w-8 h-8 rounded-full bg-background/90 backdrop-blur-sm flex items-center justify-center hover:bg-background transition-colors shadow-sm"
                title="Assigner un dossier"
              >
                <FolderPlus className="w-4 h-4 text-muted-foreground" />
              </button>

              {openPopover === item.listingId && (
                <div
                  ref={popoverRef}
                  className="absolute right-0 top-10 w-52 bg-popover border border-border rounded-xl shadow-lg p-3 space-y-2 z-20"
                >
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Dossier</p>

                  {/* Existing folders */}
                  {folders.length > 0 && (
                    <div className="flex flex-col gap-1">
                      {folders.map(f => (
                        <button
                          key={f}
                          onClick={() => handleAssignFolder(item.listingId, f)}
                          className={`flex items-center gap-2 w-full text-left px-2 py-1.5 rounded-lg text-xs hover:bg-muted transition-colors ${item.folder === f ? 'bg-accent/10 text-accent font-semibold' : 'text-foreground'}`}
                        >
                          {item.folder === f ? <FolderOpen className="w-3.5 h-3.5" /> : <Folder className="w-3.5 h-3.5 text-muted-foreground" />}
                          {f}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* New folder input */}
                  <form
                    onSubmit={e => {
                      e.preventDefault();
                      const name = folderInput.trim();
                      if (name) handleAssignFolder(item.listingId, name);
                    }}
                    className="flex gap-1"
                  >
                    <input
                      value={folderInput}
                      onChange={e => setFolderInput(e.target.value)}
                      placeholder="Nouveau dossier…"
                      className="flex-1 h-7 text-xs rounded-lg border border-border bg-background px-2 focus:outline-none focus:ring-1 focus:ring-accent"
                    />
                    <button
                      type="submit"
                      className="h-7 px-2 text-xs rounded-lg bg-accent text-accent-foreground hover:bg-accent/90 transition-colors font-medium"
                    >
                      OK
                    </button>
                  </form>

                  {/* Remove folder */}
                  {item.folder && (
                    <button
                      onClick={() => handleAssignFolder(item.listingId, null)}
                      className="w-full text-left text-xs text-destructive hover:underline px-2"
                    >
                      Retirer du dossier
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Tab: Messages ─────────────────────────────────────────────────────────────
function MessagesTab({ conversations }: { conversations: any[] }) {
  const [, setLocation] = useLocation();

  function formatTime(iso: string) {
    const d = new Date(iso);
    const now = new Date();
    const diffDays = Math.floor((now.getTime() - d.getTime()) / 86400000);
    if (diffDays === 0) return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    if (diffDays === 1) return 'hier';
    if (diffDays < 7) return d.toLocaleDateString('fr-FR', { weekday: 'short' });
    return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  }

  if (conversations.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center gap-3">
        <div className="w-14 h-14 rounded-full bg-muted flex items-center justify-center">
          <MessageSquare className="w-7 h-7 text-muted-foreground" />
        </div>
        <p className="font-medium">Aucun message</p>
        <p className="text-sm text-muted-foreground">Vos conversations avec les acheteurs apparaîtront ici.</p>
      </div>
    );
  }

  return (
    <div className="bg-card border border-border rounded-2xl overflow-hidden">
      {conversations.map((conv: any, i: number) => {
        const name = conv.otherUser?.name ?? 'Acheteur';
        const initials = name.split(' ').map((w: string) => w[0]).join('').toUpperCase().slice(0, 2);
        const hasUnread = conv.unreadCount > 0;
        return (
          <button key={conv.id} type="button"
            onClick={() => setLocation('/messages')}
            className={`w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-muted/50 transition-colors ${i > 0 ? 'border-t border-border' : ''}`}>
            {/* Listing thumbnail */}
            {conv.listing?.images?.[0] && (
              <img
                src={conv.listing.images[0]}
                alt={conv.listing.title ?? ''}
                className="w-12 h-9 rounded-lg object-cover flex-shrink-0 border border-border"
              />
            )}
            {/* Avatar (fallback when no image) */}
            {!conv.listing?.images?.[0] && (
              <div className={`w-11 h-11 rounded-full flex-shrink-0 flex items-center justify-center text-sm font-bold overflow-hidden ${hasUnread ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'}`}>
                {conv.otherUser?.avatarUrl
                  ? <img src={conv.otherUser.avatarUrl} alt="" className="w-full h-full object-cover" />
                  : initials}
              </div>
            )}
            {/* Content */}
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className={`text-sm truncate ${hasUnread ? 'font-semibold' : 'font-medium'}`}>{name}</span>
                {conv.lastMessage && (
                  <span className="text-xs text-muted-foreground flex-shrink-0">{formatTime(conv.lastMessage.createdAt)}</span>
                )}
              </div>
              {conv.listing?.title && (
                <p className="text-xs text-muted-foreground truncate">{conv.listing.title}</p>
              )}
              <p className={`text-xs truncate ${hasUnread ? 'text-foreground font-medium' : 'text-muted-foreground'}`}>
                {conv.lastMessage?.body ?? 'Démarrez la conversation…'}
              </p>
            </div>
            {/* Unread dot */}
            {hasUnread && (
              <span className="w-2.5 h-2.5 rounded-full bg-destructive flex-shrink-0" />
            )}
          </button>
        );
      })}
    </div>
  );
}

// ── Tab: Documentation ────────────────────────────────────────────────────────
function Documentation() {
  const { toast } = useToast();
  const [procurations, setProcurations] = React.useState<any[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [signing, setSigning] = React.useState<any | null>(null);
  const [signedName, setSignedName] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);

  const token = localStorage.getItem('automoto_token') ?? '';

  const fetchProcurations = useCallback(async () => {
    try {
      const res = await fetch('/api/procurations/my', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) setProcurations(await res.json());
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { fetchProcurations(); }, [fetchProcurations]);

  async function handleSign() {
    if (!signedName.trim()) {
      toast({ title: 'Nom requis', description: 'Veuillez saisir votre nom complet.', variant: 'destructive' });
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`/api/procurations/${signing.id}/sign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ signedName: signedName.trim() }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error ?? 'Erreur');
      }
      toast({ title: '✅ Procuration signée', description: 'Votre signature a bien été enregistrée.' });
      setSigning(null);
      setSignedName('');
      fetchProcurations();
    } catch (e: any) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    } finally {
      setSubmitting(false);
    }
  }

  function statusBadge(s: string) {
    if (s === 'pending') return { label: 'En attente d\'envoi', cls: 'bg-gray-100 text-gray-600 border-gray-200' };
    if (s === 'sent')    return { label: 'À signer',           cls: 'bg-amber-100 text-amber-700 border-amber-200' };
    if (s === 'signed')  return { label: 'Signée',             cls: 'bg-emerald-100 text-emerald-700 border-emerald-200' };
    return { label: s, cls: '' };
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-[#040e24] flex items-center justify-center flex-shrink-0">
          <FileText className="w-5 h-5 text-amber-400" />
        </div>
        <div>
          <h2 className="text-base font-semibold text-gray-900">Documentation</h2>
          <p className="text-sm text-muted-foreground">Documents liés à vos ventes et au service conciergerie AutoMoto.</p>
        </div>
      </div>

      {loading ? (
        <div className="space-y-3">{[1,2].map(i => <div key={i} className="h-20 rounded-xl bg-gray-100 animate-pulse" />)}</div>
      ) : procurations.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground">
          <FileText className="w-10 h-10 mx-auto mb-3 opacity-30" />
          <p className="text-sm">Aucun document pour le moment.</p>
          <p className="text-xs mt-1">Les procurations liées à vos annonces conciergerie apparaîtront ici.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {procurations.map((p: any) => {
            const { label, cls } = statusBadge(p.status);
            return (
              <div key={p.id} className="bg-white rounded-2xl border border-gray-200 p-5 flex items-start gap-4">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${p.status === 'signed' ? 'bg-emerald-50' : 'bg-gray-50'}`}>
                  {p.status === 'signed'
                    ? <CheckCircle className="w-5 h-5 text-emerald-600" />
                    : <FileText className="w-5 h-5 text-gray-400" />}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-sm font-semibold text-gray-900 truncate">
                      Procuration — {p.listing?.title ?? `Annonce #${p.listingId}`}
                    </p>
                    <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full border ${cls}`}>{label}</span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    Créée le {new Date(p.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}
                    {p.signedAt && ` · Signée le ${new Date(p.signedAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}`}
                    {p.signedAt && p.signedName && ` par ${p.signedName}`}
                  </p>
                  {p.status === 'pending' && (
                    <p className="text-xs text-gray-500 mt-1.5">En attente d'envoi par l'équipe AutoMoto. Vous recevrez une notification SMS dès qu'elle sera prête.</p>
                  )}
                </div>
                {p.status === 'sent' && (
                  <Button size="sm" onClick={() => { setSigning(p); setSignedName(''); }} className="shrink-0 gap-1.5">
                    ✍️ Signer
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Signing modal */}
      <Dialog open={!!signing} onOpenChange={open => { if (!open) { setSigning(null); setSignedName(''); } }}>
        <DialogContent className="max-w-2xl p-0 overflow-hidden">

          {/* Header */}
          <div className="bg-[#040e24] px-7 py-5 flex items-center gap-4">
            <div className="w-10 h-10 rounded-xl bg-amber-400/20 flex items-center justify-center flex-shrink-0">
              <FileText className="w-5 h-5 text-amber-400" />
            </div>
            <div>
              <DialogTitle className="text-white text-base font-semibold leading-tight">Procuration de mandat de vente</DialogTitle>
              <DialogDescription className="text-white/50 text-xs mt-0.5">
                {signing?.listing?.title ?? '—'}
              </DialogDescription>
            </div>
            <div className="ml-auto text-right">
              <p className="text-white/40 text-[10px] uppercase tracking-widest">Date</p>
              <p className="text-white/70 text-xs font-medium">
                {new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}
              </p>
            </div>
          </div>

          <div className="px-7 py-6 space-y-6">
            {/* Document body */}
            <div className="rounded-xl border border-gray-200 bg-gray-50/60 divide-y divide-gray-100 text-sm text-gray-700 leading-relaxed overflow-hidden">
              <div className="px-5 py-4">
                <p>
                  Je soussigné(e), autorise la société{' '}
                  <span className="font-semibold text-gray-900">AutoMoto</span> à agir en qualité de
                  mandataire exclusif pour la vente de mon véhicule :{' '}
                  <span className="font-semibold text-gray-900">{signing?.listing?.title ?? '—'}</span>.
                </p>
              </div>
              <div className="px-5 py-4 space-y-2.5">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">AutoMoto est habilitée à</p>
                <ul className="space-y-2">
                  {[
                    'Recevoir et traiter toutes les communications des acheteurs et concessionnaires en mon nom',
                    'Négocier le prix de vente dans le respect de mon prix minimum accepté',
                    'Coordonner les visites et essais du véhicule',
                    'Conclure la vente selon les conditions convenues avec moi',
                  ].map((item, i) => (
                    <li key={i} className="flex items-start gap-2.5">
                      <span className="w-5 h-5 rounded-full bg-[#040e24]/8 text-[#040e24] text-[10px] font-bold flex items-center justify-center flex-shrink-0 mt-0.5">{i + 1}</span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="px-5 py-4 bg-white">
                <p className="text-xs text-gray-500">
                  Cette procuration prend effet à compter de la signature électronique et reste valable
                  jusqu'à la conclusion de la vente ou jusqu'à révocation écrite de votre part.
                </p>
              </div>
            </div>

            {/* Signature zone */}
            <div className="rounded-xl border-2 border-dashed border-gray-200 bg-white px-5 py-5 space-y-3">
              <div className="flex items-center gap-2">
                <div className="w-5 h-5 rounded-full bg-amber-100 flex items-center justify-center flex-shrink-0">
                  <svg className="w-3 h-3 text-amber-600" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M16.862 4.487a2.032 2.032 0 112.872 2.872L7.5 19.594l-4 1 1-4 12.362-12.107z"/></svg>
                </div>
                <p className="text-xs font-semibold text-gray-700 uppercase tracking-wider">Zone de signature</p>
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-gray-900">Nom complet <span className="text-destructive">*</span></label>
                <Input
                  placeholder="Votre nom et prénom complets"
                  value={signedName}
                  onChange={e => setSignedName(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter' && !submitting) handleSign(); }}
                  className="text-base font-medium"
                />
              </div>
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                En saisissant votre nom complet et en cliquant sur <em>Signer</em>, vous reconnaissez avoir lu et accepté
                les conditions ci-dessus. Cette signature électronique a pleine valeur contractuelle.
              </p>
            </div>

            {/* Actions */}
            <div className="flex gap-3">
              <Button variant="outline" className="flex-1" onClick={() => { setSigning(null); setSignedName(''); }}>
                Annuler
              </Button>
              <Button className="flex-1 gap-2 bg-[#040e24] hover:bg-[#040e24]/90 text-white" onClick={handleSign} disabled={submitting || !signedName.trim()}>
                {submitting
                  ? <><Loader2 className="w-4 h-4 animate-spin" />Signature en cours…</>
                  : <><svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M16.862 4.487a2.032 2.032 0 112.872 2.872L7.5 19.594l-4 1 1-4 12.362-12.107z"/></svg>Signer la procuration</>}
              </Button>
            </div>
          </div>

        </DialogContent>
      </Dialog>
    </div>
  );
}

// ── Live selfie capture (getUserMedia, front camera only) ─────────────────────
export interface SelfieCaptureHandle { stop: () => void; }
type SelfieCaptureProps = { onCapture: (dataUrl: string) => void };

const SelfieCaptureWidget = React.forwardRef(
function SelfieCaptureWidget({ onCapture }: SelfieCaptureProps, ref: React.ForwardedRef<SelfieCaptureHandle>) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(true);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach(t => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  // Expose stop() so the parent can kill the stream without waiting for unmount
  useImperativeHandle(ref, () => ({ stop: stopCamera }), [stopCamera]);

  const startCamera = useCallback(async () => {
    setCameraError(null);
    setCameraReady(false);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.onloadedmetadata = () => setCameraReady(true);
      }
    } catch {
      setCameraError("Caméra inaccessible. Autorisez l'accès à la caméra dans les paramètres de votre navigateur.");
    }
  }, []);

  useEffect(() => {
    startCamera();

    // Stop camera when the user switches browser tabs or navigates away
    const onVisibilityChange = () => { if (document.hidden) stopCamera(); };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      stopCamera();
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [startCamera, stopCamera]);

  const capture = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    // Draw real (unmirrored) frame — correct orientation for biometric API
    canvas.getContext('2d')!.drawImage(video, 0, 0);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
    stopCamera();
    setPreview(dataUrl);
  };

  const retake = () => {
    setPreview(null);
    startCamera();
  };

  // Captured — confirm or retake
  if (preview) {
    return (
      <div className="rounded-xl border border-gray-200 overflow-hidden">
        {/* Mirror preview so it looks identical to the live feed */}
        <img src={preview} alt="Selfie" className="w-full h-56 object-cover" style={{ transform: 'scaleX(-1)' }} />
        <div className="flex gap-2 p-3 bg-gray-50">
          <Button variant="outline" size="sm" className="flex-1" onClick={retake}>
            <Camera className="w-3.5 h-3.5 mr-1.5" /> Reprendre
          </Button>
          <Button size="sm" className="flex-1 bg-[#040e24] text-white" onClick={() => { onCapture(preview); }}>
            <CheckCircle className="w-3.5 h-3.5 mr-1.5" /> Utiliser cette photo
          </Button>
        </div>
        <canvas ref={canvasRef} className="hidden" />
      </div>
    );
  }

  // Camera error
  if (cameraError) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-center space-y-3">
        <AlertCircle className="w-8 h-8 text-red-400 mx-auto" />
        <p className="text-sm text-red-700 leading-relaxed">{cameraError}</p>
        <Button variant="outline" size="sm" onClick={startCamera}>Réessayer</Button>
      </div>
    );
  }

  // Idle — camera was closed without capturing; show re-open prompt
  const closeCamera = () => {
    stopCamera();
    setCameraReady(false);
    setCameraOpen(false);
  };

  if (!cameraOpen) {
    return (
      <div className="rounded-xl border border-gray-200 overflow-hidden">
        <button
          type="button"
          onClick={() => { setCameraOpen(true); startCamera(); }}
          className="w-full flex flex-col items-center justify-center gap-3 py-10 bg-gray-50 hover:bg-gray-100 transition-colors"
        >
          <div className="w-12 h-12 rounded-full bg-[#040e24]/8 flex items-center justify-center">
            <Camera className="w-6 h-6 text-[#040e24]/50" />
          </div>
          <div className="text-center">
            <p className="text-sm font-semibold text-gray-800">Ouvrir la caméra</p>
            <p className="text-xs text-muted-foreground mt-0.5">Appuyez pour activer le selfie</p>
          </div>
        </button>
        <canvas ref={canvasRef} className="hidden" />
      </div>
    );
  }

  // Live viewfinder
  return (
    <div className="rounded-xl border border-gray-200 overflow-hidden bg-black">
      {/* Loading spinner while stream initialises */}
      {!cameraReady && (
        <div className="h-56 flex flex-col items-center justify-center gap-2">
          <Loader2 className="w-6 h-6 text-white/50 animate-spin" />
          <p className="text-xs text-white/40">Activation de la caméra…</p>
        </div>
      )}

      <div className={cameraReady ? 'relative' : 'hidden'}>
        {/* Mirror video for natural selfie feel */}
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className="w-full h-56 object-cover"
          style={{ transform: 'scaleX(-1)' }}
        />
        {/* Close / terminate camera button */}
        <button
          type="button"
          onClick={closeCamera}
          aria-label="Fermer la caméra"
          className="absolute top-2 right-2 w-8 h-8 rounded-full bg-black/60 hover:bg-black/80 flex items-center justify-center transition-colors"
        >
          <X className="w-4 h-4 text-white" />
        </button>
        {/* Oval face guide */}
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="w-32 h-40 rounded-full border-2 border-white/50 border-dashed" />
        </div>
        {/* Hint label */}
        <div className="absolute top-3 inset-x-0 flex justify-center pointer-events-none">
          <span className="text-[11px] text-white/90 bg-black/50 px-3 py-1 rounded-full">
            Centrez votre visage dans le cadre
          </span>
        </div>
      </div>

      {/* Shutter button */}
      {cameraReady && (
        <div className="flex justify-center py-4 bg-black/80">
          <button
            type="button"
            onClick={capture}
            aria-label="Prendre la photo"
            className="w-16 h-16 rounded-full border-4 border-white/70 bg-white/10 flex items-center justify-center hover:bg-white/20 active:scale-90 transition-all"
          >
            <div className="w-11 h-11 rounded-full bg-white" />
          </button>
        </div>
      )}

      <canvas ref={canvasRef} className="hidden" />
    </div>
  );
});

// ── Identity verification section (used inside Paramètres) ───────────────────
type VerifStatus = {
  configured: boolean;
  verified: boolean;
  verifiedAt: string | null;
  verifiedName: string | null;
  pendingReview: boolean;
};

type VerifStep = 'capture' | 'review';

function VerificationSection() {
  const token = localStorage.getItem('automoto_token') ?? '';
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<VerifStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [flowActive, setFlowActive] = useState(false);
  const [step, setStep] = useState<VerifStep>('selfie');
  const [selfie, setSelfie] = useState<string | null>(null);
  const [idFront, setIdFront] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<any>(null);
  const idRef = useRef<HTMLInputElement>(null);
  const selfieWidgetRef = useRef<SelfieCaptureHandle>(null);

  const fetchStatus = useCallback(async () => {
    setLoadingStatus(true);
    try {
      const res = await fetch('/api/verification/status', { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) setStatus(await res.json());
    } finally {
      setLoadingStatus(false);
    }
  }, [token]);

  useEffect(() => { fetchStatus(); }, [fetchStatus]);

  const toBase64 = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>, setter: (v: string) => void) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setter(await toBase64(file));
  };

  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      const res = await fetch('/api/verification/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ selfie, idFront }),
      });
      const data = await res.json();
      setResult(data);
      if (data.verified) {
        fetchStatus();
        // Refresh auth context so identity gate clears immediately
        queryClient.invalidateQueries();
      }
    } catch {
      toast({ title: 'Erreur réseau', variant: 'destructive' });
    } finally {
      setSubmitting(false);
    }
  };

  const resetFlow = () => {
    setStep('capture');
    setSelfie(null);
    setIdFront(null);
    setResult(null);
  };

  const startFlow = () => { resetFlow(); setFlowActive(true); };
  const cancelFlow = () => {
    // Explicitly kill the camera stream before unmounting the widget
    selfieWidgetRef.current?.stop();
    setFlowActive(false);
    resetFlow();
  };

  const STEPS: { key: VerifStep; label: string }[] = [
    { key: 'capture', label: 'Documents' },
    { key: 'review',  label: 'Confirmation' },
  ];
  const stepIdx = STEPS.findIndex(s => s.key === step);

  // ── Capture card ──────────────────────────────────────────────────────────
  function CaptureCard({
    title, hint, icon: Icon, value, inputRef, capture, onCapture, onClear,
  }: {
    title: string; hint: string; icon: React.ElementType;
    value: string | null; inputRef: React.RefObject<HTMLInputElement>;
    capture?: 'user' | 'environment';
    onCapture: (e: React.ChangeEvent<HTMLInputElement>) => void;
    onClear: () => void;
  }) {
    return (
      <div className="rounded-xl border border-gray-200 overflow-hidden">
        {value ? (
          <div className="relative">
            <img src={value} alt={title} className="w-full h-44 object-cover" />
            <button
              onClick={onClear}
              className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/60 flex items-center justify-center text-white hover:bg-black/80"
            >
              <X className="w-3.5 h-3.5" />
            </button>
            <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/60 to-transparent px-3 py-2">
              <p className="text-xs text-white font-medium flex items-center gap-1.5">
                <CheckCircle className="w-3.5 h-3.5 text-emerald-400" /> {title} capturé
              </p>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="w-full flex flex-col items-center justify-center gap-3 py-9 bg-gray-50 hover:bg-gray-100 transition-colors"
          >
            <div className="w-12 h-12 rounded-full bg-[#040e24]/8 flex items-center justify-center">
              <Icon className="w-6 h-6 text-[#040e24]/50" />
            </div>
            <div className="text-center">
              <p className="text-sm font-semibold text-gray-800">{title}</p>
              <p className="text-xs text-muted-foreground mt-0.5">{hint}</p>
            </div>
            <div className="flex items-center gap-1.5 text-xs text-[#040e24] font-medium border border-[#040e24]/20 rounded-lg px-3 py-1.5">
              <Upload className="w-3.5 h-3.5" /> Choisir / Prendre une photo
            </div>
          </button>
        )}
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          capture={capture}
          className="hidden"
          onChange={onCapture}
        />
      </div>
    );
  }

  // ── Loading ───────────────────────────────────────────────────────────────
  if (loadingStatus) {
    return <div className="h-20 rounded-xl bg-gray-100 animate-pulse" />;
  }

  const verified = status?.verified;
  const pending  = status?.pendingReview;

  // ── Status card (not in flow) ─────────────────────────────────────────────
  if (!flowActive) {
    return (
      <div className="space-y-3">
        {/* Status row */}
        <div className={`rounded-xl border p-4 flex items-center gap-4 ${
          verified ? 'bg-emerald-50 border-emerald-200'
          : pending ? 'bg-amber-50 border-amber-200'
          : 'bg-white border-gray-200'
        }`}>
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${
            verified ? 'bg-emerald-100' : pending ? 'bg-amber-100' : 'bg-gray-100'
          }`}>
            {verified
              ? <ShieldCheck className="w-5 h-5 text-emerald-600" />
              : pending
                ? <Shield className="w-5 h-5 text-amber-500" />
                : <Shield className="w-5 h-5 text-gray-400" />}
          </div>
          <div className="flex-1 min-w-0">
            <p className={`text-sm font-semibold ${
              verified ? 'text-emerald-800' : pending ? 'text-amber-800' : 'text-gray-900'
            }`}>
              {verified ? 'Identité vérifiée' : pending ? "En cours d'examen" : "Vérification d'identité"}
            </p>
            <p className={`text-xs mt-0.5 leading-relaxed ${
              verified ? 'text-emerald-600' : pending ? 'text-amber-600' : 'text-muted-foreground'
            }`}>
              {verified
                ? `Vérifié${status?.verifiedName ? ` · ${status.verifiedName}` : ''}${status?.verifiedAt ? ` · ${new Date(status.verifiedAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}` : ''}`
                : pending
                  ? 'Notre équipe examine vos documents — vous serez notifié par SMS.'
                  : 'Requis pour publier une annonce ou contacter un vendeur.'}
            </p>
          </div>
        </div>

        {/* Action button below the status card */}
        {!pending && (
          <button
            onClick={startFlow}
            className={`w-full flex items-center justify-center gap-2 py-2.5 rounded-xl border text-sm font-medium transition-colors ${
              verified
                ? 'border-gray-200 text-gray-600 hover:border-gray-300 hover:bg-gray-50'
                : 'border-[#040e24] text-[#040e24] bg-[#040e24]/4 hover:bg-[#040e24]/8'
            }`}
          >
            {verified ? (
              <>
                <CreditCard className="w-4 h-4" />
                Renouveler ma pièce d'identité
              </>
            ) : (
              <>
                <ShieldCheck className="w-4 h-4" />
                Commencer la vérification
              </>
            )}
          </button>
        )}
      </div>
    );
  }

  // ── Inline verification flow ──────────────────────────────────────────────
  return (
    <div className="rounded-xl border border-[#040e24]/20 overflow-hidden shadow-sm">

      {/* Dark header with step bar */}
      <div className="bg-[#040e24] px-5 py-4">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center flex-shrink-0">
              <Shield className="w-4 h-4 text-amber-400" />
            </div>
            <div>
              <p className="text-white text-sm font-semibold leading-tight">Vérification d'identité</p>
              <p className="text-white/40 text-[11px]">Propulsé par IA · Sécurisé et chiffré</p>
            </div>
          </div>
          {!result && (
            <button
              onClick={cancelFlow}
              className="text-white/40 hover:text-white/70 transition-colors text-xs"
            >
              Annuler
            </button>
          )}
        </div>

        {/* Step progress bar */}
        {!result && (
          <div className="flex gap-1.5">
            {STEPS.map((s, i) => (
              <div key={s.key} className="flex-1 flex flex-col gap-1">
                <div className={`h-1 rounded-full transition-all ${
                  i < stepIdx ? 'bg-emerald-400'
                  : i === stepIdx ? 'bg-amber-400'
                  : 'bg-white/15'
                }`} />
                <p className={`text-[10px] font-medium ${
                  i === stepIdx ? 'text-white/80'
                  : i < stepIdx ? 'text-emerald-400'
                  : 'text-white/25'
                }`}>{s.label}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Step content */}
      <div className="px-5 py-5 space-y-4 bg-white">

        {/* ── Result screen ── */}
        {result ? (
          <div className="text-center py-4 space-y-4">
            {result.verified ? (
              <>
                <div className="w-16 h-16 rounded-full bg-emerald-100 flex items-center justify-center mx-auto">
                  <ShieldCheck className="w-8 h-8 text-emerald-600" />
                </div>
                <div>
                  <p className="font-semibold text-gray-900">Identité confirmée</p>
                  <p className="text-sm text-muted-foreground mt-1">
                    {result.verifiedName ? `Bienvenue, ${result.verifiedName}.` : 'Votre identité a été confirmée.'}{' '}
                    Votre compte est maintenant vérifié.
                  </p>
                </div>
                <Button className="w-full bg-[#040e24] text-white" onClick={cancelFlow}>Fermer</Button>
              </>
            ) : result.pendingReview ? (
              <>
                <div className="w-16 h-16 rounded-full bg-amber-100 flex items-center justify-center mx-auto">
                  <Shield className="w-8 h-8 text-amber-500" />
                </div>
                <div>
                  <p className="font-semibold text-gray-900">Examen manuel requis</p>
                  <p className="text-sm text-muted-foreground mt-1">Nos équipes vont examiner vos documents et vous contacter par SMS.</p>
                </div>
                <Button className="w-full bg-[#040e24] text-white" onClick={cancelFlow}>Compris</Button>
              </>
            ) : (
              <>
                <div className="w-16 h-16 rounded-full bg-red-100 flex items-center justify-center mx-auto">
                  <XCircle className="w-8 h-8 text-red-500" />
                </div>
                <div>
                  <p className="font-semibold text-gray-900">Vérification échouée</p>
                  <p className="text-sm text-muted-foreground mt-1">{result.message ?? "Les documents fournis n'ont pas pu être validés. Veuillez réessayer."}</p>
                </div>
                <div className="flex gap-3">
                  <Button variant="outline" className="flex-1" onClick={cancelFlow}>Annuler</Button>
                  <Button className="flex-1 bg-[#040e24] text-white" onClick={resetFlow}>Réessayer</Button>
                </div>
              </>
            )}
          </div>
        ) : (
          <>
            {/* ── Step: Capture (selfie + ID side by side) ── */}
            {step === 'capture' && (
              <div className="space-y-4">
                <p className="text-xs text-muted-foreground">
                  Prenez votre selfie puis photographiez votre pièce d'identité.
                </p>

                <div className="grid grid-cols-2 gap-3">
                  {/* ── Left: Selfie ── */}
                  <div className="space-y-1.5">
                    <p className="text-xs font-semibold text-gray-700 flex items-center gap-1">
                      <ScanFace className="w-3.5 h-3.5 text-[#040e24]/60" /> Selfie
                    </p>
                    {selfie ? (
                      <div className="rounded-xl border border-emerald-200 overflow-hidden">
                        <img src={selfie} alt="Selfie" className="w-full h-36 object-cover" style={{ transform: 'scaleX(-1)' }} />
                        <div className="flex items-center justify-between px-3 py-2 bg-emerald-50">
                          <p className="text-[10px] text-emerald-700 font-medium flex items-center gap-1">
                            <CheckCircle className="w-3 h-3" /> Capturé
                          </p>
                          <button onClick={() => setSelfie(null)} className="text-[10px] text-gray-500 underline">
                            Reprendre
                          </button>
                        </div>
                      </div>
                    ) : (
                      <SelfieCaptureWidget ref={selfieWidgetRef} onCapture={setSelfie} />
                    )}
                  </div>

                  {/* ── Right: ID card ── */}
                  <div className={`space-y-1.5 transition-opacity ${selfie ? '' : 'opacity-40 pointer-events-none'}`}>
                    <p className="text-xs font-semibold text-gray-700 flex items-center gap-1">
                      <CreditCard className="w-3.5 h-3.5 text-[#040e24]/60" /> Pièce d'identité
                    </p>
                    <CaptureCard
                      title="CNI / Passeport" hint="Recto, texte lisible" icon={CreditCard}
                      value={idFront} inputRef={idRef} capture="environment"
                      onCapture={e => handleFile(e, setIdFront)} onClear={() => setIdFront(null)}
                    />
                  </div>
                </div>

                <Button
                  className="w-full bg-[#040e24] text-white"
                  disabled={!selfie || !idFront}
                  onClick={() => setStep('review')}
                >
                  Continuer
                </Button>
              </div>
            )}

            {/* ── Step: Review ── */}
            {step === 'review' && (
              <div className="space-y-4">
                <p className="text-sm font-semibold text-gray-900">Vérifiez vos documents</p>
                <div className="grid grid-cols-2 gap-3">
                  {[
                    { label: 'Selfie', src: selfie },
                    { label: "Pièce d'identité", src: idFront },
                  ].map(({ label, src }) => (
                    <div key={label} className="space-y-1">
                      <div className="rounded-lg overflow-hidden border border-gray-200 aspect-[4/3] bg-gray-50">
                        {src && <img src={src} alt={label} className="w-full h-full object-cover" />}
                      </div>
                      <p className="text-[10px] text-center text-muted-foreground">{label}</p>
                    </div>
                  ))}
                </div>
                <div className="rounded-xl bg-gray-50 border border-gray-200 px-4 py-3 text-xs text-gray-600 flex items-start gap-2.5">
                  <Info className="w-3.5 h-3.5 text-gray-400 flex-shrink-0 mt-0.5" />
                  <p>Vos documents sont transmis de manière chiffrée et ne sont pas conservés après la vérification. L'analyse est effectuée par IA puis validée par notre équipe si nécessaire.</p>
                </div>
                <div className="flex gap-3">
                  <Button variant="outline" className="flex-1" onClick={() => setStep('capture')}>Retour</Button>
                  <Button
                    className="flex-1 bg-[#040e24] text-white gap-2"
                    onClick={handleSubmit}
                    disabled={submitting}
                  >
                    {submitting
                      ? <><Loader2 className="w-4 h-4 animate-spin" />Analyse en cours…</>
                      : <><ShieldCheck className="w-4 h-4" />Soumettre</>}
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// ── Notification preferences panel ───────────────────────────────────────────
const NOTIF_PREF_LABELS: Record<string, { label: string; description: string }> = {
  listing_expiry:   { label: "Expiration d'annonce",    description: "Rappel 3 jours avant l'expiration de vos annonces" },
  boost_expiry:     { label: 'Expiration de boost',     description: "Rappel avant l'expiration de votre boost de visibilité" },
  messages:         { label: 'Nouveaux messages',       description: 'Quand un utilisateur vous envoie un message' },
  offers:           { label: 'Offres reçues',           description: 'Quand un acheteur vous fait une proposition de prix' },
  availability:     { label: 'Disponibilité véhicule',  description: 'Quand un véhicule que vous suivez devient disponible' },
  price_drop:       { label: 'Baisse de prix',          description: "Quand le prix d'un véhicule favori baisse" },
  listing_approved: { label: "Approbation d'annonce",   description: 'Quand votre annonce est approuvée ou refusée' },
  search_alerts:    { label: 'Alertes de recherche',    description: 'Nouvelles annonces correspondant à vos critères sauvegardés' },
};

const CATEGORY_KEYS = Object.keys(NOTIF_PREF_LABELS);

function NotifPrefsPanel() {
  const [prefs, setPrefs]       = React.useState<Record<string, boolean> | null>(null);
  const [saving, setSaving]     = React.useState<string | null>(null);
  const [bulkSaving, setBulkSaving] = React.useState(false);
  const [loading, setLoading]   = React.useState(true);
  const [loadError, setLoadError] = React.useState(false);

  React.useEffect(() => {
    setLoading(true);
    setLoadError(false);
    fetch('/api/notifications/prefs')
      .then(r => r.ok ? r.json() : Promise.reject(r.status))
      .then(data => { setPrefs(data); setLoading(false); })
      .catch(() => { setLoadError(true); setLoading(false); });
  }, []);

  const toggle = async (key: string, val: boolean) => {
    setSaving(key);
    const prev = prefs;
    setPrefs(p => p ? { ...p, [key]: val } : p);
    try {
      const r = await fetch('/api/notifications/prefs', {
        method:  'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ [key]: val }),
      });
      if (!r.ok) throw new Error();
    } catch {
      setPrefs(prev); // revert on error
    }
    setSaving(null);
  };

  const bulkToggle = async (val: boolean) => {
    setBulkSaving(true);
    const prev = prefs;
    const patch: Record<string, boolean> = {};
    CATEGORY_KEYS.forEach(k => { patch[k] = val; });
    setPrefs(p => p ? { ...p, ...patch } : p);
    try {
      const r = await fetch('/api/notifications/prefs', {
        method:  'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify(patch),
      });
      if (!r.ok) throw new Error();
    } catch {
      setPrefs(prev);
    }
    setBulkSaving(false);
  };

  if (loading) return (
    <div className="border-t pt-6 space-y-4 animate-pulse">
      {[1,2,3].map(i => <div key={i} className="h-10 bg-muted rounded-xl" />)}
    </div>
  );

  if (loadError) return (
    <div className="border-t pt-6">
      <p className="text-xs text-destructive">Impossible de charger les préférences. Réessayez plus tard.</p>
    </div>
  );

  if (!prefs) return null;

  const pushEnabled = prefs.push_enabled !== false;

  return (
    <div className="border-t pt-6 space-y-4">
      <div>
        <p className="text-sm font-medium text-foreground">Notifications push</p>
        <p className="text-xs text-muted-foreground mt-0.5">Choisissez les alertes que vous souhaitez recevoir.</p>
      </div>

      {/* Master push toggle */}
      <div className="flex items-center justify-between gap-4 pb-2 border-b border-border">
        <div className="min-w-0">
          <p className="text-sm font-medium text-foreground">Activer les notifications push</p>
          <p className="text-xs text-muted-foreground">Recevoir des notifications dans votre navigateur</p>
        </div>
        <Switch
          checked={pushEnabled}
          onCheckedChange={val => toggle('push_enabled', val)}
          disabled={saving === 'push_enabled'}
          aria-label="Activer les notifications push"
        />
      </div>

      {/* Category toggles — dimmed when push is disabled */}
      <div className={`space-y-4 transition-opacity ${pushEnabled ? '' : 'opacity-50 pointer-events-none'}`}>
        {CATEGORY_KEYS.map(key => {
          const { label, description } = NOTIF_PREF_LABELS[key];
          return (
            <div key={key} className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">{label}</p>
                <p className="text-xs text-muted-foreground">{description}</p>
              </div>
              <button
                type="button"
                aria-label={label}
                onClick={() => toggle(key, !prefs[key])}
                disabled={saving === key}
                className={`relative w-11 h-6 rounded-full transition-colors flex-shrink-0 focus:outline-none focus:ring-2 focus:ring-primary/30 ${prefs[key] ? 'bg-accent' : 'bg-gray-200'}`}
              >
                <span
                  className={`absolute top-1 left-1 w-4 h-4 rounded-full bg-white shadow transition-transform duration-200 ${prefs[key] ? 'translate-x-5' : 'translate-x-0'}`}
                />
              </button>
            </div>
          );
        })}

        {/* Bulk toggles */}
        <div className="flex items-center gap-1.5 pt-1 text-xs text-muted-foreground">
          <button
            type="button"
            disabled={bulkSaving}
            onClick={() => bulkToggle(true)}
            className="hover:text-foreground underline underline-offset-2 disabled:opacity-50"
          >
            Tout activer
          </button>
          <span>·</span>
          <button
            type="button"
            disabled={bulkSaving}
            onClick={() => bulkToggle(false)}
            className="hover:text-foreground underline underline-offset-2 disabled:opacity-50"
          >
            Tout désactiver
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Inline blog/guide post manager (used inside Paramètres) ──────────────────
function InlinePostManager({ type, dealer, dealerId }: {
  type: 'blog' | 'guide';
  dealer: any;
  dealerId: number;
}) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const postsKey = type === 'blog' ? 'blogPosts' : 'guidePosts';

  const posts: any[] = React.useMemo(() => {
    try {
      const opts = JSON.parse(dealer?.displayOptions ?? '{}');
      return Array.isArray(opts[postsKey]) ? opts[postsKey] : [];
    } catch { return []; }
  }, [dealer?.displayOptions, postsKey]);

  const [adding,       setAdding]       = useState(false);
  const [editId,       setEditId]       = useState<string | null>(null);
  const [newTitle,     setNewTitle]     = useState('');
  const [newIntro,     setNewIntro]     = useState('');
  const [newBody,      setNewBody]      = useState('');
  const [newImage,     setNewImage]     = useState('');
  const [newSlug,      setNewSlug]      = useState('');
  const [newMetaTitle, setNewMetaTitle] = useState('');
  const [newMetaDesc,  setNewMetaDesc]  = useState('');
  const [uploading, setUploading] = useState(false);
  const [saving,    setSaving]    = useState(false);

  const saveList = async (list: any[]) => {
    setSaving(true);
    try {
      const cur = (() => { try { return JSON.parse(dealer?.displayOptions ?? '{}'); } catch { return {}; } })();
      await customFetch(`/api/dealers/${dealerId}`, {
        method: 'PATCH',
        body: JSON.stringify({ displayOptions: JSON.stringify({ ...cur, [postsKey]: list }) }),
      });
      qc.invalidateQueries({ queryKey: ['/api/dealers/my'] });
      toast({ title: 'Sauvegardé ✓' });
    } catch { toast({ title: 'Erreur', variant: 'destructive' }); }
    setSaving(false);
  };

  const resetForm = () => {
    setAdding(false); setEditId(null);
    setNewTitle(''); setNewIntro(''); setNewBody(''); setNewImage('');
    setNewSlug(''); setNewMetaTitle(''); setNewMetaDesc('');
  };

  const startEdit = (post: any) => {
    setEditId(post.id); setNewTitle(post.title ?? ''); setNewIntro(post.intro ?? '');
    setNewBody(post.body ?? ''); setNewImage(post.coverImage ?? '');
    setNewSlug(post.slug ?? ''); setNewMetaTitle(post.metaTitle ?? ''); setNewMetaDesc(post.metaDescription ?? '');
    setAdding(true);
  };

  // auto-generate a slug from the title
  const toSlug = (s: string) => s.toLowerCase().trim()
    .replace(/[àâä]/g, 'a').replace(/[éèêë]/g, 'e').replace(/[îï]/g, 'i')
    .replace(/[ôö]/g, 'o').replace(/[ùûü]/g, 'u').replace(/ç/g, 'c')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

  const submitPost = async () => {
    if (!newTitle.trim()) return;
    const slug = newSlug.trim() || toSlug(newTitle.trim());
    const post = {
      id:              editId ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      title:           newTitle.trim(),
      intro:           newIntro.trim(),
      body:            newBody.trim(),
      coverImage:      newImage,
      slug,
      metaTitle:       newMetaTitle.trim() || newTitle.trim(),
      metaDescription: newMetaDesc.trim() || newIntro.trim(),
      sections:        [],
      createdAt:  editId
        ? (posts.find((p: any) => p.id === editId)?.createdAt ?? new Date().toISOString())
        : new Date().toISOString(),
    };
    const updated = editId
      ? posts.map((p: any) => p.id === editId ? post : p)
      : [post, ...posts];
    await saveList(updated);
    resetForm();
  };

  const deletePost = async (id: string, title: string) => {
    if (!confirm(`Supprimer "${title}" ?`)) return;
    await saveList(posts.filter((p: any) => p.id !== id));
  };

  const handleImageUpload = async (file: File) => {
    setUploading(true);
    try {
      const token = localStorage.getItem('automoto_token') ?? '';
      const { uploadURL, objectPath } = await requestPresignedUrl(file, token);
      await uploadToPresignedUrl(file, uploadURL);
      setNewImage(`/api/storage/objects/${objectPath}`);
    } catch { toast({ title: 'Erreur upload', variant: 'destructive' }); }
    setUploading(false);
  };

  const fmt = (d: string) => { try { return new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }); } catch { return ''; } };

  return (
    <div className="mt-2 space-y-2">
      {posts.length === 0 && !adding && (
        <p className="text-xs text-muted-foreground py-2 pl-1">Aucun article pour le moment.</p>
      )}

      {posts.map((post: any) => (
        <div key={post.id} className="flex items-start gap-3 p-3 rounded-xl border border-border bg-background">
          {post.coverImage && (
            <img src={post.coverImage} alt="" className="w-14 h-10 object-cover rounded-lg flex-shrink-0" />
          )}
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-foreground truncate">{post.title}</p>
            <p className="text-[10px] text-muted-foreground">{fmt(post.createdAt)}</p>
            {post.intro && <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">{post.intro}</p>}
          </div>
          <div className="flex items-center gap-1 flex-shrink-0">
            <button onClick={() => startEdit(post)}
              className="w-7 h-7 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-muted transition-colors">
              <Pencil className="w-3.5 h-3.5" />
            </button>
            <button onClick={() => deletePost(post.id, post.title)}
              className="w-7 h-7 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors">
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      ))}

      {adding ? (
        <div className="space-y-2.5 p-3 rounded-xl border border-accent/30 bg-accent/5">
          <p className="text-xs font-semibold text-foreground mb-1">
            {editId ? "Modifier l'article" : type === 'blog' ? 'Nouvel article de blog' : 'Nouveau guide'}
          </p>

          {/* Cover image */}
          {newImage ? (
            <div className="relative rounded-lg overflow-hidden h-28 mb-1">
              <img src={newImage} alt="" className="w-full h-full object-cover" />
              <button onClick={() => setNewImage('')}
                className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/60 text-white text-xs flex items-center justify-center hover:bg-red-600 transition-colors">
                ×
              </button>
            </div>
          ) : (
            <label className="flex items-center gap-2 h-10 px-3 rounded-lg border border-dashed border-border hover:border-accent cursor-pointer transition-colors text-muted-foreground hover:text-accent text-xs">
              {uploading
                ? <><Loader2 className="w-3 h-3 animate-spin" />Téléchargement…</>
                : <><ImagePlus className="w-3 h-3" />Ajouter une image de couverture</>
              }
              <input type="file" accept="image/*" className="hidden" disabled={uploading}
                onChange={e => { const f = e.target.files?.[0]; if (f) handleImageUpload(f); e.target.value = ''; }} />
            </label>
          )}

          <input value={newTitle} onChange={e => setNewTitle(e.target.value)}
            placeholder="Titre *" autoFocus
            className="w-full px-3 py-2 text-sm rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-accent" />
          <textarea value={newIntro} onChange={e => setNewIntro(e.target.value)}
            placeholder="Introduction courte" rows={2}
            className="w-full px-3 py-2 text-sm rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-accent resize-none" />
          <textarea value={newBody} onChange={e => setNewBody(e.target.value)}
            placeholder="Corps de l'article" rows={6}
            className="w-full px-3 py-2 text-sm rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-accent resize-none" />

          {/* SEO */}
          <div className="border-t border-border/60 pt-2.5 space-y-2">
            <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">SEO</p>
            <input value={newSlug} onChange={e => setNewSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'))}
              placeholder={`URL — ex. : ${toSlug(newTitle || (type === 'blog' ? 'mon-article' : 'mon-guide'))}`}
              className="w-full px-3 py-2 text-sm rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-accent font-mono" />
            <input value={newMetaTitle} onChange={e => setNewMetaTitle(e.target.value)}
              placeholder={`Titre SEO (défaut : titre de l'article)`}
              maxLength={70}
              className="w-full px-3 py-2 text-sm rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-accent" />
            <div>
              <textarea value={newMetaDesc} onChange={e => setNewMetaDesc(e.target.value)}
                placeholder="Méta description (défaut : introduction)"
                rows={2} maxLength={160}
                className="w-full px-3 py-2 text-sm rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-accent resize-none" />
              <p className="text-[10px] text-muted-foreground text-right -mt-0.5">{newMetaDesc.length}/160</p>
            </div>
          </div>

          <div className="flex gap-2 pt-1">
            <button onClick={submitPost} disabled={saving || !newTitle.trim()}
              className="flex items-center gap-1.5 px-4 py-2 bg-accent text-accent-foreground rounded-lg text-xs font-medium hover:bg-accent/90 disabled:opacity-50 transition-colors">
              {saving ? <Loader2 className="w-3 h-3 animate-spin" /> : <CheckCircle className="w-3 h-3" />}
              {editId ? 'Mettre à jour' : 'Publier'}
            </button>
            <button onClick={resetForm}
              className="px-4 py-2 rounded-lg text-xs text-muted-foreground hover:bg-muted transition-colors">
              Annuler
            </button>
          </div>
        </div>
      ) : (
        <button onClick={() => setAdding(true)}
          className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl border border-dashed border-border hover:border-accent text-muted-foreground hover:text-accent transition-colors text-xs font-medium">
          <Plus className="w-3.5 h-3.5" />
          {type === 'blog' ? 'Ajouter un article' : 'Ajouter un guide'}
        </button>
      )}
    </div>
  );
}

// ── Tab: Paramètres ───────────────────────────────────────────────────────────
// ── BlockedUsersSection ───────────────────────────────────────────────────────
function BlockedUsersSection() {
  const { toast } = useToast();
  const [blocked, setBlocked] = React.useState<Array<{ id: number; name: string | null; phone: string }> | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError]     = React.useState(false);
  const unblockUser = useUnblockUser();

  const fetchBlocked = React.useCallback(() => {
    setLoading(true);
    setError(false);
    const token = localStorage.getItem('automoto_token') ?? '';
    fetch('/api/users/blocked', { headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.ok ? r.json() : Promise.reject(r.status))
      .then(data => { setBlocked(data); setLoading(false); })
      .catch(() => { setError(true); setLoading(false); });
  }, []);

  React.useEffect(() => { fetchBlocked(); }, [fetchBlocked]);

  const handleUnblock = (userId: number) => {
    unblockUser.mutate(
      { userId },
      {
        onSuccess: () => {
          toast({ title: 'Utilisateur débloqué' });
          setBlocked(prev => prev ? prev.filter(u => u.id !== userId) : prev);
        },
        onError: () => toast({ title: 'Erreur', description: 'Impossible de débloquer.', variant: 'destructive' }),
      },
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Ban className="w-4 h-4 text-muted-foreground" />
        <p className="text-sm font-semibold text-foreground">Utilisateurs bloqués</p>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 py-3 text-sm text-muted-foreground">
          <Loader2 className="w-4 h-4 animate-spin" />Chargement…
        </div>
      ) : error ? (
        <p className="text-sm text-destructive">Impossible de charger la liste.</p>
      ) : !blocked || blocked.length === 0 ? (
        <p className="text-sm text-muted-foreground">Vous n'avez bloqué aucun utilisateur.</p>
      ) : (
        <div className="divide-y divide-border rounded-xl border overflow-hidden">
          {blocked.map(u => (
            <div key={u.id} className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="text-sm font-medium truncate">{u.name ?? 'Utilisateur inconnu'}</p>
                <p className="text-xs text-muted-foreground">{u.phone}</p>
              </div>
              <Button
                size="sm"
                variant="outline"
                className="shrink-0 text-xs border-destructive/40 text-destructive hover:bg-destructive/5"
                onClick={() => handleUnblock(u.id)}
                disabled={unblockUser.isPending}
              >
                Débloquer
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── ParrainageSection ─────────────────────────────────────────────────────────
function ParrainageSection() {
  const { toast } = useToast();
  const [referralData, setReferralData] = React.useState<{
    code: string;
    referralLink: string;
    totalReferrals: number;
    totalCredits: number;
  } | null>(null);
  const [referrals, setReferrals] = React.useState<Array<{ id: number; name: string | null; createdAt: string }>>([]);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    const token = localStorage.getItem('automoto_token') ?? '';
    const headers = { Authorization: `Bearer ${token}` };
    Promise.all([
      fetch('/api/users/me/referral', { headers }).then(r => r.ok ? r.json() : null),
      fetch('/api/users/me/referrals', { headers }).then(r => r.ok ? r.json() : []),
    ]).then(([data, list]) => {
      if (data) setReferralData(data);
      if (Array.isArray(list)) setReferrals(list);
      setLoading(false);
    }).catch(() => setLoading(false));
  }, []);

  const copyToClipboard = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: `${label} copié !` });
    } catch {
      toast({ title: 'Impossible de copier', variant: 'destructive' });
    }
  };

  const handleShare = async () => {
    if (!referralData) return;
    const shareData = {
      title: 'AutoMoto — Rejoignez-moi !',
      text: `Inscrivez-vous sur AutoMoto avec mon lien de parrainage et déposez vos annonces gratuitement.`,
      url: referralData.referralLink,
    };
    if (navigator.share) {
      try { await navigator.share(shareData); } catch {}
    } else {
      await copyToClipboard(referralData.referralLink, 'Lien de parrainage');
    }
  };

  if (loading) return (
    <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
      <Loader2 className="w-4 h-4 animate-spin" />Chargement…
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Gift className="w-4 h-4 text-muted-foreground" />
        <p className="text-sm font-semibold text-foreground">Parrainage</p>
      </div>

      {/* Info banner */}
      <div className="rounded-xl bg-accent/10 border border-accent/20 p-4 space-y-1">
        <p className="text-sm font-medium text-accent">Gagnez 500 crédits pour chaque ami inscrit</p>
        <p className="text-xs text-muted-foreground">Partagez votre lien unique — chaque nouvel utilisateur inscrit vous rapporte 500 crédits de parrainage.</p>
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-xl border border-border bg-muted/30 p-3 text-center">
          <p className="text-2xl font-bold">{referralData?.totalReferrals ?? 0}</p>
          <p className="text-xs text-muted-foreground mt-0.5">Amis parrainés</p>
        </div>
        <div className="rounded-xl border border-border bg-muted/30 p-3 text-center">
          <p className="text-2xl font-bold">{referralData?.totalCredits ?? 0}</p>
          <p className="text-xs text-muted-foreground mt-0.5">Crédits gagnés</p>
        </div>
      </div>

      {/* Code */}
      {referralData && (
        <div className="space-y-2">
          <Label className="text-xs text-muted-foreground">Votre code de parrainage</Label>
          <div className="flex items-center gap-2">
            <Input value={referralData.code} readOnly className="font-mono font-bold tracking-widest text-center bg-muted" />
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="shrink-0"
              onClick={() => copyToClipboard(referralData.code, 'Code')}
            >
              <Copy className="w-4 h-4" />
            </Button>
          </div>
        </div>
      )}

      {/* Link */}
      {referralData && (
        <div className="space-y-2">
          <Label className="text-xs text-muted-foreground">Lien de parrainage</Label>
          <div className="flex items-center gap-2">
            <Input value={referralData.referralLink} readOnly className="text-xs bg-muted truncate" />
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="shrink-0"
              onClick={() => copyToClipboard(referralData.referralLink, 'Lien')}
            >
              <Copy className="w-4 h-4" />
            </Button>
          </div>
          <Button
            type="button"
            className="w-full bg-accent text-accent-foreground hover:bg-accent/90"
            onClick={handleShare}
          >
            <Share2 className="w-4 h-4 mr-2" />
            Partager mon lien
          </Button>
        </div>
      )}

      {/* Referred users list */}
      {referrals.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-muted-foreground" />
            <p className="text-xs font-medium text-muted-foreground">Amis parrainés</p>
          </div>
          <div className="divide-y divide-border rounded-xl border overflow-hidden">
            {referrals.map(r => (
              <div key={r.id} className="flex items-center justify-between px-4 py-2.5">
                <p className="text-sm font-medium">{r.name ?? 'Utilisateur'}</p>
                <p className="text-xs text-muted-foreground">
                  {new Date(r.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function Parametres() {
  const { user, logout } = useAuth();
  const [, setLocation] = useLocation();
  const { mutate: updateMe, isPending } = useUpdateMe();
  const { data: myDealer } = useGetMyDealer();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [email, setEmail] = useState(user?.email ?? '');
  const [bio, setBio]           = useState((user as any)?.bio ?? '');
  const [contactHours, setContactHours] = useState((user as any)?.contactHours ?? '');
  const [vacationMode, setVacationMode] = useState<boolean>((user as any)?.vacationMode ?? false);
  const [vacationMessage, setVacationMessage] = useState<string>((user as any)?.vacationMessage ?? '');
  const [autoReplyEnabled, setAutoReplyEnabled] = useState<boolean>((user as any)?.autoReplyEnabled ?? false);
  const [autoReplyMessage, setAutoReplyMessage] = useState<string>((user as any)?.autoReplyMessage ?? '');
  const [expandedPost, setExpandedPost] = useState<'blog' | 'guide' | null>(null);

  // ── Phone-change OTP flow ─────────────────────────────────────────────────
  type PhonePhase = 'locked' | 'entering' | 'requesting' | 'otp-sent' | 'verifying';
  const [phonePhase, setPhonePhase] = useState<PhonePhase>('locked');
  const [newPhone, setNewPhone]     = useState('');
  const [phoneOtp, setPhoneOtp]     = useState('');
  const [phoneError, setPhoneError] = useState<string | null>(null);

  const startPhoneEdit = () => { setPhonePhase('entering'); setNewPhone(''); setPhoneOtp(''); setPhoneError(null); };
  const cancelPhoneEdit = () => { setPhonePhase('locked'); setNewPhone(''); setPhoneOtp(''); setPhoneError(null); };

  const sendPhoneOtp = async () => {
    const phone = newPhone.trim();
    if (!phone) return;
    setPhonePhase('requesting');
    setPhoneError(null);
    try {
      const res = await fetch('/api/auth/otp/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone }),
      });
      if (!res.ok) throw new Error('send_failed');
      setPhoneOtp('');
      setPhonePhase('otp-sent');
    } catch {
      setPhoneError("Impossible d'envoyer le code. Veuillez réessayer.");
      setPhonePhase('entering');
    }
  };

  const submitPhoneChange = async () => {
    const phone = newPhone.trim();
    const otp   = phoneOtp.trim();
    if (!phone || !otp) return;
    setPhonePhase('verifying');
    setPhoneError(null);
    try {
      const token = localStorage.getItem('automoto_token') ?? '';
      const res = await fetch('/api/users/me/change-phone', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ newPhone: phone, otp }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPhoneError(data.error ?? 'Erreur. Veuillez réessayer.');
        setPhonePhase('otp-sent');
      } else {
        await queryClient.invalidateQueries({ queryKey: ['/api/auth/me'] });
        toast({ title: 'Numéro mis à jour — veuillez relancer la vérification d\'identité.' });
        cancelPhoneEdit();
      }
    } catch {
      setPhoneError('Erreur de connexion. Veuillez réessayer.');
      setPhonePhase('otp-sent');
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    updateMe(
      {
        data: {
          email: email || undefined,
          bio: bio || undefined,
          contactHours: contactHours || undefined,
          vacationMode,
          vacationMessage: vacationMessage || undefined,
          autoReplyEnabled,
          autoReplyMessage: autoReplyMessage || undefined,
        },
      },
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
    <div className="space-y-8">

      {/* ── Phone warning banner ── */}
      {!user?.phone && (
        <Alert className="border-amber-300 bg-amber-50 text-amber-900">
          <AlertTriangle className="w-4 h-4 text-amber-600" />
          <AlertDescription className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm">
            <span>Vous n'avez pas de numéro de téléphone enregistré — les acheteurs ne pourront pas vous appeler.</span>
            <a
              href="#phone-field"
              onClick={e => { e.preventDefault(); document.getElementById('phone-field')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); document.getElementById('phone-field')?.focus(); }}
              className="font-medium underline underline-offset-2 hover:text-amber-700 whitespace-nowrap"
            >
              Compléter mon profil →
            </a>
          </AlertDescription>
        </Alert>
      )}

      {/* Identity verification */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <Shield className="w-4 h-4 text-muted-foreground" />
          <p className="text-sm font-semibold text-foreground">Vérification d'identité</p>
        </div>
        <VerificationSection />
      </div>

      <div className="border-t" />

      {user?.identityVerifiedAt ? (
        /* ── Verified: all fields locked — re-verify to change anything ── */
        <div className="space-y-5">
          <div className="space-y-1.5">
            <Label htmlFor="phone-field">Numéro WhatsApp</Label>
            <Input id="phone-field" value={user?.phone ?? ''} disabled className="bg-muted" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="name">Nom complet</Label>
            <Input id="name" value={name} disabled className="bg-muted" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="email">Email (facultatif)</Label>
            <Input id="email" type="email" value={email || '—'} disabled className="bg-muted" />
          </div>
          <p className="text-xs text-muted-foreground">
            Vos informations sont verrouillées après vérification. Pour les modifier, lancez une nouvelle vérification d'identité ci-dessus.
          </p>
        </div>
      ) : (
        /* ── Not yet verified: fields editable ── */
        <form onSubmit={handleSave} className="space-y-5">

          {/* ── Phone — changeable via OTP + mobile-registry check ── */}
          <div className="space-y-1.5">
            <Label htmlFor="phone">Numéro WhatsApp</Label>
            {phonePhase === 'entering' || phonePhase === 'requesting' ? (
              <div className="space-y-2">
                <Input
                  value={newPhone}
                  onChange={e => setNewPhone(e.target.value)}
                  placeholder="+225XXXXXXXXXX"
                  disabled={phonePhase === 'requesting'}
                  inputMode="tel"
                />
                {phoneError && <p className="text-xs text-destructive">{phoneError}</p>}
                <div className="flex gap-2">
                  <Button type="button" variant="outline" size="sm" className="flex-1" onClick={cancelPhoneEdit}>Annuler</Button>
                  <Button
                    type="button" size="sm" className="flex-1 bg-primary text-primary-foreground"
                    disabled={phonePhase === 'requesting' || !newPhone.trim()}
                    onClick={sendPhoneOtp}
                  >
                    {phonePhase === 'requesting' ? <><Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />Envoi…</> : 'Envoyer le code'}
                  </Button>
                </div>
              </div>
            ) : phonePhase === 'otp-sent' || phonePhase === 'verifying' ? (
              <div className="space-y-2">
                <Input value={newPhone} disabled className="bg-muted" />
                <Input
                  value={phoneOtp}
                  onChange={e => setPhoneOtp(e.target.value)}
                  placeholder="Code reçu sur le nouveau numéro"
                  maxLength={6}
                  disabled={phonePhase === 'verifying'}
                  inputMode="numeric"
                />
                {phoneError && <p className="text-xs text-destructive">{phoneError}</p>}
                <div className="flex gap-2">
                  <Button type="button" variant="outline" size="sm" className="flex-1" onClick={cancelPhoneEdit} disabled={phonePhase === 'verifying'}>Annuler</Button>
                  <Button
                    type="button" size="sm" className="flex-1 bg-primary text-primary-foreground"
                    disabled={phonePhase === 'verifying' || !phoneOtp.trim()}
                    onClick={submitPhoneChange}
                  >
                    {phonePhase === 'verifying' ? <><Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />Vérification…</> : 'Confirmer'}
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <div className="flex items-center gap-2">
                  <Input id="phone-field" value={user?.phone ?? ''} disabled className="bg-muted flex-1" />
                  <Button type="button" variant="outline" size="sm" className="shrink-0 text-xs" onClick={startPhoneEdit}>
                    Modifier
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">Le nouveau numéro doit être enregistré à votre nom.</p>
              </>
            )}
          </div>

          {/* ── Name — permanently locked ── */}
          <div className="space-y-1.5">
            <Label htmlFor="name">Nom complet</Label>
            <Input id="name" value={user?.name ?? ''} disabled className="bg-muted" />
            <p className="text-xs text-muted-foreground">Le nom ne peut pas être modifié.</p>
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
          <div className="space-y-1.5">
            <Label htmlFor="bio">À propos de vous (optionnel)</Label>
            <textarea
              id="bio"
              value={bio}
              onChange={e => setBio(e.target.value.slice(0, 300))}
              placeholder="Décrivez-vous en quelques mots..."
              maxLength={300}
              rows={3}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 resize-none"
            />
            <p className="text-xs text-muted-foreground text-right">{bio.length}/300</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="contactHours">Heures de contact préférées</Label>
            <Input
              id="contactHours"
              value={contactHours}
              onChange={e => setContactHours(e.target.value.slice(0, 100))}
              placeholder="ex: Lun-Ven 8h-18h ou Weekends uniquement"
              maxLength={100}
            />
            <p className="text-xs text-muted-foreground text-right">{contactHours.length}/100</p>
          </div>
          {/* ── Mode vacances ── */}
          <div className="space-y-3 rounded-lg border border-border p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <Label htmlFor="vacationMode" className="text-sm font-medium cursor-pointer">Mode vacances</Label>
                <p className="text-xs text-muted-foreground mt-0.5">Avertit les acheteurs que vous êtes absent</p>
              </div>
              <Switch
                id="vacationMode"
                checked={vacationMode}
                onCheckedChange={setVacationMode}
              />
            </div>
            {vacationMode && (
              <div className="space-y-1.5">
                <Label htmlFor="vacationMessage">Message personnalisé (optionnel)</Label>
                <textarea
                  id="vacationMessage"
                  value={vacationMessage}
                  onChange={e => setVacationMessage(e.target.value.slice(0, 300))}
                  placeholder="ex: De retour le 15 août"
                  maxLength={300}
                  rows={2}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 resize-none"
                />
                <p className="text-xs text-muted-foreground text-right">{vacationMessage.length}/300</p>
              </div>
            )}
          </div>

          {/* ── Réponse automatique ── */}
          <div className="space-y-3 rounded-lg border border-border p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <Label htmlFor="autoReplyEnabled" className="text-sm font-medium cursor-pointer">Réponse automatique</Label>
                <p className="text-xs text-muted-foreground mt-0.5">Envoyé automatiquement lors d'une nouvelle conversation</p>
              </div>
              <Switch
                id="autoReplyEnabled"
                checked={autoReplyEnabled}
                onCheckedChange={setAutoReplyEnabled}
              />
            </div>
            {autoReplyEnabled && (
              <div className="space-y-1.5">
                <Label htmlFor="autoReplyMessage">Message automatique</Label>
                <textarea
                  id="autoReplyMessage"
                  value={autoReplyMessage}
                  onChange={e => setAutoReplyMessage(e.target.value.slice(0, 500))}
                  placeholder="Merci pour votre message! Je vous contacterai dans les 24h..."
                  maxLength={500}
                  rows={3}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 resize-none"
                />
                <p className="text-xs text-muted-foreground text-right">{autoReplyMessage.length}/500</p>
              </div>
            )}
          </div>

          <Button type="submit" disabled={isPending} className="w-full bg-accent text-accent-foreground hover:bg-accent/90">
            {isPending ? 'Enregistrement…' : 'Sauvegarder les modifications'}
          </Button>
        </form>
      )}

      {/* ── Push notification preferences ── */}
      <NotifPrefsPanel />

      <div className="border-t" />

      {/* ── Parrainage ── */}
      <ParrainageSection />

      <div className="border-t" />

      {/* ── Blocked users ── */}
      <BlockedUsersSection />

      <div className="border-t pt-6 space-y-3">
        <p className="text-sm font-medium text-foreground">Espace professionnel</p>

        {myDealer ? (
          /* ── Dealer shortcuts ── */
          <div className="space-y-2">
            {/* Dashboard link */}
            <button
              onClick={() => setLocation('/dealer/dashboard')}
              className="w-full flex items-center justify-between p-4 bg-accent/5 border border-accent/20 rounded-xl hover:bg-accent/10 transition-colors"
            >
              <div className="flex items-center gap-3">
                <LayoutDashboard className="w-5 h-5 text-accent" />
                <div className="text-left">
                  <p className="text-sm font-medium text-foreground">Tableau de bord</p>
                  <p className="text-xs text-muted-foreground">Gérer votre vitrine complète</p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-muted-foreground" />
            </button>

            {/* Public profile shortcut */}
            <button
              onClick={() => setLocation(`/listings?sellerId=${user?.id}`)}
              className="w-full flex items-center justify-between p-3 bg-muted/40 border border-border rounded-xl hover:bg-muted/60 transition-colors"
            >
              <div className="flex items-center gap-3">
                <Eye className="w-4 h-4 text-muted-foreground" />
                <div className="text-left">
                  <p className="text-sm font-medium text-foreground">Voir mon profil public</p>
                  <p className="text-xs text-muted-foreground">Ce que les acheteurs voient de vos annonces</p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-muted-foreground" />
            </button>

            {/* Blog + Guide — expandable inline editors */}
            {(['blog', 'guide'] as const).map(type => {
              const isOpen = expandedPost === type;
              const dealerId = (myDealer as any)?.id as number;
              return (
                <div key={type} className={`rounded-xl border transition-colors ${isOpen ? 'border-accent/30 bg-accent/5' : 'border-border bg-muted/50'}`}>
                  <button
                    onClick={() => setExpandedPost(isOpen ? null : type)}
                    className="w-full flex items-center justify-between gap-3 p-4 text-left"
                  >
                    <div className="flex items-center gap-3">
                      {type === 'blog'
                        ? <Newspaper className="w-4 h-4 text-muted-foreground flex-shrink-0" />
                        : <BookOpen  className="w-4 h-4 text-muted-foreground flex-shrink-0" />
                      }
                      <div>
                        <p className="text-sm font-medium text-foreground">{type === 'blog' ? 'Blog' : 'Guides'}</p>
                        <p className="text-xs text-muted-foreground">
                          {type === 'blog' ? 'Articles publiés sur votre vitrine' : 'Conseils pour vos acheteurs'}
                        </p>
                      </div>
                    </div>
                    {isOpen
                      ? <ChevronUp   className="w-4 h-4 text-muted-foreground flex-shrink-0" />
                      : <ChevronDown className="w-4 h-4 text-muted-foreground flex-shrink-0" />
                    }
                  </button>
                  {isOpen && dealerId && (
                    <div className="px-4 pb-4">
                      <InlinePostManager type={type} dealer={myDealer} dealerId={dealerId} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          /* ── Non-dealer: register prompt ── */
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
        )}
      </div>

      <div className="border-t pt-6 flex items-center justify-between">
        <button
          onClick={handleLogout}
          className="flex items-center gap-2 text-destructive hover:text-destructive/80 transition-colors text-sm font-medium"
        >
          <LogOut className="w-4 h-4" />
          Se déconnecter
        </button>
        <DeleteAccountButton />
      </div>
    </div>
  );
}

function DeleteAccountButton() {
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const handleDelete = async () => {
    if (!confirming) { setConfirming(true); return; }
    setDeleting(true);
    try {
      await customFetch('/api/users/me', { method: 'DELETE' });
      toast({ title: 'Compte supprimé', description: 'Votre compte a été définitivement supprimé.' });
      // Force logout by reloading
      setTimeout(() => { window.location.href = '/'; }, 1500);
    } catch (e: any) {
      toast({ title: 'Erreur', description: e?.data?.error ?? 'Impossible de supprimer le compte.', variant: 'destructive' });
      setDeleting(false);
      setConfirming(false);
    }
  };

  if (!confirming) {
    return (
      <button onClick={handleDelete} className="text-xs text-destructive hover:underline transition-colors">Supprimer mon compte</button>
    );
  }
  return (
    <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 space-y-3">
      <p className="text-sm font-semibold text-destructive">Confirmer la suppression ?</p>
      <p className="text-xs text-muted-foreground">Toutes vos annonces, photos, messages et données personnelles seront supprimés définitivement. Cette action est irréversible.</p>
      <div className="flex gap-2">
        <button onClick={handleDelete} disabled={deleting} className="text-xs px-3 py-1.5 rounded-lg bg-destructive text-destructive-foreground hover:bg-destructive/90 font-semibold flex items-center gap-1.5">
          {deleting ? <Loader2 className="w-3 h-3 animate-spin" /> : null}Supprimer définitivement
        </button>
        <button onClick={() => setConfirming(false)} className="text-xs px-3 py-1.5 rounded-lg border border-border hover:bg-muted transition-colors">Annuler</button>
      </div>
    </div>
  );
}

// ── Main AccountPage ──────────────────────────────────────────────────────────
// ── Tab: Rendez-vous ──────────────────────────────────────────────────────────
function MesRendezVous() {
  const { user } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [bookings, setBookings] = React.useState<any[]>([]);
  const [loading, setLoading]   = React.useState(true);
  const [updating, setUpdating] = React.useState<number | null>(null);

  React.useEffect(() => {
    customFetch('/api/bookings/my')
      .then((data: any) => setBookings(data))
      .catch(() => toast({ title: 'Erreur', description: 'Impossible de charger les rendez-vous.', variant: 'destructive' }))
      .finally(() => setLoading(false));
  }, []);

  const updateStatus = async (id: number, status: 'confirmed' | 'cancelled') => {
    setUpdating(id);
    try {
      const updated: any = await customFetch(`/api/bookings/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setBookings(prev => prev.map(b => b.id === id ? { ...b, status: updated.status } : b));
      toast({ title: status === 'confirmed' ? 'Rendez-vous confirmé ✓' : 'Rendez-vous annulé' });
    } catch {
      toast({ title: 'Erreur', variant: 'destructive' });
    } finally {
      setUpdating(null);
    }
  };

  if (loading) return (
    <div className="flex justify-center py-12">
      <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
    </div>
  );

  if (!bookings.length) return (
    <div className="py-16 text-center space-y-3">
      <CalendarCheck className="w-10 h-10 mx-auto text-muted-foreground/40" />
      <p className="font-semibold text-foreground">Aucun rendez-vous</p>
      <p className="text-sm text-muted-foreground">Les demandes de visite apparaîtront ici.</p>
    </div>
  );

  const statusBadge = (status: string) => {
    if (status === 'confirmed') return <span className="text-xs px-2 py-0.5 rounded-full bg-green-100 text-green-700 font-medium">Confirmé</span>;
    if (status === 'cancelled') return <span className="text-xs px-2 py-0.5 rounded-full bg-red-100 text-red-600 font-medium">Annulé</span>;
    return <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 font-medium">En attente</span>;
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground mb-2">{bookings.length} rendez-vous</p>
      {bookings.map((b: any) => {
        const isSeller = b.role === 'seller';
        const dt = new Date(b.scheduledAt);
        const dateStr = dt.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
        const timeStr = dt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
        return (() => {
            const isPastBooking = b.scheduledAt && new Date(b.scheduledAt) < new Date() && b.status !== 'cancelled';
            return (
          <div key={b.id} className={`rounded-2xl border border-border p-4 space-y-3 ${isPastBooking ? 'opacity-60' : ''}`}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="font-semibold text-sm leading-snug">{b.listing?.title ?? `Annonce #${b.listingId}`}</p>
                  {isPastBooking && <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-muted text-muted-foreground">Passé</span>}
                </div>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {isSeller ? `Acheteur : ${b.buyer?.name ?? '—'}` : `Vendeur : ${b.seller?.name ?? '—'}`}
                </p>
              </div>
              {statusBadge(b.status)}
            </div>
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <CalendarCheck className="w-4 h-4 text-primary flex-shrink-0" />
              <span className="capitalize">{dateStr} à {timeStr}</span>
            </div>
            {b.note && (
              <p className="text-xs text-muted-foreground bg-muted/50 rounded-lg px-3 py-2 italic">"{b.note}"</p>
            )}
            {b.status === 'pending' && (
              <div className="flex gap-2 pt-1">
                {isSeller && (
                  <Button
                    size="sm"
                    className="flex-1 h-8 text-xs"
                    disabled={updating === b.id}
                    onClick={() => updateStatus(b.id, 'confirmed')}
                  >
                    {updating === b.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <CheckCircle className="w-3 h-3 mr-1" />}
                    Confirmer
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  className="flex-1 h-8 text-xs text-destructive border-destructive/30 hover:bg-destructive/5"
                  disabled={updating === b.id}
                  onClick={() => updateStatus(b.id, 'cancelled')}
                >
                  {updating === b.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <XCircle className="w-3 h-3 mr-1" />}
                  Annuler
                </Button>
              </div>
            )}
            {b.status === 'confirmed' && !isSeller && (
              <div className="flex gap-2 pt-1">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 text-xs text-destructive border-destructive/30 hover:bg-destructive/5"
                  disabled={updating === b.id}
                  onClick={() => updateStatus(b.id, 'cancelled')}
                >
                  {updating === b.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <XCircle className="w-3 h-3 mr-1" />}
                  Annuler le RDV
                </Button>
              </div>
            )}
          </div>
          );
          })();
      })}
    </div>
  );
}


// ── MesConciergerie ──────────────────────────────────────────────────────────
function MesConciergerie() {
  const [items, setItems] = React.useState<any[] | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [signingId, setSigningId] = React.useState<number | null>(null);
  const [signName, setSignName] = React.useState('');
  const [signing, setSigning] = React.useState(false);
  const { toast } = useToast();

  const token = localStorage.getItem('automoto_token') ?? '';

  React.useEffect(() => {
    fetch('/api/procurations/my', { headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.json())
      .then(d => { setItems(Array.isArray(d) ? d : []); })
      .catch(() => setItems([]))
      .finally(() => setLoading(false));
  }, [token]);

  async function sign(id: number) {
    if (!signName.trim()) return;
    setSigning(true);
    try {
      const res = await fetch(`/api/procurations/${id}/sign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ name: signName.trim() }),
      });
      if (!res.ok) { const e = await res.json(); throw new Error(e.error ?? 'Erreur'); }
      setItems(prev => (prev ?? []).map(p => p.id === id ? { ...p, status: 'signed', signedAt: new Date().toISOString(), signedName: signName.trim() } : p));
      setSigningId(null);
      setSignName('');
      toast({ title: '✅ Procuration signée', description: 'Votre accord a été enregistré.' });
    } catch (e: any) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    } finally {
      setSigning(false);
    }
  }

  const statusLabel = (s: string) => ({ pending: 'En attente', sent: 'À signer', signed: 'Signé' }[s] ?? s);
  const statusClass = (s: string) => ({
    pending: 'bg-yellow-50 text-yellow-700 border-yellow-200',
    sent:    'bg-blue-50 text-blue-700 border-blue-200',
    signed:  'bg-green-50 text-green-700 border-green-200',
  }[s] ?? 'bg-muted text-muted-foreground');

  if (loading) return <div className="py-8 text-center text-sm text-muted-foreground">Chargement…</div>;

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold mb-0.5">Conciergerie AutoMoto</h2>
        <p className="text-sm text-muted-foreground">Suivez vos demandes de vente confiée. Notre équipe gère la transaction à votre place.</p>
      </div>
      {items!.length === 0 ? (
        <div className="py-10 text-center text-sm text-muted-foreground">
          <Shield className="w-10 h-10 mx-auto mb-3 text-muted-foreground/40" />
          <p className="font-medium mb-1">Aucune demande en cours</p>
          <p>Lorsque vous soumettez une annonce pour la conciergerie, elle apparaîtra ici.</p>
        </div>
      ) : (
        items!.map(p => (
          <div key={p.id} className="rounded-2xl border border-border bg-card p-5 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-semibold text-sm">{p.listing?.title ?? `Annonce #${p.listingId}`}</p>
                <p className="text-xs text-muted-foreground mt-0.5">Créée le {new Date(p.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
              </div>
              <span className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${statusClass(p.status)}`}>
                {statusLabel(p.status)}
              </span>
            </div>
            {p.status === 'sent' && signingId !== p.id && (
              <button
                onClick={() => { setSigningId(p.id); setSignName(''); }}
                className="text-sm px-4 py-2 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 transition-colors font-medium"
              >
                Signer la procuration
              </button>
            )}
            {p.status === 'sent' && signingId === p.id && (
              <div className="space-y-2.5 pt-1">
                <p className="text-xs text-muted-foreground">Saisissez votre nom complet pour confirmer la procuration :</p>
                <input
                  autoFocus
                  type="text"
                  value={signName}
                  onChange={e => setSignName(e.target.value)}
                  placeholder="Votre nom complet"
                  className="w-full text-sm px-3 py-2 rounded-lg border border-border bg-background focus:outline-none focus:ring-2 focus:ring-primary/30"
                />
                <div className="flex gap-2">
                  <button disabled={signing || !signName.trim()} onClick={() => sign(p.id)}
                    className="text-sm px-4 py-2 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50 transition-colors font-medium">
                    {signing ? 'Envoi…' : 'Confirmer'}
                  </button>
                  <button onClick={() => setSigningId(null)}
                    className="text-sm px-4 py-2 rounded-lg border border-border text-muted-foreground hover:bg-muted transition-colors">
                    Annuler
                  </button>
                </div>
              </div>
            )}
            {p.status === 'signed' && (
              <p className="text-xs text-green-700">
                <CheckCircle className="w-3.5 h-3.5 inline mr-1" />
                Signé le {new Date(p.signedAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })} par <span className="font-medium">{p.signedName}</span>
              </p>
            )}
          </div>
        ))
      )}
    </div>
  );
}

// ── MesAlertes ───────────────────────────────────────────────────────────────
function MesAlertes() {
  const { toast } = useToast();
  const [alerts, setAlerts] = React.useState<any[] | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [deleting, setDeleting] = React.useState<number | null>(null);
  const [editingId, setEditingId] = React.useState<number | null>(null);
  const [editLabel, setEditLabel] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const token = localStorage.getItem('automoto_token') ?? '';

  React.useEffect(() => {
    fetch('/api/search-alerts', { headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.json())
      .then(d => setAlerts(Array.isArray(d) ? d : []))
      .catch(() => setAlerts([]))
      .finally(() => setLoading(false));
  }, [token]);

  const handleDelete = async (id: number) => {
    setDeleting(id);
    try {
      await fetch(`/api/search-alerts/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
      setAlerts(prev => (prev ?? []).filter(a => a.id !== id));
      toast({ title: 'Alerte supprimée' });
    } catch {
      toast({ title: 'Erreur', variant: 'destructive' });
    } finally {
      setDeleting(null);
    }
  };

  const handleRename = async (id: number) => {
    if (!editLabel.trim()) return;
    setSaving(true);
    try {
      const r = await fetch(`/api/search-alerts/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ label: editLabel.trim() }),
      });
      if (!r.ok) throw new Error();
      setAlerts(prev => (prev ?? []).map(a => a.id === id ? { ...a, label: editLabel.trim() } : a));
      setEditingId(null);
      toast({ title: 'Alerte renommée ✓' });
    } catch { toast({ title: 'Erreur', variant: 'destructive' }); }
    setSaving(false);
  };

  const buildUrl = (a: any) => {
    const p = new URLSearchParams();
    if (a.vehicleType) p.set('vehicleType', a.vehicleType);
    if (a.make)        p.set('make', a.make);
    if (a.model)       p.set('model', a.model);
    if (a.condition)   p.set('condition', a.condition);
    if (a.fuelType)    p.set('fuelType', a.fuelType);
    if (a.minPrice)    p.set('minPrice', String(a.minPrice));
    if (a.maxPrice)    p.set('maxPrice', String(a.maxPrice));
    if (a.minYear)     p.set('minYear', String(a.minYear));
    if (a.maxYear)     p.set('maxYear', String(a.maxYear));
    if (a.location)    p.set('location', a.location);
    if (a.maxMileage)  p.set('maxMileage', String(a.maxMileage));
    if (a.q)           p.set('q', a.q);
    return `/listings?${p.toString()}`;
  };

  if (loading) return <div className="py-8 text-center"><Loader2 className="w-5 h-5 animate-spin mx-auto text-muted-foreground" /></div>;

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold mb-0.5">Mes alertes de recherche</h2>
        <p className="text-sm text-muted-foreground">Vous pouvez créer des alertes depuis la page de recherche en cliquant sur <Bell className="w-3.5 h-3.5 inline" /> Créer une alerte.</p>
      </div>
      {alerts!.length === 0 ? (
        <div className="py-12 text-center space-y-3">
          <Bell className="w-10 h-10 mx-auto text-muted-foreground/40" />
          <p className="font-semibold text-foreground">Aucune alerte</p>
          <p className="text-sm text-muted-foreground">Recherchez des véhicules et cliquez sur « Créer une alerte » pour être notifié des nouvelles annonces.</p>
          <a href="/listings" className="inline-block mt-2 text-sm font-medium text-primary hover:underline">Parcourir les annonces →</a>
        </div>
      ) : (
        alerts!.map(a => (
          <div key={a.id} className="rounded-2xl border border-border bg-card p-4 flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              {editingId === a.id ? (
                <form className="flex items-center gap-2" onSubmit={e => { e.preventDefault(); handleRename(a.id); }}>
                  <input
                    autoFocus
                    className="text-sm font-medium border border-border rounded px-2 py-1 flex-1 bg-background"
                    value={editLabel}
                    onChange={e => setEditLabel(e.target.value)}
                    maxLength={80}
                  />
                  <button type="submit" disabled={saving} className="text-xs px-2 py-1 rounded bg-primary text-primary-foreground font-medium disabled:opacity-50">
                    {saving ? '…' : '✓'}
                  </button>
                  <button type="button" onClick={() => setEditingId(null)} className="text-xs px-2 py-1 rounded border border-border hover:bg-muted">✕</button>
                </form>
              ) : (
                <p className="font-medium text-sm truncate">{a.label}</p>
              )}
              {/* Criteria chips */}
              {(() => {
                const chips: string[] = [];
                if (a.vehicleType) chips.push({ car: 'Voitures', motorbike: 'Motos', van: 'Vans', ev: 'Électriques' }[a.vehicleType as string] ?? a.vehicleType);
                if (a.make) chips.push(a.make);
                if (a.model) chips.push(a.model);
                if (a.condition) chips.push(a.condition === 'new' ? 'Neuf' : 'Occasion');
                if (a.fuelType) chips.push(a.fuelType);
                if (a.location) chips.push(a.location);
                if (a.maxPrice) chips.push(`≤ ${Number(a.maxPrice).toLocaleString('fr-FR')} FCFA`);
                if (a.minYear && a.maxYear) chips.push(`${a.minYear}–${a.maxYear}`);
                else if (a.minYear) chips.push(`≥ ${a.minYear}`);
                else if (a.maxYear) chips.push(`≤ ${a.maxYear}`);
                if (a.maxMileage) chips.push(`≤ ${Number(a.maxMileage).toLocaleString('fr-FR')} km`);
                if (a.q) chips.push(`"${a.q}"`);
                return chips.length > 0 ? (
                  <div className="flex flex-wrap gap-1 mt-1">
                    {chips.map(c => (
                      <span key={c} className="text-[10px] px-2 py-0.5 rounded-full bg-muted text-muted-foreground font-medium">{c}</span>
                    ))}
                  </div>
                ) : null;
              })()}
              <p className="text-xs text-muted-foreground mt-1">
                Créée le {new Date(a.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <a
                href={buildUrl(a)}
                className="text-xs px-3 py-1.5 rounded-lg border border-border hover:bg-muted transition-colors font-medium"
              >
                Voir les résultats
              </a>
              <button
                onClick={() => { setEditingId(a.id); setEditLabel(a.label); }}
                className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                title="Renommer l'alerte"
              >
                <Edit3 className="w-4 h-4" />
              </button>
              <button
                disabled={deleting === a.id}
                onClick={() => handleDelete(a.id)}
                className="p-1.5 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                title="Supprimer l'alerte"
              >
                {deleting === a.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
              </button>
            </div>
          </div>
        ))
      )}
    </div>
  );
}

// ── MesNotifications ─────────────────────────────────────────────────────────
function MesNotifications() {
  const { toast } = useToast();
  const [notifs, setNotifs] = React.useState<any[] | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [markingAll, setMarkingAll] = React.useState(false);
  const [showUnreadOnly, setShowUnreadOnly] = React.useState(false);
  const [offset, setOffset] = React.useState(0);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const token = localStorage.getItem('automoto_token') ?? '';

  React.useEffect(() => {
    fetch('/api/notifications?limit=50&offset=0', { headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.json())
      .then(d => setNotifs(Array.isArray(d) ? d : []))
      .catch(() => setNotifs([]))
      .finally(() => setLoading(false));
  }, [token]);

  const handleLoadMore = async () => {
    setLoadingMore(true);
    try {
      const newOffset = offset + 50;
      const res = await fetch(`/api/notifications?limit=50&offset=${newOffset}`, { headers: { Authorization: `Bearer ${token}` } });
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) {
        setNotifs(prev => [...(prev ?? []), ...data]);
        setOffset(newOffset);
      }
    } catch { /* ignore */ }
    finally { setLoadingMore(false); }
  };

  const qcNotifs = useQueryClient();
  const handleMarkAll = async () => {
    setMarkingAll(true);
    try {
      await fetch('/api/notifications/read-all', { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
      setNotifs(prev => (prev ?? []).map(n => ({ ...n, read: true })));
      // Invalidate NavBar's notification query so the badge clears immediately
      qcNotifs.invalidateQueries({ queryKey: ['/api/notifications'] });
      toast({ title: 'Toutes les notifications lues ✓' });
    } catch { toast({ title: 'Erreur', variant: 'destructive' }); }
    setMarkingAll(false);
  };

  const TYPE_LABELS: Record<string, string> = {
    new_message: '💬 Message',
    listing_sold: '✅ Vendu',
    listing_expired: '⏰ Expiré',
    boost_expired: '⚡ Boost expiré',
    price_drop: '📉 Baisse de prix',
    search_alert: '🔔 Nouvelle annonce',
    booking_confirmed: '📅 RDV confirmé',
    booking_request: '📅 Demande de RDV',
    identity_verified: '🪪 Identité vérifiée',
  };

  if (loading) return <div className="py-8 text-center"><Loader2 className="w-5 h-5 animate-spin mx-auto text-muted-foreground" /></div>;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-lg font-bold mb-0.5">Mes notifications</h2>
          <p className="text-sm text-muted-foreground">Historique des notifications</p>
        </div>
        <div className="flex items-center gap-2">
          {(notifs ?? []).some(n => !n.read) && (
            <button
              onClick={() => setShowUnreadOnly(v => !v)}
              className={`text-xs px-2.5 py-1.5 rounded-lg border transition-colors font-medium ${showUnreadOnly ? 'bg-primary text-primary-foreground border-primary' : 'border-border hover:bg-muted'}`}
            >
              {showUnreadOnly ? 'Toutes' : 'Non lues'}
            </button>
          )}
          {(notifs ?? []).some(n => !n.read) && (
            <button
              onClick={handleMarkAll}
              disabled={markingAll}
              className="text-xs px-3 py-1.5 rounded-lg border border-border hover:bg-muted transition-colors font-medium flex items-center gap-1.5 shrink-0"
            >
              {markingAll ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCheck className="w-3.5 h-3.5" />}
              Tout marquer lu
            </button>
          )}
        </div>
      </div>
      {!notifs || notifs.length === 0 ? (
        <div className="py-12 text-center space-y-3">
          <Bell className="w-10 h-10 mx-auto text-muted-foreground/40" />
          <p className="font-semibold text-foreground">Aucune notification</p>
          <p className="text-sm text-muted-foreground">Vos notifications apparaîtront ici.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {(showUnreadOnly ? notifs.filter(n => !n.read) : notifs).map(n => (
            <div key={n.id} className={`rounded-xl border p-3 flex items-start gap-3 transition-colors ${n.read ? 'border-border bg-card' : 'border-primary/30 bg-primary/5'}`}>
              {!n.read && <span className="mt-1.5 w-2 h-2 rounded-full bg-primary shrink-0" />}
              {n.read && <span className="mt-1.5 w-2 h-2 rounded-full bg-transparent shrink-0" />}
              <div className="min-w-0 flex-1">
                <p className="text-xs text-muted-foreground mb-0.5">{TYPE_LABELS[n.type] ?? n.type}</p>
                <p className="font-medium text-sm">{n.title}</p>
                {n.body && <p className="text-sm text-muted-foreground mt-0.5 leading-snug">{n.body}</p>}
                <p className="text-xs text-muted-foreground mt-1">{new Date(n.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</p>
              </div>
              <div className="flex flex-col items-end gap-1 shrink-0">
                {n.url && (
                  <a href={n.url} className="text-xs text-primary hover:underline font-medium">Voir →</a>
                )}
                <button
                  onClick={async () => {
                    await fetch(`/api/notifications/${n.id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
                    setNotifs(prev => (prev ?? []).filter(x => x.id !== n.id));
                    qcNotifs.invalidateQueries({ queryKey: ['/api/notifications'] });
                  }}
                  className="text-[10px] text-muted-foreground hover:text-destructive transition-colors"
                  aria-label="Supprimer"
                >
                  ✕
                </button>
              </div>
            </div>
          ))}
          {!showUnreadOnly && notifs.length >= 50 && (
            <div className="pt-2 text-center">
              <button
                onClick={handleLoadMore}
                disabled={loadingMore}
                className="text-sm px-4 py-2 rounded-lg border border-border hover:bg-muted transition-colors font-medium flex items-center gap-2 mx-auto disabled:opacity-50"
              >
                {loadingMore ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                Charger plus
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Seller tier config (mirrored from API) ────────────────────────────────────
const SELLER_TIERS_FRONTEND = {
  free:  { label: 'Gratuit', maxActiveListings: 3,  badgeClass: 'bg-gray-100 text-gray-700 border-gray-200' },
  basic: { label: 'Basic',   maxActiveListings: 10, badgeClass: 'bg-blue-100 text-blue-700 border-blue-200' },
  pro:   { label: 'Pro',     maxActiveListings: 50, badgeClass: 'bg-amber-100 text-amber-700 border-amber-200' },
} as const;
type SellerTierKey = keyof typeof SELLER_TIERS_FRONTEND;

// ── SellerOverview (tableau de bord) ─────────────────────────────────────────
function SellerOverview({ onTabChange }: { onTabChange: (tab: Tab) => void }) {
  const { data: myDealer } = useGetMyDealer();
  const { user } = useAuth();
  const [, setLocation] = useLocation();
  const { data: listingsData } = useGetMyListings({ status: 'all' as any, limit: 100 });
  const { data: convData } = useGetConversations({} as any);
  const allConversations: any[] = (convData as any) ?? [];
  const items: any[] = (listingsData as any)?.items ?? [];
  const activeCount = items.filter((l: any) => l.status === 'live' || l.status === 'pending').length;
  const totalViews = items.reduce((sum: number, l: any) => sum + (l.views ?? 0), 0);
  const totalSaved = items.reduce((sum: number, l: any) => sum + (l.savedCount ?? 0), 0);
  const totalMessages = allConversations.length;
  const avgResponseHours = (user as any)?.avgResponseHours;

  const sellerTier = ((user as any)?.sellerTier ?? 'free') as SellerTierKey;
  const tierConfig = SELLER_TIERS_FRONTEND[sellerTier] ?? SELLER_TIERS_FRONTEND.free;

  const { data: stats } = useQuery<{ responseRate: number | null; avgResponseHours: number | null; totalSold: number }>({
    queryKey: ['users-me-stats'],
    queryFn: () => customFetch('/api/users/me/stats'),
    staleTime: 5 * 60 * 1000,
  });

  const responseRate = stats?.responseRate ?? null;
  const totalSold = stats?.totalSold ?? 0;

  const responseRateColor =
    responseRate == null ? 'text-muted-foreground'
    : responseRate >= 80 ? 'text-green-600'
    : responseRate >= 50 ? 'text-amber-500'
    : 'text-red-500';

  return (
    <div className="space-y-6">
      <h2 className="text-lg font-bold">Tableau de bord</h2>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        <div className="bg-muted/40 border border-border rounded-xl p-4 space-y-1">
          <p className="text-xs text-muted-foreground font-medium">Annonces actives</p>
          <p className="text-2xl font-bold">{activeCount}</p>
        </div>
        <div className="bg-muted/40 border border-border rounded-xl p-4 space-y-1">
          <p className="text-xs text-muted-foreground font-medium">Vues totales</p>
          <p className="text-2xl font-bold">{totalViews.toLocaleString('fr-FR')}</p>
        </div>
        <div className="bg-muted/40 border border-border rounded-xl p-4 space-y-1">
          <p className="text-xs text-muted-foreground font-medium">Favoris reçus</p>
          <p className="text-2xl font-bold">{totalSaved.toLocaleString('fr-FR')}</p>
        </div>
        <div className="bg-muted/40 border border-border rounded-xl p-4 space-y-1">
          <p className="text-xs text-muted-foreground font-medium">Conversations</p>
          <p className="text-2xl font-bold">{totalMessages}</p>
        </div>
        <div className="bg-muted/40 border border-border rounded-xl p-4 space-y-1">
          <p className="text-xs text-muted-foreground font-medium">Temps de réponse moy.</p>
          <p className="text-2xl font-bold">
            {avgResponseHours != null ? `${avgResponseHours}h` : '—'}
          </p>
        </div>
        <div className="bg-muted/40 border border-border rounded-xl p-4 space-y-1">
          <p className="text-xs text-muted-foreground font-medium">Taux de réponse</p>
          <p className={`text-2xl font-bold ${responseRateColor}`}>
            {responseRate != null ? `${responseRate}%` : '—'}
          </p>
          {responseRate != null && (
            <div className="w-full bg-border rounded-full h-1.5 mt-1">
              <div
                className={`h-1.5 rounded-full ${responseRate >= 80 ? 'bg-green-500' : responseRate >= 50 ? 'bg-amber-400' : 'bg-red-500'}`}
                style={{ width: `${responseRate}%` }}
              />
            </div>
          )}
        </div>
        <div className="bg-muted/40 border border-border rounded-xl p-4 space-y-1">
          <p className="text-xs text-muted-foreground font-medium">Véhicules vendus</p>
          <p className="text-2xl font-bold">{totalSold}</p>
        </div>
      </div>

      {/* Tier / plan card */}
      <div className="bg-muted/40 border border-border rounded-xl p-4 flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="flex-1 space-y-1">
          <div className="flex items-center gap-2">
            <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${tierConfig.badgeClass}`}>
              {tierConfig.label}
            </span>
            <span className="text-sm font-medium text-foreground">Votre plan : {tierConfig.label}</span>
          </div>
          <p className="text-xs text-muted-foreground">
            {activeCount}/{tierConfig.maxActiveListings} annonces actives utilisées
          </p>
          <div className="w-full bg-border rounded-full h-1.5 mt-1 max-w-xs">
            <div
              className={`h-1.5 rounded-full transition-all ${
                activeCount >= tierConfig.maxActiveListings ? 'bg-red-500' :
                activeCount / tierConfig.maxActiveListings >= 0.7 ? 'bg-amber-400' : 'bg-green-500'
              }`}
              style={{ width: `${Math.min(100, (activeCount / tierConfig.maxActiveListings) * 100)}%` }}
            />
          </div>
        </div>
        {sellerTier !== 'pro' && (
          <Button
            size="sm"
            variant="outline"
            className="shrink-0 gap-1.5 text-amber-700 border-amber-300 hover:bg-amber-50"
            onClick={() => setLocation('/pricing')}
          >
            <Zap className="w-3.5 h-3.5" />
            {sellerTier === 'free' ? 'Passer au plan Basic →' : 'Passer au plan Pro →'}
          </Button>
        )}
      </div>

      {/* Dealer plan card — only shown when the user has a dealership */}
      {myDealer && (() => {
        const plan: string = (myDealer as any)?.plan ?? 'basic';
        const DEALER_PLAN_CONFIG: Record<string, { label: string; color: string; bg: string; listings: string; boosts: string }> = {
          basic:      { label: 'Standard',      color: 'text-slate-700',   bg: 'bg-slate-100',   listings: '10 annonces',  boosts: '2 boosts / mois' },
          premium:    { label: 'Professionnel', color: 'text-blue-700',    bg: 'bg-blue-100',    listings: '50 annonces',  boosts: '10 boosts / mois' },
          enterprise: { label: 'Entreprise',    color: 'text-emerald-700', bg: 'bg-emerald-100', listings: 'Illimité',     boosts: 'Boosts illimités' },
        };
        const cfg = DEALER_PLAN_CONFIG[plan] ?? DEALER_PLAN_CONFIG['basic'];
        return (
          <div className="bg-muted/40 border border-border rounded-xl p-4 flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2 flex-1 min-w-0">
              <Star className="w-4 h-4 text-muted-foreground flex-shrink-0" />
              <span className="text-sm font-semibold text-foreground">Votre forfait concessionnaire</span>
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
          </div>
        );
      })()}

      <div className="flex flex-wrap gap-3 pt-2">
        <Button
          onClick={() => setLocation('/sell/formulaire')}
          className="bg-accent text-accent-foreground hover:bg-accent/90"
        >
          <Plus className="w-4 h-4 mr-1.5" />
          Publier une annonce
        </Button>
        <Button
          variant="outline"
          onClick={() => onTabChange('annonces')}
        >
          <Edit3 className="w-4 h-4 mr-1.5" />
          Mes annonces
        </Button>
      </div>
    </div>
  );
}

const VALID_TABS = ['tableau-de-bord','annonces','encheres','offres','favoris','parametres','documentation','rendez-vous','paiements','conciergerie','alertes','notifications','messages','avis','leads','statistiques'];

// ── Dealer tab wrappers ───────────────────────────────────────────────────────

function DealerAnnoncesTab() {
  const [, setLocation] = useLocation();
  const { data: myDealer } = useGetMyDealer();
  const dealerId = (myDealer as any)?.id as number | undefined;
  const { data: allListings } = useGetDealerListings(dealerId!, { limit: 500, page: 1 }, { query: { enabled: !!dealerId } });
  if (!dealerId) return <div className="text-sm text-muted-foreground py-8 text-center">Aucune concession trouvée.</div>;
  return (
    <DealerListingsManager
      dealerId={dealerId}
      onSell={() => setLocation('/sell')}
      onMarketplace={() => setLocation('/dealer/marketplace')}
      storefrontUrl={`/dealers/${dealerId}/storefront`}
      allExportListings={(allListings as any)?.items}
    />
  );
}

function DealerRendezVousTab() {
  const { data: myDealer } = useGetMyDealer();
  const dealerId = (myDealer as any)?.id as number | undefined;
  const sellerId = (myDealer as any)?.userId as number | undefined;
  if (!dealerId) return <div className="text-sm text-muted-foreground py-8 text-center">Aucune concession trouvée.</div>;
  return <DealerRendezVous dealerId={dealerId} sellerId={sellerId} />;
}

function DealerLeadsTab() {
  const { data: myDealer } = useGetMyDealer();
  const dealerId = (myDealer as any)?.id as number | undefined;
  if (!dealerId) return <div className="text-sm text-muted-foreground py-8 text-center">Aucune concession trouvée.</div>;
  return (
    <div className="space-y-8">
      <DealerLeads dealerId={dealerId} />
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-bold mb-1 flex items-center gap-2">
            <Phone className="w-4 h-4 text-accent" />Demandes de rappel
          </h2>
          <p className="text-sm text-muted-foreground">Visiteurs ayant demandé à être rappelés depuis votre page vitrine.</p>
        </div>
        <DealerCallbackLeads dealerId={dealerId} />
      </div>
    </div>
  );
}

function DealerStatsTab() {
  const { data: myDealer } = useGetMyDealer();
  const { toast } = useToast();
  const dealerId = (myDealer as any)?.id as number | undefined;
  const { data: stats } = useGetDealerStats(dealerId!, { query: { enabled: !!dealerId } });
  const { data: allListingsData } = useGetDealerListings(dealerId!, { limit: 500, page: 1 }, { query: { enabled: !!dealerId } });
  const [statsPeriod, setStatsPeriod] = React.useState<'7j' | '30j' | '90j'>('30j');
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
      const blob = new Blob([data as string], { type: 'text/html' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `releve-${statementMonth}.html`; a.click();
      URL.revokeObjectURL(url);
    } catch { toast({ title: 'Erreur', variant: 'destructive' }); }
    setStatementLoading(false);
  }, [dealerId, statementMonth, toast]);

  if (!dealerId) return <div className="text-sm text-muted-foreground py-8 text-center">Aucune concession trouvée.</div>;

  const allListings: any[] = (allListingsData as any)?.items ?? [];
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
            <button onClick={handleDownloadStatement} disabled={statementLoading}
              className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-md border border-border bg-background hover:bg-muted disabled:opacity-50 transition-colors">
              {statementLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
              Télécharger relevé
            </button>
          </div>
        </div>
      </div>

      {stats ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {[
            { label: 'Annonces actives',   value: (stats as any).liveListings ?? 0,       color: 'text-green-600',  bg: 'bg-green-50',  icon: CheckCircle },
            { label: 'En attente',         value: (stats as any).pendingListings ?? 0,     color: 'text-yellow-600', bg: 'bg-yellow-50', icon: Clock },
            { label: 'Total annonces',     value: (stats as any).totalListings ?? 0,       color: 'text-blue-600',   bg: 'bg-blue-50',   icon: BarChart2 },
            { label: 'Vues totales',       value: (stats as any).totalViews ?? 0,          color: 'text-purple-600', bg: 'bg-purple-50', icon: Eye },
            { label: 'Vues vitrine',       value: (stats as any).storefrontViews ?? 0,    color: 'text-violet-600', bg: 'bg-violet-50', icon: Store },
            { label: 'Vendues',            value: (stats as any).soldListings ?? 0,        color: 'text-orange-600', bg: 'bg-orange-50', icon: CheckCircle2 },
            { label: 'Messages reçus',     value: (stats as any).totalConversations ?? 0, color: 'text-indigo-600', bg: 'bg-indigo-50', icon: MessageCircle },
            { label: `Contacts (${statsPeriod === '7j' ? '7 j' : statsPeriod === '30j' ? '30 j' : '90 j'})`, value: (stats as any).conversationsLast7Days ?? 0, color: 'text-teal-600', bg: 'bg-teal-50', icon: MessageCircle },
            { label: 'Favoris',            value: (stats as any).totalSaved ?? 0,          color: 'text-pink-600',   bg: 'bg-pink-50',   icon: Heart },
          ].map(({ label, value, color, bg, icon: Icon }) => (
            <div key={label} className={`${bg} rounded-2xl p-5`}>
              <Icon className={`w-5 h-5 ${color} mb-3`} />
              <p className={`text-3xl font-bold ${color}`}>{value.toLocaleString('fr-FR')}</p>
              <p className="text-xs text-muted-foreground mt-1">{label}</p>
            </div>
          ))}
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

      {allListings.length > 0 && (() => {
        const mkCounts: Record<string, number> = {};
        for (const l of allListings) if (l.make) mkCounts[l.make] = (mkCounts[l.make] || 0) + 1;
        const topMakes = Object.entries(mkCounts).sort((a, b) => b[1] - a[1]).slice(0, 8);
        const maxMk = Math.max(1, ...topMakes.map(([, c]) => c));
        if (!topMakes.length) return null;
        return (
          <div className="bg-card border border-border rounded-2xl p-5">
            <h3 className="text-sm font-semibold mb-4 flex items-center gap-2"><Car className="w-4 h-4 text-blue-500" />Top marques en stock</h3>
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
            <h3 className="text-sm font-semibold mb-4 flex items-center gap-2"><MapPin className="w-4 h-4 text-emerald-500" />Top villes</h3>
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

      {stats && (
        <div className="bg-card border border-border rounded-2xl p-5">
          <h3 className="text-sm font-semibold mb-4 flex items-center gap-2"><BarChart2 className="w-4 h-4 text-blue-500" />Répartition par statut</h3>
          <div className="flex items-end gap-3 h-24">
            {[
              { label: 'Actives', value: (stats as any).liveListings ?? 0,     color: 'bg-green-500' },
              { label: 'Attente', value: (stats as any).pendingListings ?? 0,   color: 'bg-yellow-500' },
              { label: 'Vendues', value: (stats as any).soldListings ?? 0,      color: 'bg-orange-500' },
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
}

// ── Avis clients tab (dealer reviews) ────────────────────────────────────────
function AvisClientsTab() {
  const { data: myDealer } = useGetMyDealer();
  const qc = useQueryClient();
  const { toast } = useToast();
  const dealerId = (myDealer as any)?.id as number | undefined;
  const { data: avisData, isLoading } = useQuery({
    queryKey: ['accountAvis', dealerId],
    queryFn: () => customFetch<any>(`/api/dealers/${dealerId}/reviews`),
    enabled: !!dealerId,
  });
  const [replyTexts, setReplyTexts] = React.useState<Record<number, string>>({});
  const [replyActive, setReplyActive] = React.useState<number | null>(null);
  const [replyLoading, setReplyLoading] = React.useState<number | null>(null);
  const reviewsList: any[] = (avisData as any)?.items ?? [];
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['accountAvis', dealerId] });
    qc.invalidateQueries({ queryKey: ['dealerReviews', dealerId] });
  };
  const submitReply = async (reviewId: number) => {
    const text = replyTexts[reviewId] ?? '';
    if (!text.trim()) return;
    setReplyLoading(reviewId);
    try {
      await customFetch(`/api/dealers/${dealerId}/reviews/${reviewId}/reply`, {
        method: 'POST',
        body: JSON.stringify({ reply: text }),
      });
      invalidate();
      setReplyActive(null);
      setReplyTexts(t => ({ ...t, [reviewId]: '' }));
      toast({ title: 'Réponse publiée ✓' });
    } catch { toast({ title: 'Erreur', variant: 'destructive' }); }
    setReplyLoading(null);
  };

  if (!myDealer) return <div className="text-sm text-muted-foreground">Aucune concession associée à ce compte.</div>;
  if (isLoading) return <div className="flex items-center gap-2 text-muted-foreground text-sm"><Loader2 className="w-4 h-4 animate-spin" />Chargement des avis…</div>;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-bold mb-1 flex items-center gap-2">
          <Star className="w-4 h-4 text-amber-400" />Avis clients
        </h2>
        <p className="text-sm text-muted-foreground">Consultez les avis laissés par vos acheteurs et répondez publiquement.</p>
      </div>
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <p className="text-sm text-muted-foreground">{reviewsList.length} avis reçu{reviewsList.length !== 1 ? 's' : ''}</p>
          {reviewsList.length > 0 && (() => {
            const avg = reviewsList.reduce((s: number, r: any) => s + (r.rating ?? 0), 0) / reviewsList.length;
            return (
              <span className="flex items-center gap-1 text-sm font-semibold text-amber-500">
                <Star className="w-4 h-4 fill-amber-400" />{avg.toFixed(1)}
              </span>
            );
          })()}
        </div>
        {reviewsList.length === 0 && (
          <div className="bg-card border border-border rounded-2xl p-8 text-center text-muted-foreground text-sm">
            Aucun avis pour le moment.
          </div>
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
                <p className="text-xs font-semibold text-foreground mb-1">Votre réponse</p>
                <p className="text-sm text-muted-foreground">{r.dealerReply}</p>
                <button onClick={() => { setReplyActive(r.id); setReplyTexts(t => ({ ...t, [r.id]: r.dealerReply })); }}
                  className="text-xs text-accent hover:underline mt-1 focus:outline-none">Modifier</button>
              </div>
            )}
            {replyActive === r.id ? (
              <div className="ml-12 space-y-2">
                <textarea
                  value={replyTexts[r.id] ?? ''}
                  onChange={e => setReplyTexts(t => ({ ...t, [r.id]: e.target.value }))}
                  placeholder="Rédigez votre réponse publique…"
                  rows={3}
                  className="w-full text-sm border border-border rounded-xl px-3 py-2 bg-background resize-none focus:outline-none focus:ring-1 focus:ring-accent"
                />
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
    </div>
  );
}

// ── Main AccountPage component ───────────────────────────────────────────────
export default function AccountPage() {
  const { user } = useAuth();
  const [, setLocation] = useLocation();
  const search = useSearch();
  const [activeTab, setActiveTab] = useState<Tab>(() => {
    const p = new URLSearchParams(window.location.search);
    const t = p.get('tab');
    return (VALID_TABS.includes(t ?? '') ? t : 'tableau-de-bord') as Tab;
  });

  // Sync tab when query string changes (e.g. already on /account and user clicks
  // "Paramètres" in the dropdown — the component doesn't remount, only the URL changes)
  useEffect(() => {
    const p = new URLSearchParams(search);
    const t = p.get('tab');
    if (t && (VALID_TABS as string[]).includes(t)) {
      setActiveTab(t as Tab);
    } else {
      setActiveTab('tableau-de-bord' as Tab);
    }
  }, [search]);
  const { toast } = useToast();

  // Handle ?boost_pending and clean query params on mount
  React.useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has('boost_pending')) {
      toast({
        title: '⏳ Paiement en cours de vérification',
        description: 'Votre boost sera activé automatiquement dès que le paiement sera confirmé.',
        duration: 8000,
      });
    }
    // Clean transient query params (boost_pending etc.) but keep ?tab so the
    // tab sync effect doesn't fire with an empty search and reset to 'annonces'.
    if (window.location.search) {
      const tab = params.get('tab');
      const newSearch = tab ? `?tab=${encodeURIComponent(tab)}` : '';
      window.history.replaceState({}, '', window.location.pathname + newSearch);
    }
  }, []);  // eslint-disable-line react-hooks/exhaustive-deps
  const { data: myListings } = useGetMyListings({ status: 'all' as any, limit: 1 });
  const { data: saved } = useGetSavedListings();
  const { data: dealerOfferGroups = [] } = useGetMyDealerOffers();
  const pendingOfferCount = (dealerOfferGroups as MyDealerOffersGroup[])
    .flatMap(g => g.offers)
    .filter((o: any) => o.status === 'pending').length;

  const { data: myDealer } = useGetMyDealer();
  const { data: convData } = useGetConversations({} as any);
  const allConversations: any[] = (convData as any) ?? [];
  const totalUnread = allConversations.filter((c: any) => c.unreadCount > 0).length;

  const tabs: { key: Tab; label: string; icon: React.ElementType; count?: number }[] = [
    { key: 'tableau-de-bord', label: 'Tableau de bord',         icon: LayoutDashboard },
    { key: 'annonces',      label: 'Mes annonces',            icon: Edit3,     count: myListings?.total },
    { key: 'encheres',      label: 'Mes enchères',            icon: Tag },
    { key: 'offres',        label: 'Offres concessionnaires', icon: Building2, count: pendingOfferCount || undefined },
    { key: 'favoris',       label: 'Mes favoris',             icon: Heart,     count: saved?.length },
    { key: 'messages',      label: 'Messages',                icon: MessageSquare, count: totalUnread || undefined },
    { key: 'paiements',     label: 'Paiements',               icon: CreditCard },
    { key: 'documentation', label: 'Documentation',           icon: FileText },
    { key: 'rendez-vous',   label: 'Rendez-vous',             icon: CalendarCheck },
    { key: 'conciergerie',  label: 'Conciergerie',            icon: Shield },
    { key: 'alertes',       label: 'Mes alertes',             icon: Bell },
    { key: 'notifications', label: 'Notifications',            icon: Bell },
    ...(myDealer ? [{ key: 'avis' as Tab, label: 'Avis clients', icon: Star }] : []),
    ...(myDealer ? [{ key: 'leads' as Tab, label: 'Leads', icon: MessageCircle }] : []),
    ...(myDealer ? [{ key: 'statistiques' as Tab, label: 'Statistiques', icon: BarChart2 }] : []),
  ];

  return (
    <div className="min-h-screen bg-background">

      {/* ── Dark profile banner ──────────────────────────────────────────── */}
      <div className="bg-[#040e24] text-white">
        <div className="max-w-[1320px] mx-auto px-6 py-6 flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-6">
          <UserAvatar user={user!} dark />
          <div className="flex-1 min-w-0">
            <h1 className="text-xl font-bold text-white">
              {user?.name || 'Mon compte'}
            </h1>
            <p className="text-white/60 text-sm">{user?.phone}</p>
            {user?.email && <p className="text-white/60 text-sm">{user.email}</p>}
            {user?.createdAt && (
              <p className="text-xs text-white/50 mt-1">
                Membre depuis {new Date(user.createdAt).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}
              </p>
            )}
            {(user as any)?.identityVerifiedAt && (
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 mt-1">
                <ShieldCheck className="w-3 h-3" />Identité vérifiée
              </span>
            )}
          </div>
          <Button
            size="sm"
            className="self-start sm:self-auto bg-accent text-accent-foreground hover:bg-accent/90 border-transparent"
            onClick={() => { if (!user?.phone) { toast({ title: 'Numéro requis', description: 'Ajoutez un numéro de téléphone avant de déposer une annonce.', variant: 'destructive' }); setLocation('/account?tab=parametres'); return; } setLocation('/sell'); }}
          >
            <Plus className="w-4 h-4 mr-1.5" />Déposer une annonce
          </Button>
        </div>
      </div>

      <div className="max-w-[1320px] mx-auto px-6 py-5 sm:py-8">

        {/* Tab strip — card/pill style */}
        <div className={`overflow-x-auto mb-6${activeTab === 'parametres' || activeTab === 'documentation' ? ' hidden' : ''}`}>
          <div className="inline-flex gap-1 bg-muted rounded-xl p-1">
            {tabs.map(tab => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  onClick={() => { setActiveTab(tab.key); setLocation('/account?tab=' + tab.key, { replace: true }); }}
                  className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-all ${
                    isActive
                      ? 'bg-card text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {tab.label}
                  {tab.count !== undefined && tab.count > 0 && (
                    <span className={`text-xs px-1.5 py-0.5 rounded-full font-semibold ${
                      isActive ? 'bg-primary/10 text-primary' : 'bg-background text-muted-foreground'
                    }`}>
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Tab content card */}
        <div className="bg-card border border-border rounded-2xl p-6">
          {activeTab === 'tableau-de-bord' && <SellerOverview onTabChange={(t) => { setActiveTab(t); setLocation('/account?tab=' + t, { replace: true }); }} />}
          {activeTab === 'annonces'      && (myDealer ? <DealerAnnoncesTab /> : <MesAnnonces />)}
          {activeTab === 'encheres'      && <MesEncheres />}
          {activeTab === 'offres'        && <OffresConcessionnaires />}
          {activeTab === 'favoris'       && <MesFavoris />}
          {activeTab === 'messages'      && <MessagesTab conversations={allConversations} />}
          {activeTab === 'paiements'     && <MesPaiements />}
          {activeTab === 'parametres'    && <Parametres />}
          {activeTab === 'documentation' && <Documentation />}
          {activeTab === 'rendez-vous'   && (myDealer ? <DealerRendezVousTab /> : <MesRendezVous />)}
          {activeTab === 'conciergerie'  && <MesConciergerie />}
          {activeTab === 'alertes'       && <MesAlertes />}
          {activeTab === 'notifications' && <MesNotifications />}
          {activeTab === 'avis'          && <AvisClientsTab />}
          {activeTab === 'leads'         && <DealerLeadsTab />}
          {activeTab === 'statistiques'  && <DealerStatsTab />}
        </div>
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
