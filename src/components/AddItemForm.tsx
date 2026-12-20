import { useState, type FormEvent } from "react";
import { SIZE_UNITS } from "../amounts";
import { addDays } from "../expiry";
import { estimateFood } from "../foodGuide";
import { draftProblem, draftsToFridgeItems, emptyDraft, setDraftExpiry, type DraftItem } from "../review";
import { stockKind } from "../stock";
import { CATEGORIES, type Category, type FridgeItem } from "../types";
import { Icon } from "./Icon";

/** Which fields the user changed themselves, so Homely's guesses never overwrite them. */
interface Touched {
  category: boolean;
  unit: boolean;
  expiry: boolean;
}

const UNTOUCHED: Touched = { category: false, unit: false, expiry: false };

/** Fills in Homely's guesses for every field the user hasn't changed. */
function withEstimates(draft: DraftItem, touched: Touched, today: Date = new Date()): DraftItem {
  if (!draft.name.trim()) return draft;
  const known = estimateFood(draft.name);
  const category = touched.category ? draft.category : known.known ? known.category : draft.category;
  // A food Homely doesn't know uses its category's typical shelf life.
  const estimate = known.known ? known : estimateFood(draft.name, category);
  return {
    ...draft,
    category,
    unit: touched.unit || !known.known ? draft.unit : known.unit,
    ...(touched.expiry ? {} : { expiry: addDays(today, estimate.days), expirySource: "typed" as const, expiryNote: estimate.note }),
  };
}

/** Add one ingredient by hand. Category, unit, and use-by date fill in from the name, and stay editable. */
export function AddItemForm({ onAdd }: { onAdd: (item: FridgeItem) => void }) {
  const [draft, setDraft] = useState<DraftItem>(() => emptyDraft());
  const [touched, setTouched] = useState<Touched>(UNTOUCHED);
  const [problem, setProblem] = useState<string | null>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    const issue = draftProblem(draft);
    setProblem(issue);
    if (issue) return;
    onAdd(draftsToFridgeItems([draft])[0]);
    setDraft(emptyDraft());
    setTouched(UNTOUCHED);
  }

  function changeCategory(category: Category) {
    const next = { ...touched, category: true };
    setTouched(next);
    setDraft(withEstimates({ ...draft, category }, next));
  }

  function useEstimatedDate() {
    const next = { ...touched, expiry: false };
    setTouched(next);
    setDraft(withEstimates(draft, next));
  }

  const hasName = draft.name.trim().length > 0;
  const isPackage = hasName && stockKind(draft) === "package";
  const sizeAmount = draft.packageSize?.amount ?? Number.NaN;
  const sizeUnit = draft.packageSize?.unit ?? "g";
  return (
    <form className="add-form" onSubmit={submit} aria-label="Add an item by hand">
      <label className="field add-name">
        <span>Ingredient</span>
        <input placeholder="e.g. Zucchini" value={draft.name} onChange={(event) => setDraft(withEstimates({ ...draft, name: event.target.value }, touched))} />
      </label>
      <label className="field">
        <span>Category</span>
        <select value={draft.category} onChange={(event) => changeCategory(event.target.value as Category)}>
          {CATEGORIES.map((category) => (
            <option key={category}>{category}</option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>Qty</span>
        <input
          type="number"
          inputMode="decimal"
          min="0"
          step="any"
          value={Number.isNaN(draft.quantity) ? "" : draft.quantity}
          onChange={(event) => setDraft({ ...draft, quantity: event.target.valueAsNumber })}
        />
      </label>
      <label className="field">
        <span>Unit</span>
        <input
          value={draft.unit}
          onChange={(event) => {
            setTouched({ ...touched, unit: true });
            setDraft({ ...draft, unit: event.target.value });
          }}
        />
      </label>
      <label className="field">
        <span>Use-by date</span>
        <input
          type="date"
          value={draft.expiry}
          onChange={(event) => {
            setTouched({ ...touched, expiry: true });
            setDraft(setDraftExpiry(draft, event.target.value));
          }}
        />
      </label>
      <button type="submit" className="btn btn-primary add-button">
        <Icon name="plus" size={15} /> Add
      </button>
      {isPackage && (
        <div className="add-size">
          <label className="field">
            <span>Size of each {draft.unit.trim() || "package"} (optional)</span>
            <span className="size-input">
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                placeholder="e.g. 2"
                value={Number.isNaN(sizeAmount) ? "" : sizeAmount}
                onChange={(event) => setDraft({ ...draft, packageSize: { amount: event.target.valueAsNumber, unit: sizeUnit } })}
              />
              <select aria-label="Size unit" value={sizeUnit} onChange={(event) => setDraft({ ...draft, packageSize: { amount: sizeAmount, unit: event.target.value } })}>
                {SIZE_UNITS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </span>
          </label>
          <p className="add-size-hint">With a size, Homely shows how much is left and takes out what each recipe uses.</p>
        </div>
      )}
      {hasName && (
        <p className="add-estimate" aria-live="polite">
          {touched.expiry ? (
            <>
              Using your date.{" "}
              <button type="button" className="link-button" onClick={useEstimatedDate}>
                Use Homely's estimate
              </button>
            </>
          ) : (
            <>
              <span className="expiry-tag">Estimated</span> {draft.expiryNote} Change the date if the package says otherwise.
            </>
          )}
        </p>
      )}
      {problem && (
        <p className="field-error add-error" role="alert">
          {problem}
        </p>
      )}
    </form>
  );
}
