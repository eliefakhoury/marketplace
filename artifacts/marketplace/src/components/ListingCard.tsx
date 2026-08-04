import React, { useState, useEffect } from 'react';
import { useLocation } from 'wouter';
import { MapPin, Calendar, Gauge, Heart, MessageCircle, Loader2, Lock, Fuel, Gavel, Clock } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import PriceDisplay from './PriceDisplay';
import { useAuth } from '@/hooks/useAuth';
import { useIsSaved, useSaveListing, useUnsaveListing } from '@/hooks/useSavedListings';
import { useToast } from '@/hooks/use-toast';
import { useStartConversation } from '@workspace/api-client-react';

function useAuctionCountdown(endsAt?: string | null) {
  const getLabel = () => {
    if (!endsAt) return null;
    const diff = new Date(endsAt).getTime() - Date.now();
    if (diff <= 0) return 'Terminée';
    const d = Math.floor(diff / 86400000);
    const h = Math.floor((diff % 86400000) / 3600000);
    const m = Math.floor((diff % 3600000) / 60000);
    if (d > 0) return `${d}j ${h}h`;
    if (h > 0) return `${h}h ${m}min`;
    return `${m} min`;
  };
  const [label, setLabel] = useState(getLabel);
  useEffect(() => {
    const t = setInterval(() => setLabel(getLabel()), 30000);
    return () => clearInterval(t);
  }, [endsAt]);
  return label;
}

// Accept a flexible shape so it works with both full Listing objects and
// the slimmer shapes returned by featured/recent/saved endpoints.
interface ListingCardProps {
  listing: {
    id: number;
    userId?: number;
    title: string;
    make: string;
    model: string;
    year: number;
    price: number;
    originalPrice?: number | null;
    mileage?: number | null;
    location?: string;
    condition: string;
    fuelType?: string | null;
    vehicleType?: string;
    images?: string[];
    isFeatured?: boolean;
    status?: string;
    listingType?: string;
    auctionEndsAt?: string | null;
    currentBid?: number | null;
    bidCount?: number;
    startingBid?: number | null;
  };
  /** When true the save/heart button is hidden (e.g. inside the saved list itself) */
  hideSave?: boolean;
}

