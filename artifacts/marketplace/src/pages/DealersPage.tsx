import React, { useState } from 'react';
import { useLocation } from 'wouter';
import { useGetDealers } from '@workspace/api-client-react';
import DealerCard from '@/components/DealerCard';
import SeoHead from '@/components/SeoHead';
import { ChevronLeft, ChevronRight, Search, MapPin, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

const CITIES = [
  'Abidjan', 'Bouaké', 'Daloa', 'Korhogo', 'Yamoussoukro',
  'San-Pédro', 'Man', 'Divo', 'Gagnoa', 'Abengourou',
];

export default function DealersPage() {
  const [, setLocation] = useLocation();
  const [search,  setSearch]  = useState('');
  const [city,    setCity]    = useState('');
  const [page,    setPage]    = useState(1);
  const limit = 12;

  const { data, isLoading, isError } = useGetDealers(
    { page, limit, ...(city ? { location: city } : {}) },
    { query: { keepPreviousData: true } as any },
  );

  const dealers = data?.items ?? [];
  const total   = data?.total ?? 0;
  const pages   = Math.max(1, Math.ceil(total / limit));

  // client-side name filter (backend only filters by city)
  const filtered = search.trim()
    ? dealers.filter(d => d.name.toLowerCase().includes(search.toLowerCase().trim()))
    : dealers;

  const handleCityChange = (c: string) => {
    setCity(c === city ? '' : c);
    setPage(1);
  };

  return (
    <div className="container mx-auto px-4 py-8">
      <SeoHead
        title="Concessionnaires automobiles en Côte d'Ivoire"
        description="Découvrez les concessionnaires automobiles vérifiés sur AutoMoto. Vendez votre véhicule en 48 h à un concessionnaire près de chez vous."
        canonicalPath="/dealers"
      />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 mb-6">
        <div className="flex-1 min-w-0">
          <h1 className="text-2xl font-bold">Concessionnaires</h1>
          {total > 0 && (
            <p className="text-sm text-muted-foreground mt-0.5">{total} concessionnaire{total > 1 ? 's' : ''} vérifiés</p>
          )}
        </div>
        {/* Search */}
        <div className="relative w-full sm:w-64">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
          <Input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Rechercher un concessionnaire…"
            className="pl-9 pr-8 text-sm"
          />
          {search && (
            <button onClick={() => setSearch('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors">
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* City filter pills */}
      <div className="flex flex-wrap gap-2 mb-6">
        {CITIES.map(c => (
          <button
            key={c}
            onClick={() => handleCityChange(c)}
            className={`flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
              city === c
                ? 'bg-accent text-accent-foreground border-accent'
                : 'border-border text-muted-foreground hover:border-foreground/40 hover:text-foreground'
            }`}
          >
            <MapPin className="w-3 h-3" />{c}
          </button>
        ))}
        {city && (
          <button
            onClick={() => { setCity(''); setPage(1); }}
            className="flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium border border-border text-muted-foreground hover:text-foreground transition-colors"
          >
            <X className="w-3 h-3" />Effacer
          </button>
        )}
      </div>

      {/* Grid */}
      {isLoading ? (
        <div className="flex justify-center p-16">
          <div className="animate-spin w-8 h-8 border-2 border-primary border-t-transparent rounded-full" />
        </div>
      ) : isError ? (
        <div className="text-center py-16 bg-destructive/5 rounded-xl border border-destructive/20">
          <p className="text-destructive font-medium">Impossible de charger les concessionnaires.</p>
          <p className="text-sm text-muted-foreground mt-1">Vérifiez votre connexion et réessayez.</p>
        </div>
      ) : filtered.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-6">
          {filtered.map(dealer => <DealerCard key={dealer.id} dealer={dealer} />)}
        </div>
      ) : (
        <div className="py-16 text-center">
          <p className="text-muted-foreground">
            {search || city
              ? `Aucun concessionnaire trouvé${city ? ` à ${city}` : ''}${search ? ` pour "${search}"` : ''}.`
              : 'Aucun concessionnaire trouvé.'}
          </p>
          {(search || city) && (
            <Button variant="outline" size="sm" className="mt-4"
              onClick={() => { setSearch(''); setCity(''); setPage(1); }}>
              Réinitialiser les filtres
            </Button>
          )}
        </div>
      )}

      {/* Pagination */}
      {pages > 1 && !search && (
        <div className="flex items-center justify-center gap-2 mt-10">
          <Button
            variant="outline" size="sm"
            disabled={page <= 1}
            onClick={() => setPage(p => Math.max(1, p - 1))}
          >
            <ChevronLeft className="w-4 h-4 mr-1" />Précédent
          </Button>
          <div className="flex items-center gap-1">
            {Array.from({ length: Math.min(pages, 7) }, (_, i) => {
              const p = pages <= 7 ? i + 1 : page <= 4 ? i + 1 : page >= pages - 3 ? pages - 6 + i : page - 3 + i;
              if (p < 1 || p > pages) return null;
              return (
                <button
                  key={p}
                  onClick={() => setPage(p)}
                  className={`w-8 h-8 rounded-lg text-sm font-medium transition-colors ${
                    p === page ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:text-foreground hover:bg-muted'
                  }`}
                >
                  {p}
                </button>
              );
            })}
          </div>
          <Button
            variant="outline" size="sm"
            disabled={page >= pages}
            onClick={() => setPage(p => Math.min(pages, p + 1))}
          >
            Suivant<ChevronRight className="w-4 h-4 ml-1" />
          </Button>
        </div>
      )}
    </div>
  );
}
