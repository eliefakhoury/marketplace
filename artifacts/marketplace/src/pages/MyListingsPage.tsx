import React from 'react';
import { useGetMyListings } from '@workspace/api-client-react';
import ListingCard from '@/components/ListingCard';

export default function MyListingsPage() {
  const { data: listings, isLoading } = useGetMyListings({});

  return (
    <div className="container mx-auto px-4 py-8">
      <h1 className="text-3xl font-bold mb-8">Mes annonces</h1>
      {isLoading ? (
        <div className="flex justify-center p-8"><div className="animate-spin w-8 h-8 border-2 border-primary border-t-transparent rounded-full" /></div>
      ) : listings && listings.items.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-6">
          {listings.items.map(listing => <ListingCard key={listing.id} listing={listing} />)}
        </div>
      ) : (
        <p className="text-muted-foreground italic">Vous n'avez aucune annonce.</p>
      )}
    </div>
  );
}
