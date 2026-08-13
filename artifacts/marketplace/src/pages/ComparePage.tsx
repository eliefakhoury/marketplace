import { useQuery } from '@tanstack/react-query';
import { useLocation } from 'wouter';
import { Scale, X, ExternalLink, MapPin } from 'lucide-react';
import { useComparison } from '@/hooks/useComparison';
import { Button } from '@/components/ui/button';
import PriceDisplay from '@/components/PriceDisplay';

async function fetchBatch(ids: number[]): Promise<any[]> {
  if (ids.length === 0) return [];
  const res = await fetch(`/api/listings/batch?ids=${ids.join(',')}`);
  if (!res.ok) return [];
  return res.json();
}

function conditionLabel(c: string) {
  if (c === 'new') return 'Neuf';
  if (c === 'damaged') return 'Endommagé';
  return 'Occasion';
}

function fuelLabel(f: string) {
  if (f === 'gpl') return 'GPL';
  return f.charAt(0).toUpperCase() + f.slice(1);
}

type RowDef = {
  label: string;
  key: string;
  format?: (val: any, listing: any) => string | null;
  /** lower is better (for numeric highlight) */
  lowerIsBetter?: boolean;
  /** higher is better */
  higherIsBetter?: boolean;
};

const ROWS: RowDef[] = [
  { label: 'Prix', key: 'price', lowerIsBetter: true },
  { label: 'Marque', key: 'make' },
  { label: 'Modèle', key: 'model' },
  { label: 'Année', key: 'year', higherIsBetter: true },
  { label: 'Kilométrage', key: 'mileage', format: (v) => v != null ? `${Number(v).toLocaleString('fr-FR')} km` : null, lowerIsBetter: true },
  { label: 'Carburant', key: 'fuelType', format: (v) => v ? fuelLabel(v) : null },
  { label: 'État', key: 'condition', format: (v) => v ? conditionLabel(v) : null },
  { label: 'Localisation', key: 'location' },
  { label: 'Vues', key: 'views', higherIsBetter: true },
];

export default function ComparePage() {
  const { ids, removeFromComparison } = useComparison();
  const [, setLocation] = useLocation();

  const { data: listings = [], isLoading } = useQuery({
    queryKey: ['compare-page', ids],
    queryFn: () => fetchBatch(ids),
    enabled: ids.length > 0,
    staleTime: 30000,
  });

  if (ids.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-32 gap-6 px-4 text-center">
        <Scale className="w-16 h-16 text-muted-foreground/40" />
        <div>
          <h2 className="text-2xl font-bold mb-2">Aucune annonce à comparer</h2>
          <p className="text-muted-foreground mb-6">
            Ajoutez jusqu'à 3 annonces à votre sélection pour les comparer côte à côte.
          </p>
          <Button onClick={() => setLocation('/listings')}>
            Parcourir les annonces
          </Button>
        </div>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-32">
        <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-primary" />
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 py-8">
      <div className="flex items-center gap-3 mb-8">
        <Scale className="w-6 h-6 text-primary" />
        <h1 className="text-2xl font-bold">Comparaison</h1>
        <span className="text-muted-foreground text-sm">({listings.length} annonce{listings.length > 1 ? 's' : ''})</span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse">
          <thead>
            <tr>
              {/* Empty header for label column */}
              <th className="text-left py-3 pr-4 font-medium text-muted-foreground text-sm w-32 align-top">
                &nbsp;
              </th>
              {listings.map((listing: any) => (
                <th key={listing.id} className="pb-3 px-3 align-top min-w-[200px]">
                  <div className="flex flex-col gap-2">
                    {/* Photo */}
                    <div className="aspect-[4/3] rounded-lg overflow-hidden bg-muted">
                      <img
                        src={
                          listing.images?.[0] ||
                          'https://placehold.co/600x400/eeeeee/aaaaaa?text=Pas+d%27image'
                        }
                        alt={listing.title}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    {/* Title */}
                    <p className="font-semibold text-sm text-foreground text-left line-clamp-2">
                      {listing.title}
                    </p>
                    {/* Actions */}
                    <div className="flex flex-col gap-1.5">
                      <Button
                        size="sm"
                        variant="default"
                        className="w-full gap-1.5 text-xs"
                        onClick={() => setLocation(`/listings/${listing.id}`)}
                      >
                        <ExternalLink className="w-3 h-3" />
                        Voir l'annonce
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="w-full gap-1.5 text-xs text-destructive hover:text-destructive hover:bg-destructive/10"
                        onClick={() => removeFromComparison(listing.id)}
                      >
                        <X className="w-3 h-3" />
                        Supprimer
                      </Button>
                    </div>
                  </div>
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {ROWS.map((row) => {
              // Compute numeric values for highlighting
              const values = listings.map((l: any) => {
                const raw = l[row.key];
                return raw != null ? Number(raw) : null;
              });
              const numericValues = values.filter((v): v is number => v !== null && !isNaN(v));

              let bestValue: number | null = null;
              if (numericValues.length > 1) {
                if (row.lowerIsBetter) bestValue = Math.min(...numericValues);
                else if (row.higherIsBetter) bestValue = Math.max(...numericValues);
              }

              return (
                <tr key={row.key} className="border-t border-border">
                  <td className="py-4 pr-4 text-sm font-medium text-muted-foreground whitespace-nowrap align-top">
                    {row.label}
                  </td>
                  {listings.map((listing: any) => {
                    const rawVal = listing[row.key];
                    const numVal = rawVal != null ? Number(rawVal) : null;
                    const isBest =
                      bestValue !== null && numVal !== null && numVal === bestValue;
                    const displayVal = row.format
                      ? row.format(rawVal, listing)
                      : rawVal != null
                      ? String(rawVal)
                      : null;

                    return (
                      <td
                        key={listing.id}
                        className={`py-4 px-3 text-sm align-top ${isBest ? 'text-emerald-700 font-semibold bg-emerald-50 rounded-md' : 'text-foreground'}`}
                      >
                        {row.key === 'price' ? (
                          <PriceDisplay
                            price={listing.price}
                            originalPrice={listing.originalPrice}
                            className={`text-base ${isBest ? 'text-emerald-700' : ''}`}
                          />
                        ) : displayVal != null ? (
                          <span>{displayVal}</span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
