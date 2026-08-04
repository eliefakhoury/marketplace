import React from 'react';
import { useLocation } from 'wouter';
import { ChevronLeft } from 'lucide-react';

export default function DealerRegisterPage() {
  const [, setLocation] = useLocation();
  return (
    <>
      <div className="bg-white border-b border-gray-200 sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex items-center gap-3">
          <button onClick={() => setLocation('/dealers')} className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors">
            <ChevronLeft className="w-4 h-4" />Retour
          </button>
          <span className="text-muted-foreground/40">|</span>
          <span className="text-sm font-medium">Devenir vendeur professionnel</span>
        </div>
      </div>
      <div className="container mx-auto px-4 py-8 max-w-lg">
        <h1 className="text-3xl font-bold mb-8">Devenir vendeur professionnel</h1>
        <p className="text-muted-foreground mb-4">Fonctionnalité en cours de développement.</p>
      </div>
    </>
  );
}
