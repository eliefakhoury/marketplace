/**
 * @module controllers/vin
 *
 * Thin Express request handler for VIN decoding.
 * All decoding logic is delegated to `services/vin.service.ts`.
 */
import { Request, Response } from "express";
import { env } from "../config/env";
import {
  VIN_REGEX,
  decodeViaGlobalVin,
  decodeViaNhtsa,
  buildVinResponse,
} from "../services/vin.service";

// ── GET /vin/:vin ─────────────────────────────────────────────────────────────

/**
 * Decodes a 17-character VIN using:
 * 1. **GlobalVIN** (primary, paid) — when `GLOBALVIN_API_KEY` is set.
 * 2. **NHTSA vPIC** (fallback, free) — when GlobalVIN fails or has no key.
 *
 * Returns:
 * - 400 for malformed VINs.
 * - 422 when both providers agree the VIN is unknown.
 * - 502 when both providers are unreachable.
 */
export async function handleVinDecode(req: Request, res: Response): Promise<void> {
  // Normalise: Express 5 types params as string | string[]
  const rawVin = Array.isArray(req.params.vin) ? req.params.vin[0] : req.params.vin;

  if (!VIN_REGEX.test(rawVin)) {
    res.status(400).json({
      error: "VIN invalide — 17 caractères alphanumériques requis (pas de I, O, Q)",
    });
    return;
  }

  const upper = rawVin.toUpperCase();

  // 1 — GlobalVIN (primary)
  const globalVinKey = env.globalVin.apiKey;
  if (globalVinKey) {
    const raw = await decodeViaGlobalVin(upper, globalVinKey);
    if (raw) { res.json(buildVinResponse(upper, raw)); return; }
    req.log.warn({ vin: upper }, "[VIN] GlobalVIN returned no usable data — trying NHTSA fallback");
  } else {
    req.log.warn("[VIN] GLOBALVIN_API_KEY not set — using NHTSA fallback only");
  }

  // 2 — NHTSA fallback
  try {
    const raw = await decodeViaNhtsa(upper);
    if (raw) {
      req.log.info(
        { vin: upper, make: raw.make, model: raw.model, year: raw.year },
        "[VIN] NHTSA fallback succeeded",
      );
      res.json(buildVinResponse(upper, raw));
      return;
    }
    res.status(422).json({
      error: "Ce VIN est inconnu dans nos bases de données. Vérifiez le numéro et réessayez.",
    });
  } catch (err) {
    req.log.error({ vin: upper, err }, "[VIN] NHTSA fallback error");
    res.status(502).json({ error: "Impossible de joindre le service de décodage VIN" });
  }
}
