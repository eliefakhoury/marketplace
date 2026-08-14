---
name: Tab component H2 style base pattern
description: When DealerPage sections are extracted into sub-components, how to correctly inherit H2 typography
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
Always use `{ xs, sm, base, lg, xl, '2xl', '3xl', '4xl' }` — the '4xl' entry must be present to match `_gh2SzM` in DealerPage.tsx.

## Bold and caps on post titles
When rendering the expanded post title `<h2>`, always include `h2BoldCls` AND `h2CapsCls` in the className alongside `h2InlineStyle` — omitting either breaks the typography panel's control over those properties.
