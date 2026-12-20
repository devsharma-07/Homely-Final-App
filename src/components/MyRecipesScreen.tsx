import { useState, type FormEvent } from "react";
import { FOLDER_DESCRIPTION_MAX, FOLDER_NAME_MAX, type FolderTarget } from "../actions";
import type { ScoredRecipe } from "../recommend";
import type { Settings } from "../types";
import { AddRecipesDialog, type RecipeSource } from "./AddRecipesDialog";
import { RecipeGrid, RecommendedPanel, type RecommendedSearch } from "./Dashboard";
import { Icon, type IconName } from "./Icon";
import { RecipesToAdd } from "./RecipesToAdd";

/** A folder with its recipes looked up (ones no longer in Homely are left out). */
export interface FolderWithRecipes {
  id: string;
  name: string;
  description?: string;
  recipes: ScoredRecipe[];
}

interface MyRecipesScreenProps {
  favorites: ScoredRecipe[];
  recentlyCooked: ScoredRecipe[];
  recentlyViewed: ScoredRecipe[];
  folders: FolderWithRecipes[];
  recommended: ScoredRecipe[];
  /** The search box inside "Recommended for you". */
  recommendedSearch: RecommendedSearch;
  /** Every recipe in Homely, for "All recipes" in the Add recipes popup. */
  allRecipes: ScoredRecipe[];
  onOpenRecipe: (id: string) => void;
  onAddRecipes: (target: FolderTarget, recipes: ScoredRecipe[]) => void;
  settings: Settings;
  onCreateFolder: (name: string, description: string) => void;
  onEditFolder: (id: string, name: string, description: string) => void;
  onDeleteFolder: (id: string) => void;
  onImport: () => void;
}

type OpenFolder = "favorites" | "cooked" | "viewed" | { id: string };

const QUICK_FOLDERS: { id: Exclude<OpenFolder, { id: string }>; name: string; icon: IconName; empty: string }[] = [
  { id: "favorites", name: "Favorites", icon: "heart", empty: "Tap Add recipes, or ♡ Favorite on any recipe, to keep it here." },
  { id: "cooked", name: "Recently cooked", icon: "check", empty: "Recipes you cook or log show up here." },
  { id: "viewed", name: "Recently viewed", icon: "clock", empty: "Recipes you open show up here." },
];

function countLabel(count: number): string {
  return `${count} recipe${count === 1 ? "" : "s"}`;
}

