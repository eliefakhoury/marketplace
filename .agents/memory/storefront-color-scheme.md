---
name: Storefront two-color scheme (Couleur A/B)
description: How the dealer storefront's automated color scheme resolves Couleur A (primary) and Couleur B (secondary), and the 'auto' page background.
---

# Storefront two-color scheme

- **"Fond des pages" is a TWO-colour alternation**: `displayOptions.pageBackground` (Couleur 1, coloured bands) + `pageBackground2` (Couleur 2, replaces hardcoded `bg-white` bands). In DealerPage all alternating white bands must go through `_whiteBandProps()` / `_whiteBg` — a raw `bg-white` on a band ignores Couleur 2. Both accept `'auto'` (resolves via `_autoPageBg`). InfoPageBlocks' internal section alternation takes `pageBg`/`pageBg2` props — new band render paths must accept them too.

- **Couleur A** = dealer top-level `primaryColor` field (NOT displayOptions). **Couleur B** = dealer top-level `secondaryColor` field. Both edited in `AccentColorPicker` (DealerDashboardPage), saved in one PATCH `/api/dealers/:id`, live-previewed via BroadcastChannel `dealer-display-options` messages `{dealerId, primaryColor, secondaryColor}`.
- `displayOptions.pageBackground === 'auto'` → storefront background resolves to Couleur B if set, else a 93%-white tint of Couleur A (`_autoPageBg` in DealerPage). The dashboard "Fond des pages" Auto swatch mirrors the same computation.
- DealerPage preview states: `previewSecondaryColor` uses `''` to mean "cleared" and `null` to mean "no preview" — keep that distinction when adding preview fields.
- **Why:** dealer-level color fields go through `UpdateDealerBody` (zod, strips unknown keys). Any new dealer column must be added to `lib/api-spec/openapi.yaml` UpdateDealer schema + `pnpm run codegen` in `lib/api-spec`, or the PATCH silently drops it.
