import { motion } from "motion/react";
import { ESTIMATED_TAG, SET_BY_YOU_TAG } from "../expirySource";
import { setDraftExpiry, type DraftItem } from "../review";
import { ingredientIcon } from "../foodIcons";
import { LEVEL_LABELS } from "../stock";
import { CATEGORIES, type Category } from "../types";
import { FoodIcon } from "./FoodIcon";
import { Icon } from "./Icon";

interface ReviewRowProps {
  draft: DraftItem;
  index: number;
  problem: string | null;
  onChange: (draft: DraftItem) => void;
  onRemove: () => void;
}

const SCANNED_LEVELS = ["full", "half", "low"] as const;

export function ReviewRow({ draft, index, problem, onChange, onRemove }: ReviewRowProps) {
  const label = draft.name || "new item";
  return (
    <motion.li
      layout
      className={`review-row ${problem ? "review-row-problem" : ""}`}
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0, transition: { delay: Math.min(index, 12) * 0.04 } }}
      exit={{ opacity: 0, x: -40, transition: { duration: 0.18 } }}
    >
      <div className="review-top">
        <FoodIcon choice={ingredientIcon(draft.name, draft.category)} className="fridge-emoji" />
        <input
          className="review-name"
          value={draft.name}
          placeholder="Item name"
          aria-label="Item name"
          onChange={(event) => onChange({ ...draft, name: event.target.value })}
        />
        <button className="icon-button" onClick={onRemove} aria-label={`Remove ${label}`} title="Remove">
          <Icon name="close" size={16} />
        </button>
      </div>
      <div className="review-fields">
        <label className="field">
          <span>Qty</span>
          <input
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            value={Number.isNaN(draft.quantity) ? "" : draft.quantity}
            onChange={(event) => onChange({ ...draft, quantity: event.target.valueAsNumber })}
          />
        </label>
        <label className="field">
          <span>Unit</span>
          <input value={draft.unit} onChange={(event) => onChange({ ...draft, unit: event.target.value })} />
        </label>
        <label className="field">
          <span>Type</span>
          <select value={draft.category} onChange={(event) => onChange({ ...draft, category: event.target.value as Category })}>
            {CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>
        </label>
        {draft.level && (
          <label className="field">
            <span>How full</span>
            <select value={draft.level} onChange={(event) => onChange({ ...draft, level: event.target.value as DraftItem["level"] })}>
              {SCANNED_LEVELS.map((level) => (
                <option key={level} value={level}>
                  {LEVEL_LABELS[level]}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="field field-wide">
          <span>Use by</span>
          <input type="date" value={draft.expiry} onChange={(event) => onChange(setDraftExpiry(draft, event.target.value))} />
        </label>
      </div>
      {draft.matchId && (
        <p className="review-match">
          <Icon name="check" size={13} /> Already in your fridge, so Homely will update how much you have.
        </p>
      )}
      <p className="expiry-why">
        <span className={`expiry-tag ${draft.expirySource === "manual" ? "expiry-tag-manual" : ""}`}>
          {draft.expirySource === "manual" ? SET_BY_YOU_TAG : ESTIMATED_TAG}
        </span>
        {draft.expirySource === "manual"
          ? "You set this date."
          : `${draft.expiryNote ? `${draft.expiryNote.replace(/\.$/, "")}. ` : "Typical shelf life. "}Change it if the package says otherwise.`}
      </p>
      {problem && <p className="field-error">{problem}</p>}
    </motion.li>
  );
}
