import { Router } from "express";
import { eq } from "drizzle-orm";
import { db, usersTable } from "@workspace/db";
import { requireAuth, type AuthenticatedRequest } from "../middlewares/auth";
import {
  isAwsConfigured,
  compareFaces,
  extractIdCardName,
  extractCarteGriseName,
  extractPlateNumber,
  detectPlatesInPhoto,
  platesMatch,
} from "../lib/awsVerification";
import { ObjectStorageService } from "../lib/objectStorage";
import { fuzzyNameMatch } from "../lib/idAnalyzer";
import pino from "pino";

const objectStorageService = new ObjectStorageService();

const logger = pino();
const router = Router();

// Minimum Rekognition similarity score (0–100) to accept a face match.
// AWS recommends ≥ 80 for standard identity verification.
const MIN_FACE_SIMILARITY = 80;

// ── GET /verification/status ─────────────────────────────────────────────────
router.get(
  "/verification/status",
  requireAuth,
  async (req, res): Promise<void> => {
    const user = (req as AuthenticatedRequest).user;
    res.json({
      configured: isAwsConfigured(),
      verified: !!(user.identityVerifiedAt),
      verifiedAt: user.identityVerifiedAt ?? null,
      verifiedName: user.verifiedName ?? null,
      pendingReview: user.verificationPendingReview ?? false,
    });
  }
);

