import type { Recipe } from "../data/catalog";
import { expiredLabel, type ExpiredIngredient, type ShortIngredient } from "../recommend";

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

interface IngredientListProps {
  recipe: Recipe;
  /** Ingredients that aren't in the fridge. */
  missing: ReadonlySet<string>;
  /** Shown after a missing ingredient, like "need to buy". */
  missingLabel: string;
  /** Ingredients covered only by expired food, with how long ago it expired. */
  expired?: readonly ExpiredIngredient[];
  /** Ingredients the fridge has some of, but not enough. */
  short?: readonly ShortIngredient[];
}

/** Each ingredient with a ✓ or + for whether it's in the fridge, and how much the recipe uses. */
export function IngredientList({ recipe, missing, missingLabel, expired = [], short = [] }: IngredientListProps) {
  return (
    <ul className="ingredient-checks">
      {recipe.ingredients.map((ingredient) => {
        const have = !missing.has(ingredient);
        const stale = expired.find((entry) => entry.ingredient === ingredient);
        const notEnough = short.find((entry) => entry.ingredient === ingredient);
        const amount = recipe.amounts?.[ingredient];
        return (
          <li key={ingredient} className={have ? (stale ? "ingredient-stale" : "") : "ingredient-missing"}>
            <span className="ingredient-dot">{have ? "✓" : "+"}</span>
            <span className="ingredient-name">
              {capitalize(ingredient)}
              {!have && !notEnough && ` (${missingLabel})`}
              {notEnough && (
                <span className="ingredient-short">
                  Only {notEnough.have} left · needs {notEnough.need}
                </span>
              )}
              {stale && <span className="ingredient-expired">{capitalize(expiredLabel(stale.daysAgo))} · check before use</span>}
            </span>
            {amount && <span className="ingredient-amount">{amount}</span>}
          </li>
        );
      })}
    </ul>
  );
}

/** "For 3 servings", when the recipe has amounts to go with it. */
export function ServingsNote({ recipe }: { recipe: Recipe }) {
  if (!recipe.amounts || recipe.web) return null;
  return (
    <span className="servings-note">
      For {recipe.servings} serving{recipe.servings === 1 ? "" : "s"}
    </span>
  );
}
