import React, { useState } from 'react';
import { useLocation } from 'wouter';
import { MapPin, Calendar, Gauge, Heart, MessageCircle, Loader2, Lock, Fuel, Zap, ShieldCheck, Camera, Scale, Eye } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import ContactModal from '@/components/ContactModal';
import PriceDisplay from './PriceDisplay';
import { useAuth } from '@/hooks/useAuth';
import { useIsSaved, useSaveListing, useUnsaveListing } from '@/hooks/useSavedListings';
import { useToast } from '@/hooks/use-toast';
import { useStartConversation } from '@workspace/api-client-react';
import { useComparison } from '@/hooks/useComparison';

function relativeAge(dateStr: string, t: (s: string) => string = (s) => s): string {
  const now = Date.now();
  const then = new Date(dateStr).getTime();
  const diffMs = now - then;
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  if (diffDays === 0) return t("Aujourd'hui");
  if (diffDays === 1) return t('Hier');
  if (diffDays < 7) return `${t('Il y a')} ${diffDays} ${t('jours')}`.trim();
  const diffWeeks = Math.floor(diffDays / 7);
  if (diffWeeks < 5) return `${t('Il y a')} ${diffWeeks} ${diffWeeks > 1 ? t('semaines') : t('semaine')}`.trim();
  const diffMonths = Math.floor(diffDays / 30);
  return `${t('Il y a')} ${diffMonths} ${t('mois')}`.trim();
}

// Accept a flexible shape so it works with both full Listing objects and
// the slimmer shapes returned by featured/recent/saved endpoints.
interface ListingCardProps {
  listing: {
    id: number;
    userId?: number;
    slug?: string | null;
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
    engineVariant?: string | null;
    vehicleType?: string;
    images?: string[];
    isFeatured?: boolean;
    boostType?: string | null;
    status?: string;
    isReserved?: boolean;
    firstOwner?: boolean;
    hasWarranty?: boolean;
    sellerTags?: string[] | null;
    createdAt?: string | null;
    doors?: number | null;
    sellerVerified?: boolean;
    isNegotiable?: boolean;
    isUrgent?: boolean;
    dealBadge?: string | null;
    sellerResponseLabel?: string | null;
    listingType?: string | null;
    dailyRate?: number | null;
    auctionEndsAt?: string | null;
    auctionCurrentBid?: number | null;
    auctionStatus?: string | null;
    auctionBidCount?: number | null;
  };
  /** When true the save/heart button is hidden (e.g. inside the saved list itself) */
  hideSave?: boolean;
  /** Optional brand accent color from a dealer vitrine — overrides the app's default accent on CTA buttons */
  accentColor?: string | null;
  /** Border-radius string for dealer-branded buttons (e.g. '9999px' for pill, '0px' for square) */
  accentRadius?: string | null;
  /** Text color for the filled (unauthenticated) CTA button — defaults to #fff */
  accentTextColor?: string | null;
  /** Button kind from the global theme: 'solid' (filled), 'ghost' (text+arrow), 'modern' (outlined pill with ↗) */
  accentKind?: 'solid' | 'ghost' | 'modern' | null;
  /** Hover effect name from the global theme: 'lighten' | 'lift' | 'grow' */
  accentHover?: string | null;
  /** Card border-radius in px from the dealer's global card-radius setting */
  cardRadius?: number | null;
  /** Global price style (color, font, size…) from the dealer's storefront theme */
  priceStyle?: React.CSSProperties | null;
  /** override the image aspect ratio class (default aspect-[4/3]) */
  imageAspect?: string;
  /** Per-situation colour overrides from the dealer's price style: offer (discounted), old (crossed-out), rental (daily rate) */
  priceVariants?: { offer?: string | null; old?: string | null; rental?: string | null } | null;
  /** When set the card was rendered inside a dealer storefront; clicking navigates with ?from=dealer so the detail page can offer a back link */
  fromDealerId?: number;
  /** Human-readable slug for the dealer — used instead of numeric id in the URL when available */
  fromDealerSlug?: string | null;
  /** Dealer logo shown top-left of the contact pop-up */
  dealerLogoUrl?: string | null;
  /** Called when user clicks the quick-view button */
  onQuickView?: (id: number) => void;
  /** Optional translator for fixed UI chrome — supplied by dealer storefront call sites only. Defaults to identity (French). */
  t?: (s: string) => string;
}

