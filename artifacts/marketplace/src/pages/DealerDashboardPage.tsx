import React, { useState, useEffect } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { Loader2, Settings2, CheckCircle } from 'lucide-react';

const DURATIONS = [7, 15, 30, 60, 90] as const;

type FeeMap = Record<number, number>;

function formatXof(n: number) {
  return new Intl.NumberFormat('fr-FR').format(n) + ' FCFA';
}

function ListingFeesEditor() {
  const { toast } = useToast();
  const [fees, setFees] = useState<FeeMap>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const token = localStorage.getItem('automoto_token') ?? '';

  useEffect(() => {
    fetch('/api/listing-fees')
      .then(r => r.json())
      .then((rows: { durationDays: number; priceXof: number }[]) => {
        const map: FeeMap = {};
        rows.forEach(r => { map[r.durationDays] = r.priceXof; });
        setFees(map);
      })
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await fetch('/api/admin/listing-fees', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          fees: DURATIONS.map(d => ({ durationDays: d, priceXof: fees[d] ?? 0 })),
        }),
      });
      if (!res.ok) throw new Error();
      toast({ title: 'Tarifs mis à jour ✓' });
    } catch {
      toast({ title: 'Erreur', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-muted-foreground py-8">
        <Loader2 className="w-4 h-4 animate-spin" /> Chargement…
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {DURATIONS.map(days => (
          <div key={days} className="bg-muted/40 border border-border rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-foreground">{days} jours</span>
              {(fees[days] ?? 0) > 0 && (
                <span className="text-xs text-emerald-600 flex items-center gap-1">
                  <CheckCircle className="w-3 h-3" /> Actif
                </span>
              )}
            </div>
            <div className="space-y-1">
              <label className="text-xs text-muted-foreground">Frais (FCFA)</label>
              <div className="flex items-center gap-2">
                <Input
                  type="number"
                  min="0"
                  step="100"
                  value={fees[days] ?? 0}
                  onChange={e => setFees(prev => ({ ...prev, [days]: parseInt(e.target.value) || 0 }))}
                  className="h-9 text-sm"
                />
              </div>
              {(fees[days] ?? 0) > 0 && (
                <p className="text-xs text-muted-foreground">{formatXof(fees[days])}</p>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="flex justify-end pt-2">
        <Button
          onClick={handleSave}
          disabled={saving}
          className="bg-accent text-accent-foreground hover:bg-accent/90"
        >
          {saving ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Enregistrement…</> : 'Enregistrer les tarifs'}
        </Button>
      </div>
    </div>
  );
}

export default function AdminDashboardPage() {
  const { user } = useAuth();

  if (user?.role !== 'admin') {
    return (
      <div className="container mx-auto px-4 py-16 text-center">
        <p className="text-muted-foreground">Accès réservé aux administrateurs.</p>
      </div>
    );
  }

  return (
    <div className="container mx-auto px-4 py-8 max-w-4xl">
      <h1 className="text-3xl font-bold mb-2">Administration</h1>
      <p className="text-muted-foreground mb-8">Paramètres de la plateforme</p>

      {/* Listing fees */}
      <section className="bg-card border border-border rounded-2xl shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b flex items-center gap-3">
          <Settings2 className="w-5 h-5 text-muted-foreground" />
          <div>
            <h2 className="font-semibold text-foreground">Tarifs de publication</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Ces montants s'affichent dans le formulaire de dépôt d'annonce et seront débités lors de la publication.
            </p>
          </div>
        </div>
        <div className="p-6">
          <ListingFeesEditor />
        </div>
      </section>
    </div>
  );
}
