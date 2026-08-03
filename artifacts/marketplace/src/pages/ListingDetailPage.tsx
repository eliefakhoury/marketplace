import React, { useEffect } from 'react';
import { useParams } from 'wouter';
import { useGetListing, useIncrementListingView } from '@workspace/api-client-react';
import PriceDisplay from '@/components/PriceDisplay';
import { MapPin, Calendar, Gauge, Car, Phone, ShieldCheck, Settings } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

export default function ListingDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { data: listing, isLoading } = useGetListing(Number(id));
  const incrementView = useIncrementListingView();

  useEffect(() => {
    if (id) {
      incrementView.mutate({ id: Number(id) });
    }
  }, [id]);

  if (isLoading) return <div className="p-8 text-center"><div className="animate-spin w-8 h-8 mx-auto border-2 border-primary rounded-full border-t-transparent"></div></div>;
  if (!listing) return <div className="p-8 text-center text-destructive">Annonce introuvable</div>;

  const images = listing.images?.length ? listing.images : ['https://placehold.co/800x600/eeeeee/aaaaaa?text=Pas+d%27image'];

  return (
    <div className="container mx-auto px-4 py-8">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        
        {/* Left Column - Images & Details */}
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-card rounded-2xl overflow-hidden border">
            <div className="aspect-[4/3] bg-muted relative">
              <img src={images[0]} alt={listing.title} className="w-full h-full object-cover" />
            </div>
            {images.length > 1 && (
              <div className="flex gap-2 p-2 overflow-x-auto">
                {images.slice(1).map((img, idx) => (
                  <img key={idx} src={img} className="w-24 h-24 object-cover rounded-lg cursor-pointer hover:opacity-80" />
                ))}
              </div>
            )}
          </div>

          <div className="bg-card rounded-2xl p-6 border shadow-sm">
            <h2 className="text-2xl font-bold mb-4">Description</h2>
            <p className="text-muted-foreground whitespace-pre-wrap leading-relaxed">
              {listing.description || "Aucune description fournie."}
            </p>
          </div>
        </div>

        {/* Right Column - Price & Actions */}
        <div className="space-y-6">
          <div className="bg-card rounded-2xl p-6 border shadow-sm sticky top-24">
            <div className="mb-4">
              <Badge className="mb-2 capitalize" variant={listing.condition === 'new' ? 'default' : 'secondary'}>
                {listing.condition === 'new' ? 'Neuf' : 'Occasion'}
              </Badge>
              <h1 className="text-2xl font-bold leading-tight mb-2">{listing.title}</h1>
              <PriceDisplay price={listing.price} className="text-3xl" />
            </div>

            <div className="grid grid-cols-2 gap-4 py-6 border-y my-6">
              <div className="flex items-center gap-2 text-sm">
                <Calendar className="w-4 h-4 text-primary" />
                <div>
                  <div className="text-muted-foreground text-xs">Année</div>
                  <div className="font-medium">{listing.year}</div>
                </div>
              </div>
              <div className="flex items-center gap-2 text-sm">
                <Gauge className="w-4 h-4 text-primary" />
                <div>
                  <div className="text-muted-foreground text-xs">Kilométrage</div>
                  <div className="font-medium">{listing.mileage?.toLocaleString('fr-FR')} km</div>
                </div>
              </div>
              <div className="flex items-center gap-2 text-sm">
                <Settings className="w-4 h-4 text-primary" />
                <div>
                  <div className="text-muted-foreground text-xs">Transmission</div>
                  <div className="font-medium capitalize">Auto</div>
                </div>
              </div>
              <div className="flex items-center gap-2 text-sm">
                <MapPin className="w-4 h-4 text-primary" />
                <div>
                  <div className="text-muted-foreground text-xs">Lieu</div>
                  <div className="font-medium">{listing.location || 'Non précisé'}</div>
                </div>
              </div>
            </div>

            <Button className="w-full h-14 text-lg bg-[#25D366] hover:bg-[#128C7E] text-white" onClick={() => window.open(`https://wa.me/22500000000?text=Bonjour, je suis intéressé par votre annonce: ${listing.title}`, '_blank')}>
              <Phone className="w-5 h-5 mr-2" />
              Contacter sur WhatsApp
            </Button>
            
            <div className="mt-4 flex items-center justify-center gap-2 text-sm text-muted-foreground">
              <ShieldCheck className="w-4 h-4 text-primary" />
              Paiement sécurisé recommandé
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}
