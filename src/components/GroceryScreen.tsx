import { AnimatePresence, motion } from "motion/react";
import { useState, type FormEvent, type ReactNode } from "react";
import { groceryKey, groceryUnit, groceryUnitLabel, guessCategory, type ExploreSuggestion, type GroceryList } from "../grocery";
import { isGroceryAmount, MAX_GROCERY_AMOUNT } from "../homelyStore";
import type { ScoredRecipe } from "../recommend";
import { ingredientIcon } from "../foodIcons";
import type { Category, FridgeItem, GroceryEntry } from "../types";
import { ExploreRecipes } from "./ExploreRecipes";
import { FoodIcon } from "./FoodIcon";
import { Icon } from "./Icon";
import { newId } from "../newId";

interface GroceryScreenProps {
  list: GroceryList;
  checked: string[];
  /** How many of each item to buy, by key; missing means 1. */
  amounts: Record<string, number>;
  /** The fridge, so each item shows the unit it will be added in ("2 dozen"). */
  items: FridgeItem[];
  onAmountChange: (key: string, amount: number) => void;
  /** Ticks (true) or unticks (false) everything on the list. */
  onCheckAll: (checked: boolean) => void;
  explore: ExploreSuggestion[];
  onToggle: (key: string) => void;
  onHideSuggestion: (key: string) => void;
  onRemoveEntry: (id: string) => void;
  onAddEntry: (entry: GroceryEntry, amount: number) => void;
  onFinishShopping: () => void;
  /** Empties the list without buying anything. */
  onClearList: () => void;
  /** Removes only ticked items, without adding them to the fridge. */
  onClearChecked: () => void;
  onOpenRecipe: (id: string) => void;
  onAddMissing: (recipe: ScoredRecipe) => void;
  onScan: () => void;
}

interface AmountStepperProps {
  name: string;
  amount: number;
  unitLabel: string;
  onChange: (amount: number) => void;
}

/** − 2 dozen +: how many to buy. */
function AmountStepper({ name, amount, unitLabel, onChange }: AmountStepperProps) {
  return (
    <span className="grocery-amount">
      <button type="button" className="amount-step" onClick={() => onChange(amount - 1)} disabled={amount <= 1} aria-label={`One fewer ${name}`}>
        −
      </button>
      <input
        type="number"
        inputMode="numeric"
        min={1}
        max={MAX_GROCERY_AMOUNT}
        value={amount}
        onChange={(event) => isGroceryAmount(event.target.valueAsNumber) && onChange(event.target.valueAsNumber)}
        aria-label={`How many ${name} to buy`}
      />
      <button type="button" className="amount-step" onClick={() => onChange(amount + 1)} disabled={amount >= MAX_GROCERY_AMOUNT} aria-label={`One more ${name}`}>
        +
      </button>
      {unitLabel && <span className="grocery-unit">{unitLabel}</span>}
    </span>
  );
}

interface RowProps {
  itemKey: string;
  name: string;
  category: Category;
  reason: string;
  checked: boolean;
  onToggle: (key: string) => void;
  amount: number;
  unitLabel: string;
  onAmountChange: (key: string, amount: number) => void;
  action: ReactNode;
}

function GroceryRow({ itemKey, name, category, reason, checked, onToggle, amount, unitLabel, onAmountChange, action }: RowProps) {
  return (
    <motion.li
      layout
      className={`grocery-row ${checked ? "grocery-row-checked" : ""}`}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: -30, transition: { duration: 0.18 } }}
    >
      <label className="grocery-check">
        <input type="checkbox" checked={checked} onChange={() => onToggle(itemKey)} />
        <FoodIcon choice={ingredientIcon(name, category)} className="category-icon" />
        <span className="grocery-text">
          <span className="grocery-name">{name}</span>
          <span className="grocery-reason">{reason}</span>
        </span>
      </label>
      <AmountStepper name={name} amount={amount} unitLabel={unitLabel} onChange={(next) => onAmountChange(itemKey, next)} />
      {action}
    </motion.li>
  );
}

