import React from 'react';
import { Link } from 'wouter';
import { Listing } from '@workspace/api-client-react';
import PriceDisplay from './PriceDisplay';
import { MapPin, Calendar, Gauge } from 'lucide-react';
import { Badge } from '@/components/ui/badge';

interface ListingCardProps {
  listing: Listing;
}

export default function ListingCard({ listing }: ListingCardProps) {
  const mainImage = listing.images && listing.images.length > 0 
    ? listing.images[0] 
    : 'https://placehold.co/600x400/eeeeee/aaaaaa?text=Pas+d%27image';

  return (
    <Link href={`/listings/${listing.id}`}>
      <div className="group bg-card rounded-xl border border-border overflow-hidden hover:shadow-lg transition-all duration-300 hover:border-accent/50 cursor-pointer flex flex-col h-full">
        <div className="relative aspect-[4/3] overflow-hidden bg-muted">
          <img 
            src={mainImage} 
            alt={listing.title} 
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
          />
          <div className="absolute top-2 left-2 flex flex-col gap-1">
            {listing.isFeatured && (
              <Badge className="bg-accent text-accent-foreground border-none font-semibold">À la Une</Badge>
            )}
            <Badge variant="secondary" className="backdrop-blur-sm bg-background/80 capitalize">
              {listing.condition === 'new' ? 'Neuf' : 'Occasion'}
            </Badge>
          </div>
        </div>
        
        <div className="p-4 flex flex-col flex-grow">
          <div className="flex justify-between items-start mb-2 gap-2">
            <h3 className="font-bold text-foreground text-lg leading-tight line-clamp-2">
              {listing.title}
            </h3>
          </div>
          
          <PriceDisplay price={listing.price} className="text-xl mb-4" />
          
          <div className="mt-auto grid grid-cols-2 gap-2 text-sm text-muted-foreground">
            <div className="flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-primary/70" />
              <span>{listing.year}</span>
            </div>
            {listing.mileage !== null && listing.mileage !== undefined && (
              <div className="flex items-center gap-1.5">
                <Gauge className="w-4 h-4 text-primary/70" />
                <span>{listing.mileage.toLocaleString('fr-FR')} km</span>
              </div>
            )}
            {listing.location && (
              <div className="flex items-center gap-1.5 col-span-2">
                <MapPin className="w-4 h-4 text-primary/70" />
                <span className="truncate">{listing.location}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </Link>
  );
}
