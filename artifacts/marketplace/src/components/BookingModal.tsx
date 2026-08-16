import React, { useState } from 'react';
import { X, CalendarCheck, Loader2, MapPin } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { customFetch, ApiError } from '@workspace/api-client-react';
import { useToast } from '@/hooks/use-toast';
import { useQueryClient } from '@tanstack/react-query';

export type BookingBranch = { id: string; name: string; city: string; address?: string; phone?: string };

interface BookingModalProps {
  /** Pass either listingId or dealerId — not both */
  listingId?: number;
  dealerId?: number;
  title: string; // listing title or dealer name
  branches?: BookingBranch[];
  preselectedBranchId?: string;
  onClose: () => void;
  /** Optional dealer brand theme (storefront) — falls back to marketplace defaults */
  brandPrimary?: string | null;
  cardRad?: number;
  brandCta?: string | null;
  brandCtaKind?: 'solid' | 'ghost' | 'modern';
  brandCtaRadius?: string;
  brandCtaTextColor?: string;
  brandCtaHover?: string;
}

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

export default function BookingModal({
  listingId, dealerId, title,
  branches = [], preselectedBranchId,
  onClose,
  brandPrimary = null, cardRad = 0,
  brandCta = null, brandCtaKind = 'solid', brandCtaRadius, brandCtaTextColor = '#ffffff', brandCtaHover = 'lighten',
}: BookingModalProps) {
  // Brand-aware styles (undefined = default marketplace styling)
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
  const [time, setTime]     = useState('09:00');
  const [note, setNote]     = useState('');
  const [saving, setSaving] = useState(false);
  const [branchId, setBranchId] = useState<string>(
    preselectedBranchId ?? (branches.length === 1 ? branches[0].id : '')
  );

  const selectedBranch = branches.find(b => b.id === branchId);
  const needsBranch = branches.length > 1 && !branchId;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!date || !time || needsBranch) return;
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
      await customFetch('/api/bookings', { method: 'POST', body: JSON.stringify(body) });
      await qc.invalidateQueries({ queryKey: ['getMyBookings'] });
      toast({ title: 'Rendez-vous demandé ✓', description: 'Le vendeur sera informé de votre demande.' });
      onClose();
    } catch (err: unknown) {
      const is409 = err instanceof ApiError && err.status === 409;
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
      <div className="relative bg-card border border-border rounded-2xl shadow-2xl w-full max-w-md max-h-[90vh] overflow-y-auto" style={modalRadStyle}>

        <div className="flex items-center justify-between p-5 border-b border-border">
          <div className="flex items-center gap-2">
            <CalendarCheck className={`w-5 h-5 ${brandPrimary ? '' : 'text-primary'}`} style={brandPrimary ? { color: brandPrimary } : undefined} />
            <h2 className="font-bold text-base">Demander un rendez-vous</h2>
          </div>
          <button type="button" onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-muted transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <p className="text-sm text-muted-foreground leading-snug">
            Pour : <span className="font-semibold text-foreground">{title}</span>
          </p>

          {/* Branch selector — only when dealer has multiple outlets */}
          {branches.length > 1 && (
            <div>
              <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground flex items-center gap-1 mb-2">
                <MapPin className="w-3 h-3" />Succursale
              </label>
              <div className="space-y-1.5">
                {branches.map(b => (
                  <button key={b.id} type="button" onClick={() => setBranchId(b.id)}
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

          <div>
            <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground block mb-1.5">Date</label>
            <input type="date" value={date} min={todayStr()} onChange={e => setDate(e.target.value)} required
              className="w-full rounded-xl border border-border bg-background px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40" style={fieldStyle} />
          </div>

          <div>
            <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground block mb-1.5">Heure</label>
            <input type="time" value={time} onChange={e => setTime(e.target.value)} required
              className="w-full rounded-xl border border-border bg-background px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40" style={fieldStyle} />
          </div>

          <div>
            <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground block mb-1.5">Message (optionnel)</label>
            <textarea value={note} onChange={e => setNote(e.target.value)}
              placeholder="Ex : Je souhaite venir avec un mécanicien…"
              rows={3} maxLength={400}
              className="w-full rounded-xl border border-border bg-background px-4 py-2.5 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary/40" style={fieldStyle} />
          </div>

          <div className="flex gap-3 pt-1">
            <Button type="button" variant="outline" className="flex-1" onClick={onClose} disabled={saving}
              style={brandCta ? { borderRadius: brandCtaRadius } : undefined}>Annuler</Button>
            {brandCta ? (
              <button type="submit" disabled={!date || !time || needsBranch || saving}
                className={`flex-1 flex items-center justify-center text-sm font-semibold py-2.5 disabled:opacity-50 focus:outline-none ${hoverCls}`}
                style={brandCtaKind === 'modern'
                  ? { color: brandCta, border: `2px solid ${brandCta}`, backgroundColor: 'transparent', borderRadius: '9999px' }
                  : { backgroundColor: brandCta, color: brandCtaTextColor, borderRadius: brandCtaRadius }}>
                {saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <CalendarCheck className="w-4 h-4 mr-2" />}
                Envoyer la demande
              </button>
            ) : (
              <Button type="submit" className="flex-1" disabled={!date || !time || needsBranch || saving}>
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
