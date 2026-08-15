import React from 'react';
import { CreditCard, BarChart2, Clock, Globe, Car, ShieldCheck, Play, MessageCircle, Phone, Loader2, ChevronDown, Users } from 'lucide-react';

interface DealerAboutTabProps {
  d: any;
  disp: any;
  dealerId: number | undefined;
  user: any;
  isOwnDealer: boolean;
  staffData: any;
  stats: any;
  liveCount: number;
  totalViews: number;
  // Typography
  h2InlineStyle: React.CSSProperties;
  h2BoldCls: string;
  h2CapsCls: string;
  h2AlignCls: string;
  h2JustifyCls: string;
  h3AlignCls: string;
  h3JustifyCls: string;
  _gh2SzM: Record<string, string>;
  // Global H2 computed vars (used in card title rendering)
  _gh2Font: string;
  _gh2Size: string;
  _gh2Bold: any;
  _gh2Italic: any;
  _gh2Color: string;
  // Icon / card style helpers
  icoH2Cls: string;
  icoH3Cls: string;
  icoH2BoxStyle: React.CSSProperties;
  icoH3BoxStyle: React.CSSProperties;
  icoH2InlBoxStyle: React.CSSProperties;
  icoH2IcnCls: string;
  icoH3IcnCls: string;
  _icoColorSt: React.CSSProperties;
  _cardRadStyle: React.CSSProperties;
  _cardRad: number;
  _pageBackground: string | undefined;
  brandPrimary: string | null | undefined;
  renderWhyIcon: (icon: string, cls: string) => React.ReactNode;
  // Actions
  startConversation: any;  // mutation object from react-query
  setLocation: (path: string) => void;
  toast: (...args: any[]) => void;
  t?: (s: string) => string;
}

