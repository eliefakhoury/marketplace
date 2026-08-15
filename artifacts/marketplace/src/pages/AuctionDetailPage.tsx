/**
 * AuctionDetailPage — full auction view with countdown, bid panel, gallery,
 * bid history, watch/follow button, and winner next-steps panel.
 *
 * Route: /encheres/:id  (public — bid/watch require auth)
 */
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useLocation } from 'wouter';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import {
  Loader2, ChevronLeft, Gavel, Clock, Users, TrendingUp,
  AlertCircle, CheckCircle2, MapPin, Fuel, Gauge,
  Bell, BellOff, Trophy,
} from 'lucide-react';

// ── Types ────────────────────────────────────────────────────────────────────
type AuctionStatus = 'scheduled' | 'active' | 'ended' | 'cancelled';

interface BidRecord {
  id: number;
  amount: number;
  createdAt: string;
  bidderName: string | null;
  bidderId: number;
}

interface AuctionListing {
  id: number;
  title: string;
  make: string;
  model: string;
  year: number;
  images: string[];
  location: string;
  vehicleType: string;
  condition: string;
  mileage: number | null;
  description: string | null;
  fuelType: string | null;
  transmission: string | null;
  color: string | null;
  userId: number;
}

interface AuctionDetail {
  id: number;
  listingId: number;
  startPrice: number;
  reservePrice: number | null;
  startTime: string;
  endTime: string;
  status: AuctionStatus;
  currentBidAmount: number | null;
  bidCount: number;
  winnerUserId: number | null;
  listing: AuctionListing;
  bids: BidRecord[];
}

