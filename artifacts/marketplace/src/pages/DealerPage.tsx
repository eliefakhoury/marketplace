import React from 'react';
import { useParams } from 'wouter';
import { useGetDealer, useGetDealerListings } from '@workspace/api-client-react';
import ListingCard from '@/components/ListingCard';
import { AlertTriangle } from 'lucide-react';

export default function DealerPage() {
  const { id } = useParams<{ id: string }>();
  const { data: dealer, isLoading: dealerLoading, isError: dealerError } = useGetDealer(Number(id));
  const { data: listings, isLoading: listingsLoading, isError: listingsError } = useGetDealerListings(Number(id), {});

  if (dealerLoading) {
    return (
      <div className="container mx-auto px-4 py-8 space-y-6">
        <div className="h-36 rounded-2xl bg-muted animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-6">
          {[1,2,3,4].map(i => <div key={i} className="h-72 rounded-xl bg-muted animate-pulse" />)}
        </div>
      </div>
    );
  }

  if (dealerError) {
    return (
      <div className="container mx-auto px-4 py-16 text-center">
        <div className="w-14 h-14 rounded-2xl bg-destructive/10 flex items-center justify-center mx-auto mb-4">
          <AlertTriangle className="w-7 h-7 text-destructive" />
        </div>
        <p className="font-semibold text-gray-900">Impossible de charger ce concessionnaire.</p>
        <p className="text-sm text-muted-foreground mt-1">Vérifiez votre connexion et réessayez.</p>
      </div>
    );
  }

  if (!dealer) {
    return <div className="container mx-auto px-4 py-8 text-center text-muted-foreground">Concessionnaire introuvable.</div>;
  }

  return (
    <div className="container mx-auto px-4 py-8">
      <div className="bg-card p-6 rounded-2xl border mb-8 flex items-center gap-6">
        <div className="w-24 h-24 rounded-lg overflow-hidden bg-muted flex-shrink-0">
          <img
            src={dealer.logoUrl || `https://ui-avatars.com/api/?name=${encodeURIComponent(dealer.name)}`}
            className="w-full h-full object-cover"
            alt={dealer.name}
          />
        </div>
        <div>
          <h1 className="text-3xl font-bold">{dealer.name}</h1>
          <p className="text-muted-foreground">{dealer.city || 'Ville non précisée'}</p>
          {dealer.description && <p className="text-sm text-gray-600 mt-2 max-w-xl">{dealer.description}</p>}
        </div>
      </div>

      <h2 className="text-2xl font-bold mb-6">Annonces de ce professionnel</h2>
      {listingsLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-6">
          {[1,2,3,4].map(i => <div key={i} className="h-72 rounded-xl bg-muted animate-pulse" />)}
        </div>
      ) : listingsError ? (
        <div className="text-center py-10 text-muted-foreground">
          <p className="text-sm">Impossible de charger les annonces de ce concessionnaire.</p>
        </div>
      ) : listings && listings.items.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-6">
          {listings.items.map(listing => <ListingCard key={listing.id} listing={listing} />)}
        </div>
      ) : (
        <p className="text-muted-foreground italic">Aucune annonce pour ce concessionnaire.</p>
      )}
    </div>
  );
}
