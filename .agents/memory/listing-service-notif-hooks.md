---
name: Listing service notification hooks
description: Where notification triggers live in the listing service and what was wired vs. still missing
---

## Key facts

- `listing.service.ts` has `notifyBuyerPriceDrop` (or similar name) around lines 484-545 — queries users who saved a listing, creates `price_drop` in-app notifications, sends web push.
- Before batch-6 work it was only called via the offer-price flow, NOT on ordinary seller price updates. Now wired into `editListing()` after the update.
- `formatListing` in `listing.controller.ts` spreads `...publicListing` (all listing columns) so any new column added to the DB schema auto-appears in API responses — no manual wiring needed for reads.

**Why:** The offer-flow had the notifier but the ordinary PATCH /listings/:id did not call it, causing silent price-drop notification failures.

**How to apply:** When adding new listing fields, only wire the DB column + Drizzle schema + (optionally) Zod body schema — reads are auto-spread. Writes (INSERT/UPDATE .values()/.set()) do still need explicit fields unless the handler already spreads `parsed.data`.
- Because formatListing spreads all columns, any new sensitive listing column (e.g. buyer PII captured at mark-sold) MUST be explicitly destructured out in listing.formatter.ts, or it leaks on the public GET /listings routes.
