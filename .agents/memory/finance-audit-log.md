---
name: Immutable finance audit log
description: Append-only dealer_finance_audit table with DB trigger; how immutability + cascade delete coexist
---
- `dealer_finance_audit` is append-only via BEFORE UPDATE/DELETE trigger `dealer_finance_audit_immutable` (fn `forbid_finance_audit_mutation`); DDL committed in lib/db/sql/dealer_expenses.sql (must be run on prod).
- **Why:** accounting log must be tamper-proof even from app code.
- **How to apply:** trigger allows DELETE only when `pg_trigger_depth() > 1` (FK cascade from dealers delete); direct deletes always raise. Zero-row UPDATE/DELETE don't fire row triggers — test immutability against a real row. Drizzle wraps trigger errors as "Failed query: …" so assertions must match either message. Maintenance cleanup requires `ALTER TABLE … DISABLE TRIGGER`.
- Audit writes: expense POST/PATCH/DELETE in dealers.ts via logFinanceAudit (never fatal), sale logging inside markListingSold when listing.dealerId set. Read route GET /dealers/:id/accounting/audit (compta section).
