import { describe, expect, it } from "vitest";
import { finishCooking, startCooking } from "./actions";
import {
  cancelTimer,
  formatCountdown,
  formatDuration,
  goToStep,
  ingredientsInStep,
  markAlerted,
  readSession,
  secondsLeft,
  startTimer,
  stepTimerSeconds,
  timersToAlert,
} from "./cooking";
import { RECIPES } from "./data/catalog";
import { EMPTY_STATE } from "./homelyStore";

const shakshuka = RECIPES.find((recipe) => recipe.name === "Shakshuka")!;
const start = new Date(2026, 9, 31, 18, 0, 0);
const later = (seconds: number) => new Date(start.getTime() + seconds * 1000);

describe("finding timers in recipe steps", () => {
  it("reads the time a step calls for", () => {
    expect(stepTimerSeconds("Simmer 25 minutes until lentils are tender")).toBe(1500);
    expect(stepTimerSeconds("Sear salmon 4 minutes per side, basting with garlic butter.")).toBe(240);
    expect(stepTimerSeconds("Add broccoli and garlic, stir-fry 3–4 minutes.")).toBe(180);
    expect(stepTimerSeconds("Simmer into a thick sauce, about 10 minutes.")).toBe(600);
    expect(stepTimerSeconds("Bake for 1 hour")).toBe(3600);
    expect(stepTimerSeconds("Rest 30 seconds")).toBe(30);
  });

  it("gives steps with no time no timer", () => {
    expect(stepTimerSeconds("Whisk the eggs in a bowl with a pinch of salt.")).toBeNull();
    expect(stepTimerSeconds("Refrigerate overnight and top with banana.")).toBeNull();
  });

  it("gives every recipe that involves cooking at least one timer", () => {
    const noCook = ["Greek Yogurt Parfait", "Caprese Salad", "Overnight Oats", "Spinach & Feta Wrap", "Cottage Cheese Bowl", "Cucumber Feta Salad"];
    const missingTimer = RECIPES.filter((recipe) => !noCook.includes(recipe.name))
      .filter((recipe) => !recipe.steps.some((step) => stepTimerSeconds(step) !== null))
      .map((recipe) => recipe.name);
    expect(missingTimer).toEqual([]);
  });

  it("formats countdowns and durations", () => {
    expect(formatCountdown(1500)).toBe("25:00");
    expect(formatCountdown(8.2)).toBe("0:09");
    expect(formatCountdown(3900)).toBe("1:05:00");
    expect(formatCountdown(-5)).toBe("0:00");
    expect(formatDuration(1500)).toBe("25 min");
    expect(formatDuration(5400)).toBe("1 hr 30 min");
    expect(formatDuration(45)).toBe("45 sec");
  });
});

describe("a cooking session", () => {
  it("moves between steps without going past the first or last", () => {
    const session = startCooking(EMPTY_STATE, shakshuka).cooking!;
    expect(session.stepIndex).toBe(0);
    expect(goToStep(session, shakshuka, 2).stepIndex).toBe(2);
    expect(goToStep(session, shakshuka, -1).stepIndex).toBe(0);
    expect(goToStep(session, shakshuka, 99).stepIndex).toBe(shakshuka.steps.length - 1);
  });

  it("keeps a timer running after moving to another step, and alerts exactly once", () => {
    let session = startCooking(EMPTY_STATE, shakshuka).cooking!;
    session = startTimer(session, 1, 600, start);
    session = goToStep(session, shakshuka, 2);
    expect(secondsLeft(session.timers[0], later(120))).toBe(480);
    expect(timersToAlert(session, later(599))).toEqual([]);
    expect(timersToAlert(session, later(600)).map((timer) => timer.stepIndex)).toEqual([1]);
    session = markAlerted(session, [1]);
    expect(timersToAlert(session, later(700))).toEqual([]);
  });

  it("restarts or cancels a step's timer", () => {
    let session = startTimer(startCooking(EMPTY_STATE, shakshuka).cooking!, 1, 600, start);
    session = startTimer(session, 1, 600, later(300));
    expect(session.timers).toHaveLength(1);
    expect(secondsLeft(session.timers[0], later(300))).toBe(600);
    expect(cancelTimer(session, 1).timers).toEqual([]);
  });

  it("'Done cooking' logs the meal, uses the ingredients, and ends the session", () => {
    const eggs = { id: "e", name: "Eggs", category: "Protein" as const, quantity: 6, unit: "count", expiry: "2026-11-20", addedAt: start.toISOString() };
    const cooking = startCooking({ ...EMPTY_STATE, items: [eggs] }, shakshuka);
    const { state, used } = finishCooking(cooking, shakshuka, start);
    expect(state.cooking).toBeNull();
    expect(state.cookLog).toEqual([expect.objectContaining({ recipeId: shakshuka.id, cookedAt: start.toISOString(), servingsEaten: 1, cooked: true })]);
    // Shakshuka uses 4 eggs.
    expect(state.items[0].quantity).toBe(2);
    expect(used).toEqual(["Eggs"]);
  });

  it("restores a saved session, and drops one that's broken or for a recipe that no longer exists", () => {
    const saved = { recipeId: shakshuka.id, stepIndex: 2, timers: [{ stepIndex: 1, endsAt: later(600).toISOString(), durationSeconds: 600, alerted: false }, { bad: true }] };
    expect(readSession(saved, RECIPES)).toEqual({ ...saved, timers: [saved.timers[0]] });
    expect(readSession({ ...saved, stepIndex: 40 }, RECIPES)?.stepIndex).toBe(shakshuka.steps.length - 1);
    expect(readSession({ ...saved, recipeId: "gone" }, RECIPES)).toBeNull();
    expect(readSession("nonsense", RECIPES)).toBeNull();
  });
});

describe("ingredients in each step", () => {
  const recipe = (name: string) => RECIPES.find((candidate) => candidate.name === name)!;

  it("finds ingredients by their first or last word, including plurals", () => {
    const dal = recipe("Red Lentil Dal");
    expect(ingredientsInStep(dal, dal.steps[1])).toEqual(["onion", "garlic"]);
    expect(ingredientsInStep(dal, dal.steps[2])).toEqual(["lentils", "tomato"]);
    const tacos = recipe("Black Bean Tacos");
    expect(ingredientsInStep(tacos, "Top with cheese, avocado and salsa mix.")).toEqual(["avocado", "cheddar cheese"]);
    const toast = recipe("Avocado Toast with Egg");
    expect(ingredientsInStep(toast, toast.steps[2])).toEqual(["eggs"]);
  });

  it("gives every built-in ingredient an amount, and no amounts for ingredients a recipe doesn't use", () => {
    for (const { name, ingredients, amounts } of RECIPES) {
      expect(Object.keys(amounts ?? {}).sort(), name).toEqual([...ingredients].sort());
    }
  });
});
