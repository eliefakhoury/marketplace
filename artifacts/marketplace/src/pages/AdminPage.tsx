import React, { useState, useRef } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useLocation } from 'wouter';
import {
  useAdminGetReports,
  useAdminUpdateReportStatus,
  useAdminUpdateUser,
  useAdminGetBoosts,
  useAdminApproveBoost,
  useAdminRejectBoost,
  useAdminRequestSettingUploadUrl,
  useAdminSaveSetting,
  useGetSiteSetting,
  useAdminGetListings,
  useAdminUpdateListingStatus,
} from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import {
  Shield, Flag, Ban, CheckCircle, XCircle, User,
  Zap, Star, TrendingUp, Clock, CheckCircle2, ImagePlus, Loader2, Paintbrush, Building2,
  Gavel, List, ExternalLink,
} from 'lucide-react';

type ReportStatus = 'pending' | 'reviewed' | 'dismissed';
type AdminTab = 'listings' | 'boosts' | 'reports' | 'appearance' | 'dealers';

const PROVIDER_LABELS: Record<string, string> = {
  wave:         'Wave',
  orange_money: 'Orange Money',
  mtn_momo:     'MTN MoMo',
  moov_money:   'Moov Money',
  free_money:   'Free Money',
  airtel_money: 'Airtel Money',
  prepaid_visa: 'Visa prépayée',
};

const FEATURE_CONFIG = {
  sponsored_banner: { label: 'À la une',      Icon: Star,       color: 'bg-amber-100 text-amber-700' },
  top_category:     { label: 'Top catégorie', Icon: TrendingUp, color: 'bg-blue-100 text-blue-700'   },
};

const HERO_BG_DEFAULT  = '#040e24';
const HERO_H1_DEFAULT  = 'Vendez votre véhicule simplement';
const HERO_SUB_DEFAULT = "Des milliers d'acheteurs vous attendent sur AutoMoto — la marketplace automobile de Côte d'Ivoire.";

