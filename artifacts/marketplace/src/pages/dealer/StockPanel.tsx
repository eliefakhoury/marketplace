import React, { useMemo, useRef, useState } from 'react';
import { Link } from 'wouter';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { customFetch } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { Plus, Trash2, Pencil, Loader2, Search, Upload, Download, Car, KeyRound, Warehouse, Tag, CheckCircle2, ExternalLink, UserRound, Sparkles, X, ImageIcon, Camera } from 'lucide-react';
import { PHOTO_SLOTS, STANDARD_KINDS, SLOT_IMAGE, SLOT_IMG_V } from '@/lib/photoTemplates';
import { fmtXof, downloadCsv } from './DealerFinanceShared';
import { MAKES, modelsForMake } from '@/data/vehicleData';
import { VEHICLE_OPTIONS } from '@/data/vehicleOptions';

interface StockItem {
  id: number; purpose: 'sale' | 'rental'; plate: string | null; vin: string | null;
  make: string | null; model: string | null; year: number | null; color: string | null;
  condition: 'new' | 'used' | null; mileage: number | null; price: number | null; dailyRate: number | null;
  note: string | null; status: 'in_stock' | 'listed' | 'sold'; listingId: number | null; updatedAt: string;
  ownership: 'dealer' | 'client'; clientName: string | null; clientPhone: string | null; commissionPercent: number | null;
  forecourtFeeWeekly: number | null; feeAccrued?: number; feePaid?: number; feeBalance?: number; feeWeeks?: number;
  expensesTotal: number; expensesCount: number;
  /** JSON-encoded string[] of vehicle option keys */
  features?: string | null;
  /** Branch/location id where this vehicle is held; null = head office */
  branchId?: string | null;
  /** Acquisition cost in XOF */
  purchasePrice?: number | null;
  // ── Rental-specific ──────────────────────────────────────────────────────
  /** "true" | "false" — stored as text in DB */
  withDriver?: string | null;
  /** JSON-encoded string[] of rental amenity keys */
  rentalAmenities?: string | null;
  /** Security deposit in XOF */
  rentalDeposit?: number | null;
  /** Minimum rental duration in days */
  rentalMinDays?: number | null;
  /** JSON-encoded string[] of vehicle photo URLs for the rental fleet */
  rentalImages?: string | null;
}

/** Photo slots for the rental fleet editor — Standard exterior + interior-front + interior-rear */
const RENTAL_PHOTO_SLOT_KINDS = [
  // Exterior walk-around (same as Standard)
  'quarter-front-right', 'profile-right', 'quarter-rear-right', 'rear',
  'quarter-rear-left', 'profile-left', 'front', 'engine',
  // Interior — front seats then rear bench (replaces dashboard + habitacle)
  'interior-front', 'interior-rear',
] as const;

const RENTAL_PHOTO_SLOTS = RENTAL_PHOTO_SLOT_KINDS
  .map(k => PHOTO_SLOTS.find(s => s.kind === k))
  .filter((s): s is (typeof PHOTO_SLOTS)[0] => !!s);

/** Rental amenities the dealer can offer (separate from vehicle equipment options) */
const RENTAL_AMENITIES = [
  { key: 'ac',           label: 'Climatisation' },
  { key: 'gps',          label: 'GPS / Navigation' },
  { key: 'driver',       label: 'Conducteur inclus' },
  { key: 'baby_seat',    label: 'Siège bébé' },
  { key: 'wifi',         label: 'Wi-Fi / Internet' },
  { key: 'bluetooth',    label: 'Bluetooth audio' },
  { key: 'insurance',    label: 'Assurance incluse' },
  { key: 'fuel',         label: 'Carburant inclus' },
  { key: 'unlimited_km', label: 'Kilométrage illimité' },
  { key: 'roadside',     label: 'Assistance routière' },
  { key: 'dash_cam',     label: 'Dashcam' },
  { key: 'roof_rack',    label: 'Galerie / porte-bagages' },
] as const;

const STATUS_LABELS: Record<StockItem['status'], string> = { in_stock: 'En stock', listed: 'En annonce', sold: 'Vendu' };
const STATUS_STYLES: Record<StockItem['status'], string> = {
  in_stock: 'bg-emerald-100 text-emerald-700',
  listed: 'bg-blue-100 text-blue-700',
  sold: 'bg-gray-200 text-gray-600',
};

const emptyForm = () => ({ plate: '', vin: '', make: '', model: '', year: '', color: '', condition: 'used', mileage: '', price: '', dailyRate: '', note: '', ownership: 'dealer', clientName: '', clientPhone: '', commissionPercent: '', forecourtFeeWeekly: '', makeCustom: false, modelCustom: false, branchId: '', purchasePrice: '' });

