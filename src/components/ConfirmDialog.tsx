import { Dialog } from "./Dialog";
import { Icon, type IconName } from "./Icon";

export interface ConfirmRequest {
  title: string;
  /** Names of what will be removed, shown so nothing is a surprise. */
  names?: string[];
  /** Extra context, e.g. what happens to automatic suggestions. */
  note?: string;
  confirmLabel: string;
  /** Icon on the confirm button; a trash can unless something else fits better. */
  confirmIcon?: IconName;
  onConfirm: () => void;
}

const NAMES_SHOWN = 8;

/** Asks before doing something that throws work away, like clearing items or switching recipes. */
export function ConfirmDialog({ request, onCancel }: { request: ConfirmRequest; onCancel: () => void }) {
  const { title, names = [], note, confirmLabel, confirmIcon = "trash", onConfirm } = request;
  const extra = names.length - NAMES_SHOWN;
  return (
    <Dialog
      title={title}
      onClose={onCancel}
      className="confirm-dialog"
      footer={
        <div className="confirm-actions">
          <button className="btn" onClick={onCancel} autoFocus>
            Cancel
          </button>
          <button className="btn btn-danger" onClick={onConfirm}>
            <Icon name={confirmIcon} size={15} /> {confirmLabel}
          </button>
        </div>
      }
    >
      {names.length > 0 && (
        <ul className="confirm-names">
          {names.slice(0, NAMES_SHOWN).map((name, index) => (
            <li key={`${name}-${index}`}>{name}</li>
          ))}
          {extra > 0 && <li className="confirm-more">and {extra} more</li>}
        </ul>
      )}
      {note && <p className="dialog-hint confirm-note">{note}</p>}
    </Dialog>
  );
}
