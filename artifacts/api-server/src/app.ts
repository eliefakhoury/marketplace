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
import { initSentry, setupSentryRequestHandlers, setupSentryErrorHandler } from "./lib/sentry";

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

// ── API routes ────────────────────────────────────────────────────────────────
app.use("/api", router);

// ── Centralised error handler ─────────────────────────────────────────────────
// Sentry must capture the error before our handler formats and sends the response.
setupSentryErrorHandler(app);
app.use(errorHandler);

export default app;
