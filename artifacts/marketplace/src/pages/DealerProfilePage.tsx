/**
 * DealerProfilePage — the standard AutoMoto-branded profile shown at /dealers/:id
 * on the marketplace. Design is controlled by the platform (not the dealer).
 * Dealers customise their fully-branded storefront (DealerPage) which will eventually
 * live on their own domain only.
 */
import React, { useState } from 'react';
import { useParams, Link } from 'wouter';
import { useQuery } from '@tanstack/react-query';
import {
  useGetDealer, useGetDealerListings, useGetDealerStats,
  customFetch, useStartConversation,
} from '@workspace/api-client-react';
import ListingCard from '@/components/ListingCard';
import SeoHead from '@/components/SeoHead';
import {
  MapPin, Phone, Mail, Car, Star, MessageCircle,
  ShieldCheck, AlertTriangle, Calendar, ChevronRight, KeyRound,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';

function StarRating({ value, max = 5 }: { value: number; max?: number }) {
  return (
    <span className="flex items-center gap-0.5">
      {Array.from({ length: max }, (_, i) => (
        <Star
          key={i}
          className={`w-4 h-4 ${i < Math.round(value) ? 'fill-amber-400 text-amber-400' : 'text-border'}`}
        />
      ))}
    </span>
  );
}

const ALL_TABS = ['annonces', 'location', 'apropos', 'avis', 'contact'] as const;
type Tab = typeof ALL_TABS[number];
const TAB_LABELS: Record<Tab, string> = {
  annonces: 'Annonces',
  location: 'Véhicules à louer',
  apropos: 'À propos',
  avis: 'Avis',
  contact: 'Contact',
};

export default function DealerProfilePage() {
  const { id } = useParams<{ id: string }>();
  // Support slug-based URLs: if id is not a pure integer, resolve via API first
  const numericId = Number(id);
  const isSlug = isNaN(numericId) || String(numericId) !== id;
  const { data: slugDealer } = useQuery({
    queryKey: ['dealer-by-slug', id],
    queryFn: () => customFetch<any>(`/api/dealers/${id}`),
    enabled: isSlug,
  });
  const dealerId = isSlug ? (slugDealer?.id ?? 0) : numericId;
  const { user } = useAuth();
  const startConversation = useStartConversation();
  const [tab, setTab] = useState<Tab>('annonces');
  const [contactLoading, setContactLoading] = useState(false);

  const { data: dealer, isLoading: dealerLoading, isError: dealerError } =
    useGetDealer(dealerId, { query: { enabled: !!dealerId } } as any);

  const { data: listingsData } =
    useGetDealerListings(dealerId, { query: { enabled: !!dealerId } } as any);

  const { data: stats } =
    useGetDealerStats(dealerId, { query: { enabled: !!dealerId && !!user } } as any);

  const { data: reviewsData } = useQuery({
    queryKey: ['dealerReviews', dealerId],
    queryFn: () => customFetch<any>(`/api/dealers/${dealerId}/reviews`),
    enabled: !!dealerId,
  });

  /* ── loading state ── */
  if (dealerLoading) {
    return (
      <div className="animate-pulse space-y-4 container mx-auto px-4 py-8 max-w-5xl">
        <div className="h-52 rounded-2xl bg-muted" />
        <div className="h-8 w-48 rounded bg-muted" />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[1,2,3,4].map(i => <div key={i} className="h-44 rounded-xl bg-muted" />)}
        </div>
      </div>
    );
  }

  if (dealerError || !dealer) {
    return (
      <div className="container mx-auto px-4 py-20 text-center max-w-md">
        <div className="w-14 h-14 rounded-2xl bg-destructive/10 flex items-center justify-center mx-auto mb-4">
          <AlertTriangle className="w-7 h-7 text-destructive" />
        </div>
        <p className="font-semibold">Concessionnaire introuvable.</p>
        <p className="text-sm text-muted-foreground mt-1">Vérifiez le lien ou revenez à la liste.</p>
        <Link href="/dealers">
          <Button variant="outline" className="mt-6">Voir tous les concessionnaires</Button>
        </Link>
      </div>
    );
  }

  const d = dealer as any;
  const logoUrl = d.logoUrl
    || `https://ui-avatars.com/api/?name=${encodeURIComponent(d.name)}&background=1a3a2a&color=fff&size=200`;
  const coverUrl = d.coverUrl || null;
  const isApproved = d.status === 'approved';
  const isPremium  = d.plan   === 'premium';
  const listings   = (listingsData as any)?.items ?? (Array.isArray(listingsData) ? listingsData : []);
  const reviews    = (reviewsData as any)?.items ?? [];
  const reviewCount = (d.reviewCount as number) ?? (reviewsData as any)?.reviewCount ?? 0;
  const avgRating   = d.avgRating != null ? Number(d.avgRating) : null;
  const liveCount   = (stats as any)?.liveListings ?? listings.length;
  const memberSince = d.createdAt
    ? new Date(d.createdAt).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })
    : null;

  const isOwnDealer = !!user && user.id === d.userId;

  // Rental listings — shown on the Location tab
  const rentalListings = listings.filter(
    (l: any) => l.listingType === 'rental' || l.listingType === 'both',
  );

  // Tabs visible to visitors — Location only when hasLocation module is on
  const visibleTabs = ALL_TABS.filter(t => t !== 'location' || !!d.hasLocation);

  const handleContact = async () => {
    if (!user) { window.location.href = '/login'; return; }
    setContactLoading(true);
    try {
      await startConversation.mutateAsync({ receiverId: d.userId, dealerId } as any);
    } finally {
      setContactLoading(false);
    }
  };

  return (
    <>
      <SeoHead
        title={`${d.name} — Concessionnaire sur AutoMoto`}
        description={d.description?.slice(0, 155) ?? `Découvrez les véhicules de ${d.name} sur AutoMoto.`}
      />

      {/* ── Hero ── */}
      <div className="relative w-full h-48 sm:h-64 bg-gradient-to-br from-emerald-950 to-slate-900 overflow-hidden">
        {coverUrl && (
          <img src={coverUrl} alt="" className="absolute inset-0 w-full h-full object-cover" />
        )}
        {/* bottom gradient for readability */}
        <div className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-black/70 to-transparent" />

        {/* Badges */}
        {isPremium && (
          <div className="absolute top-4 left-4 bg-white/15 backdrop-blur-sm text-white text-xs font-semibold px-2.5 py-1 rounded-full border border-white/20">
            Premium
          </div>
        )}
        {d.hasLocation && (
          <div className="absolute top-4 right-4 bg-blue-500/80 backdrop-blur-sm text-white text-xs font-semibold px-2.5 py-1 rounded-full border border-blue-400/40 flex items-center gap-1">
            <KeyRound className="w-3 h-3" /> Location disponible
          </div>
        )}

        {/* Dealer identity strip at bottom of cover */}
        <div className="absolute bottom-0 inset-x-0 px-4 sm:px-6 pb-4 flex items-end gap-4">
          <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl border-2 border-white bg-background overflow-hidden shadow-lg flex-shrink-0 mb-1">
            <img src={logoUrl} alt={d.name} className="w-full h-full object-cover" />
          </div>
          <div className="pb-0.5">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-white font-bold text-lg sm:text-xl leading-tight drop-shadow">
                {d.name}
              </h1>
              {isApproved && (
                <ShieldCheck className="w-5 h-5 text-emerald-400 drop-shadow flex-shrink-0" />
              )}
            </div>
            {d.city && (
              <p className="text-white/70 text-sm flex items-center gap-1 mt-0.5">
                <MapPin className="w-3.5 h-3.5" />{d.city}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* ── Quick stats bar ── */}
      <div className="bg-card border-b border-border">
        <div className="container mx-auto px-4 sm:px-6">
          <div className="flex items-center gap-6 py-3 overflow-x-auto text-sm text-muted-foreground">
            {liveCount > 0 && (
              <span className="flex items-center gap-1.5 flex-shrink-0">
                <Car className="w-4 h-4" />
                <strong className="text-foreground">{liveCount}</strong> véhicule{liveCount > 1 ? 's' : ''}
              </span>
            )}
            {d.hasLocation && rentalListings.length > 0 && (
              <span className="flex items-center gap-1.5 flex-shrink-0 text-blue-600">
                <KeyRound className="w-4 h-4" />
                <strong>{rentalListings.length}</strong> véhicule{rentalListings.length > 1 ? 's' : ''} à louer
              </span>
            )}
            {avgRating !== null && reviewCount > 0 && (
              <span className="flex items-center gap-1.5 flex-shrink-0">
                <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
                <strong className="text-foreground">{avgRating.toFixed(1)}</strong>
                <span>({reviewCount} avis)</span>
              </span>
            )}
            {memberSince && (
              <span className="flex items-center gap-1.5 flex-shrink-0">
                <Calendar className="w-4 h-4" />
                Membre depuis {memberSince}
              </span>
            )}
            {isOwnDealer && (
              <Link href="/dealer/dashboard" className="ml-auto flex-shrink-0">
                <span className="text-xs text-primary font-medium hover:underline">
                  Gérer ma vitrine →
                </span>
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* ── Tab bar ── */}
      <div className="sticky top-0 z-20 bg-background border-b border-border shadow-sm">
        <div className="container mx-auto px-4 sm:px-6">
          <div className="flex gap-1 overflow-x-auto">
            {visibleTabs.map(t => {
              const count = t === 'annonces' ? liveCount : t === 'avis' ? reviewCount : t === 'location' ? rentalListings.length : undefined;
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTab(t)}
                  className={`flex items-center gap-1.5 px-4 py-3.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap focus:outline-none ${
                    tab === t
                      ? t === 'location' ? 'border-blue-500 text-blue-600' : 'border-primary text-primary'
                      : 'border-transparent text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {t === 'location' && <KeyRound className="w-3.5 h-3.5" />}
                  {TAB_LABELS[t]}
                  {count !== undefined && count > 0 && (
                    <span className={`text-xs px-1.5 py-px rounded-full font-semibold ${
                      tab === t
                        ? t === 'location' ? 'bg-blue-100 text-blue-600' : 'bg-primary/10 text-primary'
                        : 'bg-muted text-muted-foreground'
                    }`}>{count}</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* ── Page body ── */}
      <div className="container mx-auto px-4 sm:px-6 py-8">

        {/* Annonces tab */}
        {tab === 'annonces' && (
          <div>
            {listings.length === 0 ? (
              <div className="text-center py-20 bg-muted/30 rounded-2xl border border-border">
                <Car className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
                <p className="text-muted-foreground">Aucune annonce active pour le moment.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {listings.map((l: any) => (
                  <ListingCard
                    key={l.id}
                    listing={l}
                    fromDealerId={dealerId}
                    hideSave={false}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* Location (rental) tab */}
        {tab === 'location' && d.hasLocation && (
          <div className="space-y-6">
            {/* Header */}
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold flex items-center gap-2">
                  <KeyRound className="w-5 h-5 text-blue-500" />
                  Véhicules disponibles à la location
                </h2>
                <p className="text-sm text-muted-foreground mt-0.5">
                  Tarifs à la journée — contactez le concessionnaire pour disponibilités et réservation.
                </p>
              </div>
              <button
                type="button"
                onClick={handleContact}
                disabled={contactLoading}
                className="flex-shrink-0 flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-xl transition-colors"
              >
                <MessageCircle className="w-4 h-4" />
                Nous contacter
              </button>
            </div>

            {rentalListings.length === 0 ? (
              <div className="text-center py-20 bg-blue-50 rounded-2xl border border-blue-100">
                <KeyRound className="w-10 h-10 text-blue-300 mx-auto mb-3" />
                <p className="font-medium text-blue-700">Aucun véhicule de location affiché pour l'instant.</p>
                <p className="text-sm text-blue-500 mt-1">Revenez bientôt ou contactez-nous directement.</p>
              </div>
            ) : (
              <>
                {/* Rental grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {rentalListings.map((l: any) => (
                    <div key={l.id} className="bg-card border border-border rounded-2xl overflow-hidden shadow-sm hover:shadow-md transition-shadow group">
                      {/* Photo */}
                      <div className="relative aspect-[4/3] bg-muted overflow-hidden">
                        {l.images?.[0] ? (
                          <img src={l.images[0]} alt={l.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center">
                            <Car className="w-10 h-10 text-muted-foreground/40" />
                          </div>
                        )}
                        <div className="absolute top-2 left-2 bg-blue-600 text-white text-xs font-bold px-2 py-0.5 rounded-full flex items-center gap-1">
                          <KeyRound className="w-3 h-3" /> Location
                        </div>
                      </div>

                      {/* Info */}
                      <div className="p-4 space-y-3">
                        <div>
                          <p className="font-semibold text-sm leading-tight line-clamp-2">{l.title}</p>
                          {(l.make || l.year) && (
                            <p className="text-xs text-muted-foreground mt-0.5">
                              {[l.make, l.model, l.year].filter(Boolean).join(' · ')}
                            </p>
                          )}
                        </div>

                        {/* Specs row */}
                        <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                          {l.fuelType && <span className="capitalize">{l.fuelType}</span>}
                          {l.transmission && <span className="capitalize">{l.transmission}</span>}
                          {l.mileage != null && (
                            <span>{l.mileage.toLocaleString('fr-FR')} km</span>
                          )}
                        </div>

                        {/* Daily rate */}
                        <div className="flex items-end justify-between gap-2">
                          <div>
                            {l.dailyRate != null ? (
                              <>
                                <p className="text-xl font-bold text-blue-600">
                                  {l.dailyRate.toLocaleString('fr-FR')} <span className="text-sm font-semibold">FCFA</span>
                                </p>
                                <p className="text-xs text-muted-foreground">par jour</p>
                              </>
                            ) : l.price != null ? (
                              <>
                                <p className="text-lg font-bold">
                                  {l.price.toLocaleString('fr-FR')} <span className="text-sm">FCFA</span>
                                </p>
                                <p className="text-xs text-muted-foreground">nous contacter</p>
                              </>
                            ) : null}
                          </div>
                          <Link href={`/listings/${l.id}`}>
                            <button
                              type="button"
                              className="flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-800 transition-colors"
                            >
                              Voir <ChevronRight className="w-3.5 h-3.5" />
                            </button>
                          </Link>
                        </div>
                        {/* Rental conditions badges */}
                        {(() => {
                          const ams: string[] = (() => { try { return l.rentalAmenities ? JSON.parse(l.rentalAmenities) : []; } catch { return []; } })();
                          const LABELS: Record<string,string> = { ac:'Clim', gps:'GPS', driver:'Chauffeur', baby_seat:'Siège bébé', wifi:'Wi-Fi', insurance:'Assurance', fuel:'Carburant', unlimited_km:'Km illimité', bluetooth:'Bluetooth', roadside:'Assistance', dash_cam:'Dashcam', roof_rack:'Galerie' };
                          if (l.withDriver !== 'true' && ams.length === 0 && !l.rentalMinDays && !l.rentalDeposit) return null;
                          return (
                            <div className="flex flex-wrap gap-1 pt-2 border-t border-border/40">
                              {l.withDriver === 'true' && <span className="text-[10px] bg-violet-100 text-violet-700 rounded px-1.5 py-0.5 font-medium">👤 Avec chauffeur</span>}
                              {l.rentalMinDays != null && <span className="text-[10px] bg-muted text-muted-foreground rounded px-1.5 py-0.5">{l.rentalMinDays}j min</span>}
                              {l.rentalDeposit != null && <span className="text-[10px] bg-muted text-muted-foreground rounded px-1.5 py-0.5">Caution {l.rentalDeposit.toLocaleString('fr-FR')} F</span>}
                              {ams.slice(0, 3).map((k: string) => LABELS[k] ? <span key={k} className="text-[10px] bg-blue-50 text-blue-700 rounded px-1.5 py-0.5">{LABELS[k]}</span> : null)}
                              {ams.length > 3 && <span className="text-[10px] text-muted-foreground">+{ams.length - 3}</span>}
                            </div>
                          );
                        })()}
                      </div>
                    </div>
                  ))}
                </div>

                {/* CTA banner */}
                <div className="mt-6 bg-gradient-to-r from-blue-600 to-blue-500 rounded-2xl p-6 flex flex-col sm:flex-row items-center justify-between gap-4">
                  <div className="text-white">
                    <p className="font-bold text-base">Besoin d'un véhicule de location ?</p>
                    <p className="text-blue-100 text-sm mt-0.5">Contactez {d.name} pour vérifier les disponibilités et réserver.</p>
                  </div>
                  <button
                    type="button"
                    onClick={handleContact}
                    disabled={contactLoading}
                    className="flex-shrink-0 flex items-center gap-2 px-5 py-2.5 bg-white text-blue-600 font-semibold text-sm rounded-xl hover:bg-blue-50 transition-colors"
                  >
                    <MessageCircle className="w-4 h-4" />
                    Contacter le concessionnaire
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {/* À propos tab */}
        {tab === 'apropos' && (
          <div className="max-w-2xl space-y-6">
            {d.description ? (
              <div className="prose prose-sm max-w-none text-foreground leading-relaxed whitespace-pre-line">
                {d.description}
              </div>
            ) : (
              <p className="text-muted-foreground italic">Aucune description disponible.</p>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {d.phone && (
                <a href={`tel:${d.phone}`} className="flex items-center gap-3 p-4 bg-card border border-border rounded-xl hover:bg-muted transition-colors">
                  <Phone className="w-5 h-5 text-muted-foreground flex-shrink-0" />
                  <div><p className="text-xs text-muted-foreground">Téléphone</p><p className="font-medium">{d.phone}</p></div>
                </a>
              )}
              {d.email && (
                <a href={`mailto:${d.email}`} className="flex items-center gap-3 p-4 bg-card border border-border rounded-xl hover:bg-muted transition-colors">
                  <Mail className="w-5 h-5 text-muted-foreground flex-shrink-0" />
                  <div><p className="text-xs text-muted-foreground">Email</p><p className="font-medium truncate">{d.email}</p></div>
                </a>
              )}
              {(d.address || d.city) && (
                <div className="flex items-center gap-3 p-4 bg-card border border-border rounded-xl sm:col-span-2">
                  <MapPin className="w-5 h-5 text-muted-foreground flex-shrink-0" />
                  <div><p className="text-xs text-muted-foreground">Adresse</p><p className="font-medium">{[d.address, d.city].filter(Boolean).join(', ')}</p></div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Avis tab */}
        {tab === 'avis' && (
          <div className="max-w-2xl space-y-4">
            {avgRating !== null && reviewCount > 0 && (
              <div className="flex items-center gap-3 p-4 bg-card border border-border rounded-xl">
                <p className="text-4xl font-bold">{avgRating.toFixed(1)}</p>
                <div>
                  <StarRating value={avgRating} />
                  <p className="text-sm text-muted-foreground mt-0.5">{reviewCount} avis</p>
                </div>
              </div>
            )}
            {reviews.length === 0 ? (
              <div className="text-center py-16 bg-muted/30 rounded-2xl border border-border">
                <Star className="w-8 h-8 text-muted-foreground mx-auto mb-2" />
                <p className="text-muted-foreground">Aucun avis pour le moment.</p>
              </div>
            ) : (
              reviews.map((r: any) => (
                <div key={r.id} className="bg-card border border-border rounded-xl p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-medium text-sm">{r.authorName ?? 'Anonyme'}</p>
                    <StarRating value={r.rating} />
                  </div>
                  {r.comment && <p className="text-sm text-muted-foreground leading-relaxed">{r.comment}</p>}
                  <p className="text-xs text-muted-foreground">
                    {new Date(r.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}
                  </p>
                </div>
              ))
            )}
          </div>
        )}

        {/* Contact tab */}
        {tab === 'contact' && (
          <div className="max-w-xl space-y-4">
            {d.phone && (
              <a href={`tel:${d.phone}`} className="flex items-center gap-4 p-4 bg-card border border-border rounded-xl hover:bg-muted transition-colors group">
                <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center flex-shrink-0">
                  <Phone className="w-5 h-5 text-primary" />
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Téléphone</p>
                  <p className="font-semibold group-hover:text-primary transition-colors">{d.phone}</p>
                </div>
              </a>
            )}
            {d.email && (
              <a href={`mailto:${d.email}`} className="flex items-center gap-4 p-4 bg-card border border-border rounded-xl hover:bg-muted transition-colors group">
                <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center flex-shrink-0">
                  <Mail className="w-5 h-5 text-primary" />
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Email</p>
                  <p className="font-semibold group-hover:text-primary transition-colors">{d.email}</p>
                </div>
              </a>
            )}
            {(d.address || d.city) && (
              <div className="flex items-center gap-4 p-4 bg-card border border-border rounded-xl">
                <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center flex-shrink-0">
                  <MapPin className="w-5 h-5 text-primary" />
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Adresse</p>
                  <p className="font-semibold">{[d.address, d.city].filter(Boolean).join(', ')}</p>
                </div>
              </div>
            )}
            {(d.address || d.city) && (
              <iframe
                title="Localisation"
                className="w-full h-52 rounded-xl border border-border"
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
                src={`https://maps.google.com/maps?q=${encodeURIComponent([d.address, d.city].filter(Boolean).join(', '))}&output=embed`}
              />
            )}
            {!isOwnDealer && (
              <button
                type="button"
                onClick={handleContact}
                disabled={contactLoading}
                className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-primary text-primary-foreground font-semibold rounded-xl hover:bg-primary/90 transition-colors"
              >
                <MessageCircle className="w-4 h-4" />
                Envoyer un message
              </button>
            )}
          </div>
        )}
      </div>
    </>
  );
}
