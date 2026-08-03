/**
 * E2E integration tests for core seller / admin flows.
 *
 * Each test uses the real Express app + real database and cleans up its own
 * fixtures in afterEach so tests are fully isolated.
 *
 * web-push is mocked at the module level so no real network calls are made
 * during the "admin approves → push notification" test.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import crypto from "node:crypto";
import app from "../app.js";
import {
  db,
  listingsTable,
  paymentsTable,
  pushSubscriptionsTable,
  sessionsTable,
  usersTable,
} from "@workspace/db";
import { eq } from "drizzle-orm";

// ─── Mock web-push before any module imports it ─────────────────────────────
// vi.hoisted ensures the spy is created before vi.mock's factory runs (which
// is hoisted to the top of the file by vitest's transform).
const { mockSendNotification } = vi.hoisted(() => ({
  mockSendNotification: vi.fn().mockResolvedValue({ statusCode: 201 }),
}));

vi.mock("web-push", () => ({
  default: {
    setVapidDetails: vi.fn(),
    sendNotification: mockSendNotification,
  },
}));

// ─── Helpers ─────────────────────────────────────────────────────────────────

async function createUser(overrides: {
  phone?: string;
  role?: "user" | "admin";
} = {}) {
  const phone = overrides.phone ?? `+2250${Math.floor(Math.random() * 1e9)}`;
  const [user] = await db
    .insert(usersTable)
    .values({ phone, role: overrides.role ?? "user" })
    .returning();
  return user;
}

async function createSession(userId: number) {
  const token = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const [session] = await db
    .insert(sessionsTable)
    .values({ userId, token, expiresAt })
    .returning();
  return session;
}

/** Creates a minimal listing owned by the given user. */
async function createListing(userId: number, statusOverride: "pending" | "live" = "pending") {
  const [listing] = await db
    .insert(listingsTable)
    .values({
      userId,
      title: "Test Toyota Corolla",
      make: "Toyota",
      model: "Corolla",
      year: 2020,
      price: 5_000_000,
      location: "Abidjan",
      vehicleType: "car",
      condition: "used",
      status: statusOverride,
      durationDays: 30,
    })
    .returning();
  return listing;
}

// ─── Cleanup state (tracked per test) ────────────────────────────────────────

let createdUserIds: number[] = [];
let createdListingIds: number[] = [];
let createdPaymentIds: number[] = [];
let createdSubscriptionIds: number[] = [];

beforeEach(() => {
  createdUserIds = [];
  createdListingIds = [];
  createdPaymentIds = [];
  createdSubscriptionIds = [];
  mockSendNotification.mockClear();
});

afterEach(async () => {
  // Delete in FK-safe order (children before parents)
  for (const id of createdSubscriptionIds) {
    await db.delete(pushSubscriptionsTable).where(eq(pushSubscriptionsTable.id, id));
  }
  for (const id of createdPaymentIds) {
    await db.delete(paymentsTable).where(eq(paymentsTable.id, id));
  }
  for (const id of createdListingIds) {
    await db.delete(listingsTable).where(eq(listingsTable.id, id));
  }
  // Sessions are cascade-deleted with users; deleting users is sufficient.
  for (const id of createdUserIds) {
    await db.delete(usersTable).where(eq(usersTable.id, id));
  }
});

// ─── Tests ───────────────────────────────────────────────────────────────────

describe("Listing edit flow", () => {
  it("resets status to pending and listing appears in admin queue after PATCH", async () => {
    // Arrange — seller user + live listing
    const seller = await createUser();
    createdUserIds.push(seller.id);
    const session = await createSession(seller.id);

    const listing = await createListing(seller.id, "live");
    createdListingIds.push(listing.id);

    expect(listing.status).toBe("live");

    // Act — seller edits the listing title
    const res = await request(app)
      .patch(`/api/listings/${listing.id}`)
      .set("Authorization", `Bearer ${session.token}`)
      .send({ title: "Updated Toyota Corolla" });

    // Assert — route succeeds and status is reset to pending
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("pending");
    expect(res.body.title).toBe("Updated Toyota Corolla");

    // Verify the DB row was actually updated
    const [dbRow] = await db
      .select()
      .from(listingsTable)
      .where(eq(listingsTable.id, listing.id))
      .limit(1);

    expect(dbRow.status).toBe("pending");
    expect(dbRow.title).toBe("Updated Toyota Corolla");

    // Verify the listing now appears in the admin "pending" queue
    const adminUser = await createUser({ role: "admin" });
    createdUserIds.push(adminUser.id);
    const adminSession = await createSession(adminUser.id);

    const adminRes = await request(app)
      .get("/api/admin/listings?status=pending")
      .set("Authorization", `Bearer ${adminSession.token}`);

    expect(adminRes.status).toBe(200);
    const pendingIds = (adminRes.body.items as { id: number }[]).map((l) => l.id);
    expect(pendingIds).toContain(listing.id);
  });
});

