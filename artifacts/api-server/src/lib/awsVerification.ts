import {
  RekognitionClient,
  CompareFacesCommand,
  DetectTextCommand,
} from "@aws-sdk/client-rekognition";
import {
  TextractClient,
  DetectDocumentTextCommand,
} from "@aws-sdk/client-textract";

// Both services in us-east-2 (Ohio) — confirmed working for this account.
const REGION = "us-east-2";

let _rekognition: RekognitionClient | null = null;
let _textract: TextractClient | null = null;

function getRekognition() {
  if (!_rekognition) _rekognition = new RekognitionClient({ region: REGION });
  return _rekognition;
}

function getTextract() {
  if (!_textract) _textract = new TextractClient({ region: REGION });
  return _textract;
}

export function isAwsConfigured(): boolean {
  return !!(process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY);
}

/** Strip data-URL prefix and return raw base64 string + mime type */
function parseDataUrl(dataUrl: string): { base64: string; mimeType: string } {
  if (dataUrl.includes(",")) {
    const [header, base64] = dataUrl.split(",");
    const mimeType = header.match(/data:([^;]+)/)?.[1] ?? "image/jpeg";
    return { base64, mimeType };
  }
  return { base64: dataUrl, mimeType: "image/jpeg" };
}

/** Strip data-URL prefix and return raw image bytes */
function imageBytes(dataUrl: string): Uint8Array {
  const { base64 } = parseDataUrl(dataUrl);
  return Buffer.from(base64, "base64");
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

/**
 * Run AWS Textract DetectDocumentText and return all LINE blocks sorted
 * top-to-bottom by vertical position on the page.
 */
async function textractLines(dataUrl: string): Promise<string[]> {
  const bytes = imageBytes(dataUrl);
  const res = await getTextract().send(
    new DetectDocumentTextCommand({ Document: { Bytes: bytes } })
  );
  return (res.Blocks ?? [])
    .filter((b) => b.BlockType === "LINE")
    .sort(
      (a, b) =>
        (a.Geometry?.BoundingBox?.Top ?? 0) -
        (b.Geometry?.BoundingBox?.Top ?? 0)
    )
    .map((b) => b.Text ?? "");
}

/**
 * Extract the owner's full name from a West-African / French ID card.
 * Uses AWS Textract to read all text, then finds NOM + PRÉNOM(S) fields.
 */
export async function extractIdCardName(idCard: string): Promise<string> {
  const lines = await textractLines(idCard);

  let lastName = "";
  let firstName = "";

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i].trim();
    const upper = raw.toUpperCase();

    // NOM on its own line or "NOM: VALUE" on the same line
    if (/^NOM\b/.test(upper) && !lastName) {
      const inline = raw.replace(/^NOM[:\s]*/i, "").trim();
      lastName = inline || lines[i + 1]?.trim() || "";
    }

    // PRÉNOMS / PRÉNOM / PRENOMS / PRENOM
    if (/^PRÉNOMS?\b/i.test(upper) || /^PRENOMS?\b/i.test(upper)) {
      if (!firstName) {
        const inline = raw.replace(/^PRÉNOMS?[:\s]*/i, "").replace(/^PRENOMS?[:\s]*/i, "").trim();
        firstName = inline || lines[i + 1]?.trim() || "";
      }
    }
  }

  if (!lastName && !firstName) return "";
  return [lastName, firstName].filter(Boolean).join(" ").trim();
}

/**
 * Normalise a plate string for comparison: uppercase, strip spaces/dashes/dots.
 * "CI 1234 AB", "CI-1234-AB", and "CI1234AB" all normalise to "CI1234AB".
 */
export function normalizePlate(raw: string): string {
  return raw.toUpperCase().replace(/[\s\-\.]/g, "");
}

/** Return true if two plate strings refer to the same plate, ignoring spaces/dashes. */
export function platesMatch(a: string, b: string): boolean {
  return normalizePlate(a) === normalizePlate(b);
}

/**
 * Extract the vehicle registration number from a carte grise using Textract.
 * Field "A" = immatriculation on both French mainland and Ivorian documents.
 */
