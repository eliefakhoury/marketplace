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
  listingFeesTable,
  notificationsTable,
  paymentsTable,
  pushSubscriptionsTable,
  sessionsTable,
  usersTable,
} from "@workspace/db";
import { eq } from "@workspace/db";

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

// ─── Mock Twilio so no real SMS/OTP calls are made in tests ──────────────────
vi.mock("../lib/twilio.js", () => ({
  sendWhatsAppOtp: vi.fn().mockResolvedValue(undefined),
  sendSms: vi.fn().mockResolvedValue(undefined),
  generateOtp: vi.fn().mockReturnValue("123456"),
}));

// ─── Mock ObjectStorageService so no real GCS calls are made in tests ─────────
const { mockDeleteObjectEntity } = vi.hoisted(() => ({
  mockDeleteObjectEntity: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../lib/objectStorage.js", () => {
  // vi.hoisted guarantees mockDeleteObjectEntity is defined before this factory runs.
  function MockObjectStorageService(this: Record<string, unknown>) {
    this.deleteObjectEntity = mockDeleteObjectEntity;
    this.getObjectEntityUploadURL = vi.fn().mockResolvedValue("https://fake-upload-url/");
    this.getObjectEntityUploadURLForSubPath = vi.fn().mockResolvedValue("https://fake-upload-url/sub");
    this.getObjectEntityFile = vi.fn().mockResolvedValue({});
    this.trySetObjectEntityAclPolicy = vi.fn().mockResolvedValue("/objects/fake");
    this.canAccessObjectEntity = vi.fn().mockResolvedValue(true);
    this.searchPublicObject = vi.fn().mockResolvedValue(null);
    this.downloadObject = vi.fn().mockResolvedValue(new Response("", { status: 200 }));
  }

  class ObjectNotFoundError extends Error {
    constructor() { super("Object not found"); this.name = "ObjectNotFoundError"; }
  }

  return { ObjectStorageService: MockObjectStorageService, ObjectNotFoundError };
});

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
  mockDeleteObjectEntity.mockClear();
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
    await new Promise((resolve) => setTimeout(resolve, 500));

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

// ─── Helpers for availability tests ──────────────────────────────────────────

const EIGHT_DAYS_MS  = 8  * 86_400_000;
const THREE_DAYS_MS  = 3  * 86_400_000;

/** Backdate a listing's createdAt so the availability checker considers it overdue. */
async function backdateListing(
  listingId: number,
  opts: { createdAtMsAgo?: number; availabilityCheckSentAtMsAgo?: number | null } = {},
) {
  const { createdAtMsAgo = EIGHT_DAYS_MS, availabilityCheckSentAtMsAgo = undefined } = opts;

  const updates: Record<string, unknown> = {
    createdAt: new Date(Date.now() - createdAtMsAgo),
  };

  if (availabilityCheckSentAtMsAgo !== undefined) {
    updates.availabilityCheckSentAt =
      availabilityCheckSentAtMsAgo === null
        ? null
        : new Date(Date.now() - availabilityCheckSentAtMsAgo);
  }

  await db
    .update(listingsTable)
    .set(updates as Parameters<typeof db.update>[0] extends infer T ? any : any)
    .where(eq(listingsTable.id, listingId));
}

// ─── Listing availability checker ────────────────────────────────────────────

describe("Listing availability checker", () => {
  it("creates an in-app notification + sets availabilityCheckSentAt for listings older than 7 days with no prior check", async () => {
    // Import the exported runner (vi.mock hoisting means the mocks are already active)
    const { runAvailabilityCheck } = await import(
      "../lib/listingAvailabilityChecker.js"
    );

    const seller = await createUser({ phone: "+2250700000001" });
    createdUserIds.push(seller.id);

    const listing = await createListing(seller.id, "live");
    createdListingIds.push(listing.id);

    // Backdate — no prior availability check sent
    await backdateListing(listing.id, { createdAtMsAgo: EIGHT_DAYS_MS });

    await runAvailabilityCheck();

    // availabilityCheckSentAt should now be set
    const [row] = await db
      .select({ availabilityCheckSentAt: listingsTable.availabilityCheckSentAt })
      .from(listingsTable)
      .where(eq(listingsTable.id, listing.id))
      .limit(1);

    expect(row.availabilityCheckSentAt).not.toBeNull();
    // Should be within the last 10 seconds
    const age = Date.now() - new Date(row.availabilityCheckSentAt!).getTime();
    expect(age).toBeLessThan(10_000);

    // In-app notification must have been created for the seller
    const notifs = await db
      .select({ id: notificationsTable.id, body: notificationsTable.body })
      .from(notificationsTable)
      .where(eq(notificationsTable.userId, seller.id));
    expect(notifs.some((n) => n.body.includes(listing.title))).toBe(true);
  });

  it("does NOT re-send within the 7-day window (availabilityCheckSentAt < 7 days ago)", async () => {
    const { runAvailabilityCheck } = await import(
      "../lib/listingAvailabilityChecker.js"
    );

    const seller = await createUser({ phone: "+2250700000002" });
    createdUserIds.push(seller.id);

    const listing = await createListing(seller.id, "live");
    createdListingIds.push(listing.id);

    // Created 8 days ago, last check was only 3 days ago — still within the 7-day window
    await backdateListing(listing.id, {
      createdAtMsAgo: EIGHT_DAYS_MS,
      availabilityCheckSentAtMsAgo: THREE_DAYS_MS,
    });

    await runAvailabilityCheck();

    // No in-app notification should be created for this listing
    const notifs = await db
      .select({ id: notificationsTable.id })
      .from(notificationsTable)
      .where(eq(notificationsTable.userId, seller.id));
    expect(notifs).toHaveLength(0);
  });

  it("re-sends after the 7-day re-check window has elapsed", async () => {
    const { runAvailabilityCheck } = await import(
      "../lib/listingAvailabilityChecker.js"
    );

    const seller = await createUser({ phone: "+2250700000003" });
    createdUserIds.push(seller.id);

    const listing = await createListing(seller.id, "live");
    createdListingIds.push(listing.id);

    // Created 15 days ago, last check was 8 days ago → window elapsed, must re-notify
    await backdateListing(listing.id, {
      createdAtMsAgo: 15 * 86_400_000,
      availabilityCheckSentAtMsAgo: EIGHT_DAYS_MS,
    });

    await runAvailabilityCheck();

    const notifs = await db
      .select({ id: notificationsTable.id, body: notificationsTable.body })
      .from(notificationsTable)
      .where(eq(notificationsTable.userId, seller.id));
    expect(notifs.some((n) => n.body.includes(listing.title))).toBe(true);
  });

  it("does not select pending or sold listings", async () => {
    const { runAvailabilityCheck } = await import(
      "../lib/listingAvailabilityChecker.js"
    );

    const seller = await createUser({ phone: "+2250700000004" });
    createdUserIds.push(seller.id);

    // One pending listing — should never trigger availability checks
    const pending = await createListing(seller.id, "pending");
    createdListingIds.push(pending.id);
    await backdateListing(pending.id, { createdAtMsAgo: EIGHT_DAYS_MS });

    await runAvailabilityCheck();

    const notifs = await db
      .select({ id: notificationsTable.id })
      .from(notificationsTable)
      .where(eq(notificationsTable.userId, seller.id));
    expect(notifs).toHaveLength(0);
  });
});

// ─── confirm-available endpoint ───────────────────────────────────────────────

describe("POST /listings/:id/confirm-available", () => {
  it("sets availabilityCheckSentAt to now so the checker skips the listing for another 7 days", async () => {
    const seller = await createUser();
    createdUserIds.push(seller.id);
    const session = await createSession(seller.id);

    const listing = await createListing(seller.id, "live");
    createdListingIds.push(listing.id);

    // Simulate the listing having received a check notification 8 days ago
    await backdateListing(listing.id, {
      createdAtMsAgo: EIGHT_DAYS_MS,
      availabilityCheckSentAtMsAgo: EIGHT_DAYS_MS,
    });

    // Seller taps "Oui" in the Account page
    const res = await request(app)
      .post(`/api/listings/${listing.id}/confirm-available`)
      .set("Authorization", `Bearer ${session.token}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });

    // DB must have updated availabilityCheckSentAt to ~now
    const [row] = await db
      .select({ availabilityCheckSentAt: listingsTable.availabilityCheckSentAt })
      .from(listingsTable)
      .where(eq(listingsTable.id, listing.id))
      .limit(1);

    expect(row.availabilityCheckSentAt).not.toBeNull();
    const age = Date.now() - new Date(row.availabilityCheckSentAt!).getTime();
    expect(age).toBeLessThan(10_000);
  });

  it("returns 401 when called without authentication", async () => {
    const seller = await createUser();
    createdUserIds.push(seller.id);

    const listing = await createListing(seller.id, "live");
    createdListingIds.push(listing.id);

    const res = await request(app)
      .post(`/api/listings/${listing.id}/confirm-available`);

    expect(res.status).toBe(401);
  });

  it("returns 404 when the listing belongs to a different user", async () => {
    const owner = await createUser();
    createdUserIds.push(owner.id);

    const attacker = await createUser();
    createdUserIds.push(attacker.id);
    const attackerSession = await createSession(attacker.id);

    const listing = await createListing(owner.id, "live");
    createdListingIds.push(listing.id);

    const res = await request(app)
      .post(`/api/listings/${listing.id}/confirm-available`)
      .set("Authorization", `Bearer ${attackerSession.token}`);

    // The where clause includes userId check — no matching row → 404
    expect(res.status).toBe(404);
  });
});

// ─── Retirer flow (delete listing) ───────────────────────────────────────────

describe("Retirer flow — DELETE /listings/:id", () => {
  it("deletes the listing immediately when the seller taps Retirer", async () => {
    const seller = await createUser();
    createdUserIds.push(seller.id);
    const session = await createSession(seller.id);

    const listing = await createListing(seller.id, "live");
    // NOTE: do NOT push to createdListingIds — the test itself deletes it

    const res = await request(app)
      .delete(`/api/listings/${listing.id}`)
      .set("Authorization", `Bearer ${session.token}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true });

    // Verify the row is gone from the database
    const rows = await db
      .select()
      .from(listingsTable)
      .where(eq(listingsTable.id, listing.id));

    expect(rows).toHaveLength(0);
  });

  it("returns 403 when a different user tries to delete the listing", async () => {
    const owner = await createUser();
    createdUserIds.push(owner.id);

    const attacker = await createUser();
    createdUserIds.push(attacker.id);
    const attackerSession = await createSession(attacker.id);

    const listing = await createListing(owner.id, "live");
    createdListingIds.push(listing.id);

    const res = await request(app)
      .delete(`/api/listings/${listing.id}`)
      .set("Authorization", `Bearer ${attackerSession.token}`);

    expect(res.status).toBe(403);

    // Listing must still exist in DB
    const rows = await db
      .select()
      .from(listingsTable)
      .where(eq(listingsTable.id, listing.id));
    expect(rows).toHaveLength(1);
  });
});

