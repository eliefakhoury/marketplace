/**
 * @module services/vin
 *
 * Business logic for VIN decoding.
 *
 * Orchestrates GlobalVIN (primary, paid) and NHTSA vPIC (fallback, free),
 * normalises their inconsistent response shapes, and maps raw API values to the
 * application's own enumerations (fuel type, vehicle type).
 *
 * This module has no Express dependency and can be tested in isolation.
 */
import { logger } from "../lib/logger";

/** 17-character VIN — alphanumeric, excluding I, O, Q. */
export const VIN_REGEX = /^[A-HJ-NPR-Z0-9]{17}$/i;

/** Canonical decoded field set shared across both provider adapters. */
export interface RawVinData {
  make:            string | null;
  model:           string | null;
  year:            string | null;
  fuelTypePrimary: string | null;
  bodyClass:       string | null;
  vehicleType:     string | null;
  displacementL:   number | null;
  trim:            string | null;
}

/** Public response shape returned by the VIN endpoint. */
export interface VinDecodeResult {
  vin:         string;
  make:        string | null;
  model:       string | null;
  year:        string | null;
  trim:        string | null;
  bodyClass:   string | null;
  vehicleType: string;
  fuelType:    string | null;
  engineSize:  string | null;
  isEv:        boolean;
}

// ── Mapping helpers ───────────────────────────────────────────────────────────

/**
 * Maps a raw provider fuel-type string to the application's fuel-type enum
 * and an `isEv` flag.
 *
 * Defaults to `"essence"` when the string is absent or unrecognised — the
 * majority of vehicles on the West African market run on petrol.
 */
export function mapFuelType(
  raw: string | null | undefined,
): { fuelType: string | null; isEv: boolean } {
  const ft = (raw ?? "").toLowerCase();
  if (!ft)                                                                             return { fuelType: "essence", isEv: false };
  if (ft.includes("electric"))                                                         return { fuelType: null,      isEv: true  };
  if (ft.includes("diesel"))                                                           return { fuelType: "diesel",  isEv: false };
  if (ft.includes("hybrid"))                                                           return { fuelType: "hybride", isEv: false };
  if (ft.includes("natural gas") || ft.includes("propane") || ft.includes("gpl"))     return { fuelType: "gpl",     isEv: false };
  if (ft.includes("gasoline") || ft.includes("petrol") || ft.includes("flex"))        return { fuelType: "essence", isEv: false };
  return { fuelType: "autre", isEv: false };
}

/**
 * Maps raw vehicle-type and body-class strings to the application's vehicle-type
 * enum (`"car"` | `"van"` | `"motorbike"` | `"ev"`).
 */
export function mapVehicleType(
  vehicleType: string | null | undefined,
  bodyClass:   string | null | undefined,
  isEv:        boolean,
): string {
  if (isEv) return "ev";
  const vt = (vehicleType ?? "").toLowerCase();
  const bc = (bodyClass   ?? "").toLowerCase();
  if (vt.includes("motorcycle") || bc.includes("motorcycle") || vt.includes("moped"))           return "motorbike";
  if (vt.includes("truck") || bc.includes("pickup") || bc.includes("van") || bc.includes("cargo")) return "van";
  return "car";
}

/** Converts normalised decoded fields into the public API response shape. */
export function buildVinResponse(vin: string, raw: RawVinData): VinDecodeResult {
  const { fuelType, isEv } = mapFuelType(raw.fuelTypePrimary);
  const vehicleType         = mapVehicleType(raw.vehicleType, raw.bodyClass, isEv);
  const engineSize          = raw.displacementL
    ? String(Math.round(raw.displacementL * 1000))
    : null;

  return {
    vin,
    make:        raw.make,
    model:       raw.model,
    year:        raw.year,
    trim:        raw.trim,
    bodyClass:   raw.bodyClass,
    vehicleType,
    fuelType,
    engineSize,
    isEv,
  };
}

// ── Provider adapters ─────────────────────────────────────────────────────────

/**
 * Decodes a VIN via the GlobalVIN API (paid, primary source).
 * Returns `null` when the API is unreachable or returns no usable data.
 *
 * @param vin    - Uppercase 17-character VIN.
 * @param apiKey - GlobalVIN API key from environment config.
 */
export async function decodeViaGlobalVin(
  vin:    string,
  apiKey: string,
): Promise<RawVinData | null> {
  try {
    const r = await fetch("https://api.globalvin.co/v1/api/vin", {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify({ vin, api_key: apiKey }),
      signal:  AbortSignal.timeout(10_000),
    });

    if (!r.ok) {
      const body = await r.text().catch(() => "(no body)");
      logger.warn({ vin, status: r.status, body }, "[VIN] GlobalVIN error response");
      return null;
    }

    const data = (await r.json()) as Record<string, unknown>;
    logger.debug({ vin, preview: JSON.stringify(data).slice(0, 200) }, "[VIN] GlobalVIN raw response");

    // Normalise across possible response envelope shapes.
    const d = (data?.data ?? data?.vehicle ?? data?.result ?? data) as Record<string, unknown>;

    const make  = d.make  ?? d.Make  ?? d.manufacturer ?? null;
    const model = d.model ?? d.Model ?? null;
    const year  = d.year  ?? d.ModelYear ?? d.model_year ?? null;

    if (!make) return null; // A VIN response without a make is not useful.

    const dispL = parseFloat(
      String(d.displacement_l ?? d.displacementL ?? d.DisplacementL ?? ""),
    );

    return {
      make:            String(make),
      model:           model ? String(model) : null,
      year:            year  ? String(year)  : null,
      fuelTypePrimary: String(d.fuel_type ?? d.fuelType ?? d.FuelTypePrimary ?? "") || null,
      bodyClass:       String(d.body_class ?? d.bodyClass ?? d.BodyClass ?? "")     || null,
      vehicleType:     String(d.vehicle_type ?? d.vehicleType ?? d.VehicleType ?? "") || null,
      displacementL:   Number.isNaN(dispL) ? null : dispL,
      trim:            String(d.trim ?? d.Trim ?? d.series ?? d.Series ?? "")       || null,
    };
  } catch (err) {
    logger.warn({ vin, err }, "[VIN] GlobalVIN fetch error");
    return null;
  }
}

/**
 * Decodes a VIN via the NHTSA vPIC API (free, public, fallback source).
 * Returns `null` when the API is unreachable or returns no usable data.
 *
 * @param vin - Uppercase 17-character VIN.
 */
export async function decodeViaNhtsa(vin: string): Promise<RawVinData | null> {
  try {
    const r = await fetch(
      `https://vpic.nhtsa.dot.gov/api/vehicles/decodevinvalues/${vin}?format=json`,
      { signal: AbortSignal.timeout(8_000) },
    );
    if (!r.ok) return null;

    const data = (await r.json()) as { Results?: Record<string, string>[] };
    const v    = data?.Results?.[0];
    if (!v || !v.Make) return null;

    const dispL = parseFloat(v.DisplacementL);
    return {
      make:            v.Make            || null,
      model:           v.Model           || null,
      year:            v.ModelYear       || null,
      fuelTypePrimary: v.FuelTypePrimary || null,
      bodyClass:       v.BodyClass       || null,
      vehicleType:     v.VehicleType     || null,
      displacementL:   Number.isNaN(dispL) ? null : dispL,
      trim:            v.Trim || v.Series || null,
    };
  } catch {
    return null;
  }
}
