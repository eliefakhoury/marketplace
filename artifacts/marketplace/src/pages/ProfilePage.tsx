import React from 'react';
import { useAuth } from '@/hooks/useAuth';

export default function ProfilePage() {
  const { user } = useAuth();
  
  return (
    <div className="container mx-auto px-4 py-8 max-w-lg">
      <h1 className="text-3xl font-bold mb-8">Mon profil</h1>
      <div className="bg-card p-6 rounded-2xl border space-y-4">
        <div>
          <label className="text-sm text-muted-foreground">Numéro de téléphone</label>
          <div className="font-medium text-lg">{user?.phone}</div>
        </div>
        <div>
          <label className="text-sm text-muted-foreground">Nom</label>
          <div className="font-medium text-lg">{user?.name || 'Non défini'}</div>
        </div>
      </div>
    </div>
  );
}
