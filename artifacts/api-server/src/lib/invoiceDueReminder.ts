/**
 * Background job: reminds dealers about supplier invoices (Facturation → Reçues)
 * whose due date is within the next 3 days (or already overdue) and unpaid.
 *
 * Delivery semantics: the reminder is claimed atomically (conditional UPDATE on
 * reminder_sent_at IS NULL re-checking eligibility) so overlapping runs or
 * instances never double-notify; if the notification insert then fails, the
 * claim is released so the next hourly run retries it.
 */
import { and, eq, isNull, lte } from "drizzle-orm";
import { db, dealerInvoicesTable, dealersTable, notificationsTable } from "@workspace/db";
import { logger } from "./logger";

const CHECK_INTERVAL_MS = 60 * 60 * 1000; // every hour
const LEAD_DAYS = 3;

export async function checkInvoiceDueReminders(): Promise<void> {
  try {
    const cutoff = new Date(Date.now() + LEAD_DAYS * 86_400_000).toISOString().slice(0, 10);
    const rows = await db
      .select({
        id: dealerInvoicesTable.id,
        number: dealerInvoicesTable.number,
        customerName: dealerInvoicesTable.customerName,
        amount: dealerInvoicesTable.amount,
        dueDate: dealerInvoicesTable.dueDate,
        ownerUserId: dealersTable.userId,
      })
      .from(dealerInvoicesTable)
      .innerJoin(dealersTable, eq(dealersTable.id, dealerInvoicesTable.dealerId))
      .where(and(
        eq(dealerInvoicesTable.direction, "received"),
        eq(dealerInvoicesTable.status, "pending"),
        isNull(dealerInvoicesTable.reminderSentAt),
        lte(dealerInvoicesTable.dueDate, cutoff),
      ))
      .limit(200);

    let sent = 0;
    for (const inv of rows) {
      // Atomic claim, re-checking eligibility (invoice may have been paid since the select)
      const claimed = await db.update(dealerInvoicesTable)
        .set({ reminderSentAt: new Date() })
        .where(and(
          eq(dealerInvoicesTable.id, inv.id),
          isNull(dealerInvoicesTable.reminderSentAt),
          eq(dealerInvoicesTable.status, "pending"),
          eq(dealerInvoicesTable.direction, "received"),
        ))
        .returning({ id: dealerInvoicesTable.id });
      if (claimed.length === 0) continue;

      try {
        const today = new Date().toISOString().slice(0, 10);
        const overdue = inv.dueDate < today;
        await db.insert(notificationsTable).values({
          userId: inv.ownerUserId,
          type: "system",
          title: overdue ? "Facture fournisseur en retard" : "Facture fournisseur à payer bientôt",
          body: `${inv.number} — ${inv.customerName} : ${inv.amount.toLocaleString("fr-FR")} XOF, échéance le ${inv.dueDate}.`,
          url: "/dealer/dashboard?section=compta",
        });
        sent++;
      } catch (err) {
        // Release the claim so the next run retries this reminder.
        await db.update(dealerInvoicesTable)
          .set({ reminderSentAt: null })
          .where(eq(dealerInvoicesTable.id, inv.id))
          .catch(() => { /* stays claimed; operator can clear manually */ });
        logger.error({ err, invoiceId: inv.id }, "Failed to send supplier invoice reminder — will retry");
      }
    }
    if (sent > 0) logger.info({ count: sent }, "Supplier invoice due reminders sent");
  } catch (err) {
    logger.error({ err }, "Failed to send supplier invoice due reminders");
  }
}

export function startInvoiceDueReminderChecker(): void {
  checkInvoiceDueReminders();
  setInterval(checkInvoiceDueReminders, CHECK_INTERVAL_MS);
  logger.info("Supplier invoice due reminder checker started (interval: 1h)");
}
