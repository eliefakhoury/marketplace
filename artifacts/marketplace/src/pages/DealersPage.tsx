import React from 'react';
import { useLocation } from 'wouter';
import { useGetDealers } from '@workspace/api-client-react';
import DealerCard from '@/components/DealerCard';
import SeoHead from '@/components/SeoHead';
import { ChevronLeft } from 'lucide-react';

export default function DealersPage() {
  const [, setLocation] = useLocation();
  const { data: dealers, isLoading } = useGetDealers({});

  return (<>
    <div className="bg-white border-b border-gray-200 sticky top-0 z-10">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex items-center gap-3">
        <button onClick={() => setLocation('/')} className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors">
          <ChevronLeft className="w-4 h-4" />Retour
        </button>
        <span className="text-muted-foreground/40">|</span>
        <span className="text-sm font-medium">Concessionnaires</span>
      </div>
    </div>
    <div className="container mx-auto px-4 py-8">
      <SeoHead
        title="Concessionnaires automobiles en Côte d'Ivoire"
        description="Découvrez les concessionnaires automobiles vérifiés sur AutoMoto. Vendez votre véhicule en 48 h à un concessionnaire près de chez vous."
        canonicalPath="/dealers"
      />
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
  </>);
}
