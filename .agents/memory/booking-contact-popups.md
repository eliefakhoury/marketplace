---
name: Booking & contact pop-up patterns
description: Storefront booking/contact modals — slot generation, availability staleness, 403 verification recovery
---

- Buyer booking uses generated 30-min slot chips (opening hours row or 08:00–18:00 fallback), not free time input. Shared logic: BookingModal `timeSlots` memo and DealerPage module helper `computeBookingSlots`.
- **Rule:** blocked-slot exclusion must use interval overlap (`slotStart < blockEnd && slotEnd > blockStart`), not point membership.
- **Rule:** availability data must be cleared (`setAvData(null)`) when the displayed month or branch changes, and calendar days disabled while loading — otherwise the previous month's block list makes blocked days look free.
- **Rule:** any submit must re-validate `selectedTime ∈ currentSlots`; branch/date changes must reset the selected time immediately.
- ContactModal ("Nous écrire" on vehicle cards) starts a conversation + sends first message; `POST /conversations` returns 403 `IDENTITY_NOT_VERIFIED` for unverified users — must route them to the listing page (verification flow lives there), never swallow into a generic error toast.
- Storefront pop-ups share a design contract: dealer logo top-left (no lucide icon), max-w-3xl two-column on desktop, brand CTA props (brandCta/brandCtaKind/brandCtaRadius/brandCtaTextColor/brandCtaHover).
- Booking reason (note) is required in both booking forms — submit gated on `note.trim()`.
