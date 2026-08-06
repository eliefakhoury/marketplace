import React from 'react';
import { useLocation } from 'wouter';
import { useGetDealers } from '@workspace/api-client-react';
import DealerCard from '@/components/DealerCard';
import SeoHead from '@/components/SeoHead';
import { ChevronLeft } from 'lucide-react';

export default function DealersPage() {
  const { data: dealers, isLoading, isError } = useGetDealers({});

  return (
    <div className="container mx-auto px-4 py-8">
      <SeoHead
        title="Concessionnaires automobiles en Côte d'Ivoire"
        description="Découvrez les concessionnaires automobiles vérifiés sur AutoMoto. Vendez votre véhicule en 48 h à un concessionnaire près de chez vous."
        canonicalPath="/dealers"
      />
      <h1 className="text-3xl font-bold mb-8">Concessionnaires</h1>
      {isLoading ? (
        <div className="flex justify-center p-8"><div className="animate-spin w-8 h-8 border-2 border-primary border-t-transparent rounded-full" /></div>
      ) : isError ? (
        <div className="text-center py-16 bg-destructive/5 rounded-xl border border-destructive/20">
          <p className="text-destructive font-medium">Impossible de charger les concessionnaires.</p>
          <p className="text-sm text-muted-foreground mt-1">Vérifiez votre connexion et réessayez.</p>
        </div>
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
