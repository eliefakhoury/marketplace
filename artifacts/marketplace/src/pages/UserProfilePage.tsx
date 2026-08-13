import React, { useState } from 'react';
import { useParams } from 'wouter';
import { useQuery } from '@tanstack/react-query';
import SeoHead from '@/components/SeoHead';
import { useGetUserListings } from '@workspace/api-client-react';
import ListingCard from '@/components/ListingCard';
import { User, Car, Loader2, ChevronLeft, Calendar, ShieldCheck, CheckCircle2, Zap } from 'lucide-react';
import { Button } from '@/components/ui/button';

// ── Helpers ───────────────────────────────────────────────────────────────────

function StarRow({ rating, max = 5 }: { rating: number; max?: number }) {
  return (
    <span className="inline-flex items-center gap-0.5 text-amber-400">
      {Array.from({ length: max }).map((_, i) => {
        const filled = rating - i;
        if (filled >= 1) return <span key={i}>★</span>;
        if (filled >= 0.5) return <span key={i} className="relative inline-block">
          <span className="text-muted-foreground/40">★</span>
          <span className="absolute inset-0 overflow-hidden w-1/2">★</span>
        </span>;
        return <span key={i} className="text-muted-foreground/40">★</span>;
      })}
    </span>
  );
}

function TrustBadge({ label, score }: { label: 'Expert' | 'Fiable' | 'Bon' | 'Nouveau'; score: number }) {
  const colorClass =
    label === 'Expert' ? 'bg-green-700'
    : label === 'Fiable' ? 'bg-green-500'
    : label === 'Bon' ? 'bg-blue-500'
    : 'bg-gray-400';

  return (
    <div className="flex items-center gap-2 mt-1.5">
      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold text-white ${colorClass}`}>
        <ShieldCheck className="w-3 h-3" />
        {label} Vendeur
      </span>
      <span className="text-xs text-muted-foreground">{score}/100</span>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

interface ProfileData {
  id: number;
  name: string | null;
  createdAt: string;
  liveListings: number;
  trustScore: number;
  trustLabel: 'Expert' | 'Fiable' | 'Bon' | 'Nouveau';
  trustBreakdown: {
    identityVerified: number;
    rating: number;
    membership: number;
    soldListings: number;
    responseTime: number;
    avgRating: number | null;
    responseLabel: 'Rapide' | 'Normal' | 'Lent' | null;
  };
}

interface RatingItem {
  id: number;
  rating: number;
  comment: string | null;
  createdAt: string;
}

interface RatingsData {
  avgRating: number | null;
  ratingCount: number;
  ratings: RatingItem[];
}

export default function UserProfilePage() {
  const { userId } = useParams<{ userId: string }>();
  const uid = Number(userId);

  // Fetch full profile (includes trust score)
  const { data: profile } = useQuery<ProfileData>({
    queryKey: ['user-profile', uid],
    queryFn: () => fetch(`/api/users/${uid}`).then(r => r.ok ? r.json() : Promise.reject()),
    enabled: !!uid,
    staleTime: 300_000,
  });

  // Fetch seller ratings
  const { data: ratingsData } = useQuery<RatingsData>({
    queryKey: ['user-ratings', uid],
    queryFn: () => fetch(`/api/users/${uid}/ratings`).then(r => r.ok ? r.json() : Promise.reject()),
    enabled: !!uid,
    staleTime: 300_000,
  });

  const [showAllReviews, setShowAllReviews] = useState(false);

  const { data, isLoading, isError } = useGetUserListings(uid, { status: 'live' as any, limit: 50 } as any);
  const listings = (data as any)?.items ?? (Array.isArray(data) ? data : []);
  const sellerName = profile?.name ?? listings[0]?.seller?.name ?? `Vendeur #${uid}`;

  // Derived values
  const avgRating = ratingsData?.avgRating ?? profile?.trustBreakdown?.avgRating ?? null;
  const ratingCount = ratingsData?.ratingCount ?? 0;
  const responseLabel = profile?.trustBreakdown?.responseLabel;

  const memberSince = profile?.createdAt
    ? new Date(profile.createdAt).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })
    : null;

  // Sold count — compute from trustBreakdown points (inverse mapping)
  // Actually we don't have soldCount directly in breakdown, use soldListings points heuristic
  // We'll just show liveListings since soldCount is not directly exposed
  const liveListings = profile?.liveListings ?? 0;

  // Reviews to display
  const allReviews = ratingsData?.ratings ?? [];
  const displayedReviews = showAllReviews ? allReviews : allReviews.slice(0, 3);

  return (
    <div className="container mx-auto px-4 py-6 max-w-5xl">
      <SeoHead
        title={`Profil de ${sellerName}`}
        description={`Consultez les annonces de ${sellerName} sur AutoMoto.`}
        canonicalPath={`/profile/${uid}`}
      />

      <button
        onClick={() => window.history.back()}
        className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground mb-6 transition-colors"
      >
        <ChevronLeft className="w-4 h-4" />Retour
      </button>

      {/* Profile header */}
      <div className="bg-card border rounded-2xl p-6 mb-6">
        <div className="flex items-start gap-5">
          <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
            <User className="w-8 h-8 text-primary" />
          </div>
          <div className="flex-1 min-w-0">
            <h1 className="text-xl font-bold">{sellerName}</h1>
            <p className="text-sm text-muted-foreground">Vendeur particulier</p>

            {/* Trust badge */}
            {profile?.trustScore != null && (
              <TrustBadge label={profile.trustLabel} score={profile.trustScore} />
            )}

            {/* Star rating summary */}
            {avgRating != null && ratingCount > 0 && (
              <div className="mt-1.5 flex items-center gap-1.5 text-sm">
                <StarRow rating={avgRating} />
                <span className="text-amber-500 font-semibold">{Number(avgRating).toFixed(1)}</span>
                <span className="text-xs text-muted-foreground">/ 5 ({ratingCount} avis)</span>
              </div>
            )}
          </div>
        </div>

        {/* Stats row */}
        {profile && (
          <div className="mt-5 pt-5 border-t grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="flex items-center gap-2 text-sm">
              <Car className="w-4 h-4 text-muted-foreground shrink-0" />
              <span>
                <span className="font-semibold">{liveListings}</span>
                <span className="text-muted-foreground"> annonce{liveListings !== 1 ? 's' : ''} active{liveListings !== 1 ? 's' : ''}</span>
              </span>
            </div>

            {memberSince && (
              <div className="flex items-center gap-2 text-sm">
                <Calendar className="w-4 h-4 text-muted-foreground shrink-0" />
                <span className="text-muted-foreground">Depuis {memberSince}</span>
              </div>
            )}

            {profile.trustBreakdown?.identityVerified > 0 && (
              <div className="flex items-center gap-2 text-sm">
                <CheckCircle2 className="w-4 h-4 text-green-500 shrink-0" />
                <span className="text-muted-foreground">Identité vérifiée</span>
              </div>
            )}

            {responseLabel && (
              <div className="flex items-center gap-2 text-sm">
                <Zap className="w-4 h-4 text-amber-500 shrink-0" />
                <span>
                  <span className="text-muted-foreground">Réponse: </span>
                  <span className={`font-semibold ${
                    responseLabel === 'Rapide' ? 'text-green-600'
                    : responseLabel === 'Normal' ? 'text-amber-500'
                    : 'text-muted-foreground'
                  }`}>{responseLabel}</span>
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Seller reviews section */}
      {allReviews.length > 0 && (
        <div className="bg-card border rounded-2xl p-6 mb-6">
          <h2 className="text-base font-semibold mb-4 flex items-center gap-2">
            <span className="text-amber-400">★</span>
            Avis clients
            {ratingCount > 0 && <span className="text-sm font-normal text-muted-foreground">({ratingCount})</span>}
          </h2>

          <div className="space-y-4">
            {displayedReviews.map((r) => (
              <div key={r.id} className="border-b last:border-0 pb-4 last:pb-0">
                <div className="flex items-center gap-2 mb-1">
                  <StarRow rating={r.rating} />
                  <span className="text-xs text-muted-foreground">
                    {new Date(r.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}
                  </span>
                </div>
                {r.comment && (
                  <p className="text-sm text-muted-foreground">{r.comment}</p>
                )}
              </div>
            ))}
          </div>

          {allReviews.length > 3 && !showAllReviews && (
            <button
              onClick={() => setShowAllReviews(true)}
              className="mt-4 text-sm text-primary hover:underline"
            >
              Voir tous les avis ({allReviews.length})
            </button>
          )}
        </div>
      )}

      {/* Listings */}
      <div>
        <h2 className="text-base font-semibold mb-4 flex items-center gap-2">
          <Car className="w-4 h-4 text-muted-foreground" />Annonces en vente
        </h2>

        {isLoading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
          </div>
        ) : isError ? (
          <div className="text-center py-12 text-destructive">
            Impossible de charger les annonces.
            <Button variant="outline" size="sm" className="mt-3" onClick={() => window.location.reload()}>Réessayer</Button>
          </div>
        ) : listings.length === 0 ? (
          <div className="text-center py-16 bg-muted/20 rounded-2xl border border-dashed">
            <Car className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
            <p className="text-muted-foreground">Ce vendeur n'a aucune annonce active pour le moment.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {listings.map((l: any) => (
              <ListingCard key={l.id} listing={l} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
