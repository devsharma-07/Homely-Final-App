import type { RecipePhoto } from "../data/catalog";
import type { ScoredRecipe } from "../recommend";
import { Dialog } from "./Dialog";
import { Icon } from "./Icon";
import { RecipeThumb } from "./RecipeThumb";
import { IngredientList, ServingsNote } from "./IngredientList";

interface RecipeDialogProps {
  recipe: ScoredRecipe;
  timesCooked: number;
  onClose: () => void;
  onCook: () => void;
  onStartCooking: () => void;
  /** True when this recipe is the one being cooked right now. */
  cookingThis: boolean;
  /** True while Homely's AI is estimating an online recipe's calories. */
  estimatingCalories?: boolean;
  isFavorite: boolean;
  onToggleFavorite: () => void;
  /** How many of the user's folders hold this recipe. */
  folderCount: number;
  onSaveToFolder: () => void;
  /** How many of the missing ingredients are already on the grocery list. */
  missingOnList: number;
  onAddMissing: () => void;
}

/** "about 520 kcal" from the AI, "roughly 480 kcal" from the ingredient table. */
function caloriesText(recipe: ScoredRecipe, estimating: boolean): string {
  if (!recipe.web) return `${recipe.calories} kcal`;
  if (estimating) return "estimating calories…";
  if (recipe.web.estimate === "ai") return `about ${recipe.calories} kcal`;
  if (recipe.web.estimate === "table") return `roughly ${recipe.calories} kcal`;
  return "calories unknown";
}

function heroMeta(recipe: ScoredRecipe, estimating: boolean): string {
  const time = recipe.time > 0 ? ` · ${recipe.time} min` : "";
  const place = recipe.web ? `${recipe.web.origin} · from the web` : recipe.cuisine;
  return `${place} · ${caloriesText(recipe, estimating)}${time} · serves ${recipe.servings}`;
}

/** How an online recipe's calories were worked out, so nobody mistakes them for exact numbers. */
function estimateNote(recipe: ScoredRecipe): string {
  if (recipe.web?.estimate === "ai") return "Calories and servings are estimated by Homely's AI.";
  if (recipe.web?.estimate === "table") return "Calories are a rough estimate from the ingredients, for 4 servings.";
  return "Homely couldn't work out this recipe's calories.";
}

// Unsplash asks for links back that say where the visitor came from.
const UNSPLASH_REFERRAL = "utm_source=homely&utm_medium=referral";

/** "Photo by … on Unsplash", which Unsplash asks every app to show with its photos. */
function PhotoCredit({ photo }: { photo: RecipePhoto }) {
  return (
    <p className="recipe-hero-credit">
      Photo by{" "}
      <a href={`${photo.creditUrl}?${UNSPLASH_REFERRAL}`} target="_blank" rel="noreferrer">
        {photo.credit}
      </a>{" "}
      on{" "}
      <a href={`https://unsplash.com/?${UNSPLASH_REFERRAL}`} target="_blank" rel="noreferrer">
        Unsplash
      </a>
    </p>
  );
}

/** Recipes from the web link to their video and source, and say how their numbers were worked out. */
function WebRecipeLinks({ recipe }: { recipe: ScoredRecipe }) {
  return (
    <>
      {(recipe.web?.videoUrl || recipe.web?.sourceUrl) && (
        <div className="web-links">
          {recipe.web?.videoUrl && (
            <a className="btn btn-small" href={recipe.web.videoUrl} target="_blank" rel="noopener noreferrer">
              ▶ Watch on YouTube
            </a>
          )}
          {recipe.web?.sourceUrl && (
            <a className="btn btn-small" href={recipe.web.sourceUrl} target="_blank" rel="noopener noreferrer">
              Original recipe
            </a>
          )}
        </div>
      )}
      <p className="web-note">From TheMealDB. {estimateNote(recipe)} Diet and allergens are worked out from the ingredients, so double-check them.</p>
    </>
  );
}

