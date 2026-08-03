import React from 'react';
import { useGetDealers } from '@workspace/api-client-react';
import DealerCard from '@/components/DealerCard';

export default function DealersPage() {
  const { data: dealers, isLoading } = useGetDealers({});

  return (
    <div className="container mx-auto px-4 py-8">
      <h1 className="text-3xl font-bold mb-8">Concessionnaires</h1>
      {isLoading ? (
        <div className="flex justify-center p-8"><div className="animate-spin w-8 h-8 border-2 border-primary border-t-transparent rounded-full" /></div>
      ) : dealers && dealers.items.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-6">
          {dealers.items.map(dealer => <DealerCard key={dealer.id} dealer={dealer} />)}
        </div>
      ) : (
        <p className="text-muted-foreground italic">Aucun concessionnaire trouvé.</p>
      )}
    </div>
  );
}
