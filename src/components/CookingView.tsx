import { AnimatePresence, motion, type PanInfo } from "motion/react";
import { useEffect, useState } from "react";
import {
  cancelTimer,
  formatCountdown,
  formatDuration,
  goToStep,
  ingredientsInStep,
  secondsLeft,
  startTimer,
  stepTimerSeconds,
  type CookingSession,
  type StepTimer,
} from "../cooking";
import type { ScoredRecipe } from "../recommend";
import { useScrollLock } from "../useScrollLock";
import { Icon } from "./Icon";
import { IngredientList, ServingsNote } from "./IngredientList";
import { RecipeThumb } from "./RecipeThumb";

interface CookingViewProps {
  recipe: ScoredRecipe;
  session: CookingSession;
  now: Date;
  onChange: (session: CookingSession) => void;
  onDone: () => void;
  onStop: () => void;
  /** "full": the whole screen (phone) or a big focused panel (laptop). "docked": the right-hand column on laptops. */
  variant: "full" | "docked";
  /** ⌄ in the full view: shrink to the "now cooking" bar (phone) or dock to the side (laptop). */
  onMinimize: () => void;
  /** Expand from the docked panel back to the focused view. */
  onExpand: () => void;
}

/** True while the user is typing somewhere, so arrow keys move the text cursor, not the step. */
function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
}

/** How far a swipe has to travel before it changes the step. */
const SWIPE_DISTANCE = 70;

function TimerCard({ timer, seconds, now, onStart, onCancel }: {
  timer: StepTimer | undefined;
  seconds: number;
  now: Date;
  onStart: () => void;
  onCancel: () => void;
}) {
  if (!timer) {
    return (
      <div className="timer-card">
        <span className="timer-label">
          <Icon name="clock" size={18} /> {formatDuration(seconds)} timer
        </span>
        <button className="btn btn-primary" onClick={onStart}>
          Start timer
        </button>
      </div>
    );
  }
  const left = secondsLeft(timer, now);
  if (left <= 0) {
    return (
      <div className="timer-card timer-card-done" role="status">
        <span className="timer-label">
          <Icon name="check" size={18} /> Timer done
        </span>
        <button className="btn" onClick={onStart}>
          Restart
        </button>
      </div>
    );
  }
  return (
    <div className="timer-card timer-card-running">
      <span className="timer-countdown" aria-live="off">
        {formatCountdown(left)}
      </span>
      <div className="timer-bar" aria-hidden="true">
        <div className="timer-bar-fill" style={{ width: `${(1 - left / timer.durationSeconds) * 100}%` }} />
      </div>
      <button className="btn btn-ghost btn-small" onClick={onCancel}>
        Cancel timer
      </button>
    </div>
  );
}

