import React, { useState, useRef, useEffect } from 'react';
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, BarChart, Bar, CartesianGrid } from 'recharts';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { useLocation } from 'wouter';
import {
  useAdminGetReports,
  useAdminUpdateReportStatus,
  useAdminUpdateUser,
  useAdminGetUsers,
  useAdminGetBoosts,
  useAdminApproveBoost,
  useAdminRejectBoost,
  useAdminRequestSettingUploadUrl,
  useAdminSaveSetting,
  useAdminSetRenewalDiscount,
  useGetSiteSetting,
  useGetListingFees,
  useAdminUpdateListingFees,
  useAdminGetDealers,
  useAdminUpdateDealerStatus,
  useAdminGetListings,
  useAdminGrantProAccess,
  useAdminRevokeProAccess,
  customFetch,
} from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import {
  Shield, Flag, Ban, CheckCircle, XCircle, User, AlertTriangle, ShieldAlert, ShieldCheck,
  Zap, Star, TrendingUp, Clock, CheckCircle2, ImagePlus, Loader2, Paintbrush, Building2, Wrench, MapPin, Handshake, Power, DollarSign, FileText, Send, BarChart2, Users, Car, RefreshCw, Trash2, ExternalLink, Bell, Search, ChevronDown, ChevronUp, Globe, KeyRound,
} from 'lucide-react';

type ReportStatus = 'pending' | 'reviewed' | 'dismissed';
type AdminTab = 'stats' | 'listings' | 'boosts' | 'reports' | 'listing-reports' | 'appearance' | 'dealers' | 'services' | 'conciergerie' | 'users' | 'verification' | 'reviews' | 'payments' | 'broadcast' | 'announcement' | 'inspection-requests' | 'disputes' | 'makes' | 'campaigns' | 'auctions' | 'devtools';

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

