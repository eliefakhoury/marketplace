import { Router, type IRouter } from "express";
import healthRouter from "./health";
import authRouter from "./auth";
import usersRouter from "./users";
import listingsRouter from "./listings";
import dealersRouter from "./dealers";
import dealerOffersRouter from "./dealerOffers";
import paymentsRouter from "./payments";
import adminRouter from "./admin";
import storageRouter from "./storage";
import conversationsRouter from "./conversations";
import pushRouter from "./push";
import notificationsRouter from "./notifications";
import verificationRouter from "./verification";
import vinRouter from "./vin";
import procurationsRouter from "./procurations";
import bookingsRouter from "./bookings";

const router: IRouter = Router();

router.use(healthRouter);
router.use(authRouter);
router.use(usersRouter);
router.use(listingsRouter);
router.use(dealerOffersRouter);
router.use(dealersRouter);
router.use(paymentsRouter);
router.use(adminRouter);
router.use(storageRouter);
router.use(conversationsRouter);
router.use(pushRouter);
router.use(notificationsRouter);
router.use(verificationRouter);
router.use(vinRouter);
router.use(procurationsRouter);
router.use(bookingsRouter);

export default router;
