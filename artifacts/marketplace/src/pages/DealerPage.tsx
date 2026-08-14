import React, { useState, useEffect, useRef } from 'react';
import { useParams, useSearch, useLocation } from 'wouter';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useGetDealer, useGetDealerListings, useGetDealerStats, customFetch, useStartConversation, useGetConversations, useGetConversationMessages, useSendMessage } from '@workspace/api-client-react';
import ListingCard from '@/components/ListingCard';
import DealerMap, { DealerMapGeocoded } from '@/components/DealerMap';
import BookingModal from '@/components/BookingModal';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import SeoHead from '@/components/SeoHead';
import {
  AlertTriangle, MapPin, Phone, Mail, CheckCircle, BarChart2,
  FileText, Car, Info, Clock, ChevronLeft, ChevronRight, Star, Send, Loader2, ExternalLink,
  ShieldCheck, CreditCard, Headphones, Truck, Wrench, Award, ThumbsUp, Users, Heart, Zap, CalendarCheck, CalendarDays, Play, BookOpen,
  LayoutGrid, SlidersHorizontal, X, MessageCircle, Eye, Link2, Check, Building2, Share2, List, Download, QrCode, Settings, Bell, BellOff,
  PhoneCall, ChevronDown,
} from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';

// ── Social platform definitions (shared with storefront footer) ───────────────
const SOCIAL_PLATFORMS_FT = [
  { id: 'instagram', label: 'Instagram', color: '#E1306C',
    svg: 'M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z' },
  { id: 'facebook',  label: 'Facebook',  color: '#1877F2',
    svg: 'M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z' },
  { id: 'tiktok',    label: 'TikTok',    color: '#000000',
    svg: 'M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z' },
  { id: 'youtube',   label: 'YouTube',   color: '#FF0000',
    svg: 'M23.495 6.205a3.007 3.007 0 0 0-2.088-2.088c-1.87-.501-9.396-.501-9.396-.501s-7.507-.01-9.396.501A3.007 3.007 0 0 0 .527 6.205a31.247 31.247 0 0 0-.522 5.805 31.247 31.247 0 0 0 .522 5.783 3.007 3.007 0 0 0 2.088 2.088c1.868.502 9.396.502 9.396.502s7.506 0 9.396-.502a3.007 3.007 0 0 0 2.088-2.088 31.247 31.247 0 0 0 .5-5.783 31.247 31.247 0 0 0-.5-5.805zM9.609 15.601V8.408l6.264 3.602z' },
  { id: 'whatsapp',  label: 'WhatsApp',  color: '#25D366',
    svg: 'M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413z' },
  { id: 'twitter',   label: 'X',         color: '#000000',
    svg: 'M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.744l7.73-8.835L1.254 2.25H8.08l4.713 6.231 5.45-6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z' },
  { id: 'linkedin',  label: 'LinkedIn',  color: '#0A66C2',
    svg: 'M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.605 0 4.276 2.372 4.276 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z' },
] as const;

// ── Post share bar ────────────────────────────────────────────────────────────
const SHARE_PLATFORMS = [
  { id: 'whatsapp', label: 'WhatsApp', color: '#25D366',
    getUrl: (url: string, title: string) => `https://wa.me/?text=${encodeURIComponent(title + '\n' + url)}` },
  { id: 'facebook', label: 'Facebook', color: '#1877F2',
    getUrl: (url: string) => `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}` },
  { id: 'twitter',  label: 'X (Twitter)', color: '#000000',
    getUrl: (url: string, title: string) => `https://twitter.com/intent/tweet?text=${encodeURIComponent(title)}&url=${encodeURIComponent(url)}` },
  { id: 'linkedin', label: 'LinkedIn', color: '#0A66C2',
    getUrl: (url: string) => `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}` },
] as const;

const SHARE_SVGS: Record<string, string> = {
  whatsapp: 'M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413z',
  facebook: 'M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z',
  twitter:  'M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.744l7.73-8.835L1.254 2.25H8.08l4.713 6.231 5.45-6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z',
  linkedin: 'M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.605 0 4.276 2.372 4.276 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z',
};

function PostShareBar({ title }: { title: string }) {
  const [copied, setCopied] = React.useState(false);
  const url = typeof window !== 'undefined' ? window.location.href : '';
  const handleCopy = async () => {
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch {}
  };
  return (
    <div className="mt-8 pt-6 border-t border-border flex items-center gap-3 flex-wrap">
      <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Partager</span>
      {SHARE_PLATFORMS.map(p => (
        <a key={p.id} href={p.getUrl(url, title)} target="_blank" rel="noopener noreferrer"
          title={p.label}
          className="w-8 h-8 rounded-full flex items-center justify-center hover:opacity-80 transition-opacity"
          style={{ backgroundColor: p.color }}>
          <svg viewBox="0 0 24 24" className="w-4 h-4 fill-white"><path d={SHARE_SVGS[p.id]} /></svg>
        </a>
      ))}
      <button type="button" onClick={handleCopy} title="Copier le lien"
        className={`w-8 h-8 rounded-full border flex items-center justify-center transition-all ${copied ? 'border-green-500 bg-green-50 text-green-600' : 'border-border text-muted-foreground hover:border-accent/50 hover:text-foreground'}`}>
        {copied ? <Check className="w-3.5 h-3.5" /> : <Link2 className="w-3.5 h-3.5" />}
      </button>
    </div>
  );
}

// ── Info page block renderer ──────────────────────────────────────────────────
type InfoBlock =
  | { id: string; type: 'text';    title?: string; text: string; size?: string }
  | { id: string; type: 'card-sm'; icon?: string;  title: string; text?: string }
  | { id: string; type: 'card-lg'; image?: string; title: string; text?: string; cta?: string; ctaUrl?: string };

const INFO_TEXT_SIZE_MAP: Record<string, string> = {
  xs: '0.75rem', sm: '0.875rem', base: '1rem', lg: '1.125rem', xl: '1.25rem',
};

/** Returns perceived brightness 0–255 for a hex color string. */
const _hexBrightness = (hex: string): number => {
  const c = hex.replace('#', '');
  if (c.length !== 6) return 200;
  const r = parseInt(c.slice(0, 2), 16), g = parseInt(c.slice(2, 4), 16), b = parseInt(c.slice(4, 6), 16);
  return 0.299 * r + 0.587 * g + 0.114 * b;
};

function parseInfoBlocksForView(content: string | null): InfoBlock[] | null {
  if (!content) return null;
  try {
    const p = JSON.parse(content);
    if (p.__infoPage && Array.isArray(p.blocks)) return p.blocks;
  } catch {}
  return null;
}

function InfoPageBlocks({ content, icoH2BoxStyle, icoH3BoxStyle, icoH2IcnCls, icoH3IcnCls, icoH2Cls, icoH3Cls, h2Align, h3Align, altSectionColor, cardRadius, sectionSpacing }: {
  content: string | null;
  icoH2BoxStyle?: React.CSSProperties;
  icoH3BoxStyle?: React.CSSProperties;
  icoH2IcnCls?: string;
  icoH3IcnCls?: string;
  icoH2Cls?: string;
  icoH3Cls?: string;
  h2Align?: string;
  h3Align?: string;
  altSectionColor?: string | null;
  cardRadius?: number;
  sectionSpacing?: number;
}) {
  const _cardRad = cardRadius ?? 16;
  const _cardRadStyle: React.CSSProperties = { borderRadius: `${_cardRad}px` };
  const _sectionSpacing = sectionSpacing ?? 40;
  const _a2 = h2Align ?? 'center';
  const _a3 = h3Align ?? 'left';
  const _sM: Record<string,string> = { xs:'0.75rem', sm:'0.875rem', base:'1rem', lg:'1.125rem', xl:'1.25rem', '2xl':'1.5rem', '3xl':'1.875rem' };
  const _h2Cls      = _a2 === 'right' ? 'text-right'    : _a2 === 'left' ? 'text-left'    : 'text-center';
  const _h3Cls      = _a3 === 'center' ? 'text-center'  : _a3 === 'right' ? 'text-right'  : '';
  const _h2JustCls  = _a2 === 'right' ? 'justify-end'   : _a2 === 'left' ? 'justify-start' : 'justify-center';
  const _H2S = icoH2BoxStyle ?? { width: 36, height: 36, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 } as React.CSSProperties;
  const _H3S = icoH3BoxStyle ?? { width: 20, height: 20, borderRadius: 4, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 } as React.CSSProperties;
  const _H2I = icoH2IcnCls ?? 'w-4 h-4';
  const _H3I = icoH3IcnCls ?? 'w-3 h-3';
  const _H2C = icoH2Cls ?? 'bg-muted text-muted-foreground';
  const _H3C = icoH3Cls ?? 'bg-muted text-foreground';
  // Try to parse new format (descTitle + description + infoCards)
  let parsed: any = null;
  try { parsed = JSON.parse(content ?? ''); } catch {}

  const isNewFmt = parsed?.__infoPage === true;

  if (isNewFmt) {
    const hasDesc = !!(parsed.description);
    const hasCards = !!(parsed.infoCards && parsed.infoCards.length > 0);

    // Build card groups for info cards rendering
    const cardGroups: Array<{ kind: 'sm-grid'; cards: any[] } | { kind: 'team-grid'; cards: any[] } | { kind: 'faq-group'; cards: any[] } | { kind: 'single'; card: any } | { kind: 'divider' }> = [];
    if (hasCards) {
      let ci = 0; const allCards: any[] = parsed.infoCards;
      while (ci < allCards.length) {
        if (allCards[ci].size === 'divider') {
          cardGroups.push({ kind: 'divider' }); ci++;
        } else if (allCards[ci].size === 'sm') {
          const grp: any[] = [];
          while (ci < allCards.length && allCards[ci].size === 'sm') { grp.push(allCards[ci]); ci++; }
          cardGroups.push({ kind: 'sm-grid', cards: grp });
        } else if (allCards[ci].size === 'team-member') {
          const grp: any[] = [];
          while (ci < allCards.length && allCards[ci].size === 'team-member') { grp.push(allCards[ci]); ci++; }
          cardGroups.push({ kind: 'team-grid', cards: grp });
        } else if (allCards[ci].size === 'faq') {
          const grp: any[] = [];
          while (ci < allCards.length && allCards[ci].size === 'faq') { grp.push(allCards[ci]); ci++; }
          cardGroups.push({ kind: 'faq-group', cards: grp });
        } else { cardGroups.push({ kind: 'single', card: allCards[ci] }); ci++; }
      }
    }

    // Split card groups into sections at dividers for alternating backgrounds
    const _sections: any[][] = [[]];
    for (const _g of cardGroups) {
      if (_g.kind === 'divider') _sections.push([]);
      else _sections[_sections.length - 1].push(_g);
    }
    const _renderGrp = (grp: any, gi: number): React.ReactNode => {
          if (grp.kind === 'sm-grid') {
            type SmGroup = { h2: string | null; cards: any[] };
            const smGroups: SmGroup[] = [];
            for (const c of grp.cards as any[]) {
              const h2 = (c.subtitle as string) || null;
              if (h2 || smGroups.length === 0) smGroups.push({ h2, cards: [c] });
              else smGroups[smGroups.length - 1].cards.push(c);
            }
            return (
              <div key={gi} className="space-y-4">
                {smGroups.map((group, gIdx) => (
                  <div key={gIdx} className="space-y-3">
                    {group.h2 && <h2 className={`text-xl tracking-wide ${_h2Cls} ${group.cards[0]?.subtitleCaps !== false ? 'uppercase' : ''}`} style={{ ...(group.cards[0]?.subtitleBold === false ? { fontWeight: 400 } : group.cards[0]?.subtitleBold === true ? { fontWeight: 700 } : {}) }}>{group.h2}</h2>}
                    <div className={`grid gap-3 ${group.cards.length === 1 ? 'grid-cols-1 max-w-sm' : group.cards.length === 2 ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-3'}`}>
                      {group.cards.map((card: any, i: number) => (
                        <div key={i} className={`bg-card border border-border rounded-2xl p-4 flex items-start gap-3${card.shadow ? ' shadow-md' : ''}`} style={_cardRadStyle}>
                          <div className={`rounded-xl ${_H2C}`} style={{ ..._H2S, marginTop: '0.125rem' }}>
                            {renderWhyIcon(card.icon, _H2I)}
                          </div>
                          <div className="min-w-0">
                            {card.title && <h3 className={`leading-snug ${_h3Cls} ${card.titleCaps ? 'uppercase tracking-wide' : ''}`} style={{ fontFamily: card.titleFont || undefined, fontStyle: (card as any).titleItalic ? 'italic' : undefined, ...(card.titleSize ? { fontSize: _sM[card.titleSize] ?? undefined } : {}), ...((card as any).titleBold === false ? { fontWeight: 400 } : (card as any).titleBold === true ? { fontWeight: 700 } : {}) }}>{card.title}</h3>}
                            {card.text && <p className={`${card.textSize ? `text-${card.textSize}` : ''} text-muted-foreground mt-0.5 leading-relaxed line-clamp-2`} style={{ fontFamily: card.textFont || undefined }}>{card.text}</p>}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            );
          }
          if (grp.kind === 'team-grid') {
            return (
              <div key={gi} className={`grid gap-4 ${grp.cards.length === 1 ? 'grid-cols-1 max-w-xs' : grp.cards.length <= 3 ? `grid-cols-2 sm:grid-cols-${Math.min(grp.cards.length, 3)}` : 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4'}`}>
                {(grp.cards as any[]).map((c: any, i: number) => {
                  const nm = c.title || '';
                  const ini = nm ? nm.split(' ').map((w: string) => w[0]).join('').slice(0, 2).toUpperCase() : '?';
                  return (
                    <div key={i} className={`bg-card border border-border p-5 flex flex-col items-center gap-2.5 text-center min-h-[190px] justify-start${c.shadow ? ' shadow-md' : ''}`} style={_cardRadStyle}>
                      <div className="w-20 h-20 rounded-full overflow-hidden flex-shrink-0 border border-border">
                        {c.image
                          ? <img src={c.image} alt={nm} className="w-full h-full object-cover" />
                          : <div className={`w-full h-full flex items-center justify-center text-xl font-bold text-white ${_H2C}`}>{ini}</div>}
                      </div>
                      {nm && <p className={`text-sm font-semibold leading-tight ${c.titleCaps ? 'uppercase tracking-wide' : ''}`} style={{ fontFamily: c.titleFont || undefined, fontStyle: (c as any).titleItalic ? 'italic' : undefined }}>{nm}</p>}
                      {c.subtitle && <p className="text-xs text-muted-foreground leading-snug -mt-1">{c.subtitle}</p>}
                      {c.text && <p className="text-xs text-muted-foreground leading-relaxed">{c.text}</p>}
                    </div>
                  );
                })}
              </div>
            );
          }
          if (grp.kind === 'faq-group') {
            return (
              <div key={gi} className={`border border-border overflow-hidden divide-y divide-border${(grp.cards as any[]).some((c: any) => c.shadow) ? ' shadow-md' : ''}`} style={_cardRadStyle}>
                {(grp.cards as any[]).map((c: any, i: number) => (
                  <details key={i} className="group">
                    <summary className="flex items-center justify-between gap-3 px-5 py-4 cursor-pointer list-none select-none hover:opacity-90 transition-opacity"
                      style={{ backgroundColor: c.bgColor || undefined, color: c.faqTextColor || undefined }}>
                      <span className={`text-sm font-semibold leading-snug ${c.titleCaps ? 'uppercase tracking-wide' : ''}`} style={{ fontFamily: c.titleFont || undefined, fontStyle: (c as any).titleItalic ? 'italic' : undefined }}>{c.title || 'Question'}</span>
                      <ChevronDown className="w-4 h-4 flex-shrink-0 transition-transform group-open:rotate-180" style={{ color: c.faqTextColor || undefined }} />
                    </summary>
                    {c.text && <div className="px-5 pb-4 pt-2 text-sm leading-relaxed bg-white border-t border-gray-300 text-foreground/80"
                      style={{ fontFamily: c.textFont || undefined }}>{c.text}</div>}
                  </details>
                ))}
              </div>
            );
          }
          const card = grp.card;
          if (card.size === 'vertical-lg' || card.size === 'vertical-md') {
            const imgH = card.size === 'vertical-lg' ? 320 : 200;
            return (
              <div key={gi}>
                {(card.title || card.icon) && (
                  <div className={`flex items-center ${_h2JustCls} gap-3 mb-4`}>
                    {card.icon && <div className={`rounded-xl ${_H2C} flex-shrink-0`} style={_H2S}>{renderWhyIcon(card.icon, _H2I)}</div>}
                    {card.title && <h2 className={`text-xl tracking-wide ${card.titleCaps !== false ? 'uppercase' : ''}`} style={{ fontFamily: card.titleFont || undefined, fontStyle: (card as any).titleItalic ? 'italic' : undefined, ...((card as any).titleBold === false ? { fontWeight: 400 } : (card as any).titleBold === true ? { fontWeight: 700 } : {}), ...(card.titleSize ? { fontSize: _sM[card.titleSize] ?? undefined } : {}) }}>{card.title}</h2>}
                  </div>
                )}
                <div className={`bg-card border border-border rounded-2xl overflow-hidden${card.shadow ? ' shadow-md' : ''}`} style={_cardRadStyle}>
                  {card.image && <div className="relative w-full" style={{ height: imgH }}><img src={card.image} alt="" className="absolute inset-0 w-full h-full object-cover" /></div>}
                  <div className="flex flex-col justify-center p-6">
                    {card.subtitle && <h3 className={`text-lg mb-3 tracking-wide ${_h3Cls} ${card.subtitleCaps ? 'uppercase' : ''}`} style={{ fontFamily: (card as any).subtitleFont || undefined, fontStyle: (card as any).subtitleItalic ? 'italic' : undefined, ...((card as any).subtitleBold === false ? { fontWeight: 400 } : (card as any).subtitleBold === true ? { fontWeight: 700 } : {}) }}>{card.subtitleIcon && <span className={`mr-1.5 align-middle relative -top-px ${_H3C}`} style={_H3S}>{renderWhyIcon(card.subtitleIcon, _H3I)}</span>}{card.subtitle}</h3>}
                    {card.text && <p className={`${card.textSize ? `text-${card.textSize}` : ''} text-muted-foreground leading-relaxed`} style={{ fontFamily: card.textFont || undefined }}>{card.text}</p>}
                    {card.cta && card.ctaUrl && <div className={`mt-4 flex ${{ center: 'justify-center', right: 'justify-end' }[(card as any).ctaAlign as string] ?? 'justify-start'}`}><a href={card.ctaUrl} data-dealer-cta {...(/^https?:\/\//.test(card.ctaUrl) ? { target: '_blank', rel: 'noopener noreferrer' } : {})} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors">{card.cta}</a></div>}
                  </div>
                </div>
              </div>
            );
          }
          if (card.size === 'banner-md') {
            return (
              <div key={gi}>
                {(card.title || card.icon) && (
                  <div className={`flex items-center ${_h2JustCls} gap-3 mb-4`}>
                    {card.icon && <div className={`rounded-xl ${_H2C} flex-shrink-0`} style={_H2S}>{renderWhyIcon(card.icon, _H2I)}</div>}
                    {card.title && <h2 className={`text-xl tracking-wide ${card.titleCaps !== false ? 'uppercase' : ''}`} style={{ fontFamily: card.titleFont || undefined, fontStyle: (card as any).titleItalic ? 'italic' : undefined, ...((card as any).titleBold === false ? { fontWeight: 400 } : (card as any).titleBold === true ? { fontWeight: 700 } : {}), ...(card.titleSize ? { fontSize: _sM[card.titleSize] ?? undefined } : {}) }}>{card.title}</h2>}
                  </div>
                )}
                <div className={`bg-card border border-border rounded-2xl overflow-hidden flex${card.shadow ? ' shadow-md' : ''}`} style={{ minHeight: '280px', ..._cardRadStyle }}>
                  {card.image && <div className="w-2/5 flex-shrink-0 relative"><img src={card.image} alt="" className="absolute inset-0 w-full h-full object-cover" /></div>}
                  <div className={`flex flex-col justify-center p-6 ${card.image ? 'w-3/5' : 'w-full'}`}>
                    {card.subtitle && <h3 className={`text-lg mb-3 tracking-wide ${_h3Cls} ${card.subtitleCaps ? 'uppercase' : ''}`} style={{ fontFamily: (card as any).subtitleFont || undefined, fontStyle: (card as any).subtitleItalic ? 'italic' : undefined, ...((card as any).subtitleBold === false ? { fontWeight: 400 } : (card as any).subtitleBold === true ? { fontWeight: 700 } : {}) }}>{card.subtitleIcon && <span className={`mr-1.5 align-middle relative -top-px ${_H3C}`} style={_H3S}>{renderWhyIcon(card.subtitleIcon, _H3I)}</span>}{card.subtitle}</h3>}
                    {card.text && <p className={`${card.textSize ? `text-${card.textSize}` : ''} text-muted-foreground leading-relaxed`} style={{ fontFamily: card.textFont || undefined }}>{card.text}</p>}
                    {card.cta && card.ctaUrl && <div className={`mt-4 flex ${{ center: 'justify-center', right: 'justify-end' }[(card as any).ctaAlign as string] ?? 'justify-start'}`}><a href={card.ctaUrl} data-dealer-cta {...(/^https?:\/\//.test(card.ctaUrl) ? { target: '_blank', rel: 'noopener noreferrer' } : {})} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors">{card.cta}</a></div>}
                  </div>
                </div>
              </div>
            );
          }
          if (card.size === 'banner') {
            return (
              <div key={gi}>
                {(card.title || card.icon) && (
                  <div className={`flex items-center ${_h2JustCls} gap-3 mb-4`}>
                    {card.icon && <div className={`rounded-xl ${_H2C} flex-shrink-0`} style={_H2S}>{renderWhyIcon(card.icon, _H2I)}</div>}
                    {card.title && <h2 className={`text-xl tracking-wide ${card.titleCaps !== false ? 'uppercase' : ''}`} style={{ fontFamily: card.titleFont || undefined, fontStyle: (card as any).titleItalic ? 'italic' : undefined, ...((card as any).titleBold === false ? { fontWeight: 400 } : (card as any).titleBold === true ? { fontWeight: 700 } : {}), ...(card.titleSize ? { fontSize: _sM[card.titleSize] ?? undefined } : {}) }}>{card.title}</h2>}
                  </div>
                )}
                <div className={`bg-card border border-border rounded-2xl overflow-hidden flex${card.shadow ? ' shadow-md' : ''}`} style={{ minHeight: '520px', ..._cardRadStyle }}>
                  {card.image && <div className="w-1/2 flex-shrink-0 relative"><img src={card.image} alt="" className="absolute inset-0 w-full h-full object-cover" /></div>}
                  <div className={`flex flex-col justify-center p-6 ${card.image ? 'w-1/2' : 'w-full'}`}>
                    {card.subtitle && <h3 className={`text-lg mb-3 tracking-wide ${_h3Cls} ${card.subtitleCaps ? 'uppercase' : ''}`} style={{ fontFamily: (card as any).subtitleFont || undefined, fontStyle: (card as any).subtitleItalic ? 'italic' : undefined, ...((card as any).subtitleBold === false ? { fontWeight: 400 } : (card as any).subtitleBold === true ? { fontWeight: 700 } : {}) }}>{card.subtitleIcon && <span className={`mr-1.5 align-middle relative -top-px ${_H3C}`} style={_H3S}>{renderWhyIcon(card.subtitleIcon, _H3I)}</span>}{card.subtitle}</h3>}
                    {card.text && <p className={`${card.textSize ? `text-${card.textSize}` : ''} text-muted-foreground leading-relaxed`} style={{ fontFamily: card.textFont || undefined }}>{card.text}</p>}
                  </div>
                </div>
              </div>
            );
          }
          if (card.size === 'cta-strip') {
            const bgCol = (card as any).bgColor || null;
            return (
              <div key={gi} className="rounded-2xl overflow-hidden py-10 px-6 text-center flex flex-col items-center gap-4" style={{ background: bgCol ?? 'var(--accent)', color: '#fff', ..._cardRadStyle }}>
                {card.icon && <div className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center flex-shrink-0 mx-auto">{renderWhyIcon(card.icon, 'w-5 h-5')}</div>}
                {card.title && <h2 className={`text-xl ${card.titleCaps ? 'uppercase tracking-wide' : ''} drop-shadow-sm`} style={{ fontFamily: card.titleFont || undefined, fontStyle: (card as any).titleItalic ? 'italic' : undefined, ...((card as any).titleBold === false ? { fontWeight: 400 } : (card as any).titleBold === true ? { fontWeight: 700 } : {}), ...(card.titleSize ? { fontSize: _sM[card.titleSize] ?? undefined } : {}) }}>{card.title}</h2>}
                {card.text && <p className="text-white/85 max-w-lg leading-relaxed" style={{ fontFamily: card.textFont || undefined }}>{card.text}</p>}
                {card.cta && card.ctaUrl && (
                  <a href={card.ctaUrl} {...(/^https?:\/\//.test(card.ctaUrl) ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                    className="mt-2 inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-white text-foreground text-sm font-bold shadow hover:opacity-90 transition-opacity">
                    {card.cta}
                  </a>
                )}
              </div>
            );
          }
          // testimonial
          if (card.size === 'testimonial') {
            const stars = Math.min(5, Math.max(1, parseInt((card.icon || '').replace(/[^0-9]/g, '') || '5', 10)));
            const ratingLabel = '★'.repeat(stars) + '☆'.repeat(5 - stars);
            const authorName = card.title || 'Client satisfait';
            const quote = card.text || '';
            const initials = authorName.split(' ').map((w: string) => w[0]).join('').slice(0, 2).toUpperCase();
            return (
              <div key={gi} className={`p-6 rounded-2xl border border-border bg-card${card.shadow ? ' shadow-md' : ''}`} style={{ ..._cardRadStyle, ...((card as any).bgColor ? { background: (card as any).bgColor } : {}) }}>
                <div className={`flex flex-col items-${card.ctaAlign === 'center' ? 'center text-center' : card.ctaAlign === 'right' ? 'end text-right' : 'start text-left'} gap-3`}>
                  <div className="text-amber-400 text-lg tracking-widest">{ratingLabel}</div>
                  {quote && <p className={`text-sm italic leading-relaxed text-muted-foreground`} style={{ fontFamily: card.textFont || undefined }}>"{quote}"</p>}
                  <div className={`flex items-center gap-2 ${card.ctaAlign === 'center' ? 'justify-center' : card.ctaAlign === 'right' ? 'justify-end' : ''}`}>
                    <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white flex-shrink-0 ${_H2C}`} style={_H2S}>{initials}</div>
                    <span className="text-sm font-semibold" style={{ fontFamily: card.titleFont || undefined, fontStyle: (card as any).titleItalic ? 'italic' : undefined }}>{authorName}</span>
                    {card.subtitle && <span className="text-xs text-muted-foreground">— {card.subtitle}</span>}
                  </div>
                </div>
              </div>
            );
          }
          // lg
          return (
            <div key={gi}>
              {(card.title || card.icon) && (
                <div className={`flex items-center ${_h2JustCls} gap-3 mb-4`}>
                  {card.icon && <div className={`rounded-xl ${_H2C} flex-shrink-0`} style={_H2S}>{renderWhyIcon(card.icon, _H2I)}</div>}
                  {card.title && <h2 className={`text-xl tracking-wide ${card.titleCaps !== false ? 'uppercase' : ''}`} style={{ fontFamily: card.titleFont || undefined, fontStyle: (card as any).titleItalic ? 'italic' : undefined, ...((card as any).titleBold === false ? { fontWeight: 400 } : (card as any).titleBold === true ? { fontWeight: 700 } : {}), ...(card.titleSize ? { fontSize: _sM[card.titleSize] ?? undefined } : {}) }}>{card.title}</h2>}
                </div>
              )}
              <div className={`bg-card border border-border rounded-2xl p-5${card.shadow ? ' shadow-md' : ''}`} style={_cardRadStyle}>
                {card.subtitle && <h3 className={`text-lg mb-2 tracking-wide ${_h3Cls} ${card.subtitleCaps ? 'uppercase' : ''}`} style={{ fontFamily: (card as any).subtitleFont || undefined, fontStyle: (card as any).subtitleItalic ? 'italic' : undefined, ...((card as any).subtitleBold === false ? { fontWeight: 400 } : (card as any).subtitleBold === true ? { fontWeight: 700 } : {}) }}>{card.subtitleIcon && <span className={`mr-1.5 align-middle relative -top-px ${_H3C}`} style={_H3S}>{renderWhyIcon(card.subtitleIcon, _H3I)}</span>}{card.subtitle}</h3>}
                {card.text && <p className={`${card.textSize ? `text-${card.textSize}` : ''} text-muted-foreground leading-relaxed`} style={{ fontFamily: card.textFont || undefined }}>{card.text}</p>}
                {card.cta && card.ctaUrl && <div className={`mt-4 flex ${{ center: 'justify-center', right: 'justify-end' }[(card as any).ctaAlign as string] ?? 'justify-start'}`}><a href={card.ctaUrl} data-dealer-cta {...(/^https?:\/\//.test(card.ctaUrl) ? { target: '_blank', rel: 'noopener noreferrer' } : {})} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors">{card.cta}</a></div>}
              </div>
            </div>
          );
    };
    return (
      <div>
        {hasCards && (
          <>
            {_sections[0] && _sections[0].length > 0 && (
              <div className="space-y-8">{_sections[0].map(_renderGrp)}</div>
            )}
            {_sections.length > 1 && _sections.slice(1).some(s => s.length > 0) && (() => {
              // Filter out empty sections first, then colour from the END so that
              // inserting a divider before the last section never changes the last
              // section's background (it is always bg-muted when total > 1).
              // 1-section  → bg-white  (same as before)
              // 2-sections → [white, muted]  (same as before)
              // 4-sections → [white, muted, white, muted]  (same as before)
              // 3/5-section pages: last section is now muted instead of white,
              //   which is the stable behaviour the user needs.
              const nonEmpty = _sections.slice(1).filter(s => s.length > 0);
              const n = nonEmpty.length;
              return (
                <div style={{ width: '100vw', marginLeft: 'calc(-50vw + 50%)' }}>
                  {nonEmpty.map((sec, ri) => {
                    const bgCls = n === 1
                      ? 'bg-white dark:bg-zinc-900'
                      : (n - 1 - ri) % 2 === 0
                        ? 'bg-muted'
                        : 'bg-white dark:bg-zinc-900';
                    return (
                      <div key={ri} className={`${bgCls}`} style={{ paddingTop: `${_sectionSpacing}px`, paddingBottom: `${_sectionSpacing}px` }}>
                        <div className="max-w-[1320px] mx-auto px-4 sm:px-6">
                          <div className="space-y-8">{sec.map(_renderGrp)}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </>
        )}
        {!parsed.descTitle && !hasDesc && !hasCards && (
          <p className="text-sm text-muted-foreground italic">Aucun contenu pour le moment.</p>
        )}
      </div>
    );
  }

  // ── Legacy: old block format ──
  const blocks = parseInfoBlocksForView(content);
  if (!blocks) {
    let displayText = content;
    try {
      const p = JSON.parse(content ?? '');
      if (p.__tagPage) displayText = p.description ?? null;
    } catch {}
    return displayText
      ? <p className="whitespace-pre-wrap text-sm text-muted-foreground leading-relaxed">{displayText}</p>
      : <p className="text-sm text-muted-foreground italic">Aucun contenu pour le moment.</p>;
  }
  if (blocks.length === 0) return <p className="text-sm text-muted-foreground italic">Aucun contenu pour le moment.</p>;

  type Group = { kind: 'single'; block: InfoBlock } | { kind: 'grid'; blocks: InfoBlock[] };
  const groups: Group[] = [];
  for (const block of blocks) {
    if (block.type === 'card-sm') {
      const last = groups[groups.length - 1];
      if (last?.kind === 'grid') { last.blocks.push(block); }
      else groups.push({ kind: 'grid', blocks: [block] });
    } else { groups.push({ kind: 'single', block }); }
  }

  return (
    <div className="space-y-8">
      {groups.map((group, gi) => {
        if (group.kind === 'grid') {
          return (
            <div key={gi} className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              {group.blocks.map((b: any) => (
                <div key={b.id} className="flex gap-4 p-4 rounded-2xl border border-border bg-background" style={_cardRadStyle}>
                  <div className="flex-shrink-0 w-11 h-11 flex items-center justify-center rounded-xl bg-muted text-xl leading-none">{b.icon || '⭐'}</div>
                  <div className="min-w-0">
                    <p className={`${b.titleSize ? `text-${b.titleSize}` : 'text-sm'} ${b.titleBold !== false ? 'font-semibold' : 'font-normal'} ${b.titleCaps ? 'uppercase tracking-wide' : ''}`} style={{ fontFamily: b.titleFont || undefined }}>{b.title}</p>
                    {b.text && <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">{b.text}</p>}
                  </div>
                </div>
              ))}
            </div>
          );
        }
        const { block } = group;
        if (block.type === 'text') {
          const heading = block.title || block.text;
          const body    = block.title ? block.text : null;
          return (
            <div key={block.id}>
              {heading && <h3 className={`tracking-wide mb-3 text-center ${(block as any).titleCaps ? 'uppercase' : ''}`} style={{ fontFamily: (block as any).titleFont || undefined, ...((block as any).titleSize ? { fontSize: _sM[(block as any).titleSize] ?? undefined } : {}), ...((block as any).titleBold === false ? { fontWeight: 400 } : { fontWeight: 700 }) }}>{heading}</h3>}
              {body && <p className="text-muted-foreground leading-relaxed whitespace-pre-wrap" style={{ fontSize: INFO_TEXT_SIZE_MAP[block.size ?? ''] || undefined }}>{body}</p>}
            </div>
          );
        }
        if (block.type === 'card-lg') {
          return (
            <div key={block.id} className={`rounded-2xl border border-border bg-card overflow-hidden${(block as any).image ? ' sm:flex' : ''}`} style={_cardRadStyle}>
              {(block as any).image && <div className="sm:w-64 flex-shrink-0 h-48 sm:h-auto"><img src={(block as any).image} alt="" className="w-full h-full object-cover" /></div>}
              <div className="p-5 flex flex-col justify-center gap-2">
                {block.title && <h3 className={`tracking-wide mb-1 text-center ${(block as any).titleCaps ? 'uppercase' : ''}`} style={{ fontFamily: (block as any).titleFont || undefined, ...((block as any).titleSize ? { fontSize: _sM[(block as any).titleSize] ?? undefined } : {}), ...((block as any).titleBold === false ? { fontWeight: 400 } : { fontWeight: 700 }) }}>{block.title}</h3>}
                {block.text && <p className="text-sm text-muted-foreground leading-relaxed">{block.text}</p>}
                {(block as any).cta && (block as any).ctaUrl && (
                  <a href={(block as any).ctaUrl} target="_blank" rel="noopener noreferrer"
                    className="mt-2 self-start inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-accent text-accent-foreground text-sm font-medium hover:bg-accent/90 transition-colors">
                    {(block as any).cta}
                  </a>
                )}
              </div>
            </div>
          );
        }
        return null;
      })}
    </div>
  );
}

const WHY_ICON_MAP: Record<string, React.ElementType> = {
  ShieldCheck, CreditCard, Headphones, Star, Clock, Truck, Wrench,
  Award, ThumbsUp, MapPin, Phone, Zap, Users, Heart, CheckCircle,
};
function renderWhyIcon(icon: string, className: string) {
  if (icon.startsWith('/') || icon.startsWith('http')) {
    return <img src={icon} alt="" className={`object-contain ${className}`} />;
  }
  const Comp = WHY_ICON_MAP[icon];
  if (Comp) return <Comp className={className} />;
  return <span className="text-xl leading-none">{icon}</span>;
}

// ── Cover carousel ─────────────────────────────────────────────────────────────
interface HeroTextCfg {
  text: string;  font: string;  size: number;  color: string;  bold?: boolean;  italic?: boolean;  shadow?: boolean;
  text2?: string; font2?: string; size2?: number; color2?: string; bold2?: boolean; italic2?: boolean; shadow2?: boolean;
  align: 'left'|'center'|'right';
}

function parseHeroTexts(raw?: string | null): (HeroTextCfg | null)[] {
  try {
    if (!raw) return [];
    const p = JSON.parse(raw);
    if (Array.isArray(p)) return p;
    if (p?.text) return [p]; // backward compat: single object
    return [];
  } catch { return []; }
}

function loadGoogleFontOnce(family: string) {
  const id = `gfont-${family.replace(/\s/g, '-')}`;
  if (typeof document !== 'undefined' && !document.getElementById(id)) {
    const l = document.createElement('link'); l.id = id; l.rel = 'stylesheet';
    l.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family)}:wght@400;700&display=swap`;
    document.head.appendChild(l);
  }
}

const SYSTEM_FONTS = new Set(['Inter', 'Georgia']);

interface CtaProps { enabled?: boolean; text?: string | null; url?: string | null; color?: string | null; textColor?: string | null; shape?: string | null; slideIndex?: number | null; size?: string | null; hover?: string | null }
function ctaSizeCls(size?: string | null) {
  if (size === 'xs')  return 'px-2.5 py-1 text-[11px]';
  if (size === 'sm')  return 'px-3 py-1.5 text-xs';
  if (size === 'lg')  return 'px-6 py-3 text-base';
  if (size === 'xl')  return 'px-8 py-4 text-lg';
  if (size === '2xl') return 'px-10 py-5 text-xl';
  return 'px-4 py-2 text-sm'; // md default
}


function ctaRadius(shape?: string | null) {
  if (shape === 'pill' || shape === 'arrow-modern') return '999px';
  if (shape === 'square') return '0px';
  return '8px';
}

function ctaHoverCls(hover?: string | null) {
  if (hover === 'lift') return 'hover:-translate-y-0.5 hover:shadow-lg transition-all duration-200';
  if (hover === 'grow') return 'hover:scale-105 transition-transform duration-200';
  return 'hover:opacity-80 transition-opacity duration-200'; // lighten (default)
}

function CoverCarousel({ photos, heroText, cta, coverDisplayMode, coverDarken, compact, compactBannerUrl, dealerName, dealerCity, heroSize, heroBgColor }: { photos: string[]; heroText?: string | null; cta?: CtaProps; coverDisplayMode?: string; coverDarken?: number; compact?: boolean; compactBannerUrl?: string | null; dealerName?: string; dealerCity?: string; heroSize?: string; heroBgColor?: string }) {
  const isRandom = coverDisplayMode === 'random';
  const [idx, setIdx] = useState(() => isRandom && photos.length > 1 ? Math.floor(Math.random() * photos.length) : 0);
  const [paused, setPaused] = useState(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const heroTexts = parseHeroTexts(heroText);
  const cfg: HeroTextCfg | null = heroTexts[idx] ?? null;

  // Load Google Fonts for every configured slide upfront
  useEffect(() => {
    heroTexts.forEach(c => {
      if (c?.font && !SYSTEM_FONTS.has(c.font)) loadGoogleFontOnce(c.font);
    });
  }, [heroText]);

  useEffect(() => {
    if (isRandom || photos.length <= 1 || paused) return;
    timerRef.current = setInterval(() => setIdx(i => (i + 1) % photos.length), 4000);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [isRandom, photos.length, paused]);

  // cfg is per-slide — compute alignment for current idx
  const alignClass = cfg?.align === 'center' ? 'text-center' : cfg?.align === 'right' ? 'text-right' : 'text-left';

  // For the empty-state we show the first configured slot (if any)
  const firstCfg = heroTexts.find(c => c?.text) ?? null;
  const firstAlign = firstCfg?.align === 'center' ? 'text-center' : firstCfg?.align === 'right' ? 'text-right' : 'text-left';

  const showCta = cta?.enabled && cta.text && cta.url;
  const fullHeightCls = heroSize === 'small' ? 'hero-compact' : heroSize === 'large' ? 'hero-large' : 'hero-standard';

  if (photos.length === 0) {
    return (
      <div className={`relative w-full flex items-center transition-all duration-500 ${compact ? 'h-[240px] sm:h-[380px]' : fullHeightCls}`}
        style={heroBgColor ? { backgroundColor: heroBgColor } : { background: 'linear-gradient(135deg, #334155, #0f172a)' }}>
        {(firstCfg || showCta) && (
          <div className="w-full max-w-[1320px] mx-auto px-4 sm:px-6" style={{ textAlign: firstCfg?.align ?? 'left' }}>
            {firstCfg && (
              <span style={{ fontFamily: firstCfg.font, fontSize: firstCfg.size, color: firstCfg.color, fontWeight: firstCfg.bold !== false ? 700 : 400, fontStyle: firstCfg.italic ? 'italic' : 'normal', textShadow: firstCfg.shadow !== false ? '0 2px 8px rgba(0,0,0,.7)' : 'none', lineHeight: 1.2, display: 'block' }}>
                {firstCfg.text}
              </span>
            )}
            {firstCfg?.text2 && (
              <span style={{ fontFamily: firstCfg.font2 ?? firstCfg.font, fontSize: firstCfg.size2 ?? Math.round(firstCfg.size * 0.62), color: firstCfg.color2 ?? firstCfg.color, fontWeight: firstCfg.bold2 ? 700 : 400, fontStyle: firstCfg.italic2 ? 'italic' : 'normal', textShadow: firstCfg.shadow2 !== false ? '0 1px 6px rgba(0,0,0,.7)' : 'none', lineHeight: 1.3, display: 'block', marginTop: '0.3em' }}>
                {firstCfg.text2}
              </span>
            )}
            {showCta && (() => {
              const col = cta!.color || '#f59e0b';
              const mt = firstCfg ? '1em' : undefined;
              const tgt = /^https?:\/\//.test(cta!.url!) ? '_blank' : undefined;
              const rel = tgt ? 'noopener noreferrer' : undefined;
              const sz = ctaSizeCls(cta!.size);
              const hov = ctaHoverCls(cta!.hover);
              if (cta!.shape === 'text-arrow') return (
                <a href={cta!.url!} target={tgt} rel={rel} style={{ color: col, marginTop: mt }}
                  className={`${sz} ${hov} font-semibold flex items-center gap-1.5 bg-transparent`}>
                  {cta!.text} <span>→</span>
                </a>
              );
              if (cta!.shape === 'arrow-modern') return (
                <a href={cta!.url!} target={tgt} rel={rel} style={{ color: col, borderColor: col, borderRadius: '9999px', marginTop: mt }}
                  className={`${sz} ${hov} font-semibold border-2 bg-transparent inline-flex items-center gap-1.5`}>
                  {cta!.text}
                  <span className="w-4 h-4 rounded-full border border-current inline-flex items-center justify-center text-[10px]">↗</span>
                </a>
              );
              return (
                <a href={cta!.url!} target={tgt} rel={rel}
                  className={`inline-flex items-center gap-1 font-semibold ${hov} ${sz}`}
                  style={{ backgroundColor: col, borderRadius: ctaRadius(cta!.shape), marginTop: mt, color: cta!.textColor ?? '#ffffff' }}>
                  {cta!.text}
                  <ChevronRight className="w-3.5 h-3.5" />
                </a>
              );
            })()}
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={`relative w-full overflow-hidden group transition-all duration-500 ${compact ? 'h-[240px] sm:h-[380px]' : fullHeightCls}`}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      {/* Compact banner (internal pages) — replaces slides when present */}
      {compact && compactBannerUrl
        ? <img src={compactBannerUrl} alt="" className="absolute inset-0 w-full h-full object-cover" />
        : photos.map((url, i) => (
            <img
              key={url}
              src={url}
              alt={[dealerName, dealerCity, `photo ${i + 1}`].filter(Boolean).join(' — ')}
              className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-700 ${i === idx ? 'opacity-100' : 'opacity-0'}`}
            />
          ))
      }

      {/* Darken overlay */}
      {coverDarken != null && coverDarken > 0 && (
        <div className="absolute inset-0 pointer-events-none z-[5]" style={{ background: `rgba(0,0,0,${coverDarken})` }} />
      )}

      {/* Per-slide hero text + CTA overlay */}
      {(cfg?.text || (showCta && idx === (cta!.slideIndex ?? 0))) && (
        <div
          className="absolute inset-0 flex items-center z-10 pointer-events-none"
          style={{ background: 'radial-gradient(ellipse at center, rgba(0,0,0,.35) 0%, rgba(0,0,0,.08) 70%, transparent 100%)' }}
        >
          <div className="w-full max-w-[1320px] mx-auto px-4 sm:px-6" style={{ textAlign: cfg?.align ?? 'left' }}>
            {cfg?.text && (
              <span style={{ fontFamily: cfg.font, fontSize: cfg.size, color: cfg.color, fontWeight: cfg.bold !== false ? 700 : 400, fontStyle: cfg.italic ? 'italic' : 'normal', textShadow: cfg.shadow !== false ? '0 2px 12px rgba(0,0,0,.8)' : 'none', lineHeight: 1.2, display: 'block' }}>
                {cfg.text}
              </span>
            )}
            {cfg?.text2 && (
              <span style={{ fontFamily: cfg.font2 ?? cfg.font, fontSize: cfg.size2 ?? Math.round(cfg.size * 0.62), color: cfg.color2 ?? cfg.color, fontWeight: cfg.bold2 ? 700 : 400, fontStyle: cfg.italic2 ? 'italic' : 'normal', textShadow: cfg.shadow2 !== false ? '0 1px 8px rgba(0,0,0,.8)' : 'none', lineHeight: 1.3, display: 'block', marginTop: '0.3em' }}>
                {cfg.text2}
              </span>
            )}
            {showCta && idx === (cta!.slideIndex ?? 0) && (() => {
              const col = cta!.color || '#f59e0b';
              const mt = cfg?.text ? '1em' : undefined;
              const tgt = /^https?:\/\//.test(cta!.url!) ? '_blank' : undefined;
              const rel = tgt ? 'noopener noreferrer' : undefined;
              const sz = ctaSizeCls(cta!.size);
              const hov = ctaHoverCls(cta!.hover);
              if (cta!.shape === 'text-arrow') return (
                <a href={cta!.url!} target={tgt} rel={rel} style={{ color: col, marginTop: mt }}
                  className={`pointer-events-auto ${sz} ${hov} font-semibold flex items-center gap-1.5 bg-transparent`}>
                  {cta!.text} <span>→</span>
                </a>
              );
              if (cta!.shape === 'arrow-modern') return (
                <a href={cta!.url!} target={tgt} rel={rel} style={{ color: col, borderColor: col, borderRadius: '9999px', marginTop: mt }}
                  className={`pointer-events-auto ${sz} ${hov} font-semibold border-2 bg-transparent inline-flex items-center gap-1.5`}>
                  {cta!.text}
                  <span className="w-4 h-4 rounded-full border border-current inline-flex items-center justify-center text-[10px]">↗</span>
                </a>
              );
              return (
                <a href={cta!.url!} target={tgt} rel={rel}
                  className={`pointer-events-auto inline-flex items-center gap-1 font-semibold ${hov} ${sz}`}
                  style={{ backgroundColor: col, borderRadius: ctaRadius(cta!.shape), marginTop: mt, color: cta!.textColor ?? '#ffffff' }}>
                  {cta!.text}
                  <ChevronRight className="w-3.5 h-3.5" />
                </a>
              );
            })()}
          </div>
        </div>
      )}

      {/* Arrows */}
      {photos.length > 1 && (
        <>
          <button
            type="button"
            onClick={() => setIdx((idx - 1 + photos.length) % photos.length)}
            className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/50 text-white flex items-center justify-center hover:bg-black/75 transition-colors opacity-0 group-hover:opacity-100 z-20"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => setIdx((idx + 1) % photos.length)}
            className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/50 text-white flex items-center justify-center hover:bg-black/75 transition-colors opacity-0 group-hover:opacity-100 z-20"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </>
      )}

      {/* Dots */}
      {photos.length > 1 && (
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex gap-1.5 z-20">
          {photos.map((_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setIdx(i)}
              className={`h-1.5 rounded-full transition-all duration-300 ${i === idx ? 'w-5 bg-white' : 'w-1.5 bg-white/50'}`}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// ── Render markdown-style links [text](url) as <a> tags ──
// Maps the LinkedTextarea quick-pick chip hashes → storefront tab IDs
const TAB_HASH_MAP: Record<string, string> = {
  '#vehicles': 'vehicules',
  '#blog':     'blog',
  '#guide':    'guide',
  '#about':    'apropos',
  '#contact':  'contact',
};

// ── Paginated reviews list ────────────────────────────────────────────────────
function ReviewsList({ reviewsData: initial, dealerId, isOwnDealer, cardRadius }: { reviewsData: any; dealerId: number; isOwnDealer?: boolean; cardRadius?: number }) {
  const _cardRadStyle: React.CSSProperties = { borderRadius: `${cardRadius ?? 16}px` };
  const { user } = useAuth();
  const PAGE = 8;
  const [page, setPage] = React.useState(1);
  const [sort, setSort] = React.useState<'newest' | 'highest' | 'lowest'>('newest');
  const [data, setData] = React.useState<any>(initial);
  const [loading, setLoading] = React.useState(false);
  const [replyingId, setReplyingId] = React.useState<number | null>(null);
  const [replyText, setReplyText] = React.useState('');
  const [replySaving, setReplySaving] = React.useState(false);
  const [deletingId, setDeletingId] = React.useState<number | null>(null);
  // Sync when initial prop changes (e.g. after react-query refresh)
  React.useEffect(() => { setData(initial); setPage(1); }, [initial]);

  const load = async (p: number, s: 'newest' | 'highest' | 'lowest' = sort) => {
    setLoading(true);
    try {
      const res = await fetch(`/api/dealers/${dealerId}/reviews?page=${p}&limit=${PAGE}&sort=${s}`);
      const json = await res.json();
      setData(json);
      setPage(p);
    } catch {} finally { setLoading(false); }
  };

  const handleSort = (s: 'newest' | 'highest' | 'lowest') => {
    setSort(s);
    load(1, s);
  };

  // On initial render, if no pagination yet, use initial data
  const items: any[] = data?.items ?? initial?.items ?? [];
  const total: number = data?.total ?? items.length;
  const pages = Math.max(1, Math.ceil(total / PAGE));

  return (
    <div className="space-y-3">
      {/* Sort controls */}
      {(data?.total ?? 0) > 1 && (
        <div className="flex items-center gap-2 justify-end flex-wrap">
          <span className="text-xs text-muted-foreground">Trier par :</span>
          {([
            { value: 'newest',  label: 'Plus récents' },
            { value: 'highest', label: 'Meilleures notes' },
            { value: 'lowest',  label: 'Notes basses' },
          ] as const).map(opt => (
            <button key={opt.value} type="button" onClick={() => handleSort(opt.value)}
              className={`text-xs px-2.5 py-1 rounded-full border font-medium transition-colors ${sort === opt.value ? 'bg-primary text-primary-foreground border-primary' : 'border-border text-muted-foreground hover:border-primary'}`}>
              {opt.label}
            </button>
          ))}
        </div>
      )}
      {loading ? (
        <div className="h-20 flex items-center justify-center"><span className="text-sm text-muted-foreground">Chargement…</span></div>
      ) : items.map((r: any) => (
        <div key={r.id} className="bg-card border border-border rounded-2xl px-5 py-4" style={_cardRadStyle}>
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center text-primary-foreground text-xs font-bold flex-shrink-0">
                {(r.userName ?? 'U').charAt(0).toUpperCase()}
              </div>
              <div>
                <p className="text-sm font-medium">{r.userName ?? 'Utilisateur'}</p>
                <div className="flex items-center gap-0.5">
                  {[1,2,3,4,5].map(i => (
                    <Star key={i} className={`w-3 h-3 ${i <= r.rating ? 'text-amber-400 fill-amber-400' : 'text-muted-foreground/25'}`} />
                  ))}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              <span className="text-xs text-muted-foreground">
                {new Date(r.createdAt).toLocaleDateString('fr-FR', { month: 'short', year: 'numeric' })}
              </span>
              {/* Delete button for review author */}
              {user && r.userId === user.id && (
                <button
                  disabled={deletingId === r.id}
                  onClick={async () => {
                    if (!confirm('Supprimer cet avis ?')) return;
                    setDeletingId(r.id);
                    try {
                      const token = localStorage.getItem('automoto_token') ?? '';
                      await fetch(`/api/dealers/${dealerId}/reviews/${r.id}`, {
                        method: 'DELETE',
                        headers: { Authorization: `Bearer ${token}` },
                      });
                      setData((prev: any) => ({
                        ...prev,
                        items: (prev?.items ?? []).filter((rv: any) => rv.id !== r.id),
                        total: Math.max(0, (prev?.total ?? 1) - 1),
                      }));
                    } catch { alert('Erreur lors de la suppression'); }
                    setDeletingId(null);
                  }}
                  className="text-xs text-muted-foreground/60 hover:text-destructive transition-colors leading-none"
                  title="Supprimer mon avis"
                >
                  {deletingId === r.id ? '…' : '✕'}
                </button>
              )}
            </div>
          </div>
          {r.comment && <p className="text-sm text-muted-foreground pl-10 mt-1">{r.comment}</p>}
          {/* Dealer reply */}
          {r.dealerReply && (
            <div className="ml-10 mt-2 bg-primary/5 border border-primary/15 rounded-xl px-4 py-2.5">
              <p className="text-xs font-semibold text-primary mb-0.5">Réponse du concessionnaire</p>
              <p className="text-sm text-foreground/90">{r.dealerReply}</p>
            </div>
          )}
          {/* Reply form for dealer owner */}
          {isOwnDealer && replyingId === r.id ? (
            <div className="ml-10 mt-2 space-y-2">
              <textarea
                autoFocus
                rows={3}
                value={replyText}
                onChange={e => setReplyText(e.target.value)}
                placeholder="Rédigez votre réponse…"
                className="w-full text-sm px-3 py-2 rounded-lg border border-border bg-background focus:outline-none focus:ring-2 focus:ring-primary/30 resize-none"
              />
              <div className="flex gap-2">
                <button
                  disabled={replySaving || !replyText.trim()}
                  onClick={async () => {
                    setReplySaving(true);
                    try {
                      await fetch(`/api/dealers/${dealerId}/reviews/${r.id}/reply`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('automoto_token') ?? ''}` },
                        body: JSON.stringify({ reply: replyText.trim() }),
                      });
                      setData((prev: any) => ({
                        ...prev,
                        items: (prev?.items ?? []).map((rv: any) =>
                          rv.id === r.id ? { ...rv, dealerReply: replyText.trim(), dealerRepliedAt: new Date().toISOString() } : rv
                        ),
                      }));
                      setReplyingId(null);
                      setReplyText('');
                    } catch { alert('Erreur lors de l\'enregistrement'); }
                    setReplySaving(false);
                  }}
                  className="text-xs px-3 py-1.5 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50 transition-colors"
                >
                  {replySaving ? 'Enregistrement…' : 'Publier la réponse'}
                </button>
                <button onClick={() => { setReplyingId(null); setReplyText(''); }}
                  className="text-xs px-3 py-1.5 rounded-lg border border-border text-muted-foreground hover:bg-muted transition-colors">
                  Annuler
                </button>
              </div>
            </div>
          ) : isOwnDealer && !r.dealerReply ? (
            <button
              onClick={() => { setReplyingId(r.id); setReplyText(''); }}
              className="ml-10 mt-1.5 text-xs text-primary hover:underline"
            >
              + Répondre à cet avis
            </button>
          ) : isOwnDealer && r.dealerReply ? (
            <button
              onClick={() => { setReplyingId(r.id); setReplyText(r.dealerReply ?? ''); }}
              className="ml-10 mt-1 text-xs text-muted-foreground hover:text-primary hover:underline"
            >
              Modifier la réponse
            </button>
          ) : null}
        </div>
      ))}
      {pages > 1 && (
        <div className="flex items-center justify-center gap-2 pt-2">
          <button disabled={page <= 1 || loading} onClick={() => load(page - 1)}
            className="text-sm px-3 py-1.5 rounded-lg border border-border hover:bg-muted disabled:opacity-40 transition-colors">←</button>
          <span className="text-sm text-muted-foreground">{page} / {pages}</span>
          <button disabled={page >= pages || loading} onClick={() => load(page + 1)}
            className="text-sm px-3 py-1.5 rounded-lg border border-border hover:bg-muted disabled:opacity-40 transition-colors">→</button>
        </div>
      )}
    </div>
  );
}

function renderLinkedText(
  text: string,
  accentColor?: string | null,
  onTabSwitch?: (tabId: string) => void,
): React.ReactNode {
  // Match [text](url) markdown links OR bare https?:// URLs
  const regex = /\[([^\]]+)\]\(([^)\s]+)\)|(https?:\/\/[^\s<>\[\]()\'"]+)/g;
  const nodes: React.ReactNode[] = [];
  let last = 0; let m; let k = 0;
  while ((m = regex.exec(text)) !== null) {
    if (m.index > last) nodes.push(<React.Fragment key={k++}>{text.slice(last, m.index)}</React.Fragment>);
    const linkText = m[1] ?? m[3];
    const url      = m[2] ?? m[3];
    const targetTab = TAB_HASH_MAP[url];
    nodes.push(
      <a key={k++}
        href={targetTab ? undefined : url}
        className="underline underline-offset-2 transition-colors cursor-pointer"
        style={{ color: accentColor ?? 'var(--accent)' }}
        onClick={targetTab ? (e => { e.preventDefault(); onTabSwitch?.(targetTab); window.scrollTo({ top: 0, behavior: 'smooth' }); }) : undefined}
      >
        {linkText}
      </a>
    );
    last = regex.lastIndex;
  }
  if (last < text.length) nodes.push(<React.Fragment key={k}>{text.slice(last)}</React.Fragment>);
  return nodes.length ? <>{nodes}</> : text;
}
// Strip markdown links to plain text (for card previews / line-clamped summaries)
const stripLinks = (t: string) => t.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');

// ── Floating chat widget ──────────────────────────────────────────────────────
interface FloatingChatWidgetProps {
  dealer: any;
  listings: any[];
  brandColor: string | null;
}

function FloatingChatWidget({ dealer, listings, brandColor }: FloatingChatWidgetProps) {
  const { user } = useAuth();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [msgText, setMsgText] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const isAuthenticated = !!user;
  const accentColor = brandColor ?? '#0f172a';

  // Fetch existing conversations (only when authenticated and popover open)
  const { data: conversations = [] } = useGetConversations({
    query: { enabled: isAuthenticated && open, refetchInterval: open ? 10000 : false } as any,
  });

  // Find conversation with this dealer (as seller)
  const existingConv = (conversations as any[]).find(
    (c: any) => c.sellerId === dealer.userId || c.otherUser?.id === dealer.userId,
  ) ?? null;

  // Fetch messages if conversation exists and popover is open
  const convId = existingConv?.id ?? 0;
  const { data: messages = [] } = useGetConversationMessages(convId, {
    query: { enabled: !!existingConv && open, refetchInterval: open ? 5000 : false } as any,
  });

  const startConversation = useStartConversation();
  const sendMessage = useSendMessage();

  const isPending = startConversation.isPending || sendMessage.isPending;

  // Scroll to bottom of messages when they change
  useEffect(() => {
    if (open && messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, open]);

  // Get dealer initials for button
  const initials = (dealer.name ?? '?')
    .split(/\s+/)
    .slice(0, 2)
    .map((w: string) => w[0]?.toUpperCase() ?? '')
    .join('');

  const handleSend = async () => {
    const body = msgText.trim();
    if (!body) return;
    if (!isAuthenticated) { setLocation('/login'); return; }

    try {
      if (existingConv) {
        // Send to existing conversation
        await sendMessage.mutateAsync({ conversationId: existingConv.id, data: { body } });
        qc.invalidateQueries({ queryKey: ['/api/conversations'] });
        qc.invalidateQueries({ queryKey: [`/api/conversations/${existingConv.id}/messages`] });
        setMsgText('');
      } else {
        // Need a listingId to start a conversation — use the first live listing
        const firstListing = listings.find((l: any) => l.status === 'approved' || l.status === 'active') ?? listings[0];
        if (!firstListing) {
          toast({ title: 'Aucune annonce disponible', description: 'Ce concessionnaire n\'a pas encore d\'annonces.', variant: 'destructive' });
          return;
        }
        const conv = await startConversation.mutateAsync({ data: { listingId: firstListing.id } });
        await sendMessage.mutateAsync({ conversationId: conv.id, data: { body } });
        qc.invalidateQueries({ queryKey: ['/api/conversations'] });
        setMsgText('');
      }
    } catch (err: any) {
      if (err?.status === 403) {
        toast({ title: 'Vérification requise', description: 'Vérifiez votre identité pour envoyer un message.', variant: 'destructive' });
      } else {
        toast({ title: 'Erreur', description: 'Impossible d\'envoyer le message.', variant: 'destructive' });
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); }
  };

  const recentMessages: any[] = Array.isArray(messages) ? (messages as any[]).slice(-5) : [];

  // Response time label
  const avgResp = (dealer as any).avgResponseTime;
  const responseLabel = avgResp
    ? `Répond en ${avgResp}`
    : 'Répond habituellement rapidement';

  return (
    <>
      {/* Popover */}
      {open && (
        <div
          className="hidden md:flex fixed bottom-24 right-6 z-50 w-80 shadow-2xl rounded-2xl overflow-hidden flex-col bg-background border border-border"
          style={{ height: '24rem' }}
        >
          {/* Header */}
          <div
            className="flex items-center gap-3 px-4 py-3 shrink-0"
            style={{ backgroundColor: accentColor }}
          >
            {dealer.logoUrl ? (
              <img src={dealer.logoUrl} alt={dealer.name} className="w-9 h-9 rounded-full object-cover border-2 border-white/30" />
            ) : (
              <div className="w-9 h-9 rounded-full bg-white/20 flex items-center justify-center text-white font-bold text-sm">
                {initials}
              </div>
            )}
            <div className="flex-1 min-w-0">
              <p className="text-white font-semibold text-sm truncate">{dealer.name}</p>
              <p className="text-white/80 text-xs truncate">{responseLabel}</p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-white/80 hover:text-white transition-colors shrink-0"
              aria-label="Fermer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 flex flex-col overflow-hidden">
            {!isAuthenticated ? (
              /* Unauthenticated state */
              <div className="flex-1 flex flex-col items-center justify-center gap-3 p-6 text-center">
                <MessageCircle className="w-10 h-10 text-muted-foreground/50" />
                <p className="text-sm text-muted-foreground">
                  Connectez-vous pour chatter avec {dealer.name}
                </p>
                <button
                  type="button"
                  onClick={() => setLocation('/login')}
                  className="px-4 py-2 rounded-xl text-sm font-semibold text-white transition-opacity hover:opacity-90"
                  style={{ backgroundColor: accentColor }}
                >
                  Se connecter
                </button>
              </div>
            ) : (
              <>
                {/* Messages area */}
                <div className="flex-1 overflow-y-auto px-3 py-3 space-y-2">
                  {recentMessages.length === 0 && !existingConv && (
                    <div className="flex flex-col items-center justify-center h-full gap-2 text-center">
                      <MessageCircle className="w-8 h-8 text-muted-foreground/40" />
                      <p className="text-xs text-muted-foreground px-2">
                        Envoyez un message à {dealer.name}
                      </p>
                    </div>
                  )}
                  {recentMessages.map((msg: any) => {
                    const isMe = msg.senderId === user?.id;
                    return (
                      <div
                        key={msg.id}
                        className={`flex ${isMe ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className={`max-w-[80%] px-3 py-1.5 rounded-2xl text-sm leading-snug ${
                            isMe
                              ? 'text-white rounded-br-sm'
                              : 'bg-muted text-foreground rounded-bl-sm'
                          }`}
                          style={isMe ? { backgroundColor: accentColor } : undefined}
                        >
                          {msg.body}
                        </div>
                      </div>
                    );
                  })}
                  <div ref={messagesEndRef} />
                </div>

                {/* View full conversation link */}
                {existingConv && (
                  <button
                    type="button"
                    onClick={() => { setOpen(false); setLocation(`/messages/${existingConv.id}`); }}
                    className="text-xs text-center py-1 hover:underline shrink-0"
                    style={{ color: accentColor }}
                  >
                    Voir la conversation complète →
                  </button>
                )}

                {/* Input */}
                <div className="flex items-end gap-2 px-3 py-2 border-t border-border shrink-0">
                  <textarea
                    value={msgText}
                    onChange={e => setMsgText(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder="Votre message…"
                    rows={2}
                    className="flex-1 resize-none text-sm px-3 py-2 rounded-xl border border-border bg-background focus:outline-none focus:ring-1 focus:ring-accent/50 placeholder:text-muted-foreground"
                  />
                  <button
                    type="button"
                    onClick={handleSend}
                    disabled={isPending || !msgText.trim()}
                    className="shrink-0 w-9 h-9 rounded-xl flex items-center justify-center text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                    style={{ backgroundColor: accentColor }}
                    aria-label="Envoyer"
                  >
                    {isPending ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Floating button — desktop only (mobile has the sticky CTA bar) */}
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className="hidden md:flex fixed bottom-6 right-6 z-50 w-14 h-14 rounded-full shadow-2xl items-center justify-center transition-transform hover:scale-105 focus:outline-none"
        style={{ backgroundColor: accentColor }}
        aria-label={open ? 'Fermer le chat' : 'Ouvrir le chat'}
      >
        {open ? (
          <X className="w-6 h-6 text-white" />
        ) : dealer.logoUrl ? (
          <img src={dealer.logoUrl} alt="" className="w-10 h-10 rounded-full object-cover border-2 border-white/30" />
        ) : (
          <MessageCircle className="w-6 h-6 text-white" />
        )}
      </button>
    </>
  );
}

export default function DealerPage() {
  const { id } = useParams<{ id: string }>();
  const [, setLocation] = useLocation();
  // Support slug-based URLs: if id is not a pure integer, resolve via API first
  const numericId = Number(id);
  const isSlug = isNaN(numericId) || String(numericId) !== id;
  const { data: slugDealer } = useQuery({
    queryKey: ['dealer-by-slug', id],
    queryFn: () => customFetch<any>(`/api/dealers/${id}`),
    enabled: isSlug,
  });
  const dealerId = isSlug ? (slugDealer?.id ?? 0) : numericId;
  const search = useSearch();
  const initialTab    = new URLSearchParams(search).get('tab')  ?? 'annonces';
  const initialPostId = new URLSearchParams(search).get('post') ?? null;
  const [tab, setTab] = useState<string>(initialTab);
  const [selectedPostId, setSelectedPostId] = useState<string | null>(initialPostId);
  const { user } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();

  const { data: dealer, isLoading: dealerLoading, isError: dealerError } = useGetDealer(dealerId, { query: { enabled: !!dealerId } } as any);
  const { data: listings, isLoading: listingsLoading, isError: listingsError } = useGetDealerListings(dealerId, { limit: 50, query: { enabled: !!dealerId } } as any);
  const { data: stats } = useGetDealerStats(dealerId, { query: { enabled: !!dealerId } });

  // Instant preview state — applied when dashboard broadcasts displayOptions/primaryColor before save completes
  const [previewDisplayOptions, setPreviewDisplayOptions] = useState<string | null>(null);
  const [previewPrimaryColor, setPreviewPrimaryColor] = useState<string | null>(null);

  // Listen for dashboard display-option saves (cross-tab via BroadcastChannel)
  useEffect(() => {
    if (!dealerId) return;
    let ch: BroadcastChannel | null = null;
    try {
      ch = new BroadcastChannel('dealer-display-options');
      ch.onmessage = (e: MessageEvent) => {
        if (e.data?.dealerId === dealerId) {
          // Apply display options immediately if provided (instant preview before refetch)
          if (typeof e.data.displayOptions === 'string') {
            setPreviewDisplayOptions(e.data.displayOptions);
          }
          // Apply primaryColor immediately if provided (accent color live preview)
          if (typeof e.data.primaryColor === 'string') {
            setPreviewPrimaryColor(e.data.primaryColor);
          }
          qc.invalidateQueries({ queryKey: [`/api/dealers/${dealerId}`] });
        }
      };
    } catch { /* BroadcastChannel not supported */ }
    return () => { try { ch?.close(); } catch {} };
  }, [dealerId, qc]);

  // Clear preview overrides once the real refetch lands (avoids stale preview in long sessions)
  useEffect(() => {
    setPreviewDisplayOptions(null);
  }, [(dealer as any)?.displayOptions]);

  useEffect(() => {
    setPreviewPrimaryColor(null);
  }, [(dealer as any)?.primaryColor]);
  const { data: customPages = [] } = useQuery<any[]>({
    queryKey: ['dealerCustomPages', dealerId],
    queryFn: () => customFetch<any[]>(`/api/dealers/${dealerId}/pages`),
    enabled: !!dealerId,
  });

  // ── Blog & guide posts — fetched from API (lazy-migrated from displayOptions on first call) ──
  const { data: _blogPostsData = [] } = useQuery<any[]>({
    queryKey: ['dealerPosts', dealerId, 'blog'],
    queryFn: () => customFetch<any[]>(`/api/dealers/${dealerId}/posts?kind=blog`),
    enabled: !!dealerId,
  });
  const { data: _guidePostsData = [] } = useQuery<any[]>({
    queryKey: ['dealerPosts', dealerId, 'guide'],
    queryFn: () => customFetch<any[]>(`/api/dealers/${dealerId}/posts?kind=guide`),
    enabled: !!dealerId,
  });
  // Normalise: use originalCreatedAt (preserved from displayOptions) as the display date
  const blogPosts  = (_blogPostsData  as any[]).map((p: any) => ({ ...p, createdAt: (p.originalCreatedAt ?? p.createdAt) as string }));
  const guidePosts = (_guidePostsData as any[]).map((p: any) => ({ ...p, createdAt: (p.originalCreatedAt ?? p.createdAt) as string }));

  // Reviews
  const { data: reviewsData, isLoading: reviewsLoading } = useQuery({
    queryKey: ['dealerReviews', dealerId],
    queryFn: () => customFetch<any>(`/api/dealers/${dealerId}/reviews`),
    enabled: !!dealerId,
  });

  // Staff (public — name+role only)
  const { data: staffData } = useQuery<any[]>({
    queryKey: ['dealerStaff', dealerId],
    queryFn: () => customFetch<any[]>(`/api/dealers/${dealerId}/staff`),
    enabled: !!dealerId,
  });

  const [myRating, setMyRating] = useState(0);
  const [hoverRating, setHoverRating] = useState(0);
  const [myComment, setMyComment] = useState('');
  const [copiedShare, setCopiedShare] = useState(false);

  // ── Follow dealer state ──
  const [following, setFollowing] = useState(false);
  const [followerCount, setFollowerCount] = useState<number | null>(null);
  const [followLoading, setFollowLoading] = useState(false);

  // Fetch follow status on mount (when authenticated and dealerId is resolved)
  useEffect(() => {
    if (!user || !dealerId) return;
    customFetch<{ following: boolean; followerCount: number }>(`/api/dealers/${dealerId}/follow`)
      .then(res => {
        setFollowing(res.following ?? false);
        setFollowerCount(res.followerCount ?? null);
      })
      .catch(() => {/* silent — endpoint may not exist yet */});
  }, [user, dealerId]);

  const handleToggleFollow = async () => {
    if (!user) { setLocation('/login'); return; }
    setFollowLoading(true);
    try {
      const method = following ? 'DELETE' : 'POST';
      const res = await customFetch<{ following: boolean; followerCount: number }>(
        `/api/dealers/${dealerId}/follow`,
        { method }
      );
      setFollowing(res.following ?? !following);
      if (res.followerCount != null) setFollowerCount(res.followerCount);
      else setFollowerCount(fc => fc != null ? fc + (following ? -1 : 1) : null);
    } catch {
      toast({ title: 'Erreur', description: 'Impossible de mettre à jour l\'abonnement.', variant: 'destructive' });
    } finally {
      setFollowLoading(false);
    }
  };

  // Pre-populate review form from user's existing review
  useEffect(() => {
    if (!user || !reviewsData?.items) return;
    const existing = reviewsData.items.find((r: any) => r.userId === user.id);
    if (existing) {
      setMyRating(existing.rating ?? 0);
      setMyComment(existing.comment ?? '');
    }
  }, [reviewsData, user?.id]);

  // ── Véhicules catalogue filters (must be before early returns) ──
  const [vehMake,      setVehMake]      = useState('');
  const [vehType,      setVehType]      = useState(''); // vehicleType (car/van/motorbike/ev/truck…)
  const [vehEngine,    setVehEngine]    = useState(''); // fuelType or 'ev'
  const [vehCondition, setVehCondition] = useState(''); // 'new' | 'used'
  const [vehYear,      setVehYear]      = useState('');
  const [vehMaxPrice,  setVehMaxPrice]  = useState('');
  const [vehMinPrice,  setVehMinPrice]  = useState('');
  const [vehMaxKm,     setVehMaxKm]     = useState('');
  const [vehSort,      setVehSort]      = useState(''); // price_asc | price_desc | year_desc | newest
  const [vehView,       setVehView]       = useState<'grid' | 'list'>('grid');
  const [vehSearch,     setVehSearch]     = useState('');
  const [vehFirstOwner, setVehFirstOwner] = useState(false);
  const [vehWarranty,   setVehWarranty]   = useState(false);
  const [vehGearbox,    setVehGearbox]    = useState('');
  const [vehPage,       setVehPage]       = useState(0);
  const [annoncesPage, setAnnoncesPage] = useState(0);
  const [annoncesSearch, setAnnoncesSearch] = useState('');
  const [annoncesSort, setAnnoncesSort] = useState<'newest' | 'price_asc' | 'price_desc'>('newest');
  const [filterMake, setFilterMake] = useState('');
  const [blogPage,     setBlogPage]     = useState(0);
  const [guidePage,    setGuidePage]    = useState(0);
  const [blogSearch,   setBlogSearch]   = useState('');
  const [guideSearch,  setGuideSearch]  = useState('');
  // Reset to page 0 whenever any filter changes
  useEffect(() => { setVehPage(0); }, [vehMake, vehType, vehEngine, vehCondition, vehYear, vehMaxPrice, vehSort, vehSearch]);
  // Reset annonces page when switching tabs
  useEffect(() => { setAnnoncesPage(0); setSelectedPostId(null); setBlogSearch(''); setGuideSearch(''); }, [tab]);

  // ── Storefront view tracking — fire once when a real dealerId is resolved ──
  const viewTrackedRef = useRef(false);
  useEffect(() => {
    if (!dealerId || viewTrackedRef.current) return;
    viewTrackedRef.current = true;
    customFetch(`/api/dealers/${dealerId}/view`, { method: 'POST' }).catch(() => {/* silent */});
  }, [dealerId]);


  // ── Listings carousel autoscroll (must be before early returns) ──
  const [showBooking, setShowBooking] = useState(false);
  const [showCallbackForm, setShowCallbackForm] = useState(false);
  const [callbackForm, setCallbackForm] = useState({ name: '', phone: '', email: '', vehicleInterest: '', preferredTime: '', message: '' });
  const [callbackSubmitting, setCallbackSubmitting] = useState(false);
  const [callbackDone, setCallbackDone] = useState(false);
  const [inlineBookingDate, setInlineBookingDate] = useState('');
  const [inlineBookingTime, setInlineBookingTime] = useState('09:00');
  const [inlineBookingNote, setInlineBookingNote] = useState('');
  const [inlineBookingSaving, setInlineBookingSaving] = useState(false);
  const [inlineBookingDone, setInlineBookingDone] = useState(false);
  const [inlineBookingBranchId, setInlineBookingBranchId] = useState('');
  const [inlineBookingPurpose, setInlineBookingPurpose] = useState('');
  const [selectedBranch, setSelectedBranch] = useState(''); // branch id selected on horaires card
  const [locationIndex, setLocationIndex] = useState(0);   // which location is shown in the horaires address slider

  // ── Parse branches (multi-outlet dealers) — must be before early returns ───
  type BranchDef = { id: string; name: string; city: string; address?: string; phone?: string; openingHours?: string; lat?: string; lng?: string };
  const branches: BranchDef[] = React.useMemo(() => {
    try {
      const raw = (dealer as any)?.branches;
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(
        (b): b is BranchDef =>
          b !== null && typeof b === 'object' &&
          typeof b.name === 'string' && b.name.trim() !== '' &&
          typeof b.city === 'string'
      );
    } catch { return []; }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [(dealer as any)?.branches]);

  // Sync locationIndex → selectedBranch (0 = main dealer, 1+ = branch index)
  useEffect(() => {
    if (locationIndex === 0) setSelectedBranch('');
    else setSelectedBranch(branches[locationIndex - 1]?.id ?? '');
  }, [locationIndex, branches]);

  // ── Sticky nav on scroll ──
  const [navScrolled, setNavScrolled] = React.useState(false);
  useEffect(() => {
    const onScroll = () => setNavScrolled(window.scrollY > 140);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const carouselRef = useRef<HTMLDivElement>(null);
  const carouselPaused = useRef(false);
  const carouselItemCount = useRef(0); // original (non-duplicated) item count
  const carouselCardIndex = useRef(0); // which card (0-based) we last scrolled to
  useEffect(() => {
    const _d = (() => { try { return (dealer as any)?.displayOptions ? JSON.parse((dealer as any).displayOptions) : {}; } catch { return {}; } })();
    const isCarouselMode = _d.listingsMode === 'carousel' || _d.listingsColumns === 'carousel';
    if (!isCarouselMode) return;
    // Reset index whenever display options change (e.g. column count changed)
    carouselCardIndex.current = 0;
    const id = setInterval(() => {
      const el = carouselRef.current;
      if (!el || carouselPaused.current) return;
      const n = carouselItemCount.current;
      if (n === 0) return;
      const step = ((el.firstElementChild as HTMLElement)?.offsetWidth ?? 0) + 16;
      if (step <= 16) return; // card not yet rendered

      // If we've shown all originals, silently reset to position 0 (A2→A1, same visual)
      if (carouselCardIndex.current >= n) {
        el.scrollLeft = 0;
        carouselCardIndex.current = 0;
      }

      // Advance one card using an exact absolute target — no drift
      carouselCardIndex.current += 1;
      el.scrollTo({ left: carouselCardIndex.current * step, behavior: 'smooth' });
    }, 3500);
    return () => clearInterval(id);
  }, [(dealer as any)?.displayOptions]);

  // Per-article SEO: update <title> and meta description while a post is open
  useEffect(() => {
    if (!selectedPostId) return;
    const post = [...blogPosts, ...guidePosts].find((p: any) => p.id === selectedPostId);
    if (!post) return;

    const origTitle = document.title;
    if (post.seoTitle) document.title = post.seoTitle;

    let metaDesc = document.querySelector('meta[name="description"]') as HTMLMetaElement | null;
    const origDesc = metaDesc?.content ?? '';
    if (post.seoDescription && metaDesc) metaDesc.content = post.seoDescription;

    return () => {
      document.title = origTitle;
      if (metaDesc) metaDesc.content = origDesc;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedPostId, blogPosts, guidePosts]);

  // Scroll the opened post into view — col-span-full causes the grid to move the
  // article to a new row (before the other cards), so it may leave the viewport.
  useEffect(() => {
    if (!selectedPostId) return;
    const id = setTimeout(() => {
      const el = document.querySelector<HTMLElement>(`[data-post-id="${selectedPostId}"]`);
      if (!el) return;
      const navOffset = 80; // height of sticky nav
      const top = el.getBoundingClientRect().top + window.scrollY - navOffset - 12;
      window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
    }, 80);
    return () => clearTimeout(id);
  }, [selectedPostId]);

  // Sync ?post= URL param so posts are shareable and the back button works
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (selectedPostId) { params.set('post', selectedPostId); } else { params.delete('post'); }
    const qs = params.toString();
    window.history.replaceState(null, '', qs ? '?' + qs : window.location.pathname);
  }, [selectedPostId]);

  const startConversation = useStartConversation();

  const submitReview = useMutation({
    mutationFn: ({ rating, comment }: { rating: number; comment: string }) =>
      customFetch(`/api/dealers/${dealerId}/reviews`, { method: 'POST', body: JSON.stringify({ rating, comment }) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['dealerReviews', dealerId] });
      toast({ title: 'Avis publié ✓', description: 'Merci pour votre retour !' });
      setMyRating(0);
      qc.invalidateQueries({ queryKey: [`/api/dealers/${dealerId}`] });
      setMyComment('');
    },
  });

  if (dealerLoading) {
    return (
      <div className="container mx-auto px-4 py-8 space-y-6">
        <div className="h-52 rounded-2xl bg-muted animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-6">
          {[1,2,3,4].map(i => <div key={i} className="h-72 rounded-xl bg-muted animate-pulse" />)}
        </div>
      </div>
    );
  }

  if (dealerError) {
    return (
      <div className="container mx-auto px-4 py-16 text-center">
        <div className="w-14 h-14 rounded-2xl bg-destructive/10 flex items-center justify-center mx-auto mb-4">
          <AlertTriangle className="w-7 h-7 text-destructive" />
        </div>
        <p className="font-semibold text-gray-900">Impossible de charger ce concessionnaire.</p>
        <p className="text-sm text-muted-foreground mt-1">Vérifiez votre connexion et réessayez.</p>
      </div>
    );
  }

  if (!dealer) {
    return <div className="container mx-auto px-4 py-8 text-center text-muted-foreground">Concessionnaire introuvable.</div>;
  }

  const d = dealer as any;
  const isAuthenticated = !!user;
  const isOwnDealer = !!user && user.id === d.userId;

  // Ordered list of locations for the address slider (main + branches)
  const locations = [
    { id: '', name: d.name || '', address: d.address || '', city: d.city || '', phone: d.phone || '', openingHours: d.openingHours || '', lat: '', lng: '' },
    ...branches,
  ];
  const liveCount = (stats as any)?.liveListings ?? 0;
  const minStockPrice = ((listings?.items ?? []) as any[]).reduce((min: number, l: any) => (l.price > 0 && (min === 0 || l.price < min)) ? l.price : min, 0);
  const totalViews = (stats as any)?.totalViews ?? 0;

  const reviewCount = (d.reviewCount as number) ?? (reviewsData as any)?.reviewCount ?? 0;
  const avgRating   = d.avgRating != null ? Number(d.avgRating) : null;

  // Parse display options — use previewDisplayOptions (from BroadcastChannel) if available for instant preview
  const disp = (() => {
    const def = { showDescription: true, showPhone: true, showEmail: true, showAddress: true, showOpeningHours: true, showLicense: false, listingsLayout: '4' as string };
    const rawOpts = previewDisplayOptions ?? (d as any).displayOptions;
    try { return rawOpts ? { ...def, ...JSON.parse(rawOpts) } : def; } catch { return def; }
  })();
  // Global card border-radius (px) — 16 = rounded-2xl default
  const _cardRad: number = (disp as any).cardRadius ?? 16;
  const _cardRadStyle: React.CSSProperties = { borderRadius: `${_cardRad}px` };

  // Build tab list, honouring the drag order saved in the dashboard
  const _sysTabs: { id: string; label: string; icon: React.ElementType; count?: number }[] = [
    { id: 'annonces',  label: 'Home',          icon: Car,        count: liveCount },
    { id: 'vehicules', label: 'Nos véhicules', icon: LayoutGrid, count: liveCount > 0 ? liveCount : undefined },
    { id: 'apropos',   label: 'À propos',      icon: Info },
    { id: 'contact',   label: 'Contact',       icon: Phone },
    { id: 'avis',      label: 'Avis',          icon: Star,       count: reviewCount > 0 ? reviewCount : undefined },
  ];
  const _savedSysOrder: string[] = (() => {
    try {
      const o = (disp as any).systemPageOrder;
      return Array.isArray(o) && o.length > 0 ? o : [];
    } catch { return []; }
  })();
  const _orderedSysTabs = _savedSysOrder.length > 0
    ? [..._savedSysOrder.map(id => _sysTabs.find(t => t.id === id)).filter(Boolean) as typeof _sysTabs,
       ..._sysTabs.filter(t => !_savedSysOrder.includes(t.id))]
    : _sysTabs;
  const TABS: { id: string; label: string; icon: React.ElementType; count?: number }[] = [
    ..._orderedSysTabs,
    ...(customPages as any[]).map(p => ({ id: p.slug, label: p.title, icon: FileText })),
  ];

  // ── Brand carousel config (computed once, rendered at chosen position) ──────
  const _brandLogos: string[]  = (disp.brandLogos as string[]) ?? [];
  const _brandSpeed: number    = (disp.brandCarouselSpeed as number) ?? 30;
  const _brandSizeLg           = (disp.brandLogoSize as string) === 'lg';
  const _brandVisible          = (disp.brandCarouselVisible as boolean) !== false;
  const _brandPosition: string = (disp.brandCarouselPosition as string) ?? 'hero';
  const _brandDoubled          = [..._brandLogos, ..._brandLogos];
  const _brandCarouselEl = _brandLogos.length > 0 && _brandVisible ? (
    <div className="bg-card border-b border-border overflow-hidden py-6">
      <style>{`
        @keyframes dealer-marquee {
          from { transform: translateX(0); }
          to   { transform: translateX(-50%); }
        }
        .dealer-marquee-inner {
          display: flex; width: max-content;
          animation: dealer-marquee ${_brandSpeed}s linear infinite;
        }

      `}</style>
      <div className="overflow-hidden">
        <div className="dealer-marquee-inner items-center">
          {_brandDoubled.map((url, i) => (
            <div key={i} className={`flex-shrink-0 flex items-center justify-center px-6 ${_brandSizeLg ? 'h-20 w-36' : 'h-12 w-24'}`}>
              <img src={url} alt="" className="max-h-full max-w-full object-contain opacity-70 hover:opacity-100 transition-opacity" draggable={false} />
            </div>
          ))}
        </div>
      </div>
    </div>
  ) : null;

  // backward-compat: old data stored 'carousel' in listingsColumns
  const listingsColumns:   string = (disp.listingsColumns && disp.listingsColumns !== 'carousel') ? disp.listingsColumns : '4';
  const listingsRows:      string = disp.listingsRows    ?? 'all';
  const annoncesShowBy:    string = disp.annoncesShowBy  ?? 'none';
  const annoncesShowTag:   string = disp.annoncesShowTag ?? '';
  const vehiculesColumns:  string = disp.vehiculesColumns  ?? '4';
  const vehiculesRows:     string = disp.vehiculesRows     ?? '3';
  const vehiculeShowBy:    string = disp.vehiculeShowBy    ?? 'none';
  const vehiculeShowTag:   string = disp.vehiculeShowTag   ?? '';
  const vehiculesGridClass = (() => {
    switch (vehiculesColumns) {
      case '1': return 'grid grid-cols-1 gap-4';
      case '2': return 'grid grid-cols-1 sm:grid-cols-2 gap-4';
      case '3': return 'grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4';
      default:  return 'grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4';
    }
  })();
  const vehiculesColCount = Number(vehiculesColumns) || 3;
  const vehiculesLimit = vehiculesRows === '1' ? vehiculesColCount : vehiculesRows === '2' ? vehiculesColCount * 2 : vehiculesRows === '3' ? vehiculesColCount * 3 : null;
  const DEFAULT_WHY_ITEMS = [
    { icon: 'ShieldCheck', title: 'Véhicules vérifiés',    text: 'Tous nos véhicules sont inspectés avant mise en vente.' },
    { icon: 'CreditCard',  title: 'Financement disponible', text: 'Des solutions adaptées à chaque budget.' },
    { icon: 'Headphones',  title: 'Service client dédié',  text: "Notre équipe est à votre écoute avant et après l'achat." },
  ];
  const whyDisplayMode: 'cards' | 'paragraph' = disp.whyDisplayMode ?? 'cards';
  const whyParagraph: string = disp.whyParagraph ?? '';
  const whyChooseUs: { icon: string; title: string; text: string }[] =
    (disp.whyChooseUs && disp.whyChooseUs.length > 0) ? disp.whyChooseUs : DEFAULT_WHY_ITEMS;
  const WHY_SIZE_MAP: Record<string,string> = { xs:'0.75rem', sm:'0.875rem', base:'1rem', lg:'1.125rem' };
  const whyTitleStyle = disp.whyTitleStyle ?? { bold: true,  italic: false, size: '', font: '' };
  const whyTextStyle  = disp.whyTextStyle  ?? { bold: false, italic: false, size: '', font: '' };
  const whyParaStyle  = disp.whyParaStyle  ?? { bold: false, italic: false, size: '', font: '' };
  const bottomSections: ('avis' | 'horaires' | 'blog' | 'guide' | 'contenus')[] = Array.isArray(disp.bottomSections)
    ? disp.bottomSections
    : disp.bottomSection ? [disp.bottomSection] : ['avis'];
  const _pageBottomSections: Record<string, string[]> =
    (disp.pageBottomSections as Record<string, string[]> | undefined) ?? {};
  const tabBottomSecs: ('avis' | 'horaires' | 'contenus')[] =
    tab in _pageBottomSections
      ? (_pageBottomSections[tab] as ('avis' | 'horaires' | 'contenus')[])
      : tab === 'annonces'
        ? (bottomSections as ('avis' | 'horaires' | 'contenus')[])
        : [];
  const isCarousel = disp.listingsMode === 'carousel' || disp.listingsColumns === 'carousel';
  const listingsGridClass = (() => {
    switch (listingsColumns) {
      case '1': return 'grid grid-cols-1 gap-4';
      case '2': return 'grid grid-cols-1 sm:grid-cols-2 gap-4';
      case '3': return 'grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4';
      default:  return 'grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4';
    }
  })();
  const colCount = Number(listingsColumns) || 4;
  const carouselCardWidth = `calc(${(100 / colCount).toFixed(4)}% - ${(16 * (colCount - 1) / colCount).toFixed(4)}px)`;
  const listingsLimit = listingsRows === '1' ? colCount : listingsRows === '2' ? colCount * 2 : null;

  // Brand colors — fall back to CSS accent var when not set
  // Use previewPrimaryColor for instant live preview when dashboard broadcasts before save
  const brandPrimary: string | null = previewPrimaryColor || (d as any).primaryColor || null;
  const brandSecondary: string | null = (d as any).secondaryColor || null;
  // Button colour for listing cards: global buttonColor (display options) → hero ctaColor → secondaryColor
  const brandCta: string | null = (disp as any).buttonColor || (d as any).ctaColor || brandSecondary;
  // Button theme for listing cards — from the global "Thème des boutons" panel in Espace Pro
  // Keys: buttonShape, buttonTextColor, buttonSize, buttonHover (all live inside displayOptions JSON)
  const _btnShape: string = (disp as any).buttonShape ?? 'rounded';
  const brandCtaRadius: string =
    _btnShape === 'pill' || _btnShape === 'arrow-modern' ? '9999px' :
    _btnShape === 'square' ? '0px' : '0.625rem';
  const brandCtaKind: 'solid' | 'ghost' | 'modern' =
    _btnShape === 'text-arrow' ? 'ghost' :
    _btnShape === 'arrow-modern' ? 'modern' : 'solid';
  const brandCtaTextColor: string = (disp as any).buttonTextColor ?? '#ffffff';
  const brandCtaHover: string = (disp as any).buttonHover ?? 'lighten';
  // Nav background colour (for sticky secondary nav) — derived from banner settings
  const _navBgColor: string = (() => {
    const hex = (disp.bannerColor as string | undefined) ?? brandPrimary ?? '#0f172a';
    const alpha = typeof disp.bannerOpacity === 'number' ? Math.max(disp.bannerOpacity, 0.92) : 0.95;
    const r = parseInt(hex.replace('#', '').slice(0, 2), 16) || 0;
    const g = parseInt(hex.replace('#', '').slice(2, 4), 16) || 0;
    const b = parseInt(hex.replace('#', '').slice(4, 6), 16) || 0;
    return `rgba(${r},${g},${b},${alpha})`;
  })();

  // Alternating bottom-section backgrounds — fixed display order: horaires → avis → contenus
  // Home page (annonces): the white "Pourquoi nous choisir" band sits just above → idx=0 starts gray
  // All other pages: content sits on the page-background gray → idx=0 starts white to contrast it
  const _pageBackground: string | undefined = (disp.pageBackground as string | undefined) || undefined;
  const _activeBottom = (tab === 'annonces'
    ? (((disp as any).homeSectionOrder ?? ['whyus', 'infocards']) as string[])
        .filter((k: string) => (['horaires', 'avis', 'contenus'] as string[]).includes(k) && tabBottomSecs.includes(k as 'horaires' | 'avis' | 'contenus'))
    : (['horaires', 'avis', 'contenus'] as const).filter(k => tabBottomSecs.includes(k))
  ) as ('horaires' | 'avis' | 'contenus')[];
  const _bottomStartsWhite = tab !== 'annonces';
  const _bottomSectionProps = (key: 'horaires' | 'avis' | 'contenus'): { cls: string; style?: React.CSSProperties } => {
    const idx = _activeBottom.indexOf(key);
    const base = 'w-full border-t border-border/40 py-12';
    const isWhite = idx < 0 || (_bottomStartsWhite ? idx % 2 === 0 : idx % 2 === 1);
    if (isWhite) return { cls: `${base} bg-white` };
    if (_pageBackground) return { cls: base, style: { backgroundColor: _pageBackground } };
    return { cls: `${base} bg-muted/30` };
  };

  // ── Global heading alignment helpers (default: h2 = center, h3/h4 = left) ──
  const _h2a: string = (disp as any).h2Align ?? 'center';
  const _h3a: string = (disp as any).h3Align ?? 'left';
  const h2AlignCls  = _h2a === 'right' ? 'text-right'   : _h2a === 'left' ? 'text-left'    : 'text-center';
  const h3AlignCls  = _h3a === 'center' ? 'text-center' : _h3a === 'right' ? 'text-right'   : '';
  const h2JustifyCls = _h2a === 'right' ? 'justify-end' : _h2a === 'left' ? 'justify-start' : 'justify-center';
  // ── Global H2 style helpers — used by every section H2 that must respect the typography panel ──
  const _gh2SzM: Record<string,string> = { xs:'0.75rem', sm:'0.875rem', base:'1rem', lg:'1.125rem', xl:'1.25rem', '2xl':'1.5rem', '3xl':'1.875rem', '4xl':'2.25rem' };
  const _gh2Bold   = (disp as any).h2Bold;
  const _gh2Italic = (disp as any).h2Italic;
  const _gh2Caps   = (disp as any).h2Caps;
  const _gh2Size   = (disp as any).h2Size || (disp as any).globalTitleSize || '';
  const _gh2Color  = (disp as any).h2Color || (disp as any).globalTitleColor || '';
  const _gh2Font   = (disp as any).globalFontFamily || '';
  // Only adds a property when the dealer has explicitly configured it (empty = keep browser/class default)
  const h2InlineStyle: React.CSSProperties = {
    ...(_gh2Font  ? { fontFamily: _gh2Font }                     : {}),
    ...(_gh2Color ? { color: _gh2Color }                         : {}),
    ...(_gh2Size  ? { fontSize: _gh2SzM[_gh2Size] ?? undefined } : {}),
    ...(_gh2Italic ? { fontStyle: 'italic' }                     : {}),
  };
  // bold / caps: explicit false overrides the structural default (bold + uppercase)
  const h2BoldCls = _gh2Bold === false ? 'font-normal' : 'font-bold';
  const h2CapsCls = _gh2Caps === false ? ''            : 'uppercase';
  const h3JustifyCls = _h3a === 'center' ? 'justify-center' : _h3a === 'right' ? 'justify-end' : 'justify-start';

  // ── Global icon style (from displayOptions) ──
  const _icoBgRaw: string = String((disp as any).iconBgColor ?? '');
  const _icoFgRaw: string = String((disp as any).iconFgColor ?? '');
  const _icoSzH2:  string = String((disp as any).iconSizeH2  ?? 'md');
  const _icoSzH3:  string = String((disp as any).iconSizeH3  ?? 'md');
  const _resolvedBg = _icoBgRaw === 'accent' ? (brandPrimary || '#2563eb') : _icoBgRaw;
  const _resolvedFg = _icoFgRaw;
  const _icoColorSt: React.CSSProperties = { ...(_resolvedBg ? { backgroundColor: _resolvedBg } : {}), ...(_resolvedFg ? { color: _resolvedFg } : {}) };
  const _H2D: Record<string,[number,string,number]> = { sm:[36,'w-4 h-4',8], md:[48,'w-6 h-6',10], lg:[56,'w-7 h-7',12] };
  const _H3D: Record<string,[number,string,number]> = { sm:[20,'w-3 h-3',4], md:[30,'w-4 h-4',6], lg:[42,'w-5 h-5',9] };
  const _h2d = _H2D[_icoSzH2] ?? _H2D.md;
  const _h3d = _H3D[_icoSzH3] ?? _H3D.md;
  const icoH2Cls = !_resolvedBg && !_resolvedFg ? 'bg-muted text-muted-foreground' : '';
  const icoH3Cls = !_resolvedBg && !_resolvedFg ? 'bg-muted text-foreground' : '';
  const icoH2BoxStyle: React.CSSProperties = { width: _h2d[0], height: _h2d[0], borderRadius: _h2d[2], display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, ..._icoColorSt };
  const icoH2InlBoxStyle: React.CSSProperties = { ...icoH2BoxStyle, display: 'inline-flex' };
  const icoH3BoxStyle: React.CSSProperties = { width: _h3d[0], height: _h3d[0], borderRadius: _h3d[2], display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, ..._icoColorSt };
  const icoH2IcnCls: string = String(_h2d[1]);
  const icoH3IcnCls: string = String(_h3d[1]);

  // Avis (star rating) colour + badge placement
  const avisColor: string       = (disp as any).avisColor       ?? '';
  const avisBadgePos: string         = (disp as any).avisBadgePos         ?? 'hero';
  const avisBadgeHeroPos: string     = (disp as any).avisBadgeHeroPos     ?? 'bottom-left';
  const avisBadgeBandeauAlign: string = (disp as any).avisBadgeBandeauAlign ?? 'left';
  const avisBadgePiedAlign: string    = (disp as any).avisBadgePiedAlign    ?? 'left';

  // Helpers for inline brand styling
  const menuStyle: string    = (disp as any).menuStyle    ?? 'underline';
  const menuFontSize: number = (disp as any).menuFontSize ?? 14;
  const menuBold: boolean    = (disp as any).menuBold     ?? false;
  const menuItalic: boolean  = (disp as any).menuItalic   ?? false;
  const menuCaps: boolean      = (disp as any).menuCaps      ?? false;
  const menuSpacing: number    = (disp as any).menuSpacing   ?? 0;
  const menuFont: string       = (disp as any).menuFont      ?? '';
  const menuTextColor: string  = (disp as any).menuTextColor ?? '';
  const navTextStyle: React.CSSProperties = {
    fontSize:      menuFontSize + 'px',
    fontWeight:    menuBold   ? 700         : undefined,
    fontStyle:     menuItalic ? 'italic'    : undefined,
    textTransform: menuCaps   ? 'uppercase' : undefined,
    fontFamily:    menuFont   || undefined,
  };
  const activeTabStyle = brandPrimary ? { borderColor: brandPrimary, color: brandPrimary } : undefined;
  const activeTabBadgeStyle = brandPrimary ? { backgroundColor: brandPrimary + '22', color: brandPrimary } : undefined;
  const brandBtnStyle = brandPrimary ? { backgroundColor: brandPrimary, color: '#fff' } : undefined;
  const brandLinkStyle = brandSecondary ? { color: brandSecondary } : undefined;
  const premiumBadgeStyle = brandPrimary ? { color: brandPrimary, backgroundColor: brandPrimary + '18' } : undefined;

  // Carousel: sync item count ref and build looped array before render
  if (isCarousel && listings?.items) {
    carouselItemCount.current = listings.items.length;
  }
  const loopedListings = isCarousel && listings?.items ? [...listings.items, ...listings.items] : [];

  // ── SEO ──────────────────────────────────────────────────────────────────────
  // Per-tab SEO (set in Pages → each system page's SEO block)
  const _pageSeo = ((disp as any).pageSeo ?? {}) as Record<string, { title?: string; description?: string; h1?: string }>;
  const _tabSeo  = _pageSeo[tab] ?? {};
  const _tabFallbacks: Record<string, string> = {
    annonces:  `${d.name}${d.city ? ` — Concessionnaire automobile à ${d.city}` : ' — Concessionnaire automobile'}`,
    vehicules: `Nos véhicules — ${d.name}${d.city ? ` à ${d.city}` : ''}`,
    apropos:   `À propos — ${d.name}${d.city ? ` à ${d.city}` : ''}`,
    contact:   `Contact — ${d.name}${d.city ? ` à ${d.city}` : ''}`,
    avis:      `Avis clients — ${d.name}${d.city ? ` à ${d.city}` : ''}`,
  };
  const seoTitle       = _tabSeo.title       || (tab === 'annonces' ? ((disp as any).seoTitle       || _tabFallbacks.annonces) : (_tabFallbacks[tab] || `${d.name}${d.city ? ` à ${d.city}` : ''}`));
  const seoDescription = _tabSeo.description || (tab === 'annonces' ? ((disp as any).seoDescription || d.description?.slice(0, 160) || `Découvrez les véhicules et offres de ${d.name}${d.city ? ` à ${d.city}` : ''}.`) : `Découvrez la page ${tab} de ${d.name}${d.city ? ` à ${d.city}` : ''}.`);
  const firstCoverUrl  = Array.isArray(d.coverPhotos) && d.coverPhotos[0]?.url ? d.coverPhotos[0].url : undefined;
  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Accueil', item: 'https://automoto.ci/' },
      { '@type': 'ListItem', position: 2, name: 'Concessionnaires', item: 'https://automoto.ci/dealers' },
      { '@type': 'ListItem', position: 3, name: d.name, item: `https://automoto.ci/dealers/${d.slug ?? d.id}/storefront` },
    ],
  };

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'AutoDealer',
    name: d.name,
    description: d.description ?? undefined,
    ...(d.address || d.city ? { address: { '@type': 'PostalAddress', streetAddress: d.address ?? undefined, addressLocality: d.city ?? undefined, addressCountry: 'CI' } } : {}),
    ...(d.phone  ? { telephone: d.phone }  : {}),
    ...(d.email  ? { email:     d.email }  : {}),
    ...(d.logoUrl ? { logo: d.logoUrl }    : {}),
    ...(firstCoverUrl ? { image: firstCoverUrl } : {}),
    url: `https://automoto.ci/dealers/${d.slug ?? d.id}/storefront`,
    ...(avgRating != null && reviewCount > 0 ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: avgRating.toFixed(1), reviewCount } } : {}),
  };

  // Collect FAQ items from À propos and all custom pages for FAQPage schema markup
  const _faqItems: { question: string; answer: string }[] = [];
  if (Array.isArray(disp.infoCards)) {
    for (const c of disp.infoCards as any[]) {
      if (c.size === 'faq' && c.title && c.text) _faqItems.push({ question: c.title, answer: c.text });
    }
  }
  for (const p of (customPages as any[])) {
    try {
      const _pc = JSON.parse(p.content || '{}');
      if (Array.isArray(_pc.infoCards)) {
        for (const c of _pc.infoCards) {
          if (c.size === 'faq' && c.title && c.text) _faqItems.push({ question: c.title, answer: c.text });
        }
      }
    } catch {}
  }
  const faqJsonLd = _faqItems.length > 0 ? {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: _faqItems.map(({ question, answer }) => ({
      '@type': 'Question',
      name: question,
      acceptedAnswer: { '@type': 'Answer', text: answer },
    })),
  } : null;

  // ── Section render helpers for order-based rendering on annonces tab ──
  const _renderHoraires = () => (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6">
      <h2 className={`text-xl ${h2BoldCls} mb-6 ${h2CapsCls} tracking-wide ${h2AlignCls}`} style={h2InlineStyle}>
        Horaires &amp; Contact
      </h2>
      <div className="overflow-hidden shadow-lg border border-border bg-white grid grid-cols-1 lg:grid-cols-2 min-h-[560px]" style={_cardRadStyle}>
        {/* Left — map */}
        <div className="relative min-h-[320px] lg:min-h-0 bg-muted">
          {(() => {
            const loc = locations[locationIndex] ?? locations[0];
            const locAddr = [loc.address, loc.city].filter(Boolean).join(', ');
            if (loc.lat && loc.lng && !isNaN(Number(loc.lat)) && !isNaN(Number(loc.lng)))
              return <DealerMap lat={Number(loc.lat)} lng={Number(loc.lng)} />;
            if (locationIndex === 0 && disp.mapLat != null && disp.mapLng != null)
              return <DealerMap lat={Number(disp.mapLat)} lng={Number(disp.mapLng)} />;
            if (locAddr) return <DealerMapGeocoded address={locAddr} />;
            return (
              <div className="absolute inset-0 flex items-center justify-center bg-muted/60">
                <div className="text-center text-muted-foreground">
                  <MapPin className="w-8 h-8 mx-auto mb-2 opacity-30" />
                  <p className="text-sm">Adresse non renseignée</p>
                </div>
              </div>
            );
          })()}
        </div>
        {/* Right — details */}
        <div className="flex flex-col items-center justify-center gap-6 p-8 lg:p-10 text-center">
          <div className="space-y-4 w-full">
            {disp.showPhone && (d.phone || (locations[locationIndex]?.phone)) && (() => {
              const displayPhone = (locations[locationIndex]?.phone) || d.phone;
              return (
                <a href={`tel:${displayPhone}`} className="flex flex-col items-center gap-1 group">
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${icoH2Cls}`} style={_icoColorSt}>
                    <Phone className="w-4 h-4" />
                  </div>
                  <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Téléphone</p>
                  <p className="text-sm font-semibold text-foreground group-hover:underline" style={brandLinkStyle ?? undefined}>{displayPhone}</p>
                </a>
              );
            })()}
            {disp.showEmail && d.email && (
              <a href={`mailto:${d.email}`} className="flex flex-col items-center gap-1 group">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${icoH2Cls}`} style={_icoColorSt}>
                  <Mail className="w-4 h-4" />
                </div>
                <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Email</p>
                <p className="text-sm font-semibold text-foreground group-hover:underline" style={brandLinkStyle ?? undefined}>{d.email}</p>
              </a>
            )}
            {disp.showAddress && (d.address || d.city || branches.length > 0) && (() => {
              const loc = locations[locationIndex] ?? locations[0];
              const total = locations.length;
              const prev = () => setLocationIndex(i => (i - 1 + total) % total);
              const next = () => setLocationIndex(i => (i + 1) % total);
              return (
                <div className="flex flex-col items-center gap-1 w-full">
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${icoH2Cls}`} style={_icoColorSt}>
                    <MapPin className="w-4 h-4" />
                  </div>
                  <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
                    {total > 1 ? (locationIndex === 0 ? 'Siège principal' : 'Succursale') : 'Adresse'}
                  </p>
                  <div className="flex items-center justify-center gap-2 w-full">
                    {total > 1 && (
                      <button type="button" onClick={prev} aria-label="Localisation précédente"
                        className="w-7 h-7 flex items-center justify-center rounded-full border bg-white hover:opacity-80 transition-opacity flex-shrink-0"
                        style={brandPrimary ? { borderColor: brandPrimary, color: brandPrimary } : undefined}>
                        <ChevronLeft className={`w-4 h-4 ${brandPrimary ? '' : 'text-muted-foreground'}`} />
                      </button>
                    )}
                    <div className="flex-1 text-center min-w-0">
                      {total > 1 && <p className="text-[10px] font-semibold text-muted-foreground/60 uppercase tracking-wide truncate">{loc.name}</p>}
                      {loc.address && <p className="text-sm font-semibold text-foreground leading-snug">{loc.address}</p>}
                      {loc.city && <p className="text-sm text-muted-foreground">{loc.city}</p>}
                    </div>
                    {total > 1 && (
                      <button type="button" onClick={next} aria-label="Localisation suivante"
                        className="w-7 h-7 flex items-center justify-center rounded-full border bg-white hover:opacity-80 transition-opacity flex-shrink-0"
                        style={brandPrimary ? { borderColor: brandPrimary, color: brandPrimary } : undefined}>
                        <ChevronRight className={`w-4 h-4 ${brandPrimary ? '' : 'text-muted-foreground'}`} />
                      </button>
                    )}
                  </div>
                  {total > 1 && (
                    <div className="flex items-center gap-1 mt-1">
                      {locations.map((_, i) => (
                        <button key={i} type="button" onClick={() => setLocationIndex(i)} aria-label={`Localisation ${i + 1}`}
                          className={`rounded-full transition-all ${i === locationIndex ? 'w-4 h-1.5 bg-primary' : 'w-1.5 h-1.5 bg-muted-foreground/30 hover:bg-muted-foreground/50'}`} />
                      ))}
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
          {disp.showOpeningHours && (() => {
            const loc = locations[locationIndex] ?? locations[0];
            const rawHours = loc.openingHours || '';
            if (!rawHours) return null;
            let rows: { day: string; open: boolean; from: string; to: string }[] = [];
            try { rows = JSON.parse(rawHours); } catch {}
            if (!rows.length) return null;
            const now = new Date();
            const FR_DAYS = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
            const todayAbbr = FR_DAYS[now.getDay()];
            const todayRow = rows.find(r => r.day === todayAbbr);
            let isOpenNow = false;
            if (todayRow?.open && todayRow.from && todayRow.to) {
              const [fh, fm] = todayRow.from.split(':').map(Number);
              const [th, tm] = todayRow.to.split(':').map(Number);
              const cur = now.getHours() * 60 + now.getMinutes();
              isOpenNow = cur >= fh * 60 + (fm || 0) && cur < th * 60 + (tm || 0);
            }
            return (
              <div className="w-full">
                <div className="flex items-center justify-center gap-2 mb-3">
                  <Clock className="w-4 h-4 text-muted-foreground" />
                  <p className="text-[11px] uppercase tracking-wide text-muted-foreground font-semibold">Horaires d'ouverture</p>
                  {todayRow && (
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${isOpenNow ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-600'}`}>
                      {isOpenNow ? 'Ouvert maintenant' : 'Fermé'}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-y-1.5 gap-x-6">
                  {rows.map(r => (
                    <div key={r.day} className={`flex items-center justify-between gap-3 text-sm ${r.day === todayAbbr ? 'font-semibold' : ''}`}>
                      <span className="font-semibold text-foreground w-8 shrink-0">{r.day}</span>
                      {r.open
                        ? <span className="text-muted-foreground tabular-nums">{r.from} – {r.to}</span>
                        : <span className="text-muted-foreground/60 italic text-xs">Fermé</span>
                      }
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}
          {(() => {
            const loc2 = locations[locationIndex] ?? locations[0];
            const mapsQuery = loc2.lat && loc2.lng && !isNaN(Number(loc2.lat)) && !isNaN(Number(loc2.lng))
              ? `${loc2.lat},${loc2.lng}`
              : encodeURIComponent([loc2.address, loc2.city].filter(Boolean).join(', '));
            if (!mapsQuery) return null;
            return (
              <a href={`https://www.google.com/maps/dir/?api=1&destination=${mapsQuery}`}
                target="_blank" rel="noopener noreferrer"
                className="flex items-center gap-2 px-5 py-2.5 rounded-2xl text-sm font-medium border border-border bg-background hover:bg-muted transition-colors">
                <MapPin className="w-4 h-4 flex-shrink-0 text-muted-foreground" />
                Itinéraire
                <ExternalLink className="w-3.5 h-3.5 text-muted-foreground" />
              </a>
            );
          })()}
          <button data-dealer-cta onClick={() => user ? setShowBooking(true) : setLocation('/login')}
            className="mt-2 flex items-center gap-2 px-6 py-3 rounded-2xl font-semibold text-sm text-white shadow transition-opacity hover:opacity-90 focus:outline-none"
            style={{ backgroundColor: brandCta ?? 'var(--accent)' }}>
            <CalendarDays className="w-4 h-4 flex-shrink-0" />
            Prendre un rendez-vous
            <ChevronRight className="w-4 h-4 flex-shrink-0" />
          </button>
          <button type="button"
            onClick={() => { setCallbackDone(false); setCallbackForm({ name: '', phone: '', email: '', vehicleInterest: '', preferredTime: '', message: '' }); setShowCallbackForm(true); }}
            className="flex items-center gap-2 px-6 py-3 rounded-2xl font-semibold text-sm border border-border bg-background hover:bg-muted transition-colors focus:outline-none">
            <PhoneCall className="w-4 h-4 flex-shrink-0 text-muted-foreground" />
            Être rappelé
          </button>
        </div>
      </div>
    </div>
  );
  const _renderAvis = () => (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6">
      <h2 className={`text-xl ${h2BoldCls} mb-2 ${h2CapsCls} tracking-wide ${h2AlignCls}`} style={h2InlineStyle}>Avis clients</h2>
      {avgRating != null && (
        <div className="flex items-center justify-center gap-2 mb-6">
          <div className="flex items-center gap-0.5">
            {[1,2,3,4,5].map(i => (
              <Star key={i} className={`w-5 h-5 ${i <= Math.round(avgRating) ? 'text-amber-400 fill-amber-400' : 'text-muted-foreground/25'}`} />
            ))}
          </div>
          <span className="text-sm font-semibold">{avgRating.toFixed(1)}</span>
          <span className="text-sm text-muted-foreground">({reviewCount} avis)</span>
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {(reviewsData as any).items.slice(0, 6).map((r: any) => (
          <div key={r.id} className="bg-card border border-border rounded-2xl px-5 py-4" style={_cardRadStyle}>
            <div className="flex items-center gap-3 mb-2">
              <div className="w-9 h-9 rounded-full bg-primary flex items-center justify-center text-primary-foreground text-xs font-bold flex-shrink-0">
                {(r.userName ?? 'U').charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-medium truncate">{r.userName ?? 'Utilisateur'}</p>
                <div className="flex items-center gap-0.5">
                  {[1,2,3,4,5].map(i => (
                    <Star key={i} className={`w-3 h-3 ${i <= r.rating ? 'text-amber-400 fill-amber-400' : 'text-muted-foreground/25'}`} />
                  ))}
                </div>
              </div>
              <span className="ml-auto text-xs text-muted-foreground flex-shrink-0">
                {new Date(r.createdAt).toLocaleDateString('fr-FR', { month: 'short', year: 'numeric' })}
              </span>
            </div>
            {r.comment && <p className="text-sm text-muted-foreground leading-relaxed line-clamp-3">{r.comment}</p>}
          </div>
        ))}
      </div>
    </div>
  );
  const _renderContenus = (sectionKey: string) => {
    // blogPosts / guidePosts come from the top-level API useQuery hooks
    const allContenus = [
      ...blogPosts.map((p: any)  => ({ ...p, _kind: 'blog'  as const })),
      ...guidePosts.map((p: any) => ({ ...p, _kind: 'guide' as const })),
    ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    const pageContenus = allContenus.slice(0, 3);
    if (allContenus.length === 0) return null;
    const _hasBlog  = blogPosts.length  > 0;
    const _hasGuide = guidePosts.length > 0;
    const _blogLbl  = (disp as any).blogTitle  || 'Actualités';
    const _guideLbl = (disp as any).guideTitle || 'Guides';
    const _sectionLabel = _hasBlog && _hasGuide ? `${_blogLbl} & ${_guideLbl}`
                        : _hasBlog  ? _blogLbl
                        : _hasGuide ? _guideLbl
                        : `${_blogLbl} & ${_guideLbl}`;
    const fmt = (d: string) => { try { return new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }); } catch { return ''; } };
    const _tsMap: Record<string,string> = { xs:'0.75rem', sm:'0.875rem', base:'1rem', lg:'1.125rem', xl:'1.25rem', '2xl':'1.5rem', '3xl':'1.875rem' };
    const _txMap: Record<string,string> = { xs:'0.75rem', sm:'0.875rem', base:'1rem', lg:'1.125rem' };
    const labelStyle: React.CSSProperties = {
      fontFamily:    (disp.globalFontFamily as string | undefined) ?? undefined,
      fontSize:      _tsMap[(disp.h2Size || disp.globalTitleSize) as string] ?? undefined,
      fontWeight:    (disp as any).h2Bold !== false ? 700 : 400,
      fontStyle:     (disp as any).h2Italic ? 'italic' : undefined,
      textTransform: (disp as any).h2Caps  ? 'uppercase' : undefined,
      color:         ((disp.h2Color || disp.globalTitleColor) as string | undefined) ?? undefined,
    };
    const titleStyle: React.CSSProperties = { fontSize: _txMap[disp.globalTextSize as string] ?? undefined };
    const introStyle: React.CSSProperties = { fontSize: _txMap[disp.globalTextSize as string] ? `calc(${_txMap[disp.globalTextSize as string]} - 0.0625rem)` : undefined, color: (disp.globalTextColor as string | undefined) ?? undefined };
    return (
      <div key={sectionKey} className={_bottomSectionProps('contenus').cls.replace('py-12', 'py-10')} style={_bottomSectionProps('contenus').style}>
        <div className="max-w-[1320px] mx-auto px-4 sm:px-6">
          <h2 className={`mb-5 ${h2AlignCls}`} style={labelStyle}>{_sectionLabel}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
            {pageContenus.map((post: any) => {
              const isBlog = post._kind === 'blog';
              const Icon   = isBlog ? FileText : BookOpen;
              return (
                <button key={post.id} type="button"
                  onClick={() => { setTab(post._kind); setSelectedPostId(post.id); }}
                  className="group flex flex-col bg-card border border-border overflow-hidden shadow-sm hover:shadow-md hover:border-accent/30 transition-all text-left focus:outline-none w-full min-h-[520px]" style={_cardRadStyle}>
                  {post.coverImage ? (
                    <div className="overflow-hidden flex-shrink-0">
                      <img src={post.coverImage} alt="" className="w-full h-56 object-cover group-hover:scale-[1.02] transition-transform duration-300" />
                    </div>
                  ) : (
                    <div className="w-full h-56 bg-muted flex items-center justify-center flex-shrink-0">
                      <Icon className="w-10 h-10 text-muted-foreground/20" />
                    </div>
                  )}
                  <div className="flex flex-col flex-1 px-5 pt-4 pb-5 gap-2">
                    <div className="flex items-center gap-2">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${icoH2Cls}`} style={_icoColorSt}>
                        <Icon className="w-2.5 h-2.5" />
                        {isBlog ? 'Actualité' : 'Guide'}
                      </span>
                      <span className="text-[10px] text-muted-foreground">{fmt(post.createdAt)}</span>
                    </div>
                    <p className="font-bold text-lg text-foreground group-hover:text-accent transition-colors line-clamp-2 leading-snug" style={titleStyle}>{post.title}</p>
                    {post.intro && <p className="text-muted-foreground text-sm line-clamp-2 leading-relaxed" style={introStyle}>{post.intro}</p>}
                    <div className="mt-auto pt-3">
                      <span className="inline-flex items-center gap-1 text-sm font-semibold" style={{ color: brandPrimary || undefined }}>
                        Lire <ChevronRight className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  };


  return (
    <>
      <SeoHead
        title={seoTitle}
        description={seoDescription}
        canonicalPath={`/dealers/${d.slug ?? d.id}/storefront`}
        ogType="website"
        ogImage={firstCoverUrl ?? undefined}
      />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }} />
      {faqJsonLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }} />}
      {/* Dealer inventory schema — shown only on annonces/vehicules tabs with listings */}
      {(tab === 'annonces' || tab === 'vehicules') && listings?.items && listings.items.length > 0 && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'ItemList',
          name: `Véhicules en vente chez ${d.name}`,
          numberOfItems: listings.items.length,
          itemListElement: listings.items.slice(0, 20).map((l: any, i: number) => ({
            '@type': 'ListItem',
            position: i + 1,
            item: {
              '@type': l.vehicleType === 'moto' ? 'Motorcycle' : 'Car',
              name: `${l.make} ${l.model}${l.year ? ` ${l.year}` : ''}`,
              brand: { '@type': 'Brand', name: l.make },
              model: l.model,
              modelDate: l.year,
              ...(l.mileage != null ? { mileageFromOdometer: { '@type': 'QuantitativeValue', value: l.mileage, unitCode: 'KMT' } } : {}),
              ...(l.fuelType ? { fuelType: l.fuelType } : {}),
              ...(l.photos?.[0] ? { image: l.photos[0] } : {}),
              offers: {
                '@type': 'Offer',
                priceCurrency: 'XOF',
                price: String(l.price ?? 0),
                availability: 'https://schema.org/InStock',
                url: `https://automoto.ci/listings/${l.id}`,
              },
              url: `https://automoto.ci/listings/${l.id}`,
            },
          })),
        }) }} />
      )}
      {/* Visually hidden H1 — read by Google as primary heading, invisible to users */}
      <h1 className="sr-only">{_tabSeo.h1 || (tab === 'annonces' ? ((disp as any).seoH1 || d.name) : (_tabFallbacks[tab] || d.name))}</h1>
    <div data-dealer-content className="min-h-screen bg-background flex flex-col" style={(() => {
      // Preset map: neutral gray swatches → exact HSL pairs for --background / --muted
      const presets: Record<string, [string, string]> = {
        '#ffffff': ['0 0% 100%',   '0 0% 95%'],
        '#f5f5f5': ['0 0% 96.1%', '0 0% 91%'],
        '#ebebeb': ['0 0% 92.2%', '0 0% 87%'],
        '#e0e0e0': ['0 0% 87.8%', '0 0% 83%'],
        '#d4d4d4': ['0 0% 83.1%', '0 0% 78%'],
      };
      // Convert any hex → "H S% L%" string pair, muted is 5% darker
      const hexToHsl = (hex: string): [string, string] | null => {
        const m = /^#([0-9a-f]{6})$/i.exec(hex);
        if (!m) return null;
        const r = parseInt(m[1].slice(0,2),16)/255, g = parseInt(m[1].slice(2,4),16)/255, b = parseInt(m[1].slice(4,6),16)/255;
        const max = Math.max(r,g,b), min = Math.min(r,g,b);
        let h = 0, s = 0; const l = (max+min)/2;
        if (max !== min) { const d = max-min; s = l>0.5 ? d/(2-max-min) : d/(max+min); switch(max){case r:h=((g-b)/d+(g<b?6:0))/6;break;case g:h=((b-r)/d+2)/6;break;default:h=((r-g)/d+4)/6;} }
        const lp = Math.round(l*100), sp = Math.round(s*100), hp = Math.round(h*360);
        return [`${hp} ${sp}% ${lp}%`, `${hp} ${sp}% ${Math.max(0,lp-5)}%`];
      };
      // Custom domain colour: only apply when hostname matches dealer's registered domain
      const customDomain = disp.customDomain as string | undefined;
      const customBg = disp.customDomainBackground as string | undefined;
      const onCustomDomain = !!(customDomain && typeof window !== 'undefined' && window.location.hostname === customDomain);
      const activeBg = (onCustomDomain && customBg) ? customBg : (disp.pageBackground as string | undefined);
      if (!activeBg) return undefined;
      const pair = presets[activeBg] ?? hexToHsl(activeBg);
      return pair ? { '--background': pair[0], '--muted': pair[1] } as React.CSSProperties : undefined;
    })()}>

      {/* ── Cover — excluded from global typography via data-dealer-hero ── */}
      <div data-dealer-hero className="relative">
        {/* ── Top banner nav — logo + menu, overlaid on the cover photo ── */}
        {(() => {
          const bannerHex = (disp.bannerColor as string | undefined) ?? brandPrimary ?? '#0f172a';
          const bannerAlpha = typeof disp.bannerOpacity === 'number' ? disp.bannerOpacity : 0.75;
          // Convert hex to rgba so only background has opacity — logo/text stay crisp
          const hexToRgba = (hex: string, a: number) => {
            const h = hex.replace('#', '');
            const r = parseInt(h.length === 3 ? h[0]+h[0] : h.slice(0,2), 16);
            const g = parseInt(h.length === 3 ? h[1]+h[1] : h.slice(2,4), 16);
            const b = parseInt(h.length === 3 ? h[2]+h[2] : h.slice(4,6), 16);
            return `rgba(${r},${g},${b},${a})`;
          };
          const bgRgba = hexToRgba(bannerHex, bannerAlpha);
          // Decide text contrast based on perceived luminance of the base hex
          const hexBrightness = (hex: string) => {
            const h = hex.replace('#','');
            const r = parseInt(h.slice(0,2)||'0f', 16);
            const g = parseInt(h.slice(2,4)||'0f', 16);
            const b = parseInt(h.slice(4,6)||'0f', 16);
            return (r*299 + g*587 + b*114) / 1000;
          };
          const isDark = hexBrightness(bannerHex) < 160;
          const textCls = isDark ? 'text-white' : 'text-gray-900';

          // Per-style nav config — active/inactive button classes + optional wrapper class
          type NavCfg = { wrap: string; active: string; inactive: string; btnBase: string; activeStyle?: React.CSSProperties };
          const navCfg = ((): NavCfg => {
            const d_ = isDark;
            const HL  = d_ ? 'bg-white/25'     : 'bg-black/15';
            const HLT = d_ ? 'text-white'       : 'text-gray-900';
            const MT  = d_ ? 'text-white/65'    : 'text-gray-600';
            const HV  = d_ ? 'hover:text-white hover:bg-white/15' : 'hover:text-gray-900 hover:bg-black/10';
            // When dealer has set a custom accent colour, override the active indicator
            const AP = brandPrimary;
            const accentFg = AP ? (hexBrightness(AP) < 160 ? '#ffffff' : '#111111') : null;
            // text-only active styles (underline, minimal, chip)
            const textActiveStyle: React.CSSProperties | undefined = AP ? { color: AP } : undefined;
            // bg-fill active styles (pills, boxed, card-nav, solid-bar, segmented, tab-folder)
            const bgActiveStyle: React.CSSProperties | undefined  = AP ? { backgroundColor: AP, color: accentFg! } : undefined;
            switch (menuStyle) {
              case 'underline':
                return {
                  wrap: 'flex items-center gap-0',
                  active:   `border-b-2 ${d_ ? 'border-white text-white' : 'border-gray-900 text-gray-900'} font-semibold`,
                  inactive: `border-b-2 border-transparent ${MT} ${HV}`,
                  btnBase:  'px-3 py-2 text-sm transition-colors focus:outline-none whitespace-nowrap flex-shrink-0',
                  activeStyle: AP ? { color: AP, borderBottomColor: AP } : undefined,
                };
              case 'pills':
                return {
                  wrap: 'flex items-center gap-1',
                  active:   `${HL} ${HLT} font-semibold rounded-full`,
                  inactive: `${MT} ${HV} rounded-full`,
                  btnBase:  'px-3.5 py-1.5 text-sm transition-colors focus:outline-none whitespace-nowrap flex-shrink-0',
                  activeStyle: bgActiveStyle,
                };
              case 'boxed':
                return {
                  wrap: 'flex items-center gap-1',
                  active:   `${HL} ${HLT} font-semibold rounded-md`,
                  inactive: `${MT} ${HV} rounded-md`,
                  btnBase:  'px-3 py-1.5 text-sm transition-colors focus:outline-none whitespace-nowrap flex-shrink-0',
                  activeStyle: bgActiveStyle,
                };
              case 'solid-bar':
                return {
                  wrap: 'flex items-center gap-0',
                  active:   `${d_ ? 'bg-white text-gray-900' : 'bg-gray-900 text-white'} font-semibold`,
                  inactive: `${MT} ${HV}`,
                  btnBase:  'px-4 py-2 text-sm transition-colors focus:outline-none whitespace-nowrap flex-shrink-0',
                  activeStyle: bgActiveStyle,
                };
              case 'card-nav':
                return {
                  wrap: 'flex items-center gap-0.5',
                  active:   `${HL} ${HLT} font-semibold rounded-lg shadow-sm`,
                  inactive: `${MT} ${HV} rounded-lg`,
                  btnBase:  'px-3 py-1.5 text-sm transition-colors focus:outline-none whitespace-nowrap flex-shrink-0',
                  activeStyle: bgActiveStyle,
                };
              case 'minimal':
                return {
                  wrap: 'flex items-center gap-1',
                  active:   `${HLT} font-bold`,
                  inactive: `${MT} hover:${HLT}`,
                  btnBase:  'px-3 py-1.5 text-sm transition-colors focus:outline-none whitespace-nowrap flex-shrink-0',
                  activeStyle: textActiveStyle,
                };
              case 'segmented':
                return {
                  wrap: `flex items-center gap-0 ${d_ ? 'bg-white/15' : 'bg-black/10'} rounded-xl p-1`,
                  active:   `${d_ ? 'bg-white/30' : 'bg-black/20'} ${HLT} font-semibold rounded-lg shadow-sm`,
                  inactive: `${MT} hover:${HLT}`,
                  btnBase:  'px-3 py-1 text-sm transition-all focus:outline-none whitespace-nowrap flex-shrink-0',
                  activeStyle: bgActiveStyle,
                };
              case 'tab-folder':
                return {
                  wrap: 'flex items-center gap-1',
                  active:   `${d_ ? 'bg-white/20 border-white/30 text-white' : 'bg-black/15 border-black/20 text-gray-900'} font-semibold border border-b-0 rounded-t-lg`,
                  inactive: `${MT} ${HV} border border-b-0 border-transparent rounded-t-lg`,
                  btnBase:  'px-3 py-2 text-sm transition-colors focus:outline-none whitespace-nowrap flex-shrink-0',
                  activeStyle: AP ? { backgroundColor: AP, borderColor: AP, color: accentFg! } : undefined,
                };
              case 'chip':
                return {
                  wrap: 'flex items-center gap-1.5',
                  active:   `${d_ ? 'border-white text-white' : 'border-gray-900 text-gray-900'} font-semibold border-2 rounded-full`,
                  inactive: `${d_ ? 'border-white/35' : 'border-gray-900/35'} ${MT} ${HV} border-2 rounded-full`,
                  btnBase:  'px-3 py-1 text-sm transition-colors focus:outline-none whitespace-nowrap flex-shrink-0',
                  activeStyle: AP ? { color: AP, borderColor: AP } : undefined,
                };
              default: // pills fallback
                return {
                  wrap: 'flex items-center gap-0.5',
                  active:   `${HL} ${HLT} font-semibold rounded-lg`,
                  inactive: `${MT} ${HV} rounded-lg`,
                  btnBase:  'px-3 py-1.5 text-sm transition-colors focus:outline-none whitespace-nowrap flex-shrink-0',
                  activeStyle: bgActiveStyle,
                };
            }
          })();

          return (
            <div
              className="absolute inset-x-0 top-0 h-20 z-30"
              style={{ backgroundColor: bgRgba }}
            >
              {/* Constrain to body width so logo aligns with page content */}
              <div className="max-w-[1320px] mx-auto px-4 sm:px-6 h-full flex items-center relative">

                {/* Logo + tagline — side by side in top nav */}
                <div className="flex items-center gap-2.5 flex-shrink-0 min-w-0">
                  {(() => {
                    const szMap: Record<string, string> = { xs: 'h-5', sm: 'h-7', md: 'h-10', lg: 'h-14', xl: 'h-[72px]' };
                    const hCls = szMap[(disp.bannerLogoSize as string) ?? 'md'] ?? 'h-10';
                    return d.logoUrl
                      ? <img src={d.logoUrl} alt={d.name} className={`${hCls} w-auto object-contain flex-shrink-0`} />
                      : <span className={`font-bold text-sm flex-shrink-0 ${textCls}`}>{d.name}</span>;
                  })()}
                  {(d as any).tagline && (disp as any).showTagline !== false && (() => {
                    const ts = (disp.taglineStyle ?? {}) as Record<string, unknown>;
                    const tagSt: React.CSSProperties = {
                      color:         (ts.color as string) || (isDark ? 'rgba(255,255,255,0.7)' : 'rgba(0,0,0,0.55)'),
                      fontWeight:    ts.bold   ? 700       : undefined,
                      fontStyle:     ts.italic ? 'italic'  : undefined,
                      textTransform: ts.caps   ? 'uppercase' as const : undefined,
                      fontFamily:    (ts.font  as string)  || undefined,
                      fontSize:      ts.size   ? `${ts.size}px` : '0.7rem',
                    };
                    return (
                      <span className="hidden sm:block truncate max-w-[180px] leading-tight" style={tagSt}>
                        {(d as any).tagline}
                      </span>
                    );
                  })()}
                </div>

                {/* Nav — position driven by menuAlign setting */}
                {(() => {
                  const menuAlign: string = (disp as any).menuAlign ?? 'center';
                  const navPos =
                    menuAlign === 'beside-logo' ? 'ml-6 overflow-x-auto scrollbar-none' :
                    menuAlign === 'right'       ? 'ml-auto overflow-x-auto scrollbar-none' :
                    /* center — flex-1 so it fills remaining space and centres within it */
                                                  'flex-1 flex justify-center overflow-x-auto scrollbar-none';
                  return (
                <nav className={`${navPos} ${navCfg.wrap}`} style={menuSpacing > 0 ? { gap: menuSpacing + 'px' } : undefined}>
                  {TABS.map(({ id, label }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setTab(id);
                        const url = new URL(window.location.href);
                        url.searchParams.set('tab', id);
                        window.history.replaceState({}, '', url.toString());
                      }}
                      className={`${navCfg.btnBase} ${tab === id ? navCfg.active : navCfg.inactive}`}
                      style={{ ...navTextStyle, ...(tab !== id && menuTextColor ? { color: menuTextColor } : {}), ...(tab === id && navCfg.activeStyle ? navCfg.activeStyle : {}) }}
                    >
                      {label}
                    </button>
                  ))}
                </nav>
                  );
                })()}

                {/* ── Quick-action icons — always flush right ── */}
                <div className="ml-auto flex-shrink-0 flex items-center gap-0.5 pl-2">
                  {/* Messages → contact tab */}
                  <button
                    type="button"
                    onClick={() => setTab('contact')}
                    aria-label="Messagerie"
                    className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors focus:outline-none ${isDark ? 'text-white/75 hover:text-white hover:bg-white/20 active:bg-white/30' : 'text-gray-700 hover:text-gray-900 hover:bg-black/10 active:bg-black/15'}`}
                  >
                    <MessageCircle className="w-5 h-5" />
                  </button>

                  {/* WhatsApp */}
                  {((d as any).whatsappNumber || d.phone) && (
                    <a
                      href={`https://wa.me/${String((d as any).whatsappNumber || d.phone).replace(/[^0-9]/g, '')}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="WhatsApp"
                      className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors focus:outline-none ${isDark ? 'text-white/75 hover:text-white hover:bg-white/20 active:bg-white/30' : 'text-gray-700 hover:text-gray-900 hover:bg-black/10 active:bg-black/15'}`}
                    >
                      <svg viewBox="0 0 24 24" className="w-5 h-5 fill-current" aria-hidden="true">
                        <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413z"/>
                      </svg>
                    </a>
                  )}

                  {/* Call us */}
                  {d.phone && (
                    <a
                      href={`tel:${d.phone}`}
                      aria-label={`Appeler ${d.name}`}
                      className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors focus:outline-none ${isDark ? 'text-white/75 hover:text-white hover:bg-white/20 active:bg-white/30' : 'text-gray-700 hover:text-gray-900 hover:bg-black/10 active:bg-black/15'}`}
                    >
                      <Phone className="w-5 h-5" />
                    </a>
                  )}

                  {/* Find us */}
                  {(d.address || d.city) && (
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([d.address, d.city].filter(Boolean).join(', '))}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="Nous trouver sur la carte"
                      className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors focus:outline-none ${isDark ? 'text-white/75 hover:text-white hover:bg-white/20 active:bg-white/30' : 'text-gray-700 hover:text-gray-900 hover:bg-black/10 active:bg-black/15'}`}
                    >
                      <MapPin className="w-5 h-5" />
                    </a>
                  )}

                  {/* Follow dealer button — only for non-owners */}
                  {!isOwnDealer && (
                    <button
                      type="button"
                      aria-label={following ? 'Se désabonner' : 'Suivre ce concessionnaire'}
                      onClick={handleToggleFollow}
                      disabled={followLoading}
                      title={following
                        ? `Abonné${followerCount != null ? ` · ${followerCount} abonnés` : ''}`
                        : `Suivre${followerCount != null ? ` · ${followerCount} abonnés` : ''}`}
                      className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors focus:outline-none disabled:opacity-50 ${
                        following
                          ? (isDark ? 'text-amber-300 hover:text-white hover:bg-white/20' : 'text-amber-600 hover:text-gray-900 hover:bg-black/10')
                          : (isDark ? 'text-white/75 hover:text-white hover:bg-white/20 active:bg-white/30' : 'text-gray-700 hover:text-gray-900 hover:bg-black/10 active:bg-black/15')
                      }`}
                    >
                      {followLoading
                        ? <Loader2 className="w-4 h-4 animate-spin" />
                        : following
                          ? <BellOff className="w-5 h-5" />
                          : <Bell className="w-5 h-5" />}
                    </button>
                  )}

                  {/* Share storefront */}
                  <button
                    type="button"
                    aria-label="Partager la vitrine"
                    onClick={() => {
                      const url = window.location.href;
                      if (navigator.share) {
                        navigator.share({ title: d.name, text: `Découvrez la vitrine de ${d.name} sur AutoMoto`, url }).catch(() => {});
                      } else {
                        navigator.clipboard?.writeText(url).then(() => {
                          setCopiedShare(true);
                          setTimeout(() => setCopiedShare(false), 2000);
                        }).catch(() => {});
                      }
                    }}
                    className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors focus:outline-none ${isDark ? 'text-white/75 hover:text-white hover:bg-white/20 active:bg-white/30' : 'text-gray-700 hover:text-gray-900 hover:bg-black/10 active:bg-black/15'}`}
                    title={copiedShare ? 'Lien copié !' : 'Partager la vitrine'}
                  >
                    {copiedShare ? <Check className="w-5 h-5 text-green-400" /> : <Share2 className="w-5 h-5" />}
                  </button>
                </div>
              </div>
            </div>
          );
        })()}
        {/* Breadcrumb — shown on internal pages only, not on the homepage tab */}
        {tab !== 'annonces' && <nav aria-label="Fil d'Ariane" className="absolute top-[68px] left-3 z-30 pointer-events-auto">
          <ol className="flex items-center gap-1 text-[11px] text-white/90 bg-black/35 backdrop-blur-sm px-2.5 py-1 rounded-full leading-none">
            <li><a href="/" className="hover:text-white transition-colors">Accueil</a></li>
            <li className="opacity-50 select-none mx-0.5">/</li>
            <li><a href="/dealers" className="hover:text-white transition-colors">Concessionnaires</a></li>
            <li className="opacity-50 select-none mx-0.5">/</li>
            <li className="font-medium truncate max-w-[180px]">{d.name}</li>
          </ol>
        </nav>}
        {/* Hero video background (YouTube, plays when no cover photos set) */}
        {(disp as any).heroVideoUrl && !d.coverPhotos?.length && (() => {
          const ytId = (() => {
            const u = (disp as any).heroVideoUrl as string;
            const m = u.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([A-Za-z0-9_-]{11})/);
            return m?.[1] ?? '';
          })();
          if (!ytId) return null;
          return (
            <div className="absolute inset-0 overflow-hidden z-0">
              <iframe
                src={`https://www.youtube.com/embed/${ytId}?autoplay=1&mute=1&loop=1&playlist=${ytId}&controls=0&showinfo=0&rel=0&modestbranding=1&iv_load_policy=3`}
                allow="autoplay"
                className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none"
                style={{ width: '177.78vh', height: '100%', minWidth: '100%', minHeight: '56.25vw', border: 'none' }}
                title="Hero video"
              />
              <div className="absolute inset-0 bg-black/40" />
            </div>
          );
        })()}
        <CoverCarousel
          photos={
            d.coverPhotos?.length > 0
              ? d.coverPhotos
              : d.coverUrl
              ? [d.coverUrl]
              : []
          }
          heroText={(d as any).tagline && (disp as any).showTagline !== false ? null : (d as any).heroText}
          cta={{ enabled: (d as any).ctaEnabled, text: (d as any).ctaText, url: (d as any).ctaUrl, color: (d as any).ctaColor, textColor: (disp as any).ctaTextColor ?? '#ffffff', shape: (d as any).ctaShape, slideIndex: (d as any).ctaSlideIndex ?? 0, size: (disp as any).ctaSize ?? 'md', hover: (disp as any).ctaHover ?? 'lighten' }}
          coverDisplayMode={disp.coverDisplayMode}
          coverDarken={typeof disp.coverDarken === 'number' ? disp.coverDarken : 0}
          dealerName={d.name}
          dealerCity={d.city ?? undefined}
          heroSize={(disp as any).coverHeroSize}
          heroBgColor={(disp as any).heroBgColor ?? ''}
          compact={tab !== 'annonces'}
          compactBannerUrl={(() => {
            const banners = (disp.pageBanners as Record<string, string> | undefined) ?? {};
            return banners[tab] ?? (disp.compactBannerUrl as string | null | undefined) ?? null;
          })()}
        />

        {/* ── Avis badge — hero, absolutely positioned ── */}
        {avisBadgePos === 'hero' && avgRating != null && (() => {
          // Dots render at bottom-3 (12px) and are h-1.5 (6px), topping out at 18px.
          // When multiple cover photos are present the dots appear; lift bottom badges above them.
          const hasCoverDots = (d.coverPhotos?.length ?? 0) > 1;
          const bottomBase = hasCoverDots ? 38 : 20;
          const posStyle: React.CSSProperties = (() => {
            switch (avisBadgeHeroPos) {
              case 'bottom-left':   return { bottom: bottomBase, left: 24 };
              case 'bottom-center': return { bottom: bottomBase, left: '50%', transform: 'translateX(-50%)' };
              case 'bottom-right':  return { bottom: bottomBase, right: 24 };
              case 'top-left':      return { top: 72, left: 24 };
              case 'top-center':    return { top: 72, left: '50%', transform: 'translateX(-50%)' };
              case 'top-right':     return { top: 72, right: 24 };
              default:              return { bottom: bottomBase, left: 24 };
            }
          })();
          return (
            <div className="absolute" style={{ ...posStyle, zIndex: 25 }} onClick={() => setTab('avis')} role="button" aria-label="Voir les avis">
              <div className="flex items-center gap-1.5 bg-black/50 backdrop-blur-sm rounded-full px-3 py-1.5 cursor-pointer hover:bg-black/70 transition-colors">
                {[1,2,3,4,5].map(i => (
                  <Star key={i} className={`w-3 h-3 flex-shrink-0 ${i <= Math.round(avgRating) ? 'text-amber-400 fill-amber-400' : 'text-white/25 fill-white/10'}`} />
                ))}
                <span className="text-xs font-medium ml-0.5 whitespace-nowrap" style={{ color: avisColor || 'rgba(255,255,255,0.9)' }}>
                  {avgRating.toFixed(1)} <span style={{ color: avisColor ? avisColor + 'bb' : 'rgba(255,255,255,0.6)' }}>({reviewCount} avis)</span>
                </span>
              </div>
            </div>
          );
        })()}

        {/* ── Identity + tagline + stars + address — all overlaid on the hero bottom ── */}
        <div className="absolute inset-x-0 bottom-0 z-20"
          style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.72) 0%, rgba(0,0,0,0.3) 60%, transparent 100%)' }}>
          <div className="max-w-[1320px] mx-auto px-4 sm:px-6 pb-5 pt-5 flex items-end justify-end gap-4">
            {/* CTA */}
            {isOwnDealer && (
              <button
                type="button"
                onClick={() => setLocation('/dealer/dashboard')}
                className="flex-shrink-0 flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-muted border border-border hover:bg-muted/80 transition-colors"
              >
                <Settings className="w-4 h-4" />
                <span className="hidden sm:inline">Modifier ma vitrine</span>
                <span className="sm:hidden">Modifier</span>
              </button>
            )}
            {!isOwnDealer && (
              <button
                data-dealer-cta
                type="button"
                onClick={() => {
                  if (!isAuthenticated) { setLocation('/login'); return; }
                  setShowBooking(true);
                }}
                className={`flex-shrink-0 flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors focus:outline-none ${brandSecondary ? '' : 'bg-accent text-accent-foreground hover:bg-accent/90'}`}
                style={brandCta ? { backgroundColor: brandCta, color: '#fff' } : undefined}
              >
                <CalendarCheck className="w-4 h-4" />
                <span className="hidden sm:inline">Prendre un rendez-vous</span>
                <span className="sm:hidden">Rendez-vous</span>
              </button>
            )}
          </div>
        </div>

        {/* ── Scroll indicator ── */}
        {(d.coverPhotos?.length ?? 0) > 0 && (
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-30 pointer-events-none select-none animate-bounce">
            <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5 text-white/55 drop-shadow" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="6 9 12 15 18 9"/>
            </svg>
          </div>
        )}
      </div>

      {/* ── Sticky secondary nav — appears after scrolling past hero ── */}
      {navScrolled && (
        <div className="fixed top-0 inset-x-0 z-50 border-b border-border/60 shadow-sm" style={{ backgroundColor: _navBgColor }}>
          <div className="max-w-[1320px] mx-auto px-4 sm:px-6 h-14 flex items-center gap-4">
            {d.logoUrl
              ? <img src={d.logoUrl} alt={d.name} className="h-7 w-auto object-contain flex-shrink-0" />
              : <span className="font-bold text-sm flex-shrink-0 truncate max-w-[120px]">{d.name}</span>
            }
            <nav className="flex gap-0.5 overflow-x-auto scrollbar-none flex-1">
              {TABS.map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setTab(id);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                    const url = new URL(window.location.href);
                    url.searchParams.set('tab', id);
                    window.history.replaceState({}, '', url.toString());
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap flex-shrink-0 transition-colors focus:outline-none ${tab === id ? 'bg-black/10 font-semibold' : 'hover:bg-black/5 opacity-70 hover:opacity-100'}`}
                  style={brandPrimary && tab === id ? { color: brandPrimary } : undefined}
                >
                  {label}
                </button>
              ))}
            </nav>
            {d.phone && (
              <a href={`tel:${d.phone}`}
                className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border border-border hover:bg-muted transition-colors flex-shrink-0"
                style={brandCta ? { borderColor: brandCta + '80', color: brandCta } : undefined}
              >
                <Phone className="w-3.5 h-3.5" /> Appeler
              </a>
            )}
          </div>
        </div>
      )}

      {/* ── Sub-hero band — carousel (hero position) or reserved white space ── */}
      {_brandPosition === 'hero' && _brandCarouselEl
        ? _brandCarouselEl
        : <div className="bg-card border-b border-border"><div className={`max-w-[1320px] mx-auto px-4 sm:px-6 ${_brandPosition === 'hero' ? 'py-16' : 'py-6'}`} /></div>
      }
      {/* ── Avis badge — bandeau position ── */}
      {avisBadgePos === 'bandeau' && avgRating != null && (
        <div className="bg-card border-b border-border">
          <div className={`max-w-[1320px] mx-auto px-4 sm:px-6 py-3 flex items-center gap-2 ${avisBadgeBandeauAlign === 'center' ? 'justify-center' : avisBadgeBandeauAlign === 'right' ? 'justify-end' : 'justify-start'}`}>
            <button type="button" onClick={() => setTab('avis')} className="flex items-center gap-2 hover:opacity-80 transition-opacity focus:outline-none">
              <div className="flex items-center gap-0.5">
                {[1,2,3,4,5].map(i => (
                  <Star key={i} className={`w-4 h-4 ${i <= Math.round(avgRating) ? 'text-amber-400 fill-amber-400' : 'text-muted-foreground/25'}`} />
                ))}
              </div>
              <span className="text-sm font-semibold" style={{ color: avisColor || undefined }}>{avgRating.toFixed(1)}</span>
              <span className="text-sm text-muted-foreground" style={{ color: avisColor ? avisColor + 'bb' : undefined }}>({reviewCount} avis)</span>
            </button>
          </div>
        </div>
      )}

      {/* ── Button theme — scoped to [data-dealer-cta] only ── */}
      {(disp.buttonColor || disp.buttonTextColor || disp.buttonShape || (disp as any).buttonSize || (disp as any).buttonHover) && (() => {
        const bc  = disp.buttonColor     as string | undefined;
        const btc = disp.buttonTextColor as string | undefined;
        const bsh = disp.buttonShape     as string | undefined;
        const bsz = (disp as any).buttonSize  as string | undefined;
        const bh  = (disp as any).buttonHover as string | undefined;
        const sel = `[data-dealer-cta]`;
        let css = '';
        if (bsh === 'text-arrow') {
          css = `
            ${sel} { background:transparent !important; border:none !important; box-shadow:none !important;
              padding-left:0 !important; padding-right:0 !important; ${bc ? `color:${bc} !important;` : ''} }
            ${sel}::after { content:" →"; display:inline-block; margin-left:0.25rem; transition:transform 0.2s ease; }
            ${sel}:hover::after { transform:translateX(4px); }
          `;
        } else if (bsh === 'arrow-modern') {
          css = `
            ${sel} { background:transparent !important; box-shadow:none !important; border-radius:9999px !important;
              ${bc ? `color:${bc} !important; border:2px solid ${bc} !important;` : ''} }
            ${sel}::after { content:"↗"; display:inline-flex; align-items:center; justify-content:center;
              margin-left:0.5rem; width:1.25em; height:1.25em;
              border:1.5px solid currentColor; border-radius:50%; font-size:0.72em; line-height:1; }
          `;
        } else {
          const radMap: Record<string,string> = { square:'0', rounded:'0.625rem', pill:'9999px' };
          const radius = bsh ? (radMap[bsh] ?? '0.625rem') : undefined;
          css = `${sel} { ${bc ? `background-color:${bc} !important;` : ''} ${btc ? `color:${btc} !important;` : ''} ${radius ? `border-radius:${radius} !important;` : ''} }`;
        }
        // Size override — only when not the default 'md'
        if (bsz && bsz !== 'md') {
          const szMap: Record<string, string> = {
            sm: 'padding:0.375rem 0.75rem !important; font-size:0.75rem !important;',
            lg: 'padding:0.75rem 1.5rem !important; font-size:1rem !important;',
          };
          if (szMap[bsz]) css += ` ${sel} { ${szMap[bsz]} }`;
        }
        // Hover effect
        if (bh === 'lift') {
          css += ` ${sel} { transition:transform 0.2s ease,box-shadow 0.2s ease !important; } ${sel}:hover { transform:translateY(-3px) !important; box-shadow:0 6px 16px rgba(0,0,0,0.2) !important; }`;
        } else if (bh === 'grow') {
          css += ` ${sel} { transition:transform 0.2s ease !important; } ${sel}:hover { transform:scale(1.05) !important; }`;
        } else {
          css += ` ${sel} { transition:opacity 0.2s ease !important; } ${sel}:hover { opacity:0.82 !important; }`;
        }
        return <style dangerouslySetInnerHTML={{ __html: css }} />;
      })()}

      {/* ── Brand carousel — tabs position ── */}
      {_brandPosition === 'tabs' && _brandCarouselEl}

      {/* ── Tab content ── */}
      {(disp.h2Color || disp.h2Size || disp.h2Bold != null || disp.h2Italic || disp.h2Caps || disp.h2Align ||
        disp.h3Color || disp.h3Size || disp.h3Bold != null || disp.h3Italic || disp.h3Caps || disp.h3Align ||
        disp.h4Color || disp.h4Size || disp.h4Bold != null || disp.h4Italic || disp.h4Caps || disp.h4Align ||
        disp.globalFontFamily || disp.globalTitleColor || disp.globalTextColor || disp.globalTitleSize || disp.globalTextSize ||
        disp.textBold || disp.textItalic) && (() => {
        const tsMap: Record<string,string> = { xs:'0.75rem', sm:'0.875rem', base:'1rem', lg:'1.125rem', xl:'1.25rem', '2xl':'1.5rem', '3xl':'1.875rem' };
        const txMap: Record<string,string> = { xs:'0.75rem', sm:'0.875rem', base:'1rem', lg:'1.125rem' };
        const h2c  = (disp.h2Color || disp.globalTitleColor) as string|undefined;
        const h2s  = (disp.h2Size  || disp.globalTitleSize)  as string|undefined;
        // Only emit non-default values — never emit 'normal'/'none' which would
        // stomp per-section Tailwind bold/uppercase classes on card h3/h4 elements.
        const h2fw = disp.h2Bold  === false ? 'normal' : disp.h2Bold  ? 'bold' : '';
        const h2fi = disp.h2Italic ? 'italic' : '';
        const h2tt = disp.h2Caps  ? 'uppercase' : '';
        const h3c  = (disp.h3Color || disp.globalTitleColor) as string|undefined;
        const h3s  = (disp.h3Size  || disp.globalTitleSize)  as string|undefined;
        const h3fw = disp.h3Bold  === false ? 'normal' : disp.h3Bold  ? 'bold' : '';
        const h3fi = disp.h3Italic ? 'italic' : '';
        const h3tt = disp.h3Caps  ? 'uppercase' : '';
        const h4c  = (disp.h4Color || disp.globalTitleColor) as string|undefined;
        const h4s  = (disp.h4Size  || disp.globalTitleSize)  as string|undefined;
        const h4fw = disp.h4Bold  === false ? 'normal' : disp.h4Bold  ? 'bold' : '';
        const h4fi = disp.h4Italic ? 'italic' : '';
        const h4tt = disp.h4Caps  ? 'uppercase' : '';
        const bc   = disp.globalTextColor as string|undefined;
        const bs   = disp.globalTextSize  as string|undefined;
        const tfw  = disp.textBold   ? 'bold'   : '';
        const tfi  = disp.textItalic ? 'italic' : '';
        return (
          <style dangerouslySetInnerHTML={{ __html: `
            ${disp.globalFontFamily ? `@import url('https://fonts.googleapis.com/css2?family=${encodeURIComponent(disp.globalFontFamily as string).replace(/%20/g,'+')}:ital,wght@0,400;0,500;0,600;0,700;1,400&display=swap');` : ''}
            /* specificity 0,1,1 — beats Tailwind (0,1,0), loses to inline styles */
            ${disp.globalFontFamily ? `[data-dealer-content],[data-dealer-content] * { font-family:'${disp.globalFontFamily}',system-ui,sans-serif; }` : ''}
            [data-dealer-content] h1,[data-dealer-content] h2 {
              ${h2c ? `color:${h2c};` : ''}
              ${h2s && tsMap[h2s] ? `font-size:${tsMap[h2s]};` : ''}
              ${h2fw ? `font-weight:${h2fw};` : ''}
              ${h2fi ? `font-style:${h2fi};` : ''}
              ${h2tt ? `text-transform:${h2tt};` : ''}
              ${disp.h2Align ? `text-align:${disp.h2Align};` : ''}
            }
            [data-dealer-content] h3 {
              ${h3c ? `color:${h3c};` : ''}
              ${h3s && tsMap[h3s] ? `font-size:${tsMap[h3s]};` : ''}
              ${h3fw ? `font-weight:${h3fw};` : ''}
              ${h3fi ? `font-style:${h3fi};` : ''}
              ${h3tt ? `text-transform:${h3tt};` : ''}
              ${disp.h3Align ? `text-align:${disp.h3Align};` : ''}
            }
            [data-dealer-content] h4 {
              ${h4c ? `color:${h4c};` : ''}
              ${h4s && tsMap[h4s] ? `font-size:${tsMap[h4s]};` : ''}
              ${h4fw ? `font-weight:${h4fw};` : ''}
              ${h4fi ? `font-style:${h4fi};` : ''}
              ${h4tt ? `text-transform:${h4tt};` : ''}
              ${disp.h4Align ? `text-align:${disp.h4Align};` : ''}
            }
            [data-dealer-content] p,
            [data-dealer-content] span:not([class*="badge"]):not([class*="pill"]):not([class*="tag"]) {
              ${bc ? `color:${bc};` : ''}
              ${bs && txMap[bs] ? `font-size:${txMap[bs]};` : ''}
              ${tfw ? `font-weight:${tfw};` : ''}
              ${tfi ? `font-style:${tfi};` : ''}
            }
            /* specificity 0,1,2 — buttons and hero keep their own styles */
            [data-dealer-content] button h1,[data-dealer-content] button h2,
            [data-dealer-content] button h3,[data-dealer-content] button h4,
            [data-dealer-content] button p,[data-dealer-content] button span,
            [data-dealer-content] a[role="button"] h1,[data-dealer-content] a[role="button"] h2,
            [data-dealer-content] a[role="button"] p,[data-dealer-content] a[role="button"] span
            { color:revert; font-size:revert; font-weight:revert; font-style:revert; text-transform:revert; }
            [data-dealer-hero] h1,[data-dealer-hero] h2,
            [data-dealer-hero] h3,[data-dealer-hero] h4,
            [data-dealer-hero] p,[data-dealer-hero] span
            { color:revert; font-size:revert; font-weight:revert; font-style:revert; text-transform:revert; }
          `}} />
        );
      })()}
      {/* ── Promotional band — full-width, directly below brand logos strip ── */}
      {(disp as any).promoText && (disp as any).promoEnabled !== false && (() => {
        const ph  = (disp as any).promoHeight   as string | undefined;
        const bg  = (disp as any).promoBgColor  as string | undefined;
        const tc  = (disp as any).promoTextColor as string | undefined;
        const padY = ph === 'compact' ? '0.5rem' : ph === 'tall' ? '1.5rem' : '0.875rem';
        return (
          <div
            className="w-full flex items-center justify-center gap-2 text-sm font-semibold overflow-hidden"
            style={{ backgroundColor: bg || (disp as any).primaryColor || '#f59e0b', color: tc || '#ffffff', padding: `${padY} 1.5rem` }}
          >
            <Zap className="w-4 h-4 flex-shrink-0" style={{ color: tc || '#ffffff' }} />
            <span>{(disp as any).promoText}</span>
          </div>
        );
      })()}

      <div key={tab} className="w-full max-w-[1320px] mx-auto px-4 sm:px-6 pt-8 pb-12 animate-tab-in">

        {/* Annonces */}
        {tab === 'annonces' && (
          <>
            {/* Description preview on home tab */}
            {disp.showDescOnHome && d?.description && (
              <div className={`mb-6 p-5 border border-border bg-card${disp.descriptionCardShadow ? ' shadow-md' : ''}`} style={_cardRadStyle}>
                <p className="text-sm text-muted-foreground leading-relaxed line-clamp-3" style={{ fontFamily: (disp as any).descriptionFont || undefined }}>
                  {d.description}
                </p>
              </div>
            )}
            {listingsLoading ? (
              <div className={isCarousel ? 'flex gap-4 overflow-x-hidden' : listingsGridClass}>
                {[1,2,3,4].map(i => <div key={i} className={`rounded-xl bg-muted animate-pulse ${isCarousel ? 'flex-shrink-0 h-72' : 'h-72'}`} style={isCarousel ? { width: carouselCardWidth } : undefined} />)}
              </div>
            ) : listingsError ? (
              <div className="text-center py-10 text-muted-foreground">
                <p className="text-sm">Impossible de charger les annonces.</p>
              </div>
            ) : listings && listings.items.length > 0 ? (
              isCarousel ? (
                <div className="overflow-hidden">
                  <div
                    ref={carouselRef}
                    className="flex gap-4 overflow-x-auto focus:outline-none"
                    style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' } as React.CSSProperties}
                    tabIndex={0}
                    onMouseEnter={() => { carouselPaused.current = true; }}
                    onMouseLeave={() => { carouselPaused.current = false; }}
                    onTouchStart={() => { carouselPaused.current = true; }}
                    onTouchEnd={() => { setTimeout(() => { carouselPaused.current = false; }, 2000); }}
                    onKeyDown={e => {
                      const el = carouselRef.current;
                      if (!el) return;
                      const step = ((el.firstElementChild as HTMLElement)?.offsetWidth ?? 0) + 16;
                      if (e.key === 'ArrowRight') { e.preventDefault(); carouselCardIndex.current = Math.min(carouselCardIndex.current + 1, carouselItemCount.current - 1); el.scrollTo({ left: carouselCardIndex.current * step, behavior: 'smooth' }); }
                      if (e.key === 'ArrowLeft')  { e.preventDefault(); carouselCardIndex.current = Math.max(carouselCardIndex.current - 1, 0); el.scrollTo({ left: carouselCardIndex.current * step, behavior: 'smooth' }); }
                    }}
                  >
                    {loopedListings.map((listing, idx) => (
                      <div key={`${listing.id}-${idx}`} className="flex-shrink-0 pb-3" style={{ width: carouselCardWidth }}>
                        <ListingCard listing={listing} accentColor={brandCta} accentRadius={brandCtaRadius} accentTextColor={brandCtaTextColor} accentKind={brandCtaKind} accentHover={brandCtaHover} cardRadius={_cardRad} fromDealerId={dealerId} fromDealerSlug={d.slug} />
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <>
                  {(() => {
                    let allItems: any[] = listings.items;
                    if (annoncesShowBy === 'tag' && annoncesShowTag) {
                      allItems = allItems.filter((l: any) => l.storefrontTag === annoncesShowTag);
                    } else if (annoncesShowBy === 'random') {
                      allItems = [...allItems].sort(() => Math.random() - 0.5);
                    }
                    const availableMakes = [...new Set(allItems.map((l: any) => l.make).filter(Boolean))].sort() as string[];
                    if (filterMake) {
                      allItems = allItems.filter((l: any) => l.make === filterMake);
                    }
                    if (annoncesSearch.trim()) {
                      const _q = annoncesSearch.toLowerCase();
                      allItems = allItems.filter((l: any) => (l.title ?? '').toLowerCase().includes(_q) || (l.make ?? '').toLowerCase().includes(_q) || (l.model ?? '').toLowerCase().includes(_q));
                    }
                    if (annoncesSort === 'price_asc') allItems = [...allItems].sort((a, b) => (a.price ?? 0) - (b.price ?? 0));
                    else if (annoncesSort === 'price_desc') allItems = [...allItems].sort((a, b) => (b.price ?? 0) - (a.price ?? 0));
                    const pageSize  = listingsLimit ?? allItems.length; // null = show all on one page
                    const totalPages = pageSize > 0 ? Math.ceil(allItems.length / pageSize) : 1;
                    const safePage  = Math.min(annoncesPage, Math.max(0, totalPages - 1));
                    const pageItems = allItems.slice(safePage * pageSize, (safePage + 1) * pageSize);
                    const showAnnoncesSearch = (listings?.items?.length ?? 0) > 4;
                    return (
                      <>
                        {showAnnoncesSearch && (
                          <div className="flex items-center gap-3 mb-4 flex-wrap">
                            <div className="relative flex-1 min-w-[180px] max-w-sm">
                              <input type="text" value={annoncesSearch} onChange={e => { setAnnoncesSearch(e.target.value); setAnnoncesPage(0); }}
                                placeholder="Rechercher une annonce\u2026"
                                className="w-full pl-9 pr-3 py-2 text-sm border border-border rounded-xl bg-background focus:outline-none focus:ring-2 focus:ring-accent/50" />
                              <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
                            </div>
                            <select value={annoncesSort} onChange={e => { setAnnoncesSort(e.target.value as any); setAnnoncesPage(0); }}
                              className="text-sm border border-border rounded-xl px-3 py-2 bg-background focus:outline-none cursor-pointer">
                              <option value="newest">Plus récents</option>
                              <option value="price_asc">Prix croissant</option>
                              <option value="price_desc">Prix décroissant</option>
                            </select>
                          </div>
                        )}
                        {availableMakes.length > 1 && (
                          <div className="flex items-center gap-2 mb-4 flex-wrap">
                            <button
                              type="button"
                              onClick={() => { setFilterMake(''); setAnnoncesPage(0); }}
                              className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors focus:outline-none ${filterMake === '' ? 'bg-foreground text-background border-foreground' : 'border-border text-muted-foreground hover:border-foreground/40 hover:text-foreground'}`}
                            >
                              Toutes
                            </button>
                            {availableMakes.map(make => (
                              <button
                                key={make}
                                type="button"
                                onClick={() => { setFilterMake(make === filterMake ? '' : make); setAnnoncesPage(0); }}
                                className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors focus:outline-none ${filterMake === make ? 'bg-foreground text-background border-foreground' : 'border-border text-muted-foreground hover:border-foreground/40 hover:text-foreground'}`}
                              >
                                {make}
                              </button>
                            ))}
                          </div>
                        )}
                        {/* À la une — featured + dealer-pinned listings strip */}
                        {(() => {
                          const pinnedIds: number[] = (() => { try { return Array.isArray(JSON.parse(d.displayOptions ?? '{}').pinnedListingIds) ? JSON.parse(d.displayOptions!).pinnedListingIds : []; } catch { return []; } })();
                          const featured = listings.items.filter(l => l.isFeatured || pinnedIds.includes(l.id));
                          if (!featured.length) return null;
                          return (
                            <div className="mb-6">
                              <p className="text-xs font-bold uppercase tracking-widest text-amber-500 mb-3 flex items-center gap-1.5">
                                <Star className="w-3.5 h-3.5 fill-amber-400" />À la une
                              </p>
                              <div className="flex gap-4 overflow-x-auto pb-1" style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' } as React.CSSProperties}>
                                {featured.map(listing => (
                                  <div key={listing.id} className="flex-shrink-0 w-64">
                                    <ListingCard listing={listing} accentColor={brandCta} accentRadius={brandCtaRadius} accentTextColor={brandCtaTextColor} accentKind={brandCtaKind} accentHover={brandCtaHover} cardRadius={_cardRad} fromDealerId={dealerId} fromDealerSlug={d.slug} />
                                  </div>
                                ))}
                              </div>
                              <hr className="mt-4 border-border/60" />
                            </div>
                          );
                        })()}
                        <div className={listingsGridClass}>
                          {pageItems.map(listing => <ListingCard key={listing.id} listing={listing} accentColor={brandCta} accentRadius={brandCtaRadius} accentTextColor={brandCtaTextColor} accentKind={brandCtaKind} accentHover={brandCtaHover} cardRadius={_cardRad} fromDealerId={dealerId} fromDealerSlug={d.slug} />)}
                        </div>
                        {totalPages > 1 && (
                          <div className="mt-6 flex items-center justify-center gap-3">
                            <button
                              onClick={() => setAnnoncesPage(p => Math.max(0, p - 1))}
                              disabled={safePage === 0}
                              className="flex items-center gap-1.5 px-4 py-2 rounded-xl border border-border text-sm font-medium text-muted-foreground hover:text-foreground hover:border-foreground/30 transition-colors disabled:opacity-40 disabled:cursor-not-allowed focus:outline-none"
                              style={brandPrimary && safePage > 0 ? { borderColor: brandPrimary + '60', color: brandPrimary } : undefined}
                            >
                              <ChevronLeft className="w-4 h-4" /> Précédent
                            </button>
                            <span className="text-sm text-muted-foreground tabular-nums">
                              {safePage + 1} / {totalPages}
                            </span>
                            <button
                              onClick={() => setAnnoncesPage(p => Math.min(totalPages - 1, p + 1))}
                              disabled={safePage === totalPages - 1}
                              className="flex items-center gap-1.5 px-4 py-2 rounded-xl border border-border text-sm font-medium text-muted-foreground hover:text-foreground hover:border-foreground/30 transition-colors disabled:opacity-40 disabled:cursor-not-allowed focus:outline-none"
                              style={brandPrimary && safePage < totalPages - 1 ? { borderColor: brandPrimary + '60', color: brandPrimary } : undefined}
                            >
                              Suivant <ChevronRight className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </>
                    );
                  })()}
                </>
              )
            ) : (
              <div className="text-center py-20 text-muted-foreground">
                <Car className="w-10 h-10 mx-auto mb-3 opacity-30" />
                <p className="text-sm italic">Aucune annonce active pour le moment.</p>
              </div>
            )}
            {/* Voir tout */}
            {(listings?.items?.length ?? 0) > 0 && (
              <div className="flex flex-col sm:flex-row items-center justify-center gap-3 mt-4">
                {(() => {
                  const _hCls = brandCtaHover === 'lift' ? 'hover:-translate-y-0.5 hover:shadow-lg transition-all duration-200' : brandCtaHover === 'grow' ? 'hover:scale-105 transition-transform duration-200' : 'transition-colors';
                  if (brandCta && brandCtaKind === 'ghost') return (
                    <button type="button" onClick={() => setTab('vehicules')} className={`flex items-center gap-2 px-5 py-2.5 text-sm font-medium bg-transparent border-none focus:outline-none cursor-pointer ${_hCls}`} style={{ color: brandCta }}>
                      Voir tout le catalogue <span className="leading-none">→</span>
                    </button>
                  );
                  if (brandCta && brandCtaKind === 'modern') return (
                    <button type="button" onClick={() => setTab('vehicules')} className={`flex items-center gap-2 px-5 py-2.5 text-sm font-medium border-2 bg-transparent focus:outline-none cursor-pointer ${_hCls}`} style={{ color: brandCta, borderColor: brandCta, borderRadius: '9999px' }}>
                      Voir tout le catalogue <span className="w-4 h-4 rounded-full border border-current flex items-center justify-center text-[10px] flex-shrink-0">↗</span>
                    </button>
                  );
                  if (brandCta) return (
                    <button type="button" onClick={() => setTab('vehicules')} className={`flex items-center gap-2 px-5 py-2.5 text-sm font-medium border-none focus:outline-none cursor-pointer ${_hCls}`} style={{ backgroundColor: brandCta, color: brandCtaTextColor, borderRadius: brandCtaRadius }}>
                      Voir tout le catalogue <ChevronRight className="w-4 h-4" />
                    </button>
                  );
                  return (
                    <button type="button" onClick={() => setTab('vehicules')} className={`flex items-center gap-2 px-5 py-2.5 rounded-xl border border-border text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-colors focus:outline-none`} style={brandPrimary ? { borderColor: brandPrimary + '60', color: brandPrimary } : undefined}>
                      Voir tout le catalogue <ChevronRight className="w-4 h-4" />
                    </button>
                  );
                })()}
                <a
                  href={`/listings?sellerId=${d.userId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors focus:outline-none"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Voir sur AutoMoto
                </a>
              </div>
            )}
          </>
        )}

        {/* Nos véhicules — full catalogue with filters */}
        {tab === 'vehicules' && (() => {
          let allItems = (listings?.items ?? []) as any[];
          // Apply storefront show-by setting
          if (vehiculeShowBy === 'tag' && vehiculeShowTag) {
            allItems = allItems.filter((l: any) => l.storefrontTag === vehiculeShowTag);
          } else if (vehiculeShowBy === 'random') {
            allItems = [...allItems].sort(() => Math.random() - 0.5);
          }

          // ── Derive available filter options from stock only ──
          const makes       = [...new Set(allItems.map((l:any) => l.make).filter(Boolean))].sort() as string[];
          const years       = [...new Set(allItems.map((l:any) => l.year).filter(Boolean))].sort((a:any,b:any) => b - a) as number[];
          const stockTypes  = [...new Set(allItems.map((l:any) => l.vehicleType).filter(Boolean))].sort() as string[];
          const stockFuels  = [...new Set(allItems.map((l:any) => l.fuelType).filter(Boolean))].sort() as string[];
          // 'ev' appears as vehicleType, not fuelType — surface it in engine options too
          const engineOptions: string[] = [
            ...stockFuels,
            ...(stockTypes.includes('ev') && !stockFuels.includes('ev') ? ['ev'] : []),
          ];
          const gearboxOptions: string[] = [...new Set(allItems.map((l:any) => l.gearbox).filter(Boolean))].sort() as string[];

          const maxStock = allItems.reduce((m:number, l:any) => Math.max(m, l.price ?? 0), 0);
          const budgetBuckets: { label: string; value: string }[] = [];
          if (maxStock > 0) {
            [500000, 1000000, 2000000, 5000000, 10000000, 20000000, 50000000, 100000000]
              .filter(t => t <= maxStock * 1.1)
              .forEach(t => budgetBuckets.push({ label: `< ${(t/1000000).toLocaleString('fr-FR')} M`, value: String(t) }));
          }

          const VEH_LABELS: Record<string,string> = { car:'Voiture', van:'Van / Camion', motorbike:'Moto', motorcycle:'Moto', ev:'Électrique', truck:'Camion', pickup:'Pickup', minivan:'Minivan' };
          const ENGINE_LABELS: Record<string,string> = { essence:'Essence', diesel:'Diesel', hybride:'Hybride', gpl:'GPL', ev:'Électrique' };

          // ── Apply filters ──
          const filtered = allItems.filter((l:any) => {
            if (vehSearch.trim()) {
              const q = vehSearch.toLowerCase();
              if (!((l.title ?? '').toLowerCase().includes(q) || (l.make ?? '').toLowerCase().includes(q) || (l.model ?? '').toLowerCase().includes(q))) return false;
            }
            if (vehMake && l.make !== vehMake) return false;
            if (vehType && l.vehicleType !== vehType) return false;
            if (vehEngine) {
              if (vehEngine === 'ev') { if (l.vehicleType !== 'ev') return false; }
              else                    { if (l.fuelType !== vehEngine) return false; }
            }
            if (vehGearbox && l.gearbox !== vehGearbox) return false;
            if (vehCondition && l.condition !== vehCondition) return false;
            if ((vehFirstOwner as boolean) && !l.firstOwner)  return false;
            if ((vehWarranty   as boolean) && !l.hasWarranty) return false;
            if (vehYear     && String(l.year) !== vehYear) return false;
            if (vehMinPrice && l.price < Number(vehMinPrice)) return false;
            if (vehMaxPrice && l.price > Number(vehMaxPrice)) return false;
            if (vehMaxKm && (l.mileage ?? 999999) > Number(vehMaxKm)) return false;
            return true;
          });
          const clearAll = () => { setVehMake(''); setVehType(''); setVehEngine(''); setVehGearbox(''); setVehCondition(''); setVehYear(''); setVehMinPrice(''); setVehMaxPrice(''); setVehSort(''); setVehSearch(''); setVehMaxKm(''); setVehFirstOwner(false); setVehWarranty(false); };
          const hasFilters = !!(vehMake || vehType || vehEngine || vehGearbox || vehCondition || vehYear || vehMinPrice || vehMaxPrice || vehSort || vehSearch.trim() || vehMaxKm || vehFirstOwner || vehWarranty);
          // Apply sort
          const sortedFiltered = [...filtered].sort((a: any, b: any) => {
            if (vehSort === 'price_asc')  return (a.price ?? 0) - (b.price ?? 0);
            if (vehSort === 'price_desc') return (b.price ?? 0) - (a.price ?? 0);
            if (vehSort === 'year_desc')  return (b.year  ?? 0) - (a.year  ?? 0);
            if (vehSort === 'year_asc')   return (a.year  ?? 0) - (b.year  ?? 0);
            return 0; // default: server order
          });
          const displayItems = vehSort ? sortedFiltered : filtered;

          const chipClass = (active: boolean) =>
            `h-8 px-3 rounded-lg border text-xs font-medium transition-colors focus:outline-none ${
              active ? 'bg-accent text-accent-foreground border-accent' : 'border-border text-muted-foreground hover:bg-muted'
            }`;

          return (
            <div className="space-y-6">
              {/* Filter bar */}
              {allItems.length > 0 && (
                <div className="bg-card border border-border rounded-2xl px-4 py-3 flex flex-wrap gap-2 items-center">
                  <span className="flex items-center gap-1.5 text-xs text-muted-foreground font-medium shrink-0">
                    <SlidersHorizontal className="w-3.5 h-3.5" /> Filtrer
                  </span>

                  {/* Make */}
                  {makes.length > 1 && (
                    <select value={vehMake} onChange={e => setVehMake(e.target.value)}
                      className="h-8 px-2.5 rounded-lg border border-border bg-background text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring">
                      <option value="">Toutes marques</option>
                      {makes.map(m => <option key={m} value={m}>{m}</option>)}
                    </select>
                  )}

                  {/* Vehicle type chips */}
                  {stockTypes.filter(t => t !== 'ev').length > 1 && stockTypes.filter(t => t !== 'ev').map(t => (
                    <button key={t} type="button" onClick={() => setVehType(vehType === t ? '' : t)} className={chipClass(vehType === t)}>
                      {VEH_LABELS[t] ?? t}
                    </button>
                  ))}

                  {/* Engine / motorisation chips */}
                  {engineOptions.length > 1 && engineOptions.map(e => (
                    <button key={e} type="button" onClick={() => setVehEngine(vehEngine === e ? '' : e)} className={chipClass(vehEngine === e)}>
                      {ENGINE_LABELS[e] ?? e}
                    </button>
                  ))}

                  {/* Gearbox chips */}
                  {gearboxOptions.length > 1 && gearboxOptions.map(g => (
                    <button key={g} type="button" onClick={() => setVehGearbox(vehGearbox === g ? '' : g)} className={chipClass(vehGearbox === g)}>
                      {g === 'automatic' ? 'Automatique' : g === 'manual' ? 'Manuelle' : g === 'semi-automatic' ? 'Semi-auto' : g}
                    </button>
                  ))}

                  {/* Condition chips (Neuf / Occasion) — only if both exist in stock */}
                  {(() => {
                    const hasNew  = allItems.some((l: any) => l.condition === 'new');
                    const hasUsed = allItems.some((l: any) => l.condition === 'used');
                    if (!hasNew || !hasUsed) return null;
                    return (
                      <>
                        <button type="button" onClick={() => setVehCondition(vehCondition === 'new'  ? '' : 'new')}  className={chipClass(vehCondition === 'new')}>Neuf</button>
                        <button type="button" onClick={() => setVehCondition(vehCondition === 'used' ? '' : 'used')} className={chipClass(vehCondition === 'used')}>Occasion</button>
                      </>
                    );
                  })()}

                  {/* Première main / Sous garantie chips */}
                  {allItems.some((l: any) => l.firstOwner) && (
                    <button type="button" onClick={() => setVehFirstOwner(v => !v)} className={chipClass(vehFirstOwner)}>Première main</button>
                  )}
                  {allItems.some((l: any) => l.hasWarranty) && (
                    <button type="button" onClick={() => setVehWarranty(v => !v)} className={chipClass(vehWarranty)}>Sous garantie</button>
                  )}

                  {/* Year */}
                  {years.length > 1 && (
                    <select value={vehYear} onChange={e => setVehYear(e.target.value)}
                      className="h-8 px-2.5 rounded-lg border border-border bg-background text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring">
                      <option value="">Toutes années</option>
                      {years.map(y => <option key={y} value={String(y)}>{y}</option>)}
                    </select>
                  )}

                  {/* Budget */}
                  {budgetBuckets.length > 0 && (
                    <select value={vehMinPrice} onChange={e => setVehMinPrice(e.target.value)}
                      className="h-8 px-2.5 rounded-lg border border-border bg-background text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring">
                      <option value="">Prix min</option>
                      {budgetBuckets.map(b => <option key={b.value} value={b.value}>{b.label}</option>)}
                    </select>
                  )}
                  {budgetBuckets.length > 0 && (
                    <select value={vehMaxPrice} onChange={e => setVehMaxPrice(e.target.value)}
                      className="h-8 px-2.5 rounded-lg border border-border bg-background text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring">
                      <option value="">Prix max</option>
                      {budgetBuckets.map(b => <option key={b.value} value={b.value}>{b.label}</option>)}
                    </select>
                  )}

                  {/* Km max */}
                  <select value={vehMaxKm} onChange={e => setVehMaxKm(e.target.value)}
                    className="h-8 px-2.5 rounded-lg border border-border bg-background text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring">
                    <option value="">Tous km</option>
                    <option value="30000">&lt; 30 000 km</option>
                    <option value="60000">&lt; 60 000 km</option>
                    <option value="100000">&lt; 100 000 km</option>
                    <option value="150000">&lt; 150 000 km</option>
                    <option value="200000">&lt; 200 000 km</option>
                  </select>

                  {/* Sort */}
                  <select value={vehSort} onChange={e => setVehSort(e.target.value)}
                    className="h-8 px-2.5 rounded-lg border border-border bg-background text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring ml-auto">
                    <option value="">Trier par</option>
                    <option value="price_asc">Prix croissant</option>
                    <option value="price_desc">Prix décroissant</option>
                    <option value="year_desc">Plus récent</option>
                    <option value="year_asc">Plus ancien</option>
                  </select>

                  {hasFilters && (
                    <button type="button" onClick={clearAll}
                      className="h-8 px-2.5 rounded-lg border border-border text-xs text-muted-foreground hover:bg-muted flex items-center gap-1 transition-colors focus:outline-none">
                      <X className="w-3 h-3" /> Effacer
                    </button>
                  )}
                  <div className="relative">
                    <input type="text" value={vehSearch} onChange={e => setVehSearch(e.target.value)}
                      placeholder="Titre, marque…"
                      className="h-8 pl-7 pr-3 text-xs border border-border rounded-lg bg-background focus:outline-none focus:ring-1 focus:ring-accent/40 w-36" />
                    <svg className="absolute left-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
                    {vehSearch && <button type="button" onClick={() => setVehSearch('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"><X className="w-3 h-3"/></button>}
                  </div>
                  <span className="text-xs text-muted-foreground">{displayItems.length} véhicule{displayItems.length !== 1 ? 's' : ''}</span>
                  <div className="flex items-center border border-border rounded-lg overflow-hidden h-8 ml-1">
                    <button type="button" onClick={() => setVehView('grid')}
                      className={`px-2 h-full flex items-center transition-colors ${vehView === 'grid' ? 'bg-accent text-accent-foreground' : 'bg-background text-muted-foreground hover:bg-muted'}`}
                      title="Vue grille"><LayoutGrid className="w-3.5 h-3.5" /></button>
                    <button type="button" onClick={() => setVehView('list')}
                      className={`px-2 h-full flex items-center border-l border-border transition-colors ${vehView === 'list' ? 'bg-accent text-accent-foreground' : 'bg-background text-muted-foreground hover:bg-muted'}`}
                      title="Vue liste"><List className="w-3.5 h-3.5" /></button>
                  </div>
                </div>
              )}

              {/* Grid */}
              {listingsLoading ? (
                <div className={vehiculesGridClass}>
                  {[1,2,3,4,5,6].map(i => <div key={i} className="h-72 rounded-xl bg-muted animate-pulse" />)}
                </div>
              ) : listingsError ? (
                <div className="text-center py-10 text-muted-foreground text-sm">Impossible de charger les annonces.</div>
              ) : displayItems.length > 0 ? (
                (() => {
                  const pageSize   = vehiculesLimit ?? displayItems.length;
                  const totalPages = Math.ceil(displayItems.length / pageSize);
                  const safePage   = Math.min(vehPage, totalPages - 1);
                  const pageItems  = displayItems.slice(safePage * pageSize, (safePage + 1) * pageSize);
                  return (
                    <>
                      {vehView === 'list' ? (
                        <div className="space-y-3">
                          {pageItems.map((listing: any) => (
                            <div key={listing.id} className="bg-card border border-border rounded-xl overflow-hidden hover:border-primary/30 transition-colors cursor-pointer flex gap-3 p-3"
                              onClick={() => { const slug = listing.dealer?.slug ?? listing.dealerId ?? dealerId; setLocation(`/dealers/${slug}/annonces/${listing.id}?vitrine`); }}>
                              {listing.images?.[0]
                                ? <img src={`/api/objects/${listing.images[0]}`} alt={listing.title} className="w-24 h-20 object-cover rounded-lg flex-shrink-0" loading="lazy" />
                                : <div className="w-24 h-20 rounded-lg bg-muted flex items-center justify-center flex-shrink-0"><Car className="w-8 h-8 text-muted-foreground/40" /></div>
                              }
                              <div className="flex-1 min-w-0">
                                <p className="font-semibold text-sm leading-snug line-clamp-1">{listing.title || `${listing.make} ${listing.model}`}</p>
                                <p className="text-xs text-muted-foreground mt-0.5">{listing.year} · {listing.mileage ? listing.mileage.toLocaleString('fr-FR') + ' km' : 'Km N/A'} · {listing.location}</p>
                                <p className="text-sm font-bold mt-1" style={{ color: brandCta ?? undefined }}>{listing.price?.toLocaleString('fr-FR')} FCFA</p>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                      <div className={vehiculesGridClass}>
                        {pageItems.map((listing: any) => (
                          <ListingCard key={listing.id} listing={listing} accentColor={brandCta} accentRadius={brandCtaRadius} accentTextColor={brandCtaTextColor} accentKind={brandCtaKind} accentHover={brandCtaHover} cardRadius={_cardRad} fromDealerId={dealerId} fromDealerSlug={d.slug} />
                        ))}
                      </div>
                      )}
                      {totalPages > 1 && (
                        <div className="flex items-center justify-center gap-3 mt-6">
                          <button
                            type="button"
                            onClick={() => setVehPage(p => Math.max(0, p - 1))}
                            disabled={safePage === 0}
                            className="flex items-center gap-1.5 px-4 py-2 rounded-xl border border-border text-sm font-medium text-muted-foreground hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed transition-colors focus:outline-none"
                          >
                            <ChevronLeft className="w-4 h-4" /> Précédent
                          </button>
                          <span className="text-xs text-muted-foreground tabular-nums">
                            {safePage + 1} / {totalPages}
                          </span>
                          <button
                            type="button"
                            onClick={() => setVehPage(p => Math.min(totalPages - 1, p + 1))}
                            disabled={safePage === totalPages - 1}
                            className="flex items-center gap-1.5 px-4 py-2 rounded-xl border border-border text-sm font-medium text-muted-foreground hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed transition-colors focus:outline-none"
                          >
                            Suivant <ChevronRight className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </>
                  );
                })()
              
              ) : (
                <div className="text-center py-20 text-muted-foreground">
                  <Car className="w-10 h-10 mx-auto mb-3 opacity-30" />
                  <p className="text-sm italic">
                    {hasFilters ? 'Aucun véhicule ne correspond à ces critères.' : 'Aucune annonce active pour le moment.'}
                  </p>
                  {hasFilters && (
                    <button
                      type="button"
                      onClick={clearAll}
                      className="mt-3 text-xs text-accent underline focus:outline-none"
                    >Effacer les filtres</button>
                  )}
                  {!hasFilters && (
                    <button
                      type="button"
                      onClick={() => setTab('contact')}
                      className="mt-4 text-xs px-4 py-2 rounded-lg bg-accent text-accent-foreground hover:bg-accent/90 transition-colors focus:outline-none"
                    >Contacter le concessionnaire</button>
                  )}
                </div>
              )}
              {/* External AutoMoto link at bottom of full catalogue */}
              {(listings?.items?.length ?? 0) > 0 && (
                <div className="flex justify-center mt-6 pt-4 border-t border-border/40">
                  <a
                    href={`/listings?sellerId=${d.userId}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Voir toutes les annonces sur AutoMoto
                  </a>
                </div>
              )}
            </div>
          );
        })()}

        {/* À propos */}
        {tab === 'apropos' && (
          <div className="space-y-8">
            {(() => {
              const hasDesc  = !!(disp.showDescription && d.description);
              const hasVideo = !!(disp.promoVideoUrl && disp.showPromoVideo !== false);
              const hasCards = !!(disp.infoCards && (disp.infoCards as any[]).length > 0);

              // Build card groups: consecutive sm/team-member → grid, lg/banner → individual, divider → separator
              const cardGroups: Array<{ kind: 'sm-grid'; cards: any[] } | { kind: 'team-grid'; cards: any[] } | { kind: 'faq-group'; cards: any[]; sectionTitle: string; sectionSubtitle: string; sectionTitleFont: string; sectionTitleSize: string; sectionTitleBold?: boolean; sectionTitleItalic?: boolean; sectionTitleCaps?: boolean; sectionTitleColor: string } | { kind: 'single'; card: any } | { kind: 'divider' }> = [];
              if (hasCards) {
                let ci = 0;
                const allCards: any[] = disp.infoCards as any[];
                while (ci < allCards.length) {
                  if (allCards[ci].size === 'divider') {
                    cardGroups.push({ kind: 'divider' }); ci++;
                  } else if (allCards[ci].size === 'sm') {
                    const grp: any[] = [];
                    while (ci < allCards.length && allCards[ci].size === 'sm') { grp.push(allCards[ci]); ci++; }
                    cardGroups.push({ kind: 'sm-grid', cards: grp });
                  } else if (allCards[ci].size === 'team-member') {
                    const grp: any[] = [];
                    while (ci < allCards.length && allCards[ci].size === 'team-member') { grp.push(allCards[ci]); ci++; }
                    cardGroups.push({ kind: 'team-grid', cards: grp });
                  } else if (allCards[ci].size === 'faq') {
                    const _startCard = allCards[ci];
                    const grp: any[] = [_startCard]; ci++;
                    while (ci < allCards.length && allCards[ci].size === 'faq' && !allCards[ci].sectionTitle?.trim()) { grp.push(allCards[ci]); ci++; }
                    cardGroups.push({ kind: 'faq-group', cards: grp, sectionTitle: _startCard.sectionTitle || '', sectionSubtitle: _startCard.sectionSubtitle || '', sectionTitleFont: _startCard.sectionTitleFont || '', sectionTitleSize: _startCard.sectionTitleSize || '', sectionTitleBold: _startCard.sectionTitleBold, sectionTitleItalic: _startCard.sectionTitleItalic, sectionTitleCaps: _startCard.sectionTitleCaps, sectionTitleColor: _startCard.sectionTitleColor || '' });
                  } else {
                    cardGroups.push({ kind: 'single', card: allCards[ci] }); ci++;
                  }
                }
              }

              // Shared YouTube embed helper
              const getYtEmbed = (rawUrl: string) => {
                try {
                  const u = new URL(rawUrl);
                  if ((u.hostname === 'www.youtube.com' || u.hostname === 'youtube.com') && u.pathname === '/watch') {
                    const id = u.searchParams.get('v'); if (id) return `https://www.youtube.com/embed/${id}`;
                  }
                  if (u.hostname === 'youtu.be') {
                    const id = u.pathname.slice(1).split('?')[0]; if (id) return `https://www.youtube.com/embed/${id}`;
                  }
                  if ((u.hostname === 'www.youtube.com' || u.hostname === 'youtube.com') && u.pathname.startsWith('/embed/')) return rawUrl;
                } catch {}
                return null;
              };

              // Split into sections at dividers for alternating section backgrounds
              const _aprSec: any[][] = [[]];
              for (const _g of cardGroups) {
                if (_g.kind === 'divider') _aprSec.push([]);
                else _aprSec[_aprSec.length - 1].push(_g);
              }
              const _renderAprGrp = (grp: any, gi: number): React.ReactNode => {
                if (grp.kind === 'sm-grid') {
                  type SmGroup = { h2: string | null; cards: any[] };
                  const smGroups: SmGroup[] = [];
                  for (const c of grp.cards as any[]) {
                    const h2 = (c.subtitle as string) || null;
                    if (h2 || smGroups.length === 0) smGroups.push({ h2, cards: [c] });
                    else smGroups[smGroups.length - 1].cards.push(c);
                  }
                  return (
                    <div key={gi} className="space-y-4">
                      {smGroups.map((group, gIdx) => (
                        <div key={gIdx} className="space-y-3">
                          {group.h2 && (
                            <h2 className={`text-xl tracking-wide ${h2AlignCls} ${group.cards[0]?.subtitleBold === false ? 'font-normal' : group.cards[0]?.subtitleBold === true ? 'font-bold' : h2BoldCls} ${group.cards[0]?.subtitleCaps !== false ? 'uppercase' : h2CapsCls}`} style={h2InlineStyle}>{group.h2}</h2>
                          )}
                          <div className={`grid gap-3 ${group.cards.length === 1 ? 'grid-cols-1 max-w-sm' : group.cards.length === 2 ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-3'}`}>
                            {group.cards.map((card: any, i: number) => (
                              <div key={i} className={`bg-card border border-border rounded-2xl p-4 flex items-start gap-3${card.shadow ? ' shadow-md' : ''}`} style={_cardRadStyle}>
                                <div className={`rounded-xl ${icoH2Cls}`} style={{ ...icoH2BoxStyle, marginTop: '0.125rem' }}>
                                  {renderWhyIcon(card.icon, icoH2IcnCls)}
                                </div>
                                <div className="min-w-0">
                                  {card.title && <h3 className={`leading-snug ${h3AlignCls} ${card.titleCaps ? 'uppercase tracking-wide' : ''}`} style={{ fontFamily: card.titleFont || undefined, fontStyle: (card as any).titleItalic ? 'italic' : undefined, ...(card.titleSize ? { fontSize: _gh2SzM[card.titleSize] ?? undefined } : {}), ...((card as any).titleBold === false ? { fontWeight: 400 } : (card as any).titleBold === true ? { fontWeight: 700 } : {}) }}>{card.title}</h3>}
                                  {card.text && <p className={`${card.textSize ? `text-${card.textSize}` : ''} text-muted-foreground mt-0.5 leading-relaxed line-clamp-2`} style={{ fontFamily: card.textFont || undefined }}>{card.text}</p>}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                }
                if (grp.kind === 'team-grid') {
                  return (
                    <div key={gi} className={`grid gap-4 ${grp.cards.length === 1 ? 'grid-cols-1 max-w-xs' : grp.cards.length <= 3 ? `grid-cols-2 sm:grid-cols-${Math.min(grp.cards.length, 3)}` : 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4'}`}>
                      {(grp.cards as any[]).map((c: any, i: number) => {
                        const nm = c.title || '';
                        const ini = nm ? nm.split(' ').map((w: string) => w[0]).join('').slice(0, 2).toUpperCase() : '?';
                        return (
                          <div key={i} className={`bg-card border border-border p-5 flex flex-col items-center gap-2.5 text-center min-h-[190px] justify-start${c.shadow ? ' shadow-md' : ''}`} style={_cardRadStyle}>
                            <div className={`w-20 h-20 rounded-full overflow-hidden flex-shrink-0 flex items-center justify-center text-xl font-bold text-white ${icoH2Cls}`} style={c.image ? undefined : _icoColorSt}>
                              {c.image
                                ? <img src={c.image} alt={nm} className="w-full h-full object-cover" />
                                : ini}
                            </div>
                            {nm && <p className={`text-sm font-semibold leading-tight ${c.titleCaps ? 'uppercase tracking-wide' : ''}`} style={{ fontFamily: c.titleFont || undefined, fontStyle: (c as any).titleItalic ? 'italic' : undefined }}>{nm}</p>}
                            {c.subtitle && <p className="text-xs text-muted-foreground leading-snug -mt-1">{c.subtitle}</p>}
                            {c.text && <p className="text-xs text-muted-foreground leading-relaxed">{c.text}</p>}
                          </div>
                        );
                      })}
                    </div>
                  );
                }
                if (grp.kind === 'faq-group') {
                  const _fszM: Record<string,string> = { xs:'0.75rem', sm:'0.875rem', base:'1rem', lg:'1.125rem', xl:'1.25rem', '2xl':'1.5rem', '3xl':'1.875rem' };
                  const _fgBold   = (disp as any).h2Bold !== false;
                  const _fgItalic = !!(disp as any).h2Italic;
                  const _fgCaps   = !!(disp as any).h2Caps;
                  const _fgSize   = ((disp as any).h2Size || (disp as any).globalTitleSize || '') as string;
                  const _fgColor  = ((disp as any).h2Color || (disp as any).globalTitleColor || '') as string;
                  const _fgFont   = ((disp as any).globalFontFamily || '') as string;
                  const _feBold   = grp.sectionTitleBold   !== undefined ? grp.sectionTitleBold   : _fgBold;
                  const _feItalic = grp.sectionTitleItalic !== undefined ? grp.sectionTitleItalic : _fgItalic;
                  const _feCaps   = grp.sectionTitleCaps   !== undefined ? grp.sectionTitleCaps   : _fgCaps;
                  const _feSize   = grp.sectionTitleSize   || _fgSize;
                  const _feFont   = grp.sectionTitleFont   || _fgFont;
                  const _feColor  = grp.sectionTitleColor  || _fgColor;
                  const _fSecHSt: React.CSSProperties = {
                    fontFamily: _feFont || undefined,
                    fontSize: _feSize ? (_fszM[_feSize] ?? undefined) : undefined,
                    fontWeight: _feBold ? 700 : 400,
                    fontStyle: _feItalic ? 'italic' : undefined,
                    textTransform: _feCaps ? 'uppercase' : undefined,
                    color: _feColor || undefined,
                  };
                  return (
                    <div key={gi}>
                      {grp.sectionTitle && (
                        <div className={`mb-4 ${h2AlignCls}`}>
                          <h2 className={`font-bold tracking-tight ${h2AlignCls}`} style={_fSecHSt}>{grp.sectionTitle}</h2>
                          {grp.sectionSubtitle && <p className="mt-1.5 text-sm text-foreground/60">{grp.sectionSubtitle}</p>}
                        </div>
                      )}
                      <div className={`border border-border overflow-hidden divide-y divide-border${(grp.cards as any[]).some((c: any) => c.shadow) ? ' shadow-md' : ''}`} style={_cardRadStyle}>
                        {(grp.cards as any[]).map((c: any, i: number) => (
                          <details key={i} className="group">
                            <summary className="flex items-center justify-between gap-3 px-5 py-4 cursor-pointer list-none select-none hover:opacity-90 transition-opacity"
                              style={{ backgroundColor: c.bgColor || undefined, color: c.faqTextColor || undefined }}>
                              <span className={`text-sm font-semibold leading-snug ${c.titleCaps ? 'uppercase tracking-wide' : ''}`} style={{ fontFamily: c.titleFont || undefined, fontStyle: (c as any).titleItalic ? 'italic' : undefined }}>{c.title || 'Question'}</span>
                              <ChevronDown className="w-4 h-4 flex-shrink-0 transition-transform group-open:rotate-180" style={{ color: c.faqTextColor || undefined }} />
                            </summary>
                            {c.text && <div className="px-5 pb-4 pt-2 text-sm leading-relaxed bg-white border-t border-gray-300 text-foreground/80"
                              style={{ fontFamily: c.textFont || undefined }}>{c.text}</div>}
                          </details>
                        ))}
                      </div>
                    </div>
                  );
                }
                const card = grp.card;
                if (card.size === 'vertical-lg' || card.size === 'vertical-md') {
                  const imgH = card.size === 'vertical-lg' ? 320 : 200;
                  return (
                    <div key={gi}>
                      {card.title && <h2 className={`text-xl mb-4 tracking-wide ${h2AlignCls} ${card.titleCaps !== false ? 'uppercase' : ''}`} style={{ fontFamily: card.titleFont || _gh2Font || undefined, fontStyle: (card as any).titleItalic ? 'italic' : (_gh2Italic ? 'italic' : undefined), fontSize: card.titleSize ? (_gh2SzM[card.titleSize] ?? undefined) : (_gh2Size ? (_gh2SzM[_gh2Size] ?? undefined) : undefined), fontWeight: (card as any).titleBold === false ? 400 : (card as any).titleBold === true ? 700 : (_gh2Bold === false ? 400 : 700), color: _gh2Color || undefined }}>{card.title}</h2>}
                      <div className={`bg-card border border-border rounded-2xl overflow-hidden${card.shadow ? ' shadow-md' : ''}`} style={_cardRadStyle}>
                        {card.image && <div className="relative w-full" style={{ height: imgH }}><img src={card.image} alt="" className="absolute inset-0 w-full h-full object-cover" /></div>}
                        <div className="flex flex-col justify-center p-6">
                          {card.subtitle && <h3 className={`text-lg mb-3 tracking-wide ${h3AlignCls} ${card.subtitleCaps ? 'uppercase' : ''}`} style={{ fontFamily: (card as any).subtitleFont || undefined, fontStyle: (card as any).subtitleItalic ? 'italic' : undefined, ...((card as any).subtitleBold === false ? { fontWeight: 400 } : (card as any).subtitleBold === true ? { fontWeight: 700 } : {}) }}>{card.subtitleIcon && <span className={`mr-1.5 align-middle relative -top-px ${icoH3Cls}`} style={icoH3BoxStyle}>{renderWhyIcon(card.subtitleIcon, icoH3IcnCls)}</span>}{card.subtitle}</h3>}
                          {card.text && <p className={`${card.textSize ? `text-${card.textSize}` : ''} text-muted-foreground leading-relaxed`} style={{ fontFamily: card.textFont || undefined }}>{card.text}</p>}
                          {card.cta && card.ctaUrl && <div className={`mt-4 flex ${{ center: 'justify-center', right: 'justify-end' }[(card as any).ctaAlign as string] ?? 'justify-start'}`}><a href={card.ctaUrl} data-dealer-cta {...(/^https?:\/\//.test(card.ctaUrl) ? { target: '_blank', rel: 'noopener noreferrer' } : {})} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors">{card.cta}</a></div>}
                        </div>
                      </div>
                    </div>
                  );
                }
                if (card.size === 'banner-md') {
                  return (
                    <div key={gi}>
                      {card.title && <h2 className={`text-xl mb-4 tracking-wide ${h2AlignCls} ${card.titleCaps !== false ? 'uppercase' : ''}`} style={{ fontFamily: card.titleFont || _gh2Font || undefined, fontStyle: (card as any).titleItalic ? 'italic' : (_gh2Italic ? 'italic' : undefined), fontSize: card.titleSize ? (_gh2SzM[card.titleSize] ?? undefined) : (_gh2Size ? (_gh2SzM[_gh2Size] ?? undefined) : undefined), fontWeight: (card as any).titleBold === false ? 400 : (card as any).titleBold === true ? 700 : (_gh2Bold === false ? 400 : 700), color: _gh2Color || undefined }}>{card.title}</h2>}
                      <div className={`bg-card border border-border rounded-2xl overflow-hidden flex${card.shadow ? ' shadow-md' : ''}`} style={{ minHeight: '280px', ..._cardRadStyle }}>
                        {card.image && (<div className="w-2/5 flex-shrink-0 relative"><img src={card.image} alt="" className="absolute inset-0 w-full h-full object-cover" /></div>)}
                        <div className={`flex flex-col justify-center p-6 ${card.image ? 'w-3/5' : 'w-full'}`}>
                          {card.subtitle && <h3 className={`text-lg mb-3 tracking-wide ${h3AlignCls} ${card.subtitleCaps ? 'uppercase' : ''}`} style={{ fontFamily: (card as any).subtitleFont || undefined, fontStyle: (card as any).subtitleItalic ? 'italic' : undefined, ...((card as any).subtitleBold === false ? { fontWeight: 400 } : (card as any).subtitleBold === true ? { fontWeight: 700 } : {}) }}>{card.subtitleIcon && <span className={`mr-1.5 align-middle relative -top-px ${icoH3Cls}`} style={icoH3BoxStyle}>{renderWhyIcon(card.subtitleIcon, icoH3IcnCls)}</span>}{card.subtitle}</h3>}
                          {card.text && <p className={`${card.textSize ? `text-${card.textSize}` : ''} text-muted-foreground leading-relaxed`} style={{ fontFamily: card.textFont || undefined }}>{card.text}</p>}
                          {card.cta && card.ctaUrl && <div className={`mt-4 flex ${{ center: 'justify-center', right: 'justify-end' }[(card as any).ctaAlign as string] ?? 'justify-start'}`}><a href={card.ctaUrl} data-dealer-cta {...(/^https?:\/\//.test(card.ctaUrl) ? { target: '_blank', rel: 'noopener noreferrer' } : {})} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors">{card.cta}</a></div>}
                        </div>
                      </div>
                    </div>
                  );
                }
                if (card.size === 'banner') {
                  return (
                    <div key={gi}>
                      {card.title && <h2 className={`text-xl mb-4 tracking-wide ${h2AlignCls} ${card.titleCaps !== false ? 'uppercase' : ''}`} style={{ fontFamily: card.titleFont || _gh2Font || undefined, fontStyle: (card as any).titleItalic ? 'italic' : (_gh2Italic ? 'italic' : undefined), fontSize: card.titleSize ? (_gh2SzM[card.titleSize] ?? undefined) : (_gh2Size ? (_gh2SzM[_gh2Size] ?? undefined) : undefined), fontWeight: (card as any).titleBold === false ? 400 : (card as any).titleBold === true ? 700 : (_gh2Bold === false ? 400 : 700), color: _gh2Color || undefined }}>{card.title}</h2>}
                      <div className={`bg-card border border-border overflow-hidden flex${card.shadow ? ' shadow-md' : ''}`} style={{ minHeight: '520px', ..._cardRadStyle }}>
                        {card.image && (<div className="w-1/2 flex-shrink-0 relative"><img src={card.image} alt="" className="absolute inset-0 w-full h-full object-cover" /></div>)}
                        <div className={`flex flex-col justify-center p-6 ${card.image ? 'w-1/2' : 'w-full'}`}>
                          {card.subtitle && <h3 className={`text-lg mb-3 tracking-wide ${h3AlignCls} ${card.subtitleCaps ? 'uppercase' : ''}`} style={{ fontFamily: (card as any).subtitleFont || undefined, fontStyle: (card as any).subtitleItalic ? 'italic' : undefined, ...((card as any).subtitleBold === false ? { fontWeight: 400 } : (card as any).subtitleBold === true ? { fontWeight: 700 } : {}) }}>{card.subtitleIcon && <span className={`mr-1.5 align-middle relative -top-px ${icoH3Cls}`} style={icoH3BoxStyle}>{renderWhyIcon(card.subtitleIcon, icoH3IcnCls)}</span>}{card.subtitle}</h3>}
                          {card.text && <p className={`${card.textSize ? `text-${card.textSize}` : ''} text-muted-foreground leading-relaxed`} style={{ fontFamily: card.textFont || undefined }}>{card.text}</p>}
                          {card.cta && card.ctaUrl && <div className={`mt-4 flex ${{ center: 'justify-center', right: 'justify-end' }[(card as any).ctaAlign as string] ?? 'justify-start'}`}><a href={card.ctaUrl} data-dealer-cta {...(/^https?:\/\//.test(card.ctaUrl) ? { target: '_blank', rel: 'noopener noreferrer' } : {})} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors">{card.cta}</a></div>}
                        </div>
                      </div>
                    </div>
                  );
                }
                // lg
                return (
                  <div key={gi}>
                    {card.title && <h2 className={`text-xl mb-4 tracking-wide ${h2AlignCls} ${card.titleCaps !== false ? 'uppercase' : ''}`} style={{ fontFamily: card.titleFont || _gh2Font || undefined, fontStyle: (card as any).titleItalic ? 'italic' : (_gh2Italic ? 'italic' : undefined), fontSize: card.titleSize ? (_gh2SzM[card.titleSize] ?? undefined) : (_gh2Size ? (_gh2SzM[_gh2Size] ?? undefined) : undefined), fontWeight: (card as any).titleBold === false ? 400 : (card as any).titleBold === true ? 700 : (_gh2Bold === false ? 400 : 700), color: _gh2Color || undefined }}>{card.title}</h2>}
                    <div className={`bg-card border border-border p-5 flex items-start gap-4${card.shadow ? ' shadow-md' : ''}`}>
                      <div className={`rounded-xl ${icoH2Cls}`} style={icoH2BoxStyle}>{renderWhyIcon(card.icon, icoH2IcnCls)}</div>
                      <div>
                        {card.subtitle && <h3 className={`text-lg mb-2 tracking-wide ${h3AlignCls} ${card.subtitleCaps ? 'uppercase' : ''}`} style={{ fontFamily: (card as any).subtitleFont || undefined, fontStyle: (card as any).subtitleItalic ? 'italic' : undefined, ...((card as any).subtitleBold === false ? { fontWeight: 400 } : (card as any).subtitleBold === true ? { fontWeight: 700 } : {}) }}>{card.subtitleIcon && <span className={`mr-1.5 align-middle relative -top-px ${icoH3Cls}`} style={icoH3BoxStyle}>{renderWhyIcon(card.subtitleIcon, icoH3IcnCls)}</span>}{card.subtitle}</h3>}
                        {card.text && <p className={`${card.textSize ? `text-${card.textSize}` : ''} text-muted-foreground leading-relaxed`} style={{ fontFamily: card.textFont || undefined }}>{card.text}</p>}
                        {card.cta && card.ctaUrl && <div className={`mt-4 flex ${{ center: 'justify-center', right: 'justify-end' }[(card as any).ctaAlign as string] ?? 'justify-start'}`}><a href={card.ctaUrl} data-dealer-cta {...(/^https?:\/\//.test(card.ctaUrl) ? { target: '_blank', rel: 'noopener noreferrer' } : {})} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors">{card.cta}</a></div>}
                      </div>
                    </div>
                  </div>
                );
              };
              return (
                <>
                  {/* ── Description ── */}
                  {hasDesc && (() => {
                    const rawUrl   = hasVideo ? disp.promoVideoUrl as string : '';
                    const ytEmbed  = hasVideo ? getYtEmbed(rawUrl) : null;
                    const videoEl  = hasVideo ? (
                      ytEmbed
                        ? <div className="relative w-full rounded-xl overflow-hidden" style={{ paddingBottom: '56.25%' }}>
                            <iframe src={ytEmbed} title="Vidéo de présentation"
                              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                              allowFullScreen className="absolute inset-0 w-full h-full border-0" />
                          </div>
                        : <video src={rawUrl} poster={disp.promoVideoThumbnail as string | undefined || undefined}
                            controls className="w-full rounded-xl" style={{ maxHeight: '320px', background: '#000' }} />
                    ) : null;
                    return (
                      <div>
                        <h2 className={`text-xl mb-4 tracking-wide flex items-center ${(disp as any).descriptionTitleAlign === 'center' ? 'justify-center text-center' : (disp as any).descriptionTitleAlign === 'right' ? 'justify-end text-right' : (disp as any).descriptionTitleAlign === 'left' ? 'justify-start text-left' : h2JustifyCls} gap-2 ${disp.descriptionTitleBold !== false ? 'font-bold' : 'font-normal'} ${disp.descriptionTitleCaps !== false ? 'uppercase' : ''}`}
                          style={{ fontFamily: (disp.descriptionTitleFont as string) || undefined, fontStyle: (disp as any).descriptionTitleItalic ? 'italic' : undefined, color: (disp as any).descriptionTitleColor || undefined }}>
                          {disp.descriptionTitleIcon ? <span className={`shrink-0 ${icoH2Cls}`} style={icoH2InlBoxStyle}>{renderWhyIcon(disp.descriptionTitleIcon as string, icoH2IcnCls)}</span> : <FileText className="w-5 h-5" />}{disp.descriptionTitle ?? 'À propos'}
                        </h2>
                        {disp.descriptionSubtitle && (
                          <h3 className={`${(disp as any).descriptionSubtitleSize ? `text-${(disp as any).descriptionSubtitleSize}` : 'text-lg'} mb-4 tracking-wide ${(disp as any).descriptionSubtitleAlign === 'center' ? 'text-center justify-center' : (disp as any).descriptionSubtitleAlign === 'right' ? 'text-right justify-end' : (disp as any).descriptionSubtitleAlign === 'left' ? 'text-left justify-start' : `${h3AlignCls} ${h3JustifyCls}`} flex items-center gap-1.5 ${disp.descriptionSubtitleBold !== false ? 'font-bold' : 'font-normal'} ${disp.descriptionSubtitleCaps ? 'uppercase' : ''}`} style={{ fontFamily: (disp as any).descriptionSubtitleFont || undefined, fontStyle: (disp as any).descriptionSubtitleItalic ? 'italic' : undefined, color: (disp as any).descriptionSubtitleColor || undefined }}>{disp.descriptionSubtitleIcon && <span className={`${icoH3Cls}`} style={icoH3BoxStyle}>{renderWhyIcon(disp.descriptionSubtitleIcon as string, icoH3IcnCls)}</span>}{disp.descriptionSubtitle as string}</h3>
                        )}
                        <div className={`bg-card border border-border p-6${disp.descriptionCardShadow ? ' shadow-md' : ''}`}>
                          {hasVideo
                            ? <div className="flex flex-col sm:flex-row gap-6 items-center">
                                <p className={`flex-1 ${disp.descriptionSize ? `text-${disp.descriptionSize}` : ''} text-gray-700 leading-relaxed whitespace-pre-line`} style={{ fontFamily: (disp.descriptionFont as string) || undefined }}>{d.description}</p>
                                <div className="w-full sm:w-1/2 flex-shrink-0">{videoEl}</div>
                              </div>
                            : <p className={`${disp.descriptionSize ? `text-${disp.descriptionSize}` : ''} text-gray-700 leading-relaxed whitespace-pre-line`} style={{ fontFamily: (disp.descriptionFont as string) || undefined }}>{d.description}</p>
                          }
                        </div>
                      </div>
                    );
                  })()}

                  {/* ── Video only (no description) ── */}
                  {!hasDesc && hasVideo && (() => {
                    const rawUrl  = disp.promoVideoUrl as string;
                    const ytEmbed = getYtEmbed(rawUrl);
                    return (
                      <div>
                        <h2 className={`text-xl ${h2BoldCls} mb-6 ${h2CapsCls} tracking-wide flex items-center ${h2JustifyCls} gap-2`} style={h2InlineStyle}>
                          <Play className="w-5 h-5" />Vidéo de présentation
                        </h2>
                        <div className="bg-card border border-border overflow-hidden sm:w-1/2" style={_cardRadStyle}>
                          {ytEmbed
                            ? <div className="relative w-full" style={{ paddingBottom: '56.25%' }}>
                                <iframe src={ytEmbed} title="Vidéo de présentation"
                                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                                  allowFullScreen className="absolute inset-0 w-full h-full border-0" />
                              </div>
                            : <video src={rawUrl} poster={disp.promoVideoThumbnail as string | undefined || undefined}
                                controls className="w-full" style={{ maxHeight: '320px', background: '#000' }} />
                          }
                        </div>
                      </div>
                    );
                  })()}

                  {/* ── Info cards ── */}
                  {hasCards && (
                    <>
                      {/* Section 0 — no band background, sits in normal page flow */}
                      {_aprSec[0] && _aprSec[0].length > 0 && (
                        <div className="space-y-8">{_aprSec[0].map(_renderAprGrp)}</div>
                      )}
                      {/* Sections 1+ — wrapped in one 100vw container so bands are gapless.
                          Colour anchored from the END so inserting a divider before the
                          last section never changes the last section's background.
                          1-section → bg-white ; 2-sections → [white, muted] (same as before) */}
                      {_aprSec.length > 1 && _aprSec.slice(1).some(s => s.length > 0) && (() => {
                        const _ne = _aprSec.slice(1).filter(s => s.length > 0);
                        const _nt = _ne.length;
                        return (
                          <div style={{ width: '100vw', marginLeft: 'calc(-50vw + 50%)' }}>
                            {_ne.map((sec, ri) => {
                              const _isWhite = _nt === 1 || (_nt - 1 - ri) % 2 !== 0;
                              const bgCls = _isWhite ? 'bg-white dark:bg-zinc-900' : '';
                              const bgStyle = _isWhite ? undefined : _pageBackground ? { backgroundColor: _pageBackground } : undefined;
                              const finalCls = !_isWhite && !_pageBackground ? 'bg-muted' : bgCls;
                              return (
                                <div key={ri} className={`py-10 ${finalCls}`} style={bgStyle}>
                                  <div className="max-w-[1320px] mx-auto px-4 sm:px-6">
                                    <div className="space-y-8">{sec.map(_renderAprGrp)}</div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        );
                      })()}
                    </>
                  )}
                </>
              );
            })()}

            {/* Accepted payment methods */}
            {(d.acceptedPayments as any as string[] | undefined)?.length ? (
              <div>
                <h2 className={`text-xl ${h2BoldCls} mb-4 ${h2CapsCls} tracking-wide flex items-center ${h2JustifyCls} gap-2`} style={h2InlineStyle}>
                  <CreditCard className="w-5 h-5" />Paiements acceptés
                </h2>
                <div className="flex flex-wrap gap-2">
                  {(d.acceptedPayments as any as string[]).map((method: string) => (
                    <span key={method} className="text-sm px-3 py-1.5 rounded-full border border-border bg-card font-medium">
                      {method}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}

            {/* Notre équipe — staff */}
            {staffData && staffData.length > 0 && (
              <div>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                  {staffData.map((s: any) => {
                    const name: string = s.user?.name ?? `Membre #${s.id}`;
                    const initials = name.split(' ').map((w: string) => w[0]).join('').slice(0, 2).toUpperCase();
                    const roleLabel = s.role === 'manager' ? 'Manager' : 'Vendeur';
                    return (
                      <div key={s.id} className="flex flex-col items-center gap-2.5 p-5 border border-border bg-card text-center min-h-[190px] justify-start" style={_cardRadStyle}>
                        <div className={`w-20 h-20 rounded-full overflow-hidden flex-shrink-0 flex items-center justify-center text-xl font-bold text-white ${icoH2Cls}`} style={(s.photoUrl || s.user?.avatarUrl) ? undefined : _icoColorSt}>
                          {(s.photoUrl || s.user?.avatarUrl)
                            ? <img src={s.photoUrl || s.user?.avatarUrl} alt={name} className="w-full h-full object-cover" />
                            : (initials || <Users className="w-6 h-6" />)}
                        </div>
                        <div>
                          <p className="text-sm font-semibold leading-tight">{name}</p>
                          <p className="text-xs text-muted-foreground mt-0.5">{roleLabel}</p>
                        </div>
                        {!isOwnDealer && (
                          <div className="flex flex-col gap-1.5 w-full mt-1">
                            <button
                              onClick={async () => {
                                if (!user) { setLocation('/login'); return; }
                                try {
                                  const conv = await startConversation.mutateAsync({ data: { dealerId: d.id } });
                                  setLocation(`/messages/${conv.id}`);
                                } catch {
                                  toast({ title: 'Erreur', description: "Impossible d'ouvrir la conversation.", variant: 'destructive' });
                                }
                              }}
                              disabled={startConversation.isPending}
                              className="flex items-center justify-center gap-1.5 w-full px-3 py-1.5 rounded-lg text-xs font-semibold border border-border bg-muted/50 hover:bg-muted transition-colors disabled:opacity-50"
                            >
                              {startConversation.isPending
                                ? <Loader2 className="w-3 h-3 animate-spin" />
                                : <MessageCircle className="w-3 h-3" />}
                              Envoyer un message
                            </button>
                            {d.phone && (
                              <a
                                href={`tel:${d.phone}`}
                                className="flex items-center justify-center gap-1.5 w-full px-3 py-1.5 rounded-lg text-xs font-semibold border border-border bg-muted/50 hover:bg-muted transition-colors"
                              >
                                <Phone className="w-3 h-3" />
                                Appeler
                              </a>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Marques représentées */}
            {(() => {
              const brands: string[] = Array.isArray((disp as any).representedBrands) ? (disp as any).representedBrands : [];
              if (!brands.length) return null;
              return (
                <div>
                  <h2 className={`text-xl ${h2BoldCls} mb-4 ${h2CapsCls} tracking-wide flex items-center ${h2JustifyCls} gap-2`} style={h2InlineStyle}>
                    <Car className="w-5 h-5" />Marques représentées
                  </h2>
                  <div className="flex flex-wrap gap-2">
                    {brands.map((b: string, i: number) => (
                      <span key={i} className="px-4 py-2 rounded-full border border-border bg-card text-sm font-medium">{b}</span>
                    ))}
                  </div>
                </div>
              );
            })()}

            {/* Stats */}
            {stats && (
              <div>
                <h2 className={`text-xl ${h2BoldCls} mb-6 ${h2CapsCls} tracking-wide flex items-center ${h2JustifyCls} gap-2`} style={h2InlineStyle}>
                  <BarChart2 className="w-5 h-5" />Statistiques
                </h2>
                <div className={`bg-card border border-border p-6${disp.descriptionCardShadow ? ' shadow-md' : ''}`}>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                    <div>
                      <p className="text-2xl font-bold text-green-600">{liveCount}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">Annonces actives</p>
                    </div>
                    <div>
                      <p className="text-2xl font-bold text-purple-600">{totalViews.toLocaleString('fr-FR')}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">Vues totales</p>
                    </div>
                    {(stats as any).totalListings > 0 && (
                      <div>
                        <p className="text-2xl font-bold text-blue-600">{(stats as any).totalListings}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">Total annonces</p>
                      </div>
                    )}
                    {(d as any).foundingYear && (
                      <div>
                        <p className="text-2xl font-bold text-orange-600">{new Date().getFullYear() - (d as any).foundingYear}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">Ans d'expérience</p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Opening hours — shown in À propos when displayOptions.showOpeningHours is on */}
            {disp.showOpeningHours && d.openingHours && (() => {
              let rows: { day: string; open: boolean; from: string; to: string }[] = [];
              try { rows = JSON.parse(d.openingHours); } catch {}
              if (!rows.length) return null;
              const _now = new Date();
              const FR_DAYS_AP = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
              const todayAbbrAP = FR_DAYS_AP[_now.getDay()];
              const todayRowAP = rows.find(r => r.day === todayAbbrAP);
              let isOpenNowAP = false;
              if (todayRowAP?.open && todayRowAP.from && todayRowAP.to) {
                const [fh, fm] = todayRowAP.from.split(':').map(Number);
                const [th, tm] = todayRowAP.to.split(':').map(Number);
                const cur = _now.getHours() * 60 + _now.getMinutes();
                isOpenNowAP = cur >= fh * 60 + (fm || 0) && cur < th * 60 + (tm || 0);
              }
              return (
                <div>
                  <h2 className={`text-xl ${h2BoldCls} mb-6 ${h2CapsCls} tracking-wide flex items-center ${h2JustifyCls} gap-2`} style={h2InlineStyle}>
                    <Clock className="w-5 h-5" />Horaires d'ouverture
                  </h2>
                  <div className={`bg-card border border-border p-6${(disp as any).descriptionCardShadow ? ' shadow-md' : ''}`}>
                    <div className="flex items-center gap-3 mb-4">
                      {todayRowAP && (
                        <span className={`text-sm px-3 py-1.5 rounded-full font-semibold ${isOpenNowAP ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>
                          {isOpenNowAP ? '✓ Ouvert maintenant' : '✕ Fermé aujourd\u2019hui'}
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-y-2 gap-x-6">
                      {rows.map(r => (
                        <div key={r.day} className={`flex items-center justify-between gap-2 text-sm ${r.day === todayAbbrAP ? 'font-semibold' : ''}`}>
                          <span className="font-medium text-foreground w-8">{r.day}</span>
                          {r.open
                            ? <span className="text-muted-foreground">{r.from} – {r.to}</span>
                            : <span className="text-muted-foreground italic">Fermé</span>
                          }
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })()}

              {/* Langues parlées */}
              {(() => {
                const langs: string[] = (() => { try { return JSON.parse((disp as any).languesParlees || '[]'); } catch { return []; } })();
                if (!langs.length) return null;
                return (
                  <div>
                    <h2 className={`text-xl ${h2BoldCls} mb-4 ${h2CapsCls} tracking-wide flex items-center ${h2JustifyCls} gap-2`} style={h2InlineStyle}>
                      <Globe className="w-5 h-5" />Langues parlées
                    </h2>
                    <div className="flex flex-wrap gap-2">
                      {langs.map((l: string, i: number) => (
                        <span key={i} className="px-4 py-2 rounded-full border border-border bg-card text-sm font-medium">{l}</span>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {/* Certifications */}
              {(disp as any).certifications && (
                <div>
                  <h2 className={`text-xl ${h2BoldCls} mb-4 ${h2CapsCls} tracking-wide flex items-center ${h2JustifyCls} gap-2`} style={h2InlineStyle}>
                    <ShieldCheck className="w-5 h-5" />Certifications
                  </h2>
                  <div className={`bg-card border border-border p-5${disp.descriptionCardShadow ? ' shadow-md' : ''}`}>
                    <p className="text-sm text-muted-foreground leading-relaxed">{(disp as any).certifications}</p>
                  </div>
                </div>
              )}
          </div>
        )}

        {/* Contact */}
        {tab === 'contact' && (
          <div className="space-y-4">
            {((disp as any).contactPageTitle || _tabSeo.h1 || TABS.find(t => t.id === 'contact')?.label) && (
              <h2
                className={h2AlignCls}
                style={(() => {
                  const _m: Record<string,string> = { sm:'0.875rem', base:'1rem', lg:'1.125rem', xl:'1.25rem', '2xl':'1.5rem' };
                  const _s  = (disp as any).contactTitleSize;
                  const _b  = (disp as any).contactTitleBold;
                  const _i  = (disp as any).contactTitleItalic;
                  const _c  = (disp as any).contactTitleCaps;
                  return {
                    fontFamily:    (disp as any).contactTitleFont || (disp as any).globalFontFamily || undefined,
                    fontSize:      _s ? (_m[_s] ?? undefined) : undefined,
                    fontWeight:    _b != null ? (_b ? 700 : 400) : undefined,
                    fontStyle:     _i ? 'italic' : undefined,
                    textTransform: _c ? 'uppercase' : undefined,
                    color:         ((disp as any).h2Color || (disp as any).globalTitleColor) || undefined,
                  };
                })()}
              >
                {(disp as any).contactPageTitle || _tabSeo.h1 || TABS.find(t => t.id === 'contact')?.label}
              </h2>
            )}
            {/* QR code & vCard */}
            {(() => {
              const storefrontUrl = `${window.location.origin}/dealers/${(d as any).slug ?? d.id}/storefront`;
              const vCardData = [
                'BEGIN:VCARD', 'VERSION:3.0',
                `FN:${d.name}`,
                d.phone ? `TEL;TYPE=WORK:${d.phone}` : '',
                d.email ? `EMAIL;TYPE=WORK:${d.email}` : '',
                (d.address || d.city) ? `ADR;TYPE=WORK:;;${d.address ?? ''};${d.city ?? ''};;;` : '',
                `URL:${storefrontUrl}`,
                'END:VCARD',
              ].filter(Boolean).join('\n');
              return (
                <div className={`bg-card border border-border rounded-2xl p-5 flex flex-col sm:flex-row items-center gap-5${disp.contactCardShadow ? ' shadow-md' : ''}`} style={_cardRadStyle}>
                  <div className="flex flex-col items-center gap-2 flex-shrink-0">
                    <img
                      src={`https://api.qrserver.com/v1/create-qr-code/?size=140x140&qzone=1&data=${encodeURIComponent(storefrontUrl)}`}
                      alt="QR Code"
                      width={140}
                      height={140}
                      className="rounded-xl border border-border"
                    />
                    <p className="text-[10px] text-muted-foreground text-center">Scanner pour accéder à la vitrine</p>
                  </div>
                  <div className="flex-1 flex flex-col gap-2 items-start">
                    <p className="text-sm font-semibold">{d.name}</p>
                    <p className="text-xs text-muted-foreground break-all">{storefrontUrl}</p>
                    <div className="flex gap-2 flex-wrap mt-1">
                      <button type="button"
                        onClick={() => {
                          const blob = new Blob([vCardData], { type: 'text/vcard;charset=utf-8' });
                          const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
                          a.download = `${d.name?.replace(/[^a-z0-9]/gi, '_') || 'contact'}.vcf`;
                          a.click(); URL.revokeObjectURL(a.href);
                        }}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-medium hover:opacity-90 transition-opacity focus:outline-none">
                        <Download className="w-3.5 h-3.5" />vCard
                      </button>
                      <a href={`https://api.qrserver.com/v1/create-qr-code/?size=400x400&qzone=2&data=${encodeURIComponent(storefrontUrl)}`}
                        download={`qr-${(d as any).slug ?? d.id}.png`} target="_blank" rel="noreferrer"
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border text-xs font-medium hover:bg-muted transition-colors focus:outline-none">
                        <QrCode className="w-3.5 h-3.5" />Télécharger le QR
                      </a>
                    </div>
                  </div>
                </div>
              );
            })()}

            {((disp.showPhone && d.phone) || (disp.showEmail && d.email) || (disp.showAddress && (d.address || d.city)) || (disp.showOpeningHours && d.openingHours) || (disp.showLicense && d.licenseNumber)) ? (
              <div className={`bg-card border border-border rounded-2xl divide-y divide-border overflow-hidden${disp.contactCardShadow ? ' shadow-md' : ''}`} style={_cardRadStyle}>
                {disp.showPhone && d.phone && (
                  <div className="flex items-center gap-2 px-6 py-4">
                    <a href={`tel:${d.phone}`} className="flex items-center gap-4 flex-1 hover:bg-muted/40 rounded-xl transition-colors -mx-2 px-2">
                      <div className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 ${icoH2Cls}`} style={_icoColorSt}>
                        <Phone className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Téléphone</p>
                        <p className="font-medium" style={brandLinkStyle ?? { color: 'inherit' }}>{d.phone}</p>
                      </div>
                    </a>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      {/* WhatsApp direct contact */}
                      <a
                        href={`https://wa.me/${String((d as any).whatsappNumber || d.phone).replace(/[^0-9]/g, '')}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl text-sm font-semibold bg-emerald-500 text-white hover:bg-emerald-600 transition-colors"
                      >
                        <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-current flex-shrink-0" aria-hidden="true">
                          <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413z"/>
                        </svg>
                        WhatsApp
                      </a>
                      <button
                        onClick={async () => {
                          if (!user) { setLocation('/login'); return; }
                          try {
                            const conv = await startConversation.mutateAsync({ data: { dealerId: d.id } });
                            setLocation(`/messages/${conv.id}`);
                          } catch {
                            toast({ title: 'Erreur', description: "Impossible d'ouvrir la conversation.", variant: 'destructive' });
                          }
                        }}
                        disabled={startConversation.isPending}
                        className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold border border-border bg-muted/50 hover:bg-muted transition-colors disabled:opacity-50"
                      >
                        {startConversation.isPending
                          ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          : <MessageCircle className="w-3.5 h-3.5" />}
                        Message
                      </button>
                      {/* Follow button in contact tab — only for non-owners */}
                      {!isOwnDealer && (
                        <button
                          onClick={handleToggleFollow}
                          disabled={followLoading}
                          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold border transition-colors disabled:opacity-50 ${
                            following
                              ? 'bg-amber-50 border-amber-300 text-amber-700 hover:bg-amber-100'
                              : 'border-border bg-muted/50 hover:bg-muted'
                          }`}
                        >
                          {followLoading
                            ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            : following
                              ? <Check className="w-3.5 h-3.5" />
                              : <Bell className="w-3.5 h-3.5" />}
                          {following ? 'Abonné' : '🔔 Suivre'}
                          {followerCount != null && (
                            <span className="text-xs font-normal opacity-70">({followerCount})</span>
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                )}
                {disp.showEmail && d.email && (
                  <a href={`mailto:${d.email}`} className="flex items-center gap-4 px-6 py-4 hover:bg-muted/40 transition-colors">
                    <div className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 ${icoH2Cls}`} style={_icoColorSt}>
                      <Mail className="w-4 h-4" />
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Email</p>
                      <p className="font-medium" style={brandLinkStyle ?? { color: 'inherit' }}>{d.email}</p>
                    </div>
                  </a>
                )}
                {(d as any)?.websiteUrl && (
                  <a href={(d as any).websiteUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-4 px-6 py-4 hover:bg-muted/40 transition-colors">
                    <div className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 ${icoH2Cls}`} style={_icoColorSt}>
                      <ExternalLink className="w-4 h-4" />
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Site web</p>
                      <p className="font-medium" style={brandLinkStyle ?? { color: 'inherit' }}>{(d as any).websiteUrl.replace(/^https?:\/\//, '')}</p>
                    </div>
                  </a>
                )}
                {disp.showAddress && (d.address || d.city) && (
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([d.address, d.city].filter(Boolean).join(', '))}`}
                    target="_blank" rel="noopener noreferrer"
                    className="flex items-center gap-4 px-6 py-4 hover:bg-muted/40 transition-colors"
                  >
                    <div className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 ${icoH2Cls}`} style={_icoColorSt}>
                      <MapPin className="w-4 h-4" />
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Adresse</p>
                      {d.address && <p className="font-medium text-foreground leading-snug">{d.address}</p>}
                      {d.city    && <p className="text-sm text-muted-foreground">{d.city}</p>}
                    </div>
                  </a>
                )}
                {disp.showOpeningHours && d.openingHours && (() => {
                  let rows: { day: string; open: boolean; from: string; to: string }[] = [];
                  try { rows = JSON.parse(d.openingHours); } catch {}
                  if (!rows.length) return null;
                  const _now = new Date();
                  const FR_DAYS_CT = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
                  const todayAbbrCT = FR_DAYS_CT[_now.getDay()];
                  const todayRowCT = rows.find(r => r.day === todayAbbrCT);
                  let isOpenNowCT = false;
                  if (todayRowCT?.open && todayRowCT.from && todayRowCT.to) {
                    const [fh, fm] = todayRowCT.from.split(':').map(Number);
                    const [th, tm] = todayRowCT.to.split(':').map(Number);
                    const cur = _now.getHours() * 60 + _now.getMinutes();
                    isOpenNowCT = cur >= fh * 60 + (fm || 0) && cur < th * 60 + (tm || 0);
                  }
                  return (
                    <div className="px-6 py-4">
                      <div className="flex items-center gap-3 mb-3">
                        <div className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 ${icoH2Cls}`} style={_icoColorSt}>
                          <Clock className="w-4 h-4" />
                        </div>
                        <p className="text-xs text-muted-foreground">Horaires d'ouverture</p>
                        {todayRowCT && (
                          <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${isOpenNowCT ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-600'}`}>
                            {isOpenNowCT ? 'Ouvert maintenant' : 'Fermé'}
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-y-1.5 gap-x-6 pl-12">
                        {rows.map(r => (
                          <div key={r.day} className={`flex items-center justify-between gap-2 text-sm ${r.day === todayAbbrCT ? 'font-semibold' : ''}`}>
                            <span className="font-medium text-foreground w-8">{r.day}</span>
                            {r.open
                              ? <span className="text-muted-foreground">{r.from} – {r.to}</span>
                              : <span className="text-muted-foreground italic">Fermé</span>
                            }
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })()}
                {disp.showLicense && d.licenseNumber && (
                  <div className="flex items-center gap-4 px-6 py-4">
                    <div className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 ${icoH2Cls}`} style={_icoColorSt}>
                      <FileText className="w-4 h-4" />
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Numéro de licence</p>
                      <p className="font-medium text-foreground">{d.licenseNumber}</p>
                    </div>
                  </div>
                )}
                {/* Social links in contact tab */}
                {(() => {
                  const sl = ((disp as any).socialLinks ?? {}) as Record<string, string>;
                  const active = SOCIAL_PLATFORMS_FT.filter(p => sl[p.id]?.trim());
                  if (!active.length) return null;
                  return (
                    <div className="flex items-center gap-4 px-6 py-4">
                      <div className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 ${icoH2Cls}`} style={_icoColorSt}>
                        <Share2 className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground mb-2">Réseaux sociaux</p>
                        <div className="flex items-center gap-3 flex-wrap">
                          {active.map(p => (
                            <a key={p.id} href={sl[p.id]} target="_blank" rel="noopener noreferrer"
                              className="w-8 h-8 rounded-full flex items-center justify-center hover:opacity-80 transition-opacity"
                              style={{ backgroundColor: p.color }}
                              title={p.label}
                            >
                              <svg viewBox="0 0 24 24" className="w-4 h-4 fill-white" xmlns="http://www.w3.org/2000/svg">
                                <path d={p.svg} />
                              </svg>
                            </a>
                          ))}
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>
            ) : (
              <div className="bg-muted/30 border border-dashed border-border p-8 text-center text-muted-foreground" style={_cardRadStyle}>
                <Phone className="w-8 h-8 mx-auto mb-2 opacity-30" />
                <p className="text-sm">Aucune information de contact renseignée.</p>
              </div>
            )}

            {/* ── Map embed ── */}
            {(d.address || d.city) && (
              <div className="overflow-hidden border border-border" style={_cardRadStyle}>
                <div style={{ height: 260 }} className="relative">
                  <DealerMapGeocoded
                    address={[d.address, d.city].filter(Boolean).join(', ')}
                  />
                </div>
              </div>
            )}

            {/* ── Inline booking form ── */}
            <div className={`bg-card border border-border p-5 space-y-4${disp.contactCardShadow ? ' shadow-md' : ''}`} style={_cardRadStyle}>
              <div className="flex items-center gap-2 pb-1 border-b border-border">
                <CalendarDays className="w-5 h-5 text-primary" />
                <h3 className={`text-base ${(disp as any).contactBookingTitleBold !== false ? 'font-bold' : 'font-normal'} ${(disp as any).contactBookingTitleCaps ? 'uppercase tracking-wide' : ''}`}>
                  {(disp as any).contactBookingTitle || 'Prendre un rendez-vous'}
                </h3>
              </div>

              {inlineBookingDone ? (
                <div className="py-6 text-center space-y-2">
                  <CalendarCheck className="w-10 h-10 mx-auto text-green-500" />
                  <p className="font-semibold text-sm">Demande envoyée ✓</p>
                  {inlineBookingDate && inlineBookingTime && (
                    <p className="text-xs font-medium text-foreground/80">
                      {new Date(`${inlineBookingDate}T${inlineBookingTime}:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} à {inlineBookingTime}
                    </p>
                  )}
                  <p className="text-xs text-muted-foreground">Le concessionnaire sera informé de votre demande.</p>
                  <button
                    className="mt-2 text-xs underline text-muted-foreground"
                    onClick={() => { setInlineBookingDone(false); setInlineBookingDate(''); setInlineBookingTime(''); setInlineBookingNote(''); setInlineBookingPurpose(''); }}
                  >Faire une autre demande</button>
                </div>
              ) : !user ? (
                <div className="py-4 text-center space-y-3">
                  <p className="text-sm text-muted-foreground">Connectez-vous pour prendre un rendez-vous.</p>
                  <button
                    onClick={() => setLocation('/login')}
                    className="px-5 py-2.5 rounded-xl text-sm font-semibold text-white"
                    style={{ backgroundColor: brandCta ?? 'var(--accent)' }}
                  >Se connecter</button>
                </div>
              ) : (
                <form
                  onSubmit={async e => {
                    e.preventDefault();
                    if (!inlineBookingDate || !inlineBookingTime) return;
                    if (branches.length > 1 && !inlineBookingBranchId) return;
                    setInlineBookingSaving(true);
                    try {
                      const scheduledAt = new Date(`${inlineBookingDate}T${inlineBookingTime}:00`).toISOString();
                      const selB = branches.find(b => b.id === inlineBookingBranchId);
                      const _purposeLabels: Record<string, string> = { essai: 'Essai routier', achat: 'Finalisation achat', sav: 'Service après-vente', autre: 'Autre' };
                      const finalNote = [
                        inlineBookingPurpose ? `Motif : ${_purposeLabels[inlineBookingPurpose] || 'Visite / Inspection'}` : '',
                        selB ? `Succursale : ${selB.name}${selB.city ? ` (${selB.city})` : ''}` : '',
                        inlineBookingNote.trim(),
                      ].filter(Boolean).join('\n');
                      await customFetch('/api/bookings', { method: 'POST', body: JSON.stringify({ scheduledAt, dealerId: d.id, note: finalNote || undefined }) });
                      setInlineBookingDone(true);
                    } catch {
                      toast({ title: 'Erreur', description: "Impossible d'envoyer la demande.", variant: 'destructive' });
                    } finally {
                      setInlineBookingSaving(false);
                    }
                  }}
                  className="space-y-4"
                >
                  {/* Branch picker — contact tab inline form */}
                  {branches.length > 1 && (
                    <div>
                      <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground flex items-center gap-1 mb-2">
                        <MapPin className="w-3 h-3" />Succursale
                      </label>
                      <div className="space-y-1.5">
                        {branches.map(b => (
                          <button key={b.id} type="button"
                            onClick={() => setInlineBookingBranchId(prev => prev === b.id ? '' : b.id)}
                            className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border text-left transition-all focus:outline-none ${
                              inlineBookingBranchId === b.id
                                ? 'border-primary bg-primary/5'
                                : 'border-border hover:border-primary/40 hover:bg-muted/50'
                            }`}>
                            <div className="min-w-0">
                              <p className="font-medium text-sm text-foreground leading-tight truncate">{b.name}</p>
                              <p className="text-xs text-muted-foreground truncate">{b.city}{b.address ? ` · ${b.address}` : ''}</p>
                            </div>
                            <ChevronRight className={`w-4 h-4 flex-shrink-0 transition-colors ${inlineBookingBranchId === b.id ? 'text-primary' : 'text-muted-foreground/40'}`} />
                          </button>
                        ))}
                      </div>
                      {branches.length > 1 && !inlineBookingBranchId && (
                        <p className="text-xs text-muted-foreground mt-1.5">Sélectionnez une succursale pour continuer.</p>
                      )}
                    </div>
                  )}
                  <div>
                    <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground block mb-1.5">Type de rendez-vous</label>
                    <select value={inlineBookingPurpose} onChange={e => setInlineBookingPurpose(e.target.value)}
                      className="w-full rounded-xl border border-border bg-background px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40">
                      <option value="">Visite / Inspection</option>
                      <option value="essai">Essai routier</option>
                      <option value="achat">Finalisation achat</option>
                      <option value="sav">Service après-vente</option>
                      <option value="autre">Autre</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground block mb-1.5">Date</label>
                    <input type="date" value={inlineBookingDate} min={new Date().toISOString().slice(0,10)}
                      onChange={e => setInlineBookingDate(e.target.value)} required
                      className="w-full rounded-xl border border-border bg-background px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40" />
                  </div>
                  <div>
                    <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground block mb-1.5">Heure</label>
                    <input type="time" value={inlineBookingTime}
                      onChange={e => setInlineBookingTime(e.target.value)} required
                      className="w-full rounded-xl border border-border bg-background px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40" />
                  </div>
                  <div>
                    <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground block mb-1.5">Message (optionnel)</label>
                    <textarea value={inlineBookingNote} onChange={e => setInlineBookingNote(e.target.value)}
                      placeholder="Ex : Je souhaite venir avec un mécanicien…"
                      rows={3} maxLength={400}
                      className="w-full rounded-xl border border-border bg-background px-4 py-2.5 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary/40" />
                  </div>
                  <button type="submit" disabled={!inlineBookingDate || !inlineBookingTime || inlineBookingSaving}
                    className="w-full flex items-center justify-center gap-2 px-5 py-3 rounded-xl font-semibold text-sm text-white disabled:opacity-50 transition-opacity hover:opacity-90"
                    style={{ backgroundColor: brandCta ?? 'var(--accent)' }}
                  >
                    {inlineBookingSaving
                      ? <><Loader2 className="w-4 h-4 animate-spin" />Envoi…</>
                      : <><CalendarCheck className="w-4 h-4" />Envoyer la demande</>}
                  </button>
                </form>
              )}
            </div>

            {/* ── Branch locations ── */}
            {branches.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <div className={`w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 ${icoH2Cls}`} style={_icoColorSt}>
                    <Building2 className="w-3.5 h-3.5" />
                  </div>
                  <h3 className="font-bold text-base">Nos autres points de vente</h3>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {branches.map(b => {
                    let hoursRows: { day: string; open: boolean; from: string; to: string }[] = [];
                    try { if (b.openingHours) hoursRows = JSON.parse(b.openingHours); } catch {}
                    return (
                      <div key={b.id} className={`bg-card border border-border overflow-hidden divide-y divide-border${disp.contactCardShadow ? ' shadow-md' : ''}`} style={_cardRadStyle}>
                        {/* Header */}
                        <div className="flex items-center gap-3 px-5 py-4">
                          <div className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 ${icoH2Cls}`} style={_icoColorSt}>
                            <MapPin className="w-4 h-4" />
                          </div>
                          <div>
                            <p className="font-semibold text-foreground leading-tight">{b.name}</p>
                            {b.city && <p className="text-xs text-muted-foreground">{b.city}</p>}
                          </div>
                        </div>
                        {/* Address */}
                        {b.address && (
                          <div className="flex items-start gap-3 px-5 py-3">
                            <div className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5 ${icoH2Cls}`} style={_icoColorSt}>
                              <MapPin className="w-3.5 h-3.5" />
                            </div>
                            <p className="text-sm text-muted-foreground leading-snug pt-1">{b.address}{b.city ? `, ${b.city}` : ''}</p>
                          </div>
                        )}
                        {/* Phone */}
                        {b.phone && (
                          <div className="flex items-center gap-3 px-5 py-3">
                            <div className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 ${icoH2Cls}`} style={_icoColorSt}>
                              <Phone className="w-3.5 h-3.5" />
                            </div>
                            <a href={`tel:${b.phone}`} className="text-sm font-medium hover:underline"
                              style={{ color: brandPrimary || undefined }}>
                              {b.phone}
                            </a>
                          </div>
                        )}
                        {/* Opening hours */}
                        {hoursRows.length > 0 && (
                          <div className="px-5 py-3">
                            <div className="flex items-center gap-2 mb-2">
                              <div className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 ${icoH2Cls}`} style={_icoColorSt}>
                                <Clock className="w-3.5 h-3.5" />
                              </div>
                              <p className="text-xs text-muted-foreground">Horaires</p>
                            </div>
                            <div className="grid grid-cols-1 gap-y-1 pl-5">
                              {hoursRows.map(r => (
                                <div key={r.day} className="flex items-center justify-between gap-2 text-xs">
                                  <span className="font-medium text-foreground w-7">{r.day}</span>
                                  {r.open
                                    ? <span className="text-muted-foreground">{r.from} – {r.to}</span>
                                    : <span className="text-muted-foreground italic">Fermé</span>}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                        {/* Google Maps link */}
                        {(b.lat && b.lng) && (
                          <div className="px-5 py-3">
                            <a
                              href={`https://www.google.com/maps?q=${b.lat},${b.lng}`}
                              target="_blank" rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 text-xs font-medium hover:underline"
                              style={{ color: brandPrimary || undefined }}>
                              <MapPin className="w-3 h-3" />Voir sur la carte
                            </a>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ── AVIS ── */}
        {tab === 'avis' && (
          <div className="space-y-6">
            {((disp as any).reviewsPageTitle || _tabSeo.h1 || TABS.find(t => t.id === 'avis')?.label) && (
              <h2
                className={h2AlignCls}
                style={(() => {
                  const _m: Record<string,string> = { sm:'0.875rem', base:'1rem', lg:'1.125rem', xl:'1.25rem', '2xl':'1.5rem' };
                  const _s  = (disp as any).reviewsTitleSize;
                  const _b  = (disp as any).reviewsTitleBold;
                  const _i  = (disp as any).reviewsTitleItalic;
                  const _c  = (disp as any).reviewsTitleCaps;
                  return {
                    fontFamily:    (disp as any).reviewsTitleFont || (disp as any).globalFontFamily || undefined,
                    fontSize:      _s ? (_m[_s] ?? undefined) : undefined,
                    fontWeight:    _b != null ? (_b ? 700 : 400) : undefined,
                    fontStyle:     _i ? 'italic' : undefined,
                    textTransform: _c ? 'uppercase' : undefined,
                    color:         ((disp as any).h2Color || (disp as any).globalTitleColor) || undefined,
                  };
                })()}
              >
                {(disp as any).reviewsPageTitle || _tabSeo.h1 || TABS.find(t => t.id === 'avis')?.label}
              </h2>
            )}
            {/* Submit form */}
            {user ? (
              <div className="bg-card border border-border rounded-2xl p-5" style={_cardRadStyle}>
                <h3 className={`text-sm mb-3 ${(disp as any).reviewsFormTitleBold !== false ? 'font-semibold' : 'font-normal'} ${(disp as any).reviewsFormTitleCaps ? 'uppercase tracking-wide' : ''}`}>
                  {(disp as any).reviewsFormTitle || 'Laisser un avis'}
                </h3>
                <div className="flex items-center gap-1 mb-3">
                  {[1,2,3,4,5].map(i => (
                    <button
                      key={i}
                      onClick={() => setMyRating(i)}
                      onMouseEnter={() => setHoverRating(i)}
                      onMouseLeave={() => setHoverRating(0)}
                      className="focus:outline-none"
                    >
                      <Star className={`w-7 h-7 transition-colors ${i <= (hoverRating || myRating) ? 'text-amber-400 fill-amber-400' : 'text-muted-foreground/30'}`} />
                    </button>
                  ))}
                  {myRating > 0 && <span className="ml-2 text-sm text-muted-foreground">{['','Mauvais','Moyen','Bien','Très bien','Excellent'][myRating]}</span>}
                </div>
                <textarea
                  value={myComment}
                  onChange={e => setMyComment(e.target.value)}
                  placeholder="Décrivez votre expérience avec ce concessionnaire (optionnel)…"
                  rows={3}
                  maxLength={500}
                  className="w-full text-sm border border-border rounded-xl px-3 py-2 bg-background resize-none focus:outline-none focus:ring-1 focus:ring-accent mb-1"
                />
                <p className="text-[10px] text-muted-foreground text-right mb-2">{myComment.length}/500</p>
                {isOwnDealer ? (
                  <p className="text-xs text-muted-foreground italic">Vous ne pouvez pas noter votre propre concessionnaire.</p>
                ) : (
                  <button
                    onClick={() => {
                      if (myRating === 0) return;
                      if (myComment.trim().length > 0 && myComment.trim().length < 10) {
                        toast({ title: 'Commentaire trop court', description: 'Votre commentaire doit faire au moins 10 caractères.', variant: 'destructive' });
                        return;
                      }
                      submitReview.mutate({ rating: myRating, comment: myComment });
                    }}
                    disabled={myRating === 0 || submitReview.isPending}
                    className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium disabled:opacity-40 transition-colors focus:outline-none ${brandPrimary ? '' : 'bg-accent text-accent-foreground hover:bg-accent/90'}`}
                    style={brandBtnStyle}
                  >
                    {submitReview.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                    {myRating > 0 && reviewsData?.items?.some((r: any) => r.userId === user?.id) ? 'Modifier mon avis' : "Publier l'avis"}
                  </button>
                )}
              </div>
            ) : (
              <div className="bg-muted/30 border border-dashed border-border p-6 text-center text-sm text-muted-foreground" style={_cardRadStyle}>
                Connectez-vous pour laisser un avis sur ce concessionnaire.{' '}
                <a href="/auth" className="font-medium underline underline-offset-2" style={brandLinkStyle ?? { color: 'hsl(var(--accent))' }}>
                  Créer un compte
                </a>
              </div>
            )}

            {/* Rating distribution */}
            {avgRating != null && reviewCount > 0 && (() => {
              const serverDist: Record<number, number> = (reviewsData as any)?.ratingDist ?? {};
              const counts = [5,4,3,2,1].map(star => ({
                star,
                count: serverDist[star] ?? 0,
              }));
              const max = Math.max(...counts.map(c => c.count), 1);
              return (
                <div className="bg-card border border-border rounded-2xl p-5" style={_cardRadStyle}>
                  <div className="flex items-center gap-5">
                    <div className="text-center shrink-0">
                      <p className="text-4xl font-bold">{avgRating.toFixed(1)}</p>
                      <div className="flex items-center justify-center gap-0.5 my-1">
                        {[1,2,3,4,5].map(i => (
                          <Star key={i} className={`w-4 h-4 ${i <= Math.round(avgRating) ? 'text-amber-400 fill-amber-400' : 'text-muted-foreground/30'}`} />
                        ))}
                      </div>
                      <p className="text-xs text-muted-foreground">{reviewCount} avis</p>
                    </div>
                    <div className="flex-1 space-y-1">
                      {counts.map(({ star, count: c }) => (
                        <div key={star} className="flex items-center gap-2 text-xs">
                          <span className="w-5 text-right text-muted-foreground shrink-0">{star}★</span>
                          <div className="flex-1 bg-muted rounded-full h-2 overflow-hidden">
                            <div className="h-2 rounded-full bg-amber-400 transition-all" style={{ width: `${(c / max) * 100}%` }} />
                          </div>
                          <span className="w-4 text-muted-foreground shrink-0">{c}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Reviews list */}
            {reviewsLoading ? (
              <div className="space-y-3">{[1,2,3].map(i => <div key={i} className="h-24 bg-muted animate-pulse" style={_cardRadStyle} />)}</div>
            ) : (reviewsData as any)?.items?.length > 0 ? (
              <ReviewsList reviewsData={reviewsData} dealerId={dealerId} isOwnDealer={isOwnDealer} cardRadius={_cardRad} />
            ) : (
              <div className="bg-muted/30 border border-dashed border-border p-8 text-center text-muted-foreground" style={_cardRadStyle}>
                <Star className="w-8 h-8 mx-auto mb-2 opacity-30" />
                <p className="text-sm">Aucun avis pour le moment. Soyez le premier à en laisser un !</p>
              </div>
            )}
          </div>
        )}

        {/* ── Blog tab ── */}
        {tab === 'blog' && (() => {
          type FtSection = { id: string; image: string; text: string };
          type FtPost = { id: string; title: string; coverImage: string; intro?: string; body: string; sections?: FtSection[]; createdAt: string };
          const posts: FtPost[] = blogPosts as FtPost[];
          const _szM: Record<string,string> = { xs:'0.75rem', sm:'0.875rem', base:'1rem', lg:'1.125rem', xl:'1.25rem', '2xl':'1.5rem', '3xl':'1.875rem' };
          const _bts = (disp as any).blogTitleStyle ?? {};
          const _bss = (disp as any).blogSubtitleStyle ?? {};
          if (posts.length === 0) return (
            <div className="space-y-6">
              <div>
                <h2 className={_bts.align ? (_bts.align === 'right' ? 'text-right' : _bts.align === 'left' ? 'text-left' : 'text-center') : h2AlignCls} style={(() => ({ fontFamily: _bts.font || (disp as any).globalFontFamily || undefined, fontSize: _bts.size ? (_szM[_bts.size] ?? undefined) : (_gh2Size ? (_szM[_gh2Size] ?? undefined) : undefined), fontWeight: _bts.bold != null ? (_bts.bold ? 700 : 400) : (_gh2Bold === false ? 400 : 700), fontStyle: (_bts.italic ?? _gh2Italic) ? 'italic' : undefined, textTransform: _bts.caps != null ? (_bts.caps ? 'uppercase' : undefined) : (_gh2Caps !== false ? 'uppercase' : undefined), color: _bts.color || ((disp as any).h2Color || (disp as any).globalTitleColor) || undefined }))()}>{(disp as any).blogTitle || _tabSeo.h1 || 'Blog'}</h2>
                {(disp as any).blogSubtitle && <p className={`text-sm mt-1 ${_bss.align ? (_bss.align === 'right' ? 'text-right' : _bss.align === 'left' ? 'text-left' : 'text-center') : h2AlignCls}`} style={(() => ({ fontFamily: _bss.font || (disp as any).globalFontFamily || undefined, fontSize: _bss.size ? (_szM[_bss.size] ?? undefined) : undefined, fontWeight: _bss.bold != null ? (_bss.bold ? 700 : 400) : undefined, fontStyle: _bss.italic ? 'italic' : undefined, textTransform: _bss.caps ? 'uppercase' : undefined, color: _bss.color || ((disp as any).h3Color || (disp as any).globalTitleColor) || undefined }))()}>{(disp as any).blogSubtitle}</p>}
              </div>
              <div className="py-20 text-center text-muted-foreground">
                <FileText className="w-10 h-10 mx-auto mb-3 opacity-20" />
                <p className="text-sm font-medium">Aucun article pour le moment.</p>
                <p className="text-xs mt-1 opacity-60">Les articles de blog apparaîtront ici dès leur publication.</p>
              </div>
            </div>
          );
          // ── Card grid with inline reader ──
          const BLOG_PAGE_SIZE = 6;
          const filteredPosts  = blogSearch.trim() ? posts.filter((p: any) => (p.title + ' ' + (p.intro ?? '') + ' ' + (p.body ?? '')).toLowerCase().includes(blogSearch.toLowerCase())) : posts;
          const totalBlogPages = Math.ceil(filteredPosts.length / BLOG_PAGE_SIZE);
          const safeBlogPage   = Math.min(blogPage, Math.max(0, totalBlogPages - 1));
          const pagePosts      = filteredPosts.slice(safeBlogPage * BLOG_PAGE_SIZE, (safeBlogPage + 1) * BLOG_PAGE_SIZE);
          return (
            <div className="space-y-6">
            <div>
              <h2 className={_bts.align ? (_bts.align === 'right' ? 'text-right' : _bts.align === 'left' ? 'text-left' : 'text-center') : h2AlignCls} style={(() => ({ fontFamily: _bts.font || (disp as any).globalFontFamily || undefined, fontSize: _bts.size ? (_szM[_bts.size] ?? undefined) : (_gh2Size ? (_szM[_gh2Size] ?? undefined) : undefined), fontWeight: _bts.bold != null ? (_bts.bold ? 700 : 400) : (_gh2Bold === false ? 400 : 700), fontStyle: (_bts.italic ?? _gh2Italic) ? 'italic' : undefined, textTransform: _bts.caps != null ? (_bts.caps ? 'uppercase' : undefined) : (_gh2Caps !== false ? 'uppercase' : undefined), color: _bts.color || ((disp as any).h2Color || (disp as any).globalTitleColor) || undefined }))()}>{(disp as any).blogTitle || _tabSeo.h1 || 'Blog'}</h2>
              {(disp as any).blogSubtitle && <p className={`text-sm mt-1 ${_bss.align ? (_bss.align === 'right' ? 'text-right' : _bss.align === 'left' ? 'text-left' : 'text-center') : h2AlignCls}`} style={(() => ({ fontFamily: _bss.font || (disp as any).globalFontFamily || undefined, fontSize: _bss.size ? (_szM[_bss.size] ?? undefined) : undefined, fontWeight: _bss.bold != null ? (_bss.bold ? 700 : 400) : undefined, fontStyle: _bss.italic ? 'italic' : undefined, textTransform: _bss.caps ? 'uppercase' : undefined, color: _bss.color || ((disp as any).h3Color || (disp as any).globalTitleColor) || undefined }))()}>{(disp as any).blogSubtitle}</p>}
              {posts.length > 0 && <p className={`text-xs text-muted-foreground mt-1 ${h2AlignCls}`}>{blogSearch.trim() ? `${filteredPosts.length} sur ${posts.length}` : posts.length} article{posts.length > 1 ? 's' : ''}</p>}
            </div>
            {posts.length > 3 && (
              <div className="relative max-w-sm">
                <input type="text" value={blogSearch} onChange={e => { setBlogSearch(e.target.value); setBlogPage(0); }}
                  placeholder="Rechercher un article…"
                  className="w-full pl-9 pr-3 py-2 text-sm border border-border rounded-xl bg-background focus:outline-none focus:ring-2 focus:ring-accent/50" />
                <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {filteredPosts.length === 0 && (
                <div className="col-span-full py-16 text-center text-muted-foreground">
                  <p className="text-sm font-medium">Aucun article pour « {blogSearch} ».</p>
                  <button type="button" onClick={() => setBlogSearch('')} className="mt-3 text-xs underline hover:text-foreground transition-colors">Effacer la recherche</button>
                </div>
              )}
              {pagePosts.map(post => {
                const isOpen = post.id === selectedPostId;
                return (
                  <article
                    key={post.id}
                    data-post-id={post.id}
                    className={`border border-border bg-card overflow-hidden transition-shadow ${isOpen ? 'col-span-full' : 'flex flex-col group cursor-pointer hover:shadow-md'}`}
                    style={{ borderRadius: _cardRad ? _cardRad + 'px' : undefined }}
                    onClick={isOpen ? undefined : () => setSelectedPostId(post.id)}
                  >
                    {isOpen ? (
                      <>
                        {post.coverImage ? (
                          <div className="relative">
                            <div className="w-full overflow-hidden" style={{ borderTopLeftRadius: _cardRad + 'px', borderTopRightRadius: _cardRad + 'px', maxHeight: 400 }}>
                              <img src={post.coverImage} alt={post.title} className="w-full object-cover" style={{ maxHeight: 400 }} />
                            </div>
                            <button type="button" onClick={() => setSelectedPostId(null)} className="absolute top-3 right-3 w-8 h-8 rounded-full bg-black/40 backdrop-blur-sm flex items-center justify-center hover:bg-black/60 transition-colors text-white">
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        ) : null}
                        <div className="p-6 sm:p-8">
                          <div className="flex items-start justify-between gap-4 mb-2">
                            <h2 className={`text-2xl ${h2BoldCls} text-foreground leading-tight`} style={h2InlineStyle}>{post.title}</h2>
                            {!post.coverImage && (
                              <button type="button" onClick={() => setSelectedPostId(null)} className="shrink-0 w-8 h-8 rounded-full bg-muted flex items-center justify-center hover:bg-border transition-colors">
                                <X className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground mb-6 opacity-60">
                            {(() => { try { return new Date(post.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }); } catch { return ''; } })()}
                          </p>
                          {post.intro && <p className="text-base font-medium text-foreground/80 leading-relaxed mb-6 border-l-4 border-border pl-4">{renderLinkedText(post.intro, brandPrimary, setTab)}</p>}
                          {post.body && <p className="text-base text-foreground leading-relaxed whitespace-pre-wrap mb-8">{renderLinkedText(post.body, brandPrimary, setTab)}</p>}
                          {(post.sections ?? []).map(section => (
                            <div key={section.id} className="mb-8">
                              {section.image && <div className="w-full rounded-xl overflow-hidden mb-4"><img src={section.image} alt="" className="w-full object-cover max-h-96" loading="lazy" /></div>}
                              {section.text && <p className="text-base text-foreground leading-relaxed whitespace-pre-wrap">{renderLinkedText(section.text, brandPrimary, setTab)}</p>}
                            </div>
                          ))}
                           <PostShareBar title={post.title} />
                        </div>
                      </>
                    ) : (
                      <>
                        {post.coverImage && (
                          <div className="aspect-video w-full overflow-hidden relative">
                            <img src={post.coverImage} alt={post.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" loading="lazy" />
                            <div className="absolute inset-0 bg-black/0 group-hover:bg-black/25 transition-colors flex items-center justify-center">
                              <span className="w-10 h-10 rounded-full bg-white/90 backdrop-blur-sm flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shadow-lg">
                                <Eye className="w-5 h-5 text-foreground" />
                              </span>
                            </div>
                          </div>
                        )}
                        <div className="p-5 flex flex-col flex-1">
                          <h3 className="font-semibold text-foreground leading-snug mb-2">{post.title}</h3>
                          {post.intro && <p className="text-sm font-medium text-foreground/70 leading-relaxed mb-2 line-clamp-2">{stripLinks(post.intro)}</p>}
                          {post.body && <p className="text-sm text-muted-foreground leading-relaxed line-clamp-3 flex-1 whitespace-pre-wrap">{stripLinks(post.body)}</p>}
                          {(post.sections ?? []).length > 0 && (
                            <div className="flex flex-wrap gap-1.5 mt-3">
                              {(post.sections ?? []).filter(s => s.image).slice(0, 3).map(s => (
                                <img key={s.id} src={s.image} alt="" className="w-10 h-8 object-cover rounded" loading="lazy" />
                              ))}
                              {(post.sections ?? []).length > 3 && <span className="text-xs text-muted-foreground self-center">+{(post.sections ?? []).length - 3} photo{(post.sections ?? []).length - 3 > 1 ? 's' : ''}</span>}
                            </div>
                          )}
                          <div className="flex items-center justify-between mt-3">
                            <div className="flex items-center gap-2 text-xs text-muted-foreground opacity-60">
                              <span>{(() => { try { return new Date(post.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }); } catch { return ''; } })()}</span>
                              {(() => { const words = [post.intro, post.body, ...(post.sections ?? []).map((s: any) => s.text)].filter(Boolean).join(' ').split(/\s+/).length; const mins = Math.max(1, Math.round(words / 200)); return <span>· {mins} min</span>; })()}
                            </div>
                            <button type="button" onClick={e => { e.stopPropagation(); setSelectedPostId(post.id); }} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors px-2 py-1 rounded-lg hover:bg-muted">
                              <Eye className="w-3.5 h-3.5" />
                              Lire
                            </button>
                          </div>
                        </div>
                      </>
                    )}
                  </article>
                );
              })}
            </div>
            {totalBlogPages > 1 && (
              <div className="flex items-center justify-center gap-1.5 pt-2">
                <button
                  disabled={safeBlogPage === 0}
                  onClick={() => { setBlogPage(safeBlogPage - 1); setSelectedPostId(null); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
                  className="w-8 h-8 flex items-center justify-center rounded-lg border border-border bg-card hover:bg-muted disabled:opacity-40 transition-colors">
                  <ChevronLeft className="w-4 h-4" />
                </button>
                {Array.from({ length: totalBlogPages }, (_, i) => (
                  <button key={i}
                    onClick={() => { setBlogPage(i); setSelectedPostId(null); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
                    className={`w-8 h-8 flex items-center justify-center rounded-lg text-sm font-medium border transition-colors ${safeBlogPage === i ? 'bg-accent text-accent-foreground border-accent' : 'border-border bg-card hover:bg-muted text-foreground'}`}>
                    {i + 1}
                  </button>
                ))}
                <button
                  disabled={safeBlogPage >= totalBlogPages - 1}
                  onClick={() => { setBlogPage(safeBlogPage + 1); setSelectedPostId(null); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
                  className="w-8 h-8 flex items-center justify-center rounded-lg border border-border bg-card hover:bg-muted disabled:opacity-40 transition-colors">
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
            {/* ── Blog info cards ── */}
            {(() => {
              const _blogDef = (disp as any).blogCardDefaults ?? {};
              const _bics: any[] = (() => { try { const r = (disp as any).blogInfoCards; return Array.isArray(r) ? r : []; } catch { return []; } })().map((c: any) => ({ ...c, titleSize: c.titleSize || _blogDef.titleSize || '', textSize: c.textSize || _blogDef.textSize || '' }));
              if (!_bics.length) return null;
              return <InfoPageBlocks content={JSON.stringify({ __infoPage: true, infoCards: _bics })} icoH2BoxStyle={icoH2BoxStyle} icoH3BoxStyle={icoH3BoxStyle} icoH2IcnCls={icoH2IcnCls} icoH3IcnCls={icoH3IcnCls} icoH2Cls={icoH2Cls} icoH3Cls={icoH3Cls} h2Align={_h2a} h3Align={_h3a} altSectionColor={brandPrimary} cardRadius={_cardRad} sectionSpacing={(disp as any).sectionSpacing ?? 40} />;
            })()}
            </div>
          );
        })()}

        {/* ── Guide tab ── */}
        {tab === 'guide' && (() => {
          type FtSection = { id: string; image: string; text: string };
          type FtPost = { id: string; title: string; coverImage: string; intro?: string; body: string; sections?: FtSection[]; createdAt: string };
          const posts: FtPost[] = guidePosts as FtPost[];
          const _szM2: Record<string,string> = { xs:'0.75rem', sm:'0.875rem', base:'1rem', lg:'1.125rem', xl:'1.25rem', '2xl':'1.5rem', '3xl':'1.875rem' };
          const _gts = (disp as any).guideTitleStyle ?? {};
          const _gss = (disp as any).guideSubtitleStyle ?? {};
          if (posts.length === 0) return (
            <div className="space-y-6">
              <div>
                <h2 className={_gts.align ? (_gts.align === 'right' ? 'text-right' : _gts.align === 'left' ? 'text-left' : 'text-center') : h2AlignCls} style={(() => ({ fontFamily: _gts.font || (disp as any).globalFontFamily || undefined, fontSize: _gts.size ? (_szM2[_gts.size] ?? undefined) : (_gh2Size ? (_szM2[_gh2Size] ?? undefined) : undefined), fontWeight: _gts.bold != null ? (_gts.bold ? 700 : 400) : (_gh2Bold === false ? 400 : 700), fontStyle: (_gts.italic ?? _gh2Italic) ? 'italic' : undefined, textTransform: _gts.caps != null ? (_gts.caps ? 'uppercase' : undefined) : (_gh2Caps !== false ? 'uppercase' : undefined), color: _gts.color || ((disp as any).h2Color || (disp as any).globalTitleColor) || undefined }))()}>{(disp as any).guideTitle || _tabSeo.h1 || 'Guide'}</h2>
                {(disp as any).guideSubtitle && <p className={`text-sm mt-1 ${_gss.align ? (_gss.align === 'right' ? 'text-right' : _gss.align === 'left' ? 'text-left' : 'text-center') : h2AlignCls}`} style={(() => ({ fontFamily: _gss.font || (disp as any).globalFontFamily || undefined, fontSize: _gss.size ? (_szM2[_gss.size] ?? undefined) : undefined, fontWeight: _gss.bold != null ? (_gss.bold ? 700 : 400) : undefined, fontStyle: _gss.italic ? 'italic' : undefined, textTransform: _gss.caps ? 'uppercase' : undefined, color: _gss.color || ((disp as any).h3Color || (disp as any).globalTitleColor) || undefined }))()}>{(disp as any).guideSubtitle}</p>}
              </div>
              <div className="py-20 text-center text-muted-foreground">
                <BookOpen className="w-10 h-10 mx-auto mb-3 opacity-20" />
                <p className="text-sm font-medium">Aucun guide pour le moment.</p>
                <p className="text-xs mt-1 opacity-60">Les guides et conseils apparaîtront ici dès leur publication.</p>
              </div>
            </div>
          );
          // ── Card grid with inline reader ──
          const GUIDE_PAGE_SIZE  = 6;
          const filteredPosts    = guideSearch.trim() ? posts.filter((p: any) => (p.title + ' ' + (p.intro ?? '') + ' ' + (p.body ?? '')).toLowerCase().includes(guideSearch.toLowerCase())) : posts;
          const totalGuidePages  = Math.ceil(filteredPosts.length / GUIDE_PAGE_SIZE);
          const safeGuidePage    = Math.min(guidePage, Math.max(0, totalGuidePages - 1));
          const pagePosts        = filteredPosts.slice(safeGuidePage * GUIDE_PAGE_SIZE, (safeGuidePage + 1) * GUIDE_PAGE_SIZE);
          return (
            <div className="space-y-6">
            <div>
              <h2 className={_gts.align ? (_gts.align === 'right' ? 'text-right' : _gts.align === 'left' ? 'text-left' : 'text-center') : h2AlignCls} style={(() => ({ fontFamily: _gts.font || (disp as any).globalFontFamily || undefined, fontSize: _gts.size ? (_szM2[_gts.size] ?? undefined) : (_gh2Size ? (_szM2[_gh2Size] ?? undefined) : undefined), fontWeight: _gts.bold != null ? (_gts.bold ? 700 : 400) : (_gh2Bold === false ? 400 : 700), fontStyle: (_gts.italic ?? _gh2Italic) ? 'italic' : undefined, textTransform: _gts.caps != null ? (_gts.caps ? 'uppercase' : undefined) : (_gh2Caps !== false ? 'uppercase' : undefined), color: _gts.color || ((disp as any).h2Color || (disp as any).globalTitleColor) || undefined }))()}>{(disp as any).guideTitle || _tabSeo.h1 || 'Guide'}</h2>
              {(disp as any).guideSubtitle && <p className={`text-sm mt-1 ${_gss.align ? (_gss.align === 'right' ? 'text-right' : _gss.align === 'left' ? 'text-left' : 'text-center') : h2AlignCls}`} style={(() => ({ fontFamily: _gss.font || (disp as any).globalFontFamily || undefined, fontSize: _gss.size ? (_szM2[_gss.size] ?? undefined) : undefined, fontWeight: _gss.bold != null ? (_gss.bold ? 700 : 400) : undefined, fontStyle: _gss.italic ? 'italic' : undefined, textTransform: _gss.caps ? 'uppercase' : undefined, color: _gss.color || ((disp as any).h3Color || (disp as any).globalTitleColor) || undefined }))()}>{(disp as any).guideSubtitle}</p>}
              {posts.length > 0 && <p className={`text-xs text-muted-foreground mt-1 ${h2AlignCls}`}>{guideSearch.trim() ? `${filteredPosts.length} sur ${posts.length}` : posts.length} guide{posts.length > 1 ? 's' : ''}</p>}
            </div>
            {posts.length > 3 && (
              <div className="relative max-w-sm">
                <input type="text" value={guideSearch} onChange={e => { setGuideSearch(e.target.value); setGuidePage(0); }}
                  placeholder="Rechercher un guide…"
                  className="w-full pl-9 pr-3 py-2 text-sm border border-border rounded-xl bg-background focus:outline-none focus:ring-2 focus:ring-accent/50" />
                <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {filteredPosts.length === 0 && (
                <div className="col-span-full py-16 text-center text-muted-foreground">
                  <p className="text-sm font-medium">Aucun guide pour « {guideSearch} ».</p>
                  <button type="button" onClick={() => setGuideSearch('')} className="mt-3 text-xs underline hover:text-foreground transition-colors">Effacer la recherche</button>
                </div>
              )}
              {pagePosts.map(post => {
                const isOpen = post.id === selectedPostId;
                return (
                  <article
                    key={post.id}
                    data-post-id={post.id}
                    className={`border border-border bg-card overflow-hidden transition-shadow ${isOpen ? 'col-span-full' : 'flex flex-col group cursor-pointer hover:shadow-md'}`}
                    style={{ borderRadius: _cardRad ? _cardRad + 'px' : undefined }}
                    onClick={isOpen ? undefined : () => setSelectedPostId(post.id)}
                  >
                    {isOpen ? (
                      <>
                        {post.coverImage ? (
                          <div className="relative">
                            <div className="w-full overflow-hidden" style={{ borderTopLeftRadius: _cardRad + 'px', borderTopRightRadius: _cardRad + 'px', maxHeight: 400 }}>
                              <img src={post.coverImage} alt={post.title} className="w-full object-cover" style={{ maxHeight: 400 }} />
                            </div>
                            <button type="button" onClick={() => setSelectedPostId(null)} className="absolute top-3 right-3 w-8 h-8 rounded-full bg-black/40 backdrop-blur-sm flex items-center justify-center hover:bg-black/60 transition-colors text-white">
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        ) : null}
                        <div className="p-6 sm:p-8">
                          <div className="flex items-start justify-between gap-4 mb-1">
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-muted text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                              <BookOpen className="w-3 h-3" />Guide
                            </span>
                            {!post.coverImage && (
                              <button type="button" onClick={() => setSelectedPostId(null)} className="shrink-0 w-8 h-8 rounded-full bg-muted flex items-center justify-center hover:bg-border transition-colors">
                                <X className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                          <div className="flex items-start justify-between gap-4 mb-2">
                            <h2 className={`text-2xl ${h2BoldCls} text-foreground leading-tight`} style={h2InlineStyle}>{post.title}</h2>
                          </div>
                          <p className="text-xs text-muted-foreground mb-6 opacity-60">
                            {(() => { try { return new Date(post.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }); } catch { return ''; } })()}
                          </p>
                          {post.intro && <p className="text-base font-medium text-foreground/80 leading-relaxed mb-6 border-l-4 border-border pl-4">{renderLinkedText(post.intro, brandPrimary, setTab)}</p>}
                          {post.body && <p className="text-base text-foreground leading-relaxed whitespace-pre-wrap mb-8">{renderLinkedText(post.body, brandPrimary, setTab)}</p>}
                          {(post.sections ?? []).map(section => (
                            <div key={section.id} className="mb-8">
                              {section.image && <div className="w-full rounded-xl overflow-hidden mb-4"><img src={section.image} alt="" className="w-full object-cover max-h-96" loading="lazy" /></div>}
                              {section.text && <p className="text-base text-foreground leading-relaxed whitespace-pre-wrap">{renderLinkedText(section.text, brandPrimary, setTab)}</p>}
                            </div>
                          ))}
                           <PostShareBar title={post.title} />
                        </div>
                      </>
                    ) : (
                       <>
                         {post.coverImage && (
                           <div className="aspect-video w-full overflow-hidden relative">
                             <img src={post.coverImage} alt={post.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" loading="lazy" />
                             <div className="absolute inset-0 bg-black/0 group-hover:bg-black/25 transition-colors flex items-center justify-center">
                               <span className="w-10 h-10 rounded-full bg-white/90 backdrop-blur-sm flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shadow-lg">
                                 <Eye className="w-5 h-5 text-foreground" />
                               </span>
                             </div>
                           </div>
                         )}
                         <div className="p-5 flex flex-col flex-1">
                           <span className="inline-flex items-center self-start gap-1 px-2 py-0.5 mb-2 rounded-full bg-muted text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                             <BookOpen className="w-2.5 h-2.5" />Guide
                           </span>
                           <h3 className="font-semibold text-foreground leading-snug mb-2">{post.title}</h3>
                           {post.intro && <p className="text-sm font-medium text-foreground/70 leading-relaxed mb-2 line-clamp-2">{stripLinks(post.intro)}</p>}
                           {post.body && <p className="text-sm text-muted-foreground leading-relaxed line-clamp-3 flex-1 whitespace-pre-wrap">{stripLinks(post.body)}</p>}
                           {(post.sections ?? []).length > 0 && (
                             <div className="flex flex-wrap gap-1.5 mt-3">
                               {(post.sections ?? []).filter(s => s.image).slice(0, 3).map(s => (
                                 <img key={s.id} src={s.image} alt="" className="w-10 h-8 object-cover rounded" loading="lazy" />
                               ))}
                               {(post.sections ?? []).length > 3 && <span className="text-xs text-muted-foreground self-center">+{(post.sections ?? []).length - 3} photo{(post.sections ?? []).length - 3 > 1 ? 's' : ''}</span>}
                             </div>
                           )}
                           <div className="flex items-center justify-between mt-auto pt-3">
                             <p className="text-xs text-muted-foreground opacity-60">
                               {(() => { try { return new Date(post.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }); } catch { return ''; } })()}
                             </p>
                             <button type="button" onClick={e => { e.stopPropagation(); setSelectedPostId(post.id); }} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors px-2 py-1 rounded-lg hover:bg-muted">
                               <Eye className="w-3.5 h-3.5" />
                               Lire
                             </button>
                           </div>
                         </div>
                       </>
                     )}
                  </article>
                );
              })}
            </div>
            {totalGuidePages > 1 && (
              <div className="flex items-center justify-center gap-1.5 pt-2">
                <button
                  disabled={safeGuidePage === 0}
                  onClick={() => { setGuidePage(safeGuidePage - 1); setSelectedPostId(null); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
                  className="w-8 h-8 flex items-center justify-center rounded-lg border border-border bg-card hover:bg-muted disabled:opacity-40 transition-colors">
                  <ChevronLeft className="w-4 h-4" />
                </button>
                {Array.from({ length: totalGuidePages }, (_, i) => (
                  <button key={i}
                    onClick={() => { setGuidePage(i); setSelectedPostId(null); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
                    className={`w-8 h-8 flex items-center justify-center rounded-lg text-sm font-medium border transition-colors ${safeGuidePage === i ? 'bg-accent text-accent-foreground border-accent' : 'border-border bg-card hover:bg-muted text-foreground'}`}>
                    {i + 1}
                  </button>
                ))}
                <button
                  disabled={safeGuidePage >= totalGuidePages - 1}
                  onClick={() => { setGuidePage(safeGuidePage + 1); setSelectedPostId(null); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
                  className="w-8 h-8 flex items-center justify-center rounded-lg border border-border bg-card hover:bg-muted disabled:opacity-40 transition-colors">
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
            {/* ── Guide info cards ── */}
            {(() => {
              const _guideDef = (disp as any).guideCardDefaults ?? {};
              const _gics: any[] = (() => { try { const r = (disp as any).guideInfoCards; return Array.isArray(r) ? r : []; } catch { return []; } })().map((c: any) => ({ ...c, titleSize: c.titleSize || _guideDef.titleSize || '', textSize: c.textSize || _guideDef.textSize || '' }));
              if (!_gics.length) return null;
              return <InfoPageBlocks content={JSON.stringify({ __infoPage: true, infoCards: _gics })} icoH2BoxStyle={icoH2BoxStyle} icoH3BoxStyle={icoH3BoxStyle} icoH2IcnCls={icoH2IcnCls} icoH3IcnCls={icoH3IcnCls} icoH2Cls={icoH2Cls} icoH3Cls={icoH3Cls} h2Align={_h2a} h3Align={_h3a} altSectionColor={brandPrimary} cardRadius={_cardRad} sectionSpacing={(disp as any).sectionSpacing ?? 40} />;
            })()}
            </div>
          );
        })()}

        {/* ── Custom pages ── */}
        {(customPages as any[]).map(p => tab === p.slug && (
          <div key={p.id} className="max-w-none text-foreground">
            {(() => {
              let tb: boolean | undefined, tc: boolean | undefined, isInfo = false;
              try { const c = JSON.parse(p.content || '{}'); tb = c.titleBold !== undefined ? !!c.titleBold : undefined; tc = c.titleCaps !== undefined ? !!c.titleCaps : undefined; isInfo = c.__infoPage === true; } catch {}
              if (isInfo) return null;
              const _m: Record<string,string> = { xs:'0.75rem', sm:'0.875rem', base:'1rem', lg:'1.125rem', xl:'1.25rem', '2xl':'1.5rem', '3xl':'1.875rem' };
              const _pgH2Sz = ((disp as any).h2Size || (disp as any).globalTitleSize || '') as string;
              return (
                <h2
                  className={`text-xl mb-6 tracking-wide ${h2AlignCls}`}
                  style={{
                    fontFamily:    (disp as any).globalFontFamily || undefined,
                    fontWeight:    tb != null ? (tb ? 700 : 400) : ((disp as any).h2Bold === false ? 400 : 700),
                    textTransform: (tc ?? ((disp as any).h2Caps !== false)) ? 'uppercase' : undefined,
                    color:         ((disp as any).h2Color || (disp as any).globalTitleColor) || undefined,
                    fontSize:      _pgH2Sz ? (_m[_pgH2Sz] ?? undefined) : undefined,
                  }}
                >{p.title}</h2>
              );
            })()}
            <InfoPageBlocks content={p.content ?? null} icoH2BoxStyle={icoH2BoxStyle} icoH3BoxStyle={icoH3BoxStyle} icoH2IcnCls={icoH2IcnCls} icoH3IcnCls={icoH3IcnCls} icoH2Cls={icoH2Cls} icoH3Cls={icoH3Cls} h2Align={_h2a} h3Align={_h3a} altSectionColor={brandPrimary} cardRadius={_cardRad} sectionSpacing={(disp as any).sectionSpacing ?? 40} />
          </div>
        ))}
      </div>

      {/* ── Homepage middle sections — rendered in homeSectionOrder ── */}
      {tab === 'annonces' && (() => {
        const _sectionOrder: string[] = (disp as any).homeSectionOrder ?? ['whyus', 'infocards'];
        const _whyus = (
          <div key="whyus" className="w-full bg-white dark:bg-card border-t border-border/40 py-12">
            <div className="max-w-[1320px] mx-auto px-4 sm:px-6">
              <h2 className={`text-xl mb-6 ${h2AlignCls} tracking-wide`} style={(() => {
                const _wm: Record<string,string> = { xs:'0.75rem', sm:'0.875rem', base:'1rem', lg:'1.125rem', xl:'1.25rem', '2xl':'1.5rem', '3xl':'1.875rem' };
                return { fontFamily: (disp as any).whySectionFont || (disp as any).globalFontFamily || undefined, fontSize: (disp as any).whySectionSize ? (_wm[(disp as any).whySectionSize] ?? undefined) : (((disp as any).h2Size || (disp as any).globalTitleSize) ? (_wm[((disp as any).h2Size || (disp as any).globalTitleSize) as string] ?? undefined) : undefined), fontWeight: (disp as any).whySectionBold != null ? ((disp as any).whySectionBold ? 700 : 400) : ((disp as any).h2Bold === false ? 400 : 700), fontStyle: ((disp as any).whySectionItalic ?? (disp as any).h2Italic) ? 'italic' : undefined, textTransform: ((disp as any).whySectionCaps != null ? (disp as any).whySectionCaps : (disp as any).h2Caps !== false) ? 'uppercase' : undefined, color: ((disp as any).h2Color || (disp as any).globalTitleColor) || undefined };
              })()}>
                Pourquoi nous choisir ?
              </h2>
              {whyDisplayMode === 'paragraph' ? (
                <p className="max-w-2xl mx-auto text-center whitespace-pre-wrap leading-relaxed" style={{
                  fontWeight: whyParaStyle.bold != null ? (whyParaStyle.bold ? '700' : '400') : undefined,
                  fontStyle: whyParaStyle.italic != null ? (whyParaStyle.italic ? 'italic' : 'normal') : undefined,
                  fontFamily: whyParaStyle.font || undefined,
                  fontSize: WHY_SIZE_MAP[whyParaStyle.size] || undefined,
                  color: 'var(--muted-foreground)',
                }}>
                  {whyParagraph || DEFAULT_WHY_ITEMS.map(i => i.title).join(' · ')}
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6">
                  {whyChooseUs.map((item, i) => (
                    <div key={i} className="flex gap-5 px-6 py-8 border border-border bg-background" style={_cardRadStyle}>
                      <div className={`flex-shrink-0 w-14 h-14 flex items-center justify-center rounded-2xl ${!_resolvedBg && !_resolvedFg ? 'bg-gray-100 text-gray-400' : ''}`} style={_icoColorSt}>
                        {renderWhyIcon(item.icon || 'Star', 'w-7 h-7')}
                      </div>
                      <div className="pt-1">
                        <p style={{
                          fontWeight: (() => { const b = item.bold ?? whyTitleStyle.bold; return b != null ? (b ? '700' : '400') : undefined; })(),
                          fontStyle: whyTitleStyle.italic != null ? (whyTitleStyle.italic ? 'italic' : 'normal') : undefined,
                          fontFamily: whyTitleStyle.font || undefined,
                          fontSize: WHY_SIZE_MAP[whyTitleStyle.size] || undefined,
                          textTransform: item.caps != null ? (item.caps ? 'uppercase' : 'none') : undefined,
                          letterSpacing: item.caps ? '0.05em' : undefined,
                        }}>{item.title}</p>
                        {item.text && <p style={{
                          fontWeight: whyTextStyle.bold != null ? (whyTextStyle.bold ? '700' : '400') : undefined,
                          fontStyle: whyTextStyle.italic != null ? (whyTextStyle.italic ? 'italic' : 'normal') : undefined,
                          fontFamily: whyTextStyle.font || undefined,
                          fontSize: WHY_SIZE_MAP[whyTextStyle.size] || undefined,
                          color: 'var(--muted-foreground)',
                          marginTop: '0.3rem',
                          lineHeight: '1.65',
                        }}>{item.text}</p>}
                        {item.ctaUrl && item.ctaLabel && (
                          <a href={item.ctaUrl} {...(/^https?:\/\//.test(item.ctaUrl) ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                            className="inline-flex items-center gap-1 mt-2 text-xs font-semibold transition-colors"
                            style={{ color: brandPrimary || 'hsl(var(--accent))' }}>
                            {item.ctaLabel} →
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        );
        const _aprDef = (disp as any).aproposCardDefaults ?? {};
        const _homeInfoCards: any[] = (Array.isArray((disp as any).homeInfoCards) ? (disp as any).homeInfoCards : []).map((c: any) => ({ ...c, titleSize: c.titleSize || _aprDef.titleSize || '', textSize: c.textSize || _aprDef.textSize || '' }));

        // ── Build rendering groups ───────────────────────────────────────────────
        // Rules:
        //  • Each non-FAQ, non-divider card → its own 'single' entry (H2 = new band).
        //  • FAQ cards are grouped by sectionTitle:
        //      – A FAQ with a non-empty sectionTitle starts a NEW colour band.
        //      – A FAQ with a blank sectionTitle continues the current band.
        //    This lets dealers have one H2 heading over many Q&As, or split Q&As
        //    into multiple distinct sections each with their own H2 + background.
        //  • Divider cards → 'divider' entry (thin rule, no colour band).
        type _FaqStyle = { font: string; size: string; bold?: boolean; italic?: boolean; caps?: boolean; color?: string };
        type _IG =
          | { kind: 'single'; card: any }
          | { kind: 'faqs'; sectionTitle: string; sectionSubtitle: string; sectionTitleStyle: _FaqStyle; cards: any[] }
          | { kind: 'divider' };
        const _cardGroups: _IG[] = [];
        let _faqSec: { sectionTitle: string; sectionSubtitle: string; sectionTitleStyle: _FaqStyle; cards: any[] } | null = null;
        const _flushFaq = () => {
          if (_faqSec && _faqSec.cards.length > 0) {
            _cardGroups.push({ kind: 'faqs', ..._faqSec });
            _faqSec = null;
          }
        };
        for (const c of _homeInfoCards) {
          if (c.size === 'faq') {
            const _hasNewTitle = !!(c.sectionTitle?.trim());
            if (_faqSec === null || _hasNewTitle) {
              _flushFaq();
              _faqSec = {
                sectionTitle: c.sectionTitle || '',
                sectionSubtitle: c.sectionSubtitle || '',
                sectionTitleStyle: { font: c.sectionTitleFont || '', size: c.sectionTitleSize || '', bold: c.sectionTitleBold, italic: c.sectionTitleItalic, caps: c.sectionTitleCaps, color: c.sectionTitleColor || '' },
                cards: [c],
              };
            } else {
              _faqSec.cards.push(c);
            }
          } else {
            _flushFaq();
            if (c.size === 'divider') _cardGroups.push({ kind: 'divider' });
            else                      _cardGroups.push({ kind: 'single', card: c });
          }
        }
        _flushFaq();

        // ── Global-alternating section backgrounds ───────────────────────────────
        // One colour counter flows across the whole page:
        //   whyus (always white, global idx 0)
        //   → each infocard band (single cards + ONE faq group; dividers skipped)
        //   → horaires → avis → contenus
        const _infocardsPos    = _sectionOrder.indexOf('infocards');
        const _whyusPos        = _sectionOrder.indexOf('whyus');
        const _whyusBeforeInfo = _whyusPos >= 0 && (_infocardsPos < 0 || _whyusPos < _infocardsPos);
        const _colorOffset     = _whyusBeforeInfo ? 1 : 0;

        const _accentBg = _pageBackground
          ? { cls: '', style: { backgroundColor: _pageBackground } as React.CSSProperties }
          : { cls: 'bg-muted/30', style: undefined as React.CSSProperties | undefined };
        const _whiteBg  = { cls: 'bg-white', style: undefined as React.CSSProperties | undefined };
        const _sectionBg = (gIdx: number) => gIdx % 2 === 0 ? _whiteBg : _accentBg;

        // Assign colour indices — dividers consume no slot
        let _nextColorIdx = _colorOffset;
        const _coloredGroups = _cardGroups.map(grp => ({
          grp,
          colorIdx: grp.kind === 'divider' ? -1 : _nextColorIdx++,
        }));
        const _bottomColorIdx = _nextColorIdx;

        const _infocards = _coloredGroups.length > 0 ? (
          <React.Fragment key="infocards">
            {_coloredGroups.map(({ grp, colorIdx }, i) => {
              if (grp.kind === 'divider') {
                return <div key={`div-${i}`} className="w-full border-t border-border/60" />;
              }
              const _bg = _sectionBg(colorIdx);
              if (grp.kind === 'faqs') {
                const { sectionTitle, sectionSubtitle, sectionTitleStyle } = grp;
                const _szMap: Record<string,string> = { xs:'0.75rem', sm:'0.875rem', base:'1rem', lg:'1.125rem', xl:'1.25rem', '2xl':'1.5rem', '3xl':'1.875rem' };
                // Global H2 defaults — per-card overrides apply only when explicitly set (non-undefined)
                const _gH2bold   = (disp as any).h2Bold !== false;          // h2Bold defaults true
                const _gH2italic = !!(disp as any).h2Italic;
                const _gH2caps   = !!(disp as any).h2Caps;
                const _gH2size   = ((disp as any).h2Size || (disp as any).globalTitleSize || '') as string;
                const _gH2color  = ((disp as any).h2Color || (disp as any).globalTitleColor || '') as string;
                const _gH2font   = ((disp as any).globalFontFamily || '') as string;
                const _effBold   = sectionTitleStyle.bold   !== undefined ? sectionTitleStyle.bold   : _gH2bold;
                const _effItalic = sectionTitleStyle.italic !== undefined ? sectionTitleStyle.italic : _gH2italic;
                const _effCaps   = sectionTitleStyle.caps   !== undefined ? sectionTitleStyle.caps   : _gH2caps;
                const _effSize   = sectionTitleStyle.size || _gH2size;
                const _effFont   = sectionTitleStyle.font || _gH2font;
                const _effColor  = sectionTitleStyle.color || _gH2color;
                const _hStyle: React.CSSProperties = {
                  fontFamily: _effFont || undefined,
                  fontSize: _effSize ? (_szMap[_effSize] ?? undefined) : undefined,
                  fontWeight: _effBold ? 700 : 400,
                  fontStyle: _effItalic ? 'italic' : undefined,
                  textTransform: _effCaps ? 'uppercase' : undefined,
                  color: _effColor || undefined,
                };
                return (
                  <div key={`faqs-${i}`} className={`w-full border-t border-border/40 py-10 ${_bg.cls}`} style={_bg.style}>
                    <div className="max-w-[860px] mx-auto px-4 sm:px-6">
                      {sectionTitle && (
                        <div className="mb-7 text-center">
                          <h2 className="text-xl tracking-tight" style={_hStyle}>{sectionTitle}</h2>
                          {sectionSubtitle && <p className="mt-2 text-base text-foreground/60">{sectionSubtitle}</p>}
                        </div>
                      )}
                      <div className="space-y-3">
                        {grp.cards.map((c: any, fi: number) => (
                          <details key={fi} className="group border border-gray-300 overflow-hidden" style={{ borderRadius: _cardRad + 'px' }}>
                            <summary className="flex items-center justify-between gap-3 cursor-pointer list-none py-4 px-5 font-semibold select-none"
                              style={{ backgroundColor: c.bgColor || undefined, color: c.faqTextColor || undefined }}>
                              <span style={{ fontFamily: c.titleFont || undefined, fontSize: c.titleSize || undefined }}>
                                {c.title || 'Question fréquente ?'}
                              </span>
                              <ChevronDown className="w-5 h-5 flex-shrink-0 transition-transform duration-200 group-open:rotate-180" style={{ color: c.faqTextColor || undefined }} />
                            </summary>
                            {c.text && (
                              <div className="px-5 pt-3 pb-4 text-sm leading-relaxed bg-white border-t border-gray-300 text-foreground/80"
                                style={{ fontFamily: c.textFont || undefined }}>
                                {c.text}
                              </div>
                            )}
                          </details>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              }
              // Single non-FAQ card — each H2 title = its own background band
              return (
                <div key={`card-${i}`} className={`w-full border-t border-border/40 py-10 ${_bg.cls}`} style={_bg.style}>
                  <div className="max-w-[1320px] mx-auto px-4 sm:px-6">
                    <InfoPageBlocks
                      content={JSON.stringify({ __infoPage: true, infoCards: [grp.card] })}
                      icoH2BoxStyle={icoH2BoxStyle} icoH3BoxStyle={icoH3BoxStyle}
                      icoH2IcnCls={icoH2IcnCls} icoH3IcnCls={icoH3IcnCls}
                      icoH2Cls={icoH2Cls} icoH3Cls={icoH3Cls}
                      h2Align={_h2a} h3Align={_h3a}
                      altSectionColor={brandPrimary} cardRadius={_cardRad}
                      sectionSpacing={(disp as any).sectionSpacing ?? 40}
                    />
                  </div>
                </div>
              );
            })}
          </React.Fragment>
        ) : null;

        // ── Bottom sections continue the global colour counter ───────────────────
        // IMPORTANT: use the actually-visible bottom sections, not _activeBottom,
        // which is empty for the default homeSectionOrder=['whyus','infocards'].
        const _hasHorairesContent = tabBottomSecs.includes('horaires') && ((disp.showPhone && d.phone) || (disp.showEmail && d.email) || (disp.showAddress && (d.address || d.city)) || (disp.showOpeningHours && d.openingHours));
        const _hasAvis = tabBottomSecs.includes('avis') && (reviewsData as any)?.items?.length > 0;
        const _hasContenus = tabBottomSecs.includes('contenus');
        const _visibleBottomOrder = (['horaires', 'avis', 'contenus'] as const)
          .filter(k => k === 'horaires' ? _hasHorairesContent : k === 'avis' ? _hasAvis : _hasContenus);
        const _bsp = (key: 'horaires' | 'avis' | 'contenus'): { cls: string; style?: React.CSSProperties } => {
          const ki   = _visibleBottomOrder.indexOf(key);
          const base = 'w-full border-t border-border/40 py-12';
          if (ki < 0) return { cls: `${base} bg-white` };
          const bg = _sectionBg(_bottomColorIdx + ki);
          return bg.style ? { cls: base, style: bg.style } : { cls: `${base} ${bg.cls}` };
        };
        const _horaires = _hasHorairesContent ? <div key="horaires" className={_bsp('horaires').cls} style={_bsp('horaires').style}>{_renderHoraires()}</div> : null;
        const _avis = _hasAvis ? <div key="avis" className={_bsp('avis').cls} style={_bsp('avis').style}>{_renderAvis()}</div> : null;
        const _contenus = _hasContenus ? _renderContenus('contenus') : null;
        return _sectionOrder.map(sec =>
          sec === 'whyus' ? _whyus :
          sec === 'infocards' ? _infocards :
          sec === 'horaires' ? _horaires :
          sec === 'avis' ? _avis :
          sec === 'contenus' ? _contenus : null
        );
      })()}

      {/* ── Horaires & Contact — split map / details card ── */}
      {tab !== 'annonces' && tabBottomSecs.includes('horaires') && ((disp.showPhone && d.phone) || (disp.showEmail && d.email) || (disp.showAddress && (d.address || d.city)) || (disp.showOpeningHours && d.openingHours)) && (
        <div className={_bottomSectionProps('horaires').cls} style={_bottomSectionProps('horaires').style}>
          <div className="max-w-[1320px] mx-auto px-4 sm:px-6">
            <h2 className={`text-xl ${h2BoldCls} mb-6 ${h2CapsCls} tracking-wide ${h2AlignCls}`} style={h2InlineStyle}>
              Horaires & Contact
            </h2>
            <div className="overflow-hidden shadow-lg border border-border bg-white grid grid-cols-1 lg:grid-cols-2 min-h-[560px]" style={_cardRadStyle}>

              {/* Left — map (tracks selected location) */}
              <div className="relative min-h-[320px] lg:min-h-0 bg-muted">
                {(() => {
                  const loc = locations[locationIndex] ?? locations[0];
                  const locAddr = [loc.address, loc.city].filter(Boolean).join(', ');
                  // Branch with explicit coords takes priority
                  if (loc.lat && loc.lng && !isNaN(Number(loc.lat)) && !isNaN(Number(loc.lng)))
                    return <DealerMap lat={Number(loc.lat)} lng={Number(loc.lng)} />;
                  // Main location: use saved map coords if available
                  if (locationIndex === 0 && disp.mapLat != null && disp.mapLng != null)
                    return <DealerMap lat={Number(disp.mapLat)} lng={Number(disp.mapLng)} />;
                  // Fallback: geocode from address
                  if (locAddr)
                    return <DealerMapGeocoded address={locAddr} />;
                  return (
                    <div className="absolute inset-0 flex items-center justify-center bg-muted/60">
                      <div className="text-center text-muted-foreground">
                        <MapPin className="w-8 h-8 mx-auto mb-2 opacity-30" />
                        <p className="text-sm">Adresse non renseignée</p>
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Right — details */}
              <div className="flex flex-col items-center justify-center gap-6 p-8 lg:p-10 text-center">

                {/* Contact rows */}
                <div className="space-y-4 w-full">
                  {disp.showPhone && (d.phone || (locations[locationIndex]?.phone)) && (() => {
                    const displayPhone = (locations[locationIndex]?.phone) || d.phone;
                    return (
                      <a href={`tel:${displayPhone}`} className="flex flex-col items-center gap-1 group">
                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${icoH2Cls}`} style={_icoColorSt}>
                          <Phone className="w-4 h-4" />
                        </div>
                        <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Téléphone</p>
                        <p className="text-sm font-semibold text-foreground group-hover:underline" style={brandLinkStyle ?? undefined}>{displayPhone}</p>
                      </a>
                    );
                  })()}
                  {disp.showEmail && d.email && (
                    <a href={`mailto:${d.email}`} className="flex flex-col items-center gap-1 group">
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${icoH2Cls}`} style={_icoColorSt}>
                        <Mail className="w-4 h-4" />
                      </div>
                      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Email</p>
                      <p className="text-sm font-semibold text-foreground group-hover:underline" style={brandLinkStyle ?? undefined}>{d.email}</p>
                    </a>
                  )}
                  {disp.showAddress && (d.address || d.city || branches.length > 0) && (() => {
                    const loc = locations[locationIndex] ?? locations[0];
                    const total = locations.length;
                    const prev = () => setLocationIndex(i => (i - 1 + total) % total);
                    const next = () => setLocationIndex(i => (i + 1) % total);
                    return (
                      <div className="flex flex-col items-center gap-1 w-full">
                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${icoH2Cls}`} style={_icoColorSt}>
                          <MapPin className="w-4 h-4" />
                        </div>
                        <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
                          {total > 1 ? (locationIndex === 0 ? 'Siège principal' : 'Succursale') : 'Adresse'}
                        </p>
                        {/* Slider row */}
                        <div className="flex items-center justify-center gap-2 w-full">
                          {total > 1 && (
                            <button type="button" onClick={prev} aria-label="Localisation précédente"
                              className="w-7 h-7 flex items-center justify-center rounded-full border bg-white hover:opacity-80 transition-opacity flex-shrink-0"
                              style={brandPrimary ? { borderColor: brandPrimary, color: brandPrimary } : undefined}>
                              <ChevronLeft className={`w-4 h-4 ${brandPrimary ? '' : 'text-muted-foreground'}`} />
                            </button>
                          )}
                          <div className="flex-1 text-center min-w-0">
                            {total > 1 && <p className="text-[10px] font-semibold text-muted-foreground/60 uppercase tracking-wide truncate">{loc.name}</p>}
                            {loc.address && <p className="text-sm font-semibold text-foreground leading-snug">{loc.address}</p>}
                            {loc.city   && <p className="text-sm text-muted-foreground">{loc.city}</p>}
                          </div>
                          {total > 1 && (
                            <button type="button" onClick={next} aria-label="Localisation suivante"
                              className="w-7 h-7 flex items-center justify-center rounded-full border bg-white hover:opacity-80 transition-opacity flex-shrink-0"
                              style={brandPrimary ? { borderColor: brandPrimary, color: brandPrimary } : undefined}>
                              <ChevronRight className={`w-4 h-4 ${brandPrimary ? '' : 'text-muted-foreground'}`} />
                            </button>
                          )}
                        </div>
                        {/* Dot indicators */}
                        {total > 1 && (
                          <div className="flex items-center gap-1 mt-1">
                            {locations.map((_, i) => (
                              <button key={i} type="button" onClick={() => setLocationIndex(i)} aria-label={`Localisation ${i + 1}`}
                                className={`rounded-full transition-all ${i === locationIndex ? 'w-4 h-1.5 bg-primary' : 'w-1.5 h-1.5 bg-muted-foreground/30 hover:bg-muted-foreground/50'}`} />
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>

                {/* Opening hours — show branch hours when a branch is selected */}
                {disp.showOpeningHours && (() => {
                  const loc = locations[locationIndex] ?? locations[0];
                  const rawHours = loc.openingHours || '';
                  if (!rawHours) return null;
                  let rows: { day: string; open: boolean; from: string; to: string }[] = [];
                  try { rows = JSON.parse(rawHours); } catch {}
                  if (!rows.length) return null;
                  // Compute open-now status
                  const now = new Date();
                  const FR_DAYS = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
                  const todayAbbr = FR_DAYS[now.getDay()];
                  const todayRow = rows.find(r => r.day === todayAbbr);
                  let isOpenNow = false;
                  if (todayRow?.open && todayRow.from && todayRow.to) {
                    const [fh, fm] = todayRow.from.split(':').map(Number);
                    const [th, tm] = todayRow.to.split(':').map(Number);
                    const cur = now.getHours() * 60 + now.getMinutes();
                    isOpenNow = cur >= fh * 60 + (fm || 0) && cur < th * 60 + (tm || 0);
                  }
                  return (
                    <div className="w-full">
                      <div className="flex items-center justify-center gap-2 mb-3">
                        <Clock className="w-4 h-4 text-muted-foreground" />
                        <p className="text-[11px] uppercase tracking-wide text-muted-foreground font-semibold">Horaires d'ouverture</p>
                        {todayRow && (
                          <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${isOpenNow ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-600'}`}>
                            {isOpenNow ? 'Ouvert maintenant' : 'Fermé'}
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-y-1.5 gap-x-6">
                        {rows.map(r => (
                          <div key={r.day} className={`flex items-center justify-between gap-3 text-sm ${r.day === todayAbbr ? 'font-semibold' : ''}`}>
                            <span className="font-semibold text-foreground w-8 shrink-0">{r.day}</span>
                            {r.open
                              ? <span className="text-muted-foreground tabular-nums">{r.from} – {r.to}</span>
                              : <span className="text-muted-foreground/60 italic text-xs">Fermé</span>
                            }
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })()}

                {/* Get directions */}
                {(() => {
                  const loc2 = locations[locationIndex] ?? locations[0];
                  const mapsQuery = loc2.lat && loc2.lng && !isNaN(Number(loc2.lat)) && !isNaN(Number(loc2.lng))
                    ? `${loc2.lat},${loc2.lng}`
                    : encodeURIComponent([loc2.address, loc2.city].filter(Boolean).join(', '));
                  if (!mapsQuery) return null;
                  return (
                    <a
                      href={`https://www.google.com/maps/dir/?api=1&destination=${mapsQuery}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-2 px-5 py-2.5 rounded-2xl text-sm font-medium border border-border bg-background hover:bg-muted transition-colors"
                    >
                      <MapPin className="w-4 h-4 flex-shrink-0 text-muted-foreground" />
                      Itinéraire
                      <ExternalLink className="w-3.5 h-3.5 text-muted-foreground" />
                    </a>
                  );
                })()}

                {/* Book a meeting */}
                <button
                  data-dealer-cta
                  onClick={() => user ? setShowBooking(true) : setLocation('/login')}
                  className="mt-2 flex items-center gap-2 px-6 py-3 rounded-2xl font-semibold text-sm text-white shadow transition-opacity hover:opacity-90 focus:outline-none"
                  style={{ backgroundColor: brandCta ?? 'var(--accent)' }}
                >
                  <CalendarDays className="w-4 h-4 flex-shrink-0" />
                  Prendre un rendez-vous
                  <ChevronRight className="w-4 h-4 flex-shrink-0" />
                </button>

                {/* Callback request */}
                <button
                  type="button"
                  onClick={() => { setCallbackDone(false); setCallbackForm({ name: '', phone: '', email: '', vehicleInterest: '', preferredTime: '', message: '' }); setShowCallbackForm(true); }}
                  className="flex items-center gap-2 px-6 py-3 rounded-2xl font-semibold text-sm border border-border bg-background hover:bg-muted transition-colors focus:outline-none"
                >
                  <PhoneCall className="w-4 h-4 flex-shrink-0 text-muted-foreground" />
                  Être rappelé
                </button>

              </div>
            </div>
          </div>
        </div>
      )}

      {tab !== 'annonces' && tabBottomSecs.includes('avis') && (reviewsData as any)?.items?.length > 0 && (
        <div className={_bottomSectionProps('avis').cls} style={_bottomSectionProps('avis').style}>
          <div className="max-w-[1320px] mx-auto px-4 sm:px-6">
            <h2 className={`text-xl ${h2BoldCls} mb-2 ${h2CapsCls} tracking-wide ${h2AlignCls}`} style={h2InlineStyle}>
              Avis clients
            </h2>
            {avgRating != null && (
              <div className="flex items-center justify-center gap-2 mb-6">
                <div className="flex items-center gap-0.5">
                  {[1,2,3,4,5].map(i => (
                    <Star key={i} className={`w-5 h-5 ${i <= Math.round(avgRating) ? 'text-amber-400 fill-amber-400' : 'text-muted-foreground/25'}`} />
                  ))}
                </div>
                <span className="text-sm font-semibold">{avgRating.toFixed(1)}</span>
                <span className="text-sm text-muted-foreground">({reviewCount} avis)</span>
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {(reviewsData as any).items.slice(0, 6).map((r: any) => (
                <div key={r.id} className="bg-card border border-border rounded-2xl px-5 py-4" style={_cardRadStyle}>
                  <div className="flex items-center gap-3 mb-2">
                    <div className="w-9 h-9 rounded-full bg-primary flex items-center justify-center text-primary-foreground text-xs font-bold flex-shrink-0">
                      {(r.userName ?? 'U').charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{r.userName ?? 'Utilisateur'}</p>
                      <div className="flex items-center gap-0.5">
                        {[1,2,3,4,5].map(i => (
                          <Star key={i} className={`w-3 h-3 ${i <= r.rating ? 'text-amber-400 fill-amber-400' : 'text-muted-foreground/25'}`} />
                        ))}
                      </div>
                    </div>
                    <span className="ml-auto text-xs text-muted-foreground flex-shrink-0">
                      {new Date(r.createdAt).toLocaleDateString('fr-FR', { month: 'short', year: 'numeric' })}
                    </span>
                  </div>
                  {r.comment && <p className="text-sm text-muted-foreground leading-relaxed line-clamp-3">{r.comment}</p>}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ── Blog & Guide combined preview card ── */}
      {tab !== 'annonces' && tabBottomSecs.includes('contenus') && (() => {
        // blogPosts / guidePosts come from the top-level API useQuery hooks
        const recentBlogs  = [...blogPosts ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).slice(0, 1);
        const recentGuides = [...guidePosts].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).slice(0, 1);
        // All posts across both types, sorted by date
        const allContenus = [
          ...blogPosts.map((p: any)  => ({ ...p, _kind: 'blog'  as const })),
          ...guidePosts.map((p: any) => ({ ...p, _kind: 'guide' as const })),
        ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        const pageContenus = allContenus.slice(0, 3);
        if (allContenus.length === 0) return null;

        const _hasBlog  = blogPosts.length  > 0;
        const _hasGuide = guidePosts.length > 0;
        const _blogLbl  = (disp as any).blogTitle  || 'Actualités';
        const _guideLbl = (disp as any).guideTitle || 'Guides';
        const _sectionLabel = _hasBlog && _hasGuide ? `${_blogLbl} & ${_guideLbl}`
                            : _hasBlog  ? _blogLbl
                            : _hasGuide ? _guideLbl
                            : `${_blogLbl} & ${_guideLbl}`;
        const fmt = (d: string) => { try { return new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }); } catch { return ''; } };

        // Mirror the size maps from the global typography <style> block
        const _tsMap: Record<string,string> = { xs:'0.75rem', sm:'0.875rem', base:'1rem', lg:'1.125rem', xl:'1.25rem', '2xl':'1.5rem', '3xl':'1.875rem' };
        const _txMap: Record<string,string> = { xs:'0.75rem', sm:'0.875rem', base:'1rem', lg:'1.125rem' };
        const labelStyle: React.CSSProperties = {
      fontFamily:    (disp.globalFontFamily as string | undefined) ?? undefined,
      fontSize:      _tsMap[(disp.h2Size || disp.globalTitleSize) as string] ?? undefined,
      fontWeight:    (disp as any).h2Bold !== false ? 700 : 400,
      fontStyle:     (disp as any).h2Italic ? 'italic' : undefined,
      textTransform: (disp as any).h2Caps  ? 'uppercase' : undefined,
      color:         ((disp.h2Color || disp.globalTitleColor) as string | undefined) ?? undefined,
        };
        const titleStyle: React.CSSProperties = {
          fontSize: _txMap[disp.globalTextSize as string] ?? undefined,
        };
        const introStyle: React.CSSProperties = {
          fontSize: _txMap[disp.globalTextSize as string]
            ? `calc(${_txMap[disp.globalTextSize as string]} - 0.0625rem)`
            : undefined,
          color: (disp.globalTextColor as string | undefined) ?? undefined,
        };

        return (
          <div className={_bottomSectionProps('contenus').cls.replace('py-12', 'py-10')} style={_bottomSectionProps('contenus').style}>
            <div className="max-w-[1320px] mx-auto px-4 sm:px-6">
              {/* Section header */}
              <h2 className={`mb-5 ${h2AlignCls}`} style={labelStyle}>{_sectionLabel}</h2>

              {/* 3-column grid */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
                {pageContenus.map((post: any) => {
                  const isBlog = post._kind === 'blog';
                  const Icon   = isBlog ? FileText : BookOpen;
                  return (
                    <button key={post.id} type="button"
                      onClick={() => { setTab(post._kind); setSelectedPostId(post.id); }}
                      className="group flex flex-col bg-card border border-border overflow-hidden shadow-sm hover:shadow-md hover:border-accent/30 transition-all text-left focus:outline-none w-full min-h-[520px]" style={_cardRadStyle}>
                      {post.coverImage ? (
                        <div className="overflow-hidden flex-shrink-0">
                          <img src={post.coverImage} alt="" className="w-full h-56 object-cover group-hover:scale-[1.02] transition-transform duration-300" />
                        </div>
                      ) : (
                        <div className="w-full h-56 bg-muted flex items-center justify-center flex-shrink-0">
                          <Icon className="w-10 h-10 text-muted-foreground/20" />
                        </div>
                      )}
                      <div className="flex flex-col flex-1 px-5 pt-4 pb-5 gap-2">
                        <div className="flex items-center gap-2">
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${icoH2Cls}`} style={_icoColorSt}>
                            <Icon className="w-2.5 h-2.5" />
                            {isBlog ? 'Actualité' : 'Guide'}
                          </span>
                          <span className="text-[10px] text-muted-foreground">{fmt(post.createdAt)}</span>
                        </div>
                        <p className="font-bold text-lg text-foreground group-hover:text-accent transition-colors line-clamp-2 leading-snug" style={titleStyle}>{post.title}</p>
                        {post.intro && <p className="text-muted-foreground text-sm line-clamp-2 leading-relaxed" style={introStyle}>{post.intro}</p>}
                        <div className="mt-auto pt-3">
                          <span className="inline-flex items-center gap-1 text-sm font-semibold"
                            style={{ color: brandPrimary || undefined }}>
                            Lire <ChevronRight className="w-3.5 h-3.5" />
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

            </div>
          </div>
        );
      })()}

      {/* ── Avis badge — pied-de-page position ── */}
      {avisBadgePos === 'pied-de-page' && avgRating != null && (
        <div className="bg-card border-t border-border">
          <div className={`max-w-[1320px] mx-auto px-4 sm:px-6 py-4 flex items-center gap-2 ${avisBadgePiedAlign === 'center' ? 'justify-center' : avisBadgePiedAlign === 'right' ? 'justify-end' : 'justify-start'}`}>
            <div className="flex items-center gap-0.5">
              {[1,2,3,4,5].map(i => (
                <Star key={i} className={`w-4 h-4 ${i <= Math.round(avgRating) ? 'text-amber-400 fill-amber-400' : 'text-muted-foreground/25'}`} />
              ))}
            </div>
            <span className="text-sm font-semibold" style={{ color: avisColor || undefined }}>{avgRating.toFixed(1)}</span>
            <span className="text-sm text-muted-foreground" style={{ color: avisColor ? avisColor + 'bb' : undefined }}>({reviewCount} avis)</span>
          </div>
        </div>
      )}

      {/* ── Brand carousel — footer position ── */}
      {_brandPosition === 'footer' && _brandCarouselEl}

      {/* ── Storefront footer ── */}
      {(() => {
        const footerBg        = (disp.footerColor     as string | undefined) ?? brandPrimary ?? '#0f172a';
        const ftFont: string  = (disp as any).footerFont      ?? '';
        const ftSize: number  = (disp as any).footerFontSize  ?? 14;
        const ftBold: boolean = (disp as any).footerBold      ?? false;
        const ftItalic        = (disp as any).footerItalic    ?? false;
        const ftCaps          = (disp as any).footerCaps      ?? false;
        const ftColor: string    = (disp as any).footerTextColor ?? '';
        const ftTagline: string  = (disp as any).footerTagline   ?? '';
        const ftStyle: React.CSSProperties = {
          fontFamily:    ftFont   || undefined,
          fontSize:      ftSize + 'px',
          fontWeight:    ftBold   ? 700         : undefined,
          fontStyle:     ftItalic ? 'italic'    : undefined,
          textTransform: ftCaps   ? 'uppercase' : undefined,
          color:         ftColor  || undefined,
        };
        const logoUrl = d.logoUrl || `https://ui-avatars.com/api/?name=${encodeURIComponent(d.name)}&background=ffffff&color=000000&size=200`;
        const year    = new Date().getFullYear();
        return (
          <footer style={{ backgroundColor: footerBg }} className="mt-auto text-white/80">
            <div className="max-w-[1320px] mx-auto px-6 py-12">
              <div className="grid grid-cols-1 sm:grid-cols-[2fr_1fr_1fr_1fr] gap-10 items-start">

                {/* Brand column */}
                <div className="space-y-4">
                  <div className="flex items-center gap-3">
                    <img src={logoUrl} alt={d.name} className="w-10 h-10 rounded-lg object-cover bg-white" />
                    <span className="font-bold text-lg leading-tight" style={{ ...ftStyle, fontWeight: ftBold ? 700 : 700 }}>{d.name}</span>
                  </div>
                  {ftTagline && (
                    <p className="leading-relaxed" style={{ ...ftStyle, opacity: 0.85 }}>{ftTagline}</p>
                  )}
                  {d.description && (
                    <p className="leading-relaxed" style={{ ...ftStyle, opacity: 0.7 }}>{d.description}</p>
                  )}
                </div>

                {/* Navigation column */}
                <div className="space-y-3">
                  <p className="text-xs font-semibold uppercase tracking-widest" style={{ ...ftStyle, opacity: 0.5 }}>Navigation</p>
                  <ul className="space-y-2">
                    {TABS.map(t => (
                      <li key={t.id}>
                        <button
                          type="button"
                          onClick={() => setTab(t.id)}
                          className="block text-left hover:opacity-100 transition-opacity opacity-80"
                          style={ftStyle}
                        >
                          {t.label}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Pages column */}
                <div className="space-y-3">
                  <p className="text-xs font-semibold uppercase tracking-widest" style={{ ...ftStyle, opacity: 0.5 }}>Pages</p>
                  <ul className="space-y-2">
                    {(customPages ?? []).map((cp: any) => (
                      <li key={cp.id}>
                        <button type="button" onClick={() => setTab(cp.slug)} className="block text-left hover:opacity-100 transition-opacity opacity-80" style={ftStyle}>{cp.title}</button>
                      </li>
                    ))}
                    <li>
                      <button type="button" onClick={() => setTab('blog')} className="block text-left hover:opacity-100 transition-opacity opacity-80" style={ftStyle}>Blog</button>
                    </li>
                    <li>
                      <button type="button" onClick={() => setTab('guide')} className="block text-left hover:opacity-100 transition-opacity opacity-80" style={ftStyle}>Guide</button>
                    </li>
                  </ul>
                </div>

                {/* Contact column */}
                <div className="space-y-3">
                  <p className="text-xs font-semibold uppercase tracking-widest" style={{ ...ftStyle, opacity: 0.5 }}>Contact</p>
                  <ul className="space-y-2">
                    {d.address && (
                      <li className="flex items-start gap-2" style={{ ...ftStyle, opacity: 0.8 }}>
                        <MapPin className="w-4 h-4 mt-0.5 flex-shrink-0 opacity-60" />
                        <span>{d.address}{d.city ? `, ${d.city}` : ''}</span>
                      </li>
                    )}
                    {d.phone && (
                      <li>
                        <a href={`tel:${d.phone}`} className="flex items-center gap-2 hover:opacity-100 transition-opacity opacity-80" style={ftStyle}>
                          <Phone className="w-4 h-4 flex-shrink-0 opacity-60" />
                          {d.phone}
                        </a>
                      </li>
                    )}
                    {(d as any).whatsappNumber && (d as any).whatsappNumber !== d.phone && (
                      <li>
                        <a href={`https://wa.me/${String((d as any).whatsappNumber).replace(/[^0-9]/g, '')}`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 hover:opacity-100 transition-opacity opacity-80" style={ftStyle}>
                          <svg viewBox="0 0 24 24" className="w-4 h-4 flex-shrink-0 fill-current opacity-60" aria-hidden="true"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413z"/></svg>
                          WhatsApp
                        </a>
                      </li>
                    )}
                    {d.email && (
                      <li>
                        <a href={`mailto:${d.email}`} className="flex items-center gap-2 hover:opacity-100 transition-opacity opacity-80" style={ftStyle}>
                          <Mail className="w-4 h-4 flex-shrink-0 opacity-60" />
                          <span className="truncate">{d.email}</span>
                        </a>
                      </li>
                    )}
                  </ul>
                  {/* Social icons — below contact details */}
                  {(() => {
                    const sl = ((disp as any).socialLinks ?? {}) as Record<string, string>;
                    const active = SOCIAL_PLATFORMS_FT.filter(p => sl[p.id]?.trim());
                    if (!active.length) return null;
                    return (
                      <div className="flex flex-wrap gap-2 pt-3">
                        {active.map(p => (
                          <a key={p.id} href={sl[p.id]} target="_blank" rel="noopener noreferrer"
                            title={p.label}
                            className="w-8 h-8 rounded-lg flex items-center justify-center hover:opacity-80 transition-opacity"
                            style={{ backgroundColor: p.color }}>
                            <svg viewBox="0 0 24 24" className="w-4 h-4 fill-white" xmlns="http://www.w3.org/2000/svg">
                              <path d={p.svg} />
                            </svg>
                          </a>
                        ))}
                      </div>
                    );
                  })()}
                </div>
              </div>

            {/* Custom footer link columns */}
            {(() => {
              type FtLink = { id: string; label: string; url: string };
              type FtSect = { id: string; title: string; links: FtLink[] };
              const raw = (disp as any).footerSections;
              if (!Array.isArray(raw) || raw.length === 0) return null;
              const sections: FtSect[] = raw.filter(
                (s: unknown): s is FtSect =>
                  s !== null && typeof s === 'object' && typeof (s as any).title === 'string' && Array.isArray((s as any).links)
              );
              if (!sections.length) return null;
              return (
                <div className="mt-10 pt-8 border-t border-white/10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
                  {sections.map(section => (
                    <div key={section.id} className="space-y-3">
                      <p className="text-xs font-semibold uppercase tracking-widest" style={{ ...ftStyle, opacity: 0.5 }}>
                        {section.title}
                      </p>
                      <ul className="space-y-2">
                        {section.links.filter(l => l.label?.trim()).map(link => (
                          <li key={link.id}>
                            <a
                              href={link.url || '#'}
                              target={link.url?.startsWith('http') ? '_blank' : undefined}
                              rel="noopener noreferrer"
                              className="hover:opacity-100 transition-opacity opacity-80"
                              style={ftStyle}
                            >
                              {link.label}
                            </a>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              );
            })()}
            </div>

            {/* Bottom bar */}
            <div style={{ backgroundColor: 'rgba(0,0,0,0.25)' }} className="px-6 py-4">
              <div className="max-w-[1320px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
                <span className="text-xs" style={{ ...ftStyle, fontSize: '11px', opacity: 0.5 }}>© {year} {d.name}. Tous droits réservés.</span>
                <a
                  href="https://automoto.ci"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs hover:opacity-70 transition-opacity opacity-40"
                  style={ftStyle}
                >
                  Propulsé par AutoMoto
                </a>
              </div>
            </div>
          </footer>
        );
      })()}

      {showBooking && d && (
        <BookingModal
          dealerId={dealerId}
          title={d.name}
          branches={branches}
          preselectedBranchId={selectedBranch || undefined}
          onClose={() => setShowBooking(false)}
        />
      )}

      {/* ── Callback request Dialog ─────────────────────────────────────────── */}
      <Dialog open={showCallbackForm} onOpenChange={(open) => { if (!open) setShowCallbackForm(false); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <PhoneCall className="w-5 h-5 text-accent" />
              Être rappelé
            </DialogTitle>
            <DialogDescription>
              Laissez vos coordonnées et un conseiller du concession vous contactera dès que possible.
            </DialogDescription>
          </DialogHeader>

          {callbackDone ? (
            <div className="flex flex-col items-center gap-3 py-6 text-center">
              <div className="w-14 h-14 rounded-full bg-emerald-100 flex items-center justify-center">
                <CheckCircle className="w-7 h-7 text-emerald-600" />
              </div>
              <p className="font-semibold text-foreground">Demande envoyée !</p>
              <p className="text-sm text-muted-foreground">Votre demande a été envoyée. Un conseiller vous contactera bientôt.</p>
              <button
                type="button"
                onClick={() => setShowCallbackForm(false)}
                className="mt-2 px-5 py-2 rounded-xl text-sm font-medium bg-accent text-accent-foreground hover:bg-accent/90 transition-colors"
              >
                Fermer
              </button>
            </div>
          ) : (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!callbackForm.name.trim() || !callbackForm.phone.trim()) return;
                setCallbackSubmitting(true);
                try {
                  await customFetch(`/api/dealers/${dealerId}/leads`, {
                    method: 'POST',
                    body: JSON.stringify({
                      name: callbackForm.name.trim(),
                      phone: callbackForm.phone.trim(),
                      email: callbackForm.email.trim() || undefined,
                      vehicleInterest: callbackForm.vehicleInterest.trim() || undefined,
                      preferredTime: callbackForm.preferredTime || undefined,
                      message: callbackForm.message.trim() || undefined,
                    }),
                  });
                  setCallbackDone(true);
                } catch (err: any) {
                  toast({ title: 'Erreur', description: err?.message ?? 'Une erreur est survenue.', variant: 'destructive' });
                } finally {
                  setCallbackSubmitting(false);
                }
              }}
              className="space-y-4"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Nom *</label>
                  <input
                    required
                    type="text"
                    placeholder="Votre nom"
                    value={callbackForm.name}
                    onChange={e => setCallbackForm(f => ({ ...f, name: e.target.value }))}
                    className="w-full border border-border rounded-xl px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-accent/50"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Téléphone *</label>
                  <input
                    required
                    type="tel"
                    placeholder="+224 620 000 000"
                    value={callbackForm.phone}
                    onChange={e => setCallbackForm(f => ({ ...f, phone: e.target.value }))}
                    className="w-full border border-border rounded-xl px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-accent/50"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Email (optionnel)</label>
                <input
                  type="email"
                  placeholder="votre@email.com"
                  value={callbackForm.email}
                  onChange={e => setCallbackForm(f => ({ ...f, email: e.target.value }))}
                  className="w-full border border-border rounded-xl px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-accent/50"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Quel type de véhicule cherchez-vous ?</label>
                <input
                  type="text"
                  placeholder="Ex: SUV essence, berline, 4x4…"
                  value={callbackForm.vehicleInterest}
                  onChange={e => setCallbackForm(f => ({ ...f, vehicleInterest: e.target.value }))}
                  className="w-full border border-border rounded-xl px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-accent/50"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Moment préféré pour être rappelé</label>
                <select
                  value={callbackForm.preferredTime}
                  onChange={e => setCallbackForm(f => ({ ...f, preferredTime: e.target.value }))}
                  className="w-full border border-border rounded-xl px-3 py-2 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-accent/50"
                >
                  <option value="">-- Choisir un moment --</option>
                  <option value="Matin">Matin</option>
                  <option value="Après-midi">Après-midi</option>
                  <option value="Soirée">Soirée</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Message (optionnel)</label>
                <textarea
                  placeholder="Décrivez votre besoin…"
                  rows={3}
                  value={callbackForm.message}
                  onChange={e => setCallbackForm(f => ({ ...f, message: e.target.value }))}
                  className="w-full border border-border rounded-xl px-3 py-2 text-sm bg-background resize-none focus:outline-none focus:ring-2 focus:ring-accent/50"
                />
              </div>

              <button
                type="submit"
                disabled={callbackSubmitting || !callbackForm.name.trim() || !callbackForm.phone.trim()}
                className="w-full flex items-center justify-center gap-2 py-3 rounded-2xl font-semibold text-sm text-white bg-accent hover:bg-accent/90 transition-colors disabled:opacity-50 focus:outline-none"
              >
                {callbackSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <PhoneCall className="w-4 h-4" />}
                Demander un rappel
              </button>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Sticky mobile CTA bar */}
      {d && (
        <div className="fixed bottom-0 left-0 right-0 z-50 md:hidden safe-area-pb bg-background/95 backdrop-blur-sm border-t border-border shadow-lg px-4 py-3 flex items-center gap-2">
          {d.phone && (
            <a
              href={`tel:${d.phone}`}
              className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl border border-border text-sm font-medium hover:bg-muted transition-colors"
            >
              <Phone className="w-4 h-4 flex-shrink-0" />
              Appeler
            </a>
          )}
          {((d as any).whatsappNumber || d.phone) && (
            <a
              href={`https://wa.me/${String((d as any).whatsappNumber || d.phone).replace(/[^0-9]/g, '')}`}
              target="_blank" rel="noopener noreferrer"
              className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-medium text-white transition-opacity hover:opacity-90"
              style={{ backgroundColor: '#25D366' }}
            >
              <svg viewBox="0 0 24 24" className="w-4 h-4 fill-white flex-shrink-0" xmlns="http://www.w3.org/2000/svg"><path d="M12.031 6.172c-3.181 0-5.767 2.586-5.768 5.766-.001 1.298.38 2.27 1.019 3.287l-.582 2.128 2.182-.573c.978.58 1.911.928 3.145.929 3.178 0 5.767-2.587 5.768-5.766.001-3.187-2.575-5.77-5.764-5.771zm3.392 8.244c-.144.405-.837.774-1.17.824-.299.045-.677.063-1.092-.069-.252-.08-.575-.187-.988-.365-1.739-.751-2.874-2.502-2.961-2.617-.087-.116-.708-.94-.708-1.793s.448-1.273.607-1.446c.159-.173.346-.217.462-.217l.332.006c.106.005.249-.04.39.298.144.347.491 1.2.534 1.287.043.087.072.188.014.304-.058.116-.087.188-.173.289l-.26.304c-.087.086-.177.18-.076.354.101.174.449.741.964 1.201.662.591 1.221.774 1.394.86s.274.072.376-.043c.101-.116.433-.506.549-.68.116-.173.231-.145.39-.087s1.011.477 1.184.564.289.13.332.202c.045.072.045.419-.1.824zm-3.423-14.416c-6.627 0-12 5.373-12 12s5.373 12 12 12 12-5.373 12-12-5.373-12-12-12zm.029 18.88c-1.161 0-2.305-.292-3.318-.844l-3.677.964.984-3.595c-.607-1.052-.927-2.246-.926-3.468.001-3.825 3.113-6.937 6.937-6.937 1.856.001 3.598.723 4.907 2.034 1.31 1.311 2.031 3.054 2.03 4.908-.001 3.825-3.113 6.938-6.937 6.938z"/></svg>
              WhatsApp
            </a>
          )}
          {(disp as any).showBookingTab !== false && (
            <button type="button" onClick={() => setShowBooking(true)}
              className="flex-shrink-0 flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-sm font-medium border border-border hover:bg-muted transition-colors">
              <CalendarDays className="w-4 h-4 flex-shrink-0" />
              <span className="hidden sm:inline">RDV</span>
            </button>
          )}
          <button
            onClick={() => setTab('contact')}
            className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-medium text-white transition-opacity hover:opacity-90"
            style={{ backgroundColor: brandCta ?? brandPrimary ?? '#0f172a' }}
          >
            <MessageCircle className="w-4 h-4 flex-shrink-0" />
            Message
          </button>
        </div>
      )}

      {/* Back-to-top button — shifted up when chat widget is present */}
      {navScrolled && (
        <button
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          className="fixed bottom-24 right-6 z-40 w-10 h-10 rounded-full shadow-lg flex items-center justify-center transition-opacity hover:opacity-80 focus:outline-none"
          style={{ backgroundColor: brandCta ?? '#0f172a', color: '#fff' }}
          aria-label="Retour en haut"
        >
          <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="18 15 12 9 6 15"/></svg>
        </button>
      )}

      {/* Floating live-chat widget — shown only for non-owner visitors */}
      {!isOwnDealer && (
        <FloatingChatWidget
          dealer={d}
          listings={(listings as any)?.items ?? []}
          brandColor={brandCta ?? brandPrimary}
        />
      )}
    </div>
    </>
  );
}
