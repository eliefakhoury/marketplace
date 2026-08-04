import { RekognitionClient, CompareFacesCommand } from "@aws-sdk/client-rekognition";
import { TextractClient, DetectDocumentTextCommand } from "@aws-sdk/client-textract";

// Rekognition: use configured region (eu-west-3 / Paris has it)
const rekognitionRegion = process.env.AWS_REGION ?? "eu-west-1";
// Textract: NOT available in eu-west-3 — fall back to eu-west-1 (Ireland)
const TEXTRACT_REGIONS_WITH_SUPPORT = new Set([
  "us-east-1","us-east-2","us-west-2","eu-west-1","eu-west-2",
  "ap-southeast-1","ap-southeast-2","ap-northeast-1","ca-central-1",
]);
const textractRegion = TEXTRACT_REGIONS_WITH_SUPPORT.has(rekognitionRegion)
  ? rekognitionRegion
  : "eu-west-1";

let _rekognition: RekognitionClient | null = null;
let _textract: TextractClient | null = null;

function getRekognition() {
  if (!_rekognition) _rekognition = new RekognitionClient({ region: rekognitionRegion });
  return _rekognition;
}

function getTextract() {
  if (!_textract) _textract = new TextractClient({ region: textractRegion });
  return _textract;
}

export function isAwsConfigured(): boolean {
  return !!(
    process.env.AWS_ACCESS_KEY_ID &&
    process.env.AWS_SECRET_ACCESS_KEY &&
    process.env.AWS_REGION
  );
}

/** Strip data-URL prefix and return raw image bytes */
function imageBytes(dataUrl: string): Uint8Array {
  const b64 = dataUrl.includes(",") ? dataUrl.split(",")[1] : dataUrl;
  return Buffer.from(b64, "base64");
}

/**
 * Compare a selfie to an ID card photo using Amazon Rekognition.
 * Returns a similarity score from 0 to 100.
 * AWS recommends >= 80 for standard identity verification.
 */
export async function compareFaces(
  selfie: string,
  idCard: string
): Promise<{ similarity: number; faceFound: boolean }> {
  const res = await getRekognition().send(
    new CompareFacesCommand({
      SourceImage: { Bytes: imageBytes(selfie) },
      TargetImage: { Bytes: imageBytes(idCard) },
      SimilarityThreshold: 0, // Return all matches; we apply our own threshold
    })
  );

  const match = res.FaceMatches?.[0];
  if (!match) {
    return { similarity: 0, faceFound: (res.UnmatchedFaces?.length ?? 0) > 0 };
  }
  return { similarity: match.Similarity ?? 0, faceFound: true };
}

/** Extract top-to-bottom LINE blocks from a Textract response */
async function extractLines(dataUrl: string): Promise<string[]> {
  const res = await getTextract().send(
    new DetectDocumentTextCommand({
      Document: { Bytes: imageBytes(dataUrl) },
    })
  );

  return (res.Blocks ?? [])
    .filter((b) => b.BlockType === "LINE" && b.Text)
    .sort(
      (a, b) =>
        (a.Geometry?.BoundingBox?.Top ?? 0) - (b.Geometry?.BoundingBox?.Top ?? 0)
    )
    .map((b) => b.Text!);
}

/**
 * Extract the owner's full name from a West-African / French ID card.
 * Looks for NOM and PRÉNOM(S) label rows in the OCR output.
 */
export async function extractIdCardName(idCard: string): Promise<string> {
  const lines = await extractLines(idCard);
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

  // Trim multi-word first names to first token to avoid "ROLAND JEAN MARC" issues
  const trimmedFirst = firstName.split(/\s+/)[0] ?? "";
  return [lastName, trimmedFirst].filter(Boolean).join(" ").trim();
}

/**
 * Extract the vehicle owner name from a French / West-African carte grise.
 * Field C.1 = Titulaire (person or company name).
 */
export async function extractCarteGriseName(carteGrise: string): Promise<string> {
  const lines = await extractLines(carteGrise);

  // Strategy 1: find a line starting with C.1 or C1
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (/^C\.?1\b/i.test(line)) {
      const inline = line.replace(/^C\.?1[:\s]*/i, "").trim();
      if (inline) return inline;
      const next = lines[i + 1]?.trim();
      if (next) return next;
    }
  }

  // Strategy 2: find a line with "TITULAIRE" label
  for (let i = 0; i < lines.length; i++) {
    const upper = lines[i].trim().toUpperCase();
    if (upper === "TITULAIRE" || upper.startsWith("TITULAIRE ") || upper.startsWith("TITULAIRE:")) {
      const inline = lines[i].replace(/^TITULAIRE[:\s]*/i, "").trim();
      if (inline) return inline;
      const next = lines[i + 1]?.trim();
      if (next) return next;
    }
  }

  return "";
}
