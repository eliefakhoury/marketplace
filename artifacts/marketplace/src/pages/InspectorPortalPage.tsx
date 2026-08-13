/**
 * Inspector Portal — admin-only page for technicians to complete the
 * 18-point inspection checklist and upload OBD scanner results.
 */
import React, { useState, useEffect, useRef } from 'react';
import { useLocation } from 'wouter';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import {
  ClipboardList, CheckCircle, AlertTriangle, XCircle, Minus,
  Upload, Calendar, Clock, Car, Phone, ChevronLeft, Loader2,
  Search, RefreshCw, ImagePlus,
} from 'lucide-react';

// ── 18-point checklist definition ─────────────────────────────────────────────
const CHECKLIST_ITEMS = [
  { id: 'bodywork',     label: 'Carrosserie',           desc: 'Bosses, rayures, rouille' },
  { id: 'glass',        label: 'Vitres & pare-brise',   desc: 'Fissures, impacts' },
  { id: 'lighting',     label: 'Éclairage',             desc: 'Phares, feux, clignotants' },
  { id: 'tires',        label: 'Pneus',                 desc: 'Usure, pression, roue de secours' },
  { id: 'brakes',       label: 'Freins',                desc: 'Plaquettes, disques, liquide' },
  { id: 'suspension',   label: 'Suspension',            desc: 'Amortisseurs, rotules, roulements' },
  { id: 'steering',     label: 'Direction',             desc: 'Jeu volant, crémaillère, biellettes' },
  { id: 'engine',       label: 'Moteur',                desc: 'Fuites, niveau huile, courroie' },
  { id: 'gearbox',      label: 'Boîte de vitesses',     desc: 'Passages, fuites, embrayage' },
  { id: 'ac',           label: 'Climatisation',         desc: 'Soufflerie et refroidissement' },
  { id: 'battery',      label: 'Batterie',              desc: 'Voltage, état des bornes' },
  { id: 'starting',     label: 'Démarrage',             desc: 'À froid et à chaud' },
  { id: 'dashboard',    label: 'Tableau de bord',       desc: 'Témoins allumés, compteurs' },
  { id: 'interior',     label: 'Intérieur',             desc: 'Sièges, ceintures, moquette' },
  { id: 'windows_roof', label: 'Vitres élect. & toit',  desc: 'Fonctionnement moteurs' },
  { id: 'exhaust',      label: 'Échappement',           desc: 'Fuites, couleur gaz, bruit' },
  { id: 'chassis',      label: 'Châssis',               desc: 'Intégrité structurelle, soudures' },
  { id: 'vin_mileage',  label: 'VIN / Kilométrage',     desc: 'Cohérence VIN et compteur' },
] as const;

type ChecklistId = typeof CHECKLIST_ITEMS[number]['id'];
type ItemStatus   = 'ok' | 'attention' | 'defaut' | 'na' | null;
type ChecklistState = Record<ChecklistId, { status: ItemStatus; note: string }>;

function emptyChecklist(): ChecklistState {
  return Object.fromEntries(
    CHECKLIST_ITEMS.map(item => [item.id, { status: null, note: '' }])
  ) as ChecklistState;
}

function checklistFromJson(raw: string | null): ChecklistState {
  if (!raw) return emptyChecklist();
  try {
    const parsed = JSON.parse(raw);
    const result = emptyChecklist();
    for (const item of CHECKLIST_ITEMS) {
      if (parsed[item.id]) {
        result[item.id] = {
          status: parsed[item.id].status ?? null,
          note:   parsed[item.id].note   ?? '',
        };
      }
    }
    return result;
  } catch { return emptyChecklist(); }
}

// ── Booking type ───────────────────────────────────────────────────────────────
interface Booking {
  id: number;
  date: string;
  timeSlot: string;
  status: string;
  inspectorName: string | null;
  checklistJson: string | null;
  scannerResultUrl: string | null;
  inspectorNotes: string | null;
  completedAt: string | null;
  listingId: number | null;
  listingTitle: string | null;
  listingMake: string | null;
  listingModel: string | null;
  listingYear: number | null;
  listingMileage: number | null;
  listingFuel: string | null;
  listingImages: string[] | null;
  sellerName: string | null;
  sellerPhone: string | null;
  requesterName: string | null;
  requesterPhone: string | null;
  inspectionRequestId: number | null;
}

// ── Helpers ────────────────────────────────────────────────────────────────────
const STATUS_CONFIG: Record<string, { label: string; color: string }> = {
  pending:     { label: 'En attente',   color: 'bg-blue-100 text-blue-700' },
  in_progress: { label: 'En cours',     color: 'bg-amber-100 text-amber-700' },
  completed:   { label: 'Terminé',      color: 'bg-green-100 text-green-700' },
  cancelled:   { label: 'Annulé',       color: 'bg-gray-100 text-gray-500' },
};

