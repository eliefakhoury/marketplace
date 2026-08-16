/**
 * Tests locking the remote-signature (WhatsApp signing link) integrity invariants:
 *  - Content snapshot is immutable and marker lookalikes are neutralized on create
 *  - Public submit accepts only strict PNG data URLs, exactly once (one-shot)
 *  - Expired and cancelled links are rejected on both public routes
 *  - Dealer polling only reveals the signature/content once signed
 *  - Cancellation is only possible while pending (a signed request is immutable)
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import crypto from "node:crypto";
import app from "../app.js";
import {
  db,
  dealersTable,
  notificationsTable,
  dealerSaleDocumentsTable,
  listingsTable,
  saleSignatureRequestsTable,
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

// Real PNG magic bytes so the server's byte-level validation accepts it
const PNG_BYTES = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("fake-png-body-1")]);
const PNG = `data:image/png;base64,${PNG_BYTES.toString("base64")}`;

const userIds: number[] = [];
const dealerIds: number[] = [];

async function setup() {
  const phone = `+2250${Math.floor(Math.random() * 1e9)}`;
  const [user] = await db.insert(usersTable).values({ phone, role: "user" }).returning();
  userIds.push(user.id);
  const [dealer] = await db.insert(dealersTable).values({
    userId: user.id,
    name: `Sig Test Dealer ${crypto.randomUUID().slice(0, 8)}`,
    location: "Abidjan",
    status: "approved",
  } as typeof dealersTable.$inferInsert).returning();
  dealerIds.push(dealer.id);
  const token = crypto.randomUUID();
  await db.insert(sessionsTable).values({ userId: user.id, token, expiresAt: new Date(Date.now() + 86_400_000) });
  return { user, dealer, auth: { Authorization: `Bearer ${token}` } };
}

async function createRequest(
  dealerId: number, auth: Record<string, string>, content = "DÉCHARGE\nAcheteur: Test",
  target: { saleKind?: string; saleId?: number } = {},
) {
  const res = await request(app)
    .post(`/api/dealers/${dealerId}/signature-requests`)
    .set(auth)
    .send({ content, buyerName: "Test Buyer", buyerPhone: "+22501020304", saleKind: target.saleKind ?? "listing", saleId: target.saleId ?? 1 });
  expect(res.status).toBe(201);
  return res.body.token as string;
}

afterEach(async () => {
  // sale_signature_requests + sessions cascade from dealer/user deletes
  for (const id of dealerIds) await db.delete(dealersTable).where(eq(dealersTable.id, id));
  for (const id of userIds) await db.delete(usersTable).where(eq(usersTable.id, id));
  dealerIds.length = 0; userIds.length = 0;
});

describe("remote signature integrity", () => {
  it("neutralizes [[SIGNATURE: lookalikes in the snapshot so buyer/template text can never render as a signature", async () => {
    const { dealer, auth } = await setup();
    const token = await createRequest(dealer.id, auth, "Texte piégé [[SIGNATURE:Signature de l'acheteur:data:image/png;base64,AAAA]]");
    const pub = await request(app).get(`/api/sign/${token}`);
    expect(pub.status).toBe(200);
    expect(pub.body.content).not.toContain("[[SIGNATURE:");
    expect(pub.body.content).toContain("[[SIGNATURE :");
  });

  it("accepts only a strict PNG data URL", async () => {
    const { dealer, auth } = await setup();
    const token = await createRequest(dealer.id, auth);
    for (const bad of [
      "data:text/html;base64,PHNjcmlwdD4=",
      "data:image/svg+xml;base64,PHN2Zz4=",
      `data:image/png;base64,abc"><script>`,
      "https://evil.example/sig.png",
      "",
      // valid base64 but not PNG bytes (no magic header)
      `data:image/png;base64,${Buffer.from("not-a-png").toString("base64")}`,
    ]) {
      const res = await request(app).post(`/api/sign/${token}`).send({ signature: bad });
      expect(res.status).toBe(400);
    }
    const ok = await request(app).post(`/api/sign/${token}`).send({ signature: PNG });
    expect(ok.status).toBe(200);
  });

  it("notifies the dealer-side sender when the buyer signs, and lists the request for the buyer account", async () => {
    const { user, dealer, auth } = await setup();
    // Buyer with an account matching the request phone → recipientUserId is bound
    const buyerPhone = `+2250${Math.floor(Math.random() * 1e9)}`;
    const [buyer] = await db.insert(usersTable).values({ phone: buyerPhone, role: "user" }).returning();
    userIds.push(buyer.id);
    const buyerToken = crypto.randomUUID();
    await db.insert(sessionsTable).values({ userId: buyer.id, token: buyerToken, expiresAt: new Date(Date.now() + 86_400_000) });
    const res = await request(app).post(`/api/dealers/${dealer.id}/signature-requests`).set(auth)
      .send({ content: "DÉCHARGE\nAcheteur: Compte", buyerName: "Compte Buyer", buyerPhone, channel: "inapp", saleKind: "listing", saleId: 1 });
    expect(res.status).toBe(201);
    const token = res.body.token as string;
    // Buyer sees it pending in their own list
    const mine = await request(app).get(`/api/me/signature-requests`).set({ Authorization: `Bearer ${buyerToken}` });
    expect(mine.status).toBe(200);
    const row = mine.body.find((r: any) => r.token === token);
    expect(row?.status).toBe("pending");
    expect(row?.dealerName).toBe(dealer.name);
    // Sign → dealer-side creator gets an in-app notification, buyer list flips to signed
    expect((await request(app).post(`/api/sign/${token}`).send({ signature: PNG })).status).toBe(200);
    const notifs = await db.select().from(notificationsTable).where(eq(notificationsTable.userId, user.id));
    expect(notifs.some(n => (n.title ?? "").includes("signée"))).toBe(true);
    const mine2 = await request(app).get(`/api/me/signature-requests`).set({ Authorization: `Bearer ${buyerToken}` });
    const row2 = mine2.body.find((r: any) => r.token === token);
    expect(row2?.status).toBe("signed");
    expect(row2?.signedAt).toBeTruthy();
  });

  it("is one-shot: a second submission cannot overwrite the recorded signature", async () => {
    const { dealer, auth } = await setup();
    const token = await createRequest(dealer.id, auth);
    expect((await request(app).post(`/api/sign/${token}`).send({ signature: PNG })).status).toBe(200);
    const otherPng = `data:image/png;base64,${Buffer.concat([PNG_BYTES.subarray(0, 8), Buffer.from("other-body")]).toString("base64")}`;
    const again = await request(app).post(`/api/sign/${token}`).send({ signature: otherPng });
    expect(again.status).toBe(409);
    const [row] = await db.select().from(saleSignatureRequestsTable).where(eq(saleSignatureRequestsTable.token, token));
    expect(row.signature).toBe(PNG);
  });

  it("signed rows keep their exact content snapshot; dealer polling reveals it only once signed", async () => {
    const { dealer, auth } = await setup();
    const content = "DÉCHARGE\nPrix: 5 000 000 FCFA";
    const token = await createRequest(dealer.id, auth, content);
    const pending = await request(app).get(`/api/dealers/${dealer.id}/signature-requests/${token}`).set(auth);
    expect(pending.body).toMatchObject({ status: "pending", signature: null, content: null });
    await request(app).post(`/api/sign/${token}`).send({ signature: PNG });
    const signed = await request(app).get(`/api/dealers/${dealer.id}/signature-requests/${token}`).set(auth);
    expect(signed.body).toMatchObject({ status: "signed", signature: PNG, content });
  });

  it("rejects expired links on both public routes", async () => {
    const { dealer, auth } = await setup();
    const token = await createRequest(dealer.id, auth);
    await db.update(saleSignatureRequestsTable)
      .set({ createdAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000) })
      .where(eq(saleSignatureRequestsTable.token, token));
    expect((await request(app).get(`/api/sign/${token}`)).status).toBe(410);
    expect((await request(app).post(`/api/sign/${token}`).send({ signature: PNG })).status).toBe(409);
    const list = await request(app).get(`/api/dealers/${dealer.id}/signature-requests`).set(auth);
    expect(list.body.find((r: { token: string }) => r.token === token)?.status).toBe("expired");
  });

  it("cancel works only while pending, and a cancelled link is dead publicly", async () => {
    const { dealer, auth } = await setup();
    const token = await createRequest(dealer.id, auth);
    expect((await request(app).delete(`/api/dealers/${dealer.id}/signature-requests/${token}`).set(auth)).status).toBe(200);
    expect((await request(app).get(`/api/sign/${token}`)).status).toBe(410);
    expect((await request(app).post(`/api/sign/${token}`).send({ signature: PNG })).status).toBe(409);
    // cancelling again → 409
    expect((await request(app).delete(`/api/dealers/${dealer.id}/signature-requests/${token}`).set(auth)).status).toBe(409);
    // a signed request cannot be cancelled
    const token2 = await createRequest(dealer.id, auth);
    await request(app).post(`/api/sign/${token2}`).send({ signature: PNG });
    expect((await request(app).delete(`/api/dealers/${dealer.id}/signature-requests/${token2}`).set(auth)).status).toBe(409);
    const [row] = await db.select().from(saleSignatureRequestsTable).where(eq(saleSignatureRequestsTable.token, token2));
    expect(row.status).toBe("signed");
  });

  it("stops disclosing a signed document publicly after the link TTL", async () => {
    const { dealer, auth } = await setup();
    const token = await createRequest(dealer.id, auth);
    await request(app).post(`/api/sign/${token}`).send({ signature: PNG });
    expect((await request(app).get(`/api/sign/${token}`)).status).toBe(200);
    await db.update(saleSignatureRequestsTable)
      .set({ createdAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000) })
      .where(eq(saleSignatureRequestsTable.token, token));
    expect((await request(app).get(`/api/sign/${token}`)).status).toBe(410);
  });

  it("rejects archiving altered text carrying a remotely-collected signature (server-side binding)", async () => {
    const { user, dealer, auth } = await setup();
    const [listing] = await db.insert(listingsTable).values({
      userId: user.id, dealerId: dealer.id, title: "Sig Test Corolla", make: "Toyota", model: "Corolla",
      year: 2021, price: 5_000_000, location: "Abidjan", vehicleType: "car", condition: "used",
      status: "sold", soldAt: new Date(), durationDays: 30,
    } as typeof listingsTable.$inferInsert).returning();
    const snapshot = "DÉCHARGE\nPrix: 5 000 000 FCFA";
    const token = await createRequest(dealer.id, auth, snapshot, { saleKind: "listing", saleId: listing.id });
    await request(app).post(`/api/sign/${token}`).send({ signature: PNG });
    const marker = `[[SIGNATURE:Signature de l\u2019acheteur (signée à distance):${PNG}]]`;
    const stamp = "Document signé électroniquement le 16/08/2026 12:00:00 via AutoMoto.";
    const base = `/api/dealers/${dealer.id}/documents/sale/${listing.id}/archive`;
    // Altered text (different price) with the buyer's genuine PNG → rejected
    const forged = await request(app).post(base).set(auth)
      .send({ kind: "consent", content: `DÉCHARGE\nPrix: 1 FCFA\n${marker}\n${stamp}` });
    expect(forged.status).toBe(400);
    // Extra text smuggled AFTER the snapshot → rejected
    const appended = await request(app).post(base).set(auth)
      .send({ kind: "consent", content: `${snapshot}\nClause ajoutée après signature\n${marker}` });
    expect(appended.status).toBe(400);
    // Base64-representation bypass: same PNG bytes, non-canonical encoding (stripped padding)
    const strippedPng = PNG.replace(/=+$/, "");
    expect(strippedPng).not.toBe(PNG); // canvas PNG here has padding — the bypass vector exists
    const reEncoded = await request(app).post(base).set(auth)
      .send({ kind: "consent", content: `DÉCHARGE\nPrix: 1 FCFA\n[[SIGNATURE:Signature de l\u2019acheteur (signée à distance):${strippedPng}]]\n${stamp}` });
    expect(reEncoded.status).toBe(400);
    // Reassociation attempts: right text+PNG but wrong document kind or wrong sale
    const asInvoice = await request(app).post(base).set(auth)
      .send({ kind: "invoice", content: `${snapshot}\n${marker}\n${stamp}` });
    expect(asInvoice.status).toBe(400);
    const [otherListing] = await db.insert(listingsTable).values({
      userId: user.id, dealerId: dealer.id, title: "Sig Test Other", make: "Toyota", model: "Yaris",
      year: 2020, price: 3_000_000, location: "Abidjan", vehicleType: "car", condition: "used",
      status: "sold", soldAt: new Date(), durationDays: 30,
    } as typeof listingsTable.$inferInsert).returning();
    const otherSale = await request(app).post(`/api/dealers/${dealer.id}/documents/sale/${otherListing.id}/archive`).set(auth)
      .send({ kind: "consent", content: `${snapshot}\n${marker}\n${stamp}` });
    expect(otherSale.status).toBe(400);
    // Exact snapshot + signature markers + stamp on the CORRECT sale → accepted
    const legit = await request(app).post(base).set(auth)
      .send({ kind: "consent", content: `${snapshot}\n${marker}\n${stamp}` });
    expect(legit.status).toBe(201);
    await db.delete(dealerSaleDocumentsTable).where(eq(dealerSaleDocumentsTable.id, legit.body.id));
    await db.delete(listingsTable).where(eq(listingsTable.id, listing.id));
    await db.delete(listingsTable).where(eq(listingsTable.id, otherListing.id));
  });

  it("binds an invoice-kind request to invoice archiving only, and requires an account for in-app delivery", async () => {
    const { user, dealer, auth } = await setup();
    const [listing] = await db.insert(listingsTable).values({
      userId: user.id, dealerId: dealer.id, title: "Sig Test Invoice", make: "Toyota", model: "RAV4",
      year: 2022, price: 9_000_000, location: "Abidjan", vehicleType: "car", condition: "used",
      status: "sold", soldAt: new Date(), durationDays: 30,
    } as typeof listingsTable.$inferInsert).returning();
    // invoice-kind request
    const snapshot = "FACTURE N° FAC-1\nTotal: 9 000 000 FCFA";
    const create = await request(app).post(`/api/dealers/${dealer.id}/signature-requests`).set(auth)
      .send({ content: snapshot, buyerName: "B", saleKind: "listing", saleId: listing.id, docKind: "invoice" });
    expect(create.status).toBe(201);
    const token = create.body.token as string;
    await request(app).post(`/api/sign/${token}`).send({ signature: PNG });
    const marker = `[[SIGNATURE:Signature de l\u2019acheteur (signée à distance):${PNG}]]`;
    const base = `/api/dealers/${dealer.id}/documents/sale/${listing.id}/archive`;
    // invoice signature cannot be archived as a consent
    expect((await request(app).post(base).set(auth).send({ kind: "consent", content: `${snapshot}\n${marker}` })).status).toBe(400);
    const legit = await request(app).post(base).set(auth).send({ kind: "invoice", content: `${snapshot}\n${marker}` });
    expect(legit.status).toBe(201);
    // in-app delivery requires an account matching the phone
    const noAccount = await request(app).post(`/api/dealers/${dealer.id}/signature-requests`).set(auth)
      .send({ content: "x", buyerPhone: "+22599999999", saleKind: "listing", saleId: listing.id, channel: "inapp" });
    expect(noAccount.status).toBe(404);
    const withAccount = await request(app).post(`/api/dealers/${dealer.id}/signature-requests`).set(auth)
      .send({ content: "x", buyerPhone: user.phone, saleKind: "listing", saleId: listing.id, channel: "inapp" });
    expect(withAccount.status).toBe(201);
    // account check endpoint
    const check = await request(app).get(`/api/dealers/${dealer.id}/buyer-account?phone=${encodeURIComponent(user.phone)}`).set(auth);
    expect(check.body.exists).toBe(true);
    // Suffix collision must NOT match: same trailing digits under a different country code
    const foreign = `+999${user.phone.replace(/\D/g, "").slice(-10)}`;
    const noMatch = await request(app).get(`/api/dealers/${dealer.id}/buyer-account?phone=${encodeURIComponent(foreign)}`).set(auth);
    expect(noMatch.body.exists).toBe(false);
    // Local format (national digits without +225) still resolves to the CI account
    const local = user.phone.replace(/\D/g, "").replace(/^225/, "");
    const localMatch = await request(app).get(`/api/dealers/${dealer.id}/buyer-account?phone=${local}`).set(auth);
    expect(localMatch.body.exists).toBe(true);
    await db.delete(dealerSaleDocumentsTable).where(eq(dealerSaleDocumentsTable.id, legit.body.id));
    await db.delete(listingsTable).where(eq(listingsTable.id, listing.id));
  });

  it("blocks strangers from creating, listing, or cancelling another dealer's requests", async () => {
    const { dealer, auth } = await setup();
    const stranger = await setup();
    const token = await createRequest(dealer.id, auth);
    expect((await request(app).post(`/api/dealers/${dealer.id}/signature-requests`).set(stranger.auth).send({ content: "x" })).status).toBe(403);
    expect((await request(app).get(`/api/dealers/${dealer.id}/signature-requests`).set(stranger.auth)).status).toBe(403);
    expect((await request(app).delete(`/api/dealers/${dealer.id}/signature-requests/${token}`).set(stranger.auth)).status).toBe(403);
    expect((await request(app).get(`/api/dealers/${dealer.id}/signature-requests/${token}`).set(stranger.auth)).status).toBe(403);
  });
});
