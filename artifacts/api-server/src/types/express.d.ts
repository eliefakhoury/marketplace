/**
 * @module types/express
 *
 * Global Express `Request` type augmentations.
 *
 * - `rawBody`      — Raw request bytes for webhook HMAC verification.
 * - `user`         — Authenticated user, set by `requireAuth`.
 * - `sessionToken` — Bearer token, set by `requireAuth` (used on logout).
 *
 * These are declared globally so every route file gets the types without an
 * import.  The `AuthenticatedRequest` cast in individual handlers is still
 * preferred for clarity; these declarations prevent TypeScript errors in the
 * rare cases where the field is accessed without the cast.
 */
import type { usersTable } from "@workspace/db";

declare global {
  namespace Express {
    interface Request {
      /**
       * Raw request body bytes captured by the JSON body-parser `verify` hook.
       * Required for HMAC signature verification on incoming webhooks
       * (IDAnalyzer, CinetPay, etc.).  Only present on JSON requests.
       */
      rawBody?: Buffer;

      /**
       * Authenticated user record populated by `requireAuth`.
       * Undefined on unauthenticated routes.
       */
      user?: typeof usersTable.$inferSelect;

      /**
       * Bearer token extracted from the `Authorization` header.
       * Set alongside `user` by `requireAuth`.
       * Used to target the correct session row on logout.
       */
      sessionToken?: string;
    }
  }
}

export {};
