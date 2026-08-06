---
name: Full system audit August 2026
description: Summary of findings and fixes applied during a comprehensive DB/API/frontend/integrations audit
---

## What was audited and fixed

### DB — 30+ indexes added (zero existed before)
Every table now has indexes on all FK columns and frequently-queried fields.
Key composites: `(status, createdAt)` on listings, `(userId, read)` on notifications, `(conversationId, createdAt)` on messages.
**Why:** Without FK indexes PostgreSQL does full-table scans for every join — critical on listings/conversations which are queried on every page load.

### API — Security
- OTP rate limiting: 5 requests/15 min (request), 10/15 min (verify), keyed by phone number with `ipKeyGenerator` IPv6 fallback.
- Admin role enforced in frontend ProtectedRoute (`requireAdmin` prop) — non-admins redirected to `/`.
- IDAnalyzer PII logging removed — full scan responses (containing names, DOB, document numbers) were being console.log'd.
- Dev payment CAS race fixed — `RETURNING` result now checked before activating boost; concurrent requests can no longer both activate.

### API — Data correctness
- Boost activation notification body used listing ID string instead of listing title — fixed by selecting `title` in the pre-activation query.
- Procurations route rewritten with proper LEFT JOINs — eliminated N+1 (was 2 extra queries per row).

### Frontend — Robustness
- `ErrorBoundary` component wraps entire `AppShell` — render crashes show recovery UI instead of blank page.
- `ListingsPage`, `DealersPage`, `DealerPage` now expose `isError` states — network failures show an error message, not an empty result.
- `MessagesPage` — draft no longer cleared before send mutation confirms; error preserves draft for retry; `isError` exposed.
- `DealerPage` — full skeleton loading state + network error state added.
- Dead pages `ProfilePage` and `MyListingsPage` deleted (no routes, no imports).
- `console.log` of user location data removed from `LocationPicker.tsx`.

## Known remaining items (not fixed — architectural scope)
- Conversations N+1: ~6 queries per conversation — needs a proper JOIN with CTE or subquery; complex refactor.
- Admin N+1 in dealer enrichment — per-dealer count queries; needs GROUP BY join.
- Payment → boost activation not atomic: status committed before listing update; a failed activation after a completed payment requires manual admin remediation.
- No startup validation for CinetPay SITE_ID + Twilio + AWS credentials (they silently degrade).
- Push notification dead-token cleanup (no retry, no tombstone removal).
- Message body max-length not validated server-side.
