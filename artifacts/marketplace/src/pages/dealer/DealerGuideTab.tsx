import React from 'react';
import { BookOpen, Eye, X, ChevronLeft, ChevronRight } from 'lucide-react';
import { plainProps } from '@/lib/textAssist';

type FtSection = { id: string; image: string; text: string };
type FtPost    = { id: string; title: string; coverImage: string; intro?: string; body: string; sections?: FtSection[]; createdAt: string };

interface DealerGuideTabProps {
  posts:            any[];
  selectedPostId:   string | null;
  setSelectedPostId:(id: string | null) => void;
  guideSearch:      string;
  setGuideSearch:   (s: string) => void;
  guidePage:        number;
  setGuidePage:     (n: number) => void;
  disp:             any;
  brandPrimary:     string | null;
  _cardRad:         number;
  h2AlignCls:       string;
  h2BoldCls:        string;
  h2CapsCls:        string;
  h2InlineStyle:    React.CSSProperties;
  _gh2Size:         string;
  _gh2Bold:         boolean | null;
  _gh2Caps:         boolean | null;
  _gh2Italic:       boolean | null;
  _tabSeo:          any;
  renderLinkedText: (text: string, color: string, setTab: (t: string) => void) => React.ReactNode;
  stripLinks:       (text: string) => string;
  PostShareBar:     React.ComponentType<{ title: string; t?: (s: string) => string }>;
  InfoPageBlocks:   React.ComponentType<any>;
  icoH2BoxStyle:    React.CSSProperties;
  icoH3BoxStyle:    React.CSSProperties;
  icoH2InlBoxStyle: React.CSSProperties;
  icoH2IcnCls:      string;
  icoH3IcnCls:      string;
  icoH2Cls:         string;
  icoH3Cls:         string;
  renderWhyIcon:    (icon: string, cls: string) => React.ReactNode;
  _h2a:             string;
  _h3a:             string;
  setTab:           (tab: string) => void;
  t?:               (s: string) => string;
}

