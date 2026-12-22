import { useEffect, useSyncExternalStore } from "react";
import { refreshAiUsage, setUsageAccount, subscribeToUsage } from "./scanLimit";
import type { CloudAccount } from "./useFridgeSync";

/** Keeps the daily AI counts matching the account's: when Homely opens, and whenever the person comes back to it. */
export function useAccountUsage(cloud: CloudAccount | undefined): void {
  const client = cloud?.client;
  const userId = cloud?.userId;
  useEffect(() => {
    if (!client || !userId) return;
    setUsageAccount({ client, userId });
    const onReturn = () => {
      if (document.visibilityState === "visible") void refreshAiUsage();
    };
    onReturn();
    window.addEventListener("focus", onReturn);
    document.addEventListener("visibilitychange", onReturn);
    return () => {
      window.removeEventListener("focus", onReturn);
      document.removeEventListener("visibilitychange", onReturn);
      setUsageAccount(null);
    };
  }, [client, userId]);
}

/** One of the "left today" counts from scanLimit.ts, updated on screen as it changes. */
export function useUsesLeft(leftToday: () => number): number {
  return useSyncExternalStore(subscribeToUsage, leftToday);
}
