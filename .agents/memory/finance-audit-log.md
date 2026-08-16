---
name: Immutable finance audit log
description: Append-only dealer_finance_audit table with DB trigger; how immutability + cascade delete coexist
---
- `dealer_finance_audit` is append-only via BEFORE UPDATE/DELETE trigger `dealer_finance_audit_immutable` (fn `forbid_finance_audit_mutation`); DDL committed in lib/db/sql/dealer_expenses.sql (must be run on prod).
- **Why:** accounting log must be tamper-proof even from app code.
- **How to apply:** trigger allows DELETE only when `pg_trigger_depth() > 1` (FK cascade from dealers delete); direct deletes always raise. Zero-row UPDATE/DELETE don't fire row triggers — test immutability against a real row. Drizzle wraps trigger errors as "Failed query: …" so assertions must match either message. Maintenance cleanup requires `ALTER TABLE … DISABLE TRIGGER`.
- Audit writes: expense POST/PATCH/DELETE in dealers.ts via logFinanceAudit (never fatal), sale logging inside markListingSold when listing.dealerId set. Read route GET /dealers/:id/accounting/audit (compta section).
- Audit writes are transactional: mutation + audit insert share one db.transaction (logFinanceAudit takes tx as first arg and throws) — a financial change can never commit unlogged.
- Invoice numbering (dealer_invoices FAC-<year>-NNNN) is serialized with `pg_advisory_xact_lock(853211, dealerId)` inside the create transaction + UNIQUE(dealer_id, number) backstop; count-then-insert without the lock duplicates under concurrency.
- dealer_invoices has `direction` ('issued'|'received'): issued = FAC- numbers, audit action 'collected'; received (payables) = FR- numbers, audit action 'paid'. Facturation tab toggles via pills; sequences are per-prefix.

## Supplier invoice ledger linkage
- dealer_expenses.invoice_id (UNIQUE, FK cascade) links the auto-created 'fournisseurs' expense to its paid received invoice. Paying = upsert (synced on every paid-invoice edit), un-paying = delete. Reporting reads only dealer_expenses — never sum invoices separately or you double-count.
- Manual expenses with category 'fournisseurs' are rejected (400) on POST/PATCH; invoice-linked expense rows return 409 on manual edit/delete.
- Reminder scheduler pattern: atomically claim (UPDATE ... WHERE reminder_sent_at IS NULL AND still-eligible RETURNING) before notifying; release claim on notify failure so hourly run retries.
- paidAt must only be set on pending→paid transition, never reset when re-sending status 'paid'.
