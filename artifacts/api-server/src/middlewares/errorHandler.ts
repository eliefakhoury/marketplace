/**
 * @module middlewares/errorHandler
 *
 * Centralised JSON error handler.
 *
 * Catches any uncaught synchronous throw or explicit `next(err)` call from
 * route handlers and returns a uniform `{ error: string }` JSON body rather
 * than Express's default HTML page.
 *
 * Must be registered **last**, after all routes and other middleware:
 * @example
 * // app.ts — final app.use call:
 * app.use(errorHandler);
 */
import { Request, Response, NextFunction } from "express";
import { logger } from "../lib/logger";

export function errorHandler(
  err: Error,
  _req: Request,
  res: Response,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _next: NextFunction,
): void {
  logger.error({ err: err.message, stack: err.stack }, "Unhandled route error");
  res.status(500).json({ error: "Internal server error" });
}
