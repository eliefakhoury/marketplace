---
name: Display-options save pipeline
description: Mandatory pattern for any dealer displayOptions write in the dashboard — cache-first base, pre-publish, serialized queue.
---

Every write to the dealer `displayOptions` full-JSON document must follow this three-step pipeline (all in `DealerDashboardPage.tsx`):

1. **Base from cache, never render snapshot** — merge on top of `latestDispOptsRaw(fallbackRaw)` (module-level helper reading `['/api/dealers/my']` via `_qcRef`) or `getLatestDispOpts()`. Never `JSON.parse(displayOptions prop)` — props can be one render stale and the resulting full-document PATCH erases another save's fields.
2. **Pre-publish** — `qc.setQueryData` the merged JSON into BOTH `['/api/dealers/my']` and `` [`/api/dealers/${dealerId}`] `` *before* broadcasting/enqueueing, so a rapid second save merges on top of the first's optimistic value.
3. **Serialize** — send the PATCH through `queueDisplayOptionsPatch(dealerId, () => customFetch(...))` (module-level per-dealer promise chain) so server writes cannot complete out of order.

**Why:** two rapid saves are both full-document writes; any stale base or out-of-order completion silently deletes the other save's fields. Optimistic cache writes alone do NOT fix this — request serialization AND cache-first bases are both required (architect confirmed each alone still loses fields).

**How to apply:** any NEW handler that PATCHes `displayOptions` must use all three steps. Audit trick: scan every `customFetch` + next 3 lines for `PATCH`+`displayOptions` and require the queue wrapper (the `/api/dealers/my/pages/:id` entity PATCH is a benign false positive).

**Gotchas from the conversion:** regex-wrapping call sites can double-wrap already-queued calls → nested queue = deadlock; and blind "remove last paren on line" repairs break JSX lines — always collapse `queueDisplayOptionsPatch(dealerId, () => queueDisplayOptionsPatch(...))` patterns with exact string surgery.

**Enterprise hardening (architect-approved):** reconcile with the server only on queue drain, guarded by a per-dealer write generation; every new enqueue must `cancelQueries(..., { revert: false })` on both dealer keys (default revert would roll back the just-written optimistic value). Never invalidate dealer caches immediately after an individual queued PATCH. All queued-save failures must toast (no silent catches); page-op + banner-migration failures need distinguishing messages. Dealer-controlled CTA/social URLs must render through a scheme-allowlist helper (`safeHref` in lib/safeUrl.ts) — raw `href={ctaUrl}` allows stored `javascript:` XSS.