export function DealerAboutTab({
  d, disp, user, isOwnDealer,
  staffData, stats, liveCount, totalViews,
  h2InlineStyle, h2BoldCls, h2CapsCls, h2AlignCls, h2JustifyCls,
  h3AlignCls, h3JustifyCls,
  _gh2SzM, _gh2Font, _gh2Size, _gh2Bold, _gh2Italic, _gh2Color,
  icoH2Cls, icoH3Cls, icoH2BoxStyle, icoH3BoxStyle, icoH2InlBoxStyle,
  icoH2IcnCls, icoH3IcnCls,
  _icoColorSt, _cardRadStyle,
  _pageBackground, brandPrimary,
  renderWhyIcon, startConversation, setLocation, toast,
  t = (s) => s,
}: DealerAboutTabProps) {
  const hasDesc  = !!(disp.showDescription && d.description);
  const hasVideo = !!(disp.promoVideoUrl && disp.showPromoVideo !== false);
  const hasCards = !!(disp.infoCards && (disp.infoCards as any[]).length > 0);

  // Build card groups. Generalized section rule (applies to ALL card kinds):
  //  • A card with a non-empty sectionTitle emits a 'section-header' group (one
  //    H2) right before it, then the card renders normally beneath it. This is
  //    the sectionTitle-level header — NOT the cards' own inner titles, which
  //    still render inside their group.
  //  • A card with a blank sectionTitle joins the current section (no new H2).
  //  • Consecutive sm/team/faq cards still merge into their grids/accordions,
  //    but a filled sectionTitle mid-run starts a fresh run (and header).
  //  • Divider → separator (splits alternating background bands, as before).
  const cardGroups: Array<{ kind: 'sm-grid'; cards: any[] } | { kind: 'team-grid'; cards: any[] } | { kind: 'faq-group'; cards: any[] } | { kind: 'section-header'; sectionTitle: string; sectionSubtitle: string; sectionTitleIcon: string; sectionTitleFont: string; sectionTitleSize: string; sectionTitleBold?: boolean; sectionTitleItalic?: boolean; sectionTitleCaps?: boolean; sectionTitleColor: string } | { kind: 'single'; card: any } | { kind: 'divider' }> = [];
  const _emitHeader = (c: any) => {
    if (c.sectionTitle?.trim()) {
      cardGroups.push({ kind: 'section-header', sectionTitle: c.sectionTitle || '', sectionSubtitle: c.sectionSubtitle || '', sectionTitleIcon: c.sectionTitleIcon || '', sectionTitleFont: c.sectionTitleFont || '', sectionTitleSize: c.sectionTitleSize || '', sectionTitleBold: c.sectionTitleBold, sectionTitleItalic: c.sectionTitleItalic, sectionTitleCaps: c.sectionTitleCaps, sectionTitleColor: c.sectionTitleColor || '' });
    }
  };
  if (hasCards) {
    let ci = 0;
    const allCards: any[] = disp.infoCards as any[];
    while (ci < allCards.length) {
      if (allCards[ci].size === 'divider') {
        cardGroups.push({ kind: 'divider' }); ci++;
      } else if (allCards[ci].size === 'sm') {
        _emitHeader(allCards[ci]);
        const grp: any[] = [allCards[ci]]; ci++;
        while (ci < allCards.length && allCards[ci].size === 'sm' && !allCards[ci].sectionTitle?.trim()) { grp.push(allCards[ci]); ci++; }
        cardGroups.push({ kind: 'sm-grid', cards: grp });
      } else if (allCards[ci].size === 'team-member') {
        _emitHeader(allCards[ci]);
        const grp: any[] = [allCards[ci]]; ci++;
        while (ci < allCards.length && allCards[ci].size === 'team-member' && !allCards[ci].sectionTitle?.trim()) { grp.push(allCards[ci]); ci++; }
        cardGroups.push({ kind: 'team-grid', cards: grp });
      } else if (allCards[ci].size === 'faq') {
        _emitHeader(allCards[ci]);
        const grp: any[] = [allCards[ci]]; ci++;
        while (ci < allCards.length && allCards[ci].size === 'faq' && !allCards[ci].sectionTitle?.trim()) { grp.push(allCards[ci]); ci++; }
        cardGroups.push({ kind: 'faq-group', cards: grp });
      } else {
        _emitHeader(allCards[ci]);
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

  // Split into sections for alternating section backgrounds.
  //  • A divider ends the current section and starts a fresh one (divider itself
  //    is a split marker, not rendered as section content).
  //  • A section-header (emitted when a card has a non-empty sectionTitle) also
  //    ends the current section and starts a NEW visual band; the header node is
  //    placed as the first element of that new section so its H2 renders inside
  //    the new band. This mirrors the main DealerPage home-info-card path where
  //    each filled sectionTitle advances the alternating background.
  //  • A headerless first run stays in section 0 (no band, normal page flow).
  const _aprSec: any[][] = [[]];
  for (const _g of cardGroups) {
    if (_g.kind === 'divider') {
      _aprSec.push([]);
    } else if (_g.kind === 'section-header') {
      // Only start a new band if the current section already has content;
      // otherwise reuse the empty section so we don't create a blank band.
      if (_aprSec[_aprSec.length - 1].length > 0) _aprSec.push([]);
      _aprSec[_aprSec.length - 1].push(_g);
    } else {
      _aprSec[_aprSec.length - 1].push(_g);
    }
  }

  // ── Global H3 settings (per-item wins; global fills gaps; globalTitle* is the
  //    final fallback for size/color — mirroring the compliant sibling sites). ──
  const _gh3Bold   = (disp as any).h3Bold;
  const _gh3Italic = (disp as any).h3Italic;
  const _gh3Caps   = (disp as any).h3Caps;
  const _gh3Size   = ((disp as any).h3Size  || (disp as any).globalTitleSize  || '') as string;
  const _gh3Color  = ((disp as any).h3Color || (disp as any).globalTitleColor || '') as string;
  const _gh3Font   = ((disp as any).globalFontFamily || '') as string;
  // Resolve an H3-level heading's inline style from a per-item source object,
  // using the given per-item key prefix ('title' or 'subtitle').
  const _h3St = (src: any, key: 'title' | 'subtitle'): React.CSSProperties => {
    const piFont   = src?.[`${key}Font`];
    const piColor  = src?.[`${key}Color`];
    const piSize   = src?.[`${key}Size`];
    const piBold   = src?.[`${key}Bold`];
    const piItalic = src?.[`${key}Italic`];
    const size     = piSize || _gh3Size;
    const boldOn   = piBold != null ? piBold : (_gh3Bold !== false);
    const italicOn = piItalic != null ? piItalic : !!_gh3Italic;
    return {
      fontFamily: piFont || _gh3Font || undefined,
      color:      piColor || _gh3Color || undefined,
      fontSize:   size ? (_gh2SzM[size] ?? undefined) : undefined,
      fontWeight: boldOn ? 700 : 400,
      fontStyle:  italicOn ? 'italic' : undefined,
    };
  };
  // Tri-state caps for the className (undefined = follow global; false = off; true = on).
  const _h3CapsOn = (piCaps: any): boolean => piCaps != null ? !!piCaps : (_gh3Caps !== false);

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
                <h2 className={`text-xl tracking-wide ${h2AlignCls} ${group.cards[0]?.subtitleBold === false ? 'font-normal' : group.cards[0]?.subtitleBold === true ? 'font-bold' : h2BoldCls} ${group.cards[0]?.subtitleCaps !== false ? 'uppercase' : h2CapsCls}`} style={{ ...h2InlineStyle, fontFamily: (group.cards[0] as any)?.subtitleFont || _gh2Font || (h2InlineStyle as any).fontFamily || undefined, color: (group.cards[0] as any)?.subtitleColor || _gh2Color || (h2InlineStyle as any).color || undefined, fontSize: (group.cards[0] as any)?.subtitleSize ? (_gh2SzM[(group.cards[0] as any).subtitleSize] ?? undefined) : (_gh2Size ? (_gh2SzM[_gh2Size] ?? undefined) : (h2InlineStyle as any).fontSize), fontStyle: (group.cards[0] as any)?.subtitleItalic != null ? ((group.cards[0] as any).subtitleItalic ? 'italic' : undefined) : (_gh2Italic ? 'italic' : (h2InlineStyle as any).fontStyle) }}>{group.h2}</h2>
              )}
              <div className={`grid gap-3 ${group.cards.length === 1 ? 'grid-cols-1 max-w-sm' : group.cards.length === 2 ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-3'}`}>
                {group.cards.map((card: any, i: number) => (
                  <div key={i} className={`bg-card border border-border rounded-2xl p-4 flex items-start gap-3${card.shadow ? ' shadow-md' : ''}`} style={_cardRadStyle}>
                    {card.icon ? <div className={`rounded-xl ${icoH2Cls}`} style={{ ...icoH2BoxStyle, marginTop: '0.125rem' }}>
                      {renderWhyIcon(card.icon, icoH2IcnCls)}
                    </div> : null}
                    <div className="min-w-0">
                      {card.title && <h3 className={`sec-card-title leading-snug ${h3AlignCls} ${_h3CapsOn((card as any).titleCaps) ? 'uppercase tracking-wide' : ''}`} style={_h3St(card, 'title')}>{card.title}</h3>}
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
                {nm && <p className={`text-sm leading-tight ${_h3CapsOn((c as any).titleCaps) ? 'uppercase tracking-wide' : ''}`} style={_h3St(c, 'title')}>{nm}</p>}
                {c.subtitle && <p className="text-xs text-muted-foreground leading-snug -mt-1">{c.subtitle}</p>}
                {c.text && <p className="text-xs text-muted-foreground leading-relaxed">{c.text}</p>}
              </div>
            );
          })}
        </div>
      );
    }
    if (grp.kind === 'section-header') {
      const _fszM: Record<string,string> = { xs:'0.75rem', sm:'0.875rem', base:'1.125rem', lg:'1.5rem', xl:'2rem', '2xl':'2.75rem', '3xl':'3.25rem', '4xl':'3.75rem' };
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
        <div key={gi} className={`${h2AlignCls}`}>
          <h2 className={`font-bold tracking-tight flex items-center gap-2 ${h2JustifyCls} ${h2AlignCls}`} style={_fSecHSt}>{grp.sectionTitleIcon ? <span className={`shrink-0 ${icoH2Cls}`} style={icoH2InlBoxStyle}>{renderWhyIcon(grp.sectionTitleIcon as string, icoH2IcnCls)}</span> : null}{grp.sectionTitle}</h2>
          {grp.sectionSubtitle && <p className="mt-1.5 text-sm text-foreground/60">{grp.sectionSubtitle}</p>}
        </div>
      );
    }
    if (grp.kind === 'faq-group') {
      return (
        <div key={gi}>
          <div className={`border border-border overflow-hidden divide-y divide-border${(grp.cards as any[]).some((c: any) => c.shadow) ? ' shadow-md' : ''}`} style={_cardRadStyle}>
            {(grp.cards as any[]).map((c: any, i: number) => (
              <details key={i} className="group">
                <summary className="flex items-center justify-between gap-3 px-5 py-4 cursor-pointer list-none select-none hover:opacity-90 transition-opacity"
                  style={{ backgroundColor: c.bgColor || undefined, color: c.faqTextColor || undefined }}>
                  <span className={`text-sm leading-snug ${_h3CapsOn((c as any).titleCaps) ? 'uppercase tracking-wide' : ''}`} style={{ ..._h3St(c, 'title'), color: (c as any).faqTitleColor || (c as any).titleColor || c.faqTextColor || _gh3Color || undefined }}>{c.title || 'Question'}</span>
                  <ChevronDown className="w-4 h-4 flex-shrink-0 transition-transform group-open:rotate-180" style={{ color: c.faqTextColor || undefined }} />
                </summary>
                {c.text && <div className="px-5 pb-4 pt-2 text-sm leading-relaxed bg-white border-t border-gray-300 text-foreground/80"
                  style={{ fontFamily: c.textFont || undefined, color: (c as any).faqBodyColor || undefined }}>{c.text}</div>}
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
          {card.title && <h2 className={`text-xl mb-4 tracking-wide flex items-center gap-2 ${h2JustifyCls} ${h2AlignCls} ${card.titleCaps !== false ? 'uppercase' : ''}`} style={{ fontFamily: card.titleFont || _gh2Font || undefined, fontStyle: (card as any).titleItalic ? 'italic' : (_gh2Italic ? 'italic' : undefined), fontSize: card.titleSize ? (_gh2SzM[card.titleSize] ?? undefined) : (_gh2Size ? (_gh2SzM[_gh2Size] ?? undefined) : undefined), fontWeight: (card as any).titleBold === false ? 400 : (card as any).titleBold === true ? 700 : (_gh2Bold === false ? 400 : 700), color: (card as any).titleColor || _gh2Color || undefined }}>{card.icon ? <span className={`shrink-0 ${icoH2Cls}`} style={icoH2InlBoxStyle}>{renderWhyIcon(card.icon, icoH2IcnCls)}</span> : null}{card.title}</h2>}
          <div className={`bg-card border border-border rounded-2xl overflow-hidden${card.shadow ? ' shadow-md' : ''}`} style={_cardRadStyle}>
            {card.image && <div className="relative w-full" style={{ height: imgH }}><img src={card.image} alt="" className="absolute inset-0 w-full h-full object-cover" /></div>}
            <div className="flex flex-col justify-center p-6">
              {card.subtitle && <h3 className={`text-lg mb-3 tracking-wide ${h3AlignCls} ${_h3CapsOn((card as any).subtitleCaps) ? 'uppercase' : ''}`} style={_h3St(card, 'subtitle')}>{card.subtitleIcon && <span className={`mr-1.5 align-middle relative -top-px ${icoH3Cls}`} style={icoH3BoxStyle}>{renderWhyIcon(card.subtitleIcon, icoH3IcnCls)}</span>}{card.subtitle}</h3>}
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
          {card.title && <h2 className={`text-xl mb-4 tracking-wide flex items-center gap-2 ${h2JustifyCls} ${h2AlignCls} ${card.titleCaps !== false ? 'uppercase' : ''}`} style={{ fontFamily: card.titleFont || _gh2Font || undefined, fontStyle: (card as any).titleItalic ? 'italic' : (_gh2Italic ? 'italic' : undefined), fontSize: card.titleSize ? (_gh2SzM[card.titleSize] ?? undefined) : (_gh2Size ? (_gh2SzM[_gh2Size] ?? undefined) : undefined), fontWeight: (card as any).titleBold === false ? 400 : (card as any).titleBold === true ? 700 : (_gh2Bold === false ? 400 : 700), color: (card as any).titleColor || _gh2Color || undefined }}>{card.icon ? <span className={`shrink-0 ${icoH2Cls}`} style={icoH2InlBoxStyle}>{renderWhyIcon(card.icon, icoH2IcnCls)}</span> : null}{card.title}</h2>}
          <div className={`bg-card border border-border rounded-2xl overflow-hidden flex${card.shadow ? ' shadow-md' : ''}`} style={{ minHeight: '280px', ..._cardRadStyle }}>
            {card.image && (<div className="w-2/5 flex-shrink-0 relative"><img src={card.image} alt="" className="absolute inset-0 w-full h-full object-cover" /></div>)}
            <div className={`flex flex-col justify-center p-6 ${card.image ? 'w-3/5' : 'w-full'}`}>
              {card.subtitle && <h3 className={`text-lg mb-3 tracking-wide ${h3AlignCls} ${_h3CapsOn((card as any).subtitleCaps) ? 'uppercase' : ''}`} style={_h3St(card, 'subtitle')}>{card.subtitleIcon && <span className={`mr-1.5 align-middle relative -top-px ${icoH3Cls}`} style={icoH3BoxStyle}>{renderWhyIcon(card.subtitleIcon, icoH3IcnCls)}</span>}{card.subtitle}</h3>}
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
          {card.title && <h2 className={`text-xl mb-4 tracking-wide flex items-center gap-2 ${h2JustifyCls} ${h2AlignCls} ${card.titleCaps !== false ? 'uppercase' : ''}`} style={{ fontFamily: card.titleFont || _gh2Font || undefined, fontStyle: (card as any).titleItalic ? 'italic' : (_gh2Italic ? 'italic' : undefined), fontSize: card.titleSize ? (_gh2SzM[card.titleSize] ?? undefined) : (_gh2Size ? (_gh2SzM[_gh2Size] ?? undefined) : undefined), fontWeight: (card as any).titleBold === false ? 400 : (card as any).titleBold === true ? 700 : (_gh2Bold === false ? 400 : 700), color: (card as any).titleColor || _gh2Color || undefined }}>{card.icon ? <span className={`shrink-0 ${icoH2Cls}`} style={icoH2InlBoxStyle}>{renderWhyIcon(card.icon, icoH2IcnCls)}</span> : null}{card.title}</h2>}
          <div className={`bg-card border border-border overflow-hidden flex${card.shadow ? ' shadow-md' : ''}`} style={{ minHeight: '520px', ..._cardRadStyle }}>
            {card.image && (<div className="w-1/2 flex-shrink-0 relative"><img src={card.image} alt="" className="absolute inset-0 w-full h-full object-cover" /></div>)}
            <div className={`flex flex-col justify-center p-6 ${card.image ? 'w-1/2' : 'w-full'}`}>
              {card.subtitle && <h3 className={`text-lg mb-3 tracking-wide ${h3AlignCls} ${_h3CapsOn((card as any).subtitleCaps) ? 'uppercase' : ''}`} style={_h3St(card, 'subtitle')}>{card.subtitleIcon && <span className={`mr-1.5 align-middle relative -top-px ${icoH3Cls}`} style={icoH3BoxStyle}>{renderWhyIcon(card.subtitleIcon, icoH3IcnCls)}</span>}{card.subtitle}</h3>}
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
        {card.title && <h2 className={`text-xl mb-4 tracking-wide ${h2AlignCls} ${card.titleCaps !== false ? 'uppercase' : ''}`} style={{ fontFamily: card.titleFont || _gh2Font || undefined, fontStyle: (card as any).titleItalic ? 'italic' : (_gh2Italic ? 'italic' : undefined), fontSize: card.titleSize ? (_gh2SzM[card.titleSize] ?? undefined) : (_gh2Size ? (_gh2SzM[_gh2Size] ?? undefined) : undefined), fontWeight: (card as any).titleBold === false ? 400 : (card as any).titleBold === true ? 700 : (_gh2Bold === false ? 400 : 700), color: (card as any).titleColor || _gh2Color || undefined }}>{card.title}</h2>}
        <div className={`bg-card border border-border p-5 flex items-start gap-4${card.shadow ? ' shadow-md' : ''}`} style={_cardRadStyle}>
          {card.icon ? <div className={`rounded-xl ${icoH2Cls}`} style={icoH2BoxStyle}>{renderWhyIcon(card.icon, icoH2IcnCls)}</div> : null}
          <div>
            {card.subtitle && <h3 className={`text-lg mb-2 tracking-wide ${h3AlignCls} ${_h3CapsOn((card as any).subtitleCaps) ? 'uppercase' : ''}`} style={_h3St(card, 'subtitle')}>{card.subtitleIcon && <span className={`mr-1.5 align-middle relative -top-px ${icoH3Cls}`} style={icoH3BoxStyle}>{renderWhyIcon(card.subtitleIcon, icoH3IcnCls)}</span>}{card.subtitle}</h3>}
            {card.text && <p className={`${card.textSize ? `text-${card.textSize}` : ''} text-muted-foreground leading-relaxed`} style={{ fontFamily: card.textFont || undefined }}>{card.text}</p>}
            {card.cta && card.ctaUrl && <div className={`mt-4 flex ${{ center: 'justify-center', right: 'justify-end' }[(card as any).ctaAlign as string] ?? 'justify-start'}`}><a href={card.ctaUrl} data-dealer-cta {...(/^https?:\/\//.test(card.ctaUrl) ? { target: '_blank', rel: 'noopener noreferrer' } : {})} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors">{card.cta}</a></div>}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-8">
      {(() => {
        return (
          <>
            {/* ── Description ── */}
            {hasDesc && (() => {
              const rawUrl   = hasVideo ? disp.promoVideoUrl as string : '';
              const ytEmbed  = hasVideo ? getYtEmbed(rawUrl) : null;
              const videoEl  = hasVideo ? (
                ytEmbed
                  ? <div className="relative w-full rounded-xl overflow-hidden" style={{ paddingBottom: '56.25%' }}>
                      <iframe src={ytEmbed} title={t('Vidéo de présentation')}
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen className="absolute inset-0 w-full h-full border-0" />
                    </div>
                  : <video src={rawUrl} poster={disp.promoVideoThumbnail as string | undefined || undefined}
                      controls className="w-full rounded-xl" style={{ maxHeight: '320px', background: '#000' }} />
              ) : null;
              return (
                <div>
                  <h2 className={`text-xl mb-4 tracking-wide flex items-center ${(disp as any).descriptionTitleAlign === 'center' ? 'justify-center text-center' : (disp as any).descriptionTitleAlign === 'right' ? 'justify-end text-right' : (disp as any).descriptionTitleAlign === 'left' ? 'justify-start text-left' : h2JustifyCls} gap-2 ${(disp.descriptionTitleBold != null ? disp.descriptionTitleBold : (disp as any).h2Bold !== false) ? 'font-bold' : 'font-normal'} ${((disp as any).descriptionTitleCaps != null ? (disp as any).descriptionTitleCaps : (disp as any).h2Caps !== false) ? 'uppercase' : ''}`}
                    style={(() => {
                      const _szM: Record<string,string> = { xs:'0.75rem', sm:'0.875rem', base:'1.125rem', lg:'1.5rem', xl:'2rem', '2xl':'2.75rem', '3xl':'3.25rem', '4xl':'3.75rem' };
                      const _sz = ((disp as any).descriptionTitleSize || (disp as any).h2Size || (disp as any).globalTitleSize || '') as string;
                      return {
                        fontFamily: (disp.descriptionTitleFont as string) || ((disp as any).globalFontFamily as string) || undefined,
                        fontStyle: ((disp as any).descriptionTitleItalic ?? (disp as any).h2Italic) ? 'italic' : undefined,
                        color: ((disp as any).descriptionTitleColor || (disp as any).h2Color || (disp as any).globalTitleColor) || undefined,
                        fontSize: _sz ? (_szM[_sz] ?? undefined) : undefined,
                      } as React.CSSProperties;
                    })()}>
                    {disp.descriptionTitleIcon ? <span className={`shrink-0 ${icoH2Cls}`} style={icoH2InlBoxStyle}>{renderWhyIcon(disp.descriptionTitleIcon as string, icoH2IcnCls)}</span> : null}{disp.descriptionTitle ?? t('À propos')}
                  </h2>
                  {disp.descriptionSubtitle && (
                    <h3 className={`${(disp as any).descriptionSubtitleSize ? `text-${(disp as any).descriptionSubtitleSize}` : 'text-lg'} mb-4 tracking-wide ${(disp as any).descriptionSubtitleAlign === 'center' ? 'text-center justify-center' : (disp as any).descriptionSubtitleAlign === 'right' ? 'text-right justify-end' : (disp as any).descriptionSubtitleAlign === 'left' ? 'text-left justify-start' : `${h3AlignCls} ${h3JustifyCls}`} flex items-center gap-1.5 ${disp.descriptionSubtitleBold !== false ? 'font-bold' : 'font-normal'} ${disp.descriptionSubtitleCaps ? 'uppercase' : ''}`} style={{ fontFamily: (disp as any).descriptionSubtitleFont || undefined, fontStyle: (disp as any).descriptionSubtitleItalic ? 'italic' : undefined, color: (disp as any).descriptionSubtitleColor || undefined }}>{disp.descriptionSubtitleIcon && <span className={`${icoH3Cls}`} style={icoH3BoxStyle}>{renderWhyIcon(disp.descriptionSubtitleIcon as string, icoH3IcnCls)}</span>}{disp.descriptionSubtitle as string}</h3>
                  )}
                  <div className={`bg-card border border-border p-6${disp.descriptionCardShadow ? ' shadow-md' : ''}`} style={_cardRadStyle}>
                    {typeof (disp as any).dealerType === 'string' && (disp as any).dealerType.trim() !== '' && (
                      <span className="inline-flex items-center gap-1.5 bg-muted text-muted-foreground text-xs font-semibold px-2.5 py-1 rounded-full border border-border mb-4">
                        <Car className="w-3.5 h-3.5" />
                        {((disp as any).dealerType as string).trim()}
                      </span>
                    )}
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
                    <Play className="w-5 h-5" />{t('Vidéo de présentation')}
                  </h2>
                  <div className="bg-card border border-border overflow-hidden sm:w-1/2" style={_cardRadStyle}>
                    {ytEmbed
                      ? <div className="relative w-full" style={{ paddingBottom: '56.25%' }}>
                          <iframe src={ytEmbed} title={t('Vidéo de présentation')}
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
            <CreditCard className="w-5 h-5" />{t('Paiements acceptés')}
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
              const roleLabel = s.role === 'manager' ? t('Manager') : t('Vendeur');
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
                            toast({ title: t('Erreur'), description: t("Impossible d'ouvrir la conversation."), variant: 'destructive' });
                          }
                        }}
                        disabled={startConversation.isPending}
                        className="flex items-center justify-center gap-1.5 w-full px-3 py-1.5 rounded-lg text-xs font-semibold border border-border bg-muted/50 hover:bg-muted transition-colors disabled:opacity-50"
                      >
                        {startConversation.isPending
                          ? <Loader2 className="w-3 h-3 animate-spin" />
                          : <MessageCircle className="w-3 h-3" />}
                        {t('Envoyer un message')}
                      </button>
                      {d.phone && (
                        <a
                          href={`tel:${d.phone}`}
                          className="flex items-center justify-center gap-1.5 w-full px-3 py-1.5 rounded-lg text-xs font-semibold border border-border bg-muted/50 hover:bg-muted transition-colors"
                        >
                          <Phone className="w-3 h-3" />
                          {t('Appeler')}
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
              <Car className="w-5 h-5" />{t('Marques représentées')}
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
            <BarChart2 className="w-5 h-5" />{t('Statistiques')}
          </h2>
          <div className={`bg-card border border-border p-6${disp.descriptionCardShadow ? ' shadow-md' : ''}`} style={_cardRadStyle}>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              <div>
                <p className="text-2xl font-bold text-green-600">{liveCount}</p>
                <p className="text-xs text-muted-foreground mt-0.5">{t('Annonces actives')}</p>
              </div>
              <div>
                <p className="text-2xl font-bold text-purple-600">{totalViews.toLocaleString('fr-FR')}</p>
                <p className="text-xs text-muted-foreground mt-0.5">{t('Vues totales')}</p>
              </div>
              {(stats as any).totalListings > 0 && (
                <div>
                  <p className="text-2xl font-bold text-blue-600">{(stats as any).totalListings}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{t('Total annonces')}</p>
                </div>
              )}
              {(d as any).foundingYear && (
                <div>
                  <p className="text-2xl font-bold text-orange-600">{new Date().getFullYear() - (d as any).foundingYear}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{t("Ans d'expérience")}</p>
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
              <Clock className="w-5 h-5" />{t("Horaires d'ouverture")}
            </h2>
            <div className={`bg-card border border-border p-6${(disp as any).descriptionCardShadow ? ' shadow-md' : ''}`} style={_cardRadStyle}>
              <div className="flex items-center gap-3 mb-4">
                {todayRowAP && (
                  <span className={`text-sm px-3 py-1.5 rounded-full font-semibold ${isOpenNowAP ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>
                    {isOpenNowAP ? `✓ ${t('Ouvert maintenant')}` : `✕ ${t('Fermé aujourd\u2019hui')}`}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-y-2 gap-x-6">
                {rows.map(r => (
                  <div key={r.day} className={`flex items-center justify-between gap-2 text-sm ${r.day === todayAbbrAP ? 'font-semibold' : ''}`}>
                    <span className="font-medium text-foreground w-8">{t(r.day)}</span>
                    {r.open
                      ? <span className="text-muted-foreground">{r.from} – {r.to}</span>
                      : <span className="text-muted-foreground italic">{t('Fermé')}</span>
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
                <Globe className="w-5 h-5" />{t('Langues parlées')}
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
              <ShieldCheck className="w-5 h-5" />{t('Certifications')}
            </h2>
            <div className={`bg-card border border-border p-5${disp.descriptionCardShadow ? ' shadow-md' : ''}`} style={_cardRadStyle}>
              <p className="text-sm text-muted-foreground leading-relaxed">{(disp as any).certifications}</p>
            </div>
          </div>
        )}
    </div>
  );
}
