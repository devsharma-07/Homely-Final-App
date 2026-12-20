// Shared Gemini helpers for the API functions. Vercel doesn't serve files whose
// names start with "_", so this file is only used by the other api/ files.
import { ApiError, GoogleGenAI, type ContentListUnion } from "@google/genai";
import { z } from "zod";

// Tried in order. Free-tier requests are the first turned away when a model is
// busy, so a busy, slow, retired, or out-of-quota model falls through to the
// next. Flash-Lite is last: a little less capable but rarely busy.
// GEMINI_MODEL, if set, is tried first.
const MODELS = ["gemini-3.8-flash", "gemini-3.5-flash", "gemini-3.7-flash", "gemini-3.1-flash-lite"];
const TRY_NEXT_MODEL_STATUSES = new Set([404, 429, 500, 503]);

// A model that was just busy usually still is, so it's skipped for a while
// instead of making every request wait for it to time out again.
const BUSY_MODEL_REST_MS = 5 * 60_000;
const busyUntil = new Map<string, number>();

/** The models to try now: rested ones in order, then busy ones as a last resort. */
export function modelsToTry(models: string[], now: number = Date.now()): string[] {
  const rested = models.filter((model) => (busyUntil.get(model) ?? 0) <= now);
  return [...rested, ...models.filter((model) => !rested.includes(model))];
}

export function markBusy(model: string, now: number = Date.now()): void {
  busyUntil.set(model, now + BUSY_MODEL_REST_MS);
}

/** A problem to report to the user with a specific HTTP status. */
export class TaskError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

function shouldTryNextModel(error: unknown): boolean {
  if (error instanceof ApiError) return TRY_NEXT_MODEL_STATUSES.has(error.status);
  return error instanceof Error && (error.name === "AbortError" || error.name === "TimeoutError");
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

export function readApiKey(): string | null {
  return process.env.GEMINI_API_KEY || null;
}

interface GenerateJsonOptions<Schema extends z.ZodType> {
  apiKey: string;
  contents: ContentListUnion;
  schema: Schema;
  /** A busy model can take minutes; give up on it after this long and try the next. */
  timeoutMs: number;
  /** Shown to the user when Gemini answers with something unusable. */
  unreadableMessage: string;
  /** For server logs, e.g. "Scan". Never log the request itself: it can contain a user's photo. */
  label: string;
}

/** Asks Gemini for JSON matching `schema`, falling back through models until one answers. */
export async function generateJson<Schema extends z.ZodType>(options: GenerateJsonOptions<Schema>): Promise<z.infer<Schema>> {
  const ai = new GoogleGenAI({ apiKey: options.apiKey });
  const models = [...new Set([process.env.GEMINI_MODEL, ...MODELS].filter((model): model is string => Boolean(model)))];
  let lastError: unknown;
  for (const model of modelsToTry(models)) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: options.contents,
        config: {
          responseMimeType: "application/json",
          responseJsonSchema: z.toJSONSchema(options.schema),
          abortSignal: AbortSignal.timeout(options.timeoutMs),
        },
      });
      let parsed: unknown;
      try {
        parsed = JSON.parse(response.text ?? "");
      } catch {
        throw new TaskError(options.unreadableMessage, 422);
      }
      const result = options.schema.safeParse(parsed);
      if (!result.success) throw new TaskError(options.unreadableMessage, 422);
      return result.data;
    } catch (error) {
      if (!shouldTryNextModel(error)) throw error;
      markBusy(model);
      const reason = error instanceof ApiError ? error.status : "timed out";
      console.warn(`${options.label}: ${model} unavailable (${reason}), trying the next model.`);
      lastError = error;
    }
  }
  throw lastError;
}

/** Turns any failure into a friendly JSON error response. */
export function errorResponse(error: unknown, label: string, genericMessage: string): Response {
  if (error instanceof TaskError) return jsonResponse({ error: error.message }, error.status);
  if (error instanceof ApiError) {
    console.error(`${label} failed: Gemini API error ${error.status}`);
    if (error.status === 429) {
      return jsonResponse({ error: "Homely's AI is resting for now (the free daily quota is used up). Try again later." }, 429);
    }
    if (error.status === 503) return jsonResponse({ error: "Google's AI is very busy right now. Wait a minute and try again." }, 503);
    if (error.status === 401 || error.status === 403) return jsonResponse({ error: "The server's API key isn't working." }, 500);
    return jsonResponse({ error: genericMessage }, 502);
  }
  if (shouldTryNextModel(error)) return jsonResponse({ error: "Google's AI is very busy right now. Wait a minute and try again." }, 503);
  console.error(`${label} failed:`, error instanceof Error ? error.message : "unknown error");
  return jsonResponse({ error: genericMessage }, 500);
}
