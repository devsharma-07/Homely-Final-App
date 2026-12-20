import { useState } from "react";
import { SIZE_UNITS, unitInfo } from "../amounts";
import { daysUntil, expiryStatus } from "../expiry";
import { expiryExplanation, expiryTag } from "../expirySource";
import { amountLeft, LEVEL_LABELS, levelOf, setLevel, setPackageSize, STOCK_LEVELS, stockKind } from "../stock";
import { ingredientIcon } from "../foodIcons";
import type { FridgeItem, StockLevel } from "../types";
import { Dialog } from "./Dialog";
import { FoodIcon } from "./FoodIcon";
import { Icon } from "./Icon";

interface ItemDetailsDialogProps {
  item: FridgeItem;
  onClose: () => void;
  onSave: (updated: FridgeItem) => void;
}

const LEVEL_FRACTION: Record<StockLevel, number> = { full: 1, half: 0.5, low: 0.2, empty: 0 };

function roundForInput(value: number): number {
  return Math.round(value * 100) / 100;
}

/** What's left in the package, in the unit its size is written in. */
function leftInSizeUnit(item: FridgeItem): number | null {
  const left = amountLeft(item);
  const factor = item.packageSize ? unitInfo(item.packageSize.unit)?.factor : undefined;
  return left !== null && factor ? roundForInput(left / factor) : null;
}

