import { toDateString } from "./expiry";
import { refreshAiUsage } from "./scanLimit";
import { getSupabase } from "./supabase";

/** Sends a request to one of Homely's AI functions, saying who is asking so the server can count it. */
export async function postToAi(path: string, body: unknown, signal?: AbortSignal): Promise<Response> {
  const headers: Record<string, string> = { "Content-Type": "application/json", "X-Homely-Day": toDateString(new Date()) };
  // Reading the session also renews it when it's about to expire.
  const session = (await getSupabase()?.auth.getSession())?.data.session;
  if (session) headers.Authorization = `Bearer ${session.access_token}`;
  const response = await fetch(path, { method: "POST", headers, body: JSON.stringify(body), signal });
  // Turned away: another device probably used the rest, so show the real count.
  if (response.status === 429) void refreshAiUsage();
  return response;
}
