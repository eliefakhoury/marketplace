import React, { useState, useEffect } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useLocation } from 'wouter';
import { useGetBroadcastListings, useCreateDealerOffer, useGetMyDealer, useUpdateDealer } from '@workspace/api-client-react';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Skeleton } from '@/components/ui/skeleton';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import {
  Building2, MapPin, Car, Gauge, Calendar, Tag,
  CheckCircle, Clock, Loader2, ChevronRight, Send, Bell, BellOff, Settings, ChevronDown,
} from 'lucide-react';

function formatXof(n: number) {
  return new Intl.NumberFormat('fr-FR').format(n) + ' FCFA';
}

const VEHICLE_TYPE_LABELS: Record<string, string> = {
  car: 'Voiture', van: 'Camion / Van', motorbike: 'Moto', ev: 'Électrique',
};
const CONDITION_LABELS: Record<string, string> = { new: 'Neuf', used: 'Occasion' };

type BroadcastListing = {
  id: number;
  title: string;
  make: string;
  model: string;
  year: number;
  price: number;
  mileage?: number | null;
  location: string;
  vehicleType: string;
  condition: string;
  images: string[];
  dealerRadiusKm?: number | null;
  createdAt: string;
  offerCount: number;
  myOffer?: { id: number; amount: number; message?: string | null; status: string } | null;
};

