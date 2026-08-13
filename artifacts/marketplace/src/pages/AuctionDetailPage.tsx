/**
 * AuctionDetailPage — shows a single auction with countdown, current bid,
 * bid history, watch/follow button, and winner next-steps panel.
 *
 * Route: /encheres/:id  (public — bid/watch require auth)
 */
import React, { useState, useEffect } from 'react';
import { useParams, useLocation } from 'wouter';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { customFetch } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import {
  Loader2, ChevronLeft, Gavel, Clock, Users, TrendingUp,
  AlertCircle, CheckCircle2, MapPin, Fuel, Gauge, ChevronRight,
  Bell, BellOff, MessageCircle, Trophy,
} from 'lucide-react';

// ── Types ────────────────────────────────────────────────────────────────────
interface Bid {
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
  status: 'scheduled' | 'active' | 'ended' | 'cancelled';
  currentBidAmount: number | null;
  bidCount: number;
  winnerUserId: number | null;
  listing: AuctionListing;
  bids: Bid[];
}

// ── Countdown hook ────────────────────────────────────────────────────────────
function useCountdown(endTime: string | undefined) {
  const compute = () => {
    if (!endTime) return { days: 0, hours: 0, minutes: 0, seconds: 0, ended: true };
    const diff = new Date(endTime).getTime() - Date.now();
    if (diff <= 0) return { days: 0, hours: 0, minutes: 0, seconds: 0, ended: true };
    return {
      days:    Math.floor(diff / 86_400_000),
      hours:   Math.floor((diff % 86_400_000) / 3_600_000),
      minutes: Math.floor((diff % 3_600_000) / 60_000),
      seconds: Math.floor((diff % 60_000) / 1_000),
      ended: false,
    };
  };
  const [r, setR] = useState(compute);
  useEffect(() => {
    const id = setInterval(() => setR(compute), 1_000);
    return () => clearInterval(id);
  }, [endTime]);
  return r;
}

function CountdownDisplay({ endTime, status }: { endTime?: string; status: string }) {
  const r = useCountdown(endTime);
  if (status === 'scheduled') return (
    <div className="flex items-center gap-2 text-muted-foreground text-sm">
      <Clock className="w-4 h-4" />
      <span>Démarrage bientôt</span>
    </div>
  );
  if (status === 'ended' || r.ended) return (
    <div className="flex items-center gap-2 text-muted-foreground text-sm">
      <CheckCircle2 className="w-4 h-4 text-green-500" />
      <span>Enchère terminée</span>
    </div>
  );
  return (
    <div className="flex gap-2">
      {[
        { v: r.days,    l: 'j' },
        { v: r.hours,   l: 'h' },
        { v: r.minutes, l: 'm' },
        { v: r.seconds, l: 's' },
      ].map(({ v, l }) => (
        <div key={l} className="flex flex-col items-center bg-amber-50 border border-amber-200 rounded-lg px-2 py-1 min-w-[44px]">
          <span className="text-lg font-bold text-amber-700 leading-none tabular-nums">
            {String(v).padStart(2, '0')}
          </span>
          <span className="text-[10px] text-amber-500">{l}</span>
        </div>
      ))}
    </div>
  );
}

function formatXOF(n: number) {
  return n.toLocaleString('fr-CI') + ' FCFA';
}

function formatDate(s: string) {
  return new Date(s).toLocaleString('fr-CI', { dateStyle: 'medium', timeStyle: 'short' });
}

