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

export default function HomePage() {
  const [, setLocation] = useLocation();
  const [searchParams, setSearchParams] = useState({
    type: 'all',
    make: '',
  });

  const { data: featuredListings, isLoading: isFeaturedLoading } = useGetFeaturedListings();
  const { data: recentListings, isLoading: isRecentLoading } = useGetRecentListings({ limit: 12 });
  const { data: summary } = useGetListingsSummary();
  const { data: featuredDealers, isLoading: isDealersLoading } = useGetFeaturedDealers();
  const [recentGuides, setRecentGuides] = useState<any[] | null>(null);
  const [isGuidesLoading, setIsGuidesLoading] = useState(true);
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
        description="AutoMoto est la première marketplace automobile de Côte d'Ivoire. Trouvez voitures, motos et utilitaires d'occasion ou neufs partout au pays."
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
                <SelectTrigger className="bg-background text-foreground md:w-[200px] h-12">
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
              
              <div className="flex-grow relative">
                <Input 
                  placeholder="Marque (ex: Toyota, Hyundai...)" 
                  className="bg-background text-foreground h-12 pl-4"
                  value={searchParams.make}
                  onChange={(e) => setSearchParams(prev => ({...prev, make: e.target.value}))}
                />
              </div>

              <Button type="submit" size="lg" className="h-12 px-8 bg-accent text-accent-foreground hover:bg-accent/90 border-transparent text-base font-bold">
                <Search className="w-5 h-5 mr-2" />
                Rechercher
              </Button>
            </form>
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
    </div>
  );
}
