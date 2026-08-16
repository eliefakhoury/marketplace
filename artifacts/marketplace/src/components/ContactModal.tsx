import React, { useState } from 'react';
import { X, MessageCircle, Loader2, CheckCircle, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useStartConversation, useSendMessage, ApiError } from '@workspace/api-client-react';
import { useToast } from '@/hooks/use-toast';
import { useQueryClient } from '@tanstack/react-query';
import { useLocation } from 'wouter';

interface ContactModalProps {
  listingId: number;
  /** Where to send the user if identity verification is required (listing detail page) */
  listingPath?: string;
  /** Called instead of navigating when identity verification is required */
  onVerificationRequired?: () => void;
  /** Vehicle / listing title shown under the header */
  title: string;
  onClose: () => void;
  /** Dealer logo shown top-left of the pop-up */
  logoUrl?: string | null;
  /** Optional dealer brand theme (same contract as BookingModal) */
  brandPrimary?: string | null;
  cardRad?: number;
  brandCta?: string | null;
  brandCtaKind?: 'solid' | 'ghost' | 'modern';
  brandCtaRadius?: string;
  brandCtaTextColor?: string;
  brandCtaHover?: string;
}

export default function ContactModal({
  listingId, title, onClose, logoUrl = null, listingPath, onVerificationRequired,
  brandPrimary = null, cardRad = 0,
  brandCta = null, brandCtaKind = 'solid', brandCtaRadius, brandCtaTextColor = '#ffffff', brandCtaHover = 'lighten',
}: ContactModalProps) {
  const modalRadStyle = cardRad ? { borderRadius: `${cardRad}px` } : undefined;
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
  const [, setLocation] = useLocation();
  const startConversation = useStartConversation();
  const sendMessage = useSendMessage();
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [sentConvId, setSentConvId] = useState<number | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!message.trim() || saving) return;
    setSaving(true);
    try {
      const conv = await startConversation.mutateAsync({ data: { listingId } });
      await sendMessage.mutateAsync({ conversationId: conv.id, data: { body: message.trim() } });
      await qc.invalidateQueries({ queryKey: ['getConversations'] });
      setSentConvId(conv.id);
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 403) {
        // Identity verification required
        toast({ title: 'Vérification requise', description: 'Vérifiez votre identité pour contacter le vendeur.' });
        onClose();
        if (onVerificationRequired) onVerificationRequired();
        else setLocation(listingPath ?? `/listings/${listingId}`);
        return;
      }
      toast({ title: 'Erreur', description: "Impossible d'envoyer le message.", variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-card border border-border rounded-2xl shadow-2xl w-full max-w-md md:max-w-xl max-h-[92vh] overflow-y-auto" style={modalRadStyle}>

        <div className="flex items-center justify-between p-5 border-b border-border">
          <div className="flex items-center gap-3">
            {logoUrl && (
              <img src={logoUrl} alt="" className="w-9 h-9 rounded-full object-cover border border-border flex-shrink-0" />
            )}
            <h2 className="font-bold text-base">Nous écrire</h2>
          </div>
          <button type="button" onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-muted transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        {sentConvId != null ? (
          <div className="flex flex-col items-center gap-3 p-8 text-center">
            <div className="w-14 h-14 rounded-full bg-emerald-100 flex items-center justify-center">
              <CheckCircle className="w-7 h-7 text-emerald-600" />
            </div>
            <p className="font-semibold text-foreground">Message envoyé !</p>
            <p className="text-sm text-muted-foreground">
              La suite de la conversation se trouve dans vos messages.
            </p>
            <div className="flex gap-3 mt-2">
              <Button type="button" variant="outline" onClick={onClose}
                style={brandCta ? { borderRadius: brandCtaRadius } : undefined}>Fermer</Button>
              <button type="button" onClick={() => setLocation(`/messages/${sentConvId}`)}
                className={`flex items-center justify-center gap-2 px-5 py-2 text-sm font-semibold focus:outline-none ${brandCta ? '' : 'rounded-xl bg-primary text-primary-foreground'} ${hoverCls}`}
                style={brandCta
                  ? (brandCtaKind === 'modern'
                      ? { color: brandCta, border: `2px solid ${brandCta}`, backgroundColor: 'transparent', borderRadius: '9999px' }
                      : { backgroundColor: brandCta, color: brandCtaTextColor, borderRadius: brandCtaRadius })
                  : undefined}>
                <MessageCircle className="w-4 h-4" />
                Voir mes messages
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-5 space-y-4">
            <p className="text-sm text-muted-foreground leading-snug">
              Pour : <span className="font-semibold text-foreground">{title}</span>
            </p>

            <div>
              <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground block mb-1.5">Votre message *</label>
              <textarea value={message} onChange={e => setMessage(e.target.value)} required autoFocus
                placeholder="Ex : Bonjour, ce véhicule est-il toujours disponible ?"
                rows={5} maxLength={1000}
                className="w-full rounded-xl border border-border bg-background px-4 py-2.5 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary/40" style={fieldStyle} />
              <p className="text-[11px] text-muted-foreground mt-1">
                Après ce premier message, la conversation continue dans vos messages.
              </p>
            </div>

            <div className="flex gap-3 pt-1">
              <Button type="button" variant="outline" className="flex-1" onClick={onClose} disabled={saving}
                style={brandCta ? { borderRadius: brandCtaRadius } : undefined}>Annuler</Button>
              {brandCta ? (
                <button type="submit" disabled={!message.trim() || saving}
                  className={`flex-1 flex items-center justify-center text-sm font-semibold py-2.5 disabled:opacity-50 focus:outline-none ${hoverCls}`}
                  style={brandCtaKind === 'modern'
                    ? { color: brandCta, border: `2px solid ${brandCta}`, backgroundColor: 'transparent', borderRadius: '9999px' }
                    : { backgroundColor: brandCta, color: brandCtaTextColor, borderRadius: brandCtaRadius }}>
                  {saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Send className="w-4 h-4 mr-2" />}
                  Envoyer
                </button>
              ) : (
                <Button type="submit" className="flex-1" disabled={!message.trim() || saving}>
                  {saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Send className="w-4 h-4 mr-2" />}
                  Envoyer
                </Button>
              )}
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
