import React, { useState, useRef, useEffect } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useLocation } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import {
  useGetMyDealer,
  useUpdateDealer,
  useGetDealerStats,
  useGetListingFees,
  useAdminUpdateListingFees,
  useAdminStartPromo,
  useAdminEndPromo,
} from '@workspace/api-client-react';
import {
  ChevronLeft, Camera, Loader2, Building2, MapPin, Phone, Mail, FileText,
  ExternalLink, Settings2, Zap, ZapOff, Tag, TrendingDown, RotateCcw,
  CheckCircle, Clock, Eye, BarChart2, Edit2, Check, X,
} from 'lucide-react';

// ── Helpers ───────────────────────────────────────────────────────────────────

function formatXof(n: number) {
  return new Intl.NumberFormat('fr-FR').format(n) + ' FCFA';
}

async function uploadImage(file: File, token: string | null): Promise<string> {
  const urlRes = await fetch('/api/storage/uploads/request-url', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ name: file.name, size: file.size, contentType: file.type }),
  });
  if (!urlRes.ok) throw new Error('upload-url');
  const { uploadURL, objectPath } = await urlRes.json();
  const putRes = await fetch(uploadURL, { method: 'PUT', body: file, headers: { 'Content-Type': file.type } });
  if (!putRes.ok) throw new Error('put');
  return `/api/storage${objectPath}`;
}

// ── Logo uploader ─────────────────────────────────────────────────────────────

function LogoUploader({
  dealerId,
  logoUrl,
  name,
}: {
  dealerId: number;
  logoUrl?: string | null;
  name: string;
}) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const update = useUpdateDealer();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const initials = name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast({ title: 'Fichier invalide', description: 'Sélectionnez une image.', variant: 'destructive' });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast({ title: 'Fichier trop grand', description: 'La photo doit faire moins de 5 Mo.', variant: 'destructive' });
      return;
    }
    setUploading(true);
    try {
      const token = localStorage.getItem('automoto_token');
      const url = await uploadImage(file, token);
      await update.mutateAsync({ dealerId, data: { logoUrl: url } });
      await qc.invalidateQueries({ queryKey: ['getMyDealer'] });
      toast({ title: 'Logo mis à jour ✓' });
    } catch {
      toast({ title: 'Erreur', description: 'Impossible de mettre à jour le logo.', variant: 'destructive' });
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <div className="relative group flex-shrink-0">
      <div className="w-24 h-24 rounded-2xl border-4 border-white shadow-lg bg-primary overflow-hidden flex items-center justify-center text-primary-foreground font-bold text-2xl">
        {logoUrl
          ? <img src={logoUrl} alt="Logo" className="w-full h-full object-cover" />
          : initials}
      </div>
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={uploading}
        aria-label="Changer le logo"
        className="absolute inset-0 rounded-2xl flex items-center justify-center bg-black/50 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity disabled:cursor-not-allowed focus:outline-none"
      >
        {uploading
          ? <Loader2 className="w-6 h-6 text-white animate-spin" />
          : <Camera className="w-6 h-6 text-white" />}
      </button>
      <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={handleFile} />
    </div>
  );
}

// ── Cover uploader ────────────────────────────────────────────────────────────

function CoverUploader({
  dealerId,
  coverUrl,
}: {
  dealerId: number;
  coverUrl?: string | null;
}) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const update = useUpdateDealer();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast({ title: 'Fichier invalide', description: 'Sélectionnez une image.', variant: 'destructive' });
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast({ title: 'Fichier trop grand', description: 'La photo doit faire moins de 10 Mo.', variant: 'destructive' });
      return;
    }
    setUploading(true);
    try {
      const token = localStorage.getItem('automoto_token');
      const url = await uploadImage(file, token);
      await update.mutateAsync({ dealerId, data: { coverUrl: url } });
      await qc.invalidateQueries({ queryKey: ['getMyDealer'] });
      toast({ title: 'Photo de couverture mise à jour ✓' });
    } catch {
      toast({ title: 'Erreur', description: 'Impossible de mettre à jour la couverture.', variant: 'destructive' });
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <div className="relative group h-44 sm:h-56 bg-gradient-to-br from-slate-700 to-slate-900 overflow-hidden">
      {coverUrl && (
        <img src={coverUrl} alt="Couverture" className="w-full h-full object-cover" />
      )}
      {/* Overlay */}
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={uploading}
        aria-label="Changer la photo de couverture"
        className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/40 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity disabled:cursor-not-allowed focus:outline-none"
      >
        {uploading
          ? <Loader2 className="w-7 h-7 text-white animate-spin" />
          : <>
              <Camera className="w-7 h-7 text-white" />
              <span className="text-white text-sm font-medium">Changer la couverture</span>
            </>}
      </button>
      {/* Always-visible camera badge */}
      {!uploading && (
        <div className="absolute bottom-3 right-3 flex items-center gap-1.5 bg-black/60 text-white text-xs px-3 py-1.5 rounded-full pointer-events-none opacity-70 group-hover:opacity-0 transition-opacity">
          <Camera className="w-3.5 h-3.5" />
          <span>Modifier</span>
        </div>
      )}
      <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={handleFile} />
    </div>
  );
}