// ── Helpers ──────────────────────────────────────────────────────────────────
function formatFCFA(n: number): string {
  return n.toLocaleString('fr-FR') + ' FCFA';
}

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const s = Math.floor(diff / 1000);
  if (s < 60) return 'à l\'instant';
  const m = Math.floor(s / 60);
  if (m < 60) return `il y a ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `il y a ${h}h`;
  const d = Math.floor(h / 24);
  return `il y a ${d}j`;
}

// ── Live countdown hook ───────────────────────────────────────────────────────
function useCountdown(targetIso: string | undefined) {
  const compute = () => {
    if (!targetIso) return { days: 0, hours: 0, minutes: 0, seconds: 0, ended: true };
    const diff = new Date(targetIso).getTime() - Date.now();
    if (diff <= 0) return { days: 0, hours: 0, minutes: 0, seconds: 0, ended: true };
    return {
      days:    Math.floor(diff / 86_400_000),
      hours:   Math.floor((diff % 86_400_000) / 3_600_000),
      minutes: Math.floor((diff % 3_600_000)  / 60_000),
      seconds: Math.floor((diff % 60_000)      / 1_000),
      ended: false,
    };
  };
  const [r, setR] = useState(compute);
  useEffect(() => {
    const id = setInterval(() => setR(compute()), 1_000);
    return () => clearInterval(id);
  }, [targetIso]);
  return r;
}

// ── Countdown display panel ───────────────────────────────────────────────────
function CountdownDisplay({ targetIso, label }: { targetIso?: string; label?: string }) {
  const r = useCountdown(targetIso);
  const pad = (n: number) => String(n).padStart(2, '0');

  if (r.ended || !targetIso) return (
    <div className="flex items-center gap-2 text-muted-foreground text-sm">
      <CheckCircle2 className="w-4 h-4 text-green-500" />
      <span>Enchère terminée</span>
    </div>
  );

  return (
    <div>
      {label && <p className="text-xs text-muted-foreground mb-2 flex items-center gap-1"><Clock className="w-3.5 h-3.5" />{label}</p>}
      <div className="flex gap-2">
        {r.days > 0 && (
          <div className="flex flex-col items-center bg-amber-50 border border-amber-200 rounded-lg px-2 py-1 min-w-[44px]">
            <span className="text-lg font-bold text-amber-700 leading-none tabular-nums">{r.days}</span>
            <span className="text-[10px] text-amber-500">jour{r.days > 1 ? 's' : ''}</span>
          </div>
        )}
        {[
          { v: r.hours,   l: 'h' },
          { v: r.minutes, l: 'm' },
          { v: r.seconds, l: 's' },
        ].map(({ v, l }) => (
          <div key={l} className="flex flex-col items-center bg-amber-50 border border-amber-200 rounded-lg px-2 py-1 min-w-[44px]">
            <span className="text-lg font-bold text-amber-700 leading-none tabular-nums">{pad(v)}</span>
            <span className="text-[10px] text-amber-500">{l}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function AuctionDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [, navigate] = useLocation();
  const { user, isAuthenticated } = useAuth();
  const { toast } = useToast();

  const [auction, setAuction]           = useState<AuctionDetail | null>(null);
  const [loading, setLoading]           = useState(true);
  const [fetchError, setFetchError]     = useState(false);
  const [photoIndex, setPhotoIndex]     = useState(0);
  const [isWatching, setIsWatching]     = useState(false);
  const [watchLoading, setWatchLoading] = useState(false);
  const [bidAmount, setBidAmount]       = useState('');
  const [autoBidOn, setAutoBidOn]       = useState(false);
  const [maxAutoBid, setMaxAutoBid]     = useState('');
  const [bidLoading, setBidLoading]     = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // ── Fetch auction ──────────────────────────────────────────────────────────
  const fetchAuction = useCallback(async () => {
    if (!id) return;
    try {
      const res = await fetch(`/api/auctions/${id}`);
      if (!res.ok) throw new Error('not found');
      const data: any = await res.json();
      // Normalize the API response into the page's shape
      const statusMap: Record<string, AuctionStatus> = { live: 'active', scheduled: 'scheduled', draft: 'scheduled', ended: 'ended', cancelled: 'cancelled' };
      const normalized: AuctionDetail = {
        id: data.id,
        listingId: data.listingId,
        startPrice: data.startingBid,
        reservePrice: data.reservePrice ?? (data.isReserveSet ? 0 : null),
        startTime: data.startsAt,
        endTime: data.endsAt,
        status: statusMap[data.status] ?? 'ended',
        currentBidAmount: data.currentBid ?? null,
        bidCount: data.bidCount ?? 0,
        winnerUserId: data.winnerId ?? null,
        listing: {
          id: data.listingId,
          userId: data.sellerId,
          title: data.listing?.title ?? '',
          make: data.listing?.make ?? '',
          model: data.listing?.model ?? '',
          year: data.listing?.year ?? 0,
          images: data.listing?.images ?? [],
          location: data.listing?.location ?? '',
          vehicleType: data.listing?.vehicleType ?? 'car',
          condition: data.listing?.condition ?? 'used',
          mileage: data.listing?.mileage ?? null,
          description: data.listing?.description ?? null,
          fuelType: data.listing?.fuelType ?? null,
          transmission: data.listing?.transmission ?? null,
          color: data.listing?.color ?? null,
        },
        bids: (data.bidHistory ?? []).map((b: any, i: number) => ({
          id: i,
          amount: b.amount,
          createdAt: b.createdAt,
          bidderName: b.bidderLabel ?? b.bidderName ?? null,
          bidderId: b.isYours && user?.id ? user.id : -(i + 1),
        })),
      };
      setAuction(normalized);
      setFetchError(false);
    } catch {
      setFetchError(true);
    } finally {
      setLoading(false);
    }
  }, [id, user?.id]);

  // ── Fetch watch status ─────────────────────────────────────────────────────
  const fetchWatchStatus = useCallback(async () => {
    if (!id || !isAuthenticated) return;
    try {
      const res = await fetch(`/api/auctions/${id}/watch`);
      if (res.ok) {
        const data = await res.json();
        setIsWatching(data.watching ?? false);
      }
    } catch { /* noop */ }
  }, [id, isAuthenticated]);

  useEffect(() => {
    fetchAuction();
    fetchWatchStatus();
  }, [fetchAuction, fetchWatchStatus]);

  // Poll every 10s while live
  useEffect(() => {
    if (auction?.status === 'active') {
      pollRef.current = setInterval(fetchAuction, 10_000);
    }
    return () => {
      if (pollRef.current) {
        clearInterval(pollRef.current);
        pollRef.current = null;
      }
    };
  }, [auction?.status, fetchAuction]);

  // ── Set default bid amount ─────────────────────────────────────────────────
  useEffect(() => {
    if (!auction) return;
    const minNext = auction.currentBidAmount != null
      ? auction.currentBidAmount + 1
      : auction.startPrice;
    if (!bidAmount) setBidAmount(String(minNext));
  }, [auction?.currentBidAmount, auction?.startPrice]);

  // ── Toggle watch ───────────────────────────────────────────────────────────
  const handleToggleWatch = async () => {
    if (!isAuthenticated) { navigate('/login'); return; }
    setWatchLoading(true);
    try {
      const method = isWatching ? 'DELETE' : 'POST';
      const res = await fetch(`/api/auctions/${id}/watch`, { method });
      if (res.ok) {
        const data = await res.json();
        setIsWatching(data.watching ?? !isWatching);
        toast({
          title: data.watching ? '🔔 Enchère suivie' : '🔕 Enchère retirée',
          description: data.watching
            ? 'Vous serez notifié en cas de nouvelle offre.'
            : 'Vous ne recevrez plus de notifications pour cette enchère.',
        });
      }
    } catch {
      toast({ title: 'Erreur', description: 'Impossible de modifier le suivi.', variant: 'destructive' });
    } finally {
      setWatchLoading(false);
    }
  };

  // ── Place bid ──────────────────────────────────────────────────────────────
  const handleBid = async () => {
    if (!isAuthenticated) { navigate('/login'); return; }
    const amount = Number(bidAmount);
    if (!bidAmount || isNaN(amount) || amount < 1) {
      toast({ title: 'Montant invalide', variant: 'destructive' }); return;
    }
    if (!auction) return;

    const minNext = auction.currentBidAmount != null
      ? auction.currentBidAmount + 1
      : auction.startPrice;

    if (amount < minNext) {
      toast({
        title: 'Montant insuffisant',
        description: `L'enchère minimum est de ${formatFCFA(minNext)}.`,
        variant: 'destructive',
      });
      return;
    }

    setBidLoading(true);
    // Optimistic update
    const prevBids = auction.bids;
    const optimistic: AuctionDetail = {
      ...auction,
      currentBidAmount: amount,
      bidCount: auction.bidCount + 1,
      bids: [
        {
          id: -1,
          amount,
          createdAt: new Date().toISOString(),
          bidderName: user?.name ?? null,
          bidderId: user?.id ?? 0,
        },
        ...prevBids,
      ],
    };
    setAuction(optimistic);

    try {
      const body: Record<string, unknown> = { amount };
      if (autoBidOn && maxAutoBid) body.maxAutoBid = Number(maxAutoBid);
      const res = await fetch(`/api/auctions/${id}/bid`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        // Roll back
        setAuction(auction);
        toast({ title: 'Erreur', description: data?.error ?? 'Erreur inattendue.', variant: 'destructive' });
        return;
      }
      toast({
        title: '✅ Offre placée !',
        description: `Votre offre de ${formatFCFA(amount)} est enregistrée.`,
      });
      if (data.minNextBid) setBidAmount(String(data.minNextBid));
      // Auto-watch after bidding
      if (!isWatching) {
        fetch(`/api/auctions/${id}/watch`, { method: 'POST' })
          .then(r => r.ok && setIsWatching(true))
          .catch(() => {});
      }
      // Refetch to get real server state
      await fetchAuction();
    } catch {
      setAuction(auction); // roll back
      toast({ title: 'Erreur réseau', description: 'Votre offre n\'a pas pu être envoyée.', variant: 'destructive' });
    } finally {
      setBidLoading(false);
    }
  };

  // ─────────────────────────────────────────────────────────────────────────
  if (loading) return (
    <div className="min-h-screen flex items-center justify-center">
      <Loader2 className="w-6 h-6 animate-spin text-amber-500" />
    </div>
  );

  if (fetchError || !auction) return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-3">
      <AlertCircle className="w-10 h-10 text-muted-foreground" />
      <p className="text-muted-foreground">Enchère introuvable</p>
      <Button variant="outline" onClick={() => navigate('/encheres')}>Voir toutes les enchères</Button>
    </div>
  );

  const l           = auction.listing;
  const images      = l.images ?? [];
  const isActive    = auction.status === 'active';
  const isEnded     = auction.status === 'ended' || auction.status === 'cancelled';
  const isScheduled = auction.status === 'scheduled';
  const isSeller    = user?.id === l.userId;
  const isWinner    = isEnded && auction.winnerUserId != null && auction.winnerUserId === user?.id;
  const hasBids     = auction.currentBidAmount != null;
  const currentBid  = auction.currentBidAmount ?? auction.startPrice;
  const minNextBid  = auction.currentBidAmount != null
    ? auction.currentBidAmount + 1
    : auction.startPrice;

  // Is user the current highest bidder?
  const isHighestBidder =
    isAuthenticated && user != null &&
    auction.bids.length > 0 &&
    auction.bids[0].bidderId === user.id;

  // User's own highest bid amount
  const myBid = isAuthenticated && user != null
    ? auction.bids.find((b) => b.bidderId === user.id)?.amount ?? null
    : null;

  return (
    <div className="min-h-screen bg-background">
      {/* Back nav */}
      <div className="border-b bg-background sticky top-0 z-10">
        <div className="max-w-5xl mx-auto px-4 h-14 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              onClick={() => navigate('/encheres')}
              className="p-1.5 rounded-lg hover:bg-muted transition-colors"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <Gavel className="w-5 h-5 text-amber-500 flex-shrink-0" />
            <span className="font-semibold text-sm truncate max-w-[200px] sm:max-w-none">{l.title}</span>
          </div>

          {/* Watch button — desktop top nav */}
          {!isSeller && !isEnded && isAuthenticated && (
            <button
              onClick={handleToggleWatch}
              disabled={watchLoading}
              className={`hidden sm:flex items-center gap-1.5 text-sm font-medium px-3 py-1.5 rounded-lg border transition-colors ${
                isWatching
                  ? 'bg-amber-50 border-amber-200 text-amber-700 hover:bg-amber-100'
                  : 'border-border text-muted-foreground hover:border-amber-300 hover:text-amber-700'
              }`}
            >
              {watchLoading ? <Loader2 className="w-4 h-4 animate-spin" /> :
               isWatching ? <BellOff className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
              {isWatching ? 'Ne plus suivre' : 'Suivre'}
            </button>
          )}
        </div>
      </div>

      {/* Winner banner */}
      {isWinner && (
        <div className="bg-gradient-to-r from-amber-500 to-amber-600 text-white">
          <div className="max-w-5xl mx-auto px-4 py-4 flex items-center gap-3">
            <Trophy className="w-6 h-6 flex-shrink-0" />
            <p className="font-bold">
              🏆 Vous avez remporté cette enchère ! Le vendeur va vous contacter.
            </p>
          </div>
        </div>
      )}

      <div className="max-w-5xl mx-auto px-4 py-6 grid grid-cols-1 lg:grid-cols-5 gap-6">

        {/* ── LEFT: photos + details + bid history ─────────────────── */}
        <div className="lg:col-span-3 space-y-4">

          {/* Main photo */}
          <div className="relative rounded-2xl overflow-hidden bg-muted aspect-[4/3]">
            {images.length > 0 ? (
              <img
                src={images[photoIndex]}
                alt={l.title}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center">
                <Gavel className="w-12 h-12 text-muted-foreground/30" />
              </div>
            )}
          </div>

          {/* Thumbnails */}
          {images.length > 1 && (
            <div className="flex gap-2 overflow-x-auto pb-1">
              {images.map((src, i) => (
                <button
                  key={i}
                  onClick={() => setPhotoIndex(i)}
                  className={`flex-shrink-0 w-16 h-12 rounded-lg overflow-hidden border-2 transition-colors ${
                    i === photoIndex ? 'border-amber-500' : 'border-transparent opacity-70 hover:opacity-100'
                  }`}
                >
                  <img src={src} alt="" className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}

          {/* Car details card */}
          <div className="rounded-2xl border border-border p-4 space-y-3">
            <h2 className="font-bold text-lg">{l.make} {l.model} {l.year}</h2>
            <div className="flex flex-wrap gap-3 text-sm text-muted-foreground">
              {l.location && (
                <span className="flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5" /> {l.location}
                </span>
              )}
              {l.mileage != null && (
                <span className="flex items-center gap-1">
                  <Gauge className="w-3.5 h-3.5" /> {l.mileage.toLocaleString('fr-FR')} km
                </span>
              )}
              {l.fuelType && (
                <span className="flex items-center gap-1">
                  <Fuel className="w-3.5 h-3.5" /> {l.fuelType}
                </span>
              )}
              {l.transmission && (
                <span>· {l.transmission === 'automatic' ? 'Automatique' : 'Manuelle'}</span>
              )}
              {l.color && <span>· {l.color}</span>}
              <span className="px-2 py-0.5 rounded-full bg-muted text-xs">
                {l.condition === 'new' ? 'Neuf' :
                 l.condition === 'excellent' ? 'Excellent état' :
                 l.condition === 'good' ? 'Bon état' :
                 l.condition === 'fair' ? 'État correct' :
                 'Occasion'}
              </span>
            </div>
            {l.description && (
              <p className="text-sm text-muted-foreground leading-relaxed">{l.description}</p>
            )}
          </div>

          {/* Bid history */}
          <div className="rounded-2xl border border-border overflow-hidden">
            <div className="px-4 py-3 border-b bg-muted/40 flex items-center justify-between">
              <h3 className="font-semibold text-sm flex items-center gap-1.5">
                <TrendingUp className="w-4 h-4 text-amber-500" /> Historique des enchères
              </h3>
              <span className="text-xs text-muted-foreground">
                {auction.bidCount} offre{auction.bidCount !== 1 ? 's' : ''}
              </span>
            </div>
            {auction.bids.length === 0 ? (
              <div className="px-4 py-8 text-center text-sm text-muted-foreground">
                Aucune enchère pour le moment. Soyez le premier !
              </div>
            ) : (
              <div className="divide-y">
                {auction.bids.slice(0, 10).map((bid, i) => {
                  const isYours = user != null && bid.bidderId === user.id;
                  return (
                    <div
                      key={bid.id}
                      className={`flex items-center justify-between px-4 py-2.5 text-sm ${
                        isYours ? 'bg-blue-50' : i === 0 ? 'bg-amber-50/60' : ''
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-full bg-muted flex items-center justify-center text-xs font-medium">
                          {bid.bidderName ? bid.bidderName[0].toUpperCase() : '?'}
                        </div>
                        <span className={`text-muted-foreground ${isYours ? 'font-semibold text-blue-700' : ''}`}>
                          {bid.bidderName ?? 'Enchérisseur anonyme'}
                          {isYours && <span className="ml-1 text-xs">(vous)</span>}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className={`font-semibold ${i === 0 ? 'text-amber-700' : ''}`}>
                          {formatFCFA(bid.amount)}
                        </span>
                        <p className="text-[10px] text-muted-foreground">{timeAgo(bid.createdAt)}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* ── RIGHT: auction panel (sticky) ──────────────────────── */}
        <div className="lg:col-span-2">
          <div className="sticky top-20 space-y-4">
            <div className="rounded-2xl border border-border p-4 space-y-4">

              {/* Status badge */}
              <div className="flex items-center justify-between">
                {isActive && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest px-2.5 py-1 rounded-full bg-red-100 text-red-700">
                    <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
                    EN DIRECT 🔴
                  </span>
                )}
                {isScheduled && (
                  <span className="text-xs font-bold uppercase tracking-widest px-2.5 py-1 rounded-full bg-amber-100 text-amber-700">
                    À VENIR
                  </span>
                )}
                {isEnded && (
                  <span className="text-xs font-bold uppercase tracking-widest px-2.5 py-1 rounded-full bg-gray-100 text-gray-600">
                    TERMINÉE
                  </span>
                )}
                <div className="flex items-center gap-1 text-muted-foreground text-xs">
                  <Users className="w-3.5 h-3.5" />
                  {auction.bidCount} offre{auction.bidCount !== 1 ? 's' : ''}
                </div>
              </div>

              {/* Countdown */}
              {!isEnded && (
                <CountdownDisplay
                  targetIso={isActive ? auction.endTime : auction.startTime}
                  label={isActive ? 'Temps restant' : 'Démarre dans'}
                />
              )}
              {isEnded && (
                <div className="flex items-center gap-2 text-muted-foreground text-sm">
                  <CheckCircle2 className="w-4 h-4 text-green-500" />
                  <span>Enchère terminée</span>
                </div>
              )}

              {/* Current bid */}
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3">
                <p className="text-xs text-amber-600 mb-0.5">
                  {hasBids ? 'Enchère actuelle' : `Mise de départ : ${formatFCFA(auction.startPrice)}`}
                </p>
                <p className="text-2xl font-extrabold text-amber-800">{formatFCFA(currentBid)}</p>
                {isActive && (
                  <p className="text-xs text-amber-600 mt-1">
                    Prochaine enchère minimum : <strong>{formatFCFA(minNextBid)}</strong>
                  </p>
                )}
              </div>

              {/* Reserve price indicator (never show amount) */}
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Prix de réserve</span>
                <span className={auction.reservePrice != null ? 'text-amber-700 font-medium' : ''}>
                  {auction.reservePrice != null ? 'Oui' : 'Non'}
                </span>
              </div>

              {/* User's own bid info */}
              {isAuthenticated && myBid != null && (
                <div className="rounded-lg bg-blue-50 border border-blue-200 px-3 py-2 text-sm text-blue-700">
                  Votre enchère actuelle : <strong>{formatFCFA(myBid)}</strong>
                </div>
              )}

              {/* Highest bidder badge */}
              {isHighestBidder && isActive && (
                <div className="rounded-lg bg-green-50 border border-green-200 px-3 py-2 text-sm text-green-700 font-medium flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4" />
                  Vous êtes le meilleur enchérisseur
                </div>
              )}

              {/* Bid form — live + authenticated + not seller */}
              {isActive && !isSeller && isAuthenticated && (
                <div className="space-y-3">
                  <div>
                    <label className="text-xs font-medium text-muted-foreground">
                      Votre offre (min. {formatFCFA(minNextBid)})
                    </label>
                    <div className="relative mt-1">
                      <Input
                        type="number"
                        value={bidAmount}
                        min={minNextBid}
                        onChange={(e) => setBidAmount(e.target.value)}
                        placeholder={String(minNextBid)}
                        className="pr-16"
                        onKeyDown={(e) => e.key === 'Enter' && handleBid()}
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">FCFA</span>
                    </div>
                  </div>

                  {/* Auto-bid toggle */}
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-muted-foreground cursor-pointer" htmlFor="autobid-toggle">
                      Enchère automatique
                    </label>
                    <button
                      id="autobid-toggle"
                      type="button"
                      onClick={() => setAutoBidOn((v) => !v)}
                      className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                        autoBidOn ? 'bg-amber-500' : 'bg-muted'
                      }`}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                          autoBidOn ? 'translate-x-4' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>

                  {autoBidOn && (
                    <div>
                      <label className="text-xs font-medium text-muted-foreground">Montant maximum</label>
                      <div className="relative mt-1">
                        <Input
                          type="number"
                          value={maxAutoBid}
                          min={minNextBid}
                          onChange={(e) => setMaxAutoBid(e.target.value)}
                          placeholder="Montant max auto"
                          className="pr-16"
                        />
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">FCFA</span>
                      </div>
                    </div>
                  )}

                  <Button
                    onClick={handleBid}
                    disabled={bidLoading}
                    className="w-full bg-amber-500 hover:bg-amber-600 text-white font-semibold"
                  >
                    {bidLoading
                      ? <><Loader2 className="w-4 h-4 animate-spin mr-2" />En cours…</>
                      : 'Enchérir →'}
                  </Button>
                </div>
              )}

              {/* Live + not authenticated */}
              {isActive && !isAuthenticated && (
                <Button
                  className="w-full bg-amber-500 hover:bg-amber-600 text-white font-semibold"
                  onClick={() => navigate('/login')}
                >
                  Connectez-vous pour enchérir
                </Button>
              )}

              {/* Live + seller */}
              {isActive && isSeller && (
                <p className="text-xs text-center text-muted-foreground italic">
                  Vous ne pouvez pas enchérir sur votre propre annonce.
                </p>
              )}

              {/* Ended states */}
              {isEnded && auction.winnerUserId != null && isWinner && (
                <div className="rounded-xl bg-green-50 border border-green-200 p-3 space-y-2">
                  <div className="text-sm text-green-800 font-medium flex items-center gap-2">
                    <Trophy className="w-4 h-4 text-green-600 flex-shrink-0" />
                    🏆 Vous avez remporté cette enchère pour {formatFCFA(auction.currentBidAmount ?? auction.startPrice)} !
                  </div>
                  <p className="text-xs text-green-700">Une conversation avec le vendeur a été ouverte dans votre messagerie pour convenir du paiement et de la remise du véhicule.</p>
                  <Button onClick={() => navigate('/messages')} className="w-full bg-green-600 hover:bg-green-700 text-white font-semibold">
                    Contacter le vendeur →
                  </Button>
                </div>
              )}
              {isEnded && auction.winnerUserId != null && !isWinner && (
                <div className="rounded-xl bg-gray-50 border border-border p-3 text-sm text-muted-foreground">
                  Cette enchère est terminée.
                </div>
              )}
              {isEnded && auction.winnerUserId == null && (
                <div className="rounded-xl bg-gray-50 border border-border p-3 text-sm text-muted-foreground">
                  Prix de réserve non atteint. Enchère sans suite.
                </div>
              )}

              {/* Watch button */}
              {!isSeller && !isEnded && (
                <button
                  onClick={handleToggleWatch}
                  disabled={watchLoading}
                  className={`w-full flex items-center justify-center gap-2 text-sm font-medium py-2 rounded-xl border transition-colors ${
                    isWatching
                      ? 'bg-amber-50 border-amber-200 text-amber-700 hover:bg-amber-100'
                      : 'border-border text-muted-foreground hover:border-amber-300 hover:text-amber-700'
                  }`}
                >
                  {watchLoading ? <Loader2 className="w-4 h-4 animate-spin" /> :
                   isWatching ? <BellOff className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
                  {isWatching ? '✓ Vous suivez' : '🔔 Suivre cette enchère'}
                </button>
              )}
            </div>

            {/* Dates panel */}
            <div className="rounded-2xl border border-border p-4 text-xs text-muted-foreground space-y-1.5">
              <div className="flex justify-between">
                <span>Début</span>
                <span className="font-medium text-foreground">
                  {new Date(auction.startTime).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Fin</span>
                <span className="font-medium text-foreground">
                  {new Date(auction.endTime).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
