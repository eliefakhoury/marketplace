import React from 'react';
import { SlidersHorizontal, X, LayoutGrid, List, ChevronLeft, ChevronRight, Car, ExternalLink } from 'lucide-react';
import ListingCard from '@/components/ListingCard';
import { plainProps } from '@/lib/textAssist';

interface DealerVehiclesTabProps {
  d: any;
  dealerId: number | undefined;
  listings: any;
  listingsLoading: boolean;
  listingsError: any;
  vehiculeShowBy: string;
  vehiculeShowTag: string;
  vehiculeTypeFilter?: string;
  vehSearch: string;
  vehMake: string;
  vehType: string;
  vehEngine: string;
  vehGearbox: string;
  vehCondition: string;
  vehYear: string;
  vehMinPrice: string;
  vehMaxPrice: string;
  vehMaxKm: string;
  vehFirstOwner: boolean;
  vehWarranty: boolean;
  vehSort: string;
  vehView: string;
  vehPage: number;
  vehiculesLimit: number | null | undefined;
  vehiculesGridClass: string;
  brandCta: string | null | undefined;
  brandCtaRadius: string | undefined;
  brandCtaTextColor: string | undefined;
  brandCtaKind: 'solid' | 'ghost' | 'modern' | undefined;
  brandCtaHover: string | undefined;
  priceStyle?: React.CSSProperties | null;
  priceVariants?: { offer?: string | null; old?: string | null; rental?: string | null } | null;
  _cardRad: number;
  setVehSearch: React.Dispatch<React.SetStateAction<string>>;
  setVehMake: React.Dispatch<React.SetStateAction<string>>;
  setVehType: React.Dispatch<React.SetStateAction<string>>;
  setVehEngine: React.Dispatch<React.SetStateAction<string>>;
  setVehGearbox: React.Dispatch<React.SetStateAction<string>>;
  setVehCondition: React.Dispatch<React.SetStateAction<string>>;
  setVehYear: React.Dispatch<React.SetStateAction<string>>;
  setVehMinPrice: React.Dispatch<React.SetStateAction<string>>;
  setVehMaxPrice: React.Dispatch<React.SetStateAction<string>>;
  setVehMaxKm: React.Dispatch<React.SetStateAction<string>>;
  setVehFirstOwner: React.Dispatch<React.SetStateAction<boolean>>;
  setVehWarranty: React.Dispatch<React.SetStateAction<boolean>>;
  setVehSort: React.Dispatch<React.SetStateAction<string>>;
  setVehView: React.Dispatch<React.SetStateAction<string>>;
  setVehPage: React.Dispatch<React.SetStateAction<number>>;
  setTab: (tab: string) => void;
  setLocation: (path: string) => void;
  t?: (s: string) => string;
}

