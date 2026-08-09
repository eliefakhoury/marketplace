import React, { useEffect, useState } from 'react';
import { useParams, useLocation, useSearch } from 'wouter';
import { ArrowLeft } from 'lucide-react';
import SeoHead from '@/components/SeoHead';
import { useGetListing, useIncrementListingView, useStartConversation, useInitiateCall, useGetDealer } from '@workspace/api-client-react';
import { useAuth } from '@/hooks/useAuth';
import PriceDisplay from '@/components/PriceDisplay';
import VerificationRequiredGate from '@/components/VerificationRequiredGate';
import BookingModal from '@/components/BookingModal';
import { MapPin, Calendar, Gauge, MessageCircle, Phone, ShieldCheck, Settings, Loader2, Lock, Fuel, Building2, ExternalLink, CalendarCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';

export default function ListingDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [, setLocation] = useLocation();
  const search = useSearch();
  const fromDealer = new URLSearchParams(search).get('from') === 'dealer';
  const { user, isAuthenticated } = useAuth();
  const { toast } = useToast();
  const { data: listing, isLoading } = useGetListing(Number(id));
  const incrementView = useIncrementListingView();
  const startConversation = useStartConversation();
  const initiateCall = useInitiateCall();
  const [callingConvId, setCallingConvId] = useState<number | null>(null);
  const [activeIdx, setActiveIdx] = useState(0);
  const [showVerifGate, setShowVerifGate] = useState(false);
  const [showBooking, setShowBooking] = useState(false);
  const dealerId = (listing as any)?.dealerId as number | undefined;
  const { data: dealer } = useGetDealer(dealerId!, { query: { enabled: !!dealerId } } as any);
  const isDealer = !!dealerId;

  useEffect(() => {
    if (id) incrementView.mutate({ listingId: Number(id) });
  }, [id]);

  if (isLoading) return (
    <div className="p-8 text-center">
      <div className="animate-spin w-8 h-8 mx-auto border-2 border-primary rounded-full border-t-transparent" />
    </div>
  );
  if (!listing) return <div className="p-8 text-center text-destructive">Annonce introuvable</div>;

  const images = listing.images?.length ? listing.images : ['https://placehold.co/800x600/eeeeee/aaaaaa?text=Pas+d%27image'];
  const isOwner = isAuthenticated && user?.id === listing.userId;

  if (isAuthenticated && !isOwner && (!user?.identityVerifiedAt || showVerifGate)) {
    return <VerificationRequiredGate onBack={() => { setShowVerifGate(false); window.history.back(); }} />;
  }

  const handleContact = async () => {
    if (!isAuthenticated) { setLocation('/login'); return; }
    try {
      const conv = await startConversation.mutateAsync({ data: { listingId: listing.id } });
      setLocation(`/messages/${conv.id}`);
    } catch (err: any) {
      if (err?.status === 403) { setShowVerifGate(true); return; }
      toast({ title: 'Erreur', description: "Impossible d'ouvrir la conversation", variant: 'destructive' });
    }
  };

  const handleCall = async () => {
    if (!isAuthenticated) { setLocation('/login'); return; }
    try {
      const conv = await startConversation.mutateAsync({ data: { listingId: listing.id } });
      setCallingConvId(conv.id);
      initiateCall.mutate(
        { conversationId: conv.id },
        {
          onSuccess: (data) => {
            setCallingConvId(null);
            toast({
              title: 'Session d\'appel créée',
              description: `Appelez le ${data.dialNumber} — votre numéro restera masqué.`,
            });
          },
          onError: () => {
            setCallingConvId(null);
            toast({ title: 'Appel masqué indisponible en mode dev', description: 'Configurez TWILIO_PROXY_SERVICE_SID pour activer.' });
          },
        },
      );
    } catch (err: any) {
      setCallingConvId(null);
      if (err?.status === 403) { setShowVerifGate(true); return; }
      toast({ title: 'Appel masqué', description: 'Service temporairement indisponible.' });
    }
  };

  const ogImage = listing.images?.[0];
  const priceStr = listing.price ? `${Number(listing.price).toLocaleString('fr-CI')} FCFA` : '';
  const metaDesc = [
    listing.title,
    listing.make,
    listing.model,
    listing.year,
    priceStr,
    listing.location,
    'AutoMoto Côte d\'Ivoire',
  ].filter(Boolean).join(' · ');

  return (
    <div className="container mx-auto px-4 py-5 sm:py-8">
      <SeoHead
        title={listing.title}
        description={metaDesc}
        canonicalPath={`/listings/${listing.id}`}
        ogType="article"
        {...(ogImage ? { ogImage } : {})}
      />

      {/* Back-to-storefront breadcrumb — shown when arriving from a dealer's page */}
      {fromDealer && dealer && (
        <button
          type="button"
          onClick={() => window.history.back()}
          className="inline-flex items-center gap-1.5 mb-5 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors focus:outline-none group"
        >
          <ArrowLeft className="w-4 h-4 group-hover:-translate-x-0.5 transition-transform" />
          Retour à {(dealer as any).name ?? 'la vitrine'}
        </button>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">

        {/* Left Column — Images & Details */}
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-card rounded-2xl overflow-hidden border">
            <div className="aspect-[4/3] bg-muted relative">
              <img src={images[activeIdx]} alt={listing.title} className="w-full h-full object-contain" />
            </div>
            {images.length > 1 && (
              <div className="flex gap-2 p-2 overflow-x-auto">
                {images.map((img, idx) => (
                  <button key={img} type="button" onClick={() => setActiveIdx(idx)}
                    className={`flex-none rounded-lg overflow-hidden transition-all ${activeIdx === idx ? 'ring-2 ring-primary ring-offset-1' : 'opacity-70 hover:opacity-100'}`}>
                    <img src={img} alt={`${listing.title} — photo ${idx + 1}`} className="w-24 h-24 object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="bg-card rounded-2xl p-4 sm:p-6 border shadow-sm">
            <h2 className="text-2xl font-bold mb-4">Description</h2>
            <p className="text-muted-foreground whitespace-pre-wrap leading-relaxed">
              {listing.description || "Aucune description fournie."}
            </p>
          </div>
        </div>

        {/* Right Column — Price & Actions */}
        <div className="space-y-6">
          <div className="bg-card rounded-2xl p-4 sm:p-6 border shadow-sm lg:sticky lg:top-24">
            <div className="mb-4">
              <Badge className="mb-2 capitalize" variant={listing.condition === 'new' ? 'default' : 'secondary'}>
                {listing.condition === 'new' ? 'Neuf' : 'Occasion'}
              </Badge>
              <h1 className="text-2xl font-bold leading-tight mb-2">{listing.title}</h1>
              {isAuthenticated
                ? <PriceDisplay price={listing.price} originalPrice={listing.originalPrice} className="text-3xl" />
                : (
                  <div className="flex items-center gap-2 text-muted-foreground mt-1">
                    <Lock className="w-4 h-4" />
                    <span className="italic text-sm">Connectez-vous pour voir le prix</span>
                  </div>
                )
              }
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
              {listing.fuelType && listing.vehicleType !== 'ev' && (
                <div className="flex items-center gap-2 text-sm">
                  <Fuel className="w-4 h-4 text-primary" />
                  <div>
                    <div className="text-muted-foreground text-xs">Carburant</div>
                    <div className="font-medium">
                      {listing.fuelType === 'gpl' ? 'GPL'
                        : listing.fuelType.charAt(0).toUpperCase() + listing.fuelType.slice(1)}
                    </div>
                  </div>
                </div>
              )}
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

            {!isAuthenticated ? (
              <div className="space-y-3">
                <Button className="w-full h-12 text-base" onClick={() => setLocation('/login')}>
                  <Lock className="w-4 h-4 mr-2" />
                  Créer un compte pour contacter
                </Button>
                <p className="text-xs text-center text-muted-foreground">
                  Inscription gratuite — accédez aux prix et contactez les vendeurs
                </p>
              </div>
            ) : isOwner ? (
              <p className="text-sm text-center text-muted-foreground py-2">C'est votre annonce</p>
            ) : (!user?.identityVerifiedAt || showVerifGate) ? (
              <div className="bg-white rounded-2xl border border-border p-6 text-center space-y-4">
                <div className="w-14 h-14 rounded-full bg-primary/10 flex items-center justify-center mx-auto">
                  <svg className="w-7 h-7 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.501 20.118a7.5 7.5 0 0 1 14.998 0A17.933 17.933 0 0 1 12 21.75c-2.676 0-5.216-.584-7.499-1.632Z" />
                  </svg>
                </div>
                <div>
                  <p className="font-bold text-gray-900 text-base">Vérification d'identité requise</p>
                  <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                    Pour contacter ce vendeur, vous devez d'abord vérifier votre identité.
                  </p>
                </div>
                <div className="text-left rounded-xl border border-border p-3 space-y-1.5 bg-gray-50">
                  <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide">CE QU'IL VOUS FAUT</p>
                  {['Un selfie en temps réel', "Votre carte nationale d'identité"].map(item => (
                    <div key={item} className="flex items-center gap-2 text-xs text-gray-700">
                      <svg className="w-3.5 h-3.5 text-green-600 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                      </svg>
                      {item}
                    </div>
                  ))}
                </div>
                <button
                  onClick={() => setLocation('/account?tab=parametres')}
                  className="w-full py-3 rounded-xl bg-accent text-accent-foreground font-semibold text-sm hover:bg-accent/90 transition-colors"
                >
                  Vérifier mon identité
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <Button
                  className="w-full h-12 text-base bg-primary text-primary-foreground hover:bg-primary/90"
                  onClick={handleContact}
                  disabled={startConversation.isPending}
                >
                  {startConversation.isPending
                    ? <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    : <MessageCircle className="w-4 h-4 mr-2" />
                  }
                  Envoyer un message
                </Button>
                <Button
                  variant="outline"
                  className="w-full h-12 text-base"
                  onClick={() => setShowBooking(true)}
                >
                  <CalendarCheck className="w-4 h-4 mr-2" />
                  Prendre un rendez-vous
                </Button>
                <Button
                  variant="ghost"
                  className="w-full h-10 text-sm text-muted-foreground"
                  onClick={handleCall}
                  disabled={callingConvId !== null}
                >
                  {callingConvId !== null
                    ? <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    : <Phone className="w-4 h-4 mr-2" />
                  }
                  Appel masqué
                </Button>
              </div>
            )}

            {/* Dealer card */}
            {isDealer && dealer && (
              <div
                className="mt-4 pt-4 border-t flex items-center gap-3 cursor-pointer hover:opacity-80 transition-opacity"
                onClick={() => setLocation(`/dealers/${dealerId}`)}
              >
                <div className="w-10 h-10 rounded-xl bg-primary overflow-hidden flex-shrink-0 flex items-center justify-center text-primary-foreground font-bold text-sm">
                  {(dealer as any).logoUrl
                    ? <img src={(dealer as any).logoUrl} alt="" className="w-full h-full object-cover" />
                    : (dealer as any).name?.split(' ').map((w: string) => w[0]).join('').toUpperCase().slice(0, 2)
                  }
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold truncate flex items-center gap-1">
                    {(dealer as any).name}
                    <ExternalLink className="w-3 h-3 text-muted-foreground inline flex-shrink-0" />
                  </p>
                  <p className="text-xs text-muted-foreground">Concessionnaire professionnel</p>
                </div>
              </div>
            )}

            {/* Private seller card */}
            {!isDealer && isAuthenticated && listing.seller && (
              <div className="mt-4 pt-4 border-t flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0 overflow-hidden">
                  {listing.seller.avatarUrl
                    ? <img src={listing.seller.avatarUrl} alt="" className="w-full h-full object-cover" />
                    : <span className="text-primary font-bold text-sm">
                        {listing.seller.name
                          ? listing.seller.name.split(' ').map((w: string) => w[0]).join('').toUpperCase().slice(0, 2)
                          : '?'}
                      </span>
                  }
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold truncate">{listing.seller.name ?? 'Vendeur particulier'}</p>
                  <p className="text-xs text-muted-foreground">
                    Membre depuis {new Date(listing.seller.createdAt).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}
                  </p>
                </div>
              </div>
            )}

            {!isDealer && (
              <div className="mt-4 flex items-center justify-center gap-2 text-sm text-muted-foreground">
                <ShieldCheck className="w-4 h-4 text-primary" />
                Numéros masqués — votre vie privée est protégée
              </div>
            )}
          </div>
        </div>

      </div>

      {showBooking && (
        <BookingModal
          listingId={listing.id}
          title={listing.title}
          onClose={() => setShowBooking(false)}
        />
      )}
    </div>

  );
}
