import React, { useState, useEffect, useRef } from 'react';
import { useParams } from 'wouter';
import { useGetDealer, useGetDealerListings, useGetDealerStats } from '@workspace/api-client-react';
import ListingCard from '@/components/ListingCard';
import {
  AlertTriangle, MapPin, Phone, Mail, CheckCircle, BarChart2,
  FileText, Car, Info, Clock, ChevronLeft, ChevronRight,
} from 'lucide-react';

// ── Cover carousel ─────────────────────────────────────────────────────────────
function CoverCarousel({ photos }: { photos: string[] }) {
  const [idx, setIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (photos.length <= 1 || paused) return;
    timerRef.current = setInterval(() => setIdx(i => (i + 1) % photos.length), 4000);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [photos.length, paused]);

  if (photos.length === 0) {
    return <div className="w-full h-80 sm:h-[28rem] bg-gradient-to-br from-slate-700 to-slate-900" />;
  }

  return (
    <div
      className="relative w-full h-80 sm:h-[28rem] overflow-hidden group"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      {/* Slides */}
      {photos.map((url, i) => (
        <img
          key={url}
          src={url}
          alt="Couverture"
          className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-700 ${i === idx ? 'opacity-100' : 'opacity-0'}`}
        />
      ))}

      {/* Arrows */}
      {photos.length > 1 && (
        <>
          <button
            type="button"
            onClick={() => setIdx((idx - 1 + photos.length) % photos.length)}
            className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/50 text-white flex items-center justify-center hover:bg-black/75 transition-colors opacity-0 group-hover:opacity-100 z-10"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => setIdx((idx + 1) % photos.length)}
            className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/50 text-white flex items-center justify-center hover:bg-black/75 transition-colors opacity-0 group-hover:opacity-100 z-10"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </>
      )}

      {/* Dots */}
      {photos.length > 1 && (
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex gap-1.5 z-10">
          {photos.map((_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setIdx(i)}
              className={`h-1.5 rounded-full transition-all duration-300 ${i === idx ? 'w-5 bg-white' : 'w-1.5 bg-white/50'}`}
            />
          ))}
        </div>
      )}
    </div>
  );
}

type Tab = 'annonces' | 'apropos' | 'contact';

export default function DealerPage() {
  const { id } = useParams<{ id: string }>();
  const dealerId = Number(id);
  const [tab, setTab] = useState<Tab>('annonces');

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
  const liveCount = (stats as any)?.liveListings ?? 0;
  const totalViews = (stats as any)?.totalViews ?? 0;

  const TABS: { id: Tab; label: string; icon: React.ElementType; count?: number }[] = [
    { id: 'annonces', label: 'Annonces', icon: Car, count: liveCount },
    { id: 'apropos',  label: 'À propos',  icon: Info },
    { id: 'contact',  label: 'Contact',   icon: Phone },
  ];

  // Parse display options (default all visible)
  const disp = (() => {
    const def = { showDescription: true, showPhone: true, showEmail: true, showAddress: true, showOpeningHours: true, showLicense: false };
    try { return (d as any).displayOptions ? { ...def, ...JSON.parse((d as any).displayOptions) } : def; } catch { return def; }
  })();

  return (
    <div className="min-h-screen bg-background">

      {/* ── Cover ── */}
      <CoverCarousel
        photos={
          d.coverPhotos?.length > 0
            ? d.coverPhotos
            : d.coverUrl
            ? [d.coverUrl]
            : []
        }
      />

      {/* ── Identity bar ── */}
      <div className="border-b bg-card">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-5 flex items-center gap-5">
          <div className="w-20 h-20 rounded-2xl border border-border shadow-sm bg-primary overflow-hidden flex-shrink-0 flex items-center justify-center text-primary-foreground font-bold text-xl">
            {d.logoUrl
              ? <img src={d.logoUrl} alt={d.name} className="w-full h-full object-cover" />
              : d.name?.split(' ').map((w: string) => w[0]).join('').toUpperCase().slice(0, 2)
            }
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-2xl font-bold text-foreground">{d.name}</h1>
              {d.status === 'approved' && (
                <span className="flex items-center gap-1 text-xs font-medium text-green-700 bg-green-100 px-2 py-0.5 rounded-full">
                  <CheckCircle className="w-3 h-3" />Vérifié
                </span>
              )}
              {d.plan === 'premium' && (
                <span className="text-xs font-semibold text-accent bg-accent/10 px-2 py-0.5 rounded-full">Premium</span>
              )}
            </div>
            {d.city && (
              <p className="text-sm text-muted-foreground flex items-center gap-1.5 mt-1">
                <MapPin className="w-3.5 h-3.5" />{d.city}
              </p>
            )}
          </div>

          {/* Quick stats */}
          <div className="hidden sm:flex items-center gap-6 flex-shrink-0">
            <div className="text-center">
              <p className="text-xl font-bold text-green-600">{liveCount}</p>
              <p className="text-xs text-muted-foreground">Annonces</p>
            </div>
            <div className="w-px h-8 bg-border" />
            <div className="text-center">
              <p className="text-xl font-bold text-purple-600">{totalViews.toLocaleString('fr-FR')}</p>
              <p className="text-xs text-muted-foreground">Vues</p>
            </div>
          </div>
        </div>

        {/* ── Tab bar ── */}
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6">
          <div className="flex gap-0 border-b-0">
            {TABS.map(({ id, label, icon: Icon, count }) => (
              <button
                key={id}
                onClick={() => setTab(id)}
                className={`flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors focus:outline-none ${
                  tab === id
                    ? 'border-accent text-accent'
                    : 'border-transparent text-muted-foreground hover:text-foreground hover:border-border'
                }`}
              >
                <Icon className="w-4 h-4" />
                {label}
                {count !== undefined && count > 0 && (
                  <span className={`text-xs px-1.5 py-0.5 rounded-full font-semibold ${
                    tab === id ? 'bg-accent/10 text-accent' : 'bg-muted text-muted-foreground'
                  }`}>
                    {count}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ── Tab content ── */}
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-8">

        {/* Annonces */}
        {tab === 'annonces' && (
          <>
            {listingsLoading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                {[1,2,3,4].map(i => <div key={i} className="h-72 rounded-xl bg-muted animate-pulse" />)}
              </div>
            ) : listingsError ? (
              <div className="text-center py-10 text-muted-foreground">
                <p className="text-sm">Impossible de charger les annonces.</p>
              </div>
            ) : listings && listings.items.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                {listings.items.map(listing => <ListingCard key={listing.id} listing={listing} />)}
              </div>
            ) : (
              <div className="text-center py-20 text-muted-foreground">
                <Car className="w-10 h-10 mx-auto mb-3 opacity-30" />
                <p className="text-sm italic">Aucune annonce active pour le moment.</p>
              </div>
            )}
          </>
        )}

        {/* À propos */}
        {tab === 'apropos' && (
          <div className="space-y-6">
            {disp.showDescription && d.description ? (
              <div className="bg-card border border-border rounded-2xl p-6">
                <h2 className="font-semibold text-sm text-muted-foreground uppercase tracking-wide mb-3 flex items-center gap-2">
                  <FileText className="w-4 h-4" />Présentation
                </h2>
                <p className="text-gray-700 leading-relaxed">{d.description}</p>
              </div>
            ) : !disp.showDescription ? null : (
              <div className="bg-muted/30 border border-dashed border-border rounded-2xl p-8 text-center text-muted-foreground">
                <Info className="w-8 h-8 mx-auto mb-2 opacity-30" />
                <p className="text-sm">Ce concessionnaire n'a pas encore renseigné sa présentation.</p>
              </div>
            )}

            {/* Stats */}
            {stats && (
              <div className="bg-card border border-border rounded-2xl p-6">
                <h2 className="font-semibold text-sm text-muted-foreground uppercase tracking-wide mb-4 flex items-center gap-2">
                  <BarChart2 className="w-4 h-4" />Statistiques
                </h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                  <div>
                    <p className="text-2xl font-bold text-green-600">{liveCount}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">Annonces actives</p>
                  </div>
                  <div>
                    <p className="text-2xl font-bold text-purple-600">{totalViews.toLocaleString('fr-FR')}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">Vues totales</p>
                  </div>
                  {(stats as any).totalListings > 0 && (
                    <div>
                      <p className="text-2xl font-bold text-blue-600">{(stats as any).totalListings}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">Total annonces</p>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Member since */}
            {d.createdAt && (
              <div className="flex items-center gap-2 text-sm text-muted-foreground px-1">
                <Clock className="w-4 h-4" />
                Membre depuis {new Date(d.createdAt).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}
              </div>
            )}
          </div>
        )}

        {/* Contact */}
        {tab === 'contact' && (
          <div className="space-y-4">
            {((disp.showPhone && d.phone) || (disp.showEmail && d.email) || (disp.showAddress && (d.address || d.city)) || (disp.showOpeningHours && d.openingHours) || (disp.showLicense && d.licenseNumber)) ? (
              <div className="bg-card border border-border rounded-2xl divide-y divide-border overflow-hidden">
                {disp.showPhone && d.phone && (
                  <a href={`tel:${d.phone}`} className="flex items-center gap-4 px-6 py-4 hover:bg-muted/40 transition-colors">
                    <div className="w-9 h-9 rounded-full bg-green-50 flex items-center justify-center flex-shrink-0">
                      <Phone className="w-4 h-4 text-green-600" />
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Téléphone</p>
                      <p className="font-medium text-foreground">{d.phone}</p>
                    </div>
                  </a>
                )}
                {disp.showEmail && d.email && (
                  <a href={`mailto:${d.email}`} className="flex items-center gap-4 px-6 py-4 hover:bg-muted/40 transition-colors">
                    <div className="w-9 h-9 rounded-full bg-blue-50 flex items-center justify-center flex-shrink-0">
                      <Mail className="w-4 h-4 text-blue-600" />
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Email</p>
                      <p className="font-medium text-foreground">{d.email}</p>
                    </div>
                  </a>
                )}
                {disp.showAddress && (d.address || d.city) && (
                  <div className="flex items-center gap-4 px-6 py-4">
                    <div className="w-9 h-9 rounded-full bg-orange-50 flex items-center justify-center flex-shrink-0">
                      <MapPin className="w-4 h-4 text-orange-500" />
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Adresse</p>
                      <p className="font-medium text-foreground">
                        {[d.address, d.city].filter(Boolean).join(', ')}
                      </p>
                    </div>
                  </div>
                )}
                {disp.showOpeningHours && d.openingHours && (() => {
                  let rows: { day: string; open: boolean; from: string; to: string }[] = [];
                  try { rows = JSON.parse(d.openingHours); } catch {}
                  if (!rows.length) return null;
                  return (
                    <div className="px-6 py-4">
                      <div className="flex items-center gap-3 mb-3">
                        <div className="w-9 h-9 rounded-full bg-purple-50 flex items-center justify-center flex-shrink-0">
                          <Clock className="w-4 h-4 text-purple-600" />
                        </div>
                        <p className="text-xs text-muted-foreground">Horaires d'ouverture</p>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-y-1.5 gap-x-6 pl-12">
                        {rows.map(r => (
                          <div key={r.day} className="flex items-center justify-between gap-2 text-sm">
                            <span className="font-medium text-foreground w-8">{r.day}</span>
                            {r.open
                              ? <span className="text-muted-foreground">{r.from} – {r.to}</span>
                              : <span className="text-muted-foreground italic">Fermé</span>
                            }
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })()}
                {disp.showLicense && d.licenseNumber && (
                  <div className="flex items-center gap-4 px-6 py-4">
                    <div className="w-9 h-9 rounded-full bg-gray-100 flex items-center justify-center flex-shrink-0">
                      <FileText className="w-4 h-4 text-gray-500" />
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Numéro de licence</p>
                      <p className="font-medium text-foreground">{d.licenseNumber}</p>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="bg-muted/30 border border-dashed border-border rounded-2xl p-8 text-center text-muted-foreground">
                <Phone className="w-8 h-8 mx-auto mb-2 opacity-30" />
                <p className="text-sm">Aucune information de contact renseignée.</p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