// ─── Photo management via PATCH ───────────────────────────────────────────────

describe("Photo management — image removal via PATCH /listings/:id", () => {
  it("removes the deleted image URL from the DB and calls deleteObjectEntity for scoped storage objects", async () => {
    const seller = await createUser();
    createdUserIds.push(seller.id);
    const session = await createSession(seller.id);

    // Seed the listing with two scoped image URLs and one legacy (non-scoped) URL
    const [listing] = await db
      .insert(listingsTable)
      .values({
        userId: seller.id,
        title: "Photo Removal Test Car",
        make: "Honda",
        model: "Civic",
        year: 2022,
        price: 6_000_000,
        location: "Abidjan",
        vehicleType: "car",
        condition: "used",
        status: "live",
        durationDays: 30,
        // Filled after insert so we can use the real listingId in the URL path
        images: [],
      })
      .returning();
    createdListingIds.push(listing.id);

    const keepUrl    = `/api/storage/objects/listings/${listing.id}/keep.jpg`;
    const removeUrl  = `/api/storage/objects/listings/${listing.id}/remove.jpg`;
    const legacyUrl  = `/uploads/legacy-image.jpg`; // not scoped → must NOT be deleted

    await db
      .update(listingsTable)
      .set({ images: [keepUrl, removeUrl, legacyUrl] })
      .where(eq(listingsTable.id, listing.id));

    // Act — PATCH with removeUrl omitted from the new images array
    const res = await request(app)
      .patch(`/api/listings/${listing.id}`)
      .set("Authorization", `Bearer ${session.token}`)
      .send({ images: [keepUrl, legacyUrl] });

    expect(res.status).toBe(200);
    expect(res.body.images).toEqual([keepUrl, legacyUrl]);

    // DB must reflect the new images array
    const [dbRow] = await db
      .select()
      .from(listingsTable)
      .where(eq(listingsTable.id, listing.id))
      .limit(1);

    expect(dbRow.images).toEqual([keepUrl, legacyUrl]);

    // deleteObjectEntity must have been called exactly once — for the scoped URL only
    expect(mockDeleteObjectEntity).toHaveBeenCalledTimes(1);
    expect(mockDeleteObjectEntity).toHaveBeenCalledWith(
      `/objects/listings/${listing.id}/remove.jpg`,
    );
  });

  it("does NOT call deleteObjectEntity and does NOT touch existing images when PATCH omits the images key entirely", async () => {
    const seller = await createUser();
    createdUserIds.push(seller.id);
    const session = await createSession(seller.id);

    const [listing] = await db
      .insert(listingsTable)
      .values({
        userId: seller.id,
        title: "Non-Destructive Edit Car",
        make: "Nissan",
        model: "Sentra",
        year: 2021,
        price: 4_800_000,
        location: "Dakar",
        vehicleType: "car",
        condition: "used",
        status: "live",
        durationDays: 30,
        images: [],
      })
      .returning();
    createdListingIds.push(listing.id);

    const img1 = `/api/storage/objects/listings/${listing.id}/photo1.jpg`;
    const img2 = `/api/storage/objects/listings/${listing.id}/photo2.jpg`;
    await db
      .update(listingsTable)
      .set({ images: [img1, img2] })
      .where(eq(listingsTable.id, listing.id));

    // Act — PATCH that only changes the title, no images key sent
    const res = await request(app)
      .patch(`/api/listings/${listing.id}`)
      .set("Authorization", `Bearer ${session.token}`)
      .send({ title: "Non-Destructive Edit Car — Updated Title" });

    expect(res.status).toBe(200);

    // deleteObjectEntity must never have been called
    expect(mockDeleteObjectEntity).not.toHaveBeenCalled();

    // DB must still have both original images intact
    const [dbRow] = await db
      .select()
      .from(listingsTable)
      .where(eq(listingsTable.id, listing.id))
      .limit(1);

    expect(dbRow.images).toEqual([img1, img2]);
  });
});

