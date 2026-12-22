import { useState } from "react";
import { DEFAULT_SETTINGS, isValidCalorieGoal } from "../homelyStore";
import type { Settings } from "../types";
import { Dialog } from "./Dialog";
import { Icon } from "./Icon";
import { CalorieInput, CuisineChoices, DietChoices, FavoriteFoodsInput, GoalChoices } from "./SettingsFields";

interface OnboardingDialogProps {
  onFinish: (settings: Settings, loadSample: boolean) => void;
  /** False when the fridge already has food in it, such as on someone's second device. */
  offerSample?: boolean;
}

export function OnboardingDialog({ onFinish, offerSample = true }: OnboardingDialogProps) {
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [calories, setCalories] = useState(String(DEFAULT_SETTINGS.calorieGoal));
  const [loadSample, setLoadSample] = useState(offerSample);
  const caloriesValid = isValidCalorieGoal(Number(calories));

  const skip = () => onFinish(DEFAULT_SETTINGS, loadSample);
  const start = () => onFinish({ ...settings, calorieGoal: Number(calories) }, loadSample);

  return (
    <Dialog
      title="Welcome to Homely"
      onClose={skip}
      className="onboarding-dialog"
      footer={
        <div className="onboarding-actions">
          <button className="btn btn-ghost" onClick={skip}>
            Skip for now
          </button>
          <button className="btn btn-primary" onClick={start} disabled={!caloriesValid}>
            Start tracking
          </button>
        </div>
      }
    >
      <div className="onboarding-intro">
        <span className="onboarding-icon">
          <Icon name="leaf" size={22} />
        </span>
        <p>
          Homely tracks what's in your fridge, warns you before food expires, and suggests what to cook. Scan a grocery receipt to
          fill it in. Set a few preferences first, or skip and use the defaults.
        </p>
      </div>
      <div className="settings-block">
        <h3>Diet type</h3>
        <DietChoices settings={settings} onChange={setSettings} />
      </div>
      <div className="settings-block">
        <h3>Your goals</h3>
        <p className="settings-hint">Pick as many as you like.</p>
        <GoalChoices settings={settings} onChange={setSettings} />
      </div>
      <div className="settings-block">
        <h3>Cuisines you enjoy</h3>
        <CuisineChoices settings={settings} onChange={setSettings} />
      </div>
      <div className="settings-block">
        <h3>
          <label htmlFor="onboarding-foods">Foods you love</label>
        </h3>
        <FavoriteFoodsInput id="onboarding-foods" settings={settings} onChange={setSettings} />
      </div>
      <div className="settings-block">
        <h3>
          <label htmlFor="onboarding-calories">Daily calorie goal</label>
        </h3>
        <CalorieInput id="onboarding-calories" value={calories} onChange={setCalories} />
        {!caloriesValid && <p className="field-error">Enter a whole number between 800 and 6,000.</p>}
      </div>
      {offerSample && (
        <label className="sample-toggle">
          <input type="checkbox" checked={loadSample} onChange={(event) => setLoadSample(event.target.checked)} />
          <span>
            <strong>Load a sample fridge</strong>
            <small>Explore with example groceries. You can delete them any time.</small>
          </span>
        </label>
      )}
    </Dialog>
  );
}
