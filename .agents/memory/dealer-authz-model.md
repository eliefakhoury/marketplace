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

**Approval gate:** `getDealerAccess` returns null unless `dealers.status === 'approved'` (fetches status if the caller's select omitted it). Self-service `POST /dealers` creates a *pending* dealer; pending/rejected dealers get no pro APIs, no dashboard (frontend shows an "en attente d'approbation" screen), and no "Espace pro" nav entry. Admin approval panel (`PATCH /admin/dealers/:id/status`) or admin pro-access grant (creates approved) unlocks it.

Related: admin Pro grant/revoke endpoints (`/admin/users/:id/pro-access`) create/attach dealerships. Verified 2026-08 with a 24-check curl matrix (owner/manager/restricted-seller/outsider personas; dev OTP bypass `000000`).

## Dealer listing write routes (internal pro CRUD)
- POST/PATCH/duplicate under /dealers/:dealerId/listings* must gate with `hasDealerSection(user.id, dealer, ['annonces'])` + admin override + approved-dealer check — plain staff-membership checks are an authz hole (restricted staff could write inventory).
- PATCH is scoped `and(id, dealerId)` so personal listings (dealer_id NULL) are never editable via dealer routes.
- Generic /listings/:id/duplicate authorizes only listing.userId — dealer dashboards must use the dealer-scoped duplicate instead.
