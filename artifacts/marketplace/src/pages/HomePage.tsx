import React, { useState, useEffect } from 'react';
import { useLocation } from 'wouter';
import SeoHead from '@/components/SeoHead';
import { useGetFeaturedListings, useGetListingsSummary, useGetRecentListings, useGetFeaturedDealers } from '@workspace/api-client-react';
import ListingCard from '@/components/ListingCard';
import DealerCard from '@/components/DealerCard';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Search, CarFront, Truck, Bike, Zap, BookOpen } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';

// ── Recently Viewed ───────────────────────────────────────────────────────────
function RecentlyViewedSection() {
  const [listings, setListings] = React.useState<any[]>([]);
  useEffect(() => {
    try {
      const ids: number[] = JSON.parse(localStorage.getItem('recently_viewed_listings') ?? '[]');
      if (ids.length === 0) return;
      fetch(`/api/listings/batch?ids=${ids.join(',')}`)
        .then(r => r.json())
        .then(data => { if (Array.isArray(data) && data.length > 0) setListings(data); })
        .catch(() => {});
    } catch {}
  }, []);
  if (listings.length === 0) return null;
  return (
    <section className="py-10 sm:py-14 container mx-auto px-4">
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-end mb-6 gap-3">
        <div>
          <h2 className="text-2xl font-bold text-foreground mb-1">Récemment consultés</h2>
          <p className="text-muted-foreground text-sm">Les annonces que vous avez parcourues</p>
        </div>
      </div>
      <div className="flex gap-5 overflow-x-auto pb-4 snap-x hide-scrollbar">
        {listings.map(listing => (
          <div key={listing.id} className="min-w-[260px] sm:min-w-[300px] snap-start flex-shrink-0">
            <ListingCard listing={listing} />
          </div>
        ))}
      </div>
    </section>
  );
}

// ── Personalized Recommendations ──────────────────────────────────────────────
type RecommendedData = {
  listings: any[];
  reason: 'based_on_saves' | 'by_location' | 'recent';
  city?: string;
};

