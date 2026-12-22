import type { SupabaseClient } from "@supabase/supabase-js";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  applyRemoteChanges,
  deleteFromCloud,
  fingerprint,
  hasChanges,
  mergeFridge,
  pullFridge,
  saveToCloud,
  toBase,
  type RemoteChanges,
  type SyncBase,
} from "./fridgeSync";
import type { HomelyState } from "./homelyStore";

/** Waits for a burst of taps (like + + +) to finish before saving. */
const SAVE_DELAY_MS = 500;
const RETRY_MS = 30_000;
const BASE_KEY_PREFIX = "homely.fridgeBase.v1:";

export interface CloudAccount {
  client: SupabaseClient;
  userId: string;
}

/**
 * off: no online account. loading / loadFailed: a new device still waiting for the fridge.
 * ready: up to date, or about to be. waiting: the last try failed, so changes are only on this device for now.
 */
export type SyncStatus = "off" | "loading" | "loadFailed" | "ready" | "waiting";

function readBase(userId: string): SyncBase {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(BASE_KEY_PREFIX + userId) ?? "{}");
    return typeof saved === "object" && saved !== null ? (saved as SyncBase) : {};
  } catch {
    return {};
  }
}

interface FridgeSyncOptions {
  cloud: CloudAccount | undefined;
  /** False on a device that has nothing saved for this account yet. */
  hadSavedData: boolean;
  state: HomelyState;
  getState: () => HomelyState;
  /** Saves the state; false if the browser wouldn't. */
  replaceState: (next: HomelyState) => boolean;
  /** Called after changes from another device were applied. */
  onRemoteChanges: (changes: RemoteChanges) => void;
}

/** Syncs the fridge when Homely opens, after every change, and whenever the person comes back to the page. */
export function useFridgeSync({ cloud, hadSavedData, state, getState, replaceState, onRemoteChanges }: FridgeSyncOptions) {
  const client = cloud?.client;
  const userId = cloud?.userId;
  const [status, setStatus] = useState<SyncStatus>(!cloud ? "off" : hadSavedData ? "ready" : "loading");
  // With nothing saved here, an old base would make every item on the server look deleted on this device.
  const base = useRef<SyncBase | null>(null);
  const running = useRef(false);
  const runAgain = useRef(false);
  const mounted = useRef(true);
  const onRemoteChangesRef = useRef(onRemoteChanges);
  useEffect(() => {
    onRemoteChangesRef.current = onRemoteChanges;
  });
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const syncOnce = useCallback(async () => {
    if (!client || !userId) return;
    // Another tab may have switched accounts; never mix one person's fridge into another's.
    const { data } = await client.auth.getSession();
    if (data.session?.user.id !== userId) throw new Error("Not signed in to this account.");

    base.current ??= hadSavedData ? readBase(userId) : {};
    const remote = await pullFridge(client, userId);
    if (!mounted.current) return;

    // Read after the download, so edits made while waiting are included.
    const current = getState();
    const { changes, toSave, toDelete } = mergeFridge(current.items, base.current, remote);
    let savedHere = true;
    if (hasChanges(changes)) {
      savedHere = replaceState({ ...current, items: applyRemoteChanges(current.items, changes) });
      onRemoteChangesRef.current(changes);
    }
    const remember = (next: SyncBase) => {
      base.current = next;
      // The saved base must match the saved fridge, or the next visit would misread the difference as edits.
      if (!savedHere) return;
      try {
        localStorage.setItem(BASE_KEY_PREFIX + userId, JSON.stringify(next));
      } catch {
        // The older base stays, which is still safe to compare with.
      }
    };
    remember(toBase(remote));

    await saveToCloud(client, userId, toSave);
    await deleteFromCloud(client, userId, toDelete);
    if (toSave.length > 0 || toDelete.length > 0) {
      const next = { ...base.current };
      for (const item of toSave) next[item.id] = fingerprint(item);
      for (const id of toDelete) delete next[id];
      remember(next);
    }
  }, [client, userId, hadSavedData, getState, replaceState]);

  const sync = useCallback(async () => {
    if (!client) return;
    if (running.current) {
      runAgain.current = true;
      return;
    }
    running.current = true;
    try {
      do {
        runAgain.current = false;
        await syncOnce();
      } while (runAgain.current && mounted.current);
      if (mounted.current) setStatus("ready");
    } catch (error) {
      console.warn("Fridge sync failed:", error instanceof Error ? error.message : (error as { message?: string })?.message);
      if (mounted.current) setStatus((before) => (before === "loading" || before === "loadFailed" ? "loadFailed" : "waiting"));
    } finally {
      running.current = false;
    }
  }, [client, syncOnce]);

  // On opening, and shortly after each change to the fridge.
  const opened = useRef(false);
  useEffect(() => {
    if (!client) return;
    const timer = setTimeout(() => void sync(), opened.current ? SAVE_DELAY_MS : 0);
    opened.current = true;
    return () => clearTimeout(timer);
  }, [client, sync, state.items]);

  // On coming back to the page or back online, to pick up what other devices changed.
  useEffect(() => {
    if (!client) return;
    const onReturn = () => {
      if (document.visibilityState === "visible") void sync();
    };
    window.addEventListener("focus", onReturn);
    window.addEventListener("online", onReturn);
    document.addEventListener("visibilitychange", onReturn);
    return () => {
      window.removeEventListener("focus", onReturn);
      window.removeEventListener("online", onReturn);
      document.removeEventListener("visibilitychange", onReturn);
    };
  }, [client, sync]);

  const failing = status === "waiting" || status === "loadFailed";
  useEffect(() => {
    if (!failing) return;
    const interval = setInterval(() => void sync(), RETRY_MS);
    return () => clearInterval(interval);
  }, [failing, sync]);

  return { status, retry: sync };
}
