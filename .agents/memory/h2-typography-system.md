---
name: H2 typography global inheritance system
description: How every storefront H2 connects to global typography settings — the full picture after the deep audit and fix cycle.
---

# H2 Global Typography — Complete Architecture

## Two enforcement mechanisms

### 1. CSS injection (lines ~2752–2830)
- Selector: `[data-dealer-content] h2` — specificity 0-1-1
- Beats any Tailwind class (0-1-0), LOSES to inline `style={}` (1-0-0)
- Only fires when at least one of h2*/h3*/h4*/global* fields is truthy
- `h2s = disp.h2Size || disp.globalTitleSize` — fall-through to legacy field
- Size map (`tsMap`) must include xs/sm/base/lg/xl/2xl/3xl — all added

### 2. `h2InlineStyle` (line ~1725)
- Inline CSSProperties computed from `_gh2Size`, `_gh2Color`, `_gh2Font`, `_gh2Italic`
- Only emits a property when the global field is explicitly set — silent otherwise
- React omits `undefined` properties → CSS injection fills the gap

## Key rule for per-element inline styles
- If an element has `style={{ fontSize: someRem }}` → inline wins over CSS injection
- If `fontSize: undefined` → React omits it → CSS injection applies
- **Critical**: `fontWeight` is often always-emitted in per-section IIFEs (700 or 400). That's intentional — it blocks CSS injection from overriding per-section bold.

## Every H2 site and its mechanism (post-fix)

| Site | Mechanism | Notes |
|------|-----------|-------|
| Most section H2s (~12 sites) | `style={h2InlineStyle}` | Correct; base class `text-xl` |
| InfoPageBlocks card H2s (256/276/296/352) | CSS injection | Per-card titleBold/titleSize now in inline style |
| InfoPageBlocks sm-grid group H2 (190) | CSS injection | Base `text-xl` (was text-lg) |
| InfoPageBlocks cta-strip H2 (314) | CSS injection | Base `text-xl` (was text-2xl) |
| "Pourquoi nous choisir" H2 (4883) | Own IIFE, reads h2Size + globalTitleSize | Base `text-xl` added; wm map has xs now |
| Blog/Guide page H2 (4532/4551/4694/4713) | Own IIFE with global fallback | Reads _gh2Size = h2Size \|\| globalTitleSize |
| Blog/Guide post detail H2 (4586/4758) | `style={h2InlineStyle}` | Base `text-2xl` intentionally (reader title) |
| Custom page title H2 (4860) | Own inline, reads globalTitleSize | Base `text-xl` added; extends m map; bold/caps default to global |
| FAQ section title H2 (5046) | `style={_hStyle}`, reads h2Size \|\| globalTitleSize | Correct |
| FAQ card-group section H2 (3504) | `style={_fSecHSt}`, reads h2Size \|\| globalTitleSize | Correct |
| labelStyle H2 (2101/5417) | `style={labelStyle}`, reads h2Size \|\| globalTitleSize | tsMap now has xs+3xl |
| Main DealerPage card-title H2 (3529/3544/3559/3574) | Per-card inline + global fallback | titleBold/titleSize moved to inline style |

## Baseline rule: ALL structural H2s must have `text-xl` as class base
This is the fallback when no global typography is configured AND the CSS injection is not active.
Exceptions: blog/guide post DETAIL titles (text-2xl) are intentionally larger as reader article titles.

## Size maps — must all include xs/sm/base/lg/xl/2xl/3xl
Several local maps (_m, _wm, _szM, _szM2, _tsMap, _fszM, _szMap, tsMap) are scattered across the file.
All have been extended to include xs and 3xl. The CSS injection tsMap is the critical one.

## "logo theme" = no such concept
User colloquially refers to "logo theme" to mean the typography panel global settings.
No preset typography theme exists — all settings are individually controlled via h2Size, h2Bold, etc.

**Why:** This whole audit was needed because H2s were being fixed incrementally without a complete map of all sites. Now documented for future reference.
