---
name: Dealer finance modules (Comptes / Finances & Rapports)
description: Economics model and gotchas for the dealer accounting + reporting panels
---

**Rule:** In dealer reporting, platform payments (boosts, listing fees) are dealer OUTGOINGS, never revenue. Revenue = sold listings (`dealerId` + `status='sold'` + `soldAt` range, `price`). totalExpenses = manual `dealer_expenses` + platform spend.
**Why:** First implementation counted the dealer's own platform purchases as revenue — all KPIs were economically inverted; caught in code review.
**How to apply:** Any new KPI/AI-forecast endpoint touching dealer finances must classify payments as spend and derive revenue from sales.

Other notes:
- `dealer_expenses` table was created by direct SQL because `drizzle-kit push` is blocked by an unrelated interactive prompt (dealers_slug_unique truncate question). Committed DDL lives at `lib/db/sql/dealer_expenses.sql` — run it on fresh/prod DBs.
- Routes follow the monolithic dealers.ts pattern (inline validation, no api-zod). Section permission ids: `compta`, `rapports` via `hasDealerSection`.
- VAT breakdown for invoices: 18% CI, net = round(gross/1.18).
- CSV export helper neutralizes formula injection (`=+-@` prefix) — keep when adding exports.
- Gemini called via plain REST fetch (`gemini-2.0-flash`, responseMimeType application/json) with GEMINI_API_KEY; no AI SDK in api-server.
- VAT model: dealers.vat_rate (int %, default 18) edited via /accounting/settings (compta-gated, audit-logged). GET /accounting/sales returns {sales, vatRate} (NOT an array — tests/consumers must destructure). All prices treated as TTC except manual sales flagged amountTaxMode='ht' (grossed up). Doc tokens: {{prix_detail}} (TTC/TVA/HT block), {{prix_ht}}, {{tva}} available to raw templates too.
- Manual-sale documents mirror listing routes at /documents/manual-sale/:saleId (data pack, idempotent invoice keyed on dealer_invoices.manual_sale_id, append-only archive with nullable listing_id + CHECK). Frontend keys everything by `${source}:${id}` (manual/listing ids collide). All invoice amounts are TTC — HT-recorded sales must be grossed up wherever a default amount is derived.
- Electronic/remote signatures on sale documents: neutralize `[[SIGNATURE:` in any template/user text before appending genuine markers (forgery guard). Remote WhatsApp signature must stay bound server-side to its immutable signed snapshot AND its exact sale target (consent only) — compare embedded PNGs by sha256 of decoded bytes, never data-URL strings (Base64 is non-canonical). Signing links are one-shot bearer URLs with a 7-day TTL on all statuses.
- Remote signing supports docKind invoice|consent + channel whatsapp|inapp (in-app requires buyer account matched by CANONICAL phone variants, never suffix match — country codes share suffixes). Trap: '\D' inside a drizzle sql`` template cooks to 'D'; use '[^0-9]' in SQL regexes.
- Sales are correctable (manual sales full PATCH; listing sales soldPrice/soldAt) — audit-journal rule: before-read must be SELECT ... FOR UPDATE inside the same tx as update+logFinanceAudit, or concurrent edits journal a broken before→after chain. 'Factures automatiques' tab = platform purchases (read-only); 'Facturation' = dealer receivables/payables.
- Sale cancellation = soft-cancel: manual sales get cancelledAt/By; cancelling a listing sale snapshots an immutable line into dealer_manual_sales BEFORE resetting the listing's sold fields (re-sale would overwrite history). Cancelled rows are API-immutable (PATCH/DELETE 409). window.confirm is blocked in the embedded preview — always use in-app confirmation UI.
- Cancel reason is structural (dealer_manual_sales.cancel_reason), never regex-parsed from journal text (reasons may contain ' — '). Per-sale signature status is computed server-side in GET /accounting/sales (newest request per saleKind/saleId, no list cap); buyer-side pending list at GET /me/signature-requests; POST /sign notifies the request creator.
