import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { daysUntil, expiryStatus, SOON_THRESHOLD_DAYS } from "../expiry";
import { expiryTag } from "../expirySource";
import { sortByExpiry } from "../homelyStore";
import { amountLeftText, hasSome, LEVEL_LABELS, levelOf, STOCK_LEVELS } from "../stock";
import { ingredientIcon } from "../foodIcons";
import type { FridgeItem } from "../types";
import { AddItemForm } from "./AddItemForm";
import { FoodIcon } from "./FoodIcon";
import { Icon } from "./Icon";

const FILTERS = [
  { id: "all", label: "All" },
  { id: "soon", label: "Expiring soon" },
  { id: "expired", label: "Expired" },
  { id: "Produce", label: "Produce" },
  { id: "Dairy", label: "Dairy" },
  { id: "Protein", label: "Protein" },
  { id: "Grains", label: "Grains" },
] as const;

export type FilterId = (typeof FILTERS)[number]["id"];

/** For packages: a 3-bar meter and "About 1.6 kg left · Full", or just the level when the size isn't known. */
function StockLine({ item }: { item: FridgeItem }) {
  const level = levelOf(item);
  if (!level) return null;
  const amount = amountLeftText(item);
  const bars = STOCK_LEVELS.length - 1 - STOCK_LEVELS.indexOf(level);
  return (
    <span className={`item-stock item-stock-${level}`}>
      <span className="level-meter" aria-hidden="true">
        {[0, 1, 2].map((bar) => (
          <span key={bar} className={bar < bars ? "is-on" : ""} />
        ))}
      </span>
      {amount ? `${amount} · ${LEVEL_LABELS[level]}` : `${LEVEL_LABELS[level]}${level === "empty" ? "" : " · tap to update"}`}
    </span>
  );
}

interface FridgeScreenProps {
  items: FridgeItem[];
  highlightedIds: ReadonlySet<string>;
  onRemove: (id: string) => void;
  onAdjustQuantity: (id: string, delta: number) => void;
  onAdd: (items: FridgeItem[]) => void;
  onScan: () => void;
  onOpenItem: (id: string) => void;
  /** Removes every item currently shown (the filter and search decide which); label is the button's text. */
  onClear: (ids: string[], label: string) => void;
  /** The filter selected when the screen opens, e.g. from a dashboard card. */
  initialFilter?: FilterId;
}

function matchesFilter(item: FridgeItem, filter: FilterId): boolean {
  const days = daysUntil(item.expiry);
  switch (filter) {
    case "all":
      return true;
    case "soon":
      return days >= 0 && days <= SOON_THRESHOLD_DAYS;
    case "expired":
      return days < 0;
    default:
      return item.category === filter;
  }
}

/** e.g. "Clear all 27 items", "Clear 2 expired items", "Clear 3 matching items". */
function clearLabel(count: number, filter: FilterId, searching: boolean): string {
  const items = count === 1 ? "item" : "items";
  if (searching) return `Clear ${count} matching ${items}`;
  if (filter === "all") return count === 1 ? "Clear 1 item" : `Clear all ${count} items`;
  const kind = filter === "soon" ? "expiring" : filter === "expired" ? "expired" : filter.toLowerCase();
  return `Clear ${count} ${kind} ${items}`;
}

