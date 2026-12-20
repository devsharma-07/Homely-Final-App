// How long a scan will probably take, for the countdown while it runs. Starts from a typical time and
// learns from this device's recent scans (network, phone, and how busy Gemini is all change it).

const HISTORY_KEY = "homely.scanTimes.v1";
const HISTORY_KEPT = 10;
const MIN_SECONDS = 4;
const MAX_SECONDS = 90;

export type ScanKind = "fridge" | "receipt";

interface ScanTime {
  kind: ScanKind;
  photos: number;
  seconds: number;
}

/** A typical scan before Homely has seen any on this device: reading each photo adds a few seconds. */
export function typicalSeconds(kind: ScanKind, photos: number): number {
  return kind === "fridge" ? 5 + 2.5 * photos : 8;
}

export function readScanTimes(storage: Storage | undefined = globalThis.localStorage): ScanTime[] {
  try {
    const saved: unknown = JSON.parse(storage?.getItem(HISTORY_KEY) ?? "[]");
    if (!Array.isArray(saved)) return [];
    return saved.filter(
      (entry): entry is ScanTime =>
        (entry?.kind === "fridge" || entry?.kind === "receipt") &&
        Number.isFinite(entry.photos) &&
        entry.photos > 0 &&
        Number.isFinite(entry.seconds) &&
        entry.seconds > 0,
    );
  } catch {
    return [];
  }
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/**
 * Seconds this scan will probably take: the typical time, scaled by how this device's recent scans of the
 * same kind compared with typical (the median, so one very slow scan doesn't throw it off).
 */
export function estimateScanSeconds(kind: ScanKind, photos: number, history: ScanTime[] = readScanTimes()): number {
  const sameKind = history.filter((entry) => entry.kind === kind);
  const pace = sameKind.length > 0 ? median(sameKind.map((entry) => entry.seconds / typicalSeconds(kind, entry.photos))) : 1;
  return Math.round(Math.min(Math.max(typicalSeconds(kind, photos) * pace, MIN_SECONDS), MAX_SECONDS));
}

/** Remembers how long a finished scan took, keeping the last few. */
export function recordScanTime(kind: ScanKind, photos: number, seconds: number, storage: Storage | undefined = globalThis.localStorage): void {
  if (!(seconds > 0) || !(photos > 0)) return;
  const history = [...readScanTimes(storage), { kind, photos, seconds: Math.round(seconds * 10) / 10 }].slice(-HISTORY_KEPT);
  try {
    storage?.setItem(HISTORY_KEY, JSON.stringify(history));
  } catch {
    // Storage full: the countdown just keeps using its typical times.
  }
}

/** Runs a scan and, when it succeeds, remembers how long it took for future estimates. */
export async function timedScan<T>(kind: ScanKind, photos: number, scan: () => Promise<T>): Promise<T> {
  const startedAt = Date.now();
  const result = await scan();
  recordScanTime(kind, photos, (Date.now() - startedAt) / 1000);
  return result;
}

/** "About 12 seconds left", "A few seconds left", or, once past the estimate, a note that it's nearly done. */
export function timeLeftLabel(estimateSeconds: number, elapsedSeconds: number): string {
  const left = Math.ceil(estimateSeconds - elapsedSeconds);
  if (left <= 0) return "Almost done, taking a little longer than usual…";
  if (left <= 3) return "A few seconds left";
  return `About ${left} seconds left`;
}
