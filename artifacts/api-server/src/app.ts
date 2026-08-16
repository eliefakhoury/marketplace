/**
 * @module app
 *
 * Express application factory.
 *
 * Assembles middleware stack and mounts the API router.  The server binding
 * (port, listen call) lives in `index.ts` — keeping them separate makes the
 * app importable for testing without starting a network listener.
 */
import express, { type Express } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";
import { errorHandler } from "./middlewares/errorHandler";
import { startCampaignExpiryChecker } from "./lib/campaignExpiry";
import { startInvoiceDueReminderChecker } from "./lib/invoiceDueReminder";
import { startAuctionScheduler } from "./lib/auctionScheduler";
import { initSentry, setupSentryRequestHandlers, setupSentryErrorHandler } from "./lib/sentry";
import { db, listingsTable, dealersTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";

// ── Sentry init (before app creation) ────────────────────────────────────────
initSentry();

const app: Express = express();

// ── Sentry request handlers (must be first middleware) ────────────────────────
setupSentryRequestHandlers(app);

// ── Request logging ───────────────────────────────────────────────────────────
// pino-http binds a child logger to every request at `req.log`, enabling
// structured per-request logging without importing the root logger in routes.
app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return { id: req.id, method: req.method, url: req.url?.split("?")[0] };
      },
      res(res) {
        return { statusCode: res.statusCode };
      },
    },
  }),
);

// ── Cross-origin ──────────────────────────────────────────────────────────────
app.use(cors());

// ── Body parsing ──────────────────────────────────────────────────────────────
// The `verify` hook captures the raw buffer before JSON parsing so that webhook
// handlers (IDAnalyzer, CinetPay) can verify HMAC signatures.
app.use(
  express.json({
    limit: "20mb", // ID verification sends up to 3 base64 photos (~5 MB each)
    verify: (req: import("express").Request & { rawBody?: Buffer }, _res, buf) => {
      req.rawBody = buf;
    },
  }),
);
app.use(express.urlencoded({ extended: true }));

// ── Dynamic sitemap ───────────────────────────────────────────────────────────
// Served at /sitemap.xml — includes live listings and approved dealer pages.
// Falls back gracefully: on DB error it returns the static stub.
app.get("/sitemap.xml", async (_req, res) => {
  const BASE = "https://automoto.ci";
  try {
    const [listings, dealers] = await Promise.all([
      db.select({ id: listingsTable.id, slug: listingsTable.slug, createdAt: listingsTable.createdAt })
        .from(listingsTable)
        .where(eq(listingsTable.status, "live"))
        .limit(5000),
      db.select({ id: dealersTable.id, slug: dealersTable.slug, createdAt: dealersTable.createdAt })
        .from(dealersTable)
        .where(eq(dealersTable.status, "approved"))
        .limit(500),
    ]);

    const fmt = (d: Date | string | null) => d ? new Date(d).toISOString().split("T")[0] : undefined;

    const urls: string[] = [
      `<url><loc>${BASE}/</loc><changefreq>daily</changefreq><priority>1.0</priority></url>`,
      `<url><loc>${BASE}/listings</loc><changefreq>hourly</changefreq><priority>0.9</priority></url>`,
      `<url><loc>${BASE}/sell</loc><changefreq>weekly</changefreq><priority>0.8</priority></url>`,
      `<url><loc>${BASE}/dealers</loc><changefreq>weekly</changefreq><priority>0.7</priority></url>`,
      ...listings.map(l => {
        const identifier = l.slug ?? l.id;
        const date = fmt(l.createdAt);
        return `<url><loc>${BASE}/listings/${identifier}</loc>${date ? `<lastmod>${date}</lastmod>` : ""}<changefreq>daily</changefreq><priority>0.6</priority></url>`;
      }),
      ...dealers.map(d => {
        const slug = d.slug ?? String(d.id);
        const date = fmt(d.createdAt);
        return `<url><loc>${BASE}/dealers/${slug}/storefront</loc>${date ? `<lastmod>${date}</lastmod>` : ""}<changefreq>weekly</changefreq><priority>0.7</priority></url>`;
      }),
    ];

    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>`;
    res.setHeader("Content-Type", "application/xml; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=3600");
    res.send(xml);
  } catch (err) {
    logger.warn({ err }, "sitemap generation failed — returning stub");
    res.setHeader("Content-Type", "application/xml; charset=utf-8");
    res.send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${BASE}/</loc></url></urlset>`);
  }
});

// ── robots.txt ────────────────────────────────────────────────────────────────
app.get("/robots.txt", (_req, res) => {
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=86400");
  res.send("User-agent: *\nAllow: /\nSitemap: https://automoto.ci/sitemap.xml\n");
});

// ── Background jobs ───────────────────────────────────────────────────────────
startCampaignExpiryChecker();
startInvoiceDueReminderChecker();
startAuctionScheduler();

// ── API routes ────────────────────────────────────────────────────────────────
app.use("/api", router);

// ── Centralised error handler ─────────────────────────────────────────────────
// Sentry must capture the error before our handler formats and sends the response.
setupSentryErrorHandler(app);
app.use(errorHandler);

export default app;
