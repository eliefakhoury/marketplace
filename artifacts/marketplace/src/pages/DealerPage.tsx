import React from 'react';
import { useParams } from 'wouter';
import { useGetDealer, useGetDealerListings, useGetDealerStats } from '@workspace/api-client-react';
import ListingCard from '@/components/ListingCard';
import { AlertTriangle, MapPin, Phone, Mail, CheckCircle, BarChart2 } from 'lucide-react';

export default function DealerPage() {
  const { id } = useParams<{ id: string }>();
  const dealerId = Number(id);
  const { data: dealer, isLoading: dealerLoading, isError: dealerError } = useGetDealer(dealerId);
  const { data: listings, isLoading: listingsLoading, isError: listingsError } = useGetDealerListings(dealerId, {});
  const { data: stats } = useGetDealerStats(dealerId, { query: { enabled: !!dealerId } });

  if (dealerLoading) {
    return (
      <div className="container mx-auto px-4 py-8 space-y-6">
        <div className="h-52 rounded-2xl bg-muted animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-6">
          {[1,2,3,4].map(i => <div key={i} className="h-72 rounded-xl bg-muted animate-pulse" />)}
        </div>
      </div>
    );
  }

  if (dealerError) {
    return (
      <div className="container mx-auto px-4 py-16 text-center">
        <div className="w-14 h-14 rounded-2xl bg-destructive/10 flex items-center justify-center mx-auto mb-4">
          <AlertTriangle className="w-7 h-7 text-destructive" />
        </div>
        <p className="font-semibold text-gray-900">Impossible de charger ce concessionnaire.</p>
        <p className="text-sm text-muted-foreground mt-1">Vérifiez votre connexion et réessayez.</p>
      </div>
    );
  }

  if (!dealer) {
    return <div className="container mx-auto px-4 py-8 text-center text-muted-foreground">Concessionnaire introuvable.</div>;
  }

  const d = dealer as any;

  return (
    <div className="min-h-screen bg-background">

      {/* ── Cover + logo hero ── */}
      <div className="relative h-52 sm:h-64 bg-gradient-to-br from-slate-700 to-slate-900 overflow-hidden">
        {d.coverUrl && (
          <img src={d.coverUrl} alt="Couverture" className="w-full h-full object-cover" />
        )}
        {/* Gradient overlay for readability */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent" />
      </div>

      <div className="max-w-[1200px] mx-auto px-4 sm:px-6">

        {/* ── Logo + name row ── */}
        <div className="flex items-end gap-4 sm:gap-6 -mt-12 mb-6">
          <div className="w-24 h-24 rounded-2xl border-4 border-white shadow-lg bg-primary overflow-hidden flex-shrink-0 flex items-center justify-center text-primary-foreground font-bold text-2xl">
            {d.logoUrl
              ? <img src={d.logoUrl} alt={d.name} className="w-full h-full object-cover" />
              : d.name?.split(' ').map((w: string) => w[0]).join('').toUpperCase().slice(0, 2)
            }
          </div>
          <div className="pb-1 min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-2xl font-bold text-foreground truncate">{d.name}</h1>
              {d.status === 'approved' && (
                <span className="flex items-center gap-1 text-xs font-medium text-green-700 bg-green-100 px-2 py-0.5 rounded-full flex-shrink-0">
                  <CheckCircle className="w-3 h-3" />Vérifié
                </span>
              )}
              {d.plan === 'premium' && (
                <span className="text-xs font-semibold text-accent bg-accent/10 px-2 py-0.5 rounded-full flex-shrink-0">Premium</span>
              )}
            </div>
            {d.city && (
              <p className="text-sm text-muted-foreground flex items-center gap-1 mt-0.5">
                <MapPin className="w-3 h-3" />{d.city}
              </p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-10">

          {/* ── Left: info card ── */}
          <div className="lg:col-span-1 space-y-4">

            {/* Stats */}
            {stats && (
              <div className="bg-card border border-border rounded-2xl p-4 grid grid-cols-2 gap-3">
                <div className="text-center">
                  <p className="text-2xl font-bold text-green-600">{(stats as any).liveListings ?? 0}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">Annonces actives</p>
                </div>
                <div className="text-center">
                  <p className="text-2xl font-bold text-purple-600">{(stats as any).totalViews ?? 0}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">Vues totales</p>
                </div>
              </div>
            )}

            {/* Description */}
            {d.description && (
              <div className="bg-card border border-border rounded-2xl p-4">
                <p className="text-sm text-gray-700 leading-relaxed">{d.description}</p>
              </div>
            )}

            {/* Contact */}
            {(d.phone || d.email || d.address) && (
              <div className="bg-card border border-border rounded-2xl p-4 space-y-3">
                <h3 className="font-semibold text-sm text-foreground">Contact</h3>
                {d.phone && (
                  <a href={`tel:${d.phone}`} className="flex items-center gap-2.5 text-sm text-foreground hover:text-accent transition-colors">
                    <Phone className="w-4 h-4 text-muted-foreground flex-shrink-0" />
                    {d.phone}
                  </a>
                )}
                {d.email && (
                  <a href={`mailto:${d.email}`} className="flex items-center gap-2.5 text-sm text-foreground hover:text-accent transition-colors">
                    <Mail className="w-4 h-4 text-muted-foreground flex-shrink-0" />
                    {d.email}
                  </a>
                )}
                {d.address && (
                  <div className="flex items-start gap-2.5 text-sm text-muted-foreground">
                    <MapPin className="w-4 h-4 flex-shrink-0 mt-0.5" />
                    <span>{d.address}{d.city ? `, ${d.city}` : ''}</span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* ── Right: listings ── */}
          <div className="lg:col-span-2">
            <h2 className="text-xl font-bold mb-4 flex items-center gap-2">
              <BarChart2 className="w-5 h-5 text-muted-foreground" />
              Annonces de ce professionnel
            </h2>
            {listingsLoading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {[1,2,3,4].map(i => <div key={i} className="h-72 rounded-xl bg-muted animate-pulse" />)}
              </div>
            ) : listingsError ? (
              <div className="text-center py-10 text-muted-foreground">
                <p className="text-sm">Impossible de charger les annonces de ce concessionnaire.</p>
              </div>
            ) : listings && listings.items.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {listings.items.map(listing => <ListingCard key={listing.id} listing={listing} />)}
              </div>
            ) : (
              <div className="text-center py-16 text-muted-foreground bg-muted/30 rounded-2xl">
                <p className="text-sm italic">Aucune annonce pour ce concessionnaire pour le moment.</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
