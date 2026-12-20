import type { ToBuyItem } from "../grocery";
import { expiringItems } from "../recommend";
import { CATEGORIES, type Category, type FridgeItem } from "../types";
import type { FilterId } from "./FridgeScreen";
import { Icon } from "./Icon";

/** Each category's color in the fridge breakdown bar. */
const CATEGORY_COLORS: Record<Category, string> = {
  Produce: "#8da073",
  Dairy: "#d3bd8c",
  Protein: "#b86a4f",
  Grains: "#c9b38f",
  Condiments: "#9aa9b8",
  Frozen: "#8fb3c4",
  Drinks: "#b4a0c2",
  Other: "#bdb6a6",
};

const GROCERY_SOURCES: { source: ToBuyItem["source"]; label: string }[] = [
  { source: "low", label: "Running low or expired" },
  { source: "meal", label: "For meals you cook" },
  { source: "added", label: "Added by you" },
];

interface KitchenSummaryProps {
  items: FridgeItem[];
  toBuy: ToBuyItem[];
  onShowFridge: (filter: FilterId) => void;
  onOpenGrocery: () => void;
}

/** The dashboard's top row: what's in the fridge and what to buy, side by side. */
export function KitchenSummary({ items, toBuy, onShowFridge, onOpenGrocery }: KitchenSummaryProps) {
  const { expired, soon } = expiringItems(items);
  const byCategory = CATEGORIES.map((category) => ({
    category,
    count: items.filter((item) => item.category === category).length,
  })).filter(({ count }) => count > 0);

  return (
    // The wrapper lets the row stack by its own width, which depends on the sidebar and side panel, not just the screen.
    <div className="kitchen-summary-wrap">
      <section className="kitchen-summary" aria-label="Your kitchen today">
        <div className="summary-column">
          <h2 className="summary-eyebrow">
            <Icon name="fridge" size={15} /> My Fridge
          </h2>
          <p className="summary-big">
            {items.length} <small>{items.length === 1 ? "item" : "items"}</small>
          </p>
          {byCategory.length > 0 && (
            <>
              <div className="category-bar" aria-hidden="true">
                {byCategory.map(({ category, count }) => (
                  <span
                    key={category}
                    style={{
                      flexGrow: count,
                      background: CATEGORY_COLORS[category],
                    }}
                  />
                ))}
              </div>
              <ul className="category-legend" aria-label="Items by category">
                {byCategory.map(({ category, count }) => (
                  <li key={category}>
                    <span className="legend-swatch" style={{ background: CATEGORY_COLORS[category] }} aria-hidden="true" />
                    {category} {count}
                  </li>
                ))}
              </ul>
            </>
          )}
          <div className="summary-actions">
            {soon.length > 0 && (
              <button className="status-chip status-soon" onClick={() => onShowFridge("soon")}>
                {soon.length} expiring soon
              </button>
            )}
            {expired.length > 0 && (
              <button className="status-chip status-expired" onClick={() => onShowFridge("expired")}>
                {expired.length} expired
              </button>
            )}
            {soon.length === 0 && expired.length === 0 && items.length > 0 && (
              <span className="summary-note">Nothing expiring in the next 3 days.</span>
            )}
          </div>
          <button className="link-button summary-link" onClick={() => onShowFridge("all")}>
            Open My Fridge <Icon name="chevron" size={13} />
          </button>
        </div>

        <div className="summary-column">
          <h2 className="summary-eyebrow">
            <Icon name="cart" size={15} /> Grocery list
          </h2>
          <p className="summary-big">
            {toBuy.length} <small>to buy</small>
          </p>
          {toBuy.length === 0 ? (
            <p className="summary-note">Nothing on your list right now.</p>
          ) : (
            <ul className="summary-rows">
              {GROCERY_SOURCES.map(({ source, label }) => (
                <li key={source}>
                  <span>{label}</span>
                  <b>{toBuy.filter((item) => item.source === source).length}</b>
                </li>
              ))}
            </ul>
          )}
          <button className="link-button summary-link" onClick={onOpenGrocery}>
            Open grocery list <Icon name="chevron" size={13} />
          </button>
        </div>

      </section>
    </div>
  );
}
