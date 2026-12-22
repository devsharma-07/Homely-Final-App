import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import { CUISINES, type Cuisine, type Recipe } from "../data/catalog";
import { importedToForm, importRecipe, type ImportSource } from "../importClient";
import { buildOwnRecipe, EMPTY_OWN_RECIPE, type OwnRecipeErrors, type OwnRecipeForm } from "../ownRecipe";
import { DAILY_IMPORT_LIMIT, importsLeftToday, refreshAiUsage } from "../scanLimit";
import { useUsesLeft } from "../useAiUsage";
import { Dialog } from "./Dialog";
import { Icon, type IconName } from "./Icon";

interface ImportRecipeDialogProps {
  onSave: (recipe: Recipe) => void;
  onClose: () => void;
}

type SourceKind = ImportSource["kind"];

const IMPORT_OPTIONS: { id: SourceKind | "type"; label: string; detail: string; icon: IconName }[] = [
  { id: "photo", label: "From a screenshot", detail: "A photo or screenshot of a recipe", icon: "image" },
  { id: "website", label: "From a website", detail: "Paste a link to a recipe page", icon: "list" },
  { id: "video", label: "From a video", detail: "Paste a YouTube link", icon: "expand" },
  { id: "type", label: "Type it in", detail: "Write the ingredients and steps yourself", icon: "plus" },
];

const SOURCE_TEXT: Record<SourceKind, { title: string; where: string; waiting: string }> = {
  photo: { title: "Import from a screenshot", where: "your screenshot", waiting: "Reading the recipe in your photo…" },
  website: { title: "Import from a website", where: "the website", waiting: "Reading the recipe page…" },
  video: { title: "Import from a video", where: "the video", waiting: "Watching the video. This can take up to a minute…" },
};

