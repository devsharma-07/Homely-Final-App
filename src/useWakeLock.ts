import { useEffect } from "react";

/**
 * Keeps the screen from dimming and locking while `active` is true (e.g. while
 * cooking). Browsers only allow this on secure (https) pages and drop it when
 * the tab is hidden, so it's re-requested when Homely comes back on screen.
 * Where it isn't supported, it does nothing.
 */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let sentinel: WakeLockSentinel | null = null;
    let cancelled = false;

    async function request() {
      try {
        const lock = await navigator.wakeLock.request("screen");
        if (cancelled) void lock.release();
        else sentinel = lock;
      } catch {
        // Denied (e.g. low battery mode or not a secure page). The app works the same, just without it.
      }
    }

    function onVisibilityChange() {
      if (document.visibilityState === "visible") void request();
    }

    void request();
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisibilityChange);
      void sentinel?.release();
    };
  }, [active]);
}
