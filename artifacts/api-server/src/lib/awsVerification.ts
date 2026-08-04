import {
  RekognitionClient,
  CompareFacesCommand,
} from "@aws-sdk/client-rekognition";
import { GoogleGenerativeAI } from "@google/generative-ai";

// Rekognition: us-east-2 (Ohio) — confirmed working for this account.
const REGION = "us-east-2";

let _rekognition: RekognitionClient | null = null;
let _gemini: GoogleGenerativeAI | null = null;

function getRekognition() {
  if (!_rekognition) _rekognition = new RekognitionClient({ region: REGION });
  return _rekognition;
}

function getGemini() {
  if (!_gemini) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) throw new Error("GEMINI_API_KEY not configured");
    _gemini = new GoogleGenerativeAI(apiKey);
  }
  return _gemini;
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
 * Ask Gemini to read a specific field from a document image.
 * Returns the extracted value as a plain string, or "" if not found.
 */
async function geminiExtract(dataUrl: string, prompt: string): Promise<string> {
  const { base64, mimeType } = parseDataUrl(dataUrl);
  const model = getGemini().getGenerativeModel({ model: "gemini-2.5-flash" });
  const result = await model.generateContent([
    {
      inlineData: { mimeType, data: base64 },
    },
    { text: prompt },
  ]);
  return result.response.text().trim();
}

/**
 * Extract the owner's full name from a West-African / French ID card.
 * Uses Gemini vision to read NOM + PRÉNOM(S) fields.
 */
export async function extractIdCardName(idCard: string): Promise<string> {
  const raw = await geminiExtract(
    idCard,
    `This is a photo of a West-African or French national identity card.
Extract the person's full name (NOM + PRÉNOM or PRÉNOMS fields).
Reply with ONLY the name in the format: LASTNAME FIRSTNAME
If you cannot read the name clearly, reply with exactly: UNKNOWN`
  );
  if (!raw || raw.toUpperCase() === "UNKNOWN") return "";
  // Strip any accidental label prefixes like "NOM: FALL PRÉNOM: MAMADOU"
  return raw.replace(/^(NOM|PRÉNOM[S]?)[:\s]*/i, "").trim();
}

/**
 * Extract the vehicle owner name from a French / West-African carte grise.
 * Field C.1 = Titulaire (person or company name).
 * Uses Gemini vision to read the C.1 field directly.
 */
export async function extractCarteGriseName(carteGrise: string): Promise<string> {
  const raw = await geminiExtract(
    carteGrise,
    `This is a photo of a French or West-African vehicle registration certificate (carte grise / certificat d'immatriculation).
Find field C.1 (Titulaire — the registered owner's name).
Reply with ONLY the owner's name as it appears on the document.
If you cannot read field C.1 clearly, reply with exactly: UNKNOWN`
  );
  if (!raw || raw.toUpperCase() === "UNKNOWN") return "";
  return raw.trim();
}
