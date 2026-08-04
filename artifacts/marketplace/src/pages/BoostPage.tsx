import { useState } from 'react';
import { useLocation, useParams } from 'wouter';
import { useAuth } from '@/hooks/useAuth';
import { useGetListing, useInitiateMobileMoneyPayment } from '@workspace/api-client-react';
import { PAYMENT_METHODS } from '@/data/paymentMethods';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Zap, Star, TrendingUp, ChevronLeft, Loader2 } from 'lucide-react';

const BOOST_DURATIONS = [7, 15, 30] as const;
const BOOST_OPTIONS = [
  {
    key: 'sponsored_banner' as const,
    label: 'À la une',
    description: "Votre annonce apparaît dans le bandeau d'accueil vu par tous les visiteurs.",
    Icon: Star,
    color: 'amber' as const,
  },
  {
    key: 'top_category' as const,
    label: 'Top catégorie',
    description: "Votre annonce s'affiche en tête de sa catégorie dans les résultats.",
    Icon: TrendingUp,
    color: 'blue' as const,
  },
] as const;
const BOOST_PRICES: Record<string, Record<number, number>> = {
  sponsored_banner: { 7: 25_000, 15: 45_000, 30: 80_000 },
  top_category:     { 7: 15_000, 15: 27_000, 30: 48_000 },
};

function SectionCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
      <div className="px-6 py-4 border-b border-gray-100">
        <h3 className="font-semibold text-foreground">{title}</h3>
      </div>
      <div className="px-6 py-5">{children}</div>
    </div>
  );
}

