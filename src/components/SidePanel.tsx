import type { ReactNode } from "react";
import type { ShoppingPick } from "../data/catalog";
import { groceryKey, type ToBuyItem } from "../grocery";
import { dayStatus, GOAL_TOLERANCE, type GoalMeal, type NutritionGoals, type NutritionTotals } from "../nutrition";
import type { ScoredRecipe } from "../recommend";
import { ingredientIcon } from "../foodIcons";
import type { Settings } from "../types";
import { FoodIcon } from "./FoodIcon";
import { Icon } from "./Icon";
import { RecipeThumb } from "./RecipeThumb";

interface SidePanelProps {
  settings: Settings;
  shopping: ShoppingPick[];
  /** Everything still on the grocery list, the same list the Grocery list tab shows. */
  toBuy: ToBuyItem[];
  /** Opens the Grocery list; left out while already on it. */
  onOpenGroceryList?: () => void;
  /** Names (as grocery keys) already on the grocery list. */
  listedKeys: ReadonlySet<string>;
  onAddPick: (pick: ShoppingPick) => void;
  /** What has been eaten so far today. */
  today: NutritionTotals;
  goals: NutritionGoals;
  /** Opens My Nutrition; left out while already on it. */
  onOpenNutrition?: () => void;
  /** On My Nutrition, meals that fit what's left of today's goal take the goal card's place. */
  goalMeals?: GoalMeal<ScoredRecipe>[];
  onOpenRecipe: (id: string) => void;
  /** Shown just below the daily goal card: My Recipes puts the AI recipe panel here. */
  belowGoal?: ReactNode;
}

/** How many restock items the side panel lists before pointing to the full grocery list. */
const RESTOCK_PREVIEW = 5;

const MACROS = [
  { key: "protein", label: "Protein" },
  { key: "carbs", label: "Carbs" },
  { key: "fat", label: "Fat" },
] as const;

interface TodayGoalProps {
  settings: Settings;
  today: NutritionTotals;
  goals: NutritionGoals;
  onOpen?: () => void;
}

/** The daily goal with today's calories and macros so far, visible from every tab. */
interface GoalMealsProps {
  meals: GoalMeal<ScoredRecipe>[];
  today: NutritionTotals;
  goals: NutritionGoals;
  onOpenRecipe: (id: string) => void;
}

