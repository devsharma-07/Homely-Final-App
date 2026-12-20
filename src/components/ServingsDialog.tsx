import { useState } from "react";
import type { Recipe } from "../data/catalog";
import { formatServings, MAX_SERVINGS, parseServings } from "../nutrition";
import { Dialog } from "./Dialog";
import { Icon } from "./Icon";

interface ServingsDialogProps {
  recipe: Recipe;
  /** "cooked": just finished cooking. "ate": logging food without cooking. "edit": changing a logged meal. */
  mode: "cooked" | "ate" | "edit";
  initialServings?: number;
  onConfirm: (servings: number) => void;
  onCancel: () => void;
  onRemove?: () => void;
}

/** 0, ½, 1, 1½, 2 … up to the recipe's servings (at least 2). */
function servingChoices(recipe: Recipe): number[] {
  const most = Math.max(2, recipe.servings);
  return Array.from({ length: most * 2 + 1 }, (_, index) => index / 2);
}

/** Asks how much of a meal the user ate, so cooking for family isn't counted as eating it all. */
export function ServingsDialog({ recipe, mode, initialServings = 1, onConfirm, onCancel, onRemove }: ServingsDialogProps) {
  const choices = servingChoices(recipe);
  const [picked, setPicked] = useState(initialServings);
  // A typed amount wins over the buttons. Meals logged with a custom amount open with it filled in.
  const [customText, setCustomText] = useState(choices.includes(initialServings) ? "" : String(initialServings));
  const [showError, setShowError] = useState(false);
  const custom = customText.trim() === "" ? null : parseServings(customText);
  const servings = custom && "servings" in custom ? custom.servings : picked;
  const customError = custom && "error" in custom ? custom.error : null;

  function confirm() {
    if (customError) {
      setShowError(true);
      return;
    }
    onConfirm(servings);
  }
  const title = mode === "edit" ? `Edit ${recipe.name}` : `How much ${recipe.name} did you eat?`;
  const noneLabel = mode === "ate" ? "None" : "None, cooked for others";

  return (
    <Dialog
      title={title}
      onClose={onCancel}
      className="servings-dialog"
      footer={
        <div className="servings-actions">
          {onRemove && (
            <button className="btn btn-ghost btn-clear" onClick={onRemove}>
              <Icon name="trash" size={15} /> Remove meal
            </button>
          )}
          <button className="btn btn-primary btn-large" onClick={confirm}>
            <Icon name="check" size={16} /> {mode === "edit" ? "Save" : "Log meal"}
          </button>
        </div>
      }
    >
      <p className="dialog-hint">
        This recipe makes {recipe.servings} serving{recipe.servings === 1 ? "" : "s"} of about {recipe.calories} kcal each.
        {mode === "cooked" && " Only what you eat counts toward your nutrition."}
      </p>
      <div className="servings-choices" role="radiogroup" aria-label="Servings eaten">
        {choices.map((choice) => (
          <button
            key={choice}
            type="button"
            role="radio"
            aria-checked={custom === null && picked === choice}
            className={`servings-choice ${custom === null && picked === choice ? "selected" : ""} ${choice === 0 ? "servings-none" : ""}`}
            onClick={() => {
              setPicked(choice);
              setCustomText("");
              setShowError(false);
            }}
          >
            {choice === 0 ? noneLabel : formatServings(choice)}
          </button>
        ))}
      </div>
      <div className="servings-custom">
        <label htmlFor="servings-custom">Other amount</label>
        <input
          id="servings-custom"
          type="text"
          inputMode="decimal"
          placeholder="0.75"
          value={customText}
          className={custom !== null ? "selected" : ""}
          aria-invalid={showError && customError !== null}
          aria-describedby={showError && customError ? "servings-custom-error" : undefined}
          onChange={(event) => {
            setCustomText(event.target.value);
            setShowError(false);
          }}
        />
        <span className="servings-custom-unit">servings</span>
      </div>
      {showError && customError && (
        <p id="servings-custom-error" className="field-error" role="alert">
          {customError}
        </p>
      )}
      <p className="servings-preview" aria-live="polite">
        {customError ? (
          `Type a number from 0 to ${MAX_SERVINGS}, or pick a button above.`
        ) : servings === 0 ? (
          mode === "cooked" ? (
            "Logged as cooked, with no calories added for you."
          ) : (
            "No calories added."
          )
        ) : (
          <>
            Adds <strong>{Math.round(recipe.calories * servings).toLocaleString()} kcal</strong> ·{" "}
            {Math.round(recipe.nutrition.protein * servings)} g protein · {Math.round(recipe.nutrition.carbs * servings)} g carbs ·{" "}
            {Math.round(recipe.nutrition.fat * servings)} g fat
          </>
        )}
      </p>
    </Dialog>
  );
}
