import { RekognitionClient, CompareFacesCommand } from "@aws-sdk/client-rekognition";
import { createWorker } from "tesseract.js";

// Rekognition on us-east-1 — confirmed reachable from this environment
const rekognitionRegion = "us-east-1";

let _rekognition: RekognitionClient | null = null;
function getRekognition() {
  if (!_rekognition) _rekognition = new RekognitionClient({ region: rekognitionRegion });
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
 * Compare a selfie to an ID card photo using Amazon Rekognition.
 * Returns similarity 0–100. Minimum recommended: 80.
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

/** Run Tesseract OCR on a base64 data-URL image. Returns all lines of text. */
async function ocrLines(dataUrl: string): Promise<string[]> {
  const worker = await createWorker("fra+eng");
  try {
    const buf = Buffer.from(
      dataUrl.includes(",") ? dataUrl.split(",")[1] : dataUrl,
      "base64"
    );
    const { data } = await worker.recognize(buf);
    return data.text
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
  } finally {
    await worker.terminate();
  }
}

/**
 * Extract the owner's full name from a West-African / French ID card.
 * Looks for NOM and PRÉNOM(S) label rows.
 */
export async function extractIdCardName(idCard: string): Promise<string> {
  const lines = await ocrLines(idCard);
  let lastName = "";
  let firstName = "";

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const upper = raw.toUpperCase();

    if (/^NOM[:\s]*$/.test(upper)) {
      lastName = lines[i + 1] ?? "";
    } else if (/^NOM[:\s]+/.test(upper)) {
      lastName = raw.replace(/^NOM[:\s]*/i, "").trim();
    }

    if (/^PR[EÉ]NOMS?[:\s]*$/.test(upper)) {
      firstName = lines[i + 1] ?? "";
    } else if (/^PR[EÉ]NOMS?[:\s]+/.test(upper)) {
      firstName = raw.replace(/^PR[EÉ]NOMS?[:\s]*/i, "").trim();
    }
  }

  // Use only first token of first name to avoid multi-word noise
  const trimmedFirst = firstName.split(/\s+/)[0] ?? "";
  return [lastName, trimmedFirst].filter(Boolean).join(" ").trim();
}

/**
 * Extract the vehicle owner name from a French / West-African carte grise.
 * Field C.1 = Titulaire.
 */
export async function extractCarteGriseName(carteGrise: string): Promise<string> {
  const lines = await ocrLines(carteGrise);

  // Strategy 1: line starting with C.1 or C1
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^C\.?1\b/i.test(line)) {
      const inline = line.replace(/^C\.?1[:\s]*/i, "").trim();
      if (inline) return inline;
      if (lines[i + 1]) return lines[i + 1];
    }
  }

  // Strategy 2: TITULAIRE label
  for (let i = 0; i < lines.length; i++) {
    const upper = lines[i].toUpperCase();
    if (upper === "TITULAIRE" || upper.startsWith("TITULAIRE ") || upper.startsWith("TITULAIRE:")) {
      const inline = lines[i].replace(/^TITULAIRE[:\s]*/i, "").trim();
      if (inline) return inline;
      if (lines[i + 1]) return lines[i + 1];
    }
  }

  return "";
}