/** One folder's recipes, with a way back. Favorites and your own folders can have recipes added; your own can be renamed or deleted. */
function FolderView({
  name,
  description,
  recipes,
  empty,
  onBack,
  onOpenRecipe,
  onAdd,
  onEdit,
  onDelete,
}: {
  name: string;
  description?: string;
  recipes: ScoredRecipe[];
  empty: string;
  onBack: () => void;
  onOpenRecipe: (id: string) => void;
  onAdd?: () => void;
  onEdit?: (name: string, description: string) => void;
  onDelete?: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(name);
  const [descriptionDraft, setDescriptionDraft] = useState(description ?? "");
  const startEditing = () => {
    setDraft(name);
    setDescriptionDraft(description ?? "");
    setEditing(true);
  };
  const saveEdit = (event: FormEvent) => {
    event.preventDefault();
    if (!draft.trim()) return;
    onEdit?.(draft, descriptionDraft);
    setEditing(false);
  };
  return (
    <section className="panel" aria-labelledby="folder-title">
      <button className="btn btn-ghost btn-small folder-back" onClick={onBack}>
        <Icon name="chevron-left" size={15} /> Back to My Recipes
      </button>
      <div className="panel-head">
        {editing ? (
          <form className="folder-rename" onSubmit={saveEdit}>
            <label htmlFor="folder-rename-input">Folder name</label>
            <input id="folder-rename-input" value={draft} maxLength={FOLDER_NAME_MAX} onChange={(event) => setDraft(event.target.value)} autoFocus />
            <label htmlFor="folder-description-input">Description (optional)</label>
            <input
              id="folder-description-input"
              value={descriptionDraft}
              maxLength={FOLDER_DESCRIPTION_MAX}
              placeholder="Like: cozy dishes for the family dinner"
              onChange={(event) => setDescriptionDraft(event.target.value)}
            />
            <div className="folder-rename-actions">
              <button className="btn btn-primary btn-small" type="submit" disabled={!draft.trim()}>
                Save
              </button>
              <button className="btn btn-ghost btn-small" type="button" onClick={() => setEditing(false)}>
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <div className="panel-title">
            <Icon name="folder" />
            <h2 id="folder-title">{name}</h2>
          </div>
        )}
        {!editing && <span className="pill">{countLabel(recipes.length)}</span>}
      </div>
      {description && !editing && <p className="panel-subtitle folder-description">{description}</p>}
      {(onAdd || onEdit || onDelete) && !editing && (
        <div className="folder-actions">
          {onAdd && (
            <button className="btn btn-primary btn-small" onClick={onAdd}>
              <Icon name="plus" size={14} /> Add recipes
            </button>
          )}
          {onEdit && (
            <button className="btn btn-ghost btn-small" onClick={startEditing}>
              {description ? "Edit name or description" : "Rename or describe"}
            </button>
          )}
          {onDelete && (
            <button className="btn btn-ghost btn-small" onClick={onDelete}>
              <Icon name="trash" size={14} /> Delete folder
            </button>
          )}
        </div>
      )}
      {recipes.length === 0 ? (
        <div className="empty-state">
          <Icon name="info" size={28} />
          {empty}
        </div>
      ) : (
        <RecipeGrid recipes={recipes} onOpenRecipe={onOpenRecipe} />
      )}
    </section>
  );
}

/** My Recipes: quick folders, the user's own folders, importing recipes, and recommendations. */
export function MyRecipesScreen({
  favorites,
  recentlyCooked,
  recentlyViewed,
  folders,
  recommended,
  recommendedSearch,
  allRecipes,
  onOpenRecipe,
  onAddRecipes,
  settings,
  onCreateFolder,
  onEditFolder,
  onDeleteFolder,
  onImport,
}: MyRecipesScreenProps) {
  const [open, setOpen] = useState<OpenFolder | null>(null);
  const [newFolderName, setNewFolderName] = useState("");
  const [newFolderDescription, setNewFolderDescription] = useState("");
  const [addingFolder, setAddingFolder] = useState(false);
  const [addingOpen, setAddingOpen] = useState(false);
  const quickRecipes = { favorites, cooked: recentlyCooked, viewed: recentlyViewed };

  /** The popup for adding recipes to the open folder: browse everything, or any other folder. */
  const addDialog = (target: FolderTarget, name: string, current: ScoredRecipe[]) => {
    const otherSources: RecipeSource[] = [
      ...(target === "favorites" ? [] : [{ id: "favorites", name: "Favorites", recipes: favorites }]),
      { id: "cooked", name: "Recently cooked", recipes: recentlyCooked },
      { id: "viewed", name: "Recently viewed", recipes: recentlyViewed },
      ...folders.filter((folder) => target === "favorites" || folder.id !== target.folderId),
    ];
    const everything = [...allRecipes].sort((a, b) => a.name.localeCompare(b.name));
    return (
      <AddRecipesDialog
        folderName={name}
        alreadyIn={new Set(current.map((recipe) => recipe.id))}
        sources={[{ id: "all", name: "All recipes", recipes: everything }, ...otherSources]}
        onAdd={(recipes) => {
          onAddRecipes(target, recipes);
          setAddingOpen(false);
        }}
        onClose={() => setAddingOpen(false)}
      />
    );
  };

  if (open !== null) {
    const back = () => {
      setOpen(null);
      setAddingOpen(false);
    };
    if (typeof open === "string") {
      const quick = QUICK_FOLDERS.find((folder) => folder.id === open)!;
      const canAdd = open === "favorites";
      return (
        <>
          <FolderView
            name={quick.name}
            recipes={quickRecipes[open]}
            empty={quick.empty}
            onBack={back}
            onOpenRecipe={onOpenRecipe}
            onAdd={canAdd ? () => setAddingOpen(true) : undefined}
          />
          {canAdd && addingOpen && addDialog("favorites", quick.name, favorites)}
        </>
      );
    }
    const folder = folders.find((candidate) => candidate.id === open.id);
    if (folder) {
      const inFolder = new Set(folder.recipes.map((recipe) => recipe.id));
      return (
        <div className="stack">
          <FolderView
            key={folder.id}
            name={folder.name}
            description={folder.description}
            recipes={folder.recipes}
            empty={`Tap Add recipes, or "Save to folder" on any recipe, to add it to ${folder.name}.`}
            onBack={back}
            onOpenRecipe={onOpenRecipe}
            onAdd={() => setAddingOpen(true)}
            onEdit={(name, description) => onEditFolder(folder.id, name, description)}
            onDelete={() => {
              onDeleteFolder(folder.id);
              back();
            }}
          />
          <RecipesToAdd
            key={`picks-${folder.id}`}
            theme={{ name: folder.name, description: folder.description }}
            inFolder={folder.recipes}
            candidates={allRecipes.filter((recipe) => !inFolder.has(recipe.id))}
            settings={settings}
            onOpenRecipe={onOpenRecipe}
            onAdd={(recipe) => onAddRecipes({ folderId: folder.id }, [recipe])}
          />
          {addingOpen && addDialog({ folderId: folder.id }, folder.name, folder.recipes)}
        </div>
      );
    }
  }

  const createFolder = (event: FormEvent) => {
    event.preventDefault();
    if (!newFolderName.trim()) return;
    onCreateFolder(newFolderName, newFolderDescription);
    setNewFolderName("");
    setNewFolderDescription("");
    setAddingFolder(false);
  };

  return (
    <div className="stack">
      <div className="quick-folders">
        {QUICK_FOLDERS.map((folder) => (
          <button key={folder.id} className="quick-folder" onClick={() => setOpen(folder.id)}>
            <Icon name={folder.icon} size={22} />
            <span className="quick-folder-name">{folder.name}</span>
            <span className="quick-folder-count">{countLabel(quickRecipes[folder.id].length)}</span>
          </button>
        ))}
      </div>

      <section className="panel" aria-labelledby="my-folders-title">
        <div className="panel-head">
          <div className="panel-title">
            <Icon name="folder" />
            <h2 id="my-folders-title">My folders</h2>
          </div>
        </div>
        <p className="panel-subtitle">Group recipes your way, like Breakfast, Weeknight dinners, or Christmas.</p>
        <div className="folder-grid">
          {folders.map((folder) => (
            <button key={folder.id} className="folder-card" onClick={() => setOpen({ id: folder.id })}>
              <Icon name="folder" size={20} />
              <span className="folder-card-name">{folder.name}</span>
              <span className="folder-card-count">{countLabel(folder.recipes.length)}</span>
            </button>
          ))}
          {addingFolder ? (
            <form className="folder-card folder-new-form" onSubmit={createFolder}>
              <label className="visually-hidden" htmlFor="new-folder-name">
                New folder name
              </label>
              <input
                id="new-folder-name"
                value={newFolderName}
                maxLength={FOLDER_NAME_MAX}
                placeholder="Folder name"
                onChange={(event) => setNewFolderName(event.target.value)}
                autoFocus
              />
              <label className="visually-hidden" htmlFor="new-folder-description">
                Description (optional)
              </label>
              <input
                id="new-folder-description"
                value={newFolderDescription}
                maxLength={FOLDER_DESCRIPTION_MAX}
                placeholder="Description (optional)"
                onChange={(event) => setNewFolderDescription(event.target.value)}
              />
              <div className="folder-new-actions">
                <button className="btn btn-primary btn-small" type="submit" disabled={!newFolderName.trim()}>
                  Create
                </button>
                <button className="btn btn-ghost btn-small" type="button" onClick={() => setAddingFolder(false)}>
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <button className="folder-card folder-card-new" onClick={() => setAddingFolder(true)}>
              <Icon name="plus" size={20} />
              <span className="folder-card-name">New folder</span>
            </button>
          )}
        </div>
      </section>

      <section className="panel" aria-labelledby="import-title">
        <div className="panel-head">
          <div className="panel-title">
            <Icon name="plus" />
            <h2 id="import-title">Import recipes</h2>
          </div>
        </div>
        <p className="panel-subtitle">Bring in a recipe from a screenshot, a website, a video, or type it in yourself.</p>
        <button className="btn btn-primary" onClick={onImport}>
          <Icon name="plus" size={16} /> Import my own recipe
        </button>
      </section>

      <RecommendedPanel recommended={recommended} search={recommendedSearch} onOpenRecipe={onOpenRecipe} />
    </div>
  );
}
