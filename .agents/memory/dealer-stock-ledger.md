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
- Per-vehicle expense attribution: dealer_expenses.stock_id (FK dealer_stock SET NULL); expense POST/PATCH validate stock row belongs to same dealer. Expense totals on the stock list are gated: only returned when caller has 'compta' (hasDealerSection check), else null — accounting data must not leak through the broadly readable stock read gate. Accounting staff pick vehicles via minimal GET /stock/options (id/plate/make/model/year/status only, gated stock|annonces|compta).
- Sale documents: dealer_doc_templates (kind invoice|consent, defaults in dealers.ts DEFAULT_DOC_TEMPLATES); GET/PUT /doc-templates gated compta; GET /documents/sale/:listingId requires status=sold (409 otherwise); official invoice number MUST come from POST /documents/sale/:listingId/invoice (idempotent via UNIQUE dealer_invoices.listing_id, advisory lock 853211) — never invent numbers client-side; unrecorded prints are labeled PROVISOIRE.
- Sale doc archive: dealer_sale_documents is append-only (versioned rows, finance-audited, sold-only guard) — never upsert/overwrite an issued document. Print letterhead: logo URL must pass http(s)/path allowlist and be attribute-escaped (quotes too) — plain esc() in a src="" attribute is a stored-XSS hole.
- Doc templates are structured JSON ({v:1,title,intro,conditions,signature}) stored in the same dealer_doc_templates.body text field; client composes fixed dealer/client/vehicle blocks + fills {{tokens}}; legacy raw-text custom bodies still render via fallback path — never assume body is JSON.
- Sale-doc dialog prefill: data pack returns linked invoice + listing.warrantyText ("garantie"); prefill only untouched fields, key docPack by saleId and drop stale fetches (review caught wrong-sale document risk). markListingSold has atomic status='live' predicate (TOCTOU guard, 409 on double-sell).

Update: 'sold' is no longer strictly terminal — cancelling a sale from Comptes reverts the stock row (manual sale w/ stockId → 'in_stock'; listing sale via marry-up listingId → 'listed' if listing back live, else 'in_stock'), guarded by status='sold' predicate.

## Consignment (dépôt-vente) settlement
- Commission + payout live on dealer_stock: sale_commission, client_settled_at/by. Works for both manual (stockId) and listing (marry-up via listingId) sales.
- Selling a client-owned vehicle requires commissionAmount validated against the EFFECTIVE sale amount (provided amount || listing price — never MAX_SAFE_INTEGER).
- Listing path: commission written inside markListingSold's transaction (opts.consignment) so sold-client-vehicle-without-commission can't exist; never write it in a second tx.
- settle-client endpoint is one-way (409 re-settle), compta-gated, FOR UPDATE, journaled.
- Cancel flows must reset saleCommission/clientSettledAt/By when the vehicle returns to stock.
- Ownership is immutable once a client row is sold/has commission/settled (PATCH 409) — otherwise the payout obligation is silently hidden; sale must be cancelled first. Sold stock rows also can't be re-sold via manual-sales (409).
- Revenue rule everywhere (reports summary, AI report, VAT aggregate in AccountsPanel): consignment sales count ONLY the commission as dealer revenue.
- Client stock rows also carry client_phone + commission_percent (0..100, ≤2 decimals — reject, don't round); % prefills the sale commission in AccountsPanel via explicit user-override tracking (commissionTouched state reset on vehicle/form change — never key-match hacks).
- StockPanel make/model dropdowns come from src/data/vehicleData with explicit makeCustom/modelCustom flags for "Autre…" (never whitespace sentinels in form state).
- Two-price consignment rule: a client-owned vehicle can sell for a real amount while the client is only told an announced price. Commission applies to the announced price; client payout = announced − commission; dealer true revenue = real − payout. Everything client-facing (documents, invoices, payout labels) must show the announced price only; the real amount stays internal (reports, VAT). Generic listing-sold flow must refuse client stock without consignment data.
- Forecourt fee (frais de parc): client-owned vehicles owe a weekly fee from intake day to sale (sold_at freezes accrual; week counted per started week). Payments logged separately; unpaid balance is deducted from the owner's payout at settlement. Fee fields only valid when ownership=client.