const ITEM_STATUS_CONFIG = {
  ok:        { label: 'OK',        icon: CheckCircle,    cls: 'bg-green-100 text-green-700 border-green-300 ring-green-400' },
  attention: { label: 'Attention', icon: AlertTriangle,  cls: 'bg-amber-100 text-amber-700 border-amber-300 ring-amber-400' },
  defaut:    { label: 'Défaut',    icon: XCircle,        cls: 'bg-red-100 text-red-700 border-red-300 ring-red-400' },
  na:        { label: 'N/A',       icon: Minus,          cls: 'bg-gray-100 text-gray-500 border-gray-200 ring-gray-300' },
} as const;

function formatDate(d: string) {
  const dt = new Date(d + 'T00:00:00');
  return dt.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });
}

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

function vehicleLabel(b: Booking) {
  return [b.listingYear, b.listingMake, b.listingModel].filter(Boolean).join(' ') || b.listingTitle || 'Véhicule inconnu';
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function InspectorPortalPage() {
  const { user } = useAuth();
  const [, setLocation] = useLocation();
  const { toast } = useToast();

  const [bookings, setBookings]       = useState<Booking[]>([]);
  const [loading, setLoading]         = useState(true);
  const [selected, setSelected]       = useState<Booking | null>(null);
  const [dateFilter, setDateFilter]   = useState<'today' | 'all'>('today');
  const [search, setSearch]           = useState('');

  // ── Form state for selected booking ──
  const [checklist,     setChecklist]     = useState<ChecklistState>(emptyChecklist());
  const [inspName,      setInspName]      = useState('');
  const [notes,         setNotes]         = useState('');
  const [scannerPreview, setScannerPreview] = useState<string | null>(null);
  const [scannerBase64,  setScannerBase64]  = useState<string | null>(null);
  const [submitting,    setSubmitting]    = useState(false);
  const [expandedNote,  setExpandedNote]  = useState<string | null>(null);
  const scannerInputRef = useRef<HTMLInputElement>(null);

  // Redirect non-admins
  useEffect(() => {
    if (user && user.role !== 'admin') setLocation('/');
  }, [user, setLocation]);

  const loadBookings = async () => {
    setLoading(true);
    try {
      const date = dateFilter === 'today' ? `?date=${todayStr()}` : '';
      const res  = await fetch(`/api/inspector/bookings${date}`);
      if (res.ok) {
        setBookings(await res.json());
      } else {
        console.error('Inspector bookings fetch failed:', res.status);
      }
    } catch (err) {
      console.error('Inspector bookings fetch error:', err);
    } finally { setLoading(false); }
  };

  useEffect(() => { loadBookings(); }, [dateFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  const openBooking = (b: Booking) => {
    setSelected(b);
    setChecklist(checklistFromJson(b.checklistJson));
    setInspName(b.inspectorName ?? '');
    setNotes(b.inspectorNotes ?? '');
    setScannerPreview(b.scannerResultUrl ?? null);
    setScannerBase64(null);
    setExpandedNote(null);
  };

  const setItemStatus = (id: ChecklistId, status: ItemStatus) => {
    setChecklist(prev => ({ ...prev, [id]: { ...prev[id], status } }));
  };

  const setItemNote = (id: ChecklistId, note: string) => {
    setChecklist(prev => ({ ...prev, [id]: { ...prev[id], note } }));
  };

  const handleScannerPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      const b64 = ev.target?.result as string;
      setScannerPreview(b64);
      setScannerBase64(b64);
    };
    reader.readAsDataURL(file);
  };

  const checklistComplete = CHECKLIST_ITEMS.every(item => checklist[item.id].status !== null);

  const submit = async (finalStatus: 'in_progress' | 'completed') => {
    if (!selected) return;
    if (finalStatus === 'completed' && !checklistComplete) {
      toast({ title: 'Checklist incomplète', description: 'Tous les 18 points doivent être évalués.', variant: 'destructive' });
      return;
    }
    setSubmitting(true);
    try {
      const body: Record<string, unknown> = {
        status:        finalStatus,
        checklistJson: JSON.stringify(checklist),
        inspectorName: inspName,
        inspectorNotes: notes,
      };
      if (scannerBase64) body.scannerImageBase64 = scannerBase64;

      const res = await fetch(`/api/inspector/bookings/${selected.id}`, {
        method:  'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify(body),
      });

      if (!res.ok) throw new Error('update_failed');
      const updated = await res.json();

      setBookings(prev => prev.map(b => b.id === updated.id ? updated : b));
      setSelected(updated);

      toast({
        title: finalStatus === 'completed' ? '✅ Inspection terminée' : '📋 Sauvegardé',
        description: finalStatus === 'completed'
          ? `Le rapport pour ${vehicleLabel(updated)} a été enregistré.`
          : 'Votre progression est sauvegardée.',
      });
    } catch {
      toast({ title: 'Erreur', description: 'Impossible de sauvegarder. Réessayez.', variant: 'destructive' });
    } finally { setSubmitting(false); }
  };

  // Summary counts
  const counts = checklist
    ? Object.values(checklist).reduce((acc, v) => {
        if (v.status) acc[v.status] = (acc[v.status] ?? 0) + 1;
        return acc;
      }, {} as Record<string, number>)
    : {};

  const filteredBookings = bookings.filter(b => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      vehicleLabel(b).toLowerCase().includes(q) ||
      (b.sellerName ?? '').toLowerCase().includes(q) ||
      (b.requesterName ?? '').toLowerCase().includes(q) ||
      (b.date ?? '').includes(q)
    );
  });

  // ── Split view ────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      {/* Header */}
      <div className="bg-white border-b px-4 py-3 flex items-center justify-between sticky top-0 z-20 shadow-sm">
        <div className="flex items-center gap-3">
          <ClipboardList className="w-5 h-5 text-primary" />
          <div>
            <h1 className="font-semibold text-sm">Portail Inspecteur</h1>
            <p className="text-xs text-muted-foreground">AutoMoto — accès réservé aux techniciens</p>
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={loadBookings} disabled={loading}>
          <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
          Actualiser
        </Button>
      </div>

      <div className="flex flex-1 overflow-hidden">
        {/* ── Left: Booking list ──────────────────────────────────────────── */}
        <aside className={`${selected ? 'hidden md:flex' : 'flex'} flex-col w-full md:w-96 bg-white border-r flex-shrink-0`}>
          {/* Filters */}
          <div className="p-3 border-b space-y-2">
            <div className="flex gap-1.5">
              {(['today', 'all'] as const).map(f => (
                <button key={f}
                  onClick={() => setDateFilter(f)}
                  className={`flex-1 text-xs py-1.5 rounded-lg font-medium transition-colors ${
                    dateFilter === f ? 'bg-primary text-primary-foreground' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}>
                  {f === 'today' ? "Aujourd'hui" : 'Tous les RDV'}
                </button>
              ))}
            </div>
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
              <input
                value={search} onChange={e => setSearch(e.target.value)}
                placeholder="Rechercher un véhicule ou vendeur…"
                className="w-full pl-8 pr-3 py-2 text-xs border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
          </div>

          {/* Booking cards */}
          <div className="flex-1 overflow-y-auto divide-y">
            {loading ? (
              <div className="flex items-center justify-center h-40">
                <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
              </div>
            ) : filteredBookings.length === 0 ? (
              <div className="p-6 text-center">
                <Calendar className="w-10 h-10 mx-auto text-muted-foreground mb-3 opacity-40" />
                <p className="text-sm text-muted-foreground">
                  {dateFilter === 'today' ? "Aucun rendez-vous aujourd'hui" : 'Aucun rendez-vous trouvé'}
                </p>
              </div>
            ) : (
              filteredBookings.map(b => {
                const cfg = STATUS_CONFIG[b.status] ?? STATUS_CONFIG.pending;
                const isActive = selected?.id === b.id;
                return (
                  <button key={b.id} onClick={() => openBooking(b)}
                    className={`w-full text-left p-3 hover:bg-gray-50 transition-colors ${isActive ? 'bg-primary/5 border-l-2 border-primary' : ''}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-sm truncate">{vehicleLabel(b)}</p>
                        <p className="text-xs text-muted-foreground truncate">
                          {b.requesterName ?? b.sellerName ?? '—'}
                          {b.requesterPhone ? ` · ${b.requesterPhone}` : ''}
                        </p>
                        <div className="flex items-center gap-2 mt-1.5">
                          {b.date ? (
                            <span className="flex items-center gap-1 text-xs text-muted-foreground">
                              <Calendar className="w-3 h-3" /> {b.date}
                            </span>
                          ) : (
                            <span className="text-xs text-amber-600">À planifier</span>
                          )}
                          {b.timeSlot && (
                            <span className="flex items-center gap-1 text-xs text-muted-foreground">
                              <Clock className="w-3 h-3" /> {b.timeSlot}
                            </span>
                          )}
                        </div>
                      </div>
                      <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full shrink-0 ${cfg.color}`}>
                        {cfg.label}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* ── Right: Checklist form ──────────────────────────────────────── */}
        {selected ? (
          <main className="flex-1 overflow-y-auto">
            {/* Mobile back */}
            <button onClick={() => setSelected(null)} className="md:hidden flex items-center gap-1.5 px-4 py-2.5 text-sm text-primary font-medium border-b bg-white w-full">
              <ChevronLeft className="w-4 h-4" /> Retour aux rendez-vous
            </button>

            <div className="max-w-2xl mx-auto p-4 space-y-6 pb-24">
              {/* Vehicle header */}
              <div className="bg-white rounded-2xl border p-4 space-y-3">
                <div className="flex items-start justify-between">
                  <div>
                    <h2 className="font-semibold text-base">{vehicleLabel(selected)}</h2>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-1 text-xs text-muted-foreground">
                      {selected.listingMileage && <span>{selected.listingMileage.toLocaleString('fr-FR')} km</span>}
                      {selected.listingFuel && <span className="capitalize">{selected.listingFuel}</span>}
                    </div>
                    {/* Buyer (requester) contact — most important for the technician */}
                    {(selected.requesterName || selected.requesterPhone) && (
                      <div className="mt-2 flex items-center gap-1.5 text-xs bg-blue-50 text-blue-700 rounded-lg px-2.5 py-1.5 w-fit">
                        <Phone className="w-3 h-3 shrink-0" />
                        <span className="font-medium">Demandeur :</span>
                        <span>{selected.requesterName ?? ''}{selected.requesterPhone ? ` · ${selected.requesterPhone}` : ''}</span>
                      </div>
                    )}
                    {/* Seller contact */}
                    {selected.sellerName && (
                      <div className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                        <span className="font-medium">Vendeur :</span>
                        <span>{selected.sellerName}{selected.sellerPhone ? ` · ${selected.sellerPhone}` : ''}</span>
                      </div>
                    )}
                    <div className="flex items-center gap-2 mt-2 text-xs text-muted-foreground">
                      {selected.date ? (
                        <><Calendar className="w-3.5 h-3.5" /> {formatDate(selected.date)}
                        {selected.timeSlot && <><span className="ml-1">à</span><Clock className="w-3.5 h-3.5" /> {selected.timeSlot}</>}</>
                      ) : (
                        <span className="text-amber-600 font-medium">⚠ Rendez-vous non encore planifié</span>
                      )}
                    </div>
                  </div>
                  <span className={`text-xs font-medium px-2.5 py-1 rounded-full ${(STATUS_CONFIG[selected.status] ?? STATUS_CONFIG.pending).color}`}>
                    {(STATUS_CONFIG[selected.status] ?? STATUS_CONFIG.pending).label}
                  </span>
                </div>

                {/* Thumbnail */}
                {selected.listingImages?.[0] && (
                  <img src={selected.listingImages[0]} alt={vehicleLabel(selected)}
                    className="w-full h-36 object-cover rounded-xl" />
                )}

                {/* Inspector name */}
                <div>
                  <label className="text-xs font-medium text-muted-foreground mb-1 block">Nom de l'inspecteur</label>
                  <Input value={inspName} onChange={e => setInspName(e.target.value)}
                    placeholder="Prénom Nom" className="h-9 text-sm" />
                </div>
              </div>

              {/* Checklist */}
              <div className="bg-white rounded-2xl border overflow-hidden">
                <div className="px-4 py-3 border-b bg-gray-50 flex items-center justify-between">
                  <h3 className="font-semibold text-sm">Bilan des 18 points</h3>
                  <div className="flex items-center gap-2 text-xs">
                    {counts.ok        && <span className="text-green-600 font-medium">{counts.ok} OK</span>}
                    {counts.attention && <span className="text-amber-600 font-medium">{counts.attention} ⚠</span>}
                    {counts.defaut    && <span className="text-red-600 font-medium">{counts.defaut} ✗</span>}
                    {counts.na        && <span className="text-gray-500">{counts.na} N/A</span>}
                  </div>
                </div>

                <div className="divide-y">
                  {CHECKLIST_ITEMS.map((item, idx) => {
                    const state = checklist[item.id];
                    return (
                      <div key={item.id} className="px-4 py-3 space-y-2">
                        <div className="flex items-center gap-3">
                          <span className="text-xs font-bold text-muted-foreground w-5 shrink-0">{idx + 1}</span>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium">{item.label}</p>
                            <p className="text-[11px] text-muted-foreground">{item.desc}</p>
                          </div>
                          {/* Status buttons */}
                          <div className="flex gap-1 shrink-0">
                            {(Object.entries(ITEM_STATUS_CONFIG) as [string, typeof ITEM_STATUS_CONFIG[keyof typeof ITEM_STATUS_CONFIG]][]).map(([key, cfg]) => {
                              const Icon = cfg.icon;
                              const active = state.status === key;
                              return (
                                <button key={key} onClick={() => setItemStatus(item.id as ChecklistId, key as ItemStatus)}
                                  title={cfg.label}
                                  className={`w-8 h-8 flex items-center justify-center rounded-lg border text-xs transition-all ${
                                    active ? `${cfg.cls} ring-2 ring-offset-1` : 'border-gray-200 bg-gray-50 text-gray-400 hover:bg-gray-100'
                                  }`}>
                                  <Icon className="w-3.5 h-3.5" />
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Note toggle */}
                        {state.status && state.status !== 'na' && (
                          <div className="ml-8">
                            {expandedNote === item.id || state.note ? (
                              <Input
                                value={state.note}
                                onChange={e => setItemNote(item.id as ChecklistId, e.target.value)}
                                onFocus={() => setExpandedNote(item.id)}
                                placeholder="Remarque (optionnel)…"
                                className="h-8 text-xs"
                              />
                            ) : (
                              <button onClick={() => setExpandedNote(item.id)}
                                className="text-xs text-muted-foreground hover:text-foreground underline underline-offset-2">
                                + Ajouter une remarque
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Scanner result upload */}
              <div className="bg-white rounded-2xl border p-4 space-y-3">
                <h3 className="font-semibold text-sm">Résultat du scanner OBD</h3>
                <p className="text-xs text-muted-foreground">
                  Photographiez l'écran du scanner ou le rapport imprimé et téléversez-le ici.
                </p>

                <input type="file" accept="image/*" capture="environment"
                  ref={scannerInputRef} className="hidden"
                  onChange={handleScannerPick} />

                {scannerPreview ? (
                  <div className="relative">
                    <img src={scannerPreview} alt="Résultat scanner"
                      className="w-full h-48 object-contain rounded-xl border bg-gray-50" />
                    <button onClick={() => scannerInputRef.current?.click()}
                      className="absolute bottom-2 right-2 bg-white border rounded-lg px-2 py-1 text-xs font-medium shadow hover:bg-gray-50">
                      Changer
                    </button>
                  </div>
                ) : (
                  <button onClick={() => scannerInputRef.current?.click()}
                    className="w-full h-32 border-2 border-dashed border-gray-200 rounded-xl flex flex-col items-center justify-center gap-2 hover:border-primary/40 hover:bg-primary/5 transition-colors">
                    <ImagePlus className="w-6 h-6 text-muted-foreground" />
                    <p className="text-xs text-muted-foreground">Ajouter une photo du scanner</p>
                  </button>
                )}
              </div>

              {/* Inspector notes */}
              <div className="bg-white rounded-2xl border p-4 space-y-3">
                <h3 className="font-semibold text-sm">Observations générales</h3>
                <Textarea
                  value={notes} onChange={e => setNotes(e.target.value)}
                  placeholder="Remarques globales, contexte, recommandations au vendeur…"
                  rows={4} className="text-sm resize-none" />
              </div>

              {/* Completion progress */}
              {!checklistComplete && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-xs text-amber-700">
                  {CHECKLIST_ITEMS.filter(i => checklist[i.id].status === null).length} point(s) restant(s) à évaluer avant de marquer comme terminé.
                </div>
              )}

              {/* Actions */}
              <div className="flex gap-3 pb-4">
                <Button variant="outline" className="flex-1"
                  disabled={submitting}
                  onClick={() => submit('in_progress')}>
                  {submitting ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                  Sauvegarder (en cours)
                </Button>
                <Button className="flex-1 bg-green-600 hover:bg-green-700 text-white"
                  disabled={submitting || !checklistComplete}
                  onClick={() => submit('completed')}>
                  {submitting ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <CheckCircle className="w-4 h-4 mr-2" />}
                  Marquer terminé
                </Button>
              </div>
            </div>
          </main>
        ) : (
          <main className="hidden md:flex flex-1 items-center justify-center text-center">
            <div>
              <ClipboardList className="w-14 h-14 mx-auto text-muted-foreground mb-4 opacity-30" />
              <p className="text-sm text-muted-foreground">Sélectionnez un rendez-vous pour commencer l'inspection</p>
            </div>
          </main>
        )}
      </div>
    </div>
  );
}
