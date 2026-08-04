import {
  RekognitionClient,
  CompareFacesCommand,
  DetectTextCommand,
} from "@aws-sdk/client-rekognition";
import pino from "pino";

const logger = pino();

// Both services on us-east-2 (Ohio) — matches user's active AWS console region.
const REGION = "us-east-2";

let _rekognition: RekognitionClient | null = null;

function getRekognition() {
  if (!_rekognition) _rekognition = new RekognitionClient({ region: REGION });
  return _rekognition;
}

export function isAwsConfigured(): boolean {
  return !!(process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY);
}

/** Strip data-URL prefix and return raw image bytes */
function imageBytes(dataUrl: string): Uint8Array {
  const b64 = dataUrl.includes(",") ? dataUrl.split(",")[1] : dataUrl;
  return Buffer.from(b64, "base64");
}

/**
 * Compare a selfie to an ID card photo using Amazon Rekognition CompareFaces.
 * Returns similarity 0–100. Require ≥ 80 for a confident match.
 */
export async function compareFaces(
  selfie: string,
  idCard: string
): Promise<{ similarity: number; faceFound: boolean }> {
  const res = await getRekognition().send(
    new CompareFacesCommand({
      SourceImage: { Bytes: imageBytes(selfie) },
      TargetImage: { Bytes: imageBytes(idCard) },
      SimilarityThreshold: 0,
    })
  );
  const match = res.FaceMatches?.[0];
  if (!match) {
    return { similarity: 0, faceFound: (res.UnmatchedFaces?.length ?? 0) > 0 };
  }
  return { similarity: match.Similarity ?? 0, faceFound: true };
}

/** Extract top-to-bottom LINE detections from Rekognition DetectText */
async function extractLines(dataUrl: string, label = "doc"): Promise<string[]> {
  const bytes = imageBytes(dataUrl);
  logger.info({ label, imageSizeKB: Math.round(bytes.length / 1024) }, "DetectText request");
  const res = await getRekognition().send(
    new DetectTextCommand({
      Image: { Bytes: bytes },
    })
  );
  const lines = (res.TextDetections ?? [])
    .filter((t) => t.Type === "LINE" && t.DetectedText)
    .sort(
      (a, b) =>
        (a.Geometry?.BoundingBox?.Top ?? 0) - (b.Geometry?.BoundingBox?.Top ?? 0)
    )
    .map((t) => t.DetectedText!);
  logger.info({ label, lines }, "DetectText raw lines");
  return lines;
}

/**
 * Extract the owner's full name from a West-African / French ID card.
 * Looks for NOM and PRÉNOM(S) label rows in the OCR output.
 */
export async function extractIdCardName(idCard: string): Promise<string> {
  const lines = await extractLines(idCard, "id-card");
  let lastName = "";
  let firstName = "";

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i].trim();
    const upper = raw.toUpperCase();

    if (/^NOM[:\s]*$/.test(upper)) {
      lastName = lines[i + 1]?.trim() ?? "";
    } else if (/^NOM[:\s]+/.test(upper)) {
      lastName = raw.replace(/^NOM[:\s]*/i, "").trim();
    }

    if (/^PR[EÉ]NOMS?[:\s]*$/.test(upper)) {
      firstName = lines[i + 1]?.trim() ?? "";
    } else if (/^PR[EÉ]NOMS?[:\s]+/.test(upper)) {
      firstName = raw.replace(/^PR[EÉ]NOMS?[:\s]*/i, "").trim();
    }
  }

  const trimmedFirst = firstName.split(/\s+/)[0] ?? "";
  return [lastName, trimmedFirst].filter(Boolean).join(" ").trim();
}

/**
 * Extract the vehicle owner name from a French / West-African carte grise.
 * Field C.1 = Titulaire (person or company name).
 */
export async function extractCarteGriseName(carteGrise: string): Promise<string> {
  const lines = await extractLines(carteGrise, "carte-grise");

  // Strategy 1: line starting with C.1 or C1
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (/^C\.?1\b/i.test(line)) {
      const inline = line.replace(/^C\.?1[:\s]*/i, "").trim();
      if (inline) return inline;
      if (lines[i + 1]) return lines[i + 1].trim();
    }
  }

  // Strategy 2: TITULAIRE label
  for (let i = 0; i < lines.length; i++) {
    const upper = lines[i].trim().toUpperCase();
    if (
      upper === "TITULAIRE" ||
      upper.startsWith("TITULAIRE ") ||
      upper.startsWith("TITULAIRE:")
    ) {
      const inline = lines[i].replace(/^TITULAIRE[:\s]*/i, "").trim();
      if (inline) return inline;
      if (lines[i + 1]) return lines[i + 1].trim();
    }
  }

  return "";
}