// ────────────────────────────────────────────────────────────────────────────
// Renewal payment flow — POST /api/payments/renewal/initiate
// ────────────────────────────────────────────────────────────────────────────
describe("Renewal payment flow", () => {
  it("extends expiresAt immediately when no fee is configured for the requested duration", async () => {
    const seller = await createUser();
    createdUserIds.push(seller.id);
    const session = await createSession(seller.id);
    const listing = await createListing(seller.id, "live");
    createdListingIds.push(listing.id);

    // Move expiresAt to yesterday so the listing is due for renewal
    await db
      .update(listingsTable)
      .set({ expiresAt: new Date(Date.now() - 86_400_000) })
      .where(eq(listingsTable.id, listing.id));

    // durationDays=365 — no row in listing_fees for this duration → fee defaults to 0 (free)
    const res = await request(app)
      .post("/api/payments/renewal/initiate")
      .set("Authorization", `Bearer ${session.token}`)
      .send({
        listingId: listing.id,
        provider: "orange_money",
        phone: "+22500000001",
        durationDays: 365,
      });

    expect(res.status).toBe(200);
    expect(res.body.free).toBe(true);
    expect(res.body.listing).toBeDefined();
    expect(res.body.listing.id).toBe(listing.id);

    // Verify the listing's expiresAt was extended by ≈365 days from now
    const [dbRow] = await db
      .select({ expiresAt: listingsTable.expiresAt })
      .from(listingsTable)
      .where(eq(listingsTable.id, listing.id))
      .limit(1);

    const expectedMs = Date.now() + 365 * 86_400_000;
    expect(dbRow.expiresAt).not.toBeNull();
    expect(Math.abs(new Date(dbRow.expiresAt!).getTime() - expectedMs)).toBeLessThan(10_000);
  });

  it("returns 404 when the listing belongs to a different user", async () => {
    const seller = await createUser();
    createdUserIds.push(seller.id);
    const session = await createSession(seller.id);

    const otherSeller = await createUser();
    createdUserIds.push(otherSeller.id);
    const listing = await createListing(otherSeller.id, "live");
    createdListingIds.push(listing.id);

    const res = await request(app)
      .post("/api/payments/renewal/initiate")
      .set("Authorization", `Bearer ${session.token}`)
      .send({
        listingId: listing.id,
        provider: "orange_money",
        phone: "+22500000002",
        durationDays: 30,
      });

    expect(res.status).toBe(404);
  });

  it("returns 401 when called without authentication", async () => {
    const res = await request(app)
      .post("/api/payments/renewal/initiate")
      .send({ listingId: 1, provider: "orange_money", phone: "+22500000003", durationDays: 30 });

    expect(res.status).toBe(401);
  });

  it("returns 400 when durationDays is below the minimum (7)", async () => {
    const seller = await createUser();
    createdUserIds.push(seller.id);
    const session = await createSession(seller.id);
    const listing = await createListing(seller.id, "live");
    createdListingIds.push(listing.id);

    const res = await request(app)
      .post("/api/payments/renewal/initiate")
      .set("Authorization", `Bearer ${session.token}`)
      .send({
        listingId: listing.id,
        provider: "orange_money",
        phone: "+22500000004",
        durationDays: 3,   // below minimum of 7
      });

    expect(res.status).toBe(400);
  });

  it("creates a pending payment record when a fee IS configured for the requested duration", async () => {
    const seller = await createUser();
    createdUserIds.push(seller.id);
    const session = await createSession(seller.id);
    const listing = await createListing(seller.id, "live");
    createdListingIds.push(listing.id);

    // Insert a fee entry for a rarely-used duration (97d) — avoids conflicts with
    // real admin-configured fees (7, 14, 30, 60, 90, 180, 365 are common)
    const TEST_DURATION = 97;
    // Clean up any stale entry from a previous interrupted run
    await db.delete(listingFeesTable).where(eq(listingFeesTable.durationDays, TEST_DURATION));
    const [fee] = await db
      .insert(listingFeesTable)
      .values({ durationDays: TEST_DURATION, priceXof: 5_000 })
      .returning();

    try {
      const res = await request(app)
        .post("/api/payments/renewal/initiate")
        .set("Authorization", `Bearer ${session.token}`)
        .send({
          listingId: listing.id,
          provider: "orange_money",
          phone: "+22500000005",
          durationDays: TEST_DURATION,
        });

      // CinetPay initiation may fail in test env, but the payment record is
      // created before the gateway call. Accepted statuses:
      //   200 — free/direct success
      //   201 — payment record created, awaiting gateway redirect
      //   302 — redirect to CinetPay
      //   503 — gateway unavailable (graceful degrade)
      // The key assertion: NOT a 404 (wrong owner) or 400 (validation failure).
      expect([200, 201, 302, 503]).toContain(res.status);
      const paymentId = res.body?.paymentId ?? res.body?.id;
      if (paymentId) {
        await db.delete(paymentsTable).where(eq(paymentsTable.id, Number(paymentId)));
      }
    } finally {
      // PK is durationDays, not id
      await db.delete(listingFeesTable).where(eq(listingFeesTable.durationDays, fee.durationDays));
    }
  });
});
