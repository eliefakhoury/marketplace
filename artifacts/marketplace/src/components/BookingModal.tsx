import React, { useState } from 'react';
import { X, CalendarCheck, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { customFetch } from '@workspace/api-client-react';
import { useToast } from '@/hooks/use-toast';
import { useQueryClient } from '@tanstack/react-query';

interface BookingModalProps {
  listingId: number;
  listingTitle: string;
  onClose: () => void;
}

// Build today's date string for min attribute (YYYY-MM-DD)
function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

export default function BookingModal({ listingId, listingTitle, onClose }: BookingModalProps) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [date, setDate]    = useState('');
  const [time, setTime]    = useState('09:00');
  const [note, setNote]    = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!date || !time) return;
    setSaving(true);
    try {
      const scheduledAt = new Date(`${date}T${time}:00`).toISOString();
      await customFetch('/api/bookings', {
        method: 'POST',
        body: JSON.stringify({ listingId, scheduledAt, note: note.trim() || undefined }),
      });
      await qc.invalidateQueries({ queryKey: ['getMyBookings'] });
      toast({ title: 'Rendez-vous demandé ✓', description: 'Le vendeur sera informé de votre demande.' });
      onClose();
    } catch {
      toast({ title: 'Erreur', description: 'Impossible d\'envoyer la demande.', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />

      {/* Modal */}
      <div className="relative bg-card border border-border rounded-2xl shadow-2xl w-full max-w-md">
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-border">
          <div className="flex items-center gap-2">
            <CalendarCheck className="w-5 h-5 text-primary" />
            <h2 className="font-bold text-base">Demander un rendez-vous</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-muted transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Listing name */}
          <p className="text-sm text-muted-foreground leading-snug">
            Pour : <span className="font-semibold text-foreground">{listingTitle}</span>
          </p>

          {/* Date */}
          <div>
            <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground block mb-1.5">
              Date
            </label>
            <input
              type="date"
              value={date}
              min={todayStr()}
              onChange={e => setDate(e.target.value)}
              required
              className="w-full rounded-xl border border-border bg-background px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
          </div>

          {/* Time */}
          <div>
            <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground block mb-1.5">
              Heure
            </label>
            <input
              type="time"
              value={time}
              onChange={e => setTime(e.target.value)}
              required
              className="w-full rounded-xl border border-border bg-background px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
          </div>

          {/* Note */}
          <div>
            <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground block mb-1.5">
              Message (optionnel)
            </label>
            <textarea
              value={note}
              onChange={e => setNote(e.target.value)}
              placeholder="Ex : Je souhaite venir avec un mécanicien…"
              rows={3}
              maxLength={400}
              className="w-full rounded-xl border border-border bg-background px-4 py-2.5 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
          </div>

          {/* Actions */}
          <div className="flex gap-3 pt-1">
            <Button type="button" variant="outline" className="flex-1" onClick={onClose} disabled={saving}>
              Annuler
            </Button>
            <Button type="submit" className="flex-1" disabled={!date || !time || saving}>
              {saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <CalendarCheck className="w-4 h-4 mr-2" />}
              Envoyer la demande
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
