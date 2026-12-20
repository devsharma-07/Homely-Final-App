import type { ImportedRecipe } from "../api/import";
import { EMPTY_OWN_RECIPE, type OwnRecipeForm } from "./ownRecipe";
import { shrinkPhoto } from "./scanClient";
import { recordImport } from "./scanLimit";

/** Where a recipe is imported from. */
export type ImportSource = { kind: "photo"; file: File } | { kind: "website"; url: string } | { kind: "video"; url: string };

/** Reads a recipe from a screenshot, website, or YouTube video. Throws an Error with a message for the user. */
export async function importRecipe(source: ImportSource): Promise<ImportedRecipe> {
  let body: Record<string, string>;
  if (source.kind === "photo") {
    if (!source.file.type.startsWith("image/")) throw new Error("That file isn't a photo.");
    try {
      body = { kind: "photo", image: await shrinkPhoto(source.file), mediaType: "image/jpeg" };
    } catch {
      throw new Error("Couldn't open that photo. Try a JPEG or PNG.");
    }
  } else {
    body = { kind: source.kind, url: source.url.trim() };
  }

  let response: Response;
  try {
    response = await fetch("/api/import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new Error("Couldn't reach Homely's server. Check your connection and try again.");
  }
  const json = (await response.json().catch(() => null)) as (ImportedRecipe & { error?: string }) | null;
  if (!response.ok || !json || json.error) throw new Error(json?.error ?? `Importing failed (error ${response.status}).`);
  recordImport();
  return json;
}

/** The "Type it in" form, filled in from an imported recipe for the user to check. */
export function importedToForm(recipe: ImportedRecipe): OwnRecipeForm {
  return {
    name: recipe.name,
    cuisine: recipe.cuisine,
    servings: recipe.servings === null ? EMPTY_OWN_RECIPE.servings : String(recipe.servings),
    minutes: recipe.minutes === null ? EMPTY_OWN_RECIPE.minutes : String(recipe.minutes),
    calories: recipe.calories === null ? "" : String(recipe.calories),
    ingredients: recipe.ingredients.join("\n"),
    steps: recipe.steps.join("\n"),
  };
}
