import React, { useState } from 'react';
import { useLocation } from 'wouter';
import { useCreateListing } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { Loader2 } from 'lucide-react';

export default function SellPage() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const createListing = useCreateListing();

  const [formData, setFormData] = useState({
    title: '', make: '', model: '', year: new Date().getFullYear().toString(), 
    price: '', mileage: '', location: '', vehicleType: 'car', condition: 'used', description: ''
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    createListing.mutate({
      data: {
        title: formData.title,
        make: formData.make,
        model: formData.model,
        year: parseInt(formData.year),
        price: parseInt(formData.price),
        mileage: formData.mileage ? parseInt(formData.mileage) : undefined,
        location: formData.location,
        vehicleType: formData.vehicleType as any,
        condition: formData.condition as any,
        description: formData.description,
      }
    }, {
      onSuccess: (data) => {
        toast({ title: "Annonce créée", description: "Votre annonce a été publiée avec succès." });
        setLocation(`/listings/${data.id}`);
      },
      onError: () => {
        toast({ title: "Erreur", description: "Impossible de créer l'annonce", variant: "destructive" });
      }
    });
  };

  return (
    <div className="container mx-auto px-4 py-8 max-w-2xl">
      <h1 className="text-3xl font-bold mb-8">Déposer une annonce</h1>
      
      <div className="bg-card rounded-2xl border p-6 shadow-sm">
        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2 col-span-2">
              <label className="text-sm font-medium">Titre de l'annonce</label>
              <Input required value={formData.title} onChange={e => setFormData({...formData, title: e.target.value})} placeholder="Ex: Toyota Corolla 2018 très propre" />
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Type</label>
              <Select value={formData.vehicleType} onValueChange={v => setFormData({...formData, vehicleType: v})}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="car">Voiture</SelectItem>
                  <SelectItem value="motorbike">Moto</SelectItem>
                  <SelectItem value="van">Van/Camion</SelectItem>
                  <SelectItem value="ev">Électrique</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">État</label>
              <Select value={formData.condition} onValueChange={v => setFormData({...formData, condition: v})}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="new">Neuf</SelectItem>
                  <SelectItem value="used">Occasion</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Marque</label>
              <Input required value={formData.make} onChange={e => setFormData({...formData, make: e.target.value})} />
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Modèle</label>
              <Input required value={formData.model} onChange={e => setFormData({...formData, model: e.target.value})} />
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Année</label>
              <Input required type="number" value={formData.year} onChange={e => setFormData({...formData, year: e.target.value})} />
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Kilométrage</label>
              <Input type="number" value={formData.mileage} onChange={e => setFormData({...formData, mileage: e.target.value})} />
            </div>

            <div className="space-y-2 col-span-2">
              <label className="text-sm font-medium">Prix (FCFA)</label>
              <Input required type="number" value={formData.price} onChange={e => setFormData({...formData, price: e.target.value})} />
            </div>

            <div className="space-y-2 col-span-2">
              <label className="text-sm font-medium">Lieu (Ville)</label>
              <Input required value={formData.location} onChange={e => setFormData({...formData, location: e.target.value})} />
            </div>
          </div>

          <Button type="submit" className="w-full h-12 bg-accent text-accent-foreground hover:bg-accent/90" disabled={createListing.isPending}>
            {createListing.isPending ? <Loader2 className="w-5 h-5 animate-spin" /> : "Publier l'annonce"}
          </Button>
        </form>
      </div>
    </div>
  );
}
