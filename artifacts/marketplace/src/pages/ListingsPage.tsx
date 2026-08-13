import React, { useState, useEffect } from 'react';
import { useLocation } from 'wouter';
import SeoHead from '@/components/SeoHead';
import { useGetListings } from '@workspace/api-client-react';
import ListingCard from '@/components/ListingCard';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Filter, Loader2, ChevronLeft, ChevronRight, X, Bell, BellOff, Check } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';

const CITY_OPTIONS = ['Abidjan', 'Bouaké', 'Daloa', 'Korhogo', 'Yamoussoukro', 'San-Pédro', 'Man', 'Divo', 'Gagnoa', 'Abengourou'];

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
    sort:        searchParams.get('sort')        || '',
    q:           searchParams.get('q')           || '',
    sellerId:    searchParams.get('sellerId')    || '',
    maxMileage:  searchParams.get('maxMileage')  || '',
    transmission: searchParams.get('transmission') || '',
    color:        searchParams.get('color')        || '',
    firstOwner:  searchParams.get('firstOwner')  || '',
    hasWarranty: searchParams.get('hasWarranty') || '',
    doors:       searchParams.get('doors')       || '',
  });
  const [searchInput, setSearchInput] = useState(searchParams.get('q') || '');
  const [page, setPage] = useState(1);
  const [showFilters, setShowFilters] = useState(false);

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
      sort:        sp.get('sort')        || '',
      q:           sp.get('q')           || '',
      sellerId:    sp.get('sellerId')    || '',
      maxMileage:  sp.get('maxMileage')  || '',
      transmission: sp.get('transmission') || '',
      color:        sp.get('color')        || '',
      firstOwner:  sp.get('firstOwner')  || '',
      hasWarranty: sp.get('hasWarranty') || '',
      doors:       sp.get('doors')       || '',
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
    setFilters({ vehicleType:'', make:'', model:'', condition:'', fuelType:'', minPrice:'', maxPrice:'', minYear:'', maxYear:'', location:'', sort:'', q:'', sellerId:'', maxMileage:'', transmission:'', color:'', firstOwner:'', hasWarranty:'', doors:'' });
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
              <Select value={filters.location || 'any'} onValueChange={v => set('location', v === 'any' ? '' : v)}>
                <SelectTrigger className="text-sm h-9"><SelectValue placeholder="Toutes villes" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="any">Toutes villes</SelectItem>
                  {CITY_OPTIONS.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                </SelectContent>
              </Select>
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
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {listingsData.items.map(listing => (
                <ListingCard key={listing.id} listing={listing} />
              ))}
            </div>

            {/* Pagination */}
            {pages > 1 && (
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
    </div>
  );
}
