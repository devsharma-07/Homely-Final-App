import { useState, type FormEvent } from "react";
import type { Cuisine } from "../data/catalog";
import { isValidCalorieGoal } from "../homelyStore";
import { differences } from "../settingsSync";
import type { Settings } from "../types";
import { MAX_NAME_LENGTH } from "../auth";
import type { RenameOutcome } from "../cloudAuth";
import type { Account } from "./AuthGate";
import { Icon } from "./Icon";
import { AllergyChoices, CalorieInput, CuisineChoices, DietChoices, FavoriteFoodsInput, GoalChoices } from "./SettingsFields";

interface PreferencesScreenProps {
  settings: Settings;
  learned: { cuisine: Cuisine; count: number }[];
  onSave: (settings: Settings) => void;
  account?: Account;
  /** Asks for confirmation, then deletes the account. */
  onDeleteAccount?: () => void;
}

/** Change the first name Homely greets you with. Not a nested form: it sits inside the preferences form. */
function AccountName({ account }: { account: Account }) {
  const [name, setName] = useState(account.name);
  const [status, setStatus] = useState<"idle" | RenameOutcome>("idle");
  return (
    <div className="account-name">
      <label className="field">
        <span>First name</span>
        <input
          type="text"
          autoComplete="given-name"
          maxLength={MAX_NAME_LENGTH}
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            setStatus("idle");
          }}
        />
      </label>
      <button type="button" className="btn btn-small" onClick={() => void account.onRename(name).then(setStatus)}>
        Save name
      </button>
      {status === "saved" && (
        <span className="saved-note" role="status">
          Saved ✓
        </span>
      )}
      {status === "invalid" && (
        <p className="field-error" role="alert">
          Enter a first name of up to {MAX_NAME_LENGTH} characters.
        </p>
      )}
      {status === "failed" && (
        <p className="field-error" role="alert">
          Couldn't save your name. Check your connection and try again.
        </p>
      )}
    </div>
  );
}

export function PreferencesScreen({ settings, learned, onSave, account, onDeleteAccount }: PreferencesScreenProps) {
  const [draft, setDraft] = useState(settings);
  const [calories, setCalories] = useState(String(settings.calorieGoal));
  const [status, setStatus] = useState<"idle" | "saved" | "invalid">("idle");
  const [shown, setShown] = useState(settings);

  // Preferences changed underneath, from another device. Show them, except where this form has unsaved changes,
  // so saving it doesn't quietly undo the other device's change.
  if (shown !== settings) {
    const edited = differences(draft, shown);
    setShown(settings);
    setDraft({ ...settings, ...Object.fromEntries(edited.map((name) => [name, draft[name]])) });
    if (calories === String(shown.calorieGoal)) setCalories(String(settings.calorieGoal));
  }

  function change(next: Settings) {
    setDraft(next);
    setStatus("idle");
  }

  function save(event: FormEvent) {
    event.preventDefault();
    const calorieGoal = Number(calories);
    if (!isValidCalorieGoal(calorieGoal)) {
      setStatus("invalid");
      return;
    }
    onSave({ ...draft, calorieGoal });
    setStatus("saved");
  }

  return (
    // noValidate: our own check below explains problems; the browser's would silently block odd values like 2230.
    <form className="panel settings" onSubmit={save} noValidate>
      <div className="panel-head">
        <div className="panel-title">
          <Icon name="settings" />
          <h2>Your preferences</h2>
        </div>
      </div>
      <div className="settings-block">
        <h3>Diet type</h3>
        <p className="settings-hint">This shapes which recipes show up on your dashboard.</p>
        <DietChoices settings={draft} onChange={change} />
      </div>
      <div className="settings-block">
        <h3>Your goals</h3>
        <p className="settings-hint">Pick as many as you like. They tailor recipe order, your daily nutrition targets, and shopping suggestions.</p>
        <GoalChoices settings={draft} onChange={change} />
      </div>
      <div className="settings-block">
        <h3>
          <label htmlFor="calorie-goal">Daily calorie goal</label>
        </h3>
        <p className="settings-hint">Shown on your dashboard so recipes are easy to weigh against it.</p>
        <CalorieInput
          id="calorie-goal"
          value={calories}
          onChange={(value) => {
            setCalories(value);
            setStatus("idle");
          }}
        />
        {status === "invalid" && (
          <p className="field-error" role="alert">
            Enter a whole number between 800 and 6,000.
          </p>
        )}
      </div>
      <div className="settings-block">
        <h3>Cuisines you enjoy</h3>
        <p className="settings-hint">Used to pick recipes to explore.</p>
        <CuisineChoices settings={draft} onChange={change} />
        {learned.length > 0 && (
          <p className="learned-note">
            <Icon name="leaf" size={15} />
            From your cooking, Homely has noticed you make a lot of{" "}
            {learned
              .slice(0, 3)
              .map(({ cuisine, count }) => `${cuisine} (${count}×)`)
              .join(", ")}
            .
          </p>
        )}
      </div>
      <div className="settings-block">
        <h3>
          <label htmlFor="favorite-foods">Foods you love</label>
        </h3>
        <p className="settings-hint">Recipes that use these get recommended first. Press Enter after each one.</p>
        <FavoriteFoodsInput id="favorite-foods" settings={draft} onChange={change} />
      </div>
      <div className="settings-block">
        <h3>Avoid / allergies</h3>
        <p className="settings-hint">Recipes and suggestions containing these are filtered out.</p>
        <AllergyChoices settings={draft} onChange={change} />
      </div>
      <div className="settings-actions">
        <button type="submit" className="btn btn-primary">
          <Icon name="check" size={15} /> Save preferences
        </button>
        {status === "saved" && (
          <span className="saved-note" role="status">
            Saved ✓
          </span>
        )}
      </div>
      {account && (
        <div className="settings-block account-block">
          <h3>Account</h3>
          <p className="settings-hint">Signed in as {account.email}</p>
          <AccountName account={account} />
          <button type="button" className="btn btn-ghost" onClick={account.onSignOut}>
            <Icon name="logout" size={15} /> Log out
          </button>
          {onDeleteAccount && (
            <button type="button" className="btn btn-ghost" onClick={onDeleteAccount}>
              <Icon name="trash" size={15} /> Delete account
            </button>
          )}
        </div>
      )}
    </form>
  );
}
