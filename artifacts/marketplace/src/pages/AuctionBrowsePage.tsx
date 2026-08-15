/**
 * AuctionBrowsePage — public grid of auctions with tab filtering.
 *
 * Route: /encheres  (public)
 */
import React, { useState, useEffect, useRef } from 'react';
import { Link, useLocation } from 'wouter';
import { Button } from '@/components/ui/button';
import { Loader2, Gavel, Clock, TrendingUp, AlertCircle, Plus } from 'lucide-react';
import SeoHead from '@/components/SeoHead';

// ── Types ──────────────────────────────────────────────────────────────────────
type AuctionStatus = 'active' | 'scheduled' | 'ended' | 'cancelled';

interface AuctionItem {
  id: number;
  listingId: number;
  startPrice: number;
  currentBidAmount: number | null;
  bidCount: number;
  endTime: string;
  startTime: string;
  status: AuctionStatus;
  listing: {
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
  };
}

interface AuctionsResponse {
  items: AuctionItem[];
  total: number;
  page: number;
  limit: number;
}

type Tab = 'active' | 'scheduled' | 'ended';

// ── Helpers ─────────────────────────────────────────────────────────────────────
function formatFCFA(n: number): string {
  return n.toLocaleString('fr-FR') + ' FCFA';
}

// ── Live countdown hook ─────────────────────────────────────────────────────────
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

// ── Countdown string for card ───────────────────────────────────────────────────
function CountdownText({ auction }: { auction: AuctionItem }) {
  const target = auction.status === 'active' ? auction.endTime : auction.startTime;
  const r = useCountdown(target);

  if (auction.status === 'ended' || auction.status === 'cancelled') {
    return <span>Terminée</span>;
  }
  if (r.ended) return <span>Terminée</span>;

  const pad = (n: number) => String(n).padStart(2, '0');
  const prefix = auction.status === 'scheduled' ? 'Débute dans ' : '';
  if (r.days > 0) {
    return <span>{prefix}{r.days}j {pad(r.hours)}:{pad(r.minutes)}:{pad(r.seconds)}</span>;
  }
  return <span>{prefix}{pad(r.hours)}:{pad(r.minutes)}:{pad(r.seconds)}</span>;
}

// ── Auction Card ────────────────────────────────────────────────────────────────
function AuctionCard({ auction }: { auction: AuctionItem }) {
  const [, navigate] = useLocation();
  const img = auction.listing.images?.[0];
  const hasBids = (auction.currentBidAmount ?? 0) > 0;
  const displayPrice = auction.currentBidAmount ?? auction.startPrice;

  const isLive      = auction.status === 'active';
  const isScheduled = auction.status === 'scheduled';

  return (
    <article
      onClick={() => navigate(`/encheres/${auction.id}`)}
      className="group rounded-2xl border border-border bg-card overflow-hidden shadow-sm hover:shadow-lg hover:-translate-y-0.5 transition-all duration-200 cursor-pointer flex flex-col"
    >
      {/* Photo */}
      <div className="relative aspect-[4/3] bg-muted overflow-hidden">
        {img ? (
          <img
            src={img}
            alt={auction.listing.title}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <Gavel className="w-10 h-10 text-muted-foreground/30" />
          </div>
        )}

        {/* Status badge */}
        {isLive && (
          <div className="absolute top-2 left-2 flex items-center gap-1.5 bg-red-600 text-white text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full">
            <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
            EN DIRECT
          </div>
        )}
        {isScheduled && (
          <div className="absolute top-2 left-2 bg-amber-400 text-white text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full">
            À VENIR
          </div>
        )}
        {!isLive && !isScheduled && (
          <div className="absolute top-2 left-2 bg-gray-400 text-white text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full">
            TERMINÉE
          </div>
        )}

        {/* Bid count badge */}
        <div className="absolute top-2 right-2 flex items-center gap-0.5 bg-black/50 text-white text-[10px] rounded-full px-1.5 py-0.5">
          <TrendingUp className="w-3 h-3" />
          <span>{auction.bidCount} offre{auction.bidCount !== 1 ? 's' : ''}</span>
        </div>
      </div>

      {/* Content */}
      <div className="p-3 space-y-2 flex-1 flex flex-col">
        {/* Title */}
        <h3 className="font-semibold text-sm leading-tight line-clamp-1">
          {auction.listing.make} {auction.listing.model} {auction.listing.year}
        </h3>

        {/* Price */}
        <div className="rounded-lg bg-amber-50 border border-amber-100 px-2.5 py-1.5">
          <p className="text-[10px] text-amber-600">
            {hasBids ? 'Enchère actuelle' : 'Mise de départ'}
          </p>
          <p className="text-base font-extrabold text-amber-800 leading-tight">
            {formatFCFA(displayPrice)}
          </p>
        </div>

        {/* Countdown */}
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums mt-auto">
          <Clock className="w-3.5 h-3.5 flex-shrink-0" />
          <CountdownText auction={auction} />
        </div>
      </div>
    </article>
  );
}

