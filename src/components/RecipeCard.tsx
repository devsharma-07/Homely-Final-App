import { motion } from "motion/react";
import type { ScoredRecipe } from "../recommend";
import { isGenerated } from "../recipeLibrary";
import { RecipeThumb } from "./RecipeThumb";

interface RecipeCardProps {
  recipe: ScoredRecipe;
  index: number;
  onOpen: (id: string) => void;
}

/** A recipe with how much of it is in your fridge. Used for "Recommended for you", search results, and AI recipes. */
export function RecipeCard({ recipe, index, onOpen }: RecipeCardProps) {
  return (
    <motion.button
      className="recipe-card"
      onClick={() => onOpen(recipe.id)}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0, transition: { delay: Math.min(index, 8) * 0.03 } }}
      whileHover={{ y: -2 }}
      whileTap={{ scale: 0.98 }}
    >
      <RecipeThumb recipe={recipe} size="card" className="recipe-card-photo" />
      <div className="recipe-top">
        <div>
          <div className="recipe-name">{recipe.name}</div>
          <div className="recipe-meta">
            {recipe.web
              ? `${recipe.web.origin} · ${recipe.ingredients.length} ingredients`
              : `${recipe.calories} kcal · ${recipe.time} min · serves ${recipe.servings}`}
          </div>
        </div>
      </div>
      <div className="match-row">
        <div className="match-bar">
          <motion.div
            className="match-fill"
            initial={{ width: 0 }}
            animate={{ width: `${recipe.matchPercent}%` }}
            transition={{ duration: 0.6, ease: "easeOut" }}
          />
        </div>
        <span className="match-percent">{recipe.matchPercent}%</span>
      </div>
      {recipe.missing.length > 0 ? (
        <div className="missing-line">
          Missing:{" "}
          <b>
            {recipe.missing.slice(0, 3).join(", ")}
            {recipe.missing.length > 3 && ` +${recipe.missing.length - 3} more`}
          </b>
        </div>
      ) : (
        <div className="missing-line have-all">You have everything ✓</div>
      )}
      <div className="tag-row">
        {isGenerated(recipe) && <span className="tag tag-ai">Made for you</span>}
        {recipe.web && <span className="tag tag-web">From the web</span>}
        {recipe.usesExpiringSoon && <span className="tag tag-urgent">Uses food expiring soon</span>}
        {recipe.expired.length > 0 && <span className="tag tag-expired">Uses expired food</span>}
        {recipe.tags.map((tag) => (
          <span key={tag} className="tag">
            {tag}
          </span>
        ))}
      </div>
    </motion.button>
  );
}
