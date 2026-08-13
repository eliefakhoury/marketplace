import React, { useEffect, useState } from 'react';
import { useParams } from 'wouter';
import SeoHead from '@/components/SeoHead';
import { useGetUserListings } from '@workspace/api-client-react';
import ListingCard from '@/components/ListingCard';
import { User, Car, Loader2, ChevronLeft, Calendar } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function UserProfilePage() {
  const { userId } = useParams<{ userId: string }>();
  const uid = Number(userId);
  const [profile, setProfile] = useState<{ id: number; name: string | null; createdAt: string; liveListings: number } | null>(null);

  useEffect(() => {
    if (!uid) return;
    fetch(`/api/users/${uid}`)
      .then(r => r.ok ? r.json() : null)
      .then(d => d && setProfile(d))
      .catch(() => {});
  }, [uid]);

  const { data, isLoading, isError } = useGetUserListings(uid, { status: 'live' as any, limit: 50 } as any);
  const listings = (data as any)?.items ?? (Array.isArray(data) ? data : []);
  const sellerName = profile?.name ?? listings[0]?.seller?.name ?? `Vendeur #${uid}`;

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
      <div className="bg-card border rounded-2xl p-6 mb-8 flex items-center gap-5">
        <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
          <User className="w-8 h-8 text-primary" />
        </div>
        <div>
          <h1 className="text-xl font-bold">{sellerName}</h1>
          <p className="text-sm text-muted-foreground">Vendeur particulier</p>
          {profile && (
            <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1">
              <Calendar className="w-3 h-3" />
              Membre depuis {new Date(profile.createdAt).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}
              {profile.liveListings > 0 && ` · ${profile.liveListings} annonce${profile.liveListings !== 1 ? 's' : ''} active${profile.liveListings !== 1 ? 's' : ''}`}
            </p>
          )}
        </div>
      </div>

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