// ── Appearance tab ────────────────────────────────────────────────────────────
function AppearancePanel() {
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const { data: current,  refetch }         = useGetSiteSetting('sell-dialog-hero',   { query: { retry: false } as any });
  const { data: bgData,   refetch: refetchBg  } = useGetSiteSetting('sell_hero_bg_color', { query: { retry: false } as any });
  const { data: h1Data,   refetch: refetchH1  } = useGetSiteSetting('sell_hero_headline', { query: { retry: false } as any });
  const { data: subData,  refetch: refetchSub } = useGetSiteSetting('sell_hero_subtitle', { query: { retry: false } as any });
  const { data: imgData,  refetch: refetchImg } = useGetSiteSetting('sell_hero_image',    { query: { retry: false } as any });

  const requestUrl  = useAdminRequestSettingUploadUrl();
  const saveSetting = useAdminSaveSetting();

  const heroUrl = current?.value
    ? `/api/storage/objects/${current.value.replace(/^\/objects\//, '')}`
    : null;
  const heroImgUrl = imgData?.value
    ? `/api/storage/objects/${imgData.value.replace(/^\/objects\//, '')}`
    : null;

  const [bgColor,    setBgColor]    = useState<string>('');
  const [headline,   setHeadline]   = useState<string>('');
  const [subtitle,   setSubtitle]   = useState<string>('');
  const [savingText, setSavingText] = useState(false);
  const [uploadingHero, setUploadingHero] = useState(false);
  const heroImgRef = useRef<HTMLInputElement>(null);

  // Sync local state when settings load
  React.useEffect(() => { if (bgData?.value)  setBgColor(bgData.value);  }, [bgData]);
  React.useEffect(() => { if (h1Data?.value)  setHeadline(h1Data.value); }, [h1Data]);
  React.useEffect(() => { if (subData?.value) setSubtitle(subData.value);}, [subData]);

  async function uploadImage(file: File, settingKey: string, onDone: () => void) {
    const { uploadURL, objectPath } = await new Promise<{ uploadURL: string; objectPath: string }>((resolve, reject) => {
      requestUrl.mutate({ data: { name: file.name, size: file.size, contentType: file.type } }, { onSuccess: resolve, onError: reject });
    });
    const putRes = await fetch(uploadURL, { method: 'PUT', headers: { 'Content-Type': file.type }, body: file });
    if (!putRes.ok) throw new Error('Upload failed');
    await new Promise<void>((resolve, reject) => {
      saveSetting.mutate({ key: settingKey, data: { value: objectPath } }, { onSuccess: () => resolve(), onError: reject });
    });
    onDone();
  }

  async function handleHeroImageChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast({ title: 'Fichier invalide', description: 'Choisissez une image (JPG, PNG, WebP…)', variant: 'destructive' });
      return;
    }
    setUploadingHero(true);
    try {
      await uploadImage(file, 'sell_hero_image', () => refetchImg());
      toast({ title: 'Image hero enregistrée ✓', description: 'Elle apparaît maintenant en fond de la bannière /sell.' });
    } catch {
      toast({ title: 'Erreur', description: "Impossible d'uploader l'image.", variant: 'destructive' });
    } finally {
      setUploadingHero(false);
      if (heroImgRef.current) heroImgRef.current.value = '';
    }
  }

  async function removeHeroImage() {
    await new Promise<void>((res, rej) =>
      saveSetting.mutate({ key: 'sell_hero_image', data: { value: '' } }, { onSuccess: () => res(), onError: rej })
    );
    refetchImg();
    toast({ title: 'Image supprimée', description: 'La couleur de fond est maintenant utilisée.' });
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast({ title: 'Fichier invalide', description: 'Choisissez une image (JPG, PNG, WebP…)', variant: 'destructive' });
      return;
    }
    setUploading(true);
    try {
      await uploadImage(file, 'sell-dialog-hero', () => refetch());
      toast({ title: 'Image enregistrée ✓', description: 'L\'image apparaîtra en haut du formulaire "Déposer une annonce".' });
    } catch {
      toast({ title: 'Erreur', description: 'Impossible d\'uploader l\'image.', variant: 'destructive' });
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function saveTextSettings() {
    setSavingText(true);
    try {
      await Promise.all([
        new Promise<void>((res, rej) => saveSetting.mutate({ key: 'sell_hero_bg_color', data: { value: bgColor || HERO_BG_DEFAULT } }, { onSuccess: () => res(), onError: rej })),
        new Promise<void>((res, rej) => saveSetting.mutate({ key: 'sell_hero_headline', data: { value: headline || HERO_H1_DEFAULT } }, { onSuccess: () => res(), onError: rej })),
        new Promise<void>((res, rej) => saveSetting.mutate({ key: 'sell_hero_subtitle', data: { value: subtitle || HERO_SUB_DEFAULT } }, { onSuccess: () => res(), onError: rej })),
      ]);
      await Promise.all([refetchBg(), refetchH1(), refetchSub()]);
      toast({ title: 'Bannière mise à jour ✓', description: 'Les modifications sont visibles sur la page /sell.' });
    } catch {
      toast({ title: 'Erreur', description: 'Impossible d\'enregistrer les modifications.', variant: 'destructive' });
    } finally {
      setSavingText(false);
    }
  }

  const previewBg = bgColor || HERO_BG_DEFAULT;
  const previewH1 = headline || HERO_H1_DEFAULT;
  const previewSub = subtitle || HERO_SUB_DEFAULT;

  return (
    <div className="space-y-8 max-w-2xl">

      {/* ── Hero banner text & colour ───────────────────────────────── */}
      <div className="space-y-4">
        <div>
          <h3 className="font-semibold mb-1">Bannière hero — page Vendre</h3>
          <p className="text-sm text-muted-foreground">Modifiez la couleur de fond et le texte affichés en haut de la page /sell.</p>
        </div>

        {/* Live preview */}
        <div
          className="rounded-xl overflow-hidden flex flex-col items-center justify-center text-center px-6 py-10 gap-3 relative"
          style={{
            backgroundColor: previewBg,
            ...(heroImgUrl ? { backgroundImage: `url(${heroImgUrl})`, backgroundSize: 'cover', backgroundPosition: 'center' } : {}),
          }}
        >
          {heroImgUrl && <div className="absolute inset-0 bg-black/50 rounded-xl" />}
          <p className="relative text-xl font-extrabold text-white leading-tight">{previewH1}</p>
          <p className="relative text-white/70 text-sm max-w-sm">{previewSub}</p>
        </div>

        <div className="grid grid-cols-1 gap-4">
          {/* Hero image upload */}
          <div className="space-y-2">
            <label className="text-sm font-medium">Image de fond <span className="text-muted-foreground font-normal">(facultatif — remplace la couleur)</span></label>
            {heroImgUrl ? (
              <div className="relative rounded-xl overflow-hidden border h-28">
                <img src={heroImgUrl} alt="Image hero" className="w-full h-full object-cover" />
                <button
                  type="button"
                  onClick={removeHeroImage}
                  className="absolute top-2 right-2 bg-black/60 hover:bg-red-600 text-white rounded-full w-6 h-6 flex items-center justify-center transition-colors"
                >
                  <XCircle className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="rounded-xl border-2 border-dashed border-border flex items-center justify-center h-20 text-sm text-muted-foreground">
                Aucune image — la couleur de fond est utilisée
              </div>
            )}
            <input ref={heroImgRef} type="file" accept="image/*" className="hidden" onChange={handleHeroImageChange} />
            <Button type="button" variant="outline" size="sm" className="gap-2" disabled={uploadingHero} onClick={() => heroImgRef.current?.click()}>
              {uploadingHero ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ImagePlus className="w-3.5 h-3.5" />}
              {uploadingHero ? 'Upload en cours…' : heroImgUrl ? "Remplacer l'image" : 'Choisir une image'}
            </Button>
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium">Couleur de fond <span className="text-muted-foreground font-normal">(utilisée si aucune image)</span></label>
            <div className="flex items-center gap-3">
              <input
                type="color"
                value={bgColor || HERO_BG_DEFAULT}
                onChange={e => setBgColor(e.target.value)}
                className="w-10 h-10 rounded-lg border border-border cursor-pointer p-0.5 bg-transparent"
              />
              <input
                type="text"
                value={bgColor || HERO_BG_DEFAULT}
                onChange={e => setBgColor(e.target.value)}
                className="flex h-10 rounded-md border border-input bg-background px-3 py-2 text-sm font-mono w-32"
                placeholder="#040e24"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium">Titre principal</label>
            <input
              type="text"
              value={headline}
              onChange={e => setHeadline(e.target.value)}
              placeholder={HERO_H1_DEFAULT}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium">Sous-titre</label>
            <textarea
              rows={2}
              value={subtitle}
              onChange={e => setSubtitle(e.target.value)}
              placeholder={HERO_SUB_DEFAULT}
              className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm resize-none"
            />
          </div>
        </div>

        <Button onClick={saveTextSettings} disabled={savingText} className="gap-2">
          {savingText ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
          {savingText ? 'Enregistrement…' : 'Enregistrer la bannière'}
        </Button>
      </div>

      {/* ── Hero image (form page) ──────────────────────────────────── */}
      <div className="border-t pt-8 space-y-4">
        <div>
          <h3 className="font-semibold mb-1">Image hero — formulaire "Déposer une annonce"</h3>
          <p className="text-sm text-muted-foreground">
            Apparaît en haut du formulaire de dépôt d'annonce. Recommandé : 1200 × 300 px, format JPG ou WebP.
          </p>
        </div>
        {heroUrl ? (
          <div className="rounded-xl overflow-hidden border">
            <img src={heroUrl} alt="Hero actuel" className="w-full object-cover max-h-40" />
          </div>
        ) : (
          <div className="rounded-xl border-2 border-dashed border-border flex items-center justify-center h-32 text-sm text-muted-foreground">
            Aucune image configurée
          </div>
        )}
        <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleFileChange} />
        <Button type="button" variant="outline" className="gap-2" disabled={uploading} onClick={() => fileInputRef.current?.click()}>
          {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ImagePlus className="w-4 h-4" />}
          {uploading ? 'Upload en cours…' : heroUrl ? "Remplacer l'image" : 'Choisir une image'}
        </Button>
      </div>
    </div>
  );
}

