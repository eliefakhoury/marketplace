/**
 * @module routes/vin
 *
 * Thin route registration for the VIN decoding endpoint.
 * All logic lives in `controllers/vin.controller.ts`.
 *
 * This route is intentionally PUBLIC (no requireAuth) so the VIN scanner
 * works before the user has logged in — required during the listing creation
 * flow before an account exists.
 */
import { Router, type IRouter } from "express";
import { handleVinDecode } from "../controllers/vin.controller";

const router: IRouter = Router();

/** GET /vin/:vin — decode a VIN using GlobalVIN (primary) then NHTSA (fallback) */
router.get("/vin/:vin", handleVinDecode);

export default router;
