/**
 * @module controllers/user
 *
 * Thin Express request handlers for user-management endpoints.
 * All business logic is delegated to `services/user.service.ts`.
 */
import { Request, Response } from "express";
import { UpdateMeBody } from "@workspace/api-zod";
import {
  updateProfile,
  verifyAndSaveName,
  changePhone,
  registerDeviceToken,
  unregisterDeviceToken,
  blockUserById,
  unblockUserById,
  reportUserById,
  getPublicListings,
  getBlockedUsersList,
} from "../services/user.service";
import { parseIntParam, parseIntQuery } from "../lib/parseIntParam";
import { createNotification } from "../lib/notifications";
import { db, usersTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import type { AuthenticatedRequest } from "../middlewares/auth";

// ── PATCH /users/me ───────────────────────────────────────────────────────────

/**
 * Updates mutable profile fields (name, email, avatarUrl).
 */
export async function handleUpdateMe(req: Request, res: Response): Promise<void> {
  const parsed = UpdateMeBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { user } = req as AuthenticatedRequest;
  const updated  = await updateProfile(user.id, parsed.data);

  res.json({
    id:               updated.id,
    phone:            updated.phone,
    name:             updated.name,
    email:            updated.email,
    avatarUrl:        updated.avatarUrl,
    bio:              updated.bio,
    contactHours:     updated.contactHours,
    vacationMode:     updated.vacationMode,
    vacationMessage:  updated.vacationMessage ?? null,
    autoReplyEnabled: updated.autoReplyEnabled,
    autoReplyMessage: updated.autoReplyMessage ?? null,
    role:             updated.role,
    isBanned:         updated.isBanned,
    createdAt:        updated.createdAt,
  });
}

// ── POST /users/me/verify-name ────────────────────────────────────────────────

/**
 * Saves the user's display name and asynchronously validates it against the
 * mobile-number registry.  Always returns 200 — the result is informational.
 */
export async function handleVerifyName(req: Request, res: Response): Promise<void> {
  const { user } = req as AuthenticatedRequest;
  const name      = String(req.body?.name ?? "").trim();

  if (!name) {
    res.status(400).json({ error: "name is required" });
    return;
  }

  const result = await verifyAndSaveName(user.id, user.phone, name);
  res.json(result);
}

// ── POST /users/me/change-phone ───────────────────────────────────────────────

/**
 * Allows an authenticated user to change their WhatsApp number after verifying
 * ownership of the new number via OTP.
 */
export async function handleChangePhone(req: Request, res: Response): Promise<void> {
  const { user } = req as AuthenticatedRequest;
  const newPhone  = String(req.body?.newPhone ?? "").trim();
  const otp       = String(req.body?.otp ?? "").trim();

  if (!newPhone) { res.status(400).json({ error: "newPhone est requis" }); return; }
  // A valid OTP is always 6 digits — reject anything shorter to avoid
  // partial matches against leading digits of a real code.
  if (!otp || otp.length < 6) { res.status(400).json({ error: "otp est requis (6 chiffres)" }); return; }

  try {
    await changePhone(user, newPhone, otp);
    res.json({ success: true });
  } catch (err: unknown) {
    const typed  = err as { message: string; status?: number };
    res.status(typed.status ?? 500).json({ error: typed.message });
  }
}

// ── GET /users/:userId/listings ───────────────────────────────────────────────

/**
 * Returns paginated live listings for a public user profile.
 */
export async function handleGetUserListings(req: Request, res: Response): Promise<void> {
  const userId = parseIntParam(req.params.userId);
  if (userId === null) { res.status(400).json({ error: "Invalid userId" }); return; }

  const page  = parseIntQuery(req.query.page  as string, 1,  1);
  const limit = parseIntQuery(req.query.limit as string, 20, 1, 50);

  const { items, total } = await getPublicListings(userId, page, limit);
  res.json({ items, total, page, limit });
}

// ── Device tokens ─────────────────────────────────────────────────────────────

/**
 * POST /users/me/device-token
 * Registers a mobile Expo push token for the authenticated user.
 */
export async function handleRegisterDeviceToken(req: Request, res: Response): Promise<void> {
  const { user }            = req as AuthenticatedRequest;
  const { token, platform } = req.body ?? {};

  if (!token || typeof token !== "string") {
    res.status(400).json({ error: "token is required" });
    return;
  }

  await registerDeviceToken(user.id, token, platform ?? null);
  res.json({ ok: true });
}

/**
 * DELETE /users/me/device-token
 * Unregisters a mobile push token (called on logout).
 */
export async function handleUnregisterDeviceToken(req: Request, res: Response): Promise<void> {
  const { user }  = req as AuthenticatedRequest;
  const { token } = req.body ?? {};

  if (!token) { res.status(400).json({ error: "token is required" }); return; }

  await unregisterDeviceToken(user.id, token);
  res.json({ ok: true });
}

// ── Social ────────────────────────────────────────────────────────────────────

/**
 * GET /users/blocked — list users blocked by the authenticated user
 */
export async function handleGetBlockedUsers(req: Request, res: Response): Promise<void> {
  const { user } = req as AuthenticatedRequest;
  const blocked = await getBlockedUsersList(user.id);
  res.json(blocked);
}

/**
 * POST /users/:userId/block
 */
export async function handleBlockUser(req: Request, res: Response): Promise<void> {
  const { user }  = req as AuthenticatedRequest;
  const targetId = parseIntParam(req.params.userId);
  if (targetId === null) { res.status(400).json({ error: "Invalid userId" }); return; }
  if (targetId === user.id) { res.status(400).json({ error: "Cannot block yourself" }); return; }

  await blockUserById(user.id, targetId);
  res.json({ success: true });
}

/**
 * DELETE /users/:userId/block
 */
export async function handleUnblockUser(req: Request, res: Response): Promise<void> {
  const { user }  = req as AuthenticatedRequest;
  const targetId = parseIntParam(req.params.userId);
  if (targetId === null) { res.status(400).json({ error: "Invalid userId" }); return; }

  await unblockUserById(user.id, targetId);
  res.json({ success: true });
}

/**
 * POST /users/:userId/report
 */
export async function handleReportUser(req: Request, res: Response): Promise<void> {
  const { user }  = req as AuthenticatedRequest;
  const targetId = parseIntParam(req.params.userId);
  if (targetId === null) { res.status(400).json({ error: "Invalid userId" }); return; }
  if (targetId === user.id) { res.status(400).json({ error: "Cannot report yourself" }); return; }

  const reason = String(req.body?.reason ?? "").trim();
  if (!reason) { res.status(400).json({ error: "reason required" }); return; }

  const rawConvId      = req.body?.conversationId;
  const conversationId = rawConvId != null ? parseIntParam(String(rawConvId)) : undefined;
  if (rawConvId != null && conversationId === null) {
    res.status(400).json({ error: "Invalid conversationId" });
    return;
  }

  await reportUserById(user.id, targetId, reason, conversationId ?? undefined);

  // Notify all admins of the new report
  db.select({ id: usersTable.id })
    .from(usersTable)
    .where(eq(usersTable.role, "admin"))
    .then(admins => {
      admins.forEach(a =>
        createNotification({
          userId: a.id,
          type:   "listing_approved", // generic admin-alert type
          title:  "🚩 Nouveau signalement",
          body:   `Un utilisateur a été signalé. Raison : ${reason.slice(0, 120)}`,
          url:    `/admin?tab=reports`,
        }).catch(() => {})
      );
    })
    .catch(() => {});

  res.json({ success: true });
}
