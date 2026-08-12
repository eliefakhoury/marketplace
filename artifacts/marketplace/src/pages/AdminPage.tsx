import React, { useState, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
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
  customFetch,
} from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import {
  Shield, Flag, Ban, CheckCircle, XCircle, User, AlertTriangle, ShieldAlert,
  Zap, Star, TrendingUp, Clock, CheckCircle2, ImagePlus, Loader2, Paintbrush, Building2, Wrench, MapPin, Handshake, Power, DollarSign, FileText, Send,
} from 'lucide-react';

type ReportStatus = 'pending' | 'reviewed' | 'dismissed';
type AdminTab = 'boosts' | 'reports' | 'appearance' | 'dealers' | 'services' | 'conciergerie' | 'users' | 'verification';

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
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-sm">{u.name ?? <span className="text-muted-foreground italic">Sans nom</span>}</span>
                    {isCg && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-orange-100 text-orange-700 flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3" />Carte grise illisible
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground font-mono">{u.phone}</p>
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
function UsersPanel() {
  const { toast } = useToast();
  const [search, setSearch] = useState('');
  const [filterMismatch, setFilterMismatch] = useState(false);
  const { data, refetch } = useAdminGetUsers({ search: search || undefined, limit: 50 } as any);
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
          Nom non vérifié seulement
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
                    {u.isBanned && <Badge variant="destructive" className="text-[10px]">Suspendu</Badge>}
                    {mismatch && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-red-100 text-red-700 flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3" />Nom non vérifié
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground font-mono">{u.phone}</p>
                  {mismatch && u.phoneRegisteredName && (
                    <p className="text-xs text-red-600">
                      Nom dans le registre : <span className="font-medium">«&nbsp;{u.phoneRegisteredName}&nbsp;»</span>
                    </p>
                  )}
                  <p className="text-xs text-muted-foreground">
                    Inscrit le {new Date(u.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}
                  </p>
                </div>
                <div className="flex items-center gap-2">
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

// ── Page ──────────────────────────────────────────────────────────────────────
export default function AdminPage() {
  const { user, isAuthenticated } = useAuth();
  const [, setLocation] = useLocation();
  const [tab, setTab] = useState<AdminTab>('boosts');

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
      </div>

      {tab === 'boosts'       && <BoostsPanel />}
      {tab === 'reports'      && <ReportsPanel />}
      {tab === 'appearance'   && <AppearancePanel />}
      {tab === 'dealers'      && <DealersPanel />}
      {tab === 'services'     && <ServicesPanel />}
      {tab === 'conciergerie' && <ConciergeriePanel />}
      {tab === 'users'        && <UsersPanel />}
      {tab === 'verification' && <VerificationReviewPanel />}
    </div>
  );
}