/** One step per screen, with Back/Next, swipe, arrow keys, and step timers. */
export function CookingView({ recipe, session, now, onChange, onDone, onStop, variant, onMinimize, onExpand }: CookingViewProps) {
  const [direction, setDirection] = useState(1);
  const [showIngredients, setShowIngredients] = useState(false);
  const [confirmingStop, setConfirmingStop] = useState(false);
  const stepCount = recipe.steps.length;
  const { stepIndex } = session;
  const isLast = stepIndex === stepCount - 1;
  const step = recipe.steps[stepIndex];
  const stepIngredients = ingredientsInStep(recipe, step);
  const timerSeconds = stepTimerSeconds(step);
  const thisTimer = session.timers.find((timer) => timer.stepIndex === stepIndex);
  const otherTimers = session.timers.filter((timer) => timer.stepIndex !== stepIndex && secondsLeft(timer, now) > 0);
  const missing = new Set(recipe.missing);

  function go(nextIndex: number) {
    if (nextIndex < 0 || nextIndex >= stepCount) return;
    setDirection(nextIndex > stepIndex ? 1 : -1);
    onChange(goToStep(session, recipe, nextIndex));
  }

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (isTyping(event.target)) return;
      if (event.key === "ArrowRight") go(stepIndex + 1);
      if (event.key === "ArrowLeft") go(stepIndex - 1);
      if (event.key === "Escape") setShowIngredients(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Only the full view covers the page; the docked panel lets the page scroll behind it.
  useScrollLock(variant === "full");

  function handleSwipe(_event: unknown, info: PanInfo) {
    if (info.offset.x < -SWIPE_DISTANCE) go(stepIndex + 1);
    else if (info.offset.x > SWIPE_DISTANCE) go(stepIndex - 1);
  }

  const panel = (
      <div className="cooking-panel">
        <header className="cooking-header">
          <div className="cooking-title-row">
            <RecipeThumb recipe={recipe} className="cooking-emoji" />
            <div className="cooking-title">
              <h2>{recipe.name}</h2>
              <span>
                Step {stepIndex + 1} of {stepCount}
              </span>
            </div>
            <button className="btn btn-ghost btn-small cooking-ingredients-button" onClick={() => setShowIngredients(true)} aria-label="Ingredients">
              <Icon name="list" size={17} />
              <span className="cooking-ingredients-label">Ingredients</span>
            </button>
            {variant === "full" ? (
              <button className="icon-button cooking-minimize" onClick={onMinimize} aria-label="Minimize and keep browsing" title="Keep browsing while you cook">
                <Icon name="chevron-down" size={20} />
              </button>
            ) : (
              <button className="icon-button cooking-minimize" onClick={onExpand} aria-label="Expand cooking" title="Expand">
                <Icon name="expand" size={17} />
              </button>
            )}
            <button className="icon-button" onClick={() => setConfirmingStop(true)} aria-label="Stop cooking">
              <Icon name="close" size={18} />
            </button>
          </div>
          <div className="cooking-progress" role="progressbar" aria-valuemin={1} aria-valuemax={stepCount} aria-valuenow={stepIndex + 1}>
            {recipe.steps.map((_, index) => (
              <button
                key={index}
                className={`cooking-progress-dot ${index <= stepIndex ? "done" : ""}`}
                onClick={() => go(index)}
                aria-label={`Go to step ${index + 1}`}
              />
            ))}
          </div>
          {otherTimers.length > 0 && (
            <div className="cooking-running-timers">
              {otherTimers.map((timer) => (
                <button key={timer.stepIndex} className="running-timer-chip" onClick={() => go(timer.stepIndex)}>
                  <Icon name="clock" size={13} /> Step {timer.stepIndex + 1} · {formatCountdown(secondsLeft(timer, now))}
                </button>
              ))}
            </div>
          )}
        </header>

        <main className="cooking-body">
          <AnimatePresence mode="wait" custom={direction} initial={false}>
            <motion.div
              key={stepIndex}
              className="cooking-step"
              custom={direction}
              initial={{ opacity: 0, x: direction * 60 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: direction * -60 }}
              transition={{ duration: 0.22, ease: "easeOut" }}
              drag="x"
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={0.35}
              onDragEnd={handleSwipe}
            >
              <span className="cooking-step-number">Step {stepIndex + 1}</span>
              <p className="cooking-step-text">{step}</p>
              {stepIngredients.length > 0 && (
                <ul className="step-ingredients" aria-label="Ingredients for this step">
                  {stepIngredients.map((ingredient) => (
                    <li key={ingredient}>
                      <span className="step-ingredient-name">{ingredient.charAt(0).toUpperCase() + ingredient.slice(1)}</span>
                      {recipe.amounts?.[ingredient] && <span className="step-ingredient-amount">{recipe.amounts[ingredient]}</span>}
                    </li>
                  ))}
                </ul>
              )}
              {timerSeconds && (
                <TimerCard
                  timer={thisTimer}
                  seconds={timerSeconds}
                  now={now}
                  onStart={() => onChange(startTimer(session, stepIndex, timerSeconds))}
                  onCancel={() => onChange(cancelTimer(session, stepIndex))}
                />
              )}
              {stepIndex === 0 && <p className="cooking-hint">Swipe or use the arrows to move between steps.</p>}
            </motion.div>
          </AnimatePresence>
        </main>

        <footer className="cooking-footer">
          <button className="btn btn-large cooking-back" onClick={() => go(stepIndex - 1)} disabled={stepIndex === 0} aria-label="Previous step">
            <Icon name="chevron-left" size={20} /> Back
          </button>
          {isLast ? (
            <button className="btn btn-primary btn-large cooking-next" onClick={onDone}>
              <Icon name="check" size={18} /> Done cooking
            </button>
          ) : (
            <button className="btn btn-primary btn-large cooking-next" onClick={() => go(stepIndex + 1)} aria-label="Next step">
              Next <Icon name="chevron" size={20} />
            </button>
          )}
        </footer>

        <AnimatePresence>
          {showIngredients && (
            <motion.div
              className="cooking-sheet"
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", stiffness: 380, damping: 38 }}
              role="dialog"
              aria-label="Ingredients"
            >
              <div className="cooking-sheet-head">
                <div>
                  <h3>Ingredients</h3>
                  <ServingsNote recipe={recipe} />
                </div>
                <button className="icon-button" onClick={() => setShowIngredients(false)} aria-label="Close ingredients">
                  <Icon name="close" size={16} />
                </button>
              </div>
              <IngredientList recipe={recipe} missing={missing} missingLabel="not in your fridge" expired={recipe.expired} short={recipe.short} />
            </motion.div>
          )}
          {confirmingStop && (
            <motion.div
              className="cooking-sheet cooking-stop"
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", stiffness: 380, damping: 38 }}
              role="alertdialog"
              aria-label="Stop cooking?"
            >
              <h3>Stop cooking {recipe.name}?</h3>
              <p className="dialog-hint">Your place and any timers will be cleared. Nothing is logged.</p>
              <div className="confirm-actions">
                <button className="btn" onClick={() => setConfirmingStop(false)} autoFocus>
                  Keep cooking
                </button>
                <button className="btn btn-danger" onClick={onStop}>
                  Stop cooking
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
  );

  if (variant === "docked") {
    return (
      <motion.aside
        className="cooking-dock"
        aria-label={`Cooking ${recipe.name}`}
        initial={{ opacity: 0, x: 30 }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0, x: 30 }}
        transition={{ type: "spring", stiffness: 340, damping: 34 }}
      >
        {panel}
      </motion.aside>
    );
  }

  return (
    <motion.div
      className="cooking-screen"
      role="dialog"
      aria-modal="true"
      aria-label={`Cooking ${recipe.name}`}
      initial={{ opacity: 0, y: 30 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 30 }}
      transition={{ type: "spring", stiffness: 340, damping: 34 }}
    >
      {panel}
    </motion.div>
  );
}
