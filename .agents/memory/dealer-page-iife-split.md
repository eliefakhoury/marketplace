---
name: DealerPage IIFE split approach
description: How large tab sections were extracted from DealerPage.tsx into sub-components, and what gotchas to watch for
---

# DealerPage IIFE split approach

## Rule
Extract large `{tab === '...' && (() => { ... })()}` blocks into named components in `artifacts/marketplace/src/pages/dealer/`. Each extracted component receives all its data as props — no internal queries.

**Why:** DealerPage.tsx was 5,656 lines / 450KB+. Babel deoptimises files above 500KB, breaking HMR. Each extracted tab is a separate HMR boundary, so only the touched file re-transpiles on edit.

## Extracted so far
- `DealerBlogTab.tsx` — blog tab (`tab === 'blog'`)
- `DealerGuideTab.tsx` — guide tab (`tab === 'guide'`)
- `DealerVehiclesTab.tsx` — vehicle catalogue tab (`tab === 'vehicules'`, ~308 lines removed)
- `DealerAboutTab.tsx` — À propos tab (`tab === 'apropos'`, ~520 lines removed)

After these four extractions: **4,894 lines / ~293KB** — below the 500KB Babel threshold.

## How to apply
1. Identify the IIFE block: `{tab === 'X' && (() => { ... })()}` — the outer `})()}` is the closing marker (search for it, not for nested ones).
2. Create `artifacts/marketplace/src/pages/dealer/DealerXTab.tsx` with a typed props interface.
3. All variables computed inside the IIFE stay local inside the new component function body — they are NOT props.
4. Variables closed over from the parent (style helpers, state, callbacks) become props.
5. Replace the IIFE in DealerPage.tsx with `{tab === 'X' && <DealerXTab prop1={...} />}`.
6. Add the import near the other DealerBlogTab/DealerGuideTab imports.
7. Run `cd artifacts/marketplace && npx tsc --noEmit 2>&1 | grep "DealerXTab\|DealerPage"` to catch prop type errors.

## Prop type gotchas
- `brandPrimary` is `string | null` in DealerPage — tab component interfaces must accept `string | null` and use `brandPrimary ?? ''` where a `string` is required (e.g. `renderLinkedText` second arg).
- `h2CapsCls` must be explicitly listed as a prop AND passed from DealerPage — it is NOT automatically inherited.
- `_cardRad` is a `number` in DealerPage (not `string`) — match the type.

## Next candidates (not yet extracted)
- Contact tab (`tab === 'contact'`, lines ~3398–3895 in post-extraction file, ~498 lines) — complex: inline booking state, startConversation mutation, QR vCard, DealerMap
- Reviews tab (`tab === 'avis'`, ~133 lines) — simpler
- Homepage sections below the fold (`_renderHoraires`, `_renderAvis`, `_renderContenus` ordering, ~242 lines)
- Horaires/Contact bottom section (non-annonces tabs, ~203 lines)
- Footer/storefront footer (~192 lines)
Extracting Contact + Reviews + bottom sections would likely bring DealerPage under 3,000 lines.