/** Shows where an item's expiry date came from, and lets the user correct the date and how much is left. */
export function ItemDetailsDialog({ item, onClose, onSave }: ItemDetailsDialogProps) {
  const isPackage = stockKind(item) === "package";
  const [quantity, setQuantity] = useState(item.quantity);
  const [expiry, setExpiry] = useState(item.expiry);
  const [level, setLevelState] = useState<StockLevel>(levelOf(item) ?? "full");
  const [sizeAmount, setSizeAmount] = useState<number>(item.packageSize?.amount ?? Number.NaN);
  const [sizeUnit, setSizeUnit] = useState(item.packageSize?.unit ?? "g");
  const [left, setLeft] = useState<number>(leftInSizeUnit(item) ?? Number.NaN);
  const status = expiryStatus(daysUntil(item.expiry));
  const tag = expiryTag(item);
  const hasSize = Number.isFinite(sizeAmount) && sizeAmount > 0;
  const fullAmount = hasSize ? sizeAmount * Math.max(quantity, 1) : 0;

  const problem =
    !Number.isFinite(quantity) || quantity < 0
      ? "Quantity can't be negative"
      : !/^\d{4}-\d{2}-\d{2}$/.test(expiry)
        ? "Pick a date"
        : isPackage && Number.isFinite(sizeAmount) && sizeAmount <= 0
          ? "The package size must be more than 0"
          : isPackage && hasSize && Number.isFinite(left) && left > fullAmount
            ? `That's more than ${quantity > 1 ? "the packages hold" : "the package holds"}`
            : null;

  function chooseLevel(next: StockLevel) {
    setLevelState(next);
    if (hasSize) setLeft(roundForInput(LEVEL_FRACTION[next] * fullAmount));
  }

  function changeSize(amount: number) {
    setSizeAmount(amount);
    // A size given for the first time starts at the chosen level.
    if (Number.isFinite(amount) && amount > 0 && !Number.isFinite(left)) setLeft(roundForInput(LEVEL_FRACTION[level] * amount * Math.max(quantity, 1)));
  }

  function buildUpdated(): FridgeItem {
    let updated: FridgeItem = { ...item, quantity };
    if (isPackage) {
      if (hasSize) {
        const factor = unitInfo(sizeUnit)?.factor ?? 1;
        updated = setPackageSize(updated, { amount: sizeAmount, unit: sizeUnit }, Number.isFinite(left) ? left * factor : undefined);
      } else if (item.packageSize || level !== levelOf(item)) {
        updated = setLevel(setPackageSize(updated, null), level);
      }
    }
    return { ...updated, expiry };
  }

  const updated = problem === null ? buildUpdated() : null;
  const changed = updated !== null && JSON.stringify(updated) !== JSON.stringify(item);
  const shownLevel = updated ? levelOf(updated) : level;

  return (
    <Dialog
      title={item.name}
      onClose={onClose}
      footer={
        <button className="btn btn-primary btn-large btn-full" disabled={!changed} onClick={() => updated && onSave(updated)}>
          <Icon name="check" size={16} /> Save changes
        </button>
      }
    >
      <div className="item-details">
        <div className="item-details-top">
          <FoodIcon choice={ingredientIcon(item.name, item.category)} className="category-icon" />
          <div>
            <div className="item-details-category">{item.category}</div>
            <span className={`expiry-badge expiry-${status.level}`}>{status.label}</span>
          </div>
        </div>

        {isPackage && (
          <section className="stock-box" aria-label="How much is left">
            <h3>How much is left</h3>
            <div className="level-picker" role="group" aria-label="Level">
              {STOCK_LEVELS.map((option) => (
                <button key={option} type="button" className={`level-option ${shownLevel === option ? "is-on" : ""}`} aria-pressed={shownLevel === option} onClick={() => chooseLevel(option)}>
                  {LEVEL_LABELS[option]}
                </button>
              ))}
            </div>
            <div className="item-details-fields">
              <label className="field">
                <span>Size of one {item.unit || "package"} (optional)</span>
                <span className="size-input">
                  <input type="number" inputMode="decimal" min="0" step="any" placeholder="e.g. 2" value={Number.isNaN(sizeAmount) ? "" : sizeAmount} onChange={(event) => changeSize(event.target.valueAsNumber)} />
                  <select aria-label="Size unit" value={sizeUnit} onChange={(event) => setSizeUnit(event.target.value)}>
                    {SIZE_UNITS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </span>
              </label>
              {hasSize && (
                <label className="field">
                  <span>Amount left ({SIZE_UNITS.find((option) => option.value === sizeUnit)?.label ?? sizeUnit})</span>
                  <input type="number" inputMode="decimal" min="0" step="any" value={Number.isNaN(left) ? "" : left} onChange={(event) => setLeft(event.target.valueAsNumber)} />
                </label>
              )}
            </div>
            <p className="expiry-source-hint">
              {hasSize
                ? "Homely takes what each recipe uses out of this as you cook."
                : "Tap a level when it runs down. Add the package size and Homely will work out how much is left as you cook."}
            </p>
          </section>
        )}

        <section className="expiry-source-box" aria-label="Where this date comes from">
          <h3>Where this date comes from</h3>
          <p>
            {tag && <span className={`expiry-tag ${item.expirySource === "manual" ? "expiry-tag-manual" : ""}`}>{tag}</span>}
            {expiryExplanation(item)}
          </p>
          {item.expirySource !== "manual" && (
            <p className="expiry-source-hint">Estimates are a guide. If the package shows a different date, change it below.</p>
          )}
        </section>

        <div className="item-details-fields">
          <label className="field">
            <span>Use-by date</span>
            <input type="date" value={expiry} onChange={(event) => setExpiry(event.target.value)} />
          </label>
          <label className="field">
            <span>{isPackage ? `How many (${item.unit || "packages"})` : `Quantity (${item.unit})`}</span>
            <input
              type="number"
              inputMode="decimal"
              min="0"
              step="any"
              value={Number.isNaN(quantity) ? "" : quantity}
              onChange={(event) => setQuantity(event.target.valueAsNumber)}
            />
          </label>
        </div>
        {expiry !== item.expiry && !problem && <p className="expiry-source-hint">Saving marks this date as set by you.</p>}
        {problem && (
          <p className="field-error" role="alert">
            {problem}
          </p>
        )}
      </div>
    </Dialog>
  );
}
