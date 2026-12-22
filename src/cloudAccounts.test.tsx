import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { accountDataKey, keepSignedIn } from "./auth";
import { addDays } from "./expiry";
import { FakeSupabase } from "./fakeSupabase";
import { DEFAULT_SETTINGS } from "./homelyStore";
import { Root } from "./Root";

let server: FakeSupabase;
let projects = 0;

beforeEach(() => {
  localStorage.clear();
  connect(new FakeSupabase(""));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

/** Points Homely at a fake project. A new address gives a new client, as on another device. */
function connect(fake: FakeSupabase) {
  projects += 1;
  const url = `https://project${projects}.supabase.test`;
  server = fake;
  vi.stubEnv("VITE_SUPABASE_URL", url);
  vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) =>
      String(input).startsWith(url) ? fake.fetch(input, init) : new Response(JSON.stringify({ meals: null }), { status: 200 }),
    ),
  );
}

/** Switches to a phone or laptop with nothing saved on it, connected to the same project. */
function anotherDevice() {
  cleanup();
  localStorage.clear();
  connect(server);
}

function savedFridge(email: string, names: string[]) {
  const now = new Date();
  localStorage.setItem(
    accountDataKey(email),
    JSON.stringify({
      items: names.map((name) => ({ id: crypto.randomUUID(), name, category: "Other", quantity: 1, unit: "count", expiry: addDays(now, 9), addedAt: now.toISOString() })),
      settings: DEFAULT_SETTINGS,
      onboarded: true,
    }),
  );
}

async function signIn(email: string, password: string) {
  const user = userEvent.setup();
  render(<Root />);
  await screen.findByLabelText("Email");
  // A new device opens on "Create your account".
  if (screen.queryByLabelText("First name")) await user.click(screen.getByRole("button", { name: "Sign in" }));
  const emailBox = screen.getByLabelText("Email");
  await user.clear(emailBox);
  await user.type(emailBox, email);
  await user.type(screen.getByLabelText("Password"), password);
  await user.click(screen.getByRole("button", { name: "Sign in" }));
  return user;
}

async function openFridge(user: ReturnType<typeof userEvent.setup>) {
  await user.click((await screen.findAllByRole("button", { name: /My Fridge|^Fridge/ }))[0]);
  // The page itself arrives after a short transition.
  await screen.findByRole("form", { name: "Add an item by hand" });
}

