import React, { useState, useEffect } from 'react';
import {
  X, KeyRound, Car, Loader2,
  ChevronLeft, ChevronRight,
  User, Building2, Truck, CalendarDays, MapPin, Clock,
} from 'lucide-react';
import { customFetch } from '@workspace/api-client-react';
import { useToast } from '@/hooks/use-toast';
import { useQueryClient } from '@tanstack/react-query';

export interface RentalBookingBranch {
  id: string; name: string; city: string; address?: string;
}

interface Props {
  listing: any;
  dealerId: number;
  logoUrl?: string | null;
  branches?: RentalBookingBranch[];
  brandCta?: string | null;
  brandCtaRadius?: string;
  brandCtaTextColor?: string;
  brandCtaKind?: 'solid' | 'ghost' | 'modern';
  brandCtaHover?: string;
  cardRad?: number;
  user: any;
  onClose: () => void;
}

type DriverOpt = 'with' | 'without';
type ModeOpt   = 'pickup' | 'delivery';

function todayStr() { return new Date().toISOString().slice(0, 10); }

function addDays(d: string, n: number) {
  const dt = new Date(d + 'T12:00:00');
  dt.setDate(dt.getDate() + n);
  return dt.toISOString().slice(0, 10);
}

function fmtShort(d: string) {
  return new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });
}

