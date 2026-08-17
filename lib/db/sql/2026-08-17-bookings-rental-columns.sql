-- Structured rental fields on bookings (drizzle push blocked by dealers_slug_unique).
-- Applied to dev 2026-08-17. Must also be run on prod before deploying.
ALTER TABLE bookings
  ADD COLUMN IF NOT EXISTS booking_kind text NOT NULL DEFAULT 'visit',
  ADD COLUMN IF NOT EXISTS rental_days integer,
  ADD COLUMN IF NOT EXISTS rental_mode text,
  ADD COLUMN IF NOT EXISTS rental_end_date date;

-- Backfill legacy rental bookings created via the note-prefix convention.
UPDATE bookings SET
  booking_kind = 'rental',
  rental_days = NULLIF(substring(note from '\((\d+) jour'), '')::int,
  rental_mode = CASE
    WHEN note LIKE '%👤 Avec chauffeur%' THEN 'driver'
    WHEN note LIKE '%🏢%' THEN 'pickup'
    WHEN note LIKE '%🚚%' THEN 'delivery'
  END,
  rental_end_date = CASE
    WHEN substring(note from '\((\d+) jour') IS NOT NULL
    THEN (scheduled_at AT TIME ZONE 'UTC')::date + NULLIF(substring(note from '\((\d+) jour'), '')::int
  END
WHERE note LIKE '📋 Demande de location%' AND booking_kind = 'visit';
