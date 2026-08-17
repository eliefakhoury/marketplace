import React, { useState, useEffect, useRef } from 'react';
import 'leaflet/dist/leaflet.css';
import { useLocation } from 'wouter';
import SeoHead from '@/components/SeoHead';
import { useGetListings, useGetListing, useStartConversation } from '@workspace/api-client-react';
import ListingCard from '@/components/ListingCard';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Filter, Loader2, ChevronLeft, ChevronRight, X, Bell, BellOff, Check, LayoutList, Map, Eye, Calendar, Gauge, Fuel, MapPin } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import PriceDisplay from '@/components/PriceDisplay';

// Hardcoded lat/lng for Ivorian cities used by the map view
const CITY_COORDS: Record<string, [number, number]> = {
  'Abidjan':       [5.3599, -4.0083],
  'Abobo':         [5.4200, -4.0350],
  'Adjamé':        [5.3700, -4.0250],
  'Anyama':        [5.4900, -4.0500],
  'Attécoubé':     [5.3500, -4.0500],
  'Cocody':        [5.3700, -3.9800],
  'Koumassi':      [5.3200, -3.9900],
  'Marcory':       [5.3100, -4.0000],
  'Plateau':       [5.3200, -4.0200],
  'Port-Bouët':    [5.2600, -3.9300],
  'Treichville':   [5.3000, -4.0100],
  'Yopougon':      [5.3500, -4.1000],
  'Bouaké':        [7.6900, -5.0300],
  'Daloa':         [6.8800, -6.4500],
  'Korhogo':       [9.4500, -5.6300],
  'Yamoussoukro':  [6.8276, -5.2893],
  'San-Pédro':     [4.7500, -6.6400],
  'Man':           [7.4100, -7.5500],
  'Gagnoa':        [6.1300, -5.9500],
  'Divo':          [5.8400, -5.3600],
  'Abengourou':    [6.7300, -3.4900],
  'Bondoukou':     [8.0300, -2.8000],
  'Duekoué':       [6.7400, -7.3500],
  'Ferkéssédougou':[9.5900, -5.1900],
  'Guiglo':        [6.5400, -7.4900],
  'Issia':         [6.4800, -6.5800],
  'Odienné':       [9.5100, -7.5600],
  'Sassandra':     [4.9500, -6.0800],
  'Séguéla':       [7.9600, -6.6700],
  'Soubré':        [5.7900, -6.6000],
  'Tabou':         [4.4200, -7.3500],
  'Touba':         [8.2800, -7.6900],
  'Toumodi':       [6.5500, -5.0200],
  'Agboville':     [5.9300, -4.2200],
  'Adzopé':        [6.1000, -3.8700],
  'Tiébissou':     [7.1600, -5.1300],
};

function getCoords(location: string | undefined | null): [number, number] {
  if (!location) return CITY_COORDS['Abidjan'];
  // Try exact match first
  if (CITY_COORDS[location]) return CITY_COORDS[location];
  // Try partial match
  const key = Object.keys(CITY_COORDS).find(k =>
    location.toLowerCase().includes(k.toLowerCase()) || k.toLowerCase().includes(location.toLowerCase())
  );
  return key ? CITY_COORDS[key] : CITY_COORDS['Abidjan'];
}

interface MapListing {
  id: number;
  title: string;
  price: number | null;
  location: string | null;
  photos: string[];
  make?: string | null;
  model?: string | null;
}

function ListingsMap({ listings }: { listings: MapListing[] }) {
  const mapRef = useRef<HTMLDivElement>(null);
  const leafletMapRef = useRef<any>(null);

  useEffect(() => {
    if (!mapRef.current) return;

    let L: any;
    import('leaflet').then(mod => {
      L = mod.default;
      // Fix default marker icon paths
      delete (L.Icon.Default.prototype as any)._getIconUrl;
      L.Icon.Default.mergeOptions({
        iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon-2x.png',
        iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png',
        shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
      });

      if (leafletMapRef.current) {
        leafletMapRef.current.remove();
        leafletMapRef.current = null;
      }

      const map = L.map(mapRef.current!).setView([5.3599, -4.0083], 7);
      leafletMapRef.current = map;

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        maxZoom: 18,
      }).addTo(map);

      listings.forEach(listing => {
        const coords = getCoords(listing.location);
        const thumb = listing.photos?.[0]
          ? `<img src="${listing.photos[0]}" style="width:100%;height:80px;object-fit:cover;border-radius:6px;margin-bottom:6px" />`
          : '';
        const price = listing.price
          ? `<span style="font-weight:600;color:#2563eb">${listing.price.toLocaleString('fr-FR')} FCFA</span>`
          : '<span style="color:#6b7280">Prix non renseigné</span>';
        const popupContent = `
          <div style="min-width:160px;font-family:sans-serif">
            ${thumb}
            <div style="font-size:13px;font-weight:500;margin-bottom:4px">${listing.title}</div>
            <div style="font-size:12px;margin-bottom:6px">${price}</div>
            <a href="/listings/${listing.id}" style="display:block;text-align:center;background:#2563eb;color:#fff;padding:4px 8px;border-radius:4px;font-size:12px;text-decoration:none">Voir l'annonce</a>
          </div>`;
        L.marker(coords).addTo(map).bindPopup(popupContent);
      });
    });

    return () => {
      if (leafletMapRef.current) {
        leafletMapRef.current.remove();
        leafletMapRef.current = null;
      }
    };
  }, [listings]);

  return <div ref={mapRef} className="h-[600px] w-full rounded-xl border overflow-hidden z-0" />;
}

const CITY_OPTIONS = [
  'Abidjan','Abobo','Adjamé','Anyama','Attécoubé','Cocody','Koumassi',
  'Marcory','Plateau','Port-Bouët','Treichville','Yopougon',
  'Bouaké','Daloa','Korhogo','Yamoussoukro','San-Pédro','Man',
  'Gagnoa','Divo','Abengourou','Bondoukou','Duekoué','Ferkéssédougou',
  'Guiglo','Issia','Odienné','Sassandra','Séguéla','Soubré',
  'Tabou','Touba','Toumodi','Agboville','Adzopé','Tiébissou',
];

