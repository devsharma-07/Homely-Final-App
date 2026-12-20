import { motion } from "motion/react";
import type { ExploreSuggestion } from "../grocery";
import type { ScoredRecipe } from "../recommend";
import { Icon } from "./Icon";
import { RecipeThumb } from "./RecipeThumb";

interface ExploreRecipesProps {
  suggestions: ExploreSuggestion[];
  onOpenRecipe: (id: string) => void;
  onAddMissing: (recipe: ScoredRecipe) => void;
}

export function ExploreRecipes({ suggestions, onOpenRecipe, onAddMissing }: ExploreRecipesProps) {
  return (
    <section className="panel">
      <div className="panel-head">
        <div className="panel-title">
          <Icon name="leaf" />
          <h2>Try something new</h2>
        </div>
      </div>
      <p className="panel-subtitle">Recipes you haven't made yet, based on the foods and cuisines you like.</p>
      {suggestions.length === 0 ? (
        <div className="empty-state">
          <Icon name="info" size={28} />
          <p>You've tried every recipe that fits your diet. Adjust your preferences to see more.</p>
        </div>
      ) : (
        <div className="explore-grid">
          {suggestions.map(({ recipe, reason }, index) => (
            <motion.div
              key={recipe.id}
              className="explore-card"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0, transition: { delay: index * 0.05 } }}
            >
              <button className="explore-open" onClick={() => onOpenRecipe(recipe.id)}>
                <RecipeThumb recipe={recipe} />
                <span className="explore-text">
                  <span className="recipe-name">{recipe.name}</span>
                  <span className="explore-reason">{reason}</span>
                  <span className="recipe-meta">
                    {recipe.cuisine} · {recipe.time} min · {recipe.matchPercent}% in your fridge
                  </span>
                </span>
              </button>
              {recipe.missing.length > 0 ? (
                <button className="btn btn-small explore-add" onClick={() => onAddMissing(recipe)}>
                  <Icon name="cart" size={15} /> Add {recipe.missing.length} missing to list
                </button>
              ) : (
                <div className="missing-line have-all explore-add">You have everything ✓</div>
              )}
            </motion.div>
          ))}
        </div>
      )}
    </section>
  );
}
