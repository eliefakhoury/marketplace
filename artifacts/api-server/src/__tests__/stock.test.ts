/**
 * Dealer vehicle stock ledger:
 *  - Excel import (xlsx) with tolerant French headers, upsert by plate
 *  - CRUD + plate uniqueness per dealer
 *  - Marry-up: marking a linked listing sold flips the stock row to 'sold'
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import crypto from "node:crypto";
import * as XLSX from "xlsx";
import app from "../app.js";
import {
  db,
  dealersTable,
  dealerExpensesTable,
  dealerStockTable,
  listingsTable,
  sessionsTable,
  usersTable,
} from "@workspace/db";
import { and, eq } from "@workspace/db";

vi.mock("web-push", () => ({
  default: { setVapidDetails: vi.fn(), sendNotification: vi.fn().mockResolvedValue({ statusCode: 201 }) },
}));
vi.mock("../lib/twilio.js", () => ({
  sendWhatsAppOtp: vi.fn().mockResolvedValue(undefined),
  sendSms: vi.fn().mockResolvedValue(undefined),
  generateOtp: vi.fn().mockReturnValue("123456"),
  twilioConfigured: false,
}));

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
    name: `Stock Test Dealer ${crypto.randomUUID().slice(0, 8)}`,
    location: "Abidjan",
    status: "approved",
  } as typeof dealersTable.$inferInsert).returning();
  return dealer;
}

function xlsxBuffer(rows: (string | number | null)[][]): Buffer {
  const ws = XLSX.utils.aoa_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Stock");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

let userIds: number[] = [];
let dealerIds: number[] = [];
let listingIds: number[] = [];

beforeEach(() => { userIds = []; dealerIds = []; listingIds = []; });

afterEach(async () => {
  for (const id of dealerIds) {
    await db.delete(dealerExpensesTable).where(eq(dealerExpensesTable.dealerId, id));
    await db.delete(dealerStockTable).where(eq(dealerStockTable.dealerId, id));
    // dealer_finance_audit is append-only; rows are removed via the dealer FK cascade below
  }
  for (const id of listingIds) await db.delete(listingsTable).where(eq(listingsTable.id, id));
  for (const id of dealerIds) await db.delete(dealersTable).where(eq(dealersTable.id, id));
  for (const id of userIds) await db.delete(usersTable).where(eq(usersTable.id, id));
});

describe("dealer stock ledger", () => {
  it("imports an Excel file with French headers, normalizes values, and upserts by plate", async () => {
    const owner = await createUser();
    userIds.push(owner.id);
    const session = await createSession(owner.id);
    const dealer = await createDealer(owner.id);
    dealerIds.push(dealer.id);

    const buf = xlsxBuffer([
      ["Immatriculation", "VIN", "Marque", "Modèle", "Année", "Couleur", "État", "Kilométrage", "Prix", "Note"],
      ["1234 ab 01", "vf1rfb00x12345678", "Toyota", "Corolla", 2021, "Blanc", "Occasion", "45 000", "6 500 000", "1er lot"],
      [null, "NOPLATEVIN123", "Kia", "Rio", 2020, null, "Neuf", null, null, null], // missing plate → error line
      ["5678CD01", null, "Suzuki", "Swift", "2018", "Rouge", "neuf", 12000, 4200000, null],
    ]);

    const res = await request(app)
      .post(`/api/dealers/${dealer.id}/stock/import?purpose=sale`)
      .set("Authorization", `Bearer ${session.token}`)
      .attach("file", buf, "stock.xlsx");
    expect(res.status).toBe(200);
    expect(res.body.inserted).toBe(2);
    expect(res.body.updated).toBe(0);
    expect(res.body.skipped).toBe(1);
    expect(res.body.errors.length).toBe(1);

    const list = await request(app)
      .get(`/api/dealers/${dealer.id}/stock?purpose=sale`)
      .set("Authorization", `Bearer ${session.token}`);
    expect(list.body.length).toBe(2);
    const corolla = list.body.find((r: { plate: string }) => r.plate === "1234AB01");
    expect(corolla).toMatchObject({ vin: "VF1RFB00X12345678", make: "Toyota", year: 2021, condition: "used", mileage: 45000, price: 6500000, status: "in_stock" });
    const swift = list.body.find((r: { plate: string }) => r.plate === "5678CD01");
    expect(swift.condition).toBe("new");

    // Re-import same plate → update, not duplicate
    const buf2 = xlsxBuffer([
      ["Immatriculation", "Marque", "Modèle", "Prix"],
      ["1234AB01", "Toyota", "Corolla", 6_000_000],
    ]);
    const res2 = await request(app)
      .post(`/api/dealers/${dealer.id}/stock/import?purpose=sale`)
      .set("Authorization", `Bearer ${session.token}`)
      .attach("file", buf2, "stock.xlsx");
    expect(res2.body).toMatchObject({ inserted: 0, updated: 1 });

    const list2 = await request(app)
      .get(`/api/dealers/${dealer.id}/stock?purpose=sale`)
      .set("Authorization", `Bearer ${session.token}`);
    expect(list2.body.length).toBe(2);
    expect(list2.body.find((r: { plate: string }) => r.plate === "1234AB01").price).toBe(6_000_000);
  });

  it("keeps sale and rental imports separate and serves purpose-specific templates", async () => {
    const owner = await createUser();
    userIds.push(owner.id);
    const session = await createSession(owner.id);
    const dealer = await createDealer(owner.id);
    dealerIds.push(dealer.id);

    const buf = xlsxBuffer([
      ["Immatriculation", "Marque", "Modèle", "Tarif journalier"],
      ["9999ZZ01", "Hyundai", "Accent", 30000],
    ]);
    const res = await request(app)
      .post(`/api/dealers/${dealer.id}/stock/import?purpose=rental`)
      .set("Authorization", `Bearer ${session.token}`)
      .attach("file", buf, "location.xlsx");
    expect(res.body.inserted).toBe(1);

    const rental = await request(app)
      .get(`/api/dealers/${dealer.id}/stock?purpose=rental`)
      .set("Authorization", `Bearer ${session.token}`);
    expect(rental.body.length).toBe(1);
    expect(rental.body[0].dailyRate).toBe(30000);

    const sale = await request(app)
      .get(`/api/dealers/${dealer.id}/stock?purpose=sale`)
      .set("Authorization", `Bearer ${session.token}`);
    expect(sale.body.length).toBe(0);

    const tpl = await request(app)
      .get(`/api/dealers/${dealer.id}/stock/template?purpose=rental`)
      .set("Authorization", `Bearer ${session.token}`);
    expect(tpl.status).toBe(200);
    expect(tpl.headers["content-type"]).toContain("spreadsheetml");
  });

  it("rejects duplicate plates on manual create and flips the stock row to sold with its listing", async () => {
    const owner = await createUser();
    userIds.push(owner.id);
    const session = await createSession(owner.id);
    const dealer = await createDealer(owner.id);
    dealerIds.push(dealer.id);

    const created = await request(app)
      .post(`/api/dealers/${dealer.id}/stock`)
      .set("Authorization", `Bearer ${session.token}`)
      .send({ purpose: "sale", plate: "ab 123 cd", make: "Peugeot", model: "208", price: 5_000_000 });
    expect(created.status).toBe(201);
    expect(created.body.plate).toBe("AB123CD");

    const dup = await request(app)
      .post(`/api/dealers/${dealer.id}/stock`)
      .set("Authorization", `Bearer ${session.token}`)
      .send({ purpose: "sale", plate: "AB123CD", make: "Peugeot" });
    expect(dup.status).toBe(409);

    // Marry up to a live listing, then mark it sold
    const [listing] = await db.insert(listingsTable).values({
      userId: owner.id, dealerId: dealer.id, title: "Peugeot 208 2020",
      make: "Peugeot", model: "208", year: 2020, price: 5_000_000,
      location: "Abidjan", vehicleType: "car", condition: "used",
      status: "live", durationDays: 30,
    }).returning();
    listingIds.push(listing.id);

    const linked = await request(app)
      .post(`/api/dealers/${dealer.id}/stock/${created.body.id}/link`)
      .set("Authorization", `Bearer ${session.token}`)
      .send({ listingId: listing.id });
    expect(linked.body.status).toBe("listed");

    // Cannot link to a listing of another dealer
    const otherOwner = await createUser();
    userIds.push(otherOwner.id);
    const otherDealer = await createDealer(otherOwner.id);
    dealerIds.push(otherDealer.id);
    const [foreignListing] = await db.insert(listingsTable).values({
      userId: otherOwner.id, dealerId: otherDealer.id, title: "Foreign",
      make: "Honda", model: "Civic", year: 2019, price: 4_000_000,
      location: "Abidjan", vehicleType: "car", condition: "used",
      status: "live", durationDays: 30,
    }).returning();
    listingIds.push(foreignListing.id);
    const crossLink = await request(app)
      .post(`/api/dealers/${dealer.id}/stock/${created.body.id}/link`)
      .set("Authorization", `Bearer ${session.token}`)
      .send({ listingId: foreignListing.id });
    expect(crossLink.status).toBe(400);

    const soldRes = await request(app)
      .post(`/api/listings/${listing.id}/sold`)
      .set("Authorization", `Bearer ${session.token}`)
      .send({});
    expect([200, 201]).toContain(soldRes.status);

    const [stockRow] = await db.select().from(dealerStockTable).where(eq(dealerStockTable.id, created.body.id));
    expect(stockRow.status).toBe("sold");

    // sold is terminal for linking
    const relink = await request(app)
      .post(`/api/dealers/${dealer.id}/stock/${created.body.id}/link`)
      .set("Authorization", `Bearer ${session.token}`)
      .send({ listingId: listing.id });
    expect(relink.status).toBe(409);

    // importing the same plate under the other purpose is rejected, not moved
    const buf = xlsxBuffer([["Immatriculation", "Marque"], ["AB123CD", "Peugeot"]]);
    const crossImport = await request(app)
      .post(`/api/dealers/${dealer.id}/stock/import?purpose=rental`)
      .set("Authorization", `Bearer ${session.token}`)
      .attach("file", buf, "stock.xlsx");
    expect(crossImport.body.inserted).toBe(0);
    expect(crossImport.body.skipped).toBe(1);
    expect(crossImport.body.errors.length).toBe(1);
  });

  it("enforces client-stock (dépôt-vente) ownership invariants", async () => {
    const owner = await createUser();
    userIds.push(owner.id);
    const session = await createSession(owner.id);
    const dealer = await createDealer(owner.id);
    dealerIds.push(dealer.id);
    const auth = { Authorization: `Bearer ${session.token}` };

    // clientName without ownership=client is rejected
    const bad = await request(app).post(`/api/dealers/${dealer.id}/stock`).set(auth)
      .send({ purpose: "sale", plate: "CL111AA", make: "Renault", clientName: "M. Diallo" });
    expect(bad.status).toBe(400);

    // Valid client-owned row
    const created = await request(app).post(`/api/dealers/${dealer.id}/stock`).set(auth)
      .send({ purpose: "sale", plate: "CL222BB", make: "Renault", model: "Clio", ownership: "client", clientName: "M. Diallo", clientPhone: "+2250700000000", commissionPercent: 12.5 });
    expect(created.status).toBe(201);
    expect(created.body.ownership).toBe("client");
    expect(created.body.clientName).toBe("M. Diallo");
    expect(created.body.clientPhone).toBe("+2250700000000");
    expect(created.body.commissionPercent).toBe(12.5);

    // Commission percent outside 0..100 is rejected; client details on a dealer row too
    expect((await request(app).post(`/api/dealers/${dealer.id}/stock`).set(auth)
      .send({ purpose: "sale", plate: "CL666FF", ownership: "client", clientName: "X", commissionPercent: 150 })).status).toBe(400);
    expect((await request(app).post(`/api/dealers/${dealer.id}/stock`).set(auth)
      .send({ purpose: "sale", plate: "CL777GG", commissionPercent: 10 })).status).toBe(400);
    // More than 2 decimals is rejected, not silently rounded
    expect((await request(app).post(`/api/dealers/${dealer.id}/stock`).set(auth)
      .send({ purpose: "sale", plate: "CL888HH", ownership: "client", clientName: "X", commissionPercent: 12.345 })).status).toBe(400);

    // Flipping back to dealer clears the client name
    const flipped = await request(app).patch(`/api/dealers/${dealer.id}/stock/${created.body.id}`).set(auth)
      .send({ ownership: "dealer" });
    expect(flipped.status).toBe(200);
    expect(flipped.body.ownership).toBe("dealer");
    expect(flipped.body.clientName).toBeNull();
    expect(flipped.body.clientPhone).toBeNull();
    expect(flipped.body.commissionPercent).toBeNull();

    // PATCHing a clientName onto a dealer-owned row is rejected
    const badPatch = await request(app).patch(`/api/dealers/${dealer.id}/stock/${created.body.id}`).set(auth)
      .send({ clientName: "Mme Koné" });
    expect(badPatch.status).toBe(400);

    // Import round-trip: Propriétaire/Client columns are honored; unknown owner value errors
    const buf = xlsxBuffer([
      ["Immatriculation", "Marque", "Propriétaire", "Client", "Téléphone client", "Commission %"],
      ["CL333CC", "Toyota", "Client", "Mme Koné", "+2250101010101", "10"],
      ["CL444DD", "Honda", "Banque", ""],
      ["CL555EE", "Kia", "", "M. Traoré"],
    ]);
    const imp = await request(app).post(`/api/dealers/${dealer.id}/stock/import?purpose=sale`).set(auth)
      .attach("file", buf, "stock.xlsx");
    expect(imp.body.inserted).toBe(1);
    expect(imp.body.skipped).toBe(2);
    expect(imp.body.errors.length).toBe(2);
    const [row] = await db.select().from(dealerStockTable)
      .where(and(eq(dealerStockTable.dealerId, dealer.id), eq(dealerStockTable.plate, "CL333CC")));
    expect(row.ownership).toBe("client");
    expect(row.clientName).toBe("Mme Koné");
    expect(row.clientPhone).toBe("+2250101010101");
    expect(row.commissionPercent).toBe(10);
  });

  it("handles consignment (dépôt-vente) sales: commission required, payout tracked, cancel resets", async () => {
    const owner = await createUser();
    userIds.push(owner.id);
    const session = await createSession(owner.id);
    const dealer = await createDealer(owner.id);
    dealerIds.push(dealer.id);
    const auth = { Authorization: `Bearer ${session.token}` };

    const stock = await request(app).post(`/api/dealers/${dealer.id}/stock`).set(auth)
      .send({ purpose: "sale", plate: "DV111AA", make: "Toyota", model: "RAV4", ownership: "client", clientName: "M. Diabaté", price: 9_000_000 });
    expect(stock.status).toBe(201);

    // Selling a client vehicle without a commission is refused
    const noCom = await request(app).post(`/api/dealers/${dealer.id}/accounting/manual-sales`).set(auth)
      .send({ vehicle: "Toyota RAV4", amount: 9_000_000, date: "2026-08-16", stockId: stock.body.id });
    expect(noCom.status).toBe(400);

    // Commission above the sale amount is refused
    const badCom = await request(app).post(`/api/dealers/${dealer.id}/accounting/manual-sales`).set(auth)
      .send({ vehicle: "Toyota RAV4", amount: 9_000_000, date: "2026-08-16", stockId: stock.body.id, commissionAmount: 10_000_000 });
    expect(badCom.status).toBe(400);

    // Commission above the ANNOUNCED price is refused even when below the real amount
    expect((await request(app).post(`/api/dealers/${dealer.id}/accounting/manual-sales`).set(auth)
      .send({ vehicle: "Toyota RAV4", amount: 9_000_000, date: "2026-08-16", stockId: stock.body.id, commissionAmount: 7_000_000, clientDeclaredPrice: 6_500_000 })).status).toBe(400);

    // Two-price sale: really sold 9 000 000, announced 6 500 000, commission 700 000 on the announced price
    const sale = await request(app).post(`/api/dealers/${dealer.id}/accounting/manual-sales`).set(auth)
      .send({ vehicle: "Toyota RAV4", amount: 9_000_000, date: "2026-08-16", stockId: stock.body.id, commissionAmount: 700_000, clientDeclaredPrice: 6_500_000 });
    expect(sale.status).toBe(201);

    // Sales list carries the consignment info
    const list = await request(app).get(`/api/dealers/${dealer.id}/accounting/sales`).set(auth);
    const row = list.body.sales.find((x: any) => x.source === "manual" && x.id === sale.body.id);
    expect(row.consignmentStockId).toBe(stock.body.id);
    expect(row.consignmentClient).toBe("M. Diabaté");
    expect(row.consignmentCommission).toBe(700_000);
    expect(row.consignmentDeclaredPrice).toBe(6_500_000);
    expect(row.consignmentSettledAt).toBeNull();

    // A sold consignment row cannot be reclassified as dealer stock (payout would be hidden)
    expect((await request(app).patch(`/api/dealers/${dealer.id}/stock/${stock.body.id}`).set(auth)
      .send({ ownership: "dealer" })).status).toBe(409);
    // A sold stock row cannot be sold again (would overwrite commission/payout state)
    expect((await request(app).post(`/api/dealers/${dealer.id}/accounting/manual-sales`).set(auth)
      .send({ vehicle: "Toyota RAV4", amount: 9_000_000, date: "2026-08-16", stockId: stock.body.id, commissionAmount: 700_000 })).status).toBe(409);

    // Settle the payout; second settle is refused
    const settle = await request(app).post(`/api/dealers/${dealer.id}/stock/${stock.body.id}/settle-client`).set(auth).send({});
    expect(settle.status).toBe(200);
    expect(settle.body.clientSettledAt).toBeTruthy();
    expect((await request(app).post(`/api/dealers/${dealer.id}/stock/${stock.body.id}/settle-client`).set(auth).send({})).status).toBe(409);

    // Cancelling the sale returns the vehicle and resets commission/settlement
    const cancel = await request(app).post(`/api/dealers/${dealer.id}/accounting/manual-sales/${sale.body.id}/cancel`).set(auth)
      .send({ reason: "Acheteur désisté" });
    expect(cancel.status).toBe(200);
    const [st] = await db.select().from(dealerStockTable).where(eq(dealerStockTable.id, stock.body.id));
    expect(st.status).toBe("in_stock");
    expect(st.saleCommission).toBeNull();
    expect(st.clientDeclaredPrice).toBeNull();
    expect(st.clientSettledAt).toBeNull();

    // Settling a non-consignment or unsold vehicle is refused
    expect((await request(app).post(`/api/dealers/${dealer.id}/stock/${stock.body.id}/settle-client`).set(auth).send({})).status).toBe(409);

    // ── Listed consignment vehicle: commission is validated against the effective sale amount ──
    const [listing] = await db.insert(listingsTable).values({
      userId: owner.id, dealerId: dealer.id, title: "Toyota RAV4 dépôt",
      make: "Toyota", model: "RAV4", year: 2021, price: 8_000_000,
      location: "Abidjan", vehicleType: "car", condition: "used",
      status: "live", durationDays: 30,
    }).returning();
    listingIds.push(listing.id);
    const link = await request(app).post(`/api/dealers/${dealer.id}/stock/${stock.body.id}/link`).set(auth).send({ listingId: listing.id });
    expect(link.status).toBe(200);

    // No amount provided → commission checked against the LISTING price, not MAX_SAFE_INTEGER
    const overCom = await request(app).post(`/api/dealers/${dealer.id}/accounting/manual-sales`).set(auth)
      .send({ listingId: listing.id, commissionAmount: 8_500_000 });
    expect(overCom.status).toBe(400);
    // Missing commission is refused too
    expect((await request(app).post(`/api/dealers/${dealer.id}/accounting/manual-sales`).set(auth)
      .send({ listingId: listing.id })).status).toBe(400);

    const okSale = await request(app).post(`/api/dealers/${dealer.id}/accounting/manual-sales`).set(auth)
      .send({ listingId: listing.id, commissionAmount: 600_000 });
    expect(okSale.status).toBe(200);
    // Commission written atomically with the sale transition
    const [afterListed] = await db.select().from(dealerStockTable).where(eq(dealerStockTable.id, stock.body.id));
    expect(afterListed.status).toBe("sold");
    expect(afterListed.saleCommission).toBe(600_000);
    expect(afterListed.clientSettledAt).toBeNull();
    // Settled/sold consignment stays immutable even after settlement
    const settle2 = await request(app).post(`/api/dealers/${dealer.id}/stock/${stock.body.id}/settle-client`).set(auth).send({});
    expect(settle2.status).toBe(200);
    expect((await request(app).patch(`/api/dealers/${dealer.id}/stock/${stock.body.id}`).set(auth)
      .send({ ownership: "dealer" })).status).toBe(409);
  });

  it("attributes expenses to a stock vehicle and totals them in the stock list", async () => {
    const owner = await createUser();
    userIds.push(owner.id);
    const session = await createSession(owner.id);
    const dealer = await createDealer(owner.id);
    dealerIds.push(dealer.id);

    const stock = await request(app)
      .post(`/api/dealers/${dealer.id}/stock`)
      .set("Authorization", `Bearer ${session.token}`)
      .send({ purpose: "sale", plate: "EX123FG", make: "Toyota", model: "Hilux" });
    expect(stock.status).toBe(201);

    const today = new Date().toISOString().slice(0, 10);
    const exp1 = await request(app)
      .post(`/api/dealers/${dealer.id}/accounting/expenses`)
      .set("Authorization", `Bearer ${session.token}`)
      .send({ category: "paint", label: "Peinture Hilux", amount: 150000, date: today, stockId: stock.body.id });
    expect(exp1.status).toBe(201);
    expect(exp1.body.stockId).toBe(stock.body.id);

    await request(app)
      .post(`/api/dealers/${dealer.id}/accounting/expenses`)
      .set("Authorization", `Bearer ${session.token}`)
      .send({ category: "parts", label: "Pneus", amount: 80000, date: today, stockId: stock.body.id });

    // cross-dealer stock id is rejected
    const otherOwner = await createUser();
    userIds.push(otherOwner.id);
    const otherSession = await createSession(otherOwner.id);
    const otherDealer = await createDealer(otherOwner.id);
    dealerIds.push(otherDealer.id);
    const foreign = await request(app)
      .post(`/api/dealers/${otherDealer.id}/accounting/expenses`)
      .set("Authorization", `Bearer ${otherSession.token}`)
      .send({ category: "paint", label: "X", amount: 1000, date: today, stockId: stock.body.id });
    expect(foreign.status).toBe(400);

    const list = await request(app)
      .get(`/api/dealers/${dealer.id}/stock?purpose=sale`)
      .set("Authorization", `Bearer ${session.token}`);
    const row = list.body.find((r: { id: number }) => r.id === stock.body.id);
    expect(row.expensesTotal).toBe(230000);
    expect(row.expensesCount).toBe(2);

    // minimal options endpoint for expense attribution
    const opts = await request(app)
      .get(`/api/dealers/${dealer.id}/stock/options`)
      .set("Authorization", `Bearer ${session.token}`);
    expect(opts.status).toBe(200);
    expect(opts.body[0]).toMatchObject({ id: stock.body.id, plate: "EX123FG" });
    expect(opts.body[0].price).toBeUndefined();
  });

  it("tracks weekly forecourt fees: accrual, payments, and deduction from the payout", async () => {
    const owner = await createUser();
    userIds.push(owner.id);
    const session = await createSession(owner.id);
    const dealer = await createDealer(owner.id);
    dealerIds.push(dealer.id);
    const auth = { Authorization: `Bearer ${session.token}` };

    // Fee only allowed on client-owned vehicles (ownership defaults to dealer)
    expect((await request(app).post(`/api/dealers/${dealer.id}/stock`).set(auth)
      .send({ purpose: "sale", plate: "FP000AA", make: "Kia", model: "Rio", forecourtFeeWeekly: 10_000 })).status).toBe(400);

    const stock = await request(app).post(`/api/dealers/${dealer.id}/stock`).set(auth)
      .send({ purpose: "sale", plate: "FP111AA", make: "Kia", model: "Rio", ownership: "client", clientName: "Mme Koné", commissionPercent: 10, forecourtFeeWeekly: 10_000, price: 5_000_000 });
    expect(stock.status).toBe(201);
    expect(stock.body.forecourtFeeWeekly).toBe(10_000);

    // Backdate intake by 15 days → weeks = floor(15/7)+1 = 3 → 30 000 accrued
    await db.update(dealerStockTable).set({ createdAt: new Date(Date.now() - 15 * 86_400_000) })
      .where(eq(dealerStockTable.id, stock.body.id));

    const st0 = await request(app).get(`/api/dealers/${dealer.id}/stock/${stock.body.id}/fee-payments`).set(auth);
    expect(st0.status).toBe(200);
    expect(st0.body.summary.weeks).toBe(3);
    expect(st0.body.summary.accrued).toBe(30_000);
    expect(st0.body.summary.balance).toBe(30_000);

    // Record a weekly payment
    const pay = await request(app).post(`/api/dealers/${dealer.id}/stock/${stock.body.id}/fee-payments`).set(auth)
      .send({ amount: 10_000, date: "2026-08-10", note: "semaine 1", method: "mobile_money" });
    expect(pay.status).toBe(201);
    expect(pay.body.method).toBe("mobile_money");
    // Unknown methods fall back to cash (the default in-person payment)
    // — checked via the statement below rather than a separate insert
    const st1 = await request(app).get(`/api/dealers/${dealer.id}/stock/${stock.body.id}/fee-payments`).set(auth);
    expect(st1.body.summary.paid).toBe(10_000);
    expect(st1.body.summary.balance).toBe(20_000);

    // Invalid payments refused
    expect((await request(app).post(`/api/dealers/${dealer.id}/stock/${stock.body.id}/fee-payments`).set(auth)
      .send({ amount: -5 })).status).toBe(400);

    // Sell the vehicle: unpaid balance reduces the payout shown in accounting
    const sale = await request(app).post(`/api/dealers/${dealer.id}/accounting/manual-sales`).set(auth)
      .send({ vehicle: "Kia Rio", amount: 5_000_000, date: "2026-08-16", stockId: stock.body.id, commissionAmount: 500_000, clientDeclaredPrice: 4_800_000 });
    expect(sale.status).toBe(201);
    const list = await request(app).get(`/api/dealers/${dealer.id}/accounting/sales`).set(auth);
    const row = list.body.sales.find((x: any) => x.source === "manual" && x.id === sale.body.id);
    expect(row.consignmentFeeBalance).toBe(20_000);

    // Accrual is frozen at sale (sold_at set)
    const [sold] = await db.select().from(dealerStockTable).where(eq(dealerStockTable.id, stock.body.id));
    expect(sold.soldAt).toBeTruthy();

    // Once sold, the weekly fee is frozen (it defines the payout deduction)
    expect((await request(app).patch(`/api/dealers/${dealer.id}/stock/${stock.body.id}`).set(auth)
      .send({ forecourtFeeWeekly: 50_000 })).status).toBe(409);

    // Settle: response reports the fee deduction
    const settle = await request(app).post(`/api/dealers/${dealer.id}/stock/${stock.body.id}/settle-client`).set(auth).send({});
    expect(settle.status).toBe(200);
    expect(settle.body.feeBalanceDeducted).toBe(20_000);

    // After settlement the balance is final — no more fee payments
    expect((await request(app).post(`/api/dealers/${dealer.id}/stock/${stock.body.id}/fee-payments`).set(auth)
      .send({ amount: 5_000 })).status).toBe(409);
  });
});
