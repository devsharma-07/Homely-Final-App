import { Sparkles } from "lucide-react";
import { motion } from "motion/react";
import type { ScoredRecipe } from "../recommend";
import { DAILY_GENERATION_LIMIT } from "../scanLimit";
import { RecipeCard } from "./RecipeCard";

export type GenerationStatus = { kind: "idle" } | { kind: "loading" } | { kind: "error"; message: string };

interface AiRecipePanelProps {
  query: string;
  status: GenerationStatus;
  /** Recipes generated for the current search, in the order they arrived. */
  batch: ScoredRecipe[];
  generationsLeft: number;
  onGenerate: () => void;
  onOpenRecipe: (id: string) => void;
}

/** "Create tailored recipes": Gemini creates recipes for the search from what's in the fridge. */
export function AiRecipePanel({ query, status, batch, generationsLeft, onGenerate, onOpenRecipe }: AiRecipePanelProps) {
  const trimmed = query.trim();
  const title = trimmed ? `Create tailored "${trimmed}" recipes` : "Create tailored recipes";
  const loading = status.kind === "loading";
  const outOfGenerations = generationsLeft === 0;

  return (
    <section className="panel ai-panel" aria-labelledby="ai-panel-title" aria-busy={loading}>
      <div className="panel-head">
        <div className="panel-title">
          <span className="ai-sparkle" aria-hidden="true">
            <Sparkles size={18} strokeWidth={1.75} />
          </span>
          <h2 id="ai-panel-title">{title}</h2>
        </div>
        <span className="pill">
          {generationsLeft}/{DAILY_GENERATION_LIMIT} today
        </span>
      </div>

      <p className="panel-subtitle">Generate 4 recipes to reach your diet goals with what you have in your fridge right now. They're saved to your recipes.</p>

      {batch.length > 0 && (
        <div className="recipe-grid">
          {batch.map((recipe, index) => (
            <RecipeCard key={recipe.id} recipe={recipe} index={index} onOpen={onOpenRecipe} />
          ))}
        </div>
      )}

      {loading && (
        <div className="ai-loading" role="status">
          <div className="recipe-grid">
            {Array.from({ length: 4 }, (_, index) => (
              <motion.div
                key={index}
                className="recipe-card skeleton-card"
                animate={{ opacity: [0.55, 1, 0.55] }}
                transition={{ duration: 1.4, repeat: Infinity, delay: index * 0.15 }}
              />
            ))}
          </div>
          <p className="ai-loading-text">Creating recipes… this can take up to a minute.</p>
        </div>
      )}

      {status.kind === "error" && (
        <p className="field-error ai-error" role="alert">
          {status.message}
        </p>
      )}

      {!loading &&
        (outOfGenerations ? (
          <p className="ai-intro">You've used all {DAILY_GENERATION_LIMIT} for today. More tomorrow.</p>
        ) : (
          <button className="btn btn-primary ai-generate" onClick={onGenerate}>
            {batch.length > 0 ? "Generate more" : status.kind === "error" ? "Try again" : "Create recipes"}
          </button>
        ))}
    </section>
  );
}
