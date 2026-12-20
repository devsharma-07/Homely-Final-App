import { useState } from "react";
import { ALLERGIES, CUISINES, DIET_DESCRIPTIONS, DIETS, GOAL_DESCRIPTIONS, GOALS, type Allergy, type Cuisine, type Goal } from "../data/catalog";
import { parseFavoriteFoods } from "../homelyStore";
import type { Settings } from "../types";

interface ChoiceGridProps<T extends string> {
  label: string;
  options: readonly T[];
  descriptions: Record<T, string>;
  selected: T;
  onSelect: (option: T) => void;
}

function ChoiceGrid<T extends string>({ label, options, descriptions, selected, onSelect }: ChoiceGridProps<T>) {
  return (
    <div className="choice-grid" role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <button
          key={option}
          type="button"
          role="radio"
          aria-checked={selected === option}
          className={`choice-card ${selected === option ? "selected" : ""}`}
          onClick={() => onSelect(option)}
        >
          {option}
          <small>{descriptions[option]}</small>
        </button>
      ))}
    </div>
  );
}

interface FieldProps {
  settings: Settings;
  onChange: (settings: Settings) => void;
}

export function DietChoices({ settings, onChange }: FieldProps) {
  return (
    <ChoiceGrid
      label="Diet type"
      options={DIETS}
      descriptions={DIET_DESCRIPTIONS}
      selected={settings.diet}
      onSelect={(diet) => onChange({ ...settings, diet })}
    />
  );
}

/** Goals: pick as many as you like, but always keep at least one. */
export function GoalChoices({ settings, onChange }: FieldProps) {
  function toggle(goal: Goal) {
    const picked = settings.goals.includes(goal);
    if (picked && settings.goals.length === 1) return;
    onChange({ ...settings, goals: picked ? settings.goals.filter((other) => other !== goal) : [...settings.goals, goal] });
  }
  return (
    <div className="choice-grid" role="group" aria-label="Your goals">
      {GOALS.map((goal) => {
        const picked = settings.goals.includes(goal);
        return (
          <button
            key={goal}
            type="button"
            role="checkbox"
            aria-checked={picked}
            className={`choice-card ${picked ? "selected" : ""}`}
            onClick={() => toggle(goal)}
          >
            {goal}
            <small>{GOAL_DESCRIPTIONS[goal]}</small>
          </button>
        );
      })}
    </div>
  );
}

export function AllergyChoices({ settings, onChange }: FieldProps) {
  function toggle(allergy: Allergy) {
    const allergies = settings.allergies.includes(allergy)
      ? settings.allergies.filter((other) => other !== allergy)
      : [...settings.allergies, allergy];
    onChange({ ...settings, allergies });
  }
  return (
    <div className="chip-wrap" role="group" aria-label="Avoid or allergies">
      {ALLERGIES.map((allergy) => (
        <button
          key={allergy}
          type="button"
          aria-pressed={settings.allergies.includes(allergy)}
          className={`chip-toggle ${settings.allergies.includes(allergy) ? "selected" : ""}`}
          onClick={() => toggle(allergy)}
        >
          {allergy}
        </button>
      ))}
    </div>
  );
}

export function CuisineChoices({ settings, onChange }: FieldProps) {
  function toggle(cuisine: Cuisine) {
    const cuisines = settings.cuisines.includes(cuisine)
      ? settings.cuisines.filter((other) => other !== cuisine)
      : [...settings.cuisines, cuisine];
    onChange({ ...settings, cuisines });
  }
  return (
    <div className="chip-wrap" role="group" aria-label="Cuisines you enjoy">
      {CUISINES.map((cuisine) => (
        <button
          key={cuisine}
          type="button"
          aria-pressed={settings.cuisines.includes(cuisine)}
          className={`chip-toggle chip-like ${settings.cuisines.includes(cuisine) ? "selected" : ""}`}
          onClick={() => toggle(cuisine)}
        >
          {cuisine}
        </button>
      ))}
    </div>
  );
}

/** Type a food and press Enter (or commas) to add it as a chip. */
export function FavoriteFoodsInput({ settings, onChange, id }: FieldProps & { id: string }) {
  const [text, setText] = useState("");

  function commit(value: string) {
    const added = parseFavoriteFoods(value).filter((food) => !settings.favoriteFoods.includes(food));
    if (added.length > 0) onChange({ ...settings, favoriteFoods: [...settings.favoriteFoods, ...added].slice(0, 20) });
    setText("");
  }

  return (
    <div className="favorite-foods">
      {settings.favoriteFoods.length > 0 && (
        <div className="chip-wrap">
          {settings.favoriteFoods.map((food) => (
            <span key={food} className="food-chip">
              {food}
              <button
                type="button"
                aria-label={`Remove ${food}`}
                onClick={() => onChange({ ...settings, favoriteFoods: settings.favoriteFoods.filter((other) => other !== food) })}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="favorite-input-row">
        <input
          id={id}
          placeholder="e.g. salmon, avocado, tofu"
          value={text}
          maxLength={120}
          onChange={(event) => (event.target.value.includes(",") ? commit(event.target.value) : setText(event.target.value))}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              commit(text);
            }
          }}
        />
        <button type="button" className="btn btn-small" onClick={() => commit(text)} disabled={!text.trim()}>
          Add
        </button>
      </div>
    </div>
  );
}

/** The calorie field keeps its own text so people can clear it while typing. */
export function CalorieInput({ value, onChange, id }: { value: string; onChange: (value: string) => void; id: string }) {
  return (
    <div className="calorie-row">
      <input id={id} type="number" inputMode="numeric" step={50} min={800} max={6000} value={value} onChange={(event) => onChange(event.target.value)} />
      <span>kcal / day</span>
    </div>
  );
}
