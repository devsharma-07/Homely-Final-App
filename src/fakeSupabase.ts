/**
 * A stand-in for a Supabase project in tests: answers the web requests the real client library sends, and,
 * like the real access rules, only ever shows people their own rows. (supabase/policies.test.ts checks the real rules.)
 */
import type { FridgeRow } from "./fridgeSync";

type StoredRow = FridgeRow & { user_id: string };

interface FakeUser {
  id: string;
  email: string;
  password: string;
  firstName: string;
  confirmed: boolean;
}

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "X-Supabase-Api-Version": "2024-01-01", ...headers } });
}

function base64Url(value: object): string {
  return btoa(JSON.stringify(value)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export class FakeSupabase {
  rows: StoredRow[] = [];
  users: FakeUser[] = [];
  /** Makes every request fail, like losing the connection. */
  offline = false;
  confirmEmails = false;
  /** Every write the app sent, to check it isn't saving more than it should. */
  writes: string[] = [];
  /** AI uses per account and feature: tries are counted before the AI is asked, used after it answers. */
  aiUsage: { user_id: string; day: string; feature: string; tries: number; used: number }[] = [];
  aiLimit = 10;
  /** Saved preferences, by user ID. */
  preferences: Record<string, Record<string, unknown>> = {};
  /** Addresses asked to be sent a password reset link. */
  resetsSentTo: string[] = [];
  readonly url: string;

  constructor(url: string) {
    this.url = url;
  }

  addUser(email: string, password: string, firstName: string): FakeUser {
    const user = { id: `00000000-0000-4000-8000-${String(this.users.length + 1).padStart(12, "0")}`, email, password, firstName, confirmed: true };
    this.users.push(user);
    return user;
  }

  fridgeOf(email: string): string[] {
    const user = this.users.find((candidate) => candidate.email === email);
    return this.rows.filter((row) => row.user_id === user?.id).map((row) => row.name).sort();
  }

  /** What a password reset email's link adds to Homely's address. */
  resetLinkHash(email: string): string {
    const session = this.session(this.users.find((user) => user.email === email)!);
    return `#access_token=${session.access_token}&refresh_token=${session.refresh_token}&expires_in=3600&expires_at=${session.expires_at}&token_type=bearer&type=recovery`;
  }

  handles(url: string): boolean {
    return url.startsWith(this.url);
  }

  async fetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
    if (this.offline) throw new TypeError("Failed to fetch");
    const url = new URL(String(input));
    const method = init.method ?? "GET";
    const body = typeof init.body === "string" ? JSON.parse(init.body) : {};
    return url.pathname.startsWith("/auth/v1/") ? this.auth(url, method, body, init) : this.rest(url, method, body, init);
  }

  private publicUser(user: FakeUser) {
    return { id: user.id, aud: "authenticated", role: "authenticated", email: user.email, user_metadata: { first_name: user.firstName }, app_metadata: {}, created_at: "2026-12-22T00:00:00Z" };
  }

  private session(user: FakeUser) {
    const expires_at = Math.floor(Date.now() / 1000) + 3600;
    const access_token = `${base64Url({ alg: "HS256" })}.${base64Url({ sub: user.id, exp: expires_at })}.c2ln`;
    return { access_token, refresh_token: `refresh-${user.id}`, token_type: "bearer", expires_in: 3600, expires_at, user: this.publicUser(user) };
  }

  /** Who a request is from, going by its access token. */
  private caller(init: RequestInit): FakeUser | undefined {
    const token = new Headers(init.headers).get("Authorization")?.replace("Bearer ", "") ?? "";
    try {
      const { sub } = JSON.parse(atob(token.split(".")[1]));
      return this.users.find((user) => user.id === sub);
    } catch {
      return undefined;
    }
  }

  private auth(url: URL, method: string, body: Record<string, any>, init: RequestInit): Response {
    const path = url.pathname.replace("/auth/v1/", "");
    if (path === "signup") {
      if (this.users.some((user) => user.email === body.email)) return json({ code: "user_already_exists", message: "User already registered" }, 422);
      const user = this.addUser(body.email, body.password, body.data?.first_name ?? "");
      user.confirmed = !this.confirmEmails;
      return json(user.confirmed ? this.session(user) : this.publicUser(user));
    }
    if (path === "token") {
      const user = this.users.find((candidate) => candidate.email === body.email && candidate.password === body.password);
      if (!user) return json({ code: "invalid_credentials", message: "Invalid login credentials" }, 400);
      if (!user.confirmed) return json({ code: "email_not_confirmed", message: "Email not confirmed" }, 400);
      return json(this.session(user));
    }
    if (path === "recover") {
      this.resetsSentTo.push(body.email);
      return json({});
    }
    if (path === "logout") return json(null, 204);
    if (path === "user") {
      const user = this.caller(init);
      if (!user) return json({ code: "no_authorization", message: "No session" }, 401);
      if (method === "PUT") {
        user.firstName = body.data?.first_name ?? user.firstName;
        user.password = body.password ?? user.password;
      }
      return json(this.publicUser(user));
    }
    return json({ message: `Not faked: ${path}` }, 404);
  }

  private countAiUse(url: URL, user: FakeUser, { p_feature: feature, p_day: day }: { p_feature: string; p_day: string }): Response {
    let row = this.aiUsage.find((candidate) => candidate.user_id === user.id && candidate.day === day && candidate.feature === feature);
    if (!row) this.aiUsage.push((row = { user_id: user.id, day, feature, tries: 0, used: 0 }));
    if (url.pathname.endsWith("/finish_ai_use")) {
      row.used += 1;
      return json(null, 204);
    }
    if (row.used >= this.aiLimit) return json("limit");
    row.tries += 1;
    return json("ok");
  }

  private rest(url: URL, method: string, body: unknown, init: RequestInit): Response {
    const user = this.caller(init);
    if (!user) return json({ code: "42501", message: "permission denied for table fridge_items" }, 401);
    if (url.pathname.endsWith("/rpc/delete_my_account")) {
      this.users = this.users.filter((other) => other !== user);
      this.rows = this.rows.filter((row) => row.user_id !== user.id);
      delete this.preferences[user.id];
      return json(null, 204);
    }
    if (url.pathname.includes("/rpc/")) return this.countAiUse(url, user, body as { p_feature: string; p_day: string });
    if (url.pathname.endsWith("/ai_usage")) {
      const day = url.searchParams.get("day")?.replace("eq.", "");
      return json(this.aiUsage.filter((row) => row.user_id === user.id && row.day === day).map(({ feature, used }) => ({ feature, used })));
    }
    if (url.pathname.endsWith("/preferences")) {
      const saved = this.preferences[user.id];
      if (method === "GET") return json(saved ? [saved] : []);
      const { user_id: _owner, ...values } = body as Record<string, unknown>;
      if (method === "POST" && !saved) this.preferences[user.id] = values;
      if (method === "PATCH" && saved) Object.assign(saved, values);
      return json(null, method === "POST" ? 201 : 204);
    }
    const mine = this.rows.filter((row) => row.user_id === user.id);
    if (method === "GET") {
      const from = Number(url.searchParams.get("offset") ?? 0);
      const limit = Number(url.searchParams.get("limit") ?? mine.length);
      const page = mine.sort((a, b) => a.id.localeCompare(b.id)).slice(from, from + limit);
      return json(page.map(({ user_id: _owner, ...row }) => row), 200, { "Content-Range": `${from}-${from + page.length - 1}/${mine.length}` });
    }
    if (method === "POST") {
      const incoming = body as StoredRow[];
      if (incoming.some((row) => row.user_id !== user.id)) return json({ code: "42501", message: "new row violates row-level security policy" }, 403);
      this.writes.push(`save ${incoming.map((row) => row.name).sort().join(", ")}`);
      const ids = new Set(incoming.map((row) => row.id));
      this.rows = [...this.rows.filter((row) => row.user_id !== user.id || !ids.has(row.id)), ...incoming];
      return json(null, 201);
    }
    if (method === "DELETE") {
      const ids = new Set((url.searchParams.get("id") ?? "").replace(/^in\.\(|\)$/g, "").split(","));
      this.writes.push(`delete ${mine.filter((row) => ids.has(row.id)).map((row) => row.name).sort().join(", ")}`);
      this.rows = this.rows.filter((row) => row.user_id !== user.id || !ids.has(row.id));
      return json(null, 204);
    }
    return json({ message: `Not faked: ${method}` }, 405);
  }
}
