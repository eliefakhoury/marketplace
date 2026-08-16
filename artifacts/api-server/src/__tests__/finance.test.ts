/**
 * Tests locking the dealer finance classification invariant:
 *  - Revenue = sold listings of the dealer (soldPrice ?? price), scoped by soldAt range
 *  - Expenses = manual dealer_expenses + completed platform payments of the dealer owner
 *  - Payments are NEVER counted as revenue
 *  - Invoice VAT: net = round(gross / 1.18), tax = gross − net
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import crypto from "node:crypto";
import app from "../app.js";
import {
  db,
  dealersTable,
  dealerExpensesTable,
  dealerFinanceAuditTable,
  dealerStockTable,
  listingsTable,
  paymentsTable,
  sessionsTable,
  usersTable,
} from "@workspace/db";
import { eq } from "@workspace/db";

vi.mock("web-push", () => ({
  default: { setVapidDetails: vi.fn(), sendNotification: vi.fn().mockResolvedValue({ statusCode: 201 }) },
}));
vi.mock("../lib/twilio.js", () => ({
  sendWhatsAppOtp: vi.fn().mockResolvedValue(undefined),
  sendSms: vi.fn().mockResolvedValue(undefined),
  generateOtp: vi.fn().mockReturnValue("123456"),
  twilioConfigured: false,
}));

// ─── Helpers ─────────────────────────────────────────────────────────────────

async function createUser() {
  const phone = `+2250${Math.floor(Math.random() * 1e9)}`;
  const [user] = await db.insert(usersTable).values({ phone, role: "user" }).returning();
  return user;
}

async function createSession(userId: number) {
  const token = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const [session] = await db.insert(sessionsTable).values({ userId, token, expiresAt }).returning();
  return session;
}

async function createDealer(userId: number) {
  const [dealer] = await db.insert(dealersTable).values({
    userId,
    name: `Finance Test Dealer ${crypto.randomUUID().slice(0, 8)}`,
    location: "Abidjan",
    status: "approved",
  } as typeof dealersTable.$inferInsert).returning();
  return dealer;
}

async function createSoldListing(userId: number, dealerId: number, opts: { price: number; soldPrice?: number | null; soldAt: Date }) {
  const [listing] = await db.insert(listingsTable).values({
    userId,
    dealerId,
    title: "Test Sold Corolla",
    make: "Toyota",
    model: "Corolla",
    year: 2021,
    price: opts.price,
    soldPrice: opts.soldPrice ?? null,
    location: "Abidjan",
    vehicleType: "car",
    condition: "used",
    status: "sold",
    soldAt: opts.soldAt,
    durationDays: 30,
  }).returning();
  return listing;
}

// ─── Cleanup ─────────────────────────────────────────────────────────────────

let userIds: number[] = [];
let dealerIds: number[] = [];
let listingIds: number[] = [];
let paymentIds: number[] = [];
let expenseIds: number[] = [];

beforeEach(() => { userIds = []; dealerIds = []; listingIds = []; paymentIds = []; expenseIds = []; });

afterEach(async () => {
  for (const id of expenseIds) await db.delete(dealerExpensesTable).where(eq(dealerExpensesTable.id, id));
  for (const id of paymentIds) await db.delete(paymentsTable).where(eq(paymentsTable.id, id));
  for (const id of listingIds) await db.delete(listingsTable).where(eq(listingsTable.id, id));
  for (const id of dealerIds) await db.delete(dealersTable).where(eq(dealersTable.id, id));
  for (const id of userIds) await db.delete(usersTable).where(eq(usersTable.id, id));
});

// ─── Tests ───────────────────────────────────────────────────────────────────

const RANGE = "?startDate=2026-06-01&endDate=2026-06-30";
const IN_RANGE = new Date("2026-06-15T12:00:00Z");
const OUT_OF_RANGE = new Date("2026-03-10T12:00:00Z");

describe("Dealer finance classification invariant", () => {
  async function setupDealer() {
    const owner = await createUser();
    userIds.push(owner.id);
    const session = await createSession(owner.id);
    const dealer = await createDealer(owner.id);
    dealerIds.push(dealer.id);
    return { owner, session, dealer };
  }

  it("counts in-range sales as revenue (soldPrice preferred), excludes out-of-range sales", async () => {
    const { owner, session, dealer } = await setupDealer();

    // In-range sale, negotiated down: asking 5,000,000 → sold 4,500,000
    const s1 = await createSoldListing(owner.id, dealer.id, { price: 5_000_000, soldPrice: 4_500_000, soldAt: IN_RANGE });
    listingIds.push(s1.id);
    // In-range sale at asking price
    const s2 = await createSoldListing(owner.id, dealer.id, { price: 3_000_000, soldAt: IN_RANGE });
    listingIds.push(s2.id);
    // Out-of-range sale — must be excluded
    const s3 = await createSoldListing(owner.id, dealer.id, { price: 9_999_999, soldAt: OUT_OF_RANGE });
    listingIds.push(s3.id);

    const res = await request(app)
      .get(`/api/dealers/${dealer.id}/reporting/summary${RANGE}`)
      .set("Authorization", `Bearer ${session.token}`);

    expect(res.status).toBe(200);
    expect(res.body.kpis.totalRevenue).toBe(4_500_000 + 3_000_000);
    expect(res.body.kpis.vehiclesSold).toBe(2);

    // Sales ledger endpoint agrees and exposes the negotiated price
    const salesRes = await request(app)
      .get(`/api/dealers/${dealer.id}/accounting/sales${RANGE}`)
      .set("Authorization", `Bearer ${session.token}`);
    expect(salesRes.status).toBe(200);
    expect(salesRes.body.sales).toHaveLength(2);
    const negotiated = salesRes.body.sales.find((r: { id: number }) => r.id === s1.id);
    expect(negotiated.price).toBe(4_500_000);
    expect(negotiated.askingPrice).toBe(5_000_000);
  });

  it("classifies platform payments as expenses, never revenue; profit = revenue − (manual + platform)", async () => {
    const { owner, session, dealer } = await setupDealer();

    const sale = await createSoldListing(owner.id, dealer.id, { price: 2_000_000, soldAt: IN_RANGE });
    listingIds.push(sale.id);

    // Completed platform payment (an OUTGOING for the dealer)
    const [pay] = await db.insert(paymentsTable).values({
      userId: owner.id,
      type: "listing_fee",
      status: "completed",
      amount: 118_000,
      currency: "XOF",
      createdAt: IN_RANGE,
    } as typeof paymentsTable.$inferInsert).returning();
    paymentIds.push(pay.id);

    // Manual expense via the API
    const expRes = await request(app)
      .post(`/api/dealers/${dealer.id}/accounting/expenses`)
      .set("Authorization", `Bearer ${session.token}`)
      .send({ category: "paint", label: "Peinture Corolla", amount: 50_000, date: "2026-06-10" });
    expect(expRes.status).toBe(201);
    expenseIds.push(expRes.body.id);

    const res = await request(app)
      .get(`/api/dealers/${dealer.id}/reporting/summary${RANGE}`)
      .set("Authorization", `Bearer ${session.token}`);

    expect(res.status).toBe(200);
    const { kpis, byMonth } = res.body;
    // Revenue is ONLY the sale — the payment must not inflate it
    expect(kpis.totalRevenue).toBe(2_000_000);
    // Expenses = manual 50,000 + platform 118,000
    expect(kpis.platformSpend).toBe(118_000);
    expect(kpis.totalExpenses).toBe(50_000 + 118_000);
    expect(kpis.profit).toBe(2_000_000 - 168_000);
    // Monthly series maintains the same invariant
    const june = byMonth.find((m: { month: string }) => m.month === "2026-06");
    expect(june.revenue).toBe(2_000_000);
    expect(june.expenses).toBe(168_000);
    expect(june.profit).toBe(june.revenue - june.expenses);
  });

  it("computes invoice VAT breakdown: net = round(gross / 1.18)", async () => {
    const { owner, session, dealer } = await setupDealer();

    const [pay] = await db.insert(paymentsTable).values({
      userId: owner.id,
      type: "listing_fee",
      status: "completed",
      amount: 118_000,
      currency: "XOF",
      createdAt: IN_RANGE,
    } as typeof paymentsTable.$inferInsert).returning();
    paymentIds.push(pay.id);

    const res = await request(app)
      .get(`/api/dealers/${dealer.id}/accounting/invoices${RANGE}`)
      .set("Authorization", `Bearer ${session.token}`);

    expect(res.status).toBe(200);
    expect(res.body.vatRate).toBe(18);
    const inv = res.body.invoices.find((i: { id: number }) => i.id === pay.id);
    expect(inv.gross).toBe(118_000);
    expect(inv.net).toBe(100_000);
    expect(inv.taxAmount).toBe(18_000);
  });

  it("rejects invalid or reversed date ranges and forbids other users", async () => {
    const { session, dealer } = await setupDealer();

    const bad = await request(app)
      .get(`/api/dealers/${dealer.id}/reporting/summary?startDate=2026-99-99`)
      .set("Authorization", `Bearer ${session.token}`);
    expect(bad.status).toBe(400);

    const reversed = await request(app)
      .get(`/api/dealers/${dealer.id}/accounting/expenses?startDate=2026-06-30&endDate=2026-06-01`)
      .set("Authorization", `Bearer ${session.token}`);
    expect(reversed.status).toBe(400);

    // A stranger cannot read the dealer's finances
    const stranger = await createUser();
    userIds.push(stranger.id);
    const strangerSession = await createSession(stranger.id);
    const forbidden = await request(app)
      .get(`/api/dealers/${dealer.id}/accounting/expenses${RANGE}`)
      .set("Authorization", `Bearer ${strangerSession.token}`);
    expect(forbidden.status).toBe(403);
  });
});

describe("Sale corrections (audit-logged)", () => {
  it("edits a manual sale and a listing sale, journaling before → after with the actor", async () => {
    const { owner, session, dealer } = await (async () => {
      const owner = await createUser();
      userIds.push(owner.id);
      const session = await createSession(owner.id);
      const dealer = await createDealer(owner.id);
      dealerIds.push(dealer.id);
      return { owner, session, dealer };
    })();
    const auth = { Authorization: `Bearer ${session.token}` };
    // Manual sale
    const created = await request(app).post(`/api/dealers/${dealer.id}/accounting/manual-sales`).set(auth)
      .send({ vehicle: "Peugeot 208", amount: 4_000_000, date: "2026-08-01" });
    expect(created.status).toBe(201);
    const patched = await request(app).patch(`/api/dealers/${dealer.id}/accounting/manual-sales/${created.body.id}`).set(auth)
      .send({ amount: 4_500_000, buyerName: "Kone Awa", date: "2026-08-02" });
    expect(patched.status).toBe(200);
    expect(patched.body.amount).toBe(4_500_000);
    expect(patched.body.buyerName).toBe("Kone Awa");
    // Invalid patches rejected
    expect((await request(app).patch(`/api/dealers/${dealer.id}/accounting/manual-sales/${created.body.id}`).set(auth).send({ amount: -5 })).status).toBe(400);
    expect((await request(app).patch(`/api/dealers/${dealer.id}/accounting/manual-sales/${created.body.id}`).set(auth).send({})).status).toBe(400);
    // Listing sale
    const [listing] = await db.insert(listingsTable).values({
      userId: owner.id, dealerId: dealer.id, title: "Kia Rio", make: "Kia", model: "Rio",
      year: 2021, price: 6_000_000, location: "Abidjan", vehicleType: "car", condition: "used",
      status: "sold", soldAt: new Date("2026-08-03T10:00:00Z"), durationDays: 30,
    } as typeof listingsTable.$inferInsert).returning();
    const lp = await request(app).patch(`/api/dealers/${dealer.id}/accounting/sales/listing/${listing.id}`).set(auth)
      .send({ soldPrice: 5_800_000, soldAt: "2026-08-04" });
    expect(lp.status).toBe(200);
    // Journal entries recorded with actor + change details
    const audit = await db.select().from(dealerFinanceAuditTable).where(eq(dealerFinanceAuditTable.dealerId, dealer.id));
    const manualEntry = audit.find(a => a.entity === "manualSale" && a.action === "updated");
    expect(manualEntry?.details).toContain("4000000 → 4500000");
    expect(manualEntry?.actorUserId).toBe(owner.id);
    const listingEntry = audit.find(a => a.entity === "listingSale" && a.action === "updated");
    expect(listingEntry?.details).toContain("6000000 → 5800000");
    await db.delete(listingsTable).where(eq(listingsTable.id, listing.id));
  });

  it("soft-cancels a manual sale: row keeps cancelledAt, journal gets 'cancelled', repeat is 409", async () => {
    const owner = await createUser();
    userIds.push(owner.id);
    const session = await createSession(owner.id);
    const dealer = await createDealer(owner.id);
    dealerIds.push(dealer.id);
    const auth = { Authorization: `Bearer ${session.token}` };
    const created = await request(app).post(`/api/dealers/${dealer.id}/accounting/manual-sales`).set(auth)
      .send({ vehicle: "Suzuki Swift", amount: 3_000_000, date: "2026-08-06" });
    expect(created.status).toBe(201);
    // Reason is mandatory for the journal
    expect((await request(app).post(`/api/dealers/${dealer.id}/accounting/manual-sales/${created.body.id}/cancel`).set(auth).send({})).status).toBe(400);
    const cancel = await request(app).post(`/api/dealers/${dealer.id}/accounting/manual-sales/${created.body.id}/cancel`).set(auth).send({ reason: "Client s'est rétracté — chèque refusé (banque)" });
    expect(cancel.status).toBe(200);
    const list = await request(app).get(`/api/dealers/${dealer.id}/accounting/sales`).set(auth);
    const row = list.body.sales.find((x: any) => x.source === "manual" && x.id === created.body.id);
    expect(row).toBeTruthy();
    expect(row.cancelledAt).toBeTruthy();
    const again = await request(app).post(`/api/dealers/${dealer.id}/accounting/manual-sales/${created.body.id}/cancel`).set(auth).send({ reason: "encore" });
    expect(again.status).toBe(409);
    // Cancelled lines are immutable at the API level: no edit, no delete
    expect((await request(app).patch(`/api/dealers/${dealer.id}/accounting/manual-sales/${created.body.id}`).set(auth).send({ amount: 999 })).status).toBe(409);
    expect((await request(app).delete(`/api/dealers/${dealer.id}/accounting/manual-sales/${created.body.id}`).set(auth)).status).toBe(409);
    const audit = await db.select().from(dealerFinanceAuditTable).where(eq(dealerFinanceAuditTable.dealerId, dealer.id));
    const entry = audit.find(a => a.entity === "manualSale" && a.action === "cancelled");
    expect(entry?.details).toContain("annulée");
    expect(entry?.details).toContain("Client s'est rétracté");
    // Reason is stored structurally and survives delimiters intact in the API response
    const salesList = await request(app).get(`/api/dealers/${dealer.id}/accounting/sales`).set(auth);
    const cRow = salesList.body.sales.find((x: any) => x.source === "manual" && x.id === created.body.id);
    expect(cRow?.cancelReason).toBe("Client s'est rétracté — chèque refusé (banque)");
    expect(entry?.actorUserId).toBe(owner.id);
  });

  it("returns the vehicle to stock when a stock-linked sale is cancelled", async () => {
    const owner = await createUser();
    userIds.push(owner.id);
    const session = await createSession(owner.id);
    const dealer = await createDealer(owner.id);
    dealerIds.push(dealer.id);
    const auth = { Authorization: `Bearer ${session.token}` };
    // Manual sale linked to a stock vehicle
    const [stock] = await db.insert(dealerStockTable).values({
      dealerId: dealer.id, plate: "AB-123-CD", make: "Renault", model: "Clio", status: "in_stock",
    } as typeof dealerStockTable.$inferInsert).returning();
    const created = await request(app).post(`/api/dealers/${dealer.id}/accounting/manual-sales`).set(auth)
      .send({ vehicle: "Renault Clio", amount: 2_500_000, date: "2026-08-07", stockId: stock.id });
    expect(created.status).toBe(201);
    let [stk] = await db.select().from(dealerStockTable).where(eq(dealerStockTable.id, stock.id));
    expect(stk.status).toBe("sold");
    expect((await request(app).post(`/api/dealers/${dealer.id}/accounting/manual-sales/${created.body.id}/cancel`).set(auth).send({ reason: "erreur de saisie" })).status).toBe(200);
    [stk] = await db.select().from(dealerStockTable).where(eq(dealerStockTable.id, stock.id));
    expect(stk.status).toBe("in_stock");
    // Listing sale married to a stock row: cancel puts the stock row back to 'listed'
    const future = new Date(Date.now() + 20 * 86400000);
    const [listing] = await db.insert(listingsTable).values({
      userId: owner.id, dealerId: dealer.id, title: "Renault Megane", make: "Renault", model: "Megane",
      year: 2020, price: 5_000_000, location: "Abidjan", vehicleType: "car", condition: "used",
      status: "sold", soldAt: new Date(), soldPrice: 4_900_000, expiresAt: future, durationDays: 30,
    } as typeof listingsTable.$inferInsert).returning();
    const [stock2] = await db.insert(dealerStockTable).values({
      dealerId: dealer.id, plate: "EF-456-GH", make: "Renault", model: "Megane", status: "sold", listingId: listing.id,
    } as typeof dealerStockTable.$inferInsert).returning();
    expect((await request(app).post(`/api/dealers/${dealer.id}/accounting/sales/listing/${listing.id}/cancel`).set(auth).send({ reason: "acheteur non solvable" })).status).toBe(200);
    const [stk2] = await db.select().from(dealerStockTable).where(eq(dealerStockTable.id, stock2.id));
    expect(stk2.status).toBe("listed"); // listing went back live
    await db.delete(dealerStockTable).where(eq(dealerStockTable.dealerId, dealer.id));
    await db.delete(listingsTable).where(eq(listingsTable.id, listing.id));
  });

  it("cancels a listing sale: listing back on sale, ledger row stays struck through, journaled, 409 on repeat", async () => {
    const owner = await createUser();
    userIds.push(owner.id);
    const session = await createSession(owner.id);
    const dealer = await createDealer(owner.id);
    dealerIds.push(dealer.id);
    const auth = { Authorization: `Bearer ${session.token}` };
    const future = new Date(Date.now() + 20 * 86400000);
    const [listing] = await db.insert(listingsTable).values({
      userId: owner.id, dealerId: dealer.id, title: "Toyota Yaris", make: "Toyota", model: "Yaris",
      year: 2022, price: 7_000_000, location: "Abidjan", vehicleType: "car", condition: "used",
      status: "sold", soldAt: new Date(), soldPrice: 6_900_000, expiresAt: future, durationDays: 30,
    } as typeof listingsTable.$inferInsert).returning();
    expect((await request(app).post(`/api/dealers/${dealer.id}/accounting/sales/listing/${listing.id}/cancel`).set(auth).send({})).status).toBe(400);
    const cancel = await request(app).post(`/api/dealers/${dealer.id}/accounting/sales/listing/${listing.id}/cancel`).set(auth).send({ reason: "Financement refusé" });
    expect(cancel.status).toBe(200);
    const [after] = await db.select().from(listingsTable).where(eq(listingsTable.id, listing.id));
    expect(after.status).toBe("live"); // expiry in the future → back online
    expect(after.soldAt).toBeNull();   // sold state fully reset for a future re-sale
    // The cancelled sale survives as its own immutable ledger line
    const list = await request(app).get(`/api/dealers/${dealer.id}/accounting/sales`).set(auth);
    const snap = list.body.sales.find((x: any) => x.source === "manual" && x.cancelledAt && x.title === "Toyota Yaris");
    expect(snap).toBeTruthy();
    expect(snap.price).toBe(6_900_000);
    expect(snap.cancelReason).toBe("Financement refusé"); // structural, on the snapshot row
    // Repeat is 409 (listing no longer sold); journal has the entry
    expect((await request(app).post(`/api/dealers/${dealer.id}/accounting/sales/listing/${listing.id}/cancel`).set(auth).send({ reason: "encore" })).status).toBe(409);
    const audit = await db.select().from(dealerFinanceAuditTable).where(eq(dealerFinanceAuditTable.dealerId, dealer.id));
    const entry = audit.find(a => a.entity === "listingSale" && a.action === "cancelled");
    expect(entry?.details).toContain("6900000");
    expect(entry?.details).toContain("Financement refusé");
    expect(entry?.actorUserId).toBe(owner.id);
    // Re-sell: the new sale appears alongside the preserved cancelled line
    await db.update(listingsTable).set({ status: "sold", soldAt: new Date(), soldPrice: 7_100_000 }).where(eq(listingsTable.id, listing.id));
    const list2 = await request(app).get(`/api/dealers/${dealer.id}/accounting/sales`).set(auth);
    const yaris = list2.body.sales.filter((x: any) => x.title === "Toyota Yaris");
    expect(yaris.length).toBe(2);
    expect(yaris.some((x: any) => x.cancelledAt)).toBe(true);
    expect(yaris.some((x: any) => !x.cancelledAt && x.price === 7_100_000)).toBe(true);
    // The cancelled snapshot line is immutable too
    const snapId = yaris.find((x: any) => x.cancelledAt).id;
    expect((await request(app).patch(`/api/dealers/${dealer.id}/accounting/manual-sales/${snapId}`).set(auth).send({ amount: 1 })).status).toBe(409);
    expect((await request(app).delete(`/api/dealers/${dealer.id}/accounting/manual-sales/${snapId}`).set(auth)).status).toBe(409);
    await db.delete(listingsTable).where(eq(listingsTable.id, listing.id));
  });

  it("journals an unbroken before → after chain under concurrent corrections", async () => {
    const owner = await createUser();
    userIds.push(owner.id);
    const session = await createSession(owner.id);
    const dealer = await createDealer(owner.id);
    dealerIds.push(dealer.id);
    const auth = { Authorization: `Bearer ${session.token}` };
    const created = await request(app).post(`/api/dealers/${dealer.id}/accounting/manual-sales`).set(auth)
      .send({ vehicle: "Chaîne Test", amount: 1_000_000, date: "2026-08-05" });
    expect(created.status).toBe(201);
    const amounts = [2_000_000, 3_000_000, 4_000_000, 5_000_000];
    await Promise.all(amounts.map(a =>
      request(app).patch(`/api/dealers/${dealer.id}/accounting/manual-sales/${created.body.id}`).set(auth).send({ amount: a })
    ));
    const audit = await db.select().from(dealerFinanceAuditTable)
      .where(eq(dealerFinanceAuditTable.dealerId, dealer.id));
    const diffs = audit
      .filter(a => a.entity === "manualSale" && a.action === "updated" && a.details.includes("montant"))
      .map(a => /montant (\d+) → (\d+)/.exec(a.details))
      .filter((m): m is RegExpExecArray => !!m)
      .map(m => [Number(m[1]), Number(m[2])] as const);
    expect(diffs.length).toBe(amounts.length);
    // Chain property: sort by "before" starting at 1,000,000 — each entry's after
    // must be the next entry's before (no lost transitions).
    const byBefore = new Map(diffs.map(d => [d[0], d[1]]));
    let cur = 1_000_000, steps = 0;
    while (byBefore.has(cur) && steps <= amounts.length) { cur = byBefore.get(cur)!; steps++; }
    expect(steps).toBe(amounts.length);
  });
});

describe("Immutable accounting audit trail", () => {
  it("logs expense create/update/delete with actor and timestamps; entries cannot be altered", async () => {
    const owner = await createUser();
    userIds.push(owner.id);
    const session = await createSession(owner.id);
    const dealer = await createDealer(owner.id);
    dealerIds.push(dealer.id);

    // Create, update, delete an expense through the API
    const created = await request(app)
      .post(`/api/dealers/${dealer.id}/accounting/expenses`)
      .set("Authorization", `Bearer ${session.token}`)
      .send({ category: "rent", label: "Loyer garage", amount: 200_000, date: "2026-06-05" });
    expect(created.status).toBe(201);
    const expenseId = created.body.id;

    await request(app)
      .patch(`/api/dealers/${dealer.id}/accounting/expenses/${expenseId}`)
      .set("Authorization", `Bearer ${session.token}`)
      .send({ amount: 250_000 });

    await request(app)
      .delete(`/api/dealers/${dealer.id}/accounting/expenses/${expenseId}`)
      .set("Authorization", `Bearer ${session.token}`);

    // Audit endpoint returns all three entries, newest first, with actor + timestamp
    const audit = await request(app)
      .get(`/api/dealers/${dealer.id}/accounting/audit${RANGE.replace("endDate=2026-06-30", "endDate=2099-12-31").replace("startDate=2026-06-01", "startDate=2000-01-01")}`)
      .set("Authorization", `Bearer ${session.token}`);
    expect(audit.status).toBe(200);
    const actions = audit.body.map((a: { action: string }) => a.action);
    expect(actions).toEqual(expect.arrayContaining(["created", "updated", "deleted"]));
    for (const entry of audit.body) {
      expect(entry.actorUserId).toBe(owner.id);
      expect(entry.actorName).toBeTruthy();
      expect(new Date(entry.createdAt).getTime()).toBeGreaterThan(0);
    }
    const updatedEntry = audit.body.find((a: { action: string }) => a.action === "updated");
    expect(updatedEntry.details).toContain("200000");
    expect(updatedEntry.details).toContain("250000");

    // The DB trigger rejects any UPDATE or DELETE on audit rows
    const [row] = await db.select().from(dealerFinanceAuditTable)
      .where(eq(dealerFinanceAuditTable.dealerId, dealer.id)).limit(1);
    await expect(
      db.update(dealerFinanceAuditTable).set({ details: "tampered" }).where(eq(dealerFinanceAuditTable.id, row.id)),
    ).rejects.toThrow(/append-only|Failed query/);
    await expect(
      db.delete(dealerFinanceAuditTable).where(eq(dealerFinanceAuditTable.id, row.id)),
    ).rejects.toThrow(/append-only|Failed query/);
    // Cleanup happens via dealer cascade delete in afterEach (allowed by design).
  });
});

describe("Dealer invoicing (Facturation)", () => {
  it("creates numbered invoices, enforces due dates, and tracks collection with audit entries", async () => {
    const owner = await createUser();
    userIds.push(owner.id);
    const session = await createSession(owner.id);
    const dealer = await createDealer(owner.id);
    dealerIds.push(dealer.id);

    // Reject dueDate before issueDate
    const bad = await request(app)
      .post(`/api/dealers/${dealer.id}/invoicing`)
      .set("Authorization", `Bearer ${session.token}`)
      .send({ customerName: "Client A", label: "Acompte", amount: 100_000, issueDate: "2026-06-10", dueDate: "2026-06-01" });
    expect(bad.status).toBe(400);

    // Create a valid invoice — gets a sequential number
    const created = await request(app)
      .post(`/api/dealers/${dealer.id}/invoicing`)
      .set("Authorization", `Bearer ${session.token}`)
      .send({ customerName: "Client A", label: "Acompte Corolla", amount: 500_000, issueDate: "2026-06-10", dueDate: "2026-07-10" });
    expect(created.status).toBe(201);
    expect(created.body.number).toBe("FAC-2026-0001");
    expect(created.body.status).toBe("pending");

    const second = await request(app)
      .post(`/api/dealers/${dealer.id}/invoicing`)
      .set("Authorization", `Bearer ${session.token}`)
      .send({ customerName: "Client B", label: "Solde", amount: 1_000_000, issueDate: "2026-06-12", dueDate: "2026-06-20" });
    expect(second.body.number).toBe("FAC-2026-0002");

    // Mark collected — sets paidAt
    const paid = await request(app)
      .patch(`/api/dealers/${dealer.id}/invoicing/${created.body.id}`)
      .set("Authorization", `Bearer ${session.token}`)
      .send({ status: "paid" });
    expect(paid.status).toBe(200);
    expect(paid.body.status).toBe("paid");
    expect(paid.body.paidAt).toBeTruthy();

    // Listing endpoint returns both, scoped by issue date range
    const list = await request(app)
      .get(`/api/dealers/${dealer.id}/invoicing${RANGE}`)
      .set("Authorization", `Bearer ${session.token}`);
    expect(list.status).toBe(200);
    expect(list.body).toHaveLength(2);

    // Audit trail recorded creation and collection
    const audit = await request(app)
      .get(`/api/dealers/${dealer.id}/accounting/audit?startDate=2000-01-01&endDate=2099-12-31`)
      .set("Authorization", `Bearer ${session.token}`);
    const invoiceEntries = audit.body.filter((a: { entity: string }) => a.entity === "invoice");
    expect(invoiceEntries.map((a: { action: string }) => a.action)).toEqual(expect.arrayContaining(["created", "collected"]));
  });

  it("supports received (payable) invoices with their own FR- numbering and paid audit action", async () => {
    const owner = await createUser();
    userIds.push(owner.id);
    const session = await createSession(owner.id);
    const dealer = await createDealer(owner.id);
    dealerIds.push(dealer.id);

    const created = await request(app)
      .post(`/api/dealers/${dealer.id}/invoicing`)
      .set("Authorization", `Bearer ${session.token}`)
      .send({ direction: "received", customerName: "Fournisseur Pièces SA", label: "Pièces détachées", amount: 300_000, issueDate: "2026-06-05", dueDate: "2026-07-05" });
    expect(created.status).toBe(201);
    expect(created.body.number).toBe("FR-2026-0001");
    expect(created.body.direction).toBe("received");

    // Issued invoices keep their own FAC- sequence
    const issued = await request(app)
      .post(`/api/dealers/${dealer.id}/invoicing`)
      .set("Authorization", `Bearer ${session.token}`)
      .send({ customerName: "Client X", label: "Vente", amount: 100_000, issueDate: "2026-06-06", dueDate: "2026-07-06" });
    expect(issued.body.number).toBe("FAC-2026-0001");

    // Mark received invoice as paid → audit action "paid"
    const paid = await request(app)
      .patch(`/api/dealers/${dealer.id}/invoicing/${created.body.id}`)
      .set("Authorization", `Bearer ${session.token}`)
      .send({ status: "paid" });
    expect(paid.body.status).toBe("paid");
    expect(paid.body.paidAt).toBeTruthy();

    const audit = await request(app)
      .get(`/api/dealers/${dealer.id}/accounting/audit?startDate=2000-01-01&endDate=2099-12-31`)
      .set("Authorization", `Bearer ${session.token}`);
    const actions = audit.body.filter((a: { entity: string }) => a.entity === "invoice").map((a: { action: string }) => a.action);
    expect(actions).toEqual(expect.arrayContaining(["paid"]));

    // Direction filter works
    const receivedOnly = await request(app)
      .get(`/api/dealers/${dealer.id}/invoicing${RANGE}&direction=received`)
      .set("Authorization", `Bearer ${session.token}`);
    expect(receivedOnly.body).toHaveLength(1);
    expect(receivedOnly.body[0].direction).toBe("received");
  });

  it("counts paid supplier invoices in reporting expenses (by payment date)", async () => {
    const owner = await createUser();
    userIds.push(owner.id);
    const session = await createSession(owner.id);
    const dealer = await createDealer(owner.id);
    dealerIds.push(dealer.id);

    const inv = await request(app)
      .post(`/api/dealers/${dealer.id}/invoicing`)
      .set("Authorization", `Bearer ${session.token}`)
      .send({ direction: "received", customerName: "Garage Fournitures", label: "Huile et filtres", amount: 250_000, issueDate: "2026-06-01", dueDate: "2026-06-30" });
    expect(inv.status).toBe(201);

    // Unpaid: no ledger entry yet
    const before = await request(app)
      .get(`/api/dealers/${dealer.id}/reporting/summary?startDate=2000-01-01&endDate=2099-12-31`)
      .set("Authorization", `Bearer ${session.token}`);
    expect(before.status).toBe(200);
    expect(before.body.kpis.totalExpenses).toBe(0);

    await request(app)
      .patch(`/api/dealers/${dealer.id}/invoicing/${inv.body.id}`)
      .set("Authorization", `Bearer ${session.token}`)
      .send({ status: "paid" });

    // Paying it auto-creates the single locked ledger entry in dealer_expenses
    const after = await request(app)
      .get(`/api/dealers/${dealer.id}/reporting/summary?startDate=2000-01-01&endDate=2099-12-31`)
      .set("Authorization", `Bearer ${session.token}`);
    expect(after.body.kpis.totalExpenses).toBe(250_000);
    expect(after.body.expensesByCategory.fournisseurs).toBe(250_000);

    const expList = await request(app)
      .get(`/api/dealers/${dealer.id}/accounting/expenses?startDate=2000-01-01&endDate=2099-12-31`)
      .set("Authorization", `Bearer ${session.token}`);
    const linked = expList.body.find((e: { invoiceId: number | null }) => e.invoiceId === inv.body.id);
    expect(linked).toBeTruthy();
    expect(linked.category).toBe("fournisseurs");

    // Linked expense is locked against manual edits/deletes
    const editAttempt = await request(app)
      .patch(`/api/dealers/${dealer.id}/accounting/expenses/${linked.id}`)
      .set("Authorization", `Bearer ${session.token}`)
      .send({ amount: 1 });
    expect(editAttempt.status).toBe(409);
    const delAttempt = await request(app)
      .delete(`/api/dealers/${dealer.id}/accounting/expenses/${linked.id}`)
      .set("Authorization", `Bearer ${session.token}`);
    expect(delAttempt.status).toBe(409);

    // Manual expenses cannot use the reserved 'fournisseurs' category
    const manualDup = await request(app)
      .post(`/api/dealers/${dealer.id}/accounting/expenses`)
      .set("Authorization", `Bearer ${session.token}`)
      .send({ category: "fournisseurs", label: "Doublon", amount: 250_000, date: "2026-06-20" });
    expect(manualDup.status).toBe(400);

    // Editing the paid invoice's amount keeps the ledger row in sync
    await request(app)
      .patch(`/api/dealers/${dealer.id}/invoicing/${inv.body.id}`)
      .set("Authorization", `Bearer ${session.token}`)
      .send({ amount: 300_000 });
    const synced = await request(app)
      .get(`/api/dealers/${dealer.id}/reporting/summary?startDate=2000-01-01&endDate=2099-12-31`)
      .set("Authorization", `Bearer ${session.token}`);
    expect(synced.body.kpis.totalExpenses).toBe(300_000);
    expect(synced.body.expensesByCategory.fournisseurs).toBe(300_000);

    // Un-marking the invoice removes the ledger entry — no orphan expense
    await request(app)
      .patch(`/api/dealers/${dealer.id}/invoicing/${inv.body.id}`)
      .set("Authorization", `Bearer ${session.token}`)
      .send({ status: "pending" });
    const finalSummary = await request(app)
      .get(`/api/dealers/${dealer.id}/reporting/summary?startDate=2000-01-01&endDate=2099-12-31`)
      .set("Authorization", `Bearer ${session.token}`);
    expect(finalSummary.body.kpis.totalExpenses).toBe(0);
  });

  it("allocates unique sequential numbers under concurrent creation", async () => {
    const owner = await createUser();
    userIds.push(owner.id);
    const session = await createSession(owner.id);
    const dealer = await createDealer(owner.id);
    dealerIds.push(dealer.id);

    const results = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        request(app)
          .post(`/api/dealers/${dealer.id}/invoicing`)
          .set("Authorization", `Bearer ${session.token}`)
          .send({ customerName: `Client ${i}`, label: `Facture ${i}`, amount: 10_000 * (i + 1), issueDate: "2026-06-15", dueDate: "2026-07-15" }),
      ),
    );
    for (const r of results) expect(r.status).toBe(201);
    const numbers = results.map(r => r.body.number).sort();
    expect(new Set(numbers).size).toBe(5);
    expect(numbers).toEqual(["FAC-2026-0001", "FAC-2026-0002", "FAC-2026-0003", "FAC-2026-0004", "FAC-2026-0005"]);
  });
});
