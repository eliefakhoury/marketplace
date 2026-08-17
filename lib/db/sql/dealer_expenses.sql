-- Module feature flags on dealers
ALTER TABLE dealers ADD COLUMN IF NOT EXISTS has_location boolean NOT NULL DEFAULT false;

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

-- Append-only audit trail for the dealer accounting section
CREATE TABLE IF NOT EXISTS dealer_finance_audit (
  id serial PRIMARY KEY,
  dealer_id integer NOT NULL REFERENCES dealers(id) ON DELETE CASCADE,
  actor_user_id integer,
  actor_name text,
  action text NOT NULL,
  entity text NOT NULL,
  entity_id integer,
  details text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_finance_audit_dealer_created ON dealer_finance_audit (dealer_id, created_at);
CREATE OR REPLACE FUNCTION forbid_finance_audit_mutation() RETURNS trigger AS $$
BEGIN
  -- Allow deletes coming from FK cascades (dealer account removal); those run
  -- inside the referential-integrity trigger, so pg_trigger_depth() > 1.
  IF TG_OP = 'DELETE' AND pg_trigger_depth() > 1 THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'dealer_finance_audit is append-only: % not allowed', TG_OP;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS dealer_finance_audit_immutable ON dealer_finance_audit;
CREATE TRIGGER dealer_finance_audit_immutable
  BEFORE UPDATE OR DELETE ON dealer_finance_audit
  FOR EACH ROW EXECUTE FUNCTION forbid_finance_audit_mutation();

-- Customer invoices issued by a dealer (Comptes → Facturation)
CREATE TABLE IF NOT EXISTS dealer_invoices (
  id serial PRIMARY KEY,
  dealer_id integer NOT NULL REFERENCES dealers(id) ON DELETE CASCADE,
  direction text NOT NULL DEFAULT 'issued',
  number text NOT NULL,
  customer_name text NOT NULL,
  customer_phone text,
  label text NOT NULL,
  amount integer NOT NULL,
  issue_date text NOT NULL,
  due_date text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  paid_at timestamptz,
  note text,
  created_by integer,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_dealer_invoices_dealer_issue ON dealer_invoices (dealer_id, issue_date);
CREATE UNIQUE INDEX IF NOT EXISTS dealer_invoices_dealer_number_unique ON dealer_invoices (dealer_id, number);

ALTER TABLE dealer_invoices ADD COLUMN IF NOT EXISTS direction text NOT NULL DEFAULT 'issued';
ALTER TABLE dealer_invoices ADD COLUMN IF NOT EXISTS attachment_url text;
ALTER TABLE dealer_invoices ADD COLUMN IF NOT EXISTS reminder_sent_at timestamptz;
ALTER TABLE dealer_expenses ADD COLUMN IF NOT EXISTS invoice_id integer UNIQUE REFERENCES dealer_invoices(id) ON DELETE CASCADE;

-- Vehicle stock ledger (sale + rental imports)
CREATE TABLE IF NOT EXISTS dealer_stock (
  id serial PRIMARY KEY,
  dealer_id integer NOT NULL REFERENCES dealers(id) ON DELETE CASCADE,
  purpose text NOT NULL DEFAULT 'sale',
  plate text, vin text, make text, model text, year integer, color text,
  condition text, mileage integer, price integer, daily_rate integer, note text,
  status text NOT NULL DEFAULT 'in_stock',
  listing_id integer REFERENCES listings(id) ON DELETE SET NULL,
  created_by integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_dealer_stock_dealer_purpose ON dealer_stock(dealer_id, purpose);
CREATE UNIQUE INDEX IF NOT EXISTS uq_dealer_stock_plate ON dealer_stock(dealer_id, plate) WHERE plate IS NOT NULL;

-- Per-vehicle expense tracking: tie an expense to a stock-ledger vehicle
ALTER TABLE dealer_expenses ADD COLUMN IF NOT EXISTS stock_id integer REFERENCES dealer_stock(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_dealer_expenses_stock ON dealer_expenses (stock_id);

-- Sale document templates (invoice + consent/discharge form)
CREATE TABLE IF NOT EXISTS dealer_doc_templates (
  id serial PRIMARY KEY,
  dealer_id integer NOT NULL REFERENCES dealers(id) ON DELETE CASCADE,
  kind text NOT NULL,
  body text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_dealer_doc_templates UNIQUE (dealer_id, kind)
);

-- Link a sale invoice to its listing (idempotent sale-invoice generation)
ALTER TABLE dealer_invoices ADD COLUMN IF NOT EXISTS listing_id integer UNIQUE REFERENCES listings(id) ON DELETE SET NULL;

-- Archived copies of generated sale documents (exact reprint later)
CREATE TABLE IF NOT EXISTS dealer_sale_documents (
  id serial PRIMARY KEY,
  dealer_id integer NOT NULL REFERENCES dealers(id) ON DELETE CASCADE,
  listing_id integer NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  kind text NOT NULL,
  number text,
  content text NOT NULL,
  created_by integer,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Manual (direct) vehicle sales entered from the Comptes page
CREATE TABLE IF NOT EXISTS dealer_manual_sales (
  id serial PRIMARY KEY,
  dealer_id integer NOT NULL REFERENCES dealers(id) ON DELETE CASCADE,
  vehicle text NOT NULL,
  buyer_name text,
  amount integer NOT NULL,
  sale_date date NOT NULL,
  note text,
  stock_id integer REFERENCES dealer_stock(id) ON DELETE SET NULL,
  created_by integer,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Warranty / sale-conditions text entered when the vehicle is put up for sale
ALTER TABLE listings ADD COLUMN IF NOT EXISTS warranty_text text;

-- Buyer identity document captured on direct (manual) sales
ALTER TABLE dealer_manual_sales ADD COLUMN IF NOT EXISTS buyer_id_type text;
ALTER TABLE dealer_manual_sales ADD COLUMN IF NOT EXISTS buyer_id_number text;

-- Specific sale conditions & warranty captured on direct (manual) sales
ALTER TABLE dealer_manual_sales ADD COLUMN IF NOT EXISTS conditions_text text;
ALTER TABLE dealer_manual_sales ADD COLUMN IF NOT EXISTS warranty_text text;

-- Vehicle color & mileage captured on direct (manual) sales
ALTER TABLE dealer_manual_sales ADD COLUMN IF NOT EXISTS vehicle_color text;
ALTER TABLE dealer_manual_sales ADD COLUMN IF NOT EXISTS vehicle_mileage integer;

-- Whether the direct-sale amount is inclusive (TTC) or exclusive (HT) of VAT
ALTER TABLE dealer_manual_sales ADD COLUMN IF NOT EXISTS amount_tax_mode text NOT NULL DEFAULT 'ttc';

-- Dealer VAT rate (percent) used for HT/TVA/TTC breakdowns
ALTER TABLE dealers ADD COLUMN IF NOT EXISTS vat_rate integer NOT NULL DEFAULT 18;

-- Documents & invoices for direct (manual) sales
ALTER TABLE dealer_invoices ADD COLUMN IF NOT EXISTS manual_sale_id integer UNIQUE REFERENCES dealer_manual_sales(id) ON DELETE SET NULL;
ALTER TABLE dealer_sale_documents ALTER COLUMN listing_id DROP NOT NULL;
ALTER TABLE dealer_sale_documents ADD COLUMN IF NOT EXISTS manual_sale_id integer REFERENCES dealer_manual_sales(id) ON DELETE CASCADE;
ALTER TABLE dealer_sale_documents ADD CONSTRAINT dealer_sale_docs_target_chk CHECK (listing_id IS NOT NULL OR manual_sale_id IS NOT NULL);

-- Buyer captured at mark-sold time (pre-fills sale documents)
ALTER TABLE listings ADD COLUMN IF NOT EXISTS sold_buyer_name text, ADD COLUMN IF NOT EXISTS sold_buyer_phone text, ADD COLUMN IF NOT EXISTS sold_buyer_id_type text, ADD COLUMN IF NOT EXISTS sold_buyer_id_number text;

-- Remote (WhatsApp) buyer signature requests for sale documents
CREATE TABLE IF NOT EXISTS sale_signature_requests (
  id serial PRIMARY KEY,
  dealer_id integer NOT NULL REFERENCES dealers(id) ON DELETE CASCADE,
  token text NOT NULL UNIQUE,
  content text NOT NULL,
  buyer_name text,
  buyer_phone text,
  status text NOT NULL DEFAULT 'pending',
  signature text,
  signed_at timestamptz,
  created_by integer,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_sig_req_dealer ON sale_signature_requests(dealer_id);

-- Target binding: a remote signature is only valid for the exact sale it was requested for
ALTER TABLE sale_signature_requests ADD COLUMN IF NOT EXISTS sale_kind TEXT;
ALTER TABLE sale_signature_requests ADD COLUMN IF NOT EXISTS sale_id INTEGER;

-- Invoice processing choice: which document the remote request covers + delivery channel
ALTER TABLE sale_signature_requests ADD COLUMN IF NOT EXISTS doc_kind TEXT NOT NULL DEFAULT 'consent';
ALTER TABLE sale_signature_requests ADD COLUMN IF NOT EXISTS channel TEXT NOT NULL DEFAULT 'whatsapp';
ALTER TABLE sale_signature_requests ADD COLUMN IF NOT EXISTS recipient_user_id INTEGER;

-- Soft-cancel for direct sales: row stays (struck through in UI), journal keeps the trail
ALTER TABLE dealer_manual_sales ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ;
ALTER TABLE dealer_manual_sales ADD COLUMN IF NOT EXISTS cancelled_by INTEGER;

-- Cancelled listing sale: listing goes back on sale, but the sale line stays (struck through) in Comptes
ALTER TABLE listings ADD COLUMN IF NOT EXISTS sale_cancelled_at TIMESTAMPTZ;
ALTER TABLE listings ADD COLUMN IF NOT EXISTS sale_cancelled_by INTEGER;

-- Cancellation reason stored structurally (not parsed from journal text)
ALTER TABLE dealer_manual_sales ADD COLUMN IF NOT EXISTS cancel_reason text;

-- Client stock (dépôt-vente): who owns the vehicle
ALTER TABLE dealer_stock ADD COLUMN IF NOT EXISTS ownership text NOT NULL DEFAULT 'dealer', ADD COLUMN IF NOT EXISTS client_name text;

-- Consignment settlement: dealer commission + payout tracking for client stock
ALTER TABLE dealer_stock ADD COLUMN IF NOT EXISTS sale_commission integer, ADD COLUMN IF NOT EXISTS client_settled_at timestamptz, ADD COLUMN IF NOT EXISTS client_settled_by integer;

-- Consignment client details + agreed dealer margin (percent of sale price)
ALTER TABLE dealer_stock ADD COLUMN IF NOT EXISTS client_phone text;
ALTER TABLE dealer_stock ADD COLUMN IF NOT EXISTS commission_percent real;
ALTER TABLE dealer_stock ADD COLUMN IF NOT EXISTS client_declared_price integer;

-- Forecourt fee (frais de parc): weekly fee the client-owner pays the dealership
ALTER TABLE dealer_stock ADD COLUMN IF NOT EXISTS forecourt_fee_weekly integer;
ALTER TABLE dealer_stock ADD COLUMN IF NOT EXISTS sold_at timestamptz;
CREATE TABLE IF NOT EXISTS dealer_stock_fee_payments (
  id serial PRIMARY KEY,
  dealer_id integer NOT NULL REFERENCES dealers(id) ON DELETE CASCADE,
  stock_id integer NOT NULL REFERENCES dealer_stock(id) ON DELETE CASCADE,
  amount integer NOT NULL,
  paid_date date NOT NULL,
  note text,
  created_by integer,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_stock_fee_payments_stock ON dealer_stock_fee_payments(stock_id);
ALTER TABLE dealer_stock_fee_payments ADD COLUMN IF NOT EXISTS method text NOT NULL DEFAULT 'cash';

-- Rental module: driver option, amenities, deposit, minimum days (stock)
ALTER TABLE dealer_stock ADD COLUMN IF NOT EXISTS with_driver text NOT NULL DEFAULT 'false';
ALTER TABLE dealer_stock ADD COLUMN IF NOT EXISTS rental_amenities text;
ALTER TABLE dealer_stock ADD COLUMN IF NOT EXISTS rental_deposit integer;
ALTER TABLE dealer_stock ADD COLUMN IF NOT EXISTS rental_min_days integer;

-- Rental vehicle photos stored directly on the stock item (pre-fill listing images)
ALTER TABLE dealer_stock ADD COLUMN IF NOT EXISTS rental_images text;

-- Rental conditions on listings (mirrors stock fields, captured at listing creation)
ALTER TABLE listings ADD COLUMN IF NOT EXISTS with_driver text;
ALTER TABLE listings ADD COLUMN IF NOT EXISTS rental_amenities text;
ALTER TABLE listings ADD COLUMN IF NOT EXISTS rental_deposit integer;
ALTER TABLE listings ADD COLUMN IF NOT EXISTS rental_min_days integer;
