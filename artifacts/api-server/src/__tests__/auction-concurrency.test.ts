/**
 * Concurrency tests for the auction engine.
 *
 * Verifies the conditional-update guards added to bid placement and auction
 * closure: two last-second bidders or a duplicated scheduler run must never
 * corrupt the result (wrong winner, duplicate notifications, duplicate
 * auto-opened conversation messages).
 *
 * Uses the real Express app + real database; fixtures are cleaned up after
 * each test.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import crypto from "node:crypto";
import app from "../app.js";
import {
  db,
  auctionsTable,
  blocksTable,
  dealersTable,
  auctionBidsTable,
  conversationsTable,
  listingsTable,
  messagesTable,
  notificationsTable,
  sessionsTable,
  usersTable,
} from "@workspace/db";
import { eq, and, inArray } from "@workspace/db";
import { closeAuction } from "../lib/auctionScheduler.js";

vi.mock("web-push", () => ({
  default: { setVapidDetails: vi.fn(), sendNotification: vi.fn().mockResolvedValue({ statusCode: 201 }) },
}));
vi.mock("../lib/twilio.js", () => ({
  sendWhatsAppOtp: vi.fn().mockResolvedValue(undefined),
  sendSms: vi.fn().mockResolvedValue(undefined),
  generateOtp: vi.fn().mockReturnValue("123456"),
}));

// ─── Fixtures ────────────────────────────────────────────────────────────────

let sellerId: number;
let bidderAId: number;
let bidderBId: number;
let listingId: number;
let auctionId: number;
let tokenA: string;
let tokenB: string;

async function createUser(name: string): Promise<{ id: number; token: string }> {
  const phone = `+225TEST${crypto.randomUUID().slice(0, 12)}`;
  const [u] = await db.insert(usersTable).values({ phone, name }).returning({ id: usersTable.id });
  const token = crypto.randomUUID();
  await db.insert(sessionsTable).values({
    userId: u!.id,
    token,
    expiresAt: new Date(Date.now() + 3600_000),
  });
  return { id: u!.id, token };
}

beforeEach(async () => {
  const seller = await createUser("Test Seller");
  const a = await createUser("Bidder A");
  const b = await createUser("Bidder B");
  sellerId = seller.id;
  bidderAId = a.id;
  bidderBId = b.id;
  tokenA = a.token;
  tokenB = b.token;

  const [listing] = await db.insert(listingsTable).values({
    userId: sellerId,
    title: "Concurrency Test Car",
    make: "Test",
    model: "Racer",
    year: 2020,
    price: 10_000_000,
    status: "live",
    images: [],
    location: "Abidjan",
    vehicleType: "car",
    condition: "used",
    fuelType: "essence",
    transmission: "automatique",
    description: "Test fixture",
  } as any).returning({ id: listingsTable.id });
  listingId = listing!.id;

  const [auction] = await db.insert(auctionsTable).values({
    listingId,
    sellerId,
    startingBid: 1_000_000,
    reservePrice: null,
    incrementMin: 50_000,
    startsAt: new Date(Date.now() - 3600_000),
    endsAt: new Date(Date.now() + 3600_000),
    status: "live",
  }).returning({ id: auctionsTable.id });
  auctionId = auction!.id;
});

afterEach(async () => {
  const convIds = (await db.select({ id: conversationsTable.id }).from(conversationsTable)
    .where(eq(conversationsTable.listingId, listingId))).map(r => r.id);
  if (convIds.length) {
    await db.delete(messagesTable).where(inArray(messagesTable.conversationId, convIds));
    await db.delete(conversationsTable).where(inArray(conversationsTable.id, convIds));
  }
  await db.delete(auctionBidsTable).where(eq(auctionBidsTable.auctionId, auctionId));
  await db.delete(auctionsTable).where(eq(auctionsTable.id, auctionId));
  await db.delete(listingsTable).where(eq(listingsTable.id, listingId));
  await db.delete(notificationsTable).where(inArray(notificationsTable.userId, [sellerId, bidderAId, bidderBId]));
  await db.delete(sessionsTable).where(inArray(sessionsTable.userId, [sellerId, bidderAId, bidderBId]));
  await db.delete(usersTable).where(inArray(usersTable.id, [sellerId, bidderAId, bidderBId]));
});

function bid(token: string, amount: number) {
  return request(app)
    .post(`/api/auctions/${auctionId}/bid`)
    .set("Authorization", `Bearer ${token}`)
    .send({ amount });
}

async function getAuctionRow() {
  const [row] = await db.select().from(auctionsTable).where(eq(auctionsTable.id, auctionId)).limit(1);
  return row!;
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe("concurrent bidding", () => {
  it("two simultaneous bids at the same stale price: exactly one wins, the other gets 409", async () => {
    const [r1, r2] = await Promise.all([bid(tokenA, 1_200_000), bid(tokenB, 1_200_000)]);
    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([201, 409]);

    const row = await getAuctionRow();
    expect(row.currentBid).toBe(1_200_000);
    const winnerOfRace = r1.status === 201 ? bidderAId : bidderBId;
    expect(row.currentBidderId).toBe(winnerOfRace);

    // Exactly one bid row recorded
    const bids = await db.select().from(auctionBidsTable).where(eq(auctionBidsTable.auctionId, auctionId));
    expect(bids.length).toBe(1);
  });

  it("rejects a bid after endsAt even while status is still 'live'", async () => {
    await db.update(auctionsTable)
      .set({ endsAt: new Date(Date.now() - 1000) })
      .where(eq(auctionsTable.id, auctionId));

    const res = await bid(tokenA, 1_200_000);
    expect([400, 409]).toContain(res.status);

    const row = await getAuctionRow();
    expect(row.currentBid).toBeNull();
    expect(row.currentBidderId).toBeNull();
  });
});

describe("concurrent closure", () => {
  it("duplicate closeAuction runs produce exactly one closure, one winner conversation message, one winner notification", async () => {
    // Place a real bid, then expire the auction
    const res = await bid(tokenA, 1_500_000);
    expect(res.status).toBe(201);
    await db.update(auctionsTable)
      .set({ endsAt: new Date(Date.now() - 1000) })
      .where(eq(auctionsTable.id, auctionId));

    const snapshot = await getAuctionRow();
    const arg = {
      id: snapshot.id,
      listingId: snapshot.listingId,
      sellerId: snapshot.sellerId,
      currentBid: snapshot.currentBid,
      currentBidderId: snapshot.currentBidderId,
      reservePrice: snapshot.reservePrice,
    };

    // Simulate two scheduler instances closing the same auction concurrently
    await Promise.all([closeAuction({ ...arg }), closeAuction({ ...arg })]);

    const row = await getAuctionRow();
    expect(row.status).toBe("ended");
    expect(row.winnerId).toBe(bidderAId);

    // Exactly ONE auto-opened conversation with ONE intro message
    const convs = await db.select().from(conversationsTable)
      .where(and(eq(conversationsTable.listingId, listingId), eq(conversationsTable.buyerId, bidderAId)));
    expect(convs.length).toBe(1);
    const msgs = await db.select().from(messagesTable).where(eq(messagesTable.conversationId, convs[0]!.id));
    expect(msgs.length).toBe(1);
    expect(msgs[0]!.senderId).toBe(sellerId);

    // Exactly ONE win notification for the bidder
    const notifs = await db.select().from(notificationsTable)
      .where(eq(notificationsTable.userId, bidderAId));
    const winNotifs = notifs.filter(n => (n.url ?? "").includes(`/encheres/${auctionId}`));
    expect(winNotifs.length).toBe(1);
  });

  it("a bid concurrent with closure can never desync winner from final price", async () => {
    // First bid so the auction has a bidder, then expire it
    await bid(tokenA, 1_500_000);
    await db.update(auctionsTable)
      .set({ endsAt: new Date(Date.now() - 1000) })
      .where(eq(auctionsTable.id, auctionId));

    const snapshot = await getAuctionRow();
    const arg = {
      id: snapshot.id,
      listingId: snapshot.listingId,
      sellerId: snapshot.sellerId,
      currentBid: snapshot.currentBid,
      currentBidderId: snapshot.currentBidderId,
      reservePrice: snapshot.reservePrice,
    };

    // Closure races with a late bid from B (which must be rejected)
    const [, lateBid] = await Promise.all([closeAuction(arg), bid(tokenB, 1_600_000)]);
    expect([400, 409]).toContain(lateBid.status);

    const row = await getAuctionRow();
    expect(row.status).toBe("ended");
    // Winner must match the committed final state, not the late bid
    expect(row.winnerId).toBe(bidderAId);
    expect(row.currentBid).toBe(1_500_000);
    expect(row.currentBidderId).toBe(bidderAId);
  });
});


// ─── Dealer messagerie + relaunch endpoint tests ─────────────────────────────

describe("dealer pro-space endpoints", () => {
  let dealerId: number;
  let sellerToken: string;
  let strangerToken: string;
  let convId: number;

  beforeEach(async () => {
    // seller from outer fixture owns an approved dealership; listing becomes a dealer listing
    const [sellerSession] = await db.select().from(sessionsTable).where(eq(sessionsTable.userId, sellerId)).limit(1);
    sellerToken = sellerSession!.token;
    const stranger = await createUser("Stranger");
    strangerToken = stranger.token;

    const [dealer] = await db.insert(dealersTable).values({
      userId: sellerId,
      name: "Test Dealer",
      status: "approved",
      city: "Abidjan",
    } as any).returning({ id: dealersTable.id });
    dealerId = dealer!.id;
    await db.update(listingsTable).set({ dealerId }).where(eq(listingsTable.id, listingId));

    const [conv] = await db.insert(conversationsTable).values({
      listingId, buyerId: bidderAId, sellerId,
    }).returning({ id: conversationsTable.id });
    convId = conv!.id;
    await db.insert(messagesTable).values({ conversationId: convId, senderId: bidderAId, body: "Question?" });
  });

  afterEach(async () => {
    await db.delete(blocksTable).where(eq(blocksTable.blockerId, bidderAId));
    await db.delete(dealersTable).where(eq(dealersTable.id, dealerId));
    // stranger user cleanup (outer afterEach handles the main three)
    const strangers = await db.select({ id: usersTable.id }).from(usersTable).where(eq(usersTable.name, "Stranger"));
    const ids = strangers.map(r => r.id);
    if (ids.length) {
      await db.delete(sessionsTable).where(inArray(sessionsTable.userId, ids));
      await db.delete(usersTable).where(inArray(usersTable.id, ids));
    }
  });

  it("denies dealer conversations access to users outside the dealership", async () => {
    const res = await request(app)
      .get(`/api/dealers/${dealerId}/conversations`)
      .set("Authorization", `Bearer ${strangerToken}`);
    expect(res.status).toBe(403);
  });

  it("a dealer reply notifies the buyer in-app", async () => {
    const res = await request(app)
      .post(`/api/dealers/${dealerId}/conversations/${convId}/messages`)
      .set("Authorization", `Bearer ${sellerToken}`)
      .send({ body: "Réponse de la concession" });
    expect(res.status).toBe(201);
    expect(res.body.senderId).toBe(sellerId);

    const notifs = await db.select().from(notificationsTable)
      .where(eq(notificationsTable.userId, bidderAId));
    expect(notifs.some(n => (n.url ?? "").includes(`/messages/${convId}`))).toBe(true);
  });

  it("refuses a dealer reply when the buyer has blocked the seller", async () => {
    await db.insert(blocksTable).values({ blockerId: bidderAId, blockedId: sellerId });
    const res = await request(app)
      .post(`/api/dealers/${dealerId}/conversations/${convId}/messages`)
      .set("Authorization", `Bearer ${sellerToken}`)
      .send({ body: "Devrait être bloqué" });
    expect(res.status).toBe(403);
  });

  it("simultaneous relaunches create exactly one new auction", async () => {
    // End the fixture auction without a winner
    await db.update(auctionsTable)
      .set({ status: "ended", endsAt: new Date(Date.now() - 1000), winnerId: null })
      .where(eq(auctionsTable.id, auctionId));

    const go = () => request(app)
      .post(`/api/dealers/${dealerId}/auctions/${auctionId}/relaunch`)
      .set("Authorization", `Bearer ${sellerToken}`);
    const [r1, r2] = await Promise.all([go(), go()]);
    expect([r1.status, r2.status].sort()).toEqual([201, 409]);

    const liveAuctions = await db.select().from(auctionsTable)
      .where(and(eq(auctionsTable.listingId, listingId), eq(auctionsTable.status, "live")));
    expect(liveAuctions.length).toBe(1);
    // cleanup the relaunched auction so outer afterEach can delete the listing
    await db.delete(auctionBidsTable).where(inArray(auctionBidsTable.auctionId, liveAuctions.map(a => a.id)));
    await db.delete(auctionsTable).where(inArray(auctionsTable.id, liveAuctions.map(a => a.id)));
  });
});
