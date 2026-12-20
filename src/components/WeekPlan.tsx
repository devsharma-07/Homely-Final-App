import { useEffect, useRef } from "react";
import { toDateString } from "../expiry";
import { dishIcon } from "../foodIcons";
import { mealsIn, planDays, planStatuses, rangeLabel, savesFoodReason, shortDayLabel, SLOT_LABELS, statusLabel, weekSummary, type MealStatus } from "../mealPlan";
import { findRecipe } from "../recipeLibrary";
import { MEAL_SLOTS, type CookEntry, type FridgeItem, type MealSlot, type PlannedMeal } from "../types";
import { FoodIcon } from "./FoodIcon";
import { Icon } from "./Icon";

export function StatusPill({ status }: { status: MealStatus | undefined }) {
  if (!status) return null;
  const tone = status.kind === "ready" ? (status.expired ? "expired" : "ready") : status.kind === "missing" ? "missing" : "done";
  const title = status.kind === "missing" && status.names.length > 0 ? `Missing ${status.names.join(", ")}` : undefined;
  return (
    <span className={`plan-status plan-status-${tone}`} title={title}>
      {status.kind === "eaten" && <Icon name="check" size={11} />} {statusLabel(status)}
    </span>
  );
}

interface WeekNavProps {
  days: string[];
  weekOffset: number;
  onWeekChange: (offset: number) => void;
}

/** ‹ Dec 6 – Dec 12 ›, with "This week" to jump back. */
export function WeekNav({ days, weekOffset, onWeekChange }: WeekNavProps) {
  return (
    <div className="week-nav">
      <button className="icon-button" onClick={() => onWeekChange(weekOffset - 1)} aria-label="Previous week">
        <Icon name="chevron-left" size={16} />
      </button>
      <span className="week-nav-range">{weekOffset === 0 ? "Next 7 days" : rangeLabel(days)}</span>
      <button className="icon-button" onClick={() => onWeekChange(weekOffset + 1)} aria-label="Next week">
        <Icon name="chevron" size={16} />
      </button>
      {weekOffset !== 0 && (
        <button className="link-button" onClick={() => onWeekChange(0)}>
          Back to this week
        </button>
      )}
    </div>
  );
}

function SavedFoodsLine({ plan, days }: { plan: PlannedMeal[]; days: string[] }) {
  const { planned, days: plannedDays, savedFoods } = weekSummary(plan, days);
  if (planned === 0) return null;
  const foods = savedFoods.slice(0, 3);
  const foodText = foods.length <= 1 ? foods.join("") : `${foods.slice(0, -1).join(", ")}, and ${foods.at(-1)}`;
  return (
    <p className="week-plan-foot">
      <b>{planned}</b> meal{planned === 1 ? "" : "s"} planned on <b>{plannedDays}</b> of 7 days
      {foods.length > 0 && (
        <>
          {" "}
          · uses <b>{foodText}</b> before {foods.length === 1 ? "it expires" : "they expire"}
        </>
      )}
    </p>
  );
}

interface WeekPlanOverviewProps {
  items: FridgeItem[];
  plan: PlannedMeal[];
  cookLog: CookEntry[];
  today: Date;
  weekOffset: number;
  onWeekChange: (offset: number) => void;
  /** Opens the planner, focused on one meal when given. */
  onEdit: (focus?: { date: string; slot: MealSlot }) => void;
  onOpenRecipe: (id: string) => void;
  /** Scrolls the panel into view when it first shows (from the dashboard's "Edit plan"). */
  scrollIntoView?: boolean;
}

