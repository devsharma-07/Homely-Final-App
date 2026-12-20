import { useEffect } from "react";

/** How many open popups currently want the page behind them to stay still. */
let openLocks = 0;

/**
 * Stops the page behind a popup from scrolling while `active` is true.
 *
 * Popups overlap: the recipe popup is still fading out when the cooking screen
 * opens. If each popup saved and restored the page's own scroll setting, the
 * cooking screen would save "locked" and later put it back, freezing scrolling
 * (a bug Dev hit). A shared count unlocks as soon as the last popup closes,
 * whatever order they close in.
 */
export function useScrollLock(active = true) {
  useEffect(() => {
    if (!active) return;
    openLocks += 1;
    document.body.style.overflow = "hidden";
    return () => {
      openLocks -= 1;
      if (openLocks === 0) document.body.style.overflow = "";
    };
  }, [active]);
}
