import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/** Where supabase-js keeps the sign-in session in this browser. */
export const CLOUD_SESSION_KEY = "homely.cloudSession.v1";

const clients = new Map<string, SupabaseClient>();

/**
 * Homely's connection to its Supabase project, or null when none is set up (accounts then stay on this device).
 *
 * Both values are public: they're built into the page for anyone to read. What protects people's data is
 * the database's row-level security (supabase/migrations), not keeping this key hidden.
 */
export function getSupabase(): SupabaseClient | null {
  const url = import.meta.env.VITE_SUPABASE_URL?.trim();
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!url || !key) return null;
  // A secret key skips row-level security, so it must never reach a browser.
  if (isSecretKey(key)) throw new Error("VITE_SUPABASE_PUBLISHABLE_KEY holds a secret key. Use the publishable (or anon) key instead.");
  let client = clients.get(url);
  if (!client) {
    client = createClient(url, key, { auth: { storageKey: CLOUD_SESSION_KEY } });
    clients.set(url, client);
  }
  return client;
}

export function isSecretKey(key: string): boolean {
  if (key.startsWith("sb_secret_")) return true;
  // Older keys are JWTs, with the role written in the middle part.
  try {
    const payload = key.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(payload)).role === "service_role";
  } catch {
    return false;
  }
}