/** One labeled field with its error underneath. */
function Field({ id, label, error, children }: { id: string; label: string; error?: string; children: ReactNode }) {
  return (
    <div className="field own-field">
      <label htmlFor={id}>
        <span>{label}</span>
      </label>
      {children}
      {error && (
        <p id={`${id}-error`} className="field-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/** "Type it in": a form for writing a recipe by hand, or for checking one Homely imported (then it starts filled in). */
function TypeItInForm({
  initial = EMPTY_OWN_RECIPE,
  importedFrom,
  onSave,
  onBack,
}: {
  initial?: OwnRecipeForm;
  /** Where an imported recipe came from, like "the website". */
  importedFrom?: string;
  onSave: (recipe: Recipe) => void;
  onBack: () => void;
}) {
  const [form, setForm] = useState<OwnRecipeForm>(initial);
  const [errors, setErrors] = useState<OwnRecipeErrors>({});
  const set = (field: keyof OwnRecipeForm) => (event: { target: { value: string } }) => setForm({ ...form, [field]: event.target.value });
  const describedBy = (field: keyof OwnRecipeForm) => (errors[field] ? `own-${field}-error` : undefined);

  function submit(event: FormEvent) {
    event.preventDefault();
    const result = buildOwnRecipe(form);
    if ("errors" in result) {
      setErrors(result.errors);
      return;
    }
    onSave(result.recipe);
  }

  return (
    <form className="own-recipe-form" onSubmit={submit} noValidate aria-label={importedFrom ? "Check your recipe" : "Type in your recipe"}>
      <button type="button" className="btn btn-ghost btn-small folder-back" onClick={onBack}>
        <Icon name="chevron-left" size={15} /> Other ways to import
      </button>
      {importedFrom && (
        <p className="import-filled-note">
          <Icon name="check" size={15} /> Homely filled this in from {importedFrom}. Fix anything that looks off, then save.
        </p>
      )}
      <Field id="own-name" label="Recipe name" error={errors.name}>
        <input id="own-name" value={form.name} maxLength={60} placeholder="e.g. Grandma's lentil soup" onChange={set("name")} aria-describedby={describedBy("name")} />
      </Field>
      <div className="own-row">
        <Field id="own-cuisine" label="Cuisine">
          <select id="own-cuisine" value={form.cuisine} onChange={(event) => setForm({ ...form, cuisine: event.target.value as Cuisine })}>
            {CUISINES.map((cuisine) => (
              <option key={cuisine}>{cuisine}</option>
            ))}
          </select>
        </Field>
        <Field id="own-servings" label="Servings" error={errors.servings}>
          <input id="own-servings" inputMode="numeric" value={form.servings} onChange={set("servings")} aria-describedby={describedBy("servings")} />
        </Field>
        <Field id="own-minutes" label="Minutes" error={errors.minutes}>
          <input id="own-minutes" inputMode="numeric" value={form.minutes} onChange={set("minutes")} aria-describedby={describedBy("minutes")} />
        </Field>
      </div>
      <Field id="own-calories" label="Calories per serving (optional)" error={errors.calories}>
        <input
          id="own-calories"
          inputMode="numeric"
          value={form.calories}
          placeholder="Leave blank and Homely will estimate"
          onChange={set("calories")}
          aria-describedby={describedBy("calories")}
        />
      </Field>
      <Field id="own-ingredients" label="Ingredients, one per line" error={errors.ingredients}>
        <textarea
          id="own-ingredients"
          rows={5}
          value={form.ingredients}
          placeholder={"2 cups rice\n1 onion\n3 cloves garlic"}
          onChange={set("ingredients")}
          aria-describedby={describedBy("ingredients")}
        />
      </Field>
      <Field id="own-steps" label="Steps, one per line" error={errors.steps}>
        <textarea
          id="own-steps"
          rows={5}
          value={form.steps}
          placeholder={"Rinse the rice.\nSimmer for 15 minutes."}
          onChange={set("steps")}
          aria-describedby={describedBy("steps")}
        />
      </Field>
      <button type="submit" className="btn btn-primary btn-large">
        <Icon name="check" size={16} /> Save recipe
      </button>
    </form>
  );
}

/** A screenshot to pick, or a link to paste; then Homely reads the recipe and hands it to the form. */
function SourceStep({ kind, onImported, onBack }: { kind: SourceKind; onImported: (form: OwnRecipeForm) => void; onBack: () => void }) {
  const [url, setUrl] = useState("");
  const [status, setStatus] = useState<{ kind: "idle" } | { kind: "loading" } | { kind: "error"; message: string }>({ kind: "idle" });
  const left = useUsesLeft(importsLeftToday);
  useEffect(() => void refreshAiUsage(), []);
  const fileInput = useRef<HTMLInputElement>(null);
  const text = SOURCE_TEXT[kind];
  const loading = status.kind === "loading";

  async function run(source: ImportSource) {
    setStatus({ kind: "loading" });
    try {
      const recipe = await importRecipe(source);
      onImported(importedToForm(recipe));
    } catch (error) {
      setStatus({ kind: "error", message: error instanceof Error ? error.message : "Something went wrong. Try again." });
    }
  }

  function submitLink(event: FormEvent) {
    event.preventDefault();
    if (!url.trim()) {
      setStatus({ kind: "error", message: kind === "video" ? "Paste a YouTube link first." : "Paste a link to the recipe first." });
      return;
    }
    if (kind !== "photo") void run({ kind, url });
  }

  function pickPhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) void run({ kind: "photo", file });
  }

  return (
    <div className="import-source">
      <button type="button" className="btn btn-ghost btn-small folder-back" onClick={onBack} disabled={loading}>
        <Icon name="chevron-left" size={15} /> Other ways to import
      </button>
      {left === 0 ? (
        <p className="panel-subtitle">You've used all {DAILY_IMPORT_LIMIT} imports for today. More tomorrow, or type the recipe in yourself.</p>
      ) : kind === "photo" ? (
        <>
          <p className="panel-subtitle">Pick a photo or screenshot of a recipe, from a cookbook, a website, or a social media post.</p>
          <input ref={fileInput} type="file" accept="image/*" className="visually-hidden" aria-label="Recipe photo" onChange={pickPhoto} tabIndex={-1} />
          <button type="button" className="btn btn-primary btn-large" onClick={() => fileInput.current?.click()} disabled={loading}>
            <Icon name="image" size={17} /> Choose a photo
          </button>
        </>
      ) : (
        <form className="import-link-form" onSubmit={submitLink} noValidate>
          <label htmlFor="import-url" className="import-link-label">
            {kind === "video" ? "YouTube link" : "Recipe link"}
          </label>
          <p className="panel-subtitle">
            {kind === "video"
              ? "Paste a link to a YouTube cooking video. Homely watches it and writes down the recipe."
              : "Paste a link to a recipe page, like one from BBC Good Food or NYT Cooking."}
          </p>
          <input
            id="import-url"
            type="url"
            inputMode="url"
            value={url}
            placeholder={kind === "video" ? "https://www.youtube.com/watch?v=…" : "https://…"}
            onChange={(event) => setUrl(event.target.value)}
            disabled={loading}
            aria-describedby={status.kind === "error" ? "import-error" : undefined}
          />
          <button type="submit" className="btn btn-primary btn-large" disabled={loading}>
            <Icon name="check" size={16} /> Import recipe
          </button>
        </form>
      )}
      {loading && (
        <p className="import-waiting" role="status">
          <span className="import-spinner" aria-hidden="true" /> {text.waiting}
        </p>
      )}
      {status.kind === "error" && (
        <p id="import-error" className="field-error" role="alert">
          {status.message}
        </p>
      )}
      {left > 0 && <p className="import-left">{left} of {DAILY_IMPORT_LIMIT} imports left today</p>}
    </div>
  );
}

type Step = { view: "choose" } | { view: "source"; kind: SourceKind } | { view: "form"; initial?: OwnRecipeForm; importedFrom?: string };

/** "Import my own recipe": choose how, then bring the recipe in and check it before saving. */
export function ImportRecipeDialog({ onSave, onClose }: ImportRecipeDialogProps) {
  const [step, setStep] = useState<Step>({ view: "choose" });
  const backToChoices = () => setStep({ view: "choose" });
  const title =
    step.view === "source" ? SOURCE_TEXT[step.kind].title : step.view === "form" ? (step.importedFrom ? "Check your recipe" : "Type in your recipe") : "Import a recipe";
  return (
    <Dialog title={title} onClose={onClose} className="import-dialog">
      {step.view === "form" && <TypeItInForm initial={step.initial} importedFrom={step.importedFrom} onSave={onSave} onBack={backToChoices} />}
      {step.view === "source" && (
        <SourceStep
          kind={step.kind}
          onBack={backToChoices}
          onImported={(form) => setStep({ view: "form", initial: form, importedFrom: SOURCE_TEXT[step.kind].where })}
        />
      )}
      {step.view === "choose" && (
        <>
          <p className="panel-subtitle">How would you like to add it?</p>
          <div className="import-options">
            {IMPORT_OPTIONS.map((option) => (
              <button
                key={option.id}
                className="import-option"
                onClick={() => setStep(option.id === "type" ? { view: "form" } : { view: "source", kind: option.id })}
              >
                <Icon name={option.icon} size={20} />
                <span className="import-option-text">
                  <span className="import-option-label">{option.label}</span>
                  <span className="import-option-detail">{option.detail}</span>
                </span>
              </button>
            ))}
          </div>
        </>
      )}
    </Dialog>
  );
}
