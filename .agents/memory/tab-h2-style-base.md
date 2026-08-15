---
name: Tab component H2 style base pattern
description: When DealerPage sections are extracted into sub-components, how to correctly inherit H2 typography; also covers the global-save reset pattern and '4xl' size map requirement
---

# Tab component H2 style base pattern

## The rule
Sub-components extracted from DealerPage (e.g. DealerBlogTab, DealerGuideTab) must use `h2InlineStyle` as the **base** of their section heading style object, then spread per-section override properties on top. Do not re-compute the full style from scratch.

**Why:** The parent computes `h2InlineStyle` from `_gh2SzM` (which includes '4xl'), `_gh2Color`, `_gh2Font`, and `_gh2Italic`. A local re-computation using `_szM` (missing '4xl') or the individual props will silently diverge when new keys are added to the main map, or when stale `blogTitleStyle`/`guideTitleStyle` values in `displayOptions` are checked first and shadow the global settings.

**How to apply:**
```tsx
// CORRECT — start from global, layer per-section overrides
const h2Style: React.CSSProperties = {
  ...h2InlineStyle,
  ...(_bts.size  ? { fontSize: _szM[_bts.size] ?? undefined }  : {}),
  ...(_bts.color ? { color: _bts.color }                       : {}),
  // etc.
};
// CORRECT — class uses parent's computed bold/caps, override only when per-section value is explicit
const h2Cls = `${_bts.bold != null ? ... : h2BoldCls} ${_bts.caps != null ? ... : h2CapsCls} ${alignCls}`;
```

```tsx
// WRONG — re-computes from scratch; misses '4xl', stale overrides shadow global
const h2Style: React.CSSProperties = {
  fontFamily: _bts.font || disp.globalFontFamily,
  fontSize:   _bts.size ? _szM[_bts.size] : _gh2Size ? _szM[_gh2Size] : undefined,
  // etc.
};
```

## Size map
Always use `{ xs, sm, base, lg, xl, '2xl', '3xl', '4xl' }` — the '4xl' entry (`2.25rem`) must be present everywhere:
- `_gh2SzM` in DealerPage.tsx (master map) ✓
- `tsMap` in DealerPage.tsx CSS injection
- `_sM` in `InfoPageBlocks` (DealerPage.tsx)
- `_m` in custom-page h2 (DealerPage.tsx)
- `_m` in contact tab (DealerPage.tsx)
- `_wm` in WhyUs section (DealerPage.tsx)
- `_fszM` in DealerAboutTab.tsx FAQ section

## Bold and caps on post titles
When rendering the expanded post title `<h2>`, always include `h2BoldCls` AND `h2CapsCls` in the className alongside `h2InlineStyle` — omitting either breaks the typography panel's control over those properties.

## Google Font loading — use <link>, never @import in dynamic <style>
`@import url(...)` inside a `<style dangerouslySetInnerHTML>` element inserted by React is **silently ignored by Chrome** after page load. The CSS `font-family` rule still applies, but since the font never loads, the browser falls back to system-ui — the page appears unchanged to the user.

**Fix**: Call `loadGoogleFontOnce(family)` inside a `useEffect` that fires whenever `displayOptions.globalFontFamily` changes. The `useEffect` **must** be placed before any early returns in `DealerPage` (i.e., alongside the other `useEffect`s around line 1280, reading from the raw `(dealer as any)?.displayOptions` string, NOT from the computed `disp` object which is declared later). Placing it after an early return causes a React rules-of-hooks violation.

`loadGoogleFontOnce` appends `<link rel="stylesheet" href="...googleapis.com/...">` to `document.head` — this is reliably processed by every browser regardless of when it's inserted.

## Tri-state caps/bold emission in injected CSS
The storefront's injected `[data-dealer-content] h2/h3/h4` CSS uses tri-state logic: explicit `true` emits `uppercase`/`bold`, explicit `false` emits `none`/`normal` (so the global setting overrides structural Tailwind classes site-wide), `undefined` emits nothing (keeps each section's structural default). Don't collapse this to a boolean.

## Global typography save reset (DealerDashboardPage TypographySection.handleSave)
The global save must clear ALL per-section font overrides so the new global settings propagate everywhere:
- `resetCards` must include `titleFont: '', textFont: ''` (in addition to size/bold/italic/caps)
- Top-level keys that must be cleared: `descriptionTitleFont`, `descriptionFont`, `descriptionSubtitleFont`, `descriptionTitleItalic`, `descriptionSubtitleItalic`
- Already cleared: `whySectionFont`, `reviewsTitleFont`, `contactTitleFont`, `sectionTitleFont` (via resetCards)

**Why:** If a section has `descriptionTitleFont: 'Arial'` stored in `displayOptions`, the description h2 gets `style={{ fontFamily: 'Arial' }}` (inline specificity 1,0,0) which overrides the CSS injection (`[data-dealer-content] * { font-family: 'NewFont' }`, specificity 0,1,0) and `h2InlineStyle`. The user sees the font not changing even after saving global typography. Clearing these fields on global save makes the section fall back to the CSS injection / h2InlineStyle which both read the new global font.

## Button-descendant typography revert trap
The injected storefront CSS deliberately reverts color/font-size/weight/style/transform for headings, p, and span inside `<button>` / `a[role=button]` (specificity 0,1,2). Any heading rendered inside a clickable button card (e.g. homepage blog/guide content cards) will NEVER pick up global heading settings via the stylesheet — the style must be applied INLINE (spread h2InlineStyle + inline fontWeight/textTransform from the tri-state h2Bold/h2Caps). Cards wrapped in `<article>` (blog/guide tab lists) are unaffected. Also: card "titles" rendered as `<p>` with hardcoded font-bold text-lg are invisible to heading selectors — make them real headings.

## Card titles follow H2, not H3
All storefront card titles (vehicle ListingCard, blog/guide list cards) are `<h3>` elements, but dealers expect them to follow the GLOBAL H2 settings. Solution: marker classes `listing-card-title` / `post-card-title` + an injected rule `[data-dealer-content] h3.listing-card-title, [data-dealer-content] h3.post-card-title { ...h2 values... }` (specificity 0,2,1, beats the generic h3 rule). When debugging "global settings don't apply", first run a LOUD test (set red/3xl/caps directly in DB, screenshot, restore) — the dealer's real settings are often visually identical to defaults (#000000 + bold), which masquerades as a bug.

## Stale displayOptions keys can hijack new fallback features
When adding new displayOptions keys with "absent = fallback" semantics (e.g. cardTitle*), first check dealer rows for pre-existing keys with the same names — dealer 2 had inert cardTitleColor/#444444 + cardTitleItalic from an old experiment that instantly activated and looked like "global settings not followed". Query: `SELECT id FROM dealers WHERE display_options::jsonb ?| array['newKey1','newKey2']` and clear inert leftovers before shipping.

## Inline-style rule for per-element overrides
The global `[data-dealer-content] h3` (and h1/h2/h4/p) CSS rules have specificity 0,1,1 and BEAT Tailwind utility classes (0,1,0). Any per-element typography override (per-branch name bold/caps, per-card styles) must be applied as INLINE styles, never as `font-bold`/`uppercase` classes, or the global settings silently win.
