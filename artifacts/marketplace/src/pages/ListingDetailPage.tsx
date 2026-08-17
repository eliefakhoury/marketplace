import React, { useEffect, useState } from 'react';
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine } from 'recharts';
import ReactMarkdown from 'react-markdown';
import { useParams, useLocation } from 'wouter';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import SeoHead from '@/components/SeoHead';
import { useGetListing, useIncrementListingView, useStartConversation, useGetDealer, useGetListings, useSendMessage, useGetConversations, customFetch } from '@workspace/api-client-react';
import { useAuth } from '@/hooks/useAuth';
import PriceDisplay from '@/components/PriceDisplay';
import { useCurrency } from '@/hooks/useCurrency';
import ContactModal from '@/components/ContactModal';
import VerificationRequiredGate from '@/components/VerificationRequiredGate';
import BookingModal from '@/components/BookingModal';
import { MapPin, Calendar, Gauge, MessageCircle, Phone, ShieldCheck, Settings, Loader2, Lock, Fuel, Zap, Building2, ExternalLink, CalendarCheck, Flag, X, ChevronDown, ChevronLeft, ChevronRight, Share2, Copy, Check, Eye, Heart, Tag, AlertTriangle, CheckCircle2, ClipboardCheck, XCircle, AlertCircle, Gavel, Clock, Clock3, Link, Printer, QrCode, Code2, CalendarDays, TrendingDown, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';

// ── Market price comparison hint ─────────────────────────────────────────────
function MarketPriceHint({ make, model, myPrice, myId }: { make: string; model: string; myPrice: number; myId: number }) {
  const { data } = useGetListings({ make, model, status: 'live', limit: 30 } as any);
  const { formatPrice } = useCurrency();
  const items: any[] = (data as any)?.items ?? [];
  const prices = items.filter((l: any) => l.id !== myId && Number(l.price) > 0).map((l: any) => Number(l.price));
  if (prices.length < 3) return null;
  const avg = Math.round(prices.reduce((a, b) => a + b, 0) / prices.length);
  const diff = Math.round(((myPrice - avg) / avg) * 100);
  if (Math.abs(diff) < 5) return null;
  const below = diff < 0;
  return (
    <p className={`text-xs font-medium mt-0.5 ${below ? 'text-emerald-600' : 'text-amber-600'}`}>
      {below ? `↓ ${Math.abs(diff)}% sous le prix du marché` : `↑ ${diff}% au-dessus du prix du marché`}
      <span className="text-muted-foreground font-normal ml-1">(moy. {formatPrice(avg)} · {prices.length} annonces similaires)</span>
    </p>
  );
}

// ── Description with "Voir plus" expand ──────────────────────────────────────
const DESCRIPTION_LIMIT = 400;
function DescriptionBlock({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  const long = text.length > DESCRIPTION_LIMIT;
  const shown = long && !expanded ? text.slice(0, DESCRIPTION_LIMIT).trimEnd() + '…' : text;
  return (
    <div>
      <div className="prose prose-sm max-w-none dark:prose-invert text-muted-foreground leading-relaxed">
        <ReactMarkdown>{shown}</ReactMarkdown>
      </div>
      {long && (
        <button
          type="button"
          onClick={() => setExpanded(v => !v)}
          className="mt-2 text-sm font-medium text-accent hover:underline focus:outline-none"
        >
          {expanded ? 'Voir moins ↑' : 'Voir plus ↓'}
        </button>
      )}
    </div>
  );
}

// ── Price history collapsible ────────────────────────────────────────────────
function PriceHistorySection({ priceHistory, currentPrice }: { priceHistory: string | null | undefined; currentPrice?: number }) {
  const [open, setOpen] = useState(false);
  const { formatPrice } = useCurrency();
  if (!priceHistory) return null;
  let entries: { price: number; changedAt: string }[] = [];
  try { entries = JSON.parse(priceHistory); } catch { return null; }
  if (!entries.length) return null;

  function fmtDayMonth(iso: string) {
    const d = new Date(iso);
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    return `${day}/${month}`;
  }

  // Build chart data: entries are historical prices (oldest first), append current price
  const sorted = [...entries].sort((a, b) => new Date(a.changedAt).getTime() - new Date(b.changedAt).getTime());
  const chartData = sorted.map(e => ({
    price: Number(e.price),
    label: fmtDayMonth(e.changedAt),
    dateIso: e.changedAt,
  }));
  // Append current price as last point if provided
  if (currentPrice != null) {
    chartData.push({ price: currentPrice, label: 'Actuel', dateIso: new Date().toISOString() });
  }

  const noChange = chartData.length <= 1;

  // Summary text
  let summaryText: string | null = null;
  if (!noChange && currentPrice != null) {
    const oldest = chartData[0].price;
    if (oldest > 0) {
      const diff = currentPrice - oldest;
      const pct = Math.round(Math.abs(diff / oldest) * 100);
      if (diff < 0) {
        summaryText = `Prix réduit de ${pct}% depuis la publication`;
      } else if (diff > 0) {
        summaryText = `Prix augmenté de ${formatPrice(diff)} depuis la publication`;
      } else {
        summaryText = 'Prix inchangé depuis la publication';
      }
    }
  }

  const CustomTooltip = ({ active, payload }: any) => {
    if (active && payload && payload.length) {
      const d = payload[0].payload;
      return (
        <div className="bg-popover border border-border rounded px-2 py-1 text-xs shadow-md">
          <p className="font-semibold text-foreground">{formatPrice(d.price)}</p>
          <p className="text-muted-foreground">{d.label}</p>
        </div>
      );
    }
    return null;
  };

  return (
    <div className="mt-1">
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors focus:outline-none"
      >
        <ChevronDown className={`w-3 h-3 transition-transform ${open ? 'rotate-180' : ''}`} />
        Historique des prix ({entries.length})
      </button>
      {open && (
        <div className="mt-2">
          {noChange ? (
            <p className="text-xs text-muted-foreground">Aucune variation de prix</p>
          ) : (
            <>
              <ResponsiveContainer width="100%" height={120}>
                <LineChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 10, fill: 'currentColor' }}
                    className="text-muted-foreground"
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis hide domain={['auto', 'auto']} />
                  <Tooltip content={<CustomTooltip />} />
                  {currentPrice != null && (
                    <ReferenceLine y={currentPrice} stroke="hsl(var(--accent))" strokeDasharray="3 3" strokeWidth={1} />
                  )}
                  <Line
                    type="monotone"
                    dataKey="price"
                    stroke="hsl(var(--accent))"
                    strokeWidth={2}
                    dot={{ r: 3, fill: 'hsl(var(--accent))', strokeWidth: 0 }}
                    activeDot={{ r: 4 }}
                  />
                </LineChart>
              </ResponsiveContainer>
              {summaryText && (
                <p className="text-xs text-muted-foreground mt-1">{summaryText}</p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

// ── Other listings from same seller ──────────────────────────────────────────
function SellerListings({ listing }: { listing: any }) {
  const sellerId = (listing as any).userId;
  const dealerId = (listing as any).dealerId;
  const dealerSlug = (listing as any).fromDealerSlug ?? (listing as any).dealerSlug;
  const { data } = useGetListings(
    (dealerId ? { dealerId, limit: 5 } : { sellerId, limit: 5 }) as any,
  );
  const { formatPrice } = useCurrency();
  const items: any[] = (data?.items ?? []).filter((l: any) => l.id !== listing.id).slice(0, 4);
  if (items.length === 0) return null;
  const seeAllUrl = dealerId
    ? `/dealers/${dealerSlug ?? dealerId}/storefront`
    : `/listings?sellerId=${sellerId}`;
  return (
    <div className="mt-10 pt-8 border-t">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-bold">Plus de ce {dealerId ? 'concessionnaire' : 'vendeur'}</h2>
        <a href={seeAllUrl} className="text-sm text-accent hover:underline font-medium">Voir tout →</a>
      </div>
      <div className="flex gap-3 overflow-x-auto pb-2 sm:grid sm:grid-cols-2 lg:grid-cols-4 sm:gap-4 sm:overflow-visible sm:pb-0 snap-x snap-mandatory sm:snap-none">
        {items.map((l: any) => {
          const img = l.images?.[0];
          return (
            <a key={l.id} href={`/listings/${l.id}`}
              className="bg-card border border-border rounded-xl overflow-hidden hover:shadow-md hover:border-accent/40 transition-all group flex-shrink-0 w-52 sm:w-auto snap-start">
              <div className="aspect-[4/3] bg-muted overflow-hidden">
                {img
                  ? <img src={`/api/objects/${img}`} alt={l.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                  : <div className="w-full h-full flex items-center justify-center text-muted-foreground text-xs">Pas d'image</div>}
              </div>
              <div className="p-3">
                <p className="text-sm font-semibold truncate">{l.title}</p>
                <p className="text-xs text-muted-foreground">{l.year}{l.mileage ? ` · ${l.mileage.toLocaleString('fr-FR')} km` : ''}</p>
                <p className="text-sm font-bold text-accent mt-1">{formatPrice(l.price ?? 0)}</p>
              </div>
            </a>
          );
        })}
      </div>
    </div>
  );
}

// ── Similar listings ──────────────────────────────────────────────────────────
function SimilarListings({ listing }: { listing: any }) {
  const price = Number(listing.price);
  const { data } = useGetListings({
    vehicleType: listing.vehicleType,
    make: listing.make,
    location: listing.location ?? undefined,
    ...(price > 0 ? { minPrice: Math.round(price * 0.75), maxPrice: Math.round(price * 1.25) } : {}),
    limit: 6,
  } as any);
  const { formatPrice } = useCurrency();
  const items: any[] = (data?.items ?? []).filter((l: any) => l.id !== listing.id).slice(0, 4);
  if (items.length === 0) return null;
  const seeAllUrl = `/listings?make=${encodeURIComponent(listing.make ?? '')}&vehicleType=${encodeURIComponent(listing.vehicleType ?? '')}${listing.location ? `&location=${encodeURIComponent(listing.location)}` : ''}`;
  return (
    <div className="mt-10 pt-8 border-t">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-xl font-bold">Annonces similaires</h2>
        <a href={seeAllUrl} className="text-sm text-accent hover:underline font-medium">Voir toutes →</a>
      </div>
      {/* Horizontal scroll on mobile, grid on sm+ */}
      <div className="flex gap-3 overflow-x-auto pb-2 sm:grid sm:grid-cols-2 lg:grid-cols-4 sm:gap-4 sm:overflow-visible sm:pb-0 snap-x snap-mandatory sm:snap-none">
        {items.map((l: any) => {
          const img = l.images?.[0];
          return (
            <a key={l.id} href={`/listings/${l.id}`}
              className="bg-card border border-border rounded-xl overflow-hidden hover:shadow-md hover:border-accent/40 transition-all group flex-shrink-0 w-52 sm:w-auto snap-start">
              <div className="aspect-[4/3] bg-muted overflow-hidden">
                {img
                  ? <img src={`/api/objects/${img}`} alt={l.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                  : <div className="w-full h-full flex items-center justify-center text-muted-foreground text-xs">Pas d'image</div>}
              </div>
              <div className="p-3">
                <p className="text-sm font-semibold truncate">{l.title}</p>
                <p className="text-xs text-muted-foreground">{l.year} · {l.mileage?.toLocaleString('fr-FR')} km</p>
                <p className="text-sm font-bold text-accent mt-1">{formatPrice(l.price ?? 0)}</p>
              </div>
            </a>
          );
        })}
      </div>
    </div>
  );
}

// ── Share button ───────────────────────────────────────────────────────────────
function ShareButton({ title, listingId }: { title: string; listingId: number }) {
  const [copied, setCopied] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [embedOpen, setEmbedOpen] = useState(false);
  const [embedCopied, setEmbedCopied] = useState(false);
  const { toast } = useToast();
  const url = window.location.href;
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(`${title} — ${url}`)}`;
  const facebookUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`;
  const twitterUrl = `https://twitter.com/intent/tweet?url=${encodeURIComponent(url)}&text=${encodeURIComponent(`${title} - AutoMoto`)}`;

  const handleCopy = () => {
    navigator.clipboard.writeText(url).then(() => {
      setCopied(true);
      toast({ title: 'Lien copié !' });
      setTimeout(() => setCopied(false), 2000);
    });
  };

  const handleNativeShare = () => {
    navigator.share({
      title: title,
      text: 'Voir cette annonce sur AutoMoto',
      url: window.location.href,
    }).catch(() => {});
  };

  const btnCls = "w-9 h-9 rounded-lg border border-border flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground transition-colors p-2";

  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      {/* Native Web Share */}
      {'share' in navigator && (
        <>
          <button
            onClick={handleNativeShare}
            className="flex items-center gap-1.5 px-3 h-9 rounded-lg border border-border text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-colors whitespace-nowrap"
            title="Partager via l'appareil"
          >
            🔗 Partager via l&apos;appareil
          </button>
          <span className="text-xs text-muted-foreground/50 select-none hidden sm:inline">|</span>
          <span className="text-xs text-muted-foreground whitespace-nowrap hidden sm:inline">Ou choisir&nbsp;:</span>
        </>
      )}
      {/* Copy link */}
      <button
        onClick={handleCopy}
        className={btnCls}
        title="Copier le lien"
      >
        {copied ? <Check className="w-4 h-4 text-green-600" /> : <Link className="w-4 h-4" />}
      </button>

      {/* WhatsApp */}
      <a
        href={whatsappUrl}
        target="_blank"
        rel="noreferrer"
        className={`${btnCls} hover:border-green-600 hover:text-green-600`}
        title="Partager sur WhatsApp"
        onClick={() => { customFetch(`/api/listings/${listingId}/share`, { method: 'POST' }).catch(() => {}); }}
      >
        <svg viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4">
          <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
        </svg>
      </a>

      {/* Facebook */}
      <a
        href={facebookUrl}
        target="_blank"
        rel="noreferrer"
        className={`${btnCls} hover:border-blue-600 hover:text-blue-600`}
        title="Partager sur Facebook"
      >
        <svg viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4">
          <path d="M24 12.073C24 5.405 18.627 0 12 0S0 5.405 0 12.073C0 18.1 4.388 23.094 10.125 24v-8.437H7.078v-3.49h3.047V9.41c0-3.025 1.791-4.697 4.533-4.697 1.313 0 2.686.236 2.686.236v2.97h-1.514c-1.491 0-1.956.93-1.956 1.874v2.25h3.328l-.532 3.49h-2.796V24C19.612 23.094 24 18.1 24 12.073z"/>
        </svg>
      </a>

      {/* Twitter / X */}
      <a
        href={twitterUrl}
        target="_blank"
        rel="noreferrer"
        className={`${btnCls} hover:border-sky-500 hover:text-sky-500`}
        title="Partager sur X (Twitter)"
      >
        <svg viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4">
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.402 6.231H2.742l7.736-8.849L1.254 2.25H8.08l4.253 5.622L18.244 2.25zm-1.161 17.52h1.833L7.084 4.126H5.117L17.083 19.77z"/>
        </svg>
      </a>

      {/* Print */}
      <button
        onClick={() => window.print()}
        className={btnCls}
        title="Imprimer l'annonce"
      >
        <Printer className="w-4 h-4" />
      </button>

      {/* QR Code */}
      <button
        onClick={() => setQrOpen(true)}
        className={btnCls}
        title="QR Code de l'annonce"
      >
        <QrCode className="w-4 h-4" />
      </button>

      {/* Intégrer */}
      <button
        onClick={() => setEmbedOpen(true)}
        className={btnCls}
        title="Intégrer cette annonce"
      >
        <Code2 className="w-4 h-4" />
      </button>

      {/* QR Dialog */}
      {qrOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={() => setQrOpen(false)}>
          <div className="bg-card border border-border rounded-2xl p-6 w-full max-w-xs shadow-xl space-y-4" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-sm">QR Code de l&apos;annonce</h3>
              <button onClick={() => setQrOpen(false)} className="text-muted-foreground hover:text-foreground">
                <X className="w-5 h-5" />
              </button>
            </div>
            <img
              src={`https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(url)}`}
              alt="QR code"
              className="mx-auto rounded-lg"
            />
            <p className="text-xs text-muted-foreground text-center">Scannez ce code pour accéder à cette annonce</p>
            <a
              href={`https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(url)}&format=svg`}
              download="qr-annonce.svg"
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-center gap-2 w-full px-3 py-2 rounded-lg border border-border text-xs font-medium hover:bg-muted transition-colors"
            >
              <QrCode className="w-3.5 h-3.5" />
              Télécharger le QR
            </a>
          </div>
        </div>
      )}

      {/* Embed Dialog */}
      {embedOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={() => setEmbedOpen(false)}>
          <div className="bg-card border border-border rounded-2xl p-6 w-full max-w-sm shadow-xl space-y-4" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-sm flex items-center gap-2">
                <Code2 className="w-4 h-4" />
                Code d&apos;intégration
              </h3>
              <button onClick={() => setEmbedOpen(false)} className="text-muted-foreground hover:text-foreground">
                <X className="w-5 h-5" />
              </button>
            </div>
            <textarea
              readOnly
              value={`<iframe src="${url}?embed=1" width="400" height="300" frameborder="0" allowfullscreen style="border-radius:12px;"></iframe>`}
              rows={4}
              className="w-full border border-border rounded-xl px-3 py-2 text-xs bg-muted font-mono resize-none focus:outline-none"
            />
            <button
              onClick={() => {
                navigator.clipboard.writeText(`<iframe src="${url}?embed=1" width="400" height="300" frameborder="0" allowfullscreen style="border-radius:12px;"></iframe>`).then(() => {
                  setEmbedCopied(true);
                  setTimeout(() => setEmbedCopied(false), 2000);
                });
              }}
              className="flex items-center justify-center gap-2 w-full px-3 py-2 rounded-lg border border-border text-xs font-medium hover:bg-muted transition-colors"
            >
              {embedCopied ? <Check className="w-3.5 h-3.5 text-green-600" /> : <Copy className="w-3.5 h-3.5" />}
              {embedCopied ? 'Copié !' : 'Copier le code'}
            </button>
            <p className="text-xs text-muted-foreground text-center">Collez ce code sur votre site web pour afficher cette annonce.</p>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Report Listing Modal ──────────────────────────────────────────────────────
function ReportModal({ listingId, onClose, toast }: { listingId: number; onClose: () => void; toast: any }) {
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    if (!reason) return;
    setSubmitting(true);
    try {
      await customFetch(`/api/listings/${listingId}/report`, {
        method: 'POST',
        body: JSON.stringify({ reason, details }),
      });
      toast({ title: 'Signalement envoyé. Merci.' });
      onClose();
    } catch {
      toast({ title: 'Erreur lors de l\'envoi.', variant: 'destructive' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
      <div className="bg-card border border-border rounded-2xl p-6 w-full max-w-md shadow-xl space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold flex items-center gap-2">
            <Flag className="w-4 h-4 text-destructive" />
            Signaler cette annonce
          </h3>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="space-y-2">
          <label className="text-sm font-medium">Motif du signalement</label>
          <select
            value={reason}
            onChange={e => setReason(e.target.value)}
            className="w-full border border-border rounded-xl px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-accent"
          >
            <option value="">-- Sélectionner un motif --</option>
            <option value="stolen_vehicle">🚨 Véhicule volé / suspendu</option>
            <option value="Prix anormalement bas">Prix anormalement bas</option>
            <option value="Photos volées ou fausses">Photos volées ou fausses</option>
            <option value="Vendeur frauduleux">Vendeur frauduleux</option>
            <option value="Véhicule déjà vendu">Véhicule déjà vendu</option>
            <option value="Contenu inapproprié">Contenu inapproprié</option>
            <option value="Autre">Autre</option>
          </select>
        </div>
        {reason === 'stolen_vehicle' && (
          <div className='bg-red-50 border border-red-200 rounded p-3 text-sm text-red-700'>
            Si vous avez des informations sur ce véhicule, incluez le numéro de plaque, le numéro de châssis (VIN) ou tout autre détail utile dans les détails ci-dessous.
          </div>
        )}
        <div className="space-y-2">
          <label className="text-sm font-medium text-muted-foreground">Détails (facultatif)</label>
          <textarea
            value={details}
            onChange={e => setDetails(e.target.value)}
            rows={3}
            placeholder="Précisez votre signalement…"
            className="w-full border border-border rounded-xl px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-accent resize-none"
          />
        </div>
        <div className="flex gap-3 pt-1">
          <Button variant="outline" className="flex-1" onClick={onClose}>
            Annuler
          </Button>
          <Button
            className="flex-1 bg-destructive hover:bg-destructive/90 text-destructive-foreground"
            disabled={!reason || submitting}
            onClick={handleSubmit}
          >
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Envoyer le signalement'}
          </Button>
        </div>
      </div>
    </div>
  );
}

// ── Loan Calculator ──────────────────────────────────────────────────────────
function LoanCalculator({ price }: { price: number }) {
  const [open, setOpen] = React.useState(false);
  const [apport, setApport] = React.useState(20);
  const [duree, setDuree] = React.useState(36);
  const [taux, setTaux] = React.useState(12);
  const { formatPrice } = useCurrency();

  const principal = price * (1 - apport / 100);
  const r = taux / 100 / 12;
  const n = duree;
  const mensualite = r === 0 ? principal / n : (principal * r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1);
  const coutTotal = mensualite * n;
  const apportXof = price * apport / 100;

  return (
    <div className="mt-8 pt-6 border-t">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className="flex items-center gap-2 text-sm font-semibold text-foreground hover:text-accent transition-colors"
      >
        <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/><path d="M6 8h.01M6 12h.01M10 8h4M10 12h4"/></svg>
        Simulateur de financement
        <svg xmlns="http://www.w3.org/2000/svg" className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><polyline points="6 9 12 15 18 9"/></svg>
      </button>

      {open && (
        <div className="mt-4 bg-muted/40 border border-border rounded-xl p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Apport initial ({apport}%)</label>
              <input type="range" min={0} max={50} step={5} value={apport} onChange={e => setApport(Number(e.target.value))}
                className="w-full accent-primary" />
              <p className="text-xs text-muted-foreground text-right">{formatPrice(Math.round(apportXof))}</p>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Durée : {duree} mois</label>
              <input type="range" min={12} max={84} step={12} value={duree} onChange={e => setDuree(Number(e.target.value))}
                className="w-full accent-primary" />
              <p className="text-xs text-muted-foreground text-right">{duree / 12} an{duree > 12 ? 's' : ''}</p>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Taux annuel ({taux}%)</label>
              <input type="range" min={6} max={24} step={1} value={taux} onChange={e => setTaux(Number(e.target.value))}
                className="w-full accent-primary" />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2 border-t border-border">
            <div className="bg-background rounded-lg p-3 border border-border">
              <p className="text-xs text-muted-foreground mb-0.5">Mensualité estimée</p>
              <p className="text-xl font-bold text-primary">{formatPrice(Math.round(mensualite))}</p>
            </div>
            <div className="bg-background rounded-lg p-3 border border-border">
              <p className="text-xs text-muted-foreground mb-0.5">Montant financé</p>
              <p className="text-base font-semibold">{formatPrice(Math.round(principal))}</p>
            </div>
            <div className="bg-background rounded-lg p-3 border border-border col-span-2 sm:col-span-1">
              <p className="text-xs text-muted-foreground mb-0.5">Coût total du crédit</p>
              <p className="text-base font-semibold">{formatPrice(Math.round(coutTotal))}</p>
            </div>
          </div>

          <p className="text-[10px] text-muted-foreground">* Simulation indicative. Les conditions réelles dépendent de votre établissement bancaire.</p>
        </div>
      )}
    </div>
  );
}


export default function ListingDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [, setLocation] = useLocation();
  const { user, isAuthenticated } = useAuth();
  const { toast } = useToast();
  const { formatPrice } = useCurrency();
  const qc = useQueryClient();
  // id may be a numeric string or a slug — pass as-is; API handles both
  const listingIdOrSlug: string | number = id && /^\d+$/.test(id) ? Number(id) : (id ?? '');
  const { data: listing, isLoading } = useGetListing(listingIdOrSlug as any);
  const incrementView = useIncrementListingView();
  const startConversation = useStartConversation();
  const sendMsgMutation = useSendMessage();
  const [activeIdx, setActiveIdx] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [showVerifGate, setShowVerifGate] = useState(false);
  const [showContactModal, setShowContactModal] = useState(false);
  const [showBooking, setShowBooking] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [showOffer, setShowOffer] = useState(false);
  const [offerPrice, setOfferPrice] = useState('');
  const [offerSending, setOfferSending] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [savingListing, setSavingListing] = useState(false);
  const [showRatingDialog, setShowRatingDialog] = useState(false);
  const [ratingValue, setRatingValue] = useState(0);
  const [ratingHover, setRatingHover] = useState(0);
  const [ratingComment, setRatingComment] = useState('');
  const [ratingSending, setRatingSending] = useState(false);
  const [inspectOpen, setInspectOpen] = useState(false);
  const [inspectSending, setInspectSending] = useState(false);
  const [revealedPhone, setRevealedPhone] = useState<string | null>(null);
  const [revealing, setRevealing] = useState(false);
  // Rental booking request form
  const [rentalBookOpen, setRentalBookOpen] = useState(false);
  const [rentalDate, setRentalDate] = useState('');
  const [rentalDays, setRentalDays] = useState(1);
  const [rentalNote, setRentalNote] = useState('');
  const [rentalBooking, setRentalBooking] = useState(false);
  const [rentalBooked, setRentalBooked] = useState(false);
  const dealerId = (listing as any)?.dealerId as number | undefined;
  const { data: dealer } = useGetDealer(dealerId!, { query: { enabled: !!dealerId } } as any);
  const isDealer = !!dealerId;
  const { data: conversations = [] } = useGetConversations({ query: { enabled: isAuthenticated } } as any);
  const existingConversation = (conversations as any[]).find((c: any) => {
    const lid = (listing as any)?.id ?? (id && /^\d+$/.test(id) ? Number(id) : null);
    return lid != null && (c.listingId === lid || c.listing?.id === lid);
  });

  // Seller ratings (private sellers only)
  const sellerId = !isDealer ? (listing as any)?.userId as number | undefined : undefined;
  const { data: sellerRatingsData, refetch: refetchSellerRatings } = useQuery<any>({
    queryKey: ['seller-ratings', sellerId],
    queryFn: () => customFetch<any>(`/api/users/${sellerId}/ratings`),
    enabled: !!sellerId,
    staleTime: 60_000,
  });

  // Seller response time (private sellers only, not shown to owner)
  const { data: rtData } = useQuery<{ avgMinutes: number | null; label: 'Rapide' | 'Normal' | 'Lent' | null }>({
    queryKey: ['responseTime', sellerId],
    queryFn: () => fetch(`/api/users/${sellerId}/response-time`).then(r => r.json()),
    enabled: !!sellerId && sellerId !== user?.id,
    staleTime: 300_000,
  });

  // Seller trust score (private sellers only)
  const { data: sellerProfile } = useQuery<{
    trustScore: number;
    trustLabel: 'Expert' | 'Fiable' | 'Bon' | 'Nouveau';
    trustBreakdown: Record<string, any>;
  }>({
    queryKey: ['seller-profile', sellerId],
    queryFn: () => fetch(`/api/users/${sellerId}`).then(r => r.json()),
    enabled: !!sellerId,
    staleTime: 300_000,
  });

  // Load saved state
  useEffect(() => {
    if (!isAuthenticated || !listing?.id) return;
    customFetch<any[]>('/api/listings/saved').then(saved => {
      setIsSaved((saved ?? []).some((s: any) => s.listingId === listing.id || s.id === listing.id));
    }).catch(() => {});
  }, [isAuthenticated, listing?.id]);

  // Fetch any active/scheduled auction for this listing
  const { data: listingAuction } = useQuery<any>({
    queryKey: ['listing-auction', listing?.id],
    queryFn: () => customFetch<any>(`/api/listings/${listing!.id}/auction`).catch(() => null),
    enabled: !!listing?.id,
    retry: false,
    staleTime: 30_000,
  });

  // ── Availability slots ────────────────────────────────────────────────────
  const { data: availabilitySlots = [], refetch: refetchAvailability } = useQuery<any[]>({
    queryKey: ['availability-slots', listing?.id],
    queryFn: () => customFetch<any[]>(`/api/listings/${listing!.id}/availability`),
    enabled: !!listing?.id,
    staleTime: 30_000,
  });
  const [bookingSlotId, setBookingSlotId] = useState<number | null>(null);
  const [bookingSlot, setBookingSlot] = useState<any | null>(null);
  const [bookingConfirmed, setBookingConfirmed] = useState<number | null>(null); // slotId just booked
  const [bookingPending, setBookingPending] = useState(false);

  const handleBookSlot = async (slot: any) => {
    if (!isAuthenticated) { setLocation('/login'); return; }
    setBookingSlotId(slot.id);
    setBookingSlot(slot);
  };

  const confirmBookSlot = async () => {
    if (!bookingSlotId) return;
    setBookingPending(true);
    try {
      await customFetch(`/api/listings/${listing!.id}/availability/${bookingSlotId}/book`, { method: 'POST' });
      setBookingConfirmed(bookingSlotId);
      setBookingSlotId(null);
      setBookingSlot(null);
      await refetchAvailability();
      toast({ title: 'Créneau réservé !', description: 'Le vendeur a été notifié.' });
    } catch (e: any) {
      const msg = await e?.response?.json?.().catch(() => null);
      toast({ title: msg?.error ?? 'Erreur lors de la réservation', variant: 'destructive' });
    } finally {
      setBookingPending(false);
    }
  };

  const availableUnbooked = (availabilitySlots as any[]).filter(s => !s.isBooked);

  const handleToggleSave = async () => {
    if (!isAuthenticated) { setLocation('/login'); return; }
    // Optimistic update — flip immediately so the UI feels instant
    const wasSaved = isSaved;
    setIsSaved(!wasSaved);
    setSavingListing(true);
    try {
      if (wasSaved) {
        await customFetch(`/api/listings/${listing!.id}/save`, { method: 'DELETE' });
        toast({ title: 'Retiré des favoris' });
      } else {
        await customFetch(`/api/listings/${listing!.id}/save`, { method: 'PUT' });
        toast({ title: 'Ajouté aux favoris ♥' });
      }
    } catch {
      setIsSaved(wasSaved); // Revert on error
      toast({ title: 'Erreur', description: 'Impossible de modifier les favoris.', variant: 'destructive' });
    } finally {
      setSavingListing(false);
    }
  };

  // Declare images early so the lightbox useEffect can reference it safely
  const images = listing?.images?.length ? listing.images : ['https://placehold.co/800x600/eeeeee/aaaaaa?text=Pas+d%27image'];

  useEffect(() => {
    if (!lightboxOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxOpen(false);
      if (e.key === 'ArrowRight') setActiveIdx(i => Math.min(i + 1, images.length - 1));
      if (e.key === 'ArrowLeft') setActiveIdx(i => Math.max(i - 1, 0));
    };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [lightboxOpen, images.length]);

  useEffect(() => {
    if (!id || !listing) return;
    // Skip view increment if the viewer is the listing owner
    const isOwner = isAuthenticated && user?.id === (listing as any).userId;
    const resolvedId: number = (listing as any).id ?? Number(id);
    if (!isOwner) {
      incrementView.mutate({ listingId: resolvedId });
    }
    // Track recently viewed (always, even for owners)
    try {
      const key = 'recently_viewed_listings';
      const numId = resolvedId;
      const prev: number[] = JSON.parse(localStorage.getItem(key) ?? '[]');
      const next = [numId, ...prev.filter(x => x !== numId)].slice(0, 8);
      localStorage.setItem(key, JSON.stringify(next));
    } catch {}
  }, [id, listing?.id]);

  const handleSubmitRating = async () => {
    if (!ratingValue || ratingValue < 1 || ratingValue > 5) return;
    if (!sellerId) return;
    setRatingSending(true);
    try {
      await customFetch('/api/seller-ratings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sellerId,
          listingId: listing?.id ?? null,
          rating: ratingValue,
          comment: ratingComment.trim() || null,
        }),
      });
      toast({ title: '⭐ Note envoyée !', description: 'Merci pour votre avis.' });
      setShowRatingDialog(false);
      setRatingValue(0);
      setRatingComment('');
      refetchSellerRatings();
    } catch {
      toast({ title: 'Erreur', description: 'Impossible d\'envoyer la note.', variant: 'destructive' });
    } finally {
      setRatingSending(false);
    }
  };

  if (isLoading) return (
    <div className="p-8 text-center">
      <div className="animate-spin w-8 h-8 mx-auto border-2 border-primary rounded-full border-t-transparent" />
    </div>
  );
  if (!listing) return <div className="p-8 text-center text-destructive">Annonce introuvable</div>;

  const isOwner = isAuthenticated && user?.id === listing.userId;

  if (isAuthenticated && !isOwner && (!user?.identityVerifiedAt || showVerifGate)) {
    return <VerificationRequiredGate onBack={() => { setShowVerifGate(false); window.history.back(); }} />;
  }

  const handleContact = () => {
    if (!isAuthenticated) { setLocation('/login'); return; }
    setShowContactModal(true);
  };

  const handleOffer = async () => {
    if (!isAuthenticated) { setLocation('/login'); return; }
    const price = parseInt(offerPrice.replace(/[^0-9]/g, ''));
    if (!price || price <= 0) { toast({ title: 'Prix invalide', description: 'Entrez un montant valide.', variant: 'destructive' }); return; }
    const minAcceptable = listing.price ? Math.floor(listing.price * 0.5) : 0;
    if (minAcceptable > 0 && price < minAcceptable) { toast({ title: 'Offre trop basse', description: `L'offre minimum acceptée est de ${formatPrice(minAcceptable)} (50% du prix).`, variant: 'destructive' }); return; }
    setOfferSending(true);
    try {
      const conv = await startConversation.mutateAsync({ data: { listingId: listing.id } });
      await sendMsgMutation.mutateAsync({ conversationId: conv.id, data: { body: `🤝 Offre de prix\n\nBonjour, je vous propose ${price.toLocaleString('fr-FR')} FCFA pour votre ${listing.title}. Êtes-vous d'accord ?` } });
      setShowOffer(false);
      setOfferPrice('');
      setLocation(`/messages/${conv.id}`);
    } catch (err: any) {
      if (err?.status === 403) { setShowVerifGate(true); return; }
      toast({ title: 'Erreur', description: "Impossible d'envoyer l'offre", variant: 'destructive' });
    } finally {
      setOfferSending(false);
    }
  };

  const ogImage = listing.images?.[0];
  const priceStr = listing.price ? `${Number(listing.price).toLocaleString('fr-CI')} FCFA` : '';
  const metaDesc = [
    listing.title,
    listing.make,
    listing.model,
    listing.year,
    priceStr,
    listing.location,
    'AutoMoto Côte d\'Ivoire',
  ].filter(Boolean).join(' · ');

  return (
    <div className="container mx-auto px-4 py-5 sm:py-8">
      {/* Back button */}
      <button
        onClick={() => window.history.length > 1 ? window.history.back() : setLocation('/listings')}
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors mb-3 group"
      >
        <ChevronLeft className="w-4 h-4 group-hover:-translate-x-0.5 transition-transform" />
        Retour aux annonces
      </button>

      {/* Breadcrumb */}
      <nav className="flex items-center gap-1.5 text-xs text-muted-foreground mb-4 flex-wrap">
        <a href="/" className="hover:text-foreground transition-colors">Accueil</a>
        <span>/</span>
        <a href="/listings" className="hover:text-foreground transition-colors">Véhicules</a>
        {listing.make && (
          <>
            <span>/</span>
            <a href={`/listings?make=${encodeURIComponent(listing.make)}`} className="hover:text-foreground transition-colors">{listing.make}</a>
          </>
        )}
        <span>/</span>
        <span className="text-foreground font-medium truncate max-w-[180px]">{listing.title}</span>
      </nav>
      <SeoHead
        title={listing.title}
        description={metaDesc}
        canonicalPath={`/listings/${listing.id}`}
        ogType="article"
        {...(ogImage ? { ogImage } : {})}
      />
      {/* JSON-LD structured data — Vehicle + Offer */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({
        "@context": "https://schema.org",
        "@type": listing.vehicleType === 'motorbike' ? "Motorcycle" : "Car",
        "name": listing.title,
        "description": metaDesc,
        "brand": { "@type": "Brand", "name": listing.make },
        "model": listing.model,
        "vehicleModelDate": String(listing.year),
        "mileageFromOdometer": listing.mileage ? { "@type": "QuantitativeValue", "value": listing.mileage, "unitCode": "KMT" } : undefined,
        "fuelType": listing.fuelType ?? undefined,
        "itemCondition": listing.condition === 'new' ? "https://schema.org/NewCondition" : "https://schema.org/UsedCondition",
        "image": images[0] ?? undefined,
        "offers": {
          "@type": "Offer",
          "price": listing.price,
          "priceCurrency": "XOF",
          "availability": "https://schema.org/InStock",
          "url": `https://automoto.ci/listings/${listing.id}`,
        },
        "seller": listing.seller?.name ? { "@type": "Person", "name": listing.seller.name } : undefined,
      }) }} />

      {/* ── Auction badge ─────────────────────────────────────────────── */}
      {listingAuction && ['active', 'scheduled'].includes(listingAuction.status) && (
        <a
          href={`/encheres/${listingAuction.id}`}
          className="flex items-center justify-between gap-4 rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 mb-4 hover:bg-amber-100 transition-colors group"
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-500 flex items-center justify-center flex-shrink-0">
              <Gavel className="w-5 h-5 text-white" />
            </div>
            <div>
              <p className="font-semibold text-amber-900 text-sm">
                {listingAuction.status === 'active' ? '🔨 Enchère en cours' : '⏳ Enchère à venir'}
              </p>
              <p className="text-xs text-amber-700">
                {listingAuction.currentBidAmount
                  ? `Meilleure offre : ${formatPrice(Number(listingAuction.currentBidAmount))}`
                  : `Départ : ${formatPrice(Number(listingAuction.startPrice))}`}
                {' · '}
                {listingAuction.bidCount ?? 0} offre{(listingAuction.bidCount ?? 0) !== 1 ? 's' : ''}
              </p>
            </div>
          </div>
          <span className="text-amber-700 font-medium text-sm flex items-center gap-1 group-hover:gap-2 transition-all flex-shrink-0">
            Enchérir <ChevronRight className="w-4 h-4" />
          </span>
        </a>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">

        {/* Left Column — Images & Details */}
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-card rounded-2xl overflow-hidden border">
            <div className="aspect-[4/3] bg-muted relative"
              onTouchStart={(e) => { (e.currentTarget as any)._ts = e.touches[0].clientX; }}
              onTouchEnd={(e) => {
                const startX = (e.currentTarget as any)._ts;
                if (startX == null) return;
                const dx = e.changedTouches[0].clientX - startX;
                if (dx > 50 && activeIdx > 0) setActiveIdx(i => i - 1);
                if (dx < -50 && activeIdx < images.length - 1) setActiveIdx(i => i + 1);
              }}
            >
              <img src={images[activeIdx]} alt={listing.title} className="w-full h-full object-contain cursor-zoom-in" onClick={() => setLightboxOpen(true)} />
              {(listing.status as string) === 'sold' && (
                <div className="absolute inset-0 bg-black/50 flex items-center justify-center pointer-events-none">
                  <span className="text-white font-bold text-2xl tracking-widest uppercase bg-black/60 px-6 py-2 rounded-full border-2 border-white/40">
                    Vendu
                  </span>
                </div>
              )}
              {lightboxOpen && (
                <div className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center" onClick={() => setLightboxOpen(false)}>
                  <button className="absolute top-4 right-4 text-white text-3xl leading-none hover:text-white/70" onClick={() => setLightboxOpen(false)}>✕</button>
                  {activeIdx > 0 && <button className="absolute left-4 text-white text-4xl leading-none hover:text-white/70" onClick={e => { e.stopPropagation(); setActiveIdx(i => i - 1); }}>‹</button>}
                  {activeIdx < images.length - 1 && <button className="absolute right-16 text-white text-4xl leading-none hover:text-white/70" onClick={e => { e.stopPropagation(); setActiveIdx(i => i + 1); }}>›</button>}
                  <img src={images[activeIdx]} alt={listing.title} className="max-w-[90vw] max-h-[90vh] object-contain" onClick={e => e.stopPropagation()} />
                  <span className="absolute bottom-4 text-white text-sm bg-black/50 px-3 py-1 rounded-full">{activeIdx + 1} / {images.length}</span>
                </div>
              )}
              {images.length > 1 && (
                <>
                  {activeIdx > 0 && (
                    <button onClick={() => setActiveIdx(i => i - 1)}
                      className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/40 text-white flex items-center justify-center hover:bg-black/60 transition-colors">
                      ‹
                    </button>
                  )}
                  {activeIdx < images.length - 1 && (
                    <button onClick={() => setActiveIdx(i => i + 1)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/40 text-white flex items-center justify-center hover:bg-black/60 transition-colors">
                      ›
                    </button>
                  )}
                  <span className="absolute bottom-2 right-2 text-xs bg-black/50 text-white px-2 py-0.5 rounded-full">
                    {activeIdx + 1} / {images.length}
                  </span>
                </>
              )}
            </div>
            {images.length > 1 && (
              <div className="flex gap-2 p-2 overflow-x-auto">
                {images.map((img, idx) => (
                  <button key={img} type="button" onClick={() => setActiveIdx(idx)}
                    className={`flex-none rounded-lg overflow-hidden transition-all ${activeIdx === idx ? 'ring-2 ring-primary ring-offset-1' : 'opacity-70 hover:opacity-100'}`}>
                    <img src={img} alt={`${listing.title} — photo ${idx + 1}`} className="w-24 h-24 object-cover" loading="lazy" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {(listing as any).videoUrl && (() => {
            const rawUrl: string = (listing as any).videoUrl;
            const ytMatch = rawUrl.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([A-Za-z0-9_-]{11})/);
            const embedUrl = ytMatch
              ? `https://www.youtube.com/embed/${ytMatch[1]}`
              : null;
            return (
              <div className="bg-card rounded-2xl p-4 sm:p-6 border shadow-sm">
                <h2 className="text-xl font-bold mb-3">Vidéo de présentation</h2>
                {embedUrl ? (
                  <iframe
                    src={embedUrl}
                    className="w-full rounded-xl aspect-video border"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    title="Vidéo de présentation"
                  />
                ) : (
                  <a
                    href={rawUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 bg-primary text-primary-foreground rounded-lg px-4 py-2 text-sm font-medium hover:bg-primary/90 transition-colors"
                  >
                    Voir la vidéo →
                  </a>
                )}
              </div>
            );
          })()}

          {listing.description && (
            <div className="bg-card rounded-2xl p-4 sm:p-6 border shadow-sm">
              <h2 className="text-2xl font-bold mb-4">Description</h2>
              <DescriptionBlock text={listing.description} />
            </div>
          )}
        </div>

        {/* Right Column — Price & Actions */}
        <div className="space-y-6">
          {/* Sold / Expired status banner */}
          {(listing.status as string) === 'sold' && (
            <div className="flex items-start gap-3 bg-gray-100 border border-gray-300 rounded-xl p-4 text-gray-700">
              <CheckCircle2 className="w-5 h-5 text-gray-500 flex-shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-sm">Ce véhicule a été vendu</p>
                <p className="text-xs text-muted-foreground mt-0.5">Cette annonce n'est plus disponible. Consultez les annonces similaires ci-dessous.</p>
              </div>
            </div>
          )}
          {listing.status === 'expired' && (
            <div className="flex items-start gap-3 bg-amber-50 border border-amber-200 rounded-xl p-4 text-amber-800">
              <AlertTriangle className="w-5 h-5 text-amber-500 flex-shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-sm">Cette annonce a expiré</p>
                <p className="text-xs text-amber-700 mt-0.5">Le vendeur peut la renouveler. Consultez les annonces similaires ci-dessous.</p>
              </div>
            </div>
          )}
          {/* Inspection report summary — shown when a completed inspection exists */}
          {(listing as any).inspection?.completedAt && (() => {
            const insp = (listing as any).inspection;
            let checklist: Record<string, { status: string; note: string }> = {};
            try { checklist = JSON.parse(insp.checklistJson ?? '{}'); } catch { /* ignore */ }
            const items = Object.values(checklist) as { status: string; note: string }[];
            const ok = items.filter(i => i.status === 'ok').length;
            const warn = items.filter(i => i.status === 'attention').length;
            const bad = items.filter(i => i.status === 'defaut').length;
            return (
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4">
                <div className="flex items-center gap-2 mb-2">
                  <ClipboardCheck className="w-4 h-4 text-emerald-600" />
                  <p className="font-semibold text-sm text-emerald-800">Rapport d'inspection AutoMoto</p>
                  {insp.inspectorName && <span className="text-xs text-emerald-600 ml-auto">{insp.inspectorName}</span>}
                </div>
                <div className="flex gap-3 text-xs mb-2">
                  {ok > 0 && <span className="flex items-center gap-1 text-emerald-700"><CheckCircle2 className="w-3 h-3" />{ok} OK</span>}
                  {warn > 0 && <span className="flex items-center gap-1 text-amber-700"><AlertCircle className="w-3 h-3" />{warn} à surveiller</span>}
                  {bad > 0 && <span className="flex items-center gap-1 text-red-700"><XCircle className="w-3 h-3" />{bad} défaut{bad > 1 ? 's' : ''}</span>}
                  {items.length === 0 && <span className="text-muted-foreground">Checklist non disponible</span>}
                </div>
                {insp.inspectorNotes && <p className="text-xs text-emerald-700 italic mt-1">"{insp.inspectorNotes}"</p>}
                {insp.scannerResultUrl && (
                  <a href={insp.scannerResultUrl} target="_blank" rel="noreferrer" className="text-xs text-emerald-700 underline mt-1 block">Voir le rapport scanner OBD →</a>
                )}
                <p className="text-[10px] text-emerald-600 mt-1">Inspecté le {new Date(insp.completedAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
              </div>
            );
          })()}
          <div className="bg-card rounded-2xl p-4 sm:p-6 border shadow-sm lg:sticky lg:top-24">
            {/* Views social proof badge — only for non-owners */}
            {!isOwner && (() => {
              const views = (listing as any).views ?? 0;
              if (views >= 50) return (
                <div className="mb-3 flex items-center gap-1.5 text-xs font-medium text-orange-700 bg-orange-50 border border-orange-200 rounded-lg px-3 py-1.5">
                  🔥 Annonce très consultée · {views} vues
                </div>
              );
              if (views >= 10) return (
                <div className="mb-3 flex items-center gap-1.5 text-xs text-muted-foreground bg-muted/50 border border-border/50 rounded-lg px-3 py-1.5">
                  <Eye className="w-3 h-3" /> {views} personnes ont consulté cette annonce
                </div>
              );
              return null;
            })()}
            <div className="mb-4">
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <Badge className="capitalize" variant={listing.condition === 'new' ? 'default' : (listing.condition as string) === 'damaged' ? 'destructive' : 'secondary'}>
                  {listing.condition === 'new' ? 'Neuf' : (listing.condition as string) === 'damaged' ? 'Endommagé' : 'Occasion'}
                </Badge>
                {(listing as any).firstOwner && (
                  <Badge variant="outline" className="gap-1 text-emerald-700 border-emerald-300 bg-emerald-50">
                    <CheckCircle2 className="w-3 h-3" />Première main
                  </Badge>
                )}
                {(listing.condition as string) === 'damaged' && (
                  <div className="w-full mt-1 text-xs text-destructive bg-destructive/10 border border-destructive/20 rounded-lg px-3 py-2 flex items-start gap-2">
                    <span>⚠️</span>
                    <span>Ce véhicule est vendu endommagé. Vérifiez l'état et les réparations nécessaires avant tout achat.</span>
                  </div>
                )}
                {(listing as any).minPrice && (
                  <Badge variant="outline" className="text-violet-700 border-violet-300 bg-violet-50">
                    Prix négociable
                  </Badge>
                )}
                {(listing as any).hasWarranty && (
                  <Badge variant="outline" className="gap-1 text-blue-700 border-blue-300 bg-blue-50">
                    <ShieldCheck className="w-3 h-3" />Sous garantie
                  </Badge>
                )}
                {(listing as any).boostedUntil && new Date((listing as any).boostedUntil) > new Date() && (
                  <Badge className="bg-amber-500 text-white border-0 gap-1">
                    <Zap className="w-3 h-3" />
                    En vedette
                  </Badge>
                )}
                {(listing as any).listingType === 'rental' && (
                  <Badge className="bg-indigo-600 text-white border-0">🔑 Location</Badge>
                )}
                {(listing as any).listingType === 'both' && (
                  <Badge className="bg-violet-600 text-white border-0">🔄 Vente ou location</Badge>
                )}
              </div>
              {(listing as any).isUrgent && (
                <div className="w-full mb-3 bg-red-50 border border-red-200 rounded-lg px-4 py-2.5 flex items-start gap-2 text-red-700 text-sm">
                  <span>🔴</span>
                  <span>Ce vendeur souhaite conclure rapidement. N&apos;hésitez pas à contacter dès maintenant&nbsp;!</span>
                </div>
              )}
              <div className="flex items-start justify-between gap-2 mb-2">
                <h1 className="text-2xl font-bold leading-tight flex-1">{listing.title}</h1>
                <div className="flex flex-col items-end gap-0.5 shrink-0">
                  <div className="flex items-center gap-1.5">
                    {!isOwner && (
                      <button
                        onClick={handleToggleSave}
                        disabled={savingListing}
                        title={isSaved ? 'Retirer des favoris' : 'Ajouter aux favoris'}
                        className="p-2 rounded-full hover:bg-muted transition-colors"
                      >
                        <Heart className={`w-5 h-5 ${isSaved ? 'fill-red-500 text-red-500' : 'text-muted-foreground'}`} />
                      </button>
                    )}
                    <ShareButton title={listing.title} listingId={listing.id} />
                  </div>
                  {!isOwner && (() => {
                    const savedCount = (listing as any).savedCount ?? 0;
                    if (savedCount >= 10) return (
                      <p className="text-[10px] text-amber-600 font-medium text-right">Populaire · {savedCount} sauvegardes</p>
                    );
                    if (savedCount >= 5) return (
                      <p className="text-[10px] text-muted-foreground text-right">⭐ {savedCount} personnes ont sauvegardé</p>
                    );
                    return null;
                  })()}
                </div>
              </div>
              {/* Seller tags row */}
              {(listing as any).sellerTags?.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-2 mb-1">
                  {((listing as any).sellerTags as string[]).map((tag: string) => (
                    <span
                      key={tag}
                      className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-primary/10 text-primary"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              )}
              {isAuthenticated
                ? (
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      {(listing as any).listingType !== 'rental' && (
                        <PriceDisplay price={listing.price} originalPrice={listing.originalPrice} className="text-3xl" />
                      )}
                      {(listing as any).isNegotiable && (listing as any).listingType !== 'rental' && (
                        <span className="text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-2 py-0.5">
                          Prix négociable
                        </span>
                      )}
                    </div>
                    {((listing as any).listingType === 'rental' || (listing as any).listingType === 'both') && (listing as any).dailyRate && (
                      <div className="flex items-baseline gap-1">
                        <span className="text-3xl font-bold text-indigo-600">
                          {Number((listing as any).dailyRate).toLocaleString('fr-FR')} FCFA
                        </span>
                        <span className="text-base text-muted-foreground font-normal">/ jour</span>
                      </div>
                    )}
                    {/* Rental conditions block */}
                    {((listing as any).listingType === 'rental' || (listing as any).listingType === 'both') && (() => {
                      const ams: string[] = (() => { try { return (listing as any).rentalAmenities ? JSON.parse((listing as any).rentalAmenities) : []; } catch { return []; } })();
                      const LABELS: Record<string,string> = { ac:'Climatisation', gps:'GPS / Navigation', driver:'Conducteur inclus', baby_seat:'Siège bébé', wifi:'Wi-Fi / Internet', bluetooth:'Bluetooth audio', insurance:'Assurance incluse', fuel:'Carburant inclus', unlimited_km:'Kilométrage illimité', roadside:'Assistance routière', dash_cam:'Dashcam', roof_rack:'Porte-bagages' };
                      const hasConditions = (listing as any).withDriver === 'true' || (listing as any).rentalDeposit || (listing as any).rentalMinDays || ams.length > 0;
                      if (!hasConditions) return null;
                      return (
                        <div className="mt-3 p-3 rounded-xl bg-indigo-50 border border-indigo-100 space-y-2">
                          <p className="text-[11px] font-semibold text-indigo-700 uppercase tracking-wide">Conditions de location</p>
                          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                            {(listing as any).withDriver === 'true' && (
                              <span className="font-medium text-violet-700 flex items-center gap-1">👤 Avec chauffeur</span>
                            )}
                            {(listing as any).rentalMinDays != null && (
                              <span className="text-muted-foreground">Durée min : <span className="font-medium text-foreground">{(listing as any).rentalMinDays} jour{Number((listing as any).rentalMinDays) > 1 ? 's' : ''}</span></span>
                            )}
                            {(listing as any).rentalDeposit != null && (
                              <span className="text-muted-foreground">Caution : <span className="font-medium text-foreground">{Number((listing as any).rentalDeposit).toLocaleString('fr-FR')} FCFA</span></span>
                            )}
                          </div>
                          {ams.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {ams.map((k: string) => LABELS[k] ? (
                                <span key={k} className="text-xs bg-white border border-indigo-200 text-indigo-700 rounded-full px-2.5 py-0.5">{LABELS[k]}</span>
                              ) : null)}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                    {/* ── Rental booking CTA ── */}
                    {isAuthenticated && !isOwner && ((listing as any).listingType === 'rental' || (listing as any).listingType === 'both') && (() => {
                      const minDays = Math.max(1, Number((listing as any).rentalMinDays ?? 1) || 1);
                      const todayStr = new Date().toISOString().slice(0, 10);
                      const submitRentalRequest = async () => {
                        if (!rentalDate) { toast({ title: 'Date requise', description: 'Veuillez choisir une date de début.', variant: 'destructive' }); return; }
                        setRentalBooking(true);
                        try {
                          await customFetch('/api/bookings', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                              listingId: listing.id,
                              scheduledAt: new Date(rentalDate + 'T10:00:00').toISOString(),
                              note: rentalNote.trim()
                                ? `${rentalDays} jour${rentalDays > 1 ? 's' : ''} · ${rentalNote.trim()}`
                                : `${rentalDays} jour${rentalDays > 1 ? 's' : ''}`,
                            }),
                          });
                          setRentalBooked(true);
                          toast({ title: 'Demande envoyée ✓', description: 'Le propriétaire examinera votre demande et vous répondra.' });
                        } catch {
                          toast({ title: 'Erreur', description: "Impossible d'envoyer la demande.", variant: 'destructive' });
                        } finally { setRentalBooking(false); }
                      };
                      if (rentalBooked) return (
                        <div className="mt-4 p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center gap-3">
                          <span className="text-xl">✅</span>
                          <div>
                            <p className="text-sm font-semibold text-emerald-800">Demande envoyée</p>
                            <p className="text-xs text-emerald-700 mt-0.5">Le propriétaire vous répondra dans les plus brefs délais.</p>
                          </div>
                        </div>
                      );
                      return (
                        <div className="mt-4">
                          {!rentalBookOpen ? (
                            <button
                              onClick={() => { setRentalBookOpen(true); setRentalDays(minDays); setRentalDate(todayStr); }}
                              className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2"
                            >
                              🔑 Demander une location
                            </button>
                          ) : (
                            <div className="border border-indigo-200 rounded-xl bg-indigo-50/60 p-4 space-y-3">
                              <div className="flex items-center justify-between">
                                <p className="text-sm font-semibold text-indigo-800">📅 Demande de location</p>
                                <button onClick={() => setRentalBookOpen(false)} className="text-muted-foreground hover:text-foreground text-xs">Annuler</button>
                              </div>
                              <div className="grid grid-cols-2 gap-2">
                                <div>
                                  <label className="text-xs font-medium text-muted-foreground block mb-1">Date de début</label>
                                  <input type="date" min={todayStr} value={rentalDate} onChange={e => setRentalDate(e.target.value)}
                                    className="w-full text-sm rounded-lg border border-border bg-background px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-300" />
                                </div>
                                <div>
                                  <label className="text-xs font-medium text-muted-foreground block mb-1">Durée (jours)</label>
                                  <input type="number" min={minDays} value={rentalDays} onChange={e => setRentalDays(Math.max(minDays, Number(e.target.value)))}
                                    className="w-full text-sm rounded-lg border border-border bg-background px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-300" />
                                </div>
                              </div>
                              {(listing as any).dailyRate && (
                                <p className="text-xs text-indigo-700 font-medium">
                                  Estimation : {new Intl.NumberFormat('fr-FR').format(Number((listing as any).dailyRate) * rentalDays)} FCFA pour {rentalDays} jour{rentalDays > 1 ? 's' : ''}
                                </p>
                              )}
                              <textarea value={rentalNote} onChange={e => setRentalNote(e.target.value)} rows={2}
                                placeholder="Message optionnel (trajet, besoins spéciaux…)"
                                className="w-full text-sm rounded-lg border border-border bg-background px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-300 resize-none" />
                              <button onClick={submitRentalRequest} disabled={rentalBooking}
                                className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2"
                              >
                                {rentalBooking
                                  ? <><span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin inline-block" /> Envoi…</>
                                  : 'Envoyer la demande'}
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                )
                : (
                  <div className="flex items-center gap-2 text-muted-foreground mt-1">
                    <Lock className="w-4 h-4" />
                    <span className="italic text-sm">Connectez-vous pour voir le prix</span>
                  </div>
                )
              }
              {/* Negotiable min price hint */}
              {isAuthenticated && (listing as any).minPrice && Number((listing as any).minPrice) > 0 && Number((listing as any).minPrice) < Number(listing.price) && (
                <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
                  <Tag className="w-3 h-3 text-emerald-500" />
                  Prix négociable — offre à partir de <span className="font-semibold text-foreground ml-0.5">{formatPrice(Number((listing as any).minPrice))}</span>
                </p>
              )}
              {/* Market price indicator */}
              {isAuthenticated && listing.price && Number(listing.price) > 0 && listing.make && listing.model && (
                <MarketPriceHint make={listing.make} model={listing.model} myPrice={Number(listing.price)} myId={listing.id} />
              )}
              {/* Deal badge callout */}
              {(listing as any).dealBadge && (() => {
                const badge = (listing as any).dealBadge as string;
                const isTres = badge === 'tres_bonne_affaire';
                return (
                  <div className="mt-2 flex items-start gap-2 rounded-lg border border-green-300 bg-green-50 px-3 py-2">
                    <TrendingDown className="w-4 h-4 text-green-600 mt-0.5 shrink-0" />
                    <p className="text-xs font-medium text-green-800">
                      {isTres
                        ? '⚡ Ce prix est plus de 30% en dessous de la moyenne du marché pour ce modèle'
                        : '🔥 Ce prix est plus de 15% en dessous de la moyenne du marché pour ce modèle'}
                    </p>
                  </div>
                );
              })()}
              {/* Price history */}
              {isAuthenticated && <PriceHistorySection priceHistory={(listing as any).priceHistory} currentPrice={listing.price ? Number(listing.price) : undefined} />}
            </div>

            {/* Relative date + views for non-owners */}
            {listing.createdAt && (
              <p className="text-xs text-muted-foreground flex items-center gap-2 mt-1 mb-2">
                {(() => {
                  const diffMs = Date.now() - new Date(listing.createdAt).getTime();
                  const diffDays = Math.floor(diffMs / 86400000);
                  if (diffDays === 0) return 'Publiée aujourd\'hui';
                  if (diffDays === 1) return 'Publiée il y a 1 jour';
                  if (diffDays < 30) return `Publiée il y a ${diffDays} jours`;
                  const diffMonths = Math.floor(diffDays / 30);
                  return `Publiée il y a ${diffMonths} mois`;
                })()}
                {(listing as any).views != null && !isOwner && (
                  <><span>·</span><Eye className="w-3 h-3" />{(listing as any).views} vue{(listing as any).views !== 1 ? 's' : ''}</>
                )}
              </p>
            )}

            <div className="grid grid-cols-2 gap-4 py-6 border-y my-6">
              <div className="flex items-center gap-2 text-sm">
                <Calendar className="w-4 h-4 text-primary" />
                <div>
                  <div className="text-muted-foreground text-xs">Année</div>
                  <div className="font-medium">{listing.year}</div>
                </div>
              </div>
              <div className="flex items-center gap-2 text-sm">
                <Gauge className="w-4 h-4 text-primary" />
                <div>
                  <div className="text-muted-foreground text-xs">Kilométrage</div>
                  <div className="font-medium">{listing.mileage?.toLocaleString('fr-FR')} km</div>
                </div>
              </div>
              {listing.fuelType && listing.vehicleType !== 'ev' && (
                <div className="flex items-center gap-2 text-sm">
                  <Fuel className="w-4 h-4 text-primary" />
                  <div>
                    <div className="text-muted-foreground text-xs">Carburant</div>
                    <div className="font-medium">
                      {listing.fuelType === 'gpl' ? 'GPL'
                        : listing.fuelType.charAt(0).toUpperCase() + listing.fuelType.slice(1)}
                    </div>
                  </div>
                </div>
              )}
              {listing.engineSize && (listing.fuelType as string) !== 'electric' && listing.vehicleType !== 'ev' && (
                <div className="flex items-center gap-2 text-sm">
                  <Zap className="w-4 h-4 text-primary" />
                  <div>
                    <div className="text-muted-foreground text-xs">Motorisation</div>
                    <div className="font-medium">
                      {listing.engineSize}
                      {(listing as any).engineVariant && <span className="text-muted-foreground text-xs ml-1">({(listing as any).engineVariant})</span>}
                    </div>
                  </div>
                </div>
              )}
              {(listing as any).transmission && (
                <div className="flex items-center gap-2 text-sm">
                  <Settings className="w-4 h-4 text-primary" />
                  <div>
                    <div className="text-muted-foreground text-xs">Transmission</div>
                    <div className="font-medium capitalize">
                      {(listing as any).transmission === 'automatic' ? 'Automatique'
                        : (listing as any).transmission === 'manual' ? 'Manuelle'
                        : (listing as any).transmission}
                    </div>
                  </div>
                </div>
              )}
              {(listing as any).color && (
                <div className="flex items-center gap-2 text-sm">
                  <div className="w-4 h-4 rounded-full border border-border flex-shrink-0" style={{ backgroundColor: (listing as any).color }} />
                  <div>
                    <div className="text-muted-foreground text-xs">Couleur</div>
                    <div className="font-medium capitalize">{(listing as any).color}</div>
                  </div>
                </div>
              )}
              {(listing as any).doors > 0 && (
                <div className="flex items-center gap-2 text-sm">
                  <Settings className="w-4 h-4 text-primary" />
                  <div>
                    <div className="text-muted-foreground text-xs">Portes</div>
                    <div className="font-medium">{(listing as any).doors}</div>
                  </div>
                </div>
              )}
              <div className="flex items-center gap-2 text-sm">
                <MapPin className="w-4 h-4 text-primary" />
                <div>
                  <div className="text-muted-foreground text-xs">Lieu</div>
                  {listing.location ? (
                    <>
                      <div className="font-medium">{listing.location}</div>
                      <a
                        href={'https://maps.google.com/?q=' + encodeURIComponent(listing.location + ', Côte d\'Ivoire')}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs text-primary hover:underline flex items-center gap-1 mt-1"
                      >
                        <MapPin className="w-3 h-3" /> Voir sur la carte
                      </a>
                    </>
                  ) : (
                    <div className="font-medium">Non précisé</div>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2 text-sm">
                <div className="w-4 h-4 flex items-center justify-center text-primary font-bold text-xs">#</div>
                <div>
                  <div className="text-muted-foreground text-xs">Référence</div>
                  <div className="font-medium font-mono">REF-{String(listing.id).padStart(6, '0')}</div>
                </div>
              </div>
              {(listing as any).vin && isAuthenticated && (
                <div className="flex items-center gap-2 text-sm">
                  <div className="w-4 h-4 flex items-center justify-center text-primary font-bold text-xs">V</div>
                  <div>
                    <div className="text-muted-foreground text-xs">Numéro VIN</div>
                    <div className="font-medium font-mono text-xs tracking-wide">{(listing as any).vin}</div>
                  </div>
                </div>
              )}
            </div>

            {/* Make / Model tag line */}
            <div className="flex flex-wrap gap-2 mt-2">
              {[listing.make, listing.model, listing.year?.toString()].filter(Boolean).map(tag => (
                <span key={tag} className="text-xs px-2.5 py-1 rounded-full bg-muted text-muted-foreground font-medium">{tag}</span>
              ))}
            </div>

            {!isAuthenticated ? (
              <div className="space-y-3">
                <Button className="w-full h-12 text-base" onClick={() => setLocation('/login')}>
                  <Lock className="w-4 h-4 mr-2" />
                  Créer un compte pour contacter
                </Button>
                <p className="text-xs text-center text-muted-foreground">
                  Inscription gratuite — accédez aux prix et contactez les vendeurs
                </p>
              </div>
            ) : isOwner ? (
              <div className="space-y-3">
                {listing.status === 'pending' && (
                  <div className="text-xs bg-yellow-50 border border-yellow-200 text-yellow-800 rounded-xl px-3 py-2.5 flex items-start gap-2">
                    <span>⏳</span>
                    <span>Cette annonce est <strong>en cours de validation</strong>. Elle sera visible publiquement après examen par notre équipe (24–48h).</span>
                  </div>
                )}
                {listing.status === 'rejected' && (
                  <div className="text-xs bg-red-50 border border-red-200 text-red-800 rounded-xl px-3 py-2.5 flex items-start gap-2">
                    <span>❌</span>
                    <span><strong>Annonce refusée.</strong>{(listing as any).rejectionReason ? ` Motif : ${(listing as any).rejectionReason}` : ' Contactez le support pour plus d\'informations.'}</span>
                  </div>
                )}
                <div className="text-sm text-muted-foreground space-y-2 pb-1">
                  <p className="font-medium text-foreground text-center">Votre annonce</p>
                  {/* Stats card */}
                  <div className="grid grid-cols-3 gap-2 bg-muted/40 rounded-xl p-3 border border-border/60">
                    <div className="text-center">
                      <p className="text-base font-bold text-foreground">{(listing as any).views ?? 0}</p>
                      <p className="text-[10px] text-muted-foreground flex items-center justify-center gap-0.5"><Eye className="w-3 h-3" />Vues</p>
                    </div>
                    <div className="text-center border-x border-border/60">
                      <p className="text-base font-bold text-foreground">{(listing as any).savedCount ?? '—'}</p>
                      <p className="text-[10px] text-muted-foreground flex items-center justify-center gap-0.5"><Heart className="w-3 h-3" />Favoris</p>
                    </div>
                    <div className="text-center">
                      <p className="text-base font-bold text-foreground">{(listing as any).conversationCount ?? '—'}</p>
                      <p className="text-[10px] text-muted-foreground flex items-center justify-center gap-0.5"><MessageCircle className="w-3 h-3" />Contacts</p>
                    </div>
                  </div>
                  {listing.createdAt && (
                    <p className="text-xs text-center">
                      Publiée le {new Date(listing.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}
                    </p>
                  )}
                </div>
                <Button
                  className="w-full h-10 text-sm"
                  variant="outline"
                  onClick={() => setLocation(`/sell/modifier/${listing.id}`)}
                >
                  <Settings className="w-3.5 h-3.5 mr-1.5" />Modifier l'annonce
                </Button>
                {listing.status === 'live' && (
                  <>
                    <Button
                      className="w-full h-10 text-sm bg-amber-500 hover:bg-amber-600 text-white border-transparent"
                      onClick={() => setLocation(`/sell/boost/${listing.id}`)}
                    >
                      <Zap className="w-3.5 h-3.5 mr-1.5" />Booster l'annonce
                    </Button>
                    <Button
                      variant="outline"
                      className="w-full h-10 text-sm border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                      onClick={async () => {
                        if (!confirm('Marquer cette annonce comme vendue ?')) return;
                        try {
                          await customFetch(`/api/listings/${listing.id}/sold`, { method: 'POST' });
                          toast({ title: 'Annonce marquée comme vendue' });
                          setLocation('/account?tab=annonces');
                        } catch {
                          toast({ title: 'Erreur', description: 'Impossible de marquer comme vendu', variant: 'destructive' });
                        }
                      }}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />Marquer comme vendu
                    </Button>
                  </>
                )}
                {listing.status === 'expired' && (
                  <Button
                    className="w-full h-10 text-sm bg-primary hover:bg-primary/90 text-primary-foreground border-transparent"
                    onClick={() => setLocation(`/sell/modifier/${listing.id}`)}
                  >
                    <RefreshCw className="w-3.5 h-3.5 mr-1.5" />Renouveler l'annonce
                  </Button>
                )}
                {(listing.status as string) === 'sold' && (
                  <Button
                    variant="outline"
                    className="w-full h-10 text-sm"
                    onClick={() => setLocation(`/sell/modifier/${listing.id}`)}
                  >
                    <RefreshCw className="w-3.5 h-3.5 mr-1.5" />Remettre en vente
                  </Button>
                )}
              </div>
            ) : (!user?.identityVerifiedAt || showVerifGate) ? (
              <div className="bg-white rounded-2xl border border-border p-6 text-center space-y-4">
                <div className="w-14 h-14 rounded-full bg-primary/10 flex items-center justify-center mx-auto">
                  <svg className="w-7 h-7 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.501 20.118a7.5 7.5 0 0 1 14.998 0A17.933 17.933 0 0 1 12 21.75c-2.676 0-5.216-.584-7.499-1.632Z" />
                  </svg>
                </div>
                <div>
                  <p className="font-bold text-gray-900 text-base">Vérification d'identité requise</p>
                  <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                    Pour contacter ce vendeur, vous devez d'abord vérifier votre identité.
                  </p>
                </div>
                <div className="text-left rounded-xl border border-border p-3 space-y-1.5 bg-gray-50">
                  <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide">CE QU'IL VOUS FAUT</p>
                  {['Un selfie en temps réel', "Votre carte nationale d'identité"].map(item => (
                    <div key={item} className="flex items-center gap-2 text-xs text-gray-700">
                      <svg className="w-3.5 h-3.5 text-green-600 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                      </svg>
                      {item}
                    </div>
                  ))}
                </div>
                <button
                  onClick={() => setLocation('/account?tab=parametres')}
                  className="w-full py-3 rounded-xl bg-accent text-accent-foreground font-semibold text-sm hover:bg-accent/90 transition-colors"
                >
                  Vérifier mon identité
                </button>
              </div>
            ) : listing.status !== 'live' ? (
              <div className="rounded-xl bg-muted/60 border border-border p-4 text-center text-sm text-muted-foreground space-y-1">
                <p>{(listing.status as string) === 'sold' ? '✓ Ce véhicule a été vendu.' :
                   listing.status === 'expired' ? '⏱ Cette annonce a expiré et n\'est plus disponible.' :
                   listing.status === 'rejected' ? '❌ Cette annonce a été refusée par notre équipe.' :
                   listing.status === 'pending' ? '🕐 Cette annonce est en cours de vérification.' :
                   'Cette annonce n\'est plus disponible.'}</p>
                {listing.status === 'rejected' && (listing as any).rejectionReason && (
                  <p className="text-xs text-destructive/80 border border-destructive/20 rounded-lg px-3 py-2 mt-1 bg-destructive/5">
                    Motif : {(listing as any).rejectionReason}
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {/* Vacation mode banner */}
                {!isDealer && !isOwner && (listing as any).seller?.vacationMode && (
                  <div className="bg-amber-50 border border-amber-200 rounded p-3 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-500 flex-shrink-0 mt-0.5" />
                    <div className="text-sm text-amber-800">
                      <span className="font-medium">Ce vendeur est en vacances et répond peu.</span>
                      {(listing as any).seller?.vacationMessage && (
                        <p className="mt-0.5 text-amber-700">{(listing as any).seller.vacationMessage}</p>
                      )}
                    </div>
                  </div>
                )}
                {isAuthenticated && existingConversation ? (
                  <Button
                    className="w-full h-12 text-base bg-primary text-primary-foreground hover:bg-primary/90"
                    onClick={() => setLocation(`/messages/${existingConversation.id}`)}
                  >
                    <MessageCircle className="w-4 h-4 mr-2" />
                    Voir la conversation
                  </Button>
                ) : (
                  <Button
                    className="w-full h-12 text-base bg-primary text-primary-foreground hover:bg-primary/90"
                    onClick={handleContact}
                    disabled={startConversation.isPending}
                  >
                    {startConversation.isPending
                      ? <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      : <MessageCircle className="w-4 h-4 mr-2" />
                    }
                    {isDealer ? 'Contacter la concession' : 'Envoyer un message'}
                  </Button>
                )}
                {listing.condition !== 'new' && (
                  <Button
                    variant="outline"
                    className="w-full h-12 text-base border-accent/40 text-accent hover:bg-accent/5"
                    onClick={() => { if (!isAuthenticated) { setLocation('/login'); return; } setShowOffer(true); }}
                  >
                    <Tag className="w-4 h-4 mr-2" />
                    Faire une offre
                  </Button>
                )}
                <Button
                  variant="outline"
                  className="w-full h-12 text-base"
                  onClick={() => setShowBooking(true)}
                >
                  <CalendarCheck className="w-4 h-4 mr-2" />
                  Prendre un rendez-vous
                </Button>

                {/* ── Test-drive availability slots ─────────────────────── */}
                {!isOwner && availableUnbooked.length > 0 && (
                  <div className="border border-border rounded-xl p-3 space-y-2">
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide flex items-center gap-1.5">
                      <CalendarDays className="w-3.5 h-3.5" />
                      Essai disponible
                    </p>
                    <div className="flex flex-col gap-1.5">
                      {availableUnbooked.slice(0, 5).map((slot: any) => {
                        const d = new Date(slot.availableDate + 'T00:00:00');
                        const label = d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
                        const isJustBooked = bookingConfirmed === slot.id;
                        return (
                          <button
                            key={slot.id}
                            type="button"
                            onClick={() => !isJustBooked && handleBookSlot(slot)}
                            disabled={isJustBooked}
                            className={`flex items-center justify-between w-full px-3 py-2 rounded-lg border text-sm font-medium transition-all ${
                              isJustBooked
                                ? 'border-green-300 bg-green-50 text-green-700 cursor-default'
                                : 'border-accent/30 bg-accent/5 text-accent hover:bg-accent/10'
                            }`}
                          >
                            <span className="capitalize">{label} · {slot.availableFrom?.slice(0,5)}–{slot.availableTo?.slice(0,5)}</span>
                            {isJustBooked ? <Check className="w-3.5 h-3.5 text-green-600" /> : <CalendarDays className="w-3.5 h-3.5" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {listing.status === 'live' && (
                  <Button
                    variant="outline"
                    className="w-full"
                    onClick={() => setInspectOpen(true)}
                  >
                    <ClipboardCheck className="w-4 h-4 mr-2" />
                    Demander une inspection
                  </Button>
                )}
                {isAuthenticated && !isOwner && (
                  revealedPhone ? (
                    <a
                      href={`tel:${revealedPhone.replace(/\s/g, '')}`}
                      className="flex w-full h-10 items-center justify-center gap-2 rounded-md border border-border text-sm font-medium text-foreground bg-background hover:bg-muted transition-colors"
                    >
                      <Phone className="w-4 h-4 text-accent" />
                      {revealedPhone}
                    </a>
                  ) : (
                    <Button
                      variant="outline"
                      className="w-full"
                      disabled={revealing}
                      onClick={async () => {
                        setRevealing(true);
                        try {
                          const data = await customFetch<{ phone: string }>(`/api/listings/${listing.id}/contact-phone`);
                          setRevealedPhone(data.phone);
                        } catch {
                          toast({ title: 'Erreur', description: 'Impossible de récupérer le numéro.', variant: 'destructive' });
                        } finally {
                          setRevealing(false);
                        }
                      }}
                    >
                      {revealing
                        ? <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        : <Phone className="w-4 h-4 mr-2" />
                      }
                      Afficher le numéro
                      {!revealing && (
                        <span className="ml-2 text-muted-foreground font-normal tracking-widest">07 •• •• •• ••</span>
                      )}
                    </Button>
                  )
                )}
              </div>
            )}

            {/* Dealer card */}
            {isDealer && dealer && (
              <div
                className="mt-4 pt-4 border-t flex items-center gap-3 cursor-pointer hover:opacity-80 transition-opacity"
                onClick={() => setLocation(`/dealers/${(dealer as any)?.slug ?? dealerId}`)}
              >
                <div className="w-10 h-10 rounded-xl bg-primary overflow-hidden flex-shrink-0 flex items-center justify-center text-primary-foreground font-bold text-sm">
                  {(dealer as any).logoUrl
                    ? <img src={(dealer as any).logoUrl} alt="" className="w-full h-full object-cover" />
                    : (dealer as any).name?.split(' ').map((w: string) => w[0]).join('').toUpperCase().slice(0, 2)
                  }
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold truncate flex items-center gap-1">
                    {(dealer as any).name}
                    <ExternalLink className="w-3 h-3 text-muted-foreground inline flex-shrink-0" />
                  </p>
                  <p className="text-xs text-muted-foreground flex items-center gap-1">
                    Concessionnaire professionnel
                    {(dealer as any).avgRating != null && (
                      <span className="ml-1 text-amber-500 font-medium">★ {Number((dealer as any).avgRating).toFixed(1)}</span>
                    )}
                  </p>
                  {(dealer as any).responseRate != null && (
                    <p className="text-xs text-muted-foreground">
                      Taux de réponse : <span className="font-medium text-foreground">{(dealer as any).responseRate}%</span>
                    </p>
                  )}
                  {(() => {
                    const hrs = (dealer as any)?.avgResponseHours ?? (listing as any)?.sellerAvgResponseHours;
                    if (!hrs || hrs <= 0) return null;
                    const label = hrs <= 1 ? "Répond généralement en moins d'une heure"
                      : hrs <= 4 ? 'Répond généralement en quelques heures'
                      : hrs <= 24 ? 'Répond généralement sous 24h'
                      : `Répond généralement en ${Math.round(hrs / 24)} jour${Math.round(hrs / 24) > 1 ? 's' : ''}`;
                    return <p className="text-xs text-muted-foreground mt-0.5">{label}</p>;
                  })()}
                  {(dealer as any).address && (
                    <p className="text-xs text-muted-foreground truncate">
                      <MapPin className="w-2.5 h-2.5 inline mr-0.5" />{(dealer as any).address}
                    </p>
                  )}
                  <p className="text-xs text-accent mt-0.5">Visiter la vitrine →</p>
                </div>
              </div>
            )}

            {/* "All listings by dealer" link */}
            {isAuthenticated && !isOwner && isDealer && dealerId && (
              <div className="mt-2">
                <button
                  onClick={() => setLocation(`/dealers/${(dealer as any)?.slug ?? dealerId}?tab=vehicules`)}
                  className="text-xs text-muted-foreground hover:text-foreground transition-colors underline underline-offset-2"
                >
                  Voir toutes les annonces du concessionnaire
                </button>
              </div>
            )}

            {/* "All listings by seller" link */}
            {isAuthenticated && !isOwner && (listing as any).userId && !isDealer && (
              <div className="mt-3">
                <button
                  onClick={() => setLocation(`/listings?sellerId=${(listing as any).userId}`)}
                  className="text-xs text-muted-foreground hover:text-foreground transition-colors underline underline-offset-2"
                >
                  Voir toutes les annonces de ce vendeur
                </button>
              </div>
            )}

            {/* Report listing */}
            {isAuthenticated && !isOwner && (
              <div className="mt-2 text-center">
                <button
                  onClick={() => setShowReport(true)}
                  className="text-[11px] text-muted-foreground hover:text-destructive transition-colors flex items-center justify-center gap-1 mx-auto"
                >
                  <Flag className="w-3 h-3" />
                  Signaler cette annonce
                </button>
              </div>
            )}

            {/* Private seller card */}
            {!isDealer && isAuthenticated && listing.seller && (
              <div
                className="mt-4 pt-4 border-t flex items-center gap-3 cursor-pointer hover:opacity-80 transition-opacity"
                onClick={() => setLocation(`/profile/${(listing as any).userId}`)}
              >
                <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0 overflow-hidden">
                  {listing.seller.avatarUrl
                    ? <img src={listing.seller.avatarUrl} alt="" className="w-full h-full object-cover" />
                    : <span className="text-primary font-bold text-sm">
                        {listing.seller.name
                          ? listing.seller.name.split(' ').map((w: string) => w[0]).join('').toUpperCase().slice(0, 2)
                          : '?'}
                      </span>
                  }
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold truncate flex items-center gap-1">
                    {listing.seller.name ?? 'Vendeur particulier'}
                    <ExternalLink className="w-3 h-3 text-muted-foreground inline flex-shrink-0" />
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Membre depuis {new Date(listing.seller.createdAt).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}
                  </p>
                  {(listing.seller as any)?.bio && <p className="text-sm text-muted-foreground italic mt-1">{(listing.seller as any).bio}</p>}
                  {(listing.seller as any)?.contactHours && (
                    <div className='flex items-center gap-1.5 text-xs text-muted-foreground mt-1'>
                      <Clock3 className='w-3 h-3' />
                      <span>{(listing.seller as any).contactHours}</span>
                    </div>
                  )}
                  {rtData?.label && (
                    <div className="mt-1.5">
                      <Badge className='text-xs bg-green-100 text-green-700 border-0 px-2 py-0.5 flex items-center gap-1 w-fit'>
                        <Zap className='w-3 h-3' />
                        {rtData.label === 'Rapide' ? "Répond en moins d'1h"
                          : rtData.label === 'Normal' ? 'Répond dans la journée'
                          : 'Répond sous 24h'}
                      </Badge>
                    </div>
                  )}
                  {(listing as any).sellerVerified && (
                    <div className="mt-1 flex items-center gap-1 text-xs text-green-700">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span className="font-medium">Vendeur vérifié par AutoMoto ✓</span>
                    </div>
                  )}
                  {(() => {
                    const hrs = (listing as any)?.sellerAvgResponseHours;
                    if (!hrs || hrs <= 0) return null;
                    const label = hrs <= 1 ? "Répond généralement en moins d'une heure"
                      : hrs <= 4 ? 'Répond généralement en quelques heures'
                      : hrs <= 24 ? 'Répond généralement sous 24h'
                      : `Répond généralement en ${Math.round(hrs / 24)} jour${Math.round(hrs / 24) > 1 ? 's' : ''}`;
                    return <p className="text-xs text-muted-foreground mt-0.5">{label}</p>;
                  })()}
                  {/* Seller star rating summary */}
                  {sellerRatingsData && sellerRatingsData.ratingCount > 0 && (
                    <div className="mt-1 flex items-center gap-1 text-xs text-amber-500">
                      <span className="font-bold">{Number(sellerRatingsData.avgRating).toFixed(1)}</span>
                      <span>{'★'.repeat(Math.round(sellerRatingsData.avgRating))}{'☆'.repeat(5 - Math.round(sellerRatingsData.avgRating))}</span>
                      <span className="text-muted-foreground">({sellerRatingsData.ratingCount} avis)</span>
                    </div>
                  )}
                  {/* Trust score badge */}
                  {sellerProfile?.trustScore != null && (
                    <div className="mt-2 flex items-center gap-2">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold text-white ${
                        sellerProfile.trustLabel === 'Expert' ? 'bg-green-700'
                        : sellerProfile.trustLabel === 'Fiable' ? 'bg-green-500'
                        : sellerProfile.trustLabel === 'Bon' ? 'bg-blue-500'
                        : 'bg-gray-400'
                      }`}>
                        <ShieldCheck className="w-3 h-3" />
                        {sellerProfile.trustLabel}
                      </span>
                      <span className="text-xs text-muted-foreground">{sellerProfile.trustScore}/100</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Seller rating CTA — only for non-owner authenticated viewers of private listings */}
            {!isDealer && isAuthenticated && !isOwner && listing.seller && (
              <div className="mt-2 flex justify-end" onClick={e => e.stopPropagation()}>
                <button
                  onClick={() => setShowRatingDialog(true)}
                  className="text-xs text-muted-foreground hover:text-amber-500 transition-colors flex items-center gap-1"
                >
                  <span>⭐</span>
                  Laisser une note
                </button>
              </div>
            )}

            {!isDealer && (
              <div className="mt-4 flex items-center justify-center gap-2 text-sm text-muted-foreground">
                <ShieldCheck className="w-4 h-4 text-primary" />
                Échangez en toute sécurité via la messagerie interne
              </div>
            )}

            {/* Report listing — only for authenticated non-owners */}
            {isAuthenticated && !isOwner && (
              <div className="mt-4 pt-3 border-t flex justify-center">
                <button
                  onClick={() => setShowReport(true)}
                  className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-destructive transition-colors"
                >
                  <Flag className="w-3.5 h-3.5" />Signaler cette annonce
                </button>
              </div>
            )}
          </div>
        </div>

      </div>

      {/* Other listings from same seller/dealer */}
      <SellerListings listing={listing} />

      {/* Similar listings */}
      <SimilarListings listing={listing} />

      {/* Finance calculator */}
      {listing.price && Number(listing.price) > 0 && (
        <LoanCalculator price={Number(listing.price)} />
      )}

      {/* Mobile floating contact bar — hidden on desktop (lg) */}
      {isAuthenticated && !isOwner && listing.status === 'live' && user?.identityVerifiedAt && (
        <div className="fixed bottom-0 inset-x-0 z-40 lg:hidden bg-background/95 backdrop-blur-sm border-t border-border px-4 py-3 flex items-center gap-3 shadow-lg">
          <div className="shrink-0 self-center">
            <span className="text-sm font-bold text-primary leading-tight block">
              {Number(listing.price).toLocaleString('fr-FR')} <span className="text-xs font-normal text-muted-foreground">FCFA</span>
            </span>
            {(listing as any).originalPrice && (
              <span className="text-xs line-through text-muted-foreground">{Number((listing as any).originalPrice).toLocaleString('fr-FR')}</span>
            )}
          </div>
          {existingConversation ? (
            <Button
              className="flex-1 h-11 text-sm bg-primary text-primary-foreground hover:bg-primary/90"
              onClick={() => setLocation(`/messages/${existingConversation.id}`)}
            >
              <MessageCircle className="w-4 h-4 mr-1" />
              Voir la conversation
            </Button>
          ) : (
            <Button
              className="flex-1 h-11 text-sm bg-primary text-primary-foreground hover:bg-primary/90"
              onClick={handleContact}
              disabled={startConversation.isPending}
            >
              {startConversation.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : <MessageCircle className="w-4 h-4 mr-1" />}
              Message
            </Button>
          )}
          <Button
            variant="outline"
            className="h-11 w-11 p-0 shrink-0"
            onClick={handleToggleSave}
            disabled={savingListing}
            title={isSaved ? 'Retirer des favoris' : 'Ajouter aux favoris'}
          >
            <Heart className={`w-5 h-5 ${isSaved ? 'fill-red-500 text-red-500' : 'text-muted-foreground'}`} />
          </Button>
        </div>
      )}
      {/* Padding so content isn't hidden behind mobile bar */}
      <div className="h-20 lg:hidden" />

      {/* Report modal */}
      {showReport && !isOwner && isAuthenticated && (
        <ReportModal
          listingId={listing.id}
          onClose={() => setShowReport(false)}
          toast={toast}
        />
      )}

      {showBooking && (
        <BookingModal
          listingId={listing.id}
          title={listing.title}
          onClose={() => setShowBooking(false)}
        />
      )}

      {/* Faire une offre modal */}
      {showOffer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-card rounded-2xl shadow-xl w-full max-w-sm p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold">Faire une offre</h3>
              <button type="button" onClick={() => { setShowOffer(false); setOfferPrice(''); }} className="text-muted-foreground hover:text-foreground transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm text-muted-foreground">
              Prix affiché&nbsp;: <span className="font-semibold text-foreground">{listing.price?.toLocaleString('fr-FR')} FCFA</span>
            </p>
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Votre offre (FCFA)</label>
              <input
                type="number"
                min="0"
                value={offerPrice}
                onChange={e => setOfferPrice(e.target.value)}
                placeholder="Ex : 4 500 000"
                className="w-full px-4 py-3 rounded-xl border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-accent/40"
                autoFocus
              />
            </div>
            <p className="text-xs text-muted-foreground">Votre offre sera envoyée au vendeur par message. Il reste libre d&apos;accepter ou de refuser.</p>
            <div className="flex gap-3">
              <Button variant="outline" className="flex-1" onClick={() => { setShowOffer(false); setOfferPrice(''); }}>
                Annuler
              </Button>
              <Button
                className="flex-1 bg-accent text-accent-foreground hover:bg-accent/90"
                disabled={!offerPrice || offerSending}
                onClick={handleOffer}
              >
                {offerSending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Tag className="w-4 h-4 mr-2" />}
                Envoyer l&apos;offre
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Seller rating dialog */}
      {showRatingDialog && !isDealer && !isOwner && isAuthenticated && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-card rounded-2xl shadow-xl w-full max-w-sm p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold">Noter le vendeur</h3>
              <button
                type="button"
                onClick={() => { setShowRatingDialog(false); setRatingValue(0); setRatingComment(''); }}
                className="text-muted-foreground hover:text-foreground transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex justify-center gap-2">
              {[1, 2, 3, 4, 5].map(star => (
                <button
                  key={star}
                  type="button"
                  className={`text-3xl transition-colors ${star <= (ratingHover || ratingValue) ? 'text-amber-400' : 'text-muted-foreground/30'}`}
                  onClick={() => setRatingValue(star)}
                  onMouseEnter={() => setRatingHover(star)}
                  onMouseLeave={() => setRatingHover(0)}
                >
                  ★
                </button>
              ))}
            </div>
            {ratingValue > 0 && (
              <p className="text-center text-sm text-muted-foreground -mt-2">
                {ratingValue === 1 ? 'Très mauvais' : ratingValue === 2 ? 'Mauvais' : ratingValue === 3 ? 'Correct' : ratingValue === 4 ? 'Bien' : 'Excellent'}
              </p>
            )}
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Commentaire (optionnel)</label>
              <textarea
                value={ratingComment}
                onChange={e => setRatingComment(e.target.value)}
                placeholder="Partagez votre expérience avec ce vendeur…"
                rows={3}
                className="w-full px-4 py-3 rounded-xl border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-accent/40 resize-none"
              />
            </div>
            <div className="flex gap-3">
              <Button variant="outline" className="flex-1" onClick={() => { setShowRatingDialog(false); setRatingValue(0); setRatingComment(''); }}>
                Annuler
              </Button>
              <Button
                className="flex-1 bg-amber-500 hover:bg-amber-600 text-white border-transparent"
                disabled={!ratingValue || ratingSending}
                onClick={handleSubmitRating}
              >
                {ratingSending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <span className="mr-1">⭐</span>}
                Envoyer
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Inspection request dialog */}
      {inspectOpen && !isOwner && isAuthenticated && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={() => setInspectOpen(false)}>
          <div className="bg-card rounded-2xl shadow-xl w-full max-w-sm p-6 space-y-4" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold flex items-center gap-2">
                <ClipboardCheck className="w-5 h-5 text-primary" />
                Demande d&apos;inspection
              </h3>
              <button
                type="button"
                onClick={() => setInspectOpen(false)}
                className="text-muted-foreground hover:text-foreground transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm text-muted-foreground leading-relaxed">
              Souhaitez-vous qu&apos;un inspecteur certifié AutoMoto vérifie ce véhicule avant achat&nbsp;? Nos inspecteurs se déplacent à l&apos;adresse du vendeur. Frais&nbsp;: <strong className="text-foreground">15&nbsp;000 FCFA</strong>.
            </p>
            <div className="flex gap-3 pt-1">
              <Button variant="outline" className="flex-1" onClick={() => setInspectOpen(false)}>
                Annuler
              </Button>
              <Button
                className="flex-1"
                disabled={inspectSending}
                onClick={async () => {
                  setInspectSending(true);
                  try {
                    await customFetch(`/api/listings/${listing.id}/inspection-request`, { method: 'POST' });
                    setInspectOpen(false);
                    toast({ title: '✅ Demande envoyée', description: 'Un inspecteur vous contactera sous 24h.' });
                  } catch {
                    toast({ title: 'Erreur', description: 'Impossible d\'envoyer la demande.', variant: 'destructive' });
                  } finally {
                    setInspectSending(false);
                  }
                }}
              >
                {inspectSending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <ClipboardCheck className="w-4 h-4 mr-2" />}
                Confirmer la demande
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Slot booking confirmation modal */}
      {bookingSlot && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
          onClick={() => { setBookingSlotId(null); setBookingSlot(null); }}
        >
          <div
            className="bg-card border border-border rounded-2xl p-6 w-full max-w-sm shadow-xl space-y-4"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-semibold flex items-center gap-2">
                <CalendarDays className="w-4 h-4 text-accent" />
                Réserver un créneau d&apos;essai
              </h3>
              <button
                type="button"
                onClick={() => { setBookingSlotId(null); setBookingSlot(null); }}
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="bg-muted/40 rounded-xl px-4 py-3 text-sm space-y-1">
              <p className="font-medium capitalize text-foreground">
                {new Date(bookingSlot.availableDate + 'T00:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}
              </p>
              <p className="text-muted-foreground">
                {bookingSlot.availableFrom?.slice(0, 5)} – {bookingSlot.availableTo?.slice(0, 5)}
              </p>
            </div>
            <p className="text-sm text-muted-foreground">
              En confirmant, vous réservez ce créneau d&apos;essai. Le vendeur sera notifié et vous contactera pour confirmer le lieu.
            </p>
            <div className="flex gap-3">
              <Button
                variant="outline"
                className="flex-1"
                onClick={() => { setBookingSlotId(null); setBookingSlot(null); }}
              >
                Annuler
              </Button>
              <Button
                className="flex-1 bg-accent text-accent-foreground hover:bg-accent/90"
                disabled={bookingPending}
                onClick={confirmBookSlot}
              >
                {bookingPending
                  ? <Loader2 className="w-4 h-4 animate-spin mr-2" />
                  : <CalendarDays className="w-4 h-4 mr-2" />
                }
                Confirmer
              </Button>
            </div>
          </div>
        </div>
      )}
      {showContactModal && listing && (
        <ContactModal
          listingId={listing.id}
          title={listing.title}
          onClose={() => setShowContactModal(false)}
          onVerificationRequired={() => setShowVerifGate(true)}
        />
      )}
    </div>

  );
}
