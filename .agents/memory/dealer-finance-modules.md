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
- Sale documents support electronic signatures: in-band `[[SIGNATURE:label:dataurl]]` markers in archived content, parsed by printDocs; ALWAYS neutralize `[[SIGNATURE:` in template/user text before appending genuine markers (forgery guard). Remote WhatsApp signing = sale_signature_requests table + public /api/sign/:token page (/signer/:token); remote signature must stay bound to its signed content snapshot (never applied to the invoice or rebuilt form text); links expire after 7 days.
