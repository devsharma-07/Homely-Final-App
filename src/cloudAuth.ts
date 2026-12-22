/** Real Homely accounts, kept by Supabase, so the same sign-in works on every device. */
import type { AuthError, SupabaseClient, User } from "@supabase/supabase-js";
import { cleanName, isValidEmail, MAX_NAME_LENGTH, MIN_PASSWORD_LENGTH, normalizeEmail } from "./auth";
import { CLOUD_SESSION_KEY } from "./supabase";

export type SignInOutcome =
  | { kind: "signedIn"; email: string }
  /** The account was made, but the link in the confirmation email has to be opened first. */
  | { kind: "confirmEmail"; email: string }
  | { kind: "error"; error: string };

export type RenameOutcome = "saved" | "invalid" | "failed";

/** What went wrong, in Homely's words. */
function explain(error: AuthError): string {
  switch (error.code) {
    case "invalid_credentials":
      return "That email and password don't match an account.";
    case "email_not_confirmed":
      return "Open the link in your confirmation email first, then sign in.";
    case "user_already_exists":
    case "email_exists":
      return "There's already an account with that email. Sign in instead.";
    case "weak_password":
      return "That password is too easy to guess. Try a longer one.";
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return "Too many tries in a row. Wait a few minutes and try again.";
    case "same_password":
      return "That's already your password. Choose a different one.";
    case "email_address_invalid":
    case "email_address_not_authorized":
      return "Homely can't send email to that address. Check it and try again.";
    default:
      return error.name === "AuthRetryableFetchError"
        ? "Couldn't reach Homely's accounts. Check your connection and try again."
        : "Something went wrong with your account. Try again in a moment.";
  }
}

function problem(error: AuthError): SignInOutcome {
  return { kind: "error", error: explain(error) };
}

export async function cloudRegister(client: SupabaseClient, email: string, password: string, name: string): Promise<SignInOutcome> {
  const address = normalizeEmail(email);
  const firstName = cleanName(name);
  if (!firstName) return { kind: "error", error: `Enter your first name (up to ${MAX_NAME_LENGTH} characters).` };
  if (!isValidEmail(address)) return { kind: "error", error: "Enter an email address like name@example.com." };
  if (password.length < MIN_PASSWORD_LENGTH) return { kind: "error", error: `Use a password of at least ${MIN_PASSWORD_LENGTH} characters.` };
  const { data, error } = await client.auth.signUp({
    email: address,
    password,
    options: { data: { first_name: firstName }, emailRedirectTo: window.location.origin },
  });
  if (error) return problem(error);
  return data.session ? { kind: "signedIn", email: address } : { kind: "confirmEmail", email: address };
}

export async function cloudSignIn(client: SupabaseClient, email: string, password: string): Promise<SignInOutcome> {
  const address = normalizeEmail(email);
  const { error } = await client.auth.signInWithPassword({ email: address, password });
  return error ? problem(error) : { kind: "signedIn", email: address };
}

/** Signs out on this device only; other devices stay signed in. Works offline too. */
export async function cloudSignOut(client: SupabaseClient): Promise<void> {
  const { error } = await client.auth.signOut({ scope: "local" });
  // Offline, Supabase keeps the session. Someone who asked to log out should be logged out.
  if (error) localStorage.removeItem(CLOUD_SESSION_KEY);
}

export function cloudName(user: User): string {
  const name: unknown = user.user_metadata.first_name;
  return typeof name === "string" ? cleanName(name) : "";
}

export async function cloudRename(client: SupabaseClient, name: string): Promise<RenameOutcome> {
  const firstName = cleanName(name);
  if (!firstName) return "invalid";
  const { error } = await client.auth.updateUser({ data: { first_name: firstName } });
  return error ? "failed" : "saved";
}

/** Emails a link for choosing a new password. Returns a message if it couldn't; never says whether the account exists. */
export async function cloudRequestReset(client: SupabaseClient, email: string): Promise<string | null> {
  const address = normalizeEmail(email);
  if (!isValidEmail(address)) return "Enter an email address like name@example.com.";
  const { error } = await client.auth.resetPasswordForEmail(address, { redirectTo: window.location.origin });
  return error ? explain(error) : null;
}

/** Changes the password of whoever is signed in, which the emailed link did. Returns a message if it couldn't. */
export async function cloudSetPassword(client: SupabaseClient, password: string): Promise<string | null> {
  if (password.length < MIN_PASSWORD_LENGTH) return `Use a password of at least ${MIN_PASSWORD_LENGTH} characters.`;
  const { error } = await client.auth.updateUser({ password });
  if (error) return explain(error);
  // Someone else may know the old password, so other devices have to sign in again. Best effort: the change itself worked.
  await client.auth.signOut({ scope: "others" }).catch(() => undefined);
  return null;
}

/** Deletes the signed-in account and everything saved to it. False if it couldn't. */
export async function cloudDeleteAccount(client: SupabaseClient): Promise<boolean> {
  const { error } = await client.rpc("delete_my_account");
  if (error) console.warn("Deleting the account failed:", error.message);
  return !error;
}
