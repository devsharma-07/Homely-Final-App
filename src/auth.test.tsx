import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { greeting } from "./greeting";
import { accountDataKey, accountName, hashPassword, keepSignedIn, readSession, register, sessionIsCurrent, setAccountName, signIn } from "./auth";
import { pbkdf2Sha256 } from "./pbkdf2";
import { Root } from "./Root";

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ meals: null }), { status: 200 })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("accounts", () => {
  it("signs in with the password used to register, and never stores the password itself", async () => {
    expect(await register("Dev@Example.com ", "fridge-pass", " Dev ")).toEqual({ ok: true, email: "dev@example.com" });
    expect(await signIn("dev@example.com", "fridge-pass")).toEqual({ ok: true, email: "dev@example.com" });
    expect(await signIn("dev@example.com", "wrong-pass")).toEqual({ ok: false, error: "That email and password don't match an account." });
    expect(JSON.stringify(localStorage)).not.toContain("fridge-pass");
  });

  it("rejects a bad email, a short password, and a second account with the same email", async () => {
    expect((await register("not-an-email", "fridge-pass", "Dev")).ok).toBe(false);
    expect((await register("dev@example.com", "short", "Dev")).ok).toBe(false);
    await register("dev@example.com", "fridge-pass", "Dev");
    expect(await register("DEV@example.com", "other-pass", "Dev")).toEqual({
      ok: false,
      error: "There's already an account with that email. Sign in instead.",
    });
  });

  it("needs a first name to register, remembers it, and lets you change it", async () => {
    expect(await register("dev@example.com", "fridge-pass", "   ")).toEqual({ ok: false, error: "Enter your first name (up to 40 characters)." });
    expect((await register("dev@example.com", "fridge-pass", "x".repeat(41))).ok).toBe(false);
    await register("dev@example.com", "fridge-pass", " Dev ");
    expect(accountName("DEV@example.com")).toBe("Dev");
    expect(setAccountName("dev@example.com", "Devi")).toBe(true);
    expect(accountName("dev@example.com")).toBe("Devi");
    expect(setAccountName("dev@example.com", "  ")).toBe(false);
    expect(accountName("nobody@example.com")).toBe("");
  });

  it("greets you by the time of day, with your name when Homely has it", () => {
    expect(greeting("Dev", new Date("2026-11-25T08:00:00"))).toBe("Good morning, Dev");
    expect(greeting("Dev", new Date("2026-11-25T14:00:00"))).toBe("Good afternoon, Dev");
    expect(greeting("Dev", new Date("2026-11-25T19:30:00"))).toBe("Good evening, Dev");
    expect(greeting("", new Date("2026-11-25T02:00:00"))).toBe("Good evening");
  });

  it("keeps you signed in for a week after your last visit, then asks again", () => {
    const lastVisit = new Date("2026-11-01T09:00:00");
    keepSignedIn("dev@example.com", localStorage, lastVisit);
    const session = readSession()!;
    expect(sessionIsCurrent(session, new Date("2026-11-07T23:00:00"))).toBe(true);
    expect(sessionIsCurrent(session, new Date("2026-11-08T09:00:00"))).toBe(false);
  });
});

