import React, { useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import {
  useGetListingFees,
  useAdminUpdateListingFees,
  useAdminStartPromo,
  useAdminEndPromo,
} from '@workspace/api-client-react';
import {
  Loader2, Settings2, Zap, ZapOff, Tag, TrendingDown, RotateCcw, Building2,
} from 'lucide-react';

const DURATIONS = [7, 15, 30, 60, 90] as const;

function formatXof(n: number) {
  return new Intl.NumberFormat('fr-FR').format(n) + ' FCFA';
}

function ListingFeesEditor() {
  const { toast } = useToast();
  const { data: fees = [], refetch } = useGetListingFees();
  const updateFees = useAdminUpdateListingFees();
  const startPromo = useAdminStartPromo();
  const endPromo   = useAdminEndPromo();

  // Local edits tracked separately from server state
  const [edits, setEdits] = useState<Record<number, number>>({});

  // Derive per-duration data from server state + local overrides
  const feeMap: Record<number, { price: number; standard: number | null | undefined }> = {};
  DURATIONS.forEach(d => {
    const row = fees.find((f: any) => f.durationDays === d);
    feeMap[d] = {
      price:    edits[d] ?? row?.priceXof ?? 0,
      standard: row?.standardPriceXof,
    };
  });

  const promoActive = fees.some((f: any) => f.standardPriceXof != null);

  const handleSave = () => {
    updateFees.mutate(
      { data: { fees: DURATIONS.map(d => ({ durationDays: d, priceXof: feeMap[d].price })) } },
      {
        onSuccess: () => { toast({ title: 'Tarifs mis à jour ✓' }); setEdits({}); refetch(); },
        onError:   () => toast({ title: 'Erreur', variant: 'destructive' }),
      },
    );
  };

  const handleStartPromo = () => {
    startPromo.mutate(undefined, {
      onSuccess: () => { toast({ title: '🎉 Promo activée', description: 'Toutes les prolongations sont gratuites.' }); refetch(); },
      onError:   () => toast({ title: 'Erreur', variant: 'destructive' }),
    });
  };

  const handleEndPromo = () => {
    endPromo.mutate(undefined, {
      onSuccess: () => { toast({ title: 'Promo terminée', description: 'Les tarifs normaux sont restaurés.' }); refetch(); },
      onError:   () => toast({ title: 'Erreur', variant: 'destructive' }),
    });
  };

  const isBusy = updateFees.isPending || startPromo.isPending || endPromo.isPending;

  return (
    <div className="space-y-6">

      {/* Marketplace CTA */}
      <div className="flex items-center justify-between gap-4 rounded-xl bg-accent/5 border border-accent/30 px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-full bg-accent/10 flex items-center justify-center flex-shrink-0">
            <Building2 className="w-5 h-5 text-accent" />
          </div>
          <div>
            <p className="font-semibold text-foreground text-sm">Place de marché</p>
            <p className="text-xs text-muted-foreground mt-0.5">Parcourez les véhicules diffusés aux concessionnaires et faites vos offres.</p>
          </div>
        </div>
        <Button
          size="sm"
          className="gap-1.5 bg-accent text-accent-foreground hover:bg-accent/90 border-transparent flex-shrink-0"
          onClick={() => window.location.assign('/dealer/marketplace')}
        >
          Voir les annonces
        </Button>
      </div>

      {/* Promo banner / toggle */}
      {promoActive ? (
        <div className="flex items-center justify-between gap-4 rounded-xl bg-green-50 border border-green-200 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-green-100 flex items-center justify-center flex-shrink-0">
              <Zap className="w-5 h-5 text-green-600" />
            </div>
            <div>
              <p className="font-semibold text-green-800 text-sm">Promo en cours — prolongation gratuite</p>
              <p className="text-xs text-green-600 mt-0.5">Les vendeurs prolongent leurs annonces sans frais.</p>
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5 border-green-300 text-green-700 hover:bg-green-100 flex-shrink-0"
            onClick={handleEndPromo}
            disabled={isBusy}
          >
            {endPromo.isPending
              ? <Loader2 className="w-4 h-4 animate-spin" />
              : <><ZapOff className="w-3.5 h-3.5" />Terminer la promo</>}
          </Button>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-4 rounded-xl bg-muted/50 border px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-muted flex items-center justify-center flex-shrink-0">
              <Tag className="w-5 h-5 text-muted-foreground" />
            </div>
            <div>
              <p className="font-semibold text-sm">Aucune promo active</p>
              <p className="text-xs text-muted-foreground mt-0.5">Lancez une offre pour que tous les vendeurs prolongent gratuitement.</p>
            </div>
          </div>
          <Button
            size="sm"
            className="gap-1.5 bg-primary text-primary-foreground flex-shrink-0"
            onClick={handleStartPromo}
            disabled={isBusy}
          >
            {startPromo.isPending
              ? <Loader2 className="w-4 h-4 animate-spin" />
              : <><Zap className="w-3.5 h-3.5" />Lancer une promo gratuite</>}
          </Button>
        </div>
      )}

      {/* Fee cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {DURATIONS.map(days => {
          const { price, standard } = feeMap[days];
          const isPromo = standard != null;

          return (
            <div key={days} className={`border rounded-xl p-4 space-y-3 transition-colors ${
              isPromo ? 'bg-green-50/60 border-green-200' : 'bg-muted/40 border-border'
            }`}>
              <div className="flex items-center justify-between">
                <span className="font-semibold">{days} jours</span>
                {isPromo ? (
                  <span className="flex items-center gap-1 text-xs text-green-600 font-medium">
                    <TrendingDown className="w-3 h-3" /> Promo
                  </span>
                ) : price > 0 ? (
                  <span className="text-xs text-muted-foreground">{formatXof(price)}</span>
                ) : (
                  <span className="text-xs text-muted-foreground">Gratuit</span>
                )}
              </div>

              {isPromo ? (
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xl font-bold text-green-700">Gratuit</span>
                    <span className="line-through text-muted-foreground text-sm">{formatXof(standard!)}</span>
                  </div>
                  <p className="text-xs text-green-600">Prix promo actif</p>
                </div>
              ) : (
                <div className="space-y-1">
                  <label className="text-xs text-muted-foreground">Frais (FCFA)</label>
                  <Input
                    type="number"
                    min="0"
                    step="100"
                    value={price}
                    onChange={e => setEdits(prev => ({ ...prev, [days]: parseInt(e.target.value) || 0 }))}
                    className="h-9 text-sm"
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Save individual fees — only when no promo and there are unsaved edits */}
      {!promoActive && Object.keys(edits).length > 0 && (
        <div className="flex items-center justify-between pt-2 border-t">
          <p className="text-sm text-muted-foreground">Modifications non enregistrées</p>
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" className="gap-1.5" onClick={() => setEdits({})} disabled={isBusy}>
              <RotateCcw className="w-3.5 h-3.5" />Annuler
            </Button>
            <Button
              size="sm"
              onClick={handleSave}
              disabled={isBusy}
              className="bg-accent text-accent-foreground hover:bg-accent/90 border-transparent"
            >
              {updateFees.isPending
                ? <><Loader2 className="w-4 h-4 mr-1.5 animate-spin" />Enregistrement…</>
                : 'Enregistrer les tarifs'}
            </Button>
          </div>
        </div>
      )}

      {/* Save button when no edits */}
      {!promoActive && Object.keys(edits).length === 0 && (
        <div className="flex justify-end pt-2">
          <Button
            onClick={handleSave}
            disabled={isBusy}
            className="bg-accent text-accent-foreground hover:bg-accent/90 border-transparent"
          >
            Enregistrer les tarifs
          </Button>
        </div>
      )}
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
    <div className="container mx-auto px-4 py-8 max-w-[1200px]">
      <h1 className="text-3xl font-bold mb-2">Administration</h1>
      <p className="text-muted-foreground mb-8">Paramètres de la plateforme</p>

      <section className="bg-card border border-border rounded-2xl shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b flex items-center gap-3">
          <Settings2 className="w-5 h-5 text-muted-foreground" />
          <div>
            <h2 className="font-semibold text-foreground">Tarifs de publication</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Gérez les frais par durée et lancez des offres promotionnelles pour booster les annonces.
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
