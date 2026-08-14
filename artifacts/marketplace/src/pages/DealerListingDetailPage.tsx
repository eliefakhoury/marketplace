import React, { useEffect, useState } from 'react';
import { useParams, useLocation } from 'wouter';
import { useQuery } from '@tanstack/react-query';
import SeoHead from '@/components/SeoHead';
import {
  useGetListing,
  useIncrementListingView,
  useStartConversation,
  useInitiateCall,
  customFetch,
} from '@workspace/api-client-react';
import { useAuth } from '@/hooks/useAuth';
import PriceDisplay from '@/components/PriceDisplay';
import BookingModal from '@/components/BookingModal';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import {
  ArrowLeft, MapPin, Calendar, Gauge, MessageCircle, Phone,
  ShieldCheck, Settings, Loader2, Lock, Fuel, Zap, CalendarCheck,
} from 'lucide-react';

export default function DealerListingDetailPage() {
  const { dealerId: rawDealerId, listingId } = useParams<{ dealerId: string; listingId: string }>();
  const [, setLocation] = useLocation();
  const { user, isAuthenticated } = useAuth();
  const { toast } = useToast();

  // The dealer segment may be a slug (e.g. "mon-garage") or a numeric id.
  // GET /api/dealers/:id already accepts both — never cast to Number() here.
  const { data: dealer, isLoading: dealerLoading } = useQuery({
    queryKey: ['dealer', rawDealerId],
    queryFn: () => customFetch<any>(`/api/dealers/${rawDealerId}`),
    enabled: !!rawDealerId,
  });
  const { data: listing, isLoading: listingLoading } = useGetListing(Number(listingId));
  const incrementView = useIncrementListingView();
  const startConversation = useStartConversation();
  const initiateCall = useInitiateCall();

  const [callingConvId, setCallingConvId] = useState<number | null>(null);
  const [activeIdx, setActiveIdx] = useState(0);
  const [showBooking, setShowBooking] = useState(false);

  useEffect(() => {
    if (listingId) incrementView.mutate({ listingId: Number(listingId) });
  }, [listingId]);

  // ── Dealer brand extraction ────────────────────────────────────────────────
  const d = dealer as any;
  const disp = (() => {
    try { return d?.displayOptions ? JSON.parse(d.displayOptions) : {}; } catch { return {}; }
  })();
  const brandPrimary: string | null  = disp.buttonColor || d?.primaryColor || null;
  const brandSecondary: string | null = d?.secondaryColor || null;
  const brandBtn = brandPrimary  ? { backgroundColor: brandPrimary,   color: '#fff' } : undefined;
  const brandIcon = brandPrimary ? { color: brandPrimary }                            : undefined;

  const customDomain  = disp.customDomain           as string | undefined;
  const customBg      = disp.customDomainBackground as string | undefined;
  const onCustomDomain = !!(customDomain && window.location.hostname === customDomain);
  const pageBg        = (onCustomDomain && customBg) ? customBg : (disp.pageBackground as string | undefined);

  const logoUrl: string | undefined = d?.logoUrl;
  const dealerName: string = d?.name ?? 'Concessionnaire';

  // ── Loading / error ────────────────────────────────────────────────────────
  if (listingLoading || dealerLoading) return (
    <div className="p-8 text-center">
      <div className="animate-spin w-8 h-8 mx-auto border-2 border-primary rounded-full border-t-transparent" />
    </div>
  );
  if (!listing) return <div className="p-8 text-center text-destructive">Annonce introuvable</div>;

  const images = listing.images?.length
    ? listing.images
    : ['https://placehold.co/800x600/eeeeee/aaaaaa?text=Pas+d%27image'];
  const isOwner  = isAuthenticated && user?.id === listing.userId;
  const ogImage  = listing.images?.[0];
  const priceStr = listing.price ? `${Number(listing.price).toLocaleString('fr-CI')} FCFA` : '';
  const metaDesc = [listing.title, listing.make, listing.model, listing.year, priceStr, listing.location, dealerName]
    .filter(Boolean).join(' · ');

  // ── Vehicle structured data (JSON-LD) ─────────────────────────────────────
  // Canonical always points to the central marketplace listing so all SEO
  // credit consolidates there regardless of how many dealer storefronts carry
  // the same vehicle. This is applied automatically for every dealer and every
  // listing — no per-dealer configuration required.
  const vehicleJsonLd: Record<string, any> = {
    '@context': 'https://schema.org',
    '@type': 'Car',
    name:        listing.title,
    description: listing.description ?? undefined,
    ...(listing.make        ? { brand: { '@type': 'Brand', name: listing.make } } : {}),
    ...(listing.model       ? { model: listing.model }       : {}),
    ...(listing.year        ? { vehicleModelDate: String(listing.year) } : {}),
    ...(listing.mileage     ? { mileageFromOdometer: { '@type': 'QuantitativeValue', value: listing.mileage, unitCode: 'KMT' } } : {}),
    ...(listing.fuelType    ? { fuelType: listing.fuelType } : {}),
    ...(listing.condition === 'new' ? { itemCondition: 'https://schema.org/NewCondition' } : { itemCondition: 'https://schema.org/UsedCondition' }),
    ...(listing.price       ? { offers: { '@type': 'Offer', price: listing.price, priceCurrency: 'XOF', availability: 'https://schema.org/InStock', seller: { '@type': 'AutoDealer', name: dealerName } } } : {}),
    ...(listing.location    ? { vehicleLocation: listing.location } : {}),
    ...(ogImage             ? { image: ogImage } : {}),
    url: `https://automoto.ci/listings/${listingId}`,
  };

  // ── Actions ────────────────────────────────────────────────────────────────
  const handleContact = async () => {
    if (!isAuthenticated) { setLocation('/login'); return; }
    try {
      const conv = await startConversation.mutateAsync({ data: { listingId: listing.id } });
      setLocation(`/messages/${conv.id}`);
    } catch (err: any) {
      if (err?.status === 403) { setLocation(`/account?tab=parametres`); return; }
      toast({ title: 'Erreur', description: "Impossible d'ouvrir la conversation", variant: 'destructive' });
    }
  };

  const handleCall = async () => {
    if (!isAuthenticated) { setLocation('/login'); return; }
    setCallingConvId(-1);
    try {
      const conv = await initiateCall.mutateAsync({ data: { listingId: listing.id } } as any);
      setCallingConvId(null);
      setLocation(`/messages/${(conv as any).id}`);
    } catch (err: any) {
      setCallingConvId(null);
      if (err?.status === 403) { setLocation(`/account?tab=parametres`); return; }
      toast({ title: 'Appel masqué', description: 'Service temporairement indisponible.' });
    }
  };

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div style={pageBg ? { backgroundColor: pageBg } : undefined}>
      <SeoHead
        title={`${listing.title} — ${dealerName}`}
        description={metaDesc}
        canonicalPath={`/listings/${listingId}`}
        ogType="article"
        {...(ogImage ? { ogImage } : {})}
      />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(vehicleJsonLd) }} />

      {/* ── Dealer header strip ── */}
      <div
        className="border-b"
        style={brandPrimary ? { backgroundColor: brandPrimary } : undefined}
      >
        <div className="container mx-auto px-4 h-14 flex items-center gap-3">
          <button
            type="button"
            onClick={() => window.history.back()}
            className="flex items-center gap-2 font-medium text-sm transition-opacity hover:opacity-70 focus:outline-none"
            style={brandPrimary ? { color: '#fff' } : undefined}
          >
            <ArrowLeft className="w-4 h-4 flex-shrink-0" />
            <span className="hidden sm:inline">Retour à</span>
          </button>

          {/* Logo */}
          <div
            className="w-8 h-8 rounded-lg overflow-hidden flex-shrink-0 flex items-center justify-center text-xs font-bold"
            style={brandPrimary
              ? { backgroundColor: 'rgba(255,255,255,0.2)', color: '#fff' }
              : { backgroundColor: 'var(--primary)', color: '#fff' }}
          >
            {logoUrl
              ? <img src={logoUrl} alt={dealerName} className="w-full h-full object-cover" />
              : dealerName.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2)
            }
          </div>

          <span
            className="font-semibold text-sm truncate"
            style={brandPrimary ? { color: '#fff' } : undefined}
          >
            {dealerName}
          </span>
        </div>
      </div>

      {/* ── Listing content ── */}
      <div className="container mx-auto px-4 py-5 sm:py-8">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">

          {/* Left — images + description */}
          <div className="lg:col-span-2 space-y-6">
            <div className="bg-card rounded-2xl overflow-hidden border">
              <div className="aspect-[4/3] bg-muted relative">
                <img src={images[activeIdx]} alt={`${listing.title} — ${dealerName} — photo ${activeIdx + 1}`} className="w-full h-full object-contain" />
              </div>
              {images.length > 1 && (
                <div className="flex gap-2 p-2 overflow-x-auto">
                  {images.map((img, idx) => (
                    <button key={img} type="button" onClick={() => setActiveIdx(idx)}
                      className={`flex-none rounded-lg overflow-hidden transition-all ${activeIdx === idx ? 'ring-2 ring-offset-1' : 'opacity-70 hover:opacity-100'}`}
                      style={activeIdx === idx && brandPrimary ? { ringColor: brandPrimary, outlineColor: brandPrimary } as any : undefined}
                    >
                      <img src={img} alt={`${listing.title} — ${dealerName} — photo ${idx + 1}`} className="w-24 h-24 object-cover" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-card rounded-2xl p-4 sm:p-6 border shadow-sm">
              <h2 className="text-2xl font-bold mb-4">Description</h2>
              <p className="text-muted-foreground whitespace-pre-wrap leading-relaxed">
                {listing.description || 'Aucune description fournie.'}
              </p>
            </div>
          </div>

          {/* Right — price, specs, CTAs */}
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
                  <Calendar className="w-4 h-4" style={brandIcon ?? { color: 'var(--primary)' }} />
                  <div>
                    <div className="text-muted-foreground text-xs">Année</div>
                    <div className="font-medium">{listing.year}</div>
                  </div>
                </div>
                <div className="flex items-center gap-2 text-sm">
                  <Gauge className="w-4 h-4" style={brandIcon ?? { color: 'var(--primary)' }} />
                  <div>
                    <div className="text-muted-foreground text-xs">Kilométrage</div>
                    <div className="font-medium">{listing.mileage?.toLocaleString('fr-FR')} km</div>
                  </div>
                </div>
                {listing.fuelType && (listing as any).vehicleType !== 'ev' && (
                  <div className="flex items-center gap-2 text-sm">
                    <Fuel className="w-4 h-4" style={brandIcon ?? { color: 'var(--primary)' }} />
                    <div>
                      <div className="text-muted-foreground text-xs">Carburant</div>
                      <div className="font-medium">
                        {listing.fuelType === 'gpl' ? 'GPL'
                          : listing.fuelType.charAt(0).toUpperCase() + listing.fuelType.slice(1)}
                      </div>
                    </div>
                  </div>
                )}
                {(listing as any).engineSize && (
                  <div className="flex items-center gap-2 text-sm">
                    <Zap className="w-4 h-4" style={brandIcon ?? { color: 'var(--primary)' }} />
                    <div>
                      <div className="text-muted-foreground text-xs">Motorisation</div>
                      <div className="font-medium">{(listing as any).engineSize}</div>
                    </div>
                  </div>
                )}
                <div className="flex items-center gap-2 text-sm">
                  <Settings className="w-4 h-4" style={brandIcon ?? { color: 'var(--primary)' }} />
                  <div>
                    <div className="text-muted-foreground text-xs">Transmission</div>
                    <div className="font-medium capitalize">Auto</div>
                  </div>
                </div>
                <div className="flex items-center gap-2 text-sm">
                  <MapPin className="w-4 h-4" style={brandIcon ?? { color: 'var(--primary)' }} />
                  <div>
                    <div className="text-muted-foreground text-xs">Lieu</div>
                    <div className="font-medium">{listing.location || 'Non précisé'}</div>
                  </div>
                </div>
              </div>

              {/* CTAs */}
              {!isAuthenticated ? (
                <div className="space-y-3">
                  <Button
                    className="w-full h-12 text-base"
                    style={brandBtn}
                    onClick={() => setLocation('/login')}
                  >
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
                    className="w-full h-12 text-base"
                    style={brandBtn ?? { backgroundColor: 'var(--primary)', color: '#fff' }}
                    onClick={handleContact}
                    disabled={startConversation.isPending}
                  >
                    {startConversation.isPending
                      ? <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      : <MessageCircle className="w-4 h-4 mr-2" />}
                    Envoyer un message
                  </Button>

                  <Button
                    variant="outline"
                    className="w-full h-12 text-base"
                    style={brandPrimary ? { borderColor: brandPrimary + '60', color: brandPrimary } : undefined}
                    onClick={handleCall}
                    disabled={callingConvId !== null}
                  >
                    {callingConvId !== null
                      ? <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      : <Phone className="w-4 h-4 mr-2" />}
                    Appel masqué
                  </Button>

                  <Button
                    variant="outline"
                    className="w-full h-12 text-base"
                    style={brandSecondary ? { borderColor: brandSecondary + '60', color: brandSecondary } : undefined}
                    onClick={() => setShowBooking(true)}
                  >
                    <CalendarCheck className="w-4 h-4 mr-2" />
                    Prendre un rendez-vous
                  </Button>
                </div>
              )}

              {/* Dealer card — navigates to storefront if opened from there, profile page otherwise */}
              <div
                className="mt-4 pt-4 border-t flex items-center gap-3 cursor-pointer hover:opacity-80 transition-opacity"
                onClick={() => {
                  const fromStorefront = window.location.search.includes('vitrine');
                  setLocation(fromStorefront ? `/dealers/${rawDealerId}/storefront` : `/dealers/${rawDealerId}`);
                }}
              >
                <div className="w-10 h-10 rounded-xl overflow-hidden flex-shrink-0 flex items-center justify-center text-sm font-bold"
                  style={brandPrimary
                    ? { backgroundColor: brandPrimary, color: '#fff' }
                    : { backgroundColor: 'var(--primary)', color: '#fff' }}
                >
                  {logoUrl
                    ? <img src={logoUrl} alt="" className="w-full h-full object-cover" />
                    : dealerName.split(' ').map((w: string) => w[0]).join('').toUpperCase().slice(0, 2)
                  }
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold truncate">{dealerName}</p>
                  <p className="text-xs text-muted-foreground">Concessionnaire professionnel</p>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-center gap-2 text-sm text-muted-foreground">
                <ShieldCheck className="w-4 h-4" style={brandIcon ?? { color: 'var(--primary)' }} />
                Numéros masqués — votre vie privée est protégée
              </div>
            </div>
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