export default function AuctionDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [, navigate] = useLocation();
  const { user } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();

  const [photoIndex, setPhotoIndex] = useState(0);
  const [bidAmount, setBidAmount] = useState('');
  const [contactingBuyer, setContactingBuyer] = useState(false);

  // ── Auction data ───────────────────────────────────────────────────────────
  const { data: auction, isLoading, error } = useQuery<AuctionDetail>({
    queryKey: ['auction', id],
    queryFn: () => customFetch(`/api/auctions/${id}`),
    refetchInterval: 15_000,
  });

  // ── Watch status ───────────────────────────────────────────────────────────
  const { data: watchData, refetch: refetchWatch } = useQuery<{ watching: boolean }>({
    queryKey: ['auction-watch', id],
    queryFn: () => customFetch(`/api/auctions/${id}/watch`),
    enabled: !!user && !!id,
    retry: false,
  });
  const isWatching = watchData?.watching ?? false;

  const toggleWatch = useMutation({
    mutationFn: () =>
      customFetch<{ watching: boolean }>(`/api/auctions/${id}/watch`, {
        method: isWatching ? 'DELETE' : 'POST',
      }),
    onSuccess: (data) => {
      qc.setQueryData(['auction-watch', id], data);
      toast({
        title: data.watching ? '🔔 Enchère suivie' : '🔕 Enchère retirée',
        description: data.watching
          ? 'Vous serez notifié en cas de nouvelle offre.'
          : 'Vous ne recevrez plus de notifications pour cette enchère.',
      });
    },
    onError: () => {
      if (!user) navigate('/login');
    },
  });

  // ── Place bid ──────────────────────────────────────────────────────────────
  const placeBid = useMutation({
    mutationFn: (amount: number) =>
      customFetch<any>(`/api/auctions/${id}/bids`, {
        method: 'POST',
        body: JSON.stringify({ amount }),
      }),
    onSuccess: (data) => {
      toast({ title: '✅ Offre placée !', description: `Votre offre de ${formatXOF(Number(bidAmount))} est enregistrée.` });
      setBidAmount(String(data.minNextBid));
      qc.invalidateQueries({ queryKey: ['auction', id] });
      // Auto-follow after bidding
      if (!isWatching) toggleWatch.mutate();
    },
    onError: (e: any) => {
      toast({ title: 'Erreur', description: e?.data?.error ?? e?.message ?? 'Erreur inattendue', variant: 'destructive' });
    },
  });

  // ── Contact seller (winner flow) ───────────────────────────────────────────
  const handleContactSeller = async () => {
    if (!auction) return;
    setContactingBuyer(true);
    try {
      const conv = await customFetch<{ id: number }>('/api/conversations', {
        method: 'POST',
        body: JSON.stringify({
          listingId: auction.listingId,
          message: `Bonjour, j'ai remporté votre enchère pour « ${auction.listing.title} » avec une offre de ${formatXOF(auction.currentBidAmount ?? 0)}. Pouvons-nous finaliser la transaction ?`,
        }),
      });
      navigate(`/messages/${conv.id}`);
    } catch {
      toast({ title: 'Erreur', description: 'Impossible de démarrer la conversation.', variant: 'destructive' });
    } finally {
      setContactingBuyer(false);
    }
  };

  const handleBid = () => {
    if (!user) { toast({ title: 'Connexion requise', description: 'Connectez-vous pour enchérir.', variant: 'destructive' }); navigate('/login'); return; }
    const amount = Number(bidAmount);
    if (!bidAmount || isNaN(amount) || amount < 1) {
      toast({ title: 'Montant invalide', variant: 'destructive' }); return;
    }
    placeBid.mutate(amount);
  };

  if (isLoading) return (
    <div className="min-h-screen flex items-center justify-center">
      <Loader2 className="w-6 h-6 animate-spin text-amber-500" />
    </div>
  );

  if (error || !auction) return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-3">
      <AlertCircle className="w-10 h-10 text-muted-foreground" />
      <p className="text-muted-foreground">Enchère introuvable</p>
      <Button variant="outline" onClick={() => navigate('/encheres')}>Voir toutes les enchères</Button>
    </div>
  );

  const l = auction.listing;
  const images = l.images ?? [];
  const currentBid = auction.currentBidAmount ?? auction.startPrice;
  const isActive   = auction.status === 'active';
  const isEnded    = auction.status === 'ended';
  const isScheduled = auction.status === 'scheduled';
  const isSeller   = user?.id === l.userId;
  const isWinner   = isEnded && auction.winnerUserId === user?.id;
  const minNextBid = (auction.currentBidAmount ?? auction.startPrice - 1) + 1;

  return (
    <div className="min-h-screen bg-background">
      {/* Back nav */}
      <div className="border-b bg-white sticky top-0 z-10">
        <div className="max-w-5xl mx-auto px-4 h-14 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button onClick={() => navigate('/encheres')} className="p-1.5 rounded-lg hover:bg-gray-100 transition-colors">
              <ChevronLeft className="w-5 h-5" />
            </button>
            <Gavel className="w-5 h-5 text-amber-500 flex-shrink-0" />
            <span className="font-semibold text-sm truncate max-w-[200px] sm:max-w-none">{l.title}</span>
          </div>

          {/* Watch button — top nav (desktop) */}
          {!isSeller && !isEnded && user && (
            <button
              onClick={() => toggleWatch.mutate()}
              disabled={toggleWatch.isPending}
              className={`hidden sm:flex items-center gap-1.5 text-sm font-medium px-3 py-1.5 rounded-lg border transition-colors ${
                isWatching
                  ? 'bg-amber-50 border-amber-200 text-amber-700 hover:bg-amber-100'
                  : 'border-border text-muted-foreground hover:border-amber-300 hover:text-amber-700'
              }`}
            >
              {isWatching ? <BellOff className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
              {isWatching ? 'Ne plus suivre' : 'Suivre'}
            </button>
          )}
        </div>
      </div>

      {/* Winner banner */}
      {isWinner && (
        <div className="bg-gradient-to-r from-amber-500 to-amber-600 text-white">
          <div className="max-w-5xl mx-auto px-4 py-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Trophy className="w-6 h-6 flex-shrink-0" />
              <div>
                <p className="font-bold">🏆 Vous avez remporté cette enchère !</p>
                <p className="text-amber-100 text-sm">Prix final : {formatXOF(auction.currentBidAmount ?? 0)} — Contactez le vendeur pour finaliser la transaction.</p>
              </div>
            </div>
            <Button
              onClick={handleContactSeller}
              disabled={contactingBuyer}
              className="bg-white text-amber-700 hover:bg-amber-50 font-semibold flex-shrink-0 gap-2"
            >
              {contactingBuyer ? <Loader2 className="w-4 h-4 animate-spin" /> : <MessageCircle className="w-4 h-4" />}
              Contacter le vendeur
            </Button>
          </div>
        </div>
      )}

      <div className="max-w-5xl mx-auto px-4 py-6 grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* ── Left: photos + details ────────────────────────────── */}
        <div className="lg:col-span-3 space-y-4">
          {/* Photo carousel */}
          <div className="relative rounded-2xl overflow-hidden bg-gray-100 aspect-[4/3]">
            {images.length > 0 ? (
              <img src={images[photoIndex]} alt={l.title} className="w-full h-full object-cover" />
            ) : (
              <div className="w-full h-full flex items-center justify-center">
                <Gavel className="w-12 h-12 text-gray-300" />
              </div>
            )}
            {images.length > 1 && (
              <>
                <button
                  onClick={() => setPhotoIndex((i) => (i - 1 + images.length) % images.length)}
                  className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/40 text-white flex items-center justify-center hover:bg-black/60"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setPhotoIndex((i) => (i + 1) % images.length)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/40 text-white flex items-center justify-center hover:bg-black/60"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex gap-1">
                  {images.map((_, i) => (
                    <button key={i} onClick={() => setPhotoIndex(i)}
                      className={`w-1.5 h-1.5 rounded-full transition-colors ${i === photoIndex ? 'bg-white' : 'bg-white/40'}`} />
                  ))}
                </div>
              </>
            )}
          </div>

          {/* Thumbnails */}
          {images.length > 1 && (
            <div className="flex gap-2 overflow-x-auto pb-1">
              {images.map((src, i) => (
                <button key={i} onClick={() => setPhotoIndex(i)}
                  className={`flex-shrink-0 w-16 h-12 rounded-lg overflow-hidden border-2 transition-colors ${i === photoIndex ? 'border-amber-500' : 'border-transparent'}`}>
                  <img src={src} alt="" className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}

          {/* Vehicle specs */}
          <div className="rounded-2xl border border-border p-4 space-y-3">
            <h2 className="font-bold text-lg">{l.title}</h2>
            <div className="flex items-center gap-1.5 text-muted-foreground text-sm">
              <MapPin className="w-4 h-4" /> {l.location}
            </div>
            <div className="flex flex-wrap gap-3 text-sm text-muted-foreground">
              {l.mileage != null && (
                <span className="flex items-center gap-1"><Gauge className="w-3.5 h-3.5" /> {l.mileage.toLocaleString('fr-CI')} km</span>
              )}
              {l.fuelType && (
                <span className="flex items-center gap-1"><Fuel className="w-3.5 h-3.5" /> {l.fuelType}</span>
              )}
              {l.color && <span>· {l.color}</span>}
              {l.transmission && <span>· {l.transmission === 'automatic' ? 'Automatique' : 'Manuelle'}</span>}
              <span className="px-2 py-0.5 rounded-full bg-gray-100 text-xs">{l.condition === 'new' ? 'Neuf' : 'Occasion'}</span>
            </div>
            {l.description && <p className="text-sm text-muted-foreground leading-relaxed">{l.description}</p>}
          </div>

          {/* Bid history */}
          {auction.bids.length > 0 && (
            <div className="rounded-2xl border border-border overflow-hidden">
              <div className="px-4 py-3 border-b bg-gray-50 flex items-center justify-between">
                <h3 className="font-semibold text-sm flex items-center gap-1.5">
                  <TrendingUp className="w-4 h-4 text-amber-500" /> Historique des offres
                </h3>
                <span className="text-xs text-muted-foreground">{auction.bidCount} offre{auction.bidCount !== 1 ? 's' : ''}</span>
              </div>
              <div className="divide-y">
                {auction.bids.slice(0, 10).map((bid, i) => (
                  <div key={bid.id} className={`flex items-center justify-between px-4 py-2.5 text-sm ${i === 0 ? 'bg-amber-50' : ''}`}>
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 rounded-full bg-gray-100 flex items-center justify-center text-xs font-medium">
                        {bid.bidderName ? bid.bidderName[0].toUpperCase() : '?'}
                      </div>
                      <span className="text-muted-foreground">
                        {bid.bidderName ?? 'Enchérisseur anonyme'}
                        {user?.id === bid.bidderId && <span className="ml-1 text-amber-600 font-medium">(vous)</span>}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className={`font-semibold ${i === 0 ? 'text-amber-700' : ''}`}>{formatXOF(bid.amount)}</span>
                      <p className="text-[10px] text-muted-foreground">{formatDate(bid.createdAt)}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* ── Right: auction panel ──────────────────────────────── */}
        <div className="lg:col-span-2">
          <div className="sticky top-20 space-y-4">
            {/* Status + countdown */}
            <div className="rounded-2xl border border-border p-4 space-y-4">
              <div className="flex items-center justify-between">
                <span className={`text-xs font-semibold uppercase tracking-widest px-2 py-0.5 rounded-full ${
                  isActive    ? 'bg-green-100 text-green-700' :
                  isEnded     ? 'bg-gray-100 text-gray-600' :
                  isScheduled ? 'bg-amber-100 text-amber-700' : 'bg-gray-100 text-gray-600'
                }`}>
                  {isActive ? '🟢 En cours' : isEnded ? '✅ Terminée' : isScheduled ? '⏳ Bientôt' : 'Annulée'}
                </span>
                <div className="flex items-center gap-1 text-muted-foreground text-xs">
                  <Users className="w-3.5 h-3.5" /> {auction.bidCount} offre{auction.bidCount !== 1 ? 's' : ''}
                </div>
              </div>

              {/* Countdown */}
              {!isEnded && (
                <div>
                  <p className="text-xs text-muted-foreground mb-1.5 flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" />
                    {isActive ? 'Temps restant' : 'Démarre dans'}
                  </p>
                  <CountdownDisplay endTime={isActive ? auction.endTime : auction.startTime} status={auction.status} />
                </div>
              )}

              {/* Price */}
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3">
                <p className="text-xs text-amber-600 mb-0.5">
                  {auction.currentBidAmount ? 'Meilleure offre' : 'Prix de départ'}
                </p>
                <p className="text-2xl font-extrabold text-amber-800">{formatXOF(currentBid)}</p>
              </div>

              {/* Bid form */}
              {isActive && !isSeller && (
                <div className="space-y-3">
                  <div>
                    <label className="text-xs font-medium text-muted-foreground">
                      Votre offre (min. {formatXOF(minNextBid)})
                    </label>
                    <div className="relative mt-1">
                      <Input
                        type="number"
                        value={bidAmount}
                        onChange={(e) => setBidAmount(e.target.value)}
                        placeholder={String(minNextBid)}
                        className="pr-16"
                        onKeyDown={(e) => e.key === 'Enter' && handleBid()}
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">FCFA</span>
                    </div>
                  </div>
                  <Button
                    onClick={handleBid}
                    disabled={placeBid.isPending}
                    className="w-full bg-amber-500 hover:bg-amber-600 text-white font-semibold"
                  >
                    {placeBid.isPending ? <><Loader2 className="w-4 h-4 animate-spin mr-2" />En cours…</> : '🔨 Placer une offre'}
                  </Button>
                  {!user && (
                    <p className="text-xs text-center text-muted-foreground">
                      Vous devez être{' '}
                      <a href="/login" className="text-amber-600 hover:underline">connecté</a>
                      {' '}pour enchérir.
                    </p>
                  )}
                </div>
              )}

              {isActive && isSeller && (
                <p className="text-xs text-center text-muted-foreground italic">
                  Vous ne pouvez pas enchérir sur votre propre annonce.
                </p>
              )}

              {/* Ended — no winner */}
              {isEnded && !auction.winnerUserId && !isWinner && (
                <div className="rounded-xl bg-gray-50 border border-border p-3 text-sm text-muted-foreground">
                  Aucun enchérisseur n'a atteint le prix de réserve. Le vendeur peut remettre le véhicule en vente.
                </div>
              )}

              {/* Ended — someone else won */}
              {isEnded && auction.winnerUserId && !isWinner && !isSeller && (
                <div className="rounded-xl bg-gray-50 border border-border p-3 text-sm text-muted-foreground">
                  Enchère remportée à {formatXOF(auction.currentBidAmount ?? 0)}.
                </div>
              )}

              {/* Watch button — mobile / non-bidding */}
              {!isSeller && !isEnded && (
                <button
                  onClick={() => {
                    if (!user) { navigate('/login'); return; }
                    toggleWatch.mutate();
                  }}
                  disabled={toggleWatch.isPending}
                  className={`w-full flex items-center justify-center gap-2 text-sm font-medium py-2 rounded-xl border transition-colors ${
                    isWatching
                      ? 'bg-amber-50 border-amber-200 text-amber-700 hover:bg-amber-100'
                      : 'border-border text-muted-foreground hover:border-amber-300 hover:text-amber-700'
                  }`}
                >
                  {toggleWatch.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> :
                   isWatching ? <BellOff className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
                  {isWatching ? 'Ne plus suivre cette enchère' : 'Suivre cette enchère'}
                </button>
              )}
            </div>

            {/* Dates */}
            <div className="rounded-2xl border border-border p-4 text-xs text-muted-foreground space-y-1.5">
              <div className="flex justify-between">
                <span>Début</span>
                <span className="font-medium text-foreground">{formatDate(auction.startTime)}</span>
              </div>
              <div className="flex justify-between">
                <span>Fin</span>
                <span className="font-medium text-foreground">{formatDate(auction.endTime)}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
