---
name: Dealer vehicle stock ledger
description: dealer_stock table, Excel import, marry-up to listings — design decisions and traps
---

# Dealer vehicle stock ledger

- `dealer_stock` table: purpose ('sale'|'rental'), UNIQUE(dealer_id, plate) (partial WHERE plate IS NOT NULL in DB — DDL in lib/db/sql/dealer_expenses.sql, drizzle push blocked), listing_id FK → listings ON DELETE SET NULL.
- Routes in dealers.ts stock block: reads gated `["stock","annonces"]`, writes `["stock"]` ONLY (loadDealerForSection is an OR gate — listing writes under a broad gate let annonces-only staff corrupt the ledger).
- Marry-up flow: SellPage prefill via `?stock=<id>&stockDealer=<dealerId>`; after listing create, frontend calls narrow `POST /stock/:id/link` (gated stock OR annonces) — conditional UPDATE `WHERE status != 'sold'` prevents the sold-vs-link race; validates listing.dealerId === dealer.id (cross-dealer link = data corruption).
- `markListingSold` tx also flips matching dealer_stock row to 'sold'. 'sold' is terminal while the linked listing is sold (PATCH refuses status change with 409).
- Excel import: `extractMultipartBinary` buffers whole body (5MB cap + content-length pre-check); `XLSX.read(buf, { sheetRows: 2002, dense: true })` caps zip-bomb inflation at parse time. Upsert by normalized plate; a plate existing under the OTHER purpose is skipped with an error line (never silently moved); re-importing a sold plate restocks it (status in_stock, listingId null).
- Unique-violation detection: drizzle wraps pg errors — walk `err.cause` chain checking `constraint`/`code 23505`, not just `err.message`.
- Tests: src/__tests__/stock.test.ts. Cleanup trap: never delete dealer_finance_audit directly (append-only trigger) — rely on dealer FK cascade.
- **Why:** ledger must stay a truthful mirror of physical stock; every state transition is either transactional or a conditional update.