/** Adds the ingredients you don't have to the grocery list, or says they're already there. */
function AddMissingButton({ missingCount, onListCount, onAdd }: { missingCount: number; onListCount: number; onAdd: () => void }) {
  if (missingCount === 0) return null;
  const toAdd = missingCount - onListCount;
  if (toAdd === 0) {
    return (
      <p className="add-missing-done">
        <Icon name="check" size={15} /> {missingCount === 1 ? "The missing ingredient is" : "All missing ingredients are"} on your grocery list
      </p>
    );
  }
  return (
    <button className="btn btn-small add-missing" onClick={onAdd}>
      <Icon name="cart" size={15} /> Add {toAdd} missing {toAdd === 1 ? "ingredient" : "ingredients"} to grocery list
    </button>
  );
}

export function RecipeDialog({
  recipe,
  timesCooked,
  onClose,
  onCook,
  onStartCooking,
  cookingThis,
  estimatingCalories = false,
  isFavorite,
  onToggleFavorite,
  folderCount,
  onSaveToFolder,
  missingOnList,
  onAddMissing,
}: RecipeDialogProps) {
  const missing = new Set(recipe.missing);
  return (
    <Dialog
      title={recipe.name}
      onClose={onClose}
      footer={
        <div className="cook-footer">
          <button className="btn btn-primary btn-large cook-start" onClick={onStartCooking}>
            <Icon name="clock" size={17} /> {cookingThis ? "Resume cooking" : "Cook this recipe"}
          </button>
          <div className="cook-footer-row">
            <span className="cook-count">{timesCooked > 0 ? `You've made this ${timesCooked}×` : "Already made it?"}</span>
            <button className="btn btn-ghost btn-small" onClick={onCook}>
              <Icon name="check" size={15} /> Log it without cooking mode
            </button>
          </div>
          {recipe.web && <WebRecipeLinks recipe={recipe} />}
        </div>
      }
      header={
        <div className="recipe-hero">
          <RecipeThumb recipe={recipe} size="hero" className="recipe-hero-photo" />
          <div className="recipe-hero-text">
            <h2>{recipe.name}</h2>
            <div className="recipe-hero-meta">{heroMeta(recipe, estimatingCalories)}</div>
          </div>
          {recipe.photo && <PhotoCredit photo={recipe.photo} />}
          <button className="recipe-hero-close" onClick={onClose} aria-label="Close">
            <Icon name="close" size={15} />
          </button>
        </div>
      }
    >
      <div className="recipe-save-row">
        <button className={`btn btn-small ${isFavorite ? "is-favorite" : ""}`} aria-pressed={isFavorite} onClick={onToggleFavorite}>
          <Icon name="heart" size={15} /> {isFavorite ? "Favorited" : "Favorite"}
        </button>
        <button className="btn btn-small" onClick={onSaveToFolder}>
          <Icon name="folder" size={15} /> {folderCount > 0 ? `In ${folderCount} folder${folderCount === 1 ? "" : "s"}` : "Save to folder"}
        </button>
      </div>
      <section className="recipe-section">
        <div className="recipe-section-head">
          <h3>Ingredients</h3>
          <ServingsNote recipe={recipe} />
        </div>
        <IngredientList recipe={recipe} missing={missing} missingLabel="need to buy" expired={recipe.expired} short={recipe.short} />
        <AddMissingButton missingCount={recipe.missing.length} onListCount={missingOnList} onAdd={onAddMissing} />
      </section>
      <section className="recipe-section">
        <h3>Method</h3>
        <ol className="recipe-steps">
          {recipe.steps.map((step, index) => (
            <li key={step}>
              <span className="step-number">{index + 1}</span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
      </section>
      <div className="tag-row">
        {recipe.tags.map((tag) => (
          <span key={tag} className="tag">
            {tag}
          </span>
        ))}
      </div>
    </Dialog>
  );
}
