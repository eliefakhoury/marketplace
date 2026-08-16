---
name: Dealer blocked slots
description: How blocked date slots work — DB table, API routes, calendar UI, and what's still missing (buyer enforcement).
---

# Dealer blocked slots

## What exists
- `dealer_blocked_slots` table: `id`, `dealer_id`, `branch_id` (nullable), `date` TEXT `YYYY-MM-DD`, `reason` (nullable), `created_at`
- Schema: `lib/db/src/schema/dealerBlockedSlots.ts`, exported from barrel, table created in dev DB
- API routes in `artifacts/api-server/src/routes/dealers.ts` (end of file, before `export default`):
  - `GET /dealers/:id/blocked-slots?month=YYYY-MM` — returns slots for that dealer (auth required, staff or owner)
  - `POST /dealers/:id/blocked-slots` — body `{ date, branchId?, reason? }` — upserts (updates reason if same date+branch exists)
  - `DELETE /dealers/:id/blocked-slots/:slotId` — owner/manager/admin only
- Frontend calendar in `DealerRendezVous` component (inside `DealerDashboardPage.tsx`):
  - State: `blockedSlots`, `blockReason`, `blockingDay` declared alongside other booking state
  - `isBlocked(dateStr)` + `blockedSlot(dateStr)` helper functions after `chipColor`
  - `toggleBlock(dateStr)` — calls POST or DELETE depending on current state
  - Calendar IIFE fetches blocked slots on month change via `useEffect([calMonth, dealerId])`
  - Blocked days shown with red background, strikethrough number, 🔒 icon
  - Day detail panel shows bookings AND a block/unblock section (with optional reason input)

## What's missing (NOT YET DONE)
- Server-side enforcement in `POST /bookings`: the buyer booking route does NOT check `dealer_blocked_slots` yet. A buyer can still book a blocked date. This needs a query check added to the bookings route before inserting.

## Implementation notes
- The calendar section is inside an IIFE `{rvView === 'calendar' && (() => { ... })()}` — string matching for replacements fails due to indentation; use Python line-range splice instead.
- `Array.isArray(req.params.dealerId)` guard required on all new routes — TypeScript demands it.
- Blocked slots need to be added to the prod DB deploy checklist.

**Why:** Dealers needed a way to block off days (training, exceptional closure) so buyers can't see those dates as available.
