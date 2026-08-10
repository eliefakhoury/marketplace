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
  // Express may throw non-Error values (strings, plain objects, etc.)
  // so we type the parameter broadly and normalise below.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  err: any,
  _req: Request,
  res: Response,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _next: NextFunction,
): void {
  const message = err instanceof Error ? err.message : String(err);
  const stack   = err instanceof Error ? err.stack   : undefined;
  logger.error({ err: message, stack }, "Unhandled route error");
  res.status(500).json({ error: "Internal server error" });
}
