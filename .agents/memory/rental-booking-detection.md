---
name: Rental booking detection
description: How rental bookings are distinguished from regular appointment bookings in DB and UI
---

# Rental booking detection

## The rule
Rental bookings submitted via `RentalBookingModal` always have a `note` that starts with `📋 Demande de location`. There is no separate DB column or type flag — detection is purely by note prefix.

**Why:** The bookings table was not migrated; rental details are encoded into the existing `note` field as structured emoji-prefixed lines to avoid a DB schema change.

**How to apply:** Anywhere you need to tell rental from regular bookings — API, dashboard card, SMS content — check `booking.note?.startsWith('📋 Demande de location')`.

## Structured note format (produced by RentalBookingModal)
```
📋 Demande de location
👤 Avec chauffeur                        ← driver=with
🏢 Retrait en agence — <BranchName>     ← driver=without, mode=pickup
🚚 Livraison à domicile — <address>     ← driver=without, mode=delivery
📅 Début : <long French date>
📅 Fin   : <long French date> (N jours)
💰 Estimation : <total> FCFA (<rate> × Nj)
⚠️  Frais de livraison à confirmer par le loueur.   ← only when delivery
💬 <user's optional message>             ← only when note was provided
```

Lines are joined with `\n` and filtered for falsy values.

## Dashboard parseRentalNote helper
Lives inside `DealerRendezVous` component in `DealerDashboardPage.tsx`. Splits the note on `\n` and finds lines by emoji prefix. Returns `null` for non-rental bookings.

## Driver assignment (rental-with-driver bookings)
- Detected by `rentalInfo.modeLine.startsWith('👤')` in the dashboard
- Three new columns added to `bookings` table via raw SQL (no drizzle push — interactive TTY blocker):
  - `driver_staff_id` integer nullable (FK to dealer_staff.id, unenforced)
  - `pickup_time` text nullable (e.g. "08:30")
  - `driver_status` text nullable ('en_route')
- PATCH /bookings/:id accepts `driverStaffId`, `pickupTime` (seller-only fields alongside existing status/sellerNote)
- GET /bookings/my now includes a `driver` field: `{ staffId, userId, name }` (secondary join to dealer_staff + users)
- PATCH /bookings/:id/driver-en-route: driver-only endpoint, sets driverStatus='en_route', sends SMS+in-app to buyer
- Dashboard: `confirmWithDriver(id)` combines status+driverStaffId+pickupTime+note in one PATCH call
- Drizzle push cannot be used interactively in this project — use `executeSql` for schema changes instead

## SMS notification pattern (bookings.ts PATCH)
Fire-and-forget void IIFE after `res.json(updated)`. Fetches buyer phone from DB, only fires for seller-initiated changes. Includes structured rental detail lines + driver name + pickup time in the SMS body. Confirmation SMS includes driver name and pickup time when set.