/** My Nutrition's "This week's plan": every day's breakfast, lunch, dinner, and snacks, with Ready or Missing for each. */
export function WeekPlanOverview({ items, plan, cookLog, today, weekOffset, onWeekChange, onEdit, onOpenRecipe, scrollIntoView = false }: WeekPlanOverviewProps) {
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    if (scrollIntoView) panel.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    // Runs when the panel first shows (and if the flag turns on): changes to the plan don't move the page.
  }, [scrollIntoView]);
  const days = planDays(today, weekOffset);
  const statuses = planStatuses(items, plan, cookLog, days, today);
  const todayString = toDateString(today);
  const isEmpty = !plan.some((meal) => days.includes(meal.date));

  return (
    <section className="panel" ref={panel} aria-labelledby="meal-plan-title">
      <div className="panel-head">
        <div className="panel-title">
          <Icon name="calendar" />
          <h2 id="meal-plan-title">Meal plan</h2>
        </div>
        <button className="btn btn-primary btn-small" onClick={() => onEdit()}>
          <Icon name="list" size={15} /> Edit plan
        </button>
      </div>
      <div className="week-plan-sub">
        <WeekNav days={days} weekOffset={weekOffset} onWeekChange={onWeekChange} />
        <p className="panel-subtitle">{isEmpty ? "Nothing planned yet. Edit the plan to generate a week from your fridge." : "Planned around what expires first. Tap a meal to see the recipe."}</p>
      </div>
      <div className="week-plan-scroll">
        <div className="week-plan-grid">
          {days.map((date) => {
            const { weekday, day } = shortDayLabel(date);
            return (
              <div key={date} className={`week-day ${date === todayString ? "is-today" : ""} ${date < todayString ? "is-past" : ""}`}>
                <div className="week-day-name">
                  <span>
                    <b>{weekday}</b> {day}
                  </span>
                  {date === todayString && <span className="today-pill">Today</span>}
                </div>
                {MEAL_SLOTS.map((slot) => {
                  const meals = mealsIn(plan, date, slot);
                  return (
                    <div key={slot} className="week-slot">
                      <span className="week-slot-label">{SLOT_LABELS[slot]}</span>
                      {meals.length === 0 ? (
                        <button className="week-slot-add" onClick={() => onEdit({ date, slot })} aria-label={`Add ${SLOT_LABELS[slot].toLowerCase()} on ${weekday} ${day}`}>
                          <Icon name="plus" size={12} /> {SLOT_LABELS[slot]}
                        </button>
                      ) : (
                        meals.map((meal) => {
                          const recipe = findRecipe(meal.recipeId);
                          if (!recipe) return null;
                          return (
                            <button key={meal.id} className="week-meal" onClick={() => onOpenRecipe(recipe.id)}>
                              <span className="week-meal-name">
                                <FoodIcon choice={dishIcon(recipe)} size={13} className="food-icon-inline" />
                                {recipe.name}
                              </span>
                              {savesFoodReason(meal.reason) && <span className="week-meal-why">{meal.reason}</span>}
                              <StatusPill status={statuses.get(meal.id)} />
                            </button>
                          );
                        })
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
      <SavedFoodsLine plan={plan} days={days} />
    </section>
  );
}

interface DashboardPlanProps {
  items: FridgeItem[];
  plan: PlannedMeal[];
  cookLog: CookEntry[];
  today: Date;
  onEdit: () => void;
  onOpenRecipe: (id: string) => void;
}

/** The dashboard's short version: a strip of the next 7 days and what's planned today. */
export function DashboardPlan({ items, plan, cookLog, today, onEdit, onOpenRecipe }: DashboardPlanProps) {
  const days = planDays(today);
  const todayString = toDateString(today);
  const statuses = planStatuses(items, plan, cookLog, days, today);
  const todays = MEAL_SLOTS.flatMap((slot) => mealsIn(plan, todayString, slot));
  const weekCount = plan.filter((meal) => days.includes(meal.date)).length;

  return (
    <section className="panel dashboard-plan" aria-labelledby="dashboard-plan-title">
      <div className="panel-head">
        <div className="panel-title">
          <Icon name="calendar" />
          <h2 id="dashboard-plan-title">This week's meals</h2>
        </div>
        <button className="link-button" onClick={onEdit}>
          {weekCount === 0 ? "Plan your week" : "Edit plan"} <Icon name="chevron" size={13} />
        </button>
      </div>
      {weekCount === 0 ? (
        <div className="dashboard-plan-empty">
          <p>No meals planned yet. Homely can plan the week around what's in your fridge, using what expires first.</p>
          <button className="btn btn-primary btn-small" onClick={onEdit}>
            <Icon name="calendar" size={15} /> Plan my week
          </button>
        </div>
      ) : (
        <>
          <ol className="plan-strip" aria-label="Meals planned each day">
            {days.map((date) => {
              const { weekday, day } = shortDayLabel(date);
              const count = plan.filter((meal) => meal.date === date).length;
              return (
                <li key={date} className={`plan-strip-day ${date === todayString ? "is-today" : ""}`}>
                  <span className="plan-strip-weekday">{weekday}</span>
                  <span className="plan-strip-date">{day}</span>
                  <span className={`plan-strip-count ${count === 0 ? "is-empty" : ""}`}>{count === 0 ? "—" : `${count} meal${count === 1 ? "" : "s"}`}</span>
                </li>
              );
            })}
          </ol>
          <h3 className="plan-today-title">Today</h3>
          {todays.length === 0 ? (
            <p className="plan-today-empty">Nothing planned for today.</p>
          ) : (
            <ul className="plan-today">
              {todays.map((meal) => {
                const recipe = findRecipe(meal.recipeId);
                if (!recipe) return null;
                return (
                  <li key={meal.id}>
                    <button className="plan-today-row" onClick={() => onOpenRecipe(recipe.id)}>
                      <span className="plan-today-slot">{SLOT_LABELS[meal.slot]}</span>
                      <span className="plan-today-name">
                        <FoodIcon choice={dishIcon(recipe)} size={13} className="food-icon-inline" />
                        {recipe.name}
                      </span>
                      <StatusPill status={statuses.get(meal.id)} />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