// ── Listings tab ──────────────────────────────────────────────────────────
function ListingsPanel() {
  const { toast } = useToast();
  const [statusFilter, setStatusFilter] = useState<string>('pending');
  const { data, refetch } = useAdminGetListings({ status: statusFilter as any });
  const updateStatus = useAdminUpdateListingStatus();

  const handle = (listingId: number, status: 'live' | 'rejected') => {
    updateStatus.mutate(
      { listingId, data: { status } },
      {
        onSuccess: () => {
          toast({ title: status === 'live' ? 'Annonce approuvée ✓' : 'Annonce rejetée' });
          refetch();
        },
        onError: () => toast({ title: 'Erreur', variant: 'destructive' }),
      },
    );
  };

  const filters = [
    { key: 'pending',  label: 'En attente' },
    { key: 'live',     label: 'Publiées' },
    { key: 'rejected', label: 'Rejetées' },
  ];

  const statusColors: Record<string, string> = {
    pending:  'bg-yellow-100 text-yellow-800',
    live:     'bg-green-100 text-green-800',
    rejected: 'bg-red-100 text-red-800',
  };

  const listings = data?.items ?? [];

  return (
    <div className="space-y-4">
      {/* Filter bar */}
      <div className="flex gap-2 flex-wrap">
        {filters.map(f => (
          <button key={f.key} onClick={() => setStatusFilter(f.key)}
            className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors ${
              statusFilter === f.key ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/80'
            }`}>
            {f.label}
          </button>
        ))}
      </div>

      {listings.length === 0 && (
        <p className="text-center text-muted-foreground py-12 text-sm">Aucune annonce dans cette catégorie.</p>
      )}

      <div className="space-y-3">
        {listings.map((listing: any) => {
          const isAuction = listing.listingType === 'auction';
          const auctionEnded = isAuction && listing.auctionEndsAt && new Date(listing.auctionEndsAt) < new Date();
          return (
            <div key={listing.id} className="bg-card border rounded-xl p-4 flex gap-4">
              {/* Thumbnail */}
              {listing.images?.[0] ? (
                <img src={listing.images[0]} alt="" className="w-20 h-16 object-cover rounded-lg flex-shrink-0 bg-muted" />
              ) : (
                <div className="w-20 h-16 rounded-lg bg-muted flex-shrink-0 flex items-center justify-center text-muted-foreground text-xs">
                  Pas de photo
                </div>
              )}

              {/* Main info */}
              <div className="flex-1 min-w-0">
                <div className="flex items-start gap-2 flex-wrap">
                  <p className="font-semibold text-foreground truncate">{listing.title}</p>
                  {/* Auction badge — prominent violet */}
                  {isAuction && (
                    <Badge className={`flex-shrink-0 flex items-center gap-1 border-none text-xs font-semibold ${auctionEnded ? 'bg-muted text-muted-foreground' : 'bg-violet-600 text-white'}`}>
                      <Gavel className="w-3 h-3" />
                      {auctionEnded ? 'Enchère terminée' : 'Enchère'}
                    </Badge>
                  )}
                  <span className={`text-xs font-medium px-2.5 py-0.5 rounded-full flex-shrink-0 ${statusColors[listing.status] ?? 'bg-muted text-muted-foreground'}`}>
                    {listing.status === 'pending' ? 'En attente' : listing.status === 'live' ? 'Publiée' : listing.status === 'rejected' ? 'Rejetée' : listing.status}
                  </span>
                </div>

                <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1.5 text-xs text-muted-foreground">
                  <span>{listing.make} {listing.model} · {listing.year}</span>
                  <span>{listing.location}</span>
                  {listing.seller?.name && <span>Vendeur : {listing.seller.name}</span>}
                </div>

                {/* Auction-specific details */}
                {isAuction ? (
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
                    <span className="font-medium text-violet-700">
                      Mise de départ : {Number(listing.startingBid ?? listing.price).toLocaleString('fr-FR')} FCFA
                    </span>
                    {listing.currentBid && (
                      <span className="font-medium text-violet-700">
                        Offre actuelle : {Number(listing.currentBid).toLocaleString('fr-FR')} FCFA
                        {listing.bidCount ? ` (${listing.bidCount} enchère${listing.bidCount > 1 ? 's' : ''})` : ''}
                      </span>
                    )}
                    {listing.auctionEndsAt && (
                      <span className={auctionEnded ? 'text-red-600 font-medium' : 'text-foreground'}>
                        Fin : {new Date(listing.auctionEndsAt).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                        {auctionEnded ? ' — Terminée' : ''}
                      </span>
                    )}
                  </div>
                ) : (
                  <p className="mt-1.5 text-xs font-medium text-foreground">
                    {Number(listing.price).toLocaleString('fr-FR')} FCFA
                    {listing.mileage ? ` · ${Number(listing.mileage).toLocaleString('fr-FR')} km` : ''}
                  </p>
                )}
              </div>

              {/* Actions */}
              <div className="flex flex-col gap-2 flex-shrink-0 justify-center">
                <a href={`/listings/${listing.id}`} target="_blank" rel="noopener noreferrer">
                  <Button variant="ghost" size="sm" className="w-full gap-1.5 text-xs">
                    <ExternalLink className="w-3.5 h-3.5" />Voir
                  </Button>
                </a>
                {listing.status === 'pending' && (
                  <>
                    <Button size="sm" className="gap-1.5 text-xs bg-green-600 hover:bg-green-700 text-white"
                      disabled={updateStatus.isPending}
                      onClick={() => handle(listing.id, 'live')}>
                      <CheckCircle className="w-3.5 h-3.5" />Approuver
                    </Button>
                    <Button size="sm" variant="destructive" className="gap-1.5 text-xs"
                      disabled={updateStatus.isPending}
                      onClick={() => handle(listing.id, 'rejected')}>
                      <XCircle className="w-3.5 h-3.5" />Rejeter
                    </Button>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Pagination hint */}
      {(data?.total ?? 0) > listings.length && (
        <p className="text-center text-xs text-muted-foreground pt-2">
          Affichage de {listings.length} sur {data?.total} annonces
        </p>
      )}
    </div>
  );
}

// ── Boosts tab ────────────────────────────────────────────────────────────────
// ── Dealers / radius pricing tab ──────────────────────────────────────────────
const RADIUS_OPTIONS = [
  { key: 'dealer_radius_25km',      label: '25 km',   defaultPrice: 5_000  },
  { key: 'dealer_radius_50km',      label: '50 km',   defaultPrice: 10_000 },
  { key: 'dealer_radius_100km',     label: '100 km',  defaultPrice: 18_000 },
  { key: 'dealer_radius_national',  label: 'National (sans limite)', defaultPrice: 30_000 },
] as const;

function DealersPanel() {
  const { toast } = useToast();
  const saveSetting = useAdminSaveSetting();
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const queries = RADIUS_OPTIONS.map(opt =>
    // eslint-disable-next-line react-hooks/rules-of-hooks
    useGetSiteSetting(opt.key, { query: { retry: false } as any })
  );

  // Sync loaded values into local state once
  React.useEffect(() => {
    const loaded: Record<string, string> = {};
    RADIUS_OPTIONS.forEach((opt, i) => {
      const val = (queries[i].data as any)?.value;
      if (val !== undefined && prices[opt.key] === undefined) {
        loaded[opt.key] = val;
      }
    });
    if (Object.keys(loaded).length > 0) {
      setPrices(prev => ({ ...prev, ...loaded }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queries.map(q => (q.data as any)?.value).join(',')]);

  async function saveAll() {
    setSaving(true);
    try {
      await Promise.all(
        RADIUS_OPTIONS.map(opt =>
          new Promise<void>((res, rej) =>
            saveSetting.mutate(
              { key: opt.key, data: { value: prices[opt.key] ?? String(opt.defaultPrice) } },
              { onSuccess: () => res(), onError: rej },
            )
          )
        )
      );
      toast({ title: 'Tarifs sauvegardés', description: 'Les nouveaux prix sont effectifs immédiatement.' });
    } catch {
      toast({ title: 'Erreur', description: 'Impossible de sauvegarder les tarifs.', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6 max-w-lg">
      <div>
        <h2 className="text-lg font-semibold">Tarifs de diffusion aux concessionnaires</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Définissez le prix (FCFA) pour chaque rayon de diffusion. Laissez vide pour utiliser le tarif par défaut.
        </p>
      </div>
      <div className="space-y-4">
        {RADIUS_OPTIONS.map(opt => (
          <div key={opt.key} className="flex items-center gap-4">
            <div className="w-44 flex-shrink-0">
              <p className="text-sm font-medium">{opt.label}</p>
              <p className="text-xs text-muted-foreground">Défaut : {opt.defaultPrice.toLocaleString('fr-FR')} FCFA</p>
            </div>
            <div className="flex-1 relative">
              <input
                type="number"
                min="0"
                className="w-full h-10 rounded-lg border border-gray-200 px-3 pr-16 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                placeholder={String(opt.defaultPrice)}
                value={prices[opt.key] ?? ''}
                onChange={e => setPrices(p => ({ ...p, [opt.key]: e.target.value }))}
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">FCFA</span>
            </div>
          </div>
        ))}
      </div>
      <Button onClick={saveAll} disabled={saving} className="gap-2">
        {saving ? <><Loader2 className="w-4 h-4 animate-spin" /> Sauvegarde…</> : 'Enregistrer les tarifs'}
      </Button>
    </div>
  );
}

function BoostsPanel() {
  const { toast } = useToast();
  const [statusFilter, setStatusFilter] = useState<string>('pending');
  const { data, refetch } = useAdminGetBoosts({ status: statusFilter as any });
  const approve = useAdminApproveBoost();
  const reject  = useAdminRejectBoost();

  const boosts = (data as any)?.items ?? [];

  const handleApprove = (id: number) => {
    approve.mutate({ id }, {
      onSuccess: () => { toast({ title: 'Boost approuvé ✓', description: 'La mise en avant est activée.' }); refetch(); },
      onError:   () => toast({ title: 'Erreur', variant: 'destructive' }),
    });
  };

  const handleReject = (id: number) => {
    reject.mutate({ id }, {
      onSuccess: () => { toast({ title: 'Boost refusé' }); refetch(); },
      onError:   () => toast({ title: 'Erreur', variant: 'destructive' }),
    });
  };

  const statusColor: Record<string, string> = {
    pending:   'bg-yellow-100 text-yellow-800',
    completed: 'bg-emerald-100 text-emerald-700',
    failed:    'bg-red-100 text-red-700',
    cancelled: 'bg-gray-100 text-gray-600',
  };

  return (
    <div>
      <div className="flex gap-2 mb-6 flex-wrap">
        {[
          { key: 'pending',   label: 'En attente' },
          { key: 'completed', label: 'Approuvés' },
          { key: 'failed',    label: 'Refusés' },
          { key: 'all',       label: 'Tous' },
        ].map(f => (
          <button key={f.key} onClick={() => setStatusFilter(f.key)}
            className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors
              ${statusFilter === f.key ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/80'}`}>
            {f.label}
          </button>
        ))}
      </div>

      {boosts.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          <Zap className="w-10 h-10 mx-auto mb-3 opacity-30" />
          <p>Aucune demande de boost dans cette catégorie.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {boosts.map((boost: any) => {
            const fCfg = FEATURE_CONFIG[boost.featureType as keyof typeof FEATURE_CONFIG];
            const FIcon = fCfg?.Icon ?? Zap;
            return (
              <div key={boost.id} className="bg-card rounded-xl border p-5 space-y-3">
                <div className="flex items-start justify-between gap-4 flex-wrap">
                  {/* Listing + seller */}
                  <div className="space-y-1 min-w-0">
                    <p className="font-semibold text-foreground truncate">{boost.listingTitle}</p>
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <User className="w-3.5 h-3.5" />
                      <span>{boost.sellerName ?? 'Inconnu'}</span>
                      <span className="font-mono text-xs">{boost.sellerPhone}</span>
                    </div>
                  </div>
                  {/* Status */}
                  <span className={`text-xs font-medium px-2.5 py-1 rounded-full flex-shrink-0 ${statusColor[boost.status] ?? 'bg-muted text-muted-foreground'}`}>
                    {boost.status === 'pending'   ? 'En attente'
                   : boost.status === 'completed' ? 'Approuvé'
                   : boost.status === 'failed'    ? 'Refusé'
                                                  : boost.status}
                  </span>
                </div>

                {/* Boost details */}
                <div className="flex flex-wrap gap-2">
                  <span className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full ${fCfg?.color ?? 'bg-muted text-muted-foreground'}`}>
                    <FIcon className="w-3 h-3" />{fCfg?.label ?? boost.featureType}
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full bg-muted text-muted-foreground">
                    <Clock className="w-3 h-3" />{boost.durationDays} jours
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-full bg-muted text-foreground">
                    {new Intl.NumberFormat('fr-FR').format(boost.amount)} FCFA
                  </span>
                  {boost.paymentMethod && (
                    <span className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full bg-muted text-muted-foreground">
                      {PROVIDER_LABELS[boost.paymentMethod] ?? boost.paymentMethod}
                    </span>
                  )}
                </div>

                {/* Reference */}
                {boost.reference && (
                  <div className="bg-muted/50 rounded-lg px-4 py-2.5 text-sm">
                    <span className="text-muted-foreground mr-2 text-xs uppercase tracking-wide">Référence :</span>
                    <span className="font-mono font-medium">{boost.reference}</span>
                  </div>
                )}

                <div className="text-xs text-muted-foreground">
                  {new Date(boost.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                </div>

                {boost.status === 'pending' && (
                  <div className="flex gap-2 pt-1">
                    <Button size="sm" className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
                      onClick={() => handleApprove(boost.id)} disabled={approve.isPending}>
                      <CheckCircle2 className="w-3.5 h-3.5" /> Approuver
                    </Button>
                    <Button size="sm" variant="outline" className="gap-1.5 text-red-600 border-red-200 hover:bg-red-50"
                      onClick={() => handleReject(boost.id)} disabled={reject.isPending}>
                      <XCircle className="w-3.5 h-3.5" /> Refuser
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ── Reports tab ───────────────────────────────────────────────────────────────
function ReportsPanel() {
  const { toast } = useToast();
  const [statusFilter, setStatusFilter] = useState<string>('pending');
  const { data, refetch } = useAdminGetReports({ status: statusFilter });
  const updateStatus = useAdminUpdateReportStatus();
  const updateUser   = useAdminUpdateUser();

  const reports = (data as any)?.items ?? [];

  const handleStatusChange = (id: number, status: ReportStatus) => {
    updateStatus.mutate({ id, data: { status } }, { onSuccess: () => refetch() });
  };

  const handleBan = (userId: number, isBanned: boolean) => {
    updateUser.mutate({ userId, data: { isBanned } }, {
      onSuccess: () => {
        toast({ title: isBanned ? 'Utilisateur banni' : 'Bannissement levé' });
        refetch();
      },
    });
  };

  const statusColor: Record<string, string> = {
    pending:   'bg-yellow-100 text-yellow-800',
    reviewed:  'bg-blue-100 text-blue-800',
    dismissed: 'bg-gray-100 text-gray-600',
  };

  return (
    <div>
      <div className="flex gap-2 mb-6 flex-wrap">
        {[
          { key: 'pending',   label: 'En attente' },
          { key: 'reviewed',  label: 'Traités' },
          { key: 'dismissed', label: 'Ignorés' },
          { key: 'all',       label: 'Tous' },
        ].map(f => (
          <button key={f.key} onClick={() => setStatusFilter(f.key)}
            className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors
              ${statusFilter === f.key ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/80'}`}>
            {f.label}
          </button>
        ))}
      </div>

      {reports.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          <Flag className="w-10 h-10 mx-auto mb-3 opacity-30" />
          <p>Aucun signalement dans cette catégorie.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {reports.map((report: any) => (
            <div key={report.id} className="bg-card rounded-xl border p-5 space-y-3">
              <div className="flex items-start justify-between gap-4 flex-wrap">
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground uppercase tracking-wide">Utilisateur signalé</p>
                  <div className="flex items-center gap-2">
                    <User className="w-4 h-4 text-muted-foreground" />
                    <span className="font-semibold">{report.reportedName ?? 'Inconnu'}</span>
                    {report.reportedBanned && <Badge variant="destructive" className="text-[10px]">Banni</Badge>}
                  </div>
                  <p className="text-xs text-muted-foreground font-mono">{report.reportedPhone}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground uppercase tracking-wide">Signalé par</p>
                  <p className="font-medium text-sm">{report.reporterName ?? 'Inconnu'}</p>
                  <p className="text-xs text-muted-foreground font-mono">{report.reporterPhone}</p>
                </div>
                <span className={`text-xs font-medium px-2.5 py-1 rounded-full ${statusColor[report.status]}`}>
                  {report.status === 'pending' ? 'En attente' : report.status === 'reviewed' ? 'Traité' : 'Ignoré'}
                </span>
              </div>
              <div className="bg-muted/50 rounded-lg px-4 py-3 text-sm">
                <span className="font-medium text-muted-foreground mr-2">Motif :</span>{report.reason}
              </div>
              <div className="text-xs text-muted-foreground">
                {new Date(report.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
              </div>
              <div className="flex items-center gap-2 flex-wrap pt-1">
                {report.status === 'pending' && (
                  <>
                    <Button size="sm" variant="outline" className="gap-1.5 text-blue-600 border-blue-200 hover:bg-blue-50"
                      onClick={() => handleStatusChange(report.id, 'reviewed')}>
                      <CheckCircle className="w-3.5 h-3.5" /> Marquer traité
                    </Button>
                    <Button size="sm" variant="outline" className="gap-1.5 text-gray-500"
                      onClick={() => handleStatusChange(report.id, 'dismissed')}>
                      <XCircle className="w-3.5 h-3.5" /> Ignorer
                    </Button>
                  </>
                )}
                {!report.reportedBanned ? (
                  <Button size="sm" variant="destructive" className="gap-1.5 ml-auto"
                    onClick={() => handleBan(report.reportedId, true)}>
                    <Ban className="w-3.5 h-3.5" /> Bannir
                  </Button>
                ) : (
                  <Button size="sm" variant="outline" className="gap-1.5 ml-auto text-green-600 border-green-200 hover:bg-green-50"
                    onClick={() => handleBan(report.reportedId, false)}>
                    <CheckCircle className="w-3.5 h-3.5" /> Lever le bannissement
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────
export default function AdminPage() {
  const { user, isAuthenticated } = useAuth();
  const [, setLocation] = useLocation();
  const [tab, setTab] = useState<AdminTab>('listings');

  if (!isAuthenticated || user?.role !== 'admin') {
    return (
      <div className="flex items-center justify-center min-h-[60vh] text-muted-foreground">
        Accès réservé aux administrateurs.
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 py-8">
      <div className="flex items-center gap-3 mb-8">
        <Shield className="w-7 h-7 text-primary" />
        <h1 className="text-2xl font-bold">Modération</h1>
      </div>

      {/* Tab bar */}
      <div className="flex gap-1 mb-8 border-b overflow-x-auto">
        <button
          onClick={() => setTab('listings')}
          className={`flex items-center gap-2 px-5 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px whitespace-nowrap ${
            tab === 'listings'
              ? 'border-primary text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <List className="w-4 h-4" />Annonces
        </button>
        <button
          onClick={() => setTab('boosts')}
          className={`flex items-center gap-2 px-5 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px whitespace-nowrap ${
            tab === 'boosts'
              ? 'border-primary text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <Zap className="w-4 h-4" />Boosts
        </button>
        <button
          onClick={() => setTab('reports')}
          className={`flex items-center gap-2 px-5 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px ${
            tab === 'reports'
              ? 'border-primary text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <Flag className="w-4 h-4" />Signalements
        </button>
        <button
          onClick={() => setTab('appearance')}
          className={`flex items-center gap-2 px-5 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px ${
            tab === 'appearance'
              ? 'border-primary text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <Paintbrush className="w-4 h-4" />Apparence
        </button>
        <button
          onClick={() => setTab('dealers')}
          className={`flex items-center gap-2 px-5 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px ${
            tab === 'dealers'
              ? 'border-primary text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <Building2 className="w-4 h-4" />Concessionnaires
        </button>
      </div>

      {tab === 'listings'   && <ListingsPanel />}
      {tab === 'boosts'     && <BoostsPanel />}
      {tab === 'reports'    && <ReportsPanel />}
      {tab === 'appearance' && <AppearancePanel />}
      {tab === 'dealers'    && <DealersPanel />}
    </div>
  );
}