/** Recipes that would help reach today's goal, or a note when it's already reached. */
function GoalMeals({ meals, today, goals, onOpenRecipe }: GoalMealsProps) {
  const left = goals.calories - today.calories;
  let note = "";
  if (today.calories > goals.calories * (1 + GOAL_TOLERANCE)) note = `You're ${(-left).toLocaleString()} kcal over today's goal, so there's nothing more to suggest today.`;
  else if (meals.length === 0 && left <= 0) note = "You've reached today's calorie goal. Nice work.";
  else if (meals.length === 0) note = `You're close: ${left.toLocaleString()} kcal left. A light snack will do it.`;
  return (
    <section className="panel" aria-labelledby="goal-meals-title">
      <div className="panel-head">
        <div className="panel-title">
          <Icon name="leaf" />
          <h2 id="goal-meals-title">Meals to reach your goal</h2>
        </div>
      </div>
      {note ? (
        <p className="side-empty">{note}</p>
      ) : (
        <>
          <p className="panel-subtitle">{left.toLocaleString()} kcal left today. Each of these fits.</p>
          <ul className="goal-meals">
            {meals.map(({ recipe, reason }) => (
              <li key={recipe.id}>
                <button className="goal-meal" onClick={() => onOpenRecipe(recipe.id)}>
                  <RecipeThumb recipe={recipe} />
                  <span className="explore-text">
                    <span className="recipe-name">{recipe.name}</span>
                    <span className="explore-reason">{reason}</span>
                    <span className="recipe-meta">
                      {recipe.calories} kcal · {recipe.time} min · {recipe.matchPercent}% in your fridge
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

export function TodayGoal({ settings, today, goals, onOpen }: TodayGoalProps) {
  const left = goals.calories - today.calories;
  const status = dayStatus(today.calories, goals.calories);
  const content = (
    <>
      <div className="goal-label">Today</div>
      <div className="goal-value">
        {today.calories.toLocaleString()} <span className="goal-of">of {goals.calories.toLocaleString()} kcal</span>
      </div>
      <div className={`goal-bar goal-bar-${status}`} aria-hidden="true">
        <span style={{ width: `${Math.min(today.calories / goals.calories, 1) * 100}%` }} />
      </div>
      <div className="goal-left">
        {today.calories === 0 ? "Nothing logged yet today" : left >= 0 ? `${left.toLocaleString()} kcal left` : `${(-left).toLocaleString()} kcal over`}
      </div>
      <div className="goal-macros">
        {MACROS.map(({ key, label }) => (
          <div key={key} className="goal-macro">
            <div className="goal-macro-label">{label}</div>
            <div className="goal-bar goal-bar-small" aria-hidden="true">
              <span style={{ width: `${Math.min(today[key] / goals[key], 1) * 100}%` }} />
            </div>
            <div className="goal-macro-value">
              {today[key]}/{goals[key]} g
            </div>
          </div>
        ))}
      </div>
      <div className="tag-row">
        <span className="tag">{settings.diet}</span>
        {settings.goals.map((goal) => (
          <span key={goal} className="tag">
            {goal}
          </span>
        ))}
      </div>
      {onOpen && (
        <div className="goal-link">
          Open My Nutrition <Icon name="chevron" size={13} />
        </div>
      )}
    </>
  );
  if (!onOpen) return <div className="goal-box">{content}</div>;
  return (
    <button
      className="goal-box goal-button"
      onClick={onOpen}
      aria-label={`Today: ${today.calories} of ${goals.calories} calories. Open My Nutrition`}
    >
      {content}
    </button>
  );
}

export function SidePanel({
  settings,
  shopping,
  toBuy,
  onOpenGroceryList,
  listedKeys,
  onAddPick,
  today,
  goals,
  onOpenNutrition,
  goalMeals,
  onOpenRecipe,
  belowGoal,
}: SidePanelProps) {
  return (
    <aside className="side-column" aria-label="Goals and shopping">
      {goalMeals ? (
        <GoalMeals meals={goalMeals} today={today} goals={goals} onOpenRecipe={onOpenRecipe} />
      ) : (
        <TodayGoal settings={settings} today={today} goals={goals} onOpen={onOpenNutrition} />
      )}
      {belowGoal}

      <section className="panel">
        <div className="panel-head">
          <div className="panel-title">
            <Icon name="cart" />
            <h2>Shopping suggestions</h2>
          </div>
        </div>
        {shopping.length === 0 ? (
          <p className="side-empty">You already have everything suggested for this goal. Nice.</p>
        ) : (
          <ul className="side-list">
            {shopping.map((pick) => (
              <li key={pick.name} className="side-item">
                <FoodIcon choice={ingredientIcon(pick.name, pick.category)} size={16} className="side-emoji" />
                <div className="side-info">
                  <div className="side-name">{pick.name}</div>
                  <div className="side-reason">{pick.reason}</div>
                </div>
                {listedKeys.has(groceryKey(pick.name)) ? (
                  <span className="side-add added" title="On your grocery list" aria-label={`${pick.name} is on your grocery list`}>
                    <Icon name="check" size={14} />
                  </span>
                ) : (
                  <button className="side-add" onClick={() => onAddPick(pick)} aria-label={`Add ${pick.name} to grocery list`} title="Add to grocery list">
                    <Icon name="plus" size={14} />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="panel">
        <div className="panel-head">
          <div className="panel-title">
            <Icon name="info" />
            <h2>Restock soon</h2>
            {toBuy.length > 0 && <span className="pill">{toBuy.length} to buy</span>}
          </div>
        </div>
        {toBuy.length === 0 ? (
          <p className="side-empty">Nothing to restock right now.</p>
        ) : (
          <ul className="side-list">
            {toBuy.slice(0, RESTOCK_PREVIEW).map((item) => (
              <li key={item.key} className="side-item">
                <FoodIcon choice={ingredientIcon(item.name, item.category)} size={16} className="side-emoji" />
                <div className="side-info">
                  <div className="side-name">{item.name}</div>
                  <div className="side-reason">{item.reason}</div>
                </div>
              </li>
            ))}
          </ul>
        )}
        {toBuy.length > 0 && onOpenGroceryList && (
          <button className="btn btn-ghost btn-small side-see-all" onClick={onOpenGroceryList}>
            {toBuy.length > RESTOCK_PREVIEW ? `See all ${toBuy.length} on your grocery list` : "Open grocery list"}
          </button>
        )}
      </section>
    </aside>
  );
}