describe("password hashing without crypto.subtle (a phone on http://)", () => {
  const hex = (bytes: Uint8Array) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  const text = (value: string) => new TextEncoder().encode(value);

  it("matches the published PBKDF2-HMAC-SHA256 test values", () => {
    expect(hex(pbkdf2Sha256(text("password"), text("salt"), 1, 256))).toBe("120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b");
    expect(hex(pbkdf2Sha256(text("password"), text("salt"), 4096, 256))).toBe("c5e478d59288c841aa530db6845c4c8d962893a001ce4e11a4963873aa98134a");
  });

  it("gives the same hash as the browser's crypto.subtle, so accounts work either way", async () => {
    const salt = "0123456789abcdef0123456789abcdef";
    expect(await hashPassword("homely-test-2026", salt, null)).toBe(await hashPassword("homely-test-2026", salt, crypto.subtle));
  });

  it("lets someone create an account and sign in when the page has no crypto.subtle", async () => {
    const realCrypto = globalThis.crypto;
    vi.stubGlobal("crypto", { getRandomValues: (array: Uint8Array<ArrayBuffer>) => realCrypto.getRandomValues(array) });
    expect(await register("phone@homely.test", "password123", "Dev")).toEqual({ ok: true, email: "phone@homely.test" });
    expect(await signIn("phone@homely.test", "password123")).toEqual({ ok: true, email: "phone@homely.test" });
    vi.unstubAllGlobals();
  });
});

describe("sign-in screen", () => {
  it("shows the welcome survey to a new account but not when that person signs in again", async () => {
    const user = userEvent.setup();
    render(<Root />);

    await user.type(screen.getByLabelText("First name"), "Dev");
    await user.type(screen.getByLabelText("Email"), "dev@example.com");
    await user.type(screen.getByLabelText("Password"), "fridge-pass");
    await user.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByRole("dialog", { name: "Welcome to Homely" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Skip for now" }));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toMatch(/^Good (morning|afternoon|evening), Dev$/);

    await user.click(screen.getAllByRole("button", { name: /Preferences/ })[0]);
    expect(await screen.findByText("Signed in as dev@example.com")).toBeTruthy();
    await user.click(within(document.querySelector(".account-block") as HTMLElement).getByRole("button", { name: "Log out" }));

    expect(screen.getByRole("heading", { name: "Welcome back" })).toBeTruthy();
    expect(screen.queryByLabelText("First name")).toBeNull();
    expect((screen.getByLabelText("Email") as HTMLInputElement).value).toBe("dev@example.com");
    await user.type(screen.getByLabelText("Password"), "fridge-pass");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect((await screen.findAllByRole("button", { name: /Preferences/ })).length).toBeGreaterThan(0);
    expect(screen.queryByRole("dialog", { name: "Welcome to Homely" })).toBeNull();
    // Creating an account and signing in each hash the password, which is slow on purpose (so guessing is
    // slow too), so this test gets more than the usual 5 seconds when the whole suite runs at once.
  }, 15_000);

  it("logs out from the side panel, and changes the greeting when you rename yourself in Preferences", async () => {
    const user = userEvent.setup();
    await register("dev@example.com", "fridge-pass", "Dev");
    render(<Root />);
    await user.click(await screen.findByRole("button", { name: "Skip for now" }));

    await user.click(screen.getAllByRole("button", { name: /Preferences/ })[0]);
    const nameField = await screen.findByLabelText("First name");
    await user.clear(nameField);
    await user.type(nameField, "Devi");
    await user.click(screen.getByRole("button", { name: "Save name" }));
    expect(screen.getByRole("status").textContent).toContain("Saved");
    await user.click(screen.getAllByRole("button", { name: /Dashboard|Home/ })[0]);
    expect((await screen.findByRole("heading", { level: 1 })).textContent).toMatch(/, Devi$/);

    const sidebarLogout = document.querySelector(".sidebar-logout") as HTMLElement;
    await user.click(sidebarLogout);
    expect(screen.getByRole("heading", { name: "Welcome back" })).toBeTruthy();
  });

  it("asks for the password again after a week away, and keeps each account's data separate", async () => {
    keepSignedIn("dev@example.com", localStorage, new Date(Date.now() - 8 * 24 * 60 * 60 * 1000));
    render(<Root />);
    expect(screen.getByRole("heading", { name: "Welcome back" })).toBeTruthy();
    expect(localStorage.getItem(accountDataKey("dev@example.com"))).toBeNull();
    expect(accountDataKey("DEV@example.com")).not.toBe(accountDataKey("friend@example.com"));
  });
});
