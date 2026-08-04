import { Router, type IRouter } from "express";
import { requireAuth } from "../middlewares/auth";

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

// GET /vin/:vin — decode a VIN using the RapidAPI VIN Decoder
router.get("/vin/:vin", requireAuth, async (req, res): Promise<void> => {
  const { vin } = req.params;

  if (!VIN_REGEX.test(vin)) {
    res.status(400).json({ error: "VIN invalide — 17 caractères alphanumériques requis (pas de I, O, Q)" });
    return;
  }

  const apiKey = process.env.VIN_DECODER_API_KEY;
  if (!apiKey) {
    res.status(503).json({ error: "Service VIN non configuré" });
    return;
  }

  try {
    const response = await fetch(
      `https://vin-decoder-api-enterprise-high-volume-access.p.rapidapi.com/vin/${vin.toUpperCase()}`,
      {
        headers: {
          "x-rapidapi-key": apiKey,
          "x-rapidapi-host": "vin-decoder-api-enterprise-high-volume-access.p.rapidapi.com",
        },
      }
    );

    if (!response.ok) {
      res.status(502).json({ error: "Erreur du service de décodage VIN" });
      return;
    }

    const data = await response.json() as any;

    if (data.error) {
      res.status(422).json({ error: String(data.error) });
      return;
    }

    if (!data.meta?.isValidVin) {
      res.status(422).json({ error: "Ce VIN est invalide ou inconnu dans la base de données" });
      return;
    }

    const identity   = data.vehicle?.identity   ?? {};
    const fuel       = data.vehicle?.fuel        ?? {};
    const powertrain = data.vehicle?.powertrain  ?? {};

    const { fuelType, isEv } = mapFuelType(fuel.fuelTypePrimary);
    const vehicleType = mapVehicleType(identity.vehicleType, identity.bodyClass, isEv);

    // Displacement in L → cc string (e.g. 2.0 → "2000")
    const engineSizeL: number | null = powertrain.displacementL ?? null;
    const engineSize: string | null  = engineSizeL ? String(Math.round(engineSizeL * 1000)) : null;

    res.json({
      vin:         identity.vin        ?? vin.toUpperCase(),
      make:        identity.make       ?? null,
      model:       identity.model      ?? null,
      year:        identity.year       ? String(identity.year) : null,
      trim:        identity.trim       ?? null,
      bodyClass:   identity.bodyClass  ?? null,
      vehicleType,
      fuelType,
      engineSize,
      isEv,
    });
  } catch (err) {
    console.error("[VIN route] fetch error", err);
    res.status(502).json({ error: "Impossible de joindre le service VIN" });
  }
});

export default router;
