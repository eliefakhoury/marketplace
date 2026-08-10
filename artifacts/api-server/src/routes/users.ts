/**
 * @module routes/users
 *
 * Thin route registrations for user-management endpoints.
 * All business logic lives in `controllers/user.controller.ts`.
 *
 * Bug fixed: this file previously created a new `pino()` instance — it now
 * uses the shared request logger (`req.log`) surfaced by pino-http, which is
 * the correct pattern for per-request structured logging.
 */
import { Router, type IRouter } from "express";
import { requireAuth } from "../middlewares/auth";
import {
  handleUpdateMe,
  handleVerifyName,
  handleChangePhone,
  handleGetUserListings,
  handleRegisterDeviceToken,
  handleUnregisterDeviceToken,
  handleBlockUser,
  handleUnblockUser,
  handleReportUser,
} from "../controllers/user.controller";

const router: IRouter = Router();

/** PATCH /users/me — update profile fields */
router.patch("/users/me", requireAuth, handleUpdateMe);

/** POST /users/me/verify-name — save name + run mobile-registry check */
router.post("/users/me/verify-name", requireAuth, handleVerifyName);

/** POST /users/me/change-phone — change WhatsApp number with OTP verification */
router.post("/users/me/change-phone", requireAuth, handleChangePhone);

/** GET /users/:userId/listings — public seller profile listings */
router.get("/users/:userId/listings", handleGetUserListings);

/** POST /users/me/device-token — register Expo push token */
router.post("/users/me/device-token", requireAuth, handleRegisterDeviceToken);

/** DELETE /users/me/device-token — unregister push token */
router.delete("/users/me/device-token", requireAuth, handleUnregisterDeviceToken);

/** POST /users/:userId/block — block a user */
router.post("/users/:userId/block", requireAuth, handleBlockUser);

/** DELETE /users/:userId/block — unblock a user */
router.delete("/users/:userId/block", requireAuth, handleUnblockUser);

/** POST /users/:userId/report — report a user */
router.post("/users/:userId/report", requireAuth, handleReportUser);

export default router;
