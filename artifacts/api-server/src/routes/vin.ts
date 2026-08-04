import { Router, type IRouter } from "express";

const router: IRouter = Router();

// VIN: 17 chars, alphanumeric excluding I, O, Q
const VIN_REGEX = /^[A-HJ-NPR-Z0-9]{17}$/i;

function mapFuelType(fuelTypePrimary: string | null | undefined): { fuelType: string | null; isEv: boolean } {
  const ft = (fuelTypePrimary ?? "").toLowerCase();
  if (!ft) return { fuelType: "essence", isEv: false };
  if (ft.includes("electric"))                                             return { fuelType: null,      isEv: true  };
  if (ft.includes("diesel"))                                               return { fuelType: "diesel",   isEv: false };
  if (ft.includes("hybrid"))                                               return { fuelType: "hybride",  isEv: false };
  if (ft.includes("natural gas") || ft.includes("propane") || ft.includes("gpl")) return { fuelType: "gpl", isEv: false };
  if (ft.includes("gasoline") || ft.includes("petrol") || ft.includes("flex")) return { fuelType: "essence", isEv: false };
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

// ── NHTSA vPIC fallback (free, no key, covers many non-US manufacturers) ──────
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
    if (!v || !v.Make) return null;                        // empty Make = not found
    const dispL = parseFloat(v.DisplacementL);
    return {
      make:            v.Make        || null,
      model:           v.Model       || null,
      year:            v.ModelYear   || null,
      fuelTypePrimary: v.FuelTypePrimary || null,
      bodyClass:       v.BodyClass   || null,
      vehicleType:     v.VehicleType || null,
      displacementL:   isNaN(dispL) ? null : dispL,
      trim:            v.Trim        || v.Series || null,
    };
  } catch {
    return null;
  }
}

// GET /vin/:vin — decode a VIN using the RapidAPI VIN Decoder, with NHTSA fallback
router.get("/vin/:vin", async (req, res): Promise<void> => {
  const { vin } = req.params;

  if (!VIN_REGEX.test(vin)) {
    res.status(400).json({ error: "VIN invalide — 17 caractères alphanumériques requis (pas de I, O, Q)" });
    return;
  }

  const apiKey = process.env.VIN_DECODER_API_KEY;

  // ── Primary: RapidAPI ────────────────────────────────────────────────────────
  if (apiKey) {
    try {
      const response = await fetch(
        `https://vin-decoder-api-enterprise-high-volume-access.p.rapidapi.com/vin/${vin.toUpperCase()}`,
        {
          headers: {
            "x-rapidapi-key": apiKey,
            "x-rapidapi-host": "vin-decoder-api-enterprise-high-volume-access.p.rapidapi.com",
          },
          signal: AbortSignal.timeout(8000),
        }
      );

      if (response.ok) {
        const data = await response.json() as any;

        if (!data.error && data.meta?.isValidVin) {
          const identity   = data.vehicle?.identity   ?? {};
          const fuel       = data.vehicle?.fuel        ?? {};
          const powertrain = data.vehicle?.powertrain  ?? {};

          const { fuelType, isEv } = mapFuelType(fuel.fuelTypePrimary);
          const vehicleType = mapVehicleType(identity.vehicleType, identity.bodyClass, isEv);
          const engineSizeL: number | null = powertrain.displacementL ?? null;
          const engineSize: string | null  = engineSizeL ? String(Math.round(engineSizeL * 1000)) : null;

          res.json({
            vin:         identity.vin       ?? vin.toUpperCase(),
            make:        identity.make      ?? null,
            model:       identity.model     ?? null,
            year:        identity.year      ? String(identity.year) : null,
            trim:        identity.trim      ?? null,
            bodyClass:   identity.bodyClass ?? null,
            vehicleType,
            fuelType,
            engineSize,
            isEv,
          });
          return;
        }

        // Primary returned a response but couldn't decode → fall through to NHTSA
        const body = JSON.stringify(data);
        console.warn(`[VIN route] primary insufficient for ${vin}, trying NHTSA fallback: ${body}`);
      } else {
        const body = await response.text().catch(() => "(no body)");
        console.warn(`[VIN route] primary ${response.status} for ${vin}, trying NHTSA fallback: ${body}`);
      }
    } catch (err) {
      console.warn(`[VIN route] primary fetch error for ${vin}, trying NHTSA fallback:`, err);
    }
  }

  // ── Fallback: NHTSA vPIC ─────────────────────────────────────────────────────
  try {
    const nhtsa = await decodeViaNhtsa(vin);

    if (!nhtsa) {
      res.status(422).json({ error: "Ce VIN est inconnu dans nos bases de données. Vérifiez le numéro et réessayez." });
      return;
    }

    const { fuelType, isEv } = mapFuelType(nhtsa.fuelTypePrimary);
    const vehicleType = mapVehicleType(nhtsa.vehicleType, nhtsa.bodyClass, isEv);
    const engineSize  = nhtsa.displacementL ? String(Math.round(nhtsa.displacementL * 1000)) : null;

    console.info(`[VIN route] NHTSA fallback succeeded for ${vin}: ${nhtsa.make} ${nhtsa.model} ${nhtsa.year}`);

    res.json({
      vin:         vin.toUpperCase(),
      make:        nhtsa.make,
      model:       nhtsa.model,
      year:        nhtsa.year,
      trim:        nhtsa.trim,
      bodyClass:   nhtsa.bodyClass,
      vehicleType,
      fuelType,
      engineSize,
      isEv,
    });
  } catch (err) {
    console.error("[VIN route] NHTSA fallback error", err);
    res.status(502).json({ error: "Impossible de joindre le service de décodage VIN" });
  }
});

export default router;
