import { db, notificationsTable, type InsertNotification } from "@workspace/db";

/**
 * Creates an in-app notification for a user.
 * Fire-and-forget: logs on error, never throws.
 */
export async function createNotification(
  data: Omit<InsertNotification, "id" | "read" | "createdAt">,
): Promise<void> {
  try {
    await db.insert(notificationsTable).values(data);
  } catch (err: any) {
    console.error("[notifications] Failed to create notification:", err?.message ?? err);
  }
}