function Section({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  if (count === 0) return null;
  return (
    <div className="grocery-section">
      <h3>
        {title} <span className="pill">{count}</span>
      </h3>
      <ul className="grocery-list">
        <AnimatePresence initial={false}>{children}</AnimatePresence>
      </ul>
    </div>
  );
}

export function GroceryScreen(props: GroceryScreenProps) {
  const { list, checked, onToggle, onHideSuggestion, onRemoveEntry, amounts } = props;
  const [newItem, setNewItem] = useState("");
  const [newAmount, setNewAmount] = useState(1);
  const checkedSet = new Set(checked);
  const lowItems = list.auto.filter((item) => item.kind === "low");
  const mealItems = list.auto.filter((item) => item.kind === "meal");
  const total = list.auto.length + list.added.length;
  const checkedCount = [...list.auto.map((item) => item.key), ...list.added.map((entry) => groceryKey(entry.name))].filter((key) =>
    checkedSet.has(key),
  ).length;

  function addItem(event: FormEvent) {
    event.preventDefault();
    const name = newItem.trim();
    if (!name) return;
    props.onAddEntry({ id: newId(), name, category: guessCategory(name), reason: "Added by you" }, isGroceryAmount(newAmount) ? newAmount : 1);
    setNewItem("");
    setNewAmount(1);
  }

  /** What every row needs for its amount: how many, and the unit it goes into the fridge in. */
  const amountProps = (key: string, name: string, category: Category) => {
    const amount = amounts[key] ?? 1;
    return { amount, unitLabel: groceryUnitLabel(groceryUnit(name, category, props.items, amount), amount), onAmountChange: props.onAmountChange };
  };
  const allChecked = total > 0 && checkedCount === total;

  const hideButton = (key: string, name: string) => (
    <button className="btn btn-ghost btn-small grocery-hide" onClick={() => onHideSuggestion(key)} aria-label={`${name} not needed`}>
      Not needed
    </button>
  );

  return (
    <div className="stack">
      <section className="panel">
        <div className="panel-head">
          <div className="panel-title">
            <Icon name="cart" />
            <h2>Grocery list</h2>
            <span className="pill">{list.remaining} to buy</span>
          </div>
          {total > 0 && (
            <div className="clear-actions">
              <button className="btn btn-ghost btn-small btn-clear" onClick={() => props.onCheckAll(!allChecked)}>
                <Icon name="check" size={14} /> {allChecked ? "Uncheck all" : "Check all"}
              </button>
              {checkedCount > 0 && (
                <button className="btn btn-ghost btn-small btn-clear" onClick={props.onClearChecked}>
                  Clear checked ({checkedCount})
                </button>
              )}
              <button className="btn btn-ghost btn-small btn-clear" onClick={props.onClearList}>
                <Icon name="trash" size={14} /> Clear list
              </button>
            </div>
          )}
        </div>

        {total === 0 ? (
          <div className="empty-state">
            <Icon name="check" size={28} />
            <p>Nothing needed right now. Items show up here as you run low or cook meals.</p>
          </div>
        ) : (
          <>
            <Section title="Running low" count={lowItems.length}>
              {lowItems.map((item) => (
                <GroceryRow
                  key={item.key}
                  itemKey={item.key}
                  name={item.name}
                  category={item.category}
                  reason={item.reason}
                  checked={checkedSet.has(item.key)}
                  onToggle={onToggle}
                  {...amountProps(item.key, item.name, item.category)}
                  action={hideButton(item.key, item.name)}
                />
              ))}
            </Section>
            <Section title="For meals you make" count={mealItems.length}>
              {mealItems.map((item) => (
                <GroceryRow
                  key={item.key}
                  itemKey={item.key}
                  name={item.name}
                  category={item.category}
                  reason={item.reason}
                  checked={checkedSet.has(item.key)}
                  onToggle={onToggle}
                  {...amountProps(item.key, item.name, item.category)}
                  action={hideButton(item.key, item.name)}
                />
              ))}
            </Section>
            <Section title="Added by you" count={list.added.length}>
              {list.added.map((entry) => (
                <GroceryRow
                  key={entry.id}
                  itemKey={groceryKey(entry.name)}
                  name={entry.name}
                  category={entry.category}
                  reason={entry.reason}
                  checked={checkedSet.has(groceryKey(entry.name))}
                  onToggle={onToggle}
                  {...amountProps(groceryKey(entry.name), entry.name, entry.category)}
                  action={
                    <button className="icon-button" onClick={() => onRemoveEntry(entry.id)} aria-label={`Remove ${entry.name}`} title="Remove">
                      <Icon name="close" size={16} />
                    </button>
                  }
                />
              ))}
            </Section>
          </>
        )}

        <form className="grocery-add" onSubmit={addItem}>
          <input
            placeholder="Add something, e.g. Coffee"
            aria-label="Add an item to the grocery list"
            value={newItem}
            onChange={(event) => setNewItem(event.target.value)}
            maxLength={60}
          />
          <label className="grocery-add-amount">
            <span>How many</span>
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_GROCERY_AMOUNT}
              value={Number.isNaN(newAmount) ? "" : newAmount}
              onChange={(event) => setNewAmount(event.target.valueAsNumber)}
              aria-label="How many to buy"
            />
          </label>
          <button type="submit" className="btn btn-primary" disabled={!newItem.trim()}>
            <Icon name="plus" size={15} /> Add
          </button>
        </form>

        {total > 0 && (
          <div className="grocery-finish">
            <button className="btn btn-primary btn-large btn-full" onClick={props.onFinishShopping} disabled={checkedCount === 0}>
              <Icon name="check" size={16} />
              {checkedCount === 0 ? "Check items off as you shop" : `Done shopping: add ${checkedCount} to fridge`}
            </button>
            <button className="btn btn-ghost btn-full" onClick={props.onScan}>
              <Icon name="camera" size={16} /> Or scan your receipt when you get home
            </button>
          </div>
        )}
      </section>

      <ExploreRecipes suggestions={props.explore} onOpenRecipe={props.onOpenRecipe} onAddMissing={props.onAddMissing} />
    </div>
  );
}