export default function ListingCard({ listing, hideSave = false }: ListingCardProps) {
  const [, setLocation] = useLocation();
  const { isAuthenticated, user } = useAuth();
  const auctionLabel = useAuctionCountdown(listing.listingType === 'auction' ? listing.auctionEndsAt : null);
  const isAuction = listing.listingType === 'auction';
  const auctionEnded = isAuction && auctionLabel === 'Terminée';
  const { toast } = useToast();
  const isSaved = useIsSaved(listing.id);
  const { mutate: save,   isPending: saving }   = useSaveListing();
  const { mutate: unsave, isPending: unsaving } = useUnsaveListing();
  const startConversation = useStartConversation();
  const [contacting, setContacting] = useState(false);

  const isOwner = listing.userId != null && user?.id === listing.userId;

  const handleContact = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!isAuthenticated) { setLocation('/login'); return; }
    setContacting(true);
    try {
      const conv = await startConversation.mutateAsync({ data: { listingId: listing.id } });
      setLocation(`/messages/${conv.id}`);
    } catch {
      toast({ title: 'Erreur', description: 'Impossible de démarrer la conversation.', variant: 'destructive' });
    } finally {
      setContacting(false);
    }
  };

  const mainImage =
    listing.images && listing.images.length > 0
      ? listing.images[0]
      : 'https://placehold.co/600x400/eeeeee/aaaaaa?text=Pas+d%27image';

  const handleSaveToggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!isAuthenticated) {
      setLocation('/login');
      return;
    }
    if (isSaved) {
      unsave(listing.id, {
        onSuccess: () => toast({ title: 'Retiré des favoris' }),
      });
    } else {
      save(listing.id, {
        onSuccess: () => toast({ title: 'Ajouté aux favoris ♥' }),
      });
    }
  };

  return (
    <div
      onClick={() => setLocation(`/listings/${listing.id}`)}
      className="group bg-card rounded-xl border border-border overflow-hidden hover:shadow-lg transition-all duration-300 hover:border-accent/50 cursor-pointer flex flex-col h-full"
    >
      <div className="relative aspect-[4/3] overflow-hidden bg-muted">
        <img
          src={mainImage}
          alt={listing.title}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
        />

        {/* Badges — top left */}
        <div className="absolute top-2 left-2 flex flex-col gap-1">
          {listing.isFeatured && (
            <Badge className="bg-accent text-accent-foreground border-none font-semibold">
              À la Une
            </Badge>
          )}
          {isAuction && (
            <Badge className={`border-none font-semibold flex items-center gap-1 ${auctionEnded ? 'bg-muted text-muted-foreground' : 'bg-violet-600 text-white'}`}>
              <Gavel className="w-3 h-3" />
              {auctionEnded ? 'Terminée' : 'Enchère'}
            </Badge>
          )}
          <Badge
            variant="secondary"
            className="backdrop-blur-sm bg-background/80 capitalize"
          >
            {listing.condition === 'new' ? 'Neuf' : 'Occasion'}
          </Badge>
        </div>

        {/* Save button — top right */}
        {!hideSave && (
          <button
            onClick={handleSaveToggle}
            disabled={saving || unsaving}
            aria-label={isSaved ? 'Retirer des favoris' : 'Sauvegarder'}
            className="absolute top-2 right-2 w-11 h-11 rounded-full bg-background/80 backdrop-blur-sm flex items-center justify-center hover:bg-background transition-colors shadow-sm disabled:opacity-50"
          >
            <Heart
              className={`w-4 h-4 transition-colors ${
                isSaved ? 'fill-red-500 text-red-500' : 'text-muted-foreground'
              }`}
            />
          </button>
        )}
      </div>

      <div className="p-4 flex flex-col flex-grow">
        <h3 className="font-bold text-foreground text-lg leading-tight line-clamp-2 mb-2">
          {listing.title}
        </h3>

        {isAuction ? (
          <div className="mb-4">
            {isAuthenticated ? (
              <>
                <div className="flex items-baseline gap-2 flex-wrap">
                  <span className="text-xs text-muted-foreground">
                    {listing.currentBid ? 'Offre en cours' : 'Mise de départ'}
                  </span>
                </div>
                <p className="text-xl font-bold text-violet-700">
                  {(listing.currentBid ?? listing.startingBid ?? listing.price).toLocaleString('fr-FR')} FCFA
                </p>
                {(listing.bidCount ?? 0) > 0 && (
                  <p className="text-xs text-muted-foreground">{listing.bidCount} enchère{(listing.bidCount ?? 0) > 1 ? 's' : ''}</p>
                )}
              </>
            ) : (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Lock className="w-4 h-4" /><span className="italic">Connectez-vous pour enchérir</span>
              </div>
            )}
            {!auctionEnded && auctionLabel && (
              <div className="flex items-center gap-1 mt-1.5 text-xs font-medium text-violet-700 bg-violet-50 border border-violet-200 rounded-full px-2.5 py-1 w-fit">
                <Clock className="w-3 h-3 flex-shrink-0" />{auctionLabel}
              </div>
            )}
          </div>
        ) : isAuthenticated ? (
          <PriceDisplay price={listing.price} originalPrice={listing.originalPrice} className="text-xl mb-4" />
        ) : (
          <div className="flex items-center gap-2 mb-4 text-sm text-muted-foreground">
            <Lock className="w-4 h-4" />
            <span className="italic">Connectez-vous pour voir le prix</span>
          </div>
        )}

        <div className="mt-auto grid grid-cols-2 gap-2 text-sm text-muted-foreground">
          <div className="flex items-center gap-1.5 min-w-0">
            <Calendar className="w-4 h-4 text-primary/70 shrink-0" />
            <span className="truncate">{listing.year}</span>
          </div>
          {listing.mileage != null && (
            <div className="flex items-center gap-1.5 min-w-0">
              <Gauge className="w-4 h-4 text-primary/70 shrink-0" />
              <span className="truncate">{listing.mileage.toLocaleString('fr-FR')} km</span>
            </div>
          )}
          {listing.fuelType && listing.vehicleType !== 'ev' && (
            <div className="flex items-center gap-1.5 min-w-0">
              <Fuel className="w-4 h-4 text-primary/70 shrink-0" />
              <span className="capitalize truncate">{listing.fuelType === 'gpl' ? 'GPL' : listing.fuelType.charAt(0).toUpperCase() + listing.fuelType.slice(1)}</span>
            </div>
          )}
          {listing.location && (
            <div className="flex items-center gap-1.5 min-w-0 col-span-2">
              <MapPin className="w-4 h-4 text-primary/70 shrink-0" />
              <span className="truncate">{listing.location}</span>
            </div>
          )}
        </div>

        {!isOwner && (
          isAuction ? (
            isAuthenticated ? (
              <Button
                variant="outline"
                size="sm"
                className={`mt-3 w-full gap-2 min-h-[44px] ${auctionEnded ? '' : 'border-violet-300 text-violet-700 hover:bg-violet-50'}`}
                onClick={e => { e.stopPropagation(); setLocation(`/listings/${listing.id}`); }}
                disabled={auctionEnded}
              >
                <Gavel className="w-3.5 h-3.5" />
                {auctionEnded ? 'Enchère terminée' : 'Voir & enchérir'}
              </Button>
            ) : (
              <Button variant="default" size="sm" className="mt-3 w-full gap-2 min-h-[44px]"
                onClick={e => { e.stopPropagation(); setLocation('/login'); }}>
                <Lock className="w-3.5 h-3.5" />Créer un compte pour enchérir
              </Button>
            )
          ) : isAuthenticated ? (
            <Button variant="outline" size="sm" className="mt-3 w-full gap-2 min-h-[44px]"
              onClick={handleContact} disabled={contacting}>
              {contacting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <MessageCircle className="w-3.5 h-3.5" />}
              Contacter le vendeur
            </Button>
          ) : (
            <Button variant="default" size="sm" className="mt-3 w-full gap-2 min-h-[44px]"
              onClick={e => { e.stopPropagation(); setLocation('/login'); }}>
              <Lock className="w-3.5 h-3.5" />Créer un compte pour contacter
            </Button>
          )
        )}
      </div>
    </div>
  );
}
