import { motion } from "motion/react";
import { useEffect, useId, useState, type ReactNode } from "react";
import { useScrollLock } from "../useScrollLock";
import { Icon } from "./Icon";

interface DialogProps {
  title: string;
  /** Replaces the plain title bar, e.g. the recipe's colored header. */
  header?: ReactNode;
  footer?: ReactNode;
  onClose: () => void;
  className?: string;
  /** "side": a panel sliding in from the right on wide screens (still a bottom sheet on phones). */
  placement?: "center" | "side";
  children: ReactNode;
}

/** Phones show every dialog as a bottom sheet, so only wider screens slide a side panel in. */
function isWideScreen(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia("(min-width: 761px)").matches;
}

/**
 * A dialog that is centered on wide screens and slides up from the bottom on
 * phones. Render it inside <AnimatePresence> so it animates out when closed.
 */
export function Dialog({ title, header, footer, onClose, className = "", placement = "center", children }: DialogProps) {
  const titleId = useId();
  const [fromSide] = useState(() => placement === "side" && isWideScreen());
  const hidden = fromSide ? { opacity: 0, x: 60 } : { opacity: 0, y: 40 };
  useScrollLock();

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  return (
    <motion.div className={`dialog-backdrop dialog-${placement}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
      <motion.div
        className={`dialog ${className}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        initial={hidden}
        animate={{ opacity: 1, x: 0, y: 0 }}
        exit={hidden}
        transition={{ type: "spring", stiffness: 380, damping: 36 }}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="dialog-handle" aria-hidden="true" />
        {header ? (
          <div id={titleId}>{header}</div>
        ) : (
          <header className="dialog-header">
            <h2 id={titleId}>{title}</h2>
            <button className="icon-button" onClick={onClose} aria-label="Close">
              <Icon name="close" size={16} />
            </button>
          </header>
        )}
        <div className="dialog-body">{children}</div>
        {footer && <footer className="dialog-footer">{footer}</footer>}
      </motion.div>
    </motion.div>
  );
}
