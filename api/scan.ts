import { z } from "zod";
import { errorResponse, generateJson, jsonResponse, readApiKey } from "./_gemini.js";
import { withDailyLimit } from "./_usage.js";

// Vercel serverless function: POST /api/scan
// Body, a receipt or grocery haul: { image: <base64 string>, mediaType: "image/jpeg" | "image/png" | "image/webp" }
// Body, a fridge or pantry: { mode: "fridge", images: [{ image, mediaType }, …], known: ["Milk", …] }
// Returns: { photoKind, items: ScannedItem[] } or { error }

export const CATEGORIES = [
  "Produce",
  "Dairy",
  "Protein",
  "Grains",
  "Condiments",
  "Frozen",
  "Drinks",
  "Other",
] as const;

const ALLOWED_MEDIA_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
type AllowedMediaType = (typeof ALLOWED_MEDIA_TYPES)[number];

// A busy model can take minutes to answer; give up on it and try the next one instead.
// Several fridge photos take longer to read than one receipt.
const PER_MODEL_TIMEOUT_MS = 15_000;
const FRIDGE_TIMEOUT_MS = 35_000;

// The browser shrinks photos before upload, so anything larger is a mistake or abuse.
const MAX_IMAGE_BASE64_LENGTH = 4_000_000;
// Vercel refuses request bodies over 4.5 MB, so all of a fridge scan's photos together stay under that.
const MAX_TOTAL_BASE64_LENGTH = 4_200_000;
export const MAX_FRIDGE_PHOTOS = 8;
const MAX_KNOWN_NAMES = 150;
const MAX_KNOWN_NAME_LENGTH = 60;
const MAX_SHELF_LIFE_DAYS = 730;
const MAX_NOTE_LENGTH = 120;
const MAX_ITEMS = 60;

const ItemSchema = z.object({
  name: z.string(),
  category: z.enum(CATEGORIES),
  quantity: z.number(),
  unit: z.string(),
  shelfLifeDays: z.number(),
  shelfLifeNote: z.string(),
});

const ReceiptResultSchema = z.object({
  photoKind: z.enum(["receipt", "groceries", "other"]),
  items: z.array(ItemSchema),
});

const FridgeResultSchema = z.object({
  photoKind: z.enum(["fridge", "other"]),
  items: z.array(ItemSchema.extend({ level: z.enum(["full", "half", "low"]) })),
});

export type ScanMode = "receipt" | "fridge";

export interface ScanResult {
  photoKind: "receipt" | "groceries" | "fridge" | "other";
  items: (z.infer<typeof ItemSchema> & { level?: "full" | "half" | "low" })[];
}

interface ScanImage {
  image: string;
  mediaType: AllowedMediaType;
}

export interface ScanRequest {
  mode: ScanMode;
  images: ScanImage[];
  /** Names already in the person's fridge, so the same food comes back under the same name. */
  known: string[];
}

const RECEIPT_PROMPT = `This photo is either a grocery receipt or a picture of groceries someone just bought. List the food and drink items so they can be added to a home fridge and pantry inventory.

- photoKind: "receipt" for a receipt, "groceries" for a photo of food, "other" if it is neither.
- name: a plain, readable product name a person would use ("Whole milk", not "GV WHL MLK 1GL"). Expand receipt abbreviations.
- Skip anything that is not food or drink: bags, tax, discounts, totals, household or personal care products.
- quantity and unit: how many were bought, such as 2 "count", 1 "gallon", 1.5 "lb", 1 "bag". Use 1 "count" when unsure.
- shelfLifeDays: typical days until it should be used or thrown out, assuming it is stored properly at home starting today (fresh berries about 5, milk about 7, eggs about 28, canned beans about 730).
- shelfLifeNote: one short line, under 80 characters, explaining that estimate to a shopper, naming the kind of food and where it is stored, e.g. "Fresh berries: about 5 days refrigerated" or "Canned beans: about 2 years in the pantry, unopened".
- If the photo is "other", return an empty items list.`;

function fridgePrompt(photoCount: number, known: string[]): string {
  const photos = photoCount === 1 ? "This photo shows" : `These ${photoCount} photos show`;
  const knownLine =
    known.length > 0
      ? `\n- These foods are already logged in their inventory: ${known.map((name) => JSON.stringify(name)).join(", ")}. When something you see is one of these, use exactly that name.`
      : "";
  return `${photos} the food someone has at home right now: inside their fridge, freezer, pantry, or cupboards, possibly from several angles. List every food and drink you can see so their home inventory matches what they really have.

- photoKind: "fridge" if the photos show stored food (a fridge, freezer, pantry, cupboard, or shelves), "other" if they don't.
- The same item can appear in more than one photo: list it only once. Several of the same product are one entry with a higher quantity.
- name: a plain, readable name a person would use ("Greek yogurt", "Cheddar cheese", "Eggs"). Leave out brand names.${knownLine}
- Skip anything that is not food or drink (cleaning products, empty containers, the appliance itself), and anything you can't identify.
- quantity and unit: how many you can see, such as 6 "count" for six eggs, 3 "count" for three apples, 1 "carton", 1 "jar", 2 "bottle", 1 "bag". Use 1 "count" when unsure.
- level: for a package or container, how full it looks: "full" (unopened or nearly full), "half", or "low" (nearly empty). Use "full" for loose items you counted.
- shelfLifeDays: days from today until it should be used or thrown out. This food is already stored at home and may have been there a while, so be cautious: opened or part-used packages, leftovers, cut produce, and anything that looks wilted or old get short estimates (opened milk about 4, leftovers about 3, wilting spinach about 2, an unopened jar of jam about 180, dry pasta about 365).
- shelfLifeNote: one short line, under 80 characters, explaining that estimate, e.g. "Opened milk: use within about 4 days" or "Wilting spinach: use in a day or two".
- If the photos are "other", return an empty items list.`;
}