export default function BoostPage() {
  const { id } = useParams<{ id: string }>();
  const listingId = Number(id);
  const [, setLocation] = useLocation();
  const { user } = useAuth();
  const { toast } = useToast();

  const { data: listing, isLoading } = useGetListing(listingId);
  const { mutate: initiateMobileMoney, isPending } = useInitiateMobileMoneyPayment();

  const [boostTypes, setBoostTypes] = useState<Set<'sponsored_banner' | 'top_category'>>(
    new Set(['sponsored_banner']),
  );
  const [boostDays, setBoostDays]     = useState<7 | 15 | 30>(7);
  const [provider, setProvider]       = useState('');
  const [phone, setPhone]             = useState(user?.phone ?? '');

  const toggleBoostType = (key: 'sponsored_banner' | 'top_category') => {
    setBoostTypes(prev => {
      const next = new Set(prev);
      if (next.has(key)) { if (next.size > 1) next.delete(key); }
      else next.add(key);
      return next;
    });
  };

  const boostTotal = Array.from(boostTypes).reduce(
    (s, t) => s + (BOOST_PRICES[t]?.[boostDays] ?? 0), 0,
  );

  const featureType =
    boostTypes.has('sponsored_banner') && boostTypes.has('top_category')
      ? 'both_boosts'
      : boostTypes.has('top_category')
        ? 'top_category'
        : 'sponsored_banner';

  const availablePM   = PAYMENT_METHODS.filter(m => m.available);
  const unavailablePM = PAYMENT_METHODS.filter(m => !m.available);

  const handleSubmit = () => {
    if (!provider) {
      toast({ title: 'Opérateur requis', description: 'Choisissez votre opérateur mobile money.', variant: 'destructive' });
      return;
    }
    if (!phone.trim()) {
      toast({ title: 'Numéro requis', description: 'Entrez votre numéro mobile money.', variant: 'destructive' });
      return;
    }
    initiateMobileMoney(
      {
        data: {
          listingId,
          provider:     provider as any,
          phone:        phone.trim(),
          amount:       boostTotal,
          returnUrl:    `${window.location.origin}/account?boost_pending=1`,
          featureType:  featureType as any,
          durationDays: boostDays as any,
        },
      },
      {
        onSuccess: (result) => { window.location.href = result.redirectUrl; },
        onError: (err: any) => {
          const msg = err?.response?.data?.error ?? "Erreur lors de l'initialisation du paiement.";
          toast({ title: 'Erreur', description: msg, variant: 'destructive' });
        },
      },
    );
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!listing) {
    return (
      <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center gap-4">
        <p className="text-muted-foreground">Annonce introuvable.</p>
        <Button variant="outline" onClick={() => setLocation('/account')}>
          <ChevronLeft className="w-4 h-4 mr-1" /> Retour
        </Button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">

      {/* Dark top banner — matches EditListingPage */}
      <div className="bg-[#040e24] text-white">
        <div className="max-w-6xl mx-auto px-6 py-5 flex items-center justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <button type="button" onClick={() => setLocation('/account')}
              className="p-1.5 rounded-lg hover:bg-white/10 transition-colors text-white/70 hover:text-white flex-shrink-0">
              <ChevronLeft className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-lg font-bold flex items-center gap-2 leading-tight">
                <Zap className="w-4 h-4 text-amber-400 flex-shrink-0" /> Booster l'annonce
              </h1>
              <p className="text-white/60 text-xs mt-0.5 truncate">
                {(listing as any).title ?? `Annonce #${listingId}`}
              </p>
            </div>
          </div>
          <button type="button" onClick={() => setLocation('/account')}
            className="text-white/50 hover:text-white transition-colors text-sm flex-shrink-0">
            Annuler
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="max-w-6xl mx-auto px-6 py-8 space-y-5">

        {/* Boost type */}
        <SectionCard title="① Type de mise en avant">
          <div className="space-y-3">
            {BOOST_OPTIONS.map(opt => {
              const Icon = opt.Icon;
              const isSelected = boostTypes.has(opt.key);
              return (
                <button key={opt.key} type="button" onClick={() => toggleBoostType(opt.key)}
                  className={`w-full text-left flex items-start gap-3 p-4 rounded-xl border-2 transition-all ${
                    isSelected ? 'border-accent bg-accent/5' : 'border-gray-200 hover:border-accent/40'
                  }`}>
                  <div className={`w-5 h-5 mt-0.5 rounded border-2 flex items-center justify-center flex-shrink-0 transition-colors ${
                    isSelected ? 'bg-accent border-accent' : 'border-gray-300'
                  }`}>
                    {isSelected && (
                      <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 10 8">
                        <path d="M1 4l3 3 5-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    )}
                  </div>
                  <div className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 ${opt.color === 'amber' ? 'bg-amber-100' : 'bg-blue-100'}`}>
                    <Icon className={`w-5 h-5 ${opt.color === 'amber' ? 'text-amber-600' : 'text-blue-600'}`} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className={`font-semibold ${isSelected ? 'text-accent' : ''}`}>{opt.label}</span>
                      <span className={`text-sm font-bold flex-shrink-0 ${isSelected ? 'text-accent' : 'text-muted-foreground'}`}>
                        {new Intl.NumberFormat('fr-FR').format(BOOST_PRICES[opt.key][boostDays])} FCFA
                      </span>
                    </div>
                    <p className="text-sm text-muted-foreground mt-0.5">{opt.description}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </SectionCard>

        {/* Duration */}
        <SectionCard title="② Durée du boost">
          <div className="grid grid-cols-3 gap-3">
            {BOOST_DURATIONS.map(d => {
              const price = Array.from(boostTypes).reduce((s, t) => s + (BOOST_PRICES[t]?.[d] ?? 0), 0);
              return (
                <button key={d} type="button" onClick={() => setBoostDays(d)}
                  className={`flex flex-col items-center py-4 rounded-xl border-2 transition-all ${
                    boostDays === d ? 'border-accent bg-accent/5 text-accent' : 'border-gray-200 text-muted-foreground hover:border-accent/40'
                  }`}>
                  <span className="text-2xl font-bold leading-tight">{d}</span>
                  <span className="text-sm">jours</span>
                  <span className={`text-xs mt-1 font-semibold ${boostDays === d ? 'text-accent/80' : 'text-muted-foreground'}`}>
                    {new Intl.NumberFormat('fr-FR').format(price)} FCFA
                  </span>
                </button>
              );
            })}
          </div>
        </SectionCard>

        {/* Total */}
        <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
          <div className="px-5 py-3 space-y-2">
            {Array.from(boostTypes).map(t => {
              const opt = BOOST_OPTIONS.find(o => o.key === t)!;
              const price = BOOST_PRICES[t]?.[boostDays] ?? 0;
              return (
                <div key={t} className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">{opt.label} · {boostDays} jours</span>
                  <span className="font-semibold text-foreground">{new Intl.NumberFormat('fr-FR').format(price)} FCFA</span>
                </div>
              );
            })}
          </div>
          <div className="border-t border-gray-200 px-5 py-3 flex items-center justify-between bg-gray-50">
            <p className="font-semibold text-foreground">Total à payer</p>
            <span className="text-lg font-bold text-foreground">
              {new Intl.NumberFormat('fr-FR').format(boostTotal)} FCFA
            </span>
          </div>
        </div>

        {/* Operator */}
        <SectionCard title="③ Opérateur mobile money">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {availablePM.map(m => (
              <button key={m.key} type="button" onClick={() => setProvider(m.key)}
                className={`px-3 py-2.5 rounded-lg border-2 text-sm font-medium transition-all ${
                  provider === m.key ? 'border-accent bg-accent/5 text-accent' : 'border-border text-muted-foreground hover:border-accent/40'
                }`}>
                {m.label}
              </button>
            ))}
            {unavailablePM.map(m => (
              <button key={m.key} type="button" disabled
                className="flex items-center justify-between px-3 py-2.5 rounded-lg border-2 text-sm font-medium border-border bg-muted/30 text-muted-foreground/50 cursor-not-allowed">
                <span>{m.label}</span>
                <span className="text-[10px] ml-1">Bientôt</span>
              </button>
            ))}
          </div>
        </SectionCard>

        {/* Phone */}
        <SectionCard title="④ Numéro mobile money">
          <Input
            placeholder="+225 07 00 00 00 00"
            value={phone}
            onChange={e => setPhone(e.target.value)}
            type="tel"
            className="h-11"
          />
          <p className="text-sm text-muted-foreground mt-2">Le numéro associé à votre compte mobile money.</p>
        </SectionCard>

        <div className="h-20" />
      </div>

      {/* Sticky footer */}
      <div className="sticky bottom-0 bg-white border-t border-gray-200 z-10">
        <div className="max-w-5xl mx-auto px-6 py-4 flex gap-3">
          <Button type="button" variant="outline" onClick={() => setLocation('/account')}
            className="h-11 px-5 gap-1.5 border-gray-200" disabled={isPending}>
            <ChevronLeft className="w-4 h-4" /> Retour
          </Button>
          <Button type="button" onClick={handleSubmit}
            className="flex-1 h-11 text-base gap-2 bg-amber-500 hover:bg-amber-600 text-white"
            disabled={isPending}>
            {isPending
              ? <><Loader2 className="w-4 h-4 animate-spin" /> Redirection vers le paiement…</>
              : <><Zap className="w-4 h-4" /> Booster — {new Intl.NumberFormat('fr-FR').format(boostTotal)} FCFA</>}
          </Button>
        </div>
      </div>
    </div>
  );
}
