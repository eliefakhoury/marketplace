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

## SMS notification pattern (bookings.ts PATCH)
Fire-and-forget void IIFE after `res.json(updated)`. Fetches buyer phone from DB, only fires for seller-initiated changes. Includes structured rental detail lines in the SMS body when isRental.
