import { Router } from "express";
import { eq } from "drizzle-orm";
import { db, usersTable } from "@workspace/db";
import { requireAuth, type AuthenticatedRequest } from "../middlewares/auth";
import {
  isIdAnalyzerConfigured,
  scanForVerification,
  scanCarteGrise,
  fuzzyNameMatch,
  verifyIdaWebhookSignature,
} from "../lib/idAnalyzer";
import pino from "pino";

const logger = pino();
const router = Router();

// ── GET /verification/status ─────────────────────────────────────────────────
router.get(
  "/verification/status",
  requireAuth,
  async (req, res): Promise<void> => {
    const user = (req as AuthenticatedRequest).user;
    res.json({
      configured: isIdAnalyzerConfigured(),
      verified: !!(user.identityVerifiedAt),
      verifiedAt: user.identityVerifiedAt ?? null,
      verifiedName: user.verifiedName ?? null,
      pendingReview: user.verificationPendingReview ?? false,
    });
  }
);

// ── POST /verification/submit ────────────────────────────────────────────────
// Receives selfie + ID document + carte grise as base64 data-URLs.
// Runs IDAnalyzer scan for biometric match, then OCR on carte grise,
// cross-checks names, and marks user verified on success.
router.post(
  "/verification/submit",
  requireAuth,
  async (req, res): Promise<void> => {
    const user = (req as AuthenticatedRequest).user;

    if (!isIdAnalyzerConfigured()) {
      // Not configured — auto-verify so the flow is never blocked in dev
      await db
        .update(usersTable)
        .set({ identityVerifiedAt: new Date(), verifiedName: user.name ?? "Non configuré" })
        .where(eq(usersTable.id, user.id));
      res.json({ verified: true, skipped: true });
      return;
    }

    const { selfie, idFront, idBack, carteGrise } = req.body as {
      selfie?: string;
      idFront?: string;
      idBack?: string;
      carteGrise?: string;
    };

    if (!selfie || !idFront || !carteGrise) {
      res.status(400).json({ error: "selfie, idFront and carteGrise are required" });
      return;
    }

    // 1 — Run ID + selfie biometric scan and carte grise OCR in parallel
    let idResult, cgResult;
    try {
      [idResult, cgResult] = await Promise.all([
        scanForVerification({ idFront, idBack, selfie }),
        scanCarteGrise({ image: carteGrise }),
      ]);
    } catch (err: unknown) {
      logger.error({ err }, "IDAnalyzer scan failed");
      res.status(502).json({ error: "Scan service unavailable. Please try again." });
      return;
    }

    logger.info(
      {
        userId: user.id,
        idDecision: idResult.decision,
        idName: idResult.resolvedName,
        cgName: cgResult.resolvedName,
        biometricScore: idResult.biometricScore,
        warnings: idResult.warnings,
      },
      "Verification scans completed"
    );

    // 2 — Check biometric result.
    // Require IDAnalyzer to accept/review AND a minimum face-compare score of 0.65.
    // A score below 0.65 (even with decision "accept") is too uncertain to auto-verify.
    const MIN_FACE_SCORE = 0.65;
    const score = idResult.biometricScore;
    const idaDecisionOk = idResult.decision === "accept" || idResult.decision === "review";
    const scoreTooLow = score !== undefined && score < MIN_FACE_SCORE;
    const biometricPassed = idaDecisionOk && !scoreTooLow;

    logger.info(
      { userId: user.id, idaDecision: idResult.decision, score, scoreTooLow, biometricPassed },
      "Biometric check"
    );

    if (!biometricPassed) {
      const reviewReason = scoreTooLow
        ? `Face compare score too low: ${score?.toFixed(3)} (minimum ${MIN_FACE_SCORE})`
        : idResult.warnings.length > 0
          ? idResult.warnings.join("; ")
          : `IDAnalyzer decision: ${idResult.decision}` +
            (score !== undefined ? ` (score: ${score})` : "");

      try {
        await db
          .update(usersTable)
          .set({
            verificationPendingReview: true,
            verificationReviewReason: reviewReason,
            smileJobId: idResult.transactionId,
          })
          .where(eq(usersTable.id, user.id));
      } catch (err) {
        logger.error({ err }, "Failed to save pending review state");
      }

      if (scoreTooLow) {
        res.json({
          verified: false,
          pendingReview: false,
          reason: "biometric_failed",
          message:
            "La correspondance entre votre selfie et votre pièce d'identité est insuffisante. " +
            "Assurez-vous que votre visage est bien éclairé, centré, et réessayez.",
        });
      } else {
        res.json({
          verified: false,
          pendingReview: true,
          reason: "biometric_failed",
          message:
            "Votre vérification est en cours d'examen par notre équipe. " +
            "Vous recevrez une confirmation dans les 24 heures.",
        });
      }
      return;
    }

    // 3 — Cross-check name on carte grise vs name on ID
    const idName = idResult.resolvedName;
    const cgName = cgResult.resolvedName;

    // If the carte grise OCR returned nothing, we cannot verify ownership —
    // send to manual review instead of silently passing.
    if (!cgName) {
      logger.warn(
        { userId: user.id, idName, cgDecision: cgResult.decision, warnings: cgResult.warnings },
        "Carte grise OCR returned no owner name — queuing for manual review"
      );
      try {
        await db
          .update(usersTable)
          .set({
            verificationPendingReview: true,
            verificationReviewReason: "Carte grise owner name could not be read automatically",
            smileJobId: idResult.transactionId,
          })
          .where(eq(usersTable.id, user.id));
      } catch (err) {
        logger.error({ err }, "Failed to save pending review state");
      }
      res.json({
        verified: false,
        pendingReview: true,
        reason: "cg_ocr_failed",
        message:
          "Nous n'avons pas pu lire le nom du propriétaire sur votre carte grise. " +
          "Votre dossier a été transmis à notre équipe pour vérification manuelle sous 24 h.",
      });
      return;
    }

    const nameMatch = fuzzyNameMatch(idName, cgName);

    if (!nameMatch) {
      res.json({
        verified: false,
        reason: "name_mismatch",
        message:
          `Le nom sur la carte grise (${cgName}) ne correspond pas au nom sur votre pièce d'identité (${idName}). ` +
          "Vous devez être le propriétaire du véhicule.",
        idName,
        cgName,
      });
      return;
    }

    // 4 — All checks passed — mark user verified
    const verifiedName = idName || user.name || "Vérifié";
    try {
      await db
        .update(usersTable)
        .set({
          identityVerifiedAt: new Date(),
          verifiedName,
          smileJobId: idResult.transactionId,
        })
        .where(eq(usersTable.id, user.id));
    } catch (err: unknown) {
      logger.error({ err }, "Failed to save verification result");
      res.status(500).json({ error: "Database error" });
      return;
    }

    logger.info({ userId: user.id, verifiedName }, "User identity verified");
    res.json({
      verified: true,
      verifiedName,
      biometricScore: idResult.biometricScore,
      idName,
      cgName,
    });
  }
);

