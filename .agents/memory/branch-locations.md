---
name: Branch / head-office location model
description: How dealer locations (branches + head office) are represented in filters, staff assignment, and blocked slots
---

- Dealer `branches` JSON holds only extra branches — the head office is NOT in it. Any UI listing locations must add a synthetic head-office entry.
- Sentinel `MAIN_BRANCH_ID = '__main__'` (module scope in DealerDashboardPage.tsx) represents the head office in: Rendez-vous location chips, staff branch selects, and blocked-slot `branchId`.
- Semantics: bookings with `sellerBranch` null = head office; blocked slots with `branchId` null = dealer-wide/global, `'__main__'` = head-office-only. Public availability endpoint (`!b.branchId || !branchId || b.branchId === branchId`) already handles `__main__` correctly — no server change needed there.
- **Why:** storing head-office blocks as null would make them block every branch (null = global).
- **How to apply:** server `isValidBranch` in api-server dealers.ts explicitly whitelists `'__main__'`; keep that when touching staff branch validation.