export default function RentalBookingModal({
  listing, dealerId, logoUrl,
  branches = [],
  brandCta = null,
  brandCtaRadius,
  brandCtaTextColor = '#ffffff',
  brandCtaHover = 'lighten',
  cardRad = 0,
  user, onClose,
}: Props) {
  const { toast } = useToast();
  const qc = useQueryClient();

  const minDays   = Math.max(1, listing.rentalMinDays ?? 1);
  const dailyRate = listing.dailyRate ?? 0;
  const ctaBg     = brandCta ?? '#2563eb';

  const [driver,   setDriver]   = useState<DriverOpt>('without');
  const [mode,     setMode]     = useState<ModeOpt>('pickup');
  const [addr,     setAddr]     = useState('');
  const [branchId, setBranchId] = useState(branches.length === 1 ? branches[0].id : '');
  const [start,        setStart]        = useState('');
  const [startTime,    setStartTime]    = useState('08:00');
  const [days,         setDays]         = useState(minDays);
  const [calMonth,     setCalMonth]     = useState(() => { const d = new Date(); d.setDate(1); return d; });
  const [unavailDates, setUnavailDates] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!listing.id) return;
    customFetch(`/api/bookings/rental-unavailable?listingId=${listing.id}`)
      .then((ranges: any) => {
        const blocked = new Set<string>();
        for (const { start: s, end: e } of ranges as { start: string; end: string }[]) {
          const cur = new Date(s + 'T12:00:00');
          const endD = new Date(e + 'T12:00:00');
          while (cur <= endD) {
            blocked.add(cur.toISOString().slice(0, 10));
            cur.setDate(cur.getDate() + 1);
          }
        }
        setUnavailDates(blocked);
      })
      .catch(() => { /* silent — no availability data means all dates selectable */ });
  }, [listing.id]);
  const [note,     setNote]     = useState('');
  const [saving,   setSaving]   = useState(false);

  const today      = todayStr();
  const end        = start ? addDays(start, days) : '';
  const totalPrice = dailyRate * days;

  const modalRad = cardRad ? { borderRadius: `${cardRad}px` } : undefined;
  const ctaStyle: React.CSSProperties = {
    backgroundColor: ctaBg,
    color: brandCtaTextColor,
    ...(brandCtaRadius ? { borderRadius: brandCtaRadius } : {}),
  };
  const hoverCls = brandCtaHover === 'lift'
    ? 'hover:-translate-y-0.5 hover:shadow-lg transition-all duration-200'
    : brandCtaHover === 'grow'
    ? 'hover:scale-[1.02] transition-transform duration-200'
    : 'transition-colors hover:opacity-90';

  // Calendar
  const yr  = calMonth.getFullYear();
  const mo  = calMonth.getMonth();
  const firstWeekday = new Date(yr, mo, 1).getDay(); // 0=Sun
  const blank = firstWeekday === 0 ? 6 : firstWeekday - 1; // Mon-based
  const dim   = new Date(yr, mo + 1, 0).getDate();
  const monthLabel = calMonth.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });

  const prevMonth = () => setCalMonth(m => { const n = new Date(m); n.setMonth(n.getMonth() - 1); return n; });
  const nextMonth = () => setCalMonth(m => { const n = new Date(m); n.setMonth(n.getMonth() + 1); return n; });

  const canSubmit = !!(
    start &&
    days >= minDays &&
    (driver === 'with' || mode === 'pickup' || addr.trim())
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit || saving) return;
    setSaving(true);
    try {
      const scheduledAt = new Date(`${start}T${startTime}:00`).toISOString();

      const selectedBranch = branches.find(b => b.id === branchId);
      const lines = [
        '📋 Demande de location',
        `🚗 ${listing.title}`,
        '',
        driver === 'with'
          ? '👤 Avec chauffeur'
          : mode === 'pickup'
          ? `🏢 Retrait en agence${selectedBranch ? ` — ${selectedBranch.name}${selectedBranch.city ? ` (${selectedBranch.city})` : ''}` : ''}`
          : `🚚 Livraison à domicile — ${addr.trim()}`,
        '',
        `📅 Début : ${new Date(start + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })} à ${startTime}`,
        `📅 Fin   : ${new Date(end   + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })} (${days} jour${days > 1 ? 's' : ''})`,
        dailyRate > 0 ? `💰 Estimation : ${totalPrice.toLocaleString('fr-FR')} FCFA (${dailyRate.toLocaleString('fr-FR')} × ${days}j)` : '',
        mode === 'delivery' ? '⚠️  Frais de livraison à confirmer par le loueur.' : '',
        note.trim() ? `\n💬 ${note.trim()}` : '',
      ].filter(Boolean).join('\n');

      const body: Record<string, unknown> = {
        scheduledAt,
        note: lines,
        listingId: listing.id,
        dealerId,
        bookingKind: 'rental',
        rentalDays: days,
        rentalMode: driver === 'with' ? 'driver' : mode,
        rentalEndDate: end, // client-local calendar date (YYYY-MM-DD)
      };
      if (driver === 'without' && mode === 'pickup' && branchId) body.branchId = branchId;

      await customFetch('/api/bookings', { method: 'POST', body: JSON.stringify(body) });
      await qc.invalidateQueries({ queryKey: ['getMyBookings'] });
      toast({ title: 'Demande envoyée ✓', description: 'Le loueur vous contactera pour confirmer.' });
      onClose();
    } catch {
      toast({ title: 'Erreur', description: "Impossible d'envoyer la demande. Réessayez.", variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  /* ─────────────────────── Shared card class helper ──────────────────────── */
  const optCard = (active: boolean) =>
    `flex flex-col items-center gap-2 p-4 rounded-xl border-2 transition-all text-sm font-medium cursor-pointer select-none
     ${active ? '' : 'border-border hover:border-muted-foreground/30 bg-muted/30'}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />

      {/* Panel */}
      <div
        className="relative bg-card border border-border rounded-2xl shadow-2xl w-full max-w-md md:max-w-2xl max-h-[92vh] overflow-y-auto"
        style={modalRad}
      >
        {/* ── Header ── */}
        <div className="flex items-center justify-between p-5 border-b border-border sticky top-0 bg-card z-10">
          <div className="flex items-center gap-3 min-w-0">
            {logoUrl && (
              <img src={logoUrl} alt="" className="w-9 h-9 rounded-full object-cover border border-border shrink-0" />
            )}
            <div className="min-w-0">
              <h2 className="font-bold text-base">Réserver ce véhicule</h2>
              <p className="text-xs text-muted-foreground truncate">{listing.title}</p>
            </div>
          </div>
          <button type="button" onClick={onClose}
            className="w-8 h-8 shrink-0 flex items-center justify-center rounded-full hover:bg-muted transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* ── Not logged in ── */}
        {!user ? (
          <div className="p-8 text-center space-y-3">
            <div className="w-12 h-12 rounded-full bg-muted flex items-center justify-center mx-auto">
              <KeyRound className="w-5 h-5 text-muted-foreground" />
            </div>
            <p className="font-semibold">Connectez-vous pour réserver</p>
            <p className="text-sm text-muted-foreground">
              Vous devez être connecté pour envoyer une demande de location.
            </p>
            <a href="/login"
              className={`inline-block mt-2 px-5 py-2 rounded-lg text-sm font-semibold ${hoverCls}`}
              style={ctaStyle}>
              Se connecter
            </a>
          </div>
        ) : (

          <form onSubmit={handleSubmit} className="p-5 md:p-6 space-y-6">

            {/* ── 1. Chauffeur ── */}
            <div className="space-y-2">
              <p className="text-sm font-semibold">Chauffeur</p>
              <div className="grid grid-cols-2 gap-3">
                <button type="button" onClick={() => setDriver('without')}
                  className={optCard(driver === 'without')}
                  style={driver === 'without' ? { borderColor: ctaBg, backgroundColor: ctaBg + '10' } : {}}>
                  <Car className="w-5 h-5" style={driver === 'without' ? { color: ctaBg } : {}} />
                  <span>Sans chauffeur</span>
                  <span className="text-xs text-muted-foreground font-normal">Je conduis moi-même</span>
                </button>
                <button type="button" onClick={() => setDriver('with')}
                  className={optCard(driver === 'with')}
                  style={driver === 'with' ? { borderColor: ctaBg, backgroundColor: ctaBg + '10' } : {}}>
                  <User className="w-5 h-5" style={driver === 'with' ? { color: ctaBg } : {}} />
                  <span>Avec chauffeur</span>
                  <span className="text-xs text-muted-foreground font-normal">Inclus dans la location</span>
                </button>
              </div>
            </div>

            {/* ── 2. Mode de réception (sans chauffeur only) ── */}
            {driver === 'without' && (
              <div className="space-y-3">
                <p className="text-sm font-semibold">Mode de réception</p>
                <div className="grid grid-cols-2 gap-3">
                  <button type="button" onClick={() => setMode('pickup')}
                    className={optCard(mode === 'pickup')}
                    style={mode === 'pickup' ? { borderColor: ctaBg, backgroundColor: ctaBg + '10' } : {}}>
                    <Building2 className="w-5 h-5" style={mode === 'pickup' ? { color: ctaBg } : {}} />
                    <span>Retrait en agence</span>
                    <span className="text-xs text-muted-foreground font-normal">Je viens chercher le véhicule</span>
                  </button>
                  <button type="button" onClick={() => setMode('delivery')}
                    className={optCard(mode === 'delivery')}
                    style={mode === 'delivery' ? { borderColor: ctaBg, backgroundColor: ctaBg + '10' } : {}}>
                    <Truck className="w-5 h-5" style={mode === 'delivery' ? { color: ctaBg } : {}} />
                    <span>Livraison à domicile</span>
                    <span className="text-xs text-muted-foreground font-normal">Payante — tarif à confirmer</span>
                  </button>
                </div>

                {/* Branch picker for pickup */}
                {mode === 'pickup' && branches.length > 1 && (
                  <div className="space-y-1">
                    <label className="text-xs text-muted-foreground">Succursale de retrait</label>
                    <select value={branchId} onChange={e => setBranchId(e.target.value)} required
                      className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2"
                      style={{ ['--tw-ring-color' as any]: ctaBg + '66' }}>
                      <option value="">Choisir une succursale…</option>
                      {branches.map(b => (
                        <option key={b.id} value={b.id}>{b.name}{b.city ? ` — ${b.city}` : ''}</option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Delivery address */}
                {mode === 'delivery' && (
                  <div className="space-y-1">
                    <label className="text-xs text-muted-foreground flex items-center gap-1">
                      <MapPin className="w-3 h-3" /> Adresse de livraison
                    </label>
                    <input type="text" value={addr} onChange={e => setAddr(e.target.value)} required
                      placeholder="Votre adresse complète (quartier, rue…)"
                      className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2"
                      style={{ ['--tw-ring-color' as any]: ctaBg + '66' }} />
                    <p className="text-[11px] text-amber-600">
                      ⚠️ Les frais de livraison seront communiqués par le loueur lors de la confirmation.
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* ── 3. Période de location ── */}
            <div className="space-y-3">
              <p className="text-sm font-semibold flex items-center gap-1.5">
                <CalendarDays className="w-4 h-4" /> Période de location
              </p>

              {/* Mini calendar */}
              <div className="rounded-xl border border-border p-3 bg-muted/20">
                {/* Month nav */}
                <div className="flex items-center justify-between mb-3 px-1">
                  <button type="button" onClick={prevMonth}
                    className="w-7 h-7 flex items-center justify-center rounded-full hover:bg-muted transition-colors">
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <span className="text-sm font-medium capitalize">{monthLabel}</span>
                  <button type="button" onClick={nextMonth}
                    className="w-7 h-7 flex items-center justify-center rounded-full hover:bg-muted transition-colors">
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
                {/* Weekday headers */}
                <div className="grid grid-cols-7 mb-1">
                  {['Lun','Mar','Mer','Jeu','Ven','Sam','Dim'].map(d => (
                    <div key={d} className="text-center text-[10px] text-muted-foreground font-medium py-1">{d}</div>
                  ))}
                </div>
                {/* Day cells */}
                <div className="grid grid-cols-7 gap-0.5">
                  {Array.from({ length: blank }).map((_, i) => <div key={`b${i}`} />)}
                  {Array.from({ length: dim }).map((_, i) => {
                    const n = i + 1;
                    const ds = `${yr}-${String(mo + 1).padStart(2, '0')}-${String(n).padStart(2, '0')}`;
                    const past    = ds < today;
                    const booked  = unavailDates.has(ds);
                    const blocked = past || booked;
                    const sel     = ds === start;
                    const inRng   = start && end && ds > start && ds < end;
                    return (
                      <button key={n} type="button" disabled={blocked}
                        onClick={() => setStart(ds)}
                        title={booked ? 'Véhicule déjà réservé ce jour' : undefined}
                        className={[
                          'w-full aspect-square rounded-lg text-xs flex items-center justify-center transition-colors relative',
                          blocked ? 'cursor-not-allowed' : 'hover:bg-muted cursor-pointer',
                          past    ? 'text-muted-foreground/30' : '',
                          booked  ? 'text-muted-foreground/40 line-through' : '',
                          sel     ? 'font-bold text-white' : '',
                          inRng   ? 'bg-muted/60' : '',
                        ].join(' ')}
                        style={sel ? { backgroundColor: ctaBg } : {}}>
                        {n}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Days stepper + summary */}
              <div className="flex items-start gap-3">
                <div className="shrink-0">
                  <label className="text-xs text-muted-foreground block mb-1.5">Durée</label>
                  <div className="flex items-center gap-2">
                    <button type="button" disabled={days <= minDays}
                      onClick={() => setDays(d => Math.max(minDays, d - 1))}
                      className="w-9 h-9 rounded-lg border border-border flex items-center justify-center text-lg font-bold hover:bg-muted disabled:opacity-30 transition-colors">
                      −
                    </button>
                    <span className="w-14 text-center font-bold text-lg">
                      {days}<span className="text-xs font-normal text-muted-foreground ml-0.5">j</span>
                    </span>
                    <button type="button"
                      onClick={() => setDays(d => d + 1)}
                      className="w-9 h-9 rounded-lg border border-border flex items-center justify-center text-lg font-bold hover:bg-muted transition-colors">
                      +
                    </button>
                  </div>
                  {minDays > 1 && (
                    <p className="text-[10px] text-muted-foreground mt-1 text-center">min. {minDays}j</p>
                  )}
                </div>

                {start ? (
                  <div className="flex-1 rounded-xl border border-border px-3 py-2.5 bg-muted/30 text-sm space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="text-muted-foreground">Début</span>
                      <span className="font-semibold">{fmtShort(start)}</span>
                    </div>
                    <div className="flex justify-between text-xs">
                      <span className="text-muted-foreground">Fin</span>
                      <span className="font-semibold">{fmtShort(end)}</span>
                    </div>
                    {dailyRate > 0 && (
                      <div className="flex justify-between text-sm border-t border-border/50 pt-1.5">
                        <span className="text-muted-foreground">Total estimé</span>
                        <span className="font-bold" style={{ color: ctaBg }}>
                          {totalPrice.toLocaleString('fr-FR')} FCFA
                        </span>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="flex-1 text-xs text-muted-foreground self-center">
                    ← Sélectionnez une date de début dans le calendrier
                  </p>
                )}
              </div>
            </div>

            {/* ── 3b. Start time ── */}
            <div className="space-y-1.5">
              <label className="text-sm font-semibold flex items-center gap-1.5">
                <Clock className="w-4 h-4" />
                {driver === 'with'
                  ? 'Heure de prise en charge souhaitée'
                  : mode === 'delivery'
                  ? 'Heure de livraison souhaitée'
                  : 'Heure de récupération souhaitée'}
              </label>
              <input
                type="time"
                value={startTime}
                onChange={e => setStartTime(e.target.value)}
                className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm focus:outline-none focus:ring-2"
                style={{ ['--tw-ring-color' as any]: ctaBg + '66' }}
              />
              {driver === 'with' && (
                <p className="text-[11px] text-muted-foreground">
                  Le chauffeur confirmera l'heure exacte au moment de l'acceptation.
                </p>
              )}
            </div>

            {/* ── 4. Note ── */}
            <div className="space-y-1.5">
              <label className="text-sm font-semibold">
                Message <span className="font-normal text-muted-foreground">(optionnel)</span>
              </label>
              <textarea rows={3} value={note} onChange={e => setNote(e.target.value)} maxLength={400}
                placeholder="Questions, préférences, horaires de disponibilité…"
                className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm resize-none focus:outline-none focus:ring-2"
                style={{ ['--tw-ring-color' as any]: ctaBg + '66' }} />
            </div>

            {/* Caution notice */}
            {listing.rentalDeposit > 0 && (
              <p className="text-[11px] text-muted-foreground bg-muted/30 rounded-lg px-3 py-2">
                💳 Caution requise : <strong>{(listing.rentalDeposit as number).toLocaleString('fr-FR')} FCFA</strong> — remboursée au retour.
              </p>
            )}

            {/* Submit */}
            <button type="submit" disabled={saving || !canSubmit}
              className={`w-full py-3 rounded-xl text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-50 ${hoverCls}`}
              style={ctaStyle}>
              {saving
                ? <><Loader2 className="w-4 h-4 animate-spin" /> Envoi en cours…</>
                : <><CalendarDays className="w-4 h-4" /> Envoyer la demande de réservation</>
              }
            </button>

            <p className="text-[11px] text-center text-muted-foreground">
              {!start
                ? 'Sélectionnez une date de début pour continuer.'
                : !canSubmit && mode === 'delivery' && !addr.trim()
                ? 'Veuillez renseigner votre adresse de livraison.'
                : 'Le loueur vous contactera pour confirmer les détails.'}
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