export default function DealerVehiclesTab({
  d, dealerId, listings, listingsLoading, listingsError,
  vehiculeShowBy, vehiculeShowTag, vehiculeTypeFilter = 'all',
  vehSearch, vehMake, vehType, vehEngine, vehGearbox, vehCondition,
  vehYear, vehMinPrice, vehMaxPrice, vehMaxKm, vehFirstOwner, vehWarranty, vehSort, vehView, vehPage,
  vehiculesLimit, vehiculesGridClass,
  brandCta, brandCtaRadius, brandCtaTextColor, brandCtaKind, brandCtaHover, priceStyle, priceVariants, _cardRad,
  setVehSearch, setVehMake, setVehType, setVehEngine, setVehGearbox, setVehCondition,
  setVehYear, setVehMinPrice, setVehMaxPrice, setVehMaxKm, setVehFirstOwner, setVehWarranty,
  setVehSort, setVehView, setVehPage, setTab, setLocation,
  t = (s) => s,
}: DealerVehiclesTabProps) {
  let allItems = (listings?.items ?? []) as any[];
  // Type filter: applied first so counts, makes, etc. reflect only the chosen kind
  if (vehiculeTypeFilter === 'sale') {
    allItems = allItems.filter((l: any) => l.listingType === 'sale' || l.listingType === 'both' || !l.listingType);
  } else if (vehiculeTypeFilter === 'rental') {
    allItems = allItems.filter((l: any) => l.listingType === 'rental' || l.listingType === 'both');
  }
  if (vehiculeShowBy === 'tag' && vehiculeShowTag) {
    allItems = allItems.filter((l: any) => l.storefrontTag === vehiculeShowTag);
  } else if (vehiculeShowBy === 'random') {
    allItems = [...allItems].sort(() => Math.random() - 0.5);
  }

  const makes       = [...new Set(allItems.map((l:any) => l.make).filter(Boolean))].sort() as string[];
  const years       = [...new Set(allItems.map((l:any) => l.year).filter(Boolean))].sort((a:any,b:any) => b - a) as number[];
  const stockTypes  = [...new Set(allItems.map((l:any) => l.vehicleType).filter(Boolean))].sort() as string[];
  // Normalize fuel spellings so 'electrique'/'électrique'/'electric'/'ev' all count as electric,
  // and 'hybrid'/'hybride' as hybrid — otherwise EVs stored under fuelType never surface as an option.
  const normFuel = (f: any): string => {
    const s = String(f ?? '').toLowerCase().trim();
    if (['ev', 'electrique', 'électrique', 'electric', 'electricite', 'électricité'].includes(s)) return 'ev';
    if (['hybride', 'hybrid', 'hybride rechargeable', 'plug-in hybrid', 'phev'].includes(s)) return 'hybride';
    return s;
  };
  const isElectric = (l: any) => l.vehicleType === 'ev' || normFuel(l.fuelType) === 'ev';
  const stockFuels = [...new Set(allItems.map((l:any) => normFuel(l.fuelType)).filter(Boolean))].sort() as string[];
  const engineOptions: string[] = [
    ...stockFuels,
    ...(allItems.some(isElectric) && !stockFuels.includes('ev') ? ['ev'] : []),
  ];
  const gearboxOptions: string[] = [...new Set(allItems.map((l:any) => l.gearbox).filter(Boolean))].sort() as string[];

  // ── Body-style detection: uses the bodyType field when set, otherwise infers from
  // keywords in title/model, so styles like 4x4/berline/hatchback surface even when
  // the seller never filled in the body-type field. Only styles matching at least one
  // vehicle in stock are offered — no dead options.
  const BODY_STYLES: { key: string; label: string; aliases: string[]; keywords: string[] }[] = [
    { key: 'berline',   label: 'Berline',    aliases: ['berline','sedan','saloon'],            keywords: ['berline','sedan'] },
    { key: 'hatchback', label: 'Hatchback',  aliases: ['hatchback','compacte','citadine'],     keywords: ['hatchback','citadine'] },
    { key: 'suv',       label: 'SUV',        aliases: ['suv','crossover'],                     keywords: ['suv','crossover','cr-v','rav4','x-trail','tucson','sportage'] },
    { key: '4x4',       label: '4x4',        aliases: ['4x4','4wd','awd','tout-terrain'],      keywords: ['4x4','4wd','awd','tout-terrain','tout terrain'] },
    { key: 'break',     label: 'Break',      aliases: ['break','estate','wagon','sw'],         keywords: ['break','estate','wagon'] },
    { key: 'coupe',     label: 'Coupé',      aliases: ['coupe','coupé'],                       keywords: ['coupé','coupe'] },
    { key: 'cabriolet', label: 'Cabriolet',  aliases: ['cabriolet','convertible','roadster'],  keywords: ['cabriolet','convertible','roadster'] },
    { key: 'pickup',    label: 'Pickup',     aliases: ['pickup','pick-up'],                    keywords: ['pickup','pick-up','hilux','ranger','navara','double cabine','simple cabine'] },
    { key: 'minivan',   label: 'Monospace',  aliases: ['minivan','monospace','mpv'],           keywords: ['monospace','minivan'] },
    { key: 'utilitaire',label: 'Utilitaire', aliases: ['utilitaire','fourgon','van'],          keywords: ['utilitaire','fourgon'] },
  ];
  const matchesBody = (l: any, key: string): boolean => {
    const style = BODY_STYLES.find(b => b.key === key);
    if (!style) return false;
    const bt = String(l.bodyType ?? '').toLowerCase().trim();
    if (bt) return style.aliases.includes(bt);
    const text = `${l.title ?? ''} ${l.model ?? ''}`.toLowerCase();
    return style.keywords.some(k => text.includes(k));
  };
  const bodyStyleOptions = BODY_STYLES.filter(b => allItems.some((l: any) => matchesBody(l, b.key)));
  // Full value set accepted by the type dropdown: categories + 'ev' + 'body:<style>'
  const matchesType = (l: any, v: string): boolean => {
    if (v === 'ev') return isElectric(l);
    if (v.startsWith('body:')) return matchesBody(l, v.slice(5));
    return l.vehicleType === v;
  };
  const typeCategoryOpts = stockTypes.filter(vt => vt !== 'ev');
  const allTypeValues: string[] = [
    ...typeCategoryOpts,
    ...(allItems.some(isElectric) ? ['ev'] : []),
    ...bodyStyleOptions.map(b => `body:${b.key}`),
  ];

  // Reconcile active filter values against the current option sets: if the catalogue
  // changes (tag switch, refetch) and a selected value is no longer offered, clear it —
  // otherwise a hidden predicate silently filters the list to zero.
  const hasNewStock  = allItems.some((l: any) => l.condition === 'new');
  const hasUsedStock = allItems.some((l: any) => l.condition === 'used');
  React.useEffect(() => {
    if (allItems.length === 0) return; // don't wipe filters during loading/empty refetch
    if (vehMake    && !makes.includes(vehMake))                setVehMake('');
    if (vehType    && !allTypeValues.includes(vehType))        setVehType('');
    if (vehEngine  && !engineOptions.includes(vehEngine))      setVehEngine('');
    if (vehGearbox && !gearboxOptions.includes(vehGearbox))    setVehGearbox('');
    if (vehCondition === 'new'  && !hasNewStock)               setVehCondition('');
    if (vehCondition === 'used' && !hasUsedStock)              setVehCondition('');
  }, [vehMake, vehType, vehEngine, vehGearbox, vehCondition,
      makes.join('|'), allTypeValues.join('|'), engineOptions.join('|'), gearboxOptions.join('|'),
      hasNewStock, hasUsedStock, allItems.length]);

  const maxStock = allItems.reduce((m:number, l:any) => Math.max(m, l.price ?? 0), 0);
  const budgetBuckets: { label: string; value: string }[] = [];
  if (maxStock > 0) {
    [500000, 1000000, 2000000, 5000000, 10000000, 20000000, 50000000, 100000000]
      .filter(threshold => threshold <= maxStock * 1.1)
      .forEach(threshold => budgetBuckets.push({ label: `< ${(threshold/1000000).toLocaleString('fr-FR')} M`, value: String(threshold) }));
  }

  const VEH_LABELS: Record<string,string> = { car:'Voiture', van:'Van / Camion', motorbike:'Moto', motorcycle:'Moto', ev:'Électrique', truck:'Camion', pickup:'Pickup', minivan:'Minivan' };
  const ENGINE_LABELS: Record<string,string> = { essence:'Essence', diesel:'Diesel', hybride:'Hybride', gpl:'GPL', ev:'Électrique' };

  const filtered = allItems.filter((l:any) => {
    if (vehSearch.trim()) {
      const q = vehSearch.toLowerCase();
      if (!((l.title ?? '').toLowerCase().includes(q) || (l.make ?? '').toLowerCase().includes(q) || (l.model ?? '').toLowerCase().includes(q))) return false;
    }
    if (vehMake && l.make !== vehMake) return false;
    if (vehType && !matchesType(l, vehType)) return false;
    if (vehEngine) {
      if (vehEngine === 'ev') { if (!isElectric(l)) return false; }
      else                    { if (normFuel(l.fuelType) !== vehEngine) return false; }
    }
    if (vehGearbox && l.gearbox !== vehGearbox) return false;
    if (vehCondition && l.condition !== vehCondition) return false;
    if ((vehFirstOwner as boolean) && !l.firstOwner)  return false;
    if ((vehWarranty   as boolean) && !l.hasWarranty) return false;
    if (vehYear     && String(l.year) !== vehYear) return false;
    if (vehMinPrice && l.price < Number(vehMinPrice)) return false;
    if (vehMaxPrice && l.price > Number(vehMaxPrice)) return false;
    if (vehMaxKm && (l.mileage ?? 999999) > Number(vehMaxKm)) return false;
    return true;
  });
  const clearAll = () => { setVehMake(''); setVehType(''); setVehEngine(''); setVehGearbox(''); setVehCondition(''); setVehYear(''); setVehMinPrice(''); setVehMaxPrice(''); setVehSort(''); setVehSearch(''); setVehMaxKm(''); setVehFirstOwner(false); setVehWarranty(false); };
  const hasFilters = !!(vehMake || vehType || vehEngine || vehGearbox || vehCondition || vehYear || vehMinPrice || vehMaxPrice || vehSort || vehSearch.trim() || vehMaxKm || vehFirstOwner || vehWarranty);
  const sortedFiltered = [...filtered].sort((a: any, b: any) => {
    if (vehSort === 'price_asc')  return (a.price ?? 0) - (b.price ?? 0);
    if (vehSort === 'price_desc') return (b.price ?? 0) - (a.price ?? 0);
    if (vehSort === 'year_desc')  return (b.year  ?? 0) - (a.year  ?? 0);
    if (vehSort === 'year_asc')   return (a.year  ?? 0) - (b.year  ?? 0);
    return 0;
  });
  const displayItems = vehSort ? sortedFiltered : filtered;

  const chipClass = (active: boolean) =>
    `h-8 px-3 rounded-lg border text-xs font-medium transition-colors focus:outline-none ${
      active ? '' : 'border-border text-muted-foreground hover:bg-muted'
    }`;
  // Selected chips follow the dealer's global accent color, not the marketplace theme accent
  const chipStyle = (active: boolean): React.CSSProperties | undefined =>
    active && brandCta ? { backgroundColor: brandCta, borderColor: brandCta, color: brandCtaTextColor ?? '#fff' } : undefined;

  return (
    <div className="space-y-6">
      {/* Filter bar */}
      {allItems.length > 0 && (
        <div className="bg-card border border-border rounded-2xl px-4 py-3 flex flex-wrap gap-2 items-center">
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground font-medium shrink-0">
            <SlidersHorizontal className="w-3.5 h-3.5" /> {t('Filtrer')}
          </span>

          {makes.length > 1 && (
            <select value={vehMake} onChange={e => setVehMake(e.target.value)}
              className="h-8 px-2.5 rounded-lg border border-border bg-background text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring">
              <option value="">{t('Toutes marques')}</option>
              {makes.map(m => <option key={m} value={m}>{m}</option>)}
            </select>
          )}

          {allTypeValues.length > 1 && (
            <select value={vehType} onChange={e => setVehType(e.target.value)}
              className="h-8 px-2.5 rounded-lg border border-border bg-background text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring">
              <option value="">{t('Tous types')}</option>
              {(typeCategoryOpts.length > 1 || allItems.some(isElectric)) && (
                <optgroup label={t('Catégorie')}>
                  {typeCategoryOpts.map(vt => <option key={vt} value={vt}>{VEH_LABELS[vt] ? t(VEH_LABELS[vt]) : vt}</option>)}
                  {allItems.some(isElectric) && <option value="ev">{t('Électrique')}</option>}
                </optgroup>
              )}
              {bodyStyleOptions.length > 0 && (
                <optgroup label={t('Carrosserie')}>
                  {bodyStyleOptions.map(b => <option key={b.key} value={`body:${b.key}`}>{t(b.label)}</option>)}
                </optgroup>
              )}
            </select>
          )}

          {engineOptions.length > 1 && (
            <select value={vehEngine} onChange={e => setVehEngine(e.target.value)}
              className="h-8 px-2.5 rounded-lg border border-border bg-background text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring">
              <option value="">{t('Toutes énergies')}</option>
              {engineOptions.map(eng => <option key={eng} value={eng}>{ENGINE_LABELS[eng] ? t(ENGINE_LABELS[eng]) : eng}</option>)}
            </select>
          )}

          {gearboxOptions.length > 1 && (
            <select value={vehGearbox} onChange={e => setVehGearbox(e.target.value)}
              className="h-8 px-2.5 rounded-lg border border-border bg-background text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring">
              <option value="">{t('Toutes boîtes')}</option>
              {gearboxOptions.map(g => (
                <option key={g} value={g}>{g === 'automatic' ? t('Automatique') : g === 'manual' ? t('Manuelle') : g === 'semi-automatic' ? t('Semi-auto') : g}</option>
              ))}
            </select>
          )}

          {(() => {
            const hasNew  = allItems.some((l: any) => l.condition === 'new');
            const hasUsed = allItems.some((l: any) => l.condition === 'used');
            if (!hasNew || !hasUsed) return null;
            return (
              <select value={vehCondition} onChange={e => setVehCondition(e.target.value)}
                className="h-8 px-2.5 rounded-lg border border-border bg-background text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring">
                <option value="">{t('Neuf & occasion')}</option>
                <option value="new">{t('Neuf')}</option>
                <option value="used">{t('Occasion')}</option>
              </select>
            );
          })()}

          {allItems.some((l: any) => l.firstOwner) && (
            <button type="button" onClick={() => setVehFirstOwner(v => !v)} className={chipClass(vehFirstOwner)} style={chipStyle(vehFirstOwner)}>{t('Première main')}</button>
          )}
          {allItems.some((l: any) => l.hasWarranty) && (
            <button type="button" onClick={() => setVehWarranty(v => !v)} className={chipClass(vehWarranty)} style={chipStyle(vehWarranty)}>{t('Sous garantie')}</button>
          )}

          {years.length > 1 && (
            <select value={vehYear} onChange={e => setVehYear(e.target.value)}
              className="h-8 px-2.5 rounded-lg border border-border bg-background text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring">
              <option value="">{t('Toutes années')}</option>
              {years.map(y => <option key={y} value={String(y)}>{y}</option>)}
            </select>
          )}

          {budgetBuckets.length > 0 && (
            <select value={vehMinPrice} onChange={e => setVehMinPrice(e.target.value)}
              className="h-8 px-2.5 rounded-lg border border-border bg-background text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring">
              <option value="">{t('Prix min')}</option>
              {budgetBuckets.map(b => <option key={b.value} value={b.value}>{b.label}</option>)}
            </select>
          )}
          {budgetBuckets.length > 0 && (
            <select value={vehMaxPrice} onChange={e => setVehMaxPrice(e.target.value)}
              className="h-8 px-2.5 rounded-lg border border-border bg-background text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring">
              <option value="">{t('Prix max')}</option>
              {budgetBuckets.map(b => <option key={b.value} value={b.value}>{b.label}</option>)}
            </select>
          )}

          <select value={vehMaxKm} onChange={e => setVehMaxKm(e.target.value)}
            className="h-8 px-2.5 rounded-lg border border-border bg-background text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring">
            <option value="">{t('Tous km')}</option>
            <option value="30000">&lt; 30 000 km</option>
            <option value="60000">&lt; 60 000 km</option>
            <option value="100000">&lt; 100 000 km</option>
            <option value="150000">&lt; 150 000 km</option>
            <option value="200000">&lt; 200 000 km</option>
          </select>

          <select value={vehSort} onChange={e => setVehSort(e.target.value)}
            className="h-8 px-2.5 rounded-lg border border-border bg-background text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring ml-auto">
            <option value="">{t('Trier par')}</option>
            <option value="price_asc">{t('Prix croissant')}</option>
            <option value="price_desc">{t('Prix décroissant')}</option>
            <option value="year_desc">{t('Plus récent')}</option>
            <option value="year_asc">{t('Plus ancien')}</option>
          </select>

          {hasFilters && (
            <button type="button" onClick={clearAll}
              className="h-8 px-2.5 rounded-lg border border-border text-xs text-muted-foreground hover:bg-muted flex items-center gap-1 transition-colors focus:outline-none">
              <X className="w-3 h-3" /> {t('Effacer')}
            </button>
          )}
          <div className="relative">
            <input {...plainProps} type="text" value={vehSearch} onChange={e => setVehSearch(e.target.value)}
              placeholder={t('Titre, marque…')}
              className="h-8 pl-7 pr-3 text-xs border border-border rounded-lg bg-background focus:outline-none focus:ring-1 focus:ring-accent/40 w-36" />
            <svg className="absolute left-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
            {vehSearch && <button type="button" onClick={() => setVehSearch('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"><X className="w-3 h-3"/></button>}
          </div>
          <span className="text-xs text-muted-foreground">{displayItems.length} {displayItems.length !== 1 ? t('véhicules') : t('véhicule')}</span>
          <div className="flex items-center border border-border rounded-lg overflow-hidden h-8 ml-1">
            <button type="button" onClick={() => setVehView('grid')} style={chipStyle(vehView === 'grid')}
              className={`px-2 h-full flex items-center transition-colors ${vehView === 'grid' ? '' : 'bg-background text-muted-foreground hover:bg-muted'}`}
              title={t('Vue grille')}><LayoutGrid className="w-3.5 h-3.5" /></button>
            <button type="button" onClick={() => setVehView('list')} style={chipStyle(vehView === 'list')}
              className={`px-2 h-full flex items-center border-l border-border transition-colors ${vehView === 'list' ? '' : 'bg-background text-muted-foreground hover:bg-muted'}`}
              title={t('Vue liste')}><List className="w-3.5 h-3.5" /></button>
          </div>
        </div>
      )}

      {/* Grid */}
      {listingsLoading ? (
        <div className={vehiculesGridClass}>
          {[1,2,3,4,5,6].map(i => <div key={i} className="h-72 rounded-xl bg-muted animate-pulse" />)}
        </div>
      ) : listingsError ? (
        <div className="text-center py-10 text-muted-foreground text-sm">{t('Impossible de charger les annonces.')}</div>
      ) : displayItems.length > 0 ? (
        (() => {
          const pageSize   = vehiculesLimit ?? displayItems.length;
          const totalPages = Math.ceil(displayItems.length / pageSize);
          const safePage   = Math.min(vehPage, totalPages - 1);
          const pageItems  = displayItems.slice(safePage * pageSize, (safePage + 1) * pageSize);
          return (
            <>
              {vehView === 'list' ? (
                <div className="space-y-3">
                  {pageItems.map((listing: any) => (
                    <div key={listing.id} className="bg-card border border-border rounded-xl overflow-hidden hover:border-primary/30 transition-colors cursor-pointer flex gap-3 p-3"
                      onClick={() => { const slug = listing.dealer?.slug ?? listing.dealerId ?? dealerId; setLocation(`/dealers/${slug}/annonces/${listing.id}?vitrine`); }}>
                      {listing.images?.[0]
                        ? <img src={`/api/objects/${listing.images[0]}`} alt={listing.title} className="w-24 h-20 object-cover rounded-lg flex-shrink-0" loading="lazy" />
                        : <div className="w-24 h-20 rounded-lg bg-muted flex items-center justify-center flex-shrink-0"><Car className="w-8 h-8 text-muted-foreground/40" /></div>
                      }
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-sm leading-snug line-clamp-1">{listing.title || `${listing.make} ${listing.model}`}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">{listing.year} · {listing.mileage ? listing.mileage.toLocaleString('fr-FR') + ' km' : t('Km N/A')} · {listing.location}</p>
                        <p className="text-sm font-bold mt-1" style={{ color: brandCta ?? undefined, ...(priceStyle ?? {}) }}>{listing.price?.toLocaleString('fr-FR')} FCFA</p>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
              <div className={vehiculesGridClass}>
                {pageItems.map((listing: any) => (
                  <ListingCard key={listing.id} listing={listing} accentColor={brandCta} accentRadius={brandCtaRadius} accentTextColor={brandCtaTextColor} accentKind={brandCtaKind} accentHover={brandCtaHover} cardRadius={_cardRad} priceStyle={priceStyle} priceVariants={priceVariants} fromDealerId={dealerId} fromDealerSlug={d.slug} t={t} />
                ))}
              </div>
              )}
              {totalPages > 1 && (
                <div className="flex items-center justify-center gap-3 mt-6">
                  <button type="button" onClick={() => setVehPage(p => Math.max(0, p - 1))} disabled={safePage === 0}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl border border-border text-sm font-medium text-muted-foreground hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed transition-colors focus:outline-none">
                    <ChevronLeft className="w-4 h-4" /> {t('Précédent')}
                  </button>
                  <span className="text-xs text-muted-foreground tabular-nums">{safePage + 1} / {totalPages}</span>
                  <button type="button" onClick={() => setVehPage(p => Math.min(totalPages - 1, p + 1))} disabled={safePage === totalPages - 1}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl border border-border text-sm font-medium text-muted-foreground hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed transition-colors focus:outline-none">
                    {t('Suivant')} <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </>
          );
        })()
      ) : (
        <div className="text-center py-20 text-muted-foreground">
          <Car className="w-10 h-10 mx-auto mb-3 opacity-30" />
          <p className="text-sm italic">
            {hasFilters ? t('Aucun véhicule ne correspond à ces critères.') : t('Aucune annonce active pour le moment.')}
          </p>
          {hasFilters && (
            <button type="button" onClick={clearAll} className="mt-3 text-xs text-accent underline focus:outline-none">{t('Effacer les filtres')}</button>
          )}
          {!hasFilters && (
            <button type="button" onClick={() => setTab('contact')}
              className="mt-4 text-xs px-4 py-2 rounded-lg transition-colors focus:outline-none hover:opacity-90" style={chipStyle(true) ?? { backgroundColor: 'hsl(var(--accent))', color: 'hsl(var(--accent-foreground))' }}>
              {t('Contacter le concessionnaire')}
            </button>
          )}
        </div>
      )}
      {/* External AutoMoto link at bottom of full catalogue */}
      {(listings?.items?.length ?? 0) > 0 && (
        <div className="flex justify-center mt-6 pt-4 border-t border-border/40">
          <a href={`/listings?sellerId=${d.userId}`} target="_blank" rel="noopener noreferrer"
            className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors">
            <ExternalLink className="w-3.5 h-3.5" />
            {t('Voir toutes les annonces sur AutoMoto')}
          </a>
        </div>
      )}
    </div>
  );
}