/** Cleans up the model's output so the app never sees empty names or absurd numbers. */
export function normalizeScanResult(result: ScanResult): ScanResult {
  const items = result.items
    .map((item) => ({
      name: item.name.trim(),
      category: item.category,
      quantity: item.quantity > 0 ? Math.round(item.quantity * 100) / 100 : 1,
      unit: item.unit.trim() || "count",
      shelfLifeDays: Math.min(Math.max(Math.round(item.shelfLifeDays), 0), MAX_SHELF_LIFE_DAYS),
      shelfLifeNote: item.shelfLifeNote.trim().slice(0, MAX_NOTE_LENGTH),
      ...(item.level ? { level: item.level } : {}),
    }))
    .filter((item) => item.name.length > 0)
    .slice(0, MAX_ITEMS);
  return { photoKind: result.photoKind, items };
}

function readImage(value: unknown): ScanImage | string {
  const { image, mediaType } = (typeof value === "object" && value !== null ? value : {}) as Record<string, unknown>;
  if (typeof image !== "string" || image.length === 0) return "No image was sent.";
  if (image.length > MAX_IMAGE_BASE64_LENGTH) return "That image is too large. Try a smaller photo.";
  if (!ALLOWED_MEDIA_TYPES.includes(mediaType as AllowedMediaType)) return "Unsupported image type. Use a JPEG, PNG, or WebP photo.";
  return { image, mediaType: mediaType as AllowedMediaType };
}

/** Reads the request body: the scan it asks for, or an error message to send back. */
export function readScanRequest(body: unknown): ScanRequest | string {
  if (typeof body !== "object" || body === null) return "Request body must be JSON.";
  const fields = body as Record<string, unknown>;
  if (fields.mode !== "fridge") {
    const image = readImage(fields);
    return typeof image === "string" ? image : { mode: "receipt", images: [image], known: [] };
  }
  if (!Array.isArray(fields.images) || fields.images.length === 0) return "No photos were sent.";
  if (fields.images.length > MAX_FRIDGE_PHOTOS) return `Scan at most ${MAX_FRIDGE_PHOTOS} photos at a time.`;
  const images: ScanImage[] = [];
  for (const entry of fields.images) {
    const image = readImage(entry);
    if (typeof image === "string") return image;
    images.push(image);
  }
  if (images.reduce((total, entry) => total + entry.image.length, 0) > MAX_TOTAL_BASE64_LENGTH) return "Those photos are too large together. Try fewer photos.";
  const known = (Array.isArray(fields.known) ? fields.known : [])
    .filter((name): name is string => typeof name === "string" && name.trim().length > 0)
    .map((name) => name.trim().slice(0, MAX_KNOWN_NAME_LENGTH))
    .slice(0, MAX_KNOWN_NAMES);
  return { mode: "fridge", images, known };
}

/** Checks the request body and returns an error message, or null when it is usable. */
export function validateScanRequest(body: unknown): string | null {
  const request = readScanRequest(body);
  return typeof request === "string" ? request : null;
}

async function scanPhotos(apiKey: string, request: ScanRequest): Promise<ScanResult> {
  const photos = request.images.map(({ image, mediaType }) => ({ inlineData: { mimeType: mediaType, data: image } }));
  const options = { apiKey, unreadableMessage: "Couldn't read that photo. Try a clearer picture.", label: "Scan" };
  const result: ScanResult =
    request.mode === "fridge"
      ? await generateJson({
          ...options,
          contents: [...photos, { text: fridgePrompt(photos.length, request.known) }],
          schema: FridgeResultSchema,
          timeoutMs: FRIDGE_TIMEOUT_MS,
        })
      : await generateJson({ ...options, contents: [...photos, { text: RECEIPT_PROMPT }], schema: ReceiptResultSchema, timeoutMs: PER_MODEL_TIMEOUT_MS });
  return normalizeScanResult(result);
}

export async function POST(request: Request): Promise<Response> {
  const apiKey = readApiKey();
  if (!apiKey) return jsonResponse({ error: "The server is missing its GEMINI_API_KEY." }, 500);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Request body must be JSON." }, 400);
  }
  const scan = readScanRequest(body);
  if (typeof scan === "string") return jsonResponse({ error: scan }, 400);

  try {
    return jsonResponse(await withDailyLimit(request, "scan", () => scanPhotos(apiKey, scan)));
  } catch (error) {
    return errorResponse(error, "Scan", "Something went wrong while scanning.");
  }
}
