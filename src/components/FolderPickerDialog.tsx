import { useState, type FormEvent } from "react";
import type { RecipeFolder } from "../types";
import { Dialog } from "./Dialog";
import { Icon } from "./Icon";

interface FolderPickerDialogProps {
  recipeName: string;
  recipeId: string;
  folders: RecipeFolder[];
  onToggle: (folderId: string) => void;
  /** Makes a folder and puts the recipe in it. */
  onCreate: (name: string) => void;
  onClose: () => void;
}

/** "Save to folder": tick the folders a recipe belongs in, or make a new one. */
export function FolderPickerDialog({ recipeName, recipeId, folders, onToggle, onCreate, onClose }: FolderPickerDialogProps) {
  const [name, setName] = useState("");
  const create = (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    onCreate(name);
    setName("");
  };
  return (
    <Dialog
      title={`Save ${recipeName} to a folder`}
      onClose={onClose}
      className="folder-picker"
      footer={
        <button className="btn btn-primary btn-large" onClick={onClose}>
          <Icon name="check" size={16} /> Done
        </button>
      }
    >
      {folders.length === 0 ? (
        <p className="panel-subtitle">You don't have any folders yet. Make one below.</p>
      ) : (
        <ul className="folder-picker-list">
          {folders.map((folder) => (
            <li key={folder.id}>
              <label className="folder-picker-row">
                <input type="checkbox" checked={folder.recipeIds.includes(recipeId)} onChange={() => onToggle(folder.id)} />
                <Icon name="folder" size={16} />
                <span>{folder.name}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
      <form className="folder-rename" onSubmit={create}>
        <label className="visually-hidden" htmlFor="picker-new-folder">
          New folder name
        </label>
        <input id="picker-new-folder" value={name} maxLength={40} placeholder="New folder, e.g. Breakfast" onChange={(event) => setName(event.target.value)} />
        <button className="btn btn-small" type="submit" disabled={!name.trim()}>
          <Icon name="plus" size={14} /> Create
        </button>
      </form>
    </Dialog>
  );
}
