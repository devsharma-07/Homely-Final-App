import { describe, expect, it } from "vitest";
import { markBusy, modelsToTry } from "../api/_gemini";

describe("choosing which Gemini model to ask", () => {
  it("skips a model that was just busy for a few minutes, then tries it first again", () => {
    const models = ["fast-model", "backup-model", "lite-model"];
    markBusy("fast-model", 1_000);
    expect(modelsToTry(models, 2_000)).toEqual(["backup-model", "lite-model", "fast-model"]);
    expect(modelsToTry(models, 1_000 + 5 * 60_000)).toEqual(models);
  });
});
