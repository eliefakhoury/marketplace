import React, { useState, useEffect } from 'react';
import { useLocation } from 'wouter';
import SeoHead from '@/components/SeoHead';
import { useGetListings } from '@workspace/api-client-react';
import ListingCard from '@/components/ListingCard';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Filter, Loader2, ChevronLeft } from 'lucide-react';

export default function ListingsPage() {
  const [locationStr, setLocation] = useLocation();
  const searchParams = new URLSearchParams(window.location.search);
  
  const [filters, setFilters] = useState({
    vehicleType: searchParams.get('vehicleType') || '',
    make: searchParams.get('make') || '',
    condition: searchParams.get('condition') || '',
    fuelType: searchParams.get('fuelType') || '',
    minPrice: searchParams.get('minPrice') || '',
    maxPrice: searchParams.get('maxPrice') || '',
  });

  const { data: listingsData, isLoading } = useGetListings(
    {
      vehicleType: (filters.vehicleType as any) || undefined,
      make: filters.make || undefined,
      condition: (filters.condition as any) || undefined,
      fuelType: (filters.fuelType as any) || undefined,
      minPrice: filters.minPrice ? Number(filters.minPrice) : undefined,
      maxPrice: filters.maxPrice ? Number(filters.maxPrice) : undefined,
    }
  );

  return (<>
    <div className="bg-white border-b border-gray-200 sticky top-0 z-10">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex items-center gap-3">
        <button onClick={() => setLocation('/')} className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors">
          <ChevronLeft className="w-4 h-4" />Retour
        </button>
        <span className="text-muted-foreground/40">|</span>
        <span className="text-sm font-medium">Annonces</span>
      </div>
    </div>
    <div className="container mx-auto px-4 py-5 sm:py-8 flex flex-col md:flex-row gap-8">
      <SeoHead
        title="Annonces de véhicules en Côte d'Ivoire"
        description="Parcourez des milliers d'annonces de voitures, motos et utilitaires en Côte d'Ivoire. Filtrez par marque, modèle, prix et localisation."
        canonicalPath="/listings"
      />
      {/* Sidebar Filters */}
      <aside className="w-full md:w-64 shrink-0 space-y-6">
        <div className="bg-card border rounded-xl p-5 shadow-sm sticky top-20">
          <div className="flex items-center gap-2 font-bold text-lg mb-4 border-b pb-2">
            <Filter className="w-5 h-5" /> Filtres
          </div>
          
          <div className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Type</label>
              <Select value={filters.vehicleType} onValueChange={(v) => setFilters({...filters, vehicleType: v === 'all' ? '' : v})}>
                <SelectTrigger><SelectValue placeholder="Tous" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tous</SelectItem>
                  <SelectItem value="car">Voiture</SelectItem>
                  <SelectItem value="motorbike">Moto</SelectItem>
                  <SelectItem value="van">Van/Camion</SelectItem>
                  <SelectItem value="ev">Électrique</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">État</label>
              <Select value={filters.condition} onValueChange={(v) => setFilters({...filters, condition: v === 'all' ? '' : v})}>
                <SelectTrigger><SelectValue placeholder="Tous" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tous</SelectItem>
                  <SelectItem value="new">Neuf</SelectItem>
                  <SelectItem value="used">Occasion</SelectItem>
                </SelectContent>
              </Select>
            </div>
            
            {/* Hide fuel filter for electric-only browsing */}
            {filters.vehicleType !== 'ev' && (
              <div className="space-y-2">
                <label className="text-sm font-medium">Carburant</label>
                <Select value={filters.fuelType} onValueChange={(v) => setFilters({...filters, fuelType: v === 'all' ? '' : v})}>
                  <SelectTrigger><SelectValue placeholder="Tous" /></SelectTrigger>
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

            <div className="space-y-2">
              <label className="text-sm font-medium">Marque</label>
              <Input 
                placeholder="Ex: Toyota" 
                value={filters.make}
                onChange={(e) => setFilters({...filters, make: e.target.value})}
              />
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Prix Max (FCFA)</label>
              <Input 
                type="number"
                placeholder="Ex: 5000000" 
                value={filters.maxPrice}
                onChange={(e) => setFilters({...filters, maxPrice: e.target.value})}
              />
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-grow">
        <div className="mb-6 flex flex-col sm:flex-row sm:justify-between sm:items-end gap-2">
          <h1 className="text-3xl font-bold">Toutes les annonces</h1>
          <span className="text-muted-foreground text-sm sm:text-base">{listingsData?.total || 0} résultats</span>
        </div>

        {isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3, 4, 5, 6].map(i => <div key={i} className="h-80 bg-muted animate-pulse rounded-xl" />)}
          </div>
        ) : listingsData?.items && listingsData.items.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {listingsData.items.map(listing => (
              <ListingCard key={listing.id} listing={listing} />
            ))}
          </div>
        ) : (
          <div className="text-center py-20 bg-muted/30 rounded-xl border border-dashed">
            <p className="text-lg text-muted-foreground">Aucune annonce ne correspond à vos critères.</p>
            <Button variant="outline" className="mt-4" onClick={() => setFilters({vehicleType:'', make:'', condition:'', fuelType:'', minPrice:'', maxPrice:''})}>
              Réinitialiser les filtres
            </Button>
          </div>
        )}
      </main>
    </div>
  </>);
}