// ── POST /verification/submit ────────────────────────────────────────────────
// Receives selfie + ID document + carte grise as base64 data-URLs.
// 1. Rekognition: compare selfie face vs. ID card face photo
// 2. Textract: read owner name off ID card
// 3. Textract: read owner name (C.1) off carte grise
// 4. Cross-check that the two names match
router.post(
  "/verification/submit",
  requireAuth,
  async (req, res): Promise<void> => {
    const user = (req as AuthenticatedRequest).user;

    if (!isAwsConfigured()) {
      // AWS not configured — auto-verify so dev is never blocked
      await db
        .update(usersTable)
        .set({ identityVerifiedAt: new Date(), verifiedName: user.name ?? "Non configuré" })
        .where(eq(usersTable.id, user.id));
      res.json({ verified: true, skipped: true });
      return;
    }

    const { selfie, idFront, carteGrise, mode, ownerIdFront, procuration, vehiclePhotoPaths } = req.body as {
      selfie?: string;
      idFront?: string;
      idBack?: string;
      carteGrise?: string;
      mode?: 'owner' | 'representative';
      ownerIdFront?: string;
      procuration?: string;
      vehiclePhotoPaths?: string[];
    };

    const isRepresentative = mode === 'representative';

    if (!selfie || !idFront || !carteGrise) {
      res.status(400).json({ error: "selfie, idFront and carteGrise are required" });
      return;
    }

    if (isRepresentative && (!ownerIdFront || !procuration)) {
      res.status(400).json({ error: "ownerIdFront and procuration are required for representative mode" });
      return;
    }

    // ── Step 1: face comparison + OCR in parallel ────────────────────────────
    let faceResult: { similarity: number; faceFound: boolean };
    let idName: string;
    let cgName: string;

    const SCAN_TIMEOUT_MS = 30_000;
    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("verification_timeout")), SCAN_TIMEOUT_MS)
    );

    // For representative mode, match selfie against the rep's own ID (idFront),
    // but extract the name from the owner's ID card (ownerIdFront).
    const idDocForNameOcr = isRepresentative ? ownerIdFront! : idFront;

    try {
      [faceResult, idName, cgName] = await Promise.race([
        Promise.all([
          compareFaces(selfie, idFront),
          extractIdCardName(idDocForNameOcr),
          extractCarteGriseName(carteGrise),
        ]),
        timeoutPromise,
      ]);
    } catch (err: unknown) {
      const isTimeout = err instanceof Error && err.message === "verification_timeout";
      if (isTimeout) {
        logger.warn({ userId: user.id }, "Verification scan timed out after 30s");
        res.status(504).json({ error: "La vérification a pris trop de temps. Veuillez réessayer." });
      } else {
        logger.error({ err }, "AWS verification scan failed");
        res.status(502).json({ error: "Service de vérification indisponible. Veuillez réessayer." });
      }
      return;
    }

    logger.info(
      {
        userId: user.id,
        faceSimilarity: faceResult.similarity,
        faceFound: faceResult.faceFound,
        idName,
        cgName,
      },
      "AWS verification scans completed"
    );

    // ── Step 2: enforce minimum face similarity ──────────────────────────────
    if (faceResult.similarity < MIN_FACE_SIMILARITY) {
      const reason = !faceResult.faceFound
        ? "Aucun visage détecté sur votre selfie ou votre pièce d'identité."
        : `Score de ressemblance insuffisant : ${Math.round(faceResult.similarity)} % (minimum ${MIN_FACE_SIMILARITY} %).`;

      logger.warn(
        { userId: user.id, similarity: faceResult.similarity, faceFound: faceResult.faceFound },
        "Face match failed"
      );
      res.json({
        verified: false,
        pendingReview: false,
        reason: "biometric_failed",
        message:
          "La correspondance entre votre selfie et votre pièce d'identité est insuffisante. " +
          "Assurez-vous que votre visage est bien éclairé, centré, et réessayez.",
        debug: reason,
      });
      return;
    }

    // ── Step 3: require carte grise name ────────────────────────────────────
    if (!cgName) {
      logger.warn({ userId: user.id, idName }, "Carte grise OCR returned no owner name");
      try {
        await db
          .update(usersTable)
          .set({
            verificationPendingReview: true,
            verificationReviewReason: "Carte grise owner name could not be read automatically",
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

    // ── Step 4: plate number cross-check (best-effort, soft-fail) ───────────
    let plateFromCg = "";
    let photoPlates: string[] = [];
    try {
      const paths = (vehiclePhotoPaths ?? []).slice(0, 3); // check up to 3 photos
      [plateFromCg, ...photoPlates] = await Promise.all([
        extractPlateNumber(carteGrise),
        ...paths.map(async (objectPath) => {
          try {
            const file = await objectStorageService.getObjectEntityFile(objectPath);
            const response = await objectStorageService.downloadObject(file);
            const buf = Buffer.from(await response.arrayBuffer());
            const plates = await detectPlatesInPhoto(buf);
            return plates;
          } catch {
            return [] as string[];
          }
        }),
      ]);
    } catch (err) {
      logger.warn({ err }, "Plate check failed — skipping");
    }

    const allPhotoPlates = (photoPlates as (string | string[])[]).flat() as string[];
    if (
      plateFromCg &&
      allPhotoPlates.length > 0 &&
      !allPhotoPlates.some((p) => platesMatch(p, plateFromCg))
    ) {
      logger.warn({ userId: user.id, plateFromCg, allPhotoPlates }, "Plate mismatch");
      res.json({
        verified: false,
        reason: "plate_mismatch",
        message:
          `La plaque d'immatriculation sur la carte grise (${plateFromCg}) ne correspond pas ` +
          `à la plaque visible sur les photos du véhicule. Vérifiez que les photos correspondent bien à votre véhicule.`,
      });
      return;
    }

    logger.info(
      { userId: user.id, plateFromCg, photoPlates: allPhotoPlates },
      "Plate check passed"
    );

    // ── Step 5: cross-check names ────────────────────────────────────────────
    const nameMatch = !idName || fuzzyNameMatch(idName, cgName);

    if (!nameMatch) {
      logger.warn({ userId: user.id, idName, cgName }, "Name mismatch between ID and carte grise");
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

    // ── Step 6: representative mode — route to pending review ───────────────
    // Procuration must be reviewed manually; automatic checks are done.
    if (isRepresentative) {
      logger.info({ userId: user.id, idName, cgName }, "Representative verification — routing to pending review");
      try {
        await db
          .update(usersTable)
          .set({
            verificationPendingReview: true,
            verificationReviewReason: `representative_procuration: ownerName=${idName ?? "unknown"} cgName=${cgName}`,
          })
          .where(eq(usersTable.id, user.id));
      } catch (err) {
        logger.error({ err }, "Failed to save representative pending review state");
      }
      res.json({
        verified: false,
        pendingReview: true,
        message:
          "Les vérifications automatiques ont réussi. Votre dossier de procuration est transmis à notre équipe pour validation manuelle sous 24 h.",
      });
      return;
    }

    // ── Step 7: owner mode — mark user verified ──────────────────────────────
    const verifiedName = idName || user.name || "Vérifié";

    // Store selfie + ID images for future per-listing re-verification
    let verifiedSelfieKey: string | null = null;
    let verifiedIdKey: string | null = null;
    try {
      const selfieBuffer = Buffer.from(selfie.split(",")[1] ?? selfie, "base64");
      const idBuffer    = Buffer.from(idFront.split(",")[1] ?? idFront, "base64");
      [verifiedSelfieKey, verifiedIdKey] = await Promise.all([
        objectStorageService.uploadBuffer(`verifications/${user.id}/selfie.jpg`, selfieBuffer),
        objectStorageService.uploadBuffer(`verifications/${user.id}/id.jpg`,     idBuffer),
      ]);
    } catch (err) {
      // Non-fatal — verification still succeeds; re-verification will fall back gracefully
      logger.warn({ err, userId: user.id }, "Failed to store reference images; re-verification disabled for this user");
    }

    try {
      await db
        .update(usersTable)
        .set({
          identityVerifiedAt: new Date(),
          verifiedName,
          verificationPendingReview: false,
          verificationReviewReason: null,
          ...(verifiedSelfieKey ? { verifiedSelfieKey } : {}),
          ...(verifiedIdKey     ? { verifiedIdKey }     : {}),
        })
        .where(eq(usersTable.id, user.id));
    } catch (err: unknown) {
      logger.error({ err }, "Failed to save verification result");
      res.status(500).json({ error: "Database error" });
      return;
    }

    logger.info(
      { userId: user.id, verifiedName, faceSimilarity: faceResult.similarity, idName, cgName },
      "User identity verified"
    );
    res.json({
      verified: true,
      verifiedName,
      faceSimilarity: faceResult.similarity,
      idName,
      cgName,
    });
  }
);

// ── POST /verification/listing-check ────────────────────────────────────────
// Called during listing creation for already-verified sellers.
// Compares a fresh selfie + ID against the stored reference images from account
// verification — ensuring the person posting is the same one who originally verified.
router.post(
  "/verification/listing-check",
  requireAuth,
  async (req, res): Promise<void> => {
    const user = (req as AuthenticatedRequest).user;

    if (!isAwsConfigured()) {
      res.json({ passed: true, skipped: true });
      return;
    }

    const { selfie, idFront } = req.body as { selfie?: string; idFront?: string };

    if (!selfie || !idFront) {
      res.status(400).json({ error: "selfie and idFront are required" });
      return;
    }

    // Re-fetch user to get the stored keys (middleware user object may be stale)
    const [freshUser] = await db
      .select()
      .from(usersTable)
      .where(eq(usersTable.id, user.id))
      .limit(1);

    if (!freshUser?.verifiedSelfieKey || !freshUser?.verifiedIdKey) {
      // No reference images stored — skip comparison and allow through
      logger.warn({ userId: user.id }, "No reference images for listing re-verification — allowing through");
      res.json({ passed: true, skipped: true, reason: "no_reference" });
      return;
    }

    try {
      const [storedSelfieBuffer, storedIdBuffer] = await Promise.all([
        objectStorageService.downloadBufferBySubPath(freshUser.verifiedSelfieKey),
        objectStorageService.downloadBufferBySubPath(freshUser.verifiedIdKey),
      ]);

      // Convert stored buffers to data URLs so existing compareFaces helper can use them
      const storedSelfieDataUrl = `data:image/jpeg;base64,${storedSelfieBuffer.toString("base64")}`;
      const storedIdDataUrl     = `data:image/jpeg;base64,${storedIdBuffer.toString("base64")}`;

      const TIMEOUT_MS = 25_000;
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("timeout")), TIMEOUT_MS)
      );

      const [selfieVsStored, idVsStored] = await Promise.race([
        Promise.all([
          compareFaces(selfie, storedSelfieDataUrl),   // new selfie vs stored selfie
          compareFaces(idFront, storedIdDataUrl),       // new ID vs stored ID
        ]),
        timeoutPromise,
      ]);

      const MIN_SIMILARITY = 75; // slightly lower than account verification — same person, different photo conditions
      const selfiePassed = selfieVsStored.similarity >= MIN_SIMILARITY;
      const idPassed     = idVsStored.similarity     >= MIN_SIMILARITY;

      logger.info(
        { userId: user.id, selfieSimilarity: selfieVsStored.similarity, idSimilarity: idVsStored.similarity },
        "Listing re-verification scores"
      );

      if (!selfiePassed) {
        res.json({
          passed: false,
          reason: "selfie_mismatch",
          message: `La correspondance entre votre selfie actuel et celui enregistré lors de la vérification de votre compte est insuffisante (${Math.round(selfieVsStored.similarity)} %). Assurez-vous que votre visage est bien éclairé et réessayez.`,
          selfieSimilarity: selfieVsStored.similarity,
          idSimilarity: idVsStored.similarity,
        });
        return;
      }

      if (!idPassed) {
        res.json({
          passed: false,
          reason: "id_mismatch",
          message: `La pièce d'identité présentée ne correspond pas à celle enregistrée lors de la vérification de votre compte (${Math.round(idVsStored.similarity)} %).`,
          selfieSimilarity: selfieVsStored.similarity,
          idSimilarity: idVsStored.similarity,
        });
        return;
      }

      res.json({
        passed: true,
        selfieSimilarity: selfieVsStored.similarity,
        idSimilarity: idVsStored.similarity,
      });
    } catch (err: unknown) {
      const isTimeout = err instanceof Error && err.message === "timeout";
      logger.error({ err, userId: user.id }, "Listing re-verification failed");
      res.status(isTimeout ? 504 : 502).json({
        error: isTimeout
          ? "La vérification a pris trop de temps. Veuillez réessayer."
          : "Service de vérification indisponible. Veuillez réessayer.",
      });
    }
  }
);

export default router;