function OfferModal({
  listing,
  onClose,
  onSent,
}: {
  listing: BroadcastListing;
  onClose: () => void;
  onSent: () => void;
}) {
  const { toast } = useToast();
  const [amount, setAmount] = useState(listing.myOffer ? String(listing.myOffer.amount) : '');
  const [message, setMessage] = useState(listing.myOffer?.message ?? '');
  const submit = useCreateDealerOffer();

  const handleSubmit = () => {
    const amountInt = parseInt(amount.replace(/\s/g, ''), 10);
    if (!amountInt || amountInt < 1) {
      toast({ title: 'Montant invalide', variant: 'destructive' });
      return;
    }
    submit.mutate(
      { id: listing.id, data: { amount: amountInt, message: message.trim() || undefined } },
      {
        onSuccess: () => {
          toast({ title: '✅ Offre envoyée', description: 'Le vendeur recevra votre proposition.' });
          onSent();
        },
        onError: (err: any) => {
          const msg = err?.response?.data?.error ?? 'Erreur lors de l\'envoi';
          toast({ title: 'Erreur', description: msg, variant: 'destructive' });
        },
      },
    );
  };

  return (
    <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Building2 className="w-5 h-5 text-accent" />
            {listing.myOffer ? 'Modifier votre offre' : 'Faire une offre'}
          </DialogTitle>
          <DialogDescription>
            {listing.title} — {formatXof(listing.price)}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 mt-2">
          <div>
            <label className="text-sm font-medium mb-1.5 block">Votre offre (FCFA)</label>
            <Input
              placeholder="ex. 4 500 000"
              value={amount}
              onChange={e => setAmount(e.target.value)}
              type="number"
              min={1}
              className="h-11"
            />
            <p className="text-xs text-muted-foreground mt-1">Prix vendeur : {formatXof(listing.price)}</p>
          </div>
          <div>
            <label className="text-sm font-medium mb-1.5 block">Message (optionnel)</label>
            <Textarea
              placeholder="Précisez vos conditions, disponibilité de visite, etc."
              value={message}
              onChange={e => setMessage(e.target.value)}
              rows={3}
              maxLength={500}
              className="resize-none"
            />
          </div>
        </div>

        <div className="flex gap-3 mt-2">
          <Button variant="outline" className="flex-1" onClick={onClose} disabled={submit.isPending}>
            Annuler
          </Button>
          <Button
            className="flex-1 bg-accent text-accent-foreground hover:bg-accent/90 border-transparent gap-2"
            onClick={handleSubmit}
            disabled={submit.isPending}
          >
            {submit.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            Envoyer l'offre
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ListingCard({
  listing,
  onOffer,
}: {
  listing: BroadcastListing;
  onOffer: (l: BroadcastListing) => void;
}) {
  const thumb = listing.images?.[0] ?? 'https://placehold.co/160x110/eeeeee/aaaaaa?text=Photo';
  const radiusLabel = listing.dealerRadiusKm ? `${listing.dealerRadiusKm} km` : 'National';

  return (
    <div className="bg-white rounded-2xl border border-border overflow-hidden hover:border-accent/40 transition-colors shadow-sm">
      <div className="flex gap-0">
        <img src={thumb} alt={listing.title} className="w-32 h-full object-cover flex-shrink-0 min-h-[110px]" />
        <div className="flex-1 p-4 min-w-0">
          <div className="flex items-start justify-between gap-2 mb-1">
            <div>
              <p className="font-semibold text-foreground text-sm leading-tight">{listing.title}</p>
              <p className="text-base font-bold text-accent mt-0.5">{formatXof(listing.price)}</p>
            </div>
            <span className="text-xs px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 font-medium flex-shrink-0 border border-blue-200">
              {radiusLabel}
            </span>
          </div>

          <div className="flex flex-wrap gap-x-3 gap-y-1 mt-2 text-xs text-muted-foreground">
            <span className="flex items-center gap-1"><Calendar className="w-3 h-3" />{listing.year}</span>
            {listing.mileage != null && (
              <span className="flex items-center gap-1"><Gauge className="w-3 h-3" />{Number(listing.mileage).toLocaleString('fr-FR')} km</span>
            )}
            <span className="flex items-center gap-1"><Car className="w-3 h-3" />{VEHICLE_TYPE_LABELS[listing.vehicleType] ?? listing.vehicleType}</span>
            <span className="flex items-center gap-1"><Tag className="w-3 h-3" />{CONDITION_LABELS[listing.condition] ?? listing.condition}</span>
            <span className="flex items-center gap-1"><MapPin className="w-3 h-3" />{listing.location}</span>
          </div>

          <div className="flex items-center justify-between mt-3 gap-2">
            <span className="text-xs text-muted-foreground">
              {listing.offerCount > 0
                ? `${listing.offerCount} offre${listing.offerCount > 1 ? 's' : ''} déjà soumise${listing.offerCount > 1 ? 's' : ''}`
                : 'Soyez le premier à faire une offre'}
            </span>

            {listing.myOffer ? (
              <div className="flex items-center gap-2 flex-shrink-0">
                <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                  listing.myOffer.status === 'accepted' ? 'bg-emerald-100 text-emerald-700 border border-emerald-200' :
                  listing.myOffer.status === 'rejected' ? 'bg-red-50 text-red-600 border border-red-200' :
                  'bg-amber-100 text-amber-700 border border-amber-200'
                }`}>
                  {listing.myOffer.status === 'accepted' ? '✓ Acceptée' :
                   listing.myOffer.status === 'rejected' ? 'Refusée' : 'En attente'}
                </span>
                <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={() => onOffer(listing)}>
                  Modifier
                </Button>
              </div>
            ) : (
              <Button size="sm" className="h-8 text-xs gap-1.5 bg-accent text-accent-foreground hover:bg-accent/90 border-transparent flex-shrink-0"
                onClick={() => onOffer(listing)}>
                <Building2 className="w-3.5 h-3.5" />Faire une offre
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

const RADIUS_OPTIONS = [
  { value: 25,   label: '25 km' },
  { value: 50,   label: '50 km' },
  { value: 100,  label: '100 km' },
  { value: null, label: 'National' },
];

function NotificationSettings({ dealerId }: { dealerId: number }) {
  const { toast } = useToast();
  const { data: dealer } = useGetMyDealer();
  const update = useUpdateDealer();
  const [open, setOpen] = useState(false);

  const notifyOn   = (dealer as any)?.notifyNewListings ?? true;
  const notifyRadius: number | null = (dealer as any)?.notifyRadiusKm ?? null;

  const toggle = () => {
    update.mutate(
      { dealerId, data: { notifyNewListings: !notifyOn } },
      {
        onSuccess: () => toast({ title: notifyOn ? '🔕 Notifications désactivées' : '🔔 Notifications activées' }),
        onError:   () => toast({ title: 'Erreur', variant: 'destructive' }),
      },
    );
  };

  const setRadius = (km: number | null) => {
    update.mutate(
      { dealerId, data: { notifyRadiusKm: km } },
      {
        onSuccess: () => toast({ title: `Rayon mis à jour : ${km == null ? 'National' : km + ' km'}` }),
        onError:   () => toast({ title: 'Erreur', variant: 'destructive' }),
      },
    );
  };

  return (
    <div className="border-b border-border bg-white">
      <div className="max-w-[1320px] mx-auto px-4 sm:px-6">
        <button
          className="flex items-center gap-2 py-2.5 text-xs text-muted-foreground hover:text-foreground transition-colors w-full text-left"
          onClick={() => setOpen(v => !v)}
        >
          <Settings className="w-3.5 h-3.5" />
          <span>Préférences de notification</span>
          <ChevronDown className={`w-3.5 h-3.5 ml-auto transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>

        {open && (
          <div className="pb-4 space-y-4">
            {/* Toggle */}
            <div className="flex items-center justify-between gap-4 bg-muted/40 rounded-xl px-4 py-3">
              <div className="flex items-center gap-2.5">
                {notifyOn
                  ? <Bell className="w-4 h-4 text-accent flex-shrink-0" />
                  : <BellOff className="w-4 h-4 text-muted-foreground flex-shrink-0" />}
                <div>
                  <p className="text-sm font-medium">Recevoir les nouvelles annonces vendeurs</p>
                  <p className="text-xs text-muted-foreground">SMS + notification quand un vendeur publie un véhicule</p>
                </div>
              </div>
              <button
                onClick={toggle}
                disabled={update.isPending}
                className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none ${notifyOn ? 'bg-accent' : 'bg-muted-foreground/30'}`}
              >
                <span className={`inline-block h-5 w-5 rounded-full bg-white shadow ring-0 transition-transform ${notifyOn ? 'translate-x-5' : 'translate-x-0'}`} />
              </button>
            </div>

            {/* Radius picker — only when toggle is on */}
            {notifyOn && (
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground px-1">Rayon de diffusion souhaité</p>
                <div className="flex gap-2 flex-wrap">
                  {RADIUS_OPTIONS.map(opt => (
                    <button
                      key={String(opt.value)}
                      onClick={() => setRadius(opt.value)}
                      disabled={update.isPending}
                      className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                        notifyRadius === opt.value
                          ? 'bg-accent text-accent-foreground border-accent'
                          : 'bg-white text-foreground border-border hover:border-accent/60'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground px-1">
                  Vous serez notifié uniquement pour les annonces diffusées dans ce rayon ou plus.
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function DealerMarketplaceContent() {
  const { isAuthenticated } = useAuth();
  const [, setLocation] = useLocation();
  const [page, setPage] = useState(1);
  const [offerListing, setOfferListing] = useState<BroadcastListing | null>(null);
  const { data: myDealer } = useGetMyDealer();

  const { data, isLoading, isError, refetch } = useGetBroadcastListings({ page, limit: 20 });

  if (!isAuthenticated) {
    setLocation('/login');
    return null;
  }

  const items: BroadcastListing[] = (data as any)?.items ?? [];
  const total: number = (data as any)?.total ?? 0;
  const totalPages = Math.ceil(total / 20);

  return (
    <div className="space-y-4">
      {/* Heading */}
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-full bg-accent/10 flex items-center justify-center flex-shrink-0">
          <Building2 className="w-5 h-5 text-accent" />
        </div>
        <div>
          <h1 className="font-bold text-foreground text-base leading-tight">Place de marché concessionnaires</h1>
          <p className="text-xs text-muted-foreground">Véhicules diffusés aux concessionnaires</p>
        </div>
      </div>

      {/* Notification preferences — only when dealer is loaded */}
      {(myDealer as any)?.id && <NotificationSettings dealerId={(myDealer as any).id} />}

      <div className="space-y-4">
        {isError && (
          <div className="rounded-xl border border-destructive/30 bg-destructive/5 px-5 py-4 text-sm text-destructive">
            Accès réservé aux concessionnaires approuvés. Assurez-vous que votre espace concessionnaire est validé.
          </div>
        )}

        {isLoading ? (
          <div className="space-y-3">
            {[1, 2, 3].map(i => <Skeleton key={i} className="h-36 w-full rounded-2xl" />)}
          </div>
        ) : items.length === 0 ? (
          <div className="text-center py-16 border-2 border-dashed border-border rounded-2xl bg-white">
            <div className="w-14 h-14 rounded-full bg-muted flex items-center justify-center mx-auto mb-4">
              <Building2 className="w-6 h-6 text-muted-foreground" />
            </div>
            <p className="font-semibold text-foreground mb-1">Aucun véhicule diffusé pour l'instant</p>
            <p className="text-sm text-muted-foreground">Les vendeurs qui choisissent de diffuser aux concessionnaires apparaîtront ici.</p>
          </div>
        ) : (
          <>
            <p className="text-sm text-muted-foreground font-medium">{total} véhicule{total > 1 ? 's' : ''} en diffusion</p>
            <div className="space-y-3">
              {items.map(listing => (
                <ListingCard key={listing.id} listing={listing} onOffer={setOfferListing} />
              ))}
            </div>

            {totalPages > 1 && (
              <div className="flex items-center justify-center gap-3 pt-2">
                <Button variant="outline" size="sm" onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page <= 1}>
                  Précédent
                </Button>
                <span className="text-sm text-muted-foreground">Page {page} / {totalPages}</span>
                <Button variant="outline" size="sm" onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page >= totalPages}>
                  Suivant <ChevronRight className="w-4 h-4 ml-1" />
                </Button>
              </div>
            )}
          </>
        )}
      </div>

      {offerListing && (
        <OfferModal
          listing={offerListing}
          onClose={() => setOfferListing(null)}
          onSent={() => { setOfferListing(null); refetch(); }}
        />
      )}
    </div>
  );
}

/** The old standalone route redirects into the dashboard so the sidebar stays visible. */
export default function DealerMarketplacePage() {
  const [, setLocation] = useLocation();
  useEffect(() => {
    setLocation('/dealer/dashboard?section=marketplace', { replace: true });
  }, [setLocation]);
  return null;
}
