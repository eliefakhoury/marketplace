import { Router, type IRouter } from "express";

const router: IRouter = Router();

// VIN: 17 chars, alphanumeric excluding I, O, Q
const VIN_REGEX = /^[A-HJ-NPR-Z0-9]{17}$/i;

function mapFuelType(raw: string | null | undefined): { fuelType: string | null; isEv: boolean } {
  const ft = (raw ?? "").toLowerCase();
  if (!ft) return { fuelType: "essence", isEv: false };
  if (ft.includes("electric"))                                                         return { fuelType: null,      isEv: true  };
  if (ft.includes("diesel"))                                                           return { fuelType: "diesel",   isEv: false };
  if (ft.includes("hybrid"))                                                           return { fuelType: "hybride",  isEv: false };
  if (ft.includes("natural gas") || ft.includes("propane") || ft.includes("gpl"))     return { fuelType: "gpl",      isEv: false };
  if (ft.includes("gasoline") || ft.includes("petrol") || ft.includes("flex"))        return { fuelType: "essence",  isEv: false };
  return { fuelType: "autre", isEv: false };
}

function mapVehicleType(vehicleType: string | null | undefined, bodyClass: string | null | undefined, isEv: boolean): string {
  if (isEv) return "ev";
  const vt = (vehicleType ?? "").toLowerCase();
  const bc = (bodyClass   ?? "").toLowerCase();
  if (vt.includes("motorcycle") || bc.includes("motorcycle") || vt.includes("moped")) return "motorbike";
  if (vt.includes("truck") || bc.includes("pickup") || bc.includes("van") || bc.includes("cargo")) return "van";
  return "car";
}

// ── GlobalVIN (primary) ───────────────────────────────────────────────────────
async function decodeViaGlobalVin(vin: string, apiKey: string): Promise<{
  make: string | null; model: string | null; year: string | null;
  fuelTypePrimary: string | null; bodyClass: string | null;
  vehicleType: string | null; displacementL: number | null;
  trim: string | null;
} | null> {
  try {
    const r = await fetch("https://api.globalvin.co/v1/api/vin/basic", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ vin: vin.toUpperCase() }),
      signal: AbortSignal.timeout(10000),
    });

    if (!r.ok) {
      const body = await r.text().catch(() => "(no body)");
      console.warn(`[VIN route] GlobalVIN ${r.status} for ${vin}: ${body}`);
      return null;
    }

    const data = await r.json() as any;
    console.info(`[VIN route] GlobalVIN raw response for ${vin}:`, JSON.stringify(data).slice(0, 400));

    // Normalise across possible response shapes
    const d = data?.data ?? data?.vehicle ?? data?.result ?? data ?? {};

    const make  = d.make  ?? d.Make  ?? d.manufacturer ?? null;
    const model = d.model ?? d.Model ?? null;
    const year  = d.year  ?? d.ModelYear ?? d.model_year ?? null;

    if (!make) return null;   // nothing useful

    const dispL = parseFloat(d.displacement_l ?? d.displacementL ?? d.DisplacementL ?? "");
    return {
      make:            String(make),
      model:           model  ? String(model)  : null,
      year:            year   ? String(year)   : null,
      fuelTypePrimary: d.fuel_type ?? d.fuelType ?? d.FuelTypePrimary ?? null,
      bodyClass:       d.body_class ?? d.bodyClass ?? d.BodyClass ?? null,
      vehicleType:     d.vehicle_type ?? d.vehicleType ?? d.VehicleType ?? null,
      displacementL:   isNaN(dispL) ? null : dispL,
      trim:            d.trim ?? d.Trim ?? d.series ?? d.Series ?? null,
    };
  } catch (err) {
    console.warn(`[VIN route] GlobalVIN fetch error for ${vin}:`, err);
    return null;
  }
}

// ── NHTSA vPIC (fallback — free, no key, covers many non-US manufacturers) ───
async function decodeViaNhtsa(vin: string): Promise<{
  make: string | null; model: string | null; year: string | null;
  fuelTypePrimary: string | null; bodyClass: string | null;
  vehicleType: string | null; displacementL: number | null; trim: string | null;
} | null> {
  try {
    const r = await fetch(
      `https://vpic.nhtsa.dot.gov/api/vehicles/decodevinvalues/${vin.toUpperCase()}?format=json`,
      { signal: AbortSignal.timeout(8000) }
    );
    if (!r.ok) return null;
    const data = await r.json() as any;
    const v = data?.Results?.[0];
    if (!v || !v.Make) return null;
    const dispL = parseFloat(v.DisplacementL);
    return {
      make:            v.Make            || null,
      model:           v.Model           || null,
      year:            v.ModelYear       || null,
      fuelTypePrimary: v.FuelTypePrimary || null,
      bodyClass:       v.BodyClass       || null,
      vehicleType:     v.VehicleType     || null,
      displacementL:   isNaN(dispL) ? null : dispL,
      trim:            v.Trim || v.Series || null,
    };
  } catch {
    return null;
  }
}

// ── Route ─────────────────────────────────────────────────────────────────────
// GET /vin/:vin — decode a VIN using GlobalVIN (primary) then NHTSA (fallback)
router.get("/vin/:vin", async (req, res): Promise<void> => {
  const { vin } = req.params;

  if (!VIN_REGEX.test(vin)) {
    res.status(400).json({ error: "VIN invalide — 17 caractères alphanumériques requis (pas de I, O, Q)" });
    return;
  }

  const upper = vin.toUpperCase();

  // Helper: convert normalised fields → response JSON
  const buildResponse = (d: Awaited<ReturnType<typeof decodeViaNhtsa>>) => {
    if (!d) return null;
    const { fuelType, isEv } = mapFuelType(d.fuelTypePrimary);
    const vehicleType = mapVehicleType(d.vehicleType, d.bodyClass, isEv);
    const engineSize  = d.displacementL ? String(Math.round(d.displacementL * 1000)) : null;
    return { vin: upper, make: d.make, model: d.model, year: d.year, trim: d.trim, bodyClass: d.bodyClass, vehicleType, fuelType, engineSize, isEv };
  };

  // 1 — GlobalVIN (primary)
  const globalVinKey = process.env.GLOBALVIN_API_KEY;
  if (globalVinKey) {
    const gv = await decodeViaGlobalVin(upper, globalVinKey);
    const response = buildResponse(gv);
    if (response) { res.json(response); return; }
    console.warn(`[VIN route] GlobalVIN returned no usable data for ${upper}, trying NHTSA fallback`);
  } else {
    console.warn("[VIN route] GLOBALVIN_API_KEY not set, skipping primary decoder");
  }

  // 2 — NHTSA fallback
  try {
    const nhtsa = await decodeViaNhtsa(upper);
    const response = buildResponse(nhtsa);
    if (response) {
      console.info(`[VIN route] NHTSA fallback succeeded for ${upper}: ${nhtsa?.make} ${nhtsa?.model} ${nhtsa?.year}`);
      res.json(response);
      return;
    }
    res.status(422).json({ error: "Ce VIN est inconnu dans nos bases de données. Vérifiez le numéro et réessayez." });
  } catch (err) {
    console.error("[VIN route] NHTSA fallback error", err);
    res.status(502).json({ error: "Impossible de joindre le service de décodage VIN" });
  }
});

export default router;