// ── Skeleton Card ───────────────────────────────────────────────────────────────
function SkeletonCard() {
  return (
    <div className="rounded-2xl border border-border bg-card overflow-hidden animate-pulse">
      <div className="aspect-[4/3] bg-muted" />
      <div className="p-3 space-y-2">
        <div className="h-4 bg-muted rounded w-3/4" />
        <div className="h-10 bg-muted rounded" />
        <div className="h-3 bg-muted rounded w-1/3" />
      </div>
    </div>
  );
}

// ── Main Page ───────────────────────────────────────────────────────────────────
export default function AuctionBrowsePage() {
  const [activeTab, setActiveTab] = useState<Tab>('active');
  const [auctions, setAuctions] = useState<AuctionItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // API statuses: live / scheduled / ended / cancelled — the page uses 'active' for live
  const statusParam = activeTab === 'active' ? 'live' : activeTab === 'scheduled' ? 'scheduled' : 'ended,cancelled';

  const fetchAuctions = async () => {
    try {
      const res = await fetch(`/api/auctions?status=${statusParam}&limit=24`);
      if (!res.ok) throw new Error('fetch failed');
      const data: any = await res.json();
      const statusMap: Record<string, AuctionStatus> = { live: 'active', scheduled: 'scheduled', ended: 'ended', cancelled: 'cancelled' };
      const normalized: AuctionItem[] = (data.items ?? []).map((a: any) => ({
        id: a.id,
        listingId: a.listingId,
        startPrice: a.startingBid,
        currentBidAmount: a.currentBid ?? null,
        bidCount: a.bidCount ?? 0,
        endTime: a.endsAt,
        startTime: a.startsAt,
        status: statusMap[a.status] ?? 'ended',
        listing: {
          id: a.listingId,
          title: a.listing?.title ?? '',
          make: a.listing?.make ?? '',
          model: a.listing?.model ?? '',
          year: a.listing?.year ?? 0,
          images: a.listing?.images ?? [],
          location: a.listing?.location ?? '',
          vehicleType: a.listing?.vehicleType ?? 'car',
          condition: a.listing?.condition ?? 'used',
          mileage: a.listing?.mileage ?? null,
        },
      }));
      const filtered = normalized.filter((a) => {
        if (activeTab === 'ended') return a.status === 'ended' || a.status === 'cancelled';
        return a.status === activeTab;
      });
      setAuctions(filtered);
      setTotal(data.total ?? filtered.length);
      setError(false);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setLoading(true);
    setAuctions([]);
    fetchAuctions();

    // Poll every 15s while tab is active (only for live auctions)
    if (activeTab === 'active') {
      intervalRef.current = setInterval(fetchAuctions, 15_000);
    }
    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [activeTab]);

  const tabs: { id: Tab; label: string }[] = [
    { id: 'active',    label: 'En cours' },
    { id: 'scheduled', label: 'À venir' },
    { id: 'ended',     label: 'Terminées' },
  ];

  return (
    <div className="min-h-screen bg-background">
      <SeoHead
        title="Enchères automobile — AutoMoto"
        description="Participez aux enchères de véhicules d'occasion en Côte d'Ivoire. Enchérissez en temps réel sur des voitures, motos et utilitaires vérifiés."
        canonicalPath="/encheres"
      />

      {/* Hero */}
      <section className="bg-gradient-to-br from-amber-500 to-amber-700 text-white py-10 px-4">
        <div className="max-w-5xl mx-auto">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center">
              <Gavel className="w-5 h-5" />
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold">Enchères en direct 🔨</h1>
          </div>
          <p className="text-amber-100 text-sm max-w-xl">
            Faites vos offres sur des véhicules sélectionnés. Chaque enchère se termine à une heure précise — le temps presse !
          </p>
          <div className="mt-5">
            <Link href="/sell/enchere">
              <Button className="bg-white text-amber-700 hover:bg-amber-50 font-semibold gap-2">
                <Plus className="w-4 h-4" />
                Créer une enchère
              </Button>
            </Link>
          </div>
        </div>
      </section>

      {/* Tab bar */}
      <div className="border-b bg-background sticky top-16 z-10">
        <div className="max-w-5xl mx-auto px-4 flex gap-1 pt-3">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-5 py-2.5 text-sm font-medium rounded-t-lg border-b-2 transition-colors ${
                activeTab === tab.id
                  ? 'border-amber-500 text-amber-700 bg-amber-50/50'
                  : 'border-transparent text-muted-foreground hover:text-foreground hover:border-border'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Grid */}
      <section className="max-w-5xl mx-auto px-4 py-8">
        {loading && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {Array.from({ length: 6 }).map((_, i) => <SkeletonCard key={i} />)}
          </div>
        )}

        {!loading && error && (
          <div className="flex flex-col items-center gap-3 py-16 text-center">
            <AlertCircle className="w-10 h-10 text-muted-foreground" />
            <p className="text-muted-foreground">Impossible de charger les enchères.</p>
            <Button variant="outline" onClick={fetchAuctions}>Réessayer</Button>
          </div>
        )}

        {!loading && !error && auctions.length === 0 && (
          <div className="flex flex-col items-center gap-4 py-20 text-center">
            <div className="w-16 h-16 rounded-2xl bg-amber-50 border border-amber-100 flex items-center justify-center">
              <Gavel className="w-8 h-8 text-amber-400" />
            </div>
            <div>
              <h2 className="text-lg font-bold mb-1">
                {activeTab === 'active'    ? 'Aucune enchère en cours'   :
                 activeTab === 'scheduled' ? 'Aucune enchère à venir'    :
                                            'Aucune enchère terminée'}
              </h2>
              <p className="text-sm text-muted-foreground max-w-xs">
                {activeTab === 'active'
                  ? 'Soyez le premier à mettre votre véhicule aux enchères.'
                  : 'Revenez plus tard ou créez votre propre enchère.'}
              </p>
            </div>
            {activeTab !== 'ended' && (
              <Link href="/sell/enchere">
                <Button className="bg-amber-500 hover:bg-amber-600 text-white gap-2">
                  <Plus className="w-4 h-4" /> Créer une enchère
                </Button>
              </Link>
            )}
          </div>
        )}

        {!loading && !error && auctions.length > 0 && (
          <>
            <div className="flex items-center justify-between mb-5">
              <p className="text-sm text-muted-foreground">
                <span className="font-semibold text-foreground">{total}</span>{' '}
                enchère{total !== 1 ? 's' : ''}
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {auctions.map((a) => <AuctionCard key={a.id} auction={a} />)}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