function accentHoverCls(hover?: string | null) {
  if (hover === 'lift') return 'hover:-translate-y-0.5 hover:shadow-lg transition-all duration-200';
  if (hover === 'grow') return 'hover:scale-105 transition-transform duration-200';
  return ''; // 'lighten' is the default; Button already has opacity hover via Tailwind
}

// Shared ghost CTA style — plain text with → arrow, no fill/border
function GhostCtaButton({ label, accentColor, accentHover, onClick }: { label: React.ReactNode; accentColor?: string | null; accentHover?: string | null; onClick: (e: React.MouseEvent) => void }) {
  return (
    <button
      type="button"
      className={`mt-3 w-full flex items-center justify-center gap-2 min-h-[44px] text-sm font-semibold bg-transparent border-none ${accentHoverCls(accentHover)}`}
      style={accentColor ? { color: accentColor } : undefined}
      onClick={onClick}
    >
      {label} <span className="leading-none">→</span>
    </button>
  );
}

// Modern CTA style — outlined pill with ↗ circle icon, no fill
function ModernCtaButton({ label, accentColor, accentHover, onClick, disabled }: { label: React.ReactNode; accentColor?: string | null; accentHover?: string | null; onClick: (e: React.MouseEvent) => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      disabled={disabled}
      className={`mt-3 w-full flex items-center justify-center gap-2 min-h-[44px] text-sm font-semibold border-2 bg-transparent ${accentHoverCls(accentHover)} disabled:opacity-50`}
      style={accentColor ? { color: accentColor, borderColor: accentColor, borderRadius: '9999px' } : { borderRadius: '9999px' }}
      onClick={onClick}
    >
      {label}
      <span className="w-4 h-4 rounded-full border border-current flex items-center justify-center text-[10px] flex-shrink-0">↗</span>
    </button>
  );
}

