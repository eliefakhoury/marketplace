import { useLocation } from 'wouter';
import { Scale, X } from 'lucide-react';
import { useComparison } from '@/hooks/useComparison';
import { Button } from '@/components/ui/button';
import { useQuery } from '@tanstack/react-query';

async function fetchBatch(ids: number[]): Promise<any[]> {
  if (ids.length === 0) return [];
  const res = await fetch(`/api/listings/batch?ids=${ids.join(',')}`);
  if (!res.ok) return [];
  return res.json();
}

export default function CompareBar() {
  const { ids, clearComparison } = useComparison();
  const [, setLocation] = useLocation();

  const { data: listings = [] } = useQuery({
    queryKey: ['compare-bar', ids],
    queryFn: () => fetchBatch(ids),
    enabled: ids.length > 0,
    staleTime: 30000,
  });

  if (ids.length === 0) return null;

  return (
    <div className="fixed bottom-0 left-0 right-0 z-50 bg-white border-t shadow-lg p-3 flex items-center gap-3">
      <div className="flex items-center gap-2 flex-1 min-w-0 overflow-x-auto">
        {ids.map((id) => {
          const listing = listings.find((l: any) => l.id === id);
          return (
            <div
              key={id}
              className="flex items-center gap-1.5 shrink-0 bg-muted rounded-lg px-2 py-1 text-sm max-w-[160px]"
            >
              {listing?.images?.[0] && (
                <img
                  src={listing.images[0]}
                  alt=""
                  className="w-8 h-8 rounded object-cover shrink-0"
                />
              )}
              <span className="truncate text-xs font-medium text-foreground">
                {listing ? listing.title : `#${id}`}
              </span>
            </div>
          );
        })}
      </div>

      <Button
        size="sm"
        className="shrink-0 gap-1.5"
        onClick={() => setLocation('/compare')}
      >
        <Scale className="w-4 h-4" />
        Comparer ({ids.length})
      </Button>

      <button
        onClick={clearComparison}
        aria-label="Effacer la comparaison"
        className="shrink-0 w-8 h-8 flex items-center justify-center rounded-full hover:bg-muted transition-colors"
      >
        <X className="w-4 h-4 text-muted-foreground" />
      </button>
    </div>
  );
}