export async function extractPlateNumber(carteGrise: string): Promise<string> {
  const lines = await textractLines(carteGrise);

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i].trim();

    // Ivorian / West-African: "NUMÉRO D'IMMATRICULATION", "N° D'IMMATRICULATION",
    // "NUMERO D'IMMATRICULE", "N° IMMATRICULATION", etc.
    if (/NUM[EÉ]RO?\s+D.IMMATRICUL/i.test(raw) || /N°\s*D.IMMATRICUL/i.test(raw)) {
      const inline = raw.replace(/.*N(UMERO?|°)[^:]*[:\s]+/i, "").trim();
      if (inline) return normalizePlate(inline);
      // Value may be on the next line
      for (let j = i + 1; j <= i + 2 && j < lines.length; j++) {
        const next = lines[j].trim();
        if (/^[A-Z0-9][\w\s\-]{2,10}[A-Z0-9]$/i.test(next)) return normalizePlate(next);
      }
    }

    // French mainland field code "A" — "A XXXXX" or "A: XXXXX"
    const aField = raw.match(/^A[:\s]+(.+)/i);
    if (aField) {
      const candidate = aField[1].trim();
      if (/^[A-Z0-9\-\s]{4,12}$/i.test(candidate)) return normalizePlate(candidate);
    }

    // Generic "IMMATRICULATION …" label fallback
    if (/^IMMATRICULATION\b/i.test(raw)) {
      const inline = raw.replace(/^IMMATRICULATION[:\s]*/i, "").trim();
      if (inline) return normalizePlate(inline);
      if (i + 1 < lines.length) return normalizePlate(lines[i + 1].trim());
    }
  }

  return "";
}

/**
 * Detect licence-plate-like text strings in a natural vehicle photo using
 * Rekognition DetectText (designed for scene text, not scanned documents).
 * Returns all candidate plate strings, normalised, sorted by confidence.
 */
export async function detectPlatesInPhoto(photoBytes: Buffer): Promise<string[]> {
  const res = await getRekognition().send(
    new DetectTextCommand({ Image: { Bytes: photoBytes } })
  );

  return (res.TextDetections ?? [])
    .filter(
      (d) =>
        d.Type === "LINE" &&
        (d.Confidence ?? 0) >= 60 &&
        // Plate-shaped: 4–12 chars, alphanumeric + dashes/spaces
        /^[A-Z0-9][\w\s\-]{2,10}[A-Z0-9]$/i.test((d.DetectedText ?? "").trim())
    )
    .sort((a, b) => (b.Confidence ?? 0) - (a.Confidence ?? 0))
    .map((d) => normalizePlate(d.DetectedText!.trim()));
}

/**
 * Extract the vehicle owner name from a French / West-African carte grise.
 * Field C.1 = Titulaire (person or company name).
 * Uses AWS Textract to read all text, then locates the C.1 field.
 */
export async function extractCarteGriseName(carteGrise: string): Promise<string> {
  const lines = await textractLines(carteGrise);

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i].trim();

    // Ivorian format: "IDENTITÉ DU PROPRIÉTAIRE" or "IDENTITE DU PROPRIETAIRE"
    if (/IDENTIT[EÉ]\s+DU\s+PROPRI[EÉ]TAIRE/i.test(raw)) {
      const inline = raw.replace(/.*IDENTIT[EÉ]\s+DU\s+PROPRI[EÉ]TAIRE[:\s]*/i, "").trim();
      if (inline) return inline;
      if (i + 1 < lines.length) return lines[i + 1].trim();
    }

    // French mainland format: "C.1 FALL MAMADOU" on same line, or "C.1" then next line
    if (/\bC\.?1\b/i.test(raw)) {
      const inline = raw.replace(/.*\bC\.?1[:\s]*/i, "").trim();
      if (inline) return inline;
      if (i + 1 < lines.length) return lines[i + 1].trim();
    }

    // Generic fallback: "TITULAIRE" label
    if (/^TITULAIRE\b/i.test(raw)) {
      const inline = raw.replace(/^TITULAIRE[:\s]*/i, "").trim();
      if (inline) return inline;
      if (i + 1 < lines.length) return lines[i + 1].trim();
    }
  }

  return "";
}
