import type { Recipe } from "./data/catalog";
import { hasWordStarting, singular } from "./search";

/** A timer the cook started on one step. Runs on, even after moving to another step. */
export interface StepTimer {
  stepIndex: number;
  /** ISO timestamp the timer reaches zero. Stored as a time, not a countdown, so it survives a refresh. */
  endsAt: string;
  durationSeconds: number;
  /** True once the finished-timer alert has been shown, so it only plays once. */
  alerted: boolean;
}

/** Where the user is in cooking one recipe. Saved so a refresh doesn't lose it. */
export interface CookingSession {
  recipeId: string;
  stepIndex: number;
  timers: StepTimer[];
}

const UNIT_SECONDS: Record<string, number> = { second: 1, sec: 1, minute: 60, min: 60, hour: 3600, hr: 3600 };
// "25 minutes", "3–4 minutes" (uses the first number, so you check early), "1 hour", "90 sec".
const DURATION_PATTERN = /(\d+(?:\.\d+)?)(?:\s*(?:-|–|to)\s*\d+(?:\.\d+)?)?\s*(second|sec|minute|min|hour|hr)s?\b/i;

/** The timer a step calls for, e.g. "Simmer 25 minutes" → 1500 seconds, or null if it has none. */
export function stepTimerSeconds(step: string): number | null {
  const match = DURATION_PATTERN.exec(step);
  if (!match) return null;
  const seconds = Math.round(Number(match[1]) * UNIT_SECONDS[match[2].toLowerCase()]);
  return seconds > 0 ? seconds : null;
}

/** "25:00", "1:05:00", "0:09". */
export function formatCountdown(totalSeconds: number): string {
  const seconds = Math.max(0, Math.ceil(totalSeconds));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = String(seconds % 60).padStart(2, "0");
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${secs}` : `${minutes}:${secs}`;
}

/** "25 min", "1 hr 30 min", "45 sec". */
export function formatDuration(totalSeconds: number): string {
  if (totalSeconds < 60) return `${totalSeconds} sec`;
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.round((totalSeconds % 3600) / 60);
  if (hours === 0) return `${minutes} min`;
  return minutes === 0 ? `${hours} hr` : `${hours} hr ${minutes} min`;
}

export function secondsLeft(timer: StepTimer, now: Date): number {
  return (new Date(timer.endsAt).getTime() - now.getTime()) / 1000;
}

export function startSession(recipe: Recipe): CookingSession {
  return { recipeId: recipe.id, stepIndex: 0, timers: [] };
}

export function goToStep(session: CookingSession, recipe: Recipe, stepIndex: number): CookingSession {
  return { ...session, stepIndex: Math.min(Math.max(stepIndex, 0), recipe.steps.length - 1) };
}

/** Starts (or restarts) the timer for a step. */
export function startTimer(session: CookingSession, stepIndex: number, durationSeconds: number, now: Date = new Date()): CookingSession {
  const timer: StepTimer = {
    stepIndex,
    endsAt: new Date(now.getTime() + durationSeconds * 1000).toISOString(),
    durationSeconds,
    alerted: false,
  };
  return { ...session, timers: [...session.timers.filter((other) => other.stepIndex !== stepIndex), timer] };
}

export function cancelTimer(session: CookingSession, stepIndex: number): CookingSession {
  return { ...session, timers: session.timers.filter((timer) => timer.stepIndex !== stepIndex) };
}

/** Timers that have just hit zero and haven't alerted yet. */
export function timersToAlert(session: CookingSession, now: Date): StepTimer[] {
  return session.timers.filter((timer) => !timer.alerted && secondsLeft(timer, now) <= 0);
}

export function markAlerted(session: CookingSession, stepIndexes: number[]): CookingSession {
  const alerted = new Set(stepIndexes);
  return { ...session, timers: session.timers.map((timer) => (alerted.has(timer.stepIndex) ? { ...timer, alerted: true } : timer)) };
}

/** Validates a saved session; returns null if it's malformed or the recipe no longer exists. */
export function readSession(value: unknown, recipes: Recipe[]): CookingSession | null {
  if (typeof value !== "object" || value === null) return null;
  const saved = value as Record<string, unknown>;
  const recipe = recipes.find((candidate) => candidate.id === saved.recipeId);
  if (!recipe || typeof saved.stepIndex !== "number" || !Array.isArray(saved.timers)) return null;
  const timers = saved.timers.filter(
    (timer): timer is StepTimer =>
      typeof timer === "object" &&
      timer !== null &&
      typeof timer.stepIndex === "number" &&
      typeof timer.endsAt === "string" &&
      !Number.isNaN(new Date(timer.endsAt).getTime()) &&
      typeof timer.durationSeconds === "number" &&
      typeof timer.alerted === "boolean",
  );
  return { recipeId: recipe.id, stepIndex: Math.min(Math.max(Math.round(saved.stepIndex), 0), recipe.steps.length - 1), timers };
}

/** True when the step mentions this word, so "tortillas" finds "tortilla" and "eggs" finds "egg". */
function stepMentions(step: string, word: string): boolean {
  return hasWordStarting(step, singular(word));
}

/**
 * The recipe's ingredients a step uses, in recipe order. A step mentions an ingredient by its first
 * or last word: "Sear the chicken" uses "chicken breast", "top with cheese" uses "cheddar cheese".
 */
export function ingredientsInStep(recipe: Recipe, step: string): string[] {
  const text = step.toLowerCase();
  return recipe.ingredients.filter((ingredient) => {
    const words = ingredient.split(/\s+/);
    return stepMentions(text, words[0]) || stepMentions(text, words[words.length - 1]);
  });
}
