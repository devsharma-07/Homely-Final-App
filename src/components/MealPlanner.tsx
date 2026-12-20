import { useRef, useState, type DragEvent } from "react";
import { toDateString } from "../expiry";
import { dishIcon } from "../foodIcons";
import {
  addMeal,
  mealsIn,
  moveMeal,
  planDays,
  planStatuses,
  removePlannedMeal,
  shortDayLabel,
  SLOT_LABELS,
  suggestMeals,
  type GenerateMode,
} from "../mealPlan";
import { planWeek } from "../mealPlanClient";
import { findRecipe } from "../recipeLibrary";
import { MEAL_SLOTS, type CookEntry, type FridgeItem, type MealSlot, type PlannedMeal, type Settings } from "../types";
import { Dialog } from "./Dialog";
import { FoodIcon } from "./FoodIcon";
import { Icon } from "./Icon";
import { StatusPill, WeekNav } from "./WeekPlan";

/** What's being moved: a meal already in the plan, or a recommended recipe from the side panel. */
type Held = { kind: "meal"; id: string } | { kind: "recipe"; id: string; reason: string };

interface Focus {
  date: string;
  slot: MealSlot | null;
}

interface MealPlannerProps {
  items: FridgeItem[];
  plan: PlannedMeal[];
  cookLog: CookEntry[];
  settings: Settings;
  today: Date;
  weekOffset: number;
  onWeekChange: (offset: number) => void;
  /** The meal to recommend for first, when opened from an empty slot. */
  initialFocus?: { date: string; slot: MealSlot };
  onChange: (plan: PlannedMeal[]) => void;
  onOpenRecipe: (id: string) => void;
  onClose: () => void;
}

const SUGGESTIONS_SHOWN = 12;

function heldName(held: Held, plan: PlannedMeal[]): string {
  const recipeId = held.kind === "meal" ? plan.find((meal) => meal.id === held.id)?.recipeId : held.id;
  return (recipeId && findRecipe(recipeId)?.name) || "this meal";
}

/**
 * The full-screen planner: the whole week by meal, recommendations for the chosen day on the right,
 * and "Generate the week". Meals move by dragging, or by tapping one and then tapping where it goes (for phones).
 */