// ── POST /verification/webhook ────────────────────────────────────────────────
// IDAnalyzer async event notifications (e.g. manual review outcomes).
router.post("/verification/webhook", async (req, res): Promise<void> => {
  const rawBody = (req as import("express").Request & { rawBody?: Buffer }).rawBody;
  const signature = req.headers["x-ida-signature"] as string | undefined;
  const timestamp = req.headers["x-ida-timestamp"] as string | undefined;

  if (!verifyIdaWebhookSignature(rawBody ?? Buffer.alloc(0), signature, timestamp)) {
    logger.warn("IDAnalyzer webhook: invalid signature");
    res.status(400).json({ error: "Invalid signature" });
    return;
  }

  const body = req.body as {
    event?: string;
    transactionId?: string;
    decision?: string;
    data?: { customData?: string };
  };

  logger.info(
    { event: body.event, transactionId: body.transactionId, decision: body.decision },
    "IDAnalyzer webhook received"
  );

  // Only act on manual review decisions that flip to "accept"
  if (
    (body.event === "update" || body.event === "new") &&
    body.decision === "accept" &&
    body.data?.customData
  ) {
    const userId = parseInt(body.data.customData, 10);
    if (!isNaN(userId)) {
      await db
        .update(usersTable)
        .set({ identityVerifiedAt: new Date() })
        .where(eq(usersTable.id, userId))
        .catch((err) => logger.error({ err }, "Webhook DB update failed"));
    }
  }

  res.json({ success: true });
});

export default router;
