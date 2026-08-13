---
name: PENDING task verification pattern
description: Many PENDING tasks are already implemented — always verify before building
---

## Observation

In batches 1-6, roughly 30-40% of PENDING tasks from the queue were already fully implemented in the codebase. Implementing them again would create duplicate code or silent no-ops.

**Why it happens:** Tasks are created speculatively (e.g. "add feature X") and sometimes another developer or earlier agent implements it before the task agent picks it up. Task state is not always updated after implementation.

## How to apply

Before starting any new batch:
1. Use an explore subagent to check if the feature already exists (search for key identifiers: function names, UI labels, API endpoints).
2. If it exists and works, mark it as confirmed-done and move to the next task — this is faster than re-implementing.
3. Only build when confident the feature is genuinely absent.

## Features confirmed already-done (as of 2026-08-13)

- Dealer opening hours display (DealerPage.tsx:3034-3055)
- Make/Model dependent dropdown in SellPage (SellPage.tsx:1523-1541)
- Recently viewed listings (ListingDetailPage stores to localStorage; HomePage fetches via /api/listings/batch)
- All ListingsPage filters: price range, year range, mileage max, transmission, color, condition, fuel type, make, model, sort
- Inspector portal 18-point checklist (InspectorPortalPage.tsx — 529 lines, fully implemented)
- Branch locations on DealerPage (DealerPage.tsx:3426)
- Auto-expire discount campaign (listingExpiry.ts)
- Boost expiry warning (listingExpiry.ts:98-114)
- Dealer registration page (DealerRegisterPage, full form)
- Flag unreadable carte grise (verification.ts:309-325)
- Inline À propos editing (already existed)
- Global font-family picker (already existed)
- Live storefront preview (BroadcastChannel)
- Dealer blog post editing (SortablePostRow)
