---
name: Staff onboarding & roles
description: Dealer staff onboarding flow (OTP consent), branch assignment, and staff_role enum values
---
- Staff must be an existing platform user; lookup is format-tolerant via phoneCandidates() in dealers.ts (local 07…, 225…, +225…).
- Two-step add: POST /dealers/:id/staff/invite sends OTP to the COLLABORATOR's phone (consent proof); POST /dealers/:id/staff requires `otp` in body (dev bypass 000000). `otp`/`branch` are read from req.body directly because AddDealerStaffBody (api-zod) strips unknown keys.
- dealer_staff.branch (text) = branch id from dealers.branches JSON; null = all branches.
- staff_role enum: seller, manager, owner, general, admin, forecourt. **Why:** added via ALTER TYPE ADD VALUE in dev — must be applied to the production DB on deploy or inserts will fail.
- Managers can add/manage any non-manager role; only owner assigns managers.
- UI labels: seller=Commercial, general=Staff général, admin=Staff administratif, forecourt=Staff de parc.
