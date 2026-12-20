import { motion } from "motion/react";
import { formatCountdown, secondsLeft, type CookingSession } from "../cooking";
import type { Recipe } from "../data/catalog";
import { Icon } from "./Icon";
import { RecipeThumb } from "./RecipeThumb";

interface NowCookingBarProps {
  recipe: Recipe;
  session: CookingSession;
  now: Date;
  onOpen: () => void;
}

/** Phone only: the minimized cooking session above the bottom tabs, like a "now playing" bar. */
export function NowCookingBar({ recipe, session, now, onOpen }: NowCookingBarProps) {
  const running = session.timers
    .map((timer) => ({ timer, left: secondsLeft(timer, now) }))
    .filter(({ left }) => left > 0)
    .sort((a, b) => a.left - b.left);
  const finished = session.timers.some((timer) => secondsLeft(timer, now) <= 0);

  return (
    <motion.button
      className="now-cooking-bar"
      onClick={onOpen}
      aria-label={`Now cooking ${recipe.name}, step ${session.stepIndex + 1} of ${recipe.steps.length}. Open cooking`}
      initial={{ y: 40, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      exit={{ y: 40, opacity: 0 }}
      transition={{ type: "spring", stiffness: 380, damping: 32 }}
    >
      <RecipeThumb recipe={recipe} className="now-cooking-emoji" />
      <span className="now-cooking-text">
        <span className="now-cooking-name">{recipe.name}</span>
        <span className="now-cooking-step">
          Step {session.stepIndex + 1} of {recipe.steps.length}
        </span>
      </span>
      {running.length > 0 ? (
        <span className="now-cooking-timer">
          <Icon name="clock" size={14} /> {formatCountdown(running[0].left)}
        </span>
      ) : (
        finished && <span className="now-cooking-timer now-cooking-timer-done">Timer done</span>
      )}
      <Icon name="chevron" size={18} />
    </motion.button>
  );
}
