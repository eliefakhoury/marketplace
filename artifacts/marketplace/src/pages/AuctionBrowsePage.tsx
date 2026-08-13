/**
 * AuctionBrowsePage — public grid of all active/scheduled auctions.
 *
 * Route: /encheres  (public)
 */
import React, { useState, useEffect } from 'react';
import { Link } from 'wouter';
import { useQuery } from '@tanstack/react-query';
import { customFetch } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import {
  Loader2, Gavel, Clock, TrendingUp, MapPin, AlertCircle, Plus,
} from 'lucide-react';
import SeoHead from '@/components/SeoHead';

// ── Types ─────────────────────────────────────────────────────────────────────
interface AuctionItem {
  id: number;
  listingId: number;
  startPrice: number;
  currentBidAmount: number | null;
  bidCount: number;
  endTime: string;
  startTime: string;
  status: 'scheduled' | 'active' | 'ended' | 'cancelled';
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

interface AuctionPage {
  items: AuctionItem[];
  total: number;
  page: number;
  limit: number;
}

// ── Countdown hook ─────────────────────────────────────────────────────────────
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

function AuctionCard({ auction }: { auction: AuctionItem }) {
  const r = useCountdown(auction.status === 'active' ? auction.endTime : auction.startTime);
  const displayPrice = auction.currentBidAmount ?? auction.startPrice;
  const img = auction.listing.images?.[0];

  return (
    <Link href={`/encheres/${auction.id}`}>
      <article className="group rounded-2xl border border-border bg-white overflow-hidden shadow-sm hover:shadow-lg hover:-translate-y-0.5 transition-all duration-200 cursor-pointer">
        {/* Photo */}
        <div className="relative aspect-[4/3] bg-gray-100 overflow-hidden">
          {img ? (
            <img
              src={img}
              alt={auction.listing.title}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              <Gavel className="w-10 h-10 text-gray-200" />
            </div>
          )}

          {/* Status badge */}
          <div className={`absolute top-2 left-2 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${
            auction.status === 'active'    ? 'bg-green-500 text-white' :
            auction.status === 'scheduled' ? 'bg-amber-400 text-white' :
                                             'bg-gray-200 text-gray-600'
          }`}>
            {auction.status === 'active' ? '🟢 En cours' :
             auction.status === 'scheduled' ? '⏳ Bientôt' : 'Terminée'}
          </div>

          {/* Bid count */}
          <div className="absolute top-2 right-2 flex items-center gap-0.5 bg-black/50 text-white text-[10px] rounded-full px-1.5 py-0.5">
            <TrendingUp className="w-3 h-3" />
            <span>{auction.bidCount}</span>
          </div>
        </div>

        {/* Content */}
        <div className="p-3 space-y-2">
          {/* Title */}
          <div>
            <h3 className="font-semibold text-sm leading-tight line-clamp-1">
              {auction.listing.title}
            </h3>
            {auction.listing.mileage != null && (
              <p className="text-xs text-muted-foreground">
                {auction.listing.mileage.toLocaleString('fr-CI')} km
              </p>
            )}
          </div>

          {/* Location */}
          <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
            <MapPin className="w-3 h-3 flex-shrink-0" />
            <span className="truncate">{auction.listing.location}</span>
          </div>

          {/* Price */}
          <div className="rounded-lg bg-amber-50 border border-amber-100 px-2.5 py-1.5">
            <p className="text-[10px] text-amber-600">
              {auction.currentBidAmount ? 'Meilleure offre' : 'Prix de départ'}
            </p>
            <p className="text-base font-extrabold text-amber-800 leading-tight">
              {displayPrice.toLocaleString('fr-CI')}{' '}
              <span className="text-xs font-normal">FCFA</span>
            </p>
          </div>

          {/* Countdown */}
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Clock className="w-3.5 h-3.5 flex-shrink-0" />
            {r.ended ? (
              <span>Terminée</span>
            ) : (
              <span className="tabular-nums">
                {auction.status === 'scheduled' ? 'Démarre dans ' : ''}
                {r.days > 0 ? `${r.days}j ` : ''}
                {String(r.hours).padStart(2, '0')}h{' '}
                {String(r.minutes).padStart(2, '0')}m{' '}
                {String(r.seconds).padStart(2, '0')}s
              </span>
            )}
          </div>
        </div>
      </article>
    </Link>
  );
}

function SkeletonCard() {
  return (
    <div className="rounded-2xl border border-border bg-white overflow-hidden animate-pulse">
      <div className="aspect-[4/3] bg-gray-100" />
      <div className="p-3 space-y-2">
        <div className="h-4 bg-gray-100 rounded w-3/4" />
        <div className="h-3 bg-gray-100 rounded w-1/2" />
        <div className="h-10 bg-gray-100 rounded" />
        <div className="h-3 bg-gray-100 rounded w-1/3" />
      </div>
    </div>
  );
}

export default function AuctionBrowsePage() {
  const { data, isLoading, error, refetch } = useQuery<AuctionPage>({
    queryKey: ['auctions'],
    queryFn: () => customFetch('/api/auctions?limit=24'),
    refetchInterval: 60_000,
  });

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
            <h1 className="text-2xl sm:text-3xl font-extrabold">Enchères en cours</h1>
          </div>
          <p className="text-amber-100 text-sm max-w-xl">
            Enchérissez sur des véhicules vérifiés. Chaque enchère se termine à une heure précise — le temps presse !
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

      {/* Grid */}
      <section className="max-w-5xl mx-auto px-4 py-8">
        {isLoading && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {Array.from({ length: 6 }).map((_, i) => <SkeletonCard key={i} />)}
          </div>
        )}

        {error && (
          <div className="flex flex-col items-center gap-3 py-16 text-center">
            <AlertCircle className="w-10 h-10 text-muted-foreground" />
            <p className="text-muted-foreground">Impossible de charger les enchères.</p>
            <Button variant="outline" onClick={() => refetch()}>Réessayer</Button>
          </div>
        )}

        {!isLoading && !error && data && (
          <>
            {data.items.length === 0 ? (
              <div className="flex flex-col items-center gap-4 py-20 text-center">
                <div className="w-16 h-16 rounded-2xl bg-amber-50 border border-amber-100 flex items-center justify-center">
                  <Gavel className="w-8 h-8 text-amber-400" />
                </div>
                <div>
                  <h2 className="text-lg font-bold mb-1">Aucune enchère en cours</h2>
                  <p className="text-sm text-muted-foreground max-w-xs">
                    Soyez le premier à mettre votre véhicule aux enchères.
                  </p>
                </div>
                <Link href="/sell/enchere">
                  <Button className="bg-amber-500 hover:bg-amber-600 text-white gap-2">
                    <Plus className="w-4 h-4" /> Créer une enchère
                  </Button>
                </Link>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between mb-5">
                  <p className="text-sm text-muted-foreground">
                    <span className="font-semibold text-foreground">{data.total}</span> enchère{data.total !== 1 ? 's' : ''} active{data.total !== 1 ? 's' : ''}
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {data.items.map((a) => <AuctionCard key={a.id} auction={a} />)}
                </div>
              </>
            )}
          </>
        )}
      </section>
    </div>
  );
}
