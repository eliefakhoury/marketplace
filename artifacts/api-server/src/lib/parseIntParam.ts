/**
 * @module lib/parseIntParam
 *
 * Shared helpers for parsing integer route params and query-string values.
 *
 * Express 5 can return `string | string[]` for params; these helpers normalise
 * both cases and return `null` on invalid input so callers can return a 400
 * immediately — no silent `NaN` propagation into queries.
 *
 * @example
 * const id = parseIntParam(req.params.listingId);
 * if (id === null) { res.status(400).json({ error: "Invalid listingId" }); return; }
 */

/**
 * Parses a route parameter as a positive integer.
 * Returns `null` when the value is absent, non-numeric, or negative.
 */
export function parseIntParam(raw: string | string[] | undefined): number | null {
  const str = Array.isArray(raw) ? raw[0] : raw;
  if (!str) return null;
  const n = parseInt(str, 10);
  // Reject NaN and non-positive values — DB primary keys are always ≥ 1.
  return (Number.isNaN(n) || n <= 0) ? null : n;
}

/**
 * Parses an optional query-string integer, clamped to [`min`, `max`].
 * Returns `defaultValue` when the parameter is absent or non-numeric.
 *
 * @param raw          - Raw query-string value (`req.query.page`).
 * @param defaultValue - Returned when the param is absent or invalid.
 * @param min          - Minimum allowed value (inclusive). Default: 1.
 * @param max          - Maximum allowed value (inclusive). Default: MAX_SAFE_INTEGER.
 */
export function parseIntQuery(
  raw: string | string[] | undefined,
  defaultValue: number,
  min = 1,
  max = Number.MAX_SAFE_INTEGER,
): number {
  const str = Array.isArray(raw) ? raw[0] : raw;
  if (!str) return defaultValue;
  const n = parseInt(str, 10);
  return Number.isNaN(n) ? defaultValue : Math.min(max, Math.max(min, n));
}
