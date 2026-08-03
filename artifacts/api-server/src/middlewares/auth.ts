import { Request, Response, NextFunction } from "express";
import { eq, gt } from "drizzle-orm";
import { db, sessionsTable, usersTable } from "@workspace/db";

export interface AuthenticatedRequest extends Request {
  user: typeof usersTable.$inferSelect;
  sessionToken: string;
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }

  const token = authHeader.slice(7);
  const now = new Date();

  const [session] = await db
    .select({ session: sessionsTable, user: usersTable })
    .from(sessionsTable)
    .innerJoin(usersTable, eq(sessionsTable.userId, usersTable.id))
    .where(eq(sessionsTable.token, token))
    .limit(1);

  if (!session) {
    res.status(401).json({ error: "Invalid or expired session" });
    return;
  }

  if (session.session.expiresAt < now) {
    res.status(401).json({ error: "Session expired" });
    return;
  }

  if (session.user.isBanned) {
    res.status(403).json({ error: "Account is banned" });
    return;
  }

  (req as AuthenticatedRequest).user = session.user;
  (req as AuthenticatedRequest).sessionToken = token;
  next();
}

export async function requireAdmin(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  await requireAuth(req, res, async () => {
    const user = (req as AuthenticatedRequest).user;
    if (user.role !== "admin") {
      res.status(403).json({ error: "Admin access required" });
      return;
    }
    next();
  });
}