describe("online accounts", () => {
  it("shows food added on one device after signing in on another, and never to someone else", async () => {
    // 1. A new account on the laptop, with milk in the fridge.
    const laptop = userEvent.setup();
    render(<Root />);
    await laptop.type(await screen.findByLabelText("First name"), "Dev");
    await laptop.type(screen.getByLabelText("Email"), "dev@example.com");
    await laptop.type(screen.getByLabelText("Password"), "fridge-pass");
    await laptop.click(screen.getByRole("button", { name: "Create account" }));
    const survey = await screen.findByRole("dialog", { name: "Welcome to Homely" });
    await laptop.click(within(survey).getByRole("checkbox", { name: /Load a sample fridge/ }));
    await laptop.click(within(survey).getByRole("button", { name: "Skip for now" }));
    await openFridge(laptop);
    const addForm = screen.getByRole("form", { name: "Add an item by hand" });
    await laptop.type(within(addForm).getAllByRole("textbox")[0], "Milk");
    await laptop.click(within(addForm).getByRole("button", { name: /Add/ }));
    await waitFor(() => expect(server.fridgeOf("dev@example.com")).toEqual(["Milk"]), { timeout: 3000 });

    // 2. The same account on the phone, which already knows the preferences, so it doesn't ask again.
    anotherDevice();
    const phone = await signIn("dev@example.com", "fridge-pass");
    await openFridge(phone);
    expect(screen.queryByRole("dialog", { name: "Welcome to Homely" })).toBeNull();
    expect(await screen.findByRole("button", { name: /^Milk/ })).toBeTruthy();

    // 3. Someone else doesn't see it.
    server.addUser("friend@example.com", "other-pass", "Friend");
    anotherDevice();
    const friend = await signIn("friend@example.com", "other-pass");
    await friend.click(within(await screen.findByRole("dialog", { name: "Welcome to Homely" })).getByRole("checkbox", { name: /sample fridge/ }));
    await friend.click(screen.getByRole("button", { name: "Skip for now" }));
    await openFridge(friend);
    expect(screen.queryByText("Milk")).toBeNull();
    expect(server.fridgeOf("dev@example.com")).toEqual(["Milk"]);
  }, 30_000);

  it("shares preferences between devices, setting by setting, and never with someone else", async () => {
    const { id } = server.addUser("dev@example.com", "fridge-pass", "Dev");
    const laptop = await signIn("dev@example.com", "fridge-pass");
    const survey = await screen.findByRole("dialog", { name: "Welcome to Homely" });
    await laptop.click(within(survey).getByRole("radio", { name: /^Vegan/ }));
    await laptop.click(within(survey).getByRole("button", { name: "Start tracking" }));
    await waitFor(() => expect(server.preferences[id]).toMatchObject({ diet: "Vegan", calorie_goal: 2200 }), { timeout: 3000 });

    // A new device already knows them.
    anotherDevice();
    const phone = await signIn("dev@example.com", "fridge-pass");
    await phone.click((await screen.findAllByRole("button", { name: /Preferences/ }))[0]);
    const calories = (await screen.findByLabelText("Daily calorie goal")) as HTMLInputElement;
    expect(screen.queryByRole("dialog", { name: "Welcome to Homely" })).toBeNull();
    expect(screen.getByRole("radio", { name: /^Vegan/ }).getAttribute("aria-checked")).toBe("true");

    // While a new calorie goal is half typed here, the other device changes the diet. Saving keeps both.
    await phone.clear(calories);
    await phone.type(calories, "1900");
    server.preferences[id].diet = "Keto";
    act(() => void fireEvent(window, new Event("focus")));
    await waitFor(() => expect(screen.getByRole("radio", { name: /^Keto/ }).getAttribute("aria-checked")).toBe("true"));
    expect(calories.value).toBe("1900");
    await phone.click(screen.getByRole("button", { name: "Save preferences" }));
    await waitFor(() => expect(server.preferences[id]).toMatchObject({ diet: "Keto", calorie_goal: 1900 }), { timeout: 3000 });

    server.addUser("friend@example.com", "other-pass", "Friend");
    anotherDevice();
    await signIn("friend@example.com", "other-pass");
    expect(await screen.findByRole("dialog", { name: "Welcome to Homely" })).toBeTruthy();
  }, 30_000);

  it("still syncs the fridge before the preferences table has been created", async () => {
    server.addUser("dev@example.com", "fridge-pass", "Dev");
    savedFridge("dev@example.com", ["Rice"]);
    const realFetch = server.fetch.bind(server);
    server.fetch = async (input, init) =>
      String(input).includes("/preferences")
        ? new Response(JSON.stringify({ code: "PGRST205", message: "Could not find the table" }), { status: 404, headers: { "Content-Type": "application/json" } })
        : realFetch(input, init);
    await signIn("dev@example.com", "fridge-pass");
    await waitFor(() => expect(server.fridgeOf("dev@example.com")).toEqual(["Rice"]), { timeout: 5000 });
    expect(screen.queryByText(/only on this device for now/)).toBeNull();
  }, 15_000);

  it("brings along the fridge from before accounts were online", async () => {
    keepSignedIn("dev@example.com");
    savedFridge("dev@example.com", ["Rice", "Eggs"]);
    const user = userEvent.setup();
    render(<Root />);
    expect(await screen.findByText(/Homely accounts now work on all your devices/)).toBeTruthy();
    await user.type(screen.getByLabelText("First name"), "Dev");
    await user.type(screen.getByLabelText("Password"), "fridge-pass");
    await user.click(screen.getByRole("button", { name: "Create account" }));
    await waitFor(() => expect(server.fridgeOf("dev@example.com")).toEqual(["Eggs", "Rice"]), { timeout: 5000 });
  }, 15_000);

  it("keeps changes made offline and saves them when the connection returns", async () => {
    server.addUser("dev@example.com", "fridge-pass", "Dev");
    savedFridge("dev@example.com", ["Rice", "Eggs"]);
    const user = await signIn("dev@example.com", "fridge-pass");
    await waitFor(() => expect(server.fridgeOf("dev@example.com")).toEqual(["Eggs", "Rice"]), { timeout: 5000 });

    server.offline = true;
    await openFridge(user);
    await user.click(screen.getByRole("button", { name: "Remove Eggs" }));
    expect(await screen.findByText(/only on this device for now/, {}, { timeout: 15_000 })).toBeTruthy(); // Supabase retries for a while first.
    expect(server.fridgeOf("dev@example.com")).toEqual(["Eggs", "Rice"]);

    server.offline = false;
    act(() => void fireEvent(window, new Event("online")));
    await waitFor(() => expect(server.fridgeOf("dev@example.com")).toEqual(["Rice"]), { timeout: 3000 });
    await waitFor(() => expect(screen.queryByText(/only on this device for now/)).toBeNull());
    expect(server.writes).toEqual(["save Eggs, Rice", "delete Eggs"]);
  }, 30_000);

  it("on a new device, waits for the fridge instead of showing an empty one, and can retry", async () => {
    server.addUser("dev@example.com", "fridge-pass", "Dev");
    const realFetch = server.fetch.bind(server);
    let blockData = true;
    server.fetch = async (input, init) => {
      if (blockData && String(input).includes("/rest/")) throw new TypeError("Failed to fetch");
      return realFetch(input, init);
    };
    const user = await signIn("dev@example.com", "fridge-pass");
    expect(await screen.findByText(/Couldn't reach your fridge/, {}, { timeout: 15_000 })).toBeTruthy();
    expect(screen.queryByRole("dialog", { name: "Welcome to Homely" })).toBeNull();
    blockData = false;
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("dialog", { name: "Welcome to Homely" })).toBeTruthy();
  }, 25_000);

  it("explains a confirmation email, a wrong password, and an expired link", async () => {
    server.confirmEmails = true;
    window.history.replaceState(null, "", "/#error=access_denied&error_code=otp_expired&error_description=expired");
    const user = userEvent.setup();
    render(<Root />);
    expect((await screen.findByRole("alert")).textContent).toContain("expired");
    await user.type(screen.getByLabelText("First name"), "Dev");
    await user.type(screen.getByLabelText("Email"), "dev@example.com");
    await user.type(screen.getByLabelText("Password"), "fridge-pass");
    await user.click(screen.getByRole("button", { name: "Create account" }));
    expect((await screen.findByRole("status")).textContent).toContain("Check dev@example.com");
    await user.type(screen.getByLabelText("Password"), "fridge-pass");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect((await screen.findByRole("alert")).textContent).toContain("confirmation email first");
    await user.type(screen.getByLabelText("Password"), "-wrong");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("don't match"));
  }, 15_000);

  it("resets a forgotten password from the emailed link, keeping the fridge", async () => {
    server.addUser("dev@example.com", "old-password", "Dev");
    savedFridge("dev@example.com", ["Rice"]);
    const user = await signIn("dev@example.com", "old-password");
    await waitFor(() => expect(server.fridgeOf("dev@example.com")).toEqual(["Rice"]), { timeout: 5000 });

    // On a new device, with the password forgotten.
    anotherDevice();
    render(<Root />);
    await user.click(await screen.findByRole("button", { name: "Sign in" }));
    await user.click(screen.getByRole("button", { name: "Forgot password?" }));
    await user.click(screen.getByRole("button", { name: "Email me a link" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Enter an email address");
    await user.type(screen.getByLabelText("Email"), "Dev@example.com");
    await user.click(screen.getByRole("button", { name: "Email me a link" }));
    // Doesn't reveal whether the account exists.
    expect((await screen.findByRole("status")).textContent).toContain("If there's an account for");
    expect(server.resetsSentTo).toEqual(["dev@example.com"]);

    // Opening the link.
    anotherDevice();
    window.history.replaceState(null, "", `/${server.resetLinkHash("dev@example.com")}`);
    render(<Root />);
    expect(await screen.findByRole("heading", { name: "Choose a new password" })).toBeTruthy();
    await user.type(screen.getByLabelText("New password"), "short");
    await user.click(screen.getByRole("button", { name: "Save new password" }));
    expect((await screen.findByRole("alert")).textContent).toContain("at least 8");
    await user.type(screen.getByLabelText("New password"), "-but-longer");
    await user.click(screen.getByRole("button", { name: "Save new password" }));
    await openFridge(user);
    expect(await screen.findByRole("button", { name: /^Rice/ })).toBeTruthy();
    expect(server.users[0].password).toBe("short-but-longer");
    expect(window.location.hash).toBe("");
  }, 30_000);

  it("deletes an account from the server and this device, after asking", async () => {
    server.addUser("dev@example.com", "fridge-pass", "Dev");
    server.addUser("friend@example.com", "other-pass", "Friend");
    savedFridge("dev@example.com", ["Rice"]);
    const user = await signIn("dev@example.com", "fridge-pass");
    await waitFor(() => expect(server.fridgeOf("dev@example.com")).toEqual(["Rice"]), { timeout: 5000 });
    await user.click((await screen.findAllByRole("button", { name: /Preferences/ }))[0]);
    await user.click(await screen.findByRole("button", { name: "Delete account" }));
    const dialog = screen.getByRole("dialog", { name: "Delete your account?" });
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(server.users).toHaveLength(2);

    // Offline, nothing is deleted anywhere.
    server.offline = true;
    await user.click(screen.getByRole("button", { name: "Delete account" }));
    await user.click(await screen.findByRole("button", { name: "Delete my account" }));
    expect(await screen.findByText(/Couldn't delete your account/, {}, { timeout: 12_000 })).toBeTruthy();
    expect(localStorage.getItem(accountDataKey("dev@example.com"))).toContain("Rice");

    server.offline = false;
    await user.click(screen.getByRole("button", { name: "Delete account" }));
    await user.click(await screen.findByRole("button", { name: "Delete my account" }));
    expect(await screen.findByRole("heading", { name: "Create your account" })).toBeTruthy();
    expect(server.users.map((left) => left.email)).toEqual(["friend@example.com"]);
    expect(server.rows).toEqual([]);
    await waitFor(() => expect(JSON.stringify(localStorage)).not.toMatch(/dev@example\.com|Rice/));
  }, 30_000);

  it("logs out even when offline", async () => {
    server.addUser("dev@example.com", "fridge-pass", "Dev");
    savedFridge("dev@example.com", ["Rice"]);
    const user = await signIn("dev@example.com", "fridge-pass");
    await screen.findByRole("heading", { level: 1, name: /, Dev$/ });
    server.offline = true;
    await user.click(document.querySelector(".sidebar-logout") as HTMLElement);
    expect(await screen.findByRole("heading", { name: "Welcome back" }, { timeout: 10_000 })).toBeTruthy();
    expect(localStorage.getItem("homely.cloudSession.v1")).toBeNull();
  }, 20_000);
});
