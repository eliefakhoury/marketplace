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
  ShieldCheck, AlertTriangle, Calendar, ChevronRight,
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

const TABS = ['annonces', 'apropos', 'avis', 'contact'] as const;
type Tab = typeof TABS[number];
const TAB_LABELS: Record<Tab, string> = {
  annonces: 'Annonces',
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
            {TABS.map(t => {
              const count = t === 'annonces' ? liveCount : t === 'avis' ? reviewCount : undefined;
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTab(t)}
                  className={`flex items-center gap-1.5 px-4 py-3.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap focus:outline-none ${
                    tab === t
                      ? 'border-primary text-primary'
                      : 'border-transparent text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {TAB_LABELS[t]}
                  {count !== undefined && count > 0 && (
                    <span className={`text-xs px-1.5 py-px rounded-full font-semibold ${
                      tab === t ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground'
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

        {/* À propos tab */}
        {tab === 'apropos' && (
          <div className="max-w-2xl space-y-6">
            {d.description ? (
              <div className="prose prose-sm max-w-none text-foreground leading-relaxed whitespace-pre-line">
                {d.description}
              </div>
            ) : (
              <p className="text-muted-foreground italic">Ce concessionnaire n'a pas encore ajouté de description.</p>
            )}

            {/* Contact info cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              {d.phone && (
                <a href={`tel:${d.phone}`}
                  className="flex items-center gap-3 p-4 rounded-xl border border-border hover:border-primary/40 hover:bg-primary/5 transition-colors">
                  <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
                    <Phone className="w-4 h-4 text-primary" />
                  </div>
                  <span className="font-medium text-sm">{d.phone}</span>
                </a>
              )}
              {d.email && (
                <a href={`mailto:${d.email}`}
                  className="flex items-center gap-3 p-4 rounded-xl border border-border hover:border-primary/40 hover:bg-primary/5 transition-colors">
                  <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
                    <Mail className="w-4 h-4 text-primary" />
                  </div>
                  <span className="font-medium text-sm truncate">{d.email}</span>
                </a>
              )}
              {d.address && (
                <div className="flex items-center gap-3 p-4 rounded-xl border border-border sm:col-span-2">
                  <div className="w-9 h-9 rounded-lg bg-muted flex items-center justify-center flex-shrink-0">
                    <MapPin className="w-4 h-4 text-muted-foreground" />
                  </div>
                  <span className="text-sm text-muted-foreground">{d.address}</span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Avis tab */}
        {tab === 'avis' && (
          <div className="max-w-2xl space-y-5">
            {/* Rating summary */}
            {avgRating !== null && reviewCount > 0 && (
              <div className="flex items-center gap-4 p-5 rounded-2xl bg-card border border-border">
                <div className="text-center">
                  <div className="text-4xl font-bold text-foreground">{avgRating.toFixed(1)}</div>
                  <StarRating value={avgRating} />
                  <div className="text-xs text-muted-foreground mt-1">{reviewCount} avis</div>
                </div>
              </div>
            )}

            {reviews.length === 0 ? (
              <div className="text-center py-16 bg-muted/30 rounded-2xl border border-border">
                <Star className="w-8 h-8 text-muted-foreground mx-auto mb-2" />
                <p className="text-muted-foreground">Aucun avis pour le moment.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {reviews.map((r: any) => (
                  <div key={r.id} className="p-4 rounded-xl bg-card border border-border">
                    <div className="flex items-center justify-between mb-2">
                      <StarRating value={r.rating} />
                      <span className="text-xs text-muted-foreground">
                        {new Date(r.createdAt).toLocaleDateString('fr-FR')}
                      </span>
                    </div>
                    {r.comment && (
                      <p className="text-sm text-foreground leading-relaxed">{r.comment}</p>
                    )}
                    {r.authorName && (
                      <p className="text-xs text-muted-foreground mt-2 font-medium">— {r.authorName}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Contact tab */}
        {tab === 'contact' && (
          <div className="space-y-4">
            {d.phone && (
              <a href={`tel:${d.phone}`}
                className="flex items-center gap-4 p-5 rounded-2xl bg-card border border-border hover:border-primary/40 hover:shadow-sm transition-all">
                <div className="w-11 h-11 rounded-xl bg-primary/10 flex items-center justify-center flex-shrink-0">
                  <Phone className="w-5 h-5 text-primary" />
                </div>
                <div>
                  <p className="text-xs text-muted-foreground mb-0.5">Téléphone</p>
                  <p className="font-semibold">{d.phone}</p>
                </div>
                <ChevronRight className="w-4 h-4 text-muted-foreground ml-auto" />
              </a>
            )}
            {d.email && (
              <a href={`mailto:${d.email}`}
                className="flex items-center gap-4 p-5 rounded-2xl bg-card border border-border hover:border-primary/40 hover:shadow-sm transition-all">
                <div className="w-11 h-11 rounded-xl bg-primary/10 flex items-center justify-center flex-shrink-0">
                  <Mail className="w-5 h-5 text-primary" />
                </div>
                <div>
                  <p className="text-xs text-muted-foreground mb-0.5">Email</p>
                  <p className="font-semibold truncate">{d.email}</p>
                </div>
                <ChevronRight className="w-4 h-4 text-muted-foreground ml-auto" />
              </a>
            )}
            {d.address && (
              <div className="flex items-center gap-4 p-5 rounded-2xl bg-card border border-border">
                <div className="w-11 h-11 rounded-xl bg-muted flex items-center justify-center flex-shrink-0">
                  <MapPin className="w-5 h-5 text-muted-foreground" />
                </div>
                <div>
                  <p className="text-xs text-muted-foreground mb-0.5">Adresse</p>
                  <p className="font-medium text-sm">{d.address}</p>
                </div>
              </div>
            )}
            {(d.address || d.city) && (() => {
              const q = encodeURIComponent([d.address, d.city].filter(Boolean).join(', '));
              return (
                <div className="rounded-2xl overflow-hidden border border-border h-48">
                  <iframe
                    title="Localisation"
                    src={`https://maps.google.com/maps?q=${q}&output=embed`}
                    className="w-full h-full border-0"
                    loading="lazy"
                    allowFullScreen
                  />
                </div>
              );
            })()}

            {/* Message button */}
            {!isOwnDealer && (
              <Button
                className="w-full gap-2 mt-2"
                onClick={handleContact}
                disabled={contactLoading}
              >
                <MessageCircle className="w-4 h-4" />
                Envoyer un message
              </Button>
            )}
          </div>
        )}
      </div>
    </>
  );
}
