import React, { useState } from 'react';
import { useLocation } from 'wouter';
import { MapPin, Calendar, Gauge, Heart, MessageCircle, Loader2, Lock, Fuel, Zap } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import PriceDisplay from './PriceDisplay';
import { useAuth } from '@/hooks/useAuth';
import { useIsSaved, useSaveListing, useUnsaveListing } from '@/hooks/useSavedListings';
import { useToast } from '@/hooks/use-toast';
import { useStartConversation } from '@workspace/api-client-react';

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
    engineSize?: string | null;
    vehicleType?: string;
    images?: string[];
    isFeatured?: boolean;
    boostType?: string | null;
    status?: string;
    firstOwner?: boolean;
    hasWarranty?: boolean;
    createdAt?: string | null;
    doors?: number | null;
  };
  /** When true the save/heart button is hidden (e.g. inside the saved list itself) */
  hideSave?: boolean;
  /** Optional brand accent color from a dealer vitrine — overrides the app's default accent on CTA buttons */
  accentColor?: string | null;
  /** When set the card was rendered inside a dealer storefront; clicking navigates with ?from=dealer so the detail page can offer a back link */
  fromDealerId?: number;
  /** Human-readable slug for the dealer — used instead of numeric id in the URL when available */
  fromDealerSlug?: string | null;
}

export default function ListingCard({ listing, hideSave = false, accentColor, fromDealerId, fromDealerSlug }: ListingCardProps) {
  const [, setLocation] = useLocation();
  const { isAuthenticated, user } = useAuth();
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
    } catch (err: any) {
      if (err?.status === 403) {
        setLocation(`/listings/${listing.id}`);
        return;
      }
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
      onClick={() => setLocation(fromDealerId ? `/dealers/${fromDealerSlug ?? fromDealerId}/annonces/${listing.id}?vitrine` : `/listings/${listing.id}`)}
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
          {(listing.isFeatured || listing.boostType === 'sponsored_banner' || listing.boostType === 'both_boosts') && (
            <Badge
              className="border-none font-semibold"
              style={accentColor
                ? { backgroundColor: accentColor, color: '#fff' }
                : { backgroundColor: 'hsl(var(--accent))', color: 'hsl(var(--accent-foreground))' }
              }
            >
              ★ À la Une
            </Badge>
          )}
          {(listing.boostType === 'top_category' || listing.boostType === 'both_boosts') && (
            <Badge className="border-none font-semibold bg-blue-600 text-white">
              ↑ Top catégorie
            </Badge>
          )}
          {(() => {
            const isNew = listing.createdAt && (Date.now() - new Date(listing.createdAt as any).getTime()) < 48 * 60 * 60 * 1000;
            return isNew ? (
              <Badge className="border-none font-semibold bg-emerald-500 text-white">Nouveau</Badge>
            ) : (
              <Badge variant={listing.condition === 'damaged' ? 'destructive' : 'secondary'} className="backdrop-blur-sm bg-background/80 capitalize">
                {listing.condition === 'new' ? 'Neuf' : listing.condition === 'damaged' ? 'Endommagé' : 'Occasion'}
              </Badge>
            );
          })()}
          {listing.firstOwner && (
            <Badge className="border-none font-semibold bg-teal-600 text-white text-[10px] px-2 py-0.5">1re main</Badge>
          )}
          {listing.hasWarranty && (
            <Badge className="border-none font-semibold bg-blue-600 text-white text-[10px] px-2 py-0.5">Garantie</Badge>
          )}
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
        {/* Sold overlay */}
        {listing.status === 'sold' && (
          <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
            <span className="text-white font-black text-2xl tracking-widest rotate-[-12deg] border-4 border-white px-3 py-1 rounded opacity-90">VENDU</span>
          </div>
        )}
      </div>

      <div className="p-4 flex flex-col flex-grow">
        <h3 className="font-bold text-foreground text-lg leading-tight line-clamp-2 mb-2">
          {listing.title}
        </h3>

        {isAuthenticated
          ? <PriceDisplay price={listing.price} originalPrice={listing.originalPrice} className="text-xl mb-4" />
          : (
            <div className="flex items-center gap-2 mb-4 text-sm text-muted-foreground">
              <Lock className="w-4 h-4" />
              <span className="italic">Connectez-vous pour voir le prix</span>
            </div>
          )
        }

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
          {(listing as any).transmission && (
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="truncate text-xs">{(listing as any).transmission === 'automatic' ? 'Auto' : 'Manuelle'}</span>
            </div>
          )}
          {listing.doors != null && (
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="truncate text-xs">{listing.doors} portes</span>
            </div>
          )}
          {listing.engineSize && (
            <div className="flex items-center gap-1.5 min-w-0">
              <Zap className="w-4 h-4 text-primary/70 shrink-0" />
              <span className="truncate">{listing.engineSize}</span>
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
          isAuthenticated ? (
            <Button
              variant="outline"
              size="sm"
              className="mt-3 w-full gap-2 min-h-[44px]"
              style={accentColor ? { borderColor: accentColor, color: accentColor } : undefined}
              onClick={handleContact}
              disabled={contacting}
            >
              {contacting
                ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                : <MessageCircle className="w-3.5 h-3.5" />
              }
              {(listing as any).dealerId ? 'Nous écrire' : 'Contacter le vendeur'}
            </Button>
          ) : (
            <Button
              variant="default"
              size="sm"
              className="mt-3 w-full gap-2 min-h-[44px]"
              style={accentColor ? { backgroundColor: accentColor, color: '#fff', borderColor: accentColor } : undefined}
              onClick={e => { e.stopPropagation(); setLocation('/login'); }}
            >
              <Lock className="w-3.5 h-3.5" />
              Créer un compte pour contacter
            </Button>
          )
        )}
      </div>
    </div>
  );
}