function formatDate(dateString: string): string {
  const [year, month, day] = dateString.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function FridgeScreen({
  items,
  highlightedIds,
  onRemove,
  onAdjustQuantity,
  onAdd,
  onScan,
  onOpenItem,
  onClear,
  initialFilter = "all",
}: FridgeScreenProps) {
  const [filter, setFilter] = useState<FilterId>(initialFilter);
  const [search, setSearch] = useState("");

  const query = search.trim().toLowerCase();
  const shown = sortByExpiry(items).filter(
    (item) => matchesFilter(item, filter) && (!query || item.name.toLowerCase().includes(query)),
  );

  return (
    <section className="panel">
      <div className="panel-head">
        <div className="panel-title">
          <Icon name="fridge" />
          <h2>My Fridge</h2>
          <span className="pill">{items.length} items</span>
        </div>
        <button className="btn btn-primary btn-small" onClick={onScan}>
          <Icon name="camera" size={16} /> Scan
        </button>
      </div>

      {items.length === 0 ? (
        <div className="empty-state">
          <Icon name="fridge" size={30} />
          <p>Your fridge is empty. Scan a receipt or your groceries, or add items by hand below.</p>
          <button className="btn btn-primary" onClick={onScan}>
            <Icon name="camera" size={16} /> Scan groceries
          </button>
        </div>
      ) : (
        <>
          <div className="fridge-toolbar">
            <label className="search-box">
              <Icon name="search" size={16} />
              <input
                type="search"
                placeholder="Search your fridge…"
                aria-label="Search your fridge"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
            <div className="filter-chips" role="group" aria-label="Filter items">
              {FILTERS.map((option) => (
                <button
                  key={option.id}
                  className={`filter-chip ${filter === option.id ? "active" : ""}`}
                  aria-pressed={filter === option.id}
                  onClick={() => setFilter(option.id)}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          {shown.length === 0 ? (
            <div className="empty-state">
              <Icon name="search" size={28} />
              <p>No items match your search or filter.</p>
            </div>
          ) : (
            <ul className="item-list" aria-label="Items in your fridge">
              <AnimatePresence initial={false}>
                {shown.map((item, index) => {
                  const status = expiryStatus(daysUntil(item.expiry));
                  const tag = expiryTag(item);
                  const isNew = highlightedIds.has(item.id);
                  return (
                    <motion.li
                      key={item.id}
                      layout
                      className={`item-row ${isNew ? "item-row-new" : ""} ${hasSome(item) ? "" : "item-row-empty"}`}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0, transition: { delay: isNew ? Math.min(index, 15) * 0.03 : 0 } }}
                      exit={{ opacity: 0, x: -40, transition: { duration: 0.18 } }}
                    >
                      <FoodIcon choice={ingredientIcon(item.name, item.category)} className="category-icon" />
                      <button className="item-info" onClick={() => onOpenItem(item.id)} aria-label={`${item.name}: details and expiry date`}>
                        <span className="item-name">{item.name}</span>
                        <span className="item-category">{item.category} · Details</span>
                        <StockLine item={item} />
                      </button>
                      <div className="item-quantity">
                        <button
                          className="quantity-button"
                          onClick={() => onAdjustQuantity(item.id, -1)}
                          aria-label={`One less ${item.name}`}
                          disabled={item.quantity <= 0}
                        >
                          −
                        </button>
                        <span className="quantity-value">
                          {item.quantity} {item.unit}
                        </span>
                        <button className="quantity-button" onClick={() => onAdjustQuantity(item.id, 1)} aria-label={`One more ${item.name}`}>
                          +
                        </button>
                      </div>
                      {/* Testers tried tapping dates to learn where they came from, so the date opens details too. */}
                      <button className="item-expiry" onClick={() => onOpenItem(item.id)} aria-label={`Where ${item.name}'s date comes from`}>
                        <span className={`expiry-badge expiry-${status.level}`}>{status.label}</span>
                        <span className="expiry-date">
                          {tag && <span className={`expiry-tag ${item.expirySource === "manual" ? "expiry-tag-manual" : ""}`}>{tag}</span>}
                          {formatDate(item.expiry)}
                        </span>
                      </button>
                      <button className="icon-button" onClick={() => onRemove(item.id)} aria-label={`Remove ${item.name}`} title="Remove">
                        <Icon name="trash" size={16} />
                      </button>
                    </motion.li>
                  );
                })}
              </AnimatePresence>
            </ul>
          )}
          {shown.length > 0 && (
            <div className="clear-row">
              <button className="btn btn-ghost btn-small btn-clear" onClick={() => onClear(shown.map((item) => item.id), clearLabel(shown.length, filter, query.length > 0))}>
                <Icon name="trash" size={14} /> {clearLabel(shown.length, filter, query.length > 0)}
              </button>
            </div>
          )}
        </>
      )}

      <AddItemForm onAdd={(item) => onAdd([item])} />
    </section>
  );
}
