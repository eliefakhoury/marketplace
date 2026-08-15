---
name: Dealer route authorization model
description: How dealer/pro-space routes authorize owners, staff roles, and seller permission lists server-side
---

# Dealer route authorization model

Helpers live in the dealers route file: `getDealerAccess(userId, dealer)` → `{role, permissions}` (owner via dealers.userId or a dealer_staff row), `hasDealerSection(userId, dealer, sections[])`, and `resolveMyDealer(userId)` (owned dealer first, else first staff membership — needed by `/dealers/my/*` routes so staff aren't 404'd).

**Rules:**
- Owners and managers: full access. Sellers: `permissions` JSON null = all sections; otherwise the route's section id must appear in the list. Section ids mirror dashboard nav ids (content, pages, leads, annonces, stats, profil, vitrine, logo, domaine, seo).
- Admins bypass via `user.role === "admin"` checked by the caller, not the helper.
- Managers may only add/manage/remove *seller* rows; last-owner guard blocks deleting the final owner staff row.
- Statement (financial) stays owner/admin only.
- `GET /dealers/:id/listings` non-live statuses require owner/staff(annonces|stats)/admin — previously ANY authed user could see pending/rejected inventory (real leak, fixed).

**Why:** client-side nav gating (`visibleNav`) is cosmetic; direct API calls must enforce the same permissions or restricted sellers can edit the whole storefront.

**How to apply:** any new dealer-scoped route must call `hasDealerSection` with the matching dashboard section id; never use a bare "is authenticated" or "is dealer owner" check when staff should have scoped access.

Related: admin Pro grant/revoke endpoints (`/admin/users/:id/pro-access`) create/attach dealerships; self-service `POST /dealers` still exists (policy decision deferred to a follow-up task).
