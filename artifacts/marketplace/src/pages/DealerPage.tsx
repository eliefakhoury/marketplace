import React, { useState, useEffect, useRef } from 'react';
import { useParams, useSearch, useLocation } from 'wouter';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useGetDealer, useGetDealerListings, useGetDealerStats, customFetch, useStartConversation } from '@workspace/api-client-react';
import ListingCard from '@/components/ListingCard';
import DealerMap, { DealerMapGeocoded } from '@/components/DealerMap';
import BookingModal from '@/components/BookingModal';
import { useAuth } from '@/hooks/useAuth';
import SeoHead from '@/components/SeoHead';
import {
  AlertTriangle, MapPin, Phone, Mail, CheckCircle, BarChart2,
  FileText, Car, Info, Clock, ChevronLeft, ChevronRight, Star, Send, Loader2, ExternalLink,
  ShieldCheck, CreditCard, Headphones, Truck, Wrench, Award, ThumbsUp, Users, Heart, Zap, CalendarCheck, CalendarDays, Play, BookOpen,
  LayoutGrid, SlidersHorizontal, X, MessageCircle, Eye, Link2, Check, Building2,
} from 'lucide-react';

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

function InfoPageBlocks({ content, icoH2BoxStyle, icoH3BoxStyle, icoH2IcnCls, icoH3IcnCls, icoH2Cls, icoH3Cls, h2Align, h3Align, altSectionColor }: {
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
}) {
  const _a2 = h2Align ?? 'center';
  const _a3 = h3Align ?? 'left';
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
    const cardGroups: Array<{ kind: 'sm-grid'; cards: any[] } | { kind: 'single'; card: any } | { kind: 'divider' }> = [];
    if (hasCards) {
      let ci = 0; const allCards: any[] = parsed.infoCards;
      while (ci < allCards.length) {
        if (allCards[ci].size === 'divider') {
          cardGroups.push({ kind: 'divider' }); ci++;
        } else if (allCards[ci].size === 'sm') {
          const grp: any[] = [];
          while (ci < allCards.length && allCards[ci].size === 'sm') { grp.push(allCards[ci]); ci++; }
          cardGroups.push({ kind: 'sm-grid', cards: grp });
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
                    {group.h2 && <h2 className={`text-lg tracking-wide ${_h2Cls} ${group.cards[0]?.subtitleBold !== false ? 'font-bold' : 'font-normal'} ${group.cards[0]?.subtitleCaps !== false ? 'uppercase' : ''}`}>{group.h2}</h2>}
                    <div className={`grid gap-3 ${group.cards.length === 1 ? 'grid-cols-1 max-w-sm' : group.cards.length === 2 ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-3'}`}>
                      {group.cards.map((card: any, i: number) => (
                        <div key={i} className={`bg-card border border-border rounded-2xl p-4 flex items-start gap-3${card.shadow ? ' shadow-md' : ''}`}>
                          <div className={`rounded-xl ${_H2C}`} style={{ ..._H2S, marginTop: '0.125rem' }}>
                            {renderWhyIcon(card.icon, _H2I)}
                          </div>
                          <div className="min-w-0">
                            {card.title && <h3 className={`${card.titleSize ? `text-${card.titleSize}` : ''} leading-snug ${_h3Cls} ${card.titleBold !== false ? 'font-bold' : 'font-normal'} ${card.titleCaps ? 'uppercase tracking-wide' : ''}`} style={{ fontFamily: card.titleFont || undefined }}>{card.title}</h3>}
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
          const card = grp.card;
          if (card.size === 'vertical-lg' || card.size === 'vertical-md') {
            const imgH = card.size === 'vertical-lg' ? 320 : 200;
            return (
              <div key={gi}>
                {(card.title || card.icon) && (
                  <div className={`flex items-center ${_h2JustCls} gap-3 mb-4`}>
                    {card.icon && <div className={`rounded-xl ${_H2C} flex-shrink-0`} style={_H2S}>{renderWhyIcon(card.icon, _H2I)}</div>}
                    {card.title && <h2 className={`text-xl tracking-wide ${card.titleBold !== false ? 'font-bold' : 'font-normal'} ${card.titleCaps !== false ? 'uppercase' : ''}`} style={{ fontFamily: card.titleFont || undefined }}>{card.title}</h2>}
                  </div>
                )}
                <div className={`bg-card border border-border rounded-2xl overflow-hidden${card.shadow ? ' shadow-md' : ''}`}>
                  {card.image && <div className="relative w-full" style={{ height: imgH }}><img src={card.image} alt="" className="absolute inset-0 w-full h-full object-cover" /></div>}
                  <div className="flex flex-col justify-center p-6">
                    {card.subtitle && <h3 className={`text-lg mb-3 tracking-wide ${_h3Cls} ${card.subtitleBold !== false ? 'font-bold' : 'font-normal'} ${card.subtitleCaps ? 'uppercase' : ''}`}>{card.subtitleIcon && <span className={`mr-1.5 align-middle relative -top-px ${_H3C}`} style={_H3S}>{renderWhyIcon(card.subtitleIcon, _H3I)}</span>}{card.subtitle}</h3>}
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
                    {card.title && <h2 className={`text-xl tracking-wide ${card.titleBold !== false ? 'font-bold' : 'font-normal'} ${card.titleCaps !== false ? 'uppercase' : ''}`} style={{ fontFamily: card.titleFont || undefined }}>{card.title}</h2>}
                  </div>
                )}
                <div className={`bg-card border border-border rounded-2xl overflow-hidden flex${card.shadow ? ' shadow-md' : ''}`} style={{ minHeight: '280px' }}>
                  {card.image && <div className="w-2/5 flex-shrink-0 relative"><img src={card.image} alt="" className="absolute inset-0 w-full h-full object-cover" /></div>}
                  <div className={`flex flex-col justify-center p-6 ${card.image ? 'w-3/5' : 'w-full'}`}>
                    {card.subtitle && <h3 className={`text-lg mb-3 tracking-wide ${_h3Cls} ${card.subtitleBold !== false ? 'font-bold' : 'font-normal'} ${card.subtitleCaps ? 'uppercase' : ''}`}>{card.subtitleIcon && <span className={`mr-1.5 align-middle relative -top-px ${_H3C}`} style={_H3S}>{renderWhyIcon(card.subtitleIcon, _H3I)}</span>}{card.subtitle}</h3>}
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
                    {card.title && <h2 className={`text-xl tracking-wide ${card.titleBold !== false ? 'font-bold' : 'font-normal'} ${card.titleCaps !== false ? 'uppercase' : ''}`} style={{ fontFamily: card.titleFont || undefined }}>{card.title}</h2>}
                  </div>
                )}
                <div className={`bg-card border border-border rounded-2xl overflow-hidden flex${card.shadow ? ' shadow-md' : ''}`} style={{ minHeight: '520px' }}>
                  {card.image && <div className="w-1/2 flex-shrink-0 relative"><img src={card.image} alt="" className="absolute inset-0 w-full h-full object-cover" /></div>}
                  <div className={`flex flex-col justify-center p-6 ${card.image ? 'w-1/2' : 'w-full'}`}>
                    {card.subtitle && <h3 className={`text-lg mb-3 tracking-wide ${_h3Cls} ${card.subtitleBold !== false ? 'font-bold' : 'font-normal'} ${card.subtitleCaps ? 'uppercase' : ''}`}>{card.subtitleIcon && <span className={`mr-1.5 align-middle relative -top-px ${_H3C}`} style={_H3S}>{renderWhyIcon(card.subtitleIcon, _H3I)}</span>}{card.subtitle}</h3>}
                    {card.text && <p className={`${card.textSize ? `text-${card.textSize}` : ''} text-muted-foreground leading-relaxed`} style={{ fontFamily: card.textFont || undefined }}>{card.text}</p>}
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
                  {card.title && <h2 className={`text-xl tracking-wide ${card.titleBold !== false ? 'font-bold' : 'font-normal'} ${card.titleCaps !== false ? 'uppercase' : ''}`} style={{ fontFamily: card.titleFont || undefined }}>{card.title}</h2>}
                </div>
              )}
              <div className={`bg-card border border-border rounded-2xl p-5${card.shadow ? ' shadow-md' : ''}`}>
                {card.subtitle && <h3 className={`text-lg mb-2 tracking-wide ${_h3Cls} ${card.subtitleBold !== false ? 'font-bold' : 'font-normal'} ${card.subtitleCaps ? 'uppercase' : ''}`}>{card.subtitleIcon && <span className={`mr-1.5 align-middle relative -top-px ${_H3C}`} style={_H3S}>{renderWhyIcon(card.subtitleIcon, _H3I)}</span>}{card.subtitle}</h3>}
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
                      <div key={ri} className={`py-10 ${bgCls}`}>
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
                <div key={b.id} className="flex gap-4 p-4 rounded-2xl border border-border bg-background">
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
              {heading && <h3 className={`${(block as any).titleSize ? `text-${(block as any).titleSize}` : 'text-lg'} tracking-wide mb-3 text-center ${(block as any).titleBold !== false ? 'font-bold' : 'font-normal'} ${(block as any).titleCaps ? 'uppercase' : ''}`} style={{ fontFamily: (block as any).titleFont || undefined }}>{heading}</h3>}
              {body && <p className="text-muted-foreground leading-relaxed whitespace-pre-wrap" style={{ fontSize: INFO_TEXT_SIZE_MAP[block.size ?? ''] || undefined }}>{body}</p>}
            </div>
          );
        }
        if (block.type === 'card-lg') {
          return (
            <div key={block.id} className={`rounded-2xl border border-border bg-card overflow-hidden${(block as any).image ? ' sm:flex' : ''}`}>
              {(block as any).image && <div className="sm:w-64 flex-shrink-0 h-48 sm:h-auto"><img src={(block as any).image} alt="" className="w-full h-full object-cover" /></div>}
              <div className="p-5 flex flex-col justify-center gap-2">
                {block.title && <h3 className={`${(block as any).titleSize ? `text-${(block as any).titleSize}` : 'text-lg'} tracking-wide mb-1 text-center ${(block as any).titleBold !== false ? 'font-bold' : 'font-normal'} ${(block as any).titleCaps ? 'uppercase' : ''}`} style={{ fontFamily: (block as any).titleFont || undefined }}>{block.title}</h3>}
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

function CoverCarousel({ photos, heroText, cta, coverDisplayMode, coverDarken, compact, compactBannerUrl, dealerName, dealerCity, heroSize }: { photos: string[]; heroText?: string | null; cta?: CtaProps; coverDisplayMode?: string; coverDarken?: number; compact?: boolean; compactBannerUrl?: string | null; dealerName?: string; dealerCity?: string; heroSize?: string }) {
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
      <div className={`relative w-full bg-gradient-to-br from-slate-700 to-slate-900 flex items-center transition-all duration-500 ${compact ? 'h-[240px] sm:h-[380px]' : fullHeightCls}`}>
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
  const initialTab = new URLSearchParams(search).get('tab') ?? 'annonces';
  const [tab, setTab] = useState<string>(initialTab);
  const [selectedPostId, setSelectedPostId] = useState<string | null>(null);
  const { user } = useAuth();
  const qc = useQueryClient();

  const { data: dealer, isLoading: dealerLoading, isError: dealerError } = useGetDealer(dealerId, { query: { enabled: !!dealerId } } as any);
  const { data: listings, isLoading: listingsLoading, isError: listingsError } = useGetDealerListings(dealerId, { limit: 50, query: { enabled: !!dealerId } } as any);
  const { data: stats } = useGetDealerStats(dealerId, { query: { enabled: !!dealerId } });

  // Instant preview state — applied when dashboard broadcasts displayOptions before save completes
  const [previewDisplayOptions, setPreviewDisplayOptions] = useState<string | null>(null);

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
          qc.invalidateQueries({ queryKey: [`/api/dealers/${dealerId}`] });
        }
      };
    } catch { /* BroadcastChannel not supported */ }
    return () => { try { ch?.close(); } catch {} };
  }, [dealerId, qc]);

  // Clear preview override once the real refetch lands (avoids stale preview in long sessions)
  useEffect(() => {
    setPreviewDisplayOptions(null);
  }, [(dealer as any)?.displayOptions]);
  const { data: customPages = [] } = useQuery<any[]>({
    queryKey: ['dealerCustomPages', dealerId],
    queryFn: () => customFetch<any[]>(`/api/dealers/${dealerId}/pages`),
    enabled: !!dealerId,
  });

  // Reviews
  const { data: reviewsData, isLoading: reviewsLoading } = useQuery({
    queryKey: ['dealerReviews', dealerId],
    queryFn: () => customFetch<any>(`/api/dealers/${dealerId}/reviews`),
    enabled: !!dealerId,
  });

  const [myRating, setMyRating] = useState(0);
  const [hoverRating, setHoverRating] = useState(0);
  const [myComment, setMyComment] = useState('');

  // ── Véhicules catalogue filters (must be before early returns) ──
  const [vehMake,     setVehMake]     = useState('');
  const [vehType,     setVehType]     = useState(''); // vehicleType (car/van/motorbike/ev/truck…)
  const [vehEngine,   setVehEngine]   = useState(''); // fuelType or 'ev'
  const [vehYear,     setVehYear]     = useState('');
  const [vehMaxPrice, setVehMaxPrice] = useState('');
  const [vehPage,      setVehPage]      = useState(0);
  const [annoncesPage, setAnnoncesPage] = useState(0);
  const [blogPage,     setBlogPage]     = useState(0);
  const [guidePage,    setGuidePage]    = useState(0);
  // Reset to page 0 whenever any filter changes
  useEffect(() => { setVehPage(0); }, [vehMake, vehType, vehEngine, vehYear, vehMaxPrice]);
  // Reset annonces page when switching tabs
  useEffect(() => { setAnnoncesPage(0); }, [tab]);


  // ── Listings carousel autoscroll (must be before early returns) ──
  const [showBooking, setShowBooking] = useState(false);
  const [inlineBookingDate, setInlineBookingDate] = useState('');
  const [inlineBookingTime, setInlineBookingTime] = useState('09:00');
  const [inlineBookingNote, setInlineBookingNote] = useState('');
  const [inlineBookingSaving, setInlineBookingSaving] = useState(false);
  const [inlineBookingDone, setInlineBookingDone] = useState(false);
  const [inlineBookingBranchId, setInlineBookingBranchId] = useState('');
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
    const _d = (() => { try { return (dealer as any)?.displayOptions ? JSON.parse((dealer as any).displayOptions) : {}; } catch { return {}; } })();
    const allPosts: any[] = [...(Array.isArray(_d.blogPosts) ? _d.blogPosts : []), ...(Array.isArray(_d.guidePosts) ? _d.guidePosts : [])];
    const post = allPosts.find(p => p.id === selectedPostId);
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
  }, [selectedPostId, (dealer as any)?.displayOptions]);

  const startConversation = useStartConversation();

  const submitReview = useMutation({
    mutationFn: ({ rating, comment }: { rating: number; comment: string }) =>
      customFetch(`/api/dealers/${dealerId}/reviews`, { method: 'POST', body: JSON.stringify({ rating, comment }) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['dealerReviews', dealerId] });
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
  const totalViews = (stats as any)?.totalViews ?? 0;

  const reviewCount = (d.reviewCount as number) ?? (reviewsData as any)?.reviewCount ?? 0;
  const avgRating   = d.avgRating != null ? Number(d.avgRating) : null;

  // Parse display options — use previewDisplayOptions (from BroadcastChannel) if available for instant preview
  const disp = (() => {
    const def = { showDescription: true, showPhone: true, showEmail: true, showAddress: true, showOpeningHours: true, showLicense: false, listingsLayout: '4' as string };
    const rawOpts = previewDisplayOptions ?? (d as any).displayOptions;
    try { return rawOpts ? { ...def, ...JSON.parse(rawOpts) } : def; } catch { return def; }
  })();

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
  const brandPrimary: string | null = (d as any).primaryColor || null;
  const brandSecondary: string | null = (d as any).secondaryColor || null;
  // Button colour for listing cards: global buttonColor (display options) → hero ctaColor → secondaryColor
  const brandCta: string | null = (disp as any).buttonColor || (d as any).ctaColor || brandSecondary;

  // Alternating bottom-section backgrounds — fixed display order: horaires → avis → contenus
  // Home page (annonces): the white "Pourquoi nous choisir" band sits just above → idx=0 starts gray
  // All other pages: content sits on the page-background gray → idx=0 starts white to contrast it
  const _pageBackground: string | undefined = (disp.pageBackground as string | undefined) || undefined;
  const _activeBottom = (['horaires', 'avis', 'contenus'] as const).filter(k => tabBottomSecs.includes(k));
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
    url: `https://automoto.ci/dealers/${d.id}/storefront`,
    ...(avgRating != null && reviewCount > 0 ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: avgRating.toFixed(1), reviewCount } } : {}),
  };

  return (
    <>
      <SeoHead
        title={seoTitle}
        description={seoDescription}
        canonicalPath={`/dealers/${d.id}/storefront`}
        ogType="website"
        ogImage={firstCoverUrl ?? undefined}
      />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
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
                      onClick={() => setTab(id)}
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
                </div>
              </div>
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
            <div className="absolute pointer-events-none" style={{ ...posStyle, zIndex: 25 }}>
              <div className="flex items-center gap-1.5 bg-black/50 backdrop-blur-sm rounded-full px-3 py-1.5">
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
          <div className="max-w-[1320px] mx-auto px-4 sm:px-6 pb-5 pt-16 flex items-end gap-4">
            {/* Tagline + address */}
            <div className="min-w-0 flex-1 flex flex-col gap-1 pb-0.5">
              {(d as any).tagline && (disp as any).showTagline !== false && (() => {
                const ts = (disp.taglineStyle ?? {}) as Record<string, unknown>;
                const st: React.CSSProperties = {
                  color:         (ts.color as string) || 'rgba(255,255,255,0.85)',
                  fontWeight:    ts.bold   ? 700 : undefined,
                  fontStyle:     ts.italic ? 'italic' : undefined,
                  textTransform: ts.caps   ? 'uppercase' as const : undefined,
                  fontFamily:    ts.font   as string || undefined,
                  fontSize:      ts.size   ? `${ts.size}px` : undefined,
                };
                return <p className="text-sm drop-shadow" style={st}>{(d as any).tagline}</p>;
              })()}
              <div className="flex items-center gap-3 flex-wrap mt-0.5">
                {(d.address || d.city) && (
                  <p className="flex items-center gap-1 text-xs text-white/80 drop-shadow">
                    <MapPin className="w-3 h-3 flex-shrink-0" />
                    {[d.address, d.city].filter(Boolean).join(', ')}
                  </p>
                )}
              </div>
            </div>

            {/* CTA */}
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
      </div>

      {/* ── Sub-hero band — carousel (hero position) or reserved white space ── */}
      {_brandPosition === 'hero' && _brandCarouselEl
        ? _brandCarouselEl
        : <div className="bg-card border-b border-border"><div className={`max-w-[1320px] mx-auto px-4 sm:px-6 ${_brandPosition === 'hero' ? 'py-16' : 'py-6'}`} /></div>
      }
      {/* ── Avis badge — bandeau position ── */}
      {avisBadgePos === 'bandeau' && avgRating != null && (
        <div className="bg-card border-b border-border">
          <div className={`max-w-[1320px] mx-auto px-4 sm:px-6 py-3 flex items-center gap-2 ${avisBadgeBandeauAlign === 'center' ? 'justify-center' : avisBadgeBandeauAlign === 'right' ? 'justify-end' : 'justify-start'}`}>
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
        const tsMap: Record<string,string> = { sm:'0.875rem', base:'1rem', lg:'1.125rem', xl:'1.25rem', '2xl':'1.5rem' };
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
      <div className="w-full max-w-[1320px] mx-auto px-4 sm:px-6 pt-8 pb-12">

        {/* Annonces */}
        {tab === 'annonces' && (
          <>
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
                    className="flex gap-4 overflow-x-auto"
                    style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' } as React.CSSProperties}
                    onMouseEnter={() => { carouselPaused.current = true; }}
                    onMouseLeave={() => { carouselPaused.current = false; }}
                    onTouchStart={() => { carouselPaused.current = true; }}
                    onTouchEnd={() => { setTimeout(() => { carouselPaused.current = false; }, 2000); }}
                  >
                    {loopedListings.map((listing, idx) => (
                      <div key={`${listing.id}-${idx}`} className="flex-shrink-0 pb-3" style={{ width: carouselCardWidth }}>
                        <ListingCard listing={listing} accentColor={brandCta} fromDealerId={dealerId} />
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
                    const pageSize  = listingsLimit ?? allItems.length; // null = show all on one page
                    const totalPages = pageSize > 0 ? Math.ceil(allItems.length / pageSize) : 1;
                    const safePage  = Math.min(annoncesPage, Math.max(0, totalPages - 1));
                    const pageItems = allItems.slice(safePage * pageSize, (safePage + 1) * pageSize);
                    return (
                      <>
                        <div className={listingsGridClass}>
                          {pageItems.map(listing => <ListingCard key={listing.id} listing={listing} accentColor={brandCta} fromDealerId={dealerId} />)}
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
            if (vehMake && l.make !== vehMake) return false;
            if (vehType && l.vehicleType !== vehType) return false;
            if (vehEngine) {
              if (vehEngine === 'ev') { if (l.vehicleType !== 'ev') return false; }
              else                    { if (l.fuelType !== vehEngine) return false; }
            }
            if (vehYear     && String(l.year) !== vehYear) return false;
            if (vehMaxPrice && l.price > Number(vehMaxPrice)) return false;
            return true;
          });
          const clearAll = () => { setVehMake(''); setVehType(''); setVehEngine(''); setVehYear(''); setVehMaxPrice(''); };
          const hasFilters = !!(vehMake || vehType || vehEngine || vehYear || vehMaxPrice);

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
                    <select value={vehMaxPrice} onChange={e => setVehMaxPrice(e.target.value)}
                      className="h-8 px-2.5 rounded-lg border border-border bg-background text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring">
                      <option value="">Tout budget</option>
                      {budgetBuckets.map(b => <option key={b.value} value={b.value}>{b.label}</option>)}
                    </select>
                  )}

                  {hasFilters && (
                    <button type="button" onClick={clearAll}
                      className="h-8 px-2.5 rounded-lg border border-border text-xs text-muted-foreground hover:bg-muted flex items-center gap-1 transition-colors focus:outline-none">
                      <X className="w-3 h-3" /> Effacer
                    </button>
                  )}
                  <span className="ml-auto text-xs text-muted-foreground">{filtered.length} véhicule{filtered.length !== 1 ? 's' : ''}</span>
                </div>
              )}

              {/* Grid */}
              {listingsLoading ? (
                <div className={vehiculesGridClass}>
                  {[1,2,3,4,5,6].map(i => <div key={i} className="h-72 rounded-xl bg-muted animate-pulse" />)}
                </div>
              ) : listingsError ? (
                <div className="text-center py-10 text-muted-foreground text-sm">Impossible de charger les annonces.</div>
              ) : filtered.length > 0 ? (
                (() => {
                  const pageSize   = vehiculesLimit ?? filtered.length;
                  const totalPages = Math.ceil(filtered.length / pageSize);
                  const safePage   = Math.min(vehPage, totalPages - 1);
                  const pageItems  = filtered.slice(safePage * pageSize, (safePage + 1) * pageSize);
                  return (
                    <>
                      <div className={vehiculesGridClass}>
                        {pageItems.map((listing: any) => (
                          <ListingCard key={listing.id} listing={listing} accentColor={brandCta} fromDealerId={dealerId} />
                        ))}
                      </div>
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

              // Build card groups: consecutive sm → grid, lg/banner → individual, divider → hr separator
              const cardGroups: Array<{ kind: 'sm-grid'; cards: any[] } | { kind: 'single'; card: any } | { kind: 'divider' }> = [];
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
                            <h2 className={`text-lg tracking-wide ${h2AlignCls} ${group.cards[0]?.subtitleBold !== false ? 'font-bold' : 'font-normal'} ${group.cards[0]?.subtitleCaps !== false ? 'uppercase' : ''}`}>{group.h2}</h2>
                          )}
                          <div className={`grid gap-3 ${group.cards.length === 1 ? 'grid-cols-1 max-w-sm' : group.cards.length === 2 ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-3'}`}>
                            {group.cards.map((card: any, i: number) => (
                              <div key={i} className={`bg-card border border-border rounded-2xl p-4 flex items-start gap-3${card.shadow ? ' shadow-md' : ''}`}>
                                <div className={`rounded-xl ${icoH2Cls}`} style={{ ...icoH2BoxStyle, marginTop: '0.125rem' }}>
                                  {renderWhyIcon(card.icon, icoH2IcnCls)}
                                </div>
                                <div className="min-w-0">
                                  {card.title && <h3 className={`${card.titleSize ? `text-${card.titleSize}` : ''} leading-snug ${h3AlignCls} ${card.titleBold !== false ? 'font-bold' : 'font-normal'} ${card.titleCaps ? 'uppercase tracking-wide' : ''}`} style={{ fontFamily: card.titleFont || undefined }}>{card.title}</h3>}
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
                const card = grp.card;
                if (card.size === 'vertical-lg' || card.size === 'vertical-md') {
                  const imgH = card.size === 'vertical-lg' ? 320 : 200;
                  return (
                    <div key={gi}>
                      {card.title && <h2 className={`text-xl mb-4 tracking-wide ${h2AlignCls} ${card.titleBold !== false ? 'font-bold' : 'font-normal'} ${card.titleCaps !== false ? 'uppercase' : ''}`} style={{ fontFamily: card.titleFont || undefined }}>{card.title}</h2>}
                      <div className={`bg-card border border-border rounded-2xl overflow-hidden${card.shadow ? ' shadow-md' : ''}`}>
                        {card.image && <div className="relative w-full" style={{ height: imgH }}><img src={card.image} alt="" className="absolute inset-0 w-full h-full object-cover" /></div>}
                        <div className="flex flex-col justify-center p-6">
                          {card.subtitle && <h3 className={`text-lg mb-3 tracking-wide ${h3AlignCls} ${card.subtitleBold !== false ? 'font-bold' : 'font-normal'} ${card.subtitleCaps ? 'uppercase' : ''}`}>{card.subtitleIcon && <span className={`mr-1.5 align-middle relative -top-px ${icoH3Cls}`} style={icoH3BoxStyle}>{renderWhyIcon(card.subtitleIcon, icoH3IcnCls)}</span>}{card.subtitle}</h3>}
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
                      {card.title && <h2 className={`text-xl mb-4 tracking-wide ${h2AlignCls} ${card.titleBold !== false ? 'font-bold' : 'font-normal'} ${card.titleCaps !== false ? 'uppercase' : ''}`} style={{ fontFamily: card.titleFont || undefined }}>{card.title}</h2>}
                      <div className={`bg-card border border-border rounded-2xl overflow-hidden flex${card.shadow ? ' shadow-md' : ''}`} style={{ minHeight: '280px' }}>
                        {card.image && (<div className="w-2/5 flex-shrink-0 relative"><img src={card.image} alt="" className="absolute inset-0 w-full h-full object-cover" /></div>)}
                        <div className={`flex flex-col justify-center p-6 ${card.image ? 'w-3/5' : 'w-full'}`}>
                          {card.subtitle && <h3 className={`text-lg mb-3 tracking-wide ${h3AlignCls} ${card.subtitleBold !== false ? 'font-bold' : 'font-normal'} ${card.subtitleCaps ? 'uppercase' : ''}`}>{card.subtitleIcon && <span className={`mr-1.5 align-middle relative -top-px ${icoH3Cls}`} style={icoH3BoxStyle}>{renderWhyIcon(card.subtitleIcon, icoH3IcnCls)}</span>}{card.subtitle}</h3>}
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
                      {card.title && <h2 className={`text-xl mb-4 tracking-wide ${h2AlignCls} ${card.titleBold !== false ? 'font-bold' : 'font-normal'} ${card.titleCaps !== false ? 'uppercase' : ''}`} style={{ fontFamily: card.titleFont || undefined }}>{card.title}</h2>}
                      <div className={`bg-card border border-border rounded-2xl overflow-hidden flex${card.shadow ? ' shadow-md' : ''}`} style={{ minHeight: '520px' }}>
                        {card.image && (<div className="w-1/2 flex-shrink-0 relative"><img src={card.image} alt="" className="absolute inset-0 w-full h-full object-cover" /></div>)}
                        <div className={`flex flex-col justify-center p-6 ${card.image ? 'w-1/2' : 'w-full'}`}>
                          {card.subtitle && <h3 className={`text-lg mb-3 tracking-wide ${h3AlignCls} ${card.subtitleBold !== false ? 'font-bold' : 'font-normal'} ${card.subtitleCaps ? 'uppercase' : ''}`}>{card.subtitleIcon && <span className={`mr-1.5 align-middle relative -top-px ${icoH3Cls}`} style={icoH3BoxStyle}>{renderWhyIcon(card.subtitleIcon, icoH3IcnCls)}</span>}{card.subtitle}</h3>}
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
                    {card.title && <h2 className={`text-xl mb-4 tracking-wide ${h2AlignCls} ${card.titleBold !== false ? 'font-bold' : 'font-normal'} ${card.titleCaps !== false ? 'uppercase' : ''}`} style={{ fontFamily: card.titleFont || undefined }}>{card.title}</h2>}
                    <div className={`bg-card border border-border rounded-2xl p-5 flex items-start gap-4${card.shadow ? ' shadow-md' : ''}`}>
                      <div className={`rounded-xl ${icoH2Cls}`} style={icoH2BoxStyle}>{renderWhyIcon(card.icon, icoH2IcnCls)}</div>
                      <div>
                        {card.subtitle && <h3 className={`text-lg mb-2 tracking-wide ${h3AlignCls} ${card.subtitleBold !== false ? 'font-bold' : 'font-normal'} ${card.subtitleCaps ? 'uppercase' : ''}`}>{card.subtitleIcon && <span className={`mr-1.5 align-middle relative -top-px ${icoH3Cls}`} style={icoH3BoxStyle}>{renderWhyIcon(card.subtitleIcon, icoH3IcnCls)}</span>}{card.subtitle}</h3>}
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
                        <h2 className={`text-xl mb-4 tracking-wide flex items-center ${h2JustifyCls} gap-2 ${disp.descriptionTitleBold !== false ? 'font-bold' : 'font-normal'} ${disp.descriptionTitleCaps !== false ? 'uppercase' : ''}`}
                          style={{ fontFamily: (disp.descriptionTitleFont as string) || undefined }}>
                          {disp.descriptionTitleIcon ? <span className={`shrink-0 ${icoH2Cls}`} style={icoH2InlBoxStyle}>{renderWhyIcon(disp.descriptionTitleIcon as string, icoH2IcnCls)}</span> : <FileText className="w-5 h-5" />}{disp.descriptionTitle ?? 'À propos'}
                        </h2>
                        {disp.descriptionSubtitle && (
                          <h3 className={`text-lg mb-4 tracking-wide ${h3AlignCls} flex items-center ${h3JustifyCls} gap-1.5 ${disp.descriptionSubtitleBold !== false ? 'font-bold' : 'font-normal'} ${disp.descriptionSubtitleCaps ? 'uppercase' : ''}`}>{disp.descriptionSubtitleIcon && <span className={`${icoH3Cls}`} style={icoH3BoxStyle}>{renderWhyIcon(disp.descriptionSubtitleIcon as string, icoH3IcnCls)}</span>}{disp.descriptionSubtitle as string}</h3>
                        )}
                        <div className={`bg-card border border-border rounded-2xl p-6${disp.descriptionCardShadow ? ' shadow-md' : ''}`}>
                          {hasVideo
                            ? <div className="flex flex-col sm:flex-row gap-6 items-center">
                                <p className={`flex-1 ${disp.descriptionSize ? `text-${disp.descriptionSize}` : ''} text-gray-700 leading-relaxed`} style={{ fontFamily: (disp.descriptionFont as string) || undefined }}>{d.description}</p>
                                <div className="w-full sm:w-1/2 flex-shrink-0">{videoEl}</div>
                              </div>
                            : <p className={`${disp.descriptionSize ? `text-${disp.descriptionSize}` : ''} text-gray-700 leading-relaxed`} style={{ fontFamily: (disp.descriptionFont as string) || undefined }}>{d.description}</p>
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
                        <h2 className={`text-xl font-bold mb-6 uppercase tracking-wide flex items-center ${h2JustifyCls} gap-2`}>
                          <Play className="w-5 h-5" />Vidéo de présentation
                        </h2>
                        <div className="bg-card border border-border rounded-2xl overflow-hidden sm:w-1/2">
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

            {/* Stats */}
            {stats && (
              <div>
                <h2 className={`text-xl font-bold mb-6 uppercase tracking-wide flex items-center ${h2JustifyCls} gap-2`}>
                  <BarChart2 className="w-5 h-5" />Statistiques
                </h2>
                <div className={`bg-card border border-border rounded-2xl p-6${disp.descriptionCardShadow ? ' shadow-md' : ''}`}>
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
                  </div>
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
                className={`${(disp as any).contactTitleSize ? `text-${(disp as any).contactTitleSize}` : 'text-2xl'} ${(disp as any).contactTitleBold !== false ? 'font-bold' : 'font-normal'} ${(disp as any).contactTitleCaps ? 'uppercase tracking-wide' : ''} ${h2AlignCls}`}
                style={{ fontFamily: (disp as any).contactTitleFont || undefined }}
              >
                {(disp as any).contactPageTitle || _tabSeo.h1 || TABS.find(t => t.id === 'contact')?.label}
              </h2>
            )}
            {((disp.showPhone && d.phone) || (disp.showEmail && d.email) || (disp.showAddress && (d.address || d.city)) || (disp.showOpeningHours && d.openingHours) || (disp.showLicense && d.licenseNumber)) ? (
              <div className={`bg-card border border-border rounded-2xl divide-y divide-border overflow-hidden${disp.contactCardShadow ? ' shadow-md' : ''}`}>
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
                      className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold border border-border bg-muted/50 hover:bg-muted transition-colors disabled:opacity-50 flex-shrink-0"
                    >
                      {startConversation.isPending
                        ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        : <MessageCircle className="w-3.5 h-3.5" />}
                      Nous écrire
                    </button>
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
                {disp.showAddress && (d.address || d.city) && (
                  <div className="flex items-center gap-4 px-6 py-4">
                    <div className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 ${icoH2Cls}`} style={_icoColorSt}>
                      <MapPin className="w-4 h-4" />
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Adresse</p>
                      {d.address && <p className="font-medium text-foreground leading-snug">{d.address}</p>}
                      {d.city    && <p className="text-sm text-muted-foreground">{d.city}</p>}
                    </div>
                  </div>
                )}
                {disp.showOpeningHours && d.openingHours && (() => {
                  let rows: { day: string; open: boolean; from: string; to: string }[] = [];
                  try { rows = JSON.parse(d.openingHours); } catch {}
                  if (!rows.length) return null;
                  return (
                    <div className="px-6 py-4">
                      <div className="flex items-center gap-3 mb-3">
                        <div className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 ${icoH2Cls}`} style={_icoColorSt}>
                          <Clock className="w-4 h-4" />
                        </div>
                        <p className="text-xs text-muted-foreground">Horaires d'ouverture</p>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-y-1.5 gap-x-6 pl-12">
                        {rows.map(r => (
                          <div key={r.day} className="flex items-center justify-between gap-2 text-sm">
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
              </div>
            ) : (
              <div className="bg-muted/30 border border-dashed border-border rounded-2xl p-8 text-center text-muted-foreground">
                <Phone className="w-8 h-8 mx-auto mb-2 opacity-30" />
                <p className="text-sm">Aucune information de contact renseignée.</p>
              </div>
            )}

            {/* ── Inline booking form ── */}
            <div className={`bg-card border border-border rounded-2xl p-5 space-y-4${disp.contactCardShadow ? ' shadow-md' : ''}`}>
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
                  <p className="text-xs text-muted-foreground">Le concessionnaire sera informé de votre demande.</p>
                  <button
                    className="mt-2 text-xs underline text-muted-foreground"
                    onClick={() => { setInlineBookingDone(false); setInlineBookingDate(''); setInlineBookingNote(''); }}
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
                      const finalNote = [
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
                      <div key={b.id} className={`bg-card border border-border rounded-2xl overflow-hidden divide-y divide-border${disp.contactCardShadow ? ' shadow-md' : ''}`}>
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
                className={`${(disp as any).reviewsTitleSize ? `text-${(disp as any).reviewsTitleSize}` : 'text-2xl'} ${(disp as any).reviewsTitleBold !== false ? 'font-bold' : 'font-normal'} ${(disp as any).reviewsTitleCaps ? 'uppercase tracking-wide' : ''} ${h2AlignCls}`}
                style={{ fontFamily: (disp as any).reviewsTitleFont || undefined }}
              >
                {(disp as any).reviewsPageTitle || _tabSeo.h1 || TABS.find(t => t.id === 'avis')?.label}
              </h2>
            )}
            {/* Submit form */}
            {user ? (
              <div className="bg-card border border-border rounded-2xl p-5">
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
                  className="w-full text-sm border border-border rounded-xl px-3 py-2 bg-background resize-none focus:outline-none focus:ring-1 focus:ring-accent mb-3"
                />
                <button
                  onClick={() => myRating > 0 && submitReview.mutate({ rating: myRating, comment: myComment })}
                  disabled={myRating === 0 || submitReview.isPending}
                  className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium disabled:opacity-40 transition-colors focus:outline-none ${brandPrimary ? '' : 'bg-accent text-accent-foreground hover:bg-accent/90'}`}
                  style={brandBtnStyle}
                >
                  {submitReview.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  Publier l'avis
                </button>
              </div>
            ) : (
              <div className="bg-muted/30 border border-dashed border-border rounded-2xl p-6 text-center text-sm text-muted-foreground">
                Connectez-vous pour laisser un avis sur ce concessionnaire.{' '}
                <a href="/auth" className="font-medium underline underline-offset-2" style={brandLinkStyle ?? { color: 'hsl(var(--accent))' }}>
                  Créer un compte
                </a>
              </div>
            )}

            {/* Reviews list */}
            {reviewsLoading ? (
              <div className="space-y-3">{[1,2,3].map(i => <div key={i} className="h-24 bg-muted animate-pulse rounded-2xl" />)}</div>
            ) : (reviewsData as any)?.items?.length > 0 ? (
              <div className="space-y-3">
                {(reviewsData as any).items.map((r: any) => (
                  <div key={r.id} className="bg-card border border-border rounded-2xl px-5 py-4">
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
                      <span className="text-xs text-muted-foreground flex-shrink-0">
                        {new Date(r.createdAt).toLocaleDateString('fr-FR', { month: 'short', year: 'numeric' })}
                      </span>
                    </div>
                    {r.comment && <p className="text-sm text-muted-foreground pl-10">{r.comment}</p>}
                  </div>
                ))}
              </div>
            ) : (
              <div className="bg-muted/30 border border-dashed border-border rounded-2xl p-8 text-center text-muted-foreground">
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
          const posts: FtPost[] = (() => { try { const r = (disp as any).blogPosts; return Array.isArray(r) ? r : []; } catch { return []; } })();
          const openPost = posts.find(p => p.id === selectedPostId) ?? null;
          if (posts.length === 0) return (
            <div className="py-20 text-center text-muted-foreground">
              <FileText className="w-10 h-10 mx-auto mb-3 opacity-20" />
              <p className="text-sm font-medium">Aucun article pour le moment.</p>
              <p className="text-xs mt-1 opacity-60">Les articles de blog apparaîtront ici dès leur publication.</p>
            </div>
          );
          // ── Card grid with inline reader ──
          const BLOG_PAGE_SIZE = 6;
          const totalBlogPages = Math.ceil(posts.length / BLOG_PAGE_SIZE);
          const safeBlogPage   = Math.min(blogPage, Math.max(0, totalBlogPages - 1));
          const pagePosts      = posts.slice(safeBlogPage * BLOG_PAGE_SIZE, (safeBlogPage + 1) * BLOG_PAGE_SIZE);
          return (
            <div className="space-y-6">
            <div>
              <h2 className={`text-2xl font-bold ${h2AlignCls}`}>{_tabSeo.h1 || (disp as any).blogTitle || 'Blog'}</h2>
              {(disp as any).blogSubtitle && <p className={`text-sm text-muted-foreground mt-1 ${h2AlignCls}`}>{(disp as any).blogSubtitle}</p>}
              {posts.length > 0 && <p className={`text-xs text-muted-foreground mt-1 ${h2AlignCls}`}>{posts.length} article{posts.length > 1 ? 's' : ''}</p>}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {pagePosts.map(post => {
                const isOpen = post.id === selectedPostId;
                return (
                  <article
                    key={post.id}
                    className={`border border-border rounded-2xl bg-card overflow-hidden transition-shadow ${isOpen ? 'col-span-full' : 'flex flex-col group cursor-pointer hover:shadow-md'}`}
                    onClick={isOpen ? undefined : () => setSelectedPostId(post.id)}
                  >
                    {isOpen ? (
                      <>
                        {post.coverImage ? (
                          <div className="relative">
                            <div className="w-full rounded-t-2xl overflow-hidden" style={{ maxHeight: 400 }}>
                              <img src={post.coverImage} alt={post.title} className="w-full object-cover" style={{ maxHeight: 400 }} />
                            </div>
                            <button type="button" onClick={() => setSelectedPostId(null)} className="absolute top-3 right-3 w-8 h-8 rounded-full bg-black/40 backdrop-blur-sm flex items-center justify-center hover:bg-black/60 transition-colors text-white">
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        ) : null}
                        <div className="p-6 sm:p-8">
                          <div className="flex items-start justify-between gap-4 mb-2">
                            <h2 className="text-2xl font-bold text-foreground leading-tight">{post.title}</h2>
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
            </div>
          );
        })()}

        {/* ── Guide tab ── */}
        {tab === 'guide' && (() => {
          type FtSection = { id: string; image: string; text: string };
          type FtPost = { id: string; title: string; coverImage: string; intro?: string; body: string; sections?: FtSection[]; createdAt: string };
          const posts: FtPost[] = (() => { try { const r = (disp as any).guidePosts; return Array.isArray(r) ? r : []; } catch { return []; } })();
          const openPost = posts.find(p => p.id === selectedPostId) ?? null;
          if (posts.length === 0) return (
            <div className="py-20 text-center text-muted-foreground">
              <BookOpen className="w-10 h-10 mx-auto mb-3 opacity-20" />
              <p className="text-sm font-medium">Aucun guide pour le moment.</p>
              <p className="text-xs mt-1 opacity-60">Les guides et conseils apparaîtront ici dès leur publication.</p>
            </div>
          );
          // ── Card grid with inline reader ──
          const GUIDE_PAGE_SIZE  = 6;
          const totalGuidePages  = Math.ceil(posts.length / GUIDE_PAGE_SIZE);
          const safeGuidePage    = Math.min(guidePage, Math.max(0, totalGuidePages - 1));
          const pagePosts        = posts.slice(safeGuidePage * GUIDE_PAGE_SIZE, (safeGuidePage + 1) * GUIDE_PAGE_SIZE);
          return (
            <div className="space-y-6">
            <div>
              <h2 className={`text-2xl font-bold ${h2AlignCls}`}>{_tabSeo.h1 || (disp as any).guideTitle || 'Guide'}</h2>
              {(disp as any).guideSubtitle && <p className={`text-sm text-muted-foreground mt-1 ${h2AlignCls}`}>{(disp as any).guideSubtitle}</p>}
              {posts.length > 0 && <p className={`text-xs text-muted-foreground mt-1 ${h2AlignCls}`}>{posts.length} guide{posts.length > 1 ? 's' : ''}</p>}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {pagePosts.map(post => {
                const isOpen = post.id === selectedPostId;
                return (
                  <article
                    key={post.id}
                    className={`border border-border rounded-2xl bg-card overflow-hidden transition-shadow ${isOpen ? 'col-span-full' : 'flex flex-col group cursor-pointer hover:shadow-md'}`}
                    onClick={isOpen ? undefined : () => setSelectedPostId(post.id)}
                  >
                    {isOpen ? (
                      <>
                        {post.coverImage ? (
                          <div className="relative">
                            <div className="w-full rounded-t-2xl overflow-hidden" style={{ maxHeight: 400 }}>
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
                            <h2 className="text-2xl font-bold text-foreground leading-tight">{post.title}</h2>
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
            </div>
          );
        })()}

        {/* ── Custom pages ── */}
        {(customPages as any[]).map(p => tab === p.slug && (
          <div key={p.id} className="max-w-none text-foreground">
            {(() => { let tb = true, tc = false, isInfo = false; try { const c = JSON.parse(p.content || '{}'); tb = c.titleBold ?? true; tc = c.titleCaps ?? false; isInfo = c.__infoPage === true; } catch {} return isInfo ? null : <h2 className={`text-xl mb-6 tracking-wide ${h2AlignCls} ${tb ? 'font-bold' : 'font-normal'} ${tc ? 'uppercase' : ''}`}>{p.title}</h2>; })()}
            <InfoPageBlocks content={p.content ?? null} icoH2BoxStyle={icoH2BoxStyle} icoH3BoxStyle={icoH3BoxStyle} icoH2IcnCls={icoH2IcnCls} icoH3IcnCls={icoH3IcnCls} icoH2Cls={icoH2Cls} icoH3Cls={icoH3Cls} h2Align={_h2a} h3Align={_h3a} altSectionColor={brandPrimary} />
          </div>
        ))}
      </div>

      {/* ── Pourquoi nous choisir ? — full-width white band ── */}
      {tab === 'annonces' && (
        <div className="w-full bg-white dark:bg-card border-t border-border/40 py-12">
          <div className="max-w-[1320px] mx-auto px-4 sm:px-6">
            <h2 className={`text-lg mb-6 ${h2AlignCls} tracking-wide ${disp.whySectionBold != null ? (disp.whySectionBold !== false ? 'font-bold' : 'font-normal') : ''} ${disp.whySectionCaps ? 'uppercase' : ''}`}>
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
                  <div key={i} className="flex gap-5 px-6 py-8 rounded-2xl border border-border bg-background">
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
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Horaires & Contact — split map / details card ── */}
      {tabBottomSecs.includes('horaires') && ((disp.showPhone && d.phone) || (disp.showEmail && d.email) || (disp.showAddress && (d.address || d.city)) || (disp.showOpeningHours && d.openingHours)) && (
        <div className={_bottomSectionProps('horaires').cls} style={_bottomSectionProps('horaires').style}>
          <div className="max-w-[1320px] mx-auto px-4 sm:px-6">
            <h2 className={`text-lg font-bold mb-6 ${h2AlignCls} uppercase tracking-wide`}>
              Horaires & Contact
            </h2>
            <div className="rounded-3xl overflow-hidden shadow-lg border border-border bg-white grid grid-cols-1 lg:grid-cols-2 min-h-[560px]">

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
                  return (
                    <div className="w-full">
                      <div className="flex items-center justify-center gap-2 mb-3">
                        <Clock className="w-4 h-4 text-muted-foreground" />
                        <p className="text-[11px] uppercase tracking-wide text-muted-foreground font-semibold">Horaires d'ouverture</p>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-y-1.5 gap-x-6">
                        {rows.map(r => (
                          <div key={r.day} className="flex items-center justify-between gap-3 text-sm">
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

              </div>
            </div>
          </div>
        </div>
      )}

      {tabBottomSecs.includes('avis') && (reviewsData as any)?.items?.length > 0 && (
        <div className={_bottomSectionProps('avis').cls} style={_bottomSectionProps('avis').style}>
          <div className="max-w-[1320px] mx-auto px-4 sm:px-6">
            <h2 className={`text-lg mb-2 ${h2AlignCls} tracking-wide`}>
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
                <div key={r.id} className="bg-card border border-border rounded-2xl px-5 py-4">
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
      {tabBottomSecs.includes('contenus') && (() => {
        const blogPosts: any[]  = (() => { try { const r = disp.blogPosts;  return Array.isArray(r) ? r : []; } catch { return []; } })();
        const guidePosts: any[] = (() => { try { const r = disp.guidePosts; return Array.isArray(r) ? r : []; } catch { return []; } })();
        const recentBlogs  = [...blogPosts ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).slice(0, 1);
        const recentGuides = [...guidePosts].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).slice(0, 1);
        // All posts across both types, sorted by date
        const allContenus = [
          ...blogPosts.map((p: any)  => ({ ...p, _kind: 'blog'  as const })),
          ...guidePosts.map((p: any) => ({ ...p, _kind: 'guide' as const })),
        ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        const pageContenus = allContenus.slice(0, 3);
        if (allContenus.length === 0) return null;

        const fmt = (d: string) => { try { return new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }); } catch { return ''; } };

        // Mirror the size maps from the global typography <style> block
        const _tsMap: Record<string,string> = { sm:'0.875rem', base:'1rem', lg:'1.125rem', xl:'1.25rem', '2xl':'1.5rem' };
        const _txMap: Record<string,string> = { xs:'0.75rem', sm:'0.875rem', base:'1rem', lg:'1.125rem' };
        const labelStyle: React.CSSProperties = {
          fontSize: _tsMap[(disp.h3Size || disp.globalTitleSize) as string] ?? undefined,
          color:    ((disp.h3Color || disp.globalTitleColor) as string | undefined) ?? undefined,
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
              <div className="flex items-center mb-5">
                <div className="flex items-center gap-2">
                  <div className={`w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 ${icoH2Cls}`} style={_icoColorSt}>
                    <FileText className="w-3.5 h-3.5" />
                  </div>
                  <span className="font-bold uppercase tracking-widest text-sm" style={labelStyle}>Actualités &amp; Guides</span>
                </div>
              </div>

              {/* 3-column grid */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
                {pageContenus.map((post: any) => {
                  const isBlog = post._kind === 'blog';
                  const Icon   = isBlog ? FileText : BookOpen;
                  return (
                    <button key={post.id} type="button"
                      onClick={() => { setTab(post._kind); setSelectedPostId(post.id); }}
                      className="group flex flex-col bg-card border border-border rounded-3xl overflow-hidden shadow-sm hover:shadow-md hover:border-accent/30 transition-all text-left focus:outline-none w-full min-h-[520px]">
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
    </div>
    </>
  );
}
