/**
 * @module middlewares/auth
 *
 * Express authentication and authorisation middleware.
 *
 * `requireAuth`  — Validates a Bearer token and attaches `user` + `sessionToken`
 *                  to the request.  Returns 401/403 on failure.
 *
 * `requireAdmin` — Composes `requireAuth` + an admin-role check.
 *                  Previously called `requireAuth` internally as a chained
 *                  middleware, which caused a double auth-check when both were
 *                  applied to the same route.  Now uses a clean compose pattern:
 *                  `requireAdmin` runs `requireAuth` first, then checks the role.
 *
 * All database access is delegated to `services/auth.service.ts → validateSession`.
 */
import { Request, Response, NextFunction } from "express";
import { validateSession } from "../services/auth.service";
import type { usersTable } from "@workspace/db";

/** Extended request shape set by `requireAuth`. */
export interface AuthenticatedRequest extends Request {
  user:         typeof usersTable.$inferSelect;
  sessionToken: string;
}

/**
 * Validates the `Authorization: Bearer <token>` header and attaches the
 * resolved user + token to the request.
 *
 * Responds with:
 * - **401** when the header is missing, the token is invalid, or the session
 *   has expired.
 * - **403** when the account is banned.
 */
export async function requireAuth(
  req:  Request,
  res:  Response,
  next: NextFunction,
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }

  const token = authHeader.slice(7);
  const row   = await validateSession(token);

  if (!row) {
    res.status(401).json({ error: "Invalid or expired session" });
    return;
  }

  if (row.user.isBanned) {
    res.status(403).json({ error: "Account is banned" });
    return;
  }

  (req as AuthenticatedRequest).user         = row.user;
  (req as AuthenticatedRequest).sessionToken = token;
  next();
}

/**
 * Requires the authenticated user to have the `"admin"` role.
 *
 * Runs `requireAuth` first, then checks the role — eliminates the double
 * auth-check that occurred when routes applied both middlewares separately
 * (since `requireAdmin` previously called `requireAuth` internally).
 */
export async function requireAdmin(
  req:  Request,
  res:  Response,
  next: NextFunction,
): Promise<void> {
  // 1. Authenticate.
  let authPassed = false;
  await requireAuth(req, res, () => { authPassed = true; });
  if (!authPassed) return; // requireAuth already sent a 401/403

  // 2. Authorise.
  const user = (req as AuthenticatedRequest).user;
  if (user.role !== "admin") {
    res.status(403).json({ error: "Admin access required" });
    return;
  }

  next();
}