// ── Stats panel ──────────────────────────────────────────────────────────────
function StatsPanel() {
  const { data: stats, isLoading, refetch, isFetching } = useQuery<{
    totalUsers: number; totalListings: number; pendingListings: number;
    liveListings: number; rejectedListings: number; totalDealers: number;
    pendingDealers: number; approvedDealers: number; totalRevenue: number;
    revenueThisMonth: number; newUsersThisWeek: number;
    listingsByType: { type: string; count: number }[];
  }>({
    queryKey: ['/api/admin/stats'],
    queryFn: async () => {
      const r = await fetch('/api/admin/stats', { headers: { Authorization: `Bearer ${localStorage.getItem('automoto_token') ?? ''}` } });
      if (!r.ok) throw new Error('Erreur');
      return r.json();
    },
    staleTime: 60_000,
  });

  const { data: analyticsData } = useQuery<{
    dailyListings: Array<{ date: string; count: number }>;
    dailyUsers: Array<{ date: string; count: number }>;
    dailyRevenue: Array<{ date: string; amount: number }>;
  }>({
    queryKey: ['/api/admin/analytics'],
    queryFn: async () => {
      const r = await fetch('/api/admin/analytics', { headers: { Authorization: `Bearer ${localStorage.getItem('automoto_token') ?? ''}` } });
      if (!r.ok) throw new Error('Erreur');
      return r.json();
    },
    staleTime: 60_000,
  });

  const fmt   = (n: number) => new Intl.NumberFormat('fr-FR').format(n);
  const money = (n: number) => new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 0 }).format(n) + ' FCFA';

  const VEHICLE_LABELS: Record<string, string> = {
    car: 'Voitures', moto: 'Motos', van: 'Utilitaires', truck: 'Camions',
    boat: 'Bateaux', tractor: 'Tracteurs', other: 'Autres',
  };

  const StatCard = ({ label, value, sub, icon: Icon, color }: { label: string; value: string; sub?: string; icon: React.ElementType; color: string }) => (
    <div className={`bg-card border border-border rounded-2xl p-5 flex items-start gap-4`}>
      <div className={`w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0 ${color}`}>
        <Icon className="w-5 h-5" />
      </div>
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground font-medium mb-0.5">{label}</p>
        <p className="text-2xl font-bold tabular-nums leading-tight">{isLoading ? '…' : value}</p>
        {sub && <p className="text-xs text-muted-foreground mt-0.5">{sub}</p>}
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold">Vue d'ensemble</h2>
        <button onClick={() => refetch()} disabled={isFetching}
          className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors">
          <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} />Actualiser
        </button>
      </div>

      {/* Revenue */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <StatCard label="Revenus total" value={isLoading ? '…' : money(stats?.totalRevenue ?? 0)} sub="Paiements complétés" icon={DollarSign} color="bg-green-100 text-green-700" />
        <StatCard label="Revenus ce mois" value={isLoading ? '…' : money(stats?.revenueThisMonth ?? 0)} sub="Depuis le 1er du mois" icon={TrendingUp} color="bg-emerald-100 text-emerald-700" />
      </div>

      {/* Users + Listings */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Utilisateurs" value={isLoading ? '…' : fmt(stats?.totalUsers ?? 0)} sub={`+${stats?.newUsersThisWeek ?? 0} cette semaine`} icon={Users} color="bg-blue-100 text-blue-700" />
        <StatCard label="Concessionnaires" value={isLoading ? '…' : fmt(stats?.approvedDealers ?? 0)} sub={`${stats?.pendingDealers ?? 0} en attente`} icon={Building2} color="bg-purple-100 text-purple-700" />
        <StatCard label="Annonces actives" value={isLoading ? '…' : fmt(stats?.liveListings ?? 0)} sub={`${stats?.pendingListings ?? 0} en attente · ${stats?.rejectedListings ?? 0} rejetées`} icon={Car} color="bg-amber-100 text-amber-700" />
        <StatCard label="Annonces total" value={isLoading ? '…' : fmt(stats?.totalListings ?? 0)} sub="Toutes statuts confondus" icon={BarChart2} color="bg-slate-100 text-slate-700" />
      </div>

      {/* Listings by type */}
      {stats?.listingsByType && stats.listingsByType.length > 0 && (
        <div className="bg-card border border-border rounded-2xl p-5">
          <h3 className="text-sm font-semibold mb-4">Annonces actives par type</h3>
          <div className="space-y-2.5">
            {[...stats.listingsByType].sort((a, b) => b.count - a.count).map(({ type, count }) => {
              const max = Math.max(...stats.listingsByType.map(r => r.count));
              const pct = max > 0 ? Math.round((count / max) * 100) : 0;
              return (
                <div key={type} className="flex items-center gap-3">
                  <div className="w-24 text-xs text-muted-foreground text-right shrink-0">{VEHICLE_LABELS[type] ?? type}</div>
                  <div className="flex-1 bg-muted rounded-full h-2 overflow-hidden">
                    <div className="h-2 rounded-full bg-accent transition-all" style={{ width: `${pct}%` }} />
                  </div>
                  <div className="w-8 text-xs font-semibold tabular-nums text-right shrink-0">{count}</div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Analytics charts */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-6">
        {/* Daily listings */}
        <div className="bg-card border border-border rounded-2xl p-5">
          <h3 className="text-sm font-semibold mb-4">Nouvelles annonces (30 jours)</h3>
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analyticsData?.dailyListings ?? []} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="date" tickFormatter={(d: string) => String(new Date(d).getDate())} tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                <Tooltip labelFormatter={(d: string) => new Date(d).toLocaleDateString('fr-FR')} formatter={(v: number) => [v, 'Annonces']} />
                <Bar dataKey="count" fill="hsl(var(--accent))" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Daily users */}
        <div className="bg-card border border-border rounded-2xl p-5">
          <h3 className="text-sm font-semibold mb-4">Nouveaux utilisateurs (30 jours)</h3>
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={analyticsData?.dailyUsers ?? []} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="date" tickFormatter={(d: string) => String(new Date(d).getDate())} tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                <Tooltip labelFormatter={(d: string) => new Date(d).toLocaleDateString('fr-FR')} formatter={(v: number) => [v, 'Utilisateurs']} />
                <Line type="monotone" dataKey="count" stroke="hsl(var(--accent))" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Daily revenue */}
        <div className="bg-card border border-border rounded-2xl p-5">
          <h3 className="text-sm font-semibold mb-4">Revenus (30 jours)</h3>
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analyticsData?.dailyRevenue ?? []} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="date" tickFormatter={(d: string) => String(new Date(d).getDate())} tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} tickFormatter={(v: number) => new Intl.NumberFormat('fr-FR', { notation: 'compact' }).format(v)} />
                <Tooltip
                  labelFormatter={(d: string) => new Date(d).toLocaleDateString('fr-FR')}
                  formatter={(v: number) => [new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 0 }).format(v) + ' XOF', 'Revenus']}
                />
                <Bar dataKey="amount" fill="hsl(var(--accent))" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Seller Analytics ─────────────────────────────────────────────────────────
type SellerSortKey = 'active_listings' | 'sold_count' | 'total_views';

function SellerStatsPanel() {
  const [sortBy, setSortBy] = useState<SellerSortKey>('active_listings');

  const { data, isLoading, refetch, isFetching } = useQuery<Array<{
    id: string;
    name: string;
    phone: string;
    seller_tier: string;
    active_listings: number;
    sold_count: number;
    total_views: number;
    last_listing_at: string | null;
  }>>({
    queryKey: ['/api/admin/seller-stats'],
    queryFn: async () => {
      const r = await fetch('/api/admin/seller-stats', {
        headers: { Authorization: `Bearer ${localStorage.getItem('automoto_token') ?? ''}` },
      });
      if (!r.ok) throw new Error('Erreur chargement vendeurs');
      return r.json();
    },
    staleTime: 60_000,
  });

  const TIER_LABELS: Record<string, { label: string; color: string }> = {
    free:    { label: 'Gratuit',    color: 'bg-slate-100 text-slate-600' },
    basic:   { label: 'Basic',      color: 'bg-blue-100 text-blue-700' },
    premium: { label: 'Premium',    color: 'bg-amber-100 text-amber-700' },
    pro:     { label: 'Pro',        color: 'bg-purple-100 text-purple-700' },
  };

  const SORT_COLS: { key: SellerSortKey; label: string }[] = [
    { key: 'active_listings', label: 'Annonces actives' },
    { key: 'sold_count',      label: 'Vendus' },
    { key: 'total_views',     label: 'Total vues' },
  ];

  const sorted = [...(data ?? [])].sort((a, b) => b[sortBy] - a[sortBy]);

  const fmt = (n: number) => new Intl.NumberFormat('fr-FR').format(n);
  const fmtDate = (s: string | null) =>
    s ? new Date(s).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold">Top Vendeurs</h2>
        <button onClick={() => refetch()} disabled={isFetching}
          className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors">
          <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} />Actualiser
        </button>
      </div>

      {/* Sort toggle */}
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-xs text-muted-foreground">Trier par :</span>
        {SORT_COLS.map(({ key, label }) => (
          <button
            key={key}
            onClick={() => setSortBy(key)}
            className={`px-3 py-1 text-xs rounded-full border transition-colors ${
              sortBy === key
                ? 'bg-accent text-accent-foreground border-accent font-semibold'
                : 'border-border text-muted-foreground hover:text-foreground hover:border-foreground/30'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Table */}
      <div className="bg-card border border-border rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40">
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Vendeur</th>
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Plan</th>
                <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground">Annonces actives</th>
                <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground">Vendus</th>
                <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground">Total vues</th>
                <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground">Dernière annonce</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="text-center py-10 text-muted-foreground text-sm">Chargement…</td>
                </tr>
              ) : sorted.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-center py-10 text-muted-foreground text-sm">Aucune donnée</td>
                </tr>
              ) : sorted.map((s, i) => {
                const tierInfo = TIER_LABELS[s.seller_tier] ?? { label: s.seller_tier, color: 'bg-slate-100 text-slate-600' };
                return (
                  <tr key={s.id} className={`border-b border-border last:border-0 hover:bg-muted/30 transition-colors ${i % 2 === 0 ? '' : 'bg-muted/10'}`}>
                    <td className="px-4 py-3">
                      <div className="font-medium leading-tight">{s.name || '—'}</div>
                      <div className="text-xs text-muted-foreground mt-0.5">{s.phone || '—'}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${tierInfo.color}`}>
                        {tierInfo.label}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums font-semibold">
                      {fmt(s.active_listings)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">
                      {fmt(s.sold_count)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">
                      {fmt(s.total_views)}
                    </td>
                    <td className="px-4 py-3 text-right text-xs text-muted-foreground whitespace-nowrap">
                      {fmtDate(s.last_listing_at)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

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
      {/* ── Card images ─────────────────────────────────────────────── */}
      <div className="border-t pt-8 space-y-8">
        <h3 className="font-semibold">Images des cartes Services</h3>
        <MechCardImageUpload />
        <div className="pt-6 border-t">
          <ManagedCardImageUpload />
        </div>
        <div className="pt-6 border-t">
          <BoostCardImageUpload />
        </div>
      </div>

    </div>
  );
}

// ── Boosts tab ────────────────────────────────────────────────────────────────
// ── Dealers / radius pricing tab ──────────────────────────────────────────────

const SLIDER_SETTINGS = [
  { key: 'dealer_radius_km_min',         label: 'Rayon minimum (km)',           defaultVal: '25',    unit: 'km',   hint: 'Valeur minimale du curseur' },
  { key: 'dealer_radius_km_max',         label: 'Rayon maximum (km)',           defaultVal: '500',   unit: 'km',   hint: 'Valeur maximale du curseur' },
  { key: 'dealer_radius_price_min',      label: 'Prix au rayon minimum',        defaultVal: '5000',  unit: 'FCFA', hint: 'Prix affiché quand le curseur est au minimum' },
  { key: 'dealer_radius_price_max',      label: 'Prix au rayon maximum',        defaultVal: '30000', unit: 'FCFA', hint: 'Prix affiché quand le curseur est au maximum' },
  { key: 'dealer_radius_national_price', label: 'Prix — Toute la Côte d\'Ivoire', defaultVal: '35000', unit: 'FCFA', hint: 'Prix pour la couverture nationale complète' },
] as const;

// ── Dealer applications (approve/reject) ─────────────────────────────────────
function DealerApplicationsPanel() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [status, setStatus] = useState<'pending' | 'approved' | 'rejected'>('pending');
  const [page, setPage] = useState(1);
  const { data, isLoading, refetch } = useAdminGetDealers({ status, page, limit: 20 } as any);
  const updateStatus = useAdminUpdateDealerStatus();

  const handle = async (dealerId: number, nextStatus: 'approved' | 'rejected') => {
    try {
      await updateStatus.mutateAsync({ dealerId, data: { status: nextStatus } });
      toast({ title: nextStatus === 'approved' ? 'Concession approuvée ✓' : 'Concession refusée' });
      refetch();
    } catch {
      toast({ title: 'Erreur', variant: 'destructive' });
    }
  };

  const dealers: any[] = (data as any)?.items ?? [];
  const total: number  = (data as any)?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / 20));

  return (
    <div className="space-y-5 max-w-3xl">
      <div>
        <h2 className="text-lg font-semibold flex items-center gap-2"><Building2 className="w-5 h-5" />Demandes concessionnaires</h2>
        <p className="text-sm text-muted-foreground mt-1">Approuvez ou refusez les demandes d'inscription concessionnaire.</p>
      </div>

      {/* Filter tabs */}
      <div className="flex gap-2 flex-wrap">
        {(['pending','approved','rejected'] as const).map(s => (
          <button key={s} onClick={() => { setStatus(s); setPage(1); }}
            className={`text-sm px-3 py-1.5 rounded-lg border transition-colors ${status === s ? 'bg-primary text-primary-foreground border-primary' : 'border-border text-muted-foreground hover:text-foreground'}`}>
            {s === 'pending' ? 'En attente' : s === 'approved' ? 'Approuvées' : 'Refusées'}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="flex justify-center py-10"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
      ) : dealers.length === 0 ? (
        <div className="text-center py-10 bg-muted/20 rounded-xl border border-dashed">
          <p className="text-sm text-muted-foreground">Aucune demande {status === 'pending' ? 'en attente' : status === 'approved' ? 'approuvée' : 'refusée'}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {dealers.map((d: any) => (
            <div key={d.id} className="bg-card border border-border rounded-xl p-4 flex flex-col sm:flex-row sm:items-center gap-4">
              <div className="flex-1 min-w-0 space-y-0.5">
                <p className="font-semibold">{d.name || `Concession #${d.id}`}</p>
                <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                  {d.city && <span className="flex items-center gap-0.5"><MapPin className="w-3 h-3" />{d.city}</span>}
                  {d.phone && <span>{d.phone}</span>}
                  {d.email && <span>{d.email}</span>}
                  {d.licenseNumber && <span>Lic: {d.licenseNumber}</span>}
                </div>
                <p className="text-xs text-muted-foreground">{d.description?.slice(0, 100) || 'Aucune description'}{d.description?.length > 100 ? '…' : ''}</p>
                <p className="text-xs text-muted-foreground">Inscrit le {new Date(d.createdAt).toLocaleDateString('fr-FR')}</p>
              </div>
              {status === 'pending' && (
                <div className="flex gap-2 shrink-0">
                  <Button size="sm" variant="outline" className="border-destructive text-destructive hover:bg-destructive/10"
                    disabled={updateStatus.isPending}
                    onClick={() => handle(d.id, 'rejected')}>
                    <XCircle className="w-4 h-4 mr-1" />Refuser
                  </Button>
                  <Button size="sm" className="bg-green-600 hover:bg-green-700 text-white"
                    disabled={updateStatus.isPending}
                    onClick={() => handle(d.id, 'approved')}>
                    <CheckCircle className="w-4 h-4 mr-1" />Approuver
                  </Button>
                </div>
              )}
              {status !== 'pending' && (
                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  {status === 'approved' && (
                    <>
                      <select
                        defaultValue={d.plan ?? 'basic'}
                        onChange={async (e) => {
                          try {
                            await customFetch(`/api/admin/dealers/${d.id}/plan`, {
                              method: 'PATCH',
                              body: JSON.stringify({ plan: e.target.value }),
                              headers: { 'Content-Type': 'application/json' },
                            });
                            toast({ title: `Plan mis à jour : ${e.target.value}` });
                            refetch();
                          } catch {
                            toast({ title: 'Erreur', variant: 'destructive' });
                          }
                        }}
                        className="text-xs px-2 py-1 rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary/20"
                      >
                        <option value="basic">Basic</option>
                        <option value="premium">Premium</option>
                        <option value="enterprise">Enterprise</option>
                      </select>
                      <select
                        defaultValue={d.certificationLevel ?? 'none'}
                        onChange={async (e) => {
                          try {
                            await customFetch(`/api/admin/dealers/${d.id}/certification`, {
                              method: 'PATCH',
                              body: JSON.stringify({ certificationLevel: e.target.value }),
                              headers: { 'Content-Type': 'application/json' },
                            });
                            const labels: Record<string, string> = { none: 'Aucune', verified: '✓ Vérifié', premium: '⭐ Premium', elite: '💎 Élite' };
                            toast({ title: `Certification : ${labels[e.target.value] ?? e.target.value}` });
                            refetch();
                          } catch {
                            toast({ title: 'Erreur', variant: 'destructive' });
                          }
                        }}
                        className="text-xs px-2 py-1 rounded-lg border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary/20"
                        title="Niveau de certification"
                      >
                        <option value="none">🔘 Aucune</option>
                        <option value="verified">✓ Vérifié</option>
                        <option value="premium">⭐ Premium</option>
                        <option value="elite">💎 Élite</option>
                      </select>
                      <button
                        title={d.isFeatured ? 'Retirer de la une' : 'Mettre en avant'}
                        onClick={async () => {
                          try {
                            await customFetch(`/api/admin/dealers/${d.id}/status`, {
                              method: 'PATCH',
                              body: JSON.stringify({ status: 'approved', isFeatured: !d.isFeatured }),
                            });
                            toast({ title: d.isFeatured ? 'Retiré de la une' : 'Mis en avant ⭐' });
                            refetch();
                          } catch {
                            toast({ title: 'Erreur', variant: 'destructive' });
                          }
                        }}
                        className={`p-1.5 rounded-lg border transition-colors ${d.isFeatured ? 'bg-amber-50 border-amber-300 text-amber-500 hover:bg-amber-100' : 'border-border text-muted-foreground hover:text-amber-500 hover:border-amber-300'}`}
                      >
                        <Star className="w-4 h-4" />
                      </button>
                      <button
                        title={d.hasLocation ? 'Désactiver le module Location' : 'Activer le module Location'}
                        onClick={async () => {
                          try {
                            await customFetch(`/api/admin/dealers/${d.id}/modules`, {
                              method: 'PATCH',
                              body: JSON.stringify({ hasLocation: !d.hasLocation }),
                              headers: { 'Content-Type': 'application/json' },
                            });
                            toast({ title: d.hasLocation ? 'Module Location désactivé' : 'Module Location activé 🚗' });
                            refetch();
                          } catch {
                            toast({ title: 'Erreur', variant: 'destructive' });
                          }
                        }}
                        className={`p-1.5 rounded-lg border transition-colors flex items-center gap-1 ${d.hasLocation ? 'bg-blue-50 border-blue-300 text-blue-600 hover:bg-blue-100' : 'border-border text-muted-foreground hover:text-blue-600 hover:border-blue-300'}`}
                      >
                        <KeyRound className="w-4 h-4" />
                      </button>
                    </>
                  )}
                  <Badge variant={status === 'approved' ? 'default' : 'destructive'} className="shrink-0">
                    {status === 'approved' ? (d.isFeatured ? '⭐ Approuvée' : 'Approuvée') : 'Refusée'}
                  </Badge>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Pagination */}
      {pages > 1 && (
        <div className="flex gap-2 justify-center pt-2">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>Précédent</Button>
          <span className="text-sm self-center text-muted-foreground">Page {page}/{pages}</span>
          <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => setPage(p => p + 1)}>Suivant</Button>
        </div>
      )}
    </div>
  );
}

function DealersPanel() {
  const { toast } = useToast();
  const saveSetting = useAdminSaveSetting();
  const [fields, setFields] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const queries = SLIDER_SETTINGS.map(s =>
    // eslint-disable-next-line react-hooks/rules-of-hooks
    useGetSiteSetting(s.key, { query: { retry: false } as any })
  );

  React.useEffect(() => {
    const loaded: Record<string, string> = {};
    SLIDER_SETTINGS.forEach((s, i) => {
      const val = (queries[i].data as any)?.value;
      if (val !== undefined && fields[s.key] === undefined) loaded[s.key] = val;
    });
    if (Object.keys(loaded).length > 0) setFields(prev => ({ ...prev, ...loaded }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queries.map(q => (q.data as any)?.value).join(',')]);

  async function saveAll() {
    setSaving(true);
    try {
      await Promise.all(
        SLIDER_SETTINGS.map(s =>
          new Promise<void>((res, rej) =>
            saveSetting.mutate(
              { key: s.key, data: { value: fields[s.key] ?? s.defaultVal } },
              { onSuccess: () => res(), onError: rej },
            )
          )
        )
      );
      toast({ title: 'Paramètres sauvegardés', description: 'Le curseur de rayon utilise désormais ces valeurs.' });
    } catch {
      toast({ title: 'Erreur', description: 'Impossible de sauvegarder.', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6 max-w-lg">
      <div>
        <h2 className="text-lg font-semibold">Curseur de rayon — tarification</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Le prix est calculé par interpolation linéaire entre le rayon minimum et le rayon maximum. La couverture nationale est un tarif fixe distinct.
        </p>
      </div>
      <div className="space-y-4">
        {SLIDER_SETTINGS.map(s => (
          <div key={s.key}>
            <div className="flex items-center gap-4">
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium">{s.label}</p>
                <p className="text-xs text-muted-foreground">{s.hint} · Défaut : {s.defaultVal} {s.unit}</p>
              </div>
              <div className="relative w-40 flex-shrink-0">
                <input
                  type="number"
                  min="0"
                  className="w-full h-10 rounded-lg border border-gray-200 px-3 pr-14 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                  placeholder={s.defaultVal}
                  value={fields[s.key] ?? ''}
                  onChange={e => setFields(f => ({ ...f, [s.key]: e.target.value }))}
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">{s.unit}</span>
              </div>
            </div>
          </div>
        ))}
      </div>
      <Button onClick={saveAll} disabled={saving} className="gap-2">
        {saving ? <><Loader2 className="w-4 h-4 animate-spin" /> Sauvegarde…</> : 'Enregistrer'}
      </Button>

      <RenewalDiscountPanel />
      <DealerNetworkCardSettings />
    </div>
  );
}

function DealerNetworkCardSettings() {
  const { toast } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = React.useState(false);
  const [descText, setDescText]   = React.useState('');
  const [savingDesc, setSavingDesc] = React.useState(false);

  const requestUrl  = useAdminRequestSettingUploadUrl();
  const saveSetting = useAdminSaveSetting();

  const { data: imgData,  refetch: refetchImg  } = useGetSiteSetting('dealer_network_card_image',       { query: { retry: false } as any });
  const { data: descData, refetch: refetchDesc } = useGetSiteSetting('dealer_network_card_description', { query: { retry: false } as any });

  React.useEffect(() => {
    const val = (descData as any)?.value;
    if (val !== undefined && descText === '') setDescText(val);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [(descData as any)?.value]);

  const imgUrl = (imgData as any)?.value
    ? `/api/storage/objects/${((imgData as any).value as string).replace(/^\/objects\//, '')}`
    : null;

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast({ title: 'Fichier invalide', description: 'Choisissez une image (JPG, PNG, WebP…)', variant: 'destructive' }); return;
    }
    setUploading(true);
    try {
      const { uploadURL, objectPath } = await new Promise<{ uploadURL: string; objectPath: string }>((res, rej) =>
        requestUrl.mutate({ data: { name: file.name, size: file.size, contentType: file.type } }, { onSuccess: res, onError: rej })
      );
      const put = await fetch(uploadURL, { method: 'PUT', headers: { 'Content-Type': file.type }, body: file });
      if (!put.ok) throw new Error('Upload failed');
      await new Promise<void>((res, rej) =>
        saveSetting.mutate({ params: { key: 'dealer_network_card_image' }, data: { value: objectPath } } as any, { onSuccess: () => res(), onError: rej })
      );
      refetchImg();
      toast({ title: '✓ Image enregistrée', description: 'Elle remplace le diagramme sur la carte réseau concessionnaires.' });
    } catch {
      toast({ title: 'Erreur', description: "Impossible d'uploader l'image.", variant: 'destructive' });
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function removeImage() {
    await new Promise<void>((res, rej) =>
      saveSetting.mutate({ params: { key: 'dealer_network_card_image' }, data: { value: '' } } as any, { onSuccess: () => res(), onError: rej })
    );
    refetchImg();
    toast({ title: 'Image supprimée', description: 'Le diagramme SVG par défaut s\'affiche à nouveau.' });
  }

  async function saveDesc() {
    setSavingDesc(true);
    try {
      await new Promise<void>((res, rej) =>
        saveSetting.mutate({ params: { key: 'dealer_network_card_description' }, data: { value: descText } } as any, { onSuccess: () => res(), onError: rej })
      );
      refetchDesc();
      toast({ title: '✓ Texte enregistré', description: 'La description de la carte réseau est mise à jour.' });
    } catch {
      toast({ title: 'Erreur', description: 'Impossible de sauvegarder.', variant: 'destructive' });
    } finally {
      setSavingDesc(false);
    }
  }

  return (
    <div className="space-y-6 pt-6 border-t border-gray-200">
      <h2 className="text-base font-semibold flex items-center gap-2">
        <Building2 className="w-4 h-4 text-blue-600" />
        Carte réseau concessionnaires
      </h2>

      {/* Description text */}
      <div className="space-y-2">
        <p className="text-sm font-medium">Texte descriptif</p>
        <p className="text-xs text-muted-foreground">Affiché sous le titre de la carte. Laissez vide pour utiliser le texte par défaut.</p>
        <textarea
          rows={4}
          className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 resize-none"
          placeholder="Votre annonce sera partagée avec +200 concessionnaires agréés…"
          value={descText}
          onChange={e => setDescText(e.target.value)}
        />
        <Button onClick={saveDesc} disabled={savingDesc} size="sm" variant="outline" className="gap-2">
          {savingDesc ? <><Loader2 className="w-3 h-3 animate-spin" /> Sauvegarde…</> : 'Enregistrer le texte'}
        </Button>
      </div>

      {/* Image / diagram */}
      <div className="space-y-2">
        <p className="text-sm font-medium">Image / diagramme (panneau droit)</p>
        <p className="text-xs text-muted-foreground">Remplace le diagramme SVG par défaut. Format recommandé : 640×480px, fond gris clair.</p>
        <div className="flex items-start gap-4">
          {imgUrl ? (
            <img src={imgUrl} alt="Aperçu" className="w-32 h-24 rounded-xl object-cover border border-gray-200 flex-shrink-0" />
          ) : (
            <div className="w-32 h-24 rounded-xl bg-gray-100 border border-gray-200 flex items-center justify-center flex-shrink-0">
              <Globe className="w-8 h-8 text-gray-400" />
            </div>
          )}
          <div className="space-y-2">
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleFile} />
            <Button onClick={() => fileRef.current?.click()} disabled={uploading} variant="outline" size="sm" className="gap-2">
              {uploading ? <><Loader2 className="w-4 h-4 animate-spin" />Upload…</> : <><ImagePlus className="w-4 h-4" />{imgUrl ? 'Changer l\'image' : 'Uploader une image'}</>}
            </Button>
            {imgUrl && (
              <button type="button" onClick={removeImage} className="block text-xs text-red-500 hover:text-red-700 transition-colors">
                Supprimer (revenir au diagramme)
              </button>
            )}
            <p className="text-xs text-muted-foreground">JPG, PNG ou WebP · max 5 Mo</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function RenewalDiscountPanel() {
  const { toast } = useToast();
  const { data: current }  = useGetSiteSetting('renewal_discount_percent',   { query: { retry: false } as any });
  const { data: expirySetting } = useGetSiteSetting('renewal_discount_expires_at', { query: { retry: false } as any });
  const [pct, setPct]           = React.useState('');
  const [expiresAt, setExpiresAt] = React.useState(''); // datetime-local value
  const setDiscount = useAdminSetRenewalDiscount();

  // Pre-fill from saved values once loaded
  React.useEffect(() => {
    const val = (current as any)?.value;
    if (val !== undefined && pct === '') setPct(val === '0' ? '' : val);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [(current as any)?.value]);

  React.useEffect(() => {
    const raw = (expirySetting as any)?.value;
    if (raw && expiresAt === '') {
      // Convert ISO string to datetime-local format (YYYY-MM-DDTHH:MM)
      const d = new Date(raw);
      if (!isNaN(d.getTime())) {
        const pad = (n: number) => String(n).padStart(2, '0');
        setExpiresAt(`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [(expirySetting as any)?.value]);

  const currentPct     = Number((current as any)?.value ?? 0);
  const currentExpiry  = (expirySetting as any)?.value;
  const expiryDate     = currentExpiry ? new Date(currentExpiry) : null;
  const expired        = expiryDate && expiryDate <= new Date();

  function apply() {
    const percent = pct === '' ? 0 : Number(pct);
    if (isNaN(percent) || percent < 0 || percent > 100) {
      toast({ title: 'Valeur invalide', description: 'Entrez un pourcentage entre 0 et 100.', variant: 'destructive' });
      return;
    }
    const expiresAtIso = expiresAt ? new Date(expiresAt).toISOString() : undefined;
    setDiscount.mutate({ data: { percent, ...(expiresAtIso ? { expiresAt: expiresAtIso } : {}) } as any }, {
      onSuccess: (res) => {
        const r = res as any;
        toast({
          title: percent > 0 ? `🏷️ Remise de ${r.percent}% activée` : 'Remise désactivée',
          description: percent > 0
            ? `${r.notified} vendeur${r.notified !== 1 ? 's' : ''} notifié${r.notified !== 1 ? 's' : ''} par push.${r.expiresAt ? ` Expiration automatique le ${new Date(r.expiresAt).toLocaleString('fr-FR')}.` : ''}`
            : 'Les frais de renouvellement sont de nouveau au tarif standard.',
        });
      },
      onError: () => toast({ title: 'Erreur', variant: 'destructive' }),
    });
  }

  return (
    <div className="pt-6 mt-6 border-t space-y-4">
      <div>
        <h2 className="text-base font-semibold">Remise sur le renouvellement</h2>
        <p className="text-sm text-muted-foreground mt-0.5">
          Fixez un pourcentage de réduction sur tous les frais de prolongation. Les vendeurs ayant une annonce en ligne seront notifiés par push.
          {currentPct > 0 && !expired && (
            <span className="ml-1.5 font-medium text-accent">Actuelle : {currentPct}%{expiryDate && ` · expire le ${expiryDate.toLocaleString('fr-FR')}`}</span>
          )}
          {expired && <span className="ml-1.5 font-medium text-muted-foreground">Expirée</span>}
        </p>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label className="text-xs text-muted-foreground mb-1 block">Remise (%)</label>
          <div className="relative w-28">
            <input
              type="number"
              min="0"
              max="100"
              value={pct}
              onChange={e => setPct(e.target.value)}
              placeholder="0"
              className="w-full h-10 rounded-lg border border-gray-200 px-3 pr-7 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">%</span>
          </div>
        </div>
        <div>
          <label className="text-xs text-muted-foreground mb-1 block">Expiration automatique <span className="opacity-60">(optionnel)</span></label>
          <input
            type="datetime-local"
            value={expiresAt}
            onChange={e => setExpiresAt(e.target.value)}
            className="h-10 rounded-lg border border-gray-200 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </div>
        <Button onClick={apply} disabled={setDiscount.isPending} className="gap-2 shrink-0">
          {setDiscount.isPending
            ? <><Loader2 className="w-4 h-4 animate-spin" />…</>
            : (pct === '' || pct === '0') ? 'Désactiver' : 'Appliquer + Notifier'}
        </Button>
      </div>
      {expiresAt && (
        <p className="text-xs text-muted-foreground">
          La remise s'éteindra automatiquement le <strong>{new Date(expiresAt).toLocaleString('fr-FR')}</strong> sans intervention manuelle.
        </p>
      )}
      {currentPct > 0 && (
        <button
          type="button"
          className="text-sm text-muted-foreground hover:text-destructive underline underline-offset-2"
          disabled={setDiscount.isPending}
          onClick={() => { setPct(''); setExpiresAt(''); setDiscount.mutate({ data: { percent: 0 } } as any, {
            onSuccess: () => toast({ title: 'Remise désactivée' }),
            onError: () => toast({ title: 'Erreur', variant: 'destructive' }),
          }); }}
        >
          Retirer la remise maintenant
        </button>
      )}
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
// ── Verification review tab ───────────────────────────────────────────────────
function VerificationReviewPanel() {
  const { toast } = useToast();
  const [filterCg, setFilterCg] = useState(false);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['admin-pending-review', filterCg],
    queryFn: () => customFetch<{ items: any[] }>(
      `/api/admin/users/pending-review${filterCg ? '?reason=carte_grise_unreadable' : ''}`
    ),
  });
  const users: any[] = data?.items ?? [];

  const handleResubmit = async (userId: number) => {
    try {
      await customFetch(`/api/admin/users/${userId}/request-resubmit`, { method: 'POST' } as any);
      toast({ title: 'Demande envoyée au vendeur' });
    } catch {
      toast({ title: 'Erreur lors de l\'envoi', variant: 'destructive' });
    }
  };

  const handleClear = async (userId: number) => {
    try {
      await customFetch(`/api/admin/users/${userId}/clear-review`, { method: 'POST' } as any);
      toast({ title: 'Marqué comme résolu' });
      refetch();
    } catch {
      toast({ title: 'Erreur', variant: 'destructive' });
    }
  };

  return (
    <div className="space-y-5">
      {/* Filter bar */}
      <div className="flex gap-3 flex-wrap items-center">
        <p className="text-sm text-muted-foreground flex-1">
          {isLoading ? 'Chargement…' : `${users.length} vérification${users.length !== 1 ? 's' : ''} en attente de révision`}
        </p>
        <button
          onClick={() => setFilterCg(v => !v)}
          className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors flex items-center gap-1.5 ${
            filterCg ? 'bg-orange-100 text-orange-700' : 'bg-muted text-muted-foreground hover:bg-muted/80'
          }`}
        >
          <AlertTriangle className="w-3.5 h-3.5" />
          Carte grise illisible seulement
        </button>
      </div>

      {!isLoading && users.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          <ShieldAlert className="w-10 h-10 mx-auto mb-3 opacity-30" />
          <p>Aucune vérification en attente de révision.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {users.map((u: any) => {
            const isCg = (u.verificationReviewReason ?? '').includes('carte_grise_unreadable');
            const reasons = (u.verificationReviewReason ?? '').split('\n').filter(Boolean);
            return (
              <div key={u.id} className={`bg-card rounded-xl border p-4 flex flex-col sm:flex-row sm:items-start gap-4 ${isCg ? 'border-orange-200 bg-orange-50/30' : ''}`}>
                <div className="flex-1 min-w-0 space-y-1">
                  {/* ID document images from object storage */}
                  {(u.verifiedSelfieKey || u.verifiedIdKey) && (
                    <div className="flex gap-2 flex-wrap mb-2">
                      {u.verifiedSelfieKey && (
                        <div className="space-y-0.5">
                          <p className="text-[10px] text-muted-foreground">Selfie</p>
                          <a href={`/api/storage/objects/${u.verifiedSelfieKey}`} target="_blank" rel="noreferrer">
                            <img src={`/api/storage/objects/${u.verifiedSelfieKey}`} alt="Selfie" className="h-20 w-20 object-cover rounded-lg border border-border" />
                          </a>
                        </div>
                      )}
                      {u.verifiedIdKey && (
                        <div className="space-y-0.5">
                          <p className="text-[10px] text-muted-foreground">Pièce d'identité</p>
                          <a href={`/api/storage/objects/${u.verifiedIdKey}`} target="_blank" rel="noreferrer">
                            <img src={`/api/storage/objects/${u.verifiedIdKey}`} alt="ID" className="h-20 w-28 object-cover rounded-lg border border-border" />
                          </a>
                        </div>
                      )}
                    </div>
                  )}
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-sm">{u.name ?? <span className="text-muted-foreground italic">Sans nom</span>}</span>
                    {isCg && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-orange-100 text-orange-700 flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3" />Carte grise illisible
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground font-mono">{u.phone}</p>
                  {(u as any).verifiedName && (
                    <p className="text-xs text-emerald-700 font-medium flex items-center gap-1">
                      <ShieldCheck className="w-3 h-3" />Nom OCR : {(u as any).verifiedName}
                    </p>
                  )}
                  <p className="text-xs text-muted-foreground">
                    Inscrit le {new Date(u.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}
                  </p>
                  {reasons.length > 0 && (
                    <div className="space-y-0.5 mt-1">
                      {reasons.map((r: string, i: number) => (
                        <p key={i} className="text-xs text-amber-700 bg-amber-50 rounded px-2 py-0.5 font-mono break-all">{r}</p>
                      ))}
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-2 flex-shrink-0 flex-wrap">
                  {isCg && (
                    <Button size="sm" variant="outline" className="gap-1.5 text-blue-600 border-blue-200 hover:bg-blue-50" onClick={() => handleResubmit(u.id)}>
                      <Send className="w-3.5 h-3.5" />Demander resoumission
                    </Button>
                  )}
                  <Button size="sm" variant="outline" className="gap-1.5 text-green-600 border-green-200 hover:bg-green-50" onClick={() => handleClear(u.id)}>
                    <CheckCircle className="w-3.5 h-3.5" />Résolu
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ── Users tab ─────────────────────────────────────────────────────────────────
// ── Pro access grant/revoke control (Task: split private portal from pro space) ──
function ProAccessControl({ user, onDone }: { user: any; onDone: () => void }) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'create' | 'attach'>('create');
  const [dealerName, setDealerName] = useState('');
  const [dealerId, setDealerId] = useState('');
  const [role, setRole] = useState<'seller' | 'manager'>('seller');
  const { data: dealersData } = useAdminGetDealers({ status: 'approved', page: 1, limit: 100 } as any, { query: { enabled: open && mode === 'attach' } } as any);
  const grant = useAdminGrantProAccess();
  const revoke = useAdminRevokeProAccess();
  const pro = (user as any).proAccess as { dealerId: number; dealerName: string; role: string } | null;

  if (pro) {
    return (
      <Button size="sm" variant="outline" className="gap-1.5 text-orange-600 border-orange-200 hover:bg-orange-50"
        disabled={revoke.isPending}
        onClick={() => {
          if (!window.confirm(`Révoquer l'accès professionnel de ${user.name ?? user.phone} (${pro.dealerName}) ?`)) return;
          revoke.mutate({ userId: user.id }, {
            onSuccess: () => { toast({ title: 'Accès pro révoqué' }); onDone(); },
            onError: (e: any) => toast({ title: 'Impossible de révoquer', description: e?.message ?? String(e), variant: 'destructive' }),
          });
        }}>
        <Building2 className="w-3.5 h-3.5" /> Révoquer l'accès pro
      </Button>
    );
  }

  return (
    <>
      <Button size="sm" variant="outline" className="gap-1.5 text-emerald-600 border-emerald-200 hover:bg-emerald-50" onClick={() => setOpen(true)}>
        <Building2 className="w-3.5 h-3.5" /> Accorder l'accès pro
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Accès professionnel — {user.name ?? user.phone}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="flex gap-2">
              <button onClick={() => setMode('create')} className={`flex-1 px-3 py-2 rounded-lg text-sm font-medium border ${mode === 'create' ? 'bg-primary text-primary-foreground border-primary' : 'border-border text-muted-foreground'}`}>Créer une concession</button>
              <button onClick={() => setMode('attach')} className={`flex-1 px-3 py-2 rounded-lg text-sm font-medium border ${mode === 'attach' ? 'bg-primary text-primary-foreground border-primary' : 'border-border text-muted-foreground'}`}>Rattacher à une existante</button>
            </div>
            {mode === 'create' ? (
              <div>
                <label className="text-xs font-medium text-muted-foreground">Nom de la concession</label>
                <input value={dealerName} onChange={e => setDealerName(e.target.value)} placeholder="Ex. Auto Prestige Abidjan"
                  className="mt-1 w-full h-9 px-3 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30" />
              </div>
            ) : (
              <>
                <div>
                  <label className="text-xs font-medium text-muted-foreground">Concession</label>
                  <select value={dealerId} onChange={e => setDealerId(e.target.value)}
                    className="mt-1 w-full h-9 px-2 rounded-lg border border-border bg-background text-sm">
                    <option value="">Choisir une concession…</option>
                    {(((dealersData as any)?.items ?? []) as any[]).map((d: any) => (
                      <option key={d.id} value={d.id}>{d.name}{d.city ? ` — ${d.city}` : ''}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-foreground">Rôle</label>
                  <select value={role} onChange={e => setRole(e.target.value as any)}
                    className="mt-1 w-full h-9 px-2 rounded-lg border border-border bg-background text-sm">
                    <option value="seller">Vendeur</option>
                    <option value="manager">Manager</option>
                  </select>
                </div>
              </>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Annuler</Button>
            <Button
              disabled={grant.isPending || (mode === 'create' ? !dealerName.trim() : !dealerId)}
              onClick={() => grant.mutate(
                { userId: user.id, data: mode === 'create' ? { mode: 'create', dealerName: dealerName.trim() } : { mode: 'attach', dealerId: Number(dealerId), role } },
                {
                  onSuccess: () => { toast({ title: 'Accès pro accordé ✓' }); setOpen(false); setDealerName(''); setDealerId(''); onDone(); },
                  onError: (e: any) => toast({ title: 'Erreur', description: e?.message ?? String(e), variant: 'destructive' }),
                },
              )}>
              {grant.isPending ? 'En cours…' : 'Accorder'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function UsersPanel() {
  const { toast } = useToast();
  const [search, setSearch] = useState('');
  const [filterMismatch, setFilterMismatch] = useState(false);
  const [filterVerified, setFilterVerified] = useState(false);
  const [filterBanned, setFilterBanned] = useState(false);
  const { data, refetch } = useAdminGetUsers({ search: search || undefined, limit: 50, ...(filterVerified ? { verified: true } : {}), ...(filterBanned ? { banned: true } : {}) } as any);
  const updateUser = useAdminUpdateUser();

  const users: any[] = (data as any)?.items ?? [];

  const filtered = filterMismatch ? users.filter((u: any) => u.phoneNameMatched === false) : users;


  const handleBan = (userId: number, isBanned: boolean) => {
    updateUser.mutate({ userId, data: { isBanned } }, {
      onSuccess: () => {
        toast({ title: isBanned ? 'Compte suspendu' : 'Suspension levée' });
        refetch();
      },
    });
  };

  return (
    <div className="space-y-5">
      {/* Filters */}
      <div className="flex gap-3 flex-wrap items-center">
        <input
          type="text"
          placeholder="Rechercher par nom ou numéro…"
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="flex-1 min-w-[200px] h-9 px-3 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
        />
        <button
          onClick={() => setFilterMismatch(v => !v)}
          className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors flex items-center gap-1.5 ${
            filterMismatch ? 'bg-red-100 text-red-700' : 'bg-muted text-muted-foreground hover:bg-muted/80'
          }`}
        >
          <AlertTriangle className="w-3.5 h-3.5" />
          Nom non vérifié
        </button>
        <button
          onClick={() => setFilterVerified(v => !v)}
          className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors flex items-center gap-1.5 ${
            filterVerified ? 'bg-green-100 text-green-700' : 'bg-muted text-muted-foreground hover:bg-muted/80'
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          Vérifiés seulement
        </button>
        <button
          onClick={() => setFilterBanned(v => !v)}
          className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors flex items-center gap-1.5 ${
            filterBanned ? 'bg-orange-100 text-orange-700' : 'bg-muted text-muted-foreground hover:bg-muted/80'
          }`}
        >
          <Ban className="w-3.5 h-3.5" />
          Suspendus seulement
        </button>
      </div>

      {filtered.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          <User className="w-10 h-10 mx-auto mb-3 opacity-30" />
          <p>Aucun utilisateur trouvé.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((u: any) => {
            const mismatch = u.phoneNameMatched === false;
            return (
              <div key={u.id} className={`bg-card rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center gap-4 ${mismatch ? 'border-red-200 bg-red-50/30' : ''}`}>
                <div className="flex-1 min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-sm">{u.name ?? <span className="text-muted-foreground italic">Sans nom</span>}</span>
                    {u.role === 'admin' && <Badge className="text-[10px] bg-purple-100 text-purple-700 border-purple-200">Admin</Badge>}
                    {u.isBanned && <Badge variant="destructive" className="text-[10px]">Suspendu</Badge>}
                    {u.identityVerifiedAt
                      ? <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-green-100 text-green-700 flex items-center gap-1"><CheckCircle className="w-3 h-3" />Identité vérifiée</span>
                      : <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700">Non vérifié</span>
                    }
                    {mismatch && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-red-100 text-red-700 flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3" />Nom non vérifié
                      </span>
                    )}
                    {/* Seller tier badge */}
                    {(u as any).sellerTier === 'pro' && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 border border-amber-200">Pro</span>
                    )}
                    {(u as any).sellerTier === 'basic' && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 border border-blue-200">Basic</span>
                    )}
                    {(u as any).proAccess && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 border border-emerald-200 flex items-center gap-1">
                        <Building2 className="w-3 h-3" />{(u as any).proAccess.dealerName}{(u as any).proAccess.role === 'owner' ? ' · Propriétaire' : (u as any).proAccess.role === 'manager' ? ' · Manager' : ' · Vendeur'}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground font-mono">{u.phone}</p>
                  {mismatch && u.phoneRegisteredName && (
                    <p className="text-xs text-red-600">
                      Nom dans le registre : <span className="font-medium">«&nbsp;{u.phoneRegisteredName}&nbsp;»</span>
                    </p>
                  )}
                  <div className="flex items-center gap-3 flex-wrap">
                    <p className="text-xs text-muted-foreground">
                      Inscrit le {new Date(u.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}
                    </p>
                    {(u as any).listingCount > 0 && (
                      <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-100">
                        {(u as any).listingCount} annonce{(u as any).listingCount !== 1 ? 's' : ''}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {/* Tier selector */}
                  <select
                    value={(u as any).sellerTier ?? 'free'}
                    className="text-xs border border-border rounded-md px-2 py-1 bg-background"
                    onChange={e => updateUser.mutate(
                      { userId: u.id, data: { sellerTier: e.target.value } as any },
                      { onSuccess: () => { toast({ title: `Plan mis à jour : ${e.target.value}` }); refetch(); } },
                    )}
                  >
                    <option value="free">Gratuit</option>
                    <option value="basic">Basic</option>
                    <option value="pro">Pro</option>
                  </select>
                  {!u.identityVerifiedAt && (
                    <Button size="sm" variant="outline" className="gap-1.5 text-blue-600 border-blue-200 hover:bg-blue-50"
                      onClick={() => updateUser.mutate({ userId: u.id, data: { forceVerify: true } as any }, {
                        onSuccess: () => { toast({ title: '✅ Identité vérifiée manuellement' }); refetch(); },
                      })}>
                      <ShieldCheck className="w-3.5 h-3.5" /> Vérifier
                    </Button>
                  )}
                  {u.role !== 'admin' ? (
                    <Button size="sm" variant="outline" className="gap-1.5 text-purple-600 border-purple-200 hover:bg-purple-50"
                      onClick={() => updateUser.mutate({ userId: u.id, data: { role: 'admin' } }, {
                        onSuccess: () => { toast({ title: '⭐ Utilisateur promu admin' }); refetch(); },
                      })}>
                      Promouvoir admin
                    </Button>
                  ) : (
                    <Button size="sm" variant="outline" className="gap-1.5 text-muted-foreground"
                      onClick={() => updateUser.mutate({ userId: u.id, data: { role: 'user' } }, {
                        onSuccess: () => { toast({ title: 'Rôle réinitialisé à utilisateur' }); refetch(); },
                      })}>
                      Rétrograder
                    </Button>
                  )}
                  {(u as any).listingCount > 0 && (
                    <Button size="sm" variant="outline" className="gap-1.5 text-blue-600 border-blue-200 hover:bg-blue-50"
                      onClick={() => window.open(`/listings?sellerId=${u.id}`, '_blank')}>
                      <ExternalLink className="w-3.5 h-3.5" /> Voir ses annonces
                    </Button>
                  )}
                  {u.role !== 'admin' && <ProAccessControl user={u} onDone={() => refetch()} />}
                  {!u.isBanned ? (
                    <Button size="sm" variant="destructive" className="gap-1.5" onClick={() => handleBan(u.id, true)}>
                      <Ban className="w-3.5 h-3.5" /> Suspendre
                    </Button>
                  ) : (
                    <Button size="sm" variant="outline" className="gap-1.5 text-green-600 border-green-200 hover:bg-green-50" onClick={() => handleBan(u.id, false)}>
                      <CheckCircle className="w-3.5 h-3.5" /> Lever la suspension
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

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

  const handleBan = (userId: number, isBanned: boolean, reportId?: number) => {
    updateUser.mutate({ userId, data: { isBanned } }, {
      onSuccess: () => {
        toast({ title: isBanned ? 'Utilisateur banni' : 'Bannissement levé' });
        // Auto-mark the report as reviewed when banning
        if (isBanned && reportId) {
          updateStatus.mutate({ id: reportId, data: { status: 'reviewed' } }, { onSuccess: () => refetch() });
        } else {
          refetch();
        }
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
                    onClick={() => handleBan(report.reportedId, true, report.id)}>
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

// ── Services tab ──────────────────────────────────────────────────────────────
function MechCardImageUpload() {
  const { toast } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = React.useState(false);
  const requestUrl  = useAdminRequestSettingUploadUrl();
  const saveSetting = useAdminSaveSetting();
  const { data, refetch } = useGetSiteSetting('mechanic_check_card_image', { query: { retry: false } as any });

  const imgUrl = (data as any)?.value
    ? `/api/storage/objects/${((data as any).value as string).replace(/^\/objects\//, '')}`
    : null;

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast({ title: 'Fichier invalide', description: 'Choisissez une image (JPG, PNG, WebP…)', variant: 'destructive' }); return;
    }
    setUploading(true);
    try {
      const { uploadURL, objectPath } = await new Promise<{ uploadURL: string; objectPath: string }>((res, rej) =>
        requestUrl.mutate({ data: { name: file.name, size: file.size, contentType: file.type } }, { onSuccess: res, onError: rej })
      );
      const put = await fetch(uploadURL, { method: 'PUT', headers: { 'Content-Type': file.type }, body: file });
      if (!put.ok) throw new Error('Upload failed');
      await new Promise<void>((res, rej) =>
        saveSetting.mutate({ params: { key: 'mechanic_check_card_image' }, data: { value: objectPath } } as any, { onSuccess: () => res(), onError: rej })
      );
      refetch();
      toast({ title: '✓ Image enregistrée', description: 'Elle apparaît maintenant sur la carte de contrôle mécanique.' });
    } catch {
      toast({ title: 'Erreur', description: "Impossible d'uploader l'image.", variant: 'destructive' });
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function removeImage() {
    await new Promise<void>((res, rej) =>
      saveSetting.mutate({ params: { key: 'mechanic_check_card_image' }, data: { value: '' } } as any, { onSuccess: () => res(), onError: rej })
    );
    refetch();
    toast({ title: 'Image supprimée' });
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-base font-semibold flex items-center gap-2">
          <ImagePlus className="w-4 h-4 text-blue-600" />
          Image de la carte contrôle mécanique
        </h2>
        <p className="text-sm text-muted-foreground mt-1">
          Apparaît à droite de la carte sur l'étape Services. Format recommandé&nbsp;: carré, min 200×200px.
        </p>
      </div>
      <div className="flex items-start gap-4">
        {imgUrl ? (
          <img src={imgUrl} alt="Aperçu" className="w-24 h-24 rounded-xl object-cover border border-gray-200 flex-shrink-0" />
        ) : (
          <div className="w-24 h-24 rounded-xl bg-gradient-to-br from-blue-600 to-blue-800 flex flex-col items-center justify-center gap-1 text-white flex-shrink-0">
            <Wrench className="w-7 h-7 opacity-90" />
            <span className="text-[9px] font-semibold opacity-75">18 points</span>
          </div>
        )}
        <div className="space-y-2">
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleFile} />
          <Button onClick={() => fileRef.current?.click()} disabled={uploading} variant="outline" className="gap-2">
            {uploading ? <><Loader2 className="w-4 h-4 animate-spin" />Upload…</> : <><ImagePlus className="w-4 h-4" />{imgUrl ? 'Changer l\'image' : 'Uploader une image'}</>}
          </Button>
          {imgUrl && (
            <button type="button" onClick={removeImage} className="block text-xs text-red-500 hover:text-red-700 transition-colors">
              Supprimer l'image
            </button>
          )}
          <p className="text-xs text-muted-foreground">JPG, PNG ou WebP · max 5 Mo</p>
        </div>
      </div>
    </div>
  );
}

function ManagedCardImageUpload() {
  const { toast } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = React.useState(false);
  const requestUrl  = useAdminRequestSettingUploadUrl();
  const saveSetting = useAdminSaveSetting();
  const { data, refetch } = useGetSiteSetting('managed_service_card_image', { query: { retry: false } as any });

  const imgUrl = (data as any)?.value
    ? `/api/storage/objects/${((data as any).value as string).replace(/^\/objects\//, '')}`
    : null;

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast({ title: 'Fichier invalide', description: 'Choisissez une image (JPG, PNG, WebP…)', variant: 'destructive' }); return;
    }
    setUploading(true);
    try {
      const { uploadURL, objectPath } = await new Promise<{ uploadURL: string; objectPath: string }>((res, rej) =>
        requestUrl.mutate({ data: { name: file.name, size: file.size, contentType: file.type } }, { onSuccess: res, onError: rej })
      );
      const put = await fetch(uploadURL, { method: 'PUT', headers: { 'Content-Type': file.type }, body: file });
      if (!put.ok) throw new Error('Upload failed');
      await new Promise<void>((res, rej) =>
        saveSetting.mutate({ params: { key: 'managed_service_card_image' }, data: { value: objectPath } } as any, { onSuccess: () => res(), onError: rej })
      );
      refetch();
      toast({ title: '✓ Image enregistrée', description: 'Elle apparaît maintenant sur la carte Service de gestion complète.' });
    } catch {
      toast({ title: 'Erreur', description: "Impossible d'uploader l'image.", variant: 'destructive' });
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function removeImage() {
    await new Promise<void>((res, rej) =>
      saveSetting.mutate({ params: { key: 'managed_service_card_image' }, data: { value: '' } } as any, { onSuccess: () => res(), onError: rej })
    );
    refetch();
    toast({ title: 'Image supprimée' });
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-base font-semibold flex items-center gap-2">
          <ImagePlus className="w-4 h-4 text-emerald-600" />
          Image de la carte Service de gestion complète
        </h2>
        <p className="text-sm text-muted-foreground mt-1">
          Apparaît à droite de la carte sur l'étape Services. Format recommandé&nbsp;: carré, min 200×200px.
        </p>
      </div>
      <div className="flex items-start gap-4">
        {imgUrl ? (
          <img src={imgUrl} alt="Aperçu" className="w-24 h-24 rounded-xl object-cover border border-gray-200 flex-shrink-0" />
        ) : (
          <div className="w-24 h-24 rounded-xl bg-gradient-to-br from-emerald-600 to-emerald-800 flex flex-col items-center justify-center gap-1 text-white flex-shrink-0">
            <Handshake className="w-7 h-7 opacity-90" />
            <span className="text-[9px] font-semibold opacity-75">Gestion</span>
          </div>
        )}
        <div className="space-y-2">
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleFile} />
          <Button onClick={() => fileRef.current?.click()} disabled={uploading} variant="outline" className="gap-2">
            {uploading ? <><Loader2 className="w-4 h-4 animate-spin" />Upload…</> : <><ImagePlus className="w-4 h-4" />{imgUrl ? "Changer l'image" : 'Uploader une image'}</>}
          </Button>
          {imgUrl && (
            <button type="button" onClick={removeImage} className="block text-xs text-red-500 hover:text-red-700 transition-colors">
              Supprimer l'image
            </button>
          )}
          <p className="text-xs text-muted-foreground">JPG, PNG ou WebP · max 5 Mo</p>
        </div>
      </div>
    </div>
  );
}

function BoostCardImageUpload() {
  const { toast } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = React.useState(false);
  const requestUrl  = useAdminRequestSettingUploadUrl();
  const saveSetting = useAdminSaveSetting();
  const { data, refetch } = useGetSiteSetting('boost_card_image', { query: { retry: false } as any });

  const imgUrl = (data as any)?.value
    ? `/api/storage/objects/${((data as any).value as string).replace(/^\/objects\//, '')}`
    : null;

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast({ title: 'Fichier invalide', description: 'Choisissez une image (JPG, PNG, WebP…)', variant: 'destructive' }); return;
    }
    setUploading(true);
    try {
      const { uploadURL, objectPath } = await new Promise<{ uploadURL: string; objectPath: string }>((res, rej) =>
        requestUrl.mutate({ data: { name: file.name, size: file.size, contentType: file.type } }, { onSuccess: res, onError: rej })
      );
      const put = await fetch(uploadURL, { method: 'PUT', headers: { 'Content-Type': file.type }, body: file });
      if (!put.ok) throw new Error('Upload failed');
      await new Promise<void>((res, rej) =>
        saveSetting.mutate({ params: { key: 'boost_card_image' }, data: { value: objectPath } } as any, { onSuccess: () => res(), onError: rej })
      );
      refetch();
      toast({ title: '✓ Image enregistrée', description: 'Elle apparaît maintenant à gauche de la carte Boost.' });
    } catch {
      toast({ title: 'Erreur', description: "Impossible d'uploader l'image.", variant: 'destructive' });
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function removeImage() {
    await new Promise<void>((res, rej) =>
      saveSetting.mutate({ params: { key: 'boost_card_image' }, data: { value: '' } } as any, { onSuccess: () => res(), onError: rej })
    );
    refetch();
    toast({ title: 'Image supprimée' });
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-base font-semibold flex items-center gap-2">
          <Zap className="w-4 h-4 text-amber-500" />
          Image de la carte Boost
        </h2>
        <p className="text-sm text-muted-foreground mt-1">
          Apparaît à gauche de la carte Boost sur l'étape Publication. Format recommandé : portrait, min 400×500px.
        </p>
      </div>
      <div className="flex items-start gap-4">
        {imgUrl ? (
          <img src={imgUrl} alt="Aperçu" className="w-24 h-24 rounded-xl object-cover border border-gray-200 flex-shrink-0" />
        ) : (
          <div className="w-24 h-24 rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 flex flex-col items-center justify-center gap-1 text-white flex-shrink-0">
            <Zap className="w-7 h-7 opacity-90" />
            <span className="text-[9px] font-semibold opacity-75">Boost</span>
          </div>
        )}
        <div className="space-y-2">
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleFile} />
          <Button onClick={() => fileRef.current?.click()} disabled={uploading} variant="outline" className="gap-2">
            {uploading ? <><Loader2 className="w-4 h-4 animate-spin" />Upload…</> : <><ImagePlus className="w-4 h-4" />{imgUrl ? "Changer l'image" : 'Uploader une image'}</>}
          </Button>
          {imgUrl && (
            <button type="button" onClick={removeImage} className="block text-xs text-red-500 hover:text-red-700 transition-colors">
              Supprimer l'image
            </button>
          )}
          <p className="text-xs text-muted-foreground">JPG, PNG ou WebP · max 5 Mo</p>
        </div>
      </div>
    </div>
  );
}

function ServicesPanel() {
  const { toast } = useToast();
  const saveSetting = useAdminSaveSetting();

  // ── Technician cities ────────────────────────────────────────────────────────
  const { data: citiesData, refetch: refetchCities } = useGetSiteSetting('mechanic_technician_cities', { query: { retry: false } as any });
  const [cities, setCities] = React.useState('');
  React.useEffect(() => {
    const val = (citiesData as any)?.value;
    if (val !== undefined && cities === '') setCities(val);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [(citiesData as any)?.value]);
  const cityList: string[] = (cities || 'Abidjan').split(',').map((c: string) => c.trim()).filter(Boolean);

  function saveCities() {
    const normalized = cityList.join(', ');
    saveSetting.mutate({ params: { key: 'mechanic_technician_cities' }, data: { value: normalized } } as any, {
      onSuccess: () => { refetchCities(); toast({ title: '✓ Villes enregistrées' }); },
      onError: () => toast({ title: 'Erreur', variant: 'destructive' }),
    });
  }
  function removeCity(city: string) { setCities(cityList.filter(c => c !== city).join(', ')); }
  function addCity(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter') return;
    const val = (e.target as HTMLInputElement).value.trim();
    if (!val || cityList.map(c => c.toLowerCase()).includes(val.toLowerCase())) return;
    setCities([...cityList, val].join(', '));
    (e.target as HTMLInputElement).value = '';
  }

  // ── Inspection fee ───────────────────────────────────────────────────────────
  const { data: feeData, refetch: refetchFee } = useGetSiteSetting('mechanic_inspection_fee', { query: { retry: false } as any });
  const [fee, setFee] = React.useState('');
  React.useEffect(() => {
    const val = (feeData as any)?.value;
    if (val !== undefined && fee === '') setFee(val);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [(feeData as any)?.value]);

  function saveFee() {
    const v = fee.replace(/\s/g, '');
    if (!v || isNaN(Number(v))) { toast({ title: 'Montant invalide', variant: 'destructive' }); return; }
    saveSetting.mutate({ params: { key: 'mechanic_inspection_fee' }, data: { value: v } } as any, {
      onSuccess: () => { refetchFee(); toast({ title: `✓ Tarif enregistré — ${new Intl.NumberFormat('fr-FR').format(Number(v))} FCFA` }); },
      onError: () => toast({ title: 'Erreur', variant: 'destructive' }),
    });
  }

  // ── Managed service fee ──────────────────────────────────────────────────────
  const { data: managedFeeData, refetch: refetchManagedFee } = useGetSiteSetting('managed_service_fee', { query: { retry: false } as any });
  const [managedFee, setManagedFee] = React.useState('');
  React.useEffect(() => {
    const val = (managedFeeData as any)?.value;
    if (val !== undefined && managedFee === '') setManagedFee(val);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [(managedFeeData as any)?.value]);

  function saveManagedFee() {
    const v = managedFee.replace(/\s/g, '');
    if (!v || isNaN(Number(v)) || Number(v) < 0 || Number(v) > 100) { toast({ title: 'Pourcentage invalide (0–100)', variant: 'destructive' }); return; }
    saveSetting.mutate({ params: { key: 'managed_service_fee' }, data: { value: v } } as any, {
      onSuccess: () => { refetchManagedFee(); toast({ title: `✓ Commission enregistrée — ${v} %` }); },
      onError: () => toast({ title: 'Erreur', variant: 'destructive' }),
    });
  }

  // ── Photo book templates toggle ───────────────────────────────────────────────
  const { data: photoBookData, refetch: refetchPhotoBook } = useGetSiteSetting('photo_book_enabled', { query: { retry: false } as any });
  const photoBookOn = (photoBookData as any)?.value !== 'false';
  function togglePhotoBook() {
    const next = !photoBookOn;
    saveSetting.mutate({ params: { key: 'photo_book_enabled' }, data: { value: String(next) } } as any, {
      onSuccess: () => { refetchPhotoBook(); toast({ title: next ? '✓ Templates de book activés' : '✓ Templates de book désactivés' }); },
      onError: () => toast({ title: 'Erreur', variant: 'destructive' }),
    });
  }

  // ── VIN lookup enabled toggle ─────────────────────────────────────────────────
  const { data: vinLookupData, refetch: refetchVinLookup } = useGetSiteSetting('vin_lookup_enabled', { query: { retry: false } as any });
  const vinLookupOn = (vinLookupData as any)?.value !== 'false';
  function toggleVinLookup() {
    const next = !vinLookupOn;
    saveSetting.mutate({ params: { key: 'vin_lookup_enabled' }, data: { value: String(next) } } as any, {
      onSuccess: () => { refetchVinLookup(); toast({ title: next ? '✓ Décodage VIN activé' : '✓ Décodage VIN désactivé' }); },
      onError: () => toast({ title: 'Erreur', variant: 'destructive' }),
    });
  }

  // ── Concierge enabled toggle ─────────────────────────────────────────────────
  const { data: conciergeEnabledData, refetch: refetchConciergeEnabled } = useGetSiteSetting('concierge_enabled', { query: { retry: false } as any });
  const conciergeOn = (conciergeEnabledData as any)?.value !== 'false';
  function toggleConcierge() {
    const next = !conciergeOn;
    saveSetting.mutate({ params: { key: 'concierge_enabled' }, data: { value: String(next) } } as any, {
      onSuccess: () => { refetchConciergeEnabled(); toast({ title: next ? '✓ Conciergerie activée' : '✓ Conciergerie désactivée' }); },
      onError: () => toast({ title: 'Erreur', variant: 'destructive' }),
    });
  }

  // ── Concierge min price ───────────────────────────────────────────────────────
  const { data: conciergeMinData, refetch: refetchConciergeMin } = useGetSiteSetting('concierge_min_price', { query: { retry: false } as any });
  const [conciergeMin, setConciergeMin] = React.useState('');
  React.useEffect(() => {
    const val = (conciergeMinData as any)?.value;
    if (val !== undefined && conciergeMin === '') setConciergeMin(val);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [(conciergeMinData as any)?.value]);
  function saveConciergeMin() {
    const v = conciergeMin.replace(/\s/g, '');
    if (v !== '' && isNaN(Number(v))) { toast({ title: 'Montant invalide', variant: 'destructive' }); return; }
    saveSetting.mutate({ params: { key: 'concierge_min_price' }, data: { value: v || '0' } } as any, {
      onSuccess: () => { refetchConciergeMin(); toast({ title: v && Number(v) > 0 ? `✓ Seuil enregistré — ${new Intl.NumberFormat('fr-FR').format(Number(v))} FCFA` : '✓ Aucun seuil (affiché pour tous)' }); },
      onError: () => toast({ title: 'Erreur', variant: 'destructive' }),
    });
  }

  // ── Blocked slots ────────────────────────────────────────────────────────────
  const { data: blockedData, refetch: refetchBlocked } = useGetSiteSetting('inspection_blocked_slots', { query: { retry: false } as any });
  const [blockDate, setBlockDate] = React.useState('');
  const [blockTime, setBlockTime] = React.useState('');
  const ALL_SLOTS = ['08:00', '10:00', '12:00', '14:00', '16:00'];

  const blockedSlots: { date: string; time: string }[] = React.useMemo(() => {
    try { return JSON.parse((blockedData as any)?.value ?? '[]'); } catch { return []; }
  }, [(blockedData as any)?.value]);

  function addBlock() {
    if (!blockDate || !blockTime) { toast({ title: 'Sélectionnez une date et un créneau', variant: 'destructive' }); return; }
    const exists = blockedSlots.some(s => s.date === blockDate && s.time === blockTime);
    if (exists) { toast({ title: 'Créneau déjà bloqué' }); return; }
    const updated = [...blockedSlots, { date: blockDate, time: blockTime }];
    saveSetting.mutate({ params: { key: 'inspection_blocked_slots' }, data: { value: JSON.stringify(updated) } } as any, {
      onSuccess: () => { refetchBlocked(); toast({ title: `✓ Créneau bloqué — ${blockDate} à ${blockTime}` }); setBlockDate(''); setBlockTime(''); },
      onError: () => toast({ title: 'Erreur', variant: 'destructive' }),
    });
  }

  function removeBlock(date: string, time: string) {
    const updated = blockedSlots.filter(s => !(s.date === date && s.time === time));
    saveSetting.mutate({ params: { key: 'inspection_blocked_slots' }, data: { value: JSON.stringify(updated) } } as any, {
      onSuccess: () => { refetchBlocked(); toast({ title: '✓ Créneau débloqué' }); },
      onError: () => toast({ title: 'Erreur', variant: 'destructive' }),
    });
  }

  // ── Publication fees ─────────────────────────────────────────────────────────
  const { data: listingFees = [], refetch: refetchListingFees } = useGetListingFees();
  const updateListingFees = useAdminUpdateListingFees();
  const [feeEdits, setFeeEdits] = React.useState<Record<number, string>>({});
  React.useEffect(() => {
    if (listingFees.length && !Object.keys(feeEdits).length) {
      const init: Record<number, string> = {};
      listingFees.forEach((f: any) => { init[f.durationDays] = String(f.priceXof); });
      setFeeEdits(init);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listingFees]);

  function saveListingFees() {
    const fees = Object.entries(feeEdits).map(([d, p]) => ({
      durationDays: Number(d),
      priceXof: Number(String(p).replace(/\s/g, '')),
    }));
    updateListingFees.mutate({ data: { fees } } as any, {
      onSuccess: () => { refetchListingFees(); toast({ title: '✓ Tarifs de publication enregistrés' }); },
      onError: () => toast({ title: 'Erreur', variant: 'destructive' }),
    });
  }

  return (
    <div className="space-y-10">

      {/* Publication fees */}
      <div className="space-y-4">
        <div>
          <h2 className="text-base font-semibold flex items-center gap-2">
            <FileText className="w-4 h-4 text-primary" />
            Tarifs de publication par durée
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            Prix facturé au vendeur selon la durée choisie. Modifiez et enregistrez.
          </p>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-w-lg">
          {listingFees.map((f: any) => (
            <div key={f.durationDays} className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">{f.durationDays} jours</label>
              <div className="relative">
                <input
                  type="number"
                  min="0"
                  value={feeEdits[f.durationDays] ?? ''}
                  onChange={e => setFeeEdits(prev => ({ ...prev, [f.durationDays]: e.target.value }))}
                  className="w-full h-10 rounded-lg border border-gray-200 px-3 pr-14 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">FCFA</span>
              </div>
            </div>
          ))}
        </div>
        <Button onClick={saveListingFees} disabled={updateListingFees.isPending} className="gap-2">
          {updateListingFees.isPending ? <><Loader2 className="w-4 h-4 animate-spin" />…</> : 'Enregistrer les tarifs'}
        </Button>
      </div>

      {/* Inspection fee */}
      <div className="space-y-4 pt-6 border-t">
        <div>
          <h2 className="text-base font-semibold flex items-center gap-2">
            <Wrench className="w-4 h-4 text-blue-600" />
            Tarif du contrôle mécanique
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            Montant affiché au vendeur sur l'étape Services. Ajouté au total lors du paiement.
            {feeData && <span className="ml-1.5 font-medium text-accent">Actuel : {new Intl.NumberFormat('fr-FR').format(Number((feeData as any).value ?? 0))} FCFA</span>}
          </p>
        </div>
        <div className="flex items-center gap-3 max-w-xs">
          <div className="relative flex-1">
            <input
              type="number"
              min="0"
              value={fee}
              onChange={e => setFee(e.target.value)}
              placeholder="25000"
              className="w-full h-10 rounded-lg border border-gray-200 px-3 pr-14 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">FCFA</span>
          </div>
          <Button onClick={saveFee} disabled={saveSetting.isPending} className="gap-2 shrink-0">
            {saveSetting.isPending ? <><Loader2 className="w-4 h-4 animate-spin" />…</> : 'Enregistrer'}
          </Button>
        </div>
      </div>

      {/* Managed service fee */}
      <div className="space-y-4 pt-6 border-t">
        <div>
          <h2 className="text-base font-semibold flex items-center gap-2">
            <Handshake className="w-4 h-4 text-emerald-600" />
            Commission du service conciergerie
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            Pourcentage affiché au vendeur sur l'étape Services.
            {managedFeeData && <span className="ml-1.5 font-medium text-accent">Actuel : {(managedFeeData as any).value ?? 5} %</span>}
          </p>
        </div>
        <div className="flex items-center gap-3 max-w-xs">
          <div className="relative flex-1">
            <input
              type="number"
              min="0"
              max="100"
              value={managedFee}
              onChange={e => setManagedFee(e.target.value)}
              placeholder="5"
              className="w-full h-10 rounded-lg border border-gray-200 px-3 pr-8 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">%</span>
          </div>
          <Button onClick={saveManagedFee} disabled={saveSetting.isPending} className="gap-2 shrink-0">
            {saveSetting.isPending ? <><Loader2 className="w-4 h-4 animate-spin" />…</> : 'Enregistrer'}
          </Button>
        </div>
      </div>

      {/* Concierge on/off */}
      <div className="space-y-4 pt-6 border-t">
        <div>
          <h2 className="text-base font-semibold flex items-center gap-2">
            <Power className="w-4 h-4 text-emerald-600" />
            Activer / désactiver le service conciergerie
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            Quand désactivé, la carte conciergerie n'apparaît plus dans le formulaire de vente.
          </p>
        </div>
        <button
          type="button"
          onClick={toggleConcierge}
          disabled={saveSetting.isPending}
          className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-primary/30 ${conciergeOn ? 'bg-emerald-500' : 'bg-gray-300'}`}
        >
          <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${conciergeOn ? 'translate-x-6' : 'translate-x-1'}`} />
        </button>
        <p className="text-sm font-medium">{conciergeOn ? <span className="text-emerald-600">Activé</span> : <span className="text-gray-400">Désactivé</span>}</p>
      </div>

      {/* VIN lookup toggle */}
      <div className="flex items-center gap-4 pt-6 border-t">
        <div className="flex-1">
          <h2 className="text-base font-semibold flex items-center gap-2">
            Décodage VIN automatique
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            Quand activé, saisir un VIN dans le formulaire Stock pré-remplit automatiquement la marque, le modèle et l'année via GlobalVIN / NHTSA. Désactivez si vous n'avez pas souscrit à un fournisseur VIN.
          </p>
        </div>
        <button type="button" onClick={toggleVinLookup} disabled={saveSetting.isPending}
          className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-primary/30 ${vinLookupOn ? 'bg-emerald-500' : 'bg-gray-300'}`}>
          <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${vinLookupOn ? 'translate-x-6' : 'translate-x-1'}`} />
        </button>
        <p className="text-sm font-medium">{vinLookupOn ? <span className="text-emerald-600">Activé</span> : <span className="text-gray-400">Désactivé</span>}</p>
      </div>

      {/* Photo book templates toggle */}
      <div className="flex items-center gap-4 pt-6 border-t">
        <div className="flex-1">
          <h2 className="text-base font-semibold flex items-center gap-2">
            📚 Templates de book de publication
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            Quand activé, les vendeurs choisissent un template (Libre, Essentiel, Standard, Premium 360°) avant de photographier leur véhicule. Chaque template guide les clichés à prendre.
          </p>
        </div>
        <button type="button" onClick={togglePhotoBook} disabled={saveSetting.isPending}
          className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-primary/30 ${photoBookOn ? 'bg-emerald-500' : 'bg-gray-300'}`}>
          <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${photoBookOn ? 'translate-x-6' : 'translate-x-1'}`} />
        </button>
        <p className="text-sm font-medium">{photoBookOn ? <span className="text-emerald-600">Activé</span> : <span className="text-gray-400">Désactivé</span>}</p>
      </div>

      {/* Concierge min price */}
      <div className="space-y-4 pt-6 border-t">
        <div>
          <h2 className="text-base font-semibold flex items-center gap-2">
            <DollarSign className="w-4 h-4 text-emerald-600" />
            Prix minimum pour afficher la conciergerie
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            La carte conciergerie n'apparaît que si le prix du véhicule est supérieur ou égal à ce montant. Mettre 0 pour toujours afficher.
            {conciergeMinData && Number((conciergeMinData as any)?.value) > 0 && (
              <span className="ml-1.5 font-medium text-accent">Actuel : {new Intl.NumberFormat('fr-FR').format(Number((conciergeMinData as any).value))} FCFA</span>
            )}
          </p>
        </div>
        <div className="flex items-center gap-3 max-w-xs">
          <div className="relative flex-1">
            <input
              type="number"
              min="0"
              value={conciergeMin}
              onChange={e => setConciergeMin(e.target.value)}
              placeholder="0"
              className="w-full h-10 rounded-lg border border-gray-200 px-3 pr-14 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">FCFA</span>
          </div>
          <Button onClick={saveConciergeMin} disabled={saveSetting.isPending} className="gap-2 shrink-0">
            {saveSetting.isPending ? <><Loader2 className="w-4 h-4 animate-spin" />…</> : 'Enregistrer'}
          </Button>
        </div>
      </div>

      {/* Technician cities */}
      <div className="space-y-4 pt-6 border-t">
        <div>
          <h2 className="text-base font-semibold flex items-center gap-2">
            <MapPin className="w-4 h-4 text-blue-600" />
            Villes avec techniciens dédiés
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            Dans ces villes le vendeur est informé qu'un technicien se déplace chez lui. Ailleurs, il est orienté vers un centre agréé.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {cityList.map(city => (
            <span key={city} className="flex items-center gap-1.5 text-sm bg-blue-50 text-blue-700 border border-blue-200 rounded-full px-3 py-1 font-medium">
              {city}
              <button type="button" onClick={() => removeCity(city)} className="hover:text-red-600 transition-colors">×</button>
            </span>
          ))}
        </div>
        <div className="flex gap-3 max-w-sm">
          <input type="text" placeholder="Ajouter une ville (Entrée)" onKeyDown={addCity}
            className="flex-1 h-10 rounded-lg border border-gray-200 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30" />
          <Button onClick={saveCities} disabled={saveSetting.isPending} className="gap-2 shrink-0">
            {saveSetting.isPending ? <><Loader2 className="w-4 h-4 animate-spin" />…</> : 'Enregistrer'}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Appuyez sur <kbd className="px-1 py-0.5 rounded bg-gray-100 border text-xs">Entrée</kbd> pour ajouter, × pour retirer, puis Enregistrer.
        </p>
      </div>

      {/* Mechanic badge */}
      <div className="pt-6 border-t">
        <MechanicBadgeImageUpload />
      </div>

      {/* Concierge badge */}
      <div className="pt-6 border-t">
        <ConciergeBadgeImageUpload />
      </div>

      {/* Mechanic card image */}
      <div className="pt-6 border-t">
        <MechCardImageUpload />
      </div>

      {/* Managed card image */}
      <div className="pt-6 border-t">
        <ManagedCardImageUpload />
      </div>

      {/* Blocked slots */}
      <div className="space-y-4 pt-6 border-t">
        <div>
          <h2 className="text-base font-semibold flex items-center gap-2">
            <Clock className="w-4 h-4 text-orange-500" />
            Créneaux bloqués
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            Bloquez des créneaux spécifiques (jours fériés, indisponibilités). Ils n'apparaîtront pas dans le calendrier des vendeurs.
          </p>
        </div>
        <div className="flex flex-wrap gap-3 items-end">
          <div>
            <label className="block text-xs text-muted-foreground mb-1">Date</label>
            <input type="date" value={blockDate} onChange={e => setBlockDate(e.target.value)}
              className="h-10 rounded-lg border border-gray-200 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30" />
          </div>
          <div>
            <label className="block text-xs text-muted-foreground mb-1">Créneau</label>
            <select value={blockTime} onChange={e => setBlockTime(e.target.value)}
              className="h-10 rounded-lg border border-gray-200 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 bg-white">
              <option value="">-- heure --</option>
              {ALL_SLOTS.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          <Button onClick={addBlock} disabled={saveSetting.isPending} variant="outline" className="gap-2 h-10">
            {saveSetting.isPending ? <><Loader2 className="w-4 h-4 animate-spin" />…</> : 'Bloquer ce créneau'}
          </Button>
        </div>
        {blockedSlots.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {[...blockedSlots].sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time)).map(s => (
              <span key={`${s.date}-${s.time}`} className="flex items-center gap-1.5 text-sm bg-orange-50 text-orange-700 border border-orange-200 rounded-full px-3 py-1 font-medium">
                {new Date(s.date + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} — {s.time}
                <button type="button" onClick={() => removeBlock(s.date, s.time)} className="hover:text-red-600 transition-colors">×</button>
              </span>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground italic">Aucun créneau bloqué.</p>
        )}
      </div>

    </div>
  );
}

function MechanicBadgeImageUpload() {
  const { toast } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = React.useState(false);
  const requestUrl  = useAdminRequestSettingUploadUrl();
  const saveSetting = useAdminSaveSetting();
  const { data, refetch } = useGetSiteSetting('mechanic_badge_image', { query: { retry: false } as any });

  const imgUrl = (data as any)?.value
    ? `/api/storage/objects/${((data as any).value as string).replace(/^\/objects\//, '')}`
    : null;

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast({ title: 'Fichier invalide', description: 'Choisissez une image (JPG, PNG, WebP…)', variant: 'destructive' }); return;
    }
    setUploading(true);
    try {
      const { uploadURL, objectPath } = await new Promise<{ uploadURL: string; objectPath: string }>((res, rej) =>
        requestUrl.mutate({ data: { name: file.name, size: file.size, contentType: file.type } }, { onSuccess: res, onError: rej })
      );
      const put = await fetch(uploadURL, { method: 'PUT', headers: { 'Content-Type': file.type }, body: file });
      if (!put.ok) throw new Error('Upload failed');
      await new Promise<void>((res, rej) =>
        saveSetting.mutate({ params: { key: 'mechanic_badge_image' }, data: { value: objectPath } } as any, { onSuccess: () => res(), onError: rej })
      );
      refetch();
      toast({ title: '✓ Badge enregistré', description: 'Il apparaît maintenant sur la carte de contrôle mécanique.' });
    } catch {
      toast({ title: 'Erreur', description: "Impossible d'uploader l'image.", variant: 'destructive' });
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function removeImage() {
    await new Promise<void>((res, rej) =>
      saveSetting.mutate({ params: { key: 'mechanic_badge_image' }, data: { value: '' } } as any, { onSuccess: () => res(), onError: rej })
    );
    refetch();
    toast({ title: 'Badge supprimé' });
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-base font-semibold flex items-center gap-2">
          <ImagePlus className="w-4 h-4 text-blue-600" />
          Badge de la carte contrôle mécanique
        </h2>
        <p className="text-sm text-muted-foreground mt-1">
          Icône affichée à côté du titre sur la carte. Format recommandé&nbsp;: carré, min 96×96px, fond transparent.
        </p>
      </div>
      <div className="flex items-start gap-4">
        {imgUrl ? (
          <img src={imgUrl} alt="Aperçu" className="w-16 h-16 rounded-xl object-contain border border-gray-200 bg-gray-50 flex-shrink-0" />
        ) : (
          <div className="w-16 h-16 rounded-xl bg-gradient-to-br from-blue-600 to-blue-800 flex items-center justify-center flex-shrink-0">
            <Wrench className="w-7 h-7 text-white opacity-90" />
          </div>
        )}
        <div className="space-y-2">
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleFile} />
          <Button onClick={() => fileRef.current?.click()} disabled={uploading} variant="outline" className="gap-2">
            {uploading ? <><Loader2 className="w-4 h-4 animate-spin" />Upload…</> : <><ImagePlus className="w-4 h-4" />{imgUrl ? 'Changer le badge' : 'Uploader un badge'}</>}
          </Button>
          {imgUrl && (
            <button type="button" onClick={removeImage} className="block text-xs text-red-500 hover:text-red-700 transition-colors">
              Supprimer le badge
            </button>
          )}
          <p className="text-xs text-muted-foreground">JPG, PNG ou WebP · max 5 Mo</p>
        </div>
      </div>
    </div>
  );
}

function ConciergeBadgeImageUpload() {
  const { toast } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = React.useState(false);
  const requestUrl  = useAdminRequestSettingUploadUrl();
  const saveSetting = useAdminSaveSetting();
  const { data, refetch } = useGetSiteSetting('concierge_badge_image', { query: { retry: false } as any });

  const imgUrl = (data as any)?.value
    ? `/api/storage/objects/${((data as any).value as string).replace(/^\/objects\//, '')}`
    : null;

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast({ title: 'Fichier invalide', description: 'Choisissez une image (JPG, PNG, WebP…)', variant: 'destructive' }); return;
    }
    setUploading(true);
    try {
      const { uploadURL, objectPath } = await new Promise<{ uploadURL: string; objectPath: string }>((res, rej) =>
        requestUrl.mutate({ data: { name: file.name, size: file.size, contentType: file.type } }, { onSuccess: res, onError: rej })
      );
      const put = await fetch(uploadURL, { method: 'PUT', headers: { 'Content-Type': file.type }, body: file });
      if (!put.ok) throw new Error('Upload failed');
      await new Promise<void>((res, rej) =>
        saveSetting.mutate({ params: { key: 'concierge_badge_image' }, data: { value: objectPath } } as any, { onSuccess: () => res(), onError: rej })
      );
      refetch();
      toast({ title: '✓ Badge enregistré', description: 'Il apparaît maintenant sur la carte conciergerie.' });
    } catch {
      toast({ title: 'Erreur', description: "Impossible d'uploader l'image.", variant: 'destructive' });
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function removeImage() {
    await new Promise<void>((res, rej) =>
      saveSetting.mutate({ params: { key: 'concierge_badge_image' }, data: { value: '' } } as any, { onSuccess: () => res(), onError: rej })
    );
    refetch();
    toast({ title: 'Badge supprimé' });
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-base font-semibold flex items-center gap-2">
          <ImagePlus className="w-4 h-4 text-emerald-600" />
          Badge de la carte conciergerie
        </h2>
        <p className="text-sm text-muted-foreground mt-1">
          Icône affichée à côté du titre sur la carte. Format recommandé&nbsp;: carré, min 96×96px, fond transparent.
        </p>
      </div>
      <div className="flex items-start gap-4">
        {imgUrl ? (
          <img src={imgUrl} alt="Aperçu" className="w-16 h-16 rounded-xl object-contain border border-gray-200 bg-gray-50 flex-shrink-0" />
        ) : (
          <div className="w-16 h-16 rounded-xl bg-gradient-to-br from-emerald-600 to-emerald-800 flex items-center justify-center flex-shrink-0">
            <Handshake className="w-7 h-7 text-white opacity-90" />
          </div>
        )}
        <div className="space-y-2">
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleFile} />
          <Button onClick={() => fileRef.current?.click()} disabled={uploading} variant="outline" className="gap-2">
            {uploading ? <><Loader2 className="w-4 h-4 animate-spin" />Upload…</> : <><ImagePlus className="w-4 h-4" />{imgUrl ? 'Changer le badge' : 'Uploader un badge'}</>}
          </Button>
          {imgUrl && (
            <button type="button" onClick={removeImage} className="block text-xs text-red-500 hover:text-red-700 transition-colors">
              Supprimer le badge
            </button>
          )}
          <p className="text-xs text-muted-foreground">JPG, PNG ou WebP · max 5 Mo</p>
        </div>
      </div>
    </div>
  );
}

// ── Conciergerie Panel ────────────────────────────────────────────────────────
function ConciergeriePanel() {
  const { toast } = useToast();
  const [procurations, setProcurations] = React.useState<any[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [sending, setSending] = React.useState<number | null>(null);

  const token = localStorage.getItem('automoto_token') ?? '';

  const fetchAll = React.useCallback(async () => {
    try {
      const res = await fetch('/api/procurations', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) setProcurations(await res.json());
    } finally {
      setLoading(false);
    }
  }, [token]);

  React.useEffect(() => { fetchAll(); }, [fetchAll]);

  async function handleSend(id: number) {
    setSending(id);
    try {
      const res = await fetch(`/api/procurations/${id}/send`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) { const e = await res.json(); throw new Error(e.error ?? 'Erreur'); }
      toast({ title: '✅ Procuration envoyée', description: 'Le vendeur a été notifié par notification et SMS.' });
      fetchAll();
    } catch (e: any) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    } finally {
      setSending(null);
    }
  }

  const groups = {
    pending: procurations.filter(p => p.status === 'pending'),
    sent:    procurations.filter(p => p.status === 'sent'),
    signed:  procurations.filter(p => p.status === 'signed'),
  };

  const ProcRow = ({ p }: { p: any }) => (
    <div className="flex items-start gap-4 py-4 border-b border-gray-100 last:border-0">
      <div className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${
        p.status === 'signed' ? 'bg-emerald-50' : p.status === 'sent' ? 'bg-amber-50' : 'bg-gray-50'
      }`}>
        {p.status === 'signed'
          ? <CheckCircle2 className="w-5 h-5 text-emerald-600" />
          : <FileText className="w-5 h-5 text-gray-400" />}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-gray-900 truncate">
          {p.listing?.title ?? `Annonce #${p.listingId}`}
        </p>
        <p className="text-xs text-muted-foreground mt-0.5">
          Vendeur : {p.seller?.name ?? `#${p.sellerId}`}
          {p.sentAt && !p.signedAt && ` · Envoyée le ${new Date(p.sentAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}`}
          {p.signedAt && ` · Signée le ${new Date(p.signedAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })}`}
          {p.signedName && ` par ${p.signedName}`}
        </p>
      </div>
      {p.status === 'pending' && (
        <button
          type="button"
          onClick={() => handleSend(p.id)}
          disabled={sending === p.id}
          className="flex items-center gap-1.5 text-sm font-medium px-3 py-1.5 rounded-lg border border-primary text-primary hover:bg-primary/5 transition-colors disabled:opacity-50 shrink-0"
        >
          {sending === p.id
            ? <><Loader2 className="w-3.5 h-3.5 animate-spin" />Envoi…</>
            : <><Send className="w-3.5 h-3.5" />Envoyer</>}
        </button>
      )}
      {p.status === 'sent' && (
        <span className="text-[11px] font-medium px-2 py-1 rounded-full bg-amber-100 text-amber-700 border border-amber-200 shrink-0">
          En attente
        </span>
      )}
      {p.status === 'signed' && (
        <span className="text-[11px] font-medium px-2 py-1 rounded-full bg-emerald-100 text-emerald-700 border border-emerald-200 shrink-0">
          Signée ✓
        </span>
      )}
    </div>
  );

  if (loading) {
    return (
      <div className="space-y-3 pt-6">
        {[1,2,3].map(i => <div key={i} className="h-16 rounded-xl bg-gray-100 animate-pulse" />)}
      </div>
    );
  }

  if (procurations.length === 0) {
    return (
      <div className="text-center py-16 text-muted-foreground">
        <FileText className="w-10 h-10 mx-auto mb-3 opacity-30" />
        <p className="text-sm">Aucune procuration pour le moment.</p>
        <p className="text-xs mt-1">Elles apparaîtront ici dès qu'un vendeur activera le service conciergerie.</p>
      </div>
    );
  }

  return (
    <div className="space-y-8 pt-6">
      {groups.pending.length > 0 && (
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2 h-2 rounded-full bg-gray-400 flex-shrink-0" />
            <h3 className="text-sm font-semibold text-gray-700">À envoyer ({groups.pending.length})</h3>
          </div>
          <p className="text-xs text-muted-foreground mb-3 ml-4">Prêtes mais pas encore envoyées au vendeur.</p>
          <div className="bg-white rounded-2xl border border-gray-200 px-5">
            {groups.pending.map(p => <ProcRow key={p.id} p={p} />)}
          </div>
        </div>
      )}
      {groups.sent.length > 0 && (
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2 h-2 rounded-full bg-amber-400 flex-shrink-0" />
            <h3 className="text-sm font-semibold text-amber-700">En attente de signature ({groups.sent.length})</h3>
          </div>
          <p className="text-xs text-muted-foreground mb-3 ml-4">Envoyées au vendeur, en attente de sa signature électronique.</p>
          <div className="bg-white rounded-2xl border border-gray-200 px-5">
            {groups.sent.map(p => <ProcRow key={p.id} p={p} />)}
          </div>
        </div>
      )}
      {groups.signed.length > 0 && (
        <div>
          <div className="flex items-center gap-2 mb-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500 flex-shrink-0" />
            <h3 className="text-sm font-semibold text-emerald-700">Signées ({groups.signed.length})</h3>
          </div>
          <div className="bg-white rounded-2xl border border-gray-200 px-5">
            {groups.signed.map(p => <ProcRow key={p.id} p={p} />)}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Admin listings panel ──────────────────────────────────────────────────────
function AdminListingsPanel() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [status, setStatus] = useState<'all' | 'pending' | 'live' | 'rejected' | 'sold' | 'expired'>('pending');
  const [featuredOnly, setFeaturedOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 400);
    return () => clearTimeout(t);
  }, [search]);

  const params: any = { page, limit: 15, ...(status !== 'all' ? { status } : {}), ...(debouncedSearch ? { q: debouncedSearch } : {}), ...(featuredOnly ? { isFeatured: true } : {}) };
  const { data, isLoading } = useAdminGetListings(params);
  const items: any[] = (data as any)?.items ?? [];
  const total: number = (data as any)?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / 15));

  const approve = useMutation({ mutationFn: (id: number) => customFetch(`/api/admin/listings/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status: 'live' }), headers: { 'Content-Type': 'application/json' } }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['/api/admin/listings'] }); toast({ title: 'Annonce approuvée ✓' }); }, onError: () => toast({ title: 'Erreur', variant: 'destructive' }) });
  const reject  = useMutation({ mutationFn: ({ id, reason }: { id: number; reason: string }) => customFetch(`/api/admin/listings/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status: 'rejected', rejectionReason: reason }), headers: { 'Content-Type': 'application/json' } }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['/api/admin/listings'] }); toast({ title: 'Annonce refusée' }); }, onError: () => toast({ title: 'Erreur', variant: 'destructive' }) });

  const [rejectId, setRejectId] = useState<number | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [bulkApproving, setBulkApproving] = useState(false);
  const [bulkRejectOpen, setBulkRejectOpen] = useState(false);
  const [bulkRejectReason, setBulkRejectReason] = useState('');
  const [bulkRejecting, setBulkRejecting] = useState(false);

  const toggleSelect = (id: number) => setSelected(prev => {
    const next = new Set(prev);
    next.has(id) ? next.delete(id) : next.add(id);
    return next;
  });
  const toggleSelectAll = () => {
    const pendingIds = items.filter((l: any) => l.status === 'pending').map((l: any) => l.id);
    setSelected(prev => pendingIds.every(id => prev.has(id)) ? new Set() : new Set(pendingIds));
  };
  const handleBulkApprove = async () => {
    if (selected.size === 0) return;
    setBulkApproving(true);
    await Promise.allSettled([...selected].map(id =>
      customFetch(`/api/admin/listings/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status: 'live' }), headers: { 'Content-Type': 'application/json' } })
    ));
    setSelected(new Set());
    setBulkApproving(false);
    qc.invalidateQueries({ queryKey: ['/api/admin/listings'] });
    toast({ title: `${selected.size} annonce${selected.size > 1 ? 's' : ''} approuvée${selected.size > 1 ? 's' : ''} ✓` });
  };
  const handleBulkReject = async () => {
    if (selected.size === 0) return;
    setBulkRejecting(true);
    const reason = bulkRejectReason.trim();
    const count = selected.size;
    await Promise.allSettled([...selected].map(id =>
      customFetch(`/api/admin/listings/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status: 'rejected', rejectionReason: reason || undefined }), headers: { 'Content-Type': 'application/json' } })
    ));
    setSelected(new Set());
    setBulkRejecting(false);
    setBulkRejectOpen(false);
    setBulkRejectReason('');
    qc.invalidateQueries({ queryKey: ['/api/admin/listings'] });
    toast({ title: `${count} annonce${count > 1 ? 's' : ''} refusée${count > 1 ? 's' : ''}` });
  };

  const STATUS_BADGE: Record<string, string> = { pending: 'bg-amber-100 text-amber-700', live: 'bg-green-100 text-green-700', rejected: 'bg-red-100 text-red-700', sold: 'bg-muted text-muted-foreground' };
  const STATUS_LABEL: Record<string, string> = { pending: 'En attente', live: 'Active', rejected: 'Refusée', sold: 'Vendue' };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-bold mb-1">Annonces</h2>
        <p className="text-sm text-muted-foreground">Modérer les annonces soumises par les vendeurs.</p>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3 items-center">
        <div className="flex gap-1">
          {(['pending', 'all', 'live', 'rejected', 'sold', 'expired'] as const).map(s => (
            <button key={s} onClick={() => { setStatus(s); setPage(1); setSelected(new Set()); }}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${status === s ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/80'}`}>
              {s === 'all' ? 'Toutes' : STATUS_LABEL[s] ?? s}
            </button>
          ))}
        </div>
        <input value={search} onChange={e => { setSearch(e.target.value); setPage(1); }}
          placeholder="Rechercher…" className="flex-1 min-w-[180px] text-sm px-3 py-1.5 rounded-lg border border-border bg-background focus:outline-none focus:ring-2 focus:ring-primary/20" />
        <button
          onClick={() => { setFeaturedOnly(v => !v); setPage(1); }}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors ${featuredOnly ? 'bg-amber-100 text-amber-700 border-amber-300' : 'bg-muted text-muted-foreground border-border hover:bg-muted/80'}`}
        >
          <Star className="w-3.5 h-3.5" />{featuredOnly ? 'Boostées' : 'Boostées'}
        </button>
        <span className="text-sm text-muted-foreground">{total} annonce{total !== 1 ? 's' : ''}</span>
      </div>

      {/* Bulk actions */}
      {status === 'pending' && items.length > 0 && (
        <div className="flex items-center gap-3 p-3 bg-accent/5 border border-accent/20 rounded-xl">
          <label className="flex items-center gap-2 text-sm cursor-pointer select-none">
            <input
              type="checkbox"
              checked={items.filter((l: any) => l.status === 'pending').every((l: any) => selected.has(l.id)) && selected.size > 0}
              onChange={toggleSelectAll}
              className="w-4 h-4 rounded"
            />
            Tout sélectionner
          </label>
          {selected.size > 0 && (
            <>
              <button
                disabled={bulkApproving}
                onClick={handleBulkApprove}
                className="flex items-center gap-1.5 text-sm px-4 py-1.5 rounded-lg bg-green-600 text-white hover:bg-green-700 disabled:opacity-50 transition-colors"
              >
                {bulkApproving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle className="w-3.5 h-3.5" />}
                Approuver {selected.size} annonce{selected.size > 1 ? 's' : ''}
              </button>
              <button
                disabled={bulkRejecting}
                onClick={() => setBulkRejectOpen(true)}
                className="flex items-center gap-1.5 text-sm px-4 py-1.5 rounded-lg bg-red-600 text-white hover:bg-red-700 disabled:opacity-50 transition-colors"
              >
                {bulkRejecting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <XCircle className="w-3.5 h-3.5" />}
                Refuser {selected.size} annonce{selected.size > 1 ? 's' : ''}
              </button>
            </>
          )}
        </div>
      )}

      {/* Bulk reject dialog */}
      <Dialog open={bulkRejectOpen} onOpenChange={open => { if (!bulkRejecting) { setBulkRejectOpen(open); if (!open) setBulkRejectReason(''); } }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <XCircle className="w-4 h-4 text-destructive" />
              Refuser {selected.size} annonce{selected.size > 1 ? 's' : ''}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <p className="text-sm text-muted-foreground">Motif de refus (optionnel) — il sera transmis au vendeur.</p>
            <textarea
              value={bulkRejectReason}
              onChange={e => setBulkRejectReason(e.target.value)}
              placeholder="Ex : photos insuffisantes, informations manquantes…"
              rows={4}
              className="w-full resize-none rounded-xl border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-destructive"
            />
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" disabled={bulkRejecting} onClick={() => { setBulkRejectOpen(false); setBulkRejectReason(''); }}>
              Annuler
            </Button>
            <Button
              className="bg-red-600 hover:bg-red-700 text-white"
              disabled={bulkRejecting}
              onClick={handleBulkReject}
            >
              {bulkRejecting ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : null}
              Confirmer le refus
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {isLoading ? (
        <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
      ) : items.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground">Aucune annonce</div>
      ) : (
        <div className="space-y-3">
          {items.map((l: any) => {
            const img = (() => { try { const imgs = JSON.parse(l.images || '[]'); return imgs[0] ? `/api/objects/${imgs[0]}` : null; } catch { return null; } })();
            return (
              <div key={l.id} className={`bg-card border rounded-xl p-4 flex gap-4 items-start transition-colors ${selected.has(l.id) ? 'border-accent/60 bg-accent/5' : 'border-border'}`}>
                {l.status === 'pending' && (
                  <input type="checkbox" checked={selected.has(l.id)} onChange={() => toggleSelect(l.id)}
                    className="w-4 h-4 rounded mt-1 flex-shrink-0 cursor-pointer" />
                )}
                {(() => {
                  let imgs: string[] = [];
                  try { imgs = JSON.parse(l.images || '[]'); } catch { imgs = []; }
                  return imgs.length > 0 ? (
                    <div className="flex gap-1 flex-shrink-0">
                      {imgs.slice(0, 4).map((key: string, i: number) => (
                        <div key={i} className="w-16 h-14 rounded-lg bg-muted overflow-hidden relative">
                          <img src={`/api/objects/${key}`} alt="" className="w-full h-full object-cover" />
                          {i === 3 && imgs.length > 4 && (
                            <div className="absolute inset-0 bg-black/50 flex items-center justify-center text-white text-xs font-bold">+{imgs.length - 4}</div>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="w-20 h-14 rounded-lg bg-muted flex-shrink-0 overflow-hidden flex items-center justify-center">
                      <Car className="w-5 h-5 text-muted-foreground" />
                    </div>
                  );
                })()}
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 mb-0.5">
                    <a href={`/listings/${l.id}`} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold hover:underline truncate max-w-[260px]">{l.title || `${l.make} ${l.model}`}</a>
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_BADGE[l.status] ?? 'bg-muted text-muted-foreground'}`}>{STATUS_LABEL[l.status] ?? l.status}</span>
                  </div>
                  <p className="text-xs text-muted-foreground">{l.make} {l.model} {l.year} · {l.price?.toLocaleString('fr-FR')} FCFA · {l.city} · {(() => { try { return JSON.parse(l.images || '[]').length; } catch { return 0; } })()} photo(s)</p>
                  <p className="text-xs text-muted-foreground mt-0.5">Vendeur : <a href={`/listings?sellerId=${l.userId}`} target="_blank" rel="noopener noreferrer" className="hover:underline text-foreground">{l.seller?.name ?? l.seller?.phone ?? `#${l.userId}`}</a></p>
                  {l.createdAt && <p className="text-xs text-muted-foreground">Déposée le {new Date(l.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })}</p>}
                  {l.rejectionReason && <p className="text-xs text-red-600 mt-0.5">↳ {l.rejectionReason}</p>}
                </div>
                <div className="flex gap-2 shrink-0 flex-wrap justify-end">
                  {l.status === 'pending' && (
                    <button disabled={approve.isPending} onClick={() => approve.mutate(l.id)}
                      className="flex items-center gap-1 text-xs px-3 py-1.5 rounded-lg bg-green-600 text-white hover:bg-green-700 transition-colors disabled:opacity-50">
                      <CheckCircle className="w-3.5 h-3.5" />Approuver
                    </button>
                  )}
                  {l.status === 'live' && (
                    <button
                      onClick={() => customFetch(`/api/admin/listings/${l.id}/status`, {
                        method: 'PATCH',
                        body: JSON.stringify({ isFeatured: !l.isFeatured }),
                        headers: { 'Content-Type': 'application/json' },
                      }).then(() => {
                        qc.invalidateQueries({ queryKey: ['/api/admin/listings'] });
                        toast({ title: l.isFeatured ? 'Annonce retirée de la une' : '⭐ Mise en avant activée' });
                      }).catch(() => toast({ title: 'Erreur', variant: 'destructive' }))}
                      className={`flex items-center gap-1 text-xs px-3 py-1.5 rounded-lg border transition-colors ${l.isFeatured ? 'bg-amber-50 border-amber-300 text-amber-600 hover:bg-amber-100' : 'border-border text-muted-foreground hover:text-amber-600 hover:border-amber-300'}`}
                    >
                      <Star className="w-3.5 h-3.5" />{l.isFeatured ? 'À la une ✓' : 'Mettre en avant'}
                    </button>
                  )}
                  {(l.status === 'sold' || l.status === 'expired') && (
                    <button
                      onClick={() => customFetch(`/api/admin/listings/${l.id}/status`, {
                        method: 'PATCH',
                        body: JSON.stringify({ status: 'live' }),
                        headers: { 'Content-Type': 'application/json' },
                      }).then(() => {
                        qc.invalidateQueries({ queryKey: ['/api/admin/listings'] });
                        toast({ title: '↺ Annonce remise en ligne' });
                      }).catch(() => toast({ title: 'Erreur', variant: 'destructive' }))}
                      className="flex items-center gap-1 text-xs px-3 py-1.5 rounded-lg border border-border text-muted-foreground hover:text-green-600 hover:border-green-400 transition-colors"
                    >
                      <CheckCircle className="w-3.5 h-3.5" />Remettre en ligne
                    </button>
                  )}
                  {(l.status === 'pending' || l.status === 'live') && (
                    rejectId === l.id ? (
                      <div className="flex flex-col gap-1.5">
                        <input value={rejectReason} onChange={e => setRejectReason(e.target.value)}
                          placeholder="Motif du refus…" className="text-xs px-2 py-1 rounded-lg border border-border w-48 focus:outline-none focus:ring-2 focus:ring-primary/20" />
                        <div className="flex gap-1">
                          <button disabled={reject.isPending || !rejectReason.trim()}
                            onClick={() => { reject.mutate({ id: l.id, reason: rejectReason }); setRejectId(null); setRejectReason(''); }}
                            className="flex-1 text-xs px-2 py-1 rounded-lg bg-red-600 text-white hover:bg-red-700 transition-colors disabled:opacity-50">
                            Confirmer
                          </button>
                          <button onClick={() => { setRejectId(null); setRejectReason(''); }}
                            className="text-xs px-2 py-1 rounded-lg border border-border hover:bg-muted transition-colors">Annuler</button>
                        </div>
                      </div>
                    ) : (
                      <button onClick={() => { setRejectId(l.id); setRejectReason(''); }}
                        className="flex items-center gap-1 text-xs px-3 py-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 transition-colors">
                        <XCircle className="w-3.5 h-3.5" />Refuser
                      </button>
                    )
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {pages > 1 && (
        <div className="flex gap-2 items-center justify-center pt-2">
          <button disabled={page <= 1} onClick={() => setPage(p => p - 1)} className="text-sm px-3 py-1.5 rounded-lg border border-border hover:bg-muted disabled:opacity-40">←</button>
          <span className="text-sm text-muted-foreground">Page {page} / {pages}</span>
          <button disabled={page >= pages} onClick={() => setPage(p => p + 1)} className="text-sm px-3 py-1.5 rounded-lg border border-border hover:bg-muted disabled:opacity-40">→</button>
        </div>
      )}
    </div>
  );
}

// ── Inspection Requests Panel ─────────────────────────────────────────────────
function InspectionRequestsPanel() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const token = localStorage.getItem('automoto_token') ?? '';

  const { data: requests = [], isLoading, refetch, isFetching } = useQuery<any[]>({
    queryKey: ['/api/admin/inspection-requests'],
    queryFn: async () => {
      const r = await fetch('/api/admin/inspection-requests', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!r.ok) throw new Error('Erreur');
      return r.json();
    },
    staleTime: 30_000,
  });

  const [accepting, setAccepting] = React.useState<number | null>(null);

  const handleAccept = async (id: number) => {
    setAccepting(id);
    try {
      const r = await fetch(`/api/admin/inspection-requests/${id}/accept`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!r.ok) throw new Error('Erreur');
      toast({ title: 'Demande acceptée' });
      queryClient.invalidateQueries({ queryKey: ['/api/admin/inspection-requests'] });
    } catch {
      toast({ title: 'Erreur', description: "Impossible d'accepter la demande", variant: 'destructive' });
    } finally {
      setAccepting(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-lg font-bold mb-0.5">Demandes d&apos;inspection</h2>
          <p className="text-sm text-muted-foreground">{requests.length} demande{requests.length !== 1 ? 's' : ''} au total</p>
        </div>
        <button onClick={() => refetch()} disabled={isFetching}
          className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors">
          <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} />Actualiser
        </button>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-10"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
      ) : requests.length === 0 ? (
        <div className="py-16 text-center text-muted-foreground text-sm">Aucune demande d&apos;inspection.</div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-muted/50 border-b border-border">
                <th className="text-left px-4 py-3 font-medium text-muted-foreground">Date</th>
                <th className="text-left px-4 py-3 font-medium text-muted-foreground">Annonce</th>
                <th className="text-left px-4 py-3 font-medium text-muted-foreground">Demandeur</th>
                <th className="text-left px-4 py-3 font-medium text-muted-foreground">Statut</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {requests.map((req: any) => (
                <tr key={req.id} className="hover:bg-muted/30 transition-colors">
                  <td className="px-4 py-3 whitespace-nowrap text-muted-foreground text-xs">
                    {new Date(req.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })}
                  </td>
                  <td className="px-4 py-3">
                    <span className="font-medium line-clamp-1">{req.listingTitle ?? `Annonce #${req.listingId}`}</span>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">
                    {req.requesterPhone ?? '—'}
                  </td>
                  <td className="px-4 py-3">
                    {req.status === 'accepted' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700">
                        <CheckCircle2 className="w-3 h-3" />Acceptée
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-700">
                        <Clock className="w-3 h-3" />En attente
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {req.status === 'pending' && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleAccept(req.id)}
                        disabled={accepting === req.id}
                        className="h-7 text-xs"
                      >
                        {accepting === req.id ? <Loader2 className="w-3 h-3 animate-spin mr-1" /> : <CheckCircle className="w-3 h-3 mr-1" />}
                        Accepter
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ── Disputes Panel ────────────────────────────────────────────────────────────
function DisputesPanel() {
  const { toast } = useToast();
  const token = localStorage.getItem('automoto_token') ?? '';
  const [adminNotes, setAdminNotes] = useState<Record<number, string>>({});
  const [resolving, setResolving] = useState<number | null>(null);

  const { data: disputes = [], isLoading, refetch } = useQuery<any[]>({
    queryKey: ['/api/admin/disputes'],
    queryFn: async () => {
      const r = await fetch('/api/admin/disputes', { headers: { Authorization: `Bearer ${token}` } });
      if (!r.ok) throw new Error('Erreur');
      return r.json();
    },
    staleTime: 30_000,
  });

  const handleResolve = async (id: number, status: 'resolved' | 'dismissed') => {
    setResolving(id);
    try {
      const r = await fetch(`/api/admin/disputes/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status, adminNote: adminNotes[id] ?? '' }),
      });
      if (!r.ok) throw new Error('Erreur');
      toast({ title: status === 'resolved' ? 'Litige résolu' : 'Litige rejeté' });
      refetch();
    } catch {
      toast({ title: 'Erreur', description: 'Impossible de mettre à jour ce litige.', variant: 'destructive' });
    } finally {
      setResolving(null);
    }
  };

  const STATUS_BADGE: Record<string, string> = {
    open:      'bg-yellow-100 text-yellow-800',
    resolved:  'bg-green-100 text-green-800',
    dismissed: 'bg-gray-100 text-gray-600',
  };
  const STATUS_LABEL: Record<string, string> = {
    open:      'Ouvert',
    resolved:  'Résolu',
    dismissed: 'Rejeté',
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-lg font-bold mb-0.5">Litiges acheteurs / vendeurs</h2>
          <p className="text-sm text-muted-foreground">{disputes.length} litige{disputes.length !== 1 ? 's' : ''} au total</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => refetch()}>
          <RefreshCw className="w-3.5 h-3.5 mr-1.5" />Actualiser
        </Button>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-10"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
      ) : disputes.length === 0 ? (
        <div className="py-16 text-center text-muted-foreground text-sm">Aucun litige enregistré.</div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-muted/50 text-muted-foreground text-xs">
                <th className="text-left px-4 py-3 font-medium">Date</th>
                <th className="text-left px-4 py-3 font-medium">Plaignant</th>
                <th className="text-left px-4 py-3 font-medium">Mis en cause</th>
                <th className="text-left px-4 py-3 font-medium">Annonce</th>
                <th className="text-left px-4 py-3 font-medium">Raison</th>
                <th className="text-left px-4 py-3 font-medium">Statut</th>
                <th className="text-left px-4 py-3 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {disputes.map((d: any) => (
                <tr key={d.id} className="bg-card hover:bg-muted/30 transition-colors">
                  <td className="px-4 py-3 text-xs text-muted-foreground whitespace-nowrap">
                    {new Date(d.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })}
                  </td>
                  <td className="px-4 py-3 font-medium">{d.reporterName ?? '—'}</td>
                  <td className="px-4 py-3 font-medium">{d.reportedName ?? '—'}</td>
                  <td className="px-4 py-3 text-xs text-muted-foreground max-w-[160px] truncate">{d.listingTitle ?? '—'}</td>
                  <td className="px-4 py-3 max-w-[200px]">
                    <p className="font-medium text-xs truncate">{d.reason}</p>
                    {d.details && <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{d.details}</p>}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium ${STATUS_BADGE[d.status] ?? 'bg-gray-100 text-gray-600'}`}>
                      {STATUS_LABEL[d.status] ?? d.status}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {d.status === 'open' ? (
                      <div className="flex flex-col gap-1.5 min-w-[180px]">
                        <textarea
                          rows={2}
                          placeholder="Note admin (optionnel)…"
                          value={adminNotes[d.id] ?? ''}
                          onChange={e => setAdminNotes(prev => ({ ...prev, [d.id]: e.target.value }))}
                          className="w-full resize-none rounded-lg border border-border bg-background px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-primary/40"
                        />
                        <div className="flex gap-1.5">
                          <Button
                            size="sm"
                            className="flex-1 h-7 text-xs bg-green-600 hover:bg-green-700 text-white"
                            disabled={resolving === d.id}
                            onClick={() => handleResolve(d.id, 'resolved')}
                          >
                            {resolving === d.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <CheckCircle className="w-3 h-3 mr-1" />}
                            Résoudre
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="flex-1 h-7 text-xs"
                            disabled={resolving === d.id}
                            onClick={() => handleResolve(d.id, 'dismissed')}
                          >
                            Rejeter
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="text-xs text-muted-foreground">
                        {d.adminNote && <p className="italic">"{d.adminNote}"</p>}
                        {d.resolvedAt && (
                          <p className="mt-0.5">{new Date(d.resolvedAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}</p>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ── Vehicle Makes & Models Panel ──────────────────────────────────────────────
function VehicleMakesPanel() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const token = () => localStorage.getItem('automoto_token') ?? '';

  const [search, setSearch] = useState('');
  const [selectedMake, setSelectedMake] = useState<{ id: number; name: string } | null>(null);
  const [newMakeName, setNewMakeName] = useState('');
  const [addingMake, setAddingMake] = useState(false);
  const [newModelName, setNewModelName] = useState('');
  const [addingModel, setAddingModel] = useState(false);

  const { data: makes = [], isLoading: makesLoading } = useQuery<{ id: number; name: string; logoUrl: string | null; isActive: boolean }[]>({
    queryKey: ['/api/admin/makes'],
    queryFn: async () => {
      const r = await fetch('/api/admin/makes', { headers: { Authorization: `Bearer ${token()}` } });
      if (!r.ok) throw new Error('Erreur');
      return r.json();
    },
  });

  const { data: models = [], isLoading: modelsLoading } = useQuery<{ id: number; name: string; isActive: boolean }[]>({
    queryKey: ['/api/admin/makes', selectedMake?.id, 'models'],
    queryFn: async () => {
      if (!selectedMake) return [];
      const r = await fetch(`/api/admin/makes/${selectedMake.id}/models`, { headers: { Authorization: `Bearer ${token()}` } });
      if (!r.ok) throw new Error('Erreur');
      return r.json();
    },
    enabled: !!selectedMake,
  });

  const filteredMakes = makes.filter(m => m.isActive && m.name.toLowerCase().includes(search.toLowerCase()));

  async function handleAddMake() {
    if (!newMakeName.trim()) return;
    setAddingMake(true);
    try {
      const r = await fetch('/api/admin/makes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token()}` },
        body: JSON.stringify({ name: newMakeName.trim() }),
      });
      if (!r.ok) throw new Error('Erreur');
      setNewMakeName('');
      queryClient.invalidateQueries({ queryKey: ['/api/admin/makes'] });
      toast({ title: 'Marque ajoutée' });
    } catch {
      toast({ title: 'Erreur', variant: 'destructive' });
    } finally {
      setAddingMake(false);
    }
  }

  async function handleDeleteMake(id: number) {
    try {
      const r = await fetch(`/api/admin/makes/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token()}` },
      });
      if (!r.ok) throw new Error('Erreur');
      if (selectedMake?.id === id) setSelectedMake(null);
      queryClient.invalidateQueries({ queryKey: ['/api/admin/makes'] });
      toast({ title: 'Marque supprimée' });
    } catch {
      toast({ title: 'Erreur', variant: 'destructive' });
    }
  }

  async function handleAddModel() {
    if (!newModelName.trim() || !selectedMake) return;
    setAddingModel(true);
    try {
      const r = await fetch(`/api/admin/makes/${selectedMake.id}/models`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token()}` },
        body: JSON.stringify({ name: newModelName.trim() }),
      });
      if (!r.ok) throw new Error('Erreur');
      setNewModelName('');
      queryClient.invalidateQueries({ queryKey: ['/api/admin/makes', selectedMake.id, 'models'] });
      toast({ title: 'Modèle ajouté' });
    } catch {
      toast({ title: 'Erreur', variant: 'destructive' });
    } finally {
      setAddingModel(false);
    }
  }

  async function handleDeleteModel(id: number) {
    if (!selectedMake) return;
    try {
      const r = await fetch(`/api/admin/models/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token()}` },
      });
      if (!r.ok) throw new Error('Erreur');
      queryClient.invalidateQueries({ queryKey: ['/api/admin/makes', selectedMake.id, 'models'] });
      toast({ title: 'Modèle supprimé' });
    } catch {
      toast({ title: 'Erreur', variant: 'destructive' });
    }
  }

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold">Marques &amp; Modèles</h2>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Left pane: Makes */}
        <div className="border border-border rounded-xl p-4 space-y-3 bg-card">
          <h3 className="font-medium text-sm text-muted-foreground uppercase tracking-wider">Marques</h3>

          {/* Search */}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <input
              type="text"
              placeholder="Rechercher une marque…"
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-sm bg-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>

          {/* Add new make */}
          <div className="flex gap-2">
            <input
              type="text"
              placeholder="Nouvelle marque…"
              value={newMakeName}
              onChange={e => setNewMakeName(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleAddMake()}
              className="flex-1 px-3 py-2 text-sm bg-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
            <button
              onClick={handleAddMake}
              disabled={addingMake || !newMakeName.trim()}
              className="px-3 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-medium disabled:opacity-50 hover:bg-primary/90 transition-colors"
            >
              {addingMake ? <Loader2 className="w-4 h-4 animate-spin" /> : '+'}
            </button>
          </div>

          {/* Makes list */}
          {makesLoading ? (
            <div className="flex justify-center py-6"><Loader2 className="w-5 h-5 animate-spin text-muted-foreground" /></div>
          ) : filteredMakes.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-4">Aucune marque</p>
          ) : (
            <ul className="space-y-1 max-h-96 overflow-y-auto pr-1">
              {filteredMakes.map(make => (
                <li
                  key={make.id}
                  className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg cursor-pointer transition-colors ${
                    selectedMake?.id === make.id
                      ? 'bg-primary/10 text-primary font-medium'
                      : 'hover:bg-muted'
                  }`}
                  onClick={() => setSelectedMake(make)}
                >
                  <span className="text-sm truncate">{make.name}</span>
                  <button
                    type="button"
                    title="Supprimer"
                    onClick={e => { e.stopPropagation(); handleDeleteMake(make.id); }}
                    className="flex-shrink-0 p-1 rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Right pane: Models */}
        <div className="border border-border rounded-xl p-4 space-y-3 bg-card">
          <h3 className="font-medium text-sm text-muted-foreground uppercase tracking-wider">
            {selectedMake ? `Modèles — ${selectedMake.name}` : 'Modèles'}
          </h3>

          {!selectedMake ? (
            <p className="text-sm text-muted-foreground text-center py-8">Sélectionnez une marque pour gérer ses modèles.</p>
          ) : (
            <>
              {/* Add new model */}
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Nouveau modèle…"
                  value={newModelName}
                  onChange={e => setNewModelName(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && handleAddModel()}
                  className="flex-1 px-3 py-2 text-sm bg-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30"
                />
                <button
                  onClick={handleAddModel}
                  disabled={addingModel || !newModelName.trim()}
                  className="px-3 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-medium disabled:opacity-50 hover:bg-primary/90 transition-colors"
                >
                  {addingModel ? <Loader2 className="w-4 h-4 animate-spin" /> : '+'}
                </button>
              </div>

              {/* Models list */}
              {modelsLoading ? (
                <div className="flex justify-center py-6"><Loader2 className="w-5 h-5 animate-spin text-muted-foreground" /></div>
              ) : models.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-4">Aucun modèle</p>
              ) : (
                <ul className="space-y-1 max-h-96 overflow-y-auto pr-1">
                  {models.map(model => (
                    <li key={model.id} className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg hover:bg-muted">
                      <span className="text-sm truncate">{model.name}</span>
                      <button
                        type="button"
                        title="Supprimer"
                        onClick={() => handleDeleteModel(model.id)}
                        className="flex-shrink-0 p-1 rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────
export default function AdminPage() {
  const { user, isAuthenticated } = useAuth();
  const [, setLocation] = useLocation();
  const [tab, setTab] = useState<AdminTab>('boosts');

  // Lightweight stats poll for tab badges
  const { data: tabStats } = useQuery<{ pendingListings: number; pendingDealers: number }>({
    queryKey: ['/api/admin/stats'],
    queryFn: async () => {
      const r = await fetch('/api/admin/stats', { headers: { Authorization: `Bearer ${localStorage.getItem('automoto_token') ?? ''}` } });
      if (!r.ok) throw new Error('Erreur');
      return r.json();
    },
    staleTime: 60_000,
    enabled: isAuthenticated && user?.role === 'admin',
  });

  if (!isAuthenticated || user?.role !== 'admin') {
    return (
      <div className="flex items-center justify-center min-h-[60vh] text-muted-foreground">
        Accès réservé aux administrateurs.
      </div>
    );
  }

  return (
    <div className="max-w-[1320px] mx-auto px-4 py-8">
      <div className="flex items-center gap-3 mb-8">
        <Shield className="w-7 h-7 text-primary" />
        <h1 className="text-2xl font-bold">Modération</h1>
      </div>

      {/* Tab bar */}
      <div className="flex gap-1 mb-8 border-b overflow-x-auto">
        <button
          onClick={() => setTab('stats')}
          className={`flex items-center gap-2 px-5 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px whitespace-nowrap ${
            tab === 'stats'
              ? 'border-primary text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <BarChart2 className="w-4 h-4" />Statistiques
        </button>
        <button
          onClick={() => setTab('listings')}
          className={`flex items-center gap-2 px-5 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px whitespace-nowrap ${
            tab === 'listings'
              ? 'border-primary text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <Car className="w-4 h-4" />Annonces
          {tabStats?.pendingListings ? (
            <Badge className="ml-1 h-4 min-w-4 px-1 text-[10px] bg-amber-500 text-white border-0 rounded-full">{tabStats.pendingListings}</Badge>
          ) : null}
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
          onClick={() => setTab('listing-reports')}
          className={`flex items-center gap-2 px-5 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px whitespace-nowrap ${
            tab === 'listing-reports'
              ? 'border-primary text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <Flag className="w-4 h-4" />Signalements ann.
        </button>
        <button
          onClick={() => setTab('appearance')}
          className={`flex items-center gap-2 px-5 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px ${
            tab === 'appearance'
              ? 'border-primary text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <Paintbrush className="w-4 h-4" />Personnalisation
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
        <button
          onClick={() => setTab('services')}
          className={`flex items-center gap-2 px-5 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px whitespace-nowrap ${
            tab === 'services'
              ? 'border-primary text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <Wrench className="w-4 h-4" />Services
        </button>
        <button
          onClick={() => setTab('conciergerie')}
          className={`flex items-center gap-2 px-5 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px whitespace-nowrap ${
            tab === 'conciergerie'
              ? 'border-primary text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <FileText className="w-4 h-4" />Conciergerie
        </button>
        <button
          onClick={() => setTab('users')}
          className={`flex items-center gap-2 px-5 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px whitespace-nowrap ${
            tab === 'users'
              ? 'border-primary text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <User className="w-4 h-4" />Utilisateurs
        </button>
        <button
          onClick={() => setTab('verification')}
          className={`flex items-center gap-2 px-5 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px whitespace-nowrap ${
            tab === 'verification'
              ? 'border-primary text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <ShieldAlert className="w-4 h-4" />Vérification
        </button>
        <button
          onClick={() => setTab('reviews')}
          className={`flex items-center gap-2 px-5 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px whitespace-nowrap ${
            tab === 'reviews'
              ? 'border-primary text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <Star className="w-4 h-4" />Avis
        </button>
        <button
          onClick={() => setTab('payments')}
          className={`flex items-center gap-2 px-5 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px whitespace-nowrap ${
            tab === 'payments'
              ? 'border-primary text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <DollarSign className="w-4 h-4" />Paiements
        </button>
        <button
          onClick={() => setTab('broadcast')}
          className={`flex items-center gap-2 px-5 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px whitespace-nowrap ${
            tab === 'broadcast'
              ? 'border-primary text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <Send className="w-4 h-4" />Broadcast
        </button>
        <button
          onClick={() => setTab('announcement')}
          className={`flex items-center gap-2 px-5 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px whitespace-nowrap ${
            tab === 'announcement'
              ? 'border-primary text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <Bell className="w-4 h-4" />Annonce
        </button>
        <button
          onClick={() => setTab('inspection-requests')}
          className={`flex items-center gap-2 px-5 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px whitespace-nowrap ${
            tab === 'inspection-requests'
              ? 'border-primary text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <Search className="w-4 h-4" />Inspections
        </button>
        <button
          onClick={() => setTab('disputes')}
          className={`flex items-center gap-2 px-5 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px whitespace-nowrap ${
            tab === 'disputes'
              ? 'border-primary text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <Handshake className="w-4 h-4" />Litiges
        </button>
        <button
          onClick={() => setTab('makes')}
          className={`flex items-center gap-2 px-5 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px whitespace-nowrap ${
            tab === 'makes'
              ? 'border-primary text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <Car className="w-4 h-4" />Marques &amp; Modèles
        </button>
        <button
          onClick={() => setTab('campaigns')}
          className={`flex items-center gap-2 px-5 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px whitespace-nowrap ${
            tab === 'campaigns'
              ? 'border-primary text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <Zap className="w-4 h-4" />Campagnes
        </button>
        <button
          onClick={() => setTab('auctions')}
          className={`flex items-center gap-2 px-5 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px whitespace-nowrap ${
            tab === 'auctions'
              ? 'border-primary text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          🔨 Enchères
        </button>
        <button
          onClick={() => setTab('devtools')}
          className={`flex items-center gap-2 px-5 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px whitespace-nowrap ${
            tab === 'devtools'
              ? 'border-primary text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <Wrench className="w-4 h-4" />Dev Tools
        </button>
      </div>

      {tab === 'stats'                && (
        <div className="space-y-10">
          <StatsPanel />
          <div className="border-t pt-8">
            <SellerStatsPanel />
          </div>
        </div>
      )}
      {tab === 'listings'             && <AdminListingsPanel />}
      {tab === 'boosts'               && <BoostsPanel />}
      {tab === 'reports'              && <ReportsPanel />}
      {tab === 'listing-reports'      && <ListingReportsPanel />}
      {tab === 'appearance'           && <AppearancePanel />}
      {tab === 'dealers'          && <><DealerApplicationsPanel /><div className="mt-8 border-t pt-8"><DealersPanel /></div></>}
      {tab === 'services'         && <ServicesPanel />}
      {tab === 'conciergerie'     && <ConciergeriePanel />}
      {tab === 'users'            && <UsersPanel />}
      {tab === 'verification'     && <VerificationReviewPanel />}
      {tab === 'reviews'          && <DealerReviewsPanel />}
      {tab === 'payments'         && <AdminPaymentsPanel />}
      {tab === 'broadcast'        && <BroadcastPanel />}
      {tab === 'announcement'     && <AnnouncementPanel />}
      {tab === 'inspection-requests' && <InspectionRequestsPanel />}
      {tab === 'disputes'         && <DisputesPanel />}
      {tab === 'makes'            && <VehicleMakesPanel />}
      {tab === 'campaigns'        && <DiscountCampaignsPanel />}
      {tab === 'auctions'         && <AuctionsAdminPanel />}
      {tab === 'devtools'         && <DevToolsPanel />}
    </div>
  );
}

// ── Listing Reports Panel ─────────────────────────────────────────────────────
function ListingReportsPanel() {
  const { toast } = useToast();
  const token = typeof localStorage !== 'undefined' ? (localStorage.getItem('automoto_token') ?? '') : '';
  const queryClient = useQueryClient();

  type ListingReport = {
    id: number;
    listingId: number;
    reason: string;
    details: string | null;
    createdAt: string;
    listingTitle: string | null;
    reporterName: string | null;
  };

  const { data: reports = [], isLoading } = useQuery<ListingReport[]>({
    queryKey: ['/api/admin/listing-reports'],
    queryFn: async () => {
      const r = await fetch('/api/admin/listing-reports', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!r.ok) throw new Error('Erreur lors du chargement des signalements');
      return r.json();
    },
    staleTime: 30_000,
  });

  const [dismissing, setDismissing] = React.useState<number | null>(null);
  const [dismissingGroup, setDismissingGroup] = React.useState<string | null>(null);
  const [disablingListing, setDisablingListing] = React.useState<string | null>(null);
  const [expandedReportGroups, setExpandedReportGroups] = React.useState<Set<string>>(new Set());

  async function handleDismiss(id: number) {
    setDismissing(id);
    try {
      const r = await fetch(`/api/admin/listing-reports/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!r.ok) throw new Error('Erreur');
      toast({ title: 'Signalement ignoré' });
      queryClient.invalidateQueries({ queryKey: ['/api/admin/listing-reports'] });
    } catch {
      toast({ title: 'Erreur', description: 'Impossible d\'ignorer le signalement', variant: 'destructive' });
    } finally {
      setDismissing(null);
    }
  }

  async function handleDismissAll(groupKey: string, reportIds: number[]) {
    setDismissingGroup(groupKey);
    try {
      await Promise.all(reportIds.map(id =>
        fetch(`/api/admin/listing-reports/${id}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        })
      ));
      toast({ title: 'Signalements ignorés', description: `${reportIds.length} signalement(s) supprimé(s)` });
      queryClient.invalidateQueries({ queryKey: ['/api/admin/listing-reports'] });
    } catch {
      toast({ title: 'Erreur', description: 'Impossible d\'ignorer les signalements', variant: 'destructive' });
    } finally {
      setDismissingGroup(null);
    }
  }

  async function handleDisableListing(groupKey: string, listingId: number) {
    setDisablingListing(groupKey);
    try {
      const r = await fetch(`/api/admin/listings/${listingId}/status`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'paused' }),
      });
      if (!r.ok) throw new Error('Erreur');
      toast({ title: 'Annonce désactivée', description: `L'annonce #${listingId} a été mise en pause.` });
    } catch {
      toast({ title: 'Erreur', description: 'Impossible de désactiver l\'annonce', variant: 'destructive' });
    } finally {
      setDisablingListing(null);
    }
  }

  function toggleGroup(key: string) {
    setExpandedReportGroups(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  // Group reports by listingId
  const grouped = reports.reduce((acc, r) => {
    const key = r.listingId != null ? String(r.listingId) : 'no-listing';
    if (!acc[key]) acc[key] = { listingId: r.listingId, listingTitle: r.listingTitle || 'Annonce inconnue', reports: [] };
    acc[key].reports.push(r);
    return acc;
  }, {} as Record<string, { listingId: number; listingTitle: string; reports: ListingReport[] }>);

  const groupedArr = Object.entries(grouped)
    .map(([key, val]) => ({ key, ...val }))
    .sort((a, b) => {
      const aStolen = a.reports.some(r => r.reason === 'stolen_vehicle');
      const bStolen = b.reports.some(r => r.reason === 'stolen_vehicle');
      if (aStolen && !bStolen) return -1;
      if (!aStolen && bStolen) return 1;
      return b.reports.length - a.reports.length;
    });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold">Signalements d'annonces</h2>
        <button
          onClick={() => queryClient.invalidateQueries({ queryKey: ['/api/admin/listing-reports'] })}
          className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
        >
          <RefreshCw className="w-3.5 h-3.5" />Actualiser
        </button>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-12 text-muted-foreground">
          <Loader2 className="w-5 h-5 animate-spin mr-2" />Chargement…
        </div>
      ) : groupedArr.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-muted-foreground gap-3">
          <Flag className="w-10 h-10 opacity-30" />
          <p className="text-sm">Aucun signalement d'annonce pour le moment.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {groupedArr.map(group => {
            const isExpanded = expandedReportGroups.has(group.key);
            const count = group.reports.length;
            const hasStolen = group.reports.some(r => r.reason === 'stolen_vehicle');
            return (
              <div key={group.key} className={`bg-card border rounded-2xl overflow-hidden ${hasStolen ? 'border-red-400 ring-1 ring-red-300' : 'border-border'}`}>
                {/* Group header */}
                <div className="flex items-center gap-4 p-5">
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${hasStolen ? 'bg-red-500 text-white text-lg' : 'bg-red-100 text-red-600'}`}>
                    {hasStolen ? '🚨' : <Flag className="w-4 h-4" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      {hasStolen && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold bg-red-600 text-white">
                          🚨 Véhicule volé
                        </span>
                      )}
                      <a
                        href={`/listings/${group.listingId}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sm font-semibold text-primary hover:underline flex items-center gap-1"
                      >
                        {group.listingTitle}
                        <ExternalLink className="w-3 h-3" />
                      </a>
                      <span className="text-xs text-muted-foreground">#{group.listingId}</span>
                      {count > 1 && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-red-100 text-red-700">
                          {count} signalements
                        </span>
                      )}
                    </div>
                  </div>
                  {/* Action buttons */}
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <button
                      type="button"
                      title="Désactiver l'annonce"
                      onClick={() => handleDisableListing(group.key, group.listingId)}
                      disabled={disablingListing === group.key}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 transition-colors disabled:opacity-50"
                    >
                      {disablingListing === group.key ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Ban className="w-3.5 h-3.5" />}
                      Désactiver
                    </button>
                    <button
                      type="button"
                      title="Ignorer tous les signalements"
                      onClick={() => handleDismissAll(group.key, group.reports.map(r => r.id))}
                      disabled={dismissingGroup === group.key}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-border bg-muted hover:bg-muted/80 text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50"
                    >
                      {dismissingGroup === group.key ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <XCircle className="w-3.5 h-3.5" />}
                      Ignorer tous
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleGroup(group.key)}
                      className="flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                      title={isExpanded ? 'Réduire' : 'Voir les signalements'}
                    >
                      {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {/* Expanded: individual reports */}
                {isExpanded && (
                  <div className="border-t border-border divide-y divide-border">
                    {group.reports.map(report => (
                      <div key={report.id} className={`flex items-start gap-4 px-5 py-4 ${report.reason === 'stolen_vehicle' ? 'bg-red-50' : 'bg-muted/30'}`}>
                        <div className="flex-1 min-w-0 space-y-1">
                          <p className="text-sm font-medium text-foreground flex items-center gap-1.5">
                            {report.reason === 'stolen_vehicle' ? (
                              <><span className="text-base">🚨</span><span className="text-red-700 font-semibold">Véhicule volé / suspendu</span></>
                            ) : report.reason}
                          </p>
                          {report.details && (
                            <p className="text-sm text-muted-foreground leading-relaxed">{report.details}</p>
                          )}
                          <div className="flex items-center gap-3 text-xs text-muted-foreground pt-0.5">
                            <span>Par : {report.reporterName ?? 'Inconnu'}</span>
                            <span>·</span>
                            <span>{new Date(report.createdAt).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          title="Ignorer ce signalement"
                          onClick={() => handleDismiss(report.id)}
                          disabled={dismissing === report.id}
                          className="flex-shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-border bg-background hover:bg-muted text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50"
                        >
                          {dismissing === report.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <XCircle className="w-3.5 h-3.5" />}
                          Ignorer
                        </button>
                      </div>
                    ))}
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

// ── Admin Payments Panel ──────────────────────────────────────────────────────
function AdminPaymentsPanel() {
  const { toast } = useToast();
  const token = typeof localStorage !== 'undefined' ? (localStorage.getItem('automoto_token') ?? '') : '';
  const [payments, setPayments] = React.useState<any[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [page, setPage] = React.useState(1);
  const [total, setTotal] = React.useState(0);
  const [status, setStatus] = React.useState('all');
  const [type, setType] = React.useState('all');
  const [search, setSearch] = React.useState('');
  const [refundDialog, setRefundDialog] = React.useState<{ open: boolean; payment: any | null }>({ open: false, payment: null });
  const [refunding, setRefunding] = React.useState(false);
  const LIMIT = 30;
  const pages = Math.max(1, Math.ceil(total / LIMIT));

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), limit: String(LIMIT) });
      if (status !== 'all') params.set('status', status);
      if (type !== 'all') params.set('type', type);
      if (search.trim()) params.set('q', search.trim());
      const res = await fetch(`/api/admin/payments?${params}`, { headers: { Authorization: `Bearer ${token}` } });
      const data = await res.json();
      setPayments(data.items ?? []);
      setTotal(data.total ?? 0);
    } catch {
      toast({ title: 'Erreur de chargement', variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  }, [page, status, type, token]);

  React.useEffect(() => { load(); }, [load]);

  // Debounce search so we don't fire on every keystroke
  const [debouncedSearch, setDebouncedSearch] = React.useState('');
  React.useEffect(() => {
    const t = setTimeout(() => { setDebouncedSearch(search); setPage(1); }, 350);
    return () => clearTimeout(t);
  }, [search]);
  // Re-create load callback when debouncedSearch changes
  // (we use debouncedSearch inside load via closure — update deps)
  React.useEffect(() => { load(); }, [debouncedSearch, status, type, page]); // eslint-disable-line

  const handleRefund = async () => {
    if (!refundDialog.payment) return;
    setRefunding(true);
    try {
      const res = await fetch(`/api/admin/payments/${refundDialog.payment.id}/refund`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Erreur');
      toast({ title: '✓ Remboursement effectué', description: `Paiement #${refundDialog.payment.id} remboursé.` });
      setRefundDialog({ open: false, payment: null });
      load();
    } catch (e: any) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    } finally {
      setRefunding(false);
    }
  };

  const STATUS_BADGE: Record<string, string> = {
    pending:   'bg-amber-100 text-amber-700',
    completed: 'bg-green-100 text-green-700',
    failed:    'bg-red-100 text-red-700',
    cancelled: 'bg-muted text-muted-foreground',
    refunded:  'bg-purple-100 text-purple-700',
  };
  const TYPE_LABEL: Record<string, string> = {
    listing_fee: 'Frais d\'annonce',
    sponsored_banner: 'Boost bannière',
    top_category: 'Top catégorie',
    premium_boost: 'Premium boost',
  };
  const fmtMoney = (n: number) => new Intl.NumberFormat('fr-FR').format(n) + ' FCFA';

  const completedTotal = payments.filter(p => p.status === 'completed').reduce((acc, p) => acc + (p.amount ?? 0), 0);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold mb-0.5">Paiements</h2>
        <p className="text-sm text-muted-foreground">Historique de toutes les transactions de la plateforme.</p>
      </div>

      {/* Summary */}
      {!loading && payments.length > 0 && (
        <div className="p-4 bg-green-50 border border-green-200 rounded-xl text-sm">
          <span className="font-semibold text-green-800">Total complété (page) : {fmtMoney(completedTotal)}</span>
          <span className="text-green-600 ml-3">{payments.filter(p => p.status === 'completed').length} transactions</span>
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap gap-2 items-center">
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={e => { setSearch(e.target.value); setPage(1); }}
            placeholder="Rechercher par nom ou téléphone…"
            className="h-8 pl-8 pr-3 rounded-lg border border-border bg-background text-xs text-foreground focus:outline-none w-60"
          />
        </div>
        <select value={status} onChange={e => { setStatus(e.target.value); setPage(1); }}
          className="h-8 px-2.5 rounded-lg border border-border bg-background text-xs text-foreground focus:outline-none">
          <option value="all">Tous statuts</option>
          <option value="pending">En attente</option>
          <option value="completed">Complété</option>
          <option value="failed">Échoué</option>
          <option value="cancelled">Annulé</option>
          <option value="refunded">Remboursé</option>
        </select>
        <select value={type} onChange={e => { setType(e.target.value); setPage(1); }}
          className="h-8 px-2.5 rounded-lg border border-border bg-background text-xs text-foreground focus:outline-none">
          <option value="all">Tous types</option>
          <option value="listing_fee">Frais d'annonce</option>
          <option value="sponsored_banner">Boost bannière</option>
          <option value="top_category">Top catégorie</option>
        </select>
        <span className="text-xs text-muted-foreground">{total} transaction{total !== 1 ? 's' : ''}</span>
      </div>

      {loading ? (
        <div className="py-8 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-muted-foreground" /></div>
      ) : payments.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">Aucun paiement trouvé.</p>
      ) : (
        <div className="space-y-2">
          {payments.map((p: any) => (
            <div key={p.id} className="flex items-start justify-between gap-3 p-4 bg-card border border-border rounded-xl">
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-semibold">{fmtMoney(p.amount)}</span>
                  <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${STATUS_BADGE[p.status] ?? 'bg-muted text-muted-foreground'}`}>{p.status}</span>
                  <span className="text-xs text-muted-foreground">{TYPE_LABEL[p.type] ?? p.type}</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  {p.user?.name ?? p.user?.phone ?? `User #${p.userId}`}
                  {p.listing?.title && <> · <a href={`/listings/${p.listingId}`} target="_blank" rel="noopener noreferrer" className="hover:underline">{p.listing.title}</a></>}
                </p>
                {p.reference && <p className="text-xs font-mono text-muted-foreground/70">Réf: {p.reference}</p>}
                {p.provider && <p className="text-xs text-muted-foreground/70">Via {p.provider}</p>}
              </div>
              <div className="flex flex-col items-end gap-2 shrink-0">
                <p className="text-xs text-muted-foreground">{new Date(p.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })}</p>
                {p.status === 'completed' && (
                  <button
                    onClick={() => setRefundDialog({ open: true, payment: p })}
                    className="text-xs px-2.5 py-1 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 transition-colors font-medium"
                  >
                    Rembourser
                  </button>
                )}
                {p.status === 'refunded' && (
                  <span className="text-xs text-purple-600 font-medium">Remboursé</span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {pages > 1 && (
        <div className="flex gap-2 items-center justify-center pt-2">
          <button disabled={page <= 1} onClick={() => setPage(p => p - 1)} className="text-sm px-3 py-1.5 rounded-lg border border-border hover:bg-muted disabled:opacity-40">←</button>
          <span className="text-sm text-muted-foreground">Page {page} / {pages}</span>
          <button disabled={page >= pages} onClick={() => setPage(p => p + 1)} className="text-sm px-3 py-1.5 rounded-lg border border-border hover:bg-muted disabled:opacity-40">→</button>
        </div>
      )}

      {/* Refund confirmation dialog */}
      <Dialog open={refundDialog.open} onOpenChange={open => { if (!refunding) setRefundDialog(d => ({ ...d, open })); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Confirmer le remboursement</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Êtes-vous sûr de vouloir rembourser ce paiement de{' '}
            <span className="font-semibold text-foreground">{refundDialog.payment ? fmtMoney(refundDialog.payment.amount) : ''}</span> ?
            {refundDialog.payment?.type !== 'listing_fee' && (
              <span className="block mt-1 text-xs">Le boost associé sera désactivé.</span>
            )}
            {refundDialog.payment?.type === 'listing_fee' && (
              <span className="block mt-1 text-xs">L'annonce associée sera désactivée.</span>
            )}
          </p>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setRefundDialog({ open: false, payment: null })} disabled={refunding}>
              Annuler
            </Button>
            <Button variant="destructive" onClick={handleRefund} disabled={refunding}>
              {refunding ? <><Loader2 className="w-4 h-4 animate-spin mr-1" />Remboursement…</> : 'Confirmer le remboursement'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function BroadcastPanel() {
  const { toast } = useToast();
  const token = typeof localStorage !== 'undefined' ? (localStorage.getItem('automoto_token') ?? '') : '';
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [url, setUrl] = useState('');
  const [sending, setSending] = useState(false);

  const handleSend = async () => {
    if (!title.trim() || !body.trim()) {
      toast({ title: 'Titre et message requis', variant: 'destructive' }); return;
    }
    if (!confirm(`Envoyer cette notification à TOUS les utilisateurs ?\n\n"${title}"\n${body}`)) return;
    setSending(true);
    try {
      const res = await fetch('/api/admin/broadcast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ title: title.trim(), body: body.trim(), url: url.trim() || undefined }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Erreur');
      toast({ title: `✓ Notification envoyée à ${data.sent} utilisateurs` });
      setTitle(''); setBody(''); setUrl('');
    } catch (e: any) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold mb-1">Notification broadcast</h2>
        <p className="text-sm text-muted-foreground">Envoyer une notification in-app à tous les utilisateurs actifs de la plateforme.</p>
      </div>
      <div className="bg-card border border-border rounded-2xl p-6 space-y-4 max-w-lg">
        <div className="space-y-1.5">
          <label className="text-sm font-medium">Titre *</label>
          <input
            className="w-full h-10 px-3 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
            value={title} onChange={e => setTitle(e.target.value)} placeholder="Ex : Nouvelle fonctionnalité disponible !" maxLength={120}
          />
        </div>
        <div className="space-y-1.5">
          <label className="text-sm font-medium">Message *</label>
          <textarea
            className="w-full h-24 px-3 py-2 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 resize-none"
            value={body} onChange={e => setBody(e.target.value)} placeholder="Corps de la notification…" maxLength={500}
          />
        </div>
        <div className="space-y-1.5">
          <label className="text-sm font-medium text-muted-foreground">URL de redirection (optionnel)</label>
          <input
            className="w-full h-10 px-3 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
            value={url} onChange={e => setUrl(e.target.value)} placeholder="/listings ou /account"
          />
        </div>
        <div className="flex items-center gap-3 pt-1">
          <Button onClick={handleSend} disabled={sending || !title.trim() || !body.trim()} className="gap-2">
            {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            {sending ? 'Envoi en cours…' : 'Envoyer à tous'}
          </Button>
          <p className="text-xs text-muted-foreground">⚠ Action irréversible — tous les utilisateurs seront notifiés.</p>
        </div>
      </div>
    </div>
  );
}

// ── Dev Tools Panel ───────────────────────────────────────────────────────────
// Task #43 — Give admins a one-tap button to trigger the availability check in dev.
// Calls POST /admin/dev/trigger-availability-check which runs one full cycle of
// the background availability checker immediately, without waiting for the
// 1-hour scheduler. Useful for verifying push/SMS delivery on real devices.
function DevToolsPanel() {
  const { toast } = useToast();
  const token = typeof localStorage !== 'undefined' ? (localStorage.getItem('automoto_token') ?? '') : '';
  const [running, setRunning] = useState(false);

  const triggerAvailabilityCheck = async () => {
    if (!confirm('Lancer une vérification de disponibilité immédiate ?\n\nCela enverra des notifications push/SMS aux vendeurs dont les annonces sont en ligne depuis plus de 7 jours sans confirmation récente.')) return;
    setRunning(true);
    try {
      const res = await fetch('/api/admin/dev/trigger-availability-check', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Erreur');
      toast({ title: '✓ Vérification de disponibilité lancée', description: data.message });
    } catch (e: any) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold mb-1">Outils de développement</h2>
        <p className="text-sm text-muted-foreground">Actions réservées aux administrateurs pour tester les flux en arrière-plan sans attendre le planificateur automatique.</p>
      </div>

      <div className="bg-card border border-border rounded-2xl p-6 space-y-4 max-w-lg">
        <div className="flex items-start gap-4">
          <div className="w-10 h-10 rounded-xl bg-orange-100 dark:bg-orange-900/30 flex items-center justify-center flex-shrink-0">
            <RefreshCw className="w-5 h-5 text-orange-600 dark:text-orange-400" />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="font-semibold text-sm">Vérification de disponibilité</h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Lance immédiatement un cycle du vérificateur de disponibilité des annonces.
              En production, ce job tourne toutes les heures et envoie une notification in-app + push
              aux vendeurs dont l'annonce est en ligne depuis plus de 7 jours sans confirmation.
            </p>
          </div>
        </div>
        <button
          onClick={triggerAvailabilityCheck}
          disabled={running}
          className="w-full flex items-center justify-center gap-2 h-10 rounded-lg bg-orange-500 hover:bg-orange-600 disabled:opacity-60 text-white text-sm font-medium transition-colors"
        >
          {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
          {running ? 'Vérification en cours…' : 'Lancer la vérification maintenant'}
        </button>
        <p className="text-xs text-muted-foreground/70">⚠ N'envoie des notifications qu'aux annonces éligibles (en ligne depuis &gt; 7 jours, pas déjà vérifiées dans les 7 derniers jours).</p>
      </div>
    </div>
  );
}

// ── Announcement Panel ────────────────────────────────────────────────────────
function AnnouncementPanel() {
  const { toast } = useToast();
  const token = typeof localStorage !== 'undefined' ? (localStorage.getItem('automoto_token') ?? '') : '';
  const [message, setMessage] = useState('');
  const [type, setType] = useState<'info' | 'warning' | 'success'>('info');
  const [expiresAt, setExpiresAt] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const { data: current, refetch } = useQuery<{
    id: number; message: string; type: string; isActive: boolean; createdAt: string; expiresAt: string | null;
  } | null>({
    queryKey: ['/api/admin/announcement'],
    queryFn: async () => {
      const r = await fetch('/api/admin/announcement');
      if (!r.ok) return null;
      return r.json();
    },
    staleTime: 30_000,
  });

  const handlePublish = async () => {
    if (!message.trim()) {
      toast({ title: 'Message requis', variant: 'destructive' }); return;
    }
    setSaving(true);
    try {
      const res = await fetch('/api/admin/announcement', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ message: message.trim(), type, expiresAt: expiresAt || undefined }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Erreur');
      toast({ title: '✓ Annonce publiée', description: 'Elle est maintenant visible sur le site.' });
      setMessage(''); setExpiresAt('');
      refetch();
    } catch (e: any) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!current) return;
    if (!confirm('Supprimer l\'annonce en cours ?')) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/admin/announcement/${current.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Erreur');
      toast({ title: 'Annonce désactivée' });
      refetch();
    } catch (e: any) {
      toast({ title: 'Erreur', description: e.message, variant: 'destructive' });
    } finally {
      setDeleting(false);
    }
  };

  const TYPE_LABELS = { info: 'Info', warning: 'Avertissement', success: 'Succès' };
  const TYPE_PREVIEW_CLASS: Record<string, string> = {
    info: 'bg-blue-600 text-white',
    warning: 'bg-yellow-500 text-black',
    success: 'bg-green-600 text-white',
  };

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h2 className="text-xl font-bold mb-1">Annonce globale</h2>
        <p className="text-sm text-muted-foreground">Publiez une bannière visible par tous les visiteurs du site.</p>
      </div>

      {/* Current active announcement */}
      {current && (
        <div className="bg-card border border-border rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">Annonce active</h3>
            <button
              onClick={handleDelete}
              disabled={deleting}
              className="flex items-center gap-1.5 text-xs text-destructive hover:text-destructive/80 disabled:opacity-50 transition-colors"
            >
              {deleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <XCircle className="w-3.5 h-3.5" />}
              Supprimer l'annonce actuelle
            </button>
          </div>
          <div className={`rounded-lg px-4 py-2.5 text-sm font-medium flex items-center justify-between ${TYPE_PREVIEW_CLASS[current.type] ?? 'bg-blue-600 text-white'}`}>
            <span>{current.message}</span>
          </div>
          <div className="flex gap-4 text-xs text-muted-foreground">
            <span>Type : <span className="font-medium">{TYPE_LABELS[current.type as keyof typeof TYPE_LABELS] ?? current.type}</span></span>
            <span>Créée le {new Date(current.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
            {current.expiresAt && <span>Expire le {new Date(current.expiresAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })}</span>}
          </div>
        </div>
      )}

      {/* Publish form */}
      <div className="bg-card border border-border rounded-2xl p-6 space-y-4">
        <h3 className="text-sm font-semibold">{current ? 'Remplacer l\'annonce' : 'Nouvelle annonce'}</h3>

        <div className="space-y-1.5">
          <label className="text-sm font-medium">Message * <span className="text-muted-foreground font-normal text-xs">({message.length}/200)</span></label>
          <textarea
            className="w-full h-20 px-3 py-2 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 resize-none"
            value={message}
            onChange={e => setMessage(e.target.value.slice(0, 200))}
            placeholder="Ex : Le site sera en maintenance ce soir de 22h à minuit."
            maxLength={200}
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-sm font-medium">Type</label>
          <div className="flex gap-2 flex-wrap">
            {(['info', 'warning', 'success'] as const).map(t => (
              <button
                key={t}
                type="button"
                onClick={() => setType(t)}
                className={`px-4 py-2 rounded-lg text-sm font-medium border transition-colors ${
                  type === t
                    ? TYPE_PREVIEW_CLASS[t] + ' border-transparent'
                    : 'border-border text-muted-foreground hover:text-foreground'
                }`}
              >
                {TYPE_LABELS[t]}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-sm font-medium text-muted-foreground">Date d'expiration <span className="font-normal">(optionnel)</span></label>
          <input
            type="datetime-local"
            value={expiresAt}
            onChange={e => setExpiresAt(e.target.value)}
            className="h-10 px-3 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </div>

        {/* Preview */}
        {message.trim() && (
          <div>
            <p className="text-xs text-muted-foreground mb-1.5">Aperçu :</p>
            <div className={`rounded-lg px-4 py-2.5 text-sm font-medium flex items-center justify-between ${TYPE_PREVIEW_CLASS[type]}`}>
              <span>{message}</span>
              <XCircle className="w-4 h-4 ml-3 opacity-70 flex-shrink-0" />
            </div>
          </div>
        )}

        <div className="flex gap-3 pt-1">
          <Button onClick={handlePublish} disabled={saving || !message.trim()} className="gap-2">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Bell className="w-4 h-4" />}
            {saving ? 'Publication…' : 'Publier l\'annonce'}
          </Button>
          {current && (
            <Button variant="outline" onClick={handleDelete} disabled={deleting} className="gap-2 text-destructive hover:text-destructive border-destructive/30 hover:bg-destructive/5">
              {deleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <XCircle className="w-4 h-4" />}
              Supprimer l'annonce actuelle
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

function DealerReviewsPanel() {
  const { toast } = useToast();
  const token = typeof localStorage !== 'undefined' ? (localStorage.getItem('automoto_token') ?? '') : '';
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [deleting, setDeleting] = useState<number | null>(null);

  React.useEffect(() => {
    const t = setTimeout(() => { setDebouncedSearch(search); setPage(1); }, 350);
    return () => clearTimeout(t);
  }, [search]);

  const { data, isLoading, refetch } = useQuery<{ items: any[]; total: number; page: number; limit: number }>({
    queryKey: ['/api/admin/dealer-reviews', debouncedSearch, page],
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(page), limit: '20' });
      if (debouncedSearch) params.set('search', debouncedSearch);
      const r = await fetch(`/api/admin/dealer-reviews?${params}`, { headers: { Authorization: `Bearer ${token}` } });
      if (!r.ok) throw new Error('Erreur');
      return r.json();
    },
    staleTime: 30_000,
  });

  const reviews: any[] = data?.items ?? [];
  const total = data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / 20));

  const handleDelete = async (reviewId: number) => {
    if (!confirm('Supprimer cet avis ?')) return;
    setDeleting(reviewId);
    try {
      const r = await fetch(`/api/admin/dealer-reviews/${reviewId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!r.ok) throw new Error('Erreur');
      toast({ title: 'Avis supprimé' });
      refetch();
    } catch {
      toast({ title: 'Erreur', description: 'Impossible de supprimer', variant: 'destructive' });
    } finally {
      setDeleting(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-lg font-bold mb-0.5">Avis concessionnaires</h2>
          <p className="text-sm text-muted-foreground">{total.toLocaleString('fr-FR')} avis au total</p>
        </div>
        <input
          type="text"
          placeholder="Rechercher par concessionnaire ou auteur…"
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="h-9 px-3 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 min-w-[240px]"
        />
      </div>

      {isLoading ? (
        <div className="flex justify-center py-10"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
      ) : reviews.length === 0 ? (
        <div className="py-16 text-center text-muted-foreground text-sm">Aucun avis trouvé.</div>
      ) : (
        <div className="space-y-2">
          {reviews.map((rev: any) => (
            <div key={rev.id} className="flex items-start gap-3 p-4 bg-card border border-border rounded-xl">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap mb-1">
                  <span className="font-medium text-sm">{rev.userName}</span>
                  <span className="text-muted-foreground text-xs">→</span>
                  <a href={`/dealers/${rev.dealerId}/storefront`} target="_blank" rel="noopener noreferrer"
                    className="text-xs text-accent hover:underline font-medium">{rev.dealerName}</a>
                  <span className="flex items-center gap-0.5 text-amber-500">
                    {Array.from({ length: 5 }, (_, i) => (
                      <Star key={i} className={`w-3 h-3 ${i < rev.rating ? 'fill-amber-400' : 'fill-muted stroke-muted-foreground'}`} />
                    ))}
                    <span className="text-xs text-muted-foreground ml-1">{rev.rating}/5</span>
                  </span>
                  <span className="text-[10px] text-muted-foreground ml-auto">
                    {new Date(rev.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })}
                  </span>
                </div>
                {rev.comment && (
                  <p className="text-sm text-muted-foreground leading-relaxed line-clamp-3">{rev.comment}</p>
                )}
              </div>
              <button
                type="button"
                title="Supprimer cet avis"
                onClick={() => handleDelete(rev.id)}
                disabled={deleting === rev.id}
                className="flex-shrink-0 p-2 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors disabled:opacity-50"
              >
                {deleting === rev.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
              </button>
            </div>
          ))}
        </div>
      )}

      {pages > 1 && (
        <div className="flex items-center justify-center gap-2 pt-2">
          <button disabled={page <= 1} onClick={() => setPage(p => p - 1)}
            className="w-8 h-8 flex items-center justify-center rounded-lg border border-border bg-card hover:bg-muted disabled:opacity-40 text-sm">‹</button>
          <span className="text-sm text-muted-foreground">{page} / {pages}</span>
          <button disabled={page >= pages} onClick={() => setPage(p => p + 1)}
            className="w-8 h-8 flex items-center justify-center rounded-lg border border-border bg-card hover:bg-muted disabled:opacity-40 text-sm">›</button>
        </div>
      )}
    </div>
  );
}

// ── Auctions Admin Panel ──────────────────────────────────────────────────────
function AuctionsAdminPanel() {
  const { toast } = useToast();
  const token = typeof localStorage !== 'undefined' ? (localStorage.getItem('automoto_token') ?? '') : '';
  const [auctions, setAuctions] = React.useState<any[]>([]);
  const [loading, setLoading] = React.useState(true);

  const fetchAuctions = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/auctions', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setAuctions(Array.isArray(data) ? data : data.auctions ?? []);
      }
    } catch {}
    setLoading(false);
  };

  React.useEffect(() => { fetchAuctions(); }, []);

  const cancelAuction = async (id: number) => {
    const res = await fetch(`/api/auctions/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      toast({ title: 'Enchère annulée' });
      fetchAuctions();
    } else {
      toast({ title: 'Erreur', description: "Impossible d'annuler.", variant: 'destructive' });
    }
  };

  const endAuction = async (id: number) => {
    const res = await fetch(`/api/admin/auctions/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ status: 'ended' }),
    });
    if (res.ok) {
      toast({ title: 'Enchère terminée' });
      fetchAuctions();
    } else {
      toast({ title: 'Erreur', description: 'Impossible de terminer.', variant: 'destructive' });
    }
  };

  const statusBadge = (status: string) => {
    switch (status) {
      case 'live':      return <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700">En direct</span>;
      case 'scheduled': return <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-yellow-100 text-yellow-700">Planifiée</span>;
      case 'draft':     return <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-yellow-100 text-yellow-700">Brouillon</span>;
      case 'ended':     return <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-600">Terminée</span>;
      case 'cancelled': return <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-600">Annulée</span>;
      default:          return <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-600">{status}</span>;
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold">Gestion des enchères</h2>
        <button onClick={fetchAuctions} className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors">
          <RefreshCw className="w-3.5 h-3.5" />Actualiser
        </button>
      </div>
      {auctions.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground text-sm">Aucune enchère trouvée.</div>
      ) : (
        <div className="rounded-xl border border-border overflow-hidden overflow-x-auto">
          <table className="w-full text-sm min-w-[700px]">
            <thead className="bg-muted/50">
              <tr>
                <th className="text-left px-4 py-3 font-medium">ID</th>
                <th className="text-left px-4 py-3 font-medium">Annonce</th>
                <th className="text-left px-4 py-3 font-medium">Vendeur</th>
                <th className="text-left px-4 py-3 font-medium">Statut</th>
                <th className="text-right px-4 py-3 font-medium">Enchère actuelle</th>
                <th className="text-right px-4 py-3 font-medium">Offres</th>
                <th className="text-left px-4 py-3 font-medium">Fin</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {auctions.map((a: any) => (
                <tr key={a.id} className="hover:bg-muted/30 transition-colors">
                  <td className="px-4 py-3 font-mono text-xs text-muted-foreground">#{a.id}</td>
                  <td className="px-4 py-3">
                    <span className="font-medium line-clamp-1">{a.listing?.title ?? `Annonce #${a.listingId}`}</span>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground text-xs">
                    {a.seller?.name ?? a.listing?.user?.name ?? '—'}
                  </td>
                  <td className="px-4 py-3">{statusBadge(a.status)}</td>
                  <td className="px-4 py-3 text-right tabular-nums font-semibold">
                    {a.currentBid ? `${Number(a.currentBid).toLocaleString('fr-FR')} FCFA` : '—'}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{a.bidCount ?? 0}</td>
                  <td className="px-4 py-3 text-muted-foreground text-xs">
                    {a.endsAt ? new Date(a.endsAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—'}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2 justify-end">
                      {a.status !== 'ended' && a.status !== 'cancelled' && (
                        <button
                          onClick={() => cancelAuction(a.id)}
                          className="text-xs px-2 py-1 rounded-lg border border-red-200 bg-red-50 text-red-600 hover:bg-red-100 transition-colors"
                        >
                          Annuler
                        </button>
                      )}
                      {a.status === 'live' && (
                        <button
                          onClick={() => endAuction(a.id)}
                          className="text-xs px-2 py-1 rounded-lg border border-orange-200 bg-orange-50 text-orange-600 hover:bg-orange-100 transition-colors"
                        >
                          Terminer
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ── Discount Campaigns Panel ──────────────────────────────────────────────────
function DiscountCampaignsPanel() {
  const { toast } = useToast();
  const token = typeof localStorage !== 'undefined' ? (localStorage.getItem('automoto_token') ?? '') : '';
  const queryClient = useQueryClient();

  type Campaign = {
    id: number;
    code: string;
    type: string;
    discountPct: number;
    startsAt: string;
    endsAt: string;
    isActive: boolean;
    createdAt: string;
  };

  const { data: campaigns = [], isLoading } = useQuery<Campaign[]>({
    queryKey: ['/api/admin/campaigns'],
    queryFn: async () => {
      const r = await fetch('/api/admin/campaigns', { headers: { Authorization: `Bearer ${token}` } });
      if (!r.ok) throw new Error('Erreur chargement campagnes');
      return r.json();
    },
  });

  const [form, setForm] = useState({ code: '', discountPct: '20', endsAt: '' });
  const [submitting, setSubmitting] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.code.trim() || !form.endsAt) {
      toast({ title: 'Champs requis', description: 'Code et date de fin sont obligatoires.', variant: 'destructive' });
      return;
    }
    setSubmitting(true);
    try {
      const r = await fetch('/api/admin/campaigns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          code: form.code.trim().toUpperCase(),
          discountPct: Number(form.discountPct),
          endsAt: new Date(form.endsAt).toISOString(),
          type: 'renewal',
        }),
      });
      if (!r.ok) {
        const err = await r.json();
        throw new Error(err.error ?? 'Erreur création');
      }
      toast({ title: 'Campagne créée !' });
      setForm({ code: '', discountPct: '20', endsAt: '' });
      queryClient.invalidateQueries({ queryKey: ['/api/admin/campaigns'] });
    } catch (err: any) {
      toast({ title: 'Erreur', description: err.message, variant: 'destructive' });
    } finally {
      setSubmitting(false);
    }
  };

  const toggleActive = async (campaign: Campaign) => {
    try {
      const r = await fetch(`/api/admin/campaigns/${campaign.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ isActive: !campaign.isActive }),
      });
      if (!r.ok) throw new Error('Erreur mise à jour');
      queryClient.invalidateQueries({ queryKey: ['/api/admin/campaigns'] });
    } catch (err: any) {
      toast({ title: 'Erreur', description: err.message, variant: 'destructive' });
    }
  };

  const deleteCampaign = async (id: number) => {
    if (!confirm('Supprimer cette campagne ?')) return;
    try {
      const r = await fetch(`/api/admin/campaigns/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!r.ok) throw new Error('Erreur suppression');
      toast({ title: 'Campagne supprimée' });
      queryClient.invalidateQueries({ queryKey: ['/api/admin/campaigns'] });
    } catch (err: any) {
      toast({ title: 'Erreur', description: err.message, variant: 'destructive' });
    }
  };

  const getCampaignStatus = (c: Campaign): { label: string; color: string } => {
    const now = Date.now();
    const ends = new Date(c.endsAt).getTime();
    if (!c.isActive) return { label: 'Inactif', color: 'bg-gray-100 text-gray-600' };
    if (ends < now) return { label: 'Expiré', color: 'bg-red-100 text-red-700' };
    return { label: 'Actif', color: 'bg-green-100 text-green-700' };
  };

  const getDaysLeft = (endsAt: string): number => {
    const diff = new Date(endsAt).getTime() - Date.now();
    return Math.max(0, Math.ceil(diff / (1000 * 60 * 60 * 24)));
  };

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-xl font-bold mb-1">Campagnes de remise</h2>
        <p className="text-sm text-muted-foreground">Gérez les remises temporaires sur les renouvellements d'annonces.</p>
      </div>

      {/* Create form */}
      <form onSubmit={handleCreate} className="rounded-xl border border-border bg-card p-6 space-y-4">
        <h3 className="font-semibold text-base">Nouvelle campagne</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="space-y-1">
            <label className="text-sm font-medium">Code</label>
            <input
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm uppercase"
              placeholder="EX: PROMO20"
              value={form.code}
              onChange={e => setForm(f => ({ ...f, code: e.target.value.toUpperCase() }))}
            />
          </div>
          <div className="space-y-1">
            <label className="text-sm font-medium">Remise (%)</label>
            <input
              type="number"
              min={1}
              max={100}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
              value={form.discountPct}
              onChange={e => setForm(f => ({ ...f, discountPct: e.target.value }))}
            />
          </div>
          <div className="space-y-1">
            <label className="text-sm font-medium">Date de fin</label>
            <input
              type="datetime-local"
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
              value={form.endsAt}
              onChange={e => setForm(f => ({ ...f, endsAt: e.target.value }))}
            />
          </div>
        </div>
        <div className="flex justify-end">
          <Button type="submit" disabled={submitting} size="sm">
            {submitting ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Zap className="w-4 h-4 mr-2" />}
            Créer la campagne
          </Button>
        </div>
      </form>

      {/* Campaigns table */}
      {isLoading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
        </div>
      ) : campaigns.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground text-sm">Aucune campagne créée.</div>
      ) : (
        <div className="rounded-xl border border-border overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-muted/50">
              <tr>
                <th className="text-left px-4 py-3 font-medium">Code</th>
                <th className="text-left px-4 py-3 font-medium">Remise</th>
                <th className="text-left px-4 py-3 font-medium">Début</th>
                <th className="text-left px-4 py-3 font-medium">Fin</th>
                <th className="text-left px-4 py-3 font-medium">Statut</th>
                <th className="text-left px-4 py-3 font-medium">Expiration</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {campaigns.map(c => {
                const status = getCampaignStatus(c);
                const isExpired = new Date(c.endsAt).getTime() < Date.now();
                const daysLeft = getDaysLeft(c.endsAt);
                return (
                  <tr key={c.id} className="hover:bg-muted/30 transition-colors">
                    <td className="px-4 py-3 font-mono font-bold tracking-wide">{c.code}</td>
                    <td className="px-4 py-3 text-green-700 font-semibold">-{c.discountPct}%</td>
                    <td className="px-4 py-3 text-muted-foreground">{new Date(c.startsAt).toLocaleDateString('fr-FR')}</td>
                    <td className="px-4 py-3 text-muted-foreground">{new Date(c.endsAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${status.color}`}>
                        {status.label}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground text-xs">
                      {c.isActive && !isExpired ? (
                        <span className="text-orange-600 font-medium">Expire dans {daysLeft} j</span>
                      ) : isExpired ? (
                        <span className="text-red-500">Expiré</span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2 justify-end">
                        <button
                          onClick={() => toggleActive(c)}
                          title={c.isActive ? 'Désactiver' : 'Activer'}
                          className={`p-1.5 rounded-lg border transition-colors ${c.isActive ? 'border-green-300 bg-green-50 text-green-700 hover:bg-green-100' : 'border-gray-300 bg-gray-50 text-gray-500 hover:bg-gray-100'}`}
                        >
                          <Power className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => deleteCampaign(c.id)}
                          title="Supprimer"
                          className="p-1.5 rounded-lg border border-red-200 bg-red-50 text-red-600 hover:bg-red-100 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