function PersonalizedSection() {
  const { isAuthenticated } = useAuth();
  const [, setLocation] = useLocation();
  const [data, setData] = React.useState<RecommendedData | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);

  useEffect(() => {
    if (!isAuthenticated) {
      setIsLoading(false);
      return;
    }
    const token = localStorage.getItem('automoto_token');
    fetch('/api/listings/recommended', {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then(r => r.ok ? r.json() : null)
      .then(d => {
        if (d && Array.isArray(d.listings) && d.listings.length > 0) setData(d);
        setIsLoading(false);
      })
      .catch(() => setIsLoading(false));
  }, [isAuthenticated]);

  if (!isAuthenticated) return null;

  const reasonLabel = data
    ? data.reason === 'based_on_saves'
      ? '✨ Basé sur vos favoris'
      : data.reason === 'by_location'
      ? `📍 Près de vous à ${data.city ?? ''}`
      : '🆕 Nouvelles annonces'
    : '';

  if (!isLoading && (!data || data.listings.length === 0)) return null;

  return (
    <section className="py-10 sm:py-14 container mx-auto px-4">
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-end mb-6 gap-3">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="text-xs font-bold uppercase tracking-widest text-accent">Pour vous ✨</span>
          </div>
          <h2 className="text-2xl font-bold text-foreground mb-1">Recommandations</h2>
          {!isLoading && (
            <p className="text-muted-foreground text-sm">{reasonLabel}</p>
          )}
        </div>
        {!isLoading && (
          <Button variant="ghost" className="self-start sm:self-auto text-primary hover:text-primary hover:bg-primary/10" onClick={() => setLocation('/listings')}>
            Voir tout →
          </Button>
        )}
      </div>
      <div className="flex gap-5 overflow-x-auto pb-4 snap-x hide-scrollbar">
        {isLoading
          ? [1, 2, 3, 4].map(i => (
              <div key={i} className="min-w-[260px] sm:min-w-[300px] snap-start flex-shrink-0 h-[360px] bg-card animate-pulse rounded-xl border border-border" />
            ))
          : data!.listings.slice(0, 4).map((listing: any) => (
              <div key={listing.id} className="min-w-[260px] sm:min-w-[300px] snap-start flex-shrink-0">
                <ListingCard listing={listing} />
              </div>
            ))
        }
      </div>
    </section>
  );
}

// ── useCountUp hook ────────────────────────────────────────────────────────────
function useCountUp(targetValue: number, duration = 1500): number {
  const [current, setCurrent] = useState(0);
  useEffect(() => {
    if (targetValue <= 0) { setCurrent(0); return; }
    const start = performance.now();
    let raf: number;
    const step = (now: number) => {
      const elapsed = now - start;
      const progress = Math.min(elapsed / duration, 1);
      // ease-out cubic
      const eased = 1 - Math.pow(1 - progress, 3);
      setCurrent(Math.round(eased * targetValue));
      if (progress < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [targetValue, duration]);
  return current;
}

function formatStatNumber(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(n % 1000 === 0 ? 0 : 1)}K`;
  return n.toString();
}

// ── StatsBar component ─────────────────────────────────────────────────────────
function StatsBar() {
  const [stats, setStats] = useState<{ totalListings: number; totalUsers: number; totalDealers: number } | null>(null);
  useEffect(() => {
    fetch('/api/stats')
      .then(r => r.ok ? r.json() : null)
      .then(data => { if (data) setStats(data); })
      .catch(() => {});
  }, []);

  const listings = useCountUp(stats?.totalListings ?? 0);
  const users = useCountUp(stats?.totalUsers ?? 0);
  const dealers = useCountUp(stats?.totalDealers ?? 0);

  const items = [
    { value: listings, label: 'Annonces', raw: stats?.totalListings ?? 0 },
    { value: users, label: 'Acheteurs & Vendeurs', raw: stats?.totalUsers ?? 0 },
    { value: dealers, label: 'Concessionnaires', raw: stats?.totalDealers ?? 0 },
  ];

  return (
    <section className="py-10 sm:py-14 bg-background">
      <div className="container mx-auto px-4">
        <div className="grid grid-cols-3 gap-4 sm:gap-8 bg-primary/5 rounded-2xl p-6 sm:p-10">
          {items.map(item => (
            <div key={item.label} className="flex flex-col items-center text-center">
              <span className="text-3xl sm:text-5xl font-extrabold text-primary tabular-nums">
                {stats ? formatStatNumber(item.value) : '—'}
              </span>
              <span className="mt-1.5 text-xs sm:text-sm text-muted-foreground font-medium">{item.label}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export default function HomePage() {
  const [, setLocation] = useLocation();
  const [searchParams, setSearchParams] = useState({
    type: 'all',
    make: '',
    location: '',
    q: '',
    fuelType: '',
  });

  const CITY_OPTIONS = [
    'Abidjan','Abobo','Adjamé','Anyama','Attécoubé','Cocody','Koumassi',
    'Marcory','Plateau','Port-Bouët','Treichville','Yopougon',
    'Bouaké','Daloa','Korhogo','Yamoussoukro','San-Pédro','Man',
    'Gagnoa','Divo','Abengourou','Bondoukou','Duekoué','Ferkéssédougou',
    'Guiglo','Issia','Odienné','Sassandra','Séguéla','Soubré',
    'Tabou','Touba','Toumodi','Agboville','Adzopé','Tiébissou',
  ];

  const { data: featuredListings, isLoading: isFeaturedLoading } = useGetFeaturedListings();
  const { data: recentListings, isLoading: isRecentLoading } = useGetRecentListings({ limit: 12 });
  const { data: summary } = useGetListingsSummary();
  const { data: featuredDealers, isLoading: isDealersLoading } = useGetFeaturedDealers();
  const [makesList, setMakesList] = useState<string[]>([]);
  const [recentGuides, setRecentGuides] = useState<any[] | null>(null);
  const [isGuidesLoading, setIsGuidesLoading] = useState(true);
  useEffect(() => {
    fetch('/api/listings/makes')
      .then(r => r.ok ? r.json() : [])
      .then((data: string[]) => Array.isArray(data) && setMakesList(data))
      .catch(() => {});
  }, []);
  useEffect(() => {
    fetch('/api/guides')
      .then(r => r.json())
      .then(data => { setRecentGuides(Array.isArray(data) ? data : []); setIsGuidesLoading(false); })
      .catch(err => { console.error('[guides fetch]', err); setRecentGuides([]); setIsGuidesLoading(false); });
  }, []);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (searchParams.type !== 'all') params.append('vehicleType', searchParams.type);
    if (searchParams.make) params.append('make', searchParams.make);
    if (searchParams.location) params.append('location', searchParams.location);
    if (searchParams.q) params.append('q', searchParams.q);
    if (searchParams.fuelType) params.append('fuelType', searchParams.fuelType);
    setLocation(`/listings?${params.toString()}`);
  };

  const countByType = (type: string) =>
    summary?.byType?.find((r: { type: string; count: number }) => r.type === type)?.count ?? 0;

  const categories = [
    { id: 'car',       icon: CarFront, label: 'Voitures',        count: countByType('car') },
    { id: 'van',       icon: Truck,    label: 'Vans & Camions',   count: countByType('van') },
    { id: 'motorbike', icon: Bike,     label: 'Motos',            count: countByType('motorbike') },
    { id: 'ev',        icon: Zap,      label: 'Électriques',      count: countByType('ev') },
  ];

  return (
    <div className="flex flex-col min-h-screen">
      <SeoHead
        title="Achetez et vendez des véhicules en Côte d'Ivoire"
        description="Achetez et vendez des véhicules en Côte d'Ivoire — AutoMoto, la marketplace auto N°1"
        canonicalPath="/"
      />
      {/* Hero Section */}
      <section className="bg-primary text-primary-foreground pt-10 pb-16 sm:pt-16 sm:pb-24 px-4 relative overflow-hidden">
        <div className="absolute inset-0 bg-[url('https://placehold.co/1920x1080/064E3B/064E3B')] opacity-10 mix-blend-overlay"></div>
        <div className="container mx-auto relative z-10 text-center max-w-4xl">
          <h1 className="text-3xl sm:text-4xl md:text-6xl font-bold mb-6 tracking-tight">
            Trouvez votre prochain véhicule au meilleur prix
          </h1>
          <p className="text-lg md:text-xl mb-10 text-primary-foreground/80 max-w-2xl mx-auto">
            La plus grande place de marché automobile d'Afrique de l'Ouest. Voitures, motos, camions – neufs et occasions.
          </p>

          <div className="bg-background/10 backdrop-blur-md p-4 rounded-2xl max-w-3xl mx-auto shadow-2xl border border-primary-foreground/20">
            <form onSubmit={handleSearch} className="flex flex-col md:flex-row gap-3">
              <Select 
                value={searchParams.type} 
                onValueChange={(val) => setSearchParams(prev => ({...prev, type: val}))}
              >
                <SelectTrigger className="bg-background text-foreground md:w-[180px] h-12">
                  <SelectValue placeholder="Type de véhicule" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tous les véhicules</SelectItem>
                  <SelectItem value="car">Voitures</SelectItem>
                  <SelectItem value="motorbike">Motos</SelectItem>
                  <SelectItem value="van">Vans & Camions</SelectItem>
                  <SelectItem value="ev">Électriques</SelectItem>
                </SelectContent>
              </Select>

              <Select
                value={searchParams.fuelType || 'all'}
                onValueChange={(val) => setSearchParams(prev => ({...prev, fuelType: val === 'all' ? '' : val}))}
              >
                <SelectTrigger className="bg-background text-foreground md:w-[180px] h-12">
                  <SelectValue placeholder="Carburant" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Carburant</SelectItem>
                  <SelectItem value="essence">Essence</SelectItem>
                  <SelectItem value="diesel">Diesel</SelectItem>
                  <SelectItem value="hybride">Hybride</SelectItem>
                  <SelectItem value="ev">Électrique</SelectItem>
                  <SelectItem value="gpl">GPL</SelectItem>
                </SelectContent>
              </Select>
              
              <div className="flex-grow relative">
                <datalist id="home-makes">
                  {makesList.map(m => <option key={m} value={m} />)}
                </datalist>
                <Input 
                  placeholder="Marque, modèle, mot-clé…" 
                  className="bg-background text-foreground h-12 pl-4"
                  value={searchParams.q || searchParams.make}
                  onChange={(e) => setSearchParams(prev => ({...prev, q: e.target.value, make: ''}))}
                  list="home-makes"
                  autoComplete="off"
                />
              </div>

              <>
                <input
                  type="text"
                  list="city-options-home"
                  placeholder="Toutes les villes"
                  value={searchParams.location}
                  onChange={e => setSearchParams(prev => ({...prev, location: e.target.value}))}
                  className="bg-background text-foreground md:w-[180px] h-12 rounded-md border border-input px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                />
                <datalist id="city-options-home">
                  {CITY_OPTIONS.map(c => <option key={c} value={c} />)}
                </datalist>
              </>

              <Button type="submit" size="lg" className="h-12 px-8 bg-accent text-accent-foreground hover:bg-accent/90 border-transparent text-base font-bold">
                <Search className="w-5 h-5 mr-2" />
                Rechercher
              </Button>
            </form>
          </div>

          {/* Popular brands quick-filter strip */}
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2 max-w-3xl mx-auto">
            <span className="text-xs text-primary-foreground/60 mr-1 hidden sm:inline">Marques populaires :</span>
            {(['Toyota', 'Hyundai', 'Mercedes', 'BMW', 'Honda', 'Renault', 'Kia', 'Volkswagen'] as const).map(brand => (
              <button
                key={brand}
                type="button"
                onClick={() => setLocation(`/listings?make=${encodeURIComponent(brand)}`)}
                className="px-3 py-1 rounded-full text-xs font-medium bg-primary-foreground/10 hover:bg-primary-foreground/20 text-primary-foreground border border-primary-foreground/20 transition-colors"
              >
                {brand}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Categories */}
      <section className="py-8 sm:py-16 bg-background container mx-auto px-4 -mt-10 relative z-20">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {categories.map((cat) => (
            <div 
              key={cat.id}
              onClick={() => setLocation(`/listings?vehicleType=${cat.id}`)}
              className="bg-card rounded-xl p-4 sm:p-6 shadow-sm border border-border flex flex-col items-center justify-center gap-3 cursor-pointer hover:-translate-y-1 hover:shadow-md transition-all hover:border-accent"
            >
              <div className="w-14 h-14 rounded-full bg-primary/10 flex items-center justify-center text-primary">
                <cat.icon className="w-7 h-7" />
              </div>
              <div className="text-center">
                <h3 className="font-bold text-foreground">{cat.label}</h3>
                <p className="text-sm text-muted-foreground">{cat.count.toLocaleString('fr-FR')} annonces</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Featured Listings */}
      <section className="py-8 sm:py-12 bg-muted/30">
        <div className="container mx-auto px-4">
          <div className="flex flex-col sm:flex-row sm:justify-between sm:items-end mb-8 gap-3">
            <div>
              <h2 className="text-3xl font-bold text-foreground mb-2">À la Une</h2>
              <p className="text-muted-foreground">Les meilleures offres sponsorisées</p>
            </div>
            <Button variant="outline" size="sm" onClick={() => setLocation('/listings?featured=true')} className="self-start sm:self-auto">
              Voir tout →
            </Button>
          </div>
          
          {isFeaturedLoading ? (
            <div className="flex gap-6 overflow-x-auto pb-4">
              {[1, 2, 3, 4].map(i => (
                <div key={i} className="min-w-[280px] md:min-w-[320px] h-[360px] bg-card animate-pulse rounded-xl"></div>
              ))}
            </div>
          ) : featuredListings && featuredListings.length > 0 ? (
            <div className="flex gap-6 overflow-x-auto pb-6 snap-x hide-scrollbar">
              {featuredListings.map(listing => (
                <div key={listing.id} className="min-w-[280px] md:min-w-[320px] snap-start">
                  <ListingCard listing={listing} />
                </div>
              ))}
            </div>
          ) : (
            <p className="text-muted-foreground italic">Aucune annonce sponsorisée pour le moment.</p>
          )}
        </div>
      </section>

      {/* Recent Listings */}
      <section className="py-10 sm:py-16 container mx-auto px-4">
        <div className="flex flex-col sm:flex-row sm:justify-between sm:items-end mb-8 gap-3">
          <div>
            <h2 className="text-3xl font-bold text-foreground mb-2">Dernières Annonces</h2>
            <p className="text-muted-foreground">Fraîchement publiées sur AutoMoto</p>
          </div>
          <Button variant="ghost" className="self-start sm:self-auto text-primary hover:text-primary hover:bg-primary/10" onClick={() => setLocation('/listings')}>
            Voir tout →
          </Button>
        </div>
        
        {isRecentLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
             {[1, 2, 3, 4, 5, 6, 7, 8].map(i => (
              <div key={i} className="h-[360px] bg-card animate-pulse rounded-xl"></div>
            ))}
          </div>
        ) : recentListings && recentListings.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
            {recentListings.map(listing => (
              <ListingCard key={listing.id} listing={listing} />
            ))}
          </div>
        ) : (
          <p className="text-muted-foreground italic">Aucune annonce récente.</p>
        )}
      </section>

      {/* Personalized Recommendations */}
      <PersonalizedSection />

      {/* Recently Viewed */}
      <RecentlyViewedSection />

      {/* Featured Dealers */}
      <section className="py-10 sm:py-16 bg-primary text-primary-foreground">
        <div className="container mx-auto px-4">
          <div className="flex flex-col sm:flex-row sm:justify-between sm:items-end mb-8 sm:mb-10 gap-3">
            <div>
              <h2 className="text-3xl font-bold mb-2">Concessionnaires de Confiance</h2>
              <p className="text-primary-foreground/80">Découvrez les professionnels certifiés de notre réseau</p>
            </div>
            <Button variant="outline" className="self-start sm:self-auto border-primary-foreground/30 text-primary-foreground hover:bg-primary-foreground hover:text-primary" onClick={() => setLocation('/dealers')}>
              Tous les pros
            </Button>
          </div>
          
          {isDealersLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {[1, 2, 3].map(i => (
                <div key={i} className="h-[240px] bg-primary-foreground/10 animate-pulse rounded-xl"></div>
              ))}
            </div>
          ) : featuredDealers && featuredDealers.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {featuredDealers.map(dealer => (
                <div key={dealer.id} className="bg-card text-card-foreground rounded-xl">
                  <DealerCard dealer={dealer} />
                </div>
              ))}
            </div>
          ) : (
            <p className="text-primary-foreground/70 italic">Aucun professionnel à la une pour le moment.</p>
          )}
        </div>
      </section>

      {/* Guides preview */}
      {(isGuidesLoading || (recentGuides && recentGuides.length > 0)) && (
        <section className="py-10 sm:py-16 bg-muted/30">
          <div className="container mx-auto px-4">
            <div className="flex flex-col sm:flex-row sm:justify-between sm:items-end mb-8 gap-3">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <BookOpen className="w-5 h-5 text-accent" />
                  <span className="text-xs font-bold uppercase tracking-widest text-accent">Guides Auto</span>
                </div>
                <h2 className="text-3xl font-bold text-foreground">Conseils &amp; Guides</h2>
                <p className="text-muted-foreground mt-1">Guides pratiques rédigés par nos concessionnaires</p>
              </div>
            </div>

            {isGuidesLoading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {[1, 2, 3].map(i => (
                  <div key={i} className="h-[140px] bg-card animate-pulse rounded-2xl border border-border" />
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {recentGuides!.map((guide: any) => (
                  <button
                    key={guide.id}
                    type="button"
                    onClick={() => setLocation(`/dealers/${guide.dealerSlug ?? guide.dealerId}?tab=guide`)}
                    className="group text-left bg-card border border-border rounded-2xl overflow-hidden hover:shadow-md hover:border-accent/40 transition-all focus:outline-none"
                  >
                    <div className="flex items-center gap-4 p-4 border-b border-border/40">
                      {guide.coverImage ? (
                        <img src={guide.coverImage} alt="" className="w-16 h-11 object-cover rounded-lg flex-shrink-0 border border-border" />
                      ) : (
                        <div className="w-16 h-11 rounded-lg bg-muted flex items-center justify-center flex-shrink-0 border border-border">
                          <BookOpen className="w-5 h-5 text-muted-foreground/30" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-[11px] text-muted-foreground mb-0.5">{guide.dealerName}</p>
                        <p className="text-sm font-semibold text-foreground group-hover:text-accent transition-colors leading-snug line-clamp-2">{guide.title}</p>
                      </div>
                    </div>
                    {guide.intro && (
                      <p className="text-xs text-muted-foreground px-4 py-3 line-clamp-2 leading-relaxed">{guide.intro}</p>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* FAQ Section */}
      <section className="py-12 sm:py-16 bg-muted/30">
        <div className="container mx-auto px-4 max-w-3xl">
          <div className="text-center mb-10">
            <h2 className="text-2xl sm:text-3xl font-bold">Questions fréquentes</h2>
            <p className="text-muted-foreground mt-2">Tout ce que vous devez savoir sur AutoMoto</p>
          </div>
          <div className="space-y-3">
            {([
              { q: 'Comment déposer une annonce ?', a: "Créez un compte gratuit, cliquez sur \"Déposer une annonce\" et remplissez le formulaire en quelques minutes. Ajoutez des photos de qualité pour attirer plus d'acheteurs." },
              { q: 'AutoMoto est-il gratuit ?', a: "La publication d'une annonce de base est gratuite. Des options payantes (boost, mise en avant) sont disponibles pour augmenter la visibilité de votre annonce." },
              { q: 'Comment contacter un vendeur ?', a: "Vérifiez votre identité dans les paramètres de votre compte, puis utilisez le bouton \"Envoyer un message\" sur l'annonce pour ouvrir une conversation sécurisée." },
              { q: 'Mes paiements sont-ils sécurisés ?', a: "Oui. Tous les paiements passent par notre partenaire CinetPay, une solution certifiée utilisée par des milliers de marchands en Afrique de l'Ouest." },
              { q: 'Puis-je vendre en tant que professionnel ?', a: "Absolument. Créez une vitrine concessionnaire pour présenter votre parc, personnaliser votre page, et accéder à des outils dédiés aux professionnels de l'automobile." },
            ] as { q: string; a: string }[]).map((item, i) => (
              <details key={i} className="bg-card border border-border rounded-xl group open:shadow-sm transition-shadow">
                <summary className="flex items-center justify-between gap-4 px-5 py-4 cursor-pointer list-none font-medium text-sm sm:text-base select-none">
                  {item.q}
                  <span className="text-muted-foreground group-open:rotate-45 transition-transform text-xl font-light flex-shrink-0">+</span>
                </summary>
                <p className="px-5 pb-4 text-sm text-muted-foreground leading-relaxed">{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="py-10 sm:py-14 bg-muted/30">
        <div className="container mx-auto px-4">
          <div className="text-center mb-10">
            <h2 className="text-2xl sm:text-3xl font-bold">Comment ça marche&nbsp;?</h2>
            <p className="text-muted-foreground mt-2">Achetez ou vendez votre véhicule en 3 étapes simples</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 max-w-3xl mx-auto">
            {[
              { step: '1', title: 'Cherchez', desc: 'Parcourez des milliers d\'annonces avec des filtres avancés : marque, budget, kilométrage, localisation.' },
              { step: '2', title: 'Contactez', desc: 'Vérifiez votre identité, puis échangez directement avec le vendeur par messagerie sécurisée ou appel masqué.' },
              { step: '3', title: 'Concluez', desc: 'Prenez rendez-vous pour voir le véhicule, négociez le prix, et finalisez l\'achat en toute confiance.' },
            ].map(item => (
              <div key={item.step} className="flex flex-col items-center text-center gap-3">
                <div className="w-12 h-12 rounded-full bg-primary text-primary-foreground font-bold text-xl flex items-center justify-center flex-shrink-0 shadow-md">
                  {item.step}
                </div>
                <div>
                  <h3 className="font-semibold text-lg mb-1">{item.title}</h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">{item.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Platform services */}
      <section className="py-10 sm:py-16 bg-background">
        <div className="container mx-auto px-4">
          <div className="text-center mb-10">
            <h2 className="text-2xl sm:text-3xl font-bold">Pourquoi choisir AutoMoto&nbsp;?</h2>
            <p className="text-muted-foreground mt-2">La marketplace automobile de confiance en Côte d&apos;Ivoire</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {([
              { title: 'Sécurisé', desc: 'Paiements protégés et vendeurs vérifiés par notre équipe.' },
              { title: 'Photos HD', desc: 'Annonces avec photos haute qualité pour voir chaque détail.' },
              { title: 'Certifiés', desc: 'Professionnels sélectionnés et évalués par nos acheteurs.' },
              { title: 'Support 7j/7', desc: 'Notre équipe répond à vos questions du lundi au dimanche.' },
            ] as { title: string; desc: string }[]).map(s => (
              <div key={s.title} className="bg-card border border-border rounded-2xl p-6 text-center hover:shadow-md transition-shadow">
                <h3 className="font-bold text-base mb-1.5">{s.title}</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Stats bar */}
      <StatsBar />

      {/* Sell CTA banner */}
      {/* Testimonials */}
      <section className="py-10 sm:py-16 bg-muted/30">
        <div className="container mx-auto px-4">
          <div className="text-center mb-10">
            <h2 className="text-2xl sm:text-3xl font-bold">Ce qu'ils disent de nous</h2>
            <p className="text-muted-foreground mt-2">Des milliers d'utilisateurs satisfaits à travers la Côte d'Ivoire</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 max-w-5xl mx-auto">
            {[
              { name: 'Kouassi J.', location: 'Abidjan', text: 'J\'ai vendu ma Toyota en 3 jours grâce à AutoMoto. Le processus était simple et j\'ai eu plusieurs contacts sérieux dès le premier jour.', stars: 5 },
              { name: 'Fatou D.', location: 'Bouaké', text: 'Excellente plateforme ! J\'ai trouvé le véhicule idéal à un bon prix. La vérification du vendeur m\'a rassurée. Je recommande vivement.', stars: 5 },
              { name: 'Armand K.', location: 'San-Pédro', text: 'Service impeccable. Le concessionnaire avec qui j\'ai traité était professionnel et la transaction s\'est faite sans problème.', stars: 4 },
            ].map(t => (
              <div key={t.name} className="bg-card border border-border rounded-2xl p-6 space-y-4">
                <div className="flex items-center gap-0.5">
                  {[1,2,3,4,5].map(i => (
                    <svg key={i} viewBox="0 0 16 16" className={`w-4 h-4 ${i <= t.stars ? 'text-amber-400 fill-amber-400' : 'text-muted-foreground/25 fill-current'}`}>
                      <path d="M8 1l1.8 3.6L14 5.4l-3 2.9.7 4.1L8 10.4l-3.7 1.9.7-4.1-3-2.9 4.2-.8z"/>
                    </svg>
                  ))}
                </div>
                <p className="text-sm text-muted-foreground leading-relaxed">"{t.text}"</p>
                <div className="flex items-center gap-2 pt-1">
                  <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center text-primary-foreground text-xs font-bold flex-shrink-0">
                    {t.name.charAt(0)}
                  </div>
                  <div>
                    <p className="text-sm font-semibold">{t.name}</p>
                    <p className="text-xs text-muted-foreground">{t.location}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="py-12 sm:py-20 bg-primary text-primary-foreground">
        <div className="container mx-auto px-4 text-center max-w-2xl">
          <h2 className="text-2xl sm:text-3xl font-bold mb-4">Vous avez un véhicule à vendre&nbsp;?</h2>
          <p className="text-primary-foreground/80 mb-8 text-base">Déposez votre annonce en quelques minutes et touchez des milliers d&apos;acheteurs potentiels.</p>
          <button
            type="button"
            onClick={() => setLocation('/sell')}
            className="inline-flex items-center gap-2 px-8 py-3.5 rounded-2xl bg-accent text-accent-foreground font-bold text-base hover:bg-accent/90 transition-colors shadow-lg"
          >
            Déposer une annonce gratuite
          </button>
        </div>
      </section>
    </div>
  );
}