export function MealPlanner({ items, plan, cookLog, settings, today, weekOffset, onWeekChange, initialFocus, onChange, onOpenRecipe, onClose }: MealPlannerProps) {
  const days = planDays(today, weekOffset);
  const todayString = toDateString(today);
  const [focus, setFocus] = useState<Focus>(initialFocus ?? { date: todayString, slot: null });
  const [held, setHeld] = useState<Held | null>(null);
  const [dropKey, setDropKey] = useState<string | null>(null);
  const [history, setHistory] = useState<PlannedMeal[][]>([]);
  const [generating, setGenerating] = useState(false);
  const [generateMenuOpen, setGenerateMenuOpen] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const dragging = useRef<Held | null>(null);
  const sidePanel = useRef<HTMLElement>(null);

  // The side panel follows the week shown.
  const shownFocus: Focus = days.includes(focus.date) ? focus : { date: days[0], slot: focus.slot };
  const statuses = planStatuses(items, plan, cookLog, days, today);
  const query = search.trim().toLowerCase();
  const suggestions = suggestMeals(items, plan, cookLog, settings, shownFocus.date, shownFocus.slot, today)
    .filter((suggestion) => !query || suggestion.recipe.name.toLowerCase().includes(query))
    .slice(0, SUGGESTIONS_SHOWN);
  const plannedFromToday = plan.some((meal) => days.includes(meal.date) && meal.date >= todayString);
  const weekIsPast = days[days.length - 1] < todayString;
  const focusDay = shortDayLabel(shownFocus.date);

  function change(next: PlannedMeal[]) {
    setHistory([...history, plan]);
    onChange(next);
  }

  function undo() {
    const previous = history.at(-1);
    if (!previous) return;
    setHistory(history.slice(0, -1));
    onChange(previous);
    setNote(null);
  }

  function place(what: Held, date: string, slot: MealSlot) {
    if (what.kind === "meal") {
      const meal = plan.find((candidate) => candidate.id === what.id);
      if (meal && (meal.date !== date || meal.slot !== slot)) change(moveMeal(plan, what.id, date, slot));
    } else {
      change(addMeal(plan, what.id, date, slot, what.reason));
    }
    setHeld(null);
  }

  async function generate(mode: GenerateMode) {
    setGenerateMenuOpen(false);
    setGenerating(true);
    setNote(null);
    setHeld(null);
    try {
      const result = await planWeek({ items, plan, cookLog, settings, days, mode, today });
      change(result.plan);
      setNote(result.added === 0 && !result.note ? "Every meal this week already has something planned." : result.note);
    } finally {
      setGenerating(false);
    }
  }

  function startDrag(event: DragEvent, what: Held) {
    dragging.current = what;
    event.dataTransfer.effectAllowed = what.kind === "meal" ? "move" : "copy";
    // Firefox only starts a drag when some data is set.
    event.dataTransfer.setData("text/plain", what.id);
  }

  function dropOn(event: DragEvent, date: string, slot: MealSlot) {
    event.preventDefault();
    setDropKey(null);
    if (dragging.current) place(dragging.current, date, slot);
    dragging.current = null;
  }

  function tapCell(date: string, slot: MealSlot) {
    if (held) {
      place(held, date, slot);
      return;
    }
    setFocus({ date, slot });
    // On phones the recommendations sit below the week, so bring them into view.
    if (window.matchMedia?.("(max-width: 760px)").matches) sidePanel.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <Dialog title="Meal plan" onClose={onClose} className="planner-dialog">
      <div className="planner-toolbar">
        <WeekNav days={days} weekOffset={weekOffset} onWeekChange={onWeekChange} />
        <div className="planner-actions">
          <button className="btn btn-small" onClick={undo} disabled={history.length === 0 || generating}>
            Undo
          </button>
          <div className="generate-wrap">
            <button
              className="btn btn-primary btn-small"
              disabled={generating || weekIsPast}
              aria-expanded={plannedFromToday ? generateMenuOpen : undefined}
              onClick={() => (plannedFromToday ? setGenerateMenuOpen(!generateMenuOpen) : void generate("fill"))}
              title={weekIsPast ? "This week is over, so there's nothing left to plan" : undefined}
            >
              <Icon name="calendar" size={15} /> {generating ? "Planning your week…" : "Generate the week"}
              {plannedFromToday && <Icon name="chevron-down" size={13} />}
            </button>
            {generateMenuOpen && (
              <div className="generate-menu" role="menu">
                <button role="menuitem" onClick={() => void generate("fill")}>
                  <b>Fill the empty meals</b>
                  <span>Keeps what you've planned and plans around it.</span>
                </button>
                <button role="menuitem" onClick={() => void generate("replace")}>
                  <b>Start the week over</b>
                  <span>Replaces every meal from today on. You can undo it.</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {generating && (
        <p className="planner-note" role="status">
          Homely's AI is planning breakfast, lunch, dinner, and snacks from what will be left in your fridge each day…
        </p>
      )}
      {note && !generating && (
        <p className="planner-note" role="status">
          {note}
        </p>
      )}
      {held && (
        <div className="planner-held" role="status">
          <span>
            {held.kind === "meal" ? "Moving" : "Adding"} <b>{heldName(held, plan)}</b>: tap a meal slot to put it there.
          </span>
          <span className="planner-held-actions">
            {held.kind === "meal" && (
              <button
                className="btn btn-small"
                onClick={() => {
                  change(removePlannedMeal(plan, held.id));
                  setHeld(null);
                }}
              >
                <Icon name="trash" size={14} /> Remove
              </button>
            )}
            <button className="btn btn-small" onClick={() => setHeld(null)}>
              Cancel
            </button>
          </span>
        </div>
      )}

      <div className={`planner-layout ${generating ? "is-busy" : ""}`}>
        <div className="planner-scroll">
          <div className="planner-grid" role="grid" aria-label="Meals for the week">
            <div className="planner-corner" />
            {days.map((date) => {
              const { weekday, day } = shortDayLabel(date);
              return (
                <div key={date} className={`planner-day-head ${date === todayString ? "is-today" : ""} ${date === shownFocus.date ? "is-focus" : ""}`} role="columnheader">
                  <button className="planner-day-button" onClick={() => setFocus({ date, slot: null })} aria-label={`Recommendations for ${weekday} ${day}`}>
                    <b>{weekday}</b> {day}
                  </button>
                  {date === todayString && <span className="today-pill">Today</span>}
                </div>
              );
            })}
            {MEAL_SLOTS.map((slot) => (
              <div key={slot} className="planner-row" role="row">
                <div className="planner-slot-label" role="rowheader">
                  {SLOT_LABELS[slot]}
                </div>
                {days.map((date) => {
                  const key = `${date}|${slot}`;
                  const meals = mealsIn(plan, date, slot);
                  const focused = shownFocus.date === date && shownFocus.slot === slot;
                  return (
                    <div
                      key={key}
                      role="gridcell"
                      className={`planner-cell ${dropKey === key ? "is-over" : ""} ${held ? "is-placing" : ""} ${focused ? "is-focus" : ""} ${date < todayString ? "is-past" : ""}`}
                      onDragOver={(event) => {
                        event.preventDefault();
                        if (dropKey !== key) setDropKey(key);
                      }}
                      onDragLeave={() => setDropKey((current) => (current === key ? null : current))}
                      onDrop={(event) => dropOn(event, date, slot)}
                      onClick={() => tapCell(date, slot)}
                    >
                      {meals.map((meal) => {
                        const recipe = findRecipe(meal.recipeId);
                        if (!recipe) return null;
                        const isHeld = held?.kind === "meal" && held.id === meal.id;
                        return (
                          <div
                            key={meal.id}
                            className={`planner-meal ${isHeld ? "is-held" : ""}`}
                            draggable
                            onDragStart={(event) => startDrag(event, { kind: "meal", id: meal.id })}
                            onDragEnd={() => setDropKey(null)}
                            onClick={(event) => {
                              event.stopPropagation();
                              if (held && !isHeld) place(held, date, slot);
                              else setHeld(isHeld ? null : { kind: "meal", id: meal.id });
                            }}
                            role="button"
                            tabIndex={0}
                            aria-label={`${recipe.name}, ${SLOT_LABELS[slot]} on ${shortDayLabel(date).weekday}. Tap to move`}
                          >
                            <span className="planner-meal-name">
                              <FoodIcon choice={dishIcon(recipe)} size={13} className="food-icon-inline" />
                              {recipe.name}
                            </span>
                            {meal.reason?.startsWith("Uses ") && <span className="week-meal-why">{meal.reason}</span>}
                            <span className="planner-meal-foot">
                              <StatusPill status={statuses.get(meal.id)} />
                              <button
                                className="planner-meal-open"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  onOpenRecipe(recipe.id);
                                }}
                                aria-label={`Open the ${recipe.name} recipe`}
                              >
                                <Icon name="book" size={13} />
                              </button>
                              <button
                                className="planner-meal-remove"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  change(removePlannedMeal(plan, meal.id));
                                }}
                                aria-label={`Remove ${recipe.name}`}
                              >
                                <Icon name="close" size={12} />
                              </button>
                            </span>
                          </div>
                        );
                      })}
                      {(meals.length === 0 || held) && (
                        <span className="planner-cell-hint">
                          {held ? "Place here" : (
                            <>
                              <Icon name="plus" size={12} /> Add
                            </>
                          )}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>

        <aside className="planner-side" ref={sidePanel} aria-labelledby="planner-side-title">
          <h3 id="planner-side-title">
            Recommended for {focusDay.weekday} {focusDay.day}
            {shownFocus.slot && ` · ${SLOT_LABELS[shownFocus.slot]}`}
          </h3>
          <p className="planner-side-hint">From what your fridge should have by then, after the meals planned before it. Drag one onto the week, or tap it and then tap a slot.</p>
          <div className="filter-chips planner-slot-chips" role="group" aria-label="Which meal">
            <button className={`filter-chip ${shownFocus.slot === null ? "active" : ""}`} aria-pressed={shownFocus.slot === null} onClick={() => setFocus({ ...shownFocus, slot: null })}>
              Any
            </button>
            {MEAL_SLOTS.map((slot) => (
              <button key={slot} className={`filter-chip ${shownFocus.slot === slot ? "active" : ""}`} aria-pressed={shownFocus.slot === slot} onClick={() => setFocus({ ...shownFocus, slot })}>
                {SLOT_LABELS[slot]}
              </button>
            ))}
          </div>
          <input className="planner-search" type="search" placeholder="Search your recipes" value={search} onChange={(event) => setSearch(event.target.value)} aria-label="Search recommended recipes" />
          {suggestions.length === 0 ? (
            <p className="planner-side-empty">{query ? "No recipes match that search." : "No recipes fit your diet and allergies yet. Try changing them in Preferences."}</p>
          ) : (
            <ul className="planner-suggestions">
              {suggestions.map(({ recipe, reason, savesFood }) => {
                const isHeld = held?.kind === "recipe" && held.id === recipe.id;
                return (
                  <li key={recipe.id}>
                    <div
                      className={`planner-suggestion ${isHeld ? "is-held" : ""}`}
                      draggable
                      onDragStart={(event) => startDrag(event, { kind: "recipe", id: recipe.id, reason })}
                      onClick={() => setHeld(isHeld ? null : { kind: "recipe", id: recipe.id, reason })}
                      role="button"
                      tabIndex={0}
                      aria-label={`${recipe.name}. ${reason}. Tap, then tap a slot to add it`}
                    >
                      <FoodIcon choice={dishIcon(recipe)} />
                      <span className="planner-suggestion-text">
                        <span className="planner-suggestion-name">{recipe.name}</span>
                        <span className={`planner-suggestion-why ${savesFood ? "saves-food" : ""}`}>
                          {reason}
                          {recipe.calories > 0 && ` · ${recipe.calories} kcal`}
                        </span>
                      </span>
                      <span className="planner-suggestion-match">{recipe.matchPercent}%</span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>
      </div>
    </Dialog>
  );
}
