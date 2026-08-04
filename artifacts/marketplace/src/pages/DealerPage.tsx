import React from 'react';
import { useParams, useLocation } from 'wouter';
import { useGetDealer, useGetDealerListings } from '@workspace/api-client-react';
import ListingCard from '@/components/ListingCard';
import { ChevronLeft } from 'lucide-react';

export default function DealerPage() {
  const { id } = useParams<{ id: string }>();
  const [, setLocation] = useLocation();
  const { data: dealer, isLoading: dealerLoading } = useGetDealer(Number(id));
  const { data: listings, isLoading: listingsLoading } = useGetDealerListings(Number(id), {});

  if (dealerLoading) return <div className="p-8 text-center">Chargement...</div>;
  if (!dealer) return <div className="p-8 text-center text-destructive">Concessionnaire introuvable</div>;

  return (<>
    <div className="bg-white border-b border-gray-200 sticky top-0 z-10">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex items-center gap-3">
        <button onClick={() => setLocation('/dealers')} className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors">
          <ChevronLeft className="w-4 h-4" />Retour
        </button>
        <span className="text-muted-foreground/40">|</span>
        <span className="text-sm font-medium">Concessionnaire</span>
      </div>
    </div>
    <div className="container mx-auto px-4 py-8">
      <div className="bg-card p-6 rounded-2xl border mb-8 flex items-center gap-6">
        <div className="w-24 h-24 rounded-lg overflow-hidden bg-muted">
          <img src={dealer.logoUrl || `https://ui-avatars.com/api/?name=${encodeURIComponent(dealer.name)}`} className="w-full h-full object-cover" />
        </div>
        <div>
          <h1 className="text-3xl font-bold">{dealer.name}</h1>
          <p className="text-muted-foreground">{dealer.city || 'Ville non précisée'}</p>
        </div>
      </div>

      <h2 className="text-2xl font-bold mb-6">Annonces de ce professionnel</h2>
      {listingsLoading ? (
        <div className="flex justify-center p-8"><div className="animate-spin w-8 h-8 border-2 border-primary border-t-transparent rounded-full" /></div>
      ) : listings && listings.items.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-6">
          {listings.items.map(listing => <ListingCard key={listing.id} listing={listing} />)}
        </div>
      ) : (
        <p className="text-muted-foreground italic">Aucune annonce pour ce concessionnaire.</p>
      )}
    </div>
  </>);
}