describe("Admin approval → push notification flow", () => {
  it("sends a web push notification to the seller when admin approves a listing", async () => {
    // Arrange — seller with a push subscription + pending listing
    const seller = await createUser();
    createdUserIds.push(seller.id);

    const listing = await createListing(seller.id, "pending");
    createdListingIds.push(listing.id);

    // Register a fake web-push subscription for the seller
    const [sub] = await db
      .insert(pushSubscriptionsTable)
      .values({
        userId: seller.id,
        endpoint: `https://fcm.googleapis.com/fcm/send/fake-${seller.id}-${Date.now()}`,
        p256dh: "fakep256dhkey",
        auth: "fakeauthkey",
      })
      .returning();
    createdSubscriptionIds.push(sub.id);

    // Admin user + session
    const adminUser = await createUser({ role: "admin" });
    createdUserIds.push(adminUser.id);
    const adminSession = await createSession(adminUser.id);

    // Act — admin approves the listing
    const res = await request(app)
      .patch(`/api/admin/listings/${listing.id}/status`)
      .set("Authorization", `Bearer ${adminSession.token}`)
      .send({ status: "live" });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("live");

    // The push is fire-and-forget — give the event loop a moment to complete it
    await new Promise((resolve) => setTimeout(resolve, 200));

    // Assert — web-push sendNotification was called with the seller's subscription
    expect(mockSendNotification).toHaveBeenCalledTimes(1);
    const [subArg, payloadArg] = mockSendNotification.mock.calls[0] as [
      { endpoint: string; keys: { p256dh: string; auth: string } },
      string,
    ];
    expect(subArg.endpoint).toBe(sub.endpoint);
    expect(subArg.keys.p256dh).toBe(sub.p256dh);
    expect(subArg.keys.auth).toBe(sub.auth);

    const notification = JSON.parse(payloadArg);
    expect(notification.title).toContain("en ligne");
    expect(notification.body).toContain(listing.title);
  });
});

