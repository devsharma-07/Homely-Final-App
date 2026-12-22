/**
 * Homely accounts: register, sign in, and stay signed in for a week.
 *
 * For now accounts are kept on this device only, as a stand-in until a real sign-in service
 * (such as Supabase) is set up. Passwords are never stored: only a salted PBKDF2 hash is.
 */

import { pbkdf2Sha256 } from "./pbkdf2";

const ACCOUNTS_KEY = "homely.accounts.v1";
const SESSION_KEY = "homely.session.v1";
/** The last email signed in on this device, kept after signing out to fill in the sign-in form. */
const LAST_EMAIL_KEY = "homely.lastEmail.v1";
/** Each account's Homely data is saved under its own key, so people sharing a device stay separate. */
const ACCOUNT_DATA_PREFIX = "larder.v1:account:";

/** After this many days without opening Homely, it asks you to sign in again. */
export const SIGN_IN_LASTS_DAYS = 7;
export const MIN_PASSWORD_LENGTH = 8;
export const MAX_NAME_LENGTH = 40;
const DAY_MS = 24 * 60 * 60 * 1000;
const PBKDF2_ITERATIONS = 210_000;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface StoredAccount {
  salt: string;
  hash: string;
  /** First name for the greeting; accounts made before names were asked for have none. */
  name?: string;
}

export interface Session {
  email: string;
  /** When Homely was last opened while signed in, as an ISO date-time. */
  lastActive: string;
}

export type AuthResult = { ok: true; email: string } | { ok: false; error: string };

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return email.length <= 254 && EMAIL_PATTERN.test(email);
}

export function accountDataKey(email: string): string {
  return ACCOUNT_DATA_PREFIX + normalizeEmail(email);
}

/** True while the last visit was less than a week ago. */
export function sessionIsCurrent(session: Session, now: Date = new Date()): boolean {
  const lastActive = Date.parse(session.lastActive);
  const away = now.getTime() - lastActive;
  return Number.isFinite(lastActive) && away >= 0 && away < SIGN_IN_LASTS_DAYS * DAY_MS;
}

/** The saved session, which may have expired. */
export function readSession(storage: Storage = localStorage): Session | null {
  try {
    const saved: unknown = JSON.parse(storage.getItem(SESSION_KEY) ?? "null");
    if (typeof saved !== "object" || saved === null) return null;
    const { email, lastActive } = saved as Record<string, unknown>;
    return typeof email === "string" && typeof lastActive === "string" ? { email, lastActive } : null;
  } catch {
    return null;
  }
}

/** Records a visit, which restarts the week before Homely asks for the password again. */
export function keepSignedIn(email: string, storage: Storage = localStorage, now: Date = new Date()): void {
  const session: Session = { email: normalizeEmail(email), lastActive: now.toISOString() };
  storage.setItem(SESSION_KEY, JSON.stringify(session));
  storage.setItem(LAST_EMAIL_KEY, session.email);
}

export function rememberedEmail(storage: Storage = localStorage): string {
  return storage.getItem(LAST_EMAIL_KEY) ?? "";
}

export function signOut(storage: Storage = localStorage): void {
  storage.removeItem(SESSION_KEY);
}

/** A first name as typed, trimmed, or "" if it's empty or too long. */
export function cleanName(name: string): string {
  const trimmed = name.trim().replace(/\s+/g, " ");
  return trimmed.length <= MAX_NAME_LENGTH ? trimmed : "";
}

export async function register(
  email: string,
  password: string,
  name: string,
  storage: Storage = localStorage,
  now: Date = new Date(),
): Promise<AuthResult> {
  const address = normalizeEmail(email);
  const firstName = cleanName(name);
  if (!firstName) return { ok: false, error: `Enter your first name (up to ${MAX_NAME_LENGTH} characters).` };
  if (!isValidEmail(address)) return { ok: false, error: "Enter an email address like name@example.com." };
  if (password.length < MIN_PASSWORD_LENGTH) return { ok: false, error: `Use a password of at least ${MIN_PASSWORD_LENGTH} characters.` };
  const accounts = readAccounts(storage);
  if (accounts[address]) return { ok: false, error: "There's already an account with that email. Sign in instead." };

  const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
  accounts[address] = { salt, hash: await hashPassword(password, salt), name: firstName };
  storage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
  keepSignedIn(address, storage, now);
  return { ok: true, email: address };
}

export async function signIn(email: string, password: string, storage: Storage = localStorage, now: Date = new Date()): Promise<AuthResult> {
  const address = normalizeEmail(email);
  const account = readAccounts(storage)[address];
  // One message for both cases, so the form doesn't reveal which emails have accounts.
  if (!account || (await hashPassword(password, account.salt)) !== account.hash) {
    return { ok: false, error: "That email and password don't match an account." };
  }
  keepSignedIn(address, storage, now);
  return { ok: true, email: address };
}

/** Removes everything this browser keeps about an account. */
export function forgetAccount(email: string, storage: Storage = localStorage): void {
  const address = normalizeEmail(email);
  const accounts = readAccounts(storage);
  delete accounts[address];
  storage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
  storage.removeItem(accountDataKey(address));
  if (rememberedEmail(storage) === address) storage.removeItem(LAST_EMAIL_KEY);
  signOut(storage);
}

/** The account's first name, or "" if it has none. */
export function accountName(email: string, storage: Storage = localStorage): string {
  const name = readAccounts(storage)[normalizeEmail(email)]?.name;
  return typeof name === "string" ? cleanName(name) : "";
}

/** Saves a new first name for an existing account. False if the name is empty or too long. */
export function setAccountName(email: string, name: string, storage: Storage = localStorage): boolean {
  const firstName = cleanName(name);
  const accounts = readAccounts(storage);
  const account = accounts[normalizeEmail(email)];
  if (!firstName || !account) return false;
  accounts[normalizeEmail(email)] = { ...account, name: firstName };
  storage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
  return true;
}

function readAccounts(storage: Storage): Record<string, StoredAccount> {
  try {
    const saved: unknown = JSON.parse(storage.getItem(ACCOUNTS_KEY) ?? "{}");
    if (typeof saved !== "object" || saved === null) return {};
    return Object.fromEntries(
      Object.entries(saved).filter(
        (entry): entry is [string, StoredAccount] =>
          typeof entry[1] === "object" && entry[1] !== null && typeof entry[1].salt === "string" && typeof entry[1].hash === "string",
      ),
    );
  } catch {
    return {};
  }
}

/**
 * The password's salted PBKDF2 hash. Uses the browser's crypto.subtle, which only secure pages (https:// or
 * localhost) have; a phone trying the dev server over http:// gets the same hash from Homely's own code.
 */
export async function hashPassword(password: string, salt: string, subtle: SubtleCrypto | null = globalThis.crypto?.subtle ?? null): Promise<string> {
  const passwordBytes = new TextEncoder().encode(password);
  const saltBytes = new TextEncoder().encode(salt);
  if (!subtle) return toHex(pbkdf2Sha256(passwordBytes, saltBytes, PBKDF2_ITERATIONS, 256));
  const key = await subtle.importKey("raw", passwordBytes, "PBKDF2", false, ["deriveBits"]);
  const bits = await subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: saltBytes, iterations: PBKDF2_ITERATIONS }, key, 256);
  return toHex(new Uint8Array(bits));
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