export default function StockPanel({ dealerId, hasLocation, onNavigateToCompta }: { dealerId: number; hasLocation?: boolean; onNavigateToCompta?: (stockId: number) => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [purpose, setPurpose] = useState<'sale' | 'rental'>('sale');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | StockItem['status']>('all');
  const [ownershipFilter, setOwnershipFilter] = useState<'all' | 'dealer' | 'client'>('all');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState(emptyForm());
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  // Forecourt-fee (frais de parc) dialog
  const [stockFeatures, setStockFeatures] = useState<string[]>([]);
  const toggleStockFeature = (k: string) => setStockFeatures(f => f.includes(k) ? f.filter(x => x !== k) : [...f, k]);
  const [vinStatus, setVinStatus] = useState<'idle' | 'loading' | 'found' | 'notfound'>('idle');
  const vinTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  function handleVinChange(raw: string) {
    setForm(f => ({ ...f, vin: raw }));
    setVinStatus('idle');
    if (vinTimerRef.current) clearTimeout(vinTimerRef.current);
    const cleaned = raw.trim().toUpperCase();
    if (cleaned.length !== 17) return;
    setVinStatus('loading');
    vinTimerRef.current = setTimeout(async () => {
      try {
        const result = await customFetch<any>(`/api/dealers/${dealerId}/stock/decode-vin?vin=${encodeURIComponent(cleaned)}`);
        setForm(f => ({
          ...f,
          make: f.make || result.make || f.make,
          model: f.model || result.model || f.model,
          year: f.year || (result.year ? String(result.year) : f.year),
        }));
        // Also switch makeCustom off if make was filled by a known brand
        setForm(f => ({ ...f, makeCustom: f.makeCustom && !result.make }));
        setVinStatus('found');
      } catch {
        setVinStatus('notfound');
      }
    }, 500);
  }

  const [feeStock, setFeeStock] = useState<StockItem | null>(null);
  const [feeAmount, setFeeAmount] = useState('');
  const [feeDate, setFeeDate] = useState(new Date().toISOString().slice(0, 10));
  const [feeNote, setFeeNote] = useState('');
  const [feeMethod, setFeeMethod] = useState<'cash' | 'mobile_money'>('cash');
  const [feeSaving, setFeeSaving] = useState(false);
  const openFeeDialog = (i: StockItem) => {
    setFeeStock(i);
    setFeeAmount(i.forecourtFeeWeekly != null ? String(i.forecourtFeeWeekly) : '');
    setFeeDate(new Date().toISOString().slice(0, 10));
    setFeeNote('');
    setFeeMethod('cash');
  };

  // ── Branch / franchise data ──────────────────────────────────────────────
  const { data: dealerData } = useQuery<any>({
    queryKey: ['dealer-info-stock', dealerId],
    queryFn: () => customFetch(`/api/dealers/${dealerId}`),
    staleTime: 60_000,
  });
  const branches: { id: string; name: string; city: string }[] = React.useMemo(() => {
    try {
      const raw = dealerData?.branches;
      if (!raw) return [];
      return Array.isArray(raw) ? raw : JSON.parse(raw);
    } catch { return []; }
  }, [dealerData]);
  const hasBranches = branches.length > 0;

  // Current staff member's assigned branch (auto-default when creating stock)
  const { data: staffMe } = useQuery<any>({
    queryKey: ['staff-me-stock', dealerId],
    queryFn: () => customFetch(`/api/dealers/${dealerId}/staff/me`),
    staleTime: 120_000,
  });
  const myBranchId: string | null = staffMe?.branch ?? null;

  const branchLabel = (id: string | null | undefined): string => {
    if (!id || id === '__main__') return 'Siège principal';
    return branches.find(b => b.id === id)?.name ?? id;
  };

  const [branchFilter, setBranchFilter] = useState<string>('all');

  // Location tab — inline daily-rate editing (quick rate toggle in "Add from stock" panel)
  const [editingRateId, setEditingRateId] = useState<number | null>(null);
  const [rateInput, setRateInput] = useState('');
  const [rateSaving, setRateSaving] = useState(false);
  const [rentalOnly, setRentalOnly] = useState(false);
  const [rentalStockSearch, setRentalStockSearch] = useState('');

  // Location tab — full rental details editor (for vehicles already in the fleet)
  const [editingRentalDetailsId, setEditingRentalDetailsId] = useState<number | null>(null);
  const [rentalDetailsForm, setRentalDetailsForm] = useState({
    dailyRate: '',
    withDriver: false,
    rentalAmenities: [] as string[],
    rentalDeposit: '',
    rentalMinDays: '',
  });
  const [rentalDetailsSaving, setRentalDetailsSaving] = useState(false);

  // Rental vehicle photo uploads
  interface RentalPhoto { id: string; previewUrl: string; objectPath: string | null; status: 'pending' | 'uploading' | 'done' | 'error'; }
  const [rentalPhotos, setRentalPhotos] = useState<RentalPhoto[]>([]);

  const uploadRentalPhoto = async (file: File) => {
    const photoId = Math.random().toString(36).slice(2);
    const previewUrl = URL.createObjectURL(file);
    setRentalPhotos(p => [...p, { id: photoId, previewUrl, objectPath: null, status: 'uploading' }]);
    try {
      const { uploadURL, objectPath } = await customFetch<{ uploadURL: string; objectPath: string }>(
        '/api/storage/uploads/request-url',
        { method: 'POST', body: JSON.stringify({ name: file.name, size: file.size, contentType: file.type }) }
      );
      await fetch(uploadURL, { method: 'PUT', body: file, headers: { 'Content-Type': file.type } });
      setRentalPhotos(p => p.map(ph => ph.id === photoId ? { ...ph, objectPath, status: 'done' } : ph));
    } catch {
      setRentalPhotos(p => p.map(ph => ph.id === photoId ? { ...ph, status: 'error' } : ph));
    }
  };

  const handleRentalPhotoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    Array.from(e.target.files ?? []).forEach(f => uploadRentalPhoto(f));
    e.target.value = '';
  };

  const startEditRentalDetails = (i: StockItem) => {
    setEditingRentalDetailsId(i.id);
    setRentalDetailsForm({
      dailyRate: i.dailyRate != null ? String(i.dailyRate) : '',
      withDriver: i.withDriver === 'true',
      rentalAmenities: (() => { try { return i.rentalAmenities ? JSON.parse(i.rentalAmenities) : []; } catch { return []; } })(),
      rentalDeposit: i.rentalDeposit != null ? String(i.rentalDeposit) : '',
      rentalMinDays: i.rentalMinDays != null ? String(i.rentalMinDays) : '',
    });
    setRentalPhotos((() => {
      try {
        const urls: string[] = i.rentalImages ? JSON.parse(i.rentalImages) : [];
        return urls.map((url, idx) => ({
          id: `existing-${idx}`,
          previewUrl: url,
          objectPath: url.replace('/api/storage/objects', ''),
          status: 'done' as const,
        }));
      } catch { return []; }
    })());
  };

  const saveRentalDetails = async () => {
    if (editingRentalDetailsId == null) return;
    const uploading = rentalPhotos.some(p => p.status === 'uploading');
    if (uploading) { toast({ title: 'Upload en cours…', description: 'Attendez la fin des photos', variant: 'destructive' }); return; }
    setRentalDetailsSaving(true);
    try {
      const rate = rentalDetailsForm.dailyRate.trim() === '' ? null : Number(rentalDetailsForm.dailyRate);
      if (rate !== null && isNaN(rate)) { toast({ title: 'Tarif journalier invalide', variant: 'destructive' }); setRentalDetailsSaving(false); return; }
      const donePhotos = rentalPhotos.filter(p => p.status === 'done' && p.objectPath);
      await customFetch(`/api/dealers/${dealerId}/stock/${editingRentalDetailsId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          dailyRate: rate,
          withDriver: rentalDetailsForm.withDriver,
          rentalAmenities: rentalDetailsForm.rentalAmenities,
          rentalDeposit: rentalDetailsForm.rentalDeposit.trim() === '' ? null : Number(rentalDetailsForm.rentalDeposit),
          rentalMinDays: rentalDetailsForm.rentalMinDays.trim() === '' ? null : Number(rentalDetailsForm.rentalMinDays),
          rentalImages: donePhotos.map(p => `/api/storage/objects${p.objectPath}`),
        }),
      });
      setEditingRentalDetailsId(null);
      refresh();
      toast({ title: 'Détails de location enregistrés ✓' });
    } catch { toast({ title: 'Échec de l\'enregistrement', variant: 'destructive' }); }
    setRentalDetailsSaving(false);
  };

  const toggleRentalAmenity = (key: string) =>
    setRentalDetailsForm(f => ({
      ...f,
      rentalAmenities: f.rentalAmenities.includes(key)
        ? f.rentalAmenities.filter(k => k !== key)
        : [...f.rentalAmenities, key],
    }));

  const saveRate = async (id: number, forcedRate?: number | null) => {
    setRateSaving(true);
    try {
      const rate = forcedRate !== undefined
        ? forcedRate
        : rateInput.trim() === '' ? null : Number(rateInput);
      if (rate !== null && forcedRate === undefined && isNaN(rate as number)) {
        toast({ title: 'Tarif invalide', variant: 'destructive' }); setRateSaving(false); return;
      }
      await customFetch(`/api/dealers/${dealerId}/stock/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ dailyRate: rate }),
      });
      setEditingRateId(null);
      refresh();
      toast({ title: rate == null ? 'Véhicule retiré de la flotte de location' : 'Tarif de location enregistré ✓' });
    } catch { toast({ title: 'Échec de l\'enregistrement', variant: 'destructive' }); }
    setRateSaving(false);
  };

  // Location tab: fetch ALL stock (no purpose filter) so dealers can assign daily
  // rates to existing vehicles rather than having to add them a second time.
  const { data: items = [], isLoading } = useQuery<StockItem[]>({
    queryKey: ['dealer-stock', dealerId, purpose],
    queryFn: () => customFetch(
      purpose === 'rental'
        ? `/api/dealers/${dealerId}/stock`
        : `/api/dealers/${dealerId}/stock?purpose=sale`,
    ),
  });

  const refresh = () => qc.invalidateQueries({ queryKey: ['dealer-stock', dealerId] });

  const { data: feeData } = useQuery<{ payments: { id: number; amount: number; paidDate: string; method?: string; note: string | null }[]; summary: { weeklyFee: number | null; weeks: number; accrued: number; paid: number; balance: number } }>({
    queryKey: ['dealer-stock-fees', dealerId, feeStock?.id],
    queryFn: () => customFetch(`/api/dealers/${dealerId}/stock/${feeStock!.id}/fee-payments`),
    enabled: feeStock != null,
  });
  const submitFeePayment = async () => {
    if (!feeStock || feeSaving) return;
    const amt = Number(feeAmount);
    if (!(amt > 0)) { toast({ title: 'Indiquez un montant valide', variant: 'destructive' }); return; }
    setFeeSaving(true);
    try {
      await customFetch(`/api/dealers/${dealerId}/stock/${feeStock.id}/fee-payments`, {
        method: 'POST', body: JSON.stringify({ amount: amt, date: feeDate, method: feeMethod, note: feeNote.trim() || null }),
      });
      toast({ title: 'Paiement enregistré ✓' });
      setFeeAmount(feeStock.forecourtFeeWeekly != null ? String(feeStock.forecourtFeeWeekly) : ''); setFeeNote('');
      qc.invalidateQueries({ queryKey: ['dealer-stock-fees', dealerId, feeStock.id] });
      refresh();
    } catch { toast({ title: 'Échec de l\u2019enregistrement', variant: 'destructive' }); }
    setFeeSaving(false);
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter(i => {
      if (statusFilter !== 'all' && i.status !== statusFilter) return false;
      if (ownershipFilter !== 'all' && (i.ownership ?? 'dealer') !== ownershipFilter) return false;
      if (branchFilter !== 'all') {
        const ibranch = i.branchId ?? null;
        if (branchFilter === '__main__') { if (ibranch !== null && ibranch !== '__main__') return false; }
        else { if (ibranch !== branchFilter) return false; }
      }
      if (purpose === 'rental' && rentalOnly && i.dailyRate == null) return false;
      if (!q) return true;
      return [i.plate, i.vin, i.make, i.model, i.color, i.note, i.clientName, i.clientPhone].some(v => v && v.toLowerCase().includes(q));
    });
  }, [items, search, statusFilter, ownershipFilter, branchFilter, purpose, rentalOnly]);

  // Location tab — split items into designated rental fleet vs still-available stock
  const rentalItems = useMemo(() => items.filter(i => i.dailyRate != null), [items]);
  const stockItems  = useMemo(() => items.filter(i => i.dailyRate == null), [items]);
  const filteredStockItems = useMemo(() => {
    const q = rentalStockSearch.trim().toLowerCase();
    if (!q) return stockItems;
    return stockItems.filter(i =>
      [i.plate, i.vin, i.make, i.model, i.color].some(v => v && v.toLowerCase().includes(q)),
    );
  }, [stockItems, rentalStockSearch]);

  const counts = useMemo(() => ({
    total: items.length,
    inStock: items.filter(i => i.status === 'in_stock').length,
    listed: items.filter(i => i.status === 'listed').length,
    sold: items.filter(i => i.status === 'sold').length,
    client: items.filter(i => (i.ownership ?? 'dealer') === 'client').length,
  }), [items]);

  const resetForm = () => { setForm({ ...emptyForm(), branchId: myBranchId ?? '' }); setStockFeatures([]); setEditingId(null); setShowForm(false); };

  const save = async () => {
    if (!form.plate.trim() && !form.vin.trim() && !form.make.trim()) {
      toast({ title: 'Renseignez au moins la plaque, le VIN ou la marque', variant: 'destructive' });
      return;
    }
    setSaving(true);
    try {
      const body = JSON.stringify({
        purpose,
        plate: form.plate.trim() || null,
        vin: form.vin.trim() || null,
        make: form.make.trim() || null,
        model: form.model.trim() || null,
        year: form.year ? Number(form.year) : null,
        color: form.color.trim() || null,
        condition: form.condition || null,
        mileage: form.mileage ? Number(form.mileage) : null,
        price: form.price ? Number(form.price) : null,
        dailyRate: form.dailyRate ? Number(form.dailyRate) : null,
        note: form.note.trim() || null,
        ownership: form.ownership,
        clientName: form.ownership === 'client' ? (form.clientName.trim() || null) : null,
        clientPhone: form.ownership === 'client' ? (form.clientPhone.trim() || null) : null,
        commissionPercent: form.ownership === 'client' && form.commissionPercent !== '' ? Number(form.commissionPercent) : null,
        forecourtFeeWeekly: form.ownership === 'client' && form.forecourtFeeWeekly !== '' ? Number(form.forecourtFeeWeekly) : null,
        features: stockFeatures,
        branchId: form.branchId || null,
        purchasePrice: form.purchasePrice !== '' ? Number(form.purchasePrice) : null,
      });
      if (editingId != null) {
        await customFetch(`/api/dealers/${dealerId}/stock/${editingId}`, { method: 'PATCH', body });
      } else {
        await customFetch(`/api/dealers/${dealerId}/stock`, { method: 'POST', body });
      }
      toast({ title: editingId != null ? 'Véhicule mis à jour' : 'Véhicule ajouté au stock' });
      resetForm();
      refresh();
    } catch (err) {
      const msg = err instanceof Error && /existe déjà|déjà utilisée/.test(err.message) ? err.message : 'Échec de l\u2019enregistrement';
      toast({ title: msg, variant: 'destructive' });
    }
    setSaving(false);
  };

  const startEdit = (i: StockItem) => {
    setForm({
      plate: i.plate ?? '', vin: i.vin ?? '', make: i.make ?? '', model: i.model ?? '',
      year: i.year != null ? String(i.year) : '', color: i.color ?? '',
      condition: String(i.condition ?? 'used'),
      mileage: i.mileage != null ? String(i.mileage) : '', price: i.price != null ? String(i.price) : '',
      dailyRate: i.dailyRate != null ? String(i.dailyRate) : '', note: i.note ?? '',
      ownership: String(i.ownership ?? 'dealer'),
      clientName: i.clientName ?? '', clientPhone: i.clientPhone ?? '',
      commissionPercent: i.commissionPercent != null ? String(i.commissionPercent) : '',
      forecourtFeeWeekly: i.forecourtFeeWeekly != null ? String(i.forecourtFeeWeekly) : '',
      makeCustom: !!(i.make && !MAKES.includes(i.make)),
      modelCustom: !!(i.model && i.make && MAKES.includes(i.make) && modelsForMake(i.make).length > 0 && !modelsForMake(i.make).includes(i.model)),
      branchId: i.branchId ?? '',
      purchasePrice: i.purchasePrice != null ? String(i.purchasePrice) : '',
    });
    try { setStockFeatures(Array.isArray((i as any).features) ? (i as any).features : JSON.parse((i as any).features || '[]')); } catch { setStockFeatures([]); }
    setEditingId(i.id);
    setShowForm(true);
  };

  const deleteItem = useMutation({
    mutationFn: (id: number) => customFetch(`/api/dealers/${dealerId}/stock/${id}`, { method: 'DELETE' }),
    onSuccess: () => { toast({ title: 'Véhicule retiré du stock' }); refresh(); },
    onError: () => toast({ title: 'Échec de la suppression', variant: 'destructive' }),
  });

  const importFile = async (file: File) => {
    setImporting(true);
    setImportErrors([]);
    try {
      const fd = new FormData();
      fd.append('file', file, file.name);
      const result = await customFetch<{ inserted: number; updated: number; skipped: number; errors: string[] }>(
        `/api/dealers/${dealerId}/stock/import?purpose=${purpose}`, { method: 'POST', body: fd });
      toast({ title: `Import terminé : ${result.inserted} ajouté(s), ${result.updated} mis à jour${result.skipped ? `, ${result.skipped} ignoré(s)` : ''}` });
      setImportErrors(result.errors ?? []);
      refresh();
    } catch (err) {
      toast({ title: err instanceof Error && err.message.length < 120 ? err.message : 'Échec de l\u2019import', variant: 'destructive' });
    }
    setImporting(false);
  };

  const downloadTemplate = async () => {
    try {
      const blob = await customFetch<Blob>(`/api/dealers/${dealerId}/stock/template?purpose=${purpose}`, { responseType: 'blob' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = purpose === 'rental' ? 'stock-location.xlsx' : 'stock-vente.xlsx';
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast({ title: 'Échec du téléchargement du modèle', variant: 'destructive' });
    }
  };

  const exportCsv = () => {
    downloadCsv(`stock-${purpose === 'rental' ? 'location' : 'vente'}.csv`,
      ['Immatriculation', 'VIN', 'Marque', 'Modèle', 'Année', 'Couleur', 'État', 'Kilométrage', purpose === 'rental' ? 'Tarif journalier' : 'Prix', 'Statut', 'Propriétaire', 'Client', 'Téléphone client', 'Commission %', 'Frais de parc/sem', 'Note'],
      filtered.map(i => [i.plate, i.vin, i.make, i.model, i.year, i.color, i.condition === 'new' ? 'Neuf' : i.condition === 'used' ? 'Occasion' : '', i.mileage, purpose === 'rental' ? i.dailyRate : i.price, STATUS_LABELS[i.status], (i.ownership ?? 'dealer') === 'client' ? 'Client (dépôt-vente)' : 'Concession', i.clientName, i.clientPhone, i.commissionPercent != null ? `${i.commissionPercent}%` : '', i.forecourtFeeWeekly != null ? i.forecourtFeeWeekly : '', i.note]));
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold flex items-center gap-2"><Warehouse className="w-5 h-5 text-primary" /> Stock véhicules</h2>
        <p className="text-sm text-muted-foreground">Registre vivant de votre parc : importez par Excel, puis créez vos annonces directement depuis le stock.</p>
      </div>

      {/* Purpose tabs — Location tab only when module is enabled */}
      <div className="flex flex-wrap gap-1.5 bg-muted rounded-xl p-1 w-fit">
        {([['sale', 'À vendre', Car], ['rental', 'Location', KeyRound]] as const).map(([id, label, Icon]) => {
          if (id === 'rental' && !hasLocation) return null;
          return (
            <button key={id} type="button" onClick={() => { setPurpose(id as 'sale' | 'rental'); resetForm(); setImportErrors([]); setEditingRateId(null); setRentalOnly(false); }}
              className={`px-4 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${purpose === id ? 'bg-background shadow text-foreground' : 'text-muted-foreground hover:text-foreground'}`}>
              <Icon className="w-3.5 h-3.5" /> {label}
            </button>
          );
        })}
      </div>

      {/* ── LOCATION TAB — two-panel designation UI ──────────────────────── */}
      {purpose === 'rental' && (
        <div className="space-y-6">
          {/* Info */}
          <div className="flex items-start gap-3 bg-blue-50 border border-blue-200 rounded-xl p-3 text-sm text-blue-800">
            <KeyRound className="w-4 h-4 flex-shrink-0 mt-0.5 text-blue-500" />
            <p>Désignez ici les véhicules de votre stock qui seront disponibles à la location. Définissez leur tarif journalier pour les afficher sur votre vitrine et les pré-remplir lors de la création d'une annonce de location.</p>
          </div>

          {/* Rental fleet summary cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {(() => {
              const fleetCount = rentalItems.length;
              const available  = rentalItems.filter(i => i.status === 'in_stock').length;
              const dailyPotential  = rentalItems.reduce((s, i) => s + (i.dailyRate ?? 0), 0);
              const monthlyPotential = dailyPotential * 30;
              return (
                <>
                  <div className="bg-card border border-border rounded-xl p-3">
                    <p className="text-[11px] uppercase tracking-wide text-muted-foreground font-semibold flex items-center gap-1"><KeyRound className="w-3 h-3" /> Flotte</p>
                    <p className="text-lg font-bold mt-0.5">{fleetCount} véhicule{fleetCount !== 1 ? 's' : ''}</p>
                  </div>
                  <div className="bg-card border border-border rounded-xl p-3">
                    <p className="text-[11px] uppercase tracking-wide text-muted-foreground font-semibold flex items-center gap-1"><Tag className="w-3 h-3" /> Disponibles</p>
                    <p className="text-lg font-bold mt-0.5">{available} <span className="text-sm font-normal text-muted-foreground">/ {fleetCount}</span></p>
                    <p className="text-[10px] text-muted-foreground">pas encore en annonce</p>
                  </div>
                  <div className="bg-card border border-border rounded-xl p-3">
                    <p className="text-[11px] uppercase tracking-wide text-muted-foreground font-semibold flex items-center gap-1"><Sparkles className="w-3 h-3" /> Potentiel / jour</p>
                    <p className="text-lg font-bold mt-0.5 text-emerald-600">{dailyPotential > 0 ? fmtXof(dailyPotential) : '—'}</p>
                  </div>
                  <div className="bg-card border border-border rounded-xl p-3">
                    <p className="text-[11px] uppercase tracking-wide text-muted-foreground font-semibold flex items-center gap-1"><Sparkles className="w-3 h-3" /> Potentiel / mois</p>
                    <p className="text-lg font-bold mt-0.5 text-emerald-600">{monthlyPotential > 0 ? fmtXof(monthlyPotential) : '—'}</p>
                    {monthlyPotential > 0 && <p className="text-[10px] text-muted-foreground">si 100 % d'occupation</p>}
                  </div>
                </>
              );
            })()}
          </div>

          {/* Panel 1 — Rental fleet (vehicles with a daily rate) */}
          <div className="space-y-2">
            <div className="flex items-center gap-2 flex-wrap">
              <KeyRound className="w-4 h-4 text-blue-500" />
              <h3 className="font-semibold text-sm">Flotte de location</h3>
              <span className="text-xs bg-blue-100 text-blue-700 font-semibold px-2 py-0.5 rounded-full">
                {rentalItems.length} véhicule{rentalItems.length !== 1 ? 's' : ''}
              </span>
              {rentalItems.length > 0 && (
                <span className="text-xs text-muted-foreground">
                  · potentiel {fmtXof(rentalItems.reduce((s, i) => s + (i.dailyRate ?? 0), 0))}/jour
                </span>
              )}
            </div>

            {rentalItems.length === 0 ? (
              <div className="bg-muted/30 border border-dashed border-border rounded-xl p-8 text-center">
                <KeyRound className="w-8 h-8 text-muted-foreground/30 mx-auto mb-2" />
                <p className="text-sm text-muted-foreground">Aucun véhicule désigné pour la location.</p>
                <p className="text-xs text-muted-foreground/70 mt-0.5">Ajoutez-en depuis le stock principal ci-dessous.</p>
              </div>
            ) : (
              <div className="bg-card border border-border rounded-xl overflow-x-auto">
                <table className="w-full text-sm min-w-[700px]">
                  <thead>
                    <tr className="text-left text-[11px] uppercase tracking-wide text-muted-foreground border-b border-border">
                      <th className="px-4 py-2.5 font-semibold">Plaque</th>
                      <th className="px-4 py-2.5 font-semibold">Véhicule</th>
                      <th className="px-4 py-2.5 font-semibold text-right">Km</th>
                      <th className="px-4 py-2.5 font-semibold text-right">Tarif / jour</th>
                      <th className="px-4 py-2.5 font-semibold">Options</th>
                      <th className="px-4 py-2.5 font-semibold">Statut</th>
                      <th className="px-2 py-2.5" />
                    </tr>
                  </thead>
                  <tbody>
                    {rentalItems.map(i => {
                      const isEditing = editingRentalDetailsId === i.id;
                      const amenities: string[] = (() => { try { return i.rentalAmenities ? JSON.parse(i.rentalAmenities) : []; } catch { return []; } })();
                      return (
                        <React.Fragment key={i.id}>
                          {/* ── Summary row ── */}
                          <tr className={`border-b border-border/60 ${isEditing ? 'bg-blue-50/50' : 'hover:bg-muted/40'}`}>
                            <td className="px-4 py-2.5 font-mono font-semibold whitespace-nowrap">{i.plate ?? '—'}</td>
                            <td className="px-4 py-2.5">
                              <span className="font-medium">{[i.make, i.model].filter(Boolean).join(' ') || '—'}{i.year ? ` (${i.year})` : ''}</span>
                              {i.color && <span className="block text-xs text-muted-foreground">{i.color}</span>}
                            </td>
                            <td className="px-4 py-2.5 text-right whitespace-nowrap text-muted-foreground">
                              {i.mileage != null ? new Intl.NumberFormat('fr-FR').format(i.mileage) : '—'}
                            </td>
                            <td className="px-4 py-2.5 text-right whitespace-nowrap font-semibold text-blue-700">
                              {i.dailyRate != null ? fmtXof(i.dailyRate) : '—'}
                            </td>
                            <td className="px-4 py-2.5">
                              <div className="flex flex-wrap gap-1">
                                {i.withDriver === 'true' && <span className="text-[10px] bg-violet-100 text-violet-700 rounded px-1.5 py-0.5 font-medium">Avec chauffeur</span>}
                                {amenities.slice(0, 3).map(k => {
                                  const am = RENTAL_AMENITIES.find(a => a.key === k);
                                  return am ? <span key={k} className="text-[10px] bg-blue-50 text-blue-700 rounded px-1.5 py-0.5">{am.label}</span> : null;
                                })}
                                {amenities.length > 3 && <span className="text-[10px] text-muted-foreground">+{amenities.length - 3}</span>}
                                {i.withDriver !== 'true' && amenities.length === 0 && <span className="text-[10px] text-muted-foreground/50 italic">Aucune option</span>}
                              </div>
                            </td>
                            <td className="px-4 py-2.5">
                              <span className={`rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${STATUS_STYLES[i.status]}`}>{STATUS_LABELS[i.status]}</span>
                            </td>
                            <td className="px-2 py-2.5 text-right whitespace-nowrap">
                              {/* Photo count badge */}
                              {(() => {
                                const photoCount = (() => { try { const a = i.rentalImages ? JSON.parse(i.rentalImages) : []; return Array.isArray(a) ? a.length : 0; } catch { return 0; } })();
                                return photoCount === 0
                                  ? <span className="inline-flex items-center gap-0.5 text-[10px] text-muted-foreground/50 mr-1" title="Aucune photo"><ImageIcon className="w-3 h-3" /></span>
                                  : <span className={`inline-flex items-center gap-0.5 text-[10px] font-semibold mr-1.5 ${photoCount >= 5 ? 'text-emerald-600' : 'text-amber-500'}`} title={`${photoCount} photo${photoCount > 1 ? 's' : ''}`}><ImageIcon className="w-3 h-3" />{photoCount}</span>;
                              })()}
                              <button type="button"
                                onClick={() => isEditing ? setEditingRentalDetailsId(null) : startEditRentalDetails(i)}
                                className={`p-1 rounded mr-1 ${isEditing ? 'text-blue-600 bg-blue-100' : 'text-muted-foreground hover:text-blue-600 hover:bg-blue-50'}`}
                                title="Modifier les détails de location">
                                <Pencil className="w-4 h-4" />
                              </button>
                              {i.status === 'in_stock' && (
                                <Link href={`/sell/formulaire?stock=${i.id}&stockDealer=${dealerId}&listingType=rental`}
                                  className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline mr-2">
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </Link>
                              )}
                              <button type="button" onClick={() => saveRate(i.id, null)}
                                className="text-xs text-red-400 hover:text-red-600 p-1" title="Retirer de la flotte">
                                <X className="w-4 h-4" />
                              </button>
                            </td>
                          </tr>

                          {/* ── Expanded details editor ── */}
                          {isEditing && (
                            <tr className="border-b border-blue-200/60 bg-blue-50/30">
                              <td colSpan={7} className="px-4 py-4">
                                <div className="space-y-4 max-w-2xl">
                                  <p className="text-xs font-semibold text-blue-700 uppercase tracking-wide">Détails de location — {[i.make, i.model].filter(Boolean).join(' ') || i.plate}</p>

                                  {/* Row 1: tarif + dépôt + durée min */}
                                  <div className="grid grid-cols-3 gap-3">
                                    <div>
                                      <label className="text-[11px] font-semibold text-muted-foreground">Tarif journalier (FCFA)</label>
                                      <Input type="number" min={0} value={rentalDetailsForm.dailyRate}
                                        onChange={e => setRentalDetailsForm(f => ({ ...f, dailyRate: e.target.value }))}
                                        placeholder="Ex : 35 000" className="mt-1 h-8 text-sm" />
                                    </div>
                                    <div>
                                      <label className="text-[11px] font-semibold text-muted-foreground">Caution / dépôt (FCFA)</label>
                                      <Input type="number" min={0} value={rentalDetailsForm.rentalDeposit}
                                        onChange={e => setRentalDetailsForm(f => ({ ...f, rentalDeposit: e.target.value }))}
                                        placeholder="Ex : 150 000" className="mt-1 h-8 text-sm" />
                                    </div>
                                    <div>
                                      <label className="text-[11px] font-semibold text-muted-foreground">Durée minimum (jours)</label>
                                      <Input type="number" min={1} max={365} value={rentalDetailsForm.rentalMinDays}
                                        onChange={e => setRentalDetailsForm(f => ({ ...f, rentalMinDays: e.target.value }))}
                                        placeholder="Ex : 1" className="mt-1 h-8 text-sm" />
                                    </div>
                                  </div>

                                  {/* Row 2: with driver toggle */}
                                  <div>
                                    <label className="text-[11px] font-semibold text-muted-foreground block mb-1.5">Formule</label>
                                    <div className="flex gap-2">
                                      {([['false', 'Auto-conduite', '🚗'], ['true', 'Avec chauffeur', '👤']] as const).map(([val, lbl, ico]) => (
                                        <button key={val} type="button"
                                          onClick={() => setRentalDetailsForm(f => ({ ...f, withDriver: val === 'true' }))}
                                          className={`flex items-center gap-2 px-4 py-2 rounded-lg border text-sm font-medium transition-colors ${(rentalDetailsForm.withDriver ? 'true' : 'false') === val ? 'border-blue-400 bg-blue-50 text-blue-700' : 'border-border text-muted-foreground hover:border-blue-300'}`}>
                                          <span>{ico}</span> {lbl}
                                        </button>
                                      ))}
                                    </div>
                                  </div>

                                  {/* Row 3: amenities */}
                                  <div>
                                    <label className="text-[11px] font-semibold text-muted-foreground block mb-1.5">Options incluses</label>
                                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-1.5">
                                      {RENTAL_AMENITIES.map(am => (
                                        <label key={am.key} className="flex items-center gap-2 text-sm cursor-pointer select-none">
                                          <input type="checkbox"
                                            checked={rentalDetailsForm.rentalAmenities.includes(am.key)}
                                            onChange={() => toggleRentalAmenity(am.key)}
                                            className="rounded border-border text-blue-600 focus:ring-blue-400/40" />
                                          <span className={rentalDetailsForm.rentalAmenities.includes(am.key) ? 'text-foreground font-medium' : 'text-muted-foreground'}>
                                            {am.label}
                                          </span>
                                        </label>
                                      ))}
                                    </div>
                                  </div>

                                  {/* Row 4: vehicle photos */}
                                  <div>
                                    <div className="flex items-center justify-between mb-1.5">
                                      <label className="text-[11px] font-semibold text-muted-foreground flex items-center gap-1.5">
                                        <ImageIcon className="w-3 h-3" /> Photos du véhicule
                                        <span className={`${rentalPhotos.filter(p=>p.status==='done').length >= 5 ? 'text-emerald-600' : 'text-amber-500'}`}>
                                          ({rentalPhotos.filter(p=>p.status==='done').length}/5 min)
                                        </span>
                                      </label>
                                      {rentalPhotos.length > 0 && (
                                        <label className="cursor-pointer text-xs font-semibold text-blue-600 hover:text-blue-800 flex items-center gap-1">
                                          <Upload className="w-3 h-3" /> Ajouter
                                          <input type="file" accept="image/*" multiple className="sr-only" onChange={handleRentalPhotoSelect} />
                                        </label>
                                      )}
                                    </div>
                                    {/* Slot-guided photo grid — same template diagrams as SellPage */}
                                    {(() => {
                                      const doneCount = rentalPhotos.filter(p => p.status === 'done').length;
                                      return (
                                        <>
                                          <div className="grid grid-cols-5 gap-2">
                                            {RENTAL_PHOTO_SLOTS.map((slot, i) => {
                                              const ph = rentalPhotos[i];
                                              const guideImg = SLOT_IMAGE[slot.kind];
                                              if (ph) {
                                                return (
                                                  <div key={`slot-${i}`} className="relative aspect-square rounded-xl overflow-hidden border border-border bg-muted group">
                                                    <img src={ph.previewUrl} alt="" className="w-full h-full object-cover" />
                                                    {ph.status === 'uploading' && (
                                                      <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
                                                        <Loader2 className="w-4 h-4 text-white animate-spin" />
                                                      </div>
                                                    )}
                                                    {ph.status === 'error' && (
                                                      <div className="absolute inset-0 bg-red-500/70 flex items-center justify-center">
                                                        <X className="w-4 h-4 text-white" />
                                                      </div>
                                                    )}
                                                    {ph.status === 'done' && (
                                                      <button type="button"
                                                        onClick={() => setRentalPhotos(p => p.filter(x => x.id !== ph.id))}
                                                        className="absolute top-0.5 right-0.5 bg-black/60 hover:bg-black/80 rounded-full p-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                                                        <X className="w-3 h-3 text-white" />
                                                      </button>
                                                    )}
                                                  </div>
                                                );
                                              }
                                              // Empty slot — show diagram guide image
                                              return (
                                                <label key={`slot-${i}`} className="cursor-pointer aspect-square rounded-xl border-2 border-dashed border-gray-200 hover:border-blue-400 flex flex-col items-center justify-center bg-gray-50 hover:bg-blue-50/20 transition-colors group relative overflow-hidden">
                                                  {guideImg ? (
                                                    <>
                                                      <img
                                                        src={`${import.meta.env.BASE_URL}assets/${guideImg.src}?v=${SLOT_IMG_V}`}
                                                        alt=""
                                                        className={`absolute ${guideImg.objectFit === 'contain' ? 'object-contain' : 'object-cover'} rounded-lg grayscale pointer-events-none`}
                                                        style={{
                                                          inset: `${guideImg.insetPx ?? 12}px`,
                                                          width: `calc(100% - ${(guideImg.insetPx ?? 12) * 2}px)`,
                                                          height: `calc(100% - ${(guideImg.insetPx ?? 12) * 2}px)`,
                                                          ...(guideImg.objectPosition ? { objectPosition: guideImg.objectPosition } : {}),
                                                          ...(guideImg.gridScale ? { transform: `scale(${guideImg.gridScale})` } : {}),
                                                          opacity: (guideImg.opacity ?? 45) / 100,
                                                        }}
                                                      />
                                                      <Camera className="absolute top-1.5 right-1.5 z-10 w-3 h-3 text-gray-400 group-hover:text-blue-400 transition-colors" />
                                                    </>
                                                  ) : (
                                                    <Camera className="w-4 h-4 text-gray-400 group-hover:text-blue-400 transition-colors" />
                                                  )}
                                                  <span className="absolute bottom-1 left-0 right-0 text-center z-10 text-[8px] font-medium text-gray-400 group-hover:text-blue-500 transition-colors px-0.5 leading-tight">
                                                    {slot.label}
                                                  </span>
                                                  <input type="file" accept="image/*" className="sr-only" onChange={handleRentalPhotoSelect} />
                                                </label>
                                              );
                                            })}
                                            {/* Overflow photos beyond template slot count */}
                                            {rentalPhotos.slice(RENTAL_PHOTO_SLOTS.length).map(ph => (
                                              <div key={ph.id} className="relative aspect-square rounded-xl overflow-hidden border border-border bg-muted group">
                                                <img src={ph.previewUrl} alt="" className="w-full h-full object-cover" />
                                                {ph.status === 'uploading' && (
                                                  <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
                                                    <Loader2 className="w-4 h-4 text-white animate-spin" />
                                                  </div>
                                                )}
                                                {ph.status === 'done' && (
                                                  <button type="button"
                                                    onClick={() => setRentalPhotos(p => p.filter(x => x.id !== ph.id))}
                                                    className="absolute top-0.5 right-0.5 bg-black/60 hover:bg-black/80 rounded-full p-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                                                    <X className="w-3 h-3 text-white" />
                                                  </button>
                                                )}
                                              </div>
                                            ))}
                                            {/* Add more tile when all slots are filled */}
                                            {rentalPhotos.length >= RENTAL_PHOTO_SLOTS.length && (
                                              <label className="cursor-pointer aspect-square rounded-xl border-2 border-dashed border-blue-200 flex flex-col items-center justify-center hover:border-blue-400 hover:bg-blue-50/30 transition-colors">
                                                <Plus className="w-5 h-5 text-blue-400" />
                                                <span className="text-[9px] text-blue-400 mt-0.5">Photo</span>
                                                <input type="file" accept="image/*" multiple className="sr-only" onChange={handleRentalPhotoSelect} />
                                              </label>
                                            )}
                                          </div>
                                          {doneCount > 0 && doneCount < 5 && (
                                            <p className="text-[11px] text-amber-600 mt-1.5">
                                              ⚠ Ajoutez encore {5 - doneCount} photo{5 - doneCount > 1 ? 's' : ''} pour compléter la fiche
                                            </p>
                                          )}
                                        </>
                                      );
                                    })()}
                                  </div>

                                  {/* Actions */}
                                  <div className="flex gap-2 pt-1">
                                    <Button size="sm" onClick={saveRentalDetails} disabled={rentalDetailsSaving || rentalPhotos.some(p=>p.status==='uploading')}>
                                      {rentalDetailsSaving ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />}
                                      Enregistrer
                                    </Button>
                                    <Button size="sm" variant="outline" onClick={() => setEditingRentalDetailsId(null)}>Annuler</Button>
                                  </div>
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Panel 2 — Add from main stock */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2">
                <Warehouse className="w-4 h-4 text-muted-foreground" />
                <h3 className="font-semibold text-sm">Ajouter depuis le stock principal</h3>
                <span className="text-xs bg-muted text-muted-foreground font-semibold px-2 py-0.5 rounded-full">
                  {stockItems.length} disponible{stockItems.length !== 1 ? 's' : ''}
                </span>
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input value={rentalStockSearch} onChange={e => setRentalStockSearch(e.target.value)}
                  placeholder="Plaque, marque…" className="pl-8 h-8 text-sm w-48" />
              </div>
            </div>

            {isLoading ? (
              <div className="py-8 text-center text-muted-foreground"><Loader2 className="w-5 h-5 animate-spin inline" /></div>
            ) : stockItems.length === 0 ? (
              <div className="bg-muted/30 rounded-xl p-6 text-center text-sm text-muted-foreground">
                Tous vos véhicules de stock sont déjà dans la flotte de location.
              </div>
            ) : filteredStockItems.length === 0 ? (
              <div className="py-4 text-center text-sm text-muted-foreground">Aucun véhicule ne correspond à la recherche.</div>
            ) : (
              <div className="bg-card border border-border rounded-xl overflow-x-auto">
                <table className="w-full text-sm min-w-[620px]">
                  <thead>
                    <tr className="text-left text-[11px] uppercase tracking-wide text-muted-foreground border-b border-border">
                      <th className="px-4 py-2.5 font-semibold">Plaque</th>
                      <th className="px-4 py-2.5 font-semibold">Véhicule</th>
                      <th className="px-4 py-2.5 font-semibold text-right">Km</th>
                      <th className="px-4 py-2.5 font-semibold">Statut</th>
                      <th className="px-2 py-2.5" />
                    </tr>
                  </thead>
                  <tbody>
                    {filteredStockItems.map(i => (
                      <tr key={i.id} className="border-b border-border/60 last:border-0 hover:bg-muted/40">
                        <td className="px-4 py-2.5 font-mono font-semibold whitespace-nowrap">{i.plate ?? '—'}</td>
                        <td className="px-4 py-2.5">
                          <span className="font-medium">{[i.make, i.model].filter(Boolean).join(' ') || '—'}{i.year ? ` (${i.year})` : ''}</span>
                          {i.color && <span className="block text-xs text-muted-foreground">{i.color}</span>}
                        </td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap text-muted-foreground">
                          {i.mileage != null ? new Intl.NumberFormat('fr-FR').format(i.mileage) : '—'}
                        </td>
                        <td className="px-4 py-2.5">
                          <span className={`rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${STATUS_STYLES[i.status]}`}>{STATUS_LABELS[i.status]}</span>
                        </td>
                        <td className="px-2 py-2.5 text-right">
                          {editingRateId === i.id ? (
                            <div className="flex items-center justify-end gap-1">
                              <span className="text-xs text-muted-foreground whitespace-nowrap">Tarif/jour :</span>
                              <input type="number" min={0} autoFocus value={rateInput}
                                onChange={e => setRateInput(e.target.value)}
                                onKeyDown={e => { if (e.key === 'Enter') saveRate(i.id); if (e.key === 'Escape') setEditingRateId(null); }}
                                placeholder="FCFA"
                                className="w-28 h-7 px-2 text-sm rounded border border-blue-300 bg-background focus:outline-none focus:ring-1 focus:ring-blue-400" />
                              <button type="button" onClick={() => saveRate(i.id)} disabled={rateSaving} className="text-blue-600 hover:text-blue-800 p-0.5">
                                {rateSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                              </button>
                              <button type="button" onClick={() => setEditingRateId(null)} className="text-muted-foreground p-0.5"><X className="w-4 h-4" /></button>
                            </div>
                          ) : (
                            <button type="button"
                              onClick={() => { setEditingRateId(i.id); setRateInput(''); }}
                              className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:text-blue-800 border border-blue-200 hover:border-blue-400 rounded-lg px-3 py-1.5 transition-colors">
                              <KeyRound className="w-3.5 h-3.5" /> Mettre en location
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {purpose !== 'rental' && (<>
      {/* Summary cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {([['Total', counts.total, Warehouse], ['En stock', counts.inStock, Tag], ['En annonce', counts.listed, ExternalLink], ['Stock client', counts.client, UserRound], ['Vendus', counts.sold, CheckCircle2]] as const).map(([label, n, Icon]) => (
          <div key={label} className="bg-card border border-border rounded-xl p-3">
            <p className="text-[11px] uppercase tracking-wide text-muted-foreground font-semibold flex items-center gap-1"><Icon className="w-3 h-3" /> {label}</p>
            <p className="text-lg font-bold mt-0.5">{n}</p>
          </div>
        ))}
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[180px] max-w-xs">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Plaque, VIN, marque…" className="pl-8 h-9 text-sm" />
        </div>
        <select value={statusFilter} onChange={e => setStatusFilter(e.target.value as typeof statusFilter)}
          className="h-9 rounded-lg border border-border bg-background px-2 text-xs">
          <option value="all">Tous les statuts</option>
          <option value="in_stock">En stock</option>
          <option value="listed">En annonce</option>
          <option value="sold">Vendus</option>
        </select>
        <select value={ownershipFilter} onChange={e => setOwnershipFilter(e.target.value as typeof ownershipFilter)}
          className="h-9 rounded-lg border border-border bg-background px-2 text-xs">
          <option value="all">Tous les propriétaires</option>
          <option value="dealer">Stock concession</option>
          <option value="client">Stock client (dépôt-vente)</option>
        </select>
        {hasBranches && (
          <select value={branchFilter} onChange={e => setBranchFilter(e.target.value)}
            className="h-9 rounded-lg border border-border bg-background px-2 text-xs">
            <option value="all">Toutes les franchises</option>
            <option value="__main__">Siège principal</option>
            {branches.map(b => <option key={b.id} value={b.id}>{b.name}{b.city ? ` — ${b.city}` : ''}</option>)}
          </select>
        )}
        <div className="flex-1" />
        <Button size="sm" variant="outline" onClick={downloadTemplate}>
          <Download className="w-3.5 h-3.5 mr-1.5" /> Modèle Excel
        </Button>
        <Button size="sm" variant="outline" disabled={importing} onClick={() => fileRef.current?.click()}>
          {importing ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <Upload className="w-3.5 h-3.5 mr-1.5" />}
          {importing ? 'Import…' : 'Importer Excel'}
        </Button>
        <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" className="hidden"
          onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) importFile(f); }} />
        <Button size="sm" variant="outline" onClick={exportCsv} disabled={filtered.length === 0}>
          <Download className="w-3.5 h-3.5 mr-1.5" /> CSV
        </Button>
        <Button size="sm" onClick={() => { if (showForm) resetForm(); else { setForm({ ...emptyForm(), branchId: myBranchId ?? '' }); setStockFeatures([]); setShowForm(true); } }}>
          <Plus className="w-4 h-4 mr-1" /> Ajouter
        </Button>
      </div>

      {importErrors.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-800 space-y-0.5">
          <p className="font-semibold">Lignes non importées :</p>
          {importErrors.map((e, i) => <p key={i}>{e}</p>)}
        </div>
      )}

      {/* Add / edit form */}
      {showForm && (
        <div className="bg-card border border-border rounded-xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">

          {/* ── Comptabilité (always first, light bg) ────────────────── */}
          <div className="sm:col-span-3 bg-muted/60 rounded-lg px-4 py-3 grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">Prix d'achat (FCFA)</label>
              <Input type="number" min={0} value={form.purchasePrice}
                onChange={e => setForm(f => ({ ...f, purchasePrice: e.target.value }))}
                placeholder="Ex : 4 500 000" className="mt-1 bg-background" />
              {form.purchasePrice !== '' && Number(form.price) > 0 && Number(form.purchasePrice) > 0 && (
                <p className="text-[10px] text-emerald-700 mt-0.5 font-medium">
                  Marge brute : {fmtXof(Number(form.price) - Number(form.purchasePrice))}
                  {' '}({Math.round((Number(form.price) - Number(form.purchasePrice)) / Number(form.price) * 100)}%)
                </p>
              )}
              <p className="text-[10px] text-muted-foreground mt-0.5">Enregistré automatiquement comme dépense dans la comptabilité.</p>
            </div>
            <div className="sm:col-span-2 flex flex-col justify-center">
              {editingId != null ? (() => {
                const cur = items.find(i => i.id === editingId);
                const expTotal = cur?.expensesTotal ?? 0;
                const expCount = cur?.expensesCount ?? 0;
                return (
                  <div className="space-y-2">
                    {expTotal > 0 && (
                      <p className="text-[11px] text-muted-foreground">
                        {expCount} dépense{expCount > 1 ? 's' : ''} attribuée{expCount > 1 ? 's' : ''} à ce véhicule ·{' '}
                        <span className="font-semibold text-amber-700">{fmtXof(expTotal)}</span>
                      </p>
                    )}
                    <Button size="sm" variant="outline" type="button"
                      onClick={() => { onNavigateToCompta?.(editingId); }}
                      className="w-full sm:w-auto gap-1.5">
                      <Plus className="w-3.5 h-3.5" />
                      Ajouter une dépense (réparation, transport…)
                    </Button>
                  </div>
                );
              })() : (
                <p className="text-[11px] text-muted-foreground italic">
                  Enregistrez d'abord le véhicule pour pouvoir lui attribuer des dépenses (réparations, transport…).
                </p>
              )}
            </div>
          </div>

          {/* ── Administrative context ────────────────────────────────── */}
          {hasBranches && (
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">Franchise / site</label>
              <select value={form.branchId} onChange={e => setForm(f => ({ ...f, branchId: e.target.value }))}
                className="mt-1 w-full h-10 rounded-lg border border-border bg-background px-2 text-sm">
                <option value="">Siège principal</option>
                {branches.map(b => <option key={b.id} value={b.id}>{b.name}{b.city ? ` — ${b.city}` : ''}</option>)}
              </select>
            </div>
          )}
          <div>
            <label className="text-[11px] font-semibold text-muted-foreground">Propriétaire</label>
            <select value={form.ownership} onChange={e => setForm(f => ({ ...f, ownership: e.target.value }))}
              className="mt-1 w-full h-10 rounded-lg border border-border bg-background px-2 text-sm">
              <option value="dealer">Stock concession</option>
              <option value="client">Stock client (dépôt-vente)</option>
            </select>
          </div>
          {!hasBranches && <div className="hidden sm:block" />}
          <div className="hidden sm:block" />

          {/* ── Vehicle identity ──────────────────────────────────────── */}
          <div className="sm:col-span-3 border-t border-border/50 pt-3 grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">Immatriculation</label>
              <Input value={form.plate} onChange={e => setForm(f => ({ ...f, plate: e.target.value }))} placeholder="1234AB01" className="mt-1" />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground flex items-center gap-1.5">
                VIN
                {vinStatus === 'loading' && <Loader2 className="w-3 h-3 animate-spin text-muted-foreground" />}
                {vinStatus === 'found' && <span className="text-[10px] font-medium text-emerald-600 flex items-center gap-0.5"><Sparkles className="w-3 h-3" />Rempli via VIN</span>}
                {vinStatus === 'notfound' && <span className="text-[10px] text-muted-foreground italic">VIN non reconnu</span>}
              </label>
              <Input value={form.vin} onChange={e => handleVinChange(e.target.value)} placeholder="Numéro de châssis (17 caractères)" className="mt-1 font-mono" />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">État</label>
              <select value={form.condition} onChange={e => setForm(f => ({ ...f, condition: e.target.value }))}
                className="mt-1 w-full h-10 rounded-lg border border-border bg-background px-2 text-sm">
                <option value="used">Occasion</option>
                <option value="new">Neuf</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">Marque</label>
              <select value={form.makeCustom ? '__autre__' : form.make}
                onChange={e => {
                  const v = e.target.value;
                  if (v === '__autre__') setForm(f => ({ ...f, makeCustom: true, make: '', model: '', modelCustom: false }));
                  else setForm(f => ({ ...f, makeCustom: false, make: v, model: '', modelCustom: false }));
                }}
                className="mt-1 w-full h-10 rounded-lg border border-border bg-background px-2 text-sm">
                <option value="">— Choisir la marque —</option>
                {MAKES.filter(m => m !== 'Autre').map(m => <option key={m} value={m}>{m}</option>)}
                <option value="__autre__">Autre…</option>
              </select>
              {form.makeCustom && (
                <Input value={form.make} onChange={e => setForm(f => ({ ...f, make: e.target.value }))}
                  placeholder="Saisir la marque" className="mt-1" autoFocus />
              )}
            </div>
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">Modèle</label>
              {!form.makeCustom && MAKES.includes(form.make) && modelsForMake(form.make).length > 0 ? (
                <>
                  <select value={form.modelCustom ? '__autre__' : form.model}
                    onChange={e => {
                      const v = e.target.value;
                      if (v === '__autre__') setForm(f => ({ ...f, modelCustom: true, model: '' }));
                      else setForm(f => ({ ...f, modelCustom: false, model: v }));
                    }}
                    className="mt-1 w-full h-10 rounded-lg border border-border bg-background px-2 text-sm">
                    <option value="">— Choisir le modèle —</option>
                    {modelsForMake(form.make).map(m => <option key={m} value={m}>{m}</option>)}
                    <option value="__autre__">Autre…</option>
                  </select>
                  {form.modelCustom && (
                    <Input value={form.model} onChange={e => setForm(f => ({ ...f, model: e.target.value }))}
                      placeholder="Saisir le modèle" className="mt-1" autoFocus />
                  )}
                </>
              ) : (
                <Input value={form.model} onChange={e => setForm(f => ({ ...f, model: e.target.value }))} placeholder="Corolla" className="mt-1" />
              )}
            </div>
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">Année</label>
              <Input type="number" value={form.year} onChange={e => setForm(f => ({ ...f, year: e.target.value }))} placeholder="2021" className="mt-1" />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">Couleur</label>
              <Input value={form.color} onChange={e => setForm(f => ({ ...f, color: e.target.value }))} placeholder="Blanc" className="mt-1" />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">Kilométrage</label>
              <Input type="number" value={form.mileage} onChange={e => setForm(f => ({ ...f, mileage: e.target.value }))} placeholder="45000" className="mt-1" />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">Prix de vente (FCFA)</label>
              <Input type="number" value={form.price} onChange={e => setForm(f => ({ ...f, price: e.target.value }))} placeholder="6500000" className="mt-1" />
            </div>
            <div className="sm:col-span-2">
              <label className="text-[11px] font-semibold text-muted-foreground">Note interne (facultatif)</label>
              <Input value={form.note} onChange={e => setForm(f => ({ ...f, note: e.target.value }))} placeholder="Provenance, couleur exacte, historique…" className="mt-1" />
            </div>
          </div>{/* end vehicle identity grid */}

          {/* ── Dépôt-vente details ───────────────────────────────────── */}
          {form.ownership === 'client' && (
            <div className="sm:col-span-3 bg-violet-50 border border-violet-200 rounded-lg p-3 grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-[11px] font-semibold text-violet-800">Nom du client propriétaire</label>
                <Input value={form.clientName} onChange={e => setForm(f => ({ ...f, clientName: e.target.value }))} placeholder="M. Kouassi Jean" className="mt-1 bg-white" />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-violet-800">Téléphone du client</label>
                <Input value={form.clientPhone} onChange={e => setForm(f => ({ ...f, clientPhone: e.target.value }))} placeholder="+225 07 00 00 00 00" className="mt-1 bg-white" />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-violet-800">Marge / commission (%)</label>
                <Input type="number" min={0} max={100} step="0.5" value={form.commissionPercent}
                  onChange={e => setForm(f => ({ ...f, commissionPercent: e.target.value }))} placeholder="Ex : 10" className="mt-1 bg-white" />
                <p className="text-[10px] text-violet-700 mt-0.5">Pré-remplit la commission lors de la vente{form.commissionPercent !== '' && Number(form.price) > 0 ? ` — soit ${fmtXof(Math.round(Number(form.price) * Number(form.commissionPercent) / 100))}` : ''}.</p>
              </div>
              <div>
                <label className="text-[11px] font-semibold text-violet-800">Frais de parc hebdomadaires (FCFA)</label>
                <Input type="number" min={0} value={form.forecourtFeeWeekly}
                  onChange={e => setForm(f => ({ ...f, forecourtFeeWeekly: e.target.value }))} placeholder="Ex : 15000" className="mt-1 bg-white" />
                <p className="text-[10px] text-violet-700 mt-0.5">Dus chaque semaine par le propriétaire (entretien, exposition). Le solde impayé est déduit de son reversement à la vente.</p>
              </div>
            </div>
          )}

          {/* Options & équipements */}
          <div className="sm:col-span-3 border-t border-border pt-3 space-y-2.5">
            <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide">Options &amp; équipements</p>
            {VEHICLE_OPTIONS.map(group => (
              <div key={group.group}>
                <p className="text-[11px] font-semibold text-muted-foreground mb-1">{group.group}</p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-1">
                  {group.options.map(opt => (
                    <label key={opt.key} className="flex items-center gap-2 text-xs cursor-pointer py-0.5">
                      <input type="checkbox" checked={stockFeatures.includes(opt.key)} onChange={() => toggleStockFeature(opt.key)}
                        className="rounded border-border text-accent focus:ring-accent/40" />
                      <span className={stockFeatures.includes(opt.key) ? 'text-foreground' : 'text-muted-foreground'}>{opt.label}</span>
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="sm:col-span-3 flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={resetForm}>Annuler</Button>
            <Button size="sm" onClick={save} disabled={saving}>
              {saving && <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />}
              {editingId != null ? 'Enregistrer' : 'Ajouter au stock'}
            </Button>
          </div>
        </div>
      )}

      {/* Table */}
      <div className="bg-card border border-border rounded-xl overflow-x-auto">
        <table className="w-full text-sm min-w-[760px]">
          <thead>
            <tr className="text-left text-[11px] uppercase tracking-wide text-muted-foreground border-b border-border">
              <th className="px-4 py-2.5 font-semibold">Plaque</th>
              <th className="px-4 py-2.5 font-semibold">Véhicule</th>
              <th className="px-4 py-2.5 font-semibold">Couleur</th>
              <th className="px-4 py-2.5 font-semibold">État</th>
              <th className="px-4 py-2.5 font-semibold text-right">Km</th>
              <th className="px-4 py-2.5 font-semibold text-right">Prix</th>
              <th className="px-4 py-2.5 font-semibold text-right">Coût total</th>
              <th className="px-4 py-2.5 font-semibold">Statut</th>
              <th className="px-2 py-2.5" />
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr><td colSpan={9} className="px-4 py-8 text-center text-muted-foreground"><Loader2 className="w-5 h-5 animate-spin inline" /></td></tr>
            ) : filtered.length === 0 ? (
              <tr><td colSpan={9} className="px-4 py-8 text-center text-muted-foreground text-sm">
                Aucun véhicule à vendre dans le stock. Importez un fichier Excel ou ajoutez-en un manuellement.
              </td></tr>
            ) : filtered.map(i => (
              <tr key={i.id} className="border-b border-border/60 last:border-0 hover:bg-muted/40">
                <td className="px-4 py-2.5 font-mono font-semibold whitespace-nowrap">{i.plate ?? '—'}</td>
                <td className="px-4 py-2.5">
                  <span className="font-medium">{[i.make, i.model].filter(Boolean).join(' ') || '—'}{i.year ? ` (${i.year})` : ''}</span>
                  {(i.ownership ?? 'dealer') === 'client' && (
                    <span className="ml-1.5 align-middle bg-violet-100 text-violet-700 rounded-full px-2 py-0.5 text-[10px] font-medium whitespace-nowrap"
                      title={`Véhicule en dépôt-vente${i.clientName ? ` — propriétaire : ${i.clientName}` : ''}${i.clientPhone ? ` (${i.clientPhone})` : ''}${i.commissionPercent != null ? ` — commission ${i.commissionPercent}%` : ''}`}>
                      client{i.clientName ? ` · ${i.clientName}` : ''}
                    </span>
                  )}
                  {(i.ownership ?? 'dealer') === 'client' && i.forecourtFeeWeekly != null && i.feeBalance !== undefined && (
                    <button type="button" onClick={() => openFeeDialog(i)}
                      className={`ml-1.5 align-middle rounded-full px-2 py-0.5 text-[10px] font-medium whitespace-nowrap cursor-pointer ${((i.feeBalance ?? 0) > 0) ? 'bg-amber-100 text-amber-700 hover:bg-amber-200' : 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200'}`}
                      title={`Frais de parc : ${fmtXof(i.forecourtFeeWeekly)}/sem × ${i.feeWeeks ?? 0} sem = ${fmtXof(i.feeAccrued ?? 0)} dus — ${fmtXof(i.feePaid ?? 0)} payés. Cliquez pour voir ou encaisser.`}>
                      {(i.feeBalance ?? 0) > 0 ? `parc dû : ${fmtXof(i.feeBalance ?? 0)}` : 'parc à jour'}
                    </button>
                  )}
                  {hasBranches && i.branchId && (
                    <span className="ml-1.5 align-middle bg-blue-100 text-blue-700 rounded-full px-2 py-0.5 text-[10px] font-medium whitespace-nowrap">
                      {branchLabel(i.branchId)}
                    </span>
                  )}
                  {i.purchasePrice != null && (
                    <span className="block text-[11px] text-muted-foreground mt-0.5">
                      Acheté : {fmtXof(i.purchasePrice)}
                      {i.price != null && i.price > 0 && i.purchasePrice > 0 && (
                        <span className={`ml-1 font-medium ${i.price - i.purchasePrice >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>
                          ({i.price - i.purchasePrice >= 0 ? '+' : ''}{fmtXof(i.price - i.purchasePrice)})
                        </span>
                      )}
                    </span>
                  )}
                  {i.vin && <span className="block text-[11px] text-muted-foreground font-mono">VIN {i.vin}</span>}
                  {i.note && <span className="block text-xs text-muted-foreground">{i.note}</span>}
                  {(() => {
                    try {
                      const keys: string[] = Array.isArray((i as any).features) ? (i as any).features : JSON.parse((i as any).features || '[]');
                      if (!keys.length) return null;
                      const allOpts = VEHICLE_OPTIONS.flatMap(g => g.options);
                      const labels = keys.map(k => allOpts.find(o => o.key === k)?.label ?? k);
                      const shown = labels.slice(0, 4);
                      const extra = labels.length - shown.length;
                      return (
                        <span className="flex flex-wrap gap-1 mt-1">
                          {shown.map(l => <span key={l} className="bg-muted text-muted-foreground rounded px-1.5 py-0.5 text-[10px] font-medium whitespace-nowrap">{l}</span>)}
                          {extra > 0 && <span className="bg-muted text-muted-foreground rounded px-1.5 py-0.5 text-[10px] font-medium">+{extra}</span>}
                        </span>
                      );
                    } catch { return null; }
                  })()}
                </td>
                <td className="px-4 py-2.5">{i.color ?? '—'}</td>
                <td className="px-4 py-2.5">{i.condition === 'new' ? 'Neuf' : i.condition === 'used' ? 'Occasion' : '—'}</td>
                <td className="px-4 py-2.5 text-right whitespace-nowrap">{i.mileage != null ? new Intl.NumberFormat('fr-FR').format(i.mileage) : '—'}</td>
                <td className="px-4 py-2.5 text-right font-semibold whitespace-nowrap">
                  {i.price != null ? fmtXof(i.price) : '—'}
                </td>
                <td className="px-4 py-2.5 text-right whitespace-nowrap">
                  {(() => {
                    const totalCost = (i.purchasePrice ?? 0) + (i.expensesTotal ?? 0);
                    const salePrice = i.price;
                    const margin = salePrice != null && salePrice > 0 && totalCost > 0 ? salePrice - totalCost : null;
                    const marginPct = margin != null && salePrice ? Math.round(margin / salePrice * 100) : null;
                    return totalCost > 0 ? (
                      <div>
                        <span className="font-semibold" title={`Achat : ${fmtXof(i.purchasePrice ?? 0)} · Dépenses : ${fmtXof(i.expensesTotal ?? 0)}`}>
                          {fmtXof(totalCost)}
                        </span>
                        {margin != null && (
                          <div className={`text-[11px] font-medium ${margin >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>
                            {margin >= 0 ? '+' : ''}{fmtXof(margin)}{marginPct != null ? ` · ${marginPct}%` : ''}
                          </div>
                        )}
                      </div>
                    ) : <span className="text-muted-foreground">—</span>;
                  })()}
                </td>
                <td className="px-4 py-2.5">
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${STATUS_STYLES[i.status]}`}>{STATUS_LABELS[i.status]}</span>
                </td>
                <td className="px-2 py-2.5 whitespace-nowrap text-right">
                  {i.status === 'in_stock' && (
                    <Link href={`/sell?stock=${i.id}&stockDealer=${dealerId}`}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline mr-2">
                      <ExternalLink className="w-3.5 h-3.5" /> Créer l'annonce
                    </Link>
                  )}
                  {i.status === 'listed' && i.listingId != null && (
                    <Link href={`/listings/${i.listingId}`} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:underline mr-2">
                      Voir l'annonce
                    </Link>
                  )}
                  <button onClick={() => startEdit(i)} className="text-muted-foreground hover:text-foreground p-1" aria-label="Modifier">
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button onClick={() => { if (confirm('Retirer ce véhicule du stock ?')) deleteItem.mutate(i.id); }}
                    className="text-muted-foreground hover:text-destructive p-1" aria-label="Supprimer">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      </>)}

      {feeStock && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={() => setFeeStock(null)}>
          <div className="bg-background rounded-xl shadow-xl w-full max-w-md p-5 space-y-4" onClick={e => e.stopPropagation()}>
            <div>
              <h3 className="font-semibold text-base">Frais de parc — {[feeStock.make, feeStock.model].filter(Boolean).join(' ') || feeStock.plate}</h3>
              <p className="text-xs text-muted-foreground mt-0.5">{feeStock.clientName ? `Propriétaire : ${feeStock.clientName}` : ''}{feeStock.forecourtFeeWeekly != null ? ` · ${fmtXof(feeStock.forecourtFeeWeekly)}/semaine` : ''}</p>
            </div>
            {feeData && (
              <div className="bg-muted/50 rounded-lg p-3 text-sm grid grid-cols-3 gap-2 text-center">
                <div><div className="text-[11px] text-muted-foreground">Dus ({feeData.summary.weeks} sem)</div><div className="font-semibold">{fmtXof(feeData.summary.accrued)}</div></div>
                <div><div className="text-[11px] text-muted-foreground">Payés</div><div className="font-semibold text-emerald-700">{fmtXof(feeData.summary.paid)}</div></div>
                <div><div className="text-[11px] text-muted-foreground">Solde</div><div className={`font-semibold ${feeData.summary.balance > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>{fmtXof(feeData.summary.balance)}</div></div>
              </div>
            )}
            {feeStock.status !== 'sold' && (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-semibold text-muted-foreground">Montant encaissé (FCFA)</label>
                  <Input type="number" min={0} value={feeAmount} onChange={e => setFeeAmount(e.target.value)} className="mt-1" />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-muted-foreground">Date</label>
                  <Input type="date" value={feeDate} onChange={e => setFeeDate(e.target.value)} className="mt-1" />
                </div>
                <div className="col-span-2">
                  <label className="text-[11px] font-semibold text-muted-foreground">Mode de paiement</label>
                  <div className="flex gap-2 mt-1">
                    <button type="button" onClick={() => setFeeMethod('cash')}
                      className={`flex-1 rounded-lg border px-3 py-1.5 text-sm font-medium ${feeMethod === 'cash' ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground hover:bg-muted/50'}`}>
                      Espèces (en personne)
                    </button>
                    <button type="button" onClick={() => setFeeMethod('mobile_money')}
                      className={`flex-1 rounded-lg border px-3 py-1.5 text-sm font-medium ${feeMethod === 'mobile_money' ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground hover:bg-muted/50'}`}>
                      Mobile money
                    </button>
                  </div>
                </div>
                <div className="col-span-2">
                  <label className="text-[11px] font-semibold text-muted-foreground">Note (facultatif)</label>
                  <Input value={feeNote} onChange={e => setFeeNote(e.target.value)} placeholder="Ex : espèces, semaine du 10/08" className="mt-1" />
                </div>
                <div className="col-span-2">
                  <Button size="sm" onClick={submitFeePayment} disabled={feeSaving} className="w-full">
                    {feeSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Enregistrer le paiement'}
                  </Button>
                </div>
              </div>
            )}
            {feeData && feeData.payments.length > 0 && (
              <div className="max-h-40 overflow-y-auto border border-border rounded-lg divide-y divide-border/60 text-sm">
                {feeData.payments.map(pmt => (
                  <div key={pmt.id} className="flex items-center justify-between px-3 py-1.5">
                    <span className="text-xs text-muted-foreground">{pmt.paidDate} · {pmt.method === 'mobile_money' ? 'mobile money' : 'espèces'}{pmt.note ? ` — ${pmt.note}` : ''}</span>
                    <span className="font-semibold">{fmtXof(pmt.amount)}</span>
                  </div>
                ))}
              </div>
            )}
            <div className="text-right">
              <Button size="sm" variant="outline" onClick={() => setFeeStock(null)}>Fermer</Button>
            </div>
          </div>
        </div>
      )}

      {purpose !== 'rental' && (
        <p className="text-xs text-muted-foreground">
          Colonnes reconnues à l'import : Immatriculation (obligatoire), VIN, Marque, Modèle, Année, Couleur, État (Neuf/Occasion), Kilométrage, Prix, Note. Une plaque déjà présente met à jour la fiche existante.
        </p>
      )}
    </div>
  );
}