export default function ListingCard({ listing, hideSave = false, accentColor, accentRadius, accentTextColor, accentKind, accentHover, cardRadius, priceStyle, imageAspect, priceVariants, fromDealerId, fromDealerSlug, dealerLogoUrl, onQuickView, t = (s) => s }: ListingCardProps) {
  const [, setLocation] = useLocation();
  const { isAuthenticated, user } = useAuth();
  const { toast } = useToast();
  const isSaved = useIsSaved(listing.id);
  const { mutate: save,   isPending: saving }   = useSaveListing();
  const { mutate: unsave, isPending: unsaving } = useUnsaveListing();
  const startConversation = useStartConversation();
  const [contacting, setContacting] = useState(false);
  const [showContact, setShowContact] = useState(false);

  const { addToComparison, removeFromComparison, isInComparison, ids: comparisonIds } = useComparison();
  const inComparison = isInComparison(listing.id);
  const comparisonFull = comparisonIds.length >= 3 && !inComparison;

  // In a dealer storefront context every visitor is a potential buyer — always show the CTA.
  // Only suppress the contact button on the main marketplace where the seller would be contacting themselves.
  const isOwner = !fromDealerId && listing.userId != null && user?.id === listing.userId;

  const handleContact = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!isAuthenticated) { setLocation('/login'); return; }
    setShowContact(true);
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
        onSuccess: () => toast({ title: t('Retiré des favoris') }),
      });
    } else {
      save(listing.id, {
        onSuccess: () => toast({ title: t('Ajouté aux favoris ♥') }),
      });
    }
  };

  return (
    <>
    <div
      onClick={() => setLocation(fromDealerId ? `/dealers/${fromDealerSlug ?? fromDealerId}/annonces/${listing.id}?vitrine` : `/listings/${listing.slug || listing.id}`)}
      className="group bg-card rounded-xl border border-border overflow-hidden hover:shadow-lg transition-all duration-300 cursor-pointer flex flex-col h-full"
      style={cardRadius != null ? { borderRadius: `${cardRadius}px` } : undefined}
    >
      <div className={`relative ${imageAspect ?? 'aspect-[4/3]'} overflow-hidden bg-muted`}>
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
              ★ {t('À la Une')}
            </Badge>
          )}
          {(listing.boostType === 'top_category' || listing.boostType === 'both_boosts') && (
            <Badge className="border-none font-semibold bg-blue-600 text-white">
              ↑ {t('Top catégorie')}
            </Badge>
          )}
          {(() => {
            const isNew = listing.createdAt && (Date.now() - new Date(listing.createdAt as any).getTime()) < 48 * 60 * 60 * 1000;
            return isNew ? (
              <Badge className="border-none font-semibold bg-emerald-500 text-white">{t('Nouveau')}</Badge>
            ) : listing.condition === 'damaged' ? (
              <Badge variant="destructive" className="backdrop-blur-sm">{t('Endommagé')}</Badge>
            ) : listing.condition === 'new' ? (
              <span className="text-[10px] font-medium bg-green-100 text-green-700 border border-green-200 rounded-full px-1.5 py-0.5">{t('Neuf')}</span>
            ) : listing.condition === 'excellent' ? (
              <span className="text-[10px] font-medium bg-blue-100 text-blue-700 border border-blue-200 rounded-full px-1.5 py-0.5">{t('Excellent état')}</span>
            ) : listing.condition === 'good' ? (
              <span className="text-[10px] font-medium bg-sky-50 text-sky-700 border border-sky-200 rounded-full px-1.5 py-0.5">{t('Bon état')}</span>
            ) : listing.condition === 'fair' ? (
              <span className="text-[10px] font-medium bg-yellow-100 text-yellow-700 border border-yellow-200 rounded-full px-1.5 py-0.5">{t('État correct')}</span>
            ) : listing.condition === 'poor' ? (
              <span className="text-[10px] font-medium bg-orange-100 text-orange-700 border border-orange-200 rounded-full px-1.5 py-0.5">{t('À rénover')}</span>
            ) : (
              <Badge variant="secondary" className="backdrop-blur-sm bg-background/80">{t('Occasion')}</Badge>
            );
          })()}
          {(() => {
            const isNew = listing.createdAt && (Date.now() - new Date(listing.createdAt as any).getTime()) < 48 * 60 * 60 * 1000;
            const isPopular = (listing as any).views >= 50 && !isNew && listing.status !== 'sold';
            return isPopular ? (
              <span className="text-[10px] font-medium bg-orange-50 text-orange-700 border border-orange-200 rounded-full px-1.5 py-0.5">
                🔥 {t('Populaire')}
              </span>
            ) : null;
          })()}
          {listing.firstOwner && (
            <Badge className="border-none font-semibold bg-teal-600 text-white text-[10px] px-2 py-0.5">{t('1re main')}</Badge>
          )}
          {!listing.firstOwner && listing.sellerTags?.includes('1er propriétaire') && (
            <span className="text-[10px] font-semibold bg-teal-100 text-teal-800 border border-teal-300 rounded-full px-1.5 py-0.5">{t('1er prop.')}</span>
          )}
          {listing.hasWarranty && (
            <Badge className="border-none font-semibold bg-blue-600 text-white text-[10px] px-2 py-0.5">{t('Garantie')}</Badge>
          )}
          {listing.dealBadge === 'tres_bonne_affaire' && (
            <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-red-500 text-white">⚡ {t('Très bonne affaire')}</span>
          )}
          {listing.dealBadge === 'bonne_affaire' && (
            <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-green-500 text-white">🔥 {t('Bonne Affaire')}</span>
          )}
        </div>

        {/* Auction badge — top right */}
        {listing.auctionStatus === 'live' && (
          <span className="absolute top-2 right-2 z-10 bg-red-600 text-white text-xs px-2 py-0.5 rounded-full font-bold">
            🔨 {t('ENCHÈRE')}
          </span>
        )}

        {/* Urgent badge — top right */}
        {listing.isUrgent && !listing.auctionStatus && (
          <span className="absolute top-2 right-2 z-10 bg-red-600 text-white text-xs px-2 py-0.5 rounded-full font-bold">
            🔴 {t('Urgent')}
          </span>
        )}

        {/* Save button — top right */}
        {!hideSave && (
          <button
            onClick={handleSaveToggle}
            disabled={saving || unsaving}
            aria-label={isSaved ? t('Retirer des favoris') : t('Sauvegarder')}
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
            <span className="text-white font-black text-2xl tracking-widest rotate-[-12deg] border-4 border-white px-3 py-1 rounded opacity-90">{t('VENDU')}</span>
          </div>
        )}
        {/* Bottom-left badges: Reserved and/or quick-responder */}
        <div className="absolute bottom-2 left-2 flex flex-col gap-1">
          {listing.isReserved && listing.status !== 'sold' && (
            <Badge className="border-none font-semibold bg-amber-500 text-white">🔒 {t('Réservé')}</Badge>
          )}
          {listing.sellerResponseLabel === 'Rapide' && listing.status !== 'sold' && (
            <span className="bg-yellow-400/90 text-yellow-900 text-[10px] font-bold px-1.5 py-0.5 rounded-full">
              ⚡ {t('Vite')}
            </span>
          )}
          {(listing as any).listingType === 'rental' && (
            <Badge className="border-none font-semibold bg-indigo-600 text-white">🔑 {t('Location')}</Badge>
          )}
          {(listing as any).listingType === 'both' && (
            <Badge className="border-none font-semibold bg-violet-600 text-white">🔄 {t('Vente & Location')}</Badge>
          )}
        </div>
        {/* Photo count badge */}
        {listing.images && listing.images.length > 1 && (
          <span className="absolute bottom-1.5 right-1.5 bg-black/60 text-white text-[10px] px-1.5 py-0.5 rounded-md flex items-center gap-0.5">
            <Camera className="w-2.5 h-2.5" /> {listing.images.length}
          </span>
        )}

        {/* Aperçu rapide button — visible on hover */}
        {onQuickView && (
          <button
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); onQuickView(listing.id); }}
            aria-label={t('Aperçu rapide')}
            className="absolute bottom-2 left-1/2 -translate-x-1/2 z-10 opacity-0 group-hover:opacity-100 transition-opacity duration-200 bg-white/90 hover:bg-white rounded-full px-3 py-1.5 shadow-md flex items-center gap-1.5 text-xs font-medium text-foreground whitespace-nowrap"
          >
            <Eye className="w-3.5 h-3.5" />
            {t('Aperçu rapide')}
          </button>
        )}
      </div>

      <div className="p-4 flex flex-col flex-grow">
        <h3 className="listing-card-title font-bold text-foreground text-lg leading-tight line-clamp-2 mb-2">
          {listing.title}
        </h3>

        {isAuthenticated
          ? (
            <div className="flex items-center gap-2 mb-4 flex-wrap">
              {(listing as any).listingType !== 'rental' && (
                <PriceDisplay price={listing.price} originalPrice={listing.originalPrice} className="text-xl" style={priceStyle ?? undefined} offerColor={priceVariants?.offer} oldPriceColor={priceVariants?.old} />
              )}
              {((listing as any).listingType === 'rental' || (listing as any).listingType === 'both') && (listing as any).dailyRate && (
                <span className="text-xl font-bold text-indigo-600" style={{ ...(priceStyle ?? {}), ...(priceVariants?.rental ? { color: priceVariants.rental } : {}) }}>
                  {Number((listing as any).dailyRate).toLocaleString('fr-FR')} FCFA<span className="text-sm font-normal text-muted-foreground"> / {t('jour')}</span>
                </span>
              )}
              {listing.isNegotiable && (listing as any).listingType !== 'rental' && (
                <span className="text-[10px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-1.5 py-0.5">
                  {t('Négociable')}
                </span>
              )}
            </div>
          )
          : (
            <div className="flex items-center gap-2 mb-4 text-sm text-muted-foreground">
              <Lock className="w-4 h-4" />
              <span className="italic">{t('Connectez-vous pour voir le prix')}</span>
            </div>
          )
        }
        {/* Auction info */}
        {listing.auctionStatus === 'live' && (
          <div className="flex items-center justify-between -mt-2 mb-3 text-xs">
            <span className="text-red-600 font-semibold">
              {listing.auctionCurrentBid
                ? `${t('Enchère:')} ${Number(listing.auctionCurrentBid).toLocaleString('fr-FR')} FCFA`
                : t('Mise de départ')}
            </span>
            {listing.auctionEndsAt && (() => {
              const ms = new Date(listing.auctionEndsAt).getTime() - Date.now();
              if (ms <= 0) return <span className="text-muted-foreground">{t('Terminée')}</span>;
              const h = Math.floor(ms / 3600000);
              const m = Math.floor((ms % 3600000) / 60000);
              return <span className="text-muted-foreground font-medium">{h}h {m}m {t('restant')}</span>;
            })()}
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
              <span className="capitalize truncate">{listing.fuelType === 'gpl' ? 'GPL' : t(listing.fuelType.charAt(0).toUpperCase() + listing.fuelType.slice(1))}</span>
            </div>
          )}
          {(listing as any).transmission && (
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="truncate text-xs">{(listing as any).transmission === 'automatic' ? t('Auto') : t('Manuelle')}</span>
            </div>
          )}
          {listing.doors != null && (
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="truncate text-xs">{listing.doors} {t('portes')}</span>
            </div>
          )}
          {listing.engineSize && (
            <div className="flex items-center gap-1.5 min-w-0">
              <Zap className="w-4 h-4 text-primary/70 shrink-0" />
              <span className="truncate">{listing.engineSize}{listing.engineVariant ? ` (${listing.engineVariant})` : ''}</span>
            </div>
          )}
          {listing.location && (
            <div className="flex items-center gap-1.5 min-w-0 col-span-2">
              <MapPin className="w-4 h-4 text-primary/70 shrink-0" />
              <span className="truncate">{listing.location}</span>
            </div>
          )}
        </div>

        {(() => {
          if (!listing.createdAt) return null;
          const isNew = (Date.now() - new Date(listing.createdAt as any).getTime()) < 48 * 60 * 60 * 1000;
          if (isNew) return null;
          return (
            <p className="mt-1.5 text-[10px] text-muted-foreground/70">{relativeAge(listing.createdAt, t)}</p>
          );
        })()}

        {listing.sellerVerified && (
          <div className="mt-3">
            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-green-700 bg-green-50 border border-green-200 rounded-full px-1.5 py-0.5">
              <ShieldCheck className="w-3 h-3" />{t('Vérifié')}
            </span>
          </div>
        )}

        {!isOwner && (
          isAuthenticated ? (
            accentKind === 'ghost' ? (
              <GhostCtaButton
                label={<><MessageCircle className="w-3.5 h-3.5" />{(listing as any).dealerId ? ` ${t('Nous écrire')}` : ` ${t('Contacter le vendeur')}`}</>}
                accentColor={accentColor}
                accentHover={accentHover}
                onClick={e => { e.stopPropagation(); handleContact(e); }}
              />
            ) : accentKind === 'modern' ? (
              <ModernCtaButton
                label={<><MessageCircle className="w-3.5 h-3.5" />{(listing as any).dealerId ? ` ${t('Nous écrire')}` : ` ${t('Contacter')}`}</>}
                accentColor={accentColor}
                accentHover={accentHover}
                disabled={contacting}
                onClick={e => { e.stopPropagation(); handleContact(e); }}
              />
            ) : accentColor ? (
              // Plain <button> — avoids shadcn Tailwind class interference with color
              <button
                type="button"
                disabled={contacting}
                className={`mt-3 w-full flex items-center justify-center gap-2 min-h-[44px] text-sm font-medium disabled:opacity-50 cursor-pointer ${accentHoverCls(accentHover)}`}
                style={{ backgroundColor: accentColor, color: accentTextColor ?? '#ffffff', borderRadius: accentRadius ?? '0.625rem', border: 'none' }}
                onClick={e => { e.stopPropagation(); handleContact(e as any); }}
              >
                {contacting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <MessageCircle className="w-3.5 h-3.5" />}
                {(listing as any).dealerId ? t('Nous écrire') : t('Contacter le vendeur')}
              </button>
            ) : (
              <Button variant="outline" size="sm" className="mt-3 w-full gap-2 min-h-[44px]" onClick={handleContact} disabled={contacting}>
                {contacting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <MessageCircle className="w-3.5 h-3.5" />}
                {(listing as any).dealerId ? t('Nous écrire') : t('Contacter le vendeur')}
              </Button>
            )
          ) : accentKind === 'ghost' ? (
            <GhostCtaButton
              label={<><Lock className="w-3.5 h-3.5" /> {t('Créer un compte pour contacter')}</>}
              accentColor={accentColor}
              accentHover={accentHover}
              onClick={e => { e.stopPropagation(); setLocation('/login'); }}
            />
          ) : accentKind === 'modern' ? (
            <ModernCtaButton
              label={<><Lock className="w-3.5 h-3.5" /> {t('Créer un compte')}</>}
              accentColor={accentColor}
              accentHover={accentHover}
              onClick={e => { e.stopPropagation(); setLocation('/login'); }}
            />
          ) : accentColor ? (
            // Plain <button> — avoids shadcn Tailwind class interference with color
            <button
              type="button"
              className={`mt-3 w-full flex items-center justify-center gap-2 min-h-[44px] text-sm font-medium cursor-pointer ${accentHoverCls(accentHover)}`}
              style={{ backgroundColor: accentColor, color: accentTextColor ?? '#ffffff', borderRadius: accentRadius ?? '0.625rem', border: 'none' }}
              onClick={e => { e.stopPropagation(); setLocation('/login'); }}
            >
              <Lock className="w-3.5 h-3.5" />
              {t('Créer un compte pour contacter')}
            </button>
          ) : (
            <Button variant="default" size="sm" className="mt-3 w-full gap-2 min-h-[44px]" onClick={e => { e.stopPropagation(); setLocation('/login'); }}>
              <Lock className="w-3.5 h-3.5" />
              {t('Créer un compte pour contacter')}
            </Button>
          )
        )}

        <button
          onClick={(e) => {
            e.stopPropagation();
            if (inComparison) {
              removeFromComparison(listing.id);
            } else if (!comparisonFull) {
              addToComparison(listing.id);
            }
          }}
          disabled={comparisonFull}
          aria-label={inComparison ? t('Retirer de la comparaison') : t('Ajouter à la comparaison')}
          className={`mt-2 w-full flex items-center justify-center gap-1.5 text-xs py-1.5 rounded-md border transition-colors
            ${inComparison
              ? 'border-primary/40 text-primary bg-primary/5 hover:bg-primary/10'
              : comparisonFull
              ? 'border-border text-muted-foreground/40 cursor-not-allowed'
              : 'border-border text-muted-foreground hover:border-primary/40 hover:text-primary'
            }`}
        >
          <Scale className={`w-3.5 h-3.5 ${inComparison ? 'text-primary' : ''}`} />
          {inComparison ? t('Dans la comparaison') : comparisonFull ? t('Comparaison pleine') : t('Comparer')}
        </button>
      </div>
    </div>
    {showContact && (
      <div onClick={e => e.stopPropagation()} className="cursor-default">
        <ContactModal
          listingId={listing.id}
          title={listing.title}
          listingPath={fromDealerId ? `/dealers/${fromDealerSlug ?? fromDealerId}/annonces/${listing.id}?vitrine` : `/listings/${listing.slug || listing.id}`}
          logoUrl={dealerLogoUrl}
          brandPrimary={accentColor}
          cardRad={cardRadius ?? 0}
          brandCta={accentColor}
          brandCtaKind={accentKind === 'ghost' ? 'ghost' : accentKind === 'modern' ? 'modern' : 'solid'}
          brandCtaRadius={accentRadius ?? undefined}
          brandCtaTextColor={accentTextColor ?? '#ffffff'}
          brandCtaHover={accentHover ?? undefined}
          onClose={() => setShowContact(false)}
        />
      </div>
    )}
    </>
  );
}
