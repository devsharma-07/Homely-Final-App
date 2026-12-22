import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as scanFunction } from "../api/scan";
import { FakeSupabase } from "./fakeSupabase";
import { Root } from "./Root";

// The real app and the real scan function, with recorded answers in place of Gemini and Supabase.
const gemini = vi.hoisted(() => vi.fn());
vi.mock("@google/genai", () => ({
  ApiError: class extends Error {},
  GoogleGenAI: class {
    models = { generateContent: gemini };
  },
}));

const FOUND = { photoKind: "receipt", items: [{ name: "Milk", category: "Dairy", quantity: 1, unit: "carton", shelfLifeDays: 7, shelfLifeNote: "", level: "full" }] };
let server: FakeSupabase;
let projects = 0;

function connect(fake: FakeSupabase) {
  const url = `https://limits${++projects}.supabase.test`;
  server = fake;
  vi.stubEnv("VITE_SUPABASE_URL", url);
  vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).startsWith(url)) return fake.fetch(input, init);
      if (String(input) === "/api/scan") return scanFunction(scanRequest(new Headers(init?.headers), String(init?.body)));
      return new Response(JSON.stringify({ meals: null }), { status: 200 });
    }),
  );
}

function scanRequest(headers: Headers = new Headers(), body = JSON.stringify({ image: "AAAA", mediaType: "image/jpeg" })) {
  return new Request("http://localhost/api/scan", { method: "POST", headers: Object.fromEntries(headers.entries()), body });
}

beforeEach(() => {
  localStorage.clear();
  gemini.mockReset().mockResolvedValue({ text: JSON.stringify(FOUND) });
  vi.stubEnv("GEMINI_API_KEY", "test-key");
  connect(new FakeSupabase(""));
  const { id } = server.addUser("dev@example.com", "fridge-pass", "Dev");
  // Already answered the welcome questions.
  server.preferences[id] = { diet: "Omnivore", goals: ["Eat Healthier"], calorie_goal: 2200, allergies: [], cuisines: [], favorite_foods: [] };
  // jsdom can't decode or draw images, so stand in for the browser's photo tools.
  vi.stubGlobal("createImageBitmap", async () => ({ width: 2000, height: 1500, close: () => undefined }));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage: () => undefined } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/jpeg;base64,AAAA");
  URL.createObjectURL = () => "blob:photo";
  URL.revokeObjectURL = () => undefined;
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

/** Signs in on a device with nothing saved on it, which is also what clearing the browser's data leaves. */
async function openOnNewDevice() {
  cleanup();
  localStorage.clear();
  connect(server);
  vi.stubGlobal("createImageBitmap", async () => ({ width: 2000, height: 1500, close: () => undefined }));
  const user = userEvent.setup();
  render(<Root />);
  await user.click(await screen.findByRole("button", { name: "Sign in" }));
  await user.type(screen.getByLabelText("Email"), "dev@example.com");
  await user.type(screen.getByLabelText("Password"), "fridge-pass");
  await user.click(screen.getByRole("button", { name: "Sign in" }));
  await screen.findAllByRole("button", { name: "Scan groceries" });
  return user;
}

async function scanReceipt(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getAllByRole("button", { name: "Scan groceries" })[0]);
  await user.click(await screen.findByRole("button", { name: /Scan a receipt/ }));
  await user.upload(screen.getByLabelText(/Choose a photo/), new File(["x"], "receipt.jpg", { type: "image/jpeg" }));
}

describe("daily AI limits on an account", () => {
  it("counts a scan on the laptop on the phone too, even after clearing the browser", async () => {
    const laptop = await openOnNewDevice();
    await scanReceipt(laptop);
    await screen.findByRole("dialog", { name: /Found 1 item/ });

    const phone = await openOnNewDevice();
    await phone.click(screen.getAllByRole("button", { name: "Scan groceries" })[0]);
    expect(await screen.findByText(/^9 of 10 scans left today/)).toBeTruthy();
  }, 30_000);

  it("doesn't charge for a scan that failed", async () => {
    gemini.mockRejectedValue(new Error("fetch failed"));
    const user = await openOnNewDevice();
    await scanReceipt(user);
    expect(await screen.findByText("Something went wrong while scanning.")).toBeTruthy();
    expect(server.aiUsage).toMatchObject([{ feature: "scan", tries: 1, used: 0 }]);
  }, 20_000);

  it("refuses when another device used the last scan a moment ago", async () => {
    const user = await openOnNewDevice();
    await user.click(screen.getAllByRole("button", { name: "Scan groceries" })[0]);
    expect(await screen.findByText(/^10 of 10 scans left today/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /Scan a receipt/ }));
    server.aiLimit = 0;
    await user.upload(screen.getByLabelText(/Choose a photo/), new File(["x"], "receipt.jpg", { type: "image/jpeg" }));
    expect(await screen.findByText(/You've used today's scans/)).toBeTruthy();
    expect(gemini).not.toHaveBeenCalled();
  }, 20_000);

  it("turns away anyone not signed in, before Gemini is asked", async () => {
    expect((await scanFunction(scanRequest())).status).toBe(401);
    expect((await scanFunction(scanRequest(new Headers({ Authorization: "Bearer made-up" })))).status).toBe(401);
    expect(gemini).not.toHaveBeenCalled();
  });

  it("doesn't run the AI uncounted when Supabase can't be reached", async () => {
    server.offline = true;
    expect((await scanFunction(scanRequest(new Headers({ Authorization: "Bearer any" })))).status).toBe(503);
    expect(gemini).not.toHaveBeenCalled();
  });

  it("still works without accounts when Supabase isn't set up", async () => {
    vi.stubEnv("VITE_SUPABASE_URL", "");
    expect((await scanFunction(scanRequest())).status).toBe(200);
  });
});
