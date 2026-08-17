---
name: Rental booking classification
description: Rentals are classified by structured bookings columns, not note text.
---

Rental bookings carry structured columns on `bookings`: `booking_kind` ('visit'|'rental'), `rental_days`, `rental_mode` ('driver'|'pickup'|'delivery'), `rental_end_date` (date). The legacy convention — note starting with '📋 Demande de location' — remains only as a read fallback for old rows.

**Why:** Note-prefix classification caused rentals to land in the meetings section when a client built the note differently; text is not a schema.

**How to apply:**
- All rental checks must be `b.bookingKind === 'rental' || note-prefix` (fallback), never prefix-only.
- POST /bookings strictly validates rental fields (days 1-365, mode enum, listing must be listing_type rental/both) and prefers the client's calendar `rentalEndDate` (±1 day sanity check vs UTC computation) to avoid UTC day-boundary drift.
- Display parsers (parseRentalNote in DealerDashboardPage ×2, parseRentalNoteClient in AccountPage) take the whole booking object and synthesize display lines from structured fields when the note lacks the prefix.
- **Prod migration required before deploy:** run `lib/db/sql/2026-08-17-bookings-rental-columns.sql` (drizzle push is blocked).