// ── Inline editable field ─────────────────────────────────────────────────────

function EditableField({
  label,
  value,
  placeholder,
  multiline = false,
  icon: Icon,
  onSave,
}: {
  label: string;
  value?: string | null;
  placeholder: string;
  multiline?: boolean;
  icon: React.ElementType;
  onSave: (v: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value ?? '');
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();

  // Sync when parent updates
  useEffect(() => { setDraft(value ?? ''); }, [value]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(draft.trim());
      setEditing(false);
    } catch {
      toast({ title: 'Erreur', description: 'Impossible de sauvegarder.', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    setDraft(value ?? '');
    setEditing(false);
  };

  return (
    <div className="group">
      <label className="text-xs font-medium text-muted-foreground mb-1.5 flex items-center gap-1.5">
        <Icon className="w-3.5 h-3.5" />
        {label}
      </label>
      {editing ? (
        <div className="flex gap-2 items-start">
          {multiline ? (
            <Textarea
              value={draft}
              onChange={e => setDraft(e.target.value)}
              placeholder={placeholder}
              rows={3}
              className="text-sm flex-1"
              autoFocus
            />
          ) : (
            <Input
              value={draft}
              onChange={e => setDraft(e.target.value)}
              placeholder={placeholder}
              className="text-sm h-9 flex-1"
              autoFocus
              onKeyDown={e => { if (e.key === 'Enter') handleSave(); if (e.key === 'Escape') handleCancel(); }}
            />
          )}
          <div className="flex gap-1 flex-shrink-0 mt-0.5">
            <button
              onClick={handleSave}
              disabled={saving}
              className="w-8 h-8 rounded-lg bg-accent text-accent-foreground flex items-center justify-center hover:bg-accent/90 disabled:opacity-50 focus:outline-none"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
            </button>
            <button
              onClick={handleCancel}
              disabled={saving}
              className="w-8 h-8 rounded-lg bg-muted text-muted-foreground flex items-center justify-center hover:bg-muted/80 focus:outline-none"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="w-full text-left flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border border-dashed border-border hover:border-accent/50 hover:bg-accent/5 transition-colors group/field focus:outline-none"
        >
          <span className={`text-sm flex-1 truncate ${value ? 'text-foreground' : 'text-muted-foreground italic'}`}>
            {value || placeholder}
          </span>
          <Edit2 className="w-3.5 h-3.5 text-muted-foreground/0 group-hover/field:text-muted-foreground transition-colors flex-shrink-0" />
        </button>
      )}
    </div>
  );
}

// ── Admin: listing fees editor ─────────────────────────────────────────────────

const DURATIONS = [7, 15, 30, 45] as const;

function ListingFeesEditor() {
  const { toast } = useToast();
  const { data: fees = [], refetch } = useGetListingFees();
  const updateFees = useAdminUpdateListingFees();
  const startPromo  = useAdminStartPromo();
  const endPromo    = useAdminEndPromo();
  const [edits, setEdits] = useState<Record<number, number>>({});

  const feeMap: Record<number, { price: number; standard: number | null | undefined }> = {};
  DURATIONS.forEach(d => {
    const row = fees.find((f: any) => f.durationDays === d);
    feeMap[d] = { price: edits[d] ?? row?.priceXof ?? 0, standard: row?.standardPriceXof };
  });

  const promoActive = fees.some((f: any) => f.standardPriceXof != null);

  const handleSave = () => {
    updateFees.mutate(
      { data: { fees: DURATIONS.map(d => ({ durationDays: d, priceXof: feeMap[d].price })) } },
      { onSuccess: () => { toast({ title: 'Tarifs mis à jour ✓' }); setEdits({}); refetch(); },
        onError: () => toast({ title: 'Erreur', variant: 'destructive' }) },
    );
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
            <p className="text-xs text-muted-foreground mt-0.5">Parcourez les véhicules diffusés aux concessionnaires.</p>
          </div>
        </div>
        <Button size="sm" className="gap-1.5 bg-accent text-accent-foreground hover:bg-accent/90 border-transparent flex-shrink-0"
          onClick={() => window.location.assign('/dealer/marketplace')}>
          Voir les annonces
        </Button>
      </div>

      {/* Promo toggle */}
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
          <Button variant="outline" size="sm" className="gap-1.5 border-green-300 text-green-700 hover:bg-green-100 flex-shrink-0"
            onClick={() => endPromo.mutate(undefined, { onSuccess: () => { toast({ title: 'Promo terminée' }); refetch(); }, onError: () => toast({ title: 'Erreur', variant: 'destructive' }) })}
            disabled={isBusy}>
            {endPromo.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <><ZapOff className="w-3.5 h-3.5" />Terminer la promo</>}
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
          <Button size="sm" className="gap-1.5 bg-primary text-primary-foreground flex-shrink-0"
            onClick={() => startPromo.mutate(undefined, { onSuccess: () => { toast({ title: '🎉 Promo activée' }); refetch(); }, onError: () => toast({ title: 'Erreur', variant: 'destructive' }) })}
            disabled={isBusy}>
            {startPromo.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <><Zap className="w-3.5 h-3.5" />Lancer une promo gratuite</>}
          </Button>
        </div>
      )}

      {/* Fee cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {DURATIONS.map(days => {
          const { price, standard } = feeMap[days];
          const isPromo = standard != null;
          return (
            <div key={days} className={`border rounded-xl p-4 space-y-3 transition-colors ${isPromo ? 'bg-green-50/60 border-green-200' : 'bg-muted/40 border-border'}`}>
              <div className="flex items-center justify-between">
                <span className="font-semibold text-sm">{days} jours</span>
                {isPromo && <span className="flex items-center gap-1 text-xs text-green-600 font-medium"><TrendingDown className="w-3 h-3" />Promo</span>}
              </div>
              {isPromo ? (
                <div>
                  <span className="text-lg font-bold text-green-700">Gratuit</span>
                  <span className="ml-2 line-through text-muted-foreground text-xs">{formatXof(standard!)}</span>
                </div>
              ) : (
                <div className="space-y-1">
                  <label className="text-xs text-muted-foreground">Frais (FCFA)</label>
                  <Input type="number" min="0" step="100" value={price}
                    onChange={e => setEdits(prev => ({ ...prev, [days]: parseInt(e.target.value) || 0 }))}
                    className="h-8 text-sm" />
                </div>
              )}
            </div>
          );
        })}
      </div>

      {!promoActive && (
        <div className="flex items-center justify-between pt-2 border-t">
          {Object.keys(edits).length > 0
            ? <p className="text-sm text-muted-foreground">Modifications non enregistrées</p>
            : <span />}
          <div className="flex gap-2">
            {Object.keys(edits).length > 0 && (
              <Button variant="ghost" size="sm" className="gap-1.5" onClick={() => setEdits({})} disabled={isBusy}>
                <RotateCcw className="w-3.5 h-3.5" />Annuler
              </Button>
            )}
            <Button size="sm" onClick={handleSave} disabled={isBusy}
              className="bg-accent text-accent-foreground hover:bg-accent/90 border-transparent">
              {updateFees.isPending ? <><Loader2 className="w-4 h-4 mr-1.5 animate-spin" />Enregistrement…</> : 'Enregistrer les tarifs'}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function DealerDashboardPage() {
  const { user } = useAuth();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const update = useUpdateDealer();
  const qc = useQueryClient();

  const { data: dealer, isLoading } = useGetMyDealer();
  const dealerId = (dealer as any)?.id as number | undefined;
  const { data: stats } = useGetDealerStats(dealerId!, {
    query: { enabled: !!dealerId },
  });

  const isAdmin  = user?.role === 'admin';
  const hasDealer = !!dealer;

  const save = async (field: string, value: string) => {
    if (!dealerId) return;
    await update.mutateAsync(
      { dealerId, data: { [field]: value || null } },
    );
    await qc.invalidateQueries({ queryKey: ['getMyDealer'] });
    toast({ title: 'Profil mis à jour ✓' });
  };

  // Loading state
  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  // Access denied — not a dealer and not admin
  if (!hasDealer && !isAdmin) {
    return (
      <div className="container mx-auto px-4 py-16 text-center">
        <Building2 className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
        <h2 className="text-xl font-semibold mb-2">Accès réservé aux concessionnaires</h2>
        <p className="text-muted-foreground mb-6">Votre compte n'est pas associé à un espace concessionnaire approuvé.</p>
        <Button onClick={() => setLocation('/dealer/register')}>Devenir concessionnaire</Button>
      </div>
    );
  }

  const d = dealer as any;

  return (
    <div className="min-h-screen bg-background">

      {/* ── Top bar ── */}
      <div className="bg-[#040e24] text-white">
        <div className="max-w-[1200px] mx-auto px-4 py-3 flex items-center gap-3">
          <button
            onClick={() => window.history.back()}
            className="p-1.5 rounded-lg hover:bg-white/10 transition-colors focus:outline-none"
            aria-label="Retour"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <div className="flex-1 min-w-0">
            <h1 className="font-semibold text-sm leading-tight">Espace concessionnaire</h1>
            {d?.name && <p className="text-xs text-white/60 truncate">{d.name}</p>}
          </div>
          {d && (
            <a
              href={`/dealers/${dealerId}`}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1.5 text-xs text-white/70 hover:text-white transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Voir ma vitrine
            </a>
          )}
        </div>
      </div>

      <div className="max-w-[1200px] mx-auto pb-16">

        {/* ── Dealer storefront section ── */}
        {hasDealer && (
          <>
            {/* Cover photo */}
            <div className="px-4 sm:px-6 pt-6">
              <CoverUploader dealerId={dealerId!} coverUrl={d?.coverUrl} />
            </div>

            {/* Logo + name row */}
            <div className="px-4 sm:px-6">
              <div className="flex items-end gap-4 -mt-10 mb-6">
                <LogoUploader dealerId={dealerId!} logoUrl={d?.logoUrl} name={d?.name ?? 'C'} />
                <div className="flex-1 min-w-0 pb-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-xl font-bold text-foreground truncate">{d?.name}</h2>
                    {d?.status === 'approved' && (
                      <span className="flex items-center gap-1 text-xs font-medium text-green-700 bg-green-100 px-2 py-0.5 rounded-full">
                        <CheckCircle className="w-3 h-3" />Approuvé
                      </span>
                    )}
                    {d?.status === 'pending' && (
                      <span className="flex items-center gap-1 text-xs font-medium text-yellow-700 bg-yellow-100 px-2 py-0.5 rounded-full">
                        <Clock className="w-3 h-3" />En attente
                      </span>
                    )}
                    {d?.plan === 'premium' && (
                      <span className="text-xs font-semibold text-accent bg-accent/10 px-2 py-0.5 rounded-full">Premium</span>
                    )}
                  </div>
                  {d?.city && (
                    <p className="text-sm text-muted-foreground flex items-center gap-1 mt-0.5">
                      <MapPin className="w-3 h-3" />{d.city}
                    </p>
                  )}
                </div>
              </div>

              {/* ── Stats bar ── */}
              {stats && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
                  {[
                    { label: 'Annonces actives', value: (stats as any).liveListings ?? 0, color: 'text-green-600', bg: 'bg-green-50', icon: CheckCircle },
                    { label: 'En attente', value: (stats as any).pendingListings ?? 0, color: 'text-yellow-600', bg: 'bg-yellow-50', icon: Clock },
                    { label: 'Total annonces', value: (stats as any).totalListings ?? 0, color: 'text-blue-600', bg: 'bg-blue-50', icon: BarChart2 },
                    { label: 'Vues totales', value: (stats as any).totalViews ?? 0, color: 'text-purple-600', bg: 'bg-purple-50', icon: Eye },
                  ].map(({ label, value, color, bg, icon: Icon }) => (
                    <div key={label} className={`${bg} rounded-xl p-3.5`}>
                      <Icon className={`w-4 h-4 ${color} mb-1.5`} />
                      <p className={`text-2xl font-bold ${color}`}>{value.toLocaleString('fr-FR')}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">{label}</p>
                    </div>
                  ))}
                </div>
              )}

              {/* ── Profile editor ── */}
              <div className="bg-card border border-border rounded-2xl overflow-hidden mb-4">
                <div className="px-5 py-4 border-b flex items-center gap-2.5">
                  <Edit2 className="w-4 h-4 text-muted-foreground" />
                  <div>
                    <h3 className="font-semibold text-sm">Informations de la concession</h3>
                    <p className="text-xs text-muted-foreground">Cliquez sur un champ pour le modifier. Les acheteurs voient ces informations sur votre vitrine.</p>
                  </div>
                </div>
                <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <EditableField
                      label="Nom de la concession"
                      value={d?.name}
                      placeholder="Nom de votre concession"
                      icon={Building2}
                      onSave={v => save('name', v)}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <EditableField
                      label="Description"
                      value={d?.description}
                      placeholder="Décrivez votre concession (spécialités, années d'expérience, services…)"
                      multiline
                      icon={FileText}
                      onSave={v => save('description', v)}
                    />
                  </div>
                  <EditableField
                    label="Ville"
                    value={d?.city}
                    placeholder="Ex : Abidjan"
                    icon={MapPin}
                    onSave={v => save('city', v)}
                  />
                  <EditableField
                    label="Adresse"
                    value={d?.address}
                    placeholder="Ex : Rue des Jardins, Zone 4"
                    icon={MapPin}
                    onSave={v => save('address', v)}
                  />
                  <EditableField
                    label="Téléphone"
                    value={d?.phone}
                    placeholder="Ex : +225 07 00 00 00 00"
                    icon={Phone}
                    onSave={v => save('phone', v)}
                  />
                  <EditableField
                    label="Email"
                    value={d?.email}
                    placeholder="Ex : contact@maconcession.ci"
                    icon={Mail}
                    onSave={v => save('email', v)}
                  />
                  <EditableField
                    label="Numéro de licence"
                    value={d?.licenseNumber}
                    placeholder="Numéro de licence professionnelle"
                    icon={FileText}
                    onSave={v => save('licenseNumber', v)}
                  />
                </div>
              </div>

              {/* ── Quick actions ── */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-8">
                <button
                  onClick={() => setLocation('/dealer/marketplace')}
                  className="flex items-center gap-3 bg-accent/5 border border-accent/30 rounded-xl px-4 py-3.5 hover:bg-accent/10 transition-colors text-left focus:outline-none"
                >
                  <div className="w-9 h-9 rounded-full bg-accent/10 flex items-center justify-center flex-shrink-0">
                    <Building2 className="w-5 h-5 text-accent" />
                  </div>
                  <div>
                    <p className="font-semibold text-sm">Place de marché</p>
                    <p className="text-xs text-muted-foreground">Parcourez les véhicules diffusés</p>
                  </div>
                </button>
                <a
                  href={`/dealers/${dealerId}`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-3 bg-muted/40 border border-border rounded-xl px-4 py-3.5 hover:bg-muted/60 transition-colors focus:outline-none"
                >
                  <div className="w-9 h-9 rounded-full bg-muted flex items-center justify-center flex-shrink-0">
                    <ExternalLink className="w-5 h-5 text-muted-foreground" />
                  </div>
                  <div>
                    <p className="font-semibold text-sm">Voir ma vitrine publique</p>
                    <p className="text-xs text-muted-foreground">Ce que les acheteurs voient</p>
                  </div>
                </a>
              </div>
            </div>
          </>
        )}

        {/* ── Admin: listing fees section ── */}
        {isAdmin && (
          <div className={`${hasDealer ? 'px-4 sm:px-6' : 'px-4 sm:px-6 pt-8'}`}>
            <section className="bg-card border border-border rounded-2xl shadow-sm overflow-hidden">
              <div className="px-6 py-4 border-b flex items-center gap-3">
                <Settings2 className="w-5 h-5 text-muted-foreground" />
                <div>
                  <h2 className="font-semibold text-foreground">Tarifs de publication</h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Gérez les frais par durée et lancez des offres promotionnelles.
                  </p>
                </div>
              </div>
              <div className="p-6">
                <ListingFeesEditor />
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
