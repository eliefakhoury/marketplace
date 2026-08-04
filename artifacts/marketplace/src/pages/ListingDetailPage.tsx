import React, { useEffect, useState } from 'react';
import { useParams, useLocation } from 'wouter';
import SeoHead from '@/components/SeoHead';
import { useGetListing, useIncrementListingView, useStartConversation, useInitiateCall, useGetListingBids, usePlaceBid } from '@workspace/api-client-react';
import { useAuth } from '@/hooks/useAuth';
import PriceDisplay from '@/components/PriceDisplay';
import { MapPin, Calendar, Gauge, MessageCircle, Phone, ShieldCheck, Settings, Loader2, Lock, Fuel, Gavel, Clock, ChevronDown, Trophy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';

function useAuctionCountdown(endsAt?: string | null) {
  const getLabel = () => {
    if (!endsAt) return null;
    const diff = new Date(endsAt).getTime() - Date.now();
    if (diff <= 0) return 'Terminée';
    const d = Math.floor(diff / 86400000);
    const h = Math.floor((diff % 86400000) / 3600000);
    const m = Math.floor((diff % 3600000) / 60000);
    const s = Math.floor((diff % 60000) / 1000);
    if (d > 0) return `${d}j ${h}h ${m}min`;
    if (h > 0) return `${h}h ${m}min ${s}s`;
    return `${m}min ${s}s`;
  };
  const [label, setLabel] = useState(getLabel);
  useEffect(() => {
    const t = setInterval(() => setLabel(getLabel()), 1000);
    return () => clearInterval(t);
  }, [endsAt]);
  return label;
}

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
  const [bidAmount, setBidAmount] = useState('');
  const [showBidHistory, setShowBidHistory] = useState(false);

  const isAuction = (listing as any)?.listingType === 'auction';
  const auctionLabel = useAuctionCountdown(isAuction ? (listing as any)?.auctionEndsAt : null);
  const auctionEnded = isAuction && auctionLabel === 'Terminée';

  const { data: bids = [] } = useGetListingBids(Number(id), {
    query: { enabled: isAuction, refetchInterval: isAuction && !auctionEnded ? 15000 : false },
  });
  const placeBid = usePlaceBid();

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
    try {
      const conv = await startConversation.mutateAsync({ data: { listingId: listing.id } });
      setLocation(`/messages/${conv.id}`);
    } catch {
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

  return (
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

            {/* ── Auction section ─────────────────────────────────────── */}
            {isAuction && (
              <div className="mb-6 space-y-3">
                {/* Countdown banner */}
                <div className={`flex items-center justify-between rounded-xl px-4 py-3 ${auctionEnded ? 'bg-muted' : 'bg-violet-50 border border-violet-200'}`}>
                  <div className="flex items-center gap-2">
                    <Clock className={`w-4 h-4 ${auctionEnded ? 'text-muted-foreground' : 'text-violet-600'}`} />
                    <span className={`text-sm font-medium ${auctionEnded ? 'text-muted-foreground' : 'text-violet-700'}`}>
                      {auctionEnded ? 'Enchère terminée' : `Se termine dans ${auctionLabel}`}
                    </span>
                  </div>
                  <Badge className={auctionEnded ? 'bg-muted text-muted-foreground' : 'bg-violet-600 text-white border-none'}>
                    <Gavel className="w-3 h-3 mr-1" />Enchère
                  </Badge>
                </div>

                {/* Current bid */}
                <div className="bg-card border rounded-xl px-4 py-3">
                  <p className="text-xs text-muted-foreground mb-0.5">
                    {(listing as any).currentBid ? 'Meilleure offre' : 'Mise de départ'}
                  </p>
                  <p className="text-2xl font-bold text-violet-700">
                    {((listing as any).currentBid ?? (listing as any).startingBid ?? listing.price).toLocaleString('fr-FR')} FCFA
                  </p>
                  {((listing as any).bidCount ?? 0) > 0 && (
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {(listing as any).bidCount} enchère{(listing as any).bidCount > 1 ? 's' : ''}
                    </p>
                  )}
                </div>

                {/* Place bid — authenticated non-owners only, auction still active */}
                {isAuthenticated && !isOwner && !auctionEnded && (
                  <div className="space-y-2">
                    <div className="flex gap-2">
                      <Input
                        type="number"
                        min={((listing as any).currentBid ?? (listing as any).startingBid ?? 0) + 1}
                        placeholder={`Min. ${(((listing as any).currentBid ?? (listing as any).startingBid ?? listing.price) + 1).toLocaleString('fr-FR')} FCFA`}
                        value={bidAmount}
                        onChange={e => setBidAmount(e.target.value)}
                        className="h-11"
                      />
                      <Button
                        className="h-11 px-5 bg-violet-600 hover:bg-violet-700 text-white gap-2 flex-shrink-0"
                        disabled={placeBid.isPending || !bidAmount}
                        onClick={() => {
                          const amt = parseInt(bidAmount.replace(/\s/g, ''), 10);
                          if (!amt || amt < 1) return;
                          placeBid.mutate(
                            { id: Number(id), placeBidInput: { amount: amt } },
                            {
                              onSuccess: () => { toast({ title: '🔨 Enchère placée !' }); setBidAmount(''); },
                              onError: (err: any) => toast({ title: 'Erreur', description: err?.response?.data?.error ?? 'Enchère refusée', variant: 'destructive' }),
                            },
                          );
                        }}
                      >
                        {placeBid.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Gavel className="w-4 h-4" />}
                        Enchérir
                      </Button>
                    </div>
                  </div>
                )}

                {/* Bid history */}
                {(bids as any[]).length > 0 && (
                  <div>
                    <button
                      className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors w-full justify-between py-1"
                      onClick={() => setShowBidHistory(v => !v)}
                    >
                      <span className="flex items-center gap-1"><Trophy className="w-3.5 h-3.5" />Historique des enchères ({(bids as any[]).length})</span>
                      <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showBidHistory ? 'rotate-180' : ''}`} />
                    </button>
                    {showBidHistory && (
                      <div className="mt-2 space-y-1.5 max-h-48 overflow-y-auto">
                        {(bids as any[]).map((b, i) => (
                          <div key={b.id} className={`flex items-center justify-between text-sm px-3 py-2 rounded-lg ${i === 0 ? 'bg-violet-50 border border-violet-200' : 'bg-muted/50'}`}>
                            <span className="text-muted-foreground truncate max-w-[140px]">
                              {b.bidder?.name ?? `Enchérisseur #${b.userId}`}
                            </span>
                            <span className={`font-semibold flex-shrink-0 ${i === 0 ? 'text-violet-700' : 'text-foreground'}`}>
                              {Number(b.amount).toLocaleString('fr-FR')} FCFA
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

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
            ) : isAuction ? null : (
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
  );
}
