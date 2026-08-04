import React, { useState } from 'react';
import { useLocation } from 'wouter';
import { useGetMyListings, useDeleteListing, useMarkListingAsSold } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { CheckCircle2, Trash2, Plus, Clock, XCircle, Tag, Loader2, Gavel } from 'lucide-react';

const STATUS_META: Record<string, { label: string; color: string }> = {
  live:     { label: 'Active',    color: 'bg-green-100 text-green-700' },
  pending:  { label: 'En attente', color: 'bg-yellow-100 text-yellow-700' },
  rejected: { label: 'Refusée',   color: 'bg-red-100 text-red-700' },
  expired:  { label: 'Expirée',   color: 'bg-gray-100 text-gray-500' },
  sold:     { label: 'Vendu',     color: 'bg-blue-100 text-blue-700' },
};

export default function MyListingsPage() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const { data, refetch, isLoading } = useGetMyListings({});
  const markSold   = useMarkListingAsSold();
  const deleteListing = useDeleteListing();

  const [confirmSoldId,   setConfirmSoldId]   = useState<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const listings = data?.items ?? [];

  const handleMarkSold = () => {
    if (!confirmSoldId) return;
    markSold.mutate(
      { listingId: confirmSoldId },
      {
        onSuccess: () => {
          setConfirmSoldId(null);
          refetch();
          toast({ title: 'Annonce marquée vendue', description: 'Félicitations pour votre vente !' });
        },
        onError: () => toast({ title: 'Erreur', variant: 'destructive', description: "Impossible de marquer cette annonce." }),
      },
    );
  };

  const handleDelete = () => {
    if (!confirmDeleteId) return;
    deleteListing.mutate(
      { listingId: confirmDeleteId },
      {
        onSuccess: () => {
          setConfirmDeleteId(null);
          refetch();
          toast({ title: 'Annonce supprimée' });
        },
        onError: () => toast({ title: 'Erreur', variant: 'destructive', description: "Impossible de supprimer." }),
      },
    );
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-8">
      <div className="flex items-center justify-between mb-8">
        <h1 className="text-2xl font-bold">Mes annonces</h1>
        <Button onClick={() => setLocation('/')} className="gap-1.5">
          <Plus className="w-4 h-4" /> Nouvelle annonce
        </Button>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
        </div>
      ) : listings.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          <Tag className="w-10 h-10 mx-auto mb-3 opacity-30" />
          <p className="font-medium">Aucune annonce pour l'instant</p>
          <p className="text-sm mt-1">Déposez votre première annonce et touchez des milliers d'acheteurs.</p>
          <Button className="mt-4" onClick={() => setLocation('/')}>Déposer une annonce</Button>
        </div>
      ) : (
        <div className="space-y-4">
          {listings.map((listing: any) => {
            const meta  = STATUS_META[listing.status] ?? STATUS_META.pending;
            const thumb = listing.images?.[0];
            const isLive = listing.status === 'live';

            return (
              <div key={listing.id}
                className="flex gap-4 bg-card rounded-2xl border p-4 items-start"
              >
                {/* Thumbnail */}
                <div className="w-24 h-20 rounded-xl overflow-hidden flex-shrink-0 bg-muted border">
                  {thumb
                    ? <img src={thumb} alt="" className="w-full h-full object-cover" />
                    : <div className="w-full h-full flex items-center justify-center text-2xl">🚗</div>
                  }
                </div>

                {/* Info */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-start gap-2 flex-wrap">
                    <p className="font-semibold text-sm leading-snug truncate flex-1">{listing.title}</p>
                    {listing.listingType === 'auction' && (() => {
                      const ended = listing.auctionEndsAt && new Date(listing.auctionEndsAt) < new Date();
                      return (
                        <span className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full flex-shrink-0 ${ended ? 'bg-gray-100 text-gray-500' : 'bg-violet-100 text-violet-700'}`}>
                          <Gavel className="w-2.5 h-2.5" />{ended ? 'Terminée' : 'Enchère'}
                        </span>
                      );
                    })()}
                    <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full flex-shrink-0 ${meta.color}`}>
                      {meta.label}
                    </span>
                  </div>

                  {listing.listingType === 'auction' ? (
                    <div className="mt-1 space-y-0.5">
                      <p className="text-sm font-bold text-violet-700">
                        {listing.currentBid
                          ? `${Number(listing.currentBid).toLocaleString('fr-FR')} FCFA`
                          : `Mise de départ : ${Number(listing.startingBid ?? listing.price).toLocaleString('fr-FR')} FCFA`}
                        {listing.bidCount > 0 && (
                          <span className="ml-2 text-xs font-normal text-muted-foreground">
                            {listing.bidCount} enchère{listing.bidCount > 1 ? 's' : ''}
                          </span>
                        )}
                      </p>
                      {listing.auctionEndsAt && (
                        <p className={`text-xs ${new Date(listing.auctionEndsAt) < new Date() ? 'text-red-500' : 'text-muted-foreground'}`}>
                          Fin : {new Date(listing.auctionEndsAt).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                        </p>
                      )}
                    </div>
                  ) : (
                    <p className="text-sm font-bold text-primary mt-1">
                      {listing.price?.toLocaleString('fr-FR')} FCFA
                    </p>
                  )}

                  <div className="flex items-center gap-1.5 mt-1 text-xs text-muted-foreground">
                    <Clock className="w-3 h-3" />
                    {new Date(listing.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })}
                    {listing.expiresAt && listing.status === 'live' && listing.listingType !== 'auction' && (
                      <span className="ml-2">· Expire le {new Date(listing.expiresAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}</span>
                    )}
                  </div>
                </div>

                {/* Actions */}
                <div className="flex flex-col gap-2 flex-shrink-0">
                  {isLive && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1.5 text-green-600 border-green-200 hover:bg-green-50 whitespace-nowrap"
                      onClick={() => setConfirmSoldId(listing.id)}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Vendu !
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    className="gap-1.5 text-destructive hover:bg-destructive/10"
                    onClick={() => setConfirmDeleteId(listing.id)}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Supprimer
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Confirm sold */}
      <AlertDialog open={!!confirmSoldId} onOpenChange={open => !open && setConfirmSoldId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-green-600" />
              Marquer comme vendu ?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Cette annonce sera archivée comme vendue et retirée des résultats de recherche. Cette action est irréversible.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction
              className="bg-green-600 hover:bg-green-700 text-white"
              onClick={handleMarkSold}
              disabled={markSold.isPending}
            >
              {markSold.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Oui, vendu !'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Confirm delete */}
      <AlertDialog open={!!confirmDeleteId} onOpenChange={open => !open && setConfirmDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <XCircle className="w-5 h-5 text-destructive" />
              Supprimer cette annonce ?
            </AlertDialogTitle>
            <AlertDialogDescription>
              L'annonce et toutes ses photos seront définitivement supprimées. Cette action est irréversible.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive hover:bg-destructive/90 text-white"
              onClick={handleDelete}
              disabled={deleteListing.isPending}
            >
              {deleteListing.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Supprimer définitivement'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
