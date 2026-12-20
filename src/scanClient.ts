import type { ScanResult } from "./types";

// Phone photos are often 5–10 MB. Shrinking them keeps uploads fast, stays under
// the server's request limit, and is still plenty to read a receipt.
const RECEIPT_SIZE = { maxDimension: 1600, quality: 0.85 };
// A fridge scan sends several photos at once, so each is smaller; shelves don't need receipt-sharp text.
// Gemini reads images in 768 px tiles, so 1024 px keeps a phone photo to about 2 tiles (1280 px took 4),
// halving what it reads and what's uploaded, which makes the scan faster.
const FRIDGE_SIZE = { maxDimension: 1024, quality: 0.72 };

/** Most photos a fridge or pantry scan takes (MAX_FRIDGE_PHOTOS in api/scan.ts). */
export const MAX_FRIDGE_PHOTOS = 8;

/** A JPEG of the photo, at most `maxDimension` px on its longest side, as base64. */
export async function shrinkPhoto(file: File, { maxDimension, quality } = RECEIPT_SIZE): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser can't process photos.");
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const dataUrl = canvas.toDataURL("image/jpeg", quality);
  return dataUrl.slice(dataUrl.indexOf(",") + 1);
}

async function sendScan(body: object): Promise<ScanResult> {
  let response: Response;
  try {
    response = await fetch("/api/scan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error("Couldn't reach the scanner. Check your connection and try again.");
  }
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new Error(result?.error ?? `Scan failed (error ${response.status}).`);
  return result as ScanResult;
}

async function shrinkAll(files: File[], size: typeof RECEIPT_SIZE): Promise<string[]> {
  if (files.some((file) => !file.type.startsWith("image/"))) throw new Error("One of those files isn't a photo.");
  try {
    return await Promise.all(files.map((file) => shrinkPhoto(file, size)));
  } catch {
    throw new Error("Couldn't open that photo. Try a JPEG or PNG.");
  }
}

/** Sends a receipt or grocery photo to the scan API and returns the items it found. Throws an Error with a user-facing message. */
export async function scanPhoto(file: File): Promise<ScanResult> {
  const [image] = await shrinkAll([file], RECEIPT_SIZE);
  return sendScan({ image, mediaType: "image/jpeg" });
}

/**
 * Sends photos of a fridge or pantry, plus the names already in the fridge (so the same food comes back
 * under the same name), and returns everything seen across them, listed once.
 */
export async function scanFridgePhotos(files: File[], knownNames: string[]): Promise<ScanResult> {
  const images = await shrinkAll(files.slice(0, MAX_FRIDGE_PHOTOS), FRIDGE_SIZE);
  return sendScan({ mode: "fridge", images: images.map((image) => ({ image, mediaType: "image/jpeg" })), known: knownNames });
}
