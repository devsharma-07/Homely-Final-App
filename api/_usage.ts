// Checks who is asking and counts their daily AI uses, in Supabase. Vercel doesn't serve files whose
// names start with "_", so this file is only used by the other api/ files.
import { TaskError } from "./_gemini.js";

export type AiFeature = "scan" | "recipes" | "nutrition" | "import" | "folder-picks" | "meal-plan";

const LIMIT_MESSAGES: Record<AiFeature, string> = {
  scan: "You've used today's scans. They reset tomorrow.",
  recipes: "You've used today's AI recipes. More tomorrow.",
  nutrition: "You've used today's calorie estimates. More tomorrow.",
  import: "You've used today's imports. More tomorrow, or type the recipe in yourself.",
  "folder-picks": "Homely's AI has picked for enough folders today. More tomorrow.",
  "meal-plan": "You've used today's AI plans. More tomorrow.",
};

const SUPABASE_TIMEOUT_MS = 8_000;

/** The day the person says it is (limits reset at their midnight). The database refuses days that can't be today. */
function dayOf(request: Request): string {
  const day = request.headers.get("X-Homely-Day") ?? "";
  const time = Date.parse(`${day}T00:00:00Z`);
  const utcToday = new Date().toISOString().slice(0, 10);
  const isPlausible = /^\d{4}-\d{2}-\d{2}$/.test(day) && Math.abs(time - Date.parse(`${utcToday}T00:00:00Z`)) <= 86_400_000;
  return isPlausible ? day : utcToday;
}

/**
 * Does the AI work only if the person is signed in and has uses left today, then counts it. Throws a TaskError if not.
 *
 * The person's own access token goes to Supabase, which checks that it's genuine, so this server needs no secret key.
 * Without Supabase set up there are no accounts, and only the browser's own count applies.
 */
export async function withDailyLimit<T>(request: Request, feature: AiFeature, work: () => Promise<T>): Promise<T> {
  const url = process.env.VITE_SUPABASE_URL?.trim().replace(/\/+$/, "");
  const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!url || !key) return work();

  const authorization = request.headers.get("Authorization") ?? "";
  if (!/^Bearer \S+$/.test(authorization)) throw new TaskError("Sign in to use Homely's AI.", 401);

  const body = JSON.stringify({ p_feature: feature, p_day: dayOf(request) });
  const call = (name: string) =>
    fetch(`${url}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: key, Authorization: authorization },
      body,
      signal: AbortSignal.timeout(SUPABASE_TIMEOUT_MS),
    });

  let answer: unknown;
  try {
    const response = await call("start_ai_use");
    if (response.status === 401 || response.status === 403) throw new TaskError("Your sign-in has expired. Log out, then sign in again.", 401);
    if (response.status === 404) console.error("AI limits: start_ai_use is missing. Run the SQL in supabase/migrations/.");
    if (!response.ok) throw new Error(`Supabase answered ${response.status}`);
    answer = await response.json();
  } catch (error) {
    if (error instanceof TaskError) throw error;
    // Never let the AI run uncounted, or a hiccup here would lift the limit for everyone.
    console.error("AI limits: couldn't check:", error instanceof Error ? error.message : "unknown error");
    throw new TaskError("Homely couldn't check your daily limit. Try again in a moment.", 503);
  }
  if (answer === "limit") throw new TaskError(LIMIT_MESSAGES[feature], 429);
  if (answer !== "ok") throw new TaskError("Too many tries today. Try again tomorrow.", 429);

  const result = await work();
  try {
    const response = await call("finish_ai_use");
    if (!response.ok) throw new Error(`Supabase answered ${response.status}`);
  } catch (error) {
    // The answer is ready, so the person gets it. The try was already counted, so this can't be repeated endlessly.
    console.error("AI limits: couldn't count a use:", error instanceof Error ? error.message : "unknown error");
  }
  return result;
}
