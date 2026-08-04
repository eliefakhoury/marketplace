import { Router, type IRouter } from "express";
import healthRouter from "./health";
import authRouter from "./auth";
import usersRouter from "./users";
import listingsRouter from "./listings";
import dealersRouter from "./dealers";
import dealerOffersRouter from "./dealerOffers";
import bidsRouter from "./bids";
import paymentsRouter from "./payments";
import adminRouter from "./admin";
import storageRouter from "./storage";
import conversationsRouter from "./conversations";
import pushRouter from "./push";

const router: IRouter = Router();

router.use(healthRouter);
router.use(authRouter);
router.use(usersRouter);
router.use(listingsRouter);
router.use(dealerOffersRouter);
router.use(bidsRouter);
router.use(dealersRouter);
router.use(paymentsRouter);
router.use(adminRouter);
router.use(storageRouter);
router.use(conversationsRouter);
router.use(pushRouter);

export default router;
