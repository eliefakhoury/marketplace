---
name: Storefront section grouping rule
description: How Pages cards are grouped into sections/bands by sectionTitle across all card kinds
---

**Rule:** In the dealer storefront Pages system, ALL card kinds (not just FAQ) group by `sectionTitle`: a card with a non-empty `sectionTitle` starts a new section — one H2 header + a new alternating colour band; a card with a blank `sectionTitle` joins the current section. First card blank = headerless band. Dividers stay standalone. Consecutive `card-sm` still merge into a 3-per-row grid within a section.

**Why:** User's mental model (2026-08): "one filled H2 among a row of cards = that's the section title; blanks belong to it." Previously only FAQ cards behaved this way; every other card got its own band.

**How to apply:**
- Grouping sites: DealerPage.tsx `_cardGroups` (home/custom info cards), `InfoPageBlocks` `_sections` (blog/guide/custom blocks), DealerAboutTab `_aprSec`. All three split bands at BOTH dividers AND section-header groups; band counter advances once per section, not per card.
- InfoPageBlocks has no global disp vars — callers must pass `sectionH2Style` (resolved global H2 tokens); precedence: per-card sectionTitle* > sectionH2Style > local defaults. Cards passed down get `sectionTitle` stripped to avoid double H2.
- À propos infoCards have NO `type`/`kind` key — kind is derived from `size` ('sm'/'lg'); test data must match this schema or it hits the unknown-kind path.
- `renderWhyIcon` must guard falsy icon (crashed on undefined `.startsWith`).
- Non-home tabs bottom bands: `_bottomStartsWhite` derives from `_tabContentBands` (countInfoPageBands mirrors InfoPageBlocks' grouping; keep them in sync). Bands only count if the tab actually renders them — blog/guide early-return their empty state when no posts, so gate counts on effective post lists.
- Homepage band colors: TWO coloring systems exist — homepage `_bsp` (visual-order slot counting via `_slotsBefore`, respects dealer-reordered `homeSectionOrder`) vs `_bottomSectionProps` (fixed-order, used by non-home tabs). Any section rendered on the homepage must take its bg from `_bsp`/slots, or adjacent bands collide when dealers reorder sections (`_renderContenus` takes an optional bgProps override for this).
- Dashboard: every non-divider card editor exposes the section-title group via the shared SectionTitleFields component; global typography save clears sectionTitle STYLE keys only, never the title/subtitle/icon text.

## Contact tab bands (2026-08)
The contact tab renders OUTSIDE the max-w tab container as full-width alternating bands (main card / booking / branches), end-anchored like InfoPageBlocks (last band gray when ≥2). `_tabContentBands` in DealerPage returns the contact band count so the bottom-section stack keeps alternating correctly — any new contact section must bump that count AND get its own band wrapper.