describe("Boost payment initiation flow (mobile-money)", () => {
  /**
   * This tests POST /payments/mobile-money/initiate — the actual path the
   * marketplace UI calls.  In DEV_MODE (no AGGREGATOR_API_KEY set), the
   * mobileMoney.initiate() helper returns a fake provider reference and a
   * redirect URL pointing to our own /dev-complete endpoint without making
   * any real network calls.
   */
  it("creates a pending payment row and returns a redirect URL when seller initiates a boost", async () => {
    // Arrange — seller with a live listing
    const seller = await createUser();
    createdUserIds.push(seller.id);
    const session = await createSession(seller.id);

    const listing = await createListing(seller.id, "live");
    createdListingIds.push(listing.id);

    // Act — seller initiates a mobile-money sponsored_banner boost
    const res = await request(app)
      .post("/api/payments/mobile-money/initiate")
      .set("Authorization", `Bearer ${session.token}`)
      .send({
        listingId:    listing.id,
        provider:     "wave",
        phone:        "+2250101020304",
        featureType:  "sponsored_banner",
        durationDays: 7,
        returnUrl:    "https://automoto.ci/account?boost_pending=1",
      });

    // Assert — route succeeds and returns expected shape
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty("paymentId");
    expect(res.body).toHaveProperty("externalRef");
    expect(res.body).toHaveProperty("redirectUrl");

    // DEV_MODE: redirect URL points to our own dev-complete endpoint
    expect(res.body.redirectUrl).toContain("/dev-complete/");

    createdPaymentIds.push(res.body.paymentId);

    // Verify the DB row has the correct fields
    const [dbRow] = await db
      .select()
      .from(paymentsTable)
      .where(eq(paymentsTable.id, res.body.paymentId))
      .limit(1);

    expect(dbRow).toBeDefined();
    expect(dbRow.status).toBe("pending");
    expect(dbRow.type).toBe("sponsored_banner");
    expect(dbRow.amount).toBe(25_000);        // server-computed price for 7-day sponsored_banner
    expect(dbRow.userId).toBe(seller.id);
    expect(dbRow.listingId).toBe(listing.id);
    expect(dbRow.provider).toBe("wave");
    expect(dbRow.payerPhone).toBe("+2250101020304");
    // Server stores durationDays in `reference` for the webhook to read back
    expect(dbRow.reference).toBe("7");
    // Provider token persisted after initiate() call
    expect(dbRow.externalRef).toBe(res.body.externalRef);
  });

  it("rejects a boost initiation for a non-live listing with 400 — no payment row created", async () => {
    const seller = await createUser();
    createdUserIds.push(seller.id);
    const session = await createSession(seller.id);

    // Pending listing — cannot be boosted
    const listing = await createListing(seller.id, "pending");
    createdListingIds.push(listing.id);

    const res = await request(app)
      .post("/api/payments/mobile-money/initiate")
      .set("Authorization", `Bearer ${session.token}`)
      .send({
        listingId:    listing.id,
        provider:     "wave",
        phone:        "+2250101020304",
        featureType:  "sponsored_banner",
        durationDays: 7,
      });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/live/i);

    // Verify no payment row was inserted for this listing
    const payments = await db
      .select()
      .from(paymentsTable)
      .where(eq(paymentsTable.listingId, listing.id));
    expect(payments).toHaveLength(0);
  });

  it("rejects an invalid durationDays for a boost", async () => {
    const seller = await createUser();
    createdUserIds.push(seller.id);
    const session = await createSession(seller.id);

    const listing = await createListing(seller.id, "live");
    createdListingIds.push(listing.id);

    const res = await request(app)
      .post("/api/payments/mobile-money/initiate")
      .set("Authorization", `Bearer ${session.token}`)
      .send({
        listingId:    listing.id,
        provider:     "wave",
        phone:        "+2250101020304",
        featureType:  "sponsored_banner",
        durationDays: 999,           // not in [7, 15, 30]
      });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/durationDays/i);
  });
});

describe("Fuel type filter", () => {
  it("returns only listings matching the requested fuelType", async () => {
    const seller = await createUser();
    createdUserIds.push(seller.id);

    // Two live listings — one diesel, one essence
    const [diesel] = await db
      .insert(listingsTable)
      .values({
        userId: seller.id,
        title: "Diesel Car",
        make: "Peugeot",
        model: "308",
        year: 2019,
        price: 4_500_000,
        location: "Dakar",
        vehicleType: "car",
        condition: "used",
        fuelType: "diesel",
        status: "live",
        durationDays: 30,
      })
      .returning();
    createdListingIds.push(diesel.id);

    const [essence] = await db
      .insert(listingsTable)
      .values({
        userId: seller.id,
        title: "Essence Car",
        make: "Toyota",
        model: "Yaris",
        year: 2021,
        price: 3_800_000,
        location: "Dakar",
        vehicleType: "car",
        condition: "used",
        fuelType: "essence",
        status: "live",
        durationDays: 30,
      })
      .returning();
    createdListingIds.push(essence.id);

    // Filter by diesel — should return only the diesel listing
    const res = await request(app).get("/api/listings?fuelType=diesel");
    expect(res.status).toBe(200);

    const ids = (res.body.items as { id: number }[]).map((l) => l.id);
    expect(ids).toContain(diesel.id);
    expect(ids).not.toContain(essence.id);

    // Filter by essence — should return only the essence listing
    const res2 = await request(app).get("/api/listings?fuelType=essence");
    expect(res2.status).toBe(200);

    const ids2 = (res2.body.items as { id: number }[]).map((l) => l.id);
    expect(ids2).toContain(essence.id);
    expect(ids2).not.toContain(diesel.id);
  });
});
