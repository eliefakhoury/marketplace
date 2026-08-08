import React, { useEffect, useState } from 'react';
import { useParams, useLocation } from 'wouter';
import SeoHead from '@/components/SeoHead';
import { useGetListing, useIncrementListingView, useStartConversation, useInitiateCall } from '@workspace/api-client-react';
import { useAuth } from '@/hooks/useAuth';
import PriceDisplay from '@/components/PriceDisplay';
import { MapPin, Calendar, Gauge, MessageCircle, Phone, ShieldCheck, Settings, Loader2, Lock, Fuel } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';

export default function ListingDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [, setLocation] = useLocation();
  const { user, isAuthenticated } = useAuth();
  const { toast } = useToast();
  const { data: listing, isLoading } = useGetListing(Number(id));
  const incrementView = useIncrementListingView();
  const startConversation = useStartConversation();
  const initiateCall = useInitiateCall();
  const [callingConvId, setCallingConvId] = useState<number | null>(null);
  const [activeIdx, setActiveIdx] = useState(0);
  const [showVerifGate, setShowVerifGate] = useState(false);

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

  const handleContact = async () => {
    if (!isAuthenticated) { setLocation('/login'); return; }
    if (!user?.identityVerifiedAt) { setShowVerifGate(true); return; }
    try {
      const conv = await startConversation.mutateAsync({ data: { listingId: listing.id } });
      setLocation(`/messages/${conv.id}`);
    } catch {
      toast({ title: 'Erreur', description: "Impossible d'ouvrir la conversation", variant: 'destructive' });
    }
  };

  const handleCall = async () => {
    if (!isAuthenticated) { setLocation('/login'); return; }
    if (!user?.identityVerifiedAt) { setShowVerifGate(true); return; }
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
    } catch {
      setCallingConvId(null);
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

  return (<>
    <div className="container mx-auto px-4 py-5 sm:py-8">
      <SeoHead
        title={listing.title}
        description={metaDesc}
        canonicalPath={`/listings/${listing.id}`}
        ogType="article"
        {...(ogImage ? { ogImage } : {})}
      />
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

            {/* Seller card — only visible to authenticated users */}
            {isAuthenticated && listing.seller && (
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
                  <p className="text-sm font-semibold truncate">
                    {listing.seller.name ?? 'Vendeur particulier'}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Membre depuis {new Date(listing.seller.createdAt).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}
                  </p>
                </div>
              </div>
            )}

            <div className="mt-4 flex items-center justify-center gap-2 text-sm text-muted-foreground">
              <ShieldCheck className="w-4 h-4 text-primary" />
              Numéros masqués — votre vie privée est protégée
            </div>
          </div>
        </div>

      </div>
    </div>

    {/* ── Identity verification gate overlay ───────────────────────────── */}
    {showVerifGate && (
      <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center px-4">
        <div className="w-full max-w-lg bg-white rounded-2xl shadow-xl border border-border p-10 text-center space-y-5">
          <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mx-auto">
            <svg className="w-8 h-8 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.501 20.118a7.5 7.5 0 0 1 14.998 0A17.933 17.933 0 0 1 12 21.75c-2.676 0-5.216-.584-7.499-1.632Z" />
            </svg>
          </div>
          <div>
            <h2 className="text-xl font-bold text-gray-900">Vérification d'identité requise</h2>
            <p className="text-sm text-muted-foreground mt-2 leading-relaxed">
              Pour contacter un vendeur, vous devez d'abord vérifier votre identité. Cela garantit la sécurité des transactions pour tous les utilisateurs.
            </p>
          </div>
          <div className="text-left rounded-xl border border-border p-4 space-y-2 bg-gray-50">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">CE QU'IL VOUS FAUT</p>
            {['Un selfie en temps réel', 'Votre carte nationale d\'identité'].map(item => (
              <div key={item} className="flex items-center gap-2 text-sm text-gray-700">
                <svg className="w-4 h-4 text-green-600 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                </svg>
                {item}
              </div>
            ))}
          </div>
          <div className="space-y-2 pt-1">
            <button
              onClick={() => setLocation('/account?tab=parametres')}
              className="w-full py-3 rounded-xl bg-accent text-accent-foreground font-semibold text-sm hover:bg-accent/90 transition-colors"
            >
              Vérifier mon identité
            </button>
            <button
              onClick={() => setShowVerifGate(false)}
              className="w-full py-2.5 rounded-xl border border-border text-sm text-muted-foreground hover:bg-gray-50 transition-colors"
            >
              Retour
            </button>
          </div>
        </div>
      </div>
    )}
  </>);
}
