import express, { type Express } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";

const app: Express = express();

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(cors());
// Capture raw body for webhook signature verification (IDAnalyzer, CinetPay, etc.)
app.use(
  express.json({
    limit: "20mb",   // ID verification sends up to 3 base64 photos (~5 MB each)
    verify: (req: import("express").Request & { rawBody?: Buffer }, _res, buf) => {
      req.rawBody = buf;
    },
  })
);
app.use(express.urlencoded({ extended: true }));

app.use("/api", router);

// Centralised JSON error handler — catches any uncaught synchronous throws or
// next(err) calls from routes and returns a consistent { error } shape instead
// of Express's default HTML response.
app.use(
  (
    err: Error,
    _req: import("express").Request,
    res: import("express").Response,
    _next: import("express").NextFunction,
  ) => {
    logger.error({ err: err.message, stack: err.stack }, "Unhandled route error");
    res.status(500).json({ error: "Internal server error" });
  },
);

export default app;
