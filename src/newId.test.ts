import { afterEach, describe, expect, it, vi } from "vitest";
import { finishOnboarding } from "./actions";
import { DEFAULT_SETTINGS, EMPTY_STATE } from "./homelyStore";
import { newId } from "./newId";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

afterEach(() => vi.unstubAllGlobals());

/** Makes the page behave like a phone on http://192.168.x.x: no crypto.randomUUID. */
function withoutRandomUUID() {
  const realCrypto = globalThis.crypto;
  vi.stubGlobal("crypto", { getRandomValues: (array: Uint8Array<ArrayBuffer>) => realCrypto.getRandomValues(array) });
}

// Regression: on a phone opening http://192.168.x.x, crypto.randomUUID doesn't exist,
// so "Start tracking" on the welcome screen threw an error and did nothing.
describe("IDs on pages that aren't https or localhost", () => {
  it("still makes valid, unique IDs", () => {
    withoutRandomUUID();
    const ids = Array.from({ length: 200 }, newId);
    expect(ids.every((id) => UUID_PATTERN.test(id))).toBe(true);
    expect(new Set(ids).size).toBe(200);
  });

  it("lets the welcome setup load the sample fridge", () => {
    withoutRandomUUID();
    const state = finishOnboarding(EMPTY_STATE, DEFAULT_SETTINGS, true);
    expect(state.onboarded).toBe(true);
    expect(state.items.length).toBeGreaterThan(20);
    expect(new Set(state.items.map((item) => item.id)).size).toBe(state.items.length);
  });

  it("uses the browser's own UUIDs when they're available", () => {
    expect(UUID_PATTERN.test(newId())).toBe(true);
  });
});