export function DealerGuideTab({
  posts: rawPosts, selectedPostId, setSelectedPostId,
  guideSearch, setGuideSearch, guidePage, setGuidePage,
  disp, brandPrimary, _cardRad, h2AlignCls, h2BoldCls, h2CapsCls, h2InlineStyle,
  _gh2Size, _gh2Bold, _gh2Caps, _gh2Italic, _tabSeo,
  renderLinkedText, stripLinks, PostShareBar, InfoPageBlocks,
  icoH2BoxStyle, icoH3BoxStyle, icoH2InlBoxStyle, icoH2IcnCls, icoH3IcnCls, icoH2Cls, icoH3Cls,
  renderWhyIcon,
  _h2a, _h3a, setTab,
  t = (s) => s,
}: DealerGuideTabProps) {
  const posts  = rawPosts as FtPost[];
  const _szM: Record<string,string> = { xs:'0.75rem', sm:'0.875rem', base:'1.125rem', lg:'1.5rem', xl:'2rem', '2xl':'2.75rem', '3xl':'3.25rem', '4xl':'3.75rem' };
  const _gts = disp.guideTitleStyle    ?? {};
  const _gss = disp.guideSubtitleStyle ?? {};

  // Global h2InlineStyle is the base; per-section overrides layer on top
  const h2Style: React.CSSProperties = {
    ...h2InlineStyle,
    ...(_gts.font  ? { fontFamily: _gts.font }                                          : {}),
    ...(_gts.size  ? { fontSize: _szM[_gts.size] ?? undefined }                        : {}),
    ...(_gts.bold  != null ? { fontWeight: _gts.bold ? 700 : 400 }                     : {}),
    ...(_gts.italic != null ? { fontStyle: _gts.italic ? 'italic' : 'normal' }         : {}),
    ...(_gts.caps  != null ? { textTransform: _gts.caps ? 'uppercase' : 'none' }       : {}),
    ...(_gts.color ? { color: _gts.color }                                              : {}),
  };
  const _gtsAlign = _gts.align ? (_gts.align === 'right' ? 'text-right' : _gts.align === 'left' ? 'text-left' : 'text-center') : h2AlignCls;
  const _gtsBoldCls = _gts.bold != null ? (_gts.bold ? 'font-bold' : 'font-normal') : h2BoldCls;
  const _gtsCapsCls = _gts.caps != null ? (_gts.caps ? 'uppercase' : '') : h2CapsCls;
  const h2Cls = `${_gtsBoldCls} ${_gtsCapsCls} ${_gtsAlign}`.trim();

  const subStyle: React.CSSProperties = {
    fontFamily:    _gss.font  || disp.globalFontFamily || undefined,
    fontSize:      _gss.size  ? (_szM[_gss.size] ?? undefined) : undefined,
    fontWeight:    _gss.bold  != null ? (_gss.bold  ? 700 : 400) : undefined,
    fontStyle:     _gss.italic   ? 'italic'    : undefined,
    textTransform: _gss.caps     ? 'uppercase' : undefined,
    color:         _gss.color || disp.h3Color || disp.globalTitleColor || undefined,
  };
  const subCls = `text-sm mt-1 ${_gss.align ? (_gss.align === 'right' ? 'text-right' : _gss.align === 'left' ? 'text-left' : 'text-center') : h2AlignCls}`;

  // Expanded post title (H2-level): global H2 typography fills gaps; falls back to text-2xl when no global size set.
  const _postH2Style: React.CSSProperties = {
    ...h2InlineStyle,
    color: h2InlineStyle.color || disp.h2Color || disp.globalTitleColor || undefined,
    fontFamily: h2InlineStyle.fontFamily || disp.globalFontFamily || undefined,
    ...(_gh2Size ? { fontSize: _szM[_gh2Size] ?? undefined } : {}),
  };
  // Post card title (H3-level): global H3 typography fills gaps; falls back to card default size when none set.
  const _postH3Style: React.CSSProperties = {
    fontFamily:    disp.globalFontFamily || undefined,
    fontSize:      (disp.h3Size || disp.globalTitleSize) ? (_szM[disp.h3Size || disp.globalTitleSize] ?? undefined) : undefined,
    fontWeight:    disp.h3Bold != null ? (disp.h3Bold ? 700 : 400) : undefined,
    fontStyle:     disp.h3Italic ? 'italic' : undefined,
    textTransform: disp.h3Caps ? 'uppercase' : undefined,
    color:         disp.h3Color || disp.globalTitleColor || undefined,
  };

  const Header = () => (
    <div>
      <h2 className={`text-xl flex items-center gap-2 ${_gtsAlign === 'text-center' ? 'justify-center' : _gtsAlign === 'text-right' ? 'justify-end' : 'justify-start'} ${h2Cls}`} style={h2Style}>{disp.guideTitleIcon ? <span className={`shrink-0 ${icoH2Cls}`} style={icoH2InlBoxStyle}>{renderWhyIcon(disp.guideTitleIcon as string, icoH2IcnCls)}</span> : null}{disp.guideTitle || _tabSeo.h1 || 'Guide'}</h2>
      {disp.guideSubtitle && <p className={`flex items-center gap-1.5 ${subCls.includes('text-center') ? 'justify-center' : subCls.includes('text-right') ? 'justify-end' : 'justify-start'} ${subCls}`} style={subStyle}>{disp.guideSubtitleIcon ? <span className={`${icoH3Cls}`} style={icoH3BoxStyle}>{renderWhyIcon(disp.guideSubtitleIcon as string, icoH3IcnCls)}</span> : null}{disp.guideSubtitle}</p>}
    </div>
  );

  if (posts.length === 0) return (
    <div className="space-y-6">
      <Header />
      <div className="py-20 text-center text-muted-foreground">
        <BookOpen className="w-10 h-10 mx-auto mb-3 opacity-20" />
        <p className="text-sm font-medium">{t('Aucun guide pour le moment.')}</p>
        <p className="text-xs mt-1 opacity-60">{t('Les guides et conseils apparaîtront ici dès leur publication.')}</p>
      </div>
    </div>
  );

  const GUIDE_PAGE_SIZE = 6;
  const filteredPosts   = guideSearch.trim()
    ? posts.filter(p => (p.title + ' ' + (p.intro ?? '') + ' ' + (p.body ?? '')).toLowerCase().includes(guideSearch.toLowerCase()))
    : posts;
  const totalGuidePages = Math.ceil(filteredPosts.length / GUIDE_PAGE_SIZE);
  const safeGuidePage   = Math.min(guidePage, Math.max(0, totalGuidePages - 1));
  const pagePosts       = filteredPosts.slice(safeGuidePage * GUIDE_PAGE_SIZE, (safeGuidePage + 1) * GUIDE_PAGE_SIZE);
  const cardRadStyle    = _cardRad ? _cardRad + 'px' : undefined;

  return (
    <div className="space-y-6">
      <div>
        <Header />
        {posts.length > 0 && (
          <p className={`text-xs text-muted-foreground mt-1 ${h2AlignCls}`}>
            {guideSearch.trim() ? `${filteredPosts.length} ${t('sur')} ${posts.length}` : posts.length} {posts.length > 1 ? t('guides') : t('guide')}
          </p>
        )}
      </div>

      {posts.length > 3 && (
        <div className="relative max-w-sm">
          <input
            {...plainProps}
            type="text" value={guideSearch}
            onChange={e => { setGuideSearch(e.target.value); setGuidePage(0); }}
            placeholder={t('Rechercher un guide…')}
            className="w-full pl-9 pr-3 py-2 text-sm border border-border rounded-xl bg-background focus:outline-none focus:ring-2 focus:ring-accent/50"
          />
          <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            <circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>
          </svg>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
        {filteredPosts.length === 0 && (
          <div className="col-span-full py-16 text-center text-muted-foreground">
            <p className="text-sm font-medium">{t('Aucun guide pour')} « {guideSearch} ».</p>
            <button type="button" onClick={() => setGuideSearch('')} className="mt-3 text-xs underline hover:text-foreground transition-colors">{t('Effacer la recherche')}</button>
          </div>
        )}
        {pagePosts.map(post => {
          const isOpen = post.id === selectedPostId;
          return (
            <article
              key={post.id}
              data-post-id={post.id}
              className={`border border-border bg-card overflow-hidden transition-shadow ${isOpen ? 'col-span-full' : 'flex flex-col group cursor-pointer hover:shadow-md'}`}
              style={{ borderRadius: cardRadStyle }}
              onClick={isOpen ? undefined : () => setSelectedPostId(post.id)}
            >
              {isOpen ? (
                <>
                  {post.coverImage ? (
                    <div className="relative">
                      <div className="w-full overflow-hidden" style={{ borderTopLeftRadius: cardRadStyle, borderTopRightRadius: cardRadStyle, maxHeight: 400 }}>
                        <img src={post.coverImage} alt={post.title} className="w-full object-cover" style={{ maxHeight: 400 }} />
                      </div>
                      <button type="button" onClick={() => setSelectedPostId(null)} className="absolute top-3 right-3 w-8 h-8 rounded-full bg-black/40 backdrop-blur-sm flex items-center justify-center hover:bg-black/60 transition-colors text-white">
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ) : null}
                  <div className="p-6 sm:p-8">
                    <div className="flex items-start justify-between gap-4 mb-1">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-semibold uppercase tracking-wide${brandPrimary ? '' : ' bg-muted text-muted-foreground'}`}
                        style={brandPrimary ? { backgroundColor: brandPrimary + '22', color: brandPrimary } : undefined}>
                        <BookOpen className="w-3 h-3" />{t('Guide')}
                      </span>
                      {!post.coverImage && (
                        <button type="button" onClick={() => setSelectedPostId(null)} className="shrink-0 w-8 h-8 rounded-full bg-muted flex items-center justify-center hover:bg-border transition-colors">
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                    <div className="flex items-start justify-between gap-4 mb-2">
                      <h2 className={`${_gh2Size ? '' : 'text-2xl'} ${h2BoldCls} ${h2CapsCls} leading-tight`} style={_postH2Style}>{post.title}</h2>
                    </div>
                    <p className="text-xs text-muted-foreground mb-6 opacity-60">
                      {(() => { try { return new Date(post.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }); } catch { return ''; } })()}
                    </p>
                    {post.intro && <p className="text-base font-medium text-foreground/80 leading-relaxed mb-6 border-l-4 border-border pl-4">{renderLinkedText(post.intro, brandPrimary ?? '', setTab)}</p>}
                    {post.body  && <p className="text-base text-foreground leading-relaxed whitespace-pre-wrap mb-8">{renderLinkedText(post.body,  brandPrimary ?? '', setTab)}</p>}
                    {(post.sections ?? []).map(section => (
                      <div key={section.id} className="mb-8">
                        {section.image && <div className="w-full rounded-xl overflow-hidden mb-4"><img src={section.image} alt="" className="w-full object-cover max-h-96" loading="lazy" /></div>}
                        {section.text  && <p className="text-base text-foreground leading-relaxed whitespace-pre-wrap">{renderLinkedText(section.text, brandPrimary ?? '', setTab)}</p>}
                      </div>
                    ))}
                    <PostShareBar title={post.title} t={t} />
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
                    <span
                      className={`inline-flex items-center self-start gap-1 px-2 py-0.5 mb-2 rounded-full text-[10px] font-semibold uppercase tracking-wide${brandPrimary ? '' : ' bg-muted text-muted-foreground'}`}
                      style={brandPrimary ? { backgroundColor: brandPrimary + '22', color: brandPrimary } : undefined}>
                      <BookOpen className="w-2.5 h-2.5" />{t('Guide')}
                    </span>
                    <h3 className="post-card-title font-semibold leading-snug mb-2" style={_postH3Style}>{post.title}</h3>
                    {post.intro && <p className="text-sm font-medium text-foreground/70 leading-relaxed mb-2 line-clamp-2">{stripLinks(post.intro)}</p>}
                    {post.body  && <p className="text-sm text-muted-foreground leading-relaxed line-clamp-3 flex-1 whitespace-pre-wrap">{stripLinks(post.body)}</p>}
                    {(post.sections ?? []).length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mt-3">
                        {(post.sections ?? []).filter(s => s.image).slice(0, 3).map(s => (
                          <img key={s.id} src={s.image} alt="" className="w-10 h-8 object-cover rounded" loading="lazy" />
                        ))}
                        {(post.sections ?? []).length > 3 && (
                          <span className="text-xs text-muted-foreground self-center">+{(post.sections ?? []).length - 3} {(post.sections ?? []).length - 3 > 1 ? t('photos') : t('photo')}</span>
                        )}
                      </div>
                    )}
                    <div className="flex items-center justify-between mt-auto pt-3">
                      <p className="text-xs text-muted-foreground opacity-60">
                        {(() => { try { return new Date(post.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }); } catch { return ''; } })()}
                      </p>
                      <button type="button" onClick={e => { e.stopPropagation(); setSelectedPostId(post.id); }} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors px-2 py-1 rounded-lg hover:bg-muted">
                        <Eye className="w-3.5 h-3.5" />
                        {t('Lire')}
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

      {/* Guide info cards */}
      {(() => {
        const _guideDef = disp.guideCardDefaults ?? {};
        const _gics: any[] = (() => { try { const r = disp.guideInfoCards; return Array.isArray(r) ? r : []; } catch { return []; } })()
          .map((c: any) => ({ ...c, titleSize: c.titleSize || _guideDef.titleSize || '', textSize: c.textSize || _guideDef.textSize || '' }));
        if (!_gics.length) return null;
        return (
          <InfoPageBlocks
            content={JSON.stringify({ __infoPage: true, infoCards: _gics })}
            icoH2BoxStyle={icoH2BoxStyle} icoH3BoxStyle={icoH3BoxStyle}
            icoH2IcnCls={icoH2IcnCls}    icoH3IcnCls={icoH3IcnCls}
            icoH2Cls={icoH2Cls}           icoH3Cls={icoH3Cls}
            h2Align={_h2a} h3Align={_h3a}
            altSectionColor={brandPrimary} cardRadius={_cardRad}
            sectionSpacing={disp.sectionSpacing ?? 40}
            sectionH2Style={{
              font: disp.globalFontFamily || '',
              size: disp.h2Size || disp.globalTitleSize || '',
              bold: disp.h2Bold !== false,
              italic: !!disp.h2Italic,
              caps: !!disp.h2Caps,
              color: disp.h2Color || disp.globalTitleColor || '',
            }}
            sectionH3Style={{
              font: disp.globalFontFamily || '',
              size: disp.h3Size || disp.globalTitleSize || '',
              bold: disp.h3Bold,
              italic: !!disp.h3Italic,
              caps: disp.h3Caps,
              color: disp.h3Color || disp.globalTitleColor || '',
            }}
            t={t}
          />
        );
      })()}
    </div>
  );
}