function MakeAutocomplete({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [makes, setMakes] = React.useState<string[]>([]);
  React.useEffect(() => {
    fetch('/api/listings/makes')
      .then(r => r.ok ? r.json() : [])
      .then((data: string[]) => Array.isArray(data) && setMakes(data))
      .catch(() => {});
  }, []);
  return (
    <>
      <datalist id="makes-list">{makes.map(m => <option key={m} value={m} />)}</datalist>
      <Input
        className="text-sm h-9"
        placeholder="Ex: Toyota"
        value={value}
        onChange={e => onChange(e.target.value)}
        list="makes-list"
        autoComplete="off"
      />
    </>
  );
}

function ModelAutocomplete({ make, value, onChange }: { make: string; value: string; onChange: (v: string) => void }) {
  const [models, setModels] = React.useState<string[]>([]);
  React.useEffect(() => {
    if (!make) { setModels([]); return; }
    fetch(`/api/listings/models?make=${encodeURIComponent(make)}`)
      .then(r => r.ok ? r.json() : [])
      .then((data: string[]) => Array.isArray(data) && setModels(data))
      .catch(() => {});
  }, [make]);
  return (
    <>
      <datalist id="models-list">{models.map(m => <option key={m} value={m} />)}</datalist>
      <Input
        className="text-sm h-9"
        placeholder="Ex: Corolla"
        value={value}
        onChange={e => onChange(e.target.value)}
        list="models-list"
        autoComplete="off"
      />
    </>
  );
}

export default function ListingsPage() {
  const [locationStr] = useLocation();
  const { isAuthenticated } = useAuth();
  const { toast } = useToast();
  const [alertSaved, setAlertSaved] = useState(false);
  const [alertSaving, setAlertSaving] = useState(false);
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');
  const searchParams = new URLSearchParams(window.location.search);

  const [filters, setFilters] = useState({
    vehicleType: searchParams.get('vehicleType') || '',
    make:        searchParams.get('make')        || '',
    model:       searchParams.get('model')       || '',
    condition:   searchParams.get('condition')   || '',
    fuelType:    searchParams.get('fuelType')    || '',
    minPrice:    searchParams.get('minPrice')    || '',
    maxPrice:    searchParams.get('maxPrice')    || '',
    minYear:     searchParams.get('minYear')     || '',
    maxYear:     searchParams.get('maxYear')     || '',
    location:    searchParams.get('location')    || '',
    city:        '',
    sort:        searchParams.get('sort')        || '',
    q:           searchParams.get('q')           || '',
    sellerId:    searchParams.get('sellerId')    || '',
    maxMileage:  searchParams.get('maxMileage')  || '',
    transmission: searchParams.get('transmission') || '',
    color:        searchParams.get('color')        || '',
    firstOwner:  searchParams.get('firstOwner')  || '',
    hasWarranty: searchParams.get('hasWarranty') || '',
    doors:       searchParams.get('doors')       || '',
    bodyType:    searchParams.get('bodyType')    || '',
    listingType: searchParams.get('listingType') || '',
    amenities:   searchParams.get('amenities')   || '',
  });
  const [searchInput, setSearchInput] = useState(searchParams.get('q') || '');
  const [page, setPage] = useState(1);
  const [showFilters, setShowFilters] = useState(false);
  const [quickViewId, setQuickViewId] = useState<number | null>(null);

  // Sync from URL on navigation
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    setFilters({
      vehicleType: sp.get('vehicleType') || '',
      make:        sp.get('make')        || '',
      model:       sp.get('model')       || '',
      condition:   sp.get('condition')   || '',
      fuelType:    sp.get('fuelType')    || '',
      minPrice:    sp.get('minPrice')    || '',
      maxPrice:    sp.get('maxPrice')    || '',
      minYear:     sp.get('minYear')     || '',
      maxYear:     sp.get('maxYear')     || '',
      location:    sp.get('location')    || '',
      city:        '',
      sort:        sp.get('sort')        || '',
      q:           sp.get('q')           || '',
      sellerId:    sp.get('sellerId')    || '',
      maxMileage:  sp.get('maxMileage')  || '',
      transmission: sp.get('transmission') || '',
      color:        sp.get('color')        || '',
      firstOwner:  sp.get('firstOwner')  || '',
      hasWarranty: sp.get('hasWarranty') || '',
      doors:       sp.get('doors')       || '',
      bodyType:    sp.get('bodyType')    || '',
      listingType: sp.get('listingType') || '',
      amenities:   sp.get('amenities')   || '',
    });
    setSearchInput(sp.get('q') || '');
    setPage(1);
  }, [locationStr]);

  // Debounce free-text search
  useEffect(() => {
    const t = setTimeout(() => { set('q', searchInput); }, 400);
    return () => clearTimeout(t);
  }, [searchInput]);

  const set = (k: keyof typeof filters, v: string) => {
    const next = { ...filters, [k]: v === 'all' ? '' : v };
    setFilters(next);
    setPage(1);
    // Push filter state to URL so pages are shareable/bookmarkable
    const sp = new URLSearchParams(window.location.search);
    if (v && v !== 'all') { sp.set(k, v); } else { sp.delete(k); }
    const newUrl = `${window.location.pathname}?${sp.toString()}`;
    window.history.replaceState(null, '', newUrl);
  };

  const resetAll = () => {
    setFilters(prev => ({ ...prev, vehicleType:'', make:'', model:'', condition:'', fuelType:'', minPrice:'', maxPrice:'', minYear:'', maxYear:'', location:'', city:'', sort:'', q:'', sellerId:'', maxMileage:'', transmission:'', color:'', firstOwner:'', hasWarranty:'', doors:'', bodyType:'', listingType:'', amenities:'' }));
    setSearchInput('');
    setPage(1);
  };

  const { data: listingsData, isLoading, isError } = useGetListings({
    vehicleType: (filters.vehicleType as any) || undefined,
    make:        filters.make       || undefined,
    model:       filters.model      || undefined,
    condition:   (filters.condition as any) || undefined,
    fuelType:    (filters.fuelType  as any) || undefined,
    minPrice:    filters.minPrice   ? Number(filters.minPrice)  : undefined,
    maxPrice:    filters.maxPrice   ? Number(filters.maxPrice)  : undefined,
    minYear:     filters.minYear    ? Number(filters.minYear)   : undefined,
    maxYear:     filters.maxYear    ? Number(filters.maxYear)   : undefined,
    location:    filters.location   || undefined,
    sort:        (filters.sort      as any) || undefined,
    q:           filters.q          || undefined,
    sellerId:    filters.sellerId   ? Number(filters.sellerId) : undefined,
    maxMileage:  filters.maxMileage  ? Number(filters.maxMileage) : undefined,
    transmission: filters.transmission && filters.transmission !== 'all' ? filters.transmission : undefined,
    color:        filters.color      || undefined,
    firstOwner:  filters.firstOwner  === 'true' ? true : undefined,
    hasWarranty: filters.hasWarranty === 'true' ? true : undefined,
    doors:       filters.doors ? Number(filters.doors) : undefined,
    bodyType:    filters.bodyType || undefined,
    listingType: filters.listingType || undefined,
    amenities:   filters.amenities  || undefined,
    page,
    limit:       24,
  } as any);

  const total  = listingsData?.total ?? 0;
  const pages  = Math.max(1, Math.ceil(total / 24));
  const hasAnyFilter = Object.values(filters).some(Boolean);

  const currentYear = new Date().getFullYear();
  const YEARS = Array.from({ length: currentYear - 1989 }, (_, i) => (currentYear - i).toString());

  // Dynamic SEO — build title and description from active filters
  const seoTitle = (() => {
    const parts: string[] = [];
    if (filters.vehicleType === 'car')       parts.push('Voitures');
    else if (filters.vehicleType === 'motorbike') parts.push('Motos');
    else if (filters.vehicleType === 'van')  parts.push('Vans & Camions');
    else if (filters.vehicleType === 'ev')   parts.push('Véhicules électriques');
    else                                      parts.push('Véhicules');
    if (filters.make) parts.push(filters.make);
    if (filters.condition === 'new') parts.push('neufs');
    else if (filters.condition === 'used') parts.push("d'occasion");
    if (filters.location) parts.push(`à ${filters.location}`);
    else parts.push("en Côte d'Ivoire");
    return parts.join(' ');
  })();
  const seoDesc = (() => {
    const typeName = filters.vehicleType === 'car' ? 'voitures' : filters.vehicleType === 'motorbike' ? 'motos' : filters.vehicleType === 'van' ? 'vans et camions' : filters.vehicleType === 'ev' ? 'véhicules électriques' : 'véhicules';
    const makeStr = filters.make ? ` ${filters.make}` : '';
    const locStr  = filters.location ? ` à ${filters.location}` : " en Côte d'Ivoire";
    return `${total.toLocaleString('fr-FR')} annonce${total !== 1 ? 's' : ''} de${makeStr} ${typeName}${locStr} sur AutoMoto. Comparez les prix, contactez directement les vendeurs.`;
  })();

  return (
    <div className="container mx-auto px-4 py-5 sm:py-8 flex flex-col md:flex-row gap-8">
      <SeoHead
        title={seoTitle}
        description={seoDesc}
        canonicalPath="/listings"
      />
      {/* Mobile filter toggle */}
      <div className="md:hidden flex items-center justify-between mb-3">
        <button type="button" onClick={() => setShowFilters(f => !f)}
          className="flex items-center gap-2 px-4 py-2 rounded-xl border border-border text-sm font-medium hover:bg-muted transition-colors">
          <Filter className="w-4 h-4" />
          {showFilters ? 'Masquer les filtres' : 'Afficher les filtres'}
          {hasAnyFilter && <span className="ml-1 w-4 h-4 rounded-full bg-primary text-primary-foreground text-[9px] font-bold flex items-center justify-center">{Object.values(filters).filter(Boolean).length}</span>}
        </button>
        {hasAnyFilter && (
          <button onClick={resetAll} className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-0.5 transition-colors">
            <X className="w-3 h-3" />Effacer
          </button>
        )}
      </div>

      {/* Sidebar Filters */}
      <aside className={`w-full md:w-64 shrink-0 space-y-4 ${showFilters ? 'block' : 'hidden'} md:block`}>
        <div className="bg-card border rounded-xl p-5 shadow-sm sticky top-20 max-h-[calc(100vh-6rem)] overflow-y-auto">
          <div className="flex items-center justify-between mb-4 border-b pb-2">
            <div className="flex items-center gap-2 font-bold text-base">
              <Filter className="w-4 h-4" /> Filtres
            </div>
            {hasAnyFilter && (
              <button onClick={resetAll} className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-0.5 transition-colors">
                <X className="w-3 h-3" />Effacer
              </button>
            )}
          </div>

          <div className="space-y-4">

            {/* Free-text search */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-muted-foreground tracking-wide">Recherche libre</label>
              <Input
                className="text-sm h-9"
                placeholder="Ex: Lexus RX, Toyota…"
                value={searchInput}
                onChange={e => setSearchInput(e.target.value)}
              />
            </div>

            {/* Sort */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-muted-foreground tracking-wide">Tri</label>
              <Select value={filters.sort || 'newest'} onValueChange={v => set('sort', v === 'newest' ? '' : v)}>
                <SelectTrigger className="text-sm h-9"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="newest">Plus récents</SelectItem>
                  <SelectItem value="price_asc">Prix croissant</SelectItem>
                  <SelectItem value="price_desc">Prix décroissant</SelectItem>
                  <SelectItem value="mileage_asc">Km croissant</SelectItem>
                  <SelectItem value="views">Plus vus</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Type */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-muted-foreground tracking-wide">Type</label>
              <Select value={filters.vehicleType || 'all'} onValueChange={v => set('vehicleType', v)}>
                <SelectTrigger className="text-sm h-9"><SelectValue placeholder="Tous" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tous</SelectItem>
                  <SelectItem value="car">Voiture</SelectItem>
                  <SelectItem value="motorbike">Moto</SelectItem>
                  <SelectItem value="van">Van/Camion</SelectItem>
                  <SelectItem value="ev">Électrique</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Condition */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-muted-foreground tracking-wide">État</label>
              <Select value={filters.condition || 'all'} onValueChange={v => set('condition', v)}>
                <SelectTrigger className="text-sm h-9"><SelectValue placeholder="Tous" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tous</SelectItem>
                  <SelectItem value="new">Neuf</SelectItem>
                  <SelectItem value="used">Occasion</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Fuel — hide for EV filter */}
            {filters.vehicleType !== 'ev' && (
              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase text-muted-foreground tracking-wide">Carburant</label>
                <Select value={filters.fuelType || 'all'} onValueChange={v => set('fuelType', v)}>
                  <SelectTrigger className="text-sm h-9"><SelectValue placeholder="Tous" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Tous</SelectItem>
                    <SelectItem value="essence">Essence</SelectItem>
                    <SelectItem value="diesel">Diesel</SelectItem>
                    <SelectItem value="hybride">Hybride</SelectItem>
                    <SelectItem value="gpl">GPL</SelectItem>
                    <SelectItem value="autre">Autre</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* Make */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-muted-foreground tracking-wide">Marque</label>
              <MakeAutocomplete value={filters.make} onChange={v => setFilters(f => ({ ...f, make: v, model: '' }))} />
            </div>

            {/* Make — change resets model */}
            {/* Model */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-muted-foreground tracking-wide">Modèle</label>
              <ModelAutocomplete make={filters.make} value={filters.model} onChange={v => set('model', v)} />
            </div>

            {/* Price range */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-muted-foreground tracking-wide">Prix (FCFA)</label>
              <div className="flex gap-2">
                <Input className="text-sm h-9" type="number" placeholder="Min" value={filters.minPrice} onChange={e => set('minPrice', e.target.value)} />
                <Input className="text-sm h-9" type="number" placeholder="Max" value={filters.maxPrice} onChange={e => {
      const val = e.target.value;
      if (val && filters.minPrice && Number(val) < Number(filters.minPrice)) {
        toast({ title: 'Prix invalide', description: 'Le prix max doit être supérieur au prix min.', variant: 'destructive' });
        return;
      }
      set('maxPrice', val);
    }} />
              </div>
            </div>

            {/* Year range */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-muted-foreground tracking-wide">Année</label>
              <div className="flex gap-2">
                <Select value={filters.minYear || 'any'} onValueChange={v => set('minYear', v === 'any' ? '' : v)}>
                  <SelectTrigger className="text-sm h-9"><SelectValue placeholder="De" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="any">De</SelectItem>
                    {YEARS.map(y => <SelectItem key={y} value={y}>{y}</SelectItem>)}
                  </SelectContent>
                </Select>
                <Select value={filters.maxYear || 'any'} onValueChange={v => set('maxYear', v === 'any' ? '' : v)}>
                  <SelectTrigger className="text-sm h-9"><SelectValue placeholder="À" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="any">À</SelectItem>
                    {YEARS.map(y => <SelectItem key={y} value={y}>{y}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* City */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-muted-foreground tracking-wide">Ville</label>
              <input
                type="text"
                list="city-options-listings"
                placeholder="Toutes les villes"
                value={filters.location || ''}
                onChange={e => set('location', e.target.value)}
                className="w-full text-sm h-9 rounded-md border border-input bg-background px-3 focus:outline-none focus:ring-2 focus:ring-ring"
              />
              <datalist id="city-options-listings">
                {CITY_OPTIONS.map(c => <option key={c} value={c} />)}
              </datalist>
            </div>

            {/* Km max */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-muted-foreground tracking-wide">Kilométrage max</label>
              <Select value={filters.maxMileage || 'any'} onValueChange={v => set('maxMileage', v === 'any' ? '' : v)}>
                <SelectTrigger className="text-sm h-9"><SelectValue placeholder="Tous km" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="any">Tous km</SelectItem>
                  <SelectItem value="30000">Moins de 30 000 km</SelectItem>
                  <SelectItem value="60000">Moins de 60 000 km</SelectItem>
                  <SelectItem value="100000">Moins de 100 000 km</SelectItem>
                  <SelectItem value="150000">Moins de 150 000 km</SelectItem>
                  <SelectItem value="200000">Moins de 200 000 km</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Transmission */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-muted-foreground tracking-wide">Boîte de vitesse</label>
              <Select value={filters.transmission || 'all'} onValueChange={v => set('transmission', v)}>
                <SelectTrigger className="text-sm h-9"><SelectValue placeholder="Toutes" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Toutes</SelectItem>
                  <SelectItem value="manual">Manuelle</SelectItem>
                  <SelectItem value="automatic">Automatique</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Color */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-muted-foreground tracking-wide">Couleur</label>
              <Select value={filters.color || 'all'} onValueChange={v => set('color', v === 'all' ? '' : v)}>
                <SelectTrigger className="text-sm h-9"><SelectValue placeholder="Toutes" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Toutes</SelectItem>
                  {[
                    { value: 'blanc',  label: 'Blanc',             hex: '#FFFFFF' },
                    { value: 'noir',   label: 'Noir',              hex: '#1a1a1a' },
                    { value: 'gris',   label: 'Gris / Argent',     hex: '#9ca3af' },
                    { value: 'rouge',  label: 'Rouge',             hex: '#dc2626' },
                    { value: 'bleu',   label: 'Bleu',              hex: '#2563eb' },
                    { value: 'vert',   label: 'Vert',              hex: '#16a34a' },
                    { value: 'beige',  label: 'Beige / Champagne', hex: '#d4b896' },
                    { value: 'marron', label: 'Marron / Bordeaux', hex: '#7c3a2d' },
                    { value: 'orange', label: 'Orange',            hex: '#ea580c' },
                    { value: 'jaune',  label: 'Jaune',             hex: '#eab308' },
                    { value: 'autre',  label: 'Autre',             hex: '#e5e7eb' },
                  ].map(c => (
                    <SelectItem key={c.value} value={c.value}>
                      <span className="flex items-center gap-2">
                        <span className="w-3 h-3 rounded-full flex-shrink-0 border border-gray-300" style={{ backgroundColor: c.hex }} />
                        {c.label}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Nombre de portes */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-muted-foreground tracking-wide">Nombre de portes</label>
              <Select value={filters.doors || 'any'} onValueChange={v => set('doors', v === 'any' ? '' : v)}>
                <SelectTrigger className="text-sm h-9"><SelectValue placeholder="Tous" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="any">Tous</SelectItem>
                  <SelectItem value="2">2 portes</SelectItem>
                  <SelectItem value="3">3 portes</SelectItem>
                  <SelectItem value="4">4 portes</SelectItem>
                  <SelectItem value="5">5 portes</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Carrosserie (body type) */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-muted-foreground tracking-wide">Carrosserie</label>
              <div className="overflow-x-auto pb-1">
                <div className="flex gap-2 w-max">
                  {[
                    { value: '',          emoji: '🚘', label: 'Tous' },
                    { value: 'berline',   emoji: '🚗', label: 'Berline' },
                    { value: 'suv',       emoji: '🚙', label: 'SUV' },
                    { value: 'hatchback', emoji: '🏎️', label: 'Citadine' },
                    { value: 'break',     emoji: '🚐', label: 'Break' },
                    { value: 'coupe',     emoji: '🏎️', label: 'Coupé' },
                    { value: 'cabriolet', emoji: '🚗', label: 'Cabriolet' },
                    { value: 'monospace', emoji: '🚌', label: 'Monospace' },
                    { value: 'pick-up',   emoji: '🛻', label: 'Pick-up' },
                    { value: 'utilitaire',emoji: '🚛', label: 'Utilitaire' },
                  ].map(({ value, emoji, label }) => {
                    const active = (filters.bodyType || '') === value;
                    return (
                      <button
                        key={value || 'all'}
                        type="button"
                        onClick={() => set('bodyType', active && value !== '' ? '' : value)}
                        className={`flex flex-col items-center gap-1 px-3 py-2 rounded-xl border text-xs whitespace-nowrap transition-colors ${
                          active
                            ? 'border-primary bg-primary/10 text-primary font-semibold'
                            : 'border-gray-200 hover:border-gray-300 text-muted-foreground'
                        }`}
                      >
                        <span className="text-lg leading-none">{emoji}</span>
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Type d'annonce */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase text-muted-foreground tracking-wide">Type d'annonce</label>
              <div className="flex gap-2">
                {[
                  { value: '',        label: 'Tout' },
                  { value: 'sale',    label: '🏷️ À vendre' },
                  { value: 'rental',  label: '🔑 À louer' },
                ].map(opt => {
                  const active = (filters.listingType || '') === opt.value;
                  return (
                    <button
                      key={opt.value || 'all'}
                      type="button"
                      onClick={() => set('listingType', active && opt.value !== '' ? '' : opt.value)}
                      className={`flex-1 py-1.5 px-2 rounded-lg border text-xs font-medium transition-colors ${
                        active
                          ? 'border-primary bg-primary/10 text-primary'
                          : 'border-gray-200 hover:border-gray-300 text-muted-foreground'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Options de location — visible when rental filter is active (or no type filter) */}
            {(filters.listingType === 'rental' || !filters.listingType) && (
              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase text-muted-foreground tracking-wide">Options de location</label>
                <div className="flex flex-col gap-1.5">
                  {([
                    { key: 'driver',       label: '👤 Avec chauffeur' },
                    { key: 'gps',          label: '📍 GPS / Navigation' },
                    { key: 'insurance',    label: '🛡 Assurance incluse' },
                    { key: 'unlimited_km', label: '♾ Km illimité' },
                    { key: 'ac',           label: '❄ Climatisation' },
                    { key: 'fuel',         label: '⛽ Carburant inclus' },
                  ] as const).map(({ key, label }) => {
                    const active = (filters.amenities || '').split(',').filter(Boolean).includes(key);
                    return (
                      <label key={key} className="flex items-center gap-2 cursor-pointer select-none">
                        <input type="checkbox" checked={active}
                          onChange={e => {
                            const cur = (filters.amenities || '').split(',').filter(Boolean);
                            const next = e.target.checked ? [...cur, key] : cur.filter((k: string) => k !== key);
                            setFilters(f => ({ ...f, amenities: next.join(',') }));
                          }}
                          className="rounded border-border text-primary" />
                        <span className="text-sm">{label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Première main / Sous garantie */}
            <div className="space-y-2">
              <label className="text-xs font-semibold uppercase text-muted-foreground tracking-wide">Options</label>
              <div className="flex flex-col gap-1.5">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={filters.firstOwner === 'true'}
                    onChange={e => set('firstOwner', e.target.checked ? 'true' : '')}
                    className="rounded border-border"
                  />
                  <span className="text-sm">Première main</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={filters.hasWarranty === 'true'}
                    onChange={e => set('hasWarranty', e.target.checked ? 'true' : '')}
                    className="rounded border-border"
                  />
                  <span className="text-sm">Sous garantie</span>
                </label>
              </div>
            </div>

          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-grow min-w-0">
        <div className="mb-4 flex items-center justify-between gap-2">
          <h1 className="text-2xl font-bold">
            {filters.vehicleType === 'car'       ? 'Voitures' :
             filters.vehicleType === 'motorbike' ? 'Motos' :
             filters.vehicleType === 'van'        ? 'Vans & Camions' :
             filters.vehicleType === 'ev'         ? 'Véhicules électriques' :
             'Toutes les annonces'}
          </h1>
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground text-sm hidden sm:inline">{total.toLocaleString('fr-FR')} résultat{total !== 1 ? 's' : ''}</span>
            {/* Save search as alert */}
            {isAuthenticated && (
              <button
                type="button"
                disabled={alertSaving || alertSaved}
                onClick={async () => {
                  const activeFilters = Object.entries(filters).filter(([, v]) => v !== '');
                  if (activeFilters.length === 0) {
                    toast({ title: 'Ajoutez des filtres pour créer une alerte', variant: 'destructive' });
                    return;
                  }
                  const parts: string[] = [];
                  if (filters.vehicleType) parts.push({ car: 'Voitures', motorbike: 'Motos', van: 'Vans', ev: 'Électriques' }[filters.vehicleType] ?? filters.vehicleType);
                  if (filters.make) parts.push(filters.make);
                  if (filters.condition) parts.push(filters.condition === 'new' ? 'Neuf' : 'Occasion');
                  if (filters.maxPrice) parts.push(`≤ ${Number(filters.maxPrice).toLocaleString('fr-FR')} FCFA`);
                  if (filters.location) parts.push(filters.location);
                  if (filters.q) parts.push(`"${filters.q}"`);
                  const label = parts.length ? parts.join(' · ') : 'Recherche personnalisée';
                  setAlertSaving(true);
                  try {
                    await fetch('/api/search-alerts', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('automoto_token') ?? ''}` },
                      body: JSON.stringify({ label, ...filters }),
                    });
                    setAlertSaved(true);
                    toast({ title: '🔔 Alerte créée', description: 'Retrouvez-la dans Mon Compte → Mes alertes.' });
                    setTimeout(() => setAlertSaved(false), 4000);
                  } catch {
                    toast({ title: 'Erreur lors de la création de l\'alerte', variant: 'destructive' });
                  } finally {
                    setAlertSaving(false);
                  }
                }}
                className={`flex items-center gap-1.5 h-8 px-3 rounded-lg border text-xs font-medium transition-colors ${alertSaved ? 'border-green-300 bg-green-50 text-green-700' : 'border-border text-muted-foreground hover:border-accent hover:text-accent'}`}
                title="Créer une alerte pour ces filtres"
              >
                {alertSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : alertSaved ? <Check className="w-3.5 h-3.5" /> : <Bell className="w-3.5 h-3.5" />}
                {alertSaved ? 'Alerte créée' : 'Créer une alerte'}
              </button>
            )}
            {/* Sort selector — visible on all screens so mobile doesn't need to open sidebar */}
            <select
              value={filters.sort || ''}
              onChange={e => set('sort', e.target.value)}
              className="text-xs h-8 rounded-lg border border-border bg-card px-2 pr-6 cursor-pointer focus:outline-none focus:ring-1 focus:ring-accent appearance-none"
              aria-label="Trier par"
            >
              <option value="">Trier par</option>
              <option value="newest">Plus récents</option>
              <option value="price_asc">Prix croissant</option>
              <option value="price_desc">Prix décroissant</option>
              <option value="mileage_asc">Km croissant</option>
              <option value="views">Plus vus</option>
            </select>
            {/* View mode toggle */}
            <div className="flex items-center border border-border rounded-lg overflow-hidden h-8">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                title="Vue liste"
                className={`flex items-center justify-center w-8 h-8 transition-colors ${viewMode === 'list' ? 'bg-primary text-primary-foreground' : 'bg-card text-muted-foreground hover:bg-muted'}`}
              >
                <LayoutList className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('map')}
                title="Vue carte"
                className={`flex items-center justify-center w-8 h-8 transition-colors ${viewMode === 'map' ? 'bg-primary text-primary-foreground' : 'bg-card text-muted-foreground hover:bg-muted'}`}
              >
                <Map className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
        <span className="text-muted-foreground text-xs sm:hidden mb-3 block">{total.toLocaleString('fr-FR')} résultat{total !== 1 ? 's' : ''}</span>

        {/* Active filter chips — shown on all screen sizes when filters are applied */}
        {hasAnyFilter && (
          <div className="flex flex-wrap gap-2 mb-4">
            {filters.make        && <button type="button" onClick={() => set('make', '')}        className="inline-flex items-center gap-1 h-7 px-2.5 rounded-full bg-primary/10 text-primary text-xs font-medium border border-primary/20 hover:bg-primary/20 transition-colors"><X className="w-3 h-3" />{filters.make}</button>}
            {filters.model       && <button type="button" onClick={() => set('model', '')}       className="inline-flex items-center gap-1 h-7 px-2.5 rounded-full bg-primary/10 text-primary text-xs font-medium border border-primary/20 hover:bg-primary/20 transition-colors"><X className="w-3 h-3" />{filters.model}</button>}
            {filters.condition   && <button type="button" onClick={() => set('condition', '')}   className="inline-flex items-center gap-1 h-7 px-2.5 rounded-full bg-primary/10 text-primary text-xs font-medium border border-primary/20 hover:bg-primary/20 transition-colors"><X className="w-3 h-3" />{filters.condition === 'new' ? 'Neuf' : 'Occasion'}</button>}
            {filters.fuelType    && <button type="button" onClick={() => set('fuelType', '')}    className="inline-flex items-center gap-1 h-7 px-2.5 rounded-full bg-primary/10 text-primary text-xs font-medium border border-primary/20 hover:bg-primary/20 transition-colors"><X className="w-3 h-3" />{filters.fuelType.charAt(0).toUpperCase() + filters.fuelType.slice(1)}</button>}
            {filters.minPrice    && <button type="button" onClick={() => set('minPrice', '')}    className="inline-flex items-center gap-1 h-7 px-2.5 rounded-full bg-primary/10 text-primary text-xs font-medium border border-primary/20 hover:bg-primary/20 transition-colors"><X className="w-3 h-3" />Min {Number(filters.minPrice).toLocaleString('fr-FR')} F</button>}
            {filters.maxPrice    && <button type="button" onClick={() => set('maxPrice', '')}    className="inline-flex items-center gap-1 h-7 px-2.5 rounded-full bg-primary/10 text-primary text-xs font-medium border border-primary/20 hover:bg-primary/20 transition-colors"><X className="w-3 h-3" />Max {Number(filters.maxPrice).toLocaleString('fr-FR')} F</button>}
            {filters.minYear     && <button type="button" onClick={() => set('minYear', '')}     className="inline-flex items-center gap-1 h-7 px-2.5 rounded-full bg-primary/10 text-primary text-xs font-medium border border-primary/20 hover:bg-primary/20 transition-colors"><X className="w-3 h-3" />Après {filters.minYear}</button>}
            {filters.maxYear     && <button type="button" onClick={() => set('maxYear', '')}     className="inline-flex items-center gap-1 h-7 px-2.5 rounded-full bg-primary/10 text-primary text-xs font-medium border border-primary/20 hover:bg-primary/20 transition-colors"><X className="w-3 h-3" />Avant {filters.maxYear}</button>}
            {filters.location    && <button type="button" onClick={() => set('location', '')}    className="inline-flex items-center gap-1 h-7 px-2.5 rounded-full bg-primary/10 text-primary text-xs font-medium border border-primary/20 hover:bg-primary/20 transition-colors"><X className="w-3 h-3" />{filters.location}</button>}
            {filters.maxMileage  && <button type="button" onClick={() => set('maxMileage', '')}  className="inline-flex items-center gap-1 h-7 px-2.5 rounded-full bg-primary/10 text-primary text-xs font-medium border border-primary/20 hover:bg-primary/20 transition-colors"><X className="w-3 h-3" />{'<'} {Number(filters.maxMileage).toLocaleString('fr-FR')} km</button>}
            {filters.transmission && filters.transmission !== 'all' && <button type="button" onClick={() => set('transmission', '')} className="inline-flex items-center gap-1 h-7 px-2.5 rounded-full bg-primary/10 text-primary text-xs font-medium border border-primary/20 hover:bg-primary/20 transition-colors"><X className="w-3 h-3" />{filters.transmission === 'automatic' ? 'Automatique' : 'Manuelle'}</button>}
            {filters.color       && <button type="button" onClick={() => set('color', '')}       className="inline-flex items-center gap-1 h-7 px-2.5 rounded-full bg-primary/10 text-primary text-xs font-medium border border-primary/20 hover:bg-primary/20 transition-colors"><X className="w-3 h-3" />{filters.color.charAt(0).toUpperCase() + filters.color.slice(1)}</button>}
            {filters.doors        && <button type="button" onClick={() => set('doors', '')}        className="inline-flex items-center gap-1 h-7 px-2.5 rounded-full bg-primary/10 text-primary text-xs font-medium border border-primary/20 hover:bg-primary/20 transition-colors"><X className="w-3 h-3" />{filters.doors} portes</button>}
            {filters.firstOwner  === 'true' && <button type="button" onClick={() => set('firstOwner', '')}  className="inline-flex items-center gap-1 h-7 px-2.5 rounded-full bg-primary/10 text-primary text-xs font-medium border border-primary/20 hover:bg-primary/20 transition-colors"><X className="w-3 h-3" />1er propriétaire</button>}
            {filters.hasWarranty === 'true' && <button type="button" onClick={() => set('hasWarranty', '')} className="inline-flex items-center gap-1 h-7 px-2.5 rounded-full bg-primary/10 text-primary text-xs font-medium border border-primary/20 hover:bg-primary/20 transition-colors"><X className="w-3 h-3" />Sous garantie</button>}
            {filters.q           && <button type="button" onClick={() => set('q', '')}           className="inline-flex items-center gap-1 h-7 px-2.5 rounded-full bg-primary/10 text-primary text-xs font-medium border border-primary/20 hover:bg-primary/20 transition-colors"><X className="w-3 h-3" />&quot;{filters.q}&quot;</button>}
          </div>
        )}

        {isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3, 4, 5, 6].map(i => <div key={i} className="h-80 bg-muted animate-pulse rounded-xl" />)}
          </div>
        ) : isError ? (
          <div className="text-center py-20 bg-destructive/5 rounded-xl border border-destructive/20">
            <p className="text-destructive font-medium">Impossible de charger les annonces.</p>
            <p className="text-sm text-muted-foreground mt-1">Vérifiez votre connexion et réessayez.</p>
            <Button variant="outline" className="mt-4" onClick={() => window.location.reload()}>Réessayer</Button>
          </div>
        ) : listingsData?.items && listingsData.items.length > 0 ? (
          <>
            {listingsData?.total > 0 && (
              <p className="text-sm text-muted-foreground mb-3">
                {listingsData.total.toLocaleString('fr-FR')} annonce{listingsData.total > 1 ? 's' : ''} trouvée{listingsData.total > 1 ? 's' : ''}
                {viewMode === 'map' && <span className="ml-2 text-xs text-muted-foreground">— Vue par localisation</span>}
              </p>
            )}
            {viewMode === 'map' ? (
              <ListingsMap listings={listingsData.items as unknown as MapListing[]} />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {listingsData.items.map(listing => (
                  <ListingCard key={listing.id} listing={listing} onQuickView={setQuickViewId} />
                ))}
              </div>
            )}

            {/* Pagination — only in list mode */}
            {viewMode === 'list' && pages > 1 && (
              <div className="flex items-center justify-center gap-2 mt-10">
                <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => { setPage(p => p - 1); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
                  <ChevronLeft className="w-4 h-4 mr-1" />Précédent
                </Button>
                <div className="flex items-center gap-1">
                  {Array.from({ length: Math.min(pages, 7) }, (_, i) => {
                    const p = pages <= 7 ? i + 1 : page <= 4 ? i + 1 : page >= pages - 3 ? pages - 6 + i : page - 3 + i;
                    if (p < 1 || p > pages) return null;
                    return (
                      <button key={p} onClick={() => { setPage(p); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
                        className={`w-8 h-8 rounded-lg text-sm font-medium transition-colors ${p === page ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:text-foreground hover:bg-muted'}`}>
                        {p}
                      </button>
                    );
                  })}
                </div>
                <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => { setPage(p => p + 1); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
                  Suivant<ChevronRight className="w-4 h-4 ml-1" />
                </Button>
              </div>
            )}
          </>
        ) : (
          <div className="text-center py-20 bg-muted/30 rounded-xl border border-dashed">
            <p className="text-lg text-muted-foreground">Aucune annonce ne correspond à vos critères.</p>
            {(filters.make || filters.model || filters.city || filters.minPrice || filters.maxPrice) && (
              <div className="flex flex-wrap items-center justify-center gap-2 mt-3">
                {filters.model && (
                  <button onClick={() => set('model', '')} className="text-xs px-3 py-1.5 rounded-lg bg-accent/10 text-accent border border-accent/20 hover:bg-accent/20 transition-colors">
                    Essayer sans le modèle "{filters.model}"
                  </button>
                )}
                {filters.make && !filters.model && (
                  <button onClick={() => { set('make', ''); set('model', ''); }} className="text-xs px-3 py-1.5 rounded-lg bg-accent/10 text-accent border border-accent/20 hover:bg-accent/20 transition-colors">
                    Essayer sans la marque "{filters.make}"
                  </button>
                )}
                {filters.city && (
                  <button onClick={() => set('city', '')} className="text-xs px-3 py-1.5 rounded-lg bg-accent/10 text-accent border border-accent/20 hover:bg-accent/20 transition-colors">
                    Essayer dans toute la Côte d'Ivoire
                  </button>
                )}
                {(filters.minPrice || filters.maxPrice) && (
                  <button onClick={() => { set('minPrice', ''); set('maxPrice', ''); }} className="text-xs px-3 py-1.5 rounded-lg bg-accent/10 text-accent border border-accent/20 hover:bg-accent/20 transition-colors">
                    Effacer la plage de prix
                  </button>
                )}
              </div>
            )}
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 mt-4">
              {hasAnyFilter && (
                <Button variant="outline" onClick={resetAll}>
                  Réinitialiser les filtres
                </Button>
              )}
              {hasAnyFilter && (
                <button
                  onClick={async () => {
                    try {
                      const label = [filters.make, filters.model, filters.city].filter(Boolean).join(' ') || 'Mes critères';
                      await fetch('/api/search-alerts', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('automoto_token') ?? ''}` },
                        body: JSON.stringify({ label, ...filters }),
                      });
                      toast({ title: '🔔 Alerte créée !', description: 'Vous serez notifié dès qu\'une annonce correspondante est publiée.' });
                    } catch {
                      toast({ title: 'Erreur lors de la création de l\'alerte', variant: 'destructive' });
                    }
                  }}
                  className="flex items-center gap-2 px-4 py-2 rounded-lg bg-accent text-accent-foreground text-sm font-medium hover:bg-accent/90 transition-colors"
                >
                  <Bell className="w-4 h-4" /> Créer une alerte pour ces critères
                </button>
              )}
            </div>
          </div>
        )}
      </main>

      <QuickViewModal id={quickViewId} onClose={() => setQuickViewId(null)} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// QuickViewModal
// ---------------------------------------------------------------------------
function QuickViewModal({ id, onClose }: { id: number | null; onClose: () => void }) {
  const [, setLocation] = useLocation();
  const { isAuthenticated } = useAuth();
  const { toast } = useToast();
  const startConversation = useStartConversation();
  const [contacting, setContacting] = useState(false);

  const { data: listing, isLoading } = useGetListing(id as number);

  const handleContact = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!isAuthenticated) { onClose(); setLocation('/login'); return; }
    if (!listing) return;
    setContacting(true);
    try {
      const conv = await startConversation.mutateAsync({ data: { listingId: listing.id } });
      onClose();
      setLocation(`/messages/${conv.id}`);
    } catch (err: any) {
      if (err?.status === 403) {
        onClose();
        setLocation(`/listings/${listing.id}`);
        return;
      }
      toast({ title: 'Erreur', description: 'Impossible de démarrer la conversation.', variant: 'destructive' });
    } finally {
      setContacting(false);
    }
  };

  const images = listing?.images ?? [];
  const previewImages = images.slice(0, 3);

  return (
    <Dialog open={id !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-lg w-full">
        {isLoading || !listing ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle className="text-lg font-bold leading-tight pr-6">{listing.title}</DialogTitle>
            </DialogHeader>

            {/* Image grid */}
            {previewImages.length > 0 && (
              <div className={`grid gap-1.5 ${previewImages.length === 1 ? 'grid-cols-1' : previewImages.length === 2 ? 'grid-cols-2' : 'grid-cols-3'}`}>
                {previewImages.map((img, i) => (
                  <div key={i} className={`relative overflow-hidden rounded-lg bg-muted ${previewImages.length === 1 ? 'aspect-[16/9]' : 'aspect-square'}`}>
                    <img src={img} alt={`${listing.title} ${i + 1}`} className="w-full h-full object-cover" />
                    {i === 2 && images.length > 3 && (
                      <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
                        <span className="text-white font-bold text-sm">+{images.length - 3}</span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Price */}
            <div className="flex items-center gap-2 flex-wrap">
              <PriceDisplay price={listing.price} originalPrice={(listing as any).originalPrice} className="text-2xl" />
              {(listing as any).isNegotiable && (
                <span className="text-[10px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-1.5 py-0.5">Négociable</span>
              )}
            </div>

            {/* Key specs */}
            <div className="grid grid-cols-2 gap-2 text-sm text-muted-foreground">
              {listing.make && listing.model && (
                <div className="flex items-center gap-1.5">
                  <Eye className="w-4 h-4 text-primary/70 shrink-0" />
                  <span className="font-medium text-foreground">{listing.make} {listing.model}</span>
                </div>
              )}
              <div className="flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-primary/70 shrink-0" />
                <span>{listing.year}</span>
              </div>
              {(listing as any).mileage != null && (
                <div className="flex items-center gap-1.5">
                  <Gauge className="w-4 h-4 text-primary/70 shrink-0" />
                  <span>{(listing as any).mileage.toLocaleString('fr-FR')} km</span>
                </div>
              )}
              {(listing as any).fuelType && (
                <div className="flex items-center gap-1.5">
                  <Fuel className="w-4 h-4 text-primary/70 shrink-0" />
                  <span className="capitalize">{(listing as any).fuelType === 'gpl' ? 'GPL' : ((listing as any).fuelType as string).charAt(0).toUpperCase() + ((listing as any).fuelType as string).slice(1)}</span>
                </div>
              )}
              {(listing as any).location && (
                <div className="flex items-center gap-1.5 col-span-2">
                  <MapPin className="w-4 h-4 text-primary/70 shrink-0" />
                  <span>{(listing as any).location}</span>
                </div>
              )}
            </div>

            {/* Description snippet */}
            {(listing as any).description && (
              <p className="text-sm text-muted-foreground leading-relaxed line-clamp-3">
                {((listing as any).description as string).slice(0, 200)}{((listing as any).description as string).length > 200 ? '…' : ''}
              </p>
            )}

            {/* Action buttons */}
            <div className="flex gap-2 pt-1">
              <Button
                className="flex-1"
                onClick={() => { onClose(); setLocation(`/listings/${(listing as any).slug || listing.id}`); }}
              >
                Voir l&apos;annonce complète
              </Button>
              <Button
                variant="outline"
                className="flex-1"
                onClick={handleContact}
                disabled={contacting}
              >
                {contacting ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : null}
                Contacter
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
