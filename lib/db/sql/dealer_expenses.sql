-- Repeatable DDL for the dealer "Accounts" panel ledger.
-- (drizzle-kit push is blocked by an unrelated interactive prompt; this file is
-- the committed source of truth for provisioning the table on a fresh database.)
CREATE TABLE IF NOT EXISTS dealer_expenses (
  id serial PRIMARY KEY,
  dealer_id integer NOT NULL REFERENCES dealers(id) ON DELETE CASCADE,
  category text NOT NULL,
  label text NOT NULL,
  amount integer NOT NULL,
  date text NOT NULL,
  note text,
  receipt_url text,
  created_by integer,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_dealer_expenses_dealer_date ON dealer_expenses (dealer_id, date);

-- listings: actual negotiated sale price (nullable, falls back to asking price)
ALTER TABLE listings ADD COLUMN IF NOT EXISTS sold_price integer;
