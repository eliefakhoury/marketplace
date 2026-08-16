import React, { useState, useEffect, useMemo } from 'react';
import { X, CalendarCheck, Loader2, MapPin, AlertTriangle, Clock, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { customFetch, ApiError } from '@workspace/api-client-react';
import { useToast } from '@/hooks/use-toast';
import { useQueryClient } from '@tanstack/react-query';

export type BookingBranch = {
  id: string;
  name: string;
  city: string;
  address?: string;
  phone?: string;
  /** Opening hours JSON (same format as dealer.openingHours) */
  openingHours?: string | null;
  /** Whether this branch blocks outside opening hours */
  blockOutside?: boolean;
};

interface AvailBlock { date: string; startTime: string | null; endTime: string | null; branchId: string | null; }
interface AvailData  { blocks: AvailBlock[]; openingHours: string | null; blockOutsideHours: boolean; }

interface BookingModalProps {
  /** Pass either listingId or dealerId — not both */
  listingId?: number;
  dealerId?: number;
  title: string;
  branches?: BookingBranch[];
  preselectedBranchId?: string;
  onClose: () => void;
  /** Dealer logo shown top-left of the pop-up */
  logoUrl?: string | null;
  /** Optional dealer brand theme */
  brandPrimary?: string | null;
  cardRad?: number;
  brandCta?: string | null;
  brandCtaKind?: 'solid' | 'ghost' | 'modern';
  brandCtaRadius?: string;
  brandCtaTextColor?: string;
  brandCtaHover?: string;
}

function todayStr() { return new Date().toISOString().slice(0, 10); }

const _JS_DAY_NAMES = ['Dim','Lun','Mar','Mer','Jeu','Ven','Sam'] as const;
const _FR_DAY_SHORT: Record<string, string> = { Lun:'lun', Mar:'mar', Mer:'mer', Jeu:'jeu', Ven:'ven', Sam:'sam', Dim:'dim' };

function parseHoursMap(json: string | null | undefined): Record<string, { open: boolean; from: string; to: string }> {
  if (!json) return {};
  try {
    const rows: Array<{ day: string; open: boolean; from: string; to: string }> = JSON.parse(json);
    return Object.fromEntries(rows.map(r => [r.day, r]));
  } catch { return {}; }
}

export default function BookingModal({
  listingId, dealerId, title,
  branches = [], preselectedBranchId,
  onClose, logoUrl = null,
  brandPrimary = null, cardRad = 0,
  brandCta = null, brandCtaKind = 'solid', brandCtaRadius, brandCtaTextColor = '#ffffff', brandCtaHover = 'lighten',
}: BookingModalProps) {
  const modalRadStyle  = cardRad ? { borderRadius: `${cardRad}px` } : undefined;
  const fieldStyle: React.CSSProperties | undefined = (brandPrimary || cardRad)
    ? {
        ...(cardRad ? { borderRadius: `${Math.min(cardRad, 14)}px` } : {}),
        ...(brandPrimary ? { ['--tw-ring-color' as any]: brandPrimary + '66' } : {}),
      }
    : undefined;
  const hoverCls = brandCtaHover === 'lift' ? 'hover:-translate-y-0.5 hover:shadow-lg transition-all duration-200'
    : brandCtaHover === 'grow' ? 'hover:scale-[1.02] transition-transform duration-200'
    : 'transition-colors hover:opacity-90';

  const { toast } = useToast();
  const qc = useQueryClient();
  const [date, setDate]     = useState('');
  const [time, setTime]     = useState('');
  const [calMonth, setCalMonth] = useState(() => { const d = new Date(); d.setDate(1); return d; });
  const [note, setNote]     = useState('');
  const [saving, setSaving] = useState(false);
  const [branchId, setBranchId] = useState<string>(
    preselectedBranchId ?? (branches.length === 1 ? branches[0].id : '')
  );
  const [avData, setAvData] = useState<AvailData | null>(null);

  const selectedBranch = branches.find(b => b.id === branchId);
  const needsBranch    = branches.length > 1 && !branchId;

  // ── Fetch availability when dealerId or selected branch changes ──────────────
  useEffect(() => {
    if (!dealerId) return;
    const month = `${calMonth.getFullYear()}-${String(calMonth.getMonth() + 1).padStart(2, '0')}`;
    const qs = new URLSearchParams({ month });
    if (branchId) qs.set('branchId', branchId);
    let cancelled = false;
    setAvData(null); // clear stale data from the previous month/branch while loading
    fetch(`/api/dealers/${dealerId}/availability?${qs}`)
      .then(r => r.ok ? r.json() : null)
      .then((d: AvailData | null) => { if (!cancelled && d) setAvData(d); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [dealerId, branchId, `${calMonth.getFullYear()}-${calMonth.getMonth()}`]);
  // While availability for the displayed month is loading, days must not be selectable
  const avLoading = !!dealerId && !avData;

  // ── Availability helpers ─────────────────────────────────────────────────────
  const hoursMap = useMemo(() => parseHoursMap(avData?.openingHours), [avData?.openingHours]);

  const getHoursRow = (d: string) => {
    const dayName = _JS_DAY_NAMES[new Date(d + 'T12:00:00').getDay()];
    return hoursMap[dayName] ?? null;
  };

  const closedWeekdays: string[] = useMemo(() => {
    if (!avData?.blockOutsideHours) return [];
    return Object.entries(hoursMap)
      .filter(([, r]) => !r.open)
      .map(([day]) => _FR_DAY_SHORT[day] ?? day);
  }, [avData?.blockOutsideHours, hoursMap]);

  const isDateScheduleClosed = (d: string): boolean => {
    if (!avData?.blockOutsideHours) return false;
    const row = getHoursRow(d);
    return !!row && !row.open;
  };

  const slotsForDate = (d: string): AvailBlock[] =>
    (avData?.blocks ?? []).filter(b => b.date === d);

  const isDateFullyBlocked = (d: string): boolean =>
    slotsForDate(d).some(b => b.startTime == null) || isDateScheduleClosed(d);

  const isTimeSlotBlocked = (d: string, t: string): boolean =>
    slotsForDate(d).some(b => b.startTime != null && t >= b.startTime! && t < b.endTime!);

  const isTimeOutsideHours = (d: string, t: string): boolean => {
    if (!avData?.blockOutsideHours) return false;
    const row = getHoursRow(d);
    if (!row || !row.open) return false; // fully closed — handled by isDateScheduleClosed
    return t < row.from || t >= row.to;
  };

  // ── Selectable time slots (30-min steps within opening hours, blocked slots removed) ──
  const timeSlots: string[] = useMemo(() => {
    if (!date || isDateFullyBlocked(date)) return [];
    const row = getHoursRow(date);
    const from = row && row.open ? row.from : '08:00';
    const to   = row && row.open ? row.to   : '18:00';
    const toMin = (t: string) => parseInt(t.slice(0, 2), 10) * 60 + parseInt(t.slice(3, 5), 10);
    const pad = (n: number) => String(n).padStart(2, '0');
    const out: string[] = [];
    const isToday = date === todayStr();
    const nowMin = isToday ? new Date().getHours() * 60 + new Date().getMinutes() : -1;
    const blocks = (avData?.blocks ?? []).filter(b => b.date === date && b.startTime != null);
    for (let m = toMin(from); m + 30 <= toMin(to); m += 30) {
      const t    = `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
      const tEnd = `${pad(Math.floor((m + 30) / 60))}:${pad((m + 30) % 60)}`;
      if (m <= nowMin) continue; // past slots today
      // Exclude slots that overlap any manually blocked interval
      if (blocks.some(b => t < b.endTime! && tEnd > b.startTime!)) continue;
      out.push(t);
    }
    return out;
  }, [date, avData]);
  const timeOk = !!time && timeSlots.includes(time);

  // Reset selected time when the date changes or the slot disappears
  useEffect(() => {
    if (time && !timeSlots.includes(time)) setTime('');
  }, [date, timeSlots.join(',')]);

  // Derived warnings
  const dateBlocked     = date ? isDateFullyBlocked(date) : false;
  const timeSlotBlocked = date && time ? isTimeSlotBlocked(date, time) : false;
  const timeOutside     = date && time ? isTimeOutsideHours(date, time) : false;
  const hoursRow        = date ? getHoursRow(date) : null;
  const hardBlock       = dateBlocked || timeSlotBlocked;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!date || !timeOk || needsBranch || hardBlock || !note.trim()) return;
    setSaving(true);
    try {
      const scheduledAt = new Date(`${date}T${time}:00`).toISOString();
      const finalNote = [
        selectedBranch
          ? `Succursale : ${selectedBranch.name}${selectedBranch.city ? ` (${selectedBranch.city})` : ''}`
          : '',
        note.trim(),
      ].filter(Boolean).join('\n');
      const body: Record<string, unknown> = { scheduledAt, note: finalNote || undefined };
      if (listingId) body.listingId = listingId;
      if (dealerId)  body.dealerId  = dealerId;
      if (branchId)  body.branchId  = branchId;
      await customFetch('/api/bookings', { method: 'POST', body: JSON.stringify(body) });
      await qc.invalidateQueries({ queryKey: ['getMyBookings'] });
      toast({ title: 'Rendez-vous demandé ✓', description: 'Le vendeur sera informé de votre demande.' });
      onClose();
    } catch (err: unknown) {
      const is409   = err instanceof ApiError && err.status === 409;
      const isHours = is409 && (err as any).body?.error === 'OUTSIDE_OPENING_HOURS';
      toast({
        title: is409 ? (isHours ? 'Créneau non disponible' : 'Jour non disponible') : 'Erreur',
        description: is409
          ? (isHours
              ? "Ce créneau est en dehors des horaires d'ouverture. Choisissez un autre horaire."
              : 'Ce jour est bloqué par le vendeur. Choisissez une autre date.')
          : "Impossible d'envoyer la demande.",
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-card border border-border rounded-2xl shadow-2xl w-full max-w-md md:max-w-3xl max-h-[92vh] overflow-y-auto" style={modalRadStyle}>

        <div className="flex items-center justify-between p-5 border-b border-border">
          <div className="flex items-center gap-3">
            {logoUrl && (
              <img src={logoUrl} alt="" className="w-9 h-9 rounded-full object-cover border border-border flex-shrink-0" />
            )}
            <h2 className="font-bold text-base">Demander un rendez-vous</h2>
          </div>
          <button type="button" onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-muted transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 md:p-6 space-y-4">
          <p className="text-sm text-muted-foreground leading-snug">
            Pour : <span className="font-semibold text-foreground">{title}</span>
          </p>

          <div className="md:grid md:grid-cols-2 md:gap-6 space-y-4 md:space-y-0">
          <div className="space-y-4">
          {/* Branch selector — only when dealer has multiple outlets */}
          {branches.length > 1 && (
            <div>
              <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground flex items-center gap-1 mb-2">
                <MapPin className="w-3 h-3" />Succursale
              </label>
              <div className="space-y-1.5">
                {branches.map(b => (
                  <button key={b.id} type="button" onClick={() => { setBranchId(b.id); setTime(''); }}
                    className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border text-left transition-all focus:outline-none ${
                      branchId === b.id
                        ? (brandPrimary ? '' : 'border-primary bg-primary/5')
                        : 'border-border hover:border-primary/40 hover:bg-muted/50'
                    }`}
                    style={{
                      ...(cardRad ? { borderRadius: `${Math.min(cardRad, 14)}px` } : {}),
                      ...(branchId === b.id && brandPrimary ? { borderColor: brandPrimary, backgroundColor: brandPrimary + '0d' } : {}),
                    }}>
                    <div className="min-w-0">
                      <p className="font-medium text-sm text-foreground leading-tight truncate">{b.name}</p>
                      <p className="text-xs text-muted-foreground truncate">{b.city}{b.address ? ` · ${b.address}` : ''}</p>
                    </div>
                    <div className={`w-4 h-4 rounded-full border-2 flex-shrink-0 transition-all ${
                      branchId === b.id ? (brandPrimary ? 'scale-110' : 'border-primary bg-primary scale-110') : 'border-muted-foreground/30'
                    }`}
                      style={branchId === b.id && brandPrimary ? { borderColor: brandPrimary, backgroundColor: brandPrimary } : undefined} />
                  </button>
                ))}
              </div>
              {needsBranch && (
                <p className="text-xs text-destructive mt-1.5">Veuillez choisir une succursale.</p>
              )}
            </div>
          )}

          {/* Date */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Date</label>
              {closedWeekdays.length > 0 && (
                <span className="flex items-center gap-1 text-[10px] text-muted-foreground">
                  <Clock className="w-3 h-3" />
                  Fermé : {closedWeekdays.join(', ')}
                </span>
              )}
            </div>
            {/* Inline month calendar */}
            <div className="rounded-xl border border-border p-3" style={fieldStyle}>
              <div className="flex items-center justify-between mb-2">
                <button type="button"
                  onClick={() => setCalMonth(m => new Date(m.getFullYear(), m.getMonth() - 1, 1))}
                  disabled={calMonth.getFullYear() === new Date().getFullYear() && calMonth.getMonth() === new Date().getMonth()}
                  className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-muted disabled:opacity-30 transition-colors">
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-sm font-semibold capitalize">
                  {calMonth.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}
                </span>
                <button type="button"
                  onClick={() => setCalMonth(m => new Date(m.getFullYear(), m.getMonth() + 1, 1))}
                  className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-muted transition-colors">
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-muted-foreground mb-1">
                {['lun','mar','mer','jeu','ven','sam','dim'].map(d => <span key={d}>{d}</span>)}
              </div>
              <div className="grid grid-cols-7 gap-1">
                {(() => {
                  const y = calMonth.getFullYear(), mo = calMonth.getMonth();
                  const firstDow = (new Date(y, mo, 1).getDay() + 6) % 7; // Monday-first
                  const daysIn = new Date(y, mo + 1, 0).getDate();
                  const cells: React.ReactNode[] = [];
                  for (let i = 0; i < firstDow; i++) cells.push(<span key={`e${i}`} />);
                  const today = todayStr();
                  for (let dnum = 1; dnum <= daysIn; dnum++) {
                    const ds = `${y}-${String(mo + 1).padStart(2, '0')}-${String(dnum).padStart(2, '0')}`;
                    const isPast = ds < today;
                    const unavailable = isDateFullyBlocked(ds);
                    const disabled = isPast || unavailable || avLoading;
                    const selected = date === ds;
                    cells.push(
                      <button key={ds} type="button" disabled={disabled}
                        onClick={() => { setDate(ds); setTime(''); }}
                        className={`h-9 md:h-10 rounded-lg text-sm font-medium transition-colors focus:outline-none ${
                          selected
                            ? (brandPrimary ? 'text-white' : 'bg-primary text-primary-foreground')
                            : disabled
                              ? 'text-muted-foreground/35 line-through cursor-not-allowed'
                              : 'hover:bg-muted'
                        } ${ds === today && !selected ? 'ring-1 ring-inset ring-border font-bold' : ''}`}
                        style={selected && brandPrimary ? { backgroundColor: brandPrimary } : undefined}>
                        {dnum}
                      </button>
                    );
                  }
                  return cells;
                })()}
              </div>
            </div>
            {date && isDateScheduleClosed(date) && (
              <p className="flex items-center gap-1.5 mt-1.5 text-xs text-destructive">
                <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
                Ce jour est fermé selon les horaires du concessionnaire.
              </p>
            )}
            {date && !isDateScheduleClosed(date) && slotsForDate(date).some(b => b.startTime == null) && (
              <p className="flex items-center gap-1.5 mt-1.5 text-xs text-destructive">
                <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
                Ce jour n'est pas disponible pour les rendez-vous.
              </p>
            )}
            {date && hoursRow?.open && avData?.blockOutsideHours && (
              <p className="flex items-center gap-1.5 mt-1.5 text-[11px] text-muted-foreground">
                <Clock className="w-3 h-3 flex-shrink-0" />
                Ouvert de {hoursRow.from} à {hoursRow.to}
              </p>
            )}
          </div>
          </div>

          <div className="space-y-4">
          {/* Time — selectable slots */}
          <div>
            <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground block mb-1.5">Heure</label>
            {!date ? (
              <p className="text-xs text-muted-foreground">Choisissez d'abord une date pour voir les horaires disponibles.</p>
            ) : dateBlocked ? (
              <p className="text-xs text-muted-foreground">Aucun horaire disponible ce jour-là.</p>
            ) : timeSlots.length === 0 ? (
              <p className="flex items-center gap-1.5 text-xs text-destructive">
                <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
                Plus aucun créneau disponible ce jour-là. Choisissez une autre date.
              </p>
            ) : (
              <div className="grid grid-cols-4 md:grid-cols-6 gap-1.5">
                {timeSlots.map(t => (
                  <button key={t} type="button" onClick={() => setTime(prev => prev === t ? '' : t)}
                    className={`px-2 py-2 rounded-lg border text-xs font-medium transition-colors focus:outline-none ${
                      time === t
                        ? (brandPrimary ? 'text-white' : 'border-primary bg-primary text-primary-foreground')
                        : 'border-border hover:border-primary/40 hover:bg-muted/50'
                    }`}
                    style={time === t && brandPrimary ? { backgroundColor: brandPrimary, borderColor: brandPrimary } : undefined}>
                    {t}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground block mb-1.5">Motif du rendez-vous *</label>
            <textarea value={note} onChange={e => setNote(e.target.value)} required
              placeholder="Ex : Essai routier, inspection avant achat, venir avec un mécanicien…"
              rows={3} maxLength={400}
              className="w-full rounded-xl border border-border bg-background px-4 py-2.5 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary/40" style={fieldStyle} />
            {!note.trim() && (
              <p className="text-[11px] text-muted-foreground mt-1">Indiquez la raison de votre visite pour envoyer la demande.</p>
            )}
          </div>
          </div>
          </div>

          <div className="flex gap-3 pt-1">
            <Button type="button" variant="outline" className="flex-1" onClick={onClose} disabled={saving}
              style={brandCta ? { borderRadius: brandCtaRadius } : undefined}>Annuler</Button>
            {brandCta ? (
              <button type="submit" disabled={!date || !timeOk || needsBranch || saving || hardBlock || !note.trim()}
                className={`flex-1 flex items-center justify-center text-sm font-semibold py-2.5 disabled:opacity-50 focus:outline-none ${hoverCls}`}
                style={brandCtaKind === 'modern'
                  ? { color: brandCta, border: `2px solid ${brandCta}`, backgroundColor: 'transparent', borderRadius: '9999px' }
                  : { backgroundColor: brandCta, color: brandCtaTextColor, borderRadius: brandCtaRadius }}>
                {saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <CalendarCheck className="w-4 h-4 mr-2" />}
                Envoyer la demande
              </button>
            ) : (
              <Button type="submit" className="flex-1" disabled={!date || !timeOk || needsBranch || saving || hardBlock || !note.trim()}>
                {saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <CalendarCheck className="w-4 h-4 mr-2" />}
                Envoyer la demande
              </Button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
